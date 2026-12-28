# THE REST OF THE WORK — in order (2026-12-10, night; committed with the CrazyGames upload)

START HERE — the newest is §0000000000000000000000000000000000 (2026-12-22, night: THE WINDOWS CHECK — the download still under 20 MB on a slow machine, no fullscreen button in another site's page, the chat filter's gaps, THE MULTIPLAYER SCREEN as three cards, THE LOADING SCREEN a ridge the truck climbs, with jokes), then §000000000000000000000000000000000 (2026-12-22, evening: THE DOWNLOAD UNDER 20 MB), then §00000000000000000000000000000000 (the afternoon: THE FIRST SECONDS SMOOTH, every event played), then §0000000000000000000000000000000 (the load in about 5 s), then §000000000000000000000000000000 below (2026-12-22: THE WHOLE GAME PLAYED THROUGH, solo and co-op, every harness, the fixes, the CrazyGames zip again). Before it §00000000000000000000000000000 (2026-12-21: THE SNOWLAND AT LONG MERE, steps 1–3 of docs/PLAN_snowland.md — and later that day, NOT committed, step 4: the air, the snowfall, BLIZZARDS; the start's trial snow patch removed — snow on the ground, grass, trees, rocks, ruins and the map, no frame cost; the tyre marks gone from every road's paint; what's left, steps 4–9, and the user's open decisions; committed, the client NOT deployed). Before it §0000000000000000000000000000 (2026-12-16: the day's work — BUGS_1215 §3 DRIVE ANOTHER PLAYER'S CAR, the heights' mist, GTA's race checkpoints, all on the box; then THE EVENTS PLAYED AS PEOPLE PLAY THEM — `eventplay.mjs`, the logic fixed — and the monitor's hitches, committed, the client NOT deployed). Before it §000000000000000000000000000 (2026-12-15, afternoon, committed 88d2124, on the box: the REPAIR / PETROL buttons and their choices, Hank's cap and shirt, the hired pilot solo and co-op behind `?pilot=1` — a wire change, the server first). Before it §00000000000000000000000000 (2026-12-15: THE DAMPERS FIRMER — every car's, for the bob along the roads at 55–90 km/h: `spec.ts CLASS_DEFAULTS`, `bounceroads.mjs`; committed c84c97a, on the box). Before it §0000000000000000000000000 (2026-12-15: CO-OP — EVERYONE SET DOWN ON FREE GROUND, anywhere on the map: `freeSpot.ts`, `spotmap.mjs`, `coophost.mjs`; committed 98d1601, on the box). Before it §000000000000000000000000 (2026-12-15, night: THE FIRST GAME'S TUTORIAL, Genshin's way — a new solo game starts under FORK LOOKOUT; Hank teaches driving, a crate, the wheel, CALL HANK, the winch, the climb and TELEPORT; co-op: only the host surveys). Before it §00000000000000000000000 (2026-12-14, evening: the client ON THE BOX, the offer card clear of GET OUT on phones to 480 px tall, `prodcheck` on a production build, `coopwet` diagnosed — the tow car hung up, not the line). Before it §0000000000000000000000 (2026-12-14 → 15: IN A SESSION THE MAP IS THE HOST'S — seeing it never makes it yours; WHAT THE MONITOR SHOWED — a car's bake cut at its steps, Quality AUTO by the phone's GPU). Before it §000000000000000000000 (2026-12-14, late: A SEAT AT EVERY CAMP AND LOOKOUT, TWO TO A BENCH; ONE PROGRESS, SOLO AND CO-OP). Before it §00000000000000000000 (2026-12-14, night: THE CARS AT 55–90 km/h — each its own, the dial × 1.6). Before it §0000000000000000000 (2026-12-14, evening: THE ROTATE SCREEN — a phone held upright sees it first, mandatory). Before it §000000000000000000 (2026-12-14, afternoon: THE CARS QUICKER, HELD DOWN A HILL — 32–42 km/h stock, 56 the cap, the limiter's hold on a slope). Before it §00000000000000000 (2026-12-14, midday: THE BENCHES AND THE SPEEDS CHECKED — every seat sat on and left; what was wrong and fixed). Before it §0000000000000000 (2026-12-14, early: THE LAST FREEZES, SIT AND REST ON A BENCH, 4 GB RAM again). Before it §000000000000000 (2026-12-14: EVERY PLAYER A WRECKER, the others' wheels steered the right way). Before it §00000000000000 (2026-12-14: THE CARS SLOWED, Over the Hill's way). Before it §0000000000000 (2026-12-14: co-op fixes from playing with a friend). Earlier: §00000000 (2026-12-13: the wetlands' REAL WATER in dug basins, trees on their islands, 4 GB Chromebooks — the RAM, no leak, the CPU's frame; every solo and co-op harness run; not committed). Before it §0000000 (2026-12-12 → 13: CALL HANK and no garage in the menus, THE WETLANDS — built, checked, not committed). Before it §000000 (2026-12-12: docs/PLAN_fuel_chute.md BUILT — the co-op door clips, nobody
vanishing, the events at random, rain on dirt only, PETROL, the PARACHUTE; solo and co-op; every harness run). Before it
§00000 (2026-12-11, night, on the Windows laptop: §0000's LEFT list worked through —
the co-op suite, a push bug at 144 Hz fixed, the production build). Before it §0000 (2026-12-11, evening: cars ram and
push each other — built, checked, committed 8a85b5f and pushed). Everything through 2026-12-10 is committed on `outland-handbaked`, with the CrazyGames upload in
`release/crazygames/` (the game's zip, three covers, two preview videos, `SUBMISSION.md` — the combined zip is NOT in
git: over GitHub's 100 MB, rebuild it with `zip -0` from those files). How it was made and checked: docs/CRAZYGAMES.md,
its last section (`promo.mjs` on a virtual clock, `promocut.py`, `cgzip.mjs`, `cgdownload.mjs`, `cgsizes.mjs`).

## 000000000000000000000000000000000000 · A SHORT START, HANK AT HALF DAMAGE, KEYS WHEN NEEDED (2026-12-28, on the Mac — NOT committed, NOT deployed)

CrazyGames' first numbers (13 / 20: 4 min 27 s a play, 2.1 % back the next day, 71 % play a minute and 9 % ten) and the user's word.

- **The first game** (`Tutorial.ts`): the crate, the tower, the map — no cards, no Hank, wheel, winch or teleport lesson. W A S D
  only for someone who hasn't moved for 4 s. The rescue (R) on its drives, the three cars and the 7-day bonus as they were.
- **Damage** (`main.ts` dcDraw): any damage — a spanner top right (5: pay, a kit); from 50 % (`DMG_CALL_AT`, `?dmgcall=`) the whole panel,
  opened by itself once, CALL HANK first (the garage's GPS within 500 m of one). The wheel's CALL HANK by the same mark, or stranded, or
  petrol at 15 %. The panel drops under a race's / event's card on a PC (it lay on ACCEPT).
- **Hints** (`Hints.ts`, `oth.hints`): the pedal held 5 s and going nowhere — E, the winch (a tree within 22 m), else R; over on its side — R.
- **Solo races** (`SoloRace.ts`): the next 3–5 min after the last (was 12–20); a returning player's first at 1½–3 min.
- Checked in a real browser, by keys: the first game whole, the damage at 3 / 45 / 49 / 51 %, Hank called, the hint, the first race; every
  `test:*`. OPEN: co-op, a real phone, the frame rate; the harnesses that close the old cards (`tutorial.mjs`, `firstten.mjs`,
  `startpick.mjs`, `cratepast.mjs`) don't fit the short start yet.

## 00000000000000000000000000000000000 · A FIRST VISIT UNDER ~20 s, NO REAL-BRAND CARS IN THE BUILD (2026-12-23, on the Windows laptop — NOT committed, NOT deployed; the CrazyGames folder and zips made from it)

- **A first visit on Windows Chrome 54–60 s → 17–21 s** (docs/PERF.md, 2026-12-23): `PackBake.ts`, `earlyShaders.ts`,
  `heightsAt`. Direct3D only; Macs and phones run what they ran. Over 20 s still on a 4× slower CPU (21 s).
- **The Mercedes G500 and the BMW E30 not shipped** (`vite.config.ts shelvedCars`): the G500's author was never confirmed. Kept
  in the repo and in `build:test` (`?car=g500`).
- Checked: `packbake`, `titleload`, `cgzip` (on the live server), `cgdownload` (19.01 MB), `prodcheck` (every car), `coopmenu`,
  the unit tests.
- Left: commit, push, the client on the box; a friend's 15–20 min unaided; a first visit on another Windows PC.

**Later that day — progress saved with the player's CrazyGames account** (their Data module, `src/store.ts`; NOT committed): what, how
and its checks in docs/CRAZYGAMES.md's last entry. Open: a real signed-in account, in their Preview tool.

## 0000000000000000000000000000000000 · THE WINDOWS CHECK: THE DOWNLOAD, FULL SCREEN, THE CHAT FILTER (2026-12-22, night, on the Windows laptop — committed, pushed to `main`, the client and the server on the box)

- **THE MULTIPLAYER SCREEN: THREE CARDS, A BIG BUTTON EACH** (the user: "my friend asked which button should be clicked"; "responsive for
  mobiles as well"): it was a table — the name's row lit, only the code's JOIN looking like a button. Now PLAY WITH ANYONE (QUICK
  JOIN, picked at the start), PLAY WITH FRIENDS (HOST A GAME), JOIN A FRIEND (the code, JOIN faint till six are typed), the name a
  line on top, a BACK by the title, PLAY on each of your games (`Menu.coop`, `menu.css .oh-mp`). On a phone: buttons ≥ 44 px, no
  keys' row, the notch kept clear; the keyboard up — the code box and JOIN stay in sight, and its own Enter joins (it comes
  with no `code`: nothing happened before). `mpscreen.mjs`: ten sizes, 568×320 to 1366×768.
- **THE LOADING SCREEN MADE THE GAME'S OWN** (the user: "not suited for our game … under the loader we use technical terms, change that
  to something funny too"): the blurred valley, toy car and round green bar gone. The title's painting stays (`titleArt.ts`), a black
  RIDGE across its foot with pines and a lookout tower, the title's orange off-roader climbing it as the game loads, the ridge
  amber behind it (`loader.ts`, `loader.css`). Under it one of 20 jokes, a new one every 3.2 s ("Kicking the tyres. They kicked
  back"), four of their own while the garage is waited for; a failure is still shown word for word. The % fell from 93 back to 8
  at the last step of a load (`main.ts feedBar`: a status with no number) — it stays now. `loadercheck.mjs`. And the title's list
  took keys under the loader since 2026-12-20 (it asked for the old loader's class) — fixed.
- **BOTH ON A TURNED PHONE** (the user: "in mobile check in rotated screen also"): `turned.mjs` — two phones and a tablet turned upright
  ↔ sideways while each screen shows, the notch left and right: nothing cut, the ROTATE screen over them upright, on a tablet
  (which has none) the ridge across the painting's foot.
- **OPEN — GARAGE PRESSED AGAIN ON THE TITLE, EARLY IN A FIRST VISIT: the picture stands still 17–41 s** on this laptop (`titleload.mjs`,
  a new browser profile each run; the build of 5fb7062 41 s, today's 17–18 s — not today's work). The page's own thread runs all
  along (its longest gap 51 ms): the GPU's side is busy, by the look of it the shaders of the world's warm-up — not proved.
- **THE SERVER FOR THE LAUNCH** (the user: "make backend production ready"): gone over on the box — the firewall, keys only, the sandbox, the
  nightly copies (last night's opened, whole, the live one's rows in it) were right. Mended: four advisories in its crates
  (serde_json, url — `cargo audit` clean, 61 crates up); systemd gave up after 5 crashes in 10 s and would have left it DOWN
  (`StartLimitIntervalSec=0`), Caddy had no Restart= at all (`setup.sh`, a drop-in). 1 000 bots in 250 rooms: nobody dropped,
  round trip p50 6 ms, p99 19; `udpcheck.mjs` and `coopmenu.mjs` all good on the new crates. OPEN, the user's: the copies live on
  the box alone; nobody is told when it's down (an outside watcher); the address is sslip.io's, a free name of someone else's —
  a domain of our own before the game is out in builds that name it; `OVERHILL_ORIGINS` after their Preview.
- **CHECKED**: tsc, `npm test`, `cargo test`; `coopall` the private and the public session side by side (`GAME_PORT`, a preview each):
  every event passes, no panic. The first run's races failed — the machine had stalled for hours in the middle of them —
  and passed 4 of 4 again alone. The harness: every missed gate set down in again (four were not enough), "To the tower's
  foot" taken as the second's card. `prodcheck`: 22 vehicles, the bike, on foot.
- **THE DOWNLOAD WAS 20.40 MB HERE**, not 19.64: the wind's and the forest's beds waited 5 s from when the SOUND's graph is
  made, and since 1e6d369 that is in the load (`Audio.prepare`) — a slower machine fetched them before `gameplayStart`. They and
  the announcer's lines now wait for the player's being in (`later.ts onceIn`): 19.64 MB, desk and phone, two browsers at
  once; heard 5 s into play as before.
- **NO FULLSCREEN BUTTON OF OURS IN ANOTHER SITE'S PAGE** (the user: "make sure fullscreen is off"): it went only once
  CrazyGames' SDK had answered — an ad blocker, and it showed. `platform.ts embedded()`: framed, or at a crazygames address, none.
  `cgzip.mjs` checks it, their SDK blocked too. On the box's own page the button stays.
- **THE CHAT'S `***`** (the user): on the server since 2026-11-30 (`filter.rs`); its gaps closed — a word spelt out beside another bad
  one, plurals and common runs, unseen characters, "FÜCK", look-alike letters. It works once the server is deployed.
- The client ON THE BOX: `index-_5WHlRs6.js` (`web.old`: `index-wIldU_lK.js`, the same day's without these fixes), its 319 files the
  tested build's by checksum; NOT played there — the line from the laptop lost 20 % of its packets, `prodcheck` timed out: run it.
- The CrazyGames zips made again from this build; `cgzip.mjs` against the box ALL PASS.
- OPEN: THE FIRST SECONDS at CPU ×4 on this laptop: 10–30 fps (`firstlook.mjs`, a new game; the Mac 33–60), the
  afternoon's build the same (165–177 frames in 8 s against 167–168) — a real Chromebook says which is right.

## 000000000000000000000000000000000 · THE DOWNLOAD UNDER 20 MB (2026-12-22, evening, on the Mac — committed, pushed; the CrazyGames zip made from it; NOT on the box)

The user: "can we make it under 20?" — CrazyGames' limit for their mobile homepage, counted to the first `gameplayStart`.
**28.2 → 19.64 MB** (`cgdownload.mjs`, a new game, a desk and a phone the same). The limit is 20: ~0.36 MB to spare — a new
file asked for before play goes through `later.ts` or is measured.

THE OPENING FILM stays OFF for players, every device (`features.ts FILM_ON` — the user again: "after loading they must
start play, not play a video"). `?intro=1` is a test's switch only: it adds 5 MB, don't measure with it.

| what | saved |
|---|---|
| the ways' atlas made on the player's machine, by two workers beside the map's (`mapSide.worker.ts`, `mapPrep.ts sideWorkers`; the segment search ~⅓ quicker) | 2.9 MB |
| the houses' near models (drawn within 70 m) fetched once the player's in, or within 200 m of one (`Buildings.ts loadNear`; `scripts/oth/splitplaces.mjs` cuts places.glb) | 2.4 |
| the map's grids by a coder of their own (`gridCode.ts`, exact) | 1.1 |
| trees, bushes, small things to a millimetre (`ready.ts putRows`, `shortNumbers`) | 1.1 |
| the plane's paint (`scripts/oth/planepaint.mjs`), the garage's view outdoors, the character's relief, the sitting clips: once the player's in (`later.ts onceIn`); the Draco decoder packed | 1.2 |

AFTER A REBUILD IN BLENDER: `places.py` → `node scripts/oth/splitplaces.mjs`; `plane.py` → `node scripts/oth/planepaint.mjs` (a
Mac: `sips`). The game reads the cut files, not the whole ones; `--check` says if they're stale.

CHECKED: `ready.mjs` (the file reads back to the same bits), `placedcheck` (the ground to the bit, the trees within 1 mm), `npm test`,
the pictures of a cabin, a ruin and the plane beside the build before; `menucheck` 17, `garagetest` 18, `benchtest` 9, `planetest` no error; co-op (`coopall`) still
running at this commit: 53 passed, none failed; `cgzip.mjs`
against the box ALL PASS. THE LOAD at CPU ×4 (`loadtime.mjs`, three runs each, side by side): a first visit 5.1–5.4 s before,
5.1 now; returning 4.8 → 4.9–5.2 (the grids' own coder reads slower than gzip). THE FIRST SECONDS (`firstlook`): 42 / 56 fps new,
33–39 / 50–53 continuing, ALL PASS — run before the last change to the workers, which touches the loading only.

LEFT: a real Chromebook and phone (`CPU=4` doesn't slow the workers, and they do more now); if it must be smaller still: the
ruins' plan 1.4 MB, the cars' meshes ~0.2 each.

## 00000000000000000000000000000000 · THE FIRST SECONDS SMOOTH, EVERY EVENT PLAYED (2026-12-22, afternoon, on the Mac — committed, pushed; the CrazyGames zip made from it; NOT on the box: the user puts it on CrazyGames)

The user: "play the game in headless and check any fps drops and all, and fix all, and play all the events and all map
unlocking"; "make sure when user get to see the game after loading, it must be smooth".

- **THE FIRST SECONDS**: 14 / 19 fps in the first two seconds at CPU ×4 → 33 / 52, no frame over 67 ms (`firstlook.mjs`); what,
  the numbers: docs/PERF.md's last section. THE MAP OPENED in the first seconds: a 4.5 s freeze → 60 ms.
- **THE WHOLE MAP UNLOCKED**: `explore` 17, `climbout` 70, `mapfog` 8. SOLO: `newgame` 14, `solorace` 22, `callcar` 15,
  `chutetest` 26, `fueltest` 18, `dmgcall` 31, `cratecheck` 21, `planeland` 25, `hanktest` 39, `menucheck` 17.
- **THE EVENTS**: `coopall` 286 (every event, private and public); DRIVEN AS PEOPLE PLAY THEM (`eventplay.mjs`, a part a
  process: `PARTS=hide` …): race, climb, king, hide, convoy, drop and the solo race.
- CO-OP besides: `coopdrop` 47, `racegate` 5, `coopevent` 93, `coopmap` 23, `coopsurvey` 32, `coopplane4` 8, `coophill` 14,
  `coopsession` 32, `coopborrow` (it needs the dev server). No server panic.
- **THE ROADS DRIVEN** (`waytour.mjs`, CPU ×4, 30 m/s): all 68 tracks, and the outland's roads 0–49 with a spread of the
  others — not all 274. Frames 17 ms, p95 22–24. MEASURE ONE THING AT A TIME: two tours beside a co-op room showed
  150 drops on tracks that have none alone. By the rock ledges (roads 6, 43, 48) the height's lookup answers by a 32 m
  cell first (`ocrop.ts ledgeAt`, the same answers at 3 M points).
- `eventplay.mjs` itself had drifted: its driver never braked (`footBrake` is the pedal; `brake` alone coasts — 52 m from
  40 km/h, out of the ring again: "not enough players"); a part that never ran passed in silence (`runs`); players left up the
  race's tower; a crash left four browsers running, and seven of those filled the machine's memory and spoiled hours of
  runs — it closes them now, and `coopsuite.sh`'s time limit on macOS does too.
- LEFT: a real phone and Chromebook; the download 27.2 MB (CrazyGames' mobile homepage wants 20).

## 0000000000000000000000000000000 · THE LOAD IN ABOUT 5 SECONDS ON A SLOW CPU (2026-12-22, on the Mac — committed 2c74d2c, pushed (`soft-cars`, `main`), the client DEPLOYED to the box; `web.old` the one before)

What, the numbers, the switches: docs/PERF.md's last section. LEFT: a real Chromebook; the download (27.2 MB, was 20.8 —
CrazyGames' mobile homepage wants 20; `kestrel.glb`, 0.75 MB, could come after play); the CrazyGames zip made again.

## 000000000000000000000000000000 · THE WHOLE GAME PLAYED THROUGH, SOLO AND CO-OP, BEFORE CRAZYGAMES (2026-12-22, night, on the Windows laptop)

The user: "play the whole game and complete all, unlock all and play in coop … make sure no crash … fly the plane with
others … check all the issues and fix all … production ready for crazygames … then make the zip file".

### What was played (each against a fresh server — `coopsuite.sh`)

- SOLO: `explore` 17, `climbout` 70 (all ten outland towers climbed, the whole map unlocked), `planeland` 25 (all four
  strips, both ways, landed whole and stopped on the strip), `chutetest` 26, `fueltest` 18, `hanktest` 39, `garagetest`
  18, `newgame` 14, `savecheck` 20, `menucheck` 17, `cratecheck` 21, `dmgcall` 31, `callcar` 15, `wreckertest` 37,
  `mapfog` 8, `solorace` 21 / 1 (below) — no page errors in any.
- CO-OP: `coopsession` 32, the plane WITH OTHERS — `coopplane` 3, `coopplane4` 8 (four aboard), `coopplanedrop` 8 (the
  pilot drops mid-air, another takes it), `coopchute` 20; `racegate` 5, `coopdrop` 47, `coopfuel` 8, `coopgarage` 17,
  `coopborrow` 100, `coophank` 28, `coopwrecker` 29, `coopevent` 93, `coopall` 286 (every event, private and public);
  `coophost` 29 / 1 (below). No server panic in any.
- THE PRODUCTION BUILD (`build:test` + `prodcheck.mjs`): all 22 vehicles, the bike and on foot loaded clean.
- `npx tsc`, `npm test`, `cargo test` (85 + flow + golden) clean.

### Fixed

- **A CONVOY ENDING AT A GARAGE pulled your car INTO the garage** (`coopall`: after "Northfork Repairs" the car stayed
  held, the next event's offer couldn't be taken): `main.ts garageWatch` — no garage while a solo race or an event you're
  in runs (past its call): a toast says to drive back on once it's over. `__oth.carHolds` for the harnesses.
- **AN EVENT CALLED FAR AWAY was called off before anyone got there** (`backend/src/events.rs`): a turn's call is the
  minute PLUS THE DRIVE — past 400 m, a second for every 9 m to the start, up to 4 min more (`call_more`); the room's own
  pick prefers kinds with a course within 1.5 km (a drop race always qualifies). The event message carries the time
  left, so every game's clock shows it; the wire unchanged. docs/EVENTS.md. `cargo test` (a new test).
- Harnesses brought up to date with the game: `newgame` (the start under Fork Lookout at 09:00 — the tutorial's, be68824;
  its helper the tutorial's card), `garagetest` (drives in slowly — over 25 km/h the garage says slow down),
  `coopevent` (the clock m:ss, a longer call waited out, the race card's "To the tower's foot", diagnostics in §6 / §7).

### On the box and in the zip

- 3429e4a pushed to `main`: the server by the pipeline (on the box 23:32 UTC), then the client (`index-DP3nzgeo.js`, the one
  before as `web.old`); `prodcheck.mjs` against the box clean. `release/crazygames/beyond-the-ridge-game.zip` made again
  from this build (309 files, 82.2 MB; the valley's `tech*.bin` kept), `cgzip.mjs` against the box: ALL PASS; the
  combined zip (162.8 MB, not in git) made again. The video, covers and screenshots unchanged.

### Also in git (the last commit of the night — the user: "commit and push all")

- The scratch harnesses of the last days, `frontend/scripts/harness/_*.mjs` (one-off probes: the snow's cost and fill,
  the shader link times, the load's steps, the start's shot, the walkers, `_hidering.mjs` — three cars at Lookout Peak's
  hide start stay put, 0.2 m, on its 12° slope), kept as they were; not part of any suite.
- `frontend/roadfix/` — the road paint fix's before / after shots (grass, rock; ULTRA and LOW), ~63 MB of PNGs.

### Open

- `solorace`: the harness's autopilot crawled at 12–16 km/h up a hilly road and was 22 m short at the bell (the race asks
  23 km/h on average — a player makes it); the bot, not the game.
- `coophost`: four arriving AT ONCE — the host set down 13 m off the start (the others fine); cosmetic, not fixed.
- `coopevent` §6 failed once (a seeker not an entrant of hide & seek), passed on the next run with diagnostics — watch it.
- `planetest` (the older by-hand landing) wrecked banked 46° at Stillwater once; `planeland`'s landings all whole and
  `stripflat.mjs` flat (≤ 2.1 cm) — the bot's line, not the strip.

## 00000000000000000000000000000 · THE SNOWLAND AT LONG MERE, STEPS 1–3; NO TYRE MARKS ON THE ROADS (2026-12-21, on the Mac — committed, pushed; the client NOT deployed)

Between 2026-12-17 and today, in their own docs (not repeated here): the lake country's plan (docs/PLAN_lakeland.md, not
started), the ways (docs/WAYS.md), the roads re-routed (docs/REROUTE.md), the grey bank (docs/LOOK.md), real headlights
(docs/LAMPS.md), SNOW ON THE CAR as a deposit, the grooves and the wipers (docs/SNOW.md — 4491284, 824498f, 2ed170d, those
on the box).

### Done today

- **The snowland — docs/PLAN_snowland.md, its §9 steps 1–3** (the user: "lowland with some hills … almost twice the
  claymud area", "when I almost reach the snow place some snow fall … snow on the ground and on trees and rocks"):
  - `src/oth/snowland.ts` — Long Mere's basin in the outland west of the valley, a 16-point outline (~6.1 km²) and a
    ~420 m fringe; `snowCover(x, z)` 0…1 and `snowOutside` on the CPU, the same in GLSL (`SNOWLAND_GLSL`), an inner box
    (`SNOW_INNER`) where the cover is 1 without walking the outline (it cost LOW +0.036 ms before); `snowObj` an object's
    share by vertex, `SNOWCAP_GLSL`'s `snowCap` per pixel; `?snowland=0` the A/B.
  - The ground (`Terrain.ts snowLand`: patches across the fringe in hollows and shade, white in the core, shed off steep
    faces, the roads PACKED grey so they still read), the grass (none under the snow — `Grass.ts`), the map (`Chart.ts`).
  - The trees (`Trees.ts`: snow along a frond's middle, top face only, tips and undersides green; aspens / larches dusted,
    their gold kept; the impostors by their own picture's noise — `vCell` + `vRot`, never world space: that streaked),
    rocks and crags (`Rocks.ts`), bushes (`Bushes.ts`), the places' and ruins' shared material (`Bridges.ts
    woodMaterial`, never the lamps / eerie surfaces; `Flowers.ts` sets its `vSnow` 0).
  - The snow's albedo ~0.5: the scene's exposure burns 0.66 to white.
  - Checks: `scripts/harness/snowland.mjs` (the road in found from meta.json, the car stopped 900 → 0 m out and 300 m in,
    the cover printed — 0 at 420 m, 0.27 at 280, 0.71 at 150, 0.98 at 40 —, shots from the air, the lake, the map;
    `TAG= HOUR= Q=`), `_snowclose.mjs` (close shots: spruce, birch, rock, Ruins of Ember, Temple of the Owl), `abq.mjs`
    views `snow`, `snowfr`, `snowair`, `snowhigh`. **The cost: none** on ULTRA or LOW (the table in the plan's «Built so
    far»). tsc clean, `npm test` all pass.
- **The Over the Hill reference** (the user: "search online for over the hill snow places") — in the plan's «Reference»:
  frozen lakes with ICE-FISHING SHACKS, trails filling in as snow builds up, the autumn gold kept.
- **NO TYRE MARKS ON ANY ROAD** (the user: "tire mark is still in game … even in normal roads I don't need the tire
  marks"): the dynamic marks went with `TyreTracks.ts` (2ed170d); what was still seen was PAINTED into every road —
  `paint.ts`: the two wheel ruts in `track`, the wheel bands in the LOOK block, the grass growing back between the wheels
  in `roadGrassBack` (two bare stripes) — all removed, `trackDamp` (unused) deleted. The grass now comes back in patches
  anywhere across a road. NOT on the box yet: the live game shows the old paint till the client is deployed.

### Later that day (on the Windows laptop, NOT committed): STEP 4 — THE AIR AND THE SNOWFALL

Its details, numbers and costs are in docs/PLAN_snowland.md «Built so far», step 4.
- `Atmosphere.blendSnow`: the snowland's air by how far in the camera is (`snowland.ts snowAirK`, eased ~10 s): the sky
  heavier, the haze a cold pale grey and closer, the world's rain falling as SNOW there (sleet across the fringe's outer
  half); how hard it snows (`snowCore`: always a little, its own spells on the world's hour, all of it in the world's
  rain). Decision 2 taken as the plan's default.
- `Snowfall.ts`: the flakes round the camera (one draw; LOW 600 … ULTRA 3 000), a few from ~650 m out, all in the core.
- The snow on the car: ONE keeper (`CarSnow.ts carSnowKeep`) for the patch and the snowland, by how hard it falls there.
- The packed roads FILLING IN while it snows hard (`uSnowFill`, live in `Terrain.ts`, the core's inner box only).
- BLIZZARDS (the user: "make sure it matches Over the Hill's snow fields" — gone by their published reviews, not their
  pictures: blizzards that hide the way and pile snow up): the world's rain spells come here as a blizzard — flakes driven
  sideways, a whiteout fog (`uSnowFog`, the marsh's way — the look's haze ignored the haze length I'd first shortened),
  the roads filling in faster. Their deep snow and grip are steps 6–7, their frozen lakes step 5.
- COMMITTED bc9ee53, pushed (`soft-cars`, `main`), the client DEPLOYED to the box (`web.old` the one before); then
  READY FOR CRAZYGAMES again — the zip (with the server; the `tech*.bin` must ship), a 17.4 s video of every feature,
  eleven screenshots: docs/CRAZYGAMES.md's last section. The snow's tyre dust white powder (`Dust.ts`).
- THE START'S TRIAL PATCH REMOVED (the user: "remove the snow in the starting location which we added for testing"):
  `SnowPatch.ts`, `snowpatch.mjs`, `snowgroove.mjs` gone (git: c3fdb54); `carsnow.mjs` tests the car in the snowland.
- A/B flags: `?snowair=0`, `?snowfall=0`, `?snowfill=0`. Harnesses: `snowfall.mjs`, `_snowfill.mjs`, `_snownight.mjs`,
  `_snowcpu.mjs`.
- Seen, not changed: at night the headlights' pool on the snowy slope ahead burns to a flat white oval (step 3's snow
  under the painted beams — not the snowfall's: the same with the flakes off).
- To watch in step 8: the car's snow is ~0.07 ms of CPU a frame on average, with steps up to ~1.5 ms, the whole time you
  are in the place (only at the start's patch before).

### Left, in order (docs/PLAN_snowland.md §9)

5. **Long Mere frozen** + a few ice-fishing shacks (our own models; `zfight.mjs` / `insideout.mjs`); fix the lake's GREY
   SHORE BAND (`Terrain.ts`, ~line 945: `g.snow *= 1.0 - shore`). **Ask decision 1 first.**
6. **Driving on snow**: grip, powder, sound — `test:drivetrain`, a drive.
7. **`SnowNear.ts`** — the real snow bending only near (the user: "only near like 100 m"): raised within ~30 m on ULTRA,
   lit marks to 100 m; MEDIUM 15 / 60 m; LOW none; co-op's cars pressing it (`coopsnow.mjs`).
8. **The costs** on every tier and the phone profile, `drivetour.mjs` through the place, memory over a drive in and out.
9. Docs (the plan's «Built», `SNOW.md`, CLAUDE.md), then the commit when the user says; deploy the client when the user
   says (no server change in any of it so far).

**The user's decisions still open** (the plan's §10, each asked before the step that needs it): the frozen lake only a
look or drivable ice; how often it snows inside; packed or all-white roads; the gold kept (Over the Hill keeps it);
the place's name (`SNOWLAND_NAME` = "Long Mere Snows" for now).

**What bites**: the snow touches FOUR places — the terrain's paint (`groundPaint` in `Terrain.ts`, baked by
`GroundCache.ts`; LOW paints live), the grass bake's `g.snow`, the map (`Chart.ts farTint`), and each object's shader — a
change to the cover must reach all four. `snowOutside` ignores `?snowland=0` (it's geometry: the harness finds the road
with it); only `snowCover` reads the flag. Sums / products of sines read as checkers — clumps use `uNoise`. Don't edit
`src/` during a harness run (Vite reloads the page). The 502s in a local run are the co-op server not running.

## 0000000000000000000000000000 · THE DAY'S WORK; THE EVENTS PLAYED AS PEOPLE PLAY THEM; THE MONITOR'S HITCHES (2026-12-16, on the Mac)

### On the box (deployed today — the server by the pipeline first, then the client)

- **0357e3f — co-op: DRIVE ANOTHER PLAYER'S CAR** (docs/BUGS_1215.md §3, docs/MULTIPLAYER.md §21): `drive` on the wire
  (89 / 116); an EMPTY car — F at its driver's door, no asking; a car with a driver — a passenger asks, the driver's
  Y / N card, Y swaps them; it never becomes yours; X won't take your car from a driver, brings it back empty.
  `coopborrow.mjs` 83 / 83. With it a reconnect's seat kept (`seatedCut`'s epoch grace — `coopsession` 32 / 32).
- **dc59e0c — the MIST ON THE HEIGHTS back** (BUGS_1215 §4 — the user: "koda manju … a filter, nothing that costs
  more … don't make hills white"): a veil near the camera on high ground only (`Atmosphere.ts highVeil`, `uHighMist`,
  `PassMist.ts` 260 → 420 m), faded out by 600–1 600 m so the far hills are never white; `?highmist=0`; the cost within
  noise on every tier (`abq.mjs guardians / top1`); `highmist.mjs`.
- **c73ee6d — RACE CHECKPOINTS AS GTA'S** (the user: "yellow thing on the ground, it must be like in GTA"): a yellow
  open cylinder standing on the road, a double chevron pointing to the next, a chequered flag at the finish
  (`Checkpoint.ts`, `Events.ts gate`), race and convoy; `racegate.mjs` (in `coopsuite.sh`). With it: a dropped GET
  tried again twice (`main.ts` fetch wrapper — the "Failed to fetch" seen in a session).
- The garage with passengers (BUGS_1215 §7, d210fdb) was live since the morning: `coopgarage` 17 / 17,
  `coopgaragepass` 7 / 7.
- The co-op suite on it: 31 / 37 first, the rest re-run; `towtest`, `compwinch`, `coopram` fail THE SAME on 21ac555 (the
  code that was live before today — checked in a worktree): older than today, OPEN; `coopwet`'s tow open since 12-13.

### Committed now, NOT deployed (push `main`: the pipeline deploys the server — it must go before the client)

- **THE MONITOR'S HITCHES**: frames of 50–250 ms counted and the last 12 kept with where and the LoAF's script
  (`report.ts HITCH_MS`, `reports.rs hitches / last_hitches`, the monitor's expanded row) — a stall (> 250 ms) was all
  it saw, and the phone's 1 % lows of 20–40 fps were hitches it couldn't place. Old clients send none (`serde(default)`).
- **A HIDDEN TAB'S UDP**: a co-op tab left hidden tried its WebRTC link again and again (one RTX 4050 tab: 44 offers an
  hour all day); now a lost link in a hidden tab waits for the tab to show (`Udp.ts lost`, `onShow`).
- **THE EVENTS PLAYED AS PEOPLE PLAY THEM** (the user: "play all the events like a human with all possible combinations
  in solo and in co-op and fix any logical issues") — `scripts/harness/eventplay.mjs`: every car DRIVEN by its own
  controls along the GPS's road route (`__oth.routeOf`), slowing for bends, backing off when stuck, reset only as a last
  resort (logged); the keys a player presses (F, the ladder, Y / N). `PARTS=race,climb,king,hide,convoy,drop,solo`,
  `PARTS=course COURSE=race:Lookout Peak` (one course driven alone, each stuck place logged and shot).
  - SOLO, the time race — all passing: driven there in time and paid; N declines; unanswered it goes. FIXED: **a
    teleport to a tower mid-race went through** and the race ran on (a tower by the finish won it) → refused, "Not during
    a race" — and in a co-op event you're in from its count on (`main.ts teleportTower`); **flying to the finish won it** →
    only a driven arrival counts (`SoloRace` host `driving`); **a car that broke down (engine dead, tank dry) left the
    clock running** → "Race failed! Your car broke down" at once (`broken`, `stranded()`).
  - CO-OP RACE (4 players, Meera a passenger in Kiran's car): entered, the gate moved on at every checkpoint, the flag
    last. FIXED (2026-12-16, evening, on the Windows laptop): **a passenger was credited with every checkpoint**
    (the server counted a `KIND_SEAT` pose) — now the race's checkpoints, the climb's height, the drop race's boxes and
    King's ring count only YOUR OWN WAY: driving or on foot, never sat in another's car nor in the plane
    (`events.rs by_own_way`; the plane over King's ring or a summit no longer holds it / ends it); the convoy keeps
    passengers (its spec). Tests: `a_passenger_or_a_plane_passes_no_checkpoint`, `…_climbs_nothing`,
    `a_passenger_rides_through_no_box`, King's with a plane overhead. A passenger is told at GO ("You're a passenger —
    only your own driving counts" — `Events.ts notOwnWay`). In eventplay: Meera rode the race, 0 checkpoints, not placed.
  - FIXED: **a passenger could never take a drop race's offer** — Y went to "may I drive?" (§3's swap, registered first);
    now an offer card up takes Y / N first, and a passenger in a CAR accepting is brought to the grid in their own car as
    one on foot is (out of the seat, told) — eventplay drop: all four accepted, all four on their slots. Aboard a plane: no.
  - The Lookout Peak course: the bot, not the road — driven alone 223 s of 290 (7 resets); the shots show it off a narrow
    switchback onto the rock beside it (cutting the hairpins).
  - OPEN (a decision): a called event's start can be 2+ km from the room (the nearest course of that kind — a climb at
    2.2 km, King 2.3 km) with a 60 s call: nobody gets there, it's called off. Lengthen the call by the distance, or only
    call kinds with a course within ~1 km?
  - eventplay.mjs on Windows: Chrome / ANGLE by platform; the stuck logger's `bd` out of its closure; everyone back at the
    wheel before each call; cars set down 150 m of road from a far start; a longer take-off. Four game tabs on this laptop
    drive slower than the clock — the bots' race / hide / convoy runs time out here (resets skip boxes), not a game fault.
  - Checked after: `cargo test` (all), `npm test`, coopborrow 83 / 83, racegate 5 / 5, coopsession 32 / 32.

## 000000000000000000000000000 · REPAIR AND PETROL WITH THEIR CHOICES; HANK'S CAP; THE HIRED PILOT (2026-12-15, afternoon, on the Mac — committed 88d2124, pushed, ON THE BOX: the server by the pipeline first, then the client `index-y6G6b8NE.js`, the one before as `web.old`; `prodcheck.mjs` against the box clean)

**1 · A broken car, two kits, no money** (the user: "my car is fully damaged, I have 2 repair kits left but it still shows
314 to repair, I don't have that much so it's disabled … it must show a repair button; clicking it gives 3 options: pay,
use kit, Hank; no money — disable it, no kit — disable it, no money to call Hank — disable it … the same on mobile … the
same with petrol: a button only if we have a petrol kit, else call Hank if we have money; later, watch an ad").

- The panel top right (`.oth-dmgcall`, `main.ts` «THE DAMAGE CALL») is now a header and one or two BUTTONS:
  **REPAIR (5)** from 60 % damage, **PETROL (6)** when the tank is dry and no pump is by you. A button opens its choices
  beside it — REPAIR: `7 Pay · N ◆` (twice the garage's price, here and now), `8 Use kit · n left`, `9 Call Hank · N ◆`
  (half the garage's; `tow` for a dead engine or a wreck; `Garage N m · GPS` instead when one is within 500 m and the car
  can still drive); PETROL: `8 Use can · n left`, `9 Call Hank · fill N ◆`. Each is GREYED when you lack its money / kit /
  can. The later "watch an ad" choice goes in `dcRepair` / `dcPetrol` (a comment marks the place).
- A car that can't move (dead engine, wrecked, dry) gets Hank however near a garage is (`stranded()` in `callHank`).
- The spanner button over your own car hides while the panel offers REPAIR (it was the same kit, twice).
- THE PHONE (≤ 480 px tall, landscape): the panel beside the door button, not under it; the door's word below the door
  while it shows; hidden under an event's card (`index.html`). It acts on `click`, not `pointerdown` — a tap on CALL HANK
  had put Hank's card under the finger and the same tap's click called him off.
- Checked: `dmgcall.mjs` — every choice taken and refused, the user's own case (dead engine, 2 kits, 0 ◆ → only USE KIT
  lit → the car whole, 1 kit left), on screen, over no other button, text ≥ 12 px — ALL PASS on a desk and `PHONE=1` (taps,
  844×390). Cost: DOM only, redrawn when its words change (a 200 ms timer, as before).
- NOT changed, the user's call: the WHEEL's "Call Hank" still calls him with no money and he still mends for what you
  have (`hankRepair`: `min(price, coins)`) — only the panel's choice is greyed.

**2 · Hank's cap and shirt** ("give him a hat and change his shirt colour"): a charcoal peaked cap with an amber peak
(`Hat.ts` — an 8-sided crown and a peak in the HEAD bone's space, wound outward, one small draw while he shows) and a
workshop-green shirt (`Hank.ts HANK_JACKET`; burnt orange read as the player's own jacket). His ghost in co-op wears
them too (the same base). Photographed at the bonnet in first person.

**3 · The hired pilot** — docs/PLAN_pilot.md, its §6 and §7: SOLO AND CO-OP built behind `?pilot=1` (`Pilot.ts`,
`PilotFlight.ts`, `stripDefs.ts`, `main.ts` «THE HIRED PILOT», `tests/pilot.test.ts`, `pilottest.mjs`; co-op: `taxi` /
`taxi_ask` on the wire and its seats `seat`s to `TAXI` — docs/MULTIPLAYER.md §20 —, the server's `the_hired_pilot`
test, `cooppilot.mjs`: four players, 36 checks, ALL PASS on a local server). A WIRE CHANGE: THE SERVER DEPLOYED FIRST.
The cost A/B is owed before it is on by default.

THE PILOT IS DORMANT ON THE BOX: `PILOT_ON` is `?pilot=1` and a production build ignores URL parameters (`devtools.ts`) — nobody sees him there till the default is turned on (the user's word; the cost A/B first).

LEFT: the rest of PLAN_pilot.md §6's list; the whole co-op suite against the new server; `fuelphone.mjs`,
`seatrepair.mjs`, `coophank.mjs`, `coopfuel.mjs` not run again since these changes; `cooppassenger.mjs`'s "A drove"
mark fails since the cars got faster (it weaves right then left and ends near its start — the ride's own checks pass).

## 00000000000000000000000000 · THE DAMPERS FIRMER — EVERY CAR (2026-12-15, on the Mac — committed c84c97a, pushed, on the box; the client only, nothing of the server's)

The user, on a phone: "repeated bounce … like the shock absorber is too much"; then "make the damper change and check
all cars".

**What it was.** Not the phone (the physics steps at 60 Hz whatever the frame rate) and not a single bump: since the cars
run at 55–65 km/h (76–90 upgraded — §00000000000000000000) the roads' own waves — ±3–16 cm over 12–32 m, measured along
all 168 km — come at the body's own 1.1–1.4 Hz, and the dampers were light (ζ 0.3 in bump, 0.5 in rebound). Every car
bobbed ±5–13 cm over its ground about once a second along an outland road; held to 35 km/h, ±2–3 cm.

**What changed.**
- `drivetrain/spec.ts CLASS_DEFAULTS` — every class's ζ: the soft ones (city, sedan, suv, pickup, offroader, van)
  0.3 / 0.5 → **0.42 / 0.75**; sports and rally 0.35 / 0.6 → 0.45 / 0.8; supercar 0.4 / 0.65 → 0.5 / 0.85; muscle and
  ev 0.3 / 0.55 → 0.42 / 0.8. The ones before kept: `DAMPERS.old` / `ZETA_BEFORE`, `?dampers=old` (`Vehicle.ts` — a
  developer's A/B: `urlParams`, so not on a plain production build).
- `upgrades.ts` — the SUSPENSION part re-balanced on the firmer base (× 1.4 on top of it over-damped the rough ground
  and broke `test:upfeel`'s ladder): `(4 cm, springs × 0.95, dampers × 1.1)`, `(7, 0.9, 1.15)`, `(14, 0.85, 1.2)`; the
  garage's lines say so.
- `tests/drivetrain.test.ts` — the heave-frequency check reads the BUMP ζ (the stroke it times is a bump stroke); a new
  check, "the roads' waves": a road of such waves at the car's limiter on the game's dirt, the body's swing ≤ 1.25 × the
  road's (`WAVES=old`: thirteen cars over it, × 1.26–1.32; now every car × 1.03–1.23).
- `scripts/harness/bounceroads.mjs` (new) — each car driven in the game by a bot, throttle held, along a valley road and
  outland roads (`ROADS=valley,outland,outland:2`, `CARS=`, `SECS=`, `CAP=`, `OLD=1` the A/B): the body on its springs
  and over its ground ± cm, swings a second, wheels off, jolts.

**What it bought — all 22 cars, in the game, the same roads before and after.**

| | before | after |
|---|---|---|
| dropped 0.5 m: back up over its rest | 5–6.5 cm | **0.3–2 cm** |
| … still after | 0.45–1.1 s | 0.23–0.48 s |
| … the hit | 3.4–12 g | 2.3–10 g |
| the longest outland road at the limiter: the body over its ground | ±5.4–9.7 cm (mean 8.3) | ±5.3–7.6 (mean **6.8**, −18 %; the soft cars −17…−23 %) |
| … jolts | 0.26–0.51 g | 0.25–0.47 g |
| the valley road by the start | ±2.1–2.8 cm | ±2.0–2.6 |
| … jolts | 0.14–0.29 g | 0.17–0.33 g (**up a quarter** — firmer dampers pass more of the small stuff) |
| fully upgraded on the wave road (the sim): the body over the road | ±9.4–12.1 cm | ±6.8–9.1 |

The least moved: the wrecker (−2 % — stiff springs already), the Sierra / Offroader / G500 (−11…−14 %). The top
suspension upgrade on the new numbers bobs a tenth less than it did and jolts less than a car without it.

**What it did NOT do — say it straight.** The cars still rise and fall along a wavy road at these speeds: most of what
is left is the road's own shape, which no damper removes. Twice this firm (0.6 / 1.1, tried on the G-wagen) gave
±7.1 → ±5.9 cm on the same road — a third less than the old ones, no more — and 0.45 / 0.8 on the soft classes already
tipped two marginal tests (the 88's burnout fire, the E30's drift) for nothing more on the road. What would take the
rest: stiffer springs (× 1.25 in frequency: about a quarter less again, the rough ground a third harsher — `test:upfeel`'s
measure), the roads' waves graded in the bakes, or lower speeds. None done — the user's call.

**Checked.** `npm test` whole; `npm run test:upfeel` (every level felt, 22 cars); `tsc`; `speedcheck.mjs` ALL PASS (the
limiter 62.6, 86.6 upgraded); `garagetest.mjs`; `bounceroads.mjs` every car, no page errors. No frame cost: constants
only.

**Left.** The user's own drive on the phone (the feel is theirs to judge). On the box: `index-Duf5odCP.js`, 306 files,
the one before as `web.old`; `prodcheck.mjs` against it clean. `frontend/benchshots/` (the bench harness's shots, untracked) is still lying there.

## 0000000000000000000000000 · CO-OP: EVERYONE SET DOWN ON FREE GROUND, ANYWHERE ON THE MAP (2026-12-15, on the Mac — committed 98d1601, pushed, on the box)

The user: *"now starting position has been changed in coop too so make sure when 4 users come no collision or crash or
override happens"*, then *"wherever they spawn in coop make sure all spawn at a free space, not inside tree or rock …
with proper distance with other players. wherever they spawn in the whole map. do a proper algorithm for that"*.

- **What was wrong.** A game now starts on the hillside road under Fork Lookout. The old `byHost` tried a short list of
  slots round the host, each player from its own bay's first; on that hillside few were valid, and three arriving
  blind (none sees another before choosing) took the SAME one — cars thrown 10–80 m, the host's too (`coophost.mjs`
  1b with `TRACE=1`).
- **The algorithm** (`src/oth/freeSpot.ts`, used by `main.ts byHost` / `spreadOut` / `freeSpotFor`): STANDING PLACES
  fixed in the world, any two ≥ 8 m apart — 20 416 along every road (172 km; laid by straight-line distance, each
  facing along its road) and an 8 m lattice over the rest —, each belonging to ONE of four sets. A player searches
  only the set of its `bay` (the server's, unique in a room): two players can never be given the same place, whatever
  each has seen or loaded. Of its own places the nearest that is: inside the edge; dry under its whole box; ≥ 24 m
  from a garage's shed and 8 m from a pump; gentle (8 ways over 3 m ≤ 30 %, else ≤ 42 % as a last resort); no tree in
  its circle; reached from the middle without water or a wall of land between; ≥ 2 m box to box from every car, plane
  and walker seen; and NOTHING SOLID in the column over its box + 0.6 m (`Physics.columnFree`: rocks, crags, walls,
  props, trunks, decks). 90 m first, then 250 m. While the host's place isn't known yet a newcomer steps ASIDE onto its
  own place by the start at once (nobody waits inside another), then goes to the host.
- **A bug under it, game-wide** (`Physics.streamedHit`): the engine's world queries see a new collider only after the
  world steps, so a box asked right after `follow()` made the rocks / props / trunks there solid was "free" in the
  middle of a boulder — 12 of 12. Every "set down clear" a moment after a jump was open to it (a join, the towers'
  teleport, CALL VEHICLE, a garage's way out). `boxFree` and `columnFree` now ask what `follow` has made collider by
  collider as well (needs no step). (A step of no time was tried first: after a few in a row the answers flicker.)
  With it: a long prop is made solid by its EDGE's distance, not its middle's (`propExt` — a vault's wall).
- **Cost**: nothing a frame. Once in a game ~20 ms to lay the roads' places (at the first search, in co-op); a search
  ~1 ms (the worst 18 ms), only at a set-down.
- **Checked** (headless Chrome, the dev server, a fresh local server):
  - `npm run test:spot` (new, in `npm test`) — the finder on made-up ground: all pass.
  - `scripts/harness/spotmap.mjs` (new) — THE WHOLE MAP: 4 061 hosts (every 250 m of every road, 1 500 random points,
    three by every place), the four bays asked blind = 16 244 asks: 0 in or within 0.4 m of a solid, under one, in a
    tree, in water, on a slope; the least gap anywhere 2.07 m; on a road every bay placed, median 13–14 m from the
    host, 90 % within 29 m, the farthest 60 m; 12 888 of 12 892 found where a car can stand at all (a host on a
    mountainside: none within 250 m for 327 of 3 352 — they stay where they are, spread by `spreadOut`); 87 REAL
    set-downs: all standing level, the most tilt 6.6°.
  - `coophost.mjs` with four real players, 59/59 (`WHERE=garage,tower,wood,isle`): the host driven off, at the start,
    ALL FOUR AT THE SAME MOMENT (1c, new), the host by a garage / a tower / in a wood / on the island (1d, new) —
    8–30 m from the host, nobody moves in 10 s left alone, the host never moved.
  - `coopmap.mjs` 23/23 — the map shown in a session is the host's (unchanged).
- **Committed 98d1601, pushed** (`outland-handbaked` and `main`; client only — no wire change) **and THE CLIENT ON
  THE BOX** (`index-DfKSW-Yv.js`, 306 files, the one before `web.old`; `prodcheck.mjs` there: PLAY, a short drive,
  loaded clean).
- **Not done**: two real people joining on the box; a real
  phone; the whole co-op suite. Run on the final code besides the above, all passing: `npm test`, `coopgarage` 17/17,
  `coopsession` 32/32, `maptower.mjs` 15/15, `callcar.mjs` (it launches Chrome on the Mac too now).

## 000000000000000000000000 · THE FIRST GAME'S TUTORIAL; CO-OP'S SURVEY THE HOST'S (2026-12-15, night, on the Windows laptop)

The user: "right now in solo we spawn at a rock; spawn at the first tower, and helper Hank will tell him how to unlock it —
small tasks like check the controls, then call Hank and tell how to use the winch and all, then ask him to climb the
tower and it gets unlocked … do it like Genshin Impact, how they teach … make sure it works well on PC and phone"; then
"once unlocked show users he can teleport. In co-op if he is the host then he can do the unlocking and all, else he can't
— same as in Genshin".

- **A NEW SOLO GAME STARTS UNDER FORK LOOKOUT** (`start.ts` valley `spawn`: −245, −341 on the dirt road 504 m by the GPS
  below The Fork's tower, facing down it, 09:00; the knoll's starter crates gone — the tutorial puts its own on the way).
- **THE TUTORIAL** (`Tutorial.ts`, replacing `Tour.ts` for a new SOLO game in the valley — the tour stays for co-op and
  other worlds; `oth.tour` the same "seen" mark; the pause menu's TUTORIAL plays it again or skips it): Genshin's three
  pieces in our look — a CARD for each new thing (DRIVING, THE WHEEL, THE WINCH, REGIONS & TELEPORT: the screen dimmed, the
  keys drawn — or on a phone its pads and buttons —, two lines, GOT IT; the car held, the cursor freed by the game's own
  `releaseMouse` — a lock lost otherwise is Esc, the pause), a TASK at a time on the quest line (`Objectives`' new
  `lesson` hook: TUTORIAL · n / 17, its world marker, the GPS to the tower) with the keys under the middle, and a
  SPOTLIGHT ring round the button to press (the wheel's button, then its slice — `Wheel` tags each `data-id` —, the
  door, the minimap, Hank's DONE, the crate's OPEN); HANK ON THE RADIO between, under the quest line. The steps: drive to
  a crate put 70 m up the GPS's way (a tree in winch reach there) and open it → open the wheel and CALL HANK (allowed
  near a garage for the lesson, `tutHank`) → look round while he drives over → send him off (DONE / N) → aim the winch,
  hook the marked tree (one UP the road: Hank parks behind), pull, unhook (a phone: the wheel's WINCH / WINCH IN /
  UNHOOK) → drive to Fork Lookout → get out → climb (its region SURVEYED AT ONCE for the lesson — no notes) → climb down →
  open the map → teleport (to the tower — `teleportTower` counts). A wait a player can't force gives up (Hank's coming 150 s, the look 45 s).
  Paused or in a menu, it all stands and steps aside (the gate lets the pause menu's keys through). The costs: no blur
  behind a card; the ring's pulse a pseudo-element's transform / opacity (compositor only).
  Checked: `scripts/harness/tutorial.mjs` (a new game played through with the keys and the mouse — `TOUCH=1` an emulated
  phone held sideways, its pads, the wheel's slices, the door, tapped; `FROM=tower` from the drive to the tower; the long
  drives shortened by setting the car down): PC 29/29, phone 29/29, no page errors; `npm test` all green.
- **CO-OP: ONLY THE HOST SURVEYS** (`main.ts` `c.onTop`): a guest's climb is the view only — "Only the host can survey …";
  the host's climb surveys for the crew as before; a room whose host isn't known yet (`host` 0) as before. In co-op the
  map is the host's already (§0000000000000000000000), so a guest teleports to what the host has unlocked.
- **NOT CHECKED**: the guest's refusal with two real players (no local server run tonight); the tutorial on a real phone.
- **PLAYED IN CHROME (later that night)** — a new game on the production build and the whole lesson by hand; what it
  showed, fixed: the first card held ~11 s behind Hank's greeting (the next step now 1.2 s after his line is typed); the
  quest line said "read the card" before the card (now "Hank is on the radio"); the crate set among the trees and its 4 m
  reach tight from a seat (a STARTER crate's reach 6.5 m — `Crates.STARTER_REACH` — and 6 m clear of trees, 2.4 m if it
  must; the tutorial's trees the world's own, `world.trees.nearest`); Hank's "nothing needed today" over a damaged car
  ("take what you need, then send me off"); no ring over a step's tick; the lesson's markers shown however near (the tree,
  the ladder — `Objectives` `near`); the survey notes popping up at the tutorial's tower (not there during the lesson);
  "AT THE LADDER: F — CLIMB" left up while climbing (a CLIMBING step — back to the ladder's if he steps off,
  `Task.back`); the minimap's "Click" tag over the quest line (beside it now). `tutorial.mjs` PC 29/29, phone 29/29.

- **TELEPORT TO THE TOWERS ONLY; THE MAP ZOOMED IN, ITS ICONS BIG (2026-12-15, later, on the Mac — committed e9b958d,
  pushed to `outland-handbaked` and `main`, THE CLIENT ON THE BOX: `index-RYQkygL8.js`, 306 files, the one before
  `web.old`)** — the user, after playing the lesson: *"the map needs to be zoomed more, and the icons in it must be
  easily clickable, now it's so small … the teleportation is wrong now, it must be only to the tower, not anywhere: once
  a tower is unlocked you can teleport to that tower only … so to click a tower it must be big, that means it can be
  zoomed a lot"*.
  - **Teleport** (`main.ts teleportTower`, `MapView` `teleport(tower)`): only the tower of a region that shows unlocked
    (co-op: the host's — the map is the host's). A click on it asks MARK / TELEPORT (its name over the two; the box
    BESIDE the icon, never on it); open land and a locked tower only mark, as before 12-14. The car is set down beside
    the tower — its ladder's side first, 9 m and more from its middle, dry, level, clear of trees and the others' cars
    (8.7–9.4 m in the checks). Those towers are AMBER with a ring (`drawTeleport`), bigger than any other place, drawn
    over every other mark but your own arrow. The lesson's card and its last step say so ("Click Fork Lookout's amber
    tower"); its line steps off the choice box (it lay on TELEPORT on a phone).
  - **The map** (`MapView.ts`): opens ON YOU, 2 km across the first time, then at the zoom you left (it was the valley's
    box, 4 km, centred on its middle); zooms in to 100 m across (`ZOOM_IN` 50 — was 300 m), a PINCH on a phone (it had
    + / − alone), the roads never thinner than 5 m of ground; Z: the whole country ⇄ 500 m round you. THE ICONS BY THE
    SCREEN'S PIXELS (`markK`) — they were a share of the chart's size, so a phone's 309 px map drew a place 9 px across
    with a 6 px click round it: now ~24 px there when it opens (a tower ~31, one to teleport to ~42), growing × 1.9 as
    you zoom in, × 0.75 with the whole country in view; a click takes the NEAREST place within its disc or 16 px
    (24 under a finger), a teleport tower first; far out on a small map only towers, garages and pumps are named.
  - **Cost**: nothing in play — the map draws only while open (5 times a second; three passes over the places now).
  - **Checked** (headless Chrome, the dev server): `scripts/harness/maptower.mjs` (new; `teleport.mjs` gone) PC 15/15,
    phone (`TOUCH=1`, a real pinch through CDP) 15/15; `tutorial.mjs` (its last step now the tower; it launches Chrome
    on the Mac too) PC 32/32, phone 32/32. NOT checked: two real players (the co-op suite not run — no wire change), a
    real phone. On the box: `prodcheck.mjs` (`GAME=` the box) — the title in 12 s, PLAY, a short drive, loaded clean;
    the map itself not opened there (a plain build has no `__oth`). Left: the CrazyGames zip.

- **A PHONE'S MAP THE SCREEN'S WIDTH (2026-12-15, after — committed 83fcde8, pushed to `outland-handbaked` and `main`,
  THE CLIENT ON THE BOX: `index-DxpRjD7_.js`, 306 files, the one before `web.old`; `prodcheck.mjs` there loaded clean)** — the user: *"make the map
  fill the width on phone"*. It was a 309 px square in the middle of an 851 px screen; now 800 × 309 there
  (`MapView.size`: the width less 3 % a side, or the notch's safe area — `--oth-sal` / `--oth-sar` in index.html; a desk's
  map the square it was; a phone held upright a square too). ONE SCALE both ways: `v` is the view's half WIDTH, its half
  height `v × ch / cw` (`vz`) — the chart, the roads, the marks, the clicks, the pinch, `clientOf`, the choice box, and
  the fog (`MapFog.render(…, cw, ch, …)`, the shader's `vz`). Zoomed right out the country fills the width and the band
  moves up and down (the whole of it in the height left 60 % of the screen empty — tried, dropped); a region's reveal
  fits its height. The corner's wheel / fullscreen / chat buttons step aside while a phone's map is open (they lay on
  its ✕). **Cost**: the fog's canvas keeps THE SAME PIXEL COUNT, laid out wide (544 × 210 would have been 2.6 ×); the two
  2D layers are 2.6 × the area, drawn 5 times a second. Frame time with the map open, the emulated phone at CPU 4 ×,
  wide / square (`?mapwide=0`), two runs each: 17.0 / 16.9 and 17.0 / 17.2 ms at 2 km, 16.7 / 16.6 whole — vsync-held on
  the Mac's GPU, so no measure of a phone's. **Checked**: `maptower.mjs` PC 15/15, phone 15/15, 740 × 360 15/15, a
  1024 × 768 tablet 15/15; `tutorial.mjs` PC 32/32, phone 32/32; a reveal shot on the phone (the fog on the chart, the
  ring round). NOT checked: a real phone (its notch, its GPU).

## 00000000000000000000000 · §0000000000000000000000's LEFT LIST: ON THE BOX, THE CARD CLEAR OF GET OUT (2026-12-14, evening, on the Windows laptop)

- **THE PICTURE HELD 2 s ("camera got stuck") — FIXED, 13b02c7, on the box (`index-DSaWXh2p.js`)**: the user's session logged 10 415 × PlayCanvas `reading 'impl'` (gfx:443). A geometry disposed while its WebGL2 warm draw waited for the link (`warmBegin` keeps it ≤ 300 frames) drew a destroyed mesh; the throw ended each frame's drawing — 2.04 / 2.17 s stills in the video at 143 fps. `warmBegin` drops one whose mesh is gone; the device skips an indexed draw with no index buffer (`core.ts`). `warmdispose.mjs` reproduces it (before: the error; after: 0, WebGL2 and WebGPU). The report now sends the error's column.
- **"A circle in front" over the wetland — FIXED, same commit**: a car's camera far up (agl > 60 m) formed the PLANE'S cloud layer round it — a veil over the land with a clear circle under the camera. `Cloud` forms only flying, on the parachute or riding in the plane (`air`). Checked: a car's camera 150 m up, cover 0.78 → 0.

The user: "check the latest commit and continue using the rest .md"; then "make it fast".

- **THE BRAKE "GOES A LOT FORWARD, THEN BRAKES"** (the user, later). S on its own was fine: 80 on the dial (50 km/h real)
  stopped in 12.9–13.9 m, 1.75–1.94 s, about 0.8 g (`brakecheck.mjs`, new: a straight road, W to SPEED, then S; KEY=touch
  presses the BRAKE pad, KEY=both keeps W held). The phone's pads had two faults. (1) GAS still held as BRAKE went down
  summed to NOTHING (`w = gas − brake`): the car coasted until the gas let go. Now, while moving, the brake wins
  (`Vehicle.ts`; at a stand both cancel as before): W + S from 50 stops in 13.3 m. (2) A thumb slid from GAS onto
  BRAKE stayed GAS (a touch is held by the button it began on). Now each pad lets go of the touch and presses on
  `pointerenter` with the finger down (`main.ts` pads). On an emulated phone: GAS 1 → slid → BRAKE 1, GAS 0 → lifted
  → both 0. Deployed to the box.

- **`prodcheck.mjs` works on a production build again.** A plain `vite build` ignores URL parameters and has no
  `window.__oth`. The harness now tells the two builds apart by `?play=1`: with the tools, the game goes straight into
  play; a plain build shows the title. On a PLAIN build it presses PLAY, waits on `oth:shown`, drives 5 s and lists any
  page error. On `build:test` it runs every vehicle by `?car=` as before. `GAME=` checks any page, the box too. The
  game's report (`/v1/report`) is blocked so the harness stays off `/monitor`. A streamed sound's `ERR_ABORTED` is not
  counted (the `<audio>` element asks again in ranges). Plain build: clean, in play 26 s from the start. The
  per-vehicle run on `build:test` was NOT run through: its first try took the build for a plain one (fixed after) and
  there was no time left.
- **THE CLIENT ON THE BOX** (`index-B42AWTh9.js`, 306 files; the one before kept as `web.old`). Checked there with
  `prodcheck` (`GAME=https://139-99-97-108.sslip.io`): clean, in play 30 s. Its only 404 was the optional
  `oth/audio/engine/bank/cars.json`, asked by every game since the engines became recordings. Now shipped as `{}`, which
  behaves the same (`Audio.ts` bankOf).
- **`/monitor` read**: no player's session on the new build yet, only this laptop's harness runs (800×600, before the
  report was blocked). The last real ones were ~4 h earlier on `BFOmoW3Q`. The friend's Mali-G615 still reads
  `ultra` / `medium`, not yet `medium auto`. Still to read: a phone's row on `B42AWTh9`.
- **THE OFFER CARD UNDER GET OUT — FIXED.** The card was moved beside the door only on landscape screens ≤ 380 px tall.
  The monitor's phones are 849×391 and 950×427, and Pixel 5 is 851×393; on those the door (196 px off the bottom) lay
  over the card and its DECLINE. Now the door's place and the card beside it apply up to **480 px** tall
  (`index.html`); the stick's smaller size stays at ≤ 380. `cardclear.mjs` at 780×360, 851×393 and 950×427: ALL PASS.
  The harness had drifted: no race fits from the knoll, so it now drives onto the road first, as `solorace` does, and
  calls `offer()`. `cooptouch.mjs` now counts the door and its word as pads: 31 / 31. It FAILS on the old CSS
  ("over: Get out") and passes on the new.
- **`coopwet` 5 / 6, diagnosed, NOT fixed.** The trace (`coopwet.mjs` §4 now prints it) rules out the line and the grip.
  A, the Powerline backing with S held, is in R with full gas and no brake. The line holds only 3–5 kN, but A stands at
  0 km/h. Its engine bogs to ~115 rad/s (~1 100 rpm) on a half-slipping clutch (0.49). Two DIAGONAL wheels are stopped
  and the other two turn ~2 rad/s, all four touching the ground. So A is HUNG UP on the ground where it's put, not
  pulled back by B. It is the same as PLAN_wetland's "backing up a rock slab". Next: what is under / behind A at its
  spot (a lip, a rock, the clay bank); try A put 3–5 m off along the line; then whether the drivetrain's
  open-differential cross-axle case is what stops a 3 t truck there.
- **Seen, not touched**: `prodcheck`'s 5 s of W from a new game's knoll ran the car off the knoll's edge at 78 km/h and
  rolled it on the rock. The camera starts held on the view with the car side-on (`ChaseCam.hold`). It's worth your
  eye: at 55–90 km/h, a new player who holds W leaves the knoll in seconds.

- **/monitor read with the user (their session 37b8b6, the RTX 4050 laptop, co-op alone, 20:00–20:30 IST, build
  B42AWTh9)**: 142–144 fps on average, but in 7 of 32 minutes the 1 % low was 36–59 fps, about 86 frames a minute of
  ~21–28 ms. Those are 3 and 4 frames at 144 Hz, with the main thread idle: presented late, not the game's code. The
  bad minutes are 0 (the load) and 20:05–20:16. That is when this laptop was also running two headless games at ULTRA
  (`brakecheck`), the slide test, `npm run build` and `prodcheck` against the box. Afterwards, with nothing of
  ours running, the next 14 minutes had lows of 97–137. Reproduced alone it is smooth (`gcdrops.mjs`, new: the car
  carried at 22 m/s on the longest straight, 1920×1080 ULTRA, vsync kept, every frame beside the ground cache's texels
  baked). Frozen clock: 0 of 5 758 frames slow, the worst 10.7 ms. Live clock and weather: 6 of 12 952, the worst
  14.5 ms. In a REAL WINDOW with sound: 1 of 12 953, the worst 17.3 ms. The ground cache's bakes (up to 1.1 M texels a
  frame) are NOT a cause. `drivetour` (solo, vsync, 8 ways): about 1.5 frames a minute of 21–28 ms, the main thread
  idle. The CO-OP drive (`COOP=1`) on the `build:test` preview never opened its room (10 min) — not looked into.
  **Lesson: no harness runs on this laptop while the user plays on it** (the memory's note).
- **Quality AUTO: a 2-core Mali-G6xx (the friend's G615 MC2) is now WEAK → LOW** (`DeviceProfile.phoneGpuClass`). At
  MEDIUM in co-op it was 37–59 fps, lows 4–14, with stalls of 257–382 ms and almost no script time (the GPU's).
  `npm run test:gpu` 58 pass.
- **Tried and taken out**: a friend's car kept hidden until the scene's warm-up had made and compiled it (up to 3 s). In
  `joincost` at CPU ×4 it did not help (the longest task 238 ms with it, 156 without; both runs had a 1.2–1.4 s frame,
  and a friend standing by cost 6.3 against 2.8 ms a frame — noisy). OPEN, from those runs: a friend's arrival costs
  156–238 ms tasks and a 1.2–1.4 s frame here on the laptop, against REST's 77 ms on the Mac. To look at with
  `PROFILE=1` on a quiet machine.

## 0000000000000000000000 · THE HOST'S MAP IN A SESSION; WHAT THE MONITOR SHOWED; THE MULTIPLAYER LOADER; THE DAMAGE % THE ENGINE'S (2026-12-14 → 15, on the Mac)

The user: "there will be a host so only his findings will show, even if you have a lot of findings or unlocked a lot …
you unlock nothing but in the host's room he unlocked all, so you can see all — but once you go back and play solo or
become host, his unlocked won't be in yours"; then "check /monitor … you can see issues of our game and fix all"; "my
friend's phone in ultra was too bad, so he had to switch to medium … it was like 20–30 fps in ultra". Then, while it
was being checked: "in the co-op menu once they click something show a proper loader, don't allow to do anything
else"; "car won't blast right, we have removed that, only the engine will stop working — make sure the damage
percentage is shown according to the engine"; "make REST.md and commit and push all".

**Where it stands:** all of it is the GAME's side — nothing in `backend/` or `proto/`, so no server deploy is needed
for it; the client is built and put on the box by hand (§000000000's steps).

**1. IN A SESSION THE MAP IS THE HOST'S** (the game's side only — nothing new on the wire, the server untouched).
What SHOWS and what is YOURS are two things now: `Regions.unlocked` / `own`, `Landmarks.found` / `own`, `Survey`'s
shown cells / `mine` — only the OWN is kept (`oth.regions.*`, `oth.found.*`, the survey's cells), and solo they are
one and the same.

| | in a room you JOINED | in a room you HOST | solo |
|---|---|---|---|
| what shows (regions, places, explored land) | the ROOM's: what its host brought and what was done in it — not your own | the room's and your own | your own |
| your own map | as it was; it does not show | brought in: your game tells the room your regions and places as it enters (`main.ts hostBrings`, 8 a half second — the server's rate limit), your land as you drive it (the server judges cells by where you are) | — |
| you survey a tower / find a place yourself | YOURS (kept), paid; the room gets it | the same | yours, paid |
| a friend surveys / finds while you are in the room | shows, PAID to you (as before) — NOT yours | shows, paid, and YOURS: it is your map | — |
| a place of your own, reached again in a room that hadn't it | "found for your crew", nothing paid twice | — | — |
| what the room had when you came in | shows; NOT paid for, not yours ("The map here is Asha's — 3 / 15 regions surveyed") | — | — |
| ◆, cars, kits, upgrades | one wallet everywhere (as before) | | |

Who hosts: the server's word (`Ev::Host` — the world's owner while in, else whoever has been in longest); a host who
leaves: the next host's game shows and brings its own (`hostNow`). Known and left as they are: a room KEEPS what
earlier hosts brought (the server keeps the room's set — emptying it is a change of the server's); a joiner paid for a
friend's find while in the room is paid again on finding that place alone later (it was never theirs).
`scripts/harness/coopmap.mjs` — two players, each with a map of their own, 24 of 24: the host's own shown and brought
in, the joiner sees regions 0 1 2 and not their own 3, nothing paid for it; the joiner's own survey paid and kept, and
the host's too; the host's survey shown and paid to the joiner and not theirs; back in solo the joiner has 3 and 4 only;
hosting a room of their own: their own map there, none of the first host's. `coopsurvey.mjs` 32 of 32 with its late
joiner and old hand rewritten to the rule (shown, not paid for, not their own; an old hand who HOSTS brings their map);
`savecheck.mjs` as before.

**2. WHAT THE MONITOR SHOWED** (`/monitor` on the box — 46 sessions off localhost in the last day), and what was done:

| the monitor | what it was | now |
|---|---|---|
| 3 sessions with errors — 183 536 in one: `GPUCommandEncoder.finish: Unable to finish`, `createShaderModule: Unable to make shader module` | Safari 27 on WebGPU, build `DWl1C0dT` (20 h old): its device gone, every frame throwing | gone since the build after it: WebGL 2 for everyone (`devtools.ts GFX_API`); no error in any session since. Safari on WebGL 2 has NOT been seen yet — no Safari session since |
| a freeze in 8 sessions, every phone in co-op: 350–860 ms, `Promise.resolve gfx…:2569414`, standing on the pad | the gltf loader's chain: A CAR'S MODEL LOADED IN PLAY — the wrecker fetched 15 s into EVERY session, each friend's car as they arrive — baked in ONE task (`bakeVehicle`: 410 ms at a phone's speed; the fix of that morning had only taken the hulls out) | **THE BAKE CUT AT ITS STEPS** in play (`loadModels breath` / `bakeGently` — each frame gets what is left of ~11 ms after the game's own work, 3 ms at least; behind the title it is not cut: the load no slower; `?gentle=0`), the faces-in-one-plane pass and THE COLLIDER in the hulls' worker (`hulls.worker.ts`, `separateGently`, `colliderGiven`). At the CPU 4× slower: the wrecker 459 → < 50 ms, the lynx 275 → < 50 (`carloadcost.mjs`); a friend's arrival 323 → 77 ms (`joincost.mjs`); a co-op game's first 90 s: the 446 ms freeze at 14 s gone, the worst frame 100 ms (`firstminute.mjs`) |
| a Mali-G615 MC2 phone: 37–46 fps at ULTRA (the user's eye: 20–30), 1 % low 4–6; MEDIUM 37–59 — a Mali-G720 MC8 holds 60 | Quality AUTO drew ULTRA on EVERY phone (1900 × 854, 0.9 M triangles) and only the grass thins by itself | **QUALITY AUTO BY THE PHONE'S GPU** (`DeviceProfile.ts phoneGpuClass`, `quality.ts pickTier` — by the chip's name, fixed at the start, nothing moving while you play): the flagships' chips ULTRA as before, a mid-range chip (Adreno 630–724, Mali-G610 / G615 / G620 under 5 cores, G68, G76) MEDIUM — 1188 × 534, 0.59 M triangles —, an entry chip (Adreno ≤ 620, Mali-G5x, PowerVR) LOW; a level picked by hand drawn as picked; `?phonegpu=`; `npm run test:gpu` (58). The monitor's tier says ` auto` when AUTO chose it |

**2b. THE MULTIPLAYER SCREEN'S LOADER** (2026-12-14 — the user: "in the co-op menu once they click something show a
proper loader, don't allow to do anything else. now we can select or click other buttons"): a step running
(connecting, QUICK JOIN, HOST A GAME, JOIN, one of your games) puts a LOADER over the whole page — what is being done,
a moving bar — and shuts everything under it: no row hovered or clicked, the boxes disabled, no key taken (Esc among
them) — `Menu.coopWait`, `.oh-wait` / `.oh-held`. It had only written "Joining…" in the side panel, the rows live; and
once the game was going in, the screen was drawn AGAIN with live rows till the loading bar's next line replaced it — a
second click there made a second session: `coopRun` now leaves the screen shut on `Starting`. The pause menu's ONLINE ›
*Find a new public session* and *Leave* show the same (`onlineLeave`; back after 12 s if the server said no). A server
call is given up after 15 s (`api.ts call` — it had no limit: a loader that never ends). `coopmenu.mjs`: the answer to
HOST A GAME held 3 s, QUICK JOIN and JOIN clicked under the loader, keys pressed — one session asked for, none looked
for, the row the same, the rows never back while going in (15 PASS). WHOSE MAP IT IS is said to a joiner 5 s in, once
the server has said who hosts (`main.ts tellMap`) — it had been said to a HOST over their own invite code (the survey
can arrive before the host's name; `coopmenu` caught it).

**2c. THE DAMAGE PERCENTAGE IS THE ENGINE'S** (2026-12-14 — the user: "car won't blast right, we have removed that,
only the engine will stop working. also make sure the damage percentage is shown according to the engine"): fire and
the blast are off since 2026-12-13 (`Damage.ts CAR_FIRE`) — a car's end is its engine stopping; so `Damage.percent`
(the DAMAGE panel's number, and when it shows: from 60 %) is now the share of the ENGINE's health gone and nothing
else — 100 % is the engine dead, a running one 99 % at most. It was the worse of the engine and the body: a battered
body read 90 % on a sound engine. The body is still on the repair bill (`cost`), and "badly damaged" is still said for
a wheel gone or jammed. `dmgcall.mjs` (made to run on the Mac): 89 % shown at engine 108 / 1000, a battered body on a
sound engine 0 %, 100 % only dead. `skysync.mjs` minute 5 had still asked for a fire and a burnt shell — now: the
engine killed by real blows, dead on all four pages, no fire, no shell.

**3. FOUND ON THE WAY — A WRECKER TAKEN A SECOND TIME WOULD NOT MOVE** (`wreckertest.mjs` §7; the same at the last
commit — from "every player a wrecker", 2026-12-14): the bay's own wrecker, shown again the frame after ours was
taken, came back SOLID inside ours (`Wrecker.stand` made it solid whatever the bay's cover); and with `OCC_R` 5 m — the
truck is 5.7 m long — the bay's own stood up again in our tail as we pulled out (1 km/h after 2.5 s of W). Now a
covered bay's wrecker is never solid and `OCC_R` is 7: taken again it drives 14 m in 2.5 s. The harnesses that had
drifted, brought up to what the game does: `wreckertest` (the wrecker home AT ONCE since 2026-12-13, not "left where we
left it"), `mapfog` (the six petrol stations shown under the fog as the garages are), `explore` (a new player's ◆ 100;
the tow's 25 ◆ gone with CALL HANK; buying a car from the pause menu's GARAGE gone with that entry — `garagetest`),
`coopsurvey` (above); `coopsuite.sh` runs `coopmap` too.

**4. CHECKED** (the Mac, headless Chrome, the dev server; `tsc` clean, `npm test` 890 PASS, the wire 186):
- SOLO: `garagetest` 18, `hanktest` 39, `compram` 13, `newgame` 14, `benchcount` 35, `collidecost` 8, `winchtest` 19,
  `wreckertest` 37, `savecheck` 20, `mapfog` 8, `towtest` 23, `climbout` 70, `explore` 17, `dmgcall` (every line OK),
  `carloadcost` / `firstminute` / `joincost` (above) — all pass.
- CO-OP, the whole suite (`coopsuite.sh`, 35 tests, each on a fresh server, no server panic): `coopsession` 32,
  `coopmenu` 15, `coophost` 15, `coopmap` 23, `coopcrate` 15, `coopgarage` 17, `coophill` 14, `coopkeepdamage` 6,
  `coopplane` 3, `coopplanedrop` 8, `coopplane4` 8, `coopwalkcar` 10, `coopwreck` 13, `cooptouch` 31, `coopstrangers`
  64, `coopsurvey` 32, `coopevent` 93, `coopdrop` 47, `udpcheck` 22, `skysync` 48, `towtest` 23, `winchtest` 19,
  `compwinch` 8, `coop` 9, `posejump` 3, `coopram` 13, `coopram4` 26, `coopdoor` 34, `coopvanish` 3, `coopfuel` 8,
  `coopchute` 20, `coopwrecker` 29, `coophank` 22, `coopall` 286 — ALL PASS. Brought up to the game on the way:
  `cooptouch` (CHAT is its own button since 2026-12-13, off the wheel — its step 1b had failed since, and left the
  wheel open over step 4), `skysync` (no fire — 2c). `coopdoor`'s "sat at its wheel" failed once in the suite and
  passed alone (34): a third climb-in not finished in its 270 frames with the machine loaded.
- **OPEN — `coopwet` 5 / 6, NOT from this work** (the same at the last commit 6748ffa and at this morning's 3d1c6ac,
  before the speeds — run against each in a side checkout): the Powerline on the dry, backing away with the bogged E30
  on its line, draws it 2–4 m and then both stand still (A at 0 km/h for 25 s; 14 m and 33 m on 2026-12-13, on the
  laptop, and here once when the E30 happened to stop on a shallow). The same kind as PLAN_wetland's "A ran out of
  grip". Next: the pull A can give in reverse against a car bogged in 0.7 mud (`Winch.pull` — `K_TOW` 9 000 N/m,
  `TMAX` 42 kN; the towed car's wheels in the mud in neutral) — the user's "others with powerful cars can help".
- Seen in `cooptouch`'s shot, not touched: on a phone an event's OFFER card (ACCEPT / DECLINE) lies under the GET OUT
  button when the car stands still — DECLINE is hard to tap (`cardclear.mjs` is the place to check it).
- The production build made (305 files, the hulls' worker bundled). NOT VERIFIED IN A BROWSER: `prodcheck.mjs` (three
  cars, the bike, on foot) said "did not start" for all five with no page error, failed request or warning listed —
  it waits on `window.__oth`, the developer's hooks, which are off in a production build since 2026-12-13; the check
  needs a start mark the production build has (the `oth:shown` performance mark, as `dmgcall.mjs` waits on).

**5. COMMITTED AND PUSHED (2fdc3bb, `outland-handbaked` and `main`) — NOT ON THE BOX.** The user: "just make REST.md
and commit and push and stop". The box still serves the build before this one (`index-CGpUlRM7.js`). LEFT, in order:
`prodcheck` made to work on a production build and run; the client built and put on the box (§000000000's steps —
nothing of the server's changed, so no server deploy); then `/monitor` read again — new sessions' rows should read
the new build, a tier ending ` auto` on a phone that never picked one, and no `Promise.resolve` freeze of 350–860 ms
when a friend's car or the wrecker comes in; the friend's phone at MEDIUM-auto; `coopwet`'s tow; the offer card under
GET OUT on a phone.

NOT measured on that phone: what MEDIUM holds there now that the freezes are out (the monitor will say — its next
session's row reads `medium auto`). What a friend costs each frame at the CPU 4× slower: 1–2 ms of the thread
(`joincost.mjs`); draws 168–241 on the pad — not a draw-call problem. LEFT: the frame a friend's car is first drawn
(70 ms at 4×: its buffers and texture to the GPU at once); the first key's sound start (94 ms at 4× — in a real game
that is PLAY's press, under the title); the monitor cannot tell CPU from GPU (a `cpu ms` in the report is a change of
the server's).

## 000000000000000000000 · A SEAT AT EVERY CAMP AND LOOKOUT; ONE PROGRESS, SOLO AND CO-OP (2026-12-14, late, on the Mac)

The user, twice: "did you add the bench in all camps, and proper sit animation, and in a bench max 2 people can sit …
make sure all camps and view points has it"; then "check how data is saved, progress and all — does co-op progress save
in solo as well … all earnings in co-op and solo must be one progress; in solo when you continue you start from where you
left, but in co-op the user will spawn next to the host; other than that all are shared".

**The seats — what was missing, and what is there now** (`benchcount.mjs`, new: the count, the two-a-bench rule, shots)

| where | before | now |
|---|---|---|
| the 9 campsites | their logs (2 each) | + their folding CHAIRS, one place each (`Kit.campChair` → `seatHere`) |
| the survey camp | nothing | its chair |
| the Wardens' camps (the ruins', the start's outpost — 11) | nothing: built by no place | the kit's two logs (`Landmarks.CAMP_SEATS`, `campSeatsAt` — `World`) |
| the player's own camp | nothing | its two logs while it stands (`main.ts pitchCamp`), gone when packed up |
| the 2 valley viewpoints | a bench each | as before |
| the 21 outland lookouts | 14 had a bench: 5 on a shoulder too steep for the first eight places, and 2 more, had none | all 21 (`Wonders.lookout`: more places tried, the most level taken) |
| the cabins' yards | nothing | the chairs on the ground; the Pond Cabin's two on its PORCH are not seats (the porch is no floor) |

31 seats / 62 places → **67 seats / 125 places**. `benchall.mjs` sits on and leaves every one of them.

- THE WARDENS' CAMPS LIE ON THEIR SLOPE (`Wardens.tiltCamps`): a camp's kit is flat, set at its middle's height, and the
  outland's camps stand on ground sloping up to 12° — 2 m from the middle the fire and the logs were up to 0.6 m in the
  ground or over it (7 of them; nothing to sit on, and the camp looked sunk). The kit is laid on the plane of the ground
  under it (the piece's own tilt), the fire, the lantern's light and the seats with it (`Landmark.tilt` — Props,
  `campSeatsAt`). Level ground (the valley's camps): as it was. Nothing a frame.
- TWO TO A BENCH, at most: a seat has one place (a chair) or two (a log, a bench — `Benches.spots`); a place another
  player is on is not offered; with both taken a third gets no button. NEW: two who press SIT on ONE place in the same
  moment (before either saw the other there) — the one who goes second gets up again by himself (`BenchesHost.rival`,
  `Remotes.sitters`; the lower session id keeps the place). Checked: `benchcount.mjs` §3, `coopbench.mjs`.
- The clips (`sit_down` → `sit_rest` looped → `sit_up`, `rest.glb`) as they were: `benchtest.mjs`.
- NOT done: the cabins' porches as floors; a companion who sits with you.

**The saves — what is kept, and where** (all in this browser's localStorage; `savecheck.mjs`, new)

| what | key | solo | co-op |
|---|---|---|---|
| money, cars bought, upgrades, kits, cans, a parachute | `overhill.journal.v1` | kept | THE SAME |
| regions surveyed, places found, the survey's notes, the Wardens' vaults | `oth.regions.*`, `oth.found.*`, … | kept | YOUR OWN, kept — a room SHOWS its host's map, which never becomes yours (§0000000000000000000000) |
| each car's damage, each car's petrol | `overhill.damage.v1`, `overhill.fuel.v1` | kept | THE SAME |
| the car picked, its paints, the settings | `overhill.settings.v1` | kept | THE SAME |
| WHERE YOU ARE, the hour, your camp | `overhill.progress.v1` | kept — CONTINUE goes back there | NOT written: set down BY THE HOST, the room's hour |
| metres driven, time played | `overhill.progress.v1` | kept | NEW: added to the journey's totals (its place untouched) |
| event rewards (titles, paints, gear), friends | the SERVER, by account | — | kept there |

So it already was one progress, with two gaps, both fixed:
- A PLAYER WHO HAD ONLY PLAYED CO-OP had no CONTINUE on the title — only NEW GAME, which erases everything. Now
  CONTINUE shows whenever there is anything to keep (`Menu.ts`: "solo · N ◆ kept"): a solo game from the start, with it all.
- Co-op's driving and time were not counted: now added to the journey as it saves (`main.ts save`, `coopKept`).

Not a bug, but to know: IT IS THIS BROWSER'S. Another phone or a cleared browser starts empty — only the account's event
rewards are on the server. The server's save API (`PUT /v1/saves/:player`) exists and is not used yet: moving the
progress there (so it follows the account to any device) is the next step if wanted — the user's decision.

**Checked** (headless Chrome, the dev server; a fresh local server for the co-op ones) — `benchcount.mjs` ALL PASS (a seat
at 9 / 9 campsites, the survey camp, every Wardens' camp, 2 / 2 viewpoints, 21 / 21 lookouts; the own camp pitched, packed,
pitched; two to a bench, a third refused, two on one place — one up; one sat at each kind); `benchall.mjs` ALL PASS (125
places on 67 seats, 751 checks: the button, sat on what is under him, stood on what is solid, walks off); `benchtest.mjs`
KIND=view / camp / lookout ALL PASS (PORT=5200 — it defaults to 5201); `coopbench.mjs` ALL PASS (its player now put 0.9 m
before the log: a chair was nearer at 1.4 m); `savecheck.mjs` ALL PASS (solo: left 1.3 km out, CONTINUE 0.5 m from there,
the money and the hour with it; co-op: set down 7 m from the host, 1.85 km from where solo was left, the same wallet,
◆ 200 and a region earned there; solo again: where SOLO was left, with co-op's money and region; a co-op-only player:
CONTINUE on the title, into solo with it all); `newgame.mjs` ALL PASS; `zfightbuilt.mjs` 0.50 m² as before; `tsc` clean.
Not run: the whole co-op suite, a real phone.

**Left**: commit, push, the client on the box (nothing of the server's changed).

## 00000000000000000000 · THE CARS AT 55–90 KM/H (2026-12-14, night, on the Mac)

The user, after driving the 32–56: **"i drive around and still the speed feels slow make 60 -90, differs for other
cars, max low 55 max high 90. make sure upgrade works accordingly. do it for all cars, dont have same speed setting for
all cars"** — read as: the lowest top speed (the slowest car, stock) 55 km/h, the highest (the fastest, fully upgraded)
90, real speeds.

- **The range** (`gameplay/vehicle/speed.ts`): stock **55 … 65 km/h**, the cap **90**. Each car's own from its sheet
  (`stockLimitKmh`): its real top speed read across three points (89 → 0, 170 → 0.85, 235 → 1 of the range — the
  thirteen 4×4s between 125 and 165 km/h spread over 4 km/h instead of 2), less 1 km/h a tonne over the lightest's
  1.2 t. Powerline 55.0, Boar 55.9, Woodbox 56.5, Eighty-Eight 58.6, Wrecker 58.7, Lynx 59.2, Seventy 59.3, Steppe /
  Guardian 59.5, Scoutling 60.4, Forty-Five 60.8, Geländewagen 61.2, Wagon 63 61.3, Forty 61.5, Sierra 61.7,
  Grandwagon 61.9, Squarebody 62.0, Bronc and the G-wagen (its two bodies, one sheet) 62.6, Wayfarer 63.2, E30 65.0.
- **The upgrades on it** as before — the engine × 1.10 / 1.20 / 1.33, the gearbox × 1.02 / 1.04: fully upgraded
  **76.1 (Powerline) … 89.9 (E30)**, the G-wagen 86.6; no car reaches the cap before its last level, so every level
  of both parts adds speed on every car.
- **The dial × 1.6** (`SPEEDO`, was × 2.5): at a car's limiter it reads what it read before — the start's car ~100
  stock, ~137 fully upgraded; the E30 104 → 143. (The user's numbers were taken as real speeds; an honest dial is
  `SPEEDO = 1` — one number.) The garage's figures follow it (0–60 and the stop from 100 are the dial's).
- **Reverse** at half the limiter, never over 30 km/h (`REVERSE_MAX`); the heavy trucks' reverse gears top out first
  (the Powerline's at 13, the Woodbox's at 16 — their gearing, as before).
- **Down a hill** as built that afternoon, at the new speeds: 20° with the gas floored 8–18 % over and steady, 30°
  with the pedals up 0–24 % (the G-wagen fully upgraded 102 km/h there).
- **With it**: the solo race's clock × 1.35 on the GPS's estimate (`SoloRace.SLACK_K`; at the old × 1.15 the harness's
  driver made it with 6 s in hand), the companion's car 28 m/s at most. The events' limits untouched (a careful drive
  at 5 m/s: far more room now — they only cut off a player who has stopped) — NOTHING OF THE SERVER'S, no server deploy.
- **Checked**: `npm run test:upfeel` (all 22 cars: every stock limiter in 55 … 65 and its own, every engine and gearbox
  level raising it and none over 90, each car floored reaching its limiter stock and fully upgraded, reverse, the
  hill, every part's levels still felt), `test:upgrades`, `test:drivetrain`, `tsc`. In the game, headless:
  `speedcheck.mjs` — its flat runs moved to an AIRSTRIP (nothing steers there, and at 60 km/h the flattest road's verge
  stones are met within 40 m) — the G-wagen 61.9 of 62.6 (the dial 99), 0 → 60 in ~5 s, the boost never past it,
  reverse 29.5, fully upgraded 85.4 of 86.6 (the dial 137); `CAR=powerline` 54.2 → 74.9, `CAR=e30` 64.5 → 89.1;
  `solorace.mjs`, `garagetest.mjs` (0–60 on the dial 2.38 s → 2.06 s with Stage 3) — all passing.
- **Committed 088f302, pushed** (`outland-handbaked` and `main`; no server build) **and the client DEPLOYED** to the
  box's test site (`web.new` → `web`, the one before `web.old`). There, headless: PLAY, W off the knoll — the dial to
  100 in 3 s (62 km/h real), no page errors.
- **Not done**: the whole map driven at these speeds (`drivetour.mjs`, `waytour.mjs` — the frame drops and the streaming
  of the physics circle were last measured with the cars held to 24–48), co-op's harnesses (events' courses at the new
  pace), a phone.

## 0000000000000000000 · THE ROTATE SCREEN (2026-12-14, evening, on the Mac)

The user: **"in mobiles first show a rotate screen first"**.

- **What it is**: a phone held upright sees ROTATE YOUR PHONE over the whole screen — a phone turning on its side, the
  title, "Beyond the Ridge is played sideways. If it doesn't turn, switch off the rotation lock." — before anything
  else: it is IN THE PAGE (`index.html` `.oth-rotate`), shown by a media query alone (`orientation: portrait`, a coarse
  pointer with no hover, ≤ 600 px wide — a phone; not a tablet, not a narrow desktop window), so it is up before the
  game's code has come down and gone the moment the phone is turned.
- **Its button** (`src/ui/rotate.ts`, called first thing in `src/main.ts`): TURN IT FOR ME — full screen and the
  orientation locked to landscape, only where the browser can (Android's Chrome, the page not framed: it turns even with
  the phone's auto-rotate off; never on CrazyGames — full screen is theirs; iPhone has no such lock, the button isn't
  there). **MANDATORY** (the user, later: "remove the play upright button, make rotate mandatory" — the PLAY UPRIGHT
  button it first had is gone): no way past it but turning the phone; nothing under it gets a touch or a key (caught
  at the window before the game listens). Coming up IN PLAY (the phone turned upright while driving) it PAUSES the
  game (the `Pause` key, as pressed). A phone whose rotation lock is on and whose browser can't turn it (iPhone) must
  switch the lock off — the line under the title says so.
- **Off**: `?rotate=0`; and under automation (`navigator.webdriver`) unless `?rotate=1` — the harnesses that shoot and
  tap an upright phone (`garageui`, `garagemem`, `uishot`, `phonepads` …) see the game as before.
- **Cost**: nothing a frame (a hidden element; the screen's own animation runs only while it is up, over a covered game).
- **Checked** (`scripts/harness/rotatecheck.mjs`, headless, a phone emulated): up with the game's code held back, over
  the whole screen, its type ≥ 12 px; gone turned sideways; turned upright in play — the pause menu up under it; mandatory — no
  button but the one that turns it, taps all over and Escape leave it up and the menu under it as it was; TURN IT FOR ME refused by the desktop's Chrome does no harm; never on a
  desk, a narrow desktop window, a tablet, a phone already sideways. **Committed cf01768, pushed, the client DEPLOYED**
  to the box's test site — there, a phone emulated: the screen up 0.8 s into the visit, gone sideways with the title
  under it, no page errors. NOT on a real phone yet — the turn-it-for-me lock
  above all (Android) and iPhone's Safari are the user's to try.

## 000000000000000000 · THE CARS QUICKER, HELD DOWN A HILL (2026-12-14, afternoon, on the Mac)

The user, after the map's size against the morning's limits (11 km across: 21 min in the default car): **"set it to
32-42 stock, cap 56 and deploy, make sure all the other car has its own specifications and upgrade works accordingly,
also downhill must also work like in over the hill"**, then **"if its downhill then it may past the limit because
gravity right"**.

- **The range** (`gameplay/vehicle/speed.ts`): stock **32 … 42 km/h** (the dial 80 … 105), the cap **56** (140). Each
  car's own from its sheet — its real top speed 95 … 235 km/h read across the range, less 1 km/h a tonne over 2 t:
  Powerline 32.0, Boar 32.6, Woodbox 33.1 … the G-wagen 39.2, the E30 42.0; no two the same but the G-wagen's two
  bodies (one sheet) and the Forty / the Geländewagen (155 km/h both). The upgrades as before on it: the engine × 1.10 /
  1.20 / 1.33, the gearbox × 1.02 / 1.04 — fully upgraded 44.3 (Powerline) … 54.2 (the G-wagen), the E30 at the cap
  (its last gearbox level adds no top speed with the engine at 3: the pull only).
- **Down a hill** (`VehicleSim.governed`, `speed.ts HOLD_FROM` 1.02 / `HOLD_FULL` 1.45). What Over the Hill does, as far
  as it can be read (nothing public says it outright — the community's class sheets: a limiter that cuts the gas, top
  gear ~20–28 : 1 against a 4 000–5 000 rpm limit): a slope carries its cars past the limiter, their short gearing
  holds them some 20–30 % over at most. Ours: past the limiter the brakes are eased on by how far over it is (from 2 %
  over, full at 45 % — steady, the pedal's lag looked ahead of), through the wheels, gas or no gas, forward and backing
  (half the limiter); not in the air, not on a tow. Measured, every car, stock and fully upgraded, on dirt: **20° with
  the gas floored 7–18 % over and steady; 30° with the pedals up 0–25 % over** (1st gear's engine braking does much of
  it); backing down 20° under 65 % of the limiter. Where the tyres can't hold it slides, and a fall is a fall: the
  "121 on the dial" seen on the live site that morning was the car in the air off the knoll's crag — on its wheels
  down the knoll's side it is held at 43 of 39 km/h now.
- **With it**: the solo race's clock × 1.5 on the GPS's estimate (was × 1.8 — `SoloRace.SLACK_K`), the companion's car
  19 m/s at most (over the 56). The events' limits left as they were (a careful drive at 5 m/s: more room now) — so
  NOTHING OF THE SERVER'S changed, no server deploy.
- **Checked**: `npm run test:upfeel` — new: every stock limiter in 32 … 42 and its own, every engine and gearbox level
  raising it, never over 56 (`PARTS=limit`); the hill (`PARTS=hill`: its own long slope, `TRACE=1` the run a half
  second); with the rest of it (each car at its limiter stock and upgraded, reverse at half, every part's levels felt):
  all 22 cars pass; `test:upgrades`, `test:drivetrain`, `tsc`. In the game, headless: `speedcheck.mjs` (the limiter 39.2:
  39.4 held on the flat, the dial 100; the boost never past it; reverse 19.4; engine 3 + gearbox 2 → 54.2, 52.7
  reached; off the knoll and down the steepest road held — judged with three wheels down), `solorace.mjs` (won with
  1:25 to spare, lost when let run out), `garagetest.mjs` — all passing.
- **Committed cbdc071, pushed** (`outland-handbaked` and `main`; no server build) **and the client DEPLOYED** to the
  box's test site as before (`web.new` → `web`, the one before `web.old`). There, headless: PLAY, W off the knoll —
  the dial up to 108 against its 98 (10 % over, held), no page errors.
- **What bites**: `upfeel.test.ts`'s `straight` (the pull back to x = 0) turns a car off the side on a run longer than
  ~15 s at speed — the hill's runs steer by their own; the knoll's side ends in a crag (the harness's first run falls
  off it: by design, its speed in the air not judged).

## 00000000000000000 · THE BENCHES AND THE SPEEDS CHECKED (2026-12-14, midday, on the Mac)

The user: "check latest commit … animation for sitting on a bench, the button by the bench, benches in camps and all
nice view areas, the speed reduced — check all working, check for any bugs and fix it".
- **Run and passing as committed**: `tsc`, `test:upgrades`, `test:upfeel`, `test:drivetrain`, `test:wire` (186),
  `events.mjs --check`, `cargo test` (77 + 4 flow + the golden — a DEBUG build: `--release` has no `flat` map, its three
  flow tests fail by that alone), `benchtest.mjs` KIND= view / camp / lookout, `coopbench.mjs`.
- **EVERY SEAT SAT ON AND LEFT** (`scripts/harness/benchall.mjs`, new: the 62 places of the 31 seats — the button, sat,
  the feet on what's under them, stood on what's solid there, walks off). As committed 11 fails, three faults:
  1. **Stood up off a lookout's DECK → set down on the land under it**, 6 m and 10.5 m down (the two deck lookouts,
     (−680, 619) and (−3540, −2870)): the step on after standing went to `map.height`.
  2. **Stood up by a camp's fire → INSIDE its ring's box, unable to move** (Riverbend Camp's logs, three of four
     places; Hollow Camp's stood in a prop's box): the step went half a metre straight on whatever stood there — the gap
     between such a log and its fire is 0.43 m, a walker is 0.6 m across.
  3. (the probe) **the pause menu's and the map's keys stood him up** — W / S / the arrows / E behind them.
  Fixed in `Benches.ts`: the place to step to is LOOKED FOR (`exit` — `EXITS`, the nearest first: straight on, then
  aside along the seat, then further), where his capsule meets nothing static (`Physics.standFree`, new) and the floor
  is the seat's own (a deck's top by `Physics.surface` from above; on land the land itself, never a prop's top); the
  keys only when they are the game's (`keys`: no pause, map, quest log, how-to, note, garage, film). After: 370 PASS,
  nothing stuck, nothing dropped.
- **CO-OP: the stand-up seen late, then a jump**. Sat was said in the pose (`SIT_ROLL`) for as long as `Benches.sitting`
  — the walk to the seat and the whole stand-up too — so the others' screens held him resting till he was free again,
  THEN played their own 1.45 s stand-up at the seat while he walked off, and jumped him to where he was. Now the pose
  says `Benches.seated` (sitting down or resting only); `coopbench.mjs` grew the check (B stands and walks at once: A
  sees him up by then and 0.03 m from where he is). And `Remotes`: sat, then taken into a car by an event's start, he
  no longer "stands up from a bench" the next time he is on foot (`sitOn` let go off foot).
- **The hulls' worker that fails** (`loadModels hullsOffThread`): left set after an error, so every later car waited
  out its 8 s; now let go (the hulls then cut on first use, as before the worker).
- **THE SPEEDS in the game** (`scripts/harness/speedcheck.mjs`, new — the scratch `_speedcheck` kept as a harness): the
  offroader on the flattest straight 31.1 of its 31.6 km/h, the dial 78; Shift (the boost) 31.6 — not past it; reverse
  15.6 (half); engine 3 + gearbox 2: limiter 43.7, reached 43.2, the dial 108. Down the steepest road (52 m in 224 m)
  with W held: 41.6 on the stock limiter's 31.6 — the limiter only eases the throttle off, a hill carries the car on
  (as designed; said, not judged). Nothing to fix.
- The three new harnesses of the night had Windows' Chrome path only (`benchtest`, `coopbench`, `coopsteer`): now by
  platform, as the others.
- **Left / to know**: a level bench on a side slope leaves the low end's sitter's feet 0.26–0.33 m over the land
  (Eagle Point, two lookouts — `benchall` allows 0.35): the bench's own placing, not moved. The server is NOT touched
  by any of this (nothing on the wire, no file the pipeline watches); it already runs the events' new time limits of
  §00000000000000 (`main` at ac4dfbc, run 49157677631). The client's deploy is the box's test site only
  (`npx vite build`, dist/ → /srv/beyondtheridge/web).
- **Committed 1cefd41, pushed** (`outland-handbaked` and `main` — no server build: nothing it watches changed) **and
  the client DEPLOYED** to the box's test site: the build copied beside the live one (`web.new`, 304 files), swapped
  in, the one before kept as `web.old` (the rollback). Checked from here in headless Chrome: the title in 15 s, PLAY
  into the game, a short drive, `hulls.worker` and `rest.glb` fetched, no page errors (the one 404 the old optional
  `engine/bank/cars.json`). The benches themselves not sat on there (the production build has no `__oth` to go to
  one by) — by hand.

## 0000000000000000 · THE LAST FREEZES, SIT AND REST ON A BENCH, 4 GB RAM AGAIN (2026-12-14, 02:00–08:00)

The user: "the freeze issue is 90 % fixed but there is still 10 % … fix fps issues and drive around … add new animation
for sitting and resting, users can sit on any bench … put bench in all view points and camps … check fps for that …
reduce RAM so that a 4 GB Chromebook can easily play".
- **THE FREEZE** (the monitor's recorder: one player's 820 ms at 52 km/h, "744 ms Promise.resolve" in the gltf loader).
  Every vehicle model loaded in play (a garage's wrecker as you come within 400 m, another player's car) blocked one
  frame for 350–670 ms (`scripts/harness/_loadcost.mjs`, `_loadprof.mjs`): `loadVehicle`'s `{ ...m, hull }` READ every
  lazy getter of the model — its hulls cut there and then (`bodyHulls` ~460 ms), its collider. Now the model is
  added to (`Object.assign`), and the HULLS ARE CUT IN A WORKER (`gameplay/vehicle/hulls.worker.ts`, `loadModels
  hullsOffThread` — `?hulls=old` as before; no worker: cut on first use as before): 130–230 ms left (the bake itself).
  Then driving toward a garage (`scripts/harness/_approach.mjs`): two 480 / 600 ms frames — each ONE SHADER PROGRAM
  LINKED on the main thread (18–25 KB fragment shaders; PlayCanvas always sets a shader with asyncCompile false, though
  the device has KHR_parallel_shader_compile). Now the WARM-UP's draws link in parallel (`gfx/scene.ts
  installParallelWarm`: in the warm layer the shader set async, the draw skipped till linked, the instance kept —
  `warmBegin`), `?parlink=0` the A/B: on that drive long frames 8 → 2 (the two left: the harness's own first key and
  its profiler), the load 1.7 s quicker (26.8 → 25.1 s), the picture the same. And the wrecker's model fetched at a
  quiet moment (15 s in, paused or standing 1.5 s — `main.ts wreckerFetched`, `?wreckerfetch=0`), its shaders compiled
  hidden first (`Wrecker`'s `compile` — renderer.compileAsync).
- **SIT AND REST ON A BENCH** (`Benches.ts`, `benchSeats.ts`, `?benches=0`): every bench and log seat a place builds
  says where it is as it's built (`seatHere` → `Landmarks.seats`): the viewpoints' benches, every camp style's log seats
  round the fire, the river shelters' log — and a NEW BENCH AT EVERY OUTLAND LOOKOUT (`Wonders.bench`: on the deck
  over the brink, or past the road's end by the cairn, on level ground, clear of the cairn and the pole): 31 seats.
  On foot within 1.6 m: the crates' button over it, SIT (E, a click, a tap); he glides to it, sits down, RESTS (a loop:
  breathing, looking slowly round), and at E / the button / a step / a jump stands up and steps clear. Two to a long
  bench, side by side. The clips made in Blender: `scripts/oth/fight.py SET=rest` → `rest.glb` (113 kB — sit_down 1.5 s,
  sit_rest 6 s, sit_up 1.4 s). Eagle Point's bench was half buried (built at the place's centre height on a slope):
  now on its own ground. CO-OP with NOTHING NEW ON THE WIRE: sat is said as a ROLL of the walker's pose about the way
  he faces (`SIT_ROLL`, net/pose.ts) — which a heading or an aim never has; `Remotes.sitStep` seats them, and a seat
  someone sits on is not offered. The camera stays behind him (not the door's camera). Cost: the scan 7 µs, 5 a second;
  the benches' boxes in the places' own draws. `scripts/harness/benchtest.mjs` (KIND= view / camp / lookout) ALL PASS,
  `coopbench.mjs` ALL PASS (B sits, A sees it; A sits beside; B stands).
- **4 GB RAM AGAIN**: since "WebGL 2 for everyone" (11b5a03) the LEAN BUFFERS were off — they ran on WebGPU only — so
  PlayCanvas kept a CPU copy of every buffer (103 MB, `memmap.mjs`) and the static geometries kept their arrays: the
  heap 496 → 663 MB at `?mem=4`. On WebGL2 the buffer is sent once (`WebglBuffer.unlock`) and only a restored context
  reads the copy (a lost device reloads the page): now lean there too (`?lean=0` the A/B). `ramtotal.mjs "mem=4|mem=4&lean=0"`:
  heap 663 → 485 MB, the whole of Chrome after a lap 1 565 → 1 397 MB; the same picture (`pixcmp.mjs`: max 1 of 255 on
  three views, the spawn's own noise bigger than the difference); `damagetest.mjs` the same with and without (its fails
  are older — no fire since 11b5a03, the speed limit); `garagemem.mjs` PASS.
- **THE MAP DRIVEN** (`drivetour.mjs`, the harness build `npm run build:test` on `vite preview` :4174 — the production
  build has no `__oth`; SHARD 0/4 — 35 ways, every 4th track and road; ULTRA, the player's own settings): 46.4 km,
  2 001 045 frames, p50 2.6–3.9 ms, p99 4.3–6.1, ONE frame ≥ 40 ms (41 ms, road 44). From road 8 on hundreds of
  "stuck" resets: the TANK RAN DRY (~30 min a tank — docs/PLAN_fuel_chute.md), the harness repaired but never filled
  it; now each way begins full. Driven by hand there: 35 km/h up the road. A second run, the outland roads only
  (SHARD 1/4), refuelled: 18 roads, 53.2 km, 1 370 253 frames, p50 2.9–3.7 ms, 19 resets (one a road), 12 frames of
  40–56 ms (0.0009 %) — all (native): GC / the GPU's, no game function in them. Nothing of the game's own to fix.
- **Deployed** (3d1c6ac, the client only — nothing on the wire changed): the live site loads to play in ~55 s from
  the box, `hulls.worker` and `rest.glb` fetched, no errors (one 404, older: `engine/bank/cars.json`, optional).

## 000000000000000 · EVERY PLAYER A WRECKER; THE OTHERS' WHEELS STEERED THE RIGHT WAY (2026-12-14)

- The user: "A and B press F at the wrecker … in A's screen he is in his own car, in B's both in the wrecker … each user
  must be in a wrecker, each one's own car where they parked it … buy A a different car, B another, check all cases".
  Found by playing two (`scripts/harness/coopwrecker2.mjs` — SAME: both press F at once; APART: B comes while A sits in
  it — CARA / CARB the cars): at once, BOTH WRECKERS IN ONE PLACE (each game set its own in the bay, inside the other's
  solid); the one set aside landed half in the shed, and a car in a garage is drawn on nobody else's screen
  (`Remotes.inBay`) — the "vanished" car; apart, the bay stayed empty for B while A had its wrecker anywhere.
  Now (`Wrecker.ts`): a bay has a wrecker whenever none — ours or another's — stands within `OCC_R` 5 m of it;
  taken while another's stands there, ours is set down IN LINE with it (`spotBy`: ahead, behind, then beside; never in
  a shed or on its circle — `inShed`) and we walk to its door (`getIn(far)`); two taken at the same moment: the
  later sid's stands aside. F within `COVER_R` of such a bay's door takes one before a seat in theirs.
  `coopwrecker2.mjs` ALL PASS (bronc + e30, boar + lynx), `coopwrecker.mjs` ALL PASS (its bay check now: a fresh one).
- "When B turns right moving forward, A's screen shows his wheels turned left": `RemoteCar.pose` steered the drawn
  wheels by the bicycle model with the yaw's sign the other way round to the sim's (+ steer is right); in reverse the
  error cancelled. Now −w, the speed signed by which way it rolls (`rollDir`). `scripts/harness/coopsteer.mjs`: B
  forward and back steering each way — the old code fails forward only, the new passes all four.

## 00000000000000 · THE CARS SLOWED, OVER THE HILL'S WAY (2026-12-14)

The user (a friend: "cars are too fast for this game … reduce the overall speed like in Over the Hill … upgrades must
work based on that … every car its own … the speedometer shows like 100 but it's actually like 40"; the range chosen:
~28 → 48 km/h stock → upgraded). Over the Hill (the community's figures, overthehill.app): a SPEED LIMITER per class that
cuts the throttle — Trail 27 / 31 / 34 km/h, Wagon 29 / 32 / 36, Workhorse 22 / 25 / 29, Expedition 20 / 23 / 27
(stock / Engine Stage 2 / 3).

- `frontend/src/gameplay/vehicle/speed.ts`: every car's stock limiter from its real top speed and weight (24 … 36 km/h —
  the Boar, the Woodbox, the Powerline 24; the E30 36), the ENGINE's stages × 1.10 / 1.20 / 1.33 and the GEARBOX's ×
  1.02 / 1.04 on it (`upgrades.ts speedLimitKmh`, ≤ 48): fully upgraded 33 … 48. The car is the same simulation, only
  held (`VehicleSim.speedLimit` / `governed`: the throttle eased off over the last 8 % below the limit, judged a third of
  a second ahead; reverse about half of it). Set by `Vehicle` on the car you drive (the bare model unlimited: the
  physics' tests drive it flat out).
- THE SPEEDOMETER × 2.5 (`SPEEDO`): the HUD's number and the cockpit's needle (a car's — the plane, the bike, on foot
  as they are), the garage's TOP SPEED (60 … 120), its 0–60 and its stop from 100 on that dial. The upgrade lines say
  what each adds to the top speed.
- What ran on the old pace: the events' time limits (`speedForLimit` race / drop 9 → 5 m/s, convoy 7 → 4, climb 4 → 3 —
  docs/events/*.md, `events.mjs` → `proto/events.json`: DEPLOY THE SERVER), the solo race's clock (× 1.8 the GPS's
  estimate), the companion's car (≤ 17 m/s, was 45 / 60). Damage is as it was (a wall at the new top speeds does less).
- Checked: `upfeel.test.ts` — every car held at its limiter stock and upgraded (within −1 %), the upgrade ≥ 15 % more,
  reverse about half; in the game (`_speedcheck`, scratch): the offroader 31.1 km/h — 78 on the dial —, 43.2 with engine
  3 + gearbox 2 — 108.

## 0000000000000 · CO-OP FIXES FROM PLAYING WITH A FRIEND, NO FIRE, WEBGL 2 FOR EVERYONE (2026-12-14)

- **Ramming in co-op (143 → 60 fps):** a blow's dent was 10–26 ms at once on both screens (`Damage.dent` / its facing field). Now a JOB
  worked through over frames (`Damage.work`, 1 ms a frame — 2 when queued; `flush()` before a snapshot), the facing field built once a
  model and shared (`FACES`), a slice a frame before the first blow (`faceStep`). The same dents to the vertex (`dentcost.mjs`: blows 1–2 ms
  summed, the longest frame round them 14 ms, positions identical).
- **A car thrown by a collision:** another player's car's solid (`Remotes.solid` with a velocity) now EASES to its pose — a step's move
  held to its speed + 6 m/s, the climb 4 m/s, the turn 5 rad/s (`ease`, `SOLID_*`); our car's lift and tip off a push capped
  (`Vehicle.pushWatch`, `CAR_LIFT`, `CAR_TIP`). `coopfly.mjs` (`SLOW=4`): throws 1.7–2.4 m → ≤ 1.1 m.
- **No fire, no blast** (the user: smoke is enough): `Damage.ignite` / `explode` off unless `?carfire=1`; a dead engine is 100 % and gets
  Hank's TOW (as a burnt shell did). **Out of the garage after Hank's tow:** set down past the yellow circle (`clearSpot`, `garageQuiet`).
- **The wetlands' blue paint gone:** their bed dark silt (`Terrain.ts` BED); only the water sheet is blue. (Left: from above a few sheet
  edges show straight steps — the sheet's level cells, `WetLv`.)
- **WebGL 2 for everyone** (`devtools.ts GFX_API`, `VITE_GFX_API` in `frontend/.env`, `.env.example`; `auto` the old choice; SETTINGS'
  Renderer hidden). The monitor showed Macs' WebGPU throwing ~180 000 "GPUCommandEncoder.finish" errors in a session.
- **A phone's white world** (an Adreno 750): WebGL 2 without `EXT_clip_control` drew reversed depth in −1…1 — the haze read every pixel
  as far: white. Those now draw standard depth (`gfx/depth.ts`; `glwhite.mjs NOCLIP=1`).
- **The wrecker in co-op** (the user and a friend): while you have a wrecker your OWN CAR left standing is told in the parked slot and the
  ride says which (`wrecker_<id>` — `Session.rideOf`; the server unchanged); the wrecker you stand out of in the trailer slot (kind Jeep);
  the others draw both (`Remotes` `own`, `wrk`). A bay stays empty in every game while the wrecker from it is out (`Wrecker.fromBay` —
  driven off, it came back: two wreckers); back in your own car the wrecker goes HOME at once. YOUR CAR on the map and the minimap
  (`others()` — "Your car"). Another player's get-in clip no longer starts on the car's roof: the ground ray passes through that car
  (`Physics.surface` `skip`), and it waits for the model after a change of car (`doorWait`). `coopwrecker.mjs` checks the left car, the
  map and the bay.
- **The passenger's "stuck, then forward, then stuck":** the clock offset a remote is drawn by no longer jumps when a quicker frame comes
  — eased (`Clock.use`, `OFF_EASE`, quicker the farther off); the buffer starts at 100 ms and adapts (`late` let go of more slowly, grown
  quicker than it shrinks); carried past the last pose, the step back is eased out (`Track.smooth`, 120 ms); the UDP channel's fallback
  quicker (beats 150 ms, quiet 450 ms — `Udp.ts`, `udp.rs QUIET`) and it needs the SERVER'S ANSWERS to our beats (a dead way out was never
  noticed while the others' poses came in). `cooppassenger.mjs` (holds while the driver moves, the camera's jerk), `syncplay.mjs` (holds
  counted; `EXTRA=&netjit=120&netloss=0.05` — the developer's bad Wi-Fi, `?netjit` / `?netloss`, ignored in production). Played in the
  user's Chrome as a passenger (`_driver.mjs` the driver): 143 fps, no holds, UDP live throughout.
- **The server's health:** status ok, CPU ≤ 12 %, RAM 17 % (the server 64 MB, Caddy 55 MB, the rest the OS); one "let go: flooding".
- **Wetland water IN THE RIVER** (the user's picture, later that day: a second, darker, square-edged water under the river's,
  over a road — "never do that"): the wetlands kept off the RIVER, its run past the box and the STREAMS (dry to 1.6 × the
  half width + 36 m — their water is drawn to 1.6 × + 6), the falls' basins and the hidden pools (`mapPrep.wetlands` keep;
  `?wetriver=0` as it was). `wetriver.mjs`: as it was, 111 river points in 20 places had a wetland on or within 20 m;
  now 0.
- **"144 to 2 fps" coming fast to that water — NOT FOUND:** driven at ~100 km/h past and into the old wetlands
  (`drivetour.mjs WAYS=35,1,5,16,0,61,62,64 SPEED=28 QS=wetriver=0` — 9.7 km, worst 61 ms; `wetplunge.mjs` — off the land
  into wetland pools and at the river, worst 16 ms), the first 20 s of play on a cold browser (worst 28 ms). WebGL 2's
  shader compiles taken off the thread (KHR_parallel_shader_compile) were tried and are WORSE (a 257–347 ms frame in every
  run, none without) — not kept. So THE FREEZE RECORDER: every frame over 250 ms in play (`net/report.ts`: how long, where —
  `main.ts where` —, the speed, a wetland / water under it, and what ran — the browser's long-animation-frame) into the
  report, kept by the server (`reports.rs` `stalls` / `last_stalls`) and shown on /monitor (a FREEZES column, the list
  under a session). The next one says what it was.
- Tests: `npm test`, `tsc`, `cargo test` (flow.rs' three fail on Windows before and after — no maps there; Linux CI runs them).

## 000000000000 · THE DAMAGE CALL, NO BROWSER ZOOM (2026-12-13, night)

- From 60 % damage (`Damage.percent` — the engine's health lost or the body's, the worse) a panel under the coins: CALL HANK (5 — half the garage's price; within 500 m of a garage the GPS to it) and REPAIR HERE (6 — at once, stopped, double). Hank's repair and tow at half everywhere (`HANK_SHARE`, `NOW_SHARE` in main.ts). `dmgcall.mjs`.
- The user's screenshot "all zoomed": a touchpad pinch (Ctrl + wheel) zoomed the page — now prevented, and Ctrl + plus / minus / 0 (`src/main.ts`); `zoomcheck.mjs`.

## 00000000000 · THE MONITOR: EVERY PLAYER'S FPS, 1 % LOW, COUNTRY; TWO PAGES ONLY (2026-12-13, night)

- `/monitor` (players) and `/health` (server), both behind the admin sign-in — the only two pages from outside (Caddy: `/v1/status`, `/healthz` loopback only; `/status`, `/readyz`, the split APIs gone). Each game reports (`frontend/src/net/report.ts` → `POST /v1/report` → `backend/src/reports.rs`): frames (avg, 1 % low, p99), load times, quality, renderer, GPU, browser / OS, screen, mode, car, errors, the country from the time zone. Checked end to end: `frontend/scripts/harness/reportcheck.mjs` (a game against a local server, the page signed in). backend/README.md «The health page». DEPLOY THE SERVER FIRST (the game's reports 404 on an old one — harmless).

## 0000000000 · UNDER 20 MB, THE DEVELOPER'S TOOLS OFF IN PRODUCTION (2026-12-13, evening — committed with the wrecker, Hank, the wetlands)

- **The download to `gameplayStart` 22.12 → 19.85 MB gzipped** (`cgdownload.mjs` on a `build:test` copy — it needs `?sdk=1`): the character's and the clip files' rotation keys as normalized shorts (`scripts/oth/animquant.mjs` — run it again after any Blender export of them; `Character.ts floats` reads both; 0.97 → 0.52 MB), the tyre loops MP3 (the loop trimmed past the encoder's silence — `Audio.ts loopOf`), the wind bed q1, the announcer's lines and the ambience beds 5 s after the sound begins. The plane loaded after the start was TRIED and dropped: its compile froze play 3.5–4 s (`_planelate.mjs`). Left: the first visit's title load (~16 s on the laptop: the map's preparation 8.6 s, the shaders 4.9 s), the box's slow route to India (Cloudflare 6–7 MB/s against it).
- **`src/devtools.ts` — `DEV_TOOLS`**: on under `npm run dev` and in `npm run build:test` (`--mode devtools`, `.env.devtools`), OFF in a plain `vite build` (the box, CrazyGames). Off: every URL parameter ignored but `disableChat` (`urlParams()` — every reader goes through it), no AUTOPILOT (O, the wheel, its button, the help line), FREE CAMERA (Shift V), BUILD (B), TIME / WEATHER (G, Shift G, K, [ ], solo's T — T stays SAY in co-op), CAMP (C), no felling / mining in co-op. **The harnesses that pass URL parameters want `npm run build:test`** on the preview (or the dev server). `devtoolscheck.mjs`: the production build in play — the wheel, the parameters ignored.

## 000000000 · THE UPGRADES CHECKED, THE HEALTH PAGE, THE GAME ON THE BOX (2026-12-13, later)

- **Upgrades, every car × every part × every level** (`npm run test:upfeel`, VERBOSE=1): 372 checks, 0 failures, 22 cars,
  221 s — each level better than the one below at what it is for (engine / gearbox: a 20 s drag; tyres: dirt cornering
  g; suspension: jolts + air on rough dirt; brakes: 100 → 0; lockers: a cross-axle climb on ice). Averages stock → L1 /
  L2 / L3: engine +2.6 / 5.1 / 8.1 % ground in 20 s (top speed ~+10 %); tyres +8.7 / 18.8 / 31.6 % grip; brakes 16 / 22 /
  24 % shorter; suspension's jolts roughly halved at max; lockers turn 2–20 m up a 12° ice climb into 90–110 m. Three cars'
  TOP speed does not move with the engine (Powerline, Woodbox, Eighty-Eight: on the limiter in top gear — they gain
  pull, not speed). `npm run test:upgrades` passes. The drivetrain test prints each car's top speed (`TOP` lines).
- **Top speeds** (the sim, flat out 80 s): 104 (Powerline) … 226 km/h (e30) — far above Over the Hill's ~27–36 km/h
  caps; the user looked at a slower plan and decided to KEEP them.
- **The health page** (committed 3311e5c, deployed through `main`): backend/README.md «The health page» —
  `/health`, `/api/health/*`, `/healthz`, `/readyz`, `/monitor`; signed in with OVERHILL_ADMIN (on the box in
  /etc/beyondtheridge.env — `ssh btr sudo grep OVERHILL_ADMIN /etc/beyondtheridge.env`).
- **The game served from the box for testing**: https://139-99-97-108.sslip.io/ — Caddy's `handle` serves
  /srv/beyondtheridge/web (the production build of the working tree, uncommitted work in it); the box's old Caddyfile
  kept at /etc/caddy/Caddyfile.before-web. To update: `npx vite build`, dist/ → web/. Bandwidth (~22 MB a new player)
  is the limit, not the box. CrazyGames stays the plan for launch.

## 00000000 · REAL WATER, ISLAND TREES, 4 GB CHROMEBOOKS — AND EVERYTHING CHECKED AGAIN (2026-12-13, on the Windows laptop — NOT committed)

The user (from the game, mid-build): *"see its not water, just blue color with white border … each watery place must be
in a basin … add actual water"*; then *"do all … check memory leak and fps drop in all places … reduce RAM usage so that
a 4 GB RAM Chromebook can play this in ULTRA; if water costs more reduce it to 20 % or 15 % … in the land between those
watery places add trees so that I can use the winch to escape … all working on solo, co-op … at least 40 fps"*.

- **REAL WATER IN BASINS** (docs/PLAN_wetland.md «Real water in basins»): the pools DUG into the heights at load, a
  level water SHEET in them (the game's pond water, its own cheap look, 1 km tiles drawn within 1.2 km — past it the
  beds painted the water's teal), the banks raised round them, the level kept where it's drawn (`MapData.wetLevel`:
  the tyres, the placers, the parachute, the swimmer). No water on any road (0 of 57 576 points), no place wet.
- **THE SHARE CUT to ~19 %** of the low country (`share 0.75`; water + clay 9.5 %) — the cost asked for it.
- **TREES ON THE ISLANDS** (`Trees.ts wetIsleTrees`): birch, aspen, oak, a spruce now and then, between the pools,
  never in the water — a winch's knot by a stuck car. (An edge tile's ±1e9 bounds hung the outland's placing once:
  held to the play area.)
- **The cost**: ULTRA within noise to +0.22 ms in the wetland views, +0.32 at the spawn's view over them; the phone
  profile within its noise; the heap +5 MB, the GPU +7 MB; the load ~0.9 s once in the worker.
- **4 GB CHROMEBOOKS** (docs/PERF.md 2026-12-13): **no leak** (`ramtotal.mjs`: ten places twice, heap 496 → 497 MB);
  the ground cache's atlas held to 512 on any machine of ≤ 4 GB whatever the level picked (−114 MB of shared memory,
  `quality.ts smallMemory`, `?mem=4`); the wetland levels sparse; the scene's walk skips settled hidden subtrees
  (−1.5 … −1.7 ms a frame at CPU 3×, the same picture, `?skiphid=0`); the horizon's slices sized to the frame.
  **40 fps at ULTRA is NOT reached** on the stand-in (production, CPU 3×): 30.8 fps standing, 18.8 driving (were 29.8 /
  17.0) — the CPU's frame (physics, the draws, the scene); what it would take is in PERF.md — a project, the user's
  go-ahead, and a real Chromebook's numbers first (`?benchmark=1` on it).

**Checked** (everything against the dev server; co-op each against a fresh local release server — `coopsuite.sh`):
`npm test` (wire 186/186), `tsc`; SOLO — `hanktest` 37, `wreckertest` 36, `fueltest` 18, `chutetest` 26,
`menucheck` 17, `newgame` 14, `introcheck` (all pass), `garagetest` 18, `solorace` 22, `cratecheck` 21,
`callcar` 15, `edgecheck`, `planetest`, `knollpad`, `wetdrive` (the e30 bogs, the offroader and the powerline wade
and back out), `wetshots` (the census); CO-OP — `coopwet` 6, `coophank` 22, `coopwrecker` 25, `coopfuel` 8,
`coopchute` 20, `towtest` 23, `winchtest` 18, `coopdoor` 34, `coopvanish` 3, `coophost` 15, `coopsession` 32,
`coopgarage` 17, `coopcrate` 15, `coopkeepdamage` 6, `damagenextday` 10, `coopram4` 26 (it failed on the committed
code), `coopram` / `compram` all but the frame mark while two cars are held together (as on the committed code). The
scene skip's own re-run: `npm test`, `garagetest`, `wreckertest`, `hanktest`, `menucheck`, `chutetest`, `coophank`,
`coopgarage`, `coopwet`, `coopwrecker`, `damagenextday` — all pass. No server panics.
**Harnesses fitted** (the game unchanged): `garagetest` counts the scene after the car settles at the shop (the
airstrip's things went a frame later); `introcheck` without the LOOK list (gone since 2026-12-10, "shorten Hank's
speech") and its continued game marked CONTINUE as the title does; `coopram` / `coopram4` / `compram` find a spot with
no tree within 9 m from the trees' own list, up to 800 m out (the physics holds only the trees near the car — Ravi's
car was set down on a trunk). `filmstart.mjs` needs Python — none on this laptop (the film is off for players).
**New tools**: `ramtotal.mjs`, `cbfps.mjs`, `cpuprof.mjs` (`CALLERS=`), `Renderer.texList()`; `memmap.mjs` on Windows.

**Left, in order:** the user's eye on the water and the islands; commit (with the wrecker — the other session's files
as before); deploy the server first (`hank` 86 / 113), then the client; the CrazyGames zip from that commit; the
Chromebook's 40 fps — a real device's numbers, then the renderer / physics project (PERF.md).

## 0000000 · CALL HANK, NO GARAGE IN THE MENUS, AND THE WETLANDS (2026-12-12 → 13, on the Windows laptop — NOT committed)

Two pieces, both BUILT solo and co-op, both checked, neither committed (the user's call — and with the other session's
WRECKER, which Hank drives: docs/WRECKER.md; commit them together). **DEPLOY THE SERVER FIRST**: `hank` is on the wire
(86 / 113).

- **CALL HANK** (docs/PLAN_hank.md): no GARAGE in the pause menu, the title's garage sells no kit, the wheel's KIT only
  uses one; ≥ 500 m from a garage the wheel offers CALL HANK — the wrecker driven to you along the GPS's route from out
  of view, Hank at your bonnet: repair, fill, kit, can at the garage's prices; a burnt-out car towed to the garage.
  Co-op: `HankGhost`. `hanktest.mjs` 37/37, `coophank.mjs` 22/22, `menucheck.mjs`; its cost in PLAN_hank.md's table.
- **THE WETLANDS** (docs/PLAN_wetland.md — the user: "remove the dirt road and its texture … some places land and some
  watery … in the lower areas … 30 % … if users get stuck, others with powerful cars can help"; their choice: the mud
  only, every road kept): ~30 % of the low country, valley and outland — teal water round grass islands, a red clay
  bank, a white line, reeds; never on rock, the roads, the places, the lakes' shores, the edge. A road car bogs, a 4 × 4
  wades, a winch pulls you out. The brown mud, the mires, the Bog's mud GONE. `?wet=0` the A/B.

**Checked:** `npm test`, `test:wire` (186), `tsc`; `wetshots.mjs` (the census + shots against the user's four pictures),
`wetdrive.mjs`, `coopwet.mjs` 6/6; `hanktest`, `cratecheck`, `firstminute`, `solorace` 22/22; the WHOLE CO-OP SUITE
(`coopsuite.sh`, now with `coopwet`) — every test passes but the two that fail on the committed code too (`coopram`'s
frame mark while two cars are held together, `coopram4`'s thrown car and heap) — what failed on the way and why:
- `coopsession`, `coophost`, `coopstrangers`, `coop` once each in a full run, all passing alone (`coophost` twice):
  timing with four tabs loading at once — the spots round the host are dry (0.00 mud);
- `coopall` 276/287 — its 11 one chain: the public convoy left Pia's car held, so she missed the drop race after it
  (the same convoy flake as §000000's 4); the public convoy + drop race alone: every check good;
- HARNESSES fitted to the wetlands (the game unchanged): `towtest` looked for 120 m of flat, open, treeless ground in the
  valley — all of it is wetland now: it searches the whole map, dry ground only (and repairs and fills the three cars
  before its hill); `coopwet`'s spot: 30 m of water ahead, dry and level 6–36 m behind, no boulder on the way; `solorace`
  starts on the start's road (a new game's knoll is off every road — no race offered there, wetlands or not).

**The cost:** nothing a frame — `abq.mjs "|wet=0"` (interleaved, the views `wet` / `wetair` / `wetfar` / `spawn`): see
docs/PLAN_wetland.md «The cost». The load: ~0.4 s once at a cold preparation (kept by `prepCache` after).

**Left, in order:** the user's eye on it; commit (with the wrecker); deploy the server, then the client; the CrazyGames
zip rebuilt from that commit.

## 000000 · PETROL, THE PARACHUTE AND THE CO-OP FIXES — docs/PLAN_fuel_chute.md BUILT (2026-12-12, on the Windows laptop)

The user's list (2026-12-12) made a plan, approved whole, then built part by part, each checked solo and co-op before the
next — what each part is and how it was checked: docs/PLAN_fuel_chute.md «Built»; the wire's side: docs/MULTIPLAYER.md
§18 (`fuel`, `pilot`, the door's and the parachute's flags); the garage's eighth part: docs/GARAGE.md.

**The co-op suite** (`coopsuite.sh`, the four new harnesses added — `coopdoor`, `coopvanish`, `coopfuel`, `coopchute`;
a fresh release server each, built with `pilot`): every harness passes, the last of each: coopsession 32, coopmenu 8,
coophost 15, coopcrate 15, coopgarage 18, coophill 14, coopkeepdamage 6, coopplane 3, coopplanedrop 8, coopplane4 8,
coopwalkcar 10, coopwreck 13, cooptouch 29, coopstrangers 57, coopsurvey 31, coopevent 92, coopdrop 47, udpcheck 22,
skysync 48, towtest 23, winchtest 18, compwinch 8, coop 9, posejump 3, coopdoor 34, coopvanish 3, coopfuel 8,
coopchute 20, coopall 283/287 (its four: one convoy's car wrecked by the harness's own hops — the convoy alone twice
after: all good). No server panics. `coopram` (the frame mark while two cars are held together) and `coopram4` (the
melee's thrown car) fail as on the committed code — §00000 below. What failed first, and why:
- the pump's and parachute's cards share the event card's look: the harnesses read them as the room's — marked
  `oth-solo`, as the solo race's is; `coopdrop` / `cooptouch` / `solorace` selectors scoped;
- a remote plane's speed held at its last value once it stopped (my change for the jump): a passenger who pressed F in
  the air never got out on the ground — 0 after a quarter second still;
- an F in the air without a parachute kept for the landing again (`coopplane4`); a plane's climb-out shown as the door's
  clip (`coopplane` waits for it);
- `coopevent` asks for a race where it drives into the ring (the room's own pick may be a drop race now);
- `coopall`: after the race up Cinder Top Lookout another's car stands against Pia's door — F there rides with them (the
  game's rule: the nearer car); the harness sets hers down clear (found with `PROBE=1`, kept);
- `coopdrop` once, `companion.mjs` once: passed twice each after (timing).

**Also checked**: `chutetest` and `prodcheck` (23 models) on the PRODUCTION build, `fuelphone.mjs` (new — the cards on a
phone held sideways, 360 and 340 px tall: under the toasts, clear of the door and the pads), `garagetest`, `npm test`,
`test:wire` 177, `test:upgrades`, `test:drivetrain` (0 FAIL), `cargo test` (67 + 4 + 1), `events.mjs --check`,
`zfightbuilt` (0.50 m² as before — the stations add none). THE COST: nothing measurable — PLAN «Built», «What it costs».

**LEFT, in order:**
1. **Commit, then DEPLOY THE SERVER FIRST** (`main` → the pipeline): an old server answers `fuel` and `pilot` with an
   `err`. Then the client, and the CrazyGames zip rebuilt (docs/CRAZYGAMES.md).
2. The user's eye on a phone and two devices: the jump and the hand-over with four, the pump's card, the gauge.
3. Not done (the plan didn't ask): a parachute mark of its own on the map (the strips' marks show where); no shadow
   under a canopy (none drawn for it — a cost to weigh against the look, the user's call).

## 00000 · §0000's LEFT LIST, ON THE WINDOWS LAPTOP (2026-12-11, 19:00–23:30)

**START HERE.** The user: "check latest branch and continue the rest of the work", then "commit and push".

1. **THE FULL CO-OP SUITE** (`coopsuite.sh`, the release server rebuilt with `shove`; the scratchpad's `suite/`):
   23 of 27 clean — **coopall 286 / 286**, no server panics in any. The four with a failure, each looked into:
   - `coopstrangers` "reconnecting on its own" — Windows has no SIGTERM drain and the game was back in 1.2 s, before the
     harness looked: passes on a second run (57 / 57).
   - `coop` "A is on the motorbike" — passes on a second run (9 / 9).
   - `coopram` — **A REAL BUG**: at the screen's own 144 Hz a pushed car's solid stepped back into ours; at
     `fpscap=60` the same build passed. FIXED — docs/PUSH.md §3b (`Remotes.ts`: a pushed solid never set back against
     the push; `PhysicsWorld.afterSteps` / `Remotes.stepped`: their car's solid moved on in a step no frame set). Two
     runs at each rate: every push mark passes, nothing rolled. The one mark that fails at 144 Hz — the frame while
     two cars are held pressed together (p95 14 vs 7.1 ms) — is the same with `?push=0`: not the push's.
   - `coopram4` — the memory mark (§0000 "not read yet"): the extra BODIES are the streaming physics' static pieces
     round a car that ended somewhere else (listed with `DBG=1`, new), not kept ones; the heap's +6–15 MB shows on the
     committed code too, run to run. THE MELEE (four cars, W for 4 s, four browsers on one GPU — frames 14–48 ms) throws
     a car now and then on the committed code as well (2 of 4 runs) and with the fix (1 of 3); OPEN: with the fix a car
     was drawn 2–3 m from its own game's place on the other screens after the melee in 2 of 3 runs (the committed code
     ≤ 0.7 m in 4). Not seen with two players. The user's eye in a real four-player pile.
   - Then, on the fix: coophost 15, posejump 3, coopwalkcar 10, towtest 23, winchtest 18, coop 9, coopstrangers 57 —
     all pass. `cargo test` (64 + 4 + golden), `tsc`, `npm test` pass.
2. **THE PRODUCTION BUILD** made (`npx vite build`); `prodcheck.mjs`: all 23 vehicles / rides loaded clean.
3. **`rammem.mjs` on the production build** (Windows now reads Chrome's processes too — the working set, which counts
   shared pages: not comparable with the Mac's RSS): tier low — bodies 37 → 37, GPU 364 → 364 MB; colliders 679 → 693
   and the heap 474 → 486 MB ONCE, at round 3 (his car's physics body first made), then level to round 6; the page's
   process ~1.1 GB, the GPU process ~0.72 GB (working sets). Tier ULTRA: ALL PASS — bodies 37 → 37, colliders
   694 → 690, heap 498 → 497 MB, GPU 538 → 538 MB, the page ~1.17 GB, the GPU process ~0.76 GB. Tier low again,
   `ROUNDS=10` (50 rams): the heap 474 → 487 → 492 MB by round 4, then 491–492 to round 10 (a plateau, not a climb);
   bodies 37, colliders 684 → 676, GPU 364; the page's working set 1153 → 1191 MB over rounds 4–10 (27 of it the last
   round — Windows' working set is noisy; the JS heap level). Its marks (heap ≤ +8 from round 2) fail on the plateau.
   OPEN: a real 4 GB machine; Windows' private bytes rather than the working set.
4. **THE SERVER DEPLOYED** (the user: "yes deploy it, and use the server as backend, not the local server"): `main`
   fast-forwarded to afb5a3b and pushed — `server.yml` run 48845904920: build ✓, deploy ✓; the box's server a new
   process (pid 12232 → 17009), `/health` 200, UDP on. **A GAME THROUGH THE BOX** (the dev server's proxy pointed at
   it — `npm run dev:box`): `coopsession.mjs` ALL GOOD (32 — four players, sessions, reconnects); `coopram.mjs`: the
   shove over the live server (told 6, made up 6; his car 6.9 m, upright; the parked one 0.66 m) — two marks short:
   hers keeps 5.5 km/h of the T-bone (6 asked; the real round trip), the held push's frame (as above). These left a
   few test players on the live database.
5. **THE BOX IS THE BACKEND** (`vite.config.ts BOX`): every `vite build` names it (`VITE_SERVER`, unless set — empty:
   the page's own origin, as before); `npm run dev:box` / `preview:box` (`--mode box`) proxy `/v1` to it. Plain
   `npm run dev` keeps the LOCAL server on purpose: the co-op harnesses sign players up by the hundred.
6. **THE CRAZYGAMES ZIP REBUILT** with it (`release/crazygames/beyond-the-ridge-game.zip`, 80.3 MB, 292 files, the
   `.bin` grids left out; written by Windows' `tar.exe -a` — forward slashes). `cgzip.mjs` (now Windows too, `SERVER=`
   for a build that names one, the film optional — off for players since 554c304): **ALL PASS** — MULTIPLAYER on the
   title, PLAY → play, `gameplayStart`, nothing missing, no error. The combined upload zip (game + covers + video) NOT
   rebuilt: `zip -0` of the folder, as before.

LEFT, in order: the box's `OVERHILL_ORIGINS` (CrazyGames' `https://*.crazygames.com` and the dev origins — the box
answers any page now), `OVERHILL_UDP_PUBLIC` checked (the poses over UDP from outside — `udpcheck` runs its own server),
the database's copies off the box, SSH keys only (§000), their Preview tool with the zip, a phone, the four-player melee
(item 1), a real 4 GB machine.

`setup.sh` (a second SSH port, 2222 — "the user's WiFi blocks 22") was changed in the working copy by someone else
this evening, uncommitted: left as it was, not in this commit.

## 0000 · CARS RAM AND PUSH EACH OTHER — CO-OP AND THE COMPANION (2026-12-11, afternoon–18:40 — on the Mac)

**START HERE.** The user: "I want to hit his car for fun like in a real GTA game and push his car, budge it, give
damage … do co-op and companion both … make sure it adds no cost … we can't predict what car others use, so check with
different cars, 4 people in a room with 4 different cars attacking each other … check any build-up filling up RAM, any
4 GB RAM laptop can play it." Then, at 18:40: "make a REST.md, I will continue later" — this section.
All of it in detail: **docs/PUSH.md**. **COMMITTED 8a85b5f on `outland-handbaked`, pushed** (the user, 18:42: "commit
and push all") — with the morning's knoll work (§00) in the same commit. NOT on `main`: nothing is deployed by it.

### Built

- **Co-op**: the blow shared by the two weights in your own game (`Vehicle.pushWatch`), their car drawn pushed at once
  (`Remotes.pushStep`), told as `shove` on the wire (intent 109 / event 82), made up by the struck game
  (`Vehicle.shoved`). `?push=0` the A/B.
- **The companion**: his car scripted till struck — a real physics car (`TruckSim`) while yours meets it, bound on
  bound (`carBound`), then his driving's again (`Companion.wantSim`); both its solids made once and swapped (`kept`,
  `kin` — making them at a meeting was a 7–12 ms hitch before the blow; now 0.7–0.8 ms). `?compcar=old`, `?compkeep=0`.
- **The server**: `shove` relayed only if the shover AND the shoved are each within 30 m of the point (added this
  evening: without the second, a client made to could fling anyone in the room), ≤ 40 m/s, finite; nothing kept.

### Checked — and passing

| what | harness | result |
|---|---|---|
| the companion's car, EVERY car of the garage | `compram.mjs CAR=` | 19 / 19 ALL PASS (the table: PUSH.md §3) |
| the companion as before | `companion.mjs`, `compwinch.mjs` | ALL PASS |
| two players, same car | `coopram.mjs` | ALL PASS |
| two players, powerline → bronc, offroader → steppe, steppe → offroader | `coopram.mjs CARA= CARB=` | ALL PASS |
| FOUR players, four different cars: each rams the next, then a melee | `coopram4.mjs` | all but its frames mark, since re-based on the `?push=0` A/B (the pile is cheaper WITH the push) — see "left" 1 |
| the cost | `compcarcost.mjs` | PUSH.md §4: nothing new away from a blow; +0.06 ms / +0.02 ms for its 1–3 s; p95 16.7 ms unchanged |
| nothing builds up, solo | `rammem.mjs` | 30 rams: bodies 37 → 37, heap 525 → 526 MB, GPU 364 → 364, the process not climbing |
| the server | `cargo test` (64 + 4 + golden) | pass, with the new test |
| the client's units | `npx tsc --noEmit`, `npm test` (wire 171) | pass |

### LEFT — in this order

1. **THE FULL CO-OP SUITE on the final server binary was STARTED at 18:36 and had not finished when this was
   written** (~1 h; it includes `coopram`, `coopram4` — whose memory marks, three more piles of four, have NOT been
   read yet — and `coopall`). Its results: `/private/tmp/claude-501/s/715290729361/scratchpad/suite/summary.txt` (a
   line a test; the scratchpad does not survive a reboot). If it is gone or anything failed, run it again from
   `frontend/`: the dev server on :5200 (`npx vite --port 5200`), the release server built (`cd backend && cargo build
   --release`), then `bash scripts/harness/coopsuite.sh <out>` — or only the new ones:
   `bash scripts/harness/coopsuite.sh <out> coopram coopram4`. Earlier today, before the last changes, the suite's
   harnesses all passed (§0) and `coopram` / `coopram4` passed singly.
2. **The 4 GB laptop**: measured so far on the DEV build, tier low, headless Chrome on the Mac — JS heap 525 MB after
   GC, the page's process ~600 MB, the GPU process ~115 MB: about 0.75 GB in all, level over 30 rams. NOT measured:
   the production build (docs/NEXT_fps.md had it at 320 MB of heap), tier ULTRA, a real 4 GB machine. To do:
   `npx vite build && npx vite preview --port 4173`, then `PORT=4173 node scripts/harness/rammem.mjs` and
   `PORT=4173 TIER=ultra node scripts/harness/rammem.mjs`.
3. **The production build itself** has not been made since these changes (`npx vite build`; `prodcheck.mjs`).
4. **TO SHIP** (it is committed on `outland-handbaked` only) — IN THIS ORDER: the server first (`main` deploys by itself — §000; an old
   server answers every `shove` with an `err`, up to 8 a second while two cars touch), then the client — the build,
   the CrazyGames zip rebuilt (`release/crazygames/`, `cgzip.mjs`).
5. A phone has not run any of it.

### Open — the user's eye

- A heavy truck sends a light car FAR: an Offroader into a Scoutling at 43 km/h, 28 m; into a Steppe at 32 km/h, 13 m
  (it is turned to face the push and rolls on). Right by the weights; if it reads as too much in play: `PUSH_ROLL`
  (`Remotes.ts`) and the struck car's own roll-out. A light car into a heavy one budges it under a metre and stalls.
- `damagetest.mjs`' autopilot mark fails — its first minute off the knoll start is 60–80 m at 10 km/h, with a bump
  (> 150 m asked). The same with `?push=0&compcar=old`: NOT this work's — the knoll start's (2026-12-09). Not looked into.
- `compram.mjs`' test ground is the lakeside (the only flat ground): three blows can carry the two cars into the
  water; "backing away" is then not judged (it says so).

### The files (commit 8a85b5f)

`frontend/src/oth/Vehicle.ts` `Remotes.ts` `Companion.ts` `main.ts`, `src/physics/PhysicsWorld.ts` (`Groups.CarBound`),
`src/net/Session.ts` `wire.ts`, `proto/wire.json`, `backend/src/proto.rs` `world.rs`, `backend/tests/golden.*`;
harnesses `compram.mjs` `coopram.mjs` `coopram4.mjs` `compcarcost.mjs` `rammem.mjs` (new), `coopsuite.sh` (the two
co-op ones added); docs `PUSH.md` (new), `MULTIPLAYER.md` §17, `COMPANION.md` round 7, `DAMAGE.md` §5c,
`backend/README.md` (`shove`), `CLAUDE.md`.

## 000 · THE BOX IS UP, SHUT, AND THE PIPELINE WRITTEN (2026-12-11, midday — on the Mac; §0's NEXT 3 and 4)

**DONE** (committed 995ee60 on `outland-handbaked`, pushed — only the pipeline's files; the morning's game work is
still uncommitted): the user rented the box — an OVH VPS, `ubuntu@139.99.97.108`, Ubuntu 26.04, 2 cores / 4 GB — and
`backend/deploy/setup.sh` (new) made it ready: the whole of it in `backend/README.md`, "The box and the pipeline".
- **Open, and nothing else** (checked from outside): 22 (SSH), 80 / 443 (Caddy 2.11 → the server on the loopback),
  5290/udp (the poses). ufw, fail2ban, security updates by themselves, 2 GB swap. HTTPS at
  `https://139-99-97-108.sslip.io` (a free name on the IP; Let's Encrypt's certificate got) — a 502 until the first
  binary is on.
- **The pipeline**: `server.yml` deploys after its build — `main` by itself, another branch by hand. The box's
  `deploy` user answers to one key, held to `server | maps | status` (tried: a shell asked for → refused; junk sent as
  a server → refused). The valley's ground is on the box (sent by that door).
- **Nothing on the box but what runs** (the user: "no md file and unwanted things on server"): checked — no source,
  no documents, no clone.

- **THE SERVER IS LIVE** (later that day): `gh` signed in on the Mac; the first binary went on by hand
  (`deploy.sh 139.99.97.108` — refused once by btr-install's own cap, 80 MB: the release build is 105 with its line
  tables; the cap 256 now), the service's sandbox ran it clean (`systemd-analyze security`: 1.3; UDP bound, the
  day's copy of the database written). From outside: `/health` 200, `/v1/status`, `/v1/catalog`; the admin pages 401
  without the secret; a socket's upgrade reaches the server through Caddy; 5280 shut. Then THE PIPELINE ITSELF, by
  hand on this branch (run 48759078905): tests, build, deploy in 35 s, the server answering after — GitHub holds
  `BOX_HOST`, `BOX_SSH_KEY`, `BOX_KNOWN_HOSTS`.

**LEFT, in order:**
1. NOT CHECKED: a game PLAYING through the box (wss and the UDP poses from a browser) — build with
   `VITE_SERVER=https://139-99-97-108.sslip.io` and run `coopsession.mjs` / `udpcheck.mjs` against it. The server on
   the box is the COMMITTED backend: the morning's uncommitted wire changes (`proto/wire.json`, `world.rs`) are not
   on it — commit and deploy them with the game that speaks them.
2. SSH's passwords are still ON (the user's choice): every machine's key onto the box (`ssh-copy-id`), then
   `setup.sh` again without `SSH_LOCK=0`.
3. `main` is 113 commits behind this branch (2026-11-08): merge to it for the by-itself deploy to mean anything;
   until then Actions › server (linux) › Run workflow › deploy, or `gh workflow run server.yml --ref <branch> -f deploy=true`.
4. The database's copies OFF the box; `OVERHILL_ORIGINS`; a domain; then the zip built with `VITE_SERVER`.
5. `actions/checkout@v4` / `upload-artifact@v4` warn of Node 20's end — move to their next majors when convenient.

## 00 · THE KNOLL'S PAD, AND WHAT REALLY MOVED THE CARS (2026-12-11, 09:30–11:30 — on the Mac; §0's NEXT 1 and 2)

**DONE:**
- **THE KNOLL'S PAD** (`start.ts crown`, `mapPrep.knollPad`, `?knollpad=0` the A/B): the crown within 17 m BROADENED,
  its top kept (the mean within 5 m; 45 % of the fall from it kept), eased back to the ground over 18 m; the rock's
  outcrops kept off it (their 0.45 m ledges). Where a car may be left (the ground 3 m round within 0.3 —
  `knollpad.mjs`, new): 0–10 m from the spawn **69 / 69** (was 29), 10–20 m **189 / 236** (was 42) — the misses on the
  east edge past 14 m. A crown cut LEVEL to its mean was tried first: it sank the car 3 m and hid the lake behind its
  shoulder in the first view — dropped; the broadened one keeps the view (shots `?knollpad=0` vs on, the lake at left).
  `firstminute.mjs` passes on it (the autopilot's third crate 101–122 s — the same 107 s with `?knollpad=0`: the harness's
  autopilot, not the pad).
- **THE CARS THROWN, NOT SLIDING** (§0 OPEN 1 — "the car moved 64 m while typing"): `coophost.mjs` 1b (new — three
  join a host who stays on the knoll, each left alone 10 s) traced it, with `?knollpad=0`: the HOST's car went 0 → 100
  km/h and 20 m UP in 250 ms as the newcomers came, then down the hillside 140 m; another run, the three newcomers flung
  50–200 m. Cause: a newcomer's car first stands where a game starts, then is set down by the host 7–28 m off —
  under the 40 m that made a pose a JUMP, so the other screens slid it there in a tick or two, and its kinematic solid
  with it: `setNextKinematicTranslation` gives a kinematic body the speed of its move — a wall at hundreds of km/h
  through whatever stood between. Fixed three ways:
  - `Vehicle.placed` (each `placeAt`) → `Local.placed` → `Coop.ts`: a car put somewhere is a jump however short
    (FLAG_TELEPORT — the others draw it there at once; the parked car's pose carries it too);
  - `Remotes.solid`: a solid moved more than `SOLID_JUMP` (4 m) in one step is SET there, no speed — only if clear of
    ours, else let go and made again once clear (as at first);
  - `main.ts byHost`: after a set-down the spread runs again (`coopSpread = 1.5 + bay` s) — two newcomers arriving at
    once both took one slot (each chose before seeing the other), and the spread had already run at 2.5 s.
  With the pad OFF (the worst ground): 1b 3 / 3 runs pass, no car moves at all in 10 s.
- **`coopwalkcar`'s flake** — the harness: the frames were taken for 2.5 s with W held and the steering stopped; pressed
  to the car, the camera swung and the walker walked off along it 8–10 m. Steered through the measurement: 5 / 5. Its
  `DBG=1` lists what the walker touches where he stops.
- `coopsuite.sh` runs on macOS (no `timeout` there: perl's alarm); `coophost.mjs` / `firstminute.mjs` take `Q=` (more of
  the query, e.g. `knollpad=0`), `coophost` `TRACE=1` (the host's car and the others' solids every frame).

**CHECKED (fresh server each — `coopsuite.sh`, the release server rebuilt):** coopstrangers **60 / 60** (§0's open
one), coophost 15 / 15, coopsession 32, coopevent 92, coopdrop 47, posejump, coop, towtest 23, winchtest 18,
coopkeepdamage, coopgarage, coophill 14 — all pass; coopwalkcar 10 / 10 ×5 after its fix; **coopall 286 / 286**
(every event, private and public — the public hill climb's player left on foot, §0 OPEN 2, not seen: 1 run, keep an
eye on it; `ensureCar` logs why if it comes back). No server panics in any.

**NEXT, in order** (§0's 3–6 as they were): `gh` on the PC that deploys (`gh auth login` — the first `server.yml` run
green?); the box (`OVERHILL_UDP_PUBLIC`, backups off it); **rebuild the CrazyGames zip** (the game's source changed
again today: the pad, `Coop` / `Remotes` / `Vehicle`); then §1 on.

## 0 · THE SERVER AND CO-OP CHECKED (2026-12-11, 01:45–07:30 — the user: "check the co-op server, Rust's caching
issues, other issues and optimisation; play the whole map in multiplayer; fix and test again until all done")

**WHERE IT STANDS (07:15, committed 5003c24 and pushed — branch `outland-handbaked`):**
- The server is ready for its box: tests pass, a 1 500-player soak is clean (no leak, nothing dropped), a player's
  rooms read by an index, the Linux binary built on GitHub (`.github/workflows/server.yml`) — never on the box.
- Multiplayer played: the whole map by four at once (0 drops in 883 879 frames, no closures, no errors); every co-op
  harness brought up to date with the game and passing against a fresh server, but for three flakes below.
- One game bug fixed: a newcomer's car set down on the knoll's slope slid 5–38 m (`main.ts tooSteep`).

**NEXT, in order:**
1. THE KNOLL'S PAD — a flat crown wide enough for four cars (shaped at load, as the bays were), or a room's start on
   the bays: cars set down on the knoll's sides still slide now and then (`coopstrangers`' trace, below).
2. The flakes: `coopall`'s public hill climb (a player left on foot after climbing the tower — the harness's
   `ensureCar`), `coopwalkcar`'s walker — run each a few times, read their diagnostics.
3. On this PC: `winget install GitHub.cli`, `gh auth login` — then check the first `server.yml` run on GitHub
   (Actions) went green, and `deploy/deploy.sh user@box` fetches it.
4. The box: rent it, `OVERHILL_UDP_PUBLIC` set, backups copied off it.
5. Rebuild the CrazyGames zip (the game's source changed) before the upload; then the rest of the list below (§ the
   rest of the work in order).
6. Commands: `cd frontend && bash scripts/harness/coopsuite.sh <out> [tests]` (the dev server on :5200, the release
   server built); `node scripts/harness/coopways.mjs` for the whole map by four (~30 min).

**THE SERVER (Rust) — what was looked for, what was found:**
- **Its tests**: `cargo test` all pass (63 + the 4 flow tests + golden). The flow tests are a DEBUG build's —
  `cargo test --release` fails three of them ("no such map": their flat test map is refused by a release build, by
  design). Not a bug; README says so now.
- **"Rust servers never give memory back"** (what's said online — glibc malloc's arenas; Svix, Cloudflare write-ups):
  not ours — the server runs on **mimalloc**. A SOAK of 1 500 players (150 rooms of ten bots, `examples/load.rs`) in
  three rounds, the third with 40 % leaving and coming back a minute (4 597 joins, 3 121 hops): the server's memory
  124 → 128 → 130 MB, and the same with nobody in after the rooms closed — reused, not grown. Every round: 0 failed
  joins, 0 dropped, a pose to the others p50 20–21 ms / p99 44–48 ms, a ping p99 32–36 ms (server and 1 500 bots on
  one laptop).
- **"Rust's cache"**: Cargo's `target/` is never pruned — 8.9 GB on this PC; a 2-core / 4 GB box building a fat-LTO
  release would be slow and fill its disk. So the box NEVER BUILDS: `.github/workflows/server.yml` (new) runs the
  tests and builds the Linux binary on GitHub on each push touching `backend/` or `proto/`, Cargo's cache kept between
  runs (`Swatinem/rust-cache`); `deploy/deploy.sh user@box` now fetches the last good one with `gh` (`winget install
  GitHub.cli` on this PC first) — `BIN=` / `BUILD=local` the other ways. (aws-lc — the UDP channel's crypto — and
  SQLite are C: cross-building from Windows wants a Linux toolchain; GitHub's Ubuntu has one.)
- **Faster**: a player's rooms (the MULTIPLAYER screen's "your games", friends, their games) were read by walking every
  member row there is — `members` is keyed (world, player); now an index `members_player` (made on start, old
  databases too) and a test that the plan uses it (`db.rs a_players_rooms_by_index`); the session lists' statements
  cached (`prepare_cached`). Measured (node:sqlite, 300 000 memberships of 50 000 players): "your games" 15.3 → 0.05 ms
  a query, "are we friends" 17.0 → 0.02 ms — and every database call shares one connection, so 15 ms held up every
  sign-in and save behind it.
- **Read and found right**: the rate limits by address behind Caddy (the last X-Forwarded-For — the real player, not
  127.0.0.1); every queue bounded, a slow player cut off ("too far behind") rather than the room waiting; the UDP
  channels' routes forgotten when a player goes; the offer rate-limited; the crate book and the votes pruned; WAL +
  synchronous NORMAL, writes batched 250 ms; backups by `VACUUM INTO` (copy them OFF the box too — a dead disk takes
  both); the service restarts on a crash, drains on a restart, 65 536 files.
- **UDP off = a "404" in every player's console**: a server bound to every address without `OVERHILL_UDP_PUBLIC`
  has no UDP, answers the game's offer 404 and the game stays on its WebSocket (as designed). `beyondtheridge.env`
  sets both — keep them set on the box, or every console shows it.

**MULTIPLAYER PLAYED — every co-op harness, each against a fresh server** (`run.sh` in the session's scratchpad: the
server per test, its log kept, the panics counted — none, all night):
**THE WHOLE MAP IN MULTIPLAYER** (`coopways.mjs`): four players, each in a browser of their own, one room — all
130 valley tracks and outland roads shared out and driven AT ONCE (186 km, 30 min at 30 m/s): **0 frames over 100 ms
of 883 879** (2026-12-05: 3), the session never closed, each page still drawing the other three at the end, no page
errors.

**What failed in the first round, and why** — every one the HARNESS out of step with the game, none the game or the
server (each fixed in the harness, then played again until it passed):
- the room's start moved to the RIDGE'S KNOLL (2026-12-09) — rock and a slope: a "stopped" car creeps there and can't
  be got out of, three aboard pull away at 9 km/h, no flat ground within 140 m, the nearest king course another →
  `coop`, `coopsession`, `coopwalkcar`, `coophill` now drive down to the bays / the shore road first;
- FOUR A ROOM (2026-12-04) — `coopsession` still loaded ten, `coopstrangers` read "4/10";
- the places FOUND BY THEIR CIRCLE (2026-12-10) — `coopsurvey` stopped 6 m off a place; now into its circle;
- a new player's ◆ 100 (2026-12-10) — `coopsurvey`'s late joiner's pay;
- the GARAGE rebuilt (2026-12-03/04) — `coopevent` pressed E for the tabs (E steps the cars on VEHICLE now) and read
  `.oh-row` / `.oh-swatch`; now the tabs clicked, `.gx-row` / `.gx-swatch`;
- the MULTIPLAYER screen (tonight) — `coopmenu` rewritten for it: HOST A GAME → in with its code → a friend's JOIN A
  FRIEND → in → YOUR GAMES "2 / 4";
- the solo time race's ACCEPT is in the page too (hidden) — `coopdrop` tapped it, not the event's;
- browsers launched WITHOUT `--disable-renderer-backgrounding` & co. (12 harnesses — added): a page Chrome counts as
  hidden stops its frames, so stops sending poses — another player "frozen" 340 m back. `posejump.mjs` (new) proves the
  game's side: a 340 m jump drawn on the other screen in 141–376 ms over UDP, a 30 m/s drive followed within 7 m;
- a car put down on a solid thing is set clear of it (26 m off — out of the start ring), put down still settling ("Stop
  the car to get out" — pressed once only), two cars put on one spot, the walker's steering learning from a teleport;
- Windows has no SIGTERM (Node's kill ends the server outright): `coopstrangers`' drain messages are a Unix box's —
  `tests/flow.rs` checks the drain itself everywhere;
- weapons are OFF (`features.ts WEAPONS_ON`): `coopfight`'s gun checks can't pass — left out of the suite.
`frontend/scripts/harness/coopsuite.sh <out> [tests]` (new) runs them all, each against a fresh server.
**ONE GAME BUG FOUND — A NEWCOMER'S CAR SLID OFF THE KNOLL** (`main.ts byHost` / `spreadOut`): in the final round a
player's car "stayed put while typing" — it had moved 8.65 m with nobody driving. Measured (a car set down at 39
spots round the knoll, left alone 8 s): it holds on ground up to a slope of 0.36 and slides 5–38 m on 0.39 and
steeper. The host-side set-down tested the slope across 4 m through the car's MIDDLE only (22°, 0.40) — a car with
its wheels on a steeper bit beside that passed. Now `tooSteep`: the ground 3 m all round the spot, eight ways, none
rising or falling more than 0.3 (17°); the same test for `spreadOut` (a car moved off another's), which had none.
The game's source changed: **rebuild the CrazyGames zip** before an upload (`npx vite build`, then as
`docs/CRAZYGAMES.md`).

**THE FINAL ROUNDS (05:13–07:15)** — the whole suite once on the code before the fix (24 harnesses, coopall skipped —
286/286 earlier that night, only harnesses changed since), then the ones the fix touches again on it:

| harness | final round | on the fix | |
|---|---|---|---|
| coopsession · coopmenu · coopcrate · coopgarage · coopkeepdamage · coopplane · coopplanedrop · coopplane4 · coopwreck · cooptouch · coopsurvey · coopdrop · udpcheck · skysync · towtest · winchtest · compwinch · coop · posejump | ALL PASS | coopsession 32/32 | |
| coophost | 12/12 | 11/12 on the fix's first cut (two cars inside each other — the stricter slope found nowhere and left one where it was) → the second cut falls back → **12/12** | |
| coophill | 14/14 | 14/14 | |
| coopstrangers | 56/57 (a car moved 8.65 m while typing) | 57/57, then 56/57 (64 m) | OPEN — see below |
| coopevent | 55/57 (Asha set down ON the hide course's start: something solid there, her car put 26 m off, out of the ring) → five starts in the harness 5 m off | 91/92 (the race's standings read 0.2 s after Asha's 3rd checkpoint fell due → read at 4.0 s) | |
| coopwalkcar | 10/10 | 9/10 (Ravi's walk stopped 8.2 m short of the car's side) | flaky: the harness's walker steering |
| coopall | — | the private game ALL PASS; the public one all but its HILL CLIMB: Pia still on foot after the race up the tower (the harness's `ensureCar` — steps her beside her car, F — didn't get her in), so the climb ran with two | OPEN, a harness flake to watch: the same in the private game passed |

**OPEN, in order:**
1. `coopstrangers` — "the car stayed put while typing": twice tonight the typist's car MOVED (8.65 m, then 64 m in
   ~1.5 s — not a slide, too fast: something set it somewhere). The harness never moves the cars; the host's set-down
   (`byHost`, ≤ 24 m, for 20 s after joining) and `spreadOut` (≤ 28 m) are the game's only movers there. The harness
   now TRACES the car (x, y, z, km/h every 100 ms) when it fails. Its last run (07:10, 1.26 m): NOT the keys — the car
   SLIDING, 0.1–3.6 km/h, 2 m down, at (−1050, −1478): 34 m east of the knoll's spawn, on the side the probe found cars
   slide on (0.39–0.8). So the knoll's slope again: a newcomer's car still ends up there now and then (left where it
   spawned when nowhere was clear, or moved there by `spreadOut`'s last pass). Next: give the knoll's crown a flat
   PAD wide enough for four (the ground shaped at load, as the bays were), or set a room's start on the bays.
2. `coopall`'s public hill climb — a player left on foot after the race ends up the tower; and `coopwalkcar`'s
   walker. Both passed in other rounds.
3. `gh` on this PC (`winget install GitHub.cli`, `gh auth login`) — `deploy.sh` fetches the server built on GitHub.
4. The box's backups copied OFF the box (a dead disk takes the database and its backups together).
5. `coopfight` waits for the weapons (`WEAPONS_ON`); `coopfollow` is a tool (it follows a real player).
6. Rebuild the CrazyGames zip (the game's source changed: `main.ts`'s set-down).

## 0b · Committed 554c304 (2026-12-10, latest)
- **THE OPENING FILM OFF** (the user: "CrazyGames needs a player to start the game as soon as it loads — comment it,
  don't load it too"): `features.ts FILM_ON = false`; a new game goes straight into play on the knoll, Hank's helper
  after. `Intro.ts` / `IntroScore.ts` are now dynamic imports (`main.ts beginFilm`, `Audio.score`) — never fetched
  unless the film plays. `?intro=1` plays it (introcheck / filmstart / introshots / promo pass it); `?benchmark` turns
  it on itself. The game's music now starts 1.5 s AFTER `gameplayStart` (its 1.9 MB was in CrazyGames' count):
  **22.0 MB to gameplayStart** (was 23.9; `cgdownload.mjs`). `newgame.mjs` checks NO FILM (`FILM=1` when it's on).
- **THE WINCH ON THE COMPANION'S CAR**: the winch's car targets were co-op players' cars only. Now his parked car is
  one too (`Winch.ts COMP_SID`, `Companion.towCar` / `towed` — dragged along the line against rolling and slope,
  his car turned to trail its hook) — `compwinch.mjs` (winched 11 → 6 m, towed 76 m upright).
- **YELLOW CIRCLES** — the garage's GTA marker shared (`Marker.ts`; `Shops.ts` uses it):
  - round every CRATE by the roads (`Crates.ts`, r = the 4 m reach);
  - at EVERY PLACE to discover (`PlaceMarks.ts`, `?placemarks=0`): a place is found ONLY by driving / walking into its
    circle (r 3.5 m), no longer by coming within its radius. The circle is settled on dry, level ground clear of trees,
    rocks and the place's own colliders, nearest the middle (rings out to the pad × 1.2 + 32 m; level within 1 m, else
    1.8 m), shown within 300 m. 578 of 581 places get one; 3 (the Island Shrine, the Hand in Long Mere, Quiet Hours
    Beacon) have no such ground and are still found by coming near. A settle 1 ms at worst (the physics' 40 m grids —
    `Physics.near`). `placecircles.mjs` (not found at 31 m, found driving in at 55 km/h; the crate's ring; shots).
    Harnesses that discover by coming near (`explore.mjs`…) may need to drive into the circle now.
- **CRATES RESPAWN EVERY DAY** while the game is open: at UTC midnight (the daily crate's day) yesterday's are put away,
  today's ~111 planned, the taken list new, a toast (`Crates.newDay`, looked at every 30 s) — `cratecheck.mjs` 7b.
  (A new page on a new day already gave a new set.)
- **A NEW GAME'S FIRST MINUTE** (2026-12-11 — the user: "to make people play at least 1 min we need something
  interesting at the beginning … make the circles thing and shorten Hank's speech"): three STARTER CRATES in yellow
  circles (◆ 40 / 50 / 60 — `start.ts starters`, `Crates.starter`, given with Hank's helper in a new game only, solo;
  `?starters=0`): the first straight ahead of the car, 40 m off the knoll (W alone — paid at 9 s), the second on the
  natural sweep round the knoll's north side, the third 95 m on east towards Lookout Peak (the hillside straight down to
  the track is rough and wooded). HANK SHORTER: 4 lines, not 8 (no look-about list; the first points at the circle) —
  `Tour.ts script`. `firstminute.mjs`: paid at 9 / 41 / 74 s, the later two driven by the game's autopilot, which
  creeps off-road (~6 km/h) — a player is quicker. Not done: a PLACE to discover near the start (the nearest is 470 m,
  Driftwood Camp — a new one changes the place count and the co-op survey: the user's call).
- **CONTINUE ON THE KNOLL**: a journey saved before the car drove off opened on the chase view behind the car — now the
  new game's wide first view (its own hour kept; `main.ts` the start's view block). `playstart.mjs` (every frame after
  PLAY / Continue — `CONT=1`, `ERASE=1`, `HEADFUL=1`).
- **REPAIR FROM THE SEAT**: the spanner button over the car shows in the car once it's stopped (< 5 km/h) — **U** (R in
  the car is its reset; R on foot as before), a tap on a phone. **A NEW PLAYER: ◆ 100 and 2 repair kits**
  (`journal.ts NEW_COINS / NEW_KITS`). `seatrepair.mjs`, `newgame.mjs`.
- **MULTIPLAYER** (was CO-OP on the title — the user: "make these menus simple"): three choices — QUICK JOIN, HOST A
  GAME (a code), JOIN A FRIEND (the code); the closed-friends and solo-on-the-server kinds no longer offered there (their
  code kept); plain words (Open / Private game), no lone tab. `mpshots.mjs`; `coopsession.mjs` passes its host / code /
  quick-join steps against a local server.
- **DECIDED (the user, 2026-12-11): the server's database stays SQLITE** (one box; WAL; writes batched in `db.rs`) —
  PostgreSQL only if there is ever more than one server. No own registration: CrazyGames' accounts and the DATA MODULE
  for players' progress (planned, not built); the box: 2 cores / 4 GB, the binary built off the box (`deploy.sh`),
  2 GB swap, a domain for HTTPS, UDP 5290, nightly backups of the db file.
- Checked: `winchtest`, `garagetest` (it now leaves the circles out of its scene count — `userData.marker`),
  `benchcheck QUICK=1`, `newgame`, `cratecheck`, `placecircles`, `compwinch` — all pass.
- **The laptop's GPU clocks are still LOCKED** from the Chromebook calibration (`nvidia-smi -lgc 210,210`,
  `-lmc 405,405`): undo in an admin shell with `nvidia-smi -rgc` and `nvidia-smi -rmc` (or a restart).

## 1 · The server (the user's: rent the box) — co-op depends on it
- docs/NEXT_coop.md §1: the 4-core box, `backend/deploy/`, `OVERHILL_ORIGINS=https://*.crazygames.com`, UDP 5290 open,
  an hour of load (`backend/examples/load.rs`), a real stranger from another network.
- Then the game built for it: `VITE_SERVER=https://<the box> npx vite build`, the zip again (leave out
  `oth/valley/*.bin`, `assets/bmw_e30*`, `assets/mercedes_g500*`), `cgzip.mjs` — CO-OP back on the title (`api.ts COOP_ON`).

## 2 · Upload to CrazyGames
- Their **Preview tool** with the real SDK: `loadingStart` → `gameplayStart`, mute, the room / invite on their bar,
  `disableChat` — none of it run against the real SDK yet (only a stand-in).
- The form from `release/crazygames/SUBMISSION.md`; landscape; the lobby size 4 once co-op is in.
- **The name**: CrazyGames already has "Ridgebound" (off-road, "beyond the next ridge") — the user's call.

## 3 · Phones (nothing has run on one)
- docs/PLAN_phone_test.md: the controls, 60 fps on a ₹15k phone, the text and cards at 800×450 on a real screen, the
  film's SKIP by touch, the crate's button, iOS audio after a call.

## 4 · The mobile homepage: ≤ 20 MB to `gameplayStart` (27.7 MB measured on the Windows laptop, 2026-12-10 night)
- Done meanwhile (the section below): the music after `gameplayStart`, the two mono beds re-encoded. What's left is
  ~20 MB before PLAY (the map's grids, `places.glb`, the plane, the character) and the beds under the film.
- The world's ambient beds streamed under the film (stream + wind ≈ 3.6 MB) — the film without them (its own score
  only) would bring it near; the user's call (it changes the film's sound).
- Then: `places.glb` (2.9 MB) split so only the start's and the film's places load before play (the friends' cars as
  `.m.glb`: only ~0.1 MB each — a phone takes them already). Measure with `cgdownload.mjs` (`TOP=40`).
- Not MP3 for the streamed beds: Chrome fetches a whole MP3 for a media element, only the part played of an Ogg.

## 5 · Safari and a 4 GB Chromebook (CrazyGames turns a game off on either if it runs badly)
- Safari on the Mac (WebGPU / WebGL2, the Ogg beds — fall back to MP3 there if they don't play), the memory after an
  hour (`leakprof.mjs`).

## 6 · The video, better
- The crash itself: `promo.mjs crash` stalled on a boulder in the run-up (only the fire and the blast are in) — another
  spot (`crashprobe`: a flat run-up, a lone tree, nothing between), the car's nose is −z (heading = atan2 + π).
- The World Tree at night: too dark at 20:00–22:30 — brighter grade for the shot or dusk ~19:30, closer to the pools.
- Then `promocut.py` with `edit.json` again; covers unchanged.

## 7 · Decisions still open (the user's)
- The grove's night lights: +0.03–0.06 ms (keep or thin) — docs/REST.md below, the grove's section.
- Crates on the minimap / map (now: finds, no markers).
- The opening film's 85.75 s: CrazyGames' FULL LAUNCH wants new players in play at once (≤ 1 click) — SKIP is one
  click now; a shorter film or the film after the first drive would be safer.
- The clouds' cost in the air (docs/CLOUD.md).

## 8 · FULL LAUNCH (after Basic Launch's numbers: play time, day-1 retention, conversion, the cover's clicks)
- The SDK's **Data module** (or their Automatic Progress Save) for every key `save.ts` / `settings.ts` write.
- **Their accounts**: `getUserToken()` checked on our server, the co-op account made from their userId, their
  username and avatar; guests still play; no logging out.
- **Ads** through their SDK only: a midgame at natural breaks (out of a garage, an event's results — never driving),
  rewarded for a bonus with a ◆ alternative (double a crate, a free repair), the sound muted while one plays.

## 9 · The rest, from the sections below
- 1000+ fps at ULTRA: a renderer project (per-draw setup, the scene sync) — the user's go-ahead first.
- The outland's claims; the Wardens' rewards; the roof racks and lights on more
  cars; the events played by real people.

# The graphics settings kept as set; the engine's sound (2026-12-10, late night — on the Windows laptop, NOT committed)

**1. SETTINGS › GRAPHICS** — the user: *"need proper settings, don't auto adjust it, add auto option there but need more
features, like anti-aliasing to be set, and fixed settings. Now it automatically reduced"*, then *"only reduce some
thickness of grass automatically, and need option to set needed anti-aliasing"*. What lowered the picture was the
dynamic resolution, hidden in Resolution "Auto" (slow two seconds → the pixel ratio −15 %, down to half).
- **Resolution** fixed: 100 / 90 / 75 / 67 / 50 % — never lowered by the game (an old 'auto' is read as 100 %).
- **Grass thinning** Auto (the default) / Off — THE ONLY THING THE GAME CHANGES BY ITSELF: the same once-a-second step,
  now on the grass (`Grass.thickness`: the near density × 1 … 0.45 — the shader's own rank cull, so no tuft pops,
  the rest wider, the ground still covered). Off: nothing changes by itself.
- **Anti-aliasing** Auto / Off / 2× / 4× (MSAA; WebGPU has only 4×: 2× there draws 4×) — a hand-picked one kept
  on every device (`quality.ts`: `?aa=1&msaa=`).
- **Frame-rate limit** Off / 30 / 60 / 120 (`main.ts` `fpsCap`: a frame due early skipped whole, on the beat).
- **Renderer** Auto / WebGPU / WebGL 2 (`?api=`; restarts).
- **Upscaling (FSR) REMOVED** — the user: "remove upscaling FSR, it must always be off": not in the menu, a choice made
  before dropped (`settings.ts`); `?fsr=` left a developer's A/B only.
- **Quality** picked by hand is drawn as picked: the weak-GPU (Chromebook) lightening only under Auto (or `?gpu=weak`).
- `scripts/harness/gfxsettings.mjs`: the CPU ×6 — the defaults hold the resolution and thin the grass; Off moves
  nothing; a 30 limit runs ~30; 75 %; 2× on WebGL 2; Off; the tab lists them all. `__oth.drawn()` gives
  `grass`, `aa`, `api`.

**2. The engine's sound** — the user: *"the car's sound is really bad … it's not just weak or good PC, the whole sound
is real shit"*; asked, chose **a bought loop pack**, and *"the engine, and the gear change in all cars"*.
- Why it's bad: each car's freesound.org clip (cold starts, revving in neutral, drive-aways off a phone mic, street
  noise), pitched up to 2.6× and stitched 6–9 times a second; for half the cars the stitched pieces barely alike
  (normalized correlation ~0.45 even aligned — the Offroader, the Seventy). No player fixes that source.
- Done meanwhile, in the player (`engineSynth.ts`): a grain that still fits the revs PLAYS ON (no crossfade); a jump
  lands IN STEP with what's playing (WSOLA: the start within one engine cycle that best matches, the recording's
  `f0` now sent) and crossfades in amplitude when alike. And THE LOOP BANK mode, ready for the pack: seamless loops at
  fixed rpm, on and off the throttle, the two either side of the rpm crossfaded, each pitched 0.5–2×, on/off by the
  load (a lift and a gear change heard as the overrun — the old 60 % volume dip at a shift cut to 15 % with a bank);
  loaded by `Audio.loadBank` from `engine/bank/cars.json` (car → set) and `engine/bank/<set>/bank.json`
  (`{ loops: [{ rpm, on, off }], gain }`), `?engbank=0` the A/B. Checked off-line on a made-up bank (an 800 → 5000 rpm
  sweep): no click (the worst step 2.4× its neighbours), the pitch on the revs throughout.
- **Waiting on the user**: the pack bought and downloaded (unzipped anywhere, its path told) — then: each loop's rpm
  measured (`engines.mjs`'s pitch tracker), levelled, a set mapped to each car by its engine, the gear change's sound
  chosen from it, `engcheck.mjs` and a drive in the game.

**3. THE BENCHMARK** — the user: *"I want exact numbers because I am going to publish"* (emulation can't give a
Chromebook's or a phone's: Chrome slows no GPU). `?benchmark=1` (`oth/Bench.ts`; `src/main.ts` adds the rest — a fresh
game, nothing saved, the film, no companion / tour / tips / race offers, no frame limit; the player's graphics settings
KEPT): the load, a START screen (GPU, renderer, screen, quality), the opening film whole (its twelve shots each a part)
and a 40 s drive by its own hand on the nearest valley track (`Vehicle.pilot`, drivetour.mjs's driver), then RESULTS —
per part and overall: average fps, the 1 % low (the 99th-percentile frame), the worst frame, frames over 50 ms, the main
thread's whole frame (update + the render's submit — `frameCpu`); the device; COPY (JSON), RUN AGAIN, TITLE;
`window.__othBench` and a `[benchmark]` console line for a harness. `?benchmark=gpu` times the GPU too (PlayCanvas's
profiler — it slows the frame itself: its fps not comparable). `scripts/harness/benchcheck.mjs` (PORT, CPU): START after
the load with the film held, every part measured, the car drove (617 m), nothing saved, no errors. This laptop, headless
(its cap 144), ULTRA 4× MSAA WebGPU 1366×768: 142 fps, 1 % low 133, CPU 3.4 ms, load 19 s on the production build.
- The user's first run (their Chromebook window, the CPU ×4, maximized — 1536×730 @1.25, WebGPU, not `?gpu=weak`)
  measured the drive ALONE: a CONTINUE left asked for in the tab (a setting's APPLY & RESTART) loaded the saved game
  and the film never played — fixed (src/main.ts clears it, `ride=car`; a result without the film says so;
  `benchcheck.mjs CONT=1`). Their second run: overall 33.6 fps (1 % low 12), the film 29–43 fps at 16–26 ms CPU, THE
  DRIVE 22 fps at 36.7 ms CPU, 245 frames over 50 ms — unthrottled the drive costs 3.6 ms against the film's 3.0, ×4
  it's 36.7 against ~17: the drive grows faster than the throttle (a suspicion, not checked: the physics' catch-up —
  more fixed steps a frame as frames slow). The first thing to look at for the Chromebook.
- **No Chromebook to hand** (the user): no online service has real Chromebooks with their GPUs (LambdaTest's ChromeOS is an
  emulator; BrowserStack real Android phones have real GPUs). Proposed: this laptop CALIBRATED — the CPU throttle set
  by a published browser score (Speedometer) of a Celeron Chromebook, the RTX's clocks locked low (`nvidia-smi -lgc` /
  `-lmc`, an admin shell: 210–3105 MHz graphics, memory 405 / 810 / 6001–8001 MHz) to the Time Spy ratio of an Intel UHD.
- **THE LAPTOP CALIBRATED AS A CHROMEBOOK** (done 2026-12-10, late): the CPU by Speedometer 3.0 (`cpucal.mjs`): this
  laptop 23.6; Chrome's throttle ×2 8.91 · ×2.5 7.24 · ×3 5.69 · ×4 3.87 · ×5 2.96 · ×6 2.27 — against helentech.jp's
  N100 9 · Kompanio 540 6 · N4500 5 · N4020 4: **×2 an N100, ×3 a Kompanio, ×3.4 an N4500, ×4 an N4020** (not linear: the
  ×4 window was an N4020). THE GPU by its clocks, locked by the user in an admin shell — `nvidia-smi -lgc 210,210`,
  `-lmc 405,405` (undo: `-rgc`, `-rmc`, or a restart): 210 MHz of ~2.6–3.1 GHz, the memory 405 of 8001 — ~12× the
  compute, ~20× the bandwidth: the Time Spy gap to an Intel UHD (10–20×). Not measured against the unlocked card.
  THE BENCHMARK so (`PORT=4173 CPU=3.4 Q="gpu=weak&tier=ultra" benchcheck.mjs`, 1366×768, WebGL 2, MSAA 2×, ULTRA):
  **52 fps overall (51 again), 1 % low 29**, the film 45–62, the drive 48, CPU 14.7 ms; the grass thinned to 0.45 almost
  at once. The CPU at full speed, the card still slowed: **60 overall** (the island 55, the hill climb 47, the drive 52) —
  THE GPU IS THE CHROMEBOOK'S LIMIT, the CPU's ×3.4 the rest (60 → 52). WebGL 2 has no GPU timer in Chrome
  (`?benchmark=gpu` n/a there). Next: the GPU's passes timed on WebGPU at the locked clocks, the costliest cut.
- **NEXT**: the link on real devices — a Chromebook (over HTTPS: plain http on the LAN loses WebGPU and the engine's
  worklet), the POCO phone (docs/PLAN_phone_test.md) — then fix what they show.

# The download, the film's friends' drivers (2026-12-10, night — on the Windows laptop, NOT committed)

The user: *"check latest commit and continue with the rest of the work"* — the list above, what needs no decision,
no phone, no Mac and no server:

1. **The download to `gameplayStart`** (§4) — `cgdownload.mjs` runs on Windows now (`PHONE=1 TOP=40`): 31.85 MB
   at first here (the Mac's 25–26 MB had less of the beds streamed), then **27.69 MB**:
   - the game's music (`music_etirwer.ogg`, 1.9 MB) was fetched in the very moment of `gameplayStart` — the film's
     end gives the music back — and counted; now 1.5 s after it (`main.ts` the film's `done`). It fades in over
     6 s from silence: nothing heard changes.
   - the two MONO beds were 248 and 232 kbps as downloaded — `amb_wind_grass.ogg` 2.6 → 1.0 MB,
     `amb_waterfall.ogg` 1.3 → 0.5 MB at Vorbis q6 (~92 kbps mono), the same length to the sample (their loops
     unchanged); docs/ASSETS.md says so.
   - **Left, the user's call**: the beds under the film (`amb_forest.ogg` alone 2.4 MB of it — Chrome reads ~60 s
     ahead of what plays) and ~20 MB behind the title. The friends' cars as the phones' `.m.glb` saves ~0.1 MB each
     (8 %, not the 0.3 MB thought) — and a phone on LOW / MEDIUM takes them already (`carDetailFor`).
2. **The film's friends have DRIVERS** (§9) — docs/PLAN_intro.md, its end: a walker at each friend's wheel, his own
   jacket colour, the character's bytes shared (`Character.load`: one fetch a page — the companion's too). A bug
   found with it: a clip played with a fade of 0 waited for a frame's time (a seeked film kept the standing pose —
   heads through the roofs); now at once (`Character.play`).
   Checked: `tsc`, `npm test`, `introcheck.mjs` (a new check: each driver seated, his head under the roof) ALL PASS,
   `introshots.mjs PLAY=1` no frame over 70 ms, `companion.mjs` ALL PASS (one run in three failed its "takes his own
   car" — the run before the change passed, the one after too: the harness's flake), `cgdownload.mjs`.
3. **Not done here**: §6 the video — the footage and `edit.json` are on the Mac (not in git) and this laptop has no
   Python for `promocut.py`; §5 Safari; §3 a phone. The Wardens' rewards are "a design choice" (docs/NEXT_left.md §7)
   and the outland's claims large — both the user's word first. The racks and light bars already fit every car
   (`Gear.ts`, measured off each roof): that line of §9 was stale.

# The film's start, its friends' cars, the damage kept, the crates by the roads (2026-12-10, late — NOT committed, branch `outland-handbaked`)

START HERE. On top of the section below (the winch, co-op in the film). The user: *"all okay, but it blinks the game
first then starts the video — fix that. Also if the car has broken, when we continue the next day the issues still
need to persist for that user. Also now you are showing multiple users but need to show them with different vehicles"*;
then *"add crates at random places that give some money, 20 to 60 … like a crate … within 4 m a button above it: a key
or the mouse on PC, a tap on mobile"*; and *"always use headless Chrome"* (a harness had been run headful once).

1. **No blink before the film** — the loading's black cover now stays up till the film's veil is (`main.ts warmCover`);
   `filmstart.mjs` records every presented frame and the page's state, three ways in, twice each: ALL PASS.
2. **The damage kept for the player**, solo and co-op (`save.ts saveDamage`, docs/DAMAGE.md §5b) — `damagenextday.mjs`.
3. **The film's friends in other vehicles** — Forty-Five, Bronc, Seventy, each its factory colour, on its own wheels
   (docs/PLAN_intro.md, its end).
4. **The crates by the roads** — `Crates.ts`, `Kit.lootCrate`, ◆ 20–60, a button within 4 m (E / click / tap), ~111 a
   day, kept for the day; the island's daily crate the same model (docs/CRATE.md, its end) — `cratecheck.mjs`.

Checked after all of it: `tsc`, `npm test`, `vite build`, `introcheck.mjs`, `introshots.mjs PLAY=1` (no frame over
70 ms), `winchtest.mjs`, `keepdamage.mjs`, `coopkeepdamage.mjs`, `filmstart.mjs`, `damagenextday.mjs`, `cratecheck.mjs`.
**Open:** the crates' GPU draw not A/B-measured (one 700-triangle mesh when in view); the friends' film cars fetched
during the film (~1.8 MB, gzipped) — not before PLAY; no crate on the minimap (finds, not markers — the user's call).

# The winch from the seat, the tow, co-op in the film (2026-12-10, late — NOT committed, branch `outland-handbaked`)

START HERE. Two things the user asked for, both built and checked on the Mac, nothing committed.

**1. The winch from the seat** (`Winch.ts` rewritten — `docs/MULTIPLAYER.md` §9, its top). The user: *"now the user
needs to get out of the car to do that, so remove that: click a key and the mouse pointer becomes a small circle and
we can point it at trees and tree stumps, so the rope ties a knot there, and we click the same button to pull. On
cars: click a car and it gets attached to the other car's back; then that player can pull you to a garage so you can
repair. High-power cars can help others climb hills."*

- **E** at the wheel: the pointer (a small circle; amber and named on a tree, a stump, another player's car, a
  keystone within 25 m; red past it). **A click**: hooked — round a trunk THE KNOT (a ring of the rope at the drawn
  trunk's radius). **E**: winch in / stop. **Hold E**: unhook. Esc / the right button: the pointer away.
- **The tow**: hooked onto a car's back, its driver drives and you follow — a kinetic rope between cars (9 kN/m, damped
  by the ends' speed apart, the other end put where it is now), the towed car in NEUTRAL with its pedals up
  (`Controls.towed`, `Drivetrain.pedals`), the hauling one's centre diff locked, 85 % of a hill's pull taken off the
  car on the low end. The garage's circle opens for the car ON THE LINE, not the one towing.
- The by-hand flow is gone whole: the walk and carry, the four clips, `rope.glb`, `ropeclips.mjs`, `towlook.mjs`,
  `Character.RopeClip`, Remotes' rope clips. The wire is unchanged (`point` of a fixed hook says ring / tree / stump).
- Checked: `winchtest.mjs` (solo, ALL PASS), `towtest.mjs` (three players, ALL PASS — the tow 0 → 59 km/h, the gap
  10.2 m; the garage; the hill: 47 m hands off on an upgraded car's line, 81 m driving on it, 42–67 m alone),
  `wardens.mjs VAULT=1`, `npm test`, `vite build`. Cost: none put away; 0.06 ms a frame while the pointer is out.
- What bites: `towtest.mjs` needs the server (`cd backend && cargo run --release`, a scratch `OVERHILL_DB`); a
  part-time 4×4 in two-wheel drive cannot haul — hence the lock under tow; the stiff line between cars hammers (kept
  for trees and keystones only). Not done: throwing another's hook off your car (a wire change); a phone.

**2. Co-op in the opening film** (`Intro.ts`, 85.75 s — `docs/PLAN_intro.md`, its last section). The user: *"we never
show others, the co-op thing — add four players, show the events and all; all in 20–30 seconds; cut some section if
you want … also add that in the video too, like helping others."* The island's three shots are FOUR cars now — the
convoy, the HILL CLIMB, KING OF THE HILL on the top — and a new one, THE TOW (44–50.25: our car hauling a friend's up
the hill on the line): 26.25 s of co-op. Cut for its room: the far push at the peak (the tower's drift kept).
`introcheck.mjs` ALL PASS; played through on ULTRA and LOW with no frame over 70 ms.
**The user's eye wanted on:** whether "20–30 seconds" meant the co-op part (taken so) or the whole film; the friends'
cars without drivers; the new bars of music.

# The opening film: the island, the rain drive, the plane (2026-12-10, night — NOT committed, branch `outland-handbaked`)

(Its times are the 87 s cut's — since that night's later round the film is 85.75 s: the section above, `docs/PLAN_intro.md`.) The user: *"in the starting video show our small island too, and some driving on the island, up to its
top … a first-person drive in the rain with the wipers on, on some hill, zoomed out and in, showing the far view … the
plane flying — our aim is an initial video so good that people will love it"*. The film (`Intro.ts`) is 87 s now (was
52): five new shots between Hidden Falls' title and the World Tree, the old ones as they were.

| s | shot | what |
|---|---|---|
| 31.5–39 | **G the island** | low over the BROKEN BRIDGE toward it, out of the lake's morning mist; its card THE LAKE / THE ISLAND; the car small on its shore road |
| 39–45.5 | **H the climb** | the car on the road up the island's peak, from the bank above — the lake behind (a tripod on the high side, turning with it) |
| 45.5–51.5 | **I the top** | it comes out of the sunrise onto the peak's plate and stops by the flag; the camera rises round to its west side |
| 51.5–57 | **J rain, from the driver's eyes** | the film's own shower; the wheel in his hands, the dials, the WIPERS going, drops on the glass; the lens held, then pushed in (62° → 47°) and lifted off the dials to the valley past the bonnet |
| 57–60.25 | **J rain, outside** (a cut) | behind and above, pulling back and widening (44° → 54°): the car small on the hillside, its lamps lit, the far land in the rain |
| 60.25–66.5 | **K the plane** | the Kestrel in a banked turn round the island's peak (R 330 m, 46 m/s, 33° of bank), the camera off its outer wing; it pulls ahead |

- **THE FILM'S CAR** is one `RemoteCar` (the player's own car and paint) for all its drives — the island (26 km/h), the
  hill (29), home (21, unchanged): `main.ts filmDrive` gives its three ways (`path` home, `isle` — `isle.ts isleWayUp`:
  the east road then the climb —, `hill` — the track by `FILM_HILL`, downhill), `Intro.carAt` poses it on any of them
  (heading for the way 7 m on: no step at a vertex — the driver's view turns with it). It's made even when no way
  home is found (the glide in stays the fallback there).
- **THE DRIVER** sits in it (`show(film, real)` — the hero `sitIn` the film's car while it's drawn, back in the real
  one at the swap or a skip), posed AFTER the car each frame (`hero.update(0)`; he was a frame behind). From his eyes
  (`drive.eye`): his head's place under the roof lining, play's own first-person tilt, his head not drawn, the near
  plane a cabin's (`filmFpp`).
- **`RemoteCar` WIPERS** (`Vehicle.ts`): `wipersOn` (set before its car is given) builds the model's blades on their
  pivots; `wipers` sweeps them and wipes the drops' fans (`Drops.ts`, as ours); `lit` its lamps by day. Another
  player's car is untouched — it builds none.
- **THE SHOWER is the film's own**: its weather pinned CLEAR from PLAY (a new game's random spell could rain on the
  whole film), `rain(true)` snapped in under the black before J and out before K (`settleWeather`), the game's own
  weather given back at the end or a skip. `expose` opens the lens ×1.8 in the cabin, ×1.3 outside (a dim wet dawn
  read as black) — `renderer.toneMappingExposure`, put back.
- **THE PLANE** is `plane.copy()` (as another player's is drawn), made the first time it's asked for, removed after.
- **THE SCORE** (`IntroScore.ts`) re-timed: +35 s after the title — an island theme (G – D – Em open and slow, then a
  light pulse from 39 s as the car climbs), the rain with no pulse (low held Bm – G – Em, single high notes like drops,
  a breath in), the plane wide open (D – Bm – A, the pulse back); the tree, the drive and home as they were, 35 s on.
  **Never listened to** (headless) — the user's ear.
- **Without a car** (`?introdrive=0`, `?isle=0`): H / I round the island's peak from the air, J the valley's peak in the
  rain, K the same.

**Checked**: `introcheck.mjs` ALL PASS — new: the car on the island's roads, stopped 5.0 m from the plate's middle
35.8 m over the lake; the rain drive raining, from the driver's eyes (0.37 m from the car's middle), wipers on, lens
×1.8; then outside; the plane on its circle 76 m over the lake, dry; the World Tree with no car / plane / rain; and
SKIPPED OUT OF THE RAIN DRIVE: dry, weather `auto`, lens ×1, the driver in the real car. `introshots.mjs PLAY=1`
(ULTRA and `TIER=low`): no frame over 70 ms in any shot (worst 40.9 ms, the shower's first frame, under the black),
the hand-off 0.000 m; `SNAP=t,…` (new) takes pictures as the clock passes — the blades mid-sweep at 53.0 / 53.3 /
55.5 s. The drive home 63 m at 21 km/h as before. `tsc`, `npm test`, `vite build` pass.

**Cost**: none in play — the film's car, plane, weather and exposure are let go at its end; `RemoteCar` builds wipers
only for the film. The drops on the glass are ULTRA's (`dropsFor`): on lower tiers the rain drive has the rain, the
wipers and the hands, no beads.

**Left**: the user's eye on it at full speed and with sound (the score's new 35 s first); a phone; the reveal's first
second is thick with the dawn mist (it clears as the camera comes down — kept, but a call); the plane has no pilot
(seen from 12 m — the glass is dark); the far ground under the plane is the far paint (soft).

---

# The World Tree's leaves and its grove (2026-12-10, evening — NOT committed, branch `outland-handbaked`)

The user, on the tree below: *"trunk and body is real good, but leaves are just a blob and some normal
leaves on it — I need it exactly like leaves, refer Genshin Impact, make perfect; and give a different vibe there:
fireflies at night and different music and all, and some water and all — make it amazing"*.
- **THE CROWN, LEAVES ALL THROUGH** (`WorldTree.ts`; the trunk, roots and limbs untouched): each leaf mass was a
  leaf-patterned BALL under a few cards of tiny separate leaves — a blob with a sprinkle on it. Now:
  - its own leaf texture (`leafTexture.ts createGreatLeafTexture`, made at boot, nothing downloaded): four SPRAYS of
    ~110 pointed leaves lying over one another — the outer ones first and darker, a midrib and a paler tip on each, a
    soft shadow on the leaves under it — solid through the middle, the edge the leaves' own points;
  - a mass is cards of it: 13 SHINGLES over its skin (each tipped its own way; its underside always — that is what
    you look up at) and 7 FINS standing out of it, so its outline from any side is whole sprays; none inside another
    mass's heart or on the side facing into its lobe; ~2 300 cards, drawn the outermost first;
  - what was the ball is a small dark HEART (0.56 of the mass, drawn last) carrying the same sprays in shadow — from
    under the tree the crown's inside is leaves too, never the sky through a mass or a smooth ball;
  - LIT AT THE CORNERS: a spray is lit as one piece anyway, so the light and the haze are worked out per vertex and
    the pixel only reads the leaf texture — that paid for the cards (solid sprays shaded per pixel were +0.14 ms from
    the side).
- **THE GROVE** — the place's own vibe; `?grove=0` none of it (`?grovepools=0` / `?groveflies=0` / `?grovemusic=0`
  each alone):
  - WATER: the tree's seven roots run out as ridges; one of the seven hollows between them held The Root Spring. The
    other SIX each get a spring POOL (`mapPrep.ts grovePools`, `GROVE_POOLS`): a bowl dug at load on the 8 m grid
    (11–15 m, ~1.5 m deep, an uneven shore; `far.bin` as it was), its level just under the lowest ground on its rim,
    100–114 m from the trunk. Outland lakes pushed AFTER the load's placers (`lakeAt`, the wheels, the chart know
    them; one sheet for the six — `Wonders.addLakes`). Past the ground shader's nine lake slots: no bed paint — a
    spring pool in the grass, the blades standing in its shallows.
  - NIGHT (`Grove.ts`, on in the lamps' hours, within the tree's reach — nothing drawn by day or elsewhere):
    FIREFLIES over the glade, thickest over the water, blue-green SPRITES low over each pool, gold MOTES rising round
    the trunk into the crown (one additive draw, moved in the vertex shader: 760 / 480 / 260 by tier); each pool's
    water LIT from within (one draw of flat discs, the paint noise drifting two ways).
  - MUSIC (`GroveScore.ts`, `Audio.ts grove`): within 256 m of the tree the game's music gives way to the place's
    own (gone by 480 m, the game's back as you leave): 16 bars in A♭ at 60 bpm — Fm9 – D♭maj7 – A♭ – E♭sus — a harp, a
    far choir, a flute's line by day; at night the same piece on glass bells, sparser. Web Audio, written in code as
    the film's score: nothing downloaded. Not under a film, in a garage or with the sound off.
- **COST** (`abq.mjs`, ULTRA 1920 × 1080 uncapped, interleaved; the noise ±0.04 ms): 
  - the crown: against the tree before it (`"wtree=old&grove=0|grove=0"`) from the side +0.002 / +0.036 ms (a run
    where its twin differed by 0.056), from the air −0.15 / −0.24 ms (cheaper), by the trunk −0.012 / −0.024 ms;
    LOW from the side −0.011 ms. Level.
  - the grove by day (`"grove=0|"`): +0.032 / +0.014 / +0.030 ms by the trunk, from the side, from the air — inside
    the noise (one more draw: the six pools' sheet; the lights are not drawn);
  - the grove at night (`"grove=0&hour=22|hour=22"`), on the screen under the tree: +0.03–0.06 ms by the trunk,
    +0.025 ms from the air; LOW from the side +0.023 ms. That is what the fireflies and the lit water cost, there
    and then only — the user's call if it must be nothing (fewer lights; one fetch in the pools' light).
- **Checked:** `scripts/harness/grovecheck.mjs` ALL PASS — six pools, each water inside a dry rim, off the roads;
  fireflies at 22:00 and none at noon; the place's music heard and the game's at 0 by the tree; `?grove=0` none of
  it; and NOTHING ELSE MOVED — the ground past 200 m of the tree, all 398 025 trees, the 5 868 rocks and the bushes
  past 200 m identical with and without the pools (by the pools: 13 bushes gone where the water is, 33 on the dug
  banks at their new height). Shots: far, mid, under, the air, noon; the pools by day; the glade, a pool and the
  air at 22:30; dusk. `tsc`, `npm test`, `zfightbuilt.mjs` as before, `sheets.mjs` (it skips foliage cards now — the
  crown's 2 300 were listed as paper; nothing of the tree inside out), `introcheck.mjs` ALL PASS, `vite build`.
- **Left:** the user's eye and ear on it (the music most: it is a first take); the phone; a bed for the pools in the
  ground's paint (needs lake slots the terrain's shader hasn't got — a cost); the tree's shadow on the ground, as
  below.

# The World Tree as a tree, the film's drive slower (2026-12-10, later — NOT committed, branch `outland-handbaked`)

The user, on e5c5430: *"the whole video is okay, but the car driving in the last part is too fast, make it
slow; make the World Tree look more realistic, like the other trees — now it looks bad — like the big tree in Genshin
Impact"*.
- **THE WORLD TREE** (`frontend/src/oth/WorldTree.ts`, built from `Wonders.ts worldTree2`; `?wtree=old` the one before):
  what was wrong — a faceted post with buttresses like leaning boards, straight plank boughs meeting at one point, a
  crown of ~57 separate balls dotted with pale leaves. Now:
  - THE WOOD, one smooth mesh (~14 k triangles, round normals): a fluted TRUNK flaring into seven buttresses that stand
    on the land's seven root ridges (the old trunk's didn't line up with them) and run on as the seven ROOTS; twelve
    LIMBS leaving it at different heights, each curving out then up, gnarled, into the heart of its own lobe; each
    forks into BRANCHES and those into a TWIG for every leaf mass. BARK in the shader: ridges along every limb (the
    paint texture's strokes, laid a tile as long as it is wide at any girth — nothing stretched), dark furrows, a
    relief from them near by, moss on what faces up and on the foot; in the crown's shade when the sun is high.
  - THE CROWN, one draw (~25 k triangles): twelve LOBES (six round the rim, two low and hanging, three upper, one on
    top) — a dome wider than tall with sky between the lobes; 217 leaf masses, each a closed core carrying the leaf
    texture's own clusters (read three ways) and ~1 300 leaf cards over them, each mass lit by its own roundness, its
    lobe's and the crown's: a light top and a shaded underside to each. Gold in slow patches on what faces the sky.
  - Kept as they were: what a car meets (the trunk's post, the roots' boxes), the lamps (now under the new masses),
    the falling leaves, the stone ring and every wonder built after it (the builder's dice thrown as the old tree
    threw them — `WT_OLD_THROWS`).
  - COST (`abq.mjs "wtree=old|" wtree,wtfar,wtair` — ULTRA 1920 × 1080 uncapped, interleaved; `wtfar` / `wtair` new
    views: the whole crown from the side and from the air): by the trunk −0.014 ms, from the air +0.001 ms, from the
    side +0.037 / +0.027 / −0.015 ms over three runs (two identical tabs in one run differed by 0.043 — the noise);
    LOW: +0.044 / +0.002. Level. What cost was the leaf cards: 2 157 of them were +0.10–0.19 ms — the ones facing into
    their own lobe dropped, the rest thinned to ~1 300.
  - NOT done: its shadow on the ground (the forests' shade texture covers the valley's box only — the tree stands in
    the outland; a blob in the terrain's shader would cost every frame: the user's call).
- **THE FILM's DRIVE HOME, SLOWER** (`main.ts filmDrive`): the way in 55–65 m long, not 110–140 m, in the same 11 s —
  63 m at 21 km/h, 25 at most (was 115 m at 38 km/h, 46 at most); a longer way only where no short one is clear.
  `?introfast=1` the long way. `introshots.mjs` now prints the drive's length and pace.
- **The harnesses on the Mac:** `introshots.mjs`, `introcheck.mjs`, `newgame.mjs`, `sheets.mjs` hard-wired Windows'
  Chrome and `d3d11` (they hung here) — by platform now; `shot.mjs` adds `intro=0&tour=0` (a fresh profile is a new
  player: the first shot was the film's black).
- **Checked:** the tree shot from far, mid, under, the air, its roots, noon, dawn, night, LOW; the film's sheet (its
  tree shot and the drive); `introcheck.mjs` ALL PASS; `introshots.mjs PLAY=1` (no frame over 70 ms, the hand-off
  0.000 m); `npm test`; `zfightbuilt.mjs` 0.50 m² as before; `sheets.mjs` — nothing of the tree paper or inside out.
- **Left:** the user's eye on both; the tree on the phone; from before — 1000+ fps (the renderer project, the user's
  go-ahead), the striped road.

# (before it) The film's drive and score, the World Tree, the land from above, the falls, the clouds, the stalls (2026-12-10 — committed e5c5430, pushed, branch `outland-handbaked`)

The user, on the film: *"the video does not include any driving, and the World Tree is just a big blob, not
a tree"*; *"from the top the terrain looks filled with grass and things [in another game's video] — ours a random green
colour"*; *"start the video just after the loading — it showed the car, then 2 s later the video"*; *"make the
waterfall look more good, use any tricks"*; *"the white thick fog on top — less thick"* (a frame from the air); *"see the
terrain texture — in a circle it's good, elsewhere a repeated pattern"* (a frame with lines drawn on it); then *"add
music in the initial video; add a different vibe and lots of rock texture near the World Tree — it feels empty"*; and
*"check and fix any fps drop in any place — we need 1000+ fps in ultra on this laptop"*.
- **THE FILM** (`Intro.ts` — `docs/PLAN_intro.md` «Built», its 2026-12-10 part): 52 s now. Its last 11 s are THE DRIVE
  HOME: your own car (a `RemoteCar` posed by the film, `main.ts filmDrive`) climbing the knoll's slope along a way
  picked from 64 (clear of every trunk and boulder, no water, the gentlest grade and roll), the camera tracking beside
  it and closing in, ending exactly on play's first view (0.000 m) with the real car under it. Its MUSIC
  (`IntroScore.ts`): a score of its own written in code on the film's clock (Web Audio — pads, plucks, bells, a pulse for
  the drive, a swell and a hit on the title; no file, nothing downloaded); the game's music held under it and not even
  fetched till it ends (`Audio.musicHold` / `musicStart`). It STARTS AT PLAY: black from the first frame, held till the
  valley is ready, never the car first.
- **THE WORLD TREE** (`Wonders.ts crown`, `?wtcrown=0` the old): a crown of LEAVES — round leafy cores (closed
  icospheres, smooth) and ~2 700 leaf cards over them (the leaves' texture, swaying), oak green with gold, lit as the
  trees are; one draw, 35 480 triangles. The bark a step darker. Round it: a RING OF STANDING STONES (11, ~175 m out,
  some fallen — `stoneRing`, `?wtstones=0`); ROCK from the hold out to 480 m in patches (`mapPrep.ts wtrees` — the
  outland's rock map, so its outcrops rise and the ground paints it, and nothing grows there), the woods let in to
  ~260 m (`Trees.ts`: 0.82 h, was 1.4 h). Costs 0.12 ms at its own view (`abq.mjs wtree`), nothing elsewhere.
- **THE LAND FROM ABOVE**: the field's tones no longer read the paint's BRUSH STROKES (B: fbm stretched 1 : 6, all one way
  — bands kilometres long, every meadow combed the same way: the user's lines) — the round noise now (`paint.ts
  grassPaint`, the patches); the rock's, scree's and woods' shapes keep theirs (the CPU's copy places by them). And
  CLUMPS past the blades (`Terrain.ts OTH_TUFTS`, `?tufts=0`): three sizes (0.5 m tufts, 1.5 m clumps, 4 m tussock
  patches), each shown while bigger than a pixel, dark at the foot, light at the rim, its shadow away from the sun;
  seed heads and yellow flowers — from the paint texture's own cell channel (the terrain's shader holds the 16 textures
  WebGPU allows a stage: a 17th broke it). Cost: none measurable (`abq.mjs` spawn, hill, air150, omeadow).
- **THE FALLS** (`Falls.ts`, `?whitewater=0`, `?fallfoot=0`): WHITE WATER racing down the sheet (more of it the
  further it has fallen, its torn edges white, a bright roll over the lip), lit as cloud; the foot's foam, rings and
  spray mist on (they were off), rising and drifting. Cost +0.008 ms.
- **THE CLOUDS AND THE MIST, LESS THICK**: the deck thinner (`Cloud.ts` DENSITY 0.035 → 0.011, `DECK_COVER` 0.93, the
  cover capped 0.6, thinner with distance — no white wall on the far land, no ruled line at its top), formed only
  when you're well up over the ground under you too (60–120 m — a camera on a high ridge flew in a white-out), a
  puff's white-out 0.8 → 0.45; the dawn GROUND MIST thinner seen from high over it and its depth capped (`Atmosphere.ts`
  — from a tower the whole valley floor went under). `docs/CLOUD.md`.
- **THE STALLS FOUND AND FIXED** (a Chrome trace of the film; `scripts/harness/introshots.mjs PLAY=1`):
  - `MapData.dropRaw` — the box's heights read whole (9 M cells) a few seconds into EVERY game: 39 ms → a slice a frame
    (`dropRawStep`);
  - the map chart put on its canvas whole at the end of its paint (`putImageData` of 1536²): ~40 ms → a band of 32 rows
    at a time (`Chart.ts`);
  - the film's cards: Chrome's compositor compiling its shaders the first time a card showed and again when it reached
    full opacity (`FinishPaintRenderPass`, 38–50 ms) → kept within 0.002 … 0.996 (`Intro.showCards`).
  The film now: every shot p99 ≤ 8.6 ms but the dawn's first second (under the black); its worst frames are the cuts
  (21–31 ms, the ground cache rebaked — under the black dip).
- **THE LOAD**: 22.18 MB to PLAY (was 24.15 before the music's deferral) — `download.mjs` on the production build.
- **THE FRAME RATE — honestly**: at ULTRA, 1920 × 1080, uncapped, this laptop measures 280–500 fps (spawn driving 292,
  a hill 398, a meadow 498; `abq.mjs`). Nothing added today costs a measurable frame. The frame is the CPU's: the GPU's
  whole frame is 1.2–1.3 ms, the JS 1–2 ms (`scripts/harness` profiles: PlayCanvas's per-draw setup ~1.4 ms for 226
  draws, our scene sync ~1.1 ms over 873 nodes). 1000+ needs both halves under 1 ms: fewer draws (merging the static
  kit), WebGPU render bundles for the static draws, the sync skipping what didn't change — a renderer project of its
  own, NOT DONE: the user's go-ahead first (it touches `src/oth/gfx` throughout).
- **Checked:** `introcheck.mjs` ALL PASS; `newgame.mjs` ALL PASS; `introshots.mjs` (the sheet and PLAY=1, hand-off
  0.000 m); the music measured at the speakers' side (−33 dB at dawn, −20 dB at the title, −27 dB in the drive; the
  game's music in after); `npm test`; `events.mjs --check` up to date; `cargo test` (67 passed); `zfightbuilt.mjs`
  (0.50 m², as before); `sheets.mjs` (the crown's cores closed); the production build.
- **Left, in order:**
  1. **1000+ fps at ULTRA on this laptop — the user's target, NOT met (280–500).** The renderer project in
     `docs/PERF.md` (2026-12-10): the static kit merged into fewer draws, WebGPU render bundles for what doesn't
     change, `Scene.sync` skipping hidden subtrees, then the GPU's 1.2 ms. Waiting on the user's go-ahead — it
     touches `src/oth/gfx` throughout. Measure with `abq.mjs` (ULTRA, 1920 × 1080, uncapped, interleaved).
  2. The user's eye on the film (its drive, its score) and the World Tree, the land from above, the falls and the
     clouds in their own Chrome (`?save=0`).
  3. The film and the new clumps on a phone (60 fps there): `introshots.mjs PLAY=1` on the phone profile, then the
     real one (`docs/PLAN_phone_test.md`).
  4. From before: the striped road (waiting on the user's spot); the hero flock from Blender if the code's geese
     aren't enough.
- **A/B switches** (each the old way): `?introdrive=0` the film's glide, `?wtcrown=0`, `?wtstones=0`, `?tufts=0`,
  `?whitewater=0`, `?fallfoot=0`, `?intro=1` the film every time, `?intro=0` never.

# (before it) The opening film and Hank's helper (2026-12-09, late)

START HERE. The user: *"build the intro film, ending at the zoomed-out place we have for the start"*; then, with a
screen capture of another off-road game's opening: *"make the helper like that, and the quest like that, and the video
— simple and elegant; we are complicating everything"*; *"don't make mistakes, don't stop until all is done"*.
- **THE FILM** (`Intro.ts`, `IntroFlock.ts` — all in `docs/PLAN_intro.md` «Built»): ~46 s, six slow shots — dawn
  on the ridge with geese over, Lookout Peak out of white, its tower, Hidden Falls under the title, the World Tree,
  home to the knoll — ending exactly on play's first view (0.000 m). A new solo game's, once (`oth.intro`, erased by
  NEW GAME); HOLD Space / a finger to skip; the pause menu stops it. The geese 39 triangles each, no face over another
  (the ring and the wing's hand ear-clipped). Every card high on the screen (a low one stalled the GPU 45–120 ms).
- **THE HELPER** (`Tour.ts` rewritten): Hank on the radio — a small card under the compass, his line typed — and a
  checklist ticked as it's done (look, zoom, drive, steer, brake, the map); nothing held back; the quest in his words,
  and his lines as the first tips move on (`Objectives.tip`). The pause menu: TUTORIAL / SKIP TUTORIAL.
- **Checked:** `introcheck.mjs` ALL PASS; `newgame.mjs` ALL PASS; `hudshots.mjs SOLO=1` desk and phone (every list
  done, 0 page errors); `introshots.mjs PLAY=1` (no frame over 70 ms but the first, under the black); `npm test`, the
  production build.
- **Left:** the film on a real phone; the hero flock from Blender (the plan's §4) if the code's geese aren't enough;
  the striped road (still not found — waiting on the user's spot).

# (before it) A new game on the ridge's knoll, a new player's; co-op by the host; the striped road (2026-12-09, night)

START HERE. The user's screenshots: "when the player starts a new game I want him to be here in the image — the exact
view, the sunlight and all. In multiplayer he will spawn near the host in public or in private. Then fix the road issue
and fps drop [a second screenshot]"; and "when I start a new game make sure all money, bought cars and all will be
gone — like a new player starts a game".
- **THE START** (`start.ts spawn`, `Vehicle.startOf`, `main.ts`, `ChaseCam.hold`): the knoll on the ridge west of the
  lake, rock, ~170 m up, (−1084, −1476). Found from the screenshot: the compass put the Lakeside Shack at a bearing of
  ~107°, 790 m off, and the view at ~141°. The search climbed every knoll on that arc and shot each at 06:33; the one
  on the estimate matched (the far peaks, the ridge on the right, the trees on the left).
  - The car broadside, facing WSW (heading 2.09).
  - THE HOUR 06:33 (`spawn.hour` 6.55 — the clock ran under the title, so it is put back at play), clear (a new
    game's first spell).
  - The camera off the car's side looking SE (orbit 1.73, pitch 0.2), HELD there: not eased back behind the car till
    it drives off (> 1.5 m/s) or the mouse / a finger turns it.
  - The server's new room starts at 06:33 too (`sky.rs Sky::new`).
  - The lake's outpost, its road and its bays stay in the world as they were.
- **THE FIRST VIEW AGAIN** (that night — the user's second picture: "zoom out a bit more, show like this"): 26 m off, a
  little higher (pitch 0.18), the view ~15° further east, the car turned to match (heading 2.23, orbit 1.85), at 06:57
  — the sun up to its left, the lake past the knoll's left shoulder (sky.rs too). `spawn.dist` → `ChaseCam.hold(…,
  dist)`: set at once, back to the distance it had (9 m) when the car drives off — unless zoomed by hand meanwhile.
  Matched against the picture by its compass, the car's size and place; a real new game shot, then driven off: 26 m
  held, then 9 m behind the car.
- **A NEW GAME IS A NEW PLAYER'S** (`save.ts eraseProgress`; the user, later: "when I start a new game it's not showing
  the helpers — make sure all data of the user gets deleted"): every key the game keeps (`overhill.*`, `oth.*`) is
  erased now, but the co-op account (name, id), the device's own facts (a shader fallback, the tab slots), the perf
  marks and the chat's mutes. THE HELPERS SHOW AGAIN (the tour's, the tips' and How to play's marks erased — "once a
  player" since noon held only till a new game). The settings: the game's back to the defaults (the car picked and its
  paints — a new game started in the last bought car and the start gave it free —, the gearbox, aids, companion…), the
  screen's and sound's kept. The erase lists the keys first, then removes them: walking `localStorage.key(i)` while
  removing skipped some (the regions and survey came through). `scripts/harness/newgame.mjs`: a player with 5 400 ◆,
  two cars bought, the Lynx picked in blue, upgrades, kits, three regions, the crate taken, every helper seen — NEW GAME:
  the Offroader in its own colour, 0 ◆, nothing bought or unlocked, the TOUR on the screen, the account kept, the knoll
  at 06:33 — all pass.
  - (Not touched: what co-op's events have earned an account — titles, paints, the roof rack, the light bar — kept by
    the server per player, not in the browser: a new game doesn't reach it. The user's call.)
- **CO-OP: BY THE HOST** (`main.ts byHost`, `Remotes.whereIs` — docs/MULTIPLAYER.md §16's last point): a newcomer's
  car is set down beside the room's host, facing their way, on clear, dry ground under 22°. Each newcomer tries the
  places from its own slot (the server's `bay`), so four at once never pick one. The bays' moves and the old spread
  along the first track are gone. `scripts/harness/coophost.mjs` (replaces `coopbays.mjs`):
  - private, the host driven off to the shack, three joining at once: 7–12 m from the host, ≤ 2° off its heading,
    ≥ 4.6 m apart box to box, on the ground;
  - public: the newcomer 7 m from the room's host;
  - solo: the knoll at 06:33. All pass.
- Checked: tsc, `npm test`, `cargo test`; the start shot against the screenshot.

## OPEN — the striped road and its fps drop (the user's second screenshot: NOT REPRODUCED)
Dark bands across a dirt road, ~7–8 m apart, the road's edge stepping at each; near Granite Watch (3.9 km), on the
autopilot with the companion, the camera high; ~17:15 by the save's clock (a game hour is a real minute). Tried, all
at ULTRA (the user's quality), no stripes:
- 10 outland roads from a 24 m camera at 09:00 and at 17:15, the clock stopped;
- the autopilot at 45 km/h toward Granite Watch from 4 km out, the camera high (the ground cache's strips are baked
  every frame — no budget — so no stale strips), at 10:00, then at 17:00 with the clock running: 20 frames along it.

The land's shadow re-bakes every ~8 s while the clock runs (the sun moves 1.5° — ~3.2 s of a worker's CPU each); here
no hitch from it (p99 9.4 ms, one 54 ms frame in a minute) — on a weaker machine it may be the drop. The user's perf
marks were off (nothing logged). NEXT: the spot from the user — drive there, stop, the autosave holds it (read from
their Chrome: `overhill.progress.v1`, a page on the game's origin that isn't the game).
- Later (the user: "it's in the outland — the last 2 days' commits made it"): the user's frame zoomed — soft GREEN
  smears ~2 m wide across the road every ~8 m (the grass's field / cotton strips are 2 m: 16 texels of 12.5 cm), the
  earth between them shaded in a sawtooth. Ruled out: the dirt relief (`?dirt=0`), the outcrops (`?ocrop=0`), the
  ground's height steps (the old build ff1e910 has MORE), the road field (exact on the CPU along every road), the grass
  and field shaders (unchanged since ff1e910). The dark mud blotches on outland roads are the same at every commit since
  ff1e910 (not this). Not reproduced in headless Chrome (36 shots on the autopilot, a 14 m camera) nor in the user's
  own Chrome (the autopilot to Granite Watch): the spot and its conditions are needed.

# The landing's bounce; an event's card on a phone held sideways (2026-12-09, evening — committed bbd51bb)

START HERE. The afternoon's two OPEN items, done (below: the afternoon's section, the landing's bounce as it was found).
- **THE LANDING'S BOUNCE** (`VehicleSim.afterReal`): a car dropped level came back up at 0.57 of its landing speed
  from 1 m, 0.53 from 4 m (the Sierra 0.70 — every car the same within 0.03: the rates scale with the mass). A trace
  of one wheel showed it: the bump stops (the progressive rubber and the hard stop) were pure springs and handed the
  landing back whole. Now:
  - the stops push with only a share of their force while the shaft opens: the rubber 60 % (`STOP_RET_PROG`), the
    hard stop 15 % (`STOP_RET_HARD`), eased in over the first 0.3 m/s of shaft speed, so a car resting on them feels
    no step;
  - at Rapier's own travel clamp the shaft reads still while the body is already rising off the stops (the Sierra
    from 4 m): there the body's speed at that corner says whether they open (`clampW`);
  - the rebound side less digressive than the bump side (`DAMP_HIGH_R` 0.7 past the knee, bump's 0.5 kept: no hit
    grows harsher).

  Now: 0.44 from 1 m, 0.36 from 4 m (no car over 0.49 / 0.41). The numbers were picked on a grid in Node (real
  Rapier, one bundle a setting, nothing shared between runs — the afternoon's runs had swapped the src under each
  other): 0.9 rebound / 0.4 rubber bounced least (0.40 / 0.33) but rode worse on rough ground (upfeel's rough: the
  stock Sierra 0.88 → 1.02) and broke the Lynx's suspension ladder; 0.7 / 0.6 / 0.15 passes every ladder of all 21
  cars and leaves the stock cars' rough ride where it was (−0.011 on average, each within the metric's ±0.05 noise).
  - `tests/drivetrain.test.ts`: every car dropped 1 m and 4 m, up ≤ 0.52 × the landing speed (`npm test` — 832
    passes; it would fail at the old 0.57). `npm run test:upfeel`: every level felt (21 cars).
  - In the game (`carissues.mjs` TESTS=drop,reset,bump,roll, `Q=damage=0`; the Sierra, Offroader, Lynx, Wayfarer,
    Bronc): a drop settles in 1 bounce (1.2–1.4 s), R stood 12 of 12 with no bounce, full lock at 40 / 60 / 80 km/h
    never rolls (lean ≤ 6°), a bump still in ~4 s — as before.
- **AN EVENT'S CARD ON A PHONE HELD SIDEWAYS** (`index.html`, `markClear.ts`):
  - On a short landscape screen (≤ 380 px — a phone with Chrome's bars is ~340) the door (GET OUT) sits at 92–138 px
    on the right and the pads take the bottom 108: the card went under the door, and an offer's card (106 px with
    Accept / Decline) didn't fit between them at all. Now the card sits BESIDE the door, its top level with the
    door's, the standings under it. While a card is up, the door's word goes under the door, not to its left under
    the card.
  - The event's distance mark, pushed to the screen's right edge, sat on the card's see-through Decline. Now it goes
    just below the card whenever it would fall inside it, for the co-op events and the solo race alike
    (`markClearOfCard`).
  - `scripts/harness/cardclear.mjs` (an emulated phone, `W` × `H`, 780 × 360 by default): the solo race's offer and
    the door up; the card clear of the door, its word and the pads; Accept / Decline 112 × 44; the race's place
    carried round the car so the mark sweeps every edge (48 frames): never in the card. Passes at 360 and 337 tall.

## OPEN
- The landing still comes back at ~0.4: what's left is the main spring's own return through ζ 0.3 / 0.5 (the dampers'
  strength left as the spec sheets give it). A real truck is lower still; a firmer rebound rode worse on rough ground
  (above).
- The road kinks that throw a car on the outland's roads (the afternoon's "Played") are the hand-baked ground's: not
  touched.
- From the phone: the drop out of the room ~8 s after joining (likely Chrome freezing a tab sent to the back); the
  drop race's red title at a real race's end; the dirt's cost (the user's call). All as below.

# The cars: stuck on a slope, the spring, R, the spawn on a hill; each car its own engine; the clear-out (2026-12-09, afternoon — committed fd017b9)

START HERE. The user: "when I stop on a slope and try to drive again it sticks — I have to back up then go forward … is the
gear still not in first? check the manual gear shift … bouncing like a spring, easily rotates and falls, no car does that
… R on a fallen car: it comes back straight but bounces like a spring and 40 % of the time falls again … fix these in all
cars, co-op, solo, all"; then "any bug you find — like the spawn bug on the hillside — fix it"; then "all cars have almost
the same sound … download free sounds which suit the cars, by name, model and year"; then "delete everything unwanted …
then play the game for any issue"; then "make a rest.md and commit and push all".
- **Stuck on a slope** (`Drivetrain.shiftLogic`): the MANUAL box (and an automatic held in a high gear) kept its gear at
  a standstill — stopped on a hill in 3rd it couldn't pull away; backing up worked because R→D at a stop sets 1st. Now
  stopped (< 0.8 m/s, a wheel down) in D in a gear above 1st it drops to 1st, manual or not. `carissues.mjs` HILL: every
  car from a stop on 9°, 15°, 22°, auto and manual, climbs (the 15° line's stall at ~20 m is a TREE on its line — the
  car pushing a trunk, found by the contact pairs; not the car).
- **Rolling over on a bump** (`VehicleSim.tyreEnvelope`): the tyre's envelope rays are cast along the body's down —
  rolled, they slanted into a ruin wall's FACE beside the wheel and read it as ground under the tyre: the wheel lifted,
  the car rolled more, the rays slanted more — a car tipped over against walls (off-road line 4095,5330). A hit counts
  as ground now only if it can be stood on (its normal within 60° of the body's up — `standable`); the reference ray
  under the hub as Rapier's own. Six off-road lines × 19 cars: rolled 0.
- **R (the reset)** (`Vehicle.reset → setDown`, `VehicleBase.placeOn`): it dropped the car LEVEL from 0.6 m — on a side
  slope it met the ground on its uphill wheels first and was levered over (6 of 12 resets on 20–28° fell again), and the
  drop bounced. Now: set down tilted to the ground's normal, on its wheels (its stand height + 5 cm), still; on ground
  over 30° the nearest ≤ 25° spot within 15 m (not water); a side lean over 14° turned to face up or down the slope;
  1.2 s settling (the spin and the vertical speed damped — the yaw kept); the shocks' memory and the drivetrain reset.
  `carissues.mjs` RESET: 12 positions (roof / left / right side on 0–28°) × 19 cars: stood 12 of 12, 0 bounces.
- **THE SPAWN BUG ON A HILLSIDE** (`VehicleBase.massNow`): a NEW body has no mass until Rapier's next step, but the wheel
  controller runs before it — on a slope a wheel touched in the car's first step, its impulse divided by a mass of 0,
  the velocity went NaN and Rapier switched the body off for good: the car hung FROZEN 0.65 m over the hill (every
  car changed to, spawned or called onto ground where a wheel met it at once; 4 of 6 hillside spots). Now the mass is
  computed at every placement; and whatever makes a NaN, the car is never frozen by it again (`unNaN` before and after
  the wheels: the body back on, its motion zeroed where it stands, the drivetrain's state cleared — `Drivetrain.reset`
  clears a NaN rack too). It broke every test after the first car in the earlier runs.
- **The spring**: a drop settles in 1 bounce (1.3–1.5 s) on every car; the reset's bounce and the walls' lift were most
  of it. The dampers' strength (class zeta [0.3, 0.5]) left as it was. BUT see "Played" below: a hard LANDING still
  comes back up at half its speed — the next step.
- **Each car its own ENGINE — RECORDINGS** (`scripts/oth/engines.mjs` → `public/oth/audio/engine/<car>.mp3 + .json`;
  `engineSynth.ts` RECORDING mode; `Audio.loadRec`): the synth had four kit voices for 18 cars (and the Wayfarer's V6
  on the V8's). Now each car plays a real recording of its kind of engine from freesound.org — CC0 where one fits, four
  CC-BY-4.0 (the Offroader, Bronc, Boar, Lynx: their credit must be shown to players — there's no credits screen yet,
  `docs/ASSETS.md` lists all 18 and the shifts): GM V8s (Caprice, Cadillac, F-350) for the Sierra / Grand Wagon /
  Squarebody, an old Ford V8 for the Bronc, a Dakota for the Wayfarer, old trucks and 50s sixes for the Powerline /
  Woodbox / Boar / Wagon 63, a vintage six for the Forty and Forty-Five (one file: the same 2F), a Jeep CJ5 four for the
  Scoutling, a NIVA for the Steppe, a LAND ROVER for the Eighty-Eight, a VW TDI for the Guardian, a Toyota Hilux diesel
  for the Seventy, a VW Golf for the Lynx. The script tracks each recording's pitch (a subharmonic sum, dynamic
  programming: no octave jumps) into a table — its revs relative to its idle, usable or not, rising / falling, its level;
  the game plays GRAINS (110–160 ms, crossfaded) from the frame whose revs are the sim's (rising with the throttle open,
  falling with it shut), carried on from where the last ended while it fits, at the rate that puts its pitch exactly on
  the rpm, at the sim's loudness. The synth still cranks the starter, and comes in under a recording above its highest
  revs (pitched ×1.3 first; never more than half). `?engrec=0` the synth alone. Only the car driven is downloaded
  (≈ 420 KB; 7.4 MB for all). `engcheck.mjs` renders each car's drive off-line (WAVs, spectrograms, loudness against the
  synth); in the game each car's recording loads and plays, no errors.
- **THE GEAR LEVER** (`Audio.clunk`): a manual box's every change a clunk of its stick — a long-throw truck stick's
  before 1980, a short modern box's after (six takes each, CC0, `engines.mjs SHIFTS`); any lever moved at a stop (P / R /
  N / D) a softer one; an automatic's own changes heard as the revs' drop only.
- **The clear-out** (the user: "delete everything we don't use"): the PlayCanvas spike pages (`frontend/spike/`) and
  their harnesses, six one-off harnesses nothing referenced (`buildprof`, `cliffshot`, `crawltest`, `glcount`,
  `navphone`, `zfightplane`), the root's empty `package-lock.json`, `docs/IDEA_expedition.md` (an unbuilt idea) — all in
  git history; 443 MB of old harness screenshots (`frontend/screenshots/`, git-ignored). Kept: every doc `CLAUDE.md` or
  another doc points to, the specs that make the game's numbers, every asset the game loads (by name, pattern or glob),
  the source meshes `rider.py` reads.
- **Played** (after the clear-out; the production build, `drivetour.mjs SHARD=0/8 PLAIN=1` — 19 ways, 9 valley tracks
  and 10 outland roads, 30 min at 22 m/s): no page errors, every way driven to its end; frames p50 1.5–2.4 ms, p99 8–20
  (one track 54); the long frames (70–230 ms) all in WebGPU's own `mapAsync` / `createView` / `submit` — the machine's
  stalls (PERF.md, 12-07), not the game's. The recorded engines load and play for each car (no errors). The tour's
  driver rolled the car 11 times; replayed one by one: 2 were the driver (full lock sawn at 50 km/h on two wheels; off
  the track across a 35° side slope — a real SUV tips there too), the rest LANDINGS — the outland's roads have kinks
  (the grade turning 15–20 % within 3 m, 2.5 a km — the 8 m grid; valley tracks 3.3 a km) that throw a car at 60–75
  km/h for up to a second, and it lands hard and comes back up.
- **OPEN — the landing's bounce** (DONE that evening — the section above; as it was found then): a car dropped level comes back up at e = 0.55 of its
  landing speed from 1 m, 0.65 from 4 m (`dropped onto flat ground, max vy after / vy before`) — a real truck far less.
  Two causes found in `VehicleSim.afterReal`: (1) the bump stops are pure springs — the hard stop (`kHard`, 12 × the
  corner's weight per travel) gives back all it stored; (2) the damper is digressive both ways (`DAMP_HIGH` 0.5 past
  0.5 m/s), so at a landing's 2–4 m/s of rebound its ζ falls to ~0.15. Tried: the stops giving back 15 % (hard) / 40 %
  (progressive) while opening (eased in over the first 0.3 m/s of shaft speed — no step for a car resting on them) and
  the rebound side nearly linear (`DAMP_HIGH_R` 0.9; rebound only slows the body rising — no hit grows harsher):
  e 0.55 → 0.37 (1 m), 0.65 → 0.35 (4 m); the burnout tests pass; `test:upfeel` then failed one ladder (the Offroader's
  suspension level 2 vs 1: 0.56 → 0.55, the test wants ≥ 0.01) — and later runs of the variants contradicted each other
  (the src swapped by overlapping runs), so it was left out until it's measured again cleanly, one build at a time.
  Also tried and DROPPED: inertia × 1.25 (made the bounce worse and stopped two burnouts catching fire); measuring the
  shaft at Rapier's travel clamp by the body's corner and the hard stop by the closing speed the corner still has (no
  change to the bounce; broke 9 of the upgrade ladders); pitch / roll damped in the air under aids Full (no measurable
  effect on the rolls). The road kinks themselves (an outland bake change) not touched — the user's hand-baked ground.
- The harnesses: `carissues.mjs` (HILL, DROP, BUMP, SPEEDBUMP, OFFROAD, RESET, ROLL — `Q=damage=0`: a car wrecked by a
  roll broke every later car's test), `carfeel.mjs` (each car driven by keys: park, accelerate, brake, swerve, rough,
  the screen), `engcheck.mjs`.

# Round 2 on the phone: every event's end, clocks to the distance, the helper once (2026-12-09, noon — not committed)

START HERE. After the user's second look ("the message I asked was: when you fail a race, give a message … randomly
25 s, 50 s, 3 min or 5 min, not a fixed one … if it's 5 min make sure the distance is that long … the other events by
their countdown … check the other events too … the initial helper only once a player, solo or co-op"):
- **Every event ends GTA's way** (`Events.ts finale`), big in the middle 3.2 s before the standings card, red when
  failed: RACE WON! / 2nd place / RACE FAILED! "3 of 6 checkpoints — not up the tower in time"; the drop race's;
  CONVOY DONE! / CONVOY FAILED! "didn't arrive in time"; CLIMB WON! / CLIMB FAILED! "never left the start"; KING OF THE
  HILL! / HILL LOST!; hide & seek — NEVER FOUND! / FOUND! (the hider), FOUND THEM! / SEEK FAILED! (the seeker). The
  announcer's "time over" on a fail.
- **The solo race's COUNTDOWN rolled first** (`SoloRace.ts`, `docs/SOLO_RACE.md`): 25 s, 50 s, 1:30, 3:00 or 5:00 at
  random, then a finish whose road time fits it within ±20 % (the road graph searched once from you — `Nav.ts
  RoadGraph.reach`), SPRINT / TIME RACE / LONG RACE on its card; time allowed = the GPS's estimate × 1.15 + 10 s.
  `solorace.mjs` 22/22.
- **Co-op clocks by each course's length** (`docs/events/RACE.md`, `CLIMB.md` → `events.mjs` → `limitTicks` on each
  course, the server's `events.rs`): a race was 4 min whatever its road — now its road at 9 m/s + 90 s (2:49 – 3:21);
  a climb 2 min — now its slope at 4 m/s + 30 s, 2 – 5 min (2:01 – 4:55), shown on its rules card. The drop race
  (road / 9 m/s + 60 s) and the convoy (road / 7 m/s + 60 s) were already by length; KING (3 min) and HIDE (3 min
  after a 45 s head start) are held for a time — their clock is the game. `cargo test` passes.
- **The first-game helper ONCE A PLAYER** (`Tour.ts start`, `Objectives.ts update`): its mark kept the moment it shows
  (not only played through or skipped), solo or co-op; NEW GAME no longer erases it (`save.ts`). The pause menu's
  TUTORIAL plays it any time. Checked: a second game shows neither the tour nor the tips.
- The solo race's card, mark and title carry `oth-solo`; the co-op harnesses read only the co-op card
  (`.oth-event:not(.oth-solo)`) — they read the solo card when both were up.
- `coopevent.mjs` (`SPORT` — a second server port): the race's end on three screens (won / 2nd / failed in red) and
  hide & seek's pass. FAILING, not from this round: section 4's pause menu › GARAGE › RANGER (the garage screen since
  12-04 — the harness from 12-03); the convoy's end too in runs alongside builds — on a quiet machine it passes.

# Played on the phone over the Wi-Fi (2026-12-09, late morning — branch `outland-handbaked`)

START HERE. The user played co-op on their phone (`npm run preview:lan`, https://<the Mac's Wi-Fi IP>:5300, the
server with `OVERHILL_UDP=0.0.0.0:5290 OVERHILL_UDP_PUBLIC=<that IP>:5290`) with a headless follower in the same
public room, and asked for these:
- **The map closes on a phone**: a ✕ in its top bar (`MapView.ts`, `.oth-map-close`): a touch screen had no way out —
  the minimap button that opens it lies under it.
- **Every co-op event is an OFFER** (`Events.ts`): Accept / Decline on the card for a race, climb, king, hide & seek
  and convoy too, not only the drop race. Accept: the GPS to the start ring (in by driving into it — the server's rule
  as ever); Decline: the card, ring and mark gone for that event. Checked in a private room, a phone's viewport.
- **RACE FAILED!** in red (San Andreas' MISSION FAILED!) when a time race runs out (`SoloRace.ts`, "Out of time · 2.8
  km short of …") or a drop race ends without us at the finish (`Events.ts`).
- **The card's distance** is the GPS's road still to drive (it was the crow's line — short of the road the clock was
  reckoned on, and jumpy).
- **LONG RACES** at random — one solo offer in three: 2 – 3.4 km of road, 3 – 5 min (`docs/SOLO_RACE.md`).
- `scripts/harness/coopfollow.mjs`: a headless player who joins the public session and follows you (the autopilot on
  the GPS to you; out and walking when you are). `solorace.mjs` passes; `npm test`, tsc.

## OPEN
- On a landscape phone the GET OUT button sits over the event card's top, and the event's distance mark over its
  Decline (as before this; seen in the shots).
- The phone dropped out of the room ~8 s after joining, twice — most likely Chrome freezing the tab when the user
  switched apps; it came back by itself once. Not reproduced here.
- The drop race's red title not seen at a real race's end (only built; the solo one is checked).
- Before it, still open: the dirt's cost (the user's call) — below.

# The rest of the work (2026-12-09, morning — branch `outland-handbaked`; the night's below)

START HERE. Since the push at 2715b06 (the Wardens' country kept, every check run), the user's next ask: **"make the
dirt place have a dirt shader / texture like we have the rock … also the rain water on the ground — now dirt and rain
on the ground are like a plane sheet."** Done and committed; the account is in `docs/LOOK.md` § The dirt as dirt, the
rain not a sheet.

## What's in it
- **The soil's relief** (`dirtRelief.ts`) on the tracks, roads and the Wardens' worn yards: packed earth's swells,
  pale stones bedded in it, the dry's hairline cracks. It replaces the rock's creases the tracks borrowed.
- **The rain on it**:
  - the puddles fill the hollows, with ragged edges, shallow rims and a damp ring;
  - rain rings on the water;
  - the wet earth glossier in its hollows.
- `?dirt=0`: the A/B. `dirtshots.mjs`: the shots.
- **Checked**: by eye, near and mid-distance, dry and rain, ULTRA and LOW, and the mire's mud pools the same in the dry
  (shots). `npm test` and tsc pass.

## OPEN
- **The cost** (`gpuab2.mjs` against `?dirt=0`, an A/A at +0.000):
  - dry at ULTRA: +0.001 to +0.022 ms;
  - in rain: +0.020 to +0.069 ms, the most with a screen full of near puddles (the rings);
  - the phone profile: +0.008 on its steady views.

  Cut from +0.036 / +0.079 on the way; what's left is the relief on ground that had none (the yards). The user's
  call whether that's within "no fps drop"; `?dirt=0` is the switch if not. (No cut left to try in the rain: the rings
  taken out whole saved nothing — `docs/LOOK.md`; the rain's cost is the puddles' edges.)
- **The user's eye**: the stones' size and number, the cracks (faint now, read once a pixel), the rings' brightness
  (`ringLit * 0.55`).
- Not yet seen on a phone (the rings and the puddle edges run there; the relief doesn't).

# The night before (2026-12-09, small hours — committed and pushed, 2715b06)

START HERE. On top of 8ccd533 (the outland hand-baked), committed and pushed at the user's word: the Wardens' country kept as it was, the
outcrops' normal cheaper, and everything else checked on the new ground. The user, last: **"make sure our map unlock
and ladder climb, garage, all the other things still work properly — we only change terrain."**

## What's in it
- **The Wardens' country kept** — the user chose to keep the old sites. The new ground had moved them: 507 sites, not
  542, and 402 ids gone, which the saves point at. Now the plan is recorded and loaded as it was, and the ground under
  it is held. The whole account is in `docs/HANDBAKE.md` § The Wardens' country kept.
  - `public/oth/valley/wardens.pk` (+1.81 MB in the download), `wardenRec.ts`, `wardensrec.mjs`.
  - `handbake.mjs` holds the ground and pins what the load finds there: the vales, the knolls, the old secret
    passage, and no new passage through the Wardens' country.
  - Re-baked and packed.
  - What the roads' grading still moves, the pieces move with.
  - The roads graded to 17 % (19 % before). The old knolls a road climbs over are made gentle where that lets a town
    down whole: 154 made gentle, 308 left out, 1 252 kept (`KNOLL_TOL` 4 m, `KNOLL_DIFF` 10 cm across 2 m).
    Road over 22 %: 2.1 km → 32 m.
  - `wardenground.mjs`: 542 of 542 sites the same, no piece floating or buried; 93 touching pairs over 25 cm apart
    (ruined walls on graded verges).
- **The outcrops' normal cheaper** (`ocrop.ts ocropH3`, `Terrain.ts farNormal`). The three heights share their noise's
  cell corners: about −0.05 ms on a screen of rock, the same picture (`pixdiff.mjs` at its floor). `?ocn3=0`: the
  three as before.
- **Tools**:
  - `gpuab2.mjs`: an A/B on the GPU's own clock (WebGPU timestamps), steady while the machine is busy; `RAND=` random
    outland spots.
  - `wardenground.mjs`; `pixdiff.mjs`: views as `x:z:up:yaw:pitch`, a side's own switches.
  - `stripflat.mjs` runs on Windows; `mapfog.mjs` counts the garages (shown from the start since 12-03).

## Checked on the new ground (:5210; ff1e910 on :5211 where a comparison was needed)
| what | harness | result |
|---|---|---|
| the outland's ten towers: walk, climb, deck, unlock, pay | `climbout.mjs` | all pass (the last run: Granite Watch, the first, failed while the machine was busy, then passed alone. Earlier: Lonesome and Three Valleys failed once in the long run, then passed alone. The survey note opening late eats the walk's keys. Three Valleys fails the same way on ff1e910) |
| the valley's first tower, the map under fog, a garage repair, the tow, buying a car | `explore.mjs` | all pass |
| the garage: repair, Stage 3, armour, paint, the room, out again | `garagetest.mjs` | all pass ("9 s: 130 → 2 km/h": the tuned car leaves the strip and rolls, the same on ff1e910) |
| the map's fog over fifteen regions, the minimap | `mapfog.mjs` | all pass (the check now counts the 4 garages) |
| the vaults, writings, beacons | (in the page) | 10, 501 and 58, the same; every vault opens and its door falls |
| the airstrips | `stripflat.mjs` | all four flat to 2 cm |
| the roads' ends | `roadcheck.mjs` | dead ends 28 (33 on ff1e910), 8 joined; the narrow ways 114 (118) |
| every outland road driven both ways | `trackdrive.mjs SET=outland` | 166 of 166 to their ends, no errors; 19 notes (the commit's 16): the lookouts' decks and props at road ends, the wall on 44/56 — and the bot stalling, then going on, on roads 35 and 61's 19–21 % climbs over the towns' old knolls (32–36 % on ff1e910) |
| the bare ways, the outcrops by the ground | `waybare.mjs`, `outcropground.mjs` | all pass |
| the water | `watercheck.mjs` | 9 stream ends, the valley's own |
| the mires | `mirecheck.mjs` | all pass |
| the island: the bridge, the crate, the hill, its roads | `isletest.mjs` | all pass (the worst frame 35 ms) |
| the plane's landings, every way into the four strips | `planeland.mjs` | all pass, **after a fix**: the hand-bake had steepened Blackwater's way in 6.7° → 8.2°, and the guide's path flew into the trees. The bake now holds the strips' ways in as they were; every glide slope matches ff1e910's. (Skyfall Rim − failed once in three runs.) |
| calling the car (open ground, by the plane, a ruin) | `callcar.mjs` | all pass (`PORT` now read) |
| the weapons' pick-ups | `pickups.mjs` | not run: weapons are off (`features.ts`), `__oth.pickups` is null — the harness predates it |
| the unit tests, the server | `npm test`, `cargo test` | pass; `events.mjs --check` up to date |

## OPEN
- **Roads 35 and 61**: the bot stalls for a moment on a 19–21 % climb by a town, then goes on. The knolls under
  those climbs carry the towns: lowering them would pull the towns' walls apart. A player with some speed takes them.
- **The frame cost — level or cheaper now** (`gpuab2.mjs`, the GPU's own clock, phone profile `mobile=1`, 5 rounds,
  new − ff1e910's ground, ms). Since the commit the outcrops' normal is cheaper and the ground by the Wardens is held:

  | ocrop | oroad | canyon | omeadow | oair | spawn | osnow |
  |---|---|---|---|---|---|---|
  | −0.052 | −0.003 | −0.013 | +0.007 | +0.008 | +0.001 | +0.002 |

  | orocks | obog | wtree | gorge | tarn | town | mire |
  |---|---|---|---|---|---|---|
  | +0.017 | −0.014 | −0.013 | −0.180 | −0.024 | −0.004 | +0.009 |

  - The commit's dearer views were the mire +0.18, omeadow +0.14, orocks +0.12 and town +0.10. They are now within
    0.02 ms, about 2 %.
  - 60 random outland spots (`RAND=60 SEED=7`): mean −0.021 ms, median −0.010. 28 spots are cheaper by over 0.02
    and 11 dearer, worst +0.21 and best −0.25: different land in view.
  - Again on the final ground (the gentler knolls, 17 %), with the user's game open on the same GPU, so noisier:
    every view within +0.027 ms (omeadow) or cheaper; ocrop −0.23, gorge −0.36.
  - **Left**: orocks +0.017, oair +0.008 and the mire +0.009 are a hair over level. The drive's CPU A/B
    (`drivetour.mjs`, `CPU=4`) not run yet.
- **NEXT (the user, 2026-12-09)**: the dirt as dirt, a relief of its own like the rock's; and the rain on the ground
  not one flat sheet.

# Before it: the commit 8ccd533 (2026-12-08, evening — branch `outland-handbaked`; the day before it below)

(Its OPEN — the frame cost — is answered above.)

START HERE. The outland HAND-BAKED like the valley (`docs/HANDBAKE.md` — the whole account). This top section is what
was done, what was checked and **what's open: the frame cost isn't settled**.

## Where things are (2026-12-08, evening)
- **`outland-handbaked`**: taken from `companion` at ff1e910 and pushed. This commit has everything below.
  `companion` is unchanged.
- The user's word, last: **"how cost increase if we only change the shape … don't do anything other than that. Cost
  must be reduced, not increased."** So only the ground's SHAPE changes. The boulders and the outland's shape light
  were tried, cost frame time, and are off again (`docs/HANDBAKE.md` § What was done, 3).

## What's in it
- **The shape**: `scripts/oth/handbake.mjs` bakes the valley's erosion, hummocks and knolls into far.bin, the last of
  the outland bakes. The huge hills are kept (the peaks within 3 m). Then `pack.mjs`, `events.mjs`, `cargo test`.
- **The outcrops' light over 4 m** (`Terrain.ts farNormal`): the same three reads as before. `?ocropn=1`: as it was.
- **The roads, all at load (nothing a frame)**: the load's knolls keep off the roads; `mapPrep.gradeOutlandRoads`
  holds each outland road to 19 % (`?rgrade=0`); fords ramp down (`carveBeds`); a joined road's bends take the
  nearest leg (`roadjoin.gradeJoins`); the outcrops keep off the outland's roads in the box; the verge stones keep out
  of the roads (`Rocks.ts`).
  - The outland's roads over 22 %: 8.8 km → 1.0 km, the worst 79 % → 24 %, none over 25 % (`roadgrade.mjs`).
  - Every outland road driven to its end both ways, 36 → 16 notes, all lookout ends or the bot running wide.
  - The valley's tracks 29 → 25. Bridges 11 → 10.
  - `roadcheck.mjs`: no new dead end. `watercheck.mjs`: the same as before.

## OPEN — the frame cost (do this first)
The last commit's ground served from a second checkout on :5211 (`git worktree add <dir> ff1e910`, its node_modules
linked, `npx vite --port 5211`) beside this one on :5210, then `abq.mjs "@5211|"`. The new ground's cost minus the
old's, in ms (4–6 rounds each, median):

| view | ULTRA | WebGL2 | LOW | phone profile | phone CPU ×4 |
|---|---|---|---|---|---|
| ocrop | +0.00 | −0.02 | −0.04 | +0.03 | −0.13 |
| oroad | −0.13 | −0.11 | −0.03 | −0.01 | −0.31 |
| canyon | +0.01 | +0.05 | +0.01 | +0.00 | −0.01 |
| omeadow | +0.13 | +0.06 | 0.00 | +0.14 | +0.37 |
| oair | −0.02 | +0.01 | +0.09 | −0.02 | −0.24 |
| spawn | −0.05 | −0.01 | −0.04 | −0.01 | −0.40 |

On the phone profile, eight more views: osnow −0.01, orocks +0.12, obog −0.02, wtree −0.04, gorge −0.19,
tarn −0.02, town +0.10, **mire +0.18**.

- **Overall:** about level, and cheaper on a phone's CPU on most views. But some fixed views cost more (omeadow,
  orocks, town, the mire), and **the user wants none higher**.
- **No new per-frame work is behind it.** The new land puts more ground, rock and grass into those cameras.
  - omeadow: the grass +0.07 ms (`hide=grass`), the rest the ground.
  - The mire: the terrain's draw +0.24 ms (`hide=terrain`).
    - The steep paint's three reads (`painttri=0`): none of it.
    - The outcrops (`ocrop=0`): about 0.08 of it. More of the new ground is rock in reach of the outcrops, so more
      pixels take their branch.
    - What's left (~0.1 ms) is not found yet.
- **Next:**
  1. Find the rest of the mire's terrain cost: `hide=` / switches on both ports, interleaved, 6 rounds.
  2. Make each costlier view level, or cheaper, without changing the look. For example, keep the outcrops' rock
     share where it was in the old file, or trim what the new shape draws more of.
  3. Then the drive A/B (`drivetour.mjs`, `CPU=4`) on both grounds.
- **Not committed until the user decides: none.** This commit holds the shape as it is now.

## Left from before (unchanged)
The clouds' cost in the air (a decision), the phone with the user's eye, and the rest below.

# (2026-12-08 — `companion`; the morning's work at the end: «2026-12-08, morning»)

START HERE. What was done on 2026-12-07 and through the night into 12-08, what was checked before the push, and
what's left.

## Where things are
- **`companion`** has it all and is pushed (`origin/companion` = 23da291): the far field, the gold and the green by
  the land, the cloud layer, the plane's wreck (merged from `farground`, f6e17d5), the other session's map edge
  (be5e007), the wreck in co-op (03aa50e), and the four commits since 7 pm below.
- The `farground` worktree is gone from this laptop (`git worktree list`: `companion` alone). The phone's preview
  (:5301) was the Mac's: build it again from `companion` there.
- Not committed, on purpose: `frontend/coopshots/` (coopwreck.mjs's shots) and `World.ts` (shows as modified; no
  change in its text).

## Since 7 pm (2026-12-07 → 08), commit by commit
| commit | what |
|---|---|
| 06636a5 | the cars' contact shadows laid on the ground as it's drawn (`MapData.drawnHeight`), not under it |
| de5d84f | the prop's idle strobe fixed; a wrecked plane home whole after 5 min (`planeback.mjs`); CALL VEHICLE (`callcar.mjs`) |
| 149edd8 | the cabin's "fighting" (the pilot's own shoulder, `NEAR_CUT`); seated near plane 15 cm (`FPP_NEAR`); the hangar's boards butted; all rock the valley's grey, nothing streaked; Stillwater's strip the meadow's green; the night's darks lifted (`uOthDim`); the ferns gone |
| 23da291 | THE OUTLAND'S OUTCROPS — the valley's raised rock everywhere (`ocrop.ts`, `?ocrop=0`); none by a way or a place; the Wardens' plan as it was; and the per-frame cost 06636a5 brought (below) |

## Checked before the push (the user: "check all we did after 7 pm, fix any bugs and every fps drop")
- **A bug found and fixed: 06636a5's frame cost.** The contact shadows asked `drawnHeight` for ~300 corners a frame,
  four full `height()` reads each — with the horizon's rays, 1 269 calls a frame. The corners lie on the 2 m lattice,
  so they're read straight now (`MapData.latticeHeight`); the horizon reads `coarseHeight`: 159 calls a frame.
- **Load and hitches** from the first outcrops: a load 10 s longer (210 000 chunks made) → within its noise; a 2 m
  physics tile ~25 ms at once on a phone's CPU → filled 0.3 ms a frame.
- **All pass:** `callcar.mjs`, `planeback.mjs`, `coopwreck.mjs`, `planewreck.mjs` (no errors), `hangarshimmer.mjs`
  (as at 149edd8), `outcropground.mjs`, `outcropdrive.mjs`, `waybare.mjs`; `npm test` (wire 168),
  `npm run test:coplanar`, `events.mjs --check` (up to date), `tsc --noEmit` clean.
- **Frame rate:** `abq.mjs` (ocrop, orocks, oair, spawn) nothing on any tier; `drivetour.mjs` on the outland's roads
  at CPU ×4 the same as `?ocrop=0` (30 640 vs 30 807 frames, p50 within ~0.6 ms) — on a prod preview (:4174).
- **Saves safe:** the Wardens' 542 sites the same as at 149edd8, every id.

## Done on 2026-12-07 and 08, in detail
- **The far field as grass**, then **the gold and the green by the land** (`docs/NEXT_farground.md`): baked, nothing a
  frame. Merged.
- **The plane's wreck** (`docs/PLANE.md` § The wreck): it no longer sinks into the ground. It blows up at the cabin and
  both wings' tanks, and its parts (wings, tail, prop, doors, wheels, struts) are thrown round it and lie there. The
  hull is charred and burns for 22 s under black smoke, then smoulders out. R clears it.
  `scripts/harness/planewreck.mjs`.
- **The cloud layer round the plane** (`docs/CLOUD.md`): thicker, more cover, puffs at the plane's own height —
  marched (6 steps, the paint noise), the sky too. The grass is not drawn above 150 m.

- **Later (the user's video and asks):** the plane's "jiggle" was its prop strobing at idle — drawn at ≤ 2.5 turns a
  second now, the disc round it; a crashed plane is back whole in its bay after 5 min (`docs/PLANE.md` § Back home —
  `planeback.mjs`). **CALL VEHICLE**: on foot 500 m or more from your car a button (X, or the wheel's Call vehicle;
  tapped on a phone) brings it beside you — rings out from you to 30 m, the first spot on dry land, not steep, no tree,
  its box meeting nothing static (`Physics.boxFree`) and 1 m clear of every car, plane, bike and player drawn; it
  settles and parks. The whole country, not the valley alone (clearAt's `inBox` was the valley's).
  `scripts/harness/callcar.mjs` (all pass: open ground, beside the plane on Stillwater Field, by Hidden Falls).
  X no longer shifts a parked manual car's gear.
- **Later again (2026-12-07/08 — the user, angry: "the z-fighting is still there inside the plane and the nearby
  building … all the issues in the video are still there"; then five frames):**
  - **The cabin's "fighting"** was the pilot's own shoulder and upper arm — the camera sits in him, the near plane sliced
    them into big brown slabs that flashed over the rear seats as he breathed. In first person whatever of him is within
    20 cm of the eye is cut away (`Character.ts NEAR_CUT`, `OTH_NEARCUT` in the shared fragment shader); his hands on the
    yoke or the wheel stay.
  - **The buildings seen from a seat**: coplanar.ts holds a place's laps 4 mm apart, and with the first-person near
    plane at 5 cm the depth buffer's step at 60 m IS 4 mm. Seated (car, plane, passenger) the near plane is 15 cm now
    (`main.ts FPP_NEAR`, `?fppnear=` the A/B; on foot, armed, 5 cm still). `scripts/harness/zstep.mjs` — the camera
    stepped 2 mm along its view, what flips is a depth tie: from 10 m out of the parked plane, at near 0.05 the hangar's
    slid-aside door and its front wall flipped over their whole face (the opening dark in one frame, the door over it
    in the next) — at 0.15 steady; over the hangar 4.2 % of pixels flipping → 3.1 % (the chase camera's 0.3: 2.9 %;
    what's left is board edges and the grass's wind).
  - **The hangar's wall** sparkled: 2.4 cm gaps between its boards (a quarter-pixel at 60 m) over a darker core, and
    each board ±15 % in tone. Butted now, as board-and-batten is, ±5 %, the core the boards' tone (`Kit.ts boardWalls`,
    every board-and-batten building). `scripts/harness/hangarshimmer.mjs`: only the battens' own edges move now.
  - **The rock never white, never stretched** (`paint.ts`, `Terrain.ts`): the far ranges' warm ROCK (mixed in from 700 m
    up) and the outland's cliff tones (0.33–0.5 — buff and white in the sun, 3–4× the slab) gone: all rock the valley's
    slab grey; the cliffs' dark streaks (a noise read 8× stretched down the face) gone. `scripts/harness/rockshots.mjs`
    (the faces round Stillwater Field beside the valley's).
  - **The ground's colour from above**: Stillwater's mown strip was 3× the meadow round it in linear light at every
    hour — a pale rectangle with a ragged edge. Its greens, its dry patches and its verge are the meadow's now, the
    mower's bands ±5 % (`Airstrips.ts` LOOK_MEADOW). `scripts/harness/groundtone.mjs` (from 40 and 120 m, and by a road,
    at noon, dusk and night).
  - **The grass by the road at dusk and night**: a meadow's green at ~0.004 linear came out 10–13/255 — black — beside
    the track's 28–31: the grade's S presses the darks down and its warm lift fades with the sun. With the sun low and
    through the night the deepest darks are lifted toward the moon's grey, the more the darker (`material.ts othGrade`,
    `uOthDim` — `main.ts`): the verge 19–20/255, the track 32–34, the sky as it was, noon untouched.
  - **The FERNS removed** (the leafy plant with gold leaves, `Clutter.ts`) — the stumps, logs and branches stay, nothing
    else moves.
  - Costs, every tier: the grade's lift a clamp and a multiply-add, the near cut a compare — nothing to measure; the
    cliffs lose their streaks' one or two noise reads and the outland's tone block, the clutter its ferns' draws.

- **Later still (2026-12-08 — the user's frames: a flat grey sheet in the grass, a track across it, beside the valley's
  raised rock: "never make rock flat … the valley's rock and the terrain's shape where the rock is are too good; I want
  the same method in all the game"): THE OUTLAND'S OUTCROPS** (`src/oth/ocrop.ts`, `?ocrop=0` the A/B):
  - The valley's rock rises into outcrops, baked into its 2 m grid as the map loads (`mapPrep.rockOutcrops`). The
    outland's grid is 8 m, too coarse for shapes 4–10 m across, and a 2 m grid of it would be ~134 MB. So out there
    the same shape is a FUNCTION, added wherever the ground is read:
    - JS: `MapData.height` (everything standing on the ground; the physics' heightfields, at 2 m cells where outcrops
      rise);
    - GLSL: `terrainHeight` (the drawn ground and the grass), under `OTH_OCROP`;
    - the normal: its slope is added in `Terrain.ts farNormal`.
  - Its weight is the rock in the world grid's normals' B, since no texture slot is left. That is the knolls' bare caps
    plus — new, `mapPrep.outcropRock` — the rock the paint lays by the slope (25–40°; the cliffs past that keep their
    strata), from 0.3 up, whole by 0.75.
  - Kept off the places, the landmarks, the strips, the courts, the vales and the lakes (B held at 0.3: flat, its paint
    as before).
  - Let down further (0.2: under the paint's bare rock) by the roads and the narrow ways: no flat grey sheet beside a
    way. `scripts/harness/waybare.mjs`: none by any kind of way.
  - THE WARDENS' PLAN IS AS IT WAS: it plans on the ground without the outcrops (`MapData.coarseHeight`), then they're
    kept off everything it laid — the towns and their lanes, every site's ground, all 88 288 outland pieces
    (`MapData.keepOutcrops`, the texture sent again).
    - Checked: the 542 sites the same as at 149edd8, every id, name and place. The saves keep the beacons found and
      the vaults opened by id.
    - Checked: every piece on the very ground it was planned on.
    - Before this, the outcrops reshuffled the plan: 8 more sites, hundreds moved.
  - The three grounds agree as well as the valley's own do (`scripts/harness/outcropground.mjs`: physics vs drawn
    ≤ 0.40 m, the valley's 0.52; `height()` vs drawn ≤ 0.22 m, the valley's 0.29). Driven over:
    `scripts/harness/outcropdrive.mjs`. Shot: `scripts/harness/flatgrey.mjs` (`SPOTS=`, `Q=&ocrop=0`) and
    `rockshots.mjs`.
  - COSTS (`abq.mjs` — the new view `ocrop`, and `orocks`, `oair`, `spawn`):
    - a frame: nothing on ULTRA (±0.05 ms), LOW or WebGL2 within the noise. The fragment reads the slope's weights
      filtered, one fetch each; reading them exactly first cost +0.17 ms on LOW.
    - `height()` out there: 0.35 µs, from 0.25. A 64 m chunk of the lattice is cached once it has been read 48 times
      (`MapData.ocChunk`); a lone read is worked out at its four corners, and B is read once a call.
    - First it was 2.4 µs, and a load made 210 000 chunks: 10 s more.
    - The chart, the mask's altitude and the horizon's rays read `coarseHeight`.
    - Driving (`drivetour.mjs`, an eighth of the outland's roads, CPU ×4, against `QS=ocrop=0`): first p50 +1–1.5 ms and
      7 % fewer frames — 1 269 `height()` calls a frame. The cars' contact shadows ask `drawnHeight` ~300 corners a
      frame, 4 full reads each (since 06636a5); the corners lie on the lattice, so they are read straight now
      (`MapData.latticeHeight`). With the horizon's rays, 159 calls a frame.
    - A 2 m physics tile (16 641 heights, ~25 ms at once on a phone's CPU) is filled 0.3 ms a frame
      (`Physics.farWork`); it is built at once only within 48 m of the car.
    - The load: to ready within its noise (+~1 s at worst); the outland's woods ~2 s later.
  - The SERVER's ground (`backend/src/map.rs`, far.bin and height.bin) has no outcrops — the outland's nor the valley's
    (baked at the game's load since 12-06). CHECKED 2026-12-08, no port needed:
    - felled wood: the server's pile `y` is never used — the game lays a pile on its own ground (`Gather.pile`);
    - a dropped load: its `y` clamped to the server's ground −1 … +30 m, so an outcrop's 2.2 m never clamps it;
    - a hide: judged on flat distance alone;
    - a CLIMB: its height is clamped to the server's ground + `airSlack` 2.5 m. Measured in the game, at the 13 climbs'
      summits (within the 15 m summit ring): the valley's 4 — none; 8 of the outland's 9 — 1.2–1.6 m of outcrop, never
      the full 2.2. A car's pose is its root at the wheels (`car.root.position`, on the ground), so on the tallest
      summit outcrop it stands 1.6 m over the server's ground — under the slack: no score clipped. Port `ocropH` (and
      the outland B from the prep) only if `airSlack` ever drops under ~2.2 m.

## Left, in order
1. **The user's eye on the outland's outcrops** (beside the valley's — `?ocrop=0` the A/B), **the clouds and the wreck** — on the phone: `https://<the Mac's LAN address>:5301/?at=plane`
   (the preview on 5301 serves `../overhill-farground/frontend/dist/`, built from 12ecae5; after a change run
   `npx vite build` there again).
2. **The clouds' cost — the user's decision.** In the air the layer costs +0.41–0.47 ms on the phone profile (Mac),
   more on a real phone. That is against "no new cost", which the user asked for alongside the look. Options:
   - keep 6 steps everywhere;
   - 3 steps on phones and LOW (+0.31, coarser near puffs) — a tier switch in `Atmosphere.ts DK_N`;
   - the free analytic deck of 1b9cede (the lines on the ground came back with it);
   - a lower-resolution cloud pass (one evaluation per few pixels, upsampled) — not built; the likely way to make it
     both cheap and volumetric.

   Measure on the real phone (`docs/PLAN_phone_test.md`).
3. **Clouds, small things.** Shot at the golden hour and at night (`HOUR=17` / `HOUR=21`, `farshots.mjs` ONLY=layer150-*,
   layer400-*): at 17:00 the layer is lit a warm white under the lavender sky — right; at 21:00 it's a muted grey band,
   lighter than the land under it and the sky over it (moonlit — the user's eye). From 400 m looking level, the far
   layer's lower edge is still a ruled line in places, clearest in the golden light. Tried: the far mean
   (past DECK_FAR) begun at a distance varied by a broad noise — it changed nearly nothing, so the line is the layer's
   flat floor seen edge on, not the mean's start; reverted. The fix belongs with item 2 (a floor that rises and falls
   with the puffs costs fetches). The layer in co-op is each player's own (no wire; the noise drifts with the world's
   wind and clock, so all see the same puffs).
4. **The wreck — DONE in co-op** (2026-12-07, later — `docs/PLANE.md` § The wreck, «In co-op»): another player's copy
   goes up 0.4 s after their `pdmg` gains the wreck — the fireballs, the boom, the same 15 parts thrown (within a few
   metres of where theirs lie), the hull charred, the fire; one who comes later sees it lying there, settled, no fire;
   mended, gone. Both screens throw what was on before the crash's own step (before, the pilot's screen threw 13, the others' 15). The throw
   ~5–25 m now (40 m before). The SOOT was too light: ×0.1–0.2 in linear light showed as a mid grey over the white paint
   (and the loop stepped RGB over the model's RGBA colour) — now 0.03–0.09: black. `scripts/harness/coopwreck.mjs` (all
   pass), `planewreck.mjs` as before. (The hull nosed in, tail high — DONE 2026-12-08, below.)
5. Then the old lists: `docs/NEXT_left.md` (the phone, the user's
   decisions, the box, CrazyGames), `docs/NEXT_farground.md` § Next (the shrub dots' shadows).

## The tools
- `scripts/harness/abq.mjs` — the views `hill`, `air150`, `air400` and `oair` are in its V now.
- `scripts/harness/farshots.mjs` — the cloud views `layer150-*`, `layer250-*`, `layer400-*`; it snaps the layer.
- `scripts/harness/planewreck.mjs` — the wreck: the hull's height, the pieces at rest, shots, R.

## 2026-12-08, morning
- **The wreck lies on what's left of it** (7f7c32e — `docs/PLANE.md` § The wreck, «How the hull comes to rest»): once
  it had gone up, the sim still held the hull on the thrown tailplane and spinner — upright it leaned ~15° on a stab
  that wasn't there; a steep dive left it on its back balanced on the thrown spinner, tail 2.6 m up. Now
  (`FlightSim.stripped`, `STRIPPED`) it lies on the hull's own shape from plane.py: level upright; flipped, on its wing's
  top and its fin, 8° nose-down. `scripts/harness/wreckpose.mjs` (eight attitudes), `planewreck.mjs`,
  `coopwreck.mjs` (all pass), `npm run test:flight` (all pass), `tsc` clean.
- **The server's ground and the outcrops** — checked, no port needed (above, under THE OUTLAND'S OUTCROPS).
- **Not started, a look change — the user's word first:** the shrub dots' shadows (`docs/NEXT_farground.md` § Next). A
  crescent away from the sun can't be baked as the ground cache is (tiles baked at different hours would disagree), and
  drawn live it's a second fetch a far pixel; a sun-less dark ring at the dots' feet would bake free (the cache's spare
  channel, `GroundCache.ts` o3.g).
- **The clouds' cost (item 2) is still the user's call.** The way to make the layer both cheap and as it looks — a
  low-resolution pass of the march (a froxel grid: ~160 × 90 directions × the 6 fixed steps, worked out once a frame;
  each pixel one fetch by its screen place and distance in place of 6 steps × 2 noise fetches) — is not built: a new
  pass and render target in the gfx layer, the layer's look to be matched pixel for pixel against `?dkn=6`.

## 2026-12-08, later — "z-fighting near the plane, the houses by it, the trees": fix all of them, reversed-Z first
- **Reversed-Z** (7bea7e3 — `docs/ZFIGHT.md` § The depth itself): near 1, far 0 into a float depth buffer
  (`src/oth/gfx/depth.ts`, `?revz=0`), WebGPU and WebGL2 (EXT_clip_control), every tier. The impostor crowns that flipped
  from the air gone (400 m up 0.025 → 0.005 % of pixels flipping on a 2 mm step, over the town 0.21 → 0.09 %); no cost.
  Checked: lamps on their lenses, the garage, the bakes, `npm test`. `scripts/harness/zmap.mjs`.
- **The trees' pops** (20f751b — `docs/ZFIGHT.md` § The trees' pops): an impostor's two views either side dithered
  (`?impblend=0`), the LOD switch dissolved over 0.35 s (`?lodfade=0`), the rank cull's last shrinking out
  (`?rankfade=0`); no cost on any arm, the phone profile, moving. `scripts/harness/treepop.mjs`.
- **What's left of "flicker" — the user's call:** on the ground (the hangar's battens and edges from the chase camera, a
  house's outline, leaves) it's EDGES stepping across pixels as the view moves — the same in either depth
  (`hangarshimmer.mjs`, now on the Mac too: 11.0 % reversed, 12.8 % standard). What would calm it changes the look or
  costs: a temporal / post anti-aliasing pass (soft, ~0.2–0.5 ms on a phone), or less contrast in thin far detail (the
  battens' relief shallower — the near look changes).
