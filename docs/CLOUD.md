# The cloud layer round the plane (2026-12-07 — branch `farground`, a worktree)

The user, first: "when the plane flies or the camera reaches ~100 or 150 m, add a fog filter under it so it looks real,
like we fly through cloud. No cost and no fps drop: we're in the sky, so we needn't draw the things on the ground."
Then, after the first version (a low deck over the land, analytic — commit 1b9cede): "make the clouds thicker and
cover more, like real cloud. Now I can see some lines on the ground — make it near the plane, like a volumetric fog,
but a cheap filter."

## Why the first version read as lines on the ground
It was a slab 40–105 m over the land, its cover sampled ONCE per ray, where the ray met the slab's middle. From a plane
at 150–400 m that sheet lay just over the land, so its patches read as a pattern painted on the ground, and its flat
top was a ruled line at eye level.

## What it is now
- **A layer of puffy cloud round the height you fly at** (`Cloud.ts`): from 100 m under it to 50 m over it, at least
  130 m thick. That height is eased over 12 s, so a fast climb takes you out over its tops and it rises round you
  again in level flight. Its floor is never under 60 m over the land's mean ~700 m round you, so the peaks stand out
  of it.
- **Its puffs** come from the paint noise (`noiseTex.ts`): R at 3 200 m, plus G turned at 1 250 m — two fetches at lod
  0, their texels 12 m and 5 m, bigger than a pixel up there. They drift with the wind. Each puff is as tall as it is
  thick: a flat floor and a domed top. At the layer's middle ~55 % is covered; at the height you fly, a puff's top
  here and there; at its top none at all (the tallest puffs cut flat there made a ruled line).
- **Marched** (`Atmosphere.ts deckAmount`, called from every shader's `applyAtmos` and from the sky — `Sky.ts`, or it
  would stop at the hills' skyline):
  - DECK_N = 6 steps along the ray's stretch inside the layer, at FIXED distances from where the ray enters, on a
    cube: 9, 83, 324, 842, 1 750 and 3 160 m, each standing for its own stretch. The last one is cut where the ray
    ends, and the loop stops there.
    - Fixed distances, because steps spread over the ray's own length moved whenever a hill stood behind the cloud:
      the far ridges showed through as ghost bands.
    - No random shift of the steps: that was grain. The puffs' edges are soft enough that the steps don't show, and
      they soften with distance, where a step stands for hundreds of metres (sharp, a far puff was a cut-out).
  - Past 4 km: the cover's mean at the height the ray is at by then, which is none at the layer's top, so its far edge
    isn't a line.
  - The light: the height of what's seen first in the layer — sunlit tops, the air's grey-blue floors (`deckOver`).
- **In a puff** (`Cloud.ts`, the same noise read on the CPU — `samplePaint`): the haze and the sky go white through
  the pass's cloud (`uMist`), eased a little so a wisp passed at 50 m/s is a breath of white, not a flash.
- **When**: it forms as you climb past 90–150 m over the land's mean and clears as you come down under it, so a
  landing is never flown blind. Under 12 m over the ground it is off. On the ground it is never on: the shaders skip
  it on its uniform (`uDeck.x`).
- **What isn't drawn up there**: the GRASS, above 150 m over the ground (on again under 140: `Grass.aloft` — the rings'
  and the cotton's own meshes, not the group, which `World.focus` keeps for the garage). Every blade is under a pixel
  from there: `farshots.mjs HIDEON=grass` gave |Δ| 0.02–0.23 of 255. That saves 0.09–0.14 ms on the phone profile.
  The trees, bushes, rocks, props and landmarks cost nothing up there (impostors), so they're kept.
- Switches: `?deck=0` no clouds (the A/B); `?dkn=n` its steps (0–8); `?aloft=0` the grass drawn however high.

## Costs (`abq.mjs`, the phone profile `mobile=1`, 1920 × 1080 on the Mac, 5 reps, interleaved)
Views `air150` (`['valley', false, -1180, -645, 150, 0.5, -0.12]`) and `air400`, in `abq.mjs`'s V.

| steps | air150 (base 1.31 ms) | air400 (base 1.48 ms) |
|---|---|---|
| 0 (the layer's setup alone) | +0.07 | — |
| 3 | +0.31 | +0.31 |
| 4 | +0.36 | +0.38 |
| **6 (the default)** | **+0.47** | **+0.41** |

- **On the ground: nothing** (`spawn` +0.05, within the noise; the uniform branch).
- **In the air it is NOT free.** Compared with flying without clouds it costs 0.3–0.5 ms on the Mac's phone profile,
  which is more on a real phone. Up there the whole frame is still cheaper than on the ground (1.8–1.9 ms vs 2.0 ms),
  because the grass isn't drawn.
- What doesn't move it: the trees (hidden, the same +0.45), and one fetch instead of two (+0.51). What does: the
  steps, and the loop stopping where the ray leaves the layer (without the stop, +0.68).
- Before the steps (commit 1b9cede, analytic, sines, one cover a ray): −0.06 … +0.01 ms in the air — free, but the
  lines on the ground.

## Less thick (2026-12-10)
The user, with a frame from the air — a white blanket over everything: "the white thick fog you see on top needs to be
less thick". Now:
- **Thinner:** `Cloud.ts` DENSITY 0.035 → 0.011; a puff starts higher in the noise (`DECK_COVER` 0.86 → 0.93 —
  fewer, smaller; `Atmosphere.ts`, shared with `Cloud.ts`'s in-a-puff test); the far "rest" term ×0.3 (was 1), the
  cover never over 0.6 (the land always shows through), and thinner with distance (×0.35 past ~2.6 km): a grazing ray
  crossed kilometres of it — a white wall over the far land. None where the layer's shape is none (its top): the far
  steps' softness put cloud there, a ruled line along it.
- **Only when you're well up:** it forms over the land's mean by 90–150 m AND over the ground under you by 60–120 m —
  a camera 45 m over a high ridge stood 150 m over the mean and flew in a white-out.
- **A puff's white-out** `uMist` × 0.45 (was 0.8).
- (The dawn GROUND MIST — `Atmosphere.ts uHazeLow`, not the deck — thinner seen from high over it (a third of it from
  ~260 m up) and its depth capped at 1: from a tower every ray grazed kilometres of the shallow layer and the valley
  floor went under. On the ground as it was.)
- Cost: as before (the same steps; a few ALU).

## Check
- `node scripts/harness/farshots.mjs <dir>` with `PORT=5210 HOUR=11 OFFBASE=0 QOFF=deck=0` and
  `ONLY=layer150-fork-ahead,layer150-fork-up,layer250-heron-down,layer400-lookout-ahead,plane150-fork-down,plane400-heron-ahead`
  (it snaps the layer to each view's height: `o.cloud.ref = NaN`).
- On a phone: `?at=plane`, climb past 150 m.

## Open (see `docs/REST.md`)
- The user's word on the cost in the air vs the look — 3 steps on phones (`?dkn=3`: +0.31), or the old free deck.
- From 400 m looking level, the far layer's lower edge is still fairly straight in places.
