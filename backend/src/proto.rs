//! THE WIRE, by hand where it's hot: the POSES, 20 a second from every player (everything else: wire.rs, by the
//! schema in proto/wire.json). Little-endian.
//!
//! Pose, client → server:  [1u8] [n u8] [t u16] n × ENTITY
//! Poses, server → client: [2u8] [tick u32] [p u8] p × ([sid u16] [t u16] [n u8] n × ENTITY)   — only the players who
//!   moved since the last frame (a player's n entities replace what was known of them; a new arrival gets everyone's)
//! t: THE SENDER'S CLOCK when it took the pose (ms, mod 65 536), relayed as it came — the others play each player back
//!   on that player's own clock, so a pose that reaches the server early or late in its 50 ms tick doesn't show as a
//!   stutter (2026-11-24: at 20 a second each way, unsynchronised, two poses fell in one tick and none in the next).
//! ENTITY (17 B): [meta u8] [x y z f32] [rotation u32]
//!   meta: slot (bits 0–1: 0 the player — what they control, 1 their car parked while they're on foot, 2 the trailer,
//!         3 their plane standing where it was left — kind 7 only)
//!         | kind (bits 2–4: 0 on foot, 1 the jeep, 2 the E30, 3 the motorbike, 4 the trailer, 5 seated in another's car —
//!           a passenger: where is the seat's, which car and seat the `seat` event says; 6 on a ladder, 7 the plane)
//!         | bit 5 teleported (no speed check) | bit 6 the trailer hitched | bit 7 aimed (on foot: the gun up)
//!   rotation: the quaternion's "smallest three" — bits 30–31 which component is the largest (dropped, rebuilt from
//!   the others, sign made +), then the other three in order, 10 bits each over ±1/√2 (≈ 0.08° steps).
//!
//! The server relays each entity's 17 bytes as the client sent them: nothing re-encoded.

use serde::{Deserialize, Serialize};

use crate::{
    catalog::{Bag, Mat},
    sky::Weather,
    weapons::{Weapon, Zone},
};

#[derive(Deserialize, Debug)]
pub struct Envelope {
    /// Echoed in the answer (`ok` / `err`) so the client can match it.
    #[serde(default)]
    pub req: Option<u32>,
    #[serde(flatten)]
    pub msg: ClientMsg,
}

#[derive(Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Store {
    /// In the player's hands.
    Carry,
    /// In the jeep's trailer.
    Trailer,
}

#[derive(Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ShapeOp {
    Raise,
    Lower,
    Flatten,
    Smooth,
}

/// What a client asks for (proto/wire.json `intents`).
#[derive(Deserialize, Debug)]
#[serde(tag = "t", rename_all = "snake_case")]
pub enum ClientMsg {
    Chat { text: String },
    /// WHICH CAR the player drives (the garage's id — the game's catalogue, not the server's business): relayed to
    /// everyone as `Ev::Ride`, so they draw that car. Sent on joining, on a change, and again when someone joins.
    /// `paint`: its body colour as their garage has it ("#rrggbb"; "" — the car's own), so every screen paints it alike.
    Ride { car: String, #[serde(default)] paint: String },
    /// A tree felled: its index in the map's tree list (the client's `Trees.data`), where it stood, how tall it was.
    CutTree { tree: u32, x: f32, z: f32, h: f32 },
    /// One hit on a rock or a scrap heap: `node` is the client's key ("rock:123", "scrap:mine"), `size` how much it holds.
    Mine { node: String, x: f32, z: f32, size: u32 },
    /// Pick up (as much as fits) a loose pile.
    Pick { drop: String, to: Store },
    /// Put something down on the ground.
    Drop { mat: Mat, qty: u32, from: Store, x: f32, y: f32, z: f32 },
    /// Into a claim's stockpile (anyone may give).
    Deposit { claim: String, from: Store, bag: Bag },
    /// Out of a claim's stockpile: the owner — or anyone while it isn't guarded (a raid).
    Take { claim: String, to: Store, bag: Bag },
    Claim { x: f32, z: f32, r: f32 },
    Unclaim { claim: String },
    Place { kind: String, x: f32, y: f32, z: f32, rot: f32, variant: u8 },
    /// A piece or a pond.
    Remove { piece: String },
    /// The ground under the brush (in your claim): `strength` m (raise / lower), 0–1 (flatten / smooth); flatten to `y`.
    Shape { op: ShapeOp, x: f32, z: f32, r: f32, strength: f32, y: Option<f32> },
    /// Paint the ground: "stone", "gravel", "planks", "dirt", "erase".
    Pave { mat: String, x: f32, z: f32, r: f32 },
    /// Dig a pond and fill it.
    Pond { x: f32, z: f32, r: f32, depth: f32 },
    /// The round trip: answered with `pong` at once.
    Ping { n: u32 },
    /// Your own things between your hands and your trailer (by it).
    Stow { from: Store, to: Store, bag: Bag },
    /// THE WEAPONS (weapons.rs): what's in your hands (`fists`: nothing).
    Arm { weapon: Weapon },
    /// A shot left (a gun's: counted, its rate held) — or a cut (`part`: which), a wave of fire, a bolt called: told on
    /// to the others, who draw it (where from, the way).
    Shot { weapon: Weapon, x: f32, y: f32, z: f32, dx: f32, dy: f32, dz: f32 },
    /// What your shot / cut / ability hit: the player (`sid`), the zone, how far — checked, then the damage worked out here.
    Hit { sid: u32, weapon: Weapon, zone: Zone, dist: f32 },
    /// A BLOW TO YOUR CAR (the game's Damage.ts — `CarDamage.hit`, in the car's own space: where, the way it pushed, the
    /// change of velocity), or `repair`: relayed to the others as `dent`, so the car they draw of yours is dented too.
    Dent { px: f32, py: f32, pz: f32, dx: f32, dy: f32, dz: f32, dv: f32, kind: DentKind },
    /// THE SKY changed (sky.rs): the hour set (a rest at camp, G), the weather pinned / back to `auto` (`keep`: as it
    /// is), the weather waited out (a rest) — the world's, told to everyone.
    Sky { hour: Option<f32>, weather: SkySet, wait: bool },
    /// THE TOW ROPE (the game's Tow.ts): your winch's line — `none` (on its drum), `hand` (its hook carried, the line
    /// paid out `len` m behind you), `hooked` onto player `to`'s car at its recovery point `point` (0 front left, 1
    /// front right, 2 the rear) — or, `to` 0, onto a fixed thing at x y z (a vault's keystone); `reel`: the winch
    /// pulling in. Relayed to everyone as `rope`: they draw it, and the car it's hooked to is pulled in their game.
    Rope { state: RopeState, to: u32, point: u8, len: f32, reel: bool, x: f32, y: f32, z: f32 },
    /// A SEAT IN ANOTHER'S CAR (2026-11-28, GTA's): into player `to`'s car at seat `seat` (1 the front passenger's, 2 the
    /// back left, 3 the back right) — or out, `to` 0. Told to everyone as `seat`; a seat holds one.
    Seat { to: u32, seat: u8 },
    /// FOUND TOGETHER (2026-11-28 — docs/PLAN_explore.md §4: in co-op everyone gets what anyone finds): `what` 0 a
    /// region unlocked (its tower climbed), 1 a place found; `id` the region's or the place's. Relayed to the others as
    /// `Ev::Unlock` — each game pays its own player; the server keeps none of it.
    Unlock { what: u8, id: u32 },
    /// A REPAIR KIT USED ON ANOTHER'S CAR (2026-11-29 — the user: "in co-op others can use their repair kit for
    /// another"): player `to`'s car mended by this one's kit — its owner's game mends it (and tells its `dent` repair, as
    /// any repair). The kit is the giver's game's to pay; relayed to the others as `Ev::Fix`.
    Fix { to: u32 },
    /// A SHOVE (2026-12-11 — docs/PUSH.md: GTA's ramming): this one's car met player `to`'s and, as this one's game had
    /// it, changed its velocity by (dvx, dvz) m/s across the ground, the two meeting at (x, z). Sent to `to` alone, as
    /// `Ev::Shove`: its game moves its own car — the push it felt itself made up to this one, never added twice.
    Shove { to: u32, dvx: f32, dvz: f32, x: f32, z: f32 },
    /// A PETROL CAN POURED INTO ANOTHER'S CAR (2026-12-12 — docs/PLAN_fuel_chute.md §5.4, as the repair kit's `Fix`):
    /// player `to`'s tank gets a can — its owner's game fills it. The can is the giver's game's to pay; the giver near
    /// that car by the poses the server has; to `to` alone, as `Ev::Fuel`.
    Fuel { to: u32 },
    /// THE CONTROLS HANDED ON (2026-12-12 — docs/PLAN_fuel_chute.md §6.2): this one, the pilot of the plane they fly,
    /// jumped out of it (with a parachute) — `to`, one of those aboard, takes the controls; 0: the server picks one of
    /// them at random. Everyone told as `Ev::Pilot` — the one pick every screen follows; the others aboard moved into
    /// the new pilot's plane at the seats they had.
    Pilot { to: u32 },
    /// THE WRECKER'S WHEEL LIFT (2026-12-12 — docs/WRECKER.md; the game's Wrecker.ts): this one drives a wrecker, its
    /// lift `state` 0 folded up, 1 down on the ground, 2 up with a car on it — player `to`'s (its `end` 0 the front
    /// wheels, 1 the back; `to` 0: none, or this one's OWN car, `car` with `paint`, drawn by everyone hanging off it);
    /// `ext` the lift run out (cm, 0–50), `wing` its arms set out (cm, 0–30). Relayed to everyone as `lift`: they draw
    /// the lift so, and the car it's under is lifted in its own player's game. One lift a car.
    Lift { state: u8, to: u32, end: u8, ext: u8, wing: u8, car: String, paint: String },
    /// HANK (2026-12-12 — docs/PLAN_hank.md; the game's Hank.ts): this one called Hank, the garages' man, out in a
    /// wrecker — their game drives him and tells it a few times a second: `state` 0 gone, 1 in the cab, 2 on foot, 3 at
    /// work; the truck at (x z) heading `h` at `v` m/s, Hank on foot at (wx wz) facing `wh`. Relayed to the others as
    /// `hank` (they draw him); the last kept for whoever joins.
    Hank { state: u8, x: f32, z: f32, h: f32, v: f32, wx: f32, wz: f32, wh: f32 },
    /// THE HIRED PILOT'S PLANE (2026-12-15 — docs/PLAN_pilot.md; the game's Pilot.ts): a room has ONE pilot for hire and
    /// one plane of his. Whoever hires him (`state` 1 with nobody keeping it, or where it stands after a landing — 3)
    /// KEEPS it: their game flies it (on rails — PilotFlight.ts) and tells it a few times a second. `state` 0 back at
    /// his place (the seats emptied), 1 hired and boarding (`left` s to go), 2 on its way, 3 landed and stood; `phase`
    /// the flight's (0–8), (x y z) / `course` / `v` / `vy` / `pitch` / `bank` its pose, `dest` and `from` the strips
    /// (0 none, else its number + 1), `bits` the ways round (1 the landing's, 2 the take-off's, 4 the circuit's side,
    /// 8 asked to land). Relayed to the others as `taxi` with its keeper; the last kept for whoever joins. Its seats
    /// are `Seat`s with `to` = `TAXI`. The keeper gone: another player keeps it (one aboard first) — told as `taxi`.
    Taxi { state: u8, phase: u8, x: f32, y: f32, z: f32, course: f32, v: f32, vy: f32, pitch: f32, bank: f32, dest: u8, from: u8, bits: u8, left: u8 },
    /// One aboard the hired pilot's plane (or its keeper) ASKS him: `what` 1 to land at the nearest strip, 2 to leave
    /// now. Relayed to the others as `taxi_ask` — the keeper's game does it.
    TaxiAsk { what: u8 },
    /// DRIVING ANOTHER PLAYER'S CAR (2026-12-16 — docs/BUGS_1215.md §3, the user: "every one can drive other car in coop"):
    /// `state` DRIVE_TAKE — F by player `to`'s EMPTY car: it's ours to drive (their game answers with the keys, DRIVE_KEYS:
    /// `car`, `paint` and `data` — its state as JSON, the game's —, or DRIVE_REFUSE); DRIVE_BACK — out of a car that isn't
    /// ours: left standing, its owner's again (`data`: where it stands, its tank, its damage); DRIVE_ASK — sat in `to`'s car,
    /// we ask to drive it (to them alone); DRIVE_NO — their answer, no (to the asker alone); DRIVE_SWAP — yes: the asker
    /// takes the wheel, we take their seat (`data` the keys). Driving it never makes it ours: the owner stays its owner.
    Drive { to: u32, state: u8, car: String, paint: String, data: String },
    /// THE MAP'S MARK, SHARED (2026-12-16 — the user: "all co-op users can mark it and can see the marked place and
    /// direction, not removed for other users"): this one's waypoint on the map — `on` 1 at (x z), 0 cleared. Relayed to
    /// the others as `mark` (each player's own, drawn beside theirs — never replacing it); the last kept for whoever joins.
    /// No name on the wire: the others call it by the player's.
    Mark { on: u8, x: f32, z: f32 },
    /// KICK (2026-11-30 — docs/NEXT_coop.md §3: ready for strangers): player `sid` out of the session. In a session of
    /// your own (invite-only, friends) THE HOST's word does it; in a PUBLIC one it is a VOTE — each player's `kick`
    /// counts once, and more than half of the others (two at least) put them out. Out: let go, not let back in.
    Kick { sid: u32 },
    /// REPORT player `sid` (their name, what they say, cheating, ruining the game): kept for whoever runs the server
    /// (`GET /v1/admin/reports`); once a player about another in a session.
    Report { sid: u32, why: Why },
    /// A QUICK PHRASE said (the game's list of them — the same on every screen, in each player's own language later):
    /// told to the others as `said`. The only chat a public session has.
    Say { phrase: u8 },
    /// LAND EXPLORED (2026-11-30 — docs/NEXT_coop.md §4: the crew's one survey note): the cells of the survey's grid
    /// (the box in 64 m cells, row by row from the north-west — the game's Survey.ts) this player has just passed that
    /// the room hadn't. The room keeps the union; the new ones are told to the others as `seen`.
    Seen { cells: Vec<u32> },
    /// "I'M IN" (docs/EVENTS.md): this player stands in event `event`'s start ring while its call is up.
    Enter { event: u32 },
    /// THE HOST CALLS AN EVENT (a session of their own — a public one calls its own): which, or `any`.
    Call { kind: crate::events::Pick },
    /// WHAT THIS PLAYER WEARS of what they've earned (docs/events/REWARDS.md): a ranger title by their name ("":
    /// none), the gear on their car — each must be unlocked on their account. Told to everyone as `look`.
    Wear { title: String, #[serde(default)] gear: Vec<String> },
    /// THE KESTREL'S DAMAGE (2026-12-02 — docs/PLANE.md §9.1): what's broken on this player's plane, a bitmask (the game's
    /// Plane.ts `PDMG`: the legs bent / gone, the tailwheel, a wing's outer panel, the prop, the elevator, the wreck, in
    /// the water) — 0 whole again. Told to the others as `pdmg` (their copy of it shows the pieces) and to whoever joins.
    Pdmg { parts: u32 },
    /// INTO A GARAGE (2026-12-03 — docs/GARAGE.md): this player in repair shop `shop` (its landmark id) — or (`in`
    /// false) out of it; everyone told (`garage`: `sid` in `shop`, 0 in none). Any number of players a garage
    /// (2026-12-04 — the user: "all can use it"); never refused.
    Garage {
        shop: u32,
        #[serde(rename = "in")]
        going_in: bool,
    },
    /// THE DAILY CRATE TAKEN (2026-12-04 — docs/CRATE.md): this player opens the island's crate on `day` (days since
    /// 1970, UTC — the game's own count). One a room a day, one a player a day across every room; told as `crate`.
    Crate { day: u32 },
}

/// The survey's grid: a cell's side (m) — the game's Survey.ts CELL — and how near its middle a player must pass.
pub const SURVEY_CELL: f32 = 64.0;
/// A `seen` cell is taken only this near the sender's own pose (the game sees 120 m; the rest is the pose's age and
/// the cell's own size).
pub const SURVEY_REACH: f32 = 400.0;

/// The quick phrases the game has (`Say`): 0 … PHRASES − 1.
pub const PHRASES: u8 = 12;

/// Why a player is reported.
#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Why {
    Name,
    Abuse,
    Cheating,
    Griefing,
}

impl Why {
    pub fn as_str(self) -> &'static str {
        match self {
            Why::Name => "name",
            Why::Abuse => "abuse",
            Why::Cheating => "cheating",
            Why::Griefing => "griefing",
        }
    }
}

/// The passenger seats a car may have (1–3; the driver's, 0, is its owner's).
pub const SEATS: u8 = 3;
/// `Seat.to` for THE HIRED PILOT'S PLANE (`Taxi`) — no player's number.
pub const TAXI: u32 = 1_000_000_000;
/// (proto `Drive`'s `state`s — the event's the same, and DRIVE_IS: player `sid` drives player `to`'s car (`to` 0: its owner
/// has gone) — told to whoever joins, and when an owner comes back)
pub const DRIVE_TAKE: u8 = 1;
pub const DRIVE_KEYS: u8 = 2;
pub const DRIVE_BACK: u8 = 3;
pub const DRIVE_ASK: u8 = 4;
pub const DRIVE_NO: u8 = 5;
pub const DRIVE_SWAP: u8 = 6;
pub const DRIVE_REFUSE: u8 = 7;
pub const DRIVE_IS: u8 = 9;

#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum RopeState {
    None,
    Hand,
    Hooked,
}

/// A wrecker's lift as last told (proto `lift`).
#[derive(Debug, Clone, PartialEq)]
pub struct Lift {
    pub state: u8,
    pub to: u32,
    pub end: u8,
    pub ext: u8,
    pub wing: u8,
    pub car: String,
    pub paint: String,
}

/// A player's tow rope as last told (proto `rope`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rope {
    pub state: RopeState,
    pub to: u32,
    pub point: u8,
    pub len: f32,
    pub reel: bool,
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

/// A car's recovery points (a hook each — like a real 4×4: two shackles in front, the hitch at the back).
pub const ROPE_POINTS: u8 = 3;
/// A winch's line (m).
pub const ROPE_MAX: f32 = 25.0;

/// The weather a `sky` intent asks for: `keep` it, or pin it (`auto`: back to the spells).
#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SkySet {
    Keep,
    Auto,
    Clear,
    Cloudy,
    Rain,
}

impl SkySet {
    pub fn weather(self) -> Option<Weather> {
        match self {
            SkySet::Keep => None,
            SkySet::Auto => Some(Weather::Auto),
            SkySet::Clear => Some(Weather::Clear),
            SkySet::Cloudy => Some(Weather::Cloudy),
            SkySet::Rain => Some(Weather::Rain),
        }
    }
}

#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DentKind {
    Crash,
    Shot,
    Repair,
    /// A hard landing on a wheel (`px`: which, 0–3; `dv`: how fast it came down on its stops — Damage.ts `landing`).
    Land,
    /// It went up (Damage.ts `explode`): a newcomer told the blows that set it alight sees a burnt shell, not a fire
    /// that starts again and goes up a second time.
    Blast,
    /// A door torn off (Damage.ts `tearDoor`, docs/DAMAGE.md): `dv` which (the model's index), (dx, dy, dz) the way it
    /// went — told as its own, since the others' copy of the car may not have that door open as the blow lands.
    Door,
}

pub const ENTITY_BYTES: usize = 17;
pub const TAG_POSE: u8 = 1;
pub const TAG_POSES: u8 = 2;
pub const MAX_ENTITIES: usize = 4;
pub const FLAG_TELEPORT: u16 = 1;
pub const FLAG_HITCHED: u16 = 2;
/// (on foot) the gun is up, aimed — the pitch of the aim is the entity's rotation's (weapons.rs; the game's Remotes.ts).
pub const FLAG_AIM: u16 = 4;

pub const KIND_FOOT: u8 = 0;
pub const KIND_TRAILER: u8 = 4;
/// AT THE DRIVER'S DOOR (2026-12-12): 4 on the player's own slot (never a trailer there) — getting into (FLAG_HITCHED
/// clear) or out of (set) their car's driver's seat or their plane's pilot's; the others play the clip. On foot still.
pub const KIND_DOOR: u8 = 4;
/// On foot for the events: walking, at the driver's door, or on a ladder.
pub fn afoot(kind: u8) -> bool { kind == KIND_FOOT || kind == KIND_DOOR || kind == KIND_CLIMB }
/// A PASSENGER (2026-11-28): seated in another player's car — which one and which seat: the `seat` event.
pub const KIND_SEAT: u8 = 5;
/// ON A TOWER'S LADDER (2026-11-28 — the climb, docs/PLAN_explore.md §3): the others play the ladder's clips on them.
pub const KIND_CLIMB: u8 = 6;
/// FLYING THE KESTREL (2026-12-02 — docs/PLANE.md): the plane's CG and its turn; the others draw the plane there.
pub const KIND_PLANE: u8 = 7;
/// THE PLANE PARKED (2026-12-02): slot 3 — a player's Kestrel where it stands while they aren't flying it (landed
/// somewhere, or in its bay), drawn by the others; only a plane may be there.
pub const SLOT_PLANE: u8 = 3;
/// (the bits a plane's damage may carry — the game's Plane.ts PDMG)
pub const PDMG_BITS: u32 = (1 << 12) - 1;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Entity {
    pub slot: u8,
    pub kind: u8,
    pub flags: u16,
    pub p: [f32; 3],
    pub q: [f32; 4],
    /// The 17 bytes as they came (relayed as they are).
    pub raw: [u8; ENTITY_BYTES],
}

impl Entity {
    pub fn new(slot: u8, kind: u8, flags: u16, p: [f32; 3], q: [f32; 4]) -> Entity {
        let mut e = Entity { slot, kind, flags, p, q, raw: [0; ENTITY_BYTES] };
        e.raw[0] = (slot & 3) | ((kind & 7) << 2) | (((flags & FLAG_TELEPORT) as u8) << 5) | ((((flags & FLAG_HITCHED) >> 1) as u8) << 6) | ((((flags & FLAG_AIM) >> 2) as u8) << 7);
        for (k, v) in p.iter().enumerate() {
            e.raw[1 + k * 4..5 + k * 4].copy_from_slice(&v.to_le_bytes());
        }
        e.raw[13..17].copy_from_slice(&pack_quat(q).to_le_bytes());
        e.q = unpack_quat(pack_quat(q));
        e
    }

    fn parse(raw: &[u8]) -> Option<Entity> {
        let raw: [u8; ENTITY_BYTES] = raw.try_into().ok()?;
        let m = raw[0];
        let (slot, kind) = (m & 3, (m >> 2) & 7);
        let flags = ((m >> 5) & 1) as u16 | (((m >> 6) & 1) as u16) << 1 | (((m >> 7) & 1) as u16) << 2;
        let f = |o: usize| f32::from_le_bytes([raw[o], raw[o + 1], raw[o + 2], raw[o + 3]]);
        let p = [f(1), f(5), f(9)];
        // (slot 3: their KESTREL standing where it was left — a plane, nothing else)
        if kind > KIND_PLANE || (slot == SLOT_PLANE && kind != KIND_PLANE) || !p.iter().all(|v| v.is_finite() && v.abs() < 1e5) {
            return None;
        }
        let q = unpack_quat(u32::from_le_bytes([raw[13], raw[14], raw[15], raw[16]]));
        Some(Entity { slot, kind, flags, p, q, raw })
    }
}

const QK: f32 = 1023.0;

/// A quaternion → 32 bits (smallest three).
pub fn pack_quat(q: [f32; 4]) -> u32 {
    let n = (q.iter().map(|v| v * v).sum::<f32>()).sqrt().max(1e-9);
    let q = q.map(|v| v / n);
    let mut big = 0;
    for i in 1..4 {
        if q[i].abs() > q[big].abs() {
            big = i;
        }
    }
    let s = if q[big] < 0.0 { -1.0 } else { 1.0 };
    let mut out = (big as u32) << 30;
    let mut shift = 20;
    for (i, v) in q.iter().enumerate() {
        if i == big {
            continue;
        }
        let u = ((v * s * std::f32::consts::SQRT_2 + 1.0) * 0.5 * QK).round().clamp(0.0, QK) as u32;
        out |= u << shift;
        shift -= 10;
    }
    out
}

pub fn unpack_quat(w: u32) -> [f32; 4] {
    let big = (w >> 30) as usize;
    let mut q = [0.0f32; 4];
    let mut shift = 20;
    let mut sum = 0.0;
    for (i, c) in q.iter_mut().enumerate() {
        if i == big {
            continue;
        }
        let u = ((w >> shift) & 1023) as f32;
        *c = (u / QK * 2.0 - 1.0) / std::f32::consts::SQRT_2;
        sum += *c * *c;
        shift -= 10;
    }
    q[big] = (1.0 - sum).max(0.0).sqrt();
    q
}

/// A client's pose frame → its entities (None: malformed).
pub fn parse_pose(b: &[u8]) -> Option<Vec<Entity>> {
    parse_pose_t(b).map(|(_, e)| e)
}

/// A client's pose frame → (its clock, its entities).
pub fn parse_pose_t(b: &[u8]) -> Option<(u16, Vec<Entity>)> {
    if b.len() < 4 || b[0] != TAG_POSE {
        return None;
    }
    let n = b[1] as usize;
    if n > MAX_ENTITIES || b.len() != 4 + n * ENTITY_BYTES {
        return None;
    }
    let t = u16::from_le_bytes([b[2], b[3]]);
    let mut out: Vec<Entity> = Vec::with_capacity(n);
    for k in 0..n {
        let e = Entity::parse(&b[4 + k * ENTITY_BYTES..4 + (k + 1) * ENTITY_BYTES])?;
        if out.iter().any(|o| o.slot == e.slot) {
            return None;
        }
        out.push(e);
    }
    Some((t, out))
}

/// A client's pose frame (the tests' bots; the browser writes the same — net/pose.ts), its clock 0.
pub fn pose_frame(ents: &[Entity]) -> Vec<u8> {
    pose_frame_t(0, ents)
}

/// … at its clock `t` (ms).
pub fn pose_frame_t(t: u16, ents: &[Entity]) -> Vec<u8> {
    let mut out = vec![TAG_POSE, ents.len() as u8];
    out.extend_from_slice(&t.to_le_bytes());
    for e in ents {
        out.extend_from_slice(&e.raw);
    }
    out
}

/// The server's poses frame → (tick, [(sid, that player's entities)]).
/// The players in a poses frame: (session id, their entities).
pub type PosesFrame = Vec<(u16, Vec<Entity>)>;

pub fn parse_poses(b: &[u8]) -> Option<(u32, PosesFrame)> {
    parse_poses_t(b).map(|(tick, v)| (tick, v.into_iter().map(|(s, _, e)| (s, e)).collect()))
}

/// (tests) one player's part of a poses frame: their sid, their clock, their entities.
pub type Sent = (u16, u16, Vec<Entity>);

/// … with each player's clock: (tick, [(sid, t, entities)]).
pub fn parse_poses_t(b: &[u8]) -> Option<(u32, Vec<Sent>)> {
    if b.len() < 6 || b[0] != TAG_POSES {
        return None;
    }
    let tick = u32::from_le_bytes([b[1], b[2], b[3], b[4]]);
    let p = b[5] as usize;
    let mut o = 6;
    let mut out = vec![];
    for _ in 0..p {
        let sid = u16::from_le_bytes([*b.get(o)?, *b.get(o + 1)?]);
        let t = u16::from_le_bytes([*b.get(o + 2)?, *b.get(o + 3)?]);
        let n = *b.get(o + 4)? as usize;
        o += 5;
        let mut ents = vec![];
        for _ in 0..n {
            ents.push(Entity::parse(b.get(o..o + ENTITY_BYTES)?)?);
            o += ENTITY_BYTES;
        }
        out.push((sid, t, ents));
    }
    (o == b.len()).then_some((tick, out))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plane_pose() {
        // (the Kestrel flown — kind 7: parsed, relayed as it came; past it, nothing — 3 bits only)
        let e = Entity::new(0, KIND_PLANE, 0, [5168.0, 480.0, -1632.0], [0.1, 0.2, 0.0, 0.97]);
        let back = parse_pose(&pose_frame(&[e])).unwrap();
        assert_eq!(back[0].kind, KIND_PLANE);
        assert_eq!(back[0].raw, e.raw);
    }

    #[test]
    fn pose_round_trip() {
        let e = Entity::new(0, 1, FLAG_TELEPORT, [1.0, 2.0, -3.5], [0.0, std::f32::consts::FRAC_1_SQRT_2, 0.0, std::f32::consts::FRAC_1_SQRT_2]);
        let t = Entity::new(2, KIND_TRAILER, FLAG_HITCHED, [1.0, 2.0, -9.0], [0.0, 0.0, 0.0, 1.0]);
        let f = pose_frame(&[e, t]);
        assert_eq!(f.len(), 4 + 2 * ENTITY_BYTES);
        let back = parse_pose(&f).unwrap();
        assert_eq!(back, vec![e, t]);
        assert_eq!(back[0].flags, FLAG_TELEPORT);
        assert_eq!(back[1].flags, FLAG_HITCHED);
        assert_eq!(parse_pose(&f[..f.len() - 1]), None);
        let mut bad = f.clone();
        bad[4] = 3; // slot 3: a parked plane only
        assert_eq!(parse_pose(&bad), None);
        let pl = Entity::new(SLOT_PLANE, KIND_PLANE, 0, [1.0, 2.0, 3.0], [0.0, 0.0, 0.0, 1.0]);
        assert_eq!(parse_pose(&pose_frame(&[e, pl])).unwrap()[1].slot, SLOT_PLANE);
        // the sender's clock, through
        assert_eq!(parse_pose_t(&pose_frame_t(54_321, &[e])).unwrap().0, 54_321);
    }

    #[test]
    fn quaternions_survive() {
        let mut worst = 0.0f32;
        for k in 0..2000 {
            // (a spread of rotations: yaw, pitch, roll from a simple sequence)
            let (a, b, c) = (k as f32 * 0.37, k as f32 * 0.11, k as f32 * 0.05);
            let (sa, ca, sb, cb, sc, cc) = ((a / 2.0).sin(), (a / 2.0).cos(), (b / 2.0).sin(), (b / 2.0).cos(), (c / 2.0).sin(), (c / 2.0).cos());
            let q = [sc * cb * ca - cc * sb * sa, cc * sb * ca + sc * cb * sa, cc * cb * sa - sc * sb * ca, cc * cb * ca + sc * sb * sa];
            let r = unpack_quat(pack_quat(q));
            let dot = (q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3]).abs().min(1.0);
            worst = worst.max(2.0 * dot.acos());
        }
        assert!(worst.to_degrees() < 0.25, "worst {}°", worst.to_degrees());
    }
}
