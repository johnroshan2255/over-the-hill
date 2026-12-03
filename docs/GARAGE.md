# The garage (2026-12-03)

The user: *"now we have garages in our game, so mark them on the map. From there you can upgrade your vehicle — show a
yellow circle like in GTA, and when you go there it shows your actual garage. … tyre upgrade, power upgrade, engine
upgrade, repair, colour change, each needs money. We can upgrade all sorts of things like in GTA, and based on the upgrades
our vehicles will work in the game."* With a picture of GTA-style tuning (GARAGE / VEHICLE / UPGRADE / PAINT …, the car on a
turntable, its numbers on the left, the parts on the right, the cars along the bottom) — *"make our garage like this, but
in our colours and theme."* Then: *"in co-op a player can go to settings › garage and upgrade — but if he goes into the
in-game garage, the other players can't until he is done"*; *"make sure we can see the selected car, and inspect it — all
the sides, how the colour looks, like GTA 5 — and at that time unload the cost-consuming things, for optimisation. Make it
perfect for CrazyGames."*

## What there is

| where | what |
|---|---|
| **The four repair shops are the garages** (`shopDefs.ts`: 410 Summit Repairs, 411 Falls Road Garage, 412 Northfork Repairs, 413 Hank's Repairs) | a **yellow circle** on each apron, 4.6 m out from the door (`Shops.ts MARK` — GTA's marker: a short column of light over a ring and a faint disc, breathing; additive; not drawn past 900 m). On the map and the minimap **from the start, even under the fog**: a yellow square with a wrench (`Chart.drawPlace`, `Regions.hides` lets shops through) |
| **Driving in** (`main.ts garageWatch` / `enterGarage`) | into the circle at ≤ 25 km/h (faster: "Slow down"). The car is taken into the bay behind a fade, the door rolls down, the screen opens over the car. Out of gameplay for CrazyGames (`gameplayStop`); the mouse released |
| **Inside** (`GarageRoom.ts` — rebuilt 2026-12-04, below) | a WORKSHOP round your car, after the user's picture: concrete floor, block walls and tin above, pendant lamps, tyre racks, a pegboard and a workbench, a red tool chest, the roll-up door open onto pines — the car on a TURNTABLE. Three draws. Its own light on the car (`studioLight`) whatever the hour and the weather — put back on the way out |
| **The turntable** (`GarageCam` in `GarageSet.ts`) | the CAR turns, not the camera ("rotate model: left-click and drag" / "swipe to rotate" till it's done once): a drag, A / D held, a flick runs on and slows; a slow showroom turn when left alone. The wheel or a pinch to zoom. **360° INSPECT** (F, or the button): everything but the car's name goes; views 360° / FRONT / SIDE / REAR / TOP / WHEEL (C steps them) |
| **The screen** (`ui/Garage.ts`, `garage.css`) | tabs VEHICLE · UPGRADE · PAINT · REPAIR · DRIVING · RANGER, the purse at the right; left: the car's name, year, layout, power, "n upgraded", 360° INSPECT, and seven bars (power, torque, weight, top speed, off-road grip, braking, toughness) — the upgrade looked at shown on them in green (or red: worse) with its numbers; right: the tab's panel; VEHICLE: the cars along the bottom in your paint. Keys: on VEHICLE Q E the cars along the bottom and Tab the tabs (the picture's), elsewhere Q E tabs; arrows choose, Enter buys / fits, Esc leaves. On VEHICLE a car that's yours has the picture's **UPGRADES** panel on the right — ENGINE / SUSPENSION / TIRES / UTILITY, the next level, its price and what it does to the numbers, fitted in one press (the rest of the parts on UPGRADE). Phones: everything a tap (hints that aren't buttons hidden); held sideways the numbers trimmed to four, held upright the panel under the car |
| **VEHICLE** | a car looked at is **brought into the bay** (in its own paint and upgrades) 0.28 s after the last key — the turntable veiled, "Bringing it in" with how far its model has come; only the LAST car asked for is brought in (passed over on the way: never fetched), a car asked for twice is fetched once. Inspect it before buying; Enter / tap again: buy (asked twice) or drive it. Leaving the tab brings the car driven back |
| **UPGRADE** (`gameplay/vehicle/upgrades.ts`) | seven parts in levels (below). A level bought stays yours: going back down and up again is free. Fitted at once — the car's sheet rebuilt (`Car.retune`), it drives differently as you leave |
| **PAINT** | the factory colour, the catalogue's 17, the events' four (locked till earned). Looked at: **on the car in the bay before it's bought**. A respray `PAINT_PRICE` 150 ◆ (the events' paints free). Each car its own |
| **REPAIR** | engine %, body, windows, lamps, wheels, doors; mended for `Damage.cost` (or all you have). Repair kits bought here too. Opened on REPAIR when the car comes in damaged. (Driving into the bay no longer mends it — the circle does; the tow still mends at a shop) |
| **DRIVING / RANGER** | the gearbox / aids / off-road assist; the events' titles and gear for your car (as the old garage had) |
| **From the menus** | the same screen from the title and PAUSE › GARAGE — over the car's picture in the paint looked at, on a dark backdrop (no 3D): upgrades and paint bought anywhere (the user's co-op rule), REPAIR shows the damage and sets the **GPS to the nearest garage**, kits bought there |

### The parts (◆)

| part | 1 | 2 | 3 |
|---|---|---|---|
| Engine | Stage 1 ECU tune 350 — +8 % power, +6 % torque | Stage 2 intake & exhaust 800 — +16 / +12 % | Stage 3 engine build 1600 — +28 / +20 % |
| Gearbox | street clutch & short shifter 300 — shifts 25 % quicker, +2 % efficiency | race gearbox 900 — 45 % quicker, +4 %, final drive ×1.06 | |
| Suspension | sport dampers 300 — ζ ×1.25 | long-travel kit 750 — +6 cm travel, springs ×0.9 | trophy-truck 1500 — +10 cm, dampers ×1.3 |
| Tyres | all-terrain 300 | mud-terrain 650 | competition mud 1200 (`comp` in `tyre.ts`: offroad 1.42, μ 0.95) |
| Brakes | discs 250 | discs + ABS 550 | performance 1000 — max decel 1.05 g |
| Utility | rear locker 400 | front & rear 900 | + crawler gears (low ×1.4) 1400 — lockers engage in low range (4) (`Drivetrain.toggleLow`) |
| Armour | bull bar & skid plates 400 — crashes ×0.75, +40 kg | reinforced 900 — ×0.55, +80 kg | roll cage 1700 — ×0.4, +150 kg (`CarDamage.toughness`) |

An upgrade is DATA on the car's own spec sheet (`upgradedSpec`: a deep copy with the levels applied): the same simulation,
a different sheet — nothing per car. Saved per car in the journal (`journal.upgrades[carId][part] = [fitted, bought]`,
cleaned on load by `cleanUpgrades`). Remote players see our car's poses; the upgrades are ours alone to simulate.

## The room and the turntable (2026-12-04)

The user, with a picture of a lit workshop: *"an enclosed 3D garage room … concrete floor, grey walls, overhead pendant
lights, tyre racks, a tool wall with a workbench and a red tool chest, a roll-up door open onto pine trees, and a turntable
for the car … rotate the displayed vehicle horizontally by dragging … subtle inertia … the entire vehicle visible … load
only the selected vehicle's GLB … no duplicate downloads, no outdated models on rapid switching … a separate scene …
mobile, portrait and landscape … no memory growth over repeated switching and entering."*

- **The room** (`GarageRoom.ts`): built in code once, the first time a garage is entered, and kept (3 draws, ~1 MB of
  buffers): the room, the turntable, the outdoors through the doors. Its light is BAKED into the vertices — ten warm
  pendants with a shade's falloff, the daylight from the open doors, the corners' and the furniture's occlusion —
  and a small shader gives each surface its grain (the floor's joints and stains, the blocks' mortar, the tin's ribs, the
  pegboard's holes); the lamps' insides and bulbs glow; the turntable carries the car's shadow (a soft box the car's size,
  `uCar`). Outside: THE GAME ITSELF AT NOON (2026-12-04 — the user: *"the tree you're showing is not good: use an image
  of our game's trees, taken at noon"*) — `assets/textures/garage/outside.webp` (2048 × 1024, 0.22 MB, taken by the free
  camera by Northfork Repairs at hour 12: its pines, aspens, the river, the peak), on two quads 20–21 m out, laid on at the
  size the camera saw it (43.7 m wide at 21 m, its horizon at the camera's 2.4 m — NOTHING STRETCHED; mirrored past its
  sides, its own sky over its top), drawn as taken (no light, no tone map again). Fetched the first time the room is made
  — the doorway shows nothing till it's in. No world drawn. No reflections,
  no post effects, no real-time shadows. Its pieces held 3 mm apart (`coplanar.ts`; NOTHING IN ONE PLANE).
- **The car on the turntable**: `Vehicle.show` — the car's drawn pose turned about its middle and raised onto the table;
  its physics body stays where it was put. The physics runs only while the car settles onto its wheels (1.2 s after
  driving in, 0.7 s after a car is brought in) — then stops till you leave. The car's ground shadow is left out (it lies on
  the land); the table has its own.
- **The framing** (`GarageCam.fit`): the screen measures the part its panels leave free (`Garage.measure` — between
  the left and right columns on a wide screen, between the top and bottom bands on a tall one) and the camera sets the
  car's every corner inside it, at the worst of 16 turns (the camera doesn't breathe as the car turns), the turntable's
  rim too unless zoomed. The lens widens on a tall screen (40° up a 16:9 one, up to 74° on a phone held upright). Kept
  inside the room.
- **Loading and memory** (`loadModels.ts`): a model is fetched once (one promise a car — a car asked for twice is
  downloaded once; a failed load is forgotten, tried again when asked) and HELD while a car shows it (ours, another
  player's — `holdVehicle`). Let go, it's kept for quick switching — four on a PC's detail, two on a phone's — older ones
  DISPOSED (their geometries and textures off the GPU — `releaseVehicles`); on the way out of the garage all the cars
  looked at and not driven go. A car's BUILD frees what the last one made (`Vehicle.made`: the merged shell, the door
  copies, its dozen shaders, the meshes' instances) — before, each car switched left ~17 MB behind. (A wheel or door torn
  off the car before it's switched goes with it.)
- **PlayCanvas's count of the GPU's memory**: a lean buffer (its CPU copy let go after upload — WebGPU) was never taken
  off it when destroyed, so the count only grew; `gfx/scene.ts countWhole` takes off what was sent. `__oth.vram`.
- **Motorbikes OFF** (`features.ts MOTO_ON` — the user: *"temporarily disable motorbikes … reversible"*): not in the
  garage, the menus or the help, not loaded, no B to ride one, an old save's bike ride starts in the car; co-op's riders'
  bikes not made. Nothing deleted: `MOTO_ON = true` (or `?moto=1`) brings it all back.

## The menus' garage — the same room (2026-12-04)

The user, of the title's garage: *"still the same — not a room, no rotation, no glb, nothing"*; *"make the menu garage
the same as the in-game garage."* The title's GARAGE and PAUSE › GARAGE now open over the same ROOM and TURNTABLE
(`main.ts openMenuStage`, offered to the menus as `window.__othGarageStage` once the game's frame runs — behind the title
too, where the game loads; `ui/Menu.ts` takes it, and if the garage was opened before the game was up, swaps the picture
for the room the moment it is — `overhill:stage`). A scene of its own: the room at the origin, the car shown a
`RemoteCar` (its model only — no physics; where we are, what we drive, the journey untouched), `GarageCam` round it, the
studio light. While it's up the game's frame draws that scene and nothing else (the world's updates, its physics, its
sound stopped; the HUD hidden — `body.oth-garage`). Its cars held and let go as the shop's (`releaseVehicles(0)` on the
way out). Memory over five visits of four cars each: flat after the first (+11.9 MB once: the room and the doorway's
picture, kept); 144 fps on the PC (the screen's cap).

## Inside: none of the world's sound (2026-12-04)

The user: *"when you are inside the garage make sure no outside sound is heard."* `Audio.indoors` — the world's bus
(engine, tyres, wind, rain, birds, water, impacts) fades to 0 in a quarter of a second, in a shop's garage and in the
menus'; the garage's own chime and ticks, the music and the announcer go round it (the Sound setting's mute is the
output's now — `out`). `garagetest.mjs` checks it in and out.

## Co-op: anyone in any garage (2026-12-04)

Was (2026-12-03): one player a garage, the others kept out. The user: *"change that — all can use it. But when they come
out make sure each user's car is placed correctly — no collision and overlapping of cars."* Now:

- **No lock.** The server still keeps who is in a garage — but by player (`world.rs garages: sid → shop`), never refusing;
  the wire's shape is the same, its meaning: event `garage {shop, sid}` — player sid now in `shop` (0: in none). A newcomer
  is told who's in which; a player leaving the room is out. `Session.garageIn / garageOut / garageOf`.
- **Each player's garage is their own room**: two in one garage each see the bay, the turntable, their own car. Their cars
  stand in the same bay — so another player's car in a garage's bay (or whose player the server says is inside) is **not
  drawn and not solid** on anyone else's screen (`Remotes.inBay` — `Shops.inBay`).
- **Out, clear of every other car** (`main.ts clearSpot`): the apron's spot past the circle if it's free, else the next
  along the apron and further down the track (5 m apart across, 7 out; never up a bank — 1.4 m of height at most) —
  free of the other players' cars and walkers (driven or parked), the companion's car, the plane, the bike, **box to box
  with 1 m between** (`footGap`: each car's own box turned its own way — a circle round a car wasted the apron and still
  let two side by side touch). Two players leaving the same garage at the same moment (neither on the apron yet for the
  other to keep clear of) start at their own spot along the list, by their place among those in it.
- The door and circle: ours shown as ours (the door down behind us, on our screen only); nobody's garage is red.

## The cost — "unload the cost-consuming things"

In a garage the scene's children but the car, its shadow and the winch are put in a group kept **out of the scene**
(`garageFocus`): not drawn, culled, sorted, walked or matrix-updated (the renderer lets their draws go from its layer once on
the way in, takes them back on the way out — under the fade). The world's updates stop (`World.focus`: grass, trees,
bushes, rocks, props, water, falls, birds, the glow, wardens, clutter, mist — not drawn, not updated), the sky's clock, the
rain and the terrain's shadow too. What still runs: co-op, and the outland's tree placing (`World.outlandJob` — better
done here than while driving). The physics stops once the car has settled on the turntable (2026-12-04).

`scripts/harness/garagecost.mjs` (1080p uncapped, on the apron vs inside, interleaved ×2; the outland's trees placed first —
2026-12-04, with the new room; the machine had another Chrome busy, so the apron ran slower than in 2026-12-03's run):

| | on the apron | in the garage | (2026-12-03, the old room) |
|---|---|---|---|
| high tier, this PC | 3.46 ms (289 fps) | **0.74 ms (1355 fps)** | 1.11 ms (904 fps) |
| low tier, CPU ×4 (a ₹15k phone's) | 23.7 ms (42 fps) | **8.10 ms (124 fps)** | 16.5 ms (61 fps) |

The room itself is free — drawn vs hidden in the garage, interleaved: 0.69 vs 0.90 ms (hidden, the sky drew behind it);
25 374 triangles, 31 567 vertices, 3 draws, 599 coplanar pairs held apart. Most of the phone's gain is the physics stopped.

**Memory** (`scripts/harness/garagemem.mjs` — in with W, five cars along the carousel, a run of six quick flicks, out
with Esc, ×4–6; a full collection before each reading): out of the garage the GPU's memory is where it was (desktop:
469 MB before the first visit, 472.7–473.0 after every round; a phone's screen at CPU ×4: +0.0 MB), the JS heap flat
(396.6 → 398.1 MB over six rounds; the phone −3.2 MB). Inside, at most four let-go models are kept (+80 MB of textures)
— gone on the way out. Before: each car switched left ~17 MB of buffers behind, and the models were never let go.

(`PROF=1` prints where the garage's frame goes.)

## Checks

- `npm run test:upgrades` (in `npm test`): every level of every part on all 21 cars resolves; the stock sheet untouched;
  each level does what its card says; prices climb; bought levels refit free; a save's junk cleaned.
- `scripts/harness/garagetest.mjs`: 0–60 timed on an airstrip (stock 3.68 s), crashed, W into Summit Repairs' circle →
  REPAIR, mended and paid; Stage 3 (−1600 ◆, 310 → 397 kW), mud tyres, armour; paint looked at on the car, bought (150);
  inspect from each view (shots); another car brought in and back; Esc → out on the apron, the world whole; 0–60 again
  3.40 s.
- `scripts/harness/coopgarage.mjs` (the server and the dev server; 2026-12-04): two players — Asha in, Ravi sees the door
  open, her car in the bay neither drawn nor solid; Ravi in the same garage; both out at once — each sees the other's car,
  2.8 m between them box to box, neither pushed; her car parked on the apron's first spot, Ravi in and out — 2.7 m clear of
  it; his pause-menu garage; his tab closed inside — out.
- `scripts/harness/garageui.mjs`: the title's garage on a desktop, a phone, a phone sideways — every tab, nothing off the
  screen, Esc back.
- `scripts/harness/explore.mjs` §3 now drives into the circle.
- `scripts/harness/garagemem.mjs` (2026-12-04): the memory over entries, switches and quick flicks (above); checks the car
  shown after the flicks is the last one asked for. `MOB=1 CPU=4` a phone; `CONTROL=1` the same waits on the apron.

## What's left

- The room was matched to the user's picture by eye in headless shots (desktop, a phone upright and sideways, INSPECT);
  the user's own eye on it is still to come — its light, the outdoors through the doors, the props.

- On a real phone (docs/PLAN_phone_test.md): the garage's frame, the drag and pinch, the bring-in of another car (a model
  loaded: ~0.3–0.6 s, "Bringing it in…").
- Looks per upgrade (wider tyres, a cage, a bull bar on the model) — the upgrades are only in how it drives for now.
- Looking at another car in the bay and switching back gives a fresh car — as switching cars from the pause menu always
  has (a car's damage isn't kept per car).
- The idea of each car's own upgrades on the server (saves are local for now — `save.ts`).
