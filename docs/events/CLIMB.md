# Hill climb

From a ring on a road at the foot of a peak: **two minutes to get as high up it as you can** — by car as far as the
car goes, on foot after if you like. Whoever reached the highest ground wins; a tie goes to who got there first.

## The real thing

The valley's peaks stand 150–300 m over its roads; its off-roaders climb a 30° slope on grass and stop on scree. A
straight line up is never the fastest: the event is reading the hill.

## In the game

- **The peak** is one of the valley's high points with a road within 600 m (found by `scripts/oth/events.mjs` from the
  height map: a summit 120 m or more over the land 500 m around it), the **start** a road point 350–600 m off and
  60 m or more below.
- **What counts**: the height of the GROUND under you (the server's own height map — a car in the air, a walker on a
  roof count as the ground below them, + 2.5 m at most), above the start ring's; only within **700 m** of the peak.
- **The standings**: each climber's best so far, in metres over the start.
- **It ends** at **2 minutes** (2 400 ticks) — or when someone stands on the summit (within 15 m of it, flat).
- Places: by best height; nobody who never left the start's height (under 5 m gained) places.

```json
{
  "id": "climb", "name": "Hill climb",
  "runTicks": 2400,
  "bounds": 700, "summitRadius": 15, "airSlack": 2.5, "minGain": 5,
  "prominence": 120, "prominenceRing": 500, "roadWithin": 600, "startMin": 350, "startMax": 600, "startBelow": 60
}
```
