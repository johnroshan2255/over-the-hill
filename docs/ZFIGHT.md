# Nothing in one plane — z-fighting (2026-12-03)

The user, with a video and three pictures: *"almost all houses' colour is vibrating, also inside my car the colour is
vibrating … same issue is in all houses, at least some part of the house, and some random places. Fix all."* The
pictures: a cockpit with red patches through the dark trim, a blue shed, a red barn with a checkered tin roof.

**The rule from now on:** no two faces of one thing lie in one plane, facing the same way, overlapping. The depth
buffer can't tell them apart, and which one shows changes pixel by pixel as the camera moves. A step of the depth
buffer at the game's 0.3 m near plane is about 1 mm at 70 m, and six times that in first person (0.05 m). Every model
gets checked with `scripts/oth/zfight.mjs` before it goes in.

## What it was

| where | what lay in one plane | how much |
|---|---|---|
| every car's cabin | the cabin (`cab_*`: floor, headliner, firewall board) 3.7–4 mm in front of the body's own inner faces, painted the car's colour. Undented, that holds. **A dent** closes the roof skin and the headliner each by its own share of its gap to the safety cell, creased on top, and the body's triangles are far bigger than the cabin's, so the red pan came through the dark trim in patches. | 0.2–0.7 m² a car; a dented off-roader's drawn mesh: **5.47 m²** within 4 mm |
| the houses (`places.glb`) | lapped tin sheets, shingle courses, plinth blocks, floor and wall boards at 0–1 mm. The AO bake also shaded each overlap dark, which made the checkered roof. | **406 m²** in the near models, 20 m² in the far ones |
| the build kit (`kit.glb`) | the same kinds of laps | 22 m² near, 16 m² far |
| the light bar (`gear.glb`) | each reflector well's face exactly in the housing's front; the shovel's tip in its blade | 541 + 65 cm² |

Checked and not a problem:
- the water (it doesn't write depth);
- the headlamp beams (blended);
- the terrain grid (flat on the CPU, displaced in the shader);
- the plane's `col_*` / `_torn` / `cracked` copies (never drawn together);
- `gather.glb` / `debris.glb` (separate items, each at the origin in the file).

## The fixes

- **Cars — `src/assets/underCabin.ts` `dropHidden`, called in `loadModels.ts` once the cabin is in place.**
  - Every part of a body triangle lying under a cabin triangle, facing the same way and up to 8 mm behind it, is cut away. Then the same is done for the cabin under the body's trim.
  - A triangle that's wholly under it becomes a point: its indices collapse to one corner, so the buffers keep their shape for Damage.ts.
  - A triangle that's partly under it is split in four, again and again down to pieces of about 0.2 cm². Only the pieces wholly under it go; the new corners blend every attribute.
  - `?cabcut=0` gives the A/B.
  - Result on a dented off-roader: 5.47 → **0.14 m²** within 4 mm (`zfightscene.mjs CARONLY=1`). What's left is slivers under 6 mm wide along the cabin's edges, plus 25 cm² of exactly coincident corners.
- **Houses and the kit — `scripts/oth/assetkit.py` `separate_coplanar`, in `Part.done()` of `places.py` and `buildkit.py`.**
  - Each plane's fighting faces are layered in build order. Each takes the least move out along its normal that leaves it 4 mm from every overlapping face already placed, so lapped sheets come out 0 / +4 / 0 mm.
  - On a box piece (nearly all of them) only that face moves, so the box gets that much thicker and nothing else moves. Any other piece moves whole.
  - The near models: median 4 mm, at most 2.8 cm (one face).
  - **The far LOD** (`far_lod`, drawn from 70 m out to the tier's reach, where a depth step is 1 mm … 16 cm) gets 2 cm, applied before the collapse while its pieces are still boxes. The collapse (to ~12 %) then flattens every board and sheet into a pair of faces on the same corners, one facing each way. The export keeps one of the two, either one; the places' materials cull back faces, so **far houses were see-through skeletons** wherever it kept the inner face (seen at 100 m: `houseflick.mjs`, D=100). So, after the collapse (`drop_covered`):
    - each flattened pair keeps the face looking out from the building's middle;
    - a face behind a same-facing face that covers 80 % of it is deleted (a roof's deck under its sheets);
    - a short layering pass holds what's left 2 cm apart.
    The far houses are now solid, with no pairs left.
  - `NO_COPLANAR=1` builds them as before, for an A/B.
  - Result (every pair within 3 mm, `zfight.mjs`): places **406 → 0.8 m²** near and **20 → 0.04 m²** far; the kit **22 → 0 m²** near and **16 → 0.09 m²** far. Same triangles (far: 24 098 → 23 976); files the same size. Colours checked against the old files per material (`glbcol.mjs`): within 1 %.
- **Gear — `gear.py`:** the reflector wells 1.5 mm proud of the housing, the lenses 3 mm proud, the shovel's tip 0.5 mm inside its blade.
  2026-12-03 (round 2): the jack's web 3 mm short of its flanges' ends (they lay in one plane with the foot's
  underside), the light bar's bracket lifted 6 mm off the housing's floor, the cross bar's lower box 3 mm short. What
  `zfight.mjs` still lists in `gear.glb` is pieces of the kit against each other (jack × shovel, rail × jack …): one
  file holds them side by side at the origin, but the game places each on its own, never one over another.

## Bites

- **Blender 5.2's glTF exporter loses vertex colours** on a mesh with several materials. With `export_vertex_color='ACTIVE'`, only the first material keeps its colours; every other one is written as 1.0. The houses came out white.
  - `assetkit.patch_gltf_vertex_colors()` fixes it for the run and is called before both exports. It patches `primitive_extract.py` `manage_material_info`.
  - After any rebuild, check the colours (`node scripts/harness/glbcol.mjs <mesh> old.glb new.glb`: `COLOR_0` per material). The Mac's export didn't hit this; this machine's did.
- **ambientCG answers Python's default client with 403.** `ensure_tex` now sends a plain browser User-Agent.
- **Headless can't show it.** With a still camera, z-fighting resolves the same way every frame, so frame-to-frame diffs stay clean even on the old houses. And with the camera nudged, every edge flickers. Judge it by the geometry (`zfight.mjs`, `zfightscene.mjs`) and by looking at it.

## The tools

- `node scripts/oth/zfight.mjs <file.glb> [eps=0.004] [--list]` — pairs within eps of one plane, facing the same way, overlapping, by mesh and material (plain and Draco; `draco3d` is a dev dependency).
- `node scripts/harness/houseflick.mjs <outdir>` — the houses with the camera nudged each frame: a flicker map per view (env D, N, NEAR).
- `node scripts/harness/glbcol.mjs <mesh> a.glb b.glb` — a Draco GLB's vertex colours per material, old against new.
- `node scripts/harness/zfightscene.mjs` — every mesh in the loaded world (not the instanced ones). `CARONLY=1`: the player's car after a set of dents. `EPS`, `Q` (extra URL params).

## Costs

- **Car load:** +13–73 ms a car on the laptop (11–25 % more triangles on the car's body; the off-roader 19.4 k → 29.8 k).
- **Damage:** the per-vertex dent walks those extra vertices too.
- **Buildings:** no change in triangles or draws.
- **fps:** none. ULTRA, the morning's build against today's, interleaved: mean 3.997 against 4.005 ms, the car's view 6.78 against 6.63 ms (`docs/PERF.md`, 2026-12-03).

## What's left

**The sweep (2026-12-03):** `zfight.mjs` over every `.glb` under `src/assets/models/`. Nothing left over ~0.1 m² that can
show: `places.glb`'s millions of cm² are its buildings against EACH OTHER (each one lies at the file's origin, the game
puts each in its own place); `debris.glb` and `gear.glb` the same (pieces side by side); the guns' pairs are under a
square centimetre, inside their own grips. What's real is the list below, all small and rarely seen.

- Every car's chassis rails overlap each other by 166 cm² (`body.0xx[steel]`), under the car and rarely seen.
- The trapper's cabin's logs (tubes): 18 pairs. The stone ruins: 3 each.
- Far pieces moved whole after the collapse by 2–10 cm (about a pixel at 70 m); the eave's last strip of deck deleted with the sheet that mostly covered it.
- The car's slivers along the cabin's edges, under a dent.
