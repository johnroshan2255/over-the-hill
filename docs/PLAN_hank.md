# Plan: CALL HANK, and no garage from the menu (2026-12-12)

**Status: BUILT 2026-12-12, solo and co-op — the «Built» section at the end (what each part is, how it was checked, the cost). NOT COMMITTED: it sits in the working tree with the wrecker's work (docs/WRECKER.md, another session's — Hank drives its model), the two to be committed together. A new wire message (`hank`, 86 / 113): DEPLOY THE SERVER FIRST.**

The user's words (2026-12-12): "the wrecker … a car that will be on every garage's front, the user can ride it, use it
to drag others' cars or pull their own car if broken — don't add it inside the garage. Also if no garage is near and
we need to repair our car and we don't have a repair kit, we call Hank: he comes with that car and repairs our car;
petrol the same. But it costs the same. Also now we can easily press ESC, go to the garage and buy a repair kit, so our
new idea is not good: when the game starts remove the garage option from the main menu, so the user must go to a
garage or call Hank to repair. Same for solo and co-op."

Every part: **SOLO and CO-OP**, each with its harness.

## What is there now (the gaps)

| where | what it lets you do anywhere |
|---|---|
| pause menu (Esc) › GARAGE › REPAIR | buy repair kits (the repair itself only in a garage) |
| title › GARAGE › REPAIR | the same, then Continue |
| the wheel › KIT | buy a kit with none in the boot, then use it |
| the wheel › Tow to a repair shop | a fade, and you are in the nearest garage (repair + `REWARD.tow`) |

## 1. The wrecker by every garage — the other session's

Built there (docs/WRECKER.md): one by each garage's shed, anyone drives it, its lift tows your car or another's, your
own car delivered into the garage. It is **never in the garage's lists** (`catalogue.ts SERVICE`). Here: only checked
that it stays so (the VEHICLE tab, the title's garage) once it is committed.

## 2. No garage from the menu

- **The pause menu loses GARAGE** (solo and co-op). The only way into the garage screen in a game is driving into a
  garage's yellow circle.
- **The title's GARAGE stays** (looking at the cars, picking one before PLAY), but it **sells nothing that mends**: no
  repair-kit row (otherwise: Quit to title → GARAGE → kit → Continue). Its REPAIR tab says where the car is mended: a
  garage, or call Hank.
- **Kits are bought at a garage or from Hank only** — the wheel's KIT no longer buys; it uses a kit carried. With none:
  "No repair kit — drive to a garage, or call Hank".
- The DRIVING tab's settings stay reachable: they are in SETTINGS too (checked; moved there if any is missing).
- The wheel's **Tow to a repair shop goes**: Hank replaces it (§3).

## 3. CALL HANK

- **When:** on the wheel (and a button on a phone) while your car is damaged or under a third of a tank, with **no
  garage within 500 m** (nearer, the wheel offers the GPS to that garage instead). One call at a time; called off from
  the wheel too.
- **He comes:** Hank (the radio's Hank — a walker of his own: the cap, the grey beard, overalls) driving **the wrecker**.
  It is set on the road ~300 m away, **out of view**, and driven to you along the roads by the companion's car driver
  (`Companion`'s scripted car); the ETA on the card. If it hasn't got there in 60 s (stuck, no road), it is set down
  nearer, out of view. It stops beside your car, he gets out, walks to its front.
- **What he does — at the garage's prices, no call-out fee** ("it will cost the same"):
  - REPAIR: the car mended for `dm.cost`, as the garage's REPAIR (the spanners heard, ~5 s, Hank at the bonnet);
  - PETROL: the tank filled at the pump's price;
  - a REPAIR KIT or a CAN sold, at their prices;
  - a **burnt-out shell** (no roadside fix): he lifts it on the wrecker (its own lift — `Rig.ts`), you ride with
    him, a fade, and it is mended in the nearest garage for the garage's price.
  - The card with his offers (GTA-like, as the pump's): REPAIR · ◆ / FILL UP · ◆ / KIT · ◆ / CAN · ◆ / DONE.
- **He leaves:** back in, drives off along the road, gone once out of view (or after 40 s).
- **Not enough ◆:** what you can pay for, as the garage does (a repair for all you have).
- **CO-OP:** Hank is the caller's — their game drives him; the others see the wrecker and Hank (a new wire message
  `hank`: his truck's pose a few times a second while he's out, and his walker's, relayed within the room —
  **DEPLOY THE SERVER FIRST**). Your car mended in their game as a garage repair is now. Anyone may call their own.
- **The companion (solo):** stays by you, out of Hank's way.

## 4. The checks (each part: built, checked, fixed, checked again)

- `menucheck`: the pause menu has no GARAGE, solo and co-op; the title's garage has no kit row; the wheel's KIT
  doesn't buy; the harnesses that open the garage from pause (`garagetest`, `coopgarage`, …) moved to the title or
  a garage's circle.
- `hanktest.mjs` (solo): damaged far from a garage → call → he comes by the road and stops by the car → REPAIR paid
  = the garage's price → he leaves; petrol; a kit; a burnt shell towed; called off; near a garage the GPS instead; the
  companion out of the way; dev and the production build.
- `coophank.mjs`: B sees A's Hank and his truck come, stop and go; A's car mended in B's game; two players calling at
  once; a player leaving with Hank on the way.
- The whole co-op suite again (`coopsuite.sh`); `npm test`, `cargo test`, `test:wire`.
- **The cost:** nothing while he isn't called (the wrecker's model is already loaded by the wrecker's work); while he
  is: one car and one walker — measured (`abq.mjs`, ULTRA and the phone profile).

## 5. The order

1. Wait for the wrecker's commit (its files are open in `main.ts`, `Remotes.ts`, `wire.json` now).
2. §2 the menus → checked.
3. §3 Hank solo → checked.
4. §3 Hank co-op (the wire, the server) → checked.
5. The whole suite, the frame cost, the docs; commit; **the server deployed first**, then the client.

## Built (2026-12-12)

### §2 — no garage from the menu (`menucheck.mjs`)

- **Pause menu:** no GARAGE, solo and co-op (`Menu.ts` — the item removed). In a game the garage screen opens only at a
  garage's yellow circle. The DRIVING tab's three settings (Gearbox, Driving aids, Off-road assist) are in SETTINGS ›
  PLAY too (`Garage.ts DRIVING`, shared).
- **Title › GARAGE:** kept (the cars, a pick before PLAY), but its REPAIR tab sells no kit — the kit row only in a garage
  (`where === 'shop'`); its words say where a car is mended: a garage, or Hank.
- **The wheel:** KIT only *uses* a kit carried (shown when the car is hurt and there is one); "Tow to a repair shop" gone
  — CALL HANK in its place (or the GPS to the garage when one is within 500 m). The spanner over your own car is gone
  when you carry no kit (nothing it could do), and while Hank's card is up.
- The harnesses that went in by the pause menu now go by a garage's circle (`carswap`, `coopgarage` — whose step 5
  checks co-op's pause menu has no GARAGE; its drive-in rolled under 12 km/h, the cars pull harder off the line now) or
  by `__oth.hank.intoGarage()` (`carousel`, `nancar`).

### §3 — CALL HANK (`Hank.ts`; `main.ts` — `callHank`, `hankWatch`, `hankSend`, `towToShop`)

- **The call:** the wheel's CALL HANK while your car is hurt or under a third of a tank, no garage within 500 m
  (`?hankfar=`); nearer, the wheel offers the GPS to it. Called off from the wheel or the card (N).
- **He comes:** the wrecker's model (a `RemoteCar`, posed — no physics while it moves; a kinematic solid only parked),
  along the GPS's own route from the nearest garage (`RoadGraph.route`), started out of view 300–700 m off; a
  pure-pursuit driver (12 m/s on roads, 6 off, turning no tighter than 5.5 m), set on the ground by its four wheels;
  re-routed if your car moves 25 m. He stops 8.5 m behind your car — or SHORT OF ANOTHER CAR across his last 60 m (the
  companion's, another player's: the host's `others`) —, gets out by the door's clip (`SeatMove`), walks to your bonnet
  (1.25 m off it) and works bent over it.
- **The card** (GTA-like, as the pump's — `oth-hankcall`): coming — the ETA and Call off; at the bonnet — Y REPAIR · the
  garage's price (or TOW TO <garage> for a burnt-out shell), 7 FILL · the pump's price, 8 KIT · 200, 9 CAN · 50,
  N DONE. Nothing for coming out. On a phone one row of five, thumb-sized, clear of the pads and the door.
- **The tow:** a fade, Hank gone, you in your car at the garage (seated again if the blast threw you out), mended there
  at its price — no tow fee on top.
- **He leaves:** back in, the way he came, gone once out of view and 140 m off (or after 45 s).
- **The companion (solo):** rides in your car as before; when he drives his own, Hank stops short of it.
- **Co-op:** the caller's game drives him; the room sees him by `hank` (event 86 / intent 113: state, the truck's x z h v,
  the walker's x z h — 8 a second while the truck moves, 2 otherwise, ~40 bytes): `HankGhost` eases the truck along
  (0.08 m off the caller's line, ≤ 1.4 m behind on the run), plays the door clips and the work. The server keeps each
  member's last one (a newcomer sees him standing there), checks it (state ≤ 3, finite, the truck within 2 km of the
  caller) and drops it when they leave. Your car mended reaches the room as a garage's repair does (`dm.onRepair`).
- **A bug found on the way (not Hank's):** in a garage the horizon is not kept up (`World.focus`), so a car set in a
  garage from far off was hidden "behind a hill" on its own turntable at HIGH and ULTRA (low has no occlusion) —
  `Horizon.reset` on focus: nothing hidden inside, built whole on the first frame out.

### The checks (all passing)

| harness | what |
|---|---|
| `menucheck.mjs` | pause without GARAGE, SETTINGS › PLAY's driving rows, the wheel never buys, the title's garage sells no kit |
| `hanktest.mjs` (and `COMP=friend`) | 1 far: CALL HANK · 2 the start out of view · 3 the drive, the stop, out, at the bonnet, the card · 4 repair / fill / kit / can at the prices · 5 DONE: home · 6 called off, driven off · 8 near a garage: the GPS · 7 burnt out: the tow, paid once; frames `vg/hank/` |
| `coophank.mjs` | the truck on the caller's line in another game, stopped short of a car on its way, out, at work, the car mended there too, a newcomer sees him, two Hanks at once, DONE gone everywhere, a player leaving takes theirs |
| `fuelphone.mjs` §3 | the card on a phone (780×360 and 780×340) |
| `carswap`, `coopgarage`, `carousel`, `nancar`, `garagetest`, `wreckertest` | as before, by a garage's circle |
| `npm test`, `test:wire` (186), `cargo test` (+ `hank_out`, golden) | — |

### The cost (`hankcost.mjs` — ULTRA, 1920 × 1080, uncapped, interleaved; 2026-12-12)

| | Hank's code a frame | the frame, him drawn vs hidden |
|---|---|---|
| not called | 0.004 ms | — (nothing drawn) |
| on his way (the truck driven along the route) | 0.035 ms (0.21 before: an UNSEEN truck is only placed — its height by the map, no ray, no wheels, no walker — `poseTruck` / `poseWalker`) | — |
| at the bonnet / at work | 0.078 / 0.069 ms | +0.22 ms (4.68 vs 4.46 — one truck and one walker, the cost of another player's car in co-op) |

Only while he's called (a minute or two); nothing otherwise. The phone profile's run was cut short to start the
wetlands; the final suite measures it (REST.md).
