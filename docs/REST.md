# The rest of the work (2026-12-07, end of the day — branch `farground`, pushed; NOT merged into `companion`)

START HERE for what was done on 2026-12-07 in the `farground` worktree and what's left after it.

## Where things are
- **`companion`** has the far field as grass and the gold and the green by the land (merged, ea7ce79), pushed.
- **`farground`** (worktree `../overhill-farground`, its dev server :5210, its production preview :5301 on the Wi-Fi)
  has three commits on top of `companion`. They are pushed as their own branch and are **not merged yet**:
  1. the cloud deck, its first version (1b9cede);
  2. the plane's wreck (416da8d);
  3. the cloud layer round the plane, and these docs.
- **Why not merged:** the other session (overhill-88) has uncommitted work in the main checkout — the EDGE (`Edge.ts`,
  `edge.css`, `docs/EDGE.md`, `edgecheck.mjs`) plus changes to `Plane.ts`, `main.ts`, `FlyCam.ts`, `Physics.ts`,
  `Audio.ts`, `abq.mjs` and `sheets.mjs`. `farground` touches `Plane.ts`, `main.ts` and `abq.mjs` too. Its word was:
  merge the cloud work after its edge commit. So: once the edge is committed, `git merge farground` into `companion`,
  settle `Plane.ts` / `main.ts` / `abq.mjs` (both sides add lines; keep both), then `npx tsc --noEmit`,
  `npm run test:flight`, `planewreck.mjs`, `farshots.mjs`, and push. Never stash, reset or commit the other session's
  files.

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
   after `npx vite build` in `../overhill-farground/frontend` (the preview on 5301 serves `dist/`; rebuild it first,
   it still has the morning's build).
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
5. **Merge `farground` into `companion`** (above), then the old lists: `docs/NEXT_left.md` (the phone, the user's
   decisions, the box, CrazyGames), `docs/NEXT_farground.md` § Next (the shrub dots' shadows).

## The tools
- `scripts/harness/abq.mjs` — the views `hill`, `air150`, `air400` and `oair` are in its V now.
- `scripts/harness/farshots.mjs` — the cloud views `layer150-*`, `layer250-*`, `layer400-*`; it snaps the layer.
- `scripts/harness/planewreck.mjs` — the wreck: the hull's height, the pieces at rest, shots, R.
