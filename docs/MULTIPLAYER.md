# overhill — the shared valley: claim, gather, build (the plan, 2026-11-08)

The user (2026-11-08): friends in one valley; **cut trees, mine stone, haul it with the jeep and a trailer, mark a
territory anywhere with a Blender-like dashed round brush, and build on it** — pave stones, a house, a garage, dig a
lake, plant things. Materials come from the land (hills, quarries, the woods) **or from someone else's place**: inside
your territory, while you are there, nobody can take your things; while you are away, they can. **What we build must
look good** — finished-game quality, not the flat-shaded kit the valley's places use today.

The first step is the **server** (Rust, `backend/`). Everything below is the order the rest follows.

## 1. The loop

```
 gather ──► haul ──► stockpile ──► build ──► (defend / raid) ──► gather more
 axe: trees → logs           the trailer        in your claim        the house, garage, paving, lake, garden
 pick: rocks → stone         (40 units)         (unlimited,          the bigger the place, the more it costs
 scrap: the mine, ruins      on foot: 4         stealable when       to keep it stocked
   → metal                                      you're away)
```

- **Materials (v1):** wood, stone, metal. More only if a building needs one (glass, from sand at the river?).
- **Trees:** walk up with the axe → a few swings → the tree falls (a physics body for 4 s, then logs). It is gone for
  everyone in the world; it regrows after a while unless it stood inside someone's claim (they cleared it).
- **Stone:** small stones picked up by hand (1 each); boulders and the quarry faces broken with the pick (they shrink,
  then are gone and come back later). **Metal:** scrap at the mine site, the ruins, the garage.
- **Carrying:** on foot 4 units (a log on the shoulder, stones in hand: you see it). **The trailer:** hitched to the
  jeep's tow ball (a Rapier joint — it swings, it can jack-knife, the winch can pull it out of mud), 40 units, the load
  drawn on it (logs stacked, stones in a crate). Unload at your stockpile.
- **Stockpile:** a visible pile in your claim (log stack, stone heap, scrap crate — it grows with what's in it). The
  builder spends from it.

## 2. Territory

- **The brush** (Blender's): a dashed ring drawn ON the ground (in the terrain shader — no geometry, it follows every
  bump), an inner ring for the falloff. Scroll / `[` `]` resize it, the mouse (or the screen's centre on the chase
  camera) moves it. The same brush is every tool's cursor.
- **Claiming:** the CLAIM tool sets a circle (radius 12–40 m to start, larger as your place grows). A flag pole
  goes up at its centre. It may not overlap another claim; not on a bridge, a road's centre line, the water or a
  named place (the client checks the map; the server checks overlap and size).
- **Guarded:** a claim is guarded while its owner is **inside it**. Then nobody else can take from its stockpile or
  pick up its loose things. When the owner leaves (or goes offline), it can be raided — **stockpiles and loose
  materials only; buildings are never destroyed or taken.** A raid shows on the owner's screen ("ARUN IS AT YOUR
  CAMP") and on the map.
  - *To settle with the user:* does "away" include being offline? The server has the switch (`offline_guard`, per
    world; off by default = the user's rule as stated). A raid cap (take at most half a pile per hour) is the other
    lever, if it gets mean.

## 3. Building

- **Tools (the build wheel, Tab):** CLAIM · BUILD (pieces) · PAVE (stone, gravel, planks — painted into the ground) ·
  SHAPE (raise, lower, flatten, smooth) · WATER (dig a pond: lower + a water surface at the level you set) · PLANT
  (trees, hedges, flowers, a vegetable patch) · REMOVE (half the cost back).
- **Pieces, snapping:** a ghost of the piece follows the brush, green when it fits and you can pay, red when not; R
  rotates (15° steps, Shift free); walls snap to foundations, roofs to walls, doors / windows into wall openings
  (sockets in the kit). Whole prefabs too (a cabin, a garage, a shed) for players who don't want to build piece by piece.
- **The ground:** shaping works on the 2 m height grid inside your claim only; the server keeps the edited heights
  (a delta per cell, cm), the clients rebuild the height texture region, the physics tile and the grass / trees there.
  Paving is a paint layer per claim (the existing `paveTex.ts` surfaces), so a path blends into the ground.

## 4. The look of what's built (the hard requirement)

The valley's places today are code-built (`Kit.ts`: flat-shaded, vertex colours). The building kit is **modelled**:

- **Blender, by script** (`scripts/oth/buildkit.py`, like `caves.py`): every piece with real detail — log walls with
  notched, overhanging corners and visible log ends; stone foundations of individual stones with mortar; timber posts
  with bevels; shingle / tin roofs as geometry with an eave and a ridge cap; windows with frames, mullions and glass;
  doors with planks and iron. Bevelled edges everywhere (no CG-sharp corners). Ambient occlusion baked into the
  vertices. Exported as Draco glTF, three LODs a piece.
- **Materials:** PBR (albedo + roughness + normal) from CC0 scans (Poly Haven / ambientCG: weathered wood, stone,
  shingles, rusted tin) packed into one texture array; 1K on the PC, 512 on phones, KTX2 later. Each source gets its row
  in `docs/ASSETS.md`. Weathering by world-space noise (moss low on the north side, sun-bleached tops) so no two
  walls are the same.
- **Into the land:** foundations sink below the ground, a dirt / trampled ring is painted round them, grass is cut
  under them — no "sticker" (the user's rule for the cave hill applies here too).
- **The renderer:** one instanced draw per piece type per LOD (a whole village is a few dozen draws), lit by the same
  sun, sky light, fog and terrain shadow as everything else; night windows glow like the valley's cabins. The textured
  PBR path in `gfx` (`gltf.ts` `MeshStandardMaterial`) is checked and brought up to the terrain's light first.
- **Cost, measured** (CLAUDE.md): a full base (≈ 300 pieces) in view ≤ +0.3 ms at ULTRA 1080p on the PC and ≤ +2 ms
  on the phone at its tier; screenshots in headless Chrome for every piece and a whole base at noon, dusk, night, rain.

## 5. The server (`backend/`, Rust) — first

- **axum + tokio**: HTTP (accounts, saves, worlds, the build catalogue) and one WebSocket per player in a world.
- **One task per live world** owns its state; clients send intents, the server checks them (distance, ownership,
  cost, guard) and broadcasts the results. **The server decides** what exists (trees cut, stones left, claims, pieces,
  stockpiles, inventories, terrain edits). **Each client drives its own vehicle** (Rapier stays in the browser) and
  sends its pose 20× a second; the server relays every pose to everyone (binary, 36 bytes an entity) and sanity-checks
  speed (no teleports).
- **The map on the server:** it loads `public/oth/<map>/height.bin` + `meta.json`, so it knows the ground (flatten,
  "are you near that tree?", spawn heights) — the same data the client draws.
- **Storage: SQLite** (`overhill.db`): players, saves, worlds, and the worlds' things as rows (claim, piece, drop,
  stump, node, inventory) written as they change; a restart loses nothing.
- **Accounts (v1):** a name and a random token kept in the browser (no passwords yet). `PUT /v1/saves/:player` takes
  `save.ts`'s `Progress` as it is.
- **Worlds:** made by a player (name, map), joined by a 6-letter code; up to 16 players.
- Protocol and API: `backend/README.md`.

## 6. The order

| step | what | done when |
|---|---|---|
| **0 ✓** | **the server** (2026-11-08): accounts, saves, worlds, rooms, poses, the rules (claim / guard / steal / gather / build / shape / pave / ponds), SQLite, tests | done: `cargo test` (9 unit + `tests/flow.rs`: two players over real sockets fell, haul, claim, build, get raided, survive a restart); smoke-run on the real valley's ground |
| **1 ✓** | **co-op** (2026-11-08): `src/net/` (api, wire, pose, Session — all binary), the title's CO-OP screen (name, host, join by code, your worlds with who's in), the others drawn (`oth/Remotes.ts`: their car in their colour with rolling, steering wheels and night lamps, the walker striding, the rider on the bike), smoothed 100 ms behind, solid in our physics, name tags, on the map and the minimap, the HUD chip (world · code · players · ping) | done: `scripts/harness/coop.mjs` (two Chrome profiles: see each other where they are, 38 m drive seen smooth — worst frame-to-frame step change 0.13 m, stopped within 30 cm, a car can't drive through a friend's, on foot and on the bike seen), `coopmenu.mjs` (the screen as a player uses it), `coopcost.mjs`: a friend 12 m away in view (walker + car) **+0.30–0.35 ms** at LOW / ULTRA 1080p on the PC (their skeleton every 2nd frame past 30 m, every 4th past 80, none out of view). Phone: to measure (step 2's harness) |
| 2 | gathering: the axe and the pick on foot, trees falling, logs and stones in hand, the trailer hitched to the jeep, its load drawn | a trailer of logs driven from the woods to a stockpile, measured |
| **3 ✓** | **the brush + claims** (2026-11-08 — done before step 2: the user's "complete" is this): **B** (or the action wheel's BUILD) — the builder's view (the chase camera up and back, `ChaseCam.aerial`), the cursor free, THE BRUSH under it (`GroundRing.ts`: Blender's dashed ring on the ground with its falloff ring and fill, amber / red with the reason: too far, too close to someone's land, on the water, under a car, in a tree's branches, on a boulder); wheel / [ ] / − + size it; click (touch: tap the ground, then PLANT FLAG) plants it. **THE FLAG** (`Claims.ts`): a cairn, a steel pole with a brass finial, a cloth in the owner's colour with a pale ring emblem, waving down the wind, lit as the valley is; stakes every ~9 m with a rope between in their colour, the edge a dashed ring on the ground when near; the pole solid (made only once no car of ours is in it). Onto someone's land: "Asha's land · guarded — they're home" / "open — they're away"; the chip says where you are; "Ravi took 2 wood from your land!". **THE MAP** draws each claim (its circle, dashed edge and flag in the owner's colour, a "Asha's land" tag); **the minimap** too. Del twice gives your land up. | done: `claimtest.mjs` (two players: B → brush → click → the flag for both, on both maps, "Asha planted a flag"; B can't overlap — brush and server agree; B's own 99 m off taken; Del twice → gone for both), `phonebuild.mjs` (412 × 915 touch: tap, PLANT FLAG, still yours after a reload). A claim in view: **+0.004 ms LOW, +0.03 ms ULTRA** (1080p, ABBA × 3 — noise) |
| **1b ✓** | **the character** (2026-11-09 — before the rest, the user: "making our human a perfect playable char … even I don't like to use that char"; then: a white guy of about 30, "good jaw line and perfect body", "wear pants and a shirt", "even with shirt and pants his body must show — the aesthetic body"): the Meshy-made Trail Warden (a decimated AI scan painted by region — ragged colour edges, mitten hands) replaced by **the hero**: Quaternius's CC0 Superhero male with his beard and parted hair, **dressed by `scripts/oth/hero.py` on his own body** — his build made a fit man's, not a bodybuilder's (`BUILD=0.35`, the user: "too much muscle", "the shoulders are too big and wide, not like a human": the arms moved in 2.9 cm a side — shoulder joints ±0.183 m — the girth eased most on the shoulders and arms, the trapezius' slope lowered; `screenshots/character/build_compare.jpg`) and a short-sleeved olive shirt that shows it without every cut (`FIT=0.6`); then ("the hands a bit big / stretched", "the shoulders always look lifted — 10 → 8") the hands scaled about the wrist (`HAND=0.83`) and every clip's clavicles tipped 9° down (`SHOULDER_DROP`); then ("the arm is too long and the shoulder a bit forward — check human anatomy") MEASURED against Drillis & Contini / Winter: the pack's forearm was as long as its upper arm (0.244 / 0.251 m, 0.97 — a man's ~0.8), so the upper arm set to 0.290 m and the forearm 0.232 (`UPPER_ARM` / `FOREARM`: the elbow at the waist), and standing he held his shoulders 5 cm in front of the ear's line — the clavicles turned 15° back in every clip (`SHOULDER_BACK`: now on the ear's line, 1.2 cm behind the neck); `screenshots/character/proportions.jpg`, indigo jeans, a belt, tan boots; ambientCG's CC0 cloth; his normal map now lit in the game (`Vehicle.ts` USE_NORMALMAP_OTH: a tangent frame from the screen-space derivatives). Tried and set aside on the way (`frontend/screenshots/character/options_considered/`): Microsoft Rocketbox's avatars (`scripts/oth/rocketbox.py` — dated faces), Mixamo's, Sketchfab's free rigged men, MakeHuman | done: `scripts/harness/charshot.mjs` (round him, the face, walking, running, at the wheel; noon and dusk — `frontend/screenshots/character/`); `charcost.mjs` (uncapped 1080p, ABBA × 3, drawn vs not): **+0.023 ms LOW, +0.029 ms ULTRA** (measured at BUILD 0.6; 0.35 draws the same triangles and textures — an ULTRA re-run was spoilt by another app on the GPU) (the Meshy one: +0.016 / +0.022; 16.7 k triangles vs 12.1 k, two texture fetches, +16 MB GPU memory for the two atlases). Next for it: the stopped-bike pose (he stands beside it — the old model did too); a choice of looks for co-op players (colours, the other hairstyles) |
| **2a ✓** | **gathering on foot** (2026-11-09, `frontend/src/oth/Gather.ts`): E does what's nearest (the prompt / the touch pill says what) — **CHOP** a tree (three swings: Mixamo's axe swing, the axe in his hand; it **falls** for everyone — `Trees.fall`, the tree's own shader tipped about its foot, away from whoever cut it — its trunk gone from the physics, a **stump** left, its logs where it lands), **MINE** a boulder (the pick: a stone a blow, `rock:<i>` worked out → back in an hour), **PICK UP** a pile (4 in your arms: the carry pose over the walk, the HUD's HANDS chip), **STOCK** at your flag; **H** puts down. Piles, stumps and stockpiles (logs between stakes, a stone heap, scrap) tread the grass flat (`Rocks.mark` + `Grass.refresh`). THE LOOK (the user: "realistic … not boxes"): every piece MODELLED in Blender (`scripts/oth/gather_assets.py`: fir-bark logs with ringed ends, broken stones, a flared stump, a forged axe and pick, rusted scrap, stakes — ambientCG scans baked into one 1024² colour + normal atlas, 30 kB of Draco) and drawn as the hero is | done: `scripts/harness/gathertest.mjs` — two players: A chops (3 × E) → the tree down for A and for B, 6 logs where it stood, A picks up 4 (carry pose, HUD), plants a flag, stocks them → B sees the stockpile, A mines a stone, puts it down → B sees it; no page errors. Shots: `frontend/screenshots/gathering/`. Cost: nothing on the ground → nothing drawn (one tile lookup a frame for the prompt); a pile / stump / stockpile is one draw each (≤ ~2 k triangles); the falling tree one draw for its 4 s |
| **2b ✓** | **the trailer** (2026-11-09, `frontend/src/oth/Trailer.ts`): MODELLED (`scripts/oth/trailer.py`: a steel-framed plank bed on two wheels, fenders, a drawbar, the coupler, a jockey wheel — one colour + normal atlas); hitched to the jeep's tow ball by a Rapier spherical joint (it follows, swings and jack-knifes; its wheels a ray-cast vehicle), reversing onto the ball hitches it; on foot at the coupler **E** unhitches (the jockey wheel comes down) / hitches; logs and stones go into it from a pile beside it, from your arms, and out into your stockpile (the server's `stow`: within 6 m of it); its load drawn on its bed and its mass with it; the chase camera pulls back while towing; the others see it behind your car (pose slot 2, `FLAG_HITCHED`) | done: `scripts/harness/trailertest.mjs` — A drives off towing (it follows at the drawbar's length, on its wheels), B sees it, A unhitches at the coupler, fells a tree, loads the logs into the trailer, plants a flag, unloads into the stockpile → B sees the wood; no page errors. Shots: `frontend/screenshots/trailer/`. Cost: not yet measured on its own |
| **4 ✓ (the kit)** | **the building kit** (2026-11-09): `scripts/oth/buildkit.py` MODELS the 25 pieces in Blender (`src/assets/models/kit/kit.glb` + `kit.json`, 440 kB, 61 k triangles in all): log walls of real logs (notched, overhanging corners, end grain), fieldstone walls, plank and garage walls, windows (frame, mullions, glass, shutters), board doors on strap hinges, shingle / tin roofs in courses with fascia and ridge, a chimney, stone and timber foundations, plank floors, stone steps, a porch deck with its own steps, **a porch roof** (posts, knee braces, a beam, rafters, a shingled lean-to under the eave), rail fence and gate, a dry-stone wall, a jetty, a fire ring, a lamp post. TILING ambientCG scans (1 K each, `src/assets/textures/kit/`) + AO baked into the vertices; drawn per claim merged per material (`Pieces.ts`). THE BUILDER (`Builder.ts`, B → pieces): a ghost green / red with the reason; foundations to the 3 m grid, walls to its edges (stacked into storeys), roofs onto walls, **a porch snapped to the outside of the wall nearest the cursor at the floor's height**; Click places, X removes, R turns; the list is what the kit models (benches, plants, prefabs come with step 6). Solid: walls, foundations, posts; doorways open; **steps and the porch's steps are ramps under their treads** (a capsule caught on each riser) — and the walker's grounded press eased (−2 → −0.3 m/s: projected on a slope it slid him back, a 32° stair walked at a fifth of the pace — every hill walks better for it) | done: `scripts/harness/buildtest.mjs` — two players in a creative world: A builds a log cabin by the builder (19 pieces: foundations, a door, windows, roofs, chimney, porch and its roof, fence and gate, fire ring, lamp), B sees every piece, A walks into a wall and stops, walks up the porch and through the door; no page errors. Shots: `frontend/screenshots/building/` (in game + the Blender previews `kit_*.png`). `buildcost.mjs` (the homestead in view, uncapped 1080p, ABBA × 3–4): **+0.32 ms LOW, +0.61 ms HIGH, ≈ +1.2 ms ULTRA** (noisy: another run read −2.4), **+12 draws, +58 k triangles** (colour + shadow). Over the plan's +0.3 ms for a base — so (2026-11-09, step 5's pass) **a FAR LOD**: every piece decimated in Blender (`assetkit.far_lod`: its small loose parts dropped, ~15 % of the triangles), a claim's far set drawn past 45 m off its bounds (`Pieces.lod`). Measured again with the culling fixed (below, step 5): **near +0.105 ms LOW, +0.082 ms ULTRA; from 90 m +0.013 / +0.025 ms (8 k triangles, not 58 k)** |
| **4b ✓ (the houses)** | **the valley's own buildings MODELLED** (2026-11-09, the user: "the houses, the broken house, the ghost / terror houses are all boxes and look unreal — make those good quality"): `scripts/oth/places.py` models 11 buildings in Blender, sized and laid out as `Locations.ts` had them (doors, windows, chimneys, porches where they were): the **trapper's log cabin** (notched logs, a log gable, a fieldstone chimney), the **pond cabin** (red lapped clapboard, green shutters, a stovepipe), the **birch cabin** (slate board-and-batten, a green tin roof), the **old hut** (a mustard clapboard ruin: boards bare or gone, the roof sagging and holed to its rafters, the porch fallen), the **ranger station**, **the Hollow House** (two storeys gone grey, broken and boarded windows, one upstairs that holds a cold light at night), **the hamlet's cabin**, the **stone house ruins** (big, small: fieldstone walls broken to a ragged skyline — each section one solid, so the baked occlusion doesn't band it — a gable alone, the chimney standing, rafters fallen, rubble), **the barn** (half its tin gone, rafters bare, a door hanging) and **Hank's garage** (doors swung open, a sign board, a lean-to). The kit's scans shared (one more: `WoodSiding009`, a pale clapboard — the PAINT and the AO are baked into the vertices, so every colour of house is one draw); 1.6 MB of Draco, 192 k triangles in all (a cabin 15–31 k). In the game (`src/oth/Buildings.ts`): Locations' `Ctx.model` places them, Landmarks merges each place's per material and culls them with it (hills, reach); the glass stays the landmarks' (places.json's panes: lit windows glow from dusk, the eerie one gutters); colliders and clearings as before; `?models=0` brings back the boxes | done: `placeshot.mjs` (every cabin, the ghost house, ruins, ranger station, garage, hamlet — noon and 21:30): `frontend/screenshots/places/` (+ the Blender renders `blender_place_*.png`); `buildtest.mjs` still passes. `placecost.mjs` (5 places from 18 m, uncapped 1080p, ABBA × 3, models drawn vs hidden): **+0.59 ms LOW, +0.27 ms ULTRA; +9 draws / +31 k triangles at LOW (+16 / +60 k at ULTRA, with the shadow pass)**. **Then (2026-11-09, with step 5): a FAR LOD** for each (places.py `far_lod`: 1.2–3.9 k triangles a building, drawn past 70 m — `Buildings.FAR_M`, Landmarks.cull), **the smaller buildings MODELLED** (the OUTHOUSE with its moon, the mine's TOOL SHED with its door hanging and the stone POWDER HOUSE, the lake's FISHING HUT, the RIVER SHELTER of notched logs) **and the yards' props** (wooden BARRELS, ribbed steel DRUMS, WOODPILES of split billets, the '50s PICKUP and its WRECK — hood up, tyres flat, a wheel gone, rust): Kit's `barrel` / `woodpile` / `pickup` offer themselves to a model sink while a place is built (`Builder.sink`, moved by `sub()`), so every place's props are the models; each placement PAINTED its own colour (the BODY paint marked in the vertex alpha — Buildings.ts `painted`). 21 models, 2.3 MB, 213 k triangles (+ 24 k far). Re-measured (`placecost.mjs`, the culling fixed): **from 18 m +0.076 ms LOW, +0.050 ULTRA; from 100 m (the far LOD) +0.022 / +0.13 ms — 5.8 k triangles a place, not 31 k**. Shots: `screenshots/places/blender_place_*.png` |
| **5 ✓** | **the ground: SHAPE, PAVE, WATER, PLANT** (2026-11-09; the user: "production-ready animation … good-looking quality things, not just squares"): build mode's **GROUND** tab (**G**; touch: Ground) — nine tools, 1–9 or Tab, the brush's size on the wheel, hold the button to work: **RAISE**, **LOWER**, **FLATTEN** (to the height where you pressed — a yard, a floor), **SMOOTH**; **PAVE** stone (the places' flagstones, laid square to your land), gravel (the tracks' gravel), bare earth (a bed), **ERASE**; **DIG A POND** (one click: a bowl under the waterline of its lowest rim — the server's, fixed: on a slope the water stood under the dug floor — the water FILLS it over 3 s). The client (`oth/GroundEdits.ts`): the server's cells into the box's height grid — the GPU's R16UI heights and normals only the rows touched re-sent (`Texture.updateRows`: texSubImage2D, not 8 MB), the terrain's culling bounds widened, each edit EASED in (0.45 s, the ground heaves / sinks), then what stands on it follows: the physics' heightfield tiles rebuilt, trees and boulders moved with the ground (and their hulls), the grass and the ground cache re-baked, the claim's flag rebuilt on it; the paving into the trail texture (G stone, R gravel, B earth — the map's own back on erase / when the land's given up); the ponds' water ground (`waterTex`) and a disc of the lake's water (`Water.addDug`), water to the walker and the car (`MapData.dug`). **PLANT** is the kit's: `buildkit.py` models a FIR and a BIRCH sapling, a clipped HEDGE (snaps to the grid's edges like a fence), a FLOWER BED in a ring of stones (daisies, buttercups, poppies, asters) and a VEGETABLE PATCH in a board edge — cut-out leaf cards on a CC0 leaf atlas (`plant_atlas.py`: single leaves cut out of ambientCG's scans and laid as a plant lays them), their normals bent out from the plant's middle, ALPHA_CUT, both sides, SWAYING in the wind (gusts and a flutter, by height up the plant — the AO's alpha). **THE MOTION** (production feel): a piece set down DROPS in and settles with a squash, the dust thrown up where it lands; a plant GROWS up out of the ground with an overshoot; one taken down SINKS away; the hero swings his pick into ground he shapes and stoops to lay paving or a piece (`Gather.work`); dust where the ground moves (`Dust.puff`). **THE FLAG** moved out of the middle (`Claims.flagSpot`: 4 m in from the edge, the flattest of eight bearings from one its id picks — the same on every client; its stockpile beside it): a house goes up in the middle of your land, not round the pole (the builder keeps pieces off the flag). **ALSO FIXED on the way** (`gfx/scene.ts`): every frustum-culled mesh placed off the origin was culled at TWICE its position (PlayCanvas carries a custom box through the node's transform itself — we gave it one already in world space) — the pond was never drawn; the culling is right now for every moved mesh | done: `scripts/harness/groundtest.mjs` — two players in a creative world: A opens GROUND (G, 3 = flatten), flattens a yard (to within 2 cm), raises and smooths a mound (+2.3 m), paves a stone yard, a gravel path and an earth bed, digs a pond (it fills: water over the bowl), plants a hedge, a flower bed, a vegetable patch, saplings, sets a jetty on the pond, a fire ring drops in (`5_drop_*.png`); B sees the same ground under the same points, the pond, the 13 strokes, every piece; A stands on the raised mound (the physics rebuilt); no page errors. Shots: `frontend/screenshots/ground/`. `buildtest.mjs`, `gathertest.mjs` still pass. Cost (uncapped 1080p, ABBA): a garden on top of the homestead (28 pieces: 3 hedge sections, a flower bed, a vegetable patch, 4 saplings) **+0.149 ms LOW, +0.164 ms ULTRA** for all 28, +15 draws, +63 k triangles (`GARDEN=1 buildcost.mjs`, 5 rounds); an edit easing in: its rows re-sent and the normals' mips rebuilt for 0.45 s, then one heightfield tile rebuild and one re-bake of the ground cache's six finer levels (a hitch on the frame it settles, not measured on a phone yet) |
| **5b ✓** | **the helper bot** (2026-11-10, the user: "in multiplayer it will play around automatically … travel around, gather things and build his own place, only in the valley … once he completes building something he will destroy it and go to another place and do other things, like plants … in settings I can turn it on and off"): `frontend/src/oth/Bot.ts` — SETTINGS › CO-OP › HELPER BOT (or `?bot=1`). A second player run from **this tab**: his own account (`net/api.ts` `botAccount`: "Asha · bot", kept in localStorage beside ours), his own WebSocket into the same world (joined by its code), on foot — his pose 20 a second — and the same intents a player's keys send (cut_tree, mine, pick, deposit, claim, place, pave, pond, remove, unclaim): the server can't tell him from anyone, everyone sees him (the map, the minimap, his tag, trees falling, his flag and stockpile, every piece dropping in) and **the chat says what he starts and finishes**; a HUD line under the co-op chip (`.oth-bot`) says what he's doing now. THE LOOP: a place (flat dry ground in the valley — not the desert — clear of the tracks by his land's radius, the named places, the hidden basins and anyone's land, with woods and boulders near; 120–550 m on, the first 40–220 m from us) → walk there (round water and steep ground; rivers by the nearest bridge, on its deck) → his flag (16 m) → a project, in turn: **a stone cottage** (a door and windows, a shingle roof, a fire ring, a bench, flowers), **a log cabin** (two cells, a stone doorway, a porch with its roof, a woodpile), **a garden** (a hedge ring, flower beds, vegetable patches, saplings, a gravel path, a pond — pulled in until it fits his land), **a camp** (fire ring, benches, table, woodpile, a rail fence, a dry-stone wall, saplings) — each piece through the builder's own snapping (`Builder.ts` `placementFor`, pulled out of the builder for both), what it costs GATHERED first (a tree chopped → its logs picked up 4 at a time; a boulder mined a stone a blow; hands always filled, carried to the stockpile) → done: he looks it over, takes it down piece by piece (half back), gives the land up and walks on. **No metal**: the game can't gather it yet (no scrap on the client), so outside a creative world his projects use wood and stone only. **Off**: his pieces and land taken down at once (remove / unclaim ask no distance), then he leaves; left by a closed tab, cleared when he next comes. `?botspeed=N` (his feet ≤ 90 m/s, the server's limit, and his pauses N× quicker), `?botfirst=0–3`, `?botlog=1` | done: `scripts/harness/bottest.mjs` (an ordinary world, 6×; one player watching): he joins and is seen, claims, gathers, builds, finishes, takes it down, gives it up and claims a new place 128–451 m on; the setting off leaves nothing of his; no page errors. All four projects built (`FIRST=1 CYCLES=3`: the cabin 13 pieces, the garden 15 + 3 paving strokes, the camp 12; `FIRST=2`: the garden with its pond; the cottage 9 in two runs). Shots: `frontend/screenshots/bot/`. **Cost: not yet measured** — his work is a 50 ms timer (a few height / water look-ups a step; a place search ≈ 500 candidates when he moves on) and one more remote walker drawn (step 1's +0.3 ms for a friend in view); to measure with `coopcost.mjs`-style A/B, PC and phone |
| **5c ✓** | **the weapons between players** (2026-11-24 — the companion branch's weapons in co-op): what each holds and aims seen (`armed`, the pose's bit 7), their shots seen (`shot`: the flash, the tracer), hits checked by the server, which owns the health (`hit` → `health`, `down`, `up` — `backend/src/weapons.rs`); downed, you lie 5 s and come back at your camp or by your car (the PC's build of the fight, kept on the merge — WEAPONS.md "Co-op"). The others' cars solid as their own shape and dented as their games say (`dent`) | done: `scripts/harness/coopfight.mjs`, `cargo test` (`a_shoots_b_down_and_b_gets_up`, golden); `docs/WEAPONS.md` "Co-op" |
| 6 | prefabs, more pieces, the map's view of claims, raids' history, balance | — |

## 7. Playing together, measured (2026-11-24)

The user: "play simultaneously with players and do things and check all syncs, and tick rate issues". `scripts/harness/
syncplay.mjs` (+ `syncchecks.mjs`): three players, **each in their own browser** (a tab behind another draws no frames —
its pose stops), all moving at once (A drives, B runs, C rides the motorbike), each page recording every frame where it
truly is and where it sees the others, against the machine's one clock; then the things done together; a late joiner;
a reload.

| found | measured before | what was done | after |
|---|---|---|---|
| **the send rate** | 13–16 poses a second at 60 fps, not 20: the timer was reset to 0 on each send — three frames came to a hair under 50 ms and it went every 4th | the time left over carried to the next (`Coop.frame`) | 20.1–20.3 a second |
| **a stutter at the tick rate** | 4.1 cm RMS on a runner (the error's quick part, its 250 ms average taken away): poses were placed on the server's tick they were passed on in — at 20 a second each way, unsynchronised, two of a player's poses fell in one tick (the first lost) and none in the next | each pose carries the sender's clock (`t`, ms, 2 bytes — `proto.rs`, `pose.ts`); each player is played back on their own clock, a little behind: their poses' spacing + how late they've been arriving (`Session.ts` `Clock`) | 0.8–3.8 cm RMS; lag 100–165 ms |
| **far players (> 300 m, 5 a second)** | drawn 100 ms behind → mostly extrapolated, then held: jerks | the delay follows their spacing: ~400 ms far | interpolated |
| **cars launched at the start** | everyone starts on the same track: the last to come spawned INSIDE the others' cars — solid in its physics — and its car was thrown 850 m (measured) | a newcomer's car set down clear of the others' (`main.ts` `spreadOut`, once their poses are in); another's solid made only once it's clear of our car and us (`Remotes.clear` — the flag pole's rule) | none in any run since |
| **a late joiner** | saw fists in every hand, every car whole, nobody hurt or down | the server tells a newcomer each one's car, its dents, weapon, health, who's down (`world.rs`, after the welcome) | `a_newcomer_is_told_…` (cargo test); D in `syncchecks.mjs` |
| **a reload healed you** | health was the connection's: leave and come back → 100, up at once | kept by player for 10 minutes after they leave (`World.lost`) | B 75.2 → reload → 75.2 |
| **a still player's poses counted in their spacing** (merge round) | standing, a player sends one a second: their `gap` rose to ~1 s, the delay to its 420 ms cap — and once they moved it eased back at 50 ms a second, 7 s: lag 190–335 ms in every run | only their moving poses' spacing counted (< 300 ms apart: 20 a second near, 5 far — `Session.ts`); nothing to draw late of one standing still | lag 80–135 ms; error 1–11 cm RMS (was 25–65) |
| **off the bike, drawn 4.5 m on** (merge round) | getting off, the walker stands 2 m from the seat in one tick: the others carried that step on as a 40 m/s run, 4.5 m past them, and held it there a second (their next pose — they stood still) | a change of what they're on is sent as a jump (`FLAG_TELEPORT` — `Coop.frame`), and never carried on across (`Track.at`) | snapped beside the bike |
| **another's car solid: 6.8 ms to make** | made for everyone the moment they came, however far (the exact shape: a triangle mesh + its sections) — a stall per player joining, on a phone several times that | made within 120 m of us, let go past 160 (`SOLID_NEAR`, `SOLID_FAR`) | made only for those who come near |

**On a bad line** (`LAGGY=B,C` — two players through `scripts/harness/lagproxy.mjs`, 80 ms + up to 60 ms each way, in
order as TCP keeps it): motion 1.0–2.1 cm jitter, 20 poses a second each, lag 220–355 ms (the line's own two hops and
the playback's buffer; 260–390 before the merge round); every check below passes as well.

**A friend in view costs** (`coopcost.mjs`, uncapped 1080p, ABBA × 3, after the merge): +0.047 ms LOW, +0.132 ms ULTRA
(+0.055 / +0.20 before it; +0.30–0.35 with the box); their posing 0.04–0.05 ms of the CPU a frame.

Done together and agreed on every screen (`syncchecks.mjs`): the weapon in A's and C's hands; B's health after A's
pistol (75.2 on all three); B down when A and C fire at once; a tree B felled; C's land; A's car's dents (identical). A
late joiner D: the weapons, A's dents, the tree, the land. B reloads: as hurt as before; the others have B back; B has
the others, the land, A's pistol.

**The merge round (2026-11-24, later)**: the co-op weapons had been built twice — on the PC and here; merged, the PC's
weapons kept (docs/WEAPONS.md "Co-op"). Played again, three things more were found and fixed:

- **The joiner's car that rocked — its own trailer** (it was "cause not found" above). The car is placed in the air and
  drops (`Vehicle.placeAt`); its trailer was set down behind it as soon as its model loaded, and the tow ball is found
  from the ground under the car (`Trailer.ensureBall`) — the second player's car, placed 12 m on along the track, was
  still falling: the ball 0.6 m low in it, for good. Landing, the coupler was forced into the ground: the car rocked —
  or the pair was thrown a metre up and rolled over, 2 joins in 5 (`scripts/harness/spawnprobe.mjs`; with the trailer
  taken away, none). Now the trailer waits till the car stands on all its wheels, and is set down again whenever the
  car is put somewhere else hitched (`main.ts` `trailerDue`, `Vehicle.onPlaced`): 9 joins of 9 stood.
- **Every co-op trailer was towed on its drawbar** — the same low ball on the first player's too: at rest 0.0 m over
  the ground, not 0.5 (`scripts/harness/towprobe.mjs`); the car pulled it at 9.8 km/h on full throttle. Now 0.49 m,
  51.6 km/h. (`trailertest.mjs` drives at a towing pace now: held down, it went off the track through a fence.)
- The two in the table above (a still player's spacing; off the bike).

Not tried on phones or over a real network (everything here is one machine: a round trip of ~1 ms).

## 8. The sky and the cars' damage, minute by minute (2026-11-25)

The user: "check whether weather change and day light are properly synced with all multiplayers, and car damage
also … check every minute this is synced in all multiplayer users with no lags or jittering."

**The sky was not shared at all.** Every game ran its own clock (from its save or `?hour=`) and rolled its own weather
spells from its own seed: two players stood at different hours under different skies. Now the world owns them
(`backend/src/sky.rs`): the server runs the very clock and weather `Atmosphere.ts` runs and tells everyone `sky` on
joining, every 5 s and at once on a change; each game runs its copy between (smooth, no spell of its own), the hour
eased to the server's word. A change anywhere is the world's: G (the time), Shift + G / K (the weather), a rest at
camp (the hour you rest to, or the weather waited out) — `Session.setSky`, told to all. T (stop the clock) does
nothing in co-op. Found on the way, solo too: **"Wait out the weather" could bring rain** — settling the sky ran the
spell's own clock 400 s on, so a new spell (45 % clear) rolled at once; settling no longer runs it.

**Car damage: three blows never reached the others.** The crashes, rounds and repairs were on the wire (`dent`); not
a **hard landing** (`CarDamage.landing` — the bent axle, the burst tyre from a jump), nor the car **going up** (a
newcomer, replayed the blows that lit it, saw it burn again and go up a second time). Both are `dent` kinds now
(`land`, `blast`); a newcomer is told up to 160 blows (64 before — a wreck with its landings is more).

**`scripts/harness/skysync.mjs`** — three players for 5 minutes, each in their own browser; each page asks for a
different hour on the URL (the world's must win). Each minute one thing changes, then every page is checked, sampled
at once: the hour, the weather, the cloud / rain / wet; A's car on every page (the crush, each pane by where it is,
each lamp, each wheel's bend / flat / jam / off, the engine, burning, a shell); no camp prompt; 12 s of all three
moving (the lag and jitter of each pair, as `syncplay.mjs`). Minute 1 B presses G, 2 C pins rain, 3 A's car takes
crashes, a round and a hard landing, 4 D joins late, 5 A's car catches fire and goes up, then is mended. 46 of 46:

| minute | hour | weather | cloud | rain | lag (ms) | jitter (m RMS) | differences between the pages |
|---|---|---|---|---|---|---|---|
| 1 | 17.63 | auto | 0.22 | 0.00 | 120 | 0.037 | hour < 0.01 game-min, the rest 0 |
| 2 | 18.13 | rain | 0.48 | 0.00 | 100 | 0.009 | 0 |
| 3 | 18.67 | rain | 0.95 | 1.00 | 100 | 0.008 | 0 |
| 4 | 20.57 | rain | 0.95 | 1.00 | 145 | 0.030 | 0 (D's too) |
| 5 | 21.75 | rain | 0.95 | 1.00 | 85 | 0.022 | 0 |

A's car the same on every page each minute — in the first run A crashed on its own driving and the copies matched
that too. (The first run "failed" on the panes: compared by their order in the list — your own car's driver's door is
its own piece, so its pane comes last; the copy the others draw has every door in the body. Compared by where they
are, the same.) `syncchecks.mjs`'s dent check measured the cracked glass's marks, which read 0 once a pane is out — a
car that had already crashed showed "no dent" on every page; it measures the crush and the panes' states now.

**The camp prompt** (C · Pitch camp / Rest at …, and its CAMP button) no longer comes up whenever you stop —
commented out at the user's word (`main.ts`, the HUD's slow parts); C still opens the camp.

Not shared: a blow while your own door stands open (it misses the door here, not on the others' copy). The sky is
kept in memory only: a restarted server starts at 15:30, clear.

## 9. The tow rope between players (2026-11-25; FROM THE SEAT since 2026-12-10)

**Since 2026-12-10 — from the seat** (the user: "now the user needs to get out of the car to do that, so remove that:
click a key and the mouse pointer becomes a small circle, and we can point it at trees and tree stumps — the rope ties
a knot there, and we click the same button to pull. On cars: click a car and it gets attached to the other car's back;
then that player can pull you to a garage so you can repair. High-power cars can help others climb hills, like fully
upgraded cars"). The by-hand flow below — the walk, the carry, the four Blender moves, `rope.glb` — is GONE from the
game (`Winch.ts` rewritten; `fight.py SET=rope` kept as written, its file deleted). What it is now:

| | |
|---|---|
| **E** (or the wheel's WINCH) at the wheel | the POINTER: the mouse let go of the camera, a small circle where it is (`.oth-winch-aim`; a phone: a tap is the pointing). Over something the line can go on, within its 25 m, it closes amber and names it — "Tree · 10 m"; past the line's length, red: "too far". E / Esc / the right button: put away |
| a click | HOOKED. A **tree** or a **stump** (the woods' sawn ones — `Clutter.stumpsNear` —, a felled tree's): the line goes once round the trunk and hooks back on itself — THE KNOT, a ring of the rope hugging the bark at the drawn trunk's radius (`trunkR`: treeGeometry's own taper). Another player's **car**: the nearest free recovery point to your winch — its REAR HITCH when you're behind it. A vault's **keystone**: as ever (now: hold the handbrake and winch) |
| **E** again | the drum pulls in (E: stop). On a tree: your car is pulled to it, out of gear — all in (2 m), it lets go by itself; stalled 2.5 s, the drum stops |
| **hold E** 0.45 s (the wheel's UNHOOK) | unhooked, wound back in |

**The tow.** Hooked onto a car, its driver just drives: the line comes taut and you follow. Between two cars the line is
a KINETIC ROPE — 9 kN a metre of stretch (the winch's stiff 60 kN/m hammered: each end is pulled in its own player's
game toward the other AS DRAWN THERE, a moment behind — at 5 km/h the front car was hauled back and let go, over and
over), damped by the two ends' speed APART, the other end put where it is NOW (its speed × its drawn delay — `Winch.ahead`,
`clock.delay` + 20 ms). A car on a taut line with its pedals up is in NEUTRAL (`towed` in the driver's input —
`Drivetrain.pedals`: no brake hold, no engine braking through 1st; the brake or the handbrake still holds it: an anchor),
and one hauling locks its centre diff as on a steep climb (in two-wheel drive, floored, it stood spinning). Hauled UPHILL
85 % of the slope's pull is taken off the car on the low end (`TOW_LIFT` — the climb assist's kind of help: a wrecked
car must come home over the hills).
**To a garage:** the one towing drives on over the circle — it does not open for them (`winch.towing`) — and it opens
for the car on the line; the line lets go as it goes in. **Up a hill** (`towtest.mjs`, 19° of grass, 9 s from a stand):
a car alone 42–67 m; hands off on a fully upgraded car's line 47 m; driving on its line 81 m.

**On the wire: nothing new.** `rope` as it was — `hand` is never sent now (still the server's word for "your hook was
let go of": the line winds in); a tree or a stump is `to` 0 at x y z, which the server always took, `point` saying
what (0 a ring, 1 a tree, 2 a stump — the others draw the knot round the tree or stump they find there).

**Checked:** `winchtest.mjs` (solo: the pointer, a tree, the knot, winched to it, hold E, Esc, a stump), `towtest.mjs`
(three players: the click onto a car's back, a taken point, the tow 0 → 59 km/h with the gap steady at 10.2 m, the
winch between cars, the garage, the hill), `wardens.mjs VAULT=1` (the keystone from the seat). **Cost:** nothing when
the winch is put away; the pointer out, 0.06 ms a frame (every tree's place read 4.5 times a second, 0.8 ms each).
**Not done:** a car's owner can't throw another's hook off their car (the wire has no word for it); on a phone the
pointing is a tap, never tried on one; the three friends' hooks are not drawn on parked cars any differently.

**The one before (2026-11-25 – 12-10), by hand** — kept for what the pull, the points and the wire were:

The user: "connect the grappling hook to other users' vehicles so that when any user is stuck we can pull them … how
many hooks to a car like the real world … no more connect to a tree — connect to a car, manually: click the button, the
rope comes, the human takes it in his hand and goes and connects it to the other player's car … create the animation
in Blender, smooth."

**The winch, by hand** (`frontend/src/oth/Winch.ts`, rewritten — it hooked the nearest tree or boulder ahead from the
driver's seat; trees and boulders are no longer anchors). Every car has a winch behind its front bumper (its fairlead)
and **three recovery points, one hook each** — two shackles at the front (left, right) and the hitch at the back, as a
real 4×4 — so a stuck car can take three lines at once, from three helpers. WINCH (the wheel) / E:

| you | WINCH / E does |
|---|---|
| in the car, the hook on its bumper | out of the car, to the bumper, the hook taken off it — `hook_take` |
| on foot with the hook | by a free recovery point (≤ 2.4 m): to it, down on a knee, clipped on — `hook_attach`; by your bumper: hung back — `hook_stow`; anywhere else: let go (wound back in) |
| hooked, on foot | at the hook: taken off — `hook_detach`; away from it: the winch runs / stops (a winch's remote) |
| hooked, in the car | the winch runs / stops |

The wheel's WINCH button runs the winch when hooked wherever you stand (E at the hook takes it off). Carried, the line
pays off the drum behind you and lies on the ground — 25 m of it (the user's length, 2026-11-25); at its end you're held. Into your car with the hook
in your hand: it's let go. The vault keystones (Wardens.ts) take the hook too — carried to the ring, clipped on, winched.

**The pull.** Taut, the line is a stiff spring (60 kN/m, damped by each end's own speed along it) up to **42 kN** (a
9 500 lb winch), applied at BOTH ends — each car in its own player's game: yours toward their point, theirs (told the
rope) toward your fairlead, both from the poses as drawn there. The drum pulls in at 0.9 m/s and stalls where it would
have to pull harder than it can. A parked car under tow is let off its brakes and rolls (`Vehicle.tow`), held again
once the line slackens and it stands; your own car parked is held where it stands — an anchor. Drive away from them
instead and you tow them.

**On the wire**: `rope` (intent 7, event 63) — `state` none | hand | hooked, `to` (whose car; 0: a fixed thing at x y z),
`point` (0–2), `len`, `reel`. Told on every change, 5 a second while the line runs in, 2 while it pays out; a hook
onto a car is ASKED (another may have taken that point a moment before — then it's back in your hand, "That hook point
is taken"). The server (`world.rs`): one hook a point, not your own car, within the line's reach of you; a newcomer is
told every rope; a car's player leaving or changing car takes every hook off it (back in the owners' hands).

**The moves** (made in Blender: `scripts/oth/fight.py SET=rope` → `src/assets/models/human/rope.glb`, 101 kB, the same
pose-by-pose making as the fight's — every frame worked out, the body leading the hands): `hook_take` (a lean in from
the hips, both hands on the hook, a pull to free it, a step back drawing the line out against the drum, the hook turned
up into the right hand), `hook_attach` (a step in on the left foot, down onto the right knee, the hook brought in with
both hands and pushed over the point, the latch thumbed, a tug back to try it, up off the front leg), `hook_detach`,
`hook_stow`. Carrying: the right arm bent to the hook before the hip as he walks (the hand IK the guns use — Winch
`carryHold`), the hook (made in code: a forged hook, red, its latch steel — its eye, shank, bowl) in his fist; on a
point it hangs from it, its eye up the line. The others see all of it: their walker plays each move as the rope's
state changes (Remotes), the hook in their hand, every line drawn from its owner's fairlead.

**`scripts/harness/towtest.mjs`** — three players; B's car parked (the stuck one). 25 of 25: A presses WINCH in the
car → out, the hook taken (on B's and C's screens, in A's hand, the line drawn); A at B's car → "E Hook onto Ravi's car
— front left", the line paid out 14 m, clipped on — B sees A's walker play it; C isn't offered the taken point, the
server refuses it ("That hook point is taken"), C hooks B's rear hitch: two lines on B's car; A winches: **B's car pulled
7.3 m toward A's in B's own game**, the gap 15.8 → 8.6 m, A's parked car 0.00 m; C sees B's car 0.09 m from where B's
game has it; A unhooks, hangs the hook back: no rope drawn anywhere. `ropeclips.mjs` films each move as the game plays it
(CARRY=1: from the carry, as in play) — it found the carry's arm hold left on through a move: kneeling, his right wrist
was held where a man standing carries it — up by his head. `wardens.mjs VAULT=1`: the keystone hooked by hand, winched
— the vault opens after 1.5 s.

**Its cost**: a line is one draw (38 vertices rewritten a frame), a hook one (its own little mesh, the weapons'
material); nothing at all while no line is out. Not A/B-measured per tier (one or two draws).

**Round 2 — looked at close, in co-op, till it read as real** (2026-11-25, the user: "the animation and the hook carried
in the hand look really bad — it must be perfect, like real life; why does the rope go under the terrain; max 25 m").
`scripts/harness/towlook.mjs` films A from all round (A's page) and as B sees A (B's page) — the take, standing with it
from four sides, walking, running, the hand close, the clip-on, the hook on the point close, the unhook — and measures
the rope against the ground every 10 cm. Gone over picture by picture; what was wrong and what it is now:

| what | was | now |
|---|---|---|
| the hook carried | held out flat before his belly, pinched, the forearm level — pointing with it | its eye in his right fist, the arm hanging at his side a little bent with its weight, the hook hanging straight down by his thigh; it swings with the stride (a runner's bent-elbow swing when running) — the clips' end pose made the same in Blender |
| the line | a flat black ribbon 3 cm wide, unlit | a round 12 mm rope, lit as the world is, dark grey; carried, it drops off the fist to the ground within a metre and lies along it |
| under the ground | it lay on the map's height — the terrain is DRAWN as flat triangles over a 2 m grid (every tier's finest level): in a hollow the drawn ground is above the true one, and the rope went into it | laid on the ground as drawn: the higher of both ways each 2 m square can be cut, never under the map's height (`Winch.drawnGround`); 0 of 288 / 216 samples under on both pages |
| the hook through a move | hanging from his fist the whole clip, then jumping onto the car at its moment | carried by the hands: blended from where it was to where it goes over the stretch of the clip the hands carry it — off the fairlead into the fist, the fist onto the point, back |
| the others' view of a move | told at its moment — they saw the hook on the car before the knee went down | each move told as it STARTS: their walker of you kneels with you; a walker out of view shows its rope as it stands |
| the hook stowed | not drawn (it came out of nowhere) | on every car's winch, hanging from the fairlead before the bumper |
| where it hooks | in the air by the bumper (the models have no tow points) | a forged steel TOW EYE at each of a car's three points (one instanced draw for every car) |
| the take | a deep squat at a waist-high bumper | a hinge at the hips over soft knees |
| the colours | toy red, a white latch, a pale rope | forged deep red, dull spring steel, dark rope, dark steel eyes |

Not done: a snatch strap (a line between two cars without a winch); the line doesn't wrap round things in its way (it
goes straight through a tree); a winch on the motorbike; tried only on one machine, not on phones.

## 10. Co-op as GTA Online: sessions, one player a tab, passengers, reconnecting (2026-11-28)

The user: "no room creation option, no public or private room creation; joined players are not showing anywhere — no
2 cars … it must work like GTA 5. If 10 people then 10 cars. Sit in other players' cars: open the left door; if there
is a seat in the back the back door, and if the back left is filled the back right — like GTA."

**Why nobody saw anybody.** The account was the browser's (localStorage): a second TAB was the same player — its name
box showed the first's, renaming it renamed both, and driving in, the server let the first go ("joined from somewhere
else": OFFLINE). Two separate browsers always saw each other. Now ONE PLAYER A TAB (`net/api.ts` `accountSlot`): each
open tab holds a slot by the browser's Web Locks (a localStorage heartbeat where there are none — plain http on a LAN);
slot 0 is the account as it always was, a second tab at once slot 1 ("Asha 2"), its own account; a reload keeps its slot.

**The sessions** (GTA Online's kinds — the worlds' `visibility`, `backend/README.md`): the CO-OP screen is now FIND A
PUBLIC SESSION (the server's matchmaking: the public world with the most players that still has room — none with anyone
in: the newest empty one, so two who look at once meet; all full: a new one), INVITE-ONLY (by its code), CLOSED FRIEND
SESSION (your friends drop in from FRIENDS' SESSIONS without a code — friends: players you've shared a non-public world
with), SOLO (one player), JOIN WITH A CODE; then your friends' sessions and your own (public ones are found, not kept).
Every choice drives you straight in. The pause menu has ONLINE (`Menu.ts`): PLAYERS — everyone, what each is doing
(driving, on foot, in X's car), how far, your ping; Enter: a GPS route to them — and SESSION — its kind, the invite code
(Enter copies it), FIND A NEW PUBLIC SESSION, LEAVE THE SESSION. A solo session shows no code.

**Ten players, ten cars**: each joiner placed (sid − 1) mod 16 × 12 m along the start's track (was mod 8: the 9th stood
on the 1st), then set clear of the others' cars once their poses are in (`spreadOut`).

**PASSENGERS** (`oth/Seats.ts`; the wire's `seat` intent / event and pose kind 5 — `world.rs` keeps who sits where,
tells newcomers, puts everyone out of a car whose player leaves or changes cars). A car's seats come from its doors: the
driver's (the front left, its owner's); SEAT 1 the front passenger's (front right); SEAT 2 the back left and SEAT 3 the
back right where the model has back doors (the off-roader, the grandwagon, the wagon63, the wayfarer, the boar). F by
another player's stopped car (within 6 m and nearer than your own car — both measured to the car's middle, yours by half a
metre's grace; 2026-12-05: it was the friend's middle against your door + 1 m, and parked side by side after an event F
at your own car put you in theirs) takes the first free of 1, 2, 3 — "full" when they're all
taken. You walk (jog, further than 4 m) to its door — round the end of the car to a door on the far side —, the door is
pulled open by the hand and shut again in step with Mixamo's getting-in clip (the driver's own), sat with your hands on
your knees; on the right-hand side the clips MIRRORED (`Character.mirrorClip`: each bone takes its partner's turn
mirrored across his middle, put back on its own rest frame — the partner's rest is its mirror only nearly). The camera
is the chase camera on their car (its rays leave out the car you sit in). F again, stopped: out by your door. The same
moves are played on everyone's screen (`Remotes.ts`): the getting-in when the `seat` event comes, the getting-out when
it's taken back; seated, a passenger is placed after the car they sit in has moved each frame.

**The doors that open** (`Vehicle.ts` `DoorSet`): every door stays in the body's one mesh, its vertices marked
`doorId`; opened, a copy of its part of the shell as it is then (its dents too) swings on a pivot at its hinge and the
body's own is hidden in the vertex shader (`uDoorHide`). With every door shut nothing more is drawn than before —
the cost is a vertex attribute and a compare per vertex of the car's body and glass (not A/B-measured).

**Another player's walker** no longer meets our car (only our walker): as a kinematic body one walking up to its door
shoved the two tonnes of it along — or over on its side.

**RECONNECTING** (`Session.ts`): a dropped line is tried again on its own — 1, 2, 4, 8 s … for about a minute
("Reconnecting" in the chip, a toast); back in (a new session id), the world as the new welcome says is told as the
events it would have been (quietly — no toasts), everyone else is drawn again from scratch (`epoch`: their cars and
dents come again), and ours told again (our car, what's in our hands, the seat we sat in — the server lets us back into
it before our first pose). Not tried again: another tab took over, the session is full, it's gone.

Checked (`scripts/harness/coopsession.mjs` — every step played; `seatlook.mjs` — frames of getting in and out):
two tabs of one browser, two players who see each other; three strangers put in one public session; 10 players, 10 cars
on every screen, the closest two 8.1 m apart; a 4-door's three seats filled in GTA's order, the fourth told "full", the
car driven off with them aboard, one out by F, the others put out when the driver left; ONLINE's list; a dropped line
back in 1–2 s, still in the seat; the server restarted — both players back by themselves in 12 s. One machine only:
not on phones, not over a real network.

**Round 2 (2026-11-28, the user played it on a phone and a PC: "car colour is different for each user; one player saw the
other inside the car in first person, the other didn't; only the host should change the time and the weather; some sync
issues")** — `scripts/harness/hostpaint.mjs`:
- THE PAINT: `ride` carries the car's colour as its player's garage has it (`""`: the car's own — `Vehicle.carPaint`);
  every screen paints it so (was: each player's name-tag colour, on every screen but their own).
- THE DRIVER AT THE WHEEL: another player driving was drawn as an empty car (their walker hidden) — a passenger saw no
  one beside them. Now their walker sits at its wheel as ours does (`RemoteCar.driverPlace`: the hips from the steering
  wheel, the hands on its rim, turned as its front wheels are), and the steering wheel is drawn within 25 m (one draw).
- A PASSENGER IN FIRST PERSON (V): from their own eyes in the seat, turned with the car, their head out of the view,
  the near plane close (it was the on-foot camera — their own head in the way, the view not turning with the car).
- THE HOST (GTA Online's — the server's `host` event): the world's owner while they're in it, else whoever has been in
  longest; only they set the hour and the weather (G, Shift + G, [ ], K, a rest at camp) — a guest is told "Only the
  host (Asha) can change …" and the server refuses it too; a guest's rest mends the car and saves, the clock stays.
  ONLINE marks the host.
- THE SYNC: another's speed (the wheels' spin, the walkers' stride, "is their car stopped?") came from one pose to the
  next — a pose's place is its physics' last step stamped with the frame's clock, so it swung 0 → 6 m/s with a car all
  but stopped, and a passenger was told "wait for the car to stop" again and again by a car standing still. Now over
  200 ms at least (`Track.speedTo`): a standing car reads ≤ 0.9 m/s (its springs settling), and getting out works at once.
  `syncplay.mjs`: lag 105–115 ms, jitter ≤ 0.042 m RMS (as before).

Not done: no jacking a car (only its player drives it), no drive-bys from a seat, a 2-door's back seats are not used
(only its doors' seats); the friends list is who you've shared a session with — there are no friend requests.

## §11 THE NEXT CO-OP — the plan (2026-11-29; built 2026-11-30: §12)

The user: "once this is done, what about co-op — the limit 10, but it must handle a lot of rooms of 10 (a server to
buy later); what do we do in multiplayer?" — then: "no trailers, no guns or fights; idea 3 (events) is really good,
and idea 1 (explore together) too".

**Ten a room, many rooms**: every kind of session capped at 10 (`max_players` — up to 16 today); "join public" fills
the fullest open room under 10, else a new one, gone 2 min after it empties; friends' and invite-only worlds kept.
First a LOAD TEST of 100 / 200 / 300 rooms of 10 bots (`examples/load.rs` — CPU, memory, p99, bandwidth) before a
server is bought: the last measure (256 players in 16 worlds on the laptop, 0.5–0.6 of a core, 66 MB, 4.7 KB/s a
player) puts a 4-core, 8 GB box at ~1 000–2 000 players (100–200 rooms), ~75 Mbit/s at 2 000. Then: wss behind Caddy,
restart on a crash, a health page (rooms, players), a draining restart, the SQLite backed up nightly; names filtered,
sends rate-limited, kick and report; the CrazyGames SDK's invite link. Later a second region's server and a small
lobby that knows which room is where (Postgres only then).

**What they do — "Valley Rangers"** (no fights; no trailers):
1. **Explore together** — the crew fills ONE survey note a region (places visited and land explored by anyone count for
   all: the explored cells on the wire, as places are now); a tower climbed reveals the region for everyone — the full
   3D reveal for those near, a short one for the rest.
2. **Events** — drop-in, every ~8 min in a public room, ~3 min each; a marker on the map, joined by driving into its
   start ring: RACE TO THE TOWER (checkpoints, the first up the ladder wins), HILL CLIMB (who gets highest up a peak in
   2 min), FOG HUNT (one hides in a locked region's fog, the rest hunt with the minimap off — it works because the fog
   is in the world now), KING OF THE HILL (hold a hilltop ring; push with your car). Rewards: ◆, paints, roof racks,
   lights, ranger titles by your name.

Order: the cap and matchmaking, the load test → the shared note → race to the tower, hill climb → fog hunt → king of
the hill → the cosmetics. (2026-11-30: the fog in the world was removed at the user's word — FOG HUNT needs a
replacement; the hand-off with the order and the checks: `docs/NEXT_coop.md`.) Open: event money (everyone in it plus a winner's bonus, or winner takes most); the first
server's region (India, Europe, the US).

## 12. Ten a room, strangers, the crew's note, the events (2026-11-30 — §11 built)

The user: "start, all, don't stop until it's done" (`docs/NEXT_coop.md`, in its order). What each step is, what it
was checked with, what was found on the way.

**1 · Ten a room, rooms that come and go.** Every session holds 10 (`world.rs MAX_ROOM`; an old world's 16 is read as
10). Matchmaking counts who is ON THEIR WAY: a seat is held 20 s for each player it sends to a room (`Hub::hold`), so
eleven who look at once are ten in one room and one in a new one — before, all eleven were sent to the one room and
the last was told "full" at its door. A public room nobody has been in for 2 minutes is closed (`Hub::sweep`, every
15 s; its row kept 30 days for the stats, its things and members dropped). A room by its code that's full says so:
`That session is full (10 / 10)`. The game: `n / 10` in the chip and ONLINE; a public room that filled on the way —
another found by itself; a line that stays down asks the server why (`Session.retry` → "The session has ended"), so
a game never retries a closed room for a minute. `cargo test` (`ten_a_room_and_rooms_that_close`: the clock moved by
hand, `a_room_holds_ten`); `coopsession.mjs` N=6.

**2 · The load test** — `backend/README.md` "Fast": 100 / 200 / 300 rooms of ten bots through matchmaking, hopping
rooms, a minute each on the laptop: **3 000 players at 1.54 cores, 84 MB, round trip p99 4 ms**, a player 3.94 KB/s
down. Found by it: each socket kept a 128 KB read buffer (the library's default) — 462 MB and 2.5 cores at 3 000
players; read into 8 KB, a third of the memory and half the CPU. One process holds it; nothing to split. Left: the
same for an hour on the rented 4-core box.

**3 · Ready for strangers.**
- **wss, restarts, backups** (`backend/deploy/`): Caddy before the server (TLS, the sockets passed through), a systemd
  unit that restarts it, `deploy.sh`; **a draining restart** — SIGTERM: nobody new let in (`503`), everyone told ("The
  server restarts for an update in 5 minutes — you'll be back in on your own"), the rooms given `OVERHILL_DRAIN_SECS`
  to empty, then let go with "the server is restarting": the games reconnect by themselves; **the database copied
  nightly** (`VACUUM INTO`, 7 kept); **the health page** `/status` (players, rooms, the minute's p50 / p99 waits).
- **Names filtered** (`filter.rs`: a bad name comes back as "Ranger 4821"; look-alikes, spelt-out and stretched words
  read; "Scunthorpe", "Yamashita", "therapist" pass), **sends rate-limited** at the socket (poses 30 a second — 45 since 2026-12-03, §13 —, the
  rest 40; a flood — 200 over — let go: "too many messages") and at the door (sign-ups and matchmaking an address),
  **kick and report**: the host's word in a session of their own, a VOTE in a public one (over half of the others,
  two at least); the kicked are never sent back to that room; reports kept for `/v1/admin/reports`, a ban.
- **Chat** — till 2026-12-03 quick phrases only among strangers; now **TYPED CHAT FOR EVERYONE, FILTERED** (the user's
  word, §13): T the twelve quick phrases as before, ENTER a line typed (`Chat.ts`).
- **CrazyGames** (their docs read 2026-11-30 — the invite button the hand-off named is deprecated): the ROOM told
  (`updateRoom` — their Join / Invite work from it — and `leftRoom`), an invite taken at the start (`inviteParams`)
  or while playing (the room join listener) straight into the session, "instant multiplayer" straight into a session
  of one's own, their username as the player's name, `disableChat` obeyed (`?disableChat=true` forces it), an invite
  link from ONLINE. The build is told the server's address: `VITE_SERVER=https://… npm run build`.
- `cargo test` (`ready_for_strangers`: all of it over real sockets); **`coopstrangers.mjs`**, 40 of 40 in browsers: a
  phrase said and not shown where chat is disabled, a report, a vote that puts a player out, a flood cut off, **a
  draining restart with both players back in by themselves 5.2 s after the signal**, and **a player on https joining
  over wss through Caddy** (`CADDY=<its binary>`: the shipped Caddyfile's own block, a local certificate).

**4 · The crew's one survey note.** What a room has explored together is the room's (`world.rs Crew`: the land as a
bit a 64 m cell, the places found, the regions surveyed — kept with the room's things, told whole to whoever joins:
`survey`). A game tells the cells it passes that the ROOM hasn't (`seen` — even land its player knew: an old hand's
driving counts for a new crew, and passing a place they'd found finds it for the crew), takes the crew's as its own,
and the note is done for all when it's done for one. A tower surveyed by anyone: **the full reveal in the world for
whoever stands within 400 m and can look** (on foot, a passenger, or stopped) — "Surveyed by Asha from Fork Lookout"
—, **a card and the minimap's burn for the rest**; everyone paid. **IN A SESSION THE MAP IS THE HOST'S (2026-12-14 —
the user: "there will be a host so only his findings will show, even if you have a lot … you can see all, but once you go
back and play solo or become host, his unlocked won't be in yours"; the game's side only, nothing new on the wire —
docs/REST.md §0000000000000000000000, `coopmap.mjs`)**: what SHOWS in a room — regions, places, land — is the room's:
what its host brought in (the host's game tells the room its own regions and places as it enters, `main.ts
hostBrings`) and what was surveyed and found there. A joiner SEES it, is not paid for it, and none of it becomes
their own; their own map does not show in another's room. What a player surveys or finds THEMSELVES is theirs and
kept (and the host's too: it is the host's map); a friend's survey or find while you are in the room still pays you —
without becoming yours. A late joiner is told in one line whose map it is. Found on the way: a jump (a reset) could have its cells judged by where the player had
been — `seen` goes after the pose now (`Coop.tell`); "Asha found …" was said over "your notes are done" — one line
now, the note's after it. **`coopsurvey.mjs`**, 31 of 31: one drives a region's land and two others' notes fill, the
places and their pay shared, the reveal near and the card far, a late joiner, an old hand in a new crew, and the
room's survey still there after the server restarts.

**5 · The events** — `docs/EVENTS.md`: RACE TO THE TOWER, HILL CLIMB, KING OF THE HILL and — where the plan had FOG
HUNT — HIDE & SEEK; server-run, specs first (`docs/events/*.md` → `proto/events.json`), 69 of 69 in browsers
(`coopevent.mjs`).

**6 · What the events pay** — `docs/events/REWARDS.md`: seven ranger titles and four paints, kept with the account on
the server; a title over the name tag and in ONLINE. The ROOF RACKS and LIGHTS are not built (models, a part a car).

**The budgets**: the wire 3.94 KB/s a player down at ten a room, all within 300 m (≤ 4.8 with its framing — under the
5); a remote car costs nothing new a frame (a title is a string compared; an event's ring and card are under the
noise — `MODE=event coopcost.mjs`). Not measured again here: nine other cars on a phone's CPU (`coopcost.mjs` at
CPU ×4 — `docs/PLAN_perf_drive.md` §7, the draws, comes first).

One machine only, as before: not on phones, not over a real network, not on CrazyGames' own page.

## 13 · Faster poses and typed chat (2026-12-03, before going live)

The user: "we need smooth gaming, and driving in multiplayer. also need to be faster, and will implement chat option" —
and, asked: typed chat for **everyone, filtered**, shown **GTA Online's way**.

**Faster.** Where a pose's time went (localhost, three players moving — `syncplay.mjs`): the sender's wait for its next
send (0–50 ms at 20 a second), the room's wait for its tick (0–50 ms — the poses went out once a tick), and the delay
the others are drawn behind by to hide the unevenness of both (their spacing + how late they come + 15 ms, never
under 70). Now:
- the game sends **30 poses a second** while moving (`Coop.ts SEND_EVERY`);
- the room passes them on **60 times a second** — three flushes to its 50 ms tick (`world.rs FLUSHES`, `flush_poses`;
  a flush with nothing new sends nothing; the game's clock — events, the sky, getting up — still 20 ticks a second);
- the least delay **50 ms** (`Session.ts MIN_DELAY`; the spacing 33 ms);
- the socket's limit 45 poses a second, a burst of 70 (`http.rs`).

| syncplay.mjs, 3 players (a car, a runner, a motorbike), 12 s, interleaved | drawn behind | error RMS | jitter RMS |
|---|---|---|---|
| before — 20 a second, once a tick (`OVERHILL_FLUSHES=1`, `?net=old`) | 125–135 ms | 6–11 cm | 1.7–2.3 cm |
| now — 30 a second, flushed 60 a second | **65–90 ms** | 3–13 cm | 0.9–3.2 cm |

So the others are drawn ~50 ms nearer to where they are, as smooth as before. What's left is the line's: the ping to
the server (the box's REGION is most of it for players far from it — `NEXT_coop.md` decision 2) and, on a bad line, a
lost packet held up by TCP (WebTransport's datagrams would let it go — not built).

**What it costs** — the load test (`examples/load.rs`, `RATE=30` / `20`; 300 rooms of ten bots, one laptop, a minute):

| 3 000 players | a pose's way through, p50 / p99 | the server | a player, on the wire (≤) | all players |
|---|---|---|---|---|
| before (20 a second, `OVERHILL_FLUSHES=1`) | 31 / 51 ms | 0.99 cores · 105 MB | 4.8 KB/s down, 1.4 up | 112 Mbit/s down |
| now (30, flushed 60 a second) | **11 / 36 ms** | 2.34 cores · 111 MB | 8.6 KB/s down, 2.0 up | 202 Mbit/s down |

Most of the CPU and the bytes are the frames' own cost (three times as many, each with its WebSocket and TCP/IP
headers), not the poses. A rented box's cores are slower than this laptop's: 2 cores should hold ~1 500–2 000 players at
this rate (to be measured there — `backend/deploy/`), more than a launch needs; `OVERHILL_FLUSHES=2` (40 a second —
not measured) is the middle way if CPU is ever short.

**Typed chat** (`Chat.ts`; the server's `world.rs Chat`, `filter.rs unlink`):
- ENTER opens a line at the left (140 at most); Enter sends, Esc / Enter on nothing puts it away. Phones: the wheel's
  CHAT. While it's open every keydown is the line's — main.ts's FIRST capture listener stops them there, so W types a
  w and the car doesn't move (the key-ups go on: a key held as it opened is let go).
- The FEED above it: typed lines and quick phrases (ours too — the server's starred copy of a typed line), the name in
  the player's colour, each line fading 10 s on (all shown while typing); 8 kept.
- The server: bad words starred (`mask`), LINKS starred (`unlink` — "://", "www.", a known top-level domain:
  "discord.gg/x", "free-skins.com"; "ok.see", "5.30", "v2.0" kept), the same line within 15 s refused, one every 2 s
  with the phrases, three at once; a player's last 6 lines as typed kept for a REPORT — "Report: what they said"
  (ONLINE › 4), `/v1/admin/reports` shows them (`said`).
- MUTE: ONLINE › a player › M — their lines and phrases never shown to you, by their account, kept in this browser
  (`oth.muted`); the row says "muted".
- CrazyGames' `disableChat`: nothing shown, nothing opens — as before.
- Checked: `cargo test` (`flow.rs`: starred, refused, a report carrying it); `coopstrangers.mjs` §2b (typed among four
  strangers, the car still while typing, starred everywhere, the same refused, Esc, fading, mute, the report);
  `cooptouch.mjs` §1b (the wheel's CHAT on a phone).

## 14 · The poses over UDP (2026-12-03)

The user: *"UDP-style transport, do this but make sure fallback is there. And make sure optimised, and make sure it
will work in all browsers with fallback with no latency."*

**Why.** The poses are 60 small frames a second each way, each one superseded 17–33 ms later. On TCP (the WebSocket) a
lost packet holds every frame behind it until it's sent again — a round trip and more — and then they all arrive at
once: the others jerk, then rush, and the game, seeing poses arrive late, draws everyone further behind for a while
(`Session.ts Clock.late`). On UDP a lost pose is just gone; the next one is already on its way.

**How** (`backend/src/udp.rs`, `http.rs conn`; the game's `src/net/Udp.ts`, `Session.ts`):
- **WebRTC data channels**, the one UDP a page may have in EVERY browser: Chrome, Edge, Firefox, Safari on the Mac and
  iOS (11 on), Samsung Internet, Android's WebView, in CrazyGames' frame. Unordered, never resent
  (`ordered: false, maxRetransmits: 0`). WebTransport would do the same with less, but Safari has had it only since
  26.4 (March 2026): not yet "every browser".
- **The server** answers the game's offer over HTTP (`POST /v1/worlds/:id/rtc`) as an ICE-LITE peer on a public
  address — no STUN or TURN servers anywhere; the browser's checks go straight to it. ONE UDP PORT for everyone
  (`OVERHILL_UDP`, 5290 on the box); each datagram goes to its player's own connection task by the address it came
  from (a new address: by the ICE username in its first STUN check). The channel's encryption (DTLS) and framing (SCTP)
  are str0m's, pure Rust (no OpenSSL), run on the connection's own task, so on every core.
- **Only the poses** go over it, the same frames byte for byte (backend/README.md). The welcome, the events and every
  intent stay on the WebSocket.
- **The fallback is always there:** the WebSocket stays open the whole time, so there's nothing to reconnect. Each
  side beats on the channel every 250 ms and answers the other's beat. Hear nothing for 800 ms and that side's poses
  go back on the socket AT ONCE; they return to the channel the moment it hears again. A beat says whether its sender
  hears the other, so a channel that works only one way is never used. Never asked, or on the socket for good:
  - a browser without WebRTC (or with it turned off);
  - a network that blocks UDP;
  - a server without the port (`404`);
  - `?udp=0`.
  The game plays on the socket from the welcome; the channel comes up beside it (~30–130 ms here) and takes the poses
  when it's live. Lost (closed, failed, or silent 15 s — a new channel is quicker than one whose SCTP has backed off
  through a long outage), it's asked again (3, 10, 30 s on). The server forgets a channel silent for 60 s.
- **Optimised:**
  - Never a pose queued behind older ones: either side with more than 4 KB waiting on the channel (its window full, the
    line gone bad and not yet noticed) sends that frame on the socket.
  - A frame lost, come twice or come after a newer one is the sender's clock's business (`t`): an older pose is passed
    over on both sides (`world.rs pose`, `Session.ts message`), never putting a player back where they were or
    counting as "late".
  - A pose that stops changing is sent twice more, 100 ms apart, to a player on UDP (`world.rs AGAIN`), so the last
    pose of a car that stopped arrives even if a frame is lost. Otherwise it would wait for the game's once-a-second
    still pose.
  - What must arrive goes on the socket: a jump's pose (FLAG_TELEPORT — without it the server would refuse the poses
    after it as too fast; the flag also rides on the next two), and a pose an intent right after it is judged by.

**Checked** — `cargo test`: `tests/flow.rs poses_over_udp` (str0m standing in for a browser over a real UDP socket:
the offer refused out of the session — 409 — and to a caller elsewhere for a loopback port — 404; the channel opens;
the beats answered; live only once the game says it hears; its pose reaches the other player's socket, theirs reach it
over UDP and again (AGAIN), none on its socket; an older pose passed over; its beats stopped — back on its socket),
`world.rs an_older_pose_is_ignored`, `over_udp_a_still_pose_is_sent_again`, `udp.rs a_stun_check_names_its_ufrag`.
And `scripts/harness/udpcheck.mjs` (its own server; between the browsers and it, a TCP line and a UDP line run
by the harness, each set as it goes: latency, jitter, loss, or UDP blocked; four players, each in their own Chrome, A
on a 20 m circle at exactly 30 poses a second; D's browser without WebRTC):

| | |
|---|---|
| the channels come up | A, B, C live on UDP 20–130 ms after asking; the server sends 3 players' poses over it; D on its socket |
| over UDP | 100 % of A's poses on B came over it; B saw as many as D on its socket |
| UDP blocked both ways | both ends back on the socket in ~780–900 ms (the beats' 800 ms); the longest A went unseen on B through the switch: 35–125 ms; back on UDP 230–330 ms after it's unblocked |
| one way only (server → game blocked) | not used: off in ~0.9–1.1 s; the longest A went unseen: 35–168 ms |
| a 14 s outage | the socket carries everything; back on UDP 1–5 s after the line comes back (both ends' SCTP back off their resends through an outage) |

The line, UDP against the WebSocket — A's poses on B's screen. Each line was run twice each way, in turn, and the two
runs averaged. Delays are above the quickest pose. Loss on TCP is modelled as the lost chunk waiting a retransmit
(2 × latency + 50 ms, kind to TCP) and holding everything behind it. This is the last run (the machine quiet):

| the line | way | delay p50 / p95 / p99 / max | the longest gap | A drawn behind |
|---|---|---|---|---|
| clean (loopback) | UDP | 5.2 / 7.3 / 7.9 / 8 ms | 36 ms | 53 ms |
| | WebSocket | 5.3 / 7.3 / 7.8 / 14 ms | 43 ms | 54 ms |
| 40 ms + up to 20, 2 % lost | UDP | 19.8 / 37.2 / **41.0** / 42 ms | 93 ms | 98 ms |
| | WebSocket | 20.7 / 70.6 / **148.3** / 156 ms | 193 ms | 108 ms |
| 40 ms + up to 20, 5 % lost | UDP | 20.5 / 39.1 / **40.9** / 53 ms | 191 ms | **83 ms** |
| | WebSocket | 22.5 / 130.7 / **159.3** / 169 ms | 191 ms | **135 ms** |

- **A clean line:** the same.
- **A bad line:** the worst delays are about a quarter of TCP's, and at 5 % lost the others are drawn ~50 ms nearer
  where they are.
- Earlier runs, with the machine loaded (stray headless Chromes from crashed harness runs), had the same shape. Their
  clean-line tails were the pages' own stalls, which fall on either way alike.

Also run over UDP (the co-op harnesses' servers are on the loopback, so their games take the channel too):
- `coopstrangers.mjs` 60/60.
- `coopsession.mjs` (`N=5 SKIP12=1`: the cars, passengers, ONLINE, reconnect) 21/21.
- `coopevent.mjs` 89/90. The one left (the convoy WHOLE bonus) fails the same with `OVERHILL_UDP=off`: a timing flake on
  a loaded machine, not the transport.

**What it costs** (`cargo run --release --example udpcost` — a channel as the game opens it, str0m at both ends in one
process, the server's side timed):
- **CPU:** 1.1–1.2 µs a poses frame out, 1.6–1.7 µs for what comes back each tick (the game's pose, its beat, its
  SACKs). A player sent a frame every flush (the most) is 0.016 % of a core: **3 000 players ~0.5 cores** more, beside
  the load test's 2.34. Those frames leave the WebSocket and Caddy's TLS with it.
- **Memory:** ~54 KB a player on the server (~160 MB for 3 000).
- **Bytes:** ~85 bytes of headers a frame (IP/UDP 28, DTLS ~29, SCTP 28) against ~65–80 on the WebSocket (TCP/IP
  40–52, TLS ~22, the WebSocket 2–6). About the same on the wire; each side's acknowledgements (SCTP's SACKs, TCP's
  ACKs) alike.
- **The game:** nothing on the frame; one RTCPeerConnection.
- **The box:** open UDP 5290 (`deploy/beyondtheridge.env.example`: `OVERHILL_UDP`, `OVERHILL_UDP_PUBLIC` — the box's
  public IP; Caddy carries no UDP).

**What bites:**
- A dev server reached from a phone on the LAN gives out the Mac's LOOPBACK, which is offered to the same machine only
  (the phone plays on its socket). To try UDP from a phone, set `OVERHILL_UDP=0.0.0.0:5290` and
  `OVERHILL_UDP_PUBLIC=<the Mac's LAN IP>:5290`.
- IPv4 only: the server's one candidate is the box's IPv4 address. A phone on IPv6-only mobile data reaches it through
  its carrier's 464XLAT, or stays on the socket.
- Two harness numbers depend on the machine: the clean line's tail and the first seconds' bursts (the pages loading).
  Read them as ranges.
- Not run yet: the load test over UDP (its bots speak WebSocket only; `udpcost` is the per-player cost), a real phone
  on mobile data, a rented box.

## 15 · One player a garage (2026-12-03) — ANYONE IN ANY GARAGE since 2026-12-04

**2026-12-04, the user: "change that — all can use it; when they come out, no collision and overlapping of cars."** The
lock is gone: the server keeps who is in a garage by player (`garages: sid → shop`, never refusing — `world.rs
everyone_in_any_garage`), the event `garage {shop, sid}` now says player sid is in `shop` (0: in none) — the wire's shape
unchanged. A car in a garage's bay is not drawn nor solid on the others' screens; coming out, each car is set down clear of
every other, box to box (docs/GARAGE.md, «Co-op: anyone in any garage»). What follows is the first version, kept for the
record.


The repair shops are GARAGES now (docs/GARAGE.md): driven into a shop's yellow circle, the car goes into the bay and the
garage's screen opens — upgrades, paint, repair. The user: *"in co-op a player can go to settings › garage and upgrade, but
if he goes into the in-game garage the other players can't until he is done."* So the server keeps who's in each garage
(`world.rs garages: shop → sid`): the intent `garage {shop, in}` (in: asked for — refused with who's in it; out: freed),
the event `garage {shop, sid}` to everyone (sid 0: free), every held garage told to a newcomer, a player's freed when they
leave the room; `Session.garageIn / garageOut / garageBy`, asked for again after a reconnect. A garage someone else is in
has its door down and its circle red on every screen. The lock is per garage (another is free meanwhile) and the pause
menu's GARAGE works anywhere. Checked by `world.rs one_player_in_a_garage_at_a_time`, the golden wire test, and
`scripts/harness/coopgarage.mjs` (two players, end to end).

## 16 · Four a room, each in a bay (2026-12-04)

The user: *"in multiplayer limit it to 4 users in a room, and make sure even if 4 come at the same time we have space for
all 4 — no car overlapping issues or one above another; like a small ground for 4 people; in solo the other places
empty."* (§12's ten a room is history: the load test's numbers per player still hold, the rooms are smaller.)

- **Four a room**: `world.rs MAX_ROOM = 4` — a new world's `max_players`, a saved one clamped to it on load (`db.rs`),
  `/v1/worlds/join` refusing a fifth (`409 "That session is full (4 / 4)"`), public matchmaking opening a new room for
  the fifth. A test that wants more (votes, the plane's four and a passenger) raises its own `max_players`.
- **THE BAYS**: the valley's start (`src/oth/start.ts`, docs/LOOK.md) has four bays side by side on levelled grass by
  the outpost's camp and tower, 4.5 m apart, all facing the lake. The server gives each member the lowest free bay on
  joining (`Member::bay`) and tells them alone, right after the welcome: the event `bay {bay}` (wire 80;
  `Session.bay`). Solo takes bay 0; the other three stay empty.
- **The client** (`main.ts joinCoop`): a car still parked on the pad (within 22 m of bay 0) goes to its own bay — at
  once if `bay` is in, else when it comes (it can follow `connect`'s resolving). On the pad `spreadOut` (the old step
  aside when a car stands in ours) sends us to our bay instead, and the old spread along the first track is skipped
  there — the bays ARE the spread. A car elsewhere (a saved journey, a reconnect) is never moved.
- **Checked**: `world.rs a_room_holds_four_each_in_a_bay` (four distinct bays, each told, a fifth refused, kept apart
  after a reload), `tests/flow.rs` (matchmaking at four), the golden wire test, `npm run test:wire`, and
  `scripts/harness/coopbays.mjs` — four browsers loading one room AT THE SAME MOMENT: four bays, each car on its own,
  the three others drawn on every screen, box to box ≥ 2.15 m apart, all within 0.1 m of one height, the fifth refused,
  solo on bay 0 (run twice — the first runs caught the old track spread and the late `bay`, both fixed).
- **SINCE 2026-12-09 — BY THE HOST, not the bays** (the user: "in multiplayer he will spawn near the host, in public or
  in private"): a new game starts on the ridge's knoll now (start.ts `spawn`), and a newcomer's car is set down BESIDE
  THE HOST (`main.ts byHost`: the room's host as the server tells it — `host`; their place from `Remotes.whereIs`),
  facing their way, on clear, dry ground under 22°: beside them, then behind, then further out — each newcomer trying
  the places from its own (`bay` 1–3: still the server's, now a slot), so four arriving at once never pick one. Tried
  as the host's pose comes in, for 20 s, and only while the newcomer's car hasn't been driven off; the host's in a
  plane or a garage's bay: left where it is. The bays' moves and the spread along the first track are gone (the
  outpost and its bays stay in the world). `scripts/harness/coophost.mjs` (replaces `coopbays.mjs`): private — a host
  who drove off, three joining at once: 7–12 m from the host, facing its way, ≥ 4.6 m apart box to box, on the ground;
  public — the newcomer by the room's host; solo — the knoll at 06:33.

## 17 · Another player's car PUSHED (2026-12-11) — `shove` on the wire

The user: "I want to hit his car for fun like in a real GTA game and push his car, budge it, give damage." Another
player's car was a wall (a kinematic proxy: no end of weight). Now — all of it in **docs/PUSH.md**:

- **Your game shares the blow** (`Vehicle.pushWatch`): the step's change of your speed against their car is split by
  the two weights (`k = yours ÷ both`) — yours keeps its share, theirs is owed the rest.
- **Drawn at once** (`Remotes.pushStep` / `shoved`): their car on your screen is shoved straight away, slid and rolled
  out by a tyre's numbers, handed back to the network pose after the lag.
- **Told** — `shove` (intent 109 → event 82: `to` / `sid`, `dvx`, `dvz`, `x`, `z`), to the struck player alone, at
  most every 120 ms. The server (`world.rs`) relays it if it is sane: both in the room, finite, ≤ 40 m/s, the shover's
  pose AND the shoved one's within 30 m of the point. It keeps nothing.
- **Made up** (`Vehicle.shoved` / `shoveApply`): the struck game adds only what its own physics has not already felt
  from that car (a ledger a shover), as an impulse at its centre of mass's height; `crashWatch` dents it.
- `?push=0` the A/B. `coopram.mjs` (two players, `CARA` / `CARB`), `coopram4.mjs` (four players, four cars: a round
  robin and a melee, every car's place checked on the three other screens, what is kept after more piles) — both in
  `coopsuite.sh`.
- Deploy THE SERVER FIRST: an old server answers each `shove` with an `err`.


## 18 · The door's clip, petrol given, the parachute and the hand-over (2026-12-12) — docs/PLAN_fuel_chute.md

- **A door's clip seen by the others** (§1): the player slot's `Kind.Door` (4 — the trailer's number, never on the
  player's slot otherwise), `FLAG_HITCHED` out, without in; the others play the same get-in / get-out clip at the car's
  door (`Remotes.doorStep`). Nobody drawn vanishes (§2 — `coopvanish.mjs`, `coopdoor.mjs`).
- **Petrol given** (§5.4): `fuel` — intent 110 (`to`) → event 83 (`sid`, `to`), to the one whose car it is; the server
  relays it if the giver's pose is within 15 m of theirs (the game asks ~5 m from the car's side), else drops it quietly
  (a can is one press: the giver's own five are the limit). Their game adds a quarter tank and says who gave
  it; the giver's can is spent. `coopfuel.mjs`.
- **The parachute** (§6.5) — no new kind: the player slot's `Kind.Foot` with `FLAG_HITCHED` is UNDER A PARACHUTE, with
  `FLAG_AIM` too it is still FALLING (the server reads neither). A change of it is sent at once and on the socket (`Coop.ts
  switched`) — a lost pose left a canopy drawn over a landed player. The others draw the fall's clip, the canopy and its
  opening, the hang and the landing (`Remotes.chuteStep`, `Chute.ts ChuteRig`).
- **The pilot jumps — or drops out — with others aboard** (§6.2): `pilot` — intent 111 (`to`, 0: the server picks) →
  event 84 (`sid`, `to`). The server (`world.rs hand_over`) picks: two aboard, the other; three or four, one of the rest
  AT RANDOM; it moves every other seat into the new pilot's plane (the same seat number) and clears the new pilot's own,
  broadcasting each `seat`; the SAME pick on every screen. A leaving pilot (a tab closed in the air) is handed over the
  same way (`leave`). The new pilot's game takes over the plane where it was, flying as it flew (`main.ts takeOverPlane`);
  the jumper's own plane goes home to its bay. `coopchute.mjs` (four aboard, a random pick heard alike; a passenger without
  a parachute stays in; one with jumps; two aboard), `coopplanedrop.mjs` (the pilot's tab closed in the air).
- Deploy THE SERVER FIRST: an old server answers `fuel` and `pilot` with an `err` (a jump still works: an old server
  leaves the passengers to the lowest-seat fallback after 2.5 s).

## 19 · CALL HANK in co-op (2026-12-12) — `hank` on the wire, docs/PLAN_hank.md

- **Anyone may call their own Hank** (the garage's man in the wrecker — `Hank.ts`): the caller's game drives him (the
  route, the stop, the walk, the work), the room only draws him. `hank` — intent 113 → event 86 (`sid`): `state` (0 gone,
  1 driving, 2 on foot, 3 at work), the truck's `x z h v`, the walker's `wx wz wh`; 8 a second while the truck moves, 2
  otherwise, one `state 0` when he goes (~40 bytes each; a call ~30 s of driving each way).
- **The server** (`world.rs`) relays it to the others and keeps each member's last one (`Member.hank`), told to a
  newcomer in the join's catch-up — he is seen standing there; it drops one with a state over 3, a value not finite or
  over 1e5, |v| over 40, or the truck over 2 km from the caller's pose (state ≠ 0); a member leaving takes theirs with
  them (`left`: the others remove the ghost).
- **The others** (`HankGhost`): the truck dead-reckoned from the last message and eased to it (0.08 m off the caller's
  line, ≤ 1.4 m behind on the run — `coophank.mjs`), the door clips on state changes, the walk eased, the work's clip.
  The caller's car mended reaches the room as a garage repair does (`dm.onRepair` → the `repair` dent).
- A caller's Hank stops short of the others' cars on his way in (`HankHost.others`).
- The wrecker itself (anyone drives it, its lift — `lift`, 85 / 112): docs/WRECKER.md.
- **DEPLOY THE SERVER FIRST:** an old server does not know `hank` (the caller's own Hank works; the room just
  doesn't see him).

## 20 · THE HIRED PILOT in co-op (2026-12-15) — `taxi`, `taxi_ask` on the wire, docs/PLAN_pilot.md

A room has ONE pilot and one plane of his (solo: the game's own). The rule is the tow rope's and Hank's: ONE game
drives it and tells it, the others draw what they are told.

- **Who keeps it.** Whoever hires him (`taxi` with `state 1`, asked with a `req` — the server's word: nobody keeps it,
  or it stands after a landing — `state 3` — and the hirer is within 60 m of it) is its KEEPER: their game flies it
  (`PilotFlight`, on rails) and tells it — at once on a change, 8 a second while it moves (`main.ts pilotTell`; 46
  bytes). The server relays each to the others as `taxi` with the keeper's `sid`, keeps the last (`World.taxi`) and
  tells a newcomer. Another player's `taxi` is refused ("the pilot is hired").
- **What is told** (`TaxiWire`): `state` 0 home · 1 hired, boarding (`left` s to go) · 2 on its way · 3 landed and
  stood; the flight's `phase` (0–8), pose (`x y z course v vy pitch bank`), the strips (`dest`, `from`: number + 1) and
  `bits` (1 the landing's way, 2 the take-off's, 4 the circuit's side, 8 asked to land) — ALL the flight's state: any
  game can fly it on from the last one (`PilotFlight.unpack`).
- **The others** (`Pilot.net` / `follow`): the plane carried on at its own speed along its course and eased onto where
  the last message, run on by its age, has it (0.1–0.4 m off the keeper's in a climb; a passenger's ride even to
  0.15 m a frame — `cooppilot.mjs`); over 80 m off, or the first word of it: there at once.
- **Its seats** are `seat`s with `to` = `TAXI` (1 000 000 000 — `proto::TAXI`, `net/wire.ts TAXI`; no player's number):
  three, the pilot has the fourth ("with the pilot all 4 can't get in"); taken only while he boards (`state 1`) from
  within 20 m of the plane — or again after a reconnect, wherever it is; left with `seat 0` as any seat. The others'
  walkers are drawn in it by the passenger code as it is (`Remotes.taxiHost`). Home (`state 0`): the server empties
  them (`unseat(TAXI)`).
- **Boarding.** Hired, he waits `PILOT_BOARD` (12 s) at the controls; anyone by the plane: F — RIDE WITH THE PILOT.
  GO NOW (Y) by anyone aboard. Nobody aboard when the time is up: he gets out and stands by it.
- **Asking** (`taxi_ask`, `what` 1 land · 2 go now): from one aboard, relayed to the others; the keeper's game does it.
- **The 500 m rule** is the keeper's game's: nobody aboard and EVERY player (its own, and the others as drawn) at
  least 500 m from the plane → `state 0`, home in every game.
- **The keeper gone** (left, dropped): the server names another — one aboard first, else whoever is left — and tells
  everyone (`taxi` with the new `sid`); that game flies it on from where it had it (`Pilot.takeOver`). A keeper alone
  in the room, back after a reconnect, tells it on (accepted before their first pose).
- Refused: a state over 3, a phase or strip over 8, a value not finite or over 1e5, |v| over 90.
- **DEPLOY THE SERVER FIRST:** an old server knows neither message nor a `seat` to `TAXI` — the hire's ask fails
  ("someone has hired him already" would not be said: the error's own words are shown) and nobody boards.
- Checked: `cargo test` (`the_hired_pilot`, the golden frames), `npm run test:wire`, `cooppilot.mjs` (four players).


## 21 · ANOTHER PLAYER'S CAR DRIVEN (2026-12-16) — `drive` on the wire, docs/BUGS_1215.md §3

Anyone may drive another player's EMPTY car (F at its driver's door); a passenger may ask its driver for the wheel (Y —
the driver's card, Y / N). DRIVING IT NEVER MAKES IT YOURS. The rule is the wrecker's (`Wrecker.take`): the game
driving a car simulates it and tells it; the borrower's `Vehicle` becomes the owner's car for the while (`swap` with
its `Foreign` state), their own car left standing as a `RemoteCar` with a solid.

- **The message:** `drive {to, state, car, paint, data}` (intent 116; event 89 with the sender's `sid`). `state`
  (`proto::DRIVE_*`, `wire.ts DRIVE`): TAKE 1 (to the owner) · KEYS 2 (the owner's answer: its id, paint and in `data`
  the JSON of `Vehicle.handOver` — upgrades, petrol, damage log, pose) · BACK 3 (the borrower out: the same JSON, where
  it's left) · ASK 4 · NO 5 (relayed to the one named alone) · SWAP 6 (the driver says yes: the asker to the wheel) ·
  REFUSE 7 (the owner's game: why, in `data`) · IS 9 (to a newcomer, and on an owner's reconnect: who drives whose;
  `to` 0 — its owner gone). Each is relayed to everyone except ASK and NO.
- **The server** (`World.drives`: borrower → `Borrow { owner, owner_pid, car, paint }`) checks a TAKE: another player
  in the room, the sender on foot and not already borrowing, the car not driven (nor by its owner), not a wrecker, its
  owner not in a garage, within 9 m (`DRIVE_REACH`) of the owner's parked slot. A SWAP: the asker sat in the sender's
  car, the sender driving. Seats move with the car (`move_seats`): to the borrower on TAKE, to the owner on BACK (if
  they're on foot and present — else unseated), around the two on SWAP. A borrower leaving: BACK sent for them with
  their last pose (`drive_left`); an owner leaving: the borrow kept with `owner 0` — the car goes with its borrower
  until they're out, then it's gone. KEYS / REFUSE only from the owner; data up to 24 kB.
- **What's drawn** (`Session.recar`): a borrower's `car` / `paint` the borrowed car, `own` their own (the ride, which
  is ALWAYS one's own car — `rideCar`); their own in the parked slot, the borrowed one in the trailer slot while they
  walk to it or get out (kind Jeep — the wrecker's pattern). The owner's car is hidden by the borrower and the owner
  during the hand-over (`Remotes.hideCar`) and stowed in the owner's game (`Vehicle.stow`: no body, not drawn, no
  parked slot) once the borrower's copy is drawn.
- **Kept the owner's:** petrol not saved by the borrower (`car.foreign`), their garage / Hank / the wrecker refused;
  the owner's X refused while it's driven ("Ravi is driving your car" on the greyed CALL VEHICLE button); the map's
  "Your car · Ravi". A reconnect: the borrower's car handed back where it is; the owner's lent car, if the server
  doesn't say it's still driven in 3 s, stood where it was last seen.
- **DEPLOY THE SERVER FIRST:** an old server refuses the unknown intent — F at another's car says "Drive Asha's car" and
  then "Can't take Asha's car".
- Checked: `cargo test` (`drive_another_players_car`, the golden frames), `npm run test:wire`, `coopborrow.mjs` (four
  players, 83 checks — docs/BUGS_1215.md §3).


**2026-12-20 — YOUR OWN CAR, ANOTHER AT ITS WHEEL**

The user: "when someone else drives your vehicle while you are on foot … it says the other guy is driving … if a seat
is available you should get in … if you are the owner you can switch back to driver without asking; not the owner:
ask and they accept, as now".

- **F by it**: a free seat in it, as in any friend's car. While the car was lent, `main.ts friendFirst` still measured
  to our own car, hidden where it was taken, so it always counted as nearer and F fell through to "… is driving your
  car". It no longer measures to a lent car, and `getIn` tries the seat first too.
- **Y, sat in it** (the wheel's DRIVE YOUR CAR): takes it back. It sends the same `DRIVE.ASK`, but the borrower's game
  hands the car over with no card as soon as it stands (`ownerBack` in `driveHeard` / `driveWatch`). If it is moving,
  the borrower is told "… wants their car back — stop and it's theirs".
- **A non-owner** still asks and waits for a Y.
- **The wire**: unchanged, so no server deploy is needed.
- **The check**: `coopborrow.mjs` (f).

## 22 · THE MAP'S MARKS SHARED, AN EVENT ON THE GPS (2026-12-16) — `mark` on the wire

The user: "in co-op, if an event starts make sure the map gets marked there; after the event it goes back to where it
was. All co-op users can mark it and can see the marked place and direction, not removed for other users."

- **An event on everyone's GPS:** called — its start ring ("Race to the tower · the start"); once you're in and it runs,
  your next gate / the hill / the tower (`Events.ts`, the host's `gps`). Over (or you set a mark yourself meanwhile —
  then it's yours, left alone): your own mark back as it was, or none (`main.ts eventPrev`, `eventHandsOff`; reaching the
  start ring is not a clearing — `arrivedWp`).
- **Each player's mark, everyone's to see:** a click on the map (`MapView.setWaypoint` → `onMark`) tells the room
  `mark` (90 / 117: `on`, `x`, `z`); the server relays it, keeps the last for a newcomer, forgets it on a clear (`on` 0).
  The others draw it IN ITS PLAYER'S COLOUR beside their own — a pin and "Ravi's mark" on the map, a pin held inside the
  minimap's edge (its way), a ◆ on the compass — never replacing anyone's own GPS. Gone when its player clears it,
  reaches it, or leaves.
- **DEPLOY THE SERVER FIRST:** an old server refuses the unknown intent (the mark stays yours alone; nothing breaks).
- Checked: `cargo test` (`a_mark_is_shared`, the golden frames), `npm run test:wire`, `coopmark.mjs` (17 checks: two
  marks side by side, a race called — both GPSes to its start and back to each one's own after, a newcomer sees both,
  a clear and a leave).

### 22b · An event accepted TELEPORTS you to its start; every teleport by the one search (2026-12-16)

The user: "when each accepts then must teleport to that place, but with our algorithm to not collapse / collide /
overlap; also all teleports should work like that."

- **Accept (Y / the button) → set down at the start**, behind a fade, in your own car (out of a seat, off your feet, the
  trailer unhitched, the winch stowed): one of YOUR OWN standing places (`freeSpot.ts`, the room's `bay` — so four
  accepting at once are never given one spot) inside the ring, else by its edge within the server's enter slack (20 m),
  else the nearest outside it; in, as ever, by standing there (`Events.accept` → host `toStart`; the "I'm in" asked
  out to the slack). Refused, said, and the GPS instead: aboard a plane / flying, on a ladder, in a garage, under a
  chute, a burnt-out car, a car on the wrecker's lift.
- **Every teleport by that search** (`main.ts teleportSpot`): the tower's (from 14 m out on the ladder's side, out to
  105 m), CALL VEHICLE (you kept clear, 30 m first; the old rings the fallback), a drop race's grid slot (taken as it is
  if free — 1 m from everyone, nothing solid — else the nearest free place of your own). The garage's way out keeps
  its apron's spots (already one a player, everyone kept clear).
- Checked: `coopteleport.mjs` — four players far apart, two on foot: all four to ONE TOWER at once, then a race ALL FOUR
  ACCEPT at once (19 checks: ≥ 1 m box to box — least 3.2 m —, on their wheels, still, nothing solid, no water, all at
  their wheels, all entered); `coopdrop.mjs` 47/47, `callcar.mjs` all pass, `coopmark.mjs`.
