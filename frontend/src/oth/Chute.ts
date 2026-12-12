import * as GFX from './gfx'
import { STRIPS, stripFrame, stripYard, type Strip } from './Airstrips'
import type { MapData } from './MapData'
import { markerMaterial, markerMesh, type MarkerUniforms } from './Marker'

/**
 * THE PARACHUTE (2026-12-12 — docs/PLAN_fuel_chute.md §6; the user: "in plane if he don't have parachute then he can't
 * get out while flying. only parachute user can get out, else just go and crash"):
 *  - BOUGHT at a yellow circle by each airstrip's yard (`ChuteShops`), 150 ◆, one carried (journal.chutes);
 *  - THE JUMP (main.ts `jump`): out of a plane in flight — F, or the wheel's JUMP — only with one; FREE FALL
 *    (fight.py's chute_fall, ~52 m/s at most, A / D turn, W tracks forward), OPENED with Space or by itself 150 m over
 *    the ground (`ChuteFlight`), the canopy inflating 1.6 s, then FLOWN: A / D turn (and sink faster), W faster, S
 *    slower — the flare near the ground; LANDED: a few running steps (chute_land) and on foot. Too fast at the ground
 *    (opened too low): down hard.
 *  - THE CANOPY (`canopyGeometry`): a ram-air wing of nine cells, amber and black, its lines down to the risers at his
 *    shoulders — built here, once, ~650 triangles, one draw (no download); the pack on his back while he falls.
 *  - CO-OP: Kind.Foot with FLAG_HITCHED (+ FLAG_AIM: still falling) — Remotes.ts draws the fall and the canopy.
 */
export const CHUTE = {
  /** the most a body falls belly down (m/s) */
  vFall: 52,
  /** opened by itself this high over the ground (m) */
  openAuto: 150,
  /** the canopy inflating — on the air it falls through (m fallen; ~1 s from a full free fall): opened too low, it isn't
   *  full by the ground */
  openFall: 45,
  /** (drawn on another's screen, where the fall isn't known: s) */
  openTime: 1.2,
  /** … and never sooner than this after the jump — clear of the plane (s) */
  clear: 1.2,
  /** under it: across the ground (m/s) — W, nothing, S */
  fwdFast: 12, fwd: 9, fwdSlow: 5,
  /** … and down (m/s); more in a turn */
  sinkFast: 6.2, sink: 4.6, sinkSlow: 3.0, sinkTurn: 2.4,
  /** its turn at full A / D (rad/s) */
  turn: 0.95,
  /** free fall: tracking forward with W (m/s across), the body's turn (rad/s) */
  track: 7, fallTurn: 1.6,
  /** down faster than this at the ground: hurt (m/s) */
  hard: 8,
  /** (the walker's root — his feet — to the harness at his shoulders, hung: m) */
  shoulder: 1.45,
} as const

export type ChutePhase = 'fall' | 'open' | 'canopy' | 'landed'
export interface ChuteInput { turn: number; fwd: number; open: boolean }

/** ONE JUMPER'S FLIGHT — the player's, the companion's: `p` his feet (world), `v` m/s, `heading` the way he faces. */
export class ChuteFlight {
  phase: ChutePhase = 'fall'
  readonly p = new GFX.Vector3()
  readonly v = new GFX.Vector3()
  heading = 0
  /** the canopy out: 0 packed … 1 flying */
  open = 0
  /** its bank in a turn (rad, + into a turn to the left — the heading growing) */
  bank = 0
  /** s since the jump */
  t = 0
  /** at the ground: how fast he came down (m/s) */
  impact = 0
  private turnK = 0

  start(p: GFX.Vector3, v: GFX.Vector3, heading: number): void {
    this.p.copy(p); this.v.copy(v); this.heading = heading
    this.phase = 'fall'; this.open = 0; this.bank = 0; this.t = 0; this.impact = 0; this.turnK = 0
  }

  /** One step: `ground` the ground's (or water's) height under him. */
  step(dt: number, inp: ChuteInput, ground: number): void {
    if (this.phase === 'landed') return
    this.t += dt
    const C = CHUTE, v = this.v, fx = -Math.sin(this.heading), fz = -Math.cos(this.heading)
    const agl = this.p.y - ground
    if (this.phase === 'fall') {
      // (belly down: gravity against the air's drag, the plane's speed across the ground bled off — W tracks forward)
      const vy = Math.min(0, v.y)
      v.y += (-9.81 + 9.81 * (vy * vy) / (C.vFall * C.vFall)) * dt
      const want = Math.max(0, inp.fwd) * C.track, kh = 1 - Math.exp(-dt * 0.45)
      v.x += (fx * want - v.x) * kh; v.z += (fz * want - v.z) * kh
      this.heading += inp.turn * C.fallTurn * dt
      // (opened with Space, or by itself 150 m over the ground — a moment after the jump either way, clear of the plane)
      if ((inp.open || agl < C.openAuto) && this.t > C.clear) this.phase = 'open'
    }
    if (this.phase === 'open' || this.phase === 'canopy') {
      if (this.phase === 'open') { this.open = Math.min(1, this.open + Math.max(0, -v.y) * dt / C.openFall); if (this.open >= 1) this.phase = 'canopy' }
      this.turnK += (inp.turn - this.turnK) * Math.min(1, dt * 3)
      const fwd = inp.fwd > 0.2 ? C.fwdFast : inp.fwd < -0.2 ? C.fwdSlow : C.fwd
      const sink = (inp.fwd > 0.2 ? C.sinkFast : inp.fwd < -0.2 ? C.sinkSlow : C.sink) + Math.abs(this.turnK) * C.sinkTurn
      // (the canopy slows him as it fills — hard at first, then to its own glide)
      //  (half full it is hardly a brake: its drag grows as the fourth power of how full it is — opened too low, he is
      //  still falling fast at the ground)
      const k = 1 - Math.exp(-dt * (this.phase === 'open' ? 0.1 + 3.4 * this.open ** 4 : 2.2))
      v.x += (fx * fwd - v.x) * k; v.z += (fz * fwd - v.z) * k; v.y += (-sink - v.y) * k
      this.heading += this.turnK * C.turn * this.open * dt
      this.bank += (this.turnK * 0.42 - this.bank) * Math.min(1, dt * 2.5)
    }
    this.p.addScaledVector(v, dt)
    if (this.p.y <= ground) {
      this.impact = Math.max(0, -v.y)
      this.p.y = ground
      this.phase = 'landed'
    }
  }
}

// ------------------------------------------------------------------------------------------------ the canopy
const SPAN = 8.4, CHORD = 3.0, HIGH = 6.2, ARC_R = 10, CELLS = 9
const US = [0.03, 0.08, 0.16, 0.28, 0.42, 0.58, 0.74, 0.88, 1.0]
const AMBER: [number, number, number] = [0.86, 0.52, 0.1], DARK: [number, number, number] = [0.11, 0.11, 0.12]
/** (half its thickness at u of the chord — NACA 0015's, the trailing edge closed) and its camber */
const half = (u: number) => 5 * 0.15 * CHORD * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4)
const camber = (u: number) => 0.09 * CHORD * 4 * u * (1 - u)

let geo: GFX.BufferGeometry | null = null
/** THE CANOPY AND ITS LINES (its space: the harness at the origin, up +y, its leading edge toward −z — forward): one
 *  closed wing wound outward (NOTHING INSIDE OUT), its cells' mouths open at the front, flat-shaded. Made once. */
export function canopyGeometry(): GFX.BufferGeometry {
  if (geo) return geo
  const pos: number[] = [], nor: number[] = [], col: number[] = []
  const a = new GFX.Vector3(), b = new GFX.Vector3(), n = new GFX.Vector3()
  const tri = (p0: GFX.Vector3, p1: GFX.Vector3, p2: GFX.Vector3, c: readonly number[]) => {
    a.subVectors(p1, p0); b.subVectors(p2, p0); n.crossVectors(a, b).normalize()
    for (const p of [p0, p1, p2]) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c[0], c[1], c[2]) }
  }
  const quad = (p0: GFX.Vector3, p1: GFX.Vector3, p2: GFX.Vector3, p3: GFX.Vector3, c: readonly number[]) => { tri(p0, p1, p2, c); tri(p0, p2, p3, c) }
  // (a point of the wing: across the span at boundary i, along the chord at u, on the top (1) or the bottom (−1))
  const at = (i: number, u: number, side: number, out = new GFX.Vector3()) => {
    const th = (i / CELLS - 0.5) * (SPAN / ARC_R), sx = Math.sin(th), cy = Math.cos(th)
    const h = camber(u) + side * half(u) * (side > 0 ? 1 : 0.55)
    const z = -CHORD * 0.42 + u * CHORD
    return out.set(ARC_R * sx + sx * h, HIGH + ARC_R * (cy - 1) + cy * h, z)
  }
  const shade = (c: readonly number[], k: number) => [c[0] * k, c[1] * k, c[2] * k]
  for (let i = 0; i < CELLS; i++) {
    const c = i % 2 ? DARK : AMBER, under = shade(c, 0.72)
    for (let j = 0; j < US.length - 1; j++) {
      // the top skin (facing up and out), the bottom skin (facing down)
      quad(at(i, US[j], 1), at(i, US[j + 1], 1), at(i + 1, US[j + 1], 1), at(i + 1, US[j], 1), c)
      quad(at(i, US[j], -1), at(i + 1, US[j], -1), at(i + 1, US[j + 1], -1), at(i, US[j + 1], -1), under)
    }
    // its mouth at the front: dark inside
    quad(at(i, US[0], 1), at(i + 1, US[0], 1), at(i + 1, US[0], -1), at(i, US[0], -1), [0.04, 0.035, 0.03])
  }
  // the end ribs closing the two tips (facing outward)
  for (const [i, s] of [[0, -1], [CELLS, 1]] as const) {
    for (let j = 0; j < US.length - 1; j++) {
      const t0 = at(i, US[j], 1), t1 = at(i, US[j + 1], 1), b0 = at(i, US[j], -1), b1 = at(i, US[j + 1], -1)
      if (s < 0) quad(t0, b0, b1, t1, AMBER); else quad(t0, t1, b1, b0, AMBER)
    }
  }
  // THE LINES: three rows along the chord at every boundary, down to the risers' tops over his shoulders, then the risers
  const LINE = [0.78, 0.76, 0.72], r = 0.014
  // (each line's prism turned its own way — a row's lines lie in one plane and meet at the riser: faces turned alike
  //  lay in one plane there, overlapping — zfight.mjs)
  let turn = 0
  const line = (p: GFX.Vector3, q: GFX.Vector3, rr = r) => {
    const ph = (turn++ * 0.37) % 1
    const d = new GFX.Vector3().subVectors(q, p).normalize()
    const u = new GFX.Vector3(0, 1, 0).cross(d)
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0)
    u.normalize()
    const w = new GFX.Vector3().crossVectors(d, u).normalize()
    const ring = [0, 1, 2].map((k) => { const ang = (k / 3 + ph) * Math.PI * 2; return u.clone().multiplyScalar(Math.cos(ang) * rr).addScaledVector(w, Math.sin(ang) * rr) })
    for (let k = 0; k < 3; k++) {
      const o0 = ring[k], o1 = ring[(k + 1) % 3]
      quad(p.clone().add(o0), p.clone().add(o1), q.clone().add(o1), q.clone().add(o0), LINE)
    }
  }
  const riser = (sx: number) => new GFX.Vector3(sx * 0.2, 0.62, 0)
  for (let i = 0; i <= CELLS; i++) for (const u of [0.08, 0.42, 0.88]) line(at(i, u, -1), riser(i < CELLS / 2 ? -1 : 1))
  for (const sx of [-1, 1]) line(riser(sx), new GFX.Vector3(sx * 0.19, 0, 0.02), 0.022)
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new GFX.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new GFX.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new GFX.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2))
  g.computeBoundingSphere()
  return (geo = g)
}

let packGeo: GFX.BufferGeometry | null = null
/** The PACK on his back (its space: the spine bone's — a box 0.32 × 0.42 × 0.16 m behind it), olive canvas, its top flap amber;
 *  six faces wound outward. */
export function packGeometry(): GFX.BufferGeometry {
  if (packGeo) return packGeo
  const pos: number[] = [], nor: number[] = [], col: number[] = []
  const hx = 0.16, hy = 0.21, hz = 0.08, cz = -0.16, cy = 0.02
  // (each face: its normal n and an axis u across it; v = n × u, so u × v = n — wound outward)
  const faces: [number[], number[]][] = [[[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0]], [[0, -1, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 0]], [[0, 0, -1], [1, 0, 0]]]
  const H = [hx, hy, hz]
  for (const [nn, u] of faces) {
    const v = [nn[1] * u[2] - nn[2] * u[1], nn[2] * u[0] - nn[0] * u[2], nn[0] * u[1] - nn[1] * u[0]]
    const c = nn[1] > 0 ? [0.7, 0.42, 0.08] : [0.26, 0.25, 0.15]
    const corner = (su: number, sv: number) => [0, 1, 2].map((k) => nn[k] * H[k] + su * u[k] * H[k] + sv * v[k] * H[k] + (k === 1 ? cy : k === 2 ? cz : 0))
    const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...q[i]); nor.push(...nn); col.push(...c) }
  }
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new GFX.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new GFX.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new GFX.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2))
  g.computeBoundingSphere()
  return (packGeo = g)
}

const M = new GFX.Matrix4(), Q = new GFX.Quaternion(), E = new GFX.Euler(), S = new GFX.Vector3(), P = new GFX.Vector3()
/** ONE JUMPER'S CANOPY AND PACK, drawn: `place` each frame (hidden when packed and not falling). */
export class ChuteRig {
  readonly canopy: GFX.Mesh
  readonly pack: GFX.Mesh
  constructor(mat: GFX.Material) {
    this.canopy = new GFX.Mesh(canopyGeometry(), mat)
    this.pack = new GFX.Mesh(packGeometry(), mat)
    for (const m of [this.canopy, this.pack]) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false }
  }
  /** The canopy over the harness at `feet` (+ CHUTE.shoulder), turned `heading`, banked, `open` 0 … 1 (it fills — the
   *  whole of it grows evenly: nothing stretched); the pack on the spine bone's matrix (null: no pack). */
  place(feet: GFX.Vector3 | null, heading: number, bank: number, open: number, spine: GFX.Matrix4 | null): void {
    const on = !!feet && open > 0.001
    this.canopy.visible = on
    if (on && feet) {
      const k = open < 1 ? 0.12 + 0.88 * (1 - (1 - open) ** 3) * (1 + 0.08 * Math.sin(open * Math.PI)) : 1
      E.set(-0.08 * (1 - open), heading, bank, 'YXZ')
      Q.setFromEuler(E)
      M.compose(P.set(feet.x, feet.y + CHUTE.shoulder, feet.z), Q, S.set(k, k, k))
      this.canopy.matrix.copy(M); this.canopy.matrixWorld.copy(M)
    }
    this.pack.visible = !!spine
    if (spine) { this.pack.matrix.copy(spine); this.pack.matrixWorld.copy(spine) }
  }
  hide(): void { this.canopy.visible = false; this.pack.visible = false }
  dispose(): void { this.canopy.removeFromParent(); this.pack.removeFromParent() }
}

// ------------------------------------------------------------------------------------------------ where it is bought
export interface ChuteShop { strip: Strip; name: string; x: number; z: number; mesh: GFX.Mesh; u: MarkerUniforms }
/** The circle: its radius (m) and its column's height — the pumps'. */
export const CHUTE_MARK = { r: 2.2, h: 1.1 } as const

/** THE PARACHUTE'S CIRCLES — one by each airstrip's yard, 10 m from its middle toward the strip and 4 m along it (clear
 *  of the hangar and the planes' bays), a yellow circle as the pumps' (one draw near, none far). */
export class ChuteShops {
  readonly list: ChuteShop[] = []
  readonly group = new GFX.Group()
  constructor(map: MapData, ground: (x: number, z: number) => number) {
    for (const s of STRIPS) {
      const y = stripYard(map, s)
      const [x, z] = stripFrame(s).at(y.z - 4, y.x - y.side * 10)
      const { mat, u } = markerMaterial()
      const mesh = markerMesh(x, z, CHUTE_MARK.r, CHUTE_MARK.h, ground, mat)
      mesh.visible = false
      this.group.add(mesh)
      this.list.push({ strip: s, name: `${s.name} parachutes`, x, z, mesh, u })
    }
  }
  markAt(x: number, z: number): ChuteShop | null {
    for (const p of this.list) if ((x - p.x) ** 2 + (z - p.z) ** 2 < (CHUTE_MARK.r + 0.4) ** 2) return p
    return null
  }
  nearest(x: number, z: number): { p: ChuteShop; d: number } | null {
    let best: ChuteShop | null = null, bd = Infinity
    for (const p of this.list) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p } }
    return best ? { p: best, d: bd } : null
  }
  update(cx: number, cz: number, off: ChuteShop | null = null): void {
    for (const p of this.list) {
      const on = p !== off && (p.x - cx) ** 2 + (p.z - cz) ** 2 < 400 * 400
      if (p.mesh.visible !== on) p.mesh.visible = on
    }
  }
}
