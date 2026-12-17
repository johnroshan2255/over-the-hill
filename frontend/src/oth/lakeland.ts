/**
 * THE LAKE COUNTRY'S DISTRICTS (2026-12-17 — docs/PLAN_lakeland.md; the user: "many lakes with land between … bigger,
 * like in the map, and connected to a big lake … 70 % in the outland and 30 % in the valley"). Where the wetlands' zone
 * (mapPrep.wetlands) is written now: not 30 % of all the low ground, but these districts — each a ragged outline, its
 * zone highest next to its BIG WATER (the valley's lake; the outland's east, where the sea is to come) and lower inland,
 * so the lakes are big and many by the big water and fewer and smaller away from it. The pattern that breaks the zone
 * into lakes is wet.ts wetV; the dig, the levels and the sheets mapPrep.carveWetlands; the water Water.ts.
 * LAKES_SHAPE: in the preparation's key (prepCache) — any change here, a new number.
 */
export const LAKES_SHAPE = 9

export interface LakeDistrict {
  name: string
  /** the outline (x, z), counter-clockwise or not */
  poly: [number, number][]
  /** how near the big water (x, z) is, 0 … 1 — the zone's lift there */
  near: (x: number, z: number) => number
}

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** the valley's big lake (meta.water.lake: −380, −1520, 360 × 250, turned 0.35) — its rim's distance, roughly */
export const lakeRim = (x: number, z: number) => {
  const dx = x + 380, dz = z + 1520, c = Math.cos(0.35), s = Math.sin(0.35)
  const u = (dx * c + dz * s) / 360, v = (-dx * s + dz * c) / 250
  return (Math.sqrt(u * u + v * v) - 1) * 300
}

// THE MARSH (2026-12-17 — the user, the video and a map of theirs: "its a seperate place, so seperate envirement like some
// dead tree thick fogs and rains often … dont just put water basens on all random place in whole map, insted like a
// seperate region"): ONE region of pools, by the sea in the outland's east (~3 km²) — the valley's Lake Country and the
// technical districts' ponds gone, their ground dry land again. Its own air: Atmosphere.ts (thick fog, rain often —
// marshK), its dead trees (Trees.ts).
export const MARSH_NAME = 'Greywater Marsh'
export const MARSH_POLY: [number, number][] = [[3450, 1700], [3900, 1450], [4450, 1550], [4700, 2100], [4680, 2900], [4600, 3600], [4300, 4100], [3800, 4150], [3400, 3700], [3300, 3000], [3330, 2300]]
export const LAKE_DISTRICTS: LakeDistrict[] = [
  { name: MARSH_NAME, poly: MARSH_POLY, near: (x) => 0.6 + 0.4 * sm(3300, 4400, x) },
]
/** How far (x, z) is inside the marsh, 0 … 1: 0 outside, 1 from 150 m in (its air — the fog, the rain). */
export function marshK(x: number, z: number): number {
  if (x < 3100 || x > 4900 || z < 1250 || z > 4350) return 0
  return sm(-60, 150, inside(MARSH_POLY, x, z))
}

/** Signed distance (m) from (x, z) into the outline: + inside, − outside. */
function inside(P: [number, number][], x: number, z: number): number {
  let d = 1e9, w = false
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i], ex = bx - ax, ez = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)))
    d = Math.min(d, Math.hypot(x - ax - t * ex, z - az - t * ez))
    if ((az > z) !== (bz > z) && x < ax + ((z - az) * ex) / ez) w = !w
  }
  return w ? d : -d
}

/** The lake country's zone at (x, z), 0 … 1 — 0 outside every district; `wander` (−1 … 1) a slow noise that breaks its
 *  outline (mapPrep passes its valueNoise, so this file needs none). */
/** THE TECHNICAL DISTRICTS' PONDS (2026-12-17 — technical.ts; Shoreline / Bank): [x, z, r] from their sculpt's bake
 *  (tech.json, scripts/oth/techsculpt.py: most hollows hold one) — the zone 1 in the middle, gone at r: the lake pattern's
 *  ragged water there, dug at load as the lake country's. Set by the load before the wetlands are made. */
let TECH_PONDS: [number, number, number][] = []
export function setTechPonds(p: [number, number, number][]): void { TECH_PONDS = p }
/** Whether (x, z) is within a technical district's pond's hollow. */
export function techPond(x: number, z: number): boolean {
  // (the districts' ponds GONE — 2026-12-17, the marsh made one region: their hollows dry; TECH_PONDS kept for the record)
  void x; void z; void TECH_PONDS
  return false
}
export function lakeZone(x: number, z: number, wander: number): number {
  let best = 0
  for (const D of LAKE_DISTRICTS) {
    const b = boxOf(D)
    if (x < b[0] - 200 || x > b[2] + 200 || z < b[1] - 200 || z > b[3] + 200) continue
    const d = inside(D.poly, x, z) + wander * 140
    if (d < -40) continue
    const k = sm(-40, 260, d)
    best = Math.max(best, k * (0.5 + 0.5 * D.near(x, z)))
  }
  return best
}

/** THE LOWLAND UNDER IT (2026-12-17 — the districts were hills: 31 % of the valley's and 18 % of the outland's ground
 *  gentle enough to hold a lake): how far (x, z) is in a district's lowland, 0 … 1, and the ceiling its ground is pulled
 *  under near the big water (m; Infinity: none) — mapPrep.lakeLowland. */
export function lakeBasin(x: number, z: number, wander: number): { k: number; ceil: number } {
  let k = 0, ceil = Infinity
  for (const D of LAKE_DISTRICTS) {
    const b = boxOf(D)
    if (x < b[0] - 420 || x > b[2] + 420 || z < b[1] - 420 || z > b[3] + 420) continue
    const d = inside(D.poly, x, z) + wander * 140
    if (d < -260) continue
    const kk = sm(-260, 200, d)
    if (kk <= k) continue
    k = kk
    // (the valley's: the lake's level 58 m, the ground rising 1.5 % inland from its rim; the outland's: the sea's ~100 m from
    //  its coast at x 4500 — the same rise)
    // (GREYWATER MARSH — 2026-12-17, the user: "0.3 m raised from water, max 0.5": a FLAT floor — 0.4 % up from the sea,
    //  ~5 m across the marsh; at 1.5 % its pools stood under banks a metre high and more)
    ceil = 100 + 2 + 0.004 * Math.max(0, 4600 - x)
  }
  return { k, ceil }
}

const BOX = new WeakMap<LakeDistrict, [number, number, number, number]>()
function boxOf(D: LakeDistrict): [number, number, number, number] {
  let b = BOX.get(D)
  if (!b) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of D.poly) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z) } BOX.set(D, b) }
  return b
}

/**
 * THE SEA (2026-12-17 — docs/PLAN_lakeland.md §2; the user: "cut some part of our outland and make sea … keep the plane
 * intact"): the outland's east, from a coast near x 4500 out past the play edge to the far grid's end (x 8192),
 * z −350 … 4450, its edges in bays and headlands, a few islands. Level SEA_LEVEL. `seaDist` is its signed distance (m):
 * > 0 in the sea, < 0 on land — mapPrep.seaCut shapes the ground by it, MapData.seaLevel and Water's sheet read it.
 * No airstrip is near: Stillwater Field's lake (5376, −1120) lies 500 m south of its south shore.
 */
export const SEA_LEVEL = 100
/** The sea's bounding box (x0, z0, x1, z1) — nothing past it asks the coast. */
export const SEA_BOX: readonly [number, number, number, number] = [3900, -900, 8192, 5000]
/** The places kept as HEADLANDS joined to the shore (x, z, r): The Shallows' ford and pond, The Brink 4, Windy Gap
 *  Tower's trail end — their roads still reach them. A capsule from each to 900 m inland. */
const HEADLANDS: readonly [number, number, number][] = [[4864, 1485, 120], [4585, 4072, 90], [4880, 3792, 90]]
/** The ISLANDS (x, z, r): their shores wander ±25 %. */
const ISLANDS: readonly [number, number, number][] = [[5150, 640, 150], [5620, 1980, 110], [6050, 1150, 230], [5420, 3050, 170], [6600, 2500, 260], [5900, 3900, 120], [7300, 1500, 300]]

const h1 = (i: number, s: number) => { let q = Math.imul(i, 374761393) + Math.imul(s, 668265263); q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296 }
/** a smooth 1-D value noise, 0 … 1, a lattice cell a unit */
function n1(t: number, s: number): number { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return h1(i, s) + (h1(i + 1, s) - h1(i, s)) * u }

/** The sea's signed distance at (x, z), m: > 0 in the sea, < 0 on land (−Infinity well outside its box). */
export function seaDist(x: number, z: number): number {
  if (x < SEA_BOX[0] || z < SEA_BOX[1] || x > SEA_BOX[2] + 400 || z > SEA_BOX[3]) return -Infinity
  // (the west coast: bays 300–900 m, smaller wiggles; the south and north shores turning out east)
  const xc = 4470 + (n1(z / 900, 41) - 0.5) * 520 + (n1(z / 260, 42) - 0.5) * 180 + (n1(z / 90, 43) - 0.5) * 50
  const zS = -330 + (n1(x / 700, 44) - 0.5) * 220 + (n1(x / 180, 45) - 0.5) * 60
  const zN = 4430 + (n1(x / 700, 46) - 0.5) * 260 + (n1(x / 180, 47) - 0.5) * 60
  let d = Math.min(x - xc, z - zS, zN - z)
  if (d < -900) return d
  for (const [ix, iz, r] of ISLANDS) {
    const dx = x - ix, dz = z - iz, R = r * (1 + (n1(Math.atan2(dz, dx) * 2.2 + 10, 48 + (ix | 0)) - 0.5) * 0.5)
    d = Math.min(d, Math.hypot(dx, dz) - R)
  }
  for (const [hx, hz, r] of HEADLANDS) {
    // (a capsule from the place in to 900 m west of it — a neck of land the place's road runs along)
    const t = Math.max(0, Math.min(1, (hx - x) / 900)), px = hx - 900 * t
    d = Math.min(d, Math.hypot(x - px, z - hz) - r * (1 - 0.35 * t) - (n1(z / 70, 49) - 0.5) * 30)
  }
  return d
}
/** The SEA's bed and shore at (x, z) where the ground is h (m): the ground as the sea shapes it — under it the seabed
 *  shelving from 0.6 m at the waterline to ~28 m 700 m out; behind it the land eased down to a shore (a beach first,
 *  then the land's own rise held under a slope of 0.12 … 1.2 by a noise — gentle shores and steep headlands), 0 … 400 m
 *  in. */
export function seaGround(x: number, z: number, h: number): number {
  const d = seaDist(x, z)
  if (d === -Infinity || d < -420) return h
  if (d >= 0) {
    const bed = SEA_LEVEL - 0.6 - 27.4 * sm(0, 700, d) - 6 * (n1(x / 160 + z / 230, 50) - 0.5) * sm(40, 300, d)
    return Math.min(h, bed)
  }
  const out = -d
  const beach = SEA_LEVEL + 0.35 + out * 0.04
  const k = 0.12 + 1.08 * sm(0.55, 0.85, n1(x / 600 - z / 900, 51))
  const ceil = SEA_LEVEL + 0.6 + out * k
  // (each eased out: the hold over 250 … 420 m in, the beach's lift over 90 … 160 m — never a step in the ground)
  let y = h + (Math.min(h, ceil) - h) * (1 - sm(250, 420, out))
  y += (Math.max(y, beach) - y) * (1 - sm(90, 160, out))
  return y
}

/**
 * THE TERRACES (2026-12-17 — docs/PLAN_lakeland.md §4; the user: "from a highly raised terrain I can come down by those,
 * also some place will be near large ponds … not exactly like this: our existing terrain with that kind of places"):
 * 14 shoulders of OUR hills — 4 in the valley, 10 out in the outland — where the ground falls 60–240 m within ~600 m,
 * picked from the land (a scan: clear of the places, the towers, the airstrips by 1.1 km; seven of them come down to
 * water — the valley's lake, the lake country, the sea). Each a FLIGHT OF BENCHES (mapPrep.terraces): the ground's broad
 * height stepped — a level tread, then a riser the step's top 30 % — over the site's reach, the summit above it and the
 * low ground below left as they were; a RAMP left unstepped down its fall line (dx, dz — toward the low ground): the
 * way down. [x, z, the height its top bench starts at, the drop, dx, dz]
 */
export const TERRACES: readonly [number, number, number, number, number, number][] = [
  [-1440, -1600, 238, 167, 600, 0], [-640, 160, 147, 109, 554, 230], [960, 1280, 196, 156, -554, 230], [640, -320, 198, 151, -554, 230],
  [0, 2720, 203, 175, 230, -554], [5120, 4640, 221, 135, 230, -554], [-4000, 320, 212, 89, 554, -230], [0, 4480, 435, 238, -230, 554],
  [-4800, -4800, 374, 217, 0, 600], [2720, -480, 192, 63, 424, 424], [2080, 1120, 154, 61, -424, -424], [-1760, 3680, 348, 204, -424, 424],
  [4320, -1120, 308, 184, 0, 600], [480, -2720, 305, 175, 424, -424],
]
/** a terrace site's reach (m): the benches within it, eased out over the last TERRACE_EASE */
export const TERRACE_R = 520, TERRACE_EASE = 110
/** How far (x, z) is inside a terrace site, 0 … 1 (its reach eased out; the height band not asked) — the outland's rock
 *  paint there by the slope alone (mapPrep.outlandRock): clean bands on the risers, never the ledges' noisy patches. */
export function terraceK(x: number, z: number): number {
  let k = 0
  for (const [cx, cz] of TERRACES) {
    const d = Math.hypot(x - cx, z - cz)
    if (d < TERRACE_R) k = Math.max(k, 1 - sm(TERRACE_R - TERRACE_EASE, TERRACE_R, d))
  }
  return k
}
