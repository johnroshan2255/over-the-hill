# The edge of the map

2026-12-07. The user: "we can drive, use the plane or the free camera to go outside the map … if we try to go outside,
show a reddish warning, like in Genshin Impact". Chosen: **the screen's tint AND a barrier in the world, a chime, the
plane turned back by itself**. The line and the free camera were left to the defaults: today's playable edge, and the
free camera held inside it too.

## What it was

The world drawn is 16 km across (±8 192 m); the PLAYABLE land 12.3 km (`MapData.play`, ±6 144). Invisible walls stand
40 m inside it (`Physics.buildStatic`: boxes 1.2 km high either side of y 900 — the top at 2 100 m).
- **car / bike:** eased to a stop at the wall (`Vehicle.edge`, `Bike`: the speed outward capped within 75 m, nothing at
  8 m — no blow); a toast "The edge of the map — turn back" every 7 s within 160 m.
- **on foot:** stopped by the wall, nothing said.
- **the plane:** its collision ray (`Plane.hit`) is only cast within 45 m of the ground — there the wall was SOLID: flown
  into low, it struck like a cliff (wings, a wreck). Any higher it went straight through, out over the rim, past the
  end of the drawn world.
- **the free camera:** no limit at all.

## The line

**One line for everything: the walls' (±`map.play − 40`, ±6 104 m), a square.** `d` is how far inside it the player is
(the nearer side; under 0 outside).

| band | from | what |
|---|---|---|
| NOTICE | `d` < 300 m | the screen's edges tinted red, rising to the line; **LEAVING THE AREA · TURN BACK**; one chime as it's entered |
| WARN | `d` < 100 m | the tint pulsing; the chime again while you move outward — every 1.4 s at 100 m down to 0.5 s at the line |
| BARRIER | that side within 150 m | the wall SEEN: a red hexagon grid on the line, only round you (a bubble, 90 m — 220 m in the plane), stronger as you near it |

- the tint halved while you're heading back in (faster than 1 m/s inward) — turning back is felt;
- the chime: a single soft bell (`OthAudio.edgeTing` — oscillators, nothing loaded; the Sound setting mutes it);
- **car / bike / on foot:** as before at the wall (the soft stop); the old toast gone — the banner says it;
- **the plane:** never stopped by the invisible wall in the air (its ray leaves the edge walls out once it's off the
  ground — on the ground they stand as for a car). TURNED BACK BY ITSELF: airborne, more than 25 m up, heading outward
  (the velocity's cosine with the outward normal over 0.15) within its turn's room of the line — `v² / (g · tan 40°) +
  150 m` (60 m/s: 590 m; 78 m/s: 890 m) — the roll and the pitch are taken: a 40° bank (20° under 60 m above the
  ground) toward the inward heading, the flight path held level (a little up under 80 m); the ground round the turn
  watched — ahead and swung toward the inward heading, 1.5–6 s out: rising to within 45 m of the plane, it climbs
  (up to 0.8 of the stick) and the bank is kept to 20° (flown low at the line, a level turn met a hillside); the power
  and the rudder stay yours. Let go within 25° of inward. The banner says **TURNING BACK**; a chime as it takes over. The four strips stand
  500 m and more from the line: a take-off toward it climbs through 25 m before the turn's room.
- **the free camera:** held inside the line (`FlyCam.bound`).
- co-op: each player's own — nothing on the wire.
- `?edge=0`: as before (the A/B).

## Cost

Measured (`abq.mjs "|edge=0" edge,lake 4` — ULTRA, 1080p, uncapped, interleaved; the Mac, 2026-12-07):

| view | with | `?edge=0` | |
|---|---|---|---|
| `edge` — 30 m off the line, looking at it (the barrier fills the screen) | 2.065 ms | 1.900 ms | **+0.165 ms** |
| `lake` — anywhere else | 2.429 ms | 2.484 ms | 0 (noise) |

- the tint: a CSS gradient over the canvas (as the vignette — Glow.ts): the page's compositor blends it, no GL pass;
  its opacity set only when it moves 0.02; UNDER the HUD (z-index 0, just after the canvas in the page) — the minimap,
  the compass and the dials stay clear, the banner over it;
- the barrier: up to two quads (a corner), each drawn only within 150 m of its side, its fragments only where it
  covers the screen and inside the bubble — nothing at all elsewhere on the map;
- the plane's turn: a few lines a physics step while it's within its turn's room.

## Checked

`scripts/harness/edgecheck.mjs [outDir]`: of the four sides, the gentlest lane with no tree on it (the car is driven
blind); there
- the CAR driven at the line from 330 m: the tint from 279 m, the banner from 296, the barrier from 149, the chimes; it
  stops 8.8 m short with no blow in the soft stop (its last 80 m);
- ON FOOT walked at it from 60 m: the banner, the tint, the barrier;
- the FREE CAMERA flown at it from 30 m: held on the line;
- the PLANE flown straight at it, level at 58 m/s with its hands holding it so — high (1.5 km out, 300 m over the run's
  highest ground) and LOW (800 m out, 40 m over it; the lowest in the turn 76 m): taken over at ~645 / 575 m, TURNING
  BACK said, never past the line (its furthest ~100 m short), heading back in, whole, still flying.
Pictures of each band in `outDir` (2026-12-07: all ok, no page errors).
