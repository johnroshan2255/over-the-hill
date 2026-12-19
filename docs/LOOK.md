# The look (branch `look-haze`, 2026-11-13)

The user's painted frames (two Gemini paint-overs of our own screenshots — a fort and a forest track at golden hour):
warm golden light, a haze that swallows the middle distance, rich brown-olive darks, brown dirt tracks, and ruins that
are *dressed* — laid stone, moss and ivy, rubble, burned timbers, a camp, watchtowers. "No real fog, a fog-like
filter"; "we see far and it's empty — hide it"; "in PC good details, in phones reduce it".

`?look=0` turns all of it off (the A/B). Every part is in the shaders the world already runs or in instanced draws.

| part | where | what | tiers |
|---|---|---|---|
| **height haze** | `Atmosphere.ts` `hazeAmount`, `uHaze`, `mistFloor` (main.ts) | exponential height fog: clear ~35 m, ½ gone at ~300 m on the low ground, ~90 % by 1 km, thinner on ridges (peaks stay as silhouettes); its floor the low ground round the camera, eased. `?hz=` density | all |
| **haze colour** | `fogColorK`, `uHazeSun` | gold toward a low sun, a darker amber in the middle distance, peach-lilac far off; the sky's low band matches | all |
| **grade** | `gfx/material.ts` `othGrade` (inside the tone map — no pass) | greens → olive, +sat, a soft S, brown shadows lifted, gold highlights; warmth and S fade at night (`uOthWarm`). `?grade=` | all |
| **vignette** | `Glow.ts` (CSS) | deeper, warm brown | all |
| **tracks** | `paint.ts` `OTH_LOOK` (`TRAIL_LOOK`), `Terrain.ts` | mid-brown earth, deep dark ruts, a dry crown with grass tufts; the rock relief on the earth (0.55) and on the paving | relief: HIGH / ULTRA |
| **masonry** | `Bridges.ts` `masonry`, `SURF.masonry` | the Wardens' walls, towers, arches, house walls and the meadow ruins: courses of blocks, chipped joints, bevels, a tone each, moss on tops and in joints; the rock relief over it; ivy curtains and rain grime | relief, ivy, grime: HIGH / ULTRA |
| **ruin dressing** | `Wardens.ts` KIT `rubble bricks timber crate barrel camp watch`, `D` / `strew` | every fort: rubble along the walls and fallen outside, the houses' charred timbers, bricks, a CAMP inside the gate (Landmarks.campKit; its fire, smoke, lantern and light in Props via `plan.fires`; its ground cleared of tall grass), crates and barrels, two timber watchtowers. Towns: rubble, bricks, timbers. Own seed per site (names and shapes unchanged) | the small pieces: ULTRA / HIGH all, MEDIUM 60 %, LOW / phones 35 % (`detailKeep`) |
| **ground clutter** | `Clutter.ts` | stumps, mossy fallen logs, ferns, dead branches in the woods; stones in the open and on rock; old fences and stones by the tracks. 16 m cells, own seed, streamed round the camera (ULTRA 150 m … phones 80 m), never on a way, water, a place or a ruin. `?clutter=0` | radius and density by tier |
| **ground mist** | `Mist.ts` | soft cards in the hollows 55–300 m out, wisped by the noise, the haze's colour; strongest at dawn / dusk and after rain. `?mist=0` | 36 / 22 / 10 cards |

### Round 2 (same day) — the forest-track frame, the road's dashes

- **The sun's glow in the haze** (`fogColorK`): a Henyey–Greenstein forward lobe (g 0.6, normalised to 1 at the sun)
  instead of s² / s³ — the corridor toward a low sun a hot gold, the sides a dim brown (the cheap model of Unity's *The
  Blacksmith*: height fog + an HG sun lobe).
- **Fog banks** (`hazeAmount`, `?fogbanks=0`): the density ±30 % in broad drifting patches (~300–700 m), read where the ray
  meets the land, from slow SINES — no fetch. Tried and dropped: a noise read part way along the ray (streaked the
  screen in columns), a fine noise on the land (camouflage paint), any texture read (~0.1 ms on the leaves' overdraw).
  Cost with sines: +0.05 / −0.04 ms (spawn / forest — noise).
- **The road's "ladder of dashes"**: a box track knows its centre line only through a texture whose interpolation
  wobbles ~1 m; the look's narrow crown band and deep narrow ruts broke into blocks at the texel pitch. Now one broad,
  soft band per wheel (±1 m), 14 %; no crown band, no painted tufts.

### Round 3 (same day) — box rocks out, the ground sculpted, broken walls, creepers, the harder colour

- **No box rocks on the hills**: the valley's outcrop blocks on a hillside (> ~17° or on the rock mask) removed after the
  draws (`Rocks.ts`, `outcrop0`); the outland's crag bands and ledges not placed. The stone forests' pillars and the
  off-road zones' boulders stay.
- **The ground sculpted** (`mapPrep.sculptCliffs`, `?cliffs=0`): steep ground (27° → 40°) stepped into STRATA in the
  heights themselves — drawn, physics, shadows, grass all one shape. The box's 2 m grid ~8 m steps (crisp); the world's
  8 m grid ~34 m soft bands at half strength (sharp ones aliased into a sawtooth). Off the tracks (24–44 m), roads
  (18–40 m), water, places; faded out at the grids' seam.
- **The meadows' small ruins** (a lone chimney among low walls — a tall box in a field) gone.
- **The roads' low walls** (`lowWall`): `drywall` / `drywall2` — rough single field stones (jittered hexahedra, a
  weathered grey-brown) in four courses, the top broken in two places, moss cushions on the top course, the fallen
  stones at the foot.
- **Creepers** (`creeper`, `creep`): drapes of 8–11 vines with leaves (green, a few red / orange), over the tops and down
  the faces of the forts', towns' and houses' walls and the low walls; their own seed per wall. Thinned by tier.
- **The harder colour**: the grade's saturation 1.2, its S up to 0.52, the shade's lift halved; the rock's extra sky
  fill a third (deep slate shade — the light only); the haze a little thinner (σ 0.0015) and its far colour a darker
  blue-lilac. `?fogbanks=0` (renamed: `?banks=0` is the roads' banks).
- Cost (ABBA, `look=0` vs on): spawn +0.06 ms, fortGate +0.14, omeadow +0.04.

### Round 4 (same day) — the roads' audit (`scripts/harness/audit.mjs <dir>`)

The audit checks every landmark, Wardens piece and prop against the ground under its whole footprint, and every box
track and outland road (170 km) every 8 m for tilt across the wheels, grade jumps and colliders in the way. It then shoots
a chase-camera tour (~400 stops, one every 450 m, plus each flagged spot) onto captioned contact sheets. Loops run so far:

| loop | floating pieces | landmarks off ground | road flags | fixed after it |
|---|---|---|---|---|
| 1 | 3 536 | 1 (Lookout Peak, 9 m up) | 31 | pieces settled; landmarks settled; tower legs to 9 m down |
| 2 | 2 (stairs, 0.3 m — by design) | 0 | 29 (pre-existing: the same with `?look=0`) | the cliff on track 67 painted as road → rock; the mires' pools mirrored the sky as snow; dry walls' stones stretched into boxes |
| 3 | 2 | 0 | 29 | — |

- **Landmarks settled** (Landmarks.ts `settled`): a place more than 0.8 m off the ground as it is now is set down on it.
- **Wardens pieces settled** (`?wsettle=0`): lowered to the lowest ground under their footprint, and walls grown down.
- **Fences**: not scattered in the open any more; broken runs along every road and track (`Clutter.buildFences`, `?fences=0`).
- **Rock**: its shade fill back to 4/5 (two thirds off showed the terrain shadow's scalloped 4 m edge); stone gets the
  sky fill too; faces over ~60° are always rock (the coarse mask's grass stretched down cliffs as stripes); the track's
  earth stays off them.
- **Dry walls**: stones 0.25–0.55 m (they were 1 m slabs), five courses, both variants used, more gaps; creepers without stems.
- The remaining road flags are the box tracks' own 2–3 m grade changes (drivable) and track 67's narrow shelf against
  its cliff. Both come from the baked heights and are left as they are.

### Round 5 (same day) — four more frames measured: the colour, the track, the stones, the walls, the fort

The user's five frames (the fort, the forest track, **The Moth Stones**, the road to **Ruins of Lanterns**, and our own
Copper Mine track) set beside the game at the same places, 17:20, ULTRA and measured: their
saturation 0.37–0.47 / ours 0.56–0.62; their shade a neutral warm brown (`#19150f`) / ours an olive (`#101006`); their
local contrast 6–9 / ours 2.5–4. What changed:

- **The grade** (`othGrade`): saturation 1.2 → 0.84 in the darks … 1.0 in the lights; the shade's tint a brown that keeps
  its blue. Measured after: saturation 0.32–0.47, shade `#1a170d` (theirs 0.37–0.47, `#19150f`).
- **The meadow** (`paint.ts grassPaint`, `OTH_LOOK`): a MIX — green, a dry olive, a duller tan straw — the dryness broken
  by patches at two scales, a wide blend (it was green OR mustard, a hard seam along the Lanterns road). The blades
  take it.
- **The sky** (`skyColor`): the zenith a deep blue-violet while the sun is low, the gradient steeper; the first stars
  out high up in the golden hour (`Sky.ts`).
- **The trees**: a RIM light on every crown's sunward edge in the golden hour (`Trees.ts RIM` — a few instructions, no
  fetch); the larch and the birch a deeper gold; one spruce in five within 30 m of a track or a road turns birch / aspen
  (a hash picks it: no tree moves, none is added).
- **The tracks** (`paint.ts`, `Terrain.ts surfaceAt`): stones bedded in the earth, drifts of gravel, the wheel bands damp
  in stretches (`trackDamp`) — glossy, the wettest holding a shallow pool in any weather. In the ground cache: baked.
- **The standing stones** (`SURF.megalith`, Bridges.ts): weathered rock — a deep grey, rain streaks, lichen, moss on
  the tops, the rock relief on HIGH / ULTRA; their carved marks worn shallow. Every ring: ivy over the stones and down
  from the lintels, rubble at their feet, a COURT.
- **Courts** (`Grass.setFloors`, a negative half depth): a second rectangle a 48 m cell — the grass there short and
  thin, its edge soft. The rings and the forts' yards.
- **The roads' walls**: in two thirds of the country (160 m cells) DRESSED stone (`kerb` / `kerb2`: big laid blocks, tops broken
  down in steps, their fallen blocks at the foot, bricks and rubble where a stretch is gone); the rest dry field stone.
  Longer runs, shorter gaps, both verges more often. The masonry a step deeper (0.45, was 0.56), its mortar grey.
- **The forts**: the curtain wall 2.6 m thick (was 1.6), broken merlons along its top; a stretch whose ground fell
  away with the sculpted cliffs is a gap with its rubble (it was a sheet grown down the cliff); banners on three towers
  and at the gate, ladders inside, the houses' roofs slate and half fallen in (`slate`), the yard a court. The rubble
  the walls' own tone (it lay on the grass like snow).
- **The lamps**: on from the sun ~12° up (`Atmosphere.sunY`), the pool half strength by daylight; the lit tail lamps'
  red on the track behind.
- **The clutter**: twice the tries in the open, a new mossy `boulder`; the far ranges' steep faces a deeper banded rock.
- **The river's sun glint** capped (under a low sun the lobe lay over half the river in white blocks).

Round 5's cost — by COUNT (1920 × 1080, noon, the commit before → now; `window.__oth.stats()`):

| view | ULTRA draws | ULTRA triangles | LOW draws | LOW triangles |
|---|---|---|---|---|
| spawn | 125 → 128 | 648k → 676k | 127 → 130 | 311k → 312k |
| forest | 105 → 106 | 941k → 968k | 92 → 93 | 356k → 361k |
| omeadow | 90 → 96 | 1072k → 1087k | 84 → 88 | 546k → 557k |
| town | 76 → 80 | 1002k → 1024k | 71 → 74 | 352k → 321k |
| a fort from over its corner | 94 → 100 | 812k → 812k | 89 → 98 | 313k → 338k |
| The Moth Stones | 79 → 84 | 894k → 1043k | 73 → 79 | 247k → 290k |
| a walled road | 63 → 69 | 1026k → 1149k | 67 → 70 | 384k → 376k |

The frame time is NOT measured: the interleaved A/B (`abq.mjs "port=5201|"`, the commit before served from a worktree)
gave readings from 2 to 18 ms for one variant on one view — the laptop was busy with other work the whole session. To
be run again on a quiet machine, and on a phone. What the counts say: a dry wall is ~1 000 triangles a piece and the
longer runs added them — hence two thirds of the walls dressed (~170 a piece); the rings' rise is their ivy and rubble.
The shader work added: the trees' rim (a few instructions a fragment), the megalith's four reads on the standing
stones only, the track's stones and damp (in the ground cache — baked), the sky's zenith (none to speak of).

Not done in round 5 (round 6 did the first two): the track does not run THROUGH the Moth Stones (the roads are baked);
the far peaks are still smooth (their shape is the height data); the frames' photographic light — bounce, contact
shadows, every leaf its own — is beyond a flat-shaded frame at 60 fps on the phones.

### Round 6 (same day) — the fog matched, and round 5's "not done" list

- **The ground mist** (`uHazeLow`, `hazeAmountL`, `?gm=` its density, `?gm=0` off): a second, SHALLOW layer of the
  height fog (~11 m) on its own floor — the low ground within 180 m of the camera (`Atmosphere.mistFloorLow`, eased) —
  so a bank lies where you are, the trees' feet in it and their tops clear; whole from the sun ~7° up through the
  dusk, a third by night, a sixth at noon, more in rain. It GLOWS gold toward the sun (`applyAtmos`: the sun's tint in
  it, not the far haze's pink). Two `exp` a fragment, no fetch, no pass.
- **The peaks** (`mapPrep.sculptPeaks`, `?peaks=0`): the world's grid above ~560 m (whole by ~840 m) takes a ridged
  noise at three scales — arêtes, teeth, gullies (+85 / −45 m, more above 840 m); off the roads, the places, the box;
  the bare summits sculpted to within 25 m of their top. The land, shadows and physics are one shape.
- **Trodden ground** (`Wardens.trod`, `Grass.setFloors` — a negative half WIDTH is a PATH; `Terrain.trodAt`, `GC_BAKE`):
  a path from the road to every ring of stones within 85 m, and from a fort's camp out through its gate to the road;
  the courts worn in patches. The blades are thinned by the grid; the EARTH is painted in the ground cache's bake only
  (a few texel fetches a baked texel, nothing a frame) — a tier without the cache gets the worn grass, not the earth.
- **The forts**: wooden gate LEAVES in the arch, swung open (`gate`); a timber HOARDING round three towers' heads
  (`hoard`) with a ladder up from the yard; a FINGERPOST where a path leaves the road (`fingerpost`).
- **Hides** along the roads: a small watchtower every ~900 m, 9–14 m off the edge.
- **The grass** blade by blade: the blades' tones twice as far apart, one in five in shade, darker roots, lighter tips.
- **The rapids' foam**: its edge softer, never solid (under a low sun: hard white blocks). The masonry 0.5 (0.45 sent
  the lakes' slate region near black).

Counts after round 6 (ULTRA / LOW triangles; the commit before round 5 in brackets): spawn 676k (648k) / 312k (311k) ·
forest 968k (941k) / 361k (356k) · omeadow 1090k (1072k) / 551k (546k) · town 1025k (1002k) / 318k (352k) · a fort 816k
(812k) / 339k (313k) · The Moth Stones 1044k (894k) / 288k (247k) · a walled road 1144k (1026k) / 371k (384k). Draws
+3 … +8. The frame time is still to be measured on a quiet machine and a phone.

Left as it is: the car's colour (the frames' dark grey is a PAINT the player picks — `settings.paint`, the garage);
the frames' photographic light. Local contrast measured 2.9–6.6 (theirs 6–9).

### Round 7 (same day) — the user's checks: the stones, the zigzag, the day's light, the cost

- **No loose stones**: the clutter's `stones` and `boulder` are not placed ("all the game has that with the same shape").
- **No strata**: `sculptCliffs` is OFF (`?cliffs=1` brings it back) — its wandering bands were the "m" / zigzag on every
  rocky rise, on both grids; the high faces' painted beds gone too. `sculptPeaks` (ridges, no bands) stays.
- **The day, hour by hour** (three views × ten hours, clipped and black pixels counted): a fort's walls in their own
  shade at noon were near black — the laid stone's sky fill 0.8 (was 0.35); toward a low sun 11 % of a frame sat at
  252+ (the same in the commit before) — the sun's glow 45 % less while it is low, the grade's highlights gold by
  taking green and blue down, never red up: 8 %, the sun's own disc and halo. Night and the hour before dawn are dark
  (7–35 % of the pixels under 6 / 255) but lit by the lamps; left as they are.
- **The trees' far images**: no border found in the two views cropped ×3 against the commit before (the larch's and
  the birch's new gold is in the impostors' bake as in the near trees: one `treeAlbedo`).
- **No water on the road**: round 5's standing pools and wet gloss in the wheel lines are gone (the damp stretches stay
  as darker earth; the mires' mud keeps its pools). **Far ruins simpler** and **the reaches in under the haze**
  (`LOOK_REACH` 0.75, `?lreach=1` the A/B): `docs/PERF.md`.
- **The cost**: `docs/PERF.md`, 2026-11-13 — the look is 0.3–0.8 ms a frame and the PC is at 404–476 fps with it
  (478–623 without); this table below is NOT to be trusted.

### Round 8 (same day) — the bare band, the banks' "m m m"

- **A bare band across the outland** (`Grass.ts` field bake): the boulders' footprint and the water's owner map cover
  the box only; read past it (clamp to edge) their rim texel ran on outward — a boulder on the box's south rim left a
  ~36 m strip with no grass straight across the outland (x −318 … −284, 400 m west of the Temple of the Far Bells).
  Read inside the box only now. Cost: one multiply in the bake.
- **The banks' "m m m"** (`mapPrep.softenCreases`, `?soften=0` the A/B): the box's height grid carries the tracks'
  cut / fill banks and the knolls' steps as one-sample creases (3–6 m between two 2 m samples); drawn on the grid and
  lit from its normals, a crease at an angle to the grid was a staircase of facets down every bank (`?tcut=relief`
  left it — not the paint). Where a sample stands off its 8 neighbours' mean by 0.35 m (whole by 0.9 m) its height is
  eased toward the 5 × 5 binomial mean, twice, ≤ 2.5 m — off the track beds (hw + 1 … hw + 6 m), the water (12 … 30 m)
  and the places; not the desert. 16.5 % of the box's samples move, 0.6 m on average; the great cliff's legs and
  risers keep their shape. Cost: +~170 ms on the map's 4.9 s preparation (the loader's worker, once — measured
  interleaved, 3 + 3); nothing a frame. The distance fields are computed once now (they were twice with `?cliffs=1`).
  The same creases covered the box's rough rock hills: under a low sun a whole hill read as wavy contour lines and
  jagged facets (the user's "lines or patterns or pixelated things", `?soften=0` at 17:20 from 160 m) — smooth with
  it. The outland's 8 m grid has far fewer (1.45 % of samples over 2 m — a gentle bend at 8 m): left as it is.
- **Two greys on the rock, a scalloped seam between** (`Terrain.ts`, the ground cache's switch): ground gentler than
  `GC_STEEP` is read from the cache, steeper is painted live — and only the cache carried the small shapes' light
  (`s.shape`: a hollow darkened by up to a fifth). A bank's foot is a hollow: the cached lower slope a shade darker
  than the live face over it, the seam on the steepness contour, wandering in scallops (`?gcache=0` showed one grey).
  The shapes' light now fades out over the last 0.15 of steepness before the switch: the two meet as one. Cost: one
  smoothstep a cached pixel.
- **The stream roads' stone walls thinned** (`mapPrep.wallStoneKept` / `wallsToRock`, `Rocks.ts`; `?walls=1` the
  A/B): scenery.mjs's big pale boulders shoulder to shoulder up the stream roads' banks — 145 of the 729 stand now
  (by a hash of where each is; the big ones a little likelier); where one is gone the bank is rock in the mask, a
  ragged patch a little wider than the stone (the rock's paint and relief, no grass or tree). Each stone still draws
  its numbers: no other stone moves. Cost: 584 fewer rocks to draw; the patches a few hundred texels at load.
- **The tracks' pale dots, an eighth of them** (`paint.ts`; the user: "now lets say its 100, reduce it to 10-15"): each
  `dotsAt`'s fill measured on the noise — the pebbles 72 % → 9 % of their cells, the stones 87 % → 10 % and 40 % → 5 %,
  the gravel's speckle 8.4 % → 1.2 % of the ground. Seen on a track: ~60 dots in the frame → ~5. Cost: none.

## Cost (ULTRA 1920×1080, uncapped, `abq.mjs "look=0||look=0|"`, ABBA, this laptop)

| view | look=0 | look | Δ |
|---|---|---|---|
| spawn | 2.155 ms | 2.148 ms | −0.01 (noise) |
| forest | 1.923 | 1.875 | −0.05 (noise) |
| omeadow | 1.667 | 1.711 | +0.04 |
| pavedRuin | 1.785 | 1.829 | +0.04 |
| fortGate (walls fill the frame — the worst case) | 1.55 | 1.77 | **+0.22** — the masonry's relief; still ~560 fps |

Not measured yet: a real phone (the LOW tier renders correctly headless — no relief, no ivy, the dressing thinned).

## Next

- The forts' grass is waist-high and hides the rubble; the painted fort has shorter grass and a trodden path from the
  gate — a floor-like "short grass" mask for the courts.
- The haze now hides the far land: the tiers' draw distances (trees, rocks, Wardens' reach) can come in on the phones
  with nobody seeing the cut.
- More dressing kinds from the frames: a broken cart, a signpost at the gate, banners on the towers, smoke from the
  burned houses.

## The flowing water as PlayCanvas's water (2026-11-30)

The user: "the waterfall and the water moving animation look bad, but the ponds where the water doesn't move look real
good" — then: "use PlayCanvas water, no extras, no new cost, or less by removing the old". PlayCanvas's own water
(`node_modules/playcanvas/scripts/esm/water.mjs`, its "water" example) on its cheap path is the ponds' recipe: the
movement is in the LIGHT, never the colour — two layers of detail tilt the normal (the second turned and 1.73× finer,
so they never line up), the body's colour by depth, the sky by Fresnel ((1 − N·V)^5), the sun's highlight, FOAM where
the water is shallow (1 − smoothstep(0, foamDepth, depth)) broken up by the same two layers. Its reflection and
refraction cameras and its depth pre-pass are the expensive extras — not taken: our depth is the height grid's.

- **The river and the streams** (`Water.ts`, RAPIDS): that recipe, the two layers scrolling downstream in the ribbon's
  own metres (they bend with the river) at the water's speed — nothing stretched. Foam along the banks, over the
  boulders, and in patches all over where it runs fast (whitewater riding the current). Was: noise stretched 10× along
  the current, slid at full speed and cut into white streaks (a striped sheet on a conveyor), three reads — now two.
- **The waterfalls** (`Falls.ts`, the sheet): shaded as water — its facing from the screen's derivatives (no
  attribute), tilted by the detail; the sky on the clear water by Fresnel (`uSkyHorizon`: a vertical sheet sees its
  horizon); white where air is beaten in, more the further it falls. Its streaks run on the TIME the water has fallen,
  √(2d/g): they crawl over the lip and race lower down (one speed top to bottom read as a belt). Was: three flat
  painted tones with hard steps and a painted bright line. The same two reads.

**Cost** (`abq.mjs "wold=1|"`, the old against the new on one build, interleaved, 1080p uncapped, then the old code
removed): ULTRA falls 3.04 / 2.87 ms (new / old), cascade 2.76 / 2.64, river 2.78 / 2.87, rapids 2.50 / 2.57, lake
2.69 / 2.75; LOW falls 1.98 / 2.05, river 1.84 / 1.72, rapids 1.60 / 1.53 — every difference inside the run-to-run
spread (0.3–0.5 ms within one variant; a second 6-round run had the same variant twice 0.28 ms apart, the river
lower with the new). By the shader: the river one texture read fewer a pixel, the falls the same reads and a few
operations more. Views: `abq.mjs` falls, cascade, river, rapids.

Not changed: the ponds and the lake (they were this already), the falls' foam disc and mist. Seen on the way, not
from this: on the cascade under Eagle Point the bank's sand colour shows through the middle of the sheet.

## The lakeside start (2026-12-04) — its road, outpost and bays (the rocks' scan and its rocky ground: taken out)

The user: "when I start a new game I start from a road, which is too boring — a really good place, the car parked
like a lake side with good lighting … make the time noon … make sure the rocks are the proper rock texture we have"
(their reference: a red SUV on a lake's shore among mossy boulders).

- **The start** (`src/oth/start.ts`, read by `Vehicle.ts startOf`): the valley's new game puts the car on the big
  lake's north shore, west of the Lakeside Shack, ALONG the water (the lake on the left, the beach, the mountains
  across). Facing out over the lake was tried first: W held drove the car under in four seconds; along the shore W held
  takes the shore road. The first objective follows the nearest tower still under fog (Lookout Peak). A map not in
  `START_SPOTS` starts on its first track as before. Round 2, the same day — the user: *"don't make rocks — use the rock
  texture / shader we have and make some place look rocky, remove those rocks; the place must have a road to the main
  road"*, *"put a small tower near me and some wooden things — make it look like something is there"*:
  - the four boulders put at the water's edge are GONE (no rock models added anywhere);
  - **THE SHORE ROAD** (`mapPrep.startGround`): from 9 m behind the car (a turning space) along the shore, bending up
    to the main track's end 38 m north of the shack — Chaikin-smoothed, sampled every 4 m, its profile smoothed, graded
    as the dead ends' joins are (`roadjoin.gradeJoins`) and laid as one of the outland's roads (painted, the grass and
    woods kept off, the GPS routes over it); its end 0.1 m from the track's line;
  - **THE BAYS** (round 3 — the user: *"put me and the others near the tower and camp, in the grass, facing the
    lake"*): four in a row on the flat turf between the shore road and the camp, 4.5 m apart, FACING THE LAKE, their
    noses 2 m short of the road; the ground under them levelled but left grass; the camp off the row's left end, the
    tower at its right end — beside the row, never behind a car (a chase camera stands 6 m back: the first try put
    bay 3's inside the tower's legs). Solo takes the middle-left one (bay 0); co-op docs/MULTIPLAYER.md §16. Facing the
    lake, W held crosses the road and the beach into the water ~20 m off;
  - (ROCKY GROUND — three stepped outcrops lifted inland and painted the terrain's rock — was made here and TAKEN OUT
    the same day at the user's word with the scan below: no rock added at the start; the grey on the steep bank behind
    the camp is the valley's own, as it always was);
  - **AN OUTPOST** (`Wardens.ts`, the Wardens' kit, `START_SPOTS.camp`): a timber watchtower its ladder to the road, a
    camp (tent, fire ring burning, seats, lantern), crates and barrels in two stacks, a fingerpost at the road's head —
    each with its collider, the trees and bushes kept off them, never thinned on a low tier (`always`).
  - **THE SHORE'S MOUNDS** (2026-12-05 — the user marked three stretches on a picture of the start: *"some small
    terrain lifting"*; the first try stood them in the shallows and raised land out of the lake — the user: *"you put
    those bumps on water, I said small bumps on the land"*): seven grassy knolls ON THE LAND behind the beach
    (`START_SPOTS.mounds`, `mapPrep.startMounds`) — a row past the fingerpost (one 10 m across its foot, three small
    ones, 2–2.8 m, on the strip between the shore track and the beach), one west of the camp, two east of the bridge;
    2–4.8 m high. Each a dome ADDED to the ground there (it follows the land's slope), faded out where the ground stands
    under 0.8 m over the lake: the waterline, the beach and the shallows exactly as they were (checked cell by cell
    against `?mounds=0`). Placed by a search: the foot and 2 m round it on ground ≥ 0.5 m over the lake, off the sand,
    ≥ 5.5 m from a road's line and clear of the narrow ways, the outpost, the bays, the bridge and the hill race's start.
    The mask over each a DAMP MEADOW (wet ~0.68 — no blue-grey scree on its slopes, no rock). The placers read the mask
    as it was (`MapData.placeMask`, `meta.keptMask`): nothing else moves. `?mounds=0` the A/B.
- **Noon**: a new game's hour was 12 (main.ts; CONTINUE keeps the journey's hour, `?hour=` over both), a new co-op
  room's too (`backend/src/sky.rs Sky::new`). **2026-12-05: 17:00, GOLDEN HOUR** (the user: *"make it the time where
  we have god rays, like evening or near evening"*) — the sun ~16° up in the west, long warm light; the light shafts
  (`Glow.ts`) show looking west (the start faces the lake, north); dusk ~3 real minutes on. The first spell is clear (240 s), as before.
- **The rocks' scan** — Rock028 on the boulder models, with moss — was built this morning and TAKEN OUT the same day
  (the user: *"the new rock you created today is still in the game — remove that"*; they wanted the rock texture /
  shader we had, not a new one): `Rocks.ts` is as before, the boulders' flat grey.
- Checked: `scratchpad` shots of the start and the boulders at LOW and HIGH (no console errors), `npm test`,
  `cargo test`.

## No flowers painted on the ground (2026-12-04)

The user: *"we have flowers in our game, and we use colour in the ground to show that — remove that."* The wildflowers
are the GRASS's own (Grass.ts: one blade in ~5 in a drift blooms at its top); past where the blades end the terrain used
to sprinkle the drift's colour over the field (`Terrain.ts`, `s.flower` × `flowerColor`) — yellow, white and lilac
speckles across the meadows' far slopes. Removed: `s.flower` is 0 everywhere (the ground cache's slot unused), the
blades unchanged then (their coloured tips went too, later the same day — below). Cheaper if anything (a noise read and a mix gone on the meadows' pixels). Checked: the same view at the
start, before and after (scratchpad `flowers_ab.png`), `tsc`.

## Wildflowers in clumps — tiny-world's (2026-12-04)

The user, on ../tiny-world's flowers: *"if I don't want a meadow, just some, like 5 or 10 — what does it cost?"* … *"okay,
add some, no need to add a lot"* … *"and its culling works like the normal grass's culling"*. `src/oth/Flowers.ts`:
- **The flowers**: tiny-world's three (its `src/world/geometry.ts`) made again, stem and head in one mesh, 1.8× its size
  (its heads stand at its grass's tips, ~0.4 m — ours are taller): DAISY (8 cupped petals, a centre — 62 triangles), CUP
  (a tulip / poppy, both faces — 90), SPIKE (22 florets up a stalk, a lupine — 194); its colours; five kinds and
  colours, one draw each, only those in view drawn. The props' material (lit, shadowed, the haze), no wind sway.
- **Where**: CLUMPS of 5–10 of one kind — one in about three 32 m cells on open grass (more in the grass's wildflower
  drifts), never on a way, rock, water, a place or a ruin; and seven clumps about the start's camp (`start.ts flowers`:
  two in the gaps between the cars' noses — in the first view —, by the road's head, behind the camp, by the tower).
- **Culled as the grass is, and its wind** (round 3 — the user: *"add the same grass culling to the flowers … and the
  same wind effect as the grass"*): on the CPU as `Grass.update` picks tiles — the clumps round the detail's eye within
  the reach, each clump's box against the frustum; on the GPU in the flowers' own vertex shader (`FLOWER_VERT`, through
  `woodMaterial`'s `own` — the props' light and colour kept), with the grass's own uniforms (`uLodPos`, `uThin`, the
  reach, the car box): the lens's thinning, the grass's RANK CULL (kept as its share 1 / (1 + (d/9)^1.5), counted from
  10 m), none past the reach, shrinking over its last fifth, none in the car's footprint — dropped before any other work;
  and Grass.ts's WIND, its lines as they are (the noise, the gusts, the slow wave), bending a flower as a blade of its
  height (t², dipping a little). `?flowers=0`: none.
- **Slimmer and smaller** (the user: *"make the flowers' bodies slimmer and the flowers smaller"*): stems ~1 cm, a
  daisy's head 6.5 cm in radius, a cup's 5.5 cm, a lupine's spike 0.15 wide — their height still the grass's.
- **Cost** (`abq.mjs "|flowers=0" spawn`, 1920×1080 uncapped, interleaved, the Mac): ULTRA +0.010 ms, LOW −0.018 —
  both noise; with the shader's cull and wind: ULTRA +0.010, LOW +0.003 (13 reps) — noise. In view: 1–5 clumps, ≤ ~40 flowers, ≤ ~4 000 triangles. Download: nothing (built in code).
- **As tall as the grass** (the user: *"make sure it has the same height as the grass"*): each flower scaled whole (never
  stretched) to put its head at the grass's tips where it stands — `grassTop`, the grass's height as its field bakes it
  and its blades draw it: the ground's tallness (mask G) × its mounds (the paint noise at 1/23 m), the trees' shade,
  shorter by a way, the small shapes (hollow / crest), × a blade's mean height and droop; clumps not under trees.
- **The old flowers gone** (the user: *"the old flower … the colour on the terrain and the grass tips that change colour
  to a flower — remove that"*): no flower paint on the ground (above), and no FLOWER BLADES (`Grass.ts flower = 0`: a
  blade's top never painted a flower's colour) — the wildflowers are these clumps alone.

## Rock that isn't flat, no plants on it, buildings that aren't paper (2026-12-06)

The user, on two frames: a grey patch of rock seen from above — *"flat rock texture/shader, it must have a heightmap,
must not be flat, also never grow plants on that"* — and a wall in the rain — *"the rock pillars and buildings, it's
actually a paper showing nothing inside; make sure it looks real, properly rotated, so even if it's empty inside, from
outside it will look real"*.

- **The rock RAISED** (`mapPrep.ts rockOutcrops`, after `isleGround`, before the water's reconcile): where the mask says
  rock (R ≥ 0.25, full by 0.7) the valley's ground is lifted into OUTCROPS — stepped slabs (0.45 m courses) up to
  ~2.2 m, ridged noise at 9.5 m and 4.1 m over a swell at 23 m. Kept off: steep ground (it's a face already), the tracks
  (their half-width + 2 … + 9 m), the shores (8 … 20 m from a river), the landmarks' pads (+ 6 m, eased over 14), the
  repair shops (40 m), the bridges' ends (14 m), the start's road and pad (16 m), the island's box (+ 20 m). Written into
  the inner grid (2 m) before the normals; the physics reads the same grid. The prep's cache key includes it.
  `?outcrops=0`: the old ground (the A/B); `?prepcache=0`: the prep run again, the cache not read.
- **… AND THE OUTLAND'S** (2026-12-08 — the user: "the same method in all the game"): the same shape, the same noise,
  out there as a function — its grid is 8 m — added wherever the ground is read (`src/oth/ocrop.ts`: `MapData.height`,
  `terrainHeight`, the normal), weighted by the rock in the world grid's B (the knolls' caps, the slope's rock 25–40°);
  none by a road, a narrow way or a place, the Wardens' plan as it was. `?ocrop=0` the A/B. docs/REST.md (2026-12-08).
- **The rock's look KEPT AS IT WAS** (the same day, the user: "what i asked … was a flat ground with rock texture, so i
  want it to be not flat … not to change how it looks"): a broad slab-and-fissure relief added to the rock's shader
  (`rockBroad`) was taken out again — the height is the GROUND's (the outcrops above), the shader the one from before.
  Of the valley's flat painted rock (242 930 cells of the inner grid) 91 % is raised 0.3 m or more; the rest eased
  out at an outcrop's edge (3.6 %), at the box's rim (2.4 %), beside the tracks — kept flat so they stay drivable
  (2.4 %) —, by the rivers, bridges, shops and places (0.5 %). The outcrops' cost: 0 … +0.23 ms (noise — more ground
  pixels in view, no more draws).
- **NO PLANTS ON ROCK** (`MapData.ts ROCK_BARE = 0.22`): the paint shows rock from a mask of ~0.22 (`paint.ts`: 0.42 ±
  0.2 of noise); the placers stopped at 0.3–0.6 — ferns, bushes and trees stood on bare grey. One threshold now, in every
  placer: Trees, Bushes (and their outland checks), Groves, Flowers, Clutter. The woods' layout moved where it touched
  rock; both co-op screens run the same code (the trees' wire names agree — `outnear.mjs`).
- **THE REPAIR SHOPS' WALLS** (`Locations.ts shop`): every corrugated sheet's side vector pointed into the shop — all
  its ribs were inside, and from the apron each wall was one flat slab of paint. Now outward by the wall's own middle,
  ribs on both faces (staggered, as a corrugated sheet is), steel corner posts, a concrete plinth round the foot; the
  lamps on arms back to the wall (they hung in the air).
- **THE STONE RUINS** (`places.py stone_ruin` — Miller's and Stonewall): a wall section was ONE n-gon a face, its stepped
  skyline non-convex — the exporter fanned it into long triangles, the occlusion bake smeared black to white across
  them. Now a closed GRID (a column every 0.5 m, a row every course), and on both faces FIELDSTONE laid in courses
  (rows 0.16–0.26 m, stones 0.24–0.62 m, 2.5–7 cm proud of a darker core, each its own grey, tipped a little) — the flat
  look has no textures (`Pieces.ts FLAT_MAP`), so the stones are geometry, flat-shaded. 7.3k → 27k triangles near; the
  far LOD (past 70 m) 2.1k. Their stones draw from their own dice: no other building moved.
- **INSIDE OUT — the paper itself.** `assetkit.box` wound its faces outward for a LEFT-handed basis only (a wall's
  a, n, Z); with the default x, y, z every face pointed in. The game draws one side, so from outside such a box shows
  its far inner faces — an open box of paper: ~7 700 of the places' boxes (plinths, chimneys, frames, trims, steps,
  gable stones, porches), and every `assetkit.tube` (wheels, barrels, lamps, pipes — each ring runs clockwise about its
  own direction) — and the occlusion bake saw their insides and darkened them. In the game: 11 544 closed pieces,
  9 170 m², inside out → 5 pieces, 11 m² (`sheets.mjs`; what's left is two-faced panels the volume test can't judge).
  Fixed at the source (`assetkit.box` turns its faces when the basis is right-handed, `tube` always; `places.py prism`
  too): places.glb, kit.glb (the co-op building kit — 1 362 pieces), trailer.glb rebuilt. Left: gather.glb's 7 small
  pieces (3.2 m² — the tools' handles, the pipe; `gather_assets.py` fixed, its scans not on this machine to rebuild).
- **CRISP EDGES, THE OCCLUSION NEAR WHAT SHADES IT** (places.py): a box's corners are shared, so smoothed every face was
  shaded light to dark across it — boards and frames soft as paper; now smooth only under 40° (`set_sharp_from_angle`:
  wheels and logs stay round). The occlusion is baked into the corners — a board 2.6 m tall went from light at its top
  to black at its foot, whole walls smeared dark downward; edges over 1.2 m are cut every ~0.8 m before the bake
  (`AOCUT=0`: as before). Near triangles 1.5–2× (the Hollow House 28k → 44k); the far LODs ~1–2k.
- **Tools**: `scripts/harness/sheets.mjs` — every drawn mesh split into pieces; an OPEN piece ≤ 3 cm thick and ≥ 0.25 m²
  is a SHEET (paper), and a CLOSED piece wound inward is INSIDE OUT — listed by area and the nearest place (`DETAIL=<place>`:
  each piece's size, colour, volume). `scripts/harness/insideout.mjs <file.glb …>` — the same for a model, offline.

## The dirt as dirt, the rain not a sheet (2026-12-09)
The user: "make the dirt place have a dirt shader / texture like we have the rock … also the rain water on the ground —
now dirt and rain on the ground are like a plane sheet". Before: the tracks' earth was flat paint, with the ROCK's
creases borrowed at 55 % within ~30–90 m. The rain's puddles were flat dark decals with smooth edges, and the wet
earth one even darker sheet.

- **THE SOIL'S RELIEF** (`src/oth/dirtRelief.ts`, called from `Terrain.ts` beside `rockRelief`), on the tracks, the
  roads and the Wardens' worn paths and yards. Their earth now counts as `s.trail`, in the ground cache's bake too.
  - What it draws: packed earth's soft swells (~1.3 m), and stones 5–10 cm bedded in it, big and small, here and there,
    paler and greyer (the paint noise's Worley cells, A). A fine grit and, in the dry, hairline cracks, read once a
    pixel as shading only. The light changes; the earth keeps its paint.
  - Limits: one projection from above, faded out on banks over ~37° (nothing stretched). The stones fade out before
    they shrink to a few pixels, else only their shaded side shows, as a black speck. The whole relief is gone once a
    pixel is ~4 cm of ground.
  - Cost: 4 fetches a pixel where it shows, against the creases' 6 that it replaces. HIGH / ULTRA on PCs only
    (`tier.rockRelief`, as the rock).
  - The noise's channel B (brush strokes, stretched 1:6) is never used: it drew slashes through the earth.
- **THE RAIN ON IT**:
  - The water fills the HOLLOWS first: the edge is ragged round the swells and the stones stand out of it. Where
    there's no relief (far off, phones), one finer noise read breaks the edge.
  - Each puddle is shallow at its edge (the wet bed shows), with a damp darker rim round it.
  - RAIN RINGS on the water while it rains: two layers of hashed cells, each a drop's ring running out and fading,
    ALU only, within ~15 m. Each ring's crest catches the light, because under a grey sky a tilted mirror shows the
    same grey.
  - The wet earth is darker and glossier in its hollows than on its crests.
  - In the dry, the mires' mud pools draw as before.
- **`?dirt=0`**: as before (the creases on the tracks, the flat puddles), the A/B. `scripts/harness/dirtshots.mjs`
  takes the shots, clear and rain, any view.
- **Cost** (`gpuab2.mjs`, `OLD=5210 EXTRA_OLD="dirt=0"`, the GPU's own clock, 4–5 rounds; an A/A run reads
  +0.000–0.001 ms):

  | ULTRA | spawn | mire | oroad | town | a track | a track, looking down |
  |---|---|---|---|---|---|---|
  | dry | +0.010 | +0.022 | +0.017 | +0.001 | +0.010 | +0.012 |
  | rain | +0.020 | +0.033 | — | — | +0.043 | +0.069 (its puddles filling the screen) |

  - The phone profile (`mobile=1`, no relief): spawn and oroad +0.008. Its mire and town jumped between 0.79 and
    1.0 ms within each side's own rounds: noise.
  - What's left at ULTRA (~1–2 % of a frame) is the soil's relief on ground that had none (the Wardens' yards) and a
    touch more than the creases on the tracks.
  - Cut on the way: the stone tint and the wet earth's mix ran on every terrain pixel (+0.02 ms, now only where the
    relief was read). The rim, rings and edge noise ran on the mires' pools in the dry (now only in rain).
  - Tried, no saving: the relief's reach pulled in further; the rings taken out.

## 2026-12-10 — the land from above, the falls, the World Tree's ground
- **No strokes in the field's colour** (the user's aerial frame, lines drawn along "a repeated pattern"): the meadows'
  tones, their green-to-gold line and their patches read the paint's B — brush strokes, fbm stretched 1 : 6, all one
  way: bands kilometres long, every field combed the same way. They read the round fbm (R, G) now (`paint.ts
  grassPaint`, the field's patches). The rock's, scree's and woods' shapes keep B: the CPU's copy of the ground
  (`MapData.outlandMaskAt`) places the trees and rocks by them.
- **Clumps past the blades** ("from the top it looks filled with grass and things — ours a random green colour"):
  `Terrain.ts OTH_TUFTS` (`?tufts=0`) — tufts ~0.5 m, clumps ~1.5 m, tussock patches ~4 m, each shown while it's bigger
  than a pixel or two and gone (its mean, 1) as it shrinks: dark at the foot, light at the rim, a shadow cast away from
  the sun; seed heads and small yellow flowers. From the paint texture's cell channel (A: the distance to the nearest
  of 16² points) — no new texture (the terrain's shader is at WebGPU's 16 a stage). Live, by the true distance past the
  blades' reach. Cost: none measurable.
- **The falls** (`Falls.ts`, `?whitewater=0`, `?fallfoot=0`): the sheet keeps the pond's water; over it WHITE WATER —
  streaks racing down (the time fallen, as its ripples), more the further it's fallen, its torn edges white, a bright
  roll over the lip — lit as the clouds are. The foot's foam disc, rings and three spray puffs ON (they were off),
  lit (not glowing), rising and swaying. +0.008 ms.
- **The World Tree's ground** ("a different vibe and lots of rock near the World Tree — it feels empty"): rock in
  patches from its hold (~147 m) to 480 m (`mapPrep.ts wtrees`, the outland's rock map: outcrops rise, nothing grows),
  roads kept clear; the woods to ~260 m (was 448); a ring of eleven dark standing stones ~175 m out, some fallen
  (`Wonders.ts stoneRing`, `?wtstones=0`); its crown of leaves (`crown`, `?wtcrown=0`) and darker bark.

## 2026-12-10, later — the World Tree as a tree

The user: *"make the World Tree look more realistic, like the other trees … like the big tree in Genshin Impact"*.
`WorldTree.ts` (`?wtree=old` the one before): the wood one smooth mesh — a fluted trunk, seven buttresses running on
as the roots along the land's ridges, twelve gnarled limbs forking into branches and a twig for every leaf mass, bark
ridges in the shader (laid without stretch), moss, the crown's shade on it under a high sun; the crown twelve lobes of
leaf masses (217, each a leaf-textured core under ~6 leaf cards), every mass lit by its own roundness — a light top, a
shaded underside. Two draws, ~39 k triangles (the tree before: ~42 k); the cost level with it (`abq.mjs wtree`,
`wtfar`, `wtair` — docs/REST.md). Not done: its shadow on the ground.

## 2026-12-10, evening — the World Tree's leaves, its grove

The user: *"leaves are just a blob and some normal leaves on it — I need it exactly like leaves … fireflies at night
and different music, some water — make it amazing"*. The crown is leaf SPRAYS all through: its own texture of big
pointed leaves lying over one another (`createGreatLeafTexture`), 13 shingles and 7 fins of it on every mass, a small
dark leafy heart inside; lit and hazed per vertex (level in cost with the tree before). Round it THE GROVE
(`?grove=0`): six spring pools between the roots beside The Root Spring (`mapPrep.grovePools` — dug at load), and at
night fireflies over the glade and the water, gold motes rising round the trunk, each pool's water lit from within
(`Grove.ts` — two additive draws, none by day); the place's own music (`GroveScore.ts`). All of it in docs/REST.md.

## 2026-12-19 — THE GREY BANK (one place, from the user's picture)

The user's picture: a jeep on a dirt track under a wall of big grey low-poly boulders, half sunk in golden grass, the bank's
grass rolling over their tops. ONE such place, on the valley's main track ~1 km east of the knoll's start, where it bends
round the foot of a golden bank above the river (the faces' line from (−203, −1031) to (−222, −1102), 80 m).

- `src/oth/bluff.ts` — the layout, pure: the faces' line (the track's points 611–631 moved 5.2 m to the bank's side),
  the wall's 21 blocks (a front row 2.2–4.3 m of face showing, sunk 42 %, overlapping into one wall; a row of taller
  blocks stepping up behind on most of it), the bushes and stones. Re-route the roads and its `ROAD` is to be measured again.
- `mapPrep.bluffGround` (after `isleGround`) — the bank behind the faces RAISED: just under the front row's top at its
  face, over its back edge (the turf swallows it), up to the back row's tops, eased back into the bank by ~30 m; where no
  block stands (the ends, a gap) it rises over 5 m, never a face the paint takes for rock. The place's mask gold, no
  painted rock.
- `Rocks.ts` — `facetBlock`: a chamfered block hulled, FLAT-shaded (crease 9°), fitted to the unit box; six shapes,
  `FACET0` after the pebbles, in the grid as every rock (culling, near-only hull colliders, the footprint — an oblong
  `bluff` one — the grass's tussocks round them). Their material `OTH_CRAG` + `OTH_FACET`: the crags' grass caps on what
  faces up, MATTE (roughness 0.95, spec 0.02), no crumpled relief, a light grey with a sky fill so a face turned from the
  sun is never black. The stones and pebbles at its foot the same shapes, small. Every other stone on its ground taken off.
- `World.ts` — its bushes at the foot and along the rim.
- `?bluff=0` — none of it (the A/B).

Checked: `scripts/harness/bluffdrive.mjs` — a car at full throttle square at the wall at four points: each stops clean,
its middle 2.1–3.5 m short of the faces' line (its nose at the rock), none climbs or flips, the worst step 1.7 ms. Its
cost (`abq.mjs "|bluff=0" bluff,bluffair,spawn 4`, ULTRA 1080p): at it −0.14 ms (the wall hides the land behind it),
from 40 m over it +0.02 (noise), at the start 0.00. The look on ULTRA and LOW alike. `events.mjs --check` up to date.

### Later that day — THE BOULDERS REDONE (soft edges, real ground over their tops)

The user, in the game: "too sharp … not boxy … just its edges rounded … put the terrain, actual terrain, so grass will grow
there"; a Blender review first (`~/Downloads/grey-bank-review-3`, "this is okay"); then in the game: "must be connected like
the reference", "fewer, wider rocks, different shapes", "wider, more height, no gap", "edges cut with a knife — make them
soft, make it smooth".

- `scripts/oth/greybank.py` (Blender) → `src/oth/greyBankShapes.ts` + `greyBankFt.ts` (generated): FOURTEEN boulders, each
  its own seed and kind (long, chunk, wedge, block) — the hull of 110–160 points on a rounded box, its lower half squarer,
  its own taper / lean / twist, 1–3 flat breaks across its UPPER part only; then SOFTENED — voxel-remeshed, smoothed (every
  edge round, its broad faces near flat), thinned to ~1 700 triangles, shaded smooth below 40°. (A bevel did next to
  nothing: the hull's short edges clamp it.) `greyBankFt.ts`: each one's top front edge, a share of its depth.
- `bluff.ts` — `WALL`: ten along the front, 8–11 m each (drawn × 1.22, overlapping), faces 5.2–6.8 m, in one line; four on
  the bank behind, standing on the front's turf. `poseOf` the one placement both sides read; `turfOver` the ground over a
  block (the review's rule): nothing until 30 % into it, rising INSIDE it to its top + 0.3 m just behind its top front edge,
  then the bank on up at 0.22. Bushes on the turf over the tops, in the seams, at the back row's foot.
- `mapPrep.bluffGround` — the front row's turf node by node from the block standing at that s (never a neighbour's —
  it would bury a face), the back row's over it eased down past its ends at 0.55, back to the bank by 22–38 m.
- `paint.ts` — no grey SCREE in the bank's box (+30 m): its slope rule had turned the steep turf stone grey and grassless.
- `Rocks.ts` — the shapes decoded; the normal by the inverse scale under `OTH_FACET` (they're stretched unevenly); the
  grass's footprint only the face and the bare lip of each top; the pebbles at the foot the cheap smooth ones.
- `gfx/scene.ts` — a new instancing buffer sent at once, even empty: on WebGL2 a mesh with no instance yet at the shaders'
  warm-up kept a vertex array without it and was never drawn after (a whole boulder shape missing).

Checked: `bluffdrive.mjs` (four points, all stopped clean), the look from the track, above and the bank's end
(`bankhide.mjs`-style shots), a phone (Mali-G720: the bank at ~59 fps). NOT measured: the frame A/B (`abq.mjs`) — ~41 k
triangles at the bank, near only.

## 2026-12-19 — THE BLADES: our spruce like theirs

The user's OTH frame beside ours ("what is the diff … do all 4, make our tree like theirs"): theirs a few long smooth
painted BLADES a tier drooping hard, the land seen between them, round a dark trunk to the top, a tree between the camera
and the car broken up in a coarse stipple; ours a closed cone of two fanned, ragged plates a branch, the trunk hidden.

- `treeGeometry.ts BLADE` — one long card a branch (not two plates), fewer tiers (the step 0.8 of a skirt's depth, not
  0.68) and 5–10 branches a tier, each drooping (0.42 → 0.22 up the tree); the trunk up to 0.96 of the height.
- `leafTexture.ts BLADE_TEX` — each frond tile one tapered spear with a slight bow, 1–3 long points swept forward off
  each edge in its outer half, a smooth edge (no ragged noise), dark by the trunk and light to the tip.
- `Trees.ts` — the trunk inside the crown near-black (not the crown's green); the see-through (`seeKeep`) cut in a COARSE
  2 px stipple on every path (its own discard, A2C or not), over a wider band.
- The impostors are baked from the near tree: the far woods follow. `?blade=0` — the spire as it was (the A/B).

Cost (`abq.mjs "|blade=0"`, interleaved): ULTRA 1080p +0.11 / +0.04 / 0.00 ms (spawn / sunwood / hill — the cards fitted
tight round the blades: at first, wider, +0.12 in the woods); the phone profile (medium, CPU 4×) CHEAPER — −1.2 ms at
the spawn, −0.43 in the woods (fewer vertices). Shots: `frontend/blade/`.
