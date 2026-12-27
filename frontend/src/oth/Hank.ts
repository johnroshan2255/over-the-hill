import * as GFX from './gfx'
import type RAPIER from '@dimforge/rapier3d-compat'
import { carSolid, RemoteCar } from './Vehicle'
import { Character } from './Character'
import { Cap } from './Hat'
import { weaponMaterial } from './Weapons'
import { vehicleDef } from '../gameplay/vehicle/catalogue'
import { LiftAnim, WRECKER } from './Wrecker'
import { driverSpot, SeatMove, type SeatCar, type SeatSpot } from './Seats'
import type { RoadGraph } from './Nav'
import type { MapData } from './MapData'
import type { OthPhysics } from './Physics'
import type { Atmosphere } from './Atmosphere'
import type { TerrainShadow } from './TerrainShadow'
import type { Horizon } from './Horizon'

/**
 * CALL HANK (2026-12-12 — docs/PLAN_hank.md §3; the user: "if no garage is near and we need to repair our car and we
 * don't have a repair kit, we call Hank: he comes with that car [the wrecker] and repairs our car; petrol the same. But
 * it costs the same."). Called from the wheel, Hank — the radio's Hank, the valley's garages his — drives a wrecker out
 * to your car along the GPS's roads, gets out by its door, walks to your bonnet and offers what a garage and a pump would
 * (main.ts's card, at their prices). DONE, or you drive off: he walks back, climbs in and drives home, gone once out of
 * view.
 *
 * THE DRIVE is scripted, never physical: the truck is a drawn car (`RemoteCar` — the wrecker's model, its lift folded,
 * the beacons turning) on the GPS's route from the nearest garage to you, started ~300 m short of you where you can't
 * see it (`START`), steered by pure pursuit with a turning circle (`R_MIN`) — the way home starts with a U-turn by
 * itself —, set on the ground under its four wheels each frame. Solid only while it stands (a kinematic body — a moving
 * one would shove the cars it met). Nothing at all exists while he isn't called: no model, no walker, no body.
 *
 * CO-OP: the caller's game drives him and tells the room (`wire()` → the `hank` message, a few times a second); the
 * others draw that with `HankGhost` — the same truck and walker, eased between what they're told.
 */

/** The speeds (m/s): on a road, off it; the braking; how far behind your car he stops (m); the turning circle (m). */
const V_ROAD = 12, V_OFF = 6, ACC = 3, DEC = 2.6, STOP_GAP = 8.5, R_MIN = 5.5
/** Where he starts along the route short of you (m) — tried further back while that spot is in view. */
const START = [300, 380, 470, 560, 700]
/** THE FIRST GAME'S LESSON (2026-12-25 — launch day's players left while they stood waiting for him; the user: "make Hank
 *  come faster … spawn Hank near, but only for this first helper section"): started this near (m), where it isn't seen —
 *  there in ~4 s —, and at a jog to your bonnet (m/s). Every other call as it was. */
const START_NEAR = [38, 46, 56], JOG = 3.2
/** … FROM THE FRONT (2026-12-27, the user: "make sure Hank comes from the front side, now he comes from the back so the user
 *  won't see him"): down the road ahead of you as you look — started this near on it (m), round a bend or behind trees if one
 *  of these is, else in plain view the last but one off —, stopped this far before you (room for his U-turn home). */
const START_AHEAD = [50, 56, 62, 68, 76], FRONT_GAP = 12.5
/** … and at a lick: there ~5 s from the call (m/s, m/s²). */
const V_LESSON = 18, DEC_LESSON = 5
/** He walks at this (m/s); stands this far before your bonnet (m). */
const WALK = 1.5, BONNET = 1.25
/** He leaves: you're this far from him (m); out of view and this far off, gone (m); never more than this long (s). */
const LEFT_R = 30, GONE_R = 140, LEAVE_MAX = 45
/** His shirt (the jacket's colour) — a workshop GREEN since 2026-12-15 (the user: "change Hank's outfit, give
 *  him a hat and change his shirt colour"; the garage's grey-blue before it, near the companion's blue), apart from
 *  every player's, the companion's and the enemy's — and his CAP: charcoal, an amber peak (Hat.ts). */
export const HANK_JACKET = '#2f7d55'
const HANK_CAP = [0.03, 0.032, 0.04], HANK_PEAK = [0.7, 0.42, 0.08]

export type HankState = 'off' | 'coming' | 'out' | 'walking' | 'ready' | 'working' | 'back' | 'leaving'

export interface HankHost {
  map: () => MapData
  physics: OthPhysics
  atmos: Atmosphere
  shadow: TerrainShadow
  farGrid: GFX.Vector4
  /** the walker's model (the hero's file — its bytes already in) */
  charUrl: string
  graph: () => RoadGraph
  /** where the car he's coming to stands: its middle, heading, half length (null: none) */
  target: () => { x: number; z: number; heading: number; hz: number } | null
  /** where we are (the camera's eye — what counts as seen) */
  eye: () => { x: number; y: number; z: number }
  /** the spot would be seen from the eye now (in the view, near enough) */
  seen: (x: number, y: number, z: number) => boolean
  /** other cars standing about (the companion's, other players' in co-op): the truck stops short of one across its
   *  last stretch, never through it — middles and a reach each */
  others?: () => { x: number; z: number; r: number }[]
}

/** A wrecker and Hank, drawn — ours (`Hank`) or another player's (`HankGhost`). */
class HankDraw {
  readonly group = new GFX.Group()
  rc: RemoteCar | null = null
  walker: Character | null = null
  protected anim: LiftAnim | null = null
  protected solidBody: RAPIER.RigidBody | null = null
  /** the truck's place (x z), heading, speed */
  x = 0; z = 0; h = 0; v = 0
  /** Hank on foot (x z heading) — drawn while `afoot` */
  wx = 0; wz = 0; wh = 0; ws = 0
  afoot = false
  working = false
  protected move: SeatMove | null = null
  protected spot: SeatSpot | null = null
  private readonly p = [0, 0, 0]
  private readonly q = [0, 0, 0, 1]
  private readonly e = new GFX.Euler()
  private readonly qq = new GFX.Quaternion()
  protected seatedIn = false
  /** his cap (Hat.ts), on his head bone each frame */
  protected cap: Cap | null = null
  private loading = false
  constructor(protected readonly H: Omit<HankHost, 'graph' | 'target' | 'seen' | 'eye'>) {}

  get loaded(): boolean { return !!this.rc?.model && !!this.walker?.loaded }
  /** The truck's model and Hank's walker fetched (the first call — the wrecker's model is the garages' own, already in
   *  once one was near; the walker's file the hero's). */
  protected make(): void {
    if (this.rc || this.loading) return
    this.loading = true
    const H = this.H, rc = new RemoteCar(H.map(), H.atmos, H.shadow, H.farGrid), w = new Character(H.map(), H.physics, H.atmos, H.shadow, H.farGrid)
    this.rc = rc; this.walker = w
    void Promise.all([rc.setCar(WRECKER, vehicleDef(WRECKER).stock.paint), w.load(H.charUrl)]).then(() => {
      if (this.rc !== rc) { rc.dispose(); return }
      this.group.add(rc.root, rc.shadow, w.root, w.shadowMesh)
      w.tint(HANK_JACKET)
      w.hide()
      this.cap = new Cap(weaponMaterial(H.atmos, H.shadow, H.farGrid), HANK_CAP, HANK_PEAK)
      this.group.add(this.cap.mesh)
      rc.lit = true
      const l = rc.model!.rig.find((r) => r.name === 'wr_lift')
      this.anim = new LiftAnim(typeof l?.ex.deploy === 'number' ? l.ex.deploy : 1.7022)
      this.spot = driverSpot(rc.model!)
      this.loading = false
    }).catch((err) => { console.warn('Hank', err); this.loading = false; this.drop() })
  }
  /** Everything gone: the model, the walker, the body. */
  drop(): void {
    this.move?.cancel(); this.move = null
    this.unsolid()
    if (this.rc) { this.rc.dispose(); this.rc = null }
    if (this.walker) { this.walker.hide(); this.walker.root.removeFromParent(); this.walker.shadowMesh.removeFromParent(); this.walker = null }
    if (this.cap) { (this.cap.mesh.material as GFX.Material).dispose(); this.cap.dispose(); this.cap = null }
    this.anim = null; this.spot = null; this.afoot = false; this.working = false; this.seatedIn = false; this.loading = false
  }

  /** The truck stood at (x z h) on the ground under its wheels, its lift folded, the beacons turning. */
  protected poseTruck(dt: number): void {
    const rc = this.rc, tr = rc?.model
    if (!rc || !tr) return
    const map = this.H.map(), P = this.H.physics, cs = Math.cos(this.h), sn = Math.sin(this.h), w = tr.wheelPos
    // (out of view — not drawn last frame and 120 m+ off: the ground's height under each wheel, no physics ray — four
    //  rays a frame were most of his cost on the way, 2026-12-12; a bridge's deck only matters where he can be seen)
    const exact = rc.root.visible || this.eyeD < 120
    let y0 = 0, y1 = 0, y2 = 0, y3 = 0
    for (let k = 0; k < 4; k++) {
      const wx = this.x + w[k][0] * cs + w[k][2] * sn, wz = this.z - w[k][0] * sn + w[k][2] * cs
      const y = exact ? P.surface(wx, wz, map.height(wx, wz)) : map.height(wx, wz)
      if (k === 0) y0 = y; else if (k === 1) y1 = y; else if (k === 2) y2 = y; else y3 = y
    }
    const L = Math.abs(w[2][2] - w[0][2]) || 3.5, T = Math.abs(w[1][0] - w[0][0]) || 1.7
    this.e.set(Math.atan2((y0 + y1) / 2 - (y2 + y3) / 2, L), this.h, -Math.atan2((y0 + y2) / 2 - (y1 + y3) / 2, T), 'YXZ')
    this.qq.setFromEuler(this.e)
    this.p[0] = this.x; this.p[1] = (y0 + y1 + y2 + y3) / 4; this.p[2] = this.z
    this.q[0] = this.qq.x; this.q[1] = this.qq.y; this.q[2] = this.qq.z; this.q[3] = this.qq.w
    // (out of view: its place only — the cull asks where it is; the wheels, rain, lamps and the lift's parts when seen)
    if (!exact) { rc.root.position.set(this.p[0], this.p[1], this.p[2]); rc.root.quaternion.copy(this.qq); return }
    rc.pose(this.p, this.q, this.v, dt)
    if (this.anim && rc.rig) { this.anim.spin += dt * 7; this.anim.apply(rc.rig) }
  }
  protected seatCar(): SeatCar | null {
    const rc = this.rc
    return rc ? { root: rc.root, setDoor: (k, v) => rc.setDoor(k, v) } : null
  }
  /** Hank at the wheel (his hands on its rim). */
  protected sitDriver(): void {
    const w = this.walker, rc = this.rc
    if (!w?.loaded || !rc) return
    const pl = rc.driverPlace()
    if (pl) { w.sitIn(rc.root, pl.hips, pl.hands); this.seatedIn = true }
  }
  /** Out by the driver's door: the clip, then `then` where he stands. */
  protected climbOut(then: (at: { x: number; z: number; heading: number }) => void): void {
    const car = this.seatCar(), w = this.walker
    if (!car || !w || !this.spot) return
    this.seatedIn = false
    const map = this.H.map(), P = this.H.physics
    this.move = new SeatMove(w, car, this.spot, 'exit', (x, z, above) => P.surface(x, z, map.height(x, z), above), (at) => { this.move = null; this.afoot = true; const a = at ?? { x: this.x, z: this.z, heading: this.h }; this.wx = a.x; this.wz = a.z; this.wh = a.heading; then(a) })
  }
  /** In by the driver's door (from where he stands): the clip, then at the wheel. */
  protected climbIn(then: () => void): void {
    const car = this.seatCar(), w = this.walker
    if (!car || !w || !this.spot) { then(); return }
    this.afoot = false
    const map = this.H.map(), P = this.H.physics
    this.move = new SeatMove(w, car, this.spot, 'enter', (x, z, above) => P.surface(x, z, map.height(x, z), above), () => { this.move = null; this.sitDriver(); then() })
  }
  /** Where he stands to climb in (world x z) — the clip's start. */
  protected doorAt(): { x: number; z: number } | null {
    const rc = this.rc, d = rc?.driverSeat
    if (!rc || !d) return null
    const v = d.door.clone().applyQuaternion(rc.root.quaternion).add(rc.root.position)
    return { x: v.x, z: v.z }
  }
  /** Hank drawn: at the wheel (posed after the truck), climbing, or on foot (walking, standing, at work). */
  protected poseWalker(dt: number): void {
    const w = this.walker
    if (!w?.loaded) return
    if (this.move) { if (this.move.age > 6) this.move.end(); this.move?.step(); w.update(dt); this.cap?.follow(w); return }
    // (at the wheel: posed only while he can be seen — cull() shows him within 60 m of the eye with the truck drawn;
    //  the truck's whole tree and his skeleton a frame otherwise, for nothing)
    if (this.seatedIn) { if (w.seated && this.rc && w.root.visible) { this.rc.root.updateMatrixWorld(true); w.update(dt) } this.cap?.follow(w); return }
    if (!this.afoot) { this.cap?.follow(w); return }
    const map = this.H.map(), y = this.H.physics.surface(this.wx, this.wz, map.height(this.wx, this.wz))
    if (this.working) {
      // (at the bonnet: bent to the engine, again and again)
      if (w.playing !== 'pickup') { w.stage(this.wx, y, this.wz, this.wh); w.play('pickup', { fade: 0.25, rate: 0.8, restart: true }) }
      else if (w.progress >= 0.98) w.play('pickup', { fade: 0.1, rate: 0.8, restart: true })
    } else w.puppet(this.wx, y, this.wz, this.wh, this.ws, dt)
    w.update(dt)
    this.cap?.follow(w)
  }
  protected solid(): void {
    const rc = this.rc, shape = rc?.shape
    if (this.solidBody || !rc || !shape) return
    const pw = this.H.physics.pw, R = pw.R, p = rc.root.position, q = rc.root.quaternion
    const body = pw.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }))
    for (const d of carSolid(R, shape)) pw.world.createCollider(d, body)
    this.solidBody = body
  }
  protected unsolid(): void {
    if (this.solidBody) this.H.physics.pw.world.removeRigidBody(this.solidBody)
    this.solidBody = null
  }
  /** (the last cull's) the truck's distance from the eye */
  protected eyeD = 0
  cull(view: GFX.Frustum, horizon: Horizon, eye: GFX.Vector3): void {
    const rc = this.rc, w = this.walker
    if (rc) { const d = (this.eyeD = eye.distanceTo(rc.root.position)); rc.near = d < 25; rc.close = d < 7; rc.cull(view, horizon, !!rc.model) }
    if (w?.loaded && w.visible) {
      w.cull(view, horizon)
      // (at the wheel: drawn with the truck, not past 60 m — a few pixels behind its glass)
      if (this.seatedIn && rc) w.root.visible = w.shadowMesh.visible = rc.root.visible && eye.distanceTo(rc.root.position) < 60
    }
  }
}

/** OURS: called, he comes, offers, works, leaves (main.ts asks and pays — its card). */
export class Hank extends HankDraw {
  state: HankState = 'off'
  /** the route he drives (x z pairs) and its cumulative metres; how far along it he is */
  private path: Float32Array | null = null
  private cum: Float32Array | null = null
  private seg = 0
  private s = 0
  private off: Uint8Array | null = null
  private t = 0
  private recheck = 0
  /** (the harness) where he started, how far it was */
  from: { x: number; z: number; d: number } | null = null
  /** (the harness) game seconds since he was called */
  age = 0
  /** where he stands at the bonnet, facing it */
  private work = { x: 0, z: 0, h: 0 }
  /** how fast he walks up to your bonnet (the lesson's: a jog) */
  private pace = WALK
  /** how far from your car he stops (m) */
  private gap = STOP_GAP
  constructor(private readonly host: HankHost) { super(host) }

  get active(): boolean { return this.state !== 'off' }
  /** On his way: seconds till he's there (by the route left at his pace). */
  get eta(): number {
    if (this.state !== 'coming' || !this.cum) return 0
    return Math.max(0, (this.cum[this.cum.length - 1] - this.gap - this.s) / (this.gap === FRONT_GAP ? V_LESSON : V_ROAD)) + 2
  }
  /** At your bonnet, waiting for your word. */
  get ready(): boolean { return this.state === 'ready' }

  /** CALLED: the route from (gx gz) — the garage he comes from — to the car; started where it can't be seen. False: no
   *  way there (nothing done). */
  call(gx: number, gz: number, near = false): boolean {
    const t = this.host.target()
    if (!t || this.active) return false
    let r = this.host.graph().route(gx, gz, t.x, t.z, this.host.map())
    let n = r.pts.length / 2, L = r.length
    if (n < 2 || !Number.isFinite(L) || L < 20) return false
    this.setPath(r.pts, r.off)
    // (his start: ~300 m short of you along it, further back while it's in view — never past the garage)
    let s = 0
    const hidden = (starts: number[]): boolean => {
      for (const back of starts) {
        s = Math.max(0, L - back)
        const [x, z] = this.at(s), y = this.host.map().height(x, z) + 1.5
        if (!this.host.seen(x, y, z)) return true
      }
      return false
    }
    this.seg = 0
    this.gap = STOP_GAP
    // (the lesson's: down the road before you, if there's one)
    const front = near ? this.ahead(t) : null
    if (front) {
      r = front; n = r.pts.length / 2; L = r.length
      this.setPath(r.pts, r.off)
      this.gap = FRONT_GAP
      if (!hidden(START_AHEAD)) s = Math.max(0, L - START_AHEAD[START_AHEAD.length - 2])
    } else if (!hidden(near ? START_NEAR : START) && near) {
      // (the lesson's: the garage's road is before you — up the road behind you instead)
      const e = this.host.eye(), d = Math.hypot(t.x - e.x, t.z - e.z) || 1
      const r2 = this.host.graph().route(t.x - (t.x - e.x) / d * 130, t.z - (t.z - e.z) / d * 130, t.x, t.z, this.host.map())
      if (r2.pts.length >= 4 && Number.isFinite(r2.length) && r2.length > 50) {
        const was = { r, n, L, s }
        r = r2; n = r.pts.length / 2; L = r.length
        this.setPath(r.pts, r.off)
        if (!hidden(START_NEAR)) { ({ r, n, L, s } = was); this.setPath(r.pts, r.off) }
      }
    }
    this.pace = near ? JOG : WALK
    // (his segment found from the start — project() looks only round the last one: from 0 he was put back by the garage)
    this.s = s; this.seg = 0
    while (this.seg < this.cum!.length - 2 && this.cum![this.seg + 1] < s) this.seg++
    this.age = 0
    const [x, z] = this.at(s), [ax, az] = this.at(Math.min(L, s + 6))
    this.x = x; this.z = z; this.h = Math.atan2(-(ax - x), -(az - z)); this.v = front ? V_LESSON * 0.85 : V_ROAD * 0.7
    this.from = { x, z, d: L - s }
    this.state = 'coming'; this.t = 0; this.recheck = 2
    this.make()
    return true
  }
  /** A way to the car that comes in from AHEAD, as the player looks (the camera to the car): from a point on up the view, or
   *  to a side of it: the one whose last 25 and 60 m
   *  lie the most before the car (a bend in the road: as far round to the front as there is). None: null. */
  private ahead(t: { x: number; z: number }): ReturnType<ReturnType<HankHost['graph']>['route']> | null {
    const e = this.host.eye(), a0 = Math.atan2(t.x - e.x, t.z - e.z)
    let best: ReturnType<ReturnType<HankHost['graph']>['route']> | null = null, bs = 0.3
    for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) for (const far of [130, 90]) {
      const r = this.host.graph().route(t.x + Math.sin(a0 + turn) * far, t.z + Math.cos(a0 + turn) * far, t.x, t.z, this.host.map())
      if (r.pts.length < 4 || !Number.isFinite(r.length) || r.length < 60 || r.length > 320) continue
      this.setPath(r.pts, r.off)
      const before = (back: number) => { this.seg = 0; const [x, z] = this.at(Math.max(0, r.length - back)), d = Math.hypot(x - t.x, z - t.z) || 1; return ((x - t.x) * Math.sin(a0) + (z - t.z) * Math.cos(a0)) / d }
      const front = Math.min(before(25), before(56))
      this.seg = 0
      if (front > 0.85) return r
      if (front > bs) { bs = front; best = r }
    }
    return best
  }
  /** (the lesson is about to call him) his truck's model and walker fetched ahead — he's there the sooner. */
  prepare(): void { this.make() }
  /** Sent away (the wheel's "Hank: go home", DONE on his card, you drove off): back in and home. */
  dismiss(): void {
    if (this.state === 'off' || this.state === 'leaving' || this.state === 'back') return
    if (this.state === 'coming' || !this.afoot) { this.goHome(); return }
    this.working = false
    this.state = 'back'; this.t = 0
  }
  /** Gone at once (the tow's fade, a new game, the harness). */
  reset(): void {
    this.state = 'off'; this.path = null; this.cum = null; this.off = null; this.from = null
    this.drop()
  }
  /** At work (main.ts: a repair, the tank filled) till `endWork` — main's clock ends it, the same that pays. */
  startWork(): void {
    if (this.state !== 'ready') return
    this.state = 'working'; this.working = true; this.t = 0
  }
  endWork(): void {
    if (this.state !== 'working') return
    this.state = 'ready'; this.working = false; this.t = 0
  }

  private setPath(pts: ArrayLike<number>, off: ArrayLike<number>): void {
    const n = pts.length / 2
    this.path = Float32Array.from(pts)
    this.off = Uint8Array.from(off)
    this.cum = new Float32Array(n)
    for (let i = 1; i < n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1])
  }
  /** The point `s` m along the path. */
  private at(s: number): [number, number] {
    const P = this.path!, C = this.cum!, n = C.length
    let i = Math.min(this.seg, n - 2)
    while (i > 0 && C[i] > s) i--
    while (i < n - 2 && C[i + 1] < s) i++
    const L = C[i + 1] - C[i], f = L > 0 ? Math.max(0, Math.min(1, (s - C[i]) / L)) : 0
    return [P[2 * i] + (P[2 * i + 2] - P[2 * i]) * f, P[2 * i + 1] + (P[2 * i + 3] - P[2 * i + 1]) * f]
  }
  /** Where he is along the path (the nearest point a few segments round the last). */
  /** (harnesses) the point `back` metres before his route's end, and the way along it there */
  along(back: number): { x: number; z: number; h: number } | null {
    if (!this.cum) return null
    const L = this.cum[this.cum.length - 1], [x, z] = this.at(Math.max(0, L - back)), [x1, z1] = this.at(Math.max(0, L - back + 2))
    return { x, z, h: Math.atan2(-(x1 - x), -(z1 - z)) }
  }
  private blockT = 0
  private block = Infinity
  /** Where on the path (its length from the start) the first other car across it stands, less the room to stop. */
  private blockAt(L: number): number {
    const os = this.host.others?.()
    if (!os || !os.length || !this.path || !this.cum) return Infinity
    const P = this.path, C = this.cum, from = Math.max(this.s, L - 60)
    let best = Infinity
    for (const o of os) {
      for (let i = Math.max(0, this.seg); i < C.length - 1; i++) {
        if (C[i + 1] < from) continue
        const ax = P[2 * i], az = P[2 * i + 1], dx = P[2 * i + 2] - ax, dz = P[2 * i + 3] - az, L2 = dx * dx + dz * dz
        const t = L2 > 0 ? Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / L2)) : 0
        if (Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) > o.r + 1.6) continue
        const at = C[i] + (C[i + 1] - C[i]) * t
        if (at > this.s) { best = Math.min(best, at - o.r - 3.6); break }
      }
    }
    return Math.max(this.s, best)
  }
  private project(): void {
    const P = this.path!, C = this.cum!, n = C.length
    let best = 1e18, bs = this.seg, bt = 0
    for (let i = Math.max(0, this.seg - 2); i < Math.min(n - 1, this.seg + 12); i++) {
      const ax = P[2 * i], az = P[2 * i + 1], dx = P[2 * i + 2] - ax, dz = P[2 * i + 3] - az, L2 = dx * dx + dz * dz
      const t = L2 > 0 ? Math.max(0, Math.min(1, ((this.x - ax) * dx + (this.z - az) * dz) / L2)) : 0
      const d = (ax + dx * t - this.x) ** 2 + (az + dz * t - this.z) ** 2
      if (d < best) { best = d; bs = i; bt = t }
    }
    this.seg = bs
    this.s = C[bs] + (C[bs + 1] - C[bs]) * bt
  }
  /** One step of the drive: toward the point ahead on the path, turning no tighter than R_MIN, at the pace the path and
   *  what's left of it allow. True: at its end. */
  private drive(dt: number, stopAt: number): boolean {
    if (!this.path || !this.cum) return true
    this.project()
    const left = stopAt - this.s
    const quick = this.gap === FRONT_GAP && this.state === 'coming', dec = quick ? DEC_LESSON : DEC
    const vmax = this.off![Math.min(this.seg, this.off!.length - 1)] ? V_OFF : quick ? V_LESSON : V_ROAD
    const want = Math.max(0, Math.min(vmax, Math.sqrt(Math.max(0, 2 * dec * left))))
    this.v = this.v < want ? Math.min(want, this.v + ACC * dt) : Math.max(want, this.v - dec * 2 * dt)
    if (left < 0.4 && this.v < 0.3) { this.v = 0; return true }
    const look = Math.max(5, this.v * 0.9), [tx, tz] = this.at(Math.min(this.cum[this.cum.length - 1], this.s + look))
    const hw = Math.atan2(-(tx - this.x), -(tz - this.z))
    const dh = Math.atan2(Math.sin(hw - this.h), Math.cos(hw - this.h)), most = (Math.max(1.5, this.v) / R_MIN) * dt
    this.h += Math.max(-most, Math.min(most, dh))
    // (pointed well off the way — the start of the U-turn home: slower, round it)
    const slow = Math.abs(dh) > 1 ? Math.min(this.v, 4) : this.v
    this.v = slow
    this.x -= Math.sin(this.h) * this.v * dt
    this.z -= Math.cos(this.h) * this.v * dt
    return false
  }
  private goHome(): void {
    // (home the way he came: the route so far, backwards from where he is — the U-turn the pursuit's own)
    if (this.path && this.cum) {
      const n = this.cum.length, pts: number[] = [], off: number[] = []
      for (let i = Math.min(n - 1, this.seg + 1); i >= 0; i--) { pts.push(this.path[2 * i], this.path[2 * i + 1]); if (i > 0) off.push(this.off![i - 1]) }
      if (pts.length >= 4) { this.setPath(pts, off); this.seg = 0; this.s = 0 }
    }
    this.unsolid()
    this.state = 'leaving'; this.t = 0
  }

  /** Each frame: drive, climb out, walk, wait, work, walk back, drive home. */
  update(dt: number): void {
    if (this.state === 'off') return
    if (!this.loaded) { if (!this.rc) this.make(); return }
    const tgt = this.host.target()
    this.t += dt
    this.age += dt
    switch (this.state) {
      case 'coming': {
        if (!this.seatedIn && !this.move) this.sitDriver()
        // (the car moved on — the route to where it is now, from where he is)
        if ((this.recheck -= dt) <= 0 && tgt && this.cum) {
          this.recheck = 2
          const [ex, ez] = this.at(this.cum[this.cum.length - 1])
          if (Math.hypot(ex - tgt.x, ez - tgt.z) > 25) {
            const r = this.host.graph().route(this.x, this.z, tgt.x, tgt.z, this.host.map())
            if (r.pts.length >= 4) { this.setPath(r.pts, r.off); this.seg = 0; this.s = 0 }
          }
        }
        // (stopped short of the car — the gap measured to it, not the route's end: it may be off the road)
        const L = this.cum![this.cum!.length - 1]
        let stopAt = L - this.gap
        // (another car on the way in — the companion's parked behind ours, a friend's: short of it, its reach and the
        //  truck's half length off; looked for twice a second, over the last 60 m)
        if ((this.blockT -= dt) <= 0) { this.blockT = 0.5; this.block = this.blockAt(L) }
        stopAt = Math.min(stopAt, this.block)
        if (tgt) { const d = Math.hypot(tgt.x - this.x, tgt.z - this.z); if (d < this.gap + 4) stopAt = Math.min(stopAt, this.s + Math.max(0, d - this.gap)) }
        if (this.drive(dt, stopAt)) {
          this.v = 0
          this.poseTruck(dt)
          this.solid()
          this.state = 'out'
          this.climbOut(() => { this.state = 'walking'; this.t = 0 })
        }
        break
      }
      case 'walking': case 'back': {
        let gx: number, gz: number
        if (this.state === 'walking') {
          if (!tgt) { this.dismiss(); break }
          // (before the bonnet, a little to the truck's side, facing it)
          const fx = -Math.sin(tgt.heading), fz = -Math.cos(tgt.heading), side = ((this.x - tgt.x) * fz - (this.z - tgt.z) * fx) >= 0 ? 1 : -1
          gx = tgt.x + fx * (tgt.hz + BONNET) + fz * side * 0.6; gz = tgt.z + fz * (tgt.hz + BONNET) - fx * side * 0.6
          // (come from the front — the lesson: by the left front wheel, where the car doesn't hide him from the camera behind it)
          if (this.gap === FRONT_GAP) { gx = tgt.x + fx * (tgt.hz - 0.5) + fz * 2.1; gz = tgt.z + fz * (tgt.hz - 0.5) - fx * 2.1 }
          this.work = { x: gx, z: gz, h: Math.atan2(-(tgt.x - gx), -(tgt.z - gz)) }
        } else { const d = this.doorAt(); if (!d) { this.goHome(); break } gx = d.x; gz = d.z }
        const dx = gx - this.wx, dz = gz - this.wz, d = Math.hypot(dx, dz)
        if (d < 0.25 || this.t > 25) {
          this.ws = 0
          if (this.state === 'walking') { this.wx = gx; this.wz = gz; this.wh = this.work.h; this.state = 'ready'; this.t = 0 }
          else { this.state = 'out'; this.climbIn(() => this.goHome()) }
          break
        }
        const sp = Math.min(this.state === 'walking' ? this.pace : WALK, d * 2)
        this.wx += (dx / d) * sp * dt; this.wz += (dz / d) * sp * dt
        this.wh = Math.atan2(-dx, -dz); this.ws = sp
        break
      }
      case 'ready': case 'working': {
        this.ws = 0
        // (you drove off, or walked away — he goes)
        if (!tgt || Math.hypot(tgt.x - this.wx, tgt.z - this.wz) > LEFT_R) this.dismiss()
        break
      }
      case 'leaving': {
        if (!this.seatedIn && !this.move) this.sitDriver()
        this.drive(dt, Infinity)
        const e = this.host.eye(), far = Math.hypot(e.x - this.x, e.z - this.z)
        if ((far > GONE_R && !this.host.seen(this.x, this.host.map().height(this.x, this.z) + 1.5, this.z)) || this.t > LEAVE_MAX || (this.cum && this.s >= this.cum[this.cum.length - 1] - 1)) { this.reset(); return }
        break
      }
    }
    if (this.state === 'coming' || this.state === 'leaving') this.poseTruck(dt)
    this.poseWalker(dt)
  }

  /** (co-op) what the others are told: 0 gone; 1 in the cab; 2 on foot; 3 at work — the truck's place, heading and
   *  speed, Hank's on foot. */
  wire(): { state: number; x: number; z: number; h: number; v: number; wx: number; wz: number; wh: number } {
    const st = this.state === 'off' || !this.loaded ? 0 : this.working ? 3 : this.afoot || this.move ? 2 : 1
    return { state: st, x: this.x, z: this.z, h: this.h, v: this.v, wx: this.wx, wz: this.wz, wh: this.wh }
  }
  /** (the harness) */
  get info(): Record<string, unknown> {
    return { age: +this.age.toFixed(1), state: this.state, x: +this.x.toFixed(1), z: +this.z.toFixed(1), v: +this.v.toFixed(2), afoot: this.afoot, wx: +this.wx.toFixed(2), wz: +this.wz.toFixed(2), wh: +this.wh.toFixed(2), working: this.working, h: +this.h.toFixed(2), loaded: this.loaded, eta: Math.round(this.eta), from: this.from, left: this.cum ? +(this.cum[this.cum.length - 1] - this.s).toFixed(1) : null, solid: !!this.solidBody, seated: this.seatedIn, drawn: !!this.rc?.root.visible }
  }
}

/** ANOTHER PLAYER'S HANK (co-op): their truck and walker as told (`hank` events), eased between what's heard. */
export class HankGhost extends HankDraw {
  private told = { state: 0, x: 0, z: 0, h: 0, v: 0, wx: 0, wz: 0, wh: 0, t: 0 }
  private first = true
  private was = 0
  constructor(H: Omit<HankHost, 'graph' | 'target' | 'seen' | 'eye'>) { super(H) }
  /** What their game said. */
  tell(s: { state: number; x: number; z: number; h: number; v: number; wx: number; wz: number; wh: number }): void {
    this.told = { ...s, t: performance.now() }
    if (s.state === 0) { this.drop(); this.first = true; this.was = 0; return }
    this.make()
  }
  get gone(): boolean { return this.told.state === 0 && !this.rc }
  update(dt: number): void {
    const s = this.told
    if (!s.state || !this.loaded) return
    const age = Math.min(1, (performance.now() - s.t) / 1000)
    // (the truck: toward where it is by now at the speed told — snapped the first time)
    const tx = s.x - Math.sin(s.h) * s.v * age, tz = s.z - Math.cos(s.h) * s.v * age
    if (this.first) { this.x = tx; this.z = tz; this.h = s.h; this.first = false }
    const k = 1 - Math.exp(-dt * 10)
    this.x += (tx - this.x) * k; this.z += (tz - this.z) * k
    this.h += Math.atan2(Math.sin(s.h - this.h), Math.cos(s.h - this.h)) * k
    this.v = s.v
    this.poseTruck(dt)
    if (this.v < 0.2) this.solid(); else this.unsolid()
    // (Hank: in the cab, out by its door, on foot, at work)
    const st = s.state
    if (st !== this.was && !this.move) {
      if (st === 1 && this.was >= 2) this.climbIn(() => {})
      else if (st >= 2 && this.was <= 1 && this.was !== 0) this.climbOut(() => {})
      else if (st >= 2) { this.afoot = true; this.seatedIn = false; this.wx = s.wx; this.wz = s.wz }
      else if (st === 1) this.sitDriver()
      this.was = st
    }
    if (this.afoot && !this.move) {
      const dx = s.wx - this.wx, dz = s.wz - this.wz, d = Math.hypot(dx, dz)
      this.ws = d > 0.05 ? Math.min(WALK, d * 3) : 0
      this.wx += dx * k; this.wz += dz * k
      this.wh = d > 0.2 ? Math.atan2(-dx, -dz) : s.wh
      this.working = st === 3
    }
    this.poseWalker(dt)
  }
  /** Gone (they left the room). */
  remove(): void { this.drop(); this.group.removeFromParent() }
}
