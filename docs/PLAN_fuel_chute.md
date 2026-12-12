# PLAN — co-op fixes, events, rain on roads, PETROL, the PARACHUTE (2026-12-12)

**Status: BUILT, every part, solo and co-op (2026-12-12) — what was built and how each was checked: «Built» at the end.
The user approved every proposal (2026-12-12: "your suggestions were all good") and set the plane's rules (§6.2).** What the code does today was read on 2026-12-12; each part says what changes, where,
and how it is checked. The order to build is §7; every decision taken is in §8.

## What the user asked

After playing co-op from a phone and a laptop on the LAN against the live server (2026-12-12):

1. Sometimes the get-in-car animation doesn't show: A gets out of his car and gets in again — on A's screen the
   animation plays, on B's it doesn't. Check it in co-op first, then fix it.
2. Sometimes A disappears. Check first, then fix.
3. Events come too soon (it feels like a minute apart). They must come at random; while anyone in the room is in an
   event, no other is shown; and none can be started by hand while one is on.
4. In the rain the ROADS get the dirt texture and it makes driving hard. Only dirt should get it.
5. PETROL in the cars: a new garage upgrade, MILEAGE; cans — 5 at most, 50 each — bought at petrol pumps (a yellow
   circle by a small pump machine in a small room, marked on the map); in co-op a player can give another their petrol,
   as with the repair kit.
6. A PARACHUTE to jump from the plane, bought at a yellow circle by the planes. Only someone with a parachute can get
   out in flight. If the pilot jumps, another player aboard gets the controls.
7. **All of it in SOLO and in CO-OP.**

## Solo and co-op — both, for every part

Each feature works the same in a solo game (with the companion) and in a co-op room, and is checked in both before it
is called done. The harnesses come in pairs.

| part | solo | co-op | harnesses |
|---|---|---|---|
| §1 get in / out shown | the companion's get-in / get-out clips shown as yours are | every other player sees your clip | `companion.mjs` · `coopdoor.mjs` (new) |
| §2 nobody vanishes | the companion and his car always drawn | every other player always drawn | `companion.mjs` · `coopdoor.mjs`, a long session loop |
| §3 events | the solo time race (`SoloRace.ts`) by the same rules | the room's events | the solo race's timeline · the room's timeline (new) |
| §4 rain | the same look and grip | the same (each screen draws its own) | `dirtshots.mjs`, `trackdrive.mjs` |
| §5 petrol | your tank, cans, pumps, Mileage; the companion's car fills whenever yours does | each player's own tank; a can given to a friend | `fueltest.mjs` · `coopfuel.mjs` (new) |
| §6 parachute | jump from your plane; the companion jumps with you | others see the jump, the fall, the canopy; the controls pass on | `chutetest.mjs` · `coopchute.mjs` (new), `coopplanedrop.mjs` |

---

## 1 · BUG — another player's get-in / get-out not shown

**Today.** Our side (`main.ts getIn` / `getOut`) walks to the door and plays `car_enter` (1.3×), seated at its end; out,
`car_exit` from the seat to beside the door. All of it while `onFoot` is still true (in) or already true (out), so the
pose we send says **Kind.Foot** and only the walker's position moves. Their side (`Remotes.ts`): Kind.Foot →
`hero.puppet` (walk / idle — not the clip); when the pose turns Kind.Jeep → `hero.sitIn` the seat at once. So B sees A
slide to the door and pop into the seat (and pop out). Passengers already get their door clips on every screen
(`Seats.ts`) — the driver never did. The plane's `plane_enter` / `plane_exit` have the same gap.

**Fix.** Send the clip, as the ladder does (Kind.Climb → `hero.scrub('ladder_up', k)`):
- while our clip plays, the pose carries a DOOR flag — which clip (in / out) and how far through it (0…1);
- their screen stands the walker at the clip's start from THEIR car's door (the same hips-to-seat maths as ours —
  `a.car.driverPlace()` and its door), scrubs `car_enter` / `car_exit` by that progress and swings the door with it
  (`a.car.doorPart`, as `Seats.ts` does);
- the door clips loaded for other players as the passengers' are (`people()`); the plane's door clips the same way
  (`climbPlane` loads `plane_*` already);
- SOLO: the companion's get-in / get-out (`Companion.ts`) checked to play its clips the same.
- A wire change: `proto/wire.json`, `cargo test --test golden` (`GOLDEN=update`), `npm run test:wire`.

**Check.** `coopdoor.mjs` (new): A gets out and in with three cars (offroader, scoutling, sierra), B watching from 6 m —
on B's screen A's hips follow the clip (every 50 ms, within 0.25 m of A's own), the door opens, A is never undrawn;
shots of B's view mid-clip. Solo: `companion.mjs`. Then the user on two devices.

## 2 · BUG — a player disappears

**Reproduce first**: `coopdoor.mjs` and a 10-minute loop (walk, get in, drive, get out, a garage) asking every frame
whether A is drawn on B's screen — and when not, WHY (logged by `Remotes.ts`).

**Leads in the code.**
- Pose Kind.Jeep while A's car model is not loaded on B's screen yet (`setCar` is async — a first sight, a car changed
  in the garage): the walker is hidden (`hero.hide()`) and no car is drawn — A is nowhere until the model arrives.
  Fix: keep A drawn (seated where the car is) with a stand-in until the model is in, and load the room's players'
  cars ahead (on join, from their `car` field).
- A player in a garage is hidden on purpose (`session.garageOf`) — not a bug, but the log must say so.
- `inBay`, a jump set-down (`SOLID_JUMP`), a pose arriving late past the buffer — each logged with its reason.
- SOLO: the companion and his car — the same checks (`companion.mjs`).

**Check.** Zero frames with A undrawn while in range, over the 10 minutes.

## 3 · EVENTS — at random, less often, one at a time

**Today** (`proto/events.json` ← `scripts/oth/events.mjs`; the server's `events.rs`): the first event 2 min into a
room, then every 8 min ± 1, 4 min after one that failed; a call is up for 1 min. DROP RACES run on a second clock —
first at 5 min, then every 6–10 min, held only 2 min from another event. The two clocks interleave: likely the "every
minute" felt. A harness first logs a real two-player room for 40 min to see the actual timeline.

**Change.**
- ONE clock for every kind (the drop race one of the kinds it draws): the first at random **6–10 min**, then at random
  **12–20 min after the last one ENDED**; after a call nobody took, the same wait.
- Nothing offered while an event is on: the server already refuses a second (`Events::call`); make it true for the
  drop race's offer and for any card on screen (`Events.ts` hides a new call while one runs).
- No event started by hand while one runs: the host's / pause menu's button hidden or greyed — "An event is running".
- SOLO: the solo time race offered at random on the same spacing, never while one runs, never in a co-op room.
- `node scripts/oth/events.mjs`, `cargo test`, the server deployed with it.

**Check.** `coopevent.mjs`, `coopdrop.mjs`, `coopall.mjs` on the new numbers; the timeline harness — never two within
the minimum, none offered during one; the solo race's offers over 40 min.

## 4 · RAIN — the dirt look and the slip on dirt only

**Today.** The dirt relief and its rain — puddles in the hollows, damp rims, rain rings (`dirtRelief.ts`, `Terrain.ts`) —
are drawn on the tracks AND the made roads, the paths and the yards. Tyres lose grip in rain on every surface (`tyre.ts`:
asphalt −30 % × wetness, dirt −35 %, grass −30 %); the ruts' pools fill.

**Change.**
- The look: relief and puddles only where the ground is DIRT, not on the made roads. A wet road is darker and a little
  glossy — no puddles, no clods.
- The drive: on the made roads the wet grip loss small (asphalt `wet` 0.3 → ~0.1, gravel roads the same); dirt as now;
  any puddle drag or mire pull on dirt only. First find what made it hard — the same road driven dry and in rain
  (`?rain=1`), the grip and the slides compared (`trackdrive.mjs`).

**Check.** `dirtshots.mjs` in rain (roads clean, dirt puddled); `?dirt=0` the A/B; the frame cost per tier (expected a
little lower — fewer pixels run the relief); `npm run test:drivetrain`; the user's eye.

## 5 · PETROL

### 5.1 The tank
- Every car gets a tank (its real size — `catalogue.ts`, `docs/VEHICLES.md`) and a use (from its engine and weight;
  more with throttle and low gears; a little at idle), sped up as the plane's is (`Plane.ts FUEL_TIME`): **a full tank
  ~30 min of driving**.
- A fuel bar on the speedometer; the cockpits' fuel needle where a car has one.
- At 15 %: "Low fuel — nearest pump 1.2 km", the GPS offers it. EMPTY: the engine coughs and dies, the car rolls; a can,
  a friend's can, or the tow (`Winch.ts`).
- Saved with the car (`save.ts`, in step with the backend's save API).
- SOLO: the companion's car fills whenever yours does — he never strands you.

### 5.2 MILEAGE — a new garage upgrade
An eighth part in `gameplay/vehicle/upgrades.ts` (after engine, gearbox, suspension, tyres, brakes, utility, armour):
levels that cut the use (−10 / −20 / −30 %) and a long-range tank at the top; priced as the others; on the garage's
UPGRADE page and VEHICLE's quick upgrades. `npm run test:upgrades`.

### 5.3 Cans and pumps
- **Up to 5 cans carried, 50 ◆ each.** A can holds **a quarter of the tank**. Used from the wheel ("Use can (3)") or on
  foot by the car — as the repair kit.
- **The petrol stations**: a small room (walls, a roof, a door, a window, lit at night) with a pump machine at its front
  and the yellow circle (`Marker.ts`, as the garages' — `Shops.ts`) on its apron. Driven into slowly, a card: **FILL THE
  TANK** (by the litre — cheaper than cans) and **BUY CANS** (up to 5).
- **Where**: at the four repair shops (each has a pump prop on its apron already — `Locations.ts`) and **about six more**
  on the main roads and in the outland.
- **The model**: built in Blender from the kit (`assetkit`) — checked with `zfight.mjs`, `insideout.mjs`, `glbcol.mjs`;
  placed as the shops are (`mapPrep`, `Landmarks`).
- **On the map and minimap** from the start: a pump icon, as the shops' wrench (`Chart.drawPlace`); "Nearest pump" on
  the GPS.

### 5.4 Co-op — giving petrol
As the repair kit's `fixFriend` / `fix`: on foot by a friend's car, the button over it (a can icon) pours one of YOUR
cans into THEIR car — a new intent `fuel { to }`, relayed by the server (the giver within ~6 m of that car, rate-limited);
their game adds a quarter tank and says "Asha gave you petrol". A wire change (`wire.json`, golden, `test:wire`).

**Check.** `fueltest.mjs` (solo — drive till empty: the stall, the roll, a can, the pump's card, the map icon, Mileage's
effect, the companion's car filled), `coopfuel.mjs` (A gives B a can — B's tank up, A's cans down, the toast),
`garagetest.mjs`, `prodcheck.mjs` (the station model), the stations' cost per tier (`npm run shot` A/B — one in view
≈ 1 draw).

## 6 · THE PARACHUTE

### 6.1 Buying it
At a yellow circle by each airstrip's yard (`AirstripKit.ts` — the four strips), beside the planes: **150 ◆, one
carried at a time**, used up by a jump. On the map with the strip. SOLO: the companion has his own when you have yours.

### 6.2 Who can leave a plane in flight — THE USER'S RULES
- **Only someone carrying a parachute can get out while flying.** Without one, the door stays shut ("You need a
  parachute to jump"); they ride it down — and if nobody flies it, it crashes.
- **The pilot jumps (with a parachute)** → the controls pass to another player aboard:
  - **2 aboard**: the other one gets them;
  - **3 or 4 aboard**: one of those left, **at random** — the same pick on every screen (a seeded pick from the jump's
    own numbers — the plane's owner, the time of the jump — or the server names the new pilot);
  - **nobody else aboard**: the plane flies on wings level and comes down — a wreck, as now (`PlaneWreck.ts`).
  The new pilot's plane is put where it was, flying as it flew, its damage as it was — as when a pilot drops out today
  (`main.ts seatedCut` / `takeOverPlane`, `Remotes.planesGone`). Today the LOWEST seat takes over (the co-pilot's
  first): that changes to the rule above.
- **A passenger with a parachute** may jump too; the plane flies on with its pilot.
- **SOLO**: you jump; **the companion jumps with you** (his own parachute) — the plane flies on and comes down.

### 6.3 The jump
F in flight (or JUMP on the wheel) → out of the door; FREE FALL (arms out, ~50 m/s, the camera behind); OPEN with Space
— or by itself at ~150 m over the ground: the canopy opens, ~5 m/s down, steered with A / D, W / S faster / flare;
LANDING: a few running steps or a roll, the parachute gathered — on foot (call the car — `callcar`). Opened too low or
not at all: the fall's damage as now.

### 6.4 The model and the clips
The canopy (a ram-air chute — cells, lines) and the pack made in Blender, our own (`scripts/oth/chute.py`; checked with
`zfight.mjs`, `insideout.mjs`, `glbcol.mjs`), its opening animated; the hero's free-fall, hanging and landing as custom
clips in `fight.py` (not Mixamo — the user's rule).

### 6.5 Co-op
A new pose kind (Kind.Chute — falling / open, the canopy's turn) so everyone sees the jump, the fall and the canopy; the
controls passed by the rule in §6.2.

**Check.** `chutetest.mjs` (solo — buy, take off, jump at 600 m, open, steer to a point, land within 30 m; no parachute
→ the door stays shut; too low → hurt; the companion jumps too), `coopchute.mjs` (B sees A fall and the canopy; 2
aboard → the other flies; 4 aboard → one at random, the same on all four screens; no parachute → no exit),
`coopplanedrop.mjs` updated to the new rule; the cost (one canopy, one draw).

## 7 · The order to build

1. **§1 and §2** — the two bugs: the harness first (see them fail), the fix, the wire, the server deployed, the client.
2. **§3** — the events: one clock, the numbers, the rules; the server deployed.
3. **§4** — rain on the roads: the look and the grip.
4. **§5** — petrol: the tank and its use → the HUD → cans and the pump card → the station model and its places → the
   map → Mileage → co-op giving (the wire; the server first).
5. **§6** — the parachute: who may leave and who takes over → the jump and the fall → the canopy and the clips → the
   airstrip circle → co-op.

Each step: its harnesses (solo AND co-op), its frame cost per tier, `prodcheck.mjs`, the docs (`docs/REST.md`, the
table in `CLAUDE.md`), a commit. Anything on the wire: **the server first** (`main` → the pipeline deploys it), then the
client and the CrazyGames zip.

## 8 · Decisions — all taken (2026-12-12)

| # | question | decided |
|---|---|---|
| 1 | Events: how often | first at random 6–10 min, then at random 12–20 min after the last one ENDED |
| 2 | A can's price ("50 rs") | 50 ◆ |
| 3 | A can holds | a quarter of the tank |
| 4 | A full tank lasts | ~30 min of driving |
| 5 | Out of petrol | the engine dies, the car rolls; a can, a friend's can, or the tow |
| 6 | Filling at a pump | by the litre, cheaper than cans; cans sold there too |
| 7 | How many pumps | at the 4 repair shops + about 6 on the main roads and in the outland |
| 8 | The parachute | 150 ◆, one carried, used up by a jump |
| 9 | Leaving a plane in flight | only with a parachute; without one, stay aboard (it crashes if nobody flies it) |
| 10 | The pilot jumps | 2 aboard: the other flies; 3–4: one of the rest at random (the same on every screen); none: it comes down |
| 11 | Planes and petrol | they burn fuel already (`Plane.ts`) — refuelled at the airstrips' circle too |
| 12 | Solo: the companion's petrol | his car fills whenever yours does |
| 13 | Solo: the companion when you jump | he jumps with you, his own parachute |

## Built (2026-12-12) — every part, solo and co-op, and how each was checked

| part | built | checked |
|---|---|---|
| §1 another's door clip shown | the player slot's `Kind.Door` (4), `FLAG_HITCHED` out; `Remotes.doorStep` plays the same clip at their car's door; the companion's as yours | `coopdoor.mjs` 34/34 (three cars, B watching from 6 m), `companion.mjs` |
| §2 nobody vanishes | the clips moved on out of view too (every 8th frame — a frozen clip never ended and left the walker hidden: `Remotes`, `Companion.animate`) | `coopvanish.mjs` (minutes of rounds — drive off, stop, out, walk, back in, the car changed every third — every frame on the other's screen: is she drawn) |
| §3 events | ONE CLOCK on the server (`events.rs`): the first at random 6–10 min, then 12–20 min after the last ENDED, never two at once, the drop race one kind of the pool | `coopevent.mjs` 92/92, `coopdrop.mjs` 47/47, `coophill.mjs`, `coopall.mjs` |
| §4 rain | the relief, puddles and rings only off the made ways (`Terrain.ts`); on a way the wet's grip loss a third (`Vehicle.surfaceAt`: `wet × (1 − 0.7·track)` ≈ 0.1), no mud | `dirtshots.mjs` in rain, `npm run test:drivetrain` |
| §5 petrol | `fuel.ts` (a tank by the car's size, ~30 min a full one, the burn by throttle), the gauge under the speed, the cockpits' needle, empty: the engine dies and the car rolls; MILEAGE (upgrades.ts, −12 / −25 %, then a tank ×1.5); CANS (5 × 50 ◆, a quarter tank, the wheel or on foot by the car); SIX STATIONS (`pumpDefs.ts`, `Locations.fuelStation`, Builder-made) + the four shops' pumps, a yellow circle each (`Pumps.ts`), on the map; the card: FILL by the litre (120 ◆ a tank), BUY CANS; the companion's car fills with yours; co-op: a can given (`fuel` on the wire) | `fueltest.mjs`, `coopfuel.mjs` 8/8, `fuelphone.mjs` (the cards on a phone, 360 and 340 px tall), `garagetest.mjs`, `npm run test:upgrades`, `?pumps=0` the A/B |
| §6 the parachute | bought in a yellow circle by each strip's yard (150 ◆, one carried — `Chute.ts ChuteShops`); only a parachute gets anyone out in flight (else sat on, out once landed); THE FALL (~47 m/s), opened with Space or by itself at 150 m, steered A / D, W / S, the landing's steps — opened too low it isn't full by the ground: down hard (`ChuteFlight`); the canopy and pack built in code (`canopyGeometry` — nine cells, the lines; `packGeometry`), the clips in Blender (`fight.py SET=chute` → `chute.glb`: chute_fall, chute_hang, chute_land); the companion jumps with you and lands near; co-op: Foot + HITCHED (+ AIM falling) on the wire, `pilot` — the server picks the new pilot (two aboard: the other; three or four: one at random, the same on every screen), the same for a pilot whose game closed in the air | `chutetest.mjs` (buy; no parachute stays in; a jump at 600 m, Space at 360 m, D turns, STEERED TO A POINT 150 m off — down 1.7 m from it; the companion; a 30 m jump: hurt), `coopchute.mjs` 20/20 (four aboard), `coopplanedrop.mjs` (the random pick followed), `zfight.mjs` / `insideout.mjs` on the canopy and pack: clean |

**What it costs** (`abq.mjs "|pumps=0" pump,spawn`, ULTRA 1080p uncapped, interleaved): a station in view 2.40 vs 2.29 ms,
the spawn 4.48 vs 4.74 — both inside the run's noise; on the phone profile (`CPU=4`) 21.2 vs 21.1 ms at a station, 36.1
vs 36.5 at the spawn — nothing measurable. The parachute: 2 draws (~530 + 12 triangles) while someone is in the air;
the circles a draw each within 400 m; the cards and the gauge write to the page only when a value changes. `chute.glb`
(40 kB) loads after PLAY. The download to PLAY: 23.17 MB (`download.mjs`).

**What bit, fixed on the way** — a remote plane's speed read 0 on a long frame (the jump wasn't seen as a jump); then held
at its last value once it stopped (a passenger waiting to get out never did) — now eased on frames it moved, 0 after a
quarter second still; the server's seat moves arrive before the jump's pose (the passengers counted from the pick); a
parachute's state sent on the socket at once (a lost pose left a canopy over a landed player); the companion's fall
stepped every frame (it froze once you were down); the canopy's lines turned each its own way (they lay in one plane at
the riser); the landing camera kept out of the crowns; the pump's and parachute's cards marked `oth-solo` (the co-op
harnesses read them as the room's card) and, on a phone, put under the toasts.
