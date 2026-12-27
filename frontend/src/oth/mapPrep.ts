/**
 * A MAP'S DERIVED DATA, computed from its files — pure functions on arrays (no three, no DOM), run in the map loader's
 * WORKER (mapLoad.worker.ts) so a world loads without stalling the frames (2026-11-02, the user: "use workers and then
 * load the other world"; profiled: ~200 ms of this on the main thread froze the game at a crossing). MapData takes
 * the results as they come.
 */
import { LEDGES, ledgeCut, ledgeW } from './ocrop'
import { joinTiles, setLipKeep, rockyWayLine, WAYS, WAYS_SHAPE, wayAtlas, wayGround, wayRows, wayBake, wayLines, wayOf, type WayAtlas, type WayGround, type WayTiles } from './ways'
import { planSlides, stampSlides } from './slides'
import type { Grid, MapMeta, OutLake } from './MapData'
import { fetchGrid } from './pack'
import { pathField, planPaths } from './paths'
import { gradeJoins, planJoins } from './roadjoin'
import { START_SPOTS, type StartSpot } from './start'
import { isleBox, isleBridge, isleHeight, isleMask, isleOf, isleRoads } from './isle'
import { OUTLAND_REGIONS, VALLEY_REGIONS } from './Regions'
import { SHOPS } from './shopDefs'
import { PUMPS } from './pumpDefs'
import AIRSTRIPS from './airstrips.json'
import { OCROP_LO } from './ocrop'
import { bluffBox, bluffRocks, frame as bluffFrame, footOf as bluffFoot, LEN as BLUFF_LEN, turfOver as bluffTurf, type BluffRock } from './bluff'
import { readyFile } from './readyName'
import { getGrid } from './gridCode'
import { boxGround, unpackReady, type Unpacked } from './ready'
import type { PrepOptions } from './prepOptions'
import { keep, kept, keyOf, warmKept, type KeptPrep } from './prepCache'
import { TECH, TECH_SHAPE, techK } from './technical'
import { setTechPonds, techPond, LAKES_SHAPE, SEA_BOX, SEA_LEVEL, TERRACES, TERRACE_EASE, TERRACE_R, lakeBasin, marshK, terraceK, lakeZone, seaDist, seaGround } from './lakeland'
import { LAKE_DEPTH, WET_A, WET_LIP, WET_MARGIN, WET_RIM, WET_VW, wetDepth, wetOfA, wetSigned, wetV } from './wet'

/** Everything MapData and Terrain need, the arrays transferable. */
export interface PreparedMap {
  meta: MapMeta
  /** MapData.trailTex's texels (groundTex) */
  ground?: Uint8Array
  /** The ways baked (ways.ts wayAtlas) — none under ?ways=0 */
  wayAt?: WayAtlas | null
  innerRaw: Uint16Array
  farRaw: Uint16Array
  innerH: Float32Array
  farH: Float32Array
  innerNormals: Uint8Array
  /** The world grid's normals, RGBA8: x / z in RG — and in B THE OUTLAND'S ROCK (outlandRock: 0 none … 1 bare rock,
   *  its knolls' caps and shoulders; the ground paints it — Terrain.ts outlandBare —, the stones stand by it —
   *  MapData.outlandMaskAt). In the normals' texture: the terrain's materials have no texture slot left (WebGPU: 16). */
  farNormals: Uint8Array
  /** The outland's roads as a field (roadField) — RG pairs: R the roads, G the narrow ways (paths.ts pathField). */
  road: { n: number; half: number; hw: number; tex: Uint8Array }
  mask: Uint8Array
  trail: Uint8Array
  mud: Uint8Array
  /** The wetlands' water — a sheet a tile (carveWetlands; Water.ts draws them). */
  wetSheets: WetSheet[]
  wetLvBox: WetLv
  wetLvFar: WetLv
  /** The tracks' and the shores' distance fields (4 m cells over the box). */
  fields: { n: number; track: Float32Array; river: Float32Array }
  /** Which ground the STILL water owns, how deep it is, how near, and the river's own water (RGBA8 on the mask's 4 m
   *  grid — waterOwner). */
  water: Uint8Array
  /** … and which body owns it (the same grid: 0 none, 1 the lake, 2 + i pond i). */
  waterBody: Uint8Array
  /** The terrain quadtree's min / max heights per node (Terrain.ts; for its leaf size). */
  pyramid: { leaf: number; levels: number; minH: Float32Array[]; maxH: Float32Array[] }
  /** The Wardens' SUNKEN COURTS (sinkCourts): where the outland's ground was lowered for one. */
  courts: Court[]
  /** The HIDDEN VALES (carveVales): a hollow cut into a hill, the ravine into it. */
  vales: Vale[]
  /** What the build placed on it (plans.ts) — a shipped preparation only */
  plans?: import('./plans').Plans
  /** Each preparing step's time (ms). */
  ms?: Record<string, number>
}

/** A HIDDEN VALE: its hollow's middle, floor (m) and floor radius; the ravine's mouth (ex, ez) and its bend (mx, mz). */
export interface Vale { x: number; z: number; floor: number; r: number; ex: number; ez: number; mx: number; mz: number
  /** The ravine's line, mouth → the hollow's edge (a point every ~12 m: a curve, not a corner). */
  path: [number, number][] }

/** The outland roads' points in 128 m cells: the nearest within r of (x, z), or null. */
function roadFinder(meta: MapMeta): (x: number, z: number, r: number) => [number, number] | null {
  const rh = new Map<number, [number, number][]>()
  for (const L of meta.outland?.trails?.lines ?? []) for (const q of L) { const k = Math.floor(q[0] / 128) * 4096 + Math.floor(q[1] / 128); const l = rh.get(k); if (l) l.push(q); else rh.set(k, [q]) }
  return (x, z, r) => {
    const ci = Math.floor(x / 128), cj = Math.floor(z / 128), m = Math.ceil(r / 128)
    let best: [number, number] | null = null, bd = r * r
    for (let i = ci - m; i <= ci + m; i++) for (let j = cj - m; j <= cj + m; j++) for (const q of rh.get(i * 4096 + j) ?? []) { const d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < bd) { bd = d; best = q } }
    return best
  }
}
/** What stands in the outland already (x, z, radius to keep clear of): bridges, places, lakes, landmarks, zones. */
function outlandKeep(meta: MapMeta, pad: number): [number, number, number][] {
  const O = meta.outland!
  return [
    ...(meta.bridges ?? []).flatMap((b) => [[b.x0, b.z0, 90 + pad], [b.x1, b.z1, 90 + pad]] as [number, number, number][]),
    ...(O.places ?? []).map((q) => [q.x, q.z, (q.kind === 'worldtree' ? 1.5 * (q.h ?? 150) + 80 : Math.max(140, q.r * 1.2 + 60)) + pad] as [number, number, number]),
    ...(O.lakes ?? []).flatMap((L) => [[L.x, L.z, L.r + 90 + pad], ...(L.x1 !== undefined && L.z1 !== undefined ? [[L.x1, L.z1, L.r + 90 + pad], [(L.x + L.x1) / 2, (L.z + L.z1) / 2, L.r + 90 + pad]] : [])] as [number, number, number][]),
    ...(meta.landmarks ?? []).map((l) => [l.x, l.z, l.r + 90 + pad] as [number, number, number]),
    ...(O.zones ?? []).map((Z) => [Z.x, Z.z, Z.r + 70 + pad] as [number, number, number]),
    ...stripKeep(pad),
  ]
}
/** THE AIRSTRIPS (docs/AIRSTRIPS.md — airstrips.json; their ground planed in far.bin by scripts/oth/airstrips.mjs): kept
 *  from the load's own shaping — the lowlands' sculpt, the knolls, the bumps, the cliffs' strata, the vales and courts —
 *  or a strip planed flat comes back with hills on it (2026-12-02: Cutbank's 11 m of knolls). Discs along each, 25 m
 *  apart, over the strip, its ends and its eased sides. */
function stripKeep(pad: number): [number, number, number][] {
  const out: [number, number, number][] = []
  for (const s of AIRSTRIPS.strips as { x: number; z: number; heading: number; length: number; width: number; side?: number }[]) {
    const a = (s.heading * Math.PI) / 180, ux = Math.sin(a), uz = Math.cos(a), r = s.width / 2 + 21 + (s.side ?? 30) + pad
    for (let u = -s.length / 2 - 22; u <= s.length / 2 + 22.01; u += 25) out.push([s.x + ux * u, s.z + uz * u, r])
  }
  return out
}

/**
 * THE HIDDEN VALES (2026-11-12, the third secret place — "a hidden valley through a crack"): a round hollow cut INTO a
 * hill — a level floor 116 m across, walled all round by the hill itself (16 m+ of it everywhere but the way in) — and
 * a RAVINE into it from the low ground beside the hill: 12 m wide at its floor, curving (from its mouth you can't see
 * in), climbing a metre or two. Cut in the samples as the map loads, as the courts are (everything derived after reads
 * one shape; `far.bin` untouched) — only ever LOWERING the ground, the cut's lip rounded into the hill (a smooth
 * minimum over 6 m), its walls a parabola to 56° and straight after: no cell bends more than ~9 m (walls.mjs's rule —
 * no teeth along the rim). The walls come out steep, so the ground paints them rock and Rocks.ts hangs crags on them;
 * the floor is meadow, and the trees find it.
 * Where: the hill tops of a 64 m grid, each with twelve ways out — the best two, 3 km+ apart: a hill 30–75 m over the
 * ground 240 m away, the hollow's ring whole, 150 m+ from any road (the mouth 40 m+), clear of everything placed.
 */
export function carveVales(meta: MapMeta, raw: Uint16Array): Vale[] {
  const O = meta.outland, g = meta.far, n = g.n
  if (!O || meta.id !== 'valley') return []
  const half = -meta.inner.origin, play = Math.max(half, -g.origin - 2048)
  if (play <= half + 100) return []
  const kq = g.range / 65535
  const Hs = (x: number, z: number) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x - g.origin) / g.step)), fz = Math.min(n - 1.001, Math.max(0, (z - g.origin) / g.step)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = j * n + i
    return ((raw[a] * (1 - u) + raw[a + 1] * u) * (1 - v) + (raw[a + n] * (1 - u) + raw[a + n + 1] * u) * v) * kq + g.min
  }
  const roadNear = roadFinder(meta), keep = outlandKeep(meta, 120)
  const R = 58, D = 240
  type Cand = { x: number; z: number; ex: number; ez: number; floor: number; sc: number }
  const cands: Cand[] = []
  // (PINNED — meta.outland.valesAt, written by scripts/oth/handbake.mjs: the two vales as they were found on the ground
  //  before the hand-bake, where the Wardens' recorded plan dresses them (wardenRec.ts) — not searched for again on the
  //  new ground, which would find two others; the bake holds the ground they're cut into as it was)
  const pinned = O.valesAt
  if (pinned) for (const [x, z, ex, ez, floor] of pinned) cands.push({ x, z, ex, ez, floor, sc: 0 })
  else for (let z = -play + 400; z < play - 400; z += 64) for (let x = -play + 400; x < play - 400; x += 64) {
    if (Math.abs(x) < half + 400 && Math.abs(z) < half + 400) continue
    const hc = Hs(x, z)
    if (hc > 560) continue
    if (keep.some(([kx, kz, kr]) => (x - kx) ** 2 + (z - kz) ** 2 < kr * kr) || roadNear(x, z, 170)) continue
    for (let k = 0; k < 12; k++) {
      const dx = Math.cos(k * 0.5236), dz = Math.sin(k * 0.5236), ex = x + dx * D, ez = z + dz * D, he = Hs(ex, ez), drop = hc - he
      if (drop < 30 || drop > 75) continue
      const floor = he + 1.5
      // the ring 105 m out: whole (16 m+ over the floor) everywhere but ±40° of the way out
      let ring = Infinity
      for (let q = 0; q < 24; q++) { const a = q * 0.2618, cx = Math.cos(a), cz = Math.sin(a); if (cx * dx + cz * dz > 0.766) continue; ring = Math.min(ring, Hs(x + cx * 105, z + cz * 105)) }
      if (ring < floor + 16) continue
      // the way out: over ground that's never below the ravine's floor (it is CUT, not built), and falling to the mouth
      let ok = true
      for (let sd = 40; sd <= D - 10 && ok; sd += 20) if (Hs(x + dx * sd, z + dz * sd) < floor - 0.5) ok = false
      if (!ok || Hs(x + dx * (D + 40), z + dz * (D + 40)) > he + 8) continue
      if (roadNear(ex, ez, 40) || keep.some(([kx, kz, kr]) => (ex - kx) ** 2 + (ez - kz) ** 2 < (kr - 60) ** 2)) continue
      const rd = roadNear(ex, ez, 600)
      cands.push({ x, z, ex, ez, floor, sc: Math.min(40, ring - floor) + drop * 0.2 - (rd ? Math.hypot(rd[0] - ex, rd[1] - ez) * 0.03 : 25) })
    }
  }
  cands.sort((a, b) => b.sc - a.sc)
  const out: Vale[] = []
  const wall = (u: number) => (u <= 0 ? 0 : u < 12 ? (u * u) / 16 : 9 + (u - 12) * 1.5)
  for (const c of cands) {
    if (out.length >= 2) break
    if (out.some((v) => (v.x - c.x) ** 2 + (v.z - c.z) ** 2 < 3000 * 3000)) continue
    const dl = Math.hypot(c.ex - c.x, c.ez - c.z), dx = (c.ex - c.x) / dl, dz = (c.ez - c.z) / dl
    // the ravine: mouth → a bend 34 m to one side at its middle → the hollow's edge
    const side = ((Math.round(c.x) * 31 + Math.round(c.z) * 17) & 1) ? 1 : -1
    const bx = c.x + dx * (R - 6), bz = c.z + dz * (R - 6), mx = (c.ex + bx) / 2 - dz * 34 * side, mz = (c.ez + bz) / 2 + dx * 34 * side
    // (a CURVE through that bend — a quadratic from the mouth to the hollow, its control point twice as far out: a
    //  corner 10 m wide between two walls hung the autopilot's car on the wall's foot; 16 pieces, 12 m of floor)
    const he = c.floor - 1.5, P: [number, number, number][] = []
    const qx = 2 * mx - (c.ex + bx) / 2, qz = 2 * mz - (c.ez + bz) / 2
    for (let k = 0; k <= 16; k++) { const t = k / 16, u = 1 - t; P.push([u * u * c.ex + 2 * u * t * qx + t * t * bx, u * u * c.ez + 2 * u * t * qz + t * t * bz, he + 0.3 + (c.floor - he - 0.3) * t]) }
    const i0 = Math.max(1, Math.floor((Math.min(c.x - 200, c.ex - 60) - g.origin) / g.step)), i1 = Math.min(n - 2, Math.ceil((Math.max(c.x + 200, c.ex + 60) - g.origin) / g.step))
    const j0 = Math.max(1, Math.floor((Math.min(c.z - 200, c.ez - 60) - g.origin) / g.step)), j1 = Math.min(n - 2, Math.ceil((Math.max(c.z + 200, c.ez + 60) - g.origin) / g.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * g.step, z = g.origin + j * g.step, old = raw[j * n + i] * kq + g.min
      let shape = c.floor + wall(Math.hypot(x - c.x, z - c.z) - R)
      for (let q = 0; q + 1 < P.length; q++) {
        const [ax, az, ah] = P[q], [qx, qz, qh] = P[q + 1], sx = qx - ax, sz = qz - az, t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz)))
        shape = Math.min(shape, ah + (qh - ah) * t + wall(Math.hypot(x - ax - sx * t, z - az - sz * t) - 6))
      }
      if (shape > old + 8) continue
      // (a smooth minimum over 6 m: the cut's lip rounds into the hill — and never above the ground that was)
      const hk = Math.max(0, Math.min(1, 0.5 + (old - shape) / 12)), sm = old + (shape - old) * hk - 6 * hk * (1 - hk)
      const nh = Math.min(old, sm)
      if (nh < old - 0.01) raw[j * n + i] = Math.max(0, Math.round((nh - g.min) / kq))
    }
    out.push({ x: c.x, z: c.z, floor: c.floor, r: R, ex: c.ex, ez: c.ez, mx, mz, path: P.map(([x, z]) => [x, z] as [number, number]) })
  }
  return out
}

/** A SUNKEN COURT: its middle, its floor's and its rim's heights (m), the side its stair comes down (0 +z, 1 +x, 2 −z, 3 −x). */
export interface Court { x: number; z: number; floor: number; rim: number; side: number }
/** Half its floor (m: the 3 × 3 vertices lowered), and how deep under the lowest ground round it. */
export const COURT_HALF = 8, COURT_DEEP = 5

/**
 * THE SUNKEN COURTS (2026-11-12, docs/NEXT_outland.md §1 "secret places" — Wardens.ts dresses them): a handful of
 * square pits in the outland's open ground — a 16 m floor 5 m down, its walls a ring of stone, a stair down one side.
 * The ground is CUT HERE, in the samples themselves as the map loads (the 8 m grid: 3 × 3 vertices set to the floor),
 * so the drawn ground, its normals, the quadtree's bounds, the physics' tiles, the grass and the chart all read one
 * shape — as the lakes' bowls do, only made at load, not by wilds.py (no file changes: `far.bin` is as it was; the
 * walls' anti-aliasing has nothing to do — a 5 m step over a cell bends 5 m). The one cell of slope round the floor is
 * under the ring's stone (Wardens.ts), the stair's side is the stair's own ramp.
 * Where: one a ~3 km cell of the playable land outside the box, seeded — the flattest spot of 40 tried (2.2 m of fall over 64 m, at most) that is 70 m+
 * off any road, clear of the lakes, the places, the bridges, the off-road zones and the box.
 */
export function sinkCourts(meta: MapMeta, raw: Uint16Array, vales: Vale[] = []): Court[] {
  const O = meta.outland, g = meta.far, n = g.n
  if (!O || meta.id !== 'valley') return []
  const half = -meta.inner.origin, play = Math.max(half, -g.origin - 2048)
  if (play <= half + 100) return []
  const H = (i: number, j: number) => raw[j * n + i] * (g.range / 65535) + g.min
  const roadNear = roadFinder(meta)
  const keep: [number, number, number][] = [...outlandKeep(meta, 0), ...(O.meadows ?? []).map((M) => [M.x, M.z, M.r * 0.6] as [number, number, number]), ...vales.flatMap((v) => [[v.x, v.z, 260], [v.ex, v.ez, 160]] as [number, number, number][])]
  const out: Court[] = []
  const CELL = 3000
  for (let gz = -play; gz < play; gz += CELL) for (let gx = -play; gx < play; gx += CELL) {
    let s = (Math.imul(Math.round(gx) + 0x9e37, 73856093) ^ Math.imul(Math.round(gz) + 0x79b9, 19349663) ^ 0x51ed) >>> 0
    const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
    let best: { i: number; j: number; sp: number } | null = null
    for (let t = 0; t < 40; t++) {
      const x = gx + 200 + rnd() * (CELL - 400), z = gz + 200 + rnd() * (CELL - 400)
      const i = Math.round((x - g.origin) / g.step), j = Math.round((z - g.origin) / g.step), wx = g.origin + i * g.step, wz = g.origin + j * g.step
      if (Math.max(Math.abs(wx), Math.abs(wz)) > play - 260 || (Math.abs(wx) < half + 260 && Math.abs(wz) < half + 260)) continue
      let lo = Infinity, hi = -Infinity
      for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const h = H(i + a, j + b); lo = Math.min(lo, h); hi = Math.max(hi, h) }
      const sp = hi - lo
      if (sp > 2.2 || (best && sp >= best.sp)) continue
      if (keep.some(([kx, kz, kr]) => (wx - kx) ** 2 + (wz - kz) ** 2 < kr * kr) || roadNear(wx, wz, 70)) continue
      if (out.some((c) => (c.x - wx) ** 2 + (c.z - wz) ** 2 < 1200 * 1200)) continue
      best = { i, j, sp }
    }
    if (!best) continue
    const { i, j } = best, x = g.origin + i * g.step, z = g.origin + j * g.step
    let lo = Infinity, rim = -Infinity
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const h = H(i + a, j + b); lo = Math.min(lo, h); if (Math.max(Math.abs(a), Math.abs(b)) === 2) rim = Math.max(rim, h) }
    const floorRaw = Math.max(0, Math.round(((lo - COURT_DEEP - g.min) / g.range) * 65535))
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) raw[(j + b) * n + i + a] = floorRaw
    // (its stair: down the side that faces the nearest road within 600 m — else the seed's)
    const q = roadNear(x, z, 600)
    const side = q ? (Math.abs(q[0] - x) > Math.abs(q[1] - z) ? (q[0] > x ? 1 : 3) : q[1] > z ? 0 : 2) : Math.floor(rnd() * 4)
    out.push({ x, z, floor: floorRaw * (g.range / 65535) + g.min, rim, side })
  }
  return out
}

/** … and where the load's late cuts wrote finer ones than the samples hold (up to 5 mm — the valley's grid): the steps of a
 *  float between the two, a cell; `finer` puts them back. The valley's woods and stones are placed by them: one cell off,
 *  and every tree after it in the seeded sequence stood elsewhere (2026-12-22). */
export function fineOf(H: Float32Array, raw: Uint16Array, g: Grid): Int16Array {
  const a = new Int32Array(H.buffer, H.byteOffset, H.length), b = new Int32Array(heightsOf(raw, g).buffer), o = new Int16Array(H.length)
  for (let i = 0; i < o.length; i++) { const d = a[i] - b[i]; if (d > 32767 || d < -32768) throw new Error('a height too far from its sample'); o[i] = d }
  return o
}
function finer(H: Float32Array, fine?: Int16Array): Float32Array {
  if (fine) { const a = new Int32Array(H.buffer, H.byteOffset, H.length); for (let i = 0; i < a.length; i++) if (fine[i]) a[i] += fine[i] }
  return H
}

/** Heights (m) from the 16-bit samples. */
export function heightsOf(raw: Uint16Array, g: Grid): Float32Array {
  const h = new Float32Array(raw.length), k = g.range / 65535
  for (let i = 0; i < raw.length; i++) h[i] = raw[i] * k + g.min
  return h
}

/** THE OUTLAND'S ROADS as a field the ground paints from and the game asks (meta.outland.trails — scripts/oth/wilds.py,
 *  2026-11-11): the SIGNED distance to the nearest road's EDGE (−ROAD_REACH … +ROAD_REACH m ↔ 0 … 255; negative on the
 *  road), ROAD_STEP m texels over the playable land. Signed to the edge, not the distance to the centre line: read
 *  bilinear, a straight edge between texels comes out exact — a 6.6 m road keeps its width from 4 m texels (the centre
 *  line's V would not). 3072² bytes for the valley's 12 km (9.4 MB); 2 × 2 where a world has no roads.
 *  (2026-11-14: TWO bytes a texel — R this, G the narrow ways' field, paths.ts pathField: 18.9 MB.) */
export const ROAD_STEP = 4, ROAD_REACH = 8
/** A world without roads: 2 × 2 texels of "far from any" (half 1: the shader and `roadEdge` read nothing; a 1 × 1
 *  texture the WebGPU backend would not bind — every frame an error, the desert black). */
export const NO_ROADS = (): PreparedMap['road'] => ({ n: 2, half: 1, hw: 3, tex: new Uint8Array(8).fill(255) })
export function roadField(meta: MapMeta): PreparedMap['road'] {
  const tr = meta.outland?.trails
  if (!tr?.lines?.length) return NO_ROADS()
  const half = meta.outland!.play, n = Math.round((2 * half) / ROAD_STEP), hw = tr.hw, R = hw + ROAD_REACH
  const tex = new Uint8Array(n * n * 2).fill(255)
  // (… and under an overlook's DECK — Wonders.lookout: out from its road's end over the brink — the same bare earth: no
  //  grass up through its planks)
  const decks = (meta.outland!.places ?? []).filter((p) => p.deck).map((p) => [[p.x, p.z], [p.x + Math.cos(p.rot ?? 0) * 24, p.z + Math.sin(p.rot ?? 0) * 24]])
  // (a ROCKY way's line — ways.ts: the shelves, the passes — a road to the GPS but not painted one: its rock shows)
  for (const L of [...tr.lines.filter((L) => !rockyWayLine(L)), ...decks]) for (let k = 0; k + 1 < L.length; k++) {
    const ax = L[k][0], az = L[k][1], dx = L[k + 1][0] - ax, dz = L[k + 1][1] - az, l2 = dx * dx + dz * dz || 1e-9
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - R + half) / ROAD_STEP)), i1 = Math.min(n - 1, Math.floor((Math.max(ax, ax + dx) + R + half) / ROAD_STEP))
    const j0 = Math.max(0, Math.floor((Math.min(az, az + dz) - R + half) / ROAD_STEP)), j1 = Math.min(n - 1, Math.floor((Math.max(az, az + dz) + R + half) / ROAD_STEP))
    for (let j = j0; j <= j1; j++) {
      const z = -half + (j + 0.5) * ROAD_STEP
      for (let i = i0; i <= i1; i++) {
        const x = -half + (i + 0.5) * ROAD_STEP
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), ex = x - ax - t * dx, ez = z - az - t * dz
        const v = Math.round(Math.max(0, Math.min(1, (Math.sqrt(ex * ex + ez * ez) - hw + ROAD_REACH) / (2 * ROAD_REACH))) * 255)
        if (v < tex[(j * n + i) * 2]) tex[(j * n + i) * 2] = v
      }
    }
  }
  return { n, half, hw, tex }
}

/** Normals: central differences, x / z components in 0..255 (y rebuilt in the shader). */
export function normalsOf(h: Float32Array, g: Grid): Uint8Array {
  const n = g.n, nb = new Uint8Array(n * n * 2), s2 = 2 * g.step
  for (let j = 0; j < n; j++) {
    const j0 = Math.max(0, j - 1) * n, j1 = Math.min(n - 1, j + 1) * n, r = j * n
    for (let i = 0; i < n; i++) {
      const dx = (h[r + Math.min(n - 1, i + 1)] - h[r + Math.max(0, i - 1)]) / s2
      const dz = (h[j1 + i] - h[j0 + i]) / s2
      const inv = 1 / Math.sqrt(dx * dx + 1 + dz * dz)
      nb[(r + i) * 2] = Math.round((-dx * inv * 0.5 + 0.5) * 255)
      nb[(r + i) * 2 + 1] = Math.round((-dz * inv * 0.5 + 0.5) * 255)
    }
  }
  return nb
}

/** Bilinear height on one grid (clamped). */
function sampleGrid(h: Float32Array, g: Grid, x: number, z: number): number {
  const n = g.n
  let fx = (x - g.origin) / g.step, fz = (z - g.origin) / g.step
  fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx
  fz = fz < 0 ? 0 : fz > n - 1.0001 ? n - 1.0001 : fz
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * n + i
  const a = h[k] + (h[k + 1] - h[k]) * tx, b = h[k + n] + (h[k + n + 1] - h[k + n]) * tx
  return a + (b - a) * tz
}

/** Coarse distance fields (4 m cells over the box, m, capped): to the nearest TRACK centre line (≤ 48 m) and to the
 *  RIVER / lake / pond shores (≤ 80 m) — the woods, bushes and boulders line the tracks and the banks with them. */
export function distanceFields(meta: MapMeta): PreparedMap['fields'] {
  const half = -meta.inner.origin, C = 4, n = Math.ceil((2 * half) / C) + 1
  const stamp = (out: Float32Array, pts: [number, number][], cap: number) => {
    out.fill(cap)
    const r = Math.ceil(cap / C)
    // (Math.sqrt, not Math.hypot — 2026-11-17, the load: hypot is several times slower in V8, and this is ~15 M of
    //  them; stored as Float32 the field is the same to the bit — checked)
    for (const [x, z] of pts) {
      const ci = Math.round((x + half) / C), cj = Math.round((z + half) / C)
      for (let j = Math.max(0, cj - r); j <= Math.min(n - 1, cj + r); j++) {
        const dz = j * C - half - z, row = j * n
        for (let i = Math.max(0, ci - r); i <= Math.min(n - 1, ci + r); i++) {
          const dx = i * C - half - x, d = Math.sqrt(dx * dx + dz * dz)
          if (d < out[row + i]) out[row + i] = d
        }
      }
    }
  }
  // the polylines resampled every 4 m
  const dense = (xs: number[], zs: number[]) => {
    const out: [number, number][] = []
    for (let k = 0; k < xs.length - 1; k++) {
      const L = Math.hypot(xs[k + 1] - xs[k], zs[k + 1] - zs[k]), m = Math.max(1, Math.ceil(L / 4))
      for (let s = 0; s < m; s++) out.push([xs[k] + ((xs[k + 1] - xs[k]) * s) / m, zs[k] + ((zs[k + 1] - zs[k]) * s) / m])
    }
    return out
  }
  const track = new Float32Array(n * n)
  stamp(track, meta.trails.lines.flatMap((l) => dense(l.map((p) => p[0]), l.map((p) => p[1]))), 48)
  const river = new Float32Array(n * n)
  const r = meta.water.river, L = meta.water.lake
  const shore: [number, number][] = dense(r.x, r.z)
  for (let a = 0; a < 200; a++) { // the lake's ellipse
    const t = (a / 200) * Math.PI * 2, c = Math.cos(L.rot), s = Math.sin(L.rot), ex = Math.cos(t) * L.rx, ez = Math.sin(t) * L.rz
    shore.push([L.cx + ex * c - ez * s, L.cz + ex * s + ez * c])
  }
  for (const P of meta.water.ponds ?? []) { // (and every pond's and small lake's shore)
    const c = Math.cos(P.rot), s = Math.sin(P.rot), rx = P.rx / 1.16, rz = P.rz / 1.16
    const m = Math.max(24, Math.ceil((2 * Math.PI * Math.max(rx, rz)) / 6))
    for (let a = 0; a < m; a++) {
      const t = (a / m) * Math.PI * 2, ex = Math.cos(t) * rx, ez = Math.sin(t) * rz
      shore.push([P.cx + ex * c - ez * s, P.cz + ex * s + ez * c])
    }
  }
  stamp(river, shore, 80)
  return { n, track, river }
}

/** THE OUTLAND'S ROADS INSIDE THE BOX (2026-12-08): their distance (m, ≤ 48) on distanceFields' 4 m cells — the
 *  connectors wilds.py runs in to the box's tracks and the ones roadjoin.ts joins to its dead ends. distanceFields'
 *  `track` is the box's own tracks: what keeps off a road there (the outcrops, the river's beds at a ford) asks both. */
export function outlandRoadField(meta: MapMeta): Float32Array {
  const half = -meta.inner.origin, C = 4, fn = Math.ceil((2 * half) / C) + 1
  const out = new Float32Array(fn * fn).fill(48), r = Math.ceil(48 / C)
  for (const L of meta.outland?.trails?.lines ?? []) for (let k = 0; k + 1 < L.length; k++) {
    const [ax, az] = L[k], [bx, bz] = L[k + 1]
    if (Math.max(Math.abs(ax), Math.abs(az)) > half + 60 && Math.max(Math.abs(bx), Math.abs(bz)) > half + 60) continue
    const l = hyp(bx - ax, bz - az), m = Math.max(1, Math.ceil(l / 4))
    for (let t = 0; t < m; t++) {
      const x = ax + ((bx - ax) * t) / m, z = az + ((bz - az) * t) / m, ci = Math.round((x + half) / C), cj = Math.round((z + half) / C)
      for (let j = Math.max(0, cj - r); j <= Math.min(fn - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(fn - 1, ci + r); i++) {
        const d = Math.sqrt((i * C - half - x) ** 2 + (j * C - half - z) ** 2)
        if (d < out[j * fn + i]) out[j * fn + i] = d
      }
    }
  }
  return out
}
/** How far each water mesh reaches past its line / ellipse (Water.ts draws them so; the banks clip them): the river's
 *  ribbon and the streams' (× their half width), the lake's disc (× its radii); a pond's disc is its ellipse. */
export const RIVER_WIDEN = 1.75, STREAM_WIDEN = 1.6, LAKE_DISC = 1.75

type Flow = { x: number[]; z: number[]; y: number[]; hw: number[]; wk?: number[] }

/** A ribbon's reach (× its half width) where its water was raised to meet a lake over its banks (reconcileWater): the
 *  raised water spreads to the shore the ground gives it, and the ribbon has to reach that shore. */
export const RAMP_WIDEN = 3

/**
 * THE WATER RECONCILED WITH THE GROUND (2026-11-04, the user: "two types of water … not connected, one goes above the
 * other — I want a proper transition, on the ground, not in the air"): where a river or a stream runs into or out of a
 * lake or a pond, the two surfaces must be ONE height at the shore. The valley's river left its 58 m lake at 56.8 m — a
 * 1.2 m step of water at the outlet; the desert's river came into the lagoon 0.2 m over it and left it 0.5 m under.
 * The still water keeps its level (its beach, its dock, the rowboat were all made for it — lowered to its outlet's
 * banks it left a bare ring of lake bed and the boat in the ground); the line comes to it: from where it crosses the
 * body's ellipse (its ground ends there in the channel — waterOwner's corridors) it is eased to the body's level over
 * ≤ 40 m (≤ 5 %: the lake pours out down a short rapid, a river runs down into it), at that level inside, downstream
 * never rising. Where that raises it over its banks the ribbon reaches further (`wk`): the water meets the ground, it
 * never hangs off an edge. A stream that joins the river follows the river there. In place on meta.water, in the
 * loader's worker, before anything reads it. (Each line keeps its points' order — the camps and river stones walk it.)
 */
export function reconcileWater(meta: MapMeta, innerH: Float32Array): void {
  const W = meta.water, e = -meta.inner.origin - meta.inner.step
  const ground = (x: number, z: number) => sampleGrid(innerH, meta.inner, x, z)
  const inBox = (x: number, z: number) => Math.abs(x) < e && Math.abs(z) < e
  const flows: Flow[] = [W.river, ...(W.streams ?? [])]
  const widen = (f: number) => (f === 0 ? RIVER_WIDEN : STREAM_WIDEN)
  // per line: downstream toward index 0 (ds −1) or toward its end (+1), the arc length, its banks' tops (the lower
  // side, 1.5 half widths out)
  const info = flows.map((L) => {
    const n = L.x.length, ds = L.y[0] <= L.y[n - 1] ? -1 : 1
    const s = new Float64Array(n), bank = new Float64Array(n)
    for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(L.x[i] - L.x[i - 1], L.z[i] - L.z[i - 1])
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
      let tx = L.x[b] - L.x[a], tz = L.z[b] - L.z[a]
      const l = Math.hypot(tx, tz) || 1
      tx /= l; tz /= l
      const w = L.hw[i] * 1.5
      bank[i] = inBox(L.x[i], L.z[i]) ? Math.min(ground(L.x[i] - tz * w, L.z[i] + tx * w), ground(L.x[i] + tz * w, L.z[i] - tx * w)) : Infinity
    }
    return { n, ds, s, bank }
  })
  const downhill = (f: number) => {
    const y = flows[f].y, { n, ds } = info[f]
    if (ds < 0) for (let i = n - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1])
    else for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1])
  }
  // ease line f by `delta` at arc length sJ — held for `hold` m, then fading over D m — on the side `dir` (−1 lower
  // indices, +1 higher)
  const ease = (f: number, sJ: number, from: number, dir: number, delta: number, hold = 0) => {
    const L = flows[f], I = info[f], D = Math.min(40, Math.max(8, Math.abs(delta) / 0.05))
    for (let k = from; k >= 0 && k < I.n; k += dir) {
      const d = Math.max(0, Math.abs(I.s[k] - sJ) - hold)
      if (d >= D) break
      const u = 1 - d / D
      L.y[k] += delta * u * u * (3 - 2 * u)
      if (delta > 0 && L.y[k] > I.bank[k]) (L.wk ??= L.hw.map(() => widen(f)))[k] = RAMP_WIDEN // (raised over its banks only)
    }
  }
  const bodies = [W.lake, ...(W.ponds ?? [])]
  for (const P of bodies) {
    const c = Math.cos(P.rot), sn = Math.sin(P.rot)
    const q = (x: number, z: number) => { const dx = x - P.cx, dz = z - P.cz; return Math.hypot((dx * c + dz * sn) / P.rx, (-dx * sn + dz * c) / P.rz) }
    flows.forEach((L, f) => {
      const I = info[f]
      for (let i = 0; i < I.n - 1; i++) {
        const qa = q(L.x[i], L.z[i]), qb = q(L.x[i + 1], L.z[i + 1])
        if (qa < 1 === qb < 1) continue
        const t = (1 - qa) / (qb - qa), y = L.y[i] + (L.y[i + 1] - L.y[i]) * t
        const outside = qa >= 1 ? i : i + 1, dir = outside === i ? -1 : 1
        // (held at the level for 8 m: the still water's ground reaches a cell or so past its ellipse in the channel —
        //  the two surfaces meet at one height where one hands over to the other)
        if (Math.abs(P.level - y) > 0.01) ease(f, I.s[i] + (I.s[i + 1] - I.s[i]) * t, outside, dir, P.level - y, 8)
        for (let k = outside - dir; k >= 0 && k < I.n && q(L.x[k], L.z[k]) < 1; k -= dir) L.y[k] = P.level
      }
    })
  }
  flows.forEach((_, f) => downhill(f))
  // a stream that joins the river: its mouth at the river's surface there (the river may have been eased)
  const R = W.river
  ;(W.streams ?? []).forEach((S, j) => {
    const f = j + 1, I = info[f], m = I.ds < 0 ? 0 : I.n - 1
    let best = Infinity, ry = 0, rhw = 0
    for (let i = 0; i < R.x.length; i++) {
      const d = Math.hypot(R.x[i] - S.x[m], R.z[i] - S.z[m])
      if (d < best) { best = d; ry = R.y[i]; rhw = R.hw[i] }
    }
    if (best > rhw * 1.5 + 4 || Math.abs(ry - S.y[m]) < 0.02) return
    ease(f, I.s[m], m, I.ds < 0 ? 1 : -1, ry - S.y[m])
    downhill(f)
  })
}

/** (roadjoin.ts, in the loader) the dead ends found, joined and graded into both grids; the joins become outland
 *  roads, and what was found is kept for the game (meta.joins — the rocks on them taken away; the harness reads it). */
function joinDeadEnds(meta: MapMeta, innerRaw: Uint16Array, innerH: Float32Array, farRaw: Uint16Array, farH: Float32Array): void {
  const half = -meta.inner.origin, inBox = (x: number, z: number) => Math.abs(x) < half - 4 && Math.abs(z) < half - 4
  const height = (x: number, z: number) => (inBox(x, z) ? sampleGrid(innerH, meta.inner, x, z) : sampleGrid(farH, meta.far, x, z))
  const W = meta.water, O = meta.outland
  // the water: the lake and the ponds (their ellipse, the ground under their level), the outland's lakes, the river
  // and the streams (within their half width + 4 m)
  const still = [W.lake, ...(W.ponds ?? [])]
  const flow = new Map<number, [number, number, number][]>()
  for (const L of [W.river, ...(W.streams ?? [])]) for (let i = 0; i < L.x.length; i++) {
    const k = Math.floor(L.x[i] / 32) * 100000 + Math.floor(L.z[i] / 32), a = flow.get(k)
    if (a) a.push([L.x[i], L.z[i], L.hw[i] + 4]); else flow.set(k, [[L.x[i], L.z[i], L.hw[i] + 4]])
  }
  const wet = (x: number, z: number) => {
    for (const P of still) {
      const c = Math.cos(P.rot), s = Math.sin(P.rot), dx = x - P.cx, dz = z - P.cz
      if (((dx * c + dz * s) / (P.rx + 6)) ** 2 + ((-dx * s + dz * c) / (P.rz + 6)) ** 2 < 1) return true
    }
    for (const L of O?.lakes ?? []) if (Math.hypot(x - L.x, z - L.z) < L.r + 6) return true
    const ci = Math.floor(x / 32), cj = Math.floor(z / 32)
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const [fx, fz, r] of flow.get(i * 100000 + j) ?? []) if ((fx - x) ** 2 + (fz - z) ** 2 < r * r) return true
    return false
  }
  // the places a road may end at — and whose ground a join keeps off
  const places = [
    ...(meta.landmarks ?? []).map((l) => ({ x: l.x, z: l.z, r: (l.r ?? 10) + 35 })),
    ...VALLEY_REGIONS.flatMap((r) => (r.fresh ? [{ x: r.fresh.x, z: r.fresh.z, r: 45 }] : r.seat ? [{ x: r.seat.x, z: r.seat.z, r: 45 }] : [])),
    ...SHOPS.map((s) => ({ x: s.x, z: s.z, r: 45 })),
    ...(O?.places ?? []).map((q) => ({ x: q.x, z: q.z, r: (q.r ?? 20) + 45 })),
    ...(O?.lakes ?? []).map((q) => ({ x: q.x, z: q.z, r: q.r + 40 })),
    ...still.map((q) => ({ x: q.cx, z: q.cz, r: Math.max(q.rx, q.rz) + 30 })),
  ]
  const edge = Math.max(O?.play ?? 0, half) - 90, hw = O?.trails?.hw ?? meta.trails.hw
  const j = planJoins(meta, { height, wet, edge }, places)
  if (j.roads.length) {
    gradeJoins(j.roads, j.profiles, hw, meta.inner, innerRaw, innerH, inBox)
    gradeJoins(j.roads, j.profiles, hw, meta.far, farRaw, farH, (x, z) => !inBox(x, z))
    if (O) (O.trails ??= { hw, lines: [] }).lines.push(...j.roads)
  }
  // (where no join reached: a LOOKOUT — an outland place, Wonders builds it: a deck over the brink, or a cairn and a
  //  pennant — named for the place it looks toward)
  if (O && j.lookouts.length) {
    const used = new Set((O.places ?? []).map((q) => q.name))
    j.lookouts.forEach((q, i) => {
      let name = q.near ? (/lookout|overlook/i.test(q.near) ? q.near : `${q.near} ${q.deck ? 'Overlook' : 'Lookout'}`) : q.deck ? 'The Brink' : "Road's End"   // (never 'Ridge Lookout Lookout')
      for (let k = 2; used.has(name); k++) name = `${name.replace(/ \d+$/, '')} ${k}`   // (\d — 'Road's End 2 3 4' came of / d+$/)
      used.add(name)
      ;(O.places ??= []).push({ id: 500 + i, kind: 'view', name, x: q.x, z: q.z, y: height(q.x, q.z), r: 30, rot: q.rot, deck: q.deck })
    })
  }
  // (EVERY WAY'S END that meets no road a LOOKOUT — ways.ts: a ghat road climbs to a hill's top and stops there, a shelf's
  //  end not joined within reach stops by its water; the user: "a road can end if it's a view point": a cairn and a pennant,
  //  named for the landmark it looks toward)
  if (O) {
    let id = 600
    const used = new Set((O.places ?? []).map((q) => q.name)), all = [...(O.trails?.lines ?? []), ...meta.trails.lines]   // (the valley's tracks too)
    for (const W of WAYS) {
      if (W.road === false) continue
      const own = all.find((l) => l[0][0] === W.pts[0][0] && l[0][1] === W.pts[0][1])
      if (!own) continue   // (its road not laid — ?ways=0)
      for (const atEnd of [false, true]) {
        const n = W.pts.length, e = atEnd ? W.pts[n - 1] : W.pts[0], b = atEnd ? W.pts[Math.max(0, n - 4)] : W.pts[Math.min(n - 1, 3)]
        if (all.some((l) => l !== own && l.some((p, k) => { if (!k) return false; const a = l[k - 1], ux = p[0] - a[0], uz = p[1] - a[1], t = Math.max(0, Math.min(1, ((e[0] - a[0]) * ux + (e[1] - a[1]) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(e[0] - a[0] - ux * t, e[1] - a[1] - uz * t) < 16 }))) continue
        if ((O.places ?? []).some((q) => Math.hypot(q.x - e[0], q.z - e[1]) < 60)) continue
        const near = (meta.landmarks ?? []).map((l) => ({ n: l.name, d: Math.hypot(l.x - e[0], l.z - e[1]) })).sort((p, c) => p.d - c.d)[0]
        const kind = W.name?.startsWith('ghat') ? 'Pass' : 'Shore'
        let name = near && near.d < 1500 ? `${near.n} ${kind}` : kind === 'Pass' ? 'High Pass' : 'Lakeside'
        for (let k = 2; used.has(name); k++) name = `${name.replace(/ \d+$/, '')} ${k}`
        used.add(name)
        ;(O.places ??= []).push({ id: id++, kind: 'view', name, x: e[0], z: e[1], y: height(e[0], e[1]), r: 30, rot: Math.atan2(e[1] - b[1], e[0] - b[0]), deck: false })
      }
    }
    // (… and a PATH's far end — paths.ts: from a shore, a valley floor or a place no road nears, on to a road; where it
    //  began nothing marked it, the road check counted it a dead end: a lookout there, named for what it looks toward)
    const P = meta.paths, everyLine = [...all, ...(P?.lines ?? [])]
    P?.lines.forEach((L, li) => {
      if (P.kind[li] !== 'path' || L.length < 2) return
      for (const atEnd of [false, true]) {
        const n = L.length, e = atEnd ? L[n - 1] : L[0], b = atEnd ? L[Math.max(0, n - 4)] : L[Math.min(n - 1, 3)]
        if (everyLine.some((l) => l !== L && l.some((p, k) => { if (!k) return false; const a = l[k - 1], ux = p[0] - a[0], uz = p[1] - a[1], t = Math.max(0, Math.min(1, ((e[0] - a[0]) * ux + (e[1] - a[1]) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(e[0] - a[0] - ux * t, e[1] - a[1] - uz * t) < 16 }))) continue
        if ((O.places ?? []).some((q) => Math.hypot(q.x - e[0], q.z - e[1]) < 60)) continue
        const near = (meta.landmarks ?? []).map((l) => ({ n: l.name, d: Math.hypot(l.x - e[0], l.z - e[1]) })).sort((p, c) => p.d - c.d)[0]
        let name = near && near.d < 1500 ? `${near.n} Trail's End` : P.to[li] ? `${P.to[li]} Trail's End` : "Trail's End"
        for (let k = 2; used.has(name); k++) name = `${name.replace(/ \d+$/, '')} ${k}`
        used.add(name)
        ;(O.places ??= []).push({ id: id++, kind: 'view', name, x: e[0], z: e[1], y: height(e[0], e[1]), r: 30, rot: Math.atan2(e[1] - b[1], e[0] - b[0]), deck: false })
      }
    })
  }
  meta.joins = { roads: j.roads, ends: j.ends }
}

/**
 * WHERE A NEW GAME STARTS (start.ts — 2026-12-04): THE SHORE ROAD from the cars to the main track (the rocky ground
 * lifted and painted here once was taken out at the user's word, the same day): smoothed (Chaikin, twice), every 4 m, its profile the ground's eased over ±12 m, GRADED as the
 * dead ends' joins are (roadjoin.gradeJoins) and laid as one of the outland's kind of road (painted, the grass and the
 * woods keep off it, the GPS routes over it); and the BAYS' PAD across the road's head, level (four cars side by side).
 * The box's grid only: the spot is well inside it.
 */

function startGround(meta: MapMeta, innerRaw: Uint16Array, innerH: Float32Array, mask: Uint8Array, mounds = true, crown = true, base = true): void {
  const S = START_SPOTS[meta.id], g = meta.inner
  if (!S) return
  if (mounds && S.mounds?.length) startMounds(meta, S.mounds, innerRaw, innerH, mask)
  if (crown && S.crown) knollPad(meta, S.crown, innerRaw, innerH)
  if (base && S.base) startBase(meta, S, innerRaw, innerH, mask)
  // the road: smoothed, every 4 m, its profile the ground's eased
  let L = S.road.map(([x, z]) => [x, z] as [number, number])
  for (let it = 0; it < 2; it++) {
    const o: [number, number][] = [L[0]]
    for (let i = 0; i + 1 < L.length; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1]; o.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]) }
    o.push(L[L.length - 1]); L = o
  }
  const pts: [number, number][] = [L[0]]
  let carry = 0
  for (let i = 0; i + 1 < L.length; i++) {
    const [ax, az] = L[i], [bx, bz] = L[i + 1], d = Math.hypot(bx - ax, bz - az)
    let t = 4 - carry
    for (; t <= d; t += 4) pts.push([ax + ((bx - ax) * t) / d, az + ((bz - az) * t) / d])
    carry = d - (t - 4)
  }
  pts.push(L[L.length - 1])
  const ground = pts.map(([x, z]) => sampleGrid(innerH, g, x, z))
  const prof = ground.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 3); j <= Math.min(ground.length - 1, i + 3); j++) { s += ground[j]; c++ } return s / c })
  prof[prof.length - 1] = ground[ground.length - 1]   // (its end held at the track's own height)
  const O = meta.outland, hw = O?.trails?.hw ?? meta.trails.hw
  // (the bays' pad — start.ts: four cars side by side on the grass — LEVEL, at its ground's mean, every 2 m)
  const pad: [number, number][] = []
  for (let i = 0; i + 1 < S.pad.length; i++) {
    const [ax, az] = S.pad[i], [bx, bz] = S.pad[i + 1], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2))
    for (let q = i ? 1 : 0; q <= m; q++) pad.push([ax + ((bx - ax) * q) / m, az + ((bz - az) * q) / m])
  }
  const level = pad.reduce((a, [x, z]) => a + sampleGrid(innerH, g, x, z), 0) / Math.max(1, pad.length)
  gradeJoins([pts, pad], [prof, pad.map(() => level)], hw, g, innerRaw, innerH, () => true)
  // (the road laid as a road; the pad only levelled — the cars stand in the grass)
  if (O) (O.trails ??= { hw, lines: [] }).lines.push(pts)
}

/** THE START'S BASE AND ITS LIFT (start.ts `base`, `lift` — 2026-12-27, the user's picture): the ground across the road
 *  raised (domes, nothing within 4 m of a road, full from 11); then the base — a rectangle of ground LEVEL, `rise` over the
 *  road at the lane's foot, eased into the hill behind and down to the grass before it —, the lane down to the road; both
 *  laid as one of the outland's roads (its earth, the grass creeping over its edges, no tree or bush on it, the GPS's
 *  way), any rock paint on them cleared. The box's grid; at load, nothing a frame. */
function startBase(meta: MapMeta, S: StartSpot, innerRaw: Uint16Array, innerH: Float32Array, mask: Uint8Array): void {
  const g = meta.inner, n = g.n, k = 65535 / g.range, B = S.base!, O = meta.outland
  const put = (q: number, y: number) => { innerRaw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k))); innerH[q] = innerRaw[q] / k + g.min }
  const each = (x0: number, z0: number, r: number, f: (x: number, z: number, q: number) => void) => {
    for (let j = Math.max(0, Math.floor((z0 - r - g.origin) / g.step)); j <= Math.min(n - 1, Math.ceil((z0 + r - g.origin) / g.step)); j++)
      for (let i = Math.max(0, Math.floor((x0 - r - g.origin) / g.step)); i <= Math.min(n - 1, Math.ceil((x0 + r - g.origin) / g.step)); i++) f(g.origin + i * g.step, g.origin + j * g.step, j * n + i)
  }
  // the roads near by
  const near: [number, number, number, number][] = []
  for (const L of [...meta.trails.lines, ...(O?.trails?.lines ?? [])]) for (let i = 1; i < L.length; i++) if (Math.hypot(L[i][0] - B.x, L[i][1] - B.z) < 110) near.push([L[i - 1][0], L[i - 1][1], L[i][0], L[i][1]])
  const road = (x: number, z: number) => { let d = 99; for (const [ax, az, bx, bz] of near) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9))); d = Math.min(d, hyp(x - ax - t * dx, z - az - t * dz)) } return d }
  // the lift
  const up = new Map<number, number>()
  for (const [mx, mz, r, h] of S.lift ?? []) each(mx, mz, r, (x, z, q) => { const d = hyp(x - mx, z - mz); if (d < r) up.set(q, Math.max(up.get(q) ?? 0, h * (0.5 + 0.5 * Math.cos((Math.PI * d) / r)) * sm(4, 11, road(x, z)))) })
  for (const [q, y] of up) put(q, innerH[q] + y)
  // the base: level within its rectangle, eased out over 7 m
  const foot = B.lane[B.lane.length - 1], low = sampleGrid(innerH, g, foot[0], foot[1]), level = low + B.rise
  const c = Math.cos(B.heading), s = Math.sin(B.heading), [hu, hv] = B.half, EDGE = 7
  // (… and round the workshop at its side — StartYard.ts)
  const [sx, sz] = [B.x - c * B.shed[0] - s * B.shed[1], B.z + s * B.shed[0] - c * B.shed[1]]
  const out = (x: number, z: number) => { const dx = x - B.x, dz = z - B.z; return Math.min(Math.max(0, hyp(x - sx, z - sz) - 5), hyp(Math.max(0, Math.abs(dx * c - dz * s) - hu), Math.max(0, Math.abs(-dx * s - dz * c) - hv))) }
  each(B.x, B.z, hu + hv + EDGE + 4, (x, z, q) => { const w = (1 - sm(0, EDGE, out(x, z))) * sm(3.5, 7, road(x, z)); if (w > 0) put(q, innerH[q] + (level - innerH[q]) * w) })
  // the lane
  const at = [0]
  for (let i = 1; i < B.lane.length; i++) at.push(at[i - 1] + hyp(B.lane[i][0] - B.lane[i - 1][0], B.lane[i][1] - B.lane[i - 1][1]))
  gradeJoins([B.lane], [at.map((d) => level + (low - level) * (d / at[at.length - 1]))], 2.2, g, innerRaw, innerH, () => true)
  // its earth: the lane from the road, then round the base's floor
  const w = (u: number, v: number): [number, number] => [B.x + c * u - s * v, B.z - s * u - c * v]
  const hw = O?.trails?.hw ?? meta.trails.hw, iu = hu - hw + 0.6, iv = Math.max(0.4, hv - hw + 0.4)
  if (O) (O.trails ??= { hw, lines: [] }).lines.push([...[...B.lane].reverse(), w(0, iv), w(iu, iv), w(iu, -iv), w(-iu, -iv), w(-iu, iv), w(0, iv), w(0, -iv)])
  // (no rock paint on it)
  const M = meta.mask
  if (mask.length < M.n * M.n * 4) return
  const R = hu + hv + 10
  for (let j = Math.max(0, Math.floor((B.z - R - M.origin) / M.step)); j <= Math.min(M.n - 1, Math.ceil((B.z + R - M.origin) / M.step)); j++)
    for (let i = Math.max(0, Math.floor((B.x - R - M.origin) / M.step)); i <= Math.min(M.n - 1, Math.ceil((B.x + R - M.origin) / M.step)); i++) {
      const keep = sm(3, 8, out(M.origin + i * M.step, M.origin + j * M.step)), q = (j * M.n + i) * 4
      if (keep < 1) mask[q] = Math.round(mask[q] * keep)
      // (its earth the GOLDEN one — paint.ts reads the dryness)
      mask[q + 1] = Math.max(mask[q + 1], Math.round(163 * (1 - sm(0, 3, out(M.origin + i * M.step, M.origin + j * M.step)))))
    }
}

/** THE KNOLL'S PAD (start.ts `crown` — 2026-12-11): the crown BROADENED, its top kept — within r of (cx, cz) the ground
 *  brought up toward the top's height (the mean within 5 m), 45 % of its fall from there kept: a wider, gentler dome
 *  (the user's first view from the spawn kept — a crown cut LEVEL to its mean sank the car 3 m and hid the lake behind
 *  its own shoulder: tried and dropped the same day); from r to r + edge back to the ground as it was (smoothstep).
 *  Before the rock's outcrops — which keep off it (rockOutcrops' keep): their 0.45 m ledges were what a car slid on. */
/** THE TOWERS WHOSE WAY STOPS SHORT (2026-12-18, the user: "see the tower is unreachable"): Lookout Peak's — its trail
 *  ends 30 m off and 8 m under the summit, a 10 m step of rock between (the same on the old branch). */
const TOWER_RAMPS: readonly [number, number][] = [[-1180, -645.5]]
/** A RAMP from the nearest trail's end up to the tower at (tx, tz): a lane 7 m wide graded straight from the trail's
 *  height to the summit's (cut and fill, eased out over 6 m either side), its rock paint cleared (the trail's earth
 *  then grass). After the outcrops, before the beds and the normals. */
function towerRamp(meta: MapMeta, tx: number, tz: number, innerRaw: Uint16Array, innerH: Float32Array, mask: Uint8Array): void {
  const g = meta.inner, n = g.n, k = 65535 / g.range
  const hAt = (x: number, z: number) => innerH[Math.max(0, Math.min(n - 1, Math.round((z - g.origin) / g.step))) * n + Math.max(0, Math.min(n - 1, Math.round((x - g.origin) / g.step)))]
  let bx = 0, bz = 0, bd = 60
  for (const L of meta.trails?.lines ?? []) for (const p of [L[0], L[L.length - 1]]) { const d = Math.hypot(p[0] - tx, p[1] - tz); if (p && d < bd) { bd = d; bx = p[0]; bz = p[1] } }
  if (bd >= 60) return
  let ht = 0, c = 0
  for (let a = 0; a < 8; a++) { ht += hAt(tx + Math.sin(a) * 2, tz + Math.cos(a) * 2); c++ }
  ht /= c
  const h0 = hAt(bx, bz), dx = tx - bx, dz = tz - bz, L2 = dx * dx + dz * dz, W = 3.5, E = 6
  const x0 = Math.min(bx, tx) - W - E, x1 = Math.max(bx, tx) + W + E, z0 = Math.min(bz, tz) - W - E, z1 = Math.max(bz, tz) + W + E
  for (let j = Math.max(0, Math.floor((z0 - g.origin) / g.step)); j <= Math.min(n - 1, Math.ceil((z1 - g.origin) / g.step)); j++) {
    for (let i = Math.max(0, Math.floor((x0 - g.origin) / g.step)); i <= Math.min(n - 1, Math.ceil((x1 - g.origin) / g.step)); i++) {
      const x = g.origin + i * g.step, z = g.origin + j * g.step
      const t = Math.max(0, Math.min(1, ((x - bx) * dx + (z - bz) * dz) / L2)), d = Math.hypot(x - bx - dx * t, z - bz - dz * t)
      if (d >= W + E) continue
      const u = Math.max(0, Math.min(1, (d - W) / E)), w = 1 - u * u * (3 - 2 * u), q = j * n + i
      const y = innerH[q] + (h0 + (ht - h0) * t - innerH[q]) * w
      innerRaw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k)))
      innerH[q] = innerRaw[q] / k + g.min
    }
  }
  // (the rock paint off the lane and its shoulders)
  const G = meta.mask, mn = G.n
  if (mask.length < mn * mn * 4) return
  for (let j = Math.max(0, Math.floor((z0 - G.origin) / G.step)); j <= Math.min(mn - 1, Math.ceil((z1 - G.origin) / G.step)); j++) {
    for (let i = Math.max(0, Math.floor((x0 - G.origin) / G.step)); i <= Math.min(mn - 1, Math.ceil((x1 - G.origin) / G.step)); i++) {
      const x = G.origin + i * G.step, z = G.origin + j * G.step
      const t = Math.max(0, Math.min(1, ((x - bx) * dx + (z - bz) * dz) / L2)), d = Math.hypot(x - bx - dx * t, z - bz - dz * t)
      const w = 1 - sstep(W, W + E * 0.7, d), q = (j * mn + i) * 4
      if (w > 0) mask[q] = Math.round(mask[q] * (1 - w))
    }
  }
}
/**
 * THE VALLEY'S ROLLING GROUND (2026-12-18 — the user's picture, Over the Hill beside ours: "continuous rolling terrain —
 * hills and shallow valleys connect everywhere, not large flat areas … let roads follow the terrain (up, down, around)"):
 * the outland has rolled (sculptLowlands) since 2026-11-12, the box never had — its meadows between the hills were broad
 * even slopes, flat from the knoll. Now, as the map loads, its GENTLE ground (under ~0.12 over 40 m, gone by 0.3: the
 * hills keep their shape) rolls — swells ~230 m across ±7 m, smaller ones ~95 m ±2.6 m, their lattice bent by a slow
 * warp (no rows) — and THE ROADS GO WITH IT, up and over (its grades ≤ ~0.25). Held off the water (the river's, the
 * lake's and the ponds' shores: none within 26 m, full by 78), the places, the bridges' ends, the hidden basins, the
 * start's knoll, road and bays, the repair shops, the towers (and Lookout Peak's ramp), the technical districts and the
 * box's last 420 m (the outland's own there). Both grids, the box's samples: the far one under it the same. Nothing a
 * frame — the load's, cached.
 */
function rollValley(meta: MapMeta, innerRaw: Uint16Array, farRaw: Uint16Array): void {
  const half = -meta.inner.origin
  const river = distanceFields(meta), C = 4
  const riverAt = (x: number, z: number) => river.river[Math.max(0, Math.min(river.n - 1, Math.round((z + half) / C))) * river.n + Math.max(0, Math.min(river.n - 1, Math.round((x + half) / C)))]
  // what's kept (x, z, radius at 0, eased over the next 50 m)
  const keep: [number, number, number][] = []
  for (const L of meta.landmarks ?? []) keep.push([L.x, L.z, (L.r || 10) + 25])
  for (const b of meta.bridges ?? []) { keep.push([b.x0, b.z0, 40]); keep.push([b.x1, b.z1, 40]) }
  for (const h of meta.hidden ?? []) keep.push([h.x, h.z, Math.max(h.r, h.ro ?? 0) + 30])
  for (const sp of SHOPS) keep.push([sp.x, sp.z, 45])
  for (const r of VALLEY_REGIONS) { const p = r.fresh ?? r.seat; if (p) keep.push([p.x, p.z, 30]) }
  for (const [tx, tz] of TOWER_RAMPS) keep.push([tx, tz, 50])
  const S = START_SPOTS[meta.id]
  if (S) { for (const [x, z] of [...S.road, ...S.pad]) keep.push([x, z, 20]); if (S.crown) keep.push([S.crown[0], S.crown[1], S.crown[2] + S.crown[3] + 10]) }
  const kh = new Map<number, [number, number, number][]>()
  for (const kp of keep) {
    const m = Math.ceil((kp[2] + 50) / 64)
    for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const q = (Math.floor(kp[0] / 64) + i) * 8192 + Math.floor(kp[1] / 64) + j; const l = kh.get(q); if (l) l.push(kp); else kh.set(q, [kp]) }
  }
  const roll = (x: number, z: number) => {
    const wx = x + (vn2(x / 310 + 3.3, z / 310 - 1.1) - 0.5) * 120, wz = z + (vn2(x / 310 - 6.2, z / 310 + 5.4) - 0.5) * 120
    return (vn2(wx / 230 + 1.7, wz / 230 + 4.2) - 0.5) * 14 + (vn2(wx / 95 - 8.1, wz / 95 + 2.9) - 0.5) * 5.2
  }
  const weight = (x: number, z: number, slope: number) => {
    let w = 1 - sm(0.12, 0.3, slope)
    if (w <= 0) return 0
    w *= 1 - sm(half - 420, half - 180, Math.max(Math.abs(x), Math.abs(z)))
    if (w <= 0) return 0
    w *= sm(26, 78, riverAt(x, z))
    if (w <= 0) return 0
    if (techK(x, z).k > 0) w *= 1 - Math.min(1, techK(x, z).k * 3)
    for (const [kx, kz, kr] of kh.get(Math.floor(x / 64) * 8192 + Math.floor(z / 64)) ?? []) { w *= sm(kr, kr + 50, hyp(x - kx, z - kz)); if (w <= 0) return 0 }
    return w
  }
  // (each grid by its own samples; the slope read 20 m either side on the grid as it was)
  for (const [raw, g] of [[innerRaw, meta.inner], [farRaw, meta.far]] as [Uint16Array, Grid][]) {
    const n = g.n, st = g.step, kq = g.range / 65535, src = raw.slice(), o = Math.max(1, Math.round(20 / st))
    const H = (i: number, j: number) => src[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))] * kq
    const i0 = Math.max(0, Math.floor((-half - g.origin) / st)), i1 = Math.min(n - 1, Math.ceil((half - g.origin) / st))
    for (let j = i0; j <= i1; j++) {
      const z = g.origin + j * st
      for (let i = i0; i <= i1; i++) {
        const x = g.origin + i * st
        const w = weight(x, z, hyp(H(i + o, j) - H(i - o, j), H(i, j + o) - H(i, j - o)) / (2 * o * st))
        if (w <= 0.002) continue
        const q = j * n + i
        raw[q] = Math.max(0, Math.min(65535, Math.round(raw[q] + (roll(x, z) * w) / kq)))
      }
    }
  }
}
/** (the re-routed roads) the valley's tracks' raster on the box's 2 m grid — the distance to the nearest, 0 … 8 m as 0 … 255
 *  (trail.bin's own), from meta.trails.lines */
function trailRaster(meta: MapMeta): Uint8Array {
  const g = meta.inner, n = g.n, out = new Uint8Array(n * n).fill(255), R = 8
  for (const L of meta.trails.lines) for (let k = 1; k < L.length; k++) {
    const ax = L[k - 1][0], az = L[k - 1][1], dx = L[k][0] - ax, dz = L[k][1] - az, l2 = dx * dx + dz * dz || 1e-9
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - R - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, ax + dx) + R - g.origin) / g.step))
    const j0 = Math.max(0, Math.floor((Math.min(az, az + dz) - R - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, az + dz) + R - g.origin) / g.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * g.step, z = g.origin + j * g.step, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = hyp(x - ax - u * dx, z - az - u * dz)
      if (d < R) { const v = Math.round((d / R) * 255); if (v < out[j * n + i]) out[j * n + i] = v }
    }
  }
  return out
}
/** (the re-routed roads) each grid's distance (m, capped) to a set of lines, on its own samples */
function lineDist(lines: [number, number][][], g: Grid, cap: number): Float32Array {
  const n = g.n, out = new Float32Array(n * n).fill(cap), st = g.step
  for (const L of lines) for (let k = 1; k < L.length; k++) {
    const ax = L[k - 1][0], az = L[k - 1][1], dx = L[k][0] - ax, dz = L[k][1] - az, l2 = dx * dx + dz * dz || 1e-9
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - cap - g.origin) / st)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, ax + dx) + cap - g.origin) / st))
    const j0 = Math.max(0, Math.floor((Math.min(az, az + dz) - cap - g.origin) / st)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, az + dz) + cap - g.origin) / st))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * st, z = g.origin + j * st, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = hyp(x - ax - u * dx, z - az - u * dz)
      if (d < out[j * n + i]) out[j * n + i] = d
    }
  }
  return out
}
/** THE OLD ROADS' BEDS SMOOTHED AWAY (2026-12-18 — reroute.mjs moved the roads): where a road ran (meta.trailsOrig) and none
 *  runs now, its graded strip and cut banks eased into the land round it — the ground there its own blur (~14 m), full
 *  within 10 m of the old line, gone by 22; never within 26 m of a road that runs there now. Both grids. */
function eraseOldBeds(meta: MapMeta, innerRaw: Uint16Array, farRaw: Uint16Array): void {
  const old = [...meta.trailsOrig!.valley, ...meta.trailsOrig!.outland], now = [...meta.trails.lines, ...(meta.outland?.trails?.lines ?? [])]
  for (const [raw, g, r] of [[innerRaw, meta.inner, 7], [farRaw, meta.far, 2]] as [Uint16Array, Grid, number][]) {
    const n = g.n, kq = g.range / 65535, dO = lineDist(old, g, 24), dN = lineDist(now, g, 28)
    const src = new Float32Array(n * n)
    for (let q = 0; q < n * n; q++) src[q] = raw[q]
    const bl = blurRect(src, n, n, r)
    for (let q = 0; q < n * n; q++) {
      if (dO[q] >= 22 || dN[q] <= 14) continue
      const w = (1 - sm(10, 22, dO[q])) * sm(14, 26, dN[q])
      if (w > 0.002) raw[q] = Math.max(0, Math.min(65535, Math.round(raw[q] + (bl[q] - raw[q]) * w)))
    }
    void kq
  }
}
/** THE NEW ROADS GRADED (2026-12-18 — reroute.mjs): each line's profile read off the ground it now runs over, smoothed
 *  (~±12 m, twice — no grade hold); its bed set to it — full over the bed (the line's half width + 1 m), eased
 *  out over 2.5 × the change (7 m at least: banks ≤ ~22°). The bed's height every line's samples near it blended by
 *  distance (σ 4 m): where two lines share a stretch or meet, one smooth bed (the nearest one's stepped up to 2 m —
 *  trackdrive's flips). Never within 25 m of a
 *  bridge. Both grids (the box's 2 m one inside it). */
function gradeNewRoads(meta: MapMeta, innerRaw: Uint16Array, farRaw: Uint16Array): void {
  const half = -meta.inner.origin, br = meta.bridges ?? []
  const nearBridge = (x: number, z: number) => br.some((b) => { const dx = b.x1 - b.x0, dz = b.z1 - b.z0, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - b.x0) * dx + (z - b.z0) * dz) / l2)); return hyp(x - b.x0 - dx * u, z - b.z0 - dz * u) < 25 + b.w / 2 })
  const sets: [[number, number][][], number][] = [[meta.trails.lines, meta.trails.hw], [meta.outland?.trails?.lines ?? [], meta.outland?.trails?.hw ?? meta.trails.hw]]
  const gridAt = (raw: Uint16Array, g: Grid) => (x: number, z: number) => { const n = g.n, st = g.step, fx = Math.max(0, Math.min(n - 1.001, (x - g.origin) / st)), fz = Math.max(0, Math.min(n - 1.001, (z - g.origin) / st)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = j * n + i; return ((raw[a] * (1 - u) + raw[a + 1] * u) * (1 - v) + (raw[a + n] * (1 - u) + raw[a + n + 1] * u) * v) * (g.range / 65535) + g.min }
  const farAt = gridAt(farRaw, meta.far)
  for (const [raw, g, inner] of [[innerRaw, meta.inner, true], [farRaw, meta.far, false]] as [Uint16Array, Grid, boolean][]) {
    const n = g.n, st = g.step, kq = g.range / 65535, own = gridAt(raw, g)
    // (the box's grid past its edge: the far grid's — a clamped read gave a line running out of the box its edge's height,
    //  and the grade's hold ramped its profile down from it for a kilometre: a mound where it met another road)
    const hAt0 = (x: number, z: number) => { const fx = Math.max(0, Math.min(n - 1.001, (x - g.origin) / st)), fz = Math.max(0, Math.min(n - 1.001, (z - g.origin) / st)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = j * n + i; return ((raw[a] * (1 - u) + raw[a + 1] * u) * (1 - v) + (raw[a + n] * (1 - u) + raw[a + n + 1] * u) * v) * kq + g.min }
    void hAt0
    const hAt = (x: number, z: number) => (inner && (Math.abs(x) > half - 2 || Math.abs(z) > half - 2) ? farAt(x, z) : own(x, z))
    const bestD = new Float32Array(n * n).fill(1e9), sw = new Float32Array(n * n), swy = new Float32Array(n * n), reach = new Float32Array(n * n), bedW = new Float32Array(n * n)
    const S: number[] = []   // (every bed sample: x, z, y, its reach, its bed's half width)
    for (const [lines, hw0] of sets) for (const L of lines) {
      // (the line resampled every 2 m; its profile)
      const P: [number, number][] = [[L[0][0], L[0][1]]]
      for (let k = 1; k < L.length; k++) { const ax = L[k - 1][0], az = L[k - 1][1], dx = L[k][0] - ax, dz = L[k][1] - az, m = Math.max(1, Math.ceil(hyp(dx, dz) / 2)); for (let s2 = 1; s2 <= m; s2++) P.push([ax + (dx * s2) / m, az + (dz * s2) / m]) }
      if (inner && !P.some(([x, z]) => Math.abs(x) < half && Math.abs(z) < half)) continue
      const y = P.map(([x, z]) => hAt(x, z)), fixed = P.map(([x, z]) => nearBridge(x, z))
      for (let pass = 0; pass < 2; pass++) { const c = y.slice(); for (let k = 0; k < P.length; k++) { if (fixed[k]) continue; let s2 = 0, w = 0; for (let q = Math.max(0, k - 6); q <= Math.min(P.length - 1, k + 6); q++) { s2 += c[q]; w++ } y[k] = s2 / w } }
      // (no grade hold: the route's search kept the grade; a hold made two lines meeting at a point disagree by metres —
      //  trackdrive's steps at the junctions)
      // (on the far grid's 8 m the bed a node each side at least, its banks over 12 m: one node inside a 5.6 m road left
      //  the surface between it and the bank's nodes tilted — trackdrive SET=outland's flips on the hillsides)
      const hw = inner ? hw0 + 1 : Math.max(hw0 + 1, 1.1 * st)
      for (let k = 0; k < P.length; k++) if (!fixed[k]) { const d0 = Math.abs(y[k] - hAt(P[k][0], P[k][1])); S.push(P[k][0], P[k][1], y[k], hw + Math.max(inner ? 7 : 12, 2.5 * d0), hw) }
    }
    // (two passes over every sample: the nearest's height first; then the bed every sample near it blended by distance
    //  (σ 4 m) — but only those within 3 m of that height: a road on a cliff's top 5 m from one at its foot never lifted
    //  into a mound between them)
    const bestY = new Float32Array(n * n)
    for (let pass = 0; pass < 2; pass++) for (let s5 = 0; s5 < S.length; s5 += 5) {
      {
        const x = S[s5], z = S[s5 + 1], yk = S[s5 + 2], R = S[s5 + 3], hw = S[s5 + 4]
        if (inner && (Math.abs(x) > half + R || Math.abs(z) > half + R)) continue
        const i0 = Math.max(0, Math.floor((x - R - g.origin) / st)), i1 = Math.min(n - 1, Math.ceil((x + R - g.origin) / st)), j0 = Math.max(0, Math.floor((z - R - g.origin) / st)), j1 = Math.min(n - 1, Math.ceil((z + R - g.origin) / st))
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const q = j * n + i, d = hyp(g.origin + i * st - x, g.origin + j * st - z)
          if (d >= R) continue
          if (pass === 0) { if (d < bestD[q]) { bestD[q] = d; bestY[q] = yk } if (R > reach[q]) { reach[q] = R; bedW[q] = hw } }
          else if (Math.abs(yk - bestY[q]) < 3) { const wk = Math.exp(-(d * d) / 32) + 1e-6; sw[q] += wk; swy[q] += wk * yk }
        }
      }
    }
    for (let q = 0; q < n * n; q++) {
      const d = bestD[q]
      if (d >= 1e8) continue
      const R = reach[q], bed = bedW[q]
      const w = d <= bed ? 1 : 1 - sm(bed, R, d)
      if (w <= 0) continue
      const h = raw[q] * kq + g.min
      raw[q] = Math.max(0, Math.min(65535, Math.round((h + (swy[q] / sw[q] - h) * w - g.min) / kq)))
    }
  }
}
/** (the ways' lips kept off the other roads — ways.ts setLipKeep) 0 within hw + 2 m of a road's line, 1 past hw + 9 m */
function lipKeep(lines: [number, number][][], hw: number): (x: number, z: number) => number {
  const C = 24, H = new Map<number, number[]>(), key = (i: number, j: number) => i * 65536 + j
  for (const L of lines) for (let k = 1; k < L.length; k++) {
    const [ax, az] = L[k - 1], [bx, bz] = L[k], i0 = Math.floor(Math.min(ax, bx) / C), i1 = Math.floor(Math.max(ax, bx) / C), j0 = Math.floor(Math.min(az, bz) / C), j1 = Math.floor(Math.max(az, bz) / C)
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const q = key(i, j); const l = H.get(q); if (l) l.push(ax, az, bx, bz); else H.set(q, [ax, az, bx, bz]) }
  }
  return (x, z) => {
    let d = 1e9
    const ci = Math.floor(x / C), cj = Math.floor(z / C)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = H.get(key(ci + a, cj + b)); if (l) for (let k = 0; k < l.length; k += 4) { const dx = l[k + 2] - l[k], dz = l[k + 3] - l[k + 1], l2 = dx * dx + dz * dz || 1e-9, u = Math.max(0, Math.min(1, ((x - l[k]) * dx + (z - l[k + 1]) * dz) / l2)); d = Math.min(d, hyp(x - l[k] - dx * u, z - l[k + 1] - dz * u)) } }
    return sm(hw + 2, hw + 9, d)
  }
}
/**
 * THE GREY BANK's GROUND (bluff.ts — 2026-12-19, the user: "deeply embedded into the terrain so the ground smoothly wraps
 * around and flows over the top edges of the rocks … the terrain surface covering upward-facing ledges"): behind the
 * wall's faces (d > 0) the bank RAISED to 0.3 m under the front row's tops — the rocks' backs and the most of their tops
 * in it, the turf rolling up to their edges — held 7 m back, then eased into the bank as it was by 26 m; its two ends
 * tapered over 14 m; only ever raised. Toward the track (d < 0) the ground as it was: the faces stand clear of it, sunk
 * at their feet (Rocks). The place's MASK: the grass gold (dry) and no painted rock, from the track to 30 m up the bank.
 * The box's 2 m grid.
 */
function bluffGround(meta: MapMeta, innerRaw: Uint16Array, innerH: Float32Array, mask: Uint8Array): void {
  const g = meta.inner, n = g.n, k = 65535 / g.range
  const hAt = (x: number, z: number) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x - g.origin) / g.step)), fz = Math.min(n - 1.001, Math.max(0, (z - g.origin) / g.step)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = j * n + i
    return (innerH[a] * (1 - u) + innerH[a + 1] * u) * (1 - v) + (innerH[a + n] * (1 - u) + innerH[a + n + 1] * u) * v
  }
  const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  const [x0, z0, x1, z1] = bluffBox(48)
  const i0 = Math.max(0, Math.floor((x0 - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((x1 - g.origin) / g.step))
  const j0 = Math.max(0, Math.floor((z0 - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((z1 - g.origin) / g.step))
  const W = i1 - i0 + 1, Hn = j1 - j0 + 1
  const rocks = bluffRocks(), front = rocks.filter((r) => r.row === 0), back = rocks.filter((r) => r.row === 1)
  // THE GROUND AS IN THE REVIEW (bank2.py ground_h): the FRONT ROW's turf, node by node, from the block standing at that s
  // (its middle the nearest, for its length) — never its neighbours', whose turf would bury its face
  const foot = new Map<BluffRock, number>()
  for (const r of front) foot.set(r, bluffFoot(r, hAt))
  const fs = new Float32Array(W * Hn), fd = new Float32Array(W * Hn), g1 = new Float32Array(W * Hn)
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const c = (j - j0) * W + (i - i0), f = bluffFrame(g.origin + i * g.step, g.origin + j * g.step), h0 = innerH[j * n + i]
    fs[c] = f.s; fd[c] = f.d; g1[c] = h0
    let own: BluffRock | null = null, best = Infinity
    for (const r of front) { const q = Math.abs(f.s - r.s) / (r.l * 0.5); if (Math.abs(f.s - r.s) <= r.l * 0.5 + 0.8 && q < best) { best = q; own = r } }
    if (own) g1[c] = Math.max(h0, bluffTurf(own, foot.get(own)!, f.d))
  }
  // THE ROW BEHIND stands on that turf (its foot read from it — Rocks reads the same ground), its own turf eased down
  // past its ends (a turf slope, never a wall of ground)
  const gAt = (x: number, z: number) => {
    const fx = Math.min(W - 1.001, Math.max(0, (x - g.origin) / g.step - i0)), fz = Math.min(Hn - 1.001, Math.max(0, (z - g.origin) / g.step - j0)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = j * W + i
    return (g1[a] * (1 - u) + g1[a + 1] * u) * (1 - v) + (g1[a + W] * (1 - u) + g1[a + W + 1] * u) * v
  }
  for (const r of back) foot.set(r, bluffFoot(r, gAt))
  let raised = 0
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const c = (j - j0) * W + (i - i0), q = j * n + i, h0 = innerH[q], d = fd[c], s = fs[c]
    let y = g1[c]
    for (const r of back) y = Math.max(y, bluffTurf(r, foot.get(r)!, d) - 0.55 * Math.max(0, Math.abs(s - r.s) - r.l * 0.5 + 0.4))
    // (then back to the bank as it was, far behind and past the ends)
    y = h0 + Math.max(0, y - h0) * (1 - ss(22, 38, d)) * ss(-12, -2, s) * (1 - ss(BLUFF_LEN + 2, BLUFF_LEN + 12, s))
    if (y <= h0 + 0.005) continue
    innerRaw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k)))
    innerH[q] = innerRaw[q] / k + g.min
    raised++
  }
  // THE MASK: gold, no painted rock — from the track's far side to 30 m up the bank, eased out over 10 m more
  const M = meta.mask
  const a0 = Math.max(0, Math.floor((x0 - M.origin) / M.step)), a1 = Math.min(M.n - 1, Math.ceil((x1 - M.origin) / M.step))
  const b0 = Math.max(0, Math.floor((z0 - M.origin) / M.step)), b1 = Math.min(M.n - 1, Math.ceil((z1 - M.origin) / M.step))
  for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
    const f = bluffFrame(M.origin + i * M.step, M.origin + j * M.step)
    const w = ss(-16, -9, f.d) * (1 - ss(30, 40, f.d)) * ss(-24, -10, f.s) * (1 - ss(BLUFF_LEN + 10, BLUFF_LEN + 24, f.s))
    if (w <= 0) continue
    const o = (j * M.n + i) * 4
    mask[o] = Math.round(mask[o] * (1 - w))
    mask[o + 1] = Math.max(mask[o + 1], Math.round(250 * w))
  }
  void raised
}

function knollPad(meta: MapMeta, [cx, cz, r, edge]: [number, number, number, number], innerRaw: Uint16Array, innerH: Float32Array): void {
  const g = meta.inner, n = g.n, k = 65535 / g.range, R = r + edge
  const i0 = Math.max(0, Math.floor((cx - R - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((cx + R - g.origin) / g.step))
  const j0 = Math.max(0, Math.floor((cz - R - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((cz + R - g.origin) / g.step))
  let s = 0, c = 0
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(g.origin + i * g.step - cx, g.origin + j * g.step - cz) <= 5) { s += innerH[j * n + i]; c++ }
  if (!c) return
  const T = s / c
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = Math.hypot(g.origin + i * g.step - cx, g.origin + j * g.step - cz)
    if (d >= R) continue
    const t = Math.max(0, Math.min(1, (d - r) / edge)), w = 1 - t * t * (3 - 2 * t), q = j * n + i, h0 = innerH[q]
    const y = h0 + (T - (T - h0) * 0.45 - h0) * w
    innerRaw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k)))
    innerH[q] = innerRaw[q] / k + g.min
  }
}

/**
 * THE LAKE COUNTRY'S LOWLAND (2026-12-17 — docs/PLAN_lakeland.md, lakeland.ts): its districts were hills — a lake lies
 * only on gentle ground. Inside each, the ground eased toward its broad shape (σ ≈ 300 m) keeping a fifth of its relief
 * (its knolls), and pulled under a ceiling rising 1.5 % inland from the big water, so the lakes by it lie at its
 * level. The valley's small ponds inside a district give way to the lake country (dropped from the meta); the outland's
 * named lakes keep their ground (none flattened within their reach + 120 m). Both grids, the first shaping of the load.
 */
/** GREYWATER MARSH's FLOOR (2026-12-17 — the user: "why is the terrain so raised there, i said 0.3 m raised from water or
 *  max 0.5"): the ground inside its outline set to one LEVEL floor, MARSH_FLOOR, ±15 cm of slow noise — after the
 *  lowlands' sculpt, the knolls, the outland's roughening and the banks (each put back metres of relief); blended out by
 *  the outline's ~210 m edge (lakeland marshK) into the land round it. The pools are dug in it after (carveWetlands): its
 *  land 0.3–0.5 m over their water. */
const MARSH_FLOOR = 103.5
function marshFloor(raw: Uint16Array, g: Grid): void {
  const n = g.n, k16 = 65535 / g.range
  for (let j = 0; j < n; j++) {
    const z = g.origin + j * g.step
    if (z < 1200 || z > 4400) continue
    for (let i = 0; i < n; i++) {
      const x = g.origin + i * g.step, mk = marshK(x, z)
      if (mk <= 0) continue
      const q = j * n + i, h = raw[q] / k16 + g.min
      // (UNEVEN — the user: "rise 0.3 to 0.7, don't be the same value": 0 … ~0.42 m over its lowest, two noises; a pool's water
      //  0.3 m under its lowest bank — carveWetlands — its land 0.3–0.7 m over it)
      const f = MARSH_FLOOR + valueNoise(x / 53, z / 53, 231) * 0.3 + valueNoise(x / 17, z / 17, 232) * 0.12
      raw[q] = Math.max(0, Math.min(65535, Math.round((h + (f - h) * mk - g.min) * k16)))
    }
  }
}
function lakeLowland(meta: MapMeta, innerRaw: Uint16Array, farRaw: Uint16Array): void {
  const W = meta.water
  if (W?.ponds) W.ponds = W.ponds.filter((p) => lakeBasin(p.cx, p.cz, 0).k < 0.3)
  const keep = (meta.outland?.lakes ?? []).map((l) => [l.x, l.z, l.r + 40] as [number, number, number])
  const one = (raw: Uint16Array, g: Grid, f: number, r: number) => {
    const n = g.n, k16 = 65535 / g.range, H = new Float32Array(n * n)
    for (let q = 0; q < n * n; q++) H[q] = raw[q] / k16 + g.min
    // (only where a district reaches: the blur needs its whole grid, but the rest is left alone)
    let any = false
    for (let j = 0; j < n && !any; j += 8) for (let i = 0; i < n; i += 8) if (lakeBasin(g.origin + i * g.step, g.origin + j * g.step, 0).k > 0) { any = true; break }
    if (!any) return
    const B = blurCoarse(H, n, f, r)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = g.origin + i * g.step, z = g.origin + j * g.step
      const wander = (valueNoise(x / 420, z / 420, 211) - 0.5) * 2 + (valueNoise(x / 140, z / 140, 212) - 0.5)
      const L = lakeBasin(x, z, wander)
      if (L.k <= 0) continue
      let k = L.k
      for (const [kx, kz, kr] of keep) { const d = Math.hypot(x - kx, z - kz); if (d < kr + 120) k *= smooth(kr, kr + 120, d) }
      if (k <= 0) continue
      const q = j * n + i, h = H[q], b = B[q]
      // (the marsh pressed near FLAT — its own floor only centimetres over or under the ceiling: its land 0.3–0.5 m
      //  over its pools, mapPrep carveWetlands; elsewhere the lowland as before)
      const mk = marshK(x, z), bb = b > L.ceil ? b - (b - L.ceil) * 0.9 * mk : b
      let t = bb + (h - bb) * (0.2 - 0.17 * mk)
      if (t > L.ceil) t -= (t - L.ceil) * (0.85 + 0.13 * mk)
      const y = h + (t - h) * k
      raw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k16)))
    }
  }
  one(farRaw, meta.far, 4, 38)
  const before = innerRaw.slice()
  one(innerRaw, meta.inner, 16, 150)
  // THE STREAMS AND FALLS MOVED WITH THEIR GROUND (2026-12-17 — the user's picture: a fall and its stream standing as
  // flat blue shelves over a slope, up to 8 m over the ground — the lowland had let it down under them, their levels the
  // meta's): each point's level moved by the ground's change under it, then never over its upstream neighbour's
  const G = meta.inner, k16 = 65535 / G.range
  const dAt = (x: number, z: number) => {
    const fx = (x - G.origin) / G.step, fz = (z - G.origin) / G.step, i = Math.max(0, Math.min(G.n - 2, Math.floor(fx))), j = Math.max(0, Math.min(G.n - 2, Math.floor(fz)))
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j)), n = G.n
    const d = (q: number) => (innerRaw[q] - before[q]) / k16
    const q = j * n + i
    return (d(q) * (1 - u) + d(q + 1) * u) * (1 - v) + (d(q + n) * (1 - u) + d(q + n + 1) * u) * v
  }
  // (a stream or fall whose ground moved more than a metre GIVES WAY to the lake country, as its ponds do — the cliff a fall
  //  dropped over smoothed away, the land round its channel let down: moved with it, the sheets still stood over the slope
  //  — 2026-12-17, the user: "water still same"; the rest, moved by their ground's change)
  const lift = (S: { x: number[]; z: number[] }) => { let m = 0; for (let i = 0; i < S.x.length; i++) m = Math.max(m, Math.abs(dAt(S.x[i], S.z[i]))); return m }
  if (W?.streams) W.streams = W.streams.filter((S) => lift(S) <= 1)
  if (W?.falls) W.falls = W.falls.filter((F) => Math.abs(dAt(F.x, F.z)) <= 1 && Math.abs(dAt(F.bx, F.bz)) <= 1)
  for (const S of W?.streams ?? []) {
    const n = S.y.length
    let moved = false
    for (let i = 0; i < n; i++) { const d = dAt(S.x[i], S.z[i]); if (Math.abs(d) > 0.01) { S.y[i] += d; moved = true } }
    if (!moved) continue
    // (downhill to its mouth: the higher end its source)
    if (S.y[0] >= S.y[n - 1]) for (let i = 1; i < n; i++) S.y[i] = Math.min(S.y[i], S.y[i - 1])
    else for (let i = n - 2; i >= 0; i--) S.y[i] = Math.min(S.y[i], S.y[i + 1])
  }
  for (const F of W?.falls ?? []) { F.y += dAt(F.x, F.z); F.by = Math.min(F.y - 0.5, F.by + dAt(F.bx, F.bz)) }
}
/**
 * THE SEA CUT (2026-12-17 — lakeland.ts seaDist / seaGround; docs/PLAN_lakeland.md §2): the outland's grid lowered to a
 * seabed under SEA_LEVEL and the land behind eased to a shore; the roads' points in the sea or on its beach dropped
 * (a road split there, its pieces of one point gone); meta.sea set (MapData.seaLevel, Water's sheet). Its outland
 * lakes in the sea dropped. The first shaping of the load: everything after reads the coast.
 */
function seaCut(meta: MapMeta, farRaw: Uint16Array): void {
  seaGroundAgain(meta, farRaw)
  const O = meta.outland
  if (O?.trails) {
    const lines: [number, number][][] = []
    for (const L of O.trails.lines) {
      let cur: [number, number][] = []
      for (const p of L) {
        if (seaDist(p[0], p[1]) > -14) { if (cur.length > 1) lines.push(cur); cur = []; continue }
        cur.push(p)
      }
      if (cur.length > 1) lines.push(cur)
    }
    O.trails.lines = lines
  }
  if (O?.lakes) O.lakes = O.lakes.filter((L) => seaDist(L.x, L.z) < -L.r)
  meta.sea = { level: SEA_LEVEL }
}
/** (seaCut's, and again after the knolls) the outland's grid to the sea's shape: lakeland.ts seaGround */
function seaGroundAgain(meta: MapMeta, farRaw: Uint16Array): void {
  const g = meta.far, n = g.n, k16 = 65535 / g.range
  const i0 = Math.max(0, Math.floor((SEA_BOX[0] - 450 - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((SEA_BOX[2] + 450 - g.origin) / g.step))
  const j0 = Math.max(0, Math.floor((SEA_BOX[1] - 450 - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((SEA_BOX[3] + 450 - g.origin) / g.step))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const q = j * n + i, h = farRaw[q] / k16 + g.min, y = seaGround(g.origin + i * g.step, g.origin + j * g.step, h)
    if (y !== h) farRaw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k16)))
  }
}
/**
 * THE TERRACES (2026-12-17 — lakeland.ts TERRACES; docs/PLAN_lakeland.md §4): at each site, on this grid, the ground's
 * broad height (a local blur, σ ≈ 16 m) stepped every S m — a level TREAD, then a RISER over the step's top 25 % (on a
 * 25 % slope: a tread ~20 m deep, a riser ~8 m across; the 8 m grid's cell takes it at ~40°, the 2 m grid as it is) —
 * the ground's own small relief kept at a quarter on it. Only between the site's top (its height + 12 m) and its foot
 * (− the drop − 8): the summit and the low ground as they were. Kept off the roads (14 … 40 m), and a RAMP down its fall
 * line left unstepped (12 … 26 m off it): the way down. Eased out over the site's last TERRACE_EASE m.
 */
function terraces(raw: Uint16Array, g: Grid, S: number, roads: [number, number][][]): void {
  const n = g.n, st = g.step, k16 = 65535 / g.range, R = TERRACE_R + 40
  for (const [cx, cz, top, drop, dx, dz] of TERRACES) {
    const i0 = Math.max(1, Math.floor((cx - R - g.origin) / st)), i1 = Math.min(n - 2, Math.ceil((cx + R - g.origin) / st))
    const j0 = Math.max(1, Math.floor((cz - R - g.origin) / st)), j1 = Math.min(n - 2, Math.ceil((cz + R - g.origin) / st))
    if (i0 >= i1 || j0 >= j1) continue
    const w = i1 - i0 + 1, hgt = j1 - j0 + 1, H = new Float32Array(w * hgt)
    for (let j = 0; j < hgt; j++) for (let i = 0; i < w; i++) H[j * w + i] = raw[(j0 + j) * n + i0 + i] / k16 + g.min
    // (the broad height: a box blur of ~16 m, three passes, inside the window)
    const B = blurRect(H, w, hgt, Math.max(1, Math.round(16 / st)))
    const segs = roads.flatMap((L) => { const out: number[][] = []; for (let k = 0; k + 1 < L.length; k++) { const [ax, az] = L[k], [bx, bz] = L[k + 1]; if (Math.min(ax, bx) > cx + R + 40 || Math.max(ax, bx) < cx - R - 40 || Math.min(az, bz) > cz + R + 40 || Math.max(az, bz) < cz - R - 40) continue; out.push([ax, az, bx, bz]) } return out })
    const ul = Math.hypot(dx, dz) || 1, ux = dx / ul, uz = dz / ul
    for (let j = 0; j < hgt; j++) for (let i = 0; i < w; i++) {
      const x = g.origin + (i0 + i) * st, z = g.origin + (j0 + j) * st, d = Math.hypot(x - cx, z - cz)
      let k = 1 - sstep(TERRACE_R - TERRACE_EASE, TERRACE_R, d)
      if (k <= 0) continue
      const b = B[j * w + i], h = H[j * w + i]
      k *= sstep(top - drop - 8, top - drop + 6, b) * (1 - sstep(top + 4, top + 16, b))
      if (k <= 0) continue
      // (the ramp: the fall line from the site's top, both ways past it)
      const along = (x - cx) * ux + (z - cz) * uz, off = Math.abs(-(x - cx) * uz + (z - cz) * ux)
      if (along > -120) k *= sstep(12, 26, off)
      if (k <= 0) continue
      let rd = 1e9
      for (const [ax, az, bx, bz] of segs) { const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)); rd = Math.min(rd, Math.hypot(x - ax - ex * t, z - az - ez * t)) }
      k *= sstep(14, 40, rd)
      if (k <= 0) continue
      const q = (b - (top - drop)) / S, nq = Math.floor(q), f = q - nq
      const stepped = top - drop + (nq + sstep(S > 10 ? 0.62 : 0.75, 1, f)) * S + (h - b) * 0.25
      const y = h + (stepped - h) * k
      raw[(j0 + j) * n + i0 + i] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k16)))
    }
  }
}
/** (the valley's terraces, 2026-12-17) the box's painted rock (the mask's R) in a terrace site by the ground's slope:
 *  a tread grass (the hill's old grey off it), a riser rock — the outland paints its rock by the slope already. */
function terraceRock(meta: MapMeta, mask: Uint8Array, innerRaw: Uint16Array): void {
  const G = meta.mask, n = G.n, I = meta.inner, In = I.n, kq = I.range / 65535
  if (mask.length < n * n * 4) return
  const hAt = (x: number, z: number) => { const i = Math.max(0, Math.min(In - 1, Math.round((x - I.origin) / I.step))), j = Math.max(0, Math.min(In - 1, Math.round((z - I.origin) / I.step))); return innerRaw[j * In + i] * kq }
  for (const [cx, cz, top, drop] of TERRACES) {
    if (Math.abs(cx) > -I.origin || Math.abs(cz) > -I.origin) continue
    const R = TERRACE_R, i0 = Math.max(0, Math.floor((cx - R - G.origin) / G.step)), i1 = Math.min(n - 1, Math.ceil((cx + R - G.origin) / G.step))
    const j0 = Math.max(0, Math.floor((cz - R - G.origin) / G.step)), j1 = Math.min(n - 1, Math.ceil((cz + R - G.origin) / G.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = G.origin + i * G.step, z = G.origin + j * G.step
      let k = 1 - sstep(R - TERRACE_EASE, R, Math.hypot(x - cx, z - cz))
      if (k <= 0) continue
      const h = hAt(x, z) + I.min
      k *= sstep(top - drop - 10, top - drop + 4, h) * (1 - sstep(top + 6, top + 18, h))
      if (k <= 0) continue
      const sl = Math.hypot(hAt(x + 3, z) - hAt(x - 3, z), hAt(x, z + 3) - hAt(x, z - 3)) / 6
      const q = (j * n + i) * 4, want = 255 * sstep(0.55, 0.95, sl)
      mask[q] = Math.round(mask[q] + (want - mask[q]) * k)
    }
  }
}
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** (terraces') a w × h grid box-blurred r cells either side, three passes (≈ a gaussian, σ ≈ r) */
function blurRect(src: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = src.slice(), b = new Float32Array(w * h)
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < h; j++) { let s2 = 0, c = 0; const o = j * w; for (let i = -r; i <= r; i++) { const ii = Math.min(w - 1, Math.max(0, i)); s2 += a[o + ii]; c++ } for (let i = 0; i < w; i++) { b[o + i] = s2 / c; s2 += a[o + Math.min(w - 1, i + r + 1)] - a[o + Math.max(0, i - r)] } }
    for (let i = 0; i < w; i++) { let s2 = 0, c = 0; for (let j = -r; j <= r; j++) { const jj = Math.min(h - 1, Math.max(0, j)); s2 += b[jj * w + i]; c++ } for (let j = 0; j < h; j++) { a[j * w + i] = s2 / c; s2 += b[Math.min(h - 1, j + r + 1) * w + i] - b[Math.max(0, j - r) * w + i] } }
  }
  return a
}
/** A technical district's sculpt as baked by Blender (scripts/oth/techsculpt.py): its lift over the ground (cm) on a
 *  grid from (x0, z0), n × n, step m. */
interface TechBake { i: number; x0: number; z0: number; step: number; n: number; lift: Int16Array; ponds?: [number, number, number][] }
/** (the load's) the districts' bakes — tech.json and its files; none if absent */
async function techBakes(base: string): Promise<TechBake[]> {
  try {
    const r = await fetch(`${base}/tech.json`)
    if (!r.ok) return []
    const J = (await r.json()) as { districts: Omit<TechBake, 'lift'>[] & { file: string }[] }
    return await Promise.all(J.districts.map(async (d) => ({ ...d, lift: new Int16Array(await (await fetch(`${base}/${(d as unknown as { file: string }).file}`)).arrayBuffer()) })))
  } catch { return [] }
}
/**
 * THE TECHNICAL DISTRICTS' LAND (2026-12-17 — technical.ts; SCULPTED IN BLENDER: scripts/oth/techsculpt.py — the masses
 * one by one, kept off the roads, the places, the water and the high ground there, a sculptor's hand after it): each
 * district's baked lift added to this grid, read bilinear. Raised, and dug a little (a hollow's floor, a plain eased flat).
 */
function techLand(raw: Uint16Array, g: Grid, bakes: TechBake[]): void {
  const n = g.n, st = g.step, k16 = 65535 / g.range
  for (const B of bakes) {
    const x1 = B.x0 + (B.n - 1) * B.step, z1 = B.z0 + (B.n - 1) * B.step
    const i0 = Math.max(0, Math.ceil((B.x0 - g.origin) / st)), i1 = Math.min(n - 1, Math.floor((x1 - g.origin) / st))
    const j0 = Math.max(0, Math.ceil((B.z0 - g.origin) / st)), j1 = Math.min(n - 1, Math.floor((z1 - g.origin) / st))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const fx = Math.min(B.n - 1.001, (g.origin + i * st - B.x0) / B.step), fz = Math.min(B.n - 1.001, (g.origin + j * st - B.z0) / B.step)
      const a = Math.floor(fx), c = Math.floor(fz), u = fx - a, v = fz - c, q = c * B.n + a, L = B.lift
      const lift = ((L[q] * (1 - u) + L[q + 1] * u) * (1 - v) + (L[q + B.n] * (1 - u) + L[q + B.n + 1] * u) * v) / 100
      if (Math.abs(lift) < 0.02) continue   // (a hollow's floor and a plain's high side dug: the lift below 0 there)
      const p = j * n + i
      raw[p] = Math.max(0, Math.min(65535, Math.round(raw[p] + lift * k16)))
    }
  }
}
/** (the valley's district) the box's painted rock by the slope: rock on the steep breaks only, the rolling flanks grass. */
function techRock(meta: MapMeta, mask: Uint8Array, innerRaw: Uint16Array): void {
  const G = meta.mask, n = G.n, I = meta.inner, In = I.n, kq = I.range / 65535
  if (mask.length < n * n * 4) return
  const hAt = (x: number, z: number) => { const i = Math.max(0, Math.min(In - 1, Math.round((x - I.origin) / I.step))), j = Math.max(0, Math.min(In - 1, Math.round((z - I.origin) / I.step))); return innerRaw[j * In + i] * kq }
  for (const [cx, cz, R] of TECH) {
    if (Math.abs(cx) - R > -I.origin || Math.abs(cz) - R > -I.origin) continue
    const i0 = Math.max(0, Math.floor((cx - R - G.origin) / G.step)), i1 = Math.min(n - 1, Math.ceil((cx + R - G.origin) / G.step))
    const j0 = Math.max(0, Math.floor((cz - R - G.origin) / G.step)), j1 = Math.min(n - 1, Math.ceil((cz + R - G.origin) / G.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = G.origin + i * G.step, z = G.origin + j * G.step, k = techK(x, z).k
      if (k <= 0) continue
      const sl = Math.hypot(hAt(x + 3, z) - hAt(x - 3, z), hAt(x, z + 3) - hAt(x, z - 3)) / 6
      const q = (j * n + i) * 4, want = 255 * sstep(0.9, 1.25, sl)
      mask[q] = Math.round(mask[q] + (want - mask[q]) * k)
    }
  }
}
/** (the lake country, 2026-12-17) the box's painted rock (the mask's R) thinned in its district: the lowland's knolls kept
 *  a little of it, not the grey sheets of the hills they were. */
function lakeRockless(meta: MapMeta, mask: Uint8Array): void {
  const G = meta.mask, n = G.n
  if (mask.length < n * n * 4) return
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = lakeBasin(G.origin + i * G.step, G.origin + j * G.step, 0).k
    if (k > 0) { const q = (j * n + i) * 4; mask[q] = Math.round(mask[q] * (1 - 0.85 * k)) }
  }
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** (landDryness's, outlandDryness's) an n × n grid blurred: three box passes of r cells either side (≈ a gaussian, σ ≈ r) */
function blurGrid(src: Float32Array, n: number, r: number): Float32Array {
  const N = n * n, a = src.slice(), b = new Float32Array(N), w = 2 * r + 1, iw = 1 / w, L = new Float32Array(n + w)
  // (a line at a time into L, its ends held out r cells each side: the running sum with no clamp in its loop)
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < n; j++) {   // rows: a → b
      const o = j * n
      for (let k = 0; k < n; k++) L[k + r] = a[o + k]
      for (let k = 0; k < r; k++) L[k] = a[o]
      for (let k = r + n; k < n + w; k++) L[k] = a[o + n - 1]
      let s = 0
      for (let k = 0; k < w; k++) s += L[k]
      for (let k = 0; k < n; k++) { b[o + k] = s * iw; s += L[k + w] - L[k] }
    }
    for (let i = 0; i < n; i++) {   // columns: b → a
      for (let k = 0; k < n; k++) L[k + r] = b[k * n + i]
      for (let k = 0; k < r; k++) L[k] = b[i]
      for (let k = r + n; k < n + w; k++) L[k] = b[(n - 1) * n + i]
      let s = 0
      for (let k = 0; k < w; k++) s += L[k]
      for (let k = 0; k < n; k++) { a[k * n + i] = s * iw; s += L[k + w] - L[k] }
    }
  }
  return a
}
/** (wetlands') blurGrid on a grid f times coarser — each f × f block averaged, blurred r / f, read back bilinear. */
function blurCoarse(src: Float32Array, n: number, f: number, r: number): Float32Array {
  const c = Math.ceil(n / f), a = new Float32Array(c * c), w = new Float32Array(c * c)
  const ci = new Int32Array(n)
  for (let i = 0; i < n; i++) ci[i] = (i / f) | 0
  for (let j = 0; j < n; j++) { const row = ci[j] * c, o = j * n; for (let i = 0; i < n; i++) { const q = row + ci[i]; a[q] += src[o + i]; w[q]++ } }
  for (let q = 0; q < a.length; q++) a[q] /= w[q] || 1
  const b = blurGrid(a, c, Math.max(1, Math.round(r / f))), out = new Float32Array(n * n)
  const I0 = new Int32Array(n), U = new Float32Array(n)
  for (let i = 0; i < n; i++) { const fx = Math.min(c - 1.001, Math.max(0, (i + 0.5) / f - 0.5)); I0[i] = Math.floor(fx); U[i] = fx - I0[i] }
  for (let j = 0; j < n; j++) {
    const j0 = I0[j], v = U[j], o = j * n, r0 = j0 * c
    for (let i = 0; i < n; i++) {
      const u = U[i], k = r0 + I0[i]
      out[o + i] = (b[k] * (1 - u) + b[k + 1] * u) * (1 - v) + (b[k + c] * (1 - u) + b[k + c + 1] * u) * v
    }
  }
  return out
}
/** (the same) a smooth value noise, 0 … 1, a lattice cell a unit */
function valueNoise(x: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
  const h00 = latticeHash(i, j, s), h01 = latticeHash(i, j + 1, s)
  const a = h00 + (latticeHash(i + 1, j, s) - h00) * u, b = h01 + (latticeHash(i + 1, j + 1, s) - h01) * u
  return a + (b - a) * v
}
function latticeHash(a: number, b: number, s: number): number {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** (the same) the value under which a share q of vals lies — a 4096-bin histogram, not a sort (a million values) */
function quantileOf(vals: Float32Array, len: number, q: number): number {
  if (!len) return 0
  let lo = Infinity, hi = -Infinity
  for (let k = 0; k < len; k++) { const v = vals[k]; if (v < lo) lo = v; if (v > hi) hi = v }
  if (!(hi > lo)) return lo
  const B = 4096, hist = new Uint32Array(B), sc = (B - 1) / (hi - lo)
  for (let k = 0; k < len; k++) hist[((vals[k] - lo) * sc) | 0]++
  const want = q * len
  let acc = 0
  for (let b = 0; b < B; b++) { acc += hist[b]; if (acc >= want) return lo + (b + 0.5) / sc }
  return hi
}

/**
 * THE OUTLAND'S GOLD AND GREEN BY THE LAND (2026-12-07, with landDryness): out past the box the dryness was the paint's
 * 389 m noise cut at its top 30 % (Terrain.ts outlandMask) — from the plane, camouflage over the hills. Made here from the
 * land as the box's: the sunny faces, the rises (60 m and 200 m round), the steeper slopes gold, the hollows green, a
 * 650 / 180 / 60 m wander; cut at 30 % gold over the open ground (not steep, not bare rock, outside the box). Kept SOFT
 * in the world grid's normals' A (its spare channel — the terrain's materials have no texture slot left): 0.5 the cut,
 * ±0.03 of the score the texel's 0.44 … 0.56, so its edge is smooth read bilinear on the 8 m grid — Terrain.ts
 * outlandMask (OTH_LANDDRY) reads it from the fetch the bare patches already make; MapData.outlandMaskAt the same.
 * Nothing a frame.
 */
export function outlandDryness(meta: MapMeta, farH: Float32Array, orock: Uint8Array): Uint8Array {
  // (worked on every other cell — a 16 m grid: the fields are tens of metres; the 8 m texels filled between)
  const g = meta.far, n = g.n, m = (n + 1) >> 1, M = m * m, st = 2 * g.step, half = meta.inner.origin + (meta.inner.n - 1) * meta.inner.step
  const cl = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x)
  const H = new Float32Array(M)
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) H[j * m + i] = farH[Math.min(n - 1, 2 * j) * n + Math.min(n - 1, 2 * i)]
  const Hb = blurGrid(H, m, 4), Hc = blurGrid(H, m, 12)   // (σ ≈ 64 m, 200 m)
  const S = new Float32Array(M), field = new Float32Array(M), d = 2 * st
  let len = 0
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const q = j * m + i
    const gx = (H[j * m + Math.min(m - 1, i + 1)] - H[j * m + Math.max(0, i - 1)]) / d
    const gz = (H[Math.min(m - 1, j + 1) * m + i] - H[Math.max(0, j - 1) * m + i]) / d
    const sl = Math.hypot(gx, gz)
    const south = cl(-gz / Math.max(sl, 1e-3), -1, 1) * cl((sl - 0.03) / 0.15, 0, 1)
    const rise = cl((H[q] - Hb[q]) / 8, -1, 1), rise2 = cl((H[q] - Hc[q]) / 25, -1, 1)
    const x = g.origin + i * st, z = g.origin + j * st
    const wander = 0.9 * (valueNoise(x / 650, z / 650, 41) - 0.5) + 0.5 * ((valueNoise(x / 180, z / 180, 7) + 0.5 * valueNoise(x / 60, z / 60, 8)) / 1.5 - 0.5)
    S[q] = 0.45 * south + 0.3 * rise + 0.2 * rise2 + 0.15 * (cl((sl - 0.06) / 0.25, 0, 1) - 0.3) + wander
    // (the share counted over the open ground outside the box: not steep, not bare rock)
    if ((Math.abs(x) >= half || Math.abs(z) >= half) && 1 - 1 / Math.sqrt(1 + sl * sl) <= 0.1 && orock[Math.min(n - 1, 2 * j) * n + Math.min(n - 1, 2 * i)] <= 100) field[len++] = S[q]
  }
  const T = quantileOf(field, len, 0.7)
  const out = new Uint8Array(n * n)
  for (let j = 0; j < n; j++) {
    const j0 = j >> 1, j1 = Math.min(m - 1, j0 + 1), v = (j & 1) * 0.5
    for (let i = 0; i < n; i++) {
      const i0 = i >> 1, i1 = Math.min(m - 1, i0 + 1), u = (i & 1) * 0.5
      const a = S[j0 * m + i0] + (S[j0 * m + i1] - S[j0 * m + i0]) * u, b = S[j1 * m + i0] + (S[j1 * m + i1] - S[j1 * m + i0]) * u
      out[j * n + i] = Math.round(cl(0.5 + (a + (b - a) * v - T) * 2, 0, 1) * 255)
    }
  }
  return out
}

/**
 * THE GOLD AND THE GREEN BY THE LAND (2026-12-07 — the user, after the far field: "now fix the paint's big pattern from
 * the air"): terrain.py's dryness is a 650 m noise with the land's say small (south faces ±0.15) and a soft edge — from
 * the plane its gold read as camouflage blobs laid over the hills, not as the hills. Here, once at load, it is made
 * again from the land — the SUNNY faces (south: +z), the RISES (over the ground 60 m round) and the steeper slopes go
 * gold; the hollows and the wet ground stay green; the old field a vote (a 24 m blur of it: the valley floor, the lush
 * basins keep their lean) and a 180 m / 60 m wander so it never reads ruled — cut at the old field's own share
 * (DRY_GOLD's 70 % green / 30 % gold over the open ground), its edge ~10 m. Nothing a frame: the mask's G as before.
 * THE PLACERS READ THE OLD ONE (meta.placeDry → MapData.placeMask): a branch on dryness before a draw would move every
 * tree and bush after it. Before the start's and the island's grounds (they paint their own). ?landdry=0 the A/B.
 */
export function landDryness(meta: MapMeta, innerH: Float32Array, mask: Uint8Array): void {
  const M = meta.mask, n = M.n, N = n * n, blur = (src: Float32Array, r: number) => blurGrid(src, n, r)
  const old = new Uint8Array(N)
  for (let q = 0; q < N; q++) old[q] = mask[q * 4 + 1]
  meta.placeDry = old
  // the heights on the mask's cells
  const H = new Float32Array(N)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = sampleGrid(innerH, meta.inner, M.origin + i * M.step, M.origin + j * M.step)
  const G = new Float32Array(N)
  for (let q = 0; q < N; q++) G[q] = old[q] / 255
  const Gb = blur(G, 6), Hb = blur(H, 15)   // (σ ≈ 24 m, ≈ 60 m)
  const cl = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x)
  const S = new Float32Array(N), d = 2 * M.step
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i
    const gx = (H[j * n + Math.min(n - 1, i + 1)] - H[j * n + Math.max(0, i - 1)]) / d
    const gz = (H[Math.min(n - 1, j + 1) * n + i] - H[Math.max(0, j - 1) * n + i]) / d
    const sl = Math.hypot(gx, gz)
    const south = cl(-gz / Math.max(sl, 1e-3), -1, 1) * cl((sl - 0.03) / 0.15, 0, 1)
    const rise = cl((H[q] - Hb[q]) / 8, -1, 1)
    const wet = cl((mask[q * 4 + 2] / 255 - 0.1) / 0.6, 0, 1)
    const x = M.origin + i * M.step, z = M.origin + j * M.step
    const wander = (valueNoise(x / 180, z / 180, 7) + 0.5 * valueNoise(x / 60, z / 60, 8)) / 1.5 - 0.5
    S[q] = 0.5 * (Gb[q] - 0.5) + 0.45 * south + 0.35 * rise + 0.15 * (cl((sl - 0.06) / 0.25, 0, 1) - 0.3) - 0.6 * wet + 0.42 * wander
  }
  const Sb = blur(S, 3)   // (σ ≈ 12 m: no specks)
  // cut at the old field's share of gold over the open ground (no water, no rock)
  const field = new Float32Array(Math.ceil(N / 3))
  let len = 0, gold = 0
  for (let q = 0; q < N; q += 3) {
    if (mask[q * 4 + 2] >= 243 || mask[q * 4] >= 128) continue
    field[len++] = Sb[q]
    if (old[q] >= 128) gold++
  }
  if (!len) return
  const T = quantileOf(field, len, 1 - gold / len)
  for (let q = 0; q < N; q++) {
    const t = cl((Sb[q] - T) / 0.06 * 0.5 + 0.5, 0, 1)
    mask[q * 4 + 1] = Math.round(t * t * (3 - 2 * t) * 255)
  }
}

/** THE WETLANDS' ENCODING in the world grid's normals' A (2026-12-12 — docs/PLAN_wetland.md): it held the outland's
 *  dryness alone (outlandDryness); a wet hollow is never golden, so one channel carries both, smooth read bilinear —
 *  A ≥ WET_A: the dryness, (A − WET_A) / (1 − WET_A) the old value; A < WET_A: the wetness, 1 − A / WET_A. Terrain.ts
 *  (WET_GLSL) and MapData (farDry / farWet) read it so. */
export { WET_A } from './wet'
/** How far (m) (x, z) lies from the edge of a road, a narrow way or a track (the road field, the tracks' field) — 99 past
 *  their reach: the wetlands keep off them (wetlands' zone, carveWetlands' pools). */
function roadGap(meta: MapMeta, road: PreparedMap['road'], fields: PreparedMap['fields'], x: number, z: number): number {
  let d = 99
  const RS = road.n > 2 ? (2 * road.half) / road.n : 0
  if (RS) {
    const i = Math.floor((x + road.half) / RS), j = Math.floor((z + road.half) / RS)
    if (i >= 0 && j >= 0 && i < road.n && j < road.n) { const v = road.tex[(j * road.n + i) * 2]; if (v < 255) d = Math.min(d, (v / 255) * 2 * ROAD_REACH - ROAD_REACH) }
  }
  const ih = -meta.inner.origin, fx = Math.round((x + ih) / 4), fz = Math.round((z + ih) / 4)
  if (fx >= 0 && fz >= 0 && fx < fields.n && fz < fields.n) d = Math.min(d, fields.track[fz * fields.n + fx] - (meta.trails?.hw ?? 3))
  return d
}
/** A wetland's water sheet, one tile's: its vertices (x, y, z) and its triangles. */
export interface WetSheet { pos: Float32Array; idx: Uint32Array; dep: Float32Array }
/** The wetlands' water: its sheets, and its level over the ground at every corner of their cells (cm) — the box's on its
 *  4 m cells (the mask's grid), the outland's on its 8 m grid (MapData.wetLevel). */
export interface WetCarve { sheets: WetSheet[]; lvBox: WetLv; lvFar: WetLv }
/** A wetland's levels on a grid of mp × mp corners, kept only where there's water (2026-12-13, the RAM of a 4 GB
 *  Chromebook — the outland's whole grid was 4 MB for a few per cent of it): in blocks of 32 × 32, idx the block's
 *  place in data (−1: none — every corner WET_NONE). */
export interface WetLv { mp: number; idx: Int32Array; data: Int16Array }
export const WET_LV_NONE: WetLv = { mp: 0, idx: new Int32Array(0), data: new Int16Array(0) }
export function wetLvPack(O: Int16Array, mp: number): WetLv {
  const nb = (mp + 31) >> 5, idx = new Int32Array(nb * nb).fill(-1)
  let k = 0
  for (let bj = 0; bj < nb; bj++) for (let bi = 0; bi < nb; bi++) {
    let any = false
    for (let j = bj * 32; j < Math.min(mp, bj * 32 + 32) && !any; j++) for (let i = bi * 32; i < Math.min(mp, bi * 32 + 32); i++) if (O[j * mp + i] !== WET_NONE) { any = true; break }
    if (any) idx[bj * nb + bi] = k++
  }
  const data = new Int16Array(k * 1024).fill(WET_NONE)
  for (let bj = 0; bj < nb; bj++) for (let bi = 0; bi < nb; bi++) {
    const b = idx[bj * nb + bi]
    if (b < 0) continue
    for (let j = bj * 32; j < Math.min(mp, bj * 32 + 32); j++) for (let i = bi * 32; i < Math.min(mp, bi * 32 + 32); i++) data[b * 1024 + (j & 31) * 32 + (i & 31)] = O[j * mp + i]
  }
  return { mp, idx, data }
}
/** the corner (I, J)'s level offset (cm), WET_NONE where there's none */
export function wetLvGet(L: WetLv, I: number, J: number): number {
  const b = L.idx[(J >> 5) * ((L.mp + 31) >> 5) + (I >> 5)]
  return b === undefined || b < 0 ? WET_NONE : L.data[b * 1024 + (J & 31) * 32 + (I & 31)]
}
/** an older kept copy (a whole Int8Array grid) as blocks */
export function wetLvOf(x: WetLv | Int8Array | undefined): WetLv {
  // (an older kept copy — cm in an Int8Array, or blocks of them: the preparation's key has moved since, so never asked)
  if (!x || x instanceof Int8Array || !(x.data instanceof Int16Array)) return WET_LV_NONE
  return x
}
/** (a corner with no sheet) */
export const WET_NONE = -32768
/**
 * THE WETLANDS' POOLS DUG, AND THEIR WATER (2026-12-13 — the user's screenshot: "see its not water, just blue colour with a
 * white border … each watery place must be in a basin … add actual water"): after wetlands() has written the zones (the
 * box's mud R, the world grid's A), the pools are made REAL — LEVEL WATER in dug basins:
 * - the WATER'S LEVEL: the ground smoothed (three boxes of 5 points on the box's 4 m cells, of 3 on the outland's 8 m —
 *   ~20 m, ~24 m across), less WET_MARGIN, worked out only at the sheet's own vertices: a pool lies level over the bumps;
 * - its BED: every point of the height grid in a pool (wet.ts — the pattern past WET_VW, the box's with its 13 m islands,
 *   the outland's its 47 m pools alone) dug to the level less wetDepth — to WET_DEPTH at its heart;
 * - its BANKS: every other point under the water's sheet raised to the level + WET_LIP where it dips under it — the clay's
 *   lip: the water never shows where no pool is;
 * - the SHEET: a cell of the smoothed grid (the box's 4 m, the outland's 8 m) with a pool point in it, and one round it;
 *   its vertices the level — the very grid it's made on, so the sheet and the rule above agree to the millimetre. In tiles
 *   of 2 km (Water.ts draws each, culled to the view).
 * Before the normals, the pyramid and everything that reads the heights. Returns the sheets.
 */
export function carveWetlands(meta: MapMeta, innerRaw: Uint16Array, innerH: Float32Array, farRaw: Uint16Array, farH: Float32Array, mud: Uint8Array, odry: Uint8Array | undefined, road: PreparedMap['road'], fields: PreparedMap['fields'], lap: (what: string) => void = () => {}): WetCarve {
  const sheets: WetSheet[] = [], out: WetCarve = { sheets, lvBox: WET_LV_NONE, lvFar: WET_LV_NONE }
  const T = 1024, Mk = meta.mask, mn = Mk.n   // (tiles of 1 km: Water.updateWet draws those within its reach)
  const ih = meta.inner.origin + (meta.inner.n - 1) * meta.inner.step
  wetV(0, 0, 0, true); lap('wet:paint')
  /**
   * One grid's pools: `g` the height grid (raw, H), the water's level on the grid of its sheet's cells (s points of g a
   * cell — 2 in the box, 1 out: the box's 4 m cells, the outland's 8 m), `zoneAt(i, j)` a point's zone (0: none), `fine` the box's pattern, `inside` the grid's own
   * ground (x, z).
   */
  const pools = (g: Grid, raw: Uint16Array, H: Float32Array, s: number, reach: number, zoneAt: (i: number, j: number) => number, fine: boolean, inside: (x: number, z: number) => boolean, dryAt: (I: number, J: number) => void) => {
    const n = g.n, k16 = 65535 / g.range, m = Math.floor((n - 1) / s), cs = g.step * s
    // THE POOLS' POINTS: their depth under the level (in 1 / 400 m; 0 none)
    const D = new Uint8Array(n * n), cells = new Uint8Array(m * m), list: number[] = []
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const zone = zoneAt(i, j)
      if (zone < 0.02) continue
      const x = g.origin + i * g.step, z = g.origin + j * g.step
      if (!inside(x, z)) continue
      // (a point a little short of the waterline dug too, a few cm: between two points the ground is a straight line, so
      //  the water's edge drawn lies between them — a grid point past the paint's edge carries the water out to it, never
      //  a strip of the paint's pool left dry between two points that both fell short. The 8 m grid's reach the wider)
      const v = wetV(x, z, zone, fine)
      if (v <= WET_VW - reach) continue
      // (never within a sheet cell and a metre of a road's edge: the water drawn between a dug point and the next reaches a
      //  cell — every road and track stays dry)
      if (roadGap(meta, road, fields, x, z) < cs + 1) continue
      D[j * n + i] = Math.min(255, Math.max(12, Math.round(wetDepth(v) * 400)))
      // (the cells this point is in or a corner of)
      const I = Math.floor(i / s), J = Math.floor(j / s), Ia = i % s ? I : I - 1, Ja = j % s ? J : J - 1
      for (let JJ = Math.max(0, Ja); JJ <= Math.min(m - 1, J); JJ++) for (let II = Math.max(0, Ia); II <= Math.min(m - 1, I); II++) if (!cells[JJ * m + II]) { cells[JJ * m + II] = 1; list.push(JJ * m + II) }
    }
    // (only those: a cell with no point dug has no water in it — the ground round a pool, a road by it, never raised)
    lap(fine ? 'wet:poolsbox' : 'wet:poolsfar')
    // THE LEVEL at every corner of the sheet's cells: the ground there (H every s points) under three box filters of 2s + 1
    // (one kernel of 6s + 1 a side, its weights the three boxes' — the edges clamped), less the margin
    const r = s, R = 3 * r, w1 = new Float64Array(2 * R + 1), mp = m + 1
    {
      let c = new Float64Array(2 * R + 1)
      for (let k = -r; k <= r; k++) c[k + R] = 1
      for (let p = 1; p < 3; p++) {
        const o = new Float64Array(2 * R + 1)
        for (let a = 0; a <= 2 * R; a++) if (c[a]) for (let k = -r; k <= r; k++) { const t = a + k; if (t >= 0 && t <= 2 * R) o[t] += c[a] }
        c = o
      }
      let t = 0
      for (let a = 0; a <= 2 * R; a++) t += c[a]
      for (let a = 0; a <= 2 * R; a++) w1[a] = c[a] / t
    }
    // (separable, both passes kept as they're asked: a row's sum serves the 2R + 1 levels over and under it)
    const L = new Float32Array(mp * mp).fill(NaN), HP = new Float32Array(mp * mp).fill(NaN)
    const hp = (I: number, J: number) => {
      const k = J * mp + I
      let h = HP[k]
      if (h === h) return h
      h = 0
      const o = J * s * n
      if (I >= R && I + R < mp) for (let a = -R; a <= R; a++) h += w1[a + R] * H[o + (I + a) * s]
      else for (let a = -R; a <= R; a++) h += w1[a + R] * H[o + Math.min(mp - 1, Math.max(0, I + a)) * s]
      return (HP[k] = h)
    }
    const level = (I: number, J: number) => {
      let v = L[J * mp + I]
      if (v === v) return v
      v = 0
      for (let b = -R; b <= R; b++) v += w1[b + R] * hp(I, Math.min(mp - 1, Math.max(0, J + b)))
      return (L[J * mp + I] = v - WET_MARGIN)
    }
    // WATER LIES LEVEL (2026-12-13 — the user's screenshot: "it works against gravity, how is water on a slope?" — the
    // level was the ground smoothed ~12 m: a marsh on a gentle slope a tilted sheet). Now the pools are split into
    // BODIES, each FLAT: grown from the lowest cell over its neighbours (8-connected) while their ground stays within
    // WET_STEP of where it began — a marsh on a slope is a flight of level pools; where two bodies meet, a GRASS STRIP
    // between them (the zone taken out at their shared corners — dryAt: the paint, the tyres, the island trees see it
    // dry). A body's level at the low third of its rim's ground (its lower rim banked up a little); its ground more than
    // WET_ISLE over the level an island.
    void level
    const WET_STEP = 4, WET_ISLE = 5   // (2026-12-17, the lake country: a body grows over 4 m of ground and its uphill side is DUG to its level — one lake one level, never a flight of strips; its islands the pattern's, not the slope's. The marsh's 0.8 / 0.6)
    // (each cell's own body's level: the sheet drawn from it — a body flat to its edge, never tilted to a neighbour's)
    const cellLv = new Float32Array(m * m)
    {
      const comp = new Int32Array(m * m).fill(-1), lvOf: number[] = [], stack: number[] = [], mine: number[] = [], rim: number[] = []
      const inCell = (I: number, J: number) => I >= 0 && J >= 0 && I < m && J < m && cells[J * m + I] === 1
      const hAt = (I: number, J: number) => H[Math.min(n - 1, J * s) * n + Math.min(n - 1, I * s)]
      const hc = (c: number) => { const I = c % m, J = (c - I) / m; return (hAt(I, J) + hAt(I + 1, J) + hAt(I, J + 1) + hAt(I + 1, J + 1)) * 0.25 }
      const order = list.map((c) => [hc(c), c] as [number, number]).sort((p, q) => p[0] - q[0])
      for (const [h0, c0] of order) {
        if (comp[c0] >= 0) continue
        const id = lvOf.length
        // (GREYWATER MARSH: a body over 1 m of ground at most — the floor's gentle rise a flight of pools, each under
        //  banks of 0.3–0.5 m, never one level dug a metre into the land uphill)
        const I0 = c0 % m, step = marshK(g.origin + (I0 + 0.5) * cs, g.origin + ((c0 - I0) / m + 0.5) * cs) > 0.3 ? 1.0 : WET_STEP
        comp[c0] = id; stack.push(c0); mine.length = 0; rim.length = 0
        while (stack.length) {
          const c = stack.pop()!, I = c % m, J = (c - I) / m
          mine.push(c)
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue
            const I2 = I + di, J2 = J + dj, c2 = J2 * m + I2
            if (inCell(I2, J2) && comp[c2] < 0 && hc(c2) <= h0 + step) { comp[c2] = id; stack.push(c2) }
          }
        }
        // (its rim: the corners of its cells with a cell round them not of this body)
        const ofMe = (I: number, J: number) => inCell(I, J) && comp[J * m + I] === id
        for (const c of mine) {
          const I = c % m, J = (c - I) / m
          for (let bb = 0; bb <= 1; bb++) for (let aa = 0; aa <= 1; aa++) {
            const X = I + aa, Y = J + bb
            if (!ofMe(X - 1, Y - 1) || !ofMe(X, Y - 1) || !ofMe(X - 1, Y) || !ofMe(X, Y)) rim.push(hAt(X, Y))
          }
        }
        rim.sort((p, q) => p - q)
        // (at its rim's LOWEST ground — 2026-12-17, the user's picture of the lake country on a hillside: at the low third
        //  of it, the water stood over the downhill rim, flat blue shelves hanging over the slope; now never over its rim,
        //  the uphill side dug down to it — wet.ts, the dig below)
        lvOf.push((rim.length ? rim[0] : h0) - (step === 1.0 ? 0.3 : WET_MARGIN))   // (the marsh: 0.3 m under its lowest bank)
      }
      // each corner: its body's level — where bodies meet, the higher, and dry (the strip between two pools)
      for (const c of list) {
        const I = c % m, J = (c - I) / m, lv = lvOf[comp[c]]
        cellLv[c] = lv
        for (let bb = 0; bb <= 1; bb++) for (let aa = 0; aa <= 1; aa++) {
          const k = (J + bb) * mp + I + aa, X = I + aa, Y = J + bb
          if (L[k] === L[k]) { if (Math.abs(L[k] - lv) > 1e-3) { L[k] = Math.max(L[k], lv); dryAt(X, Y) } continue }   // (L is float32: the same body's level within a millimetre)
          L[k] = lv
          if (hAt(X, Y) > lv + WET_ISLE) dryAt(X, Y)
        }
      }
    }
    // THE GROUND UNDER THE SHEET: a pool's point dug to the level less its depth; every other raised to the level + the lip
    const Lat = (I: number, J: number, u: number, v: number) => {   // (the level within cell I, J: bilinear on its corners)
      const k = J * mp + I
      return (L[k] * (1 - u) + L[k + 1] * u) * (1 - v) + (L[k + mp] * (1 - u) + L[k + mp + 1] * u) * v
    }
    for (const c of list) {
      const I = c % m, J = (c - I) / m
      for (let b = 0; b <= s; b++) for (let a = 0; a <= s; a++) {
        const i = I * s + a, j = J * s + b, q = j * n + i, lv = Lat(I, J, a / s, b / s)
        // (the signed depth, smooth over the waterline — wet.ts wetSigned: the shore where the pattern crosses it; a road's
        //  verge and the ground outside the grid's own a bank as before)
        let sd = -WET_LIP
        const zone = zoneAt(i, j)
        if (zone >= 0.02) {
          const x = g.origin + i * g.step, z = g.origin + j * g.step
          if (inside(x, z)) {
            sd = wetSigned(wetV(x, z, zone, fine))
            if (sd > -WET_LIP && !D[q] && roadGap(meta, road, fields, x, z) < cs + 1) sd = -WET_LIP
          }
        }
        // (a lake's bed never deeper than LAKE_DEPTH under its level: where the ground lies metres down under a level body —
        //  a hollow — it's filled up to that)
        const y = sd > 0 ? Math.max(lv - LAKE_DEPTH - 0.2, Math.min(H[q], lv - sd)) : Math.max(H[q], lv + Math.min(0.15, Math.max(0.004, -sd)))
        if (y === H[q]) continue
        raw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k16)))
        H[q] = raw[q] / k16 + g.min
      }
    }
    lap(fine ? 'wet:digbox' : 'wet:digfar')
    // THE WATER'S LEVEL KEPT where it's drawn (MapData.wetLevel — the tyres, the placers, the swimmer: the water as the
    // sheet lies, to the centimetre): at every corner of the sheet's cells, the level over the ground as dug, in cm
    // (−127 … 127; WET_NONE where no sheet is)
    const O = new Int16Array(mp * mp).fill(WET_NONE)
    for (const c of list) {
      const I = c % m, J = (c - I) / m
      for (let b = 0; b <= 1; b++) for (let a = 0; a <= 1; a++) {
        const k = (J + b) * mp + I + a
        if (O[k] === WET_NONE) O[k] = Math.max(-32767, Math.min(32767, Math.round((L[k] - H[(J + b) * s * n + (I + a) * s]) * 100)))
      }
    }
    if (fine) out.lvBox = wetLvPack(O, mp); else out.lvFar = wetLvPack(O, mp)
    // THE SHEETS, in tiles of T m — the level at L's own points
    const per = Math.max(1, Math.round(T / cs)), tiles = new Map<number, number[]>()
    for (const c of list) { const I = c % m, J = (c - I) / m, key = Math.floor(J / per) * 4096 + Math.floor(I / per); const l = tiles.get(key); if (l) l.push(c); else tiles.set(key, [c]) }
    for (const [key, cl] of tiles) {
      const I0 = (key % 4096) * per, J0 = Math.floor(key / 4096) * per, w = per + 1
      const vid = new Int32Array(w * w).fill(-1), pos = new Float32Array((cl.length * 4 + 8) * 3), dep = new Float32Array(cl.length * 4 + 8), idx = new Uint32Array(cl.length * 6)
      let nv = 0, ni = 0
      // (a corner shared within one body, one vertex; where two bodies meet each its own, at its own level)
      const vert = (I: number, J: number, lv: number) => {
        const l = (J - J0) * w + (I - I0)
        if (vid[l] >= 0 && Math.abs(pos[vid[l] * 3 + 1] - lv) < 1e-3) return vid[l]
        if (nv * 3 + 3 > pos.length) return vid[l] >= 0 ? vid[l] : 0
        const id = nv++
        pos[id * 3] = g.origin + I * cs; pos[id * 3 + 1] = lv; pos[id * 3 + 2] = g.origin + J * cs; dep[id] = lv - H[J * s * n + I * s]
        if (vid[l] < 0) vid[l] = id
        return id
      }
      for (const c of cl) {
        const I = c % m, J = (c - I) / m, lv = cellLv[c]
        const a = vert(I, J, lv), b = vert(I + 1, J, lv), cc = vert(I, J + 1, lv), d = vert(I + 1, J + 1, lv)
        // (a cell all island — its four corners over the level: no water to draw)
        if (dep[a] < 0 && dep[b] < 0 && dep[cc] < 0 && dep[d] < 0) continue
        idx[ni++] = a; idx[ni++] = cc; idx[ni++] = b; idx[ni++] = b; idx[ni++] = cc; idx[ni++] = d
      }
      if (ni) sheets.push({ pos: pos.slice(0, nv * 3), idx: idx.slice(0, ni), dep: dep.slice(0, nv) })
    }
    lap(fine ? 'wet:sheetbox' : 'wet:sheetfar')
  }
  // THE BOX: its 2 m ground, the level on the mask's 4 m grid (the ground there, smoothed ~8 m), the zone the mud's R
  const G = meta.inner, gn = G.n
  if (G.step * 2 === Mk.step && G.origin === Mk.origin && (gn - 1) / 2 + 1 === mn) {
    const zoneAt = (i: number, j: number) => {
      const I = i >> 1, J = j >> 1, u = (i & 1) * 0.5, v = (j & 1) * 0.5, k = (J * mn + I) * 2
      const a = mud[k], b = I + 1 < mn ? mud[k + 2] : a, c = J + 1 < mn ? mud[k + mn * 2] : a, d = I + 1 < mn && J + 1 < mn ? mud[k + mn * 2 + 2] : a
      if (a < 5 && b < 5 && c < 5 && d < 5) return 0
      return ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v) / 255
    }
    pools(G, innerRaw, innerH, 2, 0.023, zoneAt, true, (x, z) => Math.abs(x) < ih - 8 && Math.abs(z) < ih - 8, (I, J) => { if (I < mn && J < mn) mud[(J * mn + I) * 2] = 0 })
  }
  // THE OUTLAND: its 8 m ground, the level on that same grid (smoothed ~16 m), the zone the world grid's A — its own
  // ground only, outside the box
  if (odry) {
    const F = meta.far, fn = F.n, wa = Math.round(WET_A * 255)
    pools(F, farRaw, farH, 1, 0.13, (i, j) => { const a = odry[j * fn + i]; return a >= wa ? 0 : wetOfA(a / 255) }, false, (x, z) => !(Math.abs(x) < ih + 8 && Math.abs(z) < ih + 8), (I, J) => { if (I < fn && J < fn && odry[J * fn + I] < wa) odry[J * fn + I] = wa })
  }
  return out
}

/**
 * THE WETLANDS (2026-12-12 — docs/PLAN_wetland.md; the user: "some places land and some places watery … in the lower
 * areas, not high … 30 % of the place like that"): where the land lies LOW and FLAT — the valley floors and the basins:
 * under the land a kilometre round, gentle (≤ ~10°), under ~600 m — a third of it (SHARE) taken as wetland, the most
 * hollow first, the rest of the pick a slow 420 m / 140 m wander so it comes in patches, not a ruled line. Its value
 * (0 … 1: how far into a wetland) is the zone; the ground's paint breaks it into water, channels and grass islands
 * (Terrain.ts wetShape). Kept off the places — the garages, the pumps, the strips, the towers, the bays, the bridges'
 * ends, the Wardens' courts and vales, the lakes and ponds (their own water) — and a road's bed only shallow (a crossing
 * wet, not a pond). Into the box's mud (R — the brown marsh and mud holes it held are gone) and the world grid's A (the
 * outland's — signed with its dryness, WET_A). Once at load (the worker; kept with the preparation), nothing a frame.
 */
export function wetlands(meta: MapMeta, farH: Float32Array, innerH: Float32Array, mask: Uint8Array, mud: Uint8Array, odry: Uint8Array | undefined, orock: Uint8Array, road: PreparedMap['road'], fields: PreparedMap['fields'], share = 0.75, lap: (what: string) => void = () => {}, rivers = true): void {
  const F = meta.far, fn = F.n, m = (fn + 1) >> 1, st = 2 * F.step, M = m * m
  const ih = meta.inner.origin + (meta.inner.n - 1) * meta.inner.step, play = meta.outland?.play ?? ih
  const cl = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x)
  const sm = (a: number, b: number, x: number) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
  // the heights on a 16 m grid — the box's own inside it (what is drawn)
  const H = new Float32Array(M)
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const x = F.origin + i * st, z = F.origin + j * st
    H[j * m + i] = Math.abs(x) < ih - 8 && Math.abs(z) < ih - 8 ? sampleGrid(innerH, meta.inner, x, z) : farH[Math.min(fn - 1, 2 * j) * fn + Math.min(fn - 1, 2 * i)]
  }
  lap('wet:h')
  // (σ ≈ 64 m, 256 m, ~1 km — the two wide ones on a coarser grid: their detail is far coarser than 16 m)
  const Hb = blurCoarse(H, m, 2, 4), Hc = blurCoarse(H, m, 2, 16), Hd = blurCoarse(H, m, 4, 60)
  lap('wet:blur')
  // the places kept dry: [x, z, r] — dry within r, wet allowed from r + 40
  const keep: [number, number, number][] = [
    ...SHOPS.map((s) => [s.x, s.z, 70] as [number, number, number]),
    ...PUMPS.map((s) => [s.x, s.z, 60] as [number, number, number]),
    ...(meta.landmarks ?? []).map((l) => [l.x, l.z, l.r + 30] as [number, number, number]),
    ...(meta.outland?.places ?? []).filter((q) => q.kind !== 'bog').map((q) => [q.x, q.z, (q.kind === 'worldtree' ? 200 : q.r) + 30] as [number, number, number]),
    ...(meta.outland?.zones ?? []).filter((q) => q.kind !== 'bog').map((q) => [q.x, q.z, q.r + 20] as [number, number, number]),
    ...(meta.bridges ?? []).flatMap((b) => [[b.x0, b.z0, 45], [b.x1, b.z1, 45]] as [number, number, number][]),
    ...[...VALLEY_REGIONS, ...OUTLAND_REGIONS].flatMap((r) => (r.fresh ? [[r.fresh.x, r.fresh.z, 50]] : r.seat ? [[r.seat.x, r.seat.z, 50]] : []) as [number, number, number][]),
    ...Object.values(START_SPOTS).flatMap((s) => [...(s.spawn ? [[s.spawn.x, s.spawn.z, 60]] : []), ...(s.starters ?? []).map(([x, z]) => [x, z, 25])] as [number, number, number][]),
    ...(AIRSTRIPS.strips as { x: number; z: number; heading: number; length: number; width: number }[]).flatMap((s) => {
      const ux = Math.sin((s.heading * Math.PI) / 180), uz = Math.cos((s.heading * Math.PI) / 180), out: [number, number, number][] = []
      for (let t = -s.length / 2 - 40; t <= s.length / 2 + 40; t += 30) out.push([s.x + ux * t, s.z + uz * t, s.width / 2 + 40])
      return out
    }),
    ...(meta.outland?.lakes ?? []).map((l) => [l.x, l.z, l.r + 50] as [number, number, number]),
    // (2026-12-14 — the user's picture: a wetland's sheet lay IN THE RIVER, a second, darker water under it, square-edged:
    //  "never do that"): the RIVER, its run on past the box, the STREAMS — their water drawn out to 1.6 × the half width + 6 m
    //  (MapData.waterLevel) — kept dry 30 m past that, and the falls' basins and the hidden pools as the lakes; ?wetriver=0 as it was
    ...[meta.water.river, meta.water.riverOut, ...(meta.water.streams ?? [])].filter((R) => R && rivers).flatMap((R) => {
      const out: [number, number, number][] = []
      for (let i = 0; i < R!.x.length; i++) out.push([R!.x[i], R!.z[i], R!.hw[i] * 1.6 + 36])
      return out
    }),
    ...(rivers ? meta.water.falls ?? [] : []).flatMap((q) => [[q.x, q.z, q.hw * 2 + 60], [q.bx, q.bz, q.hw * 2 + 60]] as [number, number, number][]),
    ...(rivers ? meta.hidden ?? [] : []).filter((h) => h.pool).map((h) => [h.pool!.cx, h.pool!.cz, Math.max(h.pool!.rx, h.pool!.rz) + 50] as [number, number, number]),
  ]
  const W = meta.water
  // (each lake / pond: its turn worked out once; R2 — past it, never near)
  const ell = (W ? [W.lake, ...(W.ponds ?? [])].filter(Boolean).map((e) => e!) : []).map((L) => ({ cx: L.cx, cz: L.cz, c: Math.cos(L.rot), s: Math.sin(L.rot), rx: L.rx + 60, rz: L.rz + 60, R2: (1.3 * Math.max(L.rx, L.rz) + 80) ** 2 }))
  // (the places' keep stamped once on the grid — each circle over its own cells, not every cell asking every circle)
  const K = new Float32Array(M).fill(1)
  for (const [kx, kz, r] of keep) {
    const R = r + 40, i0 = Math.max(0, Math.floor((kx - R - F.origin) / st)), i1 = Math.min(m - 1, Math.ceil((kx + R - F.origin) / st))
    const j0 = Math.max(0, Math.floor((kz - R - F.origin) / st)), j1 = Math.min(m - 1, Math.ceil((kz + R - F.origin) / st))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = (F.origin + i * st - kx) ** 2 + (F.origin + j * st - kz) ** 2
      if (d2 < R * R) K[j * m + i] *= sm(r, R, Math.sqrt(d2))
    }
  }
  const S = new Float32Array(M), E = new Float32Array(M), vals = new Float32Array(M)
  let len = 0
  for (let j = 1; j < m - 1; j++) for (let i = 1; i < m - 1; i++) {
    const k = j * m + i, h = H[k], x = F.origin + i * st, z = F.origin + j * st
    if (Math.abs(x) > play - 420 || Math.abs(z) > play - 420) continue   // (not in the map's red edge — Edge.ts, 300 m in from its line)
    if (Math.abs(Math.max(Math.abs(x), Math.abs(z)) - ih) < WET_RIM) continue   // (nor across the box's edge — its 2 m pools and the outland's 8 m ones never meet: wet.ts)
    const ax = H[k + 1] - H[k - 1], az = H[k + m] - H[k - m], bx = Hb[k + 1] - Hb[k - 1], bz = Hb[k + m] - Hb[k - m]
    const sl = Math.sqrt(ax * ax + az * az) / (2 * st), slb = Math.sqrt(bx * bx + bz * bz) / (2 * st)
    const low = Hc[k] - h, valley = Hd[k] - h
    // THE LAKE COUNTRY (2026-12-17 — lakeland.ts; the marsh's pick of 30 % of all the low country gone): the districts'
    // zone, on ground gentle enough to hold a lake (≤ ~9°, gone by ~15° — steeper ground the land between) and not high
    const dz = lakeZone(x, z, (valueNoise(x / 420, z / 420, 211) - 0.5) * 2 + (valueNoise(x / 140, z / 140, 212) - 0.5))
    if (dz <= 0) continue
    void low; void valley
    // (a technical district's pond — lakeland.techPond: its basin dug level in the sculpt, on whatever hillside it is)
    let e = (1 - sm(0.16, 0.26, sl)) * (techPond(x, z) ? 1 : 1 - sm(0.12, 0.2, slb)) * (1 - sm(560, 620, h))
    if (meta.sea && x > SEA_BOX[0]) e *= 1 - sm(-160, -70, seaDist(x, z))   // (off the sea's shore: its own water there, never a lake in it at a level of its own)
    e *= K[k]
    if (e <= 0) continue
    for (const L of ell) {
      if (e <= 0) break
      const dx = x - L.cx, dz2 = z - L.cz
      if (dx * dx + dz2 * dz2 > L.R2) continue
      const u = (dx * L.c + dz2 * L.s) / L.rx, v = (-dx * L.s + dz2 * L.c) / L.rz
      e *= sm(1, 1.25, Math.sqrt(u * u + v * v))
    }
    if (e <= 0) continue
    E[k] = e
    S[k] = dz
  }
  lap('wet:score')
  // the zone: the district's, where the ground holds a lake
  const Z = new Float32Array(M)
  for (let k = 0; k < M; k++) if (E[k] > 0) Z[k] = S[k] * sm(0.1, 0.4, E[k])
  void share; void vals; void len
  const Zs = blurGrid(Z, m, 1)
  const zAt = (x: number, z: number) => {
    const fx = cl((x - F.origin) / st, 0, m - 1.001), fz = cl((z - F.origin) / st, 0, m - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * m + i
    return (Zs[k] * (1 - u) + Zs[k + 1] * u) * (1 - v) + (Zs[k + m] * (1 - u) + Zs[k + m + 1] * u) * v
  }
  // a ROAD'S BED kept DRY — the wetland begins a few metres off its edge (the GPS, the events, the races and a road car's
  // way through: never bogged on a road) — the signed distance to its edge (roadField), the box's
  // tracks' to their centre line (fields.track)
  const roadK = (x: number, z: number) => sm(0.5, 7, roadGap(meta, road, fields, x, z))
  lap('wet:zone')
  // the box: the mud's R (its 4 m grid) — the old marsh and mud holes gone with it (kept for the seeded placers: placeMud)
  const G = meta.mask, gn = G.n
  if (mud.length === gn * gn * 2) for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) {
    const x = G.origin + i * G.step, z = G.origin + j * G.step, w = zAt(x, z)
    const q = j * gn + i
    // (never on ROCK — the mask's R: a pool painted on a grey slab)
    mud[q * 2] = w > 0.002 ? Math.round(w * roadK(x, z) * (1 - sm(0.2, 0.4, mask[q * 4] / 255)) * 255) : 0
    // (a wetland's islands GREEN, as the pictures' — never the gold: its dryness out)
    if (w > 0.002) mask[q * 4 + 1] = Math.round(mask[q * 4 + 1] * (1 - sm(0, 0.3, w)))
  }
  // the outland: the world grid's A, signed with the dryness
  lap('wet:box')
  // (most of the land dry: its dryness moved up by a table; the road asked only in a wetland)
  const LUT = new Uint8Array(256)
  for (let v = 0; v < 256; v++) LUT[v] = Math.round((WET_A + (1 - WET_A) * (v / 255)) * 255)
  // (the world grid is the zone's at half its step: a point the zone's own, or between two — no division, no clamp)
  if (odry) for (let j = 0; j < fn; j++) {
    let j0 = j >> 1, v = (j & 1) * 0.5
    if (j0 > m - 2) { j0 = m - 2; v = 1 }
    for (let i = 0; i < fn; i++) {
    let i0 = i >> 1, u = (i & 1) * 0.5
    if (i0 > m - 2) { i0 = m - 2; u = 1 }
    const k = j0 * m + i0, q = j * fn + i
    const z0 = (Zs[k] * (1 - u) + Zs[k + 1] * u) * (1 - v) + (Zs[k + m] * (1 - u) + Zs[k + m + 1] * u) * v
    if (z0 <= 0) { odry[q] = LUT[odry[q]]; continue }
    const x = F.origin + i * F.step, z = F.origin + j * F.step
    const w = z0 * roadK(x, z) * (1 - sm(0.25, 0.5, orock[q] / 255)), d = odry[q] / 255   // (never on the outland's bare rock)
    // (the dryness's value above WET_A, the wetness's below it — blended over the zone's first 0.15)
    const t = sm(0, 0.15, w)
    odry[q] = Math.round(cl((WET_A + (1 - WET_A) * d) * (1 - t) + WET_A * (1 - w) * t, 0, 1) * 255)
    }
  }
}

/**
 * THE START'S MOUNDS (start.ts — 2026-12-05, the user's marks on the new game's view: "some small terrain lifting"; then
 * — "you put those bumps on water, I said small bumps on the LAND"): small grassy knolls on the dry ground behind the
 * beach, a dome each (a cosine, its edge wandering ±12 %) ADDED TO THE GROUND THERE (it follows the land's own slope),
 * h m at its middle — and FADED OUT where the ground stands under 0.8 m over the lake (none at all under 0.4 m): the
 * waterline, the beach and the shallows exactly as they were, whatever the numbers. Their slopes ≤ ~30°. The mask over
 * each a DAMP MEADOW (wet ~0.68: no blue-grey scree on its slopes — on a knoll this small it read as puddles; under
 * 0.86, never water or bare earth; no rock), its cells as they were kept for the placers (meta.keptMask: no tree, rock or
 * bush in the valley moves). Before the shore road's grading.
 */
function startMounds(meta: MapMeta, mounds: [number, number, number, number][], innerRaw: Uint16Array, innerH: Float32Array, mask: Uint8Array): void {
  const g = meta.inner, n = g.n, k = 65535 / g.range, level = meta.water.lake.level, M = meta.mask
  const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  // the dome's rise at (x, z) and its share (0 … 1, its rim … its middle)
  let share = 0
  const rise = (x: number, z: number) => {
    let y = 0
    share = 0
    for (const [mx, mz, r, h] of mounds) {
      const a = Math.atan2(z - mz, x - mx), re = r * (1 + 0.12 * Math.sin(3 * a + mx * 0.37)), d = Math.hypot(x - mx, z - mz)
      if (d < re) { const c = 0.5 + 0.5 * Math.cos((Math.PI * d) / re); y = Math.max(y, h * c); share = Math.max(share, c) }
    }
    return y
  }
  // (the ground before any mound — read for the fade: two mounds' feet meeting never fade each other)
  const before = innerH.slice()
  for (const [mx, mz, r] of mounds) {
    const R = r * 1.13
    const i0 = Math.max(0, Math.floor((mx - R - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((mx + R - g.origin) / g.step))
    const j0 = Math.max(0, Math.floor((mz - R - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((mz + R - g.origin) / g.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = j * n + i, y0 = before[q], y = y0 + rise(g.origin + i * g.step, g.origin + j * g.step) * ss(level + 0.4, level + 0.8, y0)
      if (y > innerH[q]) { innerRaw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k))); innerH[q] = innerRaw[q] / k + g.min }
    }
  }
  // the mask: kept as it was for the placers, then the damp meadow where a mound raised the ground
  for (const [mx, mz, r] of mounds) {
    const R = r * 1.13
    const a0 = Math.max(0, Math.floor((mx - R - M.origin) / M.step)), a1 = Math.min(M.n - 1, Math.ceil((mx + R - M.origin) / M.step))
    const b0 = Math.max(0, Math.floor((mz - R - M.origin) / M.step)), b1 = Math.min(M.n - 1, Math.ceil((mz + R - M.origin) / M.step))
    const w = a1 - a0 + 1, h = b1 - b0 + 1, d = new Uint8Array(w * h * 4)
    for (let j = 0; j < h; j++) d.set(mask.subarray(((b0 + j) * M.n + a0) * 4, ((b0 + j) * M.n + a1 + 1) * 4), j * w * 4)
    ;(meta.keptMask ??= []).push({ i0: a0, j0: b0, w, h, d })
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
      const x = M.origin + i * M.step, z = M.origin + j * M.step, c = (j * M.n + i) * 4
      const up = sampleGrid(innerH, g, x, z) - sampleGrid(before, g, x, z)
      if (up < 0.05) continue
      rise(x, z)
      const e = ss(0, 0.12, share)
      mask[c + 2] = Math.round(mask[c + 2] + (173 - mask[c + 2]) * e)
      mask[c] = Math.round(mask[c] * (1 - e))
    }
  }
}

/**
 * THE ISLAND IN THE LAKE (isle.ts — 2026-12-04; since 2026-12-05 the user's heightmap's, baked — isleGrid.ts): its
 * ground raised out of the lake's bed (only ever raised: the deeper of the two kept past its bank) — the peak, the
 * valleys, the river's channel under the lake's level (the lake's own water floods it: waterOwner), the roads' beds and
 * the pads as graded in the bake; its ROADS laid as outland roads (painted, the GPS's — their ground already theirs);
 * the MASK painted (green, the rock where it's steep, the water's edge); THE BROKEN BRIDGE from the start's beach added —
 * last of the bridges (Bridges.ts builds them in order from one seed: none of the others' planks move). The box's grid
 * only. Before the beds, the normals and the water's owner: they read the island as land. ?isle=0: none (the A/B; the
 * placers' check — docs/CRATE.md).
 */
function isleGround(meta: MapMeta, innerRaw: Uint16Array, innerH: Float32Array, mask: Uint8Array): void {
  const I = isleOf(meta.id), g = meta.inner
  if (!I) return
  const level = meta.water.lake.level, n = g.n, k = 65535 / g.range, X = isleBox()
  const put = (q: number, y: number) => { innerRaw[q] = Math.max(0, Math.min(65535, Math.round((y - g.min) * k))); innerH[q] = innerRaw[q] / k + g.min }
  const i0 = Math.max(0, Math.floor((I.x + X.u0 - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((I.x + X.u1 - g.origin) / g.step))
  const j0 = Math.max(0, Math.floor((I.z + X.v0 - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((I.z + X.v1 - g.origin) / g.step))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const y = isleHeight(I, g.origin + i * g.step - I.x, g.origin + j * g.step - I.z, level)
    const q = j * n + i
    if (y !== null && y > innerH[q]) put(q, y)
  }
  // the bridge: from the start's beach (the deck at the ground there) to where the island's landing comes up to it
  const B = isleBridge(I, level), y0 = sampleGrid(innerH, g, B.ax, B.az)
  ;(meta.bridges ??= []).push({ x0: B.ax, z0: B.az, x1: B.bx + B.dx * 0.6, z1: B.bz + B.dz * 0.6, y: y0, y0, y1: B.y1 + 0.6 * ((B.y1 - y0) / Math.hypot(B.bx - B.ax, B.bz - B.az)), w: I.w, kind: 'broken' })
  // the roads (their beds graded in the bake)
  const O = meta.outland, hw = O?.trails?.hw ?? meta.trails.hw
  if (O) (O.trails ??= { hw, lines: [] }).lines.push(...isleRoads(I, level).lines)
  // the mask: its 4 m cells
  const M = meta.mask, out: [number, number, number, number] = [0, 0, 0, 0]
  const a0 = Math.max(0, Math.floor((I.x + X.u0 - M.origin) / M.step)), a1 = Math.min(M.n - 1, Math.ceil((I.x + X.u1 - M.origin) / M.step))
  const b0 = Math.max(0, Math.floor((I.z + X.v0 - M.origin) / M.step)), b1 = Math.min(M.n - 1, Math.ceil((I.z + X.v1 - M.origin) / M.step))
  // (the lake's cells kept as they were: the placers read those — MapData.placeMask)
  const w = a1 - a0 + 1, h = b1 - b0 + 1, d = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++) d.set(mask.subarray(((b0 + j) * M.n + a0) * 4, ((b0 + j) * M.n + a1 + 1) * 4), j * w * 4)
  ;(meta.keptMask ??= []).push({ i0: a0, j0: b0, w, h, d })
  for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
    if (!isleMask(I, M.origin + i * M.step - I.x, M.origin + j * M.step - I.z, out)) continue
    mask.set(out, (j * M.n + i) * 4)
  }
}

/**
 * THE ROCK'S OWN SHAPE (2026-12-06 — the user, on a frame of a grey patch lying dead flat in the meadow: "flat rock
 * texture / shader, it must have a heightmap, must not be flat"): the box's rock patches (the mask's rock) on gentle
 * ground were paint on a level field — from above, a sheet of grey paper. As the map loads, the 2 m grid under them is
 * LIFTED into an outcrop: risen from its rim with the rock's share (nothing where the ground isn't painted rock —
 * mask under 0.25 — all of it from 0.7), a broad swell over it, broken by slabs and fissures (ridged noise, ~9 m and
 * ~4 m) and stepped into low ledges (0.45 m strata, half-blended) — 0.5 … ~2.2 m over the meadow round it. Steep
 * ground keeps its own shape (its rock is a face, not a patch: faded out from slope 0.5 to 0.9); kept off the tracks
 * (their edge + 2 m, eased in to + 9 m), the water's shores (8 → 20 m), the places, shops and towers (their pad + 6 m),
 * the start's road and bays, the island, and the box's rim. Its flanks stay under ~40° (no stretched paint). Before the
 * water's beds and the normals: the drawn ground, its light, the wheels, the grass, everything reads this one shape.
 * ?outcrops=0: as the file has it (the A/B).
 */
export function rockOutcrops(meta: MapMeta, innerRaw: Uint16Array, innerH: Float32Array, mask: Uint8Array, fields: PreparedMap['fields'], crown = true): number {
  if (meta.id !== 'valley') return 0
  const g = meta.inner, n = g.n, st = g.step, k = 65535 / g.range, M = meta.mask, half = -g.origin
  const hw = meta.outland?.trails?.hw ?? meta.trails.hw
  const C = 4, fn = fields.n
  const fieldAt = (f: Float32Array, x: number, z: number) => f[Math.max(0, Math.min(fn - 1, Math.round((z + half) / C))) * fn + Math.max(0, Math.min(fn - 1, Math.round((x + half) / C)))]
  // the mask's rock, bilinear (its 4 m cells)
  const rockAt = (x: number, z: number) => {
    const fx = (x - M.origin) / M.step, fz = (z - M.origin) / M.step, i = Math.floor(fx), j = Math.floor(fz)
    if (i < 0 || j < 0 || i >= M.n - 1 || j >= M.n - 1) return 0
    const u = fx - i, v = fz - j, a = (q: number) => mask[q * 4] / 255
    const q = j * M.n + i
    return (a(q) * (1 - u) + a(q + 1) * u) * (1 - v) + (a(q + M.n) * (1 - u) + a(q + M.n + 1) * u) * v
  }
  // what keeps it off: the places, the shops, the start's road and bays, the island
  const keep: [number, number, number][] = []
  for (const L of meta.landmarks ?? []) keep.push([L.x, L.z, (L.r || 10) + 6])
  for (const s of SHOPS) keep.push([s.x, s.z, 40])
  for (const b of meta.bridges ?? []) { keep.push([b.x0, b.z0, 14]); keep.push([b.x1, b.z1, 14]) }
  const S = START_SPOTS[meta.id]
  if (S) for (const [x, z] of [...S.road, ...S.pad]) keep.push([x, z, 16])
  if (S?.base) keep.push([S.base.x, S.base.z, S.base.half[0] + 12])
  if (S?.crown && crown) keep.push([S.crown[0], S.crown[1], S.crown[2] + 2])   // (the knoll's pad: the outcrops back over its edge)
  const I = isleOf(meta.id), X = I ? isleBox() : null
  // (the keeps by a 64 m grid: a sample asks only its own cell's)
  const kh = new Map<number, [number, number, number][]>()
  for (const kp of keep) {
    const m = Math.ceil(kp[2] / 64)
    for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const q = (Math.floor(kp[0] / 64) + i) * 8192 + Math.floor(kp[1] / 64) + j; const l = kh.get(q); if (l) l.push(kp); else kh.set(q, [kp]) }
  }
  const src = innerH.slice(), H = (i: number, j: number) => src[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))]
  // (… and THE OUTLAND'S ROADS where they run into the box — 2026-12-08, trackdrive.mjs SET=outland: the field above
  //  is the box's own tracks, so the connectors' beds were lifted into the rock's 0.5–0.75 m ledges and the car rolled
  //  on them — outlandRoadField, the same 4 m cells, the same rule)
  const oRoad = outlandRoadField(meta)
  const ohw = meta.outland?.trails?.hw ?? hw
  let moved = 0
  for (let j = 2; j < n - 2; j++) {
    const z = g.origin + j * st
    for (let i = 2; i < n - 2; i++) {
      const x = g.origin + i * st
      const r = rockAt(x, z)
      if (r < 0.25) continue
      let w = sm(0.25, 0.7, r) * (1 - sm(half - 120, half - 40, Math.max(Math.abs(x), Math.abs(z))))
      if (w <= 0.01) continue
      // (a face keeps its own shape)
      const sl = hyp(H(i + 1, j) - H(i - 1, j), H(i, j + 1) - H(i, j - 1)) / (2 * st)
      w *= 1 - sm(0.5, 0.9, sl)
      if (w <= 0.01) continue
      const dt = fieldAt(fields.track, x, z)
      w *= sm(hw + 2, hw + 9, dt) * sm(ohw + 2, ohw + 9, fieldAt(oRoad, x, z))
      if (w <= 0.01) continue
      w *= sm(8, 20, fieldAt(fields.river, x, z))
      if (w <= 0.01) continue
      if (I && X && x > I.x + X.u0 - 20 && x < I.x + X.u1 + 20 && z > I.z + X.v0 - 20 && z < I.z + X.v1 + 20) continue
      for (const [kx, kz, kr] of kh.get(Math.floor(x / 64) * 8192 + Math.floor(z / 64)) ?? []) { w *= sm(kr, kr + 14, hyp(x - kx, z - kz)); if (w <= 0.01) break }
      if (w <= 0.01) continue
      // the swell, its slabs and fissures, its ledges
      // (ZOOMED OUT — 2026-12-17, the user, from above: "random shapes … remove that … need to zoom out": the 9.5 / 4.1 m ridged slabs and the 0.45 m ledges read as stamped blobs; now one broad swell ~60 m and soft forms ~24 m, no steps — the same 0.5 … 2.2 m)
      const swell = 0.55 + 0.45 * vn2(x / 60 + 1.7, z / 60 - 4.1)
      const slab = vn2(x / 24 + 3.3, z / 24 - 3.3)
      let h = 2.2 * swell * (0.35 + 0.65 * slab)
      h *= w
      if (h < 0.03) continue
      const q = j * n + i
      innerRaw[q] = Math.max(0, Math.min(65535, Math.round((src[q] + h - g.min) * k)))
      innerH[q] = innerRaw[q] / k + g.min
      moved++
    }
  }
  return moved
}

/**
 * WHERE THE RIVER ENDS (2026-11-30, the whole country played): the valley's river leaves the box to the south and its
 * line goes on 550 m past the edge — over ground that rises from its 25 m to 114 m: a third of a kilometre of it under
 * a hillside, the ribbon stopping dead in the meadow past the bridge (scripts/harness/watercheck.mjs). The lake it
 * could feed stands at 131 m; the only low ground is the pocket just past the edge (24–29 m). So it ENDS THERE, as a
 * river spreading out on flat ground does: its downstream points dropped while the land over them stands more than
 * 0.4 m over the water, and its last 80 m narrowed to a trickle (a fifth of its width) — the ribbon's edges fade, so
 * it thins out to nothing, never a square cut. Only the part outside the box is looked at (the box's own ground is the
 * river's). Returns the points dropped. */
export function endRiver(meta: MapMeta, farH: Float32Array): number {
  const R = meta.water.river, half = -meta.inner.origin
  let cut = 0
  while (R.x.length > 2) {
    const x = R.x[0], z = R.z[0]
    if (Math.abs(x) < half && Math.abs(z) < half) break
    if (sampleGrid(farH, meta.far, x, z) - R.y[0] <= 0.4) break
    for (const k of ['x', 'z', 'y', 'hw', 'wk'] as const) R[k]?.shift()
    cut++
  }
  if (!cut) return 0
  // (the last 80 m narrowed — index 0 is the mouth)
  let s = 0
  for (let i = 0; i < R.x.length; i++) {
    if (i) s += Math.hypot(R.x[i] - R.x[i - 1], R.z[i] - R.z[i - 1])
    if (s >= 80) break
    const u = s / 80
    R.hw[i] *= 0.2 + 0.8 * u * u * (3 - 2 * u)
  }
  return cut
}

/**
 * THE BEDS CARVED UNDER THE FLOWING WATER (2026-11-30, the user's screenshots: "lot of places like this where water cut
 * offs, I want continuous water fall" — a fall's sheet over dry rock, a stream gone into its bank): reconcileWater
 * moves the water to the ground; nothing moved the ground to the water, and at 8 of the 29 falls the ground at the foot
 * stood 0.4–1 m over the pool, the streams below them under their banks for 4–15 m (5 m deep at two) — the ribbon
 * drawn under the land: no water there (scripts/harness/watercheck.mjs).
 * Now, after the water is reconciled and before anything is derived from the heights: along the river and every
 * stream, inside the box, every metre, the ground ONLY LOWERED to a bed — 0.15 m under the surface at the ribbon's
 * edge, 0.6 m at its middle — with banks rising 1 in 2 beyond its edge to meet the land. Never where the land stands
 * more than 6 m over the water (the cliff a fall drops from, a ridge the line cuts through on the map: its fall's
 * lip keeps its shape). A track through the water without a bridge is a FORD: 25 cm under the surface; a track beside
 * it is left alone. Under a bridge, the bed as anywhere. Both grids at once (the 16-bit one the game draws, the heights everything else reads). ?beds=0: as it was. */
export function carveBeds(meta: MapMeta, innerRaw: Uint16Array, innerH: Float32Array, track: Float32Array): number {
  const g = meta.inner, n = g.n, C = g.step, o = g.origin, e = -o - 2 * C, k = 65535 / g.range
  const W = meta.water, hwRoad = meta.trails.hw
  const TN = Math.ceil((2 * -o) / 4) + 1
  // (… or an OUTLAND road's — 2026-12-08, trackdrive.mjs SET=outland: road 74, joined to a dead end across the river,
  //  had the bed and its 1:2 bank cut through it — the road 1.9 m up its bank in 3 m, the car rolled there)
  const oRoad = outlandRoadField(meta), ohw = meta.outland?.trails?.hw ?? hwRoad
  const onRoad = (x: number, z: number) => {
    const i = Math.round((x - o) / 4), j = Math.round((z - o) / 4)
    return i >= 0 && j >= 0 && i < TN && j < TN && (track[j * TN + i] < hwRoad + 2 || oRoad[j * TN + i] < ohw + 2)
  }
  const bridges = meta.bridges ?? []
  const onBridge = (x: number, z: number) => bridges.some((b) => {
    const dx = b.x1 - b.x0, dz = b.z1 - b.z0, L2 = dx * dx + dz * dz || 1, t = ((x - b.x0) * dx + (z - b.z0) * dz) / L2
    return t > -0.15 && t < 1.15 && (x - b.x0 - t * dx) ** 2 + (z - b.z0 - t * dz) ** 2 < (b.w * 0.5 + 3) ** 2
  })
  // the target per node: the lowest any line asks for (a node near two lines: the deeper bed)
  const want = new Map<number, number>()
  const orig = (j: number, i: number) => innerH[j * n + i]
  for (const L of [W.river, ...(W.streams ?? [])]) {
    for (let s = 0; s + 1 < L.x.length; s++) {
      const seg = Math.hypot(L.x[s + 1] - L.x[s], L.z[s + 1] - L.z[s]), m = Math.max(1, Math.ceil(seg))
      for (let t = 0; t <= m; t++) {
        const u = t / m, px = L.x[s] + (L.x[s + 1] - L.x[s]) * u, pz = L.z[s] + (L.z[s + 1] - L.z[s]) * u
        if (Math.abs(px) > e || Math.abs(pz) > e) continue
        const py = L.y[s] + (L.y[s + 1] - L.y[s]) * u, hw = L.hw[s] + (L.hw[s + 1] - L.hw[s]) * u, R = hw + 4
        // (a road ACROSS the water here — its ford ramps; a road only beside it keeps its ground)
        const ford = onRoad(px, pz) && !onBridge(px, pz)
        // (the ramp, each bank on its own: the road's ground at the water's edge (hw … hw + 3 m) over the ford's floor,
        //  Δ — taken off in full at the edge and less and less up the road, over Δ / 4 % (8 m at least): ≤ 6 %
        //  more than the road's own grade, met smoothly. 2026-12-08: road 74's ford was a 1.9 m bank in 3 m (27 %); an
        //  18 % ramp to 14 m left a 2 m step where it stopped, on track 65)
        const tx = (L.x[s + 1] - L.x[s]) / (seg || 1), tz = (L.z[s + 1] - L.z[s]) / (seg || 1), floor = py - 0.25
        const dEdge = [0, 0]
        let RF = R
        if (ford) {
          const r0 = Math.ceil((hw + 3) / C), ci = Math.round((px - o) / C), cj = Math.round((pz - o) / C)
          for (let j = Math.max(0, cj - r0); j <= Math.min(n - 1, cj + r0); j++) for (let i = Math.max(0, ci - r0); i <= Math.min(n - 1, ci + r0); i++) {
            const x = o + i * C, z = o + j * C, d = Math.sqrt((x - px) ** 2 + (z - pz) ** 2)
            if (d < hw || d > hw + 3 || !onRoad(x, z) || onBridge(x, z)) continue
            const sd = tx * (z - pz) - tz * (x - px) > 0 ? 1 : 0
            dEdge[sd] = Math.max(dEdge[sd], Math.min(4, orig(j, i) - floor))
          }
          RF = hw + Math.max(8, Math.max(dEdge[0], dEdge[1]) / 0.04)
        }
        const ci = Math.round((px - o) / C), cj = Math.round((pz - o) / C), r = Math.ceil(RF / C)
        for (let j = Math.max(0, cj - r); j <= Math.min(n - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(n - 1, ci + r); i++) {
          const x = o + i * C, z = o + j * C, d = Math.sqrt((x - px) ** 2 + (z - pz) ** 2)
          if (d > RF) continue
          const road = onRoad(x, z) && !onBridge(x, z)
          if (d > R && !road) continue
          const h = orig(j, i)
          if (h - py > 6 && !(road && ford)) continue
          let target = d <= hw ? py - 0.15 - 0.45 * (1 - (d / hw) ** 2) : py - 0.15 + (d - hw) * 0.5
          // (a TRACK through the water with no bridge — the river's nine fords: the road 25 cm under the surface across
          //  the water's width, a car drives through it; off the water, only the ford's ramp — above)
          if (road) {
            if (d > hw && !ford) continue
            if (d <= hw) target = Math.max(target, floor)
            else {
              const D = dEdge[tx * (z - pz) - tz * (x - px) > 0 ? 1 : 0], Lr = Math.max(8, D / 0.04)
              if (D <= 0 || d > hw + Lr) continue
              target = Math.max(floor, h - D * (1 - sm(hw, hw + Lr, d)))
            }
          }
          if (target >= h) continue
          const key = j * n + i, was = want.get(key)
          if (was === undefined || target < was) want.set(key, target)
        }
      }
    }
  }
  let cut = 0
  for (const [key, target] of want) {
    innerH[key] = target
    innerRaw[key] = Math.max(0, Math.min(65535, Math.round((target - g.min) * k)))
    // (the 16-bit grid's own rounding: what's drawn is what the heights say, to a millimetre)
    innerH[key] = innerRaw[key] / k + g.min
    cut++
  }
  return cut
}

/**
 * THE STILL WATER'S OWN GROUND (2026-11-04, the user's screenshots: the valley's lake laid a sheet over the grass and
 * the trees beside its outlet; the desert's river drew its own angular band across the lagoon): a lake's or a pond's
 * disc is flat at its level, so it covered ANY ground below that level within the disc — the low meadow along the
 * river leaving the valley's lake (56–57.9 m by a 58 m lake, reached only down the river's channel), and the river's
 * ribbon lay on the lagoon it runs through. Each still body owns what a flood from its middle reaches over ground below
 * its level, inside its disc — never on along a river's or a stream's channel past its own ellipse where that runs
 * at another level (the ribbon owns that). RG8 on the mask's 4 m grid: R 255 where owned (and a cell round it, so the bilinear edge falls outside the
 * real shore), 0 elsewhere — the lake and the ponds draw only on it, the ribbons only off it; G the depth under that
 * water, 128 + 64 / m (±2 m; 0 off it) — no grass grows on the lagoon's floor (the desert's oasis ran into its shallows).
 */
export function waterOwner(meta: MapMeta, innerH: Float32Array): { tex: Uint8Array; body: Uint8Array } {
  const g = meta.mask, n = g.n, C = g.step, o = g.origin
  const own = new Uint8Array(n * n), level = new Float32Array(n * n).fill(NaN), owner = new Uint8Array(n * n)
  const W = meta.water
  // the ground at a cell: the 2 m grid's node under it (the grids share their origin — every 4 m cell is a node)
  const r2 = Math.round(C / meta.inner.step), n2 = meta.inner.n
  const ground = r2 * (n - 1) === n2 - 1 && meta.inner.origin === o
    ? (i: number, j: number) => innerH[j * r2 * n2 + i * r2]
    : (i: number, j: number) => sampleGrid(innerH, meta.inner, o + i * C, o + j * C)
  // the flowing water's corridors: within its ribbon's reach of every river / stream centre line — and the lowest
  // surface over each cell (a lake goes on into a channel past its ellipse only while the flow there is at its own level
  // — reconcileWater eased it to that at the shore — and stops where it runs lower (an outlet) or higher (a river coming
  // in): the ribbon owns those)
  const corridor = new Uint8Array(n * n), corridorY = new Float32Array(n * n).fill(Infinity)
  const lines: { L: Flow; k: number }[] = [{ L: W.river, k: RIVER_WIDEN }, ...(W.streams ?? []).map((L) => ({ L, k: STREAM_WIDEN }))]
  for (const { L, k } of lines) {
    for (let s = 0; s < L.x.length - 1; s++) {
      const m = Math.max(1, Math.ceil(Math.hypot(L.x[s + 1] - L.x[s], L.z[s + 1] - L.z[s]) / 2))
      const ka = L.wk?.[s] ?? k, kb = L.wk?.[s + 1] ?? k
      for (let t = 0; t <= m; t++) {
        const px = L.x[s] + ((L.x[s + 1] - L.x[s]) * t) / m, pz = L.z[s] + ((L.z[s + 1] - L.z[s]) * t) / m
        const w = L.hw[s] * ka + ((L.hw[s + 1] * kb - L.hw[s] * ka) * t) / m + 2, py = L.y[s] + ((L.y[s + 1] - L.y[s]) * t) / m
        const ci = Math.round((px - o) / C), cj = Math.round((pz - o) / C), r = Math.ceil(w / C)
        for (let j = Math.max(0, cj - r); j <= Math.min(n - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(n - 1, ci + r); i++) {
          if ((o + i * C - px) ** 2 + (o + j * C - pz) ** 2 < w * w) { const kk = j * n + i; corridor[kk] = 1; corridorY[kk] = Math.min(corridorY[kk], py) }
        }
      }
    }
  }
  const bodies = [{ P: W.lake, k: LAKE_DISC }, ...(W.ponds ?? []).map((P) => ({ P, k: 1 }))]
  const stack: number[] = []
  for (const [b, { P, k }] of bodies.entries()) {
    const c = Math.cos(P.rot), s = Math.sin(P.rot), R = Math.max(P.rx, P.rz) * k
    const i0 = Math.max(0, Math.floor((P.cx - R - o) / C)), i1 = Math.min(n - 1, Math.ceil((P.cx + R - o) / C))
    const j0 = Math.max(0, Math.floor((P.cz - R - o) / C)), j1 = Math.min(n - 1, Math.ceil((P.cz + R - o) / C))
    const q = (i: number, j: number) => {
      const dx = o + i * C - P.cx, dz = o + j * C - P.cz
      return Math.hypot((dx * c + dz * s) / P.rx, (-dx * s + dz * c) / P.rz)
    }
    if (i1 < i0 || j1 < j0) continue // (a pond off the grid on an axis: nothing to fill)
    const seen = new Uint8Array((i1 - i0 + 1) * (j1 - j0 + 1)), wn = i1 - i0 + 1
    const ok = (i: number, j: number) => {
      const qq = q(i, j)
      return qq < k && ground(i, j) < P.level && !(corridor[j * n + i] && qq > 1 && Math.abs(corridorY[j * n + i] - P.level) > 0.05)
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (q(i, j) < 0.9 && ground(i, j) < P.level) { seen[(j - j0) * wn + (i - i0)] = 1; stack.push(j * n + i) }
    }
    while (stack.length) {
      const kk = stack.pop()!, i = kk % n, j = (kk / n) | 0
      own[kk] = 255
      level[kk] = P.level
      owner[kk] = b + 1
      for (let d = 0; d < 4; d++) {
        const ii = d === 0 ? i + 1 : d === 1 ? i - 1 : i, jj = d === 2 ? j + 1 : d === 3 ? j - 1 : j
        if (ii < i0 || ii > i1 || jj < j0 || jj > j1) continue
        const sk = (jj - j0) * wn + (ii - i0)
        if (seen[sk]) continue
        seen[sk] = 1
        if (ok(ii, jj)) stack.push(jj * n + ii)
      }
    }
  }
  // B: how near the still water is (1 on it → 0 NEAR m off; a two-pass chamfer distance) — a ribbon takes the still
  // water's look as it comes to it, so the two meet as one water (past it, the outflow's own rapid shows)
  const NEAR = 32, dist = new Float32Array(n * n)
  for (let k = 0; k < n * n; k++) dist[k] = own[k] ? 0 : 1e9
  const D1 = C, D2 = C * Math.SQRT2
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const kk = j * n + i
    dist[kk] = Math.min(dist[kk], dist[kk - 1] + D1, dist[kk - n] + D1, dist[kk - n - 1] + D2, dist[kk - n + 1] + D2)
  }
  for (let j = n - 2; j > 0; j--) for (let i = n - 2; i > 0; i--) {
    const kk = j * n + i
    dist[kk] = Math.min(dist[kk], dist[kk + 1] + D1, dist[kk + n] + D1, dist[kk + n + 1] + D2, dist[kk + n - 1] + D2)
  }
  // A: the river's own water (its half width × 1.2) — a stream that joins it fades out there, never a second layer
  // (alongside its segments only — never past its ends: a creek running on into the river's head faded out over a
  //  disc round the river's first point, before the river was drawn — a pale bar of bed across the water)
  const core = new Uint8Array(n * n), R = W.river
  for (let s = 0; s < R.x.length - 1; s++) {
    const ax = R.x[s], az = R.z[s], vx = R.x[s + 1] - ax, vz = R.z[s + 1] - az, L2 = vx * vx + vz * vz || 1
    const wmax = Math.max(R.hw[s], R.hw[s + 1]) * 1.2
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + vx) - wmax - o) / C)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, ax + vx) + wmax - o) / C))
    const j0 = Math.max(0, Math.floor((Math.min(az, az + vz) - wmax - o) / C)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, az + vz) + wmax - o) / C))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ex = o + i * C - ax, ez = o + j * C - az, t = (ex * vx + ez * vz) / L2
      // (and from 10 m in at its ends — past where its own ribbon has faded in, Water.ts: a stream running on into its
      //  head stays whole over it until it's there, then fades, never leaving a gap or a clear band)
      const lo = s === 0 ? 10 / Math.sqrt(L2) : 0, hi = s === R.x.length - 2 ? 1 - 10 / Math.sqrt(L2) : 1
      if (t < lo || t > hi) continue
      const w = (R.hw[s] + (R.hw[s + 1] - R.hw[s]) * t) * 1.2
      if ((ex - vx * t) ** 2 + (ez - vz * t) ** 2 < w * w) core[j * n + i] = 255
    }
  }
  // R and G — a cell round what's owned: the filtered edge lands on dry ground (drawn nowhere) at a shore, a cell into
  // the channel where the river takes over
  const out = new Uint8Array(n * n * 4), body = new Uint8Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const kk = j * n + i
    out[kk * 4 + 2] = Math.round(255 * Math.max(0, 1 - dist[kk] / NEAR))
    out[kk * 4 + 3] = core[kk]
    let lv = level[kk], ob = owner[kk]
    if (!own[kk] && i > 0 && j > 0 && i < n - 1 && j < n - 1) {
      for (const d of [-1, 1, -n, n, -n - 1, -n + 1, n - 1, n + 1]) if (own[kk + d]) { lv = level[kk + d]; ob = owner[kk + d]; break }
    }
    if (Number.isNaN(lv)) continue
    out[kk * 4] = 255
    out[kk * 4 + 1] = Math.max(0, Math.min(255, Math.round(128 + (lv - ground(i, j)) * 64)))
    body[kk] = ob
  }
  return { tex: out, body }
}

/** The terrain quadtree's min / max heights: per leaf cell (from both grids), then reduced 2 × 2 up the levels. */
export function pyramidOf(meta: MapMeta, innerH: Float32Array, farH: Float32Array, leaf: number): PreparedMap['pyramid'] {
  const farHalf = -meta.far.origin, half = -meta.inner.origin, origin = -farHalf
  const levels = Math.ceil(Math.log2((2 * farHalf) / leaf)), cells = 2 ** levels
  const mn = new Float32Array(cells * cells).fill(1e9), mx = new Float32Array(cells * cells).fill(-1e9)
  const put = (x: number, z: number, h: number) => {
    const i = Math.floor((x - origin) / leaf), j = Math.floor((z - origin) / leaf)
    // a sample on a cell edge belongs to both cells
    for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) {
      const ii = di === 0 ? i : Math.floor((x - origin - 0.01) / leaf), jj = dj === 0 ? j : Math.floor((z - origin - 0.01) / leaf)
      if (ii < 0 || jj < 0 || ii >= cells || jj >= cells) continue
      const k = jj * cells + ii
      if (h < mn[k]) mn[k] = h
      if (h > mx[k]) mx[k] = h
    }
  }
  for (const [h, g] of [[farH, meta.far], [innerH, meta.inner]] as const) {
    const n = g.n
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(g.origin + i * g.step, g.origin + j * g.step, h[j * n + i])
  }
  // cells with no sample (smaller than the far grid's 16 m, outside the box): their surroundings
  const e = half - meta.inner.step
  const height = (x: number, z: number) => (x > -e && x < e && z > -e && z < e ? sampleGrid(innerH, meta.inner, x, z) : sampleGrid(farH, meta.far, x, z))
  for (let k = 0; k < mn.length; k++) if (mn[k] > mx[k]) { const x = origin + ((k % cells) + 0.5) * leaf, z = origin + (Math.floor(k / cells) + 0.5) * leaf; mn[k] = mx[k] = height(x, z) }
  const minH = [mn], maxH = [mx]
  for (let l = 1; l <= levels; l++) {
    const c = cells >> l, pmn = minH[l - 1], pmx = maxH[l - 1], pc = c * 2
    const a = new Float32Array(c * c), b = new Float32Array(c * c)
    for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) {
      const k0 = 2 * j * pc + 2 * i
      a[j * c + i] = Math.min(pmn[k0], pmn[k0 + 1], pmn[k0 + pc], pmn[k0 + pc + 1])
      b[j * c + i] = Math.max(pmx[k0], pmx[k0 + 1], pmx[k0 + pc], pmx[k0 + pc + 1])
    }
    minH.push(a); maxH.push(b)
  }
  return { leaf, levels, minH, maxH }
}

/** Smooth value noise, 0 … 1 (a hash on the integer lattice, eased between). */
function vn2(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
  const hsh = (i: number, j: number) => { let q = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296 }
  return (hsh(xi, zi) * (1 - u) + hsh(xi + 1, zi) * u) * (1 - v) + (hsh(xi, zi + 1) * (1 - u) + hsh(xi + 1, zi + 1) * u) * v
}
/** √(a² + b²) — Math.hypot is several times slower in V8 (the load's hot loops). */
const hyp = (a: number, b: number) => Math.sqrt(a * a + b * b)
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/**
 * THE LOWLANDS RE-SCULPTED (2026-11-12, the user after playing it: "the outer map's valley must be re-sculpted to
 * look beautiful like Genshin — the outer hills are okay though"): between its hills the outland was one smooth
 * plain. Now, as the map loads (the samples themselves, before anything is derived — as the courts and the vales):
 *   ROLLING GROUND   hillocks and dips ~110 m across, ±10 m, stronger in some country than other — no dead-flat mile.
 *   MESAS            flat-topped, 28–80 m high and 120–360 m across, over half with a second tier of 22–58 m, their outline ragged, their sides a
 *                    cliff 26 m deep in plan (to ~56°: the ground paints them rock, the crags hang on them, the top
 *                    is meadow): the plain becomes ROOMS, each with a wall to look at and a top to climb to.
 *   TERRACES         in some country the slopes go in STEPS of 9 m — flat treads, short risers — the hillsides of
 *                    the references.
 * Only where it's VALLEY: below ~380 m (gone by 480: the hills stay), where the broad slope is gentle; never within
 * 14 m of a road's centre (the bed and what it reads), eased in over the next 30; clear of the box (300 m), the
 * lakes, the places, the bridges and the land's edge. A spike-limiter after (as the banks'): nothing bends over
 * ~10 m. ?sculpt=0: the file's own lowlands (the A/B).
 */
export function sculptLowlands(meta: MapMeta, raw: Uint16Array): number {
  const O = meta.outland, g = meta.far, n = g.n, lines = O?.trails?.lines
  if (!O || meta.id !== 'valley') return 0
  const half = -meta.inner.origin, play = Math.max(half, -g.origin - 2048), kq = g.range / 65535, st = g.step
  if (play <= half + 100) return 0
  const src = raw.slice(), Hs = (i: number, j: number) => src[j * n + i] * kq + g.min
  // the roads' distance, to 46 m
  const rd = new Map<number, number>(), RR = 46
  for (const L of lines ?? []) for (let k = 0; k + 1 < L.length; k++) {
    const ax = L[k][0], az = L[k][1], dx = L[k + 1][0] - ax, dz = L[k + 1][1] - az, l2 = dx * dx + dz * dz || 1e-9
    const i0 = Math.max(1, Math.floor((Math.min(ax, ax + dx) - RR - g.origin) / st)), i1 = Math.min(n - 2, Math.ceil((Math.max(ax, ax + dx) + RR - g.origin) / st))
    const j0 = Math.max(1, Math.floor((Math.min(az, az + dz) - RR - g.origin) / st)), j1 = Math.min(n - 2, Math.ceil((Math.max(az, az + dz) + RR - g.origin) / st))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * st, z = g.origin + j * st, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - t * dx, z - az - t * dz)
      if (d > RR) continue
      const q = j * n + i, o = rd.get(q)
      if (o === undefined || d < o) rd.set(q, d)
    }
  }
  const roadNear = roadFinder(meta), keep = outlandKeep(meta, 30)
  // (what's kept, in 256 m cells — a vertex asks its own cell's few)
  const kh = new Map<number, [number, number, number][]>()
  for (const k of keep) { const m = Math.ceil((k[2] + 60) / 256); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const q = (Math.floor(k[0] / 256) + i) * 4096 + Math.floor(k[1] / 256) + j; const l = kh.get(q); if (l) l.push(k); else kh.set(q, [k]) } }
  // THE PLATEAUS: a jittered 480 m grid, six in ten cells
  // (2026-11-12, the same night — "not just roads: Genshin-like LANDSCAPES, not a plain place": the plateaus are MESAS
  //  now — 28–80 m of cliff, 120–360 m across — and over half carry a SECOND tier, 22–58 m more, set back on the first:
  //  a hill of stacked cliffs and ledges. A cliff's depth in plan grows with its height, so no cell bends past ~65°.)
  type Plat = { x: number; z: number; R: number; top: number; side: number; ca: number; sa: number; el: number; x2: number; z2: number; R2: number; top2: number; side2: number }
  const plats = new Map<number, Plat[]>()
  for (let gz = -play; gz < play; gz += 400) for (let gx = -play; gx < play; gx += 400) {
    let s = (Math.imul(Math.round(gx) + 0x51f1, 73856093) ^ Math.imul(Math.round(gz) + 0x2e35, 19349663) ^ 0x7a11) >>> 0
    const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
    if (rnd() > 0.82) continue
    for (let t = 0; t < 8; t++) {
      const x = gx + 50 + rnd() * 300, z = gz + 50 + rnd() * 300, R = 60 + rnd() * 120, Hp = 28 + rnd() * 52, an = rnd() * 3.1416, el = 0.72 + rnd() * 0.56, side = Math.max(26, Hp / 1.6)
      const m = Math.max(Math.abs(x), Math.abs(z))
      if (m > play - 320 || (Math.abs(x) < half + 330 && Math.abs(z) < half + 330)) continue
      const i = Math.round((x - g.origin) / st), j = Math.round((z - g.origin) / st), hc = Hs(i, j)
      if (hc > 420 || Math.hypot(Hs(i + 6, j) - Hs(i - 6, j), Hs(i, j + 6) - Hs(i, j - 6)) / (12 * st) > 0.22) continue
      if (roadNear(x, z, R * 1.4 + side + 55) || keep.some(([kx, kz, kr]) => (x - kx) ** 2 + (z - kz) ** 2 < (kr + R * 1.4 + side + 30) ** 2)) continue
      const two = rnd() < 0.56, H2 = 22 + rnd() * 36, oa = rnd() * 6.2832, od = rnd() * R * 0.25
      const p: Plat = { x, z, R, top: hc + Hp, side, ca: Math.cos(an), sa: Math.sin(an), el, x2: x + Math.cos(oa) * od, z2: z + Math.sin(oa) * od, R2: two ? R * (0.4 + rnd() * 0.2) : 0, top2: hc + Hp + H2, side2: Math.max(24, H2 / 1.6) }
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = (Math.floor(x / 256) + a) * 4096 + Math.floor(z / 256) + b; const l = plats.get(q); if (l) l.push(p); else plats.set(q, [p]) }
      break
    }
  }
  const moved: number[] = []
  const lo = Math.max(8, Math.floor((-play + 130 - g.origin) / st)), hi = Math.min(n - 9, Math.ceil((play - 130 - g.origin) / st))
  for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) {
    const x = g.origin + i * st, z = g.origin + j * st, m = Math.max(Math.abs(x), Math.abs(z))
    if (m < half + 150) { if (Math.abs(x) < half + 150 && Math.abs(z) < half + 150 && x < half) { i = Math.max(i, Math.floor((half + 150 - g.origin) / st) - 1) } continue }
    const q = j * n + i, h = Hs(i, j)
    let w = 1 - sm(380, 480, h)
    if (w <= 0) continue
    w *= 1 - sm(0.26, 0.44, Math.hypot(Hs(i + 5, j) - Hs(i - 5, j), Hs(i, j + 5) - Hs(i, j - 5)) / (10 * st))
    if (w <= 0.01) continue
    const d = rd.get(q)
    // (the rolls up to the road's shoulder — 2026-12-18, the user: "the roads are on flat terrain, not the side of a bumpy
    //  hill": a 14 m flat band each side, eased over 30 m more, held every road in a level strip; now 10 m, eased over 20 —
    //  6 m let the rolls tilt a bed the 8 m grid can't hold level: trackdrive SET=outland)
    if (d !== undefined) { if (d < 10) continue; w *= sm(10, 30, d) }
    w *= sm(half + 150, half + 320, m) * (1 - sm(play - 280, play - 140, m))
    for (const [kx, kz, kr] of kh.get(Math.floor(x / 256) * 4096 + Math.floor(z / 256)) ?? []) { w *= sm(kr, kr + 55, Math.hypot(x - kx, z - kz)); if (w <= 0.01) break }
    if (w <= 0.01) continue
    // the rolling ground
    const country = sm(0.3, 0.62, vn2(x / 900 + 3.1, z / 900 - 7.7))
    let nh = h + ((vn2(x / 110 + 1.7, z / 110 + 4.2) * 0.62 + vn2(x / 47 - 8.1, z / 47 + 2.9) * 0.38) - 0.5) * 2 * 10 * (0.4 + 0.6 * country)
    // the plateaus
    let onPlat = 0
    for (const p of plats.get(Math.floor(x / 256) * 4096 + Math.floor(z / 256)) ?? []) {
      const lx = (x - p.x) * p.ca + (z - p.z) * p.sa, lz = -(x - p.x) * p.sa + (z - p.z) * p.ca
      const dd = Math.hypot(lx / p.el, lz * p.el) + (vn2(x / 38 + p.x, z / 38 - p.z) - 0.5) * 26
      const k = 1 - sm(p.R, p.R + p.side, dd)
      if (k <= 0) continue
      const top = p.top + (vn2(x / 60 + 9, z / 60 - 3) - 0.5) * 2.4
      if (top > nh) nh += (top - nh) * k
      onPlat = Math.max(onPlat, k)
      if (p.R2 > 0) {
        const k2 = 1 - sm(p.R2, p.R2 + p.side2, Math.hypot(x - p.x2, z - p.z2) + (vn2(x / 31 - p.z, z / 31 + p.x) - 0.5) * 18)
        if (k2 > 0 && p.top2 > nh) nh += (p.top2 + (vn2(x / 50 - 2, z / 50 + 6) - 0.5) * 2 - nh) * k2
      }
    }
    // the terraces
    const tk = sm(0.5, 0.62, vn2(x / 700 - 4.4, z / 700 + 9.2)) * (1 - onPlat)
    if (tk > 0) { const S = 9, t = nh / S, f = t - Math.floor(t); nh += ((Math.floor(t) + sm(0.7, 1, f)) * S + S * 0.3 - nh) * tk }
    const out = h + (nh - h) * w
    if (Math.abs(out - h) < 0.02) continue
    raw[q] = Math.max(0, Math.min(65535, Math.round((out - g.min) / kq)))
    moved.push(q)
  }
  // (no spikes: a sample over 5 m off its four neighbours' mean brought to 5 m of it — two passes)
  for (let pass = 0; pass < 3; pass++) for (const q of moved) {
    const h = raw[q] * kq, m4 = (raw[q - 1] + raw[q + 1] + raw[q - n] + raw[q + n]) * 0.25 * kq, ex = h - m4
    if (Math.abs(ex) > 5) raw[q] = Math.max(0, Math.round((h - (ex - Math.sign(ex) * 5)) / kq))
  }
  return moved.length
}

/**
 * THE ROADS' BANKS EASED (2026-11-12, docs/NEXT_outland.md §4 — "the roads' deep cut banks keep their teeth inside
 * the 15 m walls.mjs keeps round each road"): walls.mjs left every sample within 15 m of a road as it was and came
 * to full strength only 31 m out, so a ledge road's cut bank — a cliff over the road — kept its spikes right where
 * it's looked at. Here, as the map loads: each sample 11.5–31 m from a road's centre line (never nearer: the bed
 * ±3.3 m reads samples up to 8 m off it — those are untouched, the road is the road the bot drove) that stands more
 * than 5 m off the mean of its four neighbours — a spike or a pit; a plane, however steep, stands 0 off — is brought
 * to 5 m of it; three passes, at full strength from 16 m. ~1 100 samples move. The box, the lakes' reach and the
 * bridges' ends (40 m) are left alone. ?banks=0: as the file has them.
 */
export function easeBanks(meta: MapMeta, raw: Uint16Array): number {
  const O = meta.outland, g = meta.far, n = g.n, lines = O?.trails?.lines
  if (!O || !lines?.length || meta.id !== 'valley') return 0
  const half = -meta.inner.origin, kq = g.range / 65535, st = g.step, R = 31
  const dist = new Map<number, number>()
  for (const L of lines) for (let k = 0; k + 1 < L.length; k++) {
    const ax = L[k][0], az = L[k][1], dx = L[k + 1][0] - ax, dz = L[k + 1][1] - az, l2 = dx * dx + dz * dz || 1e-9
    const i0 = Math.max(1, Math.floor((Math.min(ax, ax + dx) - R - g.origin) / st)), i1 = Math.min(n - 2, Math.ceil((Math.max(ax, ax + dx) + R - g.origin) / st))
    const j0 = Math.max(1, Math.floor((Math.min(az, az + dz) - R - g.origin) / st)), j1 = Math.min(n - 2, Math.ceil((Math.max(az, az + dz) + R - g.origin) / st))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * st, z = g.origin + j * st, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - t * dx, z - az - t * dz)
      if (d > R) continue
      const q = j * n + i, o = dist.get(q)
      if (o === undefined || d < o) dist.set(q, d)
    }
  }
  const off: [number, number, number][] = [
    ...(meta.bridges ?? []).flatMap((b) => [[b.x0, b.z0, 40], [b.x1, b.z1, 40]] as [number, number, number][]),
    ...(O.lakes ?? []).map((L) => [L.x, L.z, L.r + 20] as [number, number, number]),
  ]
  const cells: [number, number][] = []
  for (const [q, d] of dist) {
    if (d < 11.5) continue
    const x = g.origin + (q % n) * st, z = g.origin + Math.floor(q / n) * st
    if ((Math.abs(x) < half + 24 && Math.abs(z) < half + 24) || off.some(([ox, oz, r]) => (x - ox) ** 2 + (z - oz) ** 2 < r * r)) continue
    cells.push([q, Math.min(1, (d - 11.5) / 4.5)])
  }
  let moved = 0
  for (let pass = 0; pass < 3; pass++) for (const [q, w] of cells) {
    const h = raw[q] * kq, m4 = (raw[q - 1] + raw[q + 1] + raw[q - n] + raw[q + n]) * 0.25 * kq, ex = h - m4
    if (Math.abs(ex) <= 5) continue
    raw[q] = Math.max(0, Math.round((h - (ex - Math.sign(ex) * 5) * w) / kq))
    if (pass === 0) moved++
  }
  return moved
}

/**
 * THE ROADS MEET THE TRACKS (2026-11-12, docs/NEXT_outland.md §4 — "the box's own tracks end where its texture ends:
 * one stops ~20 m short of an outland road"): an outland road that BEGINS on the box's edge (wilds.py starts it there)
 * and finds no track of the box under its end — the track it was meant to carry on runs by a few tens of metres inside
 * — is carried on INTO the box until it meets one: along its own line, or up to 90° either side of it, whichever
 * reaches a track soonest (120 m at most; the track's distance from trail.bin, 0–8 m in 0–255). The points go on the
 * road's line itself, so the ground paints it, the grass keeps off it and the route finder joins the two.
 */
function joinRoads(meta: MapMeta, trail: Uint8Array, farRaw: Uint16Array): void {
  const fg = meta.far, fh = (x: number, z: number) => farRaw[Math.max(0, Math.min(fg.n - 1, Math.round((z - fg.origin) / fg.step))) * fg.n + Math.max(0, Math.min(fg.n - 1, Math.round((x - fg.origin) / fg.step)))] * (fg.range / 65535) + fg.min
  const lines = meta.outland?.trails?.lines, g = meta.inner, n = g.n, half = -g.origin
  if (!lines || trail.length !== n * n) return
  const dist = (x: number, z: number) => { const i = Math.round((x - g.origin) / g.step), j = Math.round((z - g.origin) / g.step); return i < 0 || j < 0 || i >= n || j >= n ? 8 : (trail[j * n + i] / 255) * 8 }
  for (const L of lines) for (const end of [0, 1]) {
    if (L.length < 4) continue
    const e = end ? L[L.length - 1] : L[0], q = end ? L[L.length - 3] : L[2]
    if (Math.abs(Math.max(Math.abs(e[0]), Math.abs(e[1])) - half) > 4) continue
    const dl = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, a0 = Math.atan2(e[1] - q[1], e[0] - q[0])
    let best: { a: number; s: number; c: number } | null = null
    // (out to a right angle: a road that runs ALONG the box's edge at its end — the one at (2048, −256) — turns in to the
    //  track beside it; a turn costs: the nearest reach, each radian of turn counted as 12 m)
    for (const da of [0, 0.26, -0.26, 0.52, -0.52, 0.79, -0.79, 1.05, -1.05, 1.31, -1.31, 1.57, -1.57]) {
      const dx = Math.cos(a0 + da), dz = Math.sin(a0 + da)
      for (let sd = 2; sd <= 120; sd += 2) {
        const x = e[0] + dx * sd, z = e[1] + dz * sd
        if (Math.max(Math.abs(x), Math.abs(z)) > half) break
        if (dist(x, z) < 1.2) { if (!best || sd + Math.abs(da) * 12 < best.c) best = { a: a0 + da, s: sd, c: sd + Math.abs(da) * 12 }; break }
      }
    }
    if (!best || dl < 0.1 || best.s < 7) continue   // (none within reach — or it's on one already)
    const add: [number, number][] = []
    for (let sd = 8; sd < best.s + 4; sd += 8) add.push([e[0] + Math.cos(best.a) * Math.min(sd, best.s + 2), e[1] + Math.sin(best.a) * Math.min(sd, best.s + 2)])
    if (end) L.push(...add); else L.unshift(...add.reverse())
  }
  // … AND EACH OTHER: a road of the outland that ends 7–30 m short of another (a T-junction wilds.py left open: the
  // one at (2048, −256) stopped 14 m from the road it meets — about twenty of them) is carried on to that road's
  // nearest point. Not at a gorge bridge's end (the two roads there are joined by its deck).
  const br = (meta.bridges ?? []).flatMap((b) => [[b.x0, b.z0], [b.x1, b.z1]])
  const adds: [number, number, [number, number][]][] = []
  lines.forEach((L, li) => {
    for (const end of [0, 1]) {
      if (L.length < 3) continue
      const e = end ? L[L.length - 1] : L[0]
      if (br.some(([bx, bz]) => (bx - e[0]) ** 2 + (bz - e[1]) ** 2 < 40 * 40)) continue
      let best: [number, number] | null = null, bd = 30 * 30
      lines.forEach((o, oi) => { if (oi !== li) for (const q of o) { const d = (q[0] - e[0]) ** 2 + (q[1] - e[1]) ** 2; if (d < bd) { bd = d; best = q } } })
      if (!best || bd < 7 * 7) continue
      const d = Math.sqrt(bd), b2 = best as [number, number], pts: [number, number][] = []
      // (not down a bank: two roads a few metres apart at different heights — one ran 23 m from another across a 74 % drop)
      if (Math.abs(fh(e[0], e[1]) - fh(b2[0], b2[1])) / d > 0.22) continue
      for (let sd = 8; sd < d - 2; sd += 8) pts.push([e[0] + ((b2[0] - e[0]) * sd) / d, e[1] + ((b2[1] - e[1]) * sd) / d])
      pts.push([b2[0], b2[1]])
      adds.push([li, end, pts])
    }
  })
  for (const [li, end, pts] of adds) { if (end) lines[li].push(...pts); else lines[li].unshift(...pts.reverse()) }
}

/**
 * THE OUTLAND'S ROCK (2026-11-17, the user: "the plain flat ground — no small hills, no hill roads, no big bumps, no
 * ROCKY TEXTURE"): the valley's rock is on its hills — bare caps on the knolls' tops, ledges on their shoulders
 * (terrain.py: ROCKTEX, the trekking hills, the rises' bare patches) — where the outland's was only on the big faces'
 * slope, and a first try (patches from a noise) put grey stains on the flats. From the final heights (8 m): a CAP where
 * the ground stands over its surroundings (24 m and 64 m rings — the knolls' tops, the crests), a LEDGE on a shoulder
 * steep enough (~16–27°), both broken by slow noise into ragged pieces; none on a road's bed (eased in 9 → 16 m), up
 * on the big hills (their slope paints them) or past the land's edge. R8 on the world grid: 0 … 1.
 */
export function outlandRock(meta: MapMeta, farH: Float32Array, terraceOn = false): Uint8Array {
  const g = meta.far, n = g.n, st = g.step, out = new Uint8Array(n * n)
  const O = meta.outland
  if (!O || meta.id !== 'valley') return out
  const half = -meta.inner.origin, play = Math.max(half, -g.origin - 2048)
  if (play <= half + 100) return out
  const rd = roadDistances(meta, g, 16), H = (i: number, j: number) => farH[j * n + i]
  const OFF3 = [3, -3, 3 * n, -3 * n, 2 + 2 * n, -2 + 2 * n, 2 - 2 * n, -2 - 2 * n], OFF8 = [8, -8, 8 * n, -8 * n, 6 + 6 * n, -6 + 6 * n, 6 - 6 * n, -6 - 6 * n]
  const lo = Math.max(7, Math.floor((-play - g.origin) / st)), hi = Math.min(n - 8, Math.ceil((play - g.origin) / st))
  for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) {
    const x = g.origin + i * st, z = g.origin + j * st, m = Math.max(Math.abs(x), Math.abs(z))
    if (m < half - 300 || m > play - 60) continue
    const h = H(i, j)
    if (h > 700) continue
    // (the rings' samples by their index offsets — the same 8 directions, 3 and 8 samples out)
    const q0 = j * n + i
    let r3 = 0, r6 = 0
    for (let o = 0; o < 8; o++) { r3 += farH[q0 + OFF3[o]]; r6 += farH[q0 + OFF8[o]] }
    const rise = h - (r3 + r6) / 16, sl = hyp(H(i + 1, j) - H(i - 1, j), H(i, j + 1) - H(i, j - 1)) / (2 * st)
    // (neither a cap nor a ledge can come of it: no noise asked — most of the land; 0.7 s → ~0.15 s at load)
    // (a TERRACE: its risers rock, its treads grass, by the slope alone — lakeland.ts; blended out over its reach's edge)
    const tk = Math.max(terraceOn ? terraceK(x, z) : 0, techK(x, z).k), tr = tk > 0 ? sm(0.9, 1.25, sl) * tk : 0   // (rock on the steep breaks only, ~42° and over — 2026-12-17: from 32° the districts' masses came out grey all over)
    if (tk >= 1 || (rise + 1.5 <= ROCK_RISE && sl <= 0.26)) { if (tr > 0.004) out[q0] = Math.round(tr * 255); continue }
    const cap = sm(ROCK_RISE, ROCK_RISE + 3.5, rise + (vn2(x / 19 + 3.3, z / 19 - 8.1) - 0.5) * 3)
    const ledge = sm(0.26, 0.5, sl) * sm(0.38, 0.62, vn2(x / 33 - 5.2, z / 33 + 2.7)) * (1 - sm(0.9, 1.3, sl))
    // (broken: grass pockets and gaps through a cap ~10–25 m across — one smooth grey dome read as a pond of concrete)
    const brk = sm(0.24, 0.5, vn2(x / 13 + 2.2, z / 13 - 6.6) * 0.55 + vn2(x / 29 - 1.4, z / 29 + 3.8) * 0.45)
    let v = Math.max(cap * brk, ledge) * sm(0.2, 0.45, vn2(x / 61 + 9.4, z / 61 + 1.1) + 0.3)
    v *= 1 - 0.85 * lakeBasin(x, z, 0).k   // (the lake country: a few rocky knolls, not a grey plate on each — lakeland.ts)
    const d = rd.get(j * n + i)
    if (d !== undefined) v *= sm(9, 16, d)
    v *= sm(half - 300, half - 80, m) * (1 - sm(play - 200, play - 60, m)) * (1 - sm(560, 700, h))
    v = v * (1 - tk) + tr
    if (v > 0.004) out[j * n + i] = Math.round(Math.min(1, v) * 255)
  }
  return out
}
/** THE OUTLAND'S OUTCROPS' ROCK (ocrop.ts — 2026-12-08): B (the knolls' caps) joined by the rock the paint lays by the
 *  slope (Terrain.ts: steep 0.1 … 0.24 — 25° … 40°; none on the cliffs past ~45°, which keep their strata) — there the
 *  ground is painted rock already, nothing shows but the outcrops; then where they mustn't rise — the roads, the places
 *  and the landmarks, the strips, the sunk courts and the vales, the lakes — B held at OCROP_LO, eased in over 14 m;
 *  by the roads and the narrow ways lower, to 0.2 — under the paint's bare rock (2026-12-08: the user's frame, a
 *  track across a flat grey sheet): the way runs through the ground's own, the outcrops rise past it. The valley's rockOutcrops keeps the same. */
/** THE LEDGES' SHORE (ocrop.ts LEDGES — the user: "a lift from the water"): a site with a lake has the ground between
 *  its road and the water raised to the road's own height (its nearest point's, less 0.3 m) — the beach gone, the rock
 *  rising out of the water to the road's ledge; then the benches step it (ocrop.ts). The water's own cells kept. */
function ledgeBake(meta: MapMeta, raw: Uint16Array): void {
  const g = meta.far, n = g.n, q = g.range / 65535
  const H = (x: number, z: number) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x - g.origin) / g.step)), fz = Math.min(n - 1.001, Math.max(0, (z - g.origin) / g.step))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i
    return ((raw[k] * (1 - u) + raw[k + 1] * u) * (1 - v) + (raw[k + n] * (1 - u) + raw[k + n + 1] * u) * v) * q + g.min
  }
  for (const S of LEDGES) {
    if (!S.lake) continue
    const [lx, lz, level] = S.lake
    const i0 = Math.max(0, Math.floor((S.x - S.r - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((S.x + S.r - g.origin) / g.step))
    const j0 = Math.max(0, Math.floor((S.z - S.r - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((S.z + S.r - g.origin) / g.step))
    const set: [number, number][] = []
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * g.step, z = g.origin + j * g.step, k = j * n + i, h = raw[k] * q + g.min
      if (h < level - 0.2) continue
      // (the nearest point of the site's roads)
      let rd = 1e9, px = 0, pz = 0
      for (const [ax, az, bx, bz] of S.seg) {
        const ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)))
        const d = Math.hypot(x - ax - ux * t, z - az - uz * t)
        if (d < rd) { rd = d; px = ax + ux * t; pz = az + uz * t }
      }
      const tx = lx - px, tz = lz - pz, tl = Math.hypot(tx, tz)
      if ((x - px) * tx + (z - pz) * tz <= 0 || rd < 5) continue   // (the land side of the road, and the road, as they are)
      // (… and the water's side of the shelf road as it was: raised by 8 m cells there, the waterline came out stepped)
      if (S.way !== undefined && WAYS[S.way]) {
        const P = WAYS[S.way].pts
        let cb = 1e9, cd = 0, cl = 0
        for (let c = 1; c < P.length; c++) {
          const ax = P[c - 1][0], az = P[c - 1][1], ux = P[c][0] - ax, uz = P[c][1] - az, ll = ux * ux + uz * uz
          const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / ll)), dd = Math.hypot(x - ax - ux * t, z - az - uz * t)
          if (dd < cb) { cb = dd; cd = (ux * (z - az) - uz * (x - ax)) / Math.sqrt(ll); cl = P[c - 1][3] + (P[c][3] - P[c - 1][3]) * t }
        }
        if (cd * cl < 0) continue
      }
      const r = Math.hypot(x - S.x, z - S.z), wd = 1 - Math.min(1, Math.max(0, (r - S.r * 0.7) / (S.r * 0.3)))
      const want = H(px, pz) - 0.3, w = wd * Math.min(1, (rd - 5) / 6)
      if (want > h && w > 0 && tl > 0) set.push([k, h + (want - h) * w])
    }
    for (const [k, y] of set) raw[k] = Math.max(0, Math.min(65535, Math.round((y - g.min) / q)))
  }
}
/** THE LEDGES' ROCK (ocrop.ts LEDGES): a site's ground over its base the paint's bare rock — the world grid's B — by
 *  its weights (the site's, its roads clear); the beach under the base as it was. */
function ledgeRock(meta: MapMeta, farH: Float32Array, rock: Uint8Array, ways = true): void {
  const g = meta.far, n = g.n
  for (const S of LEDGES) {
    const i0 = Math.max(0, Math.floor((S.x - S.r - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((S.x + S.r - g.origin) / g.step))
    const j0 = Math.max(0, Math.floor((S.z - S.r - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((S.z + S.r - g.origin) / g.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * g.step, z = g.origin + j * g.step, L = ledgeW(x, z), k = j * n + i
      if (L.site < 0) continue
      const w = Math.min(1, L.disc * 1.4) * L.road * Math.max(0, Math.min(1, (farH[k] - S.base + 0.6) / 1.2))
      rock[k] = Math.max(rock[k], Math.round(255 * w))
    }
  }
  // (a rocky way the rock's too — "that road should have a rocky texture"; and so no tree stands on it — its own box
  //  only, never the whole grid)
  for (const W of ways ? WAYS : []) {
    if (!W.rock) continue
    // (a technical district's LANE — narrow, ±2.2 m: its cut slips between the 8 m grid's points, the paint came out in
    //  patches and the grass and the trees stood on it; every point within 5.2 m of its line instead)
    if (W.walls) {
      for (let k = 1; k < W.pts.length; k++) {
        const [ax, az] = W.pts[k - 1], [bx, bz] = W.pts[k], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - 6 - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + 6 - g.origin) / g.step))
        const j0 = Math.max(0, Math.floor((Math.min(az, bz) - 6 - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + 6 - g.origin) / g.step))
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = g.origin + i * g.step, z = g.origin + j * g.step, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2))
          if (Math.hypot(x - ax - ex * t, z - az - ez * t) < 5.2) rock[j * n + i] = 255
        }
      }
      continue
    }
    const xs = W.pts.map((q) => q[0]), zs = W.pts.map((q) => q[1])
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - 14 - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((Math.max(...xs) + 14 - g.origin) / g.step))
    const j0 = Math.max(0, Math.floor((Math.min(...zs) - 14 - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((Math.max(...zs) + 14 - g.origin) / g.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = ledgeCut(g.origin + i * g.step, g.origin + j * g.step, farH[j * n + i])
      if (c.w > 0.45 && W === WAYS[wayOf(c.k)]) rock[j * n + i] = 255   // (its road, its lip and the steep of its sides — not the ease back to the land)
    }
  }
}
export function outcropRock(meta: MapMeta, farH: Float32Array, rock: Uint8Array, vales: { x: number; z: number; r: number }[], courts: { x: number; z: number }[]): void {
  const g = meta.far, n = g.n, st = g.step, lo = Math.round(OCROP_LO * 255)
  // (by a way: under the outland paint's lowest bare rock — OBARE_T 0.45 less its noise's 0.225)
  const WAY = 51
  const pts: [number, number, number][] = []
  const half = -meta.inner.origin
  for (const L of meta.landmarks ?? []) if (Math.max(Math.abs(L.x), Math.abs(L.z)) > half - 400) pts.push([L.x, L.z, (L.r || 10) + 8])
  // (the World Tree's: its roots' ring alone — past them its own ROCK FIELD, below)
  for (const p of meta.outland?.places ?? []) pts.push([p.x, p.z, p.kind === 'worldtree' ? worldTreeHold(p) : (p.r || 20) + 8])
  pts.push(...stripKeep(8))
  const wtrees = (meta.outland?.places ?? []).filter((p) => p.kind === 'worldtree')
  for (const v of vales) pts.push([v.x, v.z, v.r + 30])
  for (const c of courts) pts.push([c.x, c.z, 40])
  for (const L of meta.outland?.lakes ?? []) { const x1 = L.x1 ?? L.x, z1 = L.z1 ?? L.z; for (let t = 0; t <= 1.0001; t += 0.125) pts.push([L.x + (x1 - L.x) * t, L.z + (z1 - L.z) * t, L.r + 20]) }
  // (the narrow ways apart: by them the rock is let down further — WAY, under the paint's bare rock)
  const ways: [number, number, number][] = []
  // (every 4 m along them: their points lie up to tens of metres apart; 13 m — the 8 m grid read bilinear reaches ~11 m
  //  past a texel held)
  for (const line of meta.paths?.lines ?? []) for (let i = 0; i < line.length; i++) {
    const [x, z] = line[i]
    ways.push([x, z, 13])
    if (i + 1 < line.length) { const [x1, z1] = line[i + 1], l = hyp(x1 - x, z1 - z); for (let t = 4; t < l; t += 4) ways.push([x + ((x1 - x) * t) / l, z + ((z1 - z) * t) / l, 13]) }
  }
  const cell = new Map<number, [number, number, number][]>(), wcell = new Map<number, [number, number, number][]>()
  for (const [list, cm] of [[pts, cell], [ways, wcell]] as const) for (const p of list) {
    const m = Math.ceil((p[2] + 14) / 64)
    for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const q = (Math.floor(p[0] / 64) + i) * 8192 + Math.floor(p[1] / 64) + j; const l = cm.get(q); if (l) l.push(p); else cm.set(q, [p]) }
  }
  const H = (i: number, j: number) => farH[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))]
  const O = meta.outland, playO = Math.max(half, -g.origin - 2048)
  if (!O || meta.id !== 'valley' || playO <= half + 100) return
  const rd = roadDistances(meta, g, 16)
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const q = j * n + i, x = g.origin + i * st, z = g.origin + j * st, m = Math.max(Math.abs(x), Math.abs(z))
    if (m < half - 300 || m > playO - 60) continue
    // (the slope's rock: 1 − N.y as the paint reads it; past ~45° a cliff)
    const sl = hyp(H(i + 1, j) - H(i - 1, j), H(i, j + 1) - H(i, j - 1)) / (2 * st), steep = 1 - 1 / Math.sqrt(1 + sl * sl)
    // (none in a technical district — its own rule, outlandRock: rock on the steep breaks alone, ~42° and over — 2026-12-17)
    const sr = sm(0.1, 0.24, steep) * (1 - sm(0.26, 0.36, steep)) * sm(half - 300, half - 80, m) * (1 - techK(x, z).k)
    let b = Math.max(rock[q], Math.round(sr * 255))
    // THE WORLD TREE'S ROCK FIELD (2026-12-10 — the user: "it feels empty there … a lot of rock near the World Tree"):
    // past its roots, out to ~470 m, the ground broken by bare rock in patches 10–40 m across (the knolls' caps'
    // noise), denser toward its foot — the outcrops rise there (ocrop.ts) and the paint shows the rock; the road to it
    // kept clear below as every road
    for (const p of wtrees) {
      const d = hyp(x - p.x, z - p.z), in0 = worldTreeHold(p)
      if (d < in0 || d > 480) continue
      const ring = sm(in0, in0 + 40, d) * (1 - sm(400, 480, d)) * (0.75 + 0.25 * (1 - sm(in0 + 40, 420, d)))
      const patch = sm(0.5, 0.66, vn2(x / 31 + 4.4, z / 31 - 2.9) * 0.6 + vn2(x / 12 - 7.1, z / 12 + 5.3) * 0.4)
      b = Math.max(b, Math.round(Math.min(1, patch * ring * 1.05) * 255))
    }
    if (b <= WAY) { rock[q] = b; continue }
    const ck = Math.floor(x / 64) * 8192 + Math.floor(z / 64)
    // (the places: held at OCROP_LO — their ground flat, its paint as it was)
    if (b > lo) {
      let k = 1
      for (const [px, pz, pr] of cell.get(ck) ?? []) { k *= sm(pr, pr + 14, hyp(x - px, z - pz)); if (k <= 0) break }
      if (k < 1) b = lo + (b - lo) * Math.max(0, k)
    }
    // (the roads and the narrow ways: let down to WAY — no flat bare rock beside a way, the outcrops rising past it)
    let kw = 1
    const d = rd.get(q)
    if (d !== undefined) kw *= sm(9, 16, d)
    for (const [px, pz, pr] of wcell.get(ck) ?? []) { kw *= sm(pr, pr + 14, hyp(x - px, z - pz)); if (kw <= 0) break }
    rock[q] = Math.round(kw < 1 ? WAY + (b - WAY) * Math.max(0, kw) : b)
  }
}
/** How far round the World Tree its ground is held as it is (m): its roots (56 m × its scale) and a margin. */
export function worldTreeHold(p: { h?: number }): number { return 56 * ((p.h ?? 150) / 150) + 28 }
/** RG normals (normalsOf) + B the outland's rock → RGBA8. */
function withRock(nrg: Uint8Array, rock: Uint8Array, dry?: Uint8Array): Uint8Array {
  const n = rock.length, out = new Uint8Array(n * 4)
  for (let k = 0; k < n; k++) { out[k * 4] = nrg[k * 2]; out[k * 4 + 1] = nrg[k * 2 + 1]; out[k * 4 + 2] = rock[k]; out[k * 4 + 3] = dry ? dry[k] : 255 }   // (A: the outland's dryness — outlandDryness)
  return out
}
/** How far over its surroundings (m — outlandRock's rings) the ground stands before its top is bare rock. */
export const ROCK_RISE = 1.8

/**
 * THE KNOLLS (2026-11-17, the user: "the main issue was the plain flat ground — no small hills, no hill roads, no big
 * bumps, no rocky texture: what we had was flat places and some huge hills"). Measured on the low ground (under
 * 520 m): the valley is rolling — 37 % of it 10–20° slopes, ~12 small hill tops (4 m over a 60 m ring) per 1 000
 * samples; the outland 17 % and 1.7 — plains, then the big hills' faces (28 % over 35°). As the map loads: a SMALL HILL
 * in most cells of a jittered 88 m grid where the ground is low and not a big hill's face (≤ ~22° over ±60 m) — 6–30 m high, 100–300 m across (mostly 10–20° flanks, the valley's rolling), oval,
 * its outline ragged, one side steeper (the steep side takes the rock paint, the outcrops stand on its top: Rocks.ts),
 * close ones run together into ridges. A road crossing one climbs it: such a knoll is broad and low (≤ 12 % grade), the
 * road goes up and over — the hill roads. Clear of the box (320 m), the places, the lakes, the bridges and the land's
 * edge; nothing over 45 m added anywhere. ?knolls=0: none (the A/B).
 */
export function sculptKnolls(meta: MapMeta, raw: Uint16Array): number {
  const O = meta.outland, g = meta.far, n = g.n
  if (!O || meta.id !== 'valley') return 0
  const half = -meta.inner.origin, play = Math.max(half, -g.origin - 2048), kq = g.range / 65535, st = g.step
  if (play <= half + 100) return 0
  const src = raw.slice(), Hs = (i: number, j: number) => src[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))] * kq + g.min
  const Hw = (x: number, z: number) => Hs(Math.round((x - g.origin) / st), Math.round((z - g.origin) / st))
  const roadNear = roadFinder(meta), keep = outlandKeep(meta, 20)
  type Knoll = { x: number; z: number; R: number; H: number; ca: number; sa: number; el: number; sk: number; seed: number }
  const all: Knoll[] = [], KG = 88
  let count = 0
  // (BY THE WARDENS — meta.outland.knollCells / knollsAt, scripts/oth/handbake.mjs: the cells whose knoll can reach the
  //  ground the Wardens' recorded plan stands on take the decision the load made before the hand-bake — those knolls,
  //  as they were; the plan's pieces stand on them. Not today's road rule: it would take a 30 m knoll from under a
  //  town — the roads over these are the grading's, gradeOutlandRoads; what that moves, the pieces move with:
  //  wardenRec.ts, the ground each stood on)
  const pinCells = new Set((O.knollCells ?? []).map(([x, z]) => `${x},${z}`))
  for (const [x, z, R, H, ca, sa, el, sk, seed] of O.knollsAt ?? []) { all.push({ x, z, R, H, ca, sa, el, sk, seed }); count++ }
  for (let gz = -play; gz < play; gz += KG) for (let gx = -play; gx < play; gx += KG) {
    if (pinCells.has(`${gx},${gz}`)) continue
    let s = (Math.imul(Math.round(gx) + 0x3c6e, 73856093) ^ Math.imul(Math.round(gz) - 0x1f2b, 19349663) ^ 0x5eed) >>> 0
    const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
    // (some country is hillier than other — a slow noise; most cells hold one)
    const country = sm(0.2, 0.55, vn2(gx / 1100 + 4.4, gz / 1100 - 1.7))
    if (rnd() > 0.55 + 0.45 * country) continue
    const x = gx + rnd() * KG, z = gz + rnd() * KG, m = Math.max(Math.abs(x), Math.abs(z))
    if (m > play - 260 || (Math.abs(x) < half + 320 && Math.abs(z) < half + 320)) continue
    const y = Hw(x, z)
    if (y > 520) continue
    // (on gentle ground: the broad slope over ±60 m — a knoll isn't set on a big hill's face)
    if (hyp(Hw(x + 60, z) - Hw(x - 60, z), Hw(x, z + 60) - Hw(x, z - 60)) / 120 > 0.4) continue
    let R = 50 + rnd() * 100, H = 6 + Math.pow(rnd(), 1.3) * 24 * (0.6 + 0.4 * country)
    if (keep.some(([kx, kz, kr]) => (x - kx) ** 2 + (z - kz) ** 2 < (kr + R) ** 2)) continue
    // (a road over it: broad and low — the road climbs it at ≤ ~12 %)
    // (the valley's knolls are rolling: flanks mostly 10–20°, few over 35° — a knoll's height at most 0.28 × its radius)
    H = Math.min(H, 0.28 * R)
    // (its reach: R × (1 + 0.1 skew) + 0.15 R of ragged edge — 1.35 R; 2026-12-08: 1.15 R left a knoll's full foot on
    //  roads just past it — roadgrade.mjs: 220 of the outland roads' 450 pitches over 22 %)
    if (roadNear(x, z, R * 1.4 + 8)) {
      // (… and none over a road that already climbs: its 12 % on top of the hill's own grade — 2026-12-08, the outland
      //  hand-baked: a knoll on a 25 % pitch of road 18, trackdrive.mjs SET=outland stalled on its crest)
      if (hyp(Hw(x + 40, z) - Hw(x - 40, z), Hw(x, z + 40) - Hw(x, z - 40)) / 80 > 0.12) continue
      // (and its flank gentle: 0.1 R gave 15 % + the ragged edge's own + the land's — 220 pitches over 22 %; 0.05 R)
      R = Math.max(R, 80); H = Math.min(H, 0.05 * R)
    }
    const an = rnd() * Math.PI, k: Knoll = { x, z, R, H, ca: Math.cos(an), sa: Math.sin(an), el: 0.7 + rnd() * 0.6, sk: 0.25 + rnd() * 0.5, seed: rnd() * 100 }
    all.push(k)
    count++
  }
  if (!count) return 0
  // (each knoll walks only the samples under it — its box: ~3 M visits for the whole outland, not every sample asking
  //  every knoll of its cell: 0.9 s → ~0.15 s at load, the same hills)
  const i0 = Math.max(2, Math.floor((-play + 200 - g.origin) / st)), i1 = Math.min(n - 3, Math.ceil((play - 200 - g.origin) / st)), W = i1 - i0 + 1
  const sum = new Float32Array(W * W), top = new Float32Array(W * W)
  for (const k of all) {
    const B = 1.3 * k.R * Math.max(k.el, 1 / k.el)
    const a0 = Math.max(i0, Math.floor((k.x - B - g.origin) / st)), a1 = Math.min(i1, Math.ceil((k.x + B - g.origin) / st))
    const b0 = Math.max(i0, Math.floor((k.z - B - g.origin) / st)), b1 = Math.min(i1, Math.ceil((k.z + B - g.origin) / st))
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
      const x = g.origin + i * st, z = g.origin + j * st
      const dx = x - k.x, dz = z - k.z, lx = dx * k.ca + dz * k.sa, lz = -dx * k.sa + dz * k.ca
      const d0 = hyp(lx / k.el, lz * k.el)
      if (d0 > 1.3 * k.R) continue
      // (oval, ragged; one side steeper — the profile pushed toward the knoll's lee)
      const dd = d0 + (vn2(x / 41 + k.seed, z / 41 - k.seed) - 0.5) * 0.3 * k.R
      const t = dd / (k.R * (1 + k.sk * Math.sign(lx) * 0.2))
      if (t >= 1) continue
      const h = k.H * (1 - sm(0, 1, t)), q = (j - i0) * W + (i - i0)
      sum[q] += h; if (h > top[q]) top[q] = h
    }
  }
  let moved = 0
  for (let j = i0; j <= i1; j++) for (let i = i0; i <= i1; i++) {
    const q = (j - i0) * W + (i - i0)
    let add = sum[q]
    if (add <= 0.02) continue
    // (close ones run together: their sum, but never more than the tallest + a half — and 45 m at most)
    add = Math.min(45, Math.min(add, top[q] * 1.5))
    // (faded in from the box's rim and out at the land's edge)
    const x = g.origin + i * st, z = g.origin + j * st, m = Math.max(Math.abs(x), Math.abs(z))
    add *= sm(half + 320, half + 480, m) * (1 - sm(play - 260, play - 200, m))
    if (add <= 0.02) continue
    raw[j * n + i] = Math.max(0, Math.min(65535, Math.round((Hs(i, j) + add - g.min) / kq)))
    moved++
  }
  return moved
}

/**
 * THE OUTLAND'S SMALL SHAPES (2026-11-17, the user: "some places look boring — make them look like the main valley"):
 * the box's ground is a 2 m grid, eroded — its open fields measured 59 cm (rms) of bumps and dips against the ground
 * round them (6–8.5 m out); the outland's 8 m grid, 37: smooth swells, a lawn. As the map loads (the samples
 * themselves — the drawn ground, its normals, the grass and the wheels all read one shape): hummocks and dips ~10–17 m
 * across (the shortest the 8 m grid holds), ±1.6 m at most, stronger in some country than other. Kept off the roads (to 10 m, eased in to 30), the
 * places, the lakes, the bridges, the box (its rim's 150 m — eased in over 170) and the land's edge; faded on the steep
 * faces (they have their own breaks). ?orough=0: as the file has it.
 */
export function roughenOutland(meta: MapMeta, raw: Uint16Array): number {
  const O = meta.outland, g = meta.far, n = g.n
  if (!O || meta.id !== 'valley') return 0
  const half = -meta.inner.origin, play = Math.max(half, -g.origin - 2048), kq = g.range / 65535, st = g.step
  if (play <= half + 100) return 0
  const src = raw.slice(), Hs = (i: number, j: number) => src[j * n + i] * kq + g.min
  const rd = roadDistances(meta, g, 30), keep = outlandKeep(meta, 0)
  const kh = new Map<number, [number, number, number][]>()
  for (const k of keep) { const m = Math.ceil((k[2] + 60) / 256); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const q = (Math.floor(k[0] / 256) + i) * 4096 + Math.floor(k[1] / 256) + j; const l = kh.get(q); if (l) l.push(k); else kh.set(q, [k]) } }
  let moved = 0
  const lo = Math.max(2, Math.floor((-play + 130 - g.origin) / st)), hi = Math.min(n - 3, Math.ceil((play - 130 - g.origin) / st))
  for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) {
    const x = g.origin + i * st, z = g.origin + j * st, m = Math.max(Math.abs(x), Math.abs(z))
    if (m < half + 150) continue
    let w = sm(half + 150, half + 320, m) * (1 - sm(play - 280, play - 140, m))
    const d = rd.get(j * n + i)
    if (d !== undefined) { if (d < 10) continue; w *= sm(10, 30, d) }
    w *= 1 - sm(0.45, 0.85, hyp(Hs(i + 1, j) - Hs(i - 1, j), Hs(i, j + 1) - Hs(i, j - 1)) / (2 * st))
    if (w <= 0.01) continue
    for (const [kx, kz, kr] of kh.get(Math.floor(x / 256) * 4096 + Math.floor(z / 256)) ?? []) { w *= sm(kr - 40, kr, hyp(x - kx, z - kz)); if (w <= 0.01) break }
    if (w <= 0.01) continue
    const country = 0.55 + 0.9 * sm(0.25, 0.7, vn2(x / 640 - 2.3, z / 640 + 5.9))
    const b = (vn2(x / 17 + 5.1, z / 17 - 2.3) * 0.55 + vn2(x / 10.5 - 7.7, z / 10.5 + 1.9) * 0.45 - 0.5) * 2 * ROUGH_A * country * w
    if (Math.abs(b) < 0.02) continue
    raw[j * n + i] = Math.max(0, Math.min(65535, Math.round((Hs(i, j) + b - g.min) / kq)))
    moved++
  }
  return moved
}
/** The outland's bumps' height (m, at most — roughenOutland): measured to give its fields the valley's relief. */
export const ROUGH_A = 1.6

/** Fetch a map's files and compute all of the above (the worker's job; also usable in place). */
/** Each grid sample within R m of an outland road's centre line → that distance (m). */
function roadDistances(meta: MapMeta, g: Grid, R: number): Map<number, number> {
  const rd = new Map<number, number>(), n = g.n, st = g.step
  for (const L of meta.outland?.trails?.lines ?? []) for (let k = 0; k + 1 < L.length; k++) {
    const ax = L[k][0], az = L[k][1], dx = L[k + 1][0] - ax, dz = L[k + 1][1] - az, l2 = dx * dx + dz * dz || 1e-9
    const i0 = Math.max(1, Math.floor((Math.min(ax, ax + dx) - R - g.origin) / st)), i1 = Math.min(n - 2, Math.ceil((Math.max(ax, ax + dx) + R - g.origin) / st))
    const j0 = Math.max(1, Math.floor((Math.min(az, az + dz) - R - g.origin) / st)), j1 = Math.min(n - 2, Math.ceil((Math.max(az, az + dz) + R - g.origin) / st))
    if (i0 > i1 || j0 > j1) continue
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * st, z = g.origin + j * st, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - t * dx, z - az - t * dz)
      if (d > R) continue
      const q = j * n + i, o = rd.get(q)
      if (o === undefined || d < o) rd.set(q, d)
    }
  }
  return rd
}

/**
 * THE HILLS' ROCK SCULPTED (2026-11-13, the look, round 3 — the user: "on the hills we have box-like rocks — remove
 * them; instead the actual terrain sculpted, with the rock texture"): wherever the ground is steep (from ~27°, whole by
 * ~40°) its samples are stepped into STRATA — level-ish ledges and steep risers following the contours, the steps'
 * height and their line wandering with slow noise (no two bands alike), a rough knobbly break on top — so a hillside
 * reads as cliffs in bands with shelves between, in the ground itself: the drawn land, its normals, the shadows, the
 * physics and the grass all read one shape (Rocks.ts no longer hangs crag blocks or outcrops there). The box's 2 m grid
 * takes ~7 m steps, the world's 8 m grid ~20 m ones. Kept off (and eased in from): the box's tracks (24 m … 44 m), the
 * roads (18 … 40 m), the water (30 … 60 m), the places, the bridges, the lakes, the land's edge; faded to nothing at the
 * seam between the two grids (each its own sampling of one function there). A spike limiter after. ?cliffs=0: off.
 */
export function sculptCliffs(meta: MapMeta, raw: Uint16Array, g: Grid, inner: boolean, fields: PreparedMap['fields']): number {
  const n = g.n, st = g.step, kq = g.range / 65535, half = -meta.inner.origin
  const play = meta.id === 'valley' ? Math.max(half, -meta.far.origin - 2048) : half
  const src = raw.slice(), Hs = (i: number, j: number) => src[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))] * kq + g.min
  const rd = roadDistances(meta, g, 40)
  const keep = [
    ...(meta.outland ? outlandKeep(meta, 0) : []),
    ...(meta.landmarks ?? []).map((l) => [l.x, l.z, l.r + 40] as [number, number, number]),
  ]
  const kh = new Map<number, [number, number, number][]>()
  for (const k of keep) { const m = Math.ceil((k[2] + 60) / 256); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const q = (Math.floor(k[0] / 256) + i) * 4096 + Math.floor(k[1] / 256) + j; const l = kh.get(q); if (l) l.push(k); else kh.set(q, [k]) } }
  const d = inner ? 3 : 2                                          // (the slope over ±6 m / ±16 m)
  // (the world's 8 m grid can't carry a sharp step: its risers came out a regular sawtooth — there the bands are bigger,
  //  softer, wander more, and stand at half strength; the box's 2 m grid takes the crisper ones)
  const S0 = inner ? 8 : 34, SV = inner ? 4 : 16, WAV = inner ? 60 : 110, KN = inner ? 1.4 : 5, KS = inner ? 17 : 60, R0 = inner ? 0.42 : 0.15, AMP = inner ? 0.8 : 0.5
  const moved: number[] = []
  for (let j = d; j < n - d; j++) for (let i = d; i < n - d; i++) {
    const x = g.origin + i * st, z = g.origin + j * st, m = Math.max(Math.abs(x), Math.abs(z))
    if (!inner && m < half - 200) continue   // (the world's grid under the box: never drawn there)
    const s = Math.hypot(Hs(i + d, j) - Hs(i - d, j), Hs(i, j + d) - Hs(i, j - d)) / (2 * d * st)
    let w = sm(0.5, 0.85, s)
    if (w <= 0.01) continue
    // (the seam between the grids: nothing within ±60 m of the box's edge, eased in over 120 m more on each side)
    w *= inner ? 1 - sm(half - 180, half - 60, m) : sm(half + 60, half + 180, m) * (1 - sm(play - 200, play - 80, m))
    if (w <= 0.01) continue
    const q = j * n + i
    const r = rd.get(q)
    if (r !== undefined) { if (r < 18) continue; w *= sm(18, 40, r) }
    if (inner) {
      const fi = Math.round((x + half) / 4), fj = Math.round((z + half) / 4), fn = fields.n
      if (fi >= 0 && fj >= 0 && fi < fn && fj < fn) { const k = fj * fn + fi; w *= sm(24, 44, fields.track[k]) * sm(30, 60, fields.river[k]) }
    }
    for (const [kx, kz, kr] of kh.get(Math.floor(x / 256) * 4096 + Math.floor(z / 256)) ?? []) { w *= sm(kr, kr + 40, Math.hypot(x - kx, z - kz)); if (w <= 0.01) break }
    if (w <= 0.01) continue
    const h = Hs(i, j)
    // the strata: a ledge then a riser in every step of S m, the line of the bands wandering
    const S = S0 + SV * vn2(x / 260 + 4.1, z / 260 - 2.3), o = (vn2(x / WAV - 1.7, z / WAV + 6.2) - 0.5) * S * 0.9
    const t = (h + o) / S, f = t - Math.floor(t)
    const terr = (Math.floor(t) + sm(R0, 0.97, f) + 0.47 - (0.97 - R0) * 0.5) * S - o   // (+ the step's mean offset: the ground keeps its height on average)
    // (and a rough, knobbly break over it: the rock's own lumps)
    const knob = (vn2(x / KS + 9.3, z / KS - 3.7) - 0.5) * 2 * KN
    const out = h + (terr - h) * w * AMP + knob * w
    if (Math.abs(out - h) < 0.02) continue
    raw[q] = Math.max(0, Math.min(65535, Math.round((out - g.min) / kq)))
    moved.push(q)
  }
  // (no spikes: a sample over L m off its four neighbours' mean brought to L m of it — three passes)
  const lim = inner ? 3 : 7
  for (let pass = 0; pass < 3; pass++) for (const q of moved) {
    const h = raw[q] * kq, m4 = (raw[q - 1] + raw[q + 1] + raw[q - n] + raw[q + n]) * 0.25 * kq, ex = h - m4
    if (Math.abs(ex) > lim) raw[q] = Math.max(0, Math.round((h - (ex - Math.sign(ex) * lim)) / kq))
  }
  return moved.length
}

/**
 * THE BANKS' CREASES SOFTENED (2026-11-13 — the user: "a lot of places has this issue, repeated pattern … repeated
 * mmmm shapes"): the box's 2 m grid carries the tracks' cut and fill banks (and many a knoll's step) as ONE-SAMPLE
 * creases — 3–6 m of rise between two samples. Drawn on the grid (its quads split along alternating diagonals) and lit
 * from normals off the same grid, a crease that runs across the grid at an angle came out a staircase of facets: a
 * regular "m m m" down the length of every bank (not the paint — `?tcut=relief` left it as it was). Where a sample (or
 * one of the 3 × 3 round it) stands off its 8 neighbours' mean by 0.35 m (whole by 0.9 m — a crease: a plane, however
 * steep, is 0) its height is eased toward the 5 × 5 binomial mean (σ ≈ 2 m), twice, ≤ 2.5 m: each crease spread over
 * ~3 samples, the bank a slope with a rounded lip and foot, its line no longer on the grid. Kept off the tracks' beds (eased in from hw + 1 to hw + 6 m —
 * their crown and edges as graded), the water (12 … 30 m: the shores waterOwner reads) and the places (r … r + 12 m).
 * The land, its normals, shadows, physics and grass all read the eased shape. Not the desert (its dunes' crests are its
 * look). `?soften=0`: off.
 */
export function softenCreases(meta: MapMeta, raw: Uint16Array, g: Grid, fields: PreparedMap['fields']): number {
  const n = g.n, kq = g.range / 65535, st = g.step, half = -meta.inner.origin, hw = meta.trails.hw
  // THE CREASE: how far a sample stands off the mean of its 8 neighbours (m) — a plane, however steep, is 0; a 45° bank's
  // lip and foot ~0.75 m, a 60° one's ~1.3; the fields' bumps and the gentle hills' roughness under ~0.3
  // (… spread to the 3 × 3 round each: the samples either side of the line move with it — only where there is one)
  const cmax = new Float32Array(n * n), k8 = kq / 8, C0 = 0.35 / kq * 8
  for (let j = 3; j < n - 3; j++) {
    const r = j * n
    for (let i = 3; i < n - 3; i++) {
      const q = r + i
      const e = Math.abs(raw[q] * 8 - (raw[q - 1] + raw[q + 1] + raw[q - n] + raw[q + n] + raw[q - n - 1] + raw[q - n + 1] + raw[q + n - 1] + raw[q + n + 1]))
      if (e < C0) continue
      const c = e * k8
      for (let b = -n; b <= n; b += n) { if (cmax[q + b - 1] < c) cmax[q + b - 1] = c; if (cmax[q + b] < c) cmax[q + b] = c; if (cmax[q + b + 1] < c) cmax[q + b + 1] = c }
    }
  }
  const places = (meta.landmarks ?? []).map((l) => [l.x, l.z, l.r] as [number, number, number])
  const ph = new Map<number, [number, number, number][]>()
  for (const p of places) { const m = Math.ceil((p[2] + 12) / 128); for (let b = -m; b <= m; b++) for (let a = -m; a <= m; a++) { const k = (Math.floor(p[0] / 128) + a) * 4096 + Math.floor(p[1] / 128) + b; const l = ph.get(k); if (l) l.push(p); else ph.set(k, [p]) } }
  const w = cmax   // (in place: each sample's weight replaces its crease once read)
  const idx: number[] = []
  for (let j = 3; j < n - 3; j++) for (let i = 3; i < n - 3; i++) {
    const q = j * n + i, c = cmax[q]
    if (c < 0.35) { cmax[q] = 0; continue }
    let k = sm(0.35, 0.9, c)
    const x = g.origin + i * st, z = g.origin + j * st
    const fi = Math.round((x + half) / 4), fj = Math.round((z + half) / 4), fn = fields.n
    if (fi >= 0 && fj >= 0 && fi < fn && fj < fn) { const f = fj * fn + fi; k *= sm(hw + 1, hw + 6, fields.track[f]) * sm(12, 30, fields.river[f]) }
    if (k <= 0.01) continue
    for (const [px, pz, pr] of ph.get(Math.floor(x / 128) * 4096 + Math.floor(z / 128)) ?? []) { k *= sm(pr, pr + 12, Math.hypot(x - px, z - pz)); if (k <= 0.01) break }
    if (k <= 0.01) continue
    w[q] = k
    idx.push(q)
  }
  // (two passes of the 5 × 5 binomial — 1 4 6 4 1 each way — over the samples that move, each pass reading the one
  //  before: computed aside, then written back; in place, no copy of the grid)
  const m = idx.length, orig = new Uint16Array(m), tmp = new Float32Array(m)
  for (let k = 0; k < m; k++) orig[k] = raw[idx[k]]
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < m; k++) {
      const q = idx[k]
      let sum = 0
      for (let b = -2, wb = 1; b <= 2; b++, wb = b === 0 ? 6 : b === 2 ? 1 : 4) { const r = q + b * n; sum += wb * (raw[r - 2] + 4 * raw[r - 1] + 6 * raw[r] + 4 * raw[r + 1] + raw[r + 2]) }
      tmp[k] = raw[q] + (sum / 256 - raw[q]) * w[q]
    }
    for (let k = 0; k < m; k++) raw[idx[k]] = Math.round(tmp[k])
  }
  // (never more than 2.5 m off: a cliff's lip rounded, not cut back — the great cliff's legs and berms keep their shape)
  const lim = 2.5 / kq
  for (let k = 0; k < m; k++) raw[idx[k]] = Math.round(Math.max(orig[k] - lim, Math.min(orig[k] + lim, raw[idx[k]])))
  return m
}

/**
 * THE STREAM ROADS' STONE WALLS THINNED (2026-11-13 — the user, of the big pale boulders shoulder to shoulder along
 * the uphill side of the stream roads: "reduce this kind of rocks, i need those rocks but not too much, instead use
 * the rock texture"): of scenery.mjs's 729 stones (1.1–6.6 m) about one in five stands — the big ones a little
 * likelier — picked by a hash of where each is (the same every load; `wallStoneKept`, which Rocks.ts asks too); where
 * one is gone the bank is ROCK in the mask instead: a ragged patch a little wider than the stone, so the ground there
 * takes the rock's paint and relief, and no grass or tree. `?walls=1`: every stone, no patches (the A/B).
 */
export function wallStoneKept(x: number, z: number, size: number): boolean {
  const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return h - Math.floor(h) < 0.15 + 0.08 * sm(3.5, 5.5, size)
}
export function wallsToRock(meta: MapMeta, mask: Uint8Array): number {
  const M = meta.mask, n = M.n, st = M.step
  let k = 0
  for (const [x, z, size] of meta.scenery?.boulders ?? []) {
    if (wallStoneKept(x, z, size)) continue
    const R = 0.55 * size + 1.2, reach = R + 3
    const i0 = Math.max(0, Math.floor((x - reach - M.origin) / st)), i1 = Math.min(n - 1, Math.ceil((x + reach - M.origin) / st))
    const j0 = Math.max(0, Math.floor((z - reach - M.origin) / st)), j1 = Math.min(n - 1, Math.ceil((z + reach - M.origin) / st))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = M.origin + i * st, pz = M.origin + j * st
      // (ragged: the patch's edge pushed in and out by a hash a texel — the mask's bilinear read rounds it off)
      const hh = Math.sin(px * 3.17 + pz * 7.31) * 9137.13, jit = (hh - Math.floor(hh) - 0.5) * 2.2
      const v = Math.round(255 * (1 - sm(R * 0.45, R + 1.5, Math.hypot(px - x, pz - z) + jit)))
      const q = (j * n + i) * 4
      if (v > mask[q]) mask[q] = v
    }
    k++
  }
  return k
}

/**
 * THE HIGH PEAKS MADE JAGGED (2026-11-13, the look, round 6 — the user's frames: the far mountains are ROCK — arêtes,
 * teeth, gullies — where ours were smooth pale cones): the world's grid above ~560 m (whole by ~840 m) takes a
 * RIDGED noise at three scales (~420, ~150 and ~60 m: the ridge lines, their teeth, the break) — up to +85 m on a
 * ridge, −45 m in a gully between; the cliffs' strata are cut into it after. Kept off the roads (18 … 60 m), the
 * outland's places, the landmarks and the box. The land, its normals, its shadows and its physics are one shape.
 * ?peaks=0: off.
 */
export function sculptPeaks(meta: MapMeta, raw: Uint16Array, g: Grid): number {
  const n = g.n, st = g.step, kq = g.range / 65535, half = -meta.inner.origin
  const rd = roadDistances(meta, g, 60)
  // (a bare summit — a `peak` with no deck — is sculpted to within 25 m of its top: the keep-off's 140 m left every
  //  named mountain its smooth cone, the very thing this is for)
  const bare = (meta.outland?.places ?? []).filter((q) => q.kind === 'peak' && !q.deck)
  const keep = [...(meta.outland ? outlandKeep(meta, 0) : []).filter(([kx, kz]) => !bare.some((q) => q.x === kx && q.z === kz)), ...bare.map((q) => [q.x, q.z, 25] as [number, number, number]),
    ...(meta.landmarks ?? []).map((l) => [l.x, l.z, l.r + 60] as [number, number, number])]
  const ridge = (x: number, z: number) => { const v = 1 - Math.abs(2 * vn2(x, z) - 1); return v * v }
  let moved = 0
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const q = j * n + i, h = raw[q] * kq + g.min
    if (h < 560) continue
    const x = g.origin + i * st, z = g.origin + j * st
    if (Math.max(Math.abs(x), Math.abs(z)) < half + 200) continue
    let w = sm(560, 840, h)   // (a trace from the tree line's top, whole on the high rock)
    const r = rd.get(q)
    if (r !== undefined) { if (r < 18) continue; w *= sm(18, 60, r) }
    // (a squared test first, a metre wide of the edge — the far discs skipped without a Math.hypot: ~200 M of them were
    //  most of a second of the load; inside it, as ever — the same heights to the bit, checked)
    for (const [kx, kz, kr] of keep) { const dx = x - kx, dz = z - kz; if (dx * dx + dz * dz > (kr + 81) * (kr + 81)) continue; const d = Math.hypot(dx, dz); if (d < kr + 80) { w *= sm(kr, kr + 80, d); if (w <= 0.01) break } }
    if (w <= 0.01) continue
    const jag = 0.6 * ridge(x / 420 + 3.7, z / 420 - 8.1) + 0.3 * ridge(x / 150 - 5.2, z / 150 + 1.9) + 0.1 * ridge(x / 60 + 0.4, z / 60 + 7.3)
    const out = h + (jag - 0.35) * (130 + 60 * sm(840, 1100, h)) * w
    raw[q] = Math.max(0, Math.min(65535, Math.round((out - g.min) / kq)))
    moved++
  }
  return moved
}

/** THE MAP SHRUNK TO THE VALLEY (2026-11-28 — docs/PLAN_explore.md §1, the user: "we only need a small portion of the
 *  map now"): the box alone is played. The landmarks beyond it, and the outland's places, roads and off-road rounds,
 *  dropped from the map's list; its peaks, snow and lakes kept — the hills seen round the valley. Everything built out
 *  there keys on `MapData.play` (the box's half now), and the paths and the roads' field are worked out for the box. */
export function shrinkToValley(meta: MapMeta): void {
  const half = -meta.inner.origin
  if (meta.landmarks) meta.landmarks = meta.landmarks.filter((l) => Math.abs(l.x) < half && Math.abs(l.z) < half)
  if (meta.outland) meta.outland = { ...meta.outland, play: half, places: [], trails: undefined, zones: [], stages: [], meadows: [] }
}

export async function prepareMap(base: string, leaf: number, onProgress?: (f: number) => void, o: Partial<PrepOptions> & { cache?: boolean; ready?: boolean; file?: ArrayBuffer | null; bake?: (k: KeptPrep) => void } = {}): Promise<PreparedMap> {
  // SHIPPED PREPARED (ready.ts — the build's own answer to all of the below), when it's the default that's asked
  if (o.ready) {
    try { return await fromReady(base, leaf, o.file ?? null, onProgress) } catch (e) { console.warn('the prepared map: not read — made here', e) }
  }
  const useKept = o.cache !== false && typeof indexedDB !== 'undefined'
  if (useKept) warmKept()
  const metaText = await (await fetch(`${base}/meta.json`)).text()
  const techB = o.tech === false ? [] : await techBakes(base)   // (the technical districts, sculpted in Blender — technical.ts)
  setTechPonds(techB.flatMap((b) => b.ponds ?? []))   // (their hollows' ponds: the lake country's water — lakeland.lakeZone)
  const meta = JSON.parse(metaText) as MapMeta
  // (no BRIDGE in GREYWATER MARSH — its floor laid flat under one, 2026-12-17: a deck left 210 m up, its hangers a striped
  //  curtain in the fog; the marsh is driven through)
  if (o.wet !== false && meta.bridges) meta.bridges = meta.bridges.filter((b) => marshK((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) < 0.3)
  // (the valley alone when it's asked for — ?outland=0 (MapData.outlandOn); the terrain's own shaping of the outland's
  //  ground runs as ever below, from the meta as it was: the hills round the valley look as they did)
  const whole = o.whole === true || meta.id !== 'valley'
  // (NOTHING LEFT STANDING IN THE SEA — 2026-12-18, the user: "lot of place gone under, but the building and the bridge and
  //  lot of things still there": the places, the bridges and the hidden spots whose ground went under — 19 of the
  //  Wardens' sites, Eastern Fuel, a bridge — taken off the map; their pieces in World.ts. seaDist: the coast as cut)
  if (o.sea !== false && whole) {
    const dry = (x: number, z: number, r = 0) => seaDist(x, z) < -12 - r
    if (meta.bridges) meta.bridges = meta.bridges.filter((b) => dry(b.x0, b.z0) && dry(b.x1, b.z1) && dry((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2))
    if (meta.landmarks) meta.landmarks = meta.landmarks.filter((l) => dry(l.x, l.z))
    if (meta.outland?.places) meta.outland.places = meta.outland.places.filter((p) => dry(p.x, p.z))
    if (meta.hidden) meta.hidden = meta.hidden.filter((h) => dry(h.x, h.z))
  }
  const shaped = whole ? meta : structuredClone(meta)
  if (!whole) shrinkToValley(meta)
  let done = 0
  const get = async (f: string) => {
    const b = await fetchGrid(base, f)   // (the packed .pk — pack.ts: a quarter of the download)
    onProgress?.((++done / 5) * 0.7)
    return b
  }
  let [h, f, m, t, u] = await Promise.all([get('height.bin'), get('far.bin'), get('mask.bin'), get('trail.bin'), meta.mud ? get('mud.bin') : Promise.resolve(new ArrayBuffer(0))])
  const innerRaw = new Uint16Array(h), farRaw = new Uint16Array(f)
  // (each step's time, ms — PreparedMap.ms: the load's own account, World's timings show it)
  const ms: Record<string, number> = {}
  let tl = performance.now()
  const lap = (k: string) => { const t2 = performance.now(); ms[k] = Math.round(t2 - tl); tl = t2 }
  lap('fetch')
  // THE PREPARATION KEPT (prepCache.ts): this code, these files, these options — what came out last time, the quick
  // parts made again from it
  const key = useKept ? keyOf([base, String(leaf), JSON.stringify({ ...o, cache: undefined }), `ways:${o.ways === false ? 0 : `${WAYS.length}.${WAYS_SHAPE}`}`, `rocks:2`, `rr:${meta.trailsRerouted ?? 0}.${metaText.length}`, `lakes:${LAKES_SHAPE}.${o.sea === false ? 0 : 1}.${o.terraces === true ? 1 : 0}.${o.tech === false ? 0 : TECH_SHAPE}`, metaText, h, f, m, t, u, ...techB.map((b) => b.lift.buffer as ArrayBuffer)]) : ''   // (?ways=0 its own preparation)
  const was = useKept ? await kept(base, key) : null
  lap('kept')
  if (was) return fromKept(was, leaf, ms, lap, onProgress)
  if (o.sea !== false && whole) seaCut(meta, farRaw)   // (THE SEA — lakeland.ts: the very first shaping; the roads into it cut before they're joined)
  // (THE ROADS RE-ROUTED — scripts/oth/reroute.mjs, 2026-12-18: the valley's tracks' raster made from the new lines, the
  //  old roads' beds smoothed away; the new ones graded below, at the roads' grading)
  if (o.reroute !== false && meta.trailsRerouted && meta.trailsOrig) { t = trailRaster(meta).buffer as ArrayBuffer; eraseOldBeds(meta, innerRaw, farRaw) }
  joinRoads(shaped, new Uint8Array(t), farRaw)   // (first: the joined ends are ROAD to everything after — the sculpt keeps off them)
  if (o.beds !== false && whole) tarnsOf(meta, farRaw)   // (the falls' tarns: lakes before anything keeps off the lakes)
  lap('joinRoads')
  if (o.wet !== false) lakeLowland(meta, innerRaw, farRaw)   // (THE LAKE COUNTRY's lowland — before anything is read from the heights)
  lap('lowland')
  if (o.roll !== false && meta.id === 'valley') rollValley(meta, innerRaw, farRaw)   // (THE VALLEY'S ROLLING GROUND — before anything is read from the heights; ?roll=0 the A/B)
  lap('roll')
  if (o.sculpt !== false) sculptLowlands(shaped, farRaw)               // (before anything is derived from the heights)
  lap('sculpt')
  if (o.knolls !== false) sculptKnolls(shaped, farRaw)                 // (the small hills — after the lowlands' sculpt, before the bumps)
  lap('knolls')
  // (the outland's small shapes — after the sculpt, before the banks; not for the valley alone, 2026-11-28: half a
  //  second of the load for hills only ever seen 2 km off)
  if (o.rough !== false && whole) roughenOutland(shaped, farRaw)
  lap('rough')
  if (o.banks !== false) easeBanks(shaped, farRaw)
  if (o.tech !== false) { techLand(farRaw, meta.far, techB); techLand(innerRaw, meta.inner, techB) }   // (THE TECHNICAL DISTRICTS — technical.ts: after the knolls, before the sea's shore and anything that reads a slope)
  if (o.wet !== false && whole) marshFloor(farRaw, meta.far)   // (GREYWATER MARSH's level floor — after every shaping that adds relief)
  if (o.sea !== false && whole) seaGroundAgain(meta, farRaw)   // (the knolls and the roughening kept out of the sea: open water, its own islands only)
  if (o.terraces === true) { terraces(farRaw, meta.far, 14, (meta.outland?.trails?.lines ?? [])); terraces(innerRaw, meta.inner, 8, [...meta.trails.lines, ...(meta.outland?.trails?.lines ?? [])]) }   // (THE TERRACES — lakeland.ts: after the knolls, before anything reads a slope)
  lap('banks')
  // (the look, round 3: the steep ground stepped into strata — both grids, before anything is derived from them)
  if (o.peaks === true) sculptPeaks(meta, farRaw, meta.far)          // (the look, round 6: the high peaks jagged — before their strata)
  lap('peaks')
  // (the tracks' and the shores' distance fields: once — the strata, the creases and the game all read them)
  const fields = distanceFields(meta)
  lap('fields')
  if (o.cliffs !== false) { sculptCliffs(meta, innerRaw, meta.inner, true, fields); sculptCliffs(meta, farRaw, meta.far, false, fields) }
  lap('cliffs')
  // (the box's one-sample creases spread over a few: the banks' "m m m" — after any sculpting, before the normals)
  if (o.soften !== false) softenCreases(meta, innerRaw, meta.inner, fields)
  lap('soften')
  // (the hidden vales are the outland's — none for the valley alone)
  const vales = o.vales === false || !whole ? [] : carveVales(meta, farRaw)
  lap('vales')
  const courts = o.courts === false ? [] : sinkCourts(meta, farRaw, vales)
  lap('courts')
  const mask = new Uint8Array(m)
  if (o.wet !== false) lakeRockless(meta, mask)   // (the lake country's ground mostly grass — its knolls' rock paint thinned)
  if (o.tech !== false) techRock(meta, mask, innerRaw)   // (the valley's district: rock on its steep breaks only)
  if (o.terraces === true) terraceRock(meta, mask, innerRaw)   // (the valley's terraces: their treads grass, their risers rock)
  // (the narrow ways — paths.ts: after every cut, before the heights are read; the secret passages cut here too, and
  //  kept clear of the vales, the courts, the World Tree's trunk and the stone arch)
  if (o.paths !== false) {
    const keepOff = [
      ...vales.flatMap((v) => [{ x: v.x, z: v.z, r: v.r + 90 }, ...v.path.map(([x, z]) => ({ x, z, r: 30 }))]),
      ...courts.map((c) => ({ x: c.x, z: c.z, r: 30 })),
      ...(meta.outland?.places ?? []).filter((q) => q.kind === 'worldtree' || q.kind === 'arch').map((q) => ({ x: q.x, z: q.z, r: q.kind === 'arch' ? q.r + 10 : 50 })),
    ]
    meta.paths = planPaths(meta, innerRaw, farRaw, mask, keepOff, meta.outland?.wardensAt)
  }
  lap('paths')
  carveTarns(meta, farRaw)
  if (o.grove !== false && whole) grovePools(meta, farRaw)   // (the World Tree's root pools — after every placer of the load: nothing else moves)
  if (o.reroute !== false && meta.trailsRerouted) gradeNewRoads(meta, innerRaw, farRaw)   // (the re-routed roads' beds — before the outland's 17 % hold)
  if (o.rgrade !== false) gradeOutlandRoads(meta, farRaw, innerRaw)   // (the roads held to 17 % — after every cut; ?rgrade=0 the A/B)
  ledgeBake(meta, farRaw)   // (the ledges' shore raised to its road — ocrop.ts LEDGES; after the roads are graded: it reads them)
  // (THE WAYS' lines roads too — ways.ts: after the grading (their own shape is theirs), before the dead ends are joined,
  //  the road field and every placer)
  const notWays = [...meta.trails.lines, ...(meta.outland?.trails?.lines ?? [])]   // (the roads that aren't ways: the ways' lips kept off them)
  if (o.ways !== false && WAYS.length && meta.outland) (meta.outland.trails ??= { hw: meta.trails.hw, lines: [] }).lines.push(...wayLines())
  lap('rgrade')
  const innerH = heightsOf(innerRaw, meta.inner), farH = heightsOf(farRaw, meta.far)
  lap('heights')
  // THE DEAD ENDS JOINED (roadjoin.ts — 2026-11-30): laid and GRADED here, before the water's beds, the normals and
  // the road field (which paints them: they join the outland's roads) — the valley's world only
  if (o.joins !== false && meta.id === 'valley') joinDeadEnds(meta, innerRaw, innerH, farRaw, farH)
  lap('joins')
  if (o.landdry !== false) landDryness(meta, innerH, mask)   // (the gold and the green by the land — before the start's and the island's own; ?landdry=0 the A/B)
  lap('landdry')
  // (where a new game starts — start.ts: its road to the main track and its bays' pad laid and graded)
  startGround(meta, innerRaw, innerH, mask, o.mounds !== false, o.crown !== false, o.base !== false)   // (?base=0: the start without its base and its lift — the A/B; ?mounds=0: the start's shore without its mounds — the A/B; ?knollpad=0: the knoll's crown as it was)
  // (the island in the lake — isle.ts: its ground, roads, mask and broken bridge; after the start's road, before the water's beds)
  if (o.isle !== false) isleGround(meta, innerRaw, innerH, mask)   // (?isle=0: the lake as it was — the A/B)
  // (THE GREY BANK — bluff.ts: the bank behind its wall raised to the rocks' tops, its grass gold; before the outcrops, which
  //  its mask keeps off it)
  if (o.bluff !== false && meta.id === 'valley') bluffGround(meta, innerRaw, innerH, mask)   // (?bluff=0 the A/B)
  // (the rock patches' own shape — after the start and the island, before the water's beds and the normals)
  if (o.outcrops !== false) rockOutcrops(meta, innerRaw, innerH, mask, fields, o.crown !== false)
  if (o.towerramp !== false) for (const [tx, tz] of TOWER_RAMPS) towerRamp(meta, tx, tz, innerRaw, innerH, mask)   // (?towerramp=0 the A/B)
  lap('outcrops')
  // THE WATER TO THE GROUND, THEN THE GROUND TO THE WATER (carveBeds — 2026-11-30): before the normals and everything
  // else read the heights
  if (o.beds !== false && whole) endRiver(meta, farH)
  reconcileWater(meta, innerH)
  if (o.beds !== false) carveBeds(meta, innerRaw, innerH, fields.track)
  // (the valley's ways baked into its 2 m grid — ways.ts: after every other shaping of the box, before the normals)
  if (o.ways !== false && WAYS.length) {
    const G = meta.inner, half = -G.origin, k = 65535 / G.range
    if (meta.trailsRerouted) setLipKeep(lipKeep(notWays, meta.trails.hw))
    wayBake(innerH, innerRaw, G, (v) => Math.max(0, Math.min(65535, Math.round((v - G.min) * k))), (x, z) => Math.abs(x) < half - 2 && Math.abs(z) < half - 2)
  }
  lap('beds')
  const orock = o.orock === false ? new Uint8Array(meta.far.n * meta.far.n) : outlandRock(meta, farH, o.terraces === true)
  lap('orock')
  const odry = o.landdry === false ? undefined : outlandDryness(meta, farH, orock)
  lap('odry')
  outcropRock(meta, farH, orock, vales, courts)   // (the outland's outcrops: the slope's rock in, kept off the places — ocrop.ts; after the dryness, which reads the rock as it was)
  ledgeRock(meta, farH, orock, o.ways !== false)   // (the ledges' benches the rock's — ocrop.ts LEDGES; after the outcrops' keep-offs, which would hold them down)
  lap('okeep')
  // (the roads' field and the mud before the wetlands: they read the one and write the other)
  const road = roadField(meta)
  if (meta.paths?.lines.length && road.n > 2) pathField(road.tex, road.n, road.half, ROAD_STEP, meta.paths.lines)
  lap('roadField')
  const mud = new Uint8Array(u)
  // (the box's old mud kept for the seeded placers — Places, Sites: MapData.placeMudAt — whichever way the wetlands go)
  if (mud.length === meta.mask.n * meta.mask.n * 2) { const P = new Uint8Array(mud.length / 2); for (let q = 0; q < P.length; q++) P[q] = mud[q * 2]; meta.placeMud = P }
  // THE WETLANDS (docs/PLAN_wetland.md): into the box's mud and the world grid's A — before the normals carry it; ?wet=0 the A/B
  let wetSheets: WetSheet[] = [], wetLvBox: WetLv = WET_LV_NONE, wetLvFar: WetLv = WET_LV_NONE
  if (o.wet !== false) {
    wetlands(meta, farH, innerH, mask, mud, odry, orock, road, fields, 0.75, lap, o.wetriver !== false)
    // (… their pools DUG, and the water in them — before the normals, the water's owner, the pyramid)
    ;({ sheets: wetSheets, lvBox: wetLvBox, lvFar: wetLvFar } = carveWetlands(meta, innerRaw, innerH, farRaw, farH, mud, odry, road, fields, lap))
    lap('wet:dig')
  } else {
    for (let k = 0; k < mud.length; k += 2) mud[k] = 0   // (?wet=0: neither the wetlands nor the old mud)
    // (… and the outland's dryness signed as the wetlands sign it — above WET_A: read raw, every green hollow came out a
    //  wetland and the dryness lower, bushes and all — the A/B measured against another country)
    if (odry) for (let q = 0; q < odry.length; q++) odry[q] = Math.round((WET_A + (1 - WET_A) * (odry[q] / 255)) * 255)
  }
  lap('wet')
  // THE LANDSLIDES (slides.ts — 2026-12-16): found after every placer of the ground, stamped into the rock it paints
  // before the normals carry it; the list in the meta (Rocks.ts strews their stones). ?slides=0: none
  meta.slides = planSlides(meta, innerH, farH, mask, mud, odry)
  // (2026-12-17, the user's frames side by side: no bare ground for a slide — their land is grass and paths with the
  //  boulders in it; the stamp kept for ?slidebare=1)
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('slidebare') === '1') stampSlides(meta, meta.slides, mask, orock)
  lap('slides')
  const innerNormals = normalsOf(innerH, meta.inner), farNormals = withRock(normalsOf(farH, meta.far), orock, odry)
  lap('normals')
  onProgress?.(0.8)
  const { tex: water, body: waterBody } = waterOwner(meta, innerH)
  lap('water')
  onProgress?.(0.9)
  const pyramid = pyramidOf(meta, innerH, farH, leaf)
  lap('pyramid')
  onProgress?.(1)
  // (the stream roads' stone walls thinned: the stones gone are rock in the mask — Rocks.ts places the rest)
  if (o.walls !== false) wallsToRock(meta, mask)
  lap('walls')
  const trail = new Uint8Array(t)
  // (the ways BAKED — ways.ts wayAtlas: the drawn ground's and MapData.height's one copy)
  let wayAt: WayAtlas | null = null
  if (o.ways !== false && WAYS.length) { wayAt = wayAtlas(...wayGround(waysOn(meta, farH))); lap('wayAt') }
  o.bake?.({ key: '', meta, innerRaw, farRaw, innerH, farH, mask, trail, mud, fields, orock, odry, courts, vales, wetSheets, wetLvBox, wetLvFar, wayAt })   // (the build: scripts/oth/ready.mjs)
  if (useKept) { await keep(base, { key, meta, innerRaw, farRaw, innerH, farH, mask, trail, mud, fields, orock, odry, courts, vales, wetSheets, wetLvBox, wetLvFar, wayAt }); lap('keep') }
  return { meta, innerRaw, farRaw, innerH, farH, innerNormals, farNormals, road, mask, trail, mud, wetSheets, wetLvBox, wetLvFar, fields, water, waterBody, pyramid, courts, vales, wayAt, ms }
}

const waysOn = (meta: MapMeta, farH: Float32Array): WayGround => ({ farH, n: meta.far.n, step: meta.far.step, origin: meta.far.origin, half: -meta.inner.origin - 16 })
/** THE WORKERS BESIDE THIS ONE while a prepared map is read (2026-12-22, later — the download under 20 MB): two make the ways'
 *  atlas (it was 2.9 MB of it), one reads the grids. None (node, an old browser), or one that fails: done here, the same bits. */
interface Side { grid: (b: Uint8Array) => Promise<Uint8Array | Uint16Array>; ways: (meta: MapMeta, farH: Float32Array) => Promise<WayAtlas>; end: () => void }
function sideWorkers(): Side | null {
  if (typeof Worker === 'undefined') return null
  const all: Worker[] = []
  const make = () => { const w = new Worker(new URL('./mapSide.worker.ts', import.meta.url), { type: 'module' }); all.push(w); return w }
  const ask = <T>(w: Worker, m: unknown, t: Transferable[] = []) => new Promise<T>((res, rej) => {
    w.onmessage = (e: MessageEvent<T>) => res(e.data)
    w.onerror = (e) => rej(new Error(e.message))
    w.postMessage(m, t)
  })
  try {
    const reader = make(), makers = [make(), make()]
    let last: Promise<unknown> = Promise.resolve()
    return {
      grid: (b) => { const p = last.then(() => ask<Uint8Array | Uint16Array>(reader, { b })).catch(() => getGrid(b)); last = p; return p },
      ways: (meta, farH) => {
        const G = waysOn(meta, farH), at = wayRows(makers.length)
        return Promise.all(makers.map((w, i) => ask<WayTiles>(w, { G, j0: at[i], j1: at[i + 1] }))).then(joinTiles).catch(() => wayAtlas(...wayGround(G)))
      },
      end: () => { for (const w of all) w.terminate() },
    }
  } catch { for (const w of all) w.terminate(); return null }
}

async function fromReady(base: string, leaf: number, given: ArrayBuffer | null, onProgress?: (f: number) => void): Promise<PreparedMap> {
  const t0 = performance.now()
  let file = given
  if (!file) {
    const r = await fetch(`${base}/${readyFile()}`)
    if (!r.ok) throw new Error(`${readyFile()}: ${r.status}`)
    onProgress?.(0.05)
    file = await r.arrayBuffer()
  }
  onProgress?.(0.6)
  const got = Math.round(performance.now() - t0), p = await fromReadyFile(file, leaf, onProgress)
  p.ms!.fetch = got
  return p
}
/** The prepared map's file made whole. */
export async function fromReadyFile(file: ArrayBuffer, leaf: number, onProgress?: (f: number) => void): Promise<PreparedMap> {
  const ms: Record<string, number> = {}
  let tl = performance.now()
  const lap = (k: string) => { const t2 = performance.now(); ms[k] = Math.round(t2 - tl); tl = t2 }
  let farH: Float32Array | null = null, ways: Promise<WayAtlas> | null = null
  const side = sideWorkers()
  const k: Unpacked = await unpackReady(file, side ? { grid: side.grid, far: (raw, m, on) => { farH = heightsOf(raw, m.far); if (on) ways = side.ways(m, farH) } } : undefined), { meta } = k
  lap('unpack')
  farH ??= heightsOf(k.farRaw, meta.far)
  if (k.ways) ways ??= Promise.resolve(wayAtlas(...wayGround(waysOn(meta, farH))))
  const whole: KeptPrep = { ...k, key: '', innerH: finer(heightsOf(k.innerRaw, meta.inner), k.fine), farH, fields: distanceFields(meta) }
  lap('fields')
  const p = fromKept(whole, leaf, ms, lap, onProgress)
  if (k.plans) { const { rows, wardens, ...rest } = k.plans; p.plans = { ...rest, ...rows?.(boxGround(whole.innerH, meta.inner)), ...(wardens ? { wardens } : {}) } }
  p.wayAt = await ways
  side?.end()
  lap('ways')
  delete ms.fromKept
  ms.ready = 1
  return p
}

/** A KEPT preparation (prepCache.ts) made whole: the normals, the road field, the water and the pyramid made again
 *  from it, as prepareMap makes them. */
function fromKept(k: KeptPrep, leaf: number, ms: Record<string, number>, lap: (s: string) => void, onProgress?: (f: number) => void): PreparedMap {
  const { meta, innerRaw, farRaw, innerH, farH, mask, trail, mud, fields, orock, odry } = k
  const innerNormals = normalsOf(innerH, meta.inner), farNormals = withRock(normalsOf(farH, meta.far), orock, odry)
  lap('normals')
  onProgress?.(0.8)
  const road = roadField(meta)
  if (meta.paths?.lines.length && road.n > 2) pathField(road.tex, road.n, road.half, ROAD_STEP, meta.paths.lines)
  lap('roadField')
  const { tex: water, body: waterBody } = waterOwner(meta, innerH)
  lap('water')
  onProgress?.(0.9)
  const pyramid = pyramidOf(meta, innerH, farH, leaf)
  lap('pyramid')
  onProgress?.(1)
  ms.fromKept = 1
  return { meta, innerRaw, farRaw, innerH, farH, innerNormals, farNormals, road, mask, trail, mud, wetSheets: k.wetSheets ?? [], wetLvBox: wetLvOf(k.wetLvBox), wetLvFar: wetLvOf(k.wetLvFar), fields, water, waterBody, pyramid, courts: k.courts as PreparedMap['courts'], vales: k.vales as PreparedMap['vales'], wayAt: k.wayAt ?? null, ms }
}

/**
 * THE OUTLAND'S ROADS GRADED (2026-12-08 — the user: "make sure the roads are all drivable … fix the existing ones"):
 * roadgrade.mjs found 450 pitches over 22 % on the outland's roads (8 m spans) — the load's knolls on 220 of them
 * (sculptKnolls keeps off the roads now), the rest the baked ground: a 9 m bed on an 8 m grid, the later bakes, a ford's
 * bank. Each road's profile, every 2 m along it, held to G (17 %; 19 % left 22–24 % bumps on the 8 m grid — 2 km of
 * them by the Wardens' towns, whose old knolls are kept: 34 m at 17 %, 2026-12-08 late) by the middle of its two Lipschitz envelopes (the cut
 * from below and the fill from above, averaged: cut and fill balanced, the grade at most G), the change at most 4 m; the
 * ground under it SHIFTED by that change — its cross-fall kept —, in full over the bed and the cells a wheel reads there,
 * eased out beyond over 2.5 × the change (8 m at least): banks ≤ ~31°. On whichever grid holds the road (the box's 2 m
 * one for the connectors inside it); never on a bridge or 20 m round it. Four passes — the grid's samples read back
 * between. What stands of the Wardens' recorded plan where it moves the ground moves with it (Wardens.ts planWardens).
 * After every load-time cut, before the heights are read. ?rgrade=0: as before.
 */
export function gradeOutlandRoads(meta: MapMeta, farRaw: Uint16Array, innerRaw: Uint16Array): number {
  const O = meta.outland
  if (!O?.trails?.lines?.length || meta.id !== 'valley') return 0
  const G = 0.17, CAP = 4, DS = 2, half = -meta.inner.origin, eBox = half - meta.inner.step
  const grids = [{ g: meta.far, raw: farRaw, full: 12 }, { g: meta.inner, raw: innerRaw, full: 6 }]
  const at = (k: number, x: number, z: number) => {
    const { g, raw } = grids[k], n = g.n, kq = g.range / 65535
    const fx = Math.max(0, Math.min(n - 1.001, (x - g.origin) / g.step)), fz = Math.max(0, Math.min(n - 1.001, (z - g.origin) / g.step))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = j * n + i
    return ((raw[a] * (1 - u) + raw[a + 1] * u) * (1 - v) + (raw[a + n] * (1 - u) + raw[a + n + 1] * u) * v) * kq + g.min
  }
  const br = meta.bridges ?? []
  const onBridge = (x: number, z: number) => br.some((b) => {
    const dx = b.x1 - b.x0, dz = b.z1 - b.z0, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - b.x0) * dx + (z - b.z0) * dz) / l2))
    return hyp(x - b.x0 - dx * t, z - b.z0 - dz * t) < 20 + b.w / 2
  })
  // (the runs: each road resampled every 2 m, cut where it goes onto a bridge or from one grid to the other)
  const runs: { k: number; x: number[]; z: number[] }[] = []
  for (const L of O.trails.lines) {
    let cur: { k: number; x: number[]; z: number[] } | null = null
    for (let q = 0; q + 1 < L.length; q++) {
      const [ax, az] = L[q], [bx, bz] = L[q + 1], m = Math.max(1, Math.ceil(hyp(bx - ax, bz - az) / DS))
      for (let t = 0; t < m + (q + 2 === L.length ? 1 : 0); t++) {
        const x = ax + ((bx - ax) * t) / m, z = az + ((bz - az) * t) / m
        const k = x > -eBox && x < eBox && z > -eBox && z < eBox ? 1 : 0
        if (onBridge(x, z)) { cur = null; continue }
        if (!cur || cur.k !== k) { cur = { k, x: [], z: [] }; runs.push(cur) }
        cur.x.push(x); cur.z.push(z)
      }
    }
  }
  let moved = 0
  for (let pass = 0; pass < 4; pass++) {
    // (each cell takes the change of the nearest road point that moves: distance, change, ease)
    const near = [new Map<number, [number, number, number]>(), new Map<number, [number, number, number]>()]
    for (const r of runs) {
      const N = r.x.length
      if (N < 3) continue
      const h = r.x.map((x, i) => at(r.k, x, r.z[i])), up = h.slice(), lo = h.slice(), gd = G * DS
      for (let i = 1; i < N; i++) { up[i] = Math.min(up[i], up[i - 1] + gd); lo[i] = Math.max(lo[i], lo[i - 1] - gd) }
      for (let i = N - 2; i >= 0; i--) { up[i] = Math.min(up[i], up[i + 1] + gd); lo[i] = Math.max(lo[i], lo[i + 1] - gd) }
      const { g } = grids[r.k], full = grids[r.k].full, M = near[r.k]
      for (let i = 0; i < N; i++) {
        const d = Math.max(-CAP, Math.min(CAP, (up[i] + lo[i]) / 2 - h[i]))
        if (Math.abs(d) < 0.01) continue
        const ease = Math.max(8, 2.5 * Math.abs(d)), R = full + ease, c = Math.ceil(R / g.step)
        const ci = Math.round((r.x[i] - g.origin) / g.step), cj = Math.round((r.z[i] - g.origin) / g.step)
        for (let j = Math.max(0, cj - c); j <= Math.min(g.n - 1, cj + c); j++) for (let ii = Math.max(0, ci - c); ii <= Math.min(g.n - 1, ci + c); ii++) {
          const dist = hyp(g.origin + ii * g.step - r.x[i], g.origin + j * g.step - r.z[i])
          if (dist > R) continue
          const key = j * g.n + ii, was = M.get(key)
          if (!was || dist < was[0]) M.set(key, [dist, d, ease])
        }
      }
    }
    for (let k = 0; k < 2; k++) {
      const { g, raw, full } = grids[k], kq = g.range / 65535
      for (const [key, [dist, d, ease]] of near[k]) {
        const w = 1 - sm(full, full + ease, dist)
        if (w <= 0) continue
        raw[key] = Math.max(0, Math.min(65535, Math.round(raw[key] + (w * d) / kq)))
        if (pass === 0) moved++
      }
    }
  }
  return moved
}

/**
 * THE FALLS' SOURCES (2026-12-01 — the user: "continuous water", and watercheck's one fall with no water at its top):
 * Skyfall (wilds.py) dropped 164 m from the canyon's rim into the Emerald Narrows — off a bare bench of rock, nothing
 * above it. Each outland fall gets a TARN behind its lip: a round outland lake (meta.outland.lakes, so the paint, the
 * water's sheet — Wonders.addLakes —, the shore and everything placed keep to it) its edge on the lip, so its
 * water is the fall's top. Its far side over the canyon is MapData.cutLakes' (no sheet hanging in the air). Added before
 * the ground is shaped (`tarnsOf`: the sculpts keep off a lake); its bowl cut just before the heights are read
 * (`carveTarns`: the 8 m grid, only ever lowered).
 */
export const TARN_R = 24
export function tarnsOf(meta: MapMeta, raw: Uint16Array): void {
  const O = meta.outland, g = meta.far, q = g.range / 65535
  if (!O) return
  const H = (x: number, z: number) => {
    const fx = Math.min(g.n - 1.001, Math.max(0, (x - g.origin) / g.step)), fz = Math.min(g.n - 1.001, Math.max(0, (z - g.origin) / g.step))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * g.n + i
    return ((raw[k] * (1 - u) + raw[k + 1] * u) * (1 - v) + (raw[k + g.n] * (1 - u) + raw[k + g.n + 1] * u) * v) * q + g.min
  }
  O.lakes ??= []
  for (const f of meta.water?.falls ?? []) {
    if (!(f as { outland?: boolean }).outland) continue
    // (inland: from its foot to its lip, across — the lip stands back from the canyon's middle, the foot under it)
    const dx = f.x - f.bx, dz = f.z - f.bz, l = Math.hypot(dx, dz)
    if (l < 1) continue
    const nx = dx / l, nz = dz / l, d = TARN_R
    // (the lip ON THE RIM: wilds.py's stood 7–10 m out over the face, 25 m under the bench — a tarn reaching it covered the
    //  face: its bed painted down it, its water hung over it. The rim: the first ground, walking out from the bench along
    //  the fall, that is 1.5 m under its top)
    let e = 0
    for (let t = 40; t >= -10; t -= 0.5) if (H(f.x + nx * t, f.z + nz * t) < f.y - 1.5) { e = t + 0.5; break }
    f.x = +(f.x + nx * e).toFixed(1); f.z = +(f.z + nz * e).toFixed(1)
    O.lakes.push({ name: 'Skyfall Tarn', x: +(f.x + nx * d).toFixed(1), z: +(f.z + nz * d).toFixed(1), r: TARN_R, level: +(f.y + 0.4).toFixed(2), depth: 3, tarn: +Math.atan2(-nz, -nx).toFixed(3),
      // (its own CUT: the line across the lip — no water, no bed past it. MapData.cutLakes' flood can't find one: the
      //  canyon's face below the lip is low ground that runs on from the bowl)
      cut: [+(-nx).toFixed(4), +(-nz).toFixed(4), d + 0.5] } as OutLake & { tarn: number })
  }
}
export function carveTarns(meta: MapMeta, raw: Uint16Array): number {
  const g = meta.far, n = g.n, q = g.range / 65535
  let moved = 0
  for (const L of meta.outland?.lakes ?? []) {
    const lip = (L as { tarn?: number }).tarn
    if (lip === undefined) continue
    const r = L.r + g.step, i0 = Math.max(0, Math.floor((L.x - r - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((L.x + r - g.origin) / g.step))
    const j0 = Math.max(0, Math.floor((L.z - r - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((L.z + r - g.origin) / g.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // (its shore uneven — a round pool's ring read as built: 70–100 % of its reach, whole toward the lip, where it spills)
      const ox = g.origin + i * g.step - L.x, oz = g.origin + j * g.step - L.z, a = Math.atan2(oz, ox) - lip
      const off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), shape = 0.8 + 0.12 * Math.sin(3 * a + 1.3) + 0.08 * Math.sin(5 * a + 0.4)
      const d = Math.hypot(ox, oz) / (L.r * (off < 0.5 ? 1 : off < 1.1 ? shape + (1 - shape) * (1.1 - off) / 0.6 : shape))
      // (a bowl 3 m deep at its middle, 0.5 m under the water at its edge; one cell more, the shore's slope to it)
      const want = d < 1 ? L.level - 0.5 - (L.depth - 0.5) * (1 - d * d) : L.level + (d - 1) * L.r * 0.35
      const k = j * n + i, h = raw[k] * q + g.min
      if (want < h) { raw[k] = Math.max(0, Math.round((want - g.min) / q)); moved++ }
    }
  }
  return moved
}

/**
 * THE WORLD TREE'S ROOT POOLS (2026-12-10 — the user, of the World Tree's place: "some water and all … make it
 * amazing"): the tree's seven roots run out as ridges; in one of the seven hollows between them lay The Root Spring
 * (wilds.py). Each of the other SIX gets a small spring POOL of its own — a bowl dug here at load on the 8 m grid (only
 * ever lowered, an uneven shore; `far.bin` as it was), its water an outland lake's (pushed onto meta.outland.lakes
 * AFTER the load's placers have run — nothing they place sees it, nothing else in the country moves; they lie well
 * inside the ground the World Tree already keeps clear): Wonders.addLakes draws its sheet, `lakeAt` / the wet wheels
 * know it. Its LEVEL: just under the lowest ground round its rim — the hollow slopes away from the tree, so the pool
 * sits cut into the hill on its upper side and brim-full on its lower. Past the ground shader's nine lake slots
 * (Terrain.ts): no bed paint or wet shore of its own — a spring pool in the grass. ?grove=0: none.
 */
export const GROVE_POOLS: readonly [number, number, number, number][] = [   // (the gap's angle °, m from the trunk, its reach, its depth)
  [10.7, 104, 13, 1.8], [62, 112, 11, 1.9], [165, 100, 15, 1.9], [216, 110, 12, 1.8], [268, 102, 14, 1.8], [319, 114, 11, 1.9],
]
export function grovePools(meta: MapMeta, raw: Uint16Array): number {
  const O = meta.outland, g = meta.far, n = g.n, q = g.range / 65535
  if (!O) return 0
  const H = (x: number, z: number) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x - g.origin) / g.step)), fz = Math.min(n - 1.001, Math.max(0, (z - g.origin) / g.step))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i
    return ((raw[k] * (1 - u) + raw[k + 1] * u) * (1 - v) + (raw[k + n] * (1 - u) + raw[k + n + 1] * u) * v) * q + g.min
  }
  let moved = 0
  for (const p of O.places ?? []) {
    if (p.kind !== 'worldtree') continue
    const K = (p.h ?? 150) / 320
    GROVE_POOLS.forEach(([deg, dist, r0, depth], pi) => {
      const a = (deg * Math.PI) / 180, x = p.x + Math.cos(a) * dist * K, z = p.z + Math.sin(a) * dist * K, r = r0 * K
      // (its level: 0.2 m under the lowest ground on its rim — one cell out, where nothing is dug)
      let low = Infinity
      for (let k = 0; k < 24; k++) { const b = (k / 24) * Math.PI * 2; low = Math.min(low, H(x + Math.cos(b) * (r + g.step), z + Math.sin(b) * (r + g.step)), H(x + Math.cos(b) * (r + 4), z + Math.sin(b) * (r + 4))) }
      const level = +(low - 0.2).toFixed(2)
      const reach = r + g.step, i0 = Math.max(0, Math.floor((x - reach - g.origin) / g.step)), i1 = Math.min(n - 1, Math.ceil((x + reach - g.origin) / g.step))
      const j0 = Math.max(0, Math.floor((z - reach - g.origin) / g.step)), j1 = Math.min(n - 1, Math.ceil((z + reach - g.origin) / g.step))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const ox = g.origin + i * g.step - x, oz = g.origin + j * g.step - z, b = Math.atan2(oz, ox)
        const d = Math.hypot(ox, oz) / (r * (0.84 + 0.1 * Math.sin(3 * b + pi * 1.7) + 0.06 * Math.sin(5 * b + pi * 0.9)))
        // (a bowl, 0.4 m under the water at its edge; beyond, the bank's slope up to the ground as it was)
        const want = d < 1 ? level - 0.4 - (depth - 0.4) * (1 - d * d) : level + (d - 1) * r * 0.35
        const k = j * n + i, h = raw[k] * q + g.min
        if (want < h) { raw[k] = Math.max(0, Math.round((want - g.min) / q)); moved++ }
      }
      ;(O.lakes ??= []).push({ name: 'Root Pool', x: +x.toFixed(1), z: +z.toFixed(1), r: +(r + 4).toFixed(1), level, depth, small: true, grove: true } as OutLake)   // (its reach past its bowl: the shore is the ground's, not a ring's)
    })
  }
  return moved
}

/** Every array buffer in a prepared map (posted from the worker without a copy). */
/** The trail, the paving, the mud and the flowers in one texture on the box's 2 m grid (MapData.trailTex): the mud's 4 m
 *  grid read bilinear at each point — made in the worker (2026-12-22: 125 ms of a slow CPU's load). */
export function groundTex(meta: MapMeta, trail: Uint8Array, mud: Uint8Array): Uint8Array {
  const ig = meta.inner, mg = meta.mask, tn = ig.n, mn = mg.n, M = mud.length === mn * mn * 2 ? mud : new Uint8Array(mn * mn * 2), tex = new Uint8Array(tn * tn * 4)
  for (let j = 0; j < tn; j++) {
    const fz = Math.min(mn - 1.001, Math.max(0, (ig.origin + j * ig.step - mg.origin) / mg.step)), mj = Math.floor(fz), v = fz - mj
    for (let i = 0; i < tn; i++) {
      const k = j * tn + i
      tex[k * 4] = trail[k]
      const fx = Math.min(mn - 1.001, Math.max(0, (ig.origin + i * ig.step - mg.origin) / mg.step)), mi = Math.floor(fx), u = fx - mi
      const a = (mj * mn + mi) * 2, b = a + mn * 2
      for (let c = 0; c < 2; c++) tex[k * 4 + 2 + c] = Math.round((M[a + c] * (1 - u) + M[a + 2 + c] * u) * (1 - v) + (M[b + c] * (1 - u) + M[b + 2 + c] * u) * v)
    }
  }
  return tex
}
export function transferables(p: PreparedMap): ArrayBuffer[] {
  const a = [...(p.ground ? [p.ground] : []), ...(p.plans?.woods ? [p.plans.woods] : []), ...(p.plans?.scrub ? [p.plans.scrub] : []), ...(p.plans?.wardens ? [p.plans.wardens.plan] : []), p.innerRaw, p.farRaw, p.innerH, p.farH, p.innerNormals, p.farNormals, p.road.tex, p.mask, p.trail, p.mud, p.fields.track, p.fields.river, p.water, p.waterBody, ...p.pyramid.minH, ...p.pyramid.maxH, ...p.wetSheets.flatMap((s) => [s.pos, s.idx, s.dep]), p.wetLvBox.idx, p.wetLvBox.data, p.wetLvFar.idx, p.wetLvFar.data].filter((x) => x.buffer.byteLength)
  return [...new Set(a.map((x) => x.buffer as ArrayBuffer))]
}
