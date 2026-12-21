# Snow (a trial — one patch at a new game's start)

## The patch (2026-12-20 → 21, `SnowPatch.ts`) — REMOVED 2026-12-21

(The user, once the snowland had its own fall: "remove the snow in the starting location which we added for testing".
`SnowPatch.ts`, `snowpatch.mjs` and `snowgroove.mjs` are gone — in git at c3fdb54. The snow on the car is now laid by
the snowland's fall — one keeper, `CarSnow.ts carSnowKeep`, by `Atmosphere.snowFallAt` where the car stands — and
`carsnow.mjs` puts the car in its core: docs/PLAN_snowland.md, step 4.)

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

## Snow on the glass, and the wipers (2026-12-21)

The user: "make sure the wiper can wipe it from the window like we do for rain".

Every garage car's windscreen is too steep for the depth grid. Seen from above it is 0–34 cells that hold snow; the
off-roader's upright pane is about 2 cells deep. So the glass gets its own snow:

- **A film of flakes** drawn by the glass's own shader (`Vehicle.ts` GLASS_SNOW), laid along the pane's face. It starts
  as scattered flakes and small clumps and joins into a cover in about 45 s under the fall. A pane leaning back holds
  all of it, an upright windscreen most, a side window less, and glass facing down none. Out of the fall it melts in
  about 200 s, quicker when driving.
- **The wipers (P) wipe it** with the rain's own per-pixel test of where each blade has passed (`Drops.ts` `wipedBy`).
  On the blades' fans there is only what fell since the blade went by while they sweep, and what comes back once they
  stop.
- **From outside** it is lit as rough snow, so an upright pane's snow catches the sky too. **From the seat** it shows the
  day's light coming through it: bright where thin, never dark grains.
- **On the grid's own snow** (a pane flat enough to hold the deposit), the blades clear the cells they pass each frame.
  Half of what lay there is heaped just past that end of the stroke, and the rest is thrown off.

The glass's snow look is a fourth look of the car's shell (`RainShell`). It is made the first time snow falls on the car,
hidden while its shader warms, and drawn only while there's snow on the glass. Until then the glass is drawn by the
shader it always had. On LOW and with `?carsnow=0` it is never made.

**Cost.** From the driver's seat with the windscreen covered (the glass is most of the frame), uncapped, 8 rounds: 4.5 ms
a frame with the snow on the glass and 4.4 ms without, the same draws. While the wipers sweep over snow, `CarSnow.update`
takes 0.06–0.12 ms a frame. `UNCAP=1 ABGLASS=1 AB=8 carsnow.mjs` runs that A/B. The harness also wipes for 3.3 s and
shoots from the seat while the blades sweep and after (`carsnow_glass_inside`, `_wiping_inside`, `_wiped_*`).

## The black speckle in the cabin and on the hands (2026-12-21)

It wasn't the snow. It came from the matte "painted-miniature" paint of 2026-12-17 (`uMatte`):

- **The cabin.** Its dark pits on bare metal and trim fell on everything that isn't paint, including the dash, seats,
  liner, door cards, steering wheel and controls. Those parts are now marked as cabin (`paintMask` −1, `loadModels.ts`)
  and the pits skip them.
- **Within arm's reach.** The paint's own speckle, and the trim's pits, fade out within 0.9–1.8 m of the eye. From the
  seat, the painted metal round you (the pillars, the sill under the windscreen) read as black grit at that size. From
  outside the car looks as before.
- **The hands.** The driver's body, the weapons, the props and the world's baked assets borrow the car's shader but never
  set `uMatte`, so they took whatever value the last car drawn left behind. They now set it to 0, as they already did for
  the car's other values (`uSnowCoat`, `uCoat`).

## Low-end devices (the LOW tier, 2026-12-21)

The user: "in low end device don't snow on cars, or just a low cost thing … no real bends of snow while driving … make low
end faster too". `SnowPatch.setLow`, from the quality tier, before the patch is made:

- No snow settles on the car: `CarSnow` is never made, so no draw and no step.
- No grooves pressed while driving: the mound only builds up and is never pressed. The car drives on the ground under it.
- The mound's grid is 18 cm, not 4.6 cm, drawn as its own triangles (no B-spline). Its build-up is stepped once a
  second, as on the other tiers since the smooth grooves.
- 300 flakes, not 700.
- Its light comes from the grid's own normals, made on the CPU: no depth texture read 16 times a pixel, and no texture
  upload.

Measured (`LOWCHECK=1 Q=tier=low carsnow.mjs`): a rebuild of the mound takes 0.04–0.07 ms once a second, normals
included (from the smoothed ground since the smooth grooves).

## Smooth grooves, and no tyre marks (2026-12-21)

The user: "still showing triangles when we go on snow, it must create smooth bends". What made the triangles and teeth,
found one by one with `snowgroove.mjs` (a turn through the patch, shots from low, across and above; `DUMP=` writes the
grid's arrays to look at):

- **The land's own triangles.** The snow was lit with the normals of the ground under it, and the ground is drawn in flat
  triangles a metre or so across. Every crease between them showed through the snow. The snow's light now comes from
  the ground smoothed over ~0.5 m (`groundS`). Its height stays on the real ground, so it never dips under it.
- **The surface drawn as the grid's own triangles.** It is now a cubic B-spline through the depth grid: the height in
  the vertex shader and the slope at every pixel in the fragment shader (`BSPLINE_GLSL`, 16 reads of an R32F texture).
  The slope and the light are continuous, with no facets and no creases at the cells.
- **A 9 cm grid sampling a bend as a staircase.** The grid is now 4.6 cm (283 × 283), with a mesh vertex at each point.
  Only the cells near the snow are drawn (62k triangles).
- **Round prints every 6 cm.** Each wheel's path since the last press is now one swept stroke (each point by its
  distance to the segment). The prints' overlaps had left a hatch down the groove.
- **The lip in beads.** The lip beside a groove is now a profile of each point's distance to the whole path
  (`near`), the nearest of all strokes. Before, each stroke gave the lip's crest to points nearer the groove. The lip's
  height comes from the snow's depth, not the tyre's: its bounce frame to frame had stepped it.
- **Yes / no decisions per point** ("already pressed: no lip", "deeper than the wall: cut", a lip cut again by every
  stroke that touched it). These gave a zipper at the grid's spacing; every rule is now a min or a function of a
  distance. The wall is a smootherstep (curvature eased at both ends) and the lip a cos⁴. The depths get one
  [1 2 1] easing each way before they're sent.
- **The body's corners pressed frame by frame** left scallops down its edge in a turn. The body is now swept: the hull of
  its box last time and now, rounded, measured only outside the current box. Its height is eased over ~0.3 s, since its
  bounce left rungs across the track.

**The cost.** Pressing runs 20 times a second. The body works only on the band its box moved into, row by row
(`rowSpan`). A wheel or body that hasn't moved does nothing. Only the box that changed is worked out and sent. The
build-up and refill are stepped once a second, and once the mound is grown only the box ever pressed is refreshed.
Measured on the Mac:

| | before (9 cm, committed) | now |
|---|---|---|
| CPU, a driving frame (averaged) | ~0.1 ms (press and rebuild every frame) | 0.09 ms (0.27 ms every third frame) |
| CPU, standing in it | press and rebuild each frame | 0.005 ms |
| CPU, the build-up (first 2.5 min) | 0.05 ms × 4 a second | 0.2–0.25 ms × 1 a second |
| frame, the mound filling the screen (uncapped A/B, `UNCAP=1 AB=8`) | 4.5 vs 4.2 ms off (0.3) | 4.4 vs 4.2 ms off (0.2) |

**No tyre marks.** The user: "when we drive we create a tire mark, remove that from the game, we can save cost by that".
`TyreTracks.ts` is deleted whole: its instanced draw of up to 3 600 tread quads, its four ground tests a frame, its
bike marks and its cull. The snow's grooves are the only marks a wheel leaves.

**Left.** A slight step where a pane meets a pillar, from the 4 cm grid. The shell's top is not laid again after a crash
dents it, or while a door stands open. While the wipers sweep in a fall, almost nothing lands between strokes (the film
comes back over ~45 s once they stop). The film doesn't heap at the ends of the stroke; only the grid's snow does.
