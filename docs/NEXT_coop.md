# NEXT — co-op (the hand-off, 2026-11-30, after the build)

The plan agreed on 2026-11-29 (`MULTIPLAYER.md` §11, "Valley Rangers") was built on 2026-11-30 in the order this
file gave: `MULTIPLAYER.md` §12 says what each step is and what was found on the way; the events have their own
`EVENTS.md` (and a spec each in `events/`); the server's API is `backend/README.md`. This is what stands, what is
left — in order —, and what is still the user's to decide. **Nothing is committed**: the working tree holds it all.

## What was built (each with its check)

| step | what | checked by |
|---|---|---|
| 1 | ten a room; matchmaking holds a seat for who's on their way; an empty public room closed after 2 min; "the session is full (10 / 10)"; `n / 10` in the game | `cargo test` (`ten_a_room_and_rooms_that_close`, `a_room_holds_ten`); `coopsession.mjs` N=6 |
| 2 | the load test — rooms of ten bots through matchmaking, hopping (`backend/examples/load.rs`); the server's own measures (`stats.rs`) | 100 / 200 / 300 rooms on the laptop: 3 000 players at 1.54 cores, 84 MB, p99 4 ms (`backend/README.md` "Fast") |
| 3 | wss behind Caddy, the systemd service, `deploy.sh`, the draining restart, the nightly copy, the health page (`backend/deploy/`, `/status`); names filtered, sends rate-limited, kick (the host / a vote) and report, a ban; quick phrases (T); CrazyGames' room, invite, instant multiplayer, username, `disableChat`; `VITE_SERVER` | `cargo test` (`ready_for_strangers`); `coopstrangers.mjs` (`CADDY=<binary>` for the wss part) |
| 4 | the crew's one survey note: the land, the places and the regions the ROOM's; the reveal for those near a tower, a card for the rest; a late joiner gets the room's state | `cargo test` (`the_crews_one_survey_note`); `coopsurvey.mjs` |
| 5 | the events, server-run: race to the tower, hill climb, king of the hill, hide & seek; the specs, `proto/events.json`, the game's card / ring / mark / standings / result | `cargo test` (`events::tests`, `a_host_calls_an_event…`); `coopevent.mjs`; `MODE=event coopcost.mjs` |
| 6 | what the events pay: 7 ranger titles and 4 paints, kept with the account on the server; GARAGE › RANGER; a title on the name tag and in ONLINE | `cargo test` (`what_the_events_pay`); `coopevent.mjs` part 4 |

The harnesses that start their own server (`coopstrangers`, `coopsurvey`, `coopevent`: `SERVER=<binary>`, default
`../backend/target/debug/overhill-server` — `cargo build` first) need only the dev server; `coopsession.mjs` wants a
server already running. All of it is one machine: bots and browsers on the laptop.

## What is left, in order

### 1 · The box (the user's: a server is bought)
- Rent the 4-core / 8 GB box in the region chosen (below); `backend/deploy/` is the whole of it — the Caddyfile (put
  the box's name in), `beyondtheridge.service`, `beyondtheridge.env.example`, `deploy.sh user@box`.
- **The load test there for an hour**: `ulimit -n 20000`, the server with `OVERHILL_SIGNUPS_PER_MIN=1000000
  OVERHILL_FINDS_PER_MIN=1000000`, `cargo run --release --example load -- <addr> 200 3600 6 40` from ANOTHER machine
  (on the laptop the bots took their share of the cores). What to read: the cores at 2 000 players (the laptop's
  1.2 will be more on rented cores), the p99s on `/status`, the memory after an hour (a leak shows as a slope).
- **`OVERHILL_ORIGINS`**: read the frame's origin off the browser's network panel in CrazyGames' preview and name it
  (unset, any page may call the API — it takes a token in a header, never a cookie).
- **A real stranger**: a tab on another machine, another network, through the box's wss — the one check of step 3
  that can't be made on one laptop (the wss path itself is checked through a local Caddy).

### 2 · Phones
Nothing here has been on a phone. In order: the SAY panel and the event card on a small screen (their `body.touch`
sizes are set, not looked at on a device); ONLINE's kick / report buttons by touch; the events at a phone's frame
rate (the count's hold, a race's checkpoints at 30 fps); nine other cars in view — `coopcost.mjs` at CPU ×4 against
the 44 ms frame of `PLAN_perf_drive.md` (§7, the draws, first).

### 3 · CrazyGames' own QA
Their multiplayer page asks for: the room told (done), an invite straight in with no screens (done — through the
title's CO-OP screen, shown for a moment as it joins; if their QA wants none of it shown, `Menu.joinCode` is where),
instant multiplayer (done: an invite-only session of one's own), their usernames shown (done), the lobby size
(10 — said when the build is uploaded), chat disabled when they say (done). Not tried against their SDK itself: only
its documented shape (`platform.ts`).

### 4 · The roof racks and the lights (step 6's other half)
Not built. They are models: a rack and a light bar made in Blender as the cars' parts are (`scripts/oth/carkit.py`),
fitted to each car's roof and looked at car by car (the Offroader carries a rack already) — and a bar that lights
must light as the cars' lamps do (`Lamps.ts`: the lens's own faces). The account's side is ready for them: a reward
in `REWARDS.md`'s `gear` list is unlocked, worn (`wear` / `look` carry `gear`) and told to every screen as the titles
are; what's missing is the part itself and `Vehicle` / `RemoteCar` drawing it.

### 5 · The events, played by people
The numbers are the specs' and nobody has driven them: is 170 m between checkpoints right, is four minutes, is a
22 m ring; does king of the hill work on a knoll two cars fit on; is 450 m of ground too much to hide in. A
play-test of each, then the specs changed and `node scripts/oth/events.mjs` run again. Ridge Lookout has no race
(its roads come from outside the 4 km box): the outland's trails joined to the graph would give it one.

### 6 · Later
A second region's server and a lobby that knows which room is where (Postgres only then); friend requests (friends
are still "who you've shared a session with"); spectating an event; an event's reward shown BEFORE it starts.

## What bites

- **`proto/events.json` is baked**: a map bake that moves the trails or the ground, or a tower moved in
  `Regions.ts`, and it is stale — `node scripts/oth/events.mjs` (`--check` says). The server compiles it in.
- **The wire grew** (`proto/wire.json`: intents 3, 100–105; events 68–77; the `world` carries `visibility`): an old
  game against a new server is told "a message the server can't read — update the game".
- **A room's survey is the ROOM's**: a public room closes two minutes after it empties and its survey goes with it;
  a session by its code keeps its own for good.
- **`car.held`** is how an event holds a car (the count, a seeker's wait) — as the repair kit and the shops do; two
  holders at once (a kit used during a count) and the first to let go lets go for both.
- **The filter is a net, not a judge** (`filter.rs`): it stars the plain cases and lets "Scunthorpe" through; REPORT
  is for the rest, and somebody has to read `/v1/admin/reports`.
- **The first event in a public room comes 2 minutes after its second player** — a test wants it sooner:
  `POST /v1/admin/event {world, in}`.
- **`backend/deploy/` has not been on a box**: the Caddyfile parses (`caddy adapt`) and its proxy block was played
  through a local Caddy (wss, the health page); the systemd unit and `deploy.sh` are written, not run. `deploy.sh`
  cross-builds for `x86_64-unknown-linux-musl` — that wants the target and a linker for it on the machine it runs on
  (SQLite is compiled in: C); building on the box itself (`cargo build --release` there) needs neither.
- **`coopsession.mjs`'s "B stands by the car"** failed once (7.7 m, not under 4): the driver's car rolls on while
  the passenger gets out. A harness that fails now and then, not co-op.

## Still the user's to decide (what was taken meanwhile)

1. **The event money** — taken: everyone who stays a share (40 ◆) and the places a bonus (120 / 60 / 30).
   `docs/EVENTS.md`'s json block; the other way (the winner most) is two numbers.
2. **The first server's region** — not taken: India, Europe or the US. Nothing depends on it till the box is rented.
3. **FOG HUNT's replacement** — taken: HIDE & SEEK (`events/HIDE.md`). CONVOY (the room drives a route together,
   scored on staying within a gap of each other) is not built; it would be a fifth spec and a fifth arm of
   `events.rs step`.
4. **Chat** — taken: quick phrases only among strangers (typed chat only in a session of your own, filtered). "None"
   is `disableChat` forced on; "typed and filtered" for strangers is one check in `world.rs` (`Chat`) and a text box.
5. **Events on or off by default** (new): on — SETTINGS › CO-OP › EVENTS. (New gameplay has gone in OFF till now;
   an event only happens in a public session, or when a host calls one.)
