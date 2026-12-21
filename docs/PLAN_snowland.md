# The snowland at Long Mere — the plan (2026-12-21, not started)

The user: "i need some lowland with some hills in it and it will be bigger than the claymud area, like almost twice";
"go with long mere … also when i go from a normal place to there, i will get some snow flakes like in real life — when
you travel from a desert to a snow place, when you almost reach the snow place some snow fall will come, and some snow on
the ground and on trees and rocks and all"; and before it: "only near, like 100 metres, needs the real snow bending
effect"; "need some roads and trees and a beautiful place".

How the place was chosen: a scan of the whole map in 64 m steps (height, forest, roads from meta.json's lines, water,
slope), scored per 2.5 km area for low ground with some hills, forest, roads, gentle slopes, away from the sea, the marsh
and the valley; the best four photographed from the air and the road. Long Mere won on the look: a green basin, rolling
hills, a lake, spruce with golden aspens and larches, peaks round it.

## 1. The place

**Long Mere's basin, in the outland west of the valley.** The core is about **2.4 × 2.6 km, ~6.2 km²** (Greywater Marsh
is 3.1 km²): x −4550 … −2150, z −1050 … 1550, its outline a ragged polygon, not a box. It stops ~100 m short of the
valley's box (x −2048) so the valley's own ground systems never meet it. Round the core runs a **fringe ~400 m wide**
where the snow comes and goes (§3).

| | |
|---|---|
| height | 115–330 m (10th–90th percentile), mean ~210 m: lowland |
| hills | rolling, 100–200 m of relief; THE GENDARME (734 m) on its north edge and LONE WOLF PEAK (841 m) just past its south: two white peaks over it |
| forest | ~48 % (spruce, golden aspens and larches) |
| roads | ~7.7 km inside, among them the "Long Mere Run" stage |
| water | LONG MERE, r ~200 m at (−3456, 160), level 127.3 m |
| places | ~30 of the Wardens' sites: Ruins of Ember, Ruins of Larkspur, Upper Harrow, temples (the Owl, the Gale), beacons (Sorrel, Nine Wells), standing stones, the Owl Walk, the Needles of First Frost — frozen ruins under snow |
| not in it | no tower, garage, petrol pump or airstrip (Thunder Knob Tower 2.3 km west, Lookout Peak 2.1 km east) |

**Nothing about the ground's shape changes.** No map bake, no `.bin`, no `pack.mjs`, no `events.mjs`: the events'
courses and every height stay as they are. All of it is paint, shaders, particles and the near snow layer.

## 2. The cover: one number for "how much snow is here"

`snowland.ts`: the polygon, and **`cover(x, z)` 0 … 1**: 1 in the core, falling to 0 across the fringe, its edge ragged by
the paint's noise (never a circle on the map). The CPU's copy for the placers, the air, the car and the harnesses; the
GPU's a small R8 texture over the area (~128 × 128 over 3.4 km, ~26 m a texel, bilinear, the noise added per pixel).
Inside the core it is 1 everywhere; buildings' footprints (the Wardens' floors, the camps' interiors) are cut out of it so
no snow lies indoors. `?snowland=0` turns the whole place off (the A/B for everything below).

## 3. Coming in from the green: the approach

What the user described: snow begins before you arrive, as on a real road into the mountains.

| distance to the core | the air | the ground | trees, rocks, ruins |
|---|---|---|---|
| ~700 m out | the first few flakes drifting, the light a touch cooler | nothing | nothing |
| ~400 m out (the fringe's outer edge) | light flurries | first PATCHES: in hollows, on the shady faces, under the trees, at road edges | a dusting on the tops of a few |
| ~200 m out | steady light snow | patches joining, grass thinning to tufts through it | crowns dusted, rock tops capped |
| the core | snowing (§5), the haze white-blue | white everywhere but the roads' packed tracks | laden spruce, white caps on every rock and ruin |

The patches follow the ground: the cover's noise thresholded against `cover`, helped by slope facing away from the sun,
hollows (the height under its smoothed height), the forest's shade and road shoulders (snow ploughed aside). The flakes'
density and the light follow the camera's distance to the core, eased over ~10 s so a quick drive in never pops.
Leaving does the same in reverse.

## 4. The look (all painted, baked where it can be: no new frame cost anywhere but the near snow)

- **The ground** (`Terrain.ts` groundPaint, `paint.ts` — the ground cache bakes it, so the far land costs nothing): the
  SNOW colour by `cover` and the patches, a soft blue in the shade, a faint sparkle. **The roads** stay readable: packed,
  grey-white, two darker wheel tracks, ploughed banks either side. The existing EARLY SNOW (`uSnowAt`, Whitecrown) is left
  as it is.
- **The grass** (`Grass.ts`): no blades where the snow is whole; in the fringe thinner, its tips dusted. The grass's bake
  already reads `snowFall` — the cover joins it.
- **Trees** (`Trees.ts`, their impostors too): snow on what faces up — the spruce's tiers laden white, the aspens and
  larches dusted (keep their gold? §10). One texture read per vertex from the cover, a mix in the fragment.
- **Bushes, flowers**: bushes capped; no flowers in the core.
- **Rocks, crags, boulders** (`Rocks.ts`): white caps by up-facing normal — `uCragSnow` already does it for the early
  snow; it takes the cover too.
- **The Wardens' ruins, stones, beacons, the props**: a top-facing snow layer in the shared kit material (`assetMat`,
  the landmarks' shader). One GLSL chunk (`SNOWCAP_GLSL`) for all of them, and **every material that shares a shader sets
  its uniforms** (memory `gfx-uniform-leak`: an unset uniform keeps the last draw's value).
- **Long Mere frozen**: the water's sheet becomes ice there (white-blue, matte, cracks, snow drifted on it, open dark water
  near an inflow). Whether a car can drive on it is the user's decision (§10).
- **The map and minimap** (`Chart.ts`): the area white, as the early snow is.

## 5. The air and the snowfall

- **Its own air**, as Greywater Marsh has its own (`Atmosphere.blendMarsh`, marshK): inside, a colder light, a whiter
  haze, softer shadows, eased by the camera's cover. Client-only, blended on the world's weather: **nothing on the wire,
  no server change** (the marsh's way).
- **Snowfall** (`Snowfall.ts`, like `Rain.ts`): flakes in a box that follows the camera, wrapped in the vertex shader (no
  CPU per flake), drifting and swaying, ONE instanced draw; LOW ~600 … ULTRA ~3 000 flakes; their number from the
  approach (§3) and the weather. Inside it is always snowing a little; when the world rains, it SNOWS harder there
  instead (no rain streaks inside).
- **Snow on the car** (`CarSnow.ts`, built): it settles whenever the car is under this snowfall (today only the start's
  patch triggers it), melts outside; the wipers already clear the glass.

## 6. Driving in it

- **Grip**: a SNOW surface in `VehicleSim` (packed on the roads, loose off them: less grip, more slide, longer braking),
  4×4 and the upgrades counting for more. Numbers in a test (`test:drivetrain`), checked on a drive.
- **The wheels kicking snow**: `Dust.ts` throws white powder instead of dust there.
- **Sound**: the tyres' crunch on snow (and the walker's footsteps), the wind softer (sounds from CC0 sources, `ASSETS.md`).

## 7. The real snow, only within ~100 m

The start's patch (`SnowPatch.ts`) is a fixed 13 m grid on the CPU. A 6 km² place needs it to travel with you, so the
real snow becomes **`SnowNear.ts`, on the GPU**:

- **The marks**: a texture centred on the car (~102 m across, ~5 cm a texel, R16F, scrolled toroidally as the car moves
  — never copied). Each frame the wheels' strokes (the swept capsules of today's `stamp`, with their soft walls and lips)
  are drawn into it as a few small quads; a slow pass lets fresh snow fill them again. Co-op: the other players' cars and
  the companion's press it too, from the poses already on the wire — **no wire change**.
- **The surface**: a grid mesh round the camera raised by the snow's depth (`cover` × its lumpy depth, minus the marks) —
  the same smooth B-spline surface and lighting as today's patch, its edge eased down onto the painted ground so the two
  meet with no seam. **Geometry only near** (where a groove's depth can be seen); **farther, to ~100 m, the marks lit as
  grooves without moving vertices** (normals from the texture); **past ~100 m only the painted snow** (§4).
- **Per tier** (from the user's low-end rule): ULTRA — raised within ~30 m, lit marks to 100 m; MEDIUM — raised within
  ~15 m, lit marks to 60 m; LOW — the painted snow only, no marks (as the patch is on LOW today).
- **Under the car**: the body levels what's higher than it, the wheels sink to packed snow — looks only; the car drives on
  the ground under it.
- **Indoors / under objects**: none (the cover's cut-outs, §2).

## 8. The cost, measured before it's on by default

Every part with its A/B (`?snowland=0`, and each part's own), interleaved, uncapped 1080p, every tier and the phone
profile (`abq.mjs` spots: inside the core, on the fringe, on the frozen lake, from a hill, from the plane at 400 m), and
the drive (`drivetour.mjs` through it):

| part | expected |
|---|---|
| ground, grass, trees, rocks, ruins | ~0: baked into the ground cache or one texture read where they already shade |
| the air | ~0 (uniforms) |
| snowfall | one draw, ~0.05–0.1 ms, only near or in the place |
| the near snow | the marks: a few tiny draws a frame; the surface: one draw near the car — target ≤ today's patch (+0.2 ms filling the screen on ULTRA); LOW: none |
| the CPU | the cover's lookups and the stamps' setup: < 0.05 ms a frame |

The phones (₹15k) must hold 60 fps there. If a part costs, it is cut on that tier, not the look everywhere.

## 9. The order of the work, each step shown and checked before the next

1. **The cover** (`snowland.ts`, the texture, the cut-outs, `?snowland=0`) and a harness: `snowland.mjs` — shots of the
   approach every 100 m along a road in, the core, the lake, from the air; the cover printed along the way.
2. **The white ground, grass and map**, the roads packed. Shown.
3. **Trees, bushes, rocks, the ruins** with their caps (`SNOWCAP_GLSL`, the uniforms on every material). Shown, by day,
   at dusk, at night with the headlights.
4. **The air and the snowfall**, the approach's flakes, snow on the car there. The drive in recorded as frames.
5. **Long Mere frozen** (the look; the ice to drive on if the user wants it).
6. **Driving on snow**: grip, powder, sound — `test:drivetrain` numbers, a drive.
7. **The near snow on the GPU** (`SnowNear.ts`): grooves anywhere in the place, per tier; co-op's other cars pressing it
   (`coopsnow.mjs`: two players, each sees the other's grooves).
8. **The costs** (§8) on every tier and the phone profile; the whole place driven (`drivetour.mjs`); memory (no growth
   over a long drive in and out).
9. Docs (this file's «Built» section, `SNOW.md`, CLAUDE.md), then the commit when the user says.

## 10. The user's decisions (asked before the step that needs each)

1. **The frozen lake**: only a look, or ice you can drive on (slippery)?
2. **How often it snows inside**: always a little with heavier spells (the plan), or only in spells? (Built as the plan has
   it, with blizzards in the world's stormy spells — the user may still change it.)
3. **The roads**: packed grey-white tracks (the plan), or all white?
4. **The aspens and larches**: keep their gold under the snow (the plan), or bare branches?
5. ~~**The start's trial patch** (`SnowPatch.ts`): removed once the snowland is in, or kept?~~ REMOVED (2026-12-21).
6. **A name** for the place on the map (e.g. "Long Mere Snows", "The White Basin").

## Reference: how Over the Hill does its snow (read 2026-12-21)

From the developer's own post ([Xbox Wire, 2026-01-23](https://news.xbox.com/en-us/?p=216347)); the previews say nothing
more on snow:
- its second area has "pockets of early snow at higher elevation" (ours: the early snow round Whitecrown); its last, the
  Mountains, "slippery, icy cliffs", "harsher, snowy climbs" and **"frozen lakes" with fishing shacks**;
- "snow can both obscure the path ahead and change the feel of the ground beneath your tires"; **"as snow accumulates,
  trails may become harder to follow"**;
- the season autumn — "larch and birch trees turning bright amber" (so the gold under our snow fits: decision 4);
- a camp lets you "skip undesirable weather … wait out a storm".

What it suggests for ours (our own models and code, nothing of theirs): Long Mere frozen with a few ICE-FISHING SHACKS on
it (step 5); the packed roads FILLING IN with fresh snow while it snows hard — fainter, the GPS still knows them (step 4);
the gold kept.

## Built so far

**Steps 1–3 (2026-12-21)** — `snowland.ts` (the outline, ~6.1 km², `snowCover` / `snowOutside` on the CPU and in GLSL, an
inner box that skips the outline walk, `snowObj` an object's share, `SNOWCAP_GLSL`), the ground (`Terrain.ts`: white
over the cover in patches across the fringe, the roads packed grey), the grass (none under the snow), the map
(`Chart.ts`), the trees (snow laid along a frond's middle on its top face, tips and undersides green; the broadleaves
dusted, their gold kept; the impostors by their own picture's noise), the rocks and crags, the bushes, the places' and
ruins' material (`Bridges.ts woodMaterial` — never the lamps). `snowland.mjs` (the drive in, the air, the lake, the
map), `abq.mjs` views `snow`, `snowfr`, `snowair`, `snowhigh`.

| ULTRA, uncapped 1080p, 5 reps | snow | `?snowland=0` |
|---|---|---|
| by the lake (`snow`) | 3.58 ms | 3.73 |
| the fringe (`snowfr`) | 4.36 | 4.37 |
| 40 m over the core (`snowair`) | 5.40 | 5.44 |
| 400 m up (`snowhigh`) | 4.44 | 4.42 |
| the start (`spawn`) / a forest in the valley (`forest`) | 5.18 / 4.47 | 5.23 / 4.49 |
| LOW: by the lake / the fringe | 2.16 / 2.19 | 2.15 / 2.17 (noise) |

No cost anywhere (the grass under the snow not drawn pays for the rest). Open from these steps: the lake's grey shore
band (step 5, with the ice).

**Step 4 (2026-12-21, later, on the Windows laptop): the air and the snowfall.** Decision 2 taken as the plan has it
(always a little, heavier spells): the user can change it.

- **The air** (`Atmosphere.blendSnow`): how far in the camera is, `snowland.ts snowAirK(snowOutside)` (1 in the core,
  ~0.45 at 200 m out, ~0.2 at 400, ~0.06 at 700, none past 900), eased over ~10 s. There the sky is heavier
  (`uCloud` ≥ 0.6–0.9) and the haze a cold pale grey at its own brightness, with no golden glow in it. Its own FOG
  (`uSnowFog`, one exp a pixel in the fog every surface has, and the sky — the marsh's way; the look's height haze never
  reads the haze's length, so shortening that did nothing): a light veil in a heavy spell, a whiteout in a blizzard.
  The world's RAIN gives way to snow faster than the snow comes (sleet across the fringe's outer half, all snow from
  ~150 m out), and the ground is less wet. How hard it snows in the core, `snowCore` 0.3 … 1: always a little, its own
  spells a few real minutes each on the world's hour (a co-op room sees the same, no wire change), all of it while the
  world rains. `?snowair=0`: none of the air (no flakes, no snow on the car, no filling roads).
- **The BLIZZARD** (the user, later: "make sure it matches Over the Hill's snow fields" — their reviews: blizzards that
  hide the way and lay "feet of snow", snow layering itself across the land, trails harder to follow): the world's
  stormy spells — its rain, 1–3 min, now and then — come to the snowland as a blizzard (`snowStorm`, `uSnowStorm`): the
  flakes driven sideways at ~9 m/s and falling faster (their drift summed on the CPU, `Snowfall.drift` — velocity × the
  clock would have swept every flake across the box as the wind changed), the fog a whiteout (~85 % gone at 150 m, the
  sky all fog), the roads filling in three times as fast. By day: a lull's light fall (0.3), a spell's steady snow (~0.8,
  12:30–14:30, 18–22, 04–08 …, a few real minutes each), a blizzard.
- **The snowfall** (`Snowfall.ts`): flakes in a 30 × 18 × 30 m box round the camera, the rain's way (wrapped in the vertex
  shader, one instanced draw). They are 2.5–5 cm balls (at 1.5–3.5 cm a fall of thousands hardly showed, white on white),
  fall at ~1 m/s, sway, and drift with the wind. How many show is `uSnow`. They are mostly added light: at night a flake
  lit only by the dim sky had shown as a dark dot. Nearer than ~2 m they fade out (one by the lens was a blurred coin).
  Lit warm in the headlights. LOW 600 … ULTRA 3 000; `?snowfall=0`.
- **The snow on the car**: one keeper for the start's patch and the snowland (`CarSnow.ts carSnowKeep`, fed in `main.ts`),
  laid by how hard it falls where the car stands (`Atmosphere.snowFallAt`): the fringe's light fall lays a little, the
  core's a cover; it melts once out. Not on LOW, not `?carsnow=0`. (`SnowPatch.carSnow` is kept as a getter for
  `carsnow.mjs`.)
- **The packed roads filling in** (`uSnowFill`, `Terrain.ts`): over ~3 min of hard snow (`snowCore` 0.55 → 0.9) fresh snow
  drifts over the tracks, and over ~5 min of lighter snow they come back. It is LIVE after the cached paint, at most a
  third of the way to white (0.82 hid the road whole), and only in the core's inner box (`SL_IN`, faded over its last
  150 m: an outline walk per road pixel in the fringe cost LOW ~0.1 ms). The GPS knows the roads as before.
  `?snowfill=0`.

Checks: `scripts/harness/snowfall.mjs` (the road in, stops 900 → 0 m out: the air, the flakes, the rain, the haze, the
car's snow; 60 s parked in the core, 60 s back out; `NIGHT=1`, `RAIN=1`, `QUICK=1`), `_snowfill.mjs` (a road at fill 0,
0.5, 1), `_snownight.mjs` (the night with the flakes and without), `_snowcpu.mjs` (the CPU a frame).

| the road in, 11:00, the world raining | 898 m out | 646 | 416 | 278 | 150 | 37 | the core |
|---|---|---|---|---|---|---|---|
| the air (`atmos.snow`) | 0 | 0.06 | 0.18 | 0.31 | 0.52 | 0.82 | 1 |
| flakes shown (of 3 000) | 0 | 191 | 539 | 945 | 1 563 | 2 454 | 3 000 |
| the world's rain let through | 1 | 0.94 | 0.82 | 0.69 | 0.48 | 0.18 | 0 |

(That row is from before the rain was made to give way faster: now 1 − 1.6 × the air, all snow by ~150 m out.) In a dry
spell's lull the core's fall is 0.3 (900 flakes). The car parked in the core: its top 62 % covered, 1.8 cm deep after
~2 min, the glass whited; back out, 0.8 cm after a minute.

**The cost** (this Windows laptop, uncapped 1080p, interleaved, 10 reps; the world raining so the fall, the fill and the
car's snow are at their most):
- the flakes: none measurable on ULTRA (3 000 of them: −0.006 ms by the lake, +0.010 in the fringe, `?snowfall=0`);
- the whole air with the car's snow off (`?snowair=0` against it): LOW +0.002 ms by the lake, −0.019 in the fringe; on
  ULTRA the runs swung ±0.5 ms between reps that afternoon — nothing resolvable; to be measured again in step 8 on a
  steadier machine (the Mac), with the blizzard's fog (added after these runs: one exp a pixel while it shows, the
  marsh's term);
- the CPU: the air ~0.003 ms a frame; the snow on the car 0.05–0.07 ms a frame on average with steps up to ~1.5 ms, the
  whole time you are in the place (CarSnow's own, accepted with it — off on LOW): step 8 on the phone profile.

**The tyres' dust** (found making the preview video): the snowland's roads threw the dirt's brown dust — now white
powder, more off the deep snow than the packed road (`Dust.ts`, by `snowCover` where the tyre rolls).

**The start's trial patch REMOVED** (decision 5 — the user: "remove the snow in the starting location which we added for
testing"): `SnowPatch.ts`, `snowpatch.mjs`, `snowgroove.mjs` deleted (in git at c3fdb54 — step 7's grooves start from
its `stamp`); `carsnow.mjs` now puts the car in the snowland's core.
