# King of the hill

A ring on a hilltop: **hold it alone, in your car, the longest**. Two cars in the ring and nobody is king — push the
other out (the cars' contact is real on every screen: `docs/MULTIPLAYER.md` §7).

## The real thing

Two tonnes at walking pace moves another two tonnes; the one uphill, in low range, wins the shove. Three minutes of
it is long enough for the hill to change hands a dozen times.

## In the game

- **The hilltop** is a knoll a car can stand on, near a road (found by `scripts/oth/events.mjs`: a local high point,
  8 m or more over the land 60 m around it, its top within 14° of level, a road within 150 m, dry). The **start** is a
  road point 150–300 m off.
- **The ring**: **12 m** in radius on the top.
- **King**: the one player in the ring IN A VEHICLE (on foot, or a passenger, doesn't count — and doesn't contest).
  Alone: your time runs. Two or more: nobody's does ("contested").
- **The standings**: each player's seconds as king.
- **It ends** at **3 minutes** (3 600 ticks).
- Places: by time held; nobody with none places.

```json
{
  "id": "king", "name": "King of the hill",
  "runTicks": 3600,
  "ringRadius": 12,
  "knoll": 8, "knollRing": 60, "levelDeg": 14, "roadWithin": 150, "startMin": 150, "startMax": 300
}
```
