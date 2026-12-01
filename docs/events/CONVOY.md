# Convoy

The room drives one road together, **to a place — a tower, a repair shop, a landmark — 1.2 – 2 km of road off — and
keeps together on the way**. Not a race: what counts is the time you spend in company, and the convoy that arrives
whole is paid for it. (The plan's fifth event — `docs/NEXT_coop.md`, decision 3; built 2026-12-01.)

## The real thing

A convoy on a back-country road keeps the car behind in its mirror: close enough to see it round the last bend, far
enough not to eat its dust — 2–4 seconds apart, at these roads' 40–60 km/h **30–50 m**. Whoever pulls away waits at the
next junction; whoever is stuck gets a tow. 1.6 km of rough road is three or four minutes at a convoy's pace.

## In the game

- **The course** (laid by `scripts/oth/events.mjs`): to each place on the road network — the towers, the repair shops,
  the landmarks — the shortest way back along the roads to a start **1 200 – 2 000 m** of road off (the start's ground
  level enough to line up on); a **waypoint every ~200 m** of road, the last the place's road point.
- **The waypoints**: rings **25 m** in radius, taken IN ORDER (as a race's checkpoints — nobody cuts across the hills
  to the end). Your game shows the next one, its bearing and distance, the GPS's line to it.
- **Together**: each tick, an entrant in a vehicle (the driver, or a passenger in a seat) within **40 m** of another
  entrant in a vehicle — still in the convoy, or arrived — is TOGETHER: their seconds together rise. On foot, nobody's
  company.
- **Arrived**: through the last waypoint. They wait there; they are still company for whoever comes in.
- **The standings**: each one's seconds together; who has arrived marked.
- **It ends** when everyone has arrived, **45 s after the first** (900 ticks), or at the course's limit: its road at
  **7 m/s**, plus a minute.
- **Places**: who arrived, by seconds together (a tie: who arrived first). Who didn't arrive doesn't place.
- **The pay**: the events' share and places (`docs/EVENTS.md`), and **the convoy whole**: when everyone still in it
  arrived within **20 s** of the first, each of them **60 ◆** more.

## What it costs

The server: for each entrant, the others' distances (ten a room: 45 pairs a tick) — nothing to speak of. The wire: the
`event` / `standing` / `result` the others have; `convoy` is the event kind's sixth value. The game: the race's ring,
the card's line.

```json
{
  "id": "convoy", "name": "Convoy",
  "roadMin": 1200, "roadMax": 2000, "waypointEvery": 200, "waypointRadius": 25,
  "gap": 40,
  "endAfterFirstTicks": 900,
  "speedForLimit": 7, "limitSlackTicks": 1200,
  "wholeTicks": 400, "wholePay": 60
}
```
