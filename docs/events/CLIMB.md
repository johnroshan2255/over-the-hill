# Hill climb

From a ring on a road at the foot of a peak: **the course's own time — two to five minutes — to get as high up it as
you can** — by car as far as the
car goes, on foot after if you like. Whoever reached the highest ground wins; a tie goes to who got there first.

## The real thing

The valley's peaks stand 150–300 m over its roads; its off-roaders climb a 30° slope on grass and stop on scree. A
straight line up is never the fastest: the event is reading the hill.

## In the game

- **The peak** is one of the valley's high points with a road within 600 m (found by `scripts/oth/events.mjs` from the
  height map: a summit 120 m or more over the land 500 m around it), the **start** a road point 350–600 m off and
  60 m or more below.
- **What counts**: the height of the GROUND under you (the server's own height map — a car in the air, a walker on a
  roof count as the ground below them, + 2.5 m at most), above the start ring's; only within **700 m** of the peak; and only YOUR OWN climb (2026-12-16) — a passenger in someone else's car, or the
  plane over the summit, gains nothing and ends nothing (`events.rs by_own_way`).
- **The standings**: each climber's best so far, in metres over the start.
- **It ends** at **the course's limit** — or when someone stands on the summit (within 15 m of it, flat). The limit
  (2026-12-09 — the user: "make sure the other events act according to the countdown"; it was 2 minutes for every
  course, 66 m to climb or 877): the slope from the start ring to the top (its length over the ground, the rise in it)
  at **4 m/s** — a crawl up a hill, by car or on foot — **+ 30 s**, kept to **2 – 5 minutes** (`limitTicks`): Eagle
  Point's top 2:00, Lookout Peak's 2:55, Cinder Top's 4:55.
- Places: by best height; nobody who never left the start's height (under 5 m gained) places.

```json
{
  "id": "climb", "name": "Hill climb",
  "speedForLimit": 3, "limitSlackTicks": 600, "limitMinTicks": 2400, "limitMaxTicks": 6000,
  "bounds": 700, "summitRadius": 15, "airSlack": 2.5, "minGain": 5,
  "prominence": 120, "prominenceRing": 500, "roadWithin": 600, "startMin": 350, "startMax": 600, "startBelow": 60
}
```
