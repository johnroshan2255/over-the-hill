# AIRSTRIPS — four bush strips for the plane (spec, 2026-12-02)

The user: "in San Andreas they had a 4-seater plane, I want that in our game — but before that, make an area for flying:
a smooth place where you can land a plane properly and take off properly … not near each other, far away, random places
in our huge map … at least 4 places like this, all different looking." The plane comes after, once these look right
(a four-seat bush plane on fat tyres — our own, modelled on the real machines, as the garage's cars are).

**Bush strips, not an airport**: mown meadows, gravel, packed earth — Beyond the Ridge's back country.

## What makes a strip land-able

| | the number | why |
|---|---|---|
| length | **520 m** | a light four-seater: ~250–300 m to lift off on grass, ~200 m to stop — room for both and a margin |
| graded width | **30 m**, its surface drawn 24 m | a wingspan (~11 m) and a wander either side |
| along it | one straight plane, **≤ 2 %** grade | (the land's own fall, kept: landing uphill is a bush pilot's way) |
| across it | **level** | |
| smooth | **every grid point under it ON that plane** | the ground is triangles between grid points (8 m in the outland): points on one plane make flat triangles — no bump for a wheel, the physics' heightfield the same; the heights are stored in 2.5 cm steps (far.bin's 16 bits) |
| its sides | eased back to the land over **30 m** | no wall, no ditch — a bench where it's cut into a slope |
| the approaches | **1 : 12 clear for 800 m** past an end — the land, trees, ruins under that climb | a strip with ONE clear end is a **one-way** strip: land toward the blocked end (uphill), take off away from it |
| clear ground | no road, water, place or ruin in it or **150 m** past its ends (±50 m) | |
| reach | a road within **300 m** | you drive there |

## The four (`frontend/src/oth/airstrips.json` — the bake and the game read it)

Picked by a scan of the whole map for the checks above (`scripts/harness/stripscan.mjs` — in the loaded game), the best
in each far corner of the outland — 3.6–10 km apart, none near the valley (the user: "far away, random places in our
huge map"):

| | where | its look |
|---|---|---|
| **Stillwater Field** | east, back from Stillwater's shore — one-way | a MOWN GRASS strip: the mower's soft bands, short green blades, white tyres along its edges, a sage timber hangar with its doors slid open, an orange windsock, fuel drums on a pallet, a picnic table |
| **Ptarmigan Strip** | the far north rim — one-way | GRAVEL: grey stone chips, orange-painted rocks for its edges and across its ends, a corrugated tin shed, a fuel tank on a stand, a red windsock, a red board with a white arrow — the way to land |
| **Blackwater Strip** | far west, by the Blackwater Bog — one-way | PACKED EARTH: red-brown, two worn wheel tracks down it, stakes with orange flags along its edges, a big old red barn for a hangar, hay bales, an old pickup |
| **Skyfall Rim** | the clifftop above Skyfall's canyon, south-west | a DUSTY pale strip lined with WHITEWASHED STONES (a row across each end), stone cairns at its corners, a stone hut with a tin roof, a radio mast |

Each one: a landmark on the map (✈, `kind: 'airstrip'`), found when you drive onto it as any place is, the GPS takes
you there.

## How it's built

1. **The ground** — `scripts/oth/airstrips.mjs`: from its own copy of far.bin (`scripts/oth/.cache/prestrips`, made on
   its first run — re-runnable), each strip's points set ON its plane (fitted to the land along it), the sides eased out;
   then `node scripts/oth/pack.mjs`, `node scripts/oth/events.mjs`, `cargo test` (the server reads far.bin too: co-op
   stands on the same strips). **After any outland bake: `widen_gorges.mjs`, then this.**
2. **Clear ground** (`World.build`): the strip and its clear approaches pushed into the places' `keep` — no tree, bush,
   stone or clutter there.
   **The load's own shaping keeps off them** (`mapPrep.ts stripKeep` — the knolls, the bumps, the cliffs' strata: a
   strip planed in far.bin came back with 11 m of knolls on it, 2026-12-02). Checked in the loaded game by
   `scripts/harness/stripflat.mjs`: every strip within 1.3–1.6 cm of its plane, 0.4–0.5 cm from one point to the next.
3. **The surface** (`Airstrips.ts`): a mesh on the strip's plane in its own shader — each look's own (mown bands,
   gravel, earth with wheel tracks, pale dust); soft at its edges into the ground. The grass: none on gravel, earth and
   dust; SHORT on the mown strip (the field's bake reads the strips: `Grass.setStrips`).
4. **What stands there** (`AirstripKit.ts`, a landmark's PLACES builder): each look's own, in a YARD (`stripYard`) by
   the blocked end of a one-way strip (you land toward it and park there), else a third of the way along, on the flatter
   side; its ground kept clear too. A windsock at every one.
5. **Nothing else on them**: the Wardens' walls and ruins' pieces taken off the strips and yards (`Wardens.ts`,
   `onAirstrip` — a dry wall stood across the first west strip).

## What bit

- **The outland's lakes aren't `map.waterLevel`'s** (that's the valley's water): the first east site lay on Stillwater's
  bed, under its water — the scan reads `meta.outland.lakes` too now.
- A mesh's triangles wound the other way face DOWN — culled from above, nothing drawn.

## Cost

Ground edits are free (baked). A strip: one mesh (~1 k vertices) drawn when in view; its props a landmark's (2–6 k
vertices); the grass's bake reads four rectangles more (not a frame cost — a re-bake's). Phones: nothing measurable.

## Round 2 — the edges (2026-12-02, the user: "the sides look like they suddenly came — I want a proper transition, it
## must look normal, no stretching, and no sudden colour change")

- **No cut banks**: the east and west strips moved to ground that needs ≤ 2 m of grading (a scan on the RAW baked ground
  — the load's sculpt keeps off the strips, so that's the ground they stand on); the cut / fill round any strip ≤ 5.7 m.
  Its sides eased over ONE width per strip, as wide as its deepest cut needs for ≤ 12° (30–51 m) — a width point by point
  jumped between neighbours into walls; the roads by them move with the sides (held, a road stood a wall beside the cut).
  The steepest shoulder 15° over the land's own slope: grass on it, the land's own bumps (mapPrep's roughening) back on it
  — never a smooth grey ramp (what read as stretched).
- **No line at the edge** (`STRIP_COVER_GLSL`, shared by the surface and the grass): the surface is whole over its
  usable 24 m; past that its edge wanders OUT 0–6 m (never in) and thins over 10 m in ragged islands, the ground showing
  through, its colour worn toward a dull grey-brown verge as it thins; its ends fray the same way. The grass comes back
  exactly where it thins — short and sparse first, its full height and density ~10–15 m out; on the mown strip the cut
  grass grows out the same way. The surface reaches ±28 m; the ground is planed flat to ±36 m under it.
- The gravel's grain fine (~11 cm, faded where it's under a pixel — it shimmered); its ~1 m blobs read as cobbles.
- The surface drawn a little toward the eye, more from afar (the ground under it lies on its very plane).
