# Race to the tower

From a ring on a dirt road, along the road through its checkpoints to one of the five survey towers, out of the car at
its foot and **up the ladder: the first on the deck wins**. The road is the valley's own (the trails in the map's
`meta.json`); a course is laid by `scripts/oth/events.mjs` — from the trail point nearest the tower back along the road
network, the shortest way, to a start 700–1 000 m of road off — and checked there (every checkpoint on a trail, the
start's ground level enough to line up on).

## The real thing

A hill-climb sprint and a foot race in one: at 40–60 km/h on these roads 850 m is 50–75 s of driving; the ladder is
13.6 m (the deck's height — `Climb.ts`), 12–15 s of climbing. A course takes a good driver **about a minute and a
half**. The limit is the course's own (2026-12-09 — the user: "make sure the other events act according to the
countdown"; it was four minutes for every course, 700 m or 1 000): its road at **5 m/s** (18 km/h, a careful drive at the cars' pace since 2026-12-14 — was 9,
as the drop race's) **+ 90 s** — the ladder's 30 s and a minute: 2:49 for 700 m, 3:21 for 1 km.

## In the game

- **Checkpoints**: one every ~170 m of road, each a ring **22 m** in radius (the road is 5.6 m wide: nobody misses one
  by cutting a corner, nobody skips one by leaving the road — they are taken IN ORDER). Your game shows the next one:
  a ring on the ground, its bearing and distance on the card, the GPS's line to it.
- **Your own way only** (2026-12-16 — `eventplay.mjs` found a passenger credited with every checkpoint): a checkpoint is
  passed driving or on foot; sat in someone else's car, or flying the plane, passes none and brings you no nearer the
  next — out of the car, your own way counts again from where you are (`events.rs by_own_way`).
- **The tower's foot** is the last checkpoint: within **12 m** of the tower. Then the ladder (F, as any tower's).
- **Finished**: on foot or on the ladder within **9 m** of the tower and **11 m** above its base — the deck.
- **The standings**: who has finished (by when), then who has passed the most checkpoints, then who is nearest the
  next one.
- **It ends** when everyone has finished, **30 s after the winner** (600 ticks), or at **the course's limit** (`limitTicks`: the road ÷ `speedForLimit` + `limitSlackTicks`).
- Places: the finishers in order, then the rest by how far they got.

```json
{
  "id": "race", "name": "Race to the tower",
  "speedForLimit": 5, "limitSlackTicks": 1800, "endAfterFirstTicks": 600,
  "checkpointRadius": 22, "footRadius": 12, "deckRadius": 9, "deckRise": 11,
  "roadMin": 700, "roadMax": 1000, "checkpointEvery": 170
}
```
