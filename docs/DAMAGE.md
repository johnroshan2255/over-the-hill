# Car damage — GTA IV's way (2026-11-21)

**State: built and checked on the PC in headless Chrome (`scripts/harness/damagetest.mjs`, `ramtest.mjs`). Not yet
run on a phone. What is left, and what still bites: `docs/NEXT_damage.md`.** Round 2, the same day, after the user
played it: the spare wheel on the tail takes a knock (§3.4b), a dent keeps the car's own colour (§3.1), and the
enemy's car meets yours at its own body and no longer springs back off it (§2, `docs/NEXT_damage.md` §1). The setting — SETTINGS › PLAY › CAR DAMAGE — is **on** by default (`?damage=0` is off): the
user asked for it as how cars are; their standing rule is "new optional gameplay off by default", so this default is
my reading and theirs to change.

The user, 2026-11-21: "add damage, how the damage system works in GTA 4 … the real physics: if I hit him, my car and
his take damage … engine damage and all, broken axles, all sorts of things. Check online and make an md file, then
build the damage feature from it. Do everything with Blender and PlayCanvas."

Code: `frontend/src/oth/Damage.ts` (one car's state — `CarDamage`; what is seen of it — `DamageFx`), its numbers from
this file (`node scripts/oth/damage.mjs` → `proto/damage.json`), the pieces from Blender
(`scripts/oth/damage.py` → `src/assets/models/damage/debris.glb`, `crack.png`).

## 1. What GTA IV does (looked up)

| what | how GTA IV does it | source |
|---|---|---|
| the body | not pre-modelled dented parts: any part of the shell flexes and crumples by the force and the direction of the blow | gta.fandom.com/wiki/Vehicle_Damage, grandtheftwiki.com/Vehicle_Damage |
| axles and wheels | a side blow bends an axle: the wheel leans (camber), may lock; a hard frontal / rear blow bends it till it no longer turns and its wheel drags; a blow on a quarter panel spoils the suspension and the handling | same |
| tyres | burst by bullets or hard blows; a flat tyre breaks up with speed and leaves the bare rim | same |
| engine | blows and bullets near the engine bay wear it: it loses power, smokes, stalls, in the end burns | same |
| fire | after enough damage the car burns and then explodes; whoever is near is set alight | same |
| doors, lamps, glass | an opened door can be torn off; lamps and panes break where they are hit; a hard frontal crash can throw the driver through the windscreen | same |
| per-car numbers | `handling.dat`: `fCollisionDamageMult`, `fWeaponDamageMult`, `fDeformationDamageMult`, `fEngineDamageMult` | grandtheftwiki.com/GTA_IV_Handling.dat_Breakdown |

Not found: GTA IV's own engine-health thresholds. The well-known 0–1000 scale with smoke at 650 / 550 / 390 and fire
at 250 is **San Andreas'** (open.mp/docs/scripting/resources/vehiclehealth) — used here as the shape of the curve, and
said so. From memory, not from a page read this session: in GTA IV crashes alone wear the engine out (it stalls and
will not start) and it is gunfire that sets a car alight — which is how fire is ruled here (§3.6).

## 2. The physics here

- **Your car** is a dynamic Rapier body (`gameplay/vehicle/VehicleSim.ts`), 60 Hz. Its tyre, damper and drag forces
  are *added forces*; its springs are the vehicle controller's impulses, put on before the world's step.
- **A crash is a change of velocity that was not the car's own doing.** `Vehicle.watchEnd` notes the body's velocity
  and the forces it has put on itself; after the world's step `Vehicle.crashWatch` takes those forces and gravity out
  of the change. What is left came from what it ran into. Driving, braking, cornering, a minute on the autopilot: 0.00
  m/s left (measured). A wall at 10 / 14 / 20 m/s: 9.7 / 14.1 / 20.1 m/s. From `crash.minDv` it is a **blow**.
- **Where, and against what**: on a blow's step only, the body's contact pairs (`world.contactPairsWith` /
  `contactPair`): the middle of every contact point within 8 cm of touching, in the body's own space, the deeper the
  heavier; the nearest's body is the other one; the ΔV taken *at that point* (the body's turn counted). Not the
  solver's contacts and impulses: the body's CCD runs a hard step in pieces and leaves those at zero (measured: 2 127
  manifolds against a wall, 607 with points, none with an impulse). Nothing touching (the enemy's scripted ram, a
  blast: impulses): the face of the body's box the push came through.
- **A hard landing** is not a contact: the wheel's shock comes down on its stops (`TruckSim.hardHit`, the shaft's
  closing speed — about the speed of the fall). One landing, one blow to that wheel's axle, of the hardest it came down.
- **His car** (the enemy's / the companion's) is a kinematic body posed along your way — it feels nothing by itself.
  When your blow's other body is his (or it lands within 0.15 s of his ram), `Companion.carBlow` gives his car the
  same blow the other way: the same ΔV, the contact point in his car's space. What is solid of it is its own shape
  (its exact mesh, and its inner solid in 0.6 m sections), not a box round its mirrors and bars; his ram is a dead
  blow — half of what he closed at to each car, at the point his nose met yours (`Vehicle.hitHint`). One crash is
  one blow: for a third of a second only a harder one counts.
- **Bullets** (`Weapons.ts fly()` → the host's `struck`): a round that stops on a car's body is a small blow at that
  point with its own table (`shot`).
- A car **put** somewhere (brought to you, set down at a camp, the crossing) is no blow: the watch sees the jump.

## 3. What a blow does

1. **The shell crumples — as metal does, not as rubber** (made again 2026-11-25; the user: "some parts get stretched
   out like elastic — it must be like real-world car damage"). The car's own body and glass vertices (each car's own
   merged copy; the driver's door gets its own) are moved by one SMOOTH field of where they are — so what lies
   together moves together: a door's skin and the body round it, a panel's outer and inner layers, a seam's two
   vertices. (The first cut gave each vertex its own random share and a random shove sideways: neighbours went
   different ways — spikes, the door torn from the body in black holes, an inner layer through the outer, a
   windscreen's two triangles drawn out into a shard; `scripts/harness/dentshot.mjs` measured edges 33–67× their
   length after one crash.) Two parts:
   - **the push**: along the blow, deepest at the middle and easing to nothing at its radius (smooth: its slope is
     at most ~0.4, a few per cent of stretch), never further than `maxDepth` from where a vertex began, eased out to
     nothing at the cabin's cell (the middle half of the length, `cabinCell` of the width, four fifths of the height);
   - **the creases**: where the push shortens a panel that lies along the blow (a bonnet hit on the nose, a flank on
     the tail) the metal can't shrink — it folds. Each vertex keeps how far its panel has been squashed (`maxSquash`
     at most), and the fold's height is what keeps the panel's length: a wave of `wavelength` (m) across the blow,
     height (λ / π)·√squash × `amp`, out along the panel's own outward face (both layers of a panel the same way).
   - **glass doesn't bend**: a pane whose frame has been pushed more than `glassBends` (m) out of shape bursts.
   - **measured** (`scripts/harness/dentshot.mjs`: a crash's run of blows — a hard corner, a side swipe, six knocks in a
     scrape, the corner again, the tail, a round): every edge of the shell against the works'. Before → after: the
     worst edge 67× its length → +40 % (the off-roader), 33× → +33 % (the E30); the G500 now +37 %; edges stretched
     visibly (> 2 cm and > 30 %) 5 000–6 000 → 0–2. A blow costs 0.2–4 ms (the first a car takes 6–7 ms: its facing
     made); the facing ~0.6 MB a damaged car. Synced as before — the same blows, the same field on every machine
     (`skysync.mjs`: every pane, lamp, wheel, the crush, alike on four pages). The moved vertices' normals are made again from their faces. **The dent is the car's
   own colour** — the light falls on it another way and nothing else changes; what is torn off (the scraps, the
   trim) is the car's colour too. (The first cut scraped the paint to steel there; the user, the same day: "the
   crashed and broken thing will have the same colour, the dent and all".) Only a burnt-out car changes: soot.
2. **Glass**: each pane (a piece of the glass mesh that hangs together) takes what reaches it: cracked — the crack
   pattern drawn over it — then out, its shards on the ground.
3. **Lamps** break when the blow lands on them: no beam from that lamp, no glow; both gone, no light.
4. **Wheels and axles**: a wheel's share of a blow is by how near it landed; a blow from the side goes into both
   wheels of the side it struck, one on the nose or the tail into that end's axle. The axle bends — the wheel leans
   and points out of line (the car pulls to that side), grips less, drags; past `jam` it grinds on its broken axle — a
   drag of `jamDrag` of the weight on it (2026-11-29: till then a jammed wheel was LOCKED, a brake of 10⁵ N·m — one
   jammed wheel and the car crept 9 m in 8 s at full throttle, four and it stood: the user, "sometimes the car won't go
   even on a straight road, like there's a rock there". GTA IV never locks a wheel: the car limps to a garage); past
   `tearOff` in a blow of `tearOffDv` the wheel comes off and rolls away, the corner on its hub (scraping: `hubDrag`
   of its weight). Every drag is a share of the weight on the wheel — `bendDrag` at the most bend, a flat's
   `flat.drag` — not a torque (400 and 250 N·m till 2026-11-29: next to nothing to the off-roader, and an E30's four
   bent wheels stood it still). The worst — four wheels jammed and flat — drags as a 10 % hill: on its rims, a rear-wheel-drive car still pushes harder than that (18 % of its weight), so it limps. A
   tyre bursts in a
   hard enough blow, a hard enough landing, or by a round: it rides on its rim.
   **4b. The spare wheel** on the tail (six of the 21 cars carry one; no model names it — it is found: the rearmost
   of the body that is a wheel's round, `CarDamage.findSpare`): a blow that lands on it is taken by the tyre —
   `spare.cushion` of it reaches the car, half of that again the glass over it (`spare.glass`), the rubber itself
   keeps `spare.give` of a dent; a round stops in it. Measured on the off-roader, 9 m/s from behind: on the spare
   no window cracks, the tyre dents 9 mm, the tail 4 cm; the same blow beside it cracks two windows, 23 cm.
5. **Engine**: by how much of the blow is in its bay (the front three tenths, under the bonnet). Steam, grey smoke,
   black smoke and misfires, dead at 0 — the power falling all the way (`engine.power`).
6. **Fire**: under `fireAt`, a round into the bay or a blow of `fireDv` there sets it alight; it burns `burnTicks`
   and goes up: the blast, a burnt shell, every pane, lamp and tyre gone, you thrown out beside it (the enemy out
   of his, most of his strength gone), what stands within `explosion.radius` shoved and hurt.
7. **Debris**: shards, torn metal in the car's colour, a strip of trim — Blender's pieces, thrown by the blow, lying
   where they fall for `debris.lifeTicks`.

**The enemy's car** drives by what is left of it (`CarDamage.drive`); its engine dead, he gets out and comes on foot;
well away from the wreck (or 12 s on) another car is brought him.

**Repair**: resting at a camp mends the car for nothing; the wheel has REPAIR (stopped): the price by what is broken,
or what you have if that is less.

**Sound** (`OthAudio.impact`, made in the page — nothing loaded): the thud and crunch of a crash by how hard, glass
going, the blast. A dead engine is silent.

## 4. The numbers

Times in the server's 20 Hz ticks. Speeds in m/s.

```json
{
  "id": "damage",
  "crash": { "minDv": 2.5, "maxDv": 30 },
  "deform": {
    "radius": { "base": 0.35, "perDv": 0.11, "max": 1.6 },
    "depthPerDv": 0.022,
    "maxPerHit": 0.45,
    "maxDepth": 0.6,
    "buckle": { "wavelength": 0.22, "amp": 1.0, "maxSquash": 0.55 },
    "glassBends": 0.05,
    "cabinCell": 0.72
  },
  "glass": { "crackDv": 2.5, "shatterDv": 5.0, "radius": 0.9 },
  "lamp": { "breakDv": 3.0, "radius": 0.35 },
  "door": { "openFrom": 0.25, "tearDv": 4.0, "reach": 0.45 },
  "spare": { "cushion": 0.45, "give": 0.12, "glass": 0.5 },
  "wheel": {
    "radius": 0.75,
    "bendFromDv": 7,
    "bendPerDv": 0.006,
    "maxCamber": 0.21,
    "toePerCamber": 0.35,
    "gripLoss": 0.45,
    "bendDrag": 0.03,
    "jam": 0.24,
    "jamDrag": 0.05,
    "hubDrag": 0.12,
    "tearOff": 0.25,
    "tearOffDv": 20,
    "burstDv": 15,
    "flat": { "radius": 0.8, "grip": 0.55, "drag": 0.03 },
    "hub": { "radius": 0.4, "grip": 0.35 }
  },
  "landing": { "bendFrom": 11, "bendPerMs": 0.012, "burstFrom": 15 },
  "engine": {
    "health": 1000,
    "bayDamagePerDv": 12,
    "elsewherePerDv": 1.5,
    "steamAt": 650,
    "smokeAt": 450,
    "misfireAt": 300,
    "fireAt": 250,
    "fireDv": 16,
    "power": [[1000, 1.0], [650, 0.92], [450, 0.75], [300, 0.5], [120, 0.3], [0, 0.0]],
    "burnTicks": 200
  },
  "shot": { "engine": 14, "glassCracks": 1, "glassShatters": 3, "dentDv": 2.2 },
  "explosion": { "radius": 9, "pushDv": 7, "hurt": 70 },
  "debris": { "max": 48, "lifeTicks": 400 },
  "repair": { "coinsPerPoint": 0.05, "minCoins": 5, "campFree": false }
}
```

What they come to (`node scripts/oth/damage.mjs`), and what was measured against a wall (`damagetest.mjs`, the
off-roader):

| into a wall at | the blow | the shell gave | engine left | also |
|---|---|---|---|---|
| 5 m/s (18 km/h) | 4.4 m/s | 4 cm | 978 | |
| 10 m/s (36 km/h) | 9.7 m/s | 16 cm | 914 | both headlamps; the front axle 0.1° |
| 14 m/s (50 km/h) | 14.0 m/s | 25 cm | 862 | the windscreen cracked; the front axle 0.4° |
| 20 m/s (72 km/h) | 20.1 m/s | 39 cm | 789 | the windscreen out; the front axle 0.7° |

("gave": the furthest any vertex moved — the crease's deepest fold, not the dent's mean.)
Sideways into a wall at 6 m/s (22 km/h): that side dented 10 cm, no axle touched. At 14 m/s (50 km/h): that side's
axles 2.1°, its wheels 0.7° out of line, none jammed — it drives on, pulling. Landings (measured): 1.5 m and 4 m —
nothing; 10 m — every axle 1–2°, none jammed, no tyre; 14 m — two tyres burst, the axles 3–4°.
53 rounds into the bay set the engine alight; it burns 10 s.

**Made gentler, 2026-11-30** (the user: "the car gets damage too fast and the axle broke too fast — some body damage is
okay, but now the axle and all the tyres get serious damage too fast"). Measured first — two minutes cross-country,
the throttle held (scratch `dmgdrive.mjs`): every one of 8 knocks bent an axle, landings off bumps bent them too —
three axles JAMMED, a tyre flat, the engine at 203. Two causes:
- **every knock over 1.5 m/s bent an axle**: now only what a blow has over `wheel.bendFromDv` (7 m/s, 25 km/h) bends
  one, at a third of the rate (`bendPerDv` 0.018 → 0.006); jammed at 14° (was 9°); a tyre bursts in a blow of 15 m/s
  (was 9); a wheel comes off past 14° in a blow of 20 (was 11° and 14). Knocks under `crash.minDv` 2.5 m/s (9 km/h,
  was 1.5) do nothing at all;
- **a landing read the suspension's spike, not the car's fall** — a 3 m drop (the car falling at 7.7 m/s) read 19.5
  m/s on one wheel: its tyre burst. Now no harder than the body itself fell (`Vehicle.crashWatch`), and an axle bends
  only past 11 m/s of it (a 6 m fall; was 6.2), a tyre bursts past 15 (an 11 m fall; was 10).
- the engine takes less: 12 a m/s over in its bay (was 30), 1.5 elsewhere (was 5).
The body dents as before. The same two minutes, twice, crashes up to 63 km/h among them: axles under 1.5°, no flat, no
jam, the engine at 581 and 727.

## 5. What it costs (measured 2026-11-21, the Mac, headless Chrome)

| | |
|---|---|
| the picture, nothing damaged | the same: `pixcmp "damage=0\|"` at the spawn and the forest — fewer pixels differ than between two shots of the same build (the dust and exhaust move) |
| the frame, nothing damaged | ULTRA 1080p spawn 2.03 ms against 2.06 off, forest 2.19 against 2.29; LOW spawn 1.31 against 1.30 — no difference above the noise (`abq "damage=0\|"`, 4 interleaved reps) |
| a blow's frame | one pass over the car's 72 627 vertices and its triangles: 0.6–1.3 ms for a 14 m/s blow (13 000 vertices moved; run to run), the first — its copies made — up to 2.7 ms; the scan of the contacts (not timed apart). Then the buffers sent again — at most 12 times a second |
| memory | one float a vertex from the start (0.3 MB a car); at the first blow, the shell as it left the works kept (about 2.6 MB a car) |
| debris, flames | an instanced draw per kind of piece (5) and one for the flames, each only while some are alive; smoke rides the dust's ring |
| the enemy's car on yours | his way made in the physics' steps: 0.08 ms a step; the try of his nose against your car's inner pieces, only in the steps the two could meet: 0.17 ms (the worst 1.1); his solid body made once, as his car appears: 12 ms. `companioncost.mjs`, the enemy in his car: 0.29 ms a frame in all |

Not measured: any of it on a phone. The blow's pass will be several times longer there — once, in the frame of
the crash.

## 5b. Kept (2026-12-04)

The user: changing cars and back mended it for nothing, and the garage's REPAIR could be skipped that way. Now a car's
damage stays with it:

- **Changing cars** (the garage's VEHICLE tab, PAUSE › GARAGE): the car left is copied as it is (`CarDamage.snapshot`:
  the shell's dents and creases, the glass, the wheels, the lamps, the doors torn off, the engine, a fire still burning)
  into `Vehicle.dented`, and put back on it when it's built again (`restore`). A copy that doesn't fit the shell built
  (another model's meshes) is made again from its BLOWS instead (`replay`).
- **A reload**: each damaged car's blows (`CarDamage.log` — the crashes, landings, doors and the blast as told to the
  others, at most 160; ~120 bytes for a few crashes) saved with the journey (save.ts `damage`, checked as it's read:
  `cleanDamageLog`) and replayed when it's built (`Vehicle.keepLogs`).
- **Co-op**: the server keeps a car's blows till its owner changes car (`world.rs` `dents`, cleared on `ride`). A car
  come back damaged has its blows told again after the `ride` (`CarDamage.retell` in main.ts `tellDamage`); the
  others' copy waits for the car the blows are of (`Remotes.damageOf` — a blow told while their copy was still the last
  car was thrown away with it); and after a reconnect (a new member on the server: whole) they're told again too
  (`Session.onRejoin`).
- Checks: `scripts/harness/keepdamage.mjs` (A crashed → B → A: the same shell to the vertex; mended stays mended; the
  replay; a reload), `scripts/harness/coopkeepdamage.mjs` (the server and the dev server: the other player sees it
  dented again; a player joining after; a line dropped and back).

**The player's, in co-op too (2026-12-10 — the user: "if the car has broken, then when we continue the next day the
issues still need to persist for that user")**: the journey's save kept the damage but only a SOLO journey is saved —
a car wrecked in a co-op room came back whole the next time its player joined. Now every damaged car's blows are kept
apart (`save.ts saveDamage` / `loadDamage`, `overhill.damage.v1`), written with every save in solo AND co-op, read at
every start (an older save's own list if none is kept yet), and told to the room as ever (`retell`). A NEW GAME erases
it. `scripts/harness/damagenextday.mjs` (one browser profile, the browser closed between "days"): crashed in a room →
the next day another room, the same damage, and the other player sees it dented → the day after, solo, the same →
mended, then co-op: whole → crashed again, NEW GAME: whole — ALL PASS; `keepdamage.mjs`, `coopkeepdamage.mjs` still pass.

## 5c. Car on car (2026-12-11)

Another player's car and the friend's can be rammed and pushed now (docs/PUSH.md). A blow between two cars is the
TWO-WEIGHT one: `Vehicle.pushWatch` gives your car back its share before `crashWatch` reads the step, so the dent is
what a car of that weight does, not a wall's; the struck player's car is dented by the impulse its own game adds
(`shoveApply`, before `crashWatch`); the friend's by its own deepest contact (`Companion.ownBlow`), never twice for one
blow. `damagetest.mjs` unchanged by it (its one failing mark, the autopilot's first minute off the knoll, fails the
same with `?push=0&compcar=old`).

## 6. What's left

**The hand-off, in order, with what bites: `docs/NEXT_damage.md`.** In short:

- **The phone**: play it there; time a blow's frame on the Snapdragon.
- **A door torn off** (built 2026-12-01 — GTA IV's): a door standing open (more than `door.openFrom` of its swing) is
  torn from its hinges by a crash of `door.tearDv` m/s or more landing within its half-length + `door.reach` m of the
  open door's middle (or of its hinge). It goes from the car — the body's own copy hidden, the pivot's too — and is
  thrown, a loose piece that tumbles and lies flat (`DamageFx.door`, gone with the debris after 20 s); the hole stays
  till the car is mended (`repair`). A door torn off costs 120 points (6 ◆) to mend. On the wire: a `dent` of kind
  `door` (`dv` its index) — the others tear the same door off the car they draw (`scripts/harness/doortear.mjs`).
- **Saved**: the damage is the session's — a reload, or another car from the garage, is whole.
- **Co-op**: done (2026-11-24/25) — every blow, a hard landing, the car going up, the repair: on the wire (`dent`), the others' copy of your car the same to the vertex (`scripts/harness/skysync.mjs` compares the crush, every pane, lamp, wheel, the engine on every page, a late joiner's too). Not shared: a blow while your door stands open (it misses the door here, not there).
- **The bike**: takes none.
- **The trailer**: its hitch pulls on the car through the solver — a hard jerk could read as a blow. Not tried.
- **Per-car numbers** (GTA IV's `handling.dat` multipliers): one table for every car now; the engine's bay is taken
  to be at the front.
- **Deeper**: the collider does not crumple with the shell; a flat tyre does not come off its rim with speed; no
  one is set alight by a fire, only knocked down by the blast.
- `scripts/harness/companion.mjs` failed "he pulls up and gets out of his car" in 2 runs of 10 while this was built
  and passed the rest; the cause was not found (the harness now prints the state when it does).

**2026-12-03 — the cabin through the body under a dent** (the user: "inside my car the colour is vibrating"): the body's
inner faces 3.7–4 mm behind the cabin came through it when dented. Cut away at load (`src/assets/underCabin.ts`,
`?cabcut=0`): a dented off-roader 5.47 → 0.14 m² within 4 mm — docs/ZFIGHT.md.
