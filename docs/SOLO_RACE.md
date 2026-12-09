# The solo time race

The user (2026-12-06): *"in coop we have events and random times right, like in gta san andreas we will get a random
mission in solo mode where u will get a notification accept/reject. if accept u will see a marker on map and a time so
u need to reach there within it. and u will get a reward. but in coop we will have multiple events."*

This is **solo play only**. Co-op has the room's events (`docs/EVENTS.md`). The code is in `frontend/src/oth/SoloRace.ts`
and is hooked into `main.ts` (the frame, the map's marks, the GPS).

## How it plays

- **The offer.** Now and then while you drive, the event card shows at the top right, for example:
  **TIME RACE · to Copper Mine · 1.9 km**, *"+250 ◆ if you're there in 3:25 — accept?"*, with Accept and Decline. Y or
  a tap accepts. N or ✕ declines. Left unanswered, it goes after 20 s. Declining costs nothing.
- **When.** The first offer comes ~2 min into the game, then 4–7 min after the last one ended. The wait only counts
  down while one could be offered: driving your car, with nothing else on (not the tour, a menu, the map, the garage,
  a ladder or the plane).
- **Accepted.** The clock starts at once ("go"). The place becomes the GPS's waypoint, a diamond on the map and the
  minimap, a ring on the ground and a mark on the screen. The card counts down, and "hurry up" plays at 15 s left. The
  clock is game time, so it stops in the pause menu.
- **There in time** (within 18 m of the place's road point): **MADE IT! +250 ◆ · 0:14 to spare**, the pay goes into
  the purse, and the announcer says "objective achieved". **Out of time**: **RACE FAILED!** in red, as San Andreas'
  MISSION FAILED! (2026-12-09), with how far short you were by the road ("Out of time · 1.5 km short of Old Sawmill"),
  and no pay. Either way the GPS goes back to the objective's waypoint.
- **While it runs** the card's "to go" is the GPS's road still to drive, the same road the time allowed was reckoned
  on (2026-12-09 — it was the straight line, which fell short of the road and jumped about). The clock is real time
  (a frame's step is capped at 0.1 s, so only under 10 fps does it run slow, in the player's favour).
- Going into co-op or back to the title calls it off quietly.

## The numbers

- **The places**: every place a drop race goes to (`proto/events.json` `courses.drop`), in the valley, the outland and
  on the island. The target is that course's finish, the road's point nearest the place.
- **Which one**: a place 600 m – 1.8 km away as the crow flies, with 0.8 – 2.6 km of road to it, never the last one
  offered. It also skips any route the GPS averages under 29 km/h on, so no rock crawls. (Lookout Peak's last 400 m are
  a crawl at 9 km/h: its "race" was 8 minutes at walking pace, and the autopilot ran out of time on it.)
- **LONG RACES** (2026-12-09 — the user: "sometimes randomly make long races, like 3 min or 5 min"): one offer in
  three, at random, looks for a long one first: a place 1.2 – 3 km away as the crow flies with 2 – 3.4 km of road,
  whose time allowed comes to **3 – 5 minutes**. Ten places are tried, one route a frame. The card and the title say
  **LONG RACE**. If none fits from where you are (4 of 9 spots round the map had one), a short one is offered instead.
  From the start: Falls Road Garage, 2.8 km, 4:50, +320 ◆.
- **The time allowed**: the GPS's own estimate for the route from where you are when it's offered (40 km/h on tracks,
  slower on rough ones and off-road legs — `Nav.ts`) plus 30 s, rounded up to the next 5 s.
- **The pay**: 100 ◆ plus 80 a km of that route, to the nearest 10 (1.3 km pays 210, 1.9 km pays 250). For comparison,
  a tower pays 250 and a place 60 (`journal.ts REWARD`).

## Its cost

Picking a place plans one route a frame, up to five tries, once every few minutes. Measured: a median of 7 ms and a
worst of 15 ms per route on the laptop, and a median of 18 ms and a worst of 31 ms with the CPU throttled ×4 (a phone
stand-in). Planning all five in one frame was up to 129 ms at ×4, which is why it is spread over frames. While a race
runs, each frame costs one point projected and the ground ring. Nothing is drawn while none is on.

## Checked

`scripts/harness/solorace.mjs` (needs a dev server, `PORT`) covers:
- the offer coming by itself, with its card;
- N declining;
- Y accepting: the clock, the GPS's waypoint, the map's diamond, the mark;
- the pause menu stopping the clock;
- **driven there by the autopilot in time**: Fork Lookout 1.3 km with 12 s to spare, and Copper Mine 1.9 km with 14 s;
- running out of time with no pay, and an offer lapsing;
- no page errors.

`?solorace=0` turns it off (for other harnesses). `__oth.soloRace.offer()` offers one at once.
