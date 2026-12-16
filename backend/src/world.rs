//! A LIVE WORLD — one task owns everything in it (docs/MULTIPLAYER.md §5): the players in it and their poses, and
//! the things that exist (claims and their stockpiles, pieces, loose piles, stumps, worked rocks, ponds, the ground's
//! edits, the paving, each player's hands and trailer). Clients send intents; the world checks them — near enough,
//! yours, paid for, not guarded — applies them, stores them (db.rs, write-behind) and tells everyone.
//!
//! THE GUARD (the user, 2026-11-08): "if we are in that territory others can't steal, else if we are out they can".
//! A claim is guarded while its owner is inside it (their pose within its circle + 2 m) — or, with the world's
//! `offline_guard` rule, while they're offline. Unguarded, anyone may take from its stockpile, pick up its loose
//! piles and fell its trees (a RAID: the owner is told). Buildings are never taken or destroyed.

use std::{
    cell::RefCell,
    collections::{BTreeSet, HashMap, HashSet},
    sync::{
        Arc,
        atomic::{AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};


use bytes::Bytes;
use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, mpsc, oneshot};

use crate::{
    catalog::{self, Bag, CARRY_CAP, Mat, TRAILER_CAP},
    db::Db,
    events::{self, Events, Feats, Tell},
    map::{Ground, Maps},
    proto::{self, ClientMsg, Entity, Envelope, ShapeOp, Store},
    sky::{self, Sky, Weather},
    stats::Stats,
    util::{finite, now_ms, rand_id},
    weapons::{self, Fight, Weapon, Zone},
    wire,
};

// ---- how far, how much

/// Reach on foot (m) — generous: the pose is up to a few frames old.
const HAND: f32 = 8.0;
/// The trailer's reach (m) from its own pose.
const TRAILER_REACH: f32 = 10.0;
/// How far from a claim's edge its owner may build (m) — the build camera looks from above.
const BUILD_REACH: f32 = 40.0;
/// Faster than this (m/s) without the teleport flag: the pose is ignored.
const MAX_SPEED: f32 = 90.0;
/// (the plane: past its Vne in a dive — 165 kt is 85 m/s — and a tailwind on it)
const MAX_SPEED_PLANE: f32 = 130.0;
const MAX_PIECES: usize = 800;
const MAX_STROKES: usize = 3000;
const MAX_PONDS: usize = 4;
/// The ground may be raised / lowered this far (m) from the map's.
const MAX_EDIT: f32 = 8.0;
/// Messages a second (and the burst).
const MSG_RATE: f32 = 30.0;
const MSG_BURST: f32 = 60.0;
/// Poses: players within NEAR m of each other at every flush (as they come — 30 a second from the game); beyond, every
/// FAR_EVERY ticks (5 Hz).
const NEAR: f32 = 300.0;
/// THE POSES' FLUSH (2026-12-03, before going live — the user: "smooth … faster"): the poses go out FLUSHES times a game
/// tick (60 a second), not once (20): a pose waited for its room's tick 25 ms on average and up to 50 — that wait was
/// most of a pose's way through the server (the load test) and, being uneven, the others were drawn that much further
/// behind to hide it (Session.ts). A frame is still only the players who moved since: a flush with nothing new sends
/// nothing. The game's own clock (events, the sky, getting up) stays at 20 ticks a second.
const FLUSHES: u32 = 3;
/// (the A/B: `OVERHILL_FLUSHES=1` the old once a tick — syncplay.mjs against the game's `?net=old`)
fn flushes() -> u32 {
    static F: std::sync::OnceLock<u32> = std::sync::OnceLock::new();
    *F.get_or_init(|| std::env::var("OVERHILL_FLUSHES").ok().and_then(|v| v.parse().ok()).filter(|n: &u32| (1..=6).contains(n)).unwrap_or(FLUSHES))
}
/// Typed chat: a line's length (chars), the lines a player's report carries, the same line again refused within.
pub const CHAT_LEN: usize = 140;
const CHAT_KEEP: usize = 6;
const CHAT_AGAIN: Duration = Duration::from_secs(15);
/// The blows to a player's car kept for whoever joins after (a wreck is a few dozen; the hard landings count too).
const DENTS: usize = 160;
/// How long a player's health is kept after they leave.
const LOST_FOR: Duration = Duration::from_secs(600);
const FAR_EVERY: u32 = 4;
/// Over UDP (udp.rs), a pose that has stopped changing is sent this many times more, AGAIN_TICKS apart (100 ms): the
/// last pose of a car that stopped arrives even if a frame or two is lost (it would wait for the game's once-a-second
/// pose otherwise).
const AGAIN: u8 = 2;
const AGAIN_TICKS: u32 = 2;
/// Getting into another's car: this near it (m) — the door's walk is the game's.
const SEAT_REACH: f32 = 20.0;
/// How near the hired pilot's plane one must stand to hire him (m — his chair is by it; stood by his door after a landing).
const TAXI_REACH: f32 = 60.0;
/// FOUR A ROOM (2026-12-04 — the user: "in multiplayer limit it to 4 users in a room"; ten from 2026-11-30, docs/
/// MULTIPLAYER.md §11; 16 before): every kind of session holds at most this many; more players are more rooms. Each
/// is given one of the start's four BAYS (`Member::bay`, `Ev::Bay`): four arriving at once each park in their own.
pub const MAX_ROOM: u32 = 4;
/// A public room nobody has been in for this long is closed (`Hub::sweep`): matchmaking never fills a dead room.
pub const EMPTY_FOR: Duration = Duration::from_secs(120);
/// A seat held for a player matchmaking has just sent to a room, till their socket comes (`Hub::hold`).
const HOLD_FOR: Duration = Duration::from_secs(20);
/// A vote to put a player out counts for this long.
const VOTE_FOR: Duration = Duration::from_secs(90);

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(default)]
pub struct Rules {
    /// A claim stays guarded while its owner is offline.
    pub offline_guard: bool,
    /// A felled tree grows back after (min); not inside a claim.
    pub regrow_min: u32,
    /// A worked-out rock or scrap heap is back after (min).
    pub refill_min: u32,
    /// How many may be in at once — at most MAX_ROOM (docs/MULTIPLAYER.md §16: four a room since 2026-12-04, many rooms).
    pub max_players: u32,
    pub claim_min_r: f32,
    pub claim_max_r: f32,
    pub claims_per_player: u32,
    /// A creative world: building costs nothing (trying the kit out; off by default).
    pub creative: bool,
}

impl Default for Rules {
    fn default() -> Rules {
        Rules {
            offline_guard: false,
            regrow_min: 120,
            refill_min: 60,
            max_players: MAX_ROOM,
            claim_min_r: 12.0,
            claim_max_r: 40.0,
            claims_per_player: 1,
            creative: false,
        }
    }
}

#[derive(Clone, Serialize, Debug)]
pub struct WorldInfo {
    pub id: String,
    pub code: String,
    pub name: String,
    pub map: String,
    pub owner: String,
    pub rules: Rules,
    /// The session's kind (GTA Online's): "public" (found by matchmaking), "friends", "invite", "solo".
    pub visibility: String,
}

// ---- the things (as stored and as sent)

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Claim {
    pub id: String,
    pub owner: String,
    pub owner_name: String,
    pub x: f32,
    pub z: f32,
    pub r: f32,
    /// The ground's height at its centre (the flag's foot).
    pub y: f32,
    pub stock: Bag,
    pub created: u64,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Piece {
    pub id: String,
    pub kind: String,
    pub owner: String,
    pub claim: String,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub rot: f32,
    pub variant: u8,
}

/// A loose pile on the ground (logs where a tree fell, what someone put down).
#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Loose {
    pub id: String,
    pub mat: Mat,
    pub qty: u32,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    /// The claim it lies in (guarded with it).
    pub claim: Option<String>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Stump {
    pub tree: u32,
    pub x: f32,
    pub z: f32,
    pub at: u64,
    /// None: it stays cut (it stood in a claim).
    pub regrow_at: Option<u64>,
}

/// A rock or scrap heap being worked.
#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Node {
    pub key: String,
    pub left: u32,
    pub max: u32,
    pub refill_at: Option<u64>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Pond {
    pub id: String,
    pub claim: String,
    pub x: f32,
    pub z: f32,
    pub r: f32,
    /// The water's surface (m).
    pub level: f32,
}

#[derive(Clone, Serialize, Deserialize, Debug, Default)]
pub struct Inv {
    pub carry: Bag,
    pub trailer: Bag,
}

impl Inv {
    fn bag(&mut self, s: Store) -> &mut Bag {
        match s {
            Store::Carry => &mut self.carry,
            Store::Trailer => &mut self.trailer,
        }
    }
}

fn cap(s: Store) -> u32 {
    match s {
        Store::Carry => CARRY_CAP,
        Store::Trailer => TRAILER_CAP,
    }
}

/// A paving stroke.
#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Stroke {
    pub mat: String,
    pub x: f32,
    pub z: f32,
    pub r: f32,
}

/// A claim's ground edits: grid cell (i, j) → the height's change (cm) from the map's.
type Cells = HashMap<(i32, i32), i32>;

fn cells_vec(c: &Cells) -> Vec<[i32; 3]> {
    c.iter().map(|(&(i, j), &d)| [i, j, d]).collect()
}

// ---- what goes out

#[derive(Serialize)]
pub struct PlayerView<'a> {
    pub sid: u32,
    pub id: &'a str,
    pub name: &'a str,
}

/// A stump as the clients see it (no clock).
#[derive(Serialize)]
pub struct StumpView {
    pub tree: u32,
    pub x: f32,
    pub z: f32,
}

#[derive(Serialize)]
pub struct NodeView<'a> {
    pub key: &'a str,
    pub left: u32,
}

#[derive(Serialize)]
pub struct StateView<'a> {
    pub players: Vec<PlayerView<'a>>,
    pub claims: Vec<&'a Claim>,
    pub guards: Vec<(&'a str, bool)>,
    pub cells: Vec<(&'a str, Vec<[i32; 3]>)>,
    pub paint: Vec<(&'a str, &'a Vec<Stroke>)>,
    pub pieces: Vec<&'a Piece>,
    pub drops: Vec<&'a Loose>,
    pub stumps: Vec<StumpView>,
    pub nodes: Vec<NodeView<'a>>,
    pub ponds: Vec<&'a Pond>,
}

#[derive(Serialize)]
#[serde(tag = "t", rename_all = "snake_case")]
#[allow(clippy::large_enum_variant)] // (made, serialised and dropped at once)
pub enum Ev<'a> {
    Welcome { you: PlayerView<'a>, world: &'a WorldInfo, state: StateView<'a>, inv: &'a Inv },
    Joined { sid: u32, id: &'a str, name: &'a str },
    Left { sid: u32 },
    Chat { sid: u32, name: &'a str, text: &'a str },
    Ride { sid: u32, car: &'a str, paint: &'a str },
    Dent { sid: u32, px: f32, py: f32, pz: f32, dx: f32, dy: f32, dz: f32, dv: f32, kind: proto::DentKind },
    TreeCut { tree: u32, x: f32, z: f32, by: u32 },
    TreeBack { tree: u32 },
    Drop { drop: &'a Loose },
    DropGone { id: &'a str },
    Node { key: &'a str, left: u32 },
    NodeBack { key: &'a str },
    Inv { inv: &'a Inv },
    Claim { claim: &'a Claim },
    ClaimGone { id: &'a str },
    Stock { claim: &'a str, stock: Bag },
    Guard { claim: &'a str, on: bool },
    Raid { claim: &'a str, owner: &'a str, by: u32, by_name: &'a str, bag: Bag },
    Piece { piece: &'a Piece },
    PieceGone { id: &'a str },
    Cells { claim: &'a str, cells: Vec<[i32; 3]> },
    Pave { claim: &'a str, stroke: &'a Stroke },
    Pond { pond: &'a Pond },
    PondGone { id: &'a str },
    Ok { req: u32 },
    Err { req: Option<u32>, msg: &'a str },
    Pong { n: u32 },
    Armed { sid: u32, weapon: Weapon },
    Shot { sid: u32, weapon: Weapon, x: f32, y: f32, z: f32, dx: f32, dy: f32, dz: f32 },
    /// A player's health now — the hit that took it (`by` 0 and `fists`: none, it came back).
    Health { sid: u32, hp: f32, by: u32, weapon: Weapon, zone: Zone },
    Down { sid: u32, by: u32, by_name: &'a str, weapon: Weapon },
    Up { sid: u32 },
    Sky { hour: f32, weather: Weather, spell: Weather, left: f32, cloud: f32, rain: f32, wet: f32 },
    Rope { sid: u32, state: proto::RopeState, to: u32, point: u8, len: f32, reel: bool, x: f32, y: f32, z: f32 },
    /// Player `sid` in player `to`'s car at `seat` (1–3) — `to` 0: out of it (proto `Seat`).
    Seat { sid: u32, to: u32, seat: u8 },
    /// Player `sid` unlocked a region (`what` 0) or found a place (1) — everyone else gets it too (proto `Unlock`).
    Unlock { sid: u32, what: u8, id: u32 },
    /// Player `sid` used a repair kit on player `to`'s car (proto `Fix`): `to`'s game mends it.
    Fix { sid: u32, to: u32 },
    /// Player `sid`'s car shoved yours (proto `Shove`) — to the shoved one alone.
    Shove { sid: u32, dvx: f32, dvz: f32, x: f32, z: f32 },
    /// Player `sid` poured a petrol can into your car (proto `Fuel`) — to its owner alone.
    Fuel { sid: u32, to: u32 },
    /// Player `sid`'s plane: player `to` (one who sat in it) has the controls now — its pilot jumped or dropped out in
    /// the air (proto `Pilot`, or their leaving). The others aboard sit in `to`'s plane from now (their `Seat`s told too).
    Pilot { sid: u32, to: u32 },
    /// Player `sid`'s wrecker's lift (proto `Lift`) — everyone.
    Lift { sid: u32, state: u8, to: u32, end: u8, ext: u8, wing: u8, car: &'a str, paint: &'a str },
    /// Player `sid`'s Hank (proto `Hank`) — the others.
    Hank { sid: u32, state: u8, x: f32, z: f32, h: f32, v: f32, wx: f32, wz: f32, wh: f32 },
    /// The room's hired pilot's plane (proto `Taxi`), kept by player `sid` — the others; everyone when its keeper changes.
    Taxi { sid: u32, state: u8, phase: u8, x: f32, y: f32, z: f32, course: f32, v: f32, vy: f32, pitch: f32, bank: f32, dest: u8, from: u8, bits: u8, left: u8 },
    /// Player `sid` asks the hired pilot (proto `TaxiAsk`) — the others.
    TaxiAsk { sid: u32, what: u8 },
    /// DRIVING ANOTHER PLAYER'S CAR (proto `Drive`): player `sid`'s word about player `to`'s car — or, `state`
    /// DRIVE_IS, `sid` drives `to`'s car (`to` 0: its owner has gone). Everyone, but ASK and NO: to `to` alone.
    Drive { sid: u32, to: u32, state: u8, car: &'a str, paint: &'a str, data: &'a str },
    /// Player `sid`'s mark on the map (proto `Mark`) — the others.
    Mark { sid: u32, on: u8, x: f32, z: f32 },
    /// THE SESSION'S HOST now (GTA Online's): the world's owner while they're in it, else whoever has been in longest —
    /// only they set the hour and the weather (`sky`). Told on joining and whenever it changes.
    Host { sid: u32 },
    /// The server's word to everyone in the room (a restart on its way, a player put out).
    Notice { text: &'a str },
    /// A VOTE to put player `sid` out (a public session): `by` voted, `votes` of the `need` are in.
    Vote { sid: u32, by: u32, votes: u32, need: u32 },
    /// Player `sid` said quick phrase `phrase` (proto `Say`).
    Said { sid: u32, phrase: u8 },
    /// THE CREW'S SURVEY as the room has it (told to whoever joins): the grid's side (cells), the cells explored as
    /// runs (so many not, so many explored, so many not … from the first cell on), the places found, the regions
    /// surveyed.
    Survey { side: u32, runs: Vec<u32>, found: Vec<u32>, regions: Vec<u32> },
    /// Cells player `sid` has just explored that the room hadn't (proto `Seen`).
    Seen { sid: u32, cells: &'a [u32] },
    /// THE ROOM'S EVENT as it stands (docs/EVENTS.md): its number, kind and course (an index into proto/events.json's
    /// courses of that kind), its phase and the ticks left in it (`head`: of the hider's head start), who's in, who
    /// hides (0: nobody); `off` with `why` when none runs. Told on each change and to whoever joins.
    Event { id: u32, kind: events::Kind, phase: events::Phase, course: u32, left: u32, head: u32, entrants: Vec<u32>, hider: u32, why: events::Why },
    /// The standings, once a second through an event's run: each entrant's score and state (0 in, 1 finished, 2 out).
    Standing { id: u32, left: u32, rows: Vec<StandRow> },
    /// An event's result: the places (0: none), the scores, each player's pay (◆ — their own game adds it).
    Result { id: u32, kind: events::Kind, rows: Vec<ResultRow<'a>> },
    /// WHAT PLAYER `sid` WEARS of what the events have earned them (docs/events/REWARDS.md): a title's id ("": none),
    /// the gear on their car. Told on joining (each one's who wears anything) and when it changes.
    Look { sid: u32, title: &'a str, gear: &'a [String] },
    /// (to the one player) what an event has just unlocked for them — the rewards' ids — and their counts now.
    Earned { items: &'a [String], played: u32, wins: u32 },
    /// What's broken on player `sid`'s plane (proto `Pdmg`) — told on change and to whoever joins.
    Pdmg { sid: u32, parts: u32 },
    /// Player `sid` now in GARAGE `shop` (a repair shop's landmark id) — 0: in none (proto `Garage`). Told to everyone
    /// on a change and, for each player in one, to whoever joins.
    Garage { shop: u32, sid: u32 },
    /// (to the one player, right after the welcome) their BAY at the start (0 … MAX_ROOM − 1): a new game's car parks
    /// there, clear of everyone else's (proto `Bay`).
    Bay { bay: u32 },
    /// THE DAILY CRATE (docs/CRATE.md): taken on `day` (days since 1970, UTC) by player `sid` (`name`: theirs —
    /// they may have left since). Told to everyone when it's taken and to whoever joins the same day.
    Crate { sid: u32, day: u32, name: &'a str },
}

#[derive(Serialize)]
pub struct StandRow {
    pub sid: u32,
    pub score: f32,
    pub state: u8,
}

#[derive(Serialize)]
pub struct ResultRow<'a> {
    pub sid: u32,
    pub name: &'a str,
    pub place: u8,
    pub score: f32,
    pub pay: u32,
}

/// THE CREW'S SURVEY (2026-11-30 — docs/NEXT_coop.md §4, docs/MULTIPLAYER.md §11.1): what the room has explored
/// TOGETHER — the land (a bit a cell of the survey's grid), the places found, the regions surveyed from their towers.
/// Anyone's counts for all; a newcomer is told all of it; kept with the room's things.
pub struct Crew {
    /// Cells a side (the box's width over SURVEY_CELL).
    pub side: u32,
    seen: Vec<u64>,
    pub found: BTreeSet<u32>,
    pub regions: BTreeSet<u32>,
}

impl Crew {
    pub fn new(half: f32) -> Crew {
        let side = ((2.0 * half / proto::SURVEY_CELL).round() as u32).clamp(1, 1024);
        Crew { side, seen: vec![0; ((side * side) as usize).div_ceil(64)], found: BTreeSet::new(), regions: BTreeSet::new() }
    }

    pub fn cells(&self) -> u32 {
        self.side * self.side
    }

    pub fn has(&self, q: u32) -> bool {
        q < self.cells() && self.seen[(q / 64) as usize] >> (q % 64) & 1 == 1
    }

    /// Cell `q` explored → whether it was news.
    pub fn see(&mut self, q: u32) -> bool {
        if q >= self.cells() || self.has(q) {
            return false;
        }
        self.seen[(q / 64) as usize] |= 1 << (q % 64);
        true
    }

    /// A cell's middle (m), as the game's Survey.ts lays the grid: row by row from the north-west.
    pub fn middle(&self, q: u32, half: f32) -> (f32, f32) {
        let (i, j) = (q % self.side, q / self.side);
        (-half + (i as f32 + 0.5) * proto::SURVEY_CELL, -half + (j as f32 + 0.5) * proto::SURVEY_CELL)
    }

    /// The cells as runs: so many unexplored, so many explored, … (nothing explored: no runs at all).
    pub fn runs(&self) -> Vec<u32> {
        let mut out = vec![];
        let (mut on, mut n) = (false, 0u32);
        for q in 0..self.cells() {
            if self.has(q) == on {
                n += 1;
            } else {
                out.push(n);
                on = !on;
                n = 1;
            }
        }
        // (the last run only if it's of explored cells: trailing unexplored land needs no telling)
        if on {
            out.push(n);
        }
        out
    }

    pub fn set_runs(&mut self, runs: &[u32]) {
        let (mut q, mut on) = (0u32, false);
        for &n in runs {
            if on {
                for k in q..q.saturating_add(n).min(self.cells()) {
                    self.see(k);
                }
            }
            q = q.saturating_add(n);
            on = !on;
        }
    }

    pub fn explored(&self) -> u32 {
        self.seen.iter().map(|w| w.count_ones()).sum()
    }

    /// The survey as kept before 2026-12-02 — runs over the BOX's grid (`box_half`) — carried into this one (the played
    /// land's, `play_half`: the same 64 m cells, the box's in its middle).
    pub fn carry_from_box(&mut self, runs: &[u32], box_half: f32, play_half: f32) {
        let mut old = Crew::new(box_half);
        old.set_runs(runs);
        let off = ((play_half - box_half) / proto::SURVEY_CELL).round() as u32;
        for q in 0..old.cells() {
            if old.has(q) {
                let (i, j) = (q % old.side + off, q / old.side + off);
                if i < self.side && j < self.side {
                    self.see(j * self.side + i);
                }
            }
        }
    }
}

pub enum Out {
    /// An event (never dropped: a client that can't keep up is let go).
    Event(Bytes),
    /// A poses frame (dropped when the client's queue is full).
    Bin(Bytes),
    Close(String),
}

pub enum Cmd {
    /// (`feats`: what the events have earned them, from their account — the room keeps it while they're in)
    Join { pid: String, name: String, feats: Feats, tx: mpsc::Sender<Out>, reply: oneshot::Sender<Result<u32, String>> },
    Leave { sid: u32 },
    /// (`at`: when the socket read it — its wait for the room is measured, stats.rs `queue`)
    Msg { sid: u32, env: Envelope, at: Instant },
    Pose { sid: u32, t: u16, ents: Vec<Entity>, at: Instant },
    /// Their poses now come over UDP (`on`) or back on their WebSocket (udp.rs): over UDP a lost frame is gone for good,
    /// so a pose that stops changing is sent AGAIN (`AGAIN` times) — the last pose of a car that stopped must arrive.
    Udp { sid: u32, on: bool },
    /// The server's word to the room (`Ev::Notice`) — a restart on its way.
    Notice { text: String },
    /// Everyone let go (the server stops): their games come back on their own.
    Close { why: String },
    /// No event is called from here on (the server drains for a restart).
    Hold,
    /// (tests, the harness's own server) the next event due in `ticks` — a drop race's offer, with `drop`.
    #[allow(dead_code)]
    EventIn { ticks: u32, drop: bool, kind: Option<crate::events::Kind>, course: Option<usize> },
    /// (tests) everything the world holds, as JSON.
    #[allow(dead_code)]
    Dump { reply: oneshot::Sender<serde_json::Value> },
}

struct Member {
    pid: String,
    name: String,
    tx: mpsc::Sender<Out>,
    ents: Vec<Entity>,
    /// slot 0's last accepted pose: when, where.
    last: Option<(Instant, [f32; 3])>,
    budget: f32,
    budget_at: Instant,
    /// Its pose's version: one more for each pose taken (0: none yet).
    ver: u32,
    /// Each other player's `ver` last sent to this one.
    seen: HashMap<u32, u32>,
    /// Their clock when they took the pose `ents` (ms, mod 65 536 — proto.rs), relayed with it.
    t: u16,
    /// Their health, what's in their hands, their shots in the air (weapons.rs) — kept a while after they leave (`lost`).
    fight: Fight,
    /// The car they drive (`ride`) and the blows it has taken since it was whole (`dent`, at most DENTS) — told again to
    /// whoever joins after (a newcomer saw everyone's car whole, and fists in every hand: 2026-11-24).
    car: String,
    /// Its paint as their garage has it ("#rrggbb", "" the car's own).
    paint: String,
    /// Their BAY at the start (0 … MAX_ROOM − 1 — the lowest no one else in holds, given on joining): where a new
    /// game's car is parked, apart from everyone's (the client's start.ts bays).
    bay: u32,
    /// When they came (the order of joining: the host passes to whoever has been in longest).
    since: u64,
    dents: Vec<Dent>,
    /// Their tow rope as last told (none: on its drum).
    rope: Option<proto::Rope>,
    /// (a wrecker's) its lift as last told — a newcomer is told it
    lift: Option<proto::Lift>,
    /// (their Hank, out — docs/PLAN_hank.md) as last told: a newcomer is told it
    hank: Option<HankAt>,
    /// (their mark on the map — proto `Mark`) as last told: a newcomer is told it
    mark: Option<[f32; 2]>,
    /// A PASSENGER: in player .0's car at seat .1 (1–3) — told to whoever joins after.
    seat: Option<(u32, u8)>,
    /// Their plane's damage (proto `Pdmg` — 0 whole), told to whoever joins after.
    pdmg: u32,
    /// What they may still say (chat, quick phrases: one every 2 s, three at once) and when it was last counted.
    say: f32,
    say_at: Instant,
    /// Their last lines of typed chat as typed (CHAT_KEEP, the newest last) and when the last was: a report carries them
    /// (whoever reads the reports sees what was said), the same line again soon is refused.
    said: std::collections::VecDeque<(String, Instant)>,
    /// What the events have earned them, and what they wear of it (their account's — kept as it changes).
    feats: Feats,
    /// Their poses come over UDP (udp.rs): what's sent to them may be lost — each other player's pose sent again, up to
    /// AGAIN times, AGAIN_TICKS apart, once it stops changing (that player → (the tick it was last sent, sends left)).
    udp: bool,
    again: HashMap<u32, (u32, u8)>,
}

type R = Result<(), String>;
/// A player's Hank as last told (proto `Hank`).
#[derive(Clone, Copy)]
struct HankAt {
    state: u8,
    x: f32,
    z: f32,
    h: f32,
    v: f32,
    wx: f32,
    wz: f32,
    wh: f32,
}
/// A CAR DRIVEN BY ONE WHO ISN'T ITS OWNER (proto `Drive` — docs/BUGS_1215.md §3): whose it is (`owner` 0: they've gone —
/// its driver keeps it till they get out; `owner_pid` brings it back to them if they come back first), its model and paint.
#[derive(Debug, Clone)]
struct Borrow {
    owner: u32,
    owner_pid: String,
    car: String,
    paint: String,
}

/// (proto `Drive`) the car's state as the games tell it, JSON — never read here; at most this long
const DRIVE_DATA: usize = 24_000;
/// (proto `Drive`) how near another's empty car one stands to take it (its middle, m)
const DRIVE_REACH: f32 = 9.0;

/// The room's hired pilot's plane as last told (proto `Taxi`).
#[derive(Clone, Copy)]
struct TaxiAt {
    state: u8,
    phase: u8,
    x: f32,
    y: f32,
    z: f32,
    course: f32,
    v: f32,
    vy: f32,
    pitch: f32,
    bank: f32,
    dest: u8,
    from: u8,
    bits: u8,
    left: u8,
}
fn taxi_ev(sid: u32, k: &TaxiAt) -> Ev<'static> {
    Ev::Taxi { sid, state: k.state, phase: k.phase, x: k.x, y: k.y, z: k.z, course: k.course, v: k.v, vy: k.vy, pitch: k.pitch, bank: k.bank, dest: k.dest, from: k.from, bits: k.bits, left: k.left }
}
fn hank_ev(sid: u32, k: &HankAt) -> Ev<'static> {
    Ev::Hank { sid, state: k.state, x: k.x, z: k.z, h: k.h, v: k.v, wx: k.wx, wz: k.wz, wh: k.wh }
}
fn lift_ev(sid: u32, l: &proto::Lift) -> Ev<'_> {
    Ev::Lift { sid, state: l.state, to: l.to, end: l.end, ext: l.ext, wing: l.wing, car: &l.car, paint: &l.paint }
}
fn rope_ev(sid: u32, r: &proto::Rope) -> Ev<'static> {
    Ev::Rope { sid, state: r.state, to: r.to, point: r.point, len: r.len, reel: r.reel, x: r.x, y: r.y, z: r.z }
}

/// A blow to a car as its game told it (proto.rs `Dent`): where, the way, the change of velocity, what kind.
type Dent = (f32, f32, f32, f32, f32, f32, f32, proto::DentKind);

pub struct World {
    info: WorldInfo,
    db: Db,
    ground: Arc<Ground>,
    online: Arc<AtomicU32>,
    members: HashMap<u32, Member>,
    next_sid: u32,
    tick: u32,
    /// Flushes of the poses so far (FLUSHES a tick), and whether this one is a far one's (FAR_EVERY ticks).
    flushes: u32,
    far_due: bool,
    claims: HashMap<String, Claim>,
    cells: HashMap<String, Cells>,
    paint: HashMap<String, Vec<Stroke>>,
    pieces: HashMap<String, Piece>,
    drops: HashMap<String, Loose>,
    stumps: HashMap<u32, Stump>,
    nodes: HashMap<String, Node>,
    ponds: HashMap<String, Pond>,
    invs: HashMap<String, Inv>,
    /// The guard last told for each claim.
    guards: HashMap<String, bool>,
    /// Members whose queue overflowed or closed: dropped after the current command.
    kicks: RefCell<Vec<u32>>,
    /// The health of those who left lately (by player id; LOST_FOR): coming back — a reload, a dropped line — they are
    /// as they were, not whole (a reload healed you, and got you up at once).
    lost: HashMap<String, (Fight, Instant)>,
    /// The hour and the weather (sky.rs): the world's, run here, told to everyone.
    sky: Sky,
    /// Joins so far (each member's `since`), and the host last told (0: none).
    joins: u64,
    host_told: u32,
    /// The server's measures (stats.rs).
    stats: Arc<Stats>,
    /// PUT OUT of this session (by player id — kept as `kick` rows): not let back in.
    banned: HashSet<String>,
    /// The votes to put a player out (a public session): the player → who voted, when.
    votes: HashMap<u32, HashMap<u32, Instant>>,
    /// Who has reported whom here (player ids): once each.
    reported: HashSet<(String, String)>,
    /// What the room has explored together (the crew's one survey note).
    crew: Crew,
    /// The room's events (events.rs — docs/EVENTS.md): called by itself in a public room, by the host elsewhere.
    events: Events,
    /// WHO IS IN A GARAGE (docs/GARAGE.md): a player → the repair shop they're in. Any number a garage (2026-12-04 — the
    /// user: "all can use it"): each player's garage is their own room; their car, in its bay, is drawn by nobody else.
    garages: HashMap<u32, u32>,
    /// THE HIRED PILOT'S PLANE (docs/PLAN_pilot.md — proto `Taxi`): who keeps it (flies it in their game) and how it
    /// was last told; none: he sits at his place. Its seats: the members' `seat`s with `proto::TAXI`.
    taxi: Option<(u32, TaxiAt)>,
    /// THE CARS DRIVEN BY ONE WHO ISN'T THEIR OWNER (proto `Drive`): the driver → whose car.
    drives: HashMap<u32, Borrow>,
    /// THE DAILY CRATE (docs/CRATE.md): who took it in this room, and on what day (days since 1970, UTC) — a new day,
    /// it's there again …
    crate_took: Option<(u32, u32, String)>,
    /// … and every room's takers (a player id → the day they last took one): one a player a day across the server
    /// (the Hub's, shared — a room alone in the tests).
    pub crates: Crates,
}

/// The daily crate's takers across every room: a player id → the day they took it (docs/CRATE.md).
pub type Crates = Arc<std::sync::Mutex<HashMap<String, u32>>>;

/// THE DAILY CRATE's spot and pay (proto/crate.json — the game builds it there).
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrateSpec {
    pub x: f32,
    pub z: f32,
    pub coins: u32,
    pub pose_reach: f32,
}
pub fn crate_spec() -> &'static CrateSpec {
    static S: std::sync::OnceLock<CrateSpec> = std::sync::OnceLock::new();
    S.get_or_init(|| serde_json::from_str(include_str!("../../proto/crate.json")).expect("proto/crate.json"))
}
/// Today, as the crate counts days: days since 1970, UTC.
pub fn crate_day(now_ms: u64) -> u32 {
    (now_ms / 86_400_000) as u32
}

impl World {
    pub fn new(info: WorldInfo, rows: Vec<(String, String, String)>, db: Db, ground: Arc<Ground>) -> World {
        World::with_stats(info, rows, db, ground, Arc::new(Stats::default()))
    }

    pub fn with_stats(info: WorldInfo, rows: Vec<(String, String, String)>, db: Db, ground: Arc<Ground>, stats: Arc<Stats>) -> World {
        let crew = Crew::new(ground.play_half());
        // (the survey as kept before 2026-12-02 — the box's grid: carried into the whole country's — `seen2`)
        let mut old_seen: Option<Vec<u32>> = None;
        let mut new_seen = false;
        let events = Events::new(info.visibility == "public", now_ms() as u32);
        let mut w = World {
            crew,
            events,
            garages: HashMap::new(),
            taxi: None,
            drives: HashMap::new(),
            crate_took: None,
            crates: Crates::default(),
            info,
            db,
            ground,
            stats,
            online: Arc::new(AtomicU32::new(0)),
            members: HashMap::new(),
            next_sid: 1,
            tick: 0,
            flushes: 0,
            far_due: false,
            sky: Sky::new(now_ms() as u32),
            claims: HashMap::new(),
            cells: HashMap::new(),
            paint: HashMap::new(),
            pieces: HashMap::new(),
            drops: HashMap::new(),
            stumps: HashMap::new(),
            nodes: HashMap::new(),
            ponds: HashMap::new(),
            invs: HashMap::new(),
            guards: HashMap::new(),
            kicks: RefCell::new(vec![]),
            lost: HashMap::new(),
            joins: 0,
            host_told: 0,
            banned: HashSet::new(),
            votes: HashMap::new(),
            reported: HashSet::new(),
        };
        for (kind, id, data) in rows {
            let ok = match kind.as_str() {
                "claim" => serde_json::from_str(&data).map(|c| { let _ = w.claims.insert(id.clone(), c); }),
                "cells" => serde_json::from_str::<Vec<[i32; 3]>>(&data).map(|v| { let _ = w.cells.insert(id.clone(), v.into_iter().map(|[i, j, d]| ((i, j), d)).collect()); }),
                "paint" => serde_json::from_str(&data).map(|v| { let _ = w.paint.insert(id.clone(), v); }),
                "piece" => serde_json::from_str(&data).map(|v| { let _ = w.pieces.insert(id.clone(), v); }),
                "drop" => serde_json::from_str(&data).map(|v| { let _ = w.drops.insert(id.clone(), v); }),
                "stump" => serde_json::from_str::<Stump>(&data).map(|v| { let _ = w.stumps.insert(v.tree, v); }),
                "node" => serde_json::from_str(&data).map(|v| { let _ = w.nodes.insert(id.clone(), v); }),
                "pond" => serde_json::from_str(&data).map(|v| { let _ = w.ponds.insert(id.clone(), v); }),
                "inv" => serde_json::from_str(&data).map(|v| { let _ = w.invs.insert(id.clone(), v); }),
                "kick" => { w.banned.insert(id.clone()); Ok(()) }
                "crew" => serde_json::from_str::<Vec<u32>>(&data).map(|v| match id.as_str() {
                    "seen2" => { new_seen = true; w.crew.set_runs(&v) }
                    "seen" => old_seen = Some(v),
                    "found" => w.crew.found.extend(v),
                    "regions" => w.crew.regions.extend(v),
                    _ => {}
                }),
                _ => Ok(()),
            };
            if let Err(e) = ok {
                tracing::warn!("world {}: bad {kind} row {id}: {e}", w.info.id);
            }
        }
        if let (Some(v), false) = (old_seen, new_seen) {
            let (box_half, play_half) = (w.ground.half(), w.ground.play_half());
            w.crew.carry_from_box(&v, box_half, play_half);
        }
        let ids: Vec<String> = w.claims.keys().cloned().collect();
        for id in ids {
            let g = w.guarded(&w.claims[&id]);
            w.guards.insert(id, g);
        }
        w
    }

    pub async fn run(mut self, mut rx: mpsc::Receiver<Cmd>) {
        let mut poses = tokio::time::interval(Duration::from_micros(50_000 / flushes() as u64));
        poses.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut slow = tokio::time::interval(Duration::from_secs(5));
        loop {
            tokio::select! {
                cmd = rx.recv() => match cmd {
                    Some(c) => self.handle(c),
                    None => break,
                },
                due = poses.tick() => {
                    // (how late the tick ran, how long its work took: the health page's p99s)
                    let t0 = Instant::now();
                    self.stats.late.add(t0.saturating_duration_since(due.into_std()));
                    self.flushes = self.flushes.wrapping_add(1);
                    if self.flushes.is_multiple_of(flushes()) {
                        self.game_tick();
                    }
                    self.flush_poses();
                    self.stats.tick.add(t0.elapsed());
                }
                _ = slow.tick() => self.regrow(now_ms()),
            }
            self.apply_kicks();
        }
    }

    // ---- members

    fn handle(&mut self, cmd: Cmd) {
        match cmd {
            Cmd::Join { pid, name, feats, tx, reply } => {
                // (the same player again — a reload, a second tab: the old connection goes)
                let old: Vec<u32> = self.members.iter().filter(|(_, m)| m.pid == pid).map(|(s, _)| *s).collect();
                for s in old {
                    if let Some(m) = self.members.get(&s) {
                        let _ = m.tx.try_send(Out::Close("joined from somewhere else".into()));
                    }
                    self.leave(s);
                }
                if self.banned.contains(&pid) {
                    let _ = reply.send(Err("you were kicked from this session".into()));
                    return;
                }
                if self.members.len() as u32 >= self.info.rules.max_players {
                    let _ = reply.send(Err("the session is full".into()));
                    return;
                }
                // (a session id fits in 16 bits on the wire: the next free one, round again after 65535)
                let mut sid = self.next_sid;
                while self.members.contains_key(&sid) {
                    sid = sid % 65535 + 1;
                }
                self.next_sid = sid % 65535 + 1;
                let now = Instant::now();
                // (back within LOST_FOR: their health as it was — down still, if they were — up at once if their time is over (`get_up`); the weapon in their hands is
                //  told again by their game)
                self.lost.retain(|_, (_, at)| now.duration_since(*at) < LOST_FOR);
                let fight = match self.lost.remove(&pid) {
                    Some((mut f, _)) => {
                        f.arm(Weapon::Fists, self.tick);
                        f
                    }
                    None => Fight::new(),
                };
                let bay = (0..MAX_ROOM).find(|b| !self.members.values().any(|m| m.bay == *b)).unwrap_or(0);
                self.members.insert(sid, Member { pid, name, tx, ents: vec![], last: None, budget: MSG_BURST, budget_at: now, ver: 0, seen: HashMap::new(), t: 0, fight, car: String::new(), paint: String::new(), bay, since: self.joins, dents: vec![], rope: None, lift: None, hank: None, mark: None, seat: None, pdmg: 0, say: 3.0, say_at: now, said: Default::default(), feats, udp: false, again: HashMap::new() });
                self.joins += 1;
                self.stats.joins.fetch_add(1, Ordering::Relaxed);
                self.online.store(self.members.len() as u32, Ordering::Relaxed);
                let m = &self.members[&sid];
                let welcome = Ev::Welcome {
                    you: PlayerView { sid, id: &m.pid, name: &m.name },
                    world: &self.info,
                    state: self.state_view(),
                    inv: self.invs.get(&m.pid).unwrap_or(&EMPTY_INV),
                };
                self.to(sid, &welcome);
                // (their bay at the start: a new game's car parked there — never on another's)
                self.to(sid, &Ev::Bay { bay });
                // (the hour and the weather: the world's, not the newcomer's own)
                self.to(sid, &self.sky_ev());
                // (what the crew has explored together: theirs too)
                self.to(sid, &self.crew_ev());
                // (an event on: where it stands — and back in it, if they left it a moment ago: a reconnect)
                let back = self.events.rejoined(&self.members[&sid].pid.clone(), sid);
                if back {
                    self.all(&self.event_ev());
                } else if self.events.now.is_some() {
                    self.to(sid, &self.event_ev());
                }
                // (their own health, if they came back hurt or down)
                {
                    let f = &self.members[&sid].fight;
                    if f.down_until.is_some() {
                        self.to(sid, &Ev::Down { sid, by: 0, by_name: "", weapon: Weapon::Fists });
                    } else if f.hp < weapons::specs().health {
                        self.to(sid, &Ev::Health { sid, hp: f.hp, by: 0, weapon: Weapon::Fists, zone: Zone::Body });
                    }
                }
                // (the daily crate: taken today in this room — by whom)
                if let Some((day, by, name)) = &self.crate_took
                    && *day == crate_day(now_ms())
                {
                    self.to(sid, &Ev::Crate { sid: *by, day: *day, name });
                }
                // (who is in a garage, and which)
                for (&by, &shop) in &self.garages {
                    self.to(sid, &Ev::Garage { shop, sid: by });
                }
                // (what the welcome's state doesn't hold, the newcomer told now: each one's car, its dents, the weapon
                //  in their hands, their health, who is down)
                for (o, om) in &self.members {
                    if *o == sid {
                        continue;
                    }
                    if !om.car.is_empty() {
                        self.to(sid, &Ev::Ride { sid: *o, car: &om.car, paint: &om.paint });
                    }
                    for &(px, py, pz, dx, dy, dz, dv, kind) in &om.dents {
                        self.to(sid, &Ev::Dent { sid: *o, px, py, pz, dx, dy, dz, dv, kind });
                    }
                    if let Some(r) = om.rope {
                        self.to(sid, &rope_ev(*o, &r));
                    }
                    if let Some(l) = &om.lift {
                        self.to(sid, &lift_ev(*o, l));
                    }
                    if let Some(k) = &om.hank {
                        self.to(sid, &hank_ev(*o, k));
                    }
                    if let Some([x, z]) = om.mark {
                        self.to(sid, &Ev::Mark { sid: *o, on: 1, x, z });
                    }
                    if let Some((to, seat)) = om.seat {
                        self.to(sid, &Ev::Seat { sid: *o, to, seat });
                    }
                    if om.pdmg != 0 {
                        self.to(sid, &Ev::Pdmg { sid: *o, parts: om.pdmg });
                    }
                    if !om.feats.title.is_empty() || !om.feats.gear.is_empty() {
                        self.to(sid, &Ev::Look { sid: *o, title: &om.feats.title, gear: &om.feats.gear });
                    }
                    let f = &om.fight;
                    if f.weapon != Weapon::Fists {
                        self.to(sid, &Ev::Armed { sid: *o, weapon: f.weapon });
                    }
                    if f.down_until.is_some() {
                        self.to(sid, &Ev::Down { sid: *o, by: 0, by_name: "", weapon: Weapon::Fists });
                    } else if f.hp < weapons::specs().health {
                        self.to(sid, &Ev::Health { sid: *o, hp: f.hp, by: 0, weapon: Weapon::Fists, zone: Zone::Body });
                    }
                }
                if let Some((keeper, at)) = &self.taxi {
                    self.to(sid, &taxi_ev(*keeper, at));
                }
                // (the cars driven by one who isn't their owner — an owner come back (a reconnect): theirs again)
                {
                    let pid = self.members[&sid].pid.clone();
                    let mut back = vec![];
                    for (d, b) in self.drives.iter_mut() {
                        if b.owner == 0 && b.owner_pid == pid {
                            b.owner = sid;
                            back.push(*d);
                        }
                    }
                    for (d, b) in &self.drives {
                        if !back.contains(d) {
                            self.to(sid, &Ev::Drive { sid: *d, to: b.owner, state: proto::DRIVE_IS, car: &b.car, paint: &b.paint, data: "" });
                        }
                    }
                    for d in back {
                        let b = &self.drives[&d];
                        self.all(&Ev::Drive { sid: d, to: sid, state: proto::DRIVE_IS, car: &b.car, paint: &b.paint, data: "" });
                    }
                }
                let m = &self.members[&sid];
                let ev = Ev::Joined { sid, id: &m.pid, name: &m.name };
                self.others(sid, &ev);
                // (what the newcomer wears: everyone told — themselves too, so their game knows what the account has on)
                if !m.feats.title.is_empty() || !m.feats.gear.is_empty() {
                    self.all(&Ev::Look { sid, title: &m.feats.title, gear: &m.feats.gear });
                }
                let _ = reply.send(Ok(sid));
                self.refresh_guards(None);
                // (who hosts: the newcomer told whoever it is, everyone told if it's changed — the owner came back)
                let was = self.host_told;
                self.tell_host();
                if self.host_told == was {
                    self.to(sid, &Ev::Host { sid: was });
                }
            }
            Cmd::Leave { sid } => self.leave(sid),
            Cmd::Pose { sid, t, ents, at } => {
                self.stats.queue.add(at.elapsed());
                self.pose(sid, t, ents)
            }
            Cmd::Udp { sid, on } => {
                if let Some(m) = self.members.get_mut(&sid) {
                    m.udp = on;
                    m.again.clear();
                }
            }
            Cmd::Msg { sid, env, at } => {
                self.stats.queue.add(at.elapsed());
                if !self.spend_budget(sid) {
                    self.to(sid, &Ev::Err { req: env.req, msg: "slow down" });
                    return;
                }
                match self.on_msg(sid, env.msg) {
                    Ok(()) => {
                        if let Some(req) = env.req {
                            self.to(sid, &Ev::Ok { req });
                        }
                    }
                    Err(msg) => self.to(sid, &Ev::Err { req: env.req, msg: &msg }),
                }
            }
            Cmd::Notice { text } => self.all(&Ev::Notice { text: &text }),
            Cmd::Hold => self.events.hold = true,
            Cmd::EventIn { ticks, drop: false, kind, course } => {
                self.events.due_in(self.tick, ticks);
                self.events.due_kind(kind, course);
            }
            Cmd::EventIn { ticks, drop: true, .. } => self.events.drop_in(self.tick, ticks),
            Cmd::Close { why } => {
                let sids: Vec<u32> = self.members.keys().copied().collect();
                for sid in sids {
                    if let Some(m) = self.members.get(&sid) {
                        let _ = m.tx.try_send(Out::Close(why.clone()));
                    }
                    self.leave(sid);
                }
            }
            Cmd::Dump { reply } => {
                let _ = reply.send(serde_json::to_value(self.state_view()).unwrap_or_default());
            }
        }
    }

    fn leave(&mut self, sid: u32) {
        // (driving another's car: where it stands — their game told it no more; the owner's sets it down there)
        let gone_at = match self.ent(sid, 0) {
            Some(e) if self.drives.contains_key(&sid) && (e.kind == 1 || e.kind == 2) => {
                format!("{{\"x\":{},\"y\":{},\"z\":{},\"q\":[{},{},{},{}]}}", e.p[0], e.p[1], e.p[2], e.q[0], e.q[1], e.q[2], e.q[3])
            }
            _ => String::new(),
        };
        // (flying when they went: the controls to one of those aboard — before their seats are emptied)
        if self.ent(sid, 0).is_some_and(|e| e.kind == proto::KIND_PLANE) {
            self.hand_over(sid, 0);
        }
        if let Some(m) = self.members.remove(&sid) {
            if m.fight.hp < weapons::specs().health || m.fight.down_until.is_some() {
                self.lost.insert(m.pid, (m.fight, Instant::now()));
            }
            self.online.store(self.members.len() as u32, Ordering::Relaxed);
            // (its session id may be given again: nobody remembers this one's poses)
            for m in self.members.values_mut() {
                m.seen.remove(&sid);
                m.again.remove(&sid);
            }
            self.all(&Ev::Left { sid });
            // (the ropes hooked to their car: off it — the hook back in the hand of whoever hooked it; a lift under it let down)
            self.unhook(sid);
            self.unlift(sid);
            // (driving another's car: left standing where it is, its owner's again — told with where; their own car,
            //  driven by another: theirs to keep driving till they get out — then it's gone with its owner)
            self.drive_left(sid, gone_at);
            // (their passengers: out of a car that's gone)
            self.unseat(sid);
            // (the hired pilot's plane they kept: another keeps it — one aboard first, else whoever is left)
            if let Some((keeper, at)) = self.taxi
                && keeper == sid
            {
                let aboard = self.members.iter().filter(|(_, m)| m.seat.is_some_and(|(to, _)| to == proto::TAXI)).map(|(o, _)| *o).min();
                match aboard.or_else(|| self.members.keys().copied().min()) {
                    Some(next) => {
                        self.taxi = Some((next, at));
                        self.all(&taxi_ev(next, &at));
                    }
                    None => self.taxi = None,
                }
            }
            // (the garage they were in: free)
            self.leave_garage(sid, None);
            // (out of an event they were in: its entrants told)
            if self.events.left_room(sid, self.tick) {
                self.all(&self.event_ev());
            }
            // (the votes about them, and theirs about others)
            self.votes.remove(&sid);
            for v in self.votes.values_mut() {
                v.remove(&sid);
            }
            self.refresh_guards(None);
            self.tell_host();
        }
    }

    /// Player `sid` out of the garage they're in (`shop`: only if it's that one) — everyone told (`shop` 0: in none).
    fn leave_garage(&mut self, sid: u32, shop: Option<u32>) {
        if self.garages.get(&sid).is_some_and(|&g| shop.is_none_or(|s| s == g)) {
            self.garages.remove(&sid);
            self.all(&Ev::Garage { shop: 0, sid });
        }
    }

    /// A PUBLIC session: found by matchmaking — strangers together (a vote puts a player out).
    fn public(&self) -> bool {
        self.info.visibility == "public"
    }

    /// May `sid` say something now? (chat, quick phrases: one every 2 s, three at once)
    fn may_say(&mut self, sid: u32) -> R {
        let m = self.members.get_mut(&sid).ok_or("who?")?;
        let now = Instant::now();
        m.say = (m.say + now.duration_since(m.say_at).as_secs_f32() * 0.5).min(3.0);
        m.say_at = now;
        if m.say < 1.0 {
            return Err("slow down".into());
        }
        m.say -= 1.0;
        Ok(())
    }

    /// `sid` wants `target` OUT: the host's word in a session of their own; a vote in a public one — more than half of
    /// the others, two at least (so one player alone with another can put nobody out).
    fn kick_vote(&mut self, sid: u32, target: u32) -> R {
        if target == sid {
            return Err("that's you".into());
        }
        if !self.members.contains_key(&target) {
            return Err("they've left".into());
        }
        if !self.public() {
            if sid != self.host() {
                return Err("only the host can kick".into());
            }
            self.kick(target, "kicked by the host");
            return Ok(());
        }
        let now = Instant::now();
        let need = ((self.members.len() as u32 - 1) / 2 + 1).max(2);
        let v = self.votes.entry(target).or_default();
        v.retain(|_, at| now.duration_since(*at) < VOTE_FOR);
        v.insert(sid, now);
        let votes = v.len() as u32;
        if votes >= need {
            self.kick(target, "voted out");
        } else {
            self.all(&Ev::Vote { sid: target, by: sid, votes, need });
        }
        Ok(())
    }

    /// Player `target` put out: let go ("kicked from the session" — their game doesn't try again), never let back into
    /// this session (kept: a `kick` row — matchmaking sends them elsewhere), everyone told.
    fn kick(&mut self, target: u32, how: &str) {
        let Some(m) = self.members.get(&target) else { return };
        let (pid, name) = (m.pid.clone(), m.name.clone());
        let _ = m.tx.try_send(Out::Close("kicked from the session".into()));
        self.put("kick", &pid, &now_ms());
        self.banned.insert(pid);
        self.leave(target);
        self.all(&Ev::Notice { text: &format!("{name} was {how}") });
    }

    /// THE HOST: the world's owner while they're in it, else whoever has been in longest (0: nobody in).
    pub fn host(&self) -> u32 {
        if let Some((s, _)) = self.members.iter().find(|(_, m)| m.pid == self.info.owner) {
            return *s;
        }
        self.members.iter().min_by_key(|(_, m)| m.since).map(|(s, _)| *s).unwrap_or(0)
    }
    /// Everyone told when the host has changed.
    fn tell_host(&mut self) {
        let h = self.host();
        if h != self.host_told {
            self.host_told = h;
            if h != 0 {
                self.all(&Ev::Host { sid: h });
            }
        }
    }

    fn apply_kicks(&mut self) {
        loop {
            let k: Vec<u32> = self.kicks.borrow_mut().drain(..).collect();
            if k.is_empty() {
                return;
            }
            for sid in k {
                if let Some(m) = self.members.get(&sid) {
                    let _ = m.tx.try_send(Out::Close("too far behind".into()));
                }
                self.leave(sid);
            }
        }
    }

    fn spend_budget(&mut self, sid: u32) -> bool {
        let Some(m) = self.members.get_mut(&sid) else { return false };
        let now = Instant::now();
        m.budget = (m.budget + now.duration_since(m.budget_at).as_secs_f32() * MSG_RATE).min(MSG_BURST);
        m.budget_at = now;
        if m.budget < 1.0 {
            return false;
        }
        m.budget -= 1.0;
        true
    }

    /// The ropes hooked to `sid`'s car let go of it (they left, they changed cars): told to everyone, the hook back in
    /// its owner's hand.
    fn unhook(&mut self, sid: u32) {
        let mut evs = vec![];
        for (o, m) in self.members.iter_mut() {
            if let Some(r) = m.rope.as_mut()
                && r.state == proto::RopeState::Hooked
                && r.to == sid
            {
                r.state = proto::RopeState::Hand;
                r.to = 0;
                r.reel = false;
                evs.push(rope_ev(*o, r));
            }
        }
        for e in &evs {
            self.all(e);
        }
    }

    /// The wreckers' lifts under `sid`'s car let it go (they left, they changed cars): each let down empty, told to all.
    fn unlift(&mut self, sid: u32) {
        let mut evs = vec![];
        for (o, m) in self.members.iter_mut() {
            if let Some(l) = m.lift.as_mut()
                && l.to == sid
            {
                l.to = 0;
                l.state = l.state.min(1);
                evs.push((*o, l.clone()));
            }
        }
        for (o, l) in &evs {
            self.all(&lift_ev(*o, l));
        }
    }

    /// THE CONTROLS HANDED ON (docs/PLAN_fuel_chute.md §6.2 — the user: "while flying the one who drives leaves, the
    /// other gets control: randomly if 4 are there, if 2 the next one gets it"): those sat in `sid`'s plane — `to` if
    /// it is one of them, else one at random — the new pilot, told to all; the rest moved into the new pilot's plane at
    /// the seats they had (they're distinct; the new pilot's own seat freed). Nobody aboard: nothing.
    fn hand_over(&mut self, sid: u32, to: u32) {
        let mut aboard: Vec<(u32, u8)> = self.members.iter().filter_map(|(o, m)| m.seat.filter(|(t, _)| *t == sid).map(|(_, s)| (*o, s))).collect();
        if aboard.is_empty() {
            return;
        }
        aboard.sort_unstable();
        let pick = if aboard.iter().any(|(o, _)| *o == to) { to } else { aboard[rand::random::<u32>() as usize % aboard.len()].0 };
        self.all(&Ev::Pilot { sid, to: pick });
        for (o, s) in aboard {
            let (seat, there) = if o == pick { (None, 0) } else { (Some((pick, s)), pick) };
            if let Some(m) = self.members.get_mut(&o) {
                m.seat = seat;
            }
            self.all(&Ev::Seat { sid: o, to: there, seat: if there == 0 { 0 } else { s } });
        }
    }

    /// The passengers in `sid`'s car out of it (they left, they changed cars): told to everyone.
    fn unseat(&mut self, sid: u32) {
        let mut out = vec![];
        for (o, m) in self.members.iter_mut() {
            if m.seat.is_some_and(|(to, _)| to == sid) {
                m.seat = None;
                out.push(*o);
            }
        }
        for o in out {
            self.all(&Ev::Seat { sid: o, to: 0, seat: 0 });
        }
    }

    /// The passengers in `from`'s car now in `to`'s, at the seats they had (the car changed hands — proto `Drive`).
    fn move_seats(&mut self, from: u32, to: u32) {
        let mut moved = vec![];
        for (o, m) in self.members.iter_mut() {
            if let Some((t, s)) = m.seat
                && t == from
            {
                if *o == to {
                    m.seat = None;
                    moved.push((*o, 0, 0));
                } else {
                    m.seat = Some((to, s));
                    moved.push((*o, to, s));
                }
            }
        }
        for (o, t, s) in moved {
            self.all(&Ev::Seat { sid: o, to: t, seat: s });
        }
    }

    /// `sid` gone: the car they drove that wasn't theirs back with its owner, where it stood (their pose) — and the cars of
    /// theirs that others drive, ownerless till they come back.
    fn drive_left(&mut self, sid: u32, at: String) {
        if let Some(b) = self.drives.remove(&sid) {
            self.all(&Ev::Drive { sid, to: b.owner, state: proto::DRIVE_BACK, car: &b.car, paint: &b.paint, data: &at });
        }
        let theirs: Vec<u32> = self.drives.iter().filter(|(_, b)| b.owner == sid).map(|(d, _)| *d).collect();
        for d in theirs {
            if let Some(b) = self.drives.get_mut(&d) {
                b.owner = 0;
            }
            let b = &self.drives[&d];
            self.all(&Ev::Drive { sid: d, to: 0, state: proto::DRIVE_IS, car: &b.car, paint: &b.paint, data: "" });
        }
    }

    /// DRIVING ANOTHER PLAYER'S CAR (proto `Drive` — docs/BUGS_1215.md §3).
    fn drive(&mut self, sid: u32, to: u32, state: u8, car: String, paint: String, data: String) -> R {
        if data.len() > DRIVE_DATA {
            return Err("too much".into());
        }
        if !(car.is_empty() || (car.len() <= 24 && car.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-'))) {
            return Err("no such car".into());
        }
        if !(paint.is_empty() || (paint.len() == 7 && paint.starts_with('#') && paint.bytes().skip(1).all(|b| b.is_ascii_hexdigit()))) {
            return Err("bad paint".into());
        }
        let kind0 = |w: &World, s: u32| w.ent(s, 0).map(|e| e.kind);
        let in_car = |k: Option<u8>| k == Some(1) || k == Some(2);
        match state {
            proto::DRIVE_TAKE => {
                if to == sid || !self.members.contains_key(&to) {
                    return Err("no such car".into());
                }
                if self.drives.contains_key(&sid) {
                    return Err("you're driving already".into());
                }
                if !matches!(kind0(self, sid), Some(0) | Some(4)) {
                    return Err("get out first".into());
                }
                let name = self.members[&to].name.clone();
                if self.drives.values().any(|b| b.owner == to) {
                    return Err(format!("someone is driving {name}'s car"));
                }
                if in_car(kind0(self, to)) && !self.drives.contains_key(&to) {
                    return Err(format!("{name} is driving it"));
                }
                if self.members[&to].car.starts_with("wrecker_") || self.garages.contains_key(&to) {
                    return Err(format!("{name}'s car can't be taken now"));
                }
                let Some(p) = self.ent(to, 1).map(|e| e.p) else { return Err(format!("{name}'s car isn't here")) };
                self.near(sid, p[0], p[2], DRIVE_REACH)?;
                let m = &self.members[&to];
                let b = Borrow { owner: to, owner_pid: m.pid.clone(), car: m.car.clone(), paint: m.paint.clone() };
                self.drives.insert(sid, b.clone());
                self.all(&Ev::Drive { sid, to, state, car: &b.car, paint: &b.paint, data: "" });
                // (whoever sat waiting in it: in the car we drive now — unless its owner flies: their seats are the plane's)
                if kind0(self, to) != Some(proto::KIND_PLANE) {
                    self.move_seats(to, sid);
                }
                Ok(())
            }
            proto::DRIVE_KEYS | proto::DRIVE_REFUSE => {
                if !self.drives.get(&to).is_some_and(|b| b.owner == sid) {
                    return Err("not lent".into());
                }
                if state == proto::DRIVE_REFUSE {
                    let b = self.drives.remove(&to).ok_or("not lent")?;
                    self.all(&Ev::Drive { sid, to, state, car: &b.car, paint: &b.paint, data: &data });
                    if kind0(self, sid) != Some(proto::KIND_PLANE) {
                        self.move_seats(to, sid);
                    }
                    return Ok(());
                }
                let b = self.drives.get_mut(&to).ok_or("not lent")?;
                if !car.is_empty() {
                    b.car = car;
                    b.paint = paint;
                }
                let b = b.clone();
                self.all(&Ev::Drive { sid, to, state, car: &b.car, paint: &b.paint, data: &data });
                Ok(())
            }
            proto::DRIVE_BACK => {
                let Some(b) = self.drives.remove(&sid) else { return Err("not driving another's car".into()) };
                let owner = b.owner;
                self.all(&Ev::Drive { sid, to: owner, state, car: &b.car, paint: &b.paint, data: &data });
                // (whoever sat in it: in it still, its owner's again — unless its owner is in another vehicle now)
                let k = kind0(self, owner);
                if owner != 0 && self.members.contains_key(&owner) && !in_car(k) && k != Some(proto::KIND_PLANE) && !self.drives.contains_key(&owner) {
                    self.move_seats(sid, owner);
                } else {
                    self.unseat(sid);
                }
                Ok(())
            }
            proto::DRIVE_ASK => {
                if !self.members.get(&sid).is_some_and(|m| m.seat.is_some_and(|(t, _)| t == to)) || !in_car(kind0(self, to)) {
                    return Err("not in their car".into());
                }
                self.to(to, &Ev::Drive { sid, to, state, car: "", paint: "", data: "" });
                Ok(())
            }
            proto::DRIVE_NO => {
                if !self.members.get(&to).is_some_and(|m| m.seat.is_some_and(|(t, _)| t == sid)) {
                    return Err("not in your car".into());
                }
                self.to(to, &Ev::Drive { sid, to, state, car: "", paint: "", data: &data });
                Ok(())
            }
            proto::DRIVE_SWAP => {
                let Some((_, seat)) = self.members.get(&to).and_then(|m| m.seat.filter(|(t, _)| *t == sid)) else { return Err("not in your car".into()) };
                if !in_car(kind0(self, sid)) {
                    return Err("not driving".into());
                }
                // (whose car it is: the one we drive for its owner, else our own — never the wrecker, a garage's)
                let was = self.drives.remove(&sid);
                if was.is_none() && self.members[&sid].car.starts_with("wrecker_") {
                    return Err("the wrecker stays with its driver".into());
                }
                let (owner, owner_pid, car, paint) = match &was {
                    Some(b) if car.is_empty() => (b.owner, b.owner_pid.clone(), b.car.clone(), b.paint.clone()),
                    Some(b) => (b.owner, b.owner_pid.clone(), car, paint),
                    None => {
                        let m = &self.members[&sid];
                        (sid, m.pid.clone(), if car.is_empty() { m.car.clone() } else { car }, paint)
                    }
                };
                if owner != to {
                    self.drives.insert(to, Borrow { owner, owner_pid, car: car.clone(), paint: paint.clone() });
                }
                self.all(&Ev::Drive { sid, to, state, car: &car, paint: &paint, data: &data });
                // (the seats: the asker's ours, everyone else in it in the asker's car at the seat they had)
                let mut moved = vec![(to, 0u32, 0u8), (sid, to, seat)];
                for (o, m) in self.members.iter_mut() {
                    if *o == to {
                        m.seat = None;
                    } else if *o == sid {
                        m.seat = Some((to, seat));
                    } else if let Some((t, s)) = m.seat
                        && t == sid
                    {
                        m.seat = Some((to, s));
                        moved.push((*o, to, s));
                    }
                }
                for (o, t, s) in moved {
                    self.all(&Ev::Seat { sid: o, to: t, seat: if t == 0 { 0 } else { s } });
                }
                Ok(())
            }
            _ => Err("drive what?".into()),
        }
    }

    /// INTO ANOTHER'S CAR at a seat, or out (`to` 0) — a seat holds one; the car's own player can't sit in it.
    fn seat(&mut self, sid: u32, to: u32, seat: u8) -> R {
        if to == 0 {
            let m = self.members.get_mut(&sid).ok_or("who?")?;
            if m.seat.take().is_some() {
                self.all(&Ev::Seat { sid, to: 0, seat: 0 });
            }
            return Ok(());
        }
        if to == proto::TAXI {
            return self.taxi_seat(sid, seat);
        }
        if to == sid || !self.members.contains_key(&to) {
            return Err("no such car".into());
        }
        if !(1..=proto::SEATS).contains(&seat) {
            return Err("no such seat".into());
        }
        if self.members.iter().any(|(o, m)| *o != sid && m.seat == Some((to, seat))) {
            return Err("that seat is taken".into());
        }
        // (by the car: driven — their player entity is it —, or parked — their second; within reach of the door)
        // (no place of ours yet — back in after a reconnect, sat as we were: the seat taken again before our first pose)
        // (their PLANE too, when they fly it — kind 7: its seats 1–3 the passengers'; 2026-12-02 — it was measured from the
        //  car they'd left parked, "too far away")
        let car = self.ent(to, 0).filter(|e| e.kind == 1 || e.kind == 2 || e.kind == proto::KIND_PLANE).or_else(|| self.ent(to, 1)).map(|e| e.p);
        if let Some(c) = car
            && self.ent(sid, 0).is_some()
        {
            self.near(sid, c[0], c[2], SEAT_REACH)?;
        }
        self.members.get_mut(&sid).ok_or("who?")?.seat = Some((to, seat));
        self.all(&Ev::Seat { sid, to, seat });
        Ok(())
    }

    /// A seat in THE HIRED PILOT'S PLANE (docs/PLAN_pilot.md): three of them — he has the fourth —, taken while he
    /// waits for his passengers (`Taxi` state 1), from beside the plane; again after a reconnect, wherever it is.
    fn taxi_seat(&mut self, sid: u32, seat: u8) -> R {
        let Some((_, t)) = self.taxi else { return Err("no pilot is hired".into()) };
        if !(1..=proto::SEATS).contains(&seat) {
            return Err("no such seat".into());
        }
        if self.members.iter().any(|(o, m)| *o != sid && m.seat == Some((proto::TAXI, seat))) {
            return Err("that seat is taken".into());
        }
        if self.ent(sid, 0).is_some() {
            if t.state != 1 {
                return Err("he isn't boarding".into());
            }
            self.near(sid, t.x, t.z, SEAT_REACH)?;
        }
        self.members.get_mut(&sid).ok_or("who?")?.seat = Some((proto::TAXI, seat));
        self.all(&Ev::Seat { sid, to: proto::TAXI, seat });
        Ok(())
    }

    /// THE ROOM'S EVENT as it stands (`off` when none runs).
    fn event_ev(&self) -> Ev<'static> {
        let (left, head) = self.events.left(self.tick);
        match &self.events.now {
            Some(r) => Ev::Event { id: r.id, kind: r.kind, phase: r.phase, course: r.course as u32, left, head, entrants: r.entrants.iter().filter(|e| e.state != events::OUT && e.gone.is_none()).map(|e| e.sid).collect(), hider: r.hider, why: events::Why::None },
            None => Ev::Event { id: 0, kind: events::Kind::Race, phase: events::Phase::Off, course: 0, left: 0, head: 0, entrants: vec![], hider: 0, why: self.events.why },
        }
    }

    /// (each tick) the room's event moved on, and what came of it told (events.rs `step`).
    fn events_step(&mut self) {
        if self.events.idle() {
            return;
        }
        let players: Vec<events::Player> = self.members.iter().filter_map(|(sid, m)| m.ents.iter().find(|e| e.slot == 0).map(|e| events::Player { sid: *sid, kind: e.kind, p: e.p })).collect();
        let ground = self.ground.clone();
        let tells = self.events.step(self.tick, &players, self.members.len(), &|x, z| ground.height(x, z));
        for t in tells {
            match t {
                Tell::State => self.all(&self.event_ev()),
                Tell::Standing => {
                    if let Some(r) = &self.events.now {
                        // (one gone a moment — a reconnect: shown as left till they're back)
                        let rows = r.entrants.iter().map(|e| StandRow { sid: e.sid, score: e.score, state: if e.gone.is_some() && e.state == events::IN { events::OUT } else { e.state } }).collect();
                        self.all(&Ev::Standing { id: r.id, left: self.events.left(self.tick).0, rows });
                    }
                }
                Tell::Result(kind, rows) => {
                    let id = self.events.now.as_ref().map_or(0, |r| r.id);
                    self.all(&Ev::Result { id, kind, rows: rows.iter().map(|r| ResultRow { sid: r.sid, name: &r.name, place: r.place, score: r.score, pay: r.pay }).collect() });
                    // WHAT IT HAS EARNED THEM (docs/events/REWARDS.md): everyone who stayed to its end has played one —
                    // the winner won one; kept with their account, and what that unlocks told to them
                    for r in rows.iter().filter(|r| r.pay > 0) {
                        let Some(m) = self.members.get_mut(&r.sid).filter(|m| m.pid == r.pid) else { continue };
                        let new = m.feats.played_one(kind, r.place);
                        let (played, wins) = (m.feats.played, m.feats.wins);
                        self.db.put_feats(&r.pid, &self.members[&r.sid].feats);
                        if !new.is_empty() {
                            self.to(r.sid, &Ev::Earned { items: &new, played, wins });
                        }
                    }
                }
            }
        }
    }

    fn crew_ev(&self) -> Ev<'static> {
        let c = &self.crew;
        Ev::Survey { side: c.side, runs: c.runs(), found: c.found.iter().copied().collect(), regions: c.regions.iter().copied().collect() }
    }

    /// LAND EXPLORED by `sid`: the cells near where they are that the room hadn't — kept, told to the others.
    fn seen(&mut self, sid: u32, cells: Vec<u32>) -> R {
        if cells.len() > 256 {
            return Err("too many cells".into());
        }
        let Some(p) = self.ent(sid, 0).map(|e| e.p) else { return Ok(()) };
        let half = self.ground.play_half();
        let news: Vec<u32> = cells
            .into_iter()
            .filter(|&q| {
                if q >= self.crew.cells() {
                    return false;
                }
                let (x, z) = self.crew.middle(q, half);
                (x - p[0]).hypot(z - p[2]) <= proto::SURVEY_REACH && self.crew.see(q)
            })
            .collect();
        if !news.is_empty() {
            self.put("crew", "seen2", &self.crew.runs());
            self.others(sid, &Ev::Seen { sid, cells: &news });
        }
        Ok(())
    }

    fn sky_ev(&self) -> Ev<'static> {
        let s = &self.sky;
        Ev::Sky { hour: s.hour, weather: s.weather, spell: s.spell, left: s.left, cloud: s.cloud, rain: s.rain, wet: s.wet }
    }

    fn state_view(&self) -> StateView<'_> {
        StateView {
            players: self.members.iter().map(|(s, m)| PlayerView { sid: *s, id: &m.pid, name: &m.name }).collect(),
            claims: self.claims.values().collect(),
            guards: self.guards.iter().map(|(k, v)| (k.as_str(), *v)).collect(),
            cells: self.cells.iter().map(|(k, c)| (k.as_str(), cells_vec(c))).collect(),
            paint: self.paint.iter().map(|(k, v)| (k.as_str(), v)).collect(),
            pieces: self.pieces.values().collect(),
            drops: self.drops.values().collect(),
            stumps: self.stumps.values().map(|s| StumpView { tree: s.tree, x: s.x, z: s.z }).collect(),
            nodes: self.nodes.values().map(|n| NodeView { key: &n.key, left: n.left }).collect(),
            ponds: self.ponds.values().collect(),
        }
    }

    // ---- sending

    fn send(&self, sid: u32, out: Out) {
        let Some(m) = self.members.get(&sid) else { return };
        match m.tx.try_send(out) {
            Ok(()) => {}
            // (a pose frame dropped is nothing: the next is 50 ms away — an event dropped would leave the client wrong)
            Err(mpsc::error::TrySendError::Full(Out::Bin(_))) => {}
            Err(_) => self.kicks.borrow_mut().push(sid),
        }
    }

    fn enc(ev: &Ev) -> Bytes {
        Bytes::from(wire::encode_ev(ev))
    }

    fn to(&self, sid: u32, ev: &Ev) {
        self.send(sid, Out::Event(Self::enc(ev)));
    }

    fn all(&self, ev: &Ev) {
        let t = Self::enc(ev);
        for sid in self.members.keys() {
            self.send(*sid, Out::Event(t.clone()));
        }
    }

    fn others(&self, not: u32, ev: &Ev) {
        let t = Self::enc(ev);
        for sid in self.members.keys().filter(|s| **s != not) {
            self.send(*sid, Out::Event(t.clone()));
        }
    }

    /// A tick and its poses (the tests' — the room runs `game_tick` every FLUSHES flushes of `flush_poses`).
    #[cfg(test)]
    fn send_poses(&mut self) {
        self.game_tick();
        self.flush_poses();
    }

    /// The game's clock on by a tick (20 a second): who gets up, the events, the sky.
    fn game_tick(&mut self) {
        self.tick = self.tick.wrapping_add(1);
        self.get_up();
        self.events_step();
        // (the sky on by a tick — told when a spell begins, and every SKY_EVERY ticks so no game's clock wanders)
        if self.sky.tick(0.05) || self.tick.is_multiple_of(sky::SKY_EVERY) {
            self.all(&self.sky_ev());
        }
        self.far_due = self.tick.is_multiple_of(FAR_EVERY);
    }

    /// FLUSHES times a tick, each player their own frame: every OTHER player whose pose changed since this one last heard
    /// of it — at once within NEAR m, every FAR_EVERY ticks beyond (a far car is a few pixels; it still arrives where it
    /// stopped: what was last sent is remembered per player, `seen`). Nobody moved: no frame at all.
    fn flush_poses(&mut self) {
        let far_tick = std::mem::take(&mut self.far_due);
        let mut b: Vec<u8> = Vec::with_capacity(512);
        let sids: Vec<u32> = self.members.keys().copied().collect();
        for r in &sids {
            let me = self.ent(*r, 0).map(|e| e.p);
            b.clear();
            b.push(proto::TAG_POSES);
            b.extend_from_slice(&self.tick.to_le_bytes());
            b.push(0);
            let mut n = 0u8;
            let mut sent: Vec<(u32, u32)> = vec![];
            let mut again: Vec<u32> = vec![];
            {
                let rm = &self.members[r];
                for (sid, m) in &self.members {
                    if sid == r || m.ver == 0 || n == 255 {
                        continue;
                    }
                    if rm.seen.get(sid) == Some(&m.ver) {
                        // (over UDP: the same pose once more, a while after — in case the last went missing)
                        let due = rm.udp && rm.again.get(sid).is_some_and(|(at, left)| *left > 0 && self.tick.wrapping_sub(*at) >= AGAIN_TICKS);
                        if !due {
                            continue;
                        }
                        again.push(*sid);
                    }
                    let near = match (me, m.ents.iter().find(|e| e.slot == 0)) {
                        (Some(a), Some(e)) => (a[0] - e.p[0]).hypot(a[2] - e.p[2]) < NEAR,
                        _ => true,
                    };
                    if !near && !far_tick && rm.seen.contains_key(sid) {
                        continue;
                    }
                    b.extend_from_slice(&(*sid as u16).to_le_bytes());
                    b.extend_from_slice(&m.t.to_le_bytes());
                    b.push(m.ents.len() as u8);
                    for e in &m.ents {
                        b.extend_from_slice(&e.raw);
                    }
                    n += 1;
                    sent.push((*sid, m.ver));
                }
            }
            if n == 0 {
                continue;
            }
            b[5] = n;
            self.send(*r, Out::Bin(Bytes::copy_from_slice(&b)));
            if let Some(rm) = self.members.get_mut(r) {
                if rm.udp {
                    for (sid, _) in &sent {
                        let a = rm.again.entry(*sid).or_insert((0, 0));
                        *a = (self.tick, if again.contains(sid) { a.1.saturating_sub(1) } else { AGAIN });
                    }
                }
                rm.seen.extend(sent);
            }
        }
    }

    // ---- storing

    fn put<T: Serialize>(&self, kind: &'static str, id: &str, v: &T) {
        self.db.put(&self.info.id, kind, id, serde_json::to_string(v).expect("thing"));
    }

    fn del(&self, kind: &'static str, id: &str) {
        self.db.del(&self.info.id, kind, id);
    }

    // ---- where things are

    fn pid(&self, sid: u32) -> &str {
        self.members.get(&sid).map(|m| m.pid.as_str()).unwrap_or("")
    }

    fn ent(&self, sid: u32, slot: u8) -> Option<&Entity> {
        self.members.get(&sid)?.ents.iter().find(|e| e.slot == slot)
    }

    fn near(&self, sid: u32, x: f32, z: f32, reach: f32) -> R {
        let Some(e) = self.ent(sid, 0) else { return Err("where are you? (no position yet)".into()) };
        if (e.p[0] - x).hypot(e.p[2] - z) <= reach { Ok(()) } else { Err("too far away".into()) }
    }

    fn trailer_near(&self, sid: u32, x: f32, z: f32, reach: f32) -> R {
        let Some(e) = self.ent(sid, 2).filter(|e| e.kind == proto::KIND_TRAILER) else { return Err("no trailer".into()) };
        if (e.p[0] - x).hypot(e.p[2] - z) <= reach { Ok(()) } else { Err("the trailer is too far away".into()) }
    }

    fn store_near(&self, sid: u32, s: Store, x: f32, z: f32, extra: f32) -> R {
        match s {
            Store::Carry => self.near(sid, x, z, HAND + extra),
            Store::Trailer => self.trailer_near(sid, x, z, TRAILER_REACH + extra),
        }
    }

    /// The claim (x, z) lies in.
    fn claim_at(&self, x: f32, z: f32) -> Option<&Claim> {
        self.claims.values().find(|c| (c.x - x).hypot(c.z - z) <= c.r)
    }

    /// The claim of `sid`'s at (x, z) — else why not.
    fn own_claim_at(&self, sid: u32, x: f32, z: f32) -> Result<Claim, String> {
        match self.claim_at(x, z) {
            Some(c) if c.owner == self.pid(sid) => Ok(c.clone()),
            Some(c) => Err(format!("that's {}'s land", c.owner_name)),
            None => Err("that's not in your land — claim it first".into()),
        }
    }

    fn owner_online(&self, pid: &str) -> Option<u32> {
        self.members.iter().find(|(_, m)| m.pid == pid).map(|(s, _)| *s)
    }

    fn guarded(&self, c: &Claim) -> bool {
        match self.owner_online(&c.owner) {
            Some(sid) => self.ent(sid, 0).is_some_and(|e| (e.p[0] - c.x).hypot(e.p[2] - c.z) <= c.r + 2.0),
            None => self.info.rules.offline_guard,
        }
    }

    /// `sid` may take from claim `cid` (theirs, or unguarded).
    fn may_take(&self, sid: u32, cid: &str) -> R {
        let Some(c) = self.claims.get(cid) else { return Ok(()) };
        if c.owner == self.pid(sid) || !self.guarded(c) {
            Ok(())
        } else {
            Err(format!("{} is home — their land is guarded", c.owner_name))
        }
    }

    /// Tells everyone a raid happened if `sid` took `bag` from someone else's claim.
    fn raid(&self, sid: u32, cid: Option<&str>, bag: Bag) {
        let Some(c) = cid.and_then(|id| self.claims.get(id)) else { return };
        if c.owner == self.pid(sid) || bag.is_empty() {
            return;
        }
        let by_name = self.members.get(&sid).map(|m| m.name.as_str()).unwrap_or("");
        self.all(&Ev::Raid { claim: &c.id, owner: &c.owner, by: sid, by_name, bag });
    }

    /// Re-works the guards (all, or `owner`'s claims) and tells the changes.
    fn refresh_guards(&mut self, owner: Option<&str>) {
        let changed: Vec<(String, bool)> = self
            .claims
            .values()
            .filter(|c| owner.is_none_or(|o| c.owner == o))
            .filter_map(|c| {
                let g = self.guarded(c);
                (self.guards.get(&c.id) != Some(&g)).then(|| (c.id.clone(), g))
            })
            .collect();
        for (id, g) in changed {
            self.all(&Ev::Guard { claim: &id, on: g });
            self.guards.insert(id, g);
        }
    }

    /// THE DAILY CRATE OPENED (docs/CRATE.md) by `sid` on their `day`, the server's being `today`: refused on another
    /// day, if anyone in this room has had it today, if they've had one today in any room, or if their last pose is
    /// far from it; else theirs — everyone told (the game pays itself: its coins are its own).
    fn take_crate(&mut self, sid: u32, day: u32, today: u32) -> R {
        if day != today {
            return Err("a new day — the crate's there again".into());
        }
        if let Some((d, _, name)) = &self.crate_took
            && *d == today
        {
            return Err(format!("{name} has already opened today's crate"));
        }
        let m = self.members.get(&sid).ok_or("not in the room")?;
        let spec = crate_spec();
        let near = m.last.is_some_and(|(_, p)| (p[0] - spec.x).hypot(p[2] - spec.z) <= spec.pose_reach);
        if !near {
            return Err("too far from the crate".into());
        }
        let (pid, name) = (m.pid.clone(), m.name.clone());
        {
            let mut book = self.crates.lock().unwrap();
            if book.get(&pid) == Some(&today) {
                return Err("you've had today's crate".into());
            }
            book.retain(|_, d| *d >= today);
            book.insert(pid, today);
        }
        self.all(&Ev::Crate { sid, day: today, name: &name });
        self.crate_took = Some((today, sid, name));
        Ok(())
    }

    fn pose(&mut self, sid: u32, t: u16, ents: Vec<Entity>) {
        let Some(m) = self.members.get_mut(&sid) else { return };
        // (OLDER than the one we have — over UDP frames can pass each other: never put a player back where they were.
        //  Their clock is ms mod 65 536; more than 2 s back is a game that started its clock again, taken)
        let back = t.wrapping_sub(m.t) as i16;
        if m.ver > 0 && back < 0 && back > -2000 {
            return;
        }
        let now = Instant::now();
        if let Some(e) = ents.iter().find(|e| e.slot == 0) {
            if let Some((t, p)) = m.last {
                let dt = now.duration_since(t).as_secs_f32().max(0.05);
                let d = (e.p[0] - p[0]).hypot(e.p[2] - p[2]);
                if e.flags & proto::FLAG_TELEPORT == 0 && d > (if e.kind == proto::KIND_PLANE { MAX_SPEED_PLANE } else { MAX_SPEED }) * dt + 5.0 {
                    return; // (a jump the car can't make: ignored — the next real pose goes through)
                }
            }
            m.last = Some((now, e.p));
        }
        m.ents = ents;
        m.t = t;
        m.ver = m.ver.wrapping_add(1);
        let pid = m.pid.clone();
        if self.claims.values().any(|c| c.owner == pid) {
            self.refresh_guards(Some(&pid));
        }
    }

    // ---- the world's clock: trees regrow, rocks refill

    fn regrow(&mut self, now: u64) {
        let back: Vec<u32> = self.stumps.values().filter(|s| s.regrow_at.is_some_and(|t| t <= now)).map(|s| s.tree).collect();
        for tree in back {
            let s = &self.stumps[&tree];
            if self.claim_at(s.x, s.z).is_some() {
                // (claimed since it fell: it stays a stump)
                let mut s = s.clone();
                s.regrow_at = None;
                self.put("stump", &tree.to_string(), &s);
                self.stumps.insert(tree, s);
                continue;
            }
            self.stumps.remove(&tree);
            self.del("stump", &tree.to_string());
            self.all(&Ev::TreeBack { tree });
        }
        let refill: Vec<String> = self.nodes.values().filter(|n| n.refill_at.is_some_and(|t| t <= now)).map(|n| n.key.clone()).collect();
        for key in refill {
            self.nodes.remove(&key);
            self.del("node", &key);
            self.all(&Ev::NodeBack { key: &key });
        }
    }

    // ---- intents

    fn on_msg(&mut self, sid: u32, msg: ClientMsg) -> R {
        match msg {
            ClientMsg::Chat { text } => {
                // TYPED CHAT, in every session (2026-12-03 — the user's choice: "everyone, filtered"; till then strangers
                // had the quick phrases only): its words read (filter.rs — a bad word starred out), a link starred out
                // (nobody is sent elsewhere from here), the same line again within CHAT_AGAIN refused, as fast as the
                // quick phrases (`may_say`); a game that has chat disabled (CrazyGames) shows none of it.
                let text: String = text.trim().chars().filter(|c| !c.is_control()).collect();
                if text.is_empty() {
                    return Err("say something".into());
                }
                if text.chars().count() > CHAT_LEN {
                    return Err("too long".into());
                }
                if let Some(m) = self.members.get(&sid)
                    && m.said.back().is_some_and(|(l, at)| l.eq_ignore_ascii_case(&text) && at.elapsed() < CHAT_AGAIN)
                {
                    return Err("you just said that".into());
                }
                self.may_say(sid)?;
                if let Some(m) = self.members.get_mut(&sid) {
                    m.said.push_back((text.clone(), Instant::now()));
                    if m.said.len() > CHAT_KEEP {
                        m.said.pop_front();
                    }
                }
                let text = crate::filter::mask(&crate::filter::unlink(&text));
                let name = self.members.get(&sid).map(|m| m.name.as_str()).unwrap_or("");
                self.all(&Ev::Chat { sid, name, text: &text });
                Ok(())
            }
            ClientMsg::Say { phrase } => {
                if phrase >= proto::PHRASES {
                    return Err("no such phrase".into());
                }
                self.may_say(sid)?;
                self.others(sid, &Ev::Said { sid, phrase });
                Ok(())
            }
            ClientMsg::Wear { title, gear } => {
                let m = self.members.get_mut(&sid).ok_or("who?")?;
                m.feats.wear(&title, &gear)?;
                self.db.put_feats(&self.members[&sid].pid, &self.members[&sid].feats);
                let m = &self.members[&sid];
                self.all(&Ev::Look { sid, title: &m.feats.title, gear: &m.feats.gear });
                Ok(())
            }
            ClientMsg::Pdmg { parts } => {
                if parts & !proto::PDMG_BITS != 0 {
                    return Err("bad pdmg".into());
                }
                let m = self.members.get_mut(&sid).ok_or("who?")?;
                if m.pdmg != parts {
                    m.pdmg = parts;
                    self.others(sid, &Ev::Pdmg { sid, parts });
                }
                Ok(())
            }
            ClientMsg::Seen { cells } => self.seen(sid, cells),
            ClientMsg::Enter { event } => {
                let p = self.ent(sid, 0).map(|e| e.p);
                let m = self.members.get(&sid).ok_or("who?")?;
                let (pid, name) = (m.pid.clone(), m.name.clone());
                let was = self.events.now.as_ref().map_or(0, |r| r.entrants.len());
                self.events.enter(event, sid, &pid, &name, p)?;
                // (one more in: everyone's card says so)
                if self.events.now.as_ref().map_or(0, |r| r.entrants.len()) != was {
                    self.all(&self.event_ev());
                }
                Ok(())
            }
            ClientMsg::Call { kind } => {
                // (a public room calls its own; in a session of someone's own it's the host's to call)
                if self.public() {
                    return Err("a public session calls its own events".into());
                }
                if sid != self.host() {
                    return Err("only the host can start an event".into());
                }
                if self.members.len() < events::specs().rules.min_entrants {
                    return Err("an event needs two players".into());
                }
                // (a drop race goes from near where the room is)
                let at: Vec<[f32; 3]> = self.members.keys().filter_map(|s| self.ent(*s, 0).map(|e| e.p)).collect();
                let n = at.len().max(1) as f32;
                let mid = (!at.is_empty()).then(|| [at.iter().map(|p| p[0]).sum::<f32>() / n, at.iter().map(|p| p[2]).sum::<f32>() / n]);
                self.events.call(self.tick, kind.kind(), mid)?;
                self.all(&self.event_ev());
                Ok(())
            }
            ClientMsg::Kick { sid: target } => self.kick_vote(sid, target),
            ClientMsg::Report { sid: target, why } => {
                if target == sid {
                    return Err("that's you".into());
                }
                let t = self.members.get(&target).ok_or("they've left")?;
                let me = self.members.get(&sid).ok_or("who?")?;
                if !self.reported.insert((me.pid.clone(), t.pid.clone())) {
                    return Err("you've reported them already".into());
                }
                let said = t.said.iter().map(|(l, _)| l.as_str()).collect::<Vec<_>>().join("\n");
                self.db.report(&self.info.id, &me.pid, &me.name, &t.pid, &t.name, why.as_str(), &said);
                Ok(())
            }
            ClientMsg::CutTree { tree, x, z, h } => self.cut_tree(sid, tree, x, z, h),
            ClientMsg::Mine { node, x, z, size } => self.mine(sid, node, x, z, size),
            ClientMsg::Pick { drop, to } => self.pick(sid, &drop, to),
            ClientMsg::Drop { mat, qty, from, x, y, z } => self.put_down(sid, mat, qty, from, x, y, z),
            ClientMsg::Deposit { claim, from, bag } => self.deposit(sid, &claim, from, bag),
            ClientMsg::Take { claim, to, bag } => self.take(sid, &claim, to, bag),
            ClientMsg::Claim { x, z, r } => self.claim(sid, x, z, r),
            ClientMsg::Unclaim { claim } => self.unclaim(sid, &claim),
            ClientMsg::Place { kind, x, y, z, rot, variant } => self.place(sid, &kind, x, y, z, rot, variant),
            ClientMsg::Remove { piece } => self.remove(sid, &piece),
            ClientMsg::Shape { op, x, z, r, strength, y } => self.shape(sid, op, x, z, r, strength, y),
            ClientMsg::Pave { mat, x, z, r } => self.pave(sid, mat, x, z, r),
            ClientMsg::Pond { x, z, r, depth } => self.pond(sid, x, z, r, depth),
            ClientMsg::Stow { from, to, bag } => self.stow(sid, from, to, bag),
            ClientMsg::Ride { car, paint } => {
                // (an id: short, letters / digits / _ - only — it's shown to nobody, only looked up in the game's garage)
                if car.is_empty() || car.len() > 24 || !car.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') { return Err("no such car".into()) }
                // (the paint: "" or "#rrggbb")
                if !(paint.is_empty() || (paint.len() == 7 && paint.starts_with('#') && paint.bytes().skip(1).all(|b| b.is_ascii_hexdigit()))) { return Err("bad paint".into()) }
                self.all(&Ev::Ride { sid, car: &car, paint: &paint });
                if let Some(m) = self.members.get_mut(&sid) {
                    m.paint = paint;
                }
                // (another car: whole — its dents were the last one's)
                if let Some(m) = self.members.get_mut(&sid)
                    && m.car != car
                {
                    m.car = car;
                    m.dents.clear();
                    // (another car: the ropes hooked to the last one are off it, a lift under it let down, its passengers
                    //  out; its own lift — a wrecker's — gone with it)
                    self.unhook(sid);
                    self.unlift(sid);
                    if let Some(m) = self.members.get_mut(&sid) {
                        m.lift = None;
                    }
                    self.unseat(sid);
                }
                Ok(())
            }
            ClientMsg::Seat { to, seat } => self.seat(sid, to, seat),
            ClientMsg::Crate { day } => self.take_crate(sid, day, crate_day(now_ms())),
            ClientMsg::Garage { shop, going_in } => {
                // (0 is "in none" on the wire — never a garage to be in)
                if shop > 1_000_000 || (going_in && shop == 0) {
                    return Err("no such garage".into());
                }
                if !going_in {
                    self.leave_garage(sid, Some(shop));
                    return Ok(());
                }
                // (anyone into any garage, others in it or not; already in it: nothing to tell; one garage a player — in
                //  another one: that one's left, the new one told)
                if self.garages.get(&sid) == Some(&shop) {
                    return Ok(());
                }
                self.garages.insert(sid, shop);
                self.all(&Ev::Garage { shop, sid });
                // (its car into the bay: whoever sat in it out, told to everyone — 2026-12-15, BUGS_1215 §7: the
                //  passengers' games put them out on their own, the seats stayed taken here, and the driver's game drew
                //  them still sat in the car it drove out)
                self.unseat(sid);
                Ok(())
            }
            ClientMsg::Fix { to } => {
                if to == sid || !self.members.contains_key(&to) {
                    return Err("no such car".into());
                }
                self.others(sid, &Ev::Fix { sid, to });
                Ok(())
            }
            ClientMsg::Pilot { to } => {
                self.hand_over(sid, to);
                Ok(())
            }
            ClientMsg::Hank { state, x, z, h, v, wx, wz, wh } => {
                if state > 3 || ![x, z, h, v, wx, wz, wh].iter().all(|f| f.is_finite() && f.abs() < 1.0e5) || v.abs() > 40.0 {
                    return Err("bad hank".into());
                }
                // (out by their car: the truck within 2 km of their pose — he comes from a garage ~300 m off, goes home)
                if state != 0 {
                    if let Some(me) = self.ent(sid, 0) {
                        if (me.p[0] - x).hypot(me.p[2] - z) > 2000.0 {
                            return Err("too far away".into());
                        }
                    }
                }
                let k = HankAt { state, x, z, h, v, wx, wz, wh };
                self.others(sid, &hank_ev(sid, &k));
                if let Some(m) = self.members.get_mut(&sid) {
                    m.hank = if state == 0 { None } else { Some(k) };
                }
                Ok(())
            }
            ClientMsg::Mark { on, x, z } => {
                // (on the map: the play area's box with room to spare)
                if on > 1 || !(x.is_finite() && z.is_finite() && x.abs() < 1.0e4 && z.abs() < 1.0e4) {
                    return Err("bad mark".into());
                }
                let (x, z) = if on == 0 { (0.0, 0.0) } else { (x, z) };
                self.others(sid, &Ev::Mark { sid, on, x, z });
                if let Some(m) = self.members.get_mut(&sid) {
                    m.mark = if on == 0 { None } else { Some([x, z]) };
                }
                Ok(())
            }
            ClientMsg::Taxi { state, phase, x, y, z, course, v, vy, pitch, bank, dest, from, bits, left } => {
                if state > 3 || phase > 8 || dest > 8 || from > 8 || ![x, y, z, course, v, vy, pitch, bank].iter().all(|f| f.is_finite() && f.abs() < 1.0e5) || v.abs() > 90.0 {
                    return Err("bad taxi".into());
                }
                match self.taxi {
                    // (nobody keeps it: hired — by one stood by him)
                    None => {
                        if state == 0 {
                            return Ok(());
                        }
                        // (… or its keeper back after a reconnect, nobody else left to keep it: told on from where it
                        //  is — before their first pose)
                        if self.ent(sid, 0).is_some() {
                            if state != 1 {
                                return Err("no pilot is hired".into());
                            }
                            self.near(sid, x, z, TAXI_REACH)?;
                        }
                    }
                    // (kept by another: theirs to tell — but hired again by anyone where it stands after a landing)
                    Some((keeper, was)) if keeper != sid => {
                        if !(state == 1 && was.state == 3) {
                            return Err("the pilot is hired".into());
                        }
                        if self.ent(sid, 0).is_some() {
                            self.near(sid, was.x, was.z, TAXI_REACH)?;
                        }
                    }
                    Some(_) => {}
                }
                let at = TaxiAt { state, phase, x, y, z, course, v, vy, pitch, bank, dest, from, bits, left };
                if state == 0 {
                    self.taxi = None;
                    self.unseat(proto::TAXI);
                } else {
                    self.taxi = Some((sid, at));
                }
                self.others(sid, &taxi_ev(sid, &at));
                Ok(())
            }
            ClientMsg::Drive { to, state, car, paint, data } => self.drive(sid, to, state, car, paint, data),
            ClientMsg::TaxiAsk { what } => {
                let Some((keeper, _)) = self.taxi else { return Err("no pilot is hired".into()) };
                if !(1..=2).contains(&what) {
                    return Err("ask what?".into());
                }
                let aboard = self.members.get(&sid).is_some_and(|m| m.seat.is_some_and(|(to, _)| to == proto::TAXI));
                if !aboard && keeper != sid {
                    return Err("not aboard".into());
                }
                self.others(sid, &Ev::TaxiAsk { sid, what });
                Ok(())
            }
            ClientMsg::Fuel { to } => {
                if to == sid || !self.members.contains_key(&to) {
                    return Ok(());
                }
                // (by that car: the giver's pose within 15 m of the other's — the poses lag a little behind the games)
                if let (Some(me), Some(them)) = (self.ent(sid, 0), self.ent(to, 0)) {
                    if (me.p[0] - them.p[0]).hypot(me.p[2] - them.p[2]) > 15.0 {
                        return Ok(());
                    }
                }
                self.to(to, &Ev::Fuel { sid, to });
                Ok(())
            }
            ClientMsg::Shove { to, dvx, dvz, x, z } => {
                // (a car's change of velocity a ram can make — a car at 200 km/h into a parked one: ~28 m/s; near the
                //  shover's own car, by the poses the server has: a shove from across the map is no shove)
                //  (refused quietly: a shove the other just left the room before is no error to show anyone)
                if to == sid || !self.members.contains_key(&to) || ![dvx, dvz, x, z].iter().all(|v| v.is_finite()) || dvx.hypot(dvz) > 40.0 {
                    return Ok(());
                }
                if let Some(me) = self.ent(sid, 0) {
                    if (me.p[0] - x).hypot(me.p[2] - z) > 30.0 {
                        return Ok(());
                    }
                }
                // (… and near the SHOVED one's: without it anyone in the room could be flung from anywhere by a
                //  client made to — the point was only held to the shover's own car)
                if let Some(them) = self.ent(to, 0) {
                    if (them.p[0] - x).hypot(them.p[2] - z) > 30.0 {
                        return Ok(());
                    }
                }
                self.to(to, &Ev::Shove { sid, dvx, dvz, x, z });
                Ok(())
            }
            ClientMsg::Unlock { what, id } => {
                if what > 1 || id > 1_000_000 {
                    return Err("bad unlock".into());
                }
                // (the crew's: kept — a newcomer is told —, and news to the others only the first time)
                let news = if what == 0 { self.crew.regions.len() < 64 && self.crew.regions.insert(id) } else { self.crew.found.len() < 4096 && self.crew.found.insert(id) };
                if news {
                    if what == 0 {
                        self.put("crew", "regions", &self.crew.regions);
                    } else {
                        self.put("crew", "found", &self.crew.found);
                    }
                    self.others(sid, &Ev::Unlock { sid, what, id });
                }
                Ok(())
            }
            ClientMsg::Arm { weapon } => {
                let now = self.tick;
                self.members.get_mut(&sid).ok_or("who?")?.fight.arm(weapon, now);
                self.others(sid, &Ev::Armed { sid, weapon });
                Ok(())
            }
            ClientMsg::Shot { weapon, x, y, z, dx, dy, dz } => {
                if ![x, y, z, dx, dy, dz].iter().all(|v| v.is_finite()) {
                    return Err("bad shot".into());
                }
                let now = self.tick;
                self.members.get_mut(&sid).ok_or("who?")?.fight.shot(weapon, now)?;
                self.others(sid, &Ev::Shot { sid, weapon, x, y, z, dx, dy, dz });
                Ok(())
            }
            ClientMsg::Hit { sid: target, weapon, zone, dist } => self.hit(sid, target, weapon, zone, dist),
            ClientMsg::Ping { n } => {
                self.to(sid, &Ev::Pong { n });
                Ok(())
            }
            ClientMsg::Sky { hour, weather, wait } => {
                if hour.is_some_and(|h| !h.is_finite() || !(0.0..=24.0).contains(&h)) {
                    return Err("bad hour".into());
                }
                // (GTA Online's: the host's to set — the others are their guests)
                if sid != self.host() {
                    return Err("only the host can change the time and the weather".into());
                }
                self.sky.set(hour, weather.weather(), wait);
                self.all(&self.sky_ev());
                Ok(())
            }
            ClientMsg::Lift { state, to, end, ext, wing, car, paint } => {
                if state > 2 || end > 1 || ext > 50 || wing > 30 || car.len() > 24 || paint.len() > 9 || ((to != 0 || !car.is_empty()) && state != 2) || (to != 0 && !car.is_empty()) {
                    return Err("bad lift".into());
                }
                if to != 0 {
                    if to == sid || !self.members.contains_key(&to) {
                        return Err("no such car".into());
                    }
                    // (one lift a car)
                    if self.members.iter().any(|(s, m)| *s != sid && m.lift.as_ref().is_some_and(|l| l.to == to)) {
                        return Err("That car is on another lift".into());
                    }
                    // (behind your truck — their car within a couple of car lengths of you, by the poses the server has)
                    if let Some(me) = self.ent(sid, 0) {
                        let p = me.p;
                        let ok = self.members[&to].ents.iter().filter(|e| e.slot <= 1).any(|e| (e.p[0] - p[0]).hypot(e.p[2] - p[2]) <= 16.0);
                        if !ok && !self.members[&to].ents.is_empty() {
                            return Err("too far away".into());
                        }
                    }
                }
                let l = proto::Lift { state, to, end, ext, wing, car, paint };
                self.others(sid, &lift_ev(sid, &l));
                if let Some(m) = self.members.get_mut(&sid) {
                    m.lift = if state == 0 { None } else { Some(l) };
                }
                Ok(())
            }
            ClientMsg::Rope { state, to, point, len, reel, x, y, z } => {
                if ![len, x, y, z].iter().all(|v| v.is_finite()) || !(0.0..=proto::ROPE_MAX + 5.0).contains(&len) || point >= proto::ROPE_POINTS {
                    return Err("bad rope".into());
                }
                if state == proto::RopeState::Hooked && to != 0 {
                    if to == sid || !self.members.contains_key(&to) {
                        return Err("no such car".into());
                    }
                    // (one hook a point — the others' ropes on it)
                    let taken = self.members.iter().any(|(s, m)| *s != sid && m.rope.is_some_and(|r| r.state == proto::RopeState::Hooked && r.to == to && r.point == point));
                    if taken {
                        return Err("That hook point is taken".into());
                    }
                    // (within a line's length of where you are — their car, driven or parked)
                    if let Some(me) = self.ent(sid, 0) {
                        let p = me.p;
                        let ok = self.members[&to].ents.iter().filter(|e| e.slot <= 1).any(|e| (e.p[0] - p[0]).hypot(e.p[2] - p[2]) <= proto::ROPE_MAX + 12.0);
                        if !ok && !self.members[&to].ents.is_empty() {
                            return Err("too far away".into());
                        }
                    }
                }
                let r = proto::Rope { state, to, point, len, reel, x, y, z };
                if let Some(m) = self.members.get_mut(&sid) {
                    m.rope = if state == proto::RopeState::None { None } else { Some(r) };
                }
                self.others(sid, &rope_ev(sid, &r));
                Ok(())
            }
            ClientMsg::Dent { px, py, pz, dx, dy, dz, dv, kind } => {
                // (in the car's space: within a car's size, a unit-ish way, a change of velocity a crash can make)
                let ok = [px, py, pz, dx, dy, dz, dv].iter().all(|v| v.is_finite()) && px.abs() < 12.0 && py.abs() < 12.0 && pz.abs() < 12.0 && (0.0..=300.0).contains(&dv);
                if !ok {
                    return Err("bad dent".into());
                }
                self.others(sid, &Ev::Dent { sid, px, py, pz, dx, dy, dz, dv, kind });
                if let Some(m) = self.members.get_mut(&sid) {
                    if kind == proto::DentKind::Repair {
                        m.dents.clear();
                    } else if m.dents.len() < DENTS {
                        m.dents.push((px, py, pz, dx, dy, dz, dv, kind));
                    }
                }
                Ok(())
            }
        }
    }

    // ---- the weapons between players (weapons.rs)

    /// `sid`'s claim that they hit `target` (weapons.rs checks it): both on foot and standing, the distance as their
    /// poses have it; the health taken, told to everyone; none left: down, back in DOWN_TICKS (`get_up`).
    fn hit(&mut self, sid: u32, target: u32, weapon: Weapon, zone: Zone, dist: f32) -> R {
        if target == sid {
            return Err("that's you".into());
        }
        let on_foot = |w: &World, s: u32| w.ent(s, 0).filter(|e| e.kind == proto::KIND_FOOT).map(|e| e.p);
        let (Some(a), Some(b)) = (on_foot(self, sid), on_foot(self, target)) else { return Err("on foot only".into()) };
        let t = self.members.get(&target).ok_or("nobody there")?;
        if t.fight.down_until.is_some() {
            return Err("they're down".into());
        }
        let real = ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt();
        let now = self.tick;
        let s = self.members.get_mut(&sid).ok_or("who?")?.fight.hit(weapon, zone, dist, real, now)?;
        let t = &mut self.members.get_mut(&target).expect("there").fight;
        t.hp = (t.hp - s.damage).max(0.0);
        let hp = t.hp;
        if hp <= 0.0 {
            t.down_until = Some(now + weapons::DOWN_TICKS);
        }
        self.all(&Ev::Health { sid: target, hp, by: sid, weapon, zone });
        if hp <= 0.0 {
            let by_name = self.members.get(&sid).map(|m| m.name.as_str()).unwrap_or("");
            self.all(&Ev::Down { sid: target, by: sid, by_name, weapon });
        }
        Ok(())
    }

    /// (each tick) the downed whose time is up: whole again, back (their game puts them at their camp).
    fn get_up(&mut self) {
        let now = self.tick;
        let up: Vec<u32> = self.members.iter().filter(|(_, m)| m.fight.down_until.is_some_and(|t| now.wrapping_sub(t) < u32::MAX / 2)).map(|(s, _)| *s).collect();
        for sid in up {
            if let Some(m) = self.members.get_mut(&sid) {
                m.fight.down_until = None;
                m.fight.hp = weapons::specs().health;
            }
            self.all(&Ev::Up { sid });
        }
    }

    fn inv_mut(&mut self, sid: u32) -> (String, &mut Inv) {
        let pid = self.pid(sid).to_string();
        let inv = self.invs.entry(pid.clone()).or_default();
        (pid, inv)
    }

    fn inv_changed(&self, sid: u32) {
        let pid = self.pid(sid);
        if let Some(inv) = self.invs.get(pid) {
            self.put("inv", pid, inv);
            self.to(sid, &Ev::Inv { inv });
        }
    }

    /// A loose pile at (x, y, z) — merged into one of the same within 1.5 m.
    fn spawn_drop(&mut self, mat: Mat, qty: u32, x: f32, y: f32, z: f32) {
        let claim = self.claim_at(x, z).map(|c| c.id.clone());
        let near = self.drops.values_mut().find(|d| d.mat == mat && d.claim == claim && (d.x - x).hypot(d.z - z) < 1.5);
        let d = match near {
            Some(d) => {
                d.qty = d.qty.saturating_add(qty);
                d.clone()
            }
            None => {
                let d = Loose { id: rand_id(10), mat, qty, x, y, z, claim };
                self.drops.insert(d.id.clone(), d.clone());
                d
            }
        };
        self.put("drop", &d.id, &d);
        self.all(&Ev::Drop { drop: &d });
    }

    fn cut_tree(&mut self, sid: u32, tree: u32, x: f32, z: f32, h: f32) -> R {
        if !finite(&[x, z, h]) {
            return Err("bad tree".into());
        }
        if let Some(old) = self.stumps.get(&tree) {
            // (a stump is kept by its tree's number in the map's list — and that list changed once (2026-12-02: the cave
            //  removed, the numbers after it moved). One of that number standing well away from it was saved by the
            //  old numbering: it isn't this tree's, so it goes, and this tree is cut)
            if (old.x - x).hypot(old.z - z) < 1.5 {
                return Err("that tree is already down".into());
            }
            self.near(sid, x, z, HAND)?;
            self.stumps.remove(&tree);
            self.del("stump", &tree.to_string());
            self.all(&Ev::TreeBack { tree });
        }
        self.near(sid, x, z, HAND)?;
        let claim = self.claim_at(x, z).map(|c| c.id.clone());
        if let Some(c) = &claim {
            self.may_take(sid, c)?;
        }
        let now = now_ms();
        let regrow_at = claim.is_none().then(|| now + self.info.rules.regrow_min as u64 * 60_000);
        let s = Stump { tree, x, z, at: now, regrow_at };
        self.put("stump", &tree.to_string(), &s);
        self.stumps.insert(tree, s);
        self.all(&Ev::TreeCut { tree, x, z, by: sid });
        let wood = ((h / 4.0).round() as u32).clamp(2, 6);
        self.raid(sid, claim.as_deref(), Bag::of(Mat::Wood, wood));
        let y = self.ground.height(x, z) + 0.3;
        self.spawn_drop(Mat::Wood, wood, x, y, z);
        Ok(())
    }

    fn mine(&mut self, sid: u32, key: String, x: f32, z: f32, size: u32) -> R {
        if !finite(&[x, z]) || key.is_empty() || key.len() > 40 || !key.chars().all(|c| c.is_ascii_alphanumeric() || ":_-".contains(c)) {
            return Err("bad rock".into());
        }
        self.near(sid, x, z, HAND)?;
        let claim = self.claim_at(x, z).map(|c| c.id.clone());
        if let Some(c) = &claim {
            self.may_take(sid, c)?;
        }
        let max = if size == 0 { 4 } else { size.min(12) };
        let left = self.nodes.get(&key).map_or(max, |n| n.left);
        if left == 0 {
            return Err("nothing left here".into());
        }
        let mat = if key.starts_with("scrap") { Mat::Metal } else { Mat::Stone };
        let (_, inv) = self.inv_mut(sid);
        if inv.carry.total() >= CARRY_CAP {
            return Err("your hands are full".into());
        }
        *inv.carry.get_mut(mat) += 1;
        let refill_at = (left == 1).then(|| now_ms() + self.info.rules.refill_min as u64 * 60_000);
        let n = Node { key: key.clone(), left: left - 1, max: self.nodes.get(&key).map_or(max, |n| n.max), refill_at };
        self.put("node", &key, &n);
        self.nodes.insert(key.clone(), n);
        self.all(&Ev::Node { key: &key, left: left - 1 });
        self.inv_changed(sid);
        self.raid(sid, claim.as_deref(), Bag::of(mat, 1));
        Ok(())
    }

    fn pick(&mut self, sid: u32, id: &str, to: Store) -> R {
        let d = self.drops.get(id).cloned().ok_or("it's gone")?;
        self.store_near(sid, to, d.x, d.z, 0.0)?;
        if let Some(c) = &d.claim {
            self.may_take(sid, c)?;
        }
        let (_, inv) = self.inv_mut(sid);
        let room = cap(to).saturating_sub(inv.bag(to).total());
        if room == 0 {
            return Err(if to == Store::Carry { "your hands are full".into() } else { "the trailer is full".into() });
        }
        let q = room.min(d.qty);
        inv.bag(to).add(&Bag::of(d.mat, q));
        self.inv_changed(sid);
        let left = d.qty - q;
        if left == 0 {
            self.drops.remove(id);
            self.del("drop", id);
            self.all(&Ev::DropGone { id });
        } else {
            let d2 = Loose { qty: left, ..d.clone() };
            self.put("drop", id, &d2);
            self.all(&Ev::Drop { drop: &d2 });
            self.drops.insert(id.to_string(), d2);
        }
        self.raid(sid, d.claim.as_deref(), Bag::of(d.mat, q));
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn put_down(&mut self, sid: u32, mat: Mat, qty: u32, from: Store, x: f32, y: f32, z: f32) -> R {
        if !finite(&[x, y, z]) || qty == 0 {
            return Err("bad drop".into());
        }
        self.store_near(sid, from, x, z, 0.0)?;
        let (_, inv) = self.inv_mut(sid);
        if !inv.bag(from).take(&Bag::of(mat, qty)) {
            return Err(format!("you don't have {qty} {}", catalog::mat_name(mat)));
        }
        self.inv_changed(sid);
        let y = y.clamp(self.ground.height(x, z) - 1.0, self.ground.height(x, z) + 30.0);
        self.spawn_drop(mat, qty, x, y, z);
        Ok(())
    }

    /// Your own things between your hands and your trailer — by the trailer (within 6 m of it).
    fn stow(&mut self, sid: u32, from: Store, to: Store, bag: Bag) -> R {
        if from == to || bag.is_empty() {
            return Err("nothing to move".into());
        }
        let p = self.ent(sid, 0).map(|e| e.p).ok_or("where are you? (no position yet)")?;
        self.trailer_near(sid, p[0], p[2], 6.0)?;
        let (_, inv) = self.inv_mut(sid);
        if inv.bag(to).total() + bag.total() > cap(to) {
            return Err(if to == Store::Carry { "you can't carry that much".into() } else { "that won't fit in the trailer".into() });
        }
        if !inv.bag(from).take(&bag) {
            return Err(format!("you don't have {}", bag.describe()));
        }
        inv.bag(to).add(&bag);
        self.inv_changed(sid);
        Ok(())
    }

    fn deposit(&mut self, sid: u32, cid: &str, from: Store, bag: Bag) -> R {
        let c = self.claims.get(cid).cloned().ok_or("no such land")?;
        if bag.is_empty() {
            return Err("nothing to put in".into());
        }
        self.store_near(sid, from, c.x, c.z, c.r)?;
        let (_, inv) = self.inv_mut(sid);
        if !inv.bag(from).take(&bag) {
            return Err(format!("you don't have {}", bag.describe()));
        }
        self.inv_changed(sid);
        let c = self.claims.get_mut(cid).expect("claim");
        c.stock.add(&bag);
        let (stock, c) = (c.stock, c.clone());
        self.put("claim", cid, &c);
        self.all(&Ev::Stock { claim: cid, stock });
        Ok(())
    }

    fn take(&mut self, sid: u32, cid: &str, to: Store, bag: Bag) -> R {
        let c = self.claims.get(cid).cloned().ok_or("no such land")?;
        if bag.is_empty() {
            return Err("nothing to take".into());
        }
        self.store_near(sid, to, c.x, c.z, c.r)?;
        self.may_take(sid, cid)?;
        if !c.stock.covers(&bag) {
            return Err(if c.stock.is_empty() { "the stockpile is empty".into() } else { format!("there's only {}", c.stock.describe()) });
        }
        let (_, inv) = self.inv_mut(sid);
        if inv.bag(to).total() + bag.total() > cap(to) {
            return Err(if to == Store::Carry { "you can't carry that much".into() } else { "that won't fit in the trailer".into() });
        }
        inv.bag(to).add(&bag);
        self.inv_changed(sid);
        let c = self.claims.get_mut(cid).expect("claim");
        c.stock.take(&bag);
        let (stock, c) = (c.stock, c.clone());
        self.put("claim", cid, &c);
        self.all(&Ev::Stock { claim: cid, stock });
        self.raid(sid, Some(cid), bag);
        Ok(())
    }

    fn claim(&mut self, sid: u32, x: f32, z: f32, r: f32) -> R {
        let rules = &self.info.rules;
        if !finite(&[x, z, r]) || r < rules.claim_min_r || r > rules.claim_max_r {
            return Err(format!("land is {}–{} m across", rules.claim_min_r * 2.0, rules.claim_max_r * 2.0));
        }
        let half = self.ground.half();
        if x.abs() > half - r || z.abs() > half - r {
            return Err("too close to the edge of the world".into());
        }
        self.near(sid, x, z, r + 30.0)?;
        let pid = self.pid(sid).to_string();
        if self.claims.values().filter(|c| c.owner == pid).count() as u32 >= rules.claims_per_player {
            return Err("you already have land".into());
        }
        if let Some(o) = self.claims.values().find(|c| (c.x - x).hypot(c.z - z) < c.r + r + 4.0) {
            return Err(format!("too close to {}'s land", o.owner_name));
        }
        let owner_name = self.members.get(&sid).map(|m| m.name.clone()).unwrap_or_default();
        let c = Claim { id: rand_id(10), owner: pid, owner_name, x, z, r, y: self.ground.height(x, z), stock: Bag::default(), created: now_ms() };
        self.put("claim", &c.id, &c);
        self.all(&Ev::Claim { claim: &c });
        // (loose piles already lying there are in it now)
        let inside: Vec<String> = self.drops.values().filter(|d| (d.x - x).hypot(d.z - z) <= r).map(|d| d.id.clone()).collect();
        self.claims.insert(c.id.clone(), c.clone());
        for id in inside {
            let d = self.drops.get_mut(&id).expect("drop");
            d.claim = Some(c.id.clone());
            let d = d.clone();
            self.put("drop", &id, &d);
            self.all(&Ev::Drop { drop: &d });
        }
        self.refresh_guards(Some(&c.owner));
        Ok(())
    }

    fn unclaim(&mut self, sid: u32, cid: &str) -> R {
        let c = self.claims.get(cid).cloned().ok_or("no such land")?;
        if c.owner != self.pid(sid) {
            return Err("that isn't yours".into());
        }
        if self.pieces.values().any(|p| p.claim == cid) {
            return Err("take the buildings down first".into());
        }
        self.claims.remove(cid);
        self.guards.remove(cid);
        self.del("claim", cid);
        if self.cells.remove(cid).is_some() {
            self.del("cells", cid);
        }
        if self.paint.remove(cid).is_some() {
            self.del("paint", cid);
        }
        let ponds: Vec<String> = self.ponds.values().filter(|p| p.claim == cid).map(|p| p.id.clone()).collect();
        for id in ponds {
            self.ponds.remove(&id);
            self.del("pond", &id);
        }
        self.all(&Ev::ClaimGone { id: cid });
        // (its loose piles lie free; the stockpile is left on the ground)
        let free: Vec<String> = self.drops.values().filter(|d| d.claim.as_deref() == Some(cid)).map(|d| d.id.clone()).collect();
        for id in free {
            let d = self.drops.get_mut(&id).expect("drop");
            d.claim = None;
            let d = d.clone();
            self.put("drop", &id, &d);
            self.all(&Ev::Drop { drop: &d });
        }
        for m in catalog::MATS {
            let n = c.stock.get(m);
            if n > 0 {
                self.spawn_drop(m, n, c.x + 1.5 * (m as i32 as f32 - 1.0), c.y + 0.3, c.z + 2.0);
            }
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn place(&mut self, sid: u32, kind: &str, x: f32, y: f32, z: f32, rot: f32, variant: u8) -> R {
        let def = catalog::piece(kind).ok_or("no such piece")?;
        if !finite(&[x, y, z, rot]) {
            return Err("bad place".into());
        }
        let c = self.own_claim_at(sid, x, z)?;
        self.near(sid, c.x, c.z, c.r + BUILD_REACH)?;
        let g = self.ground.height(x, z) + self.edit_at(&c.id, x, z);
        if y < g - 6.0 || y > g + 30.0 {
            return Err("that's not on the ground".into());
        }
        if self.pieces.values().filter(|p| p.claim == c.id).count() >= MAX_PIECES {
            return Err("your land is full".into());
        }
        let creative = self.info.rules.creative;
        let cl = self.claims.get_mut(&c.id).expect("claim");
        if !creative && !cl.stock.take(&def.cost) {
            return Err(format!("you need {} more in your stockpile", cl.stock.short_of(&def.cost).describe()));
        }
        let (stock, cl) = (cl.stock, cl.clone());
        self.put("claim", &c.id, &cl);
        let p = Piece { id: rand_id(10), kind: kind.into(), owner: c.owner.clone(), claim: c.id.clone(), x, y, z, rot, variant };
        self.put("piece", &p.id, &p);
        self.all(&Ev::Piece { piece: &p });
        self.all(&Ev::Stock { claim: &c.id, stock });
        self.pieces.insert(p.id.clone(), p);
        Ok(())
    }

    fn remove(&mut self, sid: u32, id: &str) -> R {
        if let Some(p) = self.ponds.get(id).cloned() {
            let c = self.claims.get(&p.claim).ok_or("no such land")?;
            if c.owner != self.pid(sid) {
                return Err("that isn't yours".into());
            }
            self.ponds.remove(id);
            self.del("pond", id);
            self.all(&Ev::PondGone { id });
            return Ok(());
        }
        let p = self.pieces.get(id).cloned().ok_or("it's gone")?;
        if p.owner != self.pid(sid) {
            return Err("that isn't yours".into());
        }
        self.pieces.remove(id);
        self.del("piece", id);
        self.all(&Ev::PieceGone { id });
        let refund = catalog::piece(&p.kind).map(|d| d.cost.half()).unwrap_or_default();
        if let Some(c) = self.claims.get_mut(&p.claim) {
            c.stock.add(&refund);
            let (stock, c) = (c.stock, c.clone());
            self.put("claim", &c.id, &c);
            self.all(&Ev::Stock { claim: &c.id, stock });
        }
        Ok(())
    }

    // ---- the ground

    /// The edit (m) at (x, z) in claim `cid` (bilinear over its cells).
    fn edit_at(&self, cid: &str, x: f32, z: f32) -> f32 {
        let Some(cells) = self.cells.get(cid) else { return 0.0 };
        let g = &self.ground;
        let fx = (x - g.origin) / g.step;
        let fz = (z - g.origin) / g.step;
        let (i, j) = (fx.floor() as i32, fz.floor() as i32);
        let (tx, tz) = (fx - i as f32, fz - j as f32);
        let d = |i, j| *cells.get(&(i, j)).unwrap_or(&0) as f32 / 100.0;
        let a = d(i, j) + (d(i + 1, j) - d(i, j)) * tx;
        let b = d(i, j + 1) + (d(i + 1, j + 1) - d(i, j + 1)) * tx;
        a + (b - a) * tz
    }

    /// Changes the ground of claim `c` under a brush at (x, z) of radius r: `f(cell's height now, weight 0–1, the
    /// cell) → its new height`. Only cells inside the claim change. Sends and stores the changed cells.
    fn edit_ground(&mut self, c: &Claim, x: f32, z: f32, r: f32, f: impl Fn(f32, f32, (i32, i32), &dyn Fn(i32, i32) -> f32) -> f32) {
        let g = self.ground.clone();
        let (i0, j0) = g.cell_of(x - r, z - r);
        let (i1, j1) = g.cell_of(x + r, z + r);
        let cells = self.cells.entry(c.id.clone()).or_default();
        let snapshot = cells.clone();
        let now_h = |i: i32, j: i32| g.base(i, j) + *snapshot.get(&(i, j)).unwrap_or(&0) as f32 / 100.0;
        let mut changed = vec![];
        for j in j0..=j1 {
            for i in i0..=i1 {
                let (cx, cz) = g.cell_pos(i, j);
                let t = (cx - x).hypot(cz - z) / r;
                if t > 1.0 || (cx - c.x).hypot(cz - c.z) > c.r {
                    continue;
                }
                // (full strength inside half the radius, easing to nothing at the rim)
                let s = ((t - 0.5) / 0.5).clamp(0.0, 1.0);
                let w = 1.0 - s * s * (3.0 - 2.0 * s);
                let h = now_h(i, j);
                let nh = f(h, w, (i, j), &now_h);
                let d = ((nh - g.base(i, j)).clamp(-MAX_EDIT, MAX_EDIT) * 100.0).round() as i32;
                if d != *snapshot.get(&(i, j)).unwrap_or(&0) {
                    if d == 0 {
                        cells.remove(&(i, j));
                    } else {
                        cells.insert((i, j), d);
                    }
                    changed.push([i, j, d]);
                }
            }
        }
        if changed.is_empty() {
            return;
        }
        let v = cells_vec(cells);
        self.put("cells", &c.id, &v);
        self.all(&Ev::Cells { claim: &c.id, cells: changed });
    }

    #[allow(clippy::too_many_arguments)]
    fn shape(&mut self, sid: u32, op: ShapeOp, x: f32, z: f32, r: f32, strength: f32, y: Option<f32>) -> R {
        if !finite(&[x, z, r, strength]) || !(1.0..=12.0).contains(&r) {
            return Err("the brush is 2–24 m across".into());
        }
        let c = self.own_claim_at(sid, x, z)?;
        self.near(sid, c.x, c.z, c.r + BUILD_REACH)?;
        match op {
            ShapeOp::Raise | ShapeOp::Lower => {
                let k = strength.clamp(0.0, 2.0) * if op == ShapeOp::Raise { 1.0 } else { -1.0 };
                self.edit_ground(&c, x, z, r, |h, w, _, _| h + k * w);
            }
            ShapeOp::Flatten => {
                let target = y.filter(|v| v.is_finite()).ok_or("flatten to what height?")?;
                let k = strength.clamp(0.0, 1.0);
                self.edit_ground(&c, x, z, r, |h, w, _, _| h + (target - h) * w * k);
            }
            ShapeOp::Smooth => {
                let k = strength.clamp(0.0, 1.0) * 0.5;
                self.edit_ground(&c, x, z, r, |h, w, (i, j), now| {
                    let avg = (now(i - 1, j) + now(i + 1, j) + now(i, j - 1) + now(i, j + 1)) * 0.25;
                    h + (avg - h) * w * k
                });
            }
        }
        Ok(())
    }

    fn pave(&mut self, sid: u32, mat: String, x: f32, z: f32, r: f32) -> R {
        if !finite(&[x, z, r]) || !(0.5..=6.0).contains(&r) {
            return Err("the brush is 1–12 m across".into());
        }
        let cost = catalog::pave_cost(&mat, r).ok_or("no such paving")?;
        let c = self.own_claim_at(sid, x, z)?;
        self.near(sid, c.x, c.z, c.r + BUILD_REACH)?;
        if self.paint.get(&c.id).is_some_and(|v| v.len() >= MAX_STROKES) {
            return Err("that's a lot of paving — no more here".into());
        }
        let creative = self.info.rules.creative;
        let cl = self.claims.get_mut(&c.id).expect("claim");
        if !creative && !cl.stock.take(&cost) {
            return Err(format!("you need {} more in your stockpile", cl.stock.short_of(&cost).describe()));
        }
        let (stock, cl) = (cl.stock, cl.clone());
        self.put("claim", &c.id, &cl);
        let s = Stroke { mat, x, z, r };
        let v = self.paint.entry(c.id.clone()).or_default();
        v.push(s.clone());
        let v = v.clone();
        self.put("paint", &c.id, &v);
        self.all(&Ev::Pave { claim: &c.id, stroke: &s });
        if !cost.is_empty() {
            self.all(&Ev::Stock { claim: &c.id, stock });
        }
        Ok(())
    }

    fn pond(&mut self, sid: u32, x: f32, z: f32, r: f32, depth: f32) -> R {
        if !finite(&[x, z, r, depth]) || !(3.0..=15.0).contains(&r) {
            return Err("a pond is 6–30 m across".into());
        }
        let c = self.own_claim_at(sid, x, z)?;
        if (x - c.x).hypot(z - c.z) + r > c.r {
            return Err("the pond must be inside your land".into());
        }
        self.near(sid, c.x, c.z, c.r + BUILD_REACH)?;
        if self.ponds.values().filter(|p| p.claim == c.id).count() >= MAX_PONDS {
            return Err("that's enough ponds".into());
        }
        let depth = depth.clamp(0.5, 3.0);
        // (the water stands just under the lowest point of the rim — on a slope that's the downhill side)
        let mut rim = f32::INFINITY;
        for k in 0..32 {
            let a = k as f32 / 32.0 * std::f32::consts::TAU;
            let (px, pz) = (x + a.cos() * r, z + a.sin() * r);
            rim = rim.min(self.ground.height(px, pz) + self.edit_at(&c.id, px, pz));
        }
        let level = rim - 0.25;
        // (a BOWL under that level: deepest in the middle, its floor easing up to the waterline at the rim — dug down to
        //  it wherever the ground stands higher, a steep bank on the uphill side; never raised)
        let g = self.ground.clone();
        self.edit_ground(&c, x, z, r, |h, _, (i, j), _| {
            let (cx, cz) = g.cell_pos(i, j);
            let t = (cx - x).hypot(cz - z) / r;
            if t >= 1.0 {
                return h;
            }
            h.min(level - depth * (1.0 - t * t))
        });
        let p = Pond { id: rand_id(10), claim: c.id.clone(), x, z, r, level };
        self.put("pond", &p.id, &p);
        self.all(&Ev::Pond { pond: &p });
        self.ponds.insert(p.id.clone(), p);
        Ok(())
    }
}

static EMPTY_INV: Inv = Inv { carry: Bag::new(0, 0, 0), trailer: Bag::new(0, 0, 0) };

// ---- the live worlds

#[derive(Clone)]
pub struct WorldHandle {
    pub tx: mpsc::Sender<Cmd>,
    pub online: Arc<AtomicU32>,
}

/// The worlds loaded: started when someone first joins (from the db), kept while the server runs — a PUBLIC room only
/// till it has stood empty EMPTY_FOR (`sweep`).
#[derive(Default)]
pub struct Hub {
    worlds: Mutex<HashMap<String, WorldHandle>>,
    /// The daily crate's takers across every room (docs/CRATE.md): handed to each world as it's loaded.
    crates: Crates,
    /// MATCHMAKING's own book (never held across an await): the seats held, when each public room was last lived in.
    book: std::sync::Mutex<Book>,
    stats: Arc<Stats>,
}

#[derive(Default)]
struct Book {
    /// world → player → when matchmaking sent them there: a seat held till their socket comes (or HOLD_FOR passes), so
    /// eleven who look at once aren't all sent to the one room with a seat left.
    held: HashMap<String, HashMap<String, Instant>>,
    /// A public world → when it was last seen with anyone in it or on their way (first seen: then).
    lived: HashMap<String, Instant>,
}

impl Hub {
    pub fn new(stats: Arc<Stats>) -> Hub {
        Hub { stats, ..Hub::default() }
    }

    pub async fn get(&self, db: &Db, maps: &Arc<Maps>, id: &str) -> anyhow::Result<Option<WorldHandle>> {
        let mut worlds = self.worlds.lock().await;
        if let Some(h) = worlds.get(id).filter(|h| !h.tx.is_closed()) {
            return Ok(Some(h.clone()));
        }
        let Some(info) = db.world(id.to_string()).await? else { return Ok(None) };
        let rows = db.things(id).await?;
        let maps = maps.clone();
        let map = info.map.clone();
        let ground = tokio::task::spawn_blocking(move || maps.get(&map)).await?;
        let mut world = World::with_stats(info, rows, db.clone(), ground, self.stats.clone());
        world.crates = self.crates.clone();
        let (tx, rx) = mpsc::channel(1024);
        let h = WorldHandle { tx, online: world.online.clone() };
        tokio::spawn(world.run(rx));
        worlds.insert(id.to_string(), h.clone());
        Ok(Some(h))
    }

    /// Players in world `id` now (0 if it isn't loaded).
    pub async fn online(&self, id: &str) -> u32 {
        self.worlds.lock().await.get(id).map_or(0, |h| h.online.load(Ordering::Relaxed))
    }

    /// Every room told (a notice, the end): `make` a command for each.
    pub async fn tell(&self, make: impl Fn() -> Cmd) {
        let handles: Vec<WorldHandle> = self.worlds.lock().await.values().cloned().collect();
        for h in handles {
            let _ = h.tx.send(make()).await;
        }
    }

    /// (the health page) the rooms with anyone in, the players in them, the worlds loaded.
    pub async fn counts(&self) -> (u32, u32, u32) {
        let w = self.worlds.lock().await;
        let (mut rooms, mut players) = (0, 0);
        for h in w.values() {
            let n = h.online.load(Ordering::Relaxed);
            if n > 0 {
                rooms += 1;
                players += n;
            }
        }
        (rooms, players, w.len() as u32)
    }

    /// The players in each room with anyone in (the health page — health.rs).
    pub async fn room_sizes(&self) -> Vec<u32> {
        let w = self.worlds.lock().await;
        w.values().map(|h| h.online.load(Ordering::Relaxed)).filter(|&n| n > 0).collect()
    }

    /// Players in `id` or on their way to it (matchmaking's count: the seats held count as taken).
    pub async fn filling(&self, id: &str, now: Instant) -> u32 {
        let n = self.online(id).await;
        let mut b = self.book.lock().unwrap();
        let held = b.held.get_mut(id).map_or(0, |h| {
            h.retain(|_, at| now.saturating_duration_since(*at) < HOLD_FOR);
            h.len() as u32
        });
        n + held
    }

    /// Matchmaking sent `pid` to `id`: a seat held for them, the room lived in.
    pub fn hold(&self, id: &str, pid: &str, now: Instant) {
        let mut b = self.book.lock().unwrap();
        b.held.entry(id.to_string()).or_default().insert(pid.to_string(), now);
        b.lived.insert(id.to_string(), now);
    }

    /// `pid`'s socket has come to `id`: they're counted by the world itself from here.
    pub fn arrived(&self, id: &str, pid: &str) {
        let mut b = self.book.lock().unwrap();
        if let Some(h) = b.held.get_mut(id) {
            h.remove(pid);
            if h.is_empty() {
                b.held.remove(id);
            }
        }
    }

    /// ROOMS THAT COME AND GO: every public room nobody has been in (or on their way to) for EMPTY_FOR is closed — its
    /// row marked (kept: the stats), its things and members dropped, its task ended. `now` is the caller's clock (the
    /// tests move it on). → the rooms closed. A room found here for the first time (a restart: the book is empty) is
    /// given the whole time from now, so players reconnecting after a restart find their room.
    pub async fn sweep(&self, db: &Db, now: Instant) -> anyhow::Result<Vec<String>> {
        let mut closed = vec![];
        let open = db.public_worlds().await?;
        for s in &open {
            let id = &s.info.id;
            let n = self.filling(id, now).await;
            let dead = {
                let mut b = self.book.lock().unwrap();
                if n > 0 {
                    b.lived.insert(id.clone(), now);
                    false
                } else {
                    now.saturating_duration_since(*b.lived.entry(id.clone()).or_insert(now)) >= EMPTY_FOR
                }
            };
            if !dead {
                continue;
            }
            // (closed in the db first: nobody is sent to it or let in from here on; then let go — nobody holds its
            //  handle but us, so its task ends with the last sender)
            db.close_world(id.clone()).await?;
            let mut worlds = self.worlds.lock().await;
            if worlds.get(id).is_none_or(|h| h.online.load(Ordering::Relaxed) == 0) {
                worlds.remove(id);
            }
            drop(worlds);
            let mut b = self.book.lock().unwrap();
            b.lived.remove(id);
            b.held.remove(id);
            closed.push(id.clone());
        }
        // (the book forgets rooms that are no longer open)
        let mut b = self.book.lock().unwrap();
        b.lived.retain(|id, _| open.iter().any(|s| &s.info.id == id));
        Ok(closed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn world() -> World {
        let info = WorldInfo { id: "w".into(), code: "ABCDEF".into(), name: "t".into(), map: "flat".into(), owner: "a".into(), rules: Rules::default(), visibility: "invite".into() };
        let dir = std::env::temp_dir().join(format!("overhill-unit-{}.db", rand_id(8)));
        World::new(info, vec![], Db::open(&dir).unwrap(), Arc::new(Ground::flat()))
    }

    fn join(w: &mut World, pid: &str) -> (u32, mpsc::Receiver<Out>) {
        let (tx, rx) = mpsc::channel(1024);
        let (rtx, mut rrx) = oneshot::channel();
        w.handle(Cmd::Join { pid: pid.into(), name: pid.to_uppercase(), feats: Feats::default(), tx, reply: rtx });
        (rrx.try_recv().unwrap().unwrap(), rx)
    }

    fn at(w: &mut World, sid: u32, x: f32, z: f32, trailer: bool) {
        let mut e = vec![Entity::new(0, 1, proto::FLAG_TELEPORT, [x, 0.0, z], [0.0, 0.0, 0.0, 1.0])];
        if trailer {
            e.push(Entity::new(2, proto::KIND_TRAILER, 0, [x, 0.0, z - 5.0], [0.0, 0.0, 0.0, 1.0]));
        }
        w.handle(Cmd::Pose { sid, t: 0, ents: e, at: Instant::now() });
    }

    fn act(w: &mut World, sid: u32, m: ClientMsg) -> R {
        w.on_msg(sid, m)
    }

    fn on_foot(w: &mut World, sid: u32, x: f32, z: f32) {
        w.handle(Cmd::Pose { sid, t: 0, ents: vec![Entity::new(0, proto::KIND_FOOT, proto::FLAG_TELEPORT, [x, 0.0, z], [0.0, 0.0, 0.0, 1.0])], at: Instant::now() });
    }

    /// Every event a receiver has, by its tag name.
    fn names(rx: &mut mpsc::Receiver<Out>) -> Vec<String> {
        let mut out = vec![];
        while let Ok(o) = rx.try_recv() {
            if let Out::Event(b) = o
                && let Some(v) = wire::decode_ev(&b)
            {
                out.push(v["t"].as_str().unwrap_or("").to_string());
            }
        }
        out
    }

    #[test]
    fn four_in_the_plane() {
        // A FLIES the Kestrel (kind 7) far from the car they left parked; b, c and d by its door take seats 1–3 — measured
        // from the plane, not the parked car (2026-12-02: "too far away"); a fifth is told it's taken; the pilot can't sit
        let mut w = world();
        w.info.rules.max_players = 8; // (more than a room holds now — four: what's tested here is not the room's size)
        let (a, _ra) = join(&mut w, "a");
        let (b, _rb) = join(&mut w, "b");
        let (c, _rc) = join(&mut w, "c");
        let (d, _rd) = join(&mut w, "d");
        let (e, _re) = join(&mut w, "e");
        let plane = Entity::new(0, proto::KIND_PLANE, proto::FLAG_TELEPORT, [5000.0, 140.0, -1600.0], [0.0, 0.0, 0.0, 1.0]);
        let parked = Entity::new(1, 1, 0, [0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0]);
        w.handle(Cmd::Pose { sid: a, t: 0, ents: vec![plane, parked], at: Instant::now() });
        for (i, p) in [b, c, d, e].into_iter().enumerate() { on_foot(&mut w, p, 5004.0, -1600.0 + i as f32); }
        for (p, seat) in [(b, 1), (c, 2), (d, 3)] { act(&mut w, p, ClientMsg::Seat { to: a, seat }).unwrap(); }
        assert!(act(&mut w, e, ClientMsg::Seat { to: a, seat: 3 }).unwrap_err().contains("taken"));
        assert!(act(&mut w, e, ClientMsg::Seat { to: a, seat: 4 }).is_err());
        assert!(act(&mut w, a, ClientMsg::Seat { to: a, seat: 1 }).is_err());
        // by the parked car instead, far from the plane: too far
        let (f, _rf) = join(&mut w, "f");
        on_foot(&mut w, f, 2.0, 0.0);
        act(&mut w, b, ClientMsg::Seat { to: 0, seat: 0 }).unwrap();
        assert!(act(&mut w, f, ClientMsg::Seat { to: a, seat: 1 }).unwrap_err().contains("far"));
    }

    #[test]
    fn a_garage_empties_the_car() {
        // (BUGS_1215 §7) A drives with b and c in their car into a garage: both out, told to everyone — the driver's game
        // never draws them sat in the car it drives out; their seats free again after
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (b, _rb) = join(&mut w, "b");
        let (c, mut rc) = join(&mut w, "c");
        let car = Entity::new(0, 1, 0, [0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0]);
        w.handle(Cmd::Pose { sid: a, t: 0, ents: vec![car], at: Instant::now() });
        on_foot(&mut w, b, 2.0, 0.0);
        on_foot(&mut w, c, -2.0, 0.0);
        act(&mut w, b, ClientMsg::Seat { to: a, seat: 1 }).unwrap();
        act(&mut w, c, ClientMsg::Seat { to: a, seat: 2 }).unwrap();
        let _ = (events(&mut ra), events(&mut rc));
        act(&mut w, a, ClientMsg::Garage { shop: 410, going_in: true }).unwrap();
        let got = events(&mut ra);
        for p in [b, c] {
            assert!(got.iter().any(|e| e["t"] == "seat" && e["sid"] == p && e["to"] == 0), "{p} out: {got:?}");
        }
        assert!(w.members.values().all(|m| m.seat.is_none()));
        let _ = events(&mut rc);
        // (a passenger's own word to leave, after: nothing more told)
        act(&mut w, b, ClientMsg::Seat { to: 0, seat: 0 }).unwrap();
        assert!(!events(&mut rc).iter().any(|e| e["t"] == "seat"));
    }

    #[test]
    fn drive_another_players_car() {
        // (BUGS_1215 §3) a's car stands empty (a on foot); b takes it (TAKE → a's KEYS → everyone told), c sat waiting in it
        // goes with it; a second taker is refused; b gets out (BACK) — a's again, c in a's again; then a drives with d,
        // d asks (to a alone), a says yes (SWAP) — d drives, a in d's seat; d gets out, it's a's
        let mut w = world();
        w.info.rules.max_players = 8;
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (c, _rc) = join(&mut w, "c");
        let (d, mut rd) = join(&mut w, "d");
        let foot = Entity::new(0, proto::KIND_FOOT, proto::FLAG_TELEPORT, [30.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0]);
        let parked = Entity::new(1, 1, 0, [0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0]);
        w.handle(Cmd::Pose { sid: a, t: 0, ents: vec![foot, parked], at: Instant::now() });
        act(&mut w, a, ClientMsg::Ride { car: "steppe".into(), paint: "#112233".into() }).unwrap();
        on_foot(&mut w, b, 2.0, 0.0);
        on_foot(&mut w, c, -2.0, 0.0);
        on_foot(&mut w, d, 3.0, 1.0);
        act(&mut w, c, ClientMsg::Seat { to: a, seat: 1 }).unwrap();
        let _ = (events(&mut ra), events(&mut rb), events(&mut rd));
        let take = |to| ClientMsg::Drive { to, state: proto::DRIVE_TAKE, car: String::new(), paint: String::new(), data: String::new() };
        // (too far, or one's own: no)
        on_foot(&mut w, d, 40.0, 1.0);
        assert!(act(&mut w, d, take(a)).unwrap_err().contains("far"));
        assert!(act(&mut w, a, take(a)).is_err());
        act(&mut w, b, take(a)).unwrap();
        let got = events(&mut ra);
        assert!(got.iter().any(|e| e["t"] == "drive" && e["sid"] == b && e["to"] == a && e["state"] == 1 && e["car"] == "steppe" && e["paint"] == "#112233"), "{got:?}");
        assert!(got.iter().any(|e| e["t"] == "seat" && e["sid"] == c && e["to"] == b && e["seat"] == 1), "c goes with the car: {got:?}");
        on_foot(&mut w, d, 3.0, 1.0);
        assert!(act(&mut w, d, take(a)).unwrap_err().contains("someone"));
        // (the keys: from its owner alone, to all)
        let keys = ClientMsg::Drive { to: b, state: proto::DRIVE_KEYS, car: "steppe".into(), paint: "#112233".into(), data: "{\"fuel\":0.4}".into() };
        assert!(act(&mut w, d, ClientMsg::Drive { to: b, state: proto::DRIVE_KEYS, car: String::new(), paint: String::new(), data: String::new() }).is_err());
        act(&mut w, a, keys).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "drive" && e["state"] == 2 && e["data"] == "{\"fuel\":0.4}"));
        // (a newcomer told who drives whose)
        let (e, mut re) = join(&mut w, "e");
        assert!(events(&mut re).iter().any(|x| x["t"] == "drive" && x["sid"] == b && x["to"] == a && x["state"] == 9));
        w.leave(e);
        // b drives it, then out: back to a, c with it
        at(&mut w, b, 10.0, 0.0, false);
        act(&mut w, b, ClientMsg::Drive { to: a, state: proto::DRIVE_BACK, car: "steppe".into(), paint: "#112233".into(), data: "{}".into() }).unwrap();
        let got = events(&mut ra);
        assert!(got.iter().any(|e| e["t"] == "drive" && e["sid"] == b && e["to"] == a && e["state"] == 3), "{got:?}");
        assert!(got.iter().any(|e| e["t"] == "seat" && e["sid"] == c && e["to"] == a), "{got:?}");
        assert!(w.drives.is_empty());
        assert!(act(&mut w, b, ClientMsg::Drive { to: a, state: proto::DRIVE_BACK, car: String::new(), paint: String::new(), data: String::new() }).is_err());
        // a drives, d sits in it and asks; a says yes: d at the wheel, a in d's seat, c in d's car
        act(&mut w, c, ClientMsg::Seat { to: 0, seat: 0 }).unwrap();
        at(&mut w, a, 0.0, 0.0, false);
        act(&mut w, d, ClientMsg::Seat { to: a, seat: 2 }).unwrap();
        act(&mut w, c, ClientMsg::Seat { to: a, seat: 1 }).unwrap();
        let _ = (events(&mut ra), events(&mut rb), events(&mut rd));
        act(&mut w, d, ClientMsg::Drive { to: a, state: proto::DRIVE_ASK, car: String::new(), paint: String::new(), data: String::new() }).unwrap();
        assert!(events(&mut ra).iter().any(|e| e["t"] == "drive" && e["sid"] == d && e["state"] == 4));
        assert!(!events(&mut rb).iter().any(|e| e["t"] == "drive"), "an ask is the driver's alone");
        act(&mut w, a, ClientMsg::Drive { to: d, state: proto::DRIVE_SWAP, car: "steppe".into(), paint: "#112233".into(), data: "{}".into() }).unwrap();
        assert_eq!(w.drives.get(&d).map(|b| b.owner), Some(a));
        assert_eq!(w.members[&a].seat, Some((d, 2)));
        assert_eq!(w.members[&c].seat, Some((d, 1)));
        assert_eq!(w.members[&d].seat, None);
        let got = events(&mut rb);
        assert!(got.iter().any(|e| e["t"] == "drive" && e["sid"] == a && e["to"] == d && e["state"] == 6));
        assert!(got.iter().any(|e| e["t"] == "seat" && e["sid"] == a && e["to"] == d && e["seat"] == 2));
        // a asks for it back, d says yes: a's own again — nobody borrows
        at(&mut w, d, 0.0, 0.0, false);
        on_foot(&mut w, a, 1.0, 0.0);
        act(&mut w, a, ClientMsg::Drive { to: d, state: proto::DRIVE_ASK, car: String::new(), paint: String::new(), data: String::new() }).unwrap();
        act(&mut w, d, ClientMsg::Drive { to: a, state: proto::DRIVE_SWAP, car: String::new(), paint: String::new(), data: "{}".into() }).unwrap();
        assert!(w.drives.is_empty());
        assert_eq!(w.members[&d].seat, Some((a, 2)));
        // (a borrower who leaves: the car back with its owner, where it stood)
        at(&mut w, a, 0.0, 0.0, false);
        act(&mut w, d, ClientMsg::Seat { to: 0, seat: 0 }).unwrap();
        act(&mut w, c, ClientMsg::Seat { to: 0, seat: 0 }).unwrap();
        w.handle(Cmd::Pose { sid: a, t: 0, ents: vec![foot, parked], at: Instant::now() });
        on_foot(&mut w, b, 2.0, 0.0);
        act(&mut w, b, take(a)).unwrap();
        at(&mut w, b, 55.0, 7.0, false);
        let _ = events(&mut ra);
        w.leave(b);
        let got = events(&mut ra);
        assert!(got.iter().any(|e| e["t"] == "drive" && e["sid"] == b && e["to"] == a && e["state"] == 3 && e["data"].as_str().is_some_and(|s| s.contains("\"x\":55"))), "{got:?}");
        assert!(w.drives.is_empty());
    }

    #[test]
    fn tow_ropes_between_cars() {
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (c, mut rc) = join(&mut w, "c");
        on_foot(&mut w, a, 0.0, 0.0);
        on_foot(&mut w, b, 10.0, 0.0);
        on_foot(&mut w, c, 0.0, 12.0);
        let hook = |to, point| ClientMsg::Rope { state: proto::RopeState::Hooked, to, point, len: 9.0, reel: false, x: 0.0, y: 0.0, z: 0.0 };
        // a hooks b's front left: b and c are told
        act(&mut w, a, hook(b, 0)).unwrap();
        for r in [&mut rb, &mut rc] {
            assert!(events(r).iter().any(|e| e["t"] == "rope" && e["sid"] == a && e["to"] == b && e["state"] == "hooked" && e["point"] == 0));
        }
        // one hook a point: c can't have the same one — the other front shackle, yes
        assert!(act(&mut w, c, hook(b, 0)).is_err());
        act(&mut w, c, hook(b, 1)).unwrap();
        // not your own car, nor a point a car hasn't
        assert!(act(&mut w, b, hook(b, 2)).is_err());
        assert!(act(&mut w, a, hook(c, 3)).is_err());
        // a newcomer is told both ropes
        let (_d, mut rd) = join(&mut w, "d");
        let ropes: Vec<_> = events(&mut rd).into_iter().filter(|e| e["t"] == "rope").collect();
        assert_eq!(ropes.len(), 2);
        // a reels in: told
        act(&mut w, a, ClientMsg::Rope { state: proto::RopeState::Hooked, to: b, point: 0, len: 6.5, reel: true, x: 0.0, y: 0.0, z: 0.0 }).unwrap();
        assert!(events(&mut rc).iter().any(|e| e["t"] == "rope" && e["sid"] == a && e["reel"] == true));
        // b leaves: both hooks come off b's car — back in a's and c's hands
        let _ = events(&mut ra);
        w.handle(Cmd::Leave { sid: b });
        let ev = events(&mut ra);
        assert!(ev.iter().any(|e| e["t"] == "rope" && e["sid"] == a && e["state"] == "hand"));
        assert!(ev.iter().any(|e| e["t"] == "rope" && e["sid"] == c && e["state"] == "hand"));
        // too far: a hook on a car 80 m off is refused
        let (e2, _re) = join(&mut w, "e");
        on_foot(&mut w, e2, 80.0, 80.0);
        assert!(act(&mut w, a, hook(e2, 2)).is_err());
    }

    #[test]
    fn the_hired_pilot() {
        // (docs/PLAN_pilot.md) a hires him by his plane: a keeps it, the others told; seats while he boards, by the
        // plane; three of them; another can't tell it; asked to land by one aboard; the keeper gone: one aboard keeps
        // it; a newcomer told; home: the seats emptied; hired again where it stands by anyone
        let mut w = world();
        w.info.rules.max_players = 8;
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (c, mut rc) = join(&mut w, "c");
        let (d, _rd) = join(&mut w, "d");
        let (e, _re) = join(&mut w, "e");
        for (i, p) in [a, b, c, d].into_iter().enumerate() { on_foot(&mut w, p, 5004.0, -1600.0 + i as f32); }
        on_foot(&mut w, e, 0.0, 0.0);
        let taxi = |state, x: f32, y: f32| ClientMsg::Taxi { state, phase: 1, x, y, z: -1600.0, course: 1.25, v: 30.0, vy: 2.0, pitch: 0.1, bank: -0.2, dest: 2, from: 1, bits: 5, left: 9 };
        assert!(act(&mut w, b, ClientMsg::Seat { to: proto::TAXI, seat: 1 }).unwrap_err().contains("no pilot"));
        assert!(act(&mut w, a, taxi(2, 5000.0, 140.0)).is_err());
        assert!(act(&mut w, e, taxi(1, 5000.0, 140.0)).unwrap_err().contains("far"));
        act(&mut w, a, taxi(1, 5000.0, 140.0)).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "taxi" && e["sid"] == a && e["state"] == 1 && e["dest"] == 2 && e["bits"] == 5 && e["left"] == 9));
        assert!(!events(&mut ra).iter().any(|e| e["t"] == "taxi"));
        assert!(act(&mut w, b, taxi(2, 5000.0, 140.0)).unwrap_err().contains("hired"));
        for (p, seat) in [(a, 1), (b, 2), (c, 3)] { act(&mut w, p, ClientMsg::Seat { to: proto::TAXI, seat }).unwrap(); }
        assert!(events(&mut rc).iter().any(|e| e["t"] == "seat" && e["sid"] == b && e["to"] == proto::TAXI && e["seat"] == 2));
        assert!(act(&mut w, d, ClientMsg::Seat { to: proto::TAXI, seat: 3 }).unwrap_err().contains("taken"));
        assert!(act(&mut w, d, ClientMsg::Seat { to: proto::TAXI, seat: 4 }).is_err());
        assert!(act(&mut w, e, ClientMsg::Seat { to: proto::TAXI, seat: 3 }).is_err());
        // off: nobody else boards; one aboard asks him to land — the keeper is told; one not aboard can't
        act(&mut w, a, taxi(2, 5200.0, 300.0)).unwrap();
        act(&mut w, c, ClientMsg::Seat { to: 0, seat: 0 }).unwrap();
        assert!(act(&mut w, d, ClientMsg::Seat { to: proto::TAXI, seat: 3 }).unwrap_err().contains("boarding"));
        events(&mut ra);
        act(&mut w, b, ClientMsg::TaxiAsk { what: 1 }).unwrap();
        assert!(events(&mut ra).iter().any(|e| e["t"] == "taxi_ask" && e["sid"] == b && e["what"] == 1));
        assert!(act(&mut w, d, ClientMsg::TaxiAsk { what: 1 }).is_err());
        assert!(act(&mut w, a, taxi(2, f32::NAN, 300.0)).is_err());
        assert!(act(&mut w, a, taxi(4, 0.0, 300.0)).is_err());
        // a newcomer is told it and who sits in it
        let (f, mut rf) = join(&mut w, "f");
        let got = events(&mut rf);
        assert!(got.iter().any(|e| e["t"] == "taxi" && e["sid"] == a && e["state"] == 2 && e["x"] == 5200.0));
        assert!(got.iter().any(|e| e["t"] == "seat" && e["sid"] == b && e["to"] == proto::TAXI));
        // its keeper gone: the one aboard keeps it — everyone told
        events(&mut rb);
        w.leave(a);
        assert!(events(&mut rb).iter().any(|e| e["t"] == "taxi" && e["sid"] == b && e["state"] == 2 && e["x"] == 5200.0));
        assert!(act(&mut w, f, taxi(2, 5300.0, 300.0)).is_err());
        // landed; hired again where it stands by another, stood by it
        act(&mut w, b, taxi(3, 100.0, 50.0)).unwrap();
        on_foot(&mut w, d, 104.0, -1600.0);
        act(&mut w, d, taxi(1, 100.0, 50.0)).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "taxi" && e["sid"] == d && e["state"] == 1));
        assert!(act(&mut w, b, taxi(2, 100.0, 50.0)).is_err());
        // its keeper alone in the room, back after a reconnect (no pose yet): theirs again, in the air as it was
        {
            let mut w2 = world();
            let (g, _rg) = join(&mut w2, "g");
            act(&mut w2, g, taxi(2, 5200.0, 300.0)).unwrap();
            act(&mut w2, g, ClientMsg::Seat { to: proto::TAXI, seat: 1 }).unwrap();
        }
        // home: the seats emptied, everyone told
        events(&mut rc);
        act(&mut w, d, taxi(0, 0.0, 0.0)).unwrap();
        let got = events(&mut rc);
        assert!(got.iter().any(|e| e["t"] == "taxi" && e["state"] == 0));
        assert!(got.iter().any(|e| e["t"] == "seat" && e["sid"] == b && e["to"] == 0));
        assert!(act(&mut w, b, ClientMsg::TaxiAsk { what: 1 }).is_err());
    }

    #[test]
    fn a_mark_is_shared() {
        // (2026-12-16) a's mark on the map: the others told, not a; a newcomer told; cleared (0): forgotten; bad refused
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (_b, mut rb) = join(&mut w, "b");
        act(&mut w, a, ClientMsg::Mark { on: 1, x: 120.5, z: -340.0 }).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "mark" && e["sid"] == a && e["on"] == 1 && e["x"] == 120.5 && e["z"] == -340.0));
        assert!(!events(&mut ra).iter().any(|e| e["t"] == "mark"));
        let (_c, mut rc) = join(&mut w, "c");
        assert!(events(&mut rc).iter().any(|e| e["t"] == "mark" && e["sid"] == a && e["x"] == 120.5));
        assert!(act(&mut w, a, ClientMsg::Mark { on: 2, x: 0.0, z: 0.0 }).is_err());
        assert!(act(&mut w, a, ClientMsg::Mark { on: 1, x: f32::NAN, z: 0.0 }).is_err());
        assert!(act(&mut w, a, ClientMsg::Mark { on: 1, x: 2.0e4, z: 0.0 }).is_err());
        act(&mut w, a, ClientMsg::Mark { on: 0, x: 0.0, z: 0.0 }).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "mark" && e["on"] == 0));
        let (_d, mut rd) = join(&mut w, "d");
        assert!(!events(&mut rd).iter().any(|e| e["t"] == "mark"));
    }

    #[test]
    fn hank_out() {
        // (docs/PLAN_hank.md) a's Hank: the others told, not a; a newcomer told; gone (0): forgotten; bad numbers refused
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (_b, mut rb) = join(&mut w, "b");
        on_foot(&mut w, a, 0.0, 0.0);
        let hank = |state, x: f32, v: f32| ClientMsg::Hank { state, x, z: 10.0, h: 0.5, v, wx: 1.0, wz: 2.0, wh: 0.0 };
        let _ = events(&mut ra);
        act(&mut w, a, hank(1, 300.0, 12.0)).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "hank" && e["sid"] == a && e["state"] == 1 && e["v"] == 12.0));
        assert!(!events(&mut ra).iter().any(|e| e["t"] == "hank"));
        act(&mut w, a, hank(3, 20.0, 0.0)).unwrap();
        let (_c, mut rc) = join(&mut w, "c");
        assert!(events(&mut rc).iter().any(|e| e["t"] == "hank" && e["sid"] == a && e["state"] == 3 && e["x"] == 20.0));
        assert!(act(&mut w, a, hank(4, 0.0, 0.0)).is_err());
        assert!(act(&mut w, a, hank(1, f32::NAN, 0.0)).is_err());
        assert!(act(&mut w, a, hank(1, 0.0, 90.0)).is_err());
        assert!(act(&mut w, a, hank(1, 5000.0, 10.0)).is_err());
        act(&mut w, a, hank(0, 0.0, 0.0)).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "hank" && e["state"] == 0));
        let (_d, mut rd) = join(&mut w, "d");
        assert!(!events(&mut rd).iter().any(|e| e["t"] == "hank"));
    }

    #[test]
    fn a_wreckers_lift() {
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (c, mut rc) = join(&mut w, "c");
        on_foot(&mut w, a, 0.0, 0.0);
        on_foot(&mut w, b, 6.0, 0.0);
        on_foot(&mut w, c, 0.0, 9.0);
        let lift = |state, to, car: &str| ClientMsg::Lift { state, to, end: 0, ext: 20, wing: 25, car: car.into(), paint: String::new() };
        // a's lift down, then under b's car and up: b and c told
        act(&mut w, a, lift(1, 0, "")).unwrap();
        act(&mut w, a, lift(2, b, "")).unwrap();
        for r in [&mut rb, &mut rc] {
            assert!(events(r).iter().any(|e| e["t"] == "lift" && e["sid"] == a && e["to"] == b && e["state"] == 2 && e["wing"] == 25));
        }
        // one lift a car: c can't take b's car too; nor its own; nor a car with a lift that isn't up, nor bad numbers
        assert!(act(&mut w, c, lift(2, b, "")).is_err());
        assert!(act(&mut w, c, lift(2, c, "")).is_err());
        assert!(act(&mut w, c, lift(1, a, "")).is_err());
        assert!(act(&mut w, c, ClientMsg::Lift { state: 3, to: 0, end: 0, ext: 0, wing: 0, car: String::new(), paint: String::new() }).is_err());
        assert!(act(&mut w, c, ClientMsg::Lift { state: 1, to: 0, end: 0, ext: 90, wing: 0, car: String::new(), paint: String::new() }).is_err());
        // c tows its own car: everyone draws it — a newcomer told both lifts
        act(&mut w, c, lift(2, 0, "sierra")).unwrap();
        let (_d, mut rd) = join(&mut w, "d");
        let lifts: Vec<_> = events(&mut rd).into_iter().filter(|e| e["t"] == "lift").collect();
        assert_eq!(lifts.len(), 2);
        assert!(lifts.iter().any(|e| e["sid"] == c && e["car"] == "sierra"));
        // b changes car: a's lift lets it down, told to all
        let _ = events(&mut ra);
        act(&mut w, b, ClientMsg::Ride { car: "boar".into(), paint: String::new() }).unwrap();
        assert!(events(&mut ra).iter().any(|e| e["t"] == "lift" && e["sid"] == a && e["to"] == 0 && e["state"] == 1));
        // a's up again under b's car; b leaves: let down
        act(&mut w, a, lift(2, b, "")).unwrap();
        let _ = events(&mut rc);
        w.handle(Cmd::Leave { sid: b });
        assert!(events(&mut rc).iter().any(|e| e["t"] == "lift" && e["sid"] == a && e["to"] == 0 && e["state"] == 1));
        // too far: a car 80 m off is refused
        let (e2, _re) = join(&mut w, "e");
        on_foot(&mut w, e2, 80.0, 80.0);
        assert!(act(&mut w, a, lift(2, e2, "")).is_err());
        // folded up: forgotten (a newcomer isn't told it)
        act(&mut w, a, lift(0, 0, "")).unwrap();
        assert!(w.members[&a].lift.is_none() && w.members[&c].lift.is_some());
    }

    #[test]
    fn a_shove_goes_to_the_shoved_alone() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (_c, mut rc) = join(&mut w, "c");
        on_foot(&mut w, a, 0.0, 0.0);
        let _ = (events(&mut rb), events(&mut rc));
        let shove = |to, x| ClientMsg::Shove { to, dvx: 2.5, dvz: -1.0, x, z: 1.0 };
        act(&mut w, a, shove(b, 2.0)).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "shove" && e["sid"] == a && e["dvx"] == 2.5 && e["x"] == 2.0));
        assert!(!events(&mut rc).iter().any(|e| e["t"] == "shove"));
        // (quietly dropped: far from the shover, not a number, too hard, oneself, nobody)
        for m in [shove(b, 90.0), ClientMsg::Shove { to: b, dvx: f32::NAN, dvz: 0.0, x: 0.0, z: 0.0 }, ClientMsg::Shove { to: b, dvx: 60.0, dvz: 0.0, x: 0.0, z: 0.0 }, shove(a, 0.0), shove(999, 0.0)] {
            act(&mut w, a, m).unwrap();
        }
        assert!(!events(&mut rb).iter().any(|e| e["t"] == "shove"));
        // (… and the shoved one far from the point: nobody is flung from across the room)
        on_foot(&mut w, b, 200.0, 0.0);
        let _ = events(&mut rb);
        act(&mut w, a, shove(b, 2.0)).unwrap();
        assert!(!events(&mut rb).iter().any(|e| e["t"] == "shove"));
        on_foot(&mut w, b, 6.0, 0.0);
        let _ = events(&mut rb);
        act(&mut w, a, shove(b, 2.0)).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "shove"));
    }

    #[test]
    fn the_pilot_jumps_and_one_aboard_takes_the_controls() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (c, _rc) = join(&mut w, "c");
        let (d, _rd) = join(&mut w, "d");
        let fly = |w: &mut World| {
            let plane = Entity::new(0, proto::KIND_PLANE, proto::FLAG_TELEPORT, [5000.0, 140.0, -1600.0], [0.0, 0.0, 0.0, 1.0]);
            w.handle(Cmd::Pose { sid: a, t: 0, ents: vec![plane], at: Instant::now() });
        };
        fly(&mut w);
        // TWO ABOARD: the other one, always
        on_foot(&mut w, b, 5004.0, -1600.0);
        act(&mut w, b, ClientMsg::Seat { to: a, seat: 1 }).unwrap();
        let _ = events(&mut rb);
        act(&mut w, a, ClientMsg::Pilot { to: 0 }).unwrap();
        let ev = events(&mut rb);
        assert!(ev.iter().any(|e| e["t"] == "pilot" && e["sid"] == a && e["to"] == b), "{ev:?}");
        assert_eq!(w.members[&b].seat, None, "the new pilot sits in no one's plane");
        // FOUR ABOARD: one of the three at random — the others into the new pilot's plane at the seats they had
        let mut picked = std::collections::HashSet::new();
        for _ in 0..40 {
            fly(&mut w);
            for (i, (p, seat)) in [(b, 1), (c, 2), (d, 3)].into_iter().enumerate() {
                on_foot(&mut w, p, 5004.0, -1600.0 + i as f32);
                act(&mut w, p, ClientMsg::Seat { to: a, seat }).unwrap();
            }
            let _ = events(&mut rb);
            act(&mut w, a, ClientMsg::Pilot { to: 0 }).unwrap();
            let ev = events(&mut rb);
            let to = ev.iter().find(|e| e["t"] == "pilot").map(|e| e["to"].as_u64().unwrap() as u32).unwrap();
            picked.insert(to);
            for (p, seat) in [(b, 1u8), (c, 2), (d, 3)] {
                let want = if p == to { None } else { Some((to, seat)) };
                assert_eq!(w.members[&p].seat, want, "{p} after {to} took the controls");
                assert!(ev.iter().any(|e| e["t"] == "seat" && e["sid"] == p), "everyone told where {p} sits");
            }
            for p in [b, c, d] { w.members.get_mut(&p).unwrap().seat = None; }
        }
        assert_eq!(picked.len(), 3, "at random among the three: {picked:?} over 40 jumps");
        // named: that one; nobody aboard: nothing
        for (p, seat) in [(b, 1), (c, 2)] { act(&mut w, p, ClientMsg::Seat { to: a, seat }).unwrap(); }
        let _ = events(&mut rb);
        act(&mut w, a, ClientMsg::Pilot { to: c }).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "pilot" && e["to"] == c));
        assert_eq!(w.members[&b].seat, Some((c, 1)));
        w.members.get_mut(&b).unwrap().seat = None;
        act(&mut w, a, ClientMsg::Pilot { to: 0 }).unwrap();
        assert!(!events(&mut rb).iter().any(|e| e["t"] == "pilot"));
        // THE PILOT DROPPED OUT in the air (their game gone): the same, by the server
        fly(&mut w);
        for (p, seat) in [(b, 1), (c, 2)] { on_foot(&mut w, p, 5004.0, -1600.0); act(&mut w, p, ClientMsg::Seat { to: a, seat }).unwrap(); }
        let _ = events(&mut rb);
        w.leave(a);
        let ev = events(&mut rb);
        let to = ev.iter().find(|e| e["t"] == "pilot").map(|e| e["to"].as_u64().unwrap() as u32);
        assert!(to == Some(b) || to == Some(c), "{ev:?}");
        let other = if to == Some(b) { c } else { b };
        assert_eq!(w.members[&other].seat.map(|s| s.0), to);
    }

    #[test]
    fn a_petrol_can_goes_to_its_car_alone() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (_c, mut rc) = join(&mut w, "c");
        on_foot(&mut w, a, 0.0, 0.0);
        on_foot(&mut w, b, 4.0, 0.0);
        let _ = (events(&mut rb), events(&mut rc));
        act(&mut w, a, ClientMsg::Fuel { to: b }).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "fuel" && e["sid"] == a && e["to"] == b));
        assert!(!events(&mut rc).iter().any(|e| e["t"] == "fuel"));
        // (quietly dropped: oneself, nobody, a car 60 m off)
        act(&mut w, a, ClientMsg::Fuel { to: a }).unwrap();
        act(&mut w, a, ClientMsg::Fuel { to: 999 }).unwrap();
        on_foot(&mut w, b, 60.0, 0.0);
        let _ = events(&mut rb);
        act(&mut w, a, ClientMsg::Fuel { to: b }).unwrap();
        assert!(!events(&mut rb).iter().any(|e| e["t"] == "fuel"));
    }

    #[test]
    fn passengers_in_anothers_car() {
        let mut w = world();
        w.info.rules.max_players = 8; // (more than a room holds now — four: what's tested here is not the room's size)
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (c, mut rc) = join(&mut w, "c");
        // a drives (the jeep at 0, 0); b and c on foot beside it
        w.handle(Cmd::Pose { sid: a, t: 0, ents: vec![Entity::new(0, 1, proto::FLAG_TELEPORT, [0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0])], at: Instant::now() });
        on_foot(&mut w, b, 3.0, 0.0);
        on_foot(&mut w, c, -3.0, 0.0);
        // b into a's front passenger seat: everyone told
        act(&mut w, b, ClientMsg::Seat { to: a, seat: 1 }).unwrap();
        for r in [&mut ra, &mut rc] {
            assert!(events(r).iter().any(|e| e["t"] == "seat" && e["sid"] == b && e["to"] == a && e["seat"] == 1));
        }
        // a seat holds one; not your own car; not a seat no car has
        assert!(act(&mut w, c, ClientMsg::Seat { to: a, seat: 1 }).is_err());
        assert!(act(&mut w, a, ClientMsg::Seat { to: a, seat: 2 }).is_err());
        assert!(act(&mut w, c, ClientMsg::Seat { to: a, seat: 4 }).is_err());
        act(&mut w, c, ClientMsg::Seat { to: a, seat: 2 }).unwrap();
        // a newcomer is told both
        let (_d, mut rd) = join(&mut w, "d");
        assert_eq!(events(&mut rd).iter().filter(|e| e["t"] == "seat").count(), 2);
        // too far: 60 m off, refused
        let (e2, _re) = join(&mut w, "e");
        on_foot(&mut w, e2, 60.0, 0.0);
        assert!(act(&mut w, e2, ClientMsg::Seat { to: a, seat: 3 }).is_err());
        // b gets out: told
        let _ = events(&mut rc);
        act(&mut w, b, ClientMsg::Seat { to: 0, seat: 0 }).unwrap();
        assert!(events(&mut rc).iter().any(|e| e["t"] == "seat" && e["sid"] == b && e["to"] == 0));
        // a changes cars: c is put out
        let _ = events(&mut rb);
        act(&mut w, a, ClientMsg::Ride { car: "steppe".into(), paint: String::new() }).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "seat" && e["sid"] == c && e["to"] == 0));
        // in again, then a leaves: c is out of a car that's gone
        act(&mut w, c, ClientMsg::Seat { to: a, seat: 3 }).unwrap();
        let _ = events(&mut rb);
        w.handle(Cmd::Leave { sid: a });
        assert!(events(&mut rb).iter().any(|e| e["t"] == "seat" && e["sid"] == c && e["to"] == 0));
    }

    #[test]
    fn the_sky_is_the_worlds() {
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let sky_of = |evs: &[serde_json::Value]| evs.iter().rev().find(|e| e["t"] == "sky").cloned();
        assert!(sky_of(&events(&mut ra)).is_some(), "told the sky on joining");
        // a rests until sunrise and waits out the weather: everyone hears it — a newcomer too
        let (_b, mut rb) = join(&mut w, "b");
        let _ = events(&mut ra);
        act(&mut w, a, ClientMsg::Sky { hour: Some(6.5), weather: proto::SkySet::Keep, wait: true }).unwrap();
        for r in [&mut ra, &mut rb] {
            let s = sky_of(&events(r)).expect("told the change");
            assert!((s["hour"].as_f64().unwrap() - 6.5).abs() < 1e-4 && s["rain"] == 0.0, "{s}");
        }
        act(&mut w, a, ClientMsg::Sky { hour: None, weather: proto::SkySet::Rain, wait: false }).unwrap();
        let (_c, mut rc) = join(&mut w, "c");
        let s = sky_of(&events(&mut rc)).unwrap();
        assert_eq!(s["weather"], "rain");
        assert!(act(&mut w, a, ClientMsg::Sky { hour: Some(f32::NAN), weather: proto::SkySet::Keep, wait: false }).is_err());
        // and it is told again every SKY_EVERY ticks, so no game's clock wanders
        let _ = events(&mut rb);
        for _ in 0..sky::SKY_EVERY {
            w.send_poses();
        }
        assert!(sky_of(&events(&mut rb)).is_some());
        // only THE HOST sets it (GTA Online's): b is a guest — refused, nothing told
        assert!(act(&mut w, _b, ClientMsg::Sky { hour: Some(3.0), weather: proto::SkySet::Keep, wait: false }).is_err());
        assert!(sky_of(&events(&mut ra)).is_none_or(|s| (s["hour"].as_f64().unwrap() - 3.0).abs() > 0.5));
    }

    #[test]
    fn the_host_is_the_owner_or_the_longest_in() {
        let mut w = world();
        let host_of = |evs: &[serde_json::Value]| evs.iter().rev().find(|e| e["t"] == "host").map(|e| e["sid"].as_u64().unwrap() as u32);
        // b and c come before the owner: b hosts (in longest), c is told so
        let (b, mut rb) = join(&mut w, "b");
        assert_eq!(host_of(&events(&mut rb)), Some(b));
        let (c, mut rc) = join(&mut w, "c");
        assert_eq!(host_of(&events(&mut rc)), Some(b), "a newcomer is told who hosts");
        // the owner comes: theirs — everyone told
        let (a, mut ra) = join(&mut w, "a");
        assert_eq!(host_of(&events(&mut ra)), Some(a));
        assert_eq!(host_of(&events(&mut rc)), Some(a));
        assert!(act(&mut w, b, ClientMsg::Sky { hour: Some(9.0), weather: proto::SkySet::Keep, wait: false }).is_err());
        act(&mut w, a, ClientMsg::Sky { hour: Some(9.0), weather: proto::SkySet::Keep, wait: false }).unwrap();
        // the owner goes: b (in longest) again; b goes: c
        w.handle(Cmd::Leave { sid: a });
        assert_eq!(host_of(&events(&mut rc)), Some(b));
        w.handle(Cmd::Leave { sid: b });
        assert_eq!(host_of(&events(&mut rc)), Some(c));
        act(&mut w, c, ClientMsg::Sky { hour: None, weather: proto::SkySet::Rain, wait: false }).unwrap();
    }

    #[test]
    fn the_daily_crate_one_a_room_one_a_player() {
        // (docs/CRATE.md) A, far off, is refused; at it, takes it — everyone told; B, at it, refused (taken here); a
        // newcomer told who took it; another day, B takes it; the same player in another room the same day: refused
        // (the hub's book is shared); C there, the same day: theirs (another room's crate)
        let spec = crate_spec();
        let today = crate_day(now_ms());
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let _ = (names(&mut ra), names(&mut rb));
        at(&mut w, a, spec.x + 300.0, spec.z, false);
        assert!(act(&mut w, a, ClientMsg::Crate { day: today }).is_err());
        at(&mut w, a, spec.x + 2.0, spec.z, false);
        assert!(act(&mut w, a, ClientMsg::Crate { day: today + 1 }).is_err(), "another day than the server's");
        act(&mut w, a, ClientMsg::Crate { day: today }).unwrap();
        let got = events(&mut rb);
        assert!(got.iter().any(|e| e["t"] == "crate" && e["sid"] == a && e["day"] == today && e["name"] == "A"), "{got:?}");
        at(&mut w, b, spec.x, spec.z + 1.0, false);
        assert!(act(&mut w, b, ClientMsg::Crate { day: today }).is_err(), "one a room a day");
        let (_c, mut rc) = join(&mut w, "c");
        let got = events(&mut rc);
        assert!(got.iter().any(|e| e["t"] == "crate" && e["sid"] == a), "a newcomer told: {got:?}");
        // another room sharing the hub's book: A again the same day — refused; C — theirs
        let mut w2 = world();
        w2.crates = w.crates.clone();
        let (a2, _r) = join(&mut w2, "a");
        let (c2, _r2) = join(&mut w2, "c");
        at(&mut w2, a2, spec.x, spec.z, false);
        at(&mut w2, c2, spec.x, spec.z, false);
        assert!(w2.take_crate(a2, today, today).is_err(), "one a player a day, any room");
        w2.take_crate(c2, today, today).unwrap();
        // the next day: there again — B's
        w.take_crate(b, today + 1, today + 1).unwrap();
    }

    #[test]
    fn everyone_in_any_garage() {
        // A drives into garage 410: everyone told; B too, into the same one (2026-12-04 — anyone in any garage at once);
        // A again into theirs: nothing told; a newcomer told both; A out: told (shop 0); B into another: told that one;
        // B gone from the room: out of it — told
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let _ = (names(&mut ra), names(&mut rb));
        act(&mut w, a, ClientMsg::Garage { shop: 410, going_in: true }).unwrap();
        let got = events(&mut rb);
        assert!(got.iter().any(|e| e["t"] == "garage" && e["shop"] == 410 && e["sid"] == a), "{got:?}");
        let _ = names(&mut ra);
        act(&mut w, b, ClientMsg::Garage { shop: 410, going_in: true }).unwrap();
        let got = events(&mut ra);
        assert!(got.iter().any(|e| e["t"] == "garage" && e["shop"] == 410 && e["sid"] == b), "{got:?}");
        let _ = names(&mut rb);
        // (B's word to leave a garage they aren't in changes nothing)
        act(&mut w, b, ClientMsg::Garage { shop: 411, going_in: false }).unwrap();
        assert!(!names(&mut ra).iter().any(|g| g == "garage"));
        // (A again into theirs: fine, nothing told)
        act(&mut w, a, ClientMsg::Garage { shop: 410, going_in: true }).unwrap();
        assert!(!names(&mut rb).iter().any(|g| g == "garage"));
        // a newcomer is told both
        let (_c, mut rc) = join(&mut w, "c");
        let got = events(&mut rc);
        assert_eq!(got.iter().filter(|e| e["t"] == "garage" && e["shop"] == 410).count(), 2, "{got:?}");
        // A done: out
        act(&mut w, a, ClientMsg::Garage { shop: 410, going_in: false }).unwrap();
        let got = events(&mut rb);
        assert!(got.iter().any(|e| e["t"] == "garage" && e["shop"] == 0 && e["sid"] == a), "{got:?}");
        // B into 411: in that one now
        act(&mut w, b, ClientMsg::Garage { shop: 411, going_in: true }).unwrap();
        let got = events(&mut ra);
        assert!(got.iter().any(|e| e["t"] == "garage" && e["shop"] == 411 && e["sid"] == b), "{got:?}");
        // B gone: out
        w.handle(Cmd::Leave { sid: b });
        let got = events(&mut ra);
        assert!(got.iter().any(|e| e["t"] == "garage" && e["shop"] == 0 && e["sid"] == b), "{got:?}");
        assert!(act(&mut w, a, ClientMsg::Garage { shop: 2_000_000, going_in: true }).is_err());
        assert!(act(&mut w, a, ClientMsg::Garage { shop: 0, going_in: true }).is_err());
    }

    #[test]
    fn a_planes_damage_is_relayed_and_told_to_newcomers() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        let (_b, mut rb) = join(&mut w, "b");
        let _ = names(&mut rb);
        act(&mut w, a, ClientMsg::Pdmg { parts: 0b101 }).unwrap();
        let got = events(&mut rb);
        assert!(got.iter().any(|e| e["t"] == "pdmg" && e["sid"] == a && e["parts"] == 5), "{got:?}");
        // (the same again: not told twice; a bit past the mask: refused)
        act(&mut w, a, ClientMsg::Pdmg { parts: 0b101 }).unwrap();
        assert!(!names(&mut rb).iter().any(|g| g == "pdmg"));
        assert!(act(&mut w, a, ClientMsg::Pdmg { parts: 1 << 20 }).is_err());
        // C comes: told A's broken plane; whole again — the next newcomer isn't
        let (_c, mut rc) = join(&mut w, "c");
        assert!(names(&mut rc).iter().any(|g| g == "pdmg"));
        act(&mut w, a, ClientMsg::Pdmg { parts: 0 }).unwrap();
        let (_d, mut rd) = join(&mut w, "d");
        assert!(!names(&mut rd).iter().any(|g| g == "pdmg"));
    }

    #[test]
    fn a_newcomer_is_told_and_health_survives_a_reload() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        let (b, _rb) = join(&mut w, "b");
        on_foot(&mut w, a, 0.0, 0.0);
        on_foot(&mut w, b, 20.0, 0.0);
        act(&mut w, a, ClientMsg::Ride { car: "steppe".into(), paint: String::new() }).unwrap();
        act(&mut w, a, ClientMsg::Dent { px: 0.5, py: 0.5, pz: -2.0, dx: 0.0, dy: 0.0, dz: 1.0, dv: 12.0, kind: proto::DentKind::Crash }).unwrap();
        act(&mut w, a, ClientMsg::Arm { weapon: Weapon::Pistol }).unwrap();
        w.tick = 10;
        act(&mut w, a, ClientMsg::Shot { weapon: Weapon::Pistol, x: 0.0, y: 1.5, z: 0.0, dx: 1.0, dy: 0.0, dz: 0.0 }).unwrap();
        act(&mut w, a, ClientMsg::Hit { sid: b, weapon: Weapon::Pistol, zone: Zone::Body, dist: 20.0 }).unwrap();
        let hp = w.members[&b].fight.hp;
        assert!(hp < 100.0);
        // C comes: told A's car, its dent, A's pistol, B's health
        let (_c, mut rc) = join(&mut w, "c");
        let got = names(&mut rc);
        for want in ["welcome", "ride", "dent", "armed", "health"] {
            assert!(got.iter().any(|g| g == want), "the newcomer is told {want}: {got:?}");
        }
        // B reloads: back as hurt as they were (not whole), and told so
        w.handle(Cmd::Leave { sid: b });
        let (b2, mut rb2) = join(&mut w, "b");
        assert_eq!(w.members[&b2].fight.hp, hp);
        assert!(names(&mut rb2).iter().any(|g| g == "health"));
        // a new car: whole again — nobody joining after is told the old one's dents
        act(&mut w, a, ClientMsg::Ride { car: "fortyfive".into(), paint: "#2f7fb8".into() }).unwrap();
        let (_d, mut rd) = join(&mut w, "d");
        assert!(!names(&mut rd).iter().any(|g| g == "dent"));
    }

    /// A stump saved under the old numbering (2026-12-02: the cave removed, the map's tree numbers after it moved): the
    /// tree that has that number now, standing well away from it, is cut — the stale stump goes back.
    #[test]
    fn stale_stump_number() {
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        at(&mut w, a, 150.0, 100.0, false);
        act(&mut w, a, ClientMsg::CutTree { tree: 9, x: 152.0, z: 100.0, h: 12.0 }).unwrap();
        // (the same tree again, a hand's breadth off: refused)
        assert!(act(&mut w, a, ClientMsg::CutTree { tree: 9, x: 152.4, z: 100.3, h: 12.0 }).is_err());
        // (number 9 now stands 6 m away: the old stump goes, this one is cut)
        names(&mut ra);
        act(&mut w, a, ClientMsg::CutTree { tree: 9, x: 146.0, z: 100.0, h: 12.0 }).unwrap();
        let ev = names(&mut ra);
        assert!(ev.contains(&"tree_back".to_string()) && ev.contains(&"tree_cut".to_string()), "{ev:?}");
        assert_eq!(w.stumps.len(), 1);
        assert!((w.stumps[&9].x - 146.0).abs() < 1e-3);
    }

    #[test]
    fn gather_build_guard_raid() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        let (b, _rb) = join(&mut w, "b");
        at(&mut w, a, 100.0, 100.0, true);
        act(&mut w, a, ClientMsg::Claim { x: 100.0, z: 100.0, r: 20.0 }).unwrap();
        let cid = w.claims.keys().next().unwrap().clone();
        assert!(w.guards[&cid], "the owner is inside");
        // a second claim, an overlapping one
        assert!(act(&mut w, a, ClientMsg::Claim { x: 300.0, z: 100.0, r: 20.0 }).is_err());
        at(&mut w, b, 120.0, 120.0, false);
        assert!(act(&mut w, b, ClientMsg::Claim { x: 120.0, z: 120.0, r: 20.0 }).unwrap_err().contains("too close"));
        // fell a tree outside, load the logs into the trailer, stock the claim, build
        at(&mut w, a, 150.0, 100.0, true);
        act(&mut w, a, ClientMsg::CutTree { tree: 7, x: 152.0, z: 100.0, h: 20.0 }).unwrap();
        assert!(act(&mut w, a, ClientMsg::CutTree { tree: 7, x: 152.0, z: 100.0, h: 20.0 }).is_err());
        let did = w.drops.keys().next().unwrap().clone();
        assert_eq!(w.drops[&did].qty, 5);
        act(&mut w, a, ClientMsg::Pick { drop: did.clone(), to: Store::Trailer }).unwrap();
        assert_eq!(w.invs["a"].trailer.wood, 5);
        assert!(w.drops.is_empty());
        at(&mut w, a, 100.0, 100.0, true);
        act(&mut w, a, ClientMsg::Deposit { claim: cid.clone(), from: Store::Trailer, bag: Bag::new(5, 0, 0) }).unwrap();
        act(&mut w, a, ClientMsg::Place { kind: "wall_log".into(), x: 102.0, y: 0.0, z: 100.0, rot: 0.0, variant: 0 }).unwrap();
        assert_eq!(w.claims[&cid].stock.wood, 1);
        assert!(act(&mut w, a, ClientMsg::Place { kind: "wall_log".into(), x: 102.0, y: 0.0, z: 104.0, rot: 0.0, variant: 0 }).unwrap_err().contains("3 wood"));
        // b can't build on a's land, and can't take while a is home
        at(&mut w, b, 110.0, 100.0, false);
        assert!(act(&mut w, b, ClientMsg::Place { kind: "bench".into(), x: 102.0, y: 0.0, z: 100.0, rot: 0.0, variant: 0 }).is_err());
        assert!(act(&mut w, b, ClientMsg::Take { claim: cid.clone(), to: Store::Carry, bag: Bag::new(1, 0, 0) }).unwrap_err().contains("guarded"));
        // a drives off: the land is open
        at(&mut w, a, 600.0, 600.0, true);
        assert!(!w.guards[&cid]);
        act(&mut w, b, ClientMsg::Take { claim: cid.clone(), to: Store::Carry, bag: Bag::new(1, 0, 0) }).unwrap();
        assert_eq!(w.invs["b"].carry.wood, 1);
        assert_eq!(w.claims[&cid].stock.wood, 0);
        // a leaves the game: still open (offline_guard off) — with it on, guarded
        w.handle(Cmd::Leave { sid: a });
        assert!(!w.guards[&cid]);
        w.info.rules.offline_guard = true;
        w.refresh_guards(None);
        assert!(w.guards[&cid]);
    }

    #[test]
    fn ground_edits_stay_in_the_claim() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        at(&mut w, a, 0.0, 0.0, false);
        act(&mut w, a, ClientMsg::Claim { x: 0.0, z: 0.0, r: 16.0 }).unwrap();
        let cid = w.claims.keys().next().unwrap().clone();
        act(&mut w, a, ClientMsg::Shape { op: ShapeOp::Raise, x: 14.0, z: 0.0, r: 6.0, strength: 1.0, y: None }).unwrap();
        let cells = &w.cells[&cid];
        assert!(!cells.is_empty());
        for &(i, j) in cells.keys() {
            let (x, z) = w.ground.cell_pos(i, j);
            assert!(x.hypot(z) <= 16.0, "cell outside the claim at {x},{z}");
        }
        assert!((w.edit_at(&cid, 14.0, 0.0) - 1.0).abs() < 0.01);
        act(&mut w, a, ClientMsg::Shape { op: ShapeOp::Flatten, x: 14.0, z: 0.0, r: 6.0, strength: 1.0, y: Some(0.0) }).unwrap();
        assert!(w.edit_at(&cid, 14.0, 0.0).abs() < 0.01);
        assert!(act(&mut w, a, ClientMsg::Shape { op: ShapeOp::Raise, x: 40.0, z: 0.0, r: 6.0, strength: 1.0, y: None }).is_err());
        act(&mut w, a, ClientMsg::Pond { x: 0.0, z: 0.0, r: 6.0, depth: 2.0 }).unwrap();
        let p = w.ponds.values().next().unwrap();
        // (flat ground: the water 25 cm under the rim, the bowl's bottom its depth under that)
        assert!((p.level + 0.25).abs() < 0.01, "the waterline");
        assert!((w.edit_at(&cid, 0.0, 0.0) - (p.level - 2.0)).abs() < 0.01, "the bowl's bottom");
    }

    /// The events `rx` got since last asked, as JSON.
    fn events(rx: &mut mpsc::Receiver<Out>) -> Vec<serde_json::Value> {
        let mut out = vec![];
        while let Ok(o) = rx.try_recv() {
            if let Out::Event(b) = o {
                out.push(wire::decode_ev(&b).expect("an event"));
            }
        }
        out
    }

    #[test]
    fn a_shoots_b_down_and_b_gets_up() {
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        on_foot(&mut w, a, 0.0, 0.0);
        on_foot(&mut w, b, 30.0, 0.0);
        let shot = |weapon| ClientMsg::Shot { weapon, x: 0.0, y: 1.5, z: 0.0, dx: 1.0, dy: 0.0, dz: 0.0 };
        let hit = |zone, dist| ClientMsg::Hit { sid: b, weapon: Weapon::Pistol, zone, dist };
        // nothing in the hands: no shot, no hit
        assert!(act(&mut w, a, shot(Weapon::Pistol)).is_err());
        assert!(act(&mut w, a, hit(Zone::Body, 30.0)).is_err());
        act(&mut w, a, ClientMsg::Arm { weapon: Weapon::Pistol }).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "armed" && e["sid"] == a && e["weapon"] == "pistol"), "b sees the pistol");
        // a newcomer hears what a holds
        let (c, mut rc) = join(&mut w, "c");
        assert!(events(&mut rc).iter().any(|e| e["t"] == "armed" && e["sid"] == a));
        // a hit says b was 80 m off — b's pose is 30 m away: refused
        w.tick = 10;
        act(&mut w, a, shot(Weapon::Pistol)).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "shot" && e["sid"] == a), "b sees the shot");
        assert!(act(&mut w, a, hit(Zone::Body, 80.0)).is_err());
        // shots to the head, a pistol's rate apart, until b is down
        let mut hp = 100.0f32;
        for k in 0..10 {
            w.tick = 20 + k * 3;
            act(&mut w, a, shot(Weapon::Pistol)).unwrap();
            act(&mut w, a, hit(Zone::Head, 30.0)).unwrap();
            let ev = events(&mut rb);
            let h = ev.iter().find(|e| e["t"] == "health").expect("health");
            assert!(h["hp"].as_f64().unwrap() < hp as f64);
            hp = h["hp"].as_f64().unwrap() as f32;
            if hp <= 0.0 {
                assert!(ev.iter().any(|e| e["t"] == "down" && e["sid"] == b && e["by"] == a && e["by_name"] == "A"));
                break;
            }
        }
        assert_eq!(hp, 0.0, "down at last");
        let at = w.tick;
        // down: not hit again, can't shoot
        w.tick += 3;
        act(&mut w, a, shot(Weapon::Pistol)).unwrap();
        assert!(act(&mut w, a, hit(Zone::Body, 30.0)).unwrap_err().contains("down"));
        act(&mut w, b, ClientMsg::Arm { weapon: Weapon::Ak47 }).unwrap();
        assert!(act(&mut w, b, shot(Weapon::Ak47)).is_err());
        // 5 s later: up, whole
        w.tick = at + weapons::DOWN_TICKS - 2; // (send_poses moves the clock on a tick first)
        w.send_poses();
        assert!(!events(&mut ra).iter().any(|e| e["t"] == "up"));
        w.send_poses();
        assert!(events(&mut ra).iter().any(|e| e["t"] == "up" && e["sid"] == b));
        assert_eq!(w.members[&b].fight.hp, 100.0);
        // in a car: no hit
        w.handle(Cmd::Pose { sid: b, t: 0, ents: vec![Entity::new(0, 1, 0, [30.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0])], at: Instant::now() });
        w.tick += 5;
        act(&mut w, a, shot(Weapon::Pistol)).unwrap();
        assert!(act(&mut w, a, hit(Zone::Body, 30.0)).unwrap_err().contains("on foot"));
        let _ = c;
    }

    #[test]
    fn the_host_kicks_in_a_session_of_their_own() {
        // (an invite-only session: `world()` — its owner is "a")
        let mut w = world();
        let (b, mut rb) = join(&mut w, "b");
        let (a, _ra) = join(&mut w, "a");
        let (c, mut rc) = join(&mut w, "c");
        // a guest can't; the host can — at once, no vote
        assert!(act(&mut w, b, ClientMsg::Kick { sid: c }).unwrap_err().contains("host"));
        act(&mut w, a, ClientMsg::Kick { sid: c }).unwrap();
        assert!(!w.members.contains_key(&c));
        let mut closed = false;
        while let Ok(o) = rc.try_recv() {
            if let Out::Close(why) = o {
                closed = why.contains("kicked");
            }
        }
        assert!(closed, "the kicked are told why");
        assert!(events(&mut rb).iter().any(|e| e["t"] == "notice" && e["text"] == "C was kicked by the host"));
        // not let back in
        let (tx, _rx) = mpsc::channel(8);
        let (rtx, mut rrx) = oneshot::channel();
        w.handle(Cmd::Join { pid: "c".into(), name: "C".into(), feats: Feats::default(), tx, reply: rtx });
        assert!(rrx.try_recv().unwrap().unwrap_err().contains("kicked"));
        // typed chat in a session of your own: read — a bad word starred out
        act(&mut w, a, ClientMsg::Chat { text: "what the fuck, wait".into() }).unwrap();
        assert!(events(&mut rb).iter().any(|e| e["t"] == "chat" && e["text"] == "what the ***, wait"));
    }

    #[test]
    fn a_vote_needs_more_than_half_of_the_others() {
        let mut w = world();
        w.info.rules.max_players = 8; // (more than a room holds now — four: what's tested here is not the room's size)
        w.info.visibility = "public".into();
        let sids: Vec<(u32, mpsc::Receiver<Out>)> = (0..6).map(|k| join(&mut w, &format!("p{k}"))).collect();
        let s = |k: usize| sids[k].0;
        // six in: five others — three must vote. Two do: still in; one of the two again: still two (a vote counts once)
        act(&mut w, s(0), ClientMsg::Kick { sid: s(5) }).unwrap();
        act(&mut w, s(1), ClientMsg::Kick { sid: s(5) }).unwrap();
        act(&mut w, s(1), ClientMsg::Kick { sid: s(5) }).unwrap();
        assert!(w.members.contains_key(&s(5)));
        // a voter leaves: their vote goes with them
        w.handle(Cmd::Leave { sid: s(1) });
        act(&mut w, s(2), ClientMsg::Kick { sid: s(5) }).unwrap();
        assert!(w.members.contains_key(&s(5)), "two votes of the three needed");
        act(&mut w, s(3), ClientMsg::Kick { sid: s(5) }).unwrap();
        assert!(!w.members.contains_key(&s(5)), "three of four others: out");
        // two alone: neither can put the other out (two votes are always needed)
        let mut w = world();
        w.info.visibility = "public".into();
        let (a, _ra) = join(&mut w, "a");
        let (b, _rb) = join(&mut w, "b");
        act(&mut w, a, ClientMsg::Kick { sid: b }).unwrap();
        assert!(w.members.contains_key(&b));
    }

    #[test]
    fn the_crews_one_survey_note() {
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        // (told the crew's survey on joining: a 64-cell grid on the flat 4 km box, nothing explored yet)
        let first = events(&mut ra).into_iter().find(|e| e["t"] == "survey").expect("told on joining");
        assert_eq!(first["side"], 64);
        assert!(first["runs"].as_array().unwrap().is_empty());
        let half = w.ground.half();
        let cell_at = |x: f32, z: f32| (((z + half) / 64.0) as u32) * 64 + ((x + half) / 64.0) as u32;
        // a explores three cells where they are — and claims one 2 km off, and one outside the grid: those are dropped
        at(&mut w, a, 100.0, 100.0, false);
        let near = [cell_at(100.0, 100.0), cell_at(164.0, 100.0), cell_at(100.0, 36.0)];
        let _ = events(&mut rb);
        act(&mut w, a, ClientMsg::Seen { cells: vec![near[0], near[1], near[2], cell_at(1900.0, -1900.0), 99_999] }).unwrap();
        let told = events(&mut rb).into_iter().find(|e| e["t"] == "seen").expect("b is told");
        assert_eq!(told["sid"], a);
        assert_eq!(told["cells"], serde_json::json!(near));
        assert!(!events(&mut ra).iter().any(|e| e["t"] == "seen"), "not told back to who explored it");
        assert_eq!(w.crew.explored(), 3);
        // the same cells again, by b standing there too: nothing new, nobody told
        at(&mut w, b, 100.0, 100.0, false);
        act(&mut w, b, ClientMsg::Seen { cells: near.to_vec() }).unwrap();
        assert!(!events(&mut ra).iter().any(|e| e["t"] == "seen"));
        // a place found and a region surveyed: told to the others once, kept
        act(&mut w, a, ClientMsg::Unlock { what: 1, id: 413 }).unwrap();
        act(&mut w, b, ClientMsg::Unlock { what: 1, id: 413 }).unwrap();
        act(&mut w, b, ClientMsg::Unlock { what: 0, id: 2 }).unwrap();
        assert_eq!(events(&mut rb).iter().filter(|e| e["t"] == "unlock").count(), 1, "b hears a's find");
        let heard: Vec<_> = events(&mut ra).into_iter().filter(|e| e["t"] == "unlock").collect();
        assert_eq!(heard.len(), 1, "a hears b's region — not b's find of what the crew had: {heard:?}");
        assert_eq!((heard[0]["what"].as_u64(), heard[0]["id"].as_u64()), (Some(0), Some(2)));
        // a late joiner is told all of it
        let (_c, mut rc) = join(&mut w, "c");
        let s = events(&mut rc).into_iter().find(|e| e["t"] == "survey").unwrap();
        assert_eq!(s["found"], serde_json::json!([413]));
        assert_eq!(s["regions"], serde_json::json!([2]));
        let mut back = Crew::new(half);
        back.set_runs(&s["runs"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap() as u32).collect::<Vec<_>>());
        assert!(near.iter().all(|q| back.has(*q)) && back.explored() == 3, "the runs carry the cells");
        // the runs: every pattern comes back as it went
        let mut c = Crew::new(half);
        for q in [0, 1, 2, 63, 64, 1000, 4094, 4095] {
            c.see(q);
        }
        let mut d = Crew::new(half);
        d.set_runs(&c.runs());
        assert!((0..4096).all(|q| c.has(q) == d.has(q)));
        assert_eq!(c.runs().iter().sum::<u32>(), 4096, "to the last cell when the last is explored");
    }

    #[test]
    fn the_old_survey_carried_into_the_whole_country() {
        // (2026-12-02: the crew's survey grid widened from the box (2 048) to the played land (6 144) — a room's kept
        //  cells come across where they lay)
        let mut old = Crew::new(2048.0);
        for q in [0, 1, 65, 2080, 4095] {
            old.see(q);
        }
        let mut new = Crew::new(6144.0);
        assert_eq!(new.side, 192);
        new.carry_from_box(&old.runs(), 2048.0, 6144.0);
        assert_eq!(new.explored(), 5);
        for q in [0u32, 1, 65, 2080, 4095] {
            let (x, z) = old.middle(q, 2048.0);
            let (i, j) = (((x + 6144.0) / proto::SURVEY_CELL) as u32, ((z + 6144.0) / proto::SURVEY_CELL) as u32);
            assert!(new.has(j * 192 + i), "cell {q} at {x}, {z} carried");
            assert_eq!(new.middle(j * 192 + i, 6144.0), (x, z));
        }
    }

    #[test]
    fn a_host_calls_an_event_and_the_room_runs_it() {
        use crate::events::{Phase, Pick, specs};
        let mut w = world();
        let (b, mut rb) = join(&mut w, "b");
        let (a, mut ra) = join(&mut w, "a");
        // only the host (the owner, "a"), and only with two in; a public room calls its own
        assert!(act(&mut w, b, ClientMsg::Call { kind: Pick::King }).unwrap_err().contains("host"));
        act(&mut w, a, ClientMsg::Call { kind: Pick::King }).unwrap();
        assert!(act(&mut w, a, ClientMsg::Call { kind: Pick::Race }).unwrap_err().contains("already"));
        let ev = events(&mut rb).into_iter().rev().find(|e| e["t"] == "event").expect("everyone is told");
        assert_eq!((ev["kind"].as_str(), ev["phase"].as_str(), ev["left"].as_u64()), (Some("king"), Some("call"), Some(specs().rules.call_ticks as u64)));
        let (id, course) = (ev["id"].as_u64().unwrap() as u32, ev["course"].as_u64().unwrap() as usize);
        let st = specs().courses.king[course].start;
        // "I'm in" from 80 m off: no; from the ring: yes — and everyone's told who's in
        at(&mut w, a, st[0] + 80.0, st[1], false);
        assert!(act(&mut w, a, ClientMsg::Enter { event: id }).unwrap_err().contains("ring"));
        at(&mut w, a, st[0], st[1], false);
        at(&mut w, b, st[0] + 4.0, st[1], false);
        act(&mut w, a, ClientMsg::Enter { event: id }).unwrap();
        act(&mut w, b, ClientMsg::Enter { event: id }).unwrap();
        let ev = events(&mut ra).into_iter().rev().find(|e| e["t"] == "event").unwrap();
        assert_eq!(ev["entrants"].as_array().unwrap().len(), 2);
        // both in: 3 s, the count's 5 s, and it runs — a newcomer is told where it stands
        for _ in 0..(1 + specs().rules.all_in_ticks + specs().rules.count_ticks) {
            w.send_poses();
        }
        assert_eq!(w.events.now.as_ref().unwrap().phase, Phase::Run);
        let (_c, mut rc) = join(&mut w, "c");
        let told = events(&mut rc).into_iter().find(|e| e["t"] == "event").expect("a newcomer is told the event");
        assert_eq!(told["phase"], "run");
        // a hold the top for a second: the standings come, a's time runs
        let top = specs().courses.king[course].top;
        at(&mut w, a, top[0], top[1], false);
        let _ = events(&mut rb);
        for _ in 0..40 {
            w.send_poses();
        }
        let stand = events(&mut rb).into_iter().rev().find(|e| e["t"] == "standing").expect("the standings, once a second");
        let row = stand["rows"].as_array().unwrap().iter().find(|r| r["sid"] == a).unwrap().clone();
        assert!(row["score"].as_f64().unwrap() > 1.5, "{row}");
        // b leaves the room: out of it — a plays on alone to the end and is paid as its king
        w.handle(Cmd::Leave { sid: b });
        let ev = events(&mut ra).into_iter().rev().find(|e| e["t"] == "event").unwrap();
        assert_eq!(ev["entrants"], serde_json::json!([a]));
        for _ in 0..specs().kinds.king.run_ticks {
            w.send_poses();
        }
        let res = events(&mut ra).into_iter().find(|e| e["t"] == "result").expect("the result");
        let mine = res["rows"].as_array().unwrap().iter().find(|r| r["sid"] == a).unwrap().clone();
        assert_eq!((mine["place"].as_u64(), mine["pay"].as_u64()), (Some(1), Some(160)));
        // WHAT IT EARNED: a first event played — Ranger —, won as king — Hill King: told to a; worn, everyone sees it
        let earned = events(&mut ra).into_iter().find(|e| e["t"] == "earned");
        let _ = earned; // (drained with the result above on some orders: read from the room itself)
        assert_eq!(w.members[&a].feats.unlocked, ["ranger", "king"]);
        assert_eq!((w.members[&a].feats.played, w.members[&a].feats.wins), (1, 1));
        assert!(act(&mut w, a, ClientMsg::Wear { title: "runner".into(), gear: vec![] }).unwrap_err().contains("yours"));
        act(&mut w, a, ClientMsg::Wear { title: "king".into(), gear: vec![] }).unwrap();
        let look = events(&mut rc).into_iter().rev().find(|e| e["t"] == "look").expect("the others see the title");
        assert_eq!((look["sid"].as_u64(), look["title"].as_str()), (Some(a as u64), Some("king")));
        let (_d, mut rd) = join(&mut w, "d");
        assert!(events(&mut rd).iter().any(|e| e["t"] == "look" && e["sid"] == a && e["title"] == "king"), "a newcomer is told what each wears");
        // a public room: nobody calls one by hand
        let mut p = world();
        p.info.visibility = "public".into();
        let (x, _rx) = join(&mut p, "a");
        let (_y, _ry) = join(&mut p, "y");
        assert!(act(&mut p, x, ClientMsg::Call { kind: Pick::Any }).unwrap_err().contains("public"));
    }

    #[test]
    fn a_room_holds_four_each_in_a_bay() {
        let mut w = world();
        let mut keep = vec![];
        for k in 0..MAX_ROOM {
            keep.push(join(&mut w, &format!("p{k}")));
        }
        assert_eq!(w.members.len() as u32, MAX_ROOM);
        // (four at once: four bays, none shared — each told theirs right after the welcome)
        let mut bays: Vec<u32> = w.members.values().map(|m| m.bay).collect();
        bays.sort();
        assert_eq!(bays, (0..MAX_ROOM).collect::<Vec<_>>());
        for (sid, rx) in keep.iter_mut() {
            let told = events(rx).iter().find(|v| v["t"] == "bay").and_then(|v| v["bay"].as_u64());
            assert_eq!(told, Some(w.members[sid].bay as u64), "sid {sid} told its bay");
        }
        // the fifth: told plainly, not let in
        let (tx, _rx) = mpsc::channel(8);
        let (rtx, mut rrx) = oneshot::channel();
        w.handle(Cmd::Join { pid: "late".into(), name: "LATE".into(), feats: Feats::default(), tx, reply: rtx });
        assert_eq!(rrx.try_recv().unwrap().unwrap_err(), "the session is full");
        // one of the four again (a reload): their old connection goes, they're in — still four, the bays still apart
        let (again, _r) = join(&mut w, "p3");
        assert!(w.members.contains_key(&again));
        assert_eq!(w.members.len() as u32, MAX_ROOM);
        let mut bays: Vec<u32> = w.members.values().map(|m| m.bay).collect();
        bays.sort();
        assert_eq!(bays, (0..MAX_ROOM).collect::<Vec<_>>(), "the one back takes the bay left free");
    }

    #[test]
    fn pose_speed_check() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        at(&mut w, a, 0.0, 0.0, false);
        let jump = vec![Entity::new(0, 1, 0, [900.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0])];
        w.handle(Cmd::Pose { sid: a, t: 0, ents: jump, at: Instant::now() });
        assert_eq!(w.ent(a, 0).unwrap().p[0], 0.0, "a 900 m jump in a frame is ignored");
    }

    #[test]
    fn an_older_pose_is_ignored() {
        // (over UDP frames can pass each other: the one taken later on the sender's clock wins)
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        let p = |x: f32| vec![Entity::new(0, 1, 0, [x, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0])];
        w.handle(Cmd::Pose { sid: a, t: 1000, ents: p(1.0), at: Instant::now() });
        w.handle(Cmd::Pose { sid: a, t: 967, ents: p(0.5), at: Instant::now() });
        assert_eq!(w.ent(a, 0).unwrap().p[0], 1.0, "33 ms older: ignored");
        w.handle(Cmd::Pose { sid: a, t: 1033, ents: p(1.5), at: Instant::now() });
        assert_eq!(w.ent(a, 0).unwrap().p[0], 1.5);
        // (far back — a game that started its clock again: taken)
        w.handle(Cmd::Pose { sid: a, t: 40_000, ents: p(2.0), at: Instant::now() });
        assert_eq!(w.ent(a, 0).unwrap().p[0], 2.0);
        // (across the clock's wrap, 65 535 → 30: newer; 30 → 65 500 older)
        w.handle(Cmd::Pose { sid: a, t: 65_535, ents: p(2.5), at: Instant::now() });
        w.handle(Cmd::Pose { sid: a, t: 30, ents: p(3.0), at: Instant::now() });
        w.handle(Cmd::Pose { sid: a, t: 65_500, ents: p(3.5), at: Instant::now() });
        assert_eq!(w.ent(a, 0).unwrap().p[0], 3.0, "past the wrap: newer, and the one before it older");
    }

    #[test]
    fn over_udp_a_still_pose_is_sent_again() {
        let mut w = world();
        let (a, _ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (c, mut rc) = join(&mut w, "c");
        at(&mut w, b, 10.0, 0.0, false);
        at(&mut w, c, 20.0, 0.0, false);
        w.handle(Cmd::Udp { sid: b, on: true });
        at(&mut w, a, 0.0, 0.0, false);
        frames(&mut rb);
        frames(&mut rc);
        // a moves once, then stands still: c (on its WebSocket) hears it once, b (UDP) once and AGAIN more, apart
        w.handle(Cmd::Pose { sid: a, t: 500, ents: vec![Entity::new(0, 1, 0, [1.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0])], at: Instant::now() });
        let (mut to_b, mut to_c) = (vec![], vec![]);
        for _ in 0..12 {
            w.send_poses();
            to_b.push(frames(&mut rb).iter().flatten().filter(|(s, _)| *s == a as u16).count());
            to_c.push(frames(&mut rc).iter().flatten().filter(|(s, _)| *s == a as u16).count());
        }
        assert_eq!(to_c.iter().sum::<usize>(), 1, "on the socket: once {to_c:?}");
        assert_eq!(to_b.iter().sum::<usize>(), 1 + AGAIN as usize, "over UDP: once and {AGAIN} more {to_b:?}");
        assert_eq!(to_b, vec![1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], "AGAIN_TICKS apart");
        // back on its socket: no more
        w.handle(Cmd::Udp { sid: b, on: false });
        w.handle(Cmd::Pose { sid: a, t: 600, ents: vec![Entity::new(0, 1, 0, [2.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0])], at: Instant::now() });
        let n: usize = (0..8).map(|_| { w.send_poses(); frames(&mut rb).iter().flatten().filter(|(s, _)| *s == a as u16).count() }).sum();
        assert_eq!(n, 1);
    }

    /// The poses frames `rx` got since last asked: [(sid, x of its player entity)] each.
    fn frames(rx: &mut mpsc::Receiver<Out>) -> Vec<Vec<(u16, f32)>> {
        let mut out = vec![];
        while let Ok(o) = rx.try_recv() {
            if let Out::Bin(b) = o
                && b[0] == proto::TAG_POSES
            {
                out.push(proto::parse_poses(&b).unwrap().1.into_iter().map(|(s, e)| (s, e[0].p[0])).collect());
            }
        }
        out
    }

    #[test]
    fn poses_near_far_no_echo() {
        let mut w = world();
        let (a, mut ra) = join(&mut w, "a");
        let (b, mut rb) = join(&mut w, "b");
        let (c, mut rc) = join(&mut w, "c");
        at(&mut w, a, 0.0, 0.0, false);
        at(&mut w, b, 50.0, 0.0, false); // near a
        at(&mut w, c, 1000.0, 0.0, false); // far from both
        w.send_poses();
        // the first frame: everyone else, never yourself
        let fa = frames(&mut ra);
        assert_eq!(fa.len(), 1);
        let mut s: Vec<u16> = fa[0].iter().map(|(s, _)| *s).collect();
        s.sort();
        assert_eq!(s, [b as u16, c as u16]);
        assert!(frames(&mut rb)[0].iter().all(|(s, _)| *s as u32 != b));
        assert!(frames(&mut rc)[0].iter().all(|(s, _)| *s as u32 != c));
        // nobody moves: no frames at all
        w.send_poses();
        assert!(frames(&mut ra).is_empty() && frames(&mut rb).is_empty() && frames(&mut rc).is_empty());
        // b and c drive on for 8 ticks: a hears b every tick, c every 4th — and c's last move, once it stops
        let mut got_c = vec![];
        for k in 1..=8 {
            at(&mut w, b, 50.0 + k as f32, 0.0, false);
            at(&mut w, c, 1000.0 + k as f32, 0.0, false);
            w.send_poses();
            let f = frames(&mut ra);
            assert!(f[0].iter().any(|(s, x)| *s as u32 == b && *x == 50.0 + k as f32), "b each tick");
            got_c.extend(f[0].iter().filter(|(s, _)| *s as u32 == c).map(|(_, x)| *x));
        }
        assert_eq!(got_c.len(), 2, "c at a quarter of the rate: {got_c:?}");
        at(&mut w, c, 1009.5, 0.0, false);
        for _ in 0..4 {
            w.send_poses();
            got_c.extend(frames(&mut ra).iter().flatten().filter(|(s, _)| *s as u32 == c).map(|(_, x)| *x));
        }
        assert_eq!(got_c.last(), Some(&1009.5), "where c stopped arrives");
        let _ = frames(&mut rc);
    }
}
