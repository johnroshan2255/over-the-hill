# The cloud deck under the plane (2026-12-07 — branch `farground`, a worktree)

The user: "when the plane flies or the camera reaches ~100 or 150 m, add a fog filter under it so it looks real, like
we fly through cloud. No cost and no fps drop: we're in the sky, so we needn't draw the things on the ground."

## What it is
- **A deck of low cloud under you** (`Cloud.ts`, `Atmosphere.ts deckAmount`). It is a slab 40–105 m over the land's
  mean ~700 m round the camera, eased as you fly (8 s), so the ridges and peaks stand out of it.
  - It is patchy: broad drifts 300–900 m across, their edges torn by a finer set 60–150 m, warped so no rows show,
    drifting with the wind. Far off (2–4 km) it merges into one even, thinner sea, so the horizon is a hazy band.
  - Its tops are lumpy (thick cloud stands up to 40 m taller than thin) and its faces soft. It is lit as sunlit cloud
    where thick and takes the air's own colour where thin, with lumps of light and shade.
- **When:** it forms as you climb past 110–160 m over the land (over ~3 s). It stays while you're in it or over it,
  and clears once you're down under it (< 30 m over its floor, or < 12 m over the ground). On the ground it is never
  on. Flown into, it is all round you: the sky and the haze go to it through the pass's cloud (`uMist` — the thicker of
  the two).
- **How:** analytic, like the ground mist. Every shader's `applyAtmos` adds the stretch of each view ray inside the
  slab: its density profile is integrated exactly (`deckRise`, the smoothstep's own integral on each soft face), times
  the cover where the ray meets the slab's middle. It uses only sines, no texture read and no draw, and it is skipped
  on a uniform (`uDeck.x`) when off. `Cloud.ts` has the CPU copy of the cover, for "am I in it".
- **What isn't drawn up there:** the GRASS, above 150 m over the ground (on again under 140: `Grass.aloft` — the
  rings' and the cotton's own meshes, not the group, which `World.focus` keeps for the garage). From there every
  blade is under a pixel. `farshots.mjs HIDEON=grass` gave |Δ| 0.02 of 255 at 100 and 150 m, and 0.23 looking
  straight down from 150 m (identical to the eye). That saves 0.09–0.14 ms a frame on the phone profile. Measured, the
  trees, bushes, rocks, props and landmarks cost nothing up there (impostors), so they're kept.
- `?deck=0`: no deck (the A/B). `?aloft=0`: the grass drawn however high.

## Costs (`abq.mjs`: interleaved, the old game — `deck=0&aloft=0` — run twice round it, 5–8 reps)
The views: `air150` (`['valley', false, -385, -171, 150, 0, -0.45]`), `air400` and `oair`, added to `abq.mjs`'s V in
the worktree only, not committed (the other session's checkout had `abq.mjs` open) — add them.

| | ground (`spawn`, `river`, `omeadow`) | 150 m | 400 m (valley, outland) |
|---|---|---|---|
| phone profile (`mobile=1`) | −0.07 / −0.01 / −0.14 ms | −0.06 | −0.01 / −0.13 |
| LOW | +0.04 (old vs old: −0.02) | +0.04 (old vs old: +0.045) | +0.03 (old vs old: +0.02) |
| ULTRA | −0.03 | +0.09 (old vs old: +0.09) | +0.03 (old vs old: −0.01) |

None of it is measurable. The skipped grass pays for the deck's ALU in the air, and on the ground the deck is a
skipped uniform branch.

## Shots (`farshots.mjs`, `OFFBASE=0 QOFF=deck=0`)
The views `plane150-fork-behind`, `cloud-top-fork-ahead` (115 m: just over it), `cloud-mid-fork-ahead`,
`plane400-*`, `plane1000-eagle-side`; and `hill-fork-ahead` (40 m), unchanged (|Δ| 0.13).

## Left
- The user's eye: how thick, how much cover, how high. The knobs are in `Cloud.ts` (DECK_LO / DECK_HI, ON_LO / ON_HI,
  DENSITY) and `Atmosphere.ts deckCover` (its threshold `smoothstep(0.05, 0.75, c)`: the share covered).
- Its shadows on the land under it (the drifts' dark patches) — not built.
- Not on a real phone yet (the phone PROFILE on the Mac above).
