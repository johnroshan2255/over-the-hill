# NEXT — the whole country's hand-off, and co-op's drop races (2026-11-30)

Two parts:
1. Where the outland work stopped: the user asked to stop the code here. Nothing in it is committed.
2. The next co-op feature, **drop races**, planned from the user's words. Nothing of it is coded.

---

## Part 1 — the whole country played (stopped mid-way)

The user: *"fix the roads — in the valley it's okay, but the other places have a lot of plain places; make it like the
valley, but check the fps"*. That means the outland, outside the 4 km box. The user also said *"for rocks use our rock
texture / shader, no need of actual rocks"*, and chose **"on — its trees and bushes built after you're driving"**.

What it is, how it works, and the load's numbers: `PLAN_explore.md` §(8).

### Done

- **The outland is on by default** (`MapData.outlandOn`; `?outland=0` gives the valley alone).
- **No rock models out there** (`Rocks.ts OMODELS`). The painted bare rock stays; `?orockmodels=1` brings the models back.
- **Its trees and bushes are placed after the start** (`World.outlandJob`, 3 ms a frame).
  - `placeTrees` and `placeBushes` take a `part` argument.
  - `Trees.append` and `Bushes.append` add the outland's trees and bushes after the valley's, so no valley tree changes number.
  - Follow-ups after the append: `Physics` (its tree grid grows), `Guide.obstaclesChanged`, `Clutter.addTrees`, and `Gather` (fells an outland tree once it stands; fells only valley trees).
  - `__oth.outlandPlaced` tells harnesses when it's done; `abq`, `drivecam` and `shot.mjs` wait for it.
- **The load cut, with the picture unchanged:**
  - The places' ground is looked up in a grid (`World.ts`).
  - Lakes get a box test before the shore check (`MapData.nearLake`).
  - The Wardens' keep-off circles are in a grid (`Wardens.ts KeepOff`). The plan went from 247 to 165 ms; the sites, trees and bushes hash the same as before.
  - The map's outland chart is painted after the start (`Chart.farGo`; the warm-up no longer paints it).
- The edge stop now says "The edge of the map — turn back" at the country's edge.

### Measured

**Load** (CPU ×4, LOW):

| | ready | memory |
|---|---|---|
| Valley alone | 13.8 s | 316 MB |
| Whole country, everything in the load | ~23 s | 406 MB |
| Now | 16.5 s | ~360 MB once the outland is placed |

The download is unchanged at 50.3 MB. The outland's late placing takes about 29 s of frames at CPU ×4, for 373 000 trees.

**Frame, ULTRA 1080p uncapped** (`abq`, valley alone → now):

| view | valley alone | now | change |
|---|---|---|---|
| spawn | 2.39 ms | 2.27 ms | none |
| lake | 2.62 ms | 2.69 ms | none |
| box edge | 1.47 ms | 2.30 ms | +0.83 |
| outland road | 1.99 ms | 2.24 ms | +0.25 |
| ruined town | 1.80 ms | 2.32 ms | +0.52 |
| World Tree | 1.45 ms | 1.74 ms | +0.29 |
| tarn | 2.14 ms | 2.59 ms | +0.45 |
| gorge | 2.68 ms | 3.09 ms | +0.41 |

- The worst view is 3.1 ms (324 fps).
- At these views, `?outland=0` showed only bare far ground, so the change is the cost of what now stands there.
- The rock models made no difference worth keeping them for.
- LOW was noisy (repeats varied ×2): nothing over 2.1 ms. It should be re-run with 5 repeats.

**Driving on a phone's CPU** (`drivecam` DEV=phone CPU=4, 60 s):

| drive | fps | frames over 50 ms | worst |
|---|---|---|---|
| Outland road | 60 | 0 | 33 ms |
| Valley | 60 | 0 | 50 ms |
| Valley alone (`?outland=0`) | 60 | 1 | 67 ms |
| Valley while the outland is being placed | 60 | 2 | 100 ms |
| Same again, after splitting the joins | 59 | 7 | 117 ms |

### Left, in order

1. **The hitch while the outland is placed** (the last two rows above). The joins are now on separate frames (`World.ts`, the `await frame()`s), but the one run since was worse. Runs vary, and the cause is not found yet.
   - The profiler for it was stopped before it printed: `longframes.mjs` in the session's scratchpad. It reports the work inside each frame over 40 ms.
   - Suspects:
     - `Trees.tile`: 373 000 trees put into their tiles in one frame.
     - `Physics.grids`: the same trees added to its grid in one restream.
     - The map's outland chart (`Chart.farGo`) painting on the same frames.
     - The 3 ms slices.
   - Likely fix: tile into a side map a slice at a time and swap; grow the physics grid a slice at a time.
2. **Look at it.** The outland roads' pictures (`shot.mjs` / the road views) haven't been taken since the change. Rocks are gone, and woods and bushes are placed late.
3. **`npm test`** has not been run since the change; `tsc` passes. The backend is untouched.
4. **The outland's props see only the valley's trees** (`placeThings` runs before the outland's trees exist). Logs and stumps "by the trees" along outland roads are fewer than with `?olate=0`.
5. **The server's ground is the 4 km box** (`backend/src/map.rs`). Out in the outland:
   - Tree felling is off (client-side, `Gather`).
   - Claims are refused (server).
   - The survey's cells don't reach.
   - Event courses are the valley's only.

   Joining the outland to the server needs its far grid there.
6. Commit, once the user says.

---

## Part 2 — co-op's DROP RACES (planned, not coded)

The user: *"in co-op we need some random drop-offs — we can accept a race, like go to that place, the winner gets some
money. Only if they accept can they participate, and it shows a sign like a box every 100 or 150 m, like in racing
games."*

### What it is

Every few minutes the room is **offered a race to a place**: a card comes up for everyone in the session, for example:

> **RACE · to Heron Ridge Tower · 1.4 km · winner 300 ◆** · [Y] accept · 20 s

- **Only those who accept race.** Nobody is pulled in, and nothing changes for anyone who ignores it. Declining or letting it run out simply closes the card.
- The accepters line up, a countdown runs, and they race **to that place**.
- **Checkpoint boxes** stand every **100–150 m** along the way: a tall, glowing box gate across the road, as in racing games.
- **The first to reach the place wins the money.**

How it differs from today's events (`EVENTS.md`), which it builds on:
- **Entry:** you accept a card, instead of driving into a start ring.
- **Where:** any place on the whole map, chosen at random, instead of a survey tower.
- **The marks:** boxes every 100–150 m, instead of rings every 170 m.
- **The pay:** the winner takes the most.

### How a drop race goes

| phase | how long | what happens |
|---|---|---|
| `offer` | 20 s | The card for everyone in the room (with CO-OP EVENTS on). Y / a tap accepts, N / ✕ declines. The card shows who has accepted (names, n / 10). |
| `gather` | ≤ 45 s | The accepters are **brought to the start**: the course's first box, cars side by side on a grid, behind the line (GTA Online's way — no one is far from the start). A short fade; the car keeps its damage and paint. The others play on and see nothing but a map mark. |
| `count` | 5 s | 3 · 2 · 1 — the cars held on their brakes, as the events' count holds them (`car.held`). |
| `run` | the course's limit | Through the boxes **in order**: the next box bright, the one after it faint, the rest hidden. The GPS's line runs to the next box; the minimap shows the course. |
| `done` | 10 s | The result card: places, times, pay. Everyone stays where they finished. |

- **Fewer than 2 accept: no race** (`off`, `few`). The next offer comes 4 minutes later.
- **Leaving the room** mid-race drops you out; the race goes on for the rest.
- **Ends** when all have finished, **45 s after the winner**, or at the course's time limit (its length ÷ 9 m/s + 60 s).

### The checkpoint boxes ("a sign like a box every 100–150 m")

- **One box every ~125 m of road**, at least 100 m and at most 150 m apart: closer on bends, farther on straights.
- **The shape:** a tall open box gate standing across the road. It is the road's width plus 2 m wide and 6 m tall, with glowing amber edges (the UI's accent) and an arrow on its top bar pointing to the next box. Its faces are see-through so the road shows.
- **Shown:** the next box bright, the one after faint, the rest hidden. **The finish box** is chequered and stands at the place itself.
- **Passing a box:** you pass when you drive through its gate (within the road's width + 4 m of its centre, taken in order). It flashes and goes, with a short chime, and the card shows `box n / m` and the time.
- **Missed one?** The next stays the one you missed. The GPS line turns back to it and the card says "missed a box".
- **The cost:** one instanced mesh of 2 gates (8 thin bars and a top sign) and one material. It must be measured as the events' ring was (`coopcost.mjs`, uncapped 1080p A/B) — it should be under the noise — and checked at 60 fps on a phone.

### The places it goes to, and the courses

- **Places:** the map's own, chosen at random: the survey towers, the repair shops, the old towers, the camps, the ruined towns. The outland's too, since the whole country is played now, but only where the server's ground reaches (Part 1, point 5). Until then the courses stay in the valley's box.
- **Courses are made ahead**, as RACE's are: `scripts/oth/events.mjs` lays a pool of about 40 along the road network.
  - Each course is 900 m to 2.5 km of road, the shortest way.
  - Each is checked there: every box on a road, the start grid level enough for 10 cars.
  - They go into `proto/events.json`.
- **The server picks one** whose start is nearest the accepters' middle (so the gathering is short), and never the course used last.

### The pay

**Taken for now** (the user's to change): the **winner 300 ◆**, 2nd 100 ◆ when 3 or more raced, 3rd 50 ◆ when 4 or more, every finisher 25 ◆.

The user said *"the winner gets some money"*, so a winner-takes-all version is one number: everything but the first place at 0.

### What it needs (when it's built — spec first, `docs/events/DROP.md` with its json block)

- **The spec**, `docs/events/DROP.md`. It must say why it's 300 and why 125 m, and its numbers in ticks: `offerTicks` 400, `gatherTicks` 900, `countTicks` 100, `endAfterFirstTicks` 900, `boxEvery` 125, `boxMin` 100, `boxMax` 150, `passRadius` = the road's half-width + 4, `pay` [300, 100, 50], `finishPay` 25, `courseMin` 900, `courseMax` 2500, `speedForLimit` 9.
- **The wire** (`proto/wire.json`, the golden test):
  - an `offer` phase on the `event` message: course id, place, length, pay, seconds left;
  - intents `accept` and `decline`;
  - `accepted`: the names in so far;
  - `grid`: your slot on the start line;
  - the `standing` / `result` messages as they are.
- **The server** (`backend/src/events.rs`):
  - a fifth kind, `drop`, whose `call` phase is the `offer`, with entry by `accept` instead of the ring;
  - the grid's slots;
  - the boxes judged in order from the poses, as RACE's checkpoints are;
  - when it's offered: on its own every 6–10 minutes in a public room, between the other events and never during one; by the host in a session of one's own (ONLINE › START AN EVENT › DROP RACE).
- **The game:**
  - the offer card (Y / N, a tap on phones);
  - being brought to the grid (the car placed, a fade — as the repair shop moves a car);
  - the box gates (`Events.ts`, beside `GroundRing`);
  - the card's `box n / m`;
  - the chime;
  - the result.
- **The harness:** `coopdrop.mjs`, after `coopevent.mjs`. It checks:
  - an offer comes, two accept and a third declines;
  - the decliner sees no grid and no boxes;
  - the boxes are passed in order, a missed box holds;
  - the winner is paid.
- **The setting:** SETTINGS › CO-OP › EVENTS covers it (off: no card ever). As other new gameplay, it could start OFF; the events went in ON, and accepting is already a choice.

### The user's to decide

1. **Getting to the start:** brought there (taken, GTA's way), or driving to a start ring in the 45 s (fairer to the eye, but whoever's far misses it)?
2. **The pay:** 300 / 100 / 50 + 25 a finisher (taken), or the winner alone?
3. **How often:** every 6–10 minutes (taken), and should it replace RACE TO THE TOWER, which it overlaps?
4. **The outland:** should drop races go out there once the server's ground reaches it (Part 1, point 5)? That is where the long, open roads are.
