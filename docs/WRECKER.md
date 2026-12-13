# The wrecker (2026-12-12): the model, and in the game

The user asked for a tow truck parked by the garage, in solo and co-op, free for anyone. It brings any broken car (yours or another player's) to the garage by **lifting** it, like GTA San Andreas' tow truck: the front or the back of another car, broken or not. Every part moves. It is built on a real, older truck, as the rest of the garage is.

**Built: the model (below) and THE GAME** — a wrecker parked by each of the four garages, driven by anyone, its wheel lift
working on your own car and on another player's, in solo and co-op (its section «In the game»). **Deploy the server
first**: the `lift` message is new (85 / 112).

## The real one

- **The truck:** a **1992–96 Ford F-350 4×4 Regular Cab dually** (the ninth-generation F-Series, "OBS"), cab and chassis.
  - 137 in (3.48 m) wheelbase.
  - About 60 in from the cab's back to the rear axle.
  - LT215/85R16 tyres (r 0.386 m), twin at the back.
  - The Dana 60 front axle on leaf springs.
  - The E4OD automatic on the column, the transfer lever on the floor.
- **The body:** a light-duty **self-loading wrecker** of the Holmes 440 / Vulcan 810 class:
  - a low-profile boom on a pivot mast, its winch;
  - a hydraulic wheel lift under the tail, folded up vertically to drive;
  - side lockers, a headache rack and a light bar.
- **Sources** (the wheelbase and cab-to-axle figures are forum and bed-builder numbers, not Ford's own sheet):
  - [Ford F-Series (ninth generation)](https://en.wikipedia.org/wiki/Ford_F-Series_(ninth_generation))
  - [1994–1997 F350 wheelbase (Ford Truck Enthusiasts)](https://www.ford-trucks.com/forums/1092543-1994-1997-f350-wheelbase-information.html)
  - [CM Truck Beds' cab-to-axle reference](https://cmtruckbeds.com/quick-reference-for-ordering-a-truck-beds/)
  - [Holmes 440 history](https://holmeswreckers.baremetal.ca/440.htm)
  - [Vulcan 810 / Holmes 440 (Lynch)](https://www.lynchchicago.com/w/vulcan-810-/-holmes-440)

## The files

- **The build:** `frontend/scripts/oth/wrecker.py`.
  - Run it in `frontend/`: `blender -b --factory-startup --python scripts/oth/wrecker.py -- [PREVIEW=<dir>] [SHOTS=back34,work_side,…] [SAMPLES=32]`.
  - It takes about 80 s; the preview renders take 10 s each.
  - It needs Blender 5.2 (the glTF exporter's colour patch is applied).
- **The output:**
  - `src/assets/models/vehicles/wrecker.glb` (PC) and `wrecker.m.glb` (phone): 3.29 / 3.11 MB, ~51.3 k triangles. (2026-12-12: the cab's side behind the door closed — the kit's pickups had a slot there, sill to roof; `carkit.py`, the Sierra, Powerline and Forty-Five rebuilt with it.)
  - `src/gameplay/vehicle/wrecker.json`: the kit's measures (wheels, hub, hip, gauges, paint) plus `rig`, `dualRear`, `dualOffset`. This is not `cars.json`: `cars.py` was not run, and nothing reads this file yet.
- **How it is built:**
  - `carkit.build` makes the cab the same way as every car: hollow, hinged doors, dials and needles, pedals, column shift, transfer lever, wipers, AO and dust baked, the painted texture.
  - The script hooks the kit's `finish` / `join` / `weather` / `paint_texture` / `export`. The hooks:
    - take the pickup's bed off (every face wholly behind the cab);
    - add the wrecker body and the rig;
    - make the rear wheels twin (`wheel_RL` / `wheel_RR` each carry both tyres, centred 0.755 m out).
  - `carkit.py` itself is unchanged.

## The rig

- **Where a part's data lives:** each part is its own object, named `wr_*` so the loader's name rules leave it alone. It is drawn as body until the game animates it. Its glTF extras (glTF space) are:
  - `rig`: its kind;
  - `pivot`, `axis`, `dir`, `aim`;
  - `rides`: the part it is carried by;
  - `range`.
- **The rest pose** is the truck as driven: boom down, lift folded up, lockers shut.
- **Positive values** mean up / open / out.
- **The kinds:**
  - `turn`: an angle about `axis` at `pivot`.
  - `slide`: along `dir`.
  - `spin`: free.
  - `aim`: a ram's half, turned at `pivot` to keep pointing at `aim`, which moves with `aim_rides`.
  - `stretch`: the cable, `aim` plus a scale along it.

| part | kind | rides | range | what |
|---|---|---|---|---|
| `wr_boom` | turn | — | 0 … 0.61 rad | the boom up (24° → 59°) |
| `wr_boom_ext` | slide | wr_boom | 0 … 0.7 m | the telescope out (keeps 25 cm inside) |
| `wr_sheave` | spin | wr_boom_ext | — | the pulley at the tip |
| `wr_hook` | turn | wr_boom_ext | ±0.6 | the cable and J-hook, swinging (`eye`: its hook point) |
| `wr_drum` | spin | — | — | the winch drum |
| `wr_cable` | stretch | — (aim: wr_boom_ext) | — | drum → sheave |
| `wr_boom_ram` / `_rod` | aim | — / wr_boom | — | the boom's ram (0.63 … 0.93 m, barrel 0.5 + rod 0.5) |
| `wr_lift` | turn | — | 0 … 1.82 rad (`deploy` 1.70) | the wheel lift unfolded and lowered (stowed = 0) |
| `wr_lift_ext` | slide | wr_lift | 0 … 0.5 m | its inner tube out |
| `wr_lift_head` | turn | wr_lift_ext | ±0.4 | the crossbar head, kept level (`cradle`: the middle between the arms' feet) |
| `wr_arm_L` / `_R` | turn | wr_lift_head | 0 … π/2 | the L-arms swung open to cradle a pair of tyres |
| `wr_lift_ram` / `_rod` | aim | — / wr_lift | — | the lift's ram (0.52 … 0.79 m) |
| `wr_bin_L` / `_R` | turn | — | 0 … 1.75 | the front lockers' doors (hinged at the front) |
| `wr_hatch_R` | turn | — | 0 … 1.6 | the right rear locker's hatch (hinged at the top) |
| `wr_ctl_1…4` | turn | — | ±0.3 | the valve levers on the left rear (`works`: boom, boom_ext, lift, lift_ext) |
| `wr_beacon_L` / `_R` | spin | — | — | the amber beacons |

The cab's own parts (`door_FL` / `FR`, the needles, pedals, `gear_lever`, `lever_transfer`, wipers) are the kit's, read by the loader as on every car.

## Checked

- **The build's own asserts:**
  - each ram reaches over its whole travel;
  - the telescopes keep an overlap;
  - the folded lift clears the tail by 6 cm;
  - worked, the lift's head sits 8–16 cm off the ground, its cradle 1.6–2.1 m behind the tail.
- **The model checks:**
  - `insideout.mjs`: 0 inside out.
  - `zfight.mjs`: nothing of the wrecker's own. What it lists is the kit's, the same on `sierra.glb` (the cab's linings, the leaf packs, the tyres' lugs). The firewall lining, 4 mm off here, is moved back to 12 mm in this script.
  - Vertex colours are present on every material.
- **Renders:**
  - front ¾, back ¾, side, rear, top, cockpit;
  - the WORK pose: boom up and out, lift down and out, arms open, lockers and a door open.

## In the game

- **Where it stands:** one by each garage (`Shops.ts`'s four), beside its shed, nose out — the spot found at load from
  a few tried beside the apron, clear of every static box and flat enough (`Wrecker.bays`). Drawn within 400 m, as a
  `RemoteCar` with a kinematic solid; nobody's. Taken, the bay is empty; left 250 m behind (or dropped off), it is
  back in its bay. In co-op a bay whose wrecker another player drives is left empty in your game too (theirs is drawn
  where they are).
- **Taking it — F at its door** (the prompt "Drive the wrecker"): on foot, F gets you in as into any car. Your own car
  stays where you left it, solid, its damage as it was (drawn from `car.dented`); the wrecker is a car of the catalogue
  (`catalogue.ts SERVICE`: `wrecker`, a 1994 one-ton, V8, auto, part-time 4WD, twin rear tyres — `Vehicle.dual`) driven
  as any other; its spec in `specs.ts` (3 400 kg, 183 kW, 556 N·m, the rear springs stiff for the lift's load), its rear
  axle `twin` (two tyres' rubber to heat — `drivetrain/spec.ts`), the whole `drivetrain.test.ts` suite passing
  (`CARS=wrecker npm run test:drivetrain`). F at your own car's door gets you back in it, the wrecker left where it stands. It is never saved as
  your car (`save.ts` keeps the one you came in), never in the garage's lists, and its petrol is always full.
- **The lift — I** (the wheel's LIFT item; the HUD's prompt tappable on a phone), only at a stop:
  - down: the lift unfolds and lowers, its arms swing open (`LiftAnim` — first the lift, then the rest; folding the
    other way round), the hydraulic pump heard (`Audio.hydraulic`), the beacons turning;
  - backed up to a car — lined up with it (within ~30°), its front or back axle 0.35–0.85 m behind the cradle at rest
    and within 0.5 m of the middle — the prompt names it: "Lift your Sierra K by its front", "Lift Ravi's car by its
    back"; the lift runs out to it (`wr_lift_ext`) and the wings to its track (`wr_wing_L/R`, new in the model: the arms
    on sliding wings, 0–0.3 m);
  - I: up — that axle's wheels ~0.4 m off the ground, the car on its other axle; nothing under it, I folds the lift away;
  - I again: let down and let go.
- **Towing** (`Wrecker.fixed`): the lifted car follows as a trailer, its lifted axle in the cradle, its other wheels
  rolling one wheelbase behind (`Trail`); the truck feels its share of the weight (~9 kN for a Sierra) and its drag;
  pulled too hard (3.2 m off the cradle, a crash) it drops.
- **Your own car on it** is drawn hanging off the lift; backed onto a garage's circle with it up, the garage opens with
  it inside (`garageWatch`: "Delivered — your car is in the garage") — you are back in your own car and the wrecker
  goes home. **Another player's car on it** — the truck stopped on the circle, they in their seat: THEIR game opens
  their garage (`lifterAt` in `garageWatch`), and ours lets go when the server says they're in it ("Delivered — Ravi's
  car is in the garage"); in there nothing pulls their car (`inGarage`). The wrecker alone: "The wrecker stays out —
  bring a car in on its lift (I)".
- **Another player's car (co-op):** the lift is told on the wire (`lift`, below); the server checks it and tells the
  room. In the lifted player's own game their car is pulled onto the cradle of the wrecker as they draw it (a spring and
  damper — `Wrecker.fixed`, `car.tow()`), in neutral, the brakes off; they ride along and can get out. F by your own
  car's door while you drive a wrecker gets you into it even with a friend's car nearer its middle (`pressF`). Everyone else
  draws it as it comes. Their getting out, a car change or leaving lets it go (the server's `unlift`).
- **The wire:** event `lift` (85) — `sid, state (0 folded · 1 down · 2 up), to (the sid lifted, 0 none), end
  (0 front · 1 back), ext (cm), wing (cm), car, paint` (a player's own car's id and paint when it is their own on the
  lift); intent `lift` (112) the same without `sid`. The server (`world.rs`): bounds, `to` a member other than you, not
  on another lift, within 16 m; `to` and `car` only up, never both; kept per member and told to newcomers; test
  `a_wreckers_lift`. `?wrecker=0`: none.
- **Harnesses:** `scripts/harness/wreckertest.mjs` (solo: parked by all four, taken, the lift down, found, up, towed
  with its axle in the cradle all the way, let down, by the back, delivered into the garage, back in your own car, home
  when left, the save) and `scripts/harness/coopwrecker.mjs` (two players: seen taken, the bay covered, the lift down,
  the other's car found, lifted in its own game, towed to the garage and DELIVERED into it, out again free, one's own
  car on the lift drawn by the other) — both ALL PASS (2026-12-12; the solo one three times running). Alongside: `npm
  test`, `npm run test:wire`, `cargo test` (incl. `a_wreckers_lift`, golden), `towtest` (against a release server),
  `winchtest`, `garagetest`, `fueltest` all passing; `prodcheck.mjs CARS=wrecker,sierra,fortyfive,powerline` clean on
  the production build (the wrecker 976 kB gzipped, fetched only near a garage — the new game's knoll is 1 km from the
  nearest).

## The cost

A parked wrecker in view, against `?wrecker=0` at the same spot (the Falls Road Garage's apron, the chase camera; 1080p,
uncapped, interleaved, GPU-drained — `wrcost.mjs`'s way, `abq.mjs`'s method; 2026-12-12, the laptop):

| tier | without | with | draws | triangles |
|---|---|---|---|---|
| ULTRA | 3.22 ms | 3.42 ms (+0.20, in the spread 3.1–3.9) | 84 → 90 | +51 k |
| LOW, the CPU 4× slower (a phone's) | 30.70 ms | 31.23 ms (+0.53 — ~0.13 ms of a real CPU) | 79 → 82 | +50 k |

A car more in view — no work a frame while it stands (posed once in its bay; the rig one merged draw at rest, its parts
drawn apart only while they move). Out past 400 m it isn't drawn or solid at all.

## Left (in order)

1. **Deploy the server first** (`lift` 85 / 112 is new; an old server drops the intent — the lift then works in your own
   game only), then the client.
2. **The user's eye**: drive it — take one at a garage, lift your car and a friend's, tow, deliver.
3. **The phone**: a parked wrecker is a car more in view (51 k triangles, ~6 draws — a kit car's +20 %).
4. **Not built**: the boom and hook do nothing in play yet (the lift does the towing; the winch is E as on every car);
   the companion's car can't be lifted (solo's other car is the companion's, scripted); the lockers and levers are drawn
   shut (the levers move with the lift).
5. **What bites**: in co-op the lifted car rides its own game's physics, pulled onto the cradle of the truck as that
   game draws it (moved on by the delay — `ahead`): on the lifted player's screen their car can sit up to ~0.5 m off
   the cradle at a crawl, more at speed; the lifter's game draws it right.
