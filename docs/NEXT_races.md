# NEXT — the whole country's hand-off, and co-op's drop races (2026-11-30)

Two parts:
1. **The whole country played.** The outland is on, its woods and bushes placed after the start. Its hitch was found
   and fixed in round 2 (below). One item is left: the server's ground.
2. **Co-op's DROP RACES: BUILT in round 2.** The spec is `docs/events/DROP.md`. Below are what was built, how each part
   is checked, and the decisions taken meanwhile (the user's to change).

Round 1 (commit 064d8d7) stopped mid-way at the user's word. Round 2 (later the same day) continued from its list.
Round 3 (2026-11-30 → 12-01, Part 3 below) answered the user's next asks: frame drops over the whole map, the water
cut off at the falls, the roads that stop at random, and the co-op / drop race fixes (GTA San Andreas' way of taking a
race on). Nothing of rounds 2 and 3 is committed yet.

---

## Part 1 — the whole country played

The user: *"fix the roads — in the valley it's okay, but the other places have a lot of plain places; make it like the
valley, but check the fps"*. That means the outland, outside the 4 km box. The user also said *"for rocks use our rock
texture / shader, no need of actual rocks"*, and chose **"on — its trees and bushes built after you're driving"**.

What it is, how it works, and the load's numbers: `PLAN_explore.md` §(8).

### Done in round 1

- **The outland is on by default** (`MapData.outlandOn`; `?outland=0` gives the valley alone).
- **No rock models out there** (`Rocks.ts OMODELS`). The painted bare rock stays; `?orockmodels=1` brings the models back.
- **Its trees and bushes are placed after the start** (`World.outlandJob`, 3 ms a frame), numbered after the valley's, so
  no valley tree changes number (co-op fells trees by number). `__oth.outlandPlaced` tells harnesses when it's done;
  `abq`, `drivecam` and `shot.mjs` wait for it.
- **The load cut, with the picture unchanged:** the places' ground in a grid, the lakes' box test, the Wardens'
  keep-off circles in a grid, the map's outland chart painted after the start. Ready 23 → 16.5 s at CPU ×4.
- The edge stop says "The edge of the map — turn back" at the country's edge.

### Round 2: THE HITCH WHILE IT'S PLACED — found and fixed

**The tool:** `scripts/harness/longframes.mjs`. It runs as a phone (UA, 800×450 ×2), CPU ×4, with the car carried along a
valley track from the moment the game is ready, and the profiler on. It prints every frame over LONG ms with the game's
call chains inside it. `PROF=0` gives the frames alone. `World.ojob` keeps each phase's longest single step, and the
job's ms a frame.

**What it found:** the 3 ms budget was not being kept. A step of a generator can't be cut, and the steps were long:

| step | on a phone's CPU | why | fix |
|---|---|---|---|
| a row of `placeTrees`' outland grid | 15–35 ms | ~1 100 cells, one yield a row | a yield every 96 cells (24 in the parkland) |
| `placeBushes`' narrow-ways filter | 278 ms | every outland bush checked against the paths, no yield at all | a yield every 1 500 bushes; the parkland's groves every 64 |
| `keep` (off the places' and the Wardens' ground) | 100–160 ms | a yield every 2 000 trees | every 250 |
| `Trees.append` | 130 ms | 373 000 trees put into their tiles at once | a generator: 8 000 a step (a tree counts once it's tiled) |
| `Bushes.append` | 50 ms | the same | the same |
| `Clutter.addTrees` | 15 ms, then a long frame | the woods counted, then **every** clutter cell remade | 40 000 a step; only the cells whose woods changed remade |
| `Physics.grids` | one long restream | 373 000 added to the trunks' grid at once | 25 000 a restream, the rest on the next frames |
| the GPS's obstacles | one long plan | `obstaclesChanged()` threw the whole set away: 390 000 gathered again at the next plan | the outland's trunks added to the set it has, 20 000 a frame (`Guide.gathered`) |

Also: `clearAt` (where the bike or the car can stand, B) scanned every tree. It's the trees' tiles now (`nearestIndex`).

**Measured** (`longframes.mjs`, PROF=0, phone, CPU ×4; the job's steps as `World.ojob` has them):

| | worst single step | frames over 100 ms |
|---|---|---|
| before | 278 ms (`placeBushes`), 130 ms (`Trees.append`) | 36 |
| after | 24 ms (`placeTrees`), 22 ms (`keep`), 9 ms (`Trees.append`) | 4: three in the first 0.4 s after ready (the valley alone has them too), one at ~90 s. That one is the harness: track 0 runs out and the car is put back at its start |

`drivecam` DEV=phone CPU=4, 60 s, all three on the same machine the same hour:

| drive | mean | over 50 ms | over 100 ms | worst |
|---|---|---|---|---|
| valley alone (`?outland=0`) | 22.7 ms | 2 | 0 | 66 |
| whole country, placed | 25.5 ms | 4 | 0 | 66 |
| while the outland is placed (round 1: 7 over 50, worst 117) | 32.5 ms | 12 | 0 | 82 |

The job now spends **3.9 ms a frame** for ~5 750 frames on a phone's CPU (the 3 ms budget, plus the step that crosses it).
That is about 160 s at CPU ×4 before the outland's woods are all in, against ~80 s before (when it overran its budget).
The first kilometre out of the box is reached in about a minute's drive, so a player who drives straight out may meet
bare outland for a while on a slow phone.

**On this machine the frame is slower than in round 1** (the valley alone: 22.7 ms here, "60 fps" in round 1's table).
That is the machine's state that hour, not the code: the three rows above were measured back to back.

### Round 2: also done

- **Looked at, played.** Five outland roads, the car set on each and W held on the chase camera. Their woods, bushes and
  painted rock all look right: nothing floats, nothing is missing.
- **`npm test`**: all passed. `tsc` passes.
- **The outland's props and its late trees.** The props were chosen before those trees existed. A late tree now keeps
  off a log, a stump, a pile, the stones and a cairn by what the prop would have kept from it in the load. A tree inside
  one: 27 → 1, as in `?olate=0`. There are still ~10 % fewer logs and stumps "by the woods" along the outland roads
  than with `?olate=0` (686 / 1 194 / 1 441 against 762 / 1 373 / 1 569). Matching it would need the outland's props
  placed late too: an append for `Props`, the physics' prop list, and the verge stones. Left.

### Left

1. **The server's ground is the 4 km box** (`backend/src/map.rs`). Out in the outland:
   - tree felling is off (client-side, `Gather`);
   - claims are refused (server);
   - the survey's cells don't reach;
   - event courses, the drop races' too, are the valley's only.

   Joining the outland to the server needs its far grid there. It is also the user's decision 4 below.
2. **The outland woods' wait on a slow phone** (above). If it shows in play, a bigger budget while the car is in the
   box, or the job in a worker.

---

## Part 2 — co-op's DROP RACES (built 2026-11-30)

The user: *"in co-op we need some random drop-offs — we can accept a race, like go to that place, the winner gets some
money. Only if they accept can they participate, and it shows a sign like a box every 100 or 150 m, like in racing
games."* The spec, with every number and why: **`docs/events/DROP.md`**.

### What it is

- **The offer.** A card for everyone in the room: "DROP RACE · to <place> · 1.3 km", "Winner 300 ◆ — accept and you're
  brought to the start", 20 s.
  - **Y** or a tap on **Accept**: in.
  - **N** or **Decline**: the card goes. N takes the minimap's key only while an offer is up.
  - The card names who has accepted.
- **To the grid.** When the offer closes with two or more in, each accepter's car is put on its slot behind the start
  line, behind a fade ("To the start…").
  - The slot is your place in the event's list.
  - A player on foot or on the bike is put in the car, and a hitched trailer is left.
  - A passenger or a climber can't accept ("get out to race").
  - 3 s to settle, then 5 … 1, held on the brakes, with the START LINE's gate in front of the grid.
- **The boxes.** A box gate across the road every ~125 m: 100 on a bend, never past 150.
  - The next is bright, the one after faint, and the one just passed flashes out with a tick.
  - The finish is white with a chequered banner.
  - The gates are drawn by `DropGates.ts`: one geometry and three meshes, so three draws, only while you race.
  - They stand on a bridge's deck where a box is on a bridge.
  - The GPS's line runs to the next box, aimed 30 m past it: the guide "arrives" ~15 m short of what it's sent to.
  - The card shows `Box n / m · distance`; a box missed shows "Missed box n — back to it", and it stays the next.
  - The standings show `n / m` and "there".
- **The result.** Only who got there is paid: 300 / 100 (three or more raced) / 50 (four or more), 25 every other
  finisher. A win counts toward the account's titles; **Courier** is the title for a drop race won.
- **Who didn't accept** sees nothing of it but the race's mark on the map: no card, no gates, no result.
- **When.** In a public room by itself: 5 minutes after the second player, then every 6–10 minutes, never within 2
  minutes of another event. In a session of one's own: the host's ONLINE › SESSION › OFFER A DROP RACE.
- **The courses.** 38, laid by `scripts/oth/events.mjs` (`courses.drop` in `proto/events.json`).
  - They go to 22 places: the five towers, the four shops, and the map's places in the box.
  - Two to most places, from different sides: one ~1.3 km of road, one ~2 km (1.1–2.1 km in all).
  - The server picks one of the five starting nearest the room's players, never the one it ran last.
  - `proto/events.json` puts an array of numbers on one line now: 111 → 55 KB with the drop courses (12 KB gzipped).

### How each part is checked

- **The server** (`backend/src/events.rs`), `cargo test`:
  - `through_a_box`: a crossing 6 m off the middle passes; 9 m off, or backwards, doesn't;
  - `a_drop_race_is_offered_accepted_and_won`: the course is one of the five nearest; accepted 3 km away; the decliner
    is not in it; the boxes are passed by crossing only; a missed box holds; the pay; the 45 s after the winner; two who
    both finish (the second a finisher, not a place); fewer than two: no race;
  - `a_drop_race_keeps_its_own_clock`: an hour of a public room, never two events at once, never within 2 minutes;
  - `an_account_kept_before_the_drop_race`: a four-long `won` is read padded; Courier unlocks; Valley Ranger stays the
    four kinds'.
- **The wire:** `cargo test --test golden` and `npm run test:wire` (153).
- **`scripts/harness/coopdrop.mjs`** in browsers, 45 of 45 on each of its last two runs (to Old Sawmill and Summit Repairs, 2 km each). One run before them failed, and the harness was to blame: see "What bites". It checks:
  - the offer's card on three screens, and its mark on the map;
  - Y; Ravi on foot taps Accept; Meera's N closes her card and leaves her minimap alone;
  - both on their slots (0.1 m, 0°), in their cars, held; Meera untouched, shown nothing but the mark;
  - the gates drawn; Asha misses box 3 and is told, then goes back for it;
  - the result: 300 / 25 in the purses, Meera's untouched;
  - Courier in the server's record and told;
  - a public room's own offer brought forward (`/v1/admin/event {drop: true}`); events off shows none of it.
- **Played** (the scratchpad's `dropplay.mjs`): a race driven by the autopilot along the GPS on the chase camera, real
  physics, through 9 boxes. The gate reads at 100 m+ as a racing checkpoint. This is how the GPS-arrives-short bug was
  found.
- **`coopevent.mjs`** (the other four events) after the change: 69 of 69. A first run counted 62 PASS and its failures
  weren't captured. The second, kept whole, was all good.
- **The cost:** `MODE=drop coopcost.mjs`, two gates and the card in view, ABBA × 3, uncapped 1080p. LOW 9.38 / 9.31 ms
  with / without; ULTRA 9.83 / 9.68. That is under what the runs vary by (± 0.3–0.5 ms a window). The machine ran ~3×
  slower than round 1's measures that hour. **Not on a phone yet.**

### What bites

- **`proto/events.json` is baked.** A map bake that moves the trails, a shop moved (`Shops.ts`), or a tower moved
  (`Regions.ts`) makes it stale: `node scripts/oth/events.mjs` (`--check`). It now reads CRLF docs too: on this Windows
  checkout it failed with "no json block" before.
- **The wire grew:** `event_kind` and `event_pick` have `drop`, at the end, so `any` keeps its index. An old game
  against a new server is told to update.
- **`Feats.won` is five long.** An account kept before is read padded (`events.rs padded`). Write nothing that expects
  four.
- **The game judges the boxes too**, the same test as the server's (`throughBox` / `through`). Change one, change both.
- **A harness that sets cars down must move them as a car could.** The server ignores a pose that jumped farther than
  90 m/s × the time since the last, + 5 m, unless the game flagged it a teleport (> 40 m: `world.rs pose`). At 24 m in
  260 ms, `coopdrop.mjs` sat on that line: the game counted Ravi's boxes, the server didn't, one run in three. It steps
  ±8 m in 0.4 s now.
- **`tests/flow.rs ready_for_strangers` fails on this machine**: the "too many messages" close reason comes back empty.
  It fails on commit 064d8d7 too (checked from a clean copy), so it was already failing and is not this round's.
  Likely Windows' socket close.

### The user's to decide (taken meanwhile)

1. **Getting to the start:** brought there, GTA's way (taken). The other way: drive to a start ring in the offer's 20 s.
2. **The pay:** 300 / 100 / 50 + 25 a finisher (taken). Winner takes all is `pay` [300, 0, 0], `finishPay` 0 in
   DROP.md's json block.
3. **How often:** every 6–10 minutes on its own clock, beside RACE TO THE TOWER (taken). Dropping RACE TO THE TOWER, which
   overlaps it, is one line: `order` in EVENTS.md's block.
4. **The outland:** courses there need the server's ground out there (Part 1, Left 1). That is where the long, open
   roads are.
5. **New (taken):** only finishers are paid. Courier is the drop race's title, and Valley Ranger stays the four kinds'.
   The race goes from the five courses nearest the room.

---

## Part 3 — round 3 (2026-11-30 → 12-01): the whole map's frame drops, the water, the roads, co-op

The user: *"check all fps drop issue in all the map and fix it … fix any issues in coop and the drop-in race and the
race accept like in GTA San Andreas accepting random bounty … fix all and run the game"*, then, with two screenshots:
*"lot of places like this where water cut offs, I want continuous water fall. Also the road: there are several places
where the road cuts off in the middle … if a road cuts off there should be something to see, or it must be the end of
a mountain like GTA 5's Chiliad … join places where it's cut off at random, but make sure two roads don't just go side
by side … chain again all the places until it's all fixed"*.

### Frame drops over the whole map (`scripts/harness/waytour.mjs`)

**The tool.** It covers every way on the map:
- the valley's 68 tracks, 30.7 km;
- the outland's 69 roads, 138.6 km.

The car is carried along each at 30 m/s, as a phone (UA, 800×450 ×2, CPU ×4), from the moment the outland's woods are
in, with Chrome's profiler on per way. A frame over 70 ms is a drop, and its samples are summed by the game's function.

It runs on a PRODUCTION build: `vite build` into the scratchpad, `vite preview --port 4174`, `PORT=4174`. On the dev
server, an edit's hot reload killed the tour.

**First run, before the map's changes:**
- The valley's 68 tracks and roads 0–40: p50 15–23 ms. Single frames of 70–98 ms on 8 ways, nothing steady.
- From road 41 on, every way jumped to p50 ~55 ms at once. The user's own game had been opened on the same machine: two
  games on one GPU. Those roads were measured again (below).

**The 0.5 s frame on track 0** (565–673 ms, on every run) was the PROFILER's own first start, not the game:
- it happened on the first way only;
- with the profiler off it was gone. The scratchpad's `twice.mjs` drove the same 10 s twice without the profiler: no
  frame over 70 ms either time.

**Attribution needs the dev server.** On the production build the bundle has no `/src/` paths and its functions are
minified, so every drop reads "(no game frame)". The tour finds WHERE; `longframes.mjs` or a dev-server tour says WHAT.

The final run, after the water and road changes, is under "The final tour" at the end of this part.

### The water cut off (the user's first screenshot: a fall's sheet over dry rock)

**The tool:** `scripts/harness/watercheck.mjs` (new). It checks:
- the river and every stream, every 2 m, against the ground;
- every fall's top and foot;
- every stream's two ends;
- the RIBBONS AS DRAWN: Water.ts's own mesh, each vertex pair's middle against the ground;
- and it takes a frame of each fall from downstream.

**What it found, and the fix for each:**

1. **Under 8 of the 29 falls** the pool and 4–15 m of the stream below were under the ground, up to 5 m deep.
   - Why: `reconcileWater` moves the water to the ground; nothing moved the ground to the water.
   - Fix: **`mapPrep.ts carveBeds`**, after the water is reconciled and before the normals. Along the river and every
     stream (in the box):
     - the ground is only LOWERED, to a bed 0.15 m under the surface at the edge and 0.6 m at the middle, with banks
       of 1 in 2;
     - never where the land is more than 6 m over the water, so a fall's cliff keeps its lip;
     - a track through the water with no bridge becomes a FORD, 25 cm under the surface.
   - `?beds=0` turns it off.
2. **Stream 21, and any stream steeper than 5 % that leaves a pond,** showed 150 m of dry gravel: the ribbon was 3–9 m
   under its bed.
   - Why: `Water.ts meetStill` held a stream to its pond's level, rising at most 5 % "until it meets its own profile",
     and a steeper stream never met it.
   - Fix: it is handed back to its own profile over the 40 m after the hold, and off the still water it is never under
     the ground.
3. **An orange stripe ran down every fall's cliff.**
   - Why: the wet mask runs down the face with the stream, and its gravel (`paint.ts BED`) was painted on the rock.
   - Fix: the gravel fades out between 18 % and 36 % steep (`paint.ts`).
4. **Half of some falls' sheets was gone behind the rock** (falls 11, 18, 21 …).
   - Why: the ground's coarser meshes, a few tens of metres off, stand out past the true face, and the sheet hung only
     0.35 m in front of it.
   - Fix (`Falls.ts`): the sheet now hangs 1.5 m clear of the face. Its water is whiter and nearly opaque: the clear
     teal over grey rock had read as rock.
5. **The river ran into a hill** where it leaves the box to the south: 306 m of it under ground, up to 101 m deep.
   - Why: the outland's ground rises from 25 to 114 m under the river's last 550 m, and the lake it could feed is at
     131 m.
   - Fix: **`mapPrep.ts endRiver`**. Its points are dropped where the land stands 0.4 m over the water, and its last
     80 m narrow to a fifth of its width. It thins out past the old pavilion at its end, never a square cut.

**After:**
- no ribbon is drawn under the ground anywhere;
- every fall has water at its top and its foot (watercheck);
- the 28 valley falls were checked by eye from downstream, on a contact sheet;
- fall 28 (the outland's Great Cliff) pours into its lake.

**Cost:** the beds take 59 ms of the map's preparation at CPU ×4, in the loader's worker.

### The roads that stop at random (the user's second screenshot: a track ending at a rock face by a fall)

**The tool:** `scripts/harness/roadcheck.mjs` (new). For every end of every track, outland road and narrow way, it says
what is there: another way, a place, a bridge, the edge, a summit — or nothing.

**What it found:** 59 ends stopped for nothing.
- 27 are narrow ways and alleys, which lead to a shore, a valley floor or a town's lane by design.
- **28 are real dead ends:** 26 valley tracks and 2 outland roads.

**The fix: `roadjoin.ts`** (new). It runs in the loader (`mapPrep.ts joinDeadEnds`), after the narrow ways and before
the water's beds and the road field.

**JOINED where the ground allows. The search** is Dijkstra on a 4 m grid, out to 260 m:
- gentle ground first (up to 60 %), then the steep (up to 100 %);
- a step's grade at most 40 %;
- water, a building's ground, bridges and the map's edge are walls;
- running ALONGSIDE another way (6–26 m from it) costs 3×. That is the user's "don't go side by side": a join meets a
  road, it never shadows one;
- it ends on another way's centre line.

**The road it makes:**
- It is smoothed and put on a point every 8 m.
- It is GRADED into both height grids, as the bake graded the tracks: the profile eased to 16 %, a level bed, and banks
  back to the land. A join needing more than 10 m of cut or fill is refused.
- It becomes an outland road:
  - painted;
  - the grass and the woods keep off it (the box's bushes and small things were taught to: `Bushes.ts`, `Places.ts`);
  - the stones on its line are taken away (`World.ts`);
  - the GPS routes over it.

**8 of the 28 joined** (33–396 m). All 8 were driven end to end by the autopilot (`joindrive.mjs`, in the scratchpad).

**A LOOKOUT where no join can be graded** (20 ends: a track run up to a cliff or a hill's face). That is the user's
"something to see — or the end of a mountain":
- It is an outland `view` place at the road's end (id 500+), named for the nearest landmark ("Hidden Falls Overlook").
- `Wonders.lookout` builds it: a timber DECK out over the brink where the land drops away ahead, otherwise a cairn and a
  4.8 m pole with a pennant.
- It is on the map, and the box's trees keep off its ground.
- Summit ends (2: the land 15 m over its 60 m ring) are left as they are, like Chiliad's.

**Also:**
- `?joins=0` turns off both the joins and the lookouts (the A/B).
- Cost: 386 ms of the map's preparation at CPU ×4, in the worker.
- `shopDefs.ts` (new) holds the shops' places apart from their building (GFX), so the worker and `events.mjs` can read
  them.

### Co-op and the drop race

1. **A player who was let go never saw why.** This is `tests/flow.rs ready_for_strangers`, failing since before round 2.
   - Why: the server sent its close frame, then dropped the socket with the player's poses still unread in it. That
     tears the connection down with a RESET (on Linux too), and the close frame goes with it.
   - Fix: `http.rs goodbye` sends the close frame, then reads and drops the player's frames until their game closes
     too (2 s at most). It covers a kick, a flood and a refused join.
   - Checked: `cargo test --test flow` 3 / 3, over three runs.
2. **Two holds on one car** (`NEXT_coop.md` "what bites"): a kit used during an event's count, and the first to let go
   let go of both.
   - Fix: `main.ts holdCar(why, on)`. The kit, a shop's bay and an event each hold the car, and it stays held while any
     of them does.
3. **The drop race in GTA San Andreas' way** (`Events.ts title2`, `.oth-event-splash`):
   - the race's TITLE big on the screen as the grid's fade lifts: "DROP RACE / to Lookout Peak · 1.3 km · 3 racing";
   - "2nd of 3" on the card through the run;
   - its end as SA's "MISSION PASSED! $300": "RACE WON! +300 ◆" in gold, "2ND PLACE" or "DIDN'T MAKE IT", then the
     result card.
4. **Smaller fixes:**
   - Y / N are ignored under the pause menu.
   - When nobody else accepts, the card says "Nobody else accepted — no race this time".
   - A line out on the winch is put back on its drum when the car is brought to the grid (`winch.setWorld`).

**Checked:**
- `coopdrop.mjs` 46 / 46, including the title and the card after it.
- `coopevent.mjs` 69 / 69.
- `coopsurvey.mjs` 31 / 31. Its crew check now waits for the last cells, which go after the last pose.
- `coopsession.mjs` 32 / 32 (N=6).
- `coopstrangers.mjs`: 32 pass, 3 fail. All three are the DRAINING RESTART: Node's `kill('SIGTERM')` on Windows ends the
  process outright, with no signal to catch. That check needs the Linux box, or a Mac.

### The far mountains white, the clutter on rock, the gates on the roads (the user's next three frames)

**"Why are all far away mountains pure white"** — the haze (`Atmosphere.ts applyAtmos`):
- **Why:** 5–8 km off, the height haze was 97.5 % of a mountain, its colour brought up to the horizon's sky. Every far
  range was a pale cut-out of the sky: near white by day, glowing at dusk.
- **Fix:** past ~2.2 km (all of it by 6.5 km):
  - the haze is up to a quarter darker, except toward the sun, where the air really glows;
  - it never quite covers a mountain: at most 92 %, leaving 8 % of the land's own light and shade.
- **Result** (frames from Lookout Peak at 15:00, 17:30, 18:36 and 20:30): blue-grey layers by day, violet silhouettes
  under a dusk sky, dark at night. Near land is untouched; no fog was added. `?farwhite=1` shows it as it was.

**"Make sure rock texture does not have those small bushes and wooden things"** — the clutter (`Clutter.ts`):
- **Why:** ferns, dead branches and stumps were kept off rock only where the BOX's mask read over 0.45. But the ground
  paints rock from ~0.22 (its noise ±0.2), and out of the box the clutter never asked the outland's mask at all
  (`MapData.outlandMaskAt`, its bare patches too).
- **Fix:** nothing where either mask reads over 0.22; the roadside fences' posts follow the same rule.
- Checked on four outland rock patches: bare.

**"A lot of gates like this in the middle of the road … the collider vertical, the gate body horizontal"**, and the
"paper, not an actual wall" frame 200 m from the first — the Wardens' road gates (`Wardens.ts`):
- **Why:** every ~1.6 km of the outland's roads an arch was built a quarter turn out, ALONG its road. Its pier stood in
  the middle of the road; its colliders were across the road, and the ways' filter dropped the one in it. Its flat face
  beside the road read as paper.
- **Fix:** all 78 removed, at the user's word. The towns' and forts' gates on their own streets stay: their arch and
  colliders share one frame (`at()`) and stand true.

**Skyfall, the last fall with no water at its top** (watercheck's one NONE — overlooked till the last check of the
day): `wilds.py`'s 164 m fall into the Emerald Narrows hung off a bare bench of rock, nothing above it. Now
(`mapPrep.tarnsOf` / `carveTarns`):
- each outland fall gets a TARN behind its lip: a round outland lake, 24 m, its shore uneven (70–100 % of that, whole
  toward the lip), 3 m deep;
- it's added before the ground is shaped, so the sculpts, roads and trees keep off it; its bowl is cut in the 8 m grid
  just before the heights are read (only ever lowered);
- the fall's lip is moved ONTO THE RIM: wilds.py's stood 7–10 m out over the face, 25 m under the bench. A tarn reaching
  it painted the face below as its bed and hung its water over the canyon;
- the tarn has its own CUT across the lip (`MapData.cutLakes` leaves it alone: its flood ran on down the face and found
  no cut).
- The ground's shader has a ninth lake slot (`Terrain.ts` — every slot was taken).
- Checked: from the canyon, the sheet pours out of the tarn; from above, no water past the rim. `?beds=0`: as it was.

### The final tour

`waytour.mjs` on a production build with every change of rounds 2–3:
- **the whole map:** the valley's 68 tracks, the outland's 69 roads and the 8 joins — 185 km, 338 895 frames at
  CPU ×4 on a phone;
- **99 frames over 70 ms in all (0.03 %).**

| | p50 | frames over 70 ms |
|---|---|---|
| the outland's roads 0–68 | 14–18 ms | 13 single frames (70–100 ms), no two together |
| the joins (roads 69–76) | 21–28 ms (short, in the box) | 2 |
| the valley's tracks, run again on their own (the user's game had been open for 0–36, a probe of mine beside 62–67) | 17–27 ms | 10 single frames (70–155 ms) + the profiler's own start on track 0 |

- The two clusters the first pass showed (track 9 at -1070, -632; track 50 at -1420, 1350) were gone in the second, as
  were 62–67's: they were the things running beside the tour, not the land.
- Nothing is left that repeats in one place, so nothing to profile.
- At a phone's CPU ×4 the frame's middle is ~16 ms on the outland's roads and ~21 ms in the valley.

### What's left (round 3)

- The outland roads 41–68 measured clean once the machine was free. The user's game open on the same machine
  doubles every frame (memory: `long-runs-on-prod-preview`).
- `coopstrangers.mjs`'s draining restart can't be checked on Windows (above).
- The checks, last run: coopevent 69/69, coopdrop 46/46, coopsession 32/32, coopsurvey 31/31 (four runs in a row).
  - Two checks were fixed, not the game: coopdrop read the 3.2 s "RACE WON!" splash after the purses' wait, and missed
    it when a place found by the road lengthened that wait; coopsurvey parked Ravi on a 0.69 slope 150 m east of the
    tower, where his car rolled on and the reveal (which waits for a car at rest) never came. He's now on the flattest
    ground 130–170 m from it.
  - coopsurvey failed once in five: Ravi's note 17.5 % against Asha's 17.7 % (a cell or two of hers not reached in its
    5 s). It wasn't reproduced; the check now names the cells she has and he lacks (), for the next time.
- watercheck: 0 water hidden under ground, 0 ribbons drawn under it, all 29 falls with water at top and foot (Skyfall's
  tarn, below). roadcheck: 8 of 28 dead ends joined, the rest lookouts.
- Skyfall's sheet still has the outland's coarse cliff (the 8 m grid) poking through it in two teeth, seen from the
  canyon. It was like that before the tarn (`?beds=0`); `Falls.ts`'s clearance reads the face too coarsely out there.
- The tarn's cost: a ninth lake in the ground's and the grass's shaders (one more `lakeOne`, ~10 ALU a fragment, no
  texture read). Not measured on its own: below the A/B's noise at this size, but unproven.
- 20 dead ends are lookouts, not joins: the ground there is a cliff, or more than 10 m of cut. A bigger cut is
  `roadjoin.ts MAX_CUT`.
- Part 1's "Left" stands: the server's ground in the outland; the outland woods' wait on a slow phone.
