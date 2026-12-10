# The daily crate — the rules (2026-12-04)

The user, 2026-12-04: *"a crate that will give 200 … it will reappear every day, and in coop in each room with 4 people
only one can get it, and if a user got it then he can't get that in his solo world, but others who did not get the crate
can get it from solo mode — keep this crate rule as an md file for future use."*

The crate stands on **the lake's island** (`frontend/src/oth/isle.ts`, its numbers in `isles.json`, its ground in
`isleGrid.ts`), by the door of the woodsman's hut in the valley below Lookout Peak: green, an amber band, a lamp on a post
beside it. Drive or walk up to it (within `reach`, 3.2 m) and it opens: **+200 ◆**.

## The island (2026-12-04; its ground from the user's heightmap since 2026-12-05)

- **ITS GROUND IS THE USER'S HEIGHTMAP** (2026-12-05 — the user: *"our island is not looking good … make the terrain like
  this in the heightmap. also put all green and rocky texture/shader. now the green has a bit golden, we dont need
  that"* — a grey render of an island and an illustrated map of it: Lookout Peak and its watchtower, the woodsman's
  settlement, Misty Hollow, a river on the east, a Y of dirt roads, rocky coasts, green conifers). The render is
  `frontend/scripts/oth/isle_heightmap.png` (`docs/ASSETS.md`); `node scripts/oth/isleheight.mjs` (in `frontend/`) bakes
  it OFFLINE into `src/oth/isleGrid.ts` (generated — never edit it): the picture read in headless Chrome, softened,
  UN-TILTED from its oblique view into a plan, scaled to the island (the top `TOP`, 37 m), 2 m cells on the world's
  own grid (heights u16, the signed distance to the water u8 — 244 × 194 cells, 194 kB in the source, 9.4 ha of
  land). Then, from `isles.json`'s design:
  - **THE RIVER** (the Winding Pass): a least-cost channel 243 m long down the east, cut 0.8 m under the lake's level
    and filled with the lake's own water (the mask's wet channel); it cuts the rocky EAST RIDGE off the rest.
  - **THE ROADS**: A* over the ground (16 headings, a turn limit), smoothed, NO BEND UNDER 13 m (a car rolled at a
    junction's kink at 40 km/h), graded to ≤ 12 % and the beds cut or filled (≤ 1.3 m) — the SPUR from the bridge's
    landing, the EAST road past the hut to the hollow, the MIDDLE valley north, the WEST loop back to it (the Y and the
    loop of the picture); and **THE CLIMB** up Lookout Peak: traced along the contours round the peak (~11 %, bends ≥
    11 m, ≤ 12 m cut into its face) onto its flat PLATE, 36 m over the lake, 17 m in radius.
  - **PADS** levelled: the hut's at the road bed's height (5.4 m — a pad below the road left a bank that rolled a car),
    the wreck's.
  - Every slope clamped to ≤ 50° (the steepest 47.5° — nothing stretched).
  At load `mapPrep.isleGround` stamps the grid (raising only), the broken bridge and the roads (the outland's trails).
  The old island's ring road, three small hills and bumps are gone; nothing off the island moved.
- **ALL GREEN AND ROCKY**: the mask's dryness 0 over the whole island (no golden straw); the terrain's own rock where
  it's steep (from ~33°, a noise breaking its edge, a band along the shore) — no rock models.
- **ITS WOODS**: spruce and oak only (`isle.ts isleTrees`, ~3 in 4 spruce, more up the slopes) — no larch, birch or
  aspen (the valley's autumn gold kept off the island); stands on a jittered 8 m grid (hashed), off the beach, the roads
  (half width + 4 m), the plate, rock and steep ground and the kit.
- **The kit** (`IsleBuild.ts`): the hut on its pad, a wreck, a dock, a boat, dead trees, flower clumps; a Wardens'
  **watchtower** on the plate (`Wardens.ts`, `isles.json tower`).
- **The hill point**: a co-op KING OF THE HILL course on the plate, **"Island Lookout"** (`docs/events/KING.md` — not
  "Lookout Peak": that's a valley region's name); a room at the bays called to king of the hill plays it (`rules.here`,
  `docs/EVENTS.md`).
- **The island's race** (2026-12-06): a co-op DROP RACE, "Island Lookout", from the spur up to the same plate, round
  the island's roads (`docs/events/DROP.md`, "The island's race").
- **Its cost**: see `docs/PERF.md`'s log (2026-12-05).

## The rules

| # | rule |
|---|---|
| 1 | **A day** is the calendar day in **UTC** (`floor(ms / 86 400 000)`, days since 1970). The same for every player, solo and co-op, and for the server. A new crate at 00:00 UTC (05:30 in India). |
| 2 | **Solo:** the crate is there every day until **this player** has taken it, in solo or in any co-op room. Then it's gone from their world until tomorrow. |
| 3 | **Co-op:** one crate a **room** a day. The first player in the room to reach it takes it; it's gone for **everyone** in the room (its taker named on the others' screens: "*Asha opened today's crate on the island*"). Someone joining later that day sees it gone. |
| 4 | **One a player a day, everywhere.** Whoever took today's crate (solo or in any room) can't take it again that day: in another room it's still there for the others in that room (rule 3), but it doesn't open for them ("*You've had today's crate — it's back tomorrow*"); in their solo world it isn't there. |
| 5 | Taking it in a room **counts for the taker's solo world** (rule 2): their crate is gone there too. The **other players** in the room, who didn't take it, still have theirs in their own solo worlds. |
| 6 | A NEW GAME doesn't give today's crate back: what was taken is kept apart from the journey. |
| 7 | It pays **`coins`** (200 ◆) into the journal, as a tower or a survey note does. |

## Who decides

- **Co-op — the server** (`backend/src/world.rs`, `take_crate`). The client asks with the intent `crate {day}` (wire 108);
  the server refuses if:
  - the day isn't the server's today ("a new day — the crate's there again");
  - the room's crate is already taken today ("*name* has already opened today's crate");
  - the asker's last pose is more than `poseReach` (40 m) from the crate ("too far from the crate");
  - the asker (their player id) already had today's crate in any room ("you've had today's crate").

  On a yes it tells the whole room with the event `crate {sid, day, name}` (wire 81); a player who joins later is sent
  it on joining. Which room took today's crate lives on the room (`World.crate_took`). Who had it lives in one book shared
  by every room (`Hub.crates`: player id → day; older days dropped as it's written).
- **Solo — the game** (`frontend/src/oth/dailyCrate.ts`). What this player has taken is the day kept in localStorage
  under `overhill.crate.v1`, outside the journey's save. It's written on a solo take and on our own co-op take (the
  `crate` event with our sid). `?save=0` (a test drive) neither reads nor writes it; the page keeps its own.
- **Its spot and pay:** `proto/crate.json` (x, z, rot, coins, reach, poseReach). The game and the server read the same
  file. Move it there; the island's builder (`IsleBuild.ts`) puts the crate and its lamp where the file says.

## What it doesn't guard (yet)

- **The server's book is in memory.** A server restart forgets who had today's crate (each room's taker too). A player
  could take a second one that day after a restart. It's to be kept with the saves when they move to the server
  (`backend/README.md`, the save API).
- **A solo take is known only to that browser.** The server never hears of it, so a player who took it solo is stopped
  in co-op by their own game (rule 4), not by the server. Another browser or device, or cleared site data, is a new
  player as far as solo goes (as the journey is). When the saves move to the server, the solo take should be sent with
  them so the server's book has it too.
- **The day is the device's clock in solo.** Set the clock forward and the crate is back. Co-op checks the server's day.

## Changing it

- **Pay or place:** `proto/crate.json`, then `cargo test` (the server reads it at build: `include_str!`).
- **The rules:** the server's `take_crate` and its test `the_daily_crate_one_a_room_one_a_player` (`cargo test`), the
  game's `DailyCrate.state()` / `update()`; then the harnesses below.
- **The wire:** `proto/wire.json` (`crate` event 81, intent 108), `cargo test --test golden`, `npm run test:wire`.

## The checks

- `frontend/scripts/harness/coopcrate.mjs`: the rules end to end. Three players in three browsers:
  - a room of two: Asha takes it (+200); it's gone on Ravi's screen and he's told who took it; at the crate Ravi gets
    nothing, and the server refuses him if asked straight; Meera joins later and sees it gone;
  - Asha in a second room the same day: the crate is there for that room, but it won't open for her, and the server
    refuses her;
  - solo: Asha's crate is gone, Ravi's is there and he takes it.

  Needs the server (`cd backend && cargo run`) and the dev server.
- `frontend/scripts/harness/isletest.mjs`: a bot drives from the start's bay over the broken bridge, the spur and the east
  road to the crate (+200, gone after, not paid twice), on along the east road and up the climb onto Lookout Peak's
  plate, into the king ring at the course's height; turns round on the plate at a walk, comes down and drives every
  other road (the east road back, the middle valley, the west loop) — by the roads only. It checks the car is never in
  the lake, never rolled, and no frame is over 50 ms (`PHONE=1`: a phone's CPU, 70 ms; run it on a production preview).
- `frontend/scripts/harness/coophill.mjs`: three in a room at the bays call king of the hill — Island Lookout on
  every screen; king alone, contested, the winner paid.

## The crates by the roads (2026-12-10)

The user: *"add crates at random places that will give some money — 20, max 60 — but make the crate look like a crate,
not like the one we have now; when we reach near, like in a 4 metre radius, show a button above the crate: on PC a key
on the keyboard or the mouse gives it, on mobile just tap the button on the screen"*. Not the daily crate above — small
finds, `src/oth/Crates.ts`, `?crates=0` the A/B.

- **The crate** (`Kit.lootCrate`): pale-brown boards with dark gaps over a dark inside, a dark frame (corner posts, rails
  top and bottom), a diagonal brace on each long side, a cleat and a rope handle each end, a five-board lid under two
  battens, two skids, an amber ◆ on the lid and the front (lit a little at night), an AMBER PENNANT on a pole at its
  back corner — seen over the dry grass from the road. 698 triangles; nothing in one plane, nothing inside out (checked
  in `cratecheck.mjs`). The island's DAILY crate is the same crate now, half as big again, its lamp kept.
- **Where**: a place every ~800 m along every valley track and outland road, a side of it each; each UTC day a hashed
  55 % of them hold one — 111 today (25 in the valley, 86 out in the outland), different tomorrow, the same for every
  player that day. Its exact spot is settled at 150 m (5–12 m off the track's edge, dry, not steep, off every way,
  clear of trunks, boulders and buildings) and looked at again at 55 m (the small props' boxes: no crate in a woodpile);
  nowhere good: none there today.
- **What**: ◆ 20–60 in fives, hashed from the day and the place.
- **How**: within 4 m (the car's middle or you on foot, 4 m of height) a button over it — `E  OPEN CRATE`; E, a left
  click on the view, or a click / tap on the button. A phone: a bigger button, no key. E opens a crate before the
  winch's pointer (it waits while one is in reach). Paid, a puff of dust, the crate and its box gone.
- **Kept**: `overhill.crates.v1` — the day and the places taken (a new page the same day: still gone); a NEW GAME erases
  it. Co-op: each player their own; nothing on the wire.
- **The cost**: one geometry and one material for all; a mesh (and a small box in the physics) only within 260 m — a
  draw when one is in view; the list looked through 4 times a second (0.002 ms), 0.0004 ms a frame otherwise; a spot
  settled once, 2–5 ms (once every ~800 m of driving). The GPU's draw of one 700-triangle mesh was not A/B-measured.
- **The check**: `scripts/harness/cratecheck.mjs` (today's crates, where one stands, 12 m no button / 3 m the button, E,
  a click, a phone's tap, kept the same day, the model's rules, the cost, shots near / from the car / at night).

## Every day, also while playing (2026-12-10, latest — the user: "make sure crates respawn every day")
The crates were planned once, when the game loaded: a game left open past UTC midnight kept yesterday's. Now
`Crates.newDay` (looked at every 30 s) puts them away, plans today's (another ~111, other places and ◆), clears what
was taken, saves the new day and says "A new day — fresh crates by the roads". Each crate carries the garage's yellow
circle (`Marker.ts`, r = its 4 m reach). `cratecheck.mjs` step 7b turns the clock a day on (`crates.today`).
