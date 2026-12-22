import { DEV_TOOLS, urlParams } from '../devtools'
import { WAY_DATA } from './waysData'
/**
 * THE WAYS (2026-12-17 — the user: "a road near the water, a bit lifted, its sides lifted terrain, rock"; then "a lot of
 * places like this in the outland and the valley … mountain passes, ghat roads, smooth rocky and grassy places, hill
 * points"): a road CUT INTO THE LAND — through points x, z, y (its surface), lip (±1: a lip of ground 1.2 m high on that
 * side — d · lip < 0 —, then back down to the land as it was over ~4.5 m; 0: none) — its flat ±3.2 m, the land on its
 * sides cut or filled to it and eased back over ~4.5 m: a shelf by a lake's water, a ghat road's bench on a mountain's
 * side, its hairpins. `rough` (0 … 1): the surface's RISE AND FALL along it (a swell every ~42 m and a bump every
 * ~17 m, ±1.5 m at 1) and its LEAN to the lip's side (up to ~9°) — a challenge; 0: graded smooth.
 *
 * Where: in the outland a function over the 8 m grid (ocrop.ts ocropG: MapData.height, the physics' tiles, the drawn
 * ground's terrainHeight) — the points, a chunk table and a 64 m grid of the chunks in a float texture (uWays: no
 * constant arrays in the shaders, whose compiles the load waits on); in the valley's box BAKED into its 2 m grid at load
 * (mapPrep.wayBake). Each way's line is a ROAD too (mapPrep: added to the outland's roads after their grading — painted,
 * on the GPS, its dead ends joined or given a lookout by joinDeadEnds). ?ways=0: none.
 */
export interface Way { pts: number[][]; rough?: number; name?: string; rock?: boolean; /** a technical district's lane: its ROCK WALLS (Rocks.ts — piled stones beside it, one side or both) */ walls?: boolean; /** its flat's half width (m) — 3.2 a road; a wide flat shore more */ hw?: number; /** false: not a road (a flat shore) — no line among the roads */ road?: boolean }
export const WAYS_ON = typeof location === 'undefined' || urlParams().get('ways') !== '0'
/** (GONE — 2026-12-20, the user: "when we made terrain changes, lots of things got mixed up": three ways laid on the ground
 *  before the sea was cut (2026-12-18) stood 30–185 m over it there, their cuts raising ridges out of the new ground) */
const STALE = new Set(['ghat-7', 'shelf-o0', 'ghat-2'])
export const WAYS: Way[] = WAYS_ON ? WAY_DATA.filter((w) => !STALE.has(w.name ?? '')) : []
/** a way's flat half width (m): 2.6 — two cars side by side at most (2026-12-17, the user: "too big … make max 2 car"; was 3.2) */
export const CUT_HW = 2.6
/** the lip's height over the road (m) */
const LIP_H = 2.2
/** (bumped with any change to the cut's shape: a kept preparation — prepCache.ts — made with the old one is not used) */
export const WAYS_SHAPE = 7
const SEG = 12, CELL = 64, REACH = 44, PAD = CUT_HW + REACH + 1, SLOTS = 24
/** A bank's fall (0 at its foot by the road … 1 at the land): half eased out, half smooth — its steepest 1.33 × the mean, a
 *  third of the way out; its top and its foot rounded. */
const bankK = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return 0.5 * k * (2 - k) + 0.5 * k * k * (3 - 2 * k) }
const sstep = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }

// the points, flat: x, z, y, lip; s (along), the way's length, its rough
const NP = WAYS.reduce((n, w) => n + w.pts.length, 0)
const P = new Float32Array(NP * 8)
// the chunks: ≤ SEG segments each — its first and last point, its box
const CH: number[][] = []
{
  let o = 0
  for (const w of WAYS) {
    const n = w.pts.length, L = [0]
    for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(w.pts[i][0] - w.pts[i - 1][0], w.pts[i][1] - w.pts[i - 1][1]))
    for (let i = 0; i < n; i++) { const q = w.pts[i], b = (o + i) * 8; P[b] = q[0]; P[b + 1] = q[1]; P[b + 2] = q[2]; P[b + 3] = q[3]; P[b + 4] = L[i]; P[b + 5] = L[n - 1]; P[b + 6] = w.rough ?? 0; P[b + 7] = w.hw ?? CUT_HW }
    for (let a = 0; a < n - 1; a += SEG) {
      const e = Math.min(n - 1, a + SEG), xs = [], zs = []
      for (let i = a; i <= e; i++) { xs.push(w.pts[i][0]); zs.push(w.pts[i][1]) }
      const pd = PAD + (w.hw ?? CUT_HW) - CUT_HW
      CH.push([o + a, o + e, Math.min(...xs) - pd, Math.min(...zs) - pd, Math.max(...xs) + pd, Math.max(...zs) + pd])
    }
    o += n
  }
}
// the grid of the chunks: four a cell at most
const G0X = CH.length ? Math.floor(Math.min(...CH.map((c) => c[2])) / CELL) * CELL : 0
const G0Z = CH.length ? Math.floor(Math.min(...CH.map((c) => c[3])) / CELL) * CELL : 0
const GW = CH.length ? Math.ceil((Math.max(...CH.map((c) => c[4])) - G0X) / CELL) : 0
const GH = CH.length ? Math.ceil((Math.max(...CH.map((c) => c[5])) - G0Z) / CELL) : 0
const GRID = new Int16Array(GW * GH * SLOTS)   // (eight chunks a cell at most — a ghat road's hairpins, their reach)
for (let c = 0; c < CH.length; c++) {
  const [, , x0, z0, x1, z1] = CH[c]
  for (let j = Math.floor((z0 - G0Z) / CELL); j <= Math.floor((z1 - G0Z) / CELL); j++) for (let i = Math.floor((x0 - G0X) / CELL); i <= Math.floor((x1 - G0X) / CELL); i++) {
    const b = (j * GW + i) * SLOTS
    for (let q = 0; q < SLOTS; q++) if (GRID[b + q] === 0) { GRID[b + q] = c + 1; break }
  }
}

/** The way at (x, z): its weight (0 off it) and its surface's height there — CUT.w, CUT.y; CUT.k: its index. */
export const CUT = { w: 0, y: 0, k: -1 }
/** THE LIPS KEPT OFF THE OTHER ROADS (2026-12-18 — the roads re-routed, scripts/oth/reroute.mjs: a way's 2.2 m lip ran
 *  across a track that now crosses it — trackdrive's flips by the Old Sawmill): set for a bake, 0 … 1 at (x, z) — the lip —
 *  and the way's whole cut — gone by a road that isn't a way. Null: every lip whole. */
let LIPF: ((x: number, z: number) => number) | null = null, LIPN = 1
export function setLipKeep(f: ((x: number, z: number) => number) | null): void { LIPF = f }
/** (g: the ground's height there as it was — a high cut or fill eased over more: ≤ ~48°, never a wall of 2 m teeth) */
export function wayCut(x: number, z: number, g = 1e4): typeof CUT {
  CUT.w = 0; CUT.k = -1
  if (!GW) return CUT
  LIPN = LIPF ? LIPF(x, z) : 1
  const gi = Math.floor((x - G0X) / CELL), gj = Math.floor((z - G0Z) / CELL)
  if (gi < 0 || gj < 0 || gi >= GW || gj >= GH) return CUT
  // (EVERY LEG within reach, not the nearest alone — 2026-12-17: a hairpin's two legs 20 m apart in height, the nearest
  //  switching between them, left a sheer wall down the middle; each leg's own cut, blended by how near it is)
  const gq = (gj * GW + gi) * SLOTS
  let ns = 0
  for (let q = 0; q < SLOTS; q++) {
    const cf = GRID[gq + q]
    if (!cf) break
    const C = CH[cf - 1]
    if (x < C[2] || z < C[3] || x > C[4] || z > C[5]) continue
    for (let i = C[0] + 1; i <= C[1] && ns < SMAX; i++) SEGS[ns++] = i
  }
  return cutOf(x, z, g, SEGS, ns)
}
const SEGS = new Int32Array(4096)
/** The cut at (x, z) from these segments (ascending — a segment's neighbours beside it in the list, if there). */
function cutOf(x: number, z: number, g: number, segs: Int32Array, ns: number): typeof CUT {
  CUT.w = 0; CUT.k = -1
  let n = 0
  {
    for (let q = 0; q < ns; q++) {
      const i = segs[q], ax = P[(i - 1) * 8], az = P[(i - 1) * 8 + 1]
      const bx = P[i * 8], bz = P[i * 8 + 1], ux = bx - ax, uz = bz - az, ll = ux * ux + uz * uz
      // (Math.hypot's own sum written out — each part over the larger, the root times it: the same bits, without the
      //  call — 2026-12-18, the load: the atlas's bake asks this of every texel for every segment near its tile, and the
      //  built-in was 1.2 s of the map's first preparation, more on a phone)
      const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / ll)), ex = Math.abs(x - ax - ux * t), ez = Math.abs(z - az - uz * t), em = ex > ez ? ex : ez
      // (further than its cut reaches: no leg — and as a leg's neighbour it's the further one, listed or not: one way, one HW)
      const far = P[i * 8 + 7] + REACH
      if (ex * ex + ez * ez > far * far + 1) continue
      const dd = em > 0 ? Math.sqrt((ex / em) * (ex / em) + (ez / em) * (ez / em)) * em : 0
      if (n < SMAX) { SI[n] = i; SDD[n] = dd; ST[n] = t; SB[n] = (ux * (z - az) - uz * (x - ax)) / Math.sqrt(ll); n++ }
    }
  }
  let sq = 0, sh = 0, wmax = 0, kmax = -1
  // (the chunks come in order — GRID's slots by chunk, a chunk's segments in order: a segment's neighbours, if listed,
  //  are the entries beside it)
  for (let j = 0; j < n; j++) {
    const i = SI[j], dd = SDD[j], HW = P[i * 8 + 7]
    if (dd > HW + REACH) continue
    // (a leg: a segment nearer than both its neighbours — one not listed counts as far; the same way's only)
    if (j > 0 && SI[j - 1] === i - 1 && !START[i - 1] && SDD[j - 1] < dd) continue
    if (j + 1 < n && SI[j + 1] === i + 1 && !START[i + 1] && SDD[j + 1] <= dd) continue
    leg(i, ST[j], SB[j], dd, g)
    if (DBG) DBG.push([i, +dd.toFixed(2), +LEG.w.toFixed(3), +LEG.y.toFixed(2)])
    const q = sstep(HW + REACH, HW + REACH - 8, dd) / Math.max(dd - HW, 0.05) ** 3   // (on a road its own surface, exactly: the other leg’s pull < 0.01 %)
    sq += q; sh += q * (g + (LEG.y - g) * LEG.w)
    if (LEG.w > wmax) { wmax = LEG.w; kmax = i }
  }
  if (wmax <= 0 || sq < 1e-12) return CUT
  CUT.w = wmax; CUT.y = g + (sh / sq - g) / wmax; CUT.k = kmax
  return CUT
}
const SMAX = 4096, SI = new Int32Array(SMAX), SDD = new Float64Array(SMAX), ST = new Float64Array(SMAX), SB = new Float64Array(SMAX)
/** (a way's first point index: no segment ends there — STARTSET.has(i): segment i + 1 begins a new way) */
const STARTSET = new Set<number>()
{ let o = 0; for (const w of WAYS) { STARTSET.add(o); o += w.pts.length } }
/** (the same as flags, a point each — cutOf asks it twice a segment a texel) */
const START = new Uint8Array(WAYS.reduce((n, w) => n + w.pts.length, 0) + 2)
for (const o of STARTSET) START[o] = 1
const LEG = { w: 0, y: 0 }
let DBG: number[][] | null = null
/** (dev: the legs at (x, z) — [segment, distance, w, y]) */
export function wayLegs(x: number, z: number, g: number): number[][] { DBG = []; wayCut(x, z, g); const r = DBG; DBG = null; return r }
/** One leg's cut at distance dd (signed bd) from segment bi at t along it — LEG.w, LEG.y. */
function leg(bi: number, bt: number, bd: number, dd: number, g: number): void {
  const a = (bi - 1) * 8, b = bi * 8, HW = P[a + 7], y = P[a + 2] + (P[b + 2] - P[a + 2]) * bt, lip = P[a + 3] + (P[b + 3] - P[a + 3]) * bt
  const sAlong = P[a + 4] + (P[b + 4] - P[a + 4]) * bt, total = P[a + 5], rough = P[a + 6]
  const we = sstep(0, 10, Math.min(sAlong, total - sAlong)), ad = Math.min(Math.abs(bd), dd + 1e-6) , k = Math.abs(lip) * LIPN, kr = k * rough
  const yc = y + (1.1 * Math.sin(sAlong * 0.1496 + 0.7) + 0.45 * Math.sin(sAlong * 0.3696 + 2.1)) * kr
  const lean = 0.16 * sstep(0.2, 0.8, Math.sin(sAlong / 23 + 0.4)) * kr, sd = lip < 0 ? 1 : -1   // (sd · bd > 0: toward the lip's side)
  let t = yc - lean * Math.max(-HW, Math.min(HW, sd * bd)), wl: number
  // (the cut's or the fill's face no steeper than ~55° — 2026-12-17: capped at 20 m, a 30 m cut came out a wall)
  // (NARROWER — 2026-12-17, the user: "the sides must be narrower": eased over 3 m + 0.7 × the cut's height (~55°), was
  //  4.5 + 1.1 × (~42°): a 15 m cut no longer greys 20 m of hillside; then "make this place narrower": 2.5 + 0.6 × (~59°))
  // (NO FACE THE MESH CAN'T DRAW — 2026-12-17, the user: "no place in the map will have this triangle shape": at 2.5 + 0.6 ×
  //  the height, eased out, most of a 6 m cut fell inside one 2 m cell — each triangle across it a tooth, a sawtooth along
  //  every cut. Now 3 + 1.1 × the height on bankK — at most ~50°, its top rounded: three cells or more to every face)
  const ext = Math.min(REACH - 4, 3 + 1.1 * Math.abs(g - yc)), e2 = Math.max(ad, dd)
  if (e2 <= HW) wl = 1
  // (the lip and its fall wider than the 2 m triangles — narrower, they came out a zigzag)
  // (the LIP RAISED — 2026-12-17, the user: "side rocks should be raised more": 2.2 m, was 1.2; risen over 4.5 m (3.5 broke into teeth again on the
  //  2 m mesh: the least it can be), its top to 5, its far side down in 0.7 of the bank's ease — over 2.5 / 3.5 the 2 m triangles showed it as a row of teeth: "remove repeated pattern")
  else if (bd * lip < 0) { const e = e2 - HW; t = yc - lean * HW + LIP_H * k * sstep(0, 4.5, e); wl = 1 - sstep(5, 5 + ext, e) * k - bankK(HW, HW + ext, e2) * (1 - k) }
  // (the bank up from the road's very edge — eased OUT, not in: a smoothstep's flat foot read as more road)
  else wl = 1 - bankK(HW, HW + ext, e2)
  // (… and where a road that isn't a way runs, the way yields to its graded bed whole — 2026-12-18: its own narrow flat
  //  at its own height over the road's bed, its banks across it — trackdrive SET=outland's flips under the ways)
  LEG.w = Math.max(0, wl) * we * LIPN; LEG.y = t
}
/** Whether a way reaches into x0 … x1, z0 … z1. */
export function wayNear(x0: number, z0: number, x1: number, z1: number): boolean {
  // (by the 64 m grid's cells under the box — 2026-12-17: every chunk asked in turn, on every ground chunk's query, cost
  //  the horizon and the ground ~20 ms a frame once the technical districts' 146 lanes came: 90 frames over 25 ms a turn)
  if (!GW) return false
  const i0 = Math.max(0, Math.floor((x0 - G0X) / CELL)), i1 = Math.min(GW - 1, Math.floor((x1 - G0X) / CELL))
  const j0 = Math.max(0, Math.floor((z0 - G0Z) / CELL)), j1 = Math.min(GH - 1, Math.floor((z1 - G0Z) / CELL))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const b = (j * GW + i) * SLOTS
    for (let q = 0; q < SLOTS; q++) {
      const c = GRID[b + q]
      if (!c) break
      const C = CH[c - 1]
      if (C[4] > x0 && C[2] < x1 && C[5] > z0 && C[3] < z1) return true
    }
  }
  return false
}
/** (dev) the fullest cell's chunks — over SLOTS, a cut would go missing there */
export function wayGridFullest(): number { let m = 0; for (let k = 0; k < GW * GH; k++) { let n = 0; while (n < SLOTS && GRID[k * SLOTS + n]) n++; if (n > m) m = n } return m }
/** A ROCKY WAY'S LINE (2026-12-17 — the user: "rocky texture, no road"): a road for the GPS, the joins and the map, never
 *  the road's paint — roadField leaves it out. Known by its points (a kept preparation's lines are copies). */
let ROCKY: Set<string> | null = null
const rkey = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`
export function rockyWayLine(L: ArrayLike<number>[]): boolean {
  ROCKY ??= new Set(WAYS.filter((w) => w.rock && w.road !== false).flatMap((w) => w.pts.map((q) => rkey(q[0], q[1]))))
  if (!ROCKY.size || L.length < 2) return false
  let hit = 0
  for (const q of L) if (ROCKY.has(rkey(q[0], q[1]))) hit++
  return hit >= 0.8 * L.length
}
/** The ways' lines, as roads (x, z a point every few metres). */
export function wayLines(): [number, number][][] { return WAYS.filter((w) => w.road !== false).map((w) => w.pts.map((q) => [q[0], q[1]] as [number, number])) }

/** THE WAYS BAKED (2026-12-17 — the segment search in GLSL, in every shader that reads the ground's height, cost ~60 s of
 *  shader compiling at a cold load on Windows' D3D: its loops unrolled into eight shaders): each 64 m cell a way reaches
 *  outside the box, a TILE of 33 × 33 samples 2 m apart — w · (y − the tile's base) and w, half floats — made in the
 *  map's worker (mapPrep → wayAtlas, kept with the preparation); the shaders and MapData.height read the SAME halves,
 *  bilinear by hand (four texels): what's drawn is what's driven. */
export interface WayAtlas { /** RG halves, AW × AH */ data: Uint16Array; aw: number; ah: number; /** a cell's tile (−1 none) and its base: GW × GH RG floats */ ix: Float32Array }
export const TS = 33, PER = 64   // (a tile's side; tiles a row of the atlas)
const TSEGS = new Int32Array(4096), BSEGS = new Int32Array(4096)
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer)
function toHalf(v: number): number {
  F32[0] = v
  const x = U32[0], sg = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff
  if (e <= 0) { if (e < -10) return sg; const mm = (m | 0x800000) >> (1 - e); return sg | ((mm + 0x1000) >> 13) }
  if (e >= 31) return sg | 0x7c00
  return sg | ((e << 10) + ((m + 0x1000) >> 13))   // (rounded: a carry walks into the exponent, as it should)
}
const HALF = new Float32Array(65536)
for (let h = 0; h < 65536; h++) { const sg = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; HALF[h] = e === 0 ? sg * m * 2 ** -24 : e === 31 ? sg * 65504 : sg * (1 + m / 1024) * 2 ** (e - 15) }
/** Made in the worker: g the world grid's height (MapData.farAt's), inBox: the valley's box (its own baked grid). */
export function wayAtlas(g: (x: number, z: number) => number, inBox: (x: number, z: number) => boolean): WayAtlas { return joinTiles([wayTiles(g, inBox)]) }
/** Some of its tiles (the cells' rows j0 … j1), in the atlas's order: each cell's index and base, their samples one after another. */
export interface WayTiles { cells: Int32Array; base: Float32Array; data: Uint16Array }
export function wayTiles(g: (x: number, z: number) => number, inBox: (x: number, z: number) => boolean, j0 = 0, j1 = GH): WayTiles {
  LIPN = 1   // (every lip whole here)
  const cells: number[] = [], bases: number[] = [], tiles: Uint16Array[] = []
  const wv = new Float32Array(TS * TS), yv = new Float32Array(TS * TS)
  for (let cj = j0; cj < j1; cj++) for (let ci = 0; ci < GW; ci++) {
    if (!GRID[(cj * GW + ci) * SLOTS]) continue
    const x0 = G0X + ci * CELL, z0 = G0Z + cj * CELL
    if (inBox(x0, z0) && inBox(x0 + CELL, z0) && inBox(x0, z0 + CELL) && inBox(x0 + CELL, z0 + CELL)) continue
    let any = false, base = 1e9, ns = 0
    const gq = (cj * GW + ci) * SLOTS
    for (let q = 0; q < SLOTS && GRID[gq + q]; q++) {
      const C = CH[GRID[gq + q] - 1]
      for (let i = C[0] + 1; i <= C[1]; i++) {
        const r = P[i * 8 + 7] + REACH, ax = P[(i - 1) * 8], az = P[(i - 1) * 8 + 1], bx = P[i * 8], bz = P[i * 8 + 1]
        if (Math.max(ax, bx) + r < x0 || Math.min(ax, bx) - r > x0 + CELL || Math.max(az, bz) + r < z0 || Math.min(az, bz) - r > z0 + CELL) continue
        if (ns < TSEGS.length) TSEGS[ns++] = i
      }
    }
    if (!ns) continue   // (no segment within reach of this tile)
    // (by blocks of 5 × 5 samples, each with the segments that can reach it — 2026-12-22, the atlas made on the player's
    //  machine again (ready.ts): cutOf passes over one further than HW + REACH whatever; the same bits)
    for (let bj = 0; bj < TS; bj += 5) for (let bi = 0; bi < TS; bi += 5) {
    const mx = x0 + bi * 2 + 4, mz = z0 + bj * 2 + 4
    let nb = 0
    for (let q = 0; q < ns; q++) {
      const i = TSEGS[q], ax = P[(i - 1) * 8], az = P[(i - 1) * 8 + 1], ux = P[i * 8] - ax, uz = P[i * 8 + 1] - az
      const t = Math.max(0, Math.min(1, ((mx - ax) * ux + (mz - az) * uz) / (ux * ux + uz * uz))), dx = mx - ax - ux * t, dz = mz - az - uz * t, r = P[i * 8 + 7] + REACH + 6
      if (!(dx * dx + dz * dz > r * r)) BSEGS[nb++] = i
    }
    for (let j = bj; j < bj + 5 && j < TS; j++) for (let i = bi; i < bi + 5 && i < TS; i++) {
      const x = x0 + i * 2, z = z0 + j * 2, c = cutOf(x, z, g(x, z), BSEGS, nb), q = j * TS + i
      wv[q] = c.w; yv[q] = c.y
      if (c.w > 0) { any = true; base = Math.min(base, c.y) }
    }
    }
    if (!any) continue
    const t = new Uint16Array(TS * TS * 2)
    for (let q = 0; q < TS * TS; q++) { t[q * 2] = toHalf(wv[q] > 0 ? wv[q] * (yv[q] - base) : 0); t[q * 2 + 1] = toHalf(wv[q]) }
    cells.push(cj * GW + ci); bases.push(base)
    tiles.push(t)
  }
  const data = new Uint16Array(tiles.length * TS * TS * 2)
  tiles.forEach((t, s) => data.set(t, s * TS * TS * 2))
  return { cells: Int32Array.from(cells), base: Float32Array.from(bases), data }
}
/** The rows in `n` parts of about as much work each: their ends. */
export function wayRows(n: number): number[] {
  const w = new Array<number>(GH).fill(0)
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) for (let q = 0; q < SLOTS && GRID[(j * GW + i) * SLOTS + q]; q++) w[j]++
  const all = w.reduce((a, b) => a + b, 0), out = [0]
  for (let j = 0, s = 0; j < GH; j++) { s += w[j]; if (out.length < n && s >= (all * out.length) / n) out.push(j + 1) }
  while (out.length <= n) out.push(GH)
  return out
}
export function joinTiles(parts: WayTiles[]): WayAtlas {
  const ix = new Float32Array(GW * GH * 2).fill(-1), n = parts.reduce((a, p) => a + p.cells.length, 0)
  const aw = PER * TS, ah = Math.max(1, Math.ceil(n / PER)) * TS, data = new Uint16Array(aw * ah * 2)
  let s = 0
  for (const p of parts) for (let k = 0; k < p.cells.length; k++, s++) {
    ix[p.cells[k] * 2] = s; ix[p.cells[k] * 2 + 1] = p.base[k]
    const ox = (s % PER) * TS, oy = Math.floor(s / PER) * TS, o = k * TS * TS * 2
    for (let j = 0; j < TS; j++) data.set(p.data.subarray(o + j * TS * 2, o + (j + 1) * TS * 2), ((oy + j) * aw + ox) * 2)
  }
  return { data, aw, ah, ix }
}
/** The world grid's height as MapData.farAt reads it, and the valley's box — what the atlas is made on. */
export interface WayGround { farH: Float32Array; n: number; step: number; origin: number; half: number }
export function wayGround(G: WayGround): [(x: number, z: number) => number, (x: number, z: number) => boolean] {
  const { farH, n, step, origin, half } = G
  return [(x, z) => {
    let fx = (x - origin) / step, fz = (z - origin) / step
    fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx
    fz = fz < 0 ? 0 : fz > n - 1.0001 ? n - 1.0001 : fz
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * n + i
    const a = farH[k] + (farH[k + 1] - farH[k]) * tx, b = farH[k + n] + (farH[k + n + 1] - farH[k + n]) * tx
    return a + (b - a) * tz
  }, (x, z) => Math.abs(x) < half && Math.abs(z) < half]
}
let AT: WayAtlas | null = null
/** (the main thread: the prepared map's atlas — MapData, before any height is read) */
export function useWayAtlas(a: WayAtlas | undefined | null): void { AT = a ?? null }
export function wayAtlasNow(): WayAtlas | null { return AT }
export function wayGridSize(): { w: number; h: number } { return { w: GW, h: GH } }
/** The way at (x, z) from the atlas — where there's one (the main thread); the worker's own search otherwise. */
export function wayCutAt(x: number, z: number, g: number): typeof CUT {
  if (!AT) return wayCut(x, z, g)
  CUT.w = 0; CUT.k = -1
  const cx = (x - G0X) / CELL, cz = (z - G0Z) / CELL, ci = Math.floor(cx), cj = Math.floor(cz)
  if (ci < 0 || cj < 0 || ci >= GW || cj >= GH) return CUT
  const s = AT.ix[(cj * GW + ci) * 2]
  if (s < 0) return CUT
  const fx = (cx - ci) * 32, fz = (cz - cj) * 32, i = Math.min(31, Math.floor(fx)), j = Math.min(31, Math.floor(fz)), tx = fx - i, tz = fz - j
  const o = ((Math.floor(s / PER) * TS + j) * AT.aw + (s % PER) * TS + i) * 2, d = AT.data, r = AT.aw * 2
  const m = (k: number) => { const a = HALF[d[o + k]], b = HALF[d[o + 2 + k]], c = HALF[d[o + r + k]], e = HALF[d[o + r + 2 + k]]; const u = a + (b - a) * tx, v = c + (e - c) * tx; return u + (v - u) * tz }
  const w = m(1)
  if (w <= 1e-4) return CUT
  CUT.w = w; CUT.y = m(0) / w + AT.ix[(cj * GW + ci) * 2 + 1]
  return CUT
}

/** The same in GLSL (uWays — the atlas — and uWayIx declared here). */
export function wayGlsl(): string {
  const f = (v: number) => v.toFixed(1)
  if (!GW) return 'float ledgeCut(vec2 xz, float g, out float y) { y = 0.0; return 0.0; }\n'
  return `uniform highp sampler2D uWays;
uniform highp sampler2D uWayIx;
float ledgeCut(vec2 xz, float g, out float y) {
  y = 0.0;
  vec2 c = (xz - vec2(${f(G0X)}, ${f(G0Z)})) / ${f(CELL)};
  ivec2 gc = ivec2(floor(c));
  if (gc.x < 0 || gc.y < 0 || gc.x >= ${GW} || gc.y >= ${GH}) return 0.0;
  vec2 I = texelFetch(uWayIx, gc, 0).xy;
  if (I.x < -0.5) return 0.0;
  int s = int(I.x + 0.5);
  vec2 fq = (c - vec2(gc)) * 32.0, ij = min(floor(fq), vec2(31.0)), t = fq - ij;
  ivec2 o = ivec2(s % ${PER}, s / ${PER}) * ${TS} + ivec2(ij);
  vec2 a = texelFetch(uWays, o, 0).xy, b = texelFetch(uWays, o + ivec2(1, 0), 0).xy, d = texelFetch(uWays, o + ivec2(0, 1), 0).xy, e = texelFetch(uWays, o + ivec2(1, 1), 0).xy;
  vec2 v = mix(mix(a, b, t.x), mix(d, e, t.x), t.y);
  if (v.y <= 1e-4) return 0.0;
  y = v.x / v.y + I.y;
  return v.y;
}
`
}

/** THE VALLEY'S WAYS baked into its 2 m grid (heights h, raw: its 16-bit copy — scale / offset from the grid). */
export function wayBake(h: Float32Array, raw: Uint16Array, g: { n: number; origin: number; step: number }, enc: (v: number) => number, inside: (x: number, z: number) => boolean): number {
  let n = 0
  const seen = new Uint8Array(g.n * g.n)   // (chunks' boxes overlap: each node once)
  for (const C of CH) {
    const i0 = Math.max(0, Math.floor((C[2] - g.origin) / g.step)), i1 = Math.min(g.n - 1, Math.ceil((C[4] - g.origin) / g.step))
    const j0 = Math.max(0, Math.floor((C[3] - g.origin) / g.step)), j1 = Math.min(g.n - 1, Math.ceil((C[5] - g.origin) / g.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = j * g.n + i, x = g.origin + i * g.step, z = g.origin + j * g.step
      if (seen[q] || !inside(x, z)) continue
      seen[q] = 1
      const c = wayCut(x, z, h[q])
      if (c.w <= 0) continue
      const v = h[q] + (c.y - h[q]) * c.w
      if (Math.abs(v - h[q]) < 1e-3) continue
      h[q] = v; raw[q] = enc(v); n++
    }
  }
  return n
}
/** The way a point index (CUT.k) belongs to. */
const STARTS = (() => { const s: number[] = []; let o = 0; for (const w of WAYS) { s.push(o); o += w.pts.length } return s })()
export function wayOf(k: number): number { let w = 0; while (w + 1 < STARTS.length && STARTS[w + 1] <= k) w++; return w }
// (dev: the harnesses reach this module's own instance — vite's ?t= imports make another)
if (DEV_TOOLS && typeof window !== 'undefined') (window as unknown as { __othWays: unknown }).__othWays = { WAYS, wayLegs, wayCut, wayCutAt, useWayAtlas, wayAtlasNow }
