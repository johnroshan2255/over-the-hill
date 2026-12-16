import * as GFX from './gfx'
import { Character } from './Character'
import { Cap } from './Hat'
import { weaponMaterial } from './Weapons'
import { PilotFlight } from './PilotFlight'
import { STRIPS, stripFrame, type Strip } from './stripDefs'
import { SeatMove, sitAt, type SeatCar, type SeatSpot } from './Seats'
import type { PlaneCopy } from './Plane'
import type { MapData } from './MapData'
import type { OthPhysics } from './Physics'
import type { Atmosphere } from './Atmosphere'
import type { TerrainShadow } from './TerrainShadow'
import { TAXI, type TaxiWire } from '../net/wire'

/**
 * THE HIRED PILOT (docs/PLAN_pilot.md — 2026-12-15; the user: "a pilot … sitting on a proper chair at the plane's
 * place; when we reach near him it will show a talk option; we can hire him with 300, he will fly us; while flying we
 * can jump if we have a parachute, or ask the pilot to stop — he will properly land at the nearest proper landing
 * place without crashing; from there we can talk with him again … once we move 500 m away the pilot and plane
 * disappear and go to their place").
 *
 * HIS PLACE: the home strip's yard side (Stillwater Field) — a camp chair, him in it (the benches' sitting pose), a cap
 * (Hat.ts), his own Kestrel stood beside him (what another player's plane is drawn with: `Plane.copy`). HIRED (main.ts:
 * TALK, the card, the 300 ◆): he is at its controls, you in the right seat — and the flight is PilotFlight's, on rails.
 * LANDED: he climbs out and stands by his door; talked to again there, he flies again. `home()` (main.ts: everyone
 * 500 m off, nobody aboard): plane and pilot are back at his place.
 *
 * CO-OP (the wire's `taxi` — docs/MULTIPLAYER.md §19): the room has ONE pilot. Whoever hires him KEEPS the plane — their
 * game flies it (`keeper`) and tells it (`wire()`); every other game draws it from what is told (`net()`: eased to
 * where it is told to be, run on along its course between tellings) and can fly it on from there if its keeper goes
 * (`takeOver`). Hired, he waits PILOT_BOARD s at the controls for the others to climb in (`boarding`).
 *
 * THE COST: nothing till you are within 1.5 km of his plane or 150 m of him — then one plane's draws, one walker's,
 * a chair's and a cap's; his skeleton posed only while he is drawn; the flight a few lines a frame while it flies.
 */
export const PILOT_FEE = 300
/** everyone this far (m) from the plane, nobody aboard: it and he are gone home */
export const PILOT_GONE = 500
/** the seat host's number, for main.ts's `passenger` and the wire's `seat` (no player's — the server's `TAXI`) */
export const PILOT_SID = TAXI
/** CO-OP: he waits this long (s) for the others to climb in once hired */
export const PILOT_BOARD = 12
const JACKET = '#8a6a3c', CAP = [0.02, 0.035, 0.09], PEAK = [0.62, 0.5, 0.16]
const SEE_PLANE = 1500, SEE_MAN = 150

export interface PilotHooks {
  map: () => MapData; physics: OthPhysics; atmos: Atmosphere; shadow: TerrainShadow; farGrid: GFX.Vector4
  urls: { char: string; rest: string; plane: string }
  /** a Kestrel's copy (null: the model isn't in yet), its seats, its pilot's */
  copy: () => PlaneCopy | null; seats: () => SeatSpot[]; pilotSpot: () => SeatSpot
  half: { x: number; z: number }; roof: number
  /** a Kestrel stood on level ground: its root over the ground, its nose up (rad) */
  rest: () => { gear: number; pitch: number } | null
  /** the home strip's yard: metres along the strip, and the side it lies (±1) */
  yard: (s: Strip) => { along: number; side: number }
}
/** in his chair · hired, at the controls, waiting for his passengers · on his way · landed, stood by his door */
export type PilotState = 'chair' | 'boarding' | 'flying' | 'stood'
const STATES: PilotState[] = ['chair', 'boarding', 'flying', 'stood']

let chairGeo: GFX.BufferGeometry | null = null
/** A CAMP CHAIR (its own space: the seat's middle over the origin, facing +z; the seat's top 0.45 m up): timber legs and
 *  frame, a canvas seat and back — boxes wound outward, no two faces in one plane. */
function chairGeometry(): GFX.BufferGeometry {
  if (chairGeo) return chairGeo
  const pos: number[] = [], nor: number[] = [], col: number[] = []
  const box = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, c: number[]) => {
    const faces: [number[], number[]][] = [[[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0]], [[0, -1, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 0]], [[0, 0, -1], [1, 0, 0]]]
    const H = [hx, hy, hz], C = [cx, cy, cz]
    for (const [n, u] of faces) {
      const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
      const corner = (su: number, sv: number) => [0, 1, 2].map((k) => C[k] + n[k] * H[k] + su * u[k] * H[k] + sv * v[k] * H[k])
      const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...q[i]); nor.push(...n); col.push(c[0] * (n[1] > 0 ? 1 : 0.8), c[1] * (n[1] > 0 ? 1 : 0.8), c[2] * (n[1] > 0 ? 1 : 0.8)) }
    }
  }
  const WOOD = [0.3, 0.19, 0.1], CANVAS = [0.16, 0.24, 0.17]
  box(0, 0.425, 0, 0.23, 0.025, 0.21, CANVAS)                                   // the seat
  box(0, 0.74, -0.215, 0.225, 0.2, 0.014, CANVAS)                               // the back's canvas
  for (const sx of [-1, 1]) {
    box(sx * 0.2, 0.199, 0.17, 0.018, 0.199, 0.018, WOOD)                       // a front leg
    box(sx * 0.2, 0.48, -0.19, 0.019, 0.48, 0.019, WOOD)                        // a back leg, up to the back's top
    box(sx * 0.212, 0.61, -0.02, 0.016, 0.014, 0.17, WOOD)                      // an arm
  }
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new GFX.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new GFX.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new GFX.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2))
  g.computeBoundingSphere()
  return (chairGeo = g)
}

const E = new GFX.Euler(0, 0, 0, 'YXZ')
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export class Pilot {
  readonly group = new GFX.Group()
  readonly flight: PilotFlight
  state: PilotState = 'chair'
  readonly home = STRIPS[0]
  /** OURS TO FLY (solo: always; co-op: we hired him, or its keeper left) — else drawn from what is told (`net`) */
  keeper = true
  /** asked to land (the card's word) */
  asked = false
  /** boarding: seconds till he leaves */
  wait = 0
  private plane: PlaneCopy | null = null
  private walker: Character | null = null
  private cap: Cap | null = null
  private chair: GFX.Mesh | null = null
  private loading = false
  private move: SeatMove | null = null
  /** at the controls */
  private seated = false
  /** stood by his door after a landing (world, the walker's heading) */
  private stoodAt: { x: number; z: number; h: number } | null = null
  /** his chair: its place, the way it faces ((sin, cos)) */
  private chairAt: { x: number; z: number; a: number } | null = null
  /** where his plane stands at home: the strip's frame */
  private homeAt: { x: number; z: number; course: number } | null = null
  private restSet = false
  /** (not ours) as last told, and when */
  private told: TaxiWire | null = null
  private toldAt = 0
  constructor(private readonly H: PilotHooks) { this.flight = new PilotFlight(H.map(), undefined, H.map().play - 340); this.places(); this.flight.park(this.homeAt!.x, this.homeAt!.z, this.homeAt!.course) }

  get loaded(): boolean { return !!this.plane && !!this.walker?.loaded }
  /** His plane as something to sit in (main.ts's passenger, Remotes' seats) — null till it's made. */
  get host(): { car: SeatCar; seats: SeatSpot[]; speed: number; id: string; half: { x: number; z: number }; roof: number } | null {
    const p = this.plane
    return p ? { car: { root: p.root, setDoor: p.setDoor }, seats: this.H.seats(), speed: this.flight.v, id: 'kestrel', half: this.H.half, roof: this.H.roof } : null
  }
  /** Where he is to be talked to (the chair, or stood by his plane) — null: at the controls, or not there. */
  get talkAt(): { x: number; z: number } | null {
    if (!this.loaded || this.move) return null
    if (this.state === 'chair') return this.chairAt
    return this.state === 'stood' ? this.stoodAt : null
  }
  /** His plane's place (world) — the 500 m rule's middle. */
  get planeAt(): { x: number; y: number; z: number } { return this.flight }
  /** In the air (a seat left there is a jump). */
  get airborne(): boolean { return this.flight.flying && this.flight.agl > 6 }
  get landed(): boolean { return this.state === 'stood' }
  get dest(): Strip | null { return this.flight.dest }

  private places(): void {
    if (this.homeAt) return
    const s = this.home, f = stripFrame(s), y = this.H.yard(s)
    // (his plane on the yard's side of the strip, off its surface — 19 m from the middle line, 45 m along from the
    //  yard's middle toward the strip's, facing along it; his chair by its nose, turned to the strip)
    const along = y.along + (y.along > 0 ? -45 : 45), [px, pz] = f.at(along, y.side * 19), [cx, cz] = f.at(along + 9, y.side * 23)
    this.homeAt = { x: px, z: pz, course: Math.atan2(f.ux, f.uz) }
    this.chairAt = { x: cx, z: cz, a: Math.atan2(-f.vx * y.side, -f.vz * y.side) }
  }
  /** His plane, his walker, his chair made (once the Kestrel's model is in). */
  private make(): void {
    if (this.plane || this.loading) return
    const H = this.H, plane = H.copy()
    if (!plane) return
    this.loading = true
    this.plane = plane
    const w = new Character(H.map(), H.physics, H.atmos, H.shadow, H.farGrid)
    void w.load(H.urls.char).then(() => Promise.all([w.loadClips(H.urls.rest), w.loadClips(H.urls.plane)])).then(() => {
      const mat = weaponMaterial(H.atmos, H.shadow, H.farGrid)
      this.walker = w
      this.cap = new Cap(mat, CAP, PEAK)
      this.chair = new GFX.Mesh(chairGeometry(), mat)
      w.tint(JACKET)
      w.hide()
      this.group.add(plane.root, plane.debris, w.root, w.shadowMesh, this.cap.mesh, this.chair)
      this.loading = false
      this.dress()
    }).catch((e) => { console.warn('the pilot', e); this.loading = false })
  }
  /** Him and his chair set as the state has them (made late, told anew): in the chair, at the controls, stood. */
  private dress(): void {
    const w = this.walker, H = this.H, c = this.chairAt!, p = this.plane
    if (!w || !this.chair || !p) return
    this.move?.cancel(); this.move = null
    const map = H.map(), gy = H.physics.surface(c.x, c.z, map.height(c.x, c.z))
    this.chair.position.set(c.x, gy, c.z); this.chair.rotation.set(0, c.a, 0); this.chair.updateMatrixWorld(true)
    this.pose()
    if (this.state === 'chair') {
      this.seated = false; this.stoodAt = null
      w.stage(c.x + Math.sin(c.a) * 0.22, gy, c.z + Math.cos(c.a) * 0.22, c.a + Math.PI)
      w.play('sit_rest', { fade: 0 })
    } else {
      sitAt(w, { root: p.root, setDoor: p.setDoor }, this.H.pilotSpot()); this.seated = true
      if (this.state === 'stood') this.arrived()
    }
  }
  /** Back at his place: the plane stood by the yard, him in his chair. */
  goHome(): void {
    const h = this.homeAt!
    this.flight.park(h.x, h.z, h.course)
    this.state = 'chair'; this.asked = false; this.wait = 0; this.told = null
    this.dress()
  }
  /** HIRED: at the controls (from his chair at once — main.ts fades the screen over it), waiting `wait` s for his
   *  passengers (0: off at once — `go`). False: he can't be (not made, mid-move, on his way, no way out from here). */
  hire(wait = 0): boolean {
    const w = this.walker, p = this.plane
    if (!w || !p || this.move || this.state === 'flying' || this.state === 'boarding' || !this.flight.canDepart) return false
    this.state = 'boarding'; this.stoodAt = null; this.asked = false; this.wait = wait
    sitAt(w, { root: p.root, setDoor: p.setDoor }, this.H.pilotSpot()); this.seated = true
    return true
  }
  /** Off — for `dest`, or the next strip round. False: no way out from here. */
  go(dest?: Strip): boolean {
    if (!this.flight.depart(dest)) return false
    this.state = 'flying'; this.wait = 0
    return true
  }
  land(): void { if (this.flight.flying && this.flight.phase !== 'final') { this.flight.land(); this.asked = true } }

  /** CO-OP — ours, as told to the others. */
  wire(): TaxiWire { return { state: STATES.indexOf(this.state), ...this.flight.pack(), bits: this.flight.pack().bits | (this.asked ? 8 : 0), left: Math.max(0, Math.min(255, Math.ceil(this.wait))) } }
  /** CO-OP — another game's, as told: drawn so from now (`update` eases it there). */
  net(w: TaxiWire): void {
    const was = this.state, F = this.flight, st = STATES[w.state] ?? 'chair'
    this.keeper = false
    if (st === 'chair') { if (was !== 'chair' || this.told) this.goHome(); return }
    // (the first word of it, or it is far from where we have it: there at once)
    const snap = !this.told || was === 'chair' || Math.hypot(w.x - F.x, w.z - F.z) > 80
    this.told = w; this.toldAt = performance.now()
    F.unpack(w, snap)
    this.asked = !!(w.bits & 8); this.wait = w.left
    if (st === was) return
    this.state = st
    const wk = this.walker, p = this.plane
    if (!wk || !p) return
    if (st === 'stood') { if (!this.seated) { sitAt(wk, { root: p.root, setDoor: p.setDoor }, this.H.pilotSpot()); this.seated = true } this.pose(); this.arrived() }
    else if (!this.seated) { this.move?.cancel(); this.move = null; this.stoodAt = null; sitAt(wk, { root: p.root, setDoor: p.setDoor }, this.H.pilotSpot()); this.seated = true }
  }
  /** CO-OP — its keeper is gone, it is ours: flown on from where we have it. */
  takeOver(): void {
    if (this.keeper) return
    this.keeper = true; this.told = null
    this.flight.lookAgain()
  }
  /** (not ours) run on along its course from where it was told, and eased onto that. */
  private follow(dt: number): void {
    const w = this.told, F = this.flight
    if (!w || this.state === 'chair') return
    const age = Math.min(0.6, (performance.now() - this.toldAt) / 1000), sc = Math.sin(w.course), cc = Math.cos(w.course)
    const tx = w.x + sc * w.v * age, tz = w.z + cc * w.v * age, ty = w.y + w.vy * age
    // (ours carried on at its own speed, then a part of what is left of the difference)
    F.x += Math.sin(F.course) * F.v * dt; F.z += Math.cos(F.course) * F.v * dt; F.y += F.vy * dt
    const k = 1 - Math.exp(-dt * 6)
    F.x += (tx - F.x) * k; F.y += (ty - F.y) * k; F.z += (tz - F.z) * k
    F.course += wrap(w.course - F.course) * k; F.v += (w.v - F.v) * k; F.vy += (w.vy - F.vy) * k
    F.pitch += (w.pitch - F.pitch) * k; F.bank += (w.bank - F.bank) * k
    F.easeTail(dt)
  }

  private pose(): void {
    const p = this.plane, F = this.flight
    if (!p) return
    if (!this.restSet) { const r = this.H.rest(); if (r) { F.gear = r.gear; F.rest = r.pitch; this.restSet = true; if (!F.flying && this.keeper) { F.y = this.H.map().height(F.x, F.z) + r.gear; if (F.v < 1) F.tail = r.pitch } } }
    p.root.position.set(F.x, F.y, F.z)
    E.set(F.pitch + F.tail + (F.flying ? 0 : this.slope()), F.heading, -F.bank)
    p.root.quaternion.setFromEuler(E)
    p.root.updateMatrixWorld(true)
  }
  /** Stood on the ground: the land's slope along her (rad, nose up) — its heights 1 m ahead of her wheels and at
   *  her tail, read again only when she has moved. */
  private slopeAt = { x: NaN, z: NaN, a: 0 }
  private slope(): number {
    const F = this.flight, S = this.slopeAt
    if (Math.abs(F.x - S.x) + Math.abs(F.z - S.z) < 0.5) return S.a
    const M = this.H.map(), h = F.heading, fx = -Math.sin(h), fz = -Math.cos(h)
    S.x = F.x; S.z = F.z
    return (S.a = Math.atan2(M.height(F.x + fx, F.z + fz) - M.height(F.x - fx * 5, F.z - fz * 5), 6))
  }

  /** Each frame: `eye` the camera's place; `aboard` we ride (drawn however far); `anyone` someone does (he leaves
   *  only with a passenger). */
  update(dt: number, eye: GFX.Vector3, aboard: boolean, anyone = aboard): void {
    const F = this.flight
    // the flight: ours flown, another's followed
    if (this.keeper) {
      if (this.state === 'boarding' && this.wait > 0) { this.wait -= dt; if (this.wait <= 0) { this.wait = 0; if (!anyone || !this.go()) this.stand() } }
      if (this.state === 'flying') {
        const was = F.phase
        F.step(Math.min(dt, 0.05))
        if (F.phase === 'stopped' && was !== 'stopped') this.stand()
      }
    } else this.follow(dt)
    const near = Math.hypot(eye.x - F.x, eye.z - F.z)
    if (!this.plane || !this.walker) { if (aboard || near < SEE_PLANE + 600) this.make(); return }
    const w = this.walker, p = this.plane
    if (!this.chair || !this.cap) return
    const seeP = aboard || near < SEE_PLANE
    p.root.visible = p.debris.visible = seeP
    if (seeP) { this.pose(); p.flying(F.v > 3 || this.state === 'flying', dt) }
    this.chair.visible = Math.hypot(eye.x - this.chair.position.x, eye.z - this.chair.position.z) < SEE_MAN * 2
    // him: in his chair, at the controls, climbing out, stood
    const mx = this.state === 'chair' ? this.chairAt!.x : F.x, mz = this.state === 'chair' ? this.chairAt!.z : F.z
    const seeM = (aboard && this.state !== 'chair') || Math.hypot(eye.x - mx, eye.z - mz) < SEE_MAN
    if (!seeM) { if (w.root.visible) w.root.visible = w.shadowMesh.visible = false; this.cap.follow(null); return }
    if (!w.root.visible) w.root.visible = true
    if (this.move) { if (this.move.age > 8) this.move.end(); this.move?.step() }
    w.update(dt)
    this.cap.follow(w)
  }
  /** Landed and stopped (or nobody came aboard): stood. */
  private stand(): void { this.state = 'stood'; this.asked = false; this.arrived() }
  /** Out by his door, stood beside it. */
  private arrived(): void {
    const w = this.walker, p = this.plane
    if (!w || !p) return
    const car: SeatCar = { root: p.root, setDoor: p.setDoor }, map = this.H.map(), P = this.H.physics
    this.seated = false
    this.move?.cancel()
    this.move = new SeatMove(w, car, this.H.pilotSpot(), 'exit', (x, z, above) => P.surface(x, z, map.height(x, z), above), (at) => {
      this.move = null
      const a = at ?? { x: this.flight.x - 2, z: this.flight.z, heading: this.flight.heading }
      this.stoodAt = { x: a.x, z: a.z, h: a.heading }
      w.stage(a.x, P.surface(a.x, a.z, map.height(a.x, a.z)), a.z, a.heading)
      w.play('idle', { fade: 0.25 })
    })
  }
  dispose(): void {
    this.move?.cancel(); this.move = null
    this.group.removeFromParent()
    this.plane?.gone(); this.plane = null
    if (this.walker) { this.walker.hide(); this.walker = null }
    if (this.cap) { (this.cap.mesh.material as GFX.Material).dispose(); this.cap.dispose(); this.cap = null }
    this.chair = null
  }
  /** (harnesses) */
  get info(): Record<string, unknown> {
    const F = this.flight
    return { state: this.state, phase: F.phase, x: +F.x.toFixed(1), y: +F.y.toFixed(1), z: +F.z.toFixed(1), agl: +F.agl.toFixed(1), v: +F.v.toFixed(1), dest: F.dest?.name ?? null, way: F.way, rounds: F.rounds, loaded: this.loaded, seated: this.seated, moving: !!this.move, chair: this.chairAt, stood: this.stoodAt, home: this.homeAt, keeper: this.keeper, asked: this.asked, wait: +this.wait.toFixed(1) }
  }
}
