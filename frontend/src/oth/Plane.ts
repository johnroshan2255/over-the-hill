import * as GFX from './gfx'
import type * as RAPIER from '@dimforge/rapier3d-compat'
import kestrelUrl from '../assets/models/vehicles/kestrel.glb?url'
import kestrelMUrl from '../assets/models/vehicles/kestrel.m.glb?url'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import { SURF, woodMaterial } from './Bridges'
import type { MapData } from './MapData'
import type { Tier } from './quality'
import type { TerrainShadow } from './TerrainShadow'
import type { OthPhysics } from './Physics'
import { group, Groups } from '../physics/PhysicsWorld'
import { STRIPS, stripFrame, onAirstrip } from './Airstrips'
import { TREE_STRIDE, type Trees } from './Trees'
import type { SeatSpot } from './Seats'
import { CG, FlightSim, KT, type Aids, type CrashEvent, type FlightEnv, type GroundAt, type V3 } from '../gameplay/aircraft/FlightSim'

/**
 * THE KESTREL IN THE GAME (docs/PLANE.md — 2026-12-02, the user: "integrate the plane — players get in, fly it with
 * real plane physics, third and first person, crashing and landing"): the model (plane.py → kestrel.glb), its flight
 * model (gameplay/aircraft/FlightSim.ts — tested against the book: tests/flight.test.ts), the keys, the parts that move
 * (the yoke, the pedals, the surfaces, the flaps, the prop and its blur, the wheels, the doors, the needles), what
 * breaks (the bent and torn pieces swapped in), the world it flies in (the ground, the lakes, the trees, the rocks and
 * the buildings), and a solid body others bump into. main.ts seats the player in it (F by its left door).
 *
 * THE KEYS (flying — what they'd do otherwise is held off while you fly): W / S the stick (S pulls back: nose up),
 * A / D roll (on the ground: steer), Z / C the rudder, SHIFT / X (or ↑ / ↓) the throttle (it stays where it's left),
 * G flaps a notch down, B a notch up, SPACE the brakes, [ / ] trim (aids STANDARD / OFF), I the engine, F out (stopped
 * on the ground), R back to the nearest strip, V the view.
 */
export interface PlaneHooks {
  /** a part broke off / a blow: the sparks, the sound */
  burst?(kind: 'metal' | 'glass', x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number): void
  puff?(x: number, y: number, z: number, r: number, n: number, col?: [number, number, number]): void
  explode?(x: number, y: number, z: number): void
  sound?(kind: 'crash' | 'glass' | 'boom', k: number): void
  toast?(m: string, ms?: number): void
  /** the world's trees (the analytic trunks and crowns a wing meets) */
  trees?(): Trees | null
  /** the world's wind (m/s, x z) */
  wind?(): { x: number; z: number }
  /** how wet the ground is (0 … 1) */
  wet?(): number
}

const DEG = Math.PI / 180
/** the hinges the sim drives: name → (its axis, from extras) */
interface Hinge { obj: GFX.Object3D; axis: GFX.Vector3; rest: GFX.Quaternion }
interface Slide { obj: GFX.Object3D; axis: GFX.Vector3; rest: GFX.Vector3 }

export class Plane {
  /** the plane drawn: at the CG, turned as it flies (interpolated between the sim's steps) */
  readonly root = new GFX.Group()
  readonly sim: FlightSim
  ready = false
  /** the player is its pilot (main.ts) */
  flying = false
  /** (the chase camera's: the CG drawn) */
  readonly pos = new GFX.Vector3()
  body: RAPIER.RigidBody | null = null
  private readonly parts = new Map<string, GFX.Object3D>()
  private readonly hinges = new Map<string, Hinge>()
  private readonly slides = new Map<string, Slide>()
  private readonly prevP = new GFX.Vector3()
  private readonly prevQ = new GFX.Quaternion()
  private readonly curP = new GFX.Vector3()
  private readonly curQ = new GFX.Quaternion()
  private readonly keys = new Set<string>()
  private propAngle = 0
  private readonly wheelAngle = [0, 0, 0]
  /** the doors (0 shut … 1 open), eased */
  readonly door = { L: 0, R: 0, cargo: 0 }
  doorTo = 0
  /** the controls as the keys ease them (the keyboard's on / off made a stick's travel) */
  private readonly stick = { pitch: 0, roll: 0, yaw: 0 }
  aids: Aids = 'full'
  /** (the HUD's) */
  readonly hud: PlaneHud
  private wreckT = -1
  /** the wreck blew: the pilot thrown clear (main.ts reads it once) */
  thrown = false
  private home = STRIPS.find((s) => s.id === 460) ?? STRIPS[0]

  constructor(private readonly map: MapData, private readonly physics: OthPhysics, private readonly atmos: Atmosphere, private readonly shadow: TerrainShadow, private readonly tier: Tier, private readonly farGrid: GFX.Vector4, readonly hooks: PlaneHooks = {}) {
    const env: FlightEnv = { ground: (x, z) => this.ground(x, z), hit: (a, b) => this.hit(a, b), wind: { x: 0, y: 0, z: 0 } }
    this.sim = new FlightSim(env)
    this.sim.engine = false
    this.hud = new PlaneHud()
    // THE KEYS — on the window, in its capture phase: before the game's own (G the hour, C the camp, Space, [ ] …),
    // which are held off while you fly; the touch pads' flap keys come this way too (dispatched at the window)
    const mine = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyZ', 'KeyC', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Numpad8', 'Numpad5', 'KeyG', 'KeyB', 'Space', 'BracketLeft', 'BracketRight', 'KeyI', 'KeyT', 'KeyK'])
    window.addEventListener('keydown', (e) => {
      if (!this.flying || !mine.has(e.code) || e.ctrlKey || e.metaKey) return
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return
      e.stopPropagation()
      if (e.code === 'Space') e.preventDefault()
      this.keys.add(e.code)
      if (e.repeat) return
      const c = this.sim.ctl
      if (e.code === 'KeyG') { c.flaps = Math.min(3, Math.round(c.flaps) + 1); this.hud.flash(`Flaps ${[0, 10, 20, 40][c.flaps]}°`) }
      if (e.code === 'KeyB') { c.flaps = Math.max(0, Math.round(c.flaps) - 1); this.hud.flash(`Flaps ${[0, 10, 20, 40][c.flaps]}°`) }
      if (e.code === 'KeyI') this.toggleEngine()
      if (e.code === 'BracketLeft' && this.aids !== 'full') c.trim = Math.max(-1, c.trim - 0.1)
      if (e.code === 'BracketRight' && this.aids !== 'full') c.trim = Math.min(1, c.trim + 0.1)
    }, { capture: true })
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code) }, { capture: true })
    window.addEventListener('blur', () => this.keys.clear())
  }

  get heading(): number { return this.sim.heading }
  get speedKmh(): number { return this.sim.speed * 3.6 }
  get grounded(): boolean { return this.sim.grounded }
  /** (the chase camera's target) */
  readonly chaseSim = { heading: 0, speed: 0 }
  /** the heading and the pitch as drawn this frame (the chase camera follows them) */
  get drawnHeading(): number { const f = TMP2.set(0, 0, -1).applyQuaternion(this.root.quaternion); return Math.atan2(-f.x, -f.z) }
  get drawnPitch(): number { const f = TMP2.set(0, 0, -1).applyQuaternion(this.root.quaternion); return Math.asin(Math.max(-1, Math.min(1, f.y))) }

  async load(): Promise<void> {
    const small = this.tier.name === 'low' || this.tier.name === 'medium' || !!(this.tier as { weakGpu?: boolean }).weakGpu
    const url = small ? kestrelMUrl : kestrelUrl
    const buf = await fetch(url).then((r) => r.arrayBuffer()).then(GFX.unpacked)
    const gltf = await new GFX.GLTFLoader().parse(buf, url)
    // the worn paint (plane.py's bake) × the vertex colour (its AO)
    let paint: GFX.Texture | undefined
    gltf.scene.traverse((o: GFX.Object3D) => { const mm = (o as GFX.Mesh).material as GFX.MeshStandardMaterial | undefined; if (!paint && mm?.map) paint = mm.map })
    const mat = woodMaterial(this.atmos, this.shadow, this.tier, this.farGrid, paint)
    const plain = paint ? woodMaterial(this.atmos, this.shadow, this.tier, this.farGrid) : mat
    // (the cabin's own parts — the panel, the dials, the yokes, the seats, the frame, the liner: lit as an inside is)
    const inside = woodMaterial(this.atmos, this.shadow, this.tier, this.farGrid, undefined, true)
    const CABIN = /^(panel|dials|needle_|card_|yoke_|pedal_|knob_|flapbar|trimwheel|fuelsel|seats|frame|cabin_liner|trim_)/
    const glass = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { ...this.atmos.uniforms }, vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, transparent: true, depthWrite: false, side: GFX.DoubleSide })
    const disc = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { ...this.atmos.uniforms }, vertexShader: GLASS_VERT, fragmentShader: DISC_FRAG, transparent: true, depthWrite: false, side: GFX.DoubleSide })
    const cols: GFX.Mesh[] = []
    gltf.scene.traverse((o: GFX.Object3D) => {
      this.parts.set(o.name, o)
      const ud = o.userData ?? {}
      if (ud.kind === 'hinge' || ud.kind === 'spin') {
        const a = ud.axis as number[] | undefined
        if (a) this.hinges.set(o.name, { obj: o, axis: new GFX.Vector3(a[0], a[1], a[2]).normalize(), rest: o.quaternion.clone() })
      }
      if (ud.kind === 'slide') { const a = ud.axis as number[]; this.slides.set(o.name, { obj: o, axis: new GFX.Vector3(a[0], a[1], a[2]), rest: o.position.clone() }) }
      if (ud.kind === 'yoke') this.slides.set(o.name, { obj: o, axis: new GFX.Vector3(...(ud.axis_push as [number, number, number])), rest: o.position.clone() })
      const m = o as GFX.Mesh
      if (!m.isMesh) return
      const kind = (ud.kind ?? m.parent?.userData?.kind) as string | undefined
      if (kind === 'collider') { m.visible = false; cols.push(m); return }
      if (o.name === 'prop_disc') { m.material = disc; m.visible = false; return }
      if (kind === 'variant') m.visible = false
      if (kind === 'glass' || o.name.startsWith('glass')) { m.material = glass; return }
      const g = m.geometry, n = g.attributes.position.count
      g.setAttribute('glow', new GFX.Float32BufferAttribute(new Float32Array(n).fill(2 * SURF.plain), 1))
      if (!g.attributes.color) g.setAttribute('color', new GFX.Float32BufferAttribute(new Float32Array(n * 3).fill(0.8), 3))
      m.material = CABIN.test(o.name) ? inside : (m.material as GFX.MeshStandardMaterial).map && g.attributes.uv ? mat : plain
    })
    // the airframe under the CG's group, level (the sim turns the whole)
    const af = this.parts.get('airframe')
    if (!af) throw new Error('kestrel: no airframe')
    af.removeFromParent()
    af.position.set(0, -CG.y, -CG.z)
    af.quaternion.identity()
    this.root.add(af)
    this.root.updateMatrixWorld(true)
    this.makeBody(cols)
    this.ready = true
    // parked on its home strip, 60 m in from the west end, nose down the strip (where it was shown — ParkedPlane); in
    // co-op each player's in a bay of its own (park)
    this.park(this.bay)
  }

  /** THE SOLID BODY (kinematic — the sim moves it): the model's six hulls; the walker, the cars, a bullet meet it. */
  private makeBody(cols: GFX.Mesh[]): void {
    const R = this.physics.pw.R, w = this.physics.pw.world
    this.body = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased())
    const v = new GFX.Vector3(), inv = new GFX.Matrix4().copy(this.root.matrixWorld).invert()
    for (const c of cols) {
      const p = c.geometry.attributes.position, pts = new Float32Array(p.count * 3)
      const m = new GFX.Matrix4().multiplyMatrices(inv, c.matrixWorld)
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); pts[i * 3] = v.x; pts[i * 3 + 1] = v.y; pts[i * 3 + 2] = v.z }
      const d = R.ColliderDesc.convexHull(pts)
      if (d) w.createCollider(d.setCollisionGroups(group(Groups.Static, 0xffff)).setFriction(0.6), this.body)
    }
  }

  // ------------------------------------------------------------------------------------------------- the world
  private readonly g: GroundAt = { h: 0, nx: 0, ny: 1, nz: 0, mu: 0.8, rr: 0.03, water: false }
  private ground(x: number, z: number): GroundAt {
    const m = this.map, g = this.g
    const h = m.height(x, z)
    const e = 1.5, hx = m.height(x + e, z) - m.height(x - e, z), hz = m.height(x, z + e) - m.height(x, z - e)
    const nl = Math.hypot(hx, 2 * e, hz)
    g.nx = -hx / nl; g.ny = (2 * e) / nl; g.nz = -hz / nl
    g.h = h; g.water = false
    const wl = m.waterAt(x, z)
    if (wl !== null && wl > h) { g.h = wl; g.nx = 0; g.ny = 1; g.nz = 0; g.water = true; g.mu = 0.3; g.rr = 0.4; return g }
    // the strips: a hard, even surface; elsewhere the land's grass and dirt (more rolling drag, less grip), wet less
    const wet = this.hooks.wet?.() ?? 0
    const strip = onAirstrip(m, x, z, 0)
    g.mu = (strip ? 0.8 : 0.65) * (1 - 0.3 * wet)
    g.rr = strip ? 0.03 : 0.07
    return g
  }
  private ray: RAPIER.Ray | null = null
  private readonly hitN: V3 = { x: 0, y: 0, z: 0 }
  private readonly hitOut = { t: 0, n: this.hitN }
  /** A SOLID THING between a and b: the trees (their trunks and crowns — from the trees' own data, wherever the plane
   *  is), the rocks and the buildings (the physics' colliders, streamed round the plane when it's low). */
  private hit(a: V3, b: V3): { t: number; n: V3 } | null {
    const agl = b.y - this.map.height(b.x, b.z)
    if (agl > 45) return null
    const trees = this.hooks.trees?.()
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz)
    if (L < 1e-4) return null
    if (trees) {
      const i = trees.nearestIndex(b.x, b.z, 3.2, 3)
      if (i >= 0) {
        const d = trees.data, o = i * TREE_STRIDE, tx = d[o], ty = d[o + 1], tz = d[o + 2], th = d[o + 3]
        const up = (b.y - ty) / th
        if (up > -0.1 && up < 0.95) {
          // the trunk low down, the crown's thick middle higher up (a wing through the branches breaks)
          const r = up < 0.3 ? 0.45 : Math.min(2.6, th * 0.13) * Math.sin(Math.min(1, (up - 0.2) / 0.75) * Math.PI) + 0.4
          if (Math.hypot(b.x - tx, b.z - tz) < r) {
            const hl = Math.hypot(dx, dz) || 1
            this.hitN.x = -dx / hl; this.hitN.y = 0; this.hitN.z = -dz / hl
            this.hitOut.t = 0.5
            return this.hitOut
          }
        }
      }
    }
    const R = this.physics.pw.R
    const r = (this.ray ??= new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }))
    r.origin.x = a.x; r.origin.y = a.y; r.origin.z = a.z
    r.dir.x = dx / L; r.dir.y = dy / L; r.dir.z = dz / L
    const h = this.physics.pw.world.castRayAndGetNormal(r, L, true, undefined, group(0xffff, Groups.Static | Groups.StaticMesh | Groups.Place), undefined, this.body ?? undefined)
    if (!h) return null
    this.hitN.x = h.normal.x; this.hitN.y = h.normal.y; this.hitN.z = h.normal.z
    this.hitOut.t = h.timeOfImpact / L
    return this.hitOut
  }

  // ------------------------------------------------------------------------------------------------- placing
  /** On strip `s`, `u` m along it from its middle, nose down the strip; whole, the engine as it was. */
  placeOn(s: (typeof STRIPS)[number], u: number, v = 0): void {
    const f = stripFrame(s), [x, z] = f.at(u, v)
    this.sim.repair()
    this.sim.engine = false // (parked: the engine off — board() starts it)
    this.sim.place(x, z, (s.heading * Math.PI) / 180 + Math.PI)
    this.sim.jumped()
    this.sim.ctl.throttle = 0; this.sim.ctl.flaps = 0; this.sim.flapDeg = 0; this.sim.ctl.trim = 0
    this.wreckT = -1
    this.showDamage()
    this.snap()
  }
  /** CO-OP: which bay this player's plane parks in (main.ts — by the player's number): side by side across the strip's
   *  start, away from the hangar (12 m apart — a wing is 11), rows of three further in. */
  bay = 0
  park(bay: number): void {
    this.bay = bay
    if (!this.ready || this.flying) return
    const k = ((bay % 6) + 6) % 6
    this.placeOn(this.home, -this.home.length / 2 + 60 + 45 * Math.floor(k / 3), -12 * (k % 3))
  }
  /** R: back on the nearest strip's start, whole — the engine running if you're in it (the cars' recovery). */
  reset(): void {
    let best = this.home, bd = Infinity
    for (const s of STRIPS) { const d = Math.hypot(s.x - this.sim.p.x, s.z - this.sim.p.z); if (d < bd) { bd = d; best = s } }
    this.placeOn(best, -best.length / 2 + 40)
    if (this.flying) { this.sim.engine = true; this.sim.rpm = 700 }
    this.thrown = false
    this.hooks.toast?.(`Back on ${best.name}`)
  }
  private snap(): void {
    const s = this.sim
    this.curP.set(s.p.x, s.p.y, s.p.z); this.curQ.set(s.q.x, s.q.y, s.q.z, s.q.w)
    this.prevP.copy(this.curP); this.prevQ.copy(this.curQ)
    this.draw(1)
    this.moveBody(true)
  }

  // ------------------------------------------------------------------------------------------------- boarding
  /** The pilot's door from outside (world): where you stand to get in. */
  doorOutside(out = new GFX.Vector3()): GFX.Vector3 {
    const d = this.parts.get('door_in_0')
    if (!d) return out.copy(this.pos)
    d.getWorldPosition(out)
    out.y = this.map.height(out.x, out.z)
    return out
  }
  /** Close enough to the pilot's door to get in (and it stands on the ground, stopped). */
  canBoard(p: GFX.Vector3): boolean {
    if (!this.ready || this.flying || this.sim.wrecked || this.sim.speed > 1.5) return false
    const d = this.doorOutside(TMP)
    return Math.hypot(d.x - p.x, d.z - p.z) < 2.6 && Math.abs(d.y - p.y) < 2
  }
  /** The pilot's seat, in the root's space (the hips — Character.sitIn): set so his eyes come to the model's eye_0
   *  (measured: on the seat's empty his head was 14 cm higher and 27 cm aft — the camera in front of his shoulders) */
  seatHips(): GFX.Vector3 { const s = this.parts.get('seat_0'); return s ? new GFX.Vector3(s.position.x, s.position.y - CG.y, s.position.z - CG.z - 0.15) : new GFX.Vector3() }
  /** The pilot's hands on the yoke's horns (world). */
  hands(): [GFX.Vector3, GFX.Vector3] | null {
    const y = this.parts.get('yoke_L')
    if (!y) return null
    // (the horns: 0.22 m back from the panel along the shaft, their grips ~5 cm up — plane.py)
    return [y.localToWorld(new GFX.Vector3(-0.12, 0.05, 0.27)), y.localToWorld(new GFX.Vector3(0.12, 0.05, 0.27))]
  }
  /** (first person) an eye (world) kept in the cabin: no higher than the model's eye_0, no further forward. */
  clampEye(eye: GFX.Vector3): GFX.Vector3 {
    const e = this.parts.get('eye_0')
    if (!e) return eye
    const lo = this.root.worldToLocal(eye), ey = e.position.y - CG.y, ez = e.position.z - CG.z
    lo.y = Math.min(lo.y, ey + 0.02); lo.z = Math.max(lo.z, ez - 0.03)
    return this.root.localToWorld(lo)
  }
  /** The pilot's eye (world) — the model's eye_0. */
  eye(out: GFX.Vector3): GFX.Vector3 { const e = this.parts.get('eye_0'); return e ? e.getWorldPosition(out) : out.copy(this.pos) }
  board(): void {
    this.flying = true
    this.thrown = false
    this.stick.pitch = this.stick.roll = this.stick.yaw = 0
    this.sim.aids = this.aids
    // (the key turned as you sit: it coughs and catches — the cars' one key, the AIDS' way)
    if (!this.sim.wrecked && !this.sim.propBent) { this.sim.engine = true; this.sim.rpm = Math.max(this.sim.rpm, 300) }
    this.hud.show(true)
  }
  leave(): void {
    this.flying = false
    this.keys.clear()
    this.sim.ctl.throttle = 0
    this.sim.engine = false
    this.hud.show(false)
  }
  /** Stopped on the ground — you can get out. */
  get canLeave(): boolean { return this.sim.grounded && this.sim.speed < 1.5 }
  toggleEngine(): void {
    if (this.sim.propBent || this.sim.wrecked) { this.hooks.toast?.('The prop is bent — R for another plane'); return }
    this.sim.engine = !this.sim.engine
    this.hud.flash(this.sim.engine ? 'Engine on' : 'Engine off')
  }

  // ------------------------------------------------------------------------------------------------- each step
  /** The physics step (main.ts — physics.pw.advance): the keys to the controls, the sim, what broke, the solid body. */
  fixed(dt: number): void {
    if (!this.ready) return
    const s = this.sim
    if (!this.flying && s.grounded && s.speed < 0.05 && s.airborne === 0 && Math.abs(s.w.x) + Math.abs(s.w.y) + Math.abs(s.w.z) < 0.01) { this.prevP.copy(this.curP); this.prevQ.copy(this.curQ); return }
    this.controls(dt)
    const wind = this.hooks.wind?.()
    if (wind && s.env.wind) { s.env.wind.x = wind.x; s.env.wind.z = wind.z }
    this.prevP.copy(this.curP); this.prevQ.copy(this.curQ)
    // (the physics' colliders round it while it's low — the rocks, the buildings, the trunks)
    if (this.flying && s.p.y - this.map.height(s.p.x, s.p.z) < 80) this.physics.follow(s.p.x, s.p.z)
    s.step(dt)
    this.curP.set(s.p.x, s.p.y, s.p.z); this.curQ.set(s.q.x, s.q.y, s.q.z, s.q.w)
    this.moveBody(false)
    this.events()
  }
  private moveBody(teleport: boolean): void {
    const b = this.body
    if (!b) return
    if (teleport) { b.setTranslation(this.curP, true); b.setRotation(this.curQ, true) }
    else { b.setNextKinematicTranslation(this.curP); b.setNextKinematicRotation(this.curQ) }
  }
  private controls(dt: number): void {
    const c = this.sim.ctl, k = this.keys
    if (!this.flying) { c.pitch = c.roll = c.yaw = 0; c.brake = 1; return }
    const t = this.touchIn
    const ax = (neg: boolean, pos: boolean) => (pos ? 1 : 0) - (neg ? 1 : 0)
    // THE KEYS AS THE CAR'S (2026-12-02, the user: "no controls are working" — W went the nose down, the power was on
    // Shift: on the ground nothing moved): W / S the power (as the car's gas and brake — the phone's POWER / SLOW), A / D
    // roll (and steer on the ground), ↑ / ↓ the nose (↑ down, as a stick; numpad 8 / 5 too), Z / C the rudder
    const want = {
      pitch: t.active ? t.pitch : ax(k.has('ArrowUp') || k.has('Numpad8'), k.has('ArrowDown') || k.has('Numpad5')),
      roll: t.active ? t.roll : ax(k.has('KeyA') || k.has('ArrowLeft'), k.has('KeyD') || k.has('ArrowRight')),
      yaw: ax(k.has('KeyZ'), k.has('KeyC')),
    }
    // (a key is a stick's full travel — eased there over ~0.25 s, back quicker)
    for (const a of ['pitch', 'roll', 'yaw'] as const) {
      const v = this.stick[a], w = want[a], r = (Math.abs(w) > Math.abs(v) ? 4 : 6) * dt
      this.stick[a] = v + Math.max(-r, Math.min(r, w - v))
    }
    c.pitch = this.stick.pitch; c.roll = this.stick.roll; c.yaw = this.stick.yaw
    const up = k.has('KeyW') || t.thr > 0, down = k.has('KeyS') || t.thr < 0
    if (up) c.throttle = Math.min(1, c.throttle + dt * 0.7)
    if (down) c.throttle = Math.max(0, c.throttle - dt * 0.9)
    // (S held with the power off, on the ground: the brakes — as the car's)
    c.brake = k.has('Space') || t.brake || (down && c.throttle <= 0 && this.sim.grounded) ? 1 : 0
    this.pilot?.(this.sim, dt)
  }
  /** (a harness's hands on the controls — each physics step, after the keys: scripts/harness/planetest.mjs) */
  pilot: ((s: FlightSim, dt: number) => void) | null = null
  /** the touch screen's stick and buttons (PlaneHud) */
  readonly touchIn = { active: false, pitch: 0, roll: 0, thr: 0, brake: false }

  private events(): void {
    const s = this.sim, H = this.hooks
    if (!s.events.length) return
    const P = this.curP, v = s.v
    for (const e of s.events) this.event(e, P, v, H)
    s.events.length = 0
    this.showDamage()
  }
  private event(e: CrashEvent, P: GFX.Vector3, v: V3, H: PlaneHooks): void {
    const at = (name: string) => { const o = this.parts.get(name); return o ? o.getWorldPosition(new GFX.Vector3()) : P.clone() }
    switch (e.t) {
      case 'touchdown': {
        if (e.sink > 1.2) { const w = at('wheel_L'); H.puff?.(w.x, w.y - 0.3, w.z, 0.8, 4); const w2 = at('wheel_R'); H.puff?.(w2.x, w2.y - 0.3, w2.z, 0.8, 4) }
        if (e.sink > 2.2) H.sound?.('crash', Math.min(1, e.sink / 6))
        if (this.flying && e.sink < 1.2 && this.sim.speed > 15) this.hud.flash(e.sink < 0.6 ? 'Smooth landing' : 'Touchdown')
        break
      }
      case 'gear': {
        const w = at(`wheel_${e.side === 'T' ? 'L' : e.side}`)
        H.burst?.('metal', w.x, w.y, w.z, v.x, v.y + 2, v.z, e.state === 'gone' ? 14 : 6)
        H.puff?.(w.x, w.y, w.z, 1.5, 8)
        H.sound?.('crash', e.state === 'gone' ? 1 : 0.6)
        if (this.flying) H.toast?.(e.state === 'gone' ? 'A gear leg broke off — R for another plane' : 'Hard landing — a gear leg is bent', 3500)
        break
      }
      case 'prop': {
        const p = at('spinner')
        H.burst?.('metal', p.x, p.y, p.z, v.x, v.y + 3, v.z, 16)
        H.puff?.(p.x, p.y - 1, p.z, 2, 10)
        H.sound?.('crash', 1)
        if (this.flying) H.toast?.('PROP STRIKE — the engine has stopped', 4000)
        break
      }
      case 'wing': {
        const p = at(e.side === 'L' ? 'lamp_nav_L' : 'lamp_nav_R')
        H.burst?.('metal', p.x, p.y, p.z, v.x, v.y, v.z, 22)
        H.sound?.('crash', 1)
        if (this.flying) H.toast?.(`The ${e.side === 'L' ? 'left' : 'right'} wing is torn`, 3500)
        break
      }
      case 'elevator': { H.sound?.('crash', 0.7); if (this.flying) H.toast?.('FLUTTER — the elevator tore off (past Vne)', 4000); break }
      case 'hit': { H.burst?.('metal', e.at.x, e.at.y, e.at.z, v.x * 0.3, 2, v.z * 0.3, Math.min(14, 3 + e.speed)); H.sound?.('crash', Math.min(1, e.speed / 20)); break }
      case 'scrape': { H.puff?.(e.at.x, e.at.y, e.at.z, 1.2, 3); break }
      case 'water': { H.puff?.(P.x, P.y, P.z, 4, 14, [0.82, 0.86, 0.88]); if (this.flying) H.toast?.('In the water — F to swim out, R for another plane', 4500); break }
      case 'wreck': {
        H.burst?.('metal', P.x, P.y, P.z, v.x * 0.4, 4, v.z * 0.4, 30)
        H.burst?.('glass', P.x, P.y + 0.6, P.z, v.x * 0.4, 3, v.z * 0.4, 20)
        H.sound?.('crash', 1)
        this.wreckT = 0
        if (this.flying) H.toast?.('CRASHED — R for another plane', 5000)
        break
      }
    }
  }
  /** The pieces as the damage says: the bent and torn ones swapped in, what's gone hidden. */
  private showDamage(): void {
    const s = this.sim, P = this.parts
    const vis = (n: string, v: boolean) => { const o = P.get(n); if (o) o.visible = v }
    for (const [i, side] of (['L', 'R'] as const).entries()) {
      const g = s.gear[i]
      vis(`gear_${side}`, g === 'ok'); vis(`gear_${side}_bent`, g === 'bent'); vis(`wheel_${side}`, g !== 'gone')
      const torn = s.surfaces[i === 0 ? 1 : 3].whole <= 0
      vis(`wing_${side}_out`, !torn); vis(`wing_${side}_out_torn`, torn); vis(`aileron_${side}`, !torn); vis(`lamp_nav_${side}`, !torn)
      vis(`elevator_${side}`, !s.elevatorGone)
    }
    vis('tailwheel', s.gear[2] !== 'gone'); vis('tailfork', s.gear[2] !== 'gone')
    vis('prop_bent', s.propBent)
    vis('glass_windscreen', !s.wrecked); vis('glass_windscreen_cracked', s.wrecked)
    if (s.propBent) { vis('prop', false); vis('prop_disc', false) }
  }

  // ------------------------------------------------------------------------------------------------- drawing
  private readonly qa = new GFX.Quaternion()
  /** Each frame: the pose between the last two steps, the parts moved, the HUD. */
  update(alpha: number, dt: number): void {
    if (!this.ready) return
    this.draw(alpha)
    this.animate(dt)
    // the wreck burns, then goes up — the pilot thrown clear
    if (this.wreckT >= 0) {
      this.wreckT += dt
      if (this.wreckT > 0.4 && !this.thrown) { this.thrown = true; this.hooks.explode?.(this.pos.x, this.pos.y + 0.5, this.pos.z); this.hooks.sound?.('boom', 1) }
    }
    this.chaseSim.heading = this.sim.heading
    this.chaseSim.speed = this.sim.speed
    if (this.flying) this.hud.update(this.sim, this.map, this.aids)
    // the doors: the pilot's opens to get in or out
    this.door.L += Math.max(-dt * 2.2, Math.min(dt * 2.2, this.doorTo - this.door.L))
  }
  private draw(alpha: number): void {
    this.root.position.lerpVectors(this.prevP, this.curP, alpha)
    this.qa.copy(this.prevQ).slerp(this.curQ, alpha)
    this.root.quaternion.copy(this.qa)
    this.pos.copy(this.root.position)
    this.root.updateMatrixWorld(true)
  }
  private readonly tq = new GFX.Quaternion()
  private turn(name: string, rad: number): void {
    const h = this.hinges.get(name)
    if (!h) return
    h.obj.quaternion.copy(h.rest).multiply(this.tq.setFromAxisAngle(h.axis, rad))
  }
  private slide(name: string, d: number): void {
    const s = this.slides.get(name)
    if (!s) return
    s.obj.position.copy(s.rest).addScaledVector(s.axis, d)
  }
  /** (a dial's needle: the pilot sees it go clockwise — the model's + is anti-clockwise) */
  private needle(name: string, frac: number, sweep = 300): void { this.turn(name, -Math.max(0, Math.min(1, frac)) * sweep * DEG + (sweep / 2) * DEG) }
  private animate(dt: number): void {
    const s = this.sim, d = s.defl
    // the surfaces (their + as plane.py notes them)
    this.turn('aileron_L', d.a); this.turn('aileron_R', -d.a)
    this.turn('elevator_L', -d.e); this.turn('elevator_R', -d.e)
    this.turn('rudder', -d.r)
    this.turn('flap_L', s.flapDeg * DEG); this.turn('flap_R', s.flapDeg * DEG)
    this.turn('stab', s.ctl.trim * 3 * DEG)
    this.turn('tailfork', d.steer)
    // the prop: the blades to ~600 rpm, the blur past it
    this.propAngle = (this.propAngle + (s.rpm / 60) * 2 * Math.PI * dt) % (Math.PI * 2)
    const blur = s.rpm > 1100 && !s.propBent
    const prop = this.parts.get('prop'), discM = this.parts.get('prop_disc')
    if (prop) prop.visible = !blur && !s.propBent
    if (discM) discM.visible = blur
    this.turn('prop', this.propAngle); this.turn('prop_bent', this.propAngle * 0.02); this.turn('spinner', this.propAngle)
    // the wheels roll (−: forward about +x)
    for (let i = 0; i < 3; i++) this.wheelAngle[i] -= s.wheelSpin[i] * dt
    this.turn('wheel_L', this.wheelAngle[0]); this.turn('wheel_R', this.wheelAngle[1]); this.turn('tailwheel', this.wheelAngle[2])
    // the cabin: the yokes (pushed / pulled, turned), the pedals, the throttle's knob, the flap bar, the trim wheel
    for (const y of ['yoke_L', 'yoke_R']) {
      this.slide(y, -s.ctl.pitch * 0.07)
      const h = this.parts.get(y)
      if (h) h.quaternion.setFromAxisAngle(AXIS_Z_NEG, s.ctl.roll * 60 * DEG)
    }
    this.slide('pedal_Ll', -s.ctl.yaw * 0.06); this.slide('pedal_Lr', s.ctl.yaw * 0.06)
    this.slide('pedal_Rl', -s.ctl.yaw * 0.06); this.slide('pedal_Rr', s.ctl.yaw * 0.06)
    this.slide('knob_throttle', (1 - s.ctl.throttle) * 0.09)
    this.slide('knob_mix', 0.01); this.slide('knob_prop', 0)
    this.turn('flapbar', s.flapDeg * DEG)
    this.turn('trimwheel', s.ctl.trim * 2 * Math.PI)
    // the dials
    const kt = s.airspeed / KT, altFt = s.p.y * 3.281
    this.needle('needle_asi', (kt - 20) / 180)
    this.turn('needle_alt', -((altFt % 1000) / 1000) * 2 * Math.PI)
    this.turn('needle_att', s.bank)
    this.turn('needle_hdg', s.heading)
    this.turn('needle_tc', Math.max(-0.6, Math.min(0.6, -s.w.y * 3)))
    this.needle('needle_vsi', 0.5 + Math.max(-0.5, Math.min(0.5, (s.v.y * 196.85) / 4000)), 340)
    this.needle('needle_rpm', s.rpm / 3500)
    this.needle('needle_map', (s.power / 172e3) * 0.8 + 0.1)
    this.needle('needle_oil', s.engine ? 0.55 : 0.05)
    this.needle('needle_fuelL', 0.8); this.needle('needle_fuelR', 0.78)
    const card = this.hinges.get('card_compass')
    if (card) card.obj.quaternion.copy(card.rest).multiply(this.tq.setFromAxisAngle(card.axis, s.heading))
    // the doors (the pilot's; the others' as a passenger climbs in — setDoor)
    this.turn('door_L', this.door.L * 75 * DEG)
    this.turn('door_R', this.door.R * 75 * DEG)
    this.turn('door_cargo', this.door.cargo * 85 * DEG)
  }

  // ---- PASSENGERS (co-op — Seats.ts, the cars' way; 2026-12-02, the user: "make passengers work, up to 4 players in
  // the plane"): seat 0 the pilot's (the plane's own player), 1 the co-pilot's (in by the right door), 2 the back left
  // (the cargo door), 3 the back right (in by the right door, past the co-pilot's seat folded forward)
  /** the doors a seat's door index means (SeatSpot.door): 0 the pilot's, 1 the right, 2 the cargo door */
  static readonly DOORS = ['door_L', 'door_R', 'door_cargo'] as const
  /** The passenger seats (root space — the CG's frame, as the drawn plane and its copies are). */
  seats(): SeatSpot[] {
    const out: SeatSpot[] = []
    for (const [seat, door, side] of [[1, 1, 1], [2, 2, -1], [3, 1, 1]] as const) {
      const e = this.parts.get(`seat_${seat}`)
      if (!e) continue
      // (the hips as the pilot's: on the seat's empty, 15 cm forward — the head where the eyes should be)
      out.push({ seat, door, side, hips: new GFX.Vector3(e.position.x, e.position.y - CG.y, e.position.z - CG.z - 0.15) })
    }
    return out
  }
  /** A door opened (0 … 1) by a passenger's hand (SeatMove) — ours, as drawn. */
  setDoor(k: number, v: number): void {
    if (k === 0) { this.door.L = v; return }
    if (k === 1) this.door.R = v; else this.door.cargo = v
  }
  /** OUR PLANE as the others' passengers see it (Remotes.ourCar while we fly it). */
  seatHost(): { car: { root: GFX.Object3D; setDoor: (k: number, v: number) => void }; seats: SeatSpot[]; speed: number; id: string; half: { x: number; z: number }; roof: number } {
    return { car: { root: this.root, setDoor: (k, v) => this.setDoor(k, v) }, seats: this.seats(), speed: this.sim.speed, id: 'kestrel', half: PLANE_HALF, roof: PLANE_ROOF }
  }

  /** A COPY to draw another player's plane (co-op — Remotes.ts): the same meshes and materials (shared), still — the
   *  damage pieces and the hulls left out, the prop drawn as its blur (it's flying); its doors open as their passengers
   *  climb in (setDoor, as ours). */
  copy(): { root: GFX.Group; setDoor: (k: number, v: number) => void } | null {
    if (!this.ready) return null
    const doors = new Map<string, GFX.Object3D>()
    const mirror = (o: GFX.Object3D): GFX.Object3D | null => {
      const m = o as GFX.Mesh, kind = o.userData?.kind
      if (kind === 'collider' || o.name === 'prop') return null
      if (m.isMesh && !o.visible && o.name !== 'prop_disc') return null
      const n: GFX.Object3D = m.isMesh ? new GFX.Mesh(m.geometry, m.material) : new GFX.Group()
      n.name = o.name; n.position.copy(o.position); n.quaternion.copy(o.quaternion); n.scale.copy(o.scale)
      if (o.name.startsWith('door_') && this.hinges.has(o.name)) { n.quaternion.copy(this.hinges.get(o.name)!.rest); doors.set(o.name, n) }
      for (const c of o.children) { const k = mirror(c); if (k) n.add(k) }
      return n
    }
    const g = new GFX.Group()
    for (const c of this.root.children) { const k = mirror(c); if (k) g.add(k) }
    const q = new GFX.Quaternion()
    const setDoor = (k: number, v: number) => {
      const name = Plane.DOORS[k], d = name && doors.get(name), h = name && this.hinges.get(name)
      if (!d || !h) return
      d.quaternion.copy(h.rest).multiply(q.setFromAxisAngle(h.axis, v * (k === 2 ? 85 : 75) * DEG))
    }
    return { root: g, setDoor }
  }

  /** (the frustum: drawn or not — a plane is small far away) */
  cull(view: GFX.Frustum): void {
    if (!this.ready) return
    const v = view.intersectsSphere(SPHERE.set(this.pos, 7.5) as unknown as GFX.Sphere)
    this.root.visible = v
  }
}
const TMP = new GFX.Vector3(), TMP2 = new GFX.Vector3()
/** (a passenger's way round to the far door — Seats / main.ts boardOther: under the wing, round the nose — and the
 *  cabin's headliner over the CG, for the first-person eye) */
export const PLANE_HALF = { x: 1.5, z: 2.9 }
export const PLANE_ROOF = 0.86
const AXIS_Z_NEG = new GFX.Vector3(0, 0, -1)
const SPHERE = { center: new GFX.Vector3(), radius: 7.5, set(c: GFX.Vector3, r: number) { this.center.copy(c); this.radius = r; return this } }

// -------------------------------------------------------------------------------------------------------- the HUD
/** THE FLIGHT HUD (bottom right, the game's look: near-black, square, condensed upper-case, the amber accent): the
 *  airspeed (kt), the height (m over the ground and above the sea), the climb, the power, the flaps; the warnings
 *  (STALL, PULL UP, the engine off, the flaps too fast); the keys once when you board. Touch: a stick, the throttle,
 *  the brakes. */
export class PlaneHud {
  private readonly el: HTMLDivElement
  private readonly rows: Record<string, HTMLSpanElement> = {}
  private readonly warn: HTMLDivElement
  private readonly msg: HTMLDivElement
  private msgT = 0
  private helpEl: HTMLDivElement | null = null
  constructor() {
    const el = (this.el = document.createElement('div'))
    el.className = 'oth-plane-hud'
    el.innerHTML = `<div class="ph-title">KESTREL</div>`
    for (const [k, label] of [['spd', 'Airspeed'], ['alt', 'Height'], ['vs', 'Climb'], ['thr', 'Power'], ['flp', 'Flaps'], ['hdg', 'Heading']] as const) {
      const r = document.createElement('div'); r.className = 'ph-row'
      r.innerHTML = `<span class="ph-k">${label}</span><span class="ph-v"></span>`
      el.appendChild(r)
      this.rows[k] = r.querySelector('.ph-v') as HTMLSpanElement
    }
    this.warn = document.createElement('div'); this.warn.className = 'ph-warn'; el.appendChild(this.warn)
    this.msg = document.createElement('div'); this.msg.className = 'ph-msg'; el.appendChild(this.msg)
    el.style.display = 'none'
    const css = document.createElement('style')
    css.textContent = `
.oth-plane-hud{position:fixed;right:18px;bottom:18px;z-index:30;min-width:210px;padding:10px 12px;background:rgba(10,10,10,.82);color:#eee;font:600 13px/1.35 'Barlow Condensed','Oswald',system-ui,sans-serif;text-transform:uppercase;letter-spacing:.06em;border-left:3px solid #f5a623;pointer-events:none}
.oth-plane-hud .ph-title{color:#f5a623;font-size:12px;margin-bottom:4px}
.oth-plane-hud .ph-row{display:flex;justify-content:space-between;gap:14px}
.oth-plane-hud .ph-k{color:#9a9a9a}
.oth-plane-hud .ph-v{font-size:17px;font-variant-numeric:tabular-nums}
.oth-plane-hud .ph-warn{color:#ff4d3a;font-size:16px;min-height:0}
.oth-plane-hud .ph-msg{color:#f5a623;font-size:14px}
.oth-plane-help{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:30;padding:10px 16px;background:rgba(10,10,10,.85);color:#ddd;font:600 13px/1.6 'Barlow Condensed','Oswald',system-ui,sans-serif;text-transform:uppercase;letter-spacing:.05em;border-top:3px solid #f5a623;pointer-events:none;max-width:min(92vw,760px);text-align:center}
.oth-plane-help b{color:#f5a623;font-weight:700}
body.oth-flying #drive .spd, body.oth-flying .oth-gears{display:none!important}
.oth-touch .pl{display:none}
/* (riding along in someone's plane or car: nothing to drive — the pads away, the round door button stays) */
.oth-touch.rider button,.oth-touch.rider .oth-stick{display:none!important}
/* (flying on a touch screen — the game's own pad: its stick the yoke, GAS / BRAKE the power, two flap pads; the
   steering pads and sprint away; the flight HUD a slim strip under the compass) */
body.oth-flying .oth-touch .oth-stick{display:block}
body.oth-flying .oth-touch [data-k=left],body.oth-flying .oth-touch [data-k=right],body.oth-flying .oth-touch .oth-sprint,body.oth-flying .oth-touch [data-k=hop],body.oth-flying .oth-touch .bk{display:none!important}
body.oth-flying .oth-touch .pl{display:grid}
body.oth-flying .oth-touch [data-k=gas],body.oth-flying .oth-touch [data-k=brake]{font-size:0}
body.oth-flying .oth-touch [data-k=gas]::after{content:'POWER';font-size:15px}
body.oth-flying .oth-touch [data-k=brake]::after{content:'SLOW';font-size:13px}
.oth-touch .pl[data-key=KeyG]{right:calc(16px + env(safe-area-inset-right));bottom:calc(122px + env(safe-area-inset-bottom));width:60px;height:46px;font-size:12px}
.oth-touch .pl[data-key=KeyB]{right:calc(84px + env(safe-area-inset-right));bottom:calc(122px + env(safe-area-inset-bottom));width:60px;height:46px;font-size:12px}
body.touch .oth-plane-hud{right:auto;bottom:auto;left:50%;top:calc(76px + env(safe-area-inset-top));transform:translateX(-50%);display:flex;gap:12px;align-items:baseline;min-width:0;padding:4px 10px;font-size:10px;border-left:0;border-bottom:2px solid #f5a623;white-space:nowrap}
body.touch .oth-plane-hud .ph-title,body.touch .oth-plane-hud .ph-row:last-of-type{display:none}
body.touch .oth-plane-hud .ph-row{gap:4px}
body.touch .oth-plane-hud .ph-v{font-size:13px}
body.touch .oth-plane-help{display:none}
`
    document.head.appendChild(css)
    document.body.appendChild(el)
  }
  show(on: boolean): void {
    this.el.style.display = on ? '' : 'none'
    document.body.classList.toggle('oth-flying', on)
    if (!on && this.helpEl) { this.helpEl.remove(); this.helpEl = null }
  }
  flash(m: string): void { this.msg.textContent = m; this.msgT = 2.2 }
  help(): void {
    if (this.helpEl) this.helpEl.remove()
    const h = (this.helpEl = document.createElement('div'))
    h.className = 'oth-plane-help'
    h.innerHTML = `<b>Shift</b> / <b>X</b> throttle &nbsp; <b>W</b> / <b>S</b> nose down / up &nbsp; <b>A</b> / <b>D</b> roll · steer &nbsp; <b>Z</b> / <b>C</b> rudder<br><b>G</b> / <b>B</b> flaps &nbsp; <b>Space</b> brakes &nbsp; <b>I</b> engine &nbsp; <b>V</b> view &nbsp; <b>F</b> get out &nbsp; <b>R</b> reset · Take off: flaps 1–2 notches, full power, ease back at ~55 kt`
    document.body.appendChild(h)
    setTimeout(() => { if (this.helpEl === h) { h.remove(); this.helpEl = null } }, 12000)
  }
  private t = 0
  update(s: FlightSim, map: MapData, aids: Aids): void {
    const now = performance.now() / 1000, dt = Math.min(0.1, now - (this.t || now))
    this.t = now
    if (this.msgT > 0 && (this.msgT -= dt) <= 0) this.msg.textContent = ''
    const kt = s.airspeed / KT, agl = s.p.y - 1.35 - map.height(s.p.x, s.p.z)
    this.rows.spd.textContent = `${kt.toFixed(0)} kt`
    this.rows.alt.textContent = `${Math.max(0, agl).toFixed(0)} m · ${(s.p.y * 3.281).toFixed(0)} ft`
    this.rows.vs.textContent = `${s.v.y >= 0 ? '+' : ''}${(s.v.y * 196.85).toFixed(0)} ft/min`
    this.rows.thr.textContent = s.engine ? `${Math.round(s.ctl.throttle * 100)}% · ${Math.round(s.rpm / 10) * 10} rpm` : 'ENGINE OFF'
    this.rows.flp.textContent = `${Math.round(s.flapDeg)}°${Math.round([0, 10, 20, 40][Math.round(s.ctl.flaps)]) !== Math.round(s.flapDeg) ? ' →' : ''}`
    this.rows.hdg.textContent = `${String(Math.round(((-s.heading * 180) / Math.PI + 360) % 360)).padStart(3, '0')}°`
    // warnings: the stall, the ground closing (FULL aids), flaps too fast, damage
    let w = ''
    if (s.wrecked) w = 'CRASHED'
    else if (s.stalled && !s.grounded) w = 'STALL'
    else if (s.horn) w = 'STALL WARNING'
    else if (aids === 'full' && !s.grounded && s.v.y < -3 && agl / -s.v.y < 6) w = 'PULL UP'
    else if (s.flapDeg > 0.5 && s.airspeed > 90 * KT) w = 'TOO FAST FOR FLAPS'
    else if (!s.engine && !s.grounded) w = 'ENGINE OFF — GLIDE'
    this.warn.textContent = w
  }
}

const GLASS_VERT = /* glsl */ `
out vec3 vWorld;
out vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`
const GLASS_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec3 vWorld;
in vec3 vN;
void main() {
  vec3 V = normalize(uCamPos - vWorld);
  float F = 0.12 + 0.6 * pow(1.0 - abs(dot(normalize(vN), V)), 4.0);
  vec3 c = mix(vec3(0.05, 0.07, 0.08), uSkyHorizon, F);
  gl_FragColor = vec4(applyAtmos(c, vWorld), 0.05 + 0.3 * F);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
/** the prop's blur: a faint dark disc */
const DISC_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec3 vWorld;
in vec3 vN;
void main() {
  gl_FragColor = vec4(applyAtmos(vec3(0.05, 0.05, 0.05), vWorld), 0.04);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
