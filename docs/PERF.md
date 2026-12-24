# PERF — 500 fps on the PC, a constant 60 on a Snapdragon 6-series phone, both at ULTRA

The user, 2026-11-06: *"i want to get 500 fps uncapped … make a plan to get 500+ fps so even snapdragon 600+ phone
will give const 60+ in ultra"*; *"we can hide things from far"*; *"do all the steps … even more graphics webgames get 800 fps"*; *"the trick is to
preserve the visual appearance while reducing the actual rendering cost"*; *"check the cheapest way to create water"*.
This is step 8 of `MIGRATION.md`, with the phone made a goal of its own.

## 2026-11-16 — the 1000 fps question: what can go without changing a pixel (next to nothing), and why

The user: *"check where we can optimize our code to get 1000 fps in ultra for pc, and 100+ const fps in mobile
snapdragon 600+"*; then, of the list below: *"do all the steps, dont change the look"*. So: only changes that leave the
picture as it is, each proven with a pixel comparison. **They are in, and they bought nothing that can be measured on
the M4** — the frame has no free waste left in it; what it costs is shading that shows.

The M4, release builds (`vite build` + `preview`; the commit before, bd91498, frozen on :5201), ULTRA, 1920 × 1080,
uncapped, WebGPU. The machine was IN USE all day (an editor, a VPN): 3–4 reps were ±0.2 ms and gave wrong signs twice —
everything below is ≥ 6–8 interleaved reps, medians (four IDENTICAL tabs, 8 reps: 2.29 / 2.33 / 2.35 / 2.36 — the tool
is good to ±0.04).

**Old vs new** (`abq.mjs "port=5201|" … 8`): forest 2.281 → 2.322, lake 2.508 → 2.428, rockhill 1.745 → 1.779, canyon
2.336 → 2.369, omeadow 2.204 → 2.188, spawn 2.079 → 2.084 ms — no change (the lake's −0.08 the only one outside the
spread). `fps.mjs ultra` today: spawn 2.064, forest 2.278, lake 2.443, cliff 2.568, oasis 2.140, plain 1.552 — mean
2.174 ms (460 fps). Triangles: spawn 913 k → 700 k, omeadow (5 km from the cave) 971 k → 758 k.

### Where the frame goes

| | spawn | lake | forest |
|---|---|---|---|
| the frame | 1.955 ms (512 fps) | 2.398 (417) | 2.187 (457) |
| half the pixels (`scale=71`) | 1.428 | 1.561 | 1.594 |
| a quarter (`scale=50`) | **1.052** | **1.060** | **1.190** |
| a hundredth (`scale=10`: the work that isn't pixels) | 0.688 | 0.505 | — (omeadow 0.770) |
| the ground a flat colour (`tcut=flat`) | 1.427 | 1.497 | 1.475 |
| no MSAA (`aa=0`) | −0.161 | −0.134 | −0.086 |
| no look (`look=0`) | −0.225 | −0.287 | −0.209 |

- **1000 fps at 1080p is not in this picture**: at a QUARTER of the pixels the frame is still 1.05–1.19 ms, with the
  ground painted one flat colour 1.43–1.50. ~0.5–0.8 ms does not shrink with the pixels at all.
- **Nothing drawn: 0.32 ms** (`emptyframe.mjs forest`: every object of the scene hidden — the clear, the 4× resolve, the
  present, the page). `floor.mjs`'s 0.54 was the spawn with the car's HUD; what `parts()` leaves out (wonders, mist,
  clutter, wardens) is 0.06 ms together. A bare WebGPU page clearing a 1080p canvas: 0.24 ms (0.27 with MSAA 4×).
- **The page's own JavaScript: 0.42–0.5 ms a frame** (`cpuprof`; `getCurrentTexture`'s 0.87 is the wait for the GPU). At
  `scale=10` the main thread runs 1590 fps: no bar to 1000 here; on the CPU-bound Windows laptop it is the bar.
- `ablate.mjs`: terrain 0.60 (spawn) / 0.76 (forest) / 0.99 (lake); water 0.53 (lake); grass 0.26–0.32; trees 0.30
  (forest); the rest under 0.1 each.
- **THE GROUND'S SHADER, taken apart** (new `?tcut=` cuts, lake / forest): reading the cached surface 0.22 / 0.13 ms
  (`flat` → `surfonly`); EVERYTHING AFTER IT 0.60 / 0.70 — the rock relief 0.08 / 0.28, the two shade reads (`sun`: the
  box's 4 m bake and the forests' 2 m one, 4 MB, no mips — a far pixel lands on a texel of its own) 0.14 / 0.16, `shade()`
  0.14 / 0.16, the hill's normal for the shapes' light (`nonb`) 0.13 / 0, the wet bank + the paving 0.2 / 0.06; all six
  cut together 0.54 / 0.36. No one of them is waste: each is on the screen.
- **THE GRASS'S VERTICES** (`scale=10`, omeadow: 0.34 ms of the 0.77): **0.16 ms is only SUBMITTING its ~490 k
  vertices** (`gcut=early`: every one culled at once — the fetch of 40 bytes each and the call); the texture reads
  0.07, the light 0.04, the ground's height 0.02. The tufts are stored in rank order, so a tile could draw only the
  share its nearest point can keep: 72–74 % of the vertices (`grassneed`) — ~0.04 ms for 12 more draws. Not done.

### What went in — each the same picture

`pixcmp.mjs "port=5201|"` (new: two builds, the shaders' clock frozen — `?freeze=1` — every pixel compared): 16 views at
noon, 8 under a low sun, 6 on WebGL2 with `mobile=1` — **no pixel off by more than 2 of 255**, which is what the same
build shows against itself. (One blade-edge pixel on WebGL2, omeadow: there with every change switched off too — the
reordered shader's arithmetic.)

| | what | switch | measured |
|---|---|---|---|
| 1 | **The cave's inside only down its mouth's sight lines** (`CaveWorld.update`): "in front of the mouth" was a 68° wedge at ANY distance — the spawn, 2 km off and 420 m under its shelf, drew the hall's 211 k triangles every frame. `cavevis.mjs` (the inside switched on and off in one tab, 60 m … 4 km, noon and its lamps at night): it shows from 26° left … 20° right and 10° under … 13° over the level, the same cone at every distance, nothing past 3 km. Drawn in that cone + a margin (34° / 28°, 15° / 18°) to 3.5 km; under 150 m as it was | `?cavecone=0` | −213 k triangles, −7 draws in front of it; the frame ±0.03 on the M4 (a tiler bins every one of them: for the phones) |
| 2 | **A blade of no height stops at once** (`Grass.ts`): on rock, water, a track's bed, the forest's floor the blade's height is 0 — three triangles of no area — and it ran the whole shader for them. The field is read first; such a blade goes the way of a culled tuft | `?gcut=nozero` | forest −0.03, rockhill −0.02, lake / omeadow 0 (inside the spread) |
| 3 | **The relief's fine creases read only where they show** (`rockRelief.ts`): their term is × `fine`, exactly 0 over ~5 cm a pixel (past ~50 m) — the read ran to ~900 m: 9 of a far rock pixel's 18 fetches | `?relieffine=0` | cliff 2.599 vs 2.600: nothing |
| 4 | **The wet bank's ragged edge read only in its band** (`Terrain.ts`): at up ≤ 0.1 m — the whole bed under a lake — wet is 1 whatever the noise | — | in the lake's −0.08 |
| 5 | **The forests' shade not read where the hills' is whole** (`TerrainShadow.ts`: 0 × it is 0) | — | — |

Also new: `?tcut=nosurf,surfonly,nonorm,nonb,nobank,nopave`, `?gcut=…` (cost tests), `?freeze=1`, and the harness's
`pixcmp.mjs`, `tris.mjs` (triangles and draws a part), `emptyframe.mjs`, `cavevis.mjs`.

### Tried, taken out: the canvas `premultiplied`

An `opaque` WebGPU canvas has its alpha set by the browser in a pass of its own; on the bare page `premultiplied`
was 0.10 ms against 0.24. In the game (the alpha sealed at 1 by a last full-screen draw, so the picture is the same —
it was, to the pixel): the seal alone costs 0.11 ms, and without it the frame is BIMODAL — 2.06 or 2.45 ms rep by rep
in one tab (the opaque canvas: 2.45 steady), +0.2 in one run, −0.3 in another. Whatever the compositor does there is
not ours to hold. Not kept.

### What the day taught

- **naga keeps a ternary's arms apart (an if / else: one side's fetches run) but hoists a call out of `&&` / `||`**:
  `if (box && costly(xz))` runs `costly` on every pixel. Ours: `paveFrame` and `inHoleC`, arithmetic only. Write a
  nested `if` round anything that reads a texture.
- `abq.mjs` with 3–4 reps on a machine in use lies; 8 reps, and two tabs of each variant when the answer matters.
- The spawn (the car, the chase camera) is not a repeatable picture — the physics runs: fixed views for `pixcmp`.
- `abq.mjs`'s `caveFront` / `caveHall` / `caveAbove` point at where the cave was before the 12 km valley (it is at
  1324.6, −1661 now, on a shelf 240 m over the land before it): stale.
- **The phone profile (`mobile=1`, ULTRA) draws the PC's triangles** — 0.7–1.16 M a frame — and on WebGL2 the work that
  isn't pixels (`scale=10`) took 1.84 ms here against WebGPU's 0.69 (ANGLE on Metal: this Mac's, not a phone's — the
  A/B to run on one). No phone was on USB: nothing here is a phone's number.

### What 1000 fps would take — each changes the picture, none taken

A smaller render scale (`?scale=71`, half the pixels: 640–700 fps today; `?scale=50`: 840–950 — `?fsr=`'s sharpening
upscale, two full-screen passes, comes off that); ULTRA without
MSAA 4× (0.09–0.16 ms); the look's grade and haze (0.21–0.29); `?water=oth` (0.23 at the lake); the rock relief
(0.08–0.28); the shade textures mip-mapped (the far ground's shadow edges soften; some of `sun`'s 0.15); the ground
lit into its cache (the sun's light then lags the sun by a bake, and every live thing — relief, paving, wet banks,
rain, headlights — needs its own way round it). And a constant 100 on a Snapdragon 6: a 120 Hz screen, about half the
frame's cost again or ~0.45 Mpx, and a phone to measure it on.

## 2026-11-13 — the look measured for what it costs; NOT at 500 fps with it on (`docs/LOOK.md` rounds 5–7)

The user: *"make sure all mobile devices with Snapdragon 600+ get a constant 60+ fps in ULTRA and other devices 500+"*.
Measured on the M4, release builds (`vite build` + `preview`; the commit before from a worktree on :5201), 1080p
uncapped, `abq.mjs "look=0|port=5201|"`, interleaved, 4 reps — fps (ms):

| view | `look=0` | the look as committed (83914dc) | now (rounds 5–7, after the trims) |
|---|---|---|---|
| spawn | 597 (1.675) | 460 (2.173) | 476 (2.101) |
| forest | 546 (1.832) | 418 (2.393) | 431 (2.320) |
| lake | 478 (2.090) | 419 (2.387) | 412 (2.427) |
| omeadow | 623 (1.606) | 460 (2.172) | 465 (2.150) |
| town | 606 (1.649) | 410 (2.437) | 404 (2.476) |

- **THE LOOK COSTS 0.3–0.8 ms** — `LOOK.md`'s first table ("spawn −0.01 ms") was wrong (the laptop it was taken on was
  busy; today's first runs read 2–18 ms for one view for the same reason — nothing here is from those). With it on,
  no valley view is at the bar (≤ 2.00 ms); without it all but the lake are.
- Where it goes (`abq` ablations, ms): the Wardens' laid stone 0.42 at the town / 0.17 at omeadow (`wardens=0`); the
  grade 0.03–0.2 (`grade=0`: every fragment, the overdraw's too); the height haze ~0.1 (`hz=0`); the clutter 0.04–0.13;
  the rest spread. The trees and the grass are 0.3 ms each in the forest with or without the look.
- **The rock relief ran almost everywhere**: on any pixel whose rock share was over 1 % (up to 18 reads) — 0.14–0.32 ms
  with `look=0` too. Now from 6 %, eased in (`rockRelief.ts`): the lake's `look=0` frame 2.26 → 2.02–2.09 ms.
- Trimmed today: the grade's maths (ramps for its smoothsteps, multiply-adds for its mixes); the trees' rim and the
  ground mist skipped by day (a branch on a uniform); the tracks' and the masonry's relief near only (a pixel under
  3 … 10 cm); the clutter's loose stones gone (the user's ask); two thirds of the roads' walls the cheap dressed kind.
- `getCurrentTexture` is ~1.05 ms of `cpuprof`'s "JS" (WebGPU waiting for the GPU): the page's own JavaScript is
  ~0.45 ms a frame — the frame is the GPU's.
- **The phone profile** (`mobile=1`, ULTRA, 1080p): spawn 1.72 / forest 1.95 / town 1.83 ms with the look, 1.43 / 1.49 /
  1.31 without. By "The phone, by the numbers" (× 0.7 / 2.07 Mpx, × 10–15): ~6–10 ms on an Adreno 619 with the look —
  inside the 12 ms budget on paper, a third heavier than without. **Not measured on a phone**: `phone.mjs` still needs
  one on USB; nothing here guarantees a constant 60 there.
- What would close the PC gap, each a decision about the look (none taken): ULTRA without MSAA 4× (`aa=0`: spawn 519,
  forest 459, town 519 fps); the draw distances brought in under the haze (the far land is 90 % gone by 1 km); the
  masonry's ivy and grime by distance; a lighter grade.

Later the same day — the two cuts the user chose ("shorter draw distance hidden behind the fog and simpler stonework
on far ruins"), `abq.mjs "look=0|lreach=1|"`, 4 reps (the machine warmer than the table above: read the differences):

| view | `look=0` | reach as the tier's (`lreach=1`) | now |
|---|---|---|---|
| spawn | 567 (1.763) | 473 (2.116) | 475 (2.106) |
| forest | 506 (1.977) | 406 (2.461) | 414 (2.416) |
| lake | 442 (2.264) | 378 (2.646) | 375 (2.665) |
| omeadow | 566 (1.766) | 415 (2.410) | 438 (2.281) |
| town | 614 (1.630) | 412 (2.427) | 424 (2.356) |

- `Atmosphere.LOOK_REACH` 0.75 (the valley with the look: the trees' far images, the rocks, the crags, the props, the
  Wardens' pieces): −0.01 … −0.13 ms — the far distance is cheap, as measured on 2026-11-06.
- The masonry's FAR path (`Bridges.ts masonry`, a pixel over ~7 … 11 cm of wall: tone, moss and ivy only — two reads
  for five): the town's look cost 0.83 → 0.73 ms; its street view is mostly NEAR wall, which this does not touch.
- Still under the bar with the look on. What is left of the gap is per-pixel work near the camera: MSAA 4× (`aa=0`
  measured −0.12 … −0.40 ms), the near stonework, the grade, the haze.

### The water, Over the Hill's way (`?water=oth` — a switch, not the default yet)

The user: *"check water, check how can we make it like Over the Hill with a cheaper way"*. Their frames (`frontend/refer/`,
the oasis lagoon): a FLAT pastel sheet — its colour by depth alone, pale and clear at the edge to a soft blue; a broad
soft sheen of the sky; one thin white line along the shore; no ripples, no sun glints, no foam streaks. Ours: ripples
(two noise reads), the sky's function along a reflection vector, a glint, a lapping foam line (a read), the terrain's
shadow (a read), the depth from the height grid (four fetches, the other grid's four too if the translator evaluates
both arms). `OTH_WATER` (`Water.ts`): the sheet above — and the still water's DEPTH from the owner mask's G (baked, to
2 m, on the 4 m grid — the mask is read anyway). Still water: one read. A fast stream: the height grid and one streak read.

`abq.mjs "|water=oth|hide=water" lake 5` (M4, ULTRA, 1080p, release): **2.314 → 2.083 ms (432 → 480 fps)**; without any
water 1.862 — the water's own cost 0.45 → 0.22 ms. Phone profile (`mobile=1`, before the mask's depth): 1.651 → 1.468.
The tarn and the canyon (the outland's lakes are `Wonders.ts`, not this shader): no change.

## 2026-11-12, late — the built country, more woods, the lowlands re-sculpted, the stone forests (`docs/NEXT.md` §14)

`abq.mjs "|sculpt=0&pillars=0|woods=0" oroad,town,spawn` (the Mac, 1080p uncapped, interleaved, 4–5 reps), ms:

| view | ULTRA base | sculpt + pillars off | woods off | LOW base | sculpt + pillars off | woods off |
|---|---|---|---|---|---|---|
| oroad | 1.498 (668 fps) | 1.575 | 1.382 (−0.116) | 0.922 | 0.883 | 0.822 (−0.099) |
| town (a ruined town from its street) | 1.479 (676) | 1.407 | 1.431 | 0.854 | 0.793 | 0.817 |
| spawn | 1.623 (616) | 1.653 | 1.606 | 1.132 | 1.086 | 1.053 |

The WOODS are what costs: ~0.1 ms at an outland road view on both tiers (163 k → 250 k+ trees). The mesas and the
pillars are inside the spread; the ruins (69 k pieces; `wardens=0&courts=0` at the town: 1.602 vs 1.476 — noise, the
empty ground costing as much as the walls) too: a cell of small pieces is skipped past the reach of its biggest.
(The first ULTRA oroad run of this set read 7.8 ms with reps from −1 to 10: the game was being played on the Mac's GPU
at the time — discarded, re-run alone.) NOT on a phone: the woods' +0.1 ms here will be several times that there.

## 2026-11-12, night — the hidden vales, the crags by the roads, the oak, the banks (`docs/NEXT.md` §13)

`abq.mjs "|cragsroad=0|vales=0&banks=0"` (the Mac, 1080p uncapped, interleaved, 4 reps), ms: ULTRA canyon 2.084 / 2.102 /
2.031, oroad 1.489 / 1.448 / 1.450, wtree 0.852 / 0.874 / 0.876; LOW canyon 1.150 / 1.178 / 1.146, oroad 0.720 / 0.705 /
0.713, spawn 1.065 / 1.093 / 1.095 — all inside the reps' spread. 11 k more crags (27.4 k → 38.6 k) are in cells that were
already walked and mostly out of any one view; the vales and the banks are heights; the oak one more vertex attribute.
The canyon overlook is 480 fps at ULTRA here with or without any of it (the fall and the long lake: it was before).
Spawn, taken apart (`abq "|crags=0|cragsroad=0|hide=rocks|hide=grass|hide=trees" spawn 5`): 1.647 base, crags 1.624,
no rocks 1.522 (−0.125), no trees 1.550 (−0.10), no grass 1.611 (−0.04): 607 fps on this Mac — nothing of the outland in it.

## 2026-11-12, later — the outland, round 2: secrets, lake sites, regions, crag caps, meadows, the mires (`docs/NEXT.md` §11–§12)

The Mac (M-series, Chrome / Metal), 1080p uncapped, interleaved, 4 reps, `abq.mjs`; ms a frame (fps):

| view | ULTRA base | ULTRA without | LOW base | LOW without |
|---|---|---|---|---|
| oroad | 1.333 (750) | `wardens=0&courts=0` 1.339 · `cragcaps=0&meadows=0&wregions=0` 1.311 | 0.719 | 0.693 · 0.692 |
| giant (2200, 250) | 1.149 (870) | 1.156 · 1.113 | 0.704 | 0.705 · 0.694 |
| ring | 1.508 (663) | 1.536 · 1.506 | 0.861 | 0.875 · 0.866 |
| spawn | 1.581 (632) | 1.593 · 1.604 | 1.006 | 0.980 · 0.986 |
| court (a sunken court from its rim) | 1.304 (767) | `wardens=0&courts=0` 1.382 | 0.864 | 0.822 |
| hand (the Hand in Mirror Pool) | 1.578 (634) | `wardens=0&courts=0` 1.678 | 1.012 | 1.063 |
| **mire** (a mud place on a road, 34 m off) | **1.499 (667)** | **`mires=0` 1.433 (+0.066)** | **0.988** | **0.870 (+0.118)** |

Everything but the mire is inside the spread between reps (±0.05 ms): the secrets are a few hundred instances more in
the Wardens' 21 draws, the regions' tint and the crags' caps a handful of ALU and two noise reads on pixels that were
drawn anyway, the floors a look-up in the grass field's BAKE only, the five meadows five distances a pixel.
THE MIRES: where one fills the view, the mud's paint (three noise reads more than the old flat brown) and its pools
(the puddles' pass, on at any weather there) cost ~0.07 ms ULTRA / ~0.12 ms LOW; away from them, twelve squared
distances a pixel of the outland — not measurable (court / hand with `mires=0`: ±0.04–0.1, both signs).
(These absolute numbers are this Mac's — spawn 632 fps here, where the Windows laptop reads 2.0–2.26 ms: compare A/B only.)
NOT measured: a phone. Load: not timed (the Wardens' plan grew: courts, vaults, lake sites; `World.timings`).

## 2026-11-12 — the outland dressed: crags, parkland, the Wardens' ruins (`docs/NEXT.md` §10)

`abq.mjs "|wardens=0&park=0&crags=0"` (the laptop, 1080p uncapped, interleaved, 4–5 reps): ULTRA ring 1.164 vs 1.265, giant 1.985 vs 1.831,
oroad 1.387 vs 1.207, spawn 2.124 vs 1.951 (re-run per feature: spawn +0.011 / −0.018 / +0.049 — noise; spawn was 2.0–2.26 before). LOW ring 1.485 vs
1.344, giant 1.754 vs 1.700, oroad 1.455 vs 1.260, spawn 1.917 vs 1.915. Per feature at oroad (ULTRA): wardens 0.07 (after the compass fix),
crags 0.06, park ~0. The Wardens draw 3–8 k triangles in a view (≤ 16 draws, empty kinds hidden). Load: +0.16 s plan, +0.17 s trees.

## 2026-11-11, late — the outland lakes cut at their rims (`docs/NEXT.md` §8)

`abq.mjs "|lakecut=0" tarn,omeadow` (the laptop, 1080p uncapped, interleaved): ULTRA tarn 2.090 vs 2.165 ms (less water drawn), omeadow 1.573 vs
1.575; LOW tarn 1.612 vs 1.526, re-run in the other order 1.598 vs 1.625 — noise. The cost: a dot product per lake in the
ground's and the grass's shaders (outland only), and the flood as the map loads (~80 k height reads over the eight lakes, not timed).

## 2026-11-11, night — the box's rim blended, the walls anti-aliased (`docs/NEXT.md` §8)

`TIER=… abq.mjs "|rim=0" spawn,boxedge 4` (the Windows laptop, RTX 4050, 1080p uncapped, interleaved; base = with the
rim's hand-over):

| view | ULTRA base | ULTRA `rim=0` | LOW base | LOW `rim=0` |
|---|---|---|---|---|
| spawn | 2.259 ms | 2.324 (base −0.065) | 2.171 | 2.122 (base +0.049) |
| boxedge (672, −2015, on a road 33 m in) | 1.771 | 1.848 (base −0.077) | 1.786 | 1.724 (base +0.061) |

All within the spread between reps (±0.1 ms; one LOW rep 2.37): the rim is a `max`, two `abs` and a `smoothstep` a pixel
inside the box, its two extra reads (the far normal) only in the last 100 m. The walls (`walls.mjs`) change heights
only — the same mesh, the same draws. The outland chart at 1536² (PCs): the chart painted in ~0.85 s of 2.5 ms slices
(was ~0.5 s) — ready ~6 s after the load instead of ~3.5 s; phones keep 768².

## 2026-11-11 — the wilds: outland roads, the early snow, the World Tree (`docs/NEXT.md` §7)

`abq.mjs "|roads=0&snow=0&wonders=0" spawn,lake,oroad,wtree,osnow 4` (M4, 1080p uncapped, interleaved; base = with them):

| view | ULTRA base | ULTRA without | LOW base | LOW without |
|---|---|---|---|---|
| spawn | 1.50 ms | 1.553 (+0.05: noise) | 0.968 | 0.932 (−0.04) |
| lake | 1.885 | 1.851 (−0.03) | — | — |
| oroad (on an outland road) | 1.242 | 1.184 (−0.06) | 0.698 | 0.577 (−0.12) |
| wtree (190 m from the World Tree) | 0.856 | 0.779 (−0.08) | 0.629 | 0.562 (−0.07) |
| osnow (the Frostfang view, in the snow) | 0.916 | 0.922 (0) | 0.638 | 0.616 (−0.02) |

One more texture read in the ground's paint (the road field, mip-mapped R8 3072²: 12.6 MB), the snow's arithmetic, two
meshes (~8.5 k triangles). Not measured on a phone.

Later the same day (lakes, 14 rally stages' gates / posts / boards, the outland's bushes and boulders, a road to
Whitecrown's pass) — `abq.mjs "|roads=0&snow=0&wonders=0&obush=0&orocks=0|obush=0|orocks=0" spawn,oroad,wtree,osnow 3`:

| view | ULTRA with all | without any | without bushes | without boulders | LOW with all | LOW without any |
|---|---|---|---|---|---|---|
| spawn | 1.482 ms | 1.475 | 1.452 | 1.480 | 0.966 | 0.950 |
| oroad | 1.171 | 1.114 | 1.137 | 1.146 | 0.588 | 0.572 |
| wtree | 0.945 | 0.792 | 0.861 | 0.916 | 0.623 | 0.556 |
| osnow | 1.144 | 1.065 | 1.182 | 1.124 | 0.725 | 0.704 |

Evening (Skyfall Canyon, the World Tree at 320 m with its falling leaves and night glow, the boulder field, the bog,
the ford, three flower meadows, crest boards, the stage clock — `docs/NEXT.md` §7) —
`abq.mjs "|roads=0&snow=0&wonders=0&obush=0&orocks=0&zones=0|zones=0|leaves=0" spawn,wtree,canyon,orocks,obog,omeadow,oroad 4`,
then the same with `TIER=low` and `mobile=1` in every variant (M4, 1080p uncapped, interleaved):

| view | ULTRA with all | without any | LOW (phone profile) with all | without any |
|---|---|---|---|---|
| spawn | 1.509 ms (663 fps) | 1.470 | 1.024 | 1.007 |
| wtree (190 m from the tree, under its leaves) | 1.058 (945) | 0.820 | 0.697 | 0.596 |
| canyon (the overlook's deck, facing the fall) | 1.798–1.903 (525–556) | 1.779 | 1.097–1.120 | 1.063 |
| orocks (in the boulder field) | 1.337 (748) | 1.072 | 0.740 | 0.553 |
| obog (in the bog) | 1.399 (715) | 1.255 | 0.878 | 0.658 |
| omeadow (a flower meadow) | 1.333 (750) | 1.289 | 0.811 | 0.759 |
| oroad | 1.248 (801) | 1.212 | — | — |

- The falling leaves: ULTRA 900 quads −0.035 ms without, LOW 260 quads 0 (noise). 520 on MEDIUM.
- The boulder field and the bog cost what BARE ground costs anywhere (the valley's own rock and marsh): the ground's
  whole fragment shader on every pixel, where a meadow's ground is behind its grass. The stones themselves: 0
  (`orocks=0` at the field: +0.01).
- The canyon is the outland's dearest view and none of it is the new content (−0.02 without): it is a frame of bare
  rock. ULTRA: the rock relief 0.30 ms of it (`tcut=relief` 1.585 ms, 631 fps); water and the fall within noise. LOW
  has no relief.
- **`?tcut=pud` did not compile until today** (`pudOn` was declared in the arm it cut): the ground went undrawn and the
  variant read 0.2–1.2 ms "cheaper" — for an hour that looked like a puddle cost in every view. `abq.mjs` prints
  "Failed to transpile" for exactly this; a grep had hidden it. Fixed; the puddles' real cost at the canyon: −0.06.
- Every new view is over 500 fps at ULTRA on the M4 (the canyon the lowest, 525–556) and under the spawn view's frame on
  LOW except the canyon (+8 %). **Not measured on a phone** — by "The phone, by the numbers" (≈ 1.0 ms of M4 time at the
  phone's resolution) the LOW frames fit, the canyon with the least room; `phone.mjs` on a real Snapdragon 6 is still
  the only proof.

## 2026-11-10 — THE YARDSTICK WAS WRONG since 2026-11-07: every "GPU-drained" number read ~+2–3 ms too high

The user: *"make sure … in pc 500+ ultra const"*. `fps.mjs ultra` read 3.48 ms (287 fps) on the M4 against 1.885 on
2026-11-06 — a regression? Bisected with a worktree: the 11-06 evening build 2.14 ms, the 11-07 morning one 3.59. The
one change between them that mattered: PlayCanvas's RELEASE build (`vite.config.ts`). Today's game on the DEBUG build
(`PCDEBUG=1`): 2.13 ms. But the two builds send the GPU **the same frame** — hooked WebGPU (`passes.mjs`, `pipes.mjs`):
one pass, 74 draws, 1.83 M vertices, the same 119 pipelines and shaders, the same attachments and load / store ops.

**The cause: `queue.onSubmittedWorkDone()` (our `gpuDone`) answers ~0.59 s late on the release build while the game
runs — a CONSTANT, whatever the frame costs** (the debug build's error scopes flush the queue at every call; nothing
does in release). "200 frames, then drained" charged those 590 ms to 200 frames: **+2.9 ms a frame** (300 frames:
+2.0; `tour.mjs sweep`'s 80: +7). `gputime.mjs`: 2 855 frames in 5 s then the same 588 ms to drain = 1.96 ms; the
GPU's own clock (timestamp queries, debug build) 1.68 ms for the pass.

**The fix — `scripts/harness/pace.mjs`:** two drained windows of different lengths (150 and 750 frames) and the SLOPE
between them; the constant cancels. `fps.mjs`, `abq.mjs`, `ablate.mjs`, `floor.mjs`, `tour.mjs sweep` use it. NOT yet:
`abgpu`, `farcost`, `gpubase`, `movecost`, `perfmarks`, `phone`, `pix`, `placecost` (rAF only) — their absolute numbers
are still inflated on WebGPU. **A/B DIFFERENCES in the log below stay right** (the constant is on both sides); the
ABSOLUTE ms since 2026-11-07 (the "4.7 ms spawn" of every `abq` row) are not — read them as ~1.8.

**Where the M4 really stands (ULTRA, 1920 × 1080, uncapped, WebGPU, headless, the release build, all 19 painted cars in):**

| `fps.mjs ultra` | ms | fps |
|---|---|---|
| spawn (car) | 1.751 | 571 |
| forest | 1.640 | 610 |
| lake | 1.826 | 548 |
| cliff | 1.593 | 628 |
| oasis | 1.994 | 501 |
| plain | 1.448 | 691 |
| **mean** | **1.709** | **585** |

`floor.mjs` (new): the EMPTY frame (every part hidden) 0.40 ms at 1080p, 0.19 at 960 × 540 — the clear, the 4× resolve,
the present; the world 1.45 ms. `ablate.mjs ultra spawn`: terrain 0.45, rocks 0.36, trees 0.23, grass 0.19, bushes 0.12,
sky 0.08, landmarks (the places) 0.06.

**The places** (`ONLY=places tour.mjs sweep`: each of the 38 from 26 m): median 1.538 ms (650 fps), mean 1.615; 35 of
38 at ≥ 500 fps. Under: Falls Camp 2.182 (458), Fisher's Landing 2.095 (477), Birch Hollow Cabin 2.065 (484).

## 2026-11-07 — Chromebooks and integrated GPUs: ULTRA drawn the phones' way, the resolution adaptive everywhere

The user: *"we need it be played on anything"*; *"do all optimization works, so that even a chrome book will get 500
fps in ultra"*. **500 fps on a Chromebook is not reachable**: its screen is 60 Hz (Chrome stops at the screen's rate),
and an Intel UHD / Mali has ~1/10–1/20 of the RTX 4050's GPU (which draws a view in ~1 ms). The goal set instead: a
**steady 60 at ULTRA** — the same world, ranges and look, fewer pixels (as the phones, "The phone, by the numbers").

Before this, a Chromebook was drawn as a PC: not "mobile", so ULTRA with MSAA 4×, the 2× pixel cap, the 1024 ground
cache, the rock relief, WebGPU, and NO adaptive resolution (phones only).

| change | where |
|---|---|
| **A weak GPU recognised** by its name (WebGL's unmasked renderer, a throwaway context at boot): Intel HD / UHD / Iris Plus (not Iris Xe, Arc), Mali / Immortalis / PowerVR / Adreno (not Snapdragon X), software. 19 real strings tested (`npm run test:gpu`) | `DeviceProfile.ts` `isWeakGpu` / `weakRenderer`; `tests/gpuclass.test.ts` |
| On a weak GPU, ULTRA the phones' way: **MSAA 2×** (not 4×; on WebGL2 PlayCanvas's own multisampled back buffer takes `device.samples`, `core.ts`), ground cache 512 (34 MB, not ~4×: shared memory), the rock relief off, ≤ 1 pixel per CSS pixel, WebGL2 (the phones' path; these drivers' WebGPU the least tried). `?gpu=weak` / `?gpu=full` force it; `?aa=0` no MSAA, `?msaa=4` 4× | `quality.ts` `pickTier`, `main.ts`, `gfx/core.ts` |
| **Adaptive resolution on EVERY device** (was phones only): judged on each second's AVERAGE frame (a GC stall or a hitch barely moves it), two slow seconds (> 19 ms) running to drop 15 %, down to half; back up 8 % when fast (< 12.5 ms) — and on a 60 Hz screen (which never shows < 12.5 ms) a TRY up after 8 s held at ≥ 57 fps, the wait doubled (to 2 min) when a try turns slow. A frame > 250 ms (tab hidden, a load) restarts the second. A PC at 500 fps never moves. The Resolution setting at a fixed % / `?dpr=fixed` / `?adaptive=0` turn it off | `main.ts` |
| `gpuclass.mjs`: what the game makes of a machine's GPU (name, weak, backend, canvas, the resolution share) | `scripts/harness/` |

**Cost, measured on the M4 (abq.mjs, ULTRA 1920 × 1080 uncapped, 3 reps interleaved) — `gpu=weak` forces the profile
here, so this is the profile's saving on the M4, not a Chromebook's frame:**

| view | ULTRA (PC way) | ULTRA, weak-GPU way | + 70 % resolution |
|---|---|---|---|
| spawn | 4.740 ms | 1.914 (−60 %) | 1.661 |
| forest | 4.543 | 1.717 (−62 %) | 1.449 |
| lake | 4.824 | 1.854 (−62 %) | 1.387 |
| cliff | 4.349 | 1.664 (−62 %) | 1.491 |
| rockhill | 3.750 | 1.681 (−55 %) | 1.689 |

(That table was the weak way with NO MSAA, before the user's *"can't we at least MSAA 2× on small"*. MSAA on it,
abq.mjs, WebGL2, 3 reps — forest / lake / cliff: off 1.736 / 1.890 / 1.676 ms, **2× +0.70 / +0.66 / +0.65**, 4× +1.01 /
+1.11 / +1.03: 2× is ~⅔ of 4×'s cost on the M4; on an Intel UHD (no tile memory) the saving should be larger, on a
Mali / PowerVR (MSAA resolved in tile memory) both are cheap. The spawn's row was thrown by a stall, not used. The look,
`viewshot.mjs`: 2× smooths the trunks, ridges and the car as 4× does; off they stair-step.)

**CAUTION, these absolute numbers:** a tab in the user's own Chrome was running at 70–115 % CPU for 1.5 h during the
run (likely the game: the GPU shared), and `fps.mjs ultra` read 3.562 ms mean against 1.885 on 2026-11-06 — re-measure
on a quiet machine before believing either column; the A/B's ratio is the interleaved, fair part. The look: the same
(`viewshot.mjs`: grass edges a touch harder without MSAA, the rock without its relief, as on phones).

**Not done yet (the order to do them):** (1) measure on a real Chromebook (`gpuclass.mjs`'s numbers there, `?stats=1`,
`chrome://inspect`), and the WebGPU vs WebGL2 A/B on it; (2) render scale + a sharpening upscale (FSR1-style EASU /
RCAS, or PlayCanvas's `CameraFrame` `renderTargetScale`) so a dropped resolution keeps its edges — the main camera
into a target and a blit; the water's depth reads to check; (3) f16 / mediump in the terrain, grass and tree colour
maths (Mali / PowerVR run it at 2×; Intel's GL drivers mostly ignore it; never world positions — 16 km); (4) the
major-GC stall (PlayCanvas's per-frame allocations) — on a Chromebook's CPU it's longer; (5) physics in a worker,
multi-draw for trees / rocks (Phase 5).

## 2026-11-07 — the Windows PC (Ryzen 7 7435HS + RTX 4050 Laptop): the CPU's frame, and the hitches

The user: *"travel around all places in valley and check places with fps drop and fix it … loop it until we get
500+"*; *"this PC must get 500+ fps, Mac mini … 700+"*; *"even a Chromebook … and a small phone 100+ … all ULTRA"*;
*"don't compromise current visual quality"*.

**What the frame was here.** WebGPU timestamps: the GPU drew a view in **0.8–1.0 ms**; the frame took 1.9–3.4 ms. The
rest was the CPU — the game's JavaScript, PlayCanvas, Chrome's WebGPU calls — so this PC (unlike the M4) was CPU-bound
(the GPU ~60 % busy). Every fix below is CPU-side and changes no pixel (`pixdiff.mjs`: old vs new at the noise floor).

| | what | gain (`abq.mjs`, interleaved) |
|---|---|---|
| 1 | PlayCanvas's RELEASE build in dev (the `development` export is the debug build: error scopes round every GPU call, validation) — `vite.config.ts`; `PCDEBUG=1` for the debug one | spawn −0.83 ms, forest −0.84, lake −0.47, cliff −0.49 |
| 2 | the gfx layer's frame (`material.ts` uniforms bound once, `scene.ts` no key strings / attribute lists / sets a frame, hidden meshes not re-prepared) | spawn −0.74, forest −0.70, lake −0.66, cliff −0.55 |
| 3 | the driving HUD written only when it changes (the same text set again re-lays out the page every frame) | spawn −0.73 |
| 4 | garbage and small things: the character's math at offsets, the instance getter, the terrain's sort, the frustum tests, PlayCanvas's parameter walk (`OthMaterial`), the car shadow's stream written in place, the hills' answer kept per horizon | garbage 158 → 89 KB a frame; spawn under the profiler 496 → 562 fps |

Then the HITCHES, found by driving the camera down every track at 25 m/s (`tour.mjs drive`: each frame, each system):

| hitch | cause | fix |
|---|---|---|
| 20–96 ms, every tree update | the far impostors' instancing buffer (50 391 slots, ~1000 drawn) copied and sent whole (1.6 MB) at each change; the terrain's 2048 nodes every frame | buffers sized to what's drawn (grown by half), copied from where they were last copied to (`scene.ts`) |
| 1.3–5.5 ms every 4 m driven | the horizon (occlusion) rebuilt in one frame: 33 k height samples | built an eighth a frame from 2.5 m, swapped in whole; the 4 m limit kept (`Horizon.ts`) |
| 2–4 ms every ~200 frames | a garbage collection: ~150 KB of garbage a frame (the character's animation, the scene walk, the terrain sort, the horizon query …) | the hot paths allocation-free where it was easy |
| ~5 ms every ~12 s of play (the day running) | the terrain shadow's bake: 6.3 MB of textures copied twice on the main thread before the upload | the worker's arrays become the textures' data, handed to PlayCanvas as its level (`TerrainShadow.ts`, `texture.ts`): 5.2 → 3.0 ms |
| 20–60 ms for 1–2 s, every 30–50 s, uncapped | a MAJOR garbage collection (the frame it starts on, the heap drops 70–120 MB; the GPU's own time unchanged): Chrome's, after ~30 s of promoted garbage — PlayCanvas's per-frame frame graph and WebGPU objects, ~2.4 KB a frame. NOT physics (the same with it off), not the JS heap's size (its object graph is small: 730 k nodes), not the uniform staging (`queue.writeBuffer` instead: tried, no change, reverted) | **mostly a DEV-server thing**: the production build (`npm run build` + `npm run preview`) has 10–20 ms frames for ~0.5 s instead; capped to the screen (144 Hz) none in 90 s driving. Open — the next lever is PlayCanvas's per-frame allocations |

**Where it stands (dev server, ULTRA 1920 × 1080 uncapped, WebGPU, the Windows laptop):**

| view | before this round (the release build already in) | now |
|---|---|---|
| spawn, DRIVING (the car, the HUD) | 373 fps | **687** |
| forest | 509 | **782** |
| lake | 543 | **801** |
| cliff | 560 | **790** |
| rockhill | 521 | **913** |

(30 s of frames counted at each, one after the other — `abq.mjs`'s drained samples were thrown about by the
collection stall above, so the steady pace is the honest yardstick here. Before the release build the spawn was ~240.)

**The whole valley** (`tour.mjs drive`, every track at 25 m/s: 63 tracks, 30.6 km, 957 859 frames): mean **1.26 ms
(794 fps)**, 0.22 % of frames a hitch (> 2.5× the median), the worst left the collection stall. `tour.mjs sweep`
(every 150 m of track both ways + every place, 529 spots): median 1.654 ms (605 fps) mid-round. **In a visible Chrome**
(`playchrome.mjs`: the car driven with the keys, the overlay on): 614 fps over 60 s, the overlay 686 fps — frame 1.7,
CPU 1.2, GPU 1.1 ms.

## Now (2026-11-06, end of day) — `fps.mjs ultra`: mean 2.827 → **1.885 ms (354 → 531 fps)**

| view | this morning | now | |
|---|---|---|---|
| spawn (car) | 2.956 ms (338 fps) | **1.928 (519)** | ✓ |
| forest | 2.955 (338) | **1.800 (556)** | ✓ |
| lake | 3.479 (287) | 2.039 (491) | water 0.55 ms |
| cliff | 2.958 (338) | **1.896 (527)** | ✓ |
| oasis | 2.563 (390) | 2.037 (491) | water 0.2, grass 0.27 |
| plain | 2.051 (488) | **1.607 (622)** | ✓ |

(Interleaved A/B, `abq.mjs`, 4 reps, old vs new in one run: spawn −1.26 ms, forest −1.24, lake −1.58, cliff −0.78,
oasis −0.50, plain −0.60. LOW: −27 to −37 % (spawn 554 → 856 fps). WebGL2 ULTRA: −19 to −22 %. Moving at 30 m/s:
+0.02 ms. Old vs new pixel diff: 0–2.6 % of pixels > 8/255 — mostly the wind-blown grass and trees between the two
captures; checked by eye on all six views.)

What did it (each with an A/B switch):
1. **THE GROUND CACHE** (`GroundCache.ts`, `?gcache=0`): the ground's paint baked into a camera clipmap + a whole-world
   far level, the rock relief and the ripples as a normal map; the terrain reads 4–8 texels instead of painting.
2. **The leaves' depth pre-pass** (`Trees.ts`, `?treepre=0`): the near trees 0.85 → ~0.35 ms at the spawn.
3. **The rock shortcut** (`paint.ts`): where the ground is all rock, the field under it isn't painted (exact).
4. **Water** (`Water.ts`): the ripple reads skipped past 160 m (they're flat there), the foam read only on its band.
5. **Phones' tier** (`quality.ts`): the dead override fixed — phones on ULTRA draw without MSAA (it was on), cache 512.

Still to do, in order: the lake's still water (0.55 ms, spread over its whole shader — see the water section); the
oasis (its water and grass); then Phase 0 on a real phone (`phone.mjs`, written, needs a phone on USB).

## The two targets

| | where | the bar | the yardstick |
|---|---|---|---|
| **PC** | this M4 Mac, ULTRA, 1920 × 1080, uncapped, WebGPU | **≤ 2.00 ms (≥ 500 fps) on EVERY view**, not just on average | `scripts/harness/fps.mjs ultra` (GPU-drained) |
| **Phone** | a ~₹15k Snapdragon 6-series (Adreno 619 / 710) **and** a Dimensity (Mali-G57/G615 — half the ₹15k phones are MediaTek), ULTRA, Chrome | **≥ 99 % of frames ≤ 16.7 ms and p99 ≤ 20 ms, over a 10-minute drive** (the phone heated up, not fresh) | `phone.mjs` (written; needs a phone) |

## Where it started (measured 2026-11-06, commit 3a28864)

`fps.mjs ultra`: **mean 2.83 ms (354 fps)**: spawn 2.96, forest 2.96, **lake 3.48 (287)**, cliff 2.96, oasis 2.56,
plain 2.05. JS 0.5–0.7 ms a frame; 52–92 draws; 250–730 k triangles. To pass, the worst view has to lose ~1.5 ms (−43 %).

What the frame is made of (`pix.mjs`, `gpubase.mjs`, `farcost.mjs`, `ablate.mjs`):

1. **It's the pixels.** Render scale 75 % (56 % of the pixels): spawn 3.04 → 2.18 ms, lake 3.73 → 2.18. At 50 %: ~1.0 ms
   (~1000 fps). The vertex work, the triangles and the draws barely matter on the PC.
2. **The terrain is most of it**: hiding it saves 1.5 ms at the spawn, 2.2 ms at the lake (ablation; noisy at ±0.3 ms, but
   nothing else comes close). Its fragment shader (paint noise + mask + groundPaint, the rock relief, haze, specular)
   runs on every ground pixel.
3. **The far distance is cheap.** Far plane 9 km → 800 m saves 0.0 ms at the spawn and oasis, 0.25–0.44 ms in the forest,
   0.37 ms at the lake. So *hiding* far things buys little; *shading the far ground and far woods cheaply* is the form
   of it that pays (Phase 3).
4. **"Nothing drawn" still takes 0.71 ms on WebGPU** (WebGL2 1.2–1.7) — but that's mostly the CPU's frame (the game's
   JS is 0.5–0.9 ms a frame) and the browser's: with the GPU idle the CPU sets the pace. With a world to draw the two
   run side by side, so it isn't a GPU cost to cut (corrected later the same day).
5. **MSAA 4×**: +0.3–0.45 ms on WebGPU, **+1.2–1.4 ms on WebGL2** (the phones' backend).
6. **WebGL2 without MSAA beats WebGPU without MSAA** here (spawn 2.49 vs 2.72, lake 2.40 vs 3.29): Dawn's Metal vertex
   pulling (MIGRATION.md). Windows (D3D12) doesn't pay that — so A/B both backends on each platform; don't assume.
7. **BUG: phones get MSAA 4× and 2× density on ULTRA.** `quality.ts`'s phone override is `if (mobile && out.bloom)`, and
   bloom is 0 since the post pass went (2026-10-27) — so the override never runs. Only the phones' adaptive DPR
   (`main.ts`) saves them.
8. **`gpuprof.mjs` is broken**: with `bench=offscreen` it reports "nothing drawn" ≈ the whole frame and per-part costs
   ~0. Use **`abq.mjs`** (each variant in its own tab, only the front one renders, interleaved; `hide=trees.2` hides one
   draw; prints console errors — a variant whose shader failed to compile is no measurement).
9. **The terrain's shader WAS the frame** (`?tcut=flat`, a plain colour: spawn 3.45 → 2.00 ms, lake 4.33 → 1.44, cliff
   → 0.63) — and no one part of it: the paint noise 0.4–0.5, the relief 0.2–0.3, the rest groundPaint's mixing and its
   ~20 reads. Hence a cache, not a trim.
10. **Water**: drawn as a flat colour it costs nothing (blending is free); its 0.55 ms at the lake is its shader —
   depth + ownership reads 0.15, sun shade + shore 0.1, the look (sky reflection, Fresnel, glint, foam) 0.3. No one
   part dominates; the discard isn't it.

## The phone, by the numbers

Adreno 619 (Snapdragon 695): ~486 GFLOPS FP32 (~973 FP16), ~17–22 GB/s; Adreno 710 ≈ 1.4× the 619 in games
(Notebookcheck). The M4's 10-core GPU: ~4.3 TFLOPS, 120 GB/s. **~9× the compute, ~6× the bandwidth** — and in a
browser, hot, on a tiler, assume **10–15×** until Phase 0 measures it.

The budget: 16.7 ms, minus ~30 % for heat and the CPU's share → **~12 ms of GPU**, i.e. **~1.0 ms of M4 time** at
the phone's resolution. A phone held landscape at 2× density is 1830 × 824 = 1.5 Mpx (73 % of 1080p). Even the
500-fps frame (2.0 ms at 1080p) is ~1.46 ms at 1.5 Mpx → **15–22 ms on an Adreno 619**. So:

> **ULTRA on a phone = the same world, the same draw distances and the same look, rendered at ~0.7 Mpx inside the
> frame (≈ 1.35× density, or 65–70 % of 2×) and upscaled + sharpened.** Native 2× resolution at a constant 60 on a
> Snapdragon 6 isn't reachable with this look, and the plan doesn't promise it. The adaptive resolution
> (`main.ts`) stays as the safety net under heat.

## The tools (what each is for)

| tool | for | |
|---|---|---|
| `fps.mjs`, `ablate.mjs`, `pix.mjs`, `farcost.mjs`, `gpubase.mjs` | the PC scoreboard and the cost of each part | here; one window, nothing else running, plugged in, interleaved A/B |
| **`abq.mjs`** | THE A/B tool: `"|gcache=0|hide=water|tcut=flat"` — each variant in its own tab, interleaved | here |
| `movecost.mjs` | what moving costs (the cache's re-bakes): mean / p99 / max still vs flying at N m/s | here |
| **`phone.mjs`** | the phone scoreboard: `fps.mjs`'s views on a real phone over USB (`adb forward tcp:9222 localabstract:chrome_devtools_remote` → `puppeteer.connect`): p50/p95/p99, % frames > 16.7 ms, a 10-min heat run | adb is installed (`~/Library/Android/sdk`) |
| **Android GPU Inspector** (Google) | Adreno / Mali GPU counters: fragment vs vertex vs binning, bandwidth, overdraw | free; works on Chrome |
| **Perfetto** | CPU clocks, heat throttling, Chrome's trace on one timeline | built into Android |
| **Arm Performance Studio** (Streamline) / **Snapdragon Profiler** | deep counters on Mali / Adreno | free |
| **PerfDog** (Tencent) | fps, frame time, CPU / GPU / heat on several phones at once from the Mac, no root | paid; optional — `phone.mjs` + AGI cover it |
| Chrome DevTools (`chrome://inspect`) | the phone's JS / CPU frame | its GPU times are unreliable on phones |
| `?stats=1` / F3 (MiniStats) | a live look | |
| **PERF MARKS** (F9 in game, `?perfmark=1`; `src/oth/PerfMarks.ts`) | the spots where the frame rate FALLS as you play — a half second ≥ 1.5× the run's usual frame (and < 450 fps), or one stall ≥ 6× / 40 ms — marked with the camera's place and look, the frame vs the usual, the CPU's and the GPU's share, what was drawn; red ✕ on the map (Tab); `__oth.perfMarks()`, Shift F9 clears | in any browser — a player's own marks: `copy(JSON.stringify(__oth.perfMarks()))` |
| **`pixcmp.mjs`** | THE SAME PICTURE, strictly: `"port=5201\|"` or `"cavecone=0\|"` — two variants, each in its own tab with `?freeze=1`, every view compared pixel by pixel (how many differ at all, by > 2, by > 8; where the worst is). Views by name, `x,z,h,yaw,pitch`, or `caves:D,az,el` (round the cave's mouth) | here; fixed views only (the spawn's car moves) |
| `tris.mjs`, `emptyframe.mjs`, `cavevis.mjs` | triangles and draws a part; the frame with truly nothing drawn and each thing outside `parts()` alone; from where the cave's inside can be seen | here |
| **`perfmarks.mjs`** | `drive`: the car carried along every track on the chase camera (ZOOM m back) with the marks on → a JSON; `why`: each mark flown back to, each part of the world hidden in turn — the cause | here |

Several windows at once are fine for CHECKING (browsers, phones), never for MEASURING: they share one GPU.

## The plan, in order (each step: interleaved A/B, `fps.mjs ultra` + LOW + `phone.mjs`, a `shot.mjs` look, a row in the log below)

### Phase 0 — tools and the truth on a phone (first)
**Status 2026-11-06:** the tools are written (`abq.mjs`, `movecost.mjs`, `phone.mjs`); the phone run waits for a phone on USB. `gpuprof.mjs` still broken.

1. Buy / borrow **one Snapdragon 695 / 6 Gen 1 phone** (Adreno 619 / 710, e.g. a Redmi Note / Poco / Galaxy M at ~₹15k)
   and, if possible, one Dimensity one (Mali).
2. Write **`phone.mjs`**; run today's build at ULTRA on it → the real phone : M4 ratio (replaces the 10–15× guess),
   and what AGI says the phone's frame is (fragment? binning? bandwidth?).
3. Fix `gpuprof.mjs` (or retire it); `ablate.mjs` ×8 reps for ±0.1 ms.

### Phase 1 — the phones' tier, today's bug (small, big on phones)
**Status:** step 4 DONE (no MSAA on phones' ULTRA, cache 512); 5–6 need the phone's numbers first.

4. Fix the dead override: on phones, ULTRA = no MSAA on WebGL2 (unless the phone shows its tiler resolves 4× for
   free — measure), the leaf cards alpha-test, the pixel-ratio cap from Phase 0's numbers.
5. **Render scale + upscale on phones**: PlayCanvas 2.23's `CameraFrame` has `rendering.renderTargetScale`,
   `sharpness` (a CAS-style sharpen) and TAA — or our own one-pass bilinear + sharpen into the canvas (cheaper: no
   HDR target). The start point is ~0.7 Mpx, then adaptive within 0.5–0.9 Mpx. A/B `CameraFrame` vs our pass on the phone.
6. A/B **WebGPU vs WebGL2 on the phone** (Chrome enables WebGPU on Adreno 6xx+ / Android 12+); pick per GPU family.

### Phase 2 — the terrain's pixels (the biggest PC win: −0.8 to −1.2 ms)
**Status:** 7–8 DONE, bigger than planned — the GROUND CACHE (−0.5 to −1.6 ms a view); 9 (f16) not yet — a phone matter.

7. **Bake the ground's paint into a camera-following texture** — the grass field's trick (`Grass.ts`): the noise +
   mask + groundPaint per texel, re-baked only where a move uncovers ground; the fragment reads 1–2 texels instead of
   ~20 noise taps. Two rings (fine near, coarse far), like a clipmap.
8. **Shader LOD by distance** (the "hide far" that pays): past ~150 m no rock relief, no detail noise, no specular — the
   haze already hides them; past ~1.5 km one texture read + haze. A branch on distance, coherent per tile.
9. **mediump / f16** in the terrain, grass and tree shaders (phones run fp16 at 2× the rate; the M4 doesn't care).

### Phase 3 — overdraw, the far woods, water
**Status:** 10 DONE for the trees (the leaves' depth pre-pass; the terrain already drew last); 11 not needed (`farcost.mjs`: little to win, and the far level now paints the far ground for 4 reads); 12 partly — the cheap reads; the lake's still water is next.

10. **Draw order and early-z**: near opaque things first (car, rocks, tree trunks), then the terrain, then alpha-tested
    leaves / grass, the sky last — so hidden ground is never shaded. Measure overdraw with AGI on the phone.
11. **The far woods into the ground**: impostors past ~600 m become a colour + a darkening in the terrain's far paint (the
    forest as a texture); far rocks the same. (`farcost.mjs`: ≤ 0.44 ms is the most the far distance can give back.)
12. **Water** (~0.6 ms at the lake, noisy): ablate it at ×8; a cheaper reflection / its depth fade.

### Phase 4 — the fixed cost and the anti-aliasing (PC)
**Status:** 13 was a misreading (the empty frame is the CPU's pace — finding 4); 14 open: MSAA is 0.1–0.45 ms a view.

13. The 0.71 ms empty frame: an opaque canvas (`alpha: false`), no DOM layer composited over the canvas when the HUD is
    idle, MiniStats off, transient MSAA (done).
14. **ULTRA's anti-aliasing**: MSAA 4× (+0.35 ms) vs 2× vs `CameraFrame` TAA — A/B cost and look. The ULTRA look
    stays; the way to get it may change.

### Phase 5 — the CPU and the draws (for the phone, whose CPU is ~4–6× slower: 0.6 ms of JS here ≈ 3 ms there)
**Status:** not started; the JS is 0.5–0.9 ms a frame here.

15. `cpuprof.mjs` on the phone; `MeshInstance.setMultiDraw` (WEBGL_multi_draw / indirect) for trees, rocks, props;
    on WebGPU, culling on the GPU (`Compute` + `setIndirect`) for the trees and rocks.

**Where that should land (estimates, to be proven)**: the lake 3.48 − terrain 1.1 − far 0.3 − water 0.3 − fixed / AA 0.2
≈ **1.6 ms**; the spawn 2.96 − terrain 0.8 − order / far 0.2 − AA / fixed 0.2 ≈ **1.75 ms**. Phone: that frame at
~0.7 Mpx ≈ 0.6 M4-ms × 10–15 ≈ **6–9 ms** on an Adreno 619 — inside the 12 ms budget, with room for heat.

## Log

| date | change | PC ULTRA mean / worst (ms) | phone (p99 ms, % > 16.7) | commit |
|---|---|---|---|---|
| 2026-11-06 | baseline | 2.83 / 3.48 (lake) | not measured yet | 3a28864 |
| 2026-11-06 | ground cache + far level + normal map; leaves' pre-pass; rock shortcut; water reads; phones' tier | 1.885 / 2.039 (lake) | not measured yet (no phone) | — |
| 2026-11-06 | the small shapes' light (`?shape=0`: the fields' bumps and hollows visible — a look change the user asked for) | 1.929 / 2.166 (lake) — +0.05–0.2 ms | — | — |
| 2026-11-06 | the broadleaf matched to the valley (crown volume, colours, bark, crown shapes, 8–16.5 m) — its leaf cards OCTAGONS (a quarter fewer cut-out pixels: pays for the bigger crowns); the leaves' depth pass without its early return (WebGPU's naga compiles it, no fallback) | birch grove −0.02, aspen −0.03, spawn −0.03 ms (interleaved, frozen before/after copies); the bigger crowns alone were +0.15 ms on square cards | — | — |
| 2026-11-06 | the trees' SEE-THROUGH (Trees.seeThrough, `?see=0`: Over the Hill's — the foliage in a cone from the camera to the car cut away, dithered rim, trunks kept; part of the leaves' cut-out in the depth pre-pass). First cut, every leaf pixel tested: +0.25 ms at spawn; now each tree tested once per vertex (its crown against the cone, flagged in vFol) and only those trees' leaves per pixel | spawn +0.00 (2.382 vs 2.401 off) | — | — |
| 2026-11-06 | the spruce / larch past the near ring as IMPOSTORS, not the mid LOD (`?treemid=geo`: as before) — the user: the impostor (the near LOD's own picture) reads fuller; 2 triangles a tree, not ~480 | forest −0.16, spawn +0.01, lake 0.00, cliff +0.08 ms (noise) | — | — |
| 2026-11-06 | the valley's places (Kit / Locations / Sites; ARCHITECTURE.md "stage 2"): composed cabins, mine, camps, tunnel, grotto, ghost house, ruins, hamlet …; the caves' dark; smoke columns; landmarks cut past the tier's reach (`absites.mjs`, `?sites=0`) | calm, interleaved: 0.768 → 0.787 (≈ 1270 fps); every place 0.70–1.05, worst the Hollow House in deep forest 1.30 (770 fps); the caves' dark +0.01 | LOW phone viewport 0.593 → 0.627, worst 0.82 (no phone) | — |
| 2026-11-06 | every valley track DRIVABLE (`trackgrade.py`: the lines cleaned and re-traced for a 7.5 m turn, the ground graded ≤ 22 % / ≤ 28 % rock-crawl, level across; `Rocks.ts`: outcrop blocks out of the beds) — the bot (`trackdrive.mjs`, every track both ways) clean on 46 → 121 runs, 465 → 21 problems | spawn +0.07, forest −0.05, lake −0.08, cliff −0.06 ms (noise: a data change; the stones / trees re-picked on the new ground); load +~1 ms (the rock filter) | — | — |
| 2026-11-06 | the caves as land (tunnel hill, three one-way caves; cavecost.mjs, ?sites=0) | ULTRA 1080p: +0.02–0.14 ms at a cave, worst 1.34 (745 fps, deep forest; 1.67 without the sites) | LOW: +0.01–0.18, worst 1.03 | — |
| 2026-11-06 | the caves' rock round 2 — FACETS not plaster (`rockMesh` / `hillMesh`: pushed by `rockField`, flat-shaded; `rockPaint`: no beds, moss; `rockRelief` on the cliff HIGH / ULTRA). Measured on the WINDOWS PC (slower than the Mac: baselines 2.3–3.6 ms), `cavecost.mjs`, the original two files swapped in for the "before" run; triangles +~1 k a cave | ULTRA: the caves over `?sites=0` +0.14–0.34 before, +0.05–0.26 after: no measurable cost (the run-to-run noise at a view with no cave, spawn, was 0.19 ms). LOW: unresolved — the `?sites=0` baseline itself moved up to 0.8 ms between runs; "on" 2.59–3.69 before, 2.62–3.75 after (the LOW rock reads 3 paint fetches, was 6) | not measured (no phone) | — |
| 2026-11-06 | no grass on stone: the grass bake reads the ground's normal at mip 0 (was 2.5 — the terrain paints with mip 0 up close) and stops short of scree (`screeNear`) | no frame cost: the bake re-runs only the texels the camera uncovers, the same fetches (one mip, one smoothstep more) | — | — |
| 2026-11-06 | the rock's relief LIVE on every rock pixel (the cache stores its strength, no longer the baked bend — that came out weaker than the live walls': the user's patchy rock). Everything else the ground cache does is as it was | Windows PC, `abq.mjs` ABBA `"|tcut=ncr|tcut=ncr|"` × 4 (ncr: a temporary switch, the relief off on cached ground — the cost of exactly this; removed after): rockhill (a new view: the user's rock hillside, -864.6 / -449.9) 2.821 live vs 2.853 without, forest 3.164 vs 3.215, spawn 4.423 vs 4.361, cliff 2.829 vs 2.756 — no measurable cost (±0.07, this PC's noise). The bake no longer runs the relief: lighter. Re-run on the Mac mini to confirm 500+ | phones: not compiled (no relief there) | — |
| 2026-11-07 | the CPU's frame and the hitches (the Windows laptop): PlayCanvas's release build in dev; the gfx layer's frame; the HUD's DOM; instancing buffers sized to what's drawn; the horizon a slice a frame; the garbage 158 → 89 KB a frame; the shadow bake's copies — all pixel-identical (`pixdiff.mjs`) | spawn driving 373 → 687 fps, forest 509 → 782, lake 543 → 801, cliff 560 → 790, rockhill 521 → 913; the valley drive 794 fps mean | not measured (no phone) | — |
| 2026-11-07 | Chromebooks / integrated GPUs: a weak GPU recognised by name → ULTRA the phones' way (MSAA 2× — +0.65–0.70 ms on the M4 against off, 4× +1.0–1.1 —, cache 512, no relief, ≤ 1 px/CSS px, WebGL2); adaptive resolution on every device (per-second average, two slow seconds, a try-up on 60 Hz screens) | M4 with `gpu=weak` forced: −55 to −62 % (spawn 4.74 → 1.91 ms) — a busy machine, re-measure; the PC way unchanged (`gpu=full` / not weak), the adaptive resolution never moves at 500 fps | not measured (no phone / Chromebook) | — |
| 2026-11-07 | THE CAVE WORLD (Blender's, CaveWorld.ts) replaces the four procedural caves: 54 k turf + 128 k rock + 1 k garden triangles, ~45 k tufts / stones; the inside drawn only from in / near it; no cave dark on the terrain and boulders any more; the car takes it | abq `|cave=0` (M4, ULTRA 1080p): in front of it −0.71 ms, in the great hall −0.43…−0.52 (the hill hides the land behind), over it from 120 m up +0.42 (its turf shader over much of the screen); spawn ±0.03. LOW: front −0.34, hall −0.82, above +0.23. Load: cave.glb 0.5 MB, ~100–130 ms | not measured (no phone) | — |
| 2026-11-07 | GROVES (Groves.ts): 151 groups of 5–10 trees and their bushes (~1 070 trees, ~750 bushes) | abq `|groves=0`: spawn +0.016, lake +0.044 ms (noise); the forest view's run was thrown by a stall | not measured | — |
| 2026-11-07 | THE CAVE WORLD round 3: taller, a second skylight, 3 ponds, ~30 trees, ~110 bushes, ~2 600 tufts, ~60 % grass inside; the field's grass on its hill (Grass.setHill, the tiles' boxes on it) | abq `|cave=0` (M4, ULTRA 1080p, a busy machine — spawn 5.1 ms): front −0.43, inside the great hall +0.62 (was −0.43 before the growth), above +0.60, spawn ±0.00. Load ~350 ms (cave.glb 0.83 MB, bones.glb 0.2) | not measured | — |
| 2026-11-07 | THE CAVE WORLD round 4: twice the height (184 k rock triangles), the hill painted from the land's mask, the turf's smooth transitions. Found on the way: the inside's tufts / bones / props mesh (122 k triangles) was drawn ALWAYS — now hidden with the inside; "in front of the mouth" counts only low enough to see in; the inside drawn after the turf from outside (renderOrder); the outside hill reads its paint from above only; the rock's 6-fetch paint only where it shows | abq `|cave=0` (M4, ULTRA 1080p): front +0.03, great hall +0.66 (+1.9 before the fixes), above +0.35 (+1.7 before; round 3 +0.60), spawn +0.04 | not measured | — |
| 2026-11-08 | FIRST SIGHT (the PERF MARKS drive, `perfmarks.mjs drive`, ZOOM 40 — the user: "sudden fps drops at places"): (1) the PlayCanvas port's `compileAsync` was a stub — every material's shader and WebGPU pipeline was made the first time it was DRAWN (30–60 ms each, one per new kind of thing coming into view); now THE WARM-UP (gfx/scene.ts): every mesh's material layout warmed once — 61 in the valley, behind the loading text (12 a frame), then 1 a frame for what's added (the crossing's world: `compileAsync` adds its group hidden); on WebGPU the warm draw is a `createRenderPipelineAsync` (Dawn compiles on a worker, the real draw finds the finished pipeline — the blocking compile of the desert's big shaders had stalled the GPU process ~0.3–1.1 s at a time near the pass). (2) the shore / paving picks allocated arrays and closures each frame — now none. Static views unchanged: at the user's Copper Mine meadow the frame is CPU-bound ~2.3 ms headless, its GPU 0.88 ms | the pass approach (452, −1071): stalls 1110 / 520 / 336 / 233 / 101 / 254 ms → 112 / 242 ms (the desert's build steps — `rocks` 151 ms one step; left); valley drive marks: see below | not measured | — |
| 2026-11-10 | THE OFF-ROADER (our own model, 26.7 k triangles, 0.87 MB, no textures) as the main car in place of the G500 (29.7 k, 1.98 MB): the same three draws + the driver's door + the cockpit's parts | `abq.mjs "car=g500\|car=offroader" spawn 5` (M4, 1080p uncapped, interleaved): ULTRA 4.668 → 4.665 ms, HIGH 4.570 → 4.585, MEDIUM 4.053 → 4.063, LOW 3.029 → 3.013 — no measurable cost (±0.02) | not measured (no phone) | — |
| 2026-11-10 | the off-roader RESTYLED (soft bevels, cargo on the rack: 31.5 k triangles, 0.95 MB), drawn without the paint grain (`smooth`), its glass darker from outside | `abq.mjs "car=g500\|car=offroader" spawn 5` (M4, 1080p): ULTRA 4.710 → 4.654 ms, LOW 2.935 → 2.901 — no cost (the grain's fetches saved) | not measured (no phone) | — |
| 2026-11-10 | the off-roader's last rework (30.5 k triangles, 1.01 MB; the grain back on, dark glass) | `abq.mjs "car=g500\|car=offroader" spawn 5` (M4, 1080p): ULTRA 4.661 → 4.671 ms, LOW 2.897 → 2.947 — level with the G500 (within the run's spread) | not measured (no phone) | — |
| 2026-11-10 | SIERRA K, the first of the 21 (docs/VEHICLES.md): 21.4 k triangles, 0.77 MB | `abq.mjs "car=offroader\|car=sierra" spawn 5` (M4, 1080p): ULTRA 4.697 → 4.603 ms, LOW 2.937 → 2.897 — no cost over the off-roader | not measured (no phone) | — |
| 2026-11-10 | the cars WEATHERED (carkit.py `weather`: baked AO + road dust in the vertex colours, the big panels cut on a grid for it; dark glass): off-roader 30.5 k → 34.4 k triangles, 1.52 MB; Sierra K 26.4 k, 1.24 MB | `abq.mjs "car=g500\|car=offroader\|car=sierra" spawn 5` (M4, 1080p; the ULTRA run drifted 4.66 → 4.96 ms over its reps — a warming machine): ULTRA g500 4.866, off-roader 4.995 (+0.13), Sierra 4.927 (+0.06); LOW 3.045 / 3.095 (+0.05) / 3.036 (−0.01). Re-measure the off-roader's +0.1 on a quiet machine | not measured (no phone) | — |
| 2026-11-10 | THE KIT'S 18 CARS in the garage (25–28 k triangles, ~1.2 MB each; only the driven one is loaded) | `abq.mjs "car=offroader\|car=wagon63\|car=steppe" spawn 4` (M4, ULTRA 1080p): 4.741 / 4.655 / 4.595 ms — under the off-roader; the others not measured one by one (the same kit, the same size) | not measured (no phone) | — |
| 2026-11-10 | the off-roader PAINTED (carkit.py `paint_texture`: one image over the paint's panels — chips, scratches, rust, mud — baked by rules in Blender; the garage's paint through the game's white-paint mask). PC: `offroader.glb`, 2048² (2.15 MB); PHONES (a weak GPU, LOW / MEDIUM): `offroader.m.glb`, 1024² (1.97 MB), drawn at 512² on LOW (loadModels `carDetailFor`) | `abq.mjs "car=g500\|car=offroader" spawn 5` (M4, 1080p): ULTRA 4.664 → 4.748 ms (+0.085), LOW 2.971 → 3.051 (+0.08). Texture memory with mips: 21 MB at 2048², 5.6 MB at 1024², 1.4 MB at 512². All 19 cars load on LOW the phones' way (`Q=mobile=1 fleetshot.mjs <dir> low`): no errors | a real phone: not measured | — |
| 2026-11-10 | EVERY CAR PAINTED, and the BLINK fixed (the user: "some pixels or the car's body parts blink"). Three causes, all in the models / their look: (1) the paint GRAIN's dots are one pixel each at a few metres and sparkled as the car moved — off on the painted cars (catalogue `smooth`; the texture carries the wear), three height samples a pixel fewer; (2) TWO SKINS IN ONE PLANE (arch liners / flares on the body's arch, the tail between the quarters, a flush bonnet, grille bars, and a doubled nose on the four winged cars) — found by the new `scripts/oth/coplanar.py`, 17 of 19 cars clean, the other two ≤ 100 cm² under the sills; (3) the paint atlas's unbaked ground was BLACK and bled into the islands' edges through the mips (the off-roader's "black, unpainted" back) — now the paint's pale. The spares are real wheels (`make_wheel`, +3 k triangles where a car carries one). Files: PC `<id>.glb` 2048² (1.7–2.3 MB), phones `<id>.m.glb` 1024² (1.5–2.1 MB), LOW draws 512². | abq, spawn, 4 reps, interleaved — ULTRA 1080p: G500 (the old car, grain on) 4.947 ms · off-roader 4.975 (+0.03) · Sierra 4.881 (−0.07) · Eighty-Eight 4.875 (−0.07). LOW + `mobile=1`: G500 3.064 · off-roader 3.098 (+0.03) · Sierra 3.003 (−0.06). All within the run's noise (±0.15 ms): no cost. Not measured on a real phone. |
| 2026-11-10 | THE BIG VALLEY, first steps (docs/NEXT.md): the playable land 4 km → 12 km (walls at ±6104 m), the world's grid 8 m (2049², far.bin 2.1 → 8.4 MB; the valley's folder 29 MB), the outland's woods (+117 k trees: 160 k), 10 ranger towers, 12 gorge bridges, the buildings in flat colours | `fps.mjs ultra` (pace.mjs's timer): mean 1.709 → 1.584 ms (585 → 631 fps; the spawn is a new spot), every view ≥ 500; `abq "\|flat=0"` spawn: 1.475 vs 1.471 (the flat look: no cost). Load to ready in headless: ~5–7 s (not A/B'd against before). Memory not measured: + ~25 MB of world heights / normals | not measured (no phone); LOW + `mobile=1` loads without errors | — |
| 2026-11-14 | THE NARROW WAYS (docs/NEXT.md §15, `paths.ts`): paths, shortcuts, secret passages, the towns' alleys — the ground reads a way's field from the road texture's G (one bilinear read; the four texels only within ~6 m of a way), the grass's bake the same | Windows PC, `abq.mjs "\|paths=0\|"` × 5, 1080p — ULTRA: lake 1.949 / 1.890 / 1.814 ms, rockhill 1.712 / 1.798 / 1.662, spawn 2.090 / 2.250 / 2.154, oroad 1.744 / 1.733 / 1.758, town 1.453 / 1.744 / 1.434 (the town without its alleys keeps the walls they open); LOW: lake 1.751 / 1.801 / 1.729, spawn 2.076 / 2.282 / 2.117, oroad 1.546 / 1.501 / 1.584 — no cost (base runs bracket it). Load: +~0.3 s in the map worker; road texture 9.4 → 18.9 MB | not measured (no phone) | — |
| 2026-11-16 | the 1000 fps question, without changing a pixel (above): the cave's inside only down its mouth's sight lines (−213 k triangles in front of it), a blade of no height stops at once, the relief's fine read and the wet bank's only where they show, the trees' shade not read in the hills' — all pixel-identical (`pixcmp.mjs`); the canvas `premultiplied` tried and taken out | old vs new, 8 reps: forest +0.04, lake −0.08, rockhill +0.03, canyon +0.03, omeadow −0.02, spawn +0.01 ms — no change; `fps.mjs ultra` mean 2.174 (460 fps), the machine in use | not measured (no phone) | — |
| 2026-11-16 | THE GARAGE (docs/NEXT_garage.md, VEHICLES.md §6): free per-car paint, each car's factory colour, working cockpits — dial faces drawn once a car (a 1024 × 512 canvas, ~2 MB), needles, the gear lever through its gate, the transfer levers, the handbrake; the fine parts drawn from inside or within 6 m only (`Vehicle.close`); the cars' pictures in the garage (20 × ~40 kB, lazy) | M4, release builds, the spawn's chase camera, `abq` 8 reps: Forty 2.041 → 2.061 ms (+0.02), Steppe 2.03 → 2.07–2.10 (+0.04–0.06: not the fine parts — open, NEXT_garage §3.3); LOW + `mobile=1` Forty 1.280 → 1.296 (+0.016). The bands fixed on four cars after (+150–430 triangles each): not measured | not measured (no phone); the 18 load the phones' way (`fleetshot` LOW, `mobile=1`): all ok | 445f948 |
| 2026-11-21 | THE WEAPONS, round 2 (docs/WEAPONS.md) — the user: "my fps dropped a lot": not reproduced in any steady state; what could hide on a device taken out — the cross's `mix-blend-mode` (a second full-screen surface composited every frame a gun was out), the scope's full-screen blend (now four opaque bars + the lens's square), the view's kick thrown in one frame ten times a second, the first shot's pipelines, the katana's abilities making a material and a mesh a frame, the minimap's lists and the walker's quaternions made anew each frame; + THE DETAIL'S EYE (`LodEye.ts`): in the scope the world's detail is measured from the sight line; + the fire and the lightning (`WeaponFx.ts`: a dozen meshes, made once — taken out with the katana the same day, at the user's word) | `abq.mjs "port=5201\|"` 4 reps vs `look-haze` (M-series Mac): ULTRA spawn 2.02 → 2.02 ms, forest 2.25 → 2.24, lake 2.48 → 2.41; LOW `mobile=1` spawn 1.32 → 1.34, forest 1.35 → 1.35 — unchanged; the picture within its own noise floor (`pixcmp.mjs`). `weaponcost.mjs` (each state against unarmed, on foot): ULTRA pistol −0.01, AK-47 0.00, firing +0.17, katana −0.03, companion +0.10, enemy +0.06 ms; the phone's viewport, LOW: all within ± 0.04. Garbage a frame: with the companion 46 → 37 KB, a pistol out 68 → 61. The scope's second step on a far hillside (HIGH): 0.6 → 1.0–1.2 M triangles with the detail's eye; a sweep's p99 24.6 → 25.5 ms at the screen's 60 | not measured (no phone) — the drop was seen by the user on their device: the first thing to measure there | — |
| 2026-11-21 | CAR DAMAGE (docs/DAMAGE.md — `Damage.ts`, SETTINGS › PLAY, on): one float a vertex more in each car's body and glass (`dmg`), a branch in their shader (scraped paint, a cracked pane, soot), the crash watch (two reads of the body a step), the effects' pools (debris: five instanced draws; flames: one — each only while alive; smoke on the dust's ring) | `abq.mjs "damage=0\|"` 4 reps (M-series Mac), nothing damaged: ULTRA spawn 2.06 → 2.03 ms, forest 2.29 → 2.19; LOW spawn 1.30 → 1.31 — no difference above the noise; the picture within its own noise floor (`pixcmp.mjs "damage=0\|"`, spawn + forest). A 14 m/s blow's pass over the car's 72 627 vertices: 0.6–1.3 ms in the frame it lands (the first up to 2.7 ms); the buffers re-sent at most 12 × a second | not measured (no phone) — a blow's pass will be several times longer there, once a crash | — |
| 2026-11-29 | THE MINIMAP SHOWN FROM THE START (the user: "always show the minimap unless the user turns it off, or let it be minimised"): its — tucks it to a MINIMAP tab, the tab brings it back, kept per browser (`oth.radar`); till now hidden till the map button or N | `abradar.mjs` (1920×1080 uncapped, interleaved ×5): LOW parked −0.11, driving +0.38 ms; ULTRA parked +0.13, driving +0.51 ms — its redraws are 4–10 a second at 0.46–0.62 ms (`radarcount`: 6/s straight, 10/s turning, 4/s parked with a route), ≈ 0.1 ms a frame at 60; the rest is the layer composited at 260 fps | not measured on a phone — the redraws scale to ≈ 0.5 ms a frame at 4–5× slower; tuck it away (or `?radar=0`) for the A/B there | — |
| 2026-11-29 | THE EXPLORER'S LOOP (docs/PLAN_explore.md (3)): the locked regions' fog IN THE WORLD (Atmosphere `rfogLocked`, in the shared haze — no fetch), the survey notes (DOM), the 3D reveal (a held camera; the scope's detail eye one lens a shot), the map's fog the sky's colour | `abfog.mjs` (1600×900 uncapped, interleaved ×3, fog on vs `?worldfog=0`): HIGH WebGPU −0.37 ms, LOW WebGL2 −0.03 — within noise. The reveal (`revealft.mjs`): PC 1 900 frames, none over 50 ms (was one of 90: the beam's blurred box-shadow — now a gradient, transform only) | CPU ×4, LOW, WebGL2 (a phone's CPU, roughly): the reveal p99 49 ms, worst 56 — the camera's big turns between shots re-choose the trees' tiles as a mouse turn does; no phone measured | — |
| 2026-11-29 | WHAT TO DO NOW + HOW TO PLAY + THE NOTES AS A HUD PANEL (docs/PLAN_explore.md (4)): the objective line (worked out 2.5×/s; the minimap's edge read every 2 s), the world marker (one projection a frame, the DOM written only where it changed), the notes panel (DOM, shown a few seconds), How to play (a modal, nothing a frame); the CrazyGames SDK (no frame work); fonts self-hosted | `abobj.mjs` (uncapped, interleaved ×8, parked, marker showing): ULTRA 1920×1080 off 4.114 / on 4.045 / notes open 4.214 ms — within noise (the first cut, three querySelectors and style writes a frame, measured +0.1: cached); LOW 1366×768 CPU ×4 (a Chromebook, roughly): off 28.9 / on 26.7 / notes 26.6 ms — within noise. The first download: 8.57 MB gzip to gameplayStart (`subdl.mjs`, from a subfolder) | CPU ×4 LOW: ~26 ms a frame with or without it (~38 fps — the game's, not this; no Chromebook measured yet) | — |
| 2026-11-30 | THE DRIVE (docs/PLAN_perf_drive.md — the user: "the free camera never drops, driving does"): the physics circle round the car streamed from a grid with a budgeted queue (no scan of 50 000 things every 40 m, rock hulls made once a shape, the ground in 128 m tiles one a frame); the car's 92 collision hulls → 14 (every collider on a moving body costs Rapier each step); the free camera parks the car; the chase camera turns after the drawn heading | `drivecam.mjs` (driven / carried / free, fresh browsers, the production build): PC ULTRA 4.31 → 4.29 ms driven (unchanged — it never waited on this); Rapier's step 0.82 → 0.39 ms; the longest streaming call 4–7 → 0.5 ms | phone's browser CPU ×4: driven 56.5 → 44.0 ms (18 → 23 fps), p95 73.9 → 62.5, frames > 50 ms 582 → 178; Chromebook's ×4 43.8 ms; not on a real device yet | — |
| 2026-12-01 | THE FALLS' TARN's ninth lake slot (2026-11-30: one more `lakeOne` in the ground's and the grass's shaders, never measured alone) — `?lake9=0` leaves it out (the A/B) | `abgpu.mjs canyon "scale=200" "scale=200&lake9=0" 6` on the Mac (M-series, Metal; the 4K-equivalent over Skyfall's canyon, ULTRA): 35.37 ms with it, 34.94 without — 0.43 ms (1.2 %), the six runs of each varying by ± 1.3 ms: under the noise; ~0.1 ms at 1080p if it is real | not on a phone | — |
| 2026-12-01 | THE EVENTS' GEAR on the car (docs/events/REWARDS.md, `Gear.ts`): the roof rack and the light bar — one more draw (the car's shader, ~1.9 k triangles merged) and, at night, its lenses' (additive) | `abgpu.mjs spawn` on the Mac, the car in view (driving), `gear=rack,lightbar` vs `gear=`: ULTRA 4.313 vs 4.295 ms (0.02, ± 0.1 between runs); LOW 3.58 vs 3.75 (−0.17 — the other way, ± 0.4 between runs): under the noise at both | not on a phone | — |
| 2026-12-01 | EVERY PLACE'S FPS DROPS, CHECKED (the user: "check all places where we have fps drops and fix it"), on the Mac, the production build. (1) `waytour.mjs` — all 145 ways, 185 km, phone's CPU ×4: **27 frames over 70 ms in 367 648 (0.007 %; the PC's last tour 0.03 %)**, the main thread idle in them; driven again (`REPEAT=2`) the worst four ways had none or one — one-off, not places. (2) `perfmarks.mjs drive` uncapped ULTRA 1080p over 88 ways: **2 "slow" spots in all (3.6 ms against 2.4 — 276 fps)**; its 984 "hitches" (~76 ms, the game's own work 0.6 ms) come 138 a minute STANDING STILL and with `?gcache=0` alike — headless Chrome uncapped's own; with the browser's pacing (vsync) at ULTRA, standing: 1 frame over 50 ms in 2 minutes. (3) Freezes of ~2.6 s every ~50 s seen for an hour at every tier (the same length at LOW and ULTRA; the GPU process waiting on the page's commands) — then gone at every tier with the same build, and never in a bare WebGL page: not the game's (something else on the machine). (4) `drivecam.mjs` at ×4: driven, carried and the free camera all a flat 60 fps here; at ×12 (≈ the PC's ×4): driven 51–52 fps, carried 58, free 60 | FIXED, picture-identical: **the minimap stroked all 17 398 points of the outland's roads every redraw** (`Chart.drawRoads` had no view, the tracks' and paths' did): now only the roads in view — 0 pixels differ at 8 spots × 3 scales, a redraw's roads 0.73 → 0.05 ms (×12: ~9 → 0.6), the minimap 5.2 → 2.5 % of a slow CPU's driving frame (`drivecam.mjs PROF=1`); the big map's roads culled the same (padded); the events' gear allocation-free when nothing changed (it made an array and a string every frame, per car); Skyfall's sheet's clearance reads a cell's top once (load) | the rest of a slow CPU's driving frame is spread: physics' step 21 %, the scene's sync to PlayCanvas 16.5 %, each part's LOD and culling 12 %, the horizon's rays 2.8 %; the minimap's redraw 4× a second while a route is set (its trimming — a look choice) | — |

## The load (2026-11-17) — the download and the wait

The user: "check the initial download speed, why it shows 2 loadings, why it takes so long … we can't publish this
game if its initial download is too much." Measured title → PLAY → playable (headless Chrome on the Mac, over the
LAN address, cache off; `scratchpad boot.mjs`: every loading text with its time, every request):

| | before | after |
|---|---|---|
| download, production build (`vite build` + `preview`) | 45.1 MB, 51 requests | **23.6 MB**, 48 (of it ~2.6 MB after the game is up) |
| download, dev server | 80.7 MB, 270 | 54.6 MB |
| PLAY → the game on screen (Mac) | ~13 s (bar 100 % at +2.8 s, stuck 8 s, then 0 % again) | **~5.5 s**, one bar 0 → 100 % |
| the world's build (`World.timings.total`) | 7.8 s | 2.9 s |
| the map's preparing (worker, `MapData.prepMs`) | 4.8 s (node) | ~1.5 s |

What went:
- **The grids packed** (`scripts/oth/pack.mjs` → `.pk`, decoded by `src/oth/pack.ts` in the map worker with the
  browser's own gzip): a plane predictor's residuals, zig-zagged, high / low bytes apart; Uint8 grids as left deltas.
  Lossless — the packer decodes each back and compares. Valley 27.3 → 7.2 MB, desert 18.9 → 4.4 MB. **Run it after
  any bake that writes a .bin** (the loader prefers the .pk: a stale one would win). The .bin stay the source (the
  Python tools read them).
- **three.js** (736 kB): preloaded on the title screen though nothing imports it since the PlayCanvas move.
- **The character model fetched twice** (its skin read + the loader): one fetch, the same bytes parsed.
- **glslang + twgsl** (2.6 MB of WebAssembly): naga translates every shader (0 fallbacks over the valley, the cave,
  the outland, driving); they're only its fallback now — fetched once the game is up (`gfx/core.ts`), at once if naga
  can't load.
- **One loading bar** (`main.ts`): the map 0–40 %, the world's build 40–80 % (each step as it ends), the 4×4 to 85 %,
  the shaders' warm-up to 100 % as its queue empties.
- **The slow loops** (each checked to give the same world — the scatter counts and the ground's measures unchanged):
  `Rocks.removeWithin` and `settleVerge` asked every Wardens' disc for each of ~40 k stones (4 s + 1 s → bucketed by
  64 m cell); `distanceFields` and `sculptPeaks` spent their time in `Math.hypot` (165 → 39 ms, 765 → 494 ms — the
  field and the heights the same to the bit); the knolls walk each knoll's own box (905 → ~110 ms), the rock map skips
  the ground that can't be rock (703 → ~145 ms); `World.build`'s steps are timed to their end now (an async step
  read as its first await).

Tried and left out: **the cave built after the game starts** (0.7 s of the build, ~1 MB): a 664 ms freeze the moment
the game appeared (a phone's 2–3 s) — worse than the bar's 0.7 s; it's built during the load as before.

### 2026-11-18 — the first download again: 20.85 → 16.55 MB, whatever the host

The user: "check initial downloading, make sure it's low." `scripts/harness/download.mjs` (new — it replaces the
scratchpad's boot.mjs): the production build, no cache, the title → PLAY → the game on screen; every request's bytes
over the wire, by phase, and what a compressing host would make of each.

| to PLAY (39 requests) | MB |
|---|---|
| before (vite preview: scripts gzipped, .glb / .wasm as they are) | 20.85 |
| **now** | **16.55** |

- **The big binaries packed at build** (`vite.config.ts packAssets`): every emitted .glb / .wasm over 32 kB that
  gzips ≥ 8 % smaller is written gzipped under its own name (50 files, 82.6 → 27.9 MB in `dist`); the game unpacks
  what starts with gzip's magic (`gfx/gltf.ts unpacked` — every model goes through `GLTFLoader.parse`; the
  character's own read of its file and naga's init too). Hosts compress scripts; few compress .glb: the 4×4 2.32 →
  0.74 MB, naga 2.05 → 0.76, the places 2.40 → 1.71, the character 1.21 → 1.01. Every other car in the garage the
  same (~2 MB → ~0.7 each, when it's picked). `PACK=0 vite build`: off.
- **Rapier's WebAssembly out of its script** (`rapierWasm`): the -compat build carries its 3.1 MB .wasm as base64 in
  the JavaScript — 1.64 MB gzipped, and 4 MB of text kept in the page. The build turns that `toByteArray("…")` into
  a fetch of the same bytes as their own (packed) file: 1.18 + 0.04 MB. Guarded: if the package's text ever doesn't
  match, it's left as it was and the build warns. Dev and the node tests use the package untouched.
- NOT the grids (7.0 MB of the 16.5: height.pk 3.34, far.pk 2.54, mask.pk 1.10): other predictors were tried on the
  real files (MED, second-order, a 3×3 fit) — all WORSE than the plane predictor in use (height 3.34 vs 3.50–4.04,
  far 2.54 vs 2.71–3.98); gzip is already at the residuals' order-0 entropy. The mask would gain 0.09 MB. Smaller
  means a coarser or lossy grid: a different world.
- Checked (`prodcheck.mjs`, new): the production build started with each of the 21 vehicles, on the bike, on foot —
  all loaded clean; `leancheck.mjs` against it: the drive, the cave, the towns, the reload — as in dev.
- **The start is as fast as it was**: PLAY → the game on screen 6.8 s on yesterday's commit, 6.8–6.9 s now (three
  runs each, localhost, no cache; the world's build 2.9 s of it).

What's in the 16.55 MB now: the grids 7.2 (height 3.34, far 2.54, mask 1.10, trail + mud 0.2), the places' models
1.71 (Draco), Rapier 1.22, the character 1.01 + its textures 0.35, the cave 0.96 (Draco) + bones 0.2, naga 0.76, the
4×4 0.74, PlayCanvas + the gfx layer 0.68, the game 0.40, Draco's decoder 0.29 (0.09 if the host gzips .wasm), the
title's art 0.26, meta.json 0.18, the rest ~0.5. A host with brotli takes ~0.6 MB more off the scripts.

(The list below is 2026-11-17's.)

Still in the download, largest first (production): height.pk 3.3 MB, the car 2.3 MB (offroader.glb — no mesh
compression; Draco / meshopt would roughly halve it, needs a tool not installed here), places.glb 2.4 MB (Draco),
far.pk 2.5, naga 2.1 MB (WebAssembly — a host that gzips .wasm sends ~0.8), Rapier 1.6 MB (its WebAssembly inlined
as base64 in the -compat build), character 1.2 MB, mask.pk 1.1. The host should gzip / brotli .js, .wasm, .json and
.glb; the .pk are gzip already. Not measured on a phone.

## Each view's cost, and first person in the car (2026-11-24)

The user: "if we are in first person we don't need to render the car's outer body or shaders — check all".
`scripts/harness/viewcost.mjs ultra` (uncapped 1080p, pace.mjs, the M4): draws, triangles, JS and the GPU's frame in each
view, and in the car's first person each part of the car hidden in turn.

| view | GPU | draws | triangles | JS |
|---|---|---|---|---|
| the car, chase camera | 2.29 ms | 126 | 897 k | 0.39 ms |
| the car, first person | 2.95 ms | 127 | 890 k | 0.63 ms |
| on foot, third person | 2.90 ms | 131 | 878 k | 0.62 ms |
| on foot, first person | 2.59 ms | 128 | 855 k | 0.31 ms |

- **The car's outer body from inside costs nothing to speak of** (hidden: −0.14 ms, noise): its faces point outward and
  are dropped before a single pixel of them is shaded. Hiding it would save no time and take away what is seen through
  the glass — the bonnet, the wings, the mirrors. Left drawn.
- **What does cost from inside is the GLASS** (1.0 ms hidden vs drawn in the first toggle — noisy, see the last point; the
  view as a whole is 0.66 ms dearer than the chase camera's): see-through,
  double-sided, and from the driver's seat the windows cover most of the screen — a blended pass over ~1.5 M pixels
  at 4× MSAA. Its shader is not the cost: the whole of it replaced by one flat colour saved ~0.06 ms; it's the fill
  and the blending. Cheaper glass from inside would look different (a step for the user to decide).
- The wheels (0.14 ms) and the contact shadow (0.08) are within the noise, and both are seen through the side
  windows: drawn.
- **On this Mac short in-page A/Bs mislead**: the GPU's clock moves between windows of a second or two — one toggle
  read −1 ms, the same toggle +2 ms. Decide with `abgpu.mjs` (alternating loads, medians) before changing anything.

## The loading pass (2026-11-28) — "lightning fast, because crazygames needs that"

Measured on this PC's production build (`vite build` + `vite preview`), a fresh browser profile each time (no shader
cache: a first visit), with an Android emulator taking 20–28 % of the CPU throughout: every number swings ±2 s, so
each claim below is an interleaved A/B with medians.

**Where it went.** The download is small (9 MB). The wait was the GPU compiling shaders: 106 pipelines at the load,
up to 140 KB of WGSL each (`groundPaint`, `masonry`, `rockRelief` ×4 inlined). Alone one compiles in ~1 s
(`cbench`: a captured pipeline in a fresh browser); ~70 at once share the CPU and each takes 3–7 s.

**What changed.**
- **One pipeline per description** (`gfx/pipedupe.ts`, `?pipedupe=0` the A/B): PlayCanvas keys pipelines on its own
  objects, so the same program in the same state was asked of the GPU again and again: 106 pipelines, 58 different,
  the 117 KB rock shader 12 times. Now one shader module per source (214 → 98) and one pipeline per description, a
  compile already under way shared: 74 + 33 → 52 + 8 pipelines, the compile work 100 s → 47 s summed.
- **The offscreen bakes compile off the thread** (`GFX.asyncDraws`: GroundCache, Grass's field): their first draw
  made a 117 KB pipeline the blocking way and every frame and every other compile queued behind it — the warm-up's
  first frame came 4.2 s in. Now begun async, the draw skipped and baked again next update; the load waits for them
  (`warm.needed`). Together with the dedupe: −2 s a load (18.7 vs 20.85 s, ABBA ×2).
- **The fix of a fix in scene.ts**: the warm deleted PlayCanvas's empty cache entry, so the real draw made the
  pipeline again the blocking way. The entry is kept and filled when the async compile ends; a draw whose pipeline
  is still compiling is skipped. The probe that asks never creates.
- **The game loads behind the title** (`src/main.ts` / `oth/main.ts` `titleGate`, `?behind=0` the old way): the map,
  the world, the car and every shader are made while the player reads the title; PLAY / CONTINUE / CO-OP only let it
  in (`letIn`: the saved spot and hour, a car or setting changed on the title — Quality and the like reload straight
  in — the co-op world joined). No key reaches the game under the title, nothing is saved, no sound.
  `scripts/harness/behindtest.mjs` checks it (both APIs pass).
- The map prepared in its worker on the title too (`MapData.preload`); the outland's shaping skipped for the valley
  alone; the motorbike loaded after the start; the cave built while the GPU compiles; the overlays' warm 1.5 → 0.7 s;
  the warm shown after 5 s with what's left compiling (`?warmcap=`).
- WebGL2 (the phones) warms everything, hidden or not, and shows the cave inside the load: there a program linked
  later froze play (the car's cabin 0.5 s, the cave's rock 1.9–2 s right after the reveal).

**Where it stands** (PLAY pressed → playing, WebGPU, this loaded PC; first visit):

| PLAY pressed | before this pass | now |
|---|---|---|
| at once | ~22 s | ~16 s |
| after 5 s on the title | ~22 s | ~12 s |
| after 8 s | 16.2 s (map preload only) | ~5 s |
| after 15–20 s | ~16 s | 0.3–2.6 s |

The title is on screen in 0.25 s. A second visit (the browser's shader cache) takes ~3 s off. What's left is the
first visit's shader compile itself: to cut it without changing a pixel the shaders' repeated calls (`rockRelief` ×4,
`caveOne` ×4) would go into loops, so the compiler emits each once. Not done yet.

## 2026-12-03 — the day's work against the morning's (cfde7e2)

The Kestrel finished, the country locked, the new title and key art, the grass at 70 %, the companion's round 6, and
nothing in one plane (docs/ZFIGHT.md). Measured on the laptop with `scripts/harness/fps.mjs ultra`: two production
builds previewed side by side (:4175 the morning's from `git archive cfde7e2`, :4176 today's), interleaved A B B A.

| | morning (two runs) | today (two runs) |
|---|---|---|
| mean of the six views | 3.918, 4.075 ms | 4.015, 3.995 ms |
| spawn, in the car | 6.71, 6.85 ms | 6.66, 6.61 ms |
| triangles (forest / lake) | 1283 k / 852 k | 1147 k / 712 k |

No difference above the noise (0.2 %): the grass's triangles went (−10–16 %), and the frame time didn't move with
them. Draws the same (+1 at the lake and the oasis). The cars' cabin cut costs 13–73 ms a car once, at its load.

## 2026-12-04 — every way and every place checked again (the user: "check all fps drop and fix all")

**Every way on a phone's CPU** (`waytour.mjs` on a production build, :4174, CPU ×4, 145 ways — 185 km, 266 729
frames): **35 frames over 70 ms (0.013 %; 0.03 % the last tour)**. None in the game's own frame — all "(no game
frame)": the collector and the browser, mostly a single 70–98 ms frame. Track 0's 635 ms is the start; track 50's four
are its first metres after the harness sets the car down (a 0.39 km track). "road N 0.00 km" lines are ways under 40 m
the harness skips.

**Every place** (`funtour.mjs`, 98 spots at ULTRA): all held, no page errors, 137–144 fps (vsync's 144) — but for
**the World Tree: 3 fps for five seconds** (the Root Spring beside it: the same). The car was set down 30 m from the
tree's middle — inside its trunk's box (the tree 320 m: two boxes 23.9 m a side). The car's body is its exact mesh, a
trimesh: in the box it made **~98 000 contacts, 115 ms a physics step** till it was pushed out. Any set-down inside a
static box did the same — a race's grid, co-op's start, the car brought to the bike, a save, another car from the
garage. Fixed: **`Physics.clearSpot`** — the car's box asked against all its exact body meets (a VehicleMesh's query:
walls, places' boxes, rocks, trunks, props; the ground and decks leave it out), on dry land, rings out to 60 m;
`Vehicle.placeAt` and a car's build use it. The step there: 115 → 0.4 ms. (Copper Mine's 23 fps in that run did not
come again — 274 fps twice: the user's own Chrome open beside it.) The three outland lakes "with no ground" are the
harness's: their place's radius past its 60 m reach, every spot water — the same lakes held from their shores.
`garagetest.mjs`, `coopgarage.mjs`: all pass after it.

## 2026-12-05 — the whole map in co-op and solo again (the user: "travel all the map in co-op and solo to find fps drops and fix all")

- **Solo, every way on a phone's CPU** (`waytour.mjs`, a production build, ×4): 149 ways, 187 km, 301 375 frames —
  **11 over 70 ms (0.004 %)**; the worst, 532–562 ms, on track 0 at (−144, −212), every time, about 1.5 km into the
  first drive of a session.
- **What it was — THE GPS's FIRST ROUTE.** Not the place: started 1 km short it never came; driven backwards it came at a
  different spot, ~52 s in; waited a minute before driving, it still came ~52 s into the drive. A Chrome trace: the
  game's own `tick` ran 939 ms, the heap 310 → 395 MB in that one frame (three scavenges) where the 20 s before had none;
  the sampling heap profiler named it: `Objectives.update → gps → Nav.set → plan` — the objective's first route,
  asked for when the target changed, gathered the GPS's obstacles WHOLE (every trunk in the country, ~390 000 once the
  outland's woods are in, and the boulders and places: ~68 MB) and built the ROAD GRAPH (every track, road and narrow
  way and their junctions: ~20 MB) in that frame. (The tour's own "(no game frame)" was the production bundle's names —
  no `/src/` in them; the dev server's stacks have them.)
- **Fixed:** the obstacles gathered AHEAD from the moment play starts, the valley's trunks 20 000 a frame, then the
  boulders and places (`Nav.adopt`, main.ts — the outland's join them as before, once placed); the road graph built
  behind the loading (`RoadGraph.of` before "Getting the valley ready…": 40–55 ms there, `oth:roadgraph`). Track 0 again:
  worst 125 ms (was 532–562); the ways that dropped re-driven: 4 frames over 70 ms in 19 033, none over 125 ms.
  `navtest.mjs` (every place routed, 8–29 ms a plan), `gpsdrive.mjs` (driven there by the GPS): good.
- **Co-op, the whole map by four at once** (`coopways.mjs` — new: a room of four, each in their own browser, every track
  and road shared out between them and driven at the same time, 30 m/s): 128 ways, 187 km, 852 382 frames —
  3 over 100 ms (250–305 ms, each early in a player's first ways: the same first route); the session never closed, each
  page drawing the other three at the end, no page errors.
- Left as they are: one-off 70–80 ms frames on the PC with the main thread idle (the GPU — a driver's stall; the next run
  puts it elsewhere), and the island test's frames all under 50 ms otherwise.

### 2026-12-05 — the walker's judder, the camera on foot, Continue in the outland

- The user's video: on foot the camera flickered and jumped. The walker moved at the physics' 60 Hz and was drawn
  where the last step left him (`Character.drawn` / `drawnHeading` now: between the last two steps by
  `physics.pw.alpha`, as the cars are). The camera on foot no longer turns after his heading while you steer him
  (A / D circled him — the camera chased the heading that the keys read from the camera), and when something comes
  between, it eases in (16 /s) instead of snapping, and never lifts over him. The cars' camera is as it was.
- CONTINUE IN THE OUTLAND: the outland's trees and bushes were placed a little a frame after PLAY (`World.outlandJob`,
  25 s on the PC, ~500 s on a phone's CPU) — a save out there woke on bare ground. Now, when the car starts outside
  the valley, the job runs before PLAY in 40 ms slices ("Getting the outland ready…", `oth:outland-early`;
  `?obudget0=`): 11 s more on the PC, 112 s at ×4 CPU on the dev server. Left: place the trees near the car
  first (co-op numbers them in their order — the order must stay the same on every screen).

## 2026-12-06 — the load, the frame, and the whole map again (the user: "make sure loading is too fast … make overall game faster and increase fps"; then "check all the map and fix all fps drop issues")

**The load** — profiled (`startup.mjs`); what the wait was, and what changed:

| what | before | now | the switch (A/B) |
|---|---|---|---|
| the map's preparation (`mapPrep.prepareMap`: knolls, peaks, banks, narrow ways, beds, the outland's rock) | 5.2 s of the map's worker on the PC, ~20 s on a phone's CPU, every start | kept in IndexedDB by a key of the code, the map's bytes and the options (`prepCache.ts`, 71 MB); a second visit reads it back — the cheap parts (normals, the road field, water, the pyramid: ~1 s) made again | `?prepcache=0` |
| GLSL → WGSL (naga, main thread, ~180 shaders) | 0.74 s every start on the PC | each translation kept in the browser by its source, stage and naga's version (`gfx/core.ts`) | `?wgslcache=0` |
| the land's shadow (its worker marches the sun: ~9 s) | first asked by the frame loop after the world, the car and the shaders — the loading waited on it at the end; its worker made late, idle until the build ended | its worker made at boot (`startShadowWorker`), the bake asked as soon as the hour is known — it runs while the world is built | — |
| the textures made from code (the paint noise, leaves, fronds: ~0.5 s) | after the map, the main thread idle 1.7 s before them | while the map's worker works (`main.ts makeAhead`) | — |
| the outland's woods | placed row by row from one corner, joined at the end (25 s on a PC, minutes on a phone; the player's own land bare) | in 528 m TILES, the player's first, then those in view, then the rest; each joined as it's done (`World.ts`, `Trees.ts` tiles) — each cell its own seed, so co-op's names agree (`Trees.wireOf`) | — |

**The frame** — `scene.ts updateMatrixWorld`: ~830 matrices were recomposed every frame, a handful of which change
(0.3 ms on the laptop); now only what moved (its position, quaternion or scale, or its parent's). The same matrices.
~−0.4 ms a frame, ABBA. `?umw=0`: every one, every frame (the A/B).

**The look's new costs** (the rock and the buildings, docs/LOOK.md 2026-12-06): the outcrops 0 … +0.23 ms (noise) (a broad
relief in the rock's shader, +0.10 … +0.26 ms, taken out again the same day at the user's word — the look as before); the buildings' crisp edges and finer occlusion: places.glb 3.1 → 3.6 MB, near triangles 1.4–2.6× (inside
70 m only; the far LODs unchanged).

**The whole map, every way on a phone's CPU** (`waytour.mjs SET=all`, a production build, ×4): 151 ways, 186.5 km,
274 354 frames — **19 over 70 ms (0.007 %)**, the worst 146 ms (track 0 at −338, −767), 130 and 129 (tracks 34 and 1);
each on a way's FIRST drive only — driven again (×2, the dev server, its stacks named) the same ways had none; what ran
in them is native (`(program)`, no script under it), the physics' catch-up after it. Left as they are.

**THE FIRST MINUTES ON A PHONE — what the tour didn't see.** The tour waits for the outland's woods at the PC's full
speed before it throttles; a phone's player drives while they're placed (`World.outlandJob`, 3 ms a frame — 8.6 min at
×4 CPU, 527 tiles). Measured standing at the start (`outlandjob.mjs`, ×4, the phone's screen): **54 frames over 70 ms of
14 265** (0.37 %, worst 128 ms) while they're placed, **none** after. Profiled (named stacks, the dev server), the long
frames held THE MAP'S CHART painting itself (`Chart.step` → `paint` / `paintFar`: `farTint`, `nearLake`, the heights)
— a step was 8–16 rows of a 768–1536 px canvas, 10–25 thousand pixels, 30–60 ms at ×4, and `step(2.5)` checks its
budget only between steps. Now a yield every row (every 4 in the heights' pass): the same picture. And the woods' own
steps: a yield every 24 cells, not 96 (96 cells of groups were up to 22 ms at ×4). Again: **2 frames over 70 ms of
15 566** while placed (worst 119 ms — a GC landing in a step), none after (worst 59 ms). The median while they're placed
stays ~6 ms over the after's at ×4 (35 vs 28 ms): the job's 3 ms and its single steps (a tile's trees joined, the array
grown by half, the canopy stamped: 7–10 ms at ×4). `waytour.mjs NOWAIT=1`: driven while they're placed.

**THE GPS's PLAN ON THE MAIN THREAD.** Two of the drops that came back each run stood at fixed spots: (−341, −760) by
a repair shop on track 0, and a bridge on track 6. What happened there (a probe of the page's DOM beside the frames):
the autopilot's hint and a new distance came up — the tour's car reached the objective and the next one was PLANNED
(`Nav.ts Guide.plan` → `RoadGraph.route`), on the main thread: a Dijkstra over the whole country's graph (33 029
points) every time, and the legs off the tracks to and from each end (up to 160 a side, the ground every 8 m, the
trunks every 2.5 m) — 8.7 ms on average on the PC, 29 at worst, ×4 on a phone; at each objective reached, each
re-route. Now the search STOPS once the next point's time is no less than the best way found through one of the
destination's ends, and an end's leg is worked out only when the search reaches it and its straight line could still
beat the best. `navstop.mjs`: 300 routes planned both ways — **the same route every time**; 8.7 → 5.4 ms on average, the
worst 28.6 → 13.4 (what's left: the search 2.6, the ground 1.8, the trunks 1.0). `?navstop=0`: the whole graph (the A/B).

**The load, measured** (`loadtwice.mjs`, the production build, the laptop, ULTRA): to `oth:shown`, the first visit
20.0–20.5 s with the caches or without them (nothing is kept yet); the SECOND visit **20.4 → 13.9 s** with the map's
preparation and the shaders' translations read back (`?prepcache=0&wgslcache=0`: 20.4 s again). A phone's second visit
saves the ~20 s of its CPU's preparation.

**Left:** a handful of 70–140 ms frames on a way's first drive at ×4 CPU (track 0's at the shop by (−341, −760) every
run, track 34's, track 40's) — native time (`(program)`), not the game's script, not the toast, the fonts or the GPS;
0.01–0.02 % of frames. The phone itself (docs/PLAN_phone_test.md) is the judge of those.

**The woods placed in half the time.** The profile of the first seconds after PLAY: most of the placing was each tree
tested against EVERY disc kept clear in the outland (its places, bridges' ends, the boulder fields, the bog, the wilds'
landmarks) — `Trees.ts placeTrees` now puts the discs in a 64 m grid and tests a tree against its own cell's: the same
trees (`outnear.mjs`: the same order-free hash of all 361 988 trees and 238 934 bushes, the same co-op names). The job
25 s → 12 s on the PC. That made a flaw plain: the job's 3 ms was each PHASE's (a tile has eight), so once quick a
tile's phases shared one frame — 12.8 ms a frame for 3; now the slice is the frame's (`World.ts outlandJob`): 3.1 ms a
frame. **On a phone's CPU (×4, `outlandjob.mjs`): placed in 4.4 min (was 8.6), 3 frames over 70 ms of 7 110 while
placed (worst 80 ms; this morning 54 of 14 265, worst 128), none after.** The island's drive (`isletest.mjs`): two
frames over 50 ms on the PC as before today's work — 83 ms in its first two seconds (the woods still being placed) and
63 ms at the peak's first view; with `SETTLE=1` (placed first) none over 33 ms.

## 2026-12-06 — what TOUCHING costs (the user's video: "fps drop to 50, 20 … when in human mode … the companion or my human run into the car collider"; then "it can happen with all kinds of colliders, even two cars — check all and fix all")

**What it was.** The video: 143 fps, down to 50 … 10 while he and the companion walked into the parked car; the GPU ~1–3
ms throughout, the CPU 4 → 15 … 85 ms. Profiled (`walkcar.mjs`): Rapier's character controller
(`computeColliderMovement`) 27 % of all the CPU. **A car's collider was its exact render mesh — 12 000 – 33 000
triangles** — and everything that touched it paid for them: the walkers' capsule swept along it (one try against the
door 3.3 ms, the open ground 0.07), another car pushing it, a rock it leant on. And a slow frame steps the physics more
to catch up (`PhysicsWorld.advance`, up to 4 steps a frame) — on a phone it ran away.

**What changed:**
- **the car's collider simplified** (`gameplay/vehicle/collisionMesh.ts`, built once per model — `loadModels collider`):
  meshoptimizer's simplifier (quadric edge collapse, MIT — a dependency since; a 42 KB module, 15 KB gzipped, fetched
  with the first car), the mesh welded first, its error held to 1 cm and raised only while it's over 2 000 triangles,
  never past 5 cm: the garage's cars ~2 000 within 3.4 – 5.1 cm, the offroader 32 630 → 3 985 (its small parts floor
  it). The same for the companion's and co-op's cars (`Vehicle.carSolid` via `RemoteCar.shape`). Never drawn. The
  hulls inside the body (crashes, the ground) are still made from the exact mesh. `?carmesh=exact`: the old (the A/B).
- **walkers meet a car by its HULLS** — the few convex pieces inside its body — not its triangles: a query-only group
  (`Groups.Walker`; `Character.ts WALKER_MEETS`; the car's hulls and `carSolid`'s sections let it in, their triangle
  meshes keep it out), and the wheel arches the hulls leave open closed by a box per wheel that only that query meets
  (`VehicleSim` — no mass, no contact, never in a crash or on the ground). One try against the door: 3.3 ms → 0.3.
  Pressed against the door, the bonnet, the rear and a wheel: he stands at the panel, as before (pictures checked).
  The companion's and co-op's cars (`Vehicle.carSolid`) the same — their inner blocks and wheel boxes, walker-only:
  the 0.6 m sections they had were cut from the blocks' corners, so a long block's middle (the doors) was left empty
  or roof-high. **All 19 cars, both sides, as your own car and as theirs: he stops with his centre 0.27 – 0.34 m off
  the panel** (his radius 0.3); in a real room of two (`coopwalkcar.mjs` — each into the other's car, its side and its
  wheel): 0.44 – 0.53 m, the controller 0.3 – 0.4 ms a frame against it.

**Measured** (`collidecost.mjs` — every kind of touch held for seconds: on foot into the car, a rock, a tree, a
building's walls; in the car into a rock, a tree, the companion's car; ms a frame of the physics / the controller):

| case | before | now | ×4 CPU before → now |
|---|---|---|---|
| walk · car (controller) | 2.82 (frames p95 13 ms) | **0.18** (p95 7.3; the open 9.1) | 56 → **5.1** (the open 6–11) |
| car · car pushed (step) | 1.38 | **0.34** | 77 → **20** |
| car · the companion's car (step) | — | — | 9.2 → **7.4** (driving 4–12) |
| car · rock (step) | 1.08 (a 52 ms frame) | 0.24 | 12.8 → 13.6 (driving 11.8) |
| walk · rock / tree / building, car · tree | 0.05 – 0.26 | the same | — |

The whole map searched for any other heavy collider (the car carried to all 601 places, every triangle mesh over
800 triangles listed): **none but the car's own** — the rest are boxes, cylinders, convex hulls and the ground. Driving
on the autopilot (`drivecam.mjs` A, a phone's CPU): the same either way (no touching). `walkcar.mjs`: against the car
p95 6.3 – 7.1 ms, with the companion pressed there too 6.6 – 7.6 (the open 11.9). The production build: the simplifier
fetched, the same collider; TO PLAY 21.77 MB (`download.mjs`, which runs on Windows now too).

**Left:** the physics' catch-up (4 steps a frame at most) still multiplies any slow step on a phone — nothing touching
is slow now; `damagetest.mjs`'s two "no blow" checks fail at the start's bay with either collider (knocks against its
camp, before this work — fewer now); `ramtest.mjs` needs `companion=enemy`, off since the enemy was (`features.ts`).

## 2026-12-07 — the whole map DRIVEN, with the player's own settings (the user: "I travelled 500 m and got so many sudden fps drops … drive all the map, mark the places, fix them; maybe it's something else, so check a place drops twice; with the companion and without, him in his own car, and co-op")

**A new harness that drives** (`scripts/harness/drivetour.mjs`): `waytour.mjs` carries the car (placeAt every frame —
the streaming, never the car's own physics) and the autopilot crawls (~150 m a minute); here a driver of the harness's
own takes the controls (`Vehicle.pilot`, as the autopilot does), looks ahead along each valley track and outland road,
slows for its bends (22 m/s on the straights) and is put back on the line when stuck, rolled or off it (a reset — the 3 s
after one not counted). The car repaired at each way's start (damage is on: a wrecked car can't drive). Chrome's profiler
on; a frame of 25 ms or more is a DROP (the PC at ULTRA: a frame is ~3–6 ms) with its place and the functions in it.
`PLAIN=1` the game as the player has it (sound, tips, the tour, the solo race's offers, the clock running); `AGAIN=
drops.json` drives only a stretch round each drop of an earlier run (250 m before, 120 m after) — a place that drops
twice is the place's; `COMPCAR=1` the companion in his own car, following; `COOP=n` a room of n in a convoy, 30 m apart
(the server on :5280); `TRACE=` Chrome's trace of each way.

**The player's settings** (their Chrome's `overhill.settings.v1` / `progress.v1`, read 2026-12-07): ULTRA, resolution
auto on a 1536 × 864 screen at 125 %, the steppe, the companion a friend, the bot, events, damage, the FPS overlay, sound —
and NIGHT (23:48, the clock running), at (−713, 731). Every run below: `PLAIN=1 QS=hour=23.8&car=steppe&companion=friend`.

**The results — one browser alone, nothing else of the harness's running:**
- every valley track (68): alone, **0.0008 %** of frames ≥ 25 ms (11 of 1 379 243), the worst 38 ms (tracks 9–67 of
  that pass mostly hopped — the car wrecked); again with the car repaired, beside a second browser, 25 km: 0.0105 % (31 of
  294 190), single frames of 25–36 ms but for one cluster as the other browser loaded — and the four places that had
  dropped most, driven again twice each: none came back at its place;
- the outland's roads' 21 worst places from a tour run beside others (163–756 ms there): driven again alone, **20 with
  no frame ≥ 25 ms** (the worst 8–26 ms), one with four of 25–35 ms;
- track 0 (3.3 km) three ways: the companion off — riding with you — in his own car: p50 4.0–4.1 ms, p99 6.5–6.7, no
  drop in any; the FPS overlay (MiniStats) on / off, three each, interleaved: no difference;
- co-op, two in a room on this one PC, two tracks in a convoy: 0.014 % (13 of 94 249), the worst 35 ms;
- the land's shadow with the clock running (`TerrainShadow`): re-baked every 1.5° of sun — a bake ~9 s in its worker,
  so the worker never rests (one core); its landing every ~9 s is no long frame (none ≥ 20 ms parked a minute, either way).

**No place on the map drops by itself.** The big drops the first tours saw (100–750 ms, clusters of half a second at a
time, frames holding no samples or more than their own length) came from the MACHINE: three or more of the harness's
browsers at once, and the PC then at **39.1 of its 40.7 GB of commit** (Chrome 11.3 GB, the Android emulator 5.8 GB,
22 node processes — the other projects' dev servers among them). And the emulator (the Pixel 7 AVD) had never finished
booting — its boot animation running for hours, its compositor ~200 CPU-minutes, drawn on the same GPU as the game:
the likeliest cause of the drops the user saw. Nothing in the game changed for this round.

**The outland's roads, every one alone** (later on 2026-12-07): roads 0 and 1 on the PC (1.14 km, p50 4.7, p99 7.4, the
worst 15 ms; 1.30 km, p50 4.5, p99 7.5, the worst 21 ms — no drop), roads 2–68 ON THE MAC (an M4 mini, 16 GB; 54 of them —
the rest under 40 m, skipped), the player's settings as above:
- **uncapped on a Mac, the harness measures Metal, not the game**: a ~57 ms frame every ~300 ms, parked as much as driving
  (`getCurrentTexture` / `submit` waiting — out of drawables at ~500 fps headless); with Chrome's vsync kept, parked two
  minutes: 7 200 frames of 16.7 ms, none ≥ 25. So on a Mac: `VSYNC=1` (new) — a drop is then a missed refresh (33, 50 ms…).
- **160.5 km, 501 363 frames: 0.0131 % ≥ 25 ms in the first browser** (roads 2–57: 55 of 418 499; the worst 200 ms —
  road 8 at (3382, −1564), the car crawling at 8 km/h; the rest 33–100 ms, the main thread IDLE through most of each: a
  refresh missed outside the game's work). The page died on road 58 after ~2 h of driving (no crash report; the Mac at
  3.9 GB of swap); in the new browser that followed, 21 stalls of **2.5–2.65 s each**, about one a kilometre on roads 59–68,
  the main thread idle through all of them (`(idle)` 2.7–2.8 s of each).
- **Driven again round every drop of 45 ms or more** (`AGAIN=`, 37 stretches, a fresh browser): **36 with no frame ≥ 25 ms**
  — every one of the 2.5 s stalls among them, and road 8's 200 ms; road 7 dropped once (100 ms, 50 m from its first,
  the main thread idle). Road 58, driven alone after: 3.5 km, none. **No outland road drops by itself either.**
- the 2.5 s stalls are the browser's, not a place's: one browser only, after ~2 h; parked four minutes in a fresh one,
  none. Not chased further: a long-lived page and the Mac's memory are the leads.
- road 57 can't be driven by the harness's driver at 5.3–5.5 km and 7.8–8.9 km along (round (5767, 5295) — stuck 38 times
  in one pass, 226 in another — climbs the 1150 kg steppe stops on with its throttle); `drivetour.mjs` now keeps WHERE each
  reset was (`per[].stuckAt`: x, z, stuck / rolled / off, the metre along).
- found on the way (the dev server's console: "steppe: no head lamp"): **every car's lamps dark since 2026-12-03** —
  the cabin's cut (`underCabin.ts`) indexed the body; fixed (docs/ZFIGHT.md, 2026-12-07).

A real window (`HEADFUL=1`) not measured; the shadow's worker never rests while the clock runs (by night it bakes the MOON's shadows — Atmosphere puts the moon in uSunDir, so they are drawn): a core a phone could use, not changed.

## 2026-12-10 — three stalls in every game's first seconds, and where 1000 fps stands (the user: "check and fix any fps drop in any places — we need 1000+ fps in ultra on this laptop")
Found by a Chrome trace of the opening film (`Tracing` with `devtools.timeline`, `gpu`, `viz`; then the long events by
thread) and timing laps in the frame — the JS profiler sampled only a sixth of the 46 ms frame (native code):
- **`MapData.dropRaw`** (the box's 16-bit heights let go once on the GPU — `main.ts` with `trimPools`, a few seconds into
  EVERY game and every 20 s): its scan read all 9 M cells in one frame — **39 ms**. Now `dropRawStep(500 000)` a frame,
  begun again if the heights are written meanwhile (the texture's version).
- **The map chart** (`Chart.ts`): its paint yielded every row, then put the whole 1536² image on its canvas in one
  `putImageData` — **~40 ms** of native time. Now each band of 32 rows put as it's finished (the dirty rectangle).
- **The film's cards** (`Intro.showCards`): Chrome's compositor compiled its shaders the first time a card showed and
  again when its opacity reached 1 (GPU process, `SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass` **38–50 ms**, the
  page's thread idle). Kept within 0.002 … 0.996: one way from the first frame.
- Not the cause (each measured): pipelines (all ready by 1.3 s — logged on `GPUDevice.prototype`), the ground cache's
  small bakes (~1 ms for 2.3 M texels), the outland's woods (its longest step 6.3 ms).
- The film after: every shot p99 ≤ 8.6 ms but its first second, under the black (`introshots.mjs PLAY=1`).

**The frame rate at ULTRA, 1920 × 1080, uncapped (`abq.mjs`, interleaved):** spawn driving 280–292 fps, a hill 355–398,
150 m up 393, the meadow 434–498, the World Tree 444, a waterfall 356. What was added today costs nothing measurable
(the clumps: −0.2 … +0.3 ms across four views, noise either way; the falls' white water +0.008; the World Tree's crown
and stones 0.12 ms at its own view). **1000+ is not reached.** The frame is the CPU's: the GPU's whole frame is
1.2–1.3 ms (`?perfgpu=1`), the page's JS 1–2 ms — PlayCanvas's per-draw setup ~1.4 ms for 226 draws
(`setupMeshUniformBuffers` 0.53), our `Scene.sync` ~1.1 ms over 873 nodes (its walk 0.9, `updateMatrixWorld` 0.27;
465 of 723 meshes hidden yet walked, to be marked seen). Both halves must fall under 1 ms: fewer draws (the static kit
merged), WebGPU render bundles for what doesn't change, a sync that skips hidden subtrees (the layer's "gone" sweep
reworked), the GPU's 1.2 ms cut without changing a pixel. A renderer project across `src/oth/gfx` — waiting on the
user's go-ahead.

## 2026-12-10 — THE BENCHMARK, for numbers on real devices (the user: "I want exact numbers because I am going to publish")

`?benchmark=1` (`oth/Bench.ts`): the opening film and a 40 s drive, the same on every device, ending on a results
screen (per part: average fps, 1 % low, worst frame, > 50 ms, the main thread's ms; the device) — run ON the device:
emulation can't slow a GPU. `?benchmark=gpu` adds the GPU's time (its fps not comparable). Check: `benchcheck.mjs`.
The details: docs/REST.md (its top section).

## 2026-12-13 — A 4 GB CHROMEBOOK AT ULTRA: the RAM, the leak, the CPU's frame (the user: "reduce RAM usage so that a 4 GB RAM Chromebook can play this in ULTRA … at least 40 fps … check memory leak and fps drop in all places")

**The stand-in** (no Chromebook here): this laptop's Ryzen 7 7435HS is ~3× a 4 GB Chromebook's CPU single-threaded
(Celeron N4500, Kompanio 520), so the tab's CPU throttled 3× (`Emulation.setCPUThrottlingRate`), ULTRA picked by hand,
`?mem=4`, 1366 × 768, the PRODUCTION build (`vite build` + `vite preview --port 4174`) — `scripts/harness/cbfps.mjs`
(8 s still at the start, then W held 15 s). Its GPU is this laptop's: a Chromebook's integrated GPU only adds to it.

**The RAM** (`scripts/harness/ramtotal.mjs` — a fresh Chrome, ULTRA, a full GC, then the car carried to ten places
across the valley and the outland, twice; the heap, PlayCanvas's GPU count, the renderer's and the GPU process's working
sets): heap ~496 MB after GC, GPU 525 MB (415 of it textures), the tab's process ~1 070 MB, the GPU process ~730 MB —
~1.8 GB of Chrome (dev server). **No leak**: heap 496 → 497 MB and the whole 1 797 → 1 800 MB between the laps (and
`?wet=0`: 495 → 495, 1 841 → 1 849). The textures by size (`Renderer.texList()`, `vg`'s probe): the ground cache's
atlas FOUR 3084² targets, 38 MB each — 152 MB; the height / normal grids 22 MB apiece; the shadow cascades 40 MB.
- **SMALL MEMORY** (`quality.ts smallMemory()` — `navigator.deviceMemory` ≤ 4, `?mem=N` to test): whatever the level
  picked, the ground cache's atlas held to 512 (152 → 38 MB of shared memory; its finest texel 3 → 6 cm, under a pixel
  at these machines' 1× screens). The weak-GPU rules did it under Quality AUTO only — a level picked by hand kept 1024.
- The wetlands' levels kept in 32 × 32 blocks only where there's water (`WetLv`: 5 MB as whole grids).
- The heap's own big parts are the world's data (the far grid 24 MB, roads 18, the box's heights 16, trails 16, the
  geometries' CPU copies 16 …, `memmap.mjs` — it runs on Windows now): under 400 needs coarser CPU grids — not done.

**The CPU's frame** (`scripts/harness/cpuprof.mjs` — the sampling profiler at CPU 3–4×, driving; self and inclusive by
function, `CALLERS=` for who calls one): physics 19–24 % (the car's own sim 10 % — its tyre envelope ~19 rays a wheel a
step at 60 Hz, 3+ steps a frame at 17 fps —, Rapier 9 %), PlayCanvas's render ~16 %, our `Scene.sync` 16.5 % (its walk
13.5 %), the world's per-frame updates 15 % (the ground cache 4, the horizon 3, the trees 2), GC / native 13 %.
- **SETTLED HIDDEN SUBTREES** (`gfx/scene.ts`, `sceneGraph` in `gfx/math.ts`): of ~1 070 nodes ~700 are hidden
  meshes, walked every frame. A version bumped by every add / remove / dispose; while it stands, a hidden subtree found
  made, warmed and in its layer is skipped, and the sweep for what left with it (nothing can have). Every frame skips in
  play (walked 250–264 nodes of 1 073, still and driving). The same picture (`pixcmp.mjs "|skiphid=0"`, nine views:
  every difference also between two tabs of ONE variant — tab-to-tab noise). **−1.5 … −1.7 ms a frame at CPU 3×**
  (`abq.mjs "mem=4|mem=4&skiphid=0"` spawn 36.5 → 35.0, forest 28.1 → 26.4, the outland's road 21.3 → 19.6). `?skiphid=0`.
- **The horizon's slices sized to the frame** (`Horizon.ts`): at 17 fps a car covers ~0.9 m a frame; eight fixed slices
  begun 2.5 m from the eye never finished before the 4 m limit — a whole build in one frame. Each frame now takes its
  share of the 1.2 m (and the height's room) the build has. At 55 km/h most builds are still whole (the room is under two
  frames' travel) — the horizon's cost is a build per ~3 m driven, however split: ~3 % of the frame (`whole`, `why`).

**Where it stands** (`cbfps.mjs`, production, CPU 3×, ULTRA, `mem=4`): still **30.8 fps** (was 29.8), driving **18.8**
(was 17.0). **40 is not reached** — the frame is the CPU's on such a machine, and the gap (driving ~53 ms → 25) is the
renderer and physics project PERF.md has listed since 2026-11-07 / 12-10: physics in a worker (the car's sim and Rapier
off the main thread), fewer draws (the static kit merged; WebGPU render bundles for what doesn't change), the tyre
envelope's rays cut where only the terrain is under the wheel, the scene's matrices only for what moved. Each changes
how the frame is built; none is a setting. A real Chromebook's numbers first (`?benchmark=1` ON the device) — the
stand-in's 3× is a guess either way.

## 2026-12-14 — THE LAST FREEZES IN PLAY, AND THE 4 GB HEAP AGAIN (docs/REST.md §0000000000000000)

- **A car's model loaded in play** (a garage's wrecker, another player's car): one frame of 350–670 ms — the hulls cut
  on the main thread because a spread read the model's lazy getters. Now added to, the hulls cut in a worker
  (`hulls.worker.ts`): 130–230 ms (the bake). The wrecker's model fetched at a quiet moment, its shaders compiled hidden.
- **One shader program linked on the main thread** (480 / 600 ms, driving toward a garage): the warm-up's draws now link
  with KHR_parallel_shader_compile (`installParallelWarm`, `?parlink=0`) — long frames on that drive 8 → 2, the load
  26.8 → 25.1 s.
- **The lean buffers on WebGL2** (`?lean=0`): off since WebGL 2 for everyone — heap 663 → 485 MB, Chrome after a lap
  1 565 → 1 397 MB at `?mem=4` (`ramtotal.mjs`). The same picture.

## 2026-12-15 — "PAGE UNRESPONSIVE" ON A LOW-END PC WHILE LOADING (the user: a friend's laptop stuck on "Getting the garage ready · your car", Chrome's "Page Unresponsive"; another: "a big issue in loading and a stutter at the beginning … maybe move that big thing to a worker")

The monitor (`/monitor`): the friend's session — Intel HD 620, 4 cores, 4 GB, Chrome 152 — at the title 216 s and never
played. Chrome offers to kill a page when it hasn't answered input for some seconds; the load had tasks that long.
Measured with a CPU 4× slower than this laptop's (`loadfreeze.mjs` — every long animation frame from the first byte,
its scripts, its blocking time; `loadprofile.mjs` — a V8 profile, `PLAY=1` on into driving) and the GL calls the main
thread waited on (`glwaits.mjs`):

| what held the main thread | before | now | how |
|---|---|---|---|
| THE WORLD BUILT IN ONE TASK — `World.build(…, pace)` was given `undefined`, its default `async () => {}` a microtask: the browser never got the thread between the steps | 9.6 s | steps of ≤ 1.4 s | the default a real yield (`World.ts nextTask`: `scheduler.yield`, else a MessageChannel), each step a `performance.measure('world …')` |
| the builders' faces in one plane held apart (`coplanar.ts`) — landmarks, wonders, bridges, the isle, the shops | 2.7 s in all (landmarks 3.1 s a step) | in a worker | `coplanar.worker.ts`, ≤ 2 workers; `splitMeshes` adds a mesh once its positions are in; `World.build` waits for all (`coplanarSettled`) before the warm-up; 8 s without an answer: done here. `zfightbuilt.mjs`: 0.50 m², the same 45 369 pairs as without. `?cpworker=0` |
| the grass field's and the ground cache's passes LINKED THEIR PROGRAMS THE BLOCKING WAY on WebGL2 (`asyncDraws` did that only on WebGPU) | a 5.7 s frame | — | `asyncDraws` on WebGL2 (KHR_parallel_shader_compile): their shaders set async, a draw still linking skipped and counted, the caller bakes again (as on WebGPU); the loading waits for them (`warm.needed / inflight`, `glPrune`). `?asyncdraws=0` |
| the WORLD LAYER's own first draws of a program — a 76 KB one 3.0 s at its link, on this laptop's RTX | 3.0 s | — | the world layer's draws async too: one still linking is skipped that frame (WebGPU's way already); the bakes draw their own scenes and still wait. `?worldasync=0` |
| "LINKED" BEFORE THE DRIVER WAS DONE — ANGLE / D3D11 answers COMPLETION_STATUS yes, and PlayCanvas's `finalize` (ACTIVE_ATTRIBUTES …) then waited 2.3–3.2 s | 3.2 s | — | a FENCE put in when a program first reads linked; ready only once it has passed (`fenceLinks` — getSyncParameter never waits). `?linkfence=0` |
| a 2.6 MB vertex buffer's upload behind the ground cache's / grass field's 45–49 KB programs' FIRST DRAW (on D3D11 the real compile) | 5.9 s (6.4 s) | — | while loading (`warm.catchUp`, off at the warm-up's end): a bake pass's first draw of a program puts in a fence; till it passes no hidden mesh is made and no bake pass draws (`gpuBehind`). `?gpucatch=0` |
| the map's chart painted all at once when the warm-up opened the map | 1.4 s | slices of 16 ms | `Chart.done`, stepped before the toggle |

The whole load at CPU 4× (`CPU=4 PLAY=1 loadfreeze.mjs`): the longest BLOCKING task 9.6 s → **2.5 s** (the warm-up's
first frame — every program converted and handed to the driver at once), the rest ≤ 1.75 s: the Wardens' plan (1.3 s),
the car's glTF (1.7 s), PlayCanvas's mesh decode callback (1.1 s), `assetMat` (1.3 s), the world's steps (wonders,
landmarks, sites ≈ 1.0–1.3 s each). Two frames of 2.4–3.0 s are left that BLOCK 70–240 ms (the GPU process busy, the
page answering). The driver's waits (`glwaits.mjs`): 11.4 s in all → 0.58 s, the longest 0.2 s. Nothing ≥ 200 ms in the
first 20 s of driving. The title's garage ready at CPU 4×: ~36 s → 30–33 s.

TRIED AND DROPPED: at most N programs linking at once (`?linkcap=N`; 6 the default for an hour) — the fence is what
ended the waits, and the cap made the warm-up 0.5 → 7.8 s (`warmlog.mjs`); the warm-up spread at 24 a frame on WebGL2 —
7.1 s with two 3 s frames against 0.5 s all at once (a program finished in a later frame waits behind the next batch's
translation in the GPU process); the GPU-catch-up gate on the warm-up's own draws — 8 s.

THE COST IN PLAY: WebGL2 (the path of a weak GPU and the phones), ULTRA 1080p, uncapped, `abq.mjs` interleaved, all of
the above off against on — spawn / lake / hill within the A/B's tab-to-tab spread (±0.15 ms on a 2.6 ms frame; the
variants each way in turn). The pictures the same (`shot.mjs`, spawn and a lake view). WebGPU untouched (the WebGL2
paths only; `asyncDraws` there as before). Seen on the way, older: WebGL2 logs "INVALID_OPERATION: drawElementsInstanced:
no buffer is bound to enabled attribute" (+ vertexAttribPointer) a few times at load, with all of this off too.


## 2026-12-18 — the load as a player gets it (`loadtime.mjs`)

The user: "make sure the initial load — continue, new game or co-op — is under 5 seconds on a phone, a laptop, every
device; use workers." NOT REACHED — measured, and the first step taken. `scripts/harness/loadtime.mjs`: a plain
production build, a fresh profile then the same one again, PLAY pressed the moment the menu is up, the time to
`oth:shown`, the main thread's long tasks, the game's marks and `world …` measures (`CPU=4` a phone's stand-in,
`NET=4g`, `PHONE=1`).

| this Mac, headless | a first visit | a returning one |
|---|---|---|
| before, CPU ×1 | 12.6 s | 5.6 s |
| after, CPU ×1 | 10.4 s | 4.3–4.6 s |
| before, CPU ×4 | 24.7 s | 17.6 s |
| after, CPU ×4 | 18.3 s | 13.0 s |
| after, CPU ×4, a phone's screen, 4G (9 Mbit/s) | 41.7 s | 13.5 s |

(CPU ×4 slows the page's main thread only — Chrome's throttle leaves the workers at full speed: a real phone's first
visit prepares the map ~3–4 × slower than these rows show.)

- **Fixed**: `World.build`'s cull of the Wardens' old walls off the re-routed roads tested every piece against every
  solid taken off (a day old — the reroute): 1.3 s of the main thread in one task, 5.1 s at CPU ×4. The solids in a
  32 m grid, a piece asks its own cell's: under 40 ms, the same pieces gone. The stretch between the plans and the
  trees is timed piece by piece since (`world wardens cull`, `dry around`, `wetland water`, `sea`, `trees open` …).
- **Fixed, round 2** (each the same bits out — the preparation's every array hashed before and after,
  `scripts/harness/_prepprof.mjs HASH=`): the map's first preparation 7.7 → 6.35 s on this Mac — the ways' atlas
  (`ways.ts cutOf`: `Math.hypot`'s own sum written out, the ways' starts as flags — 2.05 → 0.95 s) and `techK` (surely
  outside without the root, −0.26 s); the main thread — `Wardens`' constructor (each kind asked every piece, each piece
  searched the kinds: 0.28 s, by two maps), `ocrop.ts ledgeW` (its segments flat, 8 × quicker in a site).
- **Where the rest goes** (a returning visit, CPU ×4, ~14 s): ~2 s before the first world step (the boot, the map
  from its cache); the world's steps on the main thread ~5 s (marsh trees 1.0, clutter 0.75, places 0.63, wonders 0.5,
  wardens plan 0.47, landmarks 0.43, sites 0.41 …); the hero and the warm-up's shader links ~3 s. A FIRST visit adds
  the 20.6 MB download and the map's preparation in its worker (~7 s on this Mac before the first world step).
- **What under 5 s needs** (not built): the map's preparation shipped prepared or split over several workers; the
  world's placing steps (places, sites, the Wardens' plan, clutter, marsh trees) computed in workers or kept between
  visits as the map is; only what is near built before play, the rest behind it as the outland's woods are
  (`World.outlandJob`); the download itself (20.6 MB) is over 5 s on a phone's line whatever the code does.
- One returning run took 13.4 s at CPU ×1 (the map prepared again): the harness shut the browser as the game showed,
  perhaps before the cache was written — not looked into.

### 2026-12-21, night — "optimize all code" (the load again)

On this laptop, production build (`vite build --minify false` on `:4175`), `_ltsteps.mjs` (scratch, uncommitted):
a returning visit **11.4–14.1 s** to the game shown (two of three at 11.5; before tonight 12.6–14), a first visit ~60 s
(unchanged — see below).

- **The hero parsed while the world builds** (`Character.prefetch` begins the skin and the glTF parse with the download;
  `load` takes it): the `hero` step 1.0 → 0.04 s.
- **Only the overlap passes near the start are waited for** (`Bridges.coplanarNear`, 600 m round the camera;
  `?cpnear=0` all, as before), **nearest first** (`coplanarFocus` — the queue hands each free worker the job nearest the
  start; in the order built the near ones waited behind the far), **up to six workers** (`hardwareConcurrency − 2`, was
  three): the wait 1.3 → 0.6–0.8 s; the rest join the world as they come (far off, past the haze). Waited for BEFORE the
  warm-up: waited for after it, the meshes joining during it held the warm-up to its 5 s cap.
- **The map fog's context made at boot, its program linked off the thread** (`MapFog.early`, `KHR_parallel_shader_compile`
  — never asked till done; the flat fog till then): `oth:mapfog-make` 0.6–1.4 s inside the warm-up → under 40 ms. Made
  in the warm-up, the context waited ~1 s behind the game's own compiles.
- Tried and dropped: the overlap passes KEPT between visits (IndexedDB): one read of the whole store came back 6.5 s
  later on a returning visit (behind the world's building and the map's own 71 MB cache) — nothing gained.
- **A FIRST visit (~60 s here)** — where it goes, for the next round:
  - the map's preparation in its worker, ~16 s alone in a bare page (`_prepprof.mjs`), ~23 s in the game: `wayAt` 2.4–3.5,
    `joins` 2.3–3.7 (`roadjoin.ts route`: a Dijkstra per dead end, each cell's `places.some` / `nearest`), `peaks` /
    `cliffs` 1.2–1.8, `joinRoads` 1.0 …;
  - **two shaders' Direct3D compile on the GPU process's main thread**, ~25 s of it (`_gputrace.mjs`: one WebGL flush
    15 s, another 9.2 s): the TERRAIN's (74 KB fragment, 26 KB vertex) and the GROUND CACHE's bake (63 KB). Their link
    reports done early; ANGLE makes the executable at the first draw — so the warm-up's last frame hands it over and
    the first frame after PLAY waits (`_slowdraw.mjs`: one 13.3 s gap, no draw itself slow). Alone in a blank page they
    link in 4.4 / 1.9 s (`_shbench.mjs`). Cutting those two shaders' size and loops (FXC inlines and unrolls) is the
    biggest first-visit win left — every CrazyGames player is on a first visit; a returning one has Chrome's shader cache.

## 2026-12-22 — THE LOAD IN ABOUT 5 SECONDS ON A SLOW CPU (the user: "fix it … test it in headless Chrome … even in Chromebook I need to load the game in 5 sec")

PLAY pressed the moment the title shows → in play (`loadtime.mjs`, 1080p, ULTRA, off localhost: no download time in it):

| | before (5bdfe27) | after |
|---|---|---|
| CPU ×4, 4 cores (`CPU=4 CORES=4`), a first visit | 15.85 s | 4.85–5.37 s (six runs) |
| … returning | 10.46 s | 4.62–5.26 s |
| the whole browser on the slow cores (~7.3× slower), a first visit | 79.5 s | 9–11 s |
| … returning | 47.7 s | 9–10 s |
| the Mac as it is, a first visit / returning | — | 2.4 / 2.0 s |

`CPU=4` slows the main thread only, the workers stay full speed; the slow-cores run (`taskpolicy -c background`, as `CHROME=`)
slows everything, the GPU's process and the disk too — harsher than most Chromebooks. NOT measured on a real one.

What went (each A/B switch in brackets):

- **THE MAP PREPARED IN THE BUILD**: `scripts/oth/ready.mjs` runs `prepareMap` in Node and ships `oth/valley/ready.<v>.pk`
  (v: a hash of `src/**` and the map's files; kept in `node_modules/.cache/oth-ready/`, ~17 s when they changed). EXACT: the
  heights the load's late cuts wrote finer than the 16-bit samples (`fine`), the ways' atlas as it is. Rounded to 1 cm at
  first: 1.5–7 cm off on the ways' cuts, and some of the valley's trees stood elsewhere. (`?ready=0`)
- **… AND WHAT STANDS ON IT**: `planBake.ts` runs World.build's placing — woods, bushes, small things, sites, the Wardens' ruins
  laid out. ITS ORDER MUST FOLLOW `World.build`'S: `placedcheck.mjs` holds the two against each other. (`?placed=0`)
- The hills' shade bounded by blocks (`shadowBake.ts`, the same bytes — `test:shadow`); the overlap passes two jobs a worker;
  workers' answers let in between the build's steps (`breath.ts openTask`: a `scheduler.yield` outranks them); the car
  asked for at boot; the map's chart painted in play when PLAY is pressed early (`?chartlate=0`); no game frames while the
  load waits on its workers (`?loadhold=0`: ~0.4 s).

Checked: ground (200 000 points ≤ 0.4 µm), all 49 552 valley trees and 5 420 rocks as the committed build's; the pictures
within the committed build's own run-to-run difference (`pixcmp`); firstminute at CPU ×4: worst frame 317 → 100 ms.
A vault whose door a re-routed road had removed (the first of ten) is gone whole now; its solid stood there unseen,
and the others' door indices were off by the pieces removed (`wardenCull.ts`).

(SINCE THAT EVENING 19.64 MB to `gameplayStart`: docs/REST.md's newest section.) THE COST: the download, 20.8 → 27.2 MB to play (`ready.pk` 17.5 MB in place of the raw grids) — over CrazyGames' 20 MB for the
mobile homepage, and on a 9 Mbit/s line the ~6 MB more is ~6 s: there the download, not the CPU, sets the time.

## 2026-12-22, afternoon — THE FIRST SECONDS OF PLAY (the user: "when user get to see the game after loading, it must be smooth. if not user will say oh lag no fps and they won't play")

`firstlook.mjs` (new): the title, PLAY at once, then every frame from the first one shown — a new game (the film) and CONTINUE
(W held from the 3rd second); PASS: no frame over 100 ms after the first 0.5 s, every second at 30 fps or more. CPU ×4, 4 cores,
1080p, ULTRA, frames a second in seconds 1, 2, 3 … (60 the most the display draws):

| | new | continue |
|---|---|---|
| the morning's build (2c74d2c) | 14 19 30 32 39 47 56, longest 183 ms | 23 24 34 34 39 37 44, longest 167 ms |
| the one before it (5bdfe27) | 33 37 29 26 34 52, longest 100 ms | 29 38 32 34 40 32, longest 167 ms |
| now | 33 52 57 57 60 51 51, longest 67 ms | 34 49 46 50 54 59 57, longest 50 ms |
| now, the Mac as it is, 8 cores | 60, longest 33 ms | 60, longest 50 ms |

The load is as long as it was (A/B, two rounds: within 0.15 s). What it was, and what went:

- **ONE TURN A FRAME for the work behind play** (`breath.ts playTurn`): the outland's woods, the marsh, the fences, the GPS's
  obstacles, a car's bake, the chart, the far places' models each took its few ms of EVERY frame, side by side. They queue
  now; what is left of 4 ms goes to the next in line. The marsh is done sooner than before (34 → 16 s at ×4).
- **THE LONG STEPS CUT**: `narrows.ts roadPlacesBy` (130 ms at once), `underCabin.dropHidden`, `buildPaintMap`, `towOf`
  (generators, `stepped`), `gltfParts` and `Character.load` (the companion, 100+ ms), the marsh a builder a tile.
- **THE SOUND'S GRAPH made while the shaders compile** (`Audio.prepare`), not in the first second of play (~90 ms).
- **THE REAL HEADLIGHTS' TEST** (LampShadow.ts) — a shader compiled and 3–5 frames of 100–150 ms, 4–8 s in: not on 4 threads
  (painted, as such a machine always ended), nor where the game's own work leaves no room; elsewhere pairs of 1 + 4 frames.
- **THE MAP OPENED in the first seconds painted the whole chart there and then: a 4.5 s freeze at ×4** — it fills in while it is
  open (24 ms a frame), under the fog a new player sees: 60 ms (`MapView.toggle`).

## 2026-12-23 — A FIRST VISIT ON WINDOWS: 54–60 s → 17–21 s (CrazyGames: "loads and plays in desktop Chrome within 20 seconds")

A first visit has no shaders kept by Chrome: every one is compiled by Direct3D's compiler (FXC, through ANGLE). Traced in
the GPU process: of the 48 s to play, 31 s was the ground cache's bake (4 outputs) and the grass field's (2) compiled a
SECOND time — ANGLE compiles a linked program for ONE colour output; the first draw into more compiles the whole pixel
shader again on the GPU's main thread, everything waiting. Alone: the bake 2.4 + 12.6 s, the field 4.0 + 24.5 s.

- **One output, unpacked by a tiny pass** (`PackBake.ts`): the big shader writes its bytes packed into an RGBA32UI target,
  a ten-line shader lays them out in the real ones. Direct3D only (`GFX.isD3D`); `?packbake=0`.
- **One copy of the ground's height** in each bake (`Terrain.ts heightsAt`, `OTH_HEIGHT_LOOPS`): eleven to fifteen pasted
  copies in a loop whose count is a uniform's (FXC unrolls a constant one).
- **The three big ones begun while the map loads** (`earlyShaders.ts`, `?earlysh=0`): nothing in their text is the map's
  (`terrainShader`, `bakeShader`, `fieldShader` — one source for both askers; a different define would compile twice).
  Its scene is made before the world's: `new GFX.Scene(true)`, or it takes the world's layer.

| release build, PLAY pressed at once | before | after (two runs) |
|---|---|---|
| 50 Mbit/s | 53.6 s | 18.9 / 16.8 s |
| 20 Mbit/s | 60.2 s | 19.3 / 19.0 s |
| 50 Mbit/s, CPU 4× slower | 56.6 s | 21.2 / 21.4 s |

One laptop (RTX 4050, headless Chrome). The title is up in 0.2–0.6 s. The title's GARAGE pressed at once no longer freezes
17–41 s (`titleload.mjs` passes). THE LOOK: `packbake.mjs` reads both bakes back, old way and new, at four places — never more
than 1 / 255 apart; whole pictures vary no more than the old build's own runs do. The first 20 s of play at a 4× slower CPU
(`firstlook.mjs`): 571 / 605 frames before, 612 / 602 after — it failed its 30 fps mark before and still does.

What's left is the terrain's own shader, ~6 s alone, 11–14 s among the others: FXC hardly runs in parallel (three at once
each take 2–3× as long), so only less to compile helps. Merging its repeated functions was tried: nothing gained, a loop
over the headlight's two calls worse.

## The first seconds again (2026-12-23 — the user, in CrazyGames' Preview: "fps drop at start but it get smooth after")

A first visit on this laptop (release code, 144 Hz): 40–75 fps with 25–118 ms frames for 8 s, then 144. Not our scripts (almost no
long-animation-frame): the GPU process. (1) ~36 HIDDEN programs — the rain's, the night's, the cabin's, the damage's — linked one a
frame from the first frame of play, the places' near models (~100 MB of buffers, 1.5 s in) landing on top; (2) the real
headlights' test 4 s in (15 programs, frames without the limit). Now the hidden are warmed in the LOAD, after what's seen, all at
once, 2.5 s at most (`?hidwarm=` ms, 0 as before), and the lamps' test waits 45 s (`?lampwait=`). Frames over 25 ms in the first
10 s: ~38 → ~10 (first visit), the first load ~1.5–2 s longer, a return ~0.5–1 s. CPU ×4 (`firstlook.mjs`): CONTINUE's first six
seconds 13–18 → 18–28 fps; its 30 fps mark is still failed. Tried, no gain, taken out: the reveal held till eight quick frames.
Left: 4–5 slow frames in the very first second (the longest ~100 ms), three at 4–5 s.
