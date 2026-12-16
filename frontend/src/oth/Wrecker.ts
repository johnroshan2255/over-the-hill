import * as GFX from './gfx'
import type RAPIER from '@dimforge/rapier3d-compat'
import { carSolid, RemoteCar, type Vehicle } from './Vehicle'
import { loadVehicle, type TruckModel } from '../assets/loadModels'
import { vehicleDef } from '../gameplay/vehicle/catalogue'
import { SHOP } from './Locations'
import type { Rig } from './Rig'
import type { Shop, Shops } from './Shops'
import type { Lift, Session } from '../net/Session'
import type { MapData } from './MapData'
import type { OthPhysics } from './Physics'
import type { Atmosphere } from './Atmosphere'
import type { TerrainShadow } from './TerrainShadow'
import type { DamageLog } from './Damage'

/**
 * THE WRECKER (2026-12-12 — docs/WRECKER.md; the user: "it parks near the garage in co-op and solo, free for anyone to
 * use … to bring their own or others' broken cars to the garage by lifting them, GTA SA style, front or back, broken
 * or not"). A 1994 one-ton dually under a self-loading wrecker body (scripts/oth/wrecker.py → wrecker.glb).
 *
 * PARKED BY EVERY GARAGE, nose out beside its shed (drawn and solid from 400 m — `Bay`). On foot by its door, F: your
 * own car is left standing where it was (drawn here: `own`), the wrecker becomes the car you drive (Vehicle.setCar —
 * each car's damage and petrol kept as ever), and you climb in. F by your own car again: back in it, the wrecker left
 * where it stands — it goes home once you're 250 m from it.
 *
 * THE WHEEL LIFT (I): folded up behind the body to drive; I — it swings down to the ground, its arms out; backed up to
 * a car (its front or its back wheels between the arms — the lift reaches out up to half a metre for them, its wings
 * set to the car's track), I — it lifts those wheels a third of a metre off the ground: the car is towed on its other
 * pair. I — let down where it is; I again — folded up. Driven onto a garage's circle with YOUR car up, it's delivered:
 * you're in it, in the garage (main.ts). Another player's car: their game lifts it (the `lift` event), the garage's
 * circle theirs as the winch's tow (main.ts).
 *
 * THE PHYSICS: your own car on the lift is drawn as a trailer on the cradle (its lifted axle there, the other rolling
 * behind on the ground — `trail`), its weight on the lift and its drag on the truck; another player's car is pulled
 * to the cradle in their game by a stiff spring at its axle, in neutral (Vehicle.tow), and our truck feels it at the
 * cradle. The lift's parts drawn posed (Rig.ts) for every wrecker seen: ours, the parked ones, the others'.
 */
export const WRECKER = 'wrecker'
/** How far the lift raises a car's wheels (rad of the lift's swing up from the ground: ~0.4 m at the cradle — well
 *  clear once the truck's tail has settled under the load). */
const RAISE = 0.42
/** Within this of a parked wrecker's door (m): F takes it. */
const DOOR_R = 2.6
/** … and within this of the door of a bay another player's wrecker stands in: F takes one, set down beside theirs */
const COVER_R = 6
/** Parked wreckers drawn and solid within this of the player (m); a bay is OCCUPIED (its own not drawn) while a wrecker stands within OCC_R of it. */
// (OCC_R 7, not 5 — 2026-12-14: the truck is 5.7 m long; at 5 the bay's own stood up again while ours was still
//  over its place, solid in our tail — wreckertest §7: 1 km/h after 2.5 s of W)
const NEAR_R = 400, OCC_R = 7
/** The lift's reach for an axle: across (m), and before / after where its cradle stands at rest (m). */
const REACH_X = 0.5, REACH_IN = 0.35, REACH_OUT = 0.85
/** The cradle's hold of another's car (their game): its stiffness (Hz) and damping ratio; let go past BREAK m. */
const HOLD_HZ = 1.6, HOLD_Z = 0.85, BREAK = 3.2
/** the most a wrecker tows at (km/h) — docs/BUGS_1215.md §5 */
const TOW_KMH = 40

export interface WreckerHost {
  car: Vehicle
  /** its shaders compiled hidden before it's shown (renderer.compileAsync — 2 a frame, never all in one) */
  compile?: (o: GFX.Object3D) => Promise<void>
  scene: GFX.Scene
  map: () => MapData
  physics: OthPhysics
  atmos: Atmosphere
  shadow: TerrainShadow
  farGrid: GFX.Vector4
  shops: () => Shops | null
  /** where the player stands on foot (null: not on foot) */
  onFoot: () => { x: number; z: number } | null
  /** driving our car, free to act (not paused, in a menu, a cut…) */
  free: () => boolean
  session: () => Session | null
  /** another player's car as drawn (null: not drawn) */
  carOf: (sid: number) => RemoteCar | null
  /** car id → its paint as the player set it (null: the factory's) */
  paintOf: (id: string) => string | null
  /** a trailer hitched to our car — the wrecker can't be taken then */
  hitched: () => boolean
  /** we're in a garage (our car on its turntable — not to be pulled onto anyone's lift) */
  inGarage: () => boolean
  toast: (m: string, ms?: number) => void
  /** the lift's pump for `secs` */
  sound?: (secs: number) => void
}

/** A wrecker parked by a garage. */
interface Bay {
  shop: Shop
  home: { x: number; z: number; heading: number }
  /** where it stands now (home, or where it was left) */
  at: { x: number; z: number; heading: number }
  rc: RemoteCar | null
  solid: RAPIER.RigidBody | null
  /** we're driving it */
  taken: boolean
  /** (co-op) another player's wrecker stands in its place: ours not drawn */
  covered: boolean
}

/** THE LIFT'S PARTS AS THEY MOVE toward a state: its swing, its run out, its arms and wings; the beacons, the levers. */
export class LiftAnim {
  a = 0; e = 0; arm = 0; wing = 0; spin = 0; c3 = 0; c4 = 0
  /** the state wanted: 0 folded, 1 down, 2 up */
  state = 0
  ext = 0
  wingT = 0
  constructor(readonly deploy: number) {}
  /** the lift is still moving to its state */
  get busy(): boolean {
    const aT = this.state === 0 ? 0 : this.state === 1 ? this.deploy : this.deploy - RAISE
    return Math.abs(this.a - aT) > 0.004 || (this.state > 0 && Math.abs(this.arm - Math.PI / 2) > 0.01) || (this.state === 0 && this.arm > 0.01)
  }
  /** how far up a car on it is (0 on the ground … 1 raised) */
  get up(): number { return Math.max(0, Math.min(1, (this.deploy - this.a) / RAISE)) }
  step(dt: number): void {
    const a0 = this.a, e0 = this.e, D = this.deploy
    if (this.state === 0) {
      // (folding: the arms in, the wings and the boom's run in, then the lift swung up)
      this.arm = toward(this.arm, 0, 2.2 * dt); this.wing = toward(this.wing, 0, 0.35 * dt); this.e = toward(this.e, 0, 0.45 * dt)
      if (this.arm < 0.02 && this.wing < 0.01 && this.e < 0.01) this.a = toward(this.a, 0, 0.85 * dt)
    } else {
      const aT = this.state === 1 ? D : D - RAISE
      // (down fast while it swings through the air; slow the last half radian, and lifting)
      this.a = toward(this.a, aT, (this.a < D - 0.5 ? 0.85 : 0.34) * dt)
      if (this.a > D - 0.5) {
        this.arm = toward(this.arm, Math.PI / 2, 2.2 * dt); this.wing = toward(this.wing, this.wingT, 0.35 * dt)
        this.e = toward(this.e, this.ext, 0.45 * dt)
      }
    }
    // (the levers by the lockers: worked while their part moves)
    const k = Math.min(1, dt * 8)
    this.c3 += ((Math.abs(this.a - a0) > 1e-5 ? Math.sign(this.a - a0) * 0.25 : 0) - this.c3) * k
    this.c4 += ((Math.abs(this.e - e0) > 1e-5 ? Math.sign(this.e - e0) * 0.25 : 0) - this.c4) * k
    if (this.a > 0.01) this.spin += dt * 7
  }
  /** Its values on `rig`, posed. */
  apply(rig: Rig): void {
    const v = rig.v, D = this.deploy
    // (the head kept level once it's near the ground: the lift's swing up taken off it)
    const w = Math.max(0, Math.min(1, (this.a - (D - 0.8)) / 0.4))
    v.set('wr_lift', this.a); v.set('wr_lift_ext', this.e); v.set('wr_lift_head', Math.max(0, Math.min(0.4, D - this.a)) * w)
    v.set('wr_wing_L', this.wing); v.set('wr_wing_R', this.wing); v.set('wr_arm_L', this.arm); v.set('wr_arm_R', this.arm)
    v.set('wr_beacon_L', this.spin); v.set('wr_beacon_R', -this.spin * 1.07)
    v.set('wr_ctl_3', this.c3); v.set('wr_ctl_4', this.c4)
    rig.pose()
  }
  /** As told on the wire, at once (a newcomer, a car first seen). */
  snap(): void {
    this.a = this.state === 0 ? 0 : this.state === 1 ? this.deploy : this.deploy - RAISE
    this.arm = this.state === 0 ? 0 : Math.PI / 2
    this.e = this.state === 0 ? 0 : this.ext
    this.wing = this.state === 0 ? 0 : this.wingT
  }
}
const toward = (x: number, t: number, d: number) => (x < t ? Math.min(t, x + d) : Math.max(t, x - d))

/** A CAR ON A LIFT, drawn: its lifted axle on the cradle, the other rolling on the ground behind (`g`, x z). */
class Trail {
  readonly g = new GFX.Vector2(NaN, NaN)
  readonly p = new GFX.Vector3()
  readonly q = new GFX.Quaternion()
  speed = 0
  private readonly last = new GFX.Vector3(NaN, 0, 0)
  private readonly m = new GFX.Matrix4()
  private readonly f = new GFX.Vector3()
  private readonly r = new GFX.Vector3()
  private readonly u = new GFX.Vector3()
  private readonly b = new GFX.Vector3()
  private readonly F = new GFX.Vector3()
  private readonly R = new GFX.Vector3()
  /** `h` the lifted axle's middle (world), `end` 0 its front, 1 its back; the car's model; the ground at x z. */
  step(h: GFX.Vector3, end: number, tr: TruckModel, ground: (x: number, z: number) => number, dt: number): void {
    const w = tr.wheelPos, zf = (w[0][2] + w[1][2]) / 2, zr = (w[2][2] + w[3][2]) / 2, yw = w[0][1], L = Math.abs(zr - zf)
    // (the other axle dragged after it, a wheelbase back, as a trailer's)
    let dx = h.x - this.g.x, dz = h.z - this.g.y
    if (Number.isNaN(dx)) return
    const d = Math.hypot(dx, dz) || 1
    dx /= d; dz /= d
    // (a wheelbase apart in 3D, not across the ground: the lifted axle high, the ground falling away or rising — the
    //  axles' run found against the ground there, twice; else the car was drawn stretched off the cradle)
    let s = L, gy = 0
    for (let k = 0; k < 3; k++) {
      gy = ground(h.x - dx * s, h.z - dz * s) + yw
      s = Math.sqrt(Math.max(L * L * 0.25, L * L - (h.y - gy) * (h.y - gy)))
    }
    this.g.set(h.x - dx * s, h.z - dz * s)
    gy = ground(this.g.x, this.g.y) + yw
    // (its axles: the lifted one at h, the other on the ground)
    if (end === 0) { this.F.copy(h); this.R.set(this.g.x, gy, this.g.y) } else { this.R.copy(h); this.F.set(this.g.x, gy, this.g.y) }
    this.f.subVectors(this.F, this.R).normalize()
    this.r.crossVectors(this.f, UP).normalize()
    this.u.crossVectors(this.r, this.f)
    this.b.copy(this.f).negate()
    this.m.makeBasis(this.r, this.u, this.b)
    this.q.setFromRotationMatrix(this.m)
    // (its root: between the axles, the wheels' height under them, along its own frame)
    this.p.addVectors(this.F, this.R).multiplyScalar(0.5).addScaledVector(this.u, -yw).addScaledVector(this.b, -(zf + zr) / 2)
    if (!Number.isNaN(this.last.x) && dt > 1e-4) {
      const v = (this.p.x - this.last.x) * this.f.x + (this.p.y - this.last.y) * this.f.y + (this.p.z - this.last.z) * this.f.z
      this.speed += (v / dt - this.speed) * Math.min(1, dt * 8)
    }
    this.last.copy(this.p)
  }
  /** Begun with the other axle where it is (x z), or behind the lifted one along `back` (the truck's). */
  start(gx: number, gz: number): void { this.g.set(gx, gz); this.last.set(NaN, 0, 0); this.speed = 0 }
}
const UP = new GFX.Vector3(0, 1, 0)

/** A car's axle middle (car space): `end` 0 the front pair, 1 the back. */
function axleOf(tr: TruckModel, end: number, out: GFX.Vector3): GFX.Vector3 {
  const w = tr.wheelPos, a = end === 0 ? 0 : 2
  return out.set((w[a][0] + w[a + 1][0]) / 2, w[a][1], (w[a][2] + w[a + 1][2]) / 2)
}
/** A car's driver's door, outside it (world) — its root if it has none. */
function doorOf(rc: RemoteCar): GFX.Vector3 {
  const d = rc.driverSeat
  return d ? toWorld(rc.root, d.door) : rc.root.position.clone()
}
/** (car root → world) a point, by its position and turn alone */
const toWorld = (root: GFX.Object3D, v: GFX.Vector3) => v.applyQuaternion(root.quaternion).add(root.position)
const toLocal = (root: GFX.Object3D, v: GFX.Vector3, q: GFX.Quaternion) => v.sub(root.position).applyQuaternion(q.copy(root.quaternion).invert())

/** Something the lift can go under: whose, its car (drawn), which end faces us, how far out the lift must run. */
interface Under { to: number; name: string; tr: TruckModel; root: GFX.Object3D; end: number; ext: number; wing: number }

/** the wrecker's shaders compiled once (the first bay's shown hidden first — show) */
let wreckerWarm = false

export class Wrecker {
  /** everything it draws — the parked wreckers, our own car left standing, the cars on the others' lifts: one child of
   *  the scene however many (main adds it once; a garage's focus puts it away with the world) */
  readonly group = new GFX.Group()
  readonly bays: Bay[] = []
  /** OUR OWN CAR while we drive a wrecker: left standing (or on our lift) — drawn here, solid while it stands */
  own: { id: string; paint: string | null; rc: RemoteCar; solid: RAPIER.RigidBody | null; trail: Trail | null } | null = null
  /** the bay of the wrecker we drive (null: none taken) */
  private mine: Bay | null = null
  /** our lift */
  private anim: LiftAnim | null = null
  /** what's on our lift (up): our own car (to 0), or another player's */
  private load: Under | null = null
  /** a car on the lift now */
  get lifting(): boolean { return !!this.load }
  /** what the lift is under, down, waiting for I */
  private under: Under | null = null
  /** where the lifted axle was taken from (world) — eased onto the cradle as it rises */
  private readonly from = new GFX.Vector3()
  private busy = false
  /** (co-op) the others' wreckers: their lifts as drawn, the own cars they tow */
  /** when we took the one we drive (performance.now()) — two players who took the same one at once: one stands aside */
  private takenAt = 0
  private readonly theirs = new Map<number, { anim: LiftAnim; car: RemoteCar | null; carId: string; trail: Trail; moving: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number } }>()
  private sent = ''
  private deploy = 1.7022
  /** (the harness) the force our truck felt from its load, the pull on our car from another's lift (N) */
  felt = 0
  held = 0
  /** OUR CAR IS ON ANOTHER PLAYER'S LIFT (main.ts: a garage's circle is ours then, as the winch's tow) */
  lifted = false
  /** (the harness) our axle from the cradle of the lift we're told we're on (m) */
  gap = NaN
  /** whose lift (sid) — while `lifted` */
  liftedBy = 0
  /** (main's garage watch) the truck whose lift our car is on, as we draw it — backed onto a garage's circle it
   *  DELIVERS us, as our own wrecker does in solo: the garage opens in our game */
  get lifterAt(): GFX.Vector3 | null { return this.lifted && this.liftedBy ? this.host.carOf(this.liftedBy)?.root.position ?? null : null }
  private readonly va = new GFX.Vector3()
  private readonly vb = new GFX.Vector3()
  private readonly vc = new GFX.Vector3()
  private readonly qa = new GFX.Quaternion()

  constructor(private readonly host: WreckerHost) {
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyI' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      // (a key during the load — main.ts's state not made yet: nothing)
      let ok = false
      try { ok = this.driving && this.host.free() } catch { ok = false }
      if (ok) this.press()
    })
  }

  /** we drive a wrecker now */
  get driving(): boolean { return this.host.car.id === WRECKER && !!this.mine }
  /** our own car is up on our lift (main.ts: a garage's circle delivers it) */
  get carryingOwn(): boolean { return this.driving && !!this.load && this.load.to === 0 && (this.anim?.state ?? 0) === 2 }
  /** another player's car is up on our lift (main.ts: a garage's circle is theirs) */
  get carryingOther(): boolean { return this.driving && !!this.load && this.load.to !== 0 }
  /** the car id we own (the save's): ours left standing while we drive a wrecker, else the one driven */
  get ownId(): string { return this.own?.id ?? this.host.car.id }

  // -------------------------------------------------------------------------------------------------- the bays
  /** The garages' wreckers placed (once the shops are built): each beside its shed, nose out, on clear ground. */
  private placeBays(): void {
    const S = this.host.shops()
    if (!S || this.bays.length) return
    const P = this.host.physics, map = this.host.map(), hx = 1.25, hz = 2.9, hy = 2.2
    for (const s of S.list) {
      const heading = s.l.rot + Math.PI
      // (beside the shed — its right side, its left, then further out — never on the circle, the door's apron or water)
      const tries: [number, number][] = []
      for (const lz of [SHOP.d / 2 - 2.9, SHOP.d / 2 - 1.2, SHOP.d / 2 + 1.5]) for (const lx of [SHOP.w / 2 + 2.3, -(SHOP.w / 2 + 2.3), SHOP.w / 2 + 4.6, -(SHOP.w / 2 + 4.6)]) tries.push([lx, lz])
      let at: { x: number; z: number } | null = null
      for (const [lx, lz] of tries) {
        const p = S.local(s, lx, 0, lz)
        if (map.waterAt(p.x, p.z) !== null || S.markAt(p.x, p.z)) continue
        const slope = Math.abs(map.height(p.x + 2, p.z) - map.height(p.x - 2, p.z)) + Math.abs(map.height(p.x, p.z + 2) - map.height(p.x, p.z - 2))
        if (slope > 1.6) continue
        if (P.boxFree(p.x, p.z, heading, hx, hz, hy)) { at = { x: p.x, z: p.z }; break }
      }
      if (!at) { const p = S.local(s, SHOP.w / 2 + 2.3, 0, SHOP.d / 2 - 2.9); at = { x: p.x, z: p.z } }
      const home = { x: at.x, z: at.z, heading }
      this.bays.push({ shop: s, home, at: { ...home }, rc: null, solid: null, taken: false, covered: false })
    }
  }

  /** A wrecker drawn and solid where it stands (its model fetched the first time one is near). */
  private show(b: Bay): void {
    if (b.rc || this.busy) return
    const H = this.host, rc = new RemoteCar(H.map(), H.atmos, H.shadow, H.farGrid)
    b.rc = rc
    void rc.setCar(WRECKER, vehicleDef(WRECKER).stock.paint).then(async () => {
      if (b.rc !== rc) { rc.dispose(); return }
      // (ITS SHADERS COMPILED HIDDEN FIRST, a few a frame — 2026-12-14, the freeze recorder: 600 ms the frame a
      //  garage's wrecker was first drawn, driving toward it — every program it needs compiled at once)
      if (!wreckerWarm && H.compile) { await H.compile(rc.root).catch(() => {}); wreckerWarm = true }
      if (b.rc !== rc) { rc.dispose(); return }
      this.group.add(rc.root, rc.shadow)
      this.stand(b)
    }).catch((e) => { console.warn('the wrecker', e); if (b.rc === rc) b.rc = null; rc.dispose() })
  }
  /** Bay b's wrecker put where it stands (its `at`) on the ground — its lift folded — and made solid there. */
  private stand(b: Bay): void {
    const rc = b.rc
    if (!rc?.model) return
    const { p, q } = this.groundPose(rc.model, b.at.x, b.at.z, b.at.heading)
    rc.pose(p, q, 0, 0)
    if (rc.rig) { const A = new LiftAnim(this.deployOf(rc.model)); A.apply(rc.rig) }
    this.unsolid(b)
    // (NOT while the bay is COVERED — a wrecker, ours or another player's, standing in it; its own is not drawn there
    //  then (update). 2026-12-14, wreckertest §7: a wrecker taken a SECOND time would not move — the bay's own, shown
    //  again the frame after it was taken, came back solid inside ours)
    if (!b.covered) b.solid = this.solid(rc, p, q)
  }
  private unsolid(b: { solid: RAPIER.RigidBody | null }): void {
    if (b.solid) this.host.physics.pw.world.removeRigidBody(b.solid)
    b.solid = null
  }
  /** A parked car's solid (kinematic, its own shape — Companion.ts's way). */
  private solid(rc: RemoteCar, p: number[], q: number[]): RAPIER.RigidBody | null {
    const shape = rc.shape, pw = this.host.physics.pw, R = pw.R
    if (!shape) return null
    const body = pw.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p[0], p[1], p[2]).setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }))
    for (const d of carSolid(R, shape)) pw.world.createCollider(d, body)
    return body
  }
  private deployOf(tr: TruckModel): number {
    const l = tr.rig.find((r) => r.name === 'wr_lift')
    return typeof l?.ex.deploy === 'number' ? l.ex.deploy : this.deploy
  }
  /** A car stood on the ground at (x, z) facing heading: its root and turn from the ground under its four wheels. */
  private groundPose(tr: TruckModel, x: number, z: number, heading: number): { p: number[]; q: number[] } {
    const map = this.host.map(), P = this.host.physics, cs = Math.cos(heading), sn = Math.sin(heading), w = tr.wheelPos
    const gy = (k: number) => {
      const wx = x + w[k][0] * cs + w[k][2] * sn, wz = z - w[k][0] * sn + w[k][2] * cs
      return P.surface(wx, wz, map.height(wx, wz))
    }
    const y = [0, 1, 2, 3].map(gy), L = Math.abs(w[2][2] - w[0][2]) || 2.5, T = Math.abs(w[1][0] - w[0][0]) || 1.5
    const pitch = Math.atan2((y[0] + y[1]) / 2 - (y[2] + y[3]) / 2, L), roll = Math.atan2((y[0] + y[2]) / 2 - (y[1] + y[3]) / 2, T)
    const e = new GFX.Euler(pitch, heading, -roll, 'YXZ'), qq = new GFX.Quaternion().setFromEuler(e)
    return { p: [x, (y[0] + y[1] + y[2] + y[3]) / 4, z], q: [qq.x, qq.y, qq.z, qq.w] }
  }

  // ----------------------------------------------------------------------------------------- taking one, leaving it
  /** On foot: the parked wrecker whose door is within reach (null: none). */
  near(): Bay | null {
    const me = this.host.onFoot()
    if (!me || this.busy) return null
    for (const b of this.bays) {
      if (!b.rc?.model) continue
      const at = doorOf(b.rc)
      // (its wrecker taken by another player, theirs still standing in the bay: F there takes another, set down beside
      //  it — 2026-12-14, the user: "each user must be in a wrecker"; not while we drive one)
      if (Math.hypot(at.x - me.x, at.z - me.z) < (b.covered ? (this.host.car.id === WRECKER ? 0 : COVER_R) : DOOR_R)) return b
    }
    return null
  }
  /** On foot by our own car's door (while we drive a wrecker) */
  nearOwn(): boolean {
    const me = this.host.onFoot(), o = this.own
    if (!me || !o?.rc.model || o.trail || this.busy) return false
    const at = doorOf(o.rc)
    return Math.hypot(at.x - me.x, at.z - me.z) < DOOR_R + 0.6
  }
  /** How far the door F would use is (m): our own car's, else the nearest parked wrecker's (Infinity: none in reach). */
  doorD(): number {
    const me = this.host.onFoot()
    if (!me) return Infinity
    const o = this.own, b = this.nearOwn() ? null : this.near()
    const rc = this.nearOwn() ? o!.rc : b?.rc
    if (!rc) return Infinity
    const at = doorOf(rc)
    // (a bay another's wrecker stands in: ours to take before a seat in theirs — main.ts pressF)
    return Math.max(0, Math.hypot(at.x - me.x, at.z - me.z) - (b?.covered ? 1.5 : 0))
  }
  /** The prompt by them (main.ts actionNow) */
  action(): string | null {
    if (this.nearOwn()) return `Get in your ${vehicleDef(this.own!.id).name}`
    return this.near() ? 'Drive the wrecker' : null
  }

  /** F by a parked wrecker: our car left standing, the wrecker ours — then `then` (main.ts: climbs in). */
  async take(b: Bay, then: (far?: boolean) => void): Promise<void> {
    const H = this.host, car = H.car
    if (this.busy || !car.sim || !b.rc?.model) return
    if (H.hitched()) { H.toast('Unhitch the trailer first'); return }
    this.busy = true
    try {
      await loadVehicle(WRECKER)
      if (car.id === WRECKER && this.mine) {
        // (in a wrecker already — left somewhere: it goes home, this one's ours)
        const was = this.mine, at = this.spotBy(b)
        this.dropLoad()
        was.taken = false; was.at = { ...was.home }
        car.dented.delete(WRECKER)
        this.mine = b; b.taken = true
        this.hideBay(b)
        car.unpark(at)
        car.park()
        this.anim = new LiftAnim(this.deployOf(car.model!)); this.tell(true)
      } else {
        // OUR CAR LEFT STANDING: drawn as it is (its paint, its dents), solid
        const id = car.id, paint = car.paint ?? null
        const rc = new RemoteCar(H.map(), H.atmos, H.shadow, H.farGrid)
        rc.damageOn = !!car.damage
        await rc.setCar(id, paint ?? H.paintOf(id) ?? vehicleDef(id).stock.paint)
        const p = car.root.position, q = car.root.quaternion
        const pose = [p.x, p.y, p.z], quat = [q.x, q.y, q.z, q.w]
        // (the wrecker ours: a fresh one from the bay — whole, a full tank, the garage's paint)
        const spot = this.spotBy(b)
        car.dented.delete(WRECKER)
        car.paint = null
        await car.setCar(WRECKER)
        car.fuel = 1
        // (its dents as ours had them — Vehicle kept our car's damage as it changed: told again on its drawn copy)
        const kept = car.dented.get(id)
        if (kept && rc.damage) rc.damage.replay({ told: kept.told, engine: kept.engine, burn: kept.burn } as DamageLog)
        this.group.add(rc.root, rc.shadow)
        rc.pose(pose, quat, 0, 0)
        this.own = { id, paint, rc, solid: this.solid(rc, pose, quat), trail: null }
        const at = spot
        this.mine = b; b.taken = true
        this.hideBay(b)
        car.unpark(at)
        car.park()
        this.anim = new LiftAnim(this.deployOf(car.model!))
        this.tell(true)
      }
      this.takenAt = performance.now()
    } catch (e) {
      console.warn('the wrecker', e)
      H.toast("Couldn't load the wrecker — try again in a moment")
      this.busy = false
      return
    }
    // (CO-OP — 2026-12-14, the user: "4 friends click drive on the wrecker at the same time … the animation shows only on
    //  one car, and when it finishes all get separate cars": each one's truck set down in the bay, moved aside only once
    //  seated. Now a moment for the others' word first (theirs told as they took it), set aside, THEN the walk and the clip
    //  — each at the truck they will drive)
    if (H.session()) {
      await new Promise((r) => setTimeout(r, 700))
      this.standAside()
    }
    this.busy = false
    // (set down beside another's: the walk to its door a few metres longer)
    later(() => then(true))
  }
  /** TWO TAKEN AT ONCE (both pressed F before either saw the other — both in the bay, one inside the other): the later
   *  player — the higher sid — sets theirs down beside it, as spotBy would have. */
  private standAside(): void {
    const H = this.host, car = H.car, S = H.session()
    if (!S || !this.mine || !car.sim || Math.abs(car.speedKmh) > 3) return
    const px = car.root.position.x, pz = car.root.position.z
    for (const q of S.remotes.values()) {
      if (q.car !== WRECKER || q.sid < S.me.sid) continue
      const rc = H.carOf(q.sid)
      if (!rc?.model || !rc.root.userData.on || Math.hypot(rc.root.position.x - px, rc.root.position.z - pz) > 3) continue
      const at = this.spotBy(this.mine)
      if (Math.hypot(at.x - px, at.z - pz) > 1) car.placeAt(at.x, at.z, at.heading)
      this.takenAt = 0
      return
    }
  }
  /** EVERY PLAYER A WRECKER (2026-12-14 — the user: "A and B press F at the wrecker … each must be in a wrecker, each
   *  one's own car where they parked it"): a garage's bay has one standing whenever no wrecker — ours or another
   *  player's — stands in it (OCC_R of its place); taken, ours is set down there, or BESIDE it when another player's
   *  wrecker already stands there (spotBy) — two taken at the same moment: the later sid's stands aside (update). */
  private wreckersAt(x: number, z: number, r: number, skipOurs = false): boolean {
    const H = this.host, car = H.car
    if (!skipOurs && car.id === WRECKER && this.mine && car.model && Math.hypot(car.root.position.x - x, car.root.position.z - z) < r) return true
    const S = H.session()
    if (S) for (const q of S.remotes.values()) {
      if (q.car !== WRECKER) continue
      const rc = H.carOf(q.sid)
      if (rc?.model && rc.root.userData.on && Math.hypot(rc.root.position.x - x, rc.root.position.z - z) < r) return true
    }
    return false
  }
  /** anything of another player's within r of (x, z): their car (a wrecker or not), the car they left standing */
  private othersAt(x: number, z: number, r: number): boolean {
    const H = this.host, S = H.session()
    if (!S) return false
    for (const q of S.remotes.values()) {
      const rc = H.carOf(q.sid)
      if (rc?.model && rc.root.userData.on && Math.hypot(rc.root.position.x - x, rc.root.position.z - z) < r) return true
    }
    return false
  }
  /** where we set our wrecker down from bay b: its place, or the nearest clear spot beside it (another's stands there) */
  private spotBy(b: Bay): { x: number; z: number; heading: number } {
    const h = b.home, P = this.host.physics
    if (!this.wreckersAt(h.x, h.z, OCC_R, true)) return { ...h }
    const cs = Math.cos(h.heading), sn = Math.sin(h.heading)
    // (in line first — ahead, behind: the doors on one side, the walk there round no truck — then beside)
    for (const [lx, lz] of [[0, -7.5], [0, 7.5], [0, -15], [4.6, 0], [-4.6, 0], [4.6, -7.5], [-4.6, -7.5], [9.2, 0], [-9.2, 0], [0, 15]]) {
      const x = h.x + lx * cs + lz * sn, z = h.z - lx * sn + lz * cs
      if (this.host.map().waterAt(x, z) !== null || this.othersAt(x, z, 3.4) || this.inShed(x, z, h.heading)) continue
      if (P.boxFree(x, z, h.heading, 1.25, 2.9, 2.2)) return { x, z, heading: h.heading }
    }
    const c = P.clearSpot(h.x + 4.6 * cs, h.z - 4.6 * sn, h.heading, 1.25, 2.9, 2.2)
    return { x: c.x, z: c.z, heading: h.heading }
  }
  /** a wrecker at (x, z) facing heading would stand in a garage's shed or on its circle (any corner of it): a car in a
   *  garage is drawn on nobody else's screen (Remotes.inBay) — 2026-12-14, the second wrecker set down there vanished */
  private inShed(x: number, z: number, heading: number): boolean {
    const S = this.host.shops()
    if (!S) return false
    const cs = Math.cos(heading), sn = Math.sin(heading)
    for (const [lx, lz] of [[0, 0], [1.4, 3.1], [-1.4, 3.1], [1.4, -3.1], [-1.4, -3.1]]) {
      const px = x + lx * cs + lz * sn, pz = z - lx * sn + lz * cs
      if (S.inBay(px, pz) || S.markAt(px, pz)) return true
    }
    return false
  }
  private hideBay(b: Bay): void {
    this.unsolid(b)
    if (b.rc) { b.rc.dispose(); b.rc = null }
  }

  /** F by our own car: back in it — the wrecker left where it stands; then `then` (main.ts: climbs in). */
  async back(then: () => void): Promise<void> {
    const H = this.host, car = H.car, o = this.own
    if (this.busy || !o || !car.sim) return
    this.busy = true
    const b = this.mine
    const w = { x: car.pos.x, z: car.pos.z, heading: car.sim.heading }
    try {
      this.dropLoad()
      car.paint = o.paint
      await car.setCar(o.id)
    } catch (e) {
      console.warn('your car', e)
      H.toast(`Couldn't load the ${vehicleDef(o.id).name} — try again in a moment`)
      car.paint = null
      this.busy = false
      return
    }
    // (the wrecker's own dents and petrol not kept — it's the garage's, whole the next time)
    car.dented.delete(WRECKER)
    const p = o.rc.root.position, at = { x: p.x, z: p.z, heading: headingOf(o.rc.root.quaternion) }
    this.disposeOwn()
    car.unpark(at)
    car.park()
    // (the wrecker HOME at once — 2026-12-13: left out there it stood in our game only, every other game had it in its bay)
    void w
    if (b) { b.taken = false; b.at = { ...b.home }; if (b.rc) this.stand(b) }
    this.mine = null
    this.anim = null
    this.tell(true)
    this.busy = false
    later(then)
  }
  /** Our car taken back by other means (the garage's pick, a new game…): the wrecker home, our left car forgotten. */
  private forget(): void {
    this.disposeOwn()
    if (this.mine) { this.mine.taken = false; this.mine.at = { ...this.mine.home } }
    this.mine = null; this.anim = null; this.load = null; this.under = null
    this.host.car.dented.delete(WRECKER)
    this.tell(true)
  }
  private disposeOwn(): void {
    const o = this.own
    if (!o) return
    this.unsolid(o)
    o.rc.dispose()
    this.own = null
  }

  /** DELIVERED (main.ts — our car up on the lift, driven onto garage s's circle): back in our own car, there — the
   *  wrecker by the circle, going home. Resolves true when we're in it. */
  async deliver(s: Shop): Promise<boolean> {
    const H = this.host, car = H.car, o = this.own, S = H.shops()
    if (!o || !S || this.busy || !car.sim) return false
    this.busy = true
    const b = this.mine
    try {
      car.paint = o.paint
      await car.setCar(o.id)
    } catch { car.paint = null; this.busy = false; return false }
    car.dented.delete(WRECKER)
    const at = S.spot(s, true)
    this.disposeOwn()
    car.placeAt(s.mark.x, s.mark.z, at.heading)
    if (b) { b.taken = false; b.at = { ...b.home } }
    this.mine = null; this.anim = null; this.load = null; this.under = null
    this.tell(true)
    this.busy = false
    return true
  }

  // ---------------------------------------------------------------------------------------------- the lift: I
  /** What I does now (the HUD's prompt, the wheel's label) — null: nothing. */
  prompt(): [string, string] | null {
    if (!this.driving || !this.anim || this.busy) return null
    const A = this.anim
    if (A.state === 0) return A.busy ? null : ['I', 'Lower the lift']
    if (A.state === 1) {
      if (A.busy) return null
      const u = this.under
      if (u) return ['I', `Lift ${u.name}${u.end === 0 ? ' by its front' : ' by its back'}`]
      return ['I', 'Fold the lift']
    }
    return A.busy ? null : ['I', `Let ${this.load?.name ?? 'it'} down`]
  }
  /** (the wheel) its label */
  label(): string { return this.prompt()?.[1] ?? 'Wheel lift' }

  /** I */
  press(): void {
    const A = this.anim, car = this.host.car
    if (!A || !this.driving || this.busy || A.busy) return
    if (A.state === 0) { A.state = 1; this.host.sound?.(2.6); this.tell(); return }
    if (A.state === 1) {
      const u = this.under
      if (!u) { A.state = 0; A.ext = 0; this.host.sound?.(2.9); this.tell(); return }
      if (Math.abs(car.speedKmh) > 3) { this.host.toast('Stop to lift it'); return }
      // ONE CAR ON A LIFT (§5 — a wrecker lifting a wrecker lifting a car, three games' ends: not stable): not while
      // we're on someone's lift, nor a wrecker that's carrying one
      if (this.lifted) { this.host.toast('You are on a lift yourself — one car on a lift'); return }
      { const r = u.to ? this.host.session()?.remotes.get(u.to) : null; if (r?.lift && r.lift.state === 2) { this.host.toast(`${r.name}'s wrecker is carrying a car — one car on a lift`); return } }
      // UP: the axle under the lift taken where it is — eased onto the cradle as it rises
      this.load = u
      axleOf(u.tr, u.end, this.from)
      toWorld(u.root, this.from)
      if (u.to === 0 && this.own) {
        const o = this.own, g = axleOf(u.tr, 1 - u.end, this.va)
        toWorld(o.rc.root, g)
        o.trail = new Trail()
        o.trail.start(g.x, g.z)
        this.unsolid(o)
      }
      A.state = 2
      this.host.sound?.(0.9)
      this.tell()
      return
    }
    // DOWN: let down where it is — our car stood on the ground there, solid again
    A.state = 1
    this.host.sound?.(0.9)
    this.tell()
  }

  /** The car on the lift let go (stood where it is). */
  private dropLoad(): void {
    const o = this.own
    if (o?.trail && o.rc.model) {
      const p = o.rc.root.position, h = headingOf(o.rc.root.quaternion)
      const { p: pp, q } = this.groundPose(o.rc.model, p.x, p.z, h)
      o.rc.pose(pp, q, 0, 0)
      o.trail = null
      this.unsolid(o)
      o.solid = this.solid(o.rc, pp, q)
    }
    this.load = null
  }

  /** What's in reach of our lift (down): an axle between its arms, the car lined up with us. */
  private findUnder(): Under | null {
    const car = this.host.car, rig = car.rig, A = this.anim
    if (!rig || !A || !car.model) return null
    // (where a wheel sits in the cradle with the lift down and in: car space)
    const c0 = this.cradleRest(car.model, rig, this.vc)
    const cands: { to: number; name: string; tr: TruckModel; root: GFX.Object3D }[] = []
    const o = this.own
    if (o?.rc.model && !o.trail) cands.push({ to: 0, name: `your ${vehicleDef(o.id).name}`, tr: o.rc.model, root: o.rc.root })
    const S = this.host.session()
    if (S) for (const r of S.remotes.values()) {
      const rc = this.host.carOf(r.sid)
      if (rc?.model && r.car) cands.push({ to: r.sid, name: `${r.name}'s car`, tr: rc.model, root: rc.root })
    }
    const myRoot = car.root, fwd = this.va.set(0, 0, -1).applyQuaternion(myRoot.quaternion)
    let best: Under | null = null, bestD = Infinity
    for (const c of cands) {
      // (lined up with us: within ~30°, either way round)
      const cf = this.vb.set(0, 0, -1).applyQuaternion(c.root.quaternion)
      const dot = cf.x * fwd.x + cf.z * fwd.z
      if (Math.abs(dot) < 0.85) continue
      for (const end of [0, 1]) {
        const p = toLocal(myRoot, toWorld(c.root, axleOf(c.tr, end, new GFX.Vector3())), this.qa)
        const dx = p.x - c0.x, dz = p.z - c0.z
        if (Math.abs(dx) > REACH_X || dz < -REACH_IN || dz > 0.5 + REACH_OUT || Math.abs(p.y - c0.y) > 0.9) continue
        // (the end that faces us: its other axle further back)
        const other = toLocal(myRoot, toWorld(c.root, axleOf(c.tr, 1 - end, new GFX.Vector3())), this.qa)
        if (other.z < p.z) continue
        const d = Math.abs(dx) + Math.abs(dz - Math.max(0, Math.min(0.5, dz)))
        if (d < bestD) {
          const w = c.tr.wheelPos[end === 0 ? 1 : 3]
          bestD = d
          best = { ...c, end, ext: Math.max(0, Math.min(0.5, dz)), wing: Math.max(0, Math.min(0.3, Math.abs(w[0]) + c.tr.tyreHalfWidth + 0.05 - 0.66)) }
        }
      }
    }
    return best
  }
  /** Where an axle sits on the cradle with the lift down and run in (car space; the lift's own rest pose for it). */
  private readonly restC = new Map<TruckModel, GFX.Vector3>()
  private cradleRest(tr: TruckModel, rig: Rig, out: GFX.Vector3): GFX.Vector3 {
    let c = this.restC.get(tr)
    if (!c) {
      const A = new LiftAnim(this.deployOf(tr))
      A.state = 1; A.snap(); A.e = 0
      A.apply(rig)
      c = this.cradle(rig, 0, new GFX.Vector3())
      this.restC.set(tr, c)
      this.anim?.apply(rig)
    }
    return out.copy(c)
  }
  /** The cradle's middle — where an axle sits in it, its height `r` the wheel's (car space), as the rig stands. */
  private readonly ca = new GFX.Vector3()
  private readonly cb = new GFX.Vector3()
  private cradle(rig: Rig, r: number, out: GFX.Vector3): GFX.Vector3 {
    const head = rig.part('wr_lift_head')
    if (!head?.pivot || !Array.isArray(head.ex.cradle)) return out.set(0, 0.4, 4.3)
    // (its own scratch: callers hold points in va / vb across this)
    const a = rig.point('wr_lift_head', head.pivot, this.ca), b = rig.point('wr_lift_head', head.ex.cradle as number[], this.cb)
    // (between the crossbar and the arms' toes; the wheel's middle its radius over where the toes are on the ground)
    return out.addVectors(a, b).multiplyScalar(0.5).setY(b.y + Math.max(0, r - CRADLE_Y))
  }

  /** Told to the others (co-op): on every change. */
  private tellS: Session | null = null
  private tell(now = false): void {
    const S = this.host.session()
    if (!S) return
    if (S !== this.tellS) { this.tellS = S; this.sent = ''; now = true }
    const A = this.anim, L = this.load
    const l: Lift = A && this.driving
      ? { state: A.state, to: A.state === 2 && L ? L.to : 0, end: L?.end ?? 0, ext: Math.round((A.state === 2 && L ? L.ext : A.ext) * 100), wing: Math.round((A.state === 2 && L ? L.wing : A.wingT) * 100), car: A.state === 2 && L?.to === 0 && this.own ? this.own.id : '', paint: A.state === 2 && L?.to === 0 && this.own ? this.own.paint ?? '' : '' }
      : { state: 0, to: 0, end: 0, ext: 0, wing: 0, car: '', paint: '' }
    const key = JSON.stringify(l)
    if (!now && key === this.sent) return
    if (key === this.sent && l.state === 0) return
    this.sent = key
    if (l.to) {
      S.ask({ t: 'lift', ...l }).catch((e: Error) => {
        if (this.load?.to !== l.to) return
        this.load = null
        if (this.anim) this.anim.state = 1
        this.host.toast(e.message)
        this.tell()
      })
    } else S.lift(l)
  }

  // ------------------------------------------------------------------------------------------------ the physics
  /** Physics step: our truck's load at its cradle; our car pulled onto another's cradle. */
  /** (the limit put on while carrying, and the car's own to give back) */
  private capWas = NaN
  fixed(dt: number): void {
    const car = this.host.car, sim = car.sim
    this.felt = 0; this.held = 0
    if (!sim || !car.model) return
    // A TOW AT 40 KM/H AT MOST (§5: "too much speed while carrying") — the limiter's, its hold down a hill with it
    const carrying = this.driving && !!this.load && !!this.anim && this.anim.state === 2
    if (carrying && Number.isNaN(this.capWas)) { this.capWas = sim.speedLimit; sim.speedLimit = Math.min(sim.speedLimit, TOW_KMH / 3.6) }
    else if (!carrying && !Number.isNaN(this.capWas)) { if (sim.speedLimit === Math.min(this.capWas, TOW_KMH / 3.6)) sim.speedLimit = this.capWas; this.capWas = NaN }
    // OUR LOAD: the weight of the car's lifted end on our cradle, its other end's drag
    if (this.driving && this.load && this.anim && this.anim.state === 2 && car.rig) {
      const L = this.load, m = vehicleDef(this.loadId(L)).spec.mass.kerb, A = this.anim
      const c = bodyPt(sim.body, this.cradle(car.rig, L.tr.wheelPos[0][1], this.va))
      const k = A.up, g = 9.81
      // (the lifted end's share: its axle's share of the weight — a little of it the lift's own frame takes to the axle)
      const share = (L.end === 0 ? 0.55 : 0.45) * 0.85
      let fx = 0, fy = -m * g * share * k, fz = 0
      const v = sim.body.linvel(), sp = Math.hypot(v.x, v.z)
      const trail = L.to === 0 ? this.own?.trail : null
      if (trail) {
        // (its other end rolling behind: a little drag, and the slope's pull on its weight there)
        const hx = c.x - trail.g.x, hz = c.z - trail.g.y, hl = Math.hypot(hx, hz) || 1
        const gy = this.host.map().height(trail.g.x, trail.g.y), dy = c.y - gy
        const back = (1 - share) * m * g * (dy / hl) * 0.9 + (sp > 0.2 ? 0.018 * m * g : 0)
        fx -= (hx / hl) * back * k; fz -= (hz / hl) * back * k
      } else {
        // (another player's car: ITS GAME FOLLOWS OUR CRADLE, ours only feels its rolling drag — 2026-12-16, docs/
        //  BUGS_1215.md §5, the user: "lift other car … other tow truck … a train … all crashes while driving": a
        //  spring here toward their axle AS WE DRAW IT — a network trip behind — and theirs toward our cradle as they draw
        //  it: two springs a round trip apart, each answering the other — on a flat road the tow shook itself apart, the
        //  wrecker yanked about and thrown on. Now one way: still let go if they fall far behind)
        const rc = this.host.carOf(L.to)
        if (rc?.model) {
          const p = this.ahead(L.to, toWorld(rc.root, axleOf(rc.model, L.end, this.vb)))
          const d = Math.hypot(p.x - c.x, p.z - c.z)
          if (d > BREAK + 2.5) { this.letGo("The car slipped off the lift"); return }
          if (sp > 0.2) { const drag = (1 - share) * 0.03 * m * g; fx -= (v.x / sp) * drag * k; fz -= (v.z / sp) * drag * k }
        } else { this.letGo('Their car is gone — the lift lets down'); return }
      }
      sim.body.applyImpulseAtPoint({ x: fx * dt, y: fy * dt, z: fz * dt }, { x: c.x, y: c.y, z: c.z }, true)
      this.felt = Math.hypot(fx, fy, fz)
    }
    // OUR CAR ON ANOTHER'S LIFT: its axle pulled onto their cradle (as their truck is now), out of gear
    this.lifted = false
    const S = this.host.session()
    if (!S || this.host.inGarage()) return
    for (const r of S.remotes.values()) {
      const l = r.lift
      if (!l || l.state !== 2 || l.to !== S.me.sid) continue
      const t = this.theirs.get(r.sid), rc = this.host.carOf(r.sid)
      if (!t || !rc?.rig) continue
      const body = sim.body, m = body.mass()
      const at = bodyPt(body, axleOf(car.model, l.end, this.vb))
      const want = this.ahead(r.sid, toWorld(rc.root, this.cradle(rc.rig, car.model.wheelPos[0][1], this.va)))
      this.gap = at.distanceTo(want)
      if (this.gap > BREAK + 1.5) continue
      this.lifted = true
      this.liftedBy = r.sid
      car.tow()
      const w = 2 * Math.PI * HOLD_HZ, K = m * w * w * 0.5, C = 2 * HOLD_Z * m * w * 0.5
      const pv = pointVel(body, at), mv = t.moving
      let fx = K * (want.x - at.x) - C * (pv.x - mv.vx), fy = K * (want.y - at.y) - C * (pv.y - mv.vy), fz = K * (want.z - at.z) - C * (pv.z - mv.vz)
      const f = Math.hypot(fx, fy, fz), cap = m * 9.81 * 1.4
      if (f > cap) { fx *= cap / f; fy *= cap / f; fz *= cap / f }
      body.applyImpulseAtPoint({ x: fx * dt, y: fy * dt, z: fz * dt }, { x: at.x, y: at.y, z: at.z }, true)
      this.held = Math.hypot(fx, fy, fz)
    }
  }
  private loadId(L: Under): string { return L.to === 0 ? this.own?.id ?? WRECKER : this.host.session()?.remotes.get(L.to)?.car || WRECKER }
  private letGo(msg: string): void {
    if (this.anim) this.anim.state = 1
    this.load = null
    this.host.toast(msg)
    this.tell()
  }
  /** A point on player sid's car moved on to NOW (their drawn place is ~their delay behind) — Winch.ahead's way. */
  private ahead(sid: number, p: GFX.Vector3): GFX.Vector3 {
    const t = this.theirs.get(sid)?.moving ?? this.moving.get(sid), r = this.host.session()?.remotes.get(sid)
    if (!t || !r) return p
    const lag = Math.min(0.3, (r.clock.delay + 40) / 1000)
    p.x += t.vx * lag; p.y += t.vy * lag; p.z += t.vz * lag
    return p
  }
  private readonly moving = new Map<number, { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }>()
  private track(sid: number, root: GFX.Object3D, m: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }, dt: number): void {
    const p = root.position, now = performance.now()
    if (now - m.t > 500 || Number.isNaN(m.x)) { m.x = p.x; m.y = p.y; m.z = p.z; m.vx = m.vy = m.vz = 0; m.t = now; return }
    if (dt > 1e-4) {
      const k = 1 - Math.exp(-dt / 0.1), jx = (p.x - m.x) / dt, jy = (p.y - m.y) / dt, jz = (p.z - m.z) / dt
      if (Math.hypot(jx, jy, jz) < 80) { m.vx += (jx - m.vx) * k; m.vy += (jy - m.vy) * k; m.vz += (jz - m.vz) * k } else m.vx = m.vy = m.vz = 0
    }
    m.x = p.x; m.y = p.y; m.z = p.z; m.t = now
    void sid
  }

  // ------------------------------------------------------------------------------------------------ per frame
  update(dt: number): void {
    const H = this.host, car = H.car
    this.placeBays()
    // (our car changed by other means — the garage's pick, a continue: the wrecker given back)
    if (!this.busy && this.mine && car.id !== WRECKER) this.forget()
    if (!this.busy && this.own && car.id === this.own.id) this.forget()
    const px = car.root.position.x, pz = car.root.position.z
    const me = H.onFoot() ?? { x: px, z: pz }
    // THE BAYS: drawn within NEAR_R, each covered while a wrecker stands in it
    const S = H.session()
    // (TWO TAKEN AT ONCE — both pressed F before either saw the other: both stand in the bay, one inside the other; the
    //  later player — the higher sid — sets theirs down beside it, as spotBy would have)
    // (seated only: on foot he is on his way in by the door — take() settled it before; moved now, the clip played on air)
    if (S && this.driving && !H.onFoot() && !this.busy && performance.now() - this.takenAt < 6000) this.standAside()
    for (const b of this.bays) {
      if (!b.taken && (b.at.x !== b.home.x || b.at.z !== b.home.z)) { b.at = { ...b.home }; if (b.rc) this.stand(b) }
      // (OCCUPIED — a wrecker, ours or another player's, stands in the bay: its own not drawn there; else one stands
      //  there for anyone to take, whoever has one out — 2026-12-14; before it a bay stayed empty in our game while
      //  another player had its wrecker anywhere, and a second player could never take one)
      const cov = this.wreckersAt(b.home.x, b.home.z, OCC_R)
      if (cov !== b.covered) { b.covered = cov; if (b.rc) b.rc.root.userData.covered = cov; if (cov) this.unsolid(b); else if (b.rc?.model) this.stand(b) }
      const near = Math.hypot(b.at.x - me.x, b.at.z - me.z) < NEAR_R
      if (near && !b.rc) this.show(b)
      else if (!near && b.rc) this.hideBay(b)
      if (b.rc) b.rc.root.visible = !cov && b.rc.root.visible
    }
    // OUR LIFT: moved toward its state, posed; what it's under found; the car on it carried
    const A = this.anim
    if (this.driving && A && car.rig && car.model) {
      if (A.state === 1 && !A.busy) {
        const u = this.findUnder()
        this.under = u
        A.ext = u ? u.ext : 0
        A.wingT = u ? u.wing : 0.1
      } else if (A.state !== 1) this.under = null
      // (down again with a car on it: let go once it's on the ground)
      if (A.state === 1 && this.load && A.up < 0.02) { this.dropLoad(); this.tell() }
      A.step(dt)
      A.apply(car.rig)
      // (told while it changes — a lift on its way down or up — and as it settles)
      this.tell()
      const L = this.load
      if (L && L.to === 0 && this.own?.trail && this.own.rc.model) {
        const o = this.own, tr = o.rc.model!, hold = toWorld(car.root, this.cradle(car.rig, tr.wheelPos[0][1], this.vc))
        // (eased from where the axle stood onto the cradle as the lift rises)
        const k = A.state === 2 ? smooth(A.up) : 1
        hold.lerpVectors(this.from, hold, k)
        o.trail!.step(hold, L.end, tr, (x, z) => H.physics.surface(x, z, H.map().height(x, z)), dt)
        o.rc.pose(P3(o.trail!.p), Q4(o.trail!.q), L.end === 0 ? o.trail!.speed : -o.trail!.speed, dt)
      }
      if (L && L.to !== 0 && A.state === 2) {
        const rc = H.carOf(L.to), S = H.session(), r = S?.remotes.get(L.to)
        // (rolled over a garage's circle on our lift: their game opened it — DELIVERED, the lift lets go)
        if (r && S!.garages.has(L.to)) this.letGo(`Delivered — ${r.name}'s car is in the garage`)
        else if (!rc) this.letGo('Their car is gone — the lift lets down')
      }
    }
    // (our own car standing: its wheels and lamps kept going; the shadow)
    if (this.own && !this.own.trail) this.own.rc.pose(P3(this.own.rc.root.position), Q4(this.own.rc.root.quaternion), 0, dt)
    // THE OTHERS' WRECKERS (co-op): each one's lift as they told it, posed; the own car each tows drawn on it
    this.others(dt)
  }

  private others(dt: number): void {
    const H = this.host, S = H.session()
    if (!S) { for (const t of this.theirs.values()) t.car?.dispose(); this.theirs.clear(); this.moving.clear(); return }
    const seen = new Set<number>()
    for (const r of S.remotes.values()) {
      const rc = H.carOf(r.sid)
      // (every car drawn whose speed we may need: on our lift, or theirs on ours)
      if (rc && (this.load?.to === r.sid || r.lift?.to === S.me.sid)) {
        let m = this.moving.get(r.sid)
        if (!m) this.moving.set(r.sid, (m = { x: NaN, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0 }))
        this.track(r.sid, rc.root, m, dt)
      }
      if (!rc?.rig || !rc.model || r.car !== WRECKER) continue
      seen.add(r.sid)
      let t = this.theirs.get(r.sid)
      const l = r.lift
      if (!t) {
        t = { anim: new LiftAnim(this.deployOf(rc.model)), car: null, carId: '', trail: new Trail(), moving: { x: NaN, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0 } }
        if (l) { t.anim.state = l.state; t.anim.ext = l.ext / 100; t.anim.wingT = l.wing / 100; t.anim.snap() }
        this.theirs.set(r.sid, t)
      }
      this.track(r.sid, rc.root, t.moving, dt)
      const A = t.anim
      A.state = l?.state ?? 0; A.ext = (l?.ext ?? 0) / 100; A.wingT = (l?.wing ?? 0) / 100
      A.step(dt)
      A.apply(rc.rig)
      // THE CAR THEY TOW THAT IS THEIR OWN: drawn here, on their cradle
      const want = l && l.state === 2 && l.to === 0 && l.car ? l.car : ''
      if (want !== t.carId) {
        t.car?.dispose(); t.car = null; t.carId = want
        if (want) {
          const c = new RemoteCar(H.map(), H.atmos, H.shadow, H.farGrid), tt = t
          tt.car = c
          void c.setCar(want, l!.paint || H.paintOf(want) || vehicleDef(want).stock.paint).then(() => { if (tt.car === c) { this.group.add(c.root, c.shadow); tt.trail.start(NaN, NaN) } else c.dispose() }).catch(() => { if (tt.car === c) tt.car = null; c.dispose() })
        }
      }
      if (t.car?.model && l) {
        const tr = t.car.model, hold = toWorld(rc.root, this.cradle(rc.rig, tr.wheelPos[0][1], this.vc))
        if (Number.isNaN(t.trail.g.x)) {
          // (first drawn: its other axle a wheelbase behind, along their truck)
          const back = this.va.set(0, 0, 1).applyQuaternion(rc.root.quaternion), L = Math.abs(tr.wheelPos[2][2] - tr.wheelPos[0][2])
          t.trail.start(hold.x + back.x * L, hold.z + back.z * L)
        }
        t.trail.step(hold, l.end, tr, (x, z) => H.physics.surface(x, z, H.map().height(x, z)), dt)
        t.car.pose(P3(t.trail.p), Q4(t.trail.q), l.end === 0 ? t.trail.speed : -t.trail.speed, dt)
        t.car.root.visible = rc.root.visible
        t.car.shadow.visible = rc.root.visible
      }
    }
    for (const [sid, t] of this.theirs) if (!seen.has(sid)) { t.car?.dispose(); this.theirs.delete(sid) }
    for (const sid of this.moving.keys()) if (!S.remotes.has(sid)) this.moving.delete(sid)
  }

  /** Drawn only in view (as the others' cars) — main.ts's cull pass. */
  cull(view: GFX.Frustum, horizon: Parameters<RemoteCar['cull']>[1]): void {
    for (const b of this.bays) if (b.rc) b.rc.cull(view, horizon, !b.covered)
    if (this.own) this.own.rc.cull(view, horizon, true)
    for (const t of this.theirs.values()) t.car?.cull(view, horizon, true)
  }

  /** (the harness) the state of it all */
  get state(): Record<string, unknown> {
    const A = this.anim
    return {
      driving: this.driving, own: this.own ? { id: this.own.id, x: this.own.rc.root.position.x, y: this.own.rc.root.position.y, z: this.own.rc.root.position.z, towed: !!this.own.trail } : null,
      lift: A ? { state: A.state, a: A.a, up: A.up, ext: A.e, wing: A.wing, arm: A.arm, busy: A.busy } : null,
      under: this.under ? { to: this.under.to, end: this.under.end, ext: this.under.ext, wing: this.under.wing } : null,
      load: this.load ? { to: this.load.to, end: this.load.end } : null,
      bays: this.bays.map((b) => ({ shop: b.shop.l.id, x: b.at.x, z: b.at.z, heading: b.at.heading, home: b.at.x === b.home.x && b.at.z === b.home.z, taken: b.taken, drawn: !!b.rc?.model, covered: b.covered })),
      felt: this.felt, held: this.held, lifted: this.lifted, gap: this.gap, theirs: [...this.theirs.entries()].map(([sid, t]) => ({ sid, state: t.anim.state, a: t.anim.a, car: t.carId })),
    }
  }
}

/** The cradle's toes' height over the ground with the lift down (the build's — wrecker.py's log: 0.35 m). */
const CRADLE_Y = 0.35
const smooth = (k: number) => k * k * (3 - 2 * k)
function headingOf(q: GFX.Quaternion): number {
  const f = new GFX.Vector3(0, 0, -1).applyQuaternion(q)
  return Math.atan2(-f.x, -f.z)
}
/** (car space → world) a point, by the body's own pose (the physics step's — the drawn root is a frame's blend) */
function bodyPt(body: RAPIER.RigidBody, v: GFX.Vector3): GFX.Vector3 {
  const t = body.translation(), r = body.rotation()
  return v.applyQuaternion(_bq.set(r.x, r.y, r.z, r.w)).add(_bt.set(t.x, t.y, t.z))
}
const _bq = new GFX.Quaternion(), _bt = new GFX.Vector3()
/** A body's velocity at a point (world). */
function pointVel(body: RAPIER.RigidBody, at: GFX.Vector3): { x: number; y: number; z: number } {
  const v = body.linvel(), w = body.angvel(), c = body.worldCom()
  const rx = at.x - c.x, ry = at.y - c.y, rz = at.z - c.z
  return { x: v.x + w.y * rz - w.z * ry, y: v.y + w.z * rx - w.x * rz, z: v.z + w.x * ry - w.y * rx }
}
const P3 = (v: GFX.Vector3) => [v.x, v.y, v.z]
/** (the car just set down: drawn there from the next frame — main.ts's door is read off the drawn car) */
const later = (f: () => void) => requestAnimationFrame(() => requestAnimationFrame(() => f()))
const Q4 = (q: GFX.Quaternion) => [q.x, q.y, q.z, q.w]
