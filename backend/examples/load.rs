//! LOAD TEST (docs/NEXT_coop.md §2 — before a server is bought): R ROOMS OF TEN bots against a running server, put
//! there as players are — each signs up, asks matchmaking for a public session (`POST /v1/sessions/public`) and comes
//! in by its socket. Each bot drives a circle (poses 30 a second — RATE — all of a room within 300 m of each other — the worst
//! case: everyone hears everyone at the full rate) and pings once a second; through the run bots LEAVE AND COME BACK
//! (`hop` % of them a minute: out, a second or two away, matchmaking again), so rooms empty, fill and are found anew.
//!
//! Reports, over the measured window (after everyone is in): the round trip (ping → pong), a POSE'S WAY THROUGH (one
//! bot's send to another bot's receipt — the bots share this process's clock; it includes the wait for the room's
//! 50 ms tick, 25 ms on average), the poses frames each bot got a second, the bytes each way a player, the server's
//! CPU (cores) and memory (its pid from `/v1/status`, read with `ps`), and the server's own waits for the last minute.
//!
//!   cargo run --release --example load -- [addr=127.0.0.1:5280] [rooms=100] [seconds=60] [hop=6] [ramp=20]
//!
//! Both ends need file descriptors: `ulimit -n 20000` in each shell. The server must let one address sign up this
//! many: `OVERHILL_SIGNUPS_PER_MIN=1000000 OVERHILL_FINDS_PER_MIN=1000000 cargo run --release`.

use std::{
    process::Command,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering::Relaxed},
    },
    time::{Duration, Instant},
};

use futures_util::{SinkExt, StreamExt};
use overhill_server::{
    proto::{self, Entity},
    wire,
};
use serde_json::{Value, json};
use tokio_tungstenite::{connect_async, tungstenite::Message};

const ROOM: usize = 10;

/// Waits in whole milliseconds, 0…BINS (the last bin: that or more).
const BINS: usize = 4000;
struct Hist(Vec<AtomicU64>);
impl Hist {
    fn new() -> Hist {
        Hist((0..=BINS).map(|_| AtomicU64::new(0)).collect())
    }
    fn add(&self, ms: f64) {
        self.0[(ms.max(0.0).round() as usize).min(BINS)].fetch_add(1, Relaxed);
    }
    fn n(&self) -> u64 {
        self.0.iter().map(|b| b.load(Relaxed)).sum()
    }
    fn pct(&self, p: f64) -> f64 {
        let want = (self.n() as f64 * p).ceil().max(1.0) as u64;
        let mut seen = 0;
        for (i, b) in self.0.iter().enumerate() {
            seen += b.load(Relaxed);
            if seen >= want {
                return i as f64;
            }
        }
        BINS as f64
    }
    fn max(&self) -> f64 {
        self.0.iter().rposition(|b| b.load(Relaxed) > 0).unwrap_or(0) as f64
    }
}

struct Stats {
    rtt: Hist,
    way: Hist,
    frames: AtomicU64,
    events: AtomicU64,
    bytes_in: AtomicU64,
    bytes_out: AtomicU64,
    /// (frames each way: the framing and TCP/IP on top of the payload are reckoned from them)
    sent: AtomicU64,
    got: AtomicU64,
    joins: AtomicU64,
    hops: AtomicU64,
    failed: AtomicU64,
    full: AtomicU64,
    in_now: AtomicU64,
}

async fn post(c: &reqwest::Client, base: &str, path: &str, token: Option<&str>, body: Value) -> Result<Value, String> {
    let mut r = c.post(format!("{base}{path}")).json(&body);
    if let Some(t) = token {
        r = r.bearer_auth(t);
    }
    let res = r.send().await.map_err(|e| e.to_string())?;
    let status = res.status();
    let v: Value = res.json().await.map_err(|e| e.to_string())?;
    if status.is_success() { Ok(v) } else { Err(format!("{status} {v}")) }
}

/// The server's CPU time so far (s) and its memory (MB), by `ps` (macOS prints the time as m:ss.cc, Linux as
/// [dd-]hh:mm:ss).
fn ps(pid: u64) -> Option<(f64, f64)> {
    let out = Command::new("ps").args(["-o", "cputime=,rss=", "-p", &pid.to_string()]).output().ok()?;
    let s = String::from_utf8_lossy(&out.stdout);
    let mut it = s.split_whitespace();
    let (t, rss) = (it.next()?, it.next()?.parse::<f64>().ok()?);
    let (days, t) = t.split_once('-').map_or((0.0, t), |(d, r)| (d.parse().unwrap_or(0.0), r));
    let secs = t.split(':').fold(0.0, |a, p| a * 60.0 + p.parse::<f64>().unwrap_or(0.0));
    Some((days * 86400.0 + secs, rss / 1024.0))
}

#[allow(clippy::too_many_arguments)]
async fn bot(k: usize, addr: String, c: reqwest::Client, st: Arc<Stats>, epoch: Instant, start: Instant, end: Instant, hop_per_min: f64) {
    let base = format!("http://{addr}");
    let Ok(me) = post(&c, &base, "/v1/players", None, json!({ "name": format!("bot {k}") })).await else {
        st.failed.fetch_add(1, Relaxed);
        return;
    };
    let token = me["token"].as_str().unwrap_or("").to_string();
    // (a bot's own dice: when it hops, how long it stays away)
    let mut seed = 0x9e37_79b9u32.wrapping_mul(k as u32 + 1) | 1;
    let mut rnd = move || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as f64 / u32::MAX as f64
    };
    while Instant::now() < end {
        let world = match post(&c, &base, "/v1/sessions/public", Some(&token), json!({})).await {
            Ok(w) => w["id"].as_str().unwrap_or("").to_string(),
            Err(_) => {
                st.failed.fetch_add(1, Relaxed);
                tokio::time::sleep(Duration::from_millis(500)).await;
                continue;
            }
        };
        let Ok((ws, _)) = connect_async(format!("ws://{addr}/v1/worlds/{world}/ws?token={token}")).await else {
            st.failed.fetch_add(1, Relaxed);
            tokio::time::sleep(Duration::from_millis(500)).await;
            continue;
        };
        let (mut tx, mut rx) = ws.split();
        // (in: counted once the welcome has come; "the session is full" — the seat went to another: matchmaking again)
        let st2 = st.clone();
        let (in_tx, mut in_rx) = tokio::sync::oneshot::channel::<bool>();
        let reader = tokio::spawn(async move {
            let mut in_tx = Some(in_tx);
            while let Some(Ok(m)) = rx.next().await {
                let b = match m {
                    Message::Binary(b) => b,
                    Message::Close(f) => {
                        if f.is_some_and(|f| f.reason.contains("full")) {
                            st2.full.fetch_add(1, Relaxed);
                        }
                        break;
                    }
                    _ => continue,
                };
                let now = Instant::now();
                let live = now >= start && now < end;
                if live {
                    st2.bytes_in.fetch_add(b.len() as u64, Relaxed);
                    st2.got.fetch_add(1, Relaxed);
                }
                if b[0] == proto::TAG_POSES {
                    if !live {
                        continue;
                    }
                    st2.frames.fetch_add(1, Relaxed);
                    // A POSE'S WAY THROUGH: its sender's clock (ours: one process) against now, mod 65 536 ms
                    if let Some((_, players)) = proto::parse_poses_t(&b) {
                        let now16 = (epoch.elapsed().as_millis() & 0xffff) as u16;
                        for (_, t, _) in players {
                            let d = now16.wrapping_sub(t);
                            // (a newcomer is told where everyone last was: not a pose on its way)
                            if d < 3000 {
                                st2.way.add(d as f64);
                            }
                        }
                    }
                    continue;
                }
                if live {
                    st2.events.fetch_add(1, Relaxed);
                }
                let Some(v) = wire::decode_ev(&b) else { continue };
                if v["t"] == "welcome" {
                    if let Some(t) = in_tx.take() {
                        let _ = t.send(true);
                    }
                } else if v["t"] == "pong" && live {
                    let sent = v["n"].as_u64().unwrap_or(0) as f64 / 10.0;
                    st2.rtt.add(epoch.elapsed().as_secs_f64() * 1000.0 - sent);
                }
            }
        });
        let ok = tokio::time::timeout(Duration::from_secs(10), &mut in_rx).await.is_ok_and(|r| r.is_ok());
        if !ok {
            reader.abort();
            tokio::time::sleep(Duration::from_millis(200)).await;
            continue;
        }
        st.joins.fetch_add(1, Relaxed);
        st.in_now.fetch_add(1, Relaxed);
        // (how long this stay lasts: hops come at `hop_per_min` % a minute, spread as a player's whim is)
        let stay = if hop_per_min > 0.0 { Duration::from_secs_f64(-(1.0 - rnd()).max(1e-9).ln() * 6000.0 / hop_per_min) } else { Duration::from_secs(86400) };
        let leave = Instant::now() + stay;
        // (the game's rate: 30 poses a second since 2026-12-03 — RATE=20 the old)
        let rate: u32 = std::env::var("RATE").ok().and_then(|v| v.parse().ok()).unwrap_or(30);
        let mut tick = tokio::time::interval(Duration::from_micros(1_000_000 / rate as u64));
        tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        // (ten to a ring 30–75 m across, every room's the same place: all within 300 m — everyone at the full rate)
        let (r, ph) = (15.0 + (k % ROOM) as f32 * 2.5, (k % ROOM) as f32 * 0.63);
        let mut n = (rnd() * rate as f64) as u32;
        let mut gone = false;
        loop {
            tick.tick().await;
            let now = Instant::now();
            if now >= end {
                break;
            }
            if now >= leave {
                gone = true;
                break;
            }
            let ms = epoch.elapsed().as_millis();
            let a = ms as f32 / 1000.0 * 0.4 + ph;
            let e = Entity::new(0, 1, 0, [a.cos() * r, 70.0, a.sin() * r], [0.0, (a / 2.0).sin(), 0.0, (a / 2.0).cos()]);
            let f = proto::pose_frame_t((ms & 0xffff) as u16, &[e]);
            let live = now >= start;
            if live {
                st.bytes_out.fetch_add(f.len() as u64, Relaxed);
                st.sent.fetch_add(1, Relaxed);
            }
            if tx.send(Message::Binary(f.into())).await.is_err() {
                break;
            }
            n += 1;
            if n.is_multiple_of(rate) {
                // (the send time in tenths of a ms on the shared clock)
                let ping = wire::encode_intent(&json!({ "t": "ping", "req": null, "n": (epoch.elapsed().as_secs_f64() * 10_000.0) as u64 & 0xffff_ffff })).unwrap();
                if live {
                    st.bytes_out.fetch_add(ping.len() as u64, Relaxed);
                    st.sent.fetch_add(1, Relaxed);
                }
                if tx.send(Message::Binary(ping.into())).await.is_err() {
                    break;
                }
            }
        }
        st.in_now.fetch_sub(1, Relaxed);
        let _ = tx.close().await;
        reader.abort();
        if gone {
            st.hops.fetch_add(1, Relaxed);
            tokio::time::sleep(Duration::from_secs_f64(1.0 + rnd() * 2.0)).await;
        }
    }
}

#[tokio::main]
async fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let addr = a.first().cloned().unwrap_or_else(|| "127.0.0.1:5280".into());
    let rooms: usize = a.get(1).and_then(|s| s.parse().ok()).unwrap_or(100);
    let secs: u64 = a.get(2).and_then(|s| s.parse().ok()).unwrap_or(60);
    let hop: f64 = a.get(3).and_then(|s| s.parse().ok()).unwrap_or(6.0);
    let ramp: u64 = a.get(4).and_then(|s| s.parse().ok()).unwrap_or(20);
    let n = rooms * ROOM;
    let base = format!("http://{addr}");
    let c = reqwest::Client::builder().pool_max_idle_per_host(64).build().expect("client");
    let status = |c: reqwest::Client, base: String| async move { c.get(format!("{base}/v1/status")).send().await.ok()?.json::<Value>().await.ok() };
    let Some(s0) = status(c.clone(), base.clone()).await else {
        eprintln!("no server at {addr} (cd backend && cargo run --release)");
        std::process::exit(1);
    };
    let pid = s0["pid"].as_u64().unwrap_or(0);
    println!("{rooms} rooms × {ROOM} = {n} bots · {secs} s measured after a {ramp} s ramp · {hop} % hop a minute · server pid {pid}");
    let st = Arc::new(Stats {
        rtt: Hist::new(),
        way: Hist::new(),
        frames: AtomicU64::new(0),
        events: AtomicU64::new(0),
        bytes_in: AtomicU64::new(0),
        bytes_out: AtomicU64::new(0),
        sent: AtomicU64::new(0),
        got: AtomicU64::new(0),
        joins: AtomicU64::new(0),
        hops: AtomicU64::new(0),
        failed: AtomicU64::new(0),
        full: AtomicU64::new(0),
        in_now: AtomicU64::new(0),
    });
    let epoch = Instant::now();
    // (everyone in over `ramp` s, 5 s to settle, then the window)
    let start = epoch + Duration::from_secs(ramp + 5);
    let end = start + Duration::from_secs(secs);
    let mut tasks = Vec::with_capacity(n);
    for k in 0..n {
        let (addr, c, st) = (addr.clone(), c.clone(), st.clone());
        let wait = Duration::from_secs_f64(ramp as f64 * k as f64 / n as f64);
        tasks.push(tokio::spawn(async move {
            tokio::time::sleep(wait).await;
            bot(k, addr, c, st, epoch, start, end, hop).await
        }));
    }
    tokio::time::sleep_until(start.into()).await;
    let at_start = st.in_now.load(Relaxed);
    let cpu0 = ps(pid);
    let s1 = status(c.clone(), base.clone()).await.unwrap_or_default();
    println!("the window opens: {at_start} of {n} in · the server says {} players in {} rooms", s1["players"], s1["rooms"]);
    // (the memory's high mark, and the fewest in at once, read every 5 s through the window)
    let mut rss_max = cpu0.map_or(0.0, |c| c.1);
    let mut in_min = at_start;
    let mut rooms_max = s1["rooms"].as_u64().unwrap_or(0);
    while Instant::now() + Duration::from_secs(5) < end {
        tokio::time::sleep(Duration::from_secs(5)).await;
        if let Some((_, rss)) = ps(pid) {
            rss_max = rss_max.max(rss);
        }
        in_min = in_min.min(st.in_now.load(Relaxed));
        if let Some(s) = status(c.clone(), base.clone()).await {
            rooms_max = rooms_max.max(s["rooms"].as_u64().unwrap_or(0));
        }
    }
    tokio::time::sleep_until((end - Duration::from_millis(200)).into()).await;
    let cpu1 = ps(pid);
    let s2 = status(c.clone(), base.clone()).await.unwrap_or_default();
    for t in tasks {
        let _ = t.await;
    }
    let (nf, sf) = (n as f64, secs as f64);
    let per = |v: &AtomicU64| v.load(Relaxed) as f64 / nf / sf;
    // (on the wire: each frame its WebSocket header — 2 B from the server, 6 from a client, masked — and 40 B of
    //  TCP/IP when it travels alone; the server's writes are batched, so this is the upper bound)
    let (kin, kout) = (per(&st.bytes_in) / 1024.0, per(&st.bytes_out) / 1024.0);
    let (win, wout) = ((per(&st.bytes_in) + per(&st.got) * 42.0) / 1024.0, (per(&st.bytes_out) + per(&st.sent) * 46.0) / 1024.0);
    println!("players in: {at_start} at the start, never fewer than {in_min} · {} joins, {} hops, {} told \"full\", {} failed · up to {rooms_max} rooms", st.joins.load(Relaxed), st.hops.load(Relaxed), st.full.load(Relaxed), st.failed.load(Relaxed));
    println!("round trip:        p50 {:>4.0} ms · p99 {:>4.0} ms · max {:>4.0} ms   ({} pings)", st.rtt.pct(0.5), st.rtt.pct(0.99), st.rtt.max(), st.rtt.n());
    println!("a pose's way:      p50 {:>4.0} ms · p99 {:>4.0} ms · max {:>4.0} ms   ({} poses; a 50 ms tick waits 25 on average)", st.way.pct(0.5), st.way.pct(0.99), st.way.max(), st.way.n());
    println!("a player a second: {:.1} poses frames · {:.2} KB down, {:.2} KB up (payload) · ≤ {:.2} / {:.2} KB on the wire", per(&st.frames), kin, kout, win, wout);
    println!("all players:       {:.1} Mbit/s down, {:.1} Mbit/s up on the wire (≤)", win * nf * 8.0 / 1024.0, wout * nf * 8.0 / 1024.0);
    if let (Some(a), Some(b)) = (cpu0, cpu1) {
        println!("the server:        {:.2} cores · {:.0} MB at most", (b.0 - a.0) / sf, rss_max.max(b.1));
    }
    // (the server's minute under way at the end — it falls inside the window when the window is a minute or more)
    let m = &s2["running"];
    let q = |k: &str| format!("p50 {:.2} · p99 {:.2} · max {:.1}", m[k]["p50"].as_f64().unwrap_or(0.0), m[k]["p99"].as_f64().unwrap_or(0.0), m[k]["max"].as_f64().unwrap_or(0.0));
    println!("its own measures:  a message's wait for its room {} ms", q("queue"));
    println!("                   a tick behind its 50 ms       {} ms", q("late"));
    println!("                   a tick's work                 {} ms", q("tick"));
    println!("                   dropped {} · flooders {} · rooms closed {}", s2["totals"]["frames_dropped"], s2["totals"]["flooders"], s2["totals"]["rooms_closed"]);
}
