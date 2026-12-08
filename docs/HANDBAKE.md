# The outland hand-baked like the valley (2026-12-08 — branch `outland-handbaked`)

The user, after the outland had been compared with the valley ("why does it look different"): **"do all, and make sure
it's like the valley, like hand-baked … but don't change the huge hills, we still need them — make it hand-baked. Once
done make sure the roads are all connected and drivable, and no new cost and no fps drops."**

## Why the outland looked different
The comparison: the same numbers for both sides, from `scripts/harness/handbaked.mjs` (a jittered grid over the land,
no water, no way), hillshades of 2 km windows at 8 m, and shots side by side (`handshots.mjs`).

- **No erosion and no small shapes.** terrain.py baked the valley: macro shape → droplet erosion (1.6 M drops at 4 m) →
  hummocks (`3.3·fbm(/28) + 1.6·fbm(/11) + 5·fbm(/70)`) and 420 small knolls. outland.py is noise on an 8 m grid and
  nothing after it. Its faces were smooth sheets, and the slope-painted rock lay down a whole face as one grey plane.
- **The outcrops lit over 1 m.** The outland's outcrops (`ocrop.ts`) are the valley's shape as a function. The shader
  took their slope over 1 m, so every 0.45 m ledge and 4 m fissure showed: a rock face covered in squiggly contour
  lines. The valley's are the same shape in its 2 m grid, their normals over 4 m, soft sculpted forms.
- **The small shapes' light was the box's alone.** `shapeLight` lights the bumps, gullies and spurs against the hill's
  normal about 30 m across. Outside the box that hill normal was the pixel's own, so the term was 0 and the outland's
  rock was one flat pale grey. The grass had it already.
- **No boulders.** The outland's rock models had been off since 2026-11-30.

## What was done
1. **THE BAKE — `scripts/oth/handbake.mjs`** (the last of the outland's bakes, after airstrips.mjs; it keeps its source in
   `scripts/oth/.cache/prehand`).
   - The valley's droplet erosion (terrainlib's, ported) on the outland's 8 m grid: 4 M drops, the valley's density.
   - The valley's weights: fine gullies on the steep and the high ground, only the broad shaping on the gentle.
   - The valley's hummocks (`3.3·fbm(/28) + 5·fbm(/70)`; its /11 is under the 8 m grid, and the load adds its own there,
     `roughenOutland`). 3 526 small knolls (4–14 m, 20–60 m across), the valley's density.
   - **The huge hills kept.** The change is clamped softly: gullies up to 40 m on the steep and high ground, fills and
     the gentle ground 14 m. The peaks move by 3 m at most (Whitecrown 1347 → 1347, The Sentinel 1108 → 1107,
     Raven Peak 975 → 972 …).
   - **Held as they were:** the roads (whole to 12 m past their edge, eased out to 34 m — a road's surface is read
     bilinear from samples up to 11 m off its line), the bridges and their ends, the places, the towers and
     landmarks, the lakes, the airstrips, the box and its rim, the land's edge and its walls.
   - Nothing made steeper than 52° where it wasn't (NOTHING STRETCHED).
2. **THE OUTCROPS LIT AS THE VALLEY'S** (`Terrain.ts farNormal`): their slope from three points 4 m apart round the
   pixel, not 1 m. The same three reads as before; the first point's weight is the pixel's own (no extra fetch).
   `?ocropn=1`: as it was.
3. **Tried and taken out again — the user: "how cost increase if we only change the shape … don't do anything other
   than that. Cost must be reduced, not increased."**
   - The small shapes' light in the outland: the hill's normal from the world grid's normals two mips up. It cost
     +0.19 ms a frame on WebGL2 (oair).
   - The outland's boulders back (`Rocks.ts OMODELS`). They cost +0.47 ms on a phone's CPU (oroad, `CPU=4`).
   - Both are as they were: no boulder models out there (`?orockmodels=1` only), and the shape light the box's alone.
     What's left is the SHAPE (the bake, a file) and the outcrops' 4 m normals (the same three reads).
4. **THE OUTCROPS' NORMAL MADE CHEAPER** (later that evening, for the cost). The normal's three heights were three value
   noises, each hashing its own four cell corners. They are now one call (`ocrop.ts ocropH3`): the three points share
   the corners of the cells they fall in, and the next cell's are hashed only when one falls there. That saves
   ~0.05 ms on a screen of rock and gives the same picture (`pixdiff.mjs` at its floor). `?ocn3=0`: the three calls as
   before. The outcrop normal was the dearest work on a rock pixel (0.22 ms on a full screen of it,
   `gpuab2.mjs PARTS`).

## The numbers (handbaked.mjs, `PORT=5210`)
| | valley | outland before | outland after |
|---|---|---|---|
| relief over 12 m (rms) | 137 cm | 99 cm | 122 cm |
| relief over 4 m (rms) | 38 cm | 21 cm | 26 cm — under the 8 m grid |
| a run of rock (mean length) | 107 m | 203 m | 185 m |
| rock, all | 30 % | 52 % | 53 % — the outland is steeper: the huge hills, kept |
| rock under 20° | 13 % | 10 % | 11 % |
| gold of the open ground | 30 % | 28 % | 25 % |

The bake itself, 2 km windows at 8 m (`hs.py` in the session's scratch): the outland's ranges carry the valley's grain
— gullies down every face, hummocks and knolls on the floors — where they were smooth sheets.

## The Wardens' country kept (later that evening — the user: "keep the old sites")
The Wardens' plan (`Wardens.ts planWardens`) is made at load from the ground: the roads, the shores, the mires, the
crags, the narrow ways, the vales. On the new ground it laid **507 sites, not 542, and 402 of the old ids were gone**.
A save keeps the beacons found, the stones read and the vaults opened by those ids. The user chose to keep the old
sites: the same ids, names and places, every save still good.

- **THE PLAN RECORDED** — `public/oth/valley/wardens.pk` (1.81 MB, in the download), the form `src/oth/wardenRec.ts`.
  It holds what ff1e910's game planned on the ground before the hand-bake: 542 sites, 88 298 pieces, 36 357
  colliders, 501 writings, 10 vaults, 58 beacons, 91 alleys and the towns' flat ground. Version 2 also holds the ground
  each piece, collider, site, fire and keystone stood on. `World.ts` fetches it beside the grids. `planWardens` lays it
  as it is, then drops what stands in a narrow way and keeps the outcrops off the towns, as the live plan did. The plan
  is still made live with `?wplan=live`, or with any switch that changes what it lays (`PLAN_SWITCHES`).
  Made by `scripts/oth/wardensrec.mjs` from a worktree of ff1e910 (two hook lines, in its header). **Never record it
  from a newer ground**: that is the very reshuffle it exists to prevent.
- **THE GROUND UNDER IT HELD** — `handbake.mjs` keeps the old ground under every site, piece, collider, flat pad,
  keep and alley, 12 m round each and eased out over 30 m, and under the two hidden vales the plan dresses: 8.5 km²
  in all. `WHOLD=0`: the bake as before.
- **… AND THE STRIPS' WAYS IN** (in the same hold, 52 m either side of each approach line, 2.1 km out from both ends).
  Each strip's glide slope is read from the ground under its approach (`Airstrips.glideSlope`). The hand-bake had
  raised a rise 300 m short of Blackwater Strip: its way in went from 6.7° to 8.2°, and the guide's path put the plane
  into the trees there (`planeland.mjs`). Now every way in has its old slope, and all the landings pass.
  The hold is 10.0 km² in all.
- **WHAT THE LOAD FINDS FROM THE GROUND, PINNED THERE** (written into `meta.outland` by the bake):
  - `valesAt` — the two hidden vales where the old load found them (`mapPrep.carveVales`). Searched again, the new
    ground gave two others.
  - `knollCells` / `knollsAt` — the load's knolls (`sculptKnolls`). In the 10 391 cells whose knoll can reach the held
    ground, the old load's own 4 133 knolls, as they were (`scripts/oth/handbake_knolls.json`, recorded from ff1e910's
    game). Today's road rule (R ≥ 80 m, H ≤ 0.05 R, none where a road climbs over 12 %) is applied to them only where
    it lets a town down whole. Of the 1 714 by a road, 154 are made gentle and 308 left out. The other 1 252 are kept
    as they were: they would move the ground under a piece of the plan by over 4 m (`KNOLL_TOL`), or by over 10 cm
    more at one end of 2 m than the other (`KNOLL_DIFF`, which pulls walls and roofs apart). With the old knolls kept
    whole, 2 km of road had 22–27 % pitches on them; the bot stalled on roads 35 and 61, by towns.
    - Tried: a 0.5 m limit with nothing else: no better. 4 m alone gave clean roads (26 m over 22 %), but it pulled
      313 pairs of touching pieces over 25 cm apart, up to 1.14 m.
  - `secretsAt` — the secret passage the old load cut, cut where it was (`handbake_secrets.json`). The old plan's hall
    stands at its mouth.
  - `wardensAt` — 3 076 circles: no NEW secret passage's gorge cut through the Wardens' country (`paths.ts`). One was,
    straight through a ruined town's lanes.
- **WHERE THE LOAD STILL MOVES THE GROUND** — the roads' grading (`gradeOutlandRoads`) cuts and fills along the roads,
  now to 17 % (it was 19 %). The 8 m grid's bilinear ground added 3–5 % over the 2 m profile, so 19 % left 22–24 %
  bumps on the old knolls; 17 % leaves 32 m of road over 22 % (`roadgrade.mjs`), down from 2 km. Eight passes, or
  an 8 m cap instead of 4 m: no better.
  What stands there moves with the ground: each piece by the change under itself (`coarseHeight` now, against its
  recorded ground). A creeper, a banner or a roof's slates moves by the walling it hangs on: the piece whose footprint
  is nearest, within a metre, kerbs left out.
- **Checked** (`scripts/harness/wardenground.mjs`, :5210 against ff1e910 on :5211):
  - The sites: 542 and 542, every id, name and place the same.
  - The ground under the pieces: the same, except along the graded verges and the knolls made gentle. 8 498 pieces
    stand there (2 358 by over a metre) and moved with their ground; none is left floating or buried (1 mm).
  - Touching pieces moved apart by over 25 cm: 93 of 88 298 (38 at 19 % with the knolls kept whole). These are the ruined dry-stone walls on steep graded
    verges; by eye they look as before (shots of both grounds at (−1449, 3078) and (−3134, −5280)).
  - The vaults, writings and beacons: 10, 501 and 58, the same keystones to the millimetre, and every vault opens.
- **What changed**: the narrow ways are still planned on the ground at load. On the new ground there are 19 paths (22
  before) and 3 shortcuts (4 before), with the one secret passage kept. `roadcheck.mjs`: 114 narrow ways against 118.

## The roads (the user: "connected and drivable")
- **Connected** — `roadcheck.mjs` before and after: no new dead end. Outland roads: 1 end both times (road 82's, on a
  summit — allowed). The box's tracks unchanged (31). The narrow ways and the alleys are planned at load on the
  ground: their ends 14 → 13 and 12 → 7. The joins 8 of 28 both times; roads 4 and 43 not joined both times.
- **Drivable** — `trackdrive.mjs SET=outland`, all 83 lines both ways, on the last commit's ground (a second checkout
  served on :5211) and on this one: every line driven to its end both times. Problems along the way 37 → 36, all but
  one at the same spots. Two bugs found and fixed:
  - **Road 18 stalled on a knoll's crest.** The load's knolls (`mapPrep.sculptKnolls`) are placed by the heights, so the
    bake moved one across road 18's 25 % climb. A knoll may still cross a road (broad and low), but **not one that
    already climbs** — over 12 % on ±40 m.
  - **The connectors flipped the car — an old bug, on both grounds.** Roads 2, 3 and 70–74 run into the box, and the
    valley's own outcrops (`mapPrep.rockOutcrops`, 2026-12-06) kept off the box's tracks only. Their beds were lifted
    into 0.5–0.75 m ledges. They now keep off the outland's roads too.
  - **The box's verge stones in the joined roads — an old bug.** `Rocks.ts` took the box's stones out of the outland's
    roads, but not the verge's list. Roads 72 and 73 stalled and rolled on them; the verge list is now filtered too.
  - **The steep pitches — old, on both grounds (the user: "whiledoing if u found any existing one fix that too").**
    `scripts/harness/roadgrade.mjs` walks every outland road every 2 m and lists each stretch steeper than 22 % over
    8 m (wilds.py laid them for 20 %). The last commit's ground had 8.8 km of them (the worst 79 %). After the bake
    and the fixes above, 3.0 km remained (the worst 50 %). Two causes, each switched off on its own:
    - **The load's knolls** made 220 of the 450 stretches (`?knolls=0` left 229). A knoll reaches 1.35 × its radius,
      but it looked for roads only within 1.15 ×, so a knoll's full flank could stand on a road just past that. It
      looks within 1.4 R + 8 m now. A knoll that meets a road is half as tall as before (0.05 R, ≤ 7.5 % flanks).
    - **The ground itself** made the rest: a 9 m bed on the 8 m grid, the later bakes, the box's ground.
      `mapPrep.gradeOutlandRoads` (at load, after every cut) holds each road's profile to 17 % (19 % until 2026-12-09). The profile is the
      middle of the road's two Lipschitz envelopes (cut from below, fill from above, averaged), so cut and fill
      balance, and it changes by 4 m at most. The ground under the road is shifted by that change, so its cross-fall
      is kept: in full over the bed and the samples a wheel reads, eased out beyond over 2.5 × the change (8 m at
      least). It runs on whichever grid holds the road, and never on a bridge. `?rgrade=0`: as before.
    - **Road 74's ford**: the river's bed (`carveBeds`) cut a 1.9 m bank in 3 m across the road, 27 %. Where a road
      crosses the water with no bridge, each bank's ground at the water's edge stands Δ over the ford's floor. Δ is
      now taken off in full at the edge and less and less up the road, over Δ / 4 % (8 m at least), smoothstepped:
      at most 6 % more than the road's own grade. Δ is measured on each bank on its own and capped at 4 m. Road 74's
      ford now climbs 27.66 → 28.05 m over 4 m. A road only beside the water keeps its ground.
      - Two earlier tries failed. A ramp to every road node near the water also hit road 75, which runs beside a
        stream: 69 %. A fixed 18 % ramp out to 14 m left a 2 m step where it stopped, on the valley's track 65.
      - The valley's own track fords take the same ramp. Track 61 at road 74's ford flipped on the old ground and
        drives clean now; track 65's ford had a 1.4 m step at the water's edge and is smooth now.
    - Result: 1.0 km over 22 %, the worst 24 % (2 m stretches), **nothing over 25 %**.
  - **Road 70's S-bend — old.** A joined road's ground is graded by `roadjoin.gradeJoins`. Where its two legs pass
    within a few metres, a node on both beds took the FIRST leg's height, which left a 0.9 m step in 2 m (41 %, the
    bot ran off there). The nearest leg wins now.
  - **The valley's tracks** (`trackdrive.mjs`, all 134 drives, the old ground on :5211 beside this one): 29 notes →
    25, every track to its end. One new: track 67 reverse, a rock-crawl route along a 6 m ledge between cliffs. The
    bot's car now goes off the ledge 70 m in. The ground there is the same to the centimetre, and no stone was taken
    off it. The track starts on the box's rim, where verge stones were cleared from an outland road. The bot's slightly
    different start meets the ledge differently: chaos on a dangerous ledge, not a new fault. Track 62's turning loop
    on a stream bank flips the bot both ways, as before.
  - `watercheck.mjs`: the same as the old ground — no water under the ground, every fall fed, the same 9 stream ends.
  - **What the bot still reports** (`trackdrive.mjs SET=outland`, 166 drives, every one to its end; 16 notes, from 36
    at the start). None of these is a grade or a step:
    - The lookouts' decks and cairns at road ends, which the car stops against: roads 3, 28 and 65 (Skyfall
      Overlook), and the end of road 43.
    - Road 59's two ends, at places' props.
    - Roads 44 and 56: the bot runs wide on a climbing bend (18 %) into the Wardens' roadside wall, which stands
      3.4 m past the edge.
    - Road 73: the bot's turn-in at its start, on the flat.
    - Bridges: 10 notes, from 11–12; every bridge was crossed.
- `waybare.mjs` ALL PASS, `outcropground.mjs` ALL PASS (the outland's physics, drawn ground and height() no worse than the
  valley's baseline).
- `events.mjs` re-run (the courses read the ground), `cargo test` passes.

## Cost
Only the shape changes per frame (the bake, a file). The outcrops' 4 m normals make the same reads, now cheaper
(§ What was done, 4). The road work and the Wardens' recorded plan run at load. The boulders and the outland's shape
light cost frame time and were turned off again.

The new ground against ff1e910's, on the GPU's own clock (`gpuab2.mjs`, phone profile): 14 fixed views from −0.18
to +0.017 ms, and 60 random outland spots −0.021 ms on average. Every view is level or cheaper to within 0.02 ms. The
table is in `docs/REST.md`.

The download grows by the recorded plan, `wardens.pk`: 1.81 MB.

## The tools
- `scripts/oth/handbake.mjs` — the bake. `node scripts/oth/handbake.mjs [WRITE=0] [DROPS=] [CAP=14] [CAP_STEEP=40]`;
  then `pack.mjs`, `events.mjs`, `cargo test`.
- `scripts/harness/handbaked.mjs` — the outland against the valley, in numbers.
- `scripts/harness/handshots.mjs` — the same views of both, from the ground and from 140 m (`VIEWS=` your own).
- `scripts/harness/abq.mjs` — a variant `@5211&…` loads from another port: the last commit's ground beside this one's
  (`git worktree add <dir> <commit>`, its own `npm install` — never a junction: `git worktree remove --force` follows it
  and deletes the real install —, `npx vite --port 5211`).
- `scripts/harness/gpuab2.mjs` — an A/B on the GPU's own clock (WebGPU timestamp queries): steady when the machine is
  busy, where the wall clock isn't. Views by name or `x:z:up:yaw:pitch`, `RAND=` random outland spots, `PARTS` (each
  part hidden in turn), `PASSES=1`, `EXTRA_OLD` (the second side's own switches).
- `scripts/harness/wardenground.mjs` — the Wardens' country on its own ground (§ The Wardens' country kept).
- `scripts/oth/wardensrec.mjs` — the recorded plan, made from ff1e910 (its header).
