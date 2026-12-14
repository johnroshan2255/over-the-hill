/**
 * WHERE A NEW GAME STARTS (2026-12-04 — the user: "when i start a new game, i start from a road, which is too boring —
 * i want it to be a really good place, the car parked like a lake side with good lighting"; then: "use the rock texture
 * / shader we have and make some place look rocky — remove those rocks [the boulders put there]; the place must have a
 * road to the main road"; "put a small tower near me and some wooden things — make it look like something is there"):
 *
 * the valley's new game puts the car on the big lake's north shore, west of the Lakeside Shack, on the grass by the
 * outpost's camp and tower FACING THE LAKE (round 3, the user's word — main.ts: a new game's hour was 12, 17:00 since 12-05: golden hour), beside
 *  - THE SHORE ROAD: a dirt road along the shore in front of the cars to the main track's end by the shack (startGround:
 *    graded as the dead ends' joins are, one of the outland's kind of road — painted, the grass and woods keep off, the
 *    GPS routes over it);
 *  - (ROCKY GROUND lifted and painted inland was made here and taken out the same day — the user: "the new rock you
 *    created today is still in the game, remove that"; no rock added at the start, models or ground);
 *  - AN OUTPOST (Wardens.ts — the Wardens' own kit): a small timber watchtower, a camp with its tent and a fire
 *    burning, crates and barrels, a fingerpost where the road begins.
 * (Facing the lake, W held crosses the road and the beach into the water, ~20 m off — the user asked for the view.)
 * Places are given in one FRAME (metres ahead, metres to the right of the first spot) and turned into the world's.
 * A map not listed starts on its first track (Vehicle.ts startOf).
 */
export interface StartSpot {
  /** the car: where it stands and its heading (Vehicle's: 0 faces −z — in-game north) — bay 0's */
  car: { x: number; z: number; heading: number }
  /** THE BAYS (2026-12-04 — the user: "in multiplayer limit it to 4 users in a room, and make sure even if 4 come at the
   *  same time we have space for all 4 — no car overlapping or one above another; like a small ground for 4 people,
   *  in solo the other places empty"): four parking places side by side, 4.5 m apart, all facing the lake — solo
   *  takes bay 0, a co-op player the one the server gives them (world.rs `Member::bay`, the `bay` event) */
  bays: { x: number; z: number; heading: number }[]
  /** the bays' ground: a line under all four, LEVELLED (graded as the road is) — left grass, not laid as a road */
  pad: [number, number][]
  /** the road from the car to the main track (world x, z — its last point on the track) */
  road: [number, number][]
  /** the outpost's pieces (Wardens' kinds): kind, x, z, turn (rad — the piece's +z toward (sin, cos)), scale */
  camp: [string, number, number, number, number][]
  /** a few CLUMPS of wildflowers about the camp (Flowers.ts): x, z, kind (0 white daisies, 1 yellow, 2 red cups,
   *  3 orange, 4 lupines) — off the bays, the road and the chase cameras' ground behind the cars */
  flowers?: [number, number, number][]
  /** THE MOUNDS (2026-12-05 — the user marked them on the new game's view: "some small terrain lifting"): grassy knolls
   *  — world x, z, radius, height (m over the ground there) — ON THE LAND behind the beach (the user: "small bumps on
   *  the land", not the water): a row of four past the fingerpost — three small ones on the strip between the shore track
   *  and the beach —, one west of the camp, two east of the bridge; each on ground ≥ 0.5 m over the lake, off the sand,
   *  ≥ 5.5 m from a road's line and clear of a narrow way's edge (the big ones 3 m past their foot and 2 m round it, the
   *  strip's small ones 1 m), clear of the outpost, the bays, the bridge
   *  and the hill race's start (mapPrep startMounds: faded out under 0.8 m over the lake — the waterline never moves) */
  mounds?: [number, number, number, number][]
  /** WHERE A NEW GAME PUTS YOU (2026-12-09 — the user's screenshot: "when the player starts a new game I want him to be
   *  here … the exact view, the sunlight and all"), over `car`: the car, the hour, and the chase camera's view held
   *  round the car (orbit and pitch, rad — ChaseCam.hold) till the player drives or turns it. The lake's outpost, its
   *  road and bays stay in the world as they were. */
  spawn?: { x: number; z: number; heading: number; hour: number; orbit: number; pitch: number; dist?: number }
  /** A NEW GAME'S FIRST CRATES (Crates.starter): x, z, ◆ — on the first stretch of the GPS's way from the spawn */
  starters?: [number, number, number][]
  /** THE KNOLL'S PAD (2026-12-11 — co-op newcomers set down round the host on the knoll's rock slid 5–38 m: docs/REST.md
   *  §0): x, z, r, edge — the crown within r m broadened, its top kept (mapPrep.knollPad: the first view as it was), back
   *  to the ground over the next `edge` m; the rock's outcrops kept off it (mapPrep.startGround, rockOutcrops). Four cars round
   *  the host — main.ts byHost's slots, 7 m beside and 12 m behind — stand on it. ?knollpad=0: as it was (the A/B). */
  crown?: [number, number, number, number]
}

/** THE FRAME everything here is given in: the first spot the car stood (along the shore, facing ENE) */
const CAR = { x: -438.3, z: -1261.8, heading: -1.919 }
// (the frame: ahead F, right R — the lake to the left, −R)
const F: [number, number] = [-Math.sin(CAR.heading), -Math.cos(CAR.heading)], R: [number, number] = [-F[1], F[0]]
const at = (ahead: number, right: number): [number, number] => [+(CAR.x + F[0] * ahead + R[0] * right).toFixed(1), +(CAR.z + F[1] * ahead + R[1] * right).toFixed(1)]
/** a turn facing the way (ahead, right) points */
const face = (ahead: number, right: number) => +Math.atan2(F[0] * ahead + R[0] * right, F[1] * ahead + R[1] * right).toFixed(3)

/** a bay on the grass by the camp, its car FACING THE LAKE (−R: the frame's heading turned a quarter left) */
const BAY_R = 8
const bay = (ahead: number) => { const [x, z] = at(ahead, BAY_R); return { x, z, heading: +(CAR.heading + Math.PI / 2).toFixed(3) } }
const BAYS = [bay(36), bay(40.5), bay(31.5), bay(45)]

export const START_SPOTS: Record<string, StartSpot> = {
  valley: {
    // (the knoll on the ridge west of the lake — rock, ~170 m up, 790 m WNW of the Lakeside Shack: the car broadside
    //  facing WSW, the camera off its right side looking SE over the haze to the far peaks, the lake to the left —
    //  at 06:33, the low sun from the left; found from the user's screenshot by its compass and the shack's distance)
    // (… that night, the user's second picture — "zoom out a bit more, show like this": 26 m off (the normal 9 m once
    //  it drives off), from a little higher, the view ~15° further east — the sun up to its left, the lake past the
    //  knoll's left shoulder; 06:57 — matched by its compass, the car's size and place on the screen)
    // (2026-12-15 — the user: "right now in solo we spawn at a rock; spawn at the first tower, and Hank tells him how to
    //  unlock it" — Tutorial.ts: on the dirt road 220 m under FORK LOOKOUT, The Fork's tower (the GPS's way there 504 m),
    //  facing down the road it takes, at 09:00. The knoll's view, its pad and its crates were the one before)
    spawn: { x: -245, z: -341, heading: 1.02, hour: 9, orbit: 0, pitch: 0.16, dist: 12 },
    // (the first straight AHEAD of the car — it faces WSW, off the knoll onto a bench 8 m down, 40 m on: W alone reaches
    //  it; the second on the natural right-hand sweep back round the knoll's north side (no three-point turn); the third
    //  ~95 m on east along the knoll's north shoulder — the open line the autopilot takes (the hillside straight down to
    //  the track below is rough and wooded: 100 s round it, firstminute.mjs) — on towards Lookout Peak, the first tower)
    // (the tutorial puts its own on the way — Tutorial.ts; these were the knoll's)
    starters: [],
    // (round the spawn: the slots 7 m beside and 12 m behind the host, each tested 3 m round — 17 m; eased out over 18)
    crown: [-1084, -1476, 17, 18],
    car: BAYS[0],
    // (2026-12-04, round 3 — the user: "put me and the others near the tower and camp, in the grass, facing the lake":
    //  a row of four on the flat turf between the shore road and the camp, 4.5 m apart, their noses 2 m short of the
    //  road; bay 0 in the middle, the camp off its left end, the tower at its right end — beside the
    //  row, never behind a car: a chase camera stands 6 m back)
    bays: BAYS,
    pad: [at(29, BAY_R), at(47.5, BAY_R)],
    // (from 9 m behind the car — a turning space by the water — on along the shore, bending up to the main track's
    //  end at (−316.3, −1200), 38 m north of the shack)
    road: [at(-9, 0), at(0, 0), at(20, 0.5), at(42, 1.5), at(64, 4), at(85, 9), at(104, 16), at(118, 22), [-316.3, -1200]],
    camp: [
      // the tower at the row's right end, its ladder to the road; the camp off its left end; the stores; the fingerpost at the road's head (on the lake's side)
      ['watch', ...at(52.5, 12.5), face(0, -1), 1],
      ['camp', ...at(22, 14), face(0, -1), 1],
      ['crate', ...at(19, 15.5), face(1, 0.2), 1],
      ['crate', ...at(19.8, 16.3), face(1, -0.3), 0.9],
      ['crate', ...at(18.6, 16.6), face(1, 0.5), 1.05],
      ['barrel', ...at(21.5, 16.2), 0.4, 1],
      ['barrel', ...at(22.2, 16.9), 2.1, 1],
      ['barrel', ...at(50.2, 10.2), 1.2, 1],
      ['crate', ...at(55.3, 10.6), face(1, 0.1), 1],
      ['fingerpost', ...at(4, -4.6), face(1, 0), 1],
    ],
    // (in the gaps between the cars' noses — in the first view, by the car —; by the road's head, behind the camp, by
    //  the tower — off the camp's floor, where the grass is kept short, and off the road's short verge: as tall as the grass)
    // (the user's three marks, projected from their screenshot onto the ground: the west shore past the road's head and
    //  the fingerpost, ~40–100 m off, 3–6.5 m; west of the camp, ~2.5 m; the shore east of the bridge, between the road
    //  and the water, ~4 m — clear of the road, the bridge's end, the camp and the bays)
    mounds: [[-519, -1273, 10, 4.6], [-499, -1271, 6, 2.8], [-487, -1268, 4, 2], [-475, -1262, 4, 2], [-481, -1250, 10, 4.8], [-384, -1216, 9, 4.2], [-312, -1219, 6, 3]],
    flowers: [[...at(33.7, 6.3), 0], [...at(42.7, 6.3), 2], [...at(10, 8), 1], [...at(31, 23), 4], [...at(60, 9), 3], [...at(40, 21), 1], [...at(12, 17), 0]],
  },
}
