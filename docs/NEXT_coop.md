# NEXT — co-op (the hand-off, 2026-11-30)

The plan agreed on 2026-11-29 is `MULTIPLAYER.md` §11 ("Valley Rangers": ten a room, many rooms; explore together;
drop-in events — no fights, no trailers). This is where co-op stands, what to build next **in order**, what each step
is checked with, and what's still the user's to decide. Read `MULTIPLAYER.md` §7–§11 and `backend/README.md` first.

## What there is now (built, tested)

- **The server** (`backend/`, Rust: axum + WebSocket, SQLite): accounts, worlds, the wire (`proto/wire.json` — the one
  schema both sides read; `cargo test --test golden`, `npm run test:wire`), the sky's hour and weather (`sky.rs`), the
  cars' damage, the tow rope, passengers, the repair kit for a friend (`fix`), claims / gathering / building (co-op
  worlds only).
- **Sessions as GTA Online's** (`MULTIPLAYER.md` §10): find a public session (the fullest open one — `http.rs
  find_public`), invite-only, closed friends, solo; one player a tab; PASSENGERS by the doors (`Seats.ts`); reconnecting
  by itself; the pause menu's ONLINE.
- **Measured**: 256 players in 16 worlds on the laptop — 0.5–0.6 of a core, 66 MB, 4.7 KB/s a player (§7).
- **Tests**: `coopsession.mjs` (sessions, 6 players' cars, passengers, ONLINE, reconnect — at 10 the laptop's GPU runs
  out of memory for ten whole games: the machine, not the game), `coopfix.mjs` (a friend's kit), `skysync.mjs`,
  `towtest.mjs`, `cargo test`.
- **Off for now**: weapons and fights (`features.ts`), the trailer, the fog in the world (removed 2026-11-29 at the
  user's word — the map's fog stays).

## The order

### 1 · Ten a room, rooms that come and go
- `world.rs Rules::default().max_players` 16 → **10**; `http.rs` clamp 1…10; a public room nobody's in for **2 min** is
  closed (not listed to `find_public`; its row kept for the stats, or dropped — decide with 2);
- the client: ONLINE shows `n / 10`; "the session is full" said plainly when a code's room is full.
- **Checked**: `cargo test` (a new test: the 11th to a public room gets a new one; an empty room gone after 2 min —
  the clock injected), `coopsession.mjs` (`N=6` in browsers; the 10 by bots — next step).

### 2 · The load test before a server is bought
- `backend/examples/load.rs`: **100 / 200 / 300 rooms of 10 bots** (driving poses 20 Hz, a ping a second, joins and
  leaves through the run) — CPU, memory, the p99 of a pose's way through, bandwidth in and out; on the laptop, then on
  a rented 4-core box for an hour.
- **Decide from it**: the box (the estimate: 4 cores / 8 GB ≈ 1 000–2 000 players, ~75 Mbit/s at 2 000), and whether
  one process holds it or the rooms are split over workers.

### 3 · Ready for strangers
- **wss** behind Caddy (TLS), the server restarted on a crash (systemd), a **health page** (rooms, players, p99), a
  **draining restart** (no new joins, the rooms finish, then the new build), the SQLite **backed up nightly**;
- **names filtered**, sends **rate-limited** (poses, chat, asks), **kick and report** (the host / a vote);
- **CrazyGames**: the SDK's invite link (`SDK.game.inviteLink` / `showInviteButton`, read back at start — `platform.ts`
  is where the SDK lives), its `disableChat` setting obeyed (no chat UI when set), `gameplayStart/Stop` already wired;
- the client's server address from the build's config (today `/v1` same-origin — the CrazyGames build needs the
  server's own address).
- **Checked**: a stranger's tab on another machine through wss; a flood of sends cut off; a restart mid-game rejoined.

### 4 · Explore together — the crew's one survey note (§11.1)
- the explored cells on the wire (a region's bitset, sent as deltas — `Survey.ts` keeps the cells; the server keeps
  the room's union) — places found are shared already (`found` on the wire);
- a region's notes done for one = done for all; a tower climbed reveals the region for **everyone**: the full 3D reveal
  for those within ~400 m, the map's burn and a short card for the rest (`regions.reveal`, the map's `revealRegion`);
- every player in the room paid the region's ◆ (as solo).
- **Checked**: a new `coopsurvey.mjs` — two tabs, one drives a region's land, the other's note fills; one climbs, both
  unlock; a late joiner gets the room's state.

### 5 · Events — drop-in, ~every 8 min in a public room, ~3 min each (§11.2)
The SERVER runs them (a scheduler a room: the next event, its start ring, its clock, its results); the client shows a
map marker and a ring, a countdown, the standings, the result card. Joined by driving into the start ring.
1. **RACE TO THE TOWER** — checkpoints to a tower, the first up the ladder wins;
2. **HILL CLIMB** — the highest point reached on a peak in 2 min;
3. **KING OF THE HILL** — hold a hilltop ring the longest (push with your car — the cars' contact is on the wire);
4. ~~FOG HUNT~~ — it needed the fog in the world, which is gone. **Replace with** (the user to choose):
   **HIDE & SEEK** — the hider off every minimap and map, their name tag only within 30 m; the seekers find them by
   sight; or **CONVOY** — the room drives a route together, scored on staying within a gap of each other.
- Rewards: ◆, then the cosmetics (6).
- **Checked**: a `coopevent.mjs` — 3 tabs join a race, the order of arrival is the result; an event with one player
  in it is cancelled; a player who leaves mid-event drops out of it.

### 6 · What the events pay
Paints, roof racks, lights, **ranger titles** by your name (ONLINE and the name tag); kept with the account (the
server's, not localStorage).

## Budgets (the players are on Chromebooks and phones — `docs/PLAN_perf_drive.md`)
- every other car drawn costs the phone: `scripts/harness/coopcost.mjs` per car at CPU ×4 — 9 others must stay inside
  the phone's frame (today driving alone is ~44 ms a frame at CPU ×4: the draws first, §7 of the perf plan);
- the wire: ≤ 5 KB/s a player down at 10 a room;
- no new per-frame work for a remote car beyond its pose and its draw.

## Still the user's to decide
1. **The event money**: everyone in it a share + the winner's bonus, or the winner most;
2. **The first server's region**: India, Europe or the US (where the players are — CrazyGames' audience is world-wide);
3. **FOG HUNT's replacement**: hide & seek, convoy, or something else;
4. **Chat**: none, quick phrases only (safest for CrazyGames' young players), or typed and filtered.
