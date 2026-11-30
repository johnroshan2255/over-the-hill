# Race to the tower

From a ring on a dirt road, along the road through its checkpoints to one of the five survey towers, out of the car at
its foot and **up the ladder: the first on the deck wins**. The road is the valley's own (the trails in the map's
`meta.json`); a course is laid by `scripts/oth/events.mjs` — from the trail point nearest the tower back along the road
network, the shortest way, to a start 700–1 000 m of road off — and checked there (every checkpoint on a trail, the
start's ground level enough to line up on).

## The real thing

A hill-climb sprint and a foot race in one: at 40–60 km/h on these roads 850 m is 50–75 s of driving; the ladder is
13.6 m (the deck's height — `Climb.ts`), 12–15 s of climbing. A course takes a good driver **about a minute and a
half**; four minutes is the limit.

## In the game

- **Checkpoints**: one every ~170 m of road, each a ring **22 m** in radius (the road is 5.6 m wide: nobody misses one
  by cutting a corner, nobody skips one by leaving the road — they are taken IN ORDER). Your game shows the next one:
  a ring on the ground, its bearing and distance on the card, the GPS's line to it.
- **The tower's foot** is the last checkpoint: within **12 m** of the tower. Then the ladder (F, as any tower's).
- **Finished**: on foot or on the ladder within **9 m** of the tower and **11 m** above its base — the deck.
- **The standings**: who has finished (by when), then who has passed the most checkpoints, then who is nearest the
  next one.
- **It ends** when everyone has finished, **30 s after the winner** (600 ticks), or at **4 minutes** (4 800 ticks).
- Places: the finishers in order, then the rest by how far they got.

```json
{
  "id": "race", "name": "Race to the tower",
  "runTicks": 4800, "endAfterFirstTicks": 600,
  "checkpointRadius": 22, "footRadius": 12, "deckRadius": 9, "deckRise": 11,
  "roadMin": 700, "roadMax": 1000, "checkpointEvery": 170
}
```
