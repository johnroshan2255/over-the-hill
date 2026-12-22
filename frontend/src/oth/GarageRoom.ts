import * as GFX from './gfx'
import { separateMeshes } from './coplanar'
import { webpTexture } from './assetMat'
import { onceIn } from '../later'
import outsideUrl from '../assets/textures/garage/outside.webp?url'
import { urlParams } from '../devtools'

/** (NOTHING IN ONE PLANE — CLAUDE.md: the room's pieces laid on each other — a board on a wall, a drawer on a chest —
 *  held 3 mm apart, as the builder's are: coplanar.ts; `?coplanar=0` the A/B; the pairs found counted in `stats`) */
const SEP = typeof location === 'undefined' || urlParams().get('coplanar') !== '0'
let coplanarPairs = 0

/**
 * THE GARAGE ROOM (2026-12-04 — docs/GARAGE.md; the user's picture: a concrete floor, grey block walls, steel trusses
 * and pendant lamps, tyre racks, a tool wall over a workbench and a red tool chest, the roll-up door open onto the pines,
 * the car on a turntable): a real room round the car once the door is down, built here in code the first time a garage
 * is entered — nothing downloaded.
 *
 * THREE DRAWS: the room (walls, floor, roof, trusses, lamps, racks, benches — one mesh), the TURNTABLE (its own: it turns
 * with the car), and the OUTDOORS seen through the doors (a painted backdrop: sky, hills, pines, grass in the sun). The
 * LIGHT IS BAKED: each vertex lit once, as it's built, by the lamps (each shade casting down), the daylight through the
 * doors, a sky's ambient and the corners' occlusion — the floor and the walls made fine enough (25–50 cm) for the
 * lamps' pools to show. The shader only adds a material's grain (the concrete's mottle and joints, the blocks' mortar,
 * the tin's ribs, the pegboard's holes, wood) and the car's shadow on the turntable: no lights, no textures.
 *
 * Room space: the car on the turntable at the origin, the CAMERA'S SIDE +z (its wall at z = ZF), the back wall with the
 * big door at z = −ZB, x to the camera's right, y up from the floor.
 */
export const ROOM = { x: 8, zb: 7, zf: 11.5, h: 6.25, ridge: 7.45 } as const
/** the turntable's radius and its top above the floor (the car drawn raised by it — Vehicle.show) */
export const TABLE = { r: 3.05, lift: 0.12 } as const

const enum M { Plain = 0, Floor = 1, Block = 2, Tin = 3, Glow = 4, Rubber = 5, Wood = 6, Peg = 7, Steel = 8, Out = 9, Table = 10, Rim = 11 }
type V3 = [number, number, number]

// ------------------------------------------------------------------------------------------------ the light, baked
/** the lamps: where the bulb hangs, its colour × strength */
interface Lamp { p: V3; c: V3 }
const WARM: V3 = [1.0, 0.86, 0.66]
const LAMPS: Lamp[] = []
for (const [x, z, y] of [[-5.5, -5.0, 4.55], [-1.6, -5.2, 4.75], [2.4, -5.0, 4.6], [6.0, -4.8, 4.7], [-4.2, -0.8, 4.65], [0, -1.0, 4.5], [4.2, -0.8, 4.65], [-3.8, 3.6, 4.7], [3.8, 3.6, 4.7], [0, 7.0, 4.8]] as V3[]) LAMPS.push({ p: [x, y, z], c: WARM })
/** the daylight's openings: centre, the way in (into the room), how big, its colour */
const DOORS: { c: V3; n: V3; a: number; col: V3 }[] = [
  { c: [1.5, 2.25, -ROOM.zb], n: [0, 0, 1], a: 27, col: [1.0, 0.97, 0.9] },
  { c: [ROOM.x, 1.5, -3.75], n: [-1, 0, 0], a: 10.5, col: [1.0, 0.97, 0.9] },
]
/** what stands on the floor and darkens it round its foot (x0 z0 x1 z1, height) */
const FEET: [number, number, number, number, number][] = []

function light(p: V3, n: V3, out: V3): V3 {
  // (a sky's ambient: more from above; the floor's bounce from below)
  const up = n[1]
  let r = 0.2 + 0.08 * up, g = 0.195 + 0.077 * up, b = 0.185 + 0.072 * up
  for (const L of LAMPS) {
    const dx = L.p[0] - p[0], dy = L.p[1] - p[1], dz = L.p[2] - p[2]
    const d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2)
    const ndl = (n[0] * dx + n[1] * dy + n[2] * dz) / d
    if (ndl <= 0) continue
    // (the shade: the light thrown down and out, little sideways at the bulb's height, none up)
    const down = -dy / d
    const shade = Math.min(1, Math.max(0, (down + 0.05) / 0.45))
    const k = (9.5 * ndl * shade * shade) / (d2 + 1.2)
    r += k * L.c[0]; g += k * L.c[1]; b += k * L.c[2]
  }
  for (const D of DOORS) {
    const dx = D.c[0] - p[0], dy = D.c[1] - p[1], dz = D.c[2] - p[2]
    const d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2)
    const ndl = (n[0] * dx + n[1] * dy + n[2] * dz) / d
    // (only on this side of the opening, coming in through it)
    const into = -(D.n[0] * dx + D.n[1] * dy + D.n[2] * dz) / d
    if (ndl <= 0 || into <= 0) continue
    const k = (0.11 * D.a * ndl * into) / (d2 + 4)
    r += k * D.col[0]; g += k * D.col[1]; b += k * D.col[2]
  }
  out[0] = r; out[1] = g; out[2] = b
  return out
}
/** the corners' and the feet's occlusion */
function occlusion(p: V3, n: V3): number {
  const X = ROOM.x, [x, y, z] = p
  let k = 1
  if (n[1] > 0.7 && y < 0.05) {
    // the floor: dark along the walls, round what stands on it
    const dw = Math.min(X - Math.abs(x), z + ROOM.zb, ROOM.zf - z)
    k *= 1 - 0.42 * Math.exp(-Math.max(0, dw) / 0.55)
    for (const [x0, z0, x1, z1, h] of FEET) {
      const ex = Math.max(x0 - x, 0, x - x1), ez = Math.max(z0 - z, 0, z - z1), e = Math.hypot(ex, ez)
      k *= 1 - Math.min(0.55, 0.18 + h * 0.2) * Math.exp(-e / (0.18 + 0.12 * h))
    }
  } else if (Math.abs(n[1]) < 0.3) {
    // walls and sides: dark at the foot, toward the roof
    k *= 1 - 0.38 * Math.exp(-y / 0.5)
    if (y > 4.5) k *= 1 - 0.35 * Math.min(1, (y - 4.5) / 2)
  } else if (n[1] < -0.7) k *= 0.85
  return k
}

// ------------------------------------------------------------------------------------------------ the builder
class Mesher {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly alb: number[] = []
  readonly mat: number[] = []
  readonly uv: number[] = []
  readonly idx: number[] = []
  /** (a transform for what's added: turned `ry` about y, then moved by `t`) */
  private t: V3 = [0, 0, 0]
  private c = 1
  private s = 0
  at(t: V3, ry = 0): this { this.t = t; this.c = Math.cos(ry); this.s = Math.sin(ry); return this }
  private xf(p: V3): V3 { return [this.t[0] + p[0] * this.c + p[2] * this.s, this.t[1] + p[1], this.t[2] - p[0] * this.s + p[2] * this.c] }
  private xn(n: V3): V3 { return [n[0] * this.c + n[2] * this.s, n[1], -n[0] * this.s + n[2] * this.c] }
  private v(p: V3, n: V3, col: V3, m: number, u: number, w: number): number {
    const q = this.xf(p), nn = this.xn(n)
    this.pos.push(q[0], q[1], q[2]); this.nor.push(nn[0], nn[1], nn[2]); this.alb.push(col[0], col[1], col[2]); this.mat.push(m); this.uv.push(u, w)
    return this.pos.length / 3 - 1
  }
  /** a GRID quad from corner o along a (nu cells) and b (nv cells), facing n — wound to face n; `skip(i, j)`: a cell left out
   *  (a door's opening); uv: metres along a and b from o (+ uo) */
  grid(o: V3, a: V3, b: V3, nu: number, nv: number, n: V3, col: V3, m: number, skip?: (i: number, j: number) => boolean, uo: [number, number] = [0, 0]): this {
    const la = Math.hypot(...a), lb = Math.hypot(...b)
    const base = this.pos.length / 3
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, w = j / nv
      this.v([o[0] + a[0] * u + b[0] * w, o[1] + a[1] * u + b[1] * w, o[2] + a[2] * u + b[2] * w], n, col, m, uo[0] + u * la, uo[1] + w * lb)
    }
    const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    const flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (skip?.(i, j)) continue
      const p0 = base + j * (nu + 1) + i, p1 = p0 + 1, p2 = p0 + nu + 2, p3 = p0 + nu + 1
      if (flip) this.idx.push(p0, p2, p1, p0, p3, p2)
      else this.idx.push(p0, p1, p2, p0, p2, p3)
    }
    return this
  }
  quad(p0: V3, p1: V3, p2: V3, p3: V3, col: V3, m: number, n?: V3): this {
    const a: V3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], b: V3 = [p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]]
    let nn = n
    if (!nn) { const c: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = Math.hypot(...c) || 1; nn = [c[0] / l, c[1] / l, c[2] / l] }
    const la = Math.hypot(...a), lb = Math.hypot(...b)
    const i0 = this.v(p0, nn, col, m, 0, 0), i1 = this.v(p1, nn, col, m, la, 0), i2 = this.v(p2, nn, col, m, la, lb), i3 = this.v(p3, nn, col, m, 0, lb)
    // (wound to face its normal, whatever order its corners came in)
    const c2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]], g = [a[1] * c2[2] - a[2] * c2[1], a[2] * c2[0] - a[0] * c2[2], a[0] * c2[1] - a[1] * c2[0]]
    if (g[0] * nn[0] + g[1] * nn[1] + g[2] * nn[2] < 0) this.idx.push(i0, i2, i1, i0, i3, i2)
    else this.idx.push(i0, i1, i2, i0, i2, i3)
    return this
  }
  /** a BOX: centre-bottom c, size s (x, y, z); faces left out by name (±x ±y ±z) */
  box(c: V3, s: V3, col: V3, m: number, skip = ''): this {
    const [x, y, z] = c, hx = s[0] / 2, hz = s[2] / 2, y0 = y, y1 = y + s[1]
    const P = (px: number, py: number, pz: number): V3 => [x + px, py, z + pz]
    if (!skip.includes('+x')) this.quad(P(hx, y0, hz), P(hx, y0, -hz), P(hx, y1, -hz), P(hx, y1, hz), col, m, [1, 0, 0])
    if (!skip.includes('-x')) this.quad(P(-hx, y0, -hz), P(-hx, y0, hz), P(-hx, y1, hz), P(-hx, y1, -hz), col, m, [-1, 0, 0])
    if (!skip.includes('+z')) this.quad(P(-hx, y0, hz), P(hx, y0, hz), P(hx, y1, hz), P(-hx, y1, hz), col, m, [0, 0, 1])
    if (!skip.includes('-z')) this.quad(P(hx, y0, -hz), P(-hx, y0, -hz), P(-hx, y1, -hz), P(hx, y1, -hz), col, m, [0, 0, -1])
    if (!skip.includes('+y')) this.quad(P(-hx, y1, hz), P(hx, y1, hz), P(hx, y1, -hz), P(-hx, y1, -hz), col, m, [0, 1, 0])
    if (!skip.includes('-y')) this.quad(P(-hx, y0, -hz), P(hx, y0, -hz), P(hx, y0, hz), P(-hx, y0, hz), col, m, [0, -1, 0])
    return this
  }
  /** a beam from a to b (any direction), w × h across */
  beam(a: V3, b: V3, w: number, h: number, col: V3, m: number): this {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d)
    const f: V3 = [d[0] / L, d[1] / L, d[2] / L]
    let side: V3 = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [-f[2], 0, f[0]]
    const sl = Math.hypot(...side); side = [side[0] / sl, side[1] / sl, side[2] / sl]
    const upv: V3 = [side[1] * f[2] - side[2] * f[1], side[2] * f[0] - side[0] * f[2], side[0] * f[1] - side[1] * f[0]]
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [side[0] * i * w / 2 + upv[0] * j * h / 2, side[1] * i * w / 2 + upv[1] * j * h / 2, side[2] * i * w / 2 + upv[2] * j * h / 2])
    const A = cs.map((c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]] as V3), B = cs.map((c) => [b[0] + c[0], b[1] + c[1], b[2] + c[2]] as V3)
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4, mid = [(cs[k][0] + cs[k2][0]) / 2, (cs[k][1] + cs[k2][1]) / 2, (cs[k][2] + cs[k2][2]) / 2], ml = Math.hypot(...mid) || 1
      this.quad(A[k], A[k2], B[k2], B[k], col, m, [mid[0] / ml, mid[1] / ml, mid[2] / ml])
    }
    return this
  }
  /** a CYLINDER (or a cone's frustum: r0 at the bottom, r1 at the top), its axis y from c; `inside`: its faces turned in */
  cyl(c: V3, r0: number, r1: number, h: number, seg: number, col: V3, m: number, o: { caps?: boolean; inside?: boolean; colIn?: V3 } = {}): this {
    const s = o.inside ? -1 : 1, slope = (r0 - r1) / h
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2
      const p = (a: number, r: number, y: number): V3 => [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r]
      const am = (a0 + a1) / 2, nl = Math.hypot(1, slope), n: V3 = [(Math.cos(am) / nl) * s, (slope / nl) * s, (Math.sin(am) / nl) * s]
      if (s > 0) this.quad(p(a1, r0, 0), p(a0, r0, 0), p(a0, r1, h), p(a1, r1, h), col, m, n)
      else this.quad(p(a0, r0, 0), p(a1, r0, 0), p(a1, r1, h), p(a0, r1, h), o.colIn ?? col, m, n)
      if (o.caps) {
        this.quad(p(a0, r1, h), p(a0, 0, h), p(a1, 0, h), p(a1, r1, h), col, m, [0, 1, 0])
        this.quad(p(a1, r0, 0), p(a1, 0, 0), p(a0, 0, 0), p(a0, r0, 0), col, m, [0, -1, 0])
      }
    }
    return this
  }
  /** a TYRE standing on its tread: centre c, its axle along x (turned by `at`), outer radius R, width w */
  tyre(c: V3, R: number, w: number, seg = 14): this {
    const ri = R * 0.58, rr = R * 0.5, hw = w / 2
    const ring = (a: number, r: number, x: number): V3 => [c[0] + x, c[1] + Math.sin(a) * r, c[2] + Math.cos(a) * r]
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2
      const n: V3 = [0, Math.sin(am), Math.cos(am)]
      // the tread (its blocks in the shader), the two walls, the rim's dish
      this.quad(ring(a0, R, -hw), ring(a1, R, -hw), ring(a1, R, hw), ring(a0, R, hw), RUBBER, M.Rubber, n)
      this.quad(ring(a0, R, hw), ring(a1, R, hw), ring(a1, ri, hw * 0.8), ring(a0, ri, hw * 0.8), RUBBER, M.Rubber, [1, 0, 0])
      this.quad(ring(a1, R, -hw), ring(a0, R, -hw), ring(a0, ri, -hw * 0.8), ring(a1, ri, -hw * 0.8), RUBBER, M.Rubber, [-1, 0, 0])
      this.quad(ring(a0, ri, hw * 0.8), ring(a1, ri, hw * 0.8), ring(a1, rr, hw * 0.35), ring(a0, rr, hw * 0.35), RIM, M.Steel, [1, 0, 0])
      this.quad(ring(a1, ri, -hw * 0.8), ring(a0, ri, -hw * 0.8), ring(a0, rr, -hw * 0.35), ring(a1, rr, -hw * 0.35), RIM, M.Steel, [-1, 0, 0])
    }
    return this
  }
  /** a TYRE lying flat (a stack on the floor): centre-bottom c */
  tyreFlat(c: V3, R: number, w: number, seg = 14): this {
    this.cyl(c, R, R, w, seg, RUBBER, M.Rubber)
    const ri = R * 0.58
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2
      const p = (a: number, r: number, y: number): V3 => [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r]
      this.quad(p(a0, R, w), p(a1, R, w), p(a1, ri, w * 0.9), p(a0, ri, w * 0.9), RUBBER, M.Rubber, [0, 1, 0])
      this.quad(p(a0, ri, w * 0.9), p(a1, ri, w * 0.9), p(a1, ri, 0.02), p(a0, ri, 0.02), [0.02, 0.02, 0.02], M.Plain, [-Math.cos((a0 + a1) / 2), 0, -Math.sin((a0 + a1) / 2)])
    }
    return this
  }
  /** the light baked into each vertex: the albedo × what reaches it (glowing parts as they are) */
  bake(): Float32Array {
    const n = this.pos.length / 3, out = new Float32Array(n * 3), L: V3 = [0, 0, 0]
    for (let i = 0; i < n; i++) {
      const p: V3 = [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]], nn: V3 = [this.nor[i * 3], this.nor[i * 3 + 1], this.nor[i * 3 + 2]]
      const m = this.mat[i]
      if (m === M.Glow || m === M.Out) { out[i * 3] = this.alb[i * 3]; out[i * 3 + 1] = this.alb[i * 3 + 1]; out[i * 3 + 2] = this.alb[i * 3 + 2]; continue }
      light(p, nn, L)
      const k = occlusion(p, nn)
      for (let c = 0; c < 3; c++) out[i * 3 + c] = this.alb[i * 3 + c] * L[c] * k
    }
    return out
  }
  geometry(): GFX.BufferGeometry {
    const g = new GFX.BufferGeometry(), pos = new Float32Array(this.pos)
    if (SEP) coplanarPairs += separateMeshes([{ pos, idx: this.idx }], 0.003)
    g.setAttribute('position', new GFX.BufferAttribute(pos, 3))
    g.setAttribute('aC', new GFX.BufferAttribute(this.bake(), 3))
    g.setAttribute('aM', new GFX.Float32BufferAttribute(this.mat, 1))
    g.setAttribute('aU', new GFX.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return g
  }
}

// ------------------------------------------------------------------------------------------------ the colours (linear)
const CONCRETE: V3 = [0.36, 0.355, 0.34]
const BLOCK: V3 = [0.34, 0.34, 0.335]
const TIN: V3 = [0.25, 0.26, 0.27]
const ROOF: V3 = [0.13, 0.135, 0.14]
const STEEL: V3 = [0.085, 0.09, 0.095]
const RUBBER: V3 = [0.035, 0.035, 0.037]
const RIM: V3 = [0.32, 0.32, 0.33]
const RED: V3 = [0.46, 0.05, 0.035]
const TEAL: V3 = [0.05, 0.22, 0.22]
const WOOD: V3 = [0.36, 0.22, 0.11]
const CARD: V3 = [0.42, 0.29, 0.16]
const PEG: V3 = [0.34, 0.25, 0.16]
const SHADE: V3 = [0.06, 0.075, 0.07]
const BULB: V3 = [7.0, 5.4, 3.4]
const SHADE_IN: V3 = [1.9, 1.55, 1.1]
const AMBER: V3 = [0.75, 0.42, 0.06]

function buildRoom(): GFX.BufferGeometry {
  const b = new Mesher(), X = ROOM.x, ZB = ROOM.zb, ZF = ROOM.zf, H = ROOM.h, R = ROOM.ridge
  // THE FLOOR: 25 cm cells near the car, the lamps' pools on it
  FEET.length = 0
  const fx = 64, fz = Math.round((ZB + ZF) / 0.25)
  b.grid([-X, 0, -ZB], [2 * X, 0, 0], [0, 0, ZB + ZF], fx, fz, [0, 1, 0], CONCRETE, M.Floor, undefined, [-X, -ZB])
  // THE WALLS — the back: blocks to 3 m, tin over them to the eaves, the gable; the big door's opening cut out
  const DOOR = { x0: -1.5, x1: 4.5, h: 4.5 }
  const cell = 0.5, nx = (2 * X) / cell
  const inDoor = (i: number, y0: number) => { const x = -X + (i + 0.5) * cell; return x > DOOR.x0 && x < DOOR.x1 && y0 < DOOR.h }
  b.grid([-X, 0, -ZB], [2 * X, 0, 0], [0, 3, 0], nx, 6, [0, 0, 1], BLOCK, M.Block, (i, j) => inDoor(i, j * cell))
  b.grid([-X, 3, -ZB], [2 * X, 0, 0], [0, H - 3, 0], nx, 7, [0, 0, 1], TIN, M.Tin, (i, j) => inDoor(i, 3 + j * ((H - 3) / 7)), [0, 3])
  b.quad([-X, H, -ZB], [X, H, -ZB], [0, R, -ZB], [0, R, -ZB], TIN, M.Tin, [0, 0, 1])
  // the front (behind the camera): the same, a closed roll-up door in it
  b.grid([X, 0, ZF], [-2 * X, 0, 0], [0, 3, 0], nx, 6, [0, 0, -1], BLOCK, M.Block)
  b.grid([X, 3, ZF], [-2 * X, 0, 0], [0, H - 3, 0], nx, 7, [0, 0, -1], TIN, M.Tin, undefined, [0, 3])
  b.quad([X, H, ZF], [-X, H, ZF], [0, R, ZF], [0, R, ZF], TIN, M.Tin, [0, 0, -1])
  b.grid([3.2, 0.02, ZF - 0.06], [-6.4, 0, 0], [0, 4.2, 0], 13, 8, [0, 0, -1], [0.3, 0.31, 0.3], M.Tin)
  // the sides: the left all wall, the right with a side door open onto the trees
  const SIDE = { z0: -5.5, z1: -2.0, h: 3.0 }
  const nz = (ZB + ZF) / cell
  b.grid([-X, 0, ZF], [0, 0, -(ZB + ZF)], [0, 3, 0], nz, 6, [1, 0, 0], BLOCK, M.Block)
  b.grid([-X, 3, ZF], [0, 0, -(ZB + ZF)], [0, H - 3, 0], nz, 7, [1, 0, 0], TIN, M.Tin, undefined, [0, 3])
  const inSide = (i: number, y0: number) => { const z = -ZB + (i + 0.5) * cell; return z > SIDE.z0 && z < SIDE.z1 && y0 < SIDE.h }
  b.grid([X, 0, -ZB], [0, 0, ZB + ZF], [0, 3, 0], nz, 6, [-1, 0, 0], BLOCK, M.Block, (i, j) => inSide(i, j * cell))
  b.grid([X, 3, -ZB], [0, 0, ZB + ZF], [0, H - 3, 0], nz, 7, [-1, 0, 0], TIN, M.Tin, undefined, [0, 3])
  // (an amber band along the walls at 1.1 m — the game's colour, as the old workshop had)
  for (const [o, a, n] of [[[-X + 0.01, 1.05, ZF], [0, 0, -(ZB + ZF)], [1, 0, 0]], [[X - 0.01, 1.05, -ZB], [0, 0, ZB + ZF], [-1, 0, 0]]] as [V3, V3, V3][]) {
    b.grid(o, a, [0, 0.09, 0], 1, 1, n, AMBER, M.Plain, (i) => i < 0)
  }
  // THE ROOF: two pitches of dark tin over the trusses
  b.grid([-X, H, -ZB], [X, R - H, 0], [0, 0, ZB + ZF], 4, 8, [0.15, -1, 0], ROOF, M.Tin)
  b.grid([X, H, -ZB], [-X, R - H, 0], [0, 0, ZB + ZF], 4, 8, [-0.15, -1, 0], ROOF, M.Tin)
  // THE STEEL: columns along the sides, a truss over each pair, purlins along
  const bays = [-ZB + 0.2, -1.6, 3.6, 8.6, ZF - 0.2]
  for (const z of bays) {
    for (const s of [-1, 1]) b.box([s * (X - 0.17), 0, z], [0.3, H, 0.26], STEEL, M.Steel)
    b.beam([-X, H - 0.12, z], [X, H - 0.12, z], 0.16, 0.2, STEEL, M.Steel)
    b.beam([-X, H + 0.05, z], [0, R - 0.18, z], 0.14, 0.18, STEEL, M.Steel)
    b.beam([X, H + 0.05, z], [0, R - 0.18, z], 0.14, 0.18, STEEL, M.Steel)
    for (const x of [-5.3, -2.65, 0, 2.65, 5.3]) {
      const top = H + (R - H) * (1 - Math.abs(x) / X) - 0.15
      b.beam([x, H - 0.12, z], [x, top, z], 0.08, 0.08, STEEL, M.Steel)
      if (x !== 0) b.beam([x, H - 0.12, z], [x - Math.sign(x) * 2.65, H + (R - H) * (1 - Math.abs(x - Math.sign(x) * 2.65) / X) - 0.15, z], 0.07, 0.07, STEEL, M.Steel)
    }
  }
  for (const x of [-6, -3, 0, 3, 6]) { const y = H + (R - H) * (1 - Math.abs(x) / X) - 0.2; b.beam([x, y, -ZB], [x, y, ZF], 0.1, 0.12, STEEL, M.Steel) }

  // THE BIG DOOR, rolled up: its jambs, the drum over it, the guides, its bottom slat showing; the apron outside
  for (const x of [DOOR.x0 - 0.1, DOOR.x1 + 0.1]) b.box([x, 0, -ZB + 0.08], [0.2, DOOR.h + 0.5, 0.18], STEEL, M.Steel)
  b.box([(DOOR.x0 + DOOR.x1) / 2, DOOR.h + 0.15, -ZB + 0.3], [DOOR.x1 - DOOR.x0 + 0.5, 0.72, 0.62], [0.2, 0.21, 0.22], M.Tin)
  b.box([(DOOR.x0 + DOOR.x1) / 2, DOOR.h - 0.18, -ZB + 0.1], [DOOR.x1 - DOOR.x0, 0.33, 0.06], [0.3, 0.31, 0.3], M.Tin)
  b.box([(DOOR.x0 + DOOR.x1) / 2, -0.01, -ZB], [DOOR.x1 - DOOR.x0, 0.03, 0.2], [0.14, 0.14, 0.14], M.Steel)
  // the side door's frame
  for (const z of [SIDE.z0 - 0.08, SIDE.z1 + 0.08]) b.box([X - 0.08, 0, z], [0.18, SIDE.h + 0.15, 0.16], STEEL, M.Steel)
  b.box([X - 0.08, SIDE.h, (SIDE.z0 + SIDE.z1) / 2], [0.18, 0.15, SIDE.z1 - SIDE.z0 + 0.3], STEEL, M.Steel)

  // THE TYRE RACKS high on the back wall (left of the door): two shelves of tyres standing on their treads
  for (const [y, x0, x1] of [[3.35, -7.7, -2.3], [4.45, -7.7, -2.3]] as V3[]) {
    b.box([(x0 + x1) / 2, y - 0.06, -ZB + 0.38], [x1 - x0, 0.06, 0.7], STEEL, M.Steel)
    b.box([(x0 + x1) / 2, y - 0.06, -ZB + 0.72], [x1 - x0, 0.1, 0.05], [0.5, 0.28, 0.05], M.Steel)
    for (const x of [x0 + 0.05, (x0 + x1) / 2, x1 - 0.05]) b.box([x, y - 0.7, -ZB + 0.38], [0.05, 0.64, 0.05], STEEL, M.Steel)
    for (let x = x0 + 0.25; x < x1 - 0.15; x += 0.3) b.tyre([x, y + 0.34, -ZB + 0.38], 0.34, 0.24)
  }
  // THE TOOL WALL: a pegboard in a red frame, the tools hung on it; the workbench under it, a red tool chest beside
  const PB = { x0: -7.2, x1: -3.4, y0: 1.3, y1: 2.65 }
  b.quad([PB.x0, PB.y0, -ZB + 0.03], [PB.x1, PB.y0, -ZB + 0.03], [PB.x1, PB.y1, -ZB + 0.03], [PB.x0, PB.y1, -ZB + 0.03], PEG, M.Peg, [0, 0, 1])
  for (const [x, y, w, h] of [[(PB.x0 + PB.x1) / 2, PB.y1, PB.x1 - PB.x0 + 0.1, 0.06], [(PB.x0 + PB.x1) / 2, PB.y0 - 0.06, PB.x1 - PB.x0 + 0.1, 0.06]]) b.box([x, y, -ZB + 0.05], [w, h, 0.06], RED, M.Plain)
  for (const x of [PB.x0 - 0.02, PB.x1 + 0.02]) b.box([x, PB.y0 - 0.06, -ZB + 0.05], [0.06, PB.y1 - PB.y0 + 0.12, 0.06], RED, M.Plain)
  {
    let x = PB.x0 + 0.25, k = 0
    while (x < PB.x1 - 0.2) {
      const h = 0.22 + ((k * 37) % 9) * 0.04, w = 0.035 + ((k * 13) % 3) * 0.012
      b.box([x, PB.y1 - 0.12 - h, -ZB + 0.07], [w, h, 0.025], k % 4 === 1 ? RED : [0.42, 0.43, 0.45], M.Steel)
      if (k % 3 === 0) b.box([x, PB.y1 - 0.13 - h - 0.05, -ZB + 0.07], [w * 2.4, 0.05, 0.025], [0.42, 0.43, 0.45], M.Steel)
      x += 0.16 + ((k * 7) % 3) * 0.05; k++
    }
    // (a row of spanners low on the board)
    for (let i = 0; i < 12; i++) b.box([PB.x0 + 0.3 + i * 0.12, PB.y0 + 0.12, -ZB + 0.07], [0.03, 0.16 + i * 0.012, 0.02], [0.45, 0.46, 0.48], M.Steel)
  }
  const BENCH = { x0: -7.5, x1: -3.2, z0: -ZB + 0.05, z1: -ZB + 0.8, y: 0.92 }
  b.box([(BENCH.x0 + BENCH.x1) / 2, BENCH.y - 0.06, (BENCH.z0 + BENCH.z1) / 2], [BENCH.x1 - BENCH.x0, 0.06, BENCH.z1 - BENCH.z0], WOOD, M.Wood)
  for (const x of [BENCH.x0 + 0.08, BENCH.x1 - 0.08]) for (const z of [BENCH.z0 + 0.06, BENCH.z1 - 0.06]) b.box([x, 0, z], [0.06, BENCH.y - 0.06, 0.06], STEEL, M.Steel)
  b.box([(BENCH.x0 + BENCH.x1) / 2, 0.18, (BENCH.z0 + BENCH.z1) / 2], [BENCH.x1 - BENCH.x0 - 0.1, 0.04, BENCH.z1 - BENCH.z0 - 0.1], STEEL, M.Steel)
  FEET.push([BENCH.x0, BENCH.z0, BENCH.x1, BENCH.z1, 0.5])
  // (a drawer unit under the bench, a vice and a toolbox on it)
  drawers(b, [-4.25, 0, -ZB + 0.43], [1.0, 0.82, 0.68], RED)
  b.box([-6.6, BENCH.y, -ZB + 0.5], [0.18, 0.14, 0.2], [0.12, 0.2, 0.3], M.Steel)
  b.box([-5.6, BENCH.y, -ZB + 0.42], [0.5, 0.2, 0.24], RED, M.Plain)
  // the rolling tool chest by the door
  drawers(b, [-2.45, 0.09, -ZB + 0.45], [0.95, 1.0, 0.6], RED)
  for (const x of [-2.82, -2.08]) for (const z of [-ZB + 0.22, -ZB + 0.68]) b.cyl([x, 0, z], 0.05, 0.05, 0.09, 6, RUBBER, M.Rubber)
  FEET.push([-2.95, -ZB + 0.12, -1.95, -ZB + 0.78, 1.1])

  // THE LEFT WALL: steel shelving with boxes, tyres stacked on the floor, the compressor
  for (const [z0, z1] of [[-4.6, -1.6], [0.2, 3.2]]) {
    for (const z of [z0, z1]) for (const x of [-X + 0.12, -X + 0.72]) b.box([x, 0, z], [0.05, 2.6, 0.05], [0.3, 0.32, 0.36], M.Steel)
    for (const y of [0.2, 1.0, 1.8, 2.55]) {
      b.box([-X + 0.42, y, (z0 + z1) / 2], [0.66, 0.04, z1 - z0], [0.3, 0.32, 0.36], M.Steel)
      // boxes on it
      let z = z0 + 0.15, k = Math.round(y * 10 + z0)
      while (z < z1 - 0.35) { const w = 0.35 + ((k * 7) % 4) * 0.08, h = 0.22 + ((k * 5) % 3) * 0.12; if ((k * 3) % 5 !== 0) b.box([-X + 0.4, y + 0.04, z + w / 2], [0.5, Math.min(h, 0.7), w * 0.92], (k % 3 === 0 ? [0.36, 0.24, 0.13] : CARD) as V3, M.Plain); z += w + 0.06; k++ }
    }
    FEET.push([-X, z0, -X + 0.75, z1, 1])
  }
  for (const [x, z, n] of [[-6.3, 0.9, 4], [-6.25, 1.75, 3], [-5.5, 1.3, 2]] as V3[]) {
    for (let i = 0; i < n; i++) b.tyreFlat([x, i * 0.25, z], 0.36, 0.25)
    FEET.push([x - 0.38, z - 0.38, x + 0.38, z + 0.38, 0.6])
  }
  b.at([-7.1, 0.35, 5.4], 1.5707963).box([0, 0, -0.55], [0.56, 0.56, 1.1], TEAL, M.Steel).at([0, 0, 0])
  b.box([-7.1, 0.9, 5.4], [0.4, 0.35, 0.5], [0.12, 0.12, 0.13], M.Steel)
  FEET.push([-7.45, 4.8, -6.75, 6.0, 0.8])

  // THE RIGHT: a workbench under the side door's window side, red drums, the wheel balancer, a jack
  b.box([X - 0.45, 0.86, -0.1], [0.8, 0.06, 2.6], WOOD, M.Wood)
  for (const z of [-1.3, 1.1]) for (const x of [X - 0.8, X - 0.12]) b.box([x, 0, z], [0.06, 0.86, 0.06], STEEL, M.Steel)
  drawers(b, [X - 0.45, 0, 0.55], [0.7, 0.8, 0.9], [0.1, 0.1, 0.11])
  FEET.push([X - 0.85, -1.4, X, 1.2, 0.5])
  for (const [x, z] of [[X - 0.5, -6.35], [X - 1.15, -6.2], [X - 0.55, 1.95]] as [number, number][]) {
    b.cyl([x, 0, z], 0.29, 0.29, 0.88, 12, RED, M.Plain, { caps: true })
    for (const y of [0.3, 0.6]) b.cyl([x, y, z], 0.3, 0.3, 0.03, 12, [0.3, 0.04, 0.03], M.Plain)
    FEET.push([x - 0.3, z - 0.3, x + 0.3, z + 0.3, 0.9])
  }
  // (the wheel balancer: a teal cabinet, its hood, its shaft)
  b.box([5.9, 0, 5.4], [0.7, 0.95, 0.6], TEAL, M.Steel)
  b.box([5.9, 0.95, 5.25], [0.62, 0.08, 0.5], [0.12, 0.12, 0.13], M.Steel)
  b.at([5.55, 0.82, 5.4], 1.5707963).cyl([0, 0, 0], 0.04, 0.04, 0.45, 6, RIM, M.Steel).at([0, 0, 0])
  FEET.push([5.5, 5.05, 6.3, 5.75, 1])
  // (a red trolley jack on the floor)
  b.box([5.0, 0.04, 3.2], [0.36, 0.18, 0.75], RED, M.Plain)
  b.beam([5.0, 0.2, 3.55], [5.0, 0.75, 4.3], 0.04, 0.04, [0.15, 0.15, 0.16], M.Steel)
  for (const [x, z] of [[4.85, 2.9], [5.15, 2.9], [4.85, 3.5], [5.15, 3.5]] as [number, number][]) b.cyl([x, 0, z], 0.05, 0.05, 0.06, 6, RUBBER, M.Rubber)
  FEET.push([4.8, 2.82, 5.2, 3.58, 0.3])
  // (by the front wall: shelving either side of the closed door)
  for (const s of [-1, 1]) {
    const x = s * 5.8
    for (const xx of [x - 1.3, x + 1.3]) for (const z of [ZF - 0.12, ZF - 0.72]) b.box([xx, 0, z], [0.05, 2.4, 0.05], [0.3, 0.32, 0.36], M.Steel)
    for (const y of [0.3, 1.2, 2.1]) {
      b.box([x, y, ZF - 0.42], [2.6, 0.04, 0.64], [0.3, 0.32, 0.36], M.Steel)
      for (let i = 0; i < 4; i++) if ((i + y * 3) % 3 !== 1) b.box([x - 0.95 + i * 0.62, y + 0.04, ZF - 0.42], [0.48, 0.32 + (i % 2) * 0.15, 0.5], CARD, M.Plain)
    }
  }

  // THE LAMPS: a cord from the truss, a dome shade (dark outside, lit within), the bulb
  for (const L of LAMPS) {
    const [x, y, z] = L.p, top = H + (R - H) * (1 - Math.abs(x) / X) - 0.25
    b.box([x, y + 0.36, z], [0.018, top - y - 0.36, 0.018], [0.02, 0.02, 0.02], M.Plain)
    b.cyl([x, y + 0.02, z], 0.46, 0.13, 0.34, 16, SHADE, M.Plain)
    b.cyl([x, y + 0.02, z], 0.45, 0.12, 0.33, 16, SHADE_IN, M.Glow, { inside: true })
    b.cyl([x, y + 0.34, z], 0.13, 0.05, 0.06, 10, SHADE, M.Plain, { caps: true })
    b.cyl([x, y - 0.06, z], 0.09, 0.11, 0.2, 10, BULB, M.Glow, { caps: true })
  }
  // THE OUTSIDE GROUND in the doors (lit by the sun, not the lamps)
  b.grid([DOOR.x0 - 16, -0.02, -ZB - 0.02], [DOOR.x1 - DOOR.x0 + 32, 0, 0], [0, 0, -14], 8, 6, [0, 1, 0], [0.62, 0.56, 0.42], M.Out)
  b.grid([X + 0.02, -0.02, SIDE.z0 - 18], [12, 0, 0], [0, 0, SIDE.z1 - SIDE.z0 + 36], 6, 8, [0, 1, 0], [0.62, 0.56, 0.42], M.Out)
  return b.geometry()
}
/** a drawer unit: a box with its drawers' fronts (handles as thin bars) */
function drawers(b: Mesher, c: V3, s: V3, col: V3): void {
  b.box(c, s, col, M.Plain)
  const n = Math.max(2, Math.round(s[1] / 0.18)), front = c[2] + s[2] / 2 + 0.006
  for (let i = 0; i < n; i++) {
    const y = c[1] + 0.06 + (i + 0.5) * ((s[1] - 0.1) / n)
    b.box([c[0], y - 0.012, front], [s[0] - 0.12, 0.024, 0.012], [0.55, 0.56, 0.58], M.Steel)
    b.box([c[0], c[1] + 0.05 + i * ((s[1] - 0.1) / n), front - 0.003], [s[0] - 0.04, 0.008, 0.006], [0.12, 0.02, 0.015], M.Plain)
  }
}

/** THE TURNTABLE: a steel disc a hand's height off the floor, its plates and rings, its bright chamfered rim and a dark gap
 *  round it in the floor — in the car's own frame (it turns with it) */
function buildTable(): GFX.BufferGeometry {
  const b = new Mesher(), r = TABLE.r, y = TABLE.lift, seg = 72
  const top: V3 = [0.3, 0.305, 0.31], rim: V3 = [0.62, 0.63, 0.65], gap: V3 = [0.02, 0.02, 0.022]
  // (rings of the top, fine enough that its shading is round)
  const rings = [0, 0.9, 1.6, 2.2, 2.6, 2.82]
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, r0 = rings[k], r1 = rings[k + 1]
    const p = (a: number, rr: number): V3 => [Math.cos(a) * rr, y, Math.sin(a) * rr]
    b.quad(p(a1, r0), p(a0, r0), p(a0, r1), p(a1, r1), top, M.Table, [0, 1, 0])
  }
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2
    const p = (a: number, rr: number, yy: number = y): V3 => [Math.cos(a) * rr, yy, Math.sin(a) * rr]
    // the rim: a flat bright band, its chamfer down and out to the floor, the dark gap
    b.quad(p(a1, 2.82), p(a0, 2.82), p(a0, r - 0.06), p(a1, r - 0.06), rim, M.Rim, [0, 1, 0])
    b.quad(p(a1, r - 0.06), p(a0, r - 0.06), p(a0, r + 0.05, 0.015), p(a1, r + 0.05, 0.015), rim, M.Rim, [Math.cos(am) * 0.9, 0.44, Math.sin(am) * 0.9])
    b.quad(p(a1, r + 0.05, 0.015), p(a0, r + 0.05, 0.015), p(a0, r + 0.2, 0.004), p(a1, r + 0.2, 0.004), gap, M.Plain, [0, 1, 0])
  }
  // the turntable's own light: even round it (it turns under the lamps), a little brighter in the middle
  const g = new GFX.BufferGeometry()
  const n = b.pos.length / 3, col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const rr = Math.hypot(b.pos[i * 3], b.pos[i * 3 + 2]), k = 0.95 - 0.12 * (rr / r)
    const ny = b.nor[i * 3 + 1]
    for (let c = 0; c < 3; c++) col[i * 3 + c] = b.alb[i * 3 + c] * k * (0.55 + 0.45 * ny) * [1.0, 0.92, 0.8][c]
  }
  g.setAttribute('position', new GFX.Float32BufferAttribute(b.pos, 3))
  g.setAttribute('aC', new GFX.BufferAttribute(col, 3))
  g.setAttribute('aM', new GFX.Float32BufferAttribute(b.mat, 1))
  g.setAttribute('aU', new GFX.Float32BufferAttribute(b.uv, 2))
  g.setIndex(b.idx)
  g.computeBoundingSphere()
  return g
}

/** THE OUTDOORS through the doors: two big quads a few metres out, painted (the sky, far hills, pines, the grass) */
function buildOutside(): GFX.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const q = (p: V3[], u0: number) => {
    const b = pos.length / 3
    p.forEach((v, i) => { pos.push(...v); uv.push(u0 + (i === 1 || i === 2 ? Math.hypot(p[1][0] - p[0][0], p[1][2] - p[0][2]) : 0), v[1]) })
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  // (far enough out that the pines stand at their size — 14 m past the back wall, 12 past the side)
  const Z = -ROOM.zb - 14, X = ROOM.x + 12
  q([[-26, -1, Z], [30, -1, Z], [30, 26, Z], [-26, 26, Z]], 0)
  q([[X, -1, -30], [X, -1, 14], [X, 26, 14], [X, 26, -30]], 73)
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('aU', new GFX.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

// ------------------------------------------------------------------------------------------------ the shaders
const VERT = /* glsl */ `
attribute vec3 aC;
attribute float aM;
attribute vec2 aU;
varying vec3 vC;
varying vec3 vP;
varying vec2 vU;
varying float vM;
void main() {
  vC = aC; vP = position; vU = aU; vM = aM;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`
const NOISE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float line(float x, float w) { return 1.0 - smoothstep(0.0, w, abs(x)); }`
const FRAG = /* glsl */ `
uniform vec2 uCar;   // (the turntable) the car's half width and length
varying vec3 vC;
varying vec3 vP;
varying vec2 vU;
varying float vM;
${NOISE}
void main() {
  vec3 c = vC;
  if (abs(vM - 1.0) < 0.5) {
    // CONCRETE: mottled, its saw-cut joints every 4 m, oil stains, a trowelled sheen
    vec2 p = vU;
    float m = noise(p * 0.9) * 0.5 + noise(p * 3.7) * 0.3 + noise(p * 17.0) * 0.2;
    c *= 0.86 + 0.26 * m;
    vec2 j = abs(fract(p / 4.0 + 0.5) - 0.5) * 4.0;
    c *= 1.0 - 0.45 * max(line(j.x, 0.012), line(j.y, 0.012));
    float st = smoothstep(0.62, 0.8, noise(p * 0.55 + 7.3)) * smoothstep(0.3, 0.7, noise(p * 2.3));
    c *= 1.0 - 0.35 * st;
  } else if (abs(vM - 2.0) < 0.5) {
    // BLOCKS: 40 × 20 cm, stretcher bond, painted — the mortar a shade darker
    vec2 p = vec2(vU.x, vU.y) / vec2(0.4, 0.2);
    p.x += step(1.0, mod(floor(p.y), 2.0)) * 0.5;
    vec2 f = abs(fract(p) - 0.5) * vec2(0.4, 0.2);
    float mort = max(line(0.2 - f.x, 0.012), line(0.1 - f.y, 0.01));
    c *= (0.92 + 0.1 * noise(vU * 3.0)) * (1.0 - 0.28 * mort);
  } else if (abs(vM - 3.0) < 0.5) {
    // TIN: corrugated — the ribs' light and shade, a little streaking
    float r = sin(vU.x * 6.2832 / 0.13);
    c *= (0.86 + 0.16 * r) * (0.9 + 0.12 * noise(vec2(vU.x * 0.7, vU.y * 4.0)));
  } else if (abs(vM - 5.0) < 0.5) {
    c *= 0.85 + 0.3 * step(0.5, fract(vU.x * 9.0 + step(0.5, fract(vU.y * 5.0)) * 0.5));
  } else if (abs(vM - 6.0) < 0.5) {
    c *= 0.82 + 0.25 * noise(vec2(vU.x * 1.2, vU.y * 26.0)) + 0.06 * sin(vU.x * 40.0 + noise(vU * 6.0) * 6.0);
  } else if (abs(vM - 7.0) < 0.5) {
    vec2 h = fract(vU / 0.05) - 0.5;
    c *= 1.0 - 0.6 * step(length(h), 0.17);
  } else if (abs(vM - 8.0) < 0.5) {
    c *= 0.9 + 0.18 * noise(vec2(vU.x * 2.0, vU.y * 9.0));
  } else if (abs(vM - 10.0) < 0.5 || abs(vM - 11.0) < 0.5) {
    // THE TURNTABLE: brushed steel in rings, its plates' seams; the car's own shadow on it (its frame)
    float rr = length(vP.xz), a = atan(vP.z, vP.x);
    c *= 0.93 + 0.07 * sin(rr * 160.0 + noise(vec2(a * 30.0, rr)) * 2.0);
    if (abs(vM - 10.0) < 0.5) {
      c *= 1.0 - 0.5 * line(rr - 0.9, 0.012) - 0.5 * line(rr - 2.2, 0.012);
      c *= 1.0 - 0.4 * line(fract(a * 6.0 / 6.2832 + 0.5) - 0.5, 0.004) * step(0.9, rr);
      vec2 d = abs(vP.xz) - uCar * vec2(0.88, 0.92);
      float e = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
      c *= mix(0.22, 1.0, smoothstep(-0.35, 0.75, e));
    }
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
/**
 * THE OUTDOORS through the doors (2026-12-04 — the user: "the tree you're showing is not good: use an image of our
 * game's trees, taken at noon"): the game itself at noon, out by Northfork Repairs — its pines, its aspens, the river,
 * the peak (`assets/textures/garage/outside.webp`, 2048 × 1024, taken by the free camera: its 55° fov, 2.4 m up).
 * Laid on at the size it was taken — the picture as wide as the camera saw at the quad's distance (21 m: 43.7 m), as
 * high as half that, its horizon at the camera's height: NOTHING STRETCHED. Past its sides it carries on mirrored; over
 * its top, its own sky. Drawn as it was taken — no light, no tone map again.
 */
const OUT_W = 2 * 21 * 2 * Math.tan((27.5 * Math.PI) / 180), OUT_HORIZON = 0.471, OUT_EYE = 2.4
const OUT_FRAG = /* glsl */ `
uniform sampler2D uOut;
varying vec2 vU;
void main() {
  // (the back quad: its door's middle — x 1.5, u 27.5 — the picture's middle; the side one, 20 m out, a little smaller:
  //  its door — z −3.75, u 99.25 — on the picture's left part, another view)
  bool side = vU.x > 60.0;
  float w = side ? ${(OUT_W * 20 / 21).toFixed(3)} : ${OUT_W.toFixed(3)};
  float s = (vU.x - (side ? 99.25 : 27.5)) / w + (side ? 0.24 : 0.5);
  float t = (vU.y - ${OUT_EYE.toFixed(2)}) / (w * 0.5) + ${OUT_HORIZON.toFixed(3)};
  vec3 c = texture(uOut, vec2(s, 1.0 - min(t, 0.996))).rgb;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`

export class GarageRoom {
  readonly group = new GFX.Group()
  readonly table: GFX.Mesh
  private readonly u = { uCar: { value: new GFX.Vector2(1, 2.2) } }
  private readonly mats: GFX.Material[] = []
  private readonly geos: GFX.BufferGeometry[] = []

  /** `later`: made ahead, behind the title — its view outdoors not fetched till it's entered (`shown`) or the player's in */
  constructor(later = false) {
    const mat = new GFX.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG })
    // (the picture fetched when the room is first made — 0.22 MB; the doorway its sky's colour till it's in)
    const outU = { uOut: { value: null as GFX.Texture | null } }
    const shown = (later ? Promise.race([onceIn(3000), new Promise<void>((r) => (this.enter = r))]) : Promise.resolve()).then(() => webpTexture(outsideUrl, true)).then((t) => { t.wrapS = GFX.MirroredRepeatWrapping; t.wrapT = GFX.ClampToEdgeWrapping; t.needsUpdate = true; outU.uOut.value = t })
    const out = new GFX.ShaderMaterial({ uniforms: outU, vertexShader: VERT.replace('attribute vec3 aC;', '').replace('attribute float aM;', '').replace('vC = aC; vP = position; vU = aU; vM = aM;', 'vC = vec3(1.0); vP = position; vU = aU; vM = 0.0;'), fragmentShader: OUT_FRAG })
    const room = buildRoom(), table = buildTable(), outside = buildOutside()
    this.geos.push(room, table, outside)
    this.mats.push(mat, out)
    const roomMesh = new GFX.Mesh(room, mat)
    this.table = new GFX.Mesh(table, mat)
    const outMesh = new GFX.Mesh(outside, out)
    for (const m of [roomMesh, this.table, outMesh]) { m.frustumCulled = false; this.group.add(m) }
    outMesh.visible = false
    void shown.then(() => (outMesh.visible = true))
    this.group.visible = false
  }
  /** Gone into: its view is wanted now. */
  enter: () => void = () => {}
  /** Stood round the car: its floor at (x, y, z), the room facing `heading`; the car's half width and length. */
  place(x: number, y: number, z: number, heading: number, hx: number, hz: number): void {
    this.group.position.set(x, y, z)
    this.group.rotation.set(0, heading, 0)
    this.u.uCar.value.set(hx, hz)
    this.group.updateMatrixWorld(true)
  }
  /** the turntable turned to the car's yaw (room space) */
  turn(yaw: number): void { this.table.rotation.set(0, yaw, 0); this.table.updateMatrixWorld(true) }
  /** (the room's numbers — the harness) */
  get stats(): { triangles: number; vertices: number; draws: number; coplanar: number } {
    let t = 0, v = 0
    for (const g of this.geos) { t += (g.getIndex()?.count ?? 0) / 3; v += g.getAttribute('position').count }
    return { triangles: t, vertices: v, draws: 3, coplanar: coplanarPairs }
  }
  dispose(): void {
    this.group.removeFromParent()
    for (const g of this.geos) g.dispose()
    for (const m of this.mats) m.dispose()
  }
}
