# overhill server (Rust)

Accounts, saves, and the shared worlds: friends in one valley, claiming land, gathering, hauling, building, raiding
(the plan: `docs/MULTIPLAYER.md`). axum + tokio, SQLite (bundled), one task per live world.

```sh
cd backend
cargo run                    # http://0.0.0.0:5280 — overhill.db here, the maps from ../frontend/public/oth
cargo test                   # unit tests (+ the weapons: a_shoots_b_down_and_b_gets_up) + tests/flow.rs (players over real
                             # HTTP / WebSockets, a restart) + tests/golden.rs (the wire, pinned)
cargo build --release
```

| env | default | |
|---|---|---|
| `OVERHILL_ADDR` | `0.0.0.0:5280` | where it listens (behind Caddy: `127.0.0.1:5280`) |
| `OVERHILL_DB` | `overhill.db` | the SQLite file (WAL) |
| `OVERHILL_MAPS` | `../frontend/public/oth` | `<map>/height.bin` + `meta.json`: the ground the server builds on |
| `OVERHILL_BACKUPS` | — | a folder: the database copied there once a day (`beyondtheridge-2026-11-30.db`); unset: no copies |
| `OVERHILL_BACKUP_KEEP` | `7` | how many days' copies are kept |
| `OVERHILL_ORIGINS` | — | the pages allowed to call the API, comma-separated (`https://*.crazygames.com`: a `*` is one label or more); unset: any |
| `OVERHILL_ADMIN` | — | the token `/v1/admin/*` answers to (16 characters at least); unset: those pages don't exist |
| `OVERHILL_DRAIN_SECS` | `300` | a restart (SIGTERM): how long the rooms are given to empty |
| `OVERHILL_SIGNUPS_PER_MIN` | `60` | new accounts one address may make a minute |
| `OVERHILL_FINDS_PER_MIN` | `120` | matchmaking asks one address may make a minute |
| `OVERHILL_UDP` | — (beside a loopback `OVERHILL_ADDR`: on the same IP, a port of the system's choosing) | THE POSES OVER UDP (`udp.rs`): the address to bind its port on (`0.0.0.0:5290`); `off` — none. Bound to every address it needs `OVERHILL_UDP_PUBLIC`, else it's off |
| `OVERHILL_UDP_PUBLIC` | the bound address | the address the browsers are told (the box's public IP and the port — open it in the firewall); a loopback one is offered only to a game on the same machine |
| `RUST_LOG` | `info` | |

**Putting it on a box** (wss behind Caddy, a systemd service that restarts it, the nightly copies, a draining
restart): `deploy/` — `setup.sh`, `Caddyfile`, `beyondtheridge.service`, `beyondtheridge.env.example`, `btr-install`, `btr-receive`, `deploy.sh`; the game's build is told
the server's address with `VITE_SERVER=https://… npm run build` (`frontend/src/net/api.ts` `SERVER`).

**The box and the pipeline** (2026-12-11 — an OVH VPS, Ubuntu 26.04, 2 cores / 4 GB): `deploy/setup.sh` makes a
fresh box ready and shuts it — run on it once (and again after a change: every step looks first):
`scp -r backend/deploy ubuntu@box:/tmp/btr && ssh ubuntu@box 'sudo DOMAIN=<name> DEPLOY_PUBKEY="…" bash /tmp/btr/setup.sh; rm -rf /tmp/btr'`
(nothing stays on the box but what runs: no source, no documents, no clone of the repository).
- **What is open**: ufw denies everything in but 22/tcp (SSH, 6 tries in 30 s an address; fail2ban bans after 4
  failures), 80 + 443/tcp (Caddy — its own repository's: Ubuntu's 2.6.2 is older than the Caddyfile) and 5290/udp (the
  poses). The server's 5280 is on the loopback; HTTP/3 is off (no 443/udp). Security updates install themselves; 2 GB
  of swap. `SSH_LOCK=1` (the default) turns SSH's passwords off — the box runs with `SSH_LOCK=0` for now (the user's
  choice, 2026-12-11): run setup.sh again without it once every machine that signs in has its key there.
- **The service** runs as its own user with nothing but `data/` to write (the binary and the maps are root's), no
  devices, no capabilities, no kernel knobs (`beyondtheridge.service`; `systemd-analyze security beyondtheridge`).
- **The pipeline** (`.github/workflows/server.yml`): a push that touches `backend/`, `proto/` or the valley's ground
  is tested and built; on `main` it then DEPLOYS by itself, on another branch by hand (Actions › server (linux) › Run
  workflow › deploy). The job signs in as the box's `deploy` user, whose key is held to one command
  (`deploy/btr-receive`: `server`, `maps`, `status` — no shell, no forwarding); that hands stdin to the one thing
  `deploy` may run as root (`deploy/btr-install`): the binary checked (an x86-64 ELF, 1–256 MB), the one before kept,
  swapped in, the service restarted (the rooms drain first), its health asked — no answer, and the one before is put
  back. GitHub's settings hold the variable `BOX_HOST` (unset: no deploy) and the secrets `BOX_SSH_KEY`,
  `BOX_KNOWN_HOSTS`. `deploy/deploy.sh <box>` is the same by hand (the key at `~/.ssh/overhill_deploy`).
- **Not done**: the database's nightly copies taken OFF the box; `OVERHILL_ORIGINS` (unset: any page — name
  CrazyGames' frame once its preview shows it); a domain of our own (the box answers to `<ip-with-dashes>.sslip.io`
  until then: `DOMAIN=<name> setup.sh` again, and `VITE_SERVER`).

**Built on GitHub, never on the box** (2026-12-11): a 2-core / 4 GB box builds a fat-LTO release slowly and Cargo's
`target/` grows to gigabytes (8.9 GB on the dev PC — the "Rust cache" people complain of: it is never pruned).
`.github/workflows/server.yml` runs the tests and builds the Linux binary on every push that touches `backend/` or
`proto/`, Cargo's cache kept between runs (`Swatinem/rust-cache`); `deploy/deploy.sh <box>` fetches the last good
one with `gh` (`BIN=` a binary you have, `BUILD=local` to cross-build). On the dev PC, `cargo clean` now and then gives
the disk back. Memory: the server runs on mimalloc, not glibc's malloc — the "Rust server never gives memory back"
reports are glibc's arenas; a 1 500-player soak in three rounds (4 597 joins, 3 121 hops in the last) held at
124 → 130 MB, back to the same with nobody in. The flow tests are a DEBUG build's (`cargo test`): their flat map is
refused by a release build.
A player's rooms are read by the index `members_player` (2026-12-11): at 300 000 memberships "your games" went
15.3 → 0.05 ms a query and "are we friends" 17.0 → 0.02 ms (each call held the one connection that long).

## HTTP

`Authorization: Bearer <token>` on everything but sign-up, `/health` and `/v1/catalog`. Errors: `{ "error": "..." }`.

| | | |
|---|---|---|
| `GET /health` | | `ok` |
| `GET /v1/status` | | (on the loopback only since 2026-12-13 — Caddy answers 404 from outside: the deploy, the load test, the harnesses) the server's JSON: players, rooms, sockets, the last whole minute's waits (a message for its room, a room's tick behind its 50 ms, the tick's work — p50 / p99 / max) and traffic, the totals (joins, rooms closed, frames dropped, flooders, requests refused), `draining`, the `pid` |
| `POST /v1/players` | `{ name }` | → `{ id, name, token }` — keep the token (localStorage); there are no passwords yet. A name with a word a public game can't show (`filter.rs`) comes back as one of ours ("Ranger 4821"). `429` over `OVERHILL_SIGNUPS_PER_MIN` |
| `GET /v1/me`, `PATCH /v1/me` | `{ name }` | |
| `GET / PUT /v1/saves/:player` | `save.ts`' `Progress` | your own only; ≤ 64 KB, an object with `v` |
| `GET /v1/catalog` | | materials, carry / trailer capacity, every piece and its cost, paving |
| `GET /v1/worlds` | | the worlds you're in, with `online` |
| `POST /v1/worlds` | `{ name, map: "valley" \| "desert", rules? }` | → the world, with its 6-letter `code` |
| `POST /v1/worlds/join` | `{ code }` | joins (any case); a solo session's code only lets its owner in |
| `POST /v1/worlds/:id/enter` | | into a session by its id: a public one — anyone; a closed friend session — the host's friends; invite-only / solo — who's in it already |
| `POST /v1/sessions/public` | | FIND A PUBLIC SESSION (GTA Online's matchmaking): the public room with the most players — in it or on their way — that still has room; none with anyone in — the newest empty one; all full, or none — a new one. Joined, a seat HELD for you 20 s; → the world. Never a room you were kicked from. `429` over `OVERHILL_FINDS_PER_MIN` |
| `GET /v1/admin/reports` | `Authorization: Bearer <OVERHILL_ADMIN>` | the newest 200 reports (who, by whom, why, how many different players have reported them, banned?, `said`: their last lines of chat as typed, one a line) |
| `POST /v1/admin/ban` | `{ player, on? }` | a player banned (their every request refused: 403) or let back |
| `GET /v1/sessions/friends` | | the closed friend sessions you may drop into (hosted by a friend: a player you've shared a world with that wasn't public) |

**Ten a room, rooms that come and go** (2026-11-30): every session holds at most 10 (`world.rs MAX_ROOM`; a world made
when it was 16 holds 10 now); a room that's full says so — `409 That session is full (10 / 10)` to whoever isn't in it
already, `the session is full` on its socket. A PUBLIC room nobody has been in — or on their way to — for 2 minutes is
CLOSED (`Hub::sweep`, every 15 s): its row marked `closed` (kept 30 days: the stats), its things and members dropped,
never listed or entered again (`404`). **Draining** (a restart on its way): every way in answers `503`; who's in
plays on and may reconnect.

**Session kinds** (2026-11-28, GTA Online's — the `visibility` column; `POST /v1/worlds` takes `visibility`): `public`
(found by matchmaking, anyone may be put in), `friends` (a closed friend session), `invite` (by its code — the default,
and what every world made before was), `solo` (one player: `max_players` 1). Every world row has `visibility` and
`owner_name`.
| `GET /v1/worlds/:id/ws?token=` | | the world's WebSocket (members only) |
| `POST /v1/worlds/:id/rtc` | the game's SDP offer (`application/sdp`) | THE POSES OVER UDP: → the server's SDP answer — a WebRTC data channel joined to your live connection in that world (`409` not in it now). `404`: this server has no UDP port (or only a loopback one, and you're elsewhere) — stay on the socket. Under `OVERHILL_FINDS_PER_MIN` an address |

## The world's WebSocket — all binary

Every frame is binary, little-endian. **Poses** are packed by hand (`proto.rs` / the game's `net/pose.ts`); **every
other message** is laid out by one schema both sides read, `proto/wire.json` (`wire.rs` / `net/wire.ts`): `[tag u8]`
then the fields in order — varints for counts and ids, f32 for positions, length-prefixed UTF-8 for strings, a byte
for an enum. `tests/golden.json` pins one of every message as bytes; `cargo test --test golden` and the game's
`npm run test:wire` both check it, so neither side can drift.

```
pose     client → server  [1u8] [n u8] [t u16] n × ENTITY                          20/s while moving, 1/s still
poses    server → client  [2u8] [tick u32] [p u8] p × ([sid u16] [t u16] [n u8] n × ENTITY)
t              the sender's clock when it took the pose (ms, mod 65 536), relayed as it came
ENTITY (17 B)  [meta u8] [x y z f32] [rotation u32]
  meta      slot (bits 0–1: 0 the player · 1 their car parked while they're out · 2 the trailer)
            | kind (bits 2–4: 0 on foot · 1 the jeep · 2 the E30 · 3 the motorbike · 4 the trailer · 5 seated in another's
              car — whose and which seat, the `seat` event)
            | bit 5 teleported (no speed check) · bit 6 trailer hitched · bit 7 aimed (on foot: the gun up — the
              aim's pitch is the rotation's)
  rotation  the quaternion's "smallest three": bits 30–31 the dropped (largest) one, 10 bits each for the rest
```

**Over UDP** (2026-12-03 — `udp.rs`, the game's `net/Udp.ts`; docs/MULTIPLAYER.md §14): the same `pose` and `poses`
frames, byte for byte, on a WebRTC data channel beside the socket (unordered, never resent), while it's live; the
socket carries everything else, and the poses again the moment the channel isn't. On it too, the BEAT: the game's
`[9u8] [n u8] [hears u8]` every 250 ms (`hears`: it has heard the server within 800 ms), the server's `[9u8] [n u8]`
back at once. The server sends a player's poses on it while that player's beats come and say they hear it; the game
sends its own while it hears the server's answers — either way, after 800 ms of nothing, back on the socket. Over UDP
frames can be lost, come twice or pass each other: a pose older than the one taken (by the sender's `t`, within 2 s)
is passed over on both sides; and the server sends a pose that stopped changing twice more, 100 ms apart
(`world.rs AGAIN`), so the last pose of a car that stopped arrives. A pose with the teleport flag, or one an intent
right after it is judged by, goes on the socket (the flag is set on the two after it too).

Each player gets their own poses frame, **60 times a second** (2026-12-03 — `world.rs FLUSHES`, three to a 50 ms tick;
20 before): the OTHER players whose pose changed since that player last heard — within 300 m at once (as they come:
the game sends **30 a second** while moving, 20 before), beyond every 4th tick (5 Hz); a flush with nothing new sends
nothing; what was last sent is remembered per player, so a far car
still arrives where it stopped. Nobody moved: no frame. A newcomer gets everyone. A pose faster than 90 m/s without
the teleport flag is ignored. The server relays each entity's 17 bytes as they came, and the sender's `t` with them:
**the game plays each player back on their own clock** (net/Session.ts), drawn a little behind — their poses' spacing
and how late they've been arriving: ~75 ms near (~120 before the 2026-12-03 change — the wait for the room's tick, 0–50
ms, was most of a pose's way through and all of its unevenness), ~400 ms far. The A/B: `OVERHILL_FLUSHES=1` and the
game's `?net=old` are the old rates (`syncplay.mjs EXTRA=&net=old`). (Till 2026-11-24 the poses were placed on the tick
the server passed them on in; at 20 a second each way, unsynchronised, two of a player's poses fell in one tick and
none in the next — a stutter at the rate itself: 4 cm RMS on a runner, measured by `scripts/harness/syncplay.mjs`;
on their own clock, 0.8–3.8 cm. And the game sent 13–16 poses a second at 60 fps, not 20: its timer was reset to 0,
and three frames came to a hair under 50 ms.)

**A newcomer is told** what the welcome's state doesn't hold, at once after it: each player's car (`ride`), the blows
it has taken since it was whole (`dent`, up to 160; a new car clears them), the world's hour and weather (`sky`), the weapon in their hands (`armed`), their
health if it's below full, who is down. **Health outlives a reload**: a player who leaves hurt or down and comes back
within 10 minutes is as they were (and told so) — a reload healed you, and got you up at once.

**Intents** (client → server): `[tag] [req varn] fields…` — give a `req` to get `ok {req}` or `err {req, msg}` back
(the message is for the player's screen). The shapes, by name (tags and field order: `proto/wire.json`):

| intent | fields | rule |
|---|---|---|
| `chat` | `text` | ≤ 140 (`too long`); in EVERY session (2026-12-03 — strangers too; till then quick phrases only there); its words read, a bad one starred out, a link starred out (`filter.rs mask`, `unlink`); the same line again within 15 s refused (`you just said that`); with the quick phrases one every 2 s, three at once (`slow down`); told to everyone, the sender too, as `chat` — the starred copy. The player's last 6 lines as typed are kept for a report |
| `cut_tree` | `tree` (index in the map's tree list), `x`, `z`, `h` | within 8 m; a pile of 2–6 wood falls there; regrows in 2 h unless it stood in a claim |
| `mine` | `node` (`"rock:<i>"`, `"scrap:<place>"`), `x`, `z`, `size` (1–12) | one stone (metal for scrap) into your hands; worked out → back in 1 h |
| `pick` | `drop`, `to`: `carry` \| `trailer` | as much as fits (hands 4, trailer 40) |
| `drop` | `mat`, `qty`, `from`, `x`, `y`, `z` | put down (merges with a pile within 1.5 m) |
| `deposit` | `claim`, `from`, `bag` `{wood, stone, metal}` | into a stockpile (anyone may give) |
| `take` | `claim`, `to`, `bag` | the owner, or anyone while it's **unguarded** → a `raid` |
| `claim` | `x`, `z`, `r` (12–40) | one each; 4 m clear of others; loose piles inside become yours |
| `unclaim` | `claim` | no buildings left; the stockpile is left on the ground |
| `place` | `kind`, `x`, `y`, `z`, `rot`, `variant` | in your claim; paid from its stockpile |
| `remove` | `piece` (a piece or a pond) | yours; half the cost back |
| `shape` | `op`: `raise` \| `lower` \| `flatten` \| `smooth`, `x`, `z`, `r` (1–12), `strength`, `y` (flatten; null otherwise) | in your claim, ±8 m |
| `pave` | `mat`: `stone` \| `gravel` \| `planks` \| `dirt` \| `erase`, `x`, `z`, `r` (0.5–6) | 1 stone / wood per 8 m² |
| `ride` | `car`: the garage's id of the car the player drives (≤ 24 letters / digits / `_` `-`), `paint`: its colour as their garage has it (`#rrggbb`; `""` the car's own) — relayed to everyone as the `ride` event (`sid`, `car`, `paint`): every screen paints it alike; kept and told to newcomers | `bad paint` |
| `pond` | `x`, `z`, `r` (3–15), `depth` (0.5–3) | inside your claim; 4 each |
| `ping` | `n` | answered at once with `pong {n}` (the round trip) |
| `say` | `phrase` (0–11: the game's quick phrases, `frontend/src/net/phrases.ts`) | told to the others as `said` (`sid`, `phrase`) — with typed chat one every 2 s, three at once (`slow down`) |
| `kick` | `sid` | that player OUT: in a session of your own the HOST's word; in a public one your VOTE — more than half of the others, two at least, within 90 s (`vote` `{sid, by, votes, need}` told to all). Out: their socket closed `kicked from the session`, a `notice` to the rest, never let back into that room |
| `report` | `sid`, `why`: `name` \| `abuse` (what they said) \| `cheating` \| `griefing` | kept for whoever runs the server (`/v1/admin/reports`) with the reported player's last lines of chat; once a player about another in a session |
| `enter` | `event` | "I'M IN" (the events, below): your player stands in that event's start ring while its call is up — checked (within the ring + 6 m). A DROP RACE's offer ACCEPTED: from anywhere, while the offer is up and the grid has room (10) | `drive into the ring`, `the grid is full` |
| `call` | `kind`: `race` \| `climb` \| `king` \| `hide` \| `any` \| `drop` | THE HOST starts an event in a session of their own, two or more in (a public session calls its own); `drop` offers a drop race, from near where the room's players are | `only the host can start an event` |
| `wear` | `title` (a reward's id; `""`: none), `gear` | what you wear of what the events have earned you — each must be unlocked on your account; told to everyone as `look` | `that title isn't yours yet` |
| `seen` | `cells` (the survey's 64 m grid, row by row from the north-west: the cells just passed that the room hadn't) | THE CREW'S ONE SURVEY NOTE (below): taken within 400 m of your pose, kept, told to the others as `seen` (`sid`, `cells`) |
| `dent` | `px py pz` (in the car's own space), `dx dy dz` (the way it pushed), `dv` (m/s), `kind`: `crash` \| `shot` \| `repair` \| `land` (a hard landing: `px` the wheel 0–3, `dv` how fast it came down) \| `blast` (it went up) | a blow to the sender's car (the game's `CarDamage.hit` / `landing` / `explode`) or its repair, relayed as `dent` (`sid`, …): the others dent the car they draw of theirs the same way; kept for newcomers |
| `seat` | `to` (the player whose car; 0: out), `seat` (1 the front passenger's, 2 the back left, 3 the back right) | into another player's car as a PASSENGER (2026-11-28) — relayed as `seat` (`sid`, …): everyone draws them sat in it; a seat holds one (`that seat is taken`), not your own car, within 20 m of it; the car's player leaving or changing car puts everyone out of it (`seat` with `to` 0); told to newcomers. While sat their pose's kind is 5 (on a tower's ladder: 6 — the others play the ladder's clips) |
| `unlock` | `what` (0 a region unlocked — its tower climbed; 1 a place found), `id` (the region's or the place's) | FOUND TOGETHER (2026-11-28 — docs/PLAN_explore.md): relayed to the others as `unlock` (`sid`, `what`, `id`) — each game gives its own player the region or the place and pays them. Since 2026-11-30 the room KEEPS them (the crew's survey, below): news to the others only the first time, told to whoever joins after | `bad unlock` |
| `shove` | `to` (the player whose car), `dvx` `dvz` (m/s: the change of speed their car is owed, across the ground), `x` `z` (where the two met) | ANOTHER PLAYER'S CAR PUSHED (2026-12-11 — docs/PUSH.md): relayed to `to` ALONE as `shove` (`sid` the shover, the rest as sent) — if both are in the room, every number finite, ≤ 40 m/s, and the shover's last pose and the shoved one's each within 30 m of `x z`; else dropped without a word. Nothing kept: the struck game adds what its own physics has not felt (`Vehicle.shoved`). A client sends at most one every 120 ms a car it touches |
| `rope` | `state`: `none` \| `hand` \| `hooked`, `to` (the player whose car; 0: a fixed thing at `x y z`), `point` (0 front left, 1 front right, 2 the rear), `len` (m, ≤ 30: the line is 25), `reel` | your tow rope (the game's Winch.ts): relayed as `rope` (`sid`, …) — the others draw it and pull their car when it's on the end; one hook a point (`That hook point is taken`), not your own car, within the line's reach; a car's player leaving or changing car takes every hook off it; told to newcomers |
| `sky` | `hour` (0–24, or null: as it is), `weather`: `keep` \| `auto` \| `clear` \| `cloudy` \| `rain`, `wait` (a rest at camp: waited out — a clear spell, settled at once) | **the sky** below: the world's, changed for everyone, told to all as `sky`; `only the host can change the time and the weather` (a guest) |
| `arm` | `weapon` (`fists` `pistol` `ak47` `sniper`) | what's in your hands — kept here (your hits are checked against it), told to the others as `armed` (and to whoever joins later) |
| `shot` | `weapon`, `x y z`, `dx dy dz` | a shot left: relayed to the others as `shot` to draw; counted, at most its fire rate (a bucket of 2, one more every `fireTicks`) |
| `hit` | `sid` (the player hit), `weapon`, `zone` (`head` `body` `limb`), `dist` | **the fight** below |

Building, shaping and paving: the player within 40 m of their claim's edge. Taking things: within reach of them
(the trailer's own pose for `trailer`).

**Events** (server → client): `welcome` (you, the world, its whole state, your hands and trailer), `joined`,
`left`, `chat`, `tree_cut`, `tree_back`, `drop`, `drop_gone`, `node`, `node_back`, `inv` (yours), `claim`,
`claim_gone`, `stock`, `guard` `{claim, on}`, `raid` `{claim, owner, by, by_name, bag}`, `piece`, `piece_gone`,
`cells` `{claim, cells: [[i, j, cm]]}` (the 2 m grid's cell, its height change from the map's), `pave`, `pond`,
`pond_gone`, `ok`, `err`, `pong`, `ride`, `armed` `{sid, weapon}`, `shot` `{sid, weapon, x…dz}`,
`health` `{sid, hp, by, weapon, zone}`, `down` `{sid, by, by_name, weapon}`, `up` `{sid}`, `dent` `{sid, px…dv, kind}`, `sky` `{hour, weather, spell, left, cloud, rain, wet}`, `rope` `{sid, state, to, point, len, reel, x, y, z}`, `seat` `{sid, to, seat}`, `host` `{sid}` (THE HOST, GTA Online's: the world's owner while they're in it, else whoever has been in longest — told on joining and when it changes; only they may send `sky`), `notice` `{text}` (the server's word to the room: a restart on its way, a player put out), `vote`, `said`, `survey` `{side, runs, found, regions}`, `seen` `{sid, cells}`, `event` `{id, kind, phase, course, left, head, entrants, hider, why}`, `standing` `{id, left, rows: [{sid, score, state}]}`, `result` `{id, kind, rows: [{sid, name, place, score, pay}]}`, `look` `{sid, title, gear}`, `earned` `{items, played, wins}` (to the one player). The welcome's `world` carries its `visibility` (the session's kind).

**The events** (`events.rs` — docs/EVENTS.md, each event's spec in docs/events/*.md; the numbers and the courses are
`proto/events.json`, made by `node scripts/oth/events.mjs` in `frontend/` from the specs and the map, read by the game
too): a room runs one at a time — RACE TO THE TOWER, HILL CLIMB, KING OF THE HILL, HIDE & SEEK — through `call` (60 s:
the start ring is up; `enter` from inside it) → `count` (5 s) → `run` (the event's own judging, from everyone's poses;
`standing` once a second) → `done` (10 s: `result`) → `off`. A PUBLIC room calls its own: the first 2 minutes after it
first holds two players, then one every 8 minutes (± 1), never the kind that ran last; elsewhere the host's `call`.
Fewer than two in the ring when the call ends: `off`, `few`. The pay (◆, added by each player's own game): 40 to every
entrant who stays, 120 / 60 / 30 more to the places. **What they earn** (docs/events/REWARDS.md): every event played to
its end is counted on the player's ACCOUNT (`feats`: played, won, won of each kind, the titles and paints unlocked, the
title worn) — `GET /v1/me/rewards`, `PUT /v1/me/look` `{title, gear}` outside a session, `wear` in one.
**The DROP RACE** (docs/events/DROP.md — `kind` `drop`): its `call` is an OFFER (20 s) — `enter` from anywhere accepts;
the accepters go to the start grid (each game puts its car on its slot: its place in `entrants`) for `count` (3 + 5 s);
`run` through the course's boxes in order (judged from the poses: within its middle's reach, or across its line);
only who gets there is paid (300 / 100 / 50, 25 a finisher). On its own clock in a public room: the first 5 minutes after
the second player, then every 6–10 minutes, never within 2 minutes of another event. `feats.won` is five long (an
account kept before it, four long, is read padded).
`POST /v1/admin/event` `{world, in, drop, kind}` (the admin's): that room's next event — its next drop race's offer, with
`drop: true` — due in `in` seconds; `kind` (`race` … `convoy`, optional — the harness's `coopall.mjs`): of that kind.

**The crew's one survey note** (2026-11-30 — docs/MULTIPLAYER.md §12): what a room has explored TOGETHER is the room's
— the land (a bit a cell of the survey's grid: the 4 km box in 64 m cells, 64 × 64), the places found, the regions
surveyed (`world.rs Crew`; kept as the room's `crew` rows). A newcomer is told all of it right after the welcome
(`survey`: the cells as runs — so many unexplored, so many explored, … —, the places, the regions); after that `seen`
and `unlock` carry the news.

**A socket's sends are rate-limited** (`http.rs Limits`): poses 45 a second (a burst of 70 — the game sends 30), everything else 40 (a
burst of 80; the room itself answers `slow down` past 30) — what comes over is dropped at the socket, before the room's
queue; 200 dropped (the count drains at 20 a second) and the connection is let go: `too many messages`. A frame is
32 KB at most, read into 8 KB.

**The sky** (`sky.rs`, 2026-11-25): the hour and the weather are the world's. The server runs the very clock and
weather the game's `Atmosphere` runs — a daytime of 24 real minutes, the night 3× faster; spells of clear / cloudy /
rain of 3–7 minutes, the cloud, the rain and the wet easing between them — and tells everyone `sky` on joining, every
5 s (100 ticks) and at once when a spell begins or someone changes it (`sky` intent: a rest at camp, G / Shift + G).
Each game runs its own copy between, rolling no spell of its own, the hour eased to the server's word (jumped when
more than a quarter-hour off). Kept in memory only: a restarted server starts at 15:30, clear.

**The fight** (`weapons.rs`, by the numbers in `proto/weapons.json` — the specs' — docs/WEAPONS.md): each player has
100 health, kept here. A `hit` is taken only if both are on foot and the target is standing; the weapon is in the
shooter's hands; one of its `shot`s from the last 60 ticks is spent on it (no shot, no hit); the distance said is
within the gun's range and agrees with the two poses (± 3 m + 2 %). The damage is worked out here —
`damage × zone × max(floor, e^(−2·drag·dist))` — never taken from the client; fists don't hurt other players; everyone gets
`health`; at 0 `down`, and 100 ticks (5 s) later `up` (the player's game puts them back at their camp, else by their
car). The ammunition isn't checked (a magazine's rounds and reloads are the client's).
A player who leaves hurt or down and comes back within 10 minutes (a reload, a dropped line) comes back as they were
— told their own `health` / `down` after the welcome — not whole; the weapon in their hands starts as fists again.

**The guard**: a claim is guarded while its owner is inside it (within its radius + 2 m). With the world rule
`offline_guard`, also while they're offline (off by default: the user's rule — "if we are out they can steal").
Buildings are never taken or destroyed.

## Fast — the load test (2026-11-30: `cargo run --release --example load -- <addr> <rooms> <seconds> <hop %> <ramp s>`)

**2026-12-03: the poses 30 a second, flushed 60 a second** (`docs/MULTIPLAYER.md` §13): at 3 000 players a pose's way
through 11 / 36 ms (p50 / p99, was 31 / 51), the server 2.34 cores · 111 MB, a player ≤ 8.6 KB/s down on the wire,
202 Mbit/s for all. `RATE=20` and the server's `OVERHILL_FLUSHES=1` give the table below again (0.99 cores that day).

Rooms of TEN bots, put there as players are — each signs up, asks matchmaking for a public session and comes in by its
socket; each drives (poses 20 a second, all ten within 300 m of each other: everyone hears everyone at the full rate)
and pings once a second; 6 % of them a minute leave and come back through matchmaking. A minute measured, server and
bots on ONE laptop (a 10-core Apple-silicon MacBook, 16 GB — the bots take their share of it); `ulimit -n 20000` both
ends, the server with `OVERHILL_SIGNUPS_PER_MIN=1000000 OVERHILL_FINDS_PER_MIN=1000000` (the bots are one address):

| rooms | players | round trip p50 / p99 / max | a pose's way p50 / p99 / max | the server | on the wire, all players (≤) |
|---|---|---|---|---|---|
| 100 | 1 000 | 1 / 2 / 23 ms | 30 / 52 / 79 ms | 0.77 cores · 50 MB | 38 Mbit/s down, 11 up |
| 200 | 2 000 | 1 / 4 / 65 ms | 30 / 52 / 96 ms | 1.21 cores · 68 MB | 75 Mbit/s down, 21 up |
| 300 | 3 000 | 1 / 4 / 14 ms | 30 / 51 / 63 ms | 1.54 cores · 84 MB | 112 Mbit/s down, 32 up |

(The first runs that day read 1.25 / 2.17 / 2.49 cores and 174 / 316 / 462 MB: each socket kept the WebSocket library's
default 128 KB read buffer — 2 000 players' worth is 256 MB the server kept walking over. Read into 8 KB
(`http.rs`), the same runs take a third of the memory and half the CPU.)

A player gets all 20 poses frames a second: **3.94 KB/s down, 0.41 up** of payload — at most 4.8 / 1.36 KB/s on the
wire with each frame's WebSocket header and 40 B of TCP/IP (inside the 5 KB/s budget at 10 a room). A pose's way
through is the wait for its room's 50 ms tick (25 ms on average, 50 at worst) and almost nothing else: the server's own
measures (`/v1/status`) read a message's wait for its room p99 0.03–0.09 ms, a tick behind its 50 ms p99 2–3 ms, a
tick's work p99 0.09–0.26 ms. Matchmaking made exactly the rooms needed (100 / 200 / 300) with nobody told "full";
3 283 joins and 292 room hops in the 300-room run, none failed. **One process holds it** — a task a room, spread over
the cores by tokio: there is nothing to split over workers at this size. What it leaves to do: the same on the rented
4-core box for an hour (its cores are slower than the laptop's — the estimate stands at 1 000–2 000 players a box).

(2026-11-08, sixteen to a room: 256 players in 16 worlds — p50 1.2 ms, p99 2.4 ms, 0.5–0.6 of a core, 66 MB.) What
makes it so: binary frames (a pose 17 B, the rotation in 4), the server relaying the clients' bytes untouched, a frame
per player of only what changed and nothing when nothing did, far players at 5 Hz, TCP_NODELAY (no Nagle delay on
small frames), a socket's queued frames written then flushed once, mimalloc, LTO + one codegen unit, one task per
world (no locks in play), SQLite written behind in batched transactions.

**Storage — SQLite (WAL)**: one file, no server to run, transactions; its weak spot (slow single writes, each an fsync)
never shows — a world's changes are coalesced (the last write of a row in 250 ms wins) and committed together.
sled calls itself beta (its README: "use SQLite if reliability matters"), redb is newer still; Postgres earns its
keep only when worlds spread over several machines.

## The health page (2026-12-13 — `src/health.rs`, `src/health.html`)

`/health` — the box, the process, the requests, the network, SQLite and the rooms, live (Server-Sent Events), with
CPU / RAM / requests / p95 graphs over 1 h · 24 h · 7 d and warnings that need a sustained breach. The page holds no
figures: they come from `/api/health/{system,history,stream}`, behind
the admin token (`OVERHILL_ADMIN` — `Authorization: Bearer`, or the page's sign-in, which sets an HttpOnly cookie
holding a hash of it: it never opens `/v1/admin/*`). `/healthz` (liveness, `ok`) is for the deploy, on the loopback only.

**TWO PAGES ONLY from outside (2026-12-13 — the user: "only 2 urls")**: `/health` (the server) and `/monitor` (the
players), both behind the same sign-in; `/status`, `/readyz` and the split `/api/health/*` APIs removed, `/v1/status` and
`/healthz` kept in by Caddy. **`/monitor` — PLAYERS' GAMES** (`src/reports.rs`, `src/monitor.html`, `GET /api/monitor`):
each game posts `POST /v1/report` (the game's `net/report.ts` — plain-text JSON, no preflight, so from CrazyGames' frame
too; ≤ 8 KB, 120 a minute an address): at the title, a minute at a time in play, as the tab closes — frames (average,
1 % low, p99 frame time), the load's times, quality, renderer, GPU, browser / OS / device, screen, RAM, cores, solo /
co-op and the car, errors, the time zone and language → the COUNTRY (`src/tz.tab`, from tzdata; no address looked up or
kept). The newest 2 000 sessions in memory, written to `reports.json` beside the database a minute at most. The page:
now / 24 h tiles, countries / sites / renderers / qualities, every game (filters: playing now, CrazyGames, errors,
under 30 fps; a row opens its details), the co-op rooms, the players reported by others.

One task samples (5 s: `/proc` CPU, memory, disk I/O, network, sockets; 30 s: statvfs, the process walk, the
database's probe and its rowid counts, the services by their port); the result is one snapshot handed to every
dashboard. Requests are counted by a middleware per route PATTERN and method (atomics, a 40-bucket histogram each).
Under sustained CPU ≥ 90 % the sampling halves and skips the process walk and socket tables. History in memory
(~160 KB); on disk only with `OVERHILL_HEALTH_HISTORY=<file>` (the 1-minute and 5-minute rings, every 5 min).
Settings: `OVERHILL_HEALTH=off`, `_FAST`, `_SLOW` (s), `_SUSTAIN` (samples), `_SERVICES=name=host:port,…`,
`_LOGS=path,…`, `_WARN=cpu=80/95,ram=80/95,disk=80/95,steal=5/15,queue=70/90,errors=2/5,latency=50/200`. N/A where
there is nothing to show: the server has no physics or WebTransport; other users' processes (Caddy's) are hidden by
the service's sandbox (`ProtectProc=invisible`) — Caddy is checked on its port.

## Inside

- `world.rs` — a live world: its members, poses, things and rules (every intent's checks are here).
- `http.rs` — the HTTP routes and the WebSocket connection (its rate limits; an address's; the admin's pages) — and
  beside it the player's data channel (the poses over UDP, the fall back to the socket).
- `udp.rs` — THE POSES OVER UDP: the one UDP port, each datagram to its player (by its address, a new one by the ICE
  username in its first STUN check), a player's channel (`Link` — str0m, ICE-lite, pure-Rust crypto), the beats.
- `db.rs` — SQLite: players, saves, worlds, members; a world's things as rows `(world, kind, id) → JSON`, written
  behind by a thread (the last write of a row in 250 ms wins).
- `weapons.rs` — the weapons' numbers (`proto/weapons.json`), a hit's damage, each player's health and fire interval.
- `map.rs` — the ground (`height.bin`); `catalog.rs` — materials and costs; `proto.rs` — the poses (by hand);
  `wire.rs` — everything else, by `proto/wire.json`.
- `events.rs` — the events a room runs and what they earn (pure: `step` each tick with where everyone is → what to
  tell; its tests play whole events by moving players about).
- `stats.rs` — the server's own measures (the health page, the load test); `filter.rs` — names and chat read for the
  words a public game can't show; `status.html` — the health page.
- `examples/load.rs` — the load test; `examples/udpcost.rs` — a data channel's cost on the server (CPU a frame, memory
  a player); `tests/flow.rs` — players over real sockets (two build and raid; ten a room and
  rooms that close; ready for strangers: names, limits, a vote, a report, a ban, a flood, the backup, a draining
  stop); `tests/golden.rs` — the wire.
- `deploy/` — Caddy (wss), the systemd service, the settings, the deploy script.
