import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import type { MapData, OutPlace } from './MapData'
import { createGreatLeafTexture, LEAF_GLSL } from './leafTexture'
import { PLANT_VALUE_GLSL } from './paint'

/**
 * THE WORLD TREE, AS A TREE (2026-12-10 — the user: "make the World Tree look more realistic, like the other trees …
 * like the big tree in Genshin Impact"; the one before — Wonders.ts worldTree, `?wtree=old` — was a faceted post with
 * straight plank boughs and a crown of separate dotted balls).
 *
 *   THE WOOD   one smooth mesh (indexed, its normals round): a fluted TRUNK flaring into seven buttresses that run on
 *              as the seven ROOTS along the land's ridges (the same angles — wilds.py), swelling where it divides;
 *              twelve great LIMBS leaving it at different heights, each curving out and then up, gnarled, to the
 *              heart of its own lobe of leaves; each limb forks into BRANCHES and those into TWIGS, one into every
 *              leaf mass — nothing in the crown hangs in the air. BARK in the shader: long ridges along every limb
 *              (the paint texture's strokes, mapped without stretch: a tile as long as it is wide whatever the limb's
 *              girth), dark furrows, a relief from it up close, moss on what faces up and on the foot. Under the crown
 *              it stands in the crown's shade when the sun is high.
 *   THE CROWN  twelve LOBES (six round the rim, two low ones drooping, three upper, one at the top) — a broad dome
 *              wider than it is tall, sky between the lobes, the limbs seen going into them. A lobe is ~17 leaf
 *              masses over its top and rim; a mass is LEAF SPRAYS all through (the same day's second round — "just
 *              a blob and some normal leaves on it": the leafy ball under a few cards went): shingles and fins of
 *              its own texture's big overlapping leaves (leafTexture `createGreatLeafTexture`), a small dark leafy
 *              heart inside — every one lit by its own roundness, its lobe's and the crown's, at its corners: a
 *              light top and a shaded underside to each, the layered look of a great broadleaf. Gold where the
 *              light takes it.
 *
 * Two draws (the wood ~14 k triangles, the crown ~31 k — 217 leaf masses, ~2 300 cards), culled with the wonders' parts;
 * as fast as the tree before it (abq.mjs wtree / wtfar / wtair). Everything in the tree's own
 * units (a 150 m tree) × K.
 */
type V3 = GFX.Vector3
const v3 = (x: number, y: number, z: number) => new GFX.Vector3(x, y, z)
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const table = (X: number[], Y: number[], x: number) => {
  if (x <= X[0]) return Y[0]
  for (let i = 1; i < X.length; i++) if (x <= X[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * ((x - X[i - 1]) / (X[i] - X[i - 1]))
  return Y[Y.length - 1]
}

export interface WorldTreePad { c: V3; r: number; flat: number }
export interface WorldTreeBuilt {
  wood: GFX.Mesh
  crown: GFX.Mesh
  woodBox: GFX.Box3
  crownBox: GFX.Box3
  /** the leaf masses (the lamps hang under them, the leaves fall from them) */
  pads: WorldTreePad[]
  /** the trunk's head */
  top: V3
  tris: { wood: number; crown: number }
}

/** A curve through `ctrl` (uniform Catmull-Rom), n pieces; then GNARLED: pushed off its line by two slow waves (none
 *  at its ends), `gnarl` × its length. */
function curve(ctrl: V3[], n: number, gnarl: number, rnd: () => number): V3[] {
  const out: V3[] = [], m = ctrl.length - 1
  for (let i = 0; i <= n; i++) {
    const f = (i / n) * m, k = Math.min(m - 1, Math.floor(f)), u = f - k, u2 = u * u, u3 = u2 * u
    const p0 = ctrl[Math.max(0, k - 1)], p1 = ctrl[k], p2 = ctrl[k + 1], p3 = ctrl[Math.min(m, k + 2)]
    const c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (-a + d) * u + (2 * a - 5 * b + 4 * d - e) * u2 + (-a + 3 * b - 3 * d + e) * u3)
    out.push(v3(c(p0.x, p1.x, p2.x, p3.x), c(p0.y, p1.y, p2.y, p3.y), c(p0.z, p1.z, p2.z, p3.z)))
  }
  if (gnarl > 0) {
    const a = out[0], b = out[n], L = a.distanceTo(b), t = new GFX.Vector3().subVectors(b, a).normalize()
    const u = new GFX.Vector3().crossVectors(Math.abs(t.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0), t).normalize(), w = new GFX.Vector3().crossVectors(t, u)
    const p1 = rnd() * 6.28, p2 = rnd() * 6.28, f1 = 1.5 + rnd() * 1.5, f2 = 2.5 + rnd() * 2
    for (let i = 1; i < n; i++) {
      const s = i / n, env = Math.sin(Math.PI * s) * L * gnarl
      out[i].addScaledVector(u, Math.sin(s * f1 * 6.28 + p1) * env).addScaledVector(w, Math.sin(s * f2 * 6.28 + p2) * env * 0.7)
    }
  }
  return out
}

/** The bark's tile (m): round a limb a whole number of these, as long as wide. */
const BARK_TILE = 140

/** THE WOOD's geometry: tubes with round normals, the bark's coordinates laid without stretch. */
class Wood {
  readonly pos: number[] = []
  readonly nor: number[] = []
  /** along (tiles), round (tiles), under the crown (0 open … 1 inside it), moss (0 … 1) */
  readonly bark: number[] = []
  readonly idx: number[] = []
  readonly box = new GFX.Box3()
  private n = 0
  constructor(private readonly rnd: () => number) {}

  /** A TUBE along `path`, `sides` round, its radius at each point `rad` × shape(i, angle) (a buttress, a flute), its
   *  section scaled [across, up] by squash(i) (a root's fin by the trunk); closed at its far end. `world`: the rings
   *  level and the angle the world's (x = cos, z = sin) — the trunk, whose buttresses stand on the land's ridges. */
  tube(path: V3[], rad: number[], sides: number, o: { shape?: (i: number, a: number) => number; squash?: (i: number) => [number, number]; under: (p: V3) => number; moss: (p: V3, i: number) => number; world?: boolean }): void {
    const n = path.length, rings: V3[][] = [], T: V3[] = []
    let ref = v3(0, 1, 0)
    for (let k = 0; k < n; k++) {
      const t = new GFX.Vector3().subVectors(path[Math.min(n - 1, k + 1)], path[Math.max(0, k - 1)]).normalize()
      T.push(t)
      let u: V3, w: V3
      if (o.world) { u = v3(1, 0, 0); w = v3(0, 0, 1) } else {
        if (Math.abs(t.dot(ref)) > 0.92) ref = Math.abs(t.y) > 0.7 ? v3(1, 0, 0) : v3(0, 1, 0)
        u = new GFX.Vector3().crossVectors(ref, t).normalize(); w = new GFX.Vector3().crossVectors(t, u).normalize()
        ref = w.clone()                                  // (the frame carried along: no twist where the limb turns)
      }
      const [su, sw] = o.squash ? o.squash(k) : [1, 1], ring: V3[] = []
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2, r = rad[k] * (o.shape ? o.shape(k, a) : 1), cu = Math.cos(a) * r * su, cw = Math.sin(a) * r * sw
        ring.push(v3(path[k].x + u.x * cu + w.x * cw, path[k].y + u.y * cu + w.y * cw, path[k].z + u.z * cu + w.z * cw))
      }
      rings.push(ring)
    }
    // the bark's coordinates: round by the ring's own arc length (a whole number of tiles), along by as much a metre
    // as round — a tile as long as it is wide at every girth
    const perim = rings.map((r) => r.reduce((s, p, i) => s + p.distanceTo(r[(i + 1) % sides]), 0))
    const m = Math.max(1, Math.round(perim[0] / BARK_TILE)), pMin = perim[0] * 0.3
    let along = this.rnd() * 7
    const base = this.n, e1 = new GFX.Vector3(), e2 = new GFX.Vector3(), nn = new GFX.Vector3()
    for (let k = 0; k < n; k++) {
      if (k) along += (path[k].distanceTo(path[k - 1]) * m) / Math.max(pMin, 0.5 * (perim[k] + perim[k - 1]))
      let arc = 0
      for (let s = 0; s <= sides; s++) {
        const s0 = s % sides, p = rings[k][s0]
        // (round: its neighbours round the ring × its neighbours along the limb, turned outward)
        e1.subVectors(rings[k][(s0 + 1) % sides], rings[k][(s0 + sides - 1) % sides])
        e2.subVectors(rings[Math.min(n - 1, k + 1)][s0], rings[Math.max(0, k - 1)][s0])
        nn.crossVectors(e1, e2)
        if (nn.lengthSq() < 1e-12) nn.subVectors(p, path[k])
        nn.normalize()
        if (nn.dot(e1.subVectors(p, path[k])) < 0) nn.negate()
        this.pos.push(p.x, p.y, p.z); this.nor.push(nn.x, nn.y, nn.z)
        this.bark.push(along, (arc / Math.max(1e-6, perim[k])) * m, o.under(p), o.moss(p, k))
        this.box.expandByPoint(p)
        if (s < sides) arc += p.distanceTo(rings[k][(s0 + 1) % sides])
      }
    }
    this.n += n * (sides + 1)
    // (wound outward: tried on its first piece)
    const A = rings[0][0], B = rings[0][1], C = rings[1][1]
    const out = e1.subVectors(B, A).cross(e2.subVectors(C, A)).dot(nn.subVectors(A, path[0])) >= 0
    for (let k = 0; k + 1 < n; k++) for (let s = 0; s < sides; s++) {
      const a = base + k * (sides + 1) + s, b = a + 1, c = a + sides + 2, d = a + sides + 1
      if (out) this.idx.push(a, b, c, a, c, d); else this.idx.push(a, c, b, a, d, c)
    }
    // its end closed: a point a little on
    const tipAt = path[n - 1].clone().addScaledVector(T[n - 1], rad[n - 1] * 0.6), tip = this.n++
    this.pos.push(tipAt.x, tipAt.y, tipAt.z); this.nor.push(T[n - 1].x, T[n - 1].y, T[n - 1].z)
    this.bark.push(along + 0.05, m * 0.5, o.under(tipAt), o.moss(tipAt, n - 1))
    const last = base + (n - 1) * (sides + 1)
    for (let s = 0; s < sides; s++) { if (out) this.idx.push(last + s, last + s + 1, tip); else this.idx.push(last + s, tip, last + s + 1) }
  }
}

/** An icosphere's corners and faces, subdivided once (42 corners, 80 faces) — a leaf mass's heart. */
const BALL = (() => {
  const t = (1 + Math.sqrt(5)) / 2
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(([x, y, z]) => v3(x, y, z).normalize())
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  const mid = new Map<string, number>(), faces: [number, number, number][] = []
  const half = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`
    let i = mid.get(key)
    if (i === undefined) { i = V.length; V.push(V[a].clone().add(V[b]).normalize()); mid.set(key, i) }
    return i
  }
  for (const [a, b, c] of F) { const ab = half(a, b), bc = half(b, c), ca = half(c, a); faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]) }
  return { V, faces }
})()

interface Lobe { c: V3; rho: number; flat: number; az: number; attachY: number; r0: number }
interface Pad extends WorldTreePad { lobe: Lobe; core: boolean }

export function buildWorldTree(map: MapData, atmos: Atmosphere, p: OutPlace): WorldTreeBuilt {
  const K = (p.h ?? 150) / 150, ox = p.x, oz = p.z, oy = map.height(p.x, p.z) - 1.5
  let sd = 0x7ee5 ^ ((p.seed ?? 0) * 2654435761)
  const rnd = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  /** the tree's units → the world */
  const P = (x: number, y: number, z: number) => v3(ox + x * K, oy + y * K, oz + z * K)
  /** a world point's height in the tree's units */
  const yU = (q: V3) => (q.y - oy) / K
  const lean = (y: number): [number, number] => [1.6 * Math.sin(y / 34), 1.2 * Math.sin(y / 27 + 1)]
  const axis = (y: number) => P(lean(y)[0], y, lean(y)[1])
  // (the buttresses stand where the land's seven root ridges leave the trunk — wilds.py: cos(7a + 2 sin(d / 70) + 0.6))
  const rootAngle = (k: number, d: number) => (2 * Math.PI * k - 0.6 - 2 * Math.sin(d / (70 * K))) / 7
  const wood = new Wood(rnd)
  // under the crown: the foot open to a low sun, the head inside the leaves
  const under = (q: V3) => sstep(26, 64, yU(q))

  // ------------------------------------------------------------------------------------------------ THE TRUNK
  // 60 m of it: seven buttresses at its foot (each on its ridge, turning a little as they climb), five broad flutes
  // above, a swelling where the limbs leave
  const TY = [-6, 0, 1.5, 3, 5, 7.5, 10, 13, 17, 21, 26, 31, 36, 41, 46, 51, 56, 60, 63]
  const trunkR = (y: number) => table([0, 3, 7, 13, 21, 31, 42, 52, 62], [15.5, 13.6, 11.8, 10.3, 9.3, 8.7, 8.3, 8.4, 8.9], Math.max(0, y)) + 1.5 * sstep(42, 57, y) - 5.2 * sstep(58.5, 63, y)
  const a7 = rootAngle(0, 14 * K)
  wood.tube(TY.map(axis), TY.map((y) => trunkR(y) * K), 70, {
    world: true, under,
    moss: (q) => 0.25 + 0.7 * (1 - sstep(3, 28, yU(q))),
    shape: (i, a) => {
      const y = Math.max(0, TY[i])
      const butt = 0.46 * Math.max(0, 1 - y / 28) ** 1.8 * Math.max(0, Math.cos(7 * (a - a7 - 0.004 * y))) ** 1.6
      const flute = sstep(6, 24, y) * (0.07 * Math.cos(5 * a + 0.085 * y + 1.3) + 0.035 * Math.cos(11 * a - 0.06 * y + 0.4)) + 0.03 * Math.cos(3 * a + 0.05 * y)
      return 1 + butt + flute
    },
  })
  // … its ROOTS: one out of each buttress's toe, down and out along its ridge, sinking into the ground 56 m out
  for (let k = 0; k < 7; k++) {
    const D = [10, 12.5, 15, 18, 21, 25, 30, 36, 42, 49, 56], path: V3[] = [], rad: number[] = []
    const ph = rnd() * 6.28
    for (const d of D) {
      const a = rootAngle(k, d * K), x = ox + Math.cos(a) * d * K, z = oz + Math.sin(a) * d * K
      const r = (table([10, 12, 20, 30, 42, 56], [5.0, 4.7, 3.7, 2.7, 1.8, 0.6], d) * (1 + 0.09 * Math.sin(d * 0.45 + ph))) * K
      path.push(v3(x, map.height(x, z) + r * (0.35 - 0.9 * sstep(16, 56, d)) + 4 * K * (1 - sstep(10, 20, d)) ** 2, z))
      rad.push(r)
    }
    wood.tube(path, rad, 10, {
      under, moss: () => 0.85,
      squash: (i) => [1, 1 + 0.25 * (1 - sstep(10, 22, D[i]))],
      shape: (i, a) => 1 + 0.07 * Math.sin(3 * a + D[i] * 0.3 + ph),
    })
  }

  // ------------------------------------------------------------------------------------------------ THE CROWN'S PLAN
  // twelve lobes: six round the rim, two low and drooping between them, three upper, one on top
  const lobes: Lobe[] = []
  const lobe = (az: number, r: number, y: number, rho: number, flat: number, attachY: number, r0: number) =>
    lobes.push({ c: v3(lean(60)[0] + Math.cos(az) * r, y, lean(60)[1] + Math.sin(az) * r), rho, flat, az, attachY, r0 })
  for (let k = 0; k < 6; k++) lobe((k / 6) * Math.PI * 2 + 0.3 + (rnd() - 0.5) * 0.32, 60 + 10 * rnd(), 88 + 12 * rnd(), 34 + 6 * rnd(), 0.6 + 0.06 * rnd(), 45 + 11 * rnd(), 5.0 + 0.6 * rnd())
  for (let k = 0; k < 2; k++) lobe((k / 2) * Math.PI * 2 + 0.3 + Math.PI / 6 + (rnd() - 0.5) * 0.5 + 1.05, 76 + 6 * rnd(), 69 + 5 * rnd(), 22 + 3 * rnd(), 0.56, 37 + 5 * rnd(), 3.5)
  for (let k = 0; k < 3; k++) lobe((k / 3) * Math.PI * 2 + 1.25 + (rnd() - 0.5) * 0.5, 27 + 9 * rnd(), 115 + 9 * rnd(), 31 + 4 * rnd(), 0.62, 54 + 4 * rnd(), 4.5)
  lobe(rnd() * 6.28, 4, 135, 30, 0.62, 58, 6.2)

  const pads: Pad[] = []
  const hubs: V3[] = [], ownPads: Pad[][] = []
  for (const L of lobes) {
    const own: Pad[] = [], n = Math.round(9 + L.rho * 0.24), ph = rnd() * 6.28, cosMax = Math.cos((118 * Math.PI) / 180)
    for (let i = 0; i < n; i++) {
      // (over its top and rim — a golden spiral down to a little under its waist; the low ones out further: a rim that hangs)
      const ct = 1 - ((i + 0.5) / n) * (1 - cosMax), st = Math.sqrt(1 - ct * ct), a = i * 2.39996 + ph
      const j = (0.66 + 0.1 * rnd()) * (ct < 0 ? 1.1 : 1)
      own.push({ c: v3(L.c.x + st * Math.cos(a) * L.rho * j, L.c.y + ct * L.rho * L.flat * j, L.c.z + st * Math.sin(a) * L.rho * j), r: L.rho * (0.37 + 0.12 * rnd()), flat: 0.62 + 0.2 * rnd(), lobe: L, core: false })
    }
    // (its heart: one big mass — no sky through the lobe's middle)
    own.push({ c: v3(L.c.x, L.c.y - 0.1 * L.rho * L.flat, L.c.z), r: L.rho * 0.52, flat: 0.62, lobe: L, core: true })
    ownPads.push(own)
    pads.push(...own)
    hubs.push(v3(L.c.x, L.c.y - 0.3 * L.rho * L.flat, L.c.z))
  }

  // ------------------------------------------------------------------------------------------------ THE LIMBS
  const U = (q: V3) => P(q.x, q.y, q.z)
  for (const [li, L] of lobes.entries()) {
    const S = v3(lean(L.attachY)[0], L.attachY, lean(L.attachY)[1]), E = hubs[li]
    const hx0 = E.x - S.x, hz0 = E.z - S.z, D = Math.hypot(hx0, hz0) || 1, hx = hx0 / D, hz = hz0 / D, rise = E.y - S.y
    const side = (rnd() - 0.5) * 0.24 * D, bow = L.attachY < 44 ? 0.13 * D : -0.05 * D   // (the low ones arch up and hang at their ends)
    // out of the trunk nearly level, on and down a little under its own weight, then up into its lobe
    const ctrl = D > 16
      ? [S, v3(S.x + hx * 12, S.y + 2.5, S.z + hz * 12), v3(S.x + hx * D * 0.5 - hz * side, S.y + rise * 0.26 + bow, S.z + hz * D * 0.5 + hx * side), v3(S.x + hx * D * 0.82 - hz * side * 0.4, S.y + rise * 0.66 + Math.max(0, bow) * 0.7, S.z + hz * D * 0.82 + hx * side * 0.4), E]
      : [S, v3(S.x + hx * D * 0.5 + 2.5, S.y + rise * 0.35, S.z + hz * D * 0.5 - 2), v3(S.x + hx * D * 0.8 - 2, S.y + rise * 0.7, S.z + hz * D * 0.8 + 1.5), E]   // (the leader: straight on up)
    const N1 = 11, prim = curve(ctrl, N1, 0.022, rnd)
    const pr = prim.map((_, i) => { const t = i / N1; return L.r0 * (1 - 0.6 * t ** 0.9) * (1 + 0.45 * (1 - sstep(0, 0.16, t))) })
    wood.tube(prim.map(U), pr.map((r) => r * K), 12, { under, moss: () => 0.55, shape: (i, a) => 1 + 0.06 * Math.sin(3 * a + i * 0.9 + li) + 0.04 * Math.sin(5 * a - i * 0.6) })
    // its BRANCHES: the lobe's leaf masses in four groups round it, a branch to each group's middle, leaving the limb
    // at four places up its outer half
    const own = ownPads[li].filter((q) => !q.core).sort((a, b) => Math.atan2(a.c.z - L.c.z, a.c.x - L.c.x) - Math.atan2(b.c.z - L.c.z, b.c.x - L.c.x))
    const G = L.rho > 26 ? 4 : 3, T0 = [0.52, 0.66, 0.8, 0.93]
    for (let g = 0; g < G; g++) {
      const grp = own.slice(Math.floor((g * own.length) / G), Math.floor(((g + 1) * own.length) / G))
      if (!grp.length) continue
      const Q = grp.reduce((s, q) => s.add(q.c), v3(0, 0, 0)).multiplyScalar(1 / grp.length)
      const i0 = Math.round(T0[(g + li) % G] * N1), A = prim[i0]
      const X = v3(E.x + (Q.x - E.x) * 0.6, E.y + (Q.y - E.y) * 0.6 - 0.1 * L.rho * L.flat, E.z + (Q.z - E.z) * 0.6)
      const len = A.distanceTo(X), sw = (rnd() - 0.5) * 0.3 * len
      const mid = v3((A.x + X.x) / 2 + sw * hz, (A.y + X.y) / 2 - 0.08 * len, (A.z + X.z) / 2 - sw * hx)
      const N2 = 5, sec = curve([A, mid, X], N2, 0.03, rnd), r2 = Math.max(1.5, pr[i0] * 0.55)
      wood.tube(sec.map(U), sec.map((_, i) => (r2 * (1 - 0.6 * (i / N2)) + 0.25) * K), 7, { under, moss: () => 0.4 })
      // … and its TWIGS, one into each leaf mass
      for (const q of grp) {
        const from = sec[N2 - (rnd() < 0.5 ? 1 : 0)], l3 = from.distanceTo(q.c)
        const tw = curve([from, v3((from.x + q.c.x) / 2, (from.y + q.c.y) / 2 - 0.1 * l3, (from.z + q.c.z) / 2), q.c], 2, 0, rnd)
        wood.tube(tw.map(U), [0.95, 0.7, 0.4].map((r) => r * K), 4, { under, moss: () => 0.2 })
      }
    }
  }

  // ------------------------------------------------------------------------------------------------ THE LEAVES
  const top = axis(60), centre = v3(top.x, oy + 78 * K, top.z), lo = oy + 60 * K, hi = oy + 154 * K
  const pos: number[] = [], nor: number[] = [], lf: number[] = [], tone: number[] = [], idx: number[] = []
  const box = new GFX.Box3()
  const world: { c: V3; r: number; flat: number; lc: V3; lr: number }[] = pads.map((q) => ({ c: U(q.c), r: q.r * K, flat: q.flat, lc: U(q.lobe.c), lr: q.lobe.rho * K }))
  const tmp = new GFX.Vector3(), tm2 = new GFX.Vector3(), tm3 = new GFX.Vector3()
  /** how a point of a leaf mass is lit — its normal (the mass's own roundness, its lobe's, the crown's; tilted up), its
   *  shade (under the mass, deep in the lobe, low in the crown), its gold */
  const lit = (q: V3, w: (typeof world)[number], out: V3): [number, number, number] => {
    tmp.set((q.x - w.c.x), (q.y - w.c.y) / (w.flat * w.flat), (q.z - w.c.z)).normalize()
    tm2.set(q.x - w.lc.x, q.y - (w.lc.y - 0.35 * w.lr), q.z - w.lc.z).normalize()
    tm3.subVectors(q, centre).normalize()
    out.set(0.42 * tmp.x + 0.33 * tm2.x + 0.25 * tm3.x, 0.42 * tmp.y + 0.33 * tm2.y + 0.25 * tm3.y + 0.22, 0.42 * tmp.z + 0.33 * tm2.z + 0.25 * tm3.z).normalize()
    const h01 = clamp01((q.y - lo) / (hi - lo))
    const dl = Math.hypot(q.x - w.lc.x, (q.y - w.lc.y) / 0.6, q.z - w.lc.z) / w.lr
    const ao = (0.3 + 0.7 * (0.5 + 0.5 * tmp.y)) * (0.42 + 0.58 * sstep(0.35, 1.05, dl)) * (0.74 + 0.26 * h01)
    // (gold: slow patches through the crown, on what faces the sky)
    const gn = 0.5 + 0.25 * (Math.sin(q.x / (31 * K) + 1.7 * Math.sin(q.z / (43 * K))) + Math.sin(q.z / (27 * K) + 1.3 * Math.sin(q.y / (35 * K)) + 2))
    return [0.3 + 0.8 * ao, sstep(0.6, 0.9, gn) * sstep(0, 0.6, out.y) * 0.6, h01]
  }
  const nn = new GFX.Vector3()
  // THE LEAVES (2026-12-10, later — the user: "leaves are just a blob and some normal leaves on it; I need it exactly
  // like leaves"): a mass is LEAF SPRAYS all through — cards of the great tree's own clusters (leafTexture
  // `createGreatLeafTexture`: big pointed leaves lying over one another, solid in the middle, their points its edge):
  //   SHINGLES  over its skin, each facing out and tipped its own way — the mass's face is leaves over leaves;
  //   FINS      standing out of it edge to the mass (the card's plane through the mass's middle) — its outline from
  //             any side is whole sprays, never a ball's rim;
  // none where it lies inside another mass or faces into its own lobe. Drawn the OUTERMOST FIRST (what is behind them
  // is not shaded twice), then each mass's small dark HEART (a ball at 0.56 of it: the crown's inside between the
  // sprays, never the sky through a mass's middle).
  const OCT = 0.96 / Math.cos(Math.PI / 8)
  interface Card { c: V3; a1: V3; a2: V3; h: number; lz: number; w: (typeof world)[number]; key: number }
  const cards: Card[] = []
  for (const [mi, w] of world.entries()) {
    tm2.set(w.lc.x - w.c.x, (w.lc.y - 0.2 * w.lr) - w.c.y, w.lc.z - w.c.z)
    const lin = tm2.length(), inX = tm2.x / (lin || 1), inY = tm2.y / (lin || 1), inZ = tm2.z / (lin || 1)
    const add = (d: V3, depth: number, fn: V3, h: number) => {
      const c = v3(w.c.x + d.x * w.r * depth, w.c.y + d.y * w.r * w.flat * depth, w.c.z + d.z * w.r * depth)
      for (let j = 0; j < world.length; j++) {
        if (j === mi) continue
        const o = world[j]
        if (Math.hypot((c.x - o.c.x) / o.r, (c.y - o.c.y) / (o.r * o.flat), (c.z - o.c.z) / o.r) < 0.63) return   // (inside another mass's heart: never seen)
      }
      // (never flat to the sky: edge-on from the ground it's a streak)
      if (Math.abs(fn.y) > 0.68) { fn.y = Math.sign(fn.y) * 0.68; const l = Math.hypot(fn.x, fn.z) || 1, q = Math.sqrt(1 - 0.68 * 0.68) / l; fn.x *= q; fn.z *= q; if (l < 1e-3) fn.x = 0.73 }
      const uu = new GFX.Vector3().crossVectors(fn, Math.abs(fn.y) < 0.95 ? v3(0, 1, 0) : v3(1, 0, 0)).normalize(), vv = new GFX.Vector3().crossVectors(fn, uu)
      const spin = rnd() * Math.PI * 2
      cards.push({ c, a1: uu.clone().multiplyScalar(Math.cos(spin)).addScaledVector(vv, Math.sin(spin)), a2: uu.clone().multiplyScalar(-Math.sin(spin)).addScaledVector(vv, Math.cos(spin)), h, lz: 1 + Math.floor(rnd() * 4) + rnd() * 0.9, w, key: Math.hypot(c.x - centre.x, (c.y - centre.y) * 1.3, c.z - centre.z) })
    }
    // the shingles: a golden spiral over it
    const nS = 13, ph0 = rnd() * 6.28
    for (let k = 0; k < nS; k++) {
      const zz = 1 - (2 * (k + 0.5)) / nS, rr = Math.sqrt(1 - zz * zz), ph = k * 2.39996 + ph0
      const d = v3(Math.cos(ph) * rr, zz, Math.sin(ph) * rr)
      const jx = rnd(), jy = rnd(), jz = rnd(), dep = 0.8 + 0.16 * rnd(), hh = w.r * (0.5 + 0.14 * rnd())
      // (not on the side that faces into its lobe — behind the lobe's other masses from outside; but its UNDERSIDE
      //  always: from the ground under the tree that is what you look up at)
      if (d.y > -0.25 && lin > 0.2 * w.lr && d.x * inX + d.y * inY + d.z * inZ > 0.15) continue
      add(d, dep, v3(d.x + (jx - 0.5) * 0.9, d.y / w.flat * 0.8 + (jy - 0.5) * 0.9, d.z + (jz - 0.5) * 0.9).normalize(), hh)
    }
    // the fins: round its outward side, each standing out of it
    const nF = 7
    for (let k = 0; k < nF; k++) {
      const zz = 0.85 - (1.6 * (k + 0.5)) / nF, rr = Math.sqrt(1 - zz * zz), ph = k * 2.39996 + ph0 + 1.3
      const d = v3(Math.cos(ph) * rr, zz, Math.sin(ph) * rr)
      const side = v3(rnd() - 0.5, (rnd() - 0.5) * 0.6, rnd() - 0.5), dep = 0.9 + 0.12 * rnd(), hh = w.r * (0.42 + 0.14 * rnd())
      if (lin > 0.2 * w.lr && d.x * inX + d.y * inY + d.z * inZ > -0.05) continue
      const fn = new GFX.Vector3().crossVectors(d, side)
      if (fn.lengthSq() < 1e-4) continue
      add(d, dep, fn.normalize(), hh)
    }
  }
  cards.sort((a, b) => b.key - a.key)
  for (const cd of cards) {
    const [ao, gold, h01] = lit(cd.c, cd.w, nn)
    const base = pos.length / 3
    for (let q = 0; q < 8; q++) {
      const an = (q + 0.5) * (Math.PI / 4), ua = Math.cos(an) * OCT, vb = Math.sin(an) * OCT
      const x = cd.c.x + (cd.a1.x * ua + cd.a2.x * vb) * cd.h, y = cd.c.y + (cd.a1.y * ua + cd.a2.y * vb) * cd.h, z = cd.c.z + (cd.a1.z * ua + cd.a2.z * vb) * cd.h
      pos.push(x, y, z); nor.push(nn.x, nn.y, nn.z); lf.push(ua, vb, cd.lz); tone.push(Math.min(1.1, ao * 1.04), gold, h01)
      box.expandByPoint(tmp.set(x, y, z))
    }
    for (let q = 1; q < 7; q++) idx.push(base, base + q, base + q + 1)
  }
  for (const [mi, w] of world.entries()) {
    const base = pos.length / 3
    for (const u of BALL.V) {
      const hh = Math.sin(u.x * 127.1 + u.y * 311.7 + u.z * 74.7 + mi * 13.37) * 43758.5453, k = 0.56 * (1 + (hh - Math.floor(hh) - 0.5) * 0.3)
      const q = v3(w.c.x + u.x * w.r * k, w.c.y + u.y * w.r * w.flat * k, w.c.z + u.z * w.r * k)
      const [ao, gold, h01] = lit(q, w, nn)
      pos.push(q.x, q.y, q.z); nor.push(nn.x, nn.y, nn.z); lf.push(u.x, u.z, 0); tone.push(ao, gold, h01)
      box.expandByPoint(q)
    }
    for (const [a, b, c] of BALL.faces) {
      // (wound outward)
      const i0 = (base + a) * 3, i1 = (base + b) * 3, i2 = (base + c) * 3
      tmp.set(pos[i1] - pos[i0], pos[i1 + 1] - pos[i0 + 1], pos[i1 + 2] - pos[i0 + 2]).cross(tm2.set(pos[i2] - pos[i0], pos[i2 + 1] - pos[i0 + 1], pos[i2 + 2] - pos[i0 + 2]))
      if (tmp.dot(tm2.set(pos[i0] - w.c.x, pos[i0 + 1] - w.c.y, pos[i0 + 2] - w.c.z)) >= 0) idx.push(base + a, base + b, base + c); else idx.push(base + a, base + c, base + b)
    }
  }

  const gw = new GFX.BufferGeometry()
  gw.setAttribute('position', new GFX.Float32BufferAttribute(wood.pos, 3))
  gw.setAttribute('normal', new GFX.Float32BufferAttribute(wood.nor, 3))
  gw.setAttribute('aBark', new GFX.Float32BufferAttribute(wood.bark, 4))
  gw.setIndex(wood.idx); gw.computeBoundingBox(); gw.computeBoundingSphere()
  const woodMesh = new GFX.Mesh(gw, new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { ...atmos.uniforms }, vertexShader: BARK_VERT, fragmentShader: BARK_FRAG }))
  const gc = new GFX.BufferGeometry()
  gc.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  gc.setAttribute('normal', new GFX.Float32BufferAttribute(nor, 3))
  gc.setAttribute('aLeaf', new GFX.Float32BufferAttribute(lf, 3))
  gc.setAttribute('aTone', new GFX.Float32BufferAttribute(tone, 3))
  gc.setIndex(idx); gc.computeBoundingBox(); gc.computeBoundingSphere()
  const crownMesh = new GFX.Mesh(gc, new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { ...atmos.uniforms, uLeafTex: { value: createGreatLeafTexture() } }, side: GFX.DoubleSide, vertexShader: CROWN_VERT, fragmentShader: CROWN_FRAG }))
  return { wood: woodMesh, crown: crownMesh, woodBox: wood.box, crownBox: box, pads: world.map((w) => ({ c: w.c, r: w.r, flat: w.flat })), top, tris: { wood: wood.idx.length / 3, crown: idx.length / 3 } }
}

const BARK_VERT = /* glsl */ `
${ATMOS_GLSL}
in vec4 aBark;    // along, round (the bark's tiles), under the crown (0…1), moss (0…1)
out vec3 vWorld;
out vec3 vN;
out vec4 vBark;
void main() {
  vWorld = position;
  vN = normal;
  vBark = aBark;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`

/** The bark: ridges along the limb (the paint texture's strokes — they run along its u), furrows between them, a
 *  relief from them near by; moss on what faces up; in the crown's shade when the sun stands high. */
const BARK_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec3 vWorld;
in vec3 vN;
in vec4 vBark;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamPos - vWorld);
  float dist = distance(uCamPos, vWorld);
  vec2 uv = vBark.xy;
  float s1 = texture(uNoise, uv).b, s2 = texture(uNoise, uv * 2.0 + vec2(0.37, 0.0)).b;
  vec2 bl = texture(uNoise, uv * 0.5 + 0.11).rg;
  float h = s1 * 0.62 + s2 * 0.38;
  // (the relief: the ridges' slope across the screen turned into the surface's — none far away, where it would crawl)
  float near = (1.0 - smoothstep(260.0, 700.0, dist)) * smoothstep(0.05, 0.4, dot(N, V));
  if (near > 0.0) {
    vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld);
    float dhx = dFdx(h), dhy = dFdy(h);
    vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    N = normalize(abs(det) * N - 1.7 * near * grad);
  }
  float furrow = smoothstep(0.5, 0.36, h), ridge = smoothstep(0.5, 0.72, h);
  vec3 albedo = mix(vec3(0.165, 0.122, 0.09), vec3(0.26, 0.205, 0.15), ridge);
  albedo = mix(albedo, vec3(0.062, 0.045, 0.036), furrow * 0.85);
  albedo *= 0.8 + 0.4 * bl.x;
  // moss: on what faces up, in blotches; the foot and the roots green with it
  float mo = vBark.w * smoothstep(0.3, 0.72, N.y * 0.5 + 0.36 + (bl.y - 0.5) * 1.2) * (1.0 - 0.5 * furrow);
  albedo = mix(albedo, vec3(0.105, 0.17, 0.05) * (0.75 + 0.5 * bl.x), mo * 0.85);
  // in the crown's shade: whole under a high sun; a low sun comes in under it to the trunk's foot
  float high = smoothstep(0.3, 0.75, uSunDir.y);
  float sun = mix(mix(1.0, 0.4, vBark.z), 0.24, high);
  float ao = mix(0.92, 0.55, vBark.z) * (1.0 - 0.35 * furrow);
  vec3 c = shade(albedo, N, V, 0.9, 0.03, ao, sun, 0.25);
  gl_FragColor = vec4(applyAtmos(c, vWorld), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** The leaves: swaying a little (more toward the crown's top). LIT AND HAZED HERE, at the corners (2026-12-10 — abq.mjs
 *  wtfar: sprays that are solid leaves shaded and hazed every pixel of every layer cost +0.14 ms; a spray is lit as
 *  one piece anyway, and the haze over 30 m is the same): the light on it (for a white leaf — the pixel's own colour
 *  times it) and the haze's two halves (what it adds, what it lets through: applyAtmos is col × through + added). */
const CROWN_VERT = /* glsl */ `
${ATMOS_GLSL}
in vec3 aLeaf;    // a card's u, v (−1…1) and 1 + its texture tile + its tint × 0.9 — a heart's: 0
in vec3 aTone;    // its shade (0.3…1.1), gold (0…1), height in the crown (0…1)
out vec3 vWorld;
out vec3 vLeaf;
out vec3 vTone;
out vec3 vLight;
out vec4 vFog;
void main() {
  vec3 p = position;
  float k = 0.25 + aTone.z;
  p.x += (sin(uTime * 0.5 + p.z * 0.021 + p.y * 0.013) * 0.55 + sin(uTime * 1.7 + p.x * 0.11) * 0.12) * k;
  p.z += (cos(uTime * 0.43 + p.x * 0.019) * 0.45 + cos(uTime * 1.9 + p.z * 0.13) * 0.1) * k;
  p.y += sin(uTime * 1.3 + p.x * 0.07 + p.z * 0.05) * 0.12 * k;
  vWorld = p;
  vLeaf = aLeaf;
  vTone = aTone;
  vec3 N = normalize(normal), V = normalize(uCamPos - p);
  float ao = aTone.x;
  // (deep in the crown and under a mass: the leaves over it take the sun)
  float sun = mix(0.4, 1.0, smoothstep(0.42, 0.8, ao));
  vec3 lit = shade(vec3(1.0), N, V, 0.85, 0.0, mix(0.5, 1.0, clamp(ao, 0.0, 1.0)), sun, 0.35);
  // back-lit by a low sun the leaves glow
  lit += uSunColor * pow(max(dot(-V, uSunDir), 0.0), 3.0) * 0.45 * clamp(ao, 0.0, 1.0);
  vLight = lit * mix(0.34, 1.1, clamp(ao, 0.0, 1.1)) * mix(0.8, 1.08, smoothstep(-0.5, 0.8, N.y));
  vec3 added = applyAtmos(vec3(0.0), p);
  vFog = vec4(added, applyAtmos(vec3(1.0), p).g - added.g);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const CROWN_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${PLANT_VALUE_GLSL}
${LEAF_GLSL}
in vec3 vWorld;
in vec3 vLeaf;
in vec3 vTone;
in vec3 vLight;
in vec4 vFog;
void main() {
  vec2 lt;
  float tint;
  if (vLeaf.z > 0.5) {
    vec4 t = leafCard(vLeaf.xy, vLeaf.z);
    // (the rim dithered — interleaved gradient noise — as the valley's trees on one pass)
    if (t.a < 0.5 - 0.12 * (fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5)) discard;
    // (a card seen edge-on is a line against the sky: not drawn)
    if (abs(dot(normalize(cross(dFdx(vWorld), dFdy(vWorld))), normalize(uCamPos - vWorld))) < 0.13) discard;
    lt = t.rg;
    tint = fract(vLeaf.z) / 0.9;
  } else {
    // a mass's HEART: the crown's inside between the sprays — leaves in shadow (the same sprays, ~28 m a tile, read
    // along the axis its face looks most along: nothing stretched), dark between them
    float hy = sqrt(max(0.0, 1.0 - dot(vLeaf.xy, vLeaf.xy)));
    vec3 ax = abs(vec3(vLeaf.x, hy, vLeaf.y));
    vec2 q = (ax.y > max(ax.x, ax.z) ? vWorld.xz : ax.x > ax.z ? vWorld.zy : vWorld.xy) * (1.0 / 28.0);
    vec2 cell = floor(q), px = q * 256.0;
    float tile = floor(fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453) * 4.0);
    float lod = clamp(0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))), 0.0, 4.0);
    vec4 t = textureLod(uLeafTex, (vec2(mod(tile, 2.0), floor(tile / 2.0)) + fract(q) * 0.985 + 0.0075) * 0.5, lod);
    lt = vec2(mix(0.1, 0.22 + 0.42 * t.r, t.a), mix(0.4, t.g, t.a));
    tint = 0.15 + 0.5 * fract(tile * 0.37 + cell.x * 0.13);
  }
  // the oak's lush green (Trees.ts), each spray its own shade, its leaves each their own; gold where the light takes
  // the crown
  vec3 green = mix(vec3(0.06, 0.18, 0.035), vec3(0.21, 0.385, 0.065), 0.3 + 0.65 * tint);
  vec3 gilt = mix(vec3(0.36, 0.34, 0.055), vec3(0.6, 0.54, 0.11), tint);
  vec3 albedo = mix(green, gilt, vTone.y) * PLANT_VALUE * (0.62 + 0.46 * lt.x) * (0.7 + 0.3 * lt.y);
  vec3 c = albedo * vLight;
  // at night the gilt ones hold a little of the day
  c += vec3(1.0, 0.66, 0.3) * (0.015 + 0.09 * vTone.y) * uLamps * (0.6 + 0.4 * lt.x);
  gl_FragColor = vec4(c * vFog.a + vFog.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
