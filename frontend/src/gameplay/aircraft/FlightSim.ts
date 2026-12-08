/**
 * THE KESTREL'S FLIGHT MODEL (docs/PLANE.md §4 — 2026-12-02): one rigid body, the forces on it worked out per surface
 * every step, not a scripted path. Pure (no drawing, no Rapier): the game gives it the ground and the solid things
 * (`FlightEnv`), the tests (tests/flight.test.ts) fly it against the book's numbers (§4.5).
 *
 * THE BODY FRAME (the model's — plane.py's level frame, its origin moved to the CG): x right, y up, z AFT (the nose is
 * −z). Angular velocity `w` in that frame: pitch up = +w.x, yaw right = −w.y, roll right = −w.z.
 *
 * What it is made of:
 *  - FOUR WING PANELS (inner / outer each side, 1.7° dihedral, the outer washed out 2° — the inner stalls first), each
 *    its own lift and drag at its own point, its air the plane's motion + its spin (V + ω × r: roll damping, a dropped
 *    wing, a torn-off panel all come out by themselves); the flaps on the inner, the ailerons on the outer (the down one
 *    drags more: adverse yaw).
 *  - THE TAILPLANE (stabiliser + elevator, the wing's downwash on it) and THE FIN (+ rudder) — the same sums; the
 *    propeller's SLIPSTREAM over both (the rudder and elevator work at a standstill with power on, as in life).
 *  - THE BODY's drag (the fuselage, the tundra tyres, the struts: a draggy plane) and its side force.
 *  - THE ENGINE AND PROP: 230 hp × the air's density, a constant-speed prop (η 0.82, capped by its static thrust); its
 *    torque rolls the plane left, the slipstream's twist yaws it left (cancelled by the FULL aids).
 *  - THE GROUND: two spring-steel main legs and a steerable tailwheel (springs, dampers, tyre friction, toe brakes); a
 *    tail-dragger — its CG behind the mains, a swing grows unless caught; braked hard, it noses over.
 *  - FUEL (§4.3): two wing tanks (28 US gal usable each), burnt by the power (13 gal/h at 75 %), the selector on BOTH; a
 *    torn wing leaks its tank; dry — the engine quits (a glide, ~9:1).
 *  - THE WEATHER (§8): the wind (its gusts and the ridges' lift come in through `env.wind`), rain on the wing (CLmax −5 %,
 *    CD0 +5 %), CARBURETTOR ICE in damp air at low power (aids OFF only — carb heat clears it; FULL / STANDARD heat it).
 *  - WHAT BREAKS (§7): a hard landing bends the legs, harder breaks them off; the prop striking the ground bends it and
 *    stops the engine; a wingtip into the ground or a tree tears its outer panel off; over-g folds the wings; past Vne
 *    the elevator flutters off; a crash past ~22 m/s wrecks it.
 */

const G = 9.81
export const KT = 0.514444
const DEG = Math.PI / 180

// ---------------------------------------------------------------------------------------------------------- vectors
export interface V3 { x: number; y: number; z: number }
const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z })
const set = (o: V3, x: number, y: number, z: number): V3 => { o.x = x; o.y = y; o.z = z; return o }
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z
const crossTo = (o: V3, a: V3, b: V3): V3 => set(o, a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
const len = (a: V3) => Math.hypot(a.x, a.y, a.z)
export interface Quat { x: number; y: number; z: number; w: number }
/** v rotated by q (body → world) */
export function rot(o: V3, q: Quat, v: V3): V3 {
  const { x, y, z, w } = q
  const ix = w * v.x + y * v.z - z * v.y, iy = w * v.y + z * v.x - x * v.z, iz = w * v.z + x * v.y - y * v.x, iw = -x * v.x - y * v.y - z * v.z
  return set(o, ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x)
}
/** v rotated by q⁻¹ (world → body) */
export function unrot(o: V3, q: Quat, v: V3): V3 { return rot(o, { x: -q.x, y: -q.y, z: -q.z, w: q.w }, v) }
export function quatFromYawPitch(yaw: number, pitch: number, roll = 0): Quat {
  // yaw about the world's y (the nose −z turned to heading `yaw`, the cars' way: forward = (−sin, 0, −cos)), then pitch
  // about the body's x (+ nose up), then roll about its z (+ right wing down)
  const qy = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
  const qx = { x: Math.sin(pitch / 2), y: 0, z: 0, w: Math.cos(pitch / 2) }
  const qz = { x: 0, y: 0, z: -Math.sin(roll / 2), w: Math.cos(roll / 2) }
  return mulQ(mulQ(qy, qx), qz)
}
export function mulQ(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}

// ------------------------------------------------------------------------------------------------------- the numbers
/** The CG (plane.py's `cg` empty, the level frame) — every point below is from it. */
export const CG = { y: 1.35, z: 2.43 }
/** usable fuel in each wing tank (US gal — 56 in all, §1) and its weight (kg / gal) */
export const FUEL_TANK = 28
export const FUEL_KG = 2.72
const P = (x: number, y: number, z: number): V3 => v3(x, y - CG.y, z - CG.z)

export const SPEC = {
  massEmpty: 750, massMax: 1270,
  wingArea: 16.2, span: 10.92, chord: 1.48, ar: 7.4,
  powerW: 172e3, staticThrust: 3800, propEta: 0.82, propR: 1.04, rpmMax: 2600, rpmIdle: 700,
  vne: 165 * KT, vfe: [999, 120 * KT, 110 * KT, 90 * KT],
  flapDeg: [0, 10, 20, 40],
  gLimit: 3.8, gUlt: 5.7, gNegUlt: -2.3,
  /** body drag area (m²): the fuselage, the gear, the struts — tuned so full power holds the book's 148 kt */
  cdA: 0.225,
}

interface Surface {
  name: string
  r: V3
  span: V3
  chord: V3
  area: number
  /** lift slope (/rad) */
  a: number
  /** the body's α at zero lift (rad) — the airfoil's own −2° and the surface's incidence */
  a0: number
  clMax: number
  clMin: number
  cd0: number
  ar: number
  e: number
  cm0: number
  kind: 'wing' | 'tail' | 'fin'
  side: number
  inner: boolean
  /** (the damage: 0 torn off … 1 whole) */
  whole: number
}

const GAMMA = 1.7 * DEG
const surf = (s: Partial<Surface> & Pick<Surface, 'name' | 'r' | 'span' | 'area' | 'a' | 'a0' | 'kind'>): Surface => ({
  chord: v3(0, 0, -1), clMax: 1.9, clMin: -1.0, cd0: 0.009, ar: SPEC.ar, e: 0.75, cm0: 0, side: 0, inner: false, whole: 1, ...s,
})
function makeSurfaces(): Surface[] {
  const L = v3(Math.cos(GAMMA), -Math.sin(GAMMA), 0), R = v3(Math.cos(GAMMA), Math.sin(GAMMA), 0)
  // the wing's ¼-chord 10 cm behind the CG (a static margin ~20 % with the tail); incidence +5° root, +3.5° tip — a
  // bush wing set high, so that it flies off in its three-point attitude at ~54 kt (the book's 190 m roll)
  const wing = (name: string, x: number, span: V3, side: number, inner: boolean) => surf({
    name, r: P(x, 2.24 + Math.abs(x) * Math.tan(GAMMA), CG.z + 0.1), span, area: inner ? 4.07 : 4.03, a: 4.6, a0: (-2 - (inner ? 5 : 3.5)) * DEG,
    kind: 'wing', side, inner, cm0: -0.05,
  })
  return [
    wing('wing_L_in', -1.375, L, -1, true), wing('wing_L_out', -4.105, L, -1, false),
    wing('wing_R_in', 1.375, R, 1, true), wing('wing_R_out', 4.105, R, 1, false),
    // (the tail's incidence: a download that trims it at ~95 kt, hands off — §4.5's check)
    surf({ name: 'tail', r: P(0, 1.5, 7.05), span: v3(1, 0, 0), area: 3.3, a: 3.5, a0: 2.3 * DEG, ar: 3.9, e: 0.7, kind: 'tail', clMax: 1.1, clMin: -1.1, cd0: 0.011 }),
    surf({ name: 'fin', r: P(0, 2.25, 7.1), span: v3(0, 1, 0), area: 1.6, a: 2.6, a0: 0, ar: 1.6, e: 0.6, kind: 'fin', clMax: 1.0, clMin: -1.0, cd0: 0.011 }),
  ]
}

/** The wheels: the mains (spring-steel, stiff, little damping) and the tailwheel — their axles at full extension. */
export const WHEELS = [
  { name: 'L', r: P(-1.15, 0.37 - 0.085, 2.0), radius: 0.37, k: 60e3, c: 3600, main: true },
  { name: 'R', r: P(1.15, 0.37 - 0.085, 2.0), radius: 0.37, k: 60e3, c: 3600, main: true },
  { name: 'T', r: P(0, 1.0 - 0.09, 7.24), radius: 0.125, k: 22e3, c: 1100, main: false },
] as const

/** The rest of the plane that can meet the ground or a solid thing (body frame): what each is, for what breaks. */
export const POINTS: { name: string; r: V3; part: 'nose' | 'body' | 'wingL' | 'wingR' | 'tail' | 'roof' | 'wingLin' | 'wingRin' }[] = [
  { name: 'spinner', r: P(0, 1.37, 0.0), part: 'nose' },
  { name: 'cowl', r: P(0, 0.88, 0.7), part: 'nose' },
  { name: 'belly', r: P(0, 0.88, 2.6), part: 'body' },
  { name: 'aftbelly', r: P(0, 1.15, 5.0), part: 'body' },
  { name: 'tailcone', r: P(0, 1.3, 7.6), part: 'tail' },
  { name: 'fintop', r: P(0, 2.8, 7.3), part: 'tail' },
  { name: 'stabL', r: P(-1.7, 1.5, 7.0), part: 'tail' },
  { name: 'stabR', r: P(1.7, 1.5, 7.0), part: 'tail' },
  { name: 'tipL', r: P(-5.46, 2.32, 2.6), part: 'wingL' },
  { name: 'tipR', r: P(5.46, 2.32, 2.6), part: 'wingR' },
  { name: 'midL', r: P(-3.2, 2.27, 2.3), part: 'wingL' },
  { name: 'midR', r: P(3.2, 2.27, 2.3), part: 'wingR' },
  { name: 'rootL', r: P(-1.6, 2.25, 2.2), part: 'wingLin' },
  { name: 'rootR', r: P(1.6, 2.25, 2.2), part: 'wingRin' },
  { name: 'roof', r: P(0, 2.4, 2.4), part: 'roof' },
]
/** THE HULL ONCE IT HAS GONE UP (2026-12-08 — `stripped`, Plane.update at the blast): the prop and spinner, the
 *  tailplane, the outer wings, the gear are thrown (PlaneWreck.ts), so their points no longer hold it — it leaned ~15° on
 *  a thrown stab, or stood on its back balanced on the thrown spinner, tail 3 m up. What's left is the hull's own shape
 *  (plane.py's STATIONS — the belly's corners at hw 0.5, zb 0.90; the aft body's at 5.2; the cowl's front face at 0.3),
 *  the inner wings' stubs (the root 2.22 m, LE 2.05, the chord 1.5, the joint at 2.75) and the fin (it stays). */
const STRIPPED: typeof POINTS = [
  ...POINTS.filter((p) => p.name !== 'spinner' && p.name !== 'stabL' && p.name !== 'stabR'),
  { name: 'noseTop', r: P(0, 1.66, 0.32), part: 'nose' },
  { name: 'noseL', r: P(-0.36, 1.3, 0.32), part: 'nose' },
  { name: 'noseR', r: P(0.36, 1.3, 0.32), part: 'nose' },
  { name: 'bellyFL', r: P(-0.48, 0.95, 1.2), part: 'body' },
  { name: 'bellyFR', r: P(0.48, 0.95, 1.2), part: 'body' },
  { name: 'bellyAL', r: P(-0.48, 0.95, 3.3), part: 'body' },
  { name: 'bellyAR', r: P(0.48, 0.95, 3.3), part: 'body' },
  { name: 'aftL', r: P(-0.26, 1.22, 5.2), part: 'body' },
  { name: 'aftR', r: P(0.26, 1.22, 5.2), part: 'body' },
  // (the wing's chord line 2.25 at the root, its crown ~2.37 at 30 % — the 'roof' point —, 1.7° of dihedral out to the stubs)
  { name: 'stubLeL', r: P(-2.7, 2.33, 2.05), part: 'wingLin' },
  { name: 'stubLeR', r: P(2.7, 2.33, 2.05), part: 'wingRin' },
  { name: 'stubTeL', r: P(-2.7, 2.33, 3.55), part: 'wingLin' },
  { name: 'stubTeR', r: P(2.7, 2.33, 3.55), part: 'wingRin' },
  { name: 'rootLeL', r: P(-1.0, 2.25, 2.05), part: 'wingLin' },
  { name: 'rootLeR', r: P(1.0, 2.25, 2.05), part: 'wingRin' },
  { name: 'rootTeL', r: P(-1.0, 2.25, 3.55), part: 'wingLin' },
  { name: 'rootTeR', r: P(1.0, 2.25, 3.55), part: 'wingRin' },
]
/** the prop's hub (the disc's centre) and its radius: a blade tip under the ground is a prop strike */
const PROP_HUB = P(0, 1.37, 0.25)

// --------------------------------------------------------------------------------------------------------- the world
export interface GroundAt { h: number; nx: number; ny: number; nz: number; mu: number; rr: number; water: boolean }
export interface FlightEnv {
  /** The ground under (x, z) — its height, normal, grip (μ), rolling resistance; water: a lake's surface. */
  ground(x: number, z: number): GroundAt
  /** A solid thing (a tree, a rock, a building) between a and b (world): how far along (0 … 1) and its normal. */
  hit?(a: V3, b: V3): { t: number; n: V3 } | null
  wind?: V3
}

export interface Controls {
  /** + pulls back (nose up) */
  pitch: number
  /** + rolls right */
  roll: number
  /** + right rudder (the pedals; on the ground the tailwheel) */
  yaw: number
  /** 0 … 1 — where the lever is */
  throttle: number
  /** 0 … 3 — the flap bar's notch: 0°, 10°, 20°, 40° */
  flaps: number
  /** 0 … 1 both toe brakes */
  brake: number
  /** pitch trim (OFF / STANDARD aids), −1 … 1 */
  trim: number
  /** 0 … 1: BACK UP on the ground (2026-12-05 — the user: "plan wont go back if i clikc s on ground") — a game's
   *  help, not a Cessna's: a push back to ~2.5 m/s, the engine running, the wheels down (Plane.ts: S held, stopped) */
  reverse: number
}
export type Aids = 'full' | 'standard' | 'off'

export type CrashEvent =
  | { t: 'touchdown'; sink: number }
  | { t: 'gear'; side: 'L' | 'R' | 'T'; state: 'bent' | 'gone' }
  | { t: 'prop' }
  | { t: 'wing'; side: 'L' | 'R' }
  | { t: 'elevator' }
  | { t: 'scrape'; speed: number; at: V3 }
  | { t: 'hit'; speed: number; at: V3 }
  | { t: 'water' }
  | { t: 'wreck'; speed: number }
  /** the tanks ran dry: the engine stopped */
  | { t: 'fuel' }
  /** carburettor ice stopped the engine */
  | { t: 'ice' }

// --------------------------------------------------------------------------------------------------------- the sim
export class FlightSim {
  /** the CG (world) */
  readonly p = v3()
  readonly v = v3()
  q: Quat = { x: 0, y: 0, z: 0, w: 1 }
  /** angular velocity (body) */
  readonly w = v3()
  mass = 1150
  /** the principal inertia (body axes: x pitch, y yaw, z roll) — kg m² */
  readonly I = v3(1950, 2900, 1450)
  readonly surfaces = makeSurfaces()
  readonly ctl: Controls = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, brake: 0, trim: 0, reverse: 0 }
  aids: Aids = 'full'
  // the engine
  engine = true
  rpm = 0
  power = 0
  thrust = 0
  /** flap angle now (°): it moves 5°/s to the notch */
  flapDeg = 0
  /** the surfaces' deflections now (rad): elevator (+ trailing edge down), aileron (+ the right one up), rudder (+ right) */
  readonly defl = { e: 0, a: 0, r: 0, steer: 0, brakeL: 0, brakeR: 0 }
  // what the instruments read
  airspeed = 0
  alpha = 0
  beta = 0
  /** load factor (g) along the body's up */
  nz = 1
  stalled = false
  /** the stall horn: within ~6 kt of the stall */
  horn = false
  readonly onGround = [false, false, false]
  readonly wheelLoad = [0, 0, 0]
  readonly wheelSpin = [0, 0, 0]
  readonly compress = [0, 0, 0]
  /** how long each wheel has been off the ground (s) */
  readonly wheelAir = [0, 0, 0]
  /** how long no wheel has touched (s) */
  airborne = 0
  // the damage
  readonly gear: ('ok' | 'bent' | 'gone')[] = ['ok', 'ok', 'ok']
  propBent = false
  elevatorGone = false
  wrecked = false
  /** gone up: its parts thrown (Plane.update at the blast) — the hull lies on what's left of it (STRIPPED) */
  stripped = false
  inWater = false
  /** how long it has been in the water (s): it floats ~20 s, then sinks (the game lets its surface down — Plane.ts) */
  waterT = 0
  readonly events: CrashEvent[] = []
  /** FUEL in each wing tank (US gal: left, right) */
  readonly fuel = [FUEL_TANK, FUEL_TANK]
  /** (the game's: fuel burnt this many times faster than real — Plane.ts; the tests fly real time) */
  fuelScale = 1
  /** fuel flow now (US gal/h, real) */
  fuelFlow = 0
  /** CARBURETTOR ICE (0 none … 1 the engine stops) and the carb heat pulled (aids OFF — the key; else automatic) */
  carbIce = 0
  carbHeat = false
  /** the weather on it: rain (0 … 1 — the wing wet) and how damp the air is (0 … 1 — carb ice) */
  rain = 0
  humid = 0
  private overspeedT = 0
  private shock = 0
  /** something touched this step (the ground, a solid): only then is a change of velocity a blow */
  private touching = false
  private readonly vPrev = v3()
  private readonly aeroDv = v3()
  private overgT = 0
  // the aids' memory
  private iPitch = 0
  private iRoll = 0
  /** (FULL) the flight path held hands-off (rad); null: take the present one */
  private gammaRef: number | null = null
  private bankRef: number | null = null

  constructor(readonly env: FlightEnv) {}

  get heading(): number {
    const f = rot(v3(), this.q, v3(0, 0, -1))
    return Math.atan2(-f.x, -f.z)
  }
  get pitchAngle(): number { return Math.asin(Math.max(-1, Math.min(1, rot(v3(), this.q, v3(0, 0, -1)).y))) }
  get bank(): number {
    const r = rot(v3(), this.q, v3(1, 0, 0)), u = rot(v3(), this.q, v3(0, 1, 0))
    return Math.atan2(-r.y, u.y)
  }
  get speed(): number { return len(this.v) }
  get grounded(): boolean { return this.onGround[0] || this.onGround[1] || this.onGround[2] }
  get fuelTotal(): number { return this.fuel[0] + this.fuel[1] }
  /** the fuel's weight (kg) */
  get fuelKg(): number { return this.fuelTotal * FUEL_KG }

  /** Set down at rest on its three wheels (the tail-down attitude found from the ground), heading `yaw`. */
  place(x: number, z: number, yaw: number): void {
    const g = this.env.ground(x, z)
    // (the rest attitude: the mains and the tailwheel on the ground — the model's own 9.5° — less the springs' sag)
    const pitch = 9.5 * DEG
    this.q = quatFromYawPitch(yaw, pitch)
    // height: the main wheels' bottoms on the ground, ~8 cm into their springs
    const wl = rot(v3(), this.q, WHEELS[0].r)
    set(this.p, x, g.h + WHEELS[0].radius - 0.07 - wl.y, z)
    set(this.v, 0, 0, 0); set(this.w, 0, 0, 0)
    set(this.vPrev, 0, 0, 0); this.shock = 0
    this.iPitch = this.iRoll = 0
    this.gammaRef = this.bankRef = null
    this.airborne = 0
  }
  /** Whole again (a repair, a new plane). */
  repair(): void {
    this.gear.fill('ok'); this.propBent = false; this.elevatorGone = false; this.wrecked = false; this.stripped = false; this.inWater = false; this.waterT = 0
    for (const s of this.surfaces) s.whole = 1
    this.engine = true
    this.carbIce = 0
    this.events.length = 0
  }

  // scratch
  private readonly F = v3(); private readonly M = v3()
  private readonly vb = v3(); private readonly t1 = v3(); private readonly t2 = v3(); private readonly t3 = v3(); private readonly t4 = v3()

  step(dt: number): void {
    const n = Math.max(1, Math.ceil(dt / (1 / 240)))
    const h = dt / n
    for (let i = 0; i < n; i++) this.sub(h)
  }

  private sub(dt: number): void {
    const F = set(this.F, 0, -G * this.mass, 0), M = set(this.M, 0, 0, 0)
    const rho = 1.225 * Math.pow(Math.max(0.2, 1 - 2.2558e-5 * Math.max(0, this.p.y)), 4.2559)
    const sigma = rho / 1.225
    // the air: the plane's velocity through it, in the body frame
    const wind = this.env.wind ?? v3()
    const va = unrot(this.vb, this.q, set(this.t1, this.v.x - wind.x, this.v.y - wind.y, this.v.z - wind.z))
    const V = len(va)
    this.airspeed = V
    const fwd = -va.z
    this.alpha = Math.atan2(-va.y, Math.max(1e-3, fwd))
    this.beta = Math.atan2(va.x, Math.max(1e-3, Math.hypot(fwd, va.y)))
    // the controls → the surfaces (the AIDS)
    this.fly(dt, sigma)
    // ENGINE AND PROPELLER
    const running = this.engine && !this.propBent && !this.wrecked && !this.inWater
    const thr = running ? this.ctl.throttle : 0
    // CARB ICE (aids OFF: yours to clear — the heat pulled; else the heat's put on for you as it starts): damp air, the
    // throttle nearly closed (the venturi coldest) — it builds over a minute or two, the power falls, at the end it stops
    if (running) {
      const auto = this.aids !== 'off'
      const heat = this.carbHeat || (auto && this.carbIce > 0.05)
      if (heat) this.carbIce = Math.max(0, this.carbIce - dt / 25)
      else this.carbIce = Math.min(1, this.carbIce + this.humid * (thr < 0.35 ? 1 : 0.12) * (dt / 80))
      if (this.carbIce >= 1) { this.engine = false; this.events.push({ t: 'ice' }) }
    }
    else this.carbIce = Math.max(0, this.carbIce - dt / 40) // (stopped: the engine's own heat melts it)
    const pIce = (1 - 0.5 * this.carbIce) * (this.carbHeat ? 0.9 : 1)
    const P = running ? SPEC.powerW * sigma * (0.04 + 0.96 * thr) * pIce : 0
    this.power = P
    // FUEL: burnt by the power (13 gal/h at 75 %), from both tanks (BOTH) — the one with more first; a torn wing's tank
    // pours out (~2 min); dry: the engine stops
    this.fuelFlow = running ? (13 * P) / (0.75 * SPEC.powerW) : 0
    {
      const burn = (this.fuelFlow / 3600) * dt * this.fuelScale, f = this.fuel
      const a = f[0] + f[1] > 0 ? f[0] / (f[0] + f[1]) : 0.5
      f[0] = Math.max(0, f[0] - burn * a); f[1] = Math.max(0, f[1] - burn * (1 - a))
      for (const [i, k] of [[0, 1], [1, 3]] as const) if (this.surfaces[k].whole <= 0) f[i] = Math.max(0, f[i] - (FUEL_TANK / 120) * dt)
      if (running && f[0] + f[1] <= 0) { this.engine = false; this.events.push({ t: 'fuel' }) }
    }
    const rpmWant = running ? SPEC.rpmIdle + (SPEC.rpmMax - SPEC.rpmIdle) * Math.min(1, thr * 1.6) : Math.min(1400, fwd * 14)
    this.rpm += (rpmWant - this.rpm) * Math.min(1, dt * (running ? 2.5 : 0.8))
    let T = 0
    if (running) {
      // (η: 0.82 at cruise power, 0.79 flat out — the governor's higher rpm, the blades' tips nearer their own drag rise)
      const eta = SPEC.propEta - 0.03 * Math.max(0, (P / (SPEC.powerW * sigma) - 0.75) / 0.25)
      const ts = SPEC.staticThrust * (P / SPEC.powerW), tp = (eta * P) / Math.max(1, fwd)
      T = Math.pow(Math.pow(ts, -4) + Math.pow(tp, -4), -0.25)
    } else T = -0.5 * rho * fwd * Math.abs(fwd) * (this.propBent ? 0.15 : 0.3) // (a windmilling / stopped prop drags)
    // (BACKING UP on the ground: a push back, eased off toward 2.5 m/s backwards OVER THE GROUND — Controls.reverse;
    //  by the airspeed a tailwind of 2 m/s read as backing already: she barely moved)
    if (running && this.ctl.reverse > 0 && this.grounded) {
      const nose = rot(this.t2, this.q, set(this.t3, 0, 0, -1)), gf = this.v.x * nose.x + this.v.y * nose.y + this.v.z * nose.z
      T -= this.ctl.reverse * 4000 * Math.max(0, Math.min(1, (2.5 + gf) / 1.5))
    }
    this.thrust = T
    // (thrust along the crankshaft — the body's −z)
    const thrustW = rot(this.t2, this.q, set(this.t3, 0, 0, -T))
    F.x += thrustW.x; F.y += thrustW.y; F.z += thrustW.z
    // the prop's torque rolls left, the slipstream's twist yaws left — the FULL aids cancel them, STANDARD halves
    const real = this.aids === 'off' ? 1 : this.aids === 'standard' ? 0.5 : 0
    const omega = Math.max(50, (this.rpm * 2 * Math.PI) / 60)
    M.z += (real * P) / omega // (+z: roll left)
    M.y += real * 0.12 * T * Math.max(0, 1 - fwd / 45) // (+y: yaw left)
    // the slipstream's extra dynamic pressure over the tail (actuator disc: ΔP = T / A)
    const dqSlip = Math.max(0, T) / (Math.PI * SPEC.propR * SPEC.propR) * 0.65
    // THE SURFACES
    const wb = this.w
    const flapK = this.flapDeg / 40
    const alphaWing = this.alpha
    const eps = 0.4 * (alphaWing + 6.25 * DEG) // (the downwash: in step with the wing's lift)
    // GROUND EFFECT: the wing near the ground (its height over a span) lifts a little more and drags less
    const hAgl = Math.max(0.5, this.p.y + 0.9 - this.env.ground(this.p.x, this.p.z).h), ge = Math.exp(-2.2 * hAgl / SPEC.span)
    let stalledAny = false, hornAny = false
    for (const s of this.surfaces) {
      if (s.whole <= 0) continue
      // the surface's own motion through the air: V + ω × r
      const vr = crossTo(this.t1, wb, s.r)
      let vx = va.x + vr.x, vy = va.y + vr.y, vz = va.z + vr.z
      // (the slipstream over the tail and the fin: the forward flow raised)
      if (s.kind !== 'wing' && dqSlip > 0) {
        const f0 = -vz, f1 = Math.sqrt(f0 * Math.abs(f0) + (2 * dqSlip) / rho) * 1
        vz = -(f0 >= 0 ? f1 : f0)
      }
      // the flow in the surface's own plane (the spanwise part leaves it)
      const ss = dot(set(this.t2, vx, vy, vz), s.span)
      vx -= ss * s.span.x; vy -= ss * s.span.y; vz -= ss * s.span.z
      const vp = Math.hypot(vx, vy, vz)
      if (vp < 0.5) continue
      const en = crossTo(this.t3, s.span, s.chord)
      const vc = vx * s.chord.x + vy * s.chord.y + vz * s.chord.z, vn = vx * en.x + vy * en.y + vz * en.z
      let a = Math.atan2(-vn, vc)
      // the controls on each surface
      let dCl = 0, dCd = 0
      if (s.kind === 'wing') {
        if (s.inner) { dCl += 0.85 * Math.sin(flapK * Math.PI / 2); dCd += 0.045 * Math.pow(flapK, 1.4) }
        else {
          const ail = this.defl.a * s.side * -1 // (+a: the right one up — less lift on the right)
          dCl += (0.3 * ail) / (20 * DEG)
          dCd += Math.max(0, ail) * 0.05 + Math.abs(ail) * 0.02
        }
      } else if (s.kind === 'tail') {
        a -= eps
        a += this.defl.e * (this.elevatorGone ? 0.1 : 0.5) + this.ctl.trim * 3 * DEG * (this.aids === 'full' ? 0 : 1)
      } else a += this.defl.r * 0.45
      // the lift curve: linear to CLmax, then it collapses (a broad, soft top — the buffet), past it a flat plate's
      const clLin = s.a * (1 + (s.kind === 'wing' ? 0.12 * ge : 0)) * (a - s.a0) + dCl
      const top = s.clMax + dCl * 0.9, bottom = s.clMin
      let cl = clLin
      const aStall = s.a0 + (top - dCl) / s.a, aNeg = s.a0 + bottom / s.a
      if (a > aStall) {
        const k = Math.min(1, (a - aStall) / (6 * DEG))
        cl = top * (1 - 0.45 * k * k * (3 - 2 * k)) * (1 - k) + k * 1.05 * Math.sin(2 * a)
        if (s.kind === 'wing') stalledAny = true
      } else if (a < aNeg) {
        const k = Math.min(1, (aNeg - a) / (6 * DEG))
        cl = bottom * (1 - k) + k * 1.05 * Math.sin(2 * a)
      }
      if (s.kind === 'wing' && a > aStall - 5 * DEG) hornAny = true
      // (a wet wing: its lift −5 % all the way up — the stall a knot or two higher — and a little more drag: §8)
      if (s.kind === 'wing') cl *= 1 - 0.05 * this.rain
      const cd = s.cd0 * (1 + 0.05 * this.rain) + dCd + ((Math.min(cl, top) ** 2) / (Math.PI * s.ar * s.e)) * (s.kind === 'wing' ? 1 - 0.45 * ge : 1) + 1.1 * Math.sin(a) ** 2 * (a > aStall || a < aNeg ? 1 : 0.2)
      const qS = 0.5 * rho * vp * vp * s.area * s.whole
      // lift ⟂ the flow, in the surface's plane: span × v̂ ; drag along −v̂
      const ux = vx / vp, uy = vy / vp, uz = vz / vp
      const lx = s.span.y * uz - s.span.z * uy, ly = s.span.z * ux - s.span.x * uz, lz = s.span.x * uy - s.span.y * ux
      const fx = qS * (cl * lx - cd * ux), fy = qS * (cl * ly - cd * uy), fz = qS * (cl * lz - cd * uz)
      // (the force in the body frame at r: its moment r × f; the flaps' nose-down moment with the wing's own camber)
      const cm = s.cm0 - (s.inner ? 0.12 * flapK : 0)
      M.x += s.r.y * fz - s.r.z * fy + qS * SPEC.chord * cm * s.span.x
      M.y += s.r.z * fx - s.r.x * fz + qS * SPEC.chord * cm * s.span.y
      M.z += s.r.x * fy - s.r.y * fx + qS * SPEC.chord * cm * s.span.z
      const fw = rot(this.t4, this.q, set(this.t2, fx, fy, fz))
      F.x += fw.x; F.y += fw.y; F.z += fw.z
    }
    this.stalled = stalledAny
    this.horn = hornAny && !this.grounded
    // THE BODY: its drag (the fuselage, gear, struts) and side force (a slab of a fuselage side, a little aft: it
    // weathervanes)
    if (V > 0.3) {
      const qb = 0.5 * rho * V
      const cdA = SPEC.cdA + (this.gear[0] === 'gone' ? -0.03 : 0) + (this.gear[1] === 'gone' ? -0.03 : 0)
      const fx = -qb * va.x * (cdA + 2.6), fy = -qb * va.y * (cdA + 1.2), fz = -qb * va.z * cdA
      M.x += -0.6 * fy; M.y += 0.6 * fx // (at 0.6 m aft of the CG)
      const fw = rot(this.t4, this.q, set(this.t2, fx, fy, fz))
      F.x += fw.x; F.y += fw.y; F.z += fw.z
    }
    // a little rotational damping beyond the surfaces' (the air on the fuselage)
    M.x -= 400 * wb.x; M.y -= 600 * wb.y; M.z -= 150 * wb.z
    // (the air's and the engine's share of this step's change of velocity — the blow's sum leaves it out)
    this.aeroDv.x = (F.x / this.mass) * dt; this.aeroDv.y = ((F.y + G * this.mass) / this.mass) * dt; this.aeroDv.z = (F.z / this.mass) * dt
    // THE GROUND
    this.groundForces(F, M, dt)
    // the load factor (the aerodynamic + thrust + ground force along the body's up, in g)
    const up = rot(this.t1, this.q, set(this.t2, 0, 1, 0))
    this.nz = ((F.x) * up.x + (F.y + G * this.mass) * up.y + F.z * up.z) / (this.mass * G)
    // INTEGRATE (semi-implicit Euler: the velocities, then the positions)
    this.v.x += (F.x / this.mass) * dt; this.v.y += (F.y / this.mass) * dt; this.v.z += (F.z / this.mass) * dt
    const I = this.I
    // ω̇ = I⁻¹ (M − ω × Iω)
    const Lx = I.x * wb.x, Ly = I.y * wb.y, Lz = I.z * wb.z
    const gx = wb.y * Lz - wb.z * Ly, gy = wb.z * Lx - wb.x * Lz, gz = wb.x * Ly - wb.y * Lx
    wb.x += ((M.x - gx) / I.x) * dt; wb.y += ((M.y - gy) / I.y) * dt; wb.z += ((M.z - gz) / I.z) * dt
    this.p.x += this.v.x * dt; this.p.y += this.v.y * dt; this.p.z += this.v.z * dt
    this.integrateQ(dt)
    this.solids(dt)
    // THE BLOW (what wrecks it, however it struck): the change of velocity the ground and the solid things made — not
    // the air's, not gravity's — over the last ~0.1 s. Past ~13 m/s of it (a crash at ~15 g and more), the end of it.
    {
      const ax = this.v.x - this.vPrev.x, ay = this.v.y - this.vPrev.y + G * dt - this.aeroDv.y, az = this.v.z - this.vPrev.z
      const dvc = Math.hypot(ax - this.aeroDv.x, ay, az - this.aeroDv.z)
      this.shock = this.shock * Math.exp(-dt / 0.1) + (this.touching ? dvc : 0)
      this.touching = false
      if (this.shock > 13 && !this.wrecked) this.wreck(this.shock)
      this.vPrev.x = this.v.x; this.vPrev.y = this.v.y; this.vPrev.z = this.v.z
    }
    this.breaks(dt)
  }

  private integrateQ(dt: number): void {
    const q = this.q, w = this.w
    const dq = mulQ(q, { x: w.x * dt * 0.5, y: w.y * dt * 0.5, z: w.z * dt * 0.5, w: 0 })
    q.x += dq.x; q.y += dq.y; q.z += dq.z; q.w += dq.w
    const n = Math.hypot(q.x, q.y, q.z, q.w)
    q.x /= n; q.y /= n; q.z /= n; q.w /= n
  }

  // ------------------------------------------------------------------------------------------------ the controls
  private fly(dt: number, _sigma: number): void {
    const c = this.ctl, d = this.defl
    const full = this.aids === 'full'
    // (the flaps move a notch at a time, ~5°/s; past their limit speed they blow back)
    let want = SPEC.flapDeg[Math.max(0, Math.min(3, Math.round(c.flaps)))]
    for (let k = 3; k >= 1; k--) if (want >= SPEC.flapDeg[k] && this.airspeed > SPEC.vfe[k]) want = SPEC.flapDeg[k - 1]
    this.flapDeg += Math.max(-dt * 5, Math.min(dt * 5, want - this.flapDeg))
    const onGround = this.grounded
    const gs = Math.hypot(this.v.x, this.v.z)
    const V = Math.max(this.airspeed, 1)
    let e = 0, a = 0, r = 0
    const p = -this.w.z, qr = this.w.x, yr = -this.w.y
    if (full && !onGround && this.airborne > 0.4) {
      // FULL (San Andreas's feel): the stick asks for a PITCH RATE; let go, the plane holds its FLIGHT PATH (a climb, a
      // dive, level — near level it eases to level): power then changes the speed, not the height. The turn's own pitch
      // is added (level in a bank); the bank is held hands-off. The rudder keeps the ball centred. Stall protection: the
      // asked-for rate cut as the wing nears its stall (it sinks instead); the load held under the limit.
      const bank = this.bank, cosB = Math.cos(bank)
      const turn = (G * Math.tan(Math.max(-1.2, Math.min(1.2, bank)))) / V
      const sp = Math.hypot(this.v.x, this.v.y, this.v.z), gamma = Math.asin(Math.max(-1, Math.min(1, this.v.y / Math.max(1, sp))))
      if (Math.abs(c.pitch) > 0.05 || this.gammaRef === null) this.gammaRef = gamma
      else if (Math.abs(this.gammaRef) < 1.5 * DEG) this.gammaRef -= this.gammaRef * Math.min(1, dt * 0.8)
      let qWant = c.pitch * 0.75 * Math.abs(cosB) + turn * Math.sin(bank) + (Math.abs(c.pitch) > 0.05 ? 0 : (this.gammaRef - gamma) * 1.6 * Math.abs(cosB))
      const aLim = 12 * DEG - (this.flapDeg / 40) * 3 * DEG
      if (this.alpha > aLim - 4 * DEG) qWant = Math.min(qWant, (aLim - this.alpha) * 4)
      if (this.nz > 3.4) qWant = Math.min(qWant, (3.4 - this.nz) * 0.5)
      if (this.nz < -1.2) qWant = Math.max(qWant, (-1.2 - this.nz) * 0.5)
      const qErr = qWant - qr
      this.iPitch = Math.max(-0.6, Math.min(0.6, this.iPitch + qErr * dt * 2.2))
      e = -(qErr * 1.1 + this.iPitch) // (− : the trailing edge UP pitches up)
      // roll: a rate while the stick's over, the bank held after (a gentle level-off from shallow banks)
      // (let go: the bank it was left at held — under 6° eased level; past 66° brought back to it)
      if (Math.abs(c.roll) > 0.05 || this.bankRef === null) this.bankRef = bank
      else if (Math.abs(this.bankRef) < 0.1) this.bankRef -= this.bankRef * Math.min(1, dt * 1.2)
      this.bankRef = Math.max(-1.15, Math.min(1.15, this.bankRef))
      const pWant = Math.abs(c.roll) > 0.05 ? c.roll * 1.3 : Math.max(-0.6, Math.min(0.6, (this.bankRef - bank) * 2))
      const pErr = pWant - p
      this.iRoll = Math.max(-0.4, Math.min(0.4, this.iRoll + pErr * dt * 1.5))
      a = (pErr * 0.5 + this.iRoll) // (+ : roll right)
      // the rudder: the sideslip zeroed, plus the player's pedals
      r = this.beta * 2.5 + c.yaw * 0.6 - (yr - turn * cosB) * 0.3
    } else {
      this.iPitch *= Math.max(0, 1 - dt * 2); this.iRoll *= Math.max(0, 1 - dt * 2); this.gammaRef = this.bankRef = null
      e = -c.pitch * 25 * DEG
      a = c.roll * 20 * DEG
      r = c.yaw * 24 * DEG
      if (this.aids !== 'off' && !onGround) r += this.beta * 2.0 // (the ball centred)
      if (full && onGround) {
        // on the ground (FULL): A/D steer too (the tailwheel, the rudder) — and the yaw damper under 30 kt
        r = (c.yaw + c.roll) * 24 * DEG
        if (gs < 30 * KT) r += -yr * 0.6
        // (no wheelie on the tailwheel: the slipstream's elevator held off past ~2° above the three-point attitude —
        //  it flies off in that attitude instead)
        const over = this.pitchAngle - 11.5 * DEG
        if (over > 0) e = Math.max(e, Math.min(25 * DEG, over * 6 + qr * 0.8))
      }
    }
    // (the surfaces move fast but not at once: ~0.15 s end to end)
    const lim = (x: number, m: number) => Math.max(-m, Math.min(m, x))
    const rate = dt * 3.5
    d.e += lim(lim(e, 25 * DEG) - d.e, rate); d.a += lim(lim(a, 20 * DEG) - d.a, rate); d.r += lim(lim(r, 24 * DEG) - d.r, rate)
    // the tailwheel steers with the rudder (±30°), FULL: with A/D too; it castors past
    const steerIn = full ? c.yaw + c.roll : c.yaw
    d.steer = lim(steerIn, 1) * 30 * DEG * Math.max(0.15, 1 - gs / 25)
    // the brakes: both, and (FULL, slow) the inside one with the steering — a pivot turn
    let bl = c.brake, br = c.brake
    if (full && onGround && gs < 6) { if (steerIn < -0.3) bl = Math.max(bl, 0.6); if (steerIn > 0.3) br = Math.max(br, 0.6) }
    // (FULL: no nose-over — the brakes eased as the tail lifts under them)
    if (full && !this.onGround[2] && gs > 3) {
      // (the tail up: braked only as far as the attitude allows — none at all once the nose starts down, or in the air)
      let k = Math.max(0, Math.min(1, (this.pitchAngle - 2.5 * DEG) / (6 * DEG)))
      if (qr < -0.12 || !onGround) k = 0
      bl *= k; br *= k
    }
    // (FULL: held on its brakes when it stands with the throttle closed — a parking hold)
    //  (not while it's backing up — Controls.reverse)
    if (full && onGround && gs < 1.2 && c.throttle < 0.05 && c.reverse <= 0) { bl = Math.max(bl, 1); br = Math.max(br, 1) }
    d.brakeL = bl; d.brakeR = br
  }

  // ------------------------------------------------------------------------------------------------ the ground
  private groundForces(F: V3, M: V3, dt: number): void {
    const q = this.q
    let any = false
    for (let i = 0; i < 3; i++) {
      const W = WHEELS[i]
      this.onGround[i] = false
      this.wheelLoad[i] = 0
      if (this.gear[i] === 'gone') continue
      const bent = this.gear[i] === 'bent'
      const rb = bent ? set(this.t4, W.r.x * 0.85, W.r.y + 0.12, W.r.z) : W.r
      const rw = rot(this.t1, q, rb)
      const cx = this.p.x + rw.x, cy = this.p.y + rw.y, cz = this.p.z + rw.z
      const g = this.env.ground(cx, cz)
      const pen = g.h - (cy - W.radius)
      this.compress[i] = Math.max(0, Math.min(0.25, pen))
      if (pen <= 0) { this.wheelAir[i] += dt; continue }
      const wasUp = this.wheelAir[i]
      this.wheelAir[i] = 0
      any = true
      this.onGround[i] = true
      // the contact point's velocity (v + ω × r, world)
      const wr = crossTo(this.t2, this.w, rb)
      const wrw = rot(this.t3, q, wr)
      const vcx = this.v.x + wrw.x, vcy = this.v.y + wrw.y, vcz = this.v.z + wrw.z
      const vn = vcx * g.nx + vcy * g.ny + vcz * g.nz
      // a TOUCHDOWN: the sink rate as it meets the ground (the legs' fate — §7)
      if (wasUp > 0.5 && W.main) {
        const sink = -vn
        this.events.push({ t: 'touchdown', sink })
        if (sink > 5.2) this.breakGear(i, 'gone')
        else if (sink > 3.0) this.breakGear(i, 'bent')
      }
      const depth = Math.min(0.4, pen * g.ny)
      let N = W.k * depth - W.c * vn
      if (depth > 0.25) N += (depth - 0.25) * 400e3 // (bottomed: the leg's stop)
      N = Math.max(0, N)
      this.wheelLoad[i] = N
      // the tyre: its rolling direction (the tailwheel turned by its steering) on the ground's plane
      let fx = 0, fz = -1
      if (i === 2) { fx = -Math.sin(this.defl.steer); fz = -Math.cos(this.defl.steer) }
      const fwdW = rot(this.t4, q, set(this.t2, fx, 0, fz))
      const k = fwdW.x * g.nx + fwdW.y * g.ny + fwdW.z * g.nz
      let tfx = fwdW.x - k * g.nx, tfy = fwdW.y - k * g.ny, tfz = fwdW.z - k * g.nz
      const tl = Math.hypot(tfx, tfy, tfz) || 1
      tfx /= tl; tfy /= tl; tfz /= tl
      // side = n × f
      const tsx = g.ny * tfz - g.nz * tfy, tsy = g.nz * tfx - g.nx * tfz, tsz = g.nx * tfy - g.ny * tfx
      const vf = vcx * tfx + vcy * tfy + vcz * tfz, vs = vcx * tsx + vcy * tsy + vcz * tsz
      this.wheelSpin[i] = vf / W.radius
      const brake = i === 0 ? this.defl.brakeL : i === 1 ? this.defl.brakeR : 0
      const mu = g.mu * (bent ? 0.8 : 1)
      // rolling resistance + the brake (μ 0.55 dry), smoothed through zero; the side grip (a tailwheel's less)
      let Ff = -Math.max(-1, Math.min(1, vf / 0.4)) * (g.rr + brake * 0.75 * mu) * N
      let Fs = -Math.max(-1, Math.min(1, vs / 0.35)) * (i === 2 ? 0.55 : 1) * mu * N
      // (the friction circle)
      const fl = Math.hypot(Ff, Fs), cap = mu * N
      if (fl > cap) { Ff *= cap / fl; Fs *= cap / fl }
      const Fx = g.nx * N + tfx * Ff + tsx * Fs, Fy = g.ny * N + tfy * Ff + tsy * Fs, Fz = g.nz * N + tfz * Ff + tsz * Fs
      F.x += Fx; F.y += Fy; F.z += Fz
      // the moment, in the body frame: r × f_body
      const fb = unrot(this.t2, q, set(this.t3, Fx, Fy, Fz))
      M.x += rb.y * fb.z - rb.z * fb.y; M.y += rb.z * fb.x - rb.x * fb.z; M.z += rb.x * fb.y - rb.y * fb.x
      // (a side load past ~1.5 g in a skid: the leg folds — a ground loop's end)
      if (W.main && Math.abs(Fs) > 1.6 * this.mass * G * 0.5 && Math.abs(vs) > 4) this.breakGear(i, Math.abs(vs) > 9 ? 'gone' : 'bent')
      if (g.water) this.toWater()
    }
    if (any) { this.airborne = 0; this.touching = true }
    else this.airborne += dt
    // THE BODY'S POINTS: the belly, a wingtip, the tail, the nose on the ground — a skid (stiff, high friction); what
    // breaks by how hard it struck
    for (const pt of this.stripped ? STRIPPED : POINTS) {
      if ((pt.part === 'wingL' && this.surfaces[1].whole <= 0) || (pt.part === 'wingR' && this.surfaces[3].whole <= 0)) continue
      const rw = rot(this.t1, q, pt.r)
      const x = this.p.x + rw.x, y = this.p.y + rw.y, z = this.p.z + rw.z
      const g = this.env.ground(x, z)
      const pen = g.h - y
      if (pen <= 0) continue
      const wr = rot(this.t3, q, crossTo(this.t2, this.w, pt.r))
      const vx = this.v.x + wr.x, vy = this.v.y + wr.y, vz = this.v.z + wr.z
      const vn = vx * g.nx + vy * g.ny + vz * g.nz
      // (a wreck still lies on the ground — 2026-12-07, the user: "when I crash the plane it sinks into the ground": the
      //  step returned here once wrecked, and nothing held it up again — it slides to a stop on its belly, grinding)
      if (!this.wrecked) this.struck(pt.part, -vn, set(this.t4, x, y, z))
      this.touching = true
      const N = Math.max(0, 250e3 * Math.min(0.6, pen * g.ny) - 9e3 * vn)
      const vtx = vx - vn * g.nx, vty = vy - vn * g.ny, vtz = vz - vn * g.nz, vt = Math.hypot(vtx, vty, vtz)
      const fr = vt > 1e-3 ? (Math.min(1, vt / 0.5) * (this.wrecked ? 0.9 : 0.6) * N) / vt : 0
      const Fx = g.nx * N - vtx * fr, Fy = g.ny * N - vty * fr, Fz = g.nz * N - vtz * fr
      F.x += Fx; F.y += Fy; F.z += Fz
      const fb = unrot(this.t2, q, set(this.t3, Fx, Fy, Fz))
      M.x += pt.r.y * fb.z - pt.r.z * fb.y; M.y += pt.r.z * fb.x - pt.r.x * fb.z; M.z += pt.r.x * fb.y - pt.r.y * fb.x
      if (vt > 3 && Math.random() < 0.02) this.events.push({ t: 'scrape', speed: vt, at: v3(x, y, z) })
      if (g.water) this.toWater()
    }
    // THE PROP: a blade's tip under the ground while it turns
    if (!this.propBent && this.rpm > 150) {
      const hub = rot(this.t1, q, PROP_HUB)
      const hx = this.p.x + hub.x, hy = this.p.y + hub.y, hz = this.p.z + hub.z
      // the disc's lowest point: the hub less the radius along the world's down projected on the disc
      const ax = rot(this.t2, q, set(this.t3, 0, 0, -1))
      const dx = ax.y * ax.x, dy = -1 + ax.y * ax.y, dz = ax.y * ax.z
      const dl = Math.hypot(dx, dy, dz) || 1
      const tx = hx + (dx / dl) * SPEC.propR, ty = hy + (dy / dl) * SPEC.propR, tz = hz + (dz / dl) * SPEC.propR
      const g = this.env.ground(tx, tz)
      if (ty < g.h) { this.propBent = true; this.engine = false; this.events.push({ t: 'prop' }) }
    }
  }

  private toWater(): void {
    if (this.inWater) return
    this.inWater = true
    this.engine = false
    this.events.push({ t: 'water' })
  }

  private breakGear(i: number, state: 'bent' | 'gone'): void {
    const now = this.gear[i]
    if (now === 'gone' || (now === 'bent' && state === 'bent')) return
    this.gear[i] = state
    this.events.push({ t: 'gear', side: WHEELS[i].name as 'L' | 'R' | 'T', state })
  }

  /** A part struck (the ground, a tree, a rock) at `speed` (m/s, into it). */
  private struck(part: (typeof POINTS)[number]['part'], speed: number, at: V3): void {
    if (speed < 2) return
    // (the cabin, the nose: past ~22 m/s into the ground or a rock, the end of it; the tail's past 30; a wing tears off)
    if (speed > 22 && (part === 'nose' || part === 'body' || part === 'roof')) { this.wreck(speed); return }
    if (speed > 30 && part === 'tail') { this.wreck(speed); return }
    if ((part === 'wingL' || part === 'wingR') && speed > 7) {
      const s = this.surfaces[part === 'wingL' ? 1 : 3]
      if (s.whole > 0) { s.whole = 0; this.events.push({ t: 'wing', side: part === 'wingL' ? 'L' : 'R' }) }
    }
    if (speed > 5) this.events.push({ t: 'hit', speed, at: v3(at.x, at.y, at.z) })
  }

  private wreck(speed: number): void {
    if (this.wrecked) return
    this.wrecked = true
    this.engine = false
    this.events.push({ t: 'wreck', speed })
  }

  /** The solid things (trees, rocks, buildings): each point's path this step against them — struck, stopped there. */
  private readonly prevPts: V3[] = POINTS.map(() => v3())
  private havePrev = false
  private solids(_dt: number): void {
    const hit = this.env.hit
    if (!hit) return
    const q = this.q
    const pts = [...POINTS, { name: 'wheelL', r: WHEELS[0].r, part: 'body' as const }, { name: 'wheelR', r: WHEELS[1].r, part: 'body' as const }]
    while (this.prevPts.length < pts.length) this.prevPts.push(v3())
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i]
      const rw = rot(this.t1, q, pt.r)
      const b = set(this.t2, this.p.x + rw.x, this.p.y + rw.y, this.p.z + rw.z)
      const a = this.prevPts[i]
      if (this.havePrev && !((pt.part === 'wingL' && this.surfaces[1].whole <= 0) || (pt.part === 'wingR' && this.surfaces[3].whole <= 0))) {
        const h = hit(a, b)
        if (h) {
          const wr = rot(this.t3, q, crossTo(this.t4, this.w, pt.r))
          const vx = this.v.x + wr.x, vy = this.v.y + wr.y, vz = this.v.z + wr.z
          const vn = vx * h.n.x + vy * h.n.y + vz * h.n.z
          if (vn < 0) {
            this.touching = true
            const wing = pt.part === 'wingL' || pt.part === 'wingR'
            const whole = wing ? this.surfaces[pt.part === 'wingL' ? 1 : 3].whole > 0 : true
            this.struck(pt.part, -vn, b)
            // stopped against it: the plane's velocity into it taken away (with some bounce), moved back out — but an
            // outer wing that tears off on it passes on only what it took to break it (a hard yaw, not a wall)
            const torn = wing && whole && this.surfaces[pt.part === 'wingL' ? 1 : 3].whole <= 0
            const k = torn ? Math.min(-vn, 3.5) : (-vn) * 1.05
            // (a wingtip into a trunk spins the plane round it — the impulse at the point, through the inertia)
            this.impulse(pt.r, h.n, k)
            if (!torn) {
              const back = (1 - h.t) * Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) + 0.02
              this.p.x += h.n.x * back; this.p.y += h.n.y * back; this.p.z += h.n.z * back
            }
          }
        }
      }
      const rw2 = rot(this.t1, q, pt.r)
      set(a, this.p.x + rw2.x, this.p.y + rw2.y, this.p.z + rw2.z)
    }
    this.havePrev = true
  }
  /** Forget where the points were (a teleport): no solid is struck on the jump. */
  jumped(): void { this.havePrev = false; set(this.vPrev, this.v.x, this.v.y, this.v.z); this.shock = 0 }

  /** A velocity change of `dv` (m/s) along world normal n at body point r — shared between the plane's motion and spin. */
  private impulse(r: V3, n: V3, dv: number): void {
    const nb = unrot(v3(), this.q, n)
    const rxn = crossTo(v3(), r, nb)
    const ii = v3(rxn.x / this.I.x, rxn.y / this.I.y, rxn.z / this.I.z)
    const k = 1 / this.mass + dot(crossTo(v3(), ii, r), nb)
    const j = (dv / k) * 0.8
    this.v.x += (n.x * j) / this.mass; this.v.y += (n.y * j) / this.mass; this.v.z += (n.z * j) / this.mass
    this.w.x += ii.x * j; this.w.y += ii.y * j; this.w.z += ii.z * j
  }

  /** Over-g, overspeed, the stall's nose — what the air breaks. */
  private breaks(dt: number): void {
    if (this.wrecked) return
    // over-g: past the ultimate load the struts let go — the wings fold
    if ((this.nz > SPEC.gUlt || this.nz < SPEC.gNegUlt) && !this.grounded) this.overgT += dt
    else this.overgT = 0
    if (this.overgT > 0.12) {
      for (const k of [1, 3]) if (this.surfaces[k].whole > 0) { this.surfaces[k].whole = 0; this.events.push({ t: 'wing', side: k === 1 ? 'L' : 'R' }) }
    }
    // overspeed: past Vne + 10 % the elevator flutters off
    if (this.airspeed > SPEC.vne * 1.1) this.overspeedT += dt
    else this.overspeedT = Math.max(0, this.overspeedT - dt)
    if (this.overspeedT > 1.5 && !this.elevatorGone) { this.elevatorGone = true; this.events.push({ t: 'elevator' }) }
    // the plane sinking in a lake
    if (this.inWater) this.waterT += dt
    if (this.inWater) { this.v.x *= Math.max(0, 1 - dt * 1.5); this.v.z *= Math.max(0, 1 - dt * 1.5); this.w.x *= 0.98; this.w.y *= 0.98; this.w.z *= 0.98 }
  }
}
