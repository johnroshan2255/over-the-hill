# The rest of the work (2026-12-07, end of the day — `farground` merged into `companion` (f6e17d5); later, on the
# Windows laptop: the wreck in co-op (03aa50e), pushed)

START HERE for what was done on 2026-12-07 in the `farground` worktree and what's left after it.

## Where things are
- **`companion`** has it all: the far field, the gold and the green by the land, the cloud layer, the plane's wreck
  (merged from `farground`, f6e17d5) and the other session's map edge (be5e007). Pushed.
- The `farground` worktree is gone from this laptop (`git worktree list`: `companion` alone). The phone's preview
  (:5301) was the Mac's: build it again from `companion` there.

## Done today
- **The far field as grass**, then **the gold and the green by the land** (`docs/NEXT_farground.md`): baked, nothing a
  frame. Merged.
- **The plane's wreck** (`docs/PLANE.md` § The wreck): it no longer sinks into the ground. It blows up at the cabin and
  both wings' tanks, and its parts (wings, tail, prop, doors, wheels, struts) are thrown round it and lie there. The
  hull is charred and burns for 22 s under black smoke, then smoulders out. R clears it.
  `scripts/harness/planewreck.mjs`.
- **The cloud layer round the plane** (`docs/CLOUD.md`): thicker, more cover, puffs at the plane's own height —
  marched (6 steps, the paint noise), the sky too. The grass is not drawn above 150 m.

- **Later (the user's video and asks):** the plane's "jiggle" was its prop strobing at idle — drawn at ≤ 2.5 turns a
  second now, the disc round it; a crashed plane is back whole in its bay after 5 min (`docs/PLANE.md` § Back home —
  `planeback.mjs`). **CALL VEHICLE**: on foot 500 m or more from your car a button (X, or the wheel's Call vehicle;
  tapped on a phone) brings it beside you — rings out from you to 30 m, the first spot on dry land, not steep, no tree,
  its box meeting nothing static (`Physics.boxFree`) and 1 m clear of every car, plane, bike and player drawn; it
  settles and parks. The whole country, not the valley alone (clearAt's `inBox` was the valley's).
  `scripts/harness/callcar.mjs` (all pass: open ground, beside the plane on Stillwater Field, by Hidden Falls).
  X no longer shifts a parked manual car's gear.
- **Later again (2026-12-07/08 — the user, angry: "the z-fighting is still there inside the plane and the nearby
  building … all the issues in the video are still there"; then five frames):**
  - **The cabin's "fighting"** was the pilot's own shoulder and upper arm — the camera sits in him, the near plane sliced
    them into big brown slabs that flashed over the rear seats as he breathed. In first person whatever of him is within
    20 cm of the eye is cut away (`Character.ts NEAR_CUT`, `OTH_NEARCUT` in the shared fragment shader); his hands on the
    yoke or the wheel stay.
  - **The buildings seen from a seat**: coplanar.ts holds a place's laps 4 mm apart, and with the first-person near
    plane at 5 cm the depth buffer's step at 60 m IS 4 mm. Seated (car, plane, passenger) the near plane is 15 cm now
    (`main.ts FPP_NEAR`, `?fppnear=` the A/B; on foot, armed, 5 cm still). `scripts/harness/zstep.mjs` — the camera
    stepped 2 mm along its view, what flips is a depth tie: from 10 m out of the parked plane, at near 0.05 the hangar's
    slid-aside door and its front wall flipped over their whole face (the opening dark in one frame, the door over it
    in the next) — at 0.15 steady; over the hangar 4.2 % of pixels flipping → 3.1 % (the chase camera's 0.3: 2.9 %;
    what's left is board edges and the grass's wind).
  - **The hangar's wall** sparkled: 2.4 cm gaps between its boards (a quarter-pixel at 60 m) over a darker core, and
    each board ±15 % in tone. Butted now, as board-and-batten is, ±5 %, the core the boards' tone (`Kit.ts boardWalls`,
    every board-and-batten building). `scripts/harness/hangarshimmer.mjs`: only the battens' own edges move now.
  - **The rock never white, never stretched** (`paint.ts`, `Terrain.ts`): the far ranges' warm ROCK (mixed in from 700 m
    up) and the outland's cliff tones (0.33–0.5 — buff and white in the sun, 3–4× the slab) gone: all rock the valley's
    slab grey; the cliffs' dark streaks (a noise read 8× stretched down the face) gone. `scripts/harness/rockshots.mjs`
    (the faces round Stillwater Field beside the valley's).
  - **The ground's colour from above**: Stillwater's mown strip was 3× the meadow round it in linear light at every
    hour — a pale rectangle with a ragged edge. Its greens, its dry patches and its verge are the meadow's now, the
    mower's bands ±5 % (`Airstrips.ts` LOOK_MEADOW). `scripts/harness/groundtone.mjs` (from 40 and 120 m, and by a road,
    at noon, dusk and night).
  - **The grass by the road at dusk and night**: a meadow's green at ~0.004 linear came out 10–13/255 — black — beside
    the track's 28–31: the grade's S presses the darks down and its warm lift fades with the sun. With the sun low and
    through the night the deepest darks are lifted toward the moon's grey, the more the darker (`material.ts othGrade`,
    `uOthDim` — `main.ts`): the verge 19–20/255, the track 32–34, the sky as it was, noon untouched.
  - **The FERNS removed** (the leafy plant with gold leaves, `Clutter.ts`) — the stumps, logs and branches stay, nothing
    else moves.
  - Costs, every tier: the grade's lift a clamp and a multiply-add, the near cut a compare — nothing to measure; the
    cliffs lose their streaks' one or two noise reads and the outland's tone block, the clutter its ferns' draws.

## Left, in order
1. **The user's eye on the clouds and the wreck** — on the phone: `https://<the Mac's LAN address>:5301/?at=plane`
   (the preview on 5301 serves `../overhill-farground/frontend/dist/`, built from 12ecae5; after a change run
   `npx vite build` there again).
2. **The clouds' cost — the user's decision.** In the air the layer costs +0.41–0.47 ms on the phone profile (Mac),
   more on a real phone. That is against "no new cost", which the user asked for alongside the look. Options:
   - keep 6 steps everywhere;
   - 3 steps on phones and LOW (+0.31, coarser near puffs) — a tier switch in `Atmosphere.ts DK_N`;
   - the free analytic deck of 1b9cede (the lines on the ground came back with it);
   - a lower-resolution cloud pass (one evaluation per few pixels, upsampled) — not built; the likely way to make it
     both cheap and volumetric.

   Measure on the real phone (`docs/PLAN_phone_test.md`).
3. **Clouds, small things.** Shot at the golden hour and at night (`HOUR=17` / `HOUR=21`, `farshots.mjs` ONLY=layer150-*,
   layer400-*): at 17:00 the layer is lit a warm white under the lavender sky — right; at 21:00 it's a muted grey band,
   lighter than the land under it and the sky over it (moonlit — the user's eye). From 400 m looking level, the far
   layer's lower edge is still a ruled line in places, clearest in the golden light. Tried: the far mean
   (past DECK_FAR) begun at a distance varied by a broad noise — it changed nearly nothing, so the line is the layer's
   flat floor seen edge on, not the mean's start; reverted. The fix belongs with item 2 (a floor that rises and falls
   with the puffs costs fetches). The layer in co-op is each player's own (no wire; the noise drifts with the world's
   wind and clock, so all see the same puffs).
4. **The wreck — DONE in co-op** (2026-12-07, later — `docs/PLANE.md` § The wreck, «In co-op»): another player's copy
   goes up 0.4 s after their `pdmg` gains the wreck — the fireballs, the boom, the same 15 parts thrown (within a few
   metres of where theirs lie), the hull charred, the fire; one who comes later sees it lying there, settled, no fire;
   mended, gone. Both screens throw what was on before the crash's own step (before, the pilot's screen threw 13, the others' 15). The throw
   ~5–25 m now (40 m before). The SOOT was too light: ×0.1–0.2 in linear light showed as a mid grey over the white paint
   (and the loop stepped RGB over the model's RGBA colour) — now 0.03–0.09: black. `scripts/harness/coopwreck.mjs` (all
   pass), `planewreck.mjs` as before. Left: the hull can still come to rest on its back or nosed in, tail high.
5. Then the old lists: `docs/NEXT_left.md` (the phone, the user's
   decisions, the box, CrazyGames), `docs/NEXT_farground.md` § Next (the shrub dots' shadows).

## The tools
- `scripts/harness/abq.mjs` — the views `hill`, `air150`, `air400` and `oair` are in its V now.
- `scripts/harness/farshots.mjs` — the cloud views `layer150-*`, `layer250-*`, `layer400-*`; it snaps the layer.
- `scripts/harness/planewreck.mjs` — the wreck: the hull's height, the pieces at rest, shots, R.
