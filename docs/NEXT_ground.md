# NEXT — the ground, the grass, nothing stretched (hand-off, 2026-12-02, the Windows laptop)

What this round did, and everything still open from it, in order. The details of each fix are in
`docs/NEXT_grass.md` ("Round 2"); this is the list to work from.

## Done this round

| what | where | checked |
|---|---|---|
| **The default game loads again**: the glade's `gladefan` 0.6 had reached the CARPET (a fractional fan at every tier: "FAILED: OFFSET IS OUT OF BOUNDS" without `?grass=glade` — commit 6fb7436) | `Grass.ts` (the knobs the glade's only) | the carpet as before 6fb7436; loaded and driven |
| **SETTINGS › GRAPHICS › Grass: Carpet / Glade** (default Carpet), `?grass=` still wins; a change in pause restarts | `settings.ts`, `Menu.ts`, `main.ts`, `Grass.gladeOn()` | the four ways settings × URL; the row; a click saves |
| **The thick glade back as its default** (the user: "did you remove the thick meadow feel?") — every blade and tuft, three segments near; the thin one: `?gladeseg=2&gladefan=0.6&gladeamt=0.8` | `Grass.ts` | the first glade's picture |
| The glade's mounds baked into the field (one noise read a vertex less); 3 segments in the nearest ring | `Grass.ts` (`?gladeoff=fieldmound`, `?gladeseg0=`) | the same picture; the cost inside the noise |
| **Hillsides' short grass** (1): the rock / scree "coming" ramps ran over tens of metres of green hillside | `paint.ts` `rockNear` 0.39→0.433, `screeNear` 0.63→0.665 | four hillsides 20–38° |
| **Hillsides' short grass** (2 — the user's own spot): the FOREST mask's floor (× 0.4) over whole hillsides of a few trees | `Grass.setCanopy` (the trees' crowns on a 4 m grid, `World.build`) | at their saved spot: full meadow, driven |
| **Dark grey lenses on rock near the camera**: the glade's COTTON, sunk only 5 cm, came up through the rock | `Grass.ts` Cotton: sunk ½ m where nothing grows | the user's own tab and view, A/B `?gladeoff=cotton` |
| **The glade's tips against a low sun** brighter than the ground (a fixed warm 0.3) | `Grass.ts`: the blade's own colour, the ground's strength | toward a 17:24 sun |
| **NOTHING STRETCHED** (the user's rule): the gorges' walls cut back to ≤ 52°; the ground's paint read three ways on slopes over ~31° | `scripts/oth/widen_gorges.mjs` → `far.bin`; `paint.ts paintNoiseTri` | gorges' cells > 65°: 8.5 → 4.7 %; roads and bridges 0.000 m moved; events up to date; `cargo test` pass |
| `?gcut=debug`: every blade at full height, coloured by what cuts it (R rock near, G scree near, B under the trees) | `Grass.ts` | — |

## What's left, in order

1. **Measure this round's costs — with the game closed** (the user was playing on the dev server all round: no fps run
   was honest). ABBA, interleaved (`scripts/harness/grasscost.mjs` for the grass; a mountain/gorge view for the paint),
   on a production preview (`npx vite build && npx vite preview --port 4174`):
   - the THICK glade (its defaults now) against the carpet — the Mac had it +0.36 ms at ULTRA;
   - the three-way paint (`paintNoiseTri`) on a steep view — 3× the paint fetches on slopes over ~31° (the ground
     cache's bake, the live walls past 57°);
   - the hills' fuller grass (the canopy and the rock ramp: more, taller blades on slopes).
   If one costs too much: fix the cost, not the look (the user: no look cuts — `memory: fps targets`).
2. **The phone** (`docs/PLAN_phone_test.md` — needs adb, not on this laptop): the glade, the paint, the hills.
3. **The outland's hillsides under the forest mask**: `setCanopy` knows the BOX's trees only (`Trees.shade`); out in the
   outland the mask's forest floor still cuts the grass to 0.4 — the user's "short grass on slopes" will come back
   there. Its trees are placed after you're driving (`World.outlandJob`): stamp them into the canopy as they're placed
   (the texture to cover the playable land, or a second one for the outland).
4. **Vertical bands of light on the steepest walls**: the 8 m grid's columns, each its own normal — the geometry's, not
   the paint. Options: a finer grid near cliffs (the outland's far.bin is 8 m), or the wall's normal smoothed across
   columns. Check the box's cliffs (2 m grid; 0.25 % of it over 75°, the Great Cliff) by the same rule.
5. **The rule elsewhere**: look for anything else stretched — models' UVs, scaled assets, the bridges' and walls'
   textures, the far ranges' paint (`farG` now three-way too). The rule, in `CLAUDE.md`: nothing stretched; wider or
   flatter is fine.
6. **The user's decisions**: the glade as THE grass (`Settings.grass` default) or a choice; the gorge bridges kept as
   they were ("A" — taken meanwhile; "B" would have lengthened them with the gorges).
7. **Smaller**:
   - the cave's grass has no cotton (it would need the cave's light, `caveLit`);
   - the cotton's edge in the forests: not looked at on its own;
   - `events.mjs --check` warns (before this round too): no road within 150 m of Stillwater, Heron Lake, Long Mere (drop
     races); no convoy start for Table Rock;
   - the rain's pools on flat rock stay (the user asked for them 2026-11-07): from afar the sky in them is as pale as
     the rock, near they're dark — if the user calls that pop-in, make them read the same at every distance.

## What bites

- **`widen_gorges.mjs` after any outland bake**: re-running `outland.py` or `wilds.py` (on the Mac — no Python here)
  brings the ~80° walls back. Delete `frontend/scripts/oth/.cache/prewiden` first, then run it, then `pack.mjs`,
  `events.mjs`, `cargo test`. Its backup of the original `far.bin` is in that (git-ignored) folder — on this laptop only.
- **The user's game runs `?grass=glade`**: test the grass and anything on the ground with it, not only the carpet (two
  wrong fixes this round came from testing the carpet).
- **Find the user's spot before fixing**: their save is the car's last SAFE spot, not where a screenshot was taken (the
  HUD's distance to a place gives it away). Best: their tab in the Claude group, read only.
- `grasscost.mjs` is noisy (± 0.1 ms page to page): interleave, three each.
