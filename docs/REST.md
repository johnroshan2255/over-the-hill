# The rest of the work (2026-12-07, end of the day — `farground` merged into `companion` (f6e17d5), pushed)

START HERE for what was done on 2026-12-07 in the `farground` worktree and what's left after it.

## Where things are
- **`companion`** has it all: the far field, the gold and the green by the land, the cloud layer, the plane's wreck
  (merged from `farground`, f6e17d5) and the other session's map edge (be5e007). Pushed.
- The `farground` worktree (`../overhill-farground`, dev server :5210, production preview :5301 on the Wi-Fi) is done;
  it can be removed (`git worktree remove ../overhill-farground`) once the phone check no longer needs :5301.

## Done today
- **The far field as grass**, then **the gold and the green by the land** (`docs/NEXT_farground.md`): baked, nothing a
  frame. Merged.
- **The plane's wreck** (`docs/PLANE.md` § The wreck): it no longer sinks into the ground. It blows up at the cabin and
  both wings' tanks, and its parts (wings, tail, prop, doors, wheels, struts) are thrown round it and lie there. The
  hull is charred and burns for 22 s under black smoke, then smoulders out. R clears it.
  `scripts/harness/planewreck.mjs`.
- **The cloud layer round the plane** (`docs/CLOUD.md`): thicker, more cover, puffs at the plane's own height —
  marched (6 steps, the paint noise), the sky too. The grass is not drawn above 150 m.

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
3. **Clouds, small things.** From 400 m looking level, the far layer's lower edge is fairly straight in places. Night
   and the golden hour aren't shot yet (`HOUR=17`, `HOUR=21`). The layer in co-op is each player's own (no wire; the
   noise drifts with the world's wind and clock, so all see the same puffs).
4. **The wreck, small things.** In co-op another player's copy of the plane is not charred and its parts are not thrown
   (`Plane.copy` shares the clean geometry; the wire has `pdmg`, but not the wreck's blast). The hull can come to rest
   nosed over, tail high. The parts sometimes fly up to ~40 m.
5. Then the old lists: `docs/NEXT_left.md` (the phone, the user's
   decisions, the box, CrazyGames), `docs/NEXT_farground.md` § Next (the shrub dots' shadows).

## The tools
- `scripts/harness/abq.mjs` — the views `hill`, `air150`, `air400` and `oair` are in its V now.
- `scripts/harness/farshots.mjs` — the cloud views `layer150-*`, `layer250-*`, `layer400-*`; it snaps the layer.
- `scripts/harness/planewreck.mjs` — the wreck: the hull's height, the pieces at rest, shots, R.
