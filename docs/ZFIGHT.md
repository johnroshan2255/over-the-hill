# Nothing in one plane — z-fighting (2026-12-03)

The user, with a video and three pictures: *"almost all houses' colour is vibrating, also inside my car the colour is
vibrating … same issue is in all houses, at least some part of the house, and some random places. Fix all."* The
pictures: a cockpit with red patches through the dark trim, a blue shed, a red barn with a checkered tin roof.

**The rule from now on:** no two faces of one thing lie in one plane, facing the same way, overlapping. The depth
buffer can't tell them apart, and which one shows changes pixel by pixel as the camera moves. A step of the depth
buffer at the game's 0.3 m near plane is about 1 mm at 70 m, and six times that in first person (0.05 m). Every model
gets checked with `scripts/oth/zfight.mjs` before it goes in.

## What it was

| where | what lay in one plane | how much |
|---|---|---|
| every car's cabin | the cabin (`cab_*`: floor, headliner, firewall board) 3.7–4 mm in front of the body's own inner faces, painted the car's colour. Undented, that holds. **A dent** closes the roof skin and the headliner each by its own share of its gap to the safety cell, creased on top, and the body's triangles are far bigger than the cabin's, so the red pan came through the dark trim in patches. | 0.2–0.7 m² a car; a dented off-roader's drawn mesh: **5.47 m²** within 4 mm |
| the houses (`places.glb`) | lapped tin sheets, shingle courses, plinth blocks, floor and wall boards at 0–1 mm. The AO bake also shaded each overlap dark, which made the checkered roof. | **406 m²** in the near models, 20 m² in the far ones |
| the build kit (`kit.glb`) | the same kinds of laps | 22 m² near, 16 m² far |
| the light bar (`gear.glb`) | each reflector well's face exactly in the housing's front; the shovel's tip in its blade | 541 + 65 cm² |

Checked and not a problem:
- the water (it doesn't write depth);
- the headlamp beams (blended);
- the terrain grid (flat on the CPU, displaced in the shader);
- the plane's `col_*` / `_torn` / `cracked` copies (never drawn together);
- `gather.glb` / `debris.glb` (separate items, each at the origin in the file).

## The fixes

- **Cars — `src/assets/underCabin.ts` `dropHidden`, called in `loadModels.ts` once the cabin is in place.**
  - Every part of a body triangle lying under a cabin triangle, facing the same way and up to 8 mm behind it, is cut away. Then the same is done for the cabin under the body's trim.
  - A triangle that's wholly under it becomes a point: its indices collapse to one corner, so the buffers keep their shape for Damage.ts.
  - A triangle that's partly under it is split in four, again and again down to pieces of about 0.2 cm². Only the pieces wholly under it go; the new corners blend every attribute.
  - `?cabcut=0` gives the A/B.
  - Result on a dented off-roader: 5.47 → **0.14 m²** within 4 mm (`zfightscene.mjs CARONLY=1`). What's left is slivers under 6 mm wide along the cabin's edges, plus 25 cm² of exactly coincident corners.
- **Houses and the kit — `scripts/oth/assetkit.py` `separate_coplanar`, in `Part.done()` of `places.py` and `buildkit.py`.**
  - Each plane's fighting faces are layered in build order. Each takes the least move out along its normal that leaves it 4 mm from every overlapping face already placed, so lapped sheets come out 0 / +4 / 0 mm.
  - On a box piece (nearly all of them) only that face moves, so the box gets that much thicker and nothing else moves. Any other piece moves whole.
  - The near models: median 4 mm, at most 2.8 cm (one face).
  - **The far LOD** (`far_lod`, drawn from 70 m out to the tier's reach, where a depth step is 1 mm … 16 cm) gets 2 cm, applied before the collapse while its pieces are still boxes. The collapse (to ~12 %) then flattens every board and sheet into a pair of faces on the same corners, one facing each way. The export keeps one of the two, either one; the places' materials cull back faces, so **far houses were see-through skeletons** wherever it kept the inner face (seen at 100 m: `houseflick.mjs`, D=100). So, after the collapse (`drop_covered`):
    - each flattened pair keeps the face looking out from the building's middle;
    - a face behind a same-facing face that covers 80 % of it is deleted (a roof's deck under its sheets);
    - a short layering pass holds what's left 2 cm apart.
    The far houses are now solid, with no pairs left.
  - `NO_COPLANAR=1` builds them as before, for an A/B.
  - Result (every pair within 3 mm, `zfight.mjs`): places **406 → 0.8 m²** near and **20 → 0.04 m²** far; the kit **22 → 0 m²** near and **16 → 0.09 m²** far. Same triangles (far: 24 098 → 23 976); files the same size. Colours checked against the old files per material (`glbcol.mjs`): within 1 %.
- **Gear — `gear.py`:** the reflector wells 1.5 mm proud of the housing, the lenses 3 mm proud, the shovel's tip 0.5 mm inside its blade.
  2026-12-03 (round 2): the jack's web 3 mm short of its flanges' ends (they lay in one plane with the foot's
  underside), the light bar's bracket lifted 6 mm off the housing's floor, the cross bar's lower box 3 mm short. What
  `zfight.mjs` still lists in `gear.glb` is pieces of the kit against each other (jack × shovel, rail × jack …): one
  file holds them side by side at the origin, but the game places each on its own, never one over another.

## Round 2 — everything as the game draws it (2026-12-03, later)

The user: *"fix z-fighting all places — in-game vehicles, buildings etc. There are some broken cars in the game which we
cannot drive, just in the game at random places; they have the z-fighting issue too."* Round 1 checked the model files.
This round checks **what the game actually draws**, which includes the geometry built in code. Most of the fighting
turned out to be there.

- **The builder's geometry — `src/oth/coplanar.ts` `separateCoplanar`, run in `Bridges.ts Builder.geometry()`.**
  - Every `Builder` (`box`/`log`/`quad`/`tri`/`raw`) now records where each piece starts. That covers the landmarks: the wrecks (the Drowned Truck…), towers, forts, camps, mines, shops, the bridges, and the props' instanced kinds.
  - The pass finds faces of different pieces facing the same way (within ~5°), overlapping, under 5 mm apart:
    - an EXACT hash on each triangle's own plane;
    - a NEAR hash on normal cells (0.04, inserted into every cell within 0.004) and 3 cm slabs;
    - each bucket swept along x, with a clip of the two triangles to measure the overlap.
  - It layers them in build order with the least move that leaves 5 mm to every neighbour already placed, in front or behind, but never through its own piece. It then moves every vertex of that piece lying on the face's plane, so a box grows on that side and nothing cracks.
  - It runs in Float64 coordinates local to the geometry: the landmarks sit kilometres out, where float32 steps are 0.5 mm.
  - `?coplanar=0` gives the A/B; `npm run test:coplanar` (in `npm test`) has the unit cases.
  - Result at 4 mm (`zfightbuilt.mjs`): **546 → 0.48 m²**. The wardens' instanced prop went 4026 → 27 cm², and every bridge is clear.
- **The bridges' planks:** their random skew is now limited against the plank before. Next to each other, their ends crossed (the regular and the rope bridges).
- **The cars as loaded — `coplanar.ts separateMeshes`, in `loadModels.ts` after the cabin cut.**
  - The body with its cabin, each door, and the wheel, held 2 mm apart. A piece here is what shares a vertex position.
  - It covers the tyres' tread blocks, the chassis rails, the doors' skins, and the paint over the underbody.
  - `zfightcars.mjs`, flush (under 0.3 mm) / 0.3–2 mm, in cm²:

| car | flush | 0.3–2 mm | the pass |
|---|---|---|---|
| boar | 246 → 72 | 823 → 160 | 46 ms |
| gelande | 170 → 0 | 937 → 169 | 46 ms |
| eightyeight | 319 → 0 | 630 → 878 (the faces now held at 2 mm count here) | 48 ms |
| offroader | 128 → 16 | 411 → 131 | 69 ms |
| squarebody | 193 → 0 | 976 → 154 | 40 ms |
| wagon63 | 248 → 0 | 750 → 202 | 44 ms |
| lynx | 69 → 0 | 577 → 172 | 39 ms |

- **The gear as loaded (`Gear.ts loadGear`)** — the same pass, each piece on its own: bar 512, jack 131, shovel 32 cm² → **0**.
- **The houses (`places.py`):**
  - The stone ruins' walls each sit 6 mm off the one before, at their courses and their foot. Walls overlap at the corners, and a course's top lay in one plane with its neighbour's. `house_ruin_small` / `_big` went from 2269 cm² each → 0.
  - The laps go to 6 mm (from 4): corrugated tin moved along a sloped roof's normal left its slanted faces 1.5–2.8 mm apart.
  - Result: places at 3 mm, each building on its own (`zfight.mjs --each`): **0.88 → 0.36 m²**. The wrecked pickup (`pickup_wreck`, at the roadsides) is at 1 cm². Colours are the same as the old file per material (`glbcol.mjs`), and `places.json` is unchanged.
- **Tried and dropped:** the same pass over the places' models at load. It took 700 ms, and at 3 mm it did worse on some houses than Blender's 6 mm.
- **Costs:**
  - The builder's pass all happens at load, before PLAY. It takes **426 ms** on this PC and **1.8 s at CPU ×4, tier low**. The time to ready was 31.2 s on against 32.1 s off, inside the run-to-run noise.
  - Nothing runs while driving (checked over 40 s of driving and the outland's placing) or per frame.
  - A car's pass takes 40–70 ms on load (about 0.3 s at CPU ×4), which adds to the garage's bring-in.
  - Triangles, draws and files are unchanged.
- **Checked by looking** with the pass on and off (shots): the logging truck, the Fork Lookout's tower from below, the fort's shed, a camp, the Drowned Truck, and the Boar, Eighty-Eight and Offroader driven and then seen up close. Nothing cracked or moved. The thin light lines between the fort shed's boards are the model's own, and look the same off.

## The cut's cost: every car's lamps (2026-12-07)

**Every car's head and tail lamps were dark from 2026-12-03 to 2026-12-07.** The cut under the cabin (`underCabin.ts
dropHidden`) handed the body back INDEXED. The lamps' search (`loadModels.ts lensesOf`) took no indexed geometry: every
car's lenses were "none" (the dev server's console: "steppe: no head lamp — no lens named …"). Found that way too, the
body was then made a plain list again for the draw (`Vehicle.ts mergeParts` — the doors have no index) in the INDEX's
order. The lamps hold their lenses' vertices by number (Lamps.ts), so on the damage's first sync (`follow`) the lenses'
light was put on other faces of the body: white slivers by the wheels and the tail lamps, the lenses black.
- **Fixed where it began:** a body with no index KEEPS none — a triangle cut away is made a point in its own place, the
  pieces kept of one added after the last; every vertex keeps its number, on the model and in the drawn shell alike.
  `lensesOf` reads an indexed geometry too since (none comes to it now).
- **The check that missed it:** `lampCheck` compared the lit faces with the drawn shell — moved with them, they passed.
  It also compares them with the MODEL's own lens now (an undamaged car): the old cut fails it, 3.42 m off.
- **Checked:** `lampshot.mjs` all 21 cars ok, the steppe and the bronc lit at night (no slivers); `zfightcars.mjs` the
  documented numbers to the cm² (boar, gelande, eightyeight, offroader, squarebody, wagon63; the steppe 298 → 0) — it
  skips what writes no depth since: the lamps' lit faces and halos and the beams' cones (additive, drawn over their
  lenses by design) were 6 m² of "flush" once the lamps came back. Cost: 105 vertices more on the steppe and the bronc,
  801 on the off-roader (the cut triangles kept as points) — 0.2–0.8 % of a body.

## Bites

- **Blender 5.2's glTF exporter loses vertex colours** on a mesh with several materials. With `export_vertex_color='ACTIVE'`, only the first material keeps its colours; every other one is written as 1.0. The houses came out white.
  - `assetkit.patch_gltf_vertex_colors()` fixes it for the run and is called before both exports. It patches `primitive_extract.py` `manage_material_info`.
  - After any rebuild, check the colours (`node scripts/harness/glbcol.mjs <mesh> old.glb new.glb`: `COLOR_0` per material). The Mac's export didn't hit this; this machine's did.
- **ambientCG answers Python's default client with 403.** `ensure_tex` now sends a plain browser User-Agent.
- **Headless can't show it.** With a still camera, z-fighting resolves the same way every frame, so frame-to-frame diffs stay clean even on the old houses. And with the camera nudged, every edge flickers. Judge it by the geometry (`zfight.mjs`, `zfightscene.mjs`) and by looking at it.

## The tools

- `node scripts/oth/zfight.mjs <file.glb> [eps=0.004] [--list]` — pairs within eps of one plane, facing the same way, overlapping, by mesh and material (plain and Draco; `draco3d` is a dev dependency).
- `node scripts/harness/houseflick.mjs <outdir>` — the houses with the camera nudged each frame: a flicker map per view (env D, N, NEAR).
- `node scripts/harness/glbcol.mjs <mesh> a.glb b.glb` — a Draco GLB's vertex colours per material, old against new.
- `node scripts/oth/zfight.mjs <file.glb> 0.003 --each [--list]` — each mesh scanned on its own (a file of buildings each at the origin).
- `node scripts/harness/zfightbuilt.mjs` — the builder's geometry in the loaded world, by landmark (instanced kinds in their own space; squashed meshes — the rolled-up shop doors — skipped). Env `TOP`, `EPS`, `Q` (`&coplanar=0`: the A/B).
- `node scripts/harness/zfightmodels.mjs` — the places' models as loaded (`?zeps=` keeps their parts for it).
- `node scripts/harness/zfightcars.mjs [car,car …]` — each car as drawn, the pass on and off.
- `node scripts/harness/zfightscene.mjs` — every mesh in the loaded world (not the instanced ones). `CARONLY=1`: the player's car after a set of dents. `EPS`, `Q` (extra URL params).
- `node scripts/harness/sheets.mjs` (2026-12-06, its sibling — "it's actually a paper"): every drawn mesh split into connected pieces (vertices merged at 1 mm); an OPEN piece ≤ `THICK` (3 cm) thick and ≥ `AREA` (0.25 m²) is a SHEET — seen from behind, it's gone. Listed by area and the nearest place. Env `PORT`, `TOP`, `Q`. Clapboards and shingles are thin closed boxes and aren't counted; a lap of open sheets is — the wonders' water and haze are sheets by design. Also INSIDE OUT: a closed piece wound inward (its signed volume below zero; a two-faced panel's is ~0 and isn't counted) — `DETAIL=<place>` lists each one's size, colour and volume. Offline, for a model: `node scripts/harness/insideout.mjs <file.glb …>`.

## Costs

- **Car load:** +13–73 ms a car on the laptop (11–25 % more triangles on the car's body; the off-roader 19.4 k → 29.8 k).
- **Damage:** the per-vertex dent walks those extra vertices too.
- **Buildings:** no change in triangles or draws.
- **fps:** none. ULTRA, the morning's build against today's, interleaved: mean 3.997 against 4.005 ms, the car's view 6.78 against 6.63 ms (`docs/PERF.md`, 2026-12-03).

## What's left

**The sweep (2026-12-03):** `zfight.mjs` over every `.glb` under `src/assets/models/`. Nothing left over ~0.1 m² that can
show: `places.glb`'s millions of cm² are its buildings against EACH OTHER (each one lies at the file's origin, the game
puts each in its own place); `debris.glb` and `gear.glb` the same (pieces side by side); the guns' pairs are under a
square centimetre, inside their own grips. What's real is the list below, all small and rarely seen.

- **After round 2:** `ghost_house`'s siding tops at its first-floor ledge (1260 cm², 1.9 mm, same material, facing up, under the upper floor). The kit's far foundation stones' tops (688 cm², underground) and porch roof (214 cm², shingle on shingle). The Boar's flush 72 cm² and the Offroader's 16. The riders' skin on skin (moto, mtb: one colour). The plane's `col_*` / `_torn` copies are never drawn together.
- ~~Every car's chassis rails overlap each other by 166 cm²~~ (round 2: held apart at load). ~~The stone ruins~~ (round 2).
- The trapper's cabin's logs (tubes): 18 pairs.
- Far pieces moved whole after the collapse by 2–10 cm (about a pixel at 70 m); the eave's last strip of deck deleted with the sheet that mostly covered it.
- The car's slivers along the cabin's edges, under a dent.

## What lies ON the ground (2026-12-07 — "that thing near the car")
- A dark crescent beside a wheel on the start's mounds: the car's contact shadow cut by the ground. The sheets laid on the ground (the
  cars', bikes' and walkers' contact shadows, the strips' marks) took `MapData.height` — bilinear in each 2 m cell — while the
  ground is DRAWN as two flat triangles a cell (`Terrain.ts`, diagonals alternating): where it curves hard the two part by up
  to 0.3–0.4 m (the mounds, a track's cut), and a sheet 4 cm up went under. Now they take `MapData.drawnHeight` — the
  triangles' own height (four `height()` reads; 225 vertices a car). Checked by a red sheet 1 cm over the worst spot: on
  `height()` the ground cut crescents through it, on `drawnHeight()` none.

## The depth itself: REVERSED-Z (2026-12-08 — "lots of z-fighting … near the plane, the houses and buildings by it, even the trees")
- **Why it flipped:** the depth buffer kept a standard projection's z/w in 24 bits. Its step grows with the square of the
  distance — z² / (near · 2²⁴): at the chase camera's 0.3 m near plane 2 mm at 100 m, 1.8 cm at 300 m, 20 cm at 1 km. The
  laps above are held apart by 2 mm (cars) to 2 cm (far LODs), so from the plane — 150–400 m up, everything that far — the
  depth stopped telling them apart; two impostor trees a few cm apart in depth flipped whole crowns.
- **The fix (`src/oth/gfx/depth.ts`):** near → 1, far → 0 into a FLOAT depth buffer (its steps finest near 0, now the far
  end): about 2⁻²³ of the distance all the way out, 0.1 mm at 1 km. Each camera's projection has its z row negated
  (PlayCanvas's frustum culling unchanged), its shader matrix's z row written exactly; cleared to 0, GREATER-EQUAL, a polygon
  offset's sign turned (`material.ts`); every shader gets `USE_REVERSED_DEPTH_BUFFER` (the sky's far plane — `Sky.ts`).
  WebGPU: PlayCanvas's fixed `depth24plus-stencil8` made `depth32float` at the device. WebGL2: `EXT_clip_control` (0 … 1);
  the MSAA buffer is already 32F. `?revz=0` the standard depth.
- **Measured** (`scripts/harness/zmap.mjs`, the camera stepped 2 mm, the pixels that flip; standard → reversed): 400 m up by
  Stillwater Field 0.025 → 0.005 %, over the ruined town 0.21 → 0.09 %, over a forest 0.05 → 0.03 % — WebGPU and WebGL2
  (LOW too) alike. The hangar from the chase camera, the town's street, the cockpit, a forest from the ground: unchanged —
  what flips there is edges stepping across pixels (the battens, outlines, leaves), not depth.
- **Checked:** every car's lamps on their lenses (`lampshot.mjs`, the polygon offset), the garage (`garagetest.mjs` ALL
  PASS), the title's world, the impostor and ground-cache bakes (offscreen, orthographic), `npm test`.
- **Cost:** none (`abq.mjs`: ULTRA 1080p WebGPU and LOW WebGL2, ± 0.1 ms either sign).
- **Bites:** a harness comparing frames needs `adaptive=0` — the adaptive resolution moving between two shots reads as
  every edge changing (the first measurement of this was fooled by it).

## The trees' pops (2026-12-08 — after reversed-Z, the rest of "fix all of them")
What changed on a tree at once, every frame it happened — none of it depth, all of it read as "the trees flicker":
- **An impostor's VIEW** — the nearest of 12 directions × 3 heights baked: going round a tree its crown snapped 30°; and
  every tree at one elevation at once as the plane climbed through 14° or 40° (`Trees.ts`, IMP_BLEND). Now the two views
  either side, over the middle half of the step between them: each pixel takes one or the other by a screen-space
  dither as often as the blend's weight says — the eye sees a blend; a pixel still reads two textures (a true mix read
  up to eight: +0.1–0.17 ms over a town's woods from the air — dropped for it). `?impblend=0`, `?impband=` (0.5).
  Within 150 m (`IMP_MIXD`, `?impmixd=`) the views are MIXED instead: there an impostor is many pixels high and the dither
  stippled its needles (seen the same day, from the ground); few trees are that near, and the reads cost nothing
  measurable (ULTRA −0.07 … +0.045 ms, LOW `mobile=1` arms swapped ±0.06 either way — the order's own bias).
- **The LOD switch** — near → mid → impostor, swapped whole: a crown's top jumped. Now for 0.35 s after a change the tree
  is drawn in both, each keeping the pixels the other lets go of (the same dither: never overlapping, never a hole); its
  instance's grow carries the start (`LOD_GLSL`), the shaders run the fade — no per-frame work on the CPU; a pick when the
  last ends drops the copies gone (`lodfade=0`). Not a band of distance: standing still, no ring of half-dissolved trees.
  Checked: mid-way the two share the pixels, after it the frame is the old one to the pixel.
- **The rank cull past `treeFar`** — a tree whose rank the share passed vanished. Now the last 15 % to go shrink to
  their foot first (~70 m of flight at 400 m); coming nearer they grow up out of the ground (`?rankfade=0`).
- **Measured** (`scripts/harness/treepop.mjs` — flights in small steps, the changed pixels in blobs): the worst step going
  round a wood 0.013 → 0.006 %, climbing over one 0.088 → 0.044 %.
- **Cost:** none — `abq.mjs` ULTRA WebGPU (town from the air, a hill, 400 m up, a forest; arms swapped) −0.06 … +0.08 ms
  either sign, LOW WebGL2 `mobile=1` +0.001 … +0.026; `movecost.mjs` 30 m/s the same; a pick +0.01–0.02 ms on the Mac
  with every dissolve live (the bookkeeping in typed arrays, by tree number).
