# THE WAYS — shelf roads, flat shores, mountain passes (2026-12-17)

The user (2026-12-17, morning): "make the other side of heron lake … a lot of places like this in the outland and the
valley … mountain passes / ghat roads, with smooth rocky and grassy places and hill points … test all the roads … all
roads connected or not ending midway — can end if it's a view point … the initial load in max 5 s".

## What a way is

`frontend/src/oth/ways.ts` — a road CUT INTO THE LAND through points `x, z, y, lip`: its flat ±3.2 m (`hw` for a wide
flat), the ground on its sides cut or filled to it and eased back no steeper than ~55° (`ext = 4.5 + 1.1·|Δh|`, reach
44 m), a 1.2 m lip on the water's side (`lip` ±1), `rough` its rise and fall and its lean toward the lip (a challenge).
Where two legs of one way come near each other (a hairpin) each leg's cut is blended by distance (`wayCut`'s legs —
the nearest alone left a sheer wall down the middle). `rock`: its banks painted rock (mapPrep `ledgeRock`).

The data: `waysData.ts` (`WAY_DATA`) — generated in the page by `waysGen.ts` (a dev tool, `await import()` from a
harness on natural ground, `?ways=0`):

- `shelf()` — a lake's or a pond's waterline found every 5°, the best stretch scored (rocky: a rise of 5–30 m behind;
  grassy: 1.2–7), the road along it at `R + off`, a lip toward the water; `joinShelf()` joins both ends to the nearest
  road (ghat's routing, ≤ 600 m, the joint held to 12 %);
- `ghat()` — A* on a 4 m lattice over (cell, HEADING): sixteen headings, a step turns at most one (22.5°) — a hairpin's
  radius ≥ ~10 m, its legs ~20 m apart (the first passes, A* by cell alone, zigzagged with legs 4–9 m apart: the 6.4 m
  roads overlapped into a staircase and the tour's car rolled on them); the cost the length × the side slope, a heavy
  price over grade 0.11, water and wet ground shut, other roads and an `avoid` line ×6; a way whose legs come within
  12 m of each other (`selfNear`) tried again 0.02 steeper, to 0.15; Chaikin ×3, every 6 m, the surface held to 12 % both
  ways, the lip on the low side;
- `hilltops()` — local tops 70–260 m over a road 300–900 m away, 900 m apart (the passes' ends).

In the game: `heron-shelf` (the hand-laid shelf road), `heron-flat` (the far shore — pale grey flat stone, rounded
stones on it — `Rocks.ts`), `heron-south-road`, outland shelves `shelf-o0/2/4/5`, valley pond shelves `shelf-v0…v5`,
passes `ghat-0…11` (eight outland, four valley — ghat-3 ends before the loop it made round its top), `join-track35/53/55/56`
(four old valley tracks joined to a road), and six more FLATS like Heron's — `flat-o0/2/4/5` and `flat-v4/5`, each on
the far side of its lake or pond from its shelf road (`scratchpad q7.js`: `shelf()` with `hw: 11`, no lip, 0.15 m over
the water, not a road).
Each way's line is a ROAD (mapPrep: after the grading, before the joins — painted, on the GPS).

## How it's drawn — the atlas

The ground's height in eight shaders (Terrain, the ground cache, Grass ×3, Water, Airstrips, Birds) and on the CPU
(`MapData.height`, the physics' tiles) reads ONE baked copy: `wayAtlas()` in the map's worker — each 64 m cell a way
reaches outside the valley's box, a tile of 33 × 33 samples 2 m apart (`w·(y − base)`, `w` as half floats), kept with the
preparation (`prepCache`); `uWays` (the atlas, RG16F) and `uWayIx` (a cell's tile and base, RG32F); read bilinear by hand
(four `texelFetch`) — the GLSL in `wayGlsl()`, the JS in `wayCutAt()` — what's drawn is what's driven. Inside the box
the ways are baked into its 2 m grid (`wayBake`).

Why: the first version searched the segments in GLSL — D3D's compiler unrolled its loops into every shader that reads
the height: **+60 s of shader compiling on a first visit** (Windows). The Heron ledges' 44-segment loop and their blocks'
3×3 got a bound the compiler can't fold (`z0 = int(step(1e30, abs(xz.x)))`, ocrop.ts) — the ground cache's pass
17 → 12 s of the GPU process's queue.

## Ends

`mapPrep` (after `joinDeadEnds`): every way's end that meets no road within 16 m and no place within 60 m gets a
LOOKOUT (`kind: 'view'`, "<landmark> Pass" / "Shore"); so does every path's open end ("<landmark> Trail's End" —
paths.ts routes them from a shore or a valley floor to a road); `roadjoin.ts`: a SUMMIT end (a mountain road's top)
gets a lookout too. `scripts/harness/roadcheck.mjs` — 42 dead ends → 13: the Wardens' towns' 12 alleys (back lanes
ending in their town) and the island's Lookout Peak (its watchtower on the top).

## Costs

- frame: +0.08 … 0.16 ms at ULTRA 1080p (`abq.mjs "|ways=0" ghat,ghatair 4`: 2.34 vs 2.19 ms on a pass, 2.33 vs 2.25
  from 60 m over it) — the atlas's reads in the vertex shaders;
- load: the atlas ~1.0 s of a COLD preparation (8 s in all, in the worker), nothing on a returning one (kept);
  the shaders: nothing over `?ways=0` (58 vs 60 s on a first visit — `_load6.mjs`);
- memory: the atlas 2112 × 297 RG16F (2.5 MB).

## The load (2026-12-17)

`scripts/harness/_load7.mjs` (a production build, one profile, a first visit then a returning one, PLAY at once):
a RETURNING visit ~8.6 s from PLAY (the map 2.1 s, the world 2.3 s, the car / hero 0.4 s, the shaders' warm-up from
the browser's cache 1.8 s); on the title the load runs behind it, so a player who reads it a few seconds waits less.
Taken off it: the title's garage warm-up once PLAY is pressed (`main.ts gateOpened`), the map chart painted alongside
the shaders' warm-up, not before it. A FIRST visit is ~60 s on this laptop — ~30 s of it the GPU process compiling ~80
programs (a cold shader cache; `_shaderprof2.mjs`, `_glslbench.mjs`); the 5 s is not reached there.
