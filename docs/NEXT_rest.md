# NEXT — what's left, all of it (hand-off, 2026-12-01)

Everything still open across the hand-offs, in one place and in order, as of commit b960282 (`companion`, pushed).
Each item points to where its detail lives. Done today and not repeated here: drop races, the whole map's frame
rate, continuous water, the dead ends joined, the far ranges, rock clutter, the road gates — `docs/NEXT_races.md`.

## State at hand-off

- **Frame rate:** the whole map toured at a phone's CPU ×4 on a production build — 185 km, 99 frames over 70 ms
  (0.03 %), nothing that repeats in one place (`NEXT_races.md` Part 3, "The final tour"). Driving's middle frame:
  ~16 ms on the outland's roads, ~21 ms in the valley.
- **Checks, last run:** `npm test` all passed, wire 153/153, `cargo test` all passed, `events.mjs --check` up to
  date; coopevent 69/69, coopdrop 46/46, coopsession 32/32, coopsurvey 31/31; watercheck 0 hidden, all 29 falls
  fed; roadcheck 8 of 28 dead ends joined, 20 lookouts.
- **Running for the user:** vite on :5200, the co-op server on :5280 (`backend/target/debug/overhill-server`,
  `OVERHILL_ADDR=127.0.0.1:5280 OVERHILL_DB=../.play/game.db OVERHILL_MAPS=../frontend/public/oth`).

## 1 · Phones (nothing of the last two weeks has been on one)

The rule is 60 fps on a ₹15k phone; everything below is measured on the PC with the CPU slowed, not on a device.
- **Play it on a real phone**: the drive, the outland woods' wait as they're placed after you start
  (`World.outlandJob`; if it shows: a bigger budget while in the box, or the job in a worker — `NEXT_races.md`
  Part 1, Left 2).
- **Co-op's screens by touch**: the SAY panel, the event and drop-race cards (Accept / Decline), ONLINE's kick and
  report — sized for `body.touch`, never looked at on a device (`NEXT_coop.md` §2).
- **Nine other cars in view**: `coopcost.mjs` at CPU ×4 against the drive's 44 ms frame; the draws first
  (`PLAN_perf_drive.md` §7).
- **Car damage on a phone**: a blow's pass over the shell, his car's body made, a chase on your bumper
  (`NEXT_damage.md` §2.1).

## 2 · The server's box (the user has to rent it — region not chosen)

`NEXT_coop.md` §1, step by step: rent the 4-core / 8 GB box, `backend/deploy/` (written, never run on a box), the
hour's load test from another machine, `OVERHILL_ORIGINS` from CrazyGames' preview, one real stranger over wss.

## 3 · The outland on the server

The server's ground is the 4 km box (`backend/src/map.rs`). Out in the outland: felling is off, claims are refused,
the crew's survey cells don't reach, event and drop-race courses are the valley's only — and the outland is where
the long open roads are. Needs the far grid on the server (`NEXT_races.md` Part 1, Left 1; decision 4 there).

## 4 · CrazyGames

Their QA against the real SDK (only its documented shape is used — `platform.ts`); the lobby size (10) said on
upload (`NEXT_coop.md` §3).

## 5 · Not built yet

- **Roof racks and light bars** (event rewards): models in Blender (`scripts/oth/carkit.py`), fitted car by car,
  the bar lit as `Lamps.ts` lights lamps; the account side is ready (`NEXT_coop.md` §4).
- **CONVOY** as a fifth event (`NEXT_coop.md`, decision 3).
- **A door torn off** when open in a blow (`NEXT_damage.md` §2.5).
- Later: a second region's server and a lobby, friend requests, spectating, an event's reward shown before it starts
  (`NEXT_coop.md` §6).

## 6 · The events played by people

Nobody has driven the numbers: 170 m between checkpoints, four minutes, a 22 m ring, king of the hill's knoll, 450 m
to hide in, the drop race's boxes every ~150 m. Play-test each, change the specs, `node scripts/oth/events.mjs`
(`NEXT_coop.md` §5). Ridge Lookout has no race (its roads come from outside the box).

## 7 · Small things seen and left

- **Skyfall's sheet** has the outland's coarse cliff (8 m grid) poking through it in two teeth, seen from the canyon
  floor — there before today's tarn (`?beds=0`). `Falls.ts`' clearance reads the face too coarsely out there.
- **The tarn's shader cost** (a ninth `lakeOne` in the ground's and grass's shaders) — not measured on its own.
- **20 dead ends are lookouts**, not joins: cliffs, or more than 10 m of cut. A bigger cut: `roadjoin.ts MAX_CUT`.
- **Car damage:** your car's CCD off while his is within 10 m — wants a fast drive over rough ground with him on
  your tail; a ram on a moving, turning car can land a hand's breadth inside a corner (`NEXT_damage.md` §2.2–2.3).
- **The outland's rewards, the mires' depth and spray, a real window on the phone** (`NEXT_outland.md`).
- **The garage** stopped mid-way: per-car paint, working cockpits, the cars' pictures (`NEXT_garage.md`).

## 8 · Harnesses that fail now and then (the checks, not the game)

- **coopsurvey** failed once in five: Ravi's note 17.5 % against Asha's 17.7 %. Not reproduced; it now prints the
  cells she has and he lacks — read that line if it fails again.
- **coopsession**'s "B stands by the car" (the driver's car rolls on as the passenger gets out).
- **coopstrangers**' draining restart and `tests/flow.rs ready_for_strangers`' close reason: Windows' socket close,
  can't be checked here — check on the Linux box (§2).

## 9 · The user's open decisions

- **The first server's region:** India, Europe or the US (`NEXT_coop.md`, decision 2).
- **Taken meanwhile, each one line to change:** the event money (40 ◆ each + 120/60/30), drop-race pay (300/100/50
  + 25 a finisher), the drop clock (6–10 min beside RACE TO THE TOWER), quick phrases only among strangers, events
  on by default, cars brought to the start GTA's way (`NEXT_coop.md` and `NEXT_races.md` Part 2).

## What bites (the ones that catch people)

- **Measure with the machine free**: the user's open game doubles every frame; long tours on a prod preview
  (`npx vite build && npx vite preview --port 4174`), not the dev server — its hot reload kills them.
- **`proto/events.json` is baked**: a trail, shop or tower moved → `node scripts/oth/events.mjs` (`--check`), then
  `cargo test`.
- **A harness that moves cars must move them as a car could** (≤ 90 m/s, or > 40 m: a teleport) — the server
  ignores the rest.
- **The falls' tarns are made at load** (`mapPrep.tarnsOf`, `?beds=0` off): an outland fall added to `wilds.py` gets
  one; there are nine lake slots in the ground's shader and all are used.
