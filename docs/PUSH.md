# PUSH — ramming and pushing another car (2026-12-11)

The user: *"in multiplayer or with the solo companion — say we are going up a hill — I want to hit his car for fun like
in a real GTA game and push his car, budge it, give damage."* Then: *"do co-op and companion both … make sure it adds no
cost … it can give the GTA feel"*, and *"we can't predict what car others use, so check it with different cars, 4 people
in a room with 4 different cars attacking each other."*

Before this, another car was a WALL: another player's car and the companion's are kinematic bodies (moved where the
network / his driving puts them), and a kinematic body has no end of weight. Your car stopped dead on it; it never moved.

Both are fixed, each its own way — the two problems are different.

| | switch (the A/B) | harness |
|---|---|---|
| co-op: another player's car | `?push=0` | `coopram.mjs` (two players, `CARA` / `CARB`), `coopram4.mjs` (four players, four cars) |
| solo: the companion's car | `?compcar=old` | `compram.mjs` (`CAR=` — every car of the garage) |

## 1 · Co-op: the blow shared, told, and made up

Another player's car is simulated on THEIR machine; yours only draws it. So a push has three parts.

**Shared (your game, `Vehicle.pushWatch`).** Each physics step your car touches another player's car (a contact within
6 cm), the step's change of your speed that was not your car's own doing — Δv — is what a wall would have done to
you. Two cars share a blow by their weights: with `k = yours ÷ (yours + theirs)`, your car is given back `k·Δv` of
what the wall took (`v −= Δv·k`) and the other car is owed the same the other way (`−Δv·k`). Two equal cars halve
it; a 1 150 kg Steppe into a 3 021 kg Offroader (k 0.28) keeps a quarter and gives a quarter — it budges the truck and
stalls on it; the truck into the Steppe (k 0.72) hardly slows and sends it a long way. (Rapier's solver impulses read zero under CCD substeps — hence
the velocities.)

**Drawn at once (`Remotes.target` / `pushStep` / `shoved`).** The other car's proxy on your screen is shoved by what it
is owed straight away — you never wait a round trip to see the car you hit move: an offset on top of its network pose,
slid out by a tyre's numbers (`PUSH_SLIDE` 6.5 m/s² sideways, `PUSH_ROLL` 1.2 rolling, `PUSH_STOOD` 5 standing on its
brakes, `PUSH_SPIN` 0.45), turned by the blow's lever arm, and handed back to the network pose after the lag
(`(rtt + 2·delay)`, 0.08–0.7 s) through a short history — by then the other game's own car has moved and the two agree.
The proxy's next kinematic step is nudged in the same step, so your car does not stop on a wall that is about to move.

**Told (`shove` on the wire — intent 109, event 82: `to`/`sid`, `dvx`, `dvz`, `x`, `z`).** The push is sent to the
struck player alone — summed, at most every 120 ms, nothing under 0.05 m/s. The server (`world.rs`) passes it on if it
is sane: both in the room, finite, ≤ 40 m/s, the shover AND the shoved each within 30 m of where it says (by the
poses the server has — nobody is flung from across the room by a client made to); the connection's flood limit covers it. The struck game keeps a ledger a
shover (`Vehicle.ledger`): what its own physics already felt from that car's proxy (L), what it was told (R), what it
has added (A) — and adds only what is MISSING along R, as an impulse at the height of its centre of mass (no roll),
between `pushWatch` and `crashWatch`, so the blow dents it as any other. Never counted twice. A parked, held car wakes
for it (`knocked()`), and when a moving car is within 7 m (`pushComing`).

## 2 · Solo: the companion's car a real car when yours meets it

His car is, as it was, moved where his driving puts it — he follows your way anywhere, holds on any slope, parks where he
stops. The moment YOUR car is going at it and a second or less off (`Companion.wantSim`), it becomes a car of the
physics — your car's own kind (`TruckSim`: its weight, wheels, springs, tyres); at rest again and yours no longer on it
(0.8 s), it is his driving's once more, from wherever that left it. GTA's own way with its traffic: scripted till struck.

- **Bound on bound (`carBound`, `Groups.CarBound`).** Each of the two cars carries ONE convex solid — the hull of its
  body's furthest points in 126 directions — that meets the other's and nothing else in the world. Tried first and
  dropped, each measured in `compram.mjs`: body mesh on body mesh (Rapier does make contacts between two triangle
  meshes; two hollow shells clamp — 365 contacts, your car held under full throttle, free the moment his was lifted
  away), and inner pieces on inner pieces (sparse sets: at 13 m/s yours went through his).
- **Knocked (`shoveAcc`, `knockT`).** More change of speed in a step than his driving made → he lets go of the wheel for
  0.9–2.5 s. The first moments he is thrown — off the brake; then on it (`footBrake` — `brake` is the arcade drift's tap
  and no brake at all).
- **The slide (`slide`, `KNOCK_SLIDE` 5 m/s²).** The sim's tyres hold a standing car sideways like a kerb (0.8 m/s
  taken off it a step: a T-bone at 32 km/h moved him 0.46 m). Knocked, his car keeps the way the blow sent it, let go
  at 5 m/s² — dirt — after the tyres' say each step: v²/10 m of slide.
- **Damage.** Yours by its crash watch, as ever; his by his own (`ownBlow` — the deepest contact with another body),
  not twice for one blow.
- **After.** He takes your way again from where it left him (`offWay`); if you get out there, so does he
  (`fromKnock`). Rolled over for 1.5 s: set on his wheels. Stuck or tipped while driving as a car of the physics: helped
  on as before for 6 s (`scriptT`).
- A parked car of his: on its handbrake (the rear wheels) on the flat, so leaning on it budges it; all four over ~10°.
- **Nothing made at a meeting (`kept`, `kin`, `warm`).** His car's two solids — his driving's (kinematic) and the
  physics' (the `TruckSim`, its body's triangle mesh, its bound) — are each made ONCE a car of his and swapped: the one
  not in use is disabled (out of the world's stepping: nothing meets it, nothing steps it). Made at the meeting it was a
  7–12 ms call on the Mac the frame before the blow — a visible hitch on a phone; now 0.7–0.8 ms
  (`compcarcost.mjs`). The physics' one is made a second after his car first stands in the world; your car's bound is
  kept on beside it. `?compkeep=0`: made each meeting, as first built.

All day a car of the physics within 35 m of you was tried first: his parked car crept down slopes and he pulled up in
odd places on rough ground (`companion.mjs`). The meeting is all that needed to be real.

## 3 · Checks (all on the Mac, headless Chrome, tier low; each co-op run against a fresh server — `coopsuite.sh`)

**The companion's car, every car of the garage** (`compram.mjs`, `CAR=` — his car is the model yours is). Your car set
12 m off his and sent at him, no gas. 19 of 19 pass. Metres his car went:

| car | T-bone 32 km/h | T-bone 54 km/h | head-on 54 km/h (with his drive back) | parked, from behind 25 km/h | least upright |
|---|---|---|---|---|---|
| offroader | 1.68 | 5.87 | 8.52 | 0.64 | 0.99 |
| boar | 2.79 | 10.22 | 17.04 | 0.81 | 0.99 |
| bronc | 1.77 | 6.31 | 14.87 | 0.65 | 1.00 |
| eightyeight | 4.17 | 10.37 | 16.99 | 0.70 | 1.00 |
| forty | 1.56 | 7.30 | 7.04 | 0.66 | 0.99 |
| fortyfive | 4.50 | 10.33 | 14.52 | 0.93 | 1.00 |
| gelande | 1.74 | 5.91 | 8.86 | 0.79 | 1.00 |
| grandwagon | 1.75 | 6.05 | 13.43 | 0.87 | 0.99 |
| guardian | 3.78 | 6.30 | 15.57 | 0.65 | 0.94 |
| lynx | 4.70 | 11.70 | 13.39 | 1.65 | 0.96 |
| powerline | 1.93 | 5.89 | 19.86 | 1.13 | 0.99 |
| scoutling | 5.65 | 8.31 | 12.60 | 0.71 | 1.00 |
| seventy | 2.67 | 7.61 | 17.09 | 0.76 | 1.00 |
| sierra | 1.92 | 7.51 | 9.20 | 0.61 | 0.98 |
| squarebody | 1.82 | 7.12 | 13.85 | 1.06 | 1.00 |
| steppe | 4.24 | 8.02 | 12.80 | 0.68 | 0.99 |
| wagon63 | 1.88 | 7.40 | 13.87 | 0.82 | 0.99 |
| wayfarer | 1.88 | 9.53 | 18.74 | 0.94 | 0.99 |
| woodbox | 1.94 | 5.60 | 14.50 | 1.10 | 1.00 |

Each also: yours not stopped dead (11–13 km/h left after a 32 km/h blow — a wall leaves ~0), both dented, neither
thrown (≤ 1.2 m over the ground) nor rolled over, your car free to back away, he drives on after you, no page errors.
The numbers move run to run with where a blow lands (a T-bone at 54: 5–11 m). A Lynx — tall, narrow — went up on two
wheels once (upright 0.59) and came down on four; a car over for 1.5 s is set on its wheels.
The older ones still pass: `companion.mjs` (follows, pulls up, gets out, keeps up on foot), `compwinch.mjs` (the tow).

**Co-op, two players** (`coopram.mjs`, `CARA` rams `CARB`; metres the struck car went on ITS OWN screen):

| rammer → struck | k | T-bone 32 km/h | 54 km/h | held push (W, 3 s) | parked, 25 km/h | the two screens apart |
|---|---|---|---|---|---|---|
| offroader → offroader | 0.50 | 2.88 | 7.82 | 6.21 | 0.88 | 0.00 m |
| powerline → bronc | 0.61 | 9.11 | 21.60 | 11.06 | 5.82 | 0.02 m |
| offroader → steppe | 0.72 | 13.09 | 23.24 | 34.33 | 2.15 | 0.01 m |
| steppe → offroader | 0.28 | 0.75 | 2.92 | 0.79 (then it stalls on the truck) | 0.42 | 0.00 m |

So the weights show, as they should: a light car sent far by a heavy one — it is turned to face the push and rolls on
its own wheels, no brake on in an empty seat —, a heavy one budged by a light one. `Q=push=0` (the A/B) fails the
lot: a wall.

**Co-op, four players, four different cars** (`coopram4.mjs` — offroader 3 021 kg, scoutling 1 320, boar 2 575,
wagon63 1 900; `CARS=` any four): each rams the next at 43 km/h, the other two watching from 18 m — the struck car's
place checked on all THREE other screens against its own game's —

| | k | pushed | the other three screens off by |
|---|---|---|---|
| offroader → scoutling | 0.70 | 27.94 m | 0.47 m |
| scoutling → boar | 0.34 | 2.17 m | 0.00 m |
| boar → wagon63 | 0.58 | 8.66 m | 0.00 m |
| wagon63 → offroader | 0.39 | 4.03 m | 0.00 m |

— then THE MELEE: all four from 11 m at one point, W for 4 s: nobody thrown, every position a number, every car where
its own game has it on every screen (≤ 0.45 m), dented, no page errors, the server's panics 0.

**What it found, fixed:** a second ram right after a long push did nothing (the harness's: her car was set down aside
of his and went past his nose — `send` now faces his car); his car made a car of the physics at the meeting was a
7–12 ms call (→ kept, above); the companion's harness's cars ended in the lake after three blows (the flat ground
there IS the shore — the blows are sent away from the water now).

**Not this work's, seen on the way:** `damagetest.mjs`' "the autopilot drove > 150 m in its first minute" fails —
60–80 m at 10 km/h off the knoll, a bump on the way — the same with `?push=0&compcar=old`: the knoll start's
(2026-12-09), not the push's. Open.

## 3b · At the screen's own rate — 144 Hz (2026-12-11, night — on the Windows laptop)

Everything above ran in headless Chrome on the Mac, which draws at 60 Hz: a frame a physics step. The laptop's runs at
its screen's 144 Hz (frames of 7 ms to the step's 16.7), and there `coopram.mjs` FAILED on the committed code: hers
kept 2.4–2.5 km/h of a 32 km/h T-bone (a wall's: ~0; the Mac's 11–13), a parked car moved 0.45–0.50 m, a held push
left hers at 0.8 km/h. With `?fpscap=60` the same build passed everything. Two causes, both in `Remotes.ts`:

1. **A pushed solid stepped back into ours.** A push moves their solid in its own step by a step's worth
   (`push`: `nextTranslation + dv·FIXED_DT`); the next frame's pose had the push on it for one FRAME's dt (`pushStep`),
   7 ms of the 16.7 — set there, the solid went backwards into ours. Now, while a push is on, the solid is never set back
   against it (`update`, the car's solid: `back` ≤ 0.5 m held); the drawn car is left as it was.
   *Tried first and dropped*: the drawn push advanced by the same step (`pr.ox += dv·FIXED_DT`). It drew their car ~10 cm
   ahead of where their game has it; ours followed it, so on THEIR screen ours was inside theirs for a second — wedged
   under, and a 54 km/h T-bone ROLLED the struck truck (upright 0.34, −0.43, −0.67 in 4 of 6 runs; `TR2=1` traces it:
   7–11 contacts with our solid for 1.2 s, rising at 2 m/s, rolling at −1.8 rad/s). A cap on the push by the two speeds
   and the shove spread over steps were tried with it and dropped with it.
2. **A frame of two steps.** A solid was set once a frame: in a frame that runs two steps (any frame over 16.7 ms — a
   60 Hz screen's hitch, `fpscap=60` on a 144 Hz one) it made the frame's whole move in the first step, at twice its
   speed, and stood in the second. Now after every step (`PhysicsWorld.afterSteps`, `Remotes.stepped`) their car's solid
   is set to move on at the speed it's drawn going; the next frame's pose overrides it as before.

After both, `coopram.mjs`, two runs at each rate: **ALL PASS** but one mark — hers keeps 7.2–7.9 km/h at 144 Hz, 6.7–7.0
at 60; his car 6.6–8.1 m at 54 km/h, upright 1.00 every time; the parked car 0.56–0.81 m. The mark that fails at 144 Hz
is "no cost to the frame" during the held push (p95 14 ms vs 7.1 in the open) — the same with `?push=0` (14 vs 7.1): two
cars pressed together, two games on one GPU over a 6.9 ms frame — not the push's. `TR2=1` (new) prints the struck car on
its own screen through the 54 km/h blow.

## 4 · Cost

Measured, not argued (`compcarcost.mjs`, `compram.mjs` / `coopram.mjs` §frames, `coopram4.mjs`):

| | with | as before (`?compcar=old` / `?push=0`) |
|---|---|---|
| the companion's code, he following in his car | 0.131 ms a frame | 0.144 (the same: noise) |
| … waiting behind you | 0.113 | 0.112 |
| … the 3 s of a ram (his car a car of the physics) | 0.224 | 0.166 |
| the physics step, the same 3 s | 0.367 | 0.347 |
| the longest single call at a ram | 0.7–0.8 ms | 0.7–1.9 |
| frames p95, solo, pushing his car / in the open | 16.7 / 16.7 ms | — |
| frames p95, co-op, pushing another's car / in the open | 16.7 / 16.8 ms | — |
| frames p95, four cars piled (four browsers on one Mac) | 17–50 ms (mean 31) | 17–67 (mean 42) |

- Away from a blow NOTHING runs that did not before: `wantSim` is a distance and two dot products a frame;
  `pushWatch` returns on `pushNear` (no car of theirs within reach); his physics car and the bound are disabled bodies.
- At a blow: one more dynamic body (his) and one convex pair for ~1–3 s — +0.06 ms of the companion's code and
  +0.02 ms of the step on the Mac; ×6–8 on a ₹15k phone's CPU: ~0.5 ms inside a 16.7 ms frame, for the seconds of
  the blow only.
- Co-op: no new body at all — the other car's kinematic proxy was already there; the push is arithmetic on the
  velocities and a 24-byte message at most 8 times a second while touching.
- The pile of four is cheaper WITH the push than without: walls ground on each other (contacts every step); pushed
  cars part.
- The quality tiers: none of it draws anything — the cost is the same on every tier.

## 5 · Memory — nothing builds up

The user: *"check any build-up is happening and filling up RAM … any 4 GB RAM laptop can play it."*

`rammem.mjs` — solo, 6 rounds of 5 rams (30 blows, his car swapped physics ↔ driving each time), a full GC after each
round:

| | start | round 2 | round 6 |
|---|---|---|---|
| physics bodies | 37 | 37 | 37 |
| physics colliders | 685 | 649 | 644 |
| JS heap after GC (dev build) | 512 MB | 525 | 526 |
| GPU memory (PlayCanvas's count) | 364 MB | 364 | 364 |
| the page's process (RSS) | 636 MB | 607 | 590 |
| the GPU process (RSS) | 122 MB | 112 | 112 |

Level: no body, collider, heap or process growth over 30 blows. What is kept for good: ONE disabled physics car of his
(its mesh is the collision mesh, ≤ a few hundred kB) and one convex bound on yours. In co-op: a 12-number ledger a
player who has pushed you — the idle ones dropped past eight (`Vehicle.ledger`); the proxy's push history is a fixed
ring an avatar, gone with it.

Co-op: `coopram4.mjs` ends with three more piles of four and the same marks on each player's page (bodies,
colliders, heap after GC) — read on the Windows laptop (2026-12-11, night — docs/REST.md §00000): bodies 38 → 43 on
some screens, but every one of the five a fixed, single-collider static of the streaming physics round a car that ended
elsewhere (`DBG=1` lists each screen's bodies); the heap +6–15 MB on some screens, the committed code's runs too — run
to run, not a climb.

**The 4 GB laptop.** The figures above are the DEV build on tier low in headless Chrome on the Mac: about 0.75 GB for
the page and the GPU process together, level. Not measured yet: the production build (320 MB of heap when last
measured — docs/NEXT_fps.md), tier ULTRA, a real 4 GB machine: `PORT=4173 [TIER=ultra] node scripts/harness/rammem.mjs`
against `npx vite preview`.

## 6 · What's left

- A phone has not run it.
- The enemy companion (`WEAPONS_ON` off — not in the release) rams by his own script; not re-checked against the bound.
- A heavy truck sends a light car 13–28 m at 32–43 km/h (above). Right by the weights and fun; if it reads as too
  much in play, the knob is the proxy's and the struck car's roll-out — `PUSH_ROLL` (1.2 m/s²) here and an empty or
  struck car's own brake there.
- Shipping it: the wire changed (`shove`) — the server must be redeployed WITH the client, and the CrazyGames zip rebuilt.
  THE SERVER FIRST. Read from the code, not played: an old client on the new server never shoves and drops a `shove`
  it is sent (`decodeEv`: an unknown tag → null) — walls for it, as before; a new client on an OLD server gets an
  `err` back for every shove ("a message the server can't read — update the game", `http.rs`) — no disconnect, but
  up to 8 a second while two cars touch.

## Sources read

- Roblox dev forum, "Cars that hit and be hit" — network ownership and the hit car's owner applying the impulse:
  devforum.roblox.com/t/cars-that-hit-and-be-hit/115505
- Unity discussions, "Syncing collisions with client-authoritative rigidbodies" — tell the owner, let it apply:
  discussions.unity.com/t/syncing-collisions-with-client-authorative-rigidbodies/1589338
- three.js forum, dead reckoning of passive entities — predict now, blend to the authority later:
  discourse.threejs.org/t/dead-reckoning-passive-entities/93247
- Photon Fusion's physics docs (state authority, prediction of proxies): doc.photonengine.com
- Unreal forums, the networked physics pawn tutorial: forums.unrealengine.com
