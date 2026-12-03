# NEXT — the ground, the grass, nothing stretched (hand-off, 2026-12-02, the Windows laptop)

What this round did, and everything still open from it, in order. The details of each fix are in
`docs/NEXT_grass.md` ("Round 2"); this is the list to work from.

## Done this round

| what | where | checked |
|---|---|---|
| **The default game loads again**: the glade's `gladefan` 0.6 had reached the CARPET (a fractional fan at every tier: "FAILED: OFFSET IS OUT OF BOUNDS" without `?grass=glade` — commit 6fb7436) | `Grass.ts` (the knobs the glade's only) | the carpet as before 6fb7436; loaded and driven |
| **SETTINGS › GRAPHICS › Grass: Carpet / Glade** (default Carpet — REMOVED 2026-12-03: the glade for everyone, `?grass=carpet` a developer's A/B only), `?grass=` still wins; a change in pause restarts | `settings.ts`, `Menu.ts`, `main.ts`, `Grass.gladeOn()` | the four ways settings × URL; the row; a click saves |
| **The thick glade back as its default** (the user: "did you remove the thick meadow feel?") — every blade and tuft, three segments near; the thin one: `?gladeseg=2&gladefan=0.6&gladeamt=0.8` | `Grass.ts` | the first glade's picture |
| The glade's mounds baked into the field (one noise read a vertex less); 3 segments in the nearest ring | `Grass.ts` (`?gladeoff=fieldmound`, `?gladeseg0=`) | the same picture; the cost inside the noise |
| **Hillsides' short grass** (1): the rock / scree "coming" ramps ran over tens of metres of green hillside | `paint.ts` `rockNear` 0.39→0.433, `screeNear` 0.63→0.665 | four hillsides 20–38° |
| **Hillsides' short grass** (2 — the user's own spot): the FOREST mask's floor (× 0.4) over whole hillsides of a few trees | `Grass.setCanopy` (the trees' crowns on a 4 m grid, `World.build`) | at their saved spot: full meadow, driven |
| **Dark grey lenses on rock near the camera**: the glade's COTTON, sunk only 5 cm, came up through the rock | `Grass.ts` Cotton: sunk ½ m where nothing grows | the user's own tab and view, A/B `?gladeoff=cotton` |
| **The glade's tips against a low sun** brighter than the ground (a fixed warm 0.3) | `Grass.ts`: the blade's own colour, the ground's strength | toward a 17:24 sun |
| **NOTHING STRETCHED** (the user's rule): the gorges' walls cut back to ≤ 52°; the ground's paint read three ways on slopes over ~31° | `scripts/oth/widen_gorges.mjs` → `far.bin`; `paint.ts paintNoiseTri` | gorges' cells > 65°: 8.5 → 4.7 %; roads and bridges 0.000 m moved; events up to date; `cargo test` pass |
| `?gcut=debug`: every blade at full height, coloured by what cuts it (R rock near, G scree near, B under the trees) | `Grass.ts` | — |

## Round 2 (2026-12-02, the Mac — the list above worked through)

| what | where | checked |
|---|---|---|
| **1 · The costs, with the game closed** (a production preview, interleaved) — the THICK glade at the car's view: ULTRA **+0.17 … +0.23 ms** (the carpet −0.05 … +0.03: the glade ~0.2 ms dearer), LOW **−0.14 … −0.20** (the carpet −0.09 … −0.12: the glade cheaper); the three-way paint (`?painttri=0`, new — the A/B): **+0.06 … +0.10 ms** on the canyon's walls at ULTRA and LOW, nothing on flat ground; the hills' fuller grass at the user's hillside (−504, −1195): the grass makes the frame CHEAPER there (carpet −0.48 … −0.66, glade −0.12 … −0.70 — it hides the ground's paint) | `grasscost.mjs`, `abq.mjs "\|painttri=0"` | 3 × each; a cheaper three-way (a side under 1 % not read) tried — the same picture (pixcmp, max 2–4 / 255 = the floor), no cheaper (the branches cost what the reads did): back as it was |
| **3 · The outland's hillsides under the forest mask**: its trees stamped into the canopy as they're placed (8 m grid over ±play, 2.4 MB) — in the SAME texture as the box's, beside it (an atlas: a second sampler broke the grass's field bake — every blade gone, silently) | `Grass.setCanopyOut`, `World.outlandJob` (`?olate=0`: at the load) | `?gcut=debug` at four outland hillsides: blue (cut) before, black (full) after but under a tree; the glade at 26°: a full meadow where it was stubble |
| **4 · The walls' bands**: past ~50° the outland's 8 m normal read from the next mips too (the columns averaged), blended in with the steepness | `Terrain.ts farNormal` (`?wallN=0`: off) | the canyon's cliff: the vertical streaks gone; its cost inside the noise (±0.04 ms); the box's 2 m cliffs: no bands (no change needed) |
| **5 · Nothing stretched, elsewhere**: the small WOODPILES' logs were oval (the model squashed in height, not depth — ⅔); the roof rack's SHOVEL and JACK squashed lengthwise on a short roof | `Kit.ts woodpile`, `Gear.ts even()` | the rest read: rock relief (world, three-way), masonry (in its face's plane), stone / metal / fabric (world, ≤ 1.3× uneven: blotches), wood (its grain on purpose), the far ranges (the far ground's three-way) |
| **7 · `events.mjs --check`**: a big outland place (a lake, a peak, the World Tree, a mesa) measured from its EDGE (its radius), not its middle; where no start passes "a journey, not a loop" (45 %), one that CLIMBS 60 m or more to it may at 33 % (Table Rock's switchbacks) | `scripts/oth/events.mjs` | 11 drop courses and 6 convoys added (Stillwater, Heron Lake, Long Mere, Whitecrown, the World Tree, Table Rock); every course before unchanged (diffed); `cargo test` pass; **`coopdrop.mjs AT=3375,-2234`: the room offered Stillwater — all good** |
| **7 · The cotton's edge in the forests**: looked at (`?gladeoff=cotton` the A/B) — no seam, no lens | — | — |
| **THE CAVE REMOVED WHOLE** (the user: "remove the entire cave from our code") — Sky Hollow: `CaveWorld.ts`, `caves.py`, `bones.py`, `cave.glb` / `cave.json` / `bones.glb`, its harnesses (`cavecheck`, `cavedrive`, `cavevis`), and everything only it used: the caves' dark (`caveK` / `caveLit` / `caveBounce`, `uCave*`, `Sites.caveUniforms`), the ground's skin and holes (`Terrain.skinMaterial` / `meshMaterial` / `setHoles`, `OTH_SKIN`, `OTH_HOLES`, `OTH_NO_ROAD`), the grass's cave floor and hill lift (`CAVE_GRASS`, `Grass.setHill`), Bridges' turf and cliff surfaces, `Physics.addTrimesh`, `Rain.setCave`, `Glow.lift`, `?at=cave`, the site kind `cave`; the still pool's define is `STILL_POOL` (the outland's lakes keep it) | `Sites.ts`: its draws still spent, its id (1000) kept, its ground (the mouth and the hill's apron) still held — every other place where it was, with its number | the sites diffed old build ↔ new: only Sky Hollow gone; no page errors; `tsc`, the wire tests, the production build, `prodcheck` (23 clean); the land there is the map's own (the hill was a mesh over it, never in the heights) |

## What's left, in order

1. **The phone** (`docs/PLAN_phone_test.md`): adb is on the Mac (`~/Library/Android/sdk/platform-tools/adb`), no device
   was attached — plug the POCO in (USB debugging on) and run the plan: the glade, the three-way paint, the hills.
2. **The user's decisions**: ~~the glade as THE grass~~ — DONE 2026-12-02 (the user: "make ?grass=glade the default"):
   `Settings.grass` defaults to `glade`, `gladeOn()` is true unless `?grass=carpet`; a save from before (it held the old
   default, `carpet`) is moved to the glade once (`gladeDefault`), a carpet chosen after stays; the old lines commented
   in `settings.ts` and `Grass.ts`. The gorge bridges kept as they were ("A").
3. **The canyon's rim**: a sawtooth along the top of the 8 m cliffs — the mesh's own triangles (not the light: the
   bands are gone); a finer grid near cliffs would take it.
4. **Smaller**:
   - the glade's ~0.2 ms at ULTRA (PCs): where it goes — the near cotton's grid, the third segment — if it matters;
   - `events.mjs --check` still warns (as before): HIDE has no ground by Lookout Peak and Ridge Lookout;
   - co-op's felled trees are by number: without the cave's hill-top trees the valley's numbers after them moved (a
     dev database's felled trees may point at others — no server is live yet);
   - the rain's pools on flat rock (pale from afar, dark near): only if the user calls it pop-in.

## What bites

- **No cave**: it's gone at the user's word (2026-12-02) — don't bring one back; `Sites.ts` holds its old ground so the
  places keep their spots — leave that disc in `taken` unless the user wants the places re-planned.
- **A second sampler in the grass's field bake** fails silently (no error — no grass): pack into an existing texture
  (the canopy atlas) instead.
- **`widen_gorges.mjs` after any outland bake**: re-running `outland.py` or `wilds.py` (on the Mac — no Python here)
  brings the ~80° walls back. Delete `frontend/scripts/oth/.cache/prewiden` first, then run it, then `pack.mjs`,
  `events.mjs`, `cargo test`. Its backup of the original `far.bin` is in that (git-ignored) folder — on this laptop only.
- **The user's game runs `?grass=glade`**: test the grass and anything on the ground with it, not only the carpet (two
  wrong fixes this round came from testing the carpet).
- **Find the user's spot before fixing**: their save is the car's last SAFE spot, not where a screenshot was taken (the
  HUD's distance to a place gives it away). Best: their tab in the Claude group, read only.
- `grasscost.mjs` is noisy (± 0.1 ms page to page): interleave, three each.
