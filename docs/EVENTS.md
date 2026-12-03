# The events — drop-in games a public room runs (2026-11-30)

`docs/MULTIPLAYER.md` §11.2, built: in a public session the SERVER calls an event every few minutes — a marker on the
map and a ring on the ground; whoever drives into the ring is in. No fights, no trailers: a race up to a tower, a
climb up a peak, a hilltop to hold, one player to find. Each event has its own spec (`docs/events/*.md`), and — as the
weapons' — the numbers the game and the server use come OUT of the specs: every spec ends in a `json` block,
`node scripts/oth/events.mjs` (in `frontend/`) collects them with this file's block and the courses it lays on the map
into `proto/events.json`, which the server (`backend/src/events.rs`) and the game (`frontend/src/oth/Events.ts`) both
read. Every time is a whole number of the server's 20 Hz ticks.

| event | spec | how it's won |
|---|---|---|
| RACE TO THE TOWER | `events/RACE.md` | along the road through the checkpoints, out of the car, first up the ladder |
| HILL CLIMB | `events/CLIMB.md` | the highest ground reached on the peak in two minutes |
| KING OF THE HILL | `events/KING.md` | the longest alone in the hilltop's ring, in your car — push the others out |
| HIDE & SEEK | `events/HIDE.md` | one hides — off every map, their name only seen close; the rest find them |
| DROP RACE | `events/DROP.md` | OFFERED, not called: who accepts is brought to a start grid; first to a place through a box every ~125 m (2026-11-30) |
| CONVOY | `events/CONVOY.md` | one road to a place, driven TOGETHER: the most seconds within 40 m of another car, and there; the convoy that arrives whole paid more (2026-12-01) |

The DROP RACE is the odd one: it keeps **its own clock** (5 minutes after the second player, then every 6–10 minutes,
never within 2 minutes of another event), is **entered by accepting a card** (Y / a tap — no ring), its accepters are
**put on a grid** at the start, and **only who gets there is paid** (300 / 100 / 50, 25 a finisher). Its rules are its
spec's: what follows is the other five's, unless the spec says otherwise.

(FOG HUNT, the plan's fourth, needed the fog in the world, removed 2026-11-29. HIDE & SEEK stands in its place, and
CONVOY — the other one offered for it — was built beside it on 2026-12-01 as a fifth in the turn: taking either out is
`order` below.)

## The rules they share

**Who runs it.** The server: it picks the event and its course, keeps the clock, judges every position from the
players' own poses (the same poses everyone is drawn from) and says the result. A game only shows it — the marker, the
ring, the countdown, the standings, the card — and says "I'm in" when its player stands in the start ring.

**When.** In a PUBLIC session, by itself: the first event 2 minutes after the room first holds two players, then one
every 8 minutes (± 1) from the last one's end; never the kind that ran last. In a session of your own (invite-only,
friends) there are none unless the HOST calls one (the pause menu's ONLINE › SESSION › START AN EVENT). While the
server drains for a restart, none is called.

**Its phases** (the `event` message says which, and how many ticks are left):

| phase | ticks | |
|---|---|---|
| `call` | 1 200 (60 s) | the start ring is on the map and on the ground (14 m across its radius). In it, you're in — said by your game (`enter`), checked by the server (within the ring + 6 m). Everyone in the room in: it starts 3 s later, not at the minute's end |
| `count` | 100 (5 s) | 5 … 1 — the entrants' cars held on their brakes. Whoever has left the ring (+ 10 m) or the room is out |
| `run` | the event's own | the standings told once a second (`standing`) |
| `done` | 200 (10 s) | the result card (`result`): the places, each player's pay |
| `off` | | nothing running (`why`: `few` — fewer than two came; `left` — everyone went; `over`) |

**Fewer than two in the ring when the call ends: cancelled** (`off`, `few`) — the next is called 4 minutes on.

**Leaving.** A player who leaves the room mid-event drops out of it; the event goes on with whoever is left, and ends
when nobody is.

**The pay** (the user's open choice — taken as "everyone in it a share, and a bonus for the places"): every entrant
who stays to the end gets **40 ◆**; the places get **120 / 60 / 30 ◆** more — second place pays only when three or
more took part, third when four or more. The ◆ are the player's own purse (the game adds what the result says).

**Not shown at all** to a player who has SETTINGS › PLAY › CO-OP EVENTS off: no marker, no ring, no card, never
entered (default: on — an event only ever happens in a public session, or when a host calls one).

**What it costs.** The server: a few comparisons a tick for a room with an event on (`events.rs step`); nothing in a
room without. The wire: `event` on each phase change (≤ 30 B), `standing` once a second during the run (5 B + 7 B a
row), `result` once. The game: one ring drawn (`GroundRing`), a card of text, a mark projected — measured
(`MODE=event node scripts/harness/coopcost.mjs`: an event called, its start ring in view 30 m off, shown vs not —
uncapped 1080p, ABBA × 3): LOW 2.80 ms with, 2.94 without; ULTRA 4.25 with, 4.32 without — under what the runs
themselves vary by (± 0.5 ms a window): nothing that shows. With no event on, one comparison a frame.

**What they earn beside the ◆**: titles and paints, kept with the account — `docs/events/REWARDS.md`.

## What's built, and how it's checked (2026-11-30)

- **The server** (`backend/src/events.rs`, in the room's task — `world.rs events_step`): the phases, the four events'
  judging, the result and the pay, the account's record. `cargo test`: every event played whole by moving players
  about — called by itself in a public room of two, and never the same kind twice; in by the ring only; one alone
  cancelled; a race won in the order of arrival (and the checkpoints only in order, the deck 11 m up, 30 s for the
  rest after the winner); the highest ground wins a climb (a car "flying" counts as the ground under it); a king is
  alone in the ring, in a vehicle; hide & seek found, not found, out of bounds, the hider gone; a host's call through
  a room; what a win unlocks.
- **The game** (`frontend/src/oth/Events.ts`): the card (top right, under the co-op chip), the ring, the mark, the
  diamond on the map and the minimap, "I'm in" by itself in the ring, the count with the car held, the standings, the
  result card, the pay; hide & seek's hiding (`Remotes.hide`); SETTINGS › CO-OP › EVENTS; the pause menu's ONLINE ›
  SESSION › START AN EVENT (the host of a session of their own); GARAGE › RANGER (the titles), the events' paints in
  GARAGE › PAINT; a title over a name tag and in ONLINE.
- **`scripts/harness/coopevent.mjs`** — played in browsers, 69 of 69: the host calls a race, three drive into the
  ring ("you're in", the count 2.8 s after the last, the cars held), the race at three paces with the standings in
  that order, the fastest out at the tower and up the ladder by the real climb — first —, the second after, the third
  never: the result the order of arrival on every screen, 160 / 100 / 40 ◆ in their purses; what it earned said and in
  the server's record, the title worn from the pause menu's garage and seen on the others' screens; one alone
  cancelled at the minute's end; hide & seek (off the seekers' maps, the name gone, the seekers held 45 s, no tag in
  the head start, then found); a player who leaves mid-event drops out and the other plays on; a public room's own
  call, and a player with events off shown none of it and never entered.

## What's left

- **The courses, valley and OUTLAND** (2026-12-01): the roads' graph is the valley's trails and the outland's roads
  (`meta.outland.trails`, one network of 25 884 points), the ground the box's 2 m grid and the world's 8 m one out of it
  (`far.bin` — the server's `map.rs` reads it too now). The four kinds called in turn keep their starts in the box; the
  DROP RACE and the CONVOY go to the outland's places too (Skyfall Canyon, the Giant's Gate, the Shallows, the peaks'
  shoulders …) from starts anywhere in its play area — offered from the courses nearest the room, so a room out there
  gets one out there (`AT=4800,1500 coopdrop.mjs`: 47 of 47). Ridge Lookout has its race now (a start by its own low
  road: "dry" is clear of the lake, the ponds, the river and the streams, not "over the lake's level"). 8 races, 4
  climbs, 3 knolls, 3 hiding grounds, 59 drop courses, 36 convoys; proto/events.json 56 → 99 KB (~12 KB more gzipped).
  `node scripts/oth/events.mjs` again after a map bake that moves the trails or the ground, or a tower moved.
  **2026-12-03 — the four in the turn out there too**: the outland's ten towers are regions now (12-02), so each has
  its race and its hiding ground, and the outland has a climb and a knoll a region (searched coarser: 32 m and 12 m
  steps); the drop races go to its towers too. A kind in the turn runs on one of the **3 courses nearest the room's
  players' middle** (`rules.nearest` — the drop race's way; a host's call too): a room out there gets one out there.
  21 races, 13 climbs, 10 knolls, 15 hiding grounds, 84 drop courses, 52 convoys. (`events.mjs` read only the valley's
  five towers' shape and stopped at fifteen since 12-02; `--check` works again. HIDE's grounds by Ridge Lookout and
  Lookout Peak: `events/HIDE.md`.) `cargo test a_turn_event_runs_near_the_room`.
- **Not driven by people yet**: the harness sets cars down on the checkpoints; whether 170 m between them, 22 m
  across and four minutes are right at the wheel, on a phone, is for a play-test to say (the numbers are in the specs).
- **No spectating**: a player not in an event sees its card and its standings, nothing more.
- **ROOF RACKS and LIGHTS** (`REWARDS.md`): not built — models, a part a car.
- **CONVOY** (built 2026-12-01 — `events/CONVOY.md`): `cargo test` (`a_convoy_kept_together`, `a_convoy_strung_out`); `coopevent.mjs` part 5.
- **THE DROP RACE** (built 2026-11-30 — `events/DROP.md`, `docs/NEXT_races.md` Part 2): `cargo test` (`through_a_box`,
  `a_drop_race_is_offered_accepted_and_won`, `a_drop_race_keeps_its_own_clock`, `an_account_kept_before_the_drop_race`);
  `scripts/harness/coopdrop.mjs` in browsers; its gates' cost `MODE=drop coopcost.mjs` (under the noise).

```json
{
  "tickHz": 20,
  "firstTicks": 2400,
  "gapTicks": 9600,
  "gapJitterTicks": 1200,
  "retryTicks": 4800,
  "callTicks": 1200,
  "allInTicks": 60,
  "countTicks": 100,
  "resultTicks": 200,
  "standingTicks": 20,
  "minEntrants": 2,
  "startRadius": 14,
  "enterSlack": 6,
  "holdSlack": 10,
  "pay": { "part": 40, "places": [120, 60, 30] },
  "order": ["race", "climb", "king", "hide", "convoy"],
  "nearest": 3
}
```
