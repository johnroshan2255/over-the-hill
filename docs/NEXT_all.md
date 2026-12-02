# NEXT — everything still to do, in order (plan, 2026-12-02, after the plane)

**Start here.** It gathers what's open from this week's hand-offs (`NEXT_rest.md`, `NEXT_ground.md`, `NEXT_coop.md`,
`PLANE.md`, `AIRSTRIPS.md`, `PLAN_phone_test.md`) into one list, in the order to do it. Each item: what, where in the
code, how it's checked, and whether it waits on the user. Those files keep the detail; this one says what's next.

## Where things stand (branch `companion`, pushed)

| commit | what |
|---|---|
| `539c052` | four bush airstrips in the outland's far corners (`AIRSTRIPS.md`) |
| `086ee46` | THE KESTREL: model (`plane.py`), flight model (`FlightSim.ts`, `npm run test:flight`), in the game (`Plane.ts`): F by its door, first / third person, crashes, co-op kind 7 |
| `617598c` | four in the plane: co-op passengers (seats 1–3), each player's plane in its own bay |

Checked headless only: `planetest.mjs` (solo take-off → landing → crash → reset), `coopplane.mjs` (2 players),
`coopplane4.mjs` (4 players), `cargo test` (incl. `four_in_the_plane`), `npm test`. **Nothing of the plane has been on a
phone or played by a person other than the user.**

---

## 1 · The phone — first, because it can undo everything else
The rule: 60 fps on a ₹15k phone at its tier. Nothing since 2026-11-30 has been on one.

1. **Run `PLAN_phone_test.md`** on the user's POCO over USB (adb is on the Mac: `~/Library/Android/sdk/platform-tools/adb`,
   USB debugging on): the drive, the outland woods' wait, the glade grass, the three-way paint, the hills.
2. **The plane on the phone** — new, never measured:
   - its cost per tier: `?plane=0` against the default, interleaved A/B (`abq.mjs`), at the strip and in flight over the
     outland (the plane streams the physics round itself when low — `physics.follow`);
   - the phone model (`kestrel.m.glb`, 6.4 k triangles, a 1024² paint image) at LOW / MEDIUM;
   - the touch flying by thumb: the stick as the yoke, POWER / SLOW, the flap pads, GET OUT (`cooptouch.mjs` sizes them,
     nobody has thumbed them);
   - first person in the cabin at the phone's resolution (the dials' ticks legible?).
3. **Nine other cars in view** at CPU ×4 (`coopcost.mjs` draws one) — on the PC, or a harness faking nine remotes.
4. **Car damage on a phone** (`NEXT_damage.md`).

Pass: 60 fps held (≤ 2 % of frames over 20 ms) in each; anything over → `PERF.md`'s rules (picture-identical first).

## 2 · Finish the plane (the user's next asks are likely here)

In order of what a player notices:

1. **Flight aids in SETTINGS › PLAY** (FULL / STANDARD / OFF) — today only `?flightaids=`. `settings.ts` + the menu
   (`ui/Menu.ts`), read in `main.ts` into `plane.aids`. Small.
2. **Landed planes seen by the others** — only a *flown* plane is on the wire; once its pilot is out it vanishes for
   everyone else. A second pose slot for "my plane, parked" (slot 3 is free: `pose.ts` slots are 2 bits; the server's
   `Entity::parse` refuses `slot > 2` → 3), drawn by `Remotes.ts` with `remotePlane.make`. Wire change → `cargo test
   --test golden`, `npm run test:wire`. Medium.
3. **The plane's damage on the wire** — the others see it whole: bent legs, a torn wing, a bent prop, the wreck. A small
   `pdmg` event (the parts' states, a few bits) like the cars' `dent`; the copy (`Plane.copy`) shows the swapped pieces.
   Medium.
4. **The pilot dropping mid-air** (PLANE.md §9.3): today the passengers are put down on the ground below. Options for the
   user: (a) the co-pilot (seat 1) takes the controls — the plane's sim moves to their game; (b) it flies on, glides
   down, crashes; (c) as now. **Decision.**
5. **Getting in looks floaty** — passengers use the car's climb-in clip (`car_enter`), the cabin floor is ~0.9 m up: they
   rise into the seat. A `plane_enter` / `plane_exit` pair made in Blender (`scripts/oth/fight.py`, the user wants moves
   made there, not Mixamo) — one foot on the step, a hand on the strut. Medium.
6. **Fuel** (PLANE.md §4.3): burn by power (13 gal/h at 75 %), the two tank needles, out → the engine quits → glide;
   refuel at a strip's fuel drums (AirstripKit has them). Small–medium.
7. **Lights at night**: nav (red / green), the beacon's flash, the landing light's beam on the ground, the panel's glow
   (the lamps are in the model: `lamp_*`; the world's `uLamps`). Small.
8. **Weather** (§8): rain on the windscreen (the cars' drops), gusts and turbulence near ridges (a noise on
   `env.wind`), crosswind on the strips (the world's wind is steady 2.4 m/s), carb ice (OFF aids only). Medium.
9. **Help to land** (FULL aids): a glide-path marker on the HUD for the nearest strip, "PULL UP" spoken. Small.
10. **The map while flying**: the plane's track; the GPS ends on a strip's centre line (§6). Small.
11. **Repairs**: today R gives a new plane at the nearest strip. A repair at the strips' hangars (the cars' kit / shop
    rules, ◆). **Decision** (price).
12. **Gamepad**: sticks, triggers for the power. Small.
13. **Water**: a ditched plane floats ~20 s and sinks; the pilot swims out (does the character swim? check). Small.
14. **Floats** (a seaplane on the lakes) — **decision**, later.

## 3 · Decisions waiting on the user

| | question | today |
|---|---|---|
| plane | its name (KESTREL is a working name) and colours | Kestrel, white / red |
| plane | does flying over a place count as finding it? one flight found 2 places, +120 ◆ | it counts |
| plane | bought in the GARAGE (a HANGAR tab), its price, its home strip — or free to all | free, Stillwater Field |
| plane | who may fly another's plane: the owner only, or anyone | each flies their own; others ride |
| plane | the pilot dropping mid-air (§2.4 above) | passengers put down below |
| plane | the mouse flying the plane (GTA V's way) or only looking | only looking |
| plane | repairs' price; floats | — |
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
- The crew's survey and the four turn events' courses out in the outland.
- The Wardens' secrets' rewards to carry away — a design choice (`NEXT_outland.md` §2).
- The mires' depth and spray (`NEXT_outland.md` §4).
- Another player's car draws no dials; the garage's pictures show the factory colour; low range has no key.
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
- The plane: its windscreen frame and the prop blur from inside could use a look by eye on a real screen; the yoke
  horns are plain boxes; the right-hand rear seat climbs in through the front right door.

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
- **Every player has a plane** (each game's own, at their bay on Stillwater Field); the others see it only while it's
  flown (§2.2).
- From before: run harnesses against a preview build while editing (the dev server's reload kills them);
  `proto/events.json` is baked; `widen_gorges.mjs` after any outland bake, then `pack.mjs`, `events.mjs`, `cargo test`;
  test the grass with the glade (the default); no cave (the user's word); nothing stretched (the user's rule).
