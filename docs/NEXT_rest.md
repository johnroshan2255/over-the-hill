# NEXT — what's left, all of it (hand-off, 2026-12-01 — round 2, on the Mac)

Everything still open across the hand-offs, in one place and in order. Round 1 of this file (the morning, commit
b0ecac7) listed it; round 2 (the same day, on the Mac — not committed) worked down it. **What was done is first; what
is left after it.** Each item points to where its detail lives.

## Done in round 2 (2026-12-01)

| item | what | checked by |
|---|---|---|
| §8 the harnesses on Unix | `coopstrangers` 40 / 40 on the Mac — the **draining restart** and **wss through Caddy** (Homebrew's) at last checked (Windows' socket close was the trouble: `tests/flow.rs ready_for_strangers` passes here too); **coopsurvey** 31 / 31 three runs running; **skysync** fixed — it had guests change the sky, which only the host may since the sessions became GTA Online's (ac37a7e), and set the engine's health by hand, which isn't on the wire — now 47 checks | the harnesses |
| harnesses on a Mac | 9 that named Windows' Chrome / `d3d11` pick by platform (`CHROME` overrides) | — |
| §5 CONVOY | the fifth event in the turn: one road to a place, driven together — seconds within 40 m of another car, places among who arrives, 60 ◆ more each when the convoy arrives whole (`docs/events/CONVOY.md`; `events.rs` `Kind::Convoy`; the wire's `event_kind` / `event_pick` grew `convoy`; the card says "with the convoy" / "alone — close up" from the server's own standings); **Trail Boss** for a win; Valley Ranger now one of each of the five | `cargo test` (`a_convoy_kept_together`, `a_convoy_strung_out`); `coopevent.mjs` part 9 (`ONLY=9` alone): the cards, the result, the convoy whole — a convoy to the Giant's Gate, in the outland, played whole (its harness's two faults found and fixed: three cars set down on one spot threw a driver out on foot, and 25 m jumps the server holds as no car's) |
| §5 a door torn off | a door standing open, struck by a crash ≥ 4 m/s near it: torn off, thrown, tumbling, lying flat; its window gone with it; mended with the car; on the wire as a `dent` of kind `door` (the others' copy may have it shut) | `doortear.mjs` 18 / 18 (and the picture); `skysync.mjs` minute 3–5 (the door off on every page, a late joiner's too) |
| §5 roof racks and light bars | `gear.py` (Blender) → `gear.glb` (65 kB); `Gear.ts` measures each car's roof off its own body and fits a basket on two load bars, a shovel and a high-lift jack, the light bar on the front edge — its eight lenses lit with the lamps; a roof already loaded (the off-roader's) gets the tools along its own rack; GARAGE › RANGER turns each on / off; everyone sees it (`look`'s gear). Roof Rack: 5 played; Light Bar: 5 won | `gearshot.mjs` — all 19 cars, day and night (contact sheets looked at) |
| §3 the outland on the server | the server reads the world's 8 m grid (`far.bin`, kept as its u16s: 8 MB) — its ground right out there (a log felled, a climb judged); trees **felled in the outland** (the game's box check gone — the server never had one); DROP RACES and CONVOYS to the outland's places, from starts anywhere in its play area — a room out there is offered one out there; Ridge Lookout's race | `cargo test` (`the_valley_loads`: the outland's ground, the rim agrees); `AT=4800,1500 coopdrop.mjs` 47 / 47 (a drop race to The Shallows, played whole) |
| §1 co-op's screens by touch | `cooptouch.mjs` (Pixel 5 landscape, emulated): FOUND — SAY's 12 rows ran off a 393 px screen and over the steering pads, the offer's buttons were 31 px, ONLINE's kick / report 33 px, the players' rows 36: SAY now two columns at the top middle, everything 44 px on `body.touch`, the actions two to a row; every tap works | `cooptouch.mjs` all passed |
| §7 Skyfall's sheet | the rock teeth through it gone: the sheet's clearance read off the ground AS DRAWN (the 8 m cell's highest corner, not the smooth reading), across its whole width, down to the next row, a row every ~5 m of drop | frames from the canyon (before / after); `watercheck.mjs`: 0 water hidden, 0 ribbons under the ground, all 29 falls with water at top and foot |
| §7 the tarn's cost | `?lake9=0` (the A/B switch): 0.43 ms of 35.4 at 4K-equivalent over the canyon, the runs varying by ± 1.3 — under the noise (`docs/PERF.md`) | `abgpu.mjs canyon` |
| outland: wet mires | in the rain a mire grows — the paint and the tyres' mud alike (55 → 64 % of a mire's ground muddy) | frames dry / rain |
| the regression pass | on a preview build: coopevent (77 + the convoy's), coopsurvey ×3, coopstrangers, coopsession (`N=6` — ten headless Chromes are too many for the Mac: the protocol times out), skysync 48 / 48, watercheck; `npm test`, wire 153 / 153, `cargo test`, `events.mjs --check` | — |
| the gear's cost | under the noise at ULTRA and LOW (`docs/PERF.md`) | `abgpu.mjs spawn` |

## Left, in order

### 1 · Phones (nothing of the last two weeks has been on one)
The rule is 60 fps on a ₹15k phone; what's measured is the PC / Mac with the CPU slowed, not a device.
- **Play it on a real phone**: the drive, the outland woods' wait (`World.outlandJob`), the touch screens (now sized —
  `cooptouch.mjs` — never thumbed).
- **Nine other cars in view** at CPU ×4 against the drive's 44 ms frame: not measured — `coopcost.mjs` draws one
  friend; nine wants ten browsers, more than the Mac's headless Chrome holds (coopsession at ten times out). On the PC,
  or a harness that fakes nine remotes in one page.
- **Car damage on a phone**: a blow's pass over the shell, his car's body made, a chase on your bumper (`NEXT_damage.md`).

### 2 · The server's box (the user has to rent it — region not chosen)
`NEXT_coop.md` §1: rent the 4-core / 8 GB box, `backend/deploy/` (written, never run on a box — the draining restart and
the wss path now checked on Unix here), the hour's load test from another machine, `OVERHILL_ORIGINS` from CrazyGames'
preview, one real stranger over wss. The server's memory grew by the outland's grid: 8 MB a map loaded.

### 3 · CrazyGames
Their QA against the real SDK (only its documented shape is used — `platform.ts`); the lobby size (10) said on upload.

### 4 · Not built
- **Claims in the outland**: refused still — a claim's ground edits (flatten, raise, a pond) live on the box's 2 m grid
  (`GroundEdits.ts`, the server's cells); out there they'd want edits on the world's 8 m one, in the ground's shader.
- **The crew's survey out there**: the survey is the valley's (its regions, its towers, the "land %"); left so.
- **Event courses in the outland for the four in the turn** (race, climb, king, hide): their starts are kept in the
  box; the drop race and the convoy go out there.
- **The Wardens' secrets' rewards** to carry away (a chest of ◆, a part, a paint): they pay ◆ as a place does (a vault
  four) — a design choice (`NEXT_outland.md` §2).
- **The mires' depth and spray** (ruts to drop a wheel in; a brown splash in their pools) — `NEXT_outland.md` §4.
- **Another player's car draws no dials** — seen now that passengers sit in others' cars (`NEXT_garage.md` §3.6).
- **The garage's pictures** show the factory colour whatever the paint; **low range has no key** (`NEXT_garage.md`).
- Later: a second region's server and a lobby, friend requests, spectating, an event's reward shown before it starts.

### 5 · The events played by people
Nobody has driven the numbers (the race's 170 m and 22 m, the convoy's 40 m and 20 s, the drop race's boxes …): a
play-test of each, the specs changed, `node scripts/oth/events.mjs`.

### 6 · Small things seen and left
- **20 dead ends are lookouts**, not joins (`roadjoin.ts MAX_CUT`).
- **Car damage:** your car's CCD off while his is within 10 m; a ram on a moving, turning car (`NEXT_damage.md`).
- **The outland's real window** by hand (every check is headless) — `NEXT_outland.md` §1.
- The confirmations of the cars' interiors against photographs (`NEXT_garage.md` §3.5).

## The user's decisions

- **The first server's region:** India, Europe or the US (nothing depends on it till the box is rented).
- **Taken in round 2, each a line to change:** CONVOY in the turn (`order` in EVENTS.md's block — out, and HIDE & SEEK
  alone stands for FOG HUNT); its numbers (40 m together, 60 ◆ for a whole convoy); Valley Ranger now wants a convoy
  won too (who had it keeps it); the gear's needs (rack: 5 played, light bar: 5 won — REWARDS.md); a torn door's 4 m/s
  and its 6 ◆ to mend (DAMAGE.md); the drop race and convoy out in the outland (EVENTS.md).
- From before: the event money, the drop race's pay and clock, quick phrases among strangers, events on by default,
  cars brought to the start GTA's way (`NEXT_coop.md`, `NEXT_races.md` Part 2).

## What bites

- **Run harnesses against a preview build, not the dev server, while editing**: `npx vite build --outDir <dir>` (2 s)
  and `npx vite preview --port 4175 --outDir <dir>`, `PORT=4175` — the dev server's hot reload kills a harness the
  moment a file in the game's graph is saved.
- **A harness that starts its own server wants :5280 free** (coopstrangers, coopevent, coopsurvey): a server you left
  running answers instead — and one stopped with SIGTERM drains for its seconds first ("the server is restarting").
- **`proto/events.json` is baked** (and now from the outland's roads too): a trail, shop or tower moved →
  `node scripts/oth/events.mjs` (`--check`), then `cargo test`.
- **The convoy's waypoints and the race's checkpoints are taken in order** — a harness that sets cars down must set
  them within the ring of each (25 m / 22 m).
- **The falls' sheets are made at load** from the ground as drawn: a fall added to `wilds.py` is cleared of its cliff the
  same way (`Falls.ts fallLip`).
