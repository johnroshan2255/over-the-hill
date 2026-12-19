# The roads re-routed over the hills (2026-12-18)

The user, after the valley's rolling ground went in: "the terrain is now really good … the only problem is road. almost
all the road and bridges we created is on the flat terrain not the side of bumpy hill … remove current road then redo a
proper connected roads … also make some road with different texture and color based on the place, like rocky golden road
and normal."

## What was done

1. **The ground as the game shapes it, dumped** (`scratchpad dump.mjs`, a headless game): heights every 8 m over the whole
   map (the load's rolls, knolls, sculpt, sea and marsh in them), water / rock / rim flags, every landmark and outland
   place, the bridges, the lines the load adds (joins, shelf roads).
2. **`scripts/oth/reroute.mjs DUMP_DIR`**: every line of `meta.json` (the valley's 68 tracks, the outland's 69 roads) laid
   again BETWEEN THE POINTS EVERYTHING HANGS ON, which stay exactly where they were:
   - each line's ends; any point within 16 m of another line (junctions, crossings, the load's joins and shelf roads);
   - 70 m round each bridge; the places, towers, pumps, shops and outland places it serves (r + 45 m);
   - fords (water within ~24 m).
   Between them an A* on the 8 m grid within a corridor (0.4 × the stretch's length, 100–380 m) that PREFERS THE
   HILLSIDES: flat ground (< 0.025) costs ×2.6, a side slope of 0.06–0.18 is cheapest, steeper dearer and shut past 0.34
   (the outland's ground is an 8 m grid: no level bed can be cut across a steeper slope), rock +2.5, a grade over 13 %
   along the way costs steeply and over 22 % a step is shut; water, the map's rim and every place's and Wardens' site's
   ground shut; another road within 24 m costs (no merging). The path is rounded (Chaikin × 3), resampled every ~4 m and
   relaxed (40 Laplacian passes, the ends held, never into water or a place); sharp reversals taken out. The originals
   are kept in `meta.trailsOrig` (a re-run starts from them); `meta.trailsRerouted` marks it. 161 stretches re-routed
   (110 km → 108 km of the 170 km), 11 kept (no way found).
3. **At load** (`mapPrep.ts`, the prep cache keyed on it — `rr:`):
   - `trailRaster`: the valley's tracks' 2 m raster made from the new lines (trail.bin's are the old ones);
   - `eraseOldBeds`: where a road ran and none runs now, its graded strip and banks eased into the land (its blur);
   - `gradeNewRoads`: each line's profile the ground under it smoothed (±12 m, twice — no grade hold: a hold made two
     lines meeting at a point disagree by metres); every sample's bed stamped (its half width + 1 m, eased out over
     2.5 × its cut or fill, ≥ 7 m); a cell's height the nearest sample's, blended (σ 4 m) with every sample within 3 m of
     that height — one bed where two lines share a stretch or meet, never a mound between a road on a cliff's top and one
     at its foot; the box's grid past its edge read from the far grid; never near a bridge. `?reroute=0` the A/B;
   - the outland's sculpt holds 6 m each side of a road (was 14, eased over 30): the rolls come up to the shoulder.
4. **The old roads' walls** — the Wardens' recorded walls, kerbs and rubble that lined the old roads: any solid of the
   plan that now crosses or stands on a road (any way: tracks, roads, paths), and every piece inside it, taken off
   (`World.ts`; 735 solids on roads → 100, the rest towers and bridge ends where the roads end).
4b. **The ways yield to the other roads** (`ways.ts setLipKeep`, `mapPrep.ts lipKeep`): a shelf road's or a district
   lane's 2.2 m lip ran across a track that now crosses it (by the Old Sawmill), and where a way is built over a road its
   own narrow flat at its own height sat on the road's graded bed; at the bake a way's lip, roughness and whole cut fade
   out within hw + 2 … 9 m of any road that isn't a way — the road's bed rules there.
5. **ROADS BY THE PLACE** (`paint.ts`): a GOLDEN road (warm sandy earth) through the dry gold country, a ROCKY one (cool
   grey gravel, stones bedded thick) where the land is rock, the tan earth elsewhere — by the land and a slow noise, never
   a line; baked with the ground (nothing a frame).

## Measured

- **Where the roads run** (the dumped ground, every road point): on a hillside (side slope > 0.06) 79 % → 90 %, on
  dead-flat ground (< 0.03) 11 % → 5 %, mean side slope 0.19 → 0.22.
- **Driven** (`trackdrive.mjs`, the bot on every line at speed, the game's own physics — flips, stalls, off the line):
  the valley's 67 tracks 13 problems, the old branch's 14; the outland's 71 roads (the file's 69, their joins and the
  sea's cuts — the ways after them are rough by design) 27 at the last run, the old branch 6 on its 69 (no ways, no sea,
  no districts then); a third of them on one coast stretch where a way is built 20–58 m over the ground (4135–4214,
  1010–1110), the rest single spots — OPEN: the next to look at.
- **What was found and fixed on the way**: the bed stepping up to 2 m where two lines meet (the nearest's height → a
  blend); a mound between a road on a cliff's top and one at its foot (the blend kept to samples within 3 m); a 60 m
  bank from the grade hold on an old steep road (no hold); the box's grid read clamped past its edge; the bends of the
  8 m search (relaxed); the ways yielding to the roads; the Wardens' walls and the ways' lips across the new roads (taken off / faded); the routes on
  side slopes the 8 m grid can't bench (shut past 0.34); the outland's bed a node wide each side.
- **The frame rate** (`drivetour.mjs SET=tracks`, every valley track driven at speed with the profiler, this laptop,
  ULTRA): 62 tracks, 34.8 km at 40–65 km/h — p50 3.4–4.4 ms (~250–290 fps), p99 5.3–7.4 ms; 12 frames over 25 ms in 39
  minutes (worst 45 ms), each the draw's and the scene walk's own (`d.draw`, `updateMatrixWorld`), none the roads'.
- **Shots**: `roadg` (a golden road on a hillside in the gold country), the rocky grey road up Lookout Peak, the earth
  road by a stream near the user's saved spot (Fork Lookout).

## To re-run

`node scripts/oth/reroute.mjs <dir>` with a fresh dump (meta.json's `trailsOrig` keeps the originals), then
`node scripts/oth/events.mjs`, `cargo test`, `roadcheck.mjs`, `trackdrive.mjs` (valley and `SET=outland`).

## 2026-12-19 — GRASS BACK OVER THE ROADS IN PATCHES

The user: "the roads are all continuous, no grass on them, as if hardened by a lot of travel — change that"; five ways
mocked up in Blender (`~/Downloads/road-review`), the pick: "grass patches is good, but not in all places: places with more
forest add patches, places near water make it normal; no sudden change, a gradual one"; then "the patches are there but no
grass in them".

- `paint.ts roadGrassBack(m, p, trail)` — 0 the road bare … 1 grass: the forest mask (A) brings it, the wet mask (B) keeps
  it off by the water, the amount from both — fewer and smaller patches at the forest's thin edge, about half the road
  deep in it, eased in and out along a road over tens of metres. The patches a few metres across (the paint's soft blotch
  noise R / G at 13 m and 3.7 m — not B, the brush strokes: bands), more off the wheels' lines than on them.
- `groundPaint` — the road's earth taken off where it says grass (`g.trail`): the field's paint shows; the bake's, nothing
  a frame.
- `Grass.ts` — the same function: blades grow in a patch (`onTrack`), and nearly full height there (`approach` — the
  road's edge rule had cut them to a tenth).
- `?roadgrass=0` — none (the A/B).

Checked by shots at a deep-forest road, a forest's edge, an open forest-mask road and by water (before / after). NOT
measured: the frame A/B — the paint is baked; the grass bake reads the function only on a road.
