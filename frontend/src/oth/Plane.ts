import * as GFX from './gfx'
import type * as RAPIER from '@dimforge/rapier3d-compat'
import kestrelUrl from '../assets/models/vehicles/kestrel.lite.glb?url'
import paintUrl from '../assets/models/vehicles/kestrel.paint.jpg?url'
import { onceIn } from '../later'
import kestrelMUrl from '../assets/models/vehicles/kestrel.m.glb?url'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import { SURF, woodMaterial } from './Bridges'
import type { MapData } from './MapData'
import type { Tier } from './quality'
import type { TerrainShadow } from './TerrainShadow'
import type { OthPhysics } from './Physics'
import { group, Groups } from '../physics/PhysicsWorld'
import { EDGE_ON, edgeLine } from './Edge'
import { STRIPS, stripFrame, onAirstrip, yardAt, YARD_R, glideSlope, type Strip } from './Airstrips'
import { TREE_STRIDE, type Trees } from './Trees'
import type { SeatSpot } from './Seats'
import { CarRain, DROPS_GLSL, dropsDrawn } from './Drops'
import { PlaneWreck } from './PlaneWreck'
import { CG, FlightSim, FUEL_TANK, KT, type Aids, type CrashEvent, type FlightEnv, type GroundAt, type V3 } from '../gameplay/aircraft/FlightSim'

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
  /** a wreck burning at x y z (DamageFx.fire) */
  fire?(x: number, y: number, z: number, r: number, flames: number, smoke: number, k: number): void
  sound?(kind: 'crash' | 'glass' | 'boom', k: number): void
  toast?(m: string, ms?: number): void
  /** the world's trees (the analytic trunks and crowns a wing meets) */
  trees?(): Trees | null
  /** the world's wind (m/s, x z) */
  wind?(): { x: number; z: number }
  /** how wet the ground is (0 … 1) */
  wet?(): number
  /** how hard it rains (0 … 1) and how damp the air is (0 … 1 — rain, the ground mist: carb ice) */
  rain?(): number
  humid?(): number
  /** the lamps' hour (0 day … 1 night — the atmosphere's uLamps) */
  lamps?(): number
  /** spoken (the warnings — PULL UP) */
  say?(m: string): void
  /** what you have to pay with (◆) and paying it: the cars' rule — what it costs, or all you have (returns what was paid) */
  coins?(): number
  pay?(cost: number): number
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
  /** what was broken BEFORE THE CRASH (PDMG bits — the step before it): the wreck goes up as that, so the legs and the
   *  wings its own impact tore are thrown too — as the others' copies do (their `pdmg` before the wreck's) */
  private whole = 0
  /** THE WRECK (PlaneWreck.ts): the blast, the parts thrown and lying, the hull charred and smoking — till it's mended */
  readonly wreck: PlaneWreck
  private home = STRIPS.find((s) => s.id === 460) ?? STRIPS[0]
  /** THE LIGHTS (L while flying): auto — the nav lights and the beacon with the engine, the landing light at night low
   *  down; on — all of them; off — none */
  lightMode: 'auto' | 'on' | 'off' = 'auto'
  /** the lenses' brightness (each lamp's own uniform) and the halos */
  private readonly lens = new Map<string, { value: number }>()
  private readonly lampAt = new Map<string, GFX.Vector3>()
  private halo: Halo | null = null
  /** the rain on its glass (Drops.ts — its wet, its drops' clocks) */
  readonly rain = new CarRain()
  /** the landing light lit now (main.ts puts its pool on the ground: beam) */
  landingOn = false
  private lampT = 0
  /** a lens's material: its colour dark, lit by `k` */
  private lensMat(c: [number, number, number]): { mat: GFX.ShaderMaterial; k: { value: number } } {
    const k = { value: 0 }
    const mat = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { ...this.atmos.uniforms, uC: { value: new GFX.Vector3(...c) }, uK: k }, vertexShader: GLASS_VERT, fragmentShader: LENS_FRAG })
    return { mat, k }
  }

  constructor(private readonly map: MapData, private readonly physics: OthPhysics, private readonly atmos: Atmosphere, private readonly shadow: TerrainShadow, private readonly tier: Tier, private readonly farGrid: GFX.Vector4, readonly hooks: PlaneHooks = {}) {
    const env: FlightEnv = { ground: (x, z) => this.ground(x, z), hit: (a, b) => this.hit(a, b), wind: { x: 0, y: 0, z: 0 } }
    this.wreck = new PlaneWreck(map)
    this.sim = new FlightSim(env)
    this.sim.engine = false
    // (fuel burnt 8× faster than real: full tanks last ~35 min at cruise — a long flight across the country, not three
    //  hours of it; docs/PLANE.md «Fuel»)
    this.sim.fuelScale = FUEL_TIME
    this.hud = new PlaneHud()
    // THE KEYS — on the window, in its capture phase: before the game's own (G the hour, C the camp, Space, [ ] …),
    // which are held off while you fly; the touch pads' flap keys come this way too (dispatched at the window)
    const mine = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyZ', 'KeyC', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Numpad8', 'Numpad5', 'KeyG', 'KeyB', 'Space', 'BracketLeft', 'BracketRight', 'KeyI', 'KeyT', 'KeyK', 'KeyH', 'KeyL'])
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
      if (e.code === 'KeyH') this.toggleCarbHeat()
      if (e.code === 'KeyL') { this.lightMode = this.lightMode === 'auto' ? 'on' : this.lightMode === 'on' ? 'off' : 'auto'; this.hud.flash(`Lights ${this.lightMode}`) }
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
    // (its full paint, 0.53 MB, once the player's in — scripts/oth/planepaint.mjs: a 64² stand-in till then, the plane kilometres off)
    if (paint && !small) void onceIn(1500).then(async () => {
      const bmp = await createImageBitmap(await (await fetch(paintUrl)).blob(), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
      const t = new GFX.Texture(bmp)
      t.flipY = false; t.colorSpace = GFX.SRGBColorSpace; t.wrapS = paint!.wrapS; t.wrapT = paint!.wrapT; t.anisotropy = paint!.anisotropy; t.needsUpdate = true
      ;(mat.uniforms.uMap as GFX.IUniform).value = t
    }).catch((e) => console.warn("the plane's paint", e))
    const plain = paint ? woodMaterial(this.atmos, this.shadow, this.tier, this.farGrid) : mat
    // (the cabin's own parts — the panel, the dials, the yokes, the seats, the frame, the liner: lit as an inside is)
    const inside = woodMaterial(this.atmos, this.shadow, this.tier, this.farGrid, undefined, true)
    const CABIN = /^(panel|dials|needle_|card_|yoke_|pedal_|knob_|flapbar|trimwheel|fuelsel|seats|frame|cabin_liner|trim_)/
    // (THE RAIN ON ITS GLASS — the cars' drops, Drops.ts, where they're drawn: beads, runs down it standing, pushed up
    //  the windscreen and back along the side windows by the slipstream as it goes; no wipers on a light plane)
    const drops = dropsDrawn()
    if (drops) (this.rain.uniforms.uWipA.value as GFX.Vector4).set(0, -1e4, 0, -1)
    const glass = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { ...this.atmos.uniforms, ...(drops ? this.rain.uniforms : {}) }, defines: drops ? { DROPS: '' } : {}, vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, transparent: true, depthWrite: false, side: GFX.DoubleSide })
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
      // (the dials and their needles: a faint warm glow from dusk — the panel's lights)
      if (/^(dials|needle_|card_)/.test(o.name)) (g.attributes.glow.array as Float32Array).fill(2 * SURF.plain + 0.14)
      m.material = CABIN.test(o.name) ? inside : (m.material as GFX.MeshStandardMaterial).map && g.attributes.uv ? mat : plain
      // THE LAMPS' LENSES: their own colour, lit as the lamps are (lights)
      const lc = LAMP_COL[o.name]
      if (lc) { const l = this.lensMat(lc); m.material = l.mat; this.lens.set(o.name, l.k) }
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
    // the lamps' HALOS (a quad each, facing the eye) — at the lenses
    // (each lens in the root's own frame — the CG's: read with the root put at the origin, unturned)
    const rp = this.root.position.clone(), rq = this.root.quaternion.clone()
    this.root.position.set(0, 0, 0); this.root.quaternion.identity(); this.root.updateMatrixWorld(true)
    for (const n of Object.keys(LAMP_COL)) { const o = this.parts.get(n); if (o) this.lampAt.set(n, o.getWorldPosition(new GFX.Vector3())) }
    this.root.position.copy(rp); this.root.quaternion.copy(rq); this.root.updateMatrixWorld(true)
    this.halo = makeHalo(this.lampAt)
    if (this.halo) this.root.add(this.halo.mesh)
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
      this.hullPoints.push(pts)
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
    // (a lake: its surface carries it — FLOATING ~20 s, nose down, then it goes under: the surface it rests on let down to
    //  the bed)
    if (wl !== null && wl > h) { g.h = Math.max(h, wl - Math.max(0, this.sim.waterT - 20) * 0.6); g.nx = 0; g.ny = 1; g.nz = 0; g.water = true; g.mu = 0.3; g.rr = 0.4; return g }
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
    // (in the air, the playable land's walls left out — docs/EDGE.md: flown low into one, it struck like a cliff; it's
    //  turned back before the line instead. On the ground they stand, as for a car)
    const walls = EDGE_ON && !this.sim.grounded ? this.physics.edgeWalls : null
    const h = this.physics.pw.world.castRayAndGetNormal(r, L, true, undefined, group(0xffff, Groups.Static | Groups.StaticMesh | Groups.Place), undefined, this.body ?? undefined, walls ? (c) => c.parent() !== walls : undefined)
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
    this.putAt.set(x, 0, z)
  }
  /** where it was last put out (its bay, or towed in by R) */
  private readonly putAt = new GFX.Vector3(NaN, 0, NaN)
  /** CO-OP: moved off where it was put out — flown somewhere, or taxied 20 m: shown to the others parked where it is
   *  now (a plane still in its bay isn't — every player has one waiting there, the bays in one another's way) */
  get awayFromBay(): boolean { return !(Math.hypot(this.sim.p.x - this.putAt.x, this.sim.p.z - this.putAt.z) < 20) }
  /** CO-OP: which bay this player's plane parks in (main.ts — by the player's number): side by side across the strip's
   *  start, away from the hangar (12 m apart — a wing is 11), rows of three further in. */
  bay = 0
  park(bay: number): void {
    this.bay = bay
    if (!this.ready || this.flying) return
    const k = ((bay % 6) + 6) % 6
    this.placeOn(this.home, -this.home.length / 2 + 60 + 45 * Math.floor(k / 3), -12 * (k % 3))
  }
  /** CO-OP: the pilot dropped out in the air and we take the controls (main.ts takeOverPlane): our plane put where
   *  theirs was (its CG, its turn), flying at its velocity, broken as theirs was; the engine running (unless it can't). */
  takeOver(p: GFX.Vector3, q: GFX.Quaternion, v: GFX.Vector3, dmg: number): void {
    const s = this.sim
    s.repair()
    this.setDamage(dmg)
    s.p.x = p.x; s.p.y = p.y; s.p.z = p.z
    s.q = { x: q.x, y: q.y, z: q.z, w: q.w }
    s.v.x = v.x; s.v.y = v.y; s.v.z = v.z
    s.w.x = s.w.y = s.w.z = 0
    s.jumped()
    s.airborne = 1
    s.ctl.throttle = 0.7; s.ctl.flaps = 0; s.flapDeg = 0; s.ctl.trim = 0
    s.engine = !s.propBent && !s.wrecked && !s.inWater
    s.rpm = s.engine ? 2300 : 900
    this.wreckT = -1
    this.thrown = false
    this.snap()
  }
  /** R: back on the nearest strip's start, whole — the engine running if you're in it (the cars' recovery). */
  reset(): void {
    let best = this.home, bd = Infinity
    for (const s of STRIPS) { const d = Math.hypot(s.x - this.sim.p.x, s.z - this.sim.p.z); if (d < bd) { bd = d; best = s } }
    // (TOWED IN — the cars' rule: what's broken mended at the strip's hangar, for what it costs and the tow, or for all
    //  you have; the fuel as it was, at least a quarter)
    const cost = this.repairCost(), fuel = [Math.max(this.sim.fuel[0], FUEL_TANK / 4), Math.max(this.sim.fuel[1], FUEL_TANK / 4)]
    const paid = cost > 0 ? (this.hooks.pay?.(cost + TOW) ?? 0) : 0
    this.placeOn(best, -best.length / 2 + 40)
    this.sim.fuel[0] = fuel[0]; this.sim.fuel[1] = fuel[1]
    if (this.flying) { this.sim.engine = true; this.sim.rpm = 700 }
    this.thrown = false
    this.hooks.toast?.(cost > 0 ? `Towed to ${best.name} and mended${paid ? `   −${paid} ◆` : ''}` : `Back on ${best.name}`, 3500)
  }
  /** WHAT MENDING IT COSTS (◆ — PLANE.md «Repairs»): each broken part's price; a wreck or a drowned one, a new airframe. */
  repairCost(): number {
    const b = this.damageBits
    if (b & (PDMG.wreck | PDMG.water)) return PRICE.airframe
    let c = 0
    for (const k of [0, 2]) c += b & (2 << k) ? PRICE.leg : b & (1 << k) ? PRICE.bent : 0
    if (b & PDMG.tail) c += PRICE.bent
    if (b & PDMG.wingL) c += PRICE.wing
    if (b & PDMG.wingR) c += PRICE.wing
    if (b & PDMG.prop) c += PRICE.prop
    if (b & PDMG.elevator) c += PRICE.elevator
    return c
  }
  /** REPAIR at a strip's hangar (stopped in its yard — the wheel's REPAIR): mended for what it costs, or all you have. */
  repair(): void {
    const cost = this.repairCost()
    if (!cost) { this.hooks.toast?.('Nothing to repair'); return }
    if (!this.yard || !this.canLeave) { this.hooks.toast?.('Repairs at a strip\u2019s hangar — stop in its yard'); return }
    const paid = this.hooks.pay?.(cost) ?? 0
    const keep = [this.sim.fuel[0], this.sim.fuel[1]], was = this.sim.engine
    this.sim.repair()
    this.sim.engine = was && this.flying
    this.sim.fuel[0] = keep[0]; this.sim.fuel[1] = keep[1]
    this.wreckT = -1
    this.showDamage()
    this.hooks.toast?.(`Kestrel repaired at ${this.yard.name}${paid ? `   −${paid} ◆` : ''}`, 3500)
  }
  /** The nearest strip's yard (x, z) and the strip (a harness; the GPS to it). */
  nearestYard(): { x: number; z: number; strip: Strip } {
    let best = this.home, bd = Infinity
    for (const s of STRIPS) { const d = Math.hypot(s.x - this.sim.p.x, s.z - this.sim.p.z); if (d < bd) { bd = d; best = s } }
    const [x, z] = yardAt(this.map, best)
    return { x, z, strip: best }
  }
  /** The strip whose yard it stands in (stopped there: refuelled, repairs offered) — null: none. */
  yard: Strip | null = null
  private fuelSaid = 0
  private yardWork(dt: number): void {
    const s = this.sim
    this.yard = null
    if (!s.grounded || s.speed > 1.5) return
    for (const st of STRIPS) {
      const [x, z] = yardAt(this.map, st)
      if (Math.hypot(x - s.p.x, z - s.p.z) < YARD_R) { this.yard = st; break }
    }
    if (!this.yard) return
    // REFUELLED from its drums / its tank (4 gal a second, both tanks)
    if (s.fuelTotal < FUEL_TANK * 2 - 0.05) {
      s.fuel[0] = Math.min(FUEL_TANK, s.fuel[0] + 2 * dt); s.fuel[1] = Math.min(FUEL_TANK, s.fuel[1] + 2 * dt)
      if (this.flying && performance.now() - this.fuelSaid > 2500) { this.fuelSaid = performance.now(); this.hud.flash(s.fuelTotal >= FUEL_TANK * 2 - 0.1 ? 'Tanks full' : 'Refuelling…') }
    }
  }
  // ---- THE WEATHER ON IT (PLANE.md §8): the world's wind, gusting (more in rain), the ridges' lift on their windward
  //      faces and the churn in their lee; the rain on the wing; damp air for carb ice
  private readonly windV: V3 = { x: 0, y: 0, z: 0 }
  private wt = Math.random() * 1000
  private weather(dt: number): void {
    const s = this.sim, m = this.map, w = this.hooks.wind?.() ?? { x: 0, z: 0 }, rain = this.hooks.rain?.() ?? 0
    s.rain = rain
    s.humid = Math.max(rain, this.hooks.humid?.() ?? 0)
    const t = (this.wt += dt), ws = Math.hypot(w.x, w.z)
    const agl = s.p.y - m.height(s.p.x, s.p.z)
    const n = (a: number) => (Math.sin(t * 0.37 + a) + 0.6 * Math.sin(t * 0.91 + a * 2.1) + 0.35 * Math.sin(t * 2.3 + a * 3.7)) / 1.95
    // the gusts: ±15 % of the wind (±45 % in rain), and bumps low down whenever it blows
    const amp = ws * (0.15 + 0.3 * rain) + (agl < 250 ? 0.5 : 0.2) * Math.min(1, ws / 3)
    // the ground's rise along the wind (its slope under the plane, ~100 m upwind): lifts on the face, sinks in the lee
    const ux = ws > 0.1 ? w.x / ws : 0, uz = ws > 0.1 ? w.z / ws : 0, px = s.p.x - ux * 100, pz = s.p.z - uz * 100, e = 30
    const gx = (m.height(px + e, pz) - m.height(px - e, pz)) / (2 * e), gz = (m.height(px, pz + e) - m.height(px, pz - e)) / (2 * e)
    const up = (w.x * gx + w.z * gz) * Math.exp(-Math.max(0, agl) / 250)
    const lee = up < 0 ? Math.min(1, -up / 1.2) : 0
    const W = this.windV
    W.x = w.x + amp * n(0); W.z = w.z + amp * n(1.7)
    W.y = s.grounded ? 0 : up * 0.9 + amp * 0.35 * n(4.1) + lee * 1.4 * n(7.3) * (0.6 + 0.4 * Math.sin(t * 4.3))
    s.env.wind = W
  }
  // ---- THE LIGHTS (PLANE.md §2, §6): nav red / green at the tips, white at the tail, the red beacon on the fin turning,
  //      the landing light in the left wing — the lenses lit, a halo round each; the landing light's pool on the ground
  private lights(dt: number): void {
    const s = this.sim, lamps = this.hooks.lamps?.() ?? 0
    this.lampT += dt
    const run = s.engine && !s.wrecked && !s.inWater && !s.propBent
    const on = this.lightMode === 'on' || (this.lightMode === 'auto' && run)
    const agl = s.p.y - this.map.height(s.p.x, s.p.z)
    this.landingOn = this.flying && (this.lightMode === 'on' || (this.lightMode === 'auto' && run && lamps > 0.1 && agl < 400))
    const day = 0.25 + 0.75 * lamps
    const k = { nav: on ? day : 0, tail: on ? day : 0, beacon: on ? beaconPulse(this.lampT) : 0, landing: this.landingOn ? 1 : 0 }
    const b = this.damageBits
    const set = (n: string, v: number) => { const u = this.lens.get(n); if (u) u.value = v }
    set('lamp_nav_L', b & PDMG.wingL ? 0 : k.nav); set('lamp_nav_R', b & PDMG.wingR ? 0 : k.nav); set('lamp_tail', k.tail); set('lamp_beacon', k.beacon); set('lamp_landing', k.landing)
    this.halo?.set(k.nav, k.tail, k.beacon, k.landing * (0.3 + 0.7 * lamps), !(b & PDMG.wingL), !(b & PDMG.wingR))
  }
  /** The landing light's pool on the ground (the world's painted beams — Atmosphere uHeadL …): main.ts calls it after
   *  the car's lights, while we fly with it lit. */
  beam(u: Record<string, GFX.IUniform>): void {
    const l = this.parts.get('lamp_landing')
    if (!this.landingOn || !l) return
    const p = l.getWorldPosition(TMP), q = this.root.quaternion
    const d = TMP2.set(0, -0.14, -1).normalize().applyQuaternion(q)
    ;(u.uHeadL.value as GFX.Vector4).set(p.x, p.y, p.z, 3.5) // (w: its reach — a landing light's, ~160 m)
    ;(u.uHeadR.value as GFX.Vector3).copy(p).addScaledVector(TMP3.set(1, 0, 0).applyQuaternion(q), 0.4)
    ;(u.uHeadDir.value as GFX.Vector3).copy(d)
    ;(u.uHeadUp.value as GFX.Vector3).set(0, 1, 0).applyQuaternion(q)
  }
  // ---- THE LANDING GUIDE (aids FULL / STANDARD — PLANE.md §3 HUD): the nearest strip ahead, flown the way it lands;
  //      its touchdown point 60 m in from the threshold, its glide slope down to it (3.5°, steeper over hills — Airstrips.glideSlope), the centre line
  guide(): Guide | null {
    const s = this.sim
    const vx = s.v.x, vz = s.v.z, vh = Math.hypot(vx, vz)
    if (vh < 15) return null
    let best: Guide | null = null
    for (const st of STRIPS) {
      const f = stripFrame(st)
      for (const sg of [1, -1]) {
        const slope = glideSlope(this.map, st, sg)
        if (slope === null) continue
        const dx = f.ux * sg, dz = f.uz * sg
        // (flown along it: our track within 60° of its way in)
        if ((vx * dx + vz * dz) / vh < 0.5) continue
        const [tx, tz] = f.at(sg * (-st.length / 2 + 60), 0)
        const rx = tx - s.p.x, rz = tz - s.p.z
        const along = rx * dx + rz * dz, across = -rx * dz + rz * dx
        if (along < -st.length * 0.8 || along > 6000) continue
        const d = Math.hypot(rx, rz)
        if (best && d > best.dist) continue
        const th = this.map.height(tx, tz), h = s.p.y - 1.35 - th
        const want = Math.max(0, along) * Math.tan(slope * DEG)
        best = { slope, name: st.name, dist: d, along, glide: Math.max(-1, Math.min(1, (h - want) / Math.max(12, Math.abs(along) * 0.035))), side: Math.max(-1, Math.min(1, across / Math.max(10, Math.abs(along) * 0.05))), h, onStrip: along < 0 }
      }
    }
    return best
  }
  private pullT = 0
  private warnings(dt: number, g: Guide | null): void {
    const s = this.sim
    this.pullT -= dt
    if (this.aids !== 'full' || s.grounded || s.wrecked) return
    const agl = s.p.y - 1.35 - this.map.height(s.p.x, s.p.z)
    // (PULL UP: the ground within ~6 s at this sink — not on a strip's approach, on its path)
    const approach = g && g.dist < 2500 && Math.abs(g.side) < 0.8 && g.glide > -0.8
    if (s.v.y < -3 && agl / -s.v.y < 6 && !approach && this.pullT <= 0) { this.pullT = 2.5; this.hooks.say?.('Pull up') }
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
  /** THE TRACK FLOWN (x, z pairs — the map draws it): a point every 2 s of this flight, the last ~1 h 40 min of it */
  readonly track: number[] = []
  private trackT = 0
  /** THE GPS THROUGH THE AIR (the map): straight to (x, z) — or, a strip there, onto its centre line: 1.5 km out on
   *  it, its threshold, its touchdown point (flown the way it lands). */
  wayTo(x: number, z: number): [number, number][] {
    const p = this.pos, out: [number, number][] = [[p.x, p.z]]
    let st: Strip | null = null
    for (const s of STRIPS) if (Math.hypot(s.x - x, s.z - z) < 300) st = s
    if (!st) { out.push([x, z]); return out }
    const f = stripFrame(st), near = (p.x - st.x) * f.ux + (p.z - st.z) * f.uz < 0 ? 1 : -1
    // (its way in: the one its hills let it be landed, else — either — the end nearer us)
    const sg = glideSlope(this.map, st, near) !== null || glideSlope(this.map, st, -near) === null ? near : -near
    out.push(f.at(sg * (-st.length / 2 - 1500), 0), f.at(sg * (-st.length / 2), 0), f.at(sg * (-st.length / 2 + 60), 0))
    return out
  }
  board(): void {
    this.track.length = 0 // (a new flight: a new track)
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
  toggleCarbHeat(): void {
    if (this.aids !== 'off') { this.hud.flash('Carb heat: automatic (flight aids)'); return }
    this.sim.carbHeat = !this.sim.carbHeat
    this.hud.flash(this.sim.carbHeat ? 'Carb heat ON' : 'Carb heat off')
  }
  toggleEngine(): void {
    if (this.sim.propBent || this.sim.wrecked) { this.hooks.toast?.('The prop is bent — R: towed to the nearest strip and mended'); return }
    if (!this.sim.engine && this.sim.fuelTotal <= 0.05) { this.hooks.toast?.('The tanks are dry — a strip\u2019s yard refuels you'); return }
    if (!this.sim.engine && this.sim.carbIce > 0.6) { this.hooks.toast?.('Still iced — give the engine\u2019s heat a moment'); return }
    if (!this.sim.engine && this.sim.inWater) { this.hooks.toast?.('The engine is drowned'); return }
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
    this.weather(dt)
    this.yardWork(dt)
    this.prevP.copy(this.curP); this.prevQ.copy(this.curQ)
    // (what was broken before this step — the crash's own step tears the legs and the wings: the blast throws them)
    if (!s.wrecked) this.whole = this.damageBits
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
    // A GAMEPAD (PLANE.md §5): the left stick the yoke (back: the nose up), the bumpers the rudder, the right trigger
    // more power and the left less (on the ground, the power off: the brakes), B the brakes, the d-pad the flaps, Y the
    // engine — a stick's own travel, not eased
    const gp = this.pad()
    if (gp) {
      const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88)
      const lx = dz(gp.axes[0] ?? 0), ly = dz(gp.axes[1] ?? 0), bt = (i: number) => gp.buttons[i]?.value ?? 0
      if (lx || ly) { this.stick.pitch = ly; this.stick.roll = lx; want.pitch = ly; want.roll = lx }
      const yw = bt(5) - bt(4)
      if (yw) want.yaw = yw
      const was = this.padWas
      const edge = (i: number) => { const on = bt(i) > 0.5, w = was[i]; was[i] = on; return on && !w }
      if (edge(13)) { c.flaps = Math.min(3, Math.round(c.flaps) + 1); this.hud.flash(`Flaps ${[0, 10, 20, 40][c.flaps]}°`) }
      if (edge(12)) { c.flaps = Math.max(0, Math.round(c.flaps) - 1); this.hud.flash(`Flaps ${[0, 10, 20, 40][c.flaps]}°`) }
      if (edge(3)) this.toggleEngine()
      this.padThr = bt(7) - bt(6)
      this.padBrake = bt(1) > 0.5 || (bt(6) > 0.5 && c.throttle <= 0 && this.sim.grounded)
    } else { this.padThr = 0; this.padBrake = false }
    // (a key is a stick's full travel — eased there over ~0.25 s, back quicker)
    for (const a of ['pitch', 'roll', 'yaw'] as const) {
      const v = this.stick[a], w = want[a], r = (Math.abs(w) > Math.abs(v) ? 4 : 6) * dt
      this.stick[a] = v + Math.max(-r, Math.min(r, w - v))
    }
    c.pitch = this.stick.pitch; c.roll = this.stick.roll; c.yaw = this.stick.yaw
    const up = k.has('KeyW') || t.thr > 0, down = k.has('KeyS') || t.thr < 0
    if (up) c.throttle = Math.min(1, c.throttle + dt * 0.7)
    if (down) c.throttle = Math.max(0, c.throttle - dt * 0.9)
    if (this.padThr) c.throttle = Math.max(0, Math.min(1, c.throttle + this.padThr * dt * (this.padThr > 0 ? 0.7 : 0.9)))
    // (S held with the power off, on the ground: the brakes — as the car's; held on once she's STOPPED, she BACKS UP
    //  — 2026-12-05, the user: "plan wont go back if i clikc s on ground" — the brakes let go, a push back to a walk
    //  (FlightSim Controls.reverse), as a car's reverse after its brake)
    const gv = this.sim.v, stopped = Math.hypot(gv.x, gv.z) < 0.6
    const backing = down && !up && c.throttle <= 0 && this.sim.grounded && !k.has('Space')
    this.backT = backing && (stopped || this.backT > 0) ? this.backT + dt : 0
    c.reverse = this.backT > 0.4 ? Math.min(1, (this.backT - 0.4) * 2) : 0
    c.brake = k.has('Space') || t.brake || this.padBrake || (down && c.throttle <= 0 && this.sim.grounded && c.reverse <= 0) ? 1 : 0
    this.pilot?.(this.sim, dt)
    this.turnBack()
  }
  /** Turning itself back from the map's edge (main.ts: the banner says so — Edge.ts). */
  turning = false
  /**
   * THE EDGE (2026-12-07 — docs/EDGE.md; the user: "plane auto turn back"): airborne, over 25 m up, heading OUTWARD
   * (the velocity's cosine with the outward normal over 0.15) within its turn's room of the line — v² / (g·tan 40°) +
   * 150 m — the ROLL and the PITCH are taken (after the keys, the pad, the touch stick and a harness's hands): a 40°
   * bank (20° under 60 m up) toward the inward heading, the flight path held level (a little up under 80 m). The power
   * and the rudder stay the player's. Let go within 25° of inward, or low.
   */
  private turnBack(): void {
    const s = this.sim
    if (!EDGE_ON || !this.flying || s.grounded) { this.turning = false; return }
    const B = edgeLine(this.map), x = s.p.x, z = s.p.z, v = s.v
    const agl = s.p.y - this.map.height(x, z)
    if (agl < 25) { this.turning = false; return }
    const sp = Math.hypot(v.x, v.z), room = (sp * sp) / (9.81 * Math.tan(40 * DEG)) + 150
    // (inward: from each side within its room — a corner's two together)
    let ix = B - Math.abs(x) < room ? -Math.sign(x) : 0, iz = B - Math.abs(z) < room ? -Math.sign(z) : 0
    if (!ix && !iz) { this.turning = false; return }
    const il = Math.hypot(ix, iz); ix /= il; iz /= il
    const outward = -(v.x * ix + v.z * iz) / Math.max(1, sp)
    if (!this.turning && outward < 0.15) return
    // (the heading facing inward — the cars' way: forward (−sin h, −cos h); a right bank turns the heading DOWN)
    const want = Math.atan2(-ix, -iz), err = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
    if (this.turning && Math.abs(err) < 25 * DEG) { this.turning = false; return }
    this.turning = true
    // THE GROUND ROUND THE TURN: ahead along the way it's going and swung toward the inward heading (1–6 s out) — a
    // hill there, it climbs first and turns gentler (flown low at the line, the level turn met a hillside: edgecheck)
    let need = -1e9
    const hx = v.x / Math.max(1, sp), hz = v.z / Math.max(1, sp)
    for (const sw of [0, 0.5, 1]) {
      // (swung toward inward: the velocity's direction blended with the inward one)
      let dx = hx * (1 - sw) + ix * sw, dz = hz * (1 - sw) + iz * sw
      const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl
      for (const t of [1.5, 3, 4.5, 6]) need = Math.max(need, this.map.height(x + dx * sp * t, z + dz * sp * t) + 45 - s.p.y)
    }
    const maxBank = (agl < 60 || need > 0 ? 20 : 40) * DEG
    const bankWant = Math.max(-maxBank, Math.min(maxBank, -err * 1.5))
    const c = s.ctl
    c.roll = Math.max(-1, Math.min(1, (bankWant - s.bank) * 2.5))
    const v3 = Math.max(1, Math.hypot(v.x, v.y, v.z)), gamma = Math.asin(Math.max(-1, Math.min(1, v.y / v3)))
    let pitch = Math.max(-0.4, Math.min(0.4, -gamma * 2))
    if (s.aids !== 'full') pitch += Math.abs(Math.sin(s.bank)) * 0.5
    if (agl < 80) pitch = Math.max(pitch, 0.25)
    if (need > 0) pitch = Math.max(pitch, Math.min(0.8, 0.3 + need / 60))
    c.pitch = Math.max(-1, Math.min(1, pitch))
    // (the stick where it's been put: let go, it eases back from there)
    this.stick.roll = c.roll; this.stick.pitch = c.pitch
  }
  private padThr = 0
  private padBrake = false
  /** how long S has been held on, stopped on the ground (s) — over 0.4 she backs up */
  private backT = 0
  private readonly padWas: boolean[] = []
  private pad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null
    for (const g of navigator.getGamepads()) if (g && g.connected && g.axes.length >= 2) return g
    return null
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
        if (this.flying) H.toast?.(e.state === 'gone' ? 'A gear leg broke off — R: towed to a strip and mended' : 'Hard landing — a gear leg is bent', 3500)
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
      case 'fuel': { if (this.flying) H.toast?.('OUT OF FUEL — the engine has stopped: glide to a strip (its yard refuels you)', 5000); break }
      case 'ice': { if (this.flying) H.toast?.('The engine stopped — CARBURETTOR ICE. Carb heat (H), wait, then I', 5000); break }
      case 'elevator': { H.sound?.('crash', 0.7); if (this.flying) H.toast?.('FLUTTER — the elevator tore off (past Vne)', 4000); break }
      case 'hit': { H.burst?.('metal', e.at.x, e.at.y, e.at.z, v.x * 0.3, 2, v.z * 0.3, Math.min(14, 3 + e.speed)); H.sound?.('crash', Math.min(1, e.speed / 20)); break }
      case 'scrape': { H.puff?.(e.at.x, e.at.y, e.at.z, 1.2, 3); break }
      case 'water': { H.puff?.(P.x, P.y, P.z, 4, 14, [0.82, 0.86, 0.88]); if (this.flying) H.toast?.('DITCHED — it floats a little while: F to swim ashore (R: towed out and mended)', 5000); break }
      case 'wreck': {
        H.burst?.('metal', P.x, P.y, P.z, v.x * 0.4, 4, v.z * 0.4, 30)
        H.burst?.('glass', P.x, P.y + 0.6, P.z, v.x * 0.4, 3, v.z * 0.4, 20)
        H.sound?.('crash', 1)
        this.wreckT = 0
        if (this.flying) H.toast?.('CRASHED — R: towed to a strip and mended · or back home, whole, in 5 min', 5000)
        break
      }
    }
  }
  /** The pieces as the damage says: the bent and torn ones swapped in, what's gone hidden. */
  private showDamage(): void {
    const P = this.parts
    if (!this.sim.wrecked) this.wreck.clear()   // (mended or towed: the wreck's pieces gone, its parts back)
    showParts((n, v) => { const o = P.get(n); if (o) o.visible = v }, this.damageBits)
  }
  /** WHAT'S BROKEN, as bits (PDMG — co-op's `pdmg`: the others' copy of our plane shows it). */
  get damageBits(): number {
    const s = this.sim
    let b = 0
    for (const [i, k] of [[0, 0], [1, 2]] as const) b |= s.gear[i] === 'bent' ? 1 << k : s.gear[i] === 'gone' ? 2 << k : 0
    if (s.gear[2] === 'gone') b |= PDMG.tail
    if (s.surfaces[1].whole <= 0) b |= PDMG.wingL
    if (s.surfaces[3].whole <= 0) b |= PDMG.wingR
    if (s.propBent) b |= PDMG.prop
    if (s.elevatorGone) b |= PDMG.elevator
    if (s.wrecked) b |= PDMG.wreck
    if (s.inWater) b |= PDMG.water
    return b
  }
  /** (co-op: the pilot dropped and we take over — the plane as theirs was broken) */
  setDamage(b: number): void {
    const s = this.sim
    for (const [i, k] of [[0, 0], [1, 2]] as const) s.gear[i] = b & (2 << k) ? 'gone' : b & (1 << k) ? 'bent' : 'ok'
    s.gear[2] = b & PDMG.tail ? 'gone' : 'ok'
    s.surfaces[1].whole = b & PDMG.wingL ? 0 : 1
    s.surfaces[3].whole = b & PDMG.wingR ? 0 : 1
    s.propBent = !!(b & PDMG.prop); s.elevatorGone = !!(b & PDMG.elevator); s.wrecked = s.stripped = !!(b & PDMG.wreck); s.inWater = !!(b & PDMG.water)
    this.showDamage()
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
      if (this.wreckT > 0.4 && !this.thrown) {
        this.thrown = true
        // (GTA SA's: it goes up — the fireballs, its parts torn off and thrown, the hull charred — PlaneWreck.ts)
        const af = this.parts.get('airframe'), v = this.sim.v
        // (what's thrown is gone from the airframe the sim flies too: it lies on its belly, its wings' stubs — FlightSim STRIPPED)
        const s = this.sim
        s.gear[0] = s.gear[1] = s.gear[2] = 'gone'; s.surfaces[1].whole = 0; s.surfaces[3].whole = 0; s.stripped = true
        if (af && this.root.parent) {
          const P = this.parts
          showParts((n, vis) => { const o = P.get(n); if (o) o.visible = vis }, this.whole | PDMG.wreck)
          this.wreck.blow(P, af, v.x, v.y, v.z, this.root.parent, (x, y, z) => this.hooks.explode?.(x, y, z))
        } else this.hooks.explode?.(this.pos.x, this.pos.y + 0.5, this.pos.z)
        this.showDamage()
        this.hooks.sound?.('boom', 1)
      }
    }
    this.wreck.update(dt, this.hooks.fire)
    // BACK HOME (2026-12-07 — the user: "once the plane crashes, after 5 min it must respawn to its original place"):
    // a wreck lies RESPAWN_S, then the plane stands whole in its bay on its home strip again — free (R before then:
    // towed in, for what mending costs); the wreck's pieces go with it (placeOn → showDamage → wreck.clear)
    if (this.wreckT > RESPAWN_S && !this.flying) {
      this.park(this.bay)
      this.hooks.toast?.(`Your plane is back on ${this.home.name}, whole`, 4500)
    }
    this.chaseSim.heading = this.sim.heading
    this.chaseSim.speed = this.sim.speed
    this.lights(dt)
    if (this.flying && (this.trackT -= dt) <= 0) { this.trackT = 2; this.track.push(this.pos.x, this.pos.z); if (this.track.length > 6000) this.track.splice(0, 2) }
    // (its glass wets in the rain — the drops' clocks run with its speed through the air)
    if (this.root.visible) this.rain.update(dt, this.atmos, this.sim.grounded ? this.sim.speed : this.sim.airspeed, null, this.pos.y - CG.y)
    if (this.flying) {
      const g = this.aids !== 'off' && !this.sim.grounded ? this.guide() : null
      this.hud.update(this.sim, this.map, this.aids, g, this.yard)
      this.warnings(dt, g)
    }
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
    // the prop: the blades to ~1100 rpm, the blur past it. 2026-12-07 (the user's video — "see these jiggling, fix that"):
    // at idle (700 rpm) the blades were drawn at their true turn, 70° a frame at 60 fps: a strobe, the blade jumping
    // across the screen and seeming to jerk back and forth. Now they're drawn no faster than PROP_SHOWN (a turn a
    // frame of ≤ 15°, smooth), the faint disc round them once the engine turns — the eye reads it as spinning fast
    const shown = Math.min(s.rpm / 60, PROP_SHOWN)
    this.propAngle = (this.propAngle + shown * 2 * Math.PI * dt) % (Math.PI * 2)
    const blur = s.rpm > 1100 && !s.propBent
    const prop = this.parts.get('prop'), discM = this.parts.get('prop_disc')
    if (prop) prop.visible = !blur && !s.propBent
    if (discM) discM.visible = !s.propBent && s.rpm > 300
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
    this.needle('needle_fuelL', s.fuel[0] / FUEL_TANK); this.needle('needle_fuelR', s.fuel[1] / FUEL_TANK)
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
      // (the front seats in over the gear leg's step — the Kestrel's own clips; the back ones as a car's)
      out.push({ seat, door, side, plane: seat === 1, hips: new GFX.Vector3(e.position.x, e.position.y - CG.y, e.position.z - CG.z - 0.15) })
    }
    return out
  }
  /** THE PILOT'S SEAT as a seat (co-op — another player's pilot in or out by the left door, Remotes.doorStep). */
  pilotSpot(): SeatSpot { return { seat: 0, door: 0, side: -1, plane: true, hips: this.seatHips() } }
  /** A door opened (0 … 1) by a passenger's hand (SeatMove) — ours, as drawn. */
  setDoor(k: number, v: number): void {
    if (k === 0) { this.door.L = v; return }
    if (k === 1) this.door.R = v; else this.door.cargo = v
  }
  /** OUR PLANE as the others' passengers see it (Remotes.ourCar while we fly it). */
  seatHost(): { car: { root: GFX.Object3D; setDoor: (k: number, v: number) => void }; seats: SeatSpot[]; speed: number; id: string; half: { x: number; z: number }; roof: number } {
    return { car: { root: this.root, setDoor: (k, v) => this.setDoor(k, v) }, seats: this.seats(), speed: this.sim.speed, id: 'kestrel', half: PLANE_HALF, roof: PLANE_ROOF }
  }

  /** A COPY to draw another player's plane (co-op — Remotes.ts): the same meshes and materials (shared) — the hulls
   *  left out; flown (`flying`), the prop drawn as its blur and spun, parked as it stands; the bent and torn pieces as
   *  their `pdmg` says (`damage`); its doors open as their passengers climb in (setDoor, as ours). */
  copy(): PlaneCopy | null {
    if (!this.ready) return null
    const doors = new Map<string, GFX.Object3D>(), named = new Map<string, GFX.Object3D>(), lens = new Map<string, { value: number }>()
    const mirror = (o: GFX.Object3D): GFX.Object3D | null => {
      const m = o as GFX.Mesh, kind = o.userData?.kind
      if (kind === 'collider' || o.name === 'lamp_halos') return null
      // (the lamps: lenses of its own — lit as THEIR plane's are, not ours)
      const lc = LAMP_COL[o.name], l = m.isMesh && lc ? this.lensMat(lc) : null
      if (l) lens.set(o.name, l.k)
      const n: GFX.Object3D = m.isMesh ? new GFX.Mesh(this.wreck.geometryOf(m), l ? l.mat : m.material) : new GFX.Group()
      n.name = o.name; n.position.copy(o.position); n.quaternion.copy(o.quaternion); n.scale.copy(this.wreck.scaleOf(o))
      // (as it came from the model: the variants hidden, the blur off; the doors shut)
      n.visible = !(kind === 'variant' || o.name === 'prop_disc')
      if (o.name.startsWith('door_') && this.hinges.has(o.name)) { n.quaternion.copy(this.hinges.get(o.name)!.rest); doors.set(o.name, n) }
      if (this.hinges.has(o.name)) n.quaternion.copy(this.hinges.get(o.name)!.rest)
      named.set(o.name, n)
      for (const c of o.children) { const k = mirror(c); if (k) n.add(k) }
      return n
    }
    const g = new GFX.Group()
    for (const c of this.root.children) { const k = mirror(c); if (k) g.add(k) }
    const halo = makeHalo(this.lampAt)
    if (halo) g.add(halo.mesh)
    const q = new GFX.Quaternion()
    const setDoor = (k: number, v: number) => {
      const name = Plane.DOORS[k], d = name && doors.get(name), h = name && this.hinges.get(name)
      if (!d || !h) return
      d.quaternion.copy(h.rest).multiply(q.setFromAxisAngle(h.axis, v * (k === 2 ? 85 : 75) * DEG))
    }
    let bits = -1, fly = false, ang = 0, lt = Math.random()
    const vis = (n: string, v: boolean) => { const o = named.get(n); if (o) o.visible = v }
    // THEIR WRECK (PlaneWreck.ts, as ours): their `pdmg` gains the wreck — 0.4 s on (as on their screen) it goes up here
    // too: the fireballs, the parts thrown (seeded by where it lies — near enough as theirs), the hull charred, burning.
    // Till then it's drawn as it was before (`pre`: what the blast tears off — the legs, the outer wings — still on).
    // First seen wrecked (we came later, or came near): the wreck lying there, the pieces at rest, no fire.
    const wreck = new PlaneWreck(this.map), debris = new GFX.Group()
    let boomT = -1, pre = 0
    const wv = { x: 0, y: 0, z: 0 }
    const show = () => { showParts(vis, boomT >= 0 ? pre | PDMG.wreck : bits, fly) }
    const blow = (quiet: boolean) => {
      const af = named.get('airframe')
      show()   // (as it was before: what's thrown still on, to be copied)
      boomT = -1
      if (af) wreck.blow(named, af, wv.x, wv.y, wv.z, debris, quiet ? null : (x, y, z) => this.hooks.explode?.(x, y, z))
      // (heard as another's car going up is: DamageFx.onEvent's boom)
      if (!quiet) this.hooks.sound?.('boom', 1)
      show()
    }
    const prop = named.get('prop'), spinner = named.get('spinner'), hp = this.hinges.get('prop'), hs = this.hinges.get('spinner')
    return {
      root: g, setDoor, debris,
      damage: (b: number, v?: { vx: number; vy: number; vz: number }) => {
        if (b === bits) return
        const was = bits
        bits = b
        if (b & PDMG.wreck && !wreck.blown && boomT < 0) {
          if (v) { wv.x = v.vx; wv.y = v.vy; wv.z = v.vz }
          // (seen go down: what it had lost before the crash; first seen wrecked: all on, laid out at once)
          if (was >= 0 && !(was & PDMG.wreck)) { pre = was; boomT = 0; show() }
          else { pre = b & ~THROWN; boomT = 0; blow(true) }
          return
        }
        if (!(b & PDMG.wreck)) { boomT = -1; wreck.clear() }   // (mended or towed)
        show()
      },
      gone: () => { boomT = -1; wreck.clear(); debris.removeFromParent() },
      flying: (on: boolean, dt: number) => {
        if (boomT >= 0 && (boomT += dt) > 0.4) blow(false)
        wreck.update(dt, this.hooks.fire)
        if (on !== fly) { fly = on; show() }
        // (THEIR LIGHTS: flown, the nav lights and the beacon on — the engine's running; parked, dark)
        lt += dt
        const day = 0.25 + 0.75 * (this.hooks.lamps?.() ?? 0), nav = on ? day : 0, bc = on ? beaconPulse(lt) : 0
        const set = (n: string, v: number) => { const u = lens.get(n); if (u) u.value = v }
        set('lamp_nav_L', bits & PDMG.wingL ? 0 : nav); set('lamp_nav_R', bits & PDMG.wingR ? 0 : nav); set('lamp_tail', nav); set('lamp_beacon', bc)
        halo?.set(nav, nav, bc, 0, !(bits & PDMG.wingL), !(bits & PDMG.wingR))
        // (the spinner turns with the engine — slowly drawn: a strobe of the real 2 400 rpm)
        if (on && !(bits & PDMG.prop)) { ang = (ang + dt * 9) % (Math.PI * 2); if (spinner && hs) spinner.quaternion.copy(hs.rest).multiply(q.setFromAxisAngle(hs.axis, ang)) }
        else if (prop && hp) prop.quaternion.copy(hp.rest)
      },
    }
  }
  /** THE SHAPE OTHERS MEET (co-op: another's plane is solid in our physics — Remotes.ts): the six hulls' points, in the
   *  root's frame (the CG's). */
  hullPoints: Float32Array[] = []

  /** (the frustum: drawn or not — a plane is small far away) */
  cull(view: GFX.Frustum): void {
    if (!this.ready) return
    const v = view.intersectsSphere(SPHERE.set(this.pos, 7.5) as unknown as GFX.Sphere)
    this.root.visible = v
  }
}
const TMP = new GFX.Vector3(), TMP2 = new GFX.Vector3(), TMP3 = new GFX.Vector3()
/** fuel burnt this many times faster than real (FlightSim.fuelScale) */
const FUEL_TIME = 8
/** REPAIRS (◆ — PLANE.md «Repairs», a car's repair at a shop runs ~100–400): a bent leg / tailwheel, a leg gone, a wing's
 *  outer panel, the prop, the elevator; a wreck or a drowned one — a new airframe. The tow (R) on top. */
const PRICE = { bent: 60, leg: 160, wing: 220, prop: 260, elevator: 140, airframe: 900 }
const TOW = 80
/** a wreck lies this long (s), then the plane is back in its bay on its home strip, whole (Plane.update) */
export const RESPAWN_S = 300
/** the fastest the blades are DRAWN turning (rev/s) — faster strobes (Plane.animate) */
const PROP_SHOWN = 2.5
/** the lamps' lenses: their colours */
const LAMP_COL: Record<string, [number, number, number]> = { lamp_nav_L: [1, 0.06, 0.04], lamp_nav_R: [0.1, 1, 0.3], lamp_tail: [1, 1, 0.95], lamp_beacon: [1, 0.08, 0.05], lamp_landing: [1, 0.95, 0.85] }
/** the beacon on the fin: its turning flash, once a second */
const beaconPulse = (t: number) => Math.pow(Math.max(0, Math.sin(t * Math.PI * 2)), 12)
/** THE LANDING GUIDE's reading (Plane.guide): the strip, how far to its touchdown point (m, and along its way), above
 *  (+) or below the path (−1 … 1), right (+) or left of the centre line (−1 … 1), the height over the touchdown (m). */
export interface Guide { /** its glide slope (°: Airstrips.glideSlope) */ slope: number; name: string; dist: number; along: number; glide: number; side: number; h: number; onStrip: boolean }
/** THE LAMPS' HALOS (one draw): a quad at each lens, turned to the eye, its glow additive — a few metres across far off,
 *  so the nav lights read from a kilometre at night. */
interface Halo { mesh: GFX.Mesh; set: (nav: number, tail: number, beacon: number, landing: number, left: boolean, right: boolean) => void }
function makeHalo(at: Map<string, GFX.Vector3>): Halo | null {
  const names = ['lamp_nav_L', 'lamp_nav_R', 'lamp_tail', 'lamp_beacon', 'lamp_landing']
  const P: number[] = [], C: number[] = [], L: number[] = [], K: number[] = [], I: number[] = []
  names.forEach((n, li) => {
    const p = at.get(n)
    if (!p) return
    const b = P.length / 3, c = LAMP_COL[n]
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(p.x, p.y, p.z); C.push(x, y); L.push(li); K.push(...c) }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3)
  })
  if (!P.length) return null
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(new Float32Array(P), 3))
  g.setAttribute('corner', new GFX.Float32BufferAttribute(new Float32Array(C), 2))
  g.setAttribute('lamp', new GFX.Float32BufferAttribute(new Float32Array(L), 1))
  g.setAttribute('lcol', new GFX.Float32BufferAttribute(new Float32Array(K), 3))
  g.setIndex(I)
  const uK = new GFX.Vector4(), uSide = new GFX.Vector2(1, 1)
  const mesh = new GFX.Mesh(g, new GFX.ShaderMaterial({
    uniforms: { uK: { value: uK }, uSide: { value: uSide } },
    vertexShader: /* glsl */ `
      attribute vec2 corner;
      attribute float lamp;
      attribute vec3 lcol;
      uniform vec4 uK;
      uniform vec2 uSide;
      varying vec2 vC;
      varying vec3 vCol;
      void main() {
        float k = lamp < 0.5 ? uK.x * uSide.x : lamp < 1.5 ? uK.x * uSide.y : lamp < 2.5 ? uK.y : lamp < 3.5 ? uK.z : uK.w;
        vec4 v = viewMatrix * modelMatrix * vec4(position, 1.0);
        // (drawn a little toward the eye: never cut by the wing or the fin it sits in)
        v.xyz += normalize(-v.xyz) * 0.35;
        // (a lamp's glow a hand across up close, growing far off — a few pixels whatever the distance)
        float size = (lamp > 3.5 ? 0.7 : 0.28) + max(-v.z, 0.0) * 0.0045;
        v.xy += corner * size * step(0.002, k);
        vC = corner; vCol = lcol * k;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vC;
      varying vec3 vCol;
      void main() {
        float a = pow(max(0.0, 1.0 - length(vC)), 2.4);
        gl_FragColor = vec4(vCol * a * 1.6, 1.0);
      }`,
    blending: GFX.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false,
  }))
  mesh.name = 'lamp_halos'
  mesh.frustumCulled = false
  return { mesh, set: (nav, tail, beacon, landing, left, right) => { uK.set(nav, tail, beacon, landing); uSide.set(left ? 1 : 0, right ? 1 : 0) } }
}
/** ANOTHER PLAYER'S PLANE as drawn here (Plane.copy). */
export interface PlaneCopy {
  root: GFX.Group
  /** their wreck's thrown pieces (PlaneWreck) — beside the root in the scene, shown with it */
  debris: GFX.Group
  setDoor: (k: number, v: number) => void
  /** their `pdmg`; `v` how it was moving (their wreck's pieces thrown its way) */
  damage: (bits: number, v?: { vx: number; vy: number; vz: number }) => void
  /** each frame it's drawn: flown or parked (their wreck goes up and burns in it) */
  flying: (on: boolean, dt: number) => void
  /** let go: their wreck's pieces gone, its geometry freed */
  gone: () => void
}
/** WHAT'S BROKEN ON A PLANE, as bits (co-op's `pdmg` — the server keeps at most 12: proto.rs PDMG_BITS): bits 0–1 the
 *  left leg bent / gone, 2–3 the right's, then the tailwheel, each wing's outer panel, the prop, the elevator, the wreck,
 *  in the water. */
export const PDMG = { tail: 1 << 4, wingL: 1 << 5, wingR: 1 << 6, prop: 1 << 7, elevator: 1 << 8, wreck: 1 << 9, water: 1 << 10 } as const
/** what the wreck's blast tears off (Plane.update: the legs gone, the tailwheel, the outer wings) — a copy keeps them on
 *  till its blast */
const THROWN = (2 << 0) | (2 << 2) | PDMG.tail | PDMG.wingL | PDMG.wingR
/** The pieces as `bits` say (ours and the copies): the bent and torn ones swapped in, what's gone hidden; `blur` — the
 *  prop drawn as its disc (a copy, flown; ours draws its prop in animate). */
function showParts(vis: (n: string, v: boolean) => void, bits: number, blur?: boolean): void {
  for (const [k, side] of [[0, 'L'], [2, 'R']] as const) {
    const bent = !!(bits & (1 << k)), gone = !!(bits & (2 << k))
    vis(`gear_${side}`, !bent && !gone); vis(`gear_${side}_bent`, bent && !gone); vis(`wheel_${side}`, !gone)
    const torn = !!(bits & (side === 'L' ? PDMG.wingL : PDMG.wingR))
    vis(`wing_${side}_out`, !torn); vis(`wing_${side}_out_torn`, torn); vis(`aileron_${side}`, !torn); vis(`lamp_nav_${side}`, !torn)
    vis(`elevator_${side}`, !(bits & PDMG.elevator))
  }
  vis('tailwheel', !(bits & PDMG.tail)); vis('tailfork', !(bits & PDMG.tail))
  const bentProp = !!(bits & PDMG.prop)
  vis('prop_bent', bentProp)
  vis('glass_windscreen', !(bits & PDMG.wreck)); vis('glass_windscreen_cracked', !!(bits & PDMG.wreck))
  if (bentProp) { vis('prop', false); vis('prop_disc', false) }
  else if (blur !== undefined) { vis('prop', !blur); vis('prop_disc', blur) }
}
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
  private readonly ils: HTMLDivElement
  private readonly msg: HTMLDivElement
  private msgT = 0
  private helpEl: HTMLDivElement | null = null
  constructor() {
    const el = (this.el = document.createElement('div'))
    el.className = 'oth-plane-hud'
    el.innerHTML = `<div class="ph-title">KESTREL</div>`
    for (const [k, label] of [['spd', 'Airspeed'], ['alt', 'Height'], ['vs', 'Climb'], ['thr', 'Power'], ['flp', 'Flaps'], ['fuel', 'Fuel'], ['hdg', 'Heading']] as const) {
      const r = document.createElement('div'); r.className = 'ph-row'
      r.innerHTML = `<span class="ph-k">${label}</span><span class="ph-v"></span>`
      el.appendChild(r)
      this.rows[k] = r.querySelector('.ph-v') as HTMLSpanElement
    }
    // THE LANDING GUIDE (aids FULL / STANDARD): the strip, how far; a square with the path's two bars — the diamond
    // above the middle: you're low, below: high; left / right: the centre line that way (fly toward the diamonds)
    this.ils = document.createElement('div'); this.ils.className = 'ph-ils'
    this.ils.innerHTML = '<div class="ph-ils-t"></div><div class="ph-ils-box"><i class="h"></i><i class="v"></i><b class="gs"></b><b class="loc"></b></div>'
    el.appendChild(this.ils)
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
.oth-plane-hud .ph-ils{display:none;margin-top:6px;border-top:1px solid #333;padding-top:6px}
.oth-plane-hud .ph-ils-t{color:#9a9a9a;font-size:12px;margin-bottom:4px}
.oth-plane-hud .ph-ils-box{position:relative;width:96px;height:96px;margin:0 auto;border:1px solid #555;background:rgba(0,0,0,.35)}
.oth-plane-hud .ph-ils-box i{position:absolute;background:#555}
.oth-plane-hud .ph-ils-box i.h{left:0;right:0;top:50%;height:1px}
.oth-plane-hud .ph-ils-box i.v{top:0;bottom:0;left:50%;width:1px}
.oth-plane-hud .ph-ils-box b{position:absolute;width:10px;height:10px;background:#f5a623;transform:translate(-50%,-50%) rotate(45deg)}
.oth-plane-hud .ph-ils-box b.gs{left:calc(100% - 7px)}
.oth-plane-hud .ph-ils-box b.loc{top:calc(100% - 7px)}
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
body.touch .oth-plane-hud .ph-ils-box{display:none}
body.touch .oth-plane-hud .ph-ils{margin:0;border:0;padding:0}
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
  update(s: FlightSim, map: MapData, aids: Aids, g: Guide | null = null, yard: Strip | null = null): void {
    const now = performance.now() / 1000, dt = Math.min(0.1, now - (this.t || now))
    this.t = now
    if (this.msgT > 0 && (this.msgT -= dt) <= 0) this.msg.textContent = ''
    const kt = s.airspeed / KT, agl = s.p.y - 1.35 - map.height(s.p.x, s.p.z)
    this.rows.spd.textContent = `${kt.toFixed(0)} kt`
    this.rows.alt.textContent = `${Math.max(0, agl).toFixed(0)} m · ${(s.p.y * 3.281).toFixed(0)} ft`
    // (rounded to 10 ft/min first: standing still it flicked "+0" / "-0" with the gear's settling)
    { const vs = Math.round((s.v.y * 196.85) / 10) * 10
      this.rows.vs.textContent = `${vs > 0 ? '+' : vs < 0 ? '−' : ''}${Math.abs(vs)} ft/min` }
    this.rows.thr.textContent = s.engine ? `${Math.round(s.ctl.throttle * 100)}% · ${Math.round(s.rpm / 10) * 10} rpm` : 'ENGINE OFF'
    this.rows.flp.textContent = `${Math.round(s.flapDeg)}°${Math.round([0, 10, 20, 40][Math.round(s.ctl.flaps)]) !== Math.round(s.flapDeg) ? ' →' : ''}`
    this.rows.hdg.textContent = `${String(Math.round(((-s.heading * 180) / Math.PI + 360) % 360)).padStart(3, '0')}°`
    // (the fuel: gallons left and how long at this flow — the game's time)
    { const f = s.fuelTotal, mins = s.fuelFlow > 0.5 ? (f / (s.fuelFlow * s.fuelScale)) * 60 : 0
      this.rows.fuel.textContent = `${f.toFixed(0)} gal${mins ? ` · ${mins >= 60 ? `${Math.floor(mins / 60)} h ${Math.round(mins % 60)}` : Math.round(mins)} min` : ''}` }
    // (the guide: within 6 km of a strip, flown its way)
    if (g && g.dist < 6000 && !g.onStrip) {
      this.ils.style.display = 'block'
      ;(this.ils.firstChild as HTMLElement).textContent = `${g.name} · ${g.dist >= 1000 ? `${(g.dist / 1000).toFixed(1)} km` : `${Math.round(g.dist)} m`}${g.slope > 4 ? ` · ${g.slope.toFixed(1)}° STEEP` : ''}${Math.abs(g.glide) < 0.25 && Math.abs(g.side) < 0.3 ? ' · ON PATH' : ''}`
      const box = this.ils.lastChild as HTMLElement
      ;(box.querySelector('.gs') as HTMLElement).style.top = `${50 + g.glide * 42}%`
      ;(box.querySelector('.loc') as HTMLElement).style.left = `${50 - g.side * 42}%`
    } else this.ils.style.display = 'none'
    if (yard && s.grounded && s.speed < 1.5 && this.msgT <= 0.3) { this.msg.textContent = `${yard.name} — refuelled here; REPAIR on the wheel (Q)`; this.msgT = 0.3 }
    // warnings: the stall, the ground closing (FULL aids), flaps too fast, damage
    let w = ''
    if (s.wrecked) w = 'CRASHED'
    else if (s.stalled && !s.grounded) w = 'STALL'
    else if (s.horn) w = 'STALL WARNING'
    else if (aids === 'full' && !s.grounded && s.v.y < -3 && agl / -s.v.y < 6) w = 'PULL UP'
    else if (s.flapDeg > 0.5 && s.airspeed > 90 * KT) w = 'TOO FAST FOR FLAPS'
    else if (!s.engine && !s.grounded) w = s.fuelTotal <= 0.05 ? 'OUT OF FUEL — GLIDE' : 'ENGINE OFF — GLIDE'
    else if (s.carbIce > 0.3 && s.engine) w = aids === 'off' ? 'ENGINE ROUGH — CARB HEAT (H)' : 'ENGINE ROUGH — ICE'
    else if (s.fuelTotal < 6 && s.engine) w = 'FUEL LOW'
    else if (s.airspeed > 165 * KT) w = 'OVERSPEED'
    this.warn.textContent = w
  }
}

const GLASS_VERT = /* glsl */ `
out vec3 vWorld;
out vec3 vN;
out vec3 vLocal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vLocal = position;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`
const GLASS_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${DROPS_GLSL}
in vec3 vWorld;
in vec3 vN;
in vec3 vLocal;
void main() {
#ifdef DROPS
  vec3 dDlx = dFdx(vLocal), dDly = dFdy(vLocal), dWx = dFdx(vWorld), dWy = dFdy(vWorld);
#endif
  vec3 V = normalize(uCamPos - vWorld);
  vec3 N = normalize(vN);
  float F = 0.12 + 0.6 * pow(1.0 - abs(dot(N, V)), 4.0);
  vec3 c = mix(vec3(0.05, 0.07, 0.08), uSkyHorizon, F);
  float ga = 0.05 + 0.3 * F;
#ifdef DROPS
  // THE RAIN'S DROPS (Drops.ts — the cars' own): each a small lens — from outside the sky on its shoulder, from the
  // seat the world through it turned over; a run's wet thread a film on the pane
  {
    vec3 dTw, dBw;
    vec4 dr = dropsOn(vLocal, dDlx, dDly, dWx, dWy, 1.0, dTw, dBw);
    if (dr.z > 0.003) {
      vec3 lean = dTw * dr.x + dBw * dr.y;
      vec3 Nd = normalize(N + lean * (gl_FrontFacing ? 0.85 : -0.85));
      vec3 Rd = reflect(-V, Nd);
      vec3 dc;
      if (gl_FrontFacing) dc = c * 0.8 + skyColor(vec3(0.0, 1.0, 0.0)) * 0.25;
      else {
        vec3 Ld = normalize(-V - lean * 1.6);
        dc = mix(vec3(0.09, 0.1, 0.07) * (uAmbSky + uSunColor * 0.5), skyColor(normalize(vec3(Ld.x, abs(Ld.y) + 0.02, Ld.z))), smoothstep(-0.2, 0.25, Ld.y));
      }
      dc += uSunColor * pow(max(dot(Rd, uSunDir), 0.0), 90.0) * 1.6;
      c = mix(c, dc, dr.z);
      ga = mix(ga, 0.8, dr.z);
    }
    ga = min(1.0, ga + 0.1 * dr.w);
  }
#endif
  gl_FragColor = vec4(applyAtmos(c, vWorld), ga);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
/** a lamp's lens: its colour dark when off, bright (past white — the bloom) when lit; the haze dims it less (a light) */
const LENS_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
uniform vec3 uC;
uniform float uK;
in vec3 vWorld;
in vec3 vN;
void main() {
  vec3 c = mix(uC * 0.18 + 0.03, uC * 3.2, uK);
  gl_FragColor = vec4(mix(applyAtmos(c, vWorld), c, 0.6 * uK), 1.0);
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
