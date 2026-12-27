import { urlParams } from '../devtools'
import * as GFX from './gfx'
const { mergeGeometries } = GFX
import { carDetailFor, driverDoor, holdVehicle, loadVehicle, type CarDoor, type CockpitPart, type TruckModel } from '../assets/loadModels'
import { VEHICLES, vehicleDef } from '../gameplay/vehicle/catalogue'
import { DAMPERS, resolveSpec } from '../gameplay/vehicle/drivetrain/spec'
import { ARMOUR, fitted, speedLimitKmh, upgradedSpec, type Upgrades } from '../gameplay/vehicle/upgrades'
import { burn } from '../gameplay/vehicle/fuel'
import type { VehicleSpec } from '../gameplay/vehicle/drivetrain/spec'
import { blendRoughness, Surf, type SurfaceMix } from '../gameplay/vehicle/drivetrain/tyre'
import { TruckSim } from '../gameplay/vehicle/VehicleSim'
import { ATMOS_GLSL, FRAG_OUT, LOOK, type Atmosphere } from './Atmosphere'
import { CockpitAnim, dialMaterial, dialTexture, type CockpitState } from './Cockpit'
import DAMAGE from '../../../proto/damage.json'
import { CarDamage, cleanDamageLog, crackU, DAMAGE_ON, type DamageLog, type DamageSnap } from './Damage'
import { CarLamps } from './Lamps'
import { CarRain, DROPS_GLSL, dropsDrawn, dropsFor, MUD_WASH, WIPE_PERIOD, wipeAngle } from './Drops'
import type { Horizon } from './Horizon'
import type { MapData } from './MapData'
import type { OthPhysics } from './Physics'
import type { Tier } from './quality'
import { SHADOW_GLSL, type TerrainShadow } from './TerrainShadow'
import { CarGear } from './Gear'
import { Rig } from './Rig'
import type RAPIER from '@dimforge/rapier3d-compat'
import { group, Groups, STATIC_MESH_FILTER } from '../physics/PhysicsWorld'
import { START_SPOTS } from './start'

// (`?dampers=old`: every car's dampers as before 2026-12-15 — spec.ts DAMPERS; the A/B of the firmer ones)
if (typeof location !== 'undefined' && urlParams().get('dampers') === 'old') DAMPERS.old = true

/** A CRASH your car has just had (Vehicle.onCrash): the change of its velocity where it was hit (m/s), that point and
 *  the way the blow pushed (the world's), the other body (null: the ground, a rock, a tree). */
/** ANOTHER'S CAR, AS OURS PUSHES IT (Vehicle.pushOf — docs/PUSH.md): its weight (kg); `push`: the change of velocity a
 *  step gave it (m/s, the world's x and z) and where the two met (the world's x, z). */
/** ANOTHER PLAYER'S CAR's state as their game told it (co-op — docs/BUGS_1215.md §3): their upgrades of it, its tank
 *  (0 … 1), its damage as its blows (null: whole). */
export interface Foreign { upgrades?: Upgrades; fuel: number; dmg: DamageLog | null }
export interface PushTarget { sid: number; mass: number; push(dvx: number, dvz: number, x: number, z: number): void }
/** (Vehicle.shoved) one other car's pushes on ours, since they began (reset after a quiet second): `lx, lz` what our
 *  own game's meetings gave ours (m/s), `rx, rz` what theirs says it gave, `ax, az` what's been added to make it up;
 *  `qx, qz`, `px, pz` the next to add and where */
interface Ledger { t: number; lx: number; lz: number; rx: number; rz: number; ax: number; az: number; qx: number; qz: number; px: number; pz: number; q: boolean }
export interface Crash { dv: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; other: RAPIER.RigidBody | null }

/**
 * THE 4×4 — the game's vehicles on this map: the same models (assets/loadModels `loadVehicle`) and the same physics
 * (gameplay/vehicle TruckSim + the realistic drivetrain from each car's spec sheet, Simulation handling with full
 * aids and the off-road assist), drawn here with this world's light (ATMOS_GLSL `shade`, the terrain's baked sun
 * shadow) and a soft contact shadow on the ground. The tyres feel this map's surfaces: dirt on the tracks, grass on
 * the meadows, sand/gravel at the water, rock on rock.
 *
 * Controls — keys: W / S gas, brake → reverse, A / D steer, Space handbrake, Shift boost, R back on the wheels, 1 / 2 /
 * 3 the car. Touch: ◀ ▶ steer, GAS / BRAKE, ⟲. The mouse (just moved) or a finger drag orbits the chase camera.
 */
export class Vehicle {
  readonly root = new GFX.Group()
  sim!: TruckSim
  model!: TruckModel
  id = ''
  private readonly wheels: GFX.Object3D[] = []
  private wheelMesh: GFX.InstancedMesh | null = null
  private readonly prevP = new GFX.Vector3()
  private readonly curP = new GFX.Vector3()
  private readonly prevQ = new GFX.Quaternion()
  private readonly curQ = new GFX.Quaternion()
  readonly pos = new GFX.Vector3()
  private readonly uniforms: Record<string, GFX.IUniform>
  private readonly shadow: GFX.Mesh
  private readonly keys = new Set<string>()
  private pedal = 0
  /** THE AUTOPILOT's hand on the controls (main.ts → Autopilot.drive): true = it set them this step. */
  pilot: ((dt: number, sim: TruckSim, manual: boolean, up: number) => boolean) | null = null
  private steerK = 0
  private hold = 0
  /** Touch pedals / steering (−1 … 1), from the on-screen buttons. */
  readonly touch = { gas: 0, brake: 0, left: 0, right: 0 }
  private loading = false
  /** ?paint=rrggbb: the body colour (default: this world's own per car — warm, muted, like the OTH overlanders). */
  paint: string | null = null
  /** The GARAGE's driving settings (settings.ts), applied to every car taken. */
  driving: { manual: boolean; aids: 'off' | 'standard' | 'full'; offroadAssist: boolean } = { manual: false, aids: 'full', offroadAssist: true }
  /** Where the first car stands (a saved journey — save.ts); null: the valley's start. */
  spawnAt: { x: number; z: number; heading: number } | null = null
  private readonly shadowSize = new GFX.Vector3(1, 1, 1)
  private readonly shadowBase: Float32Array

  constructor(private readonly map: MapData, private readonly physics: OthPhysics, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4) {
    this.uniforms = { ...atmos.uniforms, ...shadow.uniforms, uFarGrid: { value: farGrid }, uMap: { value: null }, uPaintMask: { value: null }, uPaint: { value: new GFX.Color(1, 1, 1) }, uMatte: { value: CAR_MATTE }, uSunHere: { value: 1 },
      uCoat: this.coatU, uCoatColor: { value: this.coatColor }, uCarBase: this.baseU, uChar: this.charU, uCrack: crackU, uDoorHide: { value: new GFX.Vector4() }, uGlassSnow: { value: this.glassSnowV }, ...this.rain.uniforms }
    // (the rain's drops on the cars: ULTRA on a PC — Drops.ts)
    dropsFor(tier)
    // PHONES AND WEAK GPUS: the cars' phone files and smaller textures (loadModels carDetail) — a phone-class chip, or
    // the LOW / MEDIUM tiers: the 1024² file; LOW: drawn at 512²
    carDetailFor(tier)
    // the contact shadow: a grid that follows the ground under the car, darkest under the body, soft at the edge
    const sg = new GFX.PlaneGeometry(1, 1, 14, 14).rotateX(-Math.PI / 2)
    this.shadow = new GFX.Mesh(sg, new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { uMist: atmos.uniforms.uMist },
      vertexShader: /* glsl */ `out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      // (fading in the crossing's mist with the car)
      fragmentShader: /* glsl */ `layout(location = 0) out highp vec4 outColor; in vec2 vUv; uniform float uMist;
        void main() { vec2 q = (vUv - 0.5) * 2.0; float d = length(q * vec2(1.0, 1.0)); outColor = vec4(0.06, 0.04, 0.05, 0.5 * (1.0 - smoothstep(0.35, 1.0, d)) * (1.0 - 0.75 * uMist * uMist)); }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }))
    this.shadow.frustumCulled = false
    this.shadowBase = (sg.attributes.position.array as Float32Array).slice()
    this.shadow.renderOrder = 2
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code)
      if (e.code === 'KeyR' && !this.parked) this.reset()
      if (e.code === 'KeyP' && !e.repeat) this.wipers = !this.wipers
      if (e.code === 'KeyL') this.lightMode = this.lightMode === 'auto' ? 'off' : this.lightMode === 'off' ? 'on' : 'auto'
      const n = ['Digit1', 'Digit2'].indexOf(e.code)
      if (n >= 0 && VEHICLES[n]) void this.setCar(VEHICLES[n].id)
      // the MANUAL gearbox: X up, Z down
      const D = this.sim?.drivetrain
      if (D?.manual && !e.repeat && !this.parked) { if (e.code === 'KeyX') D.shiftUp(); else if (e.code === 'KeyZ') D.shiftDown() }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.keys.clear())
  }

  /** THE RIG of a car that has one (the wrecker — Rig.ts, Wrecker.ts); null for every other car. */
  rig: Rig | null = null
  /** a dually's rear pair: each wheel this far either side of its hub (0: one wheel) */
  private dual = 0
  private readonly dualM = [new GFX.Matrix4(), new GFX.Matrix4()]
  /** PARKED while the rider is on the bike (main.ts, B): the engine off, no keys, the body held where it stands — a
   *  fixed obstacle the bike can ride into (kinematic: the physics streams its ground round the bike now, the car
   *  must not fall through ground it unloaded). */
  parked = false
  /** The driver's door: 0 shut … 1 open (main.ts eases it as the character gets in or out). */
  doorOpen = 0
  /** THE EVENTS' GEAR worn (Gear.ts — docs/events/REWARDS.md): a roof rack, a light bar, fitted to this car's roof. */
  readonly worn = new CarGear(this.root, () => new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: this.uniforms, defines: { OTH_SPEC: '', MIST_K: '0.45' }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: true }))
  /** What is worn of the gear (ids — idempotent: main.ts says it every frame). */
  setGear(ids: readonly string[]): void { this.worn.set(this.model, ids) }
  /** (its index in the model's doors; −1: none) */
  private driverIdx = -1
  /** (a door torn off — DamageFx.door) a copy of door k as it stands now, to throw. */
  doorPart(k: number): { obj: GFX.Object3D; half: GFX.Vector3 } | null {
    const d = this.model?.doors[k]
    if (!d) return null
    if (k === this.driverIdx && this.doorPivot) return throwCopy(this.doorPivot, d)
    return this.doorSet?.part(k) ?? null
  }
  private doorPivot: GFX.Group | null = null
  /** The other doors (a passenger getting in or out — Seats.ts): DoorSet. */
  private doorSet: DoorSet | null = null
  /** Door `k` (the model's index) open by `v` (0 shut … 1): the driver's is `doorOpen`. */
  setDoor(k: number, v: number): void {
    const d = this.model?.doors[k]
    if (!d) return
    if (d === driverDoor(this.model!)) this.doorOpen = v
    else if (this.doorSet?.has(k)) this.doorSet.open[k] = v
  }
  // THE COCKPIT (2026-11-05, the user: "the car needs its inside properly — the hands on the steering wheel — and P for
  // the wipers"): the model's own steering wheel, pedals, gear lever and wipers, drawn on their pivots (they were never
  // drawn) — the wipers always, the rest only near (the camera within 14 m, or inside: `inside`)
  private cockpit: GFX.Group | null = null
  private wheelPivot: GFX.Group | null = null
  private parts: { kind: string; g: GFX.Group; axis: GFX.Vector3; src?: CockpitPart }[] = []
  // THE COCKPIT THAT WORKS (2026-11-16, Cockpit.ts): the dials' drawn faces, their needles, the gear lever through its
  // gate, the range lever, the handbrake — and where the driver's hand goes for a shift (`shiftGrip`, main.ts)
  private anim: CockpitAnim | null = null
  /** The cockpit's FINE parts — the dials' faces, their needles, the range and handbrake levers: drawn from inside or
   *  within 6 m (`close`) only. From the chase camera they are under a pixel, and their nine draws were +0.06 ms a
   *  frame (abq, the Steppe at the spawn, 2026-11-16); the wheel, the pedals and the gear lever stay to 14 m. */
  private fine: GFX.Object3D[] = []
  close = true
  private dialTex: GFX.Texture | null = null
  private readonly ckState: CockpitState = { speed: 0, rpm: 0, gear: 1, gears: 4, selector: 'D', lowRange: false, handbrake: false }
  /** The gear lever's knob (car space) and how far the driver's right hand has gone to it (0 on the wheel … 1). */
  get shiftGrip(): { k: number; pos: GFX.Vector3 } | null { return this.anim?.grip ?? null }
  /** The camera is inside (first person): the whole cockpit drawn, whatever the distance; `near`: within 14 m. */
  inside = false
  near = true
  /** P: the wipers sweep. */
  wipers = false
  /** The rain on it (Drops.ts): how wet, the drops' clocks, the wipers' fans, the mud washed. */
  readonly rain = new CarRain()
  private shellLook: RainShell | null = null
  private wipeT = 0
  private clutchK = 0
  private lastT = 0
  /** The roof's height over the ground (m, car space): the driver and the first-person eye stay under it. */
  get roofY(): number {
    const g = this.model?.body
    if (!g) return 2
    if (!g.boundingBox) g.computeBoundingBox()
    return g.boundingBox!.max.y
  }
  /** The steering wheel's turn now (rad, + = clockwise to the driver) — the driver's hands follow it. */
  steerWheel = 0
  /** The steering wheel in car space: its hub, its column axis (away from the driver), its rim radius. */
  get wheelRim(): { hub: GFX.Vector3; axis: GFX.Vector3; r: number } | null {
    const m = this.model
    return m?.steeringWheel ? { hub: new GFX.Vector3(...m.steeringPivot), axis: new GFX.Vector3(...m.steeringAxis).normalize(), r: m.steeringRadius } : null
  }
  /** The driver's door in car space (hinge, its length back from it, bottom / top) and the driver's seat — where the
   *  character's hips sit (2026-11-05: getting in and out). */
  get driverDoor(): { hinge: GFX.Vector3; length: number; bottom: number; top: number; seat: GFX.Vector3 } | null {
    const d = this.model ? driverDoor(this.model) : null
    if (!d) return null
    const hinge = new GFX.Vector3(...d.hinge)
    // (the seat: inside the door's opening, a little behind its middle, just above its sill)
    const seat = new GFX.Vector3(hinge.x + 0.42, hinge.y + d.bottom + 0.42, hinge.z + d.length * 0.62)
    return { hinge, length: d.length, bottom: d.bottom, top: d.top, seat }
  }
  park(): void {
    if (!this.sim || this.parked) return
    this.parked = true
    this.keys.clear()
    // (2026-11-21, the user: "I get out of the car and it got stuck in the air" — just reset, set down from a metre up,
    //  knocked up by a ram: it was held the instant its driver left it, wherever it was. It is HELD only once it STANDS:
    //  till then it stays live — no gas, the brakes locked — for 4 s at the most, the driver climbing out as it lands.
    //  Never held on the spot: what its wheels touched and how it moved are the LAST step's — set down from a height
    //  a moment ago it still reads as standing; a third of a second of standing, stepped, is what holds it)
    this.settling = 4
    this.restT = 0
  }
  /** Parked but not yet standing (s left of it): the body live, braked (fixed). */
  private settling = 0
  private restT = 0
  /** On its wheels and still. */
  private atRest(): boolean {
    if (!this.sim) return true
    let n = 0
    for (const w of this.sim.wheels) if (w.contact) n++
    const v = this.sim.body.linvel(), a = this.sim.body.angvel()
    return n >= 3 && v.x * v.x + v.y * v.y + v.z * v.z < 0.12 && a.x * a.x + a.y * a.y + a.z * a.z < 0.12
  }
  /** Held where it stands: a fixed thing (the ground under it may unload once its driver walks off). */
  private holdStill(): void {
    this.settling = 0
    if (!this.sim) return
    const b = this.sim.body
    b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true)
    b.setBodyType(this.physics.pw.R.RigidBodyType.KinematicPositionBased, true)
    this.w0.on = false
  }
  /** UNDER TOW (Winch.ts — a line on it, taut: another player's, or its own winch's): a parked car is let off its
   *  brakes and rolls — live while the line pulls, held again once it stands; a DRIVEN one with no pedal down rolls
   *  too (2026-12-10: towed behind another car — it stood on its brake hold, dragged with its tyres sliding; the brake
   *  or the handbrake still holds it). Each step the line is taut. */
  tow(): void {
    if (!this.sim) return
    this.towT = 0.4
    if (!this.parked) return
    const b = this.sim.body, R = this.physics.pw.R
    if (b.bodyType() !== R.RigidBodyType.Dynamic) { this.knocked(); this.towT = 0.4 }
    this.settling = Math.max(this.settling, 0.5)
  }
  private towT = 0
  /** (the harness) parked and still coming to rest. */
  get landing(): boolean { return this.parked && this.settling > 0 }
  /** STRUCK WHERE IT STANDS (parked — the enemy's car on it as he runs you down): held, it was a kinematic thing that
   *  another kinematic one passed through. Live again, braked, to take the blow about to be given it — its crash watch
   *  told it stood still before (so that blow is a blow, and the dent is made) — and held again once it stands. */
  knocked(): void {
    if (!this.sim || !this.parked) return
    const b = this.sim.body, R = this.physics.pw.R
    if (b.bodyType() !== R.RigidBodyType.Dynamic) {
      b.setBodyType(R.RigidBodyType.Dynamic, true)
      const s = this.w0, t = b.translation()
      s.vx = s.vy = s.vz = s.fx = s.fy = s.fz = s.wx = s.wy = s.wz = 0; s.px = t.x; s.py = t.y; s.pz = t.z
      s.on = !!this.damage
    }
    this.settling = 4
    this.restT = 0
  }
  /** Back in: the body live again (placed at (x, z, heading) first, when given — the car brought to the rider). */
  unpark(at?: { x: number; z: number; heading: number }): void {
    if (!this.sim || !this.parked) return
    this.parked = false
    this.settling = 0
    this.sim.body.setBodyType(this.physics.pw.R.RigidBodyType.Dynamic, true)
    this.w0.on = false
    if (at) this.placeAt(at.x, at.z, at.heading)
  }
  /** HOW MANY TIMES IT'S BEEN PUT SOMEWHERE (placeAt) — co-op tells the others each as a jump (Coop.ts: FLAG_TELEPORT),
   *  drawn there at once, not slid across through whatever stood between (2026-12-11, `coophost.mjs` 1b). */
  placed = 0
  /** Stood at (x, z), facing heading, on what's under it (parked or not). */
  placeAt(x: number, z: number, heading: number): void {
    if (!this.sim) return
    this.placed++
    this.w0.on = false
    this.physics.follow(x, z)
    // (never inside a wall, a place's box, a rock — Physics.clearSpot: the body's mesh in a box stalled the world)
    const m = this.model?.half ?? { x: 1, y: 0.9, z: 2.2 }
    ;({ x, z } = this.physics.clearSpot(x, z, heading, m.x, m.z, m.y * 2))
    this.sim.place(x, this.physics.surface(x, z, this.map.height(x, z)) + 0.6, z, heading)
    this.readPose(this.curP, this.curQ)
    this.prevP.copy(this.curP); this.prevQ.copy(this.curQ)
    this.onPlaced?.()
  }
  /** (main.ts) the car has just been put somewhere — in the air, to drop: what's hitched to it set down again once it
   *  stands (the trailer). */
  onPlaced?: () => void
  /** Its half width and half length (m): where a bike can stand beside it. */
  get half(): { x: number; z: number } { return this.model ? { x: this.model.half.x, z: this.model.half.z } : { x: 1, z: 2.2 } }
  /** ITS BODY'S OWN BOX in plan (car space: the middle's x and z from its root, the half width and length) — what
   *  another car's bumper meets (Companion.ts: the ram). The model's `half` about the root is not it: the body sits
   *  a little off its root, and a few centimetres there is a bumper that hit without touching. */
  get bodyBox(): { cx: number; cz: number; hx: number; hz: number } {
    const g = this.model?.body
    if (!g) return this.bodyBoxOut
    if (!g.boundingBox) g.computeBoundingBox()
    const bb = g.boundingBox!, o = this.bodyBoxOut
    o.cx = (bb.min.x + bb.max.x) / 2; o.cz = (bb.min.z + bb.max.z) / 2; o.hx = (bb.max.x - bb.min.x) / 2; o.hz = (bb.max.z - bb.min.z) / 2
    return o
  }
  private readonly bodyBoxOut = { cx: 0, cz: 0, hx: 1, hz: 2.2 }

  /** PETROL (gameplay/vehicle/fuel.ts — docs/PLAN_fuel_chute.md §5): the tank's level (0 … 1), this car's; burnt as it's
   *  driven while `fuelOn` (main.ts: playing, not the film, not the garage, not a passenger's ride). EMPTY: the engine
   *  stops — no throttle, no boost; the brakes and the steering as ever (it rolls). `fuelOf`: a car's level as it's
   *  built (main.ts: kept per car — save.ts). */
  fuel = 1
  fuelOn = false
  private coughT = 0
  fuelOf: (id: string) => number = () => 1
  fuelLeft: (id: string, level: number) => void = () => {}
  /** (the sheet the car runs on — its Mileage) */
  sheet: VehicleSpec | null = null
  /** (the engine's out of petrol — the sound and the HUD) */
  get dry(): boolean { return this.fuel <= 0 }
  /** (the driver's foot on the gas or in reverse) */
  get pedalHeld(): boolean { return this.pedal !== 0 }

  /** Called when a car replaces the one driving (not the first): the sound stops one engine, starts the next. */
  onCarChange?: () => void
  /** THE GARAGE'S UPGRADES of car `id` (main.ts: the journal's — docs/GARAGE.md), read as a car is built and by retune(). */
  upgradesOf: (id: string) => Upgrades | undefined = () => undefined

  /** THE UPGRADES FITTED NOW (the garage): the car being driven runs on its upgraded sheet from here — its drivetrain
   *  made again from it (the engine, the gearbox, the springs, the tyres, the brakes, the lockers, the weight), the
   *  armour's toughness on its damage. Low range kept as it was. */
  retune(): void {
    if (!this.sim || !this.model || !this.id) return
    const def = vehicleDef(this.id), u = this.ups(def.id), was = this.sim.drivetrain?.lowRange ?? false
    this.sheet = upgradedSpec(def.spec, u)
    this.sim.setDrivetrain(resolveSpec(this.sheet, { wheelPos: this.model.wheelPos, half: this.model.half }), { ...def.stock })
    this.sim.speedLimit = speedLimitKmh(def.spec, u) / 3.6
    this.setDriving(this.driving)
    if (was && this.sim.drivetrain) this.sim.drivetrain.toggleLow(0)
    if (this.damage) this.damage.toughness = ARMOUR[fitted(u, 'armour')]
  }

  /** DRIVING ANOTHER PLAYER'S CAR (co-op — docs/BUGS_1215.md §3): the car driven now is theirs — its upgrades, its tank
   *  and its damage as their game told them, never ours to keep (not in `dented`, its tank not ours, not in the save);
   *  null: a car of ours. */
  foreign: Foreign | null = null
  private incoming: Foreign | null = null
  private ups(id: string): Upgrades | undefined { return this.foreign ? this.foreign.upgrades : this.upgradesOf(id) }
  /** This car made car `id` in `paint` — `f`: another player's (its state theirs: Foreign), null: back to one of ours
   *  (its damage and tank as we left it). The same model as the one driven too (setCar keeps that one). Where it
   *  stands: as setCar — put it where it belongs after. */
  async swap(id: string, paint: string | null, f: Foreign | null): Promise<void> {
    if (this.loading) throw new Error('busy')
    this.loading = true
    const def = vehicleDef(id)
    let truck: TruckModel
    try { truck = await loadVehicle(def.id) } catch (e) { this.loading = false; throw e }
    this.outside = false
    try { this.paint = paint; this.incoming = f; this.putCar(def, truck) } finally { this.loading = false; this.incoming = null }
  }
  /** Its state as another game needs it to drive it on (the keys — Foreign), and where it stands. */
  handOver(): Foreign & { x: number; y: number; z: number; q: [number, number, number, number] } {
    const p = this.root.position, q = this.root.quaternion
    return { upgrades: this.ups(this.id), fuel: Math.round(this.fuel * 1000) / 1000, dmg: this.damage?.log() ?? null, x: p.x, y: p.y, z: p.z, q: [q.x, q.y, q.z, q.w] }
  }
  /** Stood exactly where another game had it (a car handed over — co-op): its place and its turn as told, at rest. */
  setPose(x: number, y: number, z: number, q: [number, number, number, number]): void {
    if (!this.sim) return
    this.placed++
    this.w0.on = false
    this.physics.follow(x, z)
    this.sim.place(x, y - 0.05, z, 0)
    this.sim.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true)
    this.readPose(this.curP, this.curQ)
    this.prevP.copy(this.curP); this.prevQ.copy(this.curQ)
    // (drawn there at once: what's measured from the car this frame — its door, a walk to it — finds it there)
    this.pos.copy(this.curP); this.root.position.copy(this.curP); this.root.quaternion.copy(this.curQ)
    this.onPlaced?.()
  }
  /** LENT (co-op — docs/BUGS_1215.md §3): another player drives it — here it isn't: not drawn, nothing meets it, never
   *  stepped; back (false) where it was, or where setPose puts it then. */
  stowed = false
  /** stowed but still DRAWN where it stood (a moment, till the car's new driver's copy of it is drawn here) */
  ghost = false
  stow(on: boolean, ghost = false): void {
    this.ghost = on && ghost
    if (!this.sim || on === this.stowed) return
    this.stowed = on
    this.keys.clear()
    this.sim.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.sim.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    this.sim.body.setEnabled(!on)
    this.w0.on = false
    if (on && !ghost) { this.root.visible = false; this.shadow.visible = false }
    // (back: standing where it is — live till it settles, as a car just left: park)
    if (!on) { this.parked = false; this.sim.body.setBodyType(this.physics.pw.R.RigidBodyType.Dynamic, true); this.park() }
  }

  /** Load car `id` and put it where the old one was (or on the map's first track at the start). */
  /** The car's OUTSIDE ONLY (the start, till one is chosen — StartPick.ts): the full one is given over it, same id. */
  outside = false
  async setCar(id: string, outside = false): Promise<void> {
    if (this.loading || (id === this.id && outside === this.outside)) return
    this.loading = true
    // (2026-12-06 — the user: "when i switch back … game stuck, car was not showing, in garage no cars showing": a model
    //  that failed to load left `loading` set for good — every change of car after it ignored — and threw into the
    //  garage's way out, which stopped half-way. Now the model is loaded FIRST, nothing of the car we're in touched till
    //  it's in; failed, we stay in it and the caller is told (it throws); `loading` let go whatever happens)
    const def = vehicleDef(id)
    let truck: TruckModel
    try { truck = await loadVehicle(def.id, undefined, outside) } catch (e) { this.loading = false; throw e }
    this.outside = outside
    try { this.putCar(def, truck) } finally { this.loading = false }
  }
  private putCar(def: ReturnType<typeof vehicleDef>, truck: TruckModel): void {
    if (this.sim) this.onCarChange?.()
    // (the car left: its damage kept for when it's driven again — not mended by changing cars; another's: theirs)
    if (this.id && !this.foreign) { const snap = this.damage?.snapshot(); if (snap) this.dented.set(this.id, snap); else this.dented.delete(this.id) }
    // (… and its tank, as it is)
    if (this.id && !this.foreign) this.fuelLeft(this.id, this.fuel)
    this.foreign = this.incoming
    this.stowed = this.ghost = false
    let at: { x: number; z: number; heading: number }
    if (this.sim) {
      const t = this.sim.body.translation()
      at = { x: t.x, z: t.z, heading: this.sim.heading }
      this.sim.dispose()
    } else if (this.spawnAt) {
      at = this.spawnAt
      this.spawnAt = null
    } else at = startOf(this.map)
    this.id = def.id
    // (the model held while it's ours — loadModels.releaseVehicles never takes it)
    holdVehicle(truck, 1); holdVehicle(this.model, -1)
    this.model = truck
    this.sim = new TruckSim(this.physics.pw, truck, { ...def.stock })
    // (its sheet with the garage's upgrades fitted — docs/GARAGE.md)
    this.sheet = upgradedSpec(def.spec, this.ups(def.id))
    this.sim.setDrivetrain(resolveSpec(this.sheet, { wheelPos: truck.wheelPos, half: truck.half }), { ...def.stock })
    // (THE SPEED LIMITER — speed.ts: the car's own, raised by the engine's and the gearbox's upgrades)
    this.sim.speedLimit = speedLimitKmh(def.spec, this.ups(def.id)) / 3.6
    this.fuel = this.foreign ? Math.max(0, Math.min(1, this.foreign.fuel)) : this.fuelOf(def.id)
    this.sim.offroadAssist = this.driving.offroadAssist
    const D = this.sim.drivetrain
    if (D) { D.aids = this.driving.aids === 'standard' ? 'std' : this.driving.aids; D.manual = this.driving.manual }
    this.sim.surface = (x, z, out) => this.surfaceAt(x, z, out)
    this.buildMeshes(truck, this.paint ?? OTH_PAINT[def.id] ?? def.stock.paint)
    // (… and this one's, if it was left damaged)
    const kept: DamageSnap | DamageLog | null | undefined = this.foreign ? this.foreign.dmg : this.dented.get(def.id)
    if (kept && this.damage) { if ('meshes' in kept) this.damage.restore(kept as DamageSnap); else this.damage.replay(kept); if (!this.foreign) this.dented.delete(def.id) }
    this.sim.damage = this.damage ? this.damage.sim : null
    if (this.damage) this.damage.toughness = ARMOUR[fitted(this.ups(def.id), 'armour')]
    this.w0.on = false
    this.physics.follow(at.x, at.z)
    const { x: ax, z: az } = this.physics.clearSpot(at.x, at.z, at.heading, truck.half.x, truck.half.z, truck.half.y * 2)
    this.sim.place(ax, this.physics.surface(ax, az, this.map.height(ax, az)) + 0.6, az, at.heading)
    this.readPose(this.curP, this.curQ)
    this.prevP.copy(this.curP); this.prevQ.copy(this.curQ)
  }

  /** Moved by (dx, dy, dz) as it drives — the same speed, the same spin (the crossing: the same road in another world). */
  shift(dx: number, dy: number, dz: number): void {
    if (!this.sim) return
    const t = this.sim.body.translation()
    this.sim.body.setTranslation({ x: t.x + dx, y: t.y + dy, z: t.z + dz }, false)
    this.curP.x += dx; this.curP.y += dy; this.curP.z += dz
    this.prevP.x += dx; this.prevP.y += dy; this.prevP.z += dz
    this.physics.follow(t.x + dx, t.z + dz)
  }

  /** R: back on its wheels where it is (`heading`: facing that way — the autopilot's, along its route; else its own).
   *
   *  (2026-12-09, the user: "when I press R on a fallen car it comes back straight but bounces like a spring and 40 %
   *  of the time the car falls again"): it was stood LEVEL 0.8 m over the ground and dropped — on a side slope its
   *  uphill wheels met the ground first and levered it over (6 of 12 on 20–28° slopes fell again, up to 14 bounces —
   *  carissues.mjs), and the ground under it was read from the car's own height: lying against a ruin's wall it was
   *  set on the wall's top, 2 m up. Now it is SET DOWN: tilted to the ground under its four corners, its tyres just
   *  on it (its own standing height — nothing to drop, nothing to spring back), clear of any wall or rock
   *  (clearSpot); across a slope steeper than 14° it's turned to face up or down it (whichever is nearer how it was
   *  facing — a car never stands across a hillside it just rolled down), on ground steeper than 30° moved to the
   *  nearest gentler spot within 15 m; then held calm for a second (`settleT`: its rocking and bounce damped out). */
  reset(heading?: number): void {
    if (!this.sim) return
    const t = this.sim.body.translation()
    this.w0.on = false
    this.physics.follow(t.x, t.z)
    this.setDown(t.x, t.y, t.z, heading ?? this.sim.heading)
  }
  /** (reset) the spot, the tilt and the height — see reset. */
  private setDown(x0: number, y0: number, z0: number, h0: number): void {
    const sim = this.sim!, m = this.model?.half ?? { x: 1, y: 0.9, z: 2.2 }
    const H = (x: number, z: number) => this.map.height(x, z)
    // the ground's slope at (x, z) over the car's footprint: its normal (from the map's height — a bridge's deck or a
    // slab is level, below)
    const normal = (x: number, z: number): [number, number, number] => {
      const e = 1.6
      const gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e)
      const l = Math.hypot(gx, 1, gz)
      return [-gx / l, 1 / l, -gz / l]
    }
    const steep = (x: number, z: number) => Math.acos(Math.min(1, normal(x, z)[1]))
    let x = x0, z = z0
    if (steep(x, z) > (30 * Math.PI) / 180) {
      search: for (let d = 3; d <= 15; d += 3) for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, px = x0 + Math.cos(a) * d, pz = z0 + Math.sin(a) * d
        if (steep(px, pz) <= (25 * Math.PI) / 180 && this.map.waterAt(px, pz) === null) { x = px; z = pz; break search }
      }
    }
    // across a hillside: faced up or down it, whichever is nearer its heading
    let heading = h0, n = normal(x, z)
    const fallLen = Math.hypot(n[0], n[2])
    if (fallLen > 0.04) {
      // d: downhill, level (the normal leans that way); the roll this heading would stand at: tan θ × |forward × d|
      const dx = n[0] / fallLen, dz = n[2] / fallLen, fx = -Math.sin(heading), fz = -Math.cos(heading)
      const roll = Math.atan((fallLen / n[1]) * Math.abs(fx * dz - fz * dx))
      if (roll > (14 * Math.PI) / 180) {
        const down = Math.atan2(-dx, -dz), up = Math.atan2(dx, dz) // (forward = −(sin h, cos h))
        const diff = (a: number) => Math.abs(Math.atan2(Math.sin(a - heading), Math.cos(a - heading)))
        heading = diff(down) < diff(up) ? down : up
      }
    }
    // clear of walls, a place's boxes, rocks, trunks — and the ground there again
    ;({ x, z } = this.physics.clearSpot(x, z, heading, m.x, m.z, m.y * 2))
    n = normal(x, z)
    // what it stands on: a bridge's deck or a slab it was on (the solid thing under where it was, from its own height)
    // — never the top of a wall it lay against (only straight under its middle, from no higher than it was)
    const g = this.physics.surface(x, z, H(x, z), y0 + 0.3)
    if (g > H(x, z) + 0.4) n = [0, 1, 0]
    const s = sim.standHeight + 0.05
    sim.placeOn(x + n[0] * s, g + n[1] * s, z + n[2] * s, heading, n)
    this.settleT = 1.2
    this.readPose(this.curP, this.curQ)
    this.prevP.copy(this.curP); this.prevQ.copy(this.curQ)
  }
  /** (setDown) seconds left of the calm after a reset: its rocking and bouncing damped out */
  private settleT = 0

  /** How wet the land is (main.ts: the weather's uWet): the tyres lose grip (each surface's own `wet`), the tracks
   *  turn half to MUD in the rain. */
  wet = 0
  /** What the tyres are on: dirt on the tracks, sand / gravel at the water, rock on the rock mask, else grass. */
  private readonly mk: [number, number, number, number] = [0, 0, 0, 0]
  private surfaceAt(x: number, z: number, out: SurfaceMix): void {
    const w = out.w
    w.fill(0)
    out.wet = this.wet
    out.wash = 0
    out.sink = 0
    // on a BRIDGE's planks (above the water under it): a hard, slightly rough surface
    const deck = this.map.bridgeAt(x, z)
    if (deck !== null && this.sim && this.sim.body.translation().y > deck - 0.5) {
      w[Surf.Asphalt] = 0.7; w[Surf.Dirt] = 0.3
      blendRoughness(out)
      return
    }
    const m = this.map.maskAt(x, z, this.mk)
    const track = Math.max(0, Math.min(1, (0.3 - this.map.wayEdge(x, z)) / 0.6))       // (a track of the valley's or a road of the outland's)
    const water = m[2] > 0.9 ? 1 : 0
    const rock = Math.min(1, m[0] * 1.5) * (1 - track)
    const rest = Math.max(0, 1 - track - water - rock)
    // (THE WAYS IN THE RAIN — 2026-12-12, the user: "when it rains the road gets the dirt texture … only dirt places
    //  need that, it makes driving so tough": a track or a road stays packed earth, no mud — it was half mud at full
    //  wet — and drains: its tyres lose a third of what loose ground loses. The mires, the marsh and the open ground
    //  as before)
    w[Surf.Dirt] = track
    out.wet = this.wet * (1 - 0.7 * track)
    w[Surf.Sand] = water
    w[Surf.Asphalt] = rock * 0.6 // (bare rock grips like a hard surface; rougher, see below)
    w[Surf.Dirt] += rock * 0.4
    w[Surf.Grass] = rest
    // the MUD of the marsh, the mud holes and the banks (mud.bin): it takes over what's under it
    const mud = this.map.mudAt(x, z) * (1 - water)
    if (mud > 0.01) { for (let k = 0; k < w.length; k++) w[k] *= 1 - mud; w[Surf.Mud] += mud }
    // (… and the wheels go down into it: 11 cm where it's thickest, 16 in the rain — ruts and holes; the tyres' track
    //  in the rain is churned but firm under it)
    if (mud > 0.15) out.sink = (mud - 0.15) / 0.85 * (0.11 + 0.05 * this.wet)
    blendRoughness(out)
    out.stones *= 1 + rock
  }

  /** what the last build made (its own geometries, materials, meshes): freed by the next build and by dispose() — the
   *  model's own geometry is every car's of that kind and stays (loadModels.releaseVehicles); 2026-12-04, the garage:
   *  a car switched 20 times grew the GPU's memory by each build's merged shell and its dozen shaders */
  private made: Made | null = null
  private buildMeshes(truck: TruckModel, paint: string): void {
    freeMade(this.made)
    this.made = null
    for (const c of [...this.root.children]) this.root.remove(c)
    this.lamps?.dispose()
    this.lamps = null
    this.wheels.length = 0
    const u = this.uniforms
    u.uMap.value = truck.map
    u.uPaintMask.value = truck.paintMap
    ;(u.uPaint.value as GFX.Color).set(paint)
    // (MIST_K: the crossing's cloud takes less of the car than of the land — Atmosphere.ts)
    // (a car's own look — catalogue `smooth` / `glassTint`: the off-roader's clean paint, no grain; its darker glass)
    const look = vehicleDef(truck.id)
    const defines: Record<string, string> = { OTH_SPEC: '', MIST_K: '0.45', ...(GRAIN_OFF || look.smooth ? { NO_GRAIN: '' } : {}) }
    const glassDef: Record<string, string> = look.glassTint ? { GLASS_A: look.glassTint.toFixed(2) } : {}
    if (truck.map) defines.USE_MAP_OTH = ''
    if (truck.paintMap) defines.USE_PAINTMAP = ''
    const vc = (g: GFX.BufferGeometry) => !!g.attributes.color
    // DAMAGE (Damage.ts): this car's shell is its own to crumple — the body's and the glass's shaders read its `dmg`
    const dm = (this.damage = DAMAGE_ON ? new CarDamage(truck, this.charU) : null)
    const dmgDef: Record<string, string> = dm ? { DAMAGE: '' } : {}
    this.lampRev = -1
    // THREE DRAWS for the whole car (2026-11-02: it was 11 — body, cabin, two door skins, four wheels, three glass
    // pieces): the body with the CABIN (dash, seats, console — seen through the windows) and the DOORS (cut out of
    // the body in the model — two on the E30, four on the off-roader — set at their hinges: they never open here) as one mesh, the windows as one, the four
    // wheels as one instanced mesh
    const atHinge = (geo: GFX.BufferGeometry, hinge: [number, number, number]) => geo.clone().translate(...hinge)
    // (the DRIVER'S DOOR its own two draws on a pivot at its hinge: it opens as the character gets in or out —
    //  2026-11-05; the other doors stay in the body)
    const driver = driverDoor(truck)
    const fixed = truck.doors.filter((d) => d !== driver)
    const bodyGeo = mergeParts([truck.body, ...(truck.cabin ? [truck.cabin] : []), ...fixed.map((d) => atHinge(d.body, d.hinge))])
    const glassGeo = mergeParts([truck.glass, ...fixed.flatMap((d) => (d.glass ? [atHinge(d.glass, d.hinge)] : []))])
    // (the other doors open too — a passenger's — DoorSet: each marked where it lies in the body and the glass)
    const doorsOn = fixed.length > 0
    const where = new Map<number, { b: number; g: number }>()
    {
      const first = truck.cabin ? 2 : 1
      let gi = 1
      fixed.forEach((d, j) => where.set(truck.doors.indexOf(d), { b: first + j, g: d.glass ? gi++ : -1 }))
      if (doorsOn) {
        markDoors(bodyGeo, first, fixed.map((d) => truck.doors.indexOf(d)))
        markDoors(glassGeo, 1, fixed.filter((d) => d.glass).map((d) => truck.doors.indexOf(d)))
      }
    }
    const doorDef: Record<string, string> = doorsOn ? { DOORS: '' } : {}
    // THE RAIN ON IT (Drops.ts): the drops on its shell and its glass (ULTRA on a PC), its texture's mud washed off
    // (every device) — each its own shader, drawn only while it is so (`RainShell`): dry and as painted, the car is
    // drawn by the shader it always had
    this.rain.setCar(truck)
    const mudOn = MUD_WASH && !!look.mud && !!truck.map
    const made: Made = { geos: [bodyGeo, glassGeo], mats: [], meshes: [] }
    const own = <T extends GFX.Material>(m: T): T => (made.mats.push(m), m)
    const bodyMat = (d: Record<string, string>) => own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines: { ...defines, ...doorDef, ...dmgDef, ...d }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: vc(bodyGeo) }))
    const glassMat = (d: Record<string, string>) => own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines: { OTH_SPEC: '', GLASS: '', MIST_K: '0.45', ...glassDef, ...doorDef, ...dmgDef, ...d }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, vertexColors: vc(glassGeo), side: GFX.DoubleSide, depthWrite: false }))
    const bodies = rainMats(bodyMat, mudOn, true), glasses = rainMats(glassMat, false, false)
    this.glassLook = { mats: glasses, make: () => glassMat({ GLASS_SNOW: '' }) }
    if (dm) { dm.attach(bodyGeo, false); dm.attach(glassGeo, true) }
    // (no depth written: the water — drawn after the glass, transparent too — showed nowhere through a window from
    //  inside; 2026-11-05)
    const shellLook = (this.shellLook = new RainShell())
    shellLook.add(this.root, bodyGeo, bodies, 0)
    shellLook.add(this.root, glassGeo, glasses, 3) // (transparent: after the cabin behind it)
    // THE LAMPS (Lamps.ts): the lenses' own faces lit, their halos; the head lamps' beams in the air
    this.shell = { body: bodyGeo, glass: glassGeo }
    const lamps = (this.lamps = new CarLamps(truck))
    this.root.add(lamps.mesh)
    this.beams = lamps.beams ? new GFX.Mesh(lamps.beams, this.beamMat) : null
    if (this.beams) { this.beams.frustumCulled = false; this.beams.renderOrder = 3; this.beams.visible = false; this.root.add(this.beams) }
    this.doorPivot?.removeFromParent()
    this.doorPivot = null
    this.doorSet = doorsOn ? new DoorSet(truck, this.root, u.uDoorHide.value as GFX.Vector4, shellLook, { body: bodies, glass: glasses }, bodyGeo, glassGeo, where, dm?.doorsOff ?? null) : null
    // (how far each door stands open — a blow on an open one tears it off: Damage.ts)
    this.driverIdx = driver ? truck.doors.indexOf(driver) : -1
    if (dm) dm.doorOpen = (k) => (k === this.driverIdx ? this.doorOpen : this.doorSet?.open[k] ?? 0)
    if (driver) {
      const pv = (this.doorPivot = new GFX.Group())
      pv.position.set(...driver.hinge)
      // (damage: the door's skin and pane this car's own copies — the model's are every car's)
      const dbGeo = dm ? driver.body.clone() : driver.body, dgGeo = driver.glass ? (dm ? driver.glass.clone() : driver.glass) : null
      if (dm) { made.geos.push(dbGeo); if (dgGeo) made.geos.push(dgGeo) }
      if (doorsOn) { noDoor(dbGeo); if (dgGeo) noDoor(dgGeo) }
      if (dm) { dm.attach(dbGeo, false, driver.hinge); if (dgGeo) dm.attach(dgGeo, true, driver.hinge) }
      shellLook.add(pv, dbGeo, bodies, 0)
      if (dgGeo) shellLook.add(pv, dgGeo, glasses, 3)
      this.root.add(pv)
      this.driverShell = { body: dbGeo, glass: dgGeo, hinge: driver.hinge }
    } else this.driverShell = null
    this.cockpit?.removeFromParent()
    for (const pt of this.parts) pt.g.removeFromParent()
    this.parts = []
    this.fine = []
    this.wheelPivot = null
    const ck = (this.cockpit = new GFX.Group())
    const partMesh = (geo: GFX.BufferGeometry) => {
      const m = new GFX.Mesh(geo, own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines, vertexShader: VERT, fragmentShader: FRAG, vertexColors: vc(geo) })))
      m.frustumCulled = false
      return m
    }
    if (truck.steeringWheel) {
      const g = (this.wheelPivot = new GFX.Group())
      g.position.set(...truck.steeringPivot)
      g.add(partMesh(truck.steeringWheel))
      ck.add(g)
    }
    for (const c of truck.controls) {
      const g = new GFX.Group()
      g.position.set(...c.pivot)
      g.add(partMesh(c.geo))
      ;(c.kind.startsWith('wiper') ? this.root : ck).add(g)
      this.parts.push({ kind: c.kind, g, axis: new GFX.Vector3(...c.axis).normalize(), src: c })
      if (c.kind.startsWith('needle_') || c.kind.startsWith('lever_')) this.fine.push(g)
    }
    // the dials' faces (their scales drawn for this car — Cockpit.ts) and what moves the needles and the levers
    this.dialTex?.dispose()
    this.dialTex = null
    const gauges = vehicleDef(this.id).gauges
    if (truck.dials && gauges?.length) {
      this.dialTex = dialTexture(gauges)
      const dm = new GFX.Mesh(truck.dials, own(dialMaterial(u, this.dialTex)))
      dm.frustumCulled = false
      ck.add(dm)
      this.fine.push(dm)
    }
    this.anim = new CockpitAnim(this.parts)
    this.root.add(ck)
    const wheelMat = own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines: { ...defines, WHEEL: '' }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: vc(truck.wheel) }))
    // (a DUALLY — the wrecker: two wheels on each rear hub, the same wheel drawn twice — catalogue `dualRear`)
    this.dual = look.dualRear ?? 0
    this.wheelMesh = new GFX.InstancedMesh(truck.wheel, wheelMat, this.dual ? 6 : 4)
    this.wheelMesh.frustumCulled = false
    this.wheelMesh.instanceMatrix.setUsage(GFX.DynamicDrawUsage)
    this.root.add(this.wheelMesh)
    for (let k = 0; k < 4; k++) this.wheels.push(new GFX.Object3D()) // (each wheel's pose: update() → the instances)
    // THE RIG (a wrecker's boom, wheel lift, drum, lockers, beacons — Rig.ts): posed by its owner (Wrecker.ts)
    this.rig?.dispose()
    this.rig = truck.rig.length ? new Rig(truck.rig, own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines, vertexShader: VERT, fragmentShader: FRAG, vertexColors: true }))) : null
    if (this.rig) this.root.add(this.rig.group)  // (its parts the model's — kept with it; its merged rest pose its own)
    this.shadowSize.set(truck.half.x * 2 + 1.0, 1, truck.half.z * 2 + 1.2)
    this.made = madeMeshes(made, this.root)
  }

  get shadowMesh(): GFX.Mesh { return this.shadow }

  /** On its wheels on the ground: two or more tyres touching, the roof up (a safe spot to save the journey at). */
  grounded(): boolean {
    if (!this.sim) return false
    let n = 0
    for (const w of this.sim.wheels) if (w.contact) n++
    return n >= 2 && this.up.set(0, 1, 0).applyQuaternion(this.root.quaternion).y > 0.6
  }
  private readonly up = new GFX.Vector3()

  private readonly viewSphere = new GFX.Sphere(new GFX.Vector3(), 15)
  /** Out of the view or behind the hills, the car isn't drawn (2026-11-02: every part skipped three's cull — the body
   *  pieces, glass, wheels, lamps, beams and the shadow cost ~0.2 ms a frame with the car off-screen): one test a frame
   *  for all of them, a sphere of 15 m (the beams reach 12 m ahead). Its light on the world (`lights`) stays. */
  /** not drawn at all (the opening film — Intro.ts: the car's drive home is its own copy's till it stops here) */
  hidden = false
  cull(view: GFX.Frustum, horizon: Horizon): void {
    const p = this.root.position
    this.viewSphere.center.copy(p)
    this.root.visible = !this.hidden && (!this.stowed || this.ghost) && view.intersectsSphere(this.viewSphere) && !horizon.hidden(p.x - 15, p.z - 15, p.x + 15, p.z + 15, p.y + 4)
    this.shadow.visible &&= this.root.visible // (update() already hid it in the air)
  }

  /** Fixed step (60 Hz), before world.step(). */
  fixed(dt: number): void {
    if (!this.sim || this.loading || this.stowed) return
    if (!this.sane()) return
    if (this.parked) {
      // LEFT BEFORE IT STOOD (park): live till it stands on its wheels — nobody at the controls, the brakes locked —
      // then held; whatever it is doing after 4 s, held (the ground under it goes with its driver)
      // (… and HELD, another's car coming at it — co-op, docs/PUSH.md: live again, braked, to be pushed — as `knocked`;
      //  a held car is a kinematic thing, and theirs one too here: the two passed through each other)
      if (this.settling <= 0) {
        const t = this.sim.body.translation()
        if (!this.shoveDue && !this.pushComing?.(t.x, t.z, 7)) return
        this.knocked()
      }
      const c = this.sim.controls, t0 = this.sim.body.translation()
      // (under tow: off the brakes — in neutral, rolling where the line takes it)
      const towed = (this.towT -= dt) > 0
      c.throttle = 0; c.steer = 0; c.brake = !towed; c.handbrake = !towed; c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = !towed
      c.towed = towed
      this.pushWatch(dt)
      this.shoveApply()
      this.crashWatch(dt)
      this.readPose(this.prevP, this.prevQ)
      this.sim.step(dt)
      this.sim.keepAbove(this.map.height(t0.x, t0.z))
      this.watchEnd()
      this.restT = this.atRest() ? this.restT + dt : 0
      if (towed) this.settling = Math.max(this.settling, 0.5)
      if (!towed && ((this.settling -= dt) <= 0 || this.restT > 0.3)) this.holdStill()
      return
    }
    const k = this.keys
    const t = this.sim.body.translation()
    this.physics.follow(t.x, t.z)
    this.pushWatch(dt)
    this.shoveApply()
    this.crashWatch(dt)
    const up = k.has('KeyW') || k.has('ArrowUp'), down = k.has('KeyS') || k.has('ArrowDown')
    let w = (up ? 1 : 0) - (down ? 1 : 0) + this.touch.gas - this.touch.brake
    // (THE BRAKE WINS — 2026-12-14, the user: "when I click brake the car goes a lot forward, then it brakes": on a
    //  phone the GAS pad is often still held as BRAKE goes down, and gas + brake summed to nothing — the car COASTED
    //  until the gas let go. Both held while moving: the brake, whichever way it rolls; at a stand both cancel as before)
    const gasOn = up || this.touch.gas > 0, brakeOn = down || this.touch.brake > 0
    if (gasOn && brakeOn && Math.abs(this.sim.speed) > 1) w = this.sim.speed > 0 ? -1 : 1
    const ad = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + this.touch.right - this.touch.left
    // keys as a foot and hands (as the game does it): the gas squeezes on over 0.6 s, the brake over 0.3 s, the
    // wheel winds on over 0.45 s and centres in 0.15 s
    if (w === 0 || Math.sign(w) !== Math.sign(this.pedal)) this.pedal = 0
    this.pedal = w > 0 ? Math.min(1, this.pedal + dt / 0.6) : w < 0 ? Math.max(-1, this.pedal - dt / 0.3) : 0
    const st = this.steerK
    if (ad === 0 || (st !== 0 && Math.sign(ad) !== Math.sign(st))) {
      const d = dt / 0.15
      this.steerK = Math.abs(st) <= d ? 0 : st - Math.sign(st) * d
      this.hold = 0
    } else {
      this.hold = Math.min(1, this.hold + dt / 0.45)
      this.steerK = Math.sign(ad) * Math.max(Math.abs(st), this.hold * this.hold * (3 - 2 * this.hold))
    }
    const c = this.sim.controls
    // THE AUTOPILOT (Autopilot.ts): it drives unless the player's hands are on the controls (then it lets go)
    const manual = w !== 0 || ad !== 0 || k.has('Space')
    const r = this.sim.body.rotation(), upY = 1 - 2 * (r.x * r.x + r.z * r.z)
    if (this.pilot?.(dt, this.sim, manual, upY)) { this.pedal = 0; this.steerK = 0; this.hold = 0 }
    else {
      c.throttle = this.pedal
      c.steer = this.steerK
      c.brake = down || this.touch.brake > 0
      c.handbrake = k.has('Space')
      c.boost = k.has('ShiftLeft') || k.has('ShiftRight')
      c.footBrake = 0
      c.lift = 0
      c.parked = false
    }
    c.towed = (this.towT -= dt) > 0
    this.edge(dt, t, c)
    // (HELD — in a repair shop's bay while its door is down, Shops.ts: the brakes on, the controls let go)
    if (this.held) { c.throttle = 0; c.steer = 0; c.brake = true; c.handbrake = true; c.boost = false }
    // (a worn engine MISFIRES: it cuts out for a tenth of a second or two — the worse it is, the more often)
    const dm = this.damage
    if (dm) {
      if (!dm.misfires) this.misT = 0
      else if (this.misT > 0) this.misT -= dt
      else if (Math.random() < dt * (0.5 + 3.5 * (1 - dm.engine / DAMAGE.engine.misfireAt))) this.misT = 0.07 + Math.random() * 0.16
      this.sim.cut = this.misT > 0 ? 0.1 : 1
    }
    // (PETROL: burnt by the throttle — the engine running —; none left, it stops: nothing to drive the wheels)
    if (this.fuelOn) {
      if (!this.held && !this.damage?.dead) this.fuel = Math.max(0, this.fuel - burn(dt, c.throttle, this.sheet))
      if (this.fuel <= 0) { if (c.throttle !== 0) { if (c.throttle < 0) c.brake = true; c.throttle = 0 } c.boost = false }
      // (the last of it — the last 2 %, ~40 s: it COUGHS — the throttle gone for a moment now and then, more as it ends)
      else if (this.fuel < 0.02) {
        if (this.coughT > 0) { this.coughT -= dt; c.throttle *= 0.1; c.boost = false }
        else if (Math.random() < dt * (1 + 5 * (1 - this.fuel / 0.02))) this.coughT = 0.12 + Math.random() * 0.25
      }
    }
    this.readPose(this.prevP, this.prevQ)
    // (THE CALM after a reset — setDown: its rocking and its bounce on the springs taken out over a second, its turn
    //  about its own up left to it; the controls as ever)
    if (this.settleT > 0) {
      this.settleT -= dt
      const b = this.sim.body, w = b.angvel(), v = b.linvel(), k = Math.max(0, 1 - dt * 9), q = b.rotation()
      const uy = 1 - 2 * (q.x * q.x + q.z * q.z), ux = 2 * (q.x * q.y - q.w * q.z), uz = 2 * (q.y * q.z + q.w * q.x)
      const along = w.x * ux + w.y * uy + w.z * uz // (the yaw: about its own up)
      b.setAngvel({ x: ux * along + (w.x - ux * along) * k, y: uy * along + (w.y - uy * along) * k, z: uz * along + (w.z - uz * along) * k }, true)
      b.setLinvel({ x: v.x, y: v.y * k, z: v.z }, true)
    }
    this.sim.step(dt)
    this.sim.keepAbove(this.map.height(t.x, t.z))
    // FORDING (a river, a stream, a pond's edge): the water drags the car back by its depth (and holds it up a little
    // when it's deep) — a crossing is slow, a deep one a struggle
    // (never ON A BRIDGE's deck — 2026-12-04, the island's: the depth was the water's over the ground far under the
    //  deck, and a car crossing any bridge was held back as if fording it — 15 km/h on the lake's bridge, flat out)
    const lvl = this.map.waterAt(t.x, t.z), deck = lvl !== null ? this.map.bridgeAt(t.x, t.z) : null
    if (lvl !== null && !(deck !== null && t.y > deck - 0.5)) {
      const depth = lvl - this.map.height(t.x, t.z)
      if (depth > 0.15) {
        const b = this.sim.body, v = b.linvel(), m = b.mass(), k = Math.min(1.2, depth) * 0.9
        b.applyImpulse({ x: -v.x * m * k * dt, y: m * 3 * Math.max(0, Math.min(1, depth - 0.6)) * dt, z: -v.z * m * k * dt }, true)
      }
    }
    this.watchEnd()
  }

  /** Where the car last was a pose (the start of a step whose body was all numbers). */
  private readonly good = { x: NaN, z: NaN, heading: 0 }
  /**
   * NEVER A CAR THAT ISN'T A NUMBER (2026-12-06 — the user: "game stuck, car was not showing, in garage no cars
   * showing"; the dev server's log: a crash heard at NaN, then the tyres' sound NaN every frame for an hour and a half):
   * a body whose place, turn or speed isn't numbers is drawn nowhere, the camera after it, and it stays so — whatever
   * put it there. It's SET DOWN AGAIN where it last was a pose (else on the map's first track), its drivetrain new, its
   * speed nothing; false that step. Every step: thirteen numbers read.
   */
  private sane(): boolean {
    const b = this.sim.body, t = b.translation(), r = b.rotation(), v = b.linvel(), w = b.angvel(), g = this.good
    if (Number.isFinite(t.x + t.y + t.z + r.x + r.y + r.z + r.w + v.x + v.y + v.z + w.x + w.y + w.z)) {
      g.x = t.x; g.z = t.z; g.heading = this.sim.heading
      return true
    }
    console.warn(`${this.id}: its physics weren't numbers — set down again where it last was`)
    const at = Number.isFinite(g.x + g.z + g.heading) ? g : startOf(this.map)
    b.resetForces(true); b.resetTorques(true)
    this.retune()
    this.physics.follow(at.x, at.z)
    this.sim.place(at.x, this.physics.surface(at.x, at.z, this.map.height(at.x, at.z)) + 0.6, at.z, at.heading)
    this.w0.on = false
    this.readPose(this.curP, this.curQ)
    this.prevP.copy(this.curP); this.prevQ.copy(this.curQ)
    return false
  }

  // ------------------------------------------------------------------------------------------- damage (Damage.ts)
  /** This car's damage (null: the setting is off). */
  damage: CarDamage | null = null
  /** THE CARS LEFT DAMAGED (2026-12-04 — changing cars and back mended it for nothing): each one's damage as it was
   *  left (CarDamage.snapshot), put back when it's driven again; gone once it's back on it. */
  readonly dented = new Map<string, DamageSnap | DamageLog>()
  /** Every car's damage as its blows — the one driven and those left damaged (the journey's save: save.ts `damage`). */
  damageLogs(): Record<string, DamageLog> {
    const out: Record<string, DamageLog> = {}
    for (const [id, d] of this.dented) out[id] = { told: d.told, engine: d.engine, burn: d.burn }
    const l = this.id && !this.foreign ? this.damage?.log() : null
    if (l) out[this.id] = l
    return out
  }
  /** The saved damage (a journey continued) — each car's put back when it's built. */
  keepLogs(rec: Record<string, unknown> | undefined): void {
    for (const [id, x] of Object.entries(rec ?? {})) { const l = cleanDamageLog(x); if (l && !this.dented.has(id)) this.dented.set(id, l) }
  }
  /** A crash it has just had — after its own damage is done (main.ts: the view's jolt, the other car's share). */
  onCrash: ((c: Crash) => void) | null = null
  private readonly charU = { value: 0 }
  private misT = 0
  private lampRev = -1
  /** The body as the last step left it, with the forces it had put on itself: the next step's change beyond those
   *  (and gravity) is a BLOW. */
  private readonly w0 = { on: false, vx: 0, vy: 0, vz: 0, fx: 0, fy: 0, fz: 0, wx: 0, wy: 0, wz: 0, px: 0, py: 0, pz: 0 }
  private readonly crash: Crash = { dv: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, other: null }
  /**
   * ANOTHER'S CAR PUSHED (co-op — docs/PUSH.md, 2026-12-11; the user: "hit his car for fun like in a real GTA game and
   * push it"): another player's car is a KINEMATIC body here (their game owns it), and one meets a kinematic thing as
   * a wall of no end of weight — ours stopped dead on it, theirs never budged. `pushOf` (main.ts, from Remotes) says
   * whether a body is such a car, its weight, and takes the push. Each step our car touches one, what the last world
   * step did to ours beyond its own forces (as crashWatch reads it) is put right for two weights — ours given back
   * the share a car of THAT weight would have let it keep (k = ours ÷ both), theirs given the same change the other
   * way (drawn pushed at once — Remotes' prediction). Their own game does the same on its side with ours: each car's
   * owner moves only its own, so no push is counted twice. Before crashWatch: a blow's dent is the two-weight one.
   * `pushNear` asks first (one look a step at the few cars there are): nothing near, nothing read.
   */
  pushOf: ((h: number) => PushTarget | null) | null = null
  pushNear: ((x: number, z: number, r: number) => boolean) | null = null
  /** (co-op) each other car's pushes on ours, by their sid — Vehicle.shoved */
  private readonly ledgers = new Map<number, Ledger>()
  private ledger(sid: number): Ledger {
    const now = performance.now() / 1000
    let L = this.ledgers.get(sid)
    if (!L) {
      // (nothing kept of those long gone — a room's players come and go all evening: past eight, the idle ones dropped)
      if (this.ledgers.size >= 8) for (const [k, o] of this.ledgers) if (now - o.t > 10 && !o.q) this.ledgers.delete(k)
      this.ledgers.set(sid, (L = { t: now, lx: 0, lz: 0, rx: 0, rz: 0, ax: 0, az: 0, qx: 0, qz: 0, px: 0, pz: 0, q: false }))
    }
    if (now - L.t > 1) { L.lx = L.lz = L.rx = L.rz = L.ax = L.az = 0 }
    L.t = now
    return L
  }
  /**
   * THEIR GAME SAYS THEIR CAR SHOVED OURS (co-op, the `shove` event — docs/PUSH.md): by (dvx, dvz), meeting at (x, z).
   * Ours meets THEIR car as drawn here — a little behind them, eased — so it may have felt less of it, or nothing yet.
   * What they say is added up, and so is what ours felt of them; ours is given whatever more theirs says, along
   * their push (never twice: what ours felt counts against it) — on the next step, as a blow (crashWatch dents it).
   */
  shoved(sid: number, dvx: number, dvz: number, x: number, z: number): void {
    // (in a garage's bay or on its turntable: no car of theirs is there — a late word is let go)
    if (!Number.isFinite(dvx + dvz + x + z) || this.held || this.show) return
    const L = this.ledger(sid)
    L.rx += dvx; L.rz += dvz
    const r = Math.hypot(L.rx, L.rz)
    if (r < 1e-3) return
    const ux = L.rx / r, uz = L.rz / r
    const want = r - ((L.lx + L.ax) * ux + (L.lz + L.az) * uz) - (L.q ? L.qx * ux + L.qz * uz : 0)
    if (want <= 0.02) return
    L.qx = (L.q ? L.qx : 0) + ux * want; L.qz = (L.q ? L.qz : 0) + uz * want; L.px = x; L.pz = z; L.q = true
    this.shoveDue = true
  }
  private shoveDue = false
  /** (each step, before crashWatch) what they've said ours is still owed, given — a parked, held car made live first */
  private shoveApply(): void {
    if (!this.shoveDue) return
    this.shoveDue = false
    const b = this.sim.body
    for (const L of this.ledgers.values()) {
      if (!L.q) continue
      L.q = false
      if (!b.isDynamic()) this.knocked()
      const m = b.mass(), c = b.worldCom()
      if (!(m > 0)) continue
      // (at the point they met, level with its centre of mass: turned as a blow off its middle turns it — never
      //  rolled by it; what the meeting itself rolls, ours' own physics has done)
      b.applyImpulseAtPoint({ x: L.qx * m, y: 0, z: L.qz * m }, { x: L.px, y: c.y, z: L.pz }, true)
      L.ax += L.qx; L.az += L.qz
      this.shovesIn++
    }
  }
  /** (the harness) shoves made up to what the other's game said */
  shovesIn = 0
  /** (held, parked) another's car within r m and moving: made live for it */
  pushComing: ((x: number, z: number, r: number) => boolean) | null = null
  private readonly p0 = { on: false, vx: 0, vy: 0, vz: 0, fx: 0, fz: 0, wx: 0, wy: 0, wz: 0, px: 0, py: 0, pz: 0 }
  private readonly pushAt = new GFX.Vector3()
  /** (the harness) the pushes given: how many steps, the most a step changed the other car (m/s) */
  readonly pushed = { steps: 0, peak: 0 }
  /** (watchEnd's) our velocity as this step's own forces leave it — read again after the world's step */
  private pushMark(): void {
    const s = this.p0
    s.on = false
    if (!this.pushOf || !this.pushNear) return
    const b = this.sim.body, t = b.translation()
    if (!this.pushNear(t.x, t.z, 9)) return
    const v = b.linvel(), f = b.userForce(), w = b.angvel()
    s.vx = v.x; s.vy = v.y; s.vz = v.z; s.fx = f.x; s.fz = f.z; s.wx = w.x; s.wy = w.y; s.wz = w.z; s.px = t.x; s.py = t.y; s.pz = t.z
    s.on = b.isDynamic()
  }
  private pushWatch(dt: number): void {
    const s = this.p0
    if (!s.on) return
    s.on = false
    const pushOf = this.pushOf
    if (!pushOf) return
    const b = this.sim.body, pw = this.physics.pw
    // (touching one of theirs: within 6 cm — where, on average, in our body's space)
    let tgt: PushTarget | null = null, n = 0, lx = 0, ly = 0, lz = 0
    for (let i = 0, nc = b.numColliders(); i < nc; i++) {
      const c1 = b.collider(i)
      if (c1.shapeType() === pw.R.ShapeType.Capsule) continue
      pw.world.contactPairsWith(c1, (c2) => {
        const o = c2.parent(), t = o ? pushOf(o.handle) : null
        if (!t) return
        pw.world.contactPair(c1, c2, (mf, flipped) => {
          for (let k = 0, m = mf.numContacts(); k < m; k++) {
            if (mf.contactDist(k) > 0.06) continue
            const p = flipped ? mf.localContactPoint2(k) : mf.localContactPoint1(k)
            if (!p) continue
            lx += p.x; ly += p.y; lz += p.z; n++; tgt = t
          }
        })
      })
    }
    if (!tgt || !n) return
    const T = tgt as PushTarget
    const m = b.mass(), at = b.translation()
    if (!(m > 0)) return
    // NEVER THROWN BY ANOTHER CAR (2026-12-13 — the user: "another player collided into my car, something big happened
    // and his car flew"; coopfly.mjs: a player on a phone — his game's poses coarser — drove into a car crossing at 40
    // km/h and it went 1.7 m up; head-on 1.9 m, tipped): their car is a solid moved where the network puts it, and a
    // jump of it into ours was put right by flinging ours UP — up to 20 m/s. A car is pushed along the ground, never
    // lifted by one: touching theirs, ours rises no faster than CAR_LIFT (or than it already was) and rolls or pitches no
    // faster than CAR_TIP rad/s (or than it already was); its spin flat on the ground is the blow's, as before
    { const v = b.linvel(), up = Math.max(s.vy, CAR_LIFT)
      if (v.y > up) b.setLinvel({ x: v.x, y: up, z: v.z }, true)
      const w = b.angvel(), wh = Math.hypot(w.x, w.z), cap = Math.max(Math.hypot(s.wx, s.wz), CAR_TIP)
      if (wh > cap) { const f = cap / wh; b.setAngvel({ x: w.x * f, y: w.y, z: w.z * f }, true) } }
    // (put somewhere since — not a step's doing)
    if (Math.hypot(at.x - s.px - s.vx * dt, at.z - s.pz - s.vz * dt) > 0.5) return
    const v = b.linvel()
    // (across the ground only — what the other car is pushed along; the up and down is the ground's)
    const dx = v.x - s.vx - (s.fx / m) * dt, dz = v.z - s.vz - (s.fz / m) * dt, d = Math.hypot(dx, dz)
    if (!Number.isFinite(d) || d < 0.004 || d > 40) return
    const k = m / (m + T.mass)
    b.setLinvel({ x: v.x - dx * k, y: v.y, z: v.z - dz * k }, true)
    { const L = this.ledger(T.sid); L.lx += dx * (1 - k); L.lz += dz * (1 - k) }
    // (a blow's turn too — a corner clipped: its spin as two weights share it; not the steady push's, where the turn a
    //  step is the car's own)
    if (d > 0.6) { const w = b.angvel(); b.setAngvel({ x: w.x - (w.x - s.wx) * k, y: w.y - (w.y - s.wy) * k, z: w.z - (w.z - s.wz) * k }, true) }
    const r = b.rotation(), P = this.pushAt.set(lx / n, ly / n, lz / n).applyQuaternion(this.bq.set(r.x, r.y, r.z, r.w))
    P.x += at.x; P.y += at.y; P.z += at.z
    T.push(-dx * k, -dz * k, P.x, P.z)
    this.pushed.steps++
    if (d * k > this.pushed.peak) this.pushed.peak = d * k
  }
  /** WHERE A SHOVE IS ABOUT TO LAND (the companion's car rams: an impulse, no contact for the watch to find): the
   *  point (the world's) and whose body did it — the next blow found touching nothing is put there. */
  hitHint(x: number, y: number, z: number, other: RAPIER.RigidBody | null): void {
    const h = this.hint
    h.x = x; h.y = y; h.z = z; h.other = other; h.t = performance.now()
  }
  private readonly hint: { x: number; y: number; z: number; other: RAPIER.RigidBody | null; t: number } = { x: 0, y: 0, z: 0, other: null, t: -1e9 }
  /** (the harness) the biggest change of velocity a step has made that was not the car's own doing (m/s); the hardest
   *  a wheel has come down on its stops (m/s). */
  peakDv = 0
  peakLand = 0
  private readonly landPeak = [0, 0, 0, 0]
  /** How fast the body itself has been coming DOWN lately (m/s, its worst over the last half second): a landing is
   *  never harder than the car fell (crashWatch). */
  private fall = 0
  private watchEnd(): void {
    this.pushMark()
    if (!this.damage) return
    const b = this.sim.body, v = b.linvel(), f = b.userForce(), w = b.angvel(), s = this.w0
    const t = b.translation()
    s.vx = v.x; s.vy = v.y; s.vz = v.z; s.fx = f.x; s.fy = f.y; s.fz = f.z; s.wx = w.x; s.wy = w.y; s.wz = w.z; s.px = t.x; s.py = t.y; s.pz = t.z
    s.on = true
  }
  /** Before a step's own forces: what the LAST world step did to the body beyond its own forces and gravity — what
   *  it ran into did that. From `crash.minDv` m/s: a blow, where the contacts say it landed. And the wheels that came
   *  down on their stops. */
  /** Held where it stands (a repair shop's bay — main.ts): the controls ignored, the brakes on. */
  held = false
  /** Within EDGE_WARN m of the valley's edge, heading out (main.ts says "turn back"). */
  edgeNear = false
  /**
   * THE VALLEY'S EDGE (2026-11-28 — the map shrunk to the box, docs/PLAN_explore.md §1): the walls at the playable
   * land's edge stood as they were, and driven into at 89 km/h the car crashed and its engine caught fire. Now, within
   * EDGE_SLOW m of a wall, the car's speed OUTWARD is held under a cap that falls to nothing 8 m short of it — taken off
   * smoothly (≤ 9 m/s², no blow: Damage's crash is a step's change of 4 m/s and more), the gas cut while it pushes out;
   * along the edge or back in it drives as ever.
   */
  private edge(dt: number, t: { x: number; z: number }, c: { throttle: number }): void {
    const B = this.map.play - 40, body = this.sim.body
    let near = false
    for (const axis of [0, 2] as const) {
      const p = axis === 0 ? t.x : t.z, n = Math.sign(p) || 1, d = B - Math.abs(p)
      if (d > EDGE_WARN) continue
      const v = body.linvel(), out = (axis === 0 ? v.x : v.z) * n
      if (out > 0.5) near = true
      if (d > EDGE_SLOW) continue
      const cap = Math.max(0, (d - 8) * 0.32)
      if (out > cap) {
        const cut = Math.min(out - cap, 9 * dt) * n
        body.setLinvel(axis === 0 ? { x: v.x - cut, y: v.y, z: v.z } : { x: v.x, y: v.y, z: v.z - cut }, true)
        // (the gas that drives it outward cut: forward, or in reverse)
        const h = this.sim.heading, f = (axis === 0 ? -Math.sin(h) : -Math.cos(h)) * n
        if ((f > 0.3 && c.throttle > 0) || (f < -0.3 && c.throttle < 0)) c.throttle = 0
      }
    }
    this.edgeNear = near
  }

  private crashWatch(dt: number): void {
    const dm = this.damage, s = this.w0
    if (!dm || !s.on) return
    s.on = false
    // (a LANDING: a wheel down on its stops — one blow to its axle, of the hardest it came down in those steps —
    //  NEVER HARDER THAN THE CAR FELL. 2026-11-30, the user: "the axle and all the tyres get serious damage too fast":
    //  the stops' own speed is a spring's, and spikes — a 3 m drop, the car falling at 7.7 m/s, read 19.5 m/s on one
    //  wheel: its tyre burst and its axle bent. Capped at the body's own fall, a little over: the wheel's rebound
    //  against the car's tilt)
    this.fall = Math.max(this.fall * Math.exp(-dt / 0.5), -s.vy)
    const hh = this.sim.hardHit, lp = this.landPeak, cap = this.fall * 1.15 + 1
    for (let k = 0; k < 4; k++) {
      if (hh[k] > 0) { if (hh[k] > lp[k]) lp[k] = hh[k]; hh[k] = 0 }
      else if (lp[k] > 0) { const sv = Math.min(lp[k], cap); if (sv > this.peakLand) this.peakLand = sv; dm.landing(k, sv); lp[k] = 0 }
    }
    const b = this.sim.body, v = b.linvel(), m = b.mass()
    // (PUT somewhere else since — brought to the rider, set down at a camp, through the crossing: not where a step
    //  could have taken it. No blow in that)
    const at = b.translation()
    if (Math.hypot(at.x - s.px - s.vx * dt, at.y - s.py - s.vy * dt, at.z - s.pz - s.vz * dt) > 0.5) return
    const g = this.physics.pw.world.gravity.y * b.gravityScale()
    // (a body whose mass isn't counted yet — its colliders new — divides by nothing: no blow read from that step)
    if (!(m > 0)) return
    const dx = v.x - s.vx - (s.fx / m) * dt, dy = v.y - s.vy - (s.fy / m + g) * dt, dz = v.z - s.vz - (s.fz / m) * dt
    const d = Math.hypot(dx, dy, dz)
    // (a change of velocity that isn't a number is no blow — let in, it put NaN into the damage, the damage into the
    //  physics, and the car and the camera were nowhere: 2026-12-06)
    if (!Number.isFinite(d)) return
    if (d > this.peakDv) this.peakDv = d
    if (d < DAMAGE.crash.minDv * 0.8) return
    this.blow(dx, dy, dz)
  }
  private blowT = -1e9
  private blowDv = 0
  private readonly bq = new GFX.Quaternion()
  private readonly bp = new GFX.Vector3()
  private readonly bd = new GFX.Vector3()
  /** A BLOW that changed the body's velocity by (dx, dy, dz): where — what the body touches (nothing: the face of it
   *  the push came through) —, against whom, how hard there (the turn it gave the body counted), and what it did. */
  private blow(dx: number, dy: number, dz: number): void {
    const dm = this.damage!, pw = this.physics.pw, body = this.sim.body
    // WHERE: what the body TOUCHES now — every contact point of the narrow phase within a hand of touching, in the
    // body's own space, the deeper the heavier — and AGAINST WHOM: the nearest's body. (Not the solver's contacts and
    // their impulses: the body's CCD runs a hard step in pieces, and by its end those are of the last piece — all
    // zero, measured 2026-11-21: 2 127 manifolds against a wall, 607 with points, none with an impulse.)
    let sum = 0, lx = 0, ly = 0, lz = 0, near = 0.08, other: RAPIER.RigidBody | null = null
    for (let i = 0, n = body.numColliders(); i < n; i++) {
      const c1 = body.collider(i)
      // (the tyre guards — capsules set off from the body: their points are not in its space; they meet slabs only)
      if (c1.shapeType() === pw.R.ShapeType.Capsule) continue
      pw.world.contactPairsWith(c1, (c2) => {
        pw.world.contactPair(c1, c2, (mf, flipped) => {
          for (let k = 0, nc = mf.numContacts(); k < nc; k++) {
            const d = mf.contactDist(k)
            if (d > 0.08) continue
            const p = flipped ? mf.localContactPoint2(k) : mf.localContactPoint1(k)
            if (!p) continue
            const w = 0.1 - Math.max(-0.1, d)
            lx += p.x * w; ly += p.y * w; lz += p.z * w; sum += w
            if (d < near) { near = d; other = c2.parent() }
          }
        })
      })
    }
    const t = body.translation(), r = body.rotation(), q = this.bq.set(r.x, r.y, r.z, r.w), P = this.bp, D = this.bd
    if (sum === 0 && performance.now() - this.hint.t < 300) {
      // (nothing touching, and a ram has just been given: there, where his car met this one — and his is the other)
      const h = this.hint
      h.t = -1e9
      other = h.other
      D.set(dx, dy, dz).normalize().applyQuaternion(q.invert())
      P.set(h.x - t.x, h.y - t.y, h.z - t.z).applyQuaternion(q)
      q.invert()
    } else if (sum === 0) {
      // (nothing touched — a blast: the point of the body's box the push came through, from its middle, against the push)
      const bb = this.bodyBox, hy = this.model.half.y
      D.set(dx, dy, dz).normalize().applyQuaternion(q.invert())
      const k = Math.min(bb.hx / Math.max(1e-6, Math.abs(D.x)), hy / Math.max(1e-6, Math.abs(D.y)), bb.hz / Math.max(1e-6, Math.abs(D.z)))
      P.set(bb.cx - D.x * k, this.model.bottom + hy - D.y * k, bb.cz - D.z * k)
      q.invert()
    } else {
      // (the change of velocity AT the point: the body's turn counted — a corner clipped spins it more than it stops it)
      P.set(lx / sum, ly / sum, lz / sum)
      const w = body.angvel(), s = this.w0, com = body.worldCom(), W = this.bd.copy(P).applyQuaternion(q)
      const ax = w.x - s.wx, ay = w.y - s.wy, az = w.z - s.wz, rx = W.x + t.x - com.x, ry = W.y + t.y - com.y, rz = W.z + t.z - com.z
      dx += ay * rz - az * ry; dy += az * rx - ax * rz; dz += ax * ry - ay * rx
      D.set(dx, dy, dz).normalize().applyQuaternion(q.invert())
      q.invert()
    }
    const dv = Math.hypot(dx, dy, dz)
    if (dv < DAMAGE.crash.minDv) return
    // (ONE CRASH, ONE BLOW: for a third of a second the physics may still be settling it — the body pressed on, ground
    //  between two things, every step another change of velocity. Those are the same crash: only a HARDER one counts)
    const now = performance.now()
    if (now - this.blowT < 330 && dv <= this.blowDv) return
    this.blowT = now; this.blowDv = dv
    dm.doorShut = this.doorOpen < 0.05
    dm.hit(P.x, P.y, P.z, D.x, D.y, D.z, dv)
    if (!this.onCrash) return
    const c = this.crash
    c.dv = dv; c.other = other
    P.applyQuaternion(q)
    c.x = P.x + t.x; c.y = P.y + t.y; c.z = P.z + t.z
    c.dx = dx / dv; c.dy = dy / dv; c.dz = dz / dv
    this.onCrash(c)
  }
  /** A BULLET stops on the car at (x, y, z), flying along (dx, dy, dz) — the world's. */
  shot(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    const dm = this.damage
    if (!dm) return
    const q = this.bq.copy(this.root.quaternion).invert()
    const P = this.bp.set(x, y, z).sub(this.root.position).applyQuaternion(q), D = this.bd.set(dx, dy, dz).applyQuaternion(q)
    dm.doorShut = this.doorOpen < 0.05
    dm.hit(P.x, P.y, P.z, D.x, D.y, D.z, 0, 'shot')
  }
  /** Its wheel's mesh (a torn-off one rolls away — DamageFx), its paint. */
  get wheelPart(): { geo: GFX.BufferGeometry; mat: GFX.Material; r: number } | null { return this.wheelMesh && this.model ? { geo: this.model.wheel, mat: this.wheelMesh.material as GFX.Material, r: this.model.wheelRadius } : null }
  get paintColor(): GFX.Color { return this.uniforms.uPaint.value as GFX.Color }

  private readPose(p: GFX.Vector3, q: GFX.Quaternion): void {
    const t = this.sim.body.translation(), r = this.sim.body.rotation()
    p.set(t.x, t.y, t.z)
    q.set(r.x, r.y, r.z, r.w)
  }

  private readonly e = new GFX.Euler()
  private frameDt = 0
  /** ON A TURNTABLE (the garage — GarageRoom.ts, 2026-12-04): the car DRAWN turned `yaw` about its own middle and raised
   *  `lift` m, its body where physics holds it (the physics paused in there); null: drawn where it is. */
  show: { yaw: number; lift: number } | null = null
  private readonly showQ = new GFX.Quaternion()
  private static readonly UP = new GFX.Vector3(0, 1, 0)
  /** Render frame: the interpolated pose, the wheels, the contact shadow. */
  update(alpha: number): void {
    if (!this.sim || this.loading || this.stowed) return
    this.readPose(this.curP, this.curQ)
    this.pos.lerpVectors(this.prevP, this.curP, alpha)
    this.root.position.copy(this.pos)
    this.root.quaternion.slerpQuaternions(this.prevQ, this.curQ, alpha)
    if (this.show) {
      this.root.position.y += this.show.lift
      this.root.quaternion.premultiply(this.showQ.setFromAxisAngle(Vehicle.UP, this.show.yaw))
    }
    // the driver's door: swung out about its hinge (its rear edge to −x — the driver's side); the others (a passenger's)
    if (this.doorPivot) { const k = Math.min(1, Math.max(0, this.doorOpen)); this.doorPivot.rotation.set(0, -1.15 * k * k * (3 - 2 * k), 0); this.doorPivot.visible = !this.damage?.doorsOff[this.driverIdx] }
    this.doorSet?.update()
    const w = this.sim.wheels, tr = this.model
    // the cockpit: the steering wheel at 14 : 1 to the front wheels, the pedals pressed, the wipers sweeping (P)
    {
      const now = performance.now() / 1000, dt = Math.min(0.1, now - (this.lastT || now)); this.lastT = now
      this.frameDt = dt
      const c = this.sim.controls, steer = (w[0].steer + (w[1]?.steer ?? w[0].steer)) / 2
      this.steerWheel = Math.max(-2.6, Math.min(2.6, steer * 14))
      if (this.wheelPivot) this.wheelPivot.quaternion.setFromAxisAngle(new GFX.Vector3(...tr.steeringAxis).normalize(), this.steerWheel)
      // (the blades by Drops.ts's sum: the rain's drops are wiped where the same sum says the rubber is)
      if (this.wipers || this.wipeT % WIPE_PERIOD > 0.02) this.wipeT += dt
      const sweep = wipeAngle(this.wipeT)
      const gas = Math.max(0, c.throttle), brk = c.brake || c.throttle < 0 ? 1 : 0
      // the CLUTCH pedal (a manual's): down as the drivetrain's clutch opens — pulling away, each shift — eased, a foot's speed
      const open = 1 - (this.sim.drivetrain?.clutch ?? 1)
      this.clutchK += Math.max(-dt * 7, Math.min(dt * 9, open - this.clutchK))
      for (const pt of this.parts) {
        if (pt.kind.startsWith('needle_') || pt.kind.startsWith('lever_') || pt.kind === 'gear_lever') continue // (Cockpit.ts moves them)
        const a = pt.kind === 'pedal_gas' ? gas * 0.32 : pt.kind === 'pedal_brake' ? brk * 0.3 : pt.kind === 'pedal_clutch' ? this.clutchK * 0.34 : pt.kind.startsWith('wiper') ? sweep : 0
        pt.g.quaternion.setFromAxisAngle(pt.axis, a)
      }
      if (this.cockpit) this.cockpit.visible = this.inside || (this.near && this.root.visible)
      { const fine = this.inside || this.close; for (let i = 0; i < this.fine.length; i++) this.fine[i].visible = fine }
      // the needles and the levers: what the car is doing now (only while the cockpit is drawn)
      if (this.anim && this.cockpit?.visible) {
        const D = this.sim.drivetrain, st = this.ckState
        st.speed = this.sim.speed
        st.rpm = D ? (D.we * 30) / Math.PI : 800 + Math.abs(this.sim.speed) * 90
        st.gear = D ? D.gearTarget : 1
        st.gears = D ? D.R.gearbox.ratios.length : 4
        st.selector = D ? D.selector : 'D'
        st.lowRange = !!D?.lowRange
        st.handbrake = !!c.handbrake || !!c.parked
        st.fuel = this.fuel
        this.anim.update(dt, st)
      }
    }
    const dmg = this.damage
    if (dmg) { dmg.doorShut = this.doorOpen < 0.05; dmg.update(Math.min(0.1, this.frameDt)) }
    tr.wheelPos.forEach(([x, y, z], k) => {
      const right = k === 1 || k === 3
      const spin = -w[k].spin
      // (a BENT AXLE: the wheel leans, its top in toward the body; torn off: not there)
      const wd = dmg ? dmg.wheels[k] : null
      this.e.set(right ? -spin : spin, (right ? Math.PI : 0) - w[k].steer, wd ? -wd.bend : 0, 'YZX')
      const m = this.wheels[k]
      m.position.set(x, y + w[k].lift, z)
      m.quaternion.setFromEuler(this.e)
      m.scale.setScalar(wd && wd.off ? 1e-5 : 1)
      m.updateMatrix()
      this.wheelMesh!.setMatrixAt(k, m.matrix)
      // (a dually's rear hub: the pair either side of it)
      if (this.dual && k >= 2) { dualPair(m, right, this.dual, this.dualM); this.wheelMesh!.setMatrixAt(k, this.dualM[0]); this.wheelMesh!.setMatrixAt(k + 2, this.dualM[1]) }
    })
    this.wheelMesh!.instanceMatrix.needsUpdate = true
    // the contact shadow: its grid laid on the ground under the body (world-space vertices, turned with the car)
    const sp = this.shadow.geometry.attributes.position as GFX.BufferAttribute
    const a = sp.array as Float32Array, base = this.shadowBase
    const h = this.sim.heading, cs = Math.cos(h), sn = Math.sin(h)
    for (let i = 0; i < sp.count; i++) {
      const lx = base[i * 3] * this.shadowSize.x, lz = base[i * 3 + 2] * this.shadowSize.z
      const x = this.pos.x + lx * cs + lz * sn, z = this.pos.z - lx * sn + lz * cs
      a[i * 3] = x; a[i * 3 + 1] = this.map.drawnHeight(x, z) + 0.04; a[i * 3 + 2] = z
    }
    sp.needsUpdate = true
    this.shadow.visible = this.pos.y - this.map.height(this.pos.x, this.pos.z) < 3 // (none in the air)
  }

  /** L: headlights on / off / auto (auto = on from dusk). `?lights=off|on` (a developer's: their cost's A/B). */
  private lightMode: 'auto' | 'on' | 'off' = typeof location !== 'undefined' && /^(on|off)$/.test(urlParams().get('lights') ?? '') ? (urlParams().get('lights') as 'on' | 'off') : 'auto'

  /** THE SAND COAT (2026-11-02, the user: "sands like in Over the Hill"): dust that builds up on the body — low down
   *  and on what faces up, in blotches — while it drives on loose sand (a minute or so to coat it), in a sandstorm,
   *  lightly on the valley's dirt tracks; washed off by a ford or the oasis's water (a few seconds) and slowly by
   *  rain. Its colour follows what it was picked up from. One sample of the ground a frame. */
  private readonly coatU = { value: 0 }
  private readonly coatColor = new GFX.Color(0.8, 0.6, 0.42)
  private readonly baseU = { value: 0 }
  private readonly coatTo = new GFX.Color()
  get coat(): number { return this.coatU.value }
  set coat(v: number) { this.coatU.value = Math.min(1, Math.max(0, v)) }
  weather(atmos: Atmosphere, dt: number): void {
    if (!this.sim) return
    const p = this.pos, u = atmos.uniforms, ground = this.map.height(p.x, p.z)
    this.baseU.value = ground
    const speed = Math.min(1, Math.abs(this.sim.speed) / 8)
    const lvl = this.map.waterAt(p.x, p.z)
    const inWater = lvl !== null && lvl - ground > 0.2 && p.y < lvl + 0.6
    const onGround = p.y - ground < 1.5
    const track = Math.max(0, Math.min(1, (0.3 - this.map.wayEdge(p.x, p.z)) / 0.6))
    // THE MUD under it: the marsh's, the mud holes', the banks' (mud.bin) — and a track's in the wet, a little
    const bog = onGround && !inWater ? this.map.mudAt(p.x, p.z) : 0
    // THE RAIN ON IT (Drops.ts): how wet it is, its drops' clocks, its wipers' strokes; its painted mud washed — by
    // the rain, by the water it stands in (how deep at its wheels' ground) —, brought back by the mud it drives through
    this.rain.update(dt, atmos, this.sim.speed, this.wipeT, this.root.position.y, inWater ? lvl! - this.root.position.y : 0, Math.max(bog, onGround && !inWater ? track * 0.2 * u.uWet.value : 0))
    this.shellLook?.set(this.rain.wet, this.rain.washed, this.glassSnowV.x > 0.002)
    if (inWater) { this.coat -= (dt / 3.5) * (0.3 + speed); return }
    const dirt = onGround ? track * 0.35 * (1 - u.uWet.value) : 0
    // (dust off a dry track in a minute or so; MUD out of a bog much sooner, and darker)
    const gain = (dt / 70) * speed * dirt, mudGain = (dt / 22) * speed * bog
    if (gain + mudGain > 0) {
      if (mudGain > gain) this.coatTo.setRGB(0.3, 0.17, 0.1)   // (the wetlands' red-brown clay — 2026-12-12)
      else this.coatTo.setRGB(0.55, 0.45, 0.33)
      this.coatColor.lerp(this.coatTo, Math.min(1, (gain + mudGain) / Math.max(this.coat, 0.05)))
    }
    // (the rain takes the coat off in ~45 s — it was 80: the user, 2026-11-27, "a muddy car in the rain must come clean")
    this.coat += gain + mudGain - (dt / 45) * u.uRain.value
  }
  private lamps: CarLamps | null = null
  /** This car's own shell (its body, its glass — what Damage crumples): the lamps' lit faces follow it. */
  private shell: { body: GFX.BufferGeometry; glass: GFX.BufferGeometry } | null = null
  /** the driver's door's skin and pane (on its own pivot at its hinge) */
  private driverShell: { body: GFX.BufferGeometry; glass: GFX.BufferGeometry | null; hinge: [number, number, number] } | null = null
  /** What snow can lie on (CarSnow.ts): the shell's pieces in the car's own space — the body with its cabin and doors,
   *  the glass, the driver's door (closed) — each with where it sits. */
  snowSurfaces(): { geo: GFX.BufferGeometry; at: [number, number, number] }[] {
    const out: { geo: GFX.BufferGeometry; at: [number, number, number] }[] = []
    if (this.shell) { out.push({ geo: this.shell.body, at: [0, 0, 0] }); if (this.shell.glass.attributes.position) out.push({ geo: this.shell.glass, at: [0, 0, 0] }) }
    const d = this.driverShell
    if (d) { out.push({ geo: d.body, at: d.hinge }); if (d.glass) out.push({ geo: d.glass, at: d.hinge }) }
    return out
  }
  /** The wipers' clock (s — it runs while they sweep; the blades at `wipeAngle` of it): CarSnow.ts wipes by it. */
  get wipeClock(): number { return this.wipeT }
  /** THE SNOW ON THE GLASS (CarSnow.ts): x its cover, y what has come back on the wipers' fans since they stopped, z how
   *  much comes back a second while they sweep — the glass's own look (GLASS_SNOW) drawn while x > 0. */
  private readonly glassSnowV = new GFX.Vector3()
  private glassLook: { mats: (GFX.ShaderMaterial | null)[]; make: () => GFX.ShaderMaterial } | null = null
  /** (CarSnow.ts, when snow first falls on the car) the glass's snow look made — hidden till there is snow on it, its
   *  shader warmed meanwhile; the doors' copies made later take it too (it joins their list). */
  prepareGlassSnow(): void {
    const g = this.glassLook
    if (!g || g.mats[3] || !this.shellLook) return
    g.mats[3] = g.make()
    this.shellLook.extend(3, g.mats[3], 3)
  }
  setGlassSnow(cover: number, back: number, rate: number): void { this.glassSnowV.set(cover, back, rate) }
  /** The car's light (the world's sun, sky, haze, the land's shadow, its own lamps) — for what lies on it (CarSnow.ts). */
  get lightUniforms(): Record<string, GFX.IUniform> { return this.uniforms }
  private beams: GFX.Mesh | null = null
  private readonly beamMat = beamMaterial()
  private brakeK = 0
  private readonly lampL = new GFX.Vector3()
  private readonly lampR = new GFX.Vector3()
  private readonly tailAt = new GFX.Vector3()
  /** (a harness's — scripts/harness/lampshot.mjs) the brake lights held on. */
  brakeHeld = false
  /** The car's lights (2026-10-27, the user: "the headlight comes from the centre of the front, not the headlamps; the
   *  back light should light when we brake; use a light like paint"): the shared uniforms put a painted BEAM from each
   *  lamp on every surface (Atmosphere `headlight()`) and the brake lights' red pool behind; the lenses GLOW, at night
   *  a faint painted cone of light in the air ahead. The BRAKE LIGHTS burn whenever the brake is on while rolling
   *  forward (S / BRAKE; S at a standstill is reverse) or the handbrake is pulled, day or night; with the headlights
   *  on the tail lamps glow dim.
   *  EVERY LIGHT FROM ITS LAMP (2026-11-27, the user: "exactly from the car's brake light and headlight — not a
   *  nanometre off; a round lamp's light round" — Lamps.ts): what glows is the model's own lens faces; each beam on the
   *  world starts at the middle of its lens, on its face; the red pool behind at the middle of the tail lamps still
   *  whole (one broken: at the other). */
  lights(atmos: Atmosphere, dt = 1 / 60): void {
    if (!this.sim || !this.model) return
    // (on by themselves at night)
    // (the look, round 5 — the user's frames: in the golden hour the lamps are already on, their pool on the track
    //  and the tail lamps' red behind: on from the sun ~12° up, down through the dusk)
    const dusk = LOOK > 0 && atmos.sunY < 0.21
    const on = !this.stowed && (this.lightMode === 'on' || (this.lightMode === 'auto' && (atmos.uniforms.uNight.value > 0.25 || dusk)))
    const u = atmos.uniforms, L = this.lamps, hz = this.model.half, q = this.root.quaternion, P = this.root.position
    // (the lenses moved with a dent, back with the repair)
    const rev = this.damage ? this.damage.sim.rev : 0
    if (L && this.shell && rev !== this.lampRev) {
      this.lampRev = rev
      if (this.damage) L.follow(this.shell.body.attributes.position.array, this.shell.glass.attributes.position?.array ?? null)
    }
    // (a model with no lamp known — none of the garage's: its beams from the nose's corners, no glow)
    const at = (k: number, v: GFX.Vector3) => (L?.at[k] ? v.copy(L.at[k]!) : v.set((k & 1 ? 1 : -1) * hz.x * (k < 2 ? 0.7 : 0.75), 0.9, k < 2 ? this.model!.front : this.model!.rear)).applyQuaternion(q).add(P)
    at(0, this.lampL); at(1, this.lampR)
    // (a BROKEN lamp — Damage.ts: no beam from it — its place put far under the ground —, no glow; both: dark)
    const out = this.damage ? this.damage.lamps : NO_LAMPS
    if (out[0]) this.lampL.y -= 1e4
    if (out[1]) this.lampR.y -= 1e4
    const beamOn = on && !(out[0] && out[1])
    u.uHeadL.value.set(this.lampL.x, this.lampL.y, this.lampL.z, beamOn ? 1 : 0)
    u.uHeadR.value.copy(this.lampR)
    u.uHeadDir.value.set(0, 0, -1).applyQuaternion(q)
    u.uHeadUp.value.set(0, 1, 0).applyQuaternion(q)
    const c = this.sim.controls, braking = (c.brake && this.sim.speed > 0.4) || c.handbrake || this.brakeHeld
    this.brakeK = braking ? Math.min(1, this.brakeK + dt / 0.06) : Math.max(0, this.brakeK - dt / 0.12)
    // (the red pool: from between the two tail lamps — from the one left when the other is broken)
    const tailsLeft = (out[2] ? 0 : 0.5) + (out[3] ? 0 : 0.5)
    if (out[2] && !out[3]) at(3, this.tailAt)
    else if (out[3] && !out[2]) at(2, this.tailAt)
    else { at(2, this.tailAt); this.tailAt.add(at(3, this.tailV)).multiplyScalar(0.5) }
    u.uTail.value.set(this.tailAt.x, this.tailAt.y, this.tailAt.z, Math.max(this.brakeK, on && LOOK ? 0.4 : 0) * tailsLeft)   // (the look: the lit tail lamps' own dim pool)
    if (!L) return
    const tailK = 5.0 * Math.max(on ? 0.3 : 0, this.brakeK)
    L.set(on && !out[0] ? 5.5 : 0, on && !out[1] ? 5.5 : 0, out[2] ? 0 : tailK, out[3] ? 0 : tailK)
    this.worn.lit(on ? 4.5 : 0)
    if (this.beams) {
      this.beams.visible = on && !out[0] && !out[1] && (u.uNight.value > 0.05 || dusk)
      this.beamMat.uniforms.uK.value = Math.max(u.uNight.value, dusk ? 0.35 : 0)
    }
  }
  private readonly tailV = new GFX.Vector3()

  /** (scripts/harness/lampshot.mjs) THIS CAR'S LAMPS, CHECKED: each lamp's lenses (where, how big, the shape, how many
   *  of the model's own vertices), and what fails — a lamp missing, a lens not the model's own (`measured`: the E30's),
   *  a lit vertex off its lens's, a beam or the pool not at its lamp. */
  lampCheck(atmos: Atmosphere, measured = false): Record<string, unknown> {
    const m = this.model, L = this.lamps, fails: string[] = []
    if (!m || !L || !this.shell) return { id: this.id, fails: ['no car'] }
    const r = (v: number) => +v.toFixed(4)
    const names = ['headL', 'headR', 'tailL', 'tailR']
    const lamps = Object.fromEntries(L.lamps.map((l, k) => [names[k], l && l.lenses.map((q) => ({ c: q.c.map(r), w: r(q.w), h: r(q.h), shape: q.round ? 'round' : 'square', verts: q.verts ? q.verts.length : 0, of: q.verts ? (q.ofGlass ? 'glass' : 'body') : 'measured' }))]))
    L.lamps.forEach((l, k) => {
      if (!l) { fails.push(`${names[k]}: none`); return }
      if (!measured && l.lenses.some((q) => !q.verts)) fails.push(`${names[k]}: not the model's own lens`)
    })
    // (the two sides the same lamp, across the car)
    for (const k of [0, 2]) {
      const a = L.lamps[k], b = L.lamps[k + 1]
      if (a && b && (Math.abs(a.c[0] + b.c[0]) > 1e-3 || Math.abs(a.c[1] - b.c[1]) > 1e-3 || Math.abs(a.c[2] - b.c[2]) > 1e-3 || a.round !== b.round)) fails.push(`${names[k]} / ${names[k + 1]}: not a pair`)
    }
    const chk = L.check(this.shell.body.attributes.position.array, this.shell.glass.attributes.position?.array ?? null)
    if (chk.off !== 0) fails.push(`a lit vertex ${chk.off} m off its lens's`)
    // (… and on the MODEL's own lens, as loaded: the shell the car draws is a copy of it, the doors after the body — the
    //  same vertex the same number in both. 2026-12-03 – 12-07 the cabin's cut reordered the shell's: the lit faces were
    //  moved onto other faces of it the first frame and checked only against that shell, they passed — whole cars dark)
    if (!this.damage?.sim.rev) {
      const own = L.check(m.body.attributes.position.array, m.glass.attributes.position?.array ?? null)
      if (own.off > 1e-5) fails.push(`a lit vertex ${own.off} m off the model's own lens (the shell's vertices in another order?)`)
    }
    // (the beams' starts and the pool: at the lamps, in the world — single-precision uniforms: under 0.01 mm)
    const u = atmos.uniforms, w = new GFX.Vector3(), q = this.root.quaternion, P = this.root.position
    const world = (k: number) => w.copy(L.at[k]!).applyQuaternion(q).add(P)
    const out = this.damage ? this.damage.lamps : NO_LAMPS
    let beamOff = 0
    if (L.at[0] && L.at[1] && !out[0] && !out[1]) beamOff = Math.max(world(0).distanceTo(new GFX.Vector3(u.uHeadL.value.x, u.uHeadL.value.y, u.uHeadL.value.z)), world(1).distanceTo(u.uHeadR.value))
    let poolOff = 0
    if (L.at[2] && L.at[3] && !out[2] && !out[3]) poolOff = world(2).add(new GFX.Vector3().copy(L.at[3]!).applyQuaternion(q).add(P)).multiplyScalar(0.5).distanceTo(new GFX.Vector3(u.uTail.value.x, u.uTail.value.y, u.uTail.value.z))
    if (beamOff > 1e-5) fails.push(`a beam starts ${beamOff} m off its lamp`)
    if (poolOff > 1e-5) fails.push(`the brake lights' pool ${poolOff} m off the lamps`)
    return { id: this.id, lamps, litOff: chk.off, own: chk.own, drawn: chk.drawn, beamOff: +beamOff.toExponential(1), poolOff: +poolOff.toExponential(1), fails }
  }

  get speedKmh(): number { return this.sim ? Math.abs(this.sim.speed) * 3.6 : 0 }
  /** The heading as DRAWN this frame (the interpolated pose — sim.heading moves only at the 60 Hz steps: a camera that
   *  turned after it turned in 60 Hz steps on a faster screen — docs/PLAN_perf_drive.md §6). */
  get smoothHeading(): number {
    const q = this.root.quaternion
    // (the chassis' −Z through q, as VehicleSim.axes: only x and z needed)
    const fx = -(2 * (q.x * q.z + q.w * q.y)), fz = -(1 - 2 * (q.x * q.x + q.y * q.y))
    return Math.atan2(-fx, -fz)
  }
  get gear(): string { return this.sim?.real?.gearLabel ?? '' }
  /** The driving settings changed in play (the pause menu — main.ts): the gearbox, the aids, the off-road assist taken
   *  by the car being driven at once (a new car takes them when it's built). */
  /** The paint changed in play (the garage in the pause menu): the body's colour at once; null — this world's own. */
  setPaint(hex: string | null): void {
    this.paint = hex
    const def = VEHICLES.find((v) => v.id === this.id)
    ;(this.uniforms.uPaint.value as GFX.Color).set(hex ?? OTH_PAINT[this.id] ?? def?.stock.paint ?? '#b8452e')
  }
  setDriving(d: Vehicle['driving']): void {
    this.driving = { ...d }
    if (!this.sim) return
    this.sim.offroadAssist = d.offroadAssist
    const D = this.sim.drivetrain
    if (D) { D.aids = d.aids === 'standard' ? 'std' : d.aids; D.manual = d.manual }
  }
}

const NO_LAMPS: readonly boolean[] = [false, false, false, false]

/** A part's materials as the rain has the car: [as it always was, its mud washed (`mud`: this car's texture has mud —
 *  the shell's only), wet with the drops on it (where they are drawn — Drops.ts `dropsFor`)]; null: no such look. */
/** What a car's build made for itself — freed when it's built again or let go (the model's own geometry stays: it's
 *  every car's of that kind). */
interface Made { geos: GFX.BufferGeometry[]; mats: GFX.Material[]; meshes: GFX.Mesh[] }
/** (the meshes under the car's root as the build leaves it: theirs, not what's hung on it later — the gear, the hooks) */
function madeMeshes(m: Made, root: GFX.Object3D): Made {
  root.traverse((o) => { if (o instanceof GFX.Mesh) m.meshes.push(o) })
  return m
}
function freeMade(m: Made | null): void {
  if (!m) return
  for (const x of m.meshes) x.dispose()
  for (const g of m.geos) g.dispose()
  for (const x of m.mats) x.dispose()
}

function rainMats(make: (defines: Record<string, string>) => GFX.ShaderMaterial, mud: boolean, shell: boolean): (GFX.ShaderMaterial | null)[] {
  const M: Record<string, string> = mud && shell ? { MUD: '' } : {}
  return [make({}), mud && shell ? make(M) : null, dropsDrawn() ? make({ DROPS: '', ...M }) : null]
}

/**
 * A CAR'S SHELL AS THE RAIN HAS IT (2026-11-27, the user: "make sure it all costs 0"): the drops and the washed mud are
 * work in the shader — a little even with nothing to show (the pixel's steps taken, the mud's colour looked for). So
 * each look is its OWN shader on its own mesh over the same geometry, and only the one that is so is drawn: a car DRY
 * AND AS PAINTED — nearly always — is drawn by the shader it had before there was any rain on it, to the instruction;
 * WASHED (the rain or a ford has taken mud off: till the mud is back), with the mud's wash; WET, with the drops too.
 * The others are hidden — they cost a mesh not drawn, and the layer warms their shaders at the load (gfx/scene.ts: the
 * first drop of rain is no stall).
 */
class RainShell {
  private readonly parts: (GFX.Mesh | null)[][] = []
  private readonly where: { parent: GFX.Object3D; geo: GFX.BufferGeometry; order: number }[] = []
  private look = 0
  /** A part of the shell (its geometry, its materials by look — `rainMats`; [3] the snow on the glass), under `parent`. */
  add(parent: GFX.Object3D, geo: GFX.BufferGeometry, mats: (GFX.ShaderMaterial | null)[], order: number): void {
    const meshes = mats.map((m, k) => (m ? this.mesh(parent, geo, m, order, k === 0) : null))
    this.parts.push(meshes)
    this.where.push({ parent, geo, order })
    this.look = 0
  }
  private mesh(parent: GFX.Object3D, geo: GFX.BufferGeometry, m: GFX.ShaderMaterial, order: number, on: boolean): GFX.Mesh {
    const mesh = new GFX.Mesh(geo, m)
    mesh.frustumCulled = false
    mesh.renderOrder = order
    mesh.visible = on
    parent.add(mesh)
    return mesh
  }
  /** A look made later (the snow on the glass — CarSnow.ts, the first time snow falls on the car): its own mesh on each
   *  part of the order given (3: the glass), hidden — the layer warms its shader before it is shown. */
  extend(k: number, m: GFX.ShaderMaterial, order: number): void {
    this.parts.forEach((P, i) => { if (this.where[i].order === order && !P[k]) P[k] = this.mesh(this.where[i].parent, this.where[i].geo, m, order, false) })
    this.look = -1
  }
  /** Wet (the drops, where they are drawn); else washed (some of its mud is off); else as it always was. A part with
   *  no such look of its own (the glass has no mud; no drops on this device) takes the nearest it has. SNOW on the
   *  glass: its look [3], where a part has it (the body's look as without). */
  set(wet: boolean, washed: boolean, snow = false): void {
    const base = wet ? 2 : washed ? 1 : 0, look = base + (snow ? 4 : 0)
    if (look === this.look) return
    this.look = look
    for (const P of this.parts) {
      let k = snow && P[3] ? 3 : base
      while (k > 0 && !P[k]) k--
      // (wet with no drops drawn here, the mud washed: its washed look)
      for (let i = 0; i < P.length; i++) if (P[i]) P[i]!.visible = i === k
    }
  }
}

/** Parts merged into one geometry: each given the attributes the others have, as floats (a missing colour → white,
 *  paint mask / uv → 0: what the shader read for it before — no USE_COLOR / an attribute's default), all indexed or
 *  none. */
function mergeParts(parts: GFX.BufferGeometry[]): GFX.BufferGeometry {
  const names = [...new Set(parts.flatMap((g) => Object.keys(g.attributes)))]
  const indexed = parts.every((g) => g.index)
  const ready = parts.map((g0) => {
    const g0b = indexed ? g0 : g0.index ? g0.toNonIndexed() : g0
    const g = new GFX.BufferGeometry()
    const n = g0b.attributes.position.count
    for (const name of names) {
      const a = g0b.attributes[name] as GFX.BufferAttribute | undefined
      const size = a?.itemSize ?? (parts.find((p) => p.attributes[name])!.attributes[name] as GFX.BufferAttribute).itemSize
      const out = new Float32Array(n * size)
      if (a) for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c)
      else out.fill(name === 'color' ? 1 : 0)
      g.setAttribute(name, new GFX.BufferAttribute(out, size))
    }
    if (indexed) g.setIndex(Array.from(g0b.index!.array))
    return g
  })
  const merged = mergeGeometries(ready)
  if (!merged) throw new Error('the car parts would not merge')
  // (where each part lies in it — DoorSet copies a door's out)
  let v0 = 0, i0 = 0
  merged.userData.parts = ready.map((g): PartRange => {
    const r = { v0, vn: g.attributes.position.count, i0, in: g.index ? g.index.count : 0 }
    v0 += r.vn; i0 += r.in
    return r
  })
  return merged
}

/** A part's place in a merged geometry: its vertices, its indices. */
interface PartRange { v0: number; vn: number; i0: number; in: number }

/** Each vertex's door (DoorSet): parts `first`… of the merged geometry are doors `ids` (their index in the model). */
function markDoors(merged: GFX.BufferGeometry, first: number, ids: number[]): void {
  const a = new Float32Array(merged.attributes.position.count)
  const parts = merged.userData.parts as PartRange[]
  ids.forEach((k, j) => { const r = parts[first + j]; if (r) a.fill(k + 1, r.v0, r.v0 + r.vn) })
  merged.setAttribute('doorId', new GFX.BufferAttribute(a, 1))
}
/** A geometry drawn by the doors' materials that is no door of the body (the driver's own pivot): door 0 everywhere. */
function noDoor(g: GFX.BufferGeometry): GFX.BufferGeometry {
  if (!g.attributes.doorId) g.setAttribute('doorId', new GFX.BufferAttribute(new Float32Array(g.attributes.position.count), 1))
  return g
}
/** A part of a merged geometry copied out, about `at` (a door's hinge): every attribute as it is now (its dents). */
function slicePart(m: GFX.BufferGeometry, r: PartRange, at: readonly number[], into: GFX.BufferGeometry | null = null): GFX.BufferGeometry {
  const g = into ?? new GFX.BufferGeometry()
  for (const [name, a0] of Object.entries(m.attributes)) {
    const a = a0 as GFX.BufferAttribute, n = a.itemSize, src = a.array as Float32Array
    const out = src.slice(r.v0 * n, (r.v0 + r.vn) * n)
    if (name === 'position') for (let i = 0; i < r.vn; i++) { out[i * 3] -= at[0]; out[i * 3 + 1] -= at[1]; out[i * 3 + 2] -= at[2] }
    if (name === 'doorId') out.fill(0)
    const have = g.attributes[name] as GFX.BufferAttribute | undefined
    if (have && have.array.length === out.length) { (have.array as Float32Array).set(out); have.needsUpdate = true }
    else g.setAttribute(name, new GFX.BufferAttribute(out, n))
  }
  if (!into && m.index && r.in) {
    const idx = (m.index.array as ArrayLike<number>), out = new Uint32Array(r.in)
    for (let i = 0; i < r.in; i++) out[i] = idx[r.i0 + i] - r.v0
    g.setIndex(new GFX.BufferAttribute(out, 1))
  }
  g.computeBoundingSphere()
  return g
}

/** A DOOR TORN OFF, to throw (DamageFx.door): a copy of what its pivot `pv` draws — the same geometry as it stands now
 *  (its dents), the car's own materials —, in the world where the door is, its origin moved to the door's middle;
 *  and its half-size (x through its skin). */
function throwCopy(pv: GFX.Object3D, d: CarDoor): { obj: GFX.Object3D; half: GFX.Vector3 } {
  pv.updateWorldMatrix(true, false)
  const mid = new GFX.Vector3(0, (d.bottom + d.top) / 2, d.length / 2)
  const obj = new GFX.Group(), inner = new GFX.Group()
  inner.position.copy(mid).negate()
  pv.traverse((o) => {
    const m = o as GFX.Mesh
    if (!m.isMesh || o === pv) return
    const c = new GFX.Mesh(m.geometry.clone(), m.material)
    c.position.copy(m.position); c.quaternion.copy(m.quaternion); c.scale.copy(m.scale); c.renderOrder = m.renderOrder
    c.frustumCulled = false
    inner.add(c)
  })
  obj.add(inner)
  const s = new GFX.Vector3()
  pv.matrixWorld.decompose(obj.position, obj.quaternion, s)
  obj.position.copy(mid.clone().applyMatrix4(pv.matrixWorld))
  return { obj, half: new GFX.Vector3(0.07, Math.max(0.2, (d.top - d.bottom) / 2), Math.max(0.3, d.length / 2)) }
}

/**
 * THE DOORS THAT OPEN (2026-11-28 — a passenger getting in or out, GTA's: the front passenger's door, the back ones):
 * each door stands in the body's one mesh, its vertices marked (`doorId` — VERT hides them while uDoorHide says that
 * door is open); opened, the door is drawn on a pivot at its hinge — a copy of its part of the shell as it is right
 * then, its dents too — swung out its own way (the left ones to −x, the right to +x); shut, the pivot is hidden and the
 * body's own is drawn again. While every door is shut nothing more is drawn than before.
 */
class DoorSet {
  readonly open: number[]
  private readonly piv: (GFX.Group | null)[]
  private readonly copies: ({ body: GFX.BufferGeometry; glass: GFX.BufferGeometry | null } | null)[]
  private readonly was: boolean[]
  constructor(
    private readonly truck: TruckModel,
    private readonly root: GFX.Object3D,
    private readonly hide: GFX.Vector4,
    private readonly shell: RainShell,
    private readonly mats: { body: (GFX.ShaderMaterial | null)[]; glass: (GFX.ShaderMaterial | null)[] },
    private readonly body: GFX.BufferGeometry,
    private readonly glass: GFX.BufferGeometry,
    /** door index → its part in the body (and the glass: -1 none) */
    private readonly where: Map<number, { b: number; g: number }>,
    /** the doors torn off (CarDamage.doorsOff): hidden in the body and on their pivots till it's mended */
    private readonly off: readonly boolean[] | null = null,
  ) {
    this.open = truck.doors.map(() => 0)
    this.piv = truck.doors.map(() => null)
    this.copies = truck.doors.map(() => null)
    this.was = truck.doors.map(() => false)
    hide.set(0, 0, 0, 0)
  }
  /** Door `k` (the model's index) opens here (not the driver's, on our own car: its own pivot). */
  has(k: number): boolean { return this.where.has(k) }
  /** Door k's copy taken from the shell as it is now — made the first time, refreshed after. */
  private copy(k: number): GFX.Group | null {
    const w = this.where.get(k)
    if (!w) return null
    const d = this.truck.doors[k]
    const bp = (this.body.userData.parts as PartRange[])[w.b], gp = w.g >= 0 ? (this.glass.userData.parts as PartRange[])[w.g] : null
    let c = this.copies[k]
    if (!c) {
      c = this.copies[k] = { body: slicePart(this.body, bp, d.hinge), glass: gp ? slicePart(this.glass, gp, d.hinge) : null }
      const pv = (this.piv[k] = new GFX.Group())
      pv.position.set(...d.hinge)
      pv.visible = false
      this.shell.add(pv, c.body, this.mats.body, 0)
      if (c.glass) this.shell.add(pv, c.glass, this.mats.glass, 3)
      this.root.add(pv)
    } else {
      slicePart(this.body, bp, d.hinge, c.body)
      if (c.glass && gp) slicePart(this.glass, gp, d.hinge, c.glass)
    }
    return this.piv[k]
  }
  /** (a door torn off — DamageFx.door) a copy of door k as it stands now, to throw. */
  part(k: number): { obj: GFX.Object3D; half: GFX.Vector3 } | null {
    const pv = this.copy(k)
    if (!pv) return null
    const v = Math.min(1, Math.max(0, this.open[k])), e = v * v * (3 - 2 * v), d = this.truck.doors[k]
    pv.rotation.set(0, d.side * 1.15 * e, 0)
    return throwCopy(pv, d)
  }
  update(): void {
    for (const [k] of this.where) {
      const v = Math.min(1, Math.max(0, this.open[k])), gone = !!this.off?.[k], on = v > 0.002 && !gone, d = this.truck.doors[k]
      if (on && !this.was[k]) this.copy(k)
      this.was[k] = on
      const pv = this.piv[k]
      if (pv) {
        pv.visible = on
        const e = v * v * (3 - 2 * v)
        pv.rotation.set(0, d.side * 1.15 * e, 0)
      }
      const hv = on || gone ? 1 : 0
      if (k === 0) this.hide.x = hv; else if (k === 1) this.hide.y = hv; else if (k === 2) this.hide.z = hv; else if (k === 3) this.hide.w = hv
    }
  }
}

/** ?grain=0 (the cost A/B — scripts/harness/abgpu.mjs): the vehicles' paint grain off. */
/** A DUALLY'S REAR PAIR: the hub's wheel matrix `m` moved out and in by `d` (car space) — the outer one, the inner one. */
const _dT = new GFX.Matrix4()
function dualPair(m: GFX.Object3D, right: boolean, d: number, out: GFX.Matrix4[]): void {
  const s = right ? 1 : -1
  out[0].multiplyMatrices(_dT.makeTranslation(s * d, 0, 0), m.matrix)
  out[1].multiplyMatrices(_dT.makeTranslation(-s * d, 0, 0), m.matrix)
}

/** (the painted-miniature paint — uMatte in the car shader; `?carmatte=0` the paint as before 2026-12-17) */
export const CAR_MATTE = typeof location !== 'undefined' && urlParams().get('carmatte') === '0' ? 0 : 1
export const GRAIN_OFF = typeof location !== 'undefined' && urlParams().get('grain') === '0'

/** Paint per car on this map: the off-roader in rust red (the shelved G500 too), the shelved E30 in cream. */
// (muted, a little faded — worn paint, not a toy's: 2026-11-10, the user: "too cartoonish")
// (the kit's cars: each its own colour — catalogue `stock.paint`)
/** (the valley's edge — Vehicle.edge: "turn back" within EDGE_WARN m heading out; slowed within EDGE_SLOW m) */
const EDGE_WARN = 160, EDGE_SLOW = 75
/** (pushWatch) the fastest another car may lift ours (m/s) and roll or pitch it (rad/s) — 2026-12-13, coopfly.mjs */
const CAR_LIFT = 1.5, CAR_TIP = 1.2
const OTH_PAINT: Record<string, string> = { g500: '#b8452e', e30: '#efe4cc' }
/** Car `id`'s own colour (its real machine's — the shelved ones' as ours draws them) */
export const factoryPaint = (id: string): string => OTH_PAINT[id] ?? vehicleDef(id).stock.paint
/** Car `id`'s own paint (no garage colour chosen) — ours and the copy another player draws of it alike. */
export function carPaint(id: string): string { return OTH_PAINT[id] ?? vehicleDef(id).stock.paint }

const VERT = /* glsl */ `
in float paintMask;
#ifdef DOORS
// (DoorSet) which door a vertex of the body is (its index + 1; 0: the body's own) — hidden while that door is open
in float doorId;
uniform vec4 uDoorHide;
#endif
#ifdef DAMAGE
in float dmg;
out float vDmg;
#endif
out vec3 vWorld;
out vec3 vLocal;
out vec3 vN;
out vec2 vUv;
out vec3 vCol;
out float vPaint;
void main() {
  mat4 M = modelMatrix;
#ifdef USE_INSTANCING
  M = modelMatrix * instanceMatrix; // (the four wheels: one draw)
#endif
  vec4 w = M * vec4(position, 1.0);
  vWorld = w.xyz;
  vLocal = position;
  vN = normalize(mat3(M) * normal);
  vUv = uv;
#ifdef USE_COLOR
  vCol = color;
#else
  vCol = vec3(1.0);
#endif
  vPaint = paintMask;
#ifdef DAMAGE
  vDmg = dmg;
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
#ifdef DOORS
  int di = int(doorId + 0.5);
  if (di > 0 && uDoorHide[di - 1] > 0.5) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
#endif
}
`

/** The car's surface shader (the bike uses it too — Bike.ts): this world's light, the paint, the sand coat. */
export const VEHICLE_FRAG_SRC = () => FRAG
const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
uniform vec4 uFarGrid;
${SHADOW_GLSL}
uniform sampler2D uMap;
uniform sampler2D uPaintMask;
#ifdef USE_NORMALMAP_OTH
uniform sampler2D uNormalMap;
#endif
uniform vec3 uPaint;
uniform float uMatte;
uniform float uCoat;
uniform vec3 uCoatColor;
uniform float uCarBase;
#ifdef MUD
// (Drops.ts) the texture's own mud washed off: above x by the rain, below y by a ford (m above the car's wheels' ground — z, the world's)
uniform vec3 uMud;
#endif
${DROPS_GLSL}
#ifdef GLASS_SNOW
// (CarSnow.ts) the snow on the glass: x its cover (0 … 1), y what has come back on the wipers' fans since they stopped,
// z how much comes back a second while they sweep
uniform vec3 uGlassSnow;
#endif
#ifdef DAMAGE
// (Damage.ts) per vertex: 1 on a cracked pane of glass (the body's is not read). uChar: a burnt-out car's soot;
// uCrack: the cracks' pattern (scripts/oth/damage.py)
in float vDmg;
uniform float uChar;
uniform sampler2D uCrack;
#endif
in vec3 vWorld;
in vec3 vLocal;
in vec3 vN;
in vec2 vUv;
in vec3 vCol;
in float vPaint;
#ifdef OTH_NEARCUT
// (the character seen from his own eyes — Character.ts: what of him is nearer the eye than uNearCut is cut away)
in float vCamD;
uniform float uNearCut;
#endif
#ifndef NO_GRAIN
// the grain's height (0 … ~1) at p (the vehicle's space, m): GRAINS — a small dome round each of the cellular noise's
// points (the texture's A: the distance to the nearest, in cells; 16 cells a tile) — at TWO SIZES by the distance, both
// fixed on the surface: up close SAND (9.6 tiles a metre: a grain every ~6.5 mm, ~4.5 mm across — the user: "so small,
// like sand grains"; share t1), further off the coarser DOTS (3.2 / m: every ~2 cm, ~1 cm across; share t2 — sand
// grains are under a pixel past ~2 m, and the top of the car showed none); over a faint orange peel (×4.5 / m); along
// each axis the face takes (w); one written out per axis (no loop — docs/MIGRATION.md)
float vehGrain1(vec2 uv, float wi, float o, float t1, float t2) {
  if (wi < 0.03) return 0.0;
  float d1 = texture(uNoise, uv * 9.6 + o).a / 0.36, d2 = texture(uNoise, uv * 3.2 + o + 0.53).a / 0.28;
  return wi * (t1 * sqrt(max(0.0, 1.0 - d1 * d1)) + t2 * sqrt(max(0.0, 1.0 - d2 * d2)) + 0.2 * texture(uNoise, uv * 4.5 + o * 0.7 + 0.17).g);
}
float vehGrainH(vec3 p, vec3 w, float t1, float t2) { return vehGrain1(p.yz, w.x, 0.0, t1, t2) + vehGrain1(p.xz, w.y, 0.41, t1, t2) + vehGrain1(p.xy, w.z, 0.83, t1, t2); }
#endif
void main() {
#ifdef OTH_NEARCUT
  if (vCamD < uNearCut) discard;
#endif
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
#ifdef DROPS
  // (the pixel's steps over the face, in the car's space and the world's — for the drops' map: taken here, before any branch)
  vec3 dDlx = dFdx(vLocal), dDly = dFdy(vLocal), dWx = dFdx(vWorld), dWy = dFdy(vWorld);
#endif
#ifdef USE_NORMALMAP_OTH
  // THE NORMAL MAP (the character's: his muscles, the cloth's weave — scripts/oth/hero.py; OpenGL's +y), its tangent
  // frame from the screen-space derivatives (no tangents in the mesh). (Checked lit at noon, 2026-11-09: y as stored —
  // negated, his face was lit from below.)
  {
    vec3 nm = texture(uNormalMap, vUv).xyz * 2.0 - 1.0;
    vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld);
    vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
    vec3 dp2p = cross(dp2, N), dp1p = cross(N, dp1);
    vec3 T = dp2p * du1.x + dp1p * du2.x, B = dp2p * du1.y + dp1p * du2.y;
    float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-24));
    N = normalize(T * (im * nm.x) + B * (im * nm.y) + N * nm.z);
  }
#endif
  vec3 V = normalize(uCamPos - vWorld);
  float sun = sunVisibility(vWorld.xz);
#ifdef GLASS
#ifndef GLASS_A
#define GLASS_A 0.42
#endif
  // WINDOWS: lightly tinted glass — the cabin shows through, the sky reflects in it by Fresnel, the sun glints
  float F = 0.08 + 0.88 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 R = reflect(-V, N);
  vec3 sky = skyColor(normalize(vec3(R.x, abs(R.y) + 0.05, R.z)));
  vec3 c = mix(vec3(0.05, 0.065, 0.075) * (ambient(N) + uSunColor * 0.25), sky * 0.85, F);
  c += uSunColor * sun * pow(max(dot(R, uSunDir), 0.0), 220.0) * 2.5;
  float ga = mix(gl_FrontFacing ? GLASS_A : 0.42, 0.95, F); // (a darker tint — GLASS_A — from OUTSIDE only: looking out through it, the pane's back, the view stays clear)
#ifdef DAMAGE
  if (vDmg > 0.5) {
    // A CRACKED PANE: the cracks' white lines over it — laid along the pane's own face —, the glass a little milky
    vec3 nl = abs(normalize(cross(dFdx(vLocal), dFdy(vLocal)) + 1e-7));
    vec2 cuv = nl.x > max(nl.y, nl.z) ? vLocal.zy : nl.z > nl.y ? vLocal.xy : vLocal.xz;
    float cr = texture(uCrack, cuv * 1.15 + 0.37).r;
    vec3 lit = ambient(N) + uSunColor * sun * 0.9;
    c = mix(mix(c, vec3(0.55, 0.6, 0.6) * lit, 0.12), vec3(0.86, 0.9, 0.89) * lit, cr * 0.9);
    ga = max(ga + 0.08, cr * 0.95);
  }
#endif
#ifdef GLASS_SNOW
  // SNOW ON THE GLASS (CarSnow.ts, 2026-12-21 — the user: "make sure the wiper can wipe it from the window like we do for
  // rain"): a windscreen is too steep for the deposit's grid (from above it is a few cells deep), so here it is a film of
  // flakes laid along the pane's own face (never stretched): scattered flakes at first, joining into a cover (x — more on
  // a pane leaning back, some even on an upright one); where a wiper's blade passes (Drops.ts wipedBy, the rain's own
  // test, per pixel) only what has fallen since (z a second while they sweep; y once they've stopped). From OUTSIDE the
  // snow lit as the deposit is; from the SEAT the day's light through it — bright where thin, never dark grains.
  {
    vec3 Nout = gl_FrontFacing ? N : -N;
    vec3 sl = abs(normalize(cross(dFdx(vLocal), dFdy(vLocal)) + 1e-7));
    vec2 suv = sl.x > max(sl.y, sl.z) ? vLocal.zy : sl.z > sl.y ? vLocal.xy : vLocal.xz;
    // (how much it holds: all of it on a pane leaning back, most on an upright windscreen, less on a side window — they
    //  face the car's sides —, none on what faces down)
    float stick = mix(0.75, 1.0, smoothstep(0.0, 0.5, Nout.y)) * smoothstep(-0.35, -0.1, Nout.y) * mix(1.0, 0.65, smoothstep(0.6, 0.9, sl.x));
    float ago = min(wipedBy(vLocal, uWipA, uWipRestA, uWipA.w * 0.13), wipedBy(vLocal, uWipB, uWipRestB, uWipB.w * 0.13));
    float lv = ago < 999.0 ? min(uGlassSnow.x, uWipe.y > 0.0 ? uGlassSnow.y : uGlassSnow.z * ago) : uGlassSnow.x;
    // (irregular patches — the noise's soft layers — with flaky edges: its cells, ~7 mm; some places sooner): at a low level
    // the highest only — scattered flakes and small clumps —, joining as it rises; the last holes where it is lowest
    float grow = lv * stick * (0.8 + 0.4 * texture(uNoise, suv * 0.35 + 0.29).g);
    float h = 0.5 * texture(uNoise, suv * 0.9 + 0.13).r + 0.3 * texture(uNoise, suv * 2.7 + 0.41).g + 0.2 * texture(uNoise, suv * 7.3 + 0.77).r
            + 0.22 * (0.45 - texture(uNoise, suv * 9.0 + 0.23).a);
    float t = 1.0 - grow * 0.8;
    float e = 0.02 + 3.0 * length(fwidth(vLocal));
    float cov = smoothstep(t - e, t + e, h);
    float th = clamp((h - t) * 4.0, 0.0, 1.0);
    if (cov > 0.002) {
      vec3 sc;
      if (gl_FrontFacing) {
        // (lit as rough snow — its lumps face every way, many of them up: an upright pane's snow catches the sky too)
        vec3 Ns = normalize(N + vec3(0.0, 0.9, 0.0));
        sc = shade(vec3(0.4, 0.43, 0.49) * mix(0.84, 1.0, th), Ns, V, 0.6, 0.04, 1.0, sun, 0.3);
        sc *= mix(vec3(0.82, 0.88, 1.0), vec3(1.0), clamp(dot(Ns, uSunDir) * 2.0, 0.0, 1.0));
      } else {
        vec3 day = uAmbSky * 1.25 + uSunColor * max(uSunDir.y, 0.0) * 0.4 * sun;
        sc = vec3(0.86, 0.9, 0.96) * day * mix(1.0, 0.6, th);
      }
      c = mix(c, sc, cov);
      ga = mix(ga, gl_FrontFacing ? 0.97 : mix(0.75, 0.95, th), cov);
    }
  }
#endif
#ifdef DROPS
  // THE RAIN'S DROPS on the pane (Drops.ts): each a small lens. From OUTSIDE the pane's own dark under it, the sky's
  // light on its upper shoulder, the sky mirrored at its rim; from the SEAT the world through it turned over — the sky
  // in its foot, the ground in its head —, a dark rim. A glint of the sun on either.
  {
    vec3 dTw, dBw;
    vec4 dr = dropsOn(vLocal, dDlx, dDly, dWx, dWy, 1.0, dTw, dBw);
    if (dr.z > 0.003) {
      vec3 lean = dTw * dr.x + dBw * dr.y;
      vec3 Nd = normalize(N + lean * (gl_FrontFacing ? 0.85 : -0.85));
      vec3 Rd = reflect(-V, Nd);
      float Fd = 0.1 + 0.8 * pow(1.0 - max(dot(Nd, V), 0.0), 3.0);
      vec3 dc;
      float da;
      if (gl_FrontFacing) {
        // (the shoulder that faces the sky and the sun: a small crescent of their light, not the whole drop)
        float sh = smoothstep(0.25, 0.8, dot(lean, normalize(uSunDir + vec3(0.0, 0.8, 0.0))) / max(dr.z, 1e-3));
        dc = c * 0.8 + skyColor(vec3(0.0, 1.0, 0.0)) * (0.3 * sh);
        Fd *= 0.45;
        da = 0.85;
      } else {
        vec3 Ld = normalize(-V - lean * 1.6);
        vec3 ground = vec3(0.09, 0.1, 0.07) * (ambient(vec3(0.0, 1.0, 0.0)) + uSunColor * 0.5);
        dc = mix(ground, skyColor(normalize(vec3(Ld.x, abs(Ld.y) + 0.02, Ld.z))), smoothstep(-0.2, 0.25, Ld.y));
        dc *= 1.0 - 0.45 * smoothstep(0.55, 1.0, length(dr.xy) / max(dr.z, 1e-3));
        da = 0.82;
      }
      dc = mix(dc, skyColor(normalize(vec3(Rd.x, abs(Rd.y) + 0.05, Rd.z))), Fd) + uSunColor * sun * pow(max(dot(Rd, uSunDir), 0.0), 90.0) * 1.6;
      c = mix(c, dc, dr.z);
      ga = mix(ga, da, dr.z);
    }
    // (a run's wet thread, the blade's arcs: a film on the pane)
    ga = min(1.0, ga + 0.1 * dr.w);
  }
#endif
  gl_FragColor = vec4(applyAtmos(c, vWorld), ga);
#else
  vec3 albedo = vCol;
#ifdef USE_MAP_OTH
#ifdef FLAT_MAP
  // (Pieces.ts FLAT: a tiling scan read far down its mips — its mean colour, a broad soft tone left: flat paint, no photo grain)
  vec4 tex = texture(uMap, vUv, 7.0);
#else
  vec4 tex = texture(uMap, vUv);
#endif
#ifdef ALPHA_CUT
  if (tex.a < 0.5) discard;
#endif
#ifdef MUD
  // THE MUD PAINTED INTO THE TEXTURE (carkit.paint_texture: brown thrown up the flanks, over the pale paint) WASHED
  // OFF (Drops.ts): found by its colour — warm, and not as red as the rust —, taken back to the paint's pale where the
  // rain's line has come down past it (in streaks: the line wavers along the car) or a ford's has come up
  float mudGone = 0.0;
  {
    float mud = clamp((tex.r - tex.b) * 9.0, 0.0, 1.0) * (1.0 - smoothstep(1.9, 2.8, tex.r / max(tex.g, 1e-3)));
    float h = vWorld.y - uMud.z + 0.05 * sin(vLocal.z * 37.0 + vLocal.x * 29.0) + 0.03 * sin(vLocal.z * 113.0 + vLocal.x * 71.0);
    mudGone = mud * max(smoothstep(-0.04, 0.04, h - uMud.x), 1.0 - smoothstep(-0.03, 0.03, h - uMud.y));
    tex.rgb = mix(tex.rgb, vec3(0.8), mudGone);
  }
#endif
  albedo *= tex.rgb;
#endif
  // the paint takes the panel's hue, keeps its shading; white = the model's own colours
  // (2 in the slot: a bike's unpainted BODYWORK — its plastics, its frame: the grain's dots, not the tint)
  float body = step(1.5, vPaint);
  float m = max(vPaint - 2.0 * body, 0.0);
  // (−1: the cabin — loadModels)
  float cab = step(vPaint, -0.5);
#ifdef USE_PAINTMAP
#ifdef MUD
  m *= mix(texture(uPaintMask, vUv).r, 1.0, mudGone);   // (washed: the paint again, in the car's colour)
#else
  m *= texture(uPaintMask, vUv).r;
#endif
#endif
  float lum = dot(albedo, vec3(0.3, 0.59, 0.11));
  float isWhite = step(2.95, uPaint.r + uPaint.g + uPaint.b);
  // THE PAINTED-MINIATURE PAINT (uMatte, 2026-12-17 — the user's references, chosen side by side in the game: "middle is
  // good, make all cars look like it"): every car's paint matte, muted and a little darker, its sides darker than its top,
  // fine dark speckle in clusters, its bare metal worn and streaked — each laid along the car's own faces, never
  // stretched; no sun sheen, half the sky's glow, a softer rim. The models as they were. ?carmatte=0: the old paint
  albedo = mix(albedo, uPaint * mix(lum * 1.3 + 0.08, lum * 1.12 + 0.03, uMatte), m * (1.0 - isWhite));
  if (uMatte > 0.0) {
    // (the car's own faces: each texture laid flat along them, never stretched)
    vec3 fl = abs(normalize(cross(dFdx(vLocal), dFdy(vLocal)) + 1e-7));
    vec2 puv = fl.x > max(fl.y, fl.z) ? vLocal.zy : fl.z > fl.y ? vLocal.xy : vLocal.xz;
    // a faint dark-to-normal tone, soft
    float tone = 0.1 * smoothstep(0.35, 0.8, texture(uNoise, puv * 0.45 + 0.21).r);
    // SPECKLE: pin-sized chips and pits, two sizes (the cells' centres — A, Worley F1), in clusters
    float cl = smoothstep(0.25, 0.65, texture(uNoise, puv * 0.9 + 0.43).g);
    float s1 = 1.0 - smoothstep(0.075, 0.11, texture(uNoise, puv * 2.2 + 0.17).a);
    float s2 = 1.0 - smoothstep(0.085, 0.125, texture(uNoise, puv * 4.6 + 0.71).a);
    // (and none within arm's reach of the eye — from the seat the painted metal round you, the pillars, the sill under the
    //  windscreen, read as black grit at that size; from outside a car is never that near — 2026-12-21)
    float reachK = smoothstep(0.9, 1.8, length(uCamPos - vWorld));
    float dots = max(s1 * (0.3 + 0.7 * cl), s2 * cl) * reachK;
    float pm = uMatte * m * (1.0 - isWhite);
    // (the paint muted — less saturated, a little darker — as theirs; its dots near black)
    albedo = mix(albedo, mix(vec3(dot(albedo, vec3(0.3, 0.59, 0.11))), albedo, 0.72) * 0.9, pm);
    albedo *= 1.0 - pm * (tone + 0.72 * dots);
    // BARE METAL and trim (not paint): pale and worn, streaked along its length, a few dark pits
    float bare = uMatte * (1.0 - m);
    float st = texture(uNoise, puv * 1.4 + 0.3).b;   // (B: the brush strokes, already long — laid at one scale, unstretched)
    albedo = mix(albedo, albedo * (0.7 + 0.5 * st), bare);
    // (never in the cabin — the dash, the seats, the liner, the wheel: there they read as black grit — 2026-12-21)
    albedo *= 1.0 - bare * 0.55 * s2 * cl * (1.0 - cab) * reachK;
    // (the sides a little darker than the tops — the soft light of a painted model)
    albedo *= mix(1.0, 0.84 + 0.16 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0), uMatte);
  }
#ifdef DAMAGE
  // A BURNT-OUT car (Damage.ts) is soot all over. A DENT is the car's own colour — the light falls on it another way,
  // nothing more (the first cut scraped the paint to steel there; the user, 2026-11-21: "the crashed and broken thing
  // will have the same colour, the dent and all")
  if (uChar > 0.001) {
    float st = texture(uNoise, vec2(dot(vLocal, vec3(0.5, 0.12, 0.33)), dot(vLocal, vec3(0.2, 2.4, 0.6)))).g;
    float bl = texture(uNoise, vLocal.xz * 0.31 + vLocal.y * 0.23).r;
    albedo = mix(albedo, vec3(0.035, 0.032, 0.03) * (0.5 + bl), uChar * (0.82 + 0.18 * st));
    m *= 1.0 - uChar;
  }
#endif
#ifndef NO_GRAIN
  // GRAIN — RELIEF, not colour (2026-11-05, the user — after Over the Hill's cars: "ours are shiny, glossy"; then: "by
  // grains I mean the 3D grains, not the colour"; "tiny 3D dots — on red, small red dots; the dots take the colour of
  // what they're on"): tiny raised DOTS (vehGrainH) the light picks out — a lit top, a shaded foot — the colour the
  // panel's own, whatever it is. A height field in the vehicle's OWN space (fixed to it; projected along the face's own
  // axis — its normal there from the position's derivatives — so it never stretches, whichever way the vehicle turns),
  // sampled here and one pixel right and up: the slope, by Mikkelsen's surface gradient, bends the normal. It fades as
  // the dots shrink to a pixel (no shimmer) and is skipped beyond (~15 m at 1080p)
  float grainCav = 1.0, grainTop = 0.0;
  {
    vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld), dlx = dFdx(vLocal), dly = dFdy(vLocal);
    // (the pixel's footprint: the mean of its two sides — at a glance across the roof or the bonnet its long side
    //  stretches far, and the longest faded the grains off the whole top of the car)
    float px = sqrt(length(dpx) * length(dpy));
    float showT = 1.0 - smoothstep(0.0025, 0.006, px), showD = smoothstep(0.0025, 0.005, px) * (1.0 - smoothstep(0.014, 0.035, px));
    float showM = max(showT, showD);
    // (on the PAINTED BODY only — the panels, the bonnet, the roof, a bike's frame / plastics: the paint mask; the
    //  tyres, the trim, the chrome, the cabin smooth — the user: "the dots are on the body and the bonnet, not the tyres")
#ifdef WHEEL
    float gm = 0.0; // (never the wheels)
#else
    float gm = max(m, body);
#endif
    if (showM * gm > 0.01) {
      vec3 nl = abs(normalize(cross(dlx, dly) + 1e-7));
      vec3 tw = pow(nl, vec3(6.0));
      tw /= tw.x + tw.y + tw.z;
      float h0 = vehGrainH(vLocal, tw, showT, showD), hx = vehGrainH(vLocal + dlx, tw, showT, showD), hy = vehGrainH(vLocal + dly, tw, showT, showD);
      // (a sand grain ~1 mm high, a dot ~3 mm)
      vec2 dB = vec2(hx - h0, hy - h0) * (mix(0.0011, 0.003, showD / max(showT + showD, 1e-3)) * gm);
      vec3 R1 = cross(dpy, N), R2 = cross(N, dpx);
      float det = dot(dpx, R1);
      N = normalize(abs(det) * N - sign(det) * (dB.x * R1 + dB.y * R2));
      // (and the shade in the gaps between the grains — their occlusion: a face square to the sun — the bonnet, the
      //  roof under a high sun — hardly changes its light with a small tilt (the cosine is flat there), so the slope
      //  alone left the top of the car smooth; the gaps' shade shows them on every face, lit or not)
      grainCav = 1.0 - 0.16 * (1.0 - smoothstep(0.05, 0.55, h0)) * showM * gm;
      // (and the grains' tops catch a little of the sky and the sun whatever the colour under them: on black — the
      //  roof, the trim, an engine — the shade alone shows nothing; there they read as faint grey grains)
      grainTop = smoothstep(0.35, 0.85, h0) * showM * gm;
    }
  }
  albedo *= grainCav;
#endif
  // MATTE (the same: a powder-coat's paint, not a car's lacquer): rough everywhere — the shared lobe broad and faint
  float rough = 0.92;
  // THE SAND COAT (Vehicle.weather): thickest low down and on what faces up, in blotches (fixed to the car)
  float coatK = 0.0;
  if (uCoat > 0.002) {
    float blot = texture(uNoise, (vLocal.xz + vLocal.y * 0.7) * 0.45).r;
    float k = uCoat * (0.12 + 0.88 * (1.0 - smoothstep(0.3, 1.5, vWorld.y - uCarBase)) + 0.3 * max(N.y, 0.0));
    k = clamp(k * smoothstep(0.35, 0.8, blot + k * 0.4), 0.0, 0.8);
    albedo = mix(albedo, uCoatColor, k);
    rough = mix(rough, 0.95, k);
    coatK = k;
  }
#ifdef DROPS
  // THE RAIN ON THE SHELL (Drops.ts; the bodywork — never the cabin, the wheels, what looks down): WET, the paint a
  // little darker, the sun's light tighter on it; BEADS standing on it, a few RUNS down its steep faces — each bends
  // the light as a bump, carries the sky's and a glint of the sun
  vec4 dr = vec4(0.0);
#ifndef WHEEL
  {
    float bw = step(0.5, vPaint) * step(-0.25, N.y);
    vec3 dTw, dBw;
    // (asked only of the bodywork: from the seat half the frame is the cabin's — the dash, the seats —, which has none)
    if (bw > 0.5) dr = dropsOn(vLocal, dDlx, dDly, dWx, dWy, 0.0, dTw, dBw);
    albedo *= 1.0 - 0.1 * uCarWet * bw;
    rough = mix(rough, 0.6, 0.55 * uCarWet * bw);
    if (dr.z > 0.003) {
      vec3 lean = dTw * dr.x + dBw * dr.y;
      // (dr.w from here: the shoulder of the bead that faces the sky and the sun — where its light sits)
      dr.w = smoothstep(0.25, 0.8, dot(lean, normalize(uSunDir + vec3(0.0, 0.8, 0.0))) / max(dr.z, 1e-3));
      N = normalize(N + lean * 0.8);
    }
  }
#endif
#endif
  // (the paint's light wraps further round — a softer terminator, the stylised look; the rest as before)
  vec3 c = shade(albedo, N, V, rough, 0.02, 1.0, sun, mix(0.25, 0.55, m));
#ifndef WHEEL
  // THE PAINT: MATTE (2026-11-05 — no clear coat: no glint, no sky mirrored in it; was a satin lobe + a Schlick glint +
  // the sky at a glance): a very broad, faint sheen where the sun is, in the paint's own colour, and the soft glow of
  // the sky's light over it (their cars are bright and soft). Dust dulls it
  float paintK = m * (1.0 - coatK / 0.8);
  if (paintK > 0.01) {
    vec3 H = normalize(uSunDir + V);
    float NoH = max(dot(N, H), 0.0), NoL = max(dot(N, uSunDir), 0.0);
    vec3 sheen = uSunColor * sun * ggx(NoH, 0.9) * NoL * albedo * 0.35 * (1.0 - uMatte);
    vec3 glow = albedo * ambient(N) * mix(0.45, 0.2, uMatte);
    c += (sheen + glow) * paintK;
  }
#endif
#ifndef NO_GRAIN
  c += grainTop * 0.026 * (ambient(N) + uSunColor * sun * 0.6);
#endif
  // a little painted rim light so the car reads against the field (soft: a matte surface's)
  c += albedo * uSunColor * pow(1.0 - max(dot(N, V), 0.0), 3.0) * (0.08 + 0.06 * m) * (1.0 - 0.6 * uMatte) * sun;
#ifdef DROPS
  if (dr.z > 0.003) {
    vec3 Rd = reflect(-V, N);
    c = c * (1.0 - 0.2 * dr.z * smoothstep(0.5, 1.0, length(dr.xy) / max(dr.z, 1e-3)))
      + dr.z * (skyColor(normalize(vec3(Rd.x, abs(Rd.y) + 0.05, Rd.z))) * (dr.w * (0.1 + 0.35 * pow(1.0 - max(dot(N, V), 0.0), 3.0))) + uSunColor * sun * pow(max(dot(Rd, uSunDir), 0.0), 70.0) * 1.2);
  }
#endif
  gl_FragColor = vec4(applyAtmos(c, vWorld), 1.0);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** The beams' look: warm light painted in the air — strongest by the lamp, gone by 12 m, soft at the cone's silhouette
 *  (faces seen edge-on fade), only at night (uK = the night). */
function beamMaterial(): GFX.ShaderMaterial {
  return new GFX.ShaderMaterial({
    uniforms: { uK: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float t;
      varying float vT;
      varying float vFace;
      void main() {
        vT = t;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      varying float vT;
      varying float vFace;
      void main() {
        // (max: vT interpolates a hair past 1 at the rim — pow() of a negative is NaN, a dashed white ring in the bloom)
        float a = pow(max(1.0 - vT, 0.0), 2.0) * smoothstep(0.0, 0.08, vT) * smoothstep(0.1, 0.7, vFace);
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a * 0.035 * uK, 1.0);
      }`,
    blending: GFX.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    side: GFX.DoubleSide,
  })
}

/** WHAT IS SOLID OF A CAR NOT OURS (the enemy's — Companion.ts —, another player's — Remotes.ts): ITS OWN SHAPE, not the
 *  box round everything on it (its mirrors, its bars, its spare wheel: an invisible layer a hand or two off its panels —
 *  the user, 2026-11-21: "the collision must hit the car, not an invisible outer layer"). The exact body as a triangle
 *  mesh — our car's inner hulls, a walker, a bullet meet it — and its own inner solid, which our car's exact mesh meets
 *  (two triangle meshes do not meet each other): the inner pieces, a few dozen of a hand's size, joined into SECTIONS
 *  along the car, 0.6 m each, each wrapped (our car's mesh is a thin shell: coming at it, it slipped between small
 *  pieces, a quarter of a metre in, measured; a few big solid ones stop it). Metal on metal either way. */
/** A car's wheels, for what a walker meets of it (carSolid): the hubs (car space), the tyre's radius and half width. */
export type CarWheels = { pos: [number, number, number][]; radius: number; halfWidth: number }
export function carSolid(R: typeof RAPIER, shape: { mesh: Float32Array; hulls: Float32Array[]; front: number; rear: number; wheels?: CarWheels }, friction = 0.6): RAPIER.ColliderDesc[] {
  const out: RAPIER.ColliderDesc[] = []
  const idx = new Uint32Array(shape.mesh.length / 3)
  for (let i = 0; i < idx.length; i++) idx[i] = i
  // (walkers meet it by its inner blocks below, not its triangles — Groups.Walker)
  out.push(R.ColliderDesc.trimesh(shape.mesh, idx).setCollisionGroups(group(Groups.Static | Groups.StaticMesh, STATIC_MESH_FILTER & ~(Groups.Player | Groups.Monster | Groups.Walker))).setFriction(friction))
  const all: number[] = []
  for (const h of shape.hulls) for (let i = 0; i < h.length; i++) all.push(h[i])
  const L = 0.6, nSec = Math.max(1, Math.ceil((shape.rear - shape.front) / L))
  for (let k = 0; k < nSec; k++) {
    const z0 = shape.front + k * L - 0.04, z1 = shape.front + (k + 1) * L + 0.04, pts: number[] = []
    for (let i = 0; i < all.length; i += 3) if (all[i + 2] >= z0 && all[i + 2] <= z1) pts.push(all[i], all[i + 1], all[i + 2])
    const d = pts.length >= 12 ? R.ColliderDesc.convexHull(new Float32Array(pts)) : null
    if (d) out.push(d.setCollisionGroups(group(Groups.Static, Groups.VehicleMesh)).setFriction(friction))
  }
  // WHAT A WALKER MEETS (2026-12-06): its inner blocks themselves and a box per wheel, as your own car's (VehicleSim) —
  // query-only (their filter Walker alone, a member of nothing: no contact with anything). Not the sections above:
  // cut from the blocks' corners, a long block (the doors) left its middle slices empty or the roof's alone — a walker
  // went through the side. Not the triangles: they cost the walkers' controller 3 ms a try.
  const walker = group(Groups.Static, Groups.Walker)
  for (const h of shape.hulls) { const d = R.ColliderDesc.convexHull(h); if (d) out.push(d.setCollisionGroups(walker)) }
  const w = shape.wheels
  if (w) for (const p of w.pos) out.push(R.ColliderDesc.cuboid(w.halfWidth + 0.03, w.radius + 0.1, w.radius + 0.03).setTranslation(p[0], p[1] + 0.1, p[2]).setCollisionGroups(walker))
  return out
}

/** THE START: a map's chosen spot (start.ts — the valley's lakeside), else the map's first track where it passes nearest the spawn, along it (the desert's is its pass road — which
 *  runs on out over the crossing's gate line: not from its end). Where a new game puts the car. */
function startOf(map: MapData): { x: number; z: number; heading: number } {
  // (the valley's: its spawn, the ridge's knoll — start.ts)
  const spot = START_SPOTS[map.meta.id]
  if (spot) return spot.spawn ? { x: spot.spawn.x, z: spot.spawn.z, heading: spot.spawn.heading } : { ...spot.car }
  const L = map.meta.trails.lines[0], sp = map.meta.spawn
  let k = 0
  for (let i = 1; i + 4 < L.length; i++) if ((L[i][0] - sp.x) ** 2 + (L[i][1] - sp.z) ** 2 < (L[k][0] - sp.x) ** 2 + (L[k][1] - sp.z) ** 2) k = i
  // (faced at the track ~35 m on — 2026-11-29: at the point 4 on (~16 m) the car, W held, left the bending track and
  //  hit a boulder at 44 km/h: an axle bent and a tyre burst in a new player's first five seconds)
  let j = k + 1, run = 0
  while (j < L.length - 1 && run < 35) { run += Math.hypot(L[j][0] - L[j - 1][0], L[j][1] - L[j - 1][1]); j++ }
  const [x, z] = L[k], [x2, z2] = L[j]
  return { x, z, heading: Math.atan2(-(x2 - x), -(z2 - z)) }
}

/**
 * (co-op) ANOTHER PLAYER'S CAR — the same model and the same paint shader as ours (this file's VERT / FRAG), posed from
 * the network (net/Session's smoothing — Remotes.ts); no physics, no keys. Their paint is their colour. The wheels roll
 * by the distance it moves and steer by how fast it turns; its contact shadow and, at night, its lamps' glow. Three
 * draws (body, glass, the wheels instanced) + the shadow, culled with its sphere and the hills.
 */
export class RemoteCar {
  readonly root = new GFX.Group()
  /** ITS RIG (a wrecker's — Rig.ts): posed by Wrecker.ts as its driver's is; null for every other car. */
  rig: Rig | null = null
  private dual = 0
  private readonly dualM = [new GFX.Matrix4(), new GFX.Matrix4()]
  readonly shadow: GFX.Mesh
  id = ''
  private readonly uniforms: Record<string, GFX.IUniform>
  private wheelMesh: GFX.InstancedMesh | null = null
  /** Its model (its sizes: the winch's points — Winch.ts). */
  model: TruckModel | null = null
  /** Its doors (a passenger getting in or out — Seats.ts). */
  private doorSet: DoorSet | null = null
  /** Door `k` (the model's index) open by `v` (0 shut … 1). */
  setDoor(k: number, v: number): void { if (this.doorSet?.has(k)) this.doorSet.open[k] = v }
  /** (a door torn off — DamageFx.door) a copy of door k as it stands now, to throw. */
  doorPart(k: number): { obj: GFX.Object3D; half: GFX.Vector3 } | null { return this.doorSet?.part(k) ?? null }
  /** THE EVENTS' GEAR they wear (Gear.ts): on their car, as on ours. */
  readonly worn = new CarGear(this.root, () => new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: this.uniforms, defines: { OTH_SPEC: '', MIST_K: '0.45' }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: true }))
  setGear(ids: readonly string[]): void { this.worn.set(this.model, ids) }
  private readonly wheel = new GFX.Object3D()
  private readonly e = new GFX.Euler()
  private readonly shadowBase: Float32Array
  private readonly shadowSize = new GFX.Vector3(2, 1, 4.5)
  private spin = 0
  private steer = 0
  /** (pose) where it was last drawn, and which way it rolls (+1 forward, −1 back) */
  private lastPx = NaN
  private lastPz = NaN
  private rollDir = 1
  private lastYaw = NaN
  private lamps: CarLamps | null = null
  private shell: { body: GFX.BufferGeometry; glass: GFX.BufferGeometry } | null = null
  /** The rain on it (Drops.ts): wet, its drops, its mud washed by the rain — no wipers known, no ford. */
  readonly rain = new CarRain()
  private shellLook: RainShell | null = null
  private readonly viewSphere = new GFX.Sphere(new GFX.Vector3(), 6)
  private readonly v = new GFX.Vector3()
  /** The body's box in car space (centre, half size) — null until its model is in. */
  box: { c: GFX.Vector3; h: GFX.Vector3 } | null = null
  /** Its speed as last posed (m/s): a passenger doesn't get in or out of a moving car. */
  speedNow = 0
  /** ITS STEERING WHEEL (co-op, 2026-11-28: its driver's hands are on it — driverPlace), turned as its front wheels are;
   *  drawn only while the camera is near (`near`, Remotes.cull: within 25 m) — one small draw. */
  private wheelPivot: GFX.Group | null = null
  near = false
  /** ITS WIPERS (2026-12-10 — the opening film's car, Intro.ts: a first-person drive in the rain): the model's own
   *  blades drawn on their pivots and swept while `wipers` — the drops wiped in their fans as ours (Drops.ts). Only
   *  when asked for BEFORE its car is given (`wipersOn`): another player's car draws none — theirs aren't known. */
  wipersOn = false
  wipers = false
  private wipeT = 0
  private blades: { g: GFX.Group; axis: GFX.Vector3 }[] = []
  /** (the film's car) its lamps lit by day too — a car in the rain */
  lit = false
  /** ITS COCKPIT'S MOVING PARTS (2026-12-03 — it drew no dials: its passenger looked at dead needles): the needles,
   *  the dials' faces, the gear lever, the range and the handbrake levers, as ours (Cockpit.ts) — moved by what is seen
   *  of it: its speed, and the gear and revs its own box (resolveSpec) would be in at that speed. Drawn only `close`
   *  (Remotes.cull: the camera within 7 m — its passenger, someone at its door). */
  close = false
  private ck: GFX.Group | null = null
  private ckAnim: CockpitAnim | null = null
  private ckTex: GFX.Texture | null = null
  private ckBox: { ratios: number[]; final: number; r: number; idle: number; red: number; auto: boolean } | null = null
  private readonly ckState: CockpitState = { speed: 0, rpm: 0, gear: 0, gears: 4, selector: 'D', lowRange: false, handbrake: true }
  private ckStill = 0
  private ckGear = 1
  /** DAMAGE (Damage.ts): set `damageOn` before its car is given — the companion's car takes blows; another player's
   *  (co-op) takes the blows their own game tells of (the `dent` event — Remotes.dent). */
  damageOn = false
  damage: CarDamage | null = null
  /** The car `damage` is of — till a new car is built, `id` is already the next one's and `damage` the last one's
   *  (Remotes.dent: a blow told meanwhile waits for the car it's of) */
  damageFor = ''
  private readonly charU = { value: 0 }
  private lampRev = -1
  /** Its wheel's mesh (a torn-off one rolls away — DamageFx), its paint. */
  get wheelPart(): { geo: GFX.BufferGeometry; mat: GFX.Material; r: number } | null { return this.wheelMesh && this.model ? { geo: this.model.wheel, mat: this.wheelMesh.material as GFX.Material, r: this.model.wheelRadius } : null }
  get paintColor(): GFX.Color { return this.uniforms.uPaint.value as GFX.Color }
  /** ITS OWN SHAPE for the physics (the companion's car — Companion.ts): the body as a triangle soup, its inner
   *  convex pieces, its nose and tail (z, car space); null until its model is in. */
  get shape(): { mesh: Float32Array; hulls: Float32Array[]; front: number; rear: number; wheels: CarWheels } | null {
    const m = this.model
    // (its collider, simplified: a parked car of 30 000 triangles cost whoever touched it — 2026-12-06)
    return m ? { mesh: m.collider, hulls: m.hulls, front: m.front, rear: m.rear, wheels: { pos: m.wheelPos, radius: m.wheelRadius, halfWidth: m.tyreHalfWidth } } : null
  }
  /** Its half width and half length (m). */
  get half(): { x: number; z: number } { return this.model ? { x: this.model.half.x, z: this.model.half.z } : { x: 1, z: 2.2 } }
  /** (the companion — Companion.ts) the driver's seat (where the hips sit) and the spot outside the driver's door, car
   *  space — as Vehicle.driverDoor; null until the model is in. */
  get driverSeat(): { hips: GFX.Vector3; door: GFX.Vector3 } | null {
    const d = this.model ? driverDoor(this.model) : null
    if (!d) return null
    const [hx, hy, hz] = d.hinge
    return { hips: new GFX.Vector3(hx + 0.42, hy + d.bottom + 0.42, hz + d.length * 0.62), door: new GFX.Vector3(hx - 0.5, hy, hz + d.length * 0.5) }
  }
  /** (co-op — another player at the wheel, Remotes.ts) THE DRIVER as ours sits (main.ts `seatDriver`): the hips from
   *  the steering wheel (behind and under its hub — the catalogue's `seatHip`), the hands at ten to two on its rim,
   *  turned as its front wheels are (14 : 1); a car without a wheel model: the door's seat, the hands on the knees. */
  driverPlace(): { hips: GFX.Vector3; hands: () => [GFX.Vector3, GFX.Vector3] | null } | null {
    const m = this.model
    if (!m) return null
    if (!m.steeringWheel) { const s = this.driverSeat; return s ? { hips: s.hips, hands: () => null } : null }
    const hub = new GFX.Vector3(...m.steeringPivot), a = new GFX.Vector3(...m.steeringAxis).normalize(), r = m.steeringRadius
    if (!m.body.boundingBox) m.body.computeBoundingBox()
    const roof = m.body.boundingBox!.max.y
    const hips = new GFX.Vector3(hub.x, Math.min(vehicleDef(this.id).seatHip ?? hub.y - 0.36, roof - 0.92), hub.z + 0.5)
    const up = new GFX.Vector3(0, 1, 0).addScaledVector(a, -a.y).normalize(), right = new GFX.Vector3().crossVectors(a, up).normalize()
    const hands: [GFX.Vector3, GFX.Vector3] = [new GFX.Vector3(), new GFX.Vector3()]
    return {
      hips,
      hands: () => {
        const turn = Math.max(-1.4, Math.min(1.4, this.steer * 14))
        ;[150, 30].forEach((deg, i) => { const t = (deg * Math.PI) / 180 - turn; hands[i].copy(hub).addScaledVector(right, Math.cos(t) * r).addScaledVector(up, Math.sin(t) * r) })
        return hands
      },
    }
  }

  constructor(private readonly map: MapData, private readonly atmos: Atmosphere, shadow: TerrainShadow, farGrid: GFX.Vector4) {
    this.uniforms = { ...atmos.uniforms, ...shadow.uniforms, uFarGrid: { value: farGrid }, uMap: { value: null }, uPaintMask: { value: null }, uPaint: { value: new GFX.Color(1, 1, 1) }, uMatte: { value: CAR_MATTE }, uSunHere: { value: 1 },
      uCoat: { value: 0 }, uCoatColor: { value: new GFX.Color(0.55, 0.45, 0.33) }, uCarBase: { value: 0 }, uChar: this.charU, uCrack: crackU, uDoorHide: { value: new GFX.Vector4() }, ...this.rain.uniforms }
    const sg = new GFX.PlaneGeometry(1, 1, 8, 8).rotateX(-Math.PI / 2)
    this.shadow = new GFX.Mesh(sg, new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { uMist: atmos.uniforms.uMist },
      vertexShader: /* glsl */ `out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `layout(location = 0) out highp vec4 outColor; in vec2 vUv; uniform float uMist;
        void main() { vec2 q = (vUv - 0.5) * 2.0; float d = length(q); outColor = vec4(0.06, 0.04, 0.05, 0.5 * (1.0 - smoothstep(0.35, 1.0, d)) * (1.0 - 0.75 * uMist * uMist)); }`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }))
    this.shadow.frustumCulled = false
    this.shadow.renderOrder = 2
    this.shadowBase = (sg.attributes.position.array as Float32Array).slice()
    this.root.visible = this.shadow.visible = false
  }

  /** (what its last build made — freed by the next and by dispose()) */
  private made: Made | null = null
  /** Car `id` (the catalogue's: offroader; a shelved one's: g500, e30) in `paint` — its model loaded once (loadModels caches it). */
  async setCar(id: string, paint: string, outside = false): Promise<void> {
    if (id === this.id) { (this.uniforms.uPaint.value as GFX.Color).set(paint); return }
    const was = this.id
    this.id = id
    const def = vehicleDef(id)
    // (a model that failed to load: this one as it was — asked for again, tried again)
    let truck: TruckModel
    try { truck = await loadVehicle(def.id, undefined, outside) } catch (e) { if (this.id === id) this.id = was; throw e }
    if (this.id !== id) return
    holdVehicle(truck, 1); holdVehicle(this.model, -1)
    this.model = truck
    freeMade(this.made)
    this.made = null
    for (const c of [...this.root.children]) this.root.remove(c)
    const u = this.uniforms
    u.uMap.value = truck.map
    u.uPaintMask.value = truck.paintMap
    ;(u.uPaint.value as GFX.Color).set(paint)
    // (a car's own look — catalogue `smooth` / `glassTint`: the off-roader's clean paint, no grain; its darker glass)
    const look = vehicleDef(truck.id)
    const defines: Record<string, string> = { OTH_SPEC: '', MIST_K: '0.45', ...(GRAIN_OFF || look.smooth ? { NO_GRAIN: '' } : {}) }
    const glassDef: Record<string, string> = look.glassTint ? { GLASS_A: look.glassTint.toFixed(2) } : {}
    if (truck.map) defines.USE_MAP_OTH = ''
    if (truck.paintMap) defines.USE_PAINTMAP = ''
    const vc = (g: GFX.BufferGeometry) => !!g.attributes.color
    const at = (geo: GFX.BufferGeometry, h: [number, number, number]) => geo.clone().translate(...h)
    const bodyGeo = mergeParts([truck.body, ...(truck.cabin ? [truck.cabin] : []), ...truck.doors.map((d) => at(d.body, d.hinge))])
    const glassGeo = mergeParts([truck.glass, ...truck.doors.flatMap((d) => (d.glass ? [at(d.glass, d.hinge)] : []))])
    // (its doors open — a passenger getting in or out: DoorSet; every one of them, the driver's too)
    const doorsOn = truck.doors.length > 0
    const where = new Map<number, { b: number; g: number }>()
    if (doorsOn) {
      const first = truck.cabin ? 2 : 1
      let gi = 1
      truck.doors.forEach((d, k) => where.set(k, { b: first + k, g: d.glass ? gi++ : -1 }))
      markDoors(bodyGeo, first, truck.doors.map((_, k) => k))
      markDoors(glassGeo, 1, truck.doors.flatMap((d, k) => (d.glass ? [k] : [])))
    }
    const doorDef: Record<string, string> = doorsOn ? { DOORS: '' } : {}
    const dm = (this.damage = this.damageOn ? new CarDamage(truck, this.charU) : null)
    this.damageFor = id
    const dmgDef: Record<string, string> = dm ? { DAMAGE: '' } : {}
    if (dm) { dm.attach(bodyGeo, false); dm.attach(glassGeo, true) }
    this.lampRev = -1
    // (the rain on it — as ours: each look its own shader, drawn only while it is so)
    this.rain.setCar(truck)
    const mudOn = MUD_WASH && !!look.mud && !!truck.map
    const shellLook = (this.shellLook = new RainShell())
    const made: Made = { geos: [bodyGeo, glassGeo], mats: [], meshes: [] }
    const own = <T extends GFX.Material>(m: T): T => (made.mats.push(m), m)
    const bodies = rainMats((d) => own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines: { ...defines, ...doorDef, ...dmgDef, ...d }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: vc(bodyGeo) })), mudOn, true)
    const glasses = rainMats((d) => own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines: { OTH_SPEC: '', GLASS: '', MIST_K: '0.45', ...glassDef, ...doorDef, ...dmgDef, ...d }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, vertexColors: vc(glassGeo), side: GFX.DoubleSide, depthWrite: false })), false, false)
    shellLook.add(this.root, bodyGeo, bodies, 0)
    shellLook.add(this.root, glassGeo, glasses, 3)
    this.doorSet = doorsOn ? new DoorSet(truck, this.root, u.uDoorHide.value as GFX.Vector4, shellLook, { body: bodies, glass: glasses }, bodyGeo, glassGeo, where, dm?.doorsOff ?? null) : null
    if (dm) dm.doorOpen = (k) => this.doorSet?.open[k] ?? 0
    this.dual = look.dualRear ?? 0
    this.wheelMesh = new GFX.InstancedMesh(truck.wheel, own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines: { ...defines, WHEEL: '' }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: vc(truck.wheel) })), this.dual ? 6 : 4)
    this.wheelMesh.frustumCulled = false
    this.wheelMesh.instanceMatrix.setUsage(GFX.DynamicDrawUsage)
    // (its RIG — a wrecker's: posed as its driver's is, from what the wire says — Wrecker.ts)
    this.rig?.dispose()
    this.rig = truck.rig.length ? new Rig(truck.rig, own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines, vertexShader: VERT, fragmentShader: FRAG, vertexColors: true }))) : null
    if (this.rig) this.root.add(this.rig.group)
    // (its lamps — Lamps.ts: the lenses' own faces lit, at night)
    this.lamps?.dispose()
    this.lamps = new CarLamps(truck)
    this.shell = { body: bodyGeo, glass: glassGeo }
    this.root.add(this.wheelMesh, this.lamps.mesh)
    this.wheelPivot = null
    if (truck.steeringWheel) {
      const g = (this.wheelPivot = new GFX.Group())
      g.position.set(...truck.steeringPivot)
      const sm = new GFX.Mesh(truck.steeringWheel, own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines, vertexShader: VERT, fragmentShader: FRAG, vertexColors: vc(truck.steeringWheel) })))
      sm.frustumCulled = false
      g.add(sm)
      g.visible = false
      this.root.add(g)
    }
    // (its wipers, asked for — the film's car)
    this.blades = []
    this.wipeT = 0
    if (this.wipersOn) for (const c of truck.controls) {
      if (!c.kind.startsWith('wiper')) continue
      const g = new GFX.Group()
      g.position.set(...c.pivot)
      const m = new GFX.Mesh(c.geo, own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines, vertexShader: VERT, fragmentShader: FRAG, vertexColors: vc(c.geo) })))
      m.frustumCulled = false
      g.add(m)
      this.root.add(g)
      this.blades.push({ g, axis: new GFX.Vector3(...c.axis).normalize() })
    }
    // ITS COCKPIT (the wipers excepted — ours put them on the body; theirs aren't known): the levers and the needles
    // on their pivots, the dials' faces drawn for this car
    this.ckTex?.dispose()
    this.ckTex = null
    this.ck = null
    this.ckAnim = null
    const parts: { kind: string; g: GFX.Group; axis: GFX.Vector3; src?: CockpitPart }[] = []
    const ck = new GFX.Group()
    for (const c of truck.controls) {
      if (!c.kind.startsWith('needle_') && !c.kind.startsWith('lever_') && c.kind !== 'gear_lever') continue
      const g = new GFX.Group()
      g.position.set(...c.pivot)
      const m = new GFX.Mesh(c.geo, own(new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, defines, vertexShader: VERT, fragmentShader: FRAG, vertexColors: vc(c.geo) })))
      m.frustumCulled = false
      g.add(m)
      ck.add(g)
      parts.push({ kind: c.kind, g, axis: new GFX.Vector3(...c.axis).normalize(), src: c })
    }
    const gauges = def.gauges
    if (truck.dials && gauges?.length) {
      this.ckTex = dialTexture(gauges)
      const dm = new GFX.Mesh(truck.dials, own(dialMaterial(u, this.ckTex)))
      dm.frustumCulled = false
      ck.add(dm)
    }
    if (ck.children.length) {
      ck.visible = false
      this.root.add(ck)
      this.ck = ck
      this.ckAnim = new CockpitAnim(parts)
      try {
        const R = resolveSpec(def.spec, { wheelPos: truck.wheelPos, half: truck.half })
        const k = R.axles.findIndex((a) => a.driven)
        this.ckBox = { ratios: R.gearbox.ratios, final: R.gearbox.final, r: R.axles[Math.max(0, k)].radius, idle: R.power.wIdle, red: R.power.wRedline, auto: R.gearbox.kind !== 'manual' }
      } catch { this.ckBox = null }
      this.ckState.gears = this.ckBox?.ratios.length ?? 4
    }
    this.shadowSize.set(truck.half.x * 2 + 1.0, 1, truck.half.z * 2 + 1.2)
    this.viewSphere.radius = Math.hypot(truck.half.x, truck.half.z) + 1.5
    // (its solid box for the others' physics — Remotes.ts: the body's bounds, car space)
    bodyGeo.computeBoundingBox()
    const bb = bodyGeo.boundingBox!
    this.box = { c: bb.getCenter(new GFX.Vector3()), h: bb.getSize(new GFX.Vector3()).multiplyScalar(0.5) }
    this.made = madeMeshes(made, this.root)
  }

  /** Posed at p, turned q (y up), moving at `speed` m/s; dt this frame. */
  pose(p: readonly number[], q: readonly number[], speed: number, dt: number): void {
    const tr = this.model
    this.root.position.set(p[0], p[1], p[2])
    this.root.quaternion.set(q[0], q[1], q[2], q[3])
    this.doorSet?.update()
    this.speedNow = speed
    if (!tr || !this.wheelMesh) return
    // (which way it's going: forward is -z)
    this.v.set(0, 0, -1).applyQuaternion(this.root.quaternion)
    const yaw = Math.atan2(-this.v.x, -this.v.z)
    const turn = Number.isNaN(this.lastYaw) ? 0 : Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw))
    this.lastYaw = yaw
    const wb = Math.max(1.5, Math.abs(tr.wheelPos[0][2] - tr.wheelPos[2][2]))
    // (which way it rolls — the speed comes unsigned: forward or back along its nose, from how it moved)
    if (!Number.isNaN(this.lastPx)) {
      const mx = p[0] - this.lastPx, mz = p[2] - this.lastPz
      if (mx * mx + mz * mz > 1e-6) this.rollDir = mx * this.v.x + mz * this.v.z >= 0 ? 1 : -1
    }
    this.lastPx = p[0]; this.lastPz = p[2]
    // (the front wheels' angle from the turn rate and the speed — the bicycle model: tan d = L w / v; + steer is to the
    //  RIGHT, as the car's own sim has it (Vehicle.update: the wheel turned −steer about y), and the yaw grows to the left:
    //  −w — 2026-12-14, the user: "B turns right while moving forward, A's screen shows his wheels turned left"; in reverse
    //  the yaw turns the other way for the same wheels: v signed by rollDir)
    const want = speed > 0.5 && dt > 0 ? Math.max(-0.6, Math.min(0.6, Math.atan((wb * (-turn / dt)) / (speed * this.rollDir)))) : this.steer * 0.9
    this.steer += (want - this.steer) * Math.min(1, dt * 6)
    const r = Math.max(0.25, tr.wheelPos[0][1])
    this.spin += (speed * dt) / r
    const dm = this.damage
    if (dm) {
      dm.update(Math.min(0.1, dt))
      if (dm.sim.rev !== this.lampRev && this.lamps && this.shell) { this.lampRev = dm.sim.rev; this.lamps.follow(this.shell.body.attributes.position.array, this.shell.glass.attributes.position?.array ?? null) }
    }
    tr.wheelPos.forEach(([x, y, z], k) => {
      const right = k === 1 || k === 3, front = k < 2
      // (damage: a bent axle's wheel leans and points out of line, a jammed one grinds round, a flat one sits on its
      //  rim, one torn off isn't there)
      const wd = dm ? dm.wheels[k] : null
      // (a jammed wheel GRINDS round since 2026-11-29 — Damage.ts: drawn turning, or the car seemed to skid on it)
      const spin = wd && wd.off ? 0 : this.spin
      this.e.set(right ? spin : -spin, (right ? Math.PI : 0) - (front ? this.steer : 0) - (dm ? dm.sim.toe[k] : 0), wd ? -wd.bend : 0, 'YZX')
      this.wheel.position.set(x, y - (wd && wd.flat ? r * 0.18 : 0), z)
      this.wheel.quaternion.setFromEuler(this.e)
      this.wheel.scale.setScalar(wd && wd.off ? 1e-5 : 1)
      this.wheel.updateMatrix()
      this.wheelMesh!.setMatrixAt(k, this.wheel.matrix)
      if (this.dual && k >= 2) { dualPair(this.wheel, right, this.dual, this.dualM); this.wheelMesh!.setMatrixAt(k, this.dualM[0]); this.wheelMesh!.setMatrixAt(k + 2, this.dualM[1]) }
    })
    this.wheelMesh.instanceMatrix.needsUpdate = true
    if (this.wheelPivot) {
      this.wheelPivot.visible = this.near
      if (this.near) this.wheelPivot.quaternion.setFromAxisAngle(this.v.set(...tr.steeringAxis).normalize(), Math.max(-2.6, Math.min(2.6, this.steer * 14)))
    }
    if (this.ck) {
      this.ck.visible = this.close && this.root.visible
      if (this.ck.visible && this.ckAnim && dt > 0) this.cockpitFrom(speed, Math.min(0.1, dt))
    }
    this.uniforms.uCarBase.value = this.map.height(p[0], p[2])
    // (its wipers, if it has them: the blades by Drops.ts's sum — a stroke begun is finished)
    let wipeT: number | null = null
    if (this.blades.length) {
      if (this.wipers || this.wipeT % WIPE_PERIOD > 0.02) this.wipeT += Math.min(0.1, dt)
      const sweep = wipeAngle(this.wipeT)
      for (const b of this.blades) b.g.quaternion.setFromAxisAngle(b.axis, sweep)
      wipeT = this.wipeT
    }
    this.rain.update(Math.min(0.1, dt), this.atmos, speed, wipeT, p[1])
    this.shellLook?.set(this.rain.wet, this.rain.washed)
    const night = this.atmos.uniforms.uNight.value
    if (this.lamps) {
      // (the head lamps on at night, the tail lamps dim with them — as ours; a broken one dark)
      const lit = night > 0.25 || this.lit, out = dm ? dm.lamps : NO_LAMPS
      this.lamps.set(lit && !out[0] ? 5.5 : 0, lit && !out[1] ? 5.5 : 0, lit && !out[2] ? 1.5 : 0, lit && !out[3] ? 1.5 : 0)
      this.worn.lit(lit ? 4.5 : 0)
    }
    // the contact shadow, laid on the ground under it (only while it's seen — last frame's cull)
    if (!this.root.visible) return
    const sp = this.shadow.geometry.attributes.position as GFX.BufferAttribute
    const a = sp.array as Float32Array, base = this.shadowBase, cs = Math.cos(yaw), sn = Math.sin(yaw)
    for (let i = 0; i < sp.count; i++) {
      const lx = base[i * 3] * this.shadowSize.x, lz = base[i * 3 + 2] * this.shadowSize.z
      const x = p[0] + lx * cs + lz * sn, z = p[2] - lx * sn + lz * cs
      a[i * 3] = x; a[i * 3 + 1] = this.map.drawnHeight(x, z) + 0.04; a[i * 3 + 2] = z
    }
    sp.needsUpdate = true
  }

  /** Drawn only in view and not behind the hills (as ours). */
  cull(view: GFX.Frustum, horizon: Horizon, on: boolean): void {
    const p = this.root.position
    this.viewSphere.center.copy(p)
    this.root.visible = on && !!this.model && view.intersectsSphere(this.viewSphere) && !horizon.hidden(p.x - 6, p.z - 6, p.x + 6, p.z + 6, p.y + 3)
    this.shadow.visible = this.root.visible && p.y - this.map.height(p.x, p.z) < 3
  }

  /** Its cockpit from what is seen of it: the speed; the gear a driver would hold at it — up past ~2 600 rpm, down
   *  under ~1 300 (an automatic a little lower) —, the revs from that gear; standing still a while, the handbrake. */
  private cockpitFrom(speed: number, dt: number): void {
    const st = this.ckState, B = this.ckBox, v = Math.abs(speed)
    st.speed = speed
    this.ckStill = v < 0.15 ? this.ckStill + dt : 0
    st.handbrake = this.ckStill > 2.5
    if (!B) { st.rpm = 800 + v * 90; st.gear = speed < -0.3 ? -1 : v < 0.15 ? 0 : 1 }
    else {
      const w = v / Math.max(0.2, B.r), toRpm = 30 / Math.PI, at = (g: number) => w * B.ratios[g - 1] * B.final
      if (speed < -0.3) { st.gear = -1; st.rpm = Math.max(B.idle, at(1)) * toRpm }
      else if (v < 0.15 && this.ckStill > 1) { st.gear = 0; st.rpm = B.idle * toRpm }
      else {
        const n = B.ratios.length, up = (B.auto ? 2300 : 2600) / toRpm, down = (B.auto ? 1150 : 1300) / toRpm
        let g = Math.max(1, Math.min(n, this.ckGear))
        while (g < n && at(g) > up && at(g + 1) > down) g++
        while (g > 1 && at(g) < down) g--
        this.ckGear = g
        st.gear = g
        st.rpm = Math.min(B.red, Math.max(B.idle * (g === 1 ? 1.15 : 1), at(g))) * toRpm
      }
    }
    st.selector = st.gear < 0 ? 'R' : st.handbrake ? 'P' : 'D'
    this.ckAnim!.update(dt, st)
  }

  dispose(): void {
    this.root.removeFromParent()
    this.shadow.removeFromParent()
    this.shadow.geometry.dispose()
    this.lamps?.dispose()
    this.ckTex?.dispose()
    this.rig?.dispose()
    this.rig = null
    freeMade(this.made)
    this.made = null
    holdVehicle(this.model, -1)
    this.model = null
  }
}
