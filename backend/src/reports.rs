//! PLAYERS' GAMES (2026-12-13 — the user: "a monitor which will give users' details — fps, 1 % low, country /
//! location and all — the same must work on CrazyGames"): each running game sends a small report (`POST /v1/report` —
//! the game's `net/report.ts`): at the title (how long it took to load), then a minute at a time while it plays, and
//! as the tab closes. Kept here a session at a time — the newest MAX, in memory, written to a file a minute at most so
//! a restart keeps them (never a database row a request) — and read by the monitor page (`/monitor`, admin only).
//!
//! Nothing that names anyone: no address kept (it's only counted against, for the rate), the COUNTRY from the browser's
//! own time zone (tz.tab — the IANA zone → its country; else the language's region), the device as the browser
//! describes itself. A report is plain text JSON (no preflight: it goes from CrazyGames' frame as from our own page),
//! ≤ 8 KB, every string cut short, every number clamped.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

/// How many sessions are kept (the oldest dropped).
const MAX: usize = 2000;
/// Reports one address may send a minute (a classroom of Chromebooks shares one).
const PER_MIN: u32 = 120;
/// A session still PLAYING if it reported within this (the game sends one a minute).
pub const LIVE_MS: u64 = 150_000;

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// The zone → country table and the countries' names (tz.tab — from the box's tzdata, the old names added).
struct Tz {
    zone: HashMap<&'static str, &'static str>,
    name: HashMap<&'static str, &'static str>,
}

fn tz() -> &'static Tz {
    static T: std::sync::OnceLock<Tz> = std::sync::OnceLock::new();
    T.get_or_init(|| {
        let (mut zone, mut name, mut countries) = (HashMap::new(), HashMap::new(), false);
        for l in include_str!("tz.tab").lines() {
            if l == "#countries" {
                countries = true;
                continue;
            }
            if l.starts_with('#') {
                continue;
            }
            if let Some((a, b)) = l.split_once('\t') {
                if countries { name.insert(a, b) } else { zone.insert(a, b) };
            }
        }
        Tz { zone, name }
    })
}

/// The country (code, name) a game is in: its time zone's, else its language's region (`en-IN` → IN).
pub fn country(zone: &str, lang: &str) -> (String, String) {
    let t = tz();
    let cc = t.zone.get(zone).map(|c| c.to_string()).or_else(|| {
        let r = lang.split(['-', '_']).nth(1)?;
        (r.len() == 2 && r.chars().all(|c| c.is_ascii_alphabetic())).then(|| r.to_ascii_uppercase())
    });
    match cc {
        Some(cc) => {
            let n = t.name.get(cc.as_str()).map(|s| s.to_string()).unwrap_or_else(|| cc.clone());
            (cc, n)
        }
        None => (String::new(), String::new()),
    }
}

/// One game, from its first report to its last.
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Session {
    pub sid: String,
    pub first: u64,
    pub last: u64,
    pub reports: u32,
    pub cc: String,
    pub country: String,
    pub tz: String,
    pub lang: String,
    /// where it runs: crazygames / the box / localhost …
    pub site: String,
    /// solo / co-op / title (not playing yet)
    pub mode: String,
    pub room_players: u32,
    pub car: String,
    /// this minute's frames: the average, the 1 % low (the worst 1 % of frames, as fps), the 99th frame time (ms)
    pub fps: f32,
    pub low1: f32,
    pub p99_ms: f32,
    /// the whole session's frames: the time-weighted average and the worst minute's 1 % low
    pub fps_avg: f32,
    pub low1_min: f32,
    fps_sum: f64,
    fps_secs: f64,
    /// the minutes, newest last (avg, 1 % low) — a small chart
    pub series: Vec<(f32, f32)>,
    /// seconds: the page to its title, PLAY to driving
    pub load_title: f32,
    pub load_play: f32,
    pub played_s: u32,
    pub tier: String,
    pub api: String,
    pub gpu: String,
    pub browser: String,
    pub os: String,
    pub device: String,
    pub screen: String,
    pub mem_gb: f32,
    pub cores: u32,
    pub errors: u32,
    pub last_errors: Vec<String>,
    /// FREEZES (2026-12-14 — the user: "144 to 2 fps" once, not found again): frames over 250 ms, and the last few told —
    /// how long, where the player was, how fast, what ran in it (the game's report.ts)
    pub stalls: u32,
    pub last_stalls: Vec<String>,
    /// HITCHES (2026-12-16 — the phone's 1 % low at 20–40 with no freeze to say where): frames of 50–250 ms in play, and
    /// the last few told the same way
    pub hitches: u32,
    pub last_hitches: Vec<String>,
    pub build: String,
    pub ended: bool,
}

#[derive(Default)]
struct Inner {
    by: HashMap<String, Session>,
    order: VecDeque<String>,
    seen: HashMap<IpAddr, (u32, Instant)>,
}

pub struct Reports {
    inner: Mutex<Inner>,
    dirty: AtomicBool,
    file: Option<PathBuf>,
}

fn s(v: &Value, k: &str, max: usize) -> String {
    let t = v.get(k).and_then(Value::as_str).unwrap_or("");
    t.chars().filter(|c| !c.is_control()).take(max).collect()
}

fn f(v: &Value, k: &str, lo: f64, hi: f64) -> f32 {
    v.get(k).and_then(Value::as_f64).filter(|x| x.is_finite()).map(|x| x.clamp(lo, hi) as f32).unwrap_or(0.0)
}

impl Reports {
    pub fn new(file: Option<PathBuf>) -> Reports {
        let r = Reports { inner: Mutex::new(Inner::default()), dirty: AtomicBool::new(false), file };
        if let Some(p) = &r.file
            && let Ok(t) = std::fs::read_to_string(p)
            && let Ok(list) = serde_json::from_str::<Vec<Session>>(&t)
        {
            let mut i = r.inner.lock().unwrap();
            for s in list.into_iter().rev().take(MAX).collect::<Vec<_>>().into_iter().rev() {
                i.order.push_back(s.sid.clone());
                i.by.insert(s.sid.clone(), s);
            }
        }
        r
    }

    /// A report from a game. Err: too many from that address, or not one.
    pub fn take(&self, ip: IpAddr, body: &str) -> Result<(), &'static str> {
        if body.len() > 8192 {
            return Err("too long");
        }
        let v: Value = serde_json::from_str(body).map_err(|_| "not json")?;
        let sid = s(&v, "sid", 24);
        if sid.len() < 8 || !sid.chars().all(|c| c.is_ascii_alphanumeric()) {
            return Err("no session");
        }
        let now = now_ms();
        let mut i = self.inner.lock().unwrap();
        {
            let t = Instant::now();
            if i.seen.len() > 20_000 {
                i.seen.retain(|_, (_, at)| t.duration_since(*at).as_secs() < 120);
            }
            let e = i.seen.entry(ip).or_insert((0, t));
            if t.duration_since(e.1).as_secs() >= 60 {
                *e = (0, t);
            }
            e.0 += 1;
            if e.0 > PER_MIN {
                return Err("too many");
            }
        }
        if !i.by.contains_key(&sid) {
            i.order.push_back(sid.clone());
            i.by.insert(sid.clone(), Session { sid: sid.clone(), first: now, low1_min: f32::MAX, ..Default::default() });
            while i.order.len() > MAX {
                if let Some(old) = i.order.pop_front() {
                    i.by.remove(&old);
                }
            }
        }
        let x = i.by.get_mut(&sid).unwrap();
        x.last = now;
        x.reports += 1;
        let (tzn, lang) = (s(&v, "tz", 48), s(&v, "lang", 16));
        if !tzn.is_empty() || !lang.is_empty() {
            (x.cc, x.country) = country(&tzn, &lang);
            x.tz = tzn;
            x.lang = lang;
        }
        for (k, dst, max) in [("site", &mut x.site, 48), ("mode", &mut x.mode, 12), ("car", &mut x.car, 24), ("tier", &mut x.tier, 12), ("api", &mut x.api, 12), ("gpu", &mut x.gpu, 96), ("browser", &mut x.browser, 32), ("os", &mut x.os, 32), ("device", &mut x.device, 16), ("screen", &mut x.screen, 24), ("build", &mut x.build, 24)] {
            let t = s(&v, k, max);
            if !t.is_empty() {
                *dst = t;
            }
        }
        x.room_players = f(&v, "players", 0.0, 64.0) as u32;
        if f(&v, "mem", 0.0, 1024.0) > 0.0 {
            x.mem_gb = f(&v, "mem", 0.0, 1024.0);
        }
        if f(&v, "cores", 0.0, 512.0) > 0.0 {
            x.cores = f(&v, "cores", 0.0, 512.0) as u32;
        }
        if f(&v, "loadTitle", 0.0, 3600.0) > 0.0 {
            x.load_title = f(&v, "loadTitle", 0.0, 3600.0);
        }
        if f(&v, "loadPlay", 0.0, 3600.0) > 0.0 {
            x.load_play = f(&v, "loadPlay", 0.0, 3600.0);
        }
        // this stretch's frames (the game counts them since its last report)
        let secs = f(&v, "secs", 0.0, 900.0) as f64;
        let fps = f(&v, "fps", 0.0, 1000.0);
        if secs >= 5.0 && fps > 0.0 {
            x.fps = fps;
            x.low1 = f(&v, "low1", 0.0, 1000.0);
            x.p99_ms = f(&v, "p99", 0.0, 60_000.0);
            x.fps_sum += fps as f64 * secs;
            x.fps_secs += secs;
            x.fps_avg = (x.fps_sum / x.fps_secs) as f32;
            x.low1_min = x.low1_min.min(x.low1);
            x.played_s = x.played_s.saturating_add(secs as u32);
            x.series.push((fps, x.low1));
            if x.series.len() > 120 {
                x.series.remove(0);
            }
        }
        let errs = f(&v, "errors", 0.0, 1e6) as u32;
        if errs > 0 {
            x.errors = x.errors.saturating_add(errs);
            if let Some(list) = v.get("errorList").and_then(Value::as_array) {
                for e in list.iter().filter_map(Value::as_str).take(3) {
                    x.last_errors.push(e.chars().filter(|c| !c.is_control()).take(200).collect());
                }
                let n = x.last_errors.len();
                if n > 5 {
                    x.last_errors.drain(..n - 5);
                }
            }
        }
        let st = f(&v, "stalls", 0.0, 1e6) as u32;
        if st > 0 {
            x.stalls = x.stalls.saturating_add(st);
            if let Some(list) = v.get("stallList").and_then(Value::as_array) {
                for e in list.iter().filter_map(Value::as_str).take(3) {
                    x.last_stalls.push(e.chars().filter(|c| !c.is_control()).take(300).collect());
                }
                let n = x.last_stalls.len();
                if n > 8 {
                    x.last_stalls.drain(..n - 8);
                }
            }
        }
        let hi = f(&v, "hitches", 0.0, 1e6) as u32;
        if hi > 0 {
            x.hitches = x.hitches.saturating_add(hi);
            if let Some(list) = v.get("hitchList").and_then(Value::as_array) {
                for e in list.iter().filter_map(Value::as_str).take(5) {
                    x.last_hitches.push(e.chars().filter(|c| !c.is_control()).take(300).collect());
                }
                let n = x.last_hitches.len();
                if n > 12 {
                    x.last_hitches.drain(..n - 12);
                }
            }
        }
        if v.get("end").and_then(Value::as_bool) == Some(true) {
            x.ended = true;
        }
        self.dirty.store(true, Relaxed);
        Ok(())
    }

    /// The monitor's view: the newest `n` sessions and the summary of the last day.
    pub fn view(&self, n: usize) -> Value {
        let now = now_ms();
        let i = self.inner.lock().unwrap();
        let day: Vec<&Session> = i.order.iter().rev().filter_map(|k| i.by.get(k)).filter(|x| now.saturating_sub(x.last) < 86_400_000).collect();
        let live = |x: &Session| !x.ended && now.saturating_sub(x.last) < LIVE_MS;
        let med = |mut v: Vec<f32>| -> Option<f32> {
            v.retain(|x| *x > 0.0 && x.is_finite());
            if v.is_empty() {
                return None;
            }
            v.sort_by(|a, b| a.total_cmp(b));
            Some(v[v.len() / 2])
        };
        let played: Vec<&&Session> = day.iter().filter(|x| x.fps_avg > 0.0).collect();
        let mut by_country: HashMap<String, (u32, Vec<f32>)> = HashMap::new();
        let mut by_api: HashMap<String, (u32, Vec<f32>)> = HashMap::new();
        let mut by_site: HashMap<String, (u32, Vec<f32>)> = HashMap::new();
        let mut by_tier: HashMap<String, (u32, Vec<f32>)> = HashMap::new();
        for x in &day {
            for (m, k) in [(&mut by_country, if x.country.is_empty() { "—".to_string() } else { format!("{} {}", x.cc, x.country) }), (&mut by_api, x.api.clone()), (&mut by_site, x.site.clone()), (&mut by_tier, x.tier.clone())] {
                let e = m.entry(if k.is_empty() { "—".into() } else { k }).or_default();
                e.0 += 1;
                if x.fps_avg > 0.0 {
                    e.1.push(x.fps_avg);
                }
            }
        }
        let table = |m: HashMap<String, (u32, Vec<f32>)>| {
            let mut v: Vec<Value> = m.into_iter().map(|(k, (n, f))| json!({ "k": k, "n": n, "fps": med(f) })).collect();
            v.sort_by_key(|x| std::cmp::Reverse(x["n"].as_u64().unwrap_or(0)));
            v
        };
        let mut sessions: Vec<Value> = Vec::new();
        for x in i.order.iter().rev().filter_map(|k| i.by.get(k)).take(n) {
            let mut j = serde_json::to_value(x).unwrap_or(Value::Null);
            if let Some(o) = j.as_object_mut() {
                o.remove("fps_sum");
                o.remove("fps_secs");
                if x.low1_min == f32::MAX {
                    o.insert("low1_min".into(), json!(0));
                }
                o.insert("live".into(), json!(live(x)));
                o.insert("ago_s".into(), json!(now.saturating_sub(x.last) / 1000));
            }
            sessions.push(j);
        }
        json!({
            "now": now,
            "summary": {
                "live": day.iter().filter(|x| live(x)).count(),
                "live_playing": day.iter().filter(|x| live(x) && x.mode != "title" && !x.mode.is_empty()).count(),
                "sessions_24h": day.len(),
                "played_24h": played.len(),
                "fps_median": med(played.iter().map(|x| x.fps_avg).collect()),
                "low1_median": med(played.iter().map(|x| x.low1_min).filter(|x| *x < f32::MAX).collect()),
                "load_title_median": med(day.iter().map(|x| x.load_title).collect()),
                "load_play_median": med(day.iter().map(|x| x.load_play).collect()),
                "with_errors": day.iter().filter(|x| x.errors > 0).count(),
                "countries": by_country.len(),
            },
            "by_country": table(by_country),
            "by_api": table(by_api),
            "by_site": table(by_site),
            "by_tier": table(by_tier),
            "sessions": sessions,
        })
    }

    /// Written to its file if anything came in since (the chore, a minute at a time; and at the end).
    pub fn save(&self) {
        let Some(p) = &self.file else { return };
        if !self.dirty.swap(false, Relaxed) {
            return;
        }
        let list: Vec<Session> = {
            let i = self.inner.lock().unwrap();
            i.order.iter().filter_map(|k| i.by.get(k).cloned()).collect()
        };
        if let Ok(t) = serde_json::to_string(&list) {
            let tmp = p.with_extension("json.tmp");
            if std::fs::write(&tmp, t).is_ok() {
                let _ = std::fs::rename(&tmp, p);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_country_from_the_zone_or_the_language() {
        assert_eq!(country("Asia/Kolkata", "en").0, "IN");
        assert_eq!(country("Asia/Calcutta", "en-US").0, "IN");
        assert_eq!(country("Europe/Berlin", "").1, "Germany");
        assert_eq!(country("Etc/Unknown", "pt-BR").0, "BR");
        assert_eq!(country("", "en").0, "");
    }

    #[test]
    fn a_session_from_its_reports() {
        let r = Reports::new(None);
        let ip: IpAddr = [10, 0, 0, 1].into();
        r.take(ip, r#"{"sid":"abcdef123456","tz":"Asia/Kolkata","lang":"en-IN","mode":"title","loadTitle":14.2,"api":"webgpu","tier":"ultra"}"#).unwrap();
        r.take(ip, r#"{"sid":"abcdef123456","mode":"solo","secs":60,"fps":120,"low1":70,"p99":15,"loadPlay":1.4}"#).unwrap();
        r.take(ip, r#"{"sid":"abcdef123456","mode":"solo","secs":60,"fps":60,"low1":40,"p99":30,"errors":1,"errorList":["boom"]}"#).unwrap();
        let v = r.view(10);
        let s = &v["sessions"][0];
        assert_eq!(s["cc"], "IN");
        assert_eq!(s["fps_avg"].as_f64().unwrap().round(), 90.0);
        assert_eq!(s["low1_min"].as_f64().unwrap().round(), 40.0);
        assert_eq!(s["played_s"], 120);
        assert_eq!(s["errors"], 1);
        assert_eq!(s["last_errors"][0], "boom");
        r.take(ip, r#"{"sid":"abcdef123456","mode":"solo","stalls":2,"stallList":["812 ms at (10, 20) 98 km/h"],"hitches":7,"hitchList":["64 ms at (1, 2) 40 km/h"]}"#).unwrap();
        let v = r.view(10);
        let s = &v["sessions"][0];
        assert_eq!(s["stalls"], 2);
        assert_eq!(s["last_stalls"][0], "812 ms at (10, 20) 98 km/h");
        assert_eq!(s["hitches"], 7);
        assert_eq!(s["last_hitches"][0], "64 ms at (1, 2) 40 km/h");
        assert!(s["live"].as_bool().unwrap());
        assert_eq!(v["summary"]["sessions_24h"], 1);
        assert!(r.take(ip, "nope").is_err());
        assert!(r.take(ip, r#"{"sid":"x"}"#).is_err());
    }

    #[test]
    fn too_many_from_one_address() {
        let r = Reports::new(None);
        let ip: IpAddr = [10, 0, 0, 2].into();
        for _ in 0..PER_MIN {
            r.take(ip, r#"{"sid":"abcdef123456"}"#).unwrap();
        }
        assert!(r.take(ip, r#"{"sid":"abcdef123456"}"#).is_err());
    }
}
