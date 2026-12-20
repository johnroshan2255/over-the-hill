# Real headlights with shadows (2026-12-20)

The user: *"what if we make real light … like in Over the Hill … real light with shadows only if the system has the
power … get sys details at the beginning of the game … if a device can handle that and still give 150+ fps then only
show it, else the old one"* — and *"try to optimize as much as you can"*.

## What it is
- **The light** (`Atmosphere.ts` `realBeam`, `lampShadow`): each lamp a soft cone — wide, a low beam's sharp cut-off
  above its aim, wide below it so the road is lit from the bumper — falling off with distance and lighting what faces
  it. The painted beams (`beamOf`) stay for everyone else, and for the plane's landing light.
- **The shadows**: a camera between the lamps (`renderer.lampView`) draws the world's depth into a 2048×1024 RGBA16F
  image in its own shader pass, `othlamp` (`material.ts lampPass`: depth only; a shader that discards runs whole, its
  holes kept). The light reads it with four taps, a slope bias and a normal offset. Two images take turns: the
  light reads last frame's, with last frame's view-projection, while this frame's is drawn. Reading and drawing one
  image is a feedback loop, and WebGL drops every draw.
- **Room for it**: the ground's and the grass's shaders had all 16 texture units in use. The land's two sun-shade
  textures (valley 4 m, outland 16 m — both 1025²) are now one 2051×1025 texture (`TerrainShadow.ts`, the worker
  writes it). That frees a unit in every shader that reads them.

## The decision (`LampShadow.ts decide` at the load, `background` in play)

**Since later on 2026-12-20 the test is not in the load:** in it, the shadow pass's shaders, compiled from cold, took
13 s of a first visit. The load now only reads the device and a saved answer; with none, the game starts with the
painted beams. Four seconds after it is shown, the pass is drawn unlit until its shaders are compiled. The test then
draws off the screen (the median of up to 7 back-to-back pairs, about 100–150 ms of play held per pair, once per
machine), and the real lamps switch on if it passed. In play it reads 3.7–4.8 ms on this laptop; the game's own frames
share the GPU, so this errs on the safe side.

1. **The device's details**: GPU, backend, phone or not, CPU threads, memory, screen, quality. A phone or tablet,
   ≤ 4 GB, < 4 threads, or a weak/software GPU keeps the painted beams. No test is run.
2. **The test** otherwise, timed as driving (a new shadow image every frame):
   - WebGL2: frames drawn back to back and read back; the slope of a 6- and a 30-frame run, best of three; ~1 s.
   - WebGPU: the GPU's own timestamps over ~1.2 s, and the CPU's side; ~4–5 s.
3. **Real only if ≤ 5.5 ms a frame** (150 fps is 6.67 ms; the rest is left for the game's own work).
4. **Kept** in localStorage (`overhill.reallamps.v1`) by GPU, backend, screen size and quality, so the test runs once
   per machine and setting.

Developer switches:
- `?reallamps=1|0` forces it; `?reallamps=test` measures again.
- `?lampstill=0` turns the standing-still skip off.
- `?lampres=` sets the image width.
- `?lights=off|on`.

`scripts/harness/reallamps.mjs` gives the decision and night shots (painted / real).

## Optimized
- **Standing still**: the image is not redrawn while the lamps haven't moved; a new one every 12 frames, for what moves
  in the beam.
- **The lamp camera's own culling**: the grass, the sky, the water and what's see-through (`othNoCast`) are not drawn
  there at all. No draw call, no vertices.
- The pass writes only depth: every other shader returns at its first line.
- 1024 wide measured against 2048: no difference within the noise. 2048 kept, for sharper shadows.

## The cost
ULTRA, 1920×1080, uncapped, at 22:00, `abq.mjs`, 8 interleaved runs each, RTX 4050 laptop on WebGL2:

| | spawn | road (`oroad`) |
|---|---|---|
| painted (before) | 2.94–2.96 ms | 2.12–2.22 ms |
| real, driving — before the culling | +0.67 | +0.35 |
| **real, driving** | **+0.31** | **−0.06 (noise)** |
| real, standing still | +0.15 | +0.27 |

By day (lamps off): nothing — no pass, and the shader branch is off. On phones and Chromebooks: nothing — they keep
the painted beams.

What the test said on this laptop:
- WebGL2: 2.0–2.9 ms (340–500 fps).
- WebGPU: 3.1–3.2 ms (~320 fps).

## Open
- Only your own car's lamps cast (other players' cars and the companion's light nothing, as before).
- From the chase camera the shadows mostly fall behind what casts them (you sit nearly on the lamps' axis); they show
  as you turn or come up to things at an angle.
