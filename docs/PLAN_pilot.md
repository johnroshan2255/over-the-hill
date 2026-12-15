# THE HIRED PILOT — the plan and what is built (2026-12-15: SOLO AND CO-OP BUILT behind `?pilot=1`, committed 88d2124, on the box — DORMANT there: a production build ignores URL parameters; §6, §7)

The user: "in the plane section we will have a pilot which we can give money; we can see him sitting on a proper chair
at the plane's place, and when we reach near him it will show a talk option; we can talk with him and hire him with
300; he will fly us, and while flying we can jump if we have a parachute, or ask the pilot to stop — he will properly
land at the nearest proper landing place without crashing. From there we can talk with him again and do this again
and again. Once we move 500 m away from him the pilot and plane disappear and go to their place. Solo and co-op — but
with the pilot all 4 can't get in the plane; the plane disappears only if all 4 are at least 500 m away. Plan this
properly, do it perfectly, no fps drop."

## 1 · What the player sees

| step | what |
|---|---|
| **The pilot** | (AS BUILT: ONE pilot, at the planes' place — Stillwater Field, the home strip — by its yard, his own Kestrel stood beside him; the first plan read:) At each of the four airstrips' yards (docs/AIRSTRIPS.md), a camp chair by the hangar and the pilot sitting in it (the benches' sitting pose — `rest.glb`), a navy cap with a gold peak (`Hat.ts`), a tan flight jacket. His plane — a second Kestrel in its own paint — parked on the yard beside him. On the map: a pilot's mark at each strip once its region is open. |
| **TALK** | On foot within 3 m: the door button / F reads TALK. The card (Hank's look): `PILOT · Fly you over the country · 300 ◆` — **HIRE · 300 ◆** (greyed without the money, the price shown all the same) · NOT NOW. |
| **Boarding** | Hired: 300 ◆ paid, he gets up and walks to his door; you get in by the RIGHT door (seat 1 — the Kestrel's own climb-in clip), the companion in a back seat. Co-op: the others in the room may get in the two back seats while it stands — 3 players at most, the pilot has the fourth seat. |
| **The flight** | He takes off along the strip, climbs, and flies the round of the strips (the next one clockwise), 120–200 m over the land under him. You ride (first person from your seat or the chase view). |
| **JUMP** | In the air with a parachute: the wheel's / the door button's JUMP — as from any plane seat (`jumpFromSeat`). He flies on. |
| **LAND** | `ASK HIM TO LAND` (the door button on a phone, L): he turns for the nearest strip that can be flown into and lands. Not asked: he lands at the next strip of the round. |
| **Again** | Stopped, everyone out (the door / F), he stands by the plane: TALK → HIRE · 300 ◆ again, from where it stands. |
| **Gone** | Every player of the room ≥ 500 m from the plane (not aboard): plane and pilot are gone, and he is back in his chair at the strips. A jump leaves the plane flying on till then. |

## 2 · How he flies: ON RAILS, never the flight model

"Without crashing" is a promise, so it must hold by construction — not by tuning an autopilot on the tail-dragger's
flight model (`FlightSim` ground-loops and noses over: that is the game for the player, not for him).

- **A guided point** (`PilotFlight` in `Pilot.ts`): position, heading, speed, climb — stepped at the physics' 60 Hz, drawn
  interpolated. Heading turns toward the next waypoint at ≤ 6°/s (the bank drawn = atan(v·ω/g), ≤ 25°); speed eases
  between 0 and 46 m/s; climb ≤ 4 m/s, descent ≤ 5.
- **Take-off**: along the strip's axis from where it stands (taxied to the centreline first), tail up at 15 m/s, off at
  28 m/s, 6° of climb.
- **Cruise**: toward the destination's final fix; the height held = the highest land along the next 1.5 km (sampled
  every 100 m, one sample a step — nothing a frame) + 140 m; never under land + 60 m.
- **The approach** to strip S flown way `sg` (the first of its two ways `Airstrips.glideSlope` allows — the strips'
  blocked ends are never flown): the final fix 1 800 m out on the centreline at the slope's height; a turn onto it
  from ≥ 600 m to its side; then the slope itself (already proven clear of the land by 20 m), the flare at 4 m, the
  wheels on at `touchdownOf`, 3 m/s² to a stop, then taxied off to the yard's side.
- **LAND asked**: the nearest strip by the length of its approach path from here, not by straight distance.
- **The model**: `plane.copy()` (what another player's plane is drawn with) — one more plane's draws only while it is
  within view; the prop's disc by its speed; no collider in the air, the cars' box solid while it stands.

## 3 · In the code

| file | what |
|---|---|
| `src/oth/Pilot.ts` (new) | `PilotFlight` (§2, pure — no DOM, no renderer: `npm run test:pilot` flies every strip pair and every LAND point on a grid: never under land + 15 m off the final, always stopped on a strip), `Pilot` (the chair's sitter, the walker, the cap, the plane's copy, the state: `chair → hired → boarding → flying → landing → stood → gone`). |
| `src/oth/AirstripKit.ts` | the chair by each hangar (a `Builder` piece — NOTHING IN ONE PLANE / INSIDE OUT checked). |
| `src/oth/main.ts` | TALK in `actionNow` / `doAct`; the card; riding: `passenger` with a host that isn't co-op's (`passengerHost()` gives the pilot's `SeatHost`); JUMP as now; LAND; getting out; the 500 m rule. |
| `src/features.ts` | `PILOT_ON` (`?pilot=1` till checked). |
| co-op | `pilot` on the wire: the hirer's game owns the flight and tells the room its plane's pose (as a parked plane's + speed), who sits where (`seat`, as a car's) and the pilot's state; the server relays, keeps who owns it, frees it when the owner leaves (the plane lands itself in the next seated player's game — as `pilot` drop of §11). **DEPLOY THE SERVER FIRST.** `proto/wire.json`, `cargo test --test golden`, `npm run test:wire`. |

## 4 · Order, and how each is checked

1. `PilotFlight` + `test:pilot` (node, seconds).
2. The pilot on his chair, TALK, the card, HIRE (money), the plane's copy — `pilottest.mjs` §1, shots.
3. Boarding, the ride, JUMP, LAND, out, again, gone at 500 m — `pilottest.mjs` §2–§6, on a phone's screen too.
4. The cost: `abq.mjs` at a strip with and without (`?pilot=0`), driving past, in the air — nothing measurable is the mark.
5. Co-op: the wire, the server, `cooppilot.mjs` (two get in, the third seat, the owner leaves, 500 m by everyone).

## 5 · Taken meanwhile (the user's to change)

- 300 ◆ a flight (each HIRE), not a day's hire.
- He flies the round of the strips; no destination menu yet (a list of the open strips on the card is the next step).
- The companion rides too (a back seat) and counts as nobody for the 500 m rule.
- Hired only from the chair or from where he landed — never called to you (that is Hank).

## 6 · Built (2026-12-15, solo — NOT committed, NOT on the box; `?pilot=1`)

| part | where | how checked |
|---|---|---|
| the flight on rails | `src/oth/PilotFlight.ts` (the strips' pure numbers in `stripDefs.ts`, re-exported by `Airstrips.ts`) — taxi, roll, climb, cruise over the land ahead, downwind, a final down each strip's own glide slope, the flare, the roll-out; LAND → the nearest strip by the path; a go-round if high or wide at the fence | `npm run test:pilot` (in `npm test`): every strip → every other and LAND asked every 20 s of each flight — 360 flights, all stopped on a strip, never under the land (made-up hills); `pilottest.mjs` on the REAL map: Stillwater → Ptarmigan → Blackwater, 0 go-rounds |
| the pilot | `src/oth/Pilot.ts` — a camp chair (boxes wound outward), him sat in it (`sit_rest`), a navy cap (`Hat.ts`), a tan jacket; his Kestrel a `Plane.copy()` stood on its tailwheel beside him; at the controls when hired; out by his door after a landing (`SeatMove`), stood there | `pilottest.mjs`, its shots |
| in the game | `main.ts` «THE HIRED PILOT»: F / the door button by him → his card (HIRE · 300 ◆, greyed without the money; NOT NOW); hired: a dark moment, you in the right seat (`passenger` with `PILOT_SID` — the co-op passenger's own code: the seat, the camera, F out when stopped, F in the air with a parachute → `jumpFromSeat`); aboard: the card BOUND FOR … · km, Y ASK HIM TO LAND; landed: a toast, F out; talked to again where he stands; nobody aboard and you ≥ 500 m off (`PILOT_GONE`): plane and pilot back at his place (`Pilot.goHome`) | `pilottest.mjs` (desk; `PHONE=1` by taps) — every step PASS |

## 7 · Co-op (2026-12-15, later — NOT committed, NOT on the box; THE SERVER DEPLOYED FIRST)

The wire and its rules: docs/MULTIPLAYER.md §20. In the game:

| part | where |
|---|---|
| the server | `backend/src/proto.rs` (`Taxi`, `TaxiAsk`, `TAXI`), `world.rs` (`World.taxi`, the `Taxi` / `TaxiAsk` handlers, `taxi_seat`, the keeper handed on in `leave`, a newcomer told; its test `the_hired_pilot`), `proto/wire.json` (events 87 / 88, intents 114 / 115), the golden frames |
| the client's net | `net/wire.ts` (`TaxiWire`, `TAXI`), `Session.taxi` / `taxiHire` / `taxiTell` / `taxiAsk`, a keeper's plane told again after a reconnect |
| the flight as numbers | `PilotFlight.pack` / `unpack` / `lookAgain` / `canDepart` |
| the pilot | `Pilot.keeper`, `net`, `follow`, `takeOver`, `wire`, the `boarding` state and its `wait` |
| the game | `main.ts`: `pilotHire` (the server's word, then the money), `pilotBoard` (a seat — the server's word in a room), `pilotRideNear` (F by his plane while he boards, never when it is full), `pilotAsk` (land / go now — to the keeper's game), `pilotTell`, `pilotJoined` (the room's pilot, its listeners), the 500 m rule over every player in `pilotWatch`; `Remotes.taxiHost` |

`cooppilot.mjs` (four players, a local server): hired by one — hers to keep, 300 ◆ —, the others offered a seat, two
climb in, the fourth told it is full and sees the three sat in it; GO NOW by a passenger; the same plane in every game;
a passenger asks him to land; another jumps with a parachute; landed and stood in every game at the same place; out;
it stays while ANY of the four is within 500 m and goes home with the last; then its keeper leaving in flight (another
game flies it on and lands it) and a newcomer seeing it where it stands.

LEFT, in order:
1. **CO-OP** — BUILT, §7. Left of it: the server deployed first; the rest of the co-op suite run against the new
   server and client (`cooppassenger`, `coopplane`, `coopplanedrop`, `coopchute` touch the same seat code); his plane
   has no solid in anyone's game (walked through); a passenger who reconnects in flight is not put back in his seat
   by a test yet.
2. **On by default** — `PILOT_ON` is `?pilot=1` only, and a production build ignores URL parameters: he is DORMANT
   on the box till the default is turned on (the user's word). THE COST, measured (`abq.mjs "|pilot=1" pilot,pilotb`,
   1080p uncapped, interleaved): looking at him and his plane from 14 m — ULTRA 4.181 → 4.300 ms (+0.12), LOW with the
   CPU 4× slower (a phone's stand-in) 1.892 → 2.746 ms (+0.85: one plane's draws and one skinned walker, what another
   player's plane and walker cost); the same place looking away +0.00 / +0.07 ms; nowhere else on the map anything
   (not made till 2.1 km, hidden past 1.5 km / 150 m). Still owed: `zfight` / `sheets.mjs` over the chair and the
   cap, a long soak (hire ten times).
3. He takes you to THE NEXT STRIP ROUND, not one you choose — a choice of strip on his card is a small addition
   (`Pilot.go(dest)` takes one).
4. No engine sound of his plane from the right seat (the copy is silent as another player's is from inside — check
   `Audio`), no pilot on the map / minimap, no line in HOW TO PLAY.
5. His chair stands on the track into the ruins by the yard — move it a few metres if it reads badly.
