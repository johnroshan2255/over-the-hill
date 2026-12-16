# Drop race

The user (2026-11-30): *"in co-op we need some random drop-offs — we can accept a race, like go to that place, the
winner gets some money. Only if they accept can they participate, and it shows a sign like a box every 100 or 150 m,
like in racing games."*

Every few minutes the room is **offered a race to a place**: a card for everyone in the session —

> **DROP RACE · to Heron Ridge Tower · 1.4 km · winner 300 ◆** · [Y] accept · [N] decline · 0:20

— and **only those who accept race**. Nobody is pulled in; ignoring it, or declining, closes the card and changes
nothing. The accepters are **brought to the start** (GTA Online's way: a fade, and the car is on a grid behind the
start line — no one is too far to take part), a count, and then **to that place along the road, through a box every
100–150 m**. The first there wins the money.

How it differs from the other events (`docs/EVENTS.md`):
- **Entry:** you accept a card. There is no ring to drive into.
- **Where:** to any of the valley's places, on any road, instead of a survey tower.
- **The marks:** a box gate across the road every ~125 m, instead of a ring every 170 m.
- **The pay:** only those who get there are paid, and the winner most.
- **When:** it keeps its own clock, apart from the other four.

## The real thing

A point-to-point stage, as a rally's, on the valley's dirt roads: 40–60 km/h on the straights, 20–30 on the hairpins.
A kilometre and a half of road takes a good driver **about three and a half minutes** (since 2026-12-14 the cars are held to 55–90 km/h — frontend/src/gameplay/vehicle/speed.ts). The limit is the course's length at 5 m/s
(18 km/h, a careful drive) plus a minute, so nobody who keeps going is cut off.

## The boxes

**Why ~125 m.** On these roads at racing pace that is one every 8–10 s: always the next one in sight, never a
stretch with nothing to aim at. The user asked for "every 100 or 150 m". The boxes are **closer on bends** (100 m
when the road turns more than 30° in the 30 m after), **farther on the straights** (125 m), never past 150 m, and none
within 60 m of the finish.

- **The shape.** A tall open box gate standing across the road: the road's width plus 2 m wide (7.6 m), 6 m tall,
  1.2 m deep. It is eight thin bars (its edges) glowing in the UI's amber, with an arrow on its top bar pointing to the
  next box. It has no faces, so the road shows through it.
- **Shown.** The next box is bright, the one after faint, the rest hidden. **The finish** stands at the road's point
  nearest the place: white, chequered across its top.
- **Passing one.** Drive through its gate. The server judges it from your poses, as it judges RACE's checkpoints:
  within **the road's half-width + 4 m** (6.8 m) of its centre, or crossing its line between two poses within that
  much of its middle. That is wide enough for a car sliding through on the gravel, too narrow to skip one off the
  road. They are taken **in order**: a box missed stays the next until it is passed. The GPS's line and the mark turn
  back to it, and the card says so. **Your own way only** (2026-12-16): driving or on foot — riding through a box as
  a passenger in another's car, or flying through it, passes nothing (`events.rs by_own_way`).
- **Passed.** The gate flashes and goes, a short chime, and the card counts `box n / m`.

## The places, the courses

The **places** are the valley's own: the five survey towers, the four repair shops, and the map's places inside the
box (the falls, the meadow, the views, the cabins, the shack, the sawmill, the mine, the fallen star).

The **courses** are laid ahead by `scripts/oth/events.mjs`, as RACE's are. For each place, from the road point nearest
it back along the road network, the shortest way, it takes up to two starts **900 m to 2.5 km of road** off, from
different sides. Each course is checked there:
- every box stands on a road;
- **the grid** is level enough for ten cars: five rows, 7 m apart, two cars a row (±1.7 m off the road's middle), on
  the first 40 m of the way, facing along it;
- the start line stands 40 m into the way, in front of the grid.

They go into `proto/events.json` (`courses.drop`): each one's place, length, start line, boxes `[x, z, dx, dz]` (the
way through, as a unit vector), the grid's ten slots `[x, z, heading]`, and its limit in ticks.

**THE ISLAND'S RACE** (2026-12-06 — the user: *"in coop we have race right so make sure to add island as well"*): one
more course, **"Island Lookout"**, 1.03 km and 9 boxes, laid from the island's own roads (`isleGrid.ts ISLE_ROADS`).
The island is raised at load, so its ground is missing from the bins the generator reads. The grid is on the spur by
the broken bridge's island end. The course runs south down the middle road, round the west loop back north, through
the Y (a ~130° junction hairpin there), along the east road and up the climb to LOOKOUT PEAK's plate. Its start is
~120 m from the bays, so a room there is offered it among its five nearest. It does not start from the shore road
over the bridge: that line stood ~10 m before a right angle onto the narrow deck, and a bot at race pace hit the
rail into the lake. The accepters are brought to the grid anyway. It was driven whole by a bot through all 9 boxes
to the finish (~133 s against its 174 s limit) and played by three browsers in `coopdrop.mjs`'s steps.

**The server picks** among the five courses whose start is nearest the room's players' middle (so the trip to the
start is a short fade), never the course it ran last.

## The phases

| phase | how long | what happens |
|---|---|---|
| `call` — the OFFER | 20 s (`offerTicks`) | The card for everyone with CO-OP EVENTS on. **Y** or a tap accepts (the `enter` intent: no ring), **N** or ✕ declines (only the game knows: the card goes). The card shows who has accepted, n / 10. Everyone in the room accepted: it goes 3 s later. |
| `count` — to the grid | 3 s + 5 s | Each accepter's car is **put on its slot**: your place in the event's list of entrants. Behind a fade, the car keeps its damage and paint. A player on foot or on the bike is put in the car, and what was hitched is left; since 2026-12-16 A PASSENGER in another's car too (Y accepts from a seat — the offer's Y before "may I drive?" — out of the seat at once, told to the car's driver; aboard a plane, no: "land first"). 3 s to settle (`gatherTicks`), then 5 … 1 with the car held on its brakes (`car.held`, as the other events' count). |
| `run` | the course's limit | Through the boxes in order. The standings are told once a second (`standing`: boxes passed, and how near the next). |
| `done` | 10 s | The result card: the places, the times, the pay. |

- **Fewer than two accept: no race** (`off`, `few`). The next event — of any kind — comes 12–20 minutes later.
- **Leaving the room** mid-race drops you out. The race goes on for the rest.
- **It ends** when everyone in it has finished, **45 s after the winner** (`endAfterFirstTicks`), or at the course's
  limit.

**When** (2026-12-12 — the user: "events start too soon, like 1 min each break … it must come randomly"). Since then
ONE CLOCK runs every event of a public room, the drop race one of the kinds it draws (never the kind run last): the
first at random **6–10 minutes** after the room first holds two players (`firstTicks` + up to `firstSpreadTicks`),
then at random **12–20 minutes after the last one ended** — run, or called to nobody (`gapTicks` ± `gapJitterTicks`,
docs/EVENTS.md). Never two at once: nothing is offered while one is on. (Before: its own clock, every 6–10 minutes,
only 2 minutes apart from the others' — which came every 8 and 4 minutes after a call nobody came to.)
In a session of one's own, only the HOST offers one (ONLINE › START AN EVENT › DROP RACE).

## The pay

**Taken for now** (the user's to change — `docs/NEXT_races.md`): **the winner 300 ◆**; **2nd 100 ◆** when three or
more raced; **3rd 50 ◆** when four or more; **every other finisher 25 ◆**. Who doesn't get there is paid nothing:
it's a race to a place, and getting there is what pays.

**Why 300.** The other events pay 40 ◆ for taking part and 120 / 60 / 30 for the places: a win there is 160 ◆. A drop
race has to be chosen, and is the room's longest event, so it pays about twice a win elsewhere. A survey note pays
200–600 ◆ (`PLAN_explore.md`), and a repair 60–250. 300 is a good fortnight's fuel, not a new car.

"Winner takes all" is two numbers below: `pay` [300, 0, 0] and `finishPay` 0.

## What it earns beside the ◆

It is an event like the others for the account (`docs/events/REWARDS.md`): played and won are counted, a win counts
toward the titles that need wins, and **Courier** is the title for a drop race won. **Valley Ranger** ("one of each
won") stays the four original kinds: a fifth would take it from those who have it.

```json
{
  "id": "drop", "name": "Drop race",
  "offerTicks": 400, "gatherTicks": 60, "endAfterFirstTicks": 900,
  "boxEvery": 125, "boxMin": 100, "boxMax": 150, "bendDeg": 30, "finishClear": 60, "passSlack": 4,
  "gateWidth": 7.6, "gateHeight": 6, "gateDepth": 1.2,
  "pay": [300, 100, 50], "finishPay": 25,
  "courseMin": 900, "courseMax": 2500, "speedForLimit": 5, "limitSlackTicks": 1200,
  "gridRows": 5, "gridGap": 7, "gridSide": 1.7, "gridRun": 40, "nearest": 5
}
```
