import { N as PN, paintRG } from './paintNoise'

/**
 * THE WETLANDS' SHAPE ON THE CPU (2026-12-12 — docs/PLAN_wetland.md): Terrain.ts wetShape's copy, read the same way from
 * the same paint noise (paintNoise samplePaint) — where the ground shows water the tyres find it, the placers keep out of
 * it. zone: the wetland's 0 … 1 (MapData.wetZone). out[0] the water, out[1] the bank (the water inside it).
 *
 * REAL WATER IN BASINS (2026-12-13 — the user's screenshot: "see its not water, just blue colour with a white border …
 * each watery place must be in a basin … add actual water"): the pools are DUG into the ground at load (mapPrep
 * carveWetlands — WET_DEPTH at their hearts, the clay banks sloping down to them) and the game's own pond water lies in
 * them (Water.ts, a sheet WET_MARGIN under the ground as it was: the banks cut it off where they stand over it).
 * fine: the valley's box (its 2 m grid) — the 13 m noise's islands; the outland (8 m) has the 47 m one alone.
 */
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** The world grid's normals' A carries the outland's dryness AND its wetness: above it the dryness, below the wetness. */
export const WET_A = 0.35
/** How deep a pool's water is at its heart (m) — a wade, not a swim. */
export const WET_DEPTH = 0.48
/** The water's level under the ground as it was, smoothed (m) — a pool's surface lies level, not on every bump. */
export const WET_MARGIN = 0.1
/** The waterline: the pattern's value where the water begins (the paint's water edge, 0.615 … 0.625). */
export const WET_VW = 0.62
/** How far the banks round a pool stand over its water at least (m): the ground raised there where it dips. */
export const WET_LIP = 0.05
/** How far in from the valley's box edge (m), each side, the wetlands keep away — the two grids' pools never meet there. */
export const WET_RIM = 150

/** One channel of the paint noise at (u, v), bilinear and wrapped — as the GPU reads PAINT_TEX (paintNoise samplePaint,
 *  one channel: the dig reads it at millions of points). */
let PD: Uint8Array | null = null, PS = 4
function paint1(u: number, v: number, ch: number): number {
  if (!PD) { const t = paintRG(); PD = t.d; PS = t.stride }
  const d = PD, S = PS, x = u * PN - 0.5, y = v * PN - 0.5, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
  const x0 = ix & (PN - 1), y0 = iy & (PN - 1), x1 = (x0 + 1) & (PN - 1), y1 = (y0 + 1) & (PN - 1)
  const a = d[(y0 * PN + x0) * S + ch], b = d[(y0 * PN + x1) * S + ch], c = d[(y1 * PN + x0) * S + ch], e = d[(y1 * PN + x1) * S + ch]
  return ((a + (b - a) * fx) * (1 - fy) + (c + (e - c) * fx) * fy) / 255
}
/** The pattern's value at (x, z): the zone broken by the paint's noise (and, in the box, its ~13 m one). The noise tiles
 *  every 47 m in the box — its shapes 5–6 m across, the 2 m grid digs them —, every 188 m out in the outland: its 8 m
 *  grid can't dig 5 m shapes (a pool painted, its points either side dry: the mud showing); four times larger, 20–40 m. */
export const WET_TILE_BOX = 47, WET_TILE_OUT = 188
// ONE MARSH, NOT PUDDLES (2026-12-13, the user's screenshots: "i said i want clustered" — small pools dotted over the grass
// with wide clay rims, against their picture: a sheet of water with grass islands in it). The zone sharpened (zc: a
// wetland is one or it isn't — no thin fringe of stray puddles), its heart ~70 % water round islands 20–40 m across (the
// 188 m noise, both grids — its values' spread ~0.11: ×3.1), the box's 47 m noise for islets and its 13 m one for the
// ragged edge; nothing past the zone (−0.5 outside it)
export const WET_SLOPE = 3.1
export function wetV(x: number, z: number, zone: number, fine: boolean): number {
  const zc = sm(0.1, 0.35, zone)   // (the zone rarely reaches 1 — most of a wetland is 0.2–0.5)
  let a = paint1(x / WET_TILE_OUT + 0.13, z / WET_TILE_OUT + 0.71, 1)   // (Terrain.ts the same)
  if (fine) a += (paint1(x / WET_TILE_BOX + 0.29, z / WET_TILE_BOX + 0.47, 0) - 0.5) * 0.3
  const v = zc * 1.0 + (a - 0.5) * WET_SLOPE - (1 - zc) * 0.5
  return fine && v > 0.3 ? v + (paint1(x / 13 + 0.57, z / 13 + 0.29, 0) - 0.5) * 0.45 : v
}
/** How deep the water over a pool's bed (m) where the pattern is v: none at the waterline (WET_VW), WET_DEPTH at its
 *  heart — mapPrep.carveWetlands digs the bed so far under the level; 0: not in a pool. */
export function wetDepth(v: number): number {
  return v <= WET_VW ? 0 : 0.02 + (WET_DEPTH - 0.02) * sm(WET_VW, 0.8, v)
}
/** The water's depth over the ground SIGNED and smooth across the waterline (m): wetDepth in a pool, below the waterline
 *  the bank's rise over the level (negative) — so a sheet's vertices and the dug ground cross zero where the pattern does,
 *  between grid points: a smooth curved shore, never the grid's sawtooth (2026-12-13: a point dug 3 cm, its neighbour
 *  raised 5 cm: the edge half-way, teeth 4 m long, the foam along them) */
export function wetSigned(v: number): number {
  return v >= WET_VW + 0.01 ? wetDepth(v) : (v - WET_VW) * 2
}
export function wetShape(x: number, z: number, zone: number, out: [number, number], fine = true): [number, number] {
  if (zone < 0.02) { out[0] = out[1] = 0; return out }
  const v = wetV(x, z, zone, fine)
  // (the clay bank from 0.45 in the box; out in the outland its pattern four times larger, a band of v four times wider in
  //  metres — from 0.57 there: the same ~1–2 m of clay, never a pool's worth of bare clay with no water in it)
  // (the clay a narrow band now, ~2 m: the pictures' grass runs to the water's white line)
  out[0] = sm(0.615, 0.625, v); out[1] = sm(0.56, 0.6, v)
  return out
}
/** The world grid's normals' A (the outland's dryness and wetness in one — WET_A): the wetland's zone. */
export const wetOfA = (a: number) => Math.min(1, Math.max(0, 1 - a / WET_A))
/** … and the dryness as it was before the wetlands shared the channel. */
export const dryOfA = (a: number) => Math.min(1, Math.max(0, (a - WET_A) / (1 - WET_A)))
/** The GLSL's constants. */
export const WET_A_GLSL = `const float WET_A = ${WET_A.toFixed(3)};`
