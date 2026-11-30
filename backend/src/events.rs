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
}

impl Pick {
    pub fn kind(self) -> Option<Kind> {
        match self {
            Pick::Race => Some(Kind::Race),
            Pick::Climb => Some(Kind::Climb),
            Pick::King => Some(Kind::King),
            Pick::Hide => Some(Kind::Hide),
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
    pub first_ticks: u32,
    pub gap_ticks: u32,
    pub gap_jitter_ticks: u32,
    pub retry_ticks: u32,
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
}

#[derive(Deserialize, Debug)]
pub struct Pay {
    pub part: u32,
    pub places: Vec<u32>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RaceSpec {
    pub run_ticks: u32,
    pub end_after_first_ticks: u32,
    pub checkpoint_radius: f32,
    pub foot_radius: f32,
    pub deck_radius: f32,
    pub deck_rise: f32,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ClimbSpec {
    pub run_ticks: u32,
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
pub struct Kinds {
    pub race: RaceSpec,
    pub climb: ClimbSpec,
    pub king: KingSpec,
    pub hide: HideSpec,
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
}

#[derive(Deserialize, Debug)]
pub struct ClimbCourse {
    pub name: String,
    pub start: [f32; 2],
    /// The start ring's height (m): the climb is counted over it.
    pub base: f32,
    pub peak: [f32; 3],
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

#[derive(Deserialize, Debug)]
pub struct Courses {
    pub race: Vec<RaceCourse>,
    pub climb: Vec<ClimbCourse>,
    pub king: Vec<KingCourse>,
    pub hide: Vec<HideCourse>,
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
    pub won: [u32; 4],
    pub unlocked: Vec<String>,
    pub title: String,
    pub gear: Vec<String>,
}

impl Feats {
    fn meets(&self, n: &Need) -> bool {
        if let Some(k) = n.won {
            return self.won[k as usize] >= 1;
        }
        if n.each {
            return self.won.iter().all(|w| *w >= 1);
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
        }
    }

    /// Where an event of kind `k` on course `c` starts (its ring's middle).
    pub fn start(&self, k: Kind, c: usize) -> [f32; 2] {
        match k {
            Kind::Race => self.courses.race[c].start,
            Kind::Climb => self.courses.climb[c].start,
            Kind::King => self.courses.king[c].start,
            Kind::Hide => self.courses.hide[c].start,
        }
    }

    fn run_ticks(&self, k: Kind) -> u32 {
        match k {
            Kind::Race => self.kinds.race.run_ticks,
            Kind::Climb => self.kinds.climb.run_ticks,
            Kind::King => self.kinds.king.run_ticks,
            Kind::Hide => self.kinds.hide.head_ticks + self.kinds.hide.run_ticks,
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
}

fn flat(a: [f32; 3], x: f32, z: f32) -> f32 {
    (a[0] - x).hypot(a[2] - z)
}

impl Events {
    pub fn new(auto: bool, seed: u32) -> Events {
        Events { auto, hold: false, next_at: None, last: None, now: None, why: Why::None, seq: 0, seed: seed | 1 }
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

    /// Nothing on and nothing that could come: the room needn't gather its players for `step`.
    pub fn idle(&self) -> bool {
        self.now.is_none() && (!self.auto || self.hold)
    }

    /// The ticks left in the phase, and of the hider's head start (for the `event` message).
    pub fn left(&self, tick: u32) -> (u32, u32) {
        self.now.as_ref().map_or((0, 0), |r| (r.until.saturating_sub(tick), if r.phase == Phase::Run { r.head_until.saturating_sub(tick) } else { 0 }))
    }

    /// AN EVENT CALLED: `pick` (a host's) or the next — any kind but the last, on any of its courses.
    pub fn call(&mut self, tick: u32, pick: Option<Kind>) -> Result<(), String> {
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
                let pool: Vec<Kind> = s.rules.order.iter().copied().filter(|k| Some(*k) != self.last && s.courses_of(*k) > 0).collect();
                if pool.is_empty() {
                    return Err("no event to run".into());
                }
                pool[self.rnd() as usize % pool.len()]
            }
        };
        let n = s.courses_of(kind);
        if n == 0 {
            return Err("that event has no course here".into());
        }
        let course = self.rnd() as usize % n;
        self.seq += 1;
        self.why = Why::None;
        self.now = Some(Running { id: self.seq, kind, course, phase: Phase::Call, until: tick + s.rules.call_ticks, entrants: vec![], hider: 0, head_until: 0, tagger: 0 });
        Ok(())
    }

    /// "I'M IN" (a game whose player stands in the start ring): taken while the call is up, from within the ring.
    pub fn enter(&mut self, event: u32, sid: u32, pid: &str, name: &str, p: Option<[f32; 3]>) -> Result<(), String> {
        let s = specs();
        let Some(r) = self.now.as_mut().filter(|r| r.id == event && r.phase == Phase::Call) else { return Err("that event isn't taking players".into()) };
        let st = s.start(r.kind, r.course);
        let Some(p) = p else { return Err("where are you? (no position yet)".into()) };
        if flat(p, st[0], st[1]) > s.rules.start_radius + s.rules.enter_slack {
            return Err("drive into the ring".into());
        }
        if !r.entrants.iter().any(|e| e.sid == sid) {
            r.entrants.push(Entrant { sid, pid: pid.into(), name: name.into(), state: IN, score: 0.0, cp: 0, at: 0, outside: 0 });
        }
        Ok(())
    }

    /// A player left the room: out of the event (before it starts: as if they'd never come).
    pub fn left_room(&mut self, sid: u32) -> bool {
        let Some(r) = self.now.as_mut() else { return false };
        let Some(i) = r.entrants.iter().position(|e| e.sid == sid) else { return false };
        match r.phase {
            Phase::Call | Phase::Count => {
                r.entrants.remove(i);
            }
            Phase::Run => {
                if r.entrants[i].state == IN {
                    r.entrants[i].state = OUT;
                }
            }
            _ => {}
        }
        true
    }

    fn off(&mut self, tick: u32, why: Why, wait: u32) {
        if let Some(r) = self.now.take() {
            self.last = Some(r.kind);
        }
        self.why = why;
        self.next_at = Some(tick + wait);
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
            let due = *self.next_at.get_or_insert(tick + s.rules.first_ticks);
            if tick >= due && self.call(tick, None).is_ok() {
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
                    // who is still in the ring (a little slack) is in
                    r.entrants.retain(|e| at(e.sid).is_some_and(|p| flat(p.p, st[0], st[1]) <= s.rules.start_radius + s.rules.hold_slack));
                    if r.entrants.len() < s.rules.min_entrants {
                        self.off(tick, Why::Few, s.rules.retry_ticks);
                    } else {
                        r.phase = Phase::Count;
                        r.until = tick + s.rules.count_ticks;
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
                    self.off(tick, Why::Left, s.rules.retry_ticks);
                    tells.push(Tell::State);
                } else if tick >= r.until {
                    r.phase = Phase::Run;
                    r.until = tick + s.run_ticks(r.kind);
                    r.head_until = if r.kind == Kind::Hide { tick + s.kinds.hide.head_ticks } else { 0 };
                    for e in &mut r.entrants {
                        e.at = tick;
                    }
                    tells.push(Tell::State);
                }
            }
            Phase::Run => {
                let mut over = false;
                match r.kind {
                    Kind::Race => {
                        let (k, c) = (&s.kinds.race, &s.courses.race[r.course]);
                        let mut first = false;
                        for e in r.entrants.iter_mut().filter(|e| e.state == IN) {
                            let Some(p) = at(e.sid) else { continue };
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
                    Kind::Climb => {
                        let (k, c) = (&s.kinds.climb, &s.courses.climb[r.course]);
                        for e in r.entrants.iter_mut().filter(|e| e.state == IN) {
                            let Some(p) = at(e.sid) else { continue };
                            if flat(p.p, c.peak[0], c.peak[1]) > k.bounds {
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
                        // (in the ring, in a vehicle: on foot, on a ladder or a passenger neither holds nor contests it)
                        let inside: Vec<u32> = r
                            .entrants
                            .iter()
                            .filter(|e| e.state == IN)
                            .filter(|e| at(e.sid).is_some_and(|p| p.kind != proto::KIND_FOOT && p.kind != proto::KIND_SEAT && p.kind != proto::KIND_CLIMB && flat(p.p, c.top[0], c.top[1]) <= k.ring_radius))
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
                    let jitter = if s.rules.gap_jitter_ticks > 0 { self.rnd() % (2 * s.rules.gap_jitter_ticks + 1) } else { 0 };
                    self.off(tick, Why::Over, s.rules.gap_ticks + jitter - s.rules.gap_jitter_ticks.min(s.rules.gap_ticks));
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
    order
        .iter()
        .map(|e| {
            let place = placed.iter().position(|sid| *sid == e.sid).map_or(0, |i| i as u8 + 1);
            // (a place pays only when there were more entrants than places above it: two — the winner only)
            let bonus = if place >= 1 && (place as usize) < n.max(2) { s.rules.pay.places.get(place as usize - 1).copied().unwrap_or(0) } else { 0 };
            let pay = if e.state == OUT { 0 } else { s.rules.pay.part + bonus };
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
        ev.call(0, Some(kind)).unwrap();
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
        let h = f.played_one(Kind::Hide, 1);
        assert!(h.contains(&"ghost".to_string()) && h.contains(&"valley".to_string()), "{h:?}");
        assert_eq!((f.played, f.wins, f.won), (6, 4, [1, 1, 1, 1]));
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
        assert_eq!(s.rules.order, [Kind::Race, Kind::Climb, Kind::King, Kind::Hide]);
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
        // the second comes at 10 000: the first event 2 minutes on
        let mut called = 0;
        for t in 10_000..10_000 + s.rules.first_ticks + 2 {
            if ev.step(t, &two, 2, FLAT) == [Tell::State] {
                called = t;
                break;
            }
        }
        assert_eq!(called, 10_000 + s.rules.first_ticks);
        let first = ev.now.as_ref().unwrap().kind;
        assert_eq!(ev.now.as_ref().unwrap().phase, Phase::Call);
        // nobody comes to the ring: cancelled when the call ends ("few"), the next 4 minutes on — and never the same kind
        let mut t = called;
        loop {
            t += 1;
            if !ev.step(t, &two, 2, FLAT).is_empty() {
                break;
            }
        }
        assert_eq!(t, called + s.rules.call_ticks);
        assert!(ev.now.is_none() && ev.why == Why::Few);
        loop {
            t += 1;
            if !ev.step(t, &two, 2, FLAT).is_empty() {
                break;
            }
        }
        assert_eq!(t, called + s.rules.call_ticks + s.rules.retry_ticks);
        assert_ne!(ev.now.as_ref().unwrap().kind, first, "never the kind that ran last");
        // a room that isn't public calls none; held (a restart on its way), a public one doesn't either
        let mut own = Events::new(false, 1);
        assert!((0..20_000).all(|t| own.step(t, &two, 2, FLAT).is_empty()) && own.idle());
        let mut held = Events::new(true, 1);
        held.hold = true;
        assert!((0..20_000).all(|t| held.step(t, &two, 2, FLAT).is_empty()));
        assert!(held.call(0, Some(Kind::Race)).is_err());
    }

    #[test]
    fn in_by_the_ring_only_and_one_alone_is_cancelled() {
        let s = specs();
        let mut ev = Events::new(false, 3);
        ev.call(100, Some(Kind::King)).unwrap();
        assert!(ev.call(101, Some(Kind::Race)).is_err(), "one at a time");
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
                assert!(ev.left_room(4));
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
        // the standings came once a second, and midway had 3 ahead of 1 ahead of 2
        assert!(stood.len() >= 5);
        let mid = &stood[2];
        let score = |sid: u32| mid.iter().find(|e| e.0 == sid).unwrap().1;
        assert!(score(3) > score(1) && score(1) > score(2), "{mid:?}");
        // the result: 3, 1, 2 — by when each stood on the deck; 4 left: no place, no pay
        let of = |sid: u32| rows.iter().find(|r| r.sid == sid).unwrap();
        assert_eq!((of(3).place, of(1).place, of(2).place, of(4).place), (1, 2, 3, 0));
        assert_eq!(rows.iter().map(|r| r.sid).collect::<Vec<_>>()[..3], [3, 1, 2], "listed in that order");
        assert_eq!((of(3).pay, of(1).pay, of(2).pay, of(4).pay), (40 + 120, 40 + 60, 40 + 30, 0));
        // it ended when the last of the three was up — not at the 4 minutes
        assert_eq!(tick - t0, pace(2) * n as u32);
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
        assert_eq!(tick - t0, s.kinds.race.run_ticks, "nobody up the ladder: the 4 minutes");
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
        assert_eq!(tick - t0, s.kinds.climb.run_ticks, "two minutes");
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
                // 3 stands in it on foot the whole time: neither king nor contesting
                Player { sid: 3, kind: proto::KIND_FOOT, p: [tx - 3.0, 0.0, tz] },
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
        ev.left_room(hider);
        let told = ev.step(tick + 1, &[], 1, FLAT);
        assert!(matches!(told.first(), Some(Tell::Result(..))), "the hider gone: over");
    }
}
