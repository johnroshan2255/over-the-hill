/**
 * THE GREY BANK (2026-12-19 — the user, with a picture of a jeep on a dirt track under a wall of big grey low-poly
 * boulders in golden grass: "low-poly boulders and cliff walls deeply embedded into the terrain so the ground smoothly
 * wraps around and flows over the top edges of the rocks … soft, matte shading, sharp faceted silhouettes … steep faces
 * exposed, the terrain covering upward-facing ledges … the intersections dressed with grass tufts, bushes and pebbles …
 * simple colliders so vehicles stop cleanly … make one single place like this"): ONE place, on the valley's main track
 * 1 km east of the knoll where a new game starts, where it bends round the foot of a golden bank above the river
 * (−205, −1065). Its layout here — pure, no map: the map's worker (mapPrep.bluffGround — the bank raised to the rocks'
 * tops behind them, its grass gold, no painted rock) and the game (Rocks — the boulders, their stones and pebbles;
 * World — the bushes) read the same numbers.
 *   - THE WALL: a row of big faceted blocks along the track's inner side, their faces 5.2 m from its middle (a 2.4 m
 *     shoulder), 2.8–5.6 m of face showing, sunk 42 % into the ground, overlapping into one wall; a second row of taller
 *     blocks stepping up behind it on most of its length (the picture's cliff).
 *   - Its ends taper into the bank.  `?bluff=0`: none of it (the A/B).
 *   - THE BOULDERS (later that day — the user: "too sharp … not boxy … just its edges rounded", a picture, "all same
 *     shape … refer that", "don't make it too much low poly, make it different shape"): twelve made in Blender
 *     (scripts/oth/greybank.py → greyBankShapes.ts), two of each kind — long, column, chunk, wedge, slab, block —
 *     each its own bend and broken faces, its edges bevelled. THE GROUND OVER THEIR TOPS: real terrain, the grass on it
 *     (mapPrep.bluffGround: laid to each boulder as drawn — a 45° ramp up behind its face, inside it, the turf over its
 *     top behind its crest), only a lip of each top bare.
 */
import { GREY_BANK_FT } from './greyBankFt'

/** The track's middle along the place (meta.trails.lines[0] points 611–631, south-bound), x, z. Re-route the roads
 *  (scripts/oth/reroute.mjs) and this is to be measured again. */
const ROAD: [number, number][] = [
  [-198.7, -1028.3], [-196.6, -1032], [-194.8, -1035.8], [-193.5, -1039.8], [-192.5, -1044], [-191.9, -1048.3], [-191.8, -1052.8],
  [-192, -1057.5], [-192.6, -1062], [-193.6, -1066.5], [-195, -1070.8], [-196.6, -1075], [-198.3, -1079], [-200.3, -1083],
  [-202.4, -1086.8], [-204.7, -1090.5], [-207.2, -1094], [-209.8, -1097.3], [-212.6, -1100.5], [-215.5, -1103.5], [-218.5, -1106.5],
]
/** The faces' line: this far from the track's middle, on the bank's side (its inner side: (tz, −tx) of its way). */
export const FACE_OFF = 5.2

/** The faces' line, x, z, every road point moved FACE_OFF toward the bank (its normal the mean of its two segments'). */
export const FACE: [number, number][] = ROAD.map(([x, z], i) => {
  const a = ROAD[Math.max(0, i - 1)], b = ROAD[Math.min(ROAD.length - 1, i + 1)]
  let tx = b[0] - a[0], tz = b[1] - a[1]
  const l = Math.hypot(tx, tz); tx /= l; tz /= l
  return [x + tz * FACE_OFF, z - tx * FACE_OFF]
})
const CUM: number[] = [0]
for (let i = 1; i < FACE.length; i++) CUM.push(CUM[i - 1] + Math.hypot(FACE[i][0] - FACE[i - 1][0], FACE[i][1] - FACE[i - 1][1]))
/** The faces' line's length, m. */
export const LEN = CUM[CUM.length - 1]
/** Its box (x0, z0, x1, z1), with `pad` m round it. */
export function bluffBox(pad: number): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
  for (const [x, z] of FACE) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z) }
  return [x0 - pad, z0 - pad, x1 + pad, z1 + pad]
}

/** (x, z) in the place's own frame: s along the faces' line (m, 0 at its north end; < 0 or > LEN past its ends), d across
 *  it (m, + into the bank, − toward the track), and the line's way there (tx, tz). */
export function frame(x: number, z: number): { s: number; d: number; tx: number; tz: number } {
  let best = Infinity, s = 0, d = 0, tx = 1, tz = 0
  for (let i = 0; i + 1 < FACE.length; i++) {
    const [ax, az] = FACE[i], [bx, bz] = FACE[i + 1], ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez), ux = ex / L, uz = ez / L
    const first = i === 0, last = i + 2 === FACE.length
    let t = (x - ax) * ux + (z - az) * uz
    if (!first) t = Math.max(0, t)
    if (!last) t = Math.min(L, t)
    const px = ax + ux * t, pz = az + uz * t, q = Math.hypot(x - px, z - pz)
    if (q < best) { best = q; s = CUM[i] + t; tx = ux; tz = uz; d = (x - px) * uz - (z - pz) * ux }
  }
  return { s, d, tx, tz }
}
/** The point s along the faces' line, d across (+ into the bank). */
export function at(s: number, d: number): [number, number] {
  let i = 0
  while (i + 2 < FACE.length && CUM[i + 1] < s) i++
  const [ax, az] = FACE[i], [bx, bz] = FACE[i + 1], L = CUM[i + 1] - CUM[i], ux = (bx - ax) / L, uz = (bz - az) / L, t = s - CUM[i]
  return [ax + ux * t + uz * d, az + uz * t - ux * d]
}

/** A block of the wall: its middle s along the line and d into the bank, its length l (along), depth dp (across), the
 *  face it shows h (m over the ground at its foot), its turn off the line (rad), its shape (0 … FACETS − 1), the row
 *  (0 the front, 1 the one stepping up behind). */
export interface BluffRock { s: number; d: number; l: number; dp: number; h: number; turn: number; tilt: number; v: number; row: 0 | 1 }
/** The boulders' shapes (greyBankShapes.ts — the review's thirteen, WALL's order). */
export const FACETS = GREY_BANK_FT.length
/** How much of a block is under the ground (deeply embedded). */
export const SINK = 0.35

/** A block's depth across the line (m). */
export const depthOf = (b: BluffRock): number => b.dp
/** Its FRONT FACE (d across), and where its foot is read: 0.6 m before it. */
export const faceD = (b: BluffRock): number => b.d - b.dp * 0.5
export const footD = (b: BluffRock): number => faceD(b) - 0.6
/** The ground at a block's foot: the lowest along its foot line (`ground`: the map's worker's grid or the game's map —
 *  the two read it alike). */
export function footOf(b: BluffRock, ground: (x: number, z: number) => number): number {
  let foot = Infinity
  for (let t = -0.4; t <= 0.4; t += 0.2) { const [x, z] = at(b.s + t * b.l, footD(b)); foot = Math.min(foot, ground(x, z)) }
  return foot
}
/** The turf's thickness over a block's top (m). */
export const TURF = 0.3
/** Where the turf over a block's top begins, d across: just behind its top front edge (greyBankFt.ts) — the review's. */
export const lipOf = (b: BluffRock): number => faceD(b) + GREY_BANK_FT[b.v] * b.dp + 0.75
/** How far back from its face a block's top is left BARE (m): the grass kept off it (Rocks' footprint). */
export const bareOf = (b: BluffRock): number => lipOf(b) - faceD(b) + 0.2

/** THE GROUND OVER A BLOCK (the review's, bank2.py layer): steep INSIDE it — from nothing 30 % into its depth (behind
 *  its face, whatever its lean) — to its top + TURF just behind its top front edge, then the bank rising gently on;
 *  −Infinity in front of that. `foot`: footOf. */
export function turfOver(b: BluffRock, foot: number, d: number): number {
  const a = faceD(b) + 0.3 * b.dp, e = Math.max(lipOf(b), a + 0.6), top = foot + b.h + TURF
  if (d < a) return -Infinity
  if (d < e) return foot + (top - foot) * (d - a) / (e - a)
  return top + 0.22 * (d - e)
}

/** Each block drawn this much longer than its place on the line: their tops narrow (taper, the broken faces), and side
 *  by side at their own lengths they stood apart as teeth — the user: "must be connected". */
const WIDEN = 1.22

/** A block as placed (Rocks draws it so, mapPrep lays the ground to it): its middle, turn (rad), tilt and size (m) —
 *  `foot`: footOf. */
export function poseOf(b: BluffRock, foot: number): { x: number; y: number; z: number; rot: number; tilt: number; sx: number; sy: number; sz: number } {
  const T = b.h / (1 - SINK), [x, z] = at(b.s, b.d), f = frame(x, z)
  return { x, y: foot + b.h - T * 0.5, z, rot: Math.atan2(-f.tz, f.tx) + b.turn, tilt: b.tilt, sx: b.l * WIDEN, sy: T, sz: b.dp }
}

/** THE WALL (2026-12-19): the review's (~/Downloads/grey-bank-review-3 — "this is okay"), laid out in the game ("must be
 *  connected like the reference … it must look like that"), then FEWER AND WIDER ("instead of using too many rocks use
 *  wider rocks, wider and different shaped"; then "a bit wider, more height, all connected, no gap"): ten along the front,
 *  8–11 m each and 5–7 m high, overlapping, their faces in one line ("the continuous look"), and four on
 *  the bank behind
 *  — s0 (m along the line), length, its face's distance back y0, depth, the face it shows, its turn; each its own
 *  shape (greyBankShapes.ts, the same order: long, chunk, wedge, block). */
const WALL: [number, number, number, number, number, number][] = [
  [1.5, 11.0, 0.4, 6.5, 5.2, 0.02], [11.5, 8.0, 0.6, 5.5, 5.8, -0.02], [18.5, 8.5, 0.4, 5.0, 5.4, 0.03],
  [26.0, 8.5, 0.7, 5.5, 6.6, -0.02], [33.5, 9.5, 0.5, 6.0, 5.2, 0.02], [42.0, 8.5, 0.8, 6.0, 6.8, -0.03],
  [49.5, 8.0, 0.6, 5.0, 6.0, 0.02], [56.5, 9.0, 0.7, 6.0, 6.2, -0.02], [64.5, 8.0, 0.5, 5.0, 5.6, 0.03],
  [71.5, 8.5, 0.6, 6.5, 5.2, -0.02],
  [13.0, 10.0, 6.5, 6.0, 3.8, 0.08], [29.5, 9.0, 6.8, 5.5, 4.2, -0.05], [44.5, 10.0, 7.0, 6.0, 3.8, 0.03],
  [58.5, 11.0, 6.6, 6.0, 4.0, -0.06],
]

let memo: BluffRock[] | null = null
/** The wall's blocks, as WALL. */
export function bluffRocks(): BluffRock[] {
  if (memo) return memo
  return (memo = WALL.map(([s0, l, y0, dp, h, turn], i) => {
    const face = y0 - 0.9
    return { s: s0 + l * 0.5, d: face + dp * 0.5, l, dp, h, turn, tilt: 0.03 * ((i % 3) - 1), v: i, row: y0 < 3 ? 0 : 1 }
  }))
}

/** The bushes at the wall's foot and on the bank over it: s, d, size (m), kind (Bushes: 0 round, 1 tall, 2 flowering). */
export function bluffBushes(): [number, number, number, number][] {
  let q = 0xb05e5
  const rnd = () => ((q = (Math.imul(q ^ (q >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const out: [number, number, number, number][] = []
  // (at the foot, on the shoulder between the faces and the track, in twos and threes — 2026-12-19, the user: "put some
  //  bushes too, to make it natural": closer)
  for (let s = 3 + rnd() * 4; s < LEN - 3; s += 5 + rnd() * 6) {
    const n = 1 + Math.floor(rnd() * 3)
    for (let k = 0; k < n; k++) out.push([s + (rnd() - 0.5) * 3, -0.5 - rnd() * 0.9, 0.55 + 0.45 * rnd(), rnd() < 0.25 ? 1 : 0])
  }
  // (on the turf over the boulders' tops, behind each one's bare lip; in the gaps between them; and at the row
  //  behind's foot)
  for (const b of bluffRocks()) {
    const back = faceD(b) + bareOf(b) + 0.6
    if (rnd() < 0.8) out.push([b.s + (rnd() - 0.5) * b.l * 0.6, back + rnd() * 1.6, 0.6 + 0.6 * rnd(), rnd() < 0.3 ? 1 : 0])
    if (b.row === 0 && rnd() < 0.6) out.push([b.s + b.l * 0.5 * (rnd() < 0.5 ? -1 : 1), 0.8 + rnd() * 1.5, 0.5 + 0.5 * rnd(), 0])
    if (b.row === 1 && rnd() < 0.7) out.push([b.s + (rnd() - 0.5) * b.l, faceD(b) - 0.8 - rnd() * 1.2, 0.6 + 0.5 * rnd(), rnd() < 0.25 ? 1 : 0])
  }
  // (on the bank over the wall, along its rim)
  for (let s = 4 + rnd() * 8; s < LEN - 4; s += 5 + rnd() * 7) out.push([s, 12 + rnd() * 10, 0.8 + 0.8 * rnd(), rnd() < 0.3 ? 1 : 0])
  return out
}

/** The stones at the wall's foot: s, d, size (m), small (true: a pebble — no collider, the grass over it). */
export function bluffStones(): [number, number, number, boolean][] {
  let q = 0x570e5
  const rnd = () => ((q = (Math.imul(q ^ (q >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const out: [number, number, number, boolean][] = []
  for (let s = 3 + rnd() * 5; s < LEN - 3; s += 10 + rnd() * 9) out.push([s, -0.6 - rnd() * 0.6, 0.55 + 0.5 * rnd(), false])
  for (let k = 0; k < 70; k++) out.push([2 + rnd() * (LEN - 4), -0.2 - rnd() * 1.6, 0.12 + 0.26 * rnd() ** 1.5, true])
  return out
}
