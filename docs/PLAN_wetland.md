# Plan: THE WETLANDS — the mud out, shallow water in the low ground (2026-12-12)

**Status: BUILT 2026-12-12, solo and co-op (its «Built» section below) — NOT committed (with the wrecker and Hank).**

The user's words (2026-12-12): "we have roads and dirt road, so remove the dirt road and its texture from our game.
instead we need to have something else [four pictures] … some places have land and some place watery … in the valley
and a lot of the outland as well, but don't put that in high places, make it in lower areas … make 30 % of the place
like that. It's simple: we already have a lot of lower areas and rock texture / shader and also water, so put water
there, remove grass where the water is and change the water's surrounding side a bit clay colour. Keep this as a
serious task; once done check all look like the reference images, check solo and co-op, no fps drop and no new cost —
even a 4 GB Chromebook can easily play multiplayer with 4 users. If users get stuck in those places then others with
powerful cars can help them out."

Asked which "dirt road" (every road of the game is a dirt track — the GPS, the events, the races, the crates and Hank
follow them): **"The mud only"** — every road stays where it is; the MUD goes (the twelve mires on the outland's roads,
the valley's marsh and mud holes, the outland's bog — `mud.bin`, `mireMud`, `bogMud`, their brown paint), and the
wetlands take its place. A road crosses a wetland wet, as in the pictures.

## The look (the four pictures)

- Shallow **teal water** in winding channels and pools, **grass islands** in it, a thin **white line** along every
  water's edge (the pictures' painted foam), the bed showing through at the shallow edge.
- A **clay bank** round the water — a reddish-brown wet earth band a metre or two wide — then the grass.
- **No grass in the water** or on the clay; **reeds / cattails** at the edge (the grass's reeds, as the mires had).
- Only on **low, flat ground** — hollows, valley floors, flats by the lakes and rivers; never on a hillside or high up.
- About **30 % of the low ground**, valley and outland; none on a road's bed itself beyond a shallow crossing, none on
  the places (towers, garages, pumps, airstrips, bays, the knoll's pad, the Wardens' sites, bridges' ends).

## How — no new texture, no new draw, nothing a frame

1. **The field** (`mapPrep.ts wetlands`, in the map worker, kept by `prepCache`): a 0 … 1 wetness on each grid — how
   low the ground lies under the land round it (the hollows the gold / green already reads), how flat, how high (none
   over the low country's height), its patches broken into channels and pools by a slow warped noise; the threshold
   picked so 30 % of the low flat ground is wet. Kept off the places and the roads' beds (a road through it: wet ruts,
   puddled, not a pond).
2. **Where it is kept:** the box — `trailTex`'s B (the mud's slot, the mud gone); the outland — the world grid's normals'
   A, signed (above ½ the dryness as now, below ½ the wetness: a hollow is never golden, so one channel carries both,
   filtered smoothly). **No new texture** (WebGPU's 16 a stage are full), no memory added.
3. **The paint** (`Terrain.ts` SURF — the ground cache's bake, so nothing a frame where the cache draws; the far ground
   and the walls a few lines live): the water's edge from the field + the paint's fine noise (ragged, winding), the
   white edge line, the shallow bed, the clay band; `s.bog` the water (the puddles' pass mirrors the sky in it) — its
   colour teal and clear, not the mud's brown; `grassy` / `under` 0 there.
4. **The grass** (its bake reads the same SURF): none in the water or on the clay; the reeds at the edge.
5. **The rest keep off** (CPU — `MapData.wetAt`, the same field): trees, bushes, rocks, clutter, flowers, crates.
6. **Driving** (`MapData.mudAt` → the wetland): soft and slippery in the water — wheels spin, a weak car may stick; the
   4×4s and low range get out; another player's winch / tow pulls you out (`Winch.ts`, there already). Spray from the
   wheels (`Dust.ts` water). Same on every screen (the field is the map's: every game the same).
7. **Out:** `mud.bin`'s brown mud, `findMires` / `mireMud`, `bogMud`, the brown MUDC paint. `?wet=0`: the land without
   the wetlands (the A/B).

## The checks

- Shots against the four pictures: from the chase camera, at 2 m, from 40 m, from the plane — valley and outland, noon
  and the golden hour, dry and in rain (`wetshots.mjs`).
- The share: 30 % of the low flat ground wet, none on high ground or slopes (`wetcount.mjs`).
- Nothing on the places, nothing across a bridge's end, roads still drivable (`roadcheck.mjs`, `trackdrive.mjs`), the
  GPS / events / crates / Hank as before (their harnesses).
- Driving in: a light car stuck, a 4×4 through, a stuck car winched out by another in co-op (`wetdrive.mjs`,
  `coopwet.mjs`).
- Solo and co-op suites again.
- **The cost:** `abq.mjs` ULTRA at a wetland view and the old views, the phone profile (CPU ×4, LOW), the load's time
  and memory (the 4 GB Chromebook: `?tier=low`, four players) — nothing more than now.

## Built (2026-12-12)

**Where they are** — `mapPrep.ts wetlands()` (the map worker, once a load; kept with the preparation — `prepCache`):
the heights on a 16 m grid (the box's own inside it); the LOW COUNTRY = gentle (≤ ~10–14°, the slope at 16 m and at
~64 m), not over the land a kilometre round (≥ −14 m under it), under ~600 m; each cell scored by how hollow it lies
(under the land 256 m and 1 km round) less its slope, plus a slow 420 m / 140 m wander (patches, not a ruled line);
the top 88 % of that ground's score taken (`share`), its edge eased — what comes out is **~30 % of the low country a
wetland** (`wetshots.mjs`'s census: the low country 21.9 % of the land, a wetland over 30.5 % of it, water or clay on
17.5 %; the wetland zone 15.7 % of all the land, water 2.7 %; the valley's land 13.8 % water or clay). Never on ROCK
(the box's mask R, the outland's rock — no pools painted on a grey slope). Kept off: the garages, the pumps, the strips (their length + 40 m), the towers, the
start's spawn and its first stretches, every landmark and outland place (+30 m — not the Bog, which is MADE a wetland),
the bridges' ends, the lakes and ponds (+60 m), the map's red edge (Edge.ts). **THE ROADS KEPT DRY** — every track,
road and narrow way: the wetland begins a few metres off its edge (`roadK`), so a road car never bogs on a road, the GPS,
the events and the races unchanged (`wetshots.mjs`: 11 of 57 576 points along them, one every 4 m, feel any mud —
the worst 0.30, a clay fringe). **The places placed after it kept dry too** (`MapData.dryAround`, once at load, before
the ground's first bake): the camps, the new sites, the Wardens' gardens and walks — 146 of 606 had wet ground, 0 now.
The SEEDED placers (Places, Sites) read the OLD mud (`meta.placeMud`, `MapData.placeMudAt`): nothing they place moved,
a save's ids the same. `?wet=0`: none (the A/B — and none of the old mud either).

**Where it's kept — no new texture, no new memory:** the box — the mud's R (`mud.bin`'s brown marsh and mud holes
replaced; its G, the wildflowers, kept) → `trailTex` B as before; the outland — the world grid's normals' A, signed
(`WET_A` 0.35: above it the dryness as before, below it the wetness — a hollow is never golden; `wet.ts dryOfA / wetOfA`
on the CPU, `gWetO` in the shader). The wetland's islands green in the box's mask (never the gold); the placers read
terrain.py's own dryness (`placeDry`), so no tree moved for it.

**The look** (`Terrain.ts`, the ground cache's bake — nothing a frame where the cache draws): `wetShape` — the zone
broken by two of the paint's noises (~47 m and ~13 m) into WATER winding round GRASS ISLANDS (more water toward a
wetland's heart), a band of reddish wet CLAY ~1–2 m round it (darker toward the water, footprints and smears), a WHITE
LINE of scum along the water's edge; the water TEAL and clear over its silt (painted, so the cache and the far ground
agree), the sky in it only at a glance (the puddles' pass, `s.bog`); rain rings on it in the rain. The grass's bake
reads the same shape (`Grass.ts`): no blade on the water or the clay, REEDS at the clay's outer rim. Its copy on the
CPU — `wet.ts wetShape` from the same noise (`noiseTex.samplePaint`): `MapData.wetZone / wetAt / drowned`.

**Kept off the water** (after the placing — the placers draw on as ever): trees, bushes, the places' sticks / logs /
stumps / cairns (`World.ts open`), stones (`Rocks.removeIf` — not the crags), the ground clutter, flowers, the crates.

**Driving** (`MapData.mudAt` — the tyres' mud, as the mires' was: grip 0.45, its drag, the wheels sinking): the water
0.7, the clay 0.4 (+0.15 in the rain). `wetdrive.mjs` (W held from the dry into the water, then S): a road car (`e30`,
rear-wheel) goes in at 29 km/h, bogs down ~10 m in and can't back out — it needs a tow; the 4 × 4s wade it — the
`scoutling` 184 m at 10–55 km/h, the `offroader` 138 m, the `powerline` 113 m. Mud on the car the clay's red-brown.
Co-op: another player's winch pulls a stuck car out (`coopwet.mjs`). The map (`Chart.ts`) draws the water teal and the
clay; the GPS's off-road legs go round the water where they can (`Nav.ts`).

**Gone:** the brown mud paint (MUDC, its ruts and pools), the outland's twelve MIRES (`findMires`, `mireK` /
`mireMud`, their uniforms), the Bog's mud (`bogMud`, `uBog`), `?mires=` (`mirecheck.mjs` no longer applies).


## Real water in basins (2026-12-13)

The user, from the game while it was being built: *"see its not water, just blue color with white border … each watery
place must be in a basin … add actual water"*. The painted water (teal on the ground, a white line round it) was paint
on a flat field. Now:

**The pools DUG, the water LEVEL in them** — `mapPrep.ts carveWetlands` (the map worker, after `wetlands()`, before the
normals, the pyramid and everything that reads the heights; kept with the preparation — `prepCache`):
- the WATER'S LEVEL: the ground smoothed (three box filters — ~20 m across in the box on its 4 m cells, ~24 m in the
  outland on its 8 m grid), less `WET_MARGIN` 0.1 m — worked out only at the corners of the sheet's cells (separable,
  lazy: no whole-grid blur);
- the BED: every height point in a pool (`wet.ts wetV` past `WET_VW` 0.62 less a little reach — the 2 m points in the
  box, the 8 m points out) dug to the level less `wetDepth` — 2 cm at the waterline to `WET_DEPTH` 0.48 m at a pool's
  heart (a wade, not a swim); a hollow already deeper stays deeper;
- the BANKS: every other point of a pool's cells raised to the level + `WET_LIP` 5 cm where it dipped under it — the water
  never shows where no pool is; a cell with no point dug is no cell of the sheet (no ring round them: the ground by a
  pool, a road by it, never raised);
- the SHEET: those cells, their corners at the level (the box's 4 m, the outland's 8 m), in 1 km tiles (125 of them,
  371 k triangles in all), each drawn only within `WET_FAR` 1 200 m of the camera and faded out from 840 m
  (`Water.updateWet` — a few at a time: 7 tiles, 14 k triangles from a hill over a wetland); past it the pools' BEDS are
  painted the murky teal of the water from above (`Terrain.ts` BED, in the ground cache: nothing a frame), so the far
  wetlands read as water with no sheet drawn; the depth at the vertices (`aDep` — no height read a pixel); its OWN CHEAP
  LOOK (`WET_SHEET` in `Water.ts`): the pond water's body by depth, the sky by Fresnel (the horizon's colour, no sky
  function), the glint, the ripples only within 60 m — no lapping foam line (two noise reads and two sines a pixel), no
  shadow read, no owner mask; after the terrain with the depth test (the banks stand over it);
- MURKY: a marsh's water lit as the pond water three times as deep (`depth *= 3` in the shader — the depth only for its
  colour and opacity) — at 2–48 cm the pond water's own clarity read as bare mud from above;
- KEPT: the level's offset over the ground at every corner of the sheet's cells (Int8, cm, in 32 × 32 blocks only where there's water —
  `WetLv`, `wetLvPack` / `wetLvGet`: 5 MB as whole grids, a fraction of it so): `MapData.wetLevel` reads THE WATER AS DRAWN (bilinear, a cell with a corner dug), to the centimetre — `waterAt`
  has it (the parachute lands in a pool under 0.6 m and wades out; spawns, camps, the companion and the bots keep out of
  it), `mudAt`'s water is it (full past 8 cm), `drowned` is it (+20 cm up the shore) or the clay — so the tyres, the
  placers and the eye agree (`vg/wetsheetprobe.mjs`: of ~2 100–2 600 pool points two spots, 2–16 under a sheet that isn't
  over them, none missing).
- KEPT OFF THE ROADS: no point dug within a sheet cell + 1 m of any road's, way's or track's edge (`roadGap`, the road
  field and the tracks' field — `roadK` uses the same): `wetshots.mjs` — 0 of 57 576 road points in the water or the clay.
- `MapData.dryAround` (the places placed after): a dried spot's sheet vertices let down 3 m under the ground and their
  level forgotten — a dried hollow by a camp is a grassy dip.

**The outland's pattern four times larger** (`WET_TILE_OUT` 188 m, the box's `WET_TILE_BOX` 47 m): the paint noise's
"47 m" tile has a 12 m base wave — pools 5–6 m across, which the box's 2 m grid digs but the outland's 8 m grid can't (a
pool painted, its grid points either side dry: mud showing; 279 of 1 118 pool points there dry). Out there: shapes
20–40 m, the pattern lifted 0.06 (no 13 m noise to spread it), its clay band from 0.57 (four times wider in metres
otherwise — clay with no water in it). The shader reads the noise at level 0, never a mip (the grass did already).

**The share** — the user: *"if water costing more then reduce it to 20% place or 15% place"*: `wetlands(… share 0.75)`:
`wetshots.mjs` — the low country 22.4 % of the land, a wetland over **19.1 %** of it; water or clay on 9.5 % of it (the
valley's low country 15.8 %, the outland's 7.8 %); the map's water 1.7 %; the roads 0 of 57 576 points wet; places with
wet ground 0 of 607.

**TREES ON THE ISLANDS** (the user: *"in the land between those watery places add trees so that I can use the winch to
escape"*) — `Trees.ts wetIsleTrees`: a 14 m lattice over the wetland zone (≥ 0.3), about half kept (hashed, jittered),
none in the water (the point and 1.5 m round it — `drowned`), off the roads / ways / paths, not on a slope over 0.5 or
rock; birch, aspen and oak, now and then a spruce, 7.5–15 m — a winch's knot within reach of a stuck car. In the
outland they're placed with its woods, tile by tile (`World.outlandJob`; an edge tile's ±1e9 bounds held to the play
area — it hung the job once). `?wettrees=0` the A/B.

**Driving** (`wetdrive.mjs`, after the share cut): the `e30` (a road car) bogs down at the clay and the water's edge and
stays stuck — a winch or a tow; the `offroader` wades 43 m (9.5 s in the water, 0–23 km/h), the `powerline` 77 m (15–35 km/h);
both back out.

**The load** — `wet:` laps in `prepMs` (a cold load, once — `prepCache` keeps it): the paint 130–165 ms, the pools
~270 / 160 ms (box / outland), the dig ~110 / 90, the sheets ~65 / 75 — about 0.9 s in the map's worker, once; the
outland's woods with the island trees placed at 56.6 s of a load where they were 55.0 without.

**The cost** (`abq.mjs "|wet=0"`, ULTRA uncapped, 5 rounds interleaved; the user's own Chrome open): **wet** (in one)
+0.00–0.02 ms · **wetair** (over one) +0.18, after the cheap look within noise · **wetfar** (a hill over the valley's)
+0.12–0.22 · **spawn** +0.32 (the knoll's view over the lake's low country). The phone profile (`CPU=4 TIER=low`):
every view within its noise (±1.5 ms of a 40–48 ms frame). **The RAM** (`ramtotal.mjs`: ten places, two laps, a full GC
each): the heap +5 MB (before the blocks), the GPU +7 MB; nothing builds up (heap 496 → 497 MB).

## One marsh, the lakes' water (2026-12-13, later)

The user, from the game: *"its single, not clustered … a plane sheet … I said I want clustered"* (their picture: a sheet
of water with grass islands, a white line at the edge, reeds), then *"we already have water in the game … make it like
our cheap water"*. Done:
- **CLUSTERED** (`wet.ts wetV`, `Terrain.ts wetShape` — the same formula): the zone sharpened (`zc = sm(0.1, 0.35,
  zone)` — no fringe of stray puddles), its heart ~70 % water round islands 20–40 m (the 188 m noise on both grids,
  ×3.1; the box's 47 m noise for islets, its 13 m one for a ragged edge); the clay a ~2 m band; FLATTER ground only
  (≤ ~6°, gone by ~9° — a bigger pool's water lies level). Water 2.5 % of the map (was 1.7 %), in marshes on the valley
  floors; the slopes that had puddles dry.
- **THE LAKES' WATER** (`Water.ts` WET_SHEET → `stillLook`: the ponds' colour by depth, ripples, sky, the lapping
  foam line); the bed silt-green in the shallows, dark teal in the heart; a baked white line at the waterline (far).
- **A SMOOTH SHORE** (`wet.ts wetSigned`, `mapPrep.carveWetlands`): the ground and the sheet's depth cross zero where the
  pattern does, between grid points — no more 4 m sawtooth teeth with foam spikes along them.
- **Checked**: in the user's Chrome (shots), `wetdrive.mjs` — the e30 bogs, the offroader 84 m and the powerline 74 m
  wade and back out, 0 errors; the cost `abq "|wet=0"` +0.13 … +0.23 ms at ULTRA; `coopwet.mjs` 5 / 6 — the same
  wetlands in both games, B bogged, hooked, pulled 14 m and seen so by A, but the last 2 m short of the shore: A, backing
  up a rock slab on its spot, ran out of grip (the pull's time raised to 30 s in the harness — the bog now 16 m in).

### Water lies level (2026-12-13, later still)

The user's screenshot: *"it works against physics/gravity — how is water on a slope? … add some wet places in the
middle with some grass and some trees"*. The level had been the ground smoothed ~12 m: a big marsh on a gentle slope
was a tilted sheet. Now (`mapPrep.carveWetlands`):
- **FLAT BODIES**: the pool cells grown from the lowest (8-connected) while their ground stays within `WET_STEP` 0.8 m
  of where the body began — a marsh on a slope is a FLIGHT OF LEVEL POOLS; each body's level at the low third of its
  rim's ground (its lower rim banked up a little); its bed filled to 65 cm under the level at most (a wade);
- **GRASS STRIPS BETWEEN THEM** and **ISLANDS** (ground over the level + `WET_ISLE` 0.6 m): the zone taken out at those
  corners (`dryAt` — the box's mud R, the outland's A), so the paint, the tyres and the placers see them dry; the
  island trees grow on them (`Trees.ts wetIsleTrees`: water within 10 m);
- each body's sheet its own vertices at its own level (no cell tilted to a neighbour's), cells all island left out;
- the wetland water's depth read per pixel from the ground (`Water.ts` WET_SHEET — `terrainHeight`): the shore exact.
- Checked in the user's Chrome (shots); `wetdrive.mjs` — the e30 bogs, the offroader 98 m and the powerline 79 m wade
  and back out, 0 errors. The water's share is lower — ~0.3–0.5 % of the map (flat ground only holds it).
