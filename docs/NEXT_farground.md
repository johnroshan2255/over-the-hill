# The far field as grass (2026-12-07 — branch `farground`, a worktree; built, measured, not committed)

The user: "check our terrain from a bit far, like from a hill — it looks bad. If all places had grass it would be really
good, but no GPU can handle that … we have a plane, so the view from the sky must look good too." Then: "make sure no
new cost will come, and no fps drop."

## What was wrong (measured — `scripts/harness/farshots.mjs`, `fargrasscal.mjs`)
- **The colour past the blades**: the same view with the grass drawn and hidden — on GREEN meadows the blades at the
  grass's edge are ×(0.88, 0.91, 0.79) of the bare ground under them (darker, less grey-blue: their warm tips, their
  shade among each other); on the GOLDEN fields ~1. So where the blades stop, a green field went pale and greyish:
  the land "lost its grass".
- **No grain**: past the blades the paint's 3.7 m and 0.85 m marks were faded out by `near` (a footprint of 0.35–1.2 m),
  so from a hill (a pixel 0.1–1 m at 100–600 m) the meadows were felt.
- **The haze**: past ~500 m the land washed to white even at noon (the height haze; at 17:00 the ground mist on top).

## What was done — all of it with NO cost a frame
1. **The grain and the blades' colour, BAKED** (`paint.ts groundPaint`, `OTH_FARCAN` — the ground cache's bake, so a
   frame reads exactly what it read before): the 3.7 m clumps and 0.85 m tufts kept while they're bigger than a texel
   (two noise reads the paint already made), and the green meadows tinted to the blades' measured colour (FAR_TINT,
   green by the colour's own G : R). Only where the paint stands for blades not drawn — `foot > 0`: the blades' own
   field is baked at foot 0, so **the near carpet is unchanged** (checked: driver-height shots identical).
   `?farcan=0` without it (the A/B), `?fartint=0` the grain alone.
2. **The haze lighter**: `Atmosphere.ts HAZE_K` 1 → **0.6** (`?hz=1` as it was) — the height haze and the ground mist.

### Costs (`abq.mjs`, 1920 × 1080 ULTRA, uncapped, interleaved, 6 reps; `movecost.mjs`)
(the views `hill: ['valley', false, -385, -171, 40, 0, -0.22]` and `air400: ['valley', false, -1180, -645, 400, 0.5, -0.6]`
in `abq.mjs`'s V — added there with the merge's next commit if not yet)
- Every tier (LOW, MEDIUM, HIGH, ULTRA) and the phone profile (`mobile=1`: the 512 cache, no MSAA), standing and moving
  at 30 m/s: within ±0.09 ms either way, the arms swapped and run again — the phone profile at 400 m −0.006, the hill
  +0.001 (8 reps).
- Standing: base − `farcan=0` = −0.05 / −0.01 / +0.10 / +0.02 ms (hill, air400, spawn, omeadow) — the noise: the two
  arms with identical shaders (`farcan=0` vs `farcan=0&hz=0.6`) differed by up to 0.11 ms. The haze: none.
- Moving (the bake runs as the cache slides): 30 m/s +0.29 vs +0.30 ms over standing, 80 m/s +0.24 vs +0.22, and with
  the tabs swapped ±0.04 either way — none measurable.
- Not on a real phone yet — the phone PROFILE on the Mac above; the user checks it on theirs over the Wi-Fi.

### Tried and dropped
A LIVE canopy in the terrain's fragment shader — the view's slant (Beer–Lambert coverage: darker from above), the hot
spot round your own shadow (the canopy's opposition effect — it showed well from the plane), the wind's waves (a noise
read), the sky's light shaded as a canopy's: **+0.04–0.07 ms a frame (2–3 %)** — against "no new cost". Out. If ever
wanted, the hot spot alone is ~10 ALU on the far grassy pixels.

## To check
- The user's eye: `/private/tmp/...` shots in the conversation; again with `node scripts/harness/farshots.mjs <dir>`
  (PORT, HOUR, QON / QOFF — e.g. `QOFF=hz=1` for today's game against the new one).
- The phone: the bake's cost while driving.
- `hz=0.6` shows more of the land from the plane: the big grey / gold blobs of the paint (the mask's pattern) and, from
  1 000 m at 17:00, the mesa's tall walls — what the haze used to hide.

## Next (not built)
- **The paint's big pattern from the air** (400 m +): the rock and dry patches read as camouflage blobs with soft edges —
  the 10 m – 1 km variation that follows the land (greener in gullies and wet hollows, paler on dry ridges) would read as
  terrain. Baked, so free a frame; it changes the colours: the user's eye first.
- **The shrub dots' shadows** (a dark crescent away from the sun) — bushes from the air. Baked.
