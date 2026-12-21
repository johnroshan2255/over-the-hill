# Snow (a trial — one patch at a new game's start)

## The patch (2026-12-20 → 21, `SnowPatch.ts`)

A 5 m fall of snow 8 m ahead of a new game's car, and the mound it builds on the ground. The wheels press grooves in it,
the body levels it, and fresh snow fills the grooves again. `?snowpatch=0` turns it off; `snowpatch.mjs` checks it.

## Snow on the car as a real deposit (2026-12-21, `CarSnow.ts`)

The user: "on the car it looks like a paint. i want it to be like gradual snow deposit … if snow falls on the same spot
it will grow … it must get a height … on windows from inside it looks like a black sand".

The snow before this was one number for the whole car. It uncovered a fixed speck pattern in the car's shader, and its
"height" was only bent light, the same everywhere once covered. It is gone: the car's shader is back to what it was
before the snow work.

- **The depth grid.** A grid of 4 cm cells over the car seen from above, in the car's own space. For each cell it keeps
  the shell's highest face (body, cabin, doors, glass) and the snow's depth there. The faces are laid on the grid once,
  a few ms a frame, the first time the car stands in the fall.
- **The fall.** Flakes land one at a time at random cells, each a soft 3 × 3 heap, and some places catch more than
  others. Snow lands on snow, so it grows where it falls.
- **Where it holds.** It holds on what faces up and slides off a panel steeper than about 35–58°, onto the next one or
  off the car. At an edge of the shell it rounds over into a shoulder (about 31°), and what goes over the edge falls
  off. It never gets deeper than 8 cm.
- **The drape.** One mesh, a vertex per cell, at the top plus the snow. Where there's no snow the vertex sinks 2.5 mm
  under the shell, so the snow's edge comes out of the paint and never lies on it. Its normals come from the snow's own
  surface, and its edges have real thickness from the side.
- **From inside.** Seen through the glass from inside, it shows the light coming through it: bright where thin, grey
  where thick.
- **Out of the fall.** It melts in about 4 min, quicker when driving, the thinnest places first, so it breaks into
  patches.
- `?carsnow=0` turns it off.

**Cost.** Nothing until snow first falls on the car: no object, no draw, nothing in the car's shader. While it has snow:
one draw call (about 6k triangles), and a step 10 times a second of 0.12–0.2 ms, with its buffers re-sent only when
the snow changed. The uncapped A/B in headless Chrome on the Mac, with the car covered and the drape shown and hidden in
turns over 8 rounds, gave 4.1 ms a frame with it and 4.2 ms without (CPU 3.24 / 3.22 ms): nothing measurable.

**Check.** `node scripts/harness/carsnow.mjs <out>` (in `frontend/`, a dev server on 5200). It runs the deposit's clock
ahead (`AHEAD=5,20,60,150` s of fall), takes shots from above, the side, close and from the driver's seat, then melts it.
It prints the step's cost and the triangles, and `UNCAP=1 AB=8` runs the frame A/B. Use `Q=car=e30` for a car with a
raked windscreen.

## Low-end devices (the LOW tier, 2026-12-21)

The user: "in low end device don't snow on cars, or just a low cost thing … no real bends of snow while driving … make low
end faster too". `SnowPatch.setLow`, from the quality tier, before the patch is made:

- No snow settles on the car: `CarSnow` is never made, so no draw and no step.
- No grooves pressed while driving: the mound only builds up and is never pressed. The car drives on the ground under it.
- The mound's grid is 18 cm, not 9 cm: 5k vertices instead of 20k. Its build-up is stepped once a second, not four
  times.
- 300 flakes, not 700.
- Its light comes from the grid's own normals, made on the CPU: no depth texture read 16 times a pixel, and no texture
  upload.

Measured (`LOWCHECK=1 Q=tier=low carsnow.mjs`): a rebuild of the mound takes 0.042 ms once a second, normals included.
The normal tier's takes 0.05 ms four times a second, and again every frame the wheels press, with its texture sent
each time.

**Left.** A slight step where a pane meets a pillar, from the 4 cm grid. The shell's top is not laid again after a crash
dents it, or while a door stands open. The speckle on the cabin's pillar, headliner and dash, and on the hands, is the
cabin's own grain: it shows with no snow too.
