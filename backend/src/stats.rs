//! THE SERVER'S OWN MEASURES (2026-11-30 — docs/NEXT_coop.md §2–3: the health page, the load test): how long a player's
//! message waits for its room (`queue`), how late a room's 50 ms tick runs (`late`), how long a tick's work takes
//! (`tick`), the frames and bytes each way, who was let go for flooding. All atomics: the rooms never wait on it.
//!
//! A `Hist` is 40 buckets by powers of √2 from 16 µs to ~12 s — a p99 within 20 % — for the minute that's running; every
//! minute `Stats::roll` keeps the finished one aside, and the page shows that one (a whole minute, not a moment).

use std::{
    sync::{
        Mutex,
        atomic::{AtomicU64, Ordering::Relaxed},
    },
    time::{Duration, Instant},
};

use serde::Serialize;

const BUCKETS: usize = 40;
/// The first bucket's upper edge (µs).
const FIRST: f64 = 16.0;

pub struct Hist {
    b: [AtomicU64; BUCKETS],
    max: AtomicU64,
}

impl Default for Hist {
    fn default() -> Hist {
        Hist { b: std::array::from_fn(|_| AtomicU64::new(0)), max: AtomicU64::new(0) }
    }
}

/// A histogram read out: how many, the middle, the 99th of a hundred, the worst (ms).
#[derive(Serialize, Clone, Copy, Default, Debug, PartialEq)]
pub struct Quant {
    pub n: u64,
    pub p50: f64,
    /// (the health page's — health.rs)
    pub p95: f64,
    pub p99: f64,
    pub max: f64,
}

fn bucket(us: u64) -> usize {
    if us as f64 <= FIRST {
        return 0;
    }
    // (√2 a bucket: two buckets an octave)
    (((us as f64 / FIRST).log2() * 2.0).ceil() as usize).min(BUCKETS - 1)
}

/// A bucket's upper edge (µs).
fn edge(i: usize) -> f64 {
    FIRST * 2f64.powf(i as f64 / 2.0)
}

impl Hist {
    pub fn add(&self, d: Duration) {
        let us = d.as_micros().min(u64::MAX as u128) as u64;
        self.b[bucket(us)].fetch_add(1, Relaxed);
        self.max.fetch_max(us, Relaxed);
    }

    /// Read out and emptied.
    fn take(&self) -> ([u64; BUCKETS], u64) {
        (std::array::from_fn(|i| self.b[i].swap(0, Relaxed)), self.max.swap(0, Relaxed))
    }

    fn peek(&self) -> ([u64; BUCKETS], u64) {
        (std::array::from_fn(|i| self.b[i].load(Relaxed)), self.max.load(Relaxed))
    }

    /// Read out and emptied (health.rs: the requests since its last sample).
    pub fn take_quant(&self) -> Quant {
        let (b, m) = self.take();
        quant(&b, m)
    }

    /// Read out, not emptied (health.rs: its own histograms, read every few seconds).
    pub fn read(&self) -> Quant {
        let (b, m) = self.peek();
        quant(&b, m)
    }

    /// How many took longer than `us` (by whole buckets: those whose lower edge is at or past it) — a tick late by
    /// more than a tick is a tick missed (health.rs).
    pub fn over(&self, us: f64) -> u64 {
        (0..BUCKETS).filter(|&i| i > 0 && edge(i - 1) >= us).map(|i| self.b[i].load(Relaxed)).sum()
    }
}

fn quant(b: &[u64; BUCKETS], max: u64) -> Quant {
    let n: u64 = b.iter().sum();
    if n == 0 {
        return Quant::default();
    }
    let at = |p: f64| {
        let want = (n as f64 * p).ceil().max(1.0) as u64;
        let mut seen = 0;
        for (i, c) in b.iter().enumerate() {
            seen += c;
            if seen >= want {
                return (edge(i).min(max as f64)) / 1000.0;
            }
        }
        max as f64 / 1000.0
    };
    Quant { n, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: max as f64 / 1000.0 }
}

#[derive(Default)]
pub struct Stats {
    /// A pose or an intent, from its socket's read to its room taking it.
    pub queue: Hist,
    /// A room's tick: how long after its 50 ms it ran.
    pub late: Hist,
    /// A room's tick: the work of it (everyone's poses frame made and queued).
    pub tick: Hist,
    pub frames_in: AtomicU64,
    pub frames_out: AtomicU64,
    pub bytes_in: AtomicU64,
    pub bytes_out: AtomicU64,
    /// Frames dropped at the socket for coming too fast; connections let go for it.
    pub dropped: AtomicU64,
    pub flooders: AtomicU64,
    /// Sockets open now; joins since the start.
    pub conns: AtomicU64,
    pub joins: AtomicU64,
    /// THE POSES OVER UDP (udp.rs): players whose poses go over it now; datagrams in, pose frames out on it.
    pub udp_players: AtomicU64,
    pub udp_in: AtomicU64,
    pub udp_out: AtomicU64,
    /// Rooms closed for standing empty; requests refused for coming too fast (HTTP).
    pub closed: AtomicU64,
    pub refused: AtomicU64,
    last: Mutex<Option<Minute>>,
    since: Mutex<Option<(Instant, [u64; 4])>>,
}

/// A finished minute: the three waits, and the traffic a second through it.
#[derive(Serialize, Clone, Copy, Default, Debug)]
pub struct Minute {
    pub queue: Quant,
    pub late: Quant,
    pub tick: Quant,
    pub frames_in_s: f64,
    pub frames_out_s: f64,
    pub kb_in_s: f64,
    pub kb_out_s: f64,
    pub seconds: f64,
}

impl Stats {
    fn traffic(&self) -> [u64; 4] {
        [self.frames_in.load(Relaxed), self.frames_out.load(Relaxed), self.bytes_in.load(Relaxed), self.bytes_out.load(Relaxed)]
    }

    /// The minute that ran is kept aside, a new one begun (lib.rs calls it every 60 s; the tests, when they like).
    pub fn roll(&self, now: Instant) -> Minute {
        let (q, l, t) = (self.queue.take(), self.late.take(), self.tick.take());
        let tr = self.traffic();
        let mut since = self.since.lock().unwrap();
        let (t0, was) = since.unwrap_or((now, tr));
        let secs = now.saturating_duration_since(t0).as_secs_f64().max(1e-3);
        *since = Some((now, tr));
        let per = |k: usize| (tr[k] - was[k]) as f64 / secs;
        let m = Minute { queue: quant(&q.0, q.1), late: quant(&l.0, l.1), tick: quant(&t.0, t.1), frames_in_s: per(0), frames_out_s: per(1), kb_in_s: per(2) / 1024.0, kb_out_s: per(3) / 1024.0, seconds: secs };
        *self.last.lock().unwrap() = Some(m);
        m
    }

    /// The last finished minute (none yet: nothing).
    pub fn minute(&self) -> Option<Minute> {
        *self.last.lock().unwrap()
    }

    /// The minute that's running, so far (read, not emptied).
    pub fn running(&self, now: Instant) -> Minute {
        let (q, l, t) = (self.queue.peek(), self.late.peek(), self.tick.peek());
        let tr = self.traffic();
        let (t0, was) = self.since.lock().unwrap().unwrap_or((now, tr));
        let secs = now.saturating_duration_since(t0).as_secs_f64().max(1e-3);
        let per = |k: usize| (tr[k] - was[k]) as f64 / secs;
        Minute { queue: quant(&q.0, q.1), late: quant(&l.0, l.1), tick: quant(&t.0, t.1), frames_in_s: per(0), frames_out_s: per(1), kb_in_s: per(2) / 1024.0, kb_out_s: per(3) / 1024.0, seconds: secs }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_p99_within_a_bucket() {
        let h = Hist::default();
        // 990 waits of 1 ms, 10 of 40 ms: the middle ~1 ms, the 99th still ~1 ms, the worst 40
        for _ in 0..990 {
            h.add(Duration::from_micros(1000));
        }
        for _ in 0..10 {
            h.add(Duration::from_micros(40_000));
        }
        let (b, max) = h.peek();
        let q = quant(&b, max);
        assert_eq!(q.n, 1000);
        assert!((0.9..=1.5).contains(&q.p50), "{q:?}");
        assert!((0.9..=1.5).contains(&q.p99), "{q:?}");
        assert_eq!(q.max, 40.0);
        // one more slow one in a hundred: the 99th is the slow kind (within √2 of it)
        for _ in 0..10 {
            h.add(Duration::from_micros(40_000));
        }
        let (b, max) = h.peek();
        let q = quant(&b, max);
        assert!((28.0..=40.0).contains(&q.p99), "{q:?}");
        // an empty one reads as nothing, not as NaN
        assert_eq!(quant(&[0; BUCKETS], 0), Quant::default());
    }

    #[test]
    fn a_minute_rolls() {
        let s = Stats::default();
        let t0 = Instant::now();
        s.roll(t0);
        s.queue.add(Duration::from_millis(2));
        s.frames_out.fetch_add(1200, Relaxed);
        s.bytes_out.fetch_add(1024 * 600, Relaxed);
        let m = s.roll(t0 + Duration::from_secs(60));
        assert_eq!(m.queue.n, 1);
        assert!((m.frames_out_s - 20.0).abs() < 0.01 && (m.kb_out_s - 10.0).abs() < 0.01, "{m:?}");
        // the next minute starts empty; the page shows the finished one
        assert_eq!(s.minute().unwrap().queue.n, 1);
        s.queue.add(Duration::from_millis(3));
        assert_eq!(s.running(t0 + Duration::from_secs(90)).queue.n, 1);
        assert_eq!(s.roll(t0 + Duration::from_secs(120)).queue.n, 1);
        assert_eq!(s.roll(t0 + Duration::from_secs(180)).queue.n, 0);
    }
}
