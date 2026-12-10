import * as GFX from './gfx'
import type { MapData } from './MapData'
import type { Vehicle } from './Vehicle'
import type { Session } from '../net/Session'
import type { RopeState } from '../net/wire'
import type { TowPoints } from '../assets/loadModels'
import { lockMouse, mouseLocked } from './mouseLook'

/**
 * THE WINCH AND ITS TOW ROPE, FROM THE SEAT (2026-12-10 — the user: "now the user needs to get out of the car to do
 * that, so remove that: click a key and the mouse pointer becomes a small circle, and we can point it at trees and
 * tree stumps — the rope ties a knot there, and we click the same button to pull. On cars: click a car and it gets
 * attached to the other car's back; then that player can pull you to a garage so you can repair. High-power cars can
 * help others climb hills"). Before it (2026-11-25) the hook was carried BY HAND, out of the car, onto another
 * player's car only — the walk, the four Blender moves and the carry are gone with it.
 *
 * Every car has a winch behind its front bumper (its FAIRLEAD — where the line comes out) and three RECOVERY POINTS a
 * hook can go on, one hook each, as a real 4×4: two shackles at the front (left, right) and the hitch at the back.
 *
 *   AIM        WINCH (the wheel) / E at the wheel of the car: the pointer is a small circle (the mouse let go of the
 *              camera; on a phone, a tap is the pointing). Over something the line can go on, within its 25 m, the
 *              circle closes amber and says what it is:
 *                a TREE or a STUMP — the woods' sawn ones, a felled tree's;
 *                another player's CAR — the nearest free point of it to your winch: its rear hitch when you're behind
 *                  it (the tow), a front shackle when you face it (pulling it out);
 *                a sealed vault's KEYSTONE (Wardens.ts).
 *   HOOK       a click: the line is thrown — round a trunk it's taken once about it and hooked back on itself (THE
 *              KNOT: a ring of the rope hugging the bark, the hook on it); on a car the hook goes in the tow eye.
 *              E, Esc or the right button instead: put away.
 *   PULL       E again: the drum pulls in at 0.9 m/s (E: stop). The line is a stiff spring once taut — up to TMAX (a
 *              9 500 lb winch); harder than that it stalls. On a tree it pulls YOUR car to it (all in: it lets go by
 *              itself). Between two cars it pulls BOTH, each in its own player's game — so the one in front just
 *              DRIVES: the line comes taut and you're towed — to a garage's circle (it opens for you; the line lets go),
 *              or up a hill behind a stronger car, your own wheels helping.
 *   UNHOOK     HOLD E (0.45 s) — or the wheel's UNHOOK.
 *
 * On the wire: `rope` (net/wire.ts) — none | hooked, whose car and which point, or (to 0) a fixed thing at x y z —
 * `point` then says what: 0 a ring (the keystone), 1 a tree, 2 a stump (the knot drawn round it) —, the line's
 * length, the winch running. The others draw every rope and pull their own car when it's on the end of one. (`hand`,
 * the old carried state, is still the server's word for "your hook was let go of": the line winds in.)
 */
export const ROPE_MAX = 25
/** THE COMPANION'S CAR on a line (solo — Companion.towed): the `sid` it goes by, as a co-op player's car goes by theirs */
export const COMP_SID = -1
const REEL = 0.9, MIN_LEN = 1.5
/** The line as a spring (N/m), its damping (N·s/m), the most the winch pulls (N). */
const K = 60000, C = 8000, TMAX = 42000
/** BETWEEN TWO CARS the line is a KINETIC ROPE (2026-12-10 — towing): softer (9 kN a metre of stretch) and damped by
 *  the two ends' speed APART — each car is pulled in its own player's game, toward the other as drawn there, a moment
 *  behind where it is (LAG_MS more than its drawn delay: the wire's own way there): with the stiff line a tow at
 *  5 km/h hammered — the front car hauled back by a rear one drawn 0.3 m behind itself, then let go. The other end is
 *  put where it is NOW (its speed × how far behind it's drawn). */
const K_TOW = 9000, C_TOW = 5000, LAG_MS = 20
/** TOWED UP A HILL: this share of the slope's pull on the car on the low end of a line between two cars is taken off
 *  it (as the climb assist takes the steep part of a slope off a car climbing alone — VehicleSim.ts): a 3 t truck
 *  hauling another, its driver's hands off, up 19° of grass needs 19 kN at its tyres; floored from a stand its
 *  wheels spin and it has ~15 — it stood there at 1 km/h (towtest.mjs; at 0.6 still). A wrecked car must come home to
 *  a garage over the hills. */
const TOW_LIFT = 0.85

/** Something else a hook goes on (a Warden vault's keystone — Wardens.ts): where its ring is, its name, what happens
 *  when it has been PULLED — the line held taut for long enough. */
export interface WinchAnchor { x: number; y: number; z: number; what: string; onPulled: () => void }
/** The load on the line (in the car's weights × seconds) that pulls such a thing out. */
const PULL = 1.5

/** What a car's points are worked out from: its own model — where its bumpers' faces are (`tow`: loadModels `towOf`),
 *  and its sizes (a model with no bumper found: by its box, as every car was till 2026-11-27 — in the air on most). */
interface Dims { half: { x: number; y: number; z: number }; front: number; rear: number; wheelRadius: number; tow?: TowPoints | null }
/** How far before the bumper's face a hook's bowl sits in its eye, and the line leaves the fairlead (m). */
const OUT = 0.035, LEAD_OUT = 0.022
/** A car in the world: where it is (its root) and its sizes. */
export interface TowCar { root: GFX.Object3D; dims: Dims; name: string }
const POINT_NAMES = ['front left', 'front right', 'rear']

/** A car's FAIRLEAD (where its winch line comes out) in its own space. */
function fairlead(d: Dims, out: GFX.Vector3): GFX.Vector3 {
  const t = d.tow
  return t ? out.set(t.fairlead[0], t.fairlead[1], t.fairlead[2] - LEAD_OUT) : out.set(0, d.wheelRadius + 0.32, d.front - 0.02)
}
/** A car's recovery point k where its tow eye stands ON the bumper (its own space). */
function eyeBase(d: Dims, k: number, out: GFX.Vector3): GFX.Vector3 {
  const t = d.tow
  if (t) return out.set(t.points[k][0], t.points[k][1], t.points[k][2])
  return k === 2 ? out.set(0, d.wheelRadius + 0.1, d.rear) : out.set((k === 0 ? -1 : 1) * d.half.x * 0.55, d.wheelRadius + 0.1, d.front)
}
/** A car's recovery point k (0 front left, 1 front right, 2 the rear hitch) in its own space. */
function pointOf(d: Dims, k: number, out: GFX.Vector3): GFX.Vector3 {
  // (where a hook's bowl sits: in the tow eye, out before the bumper's face)
  eyeBase(d, k, out)
  out.z += k === 2 ? OUT : -OUT
  return out
}
const toWorld = (c: TowCar, v: GFX.Vector3) => v.applyMatrix4(c.root.matrixWorld)

/** THE HOOK (a forged winch hook, red, its latch steel): made here — its eye, the shank, the bowl, the latch. Its own
 *  space: the eye up (+y), the bowl's middle at the origin, the opening to +x. */
function hookGeometry(): GFX.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []
  const tube = (path: GFX.Vector3[], r: number, c: [number, number, number], sides = 7) => {
    const base = pos.length / 3, t = new GFX.Vector3(), n = new GFX.Vector3(), b = new GFX.Vector3(), up = new GFX.Vector3(0, 0, 1)
    for (let i = 0; i < path.length; i++) {
      t.subVectors(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]).normalize()
      n.crossVectors(up, t).normalize(); b.crossVectors(t, n)
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2, cx = Math.cos(a), cy = Math.sin(a)
        const nx = n.x * cx + b.x * cy, ny = n.y * cx + b.y * cy, nz = n.z * cx + b.z * cy
        pos.push(path[i].x + nx * r, path[i].y + ny * r, path[i].z + nz * r); nor.push(nx, ny, nz); uv.push(s / sides, i / path.length); col.push(...c)
      }
    }
    for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < sides; s++) {
      const a = base + i * (sides + 1) + s, d = a + sides + 1
      idx.push(a, d, a + 1, a + 1, d, d + 1)
    }
  }
  // (forged and painted: a deep red, not a toy's; the latch's spring steel dull)
  const red: [number, number, number] = [0.21, 0.022, 0.018], steel: [number, number, number] = [0.13, 0.135, 0.13]
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return new GFX.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0) })
  // (the bowl: round under its middle from the shank to the tip, up on the far side)
  const R = 0.034
  tube([new GFX.Vector3(-R, 0.115, 0), new GFX.Vector3(-R, 0.06, 0), ...arc(0, 0, R, Math.PI, Math.PI * 2 + 0.75, 12)], 0.011, red)
  // the eye at the top, the line's thimble through it
  tube(arc(-R, 0.135, 0.019, -Math.PI / 2, Math.PI * 1.5, 12), 0.006, red)
  // the latch: from the shank to the tip
  tube([new GFX.Vector3(-R + 0.006, 0.05, 0), new GFX.Vector3(R * Math.cos(0.75) - 0.004, R * Math.sin(0.75) + 0.004, 0)], 0.0035, steel, 5)
  return built(pos, nor, uv, col, idx)
}
function built(pos: number[], nor: number[], uv: number[], col: number[], idx: number[]): GFX.BufferGeometry {
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new GFX.BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('uv', new GFX.BufferAttribute(new Float32Array(uv), 2))
  g.setAttribute('color', new GFX.BufferAttribute(new Float32Array(col), 3))
  g.setIndex(idx)
  return g
}
/** A car's TOW EYE (a recovery point — the cars' models have none): a forged steel loop out of the bumper on a plate.
 *  Its own space: the loop's middle at the origin, standing up in the y-z plane, out toward −z. */
function eyeGeometry(): GFX.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []
  const c: [number, number, number] = [0.09, 0.092, 0.095], R = 0.032, r = 0.0085, n = 16, sides = 7
  const base = pos.length / 3
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, cx = Math.cos(a), cy = Math.sin(a)
    for (let s = 0; s <= sides; s++) {
      const b = (s / sides) * Math.PI * 2, rr = R + r * Math.cos(b)
      // (the ring in the y-z plane; its tube's round in the ring's own radial-x plane)
      pos.push(r * Math.sin(b), cy * rr, cx * rr - R * 0.6); nor.push(Math.sin(b), cy * Math.cos(b), cx * Math.cos(b)); uv.push(i / n, s / sides); col.push(...c)
    }
  }
  for (let i = 0; i < n; i++) for (let s = 0; s < sides; s++) { const a = base + i * (sides + 1) + s, d = a + sides + 1; idx.push(a, d, a + 1, a + 1, d, d + 1) }
  return built(pos, nor, uv, col, idx)
}
/** The hook's eye in its own space (where the line ends). */
const EYE = new GFX.Vector3(-0.034, 0.155, 0)

/** One rope drawn: a ROUND line (a tow rope, 22 mm — 12 mm till 2026-12-10: seen from the seat's chase camera now, not
 *  from beside it in the hand, it was a hair —, dark grey; lit as the world is) from a to b. Hung by
 *  its slack, then LAID ON THE GROUND AS IT IS DRAWN (`ground`): it never goes into the earth (2026-11-25, the user: "why
 *  does the rope go under the terrain" — it lay on the map's height, and the terrain is drawn as flat triangles over a
 *  2 m grid: in a hollow the drawn ground is above the true one). Carried, the line paid out lies on the ground — off
 *  the fist it drops to it in a metre, and rises to the fairlead the same way. `centre`: its middle line (the harness). */
const SEG = 72, SIDES = 6, ROPE_R = 0.011
class Line {
  readonly mesh: GFX.Mesh
  readonly centre = new Float32Array((SEG + 1) * 3)
  private readonly pos = new Float32Array((SEG + 1) * (SIDES + 1) * 3)
  private readonly nor = new Float32Array((SEG + 1) * (SIDES + 1) * 3)
  private readonly geo = new GFX.BufferGeometry()
  constructor(mat: GFX.Material) {
    const n = (SEG + 1) * (SIDES + 1), col = new Float32Array(n * 3), uv = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { col[i * 3] = 0.045; col[i * 3 + 1] = 0.046; col[i * 3 + 2] = 0.05 }
    this.geo.setAttribute('position', new GFX.BufferAttribute(this.pos, 3).setUsage(GFX.DynamicDrawUsage))
    this.geo.setAttribute('normal', new GFX.BufferAttribute(this.nor, 3).setUsage(GFX.DynamicDrawUsage))
    this.geo.setAttribute('uv', new GFX.BufferAttribute(uv, 2))
    this.geo.setAttribute('color', new GFX.BufferAttribute(col, 3))
    const idx: number[] = []
    for (let i = 0; i < SEG; i++) for (let k = 0; k < SIDES; k++) {
      const a = i * (SIDES + 1) + k, d = a + SIDES + 1
      idx.push(a, d, a + 1, a + 1, d, d + 1)
    }
    this.geo.setIndex(idx)
    this.mesh = new GFX.Mesh(this.geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }
  set(a: GFX.Vector3, b: GFX.Vector3, len: number, ground: (x: number, z: number) => number, carried: boolean): void {
    const d = a.distanceTo(b), C = this.centre
    // (the slack's sag; carried, the line paid out lies down — as much sag as drops it to the ground in a metre)
    let sag = Math.sqrt(Math.max(0, len * len - d * d)) * 0.5
    if (carried) sag = Math.max(sag, 0.24 * d + 0.2)
    const lift = ROPE_R + 0.012
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t
      const y = a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t)
      C[i * 3] = x; C[i * 3 + 1] = Math.max(y, ground(x, z) + lift); C[i * 3 + 2] = z
    }
    // the tube round it
    const P = this.pos, N = this.nor
    for (let i = 0; i <= SEG; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(SEG, i + 1)
      let tx = C[i1 * 3] - C[i0 * 3], ty = C[i1 * 3 + 1] - C[i0 * 3 + 1], tz = C[i1 * 3 + 2] - C[i0 * 3 + 2]
      const tl = Math.hypot(tx, ty, tz) || 1
      tx /= tl; ty /= tl; tz /= tl
      // (n: across it, level; m: the third way)
      let nx = tz, nz = -tx
      const nl = Math.hypot(nx, nz)
      if (nl < 1e-4) { nx = 1; nz = 0 } else { nx /= nl; nz /= nl }
      const mx = ty * nz, my = tz * nx - tx * nz, mz = -ty * nx
      for (let k = 0; k <= SIDES; k++) {
        const th = (k / SIDES) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th)
        const ox = nx * c + mx * s, oy = my * s, oz = nz * c + mz * s, o = (i * (SIDES + 1) + k) * 3
        P[o] = C[i * 3] + ox * ROPE_R; P[o + 1] = C[i * 3 + 1] + oy * ROPE_R; P[o + 2] = C[i * 3 + 2] + oz * ROPE_R
        N[o] = ox; N[o + 1] = oy; N[o + 2] = oz
      }
    }
    this.geo.attributes.position.needsUpdate = true
    this.geo.attributes.normal.needsUpdate = true
    this.geo.computeBoundingSphere()
    this.mesh.visible = true
  }
}

/** THE KNOT round a trunk: the line taken once about it and hooked back on itself — a level ring of the same rope
 *  hugging the bark (its radius the trunk's there). */
const LOOP_N = 22
class Loop {
  readonly mesh: GFX.Mesh
  private readonly pos = new Float32Array((LOOP_N + 1) * (SIDES + 1) * 3)
  private readonly nor = new Float32Array((LOOP_N + 1) * (SIDES + 1) * 3)
  private readonly geo = new GFX.BufferGeometry()
  private key = ''
  constructor(mat: GFX.Material) {
    const n = (LOOP_N + 1) * (SIDES + 1), col = new Float32Array(n * 3), uv = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { col[i * 3] = 0.045; col[i * 3 + 1] = 0.046; col[i * 3 + 2] = 0.05 }
    this.geo.setAttribute('position', new GFX.BufferAttribute(this.pos, 3).setUsage(GFX.DynamicDrawUsage))
    this.geo.setAttribute('normal', new GFX.BufferAttribute(this.nor, 3).setUsage(GFX.DynamicDrawUsage))
    this.geo.setAttribute('uv', new GFX.BufferAttribute(uv, 2))
    this.geo.setAttribute('color', new GFX.BufferAttribute(col, 3))
    const idx: number[] = []
    for (let i = 0; i < LOOP_N; i++) for (let k = 0; k < SIDES; k++) { const a = i * (SIDES + 1) + k, d = a + SIDES + 1; idx.push(a, d, a + 1, a + 1, d, d + 1) }
    this.geo.setIndex(idx)
    this.mesh = new GFX.Mesh(this.geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }
  /** Round the trunk whose middle is (x, z), at height y, radius r (rewritten only when it has changed). */
  set(x: number, y: number, z: number, r: number): void {
    this.mesh.visible = true
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)},${r.toFixed(2)}`
    if (key === this.key) return
    this.key = key
    const P = this.pos, N = this.nor, R = r + ROPE_R
    for (let i = 0; i <= LOOP_N; i++) {
      const a = (i / LOOP_N) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a)
      for (let k = 0; k <= SIDES; k++) {
        const th = (k / SIDES) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), o = (i * (SIDES + 1) + k) * 3
        // (the tube's round in the plane of the ring's radius and the upright)
        P[o] = x + cx * (R + c * ROPE_R); P[o + 1] = y + s * ROPE_R; P[o + 2] = z + cz * (R + c * ROPE_R)
        N[o] = cx * c; N[o + 1] = s; N[o + 2] = cz * c
      }
    }
    this.geo.attributes.position.needsUpdate = true
    this.geo.attributes.normal.needsUpdate = true
    this.geo.computeBoundingSphere()
  }
}

/** A DRAWN trunk's radius y m up from its foot, for a tree h tall (treeGeometry.ts: the conifer's prism 0.022 h at the
 *  foot to 0.0099 h at 30 %; the broadleaf's limb 0.026 h → 0.016 h at its fork, ~33 %; Trees.ts: a snag's 2.2× as
 *  thick and 0.9 as tall, an oak's 2.4× and 0.86) — a touch inside its corners: the prism has five sides, the ring
 *  bites the bark at them and lies near its flats. */
const trunkR = (h: number, species: number, y: number): number => {
  let s = y / h, k = 1
  if (species === 2) { s /= 0.9; k = 2.2 } else if (species === 6) { s /= 0.86; k = 2.4 }
  const t = Math.max(0, Math.min(1, (s + 0.02) / (species >= 3 ? 0.35 : 0.32)))
  return (species >= 3 ? 0.026 - 0.01 * t : 0.022 - 0.0121 * t) * k * h * 0.93
}
/** How high up a tree h tall the line goes round it (m). */
const knotY = (h: number) => Math.min(0.9, h * 0.14)
/** A tree's values in the trees' list (Trees.ts TREE_STRIDE: x, y, z, height, rotation, species, seed, rank). */
const TS = 8

/** What the winch needs of the game (main.ts). */
export interface WinchHost {
  car: Vehicle
  camera: GFX.PerspectiveCamera
  /** the game's canvas (where the pointer points) */
  canvas: HTMLElement
  map: () => MapData
  /** At the wheel of the car. */
  inCar(): boolean
  /** Co-op: the session and the others' cars (driven or parked, drawn). */
  session(): Session | null
  carOf(sid: number): TowCar | null
  /** A vault's keystone near (Wardens.ts). */
  extra(): WinchAnchor[]
  /** SOLO: the companion's car (null: none, or not a friend's) — a target as a player's car is (COMP_SID), and the line
   *  dragging it (Companion.towed: the point where it is after; its speed) */
  comp?(): { car: TowCar; towed(local: GFX.Vector3, from: GFX.Vector3, len: number, k: number, dt: number, out: GFX.Vector3): { x: number; y: number; z: number } } | null
  /** The trees: every one (TREE_STRIDE floats each), how many, the felled. */
  trees(): { data: Float32Array; count: number; gone: Set<number> } | null
  /** The woods' sawn stumps within r of (x, z): x, y (the ground), z, its size (× the model's 0.28 m radius) — 4 each. */
  stumps(x: number, z: number, r: number, out: number[]): number[]
  toast(m: string, ms?: number): void
}

/** Something that stands: `kind` 0 a ring (a keystone), 1 a tree, 2 a stump; (x, y, z) the ring — or the trunk's
 *  middle at the knot's height, `r` its radius there. */
interface Fixed { kind: number; x: number; y: number; z: number; r: number; what: string; anchor?: WinchAnchor }
type Target = { sid: number; point: number } | { fixed: Fixed }
/** A thing the pointer can be put on: its target, the upright stretch of it the pointer is matched to (from (x, y, z)
 *  up h), how near that must be (m, at its distance), how far the line would run, what it says. */
interface Cand { t: Target; x: number; y: number; z: number; h: number; w: number; run: number; what: string }

const HOLD = 0.45, THROW = 0.3

export class Winch {
  /** E is the winch's (main.ts: at the wheel of the car). */
  keysOn = true
  readonly group = new GFX.Group()
  state: 'stowed' | 'aim' | 'hooked' = 'stowed'
  /** The line paid out (m); the drum pulling in. */
  len = 0
  reel = false
  private target: Target | null = null
  private pulled = 0
  /** the throw: 0 the hook leaving the winch … 1 on its place */
  private fly = 1
  /** E held (s; −1: not) — a tap runs the winch, a hold unhooks */
  private held = -1
  /** the target's car not drawn (s) — gone a while: the line let go */
  private lost = 0
  /** the drum pulling and the line not coming in (s) */
  private stall = 0
  // the pointer
  private readonly ring: HTMLDivElement
  private readonly tag: HTMLSpanElement
  private px = NaN
  private py = NaN
  private touch = false
  private relock = false
  private cands: Cand[] = []
  private candsAt = 0
  private hover: Cand | null = null
  private hoverOk = false
  private readonly lines: Line[] = []
  private readonly loops: Loop[] = []
  private readonly hooks: GFX.Mesh[] = []
  private readonly lineMat: GFX.Material
  private hookMat: GFX.Material | null = null
  private hookGeo: GFX.BufferGeometry | null = null
  private sent = { state: 'none' as RopeState, len: -1, reel: false, at: 0 }
  private readonly va = new GFX.Vector3()
  private readonly vb = new GFX.Vector3()
  private readonly vc = new GFX.Vector3()
  private readonly vd = new GFX.Vector3()
  private readonly m4 = new GFX.Matrix4()
  // (the drawing's scratch — no new objects a frame: docs/PERF.md "the garbage")
  private readonly dEye = new GFX.Vector3()
  private readonly dLead = new GFX.Vector3()
  private readonly dAt = new GFX.Vector3()
  private readonly dTmp = new GFX.Vector3()
  private readonly bUp = new GFX.Vector3()
  private readonly bSide = new GFX.Vector3()
  private readonly bZ = new GFX.Vector3()
  private readonly stumpBuf: number[] = []
  private unlisten: (() => void) | null = null

  constructor(private readonly host: WinchHost) {
    this.lineMat = new GFX.MeshBasicMaterial({ color: new GFX.Color(0.07, 0.065, 0.06), side: GFX.DoubleSide })
    this.ring = Object.assign(document.createElement('div'), { className: 'oth-winch-aim' })
    this.tag = document.createElement('span')
    this.ring.append(document.createElement('i'), this.tag)
    document.body.append(this.ring)
    const mine = () => { try { return this.keysOn && host.inCar() } catch { return false /* (the game still being built) */ } }
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.state === 'aim') { e.preventDefault(); e.stopImmediatePropagation(); this.endAim(); return }
      // (never an E typed into the chat's line)
      if (e.code !== 'KeyE' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input, textarea') || !mine()) return
      // (hooked: a tap runs the winch — on the key's release —, a hold unhooks)
      if (this.state === 'hooked') this.held = 0
      else this.press()
    }, true)
    window.addEventListener('keyup', (e) => {
      if (e.code !== 'KeyE' || this.held < 0) return
      this.held = -1
      if (this.state === 'hooked') this.winchIn()
    })
    // THE POINTER while aiming: where it is; a click on the world hooks what it's on (the right button: put away)
    window.addEventListener('pointermove', (e) => { if (this.state === 'aim') { this.px = e.clientX; this.py = e.clientY; this.touch = e.pointerType !== 'mouse' } }, true)
    window.addEventListener('pointerdown', (e) => {
      if (this.state !== 'aim' || e.target !== host.canvas) return
      e.preventDefault(); e.stopPropagation()
      this.px = e.clientX; this.py = e.clientY; this.touch = e.pointerType !== 'mouse'
      if (e.button === 2) { this.endAim(); return }
      this.point()
      if (this.hover && this.hoverOk) this.hookOn(this.hover)
      else if (this.hover) host.toast(`Too far — the line is ${ROPE_MAX} m`)
    }, true)
    window.addEventListener('contextmenu', (e) => { if (this.state === 'aim') e.preventDefault() }, true)
  }

  /** The hook's material: the weapons' (lit as the world is) — main.ts gives it. */
  setLook(mat: GFX.Material): void { this.hookMat = mat }

  /** (co-op) joined: the server's word on our own rope — their car gone, or another: the line winds back in. */
  joined(s: Session): void {
    this.unlisten?.()
    this.unlisten = s.on((e) => {
      if (e.t !== 'rope' || e.sid !== s.me.sid || e.state !== 'hand' || this.state !== 'hooked') return
      const name = this.target && 'sid' in this.target ? this.host.carOf(this.target.sid)?.name ?? 'their' : 'their'
      this.stow()
      this.host.toast(`${name} car is gone — the line winds back in`)
    })
  }

  get attached(): boolean { return this.state === 'hooked' }
  get aiming(): boolean { return this.state === 'aim' }
  /** (the harness) what the pointer is on, and whether the line reaches */
  get pointed(): { what: string; ok: boolean; run: number } | null { return this.hover ? { what: this.hover.what, ok: this.hoverOk, run: this.hover.run } : null }
  /** (the harness) where the hook is (world), what on */
  get hooked(): { x: number; y: number; z: number; kind: string; to: number; point: number } | null {
    const t = this.target, at = this.state === 'hooked' ? this.hookedAt(this.vd) : null
    if (!t || !at) return null
    return 'sid' in t ? { x: at.x, y: at.y, z: at.z, kind: 'car', to: t.sid, point: t.point } : { x: at.x, y: at.y, z: at.z, kind: ['ring', 'tree', 'stump'][t.fixed.kind], to: 0, point: t.fixed.kind }
  }

  // ---------------------------------------------------------------------------------------------------- the points
  private dims(): Dims | null { return this.host.car.model }
  private myCar(): TowCar | null { const d = this.dims(); return d ? { root: this.host.car.root, dims: d, name: 'your' } : null }
  /** Our fairlead in the world. */
  private lead(out: GFX.Vector3): GFX.Vector3 | null { const c = this.myCar(); return c ? toWorld(c, fairlead(c.dims, out)) : null }
  /** Where a hook is on a standing thing, its line coming from `from`: on a ring, the ring; round a trunk, the knot's
   *  side toward the winch. */
  private fixedAt(f: { x: number; y: number; z: number; r: number }, from: GFX.Vector3, out: GFX.Vector3): GFX.Vector3 {
    if (f.r <= 0) return out.set(f.x, f.y, f.z)
    const dx = from.x - f.x, dz = from.z - f.z, d = Math.hypot(dx, dz) || 1
    return out.set(f.x + (dx / d) * (f.r + 0.03), f.y, f.z + (dz / d) * (f.r + 0.03))
  }
  /** Where our hook is hooked (world), or null. */
  private hookedAt(out: GFX.Vector3): GFX.Vector3 | null {
    const t = this.target
    if (!t) return null
    if ('fixed' in t) { const l = this.lead(this.dTmp); return l ? this.fixedAt(t.fixed, l, out) : out.set(t.fixed.x, t.fixed.y, t.fixed.z) }
    const c = this.host.carOf(t.sid)
    return c ? toWorld(c, pointOf(c.dims, t.point, out)) : null
  }
  /** A standing thing another player's line is on, as told (`point` its kind; x y z its middle): its radius found here
   *  — the tree there, the stump there. */
  private fixedOf(kind: number, x: number, y: number, z: number): { x: number; y: number; z: number; r: number } {
    let r = 0
    if (kind === 1) {
      r = 0.3
      const T = this.host.trees()
      if (T) for (let i = 0, d = T.data; i < T.count; i++) { const o = i * TS; if (Math.abs(d[o] - x) < 0.6 && Math.abs(d[o + 2] - z) < 0.6) { r = trunkR(d[o + 3], d[o + 5], knotY(d[o + 3])); break } }
    } else if (kind === 2) {
      // (a felled tree's stump — or the woods' sawn one; not drawn on this screen — a lower tier's thinner clutter: no
      //  ring round nothing, the hook lies there)
      const T = this.host.trees()
      if (T) for (let i = 0, d = T.data; i < T.count; i++) { const o = i * TS; if (Math.abs(d[o] - x) < 0.4 && Math.abs(d[o + 2] - z) < 0.4) { if (T.gone.has(i)) r = Math.max(0.16, Math.min(0.45, 0.022 * d[o + 3])) * 0.86; break } }
      if (!r) { const S = this.host.stumps(x, z, 1.2, this.stumpBuf); for (let i = 0; i < S.length; i += 4) if (Math.hypot(S[i] - x, S[i + 2] - z) < 0.4) r = 0.27 * S[i + 3] }
    }
    return { x, y, z, r }
  }

  // ---------------------------------------------------------------------------------------------------- the button
  /** What WINCH / E does now (the wheel's label). */
  label(): string { return this.state === 'hooked' ? (this.reel ? 'Stop winch' : 'Winch in') : this.state === 'aim' ? 'Put the winch away' : 'Winch' }
  /** The prompt at the wheel (E …), or null. */
  prompt(): [string, string] | null {
    if (!this.keysOn || !this.host.inCar()) return null
    if (this.state === 'aim') return ['E', this.touch ? 'Tap a tree, a stump or a car — put away' : 'Point at a tree, a stump or a car and click — put away']
    if (this.state === 'hooked' && this.fly >= 1) return ['E', this.reel ? 'Stop the winch · hold: unhook' : 'Winch in · hold: unhook']
    return null
  }
  /** THE WHEEL'S WINCH button (and the phone's way): as its label says. */
  button(): void { if (this.state === 'hooked') this.winchIn(); else this.press() }
  /** E, not hooked: the pointer out — or put away. */
  press(): void {
    if (!this.host.inCar()) return
    if (this.state === 'aim') { this.endAim(); return }
    if (this.state === 'hooked') { this.winchIn(); return }
    if (!this.myCar()) return
    this.state = 'aim'
    this.relock = mouseLocked()
    this.hover = null; this.cands = []; this.candsAt = 0
    // (the pointer starts in the middle of the view — where the camera looks — till the mouse says otherwise)
    const r = this.host.canvas.getBoundingClientRect()
    this.px = r.left + r.width / 2; this.py = r.top + r.height * 0.45
    document.body.classList.add('oth-winch-aiming')
    this.host.toast(document.body.classList.contains('touch') ? 'Winch: tap a tree, a stump or a car' : 'Winch: point at a tree, a stump or a car — click to hook')
  }
  private endAim(): void {
    if (this.state === 'aim') this.state = 'stowed'
    this.hover = null
    document.body.classList.remove('oth-winch-aiming')
    this.ring.classList.remove('on', 'ok', 'far')
    // (the camera's again — asked from the key or the click that ended it)
    if (this.relock) { this.relock = false; lockMouse() }
  }
  private winchIn(): void {
    if (this.state !== 'hooked' || this.fly < 1) return
    this.reel = !this.reel
    this.host.toast(this.reel ? 'Winching in' : 'Winch stopped')
    this.tell(true)
  }
  /** The line let go of what it's on and wound back in (HOLD E, the wheel's UNHOOK). */
  unhook(): void {
    if (this.state !== 'hooked') return
    this.stow()
    this.host.toast('Unhooked — the line winds back in')
  }
  /** Back on its drum, whatever it was doing (a garage entered, another world, the car changed). */
  stow(): void {
    if (this.state === 'aim') this.endAim()
    if (this.state === 'stowed') return
    this.state = 'stowed'; this.target = null; this.reel = false; this.len = 0; this.held = -1; this.fly = 1
    this.tell(true)
  }
  /** Another world (the crossing): the line goes back on its drum. */
  setWorld(): void { this.stow() }

  // ---------------------------------------------------------------------------------------------------- the pointer
  /** What the line could go on from here: within its length of our winch (and a little past — said "too far"). */
  private gather(): void {
    const H = this.host, lead = this.lead(this.va), out: Cand[] = []
    this.cands = out
    if (!lead) return
    const map = H.map(), far = ROPE_MAX + 12
    // the trees — standing: round the trunk at a man's hip; felled: its stump
    const T = H.trees()
    if (T) for (let i = 0, d = T.data; i < T.count; i++) {
      const o = i * TS, x = d[o], z = d[o + 2]
      if (Math.abs(x - lead.x) > far || Math.abs(z - lead.z) > far) continue
      const run = Math.hypot(x - lead.x, z - lead.z)
      if (run > far) continue
      const h = d[o + 3], g = map.height(x, z)
      if (T.gone.has(i)) {
        const r = Math.max(0.16, Math.min(0.45, 0.022 * h))
        out.push({ t: { fixed: { kind: 2, x, y: g + 0.2, z, r: r * 0.86, what: 'the stump' } }, x, y: g, z, h: 0.5, w: r + 0.25, run, what: 'Stump' })
      } else if (h >= 2.5) {
        const r = trunkR(h, d[o + 5], knotY(h))
        out.push({ t: { fixed: { kind: 1, x, y: g + knotY(h), z, r, what: 'the tree' } }, x, y: g, z, h: Math.min(h * 0.45, 4), w: r + 0.3, run, what: 'Tree' })
      }
    }
    // the woods' sawn stumps
    const S = H.stumps(lead.x, lead.z, far, this.stumpBuf)
    for (let i = 0; i < S.length; i += 4) {
      const x = S[i], z = S[i + 2], k = S[i + 3], run = Math.hypot(x - lead.x, z - lead.z)
      out.push({ t: { fixed: { kind: 2, x, y: S[i + 1] + 0.2 * k, z, r: 0.27 * k, what: 'the stump' } }, x, y: S[i + 1], z, h: 0.45 * k, w: 0.3 * k + 0.25, run, what: 'Stump' })
    }
    // the keystones
    for (const a of H.extra()) {
      const run = Math.hypot(a.x - lead.x, a.z - lead.z)
      if (run < far) out.push({ t: { fixed: { kind: 0, x: a.x, y: a.y, z: a.z, r: 0, what: a.what, anchor: a } }, x: a.x, y: a.y - 0.4, z: a.z, h: 0.8, w: 0.6, run, what: 'Keystone' })
    }
    // the others' cars: the nearest free point of each to our winch
    const Se = H.session()
    if (Se) {
      const taken = new Set<string>()
      for (const o of Se.remotes.values()) if (o.rope?.state === 'hooked' && o.rope.to) taken.add(`${o.rope.to}:${o.rope.point}`)
      for (const o of Se.remotes.values()) {
        const c = H.carOf(o.sid)
        if (!c) continue
        let bk = -1, bd = far
        for (let k = 0; k < 3; k++) {
          if (taken.has(`${o.sid}:${k}`)) continue
          const d = toWorld(c, pointOf(c.dims, k, this.vb)).distanceTo(lead)
          if (d < bd) { bd = d; bk = k }
        }
        if (bk < 0) continue
        const p = c.root.position
        out.push({ t: { sid: o.sid, point: bk }, x: p.x, y: p.y + 0.3, z: p.z, h: 1.1, w: Math.max(c.dims.half.x, 0.9) + 0.5, run: bd, what: `${o.name}'s car — ${POINT_NAMES[bk]}` })
      }
    }
    // THE COMPANION'S CAR (solo — Companion.towCar): as another player's, its nearest point
    const cc = H.comp?.()
    if (cc) {
      const c = cc.car
      let bk = -1, bd = far
      for (let k = 0; k < 3; k++) { const d = toWorld(c, pointOf(c.dims, k, this.vb)).distanceTo(lead); if (d < bd) { bd = d; bk = k } }
      if (bk >= 0) { const p = c.root.position; out.push({ t: { sid: COMP_SID, point: bk }, x: p.x, y: p.y + 0.3, z: p.z, h: 1.1, w: Math.max(c.dims.half.x, 0.9) + 0.5, run: bd, what: `${c.name} car — ${POINT_NAMES[bk]}` }) }
    }
  }
  /** The pointer put on the nearest of them to it on the screen — the pointer's own size, or the thing's. */
  private point(): void {
    const H = this.host, cam = H.camera, rect = H.canvas.getBoundingClientRect()
    const fy = (rect.height / 2) / Math.tan(((cam.fov * Math.PI) / 180) / 2)
    const scr = (x: number, y: number, z: number, out: GFX.Vector3): boolean => {
      out.set(x, y, z).applyMatrix4(cam.matrixWorldInverse)
      if (out.z > -0.4) return false
      const dist = -out.z
      out.applyMatrix4(cam.projectionMatrix)
      out.set(rect.left + (out.x * 0.5 + 0.5) * rect.width, rect.top + (-out.y * 0.5 + 0.5) * rect.height, dist)
      return true
    }
    let best: Cand | null = null, bd = Infinity
    const a = this.vb, b = this.vc, reach = this.touch ? 34 : 16
    for (const c of this.cands) {
      if (!scr(c.x, c.y, c.z, a) || !scr(c.x, c.y + c.h, c.z, b)) continue
      // (the pointer's distance to the stretch, in px — less the thing's own half width there)
      const ex = b.x - a.x, ey = b.y - a.y, t = Math.max(0, Math.min(1, ((this.px - a.x) * ex + (this.py - a.y) * ey) / (ex * ex + ey * ey || 1)))
      const d = Math.hypot(this.px - a.x - ex * t, this.py - a.y - ey * t) - (c.w * fy) / Math.max(1, a.z)
      if (d > reach) continue
      // (of those under the pointer, the nearer one)
      const score = Math.max(0, d) + a.z * 0.6
      if (score < bd) { bd = score; best = c }
    }
    this.hover = best
    this.hoverOk = !!best && best.run <= ROPE_MAX - 0.6 && best.run > 1.2
  }
  private hookOn(c: Cand): void {
    const lead = this.lead(this.va)
    if (!lead) return
    this.endAim()
    this.state = 'hooked'; this.target = c.t; this.pulled = 0; this.reel = false; this.fly = 0; this.lost = 0; this.held = -1
    const at = this.hookedAt(this.vb)
    this.len = at ? Math.min(ROPE_MAX, lead.distanceTo(at) + 0.25) : c.run
    this.tell(true)
    const car = 'sid' in c.t
    // (a keystone comes out against a car that STANDS: the handbrake — with the pedals up the car would roll to it)
    const f = 'fixed' in c.t ? c.t.fixed : null
    this.host.toast(car && 'sid' in c.t && c.t.sid === COMP_SID ? `Hooked onto ${c.what} — drive off to tow it, or E to winch in` : car ? `Hooked onto ${c.what} — they drive, you're towed` : f?.anchor ? `Hooked onto ${f.what} — hold the handbrake and winch in` : `Hooked round ${f?.what ?? 'it'}`, f?.anchor ? 5000 : 3600)
  }

  /** Told to the server: on every change, and as the line runs in (5 a second). */
  private tell(now = false): void {
    const S = this.host.session()
    if (!S) return
    const st: RopeState = this.state === 'hooked' ? 'hooked' : 'none'
    const t = performance.now(), s = this.sent
    const changed = st !== s.state || this.reel !== s.reel
    if (!now && !changed) {
      if (Math.abs(this.len - s.len) < (this.reel ? 0.15 : 0.6) || t - s.at < (this.reel ? 200 : 500)) return
    }
    const tg = this.target, to = tg && 'sid' in tg ? tg.sid : 0, f = tg && 'fixed' in tg ? tg.fixed : null
    if (st === 'hooked' && s.state !== 'hooked' && to) {
      // (hooked onto a car: asked — another may have put theirs on that point a moment before: then it's wound back)
      S.ask({ t: 'rope', state: st, to, point: (tg as { point: number }).point, len: this.len, reel: this.reel, x: 0, y: 0, z: 0 }).catch((e: Error) => {
        if (this.state !== 'hooked' || !this.target || !('sid' in this.target) || this.target.sid !== to) return
        this.stow()
        this.host.toast(e.message)
      })
    } else S.rope(st, st === 'hooked' ? to : 0, st === 'hooked' ? (f ? f.kind : (tg as { point: number }).point) : 0, this.len, this.reel, f?.x ?? 0, f?.y ?? 0, f?.z ?? 0)
    s.state = st; s.len = this.len; s.reel = this.reel; s.at = t
  }

  // ---------------------------------------------------------------------------------------------------- the physics
  /** One end of a taut line: the body pulled at `at` toward `to` — a spring past the line's length, damped by its own
   *  speed along it, at most TMAX. The tension (N). */
  private pull(body: NonNullable<Vehicle['sim']>['body'], at: GFX.Vector3, to: GFX.Vector3, len: number, dt: number, k = K, c = C, vto: { x: number; y: number; z: number } | null = null): number {
    const dx = to.x - at.x, dy = to.y - at.y, dz = to.z - at.z, d = Math.hypot(dx, dy, dz)
    if (d <= len || d < 1e-3) return 0
    const ux = dx / d, uy = dy / d, uz = dz / d, v = body.linvel()
    // (how fast the ends close: our speed along the line less the other end's)
    const T = Math.min(TMAX, k * (d - len) - c * ((v.x - (vto?.x ?? 0)) * ux + (v.y - (vto?.y ?? 0)) * uy + (v.z - (vto?.z ?? 0)) * uz))
    if (T <= 0) return 0
    body.applyImpulseAtPoint({ x: ux * T * dt, y: uy * T * dt, z: uz * T * dt }, { x: at.x, y: at.y, z: at.z }, true)
    // (between cars, hauled UPHILL: part of the slope's pull taken off — TOW_LIFT; eased in with the line's pull)
    const hl = Math.hypot(ux, uz)
    if (vto && uy > 0.02 && hl > 0.3) {
      const map = this.host.map(), p = body.translation(), hx = ux / hl, hz = uz / hl
      const g = (map.height(p.x + hx * 2, p.z + hz * 2) - map.height(p.x - hx * 2, p.z - hz * 2)) / 4
      if (g > 0.03) {
        const n = Math.hypot(1, g), F = TOW_LIFT * body.mass() * 9.81 * (g / n) * Math.min(1, T / 4000) * dt
        body.applyImpulse({ x: (hx / n) * F, y: (g / n) * F, z: (hz / n) * F }, true)
      }
    }
    return T
  }
  /** ANOTHER PLAYER'S CAR AS IT MOVES: its drawn place followed a frame at a time — its speed (eased), and how far
   *  behind now it's drawn (s). */
  private readonly moving = new Map<number, { x: number; y: number; z: number; vx: number; vy: number; vz: number; seen: number }>()
  private track(dt: number): void {
    const S = this.host.session()
    if (!S) { if (this.moving.size) this.moving.clear(); return }
    const now = performance.now()
    for (const o of S.remotes.values()) {
      // (only the cars on a line: ours on theirs, theirs on ours)
      const on = (o.rope?.state === 'hooked' && o.rope.to === S.me.sid) || (this.state === 'hooked' && !!this.target && 'sid' in this.target && this.target.sid === o.sid)
      const c = on ? this.host.carOf(o.sid) : null
      if (!c) { this.moving.delete(o.sid); continue }
      const p = c.root.position
      let m = this.moving.get(o.sid)
      if (!m || now - m.seen > 500) { m = { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, seen: now }; this.moving.set(o.sid, m); continue }
      if (dt > 1e-4) {
        const k = 1 - Math.exp(-dt / 0.1), jx = (p.x - m.x) / dt, jy = (p.y - m.y) / dt, jz = (p.z - m.z) / dt
        // (a jump — set down elsewhere: no speed from that)
        if (Math.hypot(jx, jy, jz) < 80) { m.vx += (jx - m.vx) * k; m.vy += (jy - m.vy) * k; m.vz += (jz - m.vz) * k } else m.vx = m.vy = m.vz = 0
      }
      m.x = p.x; m.y = p.y; m.z = p.z; m.seen = now
    }
  }
  /** A point on player sid's car put where it is NOW (moved on by its speed over its drawn delay); its speed, or null. */
  private ahead(sid: number, p: GFX.Vector3): { x: number; y: number; z: number } | null {
    const m = this.moving.get(sid), r = this.host.session()?.remotes.get(sid)
    if (!m || !r) return null
    const lag = Math.min(0.3, (r.clock.delay + LAG_MS) / 1000)
    p.x += m.vx * lag; p.y += m.vy * lag; p.z += m.vz * lag
    this.vel.x = m.vx; this.vel.y = m.vy; this.vel.z = m.vz
    return this.vel
  }
  private readonly vel = { x: 0, y: 0, z: 0 }
  private readonly vComp = new GFX.Vector3()
  /** (the harness) the line's tension as last worked out (N) */
  tension = 0
  /** ANOTHER PLAYER'S LINE IS ON OUR CAR — we're the one towing (main.ts: a garage's circle is theirs then). */
  towing = false
  /** (the harness) what the others' lines on our car pull with, together, as last worked out (N) */
  felt = 0
  /** Physics step: our line wound in and pulling our car; every line hooked to OUR car pulling it. */
  fixed(dt: number): void {
    const car = this.host.car, sim = car.sim, me = this.myCar()
    if (!sim || !me) return
    const lead = this.lead(this.va)!
    this.tension = 0
    if (this.state === 'hooked' && this.fly >= 1) {
      const at = this.hookedAt(this.vb), tg = this.target!
      if (!at) {
        // (their car not drawn — in a garage, gone from view a while: the line lets go)
        if ((this.lost += dt) > 1.5) { this.stow(); this.host.toast('Their car is gone — the line winds back in') }
      } else {
        this.lost = 0
        const d = lead.distanceTo(at)
        // (carried off — a reset, a tow truck, the car put elsewhere: the line can't hold that)
        if (d > ROPE_MAX + 14) { this.stow(); this.host.toast('The line let go'); return }
        if (this.reel) {
          // (the drum pulls in — stalled where the line would have to pull harder than it can; stalled 2.5 s — the
          //  car against the trunk, a wheel behind a rock: the drum stops by itself)
          // (round a trunk the car is THERE with 2 m of line still out: its bumper at the bark)
          const was = this.len, MIN = 'fixed' in tg && !tg.fixed.anchor ? 2 : MIN_LEN
          this.len = Math.max(MIN, Math.min(this.len, Math.max(this.len - REEL * dt, d - TMAX / ('sid' in tg ? K_TOW : K))))
          this.stall = was - this.len < REEL * dt * 0.2 && this.len > MIN + 1e-3 ? this.stall + dt : 0
          if (this.stall > 2.5) { this.stall = 0; this.reel = false; this.host.toast('The winch stalls — the line holds'); this.tell(true) }
          if (this.len <= MIN + 1e-3) {
            // (all in: off a tree or a stump by itself — you're there; on a car it stays, a tow bar's length)
            if ('fixed' in tg && !tg.fixed.anchor) { this.stow(); this.host.toast('Winched in — unhooked'); return }
            this.reel = false; this.host.toast('Winched in — the line is all in'); this.tell(true)
          }
        }
        // (on a car: the kinetic rope, its end where their car is now)
        let vto = 'sid' in tg ? this.ahead(tg.sid, at) : null
        const soft = 'sid' in tg
        // (THE COMPANION'S CAR: dragged by the line — Companion.towed —, its point taken where it is after)
        if ('sid' in tg && tg.sid === COMP_SID) { const cc = this.host.comp?.(); if (cc) vto = cc.towed(pointOf(cc.car.dims, tg.point, this.vComp), lead, this.len, K_TOW, dt, at) }
        const T = (this.tension = car.parked ? 0 : this.pull(sim.body, lead, at, this.len, dt, soft ? K_TOW : K, soft ? C_TOW : C, vto))
        // (the line pulling: out of gear with the pedals up — the car rolls to it, never dragged on its brake hold)
        if (T > 0) car.tow()
        const a = 'fixed' in tg ? tg.fixed.anchor : null
        if (a && d > this.len) {
          const load = car.parked ? 1.3 : T / (sim.body.mass() * 9.81)
          this.pulled += load * dt
          if (this.pulled >= PULL) { this.stow(); a.onPulled() }
        }
      }
    }
    // THE OTHERS' LINES ON OUR CAR: each pulls it toward its owner's fairlead (their car, as drawn here)
    const S = this.host.session()
    this.towing = false
    this.felt = 0
    if (!S) return
    const now = performance.now()
    for (const o of S.remotes.values()) {
      const r = o.rope
      if (!r || r.state !== 'hooked' || r.to !== S.me.sid) continue
      const them = this.host.carOf(o.sid)
      if (!them) continue
      this.towing = true
      const from = toWorld(them, fairlead(them.dims, this.vc)), at = toWorld(me, pointOf(me.dims, r.point, this.vd))
      // (their length run on by their drum since they told it)
      const len = r.reel ? Math.max(MIN_LEN, r.len - (REEL * (now - r.at)) / 1000) : r.len
      const vto = this.ahead(o.sid, from)
      if (at.distanceTo(from) > len - 0.05) car.tow()
      this.felt += this.pull(sim.body, at, from, len, dt, K_TOW, C_TOW, vto)
    }
  }

  // ---------------------------------------------------------------------------------------------------- per frame
  update(dt: number, _camera: GFX.Camera): void {
    const H = this.host
    // (out of the seat with the pointer out: put away; the line stays where it's hooked — the car an anchor)
    if (this.state === 'aim' && !H.inCar()) this.endAim()
    if (this.state === 'aim') {
      const now = performance.now()
      if (now - this.candsAt > 220) { this.candsAt = now; this.gather() }
      this.point()
      const h = this.hover, R = this.ring
      R.classList.add('on')
      R.classList.toggle('ok', !!h && this.hoverOk)
      R.classList.toggle('far', !!h && !this.hoverOk)
      R.style.transform = `translate(${this.px.toFixed(1)}px, ${this.py.toFixed(1)}px)`
      const say = h ? (this.hoverOk ? `${h.what} · ${h.run.toFixed(0)} m` : `${h.what} · too far (${h.run.toFixed(0)} m — the line is ${ROPE_MAX})`) : ''
      if (this.tag.textContent !== say) this.tag.textContent = say
    }
    if (this.state === 'hooked' && this.fly < 1) this.fly = Math.min(1, this.fly + dt / THROW)
    this.track(dt)
    // (E held: unhooked)
    if (this.held >= 0 && (this.held += dt) >= HOLD) { this.held = -1; this.unhook() }
    this.tell()
    this.draw()
  }

  /** THE GROUND AS IT IS DRAWN at (x, z): the terrain is flat triangles over a 2 m grid (Terrain.ts: its finest level on
   *  every tier — the leaf over its grid) from the map's edge, the map's height at their corners — which way each square
   *  is cut, the higher of the two, and never under the map's own height: what a rope lies on is never under what's seen. */
  private readonly drawnGround = (x: number, z: number): number => {
    const map = this.host.map(), S = 2, o = -map.farHalf
    const gx = (x - o) / S, gz = (z - o) / S, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j
    const x0 = o + i * S, z0 = o + j * S
    const h00 = map.height(x0, z0), h10 = map.height(x0 + S, z0), h01 = map.height(x0, z0 + S), h11 = map.height(x0 + S, z0 + S)
    const a = fx > fz ? h00 + (h10 - h00) * fx + (h11 - h10) * fz : h00 + (h01 - h00) * fz + (h11 - h01) * fx
    const b = fx + fz < 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz)
    return Math.max(map.height(x, z), a, b)
  }
  /** Every rope, hook and knot drawn: ours and everyone's — and every car's hook on its winch while it's there. A hook
   *  just thrown flies from the winch to its place (ours: `fly`). */
  private draw(): void {
    let nl = 0, nh = 0, nk = 0
    const line = (a: GFX.Vector3, b: GFX.Vector3, len: number) => {
      if (a.distanceTo(b) < 0.12) return
      let L = this.lines[nl]
      if (!L) { L = new Line(this.hookMat ?? this.lineMat); this.lines.push(L); this.group.add(L.mesh) }
      L.set(a, b, len, this.drawnGround, false)
      nl++
    }
    const hook = (m: GFX.Matrix4) => {
      if (!this.hookMat) return
      let mesh = this.hooks[nh]
      if (!mesh) {
        this.hookGeo ??= hookGeometry()
        mesh = new GFX.Mesh(this.hookGeo, this.hookMat)
        mesh.frustumCulled = false; mesh.matrixAutoUpdate = false
        this.hooks.push(mesh); this.group.add(mesh)
      }
      mesh.matrix.copy(m); mesh.matrixWorld.copy(m); mesh.visible = true
      nh++
    }
    const knot = (f: { x: number; y: number; z: number; r: number }) => {
      if (f.r <= 0) return
      let K = this.loops[nk]
      if (!K) { K = new Loop(this.hookMat ?? this.lineMat); this.loops.push(K); this.group.add(K.mesh) }
      K.set(f.x, f.y, f.z, f.r)
      nk++
    }
    /** One car's hook and line: on its winch — or on `at` (round `round`, if a trunk), `fly` of the way there. */
    const one = (car: TowCar, at: GFX.Vector3 | null, round: { x: number; y: number; z: number; r: number } | null, len: number, fly: number) => {
      const lead = toWorld(car, fairlead(car.dims, this.dLead))
      if (!at) { this.stowed(car, this.m4); hook(this.m4); return }
      if (fly < 1) {
        // (thrown: from the winch to its place, a little up on the way)
        const k = fly * fly * (3 - 2 * fly), p = this.dTmp.lerpVectors(lead, at, k)
        p.y += Math.sin(k * Math.PI) * Math.min(1.2, lead.distanceTo(at) * 0.08)
        this.onPoint(p, lead, this.m4)
      } else { this.onPoint(at, lead, this.m4); if (round) knot(round) }
      hook(this.m4)
      const eye = this.dEye.copy(EYE).applyMatrix4(this.m4)
      line(lead, eye, fly < 1 ? lead.distanceTo(eye) + 0.05 : Math.max(len, lead.distanceTo(eye) + 0.05))
    }
    const S = this.host.session(), now = performance.now(), me = this.myCar()
    // ours
    // (not while our car is out of the picture — the opening film: its hook hung in the air where the car stands)
    if (me && !this.host.car.hidden) {
      const t = this.target, at = this.state === 'hooked' ? this.hookedAt(this.dAt) : null
      one(me, at, t && 'fixed' in t ? t.fixed : null, this.len, this.fly)
    }
    // everyone else's (and their hooks on their winches)
    if (S) {
      for (const o of S.remotes.values()) {
        const c = this.host.carOf(o.sid)
        if (!c) continue
        const r = o.rope
        let at: GFX.Vector3 | null = null, round: { x: number; y: number; z: number; r: number } | null = null
        if (r && r.state === 'hooked') {
          if (r.to) at = this.remotePoint(r.to, r.point, this.dAt)
          else {
            // (a standing thing: its radius looked up once a hook — the tree there, the stump there)
            let f = this.seen.get(o.sid)
            if (!f || f.x !== r.x || f.z !== r.z || f.kind !== r.point) { f = { kind: r.point, ...this.fixedOf(r.point, r.x, r.y, r.z) }; this.seen.set(o.sid, f) }
            round = f
            at = this.fixedAt(f, toWorld(c, fairlead(c.dims, this.dTmp)), this.dAt)
          }
        } else this.seen.delete(o.sid)
        const len = r ? (r.reel ? Math.max(MIN_LEN, r.len - (REEL * (now - r.at)) / 1000) : r.len) : 0
        one(c, at, round, len, 1)
      }
    }
    for (let i = nl; i < this.lines.length; i++) this.lines[i].mesh.visible = false
    for (let i = nh; i < this.hooks.length; i++) this.hooks[i].visible = false
    for (let i = nk; i < this.loops.length; i++) this.loops[i].mesh.visible = false
    // THE TOW EYES: every car's three, as part of it (one draw for all)
    if (this.eyes && this.noEyes) this.eyes.visible = false
    else if (this.hookMat) {
      if (!this.eyes) {
        this.eyes = new GFX.InstancedMesh(eyeGeometry(), this.hookMat, 3 * 16)
        this.eyes.frustumCulled = false
        this.eyes.instanceMatrix.setUsage(GFX.DynamicDrawUsage)
        this.group.add(this.eyes)
      }
      let ne = 0
      const put = (c: TowCar) => {
        for (let k = 0; k < 3 && ne < 48; k++) {
          // (standing ON the bumper's own face — `eyeBase`)
          this.eyeL.makeRotationY(k === 2 ? Math.PI : 0).setPosition(eyeBase(c.dims, k, this.dTmp))
          this.eyeW.multiplyMatrices(c.root.matrixWorld, this.eyeL)
          this.eyes!.setMatrixAt(ne++, this.eyeW)
        }
      }
      if (me && !this.host.car.hidden) put(me)
      if (S) for (const o of S.remotes.values()) { const c = this.host.carOf(o.sid); if (c) put(c) }
      this.eyes.count = ne
      this.eyes.visible = ne > 0
      this.eyes.instanceMatrix.needsUpdate = true
    }
  }
  // ---------------------------------------------------------------------------------------------------- the film
  private fLine: Line | null = null
  private fHook: GFX.Mesh | null = null
  /** THE OPENING FILM'S TOW (Intro.ts — one car hauling another up the island's hill): car `from`'s line drawn out to
   *  car `to`'s rear hitch, taut, the hook on it — drawn here and now (the film has just posed them); none: put away. */
  /** (the harness) the film's line drawn, how long (m) — 0: none */
  get filmOut(): number { return this.fLine?.mesh.visible ? this.fLen : 0 }
  private fLen = 0
  filmLine(from: TowCar | null, to: TowCar | null = null): void {
    if (!from || !to || !this.hookMat) { if (this.fLine) this.fLine.mesh.visible = false; if (this.fHook) this.fHook.visible = false; return }
    if (!this.fLine) { this.fLine = new Line(this.hookMat); this.group.add(this.fLine.mesh) }
    if (!this.fHook) {
      this.hookGeo ??= hookGeometry()
      this.fHook = new GFX.Mesh(this.hookGeo, this.hookMat)
      this.fHook.frustumCulled = false; this.fHook.matrixAutoUpdate = false
      this.group.add(this.fHook)
    }
    from.root.updateMatrixWorld(true); to.root.updateMatrixWorld(true)
    const lead = toWorld(from, fairlead(from.dims, this.dLead)), at = toWorld(to, pointOf(to.dims, 2, this.dAt))
    this.onPoint(at, lead, this.m4)
    this.fHook.matrix.copy(this.m4); this.fHook.matrixWorld.copy(this.m4); this.fHook.visible = true
    const eye = this.dEye.copy(EYE).applyMatrix4(this.m4)
    this.fLen = lead.distanceTo(eye)
    this.fLine.set(lead, eye, this.fLen + 0.04, this.drawnGround, false)
  }

  private eyes: GFX.InstancedMesh | null = null
  /** (the harness) the tow eyes not drawn */
  noEyes = false
  private readonly eyeL = new GFX.Matrix4()
  private readonly eyeW = new GFX.Matrix4()
  /** the standing things the others' lines are on, as found here */
  private readonly seen = new Map<number, { kind: number; x: number; y: number; z: number; r: number }>()
  /** A remote player's hook point on a car (world): ours or another's. */
  private remotePoint(to: number, point: number, out: GFX.Vector3): GFX.Vector3 | null {
    const S = this.host.session()
    if (S && to === S.me.sid) { const me = this.myCar(); return me ? toWorld(me, pointOf(me.dims, point, out)) : null }
    const t = this.host.carOf(to)
    return t ? toWorld(t, pointOf(t.dims, point, out)) : null
  }
  /** A car's hook ON ITS WINCH: hanging from the fairlead by its eye, before the bumper, its bowl opening forward. */
  private stowed(c: TowCar, out: GFX.Matrix4): void {
    const q = c.root.quaternion
    const up = this.bUp.set(0, 1, 0).applyQuaternion(q), fw = this.bSide.set(0, 0, -1).applyQuaternion(q)
    const z = this.bZ.crossVectors(fw, up).normalize()
    out.makeBasis(fw, up, z)
    // (its eye at the fairlead, a finger before the bumper's face: it hangs down the face)
    const p = toWorld(c, fairlead(c.dims, this.dTmp))
    const ex = fw.x * EYE.x + up.x * EYE.y, ey = fw.y * EYE.x + up.y * EYE.y, ez = fw.z * EYE.x + up.z * EYE.y
    out.setPosition(p.x - ex, p.y - ey, p.z - ez)
  }
  /** The hook on a point: its bowl over it, its eye up the line toward `from`. */
  private onPoint(at: GFX.Vector3, from: GFX.Vector3, out: GFX.Matrix4): void {
    const up = this.bUp.subVectors(from, at).normalize()
    const side = this.bSide.set(0, 1, 0).cross(up)
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
    side.normalize()
    const z = this.bZ.crossVectors(side, up).normalize()
    out.makeBasis(side, up, z)
    out.setPosition(at.x, at.y + 0.034, at.z)
  }
}
