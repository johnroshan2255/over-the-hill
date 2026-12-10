import CRATE from '../../../proto/crate.json'
import { ISLE_GRID, ISLE_H, ISLE_ROADS, ISLE_S } from './isleGrid'
import ISLES_JSON from './isles.json'

/**
 * THE ISLAND IN THE LAKE (2026-12-04 — the user, on the new game's first view of the big lake: "make a small island at
 * the center of the lake, add rocky texture and grass and some flowers and a small building and some broken things and
 * a crate that will give 200 … we will need a bridge to get there — a broken bridge"; 2026-12-05: twice the size, trees,
 * a hill with a co-op hill point; then, the same day — "our island is not looking good. i will give u a height map and
 * an example image … make the terrain like this in the heightmap. also put all green and rocky texture/shader. now the
 * green has a bit golden, we dont need that"):
 *
 *  - THE GROUND is the user's heightmap's (scripts/oth/isle_heightmap.png → scripts/oth/isleheight.mjs → isleGrid.ts:
 *    2 m cells, baked — its heights, the shore's distance, the roads graded into it, every slope ≤ ~48°): LOOKOUT PEAK
 *    (~34 m) to the north with its level plate — the co-op KING OF THE HILL's ring (`isleKing`, events.mjs) and a
 *    Wardens' watchtower; the arcing valleys and ridges of the west; the hollow under the peak; the long rocky ridge of
 *    the east beyond THE RIVER — a channel of the lake's own water cut through the island, wadeable (Winding Pass);
 *    raised into the lake's bed at load (mapPrep.ts `isleGround`).
 *  - THE MASK: green — no straw — and the terrain's own ROCK where the ground is steep (the peak's faces, the ridges,
 *    the cliffs over the water), broken by a slow noise; no rock models.
 *  - THE ROADS (the outland's kind: painted, the GPS routes over them — baked with the ground): the spur from the
 *    bridge, the east road by the hut to the hollow, the middle road up the central valley to the north shore, the west
 *    road round the western arc, THE CLIMB winding up the peak on its contours (~10.5 %) to the plate.
 *  - THE BROKEN BRIDGE from the start's shore to the landing (`meta.bridges`, kind 'broken' — Bridges.ts).
 *  - ON IT (IsleBuild.ts): the ruined log hut by the east road, a wrecked pickup, a broken dock and a beached rowboat,
 *    dead trees, a fallen fence, a collapsed tent, crates and barrels, the peak's flag — and THE DAILY CRATE (◆ 200 —
 *    docs/CRATE.md, its spot and pay in proto/crate.json, the server's too); FLOWERS (Flowers.ts); TREES (`isleTrees`).
 * Its numbers: isles.json (events.mjs reads the hill's top; isleheight.mjs the design — the river, the pads, the roads'
 * points). Nothing else in the valley moves: the placers read the lake's mask under it (MapData.placeMask) and keep off
 * it (`onIsle`). ?isle=0: none of it. Local coordinates (u, v): metres east (+x) and +z of (x, z); the start's shore
 * lies toward +v. (isle.ts, the builder IsleBuild.ts — not Isle.ts: Windows' file names don't tell the two apart.)
 */
export interface IsleSpec {
  x: number
  z: number
  /** the bridge's shore end (world x, z — on the start's beach, off the shore road) and its deck's width */
  shore: [number, number]
  w: number
  /** where the bridge comes ashore (local u, v — a level pad at the deck's height, baked) */
  landing: [number, number]
  /** LOOKOUT PEAK's plate: its middle (u, v), its height over the lake's level (level), its radius */
  hill: { u: number; v: number; top: number; topR: number }
  /** the hut (local u, v — its front, the door, toward +v) */
  hut: [number, number]
  /** the wreck (u, v, its turn), the dead trees (u, v, height, seed), the dock (u, v on the shore, its way out over the
   *  water, rad) and the beached boat (u, v, turn) */
  wreck: [number, number, number]
  deadTrees: [number, number, number, number][]
  dock: [number, number, number]
  boat: [number, number, number]
  /** the watchtower on the peak (u, v, turn) */
  tower: [number, number, number]
  /** flower clumps: u, v, kind (Flowers.ts) */
  flowers: [number, number, number][]
  /** the co-op KING OF THE HILL course's name (events.mjs) */
  king: string
}

export const ISLES: Record<string, IsleSpec> = { valley: (ISLES_JSON as unknown as Record<string, IsleSpec>).valley }

/** THE DAILY CRATE (docs/CRATE.md): its spot (world), what it pays, how near takes it — the server reads the same file. */
export const DAILY_CRATE = CRATE as { x: number; z: number; rot: number; coins: number; reach: number; poseReach: number }

export function isleOf(id: string): IsleSpec | null { return ISLES[id] ?? null }

// ---- THE GRID (isleGrid.ts — decoded once): the height over the lake's level and the signed distance to the water
const G = ISLE_GRID
let gH: Float32Array | null = null, gS: Float32Array | null = null
function grid(): [Float32Array, Float32Array] {
  if (!gH || !gS) {
    const bin = (b64: string) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u }
    // (packed by isleheight.mjs: H in 1/64 m from −16 m, each the change from the cell before — a signed byte, or 0x80
    //  and the value's two bytes —; S each the change mod 256)
    const h = bin(ISLE_H), sd = bin(ISLE_S), n = G.nu * G.nv
    gH = new Float32Array(n); gS = new Float32Array(n)
    let k = 0, y = 0, s = 0
    for (let q = 0; q < n; q++) {
      const b = h[k++]
      if (b === 128) { y = h[k] | (h[k + 1] << 8); k += 2 } else y += b > 127 ? b - 256 : b
      gH[q] = y / 64 - 16
      s = (s + sd[q]) & 255; gS[q] = s - 128
    }
  }
  return [gH, gS]
}
/** Bilinear in a grid at local (u, v) — null off it. */
function sample(A: Float32Array, u: number, v: number): number | null {
  const x = (u - G.u0) / G.cell, y = (v - G.v0) / G.cell
  if (x < 0 || y < 0 || x > G.nu - 1 || y > G.nv - 1) return null
  const i = Math.min(G.nu - 2, Math.floor(x)), j = Math.min(G.nv - 2, Math.floor(y)), fx = x - i, fy = y - j, q = j * G.nu + i
  return (A[q] * (1 - fx) + A[q + 1] * fx) * (1 - fy) + (A[q + G.nu] * (1 - fx) + A[q + G.nu + 1] * fx) * fy
}
/** The signed distance to the water's edge at local (u, v) — the lake's or the river's (m: + in the water) — or null off the grid. */
export function isleShore(u: number, v: number): number | null { return sample(grid()[1], u, v) }
/** The island's box (local u, v) — its grid: the land and its bank. */
export function isleBox(): { u0: number; v0: number; u1: number; v1: number } {
  return { u0: G.u0, v0: G.v0, u1: G.u0 + (G.nu - 1) * G.cell, v1: G.v0 + (G.nv - 1) * G.cell }
}
/** How far past the shore the island's bank reaches (m — 1 in 2.4 down to the lake's bed). */
const BANK = 29

/** Is (x, z) on the island or its underwater bank (the placers keep off it, as off the lake it was)? */
export function onIsle(id: string, x: number, z: number): boolean {
  const I = ISLES[id]
  if (!I) return false
  const s = isleShore(x - I.x, z - I.z)
  return s !== null && s < BANK + 1
}

const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** THE GROUND the island asks for at local (u, v) over a lake at `level` — null past its bank (the lake's own; the
 *  caller keeps the higher of the two): the baked grid's. */
export function isleHeight(I: IsleSpec, u: number, v: number, level: number): number | null {
  void I
  const [H, S] = grid(), s = sample(S, u, v)
  if (s === null || s > BANK) return null
  return level + sample(H, u, v)!
}

/** THE MASK the island asks for at local (u, v) — [rock, dryness, wet, forest] 0 … 255 — or null past its shore:
 *  GREEN (dryness 0 — no straw: the user, 2026-12-05), the ROCK where the ground is steep (from ~33° — the peak's faces,
 *  the ridges, the cliffs over the water; its edge broken by a slow noise: crags in the grass, never a grey band),
 *  WET eased over the shore (a hard step read, through the 4 m cells, as a saw-toothed shoreline). */
export function isleMask(I: IsleSpec, u: number, v: number, out: [number, number, number, number]): [number, number, number, number] | null {
  void I
  const [H, S] = grid(), s = sample(S, u, v)
  if (s === null || s > 8) return null
  const wet = Math.round(255 * ss(-3, 2.2, s))
  const h = (du: number, dv: number) => sample(H, u + du, v + dv) ?? 0
  const sl = Math.hypot(h(2, 0) - h(-2, 0), h(0, 2) - h(0, -2)) / 4
  const n = Math.sin(u / 6.3 + 1.7) * Math.sin(v / 7.1 - 0.6) + 0.5 * Math.sin(u / 2.9 - v / 3.7)
  // (a cliff over the water reads rock a little sooner — the bluffs of the user's picture)
  const rock = ss(0.66, 0.86, sl + 0.08 * n + (s > -10 && s < 0 ? 0.1 : 0)) * ss(-0.2, -1.2, s)
  out[0] = Math.round(255 * rock); out[1] = 0; out[2] = wet; out[3] = 0
  return out
}

/** The bridge's line: its shore end, its unit way toward the landing, and its island end at the deck's height `y1` —
 *  where the island's ground comes up to it. */
export function isleBridge(I: IsleSpec, level: number): { ax: number; az: number; dx: number; dz: number; bx: number; bz: number; y1: number } {
  const [ax, az] = I.shore, lx = I.x + I.landing[0], lz = I.z + I.landing[1], L = Math.hypot(lx - ax, lz - az), dx = (lx - ax) / L, dz = (lz - az) / L
  const y1 = level + 1.6
  let t = 0
  for (; t < L; t += 0.25) { const y = isleHeight(I, ax + dx * t - I.x, az + dz * t - I.z, level); if (y !== null && y >= y1 - 0.02) break }
  return { ax, az, dx, dz, bx: ax + dx * t, bz: az + dz * t, y1 }
}

/** LOOKOUT PEAK's HILL POINT — the co-op KING OF THE HILL's ring on the plate (world x, z, y), and the flag at the
 *  plate's edge toward the start's shore (seen from it). */
export function isleKing(I: IsleSpec, level: number): { x: number; z: number; y: number; flag: [number, number] } {
  const H = I.hill, x = I.x + H.u, z = I.z + H.v, a = Math.atan2(I.shore[1] - z, I.shore[0] - x), fr = H.topR - 2.5
  return { x, z, y: level + H.top, flag: [x + Math.cos(a) * fr, z + Math.sin(a) * fr] }
}

/** THE ISLAND'S ROADS (world points, baked with the ground — isleGrid.ts): each line and its bed's height. */
export function isleRoads(I: IsleSpec, level: number): { lines: [number, number][][]; ys: number[][] } {
  return {
    lines: ISLE_ROADS.map((r) => r.pts.map(([u, v]) => [+(I.x + u).toFixed(2), +(I.z + v).toFixed(2)] as [number, number])),
    ys: ISLE_ROADS.map((r) => r.pts.map((p) => level + p[2])),
  }
}

/** THE WAY UP (the opening film's drive — Intro.ts): from the fork by the landing along the east road, then the climb
 *  to Lookout Peak's plate — world points; none if the bake has no such roads. */
export function isleWayUp(I: IsleSpec): [number, number][] {
  const R = (n: string) => ISLE_ROADS.find((r) => r.name === n)?.pts ?? []
  const e = R('east'), c = R('climb')
  return e.length && c.length ? [...e, ...c.slice(1)].map(([u, v]) => [I.x + u, I.z + v] as [number, number]) : []
}

/** The distance from (x, z) to a polyline. */
function lineDist(L: [number, number][], x: number, z: number): number {
  let b = 1e9
  for (let i = 0; i + 1 < L.length; i++) {
    const [ax, az] = L[i], [bx, bz] = L[i + 1], dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    b = Math.min(b, Math.hypot(x - ax - t * dx, z - az - t * dz))
  }
  return b
}

/** THE ISLAND'S TREES (2026-12-05 — the user: "add some trees in the island"; then the heightmap's island, its picture
 *  "forests of green conifers"; "all green … no golden"): world x, z, height, species — Trees.ts' 0 spruce and 6 oak
 *  only, every one green (no larch, birch or aspen: the valley's autumn gold kept off the island) —,
 *  turn, seed, rank — STANDS where a slow noise peaks and a thin scatter between, on a jittered 8 m grid (hashed:
 *  nothing drawn from any shared sequence) — spruce the most, more of them up the slopes —, never on a road (`hw` + 4
 *  m), by the water (10 m in), on rock or a steep slope, on the peak's plate (the king's ring open, 9 m round it) or by
 *  the kit — the hut and the crate, the wreck, the dead trees, the flowers, the bridge's landing, the tower. */
export function isleTrees(I: IsleSpec, level: number, hw: number): number[][] {
  const out: number[][] = [], R = isleRoads(I, level), B = isleBridge(I, level), K = isleKing(I, level)
  const m: [number, number, number, number] = [0, 0, 0, 0]
  const hash = (a: number, b: number, k: number) => { const h = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453; return h - Math.floor(h) }
  const busy: [number, number, number][] = [[I.hut[0], I.hut[1], 13], [I.wreck[0], I.wreck[1], 10], [I.tower[0], I.tower[1], 7],
    [DAILY_CRATE.x - I.x, DAILY_CRATE.z - I.z, 8], [B.bx - I.x, B.bz - I.z, 16], [I.dock[0], I.dock[1], 6], [I.boat[0], I.boat[1], 5],
    ...I.deadTrees.map(([u, v]) => [u, v, 5] as [number, number, number]), ...I.flowers.map(([u, v]) => [u, v, 4] as [number, number, number])]
  const box = isleBox(), Gs = 8
  for (let gv = box.v0; gv <= box.v1; gv += Gs) for (let gu = box.u0; gu <= box.u1; gu += Gs) {
    const u = gu + (hash(gu, gv, 1) - 0.5) * Gs * 0.9, v = gv + (hash(gu, gv, 2) - 0.5) * Gs * 0.9
    const sh = isleShore(u, v)
    if (sh === null || sh > -10) continue
    const y = isleHeight(I, u, v, level)! - level
    // stands where a slow noise peaks (thicker up the slopes); a thin scatter between
    const n = 0.5 + 0.5 * Math.sin(u / 37 + 1.1) * Math.cos(v / 29 - 0.4) + 0.18 * Math.sin(u / 13 - v / 17 + 0.6) + 0.006 * y
    if (hash(gu, gv, 3) > 0.07 + 0.85 * ss(0.48, 0.74, n)) continue
    const x = I.x + u, z = I.z + v
    if (Math.hypot(x - K.x, z - K.z) < I.hill.topR + 9) continue
    if (busy.some(([a, b, r]) => (u - a) ** 2 + (v - b) ** 2 < r * r)) continue
    if (R.lines.some((L) => lineDist(L, x, z) < hw + 4)) continue
    const h = (du: number, dv: number) => isleHeight(I, u + du, v + dv, level) ?? level
    if (Math.hypot(h(2, 0) - h(-2, 0), h(0, 2) - h(0, -2)) / 4 > 0.55) continue
    if (!isleMask(I, u, v, m) || m[0] > 70) continue
    const k = hash(gu, gv, 4), sp = k < 0.74 + 0.006 * y ? 0 : 6
    const H = sp === 0 ? 8 + 12 * Math.pow(hash(gu, gv, 5), 0.8) : (8 + 6 * hash(gu, gv, 5)) * 0.95
    out.push([+x.toFixed(2), +z.toFixed(2), +H.toFixed(2), sp, hash(gu, gv, 6) * Math.PI * 2, hash(gu, gv, 7), hash(gu, gv, 8)])
  }
  return out
}
