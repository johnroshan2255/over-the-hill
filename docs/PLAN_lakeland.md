# THE SEA, THE LAKE COUNTRY, THE TERRACES AND THE BANKED LANES — a plan (2026-12-17, not started)

## What the user asked

- 2026-12-17, the first ask:
  > "we don't have this kind of place, like sides are 2 meter raised place when we go beside it" (a track between a
  > rock slab and a grassy bank, a lake beyond) … "an example shape from Gemini" (terraced land: roads down stepped rock
  > bands) … "remove the water land, instead make it like [the marked part]" (a broad lowland dotted with many small
  > lakes, land and tracks winding between) … "70 % in the outland and 30 % in the valley … first make a plan".
- Their answers to the first plan:
  > "many lakes with land between" … the districts "bigger, like in the map, and connected to a big lake like in the
  > map" … TERRACES: "I need places like that in the whole game, but it's Gemini-made so don't make exactly this — on the
  > existing terrain, that kind of places: from high-raised terrain I can come down by those, also some places near
  > large ponds" … (two frames of a map with the land meeting a SEA on its east side, lakes scattered along the shore)
  > "like this, cut some part of our outland and make a sea, big ponds and all. Keep the plane intact."

These are landforms, not copies: no other game's map, places or shapes are traced. Everything is generated from our own
ground.

**Four things, in this order of size:**
1. **THE SEA:** the outland's EAST side cut down to open water (§2).
2. **THE LAKE COUNTRY:** many lakes with land between, along the sea's shore and in the valley's west, joined to the big
   water. The wetlands go (§1, §3).
3. **THE TERRACES:** ways down from the high ground over stepped benches, all over the map, some ending at a big pond
   or the sea (§4).
4. **THE BANKED LANES:** tracks between banks about 2 m high (§5).

**The split:** 70 % in the outland and 30 % in the valley, for the lake country's area, the terraces and the lanes. The
sea is the outland's alone.

**"Keep the plane intact":** the plane flies as now, all four airstrips stay where they are and as they are, and the
hired pilot's routes work. The sea is kept clear of the strips' ground and approaches (Stillwater Field, at 5356, −1564,
is 1.2 km north of it). The plane's water rules (docs/PLANE.md) now cover the sea too.

## 1. What goes — the wetlands, whole

Their code and data, removed rather than switched off:

- `wet.ts`; `mapPrep.ts`: `wetlands`, `carveWetlands`, `dryAt`, and the box's mud R / the world grid's `WET_A` signing.
- `Terrain.ts` `wetShape` and the clay band; `Water.ts` `WET_SHEET`, `WET_FAR`, and the beds painted teal past it.
- `MapData`: `wetZone`, `wetAt`, `wetLevel`, `drowned`, `WetLv`.
- `Grass.ts` (reeds); `Trees.ts` `wetIsleTrees`; `Chart.ts`; `slides.ts`; `paintNoise.ts`; `prepCache.ts` (the key).
- `waysGen.ts`: "wet ground shut".
- `World.ts` and the placers that ask `drowned`: Clutter, Crates, Flowers, Trees, `main.ts` free spots.
- The harnesses: `wetdrive`, `wetshots`, `wetriver`, `coopwet`, and the wet part of `_outdrive`.
- The `?wet=` and `?wettrees=` switches.

**Kept from them:** the way they made a body of water LEVEL (cells grown from the lowest, a flight of level pools on a
slope, the shore crossing zero between grid points). The lakes of §3 are built by it. The "road car sticks" gameplay
moves to the fords (§3).

**The server:** nothing to change. Its `wet` is the weather's (`sky.rs`); no wetland is on the wire.

## 2. The sea — the outland's east side

**Where:** the east of the outland, from the map's edge (x 6144) in to about x 4300, z −400 … 4500. That is about
1.9 × 4.9 km, ~9 km² of water. Its edge is not straight: bays, headlands and islands. It is the outland's lowest
country: the ground along that edge is 109–300 m now, against 130–450 elsewhere.

**Why the east:**
- the user's frames have the sea on the east side;
- no airstrip is in it;
- the outland's lowlands already lie behind it (the wetlands' clusters at 3300, 2840 and 4940, 2460), so the lake
  country falls naturally along its shore.

The other sides are possible if the user prefers: the north edge (x −2000 … 4000) also has no strip.

**What it takes.** At load, in `mapPrep`, on the outland's grid; kept by `prepCache`:
- **The ground lowered** under a SEA LEVEL of ~100 m: the land eased down to a shore, cliffs where it was high (ground
  over ~60 m above the sea within 200 m). The cliffs are stepped and rocky, as the terraces of §4. The seabed shelves
  from 0.5 m at the beach to 15–30 m out.
- **The coast's line** by noise on a smooth curve, with bays 200–800 m, headlands and islands 30–300 m. Some islands
  carry trees and rock, and one has a lookout.
- **The water** in the lakes' own look (`Water.ts stillLook`), with a gentle swell in the ripples and the foam line
  along every shore. It runs out to the horizon: past the map's edge the far view is water, not land (`Horizon` and
  the far ground drawn as sea there). No new texture.
- **The map's edge** (docs/EDGE.md) is unchanged: its red line and barrier stand over the water too. A car in the sea
  is in deep water (the game's rules for a car in a lake); the plane lands on it as on a lake.

**What is in there now, and goes or moves:**
- **The Shallows** (4864, 1485, with its small lake) → under the sea. Its kind of place is moved to the new shore.
- **The Brink 3** (4585, 4072) → a lookout on a headland.
- **~1 100 points of trail** run into it. They are cut and re-routed along the coast, every end joined or a lookout.
- Events, crates, the survey's notes and the solo race's targets out there move with them (§6).

## 3. The lake country — many lakes with land between

**Bigger, and joined to the big water.** Each district runs off a big water and spreads inland:

| district | where | size | joined to |
|---|---|---|---|
| THE OUTLAND'S (70 %) | the sea's shore and the lowlands behind it — x 2300 … 4500, z −200 … 4300 | ~10 km², about half water | the sea: its biggest lakes open into it by narrows and channels |
| THE VALLEY'S (30 %) | the valley's west lowland — x −2000 … −500, z −1400 … 1900 | ~4.3 km², about half water | the valley's big lake (level 58, centred at −380, −1520) at its north end, the same way |

**The shape.**
- Lakes of every size, 15 m to ~600 m, by a Poisson-disc spread. The biggest lie next to the big water, smaller and
  fewer inland, as in the user's frames.
- Each lake a lobed and ragged blob: three noise octaves on its radius. Touching lakes merge, with narrows.
- The land between: strips 8–80 m, rocky knolls 3–15 m (the outcrops' smooth grey rock), islands and points, grass
  green and gold.
- Every lake LEVEL, by the wetlands' method kept (§1). Its bed is 2–4 m deep in the middle; the shore shelves to
  0.5 m over the last 3–5 m. A lake opening into the sea or the valley's lake takes that water's level.
- **FORDS:** where a track crosses a narrows, 30–45 cm of water over gravel. A 4×4 wades through; a road car can stick
  and needs the winch or a stronger car.
- **Kept out of the water:** the places, towers, Wardens' sites and the airstrips. The lake country's lakes go round
  them.
  - In the outland district: Windy Gap Tower (4080, 2872) stays on a knoll; the Sunken Meadow, Mirror Pool, the Boulder
    Field, Cinder Top's trail end, The Brink 2 and Road's End 9 stay where they are.

**Drawn:**
- the lakes' look (`stillLook`), each body's sheet at its own level, 1 km tiles near and the beds painted far, as
  `WET_SHEET` did;
- the shores: gravel and the ground's rock grey on the steep ones, grass to the water on the gentle ones; no clay, no
  reeds;
- trees on the islands and points (the winch's anchors), boulders on the knolls in grass.

## 4. The terraces — ways down from the high ground, the whole map

Not the Gemini picture's land. OUR hills, where they fall from a ridge or a plateau toward low ground, given a FLIGHT
OF BENCHES and a way down them.

- **The sites:** 14 in all — 10 in the outland, 4 in the valley.
  - Each where the ground falls 60–250 m within 300–900 m: a ridge's or plateau's shoulder above a lowland.
  - Kept off places, roads' junctions, the airstrips and their approaches, and the Wardens' sites.
  - At least 5 of them come down to big water: the sea, a lake-country lake, the valley's lake, Heron Lake.
- **A site's shape:**
  - 3–7 BENCHES following the hill's contours: each a level-ish TREAD 12–60 m deep, grass green or gold;
  - a RISER of 3–8 m between each tread and the next, in the ground's rock grey, painted three ways (NOTHING STRETCHED:
    `paintNoiseTri`). Its slope is no steeper than ~58°, its run ≥ 4.5 m — the 2 m mesh's limit, or teeth;
  - the benches' ends rounded off into the hillside.
  - THE HILL'S MASS KEPT: the summit, the ridge line and the huge hills' heights unchanged (the user, 2026-12-08: "don't
    change the huge hills"). Only the shoulder between them and the low ground is stepped.
- **The way down:** a switchback track down the benches (§5's `lane` kind): along a tread, through a cut in the riser
  at a hairpin, down to the next. Hairpins ≥ 10 m radius (the passes' rule), the joint to the roads ≤ 12 %. A view at
  the top.
- **How:** heights from a function of the site (its contour steps) at 2 m. The valley's grid takes it at load. The
  outland's 8 m grid can't hold a 4 m riser, so out there it goes into the ways' atlas (2 m texels, baked in the map's
  worker, read by the shaders and `MapData.height`) — the same as the shelves and passes, so no new texture.

## 5. The banked lanes — the sides 2 m up

A new KIND of way in `ways.ts`: `lane`. A track between banks, not a shelf cut into a hillside.

- **Its flat:** ±2.6 m — one car with room, two at a squeeze (the user's "max 2 car" for the shelf).
- **Its banks:** both sides rise to ~2 m over 4.5–6 m (no shorter: the 2 m mesh's teeth), the tops eased back into the
  land. Each side is its own kind along the lane: a grass bank, or a smooth slab of the rock grey through it; stepped
  in two strata now and then. They open where a track or a gate joins, and at a view.
- **On the ground:** the lane follows the land's own rise and fall. It is sunk into a rise (cut) or given banks (fill),
  whichever is less earth.
- **Where:**
  - every track through the lake country;
  - the terraces' ways down;
  - chosen stretches of the existing trails over open ground, 150–600 m each, never at a junction, a bridge, a place's
    yard or a race's start / finish.
  - About 12 km in all: ~8.4 km outland, ~3.6 km valley.
- Drawn and driven as every way is: the atlas, the physics' heightfield from `MapData.height`, no road paint on its
  rocky banks.

## 6. Roads, the GPS and what stands on the land

- **The new tracks** (the lake country's, the coast's, the terraces' ways) by `waysGen`'s A* with headings: water shut
  but at a ford, every open end joined or a LOOKOUT (`roadcheck.mjs`).
- **The trails into the sea** are re-routed along the coast.
- **Nav / the GPS:** a route never goes through a lake or the sea.
- **Moved off the water:** places, crates, the survey's notes, the daily crate, the Wardens' secrets, the solo race's
  targets, the event courses (`events.mjs --check`, `cargo test`) and `freeSpot`'s standing places
  (`npm run test:spot`).
- **The towers** stay. Regions and their unlocking are unchanged.
- **The map and the minimap** draw the sea, the lakes, the terraces' contours and the new tracks (§6b).

## 6b. The map, the places to see and their names

The user: "also need to update our map and view place and all".

- **THE MAP** (`MapView.ts`, `Chart.ts`) and **THE MINIMAP**, drawn again from the new land:
  - the sea to the map's edge, its coast, islands and depth;
  - every lake of the lake country, their islands and fords;
  - the terraces' benches in the contours, the risers as rock;
  - the new tracks and lanes, the re-routed trails;
  - the regions' fog over all of it as now (`mapfog.mjs`), and the GPS's routes round the water.
- **NEW VIEW PLACES** — lookouts: a place found, its ◆, a bench (`Benches.ts`), named on the map:
  - 3–4 headlands and cliff tops over the sea, one on an island;
  - 2 knolls over the outland's lakes, 1 over the valley's;
  - the top of every terrace's way down: 14.
- **The places that move** keep their names, rewards and save ids (found stays found): The Shallows to a shore place,
  The Brink 3 to a headland lookout.
- **Names** for the sea, the lake districts, the bigger lakes and the terraces: our own, in the map's style.
- **Every list that holds places, updated with them:**
  - the survey's notes;
  - Hank's checklist and tips;
  - the objective line;
  - the journal's counts;
  - the events' places (`events.mjs`, then `cargo test`).
- **With each step:** each land change is drawn on the map, and its view places are added, before that step is shown
  to the user.

## 7. Co-op and the server

- The land is the same in every game (deterministic), so nothing new goes on the wire.
- **What changes on the server:** `proto/events.json`, if an event's course moves. So the SERVER IS DEPLOYED FIRST,
  on the user's word.
- **Checks:**
  - `coopways.mjs` (four players over the new tracks);
  - `coophost.mjs` (set down on free ground);
  - a new `cooplakes.mjs` (two cars ford, one sticks and is winched out, the same in both games);
  - `coopplane.mjs` (the plane over and on the sea).

## 8. Costs — each measured, every tier

| what | expected | how measured |
|---|---|---|
| the frame by the sea, in the lake country, on a terrace — ULTRA and the phone profile | the water ≈ the wetlands' (+0.13 … +0.23 ms ULTRA) or less where the sea replaces land (less ground, grass and trees drawn); terraces and lanes nothing (heights only) | `abq.mjs` at each, `?sea=0` `?lakeland=0` `?terraces=0` `?lanes=0` A/B, interleaved, uncapped 1080p |
| the load, cold and warm | ≤ the wetlands' ~0.4 s cold; the prep kept | `_load7.mjs`, `firstminute.mjs` |
| RAM, 4 GB Chromebook | level or less | `ramtotal.mjs`, `?mem=4` |
| the download | nothing (all generated at load) | `download.mjs` on the production build |

Phones must hold 60 fps, and a drive along the coast and through the lakes must not drop frames (`drivetour.mjs` there,
on a prod preview).

## 9. Checks

- **Pictures:** `seashots.mjs` and `lakeshots.mjs` from the ground, a hill and the plane, before and after; the user's
  eye in the game at each step.
- **Driving:**
  - `lakedrive.mjs`: every new track driven by the bot, the fords waded by a 4×4; a road car sticks and is winched
    out.
  - `trackdrive.mjs` outland and valley; `roadcheck.mjs`.
  - The terraces' ways driven down and up.
- **The plane:** `planetest.mjs`, `planeland.mjs`, `pilottest.mjs` — every strip, the pilot's routes, a landing on the
  sea.
- **The game's rules:** NOTHING STRETCHED on the risers and cliffs, `zfight` / `sheets` / `insideout` on anything
  built, boulders in grass.
- **The rest:** `npm test`, `test:spot`, `test:pilot`, `events.mjs --check`, `cargo test`.
- **Driven in the game** with the keys before anything is called done.

## 10. The order

Each step is its own commit with its A/B switch, shown to the user before the next:

1. **The wetlands removed** (§1). `npm test`; shots of the old marshes' ground.
2. **The places on the map:** the sea's coast, the two lake districts and the 14 terrace sites drawn over our own map
   (an image), for the user to move or approve.
3. **The sea** (§2), `?sea=0`; the trails re-routed. Shown from the coast and the plane.
4. **The valley's lake country** (§3), `?lakeland=0`, and its lanes. Shown, adjusted.
5. **The outland's lake country** along the sea, and its lanes.
6. **The terraces**, the valley's 4 first (`?terraces=0`), then the outland's 10, and their ways down.
7. **The lanes** on the chosen stretches of trail (`?lanes=0`).
8. **Roads, GPS, placers, events** (§6); the co-op checks (§7); the plane's checks.
9. **The costs** (§8), the whole checks (§9), driven; this doc's «Built» section; `CLAUDE.md`'s row.
10. **Commit; deploy** only on the user's word, the server first if `events.json` changed.

## 11. Decided, and what's still open

**Decided (2026-12-17):**
- many lakes with land between;
- the districts bigger and joined to a big water;
- terraces all over the map, on our own hills, as ways down, some to big water;
- a sea cut out of the outland;
- the plane intact;
- 70 / 30.

**Open:** the sea on the EAST (recommended, §2) or the north? Step 2's picture settles it with the rest.

## 12. The technical districts — narrow ways through big, blind terrain (2026-12-17)

The user: "narrow paths, and the surrounding terrain somewhat large so that it's possible to drive through and weave
between them … cramped, claustrophobic … other normal roads … if you are standing in one spot you shouldn't be able to
see everything all at once … Ridge / Crest, Bluff / Overlook, Saddle / Dip, Shoreline / Bank". Decided (asked): **in
districts** (~a quarter of the map, the lake country and the sea left open), **sides mostly 6–15 m**.

- **Where:** 4 outland districts and 1 in the valley (`technical.ts TECH`), clear of the airstrips (≥ 1.6 km), the lake
  districts, the sea, the terraces, the places (their yards flat) and the huge peaks (over ~600 m left alone).
- **The land** (`mapPrep.techLand`, at load, before the sea's shore and the terraces): long RIDGES / CRESTS 14–36 m over
  the land, ~170 m apart, wandering; their crest lines dip into SADDLES now and then; one face of each steep (~35°,
  never over 52°: nothing stretched) — a BLUFF, its top an OVERLOOK —, the other long and gentle; where a district meets
  the sea or a lake the ridges end in BANKS over the water. The normal roads run on through, in cuttings (the ridges
  eased down within ~45 m of a road). Raised only — the low ground between is the land as it was.
- **The narrow ways** (`ways.ts`, a `lane` kind): 1–2 cars wide (±2.6 m), sunk into the ground (their own banks 3–6 m),
  winding along the dips, over the saddles, up to the overlooks (a lookout and a bench at each); joined to the roads at
  the districts' edges; every end a lookout.
- **Seen:** down low you see the next ridge, not the district; from an overlook, the district.
- **Costs:** the land is the grid's (nothing a frame); the lanes in the ways' atlas (~2 MB); measured.
- **Checks:** driven (each lane, a 4 × 4 and a road car), `roadcheck.mjs`, `?tech=0` the A/B.

### 12b. Built — the districts as made (2026-12-17, evening)

- **Sculpted in Blender** (`frontend/scripts/oth/techsculpt.py`, headless `-b`, or in a window to watch): in each
  district, plains, hollows (most with a POND, levelled, its rim ≥ 1.2 m over the water), bluffs facing them, curving
  ridges with saddles, and knolls and tors between them — 8–22 m gaps, nothing alike. Baked to
  `public/oth/valley/tech<i>.bin` (int16 cm, a signed lift) plus `tech.json` (its ponds and hubs). Added at load
  (`mapPrep.techLand`); `?tech=0` turns it off. The uniform terraces are off (`?terraces=1` turns them back on).
- **The LANES** (`waysGen.ts lanes`, then `waysData.ts lane-*`): 146 narrow ways (±2.2 m), 78.6 km, joining every hub
  to the roads (a minimum tree from the road ends). Half are rocky (no road paint, the rock mask's), half are dirt
  roads. Each lane sits ON THE GROUND (`waysGen.refit`: the ground eased over ±6 m, held to 35 %). The first fit's
  16 % cut 10–92 m faces into the land.
- **The rock along the lanes**: built, then removed at the user's word (`?lanerocks=1` puts it back).
- **The look** ("repetition and patches"):
  - rock in a district only on the steep breaks, ~42° and up, in both the mask (`mapPrep.outlandRock`,
    `outcropRock`) and the shader (`Terrain.ts outlandMask`, `techK`);
  - a way's bank normal faded out across its triangle (`vLedgeN.w`);
  - the grass on a way's bank reads the slope the ground is drawn with (`Grass.ts`). Its blades had been left out in
    dark wedges.
- **The FPS** ("just rotate the camera"; `scripts/harness/rotdrop.mjs`: the car parked, the camera orbiting,
  uncapped headless ULTRA 1080p). It was 74 fps, with 90 frames ≥ 25 ms a turn:
  - `Horizon.rays` searched every way's segments for each sample. It now reads the baked atlas (`wayCutAt`).
  - `wayNear` asked every chunk on every height query. It now asks only the 64 m grid's cells under its box.
  - Now: 330 fps in district 0 and 314 in district 4, against 348 / 294 with `?ways=0`; 0 frames ≥ 25 ms.
  - Driving a lane (`hitchprof.mjs`, `SET=lane-0-15`) is level with an ordinary outland road: median 4.4 vs 4.1 ms,
    5 vs 6 frames ≥ 25 ms. Those frames are the outland job's tree placement in the first seconds.
- **Open**:
  - 4 hubs not joined;
  - the ponds not yet looked at in play;
  - `npm test`, `roadcheck`, `events.mjs --check` / `cargo test`, co-op;
  - names on the map.
