# THE EXPLORER'S VALLEY — the plan, and what was built (2026-11-28)

The user: "we need repair shops in the game for car repairing like in GTA 5, and show those on the map. So our game
will be like travelling and finding out places, and unlocking the map, and you and your friend (in co-op, else solo) get
money, which you use to purchase new vehicles. We only need a small portion of the map now. And the map unlocking
animation must look like Far Cry 4's."

Their answers (2026-11-28): the map is unlocked by **towers, as Far Cry 4's**; the playable map is **shrunk**; in
co-op **everyone gets the full reward**; **plan first**.

## What the game has today (so the plan builds on it)

| | today |
|---|---|
| money | ◆ coins (`journal.ts`): 60 for a place found, 30 for a camp; the HUD's counter top right |
| map | the whole map always shown (`Chart.ts`, `MapView.ts`); places not found are a "?" |
| towers | 2 fire lookouts in the valley (Lookout Peak −1147, −641; Ridge Lookout 682, 1825) and 10 in the outland — scenery only, with a ladder modelled but not climbable |
| places | 15 in the valley (falls, cabins, the sawmill, the mine, the meteorite …); found by driving within 40 m of them |
| repair | none in the world; a REST at camp mends the car |
| garage | all 19 cars free (the offroader + the 18 kit cars); paints free |
| the land | the valley box, 4 × 4 km (x, z −2048 … 2048), and the outland round it out to 16 × 16 km |
| start | (810, −512), beside Eagle Point |

## 1. The map shrunk to the valley

- The playable map is the **valley box, 4 × 4 km**. The outland stays in the code but is not loaded: its 10 towers,
  the Wardens' ruins, the wonders. The far hills are still drawn as the horizon.
- At the box's edge the mist thickens. A message says "Turn back — the rest of the country comes later", and the car
  is eased to a stop. No invisible wall: you can't drive on, but you're never stuck.
- The map shows only the valley.
- To measure: the first download and the memory, before and after (the harness's `download.mjs`, `heapsnap`).
  Not loading the outland should make both smaller.

## 2. Regions and the fog

- The valley is cut into **5 regions**, one tower each. A region is the land nearer its tower than any other (the
  border drawn on the map as a soft line). The towers:
  1. **Eagle Point** (start, south-east) — a new tower on the Eagle Point viewpoint, 50 m from where you start: the
     first tower is the lesson.
  2. **Lookout Peak** (south-west, over the lake) — the tower that's there.
  3. **Ridge Lookout** (north) — the tower that's there.
  4. **Pond Cabin Tower** (north-west, by Flower Hollow) — new.
  5. **Birch Hollow Tower** (east, by Veil Falls) — new.
- Each place belongs to the region it stands in; the exact list is printed when it's built.
- **The fog**:
  - At the start everything is fog but the first region's edge round you.
  - In a fogged region the map shows only a dark, cloudy parchment, and its tower's red-roof icon so you know where
    to go.
  - No roads, no places, no shops, no "?" show through it.
  - The minimap, the radar and the compass hide fogged places too.
- Places in an unlocked region still have to be **visited** to be found (the "?" until you get there), as today.
- Saved for each player in this browser, like the places found today.

## 3. The tower and its unlock — Far Cry 4's

Far Cry 4: you climb a bell tower to the top and take it, and the fog round it lifts from the map — its roads,
places and activities appear. (The sources describe the climb and the reveal; I couldn't find the exact camera moves
written down. What follows is our take on it. If you have a clip of the one you mean, I'll match it shot for shot.)

1. **The climb:**
   - At the foot of a tower, on foot, F: **Climb**.
   - The walker climbs the ladder, a climbing move made in Blender like the fight moves (you wanted those custom, not
     Mixamo's).
   - About 6 s to the top. The camera follows from behind and below.
2. **At the top:** F: **Survey the region**. He lifts binoculars, sweeps them once, and the screen dims to letterbox
   bars.
3. **The sweep** (≈ 6 s, skippable with any key):
   - The camera pulls back off him and circles the tower once, rising and widening, slowly.
   - The region below is in evening light, and its places glow as the camera passes them.
   - Big type fades in over it: **EAGLE POINT — REGION UNLOCKED**.
   - A low swell of music.
4. **The map** (≈ 4 s, skippable):
   - It cuts to the map, zoomed on the region.
   - The fog **burns away outward from the tower**: a ragged ring with a glowing amber rim, the parchment's roads and
     rivers drawing in behind it.
   - Then the icons pop in one by one with a small bounce and a tick sound: the places (as "?"), the repair shop
     (a wrench), the next towers' roofs at the edge.
   - The money counts up: **+250 ◆**.
5. **Back to the game** at the top of the tower. F climbs down, or a quick **Jump to the car** button lands you by
   your car.

The cost: the climb and the sweep use the renderer as it is. The fog is a 2-D canvas drawn only while the map is
open, so it costs nothing while driving. To be measured: uncapped 1080p before and after, on each tier, and on the
phone.

## 4. Money

| what | ◆ |
|---|---|
| a tower (its region unlocked) | 250 |
| a place found | 60 (as today) |
| a hidden place (the falls basins, Flower Hollow) | 100 |
| a camp found | 30 (as today) |

- The valley all found: about **2,300 ◆**.
- **Co-op:** when anyone in the session unlocks a tower or finds a place, **everyone in the session** gets it on
  their map and gets the **full** money.
  - It goes to each player's own purse.
  - A player who already had it gets nothing again.
  - The server tells everyone (a new `unlock` message on the wire).
  - Players who join later don't get what was found before they came.

## 5. The repair shops — GTA's Los Santos Customs

GTA 5: drive into a Los Santos Customs and pay, and your car comes out fixed. It's the only way to fix a car there.

- **3 shops in the valley**, each a workshop shed by a track with a roll-up door, a lit sign and a yard lamp:
  - one in the **start** region, on the track below Eagle Point;
  - one at the **Old Sawmill** (centre-north): its yard turned into a workshop;
  - one on the **west** road by the Old Hut.
- **On the map:** a wrench icon, shown once its region is unlocked. The start one is shown from the start. Also on
  the minimap, the radar and the compass. The GPS can route to "nearest repair shop".
- **Driving in:**
  - Drive in slowly and the door rolls down.
  - The camera stays outside on the door for 3 s with sparks and a ratchet's sound.
  - The door rolls up, and the car comes out mended: the dents, the glass, the lamps, the tyres, the engine.
- **The price** is by how bad it is: 10 ◆ for scratches, up to 150 ◆ for a wreck. It's shown on the sign before you
  pay. If you can't afford it: "Not enough money (120 ◆)".
- **Co-op:** another player's car is drawn mended at once (the repair is already on the wire).
- **The rest at camp no longer mends the car.** Otherwise nobody would use the shops. A tyre-change kit could come
  later.

## 6. Buying vehicles

- **You start with the Offroader.** In the GARAGE the others show a padlock and a price, with a **BUY** button.
  - Prices: **400 ◆** the small ones (Steppe, Lynx, Scoutling, Eighty-Eight); **800 ◆** the pickups and boxes;
    **1,500 ◆** the big ones (Wayfarer, Grand Wagon, Boar, Woodbox).
  - With the valley all found you can buy 2–4 of them.
- Paints stay free.
- Each player keeps their own purse and their own cars, saved in the browser as the journal is.

## 7. The order to build it, each part played before the next

1. The map shrunk (the edge, the outland not loaded), measured.
2. The regions and the fog on the map, the minimap, the radar and the compass.
3. The towers: the climb, the survey, the sweep, the map's burn-away; the 3 new towers.
4. The money: the rewards, the co-op `unlock`, the server test, the wire's golden test.
5. The repair shops: the 3 buildings, their icons, the drive-in repair, the price; the camp stops mending.
6. The garage's prices and BUY.

A harness, `explore.mjs`, will play it, solo and co-op:
- solo: start; reach the first tower; climb it; film the sweep and the map's burn-away frame by frame;
- the money comes in;
- crash the car and repair it at a shop;
- buy a car;
- co-op: A unlocks a tower and B gets the region and the money too.

## Open — for you to decide

1. **Something to earn money again and again.** The valley's money runs out at about 2,300 ◆. Some ideas: deliveries
   between the cabins, a daily tower re-taken, the expedition run.
2. **The prices** above: right, or cheaper or dearer?
3. **The camp:** no longer mends the car. All right?
4. **Climbing down:** the ladder, or a quick jump back to the car (Far Cry 4 lets you glide down)?

---

## BUILT (2026-11-28 — the user: "okay, start building, don't stop until it's perfect")

The open questions decided as the plan proposed: the camp no longer mends the car; down the ladder (no glide); the
prices as above; no repeating income yet (the valley pays ~2,300 ◆ — see "Still open").

| part | where | what it does |
|---|---|---|
| the map shrunk | `mapPrep.shrinkToValley`, `MapData.play` | the 4 km box is played; the outland's landmarks, places, roads and rounds dropped (its hills kept as the horizon); `?outland=1` the whole country |
| the edge | `Vehicle.edge` | within 75 m of a wall the car's outward speed is capped, falling to nothing 8 m short — eased (≤ 9 m/s², no blow), the gas cut; "Turn back — the rest of the country comes later" within 160 m |
| the regions | `Regions.ts` | five, each the land nearest its tower (the border frayed by noise); unlocked kept per player (`oth.regions.<map>`); THE FOG — a dark mottled parchment over the locked, on the map and the minimap; a place hidden there till found (`Landmarks.hide`), a tower always shown |
| the fresh towers | `Regions.freshTowers` | Fork Lookout (−385, −171: 250 m from where a new game puts the car — the first one, the GPS set to it), Eagle Point Tower (760, −580, by the map's old spawn), Heron Ridge Tower (−1190, 1330) — hilltops by a track (a survey, scratchpad); the ladder turned to the track; their rungs 0.30 m apart (43) |
| THE CLIMB | `Climb.ts`; `fight.py SET=climb` → `climb.glb` (118 kB) | F at a ladder's foot: up at 1.05 m/s (~14 s), the clip scrubbed by the height so hands and feet are on the rungs; over the top onto the deck (`ladder_top`), turned to look out; the binoculars (`survey`); F: down at 1.5 m/s (`ladder_down`), stepped clear of the ladder; your own car's door NEARER than the ladder's foot takes F (2026-12-05: a car parked by the ladder after a race to the tower climbed it again instead of getting in) |
| the catwalk's camera | main.ts | out before him and to one side, looking back at him at the rail (the chase camera stood in the cab's roof) |
| THE SWEEP | main.ts `sweep` | letterbox bars, the HUD gone; the camera off him and once round the tower in 7.4 s, rising 3 → 43 m and widening 9 → 79 m, looking out over the land; the region's name up over it |
| THE BURN | `Regions.fogCanvas`, `MapView.revealRegion` | the map opened on the region (its box), the fog burnt back from the tower over 4.6 s by a ragged ring with an amber rim; each place popped in as the ring passes it; the banner — the name, REGION UNLOCKED, +250 ◆ |
| the money | journal.ts `REWARD` | a tower 250, a hidden place (falls, the meadow) 100, a place 60, a camp 30; co-op — everyone gets every unlock and place, paid in full (`unlock` on the wire) |
| THE REPAIR SHOPS | `Locations.shop`, `Shops.ts` | Summit Repairs (by the start), Falls Road Garage, Northfork Repairs, Hank's Repairs: a corrugated workshop, its bay open, the sign with a spanner, lamps lit at night. Driven in under 25 km/h: held, the camera outside, the roll-up door down (1.3 s), mended and paid (the damage's own price — or all you have), the door up (1.3 s) |
| the tow | the wheel's "Tow to a repair shop" (it was "Repair") | the car to the nearest shop in an open region (else the nearest), mended there: the repair + 25 ◆ |
| the garage | `Menu.ts`, journal.ts `carPrice` | a car not yours: grey, a padlock and its price; BUY · price, then CONFIRM; the Offroader is everyone's, and the car a journey was already in is kept |
| the first step | main.ts `exploreHint` | nothing mapped yet: the nearest tower named (a new game: Fork Lookout — the car starts at (−146, −231) on the first track, not at the map's spawn by Eagle Point), the GPS set to its ladder |
| co-op | Remotes.ts, pose kind 6 | another on a ladder is drawn climbing it (the ladder's clip by their height); ONLINE says "Climbing a tower" |

**A fix on the way — the places' walls**: every building's box left out the car's exact body (`STATIC_MESH_FILTER`),
and the car's convex hulls meet the ground alone — so a car drove through the walls of every place (found driving
into a shop: out through its back wall). Now a place's box is Static as a prop's is (`Physics.addLandmarks`); only
the ground pieces (decks, floors) leave the car's body out.

**Checked** (`scripts/harness/explore.mjs`, CO=1 for co-op — 24 checks, every step played): the fog (41 of 46 places
hidden, the 5 towers shown); the climb (14.4 s, stood on the deck to the cm); the survey, the sweep, the burn — filmed;
Eagle Point unlocked, +250 ◆, its 10 places on the map; down again; a crashed car driven into Summit Repairs —
the door down, mended, paid; towed and mended; the Steppe bought for 400 ◆ and driven; in co-op B gets A's region
and its money, and a place A finds; B sees A climbing. `coopsession.mjs` (20) and `syncplay.mjs` still all good.

**The cost** (`fps.mjs ultra`, uncapped 1080p, A/B/A): the valley alone 247 / 256 fps against the whole country's
122 (its first view a stall) — the other views the same or better, fewer draws; the world built in 3.2 s (was 6.9),
the heap 356 MB (was 451). The fog is a canvas drawn only with the map or the minimap; the shops' doors are drawn only
while one is down; another's steering wheel only within 25 m. Not on a phone yet.

### Still open
1. Something to earn again and again (the valley pays out at ~2,300 ◆).
2. A glide or a quick way down (Far Cry 4 has the wingsuit); the climb has no fall.
3. The shops' price is the damage's own (5 – ~150 ◆): A/B on a phone, tuning.

## 2026-11-29 — the tower made real, the map's fog a moving volume

- **The tower** (`Landmarks.ts` `tower`, as the Forest Service's timber lookouts are built): squared timber legs,
  girts at each storey, plank X-braces through steel gusset plates; a steel ladder in a safety cage (the climber goes
  up inside it), its rails on up past the deck as grab handles; a plank catwalk on joists and knee braces, open where
  the ladder comes through, a post-and-rail fence; the cab — battened walls, sky-grey glass between corner posts and
  mullions, awning shutters propped open on three sides (not over the ladder: the climber stands there) — under a
  red standing-seam hip roof with fascia, hip ridges, cap and lightning rod. Nothing the climb reads moved (the
  ladder's line, its 43 rungs, the deck at 13.24): `explore.mjs` passes as before.
- **The map's fog** (`MapFog.ts`, `?mapfog=0` the flat one): a real volume — a bank 200 m deep raymarched from above
  in its own WebGL2 canvas between the chart and the marks (MapView's three layers), 30 steps down and 3 toward a
  low sun (16 and 2, a third of the pixels, no dither on a phone); a 64³ noise volume (value noise under Worley
  puffs) made in its worker (`mapFog.worker.ts`, begun as the world is made — ~350 ms PC / ~1.4 s phone off the
  main thread); drifting and churning while the map is open. A region opening: its fog eaten from the tower and
  pushed out, piling up at the ring, the edge frayed and lit warm, a thin mist trailing. The mask of the regions is
  blurred (no stair steps) and the opening region's cover is added to the rest's (no seam at their border); the
  cover is opaque where it's whole (nothing of the chart, no place, shows through). Until the noise is in, the
  flat fog — the minimap's, now grey to match. The map at 7 ms a frame with it moving (PC).

## 2026-11-29 — towers you can reach, a car never pinned, the minimap shown

The user (a screenshot: the car's wheels spinning on Lookout Peak's rock under its tower): "a lot of places have
unreachable towers — check before you do it; and sometimes the car won't go even on a straight road, like there's
something or a rock there. Fix both"; then "always show the minimap unless the user turns it off, or give an option to
minimise it".

- **The towers checked** (scratchpad `reach.mjs` / `towers2.mjs`: the ground under the four legs and at the ladder's
  foot, a walk from the tracks at ≤ 38°, a car at ≤ 24°; then played — set before the ladder, W, F, up to the deck,
  and a car driven at it from the nearest track). Lookout Peak's stood on the peak's point: the ground fell 13.5 m
  across its legs and its ladder's foot was 5.9 m under its base — no climb could start (main.ts wants the walker
  within 3 m of it). It is set down 33 m west, under the top (`RegionDef.seat` → `seatTowers`, before anything is
  placed round the landmarks): level within 0.7 m, the foot 0.5 m off, a track 30 m away; the car comes up the rock to
  9 m of it. The four others were level and reachable as they stood; all five climbed to the deck.
- **The car pinned on a level road** — two causes, both found by the bot down every track (`trackdrive.mjs`):
  1. **Car damage locked a jammed wheel** (a brake of 10⁵ N·m): ONE jammed wheel and the car crept 9 m in 8 s at full
     throttle; the bot's car, after one rough track, had all four jammed and stood still on every road after it. A
     jammed wheel now GRINDS — a drag of a share of the weight on it (`wheel.jamDrag` 0.05, a bare hub `hubDrag` 0.12;
     the bent axle's and the flat's drags, 400 and 250 N·m till now — nothing to the off-roader, and an E30's four
     bent wheels stood it still — are shares too, `bendDrag` 0.03, `flat.drag` 0.03): never locked, the car limps as
     GTA IV's does (DAMAGE.md §4). Four wheels jammed and flat: the off-roader drives a track at its usual pace, the
     E30 limps it to the end. `damagetest.mjs` all pass.
  2. **The Copper Mine's powder house stood on the valley track** through the mine — and since 2026-11-28 a place's
     walls meet the car: every car stopped there. Moved to (18, −2) in the mine's frame, 8.6 m off the track
     (Locations.ts). It was the only place's box in a track's lane (`trackboxes2.mjs`: against the tracks' lines —
     `trailDist` counts the paths painted to the places too).
- **The minimap** is shown from the start; the — in its corner tucks it to a small MINIMAP tab in its place; the tab
  (or N, or the wheel's Minimap) brings it back; the choice kept in this browser (`oth.radar`). Tapping the minimap
  still opens the full map. Its cost: PERF.md's log.
- **Every track driven after** (`trackdrive.mjs`, both ways, the car now set down whole at each start — damage piled
  up over the rough lines and the bot never mended it: by the 7th its engine was dead; `KEEPDMG=1` the old way):
  134 runs, 120 clean, none timed out (2026-11-06: 121 clean); what's left is the rough lines' grades, a bridge's
  approach on lines 57 / 60, and line 67 into the valley's edge (it is eased to a stop there, as planned).

## 2026-11-29 (2) — the repair kit, the crash's sound, showers, the new game's warning

The user: "when the car is damaged too much the user can buy a repair kit and use it; fix the car-damaging sound —
now it's like 'eeee – eeee' (I downloaded some skills, check them); when rain starts it won't stop — 1 min, 3 at the
most"; then "a new game deletes all their progress — show a warning before that".

- **The repair kit** (`journal.KIT`: 200 ◆, three carried; `main.ts useKit`): the wheel's KIT — used if one is
  carried, else bought and used — anywhere, the car stopped: held 2.3 s while spanners clank (Kenney's metal hits),
  then whole (a full repair: on the wire a repair is one thing). Not on a burning car, nor a burnt-out shell (the
  tow). With the car whole the same entry buys one for the boot. Told once when the car is badly hurt (the engine
  smoking, a wheel jammed or gone, two flat): "the wheel › Repair kit, or a repair shop"; the dead engine's hint names
  it too. A shop mends for what the damage costs — cheaper for a scrape; the kit is for the badly hurt car far from
  one. `kittest.mjs` (scratchpad): told, offered, bought-and-used, carried-and-used, refused on fire.
- **The "eeee – eeee"**: the engine on its LIMITER — a jammed wheel was locked (10⁵ N·m: §2026-11-29 above), the clutch
  slipped and the engine sat at 5 800–7 200 rpm while the car crept at 1 km/h. With the jam grinding, not locking,
  the damaged car drives off (70 km/h, the E30 15–29). And THE CRASH ITSELF was noise through a filter: now recorded
  takes, layered — a thud, a panel's punch, the crunch of sheet metal (Kenney's Impact Sounds, CC0 — picked by their
  spectra: the plates broadband, the "metal" and "mining" takes ring, left out) —, a take never twice running, ±4 %
  pitch, ±2 dB (the audio-design skill's "kill the machine-gun repeat"), heavier lower; blows 90 ms apart one sound
  (scraping a wall); glass the same. 25 files, 110 KB, fetched as the sound starts (after PLAY: not the load's).
  Recorded in the game (`crashrec.mjs`: the output tapped at the speakers) — short broadband strikes, no tone after.
- **Showers** (`Atmosphere.ts` and `backend/src/sky.rs`, the same): a rain spell 90–210 s — the sky closes in over
  ~30 s, so 1–3 min of rain, easing off over 25 s —, never two in a row; rain stepped to by hand (K) is a shower too,
  then the spells take the sky back (`?weather=rain` still pins it: the harnesses'). Fifty hours run through: 124
  showers, the median 2 min, the longest 3 min 20 s (rain over half); `cargo test` `showers_not_days_of_rain`.
- **The wheel's labels fitted** (`Wheel.ts`): with 17 slices they ran into each other — toward the sides the icon goes
  out along the slice and the label in, the type shrinks to the slice's room, a long label takes two lines (at its
  " · ": KIT / 200 ◆); a `short` label for the slice, the whole one in the hub.
- **A NEW GAME warns, then erases** (`save.ts eraseProgress`; the title: NEW START → NEW GAME): it said "new start" and
  only moved the car — the money, the regions, the places, the cars stayed. Now it asks first — START A NEW GAME?, what
  would be lost by name and number (km, ◆, regions, places, cars, kits, the weapons, notes and vaults), KEEP MY GAME
  selected —, and on ERASE EVERYTHING the next load erases it before anything reads it (the game loaded behind the
  title has it in hand) and goes straight in. Kept: the settings, the minimap's choice, the co-op player.
  `behindtest.mjs` step 4 now walks it.

## 2026-11-29 (3) — the explorer's loop, built (A–G); the kit for others; no guns, no trailer

The user: "start the first plan and don't stop until it's completed"; "show the repair kits on screen; in co-op others
can use their repair kit for another; when the car is broken a spanner on the speedometer; out of the car a spanner on
it you can click to repair"; "no trailers in the game, and no guns or fights — comment those".

- **Off, the code kept** (`oth/features.ts` WEAPONS_ON): no weapon found, given or loaded from an old save; no pick-ups;
  no weapons ring on the wheel; the companion never an enemy (an old "enemy" setting reads as off). The trailer was
  already off every car (2026-11-28).
- **The repair kit on screen**: the kits carried beside the money (dimmed at none); a SPANNER on the speedometer —
  amber hurt, red and blinking badly hurt (first person too), tapped: a kit; out of the car, a spanner over it ("Repair
  · kit (n)" / "· 200 ◆") — clicked, tapped or R (walking, the mouse is the view's); in co-op over a FRIEND's hurt
  car too: your kit, their car mended (the wire's `fix`, intent 4 / event 67 — `cargo test` golden, `npm run
  test:wire`; `coopfix.mjs`: A's kit on B's car, B told "Asha repaired your car with their kit").
- **A — the camera on foot** (`ChaseCam.foot`, `Groups.Place`, the trees' near cut, the tower's lowest bay solid): it
  stops in front of the ground and the buildings (a place's big boxes — not its posts and legs: it would jump at each),
  rises less on a slope (34°, not 66°: no more straight down on the rock), cuts the leaves at the lens (the screen went
  dark green), and the walker can't go in under a tower through its braces (the camera followed him in). Played in 7
  spots (`footcam.mjs`), before and after.
- **B — the map's fog the sky's colour** (`Regions.tone`, twice a second from Atmosphere's haze: pale blue-white by
  day, warm at dusk, blue-grey at night, never black): the full map's volume and the minimap's flat fog (tinted on the
  GPU — a recolour of every pixel took 3–6 ms), softer, no track through it.
- **C — the survey notes** (`Survey.ts`, `SurveyNote.ts`): two lines a region — places visited (found by name, the
  rest as hints and where: "? an old mine working — not far, south-east") and land explored (64 m cells within 120 m of
  you, any way you go, kept as `oth.survey.<map>`) — the counts a sawtooth: Fork 2 · 15 %, Eagle Point 4 · 30 %, North
  Ridge 3 · 25 %, Heron Ridge 4 · 30 %, Lookout Peak 2 · 35 %. The paper note (Caveat, lined, taped; ticks drawn in
  with a pencil's scratch, the done struck through, READY TO SURVEY stamped) opens when you reach a locked tower
  (40 m, car or foot) and from the tracker (under the money: "THE FORK · 1/2 PLACES · 9/15% LAND"); the survey is
  refused at the top till it's done (the note shows). Every region's note can be done (`notecheck.mjs`: 97–100 % of
  each region's land reachable on foot, against 15–35 % asked).
- **D — where you've been**: the fog thins there (50 % on the map's volume, feathered on the minimap's) — the notes'
  "explored", seen.
- **E — fog in the world over the locked regions** (Atmosphere's `rfogLocked` in the shared haze: the region by the
  nearest of the five towers, frayed by sines — no fetch, vertex shaders too): clear for ~130 m round you, then banks —
  patchy, drifting, thicker low, pale — three quarters gone at ~400 m; burnt back by the opening's ring. Cost: within
  noise (HIGH WebGPU −0.37, LOW WebGL2 −0.03 ms, `abfog.mjs`). `?worldfog=0` the A/B.
- **F — the reveal in the world** (`main.ts reveal3d`): the camera cranes out from the deck, the fog burns back, and it
  turns and zooms (the scope's detail eye, one lens a shot) to 3–4 places — those the tower top can see, nearest first,
  the ring past each before it's looked at — an amber beam and its name at each; then out over the region: "surveyed".
  ~15 s; skippable (Space held, a tap) once seen. The map isn't opened. Frames (`revealft.mjs`): PC no frame over
  50 ms (the beam's blurred glow was a 90 ms hitch — now a gradient on the compositor); CPU ×4, LOW, WebGL2: p99
  49 ms, worst 56 (the minimap kept from redrawing while the camera's held: the unlock's hitch gone).
- **G — checked**: explore, notetest, kittest, fixui, radarui, newgame, damagetest (its pistol check skipped: no
  weapons), behindtest, coopfix, coopsession (B's step out of A's car once 7.7 m — a borderline check: 3.9 of 4 m on the
  next run), the phone upright and sideways (`phoneui.mjs`: the note fitted to a narrow screen, the tracker under the
  compass).

## 2026-11-29 (4) — what to do now, how to play, the notes as a HUD panel; ready for CrazyGames

The user: *"make sure the note looks like the notes used in games, not a paper note; and even now I don't know what to
do"*, CrazyGames' requirements (docs.crazygames.com/requirements), *"the how-to-play thing, they can skip it"*.

- **Ridgewild** — the game's name (`platform.ts` `GAME_NAME`: the title, the garage's maker, `<title>`). RENAMED 2026-12-02
  **Beyond the Ridge** at the user's word, with the new key art ("Beyond the Ridge · Off-Road Adventure" painted into it):
  the title screen draws no title of its own now (`.oh-brand-painted`, for screen readers alone); the picture held by
  its top-left corner, the list laid round the painted title (`Menu.fitTitle`: under it, lowered, or at the right on a
  phone held sideways; upright, the picture across the top). The server's deploy files renamed too (the user, the same
  day): `beyondtheridge` — the service, its user, `/srv/beyondtheridge`, `/etc/beyondtheridge.env`, the backups'
  names (`beyondtheridge-<day>.db`).
- **The survey notes, a HUD panel** (`SurveyNote.ts`): near-black, square, condensed caps, the amber — at the side,
  never over the road (on a phone left of GET OUT's column); a square fills amber as a line is done (a pop, a soft
  two-note tick), the places found by name and the rest as hints, the land as a bar, READY and the lit
  "▶ THEN CLIMB …" when they're done. At a tower it slides in for 6 s and away; **J** (or the objective line, tapped)
  opens and shuts it; Esc shuts it. The paper, the tape, the stamp and the Caveat font are gone.
- **What to do now** (`Objectives.ts`): one line under the minimap — *EXPLORE THE FORK · 0/2 places · 5/15 % land*,
  *CLIMB FORK LOOKOUT*, *HEAD FOR …* (the nearest region still under fog) — a **marker** in the world on the target (its
  distance; on the screen's edge with an arrow when it's out of view), and the **GPS** to it (only ever a waypoint of
  its own replaced; none within 60 m; its arrival silent).
- **The tips — a first game's tutorial, in the game** (`Objectives.ts`, `oth.tutorial`): 1 drive (the keys or the
  pads) → 2 to the nearest tower → 3 fill its notes (a marker on its nearest unfound place — the first region only) →
  4 climb → 5 the map for the next. ✕ skips them; after them the line goes on by itself. `?tips=1` on a harness run.
- **How to play** (`HowTo.ts`, `oth.howto`): four cards (explore, the notes, the tower, money and repairs) and this
  device's controls; shown at the first game, and from the title and the pause menu. Any key closes it (a driving key
  goes on to the car), a tap outside it too — no extra click between PLAY and the game.
- **The start**: the car faces the track ~35 m on (it faced 16 m on: W held left the bending track into a boulder —
  an axle bent and a tyre burst in a new player's first five seconds; `Vehicle.ts startOf`).
- **CrazyGames** (`platform.ts`): the SDK v3 only when framed (or `?sdk=1`; `?sdk=0` never) — loading start/stop,
  gameplay start when in control / stop in the pause menu / start on resume, happytime when a region's surveyed, its
  mute over the Sound setting (and M), its device type over touch detection (a touchscreen laptop gets the keyboard
  HUD), no fullscreen button of ours there. Relative paths everywhere (`paths.ts asset()`, vite `base: './'`), the fonts
  self-hosted, iOS's interrupted audio woken on a touch.

**Checked** (`guidetest.mjs`, `sizes.mjs`, `sdktest.mjs`, `subdl.mjs`, `hz.mjs`, `abobj.mjs` in the session's
scratchpad):
- the tips played through (12/12), the notes (notetest 8/8);
- the 8 desktop sizes and 800×450 / 1080×607 / 450×800 touch (no text under 11 px, nothing off screen, nothing over the
  minimap or the touch buttons);
- the SDK (`local`): loadingStart → loadingStop → gameplayStart, pause → stop, resume → start, no button of ours;
- the build served from `/games/ridgewild/`: nothing asked for outside it, **8.57 MB (gzip) in 39 requests to
  gameplayStart** (HIGH and ULTRA; + the title's picture ≤ 0.33 MB) — CrazyGames: ≤ 50, the mobile homepage ≤ 20;
- physics the same at 60 and 170 fps (52.0–52.3 m in 300 fixed steps);
- the cost: none measurable (below).
- **everything again** after it: explore 20/20, notetest 8/8 (moved to the panel and the line), kittest 9/9, fixui 9/9,
  radarui 12/12 (it found the line over a phone's minimap for up to 2 s after the tab brought it back — a
  ResizeObserver on the minimap and its tab now moves the line at once), newgame 10/10 (How to play on the title),
  damagetest all, behindtest 13/13, coopfix 4/4, coopsession all (at 6 players; its "sat in the car" count took a
  player driving their own car near by for a passenger — it counts A's seats now; at 10 on this one laptop GPU the
  tenth game's buffers fail: the machine, not the game).

**Still open**: a real Chromebook (the CPU ×4 stand-in: ~26 ms a frame at LOW, the game's own CPU cost, unchanged by
this); a real iPhone for the audio's wake-up; CrazyGames' own QA tool on the uploaded build. Driven hard off the track
at 65 km/h, a hop's landing bends an axle (the damage's `landing.bendFrom` 6.2 m/s) — by design, the user's to judge.

## 2026-11-29 (5) — Alt for the cursor, the quests, the tour

The user: *"like Genshin Impact, Alt lets the mouse move so you can click buttons; the left side shows tips but I can't
click it or see details — like Genshin's quests; and instead of How to play at the start, like a website after you
make an account: this is for this, next, next or skip — and when it asks for W, A, S or D nothing else works until you
do it or skip, like Genshin's start"*.

- **Alt** (`mouseLook.ts`): held, the cursor is free (the lock let go, the camera still, the quest line outlined);
  let go, the lock is asked for again (refused without a click: the next key or click takes it). The help line says
  so (`Alt cursor · J quests`).
- **The quests** (`QuestLog.ts`): J, or the quest line clicked (Alt) / tapped. Every region a quest on the left —
  surveyed, ready to climb, in progress, under fog, ▶ the one now, ◆ the one tracked — on the right the one chosen:
  what's asked and why, NOW (the current objective), its steps ticked off with the hints and where, the land as a
  bar, the reward (250 ◆ · the fog cleared · its places), TRACK (the line, the marker and the GPS turn to it —
  `Objectives.track`). ↑ ↓ choose, Enter tracks, J / Esc close; no key reaches the car while it's open. A phone: the
  whole screen, the regions a row of tabs when upright.
- **The tour** (`Tour.ts`, `oth.tour`) in place of How to play at the first game (How to play stays in the title's
  and the pause menu's; the pause menu's TUTORIAL plays the tour again): SHOW steps light one part — the minimap, the
  compass, the quest, the money and kits, the speedometer (a phone: the menu button) — the rest dimmed and not
  clickable, NEXT (Enter) or SKIP TUTORIAL; DO steps are Genshin's prompt — hold W (the cap lit, a bar), A and D, hold
  S, Alt, Tab the map open and shut, J the quests open and shut (a phone: hold GAS, ◀ ▶, hold BRAKE, tap the quest,
  CLOSE — the pad the only hole in the cover) — and only those keys reach the game (`main.ts keyGate`, asked before
  every other listener; a key let go always passes; Esc still pauses). Played through, the tips start at the tower.

**Checked**: `tourtest.mjs` 26/26 (every step; W, D, Tab and a click held back where they should be; the quests by a
click on the line, ↓, Enter → tracked, the line follows it; Alt; the pause menu's TUTORIAL), `tourtouch.mjs` 17/17
(800×450: the card on screen at every step, BRAKE held back on "hold GAS"). Fixed on the way: the body's flag and the
cover shared one class (the HUD went with the cover's `display: none`); the line's show / hide read every 0.4 s (the
tour's last card skipped) — every frame now; the light's box-shadow dim didn't draw — the cover's blocks dim instead.

## 2026-11-29 (6) — the world fog taken out; the frame rate measured where the players are

The user: *"you're using real fog inside the game — I never asked for that; don't use fog inside the game, we have a
fog-like filter, that's enough"*. **The locked regions' fog in the world is gone** — its uniforms, `rfogLocked`, its
share of the fog and its colour (Atmosphere.ts), main.ts's per-frame upload. The haze and the ground mist (the filter)
are as they were; the map's fog and the minimap's are untouched; the reveal's camera shots stay (nothing in the world
to clear). **Don't add fog to the world again** without the user asking.

The frame rate (`slowdrive.mjs` in the session's scratchpad: a phone's or a Chromebook's browser, the game's own
tier, CPU throttled, the car carried along tracks 0, 3, 7 — 0.96 km):
- **no regression**: the build before the explorer's loop (ac37a7e) against now, interleaved, phone CPU ×4 —
  39.6 / 39.9 ms then, 40.2 / 41.1 now; now SMOOTHER (then 22–23 frames over 100 ms a run, p99 105–109; now none, p99
  ~67);
- **the PC** (ULTRA, uncapped, `hitchprof.mjs` way 0, 105 s): median 3.7 ms, one frame ≥ 40 ms; `perfmarks` over six
  ways: 2 hitches (~70 ms), 6 slow spots;
- **the phones and Chromebooks are the gap**: CPU ×4 ~40 ms a frame (~25 fps) — at LOW 38.2, MEDIUM 38.8, HIGH 40.0:
  the tier hardly matters, the floor is the CPU's fixed cost a frame (the scene's sync and the draws ~22 %, the physics
  ~15 %, the world's update ~14 % of the samples); CPU ×6 ~10 fps. Not yet measured on a real device.

## 2026-11-30 (7) — the texts: only what you need

The user: *"check all the texts showing in the game — a lot of them lack meaning and I don't know why they show
randomly; remove the unnecessary ones"* (a screenshot: Hank's Garage's calendar note). Every text the game puts up
was listed (main.ts's 84 toasts, the other modules', the signpost, the notes, the prompt) and kept only if it answers
something you did or you need it to play:
- **gone**: the place NOTES (Sites.ts's story cards, "Note found · n / m" and its 15 ◆) and the WARDENS' WRITING on
  their stones (the cards, "Warden writing read", `wardenScript.ts` — deleted); every part of a blow said ("Axle bent",
  "Tyre burst", "Radiator hit", "Engine damaged", "Wheel torn off" — the speedometer's spanner shows it, and "badly
  damaged — menu › repair kit" is said once when it matters); "Warming up" (the warm-up's toast is laid out hidden now:
  it's there for the symbols' font);
- **plainer**: "the wheel ›" (the action wheel's own name) → "menu ›"; "Turn back — the rest of the country comes later"
  → "The edge of the valley — turn back";
- **when you stop**: the signpost's box — it came up whenever you drove past one;
- **kept**: discoveries and their ◆, the survey and the towers, repairs, camp and rest, the GPS and the autopilot, the
  winch, co-op, the engine dead / on fire / the car wrecked. (`texttest.mjs` in the session's scratchpad: a new game's
  first minute driven hard says only "badly damaged"; stopped at Hank's Garage, no card.)

## 2026-11-30 (8) — the whole country again: the outland played, built after you're driving

The user: *"fix the roads — in the valley it's okay, but the other places have a lot of plain places; make it like the
valley, but check the fps"* — the outland (outside the 4 km box), *"for rocks use our rock texture / shader, no need of
actual rocks"*, and of the ways offered: **on, its trees and bushes built after you're driving**.

- **The map is the whole country by default** (`MapData.outlandOn`; the map worker's `whole`): the valley and the
  outland round it, ±6144 m — its roads, woods, parkland, bushes, the Wardens' ruins and towns, the wonders, the old
  towers. `?outland=0`: the valley alone, as §1 had it. The regions are the valley's five; a point out there is the
  nearest tower's region (`Regions.of`), so the map's fog covers it with that region until its tower's climbed. The
  edge's hold (`Vehicle.edge`, on `map.play`) is at the country's edge now — "The edge of the map — turn back".
- **No rock models out there** (`Rocks.ts OMODELS`): the outland's boulders, boulder fields, crags and ledges,
  outcrops and verge stones are off; the ground's own painted bare rock (Terrain's OBARE patches — the rock shader)
  stays. `?orockmodels=1` brings them back (each still has its own `?orocks= ?zones= ?crags= ?orock2=`).
- **The outland's trees and bushes are placed AFTER THE GAME HAS BEGUN** (`World.outlandJob`, run from main.ts once
  the title's gone and the cave's made, 3 ms a frame — `?obudget=`): `placeTrees` / `placeBushes` take a `part`
  (`'box'` in the load, `'out'` after — every outland cell is on its own seed, so the two are the same trees as one
  run), kept off the places' and ruins' ground as the valley's are, then `Trees.append` / `Bushes.append` number them
  after the valley's — **no valley tree's number moves** (co-op's felled trees are by number; `Gather` fells an
  outland one once it stands, and fells only the valley's: the server's ground is the box). The trunks (`Physics`'
  grid takes the new ones), the GPS's way round them (`Guide.obstaclesChanged`) and the clutter's woods
  (`Clutter.addTrees`) follow. Placed late they stand on the ground as the places' pads left it (placed in the load,
  811 of 417 000 stood where the ground was before the pads). `?olate=0`: all of it in the load (the A/B).
  `__oth.outlandPlaced` says when it's done — `abq`, `drivecam` and `shot.mjs` wait for it.
- **The load's other costs cut, the picture the same**: the places' ground looked up in a 64 m grid (World.ts `open`;
  was every circle for every tree and bush), the lakes' box test before their shore (`MapData.nearLake`), the
  Wardens' keep-off circles in a grid (`Wardens.ts KeepOff` — the plan 247 → 165 ms unthrottled; the sites, the trees
  and the bushes hash the same as before), the map's outland chart painted after the start (`Chart.farGo`) — the
  loading's warm-up of the map painted it whole: 2 s of a phone's load.

**What it costs** (CPU ×4, LOW, the dev server — `loadcost.mjs`, `marks.mjs` in the session's scratchpad):

| | the valley alone (`?outland=0`) | the whole country, everything in the load | now |
|---|---|---|---|
| ready | 13.8 s | ~23 s | 16.5 s |
| the world's build | 2.5 s | 9.7 s | 4.7 s |
| JS heap | 316 MB | 406 MB | 351–380 MB at ready, ~360 MB once the outland's placed |
| download | 50.3 MB | 50.3 MB | 50.3 MB |

The outland's placing after the start: ~29 s of frames at CPU ×4 (3 ms of each), 373 000 trees and their bushes. The
start is in the valley's middle, 1.5 km and more from the outland: it's done long before you can drive there. What's
still in the load for the outland: the Wardens' plan (0.7 s at ×4 — one solid computation, not sliced: run during play
it would freeze a phone for most of a second), their build, the clutter, the landmarks', the map's preparing (the
worker: ~0.6 s more).

## 2026-12-02 (9) — the whole country locked: fifteen regions, the plane on the map, the minimap lean

The user: *"make sure the entire map is hidden, also make all the map locked — now we locked only 4 places, we need to
lock all, and we can add several regions. Also mark the plane's place in the map. Also make sure the minimap is
optimised — only show and render whichever place is showing, and use white and light for it."*

- **Fifteen regions** (`Regions.ts OUTLAND_REGIONS`): the valley's five and the outland's ten, each the land nearer its
  tower than any other's — the outland's own ten towers (outland.py's: each on a levelled pad, a road 11–14 m off;
  climbable as they stand — `climbout.mjs` climbs all ten): Table Rock Country (Granite Watch), Windy Gap, Stag Ridge,
  The Far Country (the World Tree), Hawk's Rest (Skyfall Canyon), Cinder Top, The Lonesome Hills, High Meadow, Thunder
  Knob, Three Valleys. Their ids 5–14 (ids are indices; kept unlocks keep). `?outland=0`: the valley's five alone.
- **The fog over the whole country** (`Regions.half` = `MapData.play`, 6 144 m): the flat fog's canvas and the map's
  fog volume's mask at `FOG_S` = 768² (16 m a pixel; its noise kept as bytes — 1.8 MB, not 7); the outland's places and
  peaks hidden under it on the map and the minimap, its ruins (Landmarks.hidden — the region's); only the 15 towers and
  your plane show through.
- **White and light**: the flat fog 222–255 grey-white, tinted 30 % to the sky's (was 150–220, 65 %); the map's volume
  lifted toward white (its shadows 0.8–0.95 of the sky's fog, plus 0.22; its floor too).
- **The survey's grid** (`Survey.ts`) over the whole country too: 192² cells of 64 m; a save of the box's 64² grid is
  carried in where its cells lie. An outland region's note: 3 of its places and ~400 cells of its land (~1.6 km², what a
  valley region asks) as a share of its own — 8–30 % (`Survey.needOf`). THE SERVER the same (`Ground::play_half`, the
  crew's grid 192², an old `seen` row carried into `seen2` — `cargo test the_old_survey_carried_into_the_whole_country`).
- **Your plane** on the map and the minimap (`Chart.drawPlane`: a white disc, the amber rim, the Kestrel's top view
  turned as it stands — "Your plane"), over the fog; not while you fly it (you're the arrow).
- **The minimap lean** (`Radar.ts`): a view wholly under the fog (`Regions.anyOpen` — the fog's grid read every 4
  pixels) is drawn as the fog alone: no chart, no roads, no places; else no road, path or track lying wholly in locked
  land (`Regions.lineOpen` — each line's regions worked out once, 90 m either side for the fog's frayed edge), no
  outland place under fog. It redraws when a region opens (and 5×/s while one burns) and when your plane moves.
- The quest log: the outland's ten under "Survey the outland".
- **Checked**: `mapfog.mjs` (fifteen regions, the fog over ±6 144 m, only the towers and the plane showing, the outland's
  places hidden till their region opens, the minimap fog-only path); `climbout.mjs` — all ten outland towers climbed
  from the ladder's foot, the survey, the region unlocked, paid, its places on the map (22–92 each); `coopsurvey.mjs`
  on the new server (the crew's grid 192 cells, a newcomer after a restart told); an old save's 64² survey and unlocks
  carried in, each cell where it lay.
- **Costs** (this laptop; ×4 CPU throttle in brackets): the flat fog's memory 2.4 MB; its whole repaint 8 ms (33) — was
  48 (105) as a per-pixel `seenAlpha`: one tight pass now, 32-bit stores; AN UNLOCK repaints only the regions opened
  (1.4 ms, its box alone sent up — a burn's start repaints nothing); the warm-up a slice a frame, the fog's first
  paint too, its worst frame 3 ms (16) — `finishBase` was 32 ms in one frame; till it's painted the minimap shows
  the fog plain (no frame builds it whole). The minimap's redraw: all fog 0.2 ms; land showing 0.8–1.4 ms (3.6–4.6);
  the map's 1.1–1.4 ms (5–8.5) — at 5 a second.
