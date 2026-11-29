# The drive's frame rate — a plan (2026-11-29)

The user: *"with Shift + V the free camera flies so fast and there's no fps drop at all; driving normally drops fps —
why?"*, then *"don't add colliders where we're not, like culling; nothing physics-related needs to work far away"*,
*"make a plan for the whole optimization, and compare with the free camera"*. The players are on Chromebooks and
phones ([[players-chromebook-mobile]]): every step is judged there first, then the PC.

## Why driving drops and the free camera doesn't

The free camera only draws the world from a new place. Driving does that and everything that hangs off the car — and
the PHYSICS CIRCLE round the car (`Physics.follow`) is rebuilt as the car moves; the camera alone never moves it.
Measured here (the PC, unthrottled, the live game — `counts.mjs` in the session's scratchpad):

| what | when | PC | a phone (×4–5, est.) |
|---|---|---|---|
| the scan for what's near: **every** rock (5 850), prop (317) and tree (44 225) of the valley | every 40 m the car goes (`ROCK_REACH` cell) | **1.5 ms** with nothing new | 6–8 ms |
| …and the new rocks' colliders — each a **convex hull computed** from its points there and then | the same 40 m | **4.1 ms** | 16–20 ms |
| the ground's heightfield tiles (256 m, 3 × 3 round the car) — 3 new ones **in one frame** | every 256 m | ~2.5 ms (9: 7.4) | 10–12 ms |

At 100 km/h that's a 4 ms spike every 1.4 s on the PC — a 16–20 ms one on a phone, on top of a ~40 ms frame (CPU ×4,
`slowdrive.mjs`) — and a bigger one at each tile. That is the "drop while driving". The physics world now: 14 bodies,
547 colliders (97 rock hulls, 25 trunks, 9 tiles).

Then the CAR'S OWN WORK each physics step (VehicleSim — the wheels' rays, the tyres, the drivetrain; ~15 % of a slow
CPU's frame), which the free camera doesn't do either (the car parked is held, `Vehicle.fixed`). And when a frame runs
late the physics catches up — up to **4 steps** a frame (`MAX_SUBSTEPS`), so a slow frame makes the next slower.

## 1 · Measure first: the drive against the free camera (a harness)

`drivecam.mjs` — the same way, the same speed, three ways, interleaved:
- **A — driven**: the car drives the way itself (the autopilot on the GPS route: real physics, real streaming);
- **B — carried**: the car placed along it each frame (`placeAt`: the streaming without the car's simulation);
- **C — free camera**: the car parked at the start, the camera flown along it (V) at the same height and speed.

For each: mean, p95, p99, frames over 33 / 50 / 100 ms, and **what runs in every long frame** (the sampling profiler,
`hitchprof.mjs`'s way) — on the PC uncapped and on a phone's browser at CPU ×4. A − C is the car's whole cost; A − B
its simulation; B − C the streaming. **JUDDER** too: at a constant speed, how evenly the camera moves frame to frame
(the spread of its per-frame travel) — driven vs free — on a 60 and a 144 Hz pace.

## 2 · The physics circle: built a little at a time, ahead, only what's near

1. **A grid, not a scan** — rocks, props and trees indexed once into 40 m cells; a step to a new cell visits only the
   cells that came into reach and those that left (a few dozen objects, not 50 000). 1.5 ms → ~0.05.
2. **The rocks' hulls made once** — the hull of each rock SHAPE computed at load (in its own space); a rock's collider
   is that hull placed and turned (scaled points through a precomputed hull — no hull algorithm in play). 4.1 ms → <1.
3. **A queue with a budget** — what comes into reach is queued, nearest and AHEAD first, and built ~0.5 ms a frame on
   the PC (~1 ms on a phone); what's left goes the same way. Nothing in one frame.
4. **Ahead of the car** — the reach measured from a point the car will be at in ~2 s (its speed × its heading): what
   it drives into is ready before it gets there; behind it, the reach shrinks.
5. **A margin (hysteresis)** — a thing is added at R and dropped only past R + 25 %: driving along an edge doesn't
   build and drop the same rocks over and over.
6. **Smaller reaches** — `ROCK_REACH` 160 m round the car → ~80 m round + the lookahead (fewer hulls in Rapier's
   broad phase every step); trunks / props stay ~70 m. Checked on the car tests (a rock is never missing under a wheel).
7. **The ground tiles** — the next row of tiles built one a frame as the car nears a tile's edge (e.g. 80 m from it),
   never 3 at once; or smaller tiles (128 m) — whichever measures better.

## 3 · Nothing physical works far away

- **Asleep at rest**: a body that stopped (a car you got out of, anything left) sleeps — Rapier skips it till touched;
  the car parked is held already (`Vehicle.parked`), the bike parked has no simulation (`Bike.park`).
- **Frozen when far**: the companion (when on), anything left behind over ~150 m from you — off the step entirely,
  woken as you come near.
- **The winch, the autopilot**: no work unless in use (checked).
- **The other players' cars**: no physics here already (poses from the network) — kept so.

## 4 · The car's own step and the catch-up

- The step measured part by part (the wheels' rays, the tyre model, the drivetrain, damage) on a phone's CPU; the
  allocations in it removed (no garbage a step); the car at a stand with nobody at the controls → asleep.
- **The catch-up capped**: on a slow device at most 2–3 steps a frame (game time eases instead of the frames
  snowballing); the step stays 60 Hz — the car drives the same.
- CCD only when the car is fast.

## 5 · What follows the car — each spread, or only when something changes

Tyre tracks and mud (`TyreTracks.mark` → `mudAt`), dust and spray, the damage's grind, the engine's sound, the minimap
(`Radar` — a redraw only when the view moved a pixel), the GPS (`Guide.track`, re-routing), the survey (2 / s), the
objective (2.5 / s), the chase camera's ray. Each measured on the phone's CPU; any over ~0.1 ms (PC) spread across
frames or done only on a change — never all on the same frame.

## 6 · Judder

The camera, the car's drawn body and its wheels read the INTERPOLATED pose (between the last two physics steps — the
`alpha` PhysicsWorld keeps) every frame; checked on a 144 Hz pace (step 1's judder number), driven as even as free.

## 7 · Then the draws (a second job — the phones)

On a phone's CPU ~22 % of the frame is preparing and sending the draws (the scene's sync, the materials' uniforms) —
the same driven or free. It comes after 2–6, once a real phone's number says how much of the gap is the CPU and how
much the GPU (the user's phone: http://<PC>:5300/, Settings › Play › the FPS counter).

## How each step is judged

- Interleaved A/B per step (`slowdrive.mjs` / `drivecam.mjs`): the phone's browser at CPU ×4 and ×6, the Chromebook's
  (1366×768, the weak-GPU path), the PC uncapped at ULTRA.
- **Goal**: no frame over 2× the median from the streaming (PC); on a phone's CPU none over 50 ms from it; the drive
  as smooth as the free camera (step 1's numbers, side by side); the mean down.
- **Nothing else changes**: the same picture (screenshots before / after), the same car (damagetest, explore,
  kittest, behindtest, the rock drives), the same co-op (coopsession).

## The order

1 (measure) → 2.1 + 2.2 (the scan and the hulls: the biggest, safest) → 2.3–2.5 (the queue, ahead, the margin) →
2.7 (the tiles) → 1 again → 3, 4 (asleep, frozen, the catch-up) → 5 → 6 → 1 again, the numbers in PERF.md → 7 with a
real phone's number. Files: `oth/Physics.ts`, `physics/PhysicsWorld.ts`, `oth/Vehicle.ts`,
`gameplay/vehicle/VehicleSim.ts`, `oth/main.ts`, `oth/TyreTracks.ts`, `oth/Radar.ts`, `oth/Nav.ts`, `oth/Companion.ts`.

## DONE (2026-11-29 / 30) — what was found, what changed, the numbers

**Measured first** (`scripts/harness/drivecam.mjs`: A driven by the autopilot, B carried along A's path, C the free
camera along A's camera path — each in a fresh browser; the production build): on a phone's browser at CPU ×4
**A 56.5 ms (18 fps) · B 33.2 · C 21.7** — the car's own simulation 23 ms a frame, the streaming and the rest 11.

**1 · The physics circle** (`oth/Physics.ts`) — a 40 m grid for the rocks, props and trees (no scan of the valley),
each rock SHAPE's hull made once (its corners placed per rock — `convexMesh`, no hull algorithm in play), a queue built
nearest first ~0.3 ms a call (what's within 30 m — a big rock: its edge — at once), dropped only 25 % past the reach,
the ground in 128 m tiles (5 × 5: ≥ 256 m every way, as before) one a frame. `scripts/harness/streamtest.mjs`: at 9
spots nothing missing once settled, everything within 30 m there right after a jump, the reused hulls' bounds as their
own (0.00 cm); carried 1 km at 25 m/s: the longest follow() call **0.80 ms** (it was 4–7).

**2 · The car's 92 collision hulls → 14** (`gameplay/vehicle/hulls.ts`: 0.6 m cells, 4 cm of gap). Found by taking the
step apart: Rapier's step was ~0.95 ms here while driving, ~0.3 with the car asleep; CCD off, the exact mesh off, the
hulls' ground contacts off each changed little — every collider ON A MOVING BODY costs each step whether it touches
anything or not (a fresh world with the car's body cloned showed it; the profiler files it under "CcdToiComputation",
which is not CCD here — the car's CCD switched off left it unchanged). 14 hulls: none of their volume outside the body
(sampled points tested in the mesh), none in a wheel arch (cut out; merges never bridge one); built faster (a piece kept
as its hull's corners). **The step 0.82 → 0.39 ms** (Rapier's profiler, driving). `?hulls=old` keeps the old ones (the
A/B). `trackdrive.mjs` over 9 tracks both ways, old vs new: the same — line 30's stall and line 60's trouble (a place's
walls by water: flips / off / stalls) happen with the old hulls too (run 3 × each way: the same outcomes).

**3 · The free camera parks the car** (`main.ts flyPark`): it heard the free camera's W A S D and drove off under it,
and ran its whole simulation with nobody in it; now braked to a stand and held (kinematic: no physics), back in at
Shift + V (`flytest.mjs`).

**4 · Judder** — the camera turns after the car's DRAWN (interpolated) heading, not the 60 Hz physics one, and its
speed pull-back is eased (`ChaseCam.ts`, `Vehicle.smoothHeading`). Measured at a steady 144 Hz by the frames' own
timestamps (`judder.mjs` in the session's scratchpad): the car drawn 1.5 %, the camera 1.6 % (the median change of
speed frame to frame) — smooth. (drivecam's first judder figure of 16–31 % came from timing by performance.now() in its
own callback — fixed.)

**Not done, on purpose**: fewer tyre-envelope rays on open ground (it changes the bumps' feel, ~2 %); the catch-up cap
(MAX_SUBSTEPS 4 — only frames over 50 ms meet it); the minimap's redraws (~1.3 %). **Next — §7 the draws**: on a
phone's CPU the scene's sync and the draws are now the largest share (~17–23 %), with the world's update (~12 %); it
waits for a real phone's number.

**The numbers after all of it** (the production build, `drivecam.mjs`, 0.46 km, 45 s):

| | driven (A) | carried (B) | free camera (C) |
|---|---|---|---|
| phone's browser, CPU ×4 — before | 56.5 ms · 18 fps · p95 73.9 · >50 ms 582 | 33.2 · worst 193 · >100 ms 5 | 21.7 |
| phone's browser, CPU ×4 — after | **44.0 ms · 23 fps · p95 62.5 · >50 ms 178** | 30.3 · worst 146 · >100 ms 1 | 21.2 |
| Chromebook's (1366×768, weak GPU path), CPU ×4 — after | 43.8 · 23 fps | 29.3 | 20.9 |
| PC, ULTRA uncapped — before → after | 4.31 → 4.29 ms (233 fps) | 3.83 → 3.83 | 2.97 → 2.85 |

The drive on a phone's CPU 22 % faster, the frames over 50 ms down 70 %; the PC unchanged (it never waited on this).
Also: the streaming re-asked every 10 m too (a car rolling within one 40 m cell had a trunk at the reach's edge never
built — streamtest found it; the old code had the same gap). Left: one frame over 100 ms in a 45 s run on the phone's
CPU (a third of it in JavaScript — the ground cache's bake the most; the camera's, not the car's) — with §7.
