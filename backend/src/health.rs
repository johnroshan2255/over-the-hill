//! THE SERVER'S HEALTH (2026-12-13 — the user's spec «16. Real-Time Server Health Monitoring»): the box, this process,
//! the HTTP requests, the network, the database and the game's rooms, at `/health` (a page for a person, behind the
//! admin token) and `/api/health/*` (the same as JSON, and a live stream); `/healthz` and `/readyz` for machines.
//!
//! HOW IT STAYS CHEAP: one task samples everything (`spawn`): the quick measures every 5 s (CPU, memory, network, disk
//! I/O, the requests), the slow ones every 30 s (disk space, processes, the database, the services) — files under
//! /proc and one statvfs, never a shell command; the reading in a blocking thread, never on the request threads. Its
//! result is ONE snapshot, serialised once and handed to every dashboard (`snap`, the stream's `watch`); a request reads
//! the snapshot, it never measures. The requests are counted by a middleware (`track`) — atomics and a bounded
//! histogram a route (the router's own pattern — `/v1/saves/{player}` — never the path asked for); nothing is written to
//! the database for a request. The history is three bounded rings (an hour at 5 s, a day at a minute, a week at 5
//! minutes) — on disk only if asked (`OVERHILL_HEALTH_HISTORY`). Under pressure (CPU ≥ 90 % sustained) the sampling
//! slows to half and skips the process walk and the socket tables: the game first.
//!
//! WHAT ISN'T THERE is said so (`null` → N/A on the page): the server has no physics, no WebTransport, no separate
//! telemetry service — a game socket's pose frames are its "heartbeats". The service runs sandboxed
//! (`ProtectProc=invisible`): other users' processes (Caddy's) are hidden from it — Caddy is checked by its port.

use std::{
    collections::{HashMap, VecDeque},
    convert::Infallible,
    net::SocketAddr,
    path::PathBuf,
    sync::{
        Arc, Mutex, RwLock,
        atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering::Relaxed},
    },
    time::{Duration, Instant},
};

use axum::{
    Json,
    body::HttpBody as _,
    extract::{FromRequestParts, MatchedPath, Query, Request, State},
    http::{StatusCode, header, request::Parts},
    middleware::Next,
    response::{
        Html, IntoResponse, Response,
        sse::{Event, KeepAlive, Sse},
    },
};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::sync::watch;

use crate::{App, http::token_hash, stats::Hist, util::now_ms};

type Shared = Arc<App>;

// ---------------------------------------------------------------- the settings

/// Warning and critical levels.
#[derive(Clone, Copy, Debug)]
pub struct Thresholds {
    pub cpu: (f64, f64),
    pub ram: (f64, f64),
    pub disk: (f64, f64),
    pub steal: (f64, f64),
    pub queue: (f64, f64),
    pub errors: (f64, f64),
    pub latency: (f64, f64),
}

impl Default for Thresholds {
    fn default() -> Thresholds {
        Thresholds { cpu: (80.0, 95.0), ram: (80.0, 95.0), disk: (80.0, 95.0), steal: (5.0, 15.0), queue: (70.0, 90.0), errors: (2.0, 5.0), latency: (50.0, 200.0) }
    }
}

#[derive(Clone, Debug)]
pub struct HealthCfg {
    /// `OVERHILL_HEALTH=off`: no sampling (the request counters and the routes stay).
    pub on: bool,
    /// `OVERHILL_HEALTH_FAST` / `_SLOW` (s): the quick and the slow measures.
    pub fast: Duration,
    pub slow: Duration,
    /// `OVERHILL_HEALTH_SUSTAIN`: samples in a row over a level before it's a warning (and under it before it clears).
    pub sustain: u32,
    /// `OVERHILL_HEALTH_HISTORY`: a file the minute and 5-minute history is kept in (none: memory only).
    pub history_file: Option<PathBuf>,
    /// `OVERHILL_HEALTH_SERVICES=caddy=127.0.0.1:443,…`: services checked by their port.
    pub services: Vec<(String, SocketAddr)>,
    /// `OVERHILL_HEALTH_LOGS=/var/log/caddy/x.log,…`: log files whose size is shown.
    pub logs: Vec<PathBuf>,
    /// `OVERHILL_HEALTH_WARN=cpu=80/95,ram=80/95,disk=80/95,steal=5/15,queue=70/90,errors=2/5,latency=50/200`.
    pub warn: Thresholds,
}

impl Default for HealthCfg {
    fn default() -> HealthCfg {
        HealthCfg {
            on: true,
            fast: Duration::from_secs(5),
            slow: Duration::from_secs(30),
            sustain: 3,
            history_file: None,
            services: vec![("Caddy".into(), SocketAddr::from(([127, 0, 0, 1], 443)))],
            logs: vec![PathBuf::from("/var/log/caddy/beyondtheridge.log")],
            warn: Thresholds::default(),
        }
    }
}

impl HealthCfg {
    pub fn from_env(get: impl Fn(&str) -> Option<String>) -> anyhow::Result<HealthCfg> {
        let mut c = HealthCfg::default();
        if let Some(v) = get("OVERHILL_HEALTH") {
            c.on = !matches!(v.as_str(), "off" | "0" | "false");
        }
        if let Some(v) = get("OVERHILL_HEALTH_FAST") {
            c.fast = Duration::from_secs(v.parse::<u64>()?.max(1));
        }
        if let Some(v) = get("OVERHILL_HEALTH_SLOW") {
            c.slow = Duration::from_secs(v.parse::<u64>()?.max(1));
        }
        if let Some(v) = get("OVERHILL_HEALTH_SUSTAIN") {
            c.sustain = v.parse::<u32>()?.max(1);
        }
        c.history_file = get("OVERHILL_HEALTH_HISTORY").map(PathBuf::from);
        if let Some(v) = get("OVERHILL_HEALTH_SERVICES") {
            c.services = v
                .split(',')
                .filter_map(|s| s.split_once('='))
                .map(|(n, a)| Ok((n.trim().to_string(), a.trim().parse()?)))
                .collect::<anyhow::Result<_>>()?;
        }
        if let Some(v) = get("OVERHILL_HEALTH_LOGS") {
            c.logs = v.split(',').map(|s| PathBuf::from(s.trim())).filter(|p| !p.as_os_str().is_empty()).collect();
        }
        if let Some(v) = get("OVERHILL_HEALTH_WARN") {
            for part in v.split(',') {
                let Some((k, l)) = part.split_once('=') else { continue };
                let Some((w, cr)) = l.split_once('/') else { anyhow::bail!("OVERHILL_HEALTH_WARN: {part} — want name=warn/critical") };
                let pair = (w.trim().parse::<f64>()?, cr.trim().parse::<f64>()?);
                let t = &mut c.warn;
                match k.trim() {
                    "cpu" => t.cpu = pair,
                    "ram" => t.ram = pair,
                    "disk" => t.disk = pair,
                    "steal" => t.steal = pair,
                    "queue" => t.queue = pair,
                    "errors" => t.errors = pair,
                    "latency" => t.latency = pair,
                    o => anyhow::bail!("OVERHILL_HEALTH_WARN: no such measure {o}"),
                }
            }
        }
        Ok(c)
    }
}

// ---------------------------------------------------------------- the database's counters

/// The database's own measures (db.rs counts into it: its calls, the write-behind's batches) — a static, so the
/// writer's thread needs nothing handed to it.
pub struct DbMeter {
    pub ops: AtomicU64,
    /// Writes handed to the write-behind, and taken off its channel by the writer; rows waiting in its batch.
    pub queued: AtomicU64,
    pub taken: AtomicU64,
    pub pending: AtomicU64,
    fails: AtomicU64,
    busy: AtomicU64,
    batches: AtomicU64,
    rows: AtomicU64,
    batch_us: AtomicU64,
    batch_max_us: AtomicU64,
    last_write_ms: AtomicU64,
    pub last_backup_ms: AtomicU64,
    pub last_prune_ms: AtomicU64,
}

pub static DBM: DbMeter = DbMeter {
    ops: AtomicU64::new(0),
    queued: AtomicU64::new(0),
    taken: AtomicU64::new(0),
    pending: AtomicU64::new(0),
    fails: AtomicU64::new(0),
    busy: AtomicU64::new(0),
    batches: AtomicU64::new(0),
    rows: AtomicU64::new(0),
    batch_us: AtomicU64::new(0),
    batch_max_us: AtomicU64::new(0),
    last_write_ms: AtomicU64::new(0),
    last_backup_ms: AtomicU64::new(0),
    last_prune_ms: AtomicU64::new(0),
};

impl DbMeter {
    pub fn failed(&self, e: &rusqlite::Error) {
        self.fails.fetch_add(1, Relaxed);
        if let rusqlite::Error::SqliteFailure(f, _) = e
            && matches!(f.code, rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked)
        {
            self.busy.fetch_add(1, Relaxed);
        }
    }

    pub fn committed(&self, rows: u64, d: Duration) {
        let us = d.as_micros() as u64;
        self.batches.fetch_add(1, Relaxed);
        self.rows.fetch_add(rows, Relaxed);
        self.batch_us.fetch_add(us, Relaxed);
        self.batch_max_us.fetch_max(us, Relaxed);
        self.last_write_ms.store(now_ms(), Relaxed);
    }

    /// A write of its own (a report, a player's feats).
    pub fn single(&self) {
        self.rows.fetch_add(1, Relaxed);
        self.last_write_ms.store(now_ms(), Relaxed);
    }

    /// Writes waiting: on the channel, and in the batch.
    fn waiting(&self) -> u64 {
        self.queued.load(Relaxed).saturating_sub(self.taken.load(Relaxed)) + self.pending.load(Relaxed)
    }
}

/// The write-behind commits at 1000 rows (db.rs): its queue's "capacity" for the page's utilisation.
const DB_BATCH_CAP: f64 = 1000.0;

// ---------------------------------------------------------------- the requests

#[derive(Default)]
pub struct RouteMeter {
    total: AtomicU64,
    inflight: AtomicI64,
    errors: AtomicU64,
    hist: Hist,
}

pub struct HttpMeter {
    /// method → the router's pattern → its meter (both bounded: the router's routes, the methods named below).
    routes: RwLock<HashMap<&'static str, HashMap<String, Arc<RouteMeter>>>>,
    received: AtomicU64,
    completed: AtomicU64,
    inflight: AtomicI64,
    ok: AtomicU64,
    failed: AtomicU64,
    rejected: AtomicU64,
    limited: AtomicU64,
    timeouts: AtomicU64,
    server_err: AtomicU64,
    /// 100 … 599, one counter each.
    codes: Box<[AtomicU64]>,
    /// The game's requests' latency: since the start, and since the last sample (taken each time).
    all: Hist,
    win: Hist,
    bytes_in: AtomicU64,
    bytes_out: AtomicU64,
    /// The monitoring's own requests (this page, its APIs, /status, the probes): counted apart.
    monitor: AtomicU64,
    monitor_hist: Hist,
}

impl Default for HttpMeter {
    fn default() -> HttpMeter {
        HttpMeter {
            routes: Default::default(),
            received: Default::default(),
            completed: Default::default(),
            inflight: Default::default(),
            ok: Default::default(),
            failed: Default::default(),
            rejected: Default::default(),
            limited: Default::default(),
            timeouts: Default::default(),
            server_err: Default::default(),
            codes: (0..500).map(|_| AtomicU64::new(0)).collect(),
            all: Default::default(),
            win: Default::default(),
            bytes_in: Default::default(),
            bytes_out: Default::default(),
            monitor: Default::default(),
            monitor_hist: Default::default(),
        }
    }
}

fn method_name(m: &axum::http::Method) -> &'static str {
    match m.as_str() {
        "GET" => "GET",
        "POST" => "POST",
        "PUT" => "PUT",
        "PATCH" => "PATCH",
        "DELETE" => "DELETE",
        "HEAD" => "HEAD",
        "OPTIONS" => "OPTIONS",
        _ => "OTHER",
    }
}

/// The monitoring's own routes (kept apart from the game's).
fn is_monitor(route: &str) -> bool {
    route.starts_with("/health") || route.starts_with("/api/health") || matches!(route, "/healthz" | "/readyz" | "/monitor" | "/status" | "/v1/status")
}

impl HttpMeter {
    fn route(&self, method: &'static str, route: &str) -> Arc<RouteMeter> {
        if let Some(r) = self.routes.read().unwrap().get(method).and_then(|m| m.get(route)) {
            return r.clone();
        }
        self.routes.write().unwrap().entry(method).or_default().entry(route.to_string()).or_default().clone()
    }
}

/// A request in flight: let go when it ends however it ends (a client gone mid-way drops the future).
struct Flight(Shared, Arc<RouteMeter>);

impl Drop for Flight {
    fn drop(&mut self) {
        self.0.health.http.inflight.fetch_sub(1, Relaxed);
        self.1.inflight.fetch_sub(1, Relaxed);
    }
}

/// THE MIDDLEWARE: every request counted by its route's pattern and method — a few atomics, a histogram's bucket.
pub async fn track(State(app): State<Shared>, req: Request, next: Next) -> Response {
    let route = req.extensions().get::<MatchedPath>().map(|m| m.as_str().to_owned());
    let route = route.as_deref().unwrap_or("(no route)");
    let monitor = is_monitor(route);
    let bytes_in = req.headers().get(header::CONTENT_LENGTH).and_then(|v| v.to_str().ok()?.parse::<u64>().ok()).unwrap_or(0);
    let h = &app.health.http;
    let rm = h.route(method_name(req.method()), route);
    h.received.fetch_add(1, Relaxed);
    h.inflight.fetch_add(1, Relaxed);
    rm.inflight.fetch_add(1, Relaxed);
    let flight = Flight(app.clone(), rm.clone());
    let t0 = Instant::now();
    let res = next.run(req).await;
    let d = t0.elapsed();
    drop(flight);
    let code = res.status().as_u16();
    let out = res.body().size_hint().exact().or_else(|| res.headers().get(header::CONTENT_LENGTH).and_then(|v| v.to_str().ok()?.parse().ok())).unwrap_or(0);
    h.completed.fetch_add(1, Relaxed);
    rm.total.fetch_add(1, Relaxed);
    rm.hist.add(d);
    if let Some(c) = h.codes.get((code as usize).wrapping_sub(100)) {
        c.fetch_add(1, Relaxed);
    }
    match code {
        429 => h.limited.fetch_add(1, Relaxed),
        503 => h.rejected.fetch_add(1, Relaxed),
        408 | 504 => h.timeouts.fetch_add(1, Relaxed),
        c if c >= 400 => h.failed.fetch_add(1, Relaxed),
        _ => h.ok.fetch_add(1, Relaxed),
    };
    if code >= 500 {
        h.server_err.fetch_add(1, Relaxed);
    }
    if code >= 400 && code != 404 {
        rm.errors.fetch_add(1, Relaxed);
    }
    if monitor {
        h.monitor.fetch_add(1, Relaxed);
        h.monitor_hist.add(d);
    } else {
        h.all.add(d);
        h.win.add(d);
        h.bytes_in.fetch_add(bytes_in, Relaxed);
        h.bytes_out.fetch_add(out, Relaxed);
    }
    res
}

// ---------------------------------------------------------------- the history

/// One point: CPU %, RAM %, game requests a second, their p95 (ms), steal %, network in / out (KB/s), players.
const PT: usize = 8;
type Point = (u64, [f32; PT]);

struct Ring {
    cap: usize,
    v: VecDeque<Point>,
}

impl Ring {
    fn new(cap: usize) -> Ring {
        Ring { cap, v: VecDeque::with_capacity(cap) }
    }
    fn push(&mut self, p: Point) {
        if self.v.len() == self.cap {
            self.v.pop_front();
        }
        self.v.push_back(p);
    }
}

/// Points folded into a coarser one: the mean, but the worst p95 (index 3).
#[derive(Default)]
struct Acc {
    n: u32,
    sum: [f64; PT],
    p95: f32,
    t0: Option<u64>,
}

impl Acc {
    fn add(&mut self, p: &Point) {
        self.t0.get_or_insert(p.0);
        self.n += 1;
        for (s, v) in self.sum.iter_mut().zip(p.1) {
            *s += v as f64;
        }
        self.p95 = self.p95.max(p.1[3]);
    }
    /// Folded when its span is up.
    fn fold(&mut self, now: u64, span: u64) -> Option<Point> {
        let t0 = self.t0?;
        if now.saturating_sub(t0) + 1 < span || self.n == 0 {
            return None;
        }
        let mut v: [f32; PT] = std::array::from_fn(|i| (self.sum[i] / self.n as f64) as f32);
        v[3] = self.p95;
        *self = Acc::default();
        Some((now, v))
    }
}

struct History {
    s5: Ring,
    m1: Ring,
    m5: Ring,
    a1: Acc,
    a5: Acc,
    saved: Instant,
}

impl History {
    fn new(fast: Duration) -> History {
        History { s5: Ring::new((3600 / fast.as_secs().max(1)) as usize), m1: Ring::new(1440), m5: Ring::new(2016), a1: Acc::default(), a5: Acc::default(), saved: Instant::now() }
    }
    fn add(&mut self, p: Point) {
        self.s5.push(p);
        self.a1.add(&p);
        if let Some(m) = self.a1.fold(p.0, 60_000) {
            self.m1.push(m);
            self.a5.add(&m);
            if let Some(f) = self.a5.fold(p.0, 300_000) {
                self.m5.push(f);
            }
        }
    }
    fn bytes(&self) -> usize {
        (self.s5.cap + self.m1.cap + self.m5.cap) * std::mem::size_of::<Point>()
    }
}

// ---------------------------------------------------------------- the warnings

#[derive(Clone, serde::Serialize)]
struct Warning {
    key: &'static str,
    component: &'static str,
    level: &'static str,
    value: f64,
    threshold: f64,
    unit: &'static str,
    first_ms: u64,
    last_ms: u64,
    cleared_ms: Option<u64>,
    active: bool,
}

#[derive(Default)]
struct Warns {
    streak: HashMap<&'static str, (u32, u32)>,
    list: VecDeque<Warning>,
}

impl Warns {
    /// A measure judged: over its level `sustain` samples in a row → a warning (one a measure: an active one is
    /// updated, never repeated); under it as long → cleared.
    #[allow(clippy::too_many_arguments)]
    fn judge(&mut self, key: &'static str, component: &'static str, unit: &'static str, v: Option<f64>, (w, c): (f64, f64), sustain: u32, now: u64) {
        let Some(v) = v.filter(|v| v.is_finite()) else { return };
        let s = self.streak.entry(key).or_default();
        if v >= w {
            s.0 += 1;
            s.1 = 0;
        } else {
            s.1 += 1;
            s.0 = 0;
        }
        let (over, under) = *s;
        let active = self.list.iter_mut().find(|x| x.key == key && x.active);
        if over >= sustain {
            let level = if v >= c { "critical" } else { "warning" };
            match active {
                Some(a) => {
                    a.value = v;
                    a.last_ms = now;
                    // (a warning that becomes critical stays critical till it clears)
                    if level == "critical" {
                        a.level = level;
                        a.threshold = c;
                    }
                }
                None => {
                    if self.list.len() >= 50 {
                        // (the oldest cleared one goes first)
                        match self.list.iter().position(|x| !x.active) {
                            Some(i) => drop(self.list.remove(i)),
                            None => drop(self.list.pop_front()),
                        }
                    }
                    self.list.push_back(Warning { key, component, level, value: v, threshold: if level == "critical" { c } else { w }, unit, first_ms: now, last_ms: now, cleared_ms: None, active: true });
                }
            }
        } else if under >= sustain
            && let Some(a) = active
        {
            a.active = false;
            a.cleared_ms = Some(now);
        }
    }
}

// ---------------------------------------------------------------- the state

pub struct Health {
    pub cfg: HealthCfg,
    pub http: HttpMeter,
    started: Instant,
    /// The last snapshot (the APIs read it), and the same serialised for the stream.
    snap: RwLock<Arc<Value>>,
    tx: watch::Sender<Arc<str>>,
    hist: Mutex<History>,
    warns: Mutex<Warns>,
    sse: AtomicI64,
    /// The database answered at its last check (`/readyz`).
    db_ok: AtomicBool,
    pressure: AtomicBool,
}

impl Health {
    pub fn new(cfg: HealthCfg) -> Health {
        let (tx, _) = watch::channel(Arc::<str>::from("{}"));
        let hist = History::new(cfg.fast);
        Health {
            cfg,
            http: HttpMeter::default(),
            started: Instant::now(),
            snap: RwLock::new(Arc::new(json!({}))),
            tx,
            hist: Mutex::new(hist),
            warns: Mutex::default(),
            sse: AtomicI64::new(0),
            db_ok: AtomicBool::new(true),
            pressure: AtomicBool::new(false),
        }
    }
}

// ---------------------------------------------------------------- reading the box (Linux; elsewhere: nothing)

fn read(p: &str) -> Option<String> {
    std::fs::read_to_string(p).ok()
}

const TICK: f64 = 100.0; // (USER_HZ on Linux)
const PAGE: u64 = 4096;

/// /proc/stat's cpu lines: user nice system idle iowait irq softirq steal (jiffies) — the whole first, then each core.
fn cpu_times() -> Vec<[u64; 8]> {
    read("/proc/stat")
        .map(|s| {
            s.lines()
                .take_while(|l| l.starts_with("cpu"))
                .map(|l| {
                    let mut v = [0u64; 8];
                    for (i, x) in l.split_whitespace().skip(1).take(8).enumerate() {
                        v[i] = x.parse().unwrap_or(0);
                    }
                    v
                })
                .collect()
        })
        .unwrap_or_default()
}

/// The share of each part over the interval (%): [busy, user, system, idle, iowait, steal].
fn cpu_pct(a: &[u64; 8], b: &[u64; 8]) -> [f64; 6] {
    let d: Vec<f64> = (0..8).map(|i| b[i].saturating_sub(a[i]) as f64).collect();
    let total: f64 = d.iter().sum::<f64>().max(1.0);
    let idle = d[3] + d[4];
    let p = |x: f64| x * 100.0 / total;
    [p(total - idle), p(d[0] + d[1]), p(d[2] + d[5] + d[6]), p(d[3]), p(d[4]), p(d[7])]
}

fn meminfo() -> HashMap<String, u64> {
    read("/proc/meminfo")
        .map(|s| {
            s.lines()
                .filter_map(|l| {
                    let (k, v) = l.split_once(':')?;
                    Some((k.to_string(), v.split_whitespace().next()?.parse::<u64>().ok()? * 1024))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// A process's /proc/<pid>/stat: its name, CPU ticks (user + system), threads, start (ticks after boot), RSS (bytes).
struct ProcStat {
    name: String,
    ticks: u64,
    threads: u64,
    start: u64,
    rss: u64,
}

fn proc_stat(pid: &str) -> Option<ProcStat> {
    let s = read(&format!("/proc/{pid}/stat"))?;
    let (a, b) = (s.find('(')?, s.rfind(')')?);
    let f: Vec<&str> = s[b + 2..].split_whitespace().collect();
    let n = |i: usize| f.get(i).and_then(|x| x.parse::<u64>().ok()).unwrap_or(0);
    Some(ProcStat { name: s[a + 1..b].to_string(), ticks: n(11) + n(12), threads: n(17), start: n(19), rss: n(21) * PAGE })
}

fn uptime_s() -> Option<f64> {
    read("/proc/uptime")?.split_whitespace().next()?.parse().ok()
}

/// A whole disk, not a partition (sda, vdb, xvda, nvme0n1, mmcblk0).
fn whole_disk(n: &str) -> bool {
    let tail_alpha = |p: &str| n.strip_prefix(p).is_some_and(|r| !r.is_empty() && r.chars().all(|c| c.is_ascii_lowercase()));
    let nv = n.strip_prefix("nvme").is_some_and(|r| r.split_once('n').is_some_and(|(a, b)| !a.is_empty() && a.chars().all(|c| c.is_ascii_digit()) && !b.is_empty() && b.chars().all(|c| c.is_ascii_digit())));
    tail_alpha("sd") || tail_alpha("vd") || tail_alpha("xvd") || nv || n.strip_prefix("mmcblk").is_some_and(|r| !r.is_empty() && r.chars().all(|c| c.is_ascii_digit()))
}

/// /proc/diskstats: reads, sectors read, writes, sectors written, ms busy.
fn diskstats() -> HashMap<String, [u64; 5]> {
    read("/proc/diskstats")
        .map(|s| {
            s.lines()
                .filter_map(|l| {
                    let f: Vec<&str> = l.split_whitespace().collect();
                    let name = *f.get(2)?;
                    if !whole_disk(name) {
                        return None;
                    }
                    let n = |i: usize| f.get(i).and_then(|x| x.parse::<u64>().ok()).unwrap_or(0);
                    Some((name.to_string(), [n(3), n(5), n(7), n(9), n(12)]))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// /proc/net/dev: rx bytes, packets, errors, drops; tx the same.
fn netdev() -> Vec<(String, [u64; 8])> {
    read("/proc/net/dev")
        .map(|s| {
            s.lines()
                .skip(2)
                .filter_map(|l| {
                    let (name, rest) = l.split_once(':')?;
                    let f: Vec<u64> = rest.split_whitespace().map(|x| x.parse().unwrap_or(0)).collect();
                    if f.len() < 12 {
                        return None;
                    }
                    Some((name.trim().to_string(), [f[0], f[1], f[2], f[3], f[8], f[9], f[10], f[11]]))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Sockets: TCP (all, established, listening), UDP.
fn sockets() -> Option<(u64, u64, u64, u64)> {
    let mut tcp = (0, 0, 0);
    let mut any = false;
    for f in ["/proc/net/tcp", "/proc/net/tcp6"] {
        if let Some(s) = read(f) {
            any = true;
            for l in s.lines().skip(1) {
                tcp.0 += 1;
                match l.split_whitespace().nth(3) {
                    Some("01") => tcp.1 += 1,
                    Some("0A") => tcp.2 += 1,
                    _ => {}
                }
            }
        }
    }
    let udp = ["/proc/net/udp", "/proc/net/udp6"].iter().filter_map(|f| read(f)).map(|s| s.lines().count().saturating_sub(1) as u64).sum();
    any.then_some((tcp.0, tcp.1, tcp.2, udp))
}

#[cfg(unix)]
fn statvfs(p: &str) -> Option<[u64; 5]> {
    let c = std::ffi::CString::new(p).ok()?;
    // SAFETY: a zeroed statvfs is a valid out-parameter; the path is a NUL-terminated string that outlives the call.
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 {
        return None;
    }
    let f = s.f_frsize as u64;
    let (blocks, bfree, bavail) = (s.f_blocks as u64, s.f_bfree as u64, s.f_bavail as u64);
    // total, used, available (to a user), inodes, inodes free
    Some([blocks * f, (blocks - bfree) * f, bavail * f, s.f_files as u64, s.f_favail as u64])
}

#[cfg(not(unix))]
fn statvfs(_: &str) -> Option<[u64; 5]> {
    None
}

/// The mounted file systems that hold files (no proc, tmpfs, overlays), one a device.
fn mounts() -> Vec<(String, String, String)> {
    const REAL: [&str; 9] = ["ext4", "ext3", "ext2", "xfs", "btrfs", "vfat", "f2fs", "zfs", "jfs"];
    let mut seen = std::collections::HashSet::new();
    read("/proc/self/mounts")
        .map(|s| {
            s.lines()
                .filter_map(|l| {
                    let f: Vec<&str> = l.split_whitespace().collect();
                    let (dev, at, fs) = (*f.first()?, *f.get(1)?, *f.get(2)?);
                    (REAL.contains(&fs) && seen.insert(dev.to_string())).then(|| (dev.to_string(), at.replace("\\040", " "), fs.to_string()))
                })
                .collect()
        })
        .unwrap_or_default()
}

fn file_size(p: &std::path::Path) -> Option<u64> {
    std::fs::metadata(p).ok().map(|m| m.len())
}

/// Once at the start: what the box is.
fn static_info() -> Value {
    let os = read("/etc/os-release").and_then(|s| s.lines().find_map(|l| l.strip_prefix("PRETTY_NAME=").map(|v| v.trim_matches('"').to_string())));
    let model = read("/proc/cpuinfo").and_then(|s| s.lines().find_map(|l| l.strip_prefix("model name").and_then(|r| r.split_once(':')).map(|(_, v)| v.trim().to_string())));
    json!({
        "hostname": read("/proc/sys/kernel/hostname").map(|s| s.trim().to_string()),
        "os": os.unwrap_or_else(|| std::env::consts::OS.to_string()),
        "kernel": read("/proc/sys/kernel/osrelease").map(|s| s.trim().to_string()),
        "arch": std::env::consts::ARCH,
        "cpu_model": model,
        "cores": std::thread::available_parallelism().map(|n| n.get()).ok(),
    })
}

// ---------------------------------------------------------------- the sampler

/// What the last sample read, for the rates.
#[derive(Default)]
struct Prev {
    at: Option<Instant>,
    cpu: Vec<[u64; 8]>,
    self_ticks: u64,
    disk: HashMap<String, [u64; 5]>,
    net: HashMap<String, [u64; 8]>,
    procs: HashMap<u32, u64>,
    procs_at: Option<Instant>,
}

/// The box read in a blocking thread: the quick part always, the slow part when due.
fn sample_box(p: &mut Prev, slow: bool, pressure: bool, cfg: &HealthCfg, db_files: &[PathBuf]) -> Value {
    let now = Instant::now();
    let dt = p.at.map(|a| now.duration_since(a).as_secs_f64()).unwrap_or(0.0).max(1e-3);
    let first = p.at.is_none();
    p.at = Some(now);
    // CPU
    let cpu = cpu_times();
    let pct: Vec<[f64; 6]> = if p.cpu.len() == cpu.len() { p.cpu.iter().zip(&cpu).map(|(a, b)| cpu_pct(a, b)).collect() } else { vec![] };
    p.cpu = cpu;
    let me = proc_stat("self");
    let self_cpu = me.as_ref().map(|m| {
        let d = m.ticks.saturating_sub(p.self_ticks);
        p.self_ticks = m.ticks;
        if first { 0.0 } else { d as f64 / TICK / dt * 100.0 }
    });
    let cpu_json = pct.first().map(|t| {
        json!({ "total": t[0], "user": t[1], "system": t[2], "idle": t[3], "iowait": t[4], "steal": t[5],
            "cores": pct[1..].iter().map(|c| c[0]).collect::<Vec<_>>(), "process": self_cpu })
    });
    // memory
    let m = meminfo();
    let g = |k: &str| m.get(k).copied();
    let mem_json = g("MemTotal").map(|total| {
        let avail = g("MemAvailable").unwrap_or(0);
        let cached = g("Cached").unwrap_or(0) + g("SReclaimable").unwrap_or(0);
        let (st, sf) = (g("SwapTotal").unwrap_or(0), g("SwapFree").unwrap_or(0));
        json!({ "total": total, "used": total.saturating_sub(avail), "available": avail, "free": g("MemFree"),
            "cached": cached, "buffers": g("Buffers"), "pct": total.saturating_sub(avail) as f64 * 100.0 / total.max(1) as f64,
            "swap_total": st, "swap_used": st.saturating_sub(sf), "process_rss": me.as_ref().map(|m| m.rss) })
    });
    // disk I/O
    let ds = diskstats();
    let io: Vec<Value> = ds
        .iter()
        .filter_map(|(n, b)| {
            let a = p.disk.get(n)?;
            let d = |i: usize| b[i].saturating_sub(a[i]) as f64 / dt;
            Some(json!({ "device": n, "read_bps": d(1) * 512.0, "write_bps": d(3) * 512.0, "read_iops": d(0), "write_iops": d(2), "util": (d(4) / 10.0).min(100.0) }))
        })
        .collect();
    p.disk = ds;
    // network
    let nd = netdev();
    let mut host = [0f64; 8];
    let mut totals = [0u64; 8];
    let ifs: Vec<Value> = nd
        .iter()
        .map(|(n, b)| {
            let rate: Option<Vec<f64>> = p.net.get(n).map(|a| (0..8).map(|i| b[i].saturating_sub(a[i]) as f64 / dt).collect());
            if n != "lo" {
                for i in 0..8 {
                    totals[i] += b[i];
                    host[i] += rate.as_ref().map_or(0.0, |r| r[i]);
                }
            }
            json!({ "name": n, "rx_bps": rate.as_ref().map(|r| r[0]), "tx_bps": rate.as_ref().map(|r| r[4]),
                "rx_pps": rate.as_ref().map(|r| r[1]), "tx_pps": rate.as_ref().map(|r| r[5]),
                "rx_bytes": b[0], "tx_bytes": b[4], "errors": b[2] + b[6], "dropped": b[3] + b[7] })
        })
        .collect();
    p.net = nd.into_iter().collect();
    let socks = if pressure { None } else { sockets() };
    let mut out = json!({
        "cpu": cpu_json,
        "memory": mem_json,
        "load": read("/proc/loadavg").map(|s| s.split_whitespace().take(3).filter_map(|x| x.parse::<f64>().ok()).collect::<Vec<_>>()),
        "uptime_s": uptime_s(),
        "io": io,
        "net": { "interfaces": ifs, "host": { "rx_bps": host[0], "tx_bps": host[4], "rx_pps": host[1], "tx_pps": host[5],
            "rx_bytes": totals[0], "tx_bytes": totals[4], "errors": totals[2] + totals[6], "dropped": totals[3] + totals[7] },
            "tcp": socks.map(|s| s.0), "established": socks.map(|s| s.1), "listening": socks.map(|s| s.2), "udp": socks.map(|s| s.3) },
        "process": me.as_ref().map(|m| json!({ "threads": m.threads, "rss": m.rss, "cpu": self_cpu })),
    });
    if !slow {
        return out;
    }
    // ---- the slow part: disk space, files, processes, services
    let disks: Vec<Value> = mounts()
        .into_iter()
        .filter_map(|(dev, at, fs)| {
            let s = statvfs(&at)?;
            Some(json!({ "device": dev, "mount": at, "fs": fs, "total": s[0], "used": s[1], "available": s[2],
                "pct": s[1] as f64 * 100.0 / (s[1] + s[2]).max(1) as f64, "inodes": s[3], "inodes_free": s[4] }))
        })
        .collect();
    let files = json!({
        "db": file_size(&db_files[0]), "wal": file_size(&db_files[1]),
        "logs": cfg.logs.iter().map(|l| json!({ "path": l, "size": file_size(l) })).collect::<Vec<_>>(),
    });
    let procs = if pressure {
        Value::Null
    } else {
        let up = uptime_s().unwrap_or(0.0);
        let dtp = p.procs_at.map(|a| now.duration_since(a).as_secs_f64()).unwrap_or(0.0);
        let mut seen = HashMap::new();
        let mut list: Vec<(u32, ProcStat, Option<f64>)> = std::fs::read_dir("/proc")
            .map(|d| {
                d.filter_map(|e| {
                    let e = e.ok()?;
                    let pid: u32 = e.file_name().to_str()?.parse().ok()?;
                    let s = proc_stat(&pid.to_string())?;
                    let cpu = p.procs.get(&pid).filter(|_| dtp > 0.0).map(|&t| s.ticks.saturating_sub(t) as f64 / TICK / dtp * 100.0);
                    seen.insert(pid, s.ticks);
                    Some((pid, s, cpu))
                })
                .collect()
            })
            .unwrap_or_default();
        p.procs = seen;
        p.procs_at = Some(now);
        let row = |(pid, s, cpu): &(u32, ProcStat, Option<f64>)| json!({ "pid": pid, "name": s.name, "cpu": cpu, "rss": s.rss, "threads": s.threads, "uptime_s": (up - s.start as f64 / TICK).max(0.0) });
        let visible = list.len();
        list.sort_by(|a, b| b.2.unwrap_or(0.0).total_cmp(&a.2.unwrap_or(0.0)));
        let by_cpu: Vec<Value> = list.iter().take(5).map(row).collect();
        list.sort_by_key(|x| std::cmp::Reverse(x.1.rss));
        let by_mem: Vec<Value> = list.iter().take(5).map(row).collect();
        json!({ "visible": visible, "by_cpu": by_cpu, "by_mem": by_mem })
    };
    let services: Vec<Value> = cfg
        .services
        .iter()
        .map(|(n, a)| {
            let t0 = Instant::now();
            let up = std::net::TcpStream::connect_timeout(a, Duration::from_millis(300)).is_ok();
            json!({ "name": n, "check": format!("port {}", a.port()), "status": if up { "running" } else { "stopped" }, "ms": t0.elapsed().as_secs_f64() * 1000.0 })
        })
        .collect();
    out["disks"] = json!(disks);
    out["files"] = files;
    out["processes"] = procs;
    out["services"] = json!(services);
    out
}

/// The rates the async side keeps (counters → a second).
#[derive(Default)]
struct Rates {
    at: Option<Instant>,
    http: [u64; 3],
    routes: HashMap<String, u64>,
    game: [u64; 6],
    rps_peak: f64,
}

fn per(now: u64, was: u64, dt: f64) -> f64 {
    now.saturating_sub(was) as f64 / dt
}

/// THE SAMPLER (one task): every `fast` the quick measures, every `slow` the rest; the snapshot made and handed out.
pub fn spawn(app: Shared) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let h = app.health.clone();
        if !h.cfg.on {
            return;
        }
        let info = tokio::task::spawn_blocking(static_info).await.unwrap_or(Value::Null);
        load_history(&h).await;
        let prev = Arc::new(Mutex::new(Prev::default()));
        let mut rates = Rates::default();
        let mut slow_cache = json!({});
        let mut db_cache = Value::Null;
        let mut last_slow: Option<Instant> = None;
        let mut cost_us = 0u64;
        let mut cost_since = Instant::now();
        let mut monitor_cpu = 0.0;
        let db_file = app.db.file();
        let db_files = Arc::new([db_file.clone(), PathBuf::from(format!("{}-wal", db_file.display()))]);
        loop {
            let pressure = h.pressure.load(Relaxed);
            let k = if pressure { 2 } else { 1 };
            let t0 = Instant::now();
            let slow = last_slow.is_none_or(|t| t.elapsed() >= h.cfg.slow * k);
            if slow {
                last_slow = Some(Instant::now());
                let tq = Instant::now();
                let r = app.db.health_counts().await;
                h.db_ok.store(r.is_ok(), Relaxed);
                let (players, worlds, ms) = r.as_ref().map_or((None, None, None), |&(p, w, ms)| (Some(p), Some(w), Some(ms)));
                db_cache = json!({ "available": r.is_ok(), "error": r.as_ref().err().map(|e| e.to_string()), "probe_ms": ms,
                    "players": players, "sessions": worlds, "checked_ms": now_ms(), "probe_wait_ms": tq.elapsed().as_secs_f64() * 1000.0 });
            }
            let (p, cfg, files) = (prev.clone(), h.cfg.clone(), db_files.clone());
            let tb = Instant::now();
            let sys = tokio::task::spawn_blocking(move || {
                let t = Instant::now();
                let v = sample_box(&mut p.lock().unwrap(), slow, pressure, &cfg, &files[..]);
                (v, t.elapsed())
            })
            .await;
            let (sys, box_time) = sys.unwrap_or((Value::Null, tb.elapsed()));
            if slow {
                for k in ["disks", "files", "processes", "services"] {
                    if let Some(v) = sys.get(k) {
                        slow_cache[k] = v.clone();
                    }
                }
            }
            let tw = tb.elapsed();
            let rooms = app.hub.room_sizes().await;
            let snap = build(&app, &h, &info, &sys, &slow_cache, &db_cache, &mut rates, monitor_cpu, pressure, &rooms);
            // the pressure: CPU ≥ 90 % for `sustain` samples → half the sampling, no process walk or socket tables
            let busy = snap["cpu"]["total"].as_f64();
            judge_pressure(&h, busy);
            let text: Arc<str> = Arc::from(snap.to_string());
            *h.snap.write().unwrap() = Arc::new(snap);
            h.tx.send_replace(text);
            // the monitor's own cost: the time its work took (the box read + the snapshot), a share of the wall clock
            cost_us += (box_time + t0.elapsed().saturating_sub(tw)).as_micros() as u64;
            if cost_since.elapsed() >= Duration::from_secs(60) {
                monitor_cpu = cost_us as f64 / cost_since.elapsed().as_micros() as f64 * 100.0;
                cost_us = 0;
                cost_since = Instant::now();
            }
            save_history(&h).await;
            tokio::time::sleep(h.cfg.fast * k).await;
        }
    })
}

fn judge_pressure(h: &Health, busy: Option<f64>) {
    let Some(b) = busy else { return };
    let mut w = h.warns.lock().unwrap();
    let s = w.streak.entry("_pressure").or_default();
    if b >= 90.0 {
        s.0 += 1;
        s.1 = 0;
    } else if b < 70.0 {
        s.1 += 1;
        s.0 = 0;
    }
    if s.0 >= h.cfg.sustain {
        h.pressure.store(true, Relaxed);
    } else if s.1 >= h.cfg.sustain {
        h.pressure.store(false, Relaxed);
    }
}

#[allow(clippy::too_many_arguments)]
fn build(app: &Shared, h: &Health, info: &Value, sys: &Value, slow: &Value, db: &Value, r: &mut Rates, monitor_cpu: f64, pressure: bool, rooms: &[u32]) -> Value {
    let now = Instant::now();
    let ms = now_ms();
    let dt = r.at.map(|a| now.duration_since(a).as_secs_f64()).unwrap_or(0.0);
    let first = r.at.is_none();
    r.at = Some(now);
    let dt = dt.max(1e-3);
    // ---- the requests
    let m = &h.http;
    let total = m.completed.load(Relaxed);
    let game_total = total.saturating_sub(m.monitor.load(Relaxed));
    let errs = m.server_err.load(Relaxed);
    let rps = if first { 0.0 } else { per(game_total, r.http[0], dt) };
    let err_window = game_total.saturating_sub(r.http[0]);
    let err_rate = (err_window >= 20).then(|| errs.saturating_sub(r.http[1]) as f64 * 100.0 / err_window as f64);
    let mon_rps = if first { 0.0 } else { per(m.monitor.load(Relaxed), r.http[2], dt) };
    r.http = [game_total, errs, m.monitor.load(Relaxed)];
    r.rps_peak = r.rps_peak.max(rps);
    let win = m.win.take_quant();
    let all = m.all.read();
    let mut routes: Vec<Value> = vec![];
    for (method, by) in m.routes.read().unwrap().iter() {
        for (route, rm) in by {
            let key = format!("{method} {route}");
            let t = rm.total.load(Relaxed);
            let was = r.routes.insert(key, t).unwrap_or(t);
            let q = rm.hist.read();
            routes.push(json!({ "route": route, "method": method, "monitor": is_monitor(route), "total": t,
                "rps": if first { 0.0 } else { per(t, was, dt) }, "inflight": rm.inflight.load(Relaxed),
                "p50": q.p50, "p95": q.p95, "p99": q.p99, "max": q.max, "errors": rm.errors.load(Relaxed) }));
        }
    }
    routes.sort_by(|a, b| b["total"].as_u64().cmp(&a["total"].as_u64()));
    let codes: serde_json::Map<String, Value> = m.codes.iter().enumerate().filter_map(|(i, c)| {
        let n = c.load(Relaxed);
        (n > 0).then(|| ((i + 100).to_string(), json!(n)))
    }).collect();
    let requests = json!({
        "received": m.received.load(Relaxed), "completed": total, "inflight": m.inflight.load(Relaxed),
        "rps": rps, "rps_peak": r.rps_peak, "monitor_rps": mon_rps, "game_total": game_total, "monitor_total": m.monitor.load(Relaxed),
        "ok": m.ok.load(Relaxed), "failed": m.failed.load(Relaxed), "rejected": m.rejected.load(Relaxed),
        "limited": m.limited.load(Relaxed), "timeouts": m.timeouts.load(Relaxed), "error_rate": err_rate,
        "codes": codes, "latency": { "window": win, "all": all, "monitor": m.monitor_hist.read() },
        "bytes_in": m.bytes_in.load(Relaxed), "bytes_out": m.bytes_out.load(Relaxed), "routes": routes,
    });
    // ---- the game (stats.rs: the running minute's waits) and its "telemetry"
    let st = &app.stats;
    let run = st.running(now);
    let g = [st.frames_in.load(Relaxed), st.frames_out.load(Relaxed), st.udp_in.load(Relaxed), st.udp_out.load(Relaxed), st.bytes_in.load(Relaxed), st.bytes_out.load(Relaxed)];
    let gr: Vec<f64> = (0..6).map(|i| if first { 0.0 } else { per(g[i], r.game[i], dt) }).collect();
    r.game = g;
    let players: u32 = rooms.iter().sum();
    let beats_s = gr[0] + gr[2];
    let wait = DBM.waiting();
    let game = json!({
        "players": players, "rooms": rooms.len(), "per_room": rooms, "tick_hz": 20, "tick": run.tick, "late": run.late,
        "missed_ticks": st.late.over(50_000.0), "physics": null, "network": run.queue,
        "messages_in_s": gr[0] + gr[2], "messages_out_s": gr[1] + gr[3], "websockets": st.conns.load(Relaxed),
        "webrtc": app.udp.is_some().then(|| st.udp_players.load(Relaxed)), "webtransport": null,
        "joins": st.joins.load(Relaxed), "draining": app.draining.load(Relaxed), "minute_s": run.seconds,
    });
    let telemetry = json!({
        "sessions": players, "sockets": st.conns.load(Relaxed), "beats_s": beats_s, "beats_total": g[0] + g[2],
        "processed": (g[0] + g[2]).saturating_sub(st.dropped.load(Relaxed)), "duplicates": null, "invalid": null,
        "dropped": st.dropped.load(Relaxed), "flooders": st.flooders.load(Relaxed), "expired": st.closed.load(Relaxed),
        "queue": wait, "queue_cap": DB_BATCH_CAP, "queue_pct": wait as f64 * 100.0 / DB_BATCH_CAP,
        "last_flush_ms": nz(DBM.last_write_ms.load(Relaxed)), "processing": run.queue,
        "sse": h.sse.load(Relaxed), "kb_in_s": gr[4] / 1024.0, "kb_out_s": gr[5] / 1024.0,
    });
    // ---- the database
    let batches = DBM.batches.load(Relaxed);
    let mut database = db.clone();
    if database.is_null() {
        database = json!({});
    }
    let rows = DBM.rows.load(Relaxed);
    database["files"] = slow["files"].clone();
    database["ops"] = json!(DBM.ops.load(Relaxed));
    database["pending"] = json!(wait);
    database["rows_written"] = json!(rows);
    database["batches"] = json!(batches);
    database["batch_avg_ms"] = json!((batches > 0).then(|| DBM.batch_us.load(Relaxed) as f64 / batches as f64 / 1000.0));
    database["batch_max_ms"] = json!(DBM.batch_max_us.load(Relaxed) as f64 / 1000.0);
    database["failed"] = json!(DBM.fails.load(Relaxed));
    database["busy"] = json!(DBM.busy.load(Relaxed));
    database["last_write_ms"] = json!(nz(DBM.last_write_ms.load(Relaxed)));
    database["last_backup_ms"] = json!(nz(DBM.last_backup_ms.load(Relaxed)));
    database["last_prune_ms"] = json!(nz(DBM.last_prune_ms.load(Relaxed)));
    database["pool"] = json!("one connection, one writer thread");
    // ---- the services: this process (the game server and its telemetry) and the ones checked by their port
    let late99 = run.late.p99;
    let me_status = if app.draining.load(Relaxed) || late99 > 100.0 { "degraded" } else { "running" };
    let mut services = vec![json!({ "name": "Game server (overhill-server)", "check": "this process", "status": me_status }),
        json!({ "name": "Telemetry (the game server's sockets)", "check": "this process", "status": me_status })];
    if let Some(a) = slow["services"].as_array() {
        services.extend(a.iter().cloned());
    }
    // ---- the history and the warnings
    let cpu = sys["cpu"]["total"].as_f64();
    let ram = sys["memory"]["pct"].as_f64();
    let steal = sys["cpu"]["steal"].as_f64();
    let disk = slow["disks"].as_array().and_then(|d| d.iter().filter_map(|x| x["pct"].as_f64()).reduce(f64::max));
    let point: [f32; PT] = [
        cpu.unwrap_or(0.0) as f32,
        ram.unwrap_or(0.0) as f32,
        rps as f32,
        win.p95 as f32,
        steal.unwrap_or(0.0) as f32,
        (sys["net"]["host"]["rx_bps"].as_f64().unwrap_or(0.0) / 1024.0) as f32,
        (sys["net"]["host"]["tx_bps"].as_f64().unwrap_or(0.0) / 1024.0) as f32,
        players as f32,
    ];
    if !first {
        h.hist.lock().unwrap().add((ms, point));
    }
    let t = h.cfg.warn;
    let sus = h.cfg.sustain;
    let warnings = {
        let mut w = h.warns.lock().unwrap();
        if !first {
            w.judge("cpu", "CPU", "%", cpu, t.cpu, sus, ms);
            w.judge("ram", "Memory", "%", ram, t.ram, sus, ms);
            w.judge("disk", "Disk", "%", disk, t.disk, sus, ms);
            w.judge("steal", "CPU steal (shared VPS)", "%", steal, t.steal, sus, ms);
            w.judge("queue", "Database write queue", "%", Some(wait as f64 * 100.0 / DB_BATCH_CAP), t.queue, sus, ms);
            w.judge("errors", "HTTP 5xx rate", "%", err_rate, t.errors, sus, ms);
            w.judge("latency", "Pose processing p95", "ms", (run.queue.n > 0).then_some(run.queue.p95), t.latency, sus, ms);
        }
        w.list.iter().rev().cloned().collect::<Vec<_>>()
    };
    let level = if warnings.iter().any(|w| w.active && w.level == "critical") {
        "critical"
    } else if warnings.iter().any(|w| w.active) {
        "warning"
    } else {
        "ok"
    };
    let hist_bytes = h.hist.lock().unwrap().bytes();
    let route_n = routes.len();
    json!({
        "at_ms": ms,
        "status": if app.draining.load(Relaxed) { "draining" } else { level },
        "overview": {
            "info": info, "uptime_s": sys["uptime_s"], "service_uptime_s": app.started.elapsed().as_secs(),
            "monitor_uptime_s": h.started.elapsed().as_secs(), "server_time_ms": ms, "load": sys["load"],
            "version": env!("CARGO_PKG_VERSION"), "pid": std::process::id(),
        },
        "cpu": sys["cpu"],
        "memory": sys["memory"],
        "disk": { "mounts": slow["disks"], "io": sys["io"], "files": slow["files"] },
        "network": { "host": sys["net"], "app": { "ws_kb_in_s": gr[4] / 1024.0, "ws_kb_out_s": gr[5] / 1024.0,
            "udp_in_s": gr[2], "udp_out_s": gr[3], "http_bytes_in": m.bytes_in.load(Relaxed), "http_bytes_out": m.bytes_out.load(Relaxed) } },
        "requests": requests,
        "telemetry": telemetry,
        "database": database,
        "processes": slow["processes"],
        "services": services,
        "game": game,
        "warnings": warnings,
        "monitor": { "cpu_pct": monitor_cpu, "pressure": pressure, "interval_s": h.cfg.fast.as_secs() * if pressure { 2 } else { 1 },
            "slow_interval_s": h.cfg.slow.as_secs() * if pressure { 2 } else { 1 }, "history_kb": hist_bytes / 1024,
            "routes": route_n, "sse": h.sse.load(Relaxed), "process_rss": sys["process"]["rss"], "process_cpu": sys["process"]["cpu"] },
    })
}

fn nz(v: u64) -> Option<u64> {
    (v > 0).then_some(v)
}

// ---------------------------------------------------------------- the history on disk (if asked)

#[derive(serde::Serialize, Deserialize)]
struct Saved {
    m1: Vec<Point>,
    m5: Vec<Point>,
}

async fn load_history(h: &Arc<Health>) {
    let Some(f) = h.cfg.history_file.clone() else { return };
    let Ok(Ok(s)) = tokio::task::spawn_blocking(move || std::fs::read_to_string(f)).await else { return };
    if let Ok(saved) = serde_json::from_str::<Saved>(&s) {
        let mut hist = h.hist.lock().unwrap();
        saved.m1.into_iter().for_each(|p| hist.m1.push(p));
        saved.m5.into_iter().for_each(|p| hist.m5.push(p));
    }
}

/// Every 5 minutes, only the downsampled rings (a few hundred KB at most), written whole and renamed.
async fn save_history(h: &Arc<Health>) {
    let Some(f) = h.cfg.history_file.clone() else { return };
    let text = {
        let mut hist = h.hist.lock().unwrap();
        if hist.saved.elapsed() < Duration::from_secs(300) {
            return;
        }
        hist.saved = Instant::now();
        serde_json::to_string(&Saved { m1: hist.m1.v.iter().copied().collect(), m5: hist.m5.v.iter().copied().collect() }).unwrap_or_default()
    };
    let _ = tokio::task::spawn_blocking(move || {
        let tmp = f.with_extension("part");
        std::fs::write(&tmp, text).and_then(|_| std::fs::rename(&tmp, &f))
    })
    .await;
}

// ---------------------------------------------------------------- who may look

const COOKIE: &str = "btr_health";

/// THE ADMIN TOKEN (`OVERHILL_ADMIN`), in the `Authorization: Bearer` header or the page's cookie (which holds a hash
/// of it, not the token: the cookie opens these pages, never `/v1/admin/*`). No token set: no such pages.
pub struct HealthAdmin;

fn cookie_of(parts: &Parts) -> Option<String> {
    parts.headers.get_all(header::COOKIE).iter().filter_map(|v| v.to_str().ok()).flat_map(|v| v.split(';')).find_map(|c| c.trim().strip_prefix(&format!("{COOKIE}=")).map(str::to_string))
}

impl FromRequestParts<Shared> for HealthAdmin {
    type Rejection = Response;

    async fn from_request_parts(parts: &mut Parts, app: &Shared) -> Result<HealthAdmin, Response> {
        let Some(want) = app.limits.admin.as_deref().filter(|t| t.len() >= 16) else {
            return Err((StatusCode::NOT_FOUND, "no admin token set (OVERHILL_ADMIN)").into_response());
        };
        let bearer = parts.headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("Bearer "));
        // (compared by their hashes: no telling by the time it takes how much was right)
        let ok = match (bearer, cookie_of(parts)) {
            (Some(b), _) => token_hash(b) == token_hash(want),
            (None, Some(c)) => token_hash(&c) == token_hash(&token_hash(want)),
            _ => false,
        };
        if ok { Ok(HealthAdmin) } else { Err((StatusCode::UNAUTHORIZED, "sign in").into_response()) }
    }
}

#[derive(Deserialize)]
pub struct Login {
    token: String,
}

pub async fn login(State(app): State<Shared>, Json(b): Json<Login>) -> Response {
    let Some(want) = app.limits.admin.as_deref().filter(|t| t.len() >= 16) else {
        return (StatusCode::NOT_FOUND, "no admin token set (OVERHILL_ADMIN)").into_response();
    };
    if token_hash(b.token.trim()) != token_hash(want) {
        // (a wrong token costs a second: no guessing at speed)
        tokio::time::sleep(Duration::from_secs(1)).await;
        return (StatusCode::UNAUTHORIZED, "wrong token").into_response();
    }
    let c = format!("{COOKIE}={}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200", token_hash(want));
    ([(header::SET_COOKIE, c)], "ok").into_response()
}

pub async fn logout() -> Response {
    ([(header::SET_COOKIE, format!("{COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"))], "ok").into_response()
}

// ---------------------------------------------------------------- the routes

/// The page itself holds no figures (they come from the APIs behind the token): served to anyone, it asks for the
/// token. (A 200, so the old liveness checks that asked `/health` still pass — `/healthz` is the one now.)
pub async fn page() -> Html<&'static str> {
    Html(include_str!("health.html"))
}

pub async fn healthz() -> &'static str {
    "ok"
}

pub async fn readyz(State(app): State<Shared>) -> Response {
    if !app.draining.load(Relaxed) && app.health.db_ok.load(Relaxed) { (StatusCode::OK, "ready").into_response() } else { (StatusCode::SERVICE_UNAVAILABLE, "not ready").into_response() }
}

fn snap(app: &Shared) -> Arc<Value> {
    app.health.snap.read().unwrap().clone()
}

fn pick(app: &Shared, keys: &[&str]) -> Json<Value> {
    let s = snap(app);
    let mut o = serde_json::Map::new();
    o.insert("at_ms".into(), s["at_ms"].clone());
    for k in keys {
        o.insert((*k).into(), s[*k].clone());
    }
    Json(Value::Object(o))
}

pub async fn api_system(State(app): State<Shared>, _: HealthAdmin) -> Json<Value> {
    pick(&app, &["status", "overview", "cpu", "memory", "disk", "warnings", "monitor"])
}
pub async fn api_requests(State(app): State<Shared>, _: HealthAdmin) -> Json<Value> {
    pick(&app, &["requests"])
}
pub async fn api_network(State(app): State<Shared>, _: HealthAdmin) -> Json<Value> {
    pick(&app, &["network"])
}
pub async fn api_database(State(app): State<Shared>, _: HealthAdmin) -> Json<Value> {
    pick(&app, &["database", "telemetry"])
}
pub async fn api_processes(State(app): State<Shared>, _: HealthAdmin) -> Json<Value> {
    pick(&app, &["processes", "services"])
}
pub async fn api_game(State(app): State<Shared>, _: HealthAdmin) -> Json<Value> {
    pick(&app, &["game", "telemetry"])
}

#[derive(Deserialize)]
pub struct Range {
    range: Option<String>,
}

/// The history: `?range=1h` (5 s), `24h` (a minute), `7d` (5 minutes) — columns: time, CPU %, RAM %, requests a
/// second, their p95 ms, steal %, network in / out KB/s, players.
pub async fn api_history(State(app): State<Shared>, _: HealthAdmin, Query(q): Query<Range>) -> Json<Value> {
    let h = app.health.hist.lock().unwrap();
    let ring = match q.range.as_deref() {
        Some("24h") => &h.m1,
        Some("7d") => &h.m5,
        _ => &h.s5,
    };
    Json(json!({ "columns": ["t", "cpu", "ram", "rps", "p95", "steal", "net_in", "net_out", "players"], "points": ring.v.iter().map(|(t, v)| {
        let mut row = vec![json!(t)];
        row.extend(v.iter().map(|x| json!((*x * 100.0).round() / 100.0)));
        row
    }).collect::<Vec<_>>() }))
}

/// A dashboard connected to the stream: counted while it is.
struct SseGuard(Shared);

impl Drop for SseGuard {
    fn drop(&mut self) {
        self.0.health.sse.fetch_sub(1, Relaxed);
    }
}

/// THE LIVE STREAM (Server-Sent Events): the snapshot as it's made — the same text to every dashboard.
pub async fn api_stream(State(app): State<Shared>, _: HealthAdmin) -> Sse<impl futures_util::Stream<Item = Result<Event, Infallible>>> {
    app.health.sse.fetch_add(1, Relaxed);
    let guard = SseGuard(app.clone());
    let mut rx = app.health.tx.subscribe();
    let first = rx.borrow_and_update().clone();
    let s = futures_util::stream::unfold((rx, Some(first), guard), |(mut rx, first, guard)| async move {
        if let Some(f) = first {
            return Some((Ok(Event::default().data(&*f)), (rx, None, guard)));
        }
        rx.changed().await.ok()?;
        let v = rx.borrow_and_update().clone();
        Some((Ok(Event::default().data(&*v)), (rx, None, guard)))
    });
    Sse::new(s).keep_alive(KeepAlive::default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_shares() {
        let a = [100, 0, 50, 800, 50, 0, 0, 0];
        let b = [200, 0, 100, 1600, 50, 0, 0, 50];
        let p = cpu_pct(&a, &b);
        // 1000 jiffies: user 100, system 50, idle 800, steal 50 → busy 20 %, steal 5 %
        assert!((p[0] - 20.0).abs() < 1e-9 && (p[1] - 10.0).abs() < 1e-9 && (p[5] - 5.0).abs() < 1e-9, "{p:?}");
    }

    #[test]
    fn whole_disks_only() {
        for d in ["sda", "vdb", "xvda", "nvme0n1", "mmcblk0"] {
            assert!(whole_disk(d), "{d}");
        }
        for d in ["sda1", "vdb2", "nvme0n1p1", "mmcblk0p1", "loop0", "dm-0"] {
            assert!(!whole_disk(d), "{d}");
        }
    }

    #[test]
    fn a_warning_wants_a_streak_and_is_never_repeated() {
        let mut w = Warns::default();
        let t = (80.0, 95.0);
        // a spike: nothing
        w.judge("cpu", "CPU", "%", Some(99.0), t, 3, 1);
        w.judge("cpu", "CPU", "%", Some(10.0), t, 3, 2);
        assert!(w.list.is_empty());
        // sustained: one warning, updated, made critical
        for i in 0..5 {
            w.judge("cpu", "CPU", "%", Some(85.0), t, 3, 10 + i);
        }
        w.judge("cpu", "CPU", "%", Some(97.0), t, 3, 20);
        assert_eq!(w.list.len(), 1);
        assert_eq!(w.list[0].level, "critical");
        assert_eq!(w.list[0].first_ms, 12);
        // calm for 3: cleared; again: a new one
        for i in 0..3 {
            w.judge("cpu", "CPU", "%", Some(10.0), t, 3, 30 + i);
        }
        assert!(!w.list[0].active && w.list[0].cleared_ms == Some(32));
        for i in 0..3 {
            w.judge("cpu", "CPU", "%", Some(90.0), t, 3, 40 + i);
        }
        assert_eq!(w.list.len(), 2);
        assert_eq!(w.list[1].level, "warning");
    }

    #[test]
    fn history_folds_to_minutes_with_the_worst_p95() {
        let mut h = History::new(Duration::from_secs(5));
        for i in 0..=12u64 {
            h.add((i * 5000, [10.0, 50.0, 1.0, if i == 3 { 40.0 } else { 2.0 }, 0.0, 0.0, 0.0, 0.0]));
        }
        assert_eq!(h.s5.v.len(), 13);
        assert_eq!(h.m1.v.len(), 1);
        let m = h.m1.v[0].1;
        assert!((m[0] - 10.0).abs() < 1e-6 && m[3] == 40.0, "{m:?}");
        // bounded
        for i in 0..2000u64 {
            h.add((100_000 + i * 5000, [0.0; PT]));
        }
        assert_eq!(h.s5.v.len(), 720);
    }

    #[test]
    fn the_settings_from_the_environment() {
        let env: HashMap<&str, &str> = [("OVERHILL_HEALTH_FAST", "10"), ("OVERHILL_HEALTH_WARN", "cpu=70/90,latency=20/100"), ("OVERHILL_HEALTH_SERVICES", "caddy=127.0.0.1:443,x=127.0.0.1:9")].into();
        let c = HealthCfg::from_env(|k| env.get(k).map(|v| v.to_string())).unwrap();
        assert_eq!(c.fast, Duration::from_secs(10));
        assert_eq!(c.warn.cpu, (70.0, 90.0));
        assert_eq!(c.warn.ram, (80.0, 95.0));
        assert_eq!(c.services.len(), 2);
        assert!(HealthCfg::from_env(|k| (k == "OVERHILL_HEALTH_WARN").then(|| "nope=1/2".into())).is_err());
    }
}
