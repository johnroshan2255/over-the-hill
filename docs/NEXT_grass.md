# NEXT — the glade grass (hand-off, 2026-12-01)

The user: "in the same project folder you can see a Tiny Glade-like game — only the grass is good in it. Check how that
grass is made, and in our Overhill game a URL param which will load that grass; no need to use the same colour — get
the colour from the ground"; then "also need the cotton wool undergrass"; then "make it more optimized so it costs less
than the previous". **`?grass=glade`** — off by default; without it the carpet is as it was, to the pixel.

## Where it came from: `../tiny-world` (Babylon.js)

`src/world/nature.ts createGrass` + `geometry.ts fluffyTuftData` + `windPlugin.ts` (MEADOW_GRASS / MEADOW_COTTON). What
makes it good, taken over one by one:

| tiny-world | in Overhill (`src/oth/Grass.ts`, `#ifdef GLADE`) |
|---|---|
| TUFTS of long thin blades that arc over and DROOP (`y = h (t − droop t²)`, lean ∝ t^1.5), splaying out and lying across each other, slim soft tips (`1 − 0.85 t^1.2`) | the same shape on Overhill's tufts (the rank cull, the field, the wind, the car's footprint all kept): `droop` 0.12–0.42, lean 0.2–0.6 of the height, width 0.052 × … |
| colour from the ground under the blade, root a touch deeper, mid the ground's, tip lighter and warmer; a tuft ± 8 % | the same ramp on the FIELD's colour (`GrassField` — the ground's own paint at the root); no straw contrast, little root shade |
| DOME normals: a tuft lit as one soft mound | `vN = mix(N, normalize(N + dir · 0.5 t), 0.5)` on the ground's normal |
| velvet sheen at grazing angles; translucent tips back-lit by the sun | `+ albedo · (1 − |V·N|)² · 0.1 · t²`; `+ (0.3, 0.27, 0.1) · sun · back³ · t²` |
| MOUNDS: taller in soft rounded patches | `height × (0.72 … 1.12)` from the paint's noise at ~23 m |
| the COTTON undercoat: a lumpy sheet ~10 cm over the ground the tufts grow out of | `class Cotton`: a 25 cm grid round the camera (snapped: its lumps never crawl), lifted by `lumps()` where the grass grows (the field's growth × approach, flat under the car), sunk under the ground where it doesn't (roads, rock, water); the field's colour, darker in the hollows; lit as the ground is |

## The cost — and how it was brought under the carpet's

Measured with **`scripts/harness/grasscost.mjs`** (new): in one page the frame with the grass and without it, alternately
(the honest pace — `pace.mjs`), so the difference is the grass's own GPU time — NET: the grass hides ground whose paint
is the frame's dearest pixels, so a grass can make the frame cheaper. Uncapped 1080p, the Mac (Metal), the car's view.

| | LOW (what phones use) | ULTRA | vertex runs (ULTRA) |
|---|---|---|---|
| the carpet (as shipped) | **−0.09 … −0.12 ms** | **+0.04 … +0.05** | 0.49 M |
| the first glade | ~0 | +0.36 | 1.04 M |
| **the glade now (the defaults)** | **−0.20 … −0.28** | **−0.03** | 0.40 M |

Three runs each, interleaved: the glade now is **cheaper than the carpet at both tiers** (~0.13 ms at LOW, ~0.07 at
ULTRA). What was found, and done:

1. **Its cost was the vertices SENT, not their work** — every tuft cut at the shader's first line (`?gcut=early`) still
   cost 0.25 of the first glade's 0.39 ms; the lighting ~0.05, the wind and the shade a few hundredths.
2. **A ring sends the tufts its inner edge wants** and the rank cull drops 33–43 % further out, vertices and all: the
   glade has **8 narrower rings** (`[0, .06, .12, .18, .25, .36, .5, .7, 1] × R`), each built near the density it keeps
   (the waste 15–24 %).
3. **The arc where it shows**: 2 segments in the near rings (to ~18 m — still a visible bend at the chase camera), one
   past; **0.6 of the tier's fan** a tuft, tapering out; **0.8 of the carpet's tufts** (the cotton fills between them).
4. **The far cotton**: the carpet's wide blades hid the GROUND out to the grass's edge, the glade's thin ones let it
   through (the carpet's −0.15 ms at LOW was that). The cotton now reaches the grass's edge: a flat 1 m sheet past the
   near 25 cm lumpy one (1 cm under it where they meet; no cell the near one covers) — lit once a vertex in the field's
   colour, it hides the ground's paint as cheaply as the carpet did.

The knobs (the A/B's — URL): `gladeseg` (near segments, 2), `gladefan` (× the tier's fan, 0.6), `gladeamt` (× the
carpet's tufts, 0.8). **The first glade the user saw: `?grass=glade&gladeseg=3&gladefan=1&gladeamt=1`.** Measurement
switches: `?gladeoff=mound,sheen,droop,dome,cotton` (a part left out — a wrong picture, never a setting).

## Round 2 (2026-12-01, the Windows laptop)

- **The carpet was broken by the glade's commit** (6fb7436): the glade's `gladefan` 0.6 multiplied the CARPET's fan
  too — a fractional fan at every tier (6 × 0.6 = 3.6 …), `tuftTile` overran its buffers and the game stopped at
  "FAILED: OFFSET IS OUT OF BOUNDS" without `?grass=glade`. The knobs are the glade's alone now; the carpet is the
  carpet before that commit (its shader changes are all under `#ifdef GLADE`).
- **SETTINGS › GRAPHICS › Grass: Carpet / Glade** (built): `Settings.grass` (default `carpet`), carried as
  `?grass=glade` by `gameParams` (the page's own `?grass=` wins, the harnesses' way); `gladeOn()` read when the grass
  is built, so the title screen's choice counts; changed in pause it restarts the game, as Quality does. Checked:
  the four ways of settings × URL build the right grass; the row in the menu; a click saves it. **REMOVED 2026-12-03**
  (the user: "remove the grass change in settings, our glade the default"): no Grass row, the glade for everyone —
  a Carpet chosen before is dropped on load (`settings.ts`); `?grass=carpet` stays, a developer's A/B only.
- **The mounds baked into the field** (was "not tried"): under the glade the field's B.g is the blade's tallness ×
  its mound, `0.6 + 1.1 g` (0.68 … 1.62) — one noise fetch a vertex less; the picture the same.
  `?gladeoff=fieldmound` reads it a vertex at a time again (the A/B).
- **Three segments in the nearest ring** (was "not tried"): ring 0 (to 0.06 R — ~4 m at ULTRA, the blades under
  the chase camera) has a segment more — a smoother bend on the biggest blades on the screen. `?gladeseg0=` (the
  A/B; 2: as before).
- **The cost on this laptop** (Windows, D3D11, `grasscost.mjs`, interleaved, 7 rounds): unlike the Mac, the glade
  is NOT cheaper than the carpet here — LOW the same (glade 0.11–0.18 ms, carpet 0.13), ULTRA ~0.06 ms dearer (glade
  0.16–0.21, carpet 0.10–0.14; without the cotton 0.10–0.15 — the cotton is the difference). The two changes above
  are inside the noise (± 0.1 ms) either way. The settings' help says "about the same".
- **THE THICK MEADOW BACK as the default** (the user, after playing: "why no thickness in grass, did you remove the
  thick meadow feel?"): the budget above (0.6 of the fan, 0.8 of the tufts, two segments near) had thinned it — a
  look cut for the cost, which the user doesn't want. The defaults are the first glade's now: every blade and tuft,
  three segments in the near rings (`gladefan` 1, `gladeamt` 1, `gladeseg` 3); the far cotton kept. The thin, cheap
  one: `?gladeseg=2&gladefan=0.6&gladeamt=0.8`. Its cost on the Mac was +0.36 ms at ULTRA (the carpet +0.04) — NOT
  measured on this laptop at these defaults yet (the user was playing on the dev server): run `grasscost.mjs` with
  the game closed. The costs in the line below are the thin glade's.
- **THE HILLSIDES' SHORT GRASS — carpet and glade alike** (2026-12-02, the user, with a picture: "on hills, or a
  bit slope place, grass not growing properly — common in the game, not just the new grass"): the blades shorten
  toward rock and scree by the paint's EARLY fields (`paint.ts` `g.rockNear` / `g.screeNear` → the bake's
  `approach`, height × 0.1 … 1). rockNear ran from rv 0.27 to 0.433 — but on a hillside the mask's rock rises slowly
  with the slope, so "a few metres before the rock" was TENS of metres of ground still painted green, its blades a
  tenth to a third of their height. Now 0.39 → 0.433 (scree 0.63 → 0.665, was 0.56): full height up to the last metre
  or two before the rock. Only the grass reads those two fields; the ground's paint is unchanged. Seen at four
  hillsides, 20–38°, and driven. **`?gcut=debug`** (new): every blade at full height, coloured by what cuts it — R
  rock near, G scree near, B the forest's floor (× 0.4, unchanged: "thinner under the forest"). More, taller blades on
  the hills: the cost not measured yet (the user was playing).
- **… and THE FOREST'S FLOOR — the real cause at the user's own spot** (2026-12-02, "no fix is there, it's still the
  same, no grass on slope"): the rock ramp above was one cause, not theirs. At their car (−504, −1195, a 26° hillside
  by the birches — read off their save) `?gcut=debug` was BLUE from edge to edge: the map's FOREST mask (m.a, 4 m)
  covers whole hillsides where only a few trees stand, and its floor cut every blade to 0.4 of its height — open
  green slopes of stubble. Now **`Grass.setCanopy`** (called in `World.build` with `Trees.shade`, the box's trees):
  each tree's crown (`CROWN` × its height, softened 2 m out) stamped on a 4 m grid (1 MB, R8), and the bake shortens
  the blades by THAT in the box — under the trees that stand; the outland (its trees placed later, not in that list)
  keeps the mask's. Checked: at their spot the debug view black but for rings at the trees' feet, the grass full
  height; their spot driven with the keys from their saved position (headless, `?save=0`) — a full meadow.
- **THE COTTON THROUGH THE ROCK** (2026-12-02, the user, circling dark grey lens shapes on bare rock: "only come when
  you reach there, like culling — on all the rock textures"): the glade's cotton, where nothing grows, was sunk only
  5 cm — its own grid (25 cm / 1 m) samples the height at other points than the terrain's mesh, and wherever the mesh
  lay lower the sheet came up through the rock, in the rock's grey, round the camera only. Sunk half a metre now
  where k < 0.3 (the grass's edge as before). Found only in the user's own tab (`?grass=glade` — every rock test before
  was on the carpet); A/B `?gladeoff=cotton` at their view: the patches the cotton's, gone with the fix. (A wrong
  guess on the way — the rain's pools on flat rock removed — was put back: the user asked for them on 2026-11-07.)
- **THE GLADE'S TIPS AGAINST THE SUN** (2026-12-02, the user, toward a low sun: "ground colour and grass colour don't
  match — grass looks more bright than ground"): the back-lit tips added a FIXED warm (0.3, 0.27, 0.1) × sun — several
  times a dark blade's own colour. Now in the blade's own colour and as strong as the ground's sheen under it
  (`albedo × sun × back × t² × 0.33` — t² ~⅓ up a blade: the ground's 0.11). Seen toward a 17:24 sun: the glade's tone
  the far ground's, as the carpet's is.
- **NOTHING STRETCHED — the gorges, the paint** (2026-12-02, the user: "the rock texture is too stretched — make it more
  wide; never stretch anything … that's a rule"; not the grass — recorded here with this round):
  - **`scripts/oth/widen_gorges.mjs`** (Node — no Python on the laptop; outland.py's gorge noise ported and checked: 12
    of its 13 bridges' middles 1–4 m from the ported line): inside each gorge's band (120 m) the land only LOWERED, to
    no higher than a neighbour + tan 52° × their distance (swept till still) — no pit, the floor kept — never more than
    the gorge's own depth (a mountain beside one is not cut), and anything that stays put (out of the band, the bridges'
    spans and ends — the user's "A" —, the roads, the places, the lakes) an anchor the land falls away from at 52° too.
    The gorges' cells over 65°: 8.5 % → 4.7 %, over 55° 20.7 → 12.2 % (what's left: held land, terraces and flanks
    beside a gorge); the roads' 17 398 points and the bridges' 26 ends moved 0.000 m. far.bin's original:
    `scripts/oth/.cache/prewiden`. Then pack.mjs, events.mjs (up to date), cargo test (pass).
  - **`paint.ts paintNoiseTri`**: the ground's paint read three ways on ground steeper than ~31° (|N|⁸ weights; flatter
    ground: one read from above, as before) — in `surfaceAt`, so the ground cache (which paints every slope to ~57°)
    and the live walls alike. The gorges' walls: blotches, not streaks. Left: faint vertical bands of light from the
    8 m grid's columns on a wall (the geometry's, not the paint) — and its COST not measured yet (the user was playing):
    run the ABBA on a mountain view with the game closed.
- **The cotton's edge at water**: looked at by three ponds at ULTRA — the tufts and the cotton stop at the beach,
  nothing over the water.

## What's left

- **A real phone** (`docs/PLAN_phone_test.md`): the numbers above are the Mac's GPU and this laptop's. Run
  `grasscost.mjs` there (no adb on this laptop).
- ~~Default or not~~ — the glade IS the default since 2026-12-02 (the user); the carpet: `?grass=carpet`, or
  nothing else (the settings' row removed 2026-12-03).
- **The cotton at ULTRA on a PC**: the ~0.06 ms the glade costs over the carpet here — a lower near grid, or the far
  sheet only, if it matters.
- ~~The cave's grass has no cotton~~ — the cave was removed whole (2026-12-02, `docs/NEXT_ground.md`).
- **The cotton's edge in the forests**: looked at 2026-12-02 (A/B `?gladeoff=cotton`) — no seam, no lens.
- `scripts/harness/grasscost.mjs` is noisy from page to page (± 0.1 ms): interleave the variants, three each.

## 2026-12-02 — the grass at 70 % of what it was

The user: *"reduce grass quantity / thickness — let's say now it's 100 %, reduce 30 % from it and make it 70 %"*.
`Grass.ts AMOUNT` 0.7 → **0.49** (0.7 of the field as it stood; both the carpet and the glade, every tier; the blades
not widened to make up). `?grassamt=0.7` brings the field before back (the A/B). Measured at ULTRA 1080p
(`abq.mjs "grassamt=0.7|" spawn,omeadow 4`): blades drawn 185 555 → 129 802 at the start; the frame within the noise
(spawn 3.16 → 3.36 ms, its runs 2.8–3.5; the outland meadow 2.42 → 2.44) — the grass a small share of the frame here;
on a phone's GPU it should show (measure it with the phone's runs).

## 2026-12-06 — the cotton through the rock (the user's frame: a pale patch on grey rock by the car, "shown only near the car and under the car")

The cotton is sunk where nothing grows — half a metre (2026-12-02). But the drawn ground is triangles over 2 m cells
near you (4 m and 8 m further out) and the sheet takes the true height every 25 cm (1 m far): in a crease or over a
bump of rock the triangles cut UNDER the true surface — by more than 0.45 m on 1 % of the rock's 2 m cells (up to 3 m
on a cliff), on 10–20 % of its 4 m cells (up to 7 m) — and the sheet came up through them as a patch round the camera.
Now, where nothing at all grows (growth under 0.1), it goes TEN METRES down (`Grass.ts` COTTON_VERT); the grass's edge
as before. Unseen however deep, the same triangles: no cost. `?cottondbg=1` paints the sunk sheet magenta (a
measurement); `scripts/harness/cottonrock.mjs`: 24 rock spots, the valley's and the outland's, 11° – 33° — none on
screen (before: slivers in the creases, 140 px at the North Ridge); 48 spots: one pixel at a grass edge.
