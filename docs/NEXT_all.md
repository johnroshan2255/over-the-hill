# NEXT — everything still to do, in order (plan, 2026-12-02, after the plane)

**Start here.** It gathers what's open from this week's hand-offs (`NEXT_rest.md`, `NEXT_ground.md`, `NEXT_coop.md`,
`PLANE.md`, `AIRSTRIPS.md`, `PLAN_phone_test.md`) into one list, in the order to do it. Each item: what, where in the
code, how it's checked, and whether it waits on the user. Those files keep the detail; this one says what's next.

## Where things stand (branch `companion`)

| commit | what |
|---|---|
| `539c052` | four bush airstrips in the outland's far corners (`AIRSTRIPS.md`) |
| `086ee46` | THE KESTREL: model (`plane.py`), flight model (`FlightSim.ts`, `npm run test:flight`), in the game (`Plane.ts`): F by its door, first / third person, crashes, co-op kind 7 |
| `617598c` | four in the plane: co-op passengers (seats 1–3), each player's plane in its own bay |
| `fda5ced` | the plane finished (§2): aids in SETTINGS, parked planes and damage on the wire, the pilot dropping mid-air, the climb-in clips, fuel, lights, weather, the landing guide, the map, repairs, a gamepad, water |
| (next) | THE WHOLE COUNTRY LOCKED (`PLAN_explore.md` (9)): fifteen regions — the outland's ten towers —, the fog and the survey over all of it (the server's crew grid too, old saves carried), white and light, your plane on the map, the minimap drawing only what shows; `mapfog.mjs`, `climbout.mjs` |

Checked headless only: `planetest.mjs` (solo take-off → landing → crash → reset, in and out by the clips),
`planedoor.mjs`, `planeextras.mjs` (night, rain, the yard, a ditching, the map), `planeland.mjs` (every strip's way in),
`coopplane.mjs` (2 players), `coopplane4.mjs` (4 players), `coopplanedrop.mjs` (the pilot gone mid-air),
`prodcheck.mjs` (the build), `cargo test` (incl. `four_in_the_plane`), `npm test`, `npm run test:flight`. **Nothing of the plane has been on a
phone or played by a person other than the user.**

---

## 1 · The phone — first, because it can undo everything else
The rule: 60 fps on a ₹15k phone at its tier. Nothing since 2026-11-30 has been on one.

1. **Run `PLAN_phone_test.md`** on the user's POCO over USB (adb is on the Mac: `~/Library/Android/sdk/platform-tools/adb`,
   USB debugging on): the drive, the outland woods' wait, the glade grass, the three-way paint, the hills.
2. **The fog over the whole country on the phone** (2026-12-02): its warm-up's worst frame 16 ms at a 4× CPU throttle, an
   unlock's repaint 1.4 ms here — measure both on the POCO, and the minimap's redraw with land showing (3.6–4.6 ms at 4×).
3. **The plane on the phone** — new, never measured:
   - its cost per tier: `?plane=0` against the default, interleaved A/B (`abq.mjs`), at the strip and in flight over the
     outland (the plane streams the physics round itself when low — `physics.follow`);
   - the phone model (`kestrel.m.glb`, 6.4 k triangles, a 1024² paint image) at LOW / MEDIUM;
   - the touch flying by thumb: the stick as the yoke, POWER / SLOW, the flap pads, GET OUT (`cooptouch.mjs` sizes them,
     nobody has thumbed them);
   - first person in the cabin at the phone's resolution (the dials' ticks legible?).
4. **Nine other cars in view** at CPU ×4 (`coopcost.mjs` draws one) — on the PC, or a harness faking nine remotes.
5. **Car damage on a phone** (`NEXT_damage.md`).

Pass: 60 fps held (≤ 2 % of frames over 20 ms) in each; anything over → `PERF.md`'s rules (picture-identical first).

## 2 · Finish the plane — DONE (2026-12-02, round 2 on the laptop; details: `PLANE.md` «Round 4»)

All of it built and checked headless (the harnesses below); nothing of it on a phone yet (§1).

1. ✓ **Flight aids in SETTINGS › PLAY** (Full / Standard / Off — `settings.ts flightAids`, the menu's help line).
2. ✓ **Landed planes seen by the others** — pose slot 3, "my plane, parked", sent once it has left its bay (flown, or
   taxied 20 m — `Plane.awayFromBay`: every player has one waiting in the bays, in one another's way); a remote's
   parked plane standing where ours does isn't drawn nor solid (`remotePlane.ours`).
3. ✓ **Its damage on the wire** — `pdmg` (the parts' bits); the copies swap in the bent / torn pieces.
4. ✓ **The pilot dropping mid-air** — the lowest seat aboard (the co-pilot's first) takes the controls: their own
   Kestrel put where the pilot's was, flying as it flew, the rest sat on in it (`main.ts takeOverPlane`,
   `coopplanedrop.mjs`: 252 ms after the pilot's game closed, 2 m from it).
5. ✓ **`plane_enter` / `plane_exit` made in Blender** (`fight.py SET=plane` → `models/human/plane.glb`, 64 kB built):
   a foot on the step, a hand on the strut and the door frame, up and in; the door timed to it (`Seats.ts DOOR_TIMES`);
   the pilot's own way in and out too, by the door camera (`planedoor.mjs`).
6. ✓ **Fuel** — by power (8× real: ~35 min at cruise), two tanks, its needles, out → the engine quits → glide; refuelled
   free in a strip's yard (stopped within 45 m of its fuel).
7. ✓ **Lights** — nav red / green, the tail's white, the beacon's flash, lens glow and halos (one draw), the landing
   light's beam on the ground (auto at night below 400 m; L: auto / on / off), the panel's dials lit.
8. ✓ **Weather** — rain on the windscreen and windows (the cars' drops, ULTRA on a strong GPU), gusts (±15 %, ±45 % in
   rain), ridge lift and lee churn, carb ice in damp air (automatic heat but with aids OFF: H).
9. ✓ **Help to land** (FULL) — the guide box (the nearest strip's centre line and glide slope, its distance, ON PATH);
   each strip's slope its own (`Airstrips.glideSlope`: 3.5°, steeper to clear the hills — the three hemmed-in strips
   6.5–6.7°, "STEEP" on the box; a blocked way isn't offered); "Pull up" spoken (≤ 6 s to the ground, off the path).
   `planeland.mjs` flies all five ways in to a stop.
10. ✓ **The map while flying** — the track flown (amber) and the way to a strip down its centre line (violet).
11. ✓ **Repairs** — at a strip's yard, from the wheel (Q): priced per part (a bent leg 60 ◆, a lost one 160, a wing 220, the prop 260,
    the elevator 140, the airframe 900); R tows it to the nearest strip for the repair + 80 ◆.
12. ✓ **Gamepad** — the left stick the yoke, the bumpers the rudder, the triggers the power, B / LT at idle the brakes,
    the d-pad the flaps, Y the engine.
13. ✓ **Water** — a ditched plane floats ~20 s, then sinks; F swims the pilot to the nearest dry ground (≤ 400 m).
14. **Floats** (a seaplane on the lakes) — **decision**, later.

Also: the yoke a real ram's horn (`plane.py`); `prodcheck.mjs` runs on Windows; the plane's costs measured
(`abplane.mjs`, below).

## 3 · Decisions waiting on the user

| | question | today |
|---|---|---|
| plane | its name (KESTREL is a working name) and colours | Kestrel, white / red |
| plane | does flying over a place count as finding it? one flight found 2 places, +120 ◆ | it counts |
| plane | bought in the GARAGE (a HANGAR tab), its price, its home strip — or free to all | free, Stillwater Field |
| plane | who may fly another's plane: the owner only, or anyone | each flies their own; others ride |
| plane | the pilot dropping mid-air | the lowest seat aboard takes the controls (built) |
| plane | the mouse flying the plane (GTA V's way) or only looking | only looking |
| plane | repairs' prices (per part, 60–900 ◆; a tow 80 ◆), fuel (8× real, free at the yards); floats | as taken (§2) |
| server | the first region: India, Europe or the US | not rented |
| events | the numbers taken in round 2 (`NEXT_rest.md` "decisions") | as taken |

## 4 · The server's box (waits on the user renting it)
`NEXT_coop.md` §1: the 4-core / 8 GB box, `backend/deploy/` (never run on a box), the hour's load test from another
machine, `OVERHILL_ORIGINS` from CrazyGames' preview, one stranger over wss. **New with the plane**: its speed check
(`MAX_SPEED_PLANE` 130 m/s) and the plane's seats — `coopplane4.mjs` against the box once it's up.

## 5 · CrazyGames
Their QA against the real SDK (`platform.ts`), the lobby size (10) said on upload. The plane adds ~640 kB (PC model,
gzipped) / ~280 kB (phones) fetched after PLAY — check `scripts/harness/download.mjs` still meets the first-download
budget, and `prodcheck.mjs` for the new model path.

## 6 · Not built (from before — carried over)
- Claims in the outland (ground edits on the 8 m grid) — `NEXT_rest.md` §4.
- ~~The crew's survey and the four turn events' courses out in the outland~~ — DONE (the survey `f66edc5`; the courses
  2026-12-03, `EVENTS.md`: a climb and a knoll per outland region, a hide ground by every tower, the server calls one of
  the three nearest the room).
- The Wardens' secrets' rewards to carry away — a design choice (`NEXT_outland.md` §2).
- ~~The mires' depth and spray~~ — DONE 2026-12-03 (`NEXT_outland.md` §4).
- ~~Another player's car draws no dials; the garage's pictures show the factory colour; low range has no key~~ — DONE
  2026-12-03 (`NEXT_left.md`).
- Later: a second region, friend requests, spectating, an event's reward shown before it starts.

## 7 · The events played by people
Nobody has driven the numbers (race 170 m / 22 m, convoy 40 m / 20 s, the drop race's boxes …): a play-test each,
the specs changed, `node scripts/oth/events.mjs`, `cargo test`.

## 8 · Small things seen and left
- The canyon's rim: a sawtooth on the 8 m cliffs' tops — a finer grid near cliffs (`NEXT_ground.md`).
- The glade's ~0.2 ms at ULTRA; `events.mjs --check` warns HIDE has no ground by Lookout Peak and Ridge Lookout.
- Co-op's felled trees are by number — the cave's removal moved the numbers after it (no live server yet).
- 20 dead ends are lookouts, not joins (`roadjoin.ts MAX_CUT`).
- Car damage: CCD off while another car is within 10 m; a ram on a moving, turning car.
- The plane: its windscreen frame and the prop blur from inside could use a look by eye on a real screen; the
  right-hand rear seat climbs in through the front right door (the plane has no rear right door).

---

## What bites (the plane's, and the old ones still true)

- **`plane.py` runs from `frontend/`**: `blender -b --factory-startup --python scripts/oth/plane.py -- PREVIEW=<dir>`
  (~30 s, writes both glbs + previews). Its colours go into a BYTE colour layer: `paint()` encodes them sRGB — write raw
  linear and every colour comes out darker (the cabin was near black). The window line (`WIN0`) and the windscreen's bands
  (`skin_cuts`) are mirrored left / right by `band()` — an off-by-one there has bitten three times.
- **The plane's keys are caught on the window's capture phase** (`Plane.ts`): while flying, W S A D, the arrows, G B, Space,
  [ ], I, T, K never reach the game's own handlers. A new global key that should work in the plane must be left out of
  `mine`.
- **Harnesses**: don't press Escape (it opens the pause menu); after `foot()` wait ~7 s before moving the walker (the
  car-exit turn holds F); `__oth.boardPlane()` boards from anywhere — the real flow is `canBoard` within 2.6 m of the
  left door; land with `Plane.pilot` (a hook on the plane's own controls), not key taps.
- **Co-op harnesses want the server on :5280** (`cargo build --release`, `./target/release/overhill-server`); stop it
  after. A jump of > 40 m is flagged a teleport by the client — the server ignores an unflagged jump until enough time
  passes to explain it.
- **Every player has a plane** (each game's own, at their bay on Stillwater Field); the others see it flown, and parked
  once it has left its bay (§2.2).
- **The strips' approaches are steep** (6.5–6.7° at three of them — hills 1 km out): a harness approach on a made-up
  line flies into a hill; take a strip's way and slope from `Airstrips.glideSlope` / `touchdownOf` (`planeland.mjs`).
- **FULL aids steer the tailwheel by the yoke too** (A / D): a harness pilot on the ground holds the roll at 0 and
  steers by the pedals (`yaw` +: the nose right).
- **Every new harness**: CHROME / ANGLE from the platform (Windows: `chrome.exe`, d3d11), as `coopplanedrop.mjs`.
- From before: run harnesses against a preview build while editing (the dev server's reload kills them);
  `proto/events.json` is baked; `widen_gorges.mjs` after any outland bake, then `pack.mjs`, `events.mjs`, `cargo test`;
  test the grass with the glade (the default); no cave (the user's word); nothing stretched (the user's rule).
