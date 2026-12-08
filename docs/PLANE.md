# THE PLANE — a four-seat bush plane, everything in one place (spec, 2026-12-02 — the MODEL built, and FLOWN in the game: see «In the game»; round 4 — finished: fuel, lights, weather, the landing guide, repairs, co-op's parked planes and the pilot dropping mid-air)

> **Built (2026-12-02): §12 step 1, the model** — `frontend/scripts/oth/plane.py` (Blender 5.2, procedural) →
> `src/assets/models/vehicles/kestrel.glb` (PC, ~8.4 k triangles drawn at rest, 1.1 MB with its paint image) and
> `kestrel.m.glb` (phones, ~5.1 k, 650 kB). **WORN as the cars are** (plane.py `weather`, the user: "make it realistic
> like our cars — wear-off, rusts and all"): the skin cut on a grid, Cycles AO baked into the vertex colours, and one
> baked PAINT image over the outside (2048² PC / 1024² phones, JPEG in the glb): a sun-faded top, chips to bare
> aluminium / green primer on the edges, worn leading edges, rust weeping from the fasteners low down, a patchy film,
> exhaust soot back along the right side, oil from the cowl's seams, mud from the tyres under the belly and the tail,
> the gear legs and exhaust rusted, the tyres dusty — the black parts never chipped. Drawn by the places' material with
> its map (`Bridges.ts woodMaterial(…, map)` — `OTH_MAP`). (The same day: the LEFT side's bands were one too high —
> its stripe on the window line, its doors cut one band up; now the right's mirror.) 82 meshes as §10.2 names them: the body (its windows and doors cut out, the cabin lined), the four
> wing panels and two torn stubs, the struts, flaps, ailerons, the trimmable stabiliser, elevators, fin, rudder, the
> spinner, the prop (and its bent twin and blur disc), the spring legs (and bent twins), tundra wheels, the steerable
> tailwheel, three doors with their glass, the windscreen (and a cracked twin), the lamps' lenses, the cabin (panel,
> 11 dials and their needles, two yokes, four pedals, the knobs, the flap bar, the trim wheel, the fuel selector, the
> seats), the occupants' empties (seat / eye / door_in × 4), the CG, six collider hulls. Every moving part's origin at its
> hinge, its axis and limits in glTF `extras` — the signs PROVEN by a render turning each part by its exported axis
> (`PREVIEW=<dir>`: controls.png). It stands tail-down at **9.5°** on its three wheels (`rest_pitch_deg`). Loaded by the
> game's own GLTFLoader: every mesh, every hinge, the extras intact.

## In the game (2026-12-02, the user: "integrate the plane — players get in, fly with real plane physics, TPP and FPP, crashing and landing")

§12 steps 2–5 BUILT (and 7's first part); what's not, at the end.

- **The flight model** — `frontend/src/gameplay/aircraft/FlightSim.ts` (pure: no drawing, no Rapier; ~10 µs a 1/60 s step
  in Node). One rigid body; per surface as §4.2 (4 wing panels, 1.7° dihedral, root +5° / tip +3.5° — set so it flies
  off in its 9.5° three-point attitude near the book's speed; the tail with downwash, the fin; the slipstream over both;
  ground effect), the engine and prop of §4.3 (230 hp × density, η 0.82 cruise / 0.79 flat out, static thrust 3.8 kN,
  torque and slipstream yaw), the tail-dragger's gear of §4.4 (springs, dampers, tyre friction, toe brakes, the
  steerable tailwheel). **`npm run test:flight`** (tests/flight.test.ts) — all pass: top speed 147 kt, 75 % 133 kt, stall
  51 / 47 kt (clean / 40°), climb 1 170 ft/min, take-off roll 201–204 m (flaps 20°), landing roll 115 m from touchdown,
  hands-off 60 s, a full-aileron roll 90° in 2.5 s, a bank held level, stall protection; the brakes slammed with the
  aids OFF nose it over; landings at 2 / 4 / 6.5 m/s sink: legs whole / bent / gone; flat in at 25 m/s: wrecked; a
  wingtip into a tree: its outer panel torn off.
- **The AIDS** (`?flightaids=standard|off`; FULL the default — no setting in the menu yet): FULL — the stick asks for a
  pitch / roll rate, let go it holds the flight path (near level: level) and the bank; the rudder centres the ball; stall
  protection; the g held under the limit; no wheelie, no nose-over (the brakes eased by the attitude), a parking hold;
  A / D steer on the ground. STANDARD / OFF — the surfaces as the keys put them (OFF: torque, P-factor, nose-overs).
- **What breaks** (§7, in the sim): hard landings (the legs bent > 3 m/s, gone > 5.2), a side load in a skid, a prop
  strike (the engine stops), a wingtip or a tree (the outer panel torn — the bent / torn pieces swapped in), over-g (the
  wings fold), past Vne + 10 % (the elevator flutters off), water (the engine drowned), and THE BLOW — the change of
  velocity the ground and solid things made over ~0.1 s: past 13 m/s it's wrecked (sparks, glass, the blast, the pilot
  thrown clear on foot). The trees are read from their own data wherever it flies (trunks low, the crown's core higher);
  rocks and buildings by the physics' rays (streamed round it while it's low).
- **In the game** — `frontend/src/oth/Plane.ts` (the model's parts driven: yokes, pedals, throttle knob, flap bar, trim
  wheel, every surface, the prop and its blur, wheels, tailwheel steering, doors, the needles; a kinematic body of the
  six hulls others meet; the HUD) + `main.ts` (`flying`): parked on Stillwater Field; **F by its left
  door: "Fly the Kestrel"**; F out when stopped on the ground; R a new plane on the nearest strip; V first person (his
  own eyes, kept in the cabin — the panel, the yoke in his hands) ⇄ the chase camera (further back, following the pitch
  a little). The keys (held off from the game's own while flying — round 3, the user: "no controls are working": W
  was the nose and the power was on Shift, so on the ground nothing moved): **W / S the power, as the car's gas and
  brake** (S at idle on the ground: the brakes), A / D roll (steer on the ground), ↑ / ↓ the nose (numpad 8 / 5), Z / C
  rudder, G / B flaps, Space brakes, I engine — listed in the car's own help line at the bottom while you fly. Sound: a flat-six voice of the
  engine synth (`engineSynth.ts o470`), the prop's drone, the wind with the airspeed, the stall horn (`Audio.plane`).
- **Round 2 (the user: "inside must be like the cars' first person — we're inside the plane"; "no dedicated view button";
  "the buttons overlap, their design isn't the game's")**: FIRST PERSON as the car's (V / the menu's First person; the
  same lens and down-tilt, his own eyes kept in the cabin); THE CABIN rebuilt for it (plane.py `cabin`): the seats and
  eyes 10 cm lower (13 cm under the headliner), a grey panel whose dials carry white ticks, the yoke at chest height
  (his hands on its horns), the windscreen's centre post, A-pillars and header, each door's window frame, armrest and
  handle — lit as an inside (`Bridges.ts woodMaterial(…, cabin)`: an even daylight fill, `OTH_CABIN`). AND A COLOUR BUG
  FIXED: the vertex colours went into Blender's byte layer linear and came out linearised twice — every colour darker
  than meant, the cabin near black (`paint` now writes them sRGB-encoded). TOUCH: the game's own pad (`.oth-touch`) —
  its stick the yoke, GAS / BRAKE as POWER / SLOW (the wheels' brakes on the ground), two FLAP pads in its style, the
  round door button GET OUT; my own buttons gone; the flight HUD a slim strip under the compass on a phone.
- **Round 3 (the user: "inside looks like a broken box with nothing connected")**: the window line LEVEL all along the
  cabin (`section` — at the doors' front, where the roof is lower, it fell to 1.39 m: from the seat the grass showed
  beside the panel) and its sill raised to 1.64 m; the windscreen only its top bands (its side bits were one-sided — an
  off-by-one as the stripe's — and left the glare-shield ending at open glass); the A-pillars along its real edge into
  the glare-shield; kick panels under the panel; the doors' inside (trim, frame, armrest, handle) a cabin part of its own
  that swings with the door (`trim_door_*`); the stripe unbroken at the doors' front.
- **Co-op**: the pose's kind **7** (`net/pose.ts Kind.Plane`, the server's `KIND_PLANE`, its speed check 130 m/s for
  it); the others draw a copy of the Kestrel there (`Remotes.ts remotePlane`). `scripts/harness/coopplane.mjs` (two
  players: B sees A's plane where A's is — 4.9 m at 45 m/s; A out again: on foot).
- **The harness** — `scripts/harness/planetest.mjs`: out of the car, in, the take-off from Stillwater (lifted off at
  ~53 kt), the climb, a turn, first and third person, an approach and a landing (a test pilot on the plane's own
  controls — `Plane.pilot`) to a stop on the centre line, out, a crash (wrecked, the blast, thrown clear), R.
- **PASSENGERS — FOUR IN THE PLANE** (2026-12-02, the user: "make passengers work, up to 4 players in the plane"):
  the cars' passengers' way (Seats.ts, the `seat` event, the Seat pose — nothing new on the wire): the pilot is the
  plane's own player (seat 0); F by a friend's plane on the ground — "Ride with …" — walks to its door and climbs into
  the first free seat: 1 the co-pilot's (the right door), 2 the back left (the cargo door), 3 the back right (the right
  door); a fifth: "full". Plane.ts offers the seats (`seats`, `seatHost` — ours while we fly; `copy` — the others',
  their doors opening as one climbs in); Remotes.ts gives a flying player's PLANE (kind 7) as the seat host, not the car
  they left parked, its speed from its poses. Riding: the chase camera framed for a plane and following its pitch, first
  person from the seat, the engine heard; F in the air is kept till it has landed and stopped; the pilot getting out
  puts them out (never moved into the pilot's car). Each passenger 80 kg on the plane (1 000 kg with the pilot and fuel,
  1 240 with four — the book's 1 270). In co-op each player's plane parks in a bay of its own on Stillwater Field
  (`Plane.park` — they stood inside each other). THE SERVER: a seat in a plane measured from the plane (it measured
  from the parked car: "too far away") — `cargo test four_in_the_plane`; `scripts/harness/coopplane4.mjs` (four
  browsers: seated 1 / 2 / 3, a taken seat refused, drawn in it on the pilot's screen, the climb, F held in the air, out
  once down, the pilot out — the rest out).
- **ROUND 4 — THE PLANE FINISHED** (2026-12-02, the user: "do all things related to the plane and Blender … don't stop
  until all is perfect"; `NEXT_all.md` §2, each item ✓):
  - **SETTINGS › PLAY › Flight aids** (Full / Standard / Off; `?flightaids=` still overrides).
  - **On the wire**: pose slot 3 — our plane PARKED where it stands, once it has left its bay (`Plane.awayFromBay`: flown
    or taxied 20 m; untouched, every player's waits in the same bays); one standing where ours does isn't drawn nor
    solid (`Remotes.ts remotePlane.ours`). `pdmg` — its parts' bits (legs, wings, elevator, prop, the wreck): the
    copies swap the broken pieces in. Golden + wire tests.
  - **§9.3 decided — the pilot dropping mid-air**: the lowest seat aboard takes the controls (the co-pilot first): their
    own Kestrel put where the pilot's was, flying as it flew, damaged as it was; the others sat on in it
    (`main.ts takeOverPlane`, `coopplanedrop.mjs`: 252 ms after the pilot's game closed, 2 m off).
  - **The climb-in clips**, made in Blender (`fight.py SET=plane` → `src/assets/models/human/plane.glb`, 87 kB / 64 kB
    built; `plane_enter` 3.8 s, `plane_exit` 3.2 s, mirrored for the right side): a foot on the step, a hand on the strut
    and the door frame, up, turned, sat; out the same way. The pilot's too: walked to the door, the door camera, the
    door swung by `Seats.ts DOOR_TIMES.plane`; out, turned to face along the plane (`planedoor.mjs`).
  - **Fuel** (§4.3): by power at 8× real (`FUEL_TIME` — ~35 min at cruise from full), two 28 gal tanks and their
    needles, the HUD's gallons and time left; dry: the engine quits, "OUT OF FUEL — GLIDE"; refuelled free in a strip's
    yard (stopped within 45 m of it — `Airstrips.yardAt`, `YARD_R`).
  - **Lights**: nav red / green, the tail's white, the beacon's double flash — their lenses glow, and a halo each (one
    additive draw, seen from a kilometre); the landing light's beam on the ground (Atmosphere's painted beam, its reach
    × 3.5 — `uHeadL.w`), auto at night below 400 m, L: auto / on / off; the panel's dials glow at night.
  - **Weather** (§8): the cars' rain drops on the windscreen and windows (ULTRA on a strong GPU — Drops.ts; none drawn
    sliding on a plane parked), gusts (±15 %, ±45 % in rain) and low bumps, ridge lift up a windward slope and churn in
    its lee (the wind's y); CARB ICE in damp air (rain, the mist) at part power — automatic heat except with aids OFF (H),
    "ENGINE ROUGH — CARB HEAT (H)", iced past 0.6 it won't start.
  - **The landing guide** (FULL): the HUD's box — the nearest strip ahead (within 6 km, flown along it), its distance,
    the glide-slope and centre-line diamonds, ON PATH; **each strip's slope its own** (`Airstrips.glideSlope` — 3.5°, or
    steeper so the path clears the land under its 2 km final by 20 m: Stillwater 6.7°, Ptarmigan 6.5°, Blackwater 6.6°,
    Skyfall Rim 5.0 / 5.9°; a way past 9° isn't offered — the one-way strips' blocked ends 14–24°), "STEEP" on the box.
    At 3.5° everywhere it led you into the hill 1 km out from Stillwater. **"Pull up"** spoken (the ground within 6 s at
    the sink rate — not on a strip's path). `planeland.mjs`: all five ways flown in to a stop (on the path within
    1.5 m, ≥ 20 m over the land, no PULL UP, whole, on the centre line).
  - **The map** (TAB): the track flown (amber, every 2 s) and the way to a strip down its centre line (violet, dashed).
  - **Repairs**: in a strip's yard, the wheel's (Q) REPAIR — per part: a bent leg 60, a lost leg 160, a wing 220, the elevator
    140, the prop 260, the airframe 900 ◆ (never more than you have; a bent tailwheel 60); R: towed to the nearest strip and mended, for that
    + 80 ◆, a quarter tank at least.
  - **Gamepad**: the left stick the yoke, LB / RB the rudder, RT the power (LT, or B, at idle the brakes), the d-pad the
    flaps, Y the engine.
  - **Water**: ditched, it floats ~20 s, then sinks; F swims him to the nearest dry ground (≤ 400 m).
  - **Blender**: the yoke a ram's horn (`plane.py` — a hub with the badge, each horn a quarter arc, rubber grips) where
    his hands are.
  - **Costs** (`abplane.mjs`, uncapped 1080p, ULTRA, A B B A, this laptop): the rain's drops on its glass in first
    person −0.04 ms (noise — none to measure); the plane's own CPU a frame in flight (its update and fixed steps: the
    weather, the yard, the guide, lights, HUD) 0.16 ms. The clips' file adds 64 kB to the start (fetched with the
    climb). Not yet measured on a phone (`NEXT_all.md` §1).
- **Not yet**: the plane in the GARAGE (bought, a home strip — §6), floats, a phone (§11).


The user: *"in San Andreas they had a Dodo plane, a 4-seater … make that in our game"*; then *"search online, check all parts
of a Dodo 4-seater — all physics, how it flies, lands, how the wings work, how it crashes — and make an md file: all
physics and parts, the first-person view inside, how it flies in the rain and all … all in one, so that we can make the
plane in Blender; make sure co-op players, up to 4 people, can ride together."*

Where it lands and takes off: the four bush strips (`docs/AIRSTRIPS.md`, built). This file is the plane's spec — the
build follows it, as the weapons and events did (`memory: spec-md-first`): **new gameplay off by default behind a
setting** (SETTINGS › PLAY › PLANE), its numbers in one JSON the game and the server read, network numbers in server
ticks (20 Hz — `proto/*.json` `tickHz`).

**What it is.** GTA San Andreas's Dodo is a TWO-seat trainer drawn after the Cessna 150. The user asked for FOUR seats, a
bush plane: the real machine that fits Beyond the Ridge's back country and its 1960s–80s cars is the **Cessna 180 / 185
Skywagon class** — a high-wing, strut-braced, tail-dragger on big soft tyres, the classic bush plane. As with the
garage (`docs/VEHICLES.md`), we build **our own** plane from the real machine's public numbers — never its maker's name,
badges or exact design, and not GTA's Dodo (its name, look or model). Working name: **the KESTREL** (rename freely).

What we take from the Dodo: its FEEL — easy to get up, forgiving, fun to fly, and San Andreas's planes ran "simulated
flight physics closely resembling actual planes" (Obbe Vermeij, ex-Rockstar). So: a real flight model underneath, with
AIDS on top that a player can turn down (as the cars' `aids: full | standard | off`).

Marks, as `VEHICLES.md`: **✓** found online (sources at the end) · **~** sources disagree (the value taken is the
best-supported) · **e** not found online — a standard value for the class, to confirm before tuning.

---

## 1. The real machine — its numbers

| | value | |
|---|---|---|
| seats | 4 here (the 180: 4; the 185: up to 6 — most fly with the rear bench out) | ✓ |
| engine | flat-6, 230 hp at 2,600 rpm (Continental O-470-U class) — 225 hp on early ones | ✓ |
| propeller | 2-blade, constant-speed, **82 in (2.08 m)** | ✓ |
| wing span | **10.92 m** (35 ft 10 in; 36 ft on some sheets) | ~ |
| wing area | **16.2 m²** (174 ft²) | ✓ |
| aspect ratio | 7.4 (span² / area) | from the above |
| length | **7.85 m** (25 ft 8–9 in) | ~ |
| height | **2.36 m** (7 ft 9 in, on its tail) | ✓ |
| empty weight | **750 kg** (1,650 lb; 1,520–1,700 by year) | ~ |
| max weight | **1,270 kg** (2,800 lb) | ✓ |
| fuel | 56 US gal usable (212 l, ~150 kg), 75 with long-range tanks — two wing tanks | ~ |
| max speed | **148 kt (274 km/h)** | ✓ |
| cruise | **137–142 kt** at 75 % power | ✓ |
| never-exceed (Vne) | **165 kt** e (the 185's 1962 sheet: 179 KCAS) | e |
| flap limit (Vfe) | **90 kt** full flap; 120 kt at 10°, 110 kt at 20° (a 185 card) | ~ |
| stall, clean | **52–53 kt (27 m/s)** | ✓ |
| stall, landing (flaps 40°) | **48 kt (24.7 m/s)** | ✓ |
| climb | **1,100 ft/min (5.6 m/s)** at sea level | ✓ |
| ceiling | 17,700 ft (5,400 m) | ✓ |
| take-off ground roll | **620–625 ft (190 m)** at max weight, paved, no wind; 1,205 ft (367 m) over a 50 ft obstacle | ✓ |
| landing ground roll | **585 ft (178 m)** (the 185's book figure) | ~ |
| approach | 65–80 kt; 60–70 kt with 40° flaps | ✓ |
| load limits | **+3.8 g / −1.52 g** (normal category); ultimate = 1.5 × limit (+5.7 g / −2.3 g) | ✓ |
| fuel burn | ~13 US gal/h at 75 % | e |
| demonstrated crosswind | 15 kt | e |
| main gear | spring-steel legs, track ~2.3 m | e |
| tyres | **29 × 11-10 tundra tyres** (≈ 0.74 m across), a 10 in tailwheel (0.25 m) | ✓ |

Checks on the numbers (they agree): stall at max weight `CLmax = 2W / (ρ S V²)` → clean 1.69, flaps 40° 2.06 — normal
for a single-slotted flapped Cessna wing. Wing loading 78 kg/m².

---

## 2. Every part — outside

Each part: **moves** (animated in code about a hinge — the hinge an empty in Blender, §10), **breaks** (a damage piece
modelled separately, §7), **look** (what makes it read right). Sizes from the real machine (✓/~) or its class (e).

### The body
| part | moves | breaks | look |
|---|---|---|---|
| fuselage (cabin + tail cone) | — | dents (as the cars' shell — `DAMAGE.md`), the cabin's skin creases | aluminium panels, rivet lines, the paint over it; the tail cone tapers to the fin |
| engine cowling (top + bottom halves) | — | dents, comes off in a nose-over | louvres, the air inlets either side of the spinner, cowl flaps under it (open on the ground) |
| cowl flaps | open / close with engine temp e (or always open taxiing) | — | two small flaps under the cowl's back edge |
| exhaust stack | — | — | a stub out the bottom right; heat shimmer, a puff on start |
| windscreen | — | **cracks** (a crack texture), shatters in a crash | one piece, a centre strip; rain runs up it in flight (§8) |
| side + rear windows | — | crack | 4 side windows, a small rear window each side |
| doors: front left (pilot), front right | **open / shut** (hinged at the front, up to ~90°), held open by the wind on the ground, **blown shut** over ~40 kt | torn off in a crash (as a car's door — `DAMAGE.md`) | a window each, a handle, a step under each |
| cargo / baggage door (left, behind the pilot's) | open / shut | — | the 185's; here the way to the back seat on the left (§9) |
| steps | — | — | a step on each main-gear leg |
| antennas | — | snap | a whip on the cabin roof, a VHF blade under the belly |
| lights | **on/off** (nav: red left tip, green right, white tail; a red rotating beacon on the fin; a landing light in the left wing's leading edge) | break | glow at night (as the cars' lamps — the lens itself, `memory: car-lamps-exact-lens`) |

### The wings (strut-braced high wing)
| part | moves | breaks | look |
|---|---|---|---|
| wing, left and right — inner panel (root → strut) and **outer panel** (strut → tip) | — | the **outer panel tears off** (a tree, a hard tip strike, over-g); the wing **folds** if its strut goes | a straight wing, slight dihedral (~1.7° e), fuel caps on top near the root |
| wing struts, one a side (from the wing's mid-span to the fuselage's belly) | — | **bends then fails** past ultimate load (§7) | a streamlined tube, the fuel vent at its top (the 180's) |
| **ailerons** (outer trailing edge) | up **20°**, down **15°** e (differential: more up than down — less adverse yaw) | flutter past Vne, then tear | a hinge line, a counterweight horn |
| **flaps** (inner trailing edge, single-slotted) | **0 / 10 / 20 / 30 / 40°**, sliding back and down | jam / tear past Vfe | big "barn-door" flaps — they slide aft as they drop (the slot opens) |
| wingtips | — | crushed in a ground loop | rounded, the nav light in each |
| pitot tube | — | snaps | under the left wing |
| stall warning vane | flicks up near the stall (it sounds the horn — §6) | — | a little tab in the left leading edge |
| fuel tanks | (empty as burnt) | **leak** if its wing is holed (§7) | inside the inner panels; caps on top |

### The tail
| part | moves | breaks | look |
|---|---|---|---|
| **horizontal stabiliser** | **trimmable** — the whole stabiliser's incidence turns with the trim wheel (the 180/185's, not a trim tab) | bends in a tail strike | fixed to the cone, braced |
| **elevators**, left + right | up **25°**, down **20°** e | flutter, tear | one hinge line, horns |
| fin | — | — | swept, the beacon on top |
| **rudder** | **±24°** e | — | the tail light at its trailing edge |
| tailwheel | **steers with the rudder ±30° e, castors free past that** (for tight turns on the brakes) | its spring snaps in a hard tail-first landing | a 10 in tyre on a leaf spring |

### The engine and propeller
| part | moves | breaks | look |
|---|---|---|---|
| propeller (2 blades, 2.08 m) | spins at engine rpm (a blurred disc past ~600 rpm — a textured disc, as cars' wheels blur) | **prop strike**: blades bend back (a bent-prop model) — the engine runs rough or stops | painted tips (white/red bands e) |
| spinner | spins | dents | the paint's colour |
| engine | (not seen: inside the cowl) | stops (a prop strike, no fuel, carb ice, a crash) | — |

### The landing gear
| part | moves | breaks | look |
|---|---|---|---|
| main gear legs (spring steel), left + right | **flex** — the leg itself is the spring: the wheel rises and splays as it takes the weight | **bend** past a hard landing, **break off** past a crash (§7) | flat steel legs from the belly out and down |
| main wheels — **29 in tundra tyres** | spin; squash a little under load | burst (as cars' tyres) | huge soft tyres, low pressure, a disc brake each |
| tailwheel | (above) | (above) | |

---

## 3. Inside — the cabin and the first-person view

Four seats: **pilot** (front left — the plane's owner), **front passenger** (front right — the co-pilot: dual controls,
§9), **two in the back** (a bench, split). In first person (V, as in the cars) the view is from the eyes of whoever sits
there; mouse-look round the cabin; the yoke, panel and windows the real view; the head never in the way (the cars'
FPP — `Cockpit.ts`).

### The panel (left to right, the pilot's side)
| instrument | reads | needle / moves |
|---|---|---|
| **airspeed** (kt) | indicated airspeed; arcs: white 45–90 (flaps), green 55–140, yellow 140–165, red line 165 | needle |
| **attitude** | pitch and bank — the sky/ground ball | the ball turns and tilts |
| **altimeter** | feet above sea level (the map's heights) | 2 hands (100s, 1000s) |
| **turn coordinator** | rate of turn + the slip ball | the little plane banks; the ball slides |
| **heading** | compass heading (as the HUD's) | the card turns |
| **vertical speed** | ft/min, ±2,000 | needle |
| tachometer | rpm (500–3,000; green 2,200–2,600, red line 2,600) | needle |
| manifold pressure | in Hg (10–30) | needle |
| fuel L / R | quarters of each tank | needles |
| oil temp / oil pressure, cylinder head temp | (bar gauges) | needles (slow) |
| ammeter, suction | | needles |
| **magnetic compass** | on top of the glare-shield | the card floats and swings in turns |
| **stall warning light** + horn | (red light on the glare-shield, the horn's sound) | lit near the stall |
| clock | the game's hour | hands |

### The controls (all of them move — the hands on them, as the cars' gear lever)
| control | where | moves |
|---|---|---|
| **yokes** ×2 (dual) | through the panel, one each front seat | push / pull (pitch), turn (roll) — with the elevator and ailerons |
| **rudder pedals** ×2 sets, **toe brakes** | the floor | slide fore/aft with the rudder; the toes tip with the brakes |
| **throttle** (push-pull knob) | centre panel, low | in / out with the throttle |
| **propeller** (blue knob), **mixture** (red knob) | beside it | in / out (prop: high rpm in; mixture: rich in, idle cut-off out — stops the engine) |
| carb heat | beside the throttle | out when on (§8) |
| **flap lever — a long "Johnson bar"** | the floor between the front seats | up through 5 notches with the flaps (0–40°) — the pilot's hand pulls it (Blender: a hand pose) |
| **trim wheel** | the floor between the seats, ahead of the flap bar | turns with the stabiliser trim |
| fuel selector (LEFT / BOTH / RIGHT / OFF) | the floor, low centre | turns |
| key / magnetos (OFF R L BOTH START), master switch, light switches, primer | the left of the panel | key turns; switches flip |
| seat belts, headsets on hooks, sun visors, door handles, the overhead air vents | cabin | (dressing) |

**The hands**: the pilot's left hand on the yoke, the right on the throttle or the flap bar when it moves (as the cars'
hand to the gear lever — `docs/NEXT_garage.md`). Passengers: hands in laps / on the grab handle.

**The sounds inside**: the engine's drone with rpm and load (the cars' synth — a new aero-engine voice: an air-cooled
flat-6, its prop's beat), wind rising with speed, the stall horn, the flaps' bar clunking through notches, rain on the
skin (§8), tyres rumbling on grass / gravel, the doors' thunk.

### The HUD (on top, as the cars' — optional parts)
Airspeed (kt or km/h), altitude above the ground and above sea, vertical speed, heading, throttle %, flaps °, fuel,
the stall warning, the strip ahead's name and distance (the GPS), and — with AIDS on — a **landing guide**: the strip's
centre line and a glide-path marker (3°–4°).

---

## 4. The physics — how it flies

**One rigid body** (Rapier — the cars' world), its mass and inertia from the parts (empty 750 kg + fuel + occupants at
80 kg each + cargo), its **centre of gravity** moving with who sits where and the fuel. Forces added every physics step
(the cars' fixed step; 120 Hz e for the aero — it's cheap), not a scripted path.

### 4.1 The air
- **Density** by altitude (the ISA: ρ = 1.225 × (1 − 2.2558e−5 · h)^4.2559 kg/m³) — the map's heights (to ~1,350 m
  ground, flown higher) make the engine and wings weaker up high, as in life; a soft ceiling at 5,000 m (power gone).
- **Wind**: the game's wind (`Atmosphere.uWind` — today a steady 2.4 m/s; the world's wind, the server's like the sky —
  `sky.rs`, so every player flies the same air). The plane flies in the AIR: its airspeed = ground velocity − wind.
  Gusts: ± a noise on the wind, stronger in rain and over ridges (mechanical turbulence: the wind over a ridge's lee —
  e, a small random force near steep ground with wind).

### 4.2 The forces — per SURFACE, not one lump
Each lifting surface computes its own force at its own point (so roll damping, a stall on one wing, a torn-off panel,
yaw from the fin all come out by themselves):

| surface | area | lift curve | at |
|---|---|---|---|
| wing L inner, L outer, R inner, R outer | 4 × ~4.05 m² | CLα ≈ 4.6 /rad (AR 7.4), α0 −2° (cambered: NACA 2412-like e), **CLmax 1.65 clean → 2.05 at 40° flaps** (§1 checks); past stall: CL falls to ~0.8 and buffets | each panel's ¼-chord, mid-span |
| horizontal tail (stabiliser + elevator) | ~3.3 m² e | CLα ~3.5/rad (AR ~3.9); its angle = the body's + stabiliser trim + elevator × effectiveness 0.5 e; **downwash** from the wing (ε ≈ 0.4 α e) | 4.6 m behind the CG e |
| fin + rudder | ~1.6 m² e | the same on the SIDESLIP angle; rudder × 0.45 | 4.4 m behind, 0.9 m up e |
| the body | — | side force on sideslip (weathervane); its own drag | the CG |

- **Lift** `L = ½ ρ V² S CL(α)`, perpendicular to the local airflow; **drag** `D = ½ ρ V² S (CD0 + CL² / (π AR e))`,
  e ≈ 0.75, **CD0 ≈ 0.035** clean (tundra tyres and struts: a draggy plane) +0.005 per 10° of flap e — tuned so full power
  holds **148 kt** level (§1).
- **Each surface's airflow** includes the plane's spin (V + ω × r): a rolling wing meets the air faster on the way down
  — roll **damping** comes out by itself; so do the tail's pitch damping and the fin's yaw damping.
- **Ailerons**: change the outer panels' CL (±0.3 at full e) and their drag (the down one more — **adverse yaw**: the
  nose swings the wrong way without rudder — the real thing; AIDS coordinate it).
- **Flaps**: raise the inner panels' CL (+0.4 at 40° e) and CD; their pitching moment noses down; they **move slowly**
  (the bar: a notch at a time) and can't come out past Vfe (they blow back — and past Vfe + 20 kt they tear, §7).
- **Stall**: past ~16° α (clean e — 14° with full flaps) a panel's lift collapses — the outer panels last (wash-out e):
  the nose drops, the controls go soft, **a wing drops** if one stalls first (the ball not centred — a spin starts if held;
  AIDS: stall protection pushes the nose down, levels the wings). The **stall horn** sounds 5–10 kt before (the vane).
- **Stability built in**: CG ahead of the wing's lift → pitch stability; fin → yaw; ~1.7° dihedral + high wing → roll
  back to level from a slip. A trimmed Kestrel flies hands-off.

### 4.3 The engine and the propeller
- **Power**: 230 hp (172 kW) at 2,600 rpm, × the density ratio (no turbo); the **throttle** sets manifold pressure, the
  **prop lever** the rpm the governor holds (constant-speed: the blades' pitch changes to keep rpm), the **mixture**: AIDS
  sets it (auto-lean with altitude); off-aids it's a knob (too lean: rough, then quits; idle cut-off stops the engine).
- **Thrust** `T = η P / V` with η ~0.82 at cruise, capped by the **static thrust ≈ 3.4 kN e** (so the take-off roll hits
  §1's 190 m at max weight). It acts along the crankshaft line.
- **Torque, P-factor, slipstream** (why a single pulls LEFT): the prop's torque rolls the plane left (a moment, ~P/ω);
  the **slipstream** blows over the tail at low speed — the rudder and elevator WORK on the ground at full power (lifting
  the tail, steering) — and twists into the fin (left yaw at full power, slow). Each a small term; together they make a
  take-off need right rudder, as in life. AIDS cancel them.
- **Fuel**: burnt by power (13 gal/h at 75 % e); two wing tanks, the selector (BOTH by default); a tank's weight at its
  wing (a near-empty side: a slight roll). Out of fuel → the engine quits (glide: ~9:1 e — 1 km of height, ~9 km).
- **Starting**: master on, mixture rich, primer, key to START — the starter whines, it coughs and catches (3–5 s);
  AIDS: one key (as the cars' start).

### 4.4 On the ground — a tail-dragger
- **Three wheels as rays** (the cars' wheel model — `VehicleSim`: spring, damper, tyre friction per surface): the two
  mains (spring-steel: stiff, **k ~60 kN/m e** each, little damping — it bounces if landed hard) and the tailwheel.
- **Tyres**: tundra 29 in — wide, soft, low rolling resistance on grass and gravel; the surfaces' friction as the cars'
  (`Vehicle.surfaceAt` — grass, gravel, earth, mud, wet), the strips' looks each their surface (`AIRSTRIPS.md`).
- **The tailwheel steers** with the rudder ±30°, then castors (a pivot turn on one brake). **Toe brakes**: differential —
  left pedal's toe, the left wheel.
- **A tail-dragger is UNSTABLE on the ground**: its CG behind the mains — a swing grows (the **ground loop**). The
  rudder (with slipstream) and differential braking catch it; too much braking at speed **noses it over** (prop strike,
  §7). AIDS: a light hand on the tail (a yaw damper on the ground, under ~30 kt).
- **Take-off**: flaps 20°, full power, right rudder; the tail rises by itself (or forward yoke) at ~35–40 kt — then it
  steers like a car; it flies off at ~50 kt; climb at 75 kt.
- **Landing**: 65–70 kt on approach, flaps 40°, power back, **flare** — a **three-point** landing (all three wheels at
  once, at the stall) or a **wheel landing** (on the mains, tail up, faster). A strip of 520 m is generous (§1: 178 m roll).

### 4.5 Checks the simulation must pass (`tests/flight.test.ts` — as the cars' `drivetrain.test.ts`)
Max weight, sea level, no wind, AIDS off:
- level stall, clean **52 ± 2 kt**; flaps 40° **48 ± 2 kt**
- full power level: **148 ± 4 kt**; 75 % power: **137 ± 5 kt**
- best climb at full power: **1,100 ± 100 ft/min**
- take-off ground roll on a hard strip, flaps 20°: **190 ± 15 m**
- landing roll from 60 kt, full braking without nosing over: **≤ 180 m**
- hands-off for 60 s, trimmed at 110 kt: altitude within ± 30 m, heading within ± 5°
- a full-deflection roll at 100 kt: ~90° in ~2 s e

### 4.6 The AIDS (SETTINGS › PLAY › Flight aids: FULL / STANDARD / OFF — the cars' setting's idea)
| | FULL (the default — San Andreas's feel) | STANDARD | OFF (the simulation) |
|---|---|---|---|
| rudder | auto-coordinated in the air; ground steering by A/D | coordinated in the air | yours |
| stall | protection: the nose pushed down, wings levelled | the horn and shake only | yours — spins possible |
| trim | automatic (holds the speed you leave it at) | yours (a key) | yours |
| torque / P-factor | cancelled | halved | real |
| mixture, carb heat | automatic | automatic | yours |
| ground loops | the yaw damper below 30 kt | half | yours |
| landing guide | on | on | off |

---

## 5. The controls

| | keyboard + mouse | gamepad | touch |
|---|---|---|---|
| pitch (yoke) | **W / S** (S pulls back: nose up) — or the mouse (FULL aids: the mouse flies — the nose follows where you point, GTA V style e) | left stick ↕ | the left pad ↕ |
| roll | **A / D** | left stick ↔ | the left pad ↔ |
| rudder | **Z / C** (on the ground: steering) | bumpers | the pad's ↔ on the ground |
| throttle | **Shift / Ctrl** (holds where left) | triggers | a slider (right) |
| flaps | **G** a notch down, **Alt+G** up | d-pad ↕ | ± buttons |
| brakes | **Space** (both); with Z/C held, one side | B | a button |
| trim (aids STANDARD/OFF) | **[ / ]** | d-pad ↔ | ± |
| engine start / stop | **I** (the cars' key e) | | |
| lights | **L** (the cars') | | |
| get out | **F** — only stopped on the ground (< 3 km/h); in the air it does nothing (a door can't open in a 100 kt wind) | | |
| camera | **V** first person ⇄ chase; mouse-look | right stick | drag |

(The cars' keys checked: E winch, Q menu, Tab map, R reset, F out — none taken. **R** in a plane: reset onto the
nearest strip's start, engine running — the cars' recovery.)

---

## 6. Flying it — the game

- **Where it lives**: bought in the GARAGE (a HANGAR tab — ◆, as the cars), parked at the strip you choose (its home);
  your plane waits there; **R** puts it back on your nearest strip. Repairs: the strips' hangars (the cars' repair kit,
  `Survey.ts` / shops' rules).
- **Off-strip**: it lands wherever the ground lets it (a long flat meadow, a dry lake bed) — the strips are where it's
  sure; rough ground bounces it and can break the gear (§7).
- **Warnings**: the stall horn and light; "PULL UP" (FULL aids only) when the ground ahead closes within ~6 s at the
  present sink; the fuel's low light; a "TOO FAST FOR FLAPS" flash past Vfe.
- **The map** draws the strips (✈) and, flying, the plane's track; the GPS's line to a strip ends on its centre line.
- **Night**: the panel's lights (red-amber, dimmable e), the landing light, the strips' windsocks lit e (no runway
  lights — bush strips; later: a few solar edge lights e).

---

## 7. Crashes — what breaks and when

The cars' damage model (`docs/DAMAGE.md` — GTA IV's: a blow = the change of velocity that wasn't the plane's own
doing, where it struck; the parts' health; dents in the shell; the numbers in a json → `node scripts/oth/damage.mjs` →
`proto/damage.json`) — with the plane's own parts and THREE more ways to break: **over-g, overspeed, a hard landing**.

| what | when (e unless marked) | what happens |
|---|---|---|
| **hard landing** | sink > **3 m/s** (600 ft/min) at touchdown | the gear legs **bend** (they splay; it sits lower, pulls to a side) — flyable, a repair |
| **gear collapse** | sink > **5 m/s**, or a side load (a ground loop's skid) > ~1.5 g | a leg **breaks off** → it falls onto that wing / its belly; **prop strike** |
| **prop strike** | the prop touches anything (a nose-over, a gear collapse, a bounce nose-low) | blades **bend back**, the engine **stops** (or runs rough at low power) — no thrust |
| **nose-over** | hard braking > ~0.4 g at > 20 kt, soft ground (mud, deep sand) at speed | the tail rises and it goes over onto its back: prop strike, the fin crushed, the windscreen shatters |
| **ground loop** | (§4.4 — a swing not caught) | a wingtip digs: tip crushed, aileron bent; a hard one breaks a gear leg |
| **over-g** | **+3.8 g / −1.52 g ✓**: the wings **creak** (a sound, a shake) — past **+5.7 / −2.3 g ✓ (ultimate)** a **strut fails** → that wing **folds** — out of control | (AIDS FULL holds the g under the limit) |
| **overspeed / flutter** | past **Vne 165 kt**: ailerons and elevators **buzz** (a shake, a sound) — past **+10 %** a surface **tears off** | lost: roll or pitch control |
| **flaps past Vfe** | > 90 kt at 30–40° — they blow back to 10°; > 110 kt at any flap they tear | |
| **a tree / a rock / a wall** | a wing panel hits at > ~10 m/s: the **outer panel tears off** (half a wing's lift gone: a hard roll that way); the fuselage hits: the cars' blow — dents, then the shell's health | |
| **holed tank** | its wing struck hard | fuel streams out (a mist trail) — that tank empties in ~2 min |
| **fire, the blast** | a crash over ~**25 m/s** into the ground, or a burning engine | as the cars' fire and blast (`DAMAGE.md`): it burns ~8 s then goes up |
| **water** | lands in a lake | floats ~20 s nose-down, then sinks; everyone swims out (the cars' water rules e) |

**The people inside**: the crash's peak deceleration hurts them through the health the server owns (`weapons.rs` —
co-op's): < 10 g nothing, 10–25 g hurt (in proportion), > 25 g or a blast — down (the game's respawn). A plane on its
back: everyone gets out (F) and crawls clear. (GTA's: no ragdolls — the walker's own falls.)

**Modelled for breaking (Blender, §10)**: each wing's outer panel (whole and torn edge), ailerons, flaps, elevators,
the rudder; the gear legs (straight / bent) and wheels; the prop (straight / bent); the doors; the windscreen (whole /
cracked); dents as the cars' shell (the `damage.py` way).

---

## 8. Weather — rain, wind, fog, night

The sky is the world's (server — `sky.rs`: the hour, clear/cloud/rain spells, `wet` 0…1): every player flies the same
weather.

| | what it does | ✓/e |
|---|---|---|
| **rain on the windscreen** | no wipers on a light plane: on the ground the drops sit and run DOWN; rolling and flying they're pushed **UP and back** by the airflow, faster with speed — at cruise it streams; the cars' drops on the glass (`Drops.ts`) with the airflow's direction | e (the look) |
| **visibility** | the game's rain haze and mist (as driving) — the strips' far end greys out; flying into a rain shaft: a wall of grey | ✓ (rain shrinks visual range) |
| **wet strip — take-off** | ground roll **+10 %** on wet grass | ✓ (a POH note) |
| **wet strip — landing** | braking friction down; landing roll **+35 %** (wet grass), **+60 %** on very short wet grass | ✓ (UK CAA) |
| **wet wing** | rain on the wing: CLmax −5 %, CD0 +5 % → stall ~2 kt higher, a little slower | ✓ (the CAA: "stall speeds increase"), the size e |
| **carburettor ice** | in rain or mist, air < ~21 °C (the game's: humid hours), at LOW power (descending, in the circuit): rpm falls, it runs rough — **carb heat** (AIDS: automatic) clears it in 10–60 s (rougher first, as the ice melts) | ✓ (the conditions, the symptoms, the cure) |
| **wind** | crosswind on the strips (each strip's heading vs the wind): drift on the approach (crab, then kick it straight), a weathervane on the ground (the fin turns it into the wind); a tail-dragger's limit **~15 kt** across e — above that it's hard | e |
| **gusts, turbulence** | in rain spells the wind gusts ± 30 % e; over ridges in wind, bumps | e |
| **rain sound** | on the skin and the windscreen, louder with the rain | e |
| **fog / mist** | the game's mist: low in the valleys at dawn — landing into a misted strip by instruments and the GPS line | e |
| **night** | the panel lights, the landing light, the nav lights and beacon; the stars | e |
| **snow** | (the outland's high country is snow — none falls today; if it ever does: the cars' rules) | — |

---

## 9. Co-op — four people in one plane

The cars' passengers (`docs/MULTIPLAYER.md` §10 — `oth/Seats.ts`, the wire's `seat` intent / event, `world.rs` keeps who
sits where) — extended to the plane:

| seat | who | gets in by | can |
|---|---|---|---|
| 0 — **pilot** (front left) | the plane's owner (or whoever the owner lets fly — §9.3) | the left door | fly |
| 1 — **co-pilot** (front right) | the first to get in | the right door | ride; **dual controls** — take over when the pilot hands over (a key, both agree e) or if the pilot leaves / drops |
| 2 — back left | the next | the cargo door, left (behind the pilot's) | ride, look round |
| 3 — back right | the next | the right door — the front seat tips forward (the real plane's way in) | ride, look round |

Seats taken in that order (1, 2, 3 — GTA's), as the cars'; a fifth is told "full". **Up to 4 in one plane; a room holds
10** (`MULTIPLAYER.md` §12) — so a room can fill two planes and a car.

### 9.1 On the wire (`proto/wire.json` — a change must pass `cargo test --test golden` and `npm run test:wire`)
- A new pose kind **`plane`** (as the cars' pose): position, rotation (quaternion), linear and angular velocity, and its
  STATE — throttle / rpm (the prop's spin and the engine's sound on others' screens), flaps notch, the three control
  surfaces' angles (others see the ailerons move), the gear legs' compression, lights on — at **20 Hz** (the server's
  tick), others' screens **extrapolate by the velocities** (at 70 m/s, 50 ms is 3.5 m — dead-reckoning, then a soft
  correction, as the cars at speed).
- **Seats**: the cars' `seat` intent / event — the plane's seats 0–3, the doors above; the server owns who sits where
  (`world.rs`), tells newcomers.
- **Damage**: the cars' dents on the wire, plus the plane's parts (a bitmask: which panels / legs / prop are broken) —
  sent when they change.
- **Who simulates**: the PILOT's game (as the driver's for a car); passengers see it as others do (but placed every
  frame in its cabin — the cars' way, so their view never lags their own plane).

### 9.2 The passengers
- **First person** (V) from their own seat: the panel, the wings, the ground going by (the cars' passenger FPP — "from
  their own eyes in the seat, turned with the car, their head out of the view"); free look.
- A passenger can't fly it, open a door in the air, or drop the flaps; they see the HUD's airspeed / altitude.
- **Weight**: each occupant 80 kg at their seat — four aboard is heavier and the CG further back: a longer take-off
  roll (~+15 % with all four e), a livelier pitch.

### 9.3 The edge cases
| | what happens |
|---|---|
| the pilot **drops** (connection) in the air | the **co-pilot takes the controls** at once (seat 1); with no co-pilot: the plane holds wings level and its speed (an emergency autopilot, gently descending e) for 30 s, then is left to the air — passengers can climb forward to seat 0 (F e) |
| the pilot **leaves** on the ground | the plane stops, engine idling; passengers stay seated; anyone may take seat 0 if the owner said "anyone may fly" (a setting on the plane e) |
| the plane **crashes** | everyone inside takes the crash (§7); if it's on its back or burning, all are put out beside it |
| someone **joins mid-flight** | the server tells them the plane, its seats, its damage — they see it flying (the cars' rule) |
| two planes in one room | each its own; mid-air collision = a blow on both (§7) |

---

## 10. Building it in Blender (`frontend/scripts/oth/plane.py` → `plane.glb` + `plane.m.glb`)

The cars' kit's way (`scripts/oth/cars.py` + `carkit.py`): a Python script builds it in Blender (headless:
`blender -b --factory-startup --python scripts/oth/plane.py -- [OUT=public/assets/models/vehicles]`), its numbers at the
top, no hand-modelling to lose. Low-poly, flat-shaded panels with bevelled edges — the cars' and the game's look.

### 10.1 Units, axes, origin
- Metres. Blender: x right, **+y forward (the nose)**, z up; exported glTF: y up, −z forward (`export_yup` — the cars'
  convention, `carkit.py`).
- **Origin**: on the ground at the wheelbase's centre — halfway between the main axle and the tailwheel's, the plane at
  rest on its three wheels (the cars' rule, `carkit.py`).
- The **CG** an empty (`cg`), 0.25 m behind the main axle e (a tail-dragger's), ~1.3 m up e.

### 10.2 The objects (named — the game finds them by name)
| object | what |
|---|---|
| `body` | fuselage + cowling + windows' frames (one mesh — the paint, the dents) |
| `glass_windscreen`, `glass_side_*`, `glass_rear_*` | glass (own material); `glass_windscreen_cracked` hidden |
| `door_L`, `door_R`, `door_cargo` | each its own, its hinge an empty `hinge_door_*` (axis along the hinge) |
| `wing_L_in`, `wing_L_out`, `wing_R_in`, `wing_R_out` | the four panels; `wing_*_out_torn` (the torn edge) |
| `strut_L`, `strut_R` | the struts |
| `aileron_L/R`, `flap_L/R`, `elevator_L/R`, `rudder` | each about its hinge empty `hinge_<name>` (axis = the hinge line, the rest angle 0) |
| `stab` | the stabiliser, its pivot `hinge_stab` (the trim) |
| `prop`, `prop_bent`, `prop_disc` (the blur), `spinner` | the prop about `hinge_prop` (the crankshaft line) |
| `gear_L`, `gear_R` (+ `_bent`), `wheel_L`, `wheel_R`, `tailwheel`, `tailwheel_fork` | wheels about `axle_*` empties; the tailwheel fork about `hinge_tail` (vertical) |
| lights: `lamp_nav_L` (red), `lamp_nav_R` (green), `lamp_tail` (white), `lamp_beacon` (red), `lamp_landing` | the lens faces themselves (`memory: car-lamps-exact-lens`) |
| **cabin**: `panel`, `yoke_L`, `yoke_R` (`hinge_yoke_*`: push-pull along Y, turn about Y), `pedals_*`, `knob_throttle`, `knob_prop`, `knob_mix`, `flapbar` (`hinge_flapbar`), `trimwheel`, `fuelsel`, `seats_front_L/R`, `seat_rear` | each that moves its own with its hinge |
| **needles**: `needle_asi`, `needle_alt100`, `needle_alt1000`, `needle_vsi`, `needle_rpm`, `needle_map`, `needle_fuelL/R`, `ball_tc`, `card_hdg`, `card_compass`, `att_ball` | about their own centres (the cars' needles — `Cockpit.ts`) |
| `seat_0` … `seat_3` | empties: each occupant's hips (the cars' `seatHip`) |
| `eye_0` … `eye_3` | empties: each seat's first-person eye |
| `door_in_0` … `door_in_3` | empties: where each one stands to get in (the cars' door spots) |
| `col_*` | the colliders: convex hulls — `col_body`, `col_wing_L_in/out`, `col_wing_R_in/out`, `col_tail` (not drawn) |
| `pitot`, `antenna_*`, `vane_stall`, `exhaust`, `step_L/R`, `cowlflap_L/R` | the small parts |

### 10.3 The look and the budget
- **Paint**: one paint image (the cars' `carkit.paint_texture`: chips, oil streaks behind the exhaust, mud on the gear
  and belly from the strips), the garage's colour through it (`whitePaint`) — a white body with a coloured stripe e
  (the 60s–70s schemes: our own pattern, never a maker's).
- **Two files**: `plane.glb` (PC, 2048² paint) and `plane.m.glb` (phones / LOW–MEDIUM, 1024²) — **~20 k triangles PC,
  ~10 k phone** e (a car is ~15–25 k); Draco; the cabin's detail only in first person (a second, simpler cabin for the
  chase view — the cars' way e).
- **Collision**: the `col_*` hulls (Rapier) + three wheel rays.
- After building: `scripts/oth/coplanar.py` (no two skins in one plane), add a row to `docs/ASSETS.md`.
- **Hands and getting in**: the cars' clips (climbing in on the left; mirrored on the right — `Seats.ts`); a new pose for
  the flap bar's pull and the yoke (`fight.py`-style custom moves in Blender — `memory: fight-anims-custom-blender`).

---

## 11. Costs (each tier states and measures its cost — CLAUDE.md)

- The physics: one rigid body, 3 wheel rays, ~7 surfaces' forces at 120 Hz — a few hundredths of a ms e.
- The drawing: one plane ~20 k triangles (PC) / ~10 k (phone), ~6 draws (body, glass, prop, cabin, lights) e; the prop
  disc and shadows as the cars'. **Phones must hold 60 fps** with a plane in view — measured at the build (`perfmarks`).
- The network: a plane's pose ~60 bytes at 20 Hz while flying (as a car's), its parts' bitmask on change.

---

## 12. The order to build it

1. **The model** — `plane.py` → `plane.glb` / `.m.glb`; checked in the garage's turntable shots (`garageshots.mjs`) and a
   new `planeshot.mjs` (every part, every hinge at its limits, the bent and torn pieces).
2. **On the ground** — it stands on a strip, taxis (the tailwheel, the brakes), the doors, getting in (seats 0–3); the
   first-person cabin with its needles.
3. **The flight model** — `src/gameplay/aircraft/` (the cars' `gameplay/vehicle/`): the surfaces, the engine, the
   ground; **`tests/flight.test.ts`** against §4.5's book numbers; the AIDS.
4. **The controls and the HUD**; the sounds (the aero-engine voice, the stall horn, the wind, the flap bar).
5. **Crashes** (§7) — in `damage.json` (→ `proto/damage.json`), the server's health.
6. **Weather** (§8) — rain on the glass, wet strips, carb ice, crosswind.
7. **Co-op** (§9) — `wire.json` (golden tests), `world.rs` seats, the passengers' FPP, the edge cases; a harness
   (`coopplane.mjs`: four players, a take-off, a circuit, a landing, the pilot dropping mid-air).
8. **The garage's hangar tab, the price, the home strip.**
9. **Phones** — 60 fps with it in view (`docs/PLAN_phone_test.md`).

## 13. Decisions for the user

1. The name (the KESTREL is a working name) and its colour scheme.
2. The AIDS' default (FULL — San Andreas's feel — proposed).
3. The mouse: does it fly the plane in FULL aids (GTA V style), or only look round?
4. The price in the garage (◆), and which strip is its first home.
5. Who may fly another's plane (the owner only — proposed — or "anyone may fly").
6. Water: does it ever get floats (a floatplane variant on the lakes) — later?

---

## 14. Round 5 (2026-12-05 — the user: "inside plane its looks so bad, and plan wont go back if i clikc s on ground")

- **The chase camera never in the cabin**: something beside the parked plane (a pump, a car) pulled the camera in front
  of the pilot's face. Flying or a passenger in the Kestrel, the camera keeps at least 6.5 m (`ChaseCam.minRoom`), and it
  eases in rather than jumping (a car crossing its line threw it 10 m in a frame). On foot, the parked plane's hull
  blocks the camera too (main.ts `chase.obstruct`: its body's colliders, Static, out of the camera's groups).
- **First person: his own face hidden** looking right or back (`Character.hideHead` collapses the head AND the neck
  to the neck joint — the head alone left the neck-weighted face drawn).
- **BACKING UP**: S held, stopped on the ground, with the power off — after 0.4 s the brakes let go and she backs up
  to ~2.5 m/s over the ground (`Controls.reverse`, FlightSim: a push of up to 4 000 N, eased off by the ground speed
  along her nose; the FULL aids' parking hold off meanwhile). A game's help, not a Cessna's.
- `node scripts/harness/camplane.mjs [outDir]`: the camera round the plane (alone, by a car), first person looking
  back, S held (7.5 m back in 3 s), on foot beside the fuselage (never through the hull, no jump over 1.5 m a frame).

## 15. Round 6 (2026-12-06 — the user: "plane in fpp needs an inside body like other vehicles have")

- **The lining faced out.** The liner, the door cards and the bulkhead are open shells, and `obj()`'s
  `recalc_face_normals` turned every face OUTWARD; the game draws one side, so from the pilot's seat the whole lining was
  culled (156 of 156 faces) — the grass through the walls, the tail through the back. `plane.py shell()` marks them (face
  the cabin's long axis / its middle) and turns them after the recalc.
- **A taller cabin, as the Cessna 180's** (1.22 m floor to roof — it was 1.10, the eye level with the side windows' top):
  the roof and the wing on it 10 cm higher (`WING_Z` 2.12 → 2.22), the windows' top with it (2.00 → 2.10) — the eye two
  thirds of the way up the side window; the tail as it was.
- **Inside like the cars**: the liner on to the baggage bulkhead, frames round each window's glass, the windscreen's
  header, two front seats and a split rear bench, sun visors folded to the roof, the roof's console.
- **`scripts/harness/cabinholes.mjs`**: from each seat's eye (`eye_N`) a ray every STEP° round and 60° down to 60° up,
  against what the game draws (one-sided) and the glass; a ray that leaves through no glass and hits nothing facing it is
  a HOLE. `STEP=2.5 SEATS=all`: every seat of both Kestrels, 7 056 rays each, 0 holes.

## Sources

- Cessna 180 — [Wikipedia](https://en.wikipedia.org/wiki/Cessna_180) · [AOPA: Cessna 180 Skywagon](https://www.aopa.org/news-and-media/all-news/2014/february/pilot/cessna-180-skywagon) · [AOPA fact sheet: Cessna 180](https://www.aopa.org/go-fly/aircraft-and-ownership/aircraft-fact-sheets/cessna-180) · [Plane & Pilot: 1976 180J](https://planeandpilotmag.com/cessna-1976-180j-skywagon/) · [Plane & Pilot: Cessna 180 Skywagon](https://planeandpilotmag.com/cessna-180-skywagon/) · [GlobalAir specs](https://www.globalair.com/aircraft-specifications/cessna/cessna-180-specifications/358) · [Aerocorner](https://aerocorner.com/aircraft/cessna-180-skywagon/)
- Cessna 185 — [Wikipedia](https://en.wikipedia.org/wiki/Cessna_185) · [AOPA fact sheet: Cessna 185](https://www.aopa.org/go-fly/aircraft-and-ownership/aircraft-fact-sheets/cessna-185) · [AOPA: F 185](https://www.aopa.org/news-and-media/all-news/2015/june/pilot/f_185) · [Aviation Consumer: 185](https://aviationconsumer.com/?p=5250) · [AvWeb used-aircraft guide](https://avweb.com/features/used-aircraft-guide-cessna-185-skywagon/) · [185F flashcards (speeds — unverified against a POH)](https://www.brainscape.com/flashcards/cessna-185f-16800442/packs/21151167) · [SKYbrary C185](https://skybrary.aero/index.php/C185)
- Tundra tyres — [Wikipedia: Tundra tire](https://en.wikipedia.org/wiki/Tundra_tire) · [Backcountry Pilot: tyres for C180/185](https://backcountrypilot.org/forum/best-tundra-tire-for-c180-185-compromise-20365) · [Backcountry Pilot tire guide](https://backcountrypilot.org/knowledge-base/aircraft/188-tire-guide) · [Flying: tundra tires](https://www.flyingmag.com/tundra-tires-bring-more-than-just-good-looks/)
- Load factors — [Big Bend: operational limits](https://bigbend.edu/academics/operational-limits.html) · [14 CFR Part 23](https://govinfo.gov/content/pkg/CFR-2020-title14-vol1/pdf/CFR-2020-title14-vol1-part23.pdf)
- Ground loops — [Wikipedia: Ground loop](https://en.wikipedia.org/wiki/Ground_loop_(aviation)) · [AOPA: rudder technique](https://www.aopa.org/news-and-media/all-news/2019/september/pilot/technique-rudder-pedals) · [Flying: what is a ground loop](https://www.flyingmag.com/what-is-a-ground-loop/) · [Air & Space: taildraggers](https://www.airandspace.si.edu/air-and-space-quarterly/summer-2023/taildraggers)
- Rain — [UK CAA](https://caa.co.uk/publication/download/13044) · [AAIB report G-AZRA](https://assets.publishing.service.gov.uk/media/5422f401e5274a13170004db/G-AZRA_3-06.pdf) · [PPRuNe: DA42 wet take-off](https://www.pprune.org/archive/index.php/t-637850.html) · [NTSB report](https://data.ntsb.gov/carol-repgen/api/Aviation/ReportMain/GenerateNewestReport/3352/pdf)
- Carb ice — [Wikipedia: Carburetor icing](https://en.wikipedia.org/wiki/Carburetor_icing) · [FAA AC 20-113](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_20-113.pdf) · [NTSB SA-029](https://data.ntsb.gov/advocacy/safety-alerts/Documents/SA_029.pdf) · [EAA: carburetor heat](https://inspire.eaa.org/2024/05/02/carburetor-heat/) · [EASA: piston engine icing](https://www.easa.europa.eu/sites/default/files/dfu/EGAST_GA5-Piston-Engine-Icing-final.pdf)
- Cockpit layout — [172RG POH (controls)](https://edwilliams.org/172RG_POH/7-8.html) · [Pilot Mall: the 172 cockpit](https://pilotmall.com/blogs/news/breaking-down-everything-in-the-cessna-172-cockpit)
- Flight models — [MSFS: basic aerodynamics](https://docs.flightsimulator.com/html/mergedProjects/How_To_Make_An_Aircraft/Contents/Files/Flight_Model/Basic_Aerodynamics.htm?agt=index) · [gamedev.net: dynamic flight model](https://ehe.gamedev.net/forums/topic/58187-dynamic-flight-model-document) · [gamedev.net: simple aircraft physics](https://gamedev.net/forums/topic/522221-simple-aircraft-physics-question/522221/)
- San Andreas's planes — [GTA Wiki: Dodo](https://www.grandtheftwiki.com/Dodo) · [PC Gamer: the Dodo](https://www.pcgamer.com/piloting-the-dodo-the-ship-that-was-never-meant-to-fly-in-grand-theft-auto-3) · [Pinkvilla: Obbe Vermeij on San Andreas](https://www.pinkvilla.com/trending/world/grand-theft-auto-former-rockstar-games-developer-obbe-vermeij-decodes-san-andreas-features-20-years-later-1292264)

## The wreck (2026-12-07 — "when I crash the plane it sinks into the ground; it must blast and its parts must be there, like GTA San Andreas")
- **It sank** because FlightSim stopped the body's ground contact once wrecked (`struck` then `return`). Now the contact is
  kept, with a harder slide (0.9), and the hull lies on the ground.
- **The blast** (`PlaneWreck.ts`, 0.4 s after the crash): three fireballs, at the cabin and at each wing's tank (DamageFx's
  car blast). The PARTS are torn off as copies of the model's own nodes and thrown round the wreck, within ~5–25 m
  (the plane's own way at most 3 m/s of their throw — a 50 m/s dive threw them ~40 m before). Each tumbles, bounces, slides, and settles flat on its broadest face. The parts: the outer wings (aileron and
  tip lamp with them), the flaps, the tailplane, the rudder, the prop, the doors, each wheel on its leg, the struts and
  the tailwheel. The torn stubs show on the hull. It goes up as it was BEFORE the crash's own step (`Plane.whole`): the
  legs and the wings that impact tore are thrown too, not lost.
- **The hull** is charred: its own copies of the geometry, with the vertex colour sooted to 0.03–0.09 (linear light —
  ×0.1–0.2, as first built, showed as a mid grey over the white paint, not burnt; the model's colour is RGBA, its
  alpha left alone). It BURNS for 22 s (flames at the cabin and the wings' roots under a black column — `DamageFx.fire`),
  then smoulders out by 70 s.
- R (mended or towed) clears it all. Nothing runs a frame without a wreck; with one, ≤ 15 small meshes.
- Check: `node scripts/harness/planewreck.mjs OUT=dir` (on the dev server) — the hull's height over the ground, the
  pieces at rest and none under the ground, shots, then R.
- **In co-op** (2026-12-07, later): another player's copy (`Plane.copy`) has a wreck of its own. When their `pdmg` gains
  the wreck bit, it is drawn as it was (their `pdmg` before it), then goes up 0.4 s on, as on their screen: the
  fireballs, the boom, the same parts thrown (seeded by where it lies, on an 8 m grid — they land within a few metres
  of where the pilot's do, not on the same spot), the hull charred, the fire. One who comes later, or first draws it
  wrecked, sees the wreck lying there: the pieces laid at rest at once (`PlaneWreck.settle`), no fireballs, no fire.
  Mended (the bit gone), it is cleared. The pieces lie in the copy's `debris`, shown and hidden with it, and freed when
  the copy is let go (`PlaneCopy.gone`). A copy's geometry is the model's clean one, even while ours is charred
  (`PlaneWreck.geometryOf`). Check: `node scripts/harness/coopwreck.mjs <outdir>` (the dev server and the server): A
  dives into Stillwater Field; B sees it go up ~0.4 s on, with as many pieces, none under the ground, the hull charred;
  C, joining after, sees it lying there; A mends it, and the pieces are gone on both screens.
- **How the hull comes to rest** (2026-12-08): once it has gone up the sim no longer holds it on what was thrown — it
  leaned ~15° on a thrown stab (upright), or stood on its back balanced on the thrown spinner, tail 2.6 m up (a steep
  dive). Now (`FlightSim.stripped`, set at the blast; `STRIPPED`) the spinner's and the stabs' points are gone and the
  hull lies on its own shape from plane.py: the belly's corners, the aft body's, the cowl's front face, the wing roots'
  leading and trailing edges and the stubs, the fin. Upright it lies level (up 1.00); flipped (a dive past ~75°) it lies
  on its wing's top and its fin, 8° nose-down, the fin 0.3 m off the ground — a high-wing's nose-over. Flight before the
  blast is untouched (`npm run test:flight`). Check: `planewreck.mjs`, `coopwreck.mjs` (all pass); eight attitudes were
  crashed for it — `scripts/harness/wreckpose.mjs` (pitch −20 … −85°, roll 0 … 180°).

## Back home, and the prop at idle (2026-12-07, later — the user's video: "see these jiggling, fix that"; "once the plane crashes, after 5 min it must respawn to its original place")
- **The jiggle was the prop.** At idle (700 rpm) the blades were drawn at their true turn: 70° a frame at 60 fps, a
  strobe — the blade jumping across the windscreen and seeming to jerk back and forth, outside and in. The plane itself
  stood still (measured: its pose 0.1 mm frame to frame). Now the blades are DRAWN no faster than `PROP_SHOWN` (2.5 turns a
  second, ≤ 15° a frame), the faint disc round them once the engine turns (> 300 rpm); past 1100 rpm the disc alone, as
  before. The HUD's climb no longer flicks "+0" / "−0" standing still (rounded to 10 ft/min first).
- **A wreck goes home.** `RESPAWN_S` (300 s) after the crash the plane stands whole in its bay on its home strip
  (`park(bay)` — co-op's bay too), the pieces gone, a toast says so; R before then tows it in as ever (mending paid).
  The crash's toast says both. Co-op: its `pdmg` loses the wreck bit — the others' copies clear.
- `scripts/harness/planeback.mjs` (all pass): the prop's drawn speed at idle; the crash, the pieces, still there at a
  minute, home and whole at 5 (the clock wound on).
