//! THE EVENTS a room runs (docs/EVENTS.md, each event's spec in docs/events/*.md): a race up to a tower, a climb up a
//! peak, a hilltop to hold, one player to find. The numbers and the courses are the specs' — proto/events.json, made
//! by `frontend/scripts/oth/events.mjs` from the spec files and the map, read by the game too.
//!
//! The room's task calls `step` every tick (20 a second) with where everyone is; what comes back is what to tell the
//! room (`Tell`). Nothing here knows of sockets or the wire: the whole of an event can be played in a test by moving
//! players about (`tests` below). A room with no event on and none due costs one comparison a tick.
//!
//! The phases (the `event` message's): `call` — the start ring is up, whoever stands in it and says so is in; `count`
//! — five seconds, the entrants held; `run` — the event's own judging, the standings told once a second; `done` — the
//! result up for ten seconds; then nothing (`off`) till the next is due.

use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::proto;

static DATA: &str = include_str!("../../proto/events.json");

#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Race,
    Climb,
    King,
    Hide,
    /// A DROP RACE (docs/events/DROP.md): offered, accepted, to a place through the boxes — on its own clock.
    Drop,
    /// A CONVOY (docs/events/CONVOY.md): one road to a place, driven together — the seconds in company count.
    Convoy,
}

/// What a host asks for (`call`): one of them, or whichever comes next.
#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Pick {
    Race,
    Climb,
    King,
    Hide,
    Any,
    Drop,
    Convoy,
}

impl Pick {
    pub fn kind(self) -> Option<Kind> {
        match self {
            Pick::Race => Some(Kind::Race),
            Pick::Climb => Some(Kind::Climb),
            Pick::King => Some(Kind::King),
            Pick::Hide => Some(Kind::Hide),
            Pick::Drop => Some(Kind::Drop),
            Pick::Convoy => Some(Kind::Convoy),
            Pick::Any => None,
        }
    }
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Off,
    Call,
    Count,
    Run,
    Done,
}

/// Why nothing is running (`off`).
#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Why {
    None,
    /// Fewer than two came to the ring.
    Few,
    /// Everyone in it left.
    Left,
    /// It ran its course (the result has been up).
    Over,
}

// ---- the specs (proto/events.json)

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Rules {
    /// (2026-12-12 — ONE CLOCK for every kind, the drop race one of them: the first at random first … first + spread
    /// after the room holds two; the next at random gap ± jitter after the last ENDED — run, or called to nobody)
    pub first_ticks: u32,
    pub first_spread_ticks: u32,
    pub gap_ticks: u32,
    pub gap_jitter_ticks: u32,
    pub call_ticks: u32,
    pub all_in_ticks: u32,
    pub count_ticks: u32,
    pub result_ticks: u32,
    pub standing_ticks: u32,
    pub min_entrants: usize,
    pub start_radius: f32,
    pub enter_slack: f32,
    pub hold_slack: f32,
    pub pay: Pay,
    pub order: Vec<Kind>,
    /// A kind called in turn runs on one of the `nearest` courses to the room's players' middle (2026-12-03: its
    /// courses span the whole country now — the outland's ten towers too; one 10 km off is no event).
    #[serde(default = "three")]
    pub nearest: usize,
    /// A course whose start lies within `here` m of the room's players' middle is the one played — the nearest of them
    /// (2026-12-04: the lake's island's hill, its king's start by the bays — a room there plays its own hill). 0: off.
    #[serde(default)]
    pub here: f32,
}
fn three() -> usize {
    3
}

#[derive(Deserialize, Debug)]
pub struct Pay {
    pub part: u32,
    pub places: Vec<u32>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RaceSpec {
    /// (the course's limit is made from these — events.mjs: the road ÷ speed + the slack; kept here as read)
    pub speed_for_limit: f32,
    pub limit_slack_ticks: u32,
    pub end_after_first_ticks: u32,
    pub checkpoint_radius: f32,
    pub foot_radius: f32,
    pub deck_radius: f32,
    pub deck_rise: f32,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ClimbSpec {
    /// (the course's limit is made from these — events.mjs: the slope ÷ speed + the slack, kept to min … max)
    pub speed_for_limit: f32,
    pub limit_slack_ticks: u32,
    pub limit_min_ticks: u32,
    pub limit_max_ticks: u32,
    pub bounds: f32,
    pub summit_radius: f32,
    pub air_slack: f32,
    pub min_gain: f32,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct KingSpec {
    pub run_ticks: u32,
    pub ring_radius: f32,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HideSpec {
    pub head_ticks: u32,
    pub run_ticks: u32,
    pub bounds: f32,
    pub out_ticks: u32,
    pub tag_radius: f32,
    pub tag_rise: f32,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DropSpec {
    pub offer_ticks: u32,
    pub gather_ticks: u32,
    pub end_after_first_ticks: u32,
    pub pass_slack: f32,
    pub pay: Vec<u32>,
    pub finish_pay: u32,
    pub nearest: usize,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ConvoySpec {
    pub waypoint_radius: f32,
    /// Together: within this (m) of another entrant in a vehicle.
    pub gap: f32,
    pub end_after_first_ticks: u32,
    /// The convoy whole: everyone still in it arrived within this of the first …
    pub whole_ticks: u32,
    /// … and each of them this more.
    pub whole_pay: u32,
}

#[derive(Deserialize, Debug)]
pub struct Kinds {
    pub race: RaceSpec,
    pub climb: ClimbSpec,
    pub king: KingSpec,
    pub hide: HideSpec,
    pub drop: DropSpec,
    pub convoy: ConvoySpec,
}

#[derive(Deserialize, Debug)]
pub struct Tower {
    pub x: f32,
    pub z: f32,
    pub y: f32,
}

#[derive(Deserialize, Debug)]
pub struct RaceCourse {
    pub name: String,
    pub start: [f32; 2],
    /// The checkpoints in order; the last is the tower's foot.
    pub points: Vec<[f32; 2]>,
    pub tower: Tower,
    /// Its time limit: its road at the spec's speed + the slack (docs/events/RACE.md — 2026-12-09, was 4 min for all).
    #[serde(rename = "limitTicks")]
    pub limit_ticks: u32,
}

#[derive(Deserialize, Debug)]
pub struct ClimbCourse {
    pub name: String,
    pub start: [f32; 2],
    /// The start ring's height (m): the climb is counted over it.
    pub base: f32,
    pub peak: [f32; 3],
    /// Its time limit: the slope at the spec's speed + the slack, 2 – 5 min (docs/events/CLIMB.md — 2026-12-09).
    #[serde(rename = "limitTicks")]
    pub limit_ticks: u32,
}

#[derive(Deserialize, Debug)]
pub struct KingCourse {
    pub name: String,
    pub start: [f32; 2],
    pub top: [f32; 3],
}

#[derive(Deserialize, Debug)]
pub struct HideCourse {
    pub name: String,
    pub start: [f32; 2],
}

/// A drop race's course: the start line, the boxes in order (the last the finish, at the place's road point) — each
/// [x, z, dx, dz], the way through it — and its time limit.
#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DropCourse {
    pub name: String,
    pub start: [f32; 2],
    pub line: [f32; 4],
    /// Through a box: within this of its middle (the road's half-width + the spec's slack).
    pub pass: f32,
    pub boxes: Vec<[f32; 4]>,
    pub limit_ticks: u32,
}

/// A convoy's course: the start, the waypoints in order (the last at the place), its time limit.
#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ConvoyCourse {
    pub name: String,
    pub start: [f32; 2],
    pub points: Vec<[f32; 2]>,
    pub limit_ticks: u32,
}

#[derive(Deserialize, Debug)]
pub struct Courses {
    pub race: Vec<RaceCourse>,
    pub climb: Vec<ClimbCourse>,
    pub king: Vec<KingCourse>,
    pub hide: Vec<HideCourse>,
    pub drop: Vec<DropCourse>,
    pub convoy: Vec<ConvoyCourse>,
}

/// What earns a reward (docs/events/REWARDS.md): one of — so many events played, so many won, one of a kind won, one
/// of every kind won.
#[derive(Deserialize, Debug, Default)]
pub struct Need {
    #[serde(default)]
    pub played: u32,
    #[serde(default)]
    pub wins: u32,
    #[serde(default)]
    pub won: Option<Kind>,
    #[serde(default)]
    pub each: bool,
}

#[derive(Deserialize, Debug)]
pub struct Reward {
    pub id: String,
    pub name: String,
    pub need: Need,
}

#[derive(Deserialize, Debug)]
pub struct Rewards {
    pub titles: Vec<Reward>,
    pub paints: Vec<Reward>,
    pub gear: Vec<Reward>,
}

#[derive(Deserialize, Debug)]
pub struct Specs {
    pub rules: Rules,
    pub kinds: Kinds,
    pub rewards: Rewards,
    pub courses: Courses,
}

/// WHAT A PLAYER HAS DONE IN EVENTS, and what it has earned them (docs/events/REWARDS.md) — kept with their ACCOUNT
/// (db.rs `feats`): the events played and won (and of which kind: race, climb, king, hide), the rewards unlocked (their
/// ids), and what they wear of them — a title by their name, the gear on their car.
#[derive(Serialize, Deserialize, Debug, Clone, Default, PartialEq)]
#[serde(default)]
pub struct Feats {
    pub played: u32,
    pub wins: u32,
    /// Won of each kind (by `Kind`'s order). (Shorter in an account kept before the drop race or the convoy: read padded.)
    #[serde(deserialize_with = "padded")]
    pub won: [u32; 6],
    pub unlocked: Vec<String>,
    pub title: String,
    pub gear: Vec<String>,
}

/// (an account's `won` as it was kept: as long as the kinds were then — the rest 0)
fn padded<'de, D: serde::Deserializer<'de>>(d: D) -> Result<[u32; 6], D::Error> {
    let v: Vec<u32> = Vec::deserialize(d)?;
    let mut out = [0; 6];
    for (o, w) in out.iter_mut().zip(v) {
        *o = w;
    }
    Ok(out)
}

impl Feats {
    fn meets(&self, n: &Need) -> bool {
        if let Some(k) = n.won {
            return self.won[k as usize] >= 1;
        }
        // (one of each of the kinds the room calls in turn — docs/EVENTS.md's order; the drop race, on its own clock,
        //  isn't one: a fifth would have taken Valley Ranger from those who have it)
        if n.each {
            return specs().rules.order.iter().all(|k| self.won[*k as usize] >= 1);
        }
        if n.wins > 0 {
            return self.wins >= n.wins;
        }
        n.played > 0 && self.played >= n.played
    }

    /// AN EVENT PLAYED TO ITS END (`place` 1: won): counted, and what that has just unlocked → the new rewards' ids.
    pub fn played_one(&mut self, kind: Kind, place: u8) -> Vec<String> {
        self.played += 1;
        if place == 1 {
            self.wins += 1;
            self.won[kind as usize] += 1;
        }
        let r = &specs().rewards;
        let mut new = vec![];
        for x in r.titles.iter().chain(&r.paints).chain(&r.gear) {
            if !self.unlocked.contains(&x.id) && self.meets(&x.need) {
                self.unlocked.push(x.id.clone());
                new.push(x.id.clone());
            }
        }
        new
    }

    /// WORN: a title ("": none) and gear — each one of theirs, and what it claims to be.
    pub fn wear(&mut self, title: &str, gear: &[String]) -> Result<(), String> {
        let r = &specs().rewards;
        if !title.is_empty() && !(self.unlocked.iter().any(|u| u == title) && r.titles.iter().any(|t| t.id == title)) {
            return Err("that title isn't yours yet".into());
        }
        if gear.len() > 4 || !gear.iter().all(|g| self.unlocked.contains(g) && r.gear.iter().any(|x| &x.id == g)) {
            return Err("that isn't yours yet".into());
        }
        self.title = title.to_string();
        self.gear = gear.to_vec();
        Ok(())
    }
}

impl Specs {
    pub fn courses_of(&self, k: Kind) -> usize {
        match k {
            Kind::Race => self.courses.race.len(),
            Kind::Climb => self.courses.climb.len(),
            Kind::King => self.courses.king.len(),
            Kind::Hide => self.courses.hide.len(),
            Kind::Drop => self.courses.drop.len(),
            Kind::Convoy => self.courses.convoy.len(),
        }
    }

    /// Where an event of kind `k` on course `c` starts (its ring's middle).
    pub fn start(&self, k: Kind, c: usize) -> [f32; 2] {
        match k {
            Kind::Race => self.courses.race[c].start,
            Kind::Climb => self.courses.climb[c].start,
            Kind::King => self.courses.king[c].start,
            Kind::Hide => self.courses.hide[c].start,
            Kind::Drop => self.courses.drop[c].start,
            Kind::Convoy => self.courses.convoy[c].start,
        }
    }

    fn run_ticks(&self, k: Kind, c: usize) -> u32 {
        match k {
            Kind::Race => self.courses.race[c].limit_ticks,
            Kind::Climb => self.courses.climb[c].limit_ticks,
            Kind::King => self.kinds.king.run_ticks,
            Kind::Hide => self.kinds.hide.head_ticks + self.kinds.hide.run_ticks,
            Kind::Drop => self.courses.drop[c].limit_ticks,
            Kind::Convoy => self.courses.convoy[c].limit_ticks,
        }
    }
}

pub fn specs() -> &'static Specs {
    static S: OnceLock<Specs> = OnceLock::new();
    S.get_or_init(|| serde_json::from_str(DATA).expect("proto/events.json (node scripts/oth/events.mjs in frontend/)"))
}

// ---- an event as it runs

/// Where a player is, as their pose has it (`kind`: on foot, a car, a seat, a ladder — proto.rs).
#[derive(Debug, Clone, Copy)]
pub struct Player {
    pub sid: u32,
    pub kind: u8,
    pub p: [f32; 3],
}

/// Getting there BY THEMSELVES (2026-12-16 — `eventplay.mjs` found a passenger credited with every checkpoint of a race):
/// driving, on foot, on a ladder — not sat in someone else's car (`KIND_SEAT`) and not in the air in a plane, which
/// passes a checkpoint without the road and stands over a summit without climbing it. The race's checkpoints and the
/// climb's height and the drop race's boxes count only these, and King's ring (a vehicle in it — so not on foot either);
/// the convoy keeps its passengers (CONVOY.md).
pub fn by_own_way(kind: u8) -> bool {
    kind != proto::KIND_SEAT && kind != proto::KIND_PLANE
}

/// An entrant's standing: 0 in it, 1 finished (a race), 2 out (they left).
pub const IN: u8 = 0;
pub const FINISHED: u8 = 1;
pub const OUT: u8 = 2;

#[derive(Debug, Clone)]
pub struct Entrant {
    pub sid: u32,
    pub pid: String,
    pub name: String,
    pub state: u8,
    /// What the standings show: a race — checkpoints passed and how near the next (3.4: three, 40 % of the way on);
    /// a climb — metres over the start; a hill — seconds as king; hide & seek — the seconds the hider has lasted.
    pub score: f32,
    /// The next checkpoint (a race).
    cp: usize,
    /// When the score last rose, or the finish (a tie goes to the earlier).
    at: u32,
    /// Ticks running outside the ground (the hider).
    outside: u32,
    /// Where they were at the last tick (a drop race: a box is passed by crossing its line between two).
    prev: Option<[f32; 2]>,
    /// GONE from the room while it ran — the tick they went (2026-12-03, before going live: a phone's connection drops
    /// for a second and its game reconnects with a new session id). Still IN for `REJOIN_TICKS`: back by then (the
    /// same player, `rejoined`), they carry on as they were; not, they're out.
    pub gone: Option<u32>,
}

/// How long a player gone from the room mid-event keeps their place in it (15 s: a reconnect takes one or two).
pub const REJOIN_TICKS: u32 = 300;

/// A turn's kind with a course within this of the room's middle is preferred when one has (m — `EventState::call`).
pub const NEAR_KIND_M: f32 = 1500.0;
/// A turn's call is the rules' minute up to this far from its start (m); past it, longer by the drive …
pub const CALL_EASY_M: f32 = 400.0;
/// … at this pace (m/s — ~32 km/h on the back roads, with the bends) …
pub const CALL_MPS: f32 = 9.0;
/// … up to this much more (ticks — 4 min at 20 a second).
pub const CALL_MORE_MAX: u32 = 4800;

/// The ticks a turn's call is lengthened by for a start `far` m from the room's middle.
pub fn call_more(far: f32) -> u32 {
    (((far - CALL_EASY_M).max(0.0) / CALL_MPS) * 20.0).round().min(CALL_MORE_MAX as f32) as u32
}

fn dist(a: [f32; 2], b: [f32; 2]) -> f32 {
    (a[0] - b[0]).hypot(a[1] - b[1])
}

#[derive(Debug, Clone)]
pub struct Running {
    pub id: u32,
    pub kind: Kind,
    pub course: usize,
    pub phase: Phase,
    /// The tick this phase ends.
    pub until: u32,
    pub entrants: Vec<Entrant>,
    /// Hide & seek: who hides (their sid; 0: none), and when the seekers may go.
    pub hider: u32,
    head_until: u32,
    /// Who tagged the hider.
    tagger: u32,
}

/// A line of the result: the place (0: none), the score, the pay (◆).
#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    pub sid: u32,
    pub pid: String,
    pub name: String,
    pub place: u8,
    pub score: f32,
    pub pay: u32,
}

/// What to tell the room after a step.
#[derive(Debug, Clone, PartialEq)]
pub enum Tell {
    /// The event's state changed: `event` to everyone (as `Events::state` has it now).
    State,
    /// The standings (once a second through the run).
    Standing,
    /// It's over: the result.
    Result(Kind, Vec<Row>),
}

pub struct Events {
    /// Called by itself (a public room) — else only when the host calls one.
    pub auto: bool,
    /// None is called while this is set (the server drains for a restart).
    pub hold: bool,
    next_at: Option<u32>,
    last: Option<Kind>,
    pub now: Option<Running>,
    /// Why nothing runs (told with `off`).
    pub why: Why,
    seq: u32,
    seed: u32,
    /// THE DROP RACE's course run last (since 2026-12-12 on the one clock — docs/events/DROP.md).
    last_drop: Option<usize>,
    /// (the server's admin, a harness: the next one called by itself is this kind — `due_kind`)
    next_kind: Option<Kind>,
    /// (… and on this course)
    next_course: Option<usize>,
}

/// THROUGH A BOX (a drop race): within `pass` of its middle, or across its line — from behind it to past it, along
/// the way through (dx, dz) — within `pass` of its middle where the line was crossed (a car at 30 m/s moves 1.5 m a
/// tick; a pose can come late).
fn through(b: &[f32; 4], a: [f32; 2], p: [f32; 2], pass: f32) -> bool {
    let (bx, bz, dx, dz) = (b[0], b[1], b[2], b[3]);
    if (p[0] - bx).hypot(p[1] - bz) <= pass {
        return true;
    }
    let along = |q: [f32; 2]| (q[0] - bx) * dx + (q[1] - bz) * dz;
    let side = |q: [f32; 2]| -(q[0] - bx) * dz + (q[1] - bz) * dx;
    let (u0, u1) = (along(a), along(p));
    if !(u0 < 0.0 && u1 >= 0.0) {
        return false;
    }
    let t = u0 / (u0 - u1);
    (side(a) + (side(p) - side(a)) * t).abs() <= pass
}

fn flat(a: [f32; 3], x: f32, z: f32) -> f32 {
    (a[0] - x).hypot(a[2] - z)
}

impl Events {
    pub fn new(auto: bool, seed: u32) -> Events {
        Events { auto, hold: false, next_at: None, last: None, now: None, why: Why::None, seq: 0, seed: seed | 1, last_drop: None, next_kind: None, next_course: None }
    }

    fn rnd(&mut self) -> u32 {
        self.seed ^= self.seed << 13;
        self.seed ^= self.seed >> 17;
        self.seed ^= self.seed << 5;
        self.seed
    }

    /// (the tests, a harness's own server) the next event due `ticks` from `tick`.
    pub fn due_in(&mut self, tick: u32, ticks: u32) {
        self.next_at = Some(tick + ticks);
    }

    /// (the server's admin, a harness) … and of this kind — a public room's own call, played kind by kind.
    pub fn due_kind(&mut self, kind: Option<Kind>, course: Option<usize>) {
        self.next_kind = kind;
        self.next_course = course;
    }

    /// (the tests, a harness's own server) the next one called by itself a drop race, `ticks` from `tick`.
    pub fn drop_in(&mut self, tick: u32, ticks: u32) {
        self.next_at = Some(tick + ticks);
        self.next_kind = Some(Kind::Drop);
        self.next_course = None;
    }

    /// The wait after one ended (run, or called to nobody): at random, gap ± jitter.
    fn gap(&mut self) -> u32 {
        let r = &specs().rules;
        let jitter = if r.gap_jitter_ticks > 0 { self.rnd() % (2 * r.gap_jitter_ticks + 1) } else { 0 };
        r.gap_ticks + jitter - r.gap_jitter_ticks.min(r.gap_ticks)
    }

    /// Nothing on and nothing that could come: the room needn't gather its players for `step`.
    pub fn idle(&self) -> bool {
        self.now.is_none() && (!self.auto || self.hold)
    }

    /// The ticks left in the phase, and of the hider's head start (for the `event` message).
    pub fn left(&self, tick: u32) -> (u32, u32) {
        self.now.as_ref().map_or((0, 0), |r| (r.until.saturating_sub(tick), if r.phase == Phase::Run { r.head_until.saturating_sub(tick) } else { 0 }))
    }

    /// AN EVENT CALLED: `pick` (a host's) or the next — any kind but the last, on any of its courses. A DROP RACE:
    /// one of the courses whose start is nearest `near` (the room's players' middle), never the one run last.
    pub fn call(&mut self, tick: u32, pick: Option<Kind>, near: Option<[f32; 2]>) -> Result<(), String> {
        if self.now.is_some() {
            return Err("an event is on already".into());
        }
        if self.hold {
            return Err("the server is about to restart".into());
        }
        let s = specs();
        let kind = match pick {
            Some(k) => k,
            None => {
                // (the turn's kinds and the drop race, any but the last — 2026-12-12: one clock for all)
                let mut pool: Vec<Kind> = s.rules.order.iter().copied().chain([Kind::Drop]).filter(|k| Some(*k) != self.last && s.courses_of(*k) > 0).collect();
                if pool.is_empty() {
                    return Err("no event to run".into());
                }
                // (2026-12-22 — a turn's call 2+ km from the room was called off: nobody got there in its minute. The
                //  kinds with a course within NEAR_KIND_M of the room first, when there are any; a drop race brings
                //  its players to its grid, so it always qualifies)
                if let Some(at) = near {
                    let close: Vec<Kind> = pool.iter().copied().filter(|k| *k == Kind::Drop || (0..s.courses_of(*k)).any(|c| dist(s.start(*k, c), at) <= NEAR_KIND_M)).collect();
                    if !close.is_empty() {
                        pool = close;
                    }
                }
                pool[self.rnd() as usize % pool.len()]
            }
        };
        let n = s.courses_of(kind);
        if n == 0 {
            return Err("that event has no course here".into());
        }
        let course = if kind == Kind::Drop {
            let mut pool: Vec<usize> = (0..n).filter(|c| n == 1 || Some(*c) != self.last_drop).collect();
            if let Some([x, z]) = near {
                let off = |c: &usize| {
                    let st = s.courses.drop[*c].start;
                    (st[0] - x).hypot(st[1] - z)
                };
                pool.sort_by(|a, b| off(a).total_cmp(&off(b)));
                pool.truncate(s.kinds.drop.nearest.max(1));
            }
            let c = pool[self.rnd() as usize % pool.len()];
            self.last_drop = Some(c);
            c
        } else if let Some([x, z]) = near {
            // (the turn's kinds: one of the few nearest the room — its players drive to the start in the minute's call)
            let mut pool: Vec<usize> = (0..n).collect();
            let off = |c: &usize| {
                let st = s.start(kind, *c);
                (st[0] - x).hypot(st[1] - z)
            };
            pool.sort_by(|a, b| off(a).total_cmp(&off(b)));
            // (one right here: that one)
            let keep = if off(&pool[0]) <= s.rules.here { 1 } else { s.rules.nearest.max(1) };
            pool.truncate(keep);
            pool[self.rnd() as usize % pool.len()]
        } else {
            self.rnd() as usize % n
        };
        self.seq += 1;
        self.why = Why::None;
        // (a turn's call LONGER BY THE DRIVE to its start: past CALL_EASY_M, a tick for every CALL_MPS m/s of road's worth,
        //  up to CALL_MORE_MAX — the event message carries the ticks left, so every game's count shows it)
        let call = if kind == Kind::Drop {
            s.kinds.drop.offer_ticks
        } else {
            let far = near.map_or(0.0, |at| dist(s.start(kind, course), at));
            s.rules.call_ticks + call_more(far)
        };
        self.now = Some(Running { id: self.seq, kind, course, phase: Phase::Call, until: tick + call, entrants: vec![], hider: 0, head_until: 0, tagger: 0 });
        Ok(())
    }

    /// "I'M IN" (a game whose player stands in the start ring): taken while the call is up, from within the ring. A
    /// DROP RACE's offer ACCEPTED: from anywhere (they're brought to the start), while there's room on the grid.
    pub fn enter(&mut self, event: u32, sid: u32, pid: &str, name: &str, p: Option<[f32; 3]>) -> Result<(), String> {
        let s = specs();
        let Some(r) = self.now.as_mut().filter(|r| r.id == event && r.phase == Phase::Call) else { return Err("that event isn't taking players".into()) };
        let st = s.start(r.kind, r.course);
        let Some(p) = p else { return Err("where are you? (no position yet)".into()) };
        if r.kind == Kind::Drop {
            if r.entrants.len() >= crate::world::MAX_ROOM as usize && !r.entrants.iter().any(|e| e.sid == sid) {
                return Err("the grid is full".into());
            }
        } else if flat(p, st[0], st[1]) > s.rules.start_radius + s.rules.enter_slack {
            return Err("drive into the ring".into());
        }
        if !r.entrants.iter().any(|e| e.sid == sid) {
            r.entrants.push(Entrant { sid, pid: pid.into(), name: name.into(), state: IN, score: 0.0, cp: 0, at: 0, outside: 0, prev: None, gone: None });
        }
        Ok(())
    }

    /// A player left the room: out of the event (before it starts: as if they'd never come).
    pub fn left_room(&mut self, sid: u32, tick: u32) -> bool {
        let Some(r) = self.now.as_mut() else { return false };
        let Some(i) = r.entrants.iter().position(|e| e.sid == sid) else { return false };
        match r.phase {
            Phase::Call | Phase::Count => {
                r.entrants.remove(i);
            }
            // (running: kept for REJOIN_TICKS — a reconnect — then out: `step`)
            Phase::Run => r.entrants[i].gone = Some(tick),
            _ => {}
        }
        true
    }

    /// BACK IN THE ROOM (a reconnect: the same player, `pid`, a new session id) while it runs, within
    /// `REJOIN_TICKS` of going: their place kept — the new id theirs (the hider's, the tagger's too). → whether they were
    /// in it (the room is told the event again).
    pub fn rejoined(&mut self, pid: &str, sid: u32) -> bool {
        let Some(r) = self.now.as_mut().filter(|r| r.phase == Phase::Run) else { return false };
        let Some(e) = r.entrants.iter_mut().find(|e| e.pid == pid && e.gone.is_some()) else { return false };
        let old = e.sid;
        e.sid = sid;
        e.gone = None;
        e.prev = None;
        if r.hider == old {
            r.hider = sid;
        }
        if r.tagger == old {
            r.tagger = sid;
        }
        true
    }

    /// Nothing running now: the next one at random a gap on (2026-12-12 — the user: "events start too soon … it must
    /// come randomly": one clock, 12–20 minutes from the end of the last, run or called to nobody).
    fn off(&mut self, tick: u32, why: Why) {
        if let Some(r) = self.now.take() {
            self.last = Some(r.kind);
        }
        let wait = self.gap();
        self.next_at = Some(tick + wait);
        self.why = why;
    }

    /// A TICK: `players` where everyone in the room is; `players_in` how many are in it (with or without a pose yet);
    /// `ground` the land's height (a climb is judged on it). → what to tell the room.
    pub fn step(&mut self, tick: u32, players: &[Player], players_in: usize, ground: &dyn Fn(f32, f32) -> f32) -> Vec<Tell> {
        let s = specs();
        let mut tells = vec![];
        let at = |sid: u32| players.iter().find(|p| p.sid == sid);
        let Some(r) = self.now.as_mut() else {
            // nothing on: is one due? (only in a room that calls its own, with two in it — the clock starts when the
            // second comes, and again if the room falls back to one)
            if !self.auto || self.hold {
                return tells;
            }
            if players_in < s.rules.min_entrants {
                self.next_at = None;
                return tells;
            }
            let due = match self.next_at {
                Some(d) => d,
                None => {
                    let d = tick + s.rules.first_ticks + if s.rules.first_spread_ticks > 0 { self.rnd() % (s.rules.first_spread_ticks + 1) } else { 0 };
                    self.next_at = Some(d);
                    d
                }
            };
            // (where the room is: a drop race goes from near it, a kind in the turn runs on a course near it)
            let n = players.len().max(1) as f32;
            let mid = (!players.is_empty()).then(|| [players.iter().map(|p| p.p[0]).sum::<f32>() / n, players.iter().map(|p| p.p[2]).sum::<f32>() / n]);
            if tick >= due && self.call(tick, self.next_kind, mid).is_ok() {
                if let (Some(c), Some(r)) = (self.next_course.take(), self.now.as_mut())
                    && c < specs().courses_of(r.kind)
                {
                    r.course = c;
                }
                self.next_kind = None;
                tells.push(Tell::State);
            }
            return tells;
        };
        let st = s.start(r.kind, r.course);
        match r.phase {
            Phase::Off => {}
            Phase::Call => {
                // (everyone in the room in: no waiting out the minute)
                if players_in >= s.rules.min_entrants && r.entrants.len() >= players_in {
                    r.until = r.until.min(tick + s.rules.all_in_ticks);
                }
                if tick >= r.until {
                    // who is still in the ring (a little slack) is in — a drop race's accepters wherever they are (they're
                    // brought to the start), still in the room
                    if r.kind == Kind::Drop {
                        r.entrants.retain(|e| at(e.sid).is_some());
                    } else {
                        r.entrants.retain(|e| at(e.sid).is_some_and(|p| flat(p.p, st[0], st[1]) <= s.rules.start_radius + s.rules.hold_slack));
                    }
                    if r.entrants.len() < s.rules.min_entrants {
                        self.off(tick, Why::Few);
                    } else {
                        r.phase = Phase::Count;
                        // (a drop race: first the cars put on the grid — a fade, a moment to settle — then the count)
                        r.until = tick + s.rules.count_ticks + if r.kind == Kind::Drop { s.kinds.drop.gather_ticks } else { 0 };
                        if r.kind == Kind::Hide {
                            let k = self.seed as usize % r.entrants.len();
                            r.hider = r.entrants[k].sid;
                        }
                    }
                    tells.push(Tell::State);
                }
            }
            Phase::Count => {
                if r.entrants.len() < s.rules.min_entrants || (r.kind == Kind::Hide && !r.entrants.iter().any(|e| e.sid == r.hider)) {
                    self.off(tick, Why::Left);
                    tells.push(Tell::State);
                } else if tick >= r.until {
                    r.phase = Phase::Run;
                    r.until = tick + s.run_ticks(r.kind, r.course);
                    r.head_until = if r.kind == Kind::Hide { tick + s.kinds.hide.head_ticks } else { 0 };
                    for e in &mut r.entrants {
                        e.at = tick;
                        e.prev = at(e.sid).map(|p| [p.p[0], p.p[2]]);
                    }
                    tells.push(Tell::State);
                }
            }
            Phase::Run => {
                // (gone from the room and not back in time: out)
                for e in r.entrants.iter_mut() {
                    if let Some(t) = e.gone
                        && tick >= t + REJOIN_TICKS
                    {
                        e.gone = None;
                        if e.state == IN {
                            e.state = OUT;
                        }
                    }
                }
                let mut over = false;
                match r.kind {
                    Kind::Race => {
                        let (k, c) = (&s.kinds.race, &s.courses.race[r.course]);
                        let mut first = false;
                        for e in r.entrants.iter_mut().filter(|e| e.state == IN) {
                            // (a passenger's or a plane's way counts for nothing — no checkpoint, no nearer the next:
                            // their standing waits where their own way left it — `by_own_way`)
                            let Some(p) = at(e.sid).filter(|p| by_own_way(p.kind)) else { continue };
                            // the checkpoints in order (the last: the tower's foot), then the deck
                            while e.cp < c.points.len() {
                                let (pt, last) = (c.points[e.cp], e.cp + 1 == c.points.len());
                                if flat(p.p, pt[0], pt[1]) <= if last { k.foot_radius } else { k.checkpoint_radius } {
                                    e.cp += 1;
                                    e.at = tick;
                                } else {
                                    break;
                                }
                            }
                            if e.cp == c.points.len() {
                                let up = (p.kind == proto::KIND_FOOT || p.kind == proto::KIND_CLIMB) && flat(p.p, c.tower.x, c.tower.z) <= k.deck_radius && p.p[1] >= c.tower.y + k.deck_rise;
                                if up {
                                    e.state = FINISHED;
                                    e.at = tick;
                                    e.score = c.points.len() as f32 + 1.0;
                                    first = true;
                                    continue;
                                }
                                e.score = e.cp as f32;
                            } else {
                                // (how near the next: the share of the way from the one before — the start, for the first)
                                let (to, from) = (c.points[e.cp], if e.cp == 0 { c.start } else { c.points[e.cp - 1] });
                                let (leg, left) = ((to[0] - from[0]).hypot(to[1] - from[1]).max(1.0), flat(p.p, to[0], to[1]));
                                e.score = e.cp as f32 + (1.0 - left / leg).clamp(0.0, 0.99);
                            }
                        }
                        // (the winner's in: thirty seconds for the rest)
                        if first {
                            r.until = r.until.min(tick + k.end_after_first_ticks);
                        }
                        over = !r.entrants.iter().any(|e| e.state == IN);
                    }
                    Kind::Drop => {
                        let (k, c) = (&s.kinds.drop, &s.courses.drop[r.course]);
                        let mut first = false;
                        for e in r.entrants.iter_mut().filter(|e| e.state == IN) {
                            let Some(p) = at(e.sid) else { continue };
                            // (a passenger's or a plane's way through a box counts for nothing — `by_own_way`; the line
                            // from where their own way starts again)
                            if !by_own_way(p.kind) {
                                e.prev = None;
                                continue;
                            }
                            let now = [p.p[0], p.p[2]];
                            let was = e.prev.unwrap_or(now);
                            e.prev = Some(now);
                            // the boxes in order: a box missed stays the next
                            while e.cp < c.boxes.len() && through(&c.boxes[e.cp], was, now, c.pass) {
                                e.cp += 1;
                                e.at = tick;
                            }
                            if e.cp == c.boxes.len() {
                                e.state = FINISHED;
                                e.at = tick;
                                e.score = c.boxes.len() as f32;
                                first = true;
                                continue;
                            }
                            // (how near the next: the share of the way from the one before — the start line, for the first)
                            let to = c.boxes[e.cp];
                            let from = if e.cp == 0 { [c.line[0], c.line[1]] } else { [c.boxes[e.cp - 1][0], c.boxes[e.cp - 1][1]] };
                            let (leg, left) = ((to[0] - from[0]).hypot(to[1] - from[1]).max(1.0), (now[0] - to[0]).hypot(now[1] - to[1]));
                            e.score = e.cp as f32 + (1.0 - left / leg).clamp(0.0, 0.99);
                        }
                        // (the winner's there: 45 s for the rest)
                        if first {
                            r.until = r.until.min(tick + k.end_after_first_ticks);
                        }
                        over = !r.entrants.iter().any(|e| e.state == IN);
                    }
                    Kind::Convoy => {
                        let (k, c) = (&s.kinds.convoy, &s.courses.convoy[r.course]);
                        // (in a vehicle — driving, or a passenger: on foot or on a ladder, nobody's company)
                        let rolling = |p: &Player| !proto::afoot(p.kind);
                        let cars: Vec<(u32, [f32; 3])> = r.entrants.iter().filter(|e| e.state != OUT).filter_map(|e| at(e.sid).filter(|p| rolling(p)).map(|p| (e.sid, p.p))).collect();
                        let mut first = false;
                        for e in r.entrants.iter_mut().filter(|e| e.state != OUT) {
                            let Some(p) = at(e.sid) else { continue };
                            // TOGETHER: within the gap of another entrant in a vehicle (an arrived one's company too)
                            if rolling(p) && cars.iter().any(|(sid, q)| *sid != e.sid && flat(*q, p.p[0], p.p[2]) <= k.gap) {
                                e.score += 0.05;
                            }
                            if e.state != IN {
                                continue;
                            }
                            // the waypoints in order; through the last, arrived
                            while e.cp < c.points.len() && flat(p.p, c.points[e.cp][0], c.points[e.cp][1]) <= k.waypoint_radius {
                                e.cp += 1;
                            }
                            if e.cp == c.points.len() {
                                e.state = FINISHED;
                                e.at = tick;
                                first = true;
                            }
                        }
                        if first {
                            r.until = r.until.min(tick + k.end_after_first_ticks);
                        }
                        over = !r.entrants.iter().any(|e| e.state == IN);
                    }
                    Kind::Climb => {
                        let (k, c) = (&s.kinds.climb, &s.courses.climb[r.course]);
                        for e in r.entrants.iter_mut().filter(|e| e.state == IN) {
                            let Some(p) = at(e.sid) else { continue };
                            // (a passenger's height, a plane's over the summit: nobody's climb — `by_own_way`)
                            if !by_own_way(p.kind) || flat(p.p, c.peak[0], c.peak[1]) > k.bounds {
                                continue;
                            }
                            // (the ground under them — a car in the air is no higher than the land, + a little)
                            let g = ground(p.p[0], p.p[2]);
                            let h = p.p[1].clamp(g, g + k.air_slack) - c.base;
                            if h > e.score + 0.05 {
                                e.score = h;
                                e.at = tick;
                            }
                            if flat(p.p, c.peak[0], c.peak[1]) <= k.summit_radius {
                                over = true;
                            }
                        }
                        over |= !r.entrants.iter().any(|e| e.state == IN);
                    }
                    Kind::King => {
                        let (k, c) = (&s.kinds.king, &s.courses.king[r.course]);
                        // (in the ring, in a vehicle: on foot, on a ladder, a passenger or the plane overhead neither holds
                        // nor contests it — `by_own_way`)
                        let inside: Vec<u32> = r
                            .entrants
                            .iter()
                            .filter(|e| e.state == IN)
                            .filter(|e| at(e.sid).is_some_and(|p| !proto::afoot(p.kind) && by_own_way(p.kind) && flat(p.p, c.top[0], c.top[1]) <= k.ring_radius))
                            .map(|e| e.sid)
                            .collect();
                        if let [king] = inside[..]
                            && let Some(e) = r.entrants.iter_mut().find(|e| e.sid == king)
                        {
                            e.score += 0.05;
                            e.at = tick;
                        }
                        over = !r.entrants.iter().any(|e| e.state == IN);
                    }
                    Kind::Hide => {
                        let (k, c) = (&s.kinds.hide, &s.courses.hide[r.course]);
                        let hider = r.entrants.iter().find(|e| e.sid == r.hider).map(|e| e.state);
                        let seekers = r.entrants.iter().filter(|e| e.sid != r.hider && e.state == IN).count();
                        if hider != Some(IN) || seekers == 0 {
                            over = true;
                        } else if let Some(hp) = at(r.hider).map(|p| p.p) {
                            let hi = r.entrants.iter().position(|e| e.sid == r.hider).expect("the hider");
                            // out of the ground five seconds running: caught by its edge
                            if flat(hp, c.start[0], c.start[1]) > k.bounds {
                                r.entrants[hi].outside += 1;
                                if r.entrants[hi].outside >= k.out_ticks {
                                    r.entrants[hi].state = OUT;
                                    over = true;
                                }
                            } else {
                                r.entrants[hi].outside = 0;
                            }
                            if !over && tick >= r.head_until {
                                r.entrants[hi].score = (tick - r.head_until) as f32 * 0.05;
                                let tag = r.entrants.iter().filter(|e| e.sid != r.hider && e.state == IN).find(|e| at(e.sid).is_some_and(|p| flat(p.p, hp[0], hp[2]) <= k.tag_radius && (p.p[1] - hp[1]).abs() <= k.tag_rise)).map(|e| e.sid);
                                if let Some(t) = tag {
                                    r.tagger = t;
                                    over = true;
                                }
                            }
                        }
                    }
                }
                if over || tick >= r.until {
                    let rows = result(r);
                    let kind = r.kind;
                    r.phase = Phase::Done;
                    r.until = tick + s.rules.result_ticks;
                    tells.push(Tell::Result(kind, rows));
                    tells.push(Tell::State);
                } else if (r.until - tick).is_multiple_of(s.rules.standing_ticks) {
                    tells.push(Tell::Standing);
                }
            }
            Phase::Done => {
                if tick >= r.until {
                    self.off(tick, Why::Over);
                    tells.push(Tell::State);
                }
            }
        }
        tells
    }
}

/// THE RESULT: the places, and the pay — every entrant who stayed a share, the places a bonus (second only when three
/// took part, third when four).
fn result(r: &Running) -> Vec<Row> {
    let s = specs();
    let mut order: Vec<&Entrant> = r.entrants.iter().collect();
    // who places, best first
    let placed: Vec<u32> = match r.kind {
        Kind::Race => {
            // the finishers by when; then the rest still in it by how far they got (a tie: who got there first)
            order.sort_by(|a, b| (b.state == FINISHED).cmp(&(a.state == FINISHED)).then(if a.state == FINISHED && b.state == FINISHED { a.at.cmp(&b.at) } else { b.score.total_cmp(&a.score).then(a.at.cmp(&b.at)) }));
            order.iter().filter(|e| e.state != OUT && (e.state == FINISHED || e.score >= 1.0)).map(|e| e.sid).collect()
        }
        Kind::Drop => {
            // only who got there places — by when; the rest listed by how far they got
            order.sort_by(|a, b| (b.state == FINISHED).cmp(&(a.state == FINISHED)).then(if a.state == FINISHED && b.state == FINISHED { a.at.cmp(&b.at) } else { b.score.total_cmp(&a.score).then(a.at.cmp(&b.at)) }));
            order.iter().filter(|e| e.state == FINISHED).map(|e| e.sid).collect()
        }
        Kind::Convoy => {
            // who arrived, by seconds together (a tie: who arrived first); the rest after, unplaced
            order.sort_by(|a, b| (b.state == FINISHED).cmp(&(a.state == FINISHED)).then(b.score.total_cmp(&a.score)).then(a.at.cmp(&b.at)));
            order.iter().filter(|e| e.state == FINISHED).map(|e| e.sid).collect()
        }
        Kind::Climb => {
            order.sort_by(|a, b| b.score.total_cmp(&a.score).then(a.at.cmp(&b.at)));
            order.iter().filter(|e| e.state != OUT && e.score >= s.kinds.climb.min_gain).map(|e| e.sid).collect()
        }
        Kind::King => {
            order.sort_by(|a, b| b.score.total_cmp(&a.score).then(a.at.cmp(&b.at)));
            order.iter().filter(|e| e.state != OUT && e.score > 0.0).map(|e| e.sid).collect()
        }
        Kind::Hide => {
            let hider = r.entrants.iter().find(|e| e.sid == r.hider);
            match (r.tagger, hider) {
                // found: the tagger, then the hider
                (t, Some(h)) if t != 0 => {
                    order.sort_by_key(|e| if e.sid == t { 0 } else if e.sid == h.sid { 1 } else { 2 });
                    vec![t, h.sid]
                }
                // not found (and still there, inside the ground): the hider alone
                (_, Some(h)) if h.state == IN => {
                    order.sort_by_key(|e| if e.sid == h.sid { 0 } else { 1 });
                    vec![h.sid]
                }
                _ => vec![],
            }
        }
    };
    let n = r.entrants.len();
    // (a convoy WHOLE: everyone still in it arrived, within `wholeTicks` of the first)
    let whole = r.kind == Kind::Convoy && {
        let still: Vec<&Entrant> = r.entrants.iter().filter(|e| e.state != OUT).collect();
        let first = still.iter().map(|e| e.at).min().unwrap_or(0);
        still.len() >= 2 && still.iter().all(|e| e.state == FINISHED && e.at <= first + s.kinds.convoy.whole_ticks)
    };
    order
        .iter()
        .map(|e| {
            let place = placed.iter().position(|sid| *sid == e.sid).map_or(0, |i| i as u8 + 1);
            // (a place pays only when there were more entrants than places above it: two — the winner only)
            let placed = place >= 1 && (place as usize) < n.max(2);
            let bonus = if placed { s.rules.pay.places.get(place as usize - 1).copied().unwrap_or(0) } else { 0 };
            let pay = if r.kind == Kind::Drop {
                // (a drop race: who got there — the places' pay, or a finisher's; who didn't, nothing)
                let d = &s.kinds.drop;
                if e.state != FINISHED { 0 } else if placed && (place as usize) <= d.pay.len() { d.pay[place as usize - 1] } else { d.finish_pay }
            } else if e.state == OUT {
                0
            } else {
                s.rules.pay.part + bonus + if whole { s.kinds.convoy.whole_pay } else { 0 }
            };
            Row { sid: e.sid, pid: e.pid.clone(), name: e.name.clone(), place, score: e.score, pay }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const FLAT: &dyn Fn(f32, f32) -> f32 = &|_, _| 0.0;

    fn car(sid: u32, x: f32, z: f32) -> Player {
        Player { sid, kind: 1, p: [x, 0.0, z] }
    }

    /// An event of `kind` called and entered by `sids` standing in its ring, stepped to the start of its run.
    fn started(kind: Kind, sids: &[u32]) -> (Events, u32) {
        let s = specs();
        let mut ev = Events::new(false, 7);
        ev.call(0, Some(kind), None).unwrap();
        let r = ev.now.as_ref().unwrap();
        let st = s.start(r.kind, r.course);
        let id = r.id;
        let players: Vec<Player> = sids.iter().map(|s| car(*s, st[0], st[1])).collect();
        for p in &players {
            ev.enter(id, p.sid, &format!("p{}", p.sid), &format!("P{}", p.sid), Some(p.p)).unwrap();
        }
        // everyone's in: the call ends 3 s on, the count 5 s after
        let mut tick = 0;
        while ev.now.as_ref().unwrap().phase != Phase::Run {
            tick += 1;
            ev.step(tick, &players, players.len(), FLAT);
            assert!(tick < 400, "it never started");
        }
        assert_eq!(tick, 1 + s.rules.all_in_ticks + s.rules.count_ticks, "all in (seen on the first tick): 3 s, then the 5 s count");
        (ev, tick)
    }

    #[test]
    fn what_the_events_pay() {
        let mut f = Feats::default();
        // nothing earned, nothing worn
        assert!(f.wear("ranger", &[]).is_err());
        f.wear("", &[]).unwrap();
        // the first event played: Ranger — worn only once it's theirs; a paint is no title
        assert_eq!(f.played_one(Kind::Climb, 0), ["ranger"]);
        f.wear("ranger", &[]).unwrap();
        assert!(f.wear("runner", &[]).is_err());
        // a race won: Trail Runner; a third event played: the first paint
        assert_eq!(f.played_one(Kind::Race, 1), ["runner"]);
        assert_eq!(f.played_one(Kind::Race, 2), ["p_ranger"]);
        assert!(f.wear("p_ranger", &[]).is_err(), "a paint is not a title");
        assert!(f.wear("ranger", &["rack".into()]).is_err(), "gear that isn't theirs");
        // one of each won: the kinds' titles on the way, then Valley Ranger; three wins: Summit Gold
        assert_eq!(f.played_one(Kind::Climb, 1), ["summit"]);
        let k = f.played_one(Kind::King, 1);
        assert!(k.contains(&"king".to_string()) && k.contains(&"p_gold".to_string()), "{k:?}");
        // (hide & seek won: Ghost — but Valley Ranger wants the convoy too, since it came into the turn)
        let h = f.played_one(Kind::Hide, 1);
        assert!(h.contains(&"ghost".to_string()) && !h.contains(&"valley".to_string()), "{h:?}");
        let v = f.played_one(Kind::Convoy, 1);
        assert!(v.contains(&"trailboss".to_string()) && v.contains(&"valley".to_string()), "{v:?}");
        assert_eq!((f.played, f.wins, f.won), (7, 5, [1, 1, 1, 1, 0, 1]));
        f.wear("valley", &[]).unwrap();
        // nothing is earned twice; it goes to JSON and back as it is
        assert!(f.played_one(Kind::Race, 1).is_empty());
        let back: Feats = serde_json::from_str(&serde_json::to_string(&f).unwrap()).unwrap();
        assert_eq!(back, f);
        assert_eq!(serde_json::from_str::<Feats>("{}").unwrap(), Feats::default());
        // every reward's need is one a player can meet
        let r = &specs().rewards;
        for x in r.titles.iter().chain(&r.paints).chain(&r.gear) {
            let n = &x.need;
            assert!(n.played > 0 || n.wins > 0 || n.won.is_some() || n.each, "{} has no need", x.id);
        }
    }

    #[test]
    fn the_specs_are_the_files() {
        let s = specs();
        assert_eq!(s.rules.call_ticks, 1200);
        assert_eq!(s.rules.pay.places, [120, 60, 30]);
        assert_eq!(s.rules.order, [Kind::Race, Kind::Climb, Kind::King, Kind::Hide, Kind::Convoy]);
        for k in &s.rules.order {
            assert!(s.courses_of(*k) > 0, "{k:?} has a course");
        }
        for c in &s.courses.race {
            assert!(c.points.len() >= 3, "{}: a road of checkpoints", c.name);
            let last = c.points.last().unwrap();
            assert!((last[0] - c.tower.x).abs() < 0.2 && (last[1] - c.tower.z).abs() < 0.2, "{}: the last is the tower's foot", c.name);
        }
    }

    #[test]
    fn called_by_itself_in_a_public_room_of_two() {
        let s = specs();
        let mut ev = Events::new(true, 1);
        let one = [car(1, 0.0, 0.0)];
        let two = [car(1, 0.0, 0.0), car(2, 5.0, 0.0)];
        // one player: never
        for t in 0..10_000 {
            assert!(ev.step(t, &one, 1, FLAT).is_empty());
        }
        // the second comes at 10 000: the first event at random 6–10 minutes on
        let mut called = 0;
        for t in 10_000..10_000 + s.rules.first_ticks + s.rules.first_spread_ticks + 2 {
            if ev.step(t, &two, 2, FLAT) == [Tell::State] {
                called = t;
                break;
            }
        }
        assert!(called >= 10_000 + s.rules.first_ticks && called <= 10_000 + s.rules.first_ticks + s.rules.first_spread_ticks, "{called}");
        let first = ev.now.as_ref().unwrap().kind;
        let until = ev.now.as_ref().unwrap().until;
        assert_eq!(ev.now.as_ref().unwrap().phase, Phase::Call);
        // nobody comes (a drop race's offer is shorter than the others' call): cancelled when it ends ("few") — the
        // next at random 12–20 minutes on, and never the same kind
        let mut t = called;
        loop {
            t += 1;
            if !ev.step(t, &two, 2, FLAT).is_empty() {
                break;
            }
        }
        // (the call: the rules' minute, longer by the drive to a far start — call_more)
        let call = if first == Kind::Drop { s.kinds.drop.offer_ticks } else { s.rules.call_ticks };
        assert!(until >= called + call && until <= called + call + CALL_MORE_MAX, "{until}");
        assert_eq!(t, until);
        assert!(ev.now.is_none() && ev.why == Why::Few);
        let ended = t;
        loop {
            t += 1;
            if !ev.step(t, &two, 2, FLAT).is_empty() {
                break;
            }
        }
        let wait = t - ended;
        assert!(wait >= s.rules.gap_ticks - s.rules.gap_jitter_ticks && wait <= s.rules.gap_ticks + s.rules.gap_jitter_ticks, "{wait}");
        assert_ne!(ev.now.as_ref().unwrap().kind, first, "never the kind that ran last");
        // a room that isn't public calls none; held (a restart on its way), a public one doesn't either
        let mut own = Events::new(false, 1);
        assert!((0..20_000).all(|t| own.step(t, &two, 2, FLAT).is_empty()) && own.idle());
        let mut held = Events::new(true, 1);
        held.hold = true;
        assert!((0..20_000).all(|t| held.step(t, &two, 2, FLAT).is_empty()));
        assert!(held.call(0, Some(Kind::Race), None).is_err());
    }

    #[test]
    fn in_by_the_ring_only_and_one_alone_is_cancelled() {
        let s = specs();
        let mut ev = Events::new(false, 3);
        ev.call(100, Some(Kind::King), None).unwrap();
        assert!(ev.call(101, Some(Kind::Race), None).is_err(), "one at a time");
        let (id, st) = (ev.now.as_ref().unwrap().id, s.start(Kind::King, ev.now.as_ref().unwrap().course));
        // 60 m off: not in; no position: not in; another event's id: not in; in the ring: in (once)
        assert!(ev.enter(id, 1, "a", "A", Some([st[0] + 60.0, 0.0, st[1]])).is_err());
        assert!(ev.enter(id, 1, "a", "A", None).is_err());
        assert!(ev.enter(id + 1, 1, "a", "A", Some([st[0], 0.0, st[1]])).is_err());
        ev.enter(id, 1, "a", "A", Some([st[0] + 10.0, 0.0, st[1]])).unwrap();
        ev.enter(id, 1, "a", "A", Some([st[0], 0.0, st[1]])).unwrap();
        ev.enter(id, 2, "b", "B", Some([st[0], 0.0, st[1] + 5.0])).unwrap();
        assert_eq!(ev.now.as_ref().unwrap().entrants.len(), 2);
        // three in the room, two in the ring: the call runs its minute; B drives off before it ends — one alone: cancelled
        let players = [car(1, st[0], st[1]), car(2, st[0] + 300.0, st[1]), car(3, st[0] + 900.0, st[1])];
        let mut t = 100;
        let told = loop {
            t += 1;
            let told = ev.step(t, &players, 3, FLAT);
            if !told.is_empty() {
                break told;
            }
        };
        assert_eq!((t, told), (100 + s.rules.call_ticks, vec![Tell::State]));
        assert!(ev.now.is_none() && ev.why == Why::Few);
    }

    /// (a convoy's way: the start, then its waypoints — where `d` m along it is)
    fn along_convoy(c: &ConvoyCourse, d: f32) -> [f32; 2] {
        let mut pts = vec![c.start];
        pts.extend(c.points.iter().copied());
        let mut left = d.max(0.0);
        for w in pts.windows(2) {
            let l = (w[1][0] - w[0][0]).hypot(w[1][1] - w[0][1]);
            if left <= l {
                let t = if l > 0.0 { left / l } else { 0.0 };
                return [w[0][0] + (w[1][0] - w[0][0]) * t, w[0][1] + (w[1][1] - w[0][1]) * t];
            }
            left -= l;
        }
        *pts.last().unwrap()
    }
    fn convoy_len(c: &ConvoyCourse) -> f32 {
        let mut pts = vec![c.start];
        pts.extend(c.points.iter().copied());
        pts.windows(2).map(|w| (w[1][0] - w[0][0]).hypot(w[1][1] - w[0][1])).sum()
    }
    /// A convoy driven to its end: each player `speed` m a tick, `behind` m back from the front → the result, the tick
    /// it ended (from the run's start).
    fn drive_convoy(cars: &[(u32, f32, f32)]) -> (Vec<Row>, u32, f32) {
        let s = specs();
        let sids: Vec<u32> = cars.iter().map(|c| c.0).collect();
        let (mut ev, mut tick) = started(Kind::Convoy, &sids);
        let c = &s.courses.convoy[ev.now.as_ref().unwrap().course];
        let len = convoy_len(c);
        let t0 = tick;
        loop {
            tick += 1;
            let players: Vec<Player> = cars.iter().map(|&(sid, v, behind)| { let p = along_convoy(c, (tick - t0) as f32 * v - behind); car(sid, p[0], p[1]) }).collect();
            for tell in ev.step(tick, &players, players.len(), FLAT) {
                if let Tell::Result(k, rows) = tell {
                    assert_eq!(k, Kind::Convoy);
                    return (rows, tick - t0, len);
                }
            }
            assert!(tick < t0 + 20_000, "it never ended");
        }
    }

    #[test]
    fn a_convoy_kept_together() {
        let s = specs();
        assert!(!s.courses.convoy.is_empty(), "convoy courses laid");
        // three at 10 m/s, 15 m apart: together all the way, in within 3 s of each other — the convoy WHOLE
        let (rows, took, len) = drive_convoy(&[(1, 0.5, 0.0), (2, 0.5, 15.0), (3, 0.5, 30.0)]);
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        // it ended as the last came in (not 45 s after the first)
        // (in: within the last waypoint's ring — 25 m short of its middle)
        let ring = s.kinds.convoy.waypoint_radius;
        assert!((took as f32 - (len + 30.0 - ring) / 0.5).abs() <= 2.0, "ended at {took}, the last in at {}", (len + 30.0 - ring) / 0.5);
        // all together the whole way: the same seconds; a tie goes to who arrived first
        assert!((of(1).score - of(3).score).abs() < 0.11 && of(1).score > took as f32 * 0.05 - 1.0, "{rows:?}");
        assert_eq!((of(1).place, of(2).place, of(3).place), (1, 2, 3));
        let w = s.kinds.convoy.whole_pay;
        assert_eq!((of(1).pay, of(2).pay, of(3).pay), (40 + 120 + w, 40 + 60 + w, 40 + w), "the share, the places (third pays from four), and the convoy whole");
    }

    #[test]
    fn a_convoy_strung_out() {
        let s = specs();
        // 1 pulls away at 16 m/s; 2 and 3 keep together at 12 m/s, 10 m apart — in 25–42 s after 1 (not whole, in time)
        let (rows, _, _) = drive_convoy(&[(1, 0.8, 0.0), (2, 0.6, 0.0), (3, 0.6, 10.0)]);
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        // 1 was in company only till the gap opened (40 m at 0.2 m a tick: 200 ticks, 10 s)
        // (… and again for the last seconds, as the others come in to where 1 waits)
        assert!(of(1).score < 15.0 && of(2).score > 60.0, "{rows:?}");
        // places by seconds together, all arrived: 2, 3, then 1
        assert_eq!((of(2).place, of(3).place, of(1).place), (1, 2, 3));
        // no convoy whole: the share and the places only
        assert_eq!((of(2).pay, of(3).pay, of(1).pay), (40 + 120, 40 + 60, 40));
        // a fourth who never gets there: no place, no whole convoy — and still the share for staying
        let (rows, took, len) = drive_convoy(&[(1, 0.5, 0.0), (2, 0.5, 15.0), (4, 0.1, 0.0)]);
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert_eq!(of(4).place, 0);
        assert_eq!((of(1).pay, of(2).pay, of(4).pay), (40 + 120, 40 + 60, 40));
        // it ended 45 s after the first came in
        let first_in = (len - s.kinds.convoy.waypoint_radius) / 0.5;
        assert!((took as f32 - first_in - s.kinds.convoy.end_after_first_ticks as f32).abs() <= 2.0, "45 s after the first: ended {took}, the first in at {first_in}");
    }

    #[test]
    fn a_race_is_won_in_the_order_of_arrival() {
        let s = specs();
        let (mut ev, mut tick) = started(Kind::Race, &[1, 2, 3, 4]);
        let c = &s.courses.race[ev.now.as_ref().unwrap().course];
        let (n, t) = (c.points.len(), &c.tower);
        // each along the checkpoints at their own pace: 3 fastest, then 1, then 2; 4 leaves the room on the way
        let pace = |sid: u32| match sid { 3 => 20, 1 => 30, 2 => 40, _ => 50 };
        let deck = |sid: u32| Player { sid, kind: proto::KIND_CLIMB, p: [t.x, t.y + 13.6, t.z] };
        let at = |sid: u32, since: u32| -> Player {
            let k = (since / pace(sid)) as usize;
            if k >= n { deck(sid) } else { car(sid, c.points[k][0], c.points[k][1]) }
        };
        let t0 = tick;
        let mut rows = vec![];
        let mut stood = vec![];
        'run: loop {
            tick += 1;
            let since = tick - t0;
            let mut players: Vec<Player> = [1, 2, 3].iter().map(|s| at(*s, since)).collect();
            if since < 60 {
                players.push(at(4, since));
            } else if since == 60 {
                assert!(ev.left_room(4, tick));
            }
            for tell in ev.step(tick, &players, players.len(), FLAT) {
                match tell {
                    Tell::Result(k, r) => {
                        assert_eq!(k, Kind::Race);
                        rows = r;
                        break 'run;
                    }
                    Tell::Standing => stood.push(ev.now.as_ref().unwrap().entrants.iter().map(|e| (e.sid, e.score, e.state)).collect::<Vec<_>>()),
                    Tell::State => {}
                }
            }
            assert!(tick < t0 + 10_000);
        }
        // the standings came once a second: never 2 ahead of 1 or 1 ahead of 3, and on the way 3 ahead of 1 ahead of 2
        // (which second each falls on follows the course's own limit — 2026-12-09: one may catch 1 and 2 level)
        assert!(stood.len() >= 5);
        let score = |st: &Vec<(u32, f32, u8)>, sid: u32| st.iter().find(|e| e.0 == sid).unwrap().1;
        for st in &stood[..4] { assert!(score(st, 3) >= score(st, 1) && score(st, 1) >= score(st, 2), "{st:?}") }
        assert!(stood[..4].iter().any(|st| score(st, 3) > score(st, 1) && score(st, 1) > score(st, 2)), "{:?}", &stood[..4]);
        // the result: 3, 1, 2 — by when each stood on the deck; 4 left: no place, no pay
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert_eq!((of(3).place, of(1).place, of(2).place, of(4).place), (1, 2, 3, 0));
        assert_eq!(rows.iter().map(|r| r.sid).collect::<Vec<_>>()[..3], [3, 1, 2], "listed in that order");
        assert_eq!((of(3).pay, of(1).pay, of(2).pay, of(4).pay), (40 + 120, 40 + 60, 40 + 30, 0));
        // it ended when the last of the three was up — not at the 4 minutes (4, gone at 3 s, held its place 15 s more:
        // a reconnect's grace — over by then)
        assert_eq!(tick - t0, (pace(2) * n as u32).max(60 + REJOIN_TICKS));
        assert_eq!(ev.now.as_ref().unwrap().phase, Phase::Done);
        // the card is up 10 s; then nothing, the next due 8 minutes (± 1) on
        let end = tick + s.rules.result_ticks;
        while tick < end {
            tick += 1;
            let told = ev.step(tick, &[], 3, FLAT);
            assert_eq!(told.is_empty(), tick < end);
        }
        assert!(ev.now.is_none() && ev.why == Why::Over);
    }

    #[test]
    fn a_race_nobody_finishes_ends_on_time_and_checkpoints_go_in_order() {
        let s = specs();
        let (mut ev, mut tick) = started(Kind::Race, &[1, 2]);
        let c = &s.courses.race[ev.now.as_ref().unwrap().course];
        let t0 = tick;
        // 1 drives straight to the tower's foot, skipping the road: no checkpoint counts; 2 takes the first two
        let rows = loop {
            tick += 1;
            let k = (((tick - t0) / 40) as usize).min(1);
            let players = [car(1, c.tower.x, c.tower.z), car(2, c.points[k][0], c.points[k][1])];
            if let Some(Tell::Result(_, rows)) = ev.step(tick, &players, 2, FLAT).into_iter().find(|t| matches!(t, Tell::Result(..))) {
                break rows;
            }
        };
        assert_eq!(tick - t0, c.limit_ticks, "nobody up the ladder: the course's own limit");
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert_eq!((of(2).place, of(2).pay), (1, 160), "2 got furthest along the road");
        assert_eq!((of(1).place, of(1).pay), (0, 40), "1 passed no checkpoint: a share for staying, no place");
        // at the tower's foot in a car, or under the deck on foot, isn't finished: the deck is 11 m up
        let (mut ev, mut tick) = started(Kind::Race, &[1, 2]);
        let c = &s.courses.race[ev.now.as_ref().unwrap().course];
        for p in &c.points {
            tick += 1;
            ev.step(tick, &[car(1, p[0], p[1]), car(2, c.start[0], c.start[1])], 2, FLAT);
        }
        tick += 1;
        ev.step(tick, &[Player { sid: 1, kind: proto::KIND_FOOT, p: [c.tower.x, c.tower.y + 2.0, c.tower.z] }], 2, FLAT);
        assert_eq!(ev.now.as_ref().unwrap().entrants[0].state, IN);
        tick += 1;
        let told = ev.step(tick, &[Player { sid: 1, kind: proto::KIND_FOOT, p: [c.tower.x + 2.0, c.tower.y + 13.6, c.tower.z] }], 2, FLAT);
        assert_eq!(ev.now.as_ref().unwrap().entrants[0].state, FINISHED);
        assert!(told.is_empty() || told == [Tell::Standing], "the other has 30 s yet");
        assert_eq!(ev.now.as_ref().unwrap().until, tick + s.kinds.race.end_after_first_ticks);
    }

    #[test]
    fn a_passenger_or_a_plane_passes_no_checkpoint() {
        // (2026-12-16 — eventplay.mjs: Meera, a passenger in Kiran's car, was credited with every checkpoint and could
        // have climbed the ladder first)
        let s = specs();
        let (mut ev, mut tick) = started(Kind::Race, &[1, 2, 3]);
        let c = &s.courses.race[ev.now.as_ref().unwrap().course];
        let as_ = |sid: u32, kind: u8, x: f32, z: f32| Player { sid, kind, p: [x, 30.0, z] };
        // 1 drives the road; 2 sits in 1's car all the way; 3 flies the plane over every checkpoint
        for p in &c.points {
            tick += 1;
            ev.step(tick, &[car(1, p[0], p[1]), as_(2, proto::KIND_SEAT, p[0], p[1]), as_(3, proto::KIND_PLANE, p[0], p[1])], 3, FLAT);
        }
        let cp = |ev: &Events, sid: u32| ev.now.as_ref().unwrap().entrants.iter().find(|e| e.sid == sid).map(|e| (e.cp, e.score)).unwrap();
        assert_eq!(cp(&ev, 1).0, c.points.len(), "the driver passed them all");
        assert_eq!(cp(&ev, 2), (0, 0.0), "the passenger none, and no nearer the first");
        assert_eq!(cp(&ev, 3), (0, 0.0), "nor the plane");
        // both out at the tower's foot and up the ladder: not finished — the road wasn't theirs
        tick += 1;
        let deck = |sid: u32| Player { sid, kind: proto::KIND_FOOT, p: [c.tower.x + 2.0, c.tower.y + 13.6, c.tower.z] };
        ev.step(tick, &[deck(2), deck(3)], 3, FLAT);
        assert!(ev.now.as_ref().unwrap().entrants.iter().all(|e| e.state == IN), "nobody finished by riding");
        // the passenger gets out and runs back to the road: from there it counts — the first checkpoint on foot
        tick += 1;
        ev.step(tick, &[Player { sid: 2, kind: proto::KIND_FOOT, p: [c.points[0][0], 0.0, c.points[0][1]] }], 3, FLAT);
        assert_eq!(cp(&ev, 2).0, 1, "on their own feet it's theirs");
    }

    #[test]
    fn a_passenger_or_a_plane_climbs_nothing() {
        let s = specs();
        let (mut ev, mut tick) = started(Kind::Climb, &[1, 2, 3]);
        let c = &s.courses.climb[ev.now.as_ref().unwrap().course];
        let (sx, sz, px, pz) = (c.start[0], c.start[1], c.peak[0], c.peak[1]);
        let far = (px - sx).hypot(pz - sz);
        let hill = move |x: f32, z: f32| c.base + ((far - (x - px).hypot(z - pz)).max(0.0)) * 0.4;
        let at = |f: f32, sid: u32, kind: u8| {
            let (x, z) = (sx + (px - sx) * f, sz + (pz - sz) * f);
            Player { sid, kind, p: [x, hill(x, z) + 1.0, z] }
        };
        // 1 drives 30 % of the way; 2 rides in 1's car; 3 flies over the summit itself
        tick += 1;
        let told = ev.step(tick, &[at(0.3, 1, 1), at(0.3, 2, proto::KIND_SEAT), at(1.0, 3, proto::KIND_PLANE)], 3, &hill);
        assert!(!told.iter().any(|t| matches!(t, Tell::Result(..))), "a plane over the summit doesn't end it");
        let sc = |sid: u32| ev.now.as_ref().unwrap().entrants.iter().find(|e| e.sid == sid).unwrap().score;
        assert!(sc(1) > 10.0, "the driver climbed: {}", sc(1));
        assert_eq!((sc(2), sc(3)), (0.0, 0.0), "the passenger and the plane climbed nothing");
    }

    #[test]
    fn the_highest_ground_wins_a_climb() {
        let s = specs();
        let (mut ev, mut tick) = started(Kind::Climb, &[1, 2]);
        let c = &s.courses.climb[ev.now.as_ref().unwrap().course];
        // (a hill for the test: the land rises 0.4 m a metre toward the peak, from the start's own height)
        let (sx, sz, px, pz) = (c.start[0], c.start[1], c.peak[0], c.peak[1]);
        let far = (px - sx).hypot(pz - sz);
        let hill = move |x: f32, z: f32| c.base + ((far - (x - px).hypot(z - pz)).max(0.0)) * 0.4;
        let toward = |f: f32, lift: f32, sid: u32| Player { sid, kind: 1, p: [sx + (px - sx) * f, hill(sx + (px - sx) * f, sz + (pz - sz) * f) + lift, sz + (pz - sz) * f] };
        let t0 = tick;
        let rows = loop {
            tick += 1;
            // 1 gets 30 % of the way and stops; 2 gets 20 % — and "flies" 80 m over it (counted as the ground, + 2.5 m)
            let f1 = (((tick - t0) as f32) / 400.0).min(0.3);
            let f2 = (((tick - t0) as f32) / 400.0).min(0.2);
            if let Some(Tell::Result(_, rows)) = ev.step(tick, &[toward(f1, 0.5, 1), toward(f2, 80.0, 2)], 2, &hill).into_iter().find(|t| matches!(t, Tell::Result(..))) {
                break rows;
            }
        };
        assert_eq!(tick - t0, c.limit_ticks, "the course's own limit");
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert_eq!((of(1).place, of(2).place), (1, 2));
        assert!((of(1).score - (far * 0.3 * 0.4 + 0.5)).abs() < 0.5, "{} m over the start", of(1).score);
        assert!((of(2).score - (far * 0.2 * 0.4 + s.kinds.climb.air_slack)).abs() < 0.5, "no higher than the ground allows: {}", of(2).score);
        assert_eq!((of(1).pay, of(2).pay), (160, 40), "two took part: only the winner's bonus");
    }

    #[test]
    fn a_king_is_alone_in_the_ring() {
        let s = specs();
        let (mut ev, mut tick) = started(Kind::King, &[1, 2, 3]);
        let c = &s.courses.king[ev.now.as_ref().unwrap().course];
        let (tx, tz) = (c.top[0], c.top[1]);
        let t0 = tick;
        let rows = loop {
            tick += 1;
            let since = tick - t0;
            let players = [
                // 1 on the top all along
                car(1, tx, tz),
                // 2 comes into the ring for the second minute (contested: nobody's time runs), then leaves it
                if (1200..2400).contains(&since) { car(2, tx + 5.0, tz) } else { car(2, tx + 60.0, tz) },
                // 3 stands in it on foot for two minutes, then flies the plane over it: neither king nor contesting
                if since < 2400 { Player { sid: 3, kind: proto::KIND_FOOT, p: [tx - 3.0, 0.0, tz] } } else { Player { sid: 3, kind: proto::KIND_PLANE, p: [tx, 60.0, tz] } },
            ];
            if let Some(Tell::Result(_, rows)) = ev.step(tick, &players, 3, FLAT).into_iter().find(|t| matches!(t, Tell::Result(..))) {
                break rows;
            }
        };
        assert_eq!(tick - t0, s.kinds.king.run_ticks, "three minutes");
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert!((of(1).score - 120.0).abs() < 0.2, "two of the three minutes alone: {}", of(1).score);
        assert_eq!((of(1).place, of(2).place, of(3).place), (1, 0, 0));
        assert_eq!((of(1).pay, of(2).pay, of(3).pay), (160, 40, 40));
    }

    #[test]
    fn hide_and_seek() {
        let s = specs();
        let k = &s.kinds.hide;
        // ---- found: the seeker who comes within 8 m after the head start wins, the hider second
        let (mut ev, mut tick) = started(Kind::Hide, &[1, 2, 3]);
        let (hider, c) = (ev.now.as_ref().unwrap().hider, &s.courses.hide[ev.now.as_ref().unwrap().course]);
        assert!([1, 2, 3].contains(&hider));
        let seekers: Vec<u32> = [1, 2, 3].into_iter().filter(|s| *s != hider).collect();
        let (sx, sz) = (c.start[0], c.start[1]);
        let t0 = tick;
        assert_eq!(ev.left(tick), (k.head_ticks + k.run_ticks, k.head_ticks));
        let rows = loop {
            tick += 1;
            let since = tick - t0;
            // the hider 200 m off; one seeker beside them from the start (the head start: no tag), the other far
            let players = [
                Player { sid: hider, kind: proto::KIND_FOOT, p: [sx + 200.0, 0.0, sz] },
                car(seekers[0], sx + 205.0, sz),
                car(seekers[1], sx - 100.0, sz),
            ];
            let told = ev.step(tick, &players, 3, FLAT);
            if since < k.head_ticks {
                assert!(!told.iter().any(|t| matches!(t, Tell::Result(..))), "no tag in the head start");
            }
            if let Some(Tell::Result(_, rows)) = told.into_iter().find(|t| matches!(t, Tell::Result(..))) {
                break rows;
            }
        };
        assert_eq!(tick - t0, k.head_ticks, "tagged the moment the seekers may go");
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert_eq!((of(seekers[0]).place, of(hider).place, of(seekers[1]).place), (1, 2, 0));
        assert_eq!((of(seekers[0]).pay, of(hider).pay, of(seekers[1]).pay), (160, 100, 40));

        // ---- not found in the three minutes: the hider wins alone
        let (mut ev, mut tick) = started(Kind::Hide, &[1, 2]);
        let (hider, c) = (ev.now.as_ref().unwrap().hider, &s.courses.hide[ev.now.as_ref().unwrap().course]);
        let seeker = if hider == 1 { 2 } else { 1 };
        let t0 = tick;
        let rows = loop {
            tick += 1;
            // (9 m apart on the flat is not a tag; 5 m apart but 20 m above — a tower's deck — isn't either)
            let players = [Player { sid: hider, kind: proto::KIND_FOOT, p: [c.start[0] + 100.0, 20.0, c.start[1]] }, car(seeker, c.start[0] + 105.0, c.start[1])];
            if let Some(Tell::Result(_, rows)) = ev.step(tick, &players, 2, FLAT).into_iter().find(|t| matches!(t, Tell::Result(..))) {
                break rows;
            }
        };
        assert_eq!(tick - t0, k.head_ticks + k.run_ticks);
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert_eq!((of(hider).place, of(seeker).place, of(hider).pay, of(seeker).pay), (1, 0, 160, 40));
        assert!((of(hider).score - 180.0).abs() < 0.2, "lasted the three minutes: {}", of(hider).score);

        // ---- the hider leaves the ground: caught by its edge after 5 s — nobody wins; and one who leaves the room ends it
        let (mut ev, mut tick) = started(Kind::Hide, &[1, 2]);
        let (hider, c) = (ev.now.as_ref().unwrap().hider, &s.courses.hide[ev.now.as_ref().unwrap().course]);
        let seeker = if hider == 1 { 2 } else { 1 };
        let t0 = tick;
        let rows = loop {
            tick += 1;
            let players = [car(hider, c.start[0] + k.bounds + 50.0, c.start[1]), car(seeker, c.start[0], c.start[1])];
            if let Some(Tell::Result(_, rows)) = ev.step(tick, &players, 2, FLAT).into_iter().find(|t| matches!(t, Tell::Result(..))) {
                break rows;
            }
        };
        assert_eq!(tick - t0, k.out_ticks);
        assert!(rows.iter().all(|r| r.place == 0));
        let (mut ev, tick) = started(Kind::Hide, &[1, 2]);
        let hider = ev.now.as_ref().unwrap().hider;
        ev.left_room(hider, tick);
        // (a moment to come back — a reconnect — then over)
        let seeker = if hider == 1 { 2 } else { 1 };
        let c = &specs().courses.hide[ev.now.as_ref().unwrap().course];
        assert!(ev.step(tick + 1, &[car(seeker, c.start[0], c.start[1])], 1, FLAT).iter().all(|t| !matches!(t, Tell::Result(..))), "gone a moment: still on");
        let told = ev.step(tick + REJOIN_TICKS, &[car(seeker, c.start[0], c.start[1])], 1, FLAT);
        assert!(told.iter().any(|t| matches!(t, Tell::Result(..))), "the hider gone for good: over");
    }

    /// A RECONNECT MID-EVENT (2026-12-03): a player's connection drops — gone from the room — and their game is back a
    /// second later with a new session id: their place kept (the hider still the hider); gone longer, out.
    #[test]
    fn back_after_a_reconnect() {
        let (mut ev, tick) = started(Kind::Hide, &[1, 2]);
        let hider = ev.now.as_ref().unwrap().hider;
        let pid = ev.now.as_ref().unwrap().entrants.iter().find(|e| e.sid == hider).unwrap().pid.clone();
        assert!(ev.left_room(hider, tick));
        assert!(!ev.rejoined("somebody else", 9));
        assert!(ev.rejoined(&pid, 7), "back within the grace");
        let r = ev.now.as_ref().unwrap();
        assert_eq!(r.hider, 7);
        assert!(r.entrants.iter().any(|e| e.sid == 7 && e.state == IN && e.gone.is_none()));
        assert!(!r.entrants.iter().any(|e| e.sid == hider));
        // gone again, and not back in time: out — over
        let seeker = if hider == 1 { 2 } else { 1 };
        let c = &specs().courses.hide[r.course];
        ev.left_room(7, tick + 10);
        let told = ev.step(tick + 10 + REJOIN_TICKS, &[car(seeker, c.start[0], c.start[1])], 1, FLAT);
        assert!(told.iter().any(|t| matches!(t, Tell::Result(..))));
        assert!(!ev.rejoined(&pid, 8), "too late");
    }

    /// (a drop race's box: `k` m before it (−) or past it (+) along the way through, `side` m off its middle)
    fn by_box(b: &[f32; 4], k: f32, side: f32) -> [f32; 2] {
        [b[0] + b[2] * k - b[3] * side, b[1] + b[3] * k + b[2] * side]
    }

    #[test]
    fn through_a_box() {
        let b = [100.0, 50.0, 0.6, 0.8];
        let pass = 6.8;
        // across its line 6 m off its middle, the poses 12 m before and after it: through
        assert!(through(&b, by_box(&b, -12.0, 6.0), by_box(&b, 12.0, 6.0), pass));
        // 9 m off: past it, not through it; backwards across it: no
        assert!(!through(&b, by_box(&b, -12.0, 9.0), by_box(&b, 12.0, 9.0), pass));
        assert!(!through(&b, by_box(&b, 12.0, 0.0), by_box(&b, -12.0, 0.0), pass));
        // a pose inside it is through; far behind it, not yet
        assert!(through(&b, by_box(&b, -30.0, 0.0), by_box(&b, -3.0, 2.0), pass));
        assert!(!through(&b, by_box(&b, -60.0, 0.0), by_box(&b, -30.0, 0.0), pass));
    }

    /// The kinds in the turn run near the room (2026-12-03: their courses span the whole country — a room out in the
    /// outland gets one out there, never one in the valley 5 km off).
    #[test]
    fn a_turn_event_runs_near_the_room() {
        let s = specs();
        for (kind, room) in [(Kind::Race, [4200.0, -2300.0]), (Kind::Hide, [-1700.0, 4200.0]), (Kind::Climb, [-2200.0, -3700.0]), (Kind::King, [-900.0, 1200.0])] {
            for seed in 0..6 {
                let mut ev = Events::new(false, seed);
                ev.call(0, Some(kind), Some(room)).unwrap();
                let c = ev.now.as_ref().unwrap().course;
                let st = s.start(kind, c);
                let mut near: Vec<f32> = (0..s.courses_of(kind)).map(|q| { let t = s.start(kind, q); (t[0] - room[0]).hypot(t[1] - room[1]) }).collect();
                near.sort_by(f32::total_cmp);
                assert!((st[0] - room[0]).hypot(st[1] - room[1]) <= near[s.rules.nearest.min(near.len()) - 1] + 0.01, "{kind:?} one of the {} nearest", s.rules.nearest);
                assert!((st[0] - room[0]).hypot(st[1] - room[1]) < 2500.0, "{kind:?}: a course near the room ({st:?})");
            }
        }
    }

    #[test]
    fn a_course_right_here_is_the_one() {
        // a room at the new game's bays (start.ts) called to KING OF THE HILL: the lake's island's hill every time —
        // its start by the bridge, within rules.here of them
        let s = specs();
        assert!(s.rules.here > 0.0, "rules.here is on");
        let hill = s.courses.king.iter().position(|k| k.name == "Island Lookout").expect("the island's lookout is a king course");
        for seed in 0..8 {
            let mut ev = Events::new(false, seed);
            ev.call(0, Some(Kind::King), Some([-407.0, -1242.0])).unwrap();
            assert_eq!(ev.now.as_ref().unwrap().course, hill, "seed {seed}: the room's own hill");
        }
        // (away from every start — one of the nearest few: a_turn_event_runs_near_the_room)
    }

    /// 2026-12-22 — a call 2+ km from the room was called off before anyone got there: the call is longer by the drive,
    /// and a turn prefers the kinds with a course near the room.
    #[test]
    fn a_far_start_is_given_the_time_to_get_there() {
        assert_eq!(call_more(0.0), 0);
        assert_eq!(call_more(CALL_EASY_M), 0);
        assert_eq!(call_more(2200.0), 4000, "1 800 m past the easy at 9 m/s: 200 s");
        assert_eq!(call_more(20_000.0), CALL_MORE_MAX, "capped");
        let s = specs();
        for (kind, room) in [(Kind::Climb, [-2200.0, -3700.0]), (Kind::King, [4200.0, -2300.0]), (Kind::Race, [-407.0, -1242.0])] {
            let mut ev = Events::new(false, 3);
            ev.call(100, Some(kind), Some(room)).unwrap();
            let r = ev.now.as_ref().unwrap();
            let far = dist(s.start(kind, r.course), room);
            assert_eq!(r.until, 100 + s.rules.call_ticks + call_more(far), "{kind:?} at {far:.0} m");
        }
        // a turn's kind (no host's pick) from the new game's bays: one with a course within NEAR_KIND_M, or a drop race
        for seed in 0..24 {
            let room = [-407.0, -1242.0];
            let mut ev = Events::new(false, seed);
            ev.call(0, None, Some(room)).unwrap();
            let k = ev.now.as_ref().unwrap().kind;
            assert!(k == Kind::Drop || (0..s.courses_of(k)).any(|c| dist(s.start(k, c), room) <= NEAR_KIND_M), "seed {seed}: {k:?} has a course near");
        }
    }

    #[test]
    fn a_passenger_rides_through_no_box() {
        let s = specs();
        let mut ev = Events::new(false, 11);
        ev.call(0, Some(Kind::Drop), Some([-400.0, -200.0])).unwrap();
        let (id, ci) = (ev.now.as_ref().unwrap().id, ev.now.as_ref().unwrap().course);
        let c = &s.courses.drop[ci];
        let g = by_box(&c.line, -20.0, 0.0);
        for sid in [1, 2] {
            ev.enter(id, sid, &format!("p{sid}"), &format!("P{sid}"), Some([g[0], 0.0, g[1]])).unwrap();
        }
        let mut tick = 0;
        while ev.now.as_ref().unwrap().phase != Phase::Run {
            tick += 1;
            ev.step(tick, &[car(1, g[0], g[1]), car(2, g[0], g[1])], 2, FLAT);
        }
        // 1 drives through every box; 2 sits in 1's car beside them
        let passed = |kind: u8, ev: &mut Events, tick: &mut u32| {
            for b in &c.boxes {
                for off in [-12.0, 12.0] {
                    *tick += 1;
                    let q = by_box(b, off, 1.0);
                    ev.step(*tick, &[car(1, q[0], q[1]), Player { sid: 2, kind, p: [q[0], 0.0, q[1]] }], 2, FLAT);
                    if ev.now.as_ref().is_none_or(|r| r.phase != Phase::Run) {
                        return;
                    }
                }
            }
        };
        passed(proto::KIND_SEAT, &mut ev, &mut tick);
        let r = ev.now.as_ref().unwrap();
        let of = |sid: u32| r.entrants.iter().find(|e| e.sid == sid).unwrap();
        assert_eq!(of(1).state, FINISHED, "the driver through them all");
        assert_eq!((of(2).state, of(2).cp), (IN, 0), "the passenger through none");
    }

    #[test]
    fn a_drop_race_is_offered_accepted_and_won() {
        let s = specs();
        let d = &s.kinds.drop;
        let mut ev = Events::new(false, 11);
        // the host offers one from where the room is: one of the courses starting nearest it
        let room = [-400.0, -200.0];
        ev.call(0, Some(Kind::Drop), Some(room)).unwrap();
        let (id, ci) = (ev.now.as_ref().unwrap().id, ev.now.as_ref().unwrap().course);
        let c = &s.courses.drop[ci];
        let mut near: Vec<f32> = s.courses.drop.iter().map(|q| (q.start[0] - room[0]).hypot(q.start[1] - room[1])).collect();
        near.sort_by(f32::total_cmp);
        assert!((c.start[0] - room[0]).hypot(c.start[1] - room[1]) <= near[d.nearest - 1] + 0.01, "one of the {} nearest", d.nearest);
        assert_eq!(ev.left(0).0, d.offer_ticks, "the offer is up 20 s");
        // ACCEPTED from anywhere — 3 km off is no matter; 4 lets the card go (declines)
        for sid in [1, 2, 3] {
            ev.enter(id, sid, &format!("p{sid}"), &format!("P{sid}"), Some([3000.0, 0.0, -3000.0])).unwrap();
        }
        let far = car(4, 2000.0, 2000.0);
        let mut tick = 0;
        // three of four accepted: the offer runs its 20 s; then the count — the cars to the grid (3 s), then 5 … 1
        let mut players = vec![car(1, 3000.0, -3000.0), car(2, 3000.0, -3000.0), car(3, 3000.0, -3000.0), far];
        while ev.now.as_ref().unwrap().phase == Phase::Call {
            tick += 1;
            ev.step(tick, &players, 4, FLAT);
        }
        assert_eq!(tick, d.offer_ticks);
        let r = ev.now.as_ref().unwrap();
        assert_eq!((r.phase, r.entrants.iter().map(|e| e.sid).collect::<Vec<_>>()), (Phase::Count, vec![1, 2, 3]), "only who accepted — wherever they were");
        assert_eq!(r.until, tick + d.gather_ticks + s.rules.count_ticks);
        // (brought to the grid: all three behind the start line)
        let line = c.line;
        for p in players.iter_mut().take(3) {
            let g = by_box(&line, -20.0, 0.0);
            p.p = [g[0], 0.0, g[1]];
        }
        while ev.now.as_ref().unwrap().phase == Phase::Count {
            tick += 1;
            ev.step(tick, &players, 4, FLAT);
        }
        let t0 = tick;
        assert_eq!(ev.now.as_ref().unwrap().until, t0 + c.limit_ticks, "the course's own limit");
        // THE RUN: each takes a box every so many ticks, crossing its line 5 m off its middle (never a pose inside it);
        // 1 the fastest, 3 next; 2 misses box 3 — it stays 2's next, the rest don't count
        let pace = |sid: u32| match sid { 1 => 30, 3 => 40, _ => 35 };
        let n = c.boxes.len();
        let rows = loop {
            tick += 1;
            let since = tick - t0;
            for p in players.iter_mut().take(3) {
                let k = (since / pace(p.sid)) as usize;
                let half = (since % pace(p.sid)) * 2 >= pace(p.sid);
                let mut b = k.min(n - 1);
                if p.sid == 2 && b == 3 {
                    b = 4;
                }
                let q = if k >= n { by_box(&c.boxes[n - 1], 15.0, 0.0) } else { by_box(&c.boxes[b], if half { 12.0 } else { -12.0 }, 5.0) };
                p.p = [q[0], 0.0, q[1]];
            }
            if let Some(Tell::Result(k, rows)) = ev.step(tick, &players, 4, FLAT).into_iter().find(|t| matches!(t, Tell::Result(..))) {
                assert_eq!(k, Kind::Drop);
                break rows;
            }
            if since == pace(2) * 6 {
                let e2 = ev.now.as_ref().unwrap().entrants.iter().find(|e| e.sid == 2).unwrap();
                assert_eq!(e2.cp, 3, "box 3 missed: still 2's next");
            }
            assert!(tick < t0 + c.limit_ticks + 10);
        };
        // 1 first, 3 second (three raced: second pays); 2 never got there — nothing; it ended 45 s after the winner
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert_eq!((of(1).place, of(3).place, of(2).place), (1, 2, 0));
        assert_eq!((of(1).pay, of(3).pay, of(2).pay), (d.pay[0], d.pay[1], 0));
        assert!(rows.iter().all(|r| r.sid != 4), "who declined isn't in it");
        let won_at = t0 + pace(1) * n as u32;
        assert!(tick - won_at <= d.end_after_first_ticks + 1, "over {} ticks after the winner", tick - won_at);
        // two raced and both got there: the second is a finisher (25), not a place
        let mut ev = Events::new(false, 2);
        ev.call(0, Some(Kind::Drop), None).unwrap();
        let (id, c) = (ev.now.as_ref().unwrap().id, &s.courses.drop[ev.now.as_ref().unwrap().course]);
        for sid in [1, 2] {
            ev.enter(id, sid, "p", "P", Some([0.0, 0.0, 0.0])).unwrap();
        }
        let mut tick = 0;
        let at_line = |sid| { let g = by_box(&c.line, -10.0, 0.0); car(sid, g[0], g[1]) };
        while ev.now.as_ref().unwrap().phase != Phase::Run {
            tick += 1;
            ev.step(tick, &[at_line(1), at_line(2)], 2, FLAT);
        }
        let mut rows = vec![];
        for (i, b) in c.boxes.iter().enumerate() {
            tick += 1;
            let p = by_box(b, 0.5, 0.0);
            ev.step(tick, &[car(1, p[0], p[1]), if i + 1 == c.boxes.len() { at_line(2) } else { car(2, p[0], p[1]) }], 2, FLAT);
        }
        let last = c.boxes.last().unwrap();
        for _ in 0..3 {
            tick += 1;
            let p = by_box(last, 0.5, 0.0);
            if let Some(Tell::Result(_, r)) = ev.step(tick, &[car(1, p[0], p[1]), car(2, p[0], p[1])], 2, FLAT).into_iter().find(|t| matches!(t, Tell::Result(..))) {
                rows = r;
            }
        }
        assert_eq!(rows.iter().map(|r| (r.place, r.pay)).collect::<Vec<_>>(), [(1, d.pay[0]), (2, d.finish_pay)], "second of two: there, not a paid place");
        // fewer than two accept: no race, the next offer 4 minutes on
        let mut ev = Events::new(false, 3);
        ev.call(0, Some(Kind::Drop), None).unwrap();
        let id = ev.now.as_ref().unwrap().id;
        ev.enter(id, 1, "p", "P", Some([0.0, 0.0, 0.0])).unwrap();
        for t in 1..=d.offer_ticks {
            ev.step(t, &[car(1, 0.0, 0.0), car(2, 9.0, 0.0)], 2, FLAT);
        }
        assert!(ev.now.is_none() && ev.why == Why::Few);
    }

    #[test]
    fn one_clock_for_every_kind() {
        // (2026-12-12 — the user: "events start too soon … it must come randomly", "if anyone of a room is in an event
        //  don't show another"): an hour and a half of a public room of two who join nothing — what is called, and when
        let s = specs();
        let mut ev = Events::new(true, 9);
        let two = [car(1, 0.0, 0.0), car(2, 5.0, 0.0)];
        let mut called: Vec<(u32, Kind)> = vec![];
        let mut ended: Vec<u32> = vec![];
        for t in 0..108_000 {
            let was = ev.now.is_some();
            ev.step(t, &two, 2, FLAT);
            match (was, ev.now.as_ref()) {
                (false, Some(r)) => called.push((t, r.kind)),
                (true, None) => ended.push(t),
                // (never another called while one is on)
                (true, Some(r)) => assert_eq!(r.id as usize, called.len()),
                _ => {}
            }
        }
        let lo = s.rules.first_ticks;
        assert!(called[0].0 >= lo && called[0].0 <= lo + s.rules.first_spread_ticks, "the first at 6–10 minutes: {called:?}");
        // each the next at random 12–20 minutes after the last ended — never sooner
        for (i, w) in called.windows(2).enumerate() {
            let gap = w[1].0 - ended[i];
            assert!(gap >= s.rules.gap_ticks - s.rules.gap_jitter_ticks && gap <= s.rules.gap_ticks + s.rules.gap_jitter_ticks, "{gap} {called:?}");
        }
        // at random: the gaps not all the same; the drop race drawn with the rest; never one kind twice running
        let gaps: Vec<u32> = called.windows(2).enumerate().map(|(i, w)| w[1].0 - ended[i]).collect();
        assert!(gaps.windows(2).any(|g| g[0] != g[1]), "{gaps:?}");
        assert!(called.len() >= 4 && called.len() <= 8, "{called:?}");
        assert!(called.windows(2).all(|w| w[0].1 != w[1].1), "{called:?}");
        // (and a host's call while one is on: refused)
        let mut own = Events::new(false, 5);
        own.call(0, Some(Kind::Race), None).unwrap();
        assert!(own.call(1, Some(Kind::Drop), None).is_err() && own.call(2, None, None).is_err());
    }

    #[test]
    fn the_drop_race_is_drawn_too() {
        // over many rooms' first events, every kind comes up — the drop race among them
        let mut seen: Vec<Kind> = vec![];
        for seed in 1..200 {
            let mut ev = Events::new(true, seed);
            ev.call(0, None, Some([0.0, 0.0])).unwrap();
            let k = ev.now.as_ref().unwrap().kind;
            if !seen.contains(&k) {
                seen.push(k);
            }
        }
        assert!(seen.contains(&Kind::Drop) && seen.len() >= 5, "{seen:?}");
    }

    #[test]
    fn an_account_kept_before_the_drop_race() {
        // (an account's feats as the server kept them before: won four long) — read, the fifth 0
        let f: Feats = serde_json::from_str(r#"{"played":5,"wins":4,"won":[1,1,1,1],"unlocked":["ranger"],"title":"ranger","gear":[]}"#).unwrap();
        assert_eq!(f.won, [1, 1, 1, 1, 0, 0]);
        // a drop race won: Courier — Valley Ranger is the four kinds' (it was theirs already, a fifth isn't needed)
        let mut g = Feats::default();
        for k in [Kind::Race, Kind::Climb, Kind::King] {
            g.played_one(k, 1);
        }
        assert!(g.played_one(Kind::Drop, 1).contains(&"courier".to_string()));
        assert!(!g.unlocked.contains(&"valley".to_string()), "a drop win isn't the fourth kind");
        // (and, since 2026-12-01, the convoy's: one of each of the five called in turn)
        assert!(!g.played_one(Kind::Hide, 1).contains(&"valley".to_string()));
        assert!(g.played_one(Kind::Convoy, 1).contains(&"valley".to_string()));
    }
}
