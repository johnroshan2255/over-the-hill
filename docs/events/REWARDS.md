# What the events pay

Beside the ◆ (`docs/EVENTS.md`, "The pay"), playing and winning events earns things to SHOW: a RANGER TITLE by your
name (on your name tag and in the pause menu's ONLINE), and PAINTS the garage doesn't otherwise have. They are kept
with the ACCOUNT, on the server (`feats`: how many events played, how many won and of which kind, what's unlocked,
what's worn) — not in the browser: a title is a claim other players see, and the server is who saw it earned.

(The plan's ROOF RACKS and LIGHTS are not here yet: they are models — a part made for each car in Blender, as the
cars' own parts are, and looked at car by car — where a title and a paint are a line of text and a colour. Their place
in the list is kept: `gear`, empty.)

## How a thing is earned

Counted at each event's result, for every entrant who stayed to its end: one more PLAYED; for the first place one
more WON, and one more won of that KIND. A reward's `need` is one of:

| need | earned when |
|---|---|
| `played: n` | n events played |
| `wins: n` | n events won, of any kind |
| `won: kind` | one event of that kind won |
| `each: true` | one of every kind in `docs/EVENTS.md`'s `order` won |

## The titles

| title | need | |
|---|---|---|
| Ranger | 1 played | the first: everyone who has joined in has it |
| Trail Runner | a race won | |
| Summit Hand | a hill climb won | |
| Hill King | a king of the hill won | |
| Ghost | a hide & seek won | hidden to the end — or the one who found them |
| Courier | a drop race won | first to the place (`events/DROP.md`) |
| Valley Ranger | one of each won | the four kinds the room calls in turn — race, climb, king, hide (a drop race, on its own clock, is not one of them) |
| Old Hand | 25 played | |

One is worn at a time (or none): chosen in the GARAGE › RANGER.

## The paints

Four colours kept out of the garage's sixteen: deep, flat, work-truck colours — a ranger service's, not a
showroom's.

| paint | hex | need |
|---|---|---|
| Ranger Green | `#4b5a35` | 3 played |
| Signal Orange | `#d9631e` | 10 played |
| Summit Gold | `#c99a1d` | 3 won |
| Ember | `#8f2a1c` | 10 won |

```json
{
  "titles": [
    { "id": "ranger", "name": "Ranger", "need": { "played": 1 } },
    { "id": "runner", "name": "Trail Runner", "need": { "won": "race" } },
    { "id": "summit", "name": "Summit Hand", "need": { "won": "climb" } },
    { "id": "king", "name": "Hill King", "need": { "won": "king" } },
    { "id": "ghost", "name": "Ghost", "need": { "won": "hide" } },
    { "id": "courier", "name": "Courier", "need": { "won": "drop" } },
    { "id": "valley", "name": "Valley Ranger", "need": { "each": true } },
    { "id": "oldhand", "name": "Old Hand", "need": { "played": 25 } }
  ],
  "paints": [
    { "id": "p_ranger", "name": "Ranger Green", "hex": "#4b5a35", "need": { "played": 3 } },
    { "id": "p_signal", "name": "Signal Orange", "hex": "#d9631e", "need": { "played": 10 } },
    { "id": "p_gold", "name": "Summit Gold", "hex": "#c99a1d", "need": { "wins": 3 } },
    { "id": "p_ember", "name": "Ember", "hex": "#8f2a1c", "need": { "wins": 10 } }
  ],
  "gear": []
}
```
