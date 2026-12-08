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
      `mapPrep.gradeOutlandRoads` (at load, after every cut) holds each road's profile to 19 %. The profile is the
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
Only the shape changes per frame (the bake, a file). The outcrops' 4 m normals make the same reads. The road work runs
at load. The boulders and the outland's shape light cost frame time and were turned off again. The new ground against
the old, every tier and the phone's: `docs/REST.md` § OPEN — about level overall, but a few fixed views draw more
ground or grass on the new shape (the mire +0.18 ms, omeadow +0.14 ms on the phone profile). **Not settled: the user
wants nothing higher.**

## The tools
- `scripts/oth/handbake.mjs` — the bake. `node scripts/oth/handbake.mjs [WRITE=0] [DROPS=] [CAP=14] [CAP_STEEP=40]`;
  then `pack.mjs`, `events.mjs`, `cargo test`.
- `scripts/harness/handbaked.mjs` — the outland against the valley, in numbers.
- `scripts/harness/handshots.mjs` — the same views of both, from the ground and from 140 m (`VIEWS=` your own).
- `scripts/harness/abq.mjs` — a variant `@5211&…` loads from another port: the last commit's ground beside this one's
  (`git worktree add <dir> <commit>`, its `node_modules` linked, `npx vite --port 5211`).
