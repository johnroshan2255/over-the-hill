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
/** THE LAKE COUNTRY'S PATTERN (2026-12-17 — docs/PLAN_lakeland.md; the user: "many lakes with land between … bigger,
 *  connected to a big lake"): the marsh's one 188 m noise (a district of 10 km² would show it repeat ~280 times) gone for
 *  three reads at tiles that never line up — 731 m, 263 m, 97 m (each the paint's fbm: shapes from a quarter of its tile
 *  down to a sixtieth — lakes 15 m … ~600 m, lobed and ragged), the box's 2 m ground a 47 m one more for its shores.
 *  Their sum's spread ~0.089 (the paint's channels: sd 0.152 R, 0.134 G), × LAKE_K — ~0.3. The zone moves it: half the
 *  ground water where the zone is 0.7, ~80 % at 1 (next to the big water), ~20 % at 0.4, a few small lakes at its fringe. */
export const WET_TILE_A = 731, WET_TILE_B = 263, WET_TILE_C = 97, WET_TILE_BOX = 47
export const LAKE_K = 3.4
export function wetV(x: number, z: number, zone: number, fine: boolean): number {
  if (zone < 0.02) return -1
  // (GREYWATER MARSH — 2026-12-17, the user's map: MANY SMALL POOLS close together, never a few big lakes: the 97 m tile
  //  most of it now, the 731 m one a slow drift — the spread the same, ~0.085)
  // (… and ERODED, never capsules — 2026-12-17, the user's map: "all look naturally eroded shapes": the ground WARPED
  //  ±35 m by a 173 m noise before the pools are read — bays, necks, channels joining them —, and a 61 m layer on top for
  //  their ragged shores)
  const wx = x + (paint1(x / 173 + 0.41, z / 173 + 0.05, 0) - 0.5) * 70, wz = z + (paint1(x / 173 + 0.83, z / 173 + 0.29, 1) - 0.5) * 70
  let a = (paint1(x / WET_TILE_A + 0.13, z / WET_TILE_A + 0.71, 1) - 0.5) * 0.2
    + (paint1(wx / WET_TILE_B + 0.37, wz / WET_TILE_B + 0.19, 0) - 0.5) * 0.3
    + (paint1(wx / WET_TILE_C + 0.61, wz / WET_TILE_C + 0.83, 1) - 0.5) * 0.4
    + (paint1(wx / 61 + 0.07, wz / 61 + 0.53, 0) - 0.5) * 0.22   // (Terrain.ts wetShape the same, to the digit)
  if (fine) a += (paint1(x / WET_TILE_BOX + 0.29, z / WET_TILE_BOX + 0.47, 0) - 0.5) * 0.1
  return WET_VW + a * LAKE_K + (Math.min(1, zone) - 0.7) * 0.35 + 0.14 - (1 - sm(0.02, 0.15, zone)) * 0.6
}
/** How deep the water over a lake's bed (m) where the pattern is v: a shelf ~0.5 m deep along the shore, then down to
 *  LAKE_DEPTH in the middle — deep: a car doesn't wade it, a ford is where a track crosses a narrows. 0: not in a lake. */
// (GREYWATER MARSH — 2026-12-17, the user: "cars can travel and wont sink … max .5 metre, .3 metre": every pool a wade,
//  ~0.3 m a few metres in, 0.5 m at most — the marsh driven THROUGH, no road needed)
export const LAKE_DEPTH = 0.5
export function wetDepth(v: number): number {
  return v <= WET_VW ? 0 : 0.04 + 0.26 * sm(WET_VW, WET_VW + 0.04, v) + (LAKE_DEPTH - 0.3) * sm(WET_VW + 0.06, WET_VW + 0.3, v)
}
/** The water's depth over the ground SIGNED and smooth across the waterline (m): wetDepth in a lake, below the waterline
 *  the bank's rise over the level (negative) — so a sheet's vertices and the dug ground cross zero where the pattern does,
 *  between grid points: a smooth curved shore, never the grid's sawtooth (2026-12-13) */
export function wetSigned(v: number): number {
  return v >= WET_VW + 0.01 ? wetDepth(v) : (v - WET_VW) * 2
}
/** out[0] the water, out[1] the SHORE (a band of gravel and stone, ~1–3 m, the water inside it — the marsh's clay gone) */
export function wetShape(x: number, z: number, zone: number, out: [number, number], fine = true): [number, number] {
  if (zone < 0.02) { out[0] = out[1] = 0; return out }
  const v = wetV(x, z, zone, fine)
  out[0] = sm(0.615, 0.625, v); out[1] = sm(0.58, 0.61, v)
  return out
}
/** The world grid's normals' A (the outland's dryness and wetness in one — WET_A): the wetland's zone. */
export const wetOfA = (a: number) => Math.min(1, Math.max(0, 1 - a / WET_A))
/** … and the dryness as it was before the wetlands shared the channel. */
export const dryOfA = (a: number) => Math.min(1, Math.max(0, (a - WET_A) / (1 - WET_A)))
/** The GLSL's constants. */
export const WET_A_GLSL = `const float WET_A = ${WET_A.toFixed(3)};`
