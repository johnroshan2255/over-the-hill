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

## What's left

- **A real phone** (`docs/PLAN_phone_test.md`): the numbers above are the Mac's GPU. Run `grasscost.mjs` there.
- **Default or not** — the user's: make the glade THE grass (`GLADE` true without the param), or keep it a choice
  (SETTINGS › GRAPHICS › Grass: Carpet / Glade — not built).
- **The cave's grass** has no cotton (`!cave`); the cave floor's blades are the glade's shape.
- **The cotton's edge**: where the grass stops growing (a road's verge, a rock) the sheet sinks into the ground over a
  metre or two of its grid — looked at by the roads, fine; not looked at on every kind of edge (water, the forests).
- **Not tried**: the near segments at 3 only within ~4 m; the mounds' noise moved into the field's bake (one texture
  read a vertex less).
- `scripts/harness/grasscost.mjs` is noisy from page to page (± 0.1 ms): interleave the variants, three each.
