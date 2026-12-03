# Hide & seek

One of those in the ring is picked to HIDE; the rest SEEK. The hider gets 45 seconds to get away — car, then on foot,
any way — and is **off every map and minimap; their name shows only within 30 m**. The seekers find them by sight and
tag them by coming within 8 m. Found: the seeker who tagged wins. Not found in three minutes: the hider does.

(It stands where the plan had FOG HUNT, which needed the fog in the world — removed 2026-11-29. The user's to
confirm; CONVOY is the alternative written down in `docs/NEXT_coop.md`.)

## The real thing

A person lying still in bracken is invisible at 40 m; a parked car is seen from a kilometre. The hider's game is to
leave the car where it misleads and go to ground; the seekers' is to split up and look.

## In the game

- **The ground**: within **450 m** of the start ring — shown to everyone as the event's area on the map. The hider
  outside it for 5 s running (100 ticks) is caught by the edge: nobody wins the tag.
- **Where** (`scripts/oth/events.mjs`): one ground a region, its start ring **250 m of road** from the tower, its whole
  ground inside the valley's box. Two towers have none there (2026-12-03 — `events.mjs --check` had warned since
  12-01): Ridge Lookout, by the box's side, takes ground reaching out into the outland (the whole country is played and
  the server has its ground); Lookout Peak, whose road climbs at more than 1 in 5 for 800 m, takes the nearest start a
  ring can stand on, 700 m from the tower as the crow flies (within two grounds' width of it). Every start is on ROOMY
  ground — nothing over 1 in 3 within 7 m of it all round: the players wait in its ring and the seekers are held there
  through the head start (the first pick at Lookout Peak was a road ledge, 41–46° either side; the cars slid off).
- **The head start**: **45 s** (900 ticks) — the seekers' cars held, their screens counting it down.
- **Seeking**: **3 minutes** (3 600 ticks).
- **A tag**: a seeker within **8 m** of the hider (flat), and no more than 6 m above or below — judged by the server
  from their poses, whatever either is in or on.
- **Hidden** (each seeker's own game does it, told who hides by the `event` message): the hider's arrow is not on the
  map or the minimap; their name tag and its distance show only within **30 m**; their car, left behind, shows as any
  parked car does — a clue.
- **The standings**: the seconds the hider has lasted.
- Places: tagged — the tagger first, the hider second; not found — the hider first, nobody else.

```json
{
  "id": "hide", "name": "Hide & seek",
  "headTicks": 900, "runTicks": 3600,
  "bounds": 450, "outTicks": 100, "tagRadius": 8, "tagRise": 6, "nameWithin": 30
}
```
