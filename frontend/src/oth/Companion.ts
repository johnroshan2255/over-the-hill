import { urlParams } from '../devtools'
import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { Character, type FightClip } from './Character'
import type { Horizon } from './Horizon'
import type { MapData } from './MapData'
import type { OthPhysics } from './Physics'
import type { TerrainShadow } from './TerrainShadow'
import type { Target, Zone } from './Weapons'
import { carSolid, RemoteCar } from './Vehicle'
import { TruckSim } from '../gameplay/vehicle/VehicleSim'
import { vehicleDef } from '../gameplay/vehicle/catalogue'
import { group, Groups } from '../physics/PhysicsWorld'
import type RAPIER from '@dimforge/rapier3d-compat'
import DAMAGE from '../../../proto/damage.json'
import { DAMAGE_ON } from './Damage'
import { ChuteFlight, type ChuteInput } from './Chute'
import { SeatMove, sitAt, doorStand, driverSpot, seatWorld, type SeatCar, type SeatSpot } from './Seats'
/** smoothstep, 0 … 1 */
/** His car's weight as a tow rope feels it (kg — the line drags it: Companion.towed) */
const TOW_MASS = 1900
/**
 * HIS CAR A REAL CAR WHEN YOURS MEETS IT (2026-12-11 — docs/PUSH.md; the user: "on a hill I want to hit his car for
 * fun like in a real GTA game, push it, budge it, give it damage"). His car is, as it was, a thing moved where his
 * driving puts it (kinematic: he follows your way wherever it goes, holds on any slope, parks where he stops) — which
 * yours met as a wall of no end of weight. Now, the moment your car is about to meet it — closing on it, a second or
 * less off (`wantSim`) — it becomes a CAR OF THE PHYSICS: your car's own kind (TruckSim — its weight, its wheels and
 * springs, its tyres), met bound on bound (`carBound`); and whatever your car does to it, it does as to a car: rammed,
 * knocked along, slid sideways (`slide`), spun, rolled off a hillside, leaned on and pushed. KNOCKED (more change of
 * speed than his driving made — `shoveAcc`) he lets go of the wheel, and after the first moments brakes (`knockT`,
 * ~1–2.5 s). At rest again and yours no longer on it (PHYS_LINGER s), it is the car his driving moves once more, from
 * wherever that left it — and he takes your way again (`offWay`). GTA's own way with its traffic: scripted till struck.
 * (All day a car of the physics within 35 m of you was tried first: his parked car crept down slopes, he pulled up
 * in odd places on rough ground — companion.mjs; the meeting is all that needed to be real.)
 * While it is one and he is driving, unknocked — you closing on him as he follows — his driving goes on: the place he
 * means to be each step, his car SENT there (a push of at most PHYS_A m/s², its front wheels steered for a point
 * ahead). STUCK or TIPPED so: helped on as before for a few seconds (`scriptT`). `?compcar=old`: never (the A/B).
 */
const COMP_PHYS = typeof location === 'undefined' || urlParams().get('compcar') !== 'old'
/** His car's two solids — his driving's and the physics' — each KEPT while the other is the one in the world (`kept`,
 *  `kin`); `?compkeep=0`: each made again every meeting, as it was first built (the A/B: compcarcost.mjs). */
const COMP_KEEP = typeof location === 'undefined' || urlParams().get('compkeep') !== '0'
/** How far off your car is looked at (m), the two cars' centres touching (about, m), how long at rest before his car is
 *  his driving's again (s). */
const PHYS_NEAR = 16, PHYS_TOUCH = 5.2, PHYS_LINGER = 0.8
const PHYS_A = 12, PHYS_A_STILL = 4, PHYS_W = 8, SCRIPT_S = 6, KNOCK_FREE = 0.6, KNOCK_SLIDE = 5
const smooth = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }

/**
 * THE COMPANION (2026-11-19, the user: "a companion in no-coop mode … a human body, cars, all like us … when I walk he
 * walks with me, about a 100 m range; when I drive he follows me around; and I can take him in my car — the same way a
 * co-op player does"): an NPC run here, in solo play only — no server. He is drawn and moved with the co-op player's
 * own pieces (Remotes.ts): the same walker (Character.ts — through the physics, steered by `steer` instead of the
 * keys), the same posed car (RemoteCar, solid in our physics), the same name tag, on the map and the radar.
 *
 *   ON FOOT     he keeps a spot beside you, on your right: walks, runs or sprints by how far he is; more than
 *               100 m off (or stuck 2.5 s) he catches up behind you.
 *   YOUR CAR    you get in with him within 15 m: he walks to the PASSENGER door and sits beside you (the seated clip,
 *               his hands on his knees). You get out: he gets out on his side.
 *   HIS CAR     you drive off without him (or ride the bike): he gets into his own car (the model you drive, in his
 *               colour — beside him, brought if it's far) and FOLLOWS ALONG YOUR WAY (the road you drove, replayed
 *               a gap behind, the gap growing with the speed; his car's tilt from the ground under its wheels). You
 *               stop and get out: he pulls up behind and gets out.
 *   H           call him: on foot he comes to you; stopped in the car with his close behind, he leaves his and gets in
 *               with you.
 *   THE PLANE   (2026-12-03, the user: "when I got into the plane he was stuck, got into his car, and suddenly he was in
 *               the plane"): he walks to its right door and climbs into the co-pilot's seat by the Kestrel's own clip,
 *               out again when you are; you take off without him: he WAITS where he is (no car of his, never your
 *               parked one). In and out of YOUR CAR the same way: the door and the clip, as a co-op passenger's
 *               (Seats.ts — SeatMove), not put into the seat.
 *   NOTHING POPS (the same day: "his car just spawned"): his car is walked to while it's within 80 m; a new one is
 *               put where the camera can't see it (`hidden`); he catches up with you from out of sight.
 *
 * Costs what one co-op player does: the walker one draw (skinned), the car three + its shadow.
 */
export interface CompanionHost {
  /** You: on foot, on the bike, else in the car. */
  onFoot(): boolean
  riding(): boolean
  /** Play (false: the free camera — he waits). */
  playing(): boolean
  /** Where you are (feet / the vehicle), your heading (rad, 0 = facing −z), your ground speed (m/s). */
  pos(): GFX.Vector3
  heading(): number
  speed(): number
  /** Your car (its model id — his is the same — its root). */
  car(): { id: string; root: GFX.Object3D } | null
  /** YOUR VEHICLE'S PASSENGER SEATS — the plane's while you're in it, else your car's; null on foot or the bike: what
   *  a co-op passenger is given (Remotes.ourCar), the seat spots in its own space, how fast it goes, on its wheels. */
  seats(): CompanionSeats | null
  toast(m: string): void
  /** Your own walker (the fight: your blows, your falls). */
  you(): Character
  /** Your vehicle's half width / half length (m). */
  /** YOUR vehicle's own box in plan: its middle (the world's x, z), its half width and length, the way it points —
   *  what his bumper has to reach to ram it. */
  box(): { x: number; z: number; hx: number; hz: number; yaw: number }
  /** Your car's body (its middle, half sizes, heading) — wherever you are; null with no car. */
  carBox(): { x: number; z: number; hx: number; hz: number; yaw: number } | null
  /** Your vehicle SHOVED (his car rams it, pushes it): along (dx, dz) by `dv` m/s, spun by `spin` rad/s; `at`: where
   *  his car met it (the world's), `by`: his car's body — a ram's (the damage is put there: Vehicle.hitHint). */
  shove(dx: number, dz: number, dv: number, spin: number, at?: GFX.Vector3, by?: RAPIER.RigidBody | null): void
  /** A BODY THAT IS NOT YOUR VEHICLE struck by his car (you on foot: your parked car — made live for it — …):
   *  along (dx, dz) by `dv` m/s, at `at` (the world's), by his car's body. */
  knock?(b: RAPIER.RigidBody, dx: number, dz: number, dv: number, at: GFX.Vector3, by: RAPIER.RigidBody | null): void
  /** How your vehicle moves (the world's, m/s; nothing on foot) and its body in the physics (null on foot). */
  vel(): { x: number; y: number; z: number }
  body(): RAPIER.RigidBody | null
  /** A JOLT felt (a ram, a blow that lands on you or that you land): the view shaken by k (0 … 1), the dust knocked
   *  up at (x, y, z). */
  jolt?(k: number, x: number, y: number, z: number): void
}

/** Your vehicle's seats as he's given them (main.ts — the same as co-op's `ourCar`). */
export interface CompanionSeats { car: SeatCar; seats: SeatSpot[]; speed: number; id: string; plane: boolean; grounded: boolean }

/** foot · boarding (walking to your door) · climbing (in by the clip) · passenger · alighting (out by the clip) ·
 *  toCar (to his own) · car · waiting (you flew off without him) */
type Mode = 'foot' | 'boarding' | 'climbing' | 'passenger' | 'alighting' | 'toCar' | 'carIn' | 'car' | 'carOut' | 'waiting' | 'chute'

/** A FRIEND who walks and rides with you, or an ENEMY who comes after you (the setting — SETTINGS › PLAY). */
export type CompanionKind = 'friend' | 'enemy'
const LOOK: Record<CompanionKind, { name: string; colour: string; paint: string; jacket: string }> = {
  friend: { name: 'Companion', colour: '#e0a040', paint: '#3d5a73', jacket: '#3a5878' },
  enemy: { name: 'Enemy', colour: '#e0483a', paint: '#232326', jacket: '#7c211b' },
}
/** THE FIGHT: how close he stands to strike (m), what each blow takes (of 100). */
const REACH = 1.05
const DMG: Record<string, number> = { jab: 8, cross: 14, hook: 14, uppercut: 18, body_hook: 15, knee: 20, kick_front: 16, kick_round: 24, kick_low: 10 }
/** WHAT A BLOW DOES to whoever takes it (2026-11-21, the user: "the action must feel real"): how it is taken — the
 *  clip: the head back, whipped to one side, folded over the belly, the leg knocked from under him —, how hard he's
 *  thrown back (m/s, dying away), how long the two of them hold on the frame it lands (s — the hit-stop), how the
 *  view jolts (0 … 1); a `heavy` one may stagger him. */
const BLOW: Record<string, { react: FightClip; push: number; stop: number; jolt: number; heavy?: boolean; head?: boolean; kick?: boolean }> = {
  jab: { react: 'hit_head', push: 1.0, stop: 0.045, jolt: 0.3, head: true },
  cross: { react: 'hit_head', push: 2.1, stop: 0.07, jolt: 0.5, heavy: true, head: true },
  hook: { react: 'hit_head_r', push: 1.6, stop: 0.07, jolt: 0.5, heavy: true, head: true },
  uppercut: { react: 'hit_head', push: 1.4, stop: 0.085, jolt: 0.6, heavy: true, head: true },
  body_hook: { react: 'hit_body', push: 1.2, stop: 0.07, jolt: 0.45 },
  knee: { react: 'hit_body', push: 1.6, stop: 0.085, jolt: 0.6, heavy: true, kick: true },
  kick_front: { react: 'hit_body', push: 3.4, stop: 0.075, jolt: 0.55, heavy: true, kick: true },
  kick_round: { react: 'hit_head_l', push: 2.8, stop: 0.09, jolt: 0.7, heavy: true, kick: true },
  kick_low: { react: 'hit_leg', push: 0.6, stop: 0.05, jolt: 0.3, kick: true },
}
/** YOUR runs (J pressed again as each lands; U the same): the punches, the kicks. */
const PUNCHES: FightClip[] = ['jab', 'cross', 'hook', 'uppercut', 'body_hook'], KICKS: FightClip[] = ['kick_low', 'kick_front', 'kick_round']
/** HIS runs: what he throws one into the next. */
const RUNS: FightClip[][] = [['jab'], ['jab', 'cross'], ['jab', 'jab', 'cross'], ['jab', 'cross', 'hook'], ['cross', 'body_hook'], ['hook', 'cross'], ['kick_low'], ['kick_front'],
  ['jab', 'kick_round'], ['uppercut'], ['jab', 'cross', 'kick_low'], ['body_hook', 'hook'], ['kick_low', 'cross']]
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const RANGE = 100
const UP = new GFX.Vector3(0, 1, 0)
/** How near his car's nose comes to your car's body before it is stopped (m): touching, to the eye. */
const SKIN = 0.012
/** The directions a car's bound is taken in: the axes, the diagonals, and a hundred spread over the sphere. */
const BOUND_DIRS = ((): Float32Array => {
  const d: number[] = []
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) { const l = Math.hypot(x, y, z); d.push(x / l, y / l, z / l) }
  const N = 100, g = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = g * i; d.push(Math.cos(a) * r, y, Math.sin(a) * r) }
  return new Float32Array(d)
})()
/**
 * A CAR'S BOUND (2026-12-11 — docs/PUSH.md): the outline of a car's body as ONE CONVEX SOLID — the furthest point of
 * its exact body and its inner pieces in 126 directions, and the hull of those (within a centimetre or two of the
 * panels where they are flat or bulge; over a hollow — the bonnet's dip to the screen — it spans it). A member of
 * `Groups.CarBound` alone, meeting that alone: nothing else in the world knows it is there. Weightless.
 * Cost: made once a car a visit (≤ 5 000 points × 126 directions: under a millisecond); one convex pair's contact
 * while the two cars' boxes overlap, nothing otherwise.
 */
function carBound(R: typeof RAPIER, body: RAPIER.RigidBody, cache?: Map<string, Float32Array>, key?: string): RAPIER.ColliderDesc | null {
  let pts = cache && key ? cache.get(key) : undefined
  if (!pts) {
    const D = BOUND_DIRS, nd = D.length / 3
    const best = new Float64Array(nd).fill(-Infinity), out = new Float32Array(nd * 3)
    const add = (x: number, y: number, z: number) => {
      for (let k = 0; k < nd; k++) { const s = x * D[k * 3] + y * D[k * 3 + 1] + z * D[k * 3 + 2]; if (s > best[k]) { best[k] = s; out[k * 3] = x; out[k * 3 + 1] = y; out[k * 3 + 2] = z } }
    }
    let any = false
    for (let i = 0, n = body.numColliders(); i < n; i++) {
      const c = body.collider(i), member = c.collisionGroups() >>> 16
      // (its exact body and its inner pieces — not the tyre guards, the walkers' blocks, a bound)
      if (!(member & Groups.VehicleMesh) && !(member & Groups.Vehicle && c.collisionGroups() & Groups.Terrain)) continue
      const sh = c.shape, t = c.translationWrtParent(), r = c.rotationWrtParent()
      if (!t || !r) continue
      const put = (x: number, y: number, z: number) => {
        // (p' = q p q* + t)
        const ix = r.w * x + r.y * z - r.z * y, iy = r.w * y + r.z * x - r.x * z, iz = r.w * z + r.x * y - r.y * x, iw = -r.x * x - r.y * y - r.z * z
        add(ix * r.w - iw * r.x - iy * r.z + iz * r.y + t.x, iy * r.w - iw * r.y - iz * r.x + ix * r.z + t.y, iz * r.w - iw * r.z - ix * r.y + iy * r.x + t.z)
        any = true
      }
      if (sh.type === R.ShapeType.TriMesh || sh.type === R.ShapeType.ConvexPolyhedron) {
        const v = (sh as RAPIER.TriMesh).vertices, m = v.length / 3, step = Math.max(1, Math.ceil(m / 5000))
        for (let k = 0; k < m; k += step) put(v[k * 3], v[k * 3 + 1], v[k * 3 + 2])
      } else if (sh.type === R.ShapeType.Cuboid) {
        const h = (sh as RAPIER.Cuboid).halfExtents
        for (let k = 0; k < 8; k++) put(k & 1 ? h.x : -h.x, k & 2 ? h.y : -h.y, k & 4 ? h.z : -h.z)
      }
    }
    if (!any) return null
    pts = out
    if (cache && key) cache.set(key, pts)
  }
  const d = R.ColliderDesc.convexHull(pts)
  return d ? d.setDensity(0).setFriction(0.35).setRestitution(0.05).setCollisionGroups(group(Groups.CarBound, Groups.CarBound)) : null
}

/** How far inside your car's panels its inner solid pieces stand (m, about): what his nose is stopped short of them by. */
const INSET = 0.03
const TAG_FAR = 900

const NONE: readonly { x: number; z: number; heading: number; colour: string; name: string }[] = []
/** his car's pace at most (m/s — 101 km/h): over the fastest car's limiter (90, speed.ts), to catch you up
 *  (it was 45 / 60 m/s before the cars were held down, 2026-12-14) */
const CAR_MAX = 28

export class Companion {
  readonly hero: Character
  readonly car: RemoteCar
  mode: Mode = 'foot'
  kind: CompanionKind = 'friend'
  private ready = false
  private get look() { return LOOK[this.kind] }
  private get name(): string { return this.look.name }
  // THE FIGHT (the enemy): his strength and yours (0 … 100: at 0, down), the blows in the air, his next one
  hp = 100
  yours = 100
  private fightReady = false
  private fightLoading = false
  /** The blows in the air: whose, the time till each lands (s), which; `seen`: he has made up his mind about it. */
  private readonly blows: { by: 'him' | 'you'; t: number; clip: FightClip; seen: boolean }[] = []
  private cool = 1
  private grace = 0
  private sinceHit = 9
  private punches = 0
  private kicks = 0
  private ramCool = 0
  private ranDown = false
  private downT = 0
  private readonly nameEl: HTMLSpanElement
  private readonly bar: HTMLDivElement
  private readonly barFill: HTMLDivElement
  private readonly layer: HTMLDivElement
  private readonly tag: HTMLDivElement
  private readonly dist: HTMLElement
  private placed = false
  /** the seat he's in, climbing into or out of: your vehicle as it was given (Seats.ts), the spot, its key */
  private aboard: { car: SeatCar; spot: SeatSpot; key: string; plane: boolean } | null = null
  private move: SeatMove | null = null
  /** the camera's view, the frame before (cull): what's out of sight */
  private view: GFX.Frustum | null = null
  private readonly sphere = new GFX.Sphere()
  /** you're in the plane: his car stops following and waits */
  private holdCar = false
  // on foot
  private moving = false
  private stuckT = 0
  /** How fast he really goes (m/s, smoothed — the controller's own speed is what he wants, not what he gets). */
  private real = 0
  private readonly lastMe = new GFX.Vector3(NaN, 0, 0)
  private boardT = 0
  /** (how long his own door's clip has played — carIn / carOut) */
  private doorT = 0
  // his car: where it stands / goes, its body
  private carOn = false
  private readonly carP = new GFX.Vector3()
  private carYaw = 0
  private carSpeed = 0
  private readonly carQ = new GFX.Quaternion()
  private solid: { body: RAPIER.RigidBody; key: string } | null = null
  /** HIS CAR AS A CAR OF THE PHYSICS (COMP_PHYS — near you): its sim (the solid's body is its body) */
  private sim: TruckSim | null = null
  /** where the physics left his car last step: carP moved from it since — he was PUT somewhere (brought, caught up) */
  private readonly lastP = new GFX.Vector3(NaN, 0, 0)
  /** knocked: the wheel let go, braking, for this long (s) — then your way taken again from where he is */
  private knockT = 0
  private shoveAcc = 0
  private readonly vExp = { x: 0, z: 0, on: false }
  private rolledT = 0
  /** STUCK as a car of the physics — his driving wanting a pace his car can't make (a rock face, a slope too steep, a
   *  car on its side across the way): for SCRIPT_S s his car is moved as before (kinematic — it goes wherever his
   *  driving goes), then a car of the physics again. The worst of it: as he was. */
  private simStuckT = 0
  private tiltT = 0
  /** (drive) his place along your way before this step's — its step the pace a car of the physics is pushed to */
  private arcStart = NaN
  private scriptT = 0
  /** (the harness) how many times he has been helped on so */
  helped = 0
  /** (the harness) how many times his car has been knocked, the most it was knocked by (m/s) */
  readonly knocks = { n: 0, peak: 0 }
  /** YOUR WAY (while you're on wheels): points 1 m apart (x, z), their distance along it. */
  private xs: number[] = []
  private zs: number[] = []
  private ss: number[] = []
  private arc = 0
  private joinK = 1
  private readonly joinFrom = new GFX.Vector3()
  private joinYaw = 0
  /** Your car's root over the ground under it (m) — his rides as high. */
  private rideH = 0
  private readonly lastYou = new GFX.Vector3(NaN, 0, 0)
  private readonly v = new GFX.Vector3()
  private readonly e = new GFX.Euler()
  // (nothing made each frame — a phone's collector stalls on it: the steer, the spots, the car's working vectors)
  private readonly st: { x: number; z: number; pace: number; face: number | null } = { x: 0, z: 0, pace: 0, face: null }
  private readonly spot = { x: 0, z: 0 }
  private readonly qt = new GFX.Quaternion()
  private readonly va = new GFX.Vector3()
  private readonly vb = new GFX.Vector3()
  private readonly vp = new GFX.Vector3()
  /** His skeleton posed by how far he is (as the co-op players': every frame near, every 2nd beyond 30 m, every 4th
   *  beyond 80 m, never out of view) — from the last cull. */
  private camDist = 0
  private inView = true
  private animDt = 0
  private animN = 0
  private go(x: number, z: number, pace: number, face: number | null = null): void { const s = this.st; s.x = x; s.z = z; s.pace = pace; s.face = face; this.hero.steer = s }

  constructor(
    private readonly host: CompanionHost,
    scene: GFX.Scene,
    private readonly map: MapData,
    private readonly physics: OthPhysics,
    atmos: Atmosphere,
    shadow: TerrainShadow,
    farGrid: GFX.Vector4,
    charUrl: string,
    private readonly fightUrl: string,
    kind: CompanionKind,
    /** the Kestrel's door clips (fight.py SET=plane): in and out of its co-pilot's seat as you are */
    planeUrl?: string,
    /** the parachute's clips (fight.py SET=chute): his jump with you */
    chuteUrl?: string,
  ) {
    this.hero = new Character(map, physics, atmos, shadow, farGrid)
    this.hero.leads = false
    this.hero.control = false
    this.hero.ground = (x, z, y0) => physics.surface(x, z, map.height(x, z), y0)
    this.car = new RemoteCar(map, atmos, shadow, farGrid)
    // (his car takes blows as yours does — Damage.ts)
    this.car.damageOn = DAMAGE_ON
    scene.add(this.car.root, this.car.shadow)
    this.layer = document.createElement('div')
    this.layer.className = 'oth-tags'
    document.body.appendChild(this.layer)
    this.tag = document.createElement('div')
    this.tag.className = 'oth-tag'
    this.nameEl = document.createElement('span')
    this.dist = document.createElement('small')
    this.tag.append(this.nameEl, this.dist)
    this.layer.appendChild(this.tag)
    // (YOUR strength, shown while you fight: a square bar over the hints)
    this.bar = document.createElement('div')
    this.bar.style.cssText = 'position:fixed;left:24px;bottom:72px;width:200px;height:10px;background:rgba(8,8,8,0.72);border:1px solid rgba(255,255,255,0.18);z-index:4;display:none;pointer-events:none'
    this.barFill = document.createElement('div')
    this.barFill.style.cssText = 'height:100%;width:100%;background:#e0a040'
    this.bar.appendChild(this.barFill)
    document.body.appendChild(this.bar)
    this.kind = kind
    void this.hero.load(charUrl).then(() => {
      scene.add(this.hero.root, this.hero.shadowMesh); this.ready = true; this.setKind(this.kind)
      if (planeUrl) void this.hero.loadClips(planeUrl)
      if (chuteUrl) void this.hero.loadClips(chuteUrl)
    })
  }

  /** Where he is (the map, the radar). */
  get list(): readonly { x: number; z: number; heading: number; colour: string; name: string }[] {
    if (!this.placed) return NONE
    // (one entry, kept: the minimap asks every frame)
    const p = this.where(), o = this.listOut[0]
    o.x = p.x; o.z = p.z; o.heading = this.mode === 'car' ? this.carYaw : this.hero.heading; o.colour = this.look.colour; o.name = this.name
    return this.listOut
  }
  private readonly listOut = [{ x: 0, z: 0, heading: 0, colour: '', name: '' }]
  private readonly seatAt = new GFX.Vector3()
  private where(): GFX.Vector3 {
    if (this.mode === 'car') return this.carP
    // (in your vehicle — or climbing in or out: his seat in it, not where you are)
    if (this.aboard && (this.mode === 'passenger' || this.mode === 'climbing')) return seatWorld(this.aboard.car, this.aboard.spot, this.seatAt)
    return this.hero.pos
  }

  private ground(x: number, z: number, from?: number): number {
    return this.physics.surface(x, z, this.map.height(x, z), from)
  }
  /** The ground under HIS CAR: the terrain, or the first solid thing under `from` (a bridge's deck, a slab) — never
   *  his car's own box (Physics.surface's ray met it: the car climbed onto itself, up into the sky). */
  private ray: RAPIER.Ray | null = null
  private groundCar(x: number, z: number, from: number): number {
    const s = this.map.height(x, z)
    if (from <= s) return s
    const pw = this.physics.pw, r = (this.ray ??= new pw.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }))
    r.origin.x = x; r.origin.y = from; r.origin.z = z
    const hit = pw.world.castRay(r, from - s + 0.5, false, undefined, group(0xffff, Groups.Static), undefined, this.solid?.body)
    return hit ? Math.max(s, from - hit.timeOfImpact) : s
  }

  /** A spot behind you (back m, side m: + to your right). */
  private behind(back: number, side: number): { x: number; z: number } {
    const p = this.host.pos(), h = this.host.heading()
    // (forward is (−sin h, −cos h); right is (cos h, −sin h))
    const s = this.spot
    s.x = p.x + Math.sin(h) * back + Math.cos(h) * side; s.z = p.z + Math.cos(h) * back - Math.sin(h) * side
    return s
  }

  /** On foot at (x, z) — beside you when no place is given. */
  private standAt(x?: number, z?: number, heading?: number): void {
    const p = this.host.pos()
    const at = x === undefined || z === undefined ? (this.host.onFoot() ? this.behind(3, 1.6) : this.behind(6, 3)) : { x, z }
    this.go(0, 0, 0)
    this.hero.appear(at.x, at.z, heading ?? this.host.heading(), undefined, p.y + 2)
    this.hero.control = false   // (appear frees him to the keys: never his)
    this.moving = false
    this.stuckT = 0
    this.real = 1
    this.lastMe.copy(this.hero.pos)
    this.placed = true
  }

  // ---------------------------------------------------------------------------------------- THE PARACHUTE
  /** HIS JUMP (docs/PLAN_fuel_chute.md §6.2 — "the companion jumps with you"): out of his door a moment after yours,
   *  his own parachute; he opens when you do (or by himself), flies after you to a few metres beside you and lands
   *  there; main.ts draws his canopy (`chute`). */
  readonly chute = new ChuteFlight()
  private chuteIn: ChuteInput = { turn: 0, fwd: 0, open: false }
  private chuteLand = false
  /** In the plane with you, in the air: he jumps too (false: he isn't aboard). */
  jump(p: GFX.Vector3, v: GFX.Vector3, heading: number): boolean {
    if (this.mode !== 'passenger' || !this.aboard?.plane) return false
    this.move?.cancel(); this.move = null
    this.aboard = null
    this.hero.steer = null
    this.hero.stage(p.x, p.y, p.z, heading)
    this.hero.play('chute_fall', { fade: 0.2 })
    this.chute.start(p, v, heading)
    this.chuteLand = false
    this.mode = 'chute'
    return true
  }
  get chuting(): boolean { return this.mode === 'chute' }
  /** (each frame, main.ts) his flight after yours: `you` your flight (null: you're down) — toward a point 9 m to
   *  your right, opened when you open. */
  chuteStep(dt: number, you: ChuteFlight | null): void {
    if (this.mode !== 'chute') return
    const c = this.chute, h = this.hero
    if (c.phase !== 'landed') {
      const yp = you?.p ?? this.host.pos(), yh = you?.heading ?? c.heading
      const tx = yp.x + Math.cos(yh) * 9, tz = yp.z - Math.sin(yh) * 9
      const want = Math.atan2(-(tx - c.p.x), -(tz - c.p.z))
      let dh = want - c.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh))
      const d = Math.hypot(tx - c.p.x, tz - c.p.z)
      const I = this.chuteIn
      I.turn = d > 4 ? Math.max(-1, Math.min(1, dh * 1.5)) : 0
      I.fwd = d > 40 ? 1 : d < 8 ? -1 : 0
      I.open = !you || you.phase !== 'fall'
      c.step(dt, I, this.ground(c.p.x, c.p.z, c.p.y + 2))
      h.pos.copy(c.p)
      h.heading = c.heading
      if (c.phase === 'open' && h.playing === 'chute_fall') h.play('chute_hang', { fade: 0.6 })
      return
    }
    if (!this.chuteLand) {
      this.chuteLand = true
      const x0 = c.p.x, z0 = c.p.z, hd = c.heading
      h.stage(x0, c.p.y, z0, hd)
      h.play('chute_land', { fade: 0.15, then: () => {
        const tr = h.travel(), cs = Math.cos(hd), sn = Math.sin(hd)
        this.standAt(x0 + tr.dx * cs + tr.dz * sn, z0 - tr.dx * sn + tr.dz * cs, hd + tr.yaw)
        this.mode = 'foot'
      } })
    }
  }

  /** H: come here / get in with me. */
  call(): void {
    if (!this.ready) return
    const H = this.host
    if (this.kind === 'enemy') { H.toast('He is not here to help'); return }
    if (H.onFoot()) {
      if (this.mode === 'car') this.leaveCar()
      if (this.mode === 'foot' && this.hero.pos.distanceTo(H.pos()) > 30) this.standAt()
      H.toast(`${this.name}: coming`)
      return
    }
    const S = H.seats(), spot = this.seatFor(S)
    if (!S || !spot) { H.toast(`${this.name}: no seat on the bike`); return }
    if (this.mode === 'passenger' || this.mode === 'climbing' || this.mode === 'boarding') return
    if (S.speed > 1.5 || (S.plane && !S.grounded)) { H.toast(S.plane ? `Land and stop for ${this.name} to get in` : `Stop for ${this.name} to get in`); return }
    if (this.mode === 'car') {
      if (this.carP.distanceTo(H.pos()) > 45) { H.toast(`${this.name} is too far behind`); return }
      this.leaveCar()
    } else if (this.mode === 'alighting') return
    // (far off: he comes up from out of sight, near you — never put beside you in view)
    else if (this.hero.pos.distanceTo(H.pos()) > 45) this.catchUp()
    this.board()
  }

  /** Brought to you (the start, a jump): beside you on foot, in your passenger seat in the car, by you on the bike. */
  private join(): void {
    const H = this.host, S = H.onFoot() ? null : H.seats(), spot = this.seatFor(S)
    // (the enemy: never beside you — he turns up 30 m behind and comes for you)
    if (this.kind === 'enemy') {
      const at = this.behind(30, 8)
      this.standAt(at.x, at.z)
      this.mode = H.onFoot() ? 'foot' : 'toCar'
      this.grace = 2
      return
    }
    if (S && spot) { const st = doorStand(this.hero, S.car, spot); this.standAt(st.x, st.z, st.heading); this.seatIn(S, spot); return }
    this.standAt()
    this.mode = H.onFoot() ? 'foot' : 'toCar'
  }

  /** The seat he takes in your vehicle: the front passenger's (seat 1 — the plane's co-pilot's). */
  private seatFor(S: CompanionSeats | null): SeatSpot | null { return S ? S.seats.find((x) => x.seat === 1) ?? S.seats[0] ?? null : null }
  /** He may get in: you stopped — the plane on its wheels — and he near enough to walk to its door (the plane's: he
   *  comes over from further — you'd wait for him by it). */
  private canBoard(S: CompanionSeats): boolean {
    if (S.speed > 2 || (S.plane && !S.grounded)) return false
    const spot = this.seatFor(S)
    if (!spot) return false
    const st = doorStand(this.hero, S.car, spot)
    return Math.hypot(st.x - this.hero.pos.x, st.z - this.hero.pos.z) < (S.plane ? 120 : 15)
  }
  /** Seated at once (the start, a jump — nothing to watch). */
  private seatIn(S: CompanionSeats, spot: SeatSpot): void {
    this.move?.cancel(); this.move = null
    this.hero.steer = null
    sitAt(this.hero, S.car, spot)
    this.aboard = { car: S.car, spot, key: S.id, plane: S.plane }
    this.mode = 'passenger'
  }
  /** At the door: in by the clip (the door opened and shut by his hand — Seats.ts, as a co-op passenger). */
  private climbIn(S: CompanionSeats, spot: SeatSpot): void {
    this.hero.steer = null
    this.mode = 'climbing'
    this.aboard = { car: S.car, spot, key: S.id, plane: S.plane }
    this.move = new SeatMove(this.hero, S.car, spot, 'enter', (x, z, a) => this.ground(x, z, a), () => { if (this.mode === 'climbing') this.mode = 'passenger' })
  }
  /** Out by his door, the clip (you got out); then on foot where it leaves him. */
  private alight(): void {
    const a = this.aboard
    if (!a || !this.hero.seated) { this.outOfYours(); return }
    this.mode = 'alighting'
    this.move = new SeatMove(this.hero, a.car, a.spot, 'exit', (x, z, y) => this.ground(x, z, y), (at) => {
      this.move = null
      this.aboard = null
      const p = at ?? { x: this.hero.pos.x, z: this.hero.pos.z, heading: this.hero.heading }
      this.standAt(p.x, p.z, p.heading)
      this.mode = 'foot'
    })
  }

  private board(): void {
    this.mode = 'boarding'
    this.boardT = 0
  }

  /** PUT OUT OF YOUR CAR'S BODY (2026-12-03: walking up beside your parked jeep his body sank into its hull — a
   *  kinematic body, parked — and the walker, inside it, could move no way at all): on foot and inside its box, he's
   *  moved out by the nearer face, as main.ts's carShove does for you. A few cm a frame: never seen. */
  private outOfCar(): void {
    const h = this.hero
    if (h.state !== 'move' || h.seated || this.glide) return
    const b = this.host.carBox()
    if (b) this.outOfBox(b)
    // (… AND OUT OF HIS OWN, parked, as he walks off from it — 2026-12-03, companion.mjs: put out by its door he was
    //  half in its hull, half the time, and stood there; stuck, he's put only where the camera can't see, so he
    //  stood there for good)
    const sh = this.car.shape
    if (this.carOn && sh && this.mode === 'foot') {
      const cz = (sh.front + sh.rear) / 2, c = Math.cos(this.carYaw), s = Math.sin(this.carYaw), o = this.ownBox
      o.x = this.carP.x + s * cz; o.z = this.carP.z + c * cz; o.hx = this.car.half.x; o.hz = (sh.rear - sh.front) / 2; o.yaw = this.carYaw
      this.outOfBox(o)
    }
  }
  private readonly ownBox = { x: 0, z: 0, hx: 1, hz: 2.2, yaw: 0 }
  private outOfBox(b: { x: number; z: number; hx: number; hz: number; yaw: number }): void {
    const h = this.hero
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = h.pos.x - b.x, dz = h.pos.z - b.z
    const lx = dx * c - dz * s, lz = dx * s + dz * c
    const R = 0.36, ox = b.hx + R - Math.abs(lx), oz = b.hz + R - Math.abs(lz)
    if (ox <= 0 || oz <= 0) return
    let ex = 0, ez = 0
    if (ox < oz) ex = (Math.sign(lx) || 1) * Math.min(ox + 0.02, 0.12)
    else ez = (Math.sign(lz) || 1) * Math.min(oz + 0.02, 0.12)
    h.shove(ex * c + ez * s, -ex * s + ez * c)
  }
  /** The last steps by hand cut short: back on his feet where he is. */
  private endGlide(): void {
    if (!this.glide) return
    this.glide = null
    const me = this.hero.pos
    this.hero.appear(me.x, me.z, this.hero.heading, undefined, me.y + 1)
  }
  /** Out of your vehicle at once, beside his door (the enemy's turn, a climb cut short). */
  private outOfYours(): void {
    const a = this.aboard
    this.move?.cancel(); this.move = null
    this.aboard = null
    if (a) { const st = doorStand(this.hero, a.car, a.spot); this.standAt(st.x, st.z, st.heading) } else this.standAt()
    this.mode = 'foot'
  }

  /** HIS OWN CAR'S DRIVER'S SEAT as a seat (2026-12-12 — in and out by its door's clip, as yours: SeatMove). */
  private ownSeat(): { car: SeatCar; spot: SeatSpot } | null {
    const m = this.car.model, spot = m ? driverSpot(m) : null
    return spot && this.carOn ? { car: { root: this.car.root, setDoor: (k, v) => this.car.setDoor(k, v) }, spot } : null
  }
  /** Out of his car by its door (it stays parked) — `clip`: climbed out by the door's clip (he's stopped, nothing
   *  pressing): the car's driver's door swung with his hand (SeatMove), on foot by it at its end. */
  private leaveCar(clip = false): void {
    const own = clip && this.hero.has('car_exit') ? this.ownSeat() : null
    if (own) {
      this.carSpeed = 0
      this.mode = 'carOut'
      this.doorT = 0
      this.move = new SeatMove(this.hero, own.car, own.spot, 'exit', (x, z, y) => this.ground(x, z, y), (at) => {
        if (this.mode !== 'carOut') return
        if (at) this.standAt(at.x, at.z, at.heading)
        this.mode = 'foot'
      })
      return
    }
    const s = this.car.driverSeat
    if (s) {
      this.v.copy(s.door).applyQuaternion(this.carQ).add(this.carP)
      this.standAt(this.v.x, this.v.z, this.carYaw)
    } else this.standAt(this.carP.x - Math.cos(this.carYaw) * 2, this.carP.z + Math.sin(this.carYaw) * 2, this.carYaw)
    this.carSpeed = 0
    this.mode = 'foot'
  }

  /** His car brought beside him, facing you (it's far, or there's none yet). */
  private bringCar(): void {
    const c = this.host.car()
    void this.car.setCar(c?.id || 'offroader', this.look.paint)
    // (another one: whole)
    this.car.damage?.repair()
    this.wreckT = 0
    const p = this.hero.pos, you = this.host.pos()
    // (2026-12-03, the user: "his car just spawned" — it was put 3.5 m to his right, wherever the camera looked. Now
    //  where the camera can't see it — the nearest such flat, dry ground 8–70 m from him, facing you —; he walks to it)
    const at = this.hidden(p.x, p.z, 8, 70, true)
    const x = at ? at.x : p.x + 3.5, z = at ? at.z : p.z
    const yaw = Math.atan2(-(you.x - x), -(you.z - z))
    this.carP.set(x, this.groundCar(x, z, p.y + 3) + this.rideH, z)
    this.carYaw = yaw
    this.tilt(0)
    this.carOn = true
  }

  /** OUT OF SIGHT: the nearest spot r0–r1 m from (cx, cz) the camera's view (the frame before) doesn't take in — on
   *  ground flat enough (a car's: ≤ 15°), dry, not on you; null if every spot is seen. */
  private hidden(cx: number, cz: number, r0: number, r1: number, car: boolean): { x: number; z: number } | null {
    const you = this.host.pos(), slope = car ? 0.27 : 0.6, R = car ? 3.5 : 1.2
    for (let r = r0; r <= r1; r += 6) {
      const n = Math.max(8, Math.round((2 * Math.PI * r) / 7))
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r
        if (Math.hypot(x - you.x, z - you.z) < 8) continue
        if (this.map.waterAt(x, z) !== null) continue
        const y = this.ground(x, z)
        if (Math.abs(this.ground(x + 2, z) - this.ground(x - 2, z)) / 4 > slope || Math.abs(this.ground(x, z + 2) - this.ground(x, z - 2)) / 4 > slope) continue
        if (this.seen(x, y + 1, z, R)) continue
        return { x, z }
      }
    }
    return null
  }
  /** In the camera's view (the frame before) — a sphere at (x, y, z) of radius r. */
  private seen(x: number, y: number, z: number, r: number): boolean {
    if (!this.view) return false
    this.sphere.center.set(x, y, z); this.sphere.radius = r
    return this.view.intersectsSphere(this.sphere)
  }
  /** Far from you on foot: brought to you from out of sight (12–45 m off), never put beside you in view. */
  private catchUp(): void {
    const you = this.host.pos()
    const at = this.hidden(you.x, you.z, 12, 45, false) ?? this.behind(16, 2)
    this.standAt(at.x, at.z, this.host.heading())
  }

  /** His car's turn: its heading, and its tilt from the ground under its wheels; its place on the ground (+ dt eased). */
  private tilt(dt: number): void {
    const h = this.car.half, yaw = this.carYaw, cs = Math.cos(yaw), sn = Math.sin(yaw), P = this.carP
    const at = (mx: number, mz: number) => { const x = P.x + mx * cs + mz * sn, z = P.z - mx * sn + mz * cs; return this.groundCar(x, z, P.y + 2) }
    const f = at(0, -h.z * 0.7), b = at(0, h.z * 0.7), r = at(h.x * 0.8, 0), l = at(-h.x * 0.8, 0)
    const y = (f + b + r + l) / 4 + this.rideH
    P.y = dt > 0 ? P.y + (y - P.y) * Math.min(1, dt * 12) : y
    this.e.set(Math.atan2(f - b, h.z * 1.4), yaw, Math.atan2(r - l, h.x * 1.6), 'YXZ')
    const q = this.qt.setFromEuler(this.e)
    if (dt > 0) this.carQ.slerp(q, Math.min(1, dt * 10)); else this.carQ.copy(q)
  }

  /** YOUR WAY: a point a metre on (a jump of more than 150 m — a reset, a rest at camp — starts it again). */
  private record(): void {
    const p = this.host.pos(), n = this.xs.length
    if (n) {
      const d = Math.hypot(p.x - this.xs[n - 1], p.z - this.zs[n - 1])
      if (d < 1) return
      if (d > 150) { this.xs = []; this.zs = []; this.ss = []; this.arc = 0; return this.record() }
      this.xs.push(p.x); this.zs.push(p.z); this.ss.push(this.ss[n - 1] + d)
    } else { this.xs.push(p.x); this.zs.push(p.z); this.ss.push(0) }
    // (only the last 3 km kept — and nothing far behind him)
    let cut = 0
    while (cut < this.ss.length - 2 && (this.ss.length - cut > 3000 || this.ss[cut + 1] < this.arc - 20)) cut++
    if (cut > 64) { this.xs.splice(0, cut); this.zs.splice(0, cut); this.ss.splice(0, cut) }
  }
  /** The point of your way s metres along it. */
  private along(s: number, out: GFX.Vector3): GFX.Vector3 {
    const S = this.ss, n = S.length
    if (!n) return out.copy(this.host.pos())
    if (s <= S[0]) return out.set(this.xs[0], 0, this.zs[0])
    if (s >= S[n - 1]) return out.set(this.xs[n - 1], 0, this.zs[n - 1])
    let lo = 0, hi = n - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m }
    const k = (s - S[lo]) / Math.max(1e-6, S[hi] - S[lo])
    return out.set(this.xs[lo] + (this.xs[hi] - this.xs[lo]) * k, 0, this.zs[lo] + (this.zs[hi] - this.zs[lo]) * k)
  }

  /** Into his car (he's at its door): onto your way at its nearest point. */
  private intoCar(): void {
    this.hero.steer = null
    this.move = null
    // (in by the door's clip: sat already — else in at once, sat at the wheel next — poseCar)
    if (!this.hero.seated) this.hero.hide()
    this.mode = 'car'
    this.carSpeed = 0
    let best = Infinity, bi = 0
    for (let i = 0; i < this.xs.length; i++) { const d = Math.hypot(this.xs[i] - this.carP.x, this.zs[i] - this.carP.z); if (d < best) { best = d; bi = i } }
    this.arc = this.ss.length ? this.ss[bi] : 0
    this.joinFrom.copy(this.carP)
    this.joinYaw = this.carYaw
    this.joinK = 0; this.fromKnock = false
    this.ranDown = false
    this.downT = 0
  }

  /** Each frame, before the physics step: what he does, where he steers. */
  update(dt: number): void {
    if (!this.ready) return
    const H = this.host
    if (!this.placed) this.join()
    if (!H.playing()) { if (this.hero.steer) this.hero.steer.pace = 0; return }
    const you = H.pos()
    {
      const me = this.hero.pos, moved = Number.isNaN(this.lastMe.x) ? 0 : Math.hypot(me.x - this.lastMe.x, me.z - this.lastMe.z)
      this.real += (Math.min(20, moved / Math.max(dt, 1e-3)) - this.real) * Math.min(1, dt * 4)
      this.lastMe.copy(me)
    }
    // (you jumped far — a reset, a rest at camp, the crossing: he comes along)
    // (2026-12-03, the user: "suddenly he came into the plane" — the plane put back on a strip (R) is a jump, and he
    //  was sat in it from wherever he'd been left: you in the plane without him, he stays where he is — he comes to
    //  its door when it's down and stopped near him, or to you once you're out)
    const flyingOff = !H.onFoot() && !!H.seats()?.plane && !this.aboard
    if (!Number.isNaN(this.lastYou.x) && this.lastYou.distanceTo(you) > 150 && this.mode !== 'passenger' && this.mode !== 'climbing' && this.mode !== 'alighting' && this.mode !== 'chute' && !flyingOff) {
      if (this.mode === 'car') this.carOn = false
      this.join()
    }
    this.lastYou.copy(you)
    const onWheels = !H.onFoot(), hostile = this.kind === 'enemy'
    if (onWheels && !H.seats()?.plane) { this.record(); this.ranDown = false; this.downT = 0 }
    if (hostile) {
      this.blowsStep(dt)
      // (five seconds without a blow: both get their breath back)
      if ((this.sinceHit += dt) > 5) {
        if (!this.hero.isDown) this.hp = Math.min(100, this.hp + 6 * dt)
        if (!H.you().isDown) this.yours = Math.min(100, this.yours + 6 * dt)
      }
      if (onWheels || this.mode !== 'foot') { this.hero.stance = null; H.you().stance = null }
    }
    const c = H.car()
    if (onWheels && !H.riding() && c) {
      const g = this.ground(c.root.position.x, c.root.position.z, c.root.position.y + 2)
      this.rideH += (Math.max(0, Math.min(1.5, c.root.position.y - g)) - this.rideH) * Math.min(1, dt * 2)
    }
    this.outOfCar()
    const S = onWheels ? H.seats() : null, inPlane = !!S?.plane
    // (you in the plane: his car stops following — Plane's way is the sky's)
    this.holdCar = inPlane
    switch (this.mode) {
      case 'foot': {
        if (onWheels) {
          // (down: he gets up first)
          if (this.hero.isDown) break
          if (!hostile && S && this.canBoard(S)) this.board()
          // (the plane gone without him: he waits — no car of his, never your parked one)
          else this.mode = inPlane ? 'waiting' : 'toCar'
          break
        }
        if (hostile) this.fight(dt); else this.follow(dt)
        break
      }
      case 'boarding': {
        const spot = this.seatFor(S)
        if (H.onFoot()) { this.endGlide(); this.mode = 'foot'; break }
        if (!S || !spot || S.speed > 2.5 || (S.plane && !S.grounded)) { this.endGlide(); this.mode = inPlane ? 'waiting' : 'toCar'; break }
        this.boardT += dt
        // (to where the clip in starts: beside the door, facing the side)
        const st = doorStand(this.hero, S.car, spot), me = this.hero.pos, d = Math.hypot(st.x - me.x, st.z - me.z)
        // (THE LAST STEPS walked by hand, as main.ts walks a co-op passenger to a door: where the clip starts lies
        //  inside the plane's own box — his body could never reach it, and shuffled there till he was seated from 2 m)
        if (this.glide) {
          const g = this.glide
          g.t += dt
          const k = smooth(g.t / g.T), x = g.x + (st.x - g.x) * k, z = g.z + (st.z - g.z) * k
          me.set(x, this.ground(x, z, me.y + 1), z)
          let dh = st.heading - g.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh))
          const face = Math.atan2(-(st.x - g.x), -(st.z - g.z))
          let df = face - g.h; df = Math.atan2(Math.sin(df), Math.cos(df))
          this.hero.heading = g.h + df * Math.min(1, g.t * 4) * (1 - smooth((k - 0.6) / 0.4)) + dh * smooth((k - 0.6) / 0.4)
          if (g.t >= g.T) { this.glide = null; this.climbIn(S, spot) }
          break
        }
        if (d < 2.5) {
          this.hero.steer = null
          this.hero.stage(me.x, me.y, me.z, this.hero.heading)
          this.hero.play('walk', { fade: 0.15 })
          this.glide = { x: me.x, z: me.z, h: this.hero.heading, t: 0, T: Math.max(0.5, d / 1.4) }
          break
        }
        // (held up by the door a long while — a strut, a wheel in his way: in at once, but only from that near)
        if (this.boardT > 20 && d < 4) { this.seatIn(S, spot); break }
        this.steerTo(st.x, st.z, d > 3 ? 4.6 : 1.4, dt)
        break
      }
      case 'climbing': {
        const m = this.move
        if (!m || m.done) { this.move = null; this.mode = 'passenger'; break }
        // (you got out, or drove off, as he climbed: he steps back down)
        if (H.onFoot() || !S || S.speed > 2.5 || S.id !== this.aboard?.key) { this.outOfYours(); break }
        m.step()
        break
      }
      case 'chute': break
      case 'passenger': {
        if (H.onFoot()) { this.alight(); break }
        if (!S) { this.outOfYours(); this.mode = 'toCar'; break }
        // (your car swapped in the garage: sat again in the new one)
        if (S.id !== this.aboard?.key) { const spot = this.seatFor(S); if (spot) this.seatIn(S, spot); else { this.outOfYours(); this.mode = 'toCar' } }
        break
      }
      case 'alighting': {
        const m = this.move
        if (!m || m.done) { this.move = null; if (this.mode === 'alighting') this.mode = 'foot'; break }
        m.step()
        break
      }
      case 'waiting': {
        // (you flew off without him: he stands where he was; back on foot, he comes to you; the plane down and
        //  stopped near him, he gets in)
        if (H.onFoot() || !inPlane) { this.mode = 'foot'; break }
        if (!hostile && S && this.canBoard(S)) { this.board(); break }
        this.go(0, 0, 0)
        break
      }
      case 'toCar': {
        if (H.onFoot()) { this.mode = 'foot'; break }
        if (inPlane) { this.mode = 'foot'; break }
        if (!hostile && S && !H.riding() && this.canBoard(S)) { this.board(); break }
        // (HIS CAR IS DEAD — its engine gone, or burnt out: he comes after you on foot; once you are well away from
        //  the wreck, or 12 s on, another is brought him — out of sight)
        if (this.carOn && this.car.damage?.dead) {
          this.wreckT += dt
          if (you.distanceTo(this.carP) < 55 && this.wreckT < 12) { this.steerTo(you.x, you.z, 4.6, dt, 2.5); break }
          this.bringCar()
        }
        // (his own car within 80 m: he goes to it — a car is never moved under the camera's eye)
        if (!this.carOn || this.carP.distanceTo(this.hero.pos) > 80) this.bringCar()
        const ds = this.car.driverSeat
        if (!ds) break
        // (to where the door's clip begins — in by it, as you get in: SeatMove; no clip: by the door, in at once)
        const own = this.hero.has('car_enter') ? this.ownSeat() : null
        if (own) { const st = doorStand(this.hero, own.car, own.spot); this.v.set(st.x, 0, st.z) }
        else this.v.copy(ds.door).applyQuaternion(this.carQ).add(this.carP)
        const d = Math.hypot(this.v.x - this.hero.pos.x, this.v.z - this.hero.pos.z)
        if (d < (own ? 0.45 : 0.9) || (own && d < 1.5 && this.boardT > 6)) {
          if (own) {
            this.endGlide()
            this.mode = 'carIn'
            this.doorT = 0
            this.move = new SeatMove(this.hero, own.car, own.spot, 'enter', (x, z, y) => this.ground(x, z, y), () => { if (this.mode === 'carIn') this.intoCar() })
          } else this.intoCar()
          break
        }
        // (held up short of it a while — a wheel, a strut: counted, then in from that near)
        if (d < 1.5) this.boardT += dt; else this.boardT = 0
        this.steerTo(this.v.x, this.v.z, d > 3 ? 4.6 : 1.4, dt)
        break
      }
      case 'carIn': case 'carOut': {
        // (in or out by his own door: the clip's own time — his car held where it stands; never more than 5 s: then
        //  done at once, wherever the clip had got to)
        const m = this.move
        this.doorT += dt
        if (m && !m.done && this.doorT > 5) { m.cancel(); this.move = null; if (this.mode === 'carOut') this.leaveCar(); else this.intoCar(); break }
        if (!m || m.done) { this.move = null; if (this.mode === 'carIn') this.intoCar(); else if (this.mode === 'carOut') this.mode = 'foot'; break }
        this.carSpeed = 0
        m.step()
        break
      }
      case 'car': {
        // (his car's way is made in the physics' own steps — `fixed`)
        // (his engine has died under him: out he gets)
        if (this.car.damage?.dead && this.carSpeed < 0.5) { this.leaveCar(true); break }
        // (you got out and he's pulled up: he gets out)
        // (… or stopped where a knock left him, your way not taken again yet — he sat in it for good: compram.mjs)
        if (this.joinK >= 1) this.fromKnock = false
        if (H.onFoot() && this.carSpeed < 0.5 && (this.joinK >= 1 || (this.fromKnock && this.knockT <= 0 && (!this.sim || Math.abs(this.sim.speed) < 0.5)))) { this.leaveCar(true); break }
        // (you in the plane, stopped on the ground near him: he pulls up, gets out and comes to its door)
        if (inPlane && !hostile && S && this.carSpeed < 0.5) { this.leaveCar(); if (this.canBoard(S)) this.board(); else this.mode = 'waiting' }
        break
      }
    }
    this.poseCar(dt)
  }

  /** On foot beside you: his spot on your right, walked to at the pace the gap asks. */
  private follow(dt: number): void {
    const H = this.host, you = H.pos(), me = this.hero.pos
    const dYou = Math.hypot(you.x - me.x, you.z - me.z)
    if (dYou > RANGE || Math.abs(you.y - me.y) > 25) { this.catchUp(); return }
    // (beside you on your right, half a step back — in the chase camera's view, as a friend walks)
    const spot = this.behind(0.8, 1.9)
    const d = Math.hypot(spot.x - me.x, spot.z - me.z)
    // (hysteresis: off when he's 2.5 m from his spot, still within 1 m)
    if (!this.moving && d > 2.5) this.moving = true
    else if (this.moving && d < 1) this.moving = false
    if (!this.moving) { this.go(you.x - me.x, you.z - me.z, 0); this.stuckT = 0; return }
    const yours = H.speed()
    const pace = dYou > 14 ? 7.6 : dYou > 6 ? Math.max(4.6, yours) : Math.max(1.7, Math.min(4.6, yours + 0.3))
    this.steerTo(spot.x, spot.z, pace, dt)
  }

  /** Walk toward (x, z) at `pace`. Held up by something (your parked car, a rock, a wall — 2026-12-03: he walked
   *  into the jeep between him and the plane and was PUT at its door, in view): he steps round it — to one side, then
   *  the other, longer each time —; put there only when neither where he is nor where he's going is in view. */
  private steerTo(x: number, z: number, pace: number, dt: number, short = 0): void {
    const me = this.hero.pos
    let dx = x - me.x, dz = z - me.z
    if (this.detourT > 0) {
      this.detourT -= dt
      // (sideways — square to the way he wants, a little forward)
      const l = Math.hypot(dx, dz) || 1, sd = this.detourSide
      const ux = dx / l, uz = dz / l
      dx = -uz * sd + ux * 0.35; dz = ux * sd + uz * 0.35
      pace = Math.max(pace, 3.2)
    }
    this.go(dx, dz, pace)
    if (this.hero.state === 'move' && this.real < 0.4 && pace > 1) this.stuckT += dt
    else { this.stuckT = Math.max(0, this.stuckT - dt); if (this.real > 1.5 && this.detourT <= 0) this.detours = Math.max(0, this.detours - dt * 0.3) }
    if (this.stuckT < 0.7) return
    this.stuckT = 0
    // (the tries: right 1 s, left 1.6 s, right 2.2 s … — the side flipped each time)
    this.detours++
    // (after you on foot and out of view: two tries, then he comes up — not the 19 s of all six)
    const tries = this.mode === 'foot' && !this.seen(me.x, me.y + 1, me.z, 1.2) ? 2 : 6
    if (this.detours <= tries) { this.detourSide = Math.round(this.detours) % 2 ? 1 : -1; this.detourT = 0.4 + this.detours * 0.6; return }
    // (still held: put there — `short` m short of it, on his side, never onto you — but only out of sight)
    const d = Math.hypot(x - me.x, z - me.z) || 1, k = Math.max(0, 1 - short / d)
    const tx = me.x + (x - me.x) * k, tz = me.z + (z - me.z) * k
    if (this.seen(me.x, me.y + 1, me.z, 1.2)) { this.detours = 3; return }
    // (on foot after you, out of view where he is but his spot beside you in it — always, as you walk on: he comes up
    //  where you can't see him, as he did before 2026-12-03 — companion.mjs: he stood held for good)
    if (this.seen(tx, this.ground(tx, tz) + 1, tz, 1.2)) { if (this.mode === 'foot') { this.detours = 0; this.catchUp() } else this.detours = 3; return }
    this.detours = 0
    this.standAt(tx, tz, Math.atan2(-(x - me.x), -(z - me.z)))
  }
  /** the last steps to a door, walked by hand: from (x, z, h), t of T s */
  private glide: { x: number; z: number; h: number; t: number; T: number } | null = null
  private detourT = 0
  private detourSide = 1
  private detours = 0

  /** His car along your way: a gap behind you (more the faster you go), never closer than 10 m to you. */
  private drive(dt: number): void {
    const H = this.host, n = this.ss.length
    if (!n) return
    const you = H.pos(), yours = H.speed(), hostile = this.kind === 'enemy'
    // (the enemy, you on foot: he drives AT you)
    if (hostile && H.onFoot()) { this.runDown(dt); this.offWay = true; return }
    // (back onto your way from wherever that took him: from where his car IS — eased across to the way's nearest
    //  point, as when he first got in. He was put back where he had left the way: a jump of as far as he had strayed)
    if (this.offWay) {
      this.offWay = false
      let best = Infinity, bi = 0
      for (let i = 0; i < n; i++) { const d = Math.hypot(this.xs[i] - this.carP.x, this.zs[i] - this.carP.z); if (d < best) { best = d; bi = i } }
      this.arc = this.ss[bi]
      this.joinFrom.copy(this.carP); this.joinYaw = this.carYaw; this.joinK = 0
    }
    // (your way's end: its last point and on to where you are now — up to a metre past it)
    const end = this.ss[n - 1] + Math.hypot(you.x - this.xs[n - 1], you.z - this.zs[n - 1])
    // (HIS PLACE ALONG YOUR WAY IS WHERE HIS CAR IS: held at your car, the place ran on without the car — up to 1.8 m
    //  ahead of it, measured — and the step anything gave, the car was put there: 100 m/s of it, into you. Each step
    //  the place is taken again from the car: the point of your way abreast of it)
    if (this.joinK >= 1) {
      const q0 = this.along(this.arc, this.vp), ta = this.along(this.arc - 1, this.va), tb = this.along(this.arc + 1, this.vb)
      const tl = Math.hypot(tb.x - ta.x, tb.z - ta.z)
      if (tl > 0.2) this.arc -= ((q0.x - this.carP.x) * (tb.x - ta.x) + (q0.z - this.carP.z) * (tb.z - ta.z)) / tl
    }
    this.ramCool = Math.max(0, this.ramCool - dt)
    // (how near his car's root comes to yours along your way, bumper on bumper: his front, your half length. Only to
    //  know how far off he is — what STOPS him is his car's own nose meeting your car's own body: `reach`)
    const yb = H.box(), hb = this.car.box
    const front = hb ? hb.h.z - hb.c.z : this.car.half.z
    const contact = front + yb.hz + 0.05
    const off = end - contact - this.arc
    const gap = hostile ? contact : Math.max(12, Math.min(40, 10 + yours * 0.9))
    const target = end - gap
    // (far behind — he lost you: back on your way out of sight, near the gap)
    if (target - this.arc > 400 && !this.holdCar) {
      // (put on your way out of sight: 30 m short of his place, else 60, 90 … — a car never appears in view)
      for (let back = 30; back <= 150; back += 30) {
        const q = this.along(target - back, this.vp)
        if (this.seen(q.x, this.ground(q.x, q.z) + 1, q.z, 3.5)) continue
        this.arc = target - back; this.joinK = 1; this.prevP.set(NaN, 0, 0)
        break
      }
    }
    const near = !hostile && Math.hypot(you.x - this.carP.x, you.z - this.carP.z) < 10
    // (the way his car points, and how fast YOU go along it)
    const fx = -Math.sin(this.carYaw), fz = -Math.cos(this.carYaw), yv = H.vel(), alongYou = yv.x * fx + yv.z * fz
    // THE ENEMY'S RUN AT YOU (2026-11-21, the user: "when it hits me it goes back like it bounced off a balloon" — he
    // was sent back to a 16 m gap the instant he had hit). Three parts now: the CHARGE — flat out, your speed and
    // 9 m/s more, till his nose is on you —; the blow, and for a second and a half he keeps his weight ON you,
    // pushing; then he lets you go — easing off behind you if you drive on; only if you stand does he back away, on
    // his own wheels, to take another run.
    let want0: number
    if (!hostile) want0 = near ? 0 : Math.max(0, Math.min(Math.min(60, yours + 10), (target - this.arc) * 0.8))
    // (your car OFF ITS WHEELS — tipped, on its side, in the air: he does not drive into that; he waits a few metres
    //  off till it stands)
    else if (this.yourTilt() < 0.75) { want0 = off < 6 ? (off < 3 ? -2.5 : 0) : Math.min(CAR_MAX, yours); this.pushT = 0; this.ramCool = Math.max(this.ramCool, 1.2) }
    else if (this.pushT > 0) { this.pushT -= dt; want0 = Math.max(0, alongYou + 1.6) }
    else if (this.ramCool > 0) want0 = off < 7 ? (yours < 2.5 ? -3.2 : Math.max(0, yours - 3)) : Math.min(CAR_MAX, yours)
    else want0 = Math.min(CAR_MAX, yours + 5)
    // (you in the plane: he pulls up and waits — the way on is the sky's)
    if (this.holdCar) want0 = 0
    // (DAMAGE: a hurt car is slower — its engine's power left, every wheel bent, flat or gone; a dead one rolls to a stop)
    const fit = this.car.damage ? this.car.damage.drive : 1
    const want = fit <= 0 ? 0 : want0 < 0 ? want0 : Math.min(want0, CAR_MAX * fit)
    // (his car's pace eased: up at 6 m/s² — the enemy's 8 — down at 9)
    this.carSpeed += Math.max(-9 * dt, Math.min((hostile ? 8 : 6) * dt, want - this.carSpeed))
    // (a backstop only — his nose never past your middle; where he stops at your car is `reach`'s to say)
    const arc0 = this.arc
    this.arcStart = arc0
    this.arc = Math.min(hostile ? end - front - 0.5 : target + 2, this.arc + this.carSpeed * dt)
    // his heading: along your way, 2 m either side of him
    const a = this.along(this.arc - 2, this.va), b = this.along(this.arc + 2, this.vb), p = this.along(this.arc, this.vp)
    let yaw = Math.hypot(b.x - a.x, b.z - a.z) > 0.5 ? Math.atan2(-(b.x - a.x), -(b.z - a.z)) : this.carYaw
    // (joining your way from where he got in: eased across over its first metres)
    if (this.joinK < 1) {
      const dj = Math.hypot(p.x - this.joinFrom.x, p.z - this.joinFrom.z)
      this.joinK = Math.min(1, this.joinK + (Math.max(0, this.carSpeed) * dt) / Math.max(4, dj))
      const k = this.joinK * this.joinK * (3 - 2 * this.joinK)
      p.set(this.joinFrom.x + (p.x - this.joinFrom.x) * k, 0, this.joinFrom.z + (p.z - this.joinFrom.z) * k)
      yaw = this.joinYaw + Math.atan2(Math.sin(yaw - this.joinYaw), Math.cos(yaw - this.joinYaw)) * k
    }
    // (his turn this step — none while his nose is on your car: turning there swung it INTO yours, a hand's breadth
    //  at a time, and no step along his way was tried against that)
    const dy = this.onYou ? 0 : Math.atan2(Math.sin(yaw - this.carYaw), Math.cos(yaw - this.carYaw)) * Math.min(1, dt * 8)
    this.carYaw += dy
    // (… and the step is tried as he will stand after it: turned)
    this.castQ.setFromAxisAngle(UP, dy).multiply(this.carQ)
    // HIS CAR MEETS YOURS (2026-11-21, the user: "hit on the side, it does not touch my car's side … it must hit the
    // car, not an invisible outer layer"): he was stopped by a distance between the two cars' MIDDLES — your car
    // across his way, that left him a metre off its side — and what was solid of him was a box round his mirrors, his
    // bars and his spare wheel. Now this step's way is tried with his car's own NOSE (its tail, backing) against your
    // vehicle's own body: he goes as far as touching it, wherever on it that is, and no further.
    // (what is cut is the CLOSING part of the step — his way less yours: of two cars going on together, nothing)
    let mx = p.x - this.carP.x, mz = p.z - this.carP.z
    // (a step is never longer than his speed makes it — and a little: easing across to your way)
    { const ml = Math.hypot(mx, mz), most = Math.abs(this.carSpeed) * dt * 1.6 + 0.04; if (ml > most) { mx *= most / ml; mz *= most / ml; p.x = this.carP.x + mx; p.z = this.carP.z + mz } }
    const k = this.reach(mx, mz, dt), touch = k < 1, rel = this.rel
    this.onYou = touch
    if (touch) {
      const cut = 1 - k
      p.x -= rel.x * cut; p.z -= rel.z * cut
      // (STOPPED by your car, never moved by it: he does not give way before a car driven at him — the cut is of his
      //  own step, to nothing at the most. Then it is your car that runs into his, and that is a crash: both take it)
      if ((p.x - this.carP.x) * mx + (p.z - this.carP.z) * mz < 0) { p.x = this.carP.x; p.z = this.carP.z }
      this.arc = arc0 + (p.x - this.carP.x) * fx + (p.z - this.carP.z) * fz
    }
    this.carP.x = p.x
    this.carP.z = p.z
    this.tilt(dt)
    if (!touch) { this.leanT = 0; return }
    // (how fast he came onto you: his pace till this step, less yours along it)
    const closing = this.carSpeed - alongYou
    if (hostile && this.joinK >= 1 && this.ramCool <= 0 && closing > 1) {
      // THE RAM: two cars of a weight and a DEAD blow — nothing springs back: both go on at the speed between the
      // two. Yours is given its half of what he closed at (there, where he met it — its damage is put there, and his
      // car takes the same: main.ts), his loses his half; and he stays on you. (His car is not moved on with yours
      // in this step: yours takes a step or two to get going — its tyres, its brakes — and moved on ahead of that he
      // was 7 cm and more INTO it, measured, and the physics threw it. A hand's breadth opens between them for a
      // tenth of a second instead; then he is on it again, pushing.)
      this.ramAt.copy(this.hitAt)
      // (a car of the physics: the two cars' own meeting does it — given here too, it was twice)
      if (!this.sim) H.shove(fx, fz, Math.min(8, closing / 2), 0, this.hitAt, this.solid ? this.solid.body : null)
      H.jolt?.(Math.min(1, 0.25 + closing * 0.07), you.x, you.y + 0.6, you.z)
      this.carSpeed -= closing / 2
      this.pushT = 1.4
      this.ramCool = 3.4 + Math.random() * 1.5
      this.leanT = 0
      this.rams++
      this.rammedAt = performance.now() / 1000
      return // (the two now go at one speed: nothing more to take off his)
    }
    if (hostile && this.pushT > 0 && !this.sim) H.shove(fx, fz, 2.2 * dt, 0) // (his weight on you: pushed along, 2.2 m/s²)
    // (on you with no blow in it — he came up as you slowed, or still easing across to your way: a third of a second
    //  of that and he lets go, to take a run at you)
    if (hostile && this.pushT <= 0 && this.ramCool <= 0) { if ((this.leanT += dt) > 0.35) { this.leanT = 0; this.ramCool = 2.2 + Math.random() * 1.2 } } else this.leanT = 0
    // (against your car he goes no faster than it does)
    if (this.carSpeed > alongYou + 0.8) this.carSpeed = Math.max(0, alongYou + 0.8)
  }
  /** Where his car met yours at his last ram (the world's). */
  readonly ramAt = new GFX.Vector3()
  /** How upright your car stands (1: on its wheels … 0: on its side; under 0: on its roof); the bike: 1. */
  private yourTilt(): number {
    const c = this.host.riding() ? null : this.host.car()
    if (!c) return 1
    const q = c.root.quaternion
    return 1 - 2 * (q.x * q.x + q.z * q.z)
  }
  private pushT = 0
  private leanT = 0
  private onYou = false
  private readonly castQ = new GFX.Quaternion()
  private readonly hitAt = new GFX.Vector3()
  private readonly rel = { x: 0, y: 0, z: 0 }
  private meshOf = -1
  private hasHulls = false
  /** His car's nose and tail (its own shape's front and back 0.6 m, wrapped — car space): what is tried against
   *  your vehicle. */
  private nose: RAPIER.Shape | null = null
  private tail: RAPIER.Shape | null = null
  /** How much of this step's way (mx, mz) his car can go before its NOSE — its tail, backing — meets your vehicle's
   *  own body, both as they stand in the physics now (1: all of it; `hitAt`: where they meet). One cast of a convex
   *  shape of 96 points against your car's inner solid pieces, and only in the steps the two could meet in. */
  private reach(mx: number, mz: number, dt: number): number {
    const yb = this.host.body(), sh = this.carSpeed >= 0 ? this.nose : this.tail
    if (!yb || !sh) return 1
    const you = this.host.pos()
    const v = yb.linvel(), rel = this.rel
    // (nothing to try while the two are too far apart to meet in this step: his reach to his nose or tail, your car's
    //  round, what the two close in the step, and half a metre)
    { const box = this.car.box, hb = this.host.box(), far = (box ? Math.max(box.h.z - box.c.z, box.h.z + box.c.z) : 2.5) + Math.hypot(hb.hx, hb.hz) + Math.hypot(mx - v.x * dt, mz - v.z * dt) + 0.5
      if (Math.hypot(you.x - this.carP.x, you.z - this.carP.z) > far) return 1 }
    rel.x = mx - v.x * dt; rel.z = mz - v.z * dt
    // (only a step that brings the two NEARER is tried: going apart, nothing holds him — and a cast that begins a
    //  hair off a hollow mesh is not asked which way out is)
    if (rel.x * rel.x + rel.z * rel.z < 1e-10 || rel.x * (you.x - this.carP.x) + rel.z * (you.z - this.carP.z) <= 0) return 1
    // (your vehicle's BODY: its exact mesh and its inner pieces — not its tyre guards: capsules a hand and more
    //  wider than the wheels, which only the desert's slabs ever met; his nose stopped on those, 0.4 m off your side)
    // (… its INNER SOLID PIECES where it has them — a few dozen convex ones, 2–4 cm inside its panels: he is stopped
    //  that much short of them, at the panel. Against its exact mesh — a hundred thousand triangles — one try took
    //  2.7 ms, every step he was near: measured.)
    const yh = yb.handle, ST = this.physics.pw.R.ShapeType
    if (this.meshOf !== yh) { this.meshOf = yh; this.hasHulls = false; for (let i = 0, n = yb.numColliders(); i < n; i++) if (yb.collider(i).shapeType() === ST.ConvexPolyhedron) this.hasHulls = true }
    const only = this.hasHulls
    const hit = this.physics.pw.world.castShape(this.carP, this.castQ, rel, sh, only ? SKIN + INSET : SKIN, 1, true, undefined, undefined, undefined, this.solid ? this.solid.body : undefined, (c) => c.parent()?.handle === yh && (only ? c.shapeType() === ST.ConvexPolyhedron : c.shapeType() !== ST.Capsule))
    if (!hit) return 1
    this.hitAt.set(hit.witness1.x, hit.witness1.y, hit.witness1.z)
    return Math.max(0, Math.min(1, hit.time_of_impact))
  }
  /** (the harness) how many times he has rammed you. */
  rams = 0
  /** His car has left your way (he drove at you on foot): it joins it again from where it is. */
  private offWay = false

  /** THE ENEMY IN HIS CAR, YOU ON FOOT: he drives at you (within 45 m, for 9 s at most); hits you — you go down — and
   *  pulls up (then gets out and fights). */
  private runDown(dt: number): void {
    const H = this.host, you = H.pos(), yh = H.you()
    const dx = you.x - this.carP.x, dz = you.z - this.carP.z, d = Math.hypot(dx, dz)
    this.joinK = 1
    this.downT += dt
    const fx = -Math.sin(this.carYaw), fz = -Math.cos(this.carYaw)
    const free = yh.state === 'move' || yh.state === 'land'
    let turn = 0
    if (d > 45 || yh.isDown || this.downT > 9 || this.ranDown || !free) this.carSpeed += Math.max(-12 * dt, Math.min(0, -this.carSpeed))
    else {
      const dy = Math.atan2(Math.sin(Math.atan2(-dx, -dz) - this.carYaw), Math.cos(Math.atan2(-dx, -dz) - this.carYaw))
      turn = clamp(dy, -1.6 * dt, 1.6 * dt)
      this.carYaw += turn
      const fit = this.car.damage ? this.car.damage.drive : 1
      const want = (Math.abs(dy) > 1 ? 4 : Math.min(13, 4 + d * 0.6)) * Math.min(1, fit * 1.5)
      this.carSpeed += clamp(want - this.carSpeed, -9 * dt, 6 * dt)
      // (his bumper ON you — your body 0.3 m round — not a stride off it)
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx), hb = this.car.box, nose = hb ? hb.h.z - hb.c.z : this.car.half.z
      if (this.carSpeed > 3 && ahead > 0 && ahead < nose + 0.35 && side < this.car.half.x + 0.25) {
        this.yours = Math.max(0, this.yours - 45)
        this.sinceHit = 0
        yh.shift(fx * 0.8, 0, fz * 0.8)
        H.jolt?.(1, you.x, you.y + 0.8, you.z)
        if (yh.knockdown(1.6, () => { if (this.yours <= 0) this.yours = 100 })) H.toast('Run down')
        this.ranDown = true
      }
    }
    // HIS WAY TRIED AGAINST WHAT STANDS IN IT (NEXT_damage §2.4: he drove through your parked car — a held car is a
    // kinematic thing, as his is, and two of those pass through each other — and through trees, rocks and walls): his
    // nose (his tail, backing) cast along the step, turned as he will stand after it. Met: there he stops — a blow
    // to his car and to what he met, by how fast he came —, and the run is over: he gets out and comes on foot.
    let mx = -Math.sin(this.carYaw) * this.carSpeed * dt, mz = -Math.cos(this.carYaw) * this.carSpeed * dt
    this.castQ.setFromAxisAngle(UP, turn).multiply(this.carQ)
    let k = this.blocked(mx, mz)
    // (the turn alone swung his nose into it: not turned)
    if (k === 0 && turn !== 0) { this.carYaw -= turn; this.castQ.copy(this.carQ); k = this.blocked(mx = -Math.sin(this.carYaw) * this.carSpeed * dt, mz = -Math.cos(this.carYaw) * this.carSpeed * dt) }
    if (k < 1) {
      mx *= k; mz *= k
      const v = Math.abs(this.carSpeed), sg = this.carSpeed >= 0 ? 1 : -1, other = this.blockedBy
      if (v > 2) {
        // (a body that can move — your parked car — takes half of it, a dead blow, and his car its half through your
        //  car's own crash: main.ts; what can't move takes all of it, his car the lot)
        if (other && (other.isDynamic() || other.isKinematic()) && this.host.knock) { this.rammedAt = performance.now() / 1000; this.host.knock(other, fx * sg, fz * sg, v / 2, this.hitAt, this.solid ? this.solid.body : null) }
        else this.carBlow(this.hitAt.x, this.hitAt.y, this.hitAt.z, -fx * sg, 0, -fz * sg, v)
        this.ranDown = true
      }
      this.carSpeed = 0
      // (held up there, pressing on, a second: he gives up the run)
      if ((this.blockT += dt) > 1.2) this.ranDown = true
    } else this.blockT = 0
    this.carP.x += mx
    this.carP.z += mz
    this.tilt(dt)
  }
  private blockT = 0
  private blockedBy: RAPIER.RigidBody | null = null
  /** How much of this step's way (mx, mz) his car can go before its nose (its tail, backing) — turned as `castQ` — meets
   *  anything solid: your parked car's inner pieces, a tree, a rock, a wall, a prop (not the land, not you — the run is
   *  for that —, nothing that is only ground: the roads' ribbons, the bridges' decks; not a wheel's guard). 1: all of
   *  it; `hitAt` / `blockedBy`: where, what. */
  private blocked(mx: number, mz: number): number {
    const sh = this.carSpeed >= 0 ? this.nose : this.tail
    this.blockedBy = null
    if (!sh || mx * mx + mz * mz < 1e-10) return 1
    const pw = this.physics.pw, ST = pw.R.ShapeType, me = this.host.you().rigid as RAPIER.RigidBody | null | undefined
    const hit = pw.world.castShape(this.carP, this.castQ, { x: mx, y: 0, z: mz }, sh, SKIN + INSET, 1, true, pw.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.solid ? this.solid.body : undefined, (c) => {
      const t = c.shapeType(), p = c.parent()
      if (t === ST.HeightField || t === ST.Capsule || (me && p?.handle === me.handle)) return false
      // (ground: a static trimesh or a ground box — the StaticMesh group — but a rock's hull; a car's exact mesh: its
      //  inner pieces are what's met, as `reach` has it)
      if (((c.collisionGroups() >>> 16) & Groups.StaticMesh) && t !== ST.ConvexPolyhedron) return false
      if (t === ST.TriMesh && p && !p.isFixed()) return false
      return true
    })
    if (!hit) return 1
    this.hitAt.set(hit.witness1.x, hit.witness1.y, hit.witness1.z)
    this.blockedBy = hit.collider.parent()
    return Math.max(0, Math.min(1, hit.time_of_impact))
  }

  // ------------------------------------------------------------------------------------------------ the enemy on foot
  /** FRIEND or ENEMY (the setting, taken at once): his name and colours; the enemy's fight clips loaded (his and
   *  yours — fight.glb, the first time), out of your car if he rode in it. */
  setKind(kind: CompanionKind): void {
    this.kind = kind
    const L = this.look, you = this.host.you()
    this.tag.style.setProperty('--c', L.colour)
    this.nameEl.textContent = L.name
    this.hero.tint(L.jacket)
    if (this.car.id) void this.car.setCar(this.car.id, L.paint)
    this.blows.length = 0
    this.hp = this.yours = 100
    this.hero.stance = you.stance = null
    this.bar.style.display = 'none'
    if (kind !== 'enemy' || !this.ready) return
    if (this.mode === 'passenger' || this.mode === 'climbing' || this.mode === 'alighting') this.outOfYours()
    if (this.mode === 'boarding' || this.mode === 'waiting' || (this.mode === 'foot' && !this.host.onFoot())) this.mode = 'toCar'
    this.grace = 3
    if (!this.fightReady && !this.fightLoading) {
      this.fightLoading = true
      void Promise.all([this.hero.loadClips(this.fightUrl), you.loadClips(this.fightUrl)]).then(() => { this.fightReady = true })
    }
  }

  /** THE ENEMY as something your weapons can hit (Weapons.ts): on foot — a bullet or a cut takes his strength, staggers
   *  him (the head, the body); none left: down, then up again with it back. */
  private readonly me: Target = {
    id: 'enemy',
    pos: new GFX.Vector3(),
    alive: () => this.kind === 'enemy' && this.mode !== 'car' && this.mode !== 'passenger' && this.hero.visible && !this.hero.isDown,
    hit: (damage: number, zone: Zone, weapon: string, dir: GFX.Vector3) => {
      const h = this.hero, H = this.host
      this.sinceHit = 0
      this.hp = Math.max(0, this.hp - damage)
      this.shotBy[weapon] = (this.shotBy[weapon] ?? 0) + 1
      this.plan.length = 0
      // (thrown the way it came: a bullet a little, the sniper's more)
      const along = dir.lengthSq() > 0.01
      if (along) { const k = weapon === 'sniper' ? 2.6 : 0.9; h.push(dir.x * k, dir.z * k) }
      if (this.hp <= 0) {
        // KILLED: he drops where he stands — back, shot from the front; onto his face, from behind — and lies
        // there; after a while he is back, from behind you (the fists only knock him down: he gets up from those)
        const front = !along || dir.x * -Math.sin(h.heading) + dir.z * -Math.cos(h.heading) < 0.2
        if (h.knockdown(4.5, () => { this.hp = 100; this.cool = 1; this.join() }, front ? 'die_back' : 'die_fwd', false)) H.toast('Enemy down')
        return
      }
      // (how he takes it: the head back, the leg from under him, folded over it — a heavy round staggers him)
      const clip: FightClip = zone === 'head' ? 'hit_head' : zone === 'limb' ? 'hit_leg' : damage > 40 ? 'stagger' : 'hit_body'
      h.strike(clip, { force: true })
      this.cool = Math.max(this.cool, 0.5)
    },
  }
  /** (the harness) what has hit him, by weapon. */
  readonly shotBy: Record<string, number> = {}
  targets(): Target[] {
    if (this.kind !== 'enemy' || !this.ready) return []
    this.me.pos.copy(this.hero.pos)
    return [this.me]
  }

  /** YOUR blow (J: a punch; U: a kick), on foot in the enemy's game: thrown his way if he's close. A RUN of them:
   *  pressed again once one has landed, the next is thrown straight out of it — jab, cross, hook, uppercut, a hook to
   *  the body; a low kick, a front kick, a roundhouse (a knee when he's right on you). Left a moment, the run starts again. */
  attack(what: 'punch' | 'kick'): void {
    if (this.kind !== 'enemy' || !this.fightReady || !this.host.onFoot()) return
    const yh = this.host.you(), now = performance.now()
    const last = this.yoursLast
    // (mid-blow: only once it has landed — the rest of it is cut short for the next)
    const chain = yh.striking && !!last && yh.playing === last && yh.clipTime >= yh.hitTime(last) + 0.03
    if (yh.striking && !chain) return
    if (now - this.yoursAt > 1100) this.punches = this.kicks = 0
    const dx = this.hero.pos.x - yh.pos.x, dz = this.hero.pos.z - yh.pos.z, d = Math.hypot(dx, dz)
    const clip: FightClip = what === 'kick' ? (d < 0.95 && this.kicks % 2 === 1 ? 'knee' : KICKS[this.kicks % KICKS.length]) : PUNCHES[this.punches % PUNCHES.length]
    if (!yh.strike(clip, { force: chain })) return
    if (what === 'kick') this.kicks++; else this.punches++
    this.yoursLast = clip
    this.yoursAt = now
    if (this.mode === 'foot' && d < 3) yh.heading = Math.atan2(-dx, -dz)
    // (a step into it: carried toward him as it's thrown — not if he's already on you)
    if (d > 1.0 && d < 2.6) yh.push((dx / d) * 1.6, (dz / d) * 1.6)
    this.blows.push({ by: 'you', t: yh.hitTime(clip), clip, seen: false })
  }
  private yoursLast: FightClip | null = null
  private yoursAt = 0
  /** The run he is throwing (what's still to come of it), and which way he circles (+1 / −1). */
  private readonly plan: FightClip[] = []
  private planLast: FightClip | null = null
  private circle = 1
  private circleT = 0

  /** He closes in on you; in reach he fights as a man does: CIRCLES you with his guard up and his eyes on you, throws
   *  a RUN of blows — each out of the last as it lands — and steps off; he SEES yours coming and now and then covers
   *  up, slips back or ducks under it. You down, he waits (and taunts). */
  private fight(dt: number): void {
    const H = this.host, you = H.pos(), me = this.hero.pos, yh = H.you(), h = this.hero
    const dx = you.x - me.x, dz = you.z - me.z, d = Math.hypot(dx, dz)
    // (he lost you: back in from behind you)
    if (d > 140 || Math.abs(you.y - me.y) > 30) { const at = this.behind(35, 8); this.standAt(at.x, at.z); return }
    const near = d < 7 && this.fightReady
    h.stance = yh.stance = near ? 'guard' : null
    // (never in each other: closer than 0.8 m he's eased back to it)
    if (d < 0.8 && !h.isDown && !yh.isDown) {
      const ux = d > 0.05 ? -dx / d : Math.sin(h.heading), uz = d > 0.05 ? -dz / d : Math.cos(h.heading), k = (0.8 - d) * Math.min(1, dt * 8)
      h.shift(ux * k, 0, uz * k)
    }
    const toYou = Math.atan2(-dx, -dz)
    const face = () => { this.go(dx, dz, 0); this.stuckT = 0 }
    if (h.isDown || (this.grace -= dt) > 0) { this.plan.length = 0; face(); return }
    if (h.striking) {
      face()
      // THE RUN: the next blow out of this one, once it has landed
      const last = this.planLast, next = this.plan[0]
      if (next && last && h.playing === last && h.clipTime >= h.hitTime(last) + 0.04 && d < REACH + 0.5 && !yh.isDown) {
        this.plan.shift()
        if (h.strike(next, { force: true })) { this.planLast = next; this.blows.push({ by: 'him', t: h.hitTime(next), clip: next, seen: true }) }
      }
      return
    }
    if (d > REACH + 0.25) { this.plan.length = 0; this.steerTo(you.x, you.z, d > 14 ? 7.4 : d > 3.5 ? 5.4 : 2.4, dt, 2); return }
    if (!this.fightReady) { face(); return }
    // (you're down: he stands over you — a taunt now and then)
    if (yh.isDown) { face(); if ((this.cool -= dt) <= 0) { h.strike('taunt'); this.cool = 2.5 + Math.random() * 2 } return }
    // YOUR BLOW COMING (seen a fifth of a second out): one in three he does something about — covers up (the most),
    // slips back, ducks under one at his head
    for (const b of this.blows) {
      if (b.by !== 'you' || b.seen || b.t > 0.24) continue
      b.seen = true
      const r = Math.random(), B = BLOW[b.clip]
      if (r < 0.2) h.strike('block')
      else if (r < 0.29 && !B?.kick) h.strike('dodge')
      else if (r < 0.36 && B?.head) h.strike('duck')
      if (h.striking) { this.cool = Math.max(this.cool, 0.25); return }
    }
    if ((this.cool -= dt) > 0) {
      // BETWEEN RUNS he circles: sideways round you at a walk, facing you, kept at arm's length (the way changed now and then)
      if ((this.circleT -= dt) <= 0) { this.circleT = 1.2 + Math.random() * 2.2; if (Math.random() < 0.45) this.circle = -this.circle }
      const ux = dx / Math.max(d, 1e-3), uz = dz / Math.max(d, 1e-3), out = (d - REACH) * 1.6
      this.go(-uz * this.circle + ux * out, ux * this.circle + uz * out, 1.25, toYou)
      this.stuckT = 0
      return
    }
    face()
    // A RUN: one of his, by the reach (right on you: the knee)
    const run = d < 0.9 && Math.random() < 0.35 ? ['knee' as FightClip] : RUNS[Math.floor(Math.random() * RUNS.length)]
    if (h.strike(run[0])) {
      this.plan.length = 0
      for (let i = 1; i < run.length; i++) this.plan.push(run[i])
      this.planLast = run[0]
      this.blows.push({ by: 'him', t: h.hitTime(run[0]), clip: run[0], seen: true })
      this.cool = 0.55 + Math.random() * 1.1
    }
  }

  /** The blows in the air: each lands at its moment — if it's still being thrown (he wasn't hit first), the other is in
   *  reach and in front, and didn't cover up, slip back or duck in time. A hit is TAKEN as that blow is (BLOW): the
   *  two held on it for a moment, he's thrown back, the view jolts; strength gone: down. */
  private blowsStep(dt: number): void {
    const H = this.host, yh = H.you()
    for (let i = this.blows.length - 1; i >= 0; i--) {
      const b = this.blows[i]
      if ((b.t -= dt) > 0) continue
      this.blows.splice(i, 1)
      const A = b.by === 'him' ? this.hero : yh, V = b.by === 'him' ? yh : this.hero
      if (A.playing !== b.clip || !A.striking || V.isDown || this.mode !== 'foot' || !H.onFoot() || (V.state !== 'move' && V.state !== 'land')) continue
      const dx = V.pos.x - A.pos.x, dz = V.pos.z - A.pos.z, d = Math.hypot(dx, dz), B = BLOW[b.clip] ?? BLOW.jab
      if (d > (B.kick ? 1.85 : 1.55) || Math.abs(V.pos.y - A.pos.y) > 1.2) continue
      // (in front of him: within 65° of the way he faces)
      if ((dx * -Math.sin(A.heading) + dz * -Math.cos(A.heading)) / Math.max(d, 1e-3) < 0.42) continue
      const ux = dx / Math.max(d, 0.2), uz = dz / Math.max(d, 0.2), hy = V.pos.y + (B.react === 'hit_leg' ? 0.6 : B.head ? 1.6 : 1.15)
      // (out of its way: slipped back from a punch, under one at the head)
      const def = V.playing
      if ((def === 'dodge' && !B.kick) || (def === 'duck' && B.head)) continue
      this.sinceHit = 0
      // COVERED UP: taken on the arms — a fifth of it, knocked back into his guard
      if (def === 'block' || def === 'block_hit') {
        V.strike('block_hit', { force: true })
        V.push(ux * B.push * 0.5, uz * B.push * 0.5)
        A.hitStop(B.stop * 0.6); V.hitStop(B.stop * 0.6)
        H.jolt?.(B.jolt * 0.35, V.pos.x - ux * 0.3, hy, V.pos.z - uz * 0.3)
        if (b.by === 'you') { this.hp = Math.max(1, this.hp - (DMG[b.clip] ?? 10) * 0.2); this.cool = Math.max(this.cool, 0.35) }
        else this.yours = Math.max(1, this.yours - (DMG[b.clip] ?? 10) * 0.2)
        continue
      }
      this.landed[b.by]++
      A.hitStop(B.stop); V.hitStop(B.stop * 1.25)
      V.push(ux * B.push, uz * B.push)
      // (the view: yours taken shakes it hard, yours landed a little; the dust knocked out of him where it lands)
      H.jolt?.(b.by === 'him' ? Math.min(1, B.jolt * 1.5) : B.jolt * 0.75, V.pos.x - ux * 0.3, hy, V.pos.z - uz * 0.3)
      const left = b.by === 'you' ? (this.hp = Math.max(0, this.hp - (DMG[b.clip] ?? 10))) : (this.yours = Math.max(0, this.yours - (DMG[b.clip] ?? 10)))
      if (left <= 0) {
        if (b.by === 'you') { this.plan.length = 0; if (this.hero.knockdown(1.8, () => { this.hp = 100; this.cool = 0.8 })) H.toast('Enemy down') }
        else if (yh.knockdown(1.2, () => { this.yours = 100 })) H.toast('You went down')
        continue
      }
      // (a heavy one on a man already hurt: staggered)
      V.strike(B.heavy && left < 55 && Math.random() < 0.45 ? 'stagger' : B.react, { force: true })
      if (b.by === 'you') { this.plan.length = 0; this.cool = Math.max(this.cool, 0.45) }
    }
  }
  /** (the harness) the blows that landed. */
  readonly landed = { him: 0, you: 0 }

  /** His car drawn where it is — between the physics' last two steps, as yours is — and solid there. */
  private poseCar(dt: number): void {
    const on = this.carOn
    this.car.root.userData.on = on
    if (!on) { this.unsolid(); return }
    let P = this.carP, Q = this.carQ
    if (this.sim) {
      // (a car of the physics: between its last step's start — carP — and where the step left it, as yours is drawn)
      const b = this.sim.body, t = b.translation(), r = b.rotation(), al = this.physics.pw.alpha
      this.physQ.set(r.x, r.y, r.z, r.w)
      if (P.distanceToSquared(this.drawP.set(t.x, t.y, t.z)) < 25) { P = this.drawP.lerpVectors(this.carP, this.drawP, al); Q = this.drawQ.slerpQuaternions(this.carQ, this.physQ, al) }
      else { P = this.drawP; Q = this.drawQ.copy(this.physQ) }
      const v = b.linvel()
      this.carVel.set(v.x, v.y, v.z)
      this.car.pose([P.x, P.y, P.z], [Q.x, Q.y, Q.z, Q.w], this.sim.speed, dt)
    } else {
    if ((this.mode === 'car' || this.towT > 0) && !Number.isNaN(this.prevP.x) && this.prevP.distanceToSquared(P) < 25) {
      const al = this.physics.pw.alpha
      P = this.drawP.lerpVectors(this.prevP, this.carP, al); Q = this.drawQ.slerpQuaternions(this.prevQ, this.carQ, al)
    }
    this.car.pose([P.x, P.y, P.z], [Q.x, Q.y, Q.z, Q.w], this.mode === 'car' ? this.carSpeed : 0, dt)
    { const sp = this.mode === 'car' ? this.carSpeed : 0; this.carVel.set(-Math.sin(this.carYaw) * sp, 0, -Math.cos(this.carYaw) * sp) }
    }
    // (the driver: he's seen in it)
    const s = this.car.driverSeat
    if (this.mode === 'car' && s && !this.hero.seated) this.hero.sitIn(this.car.root, s.hips, () => null)
    const shape = this.car.shape
    if (!shape) return
    const pw = this.physics.pw, R = pw.R, key = `car:${this.car.id}`
    // (a car of the physics while your car meets it, else as before; the A/B: ?compcar=old)
    const phys = this.wantSim(dt)
    // (his driving's again: from where it is, at the pace it has)
    if (this.sim && !phys && this.mode === 'car') { this.carSpeed = Math.max(0, this.sim.speed); this.offWay = true; this.fromKnock = true }
    if (this.solid && (this.solid.key !== key || (!COMP_KEEP && !!this.sim !== phys))) this.unsolid()
    // (ONE FOR THE OTHER, each kept for its next turn — out of the world's stepping, where nothing meets it: made
    //  again each meeting, his solid's triangle mesh and his sim's were a hitch before the blow and one after it)
    if (COMP_KEEP && this.solid && !this.sim && phys) {
      this.solid.body.setEnabled(false); this.kin = this.solid; this.solid = null
      this.makeSim(key)
    } else if (COMP_KEEP && this.sim && !phys) {
      this.sim.body.setEnabled(false); this.kept = { sim: this.sim, key }; this.sim = null; this.solid = null
      this.lastP.set(NaN, 0, 0); this.vExp.on = false; this.knockT = 0
      const k = this.kin
      this.kin = null
      if (k && k.key === key) {
        const C = this.carP, Cq = this.carQ
        k.body.setEnabled(true)
        k.body.setTranslation({ x: C.x, y: C.y, z: C.z }, true); k.body.setRotation({ x: Cq.x, y: Cq.y, z: Cq.z, w: Cq.w }, true)
        this.solid = k
      } else if (k) pw.world.removeRigidBody(k.body)
    } else if (!this.solid && phys) {
      this.makeSim(key)
      if (!this.nose) this.wraps(shape)
    }
    if (COMP_KEEP) this.warm(key, dt)
    if (!this.solid) {
      // WHAT IS SOLID OF HIS CAR: ITS OWN SHAPE (it was the box round everything on it — its mirrors, its bars, its
      // spare wheel: an invisible layer a hand or two off its panels). The exact body as a triangle mesh — your car's
      // inner hulls, a walker, a bullet meet it — and its own inner solid, which your car's exact mesh meets (two
      // triangle meshes do not meet each other): metal on metal either way, to a couple of centimetres.
      const C = this.carP, Cq = this.carQ
      const body = pw.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(C.x, C.y, C.z).setRotation({ x: Cq.x, y: Cq.y, z: Cq.z, w: Cq.w }))
      for (const d of carSolid(R, shape)) pw.world.createCollider(d, body)
      // (its nose and its tail — the front and the back 0.6 m of it, wrapped: what `reach` tries against your car)
      // (… of 96 points each: the furthest of that end of the mesh along 96 ways round — its wrap to a centimetre or
      //  two, and never outside it. Wrapped whole — thousands of points — one try of it against your car's mesh took
      //  3.5 ms, every physics step he was near: measured.)
      const wrap = (keep: (z: number) => boolean): RAPIER.Shape | null => {
        const m = shape.mesh, N = 96, best = new Float64Array(N).fill(-Infinity), at = new Int32Array(N).fill(-1), dir = new Float64Array(N * 3)
        for (let k = 0; k < N; k++) { const y = 1 - (2 * (k + 0.5)) / N, r = Math.sqrt(1 - y * y), a = k * 2.399963; dir[k * 3] = Math.cos(a) * r; dir[k * 3 + 1] = y; dir[k * 3 + 2] = Math.sin(a) * r }
        for (let i = 0; i < m.length; i += 3) {
          if (!keep(m[i + 2])) continue
          for (let k = 0; k < N; k++) { const d = m[i] * dir[k * 3] + m[i + 1] * dir[k * 3 + 1] + m[i + 2] * dir[k * 3 + 2]; if (d > best[k]) { best[k] = d; at[k] = i } }
        }
        const pts: number[] = []
        for (const i of new Set(at)) if (i >= 0) pts.push(m[i], m[i + 1], m[i + 2])
        return pts.length >= 12 ? (R.ColliderDesc.convexHull(new Float32Array(pts))?.shape ?? null) : null
      }
      this.nose = wrap((z) => z < shape.front + 0.6)
      this.tail = wrap((z) => z > shape.rear - 0.6)
      this.solid = { body, key }
    }
  }
  /** His car's nose and tail wrapped (for `reach`) — the sim's (the kinematic solid's are made with it, above) */
  private wraps(shape: NonNullable<RemoteCar['shape']>): void {
    const R = this.physics.pw.R
    const wrap = (keep: (z: number) => boolean): RAPIER.Shape | null => {
      const m = shape.mesh, N = 96, best = new Float64Array(N).fill(-Infinity), at = new Int32Array(N).fill(-1), dir = new Float64Array(N * 3)
      for (let k = 0; k < N; k++) { const y = 1 - (2 * (k + 0.5)) / N, r = Math.sqrt(1 - y * y), a = k * 2.399963; dir[k * 3] = Math.cos(a) * r; dir[k * 3 + 1] = y; dir[k * 3 + 2] = Math.sin(a) * r }
      for (let i = 0; i < m.length; i += 3) {
        if (!keep(m[i + 2])) continue
        for (let k = 0; k < N; k++) { const d = m[i] * dir[k * 3] + m[i + 1] * dir[k * 3 + 1] + m[i + 2] * dir[k * 3 + 2]; if (d > best[k]) { best[k] = d; at[k] = i } }
      }
      const pts: number[] = []
      for (const i of new Set(at)) if (i >= 0) pts.push(m[i], m[i + 1], m[i + 2])
      return pts.length >= 12 ? (R.ColliderDesc.convexHull(new Float32Array(pts))?.shape ?? null) : null
    }
    this.nose = wrap((z) => z < shape.front + 0.6)
    this.tail = wrap((z) => z > shape.rear - 0.6)
  }
  private readonly physQ = new GFX.Quaternion()
  /** HIS CAR MADE A CAR OF THE PHYSICS (COMP_PHYS): your car's kind of sim, of his car's sizes and weight; its inner
   *  solid pieces (carSolid's — weightless) added, so your car's exact body meets his at his panels, as it meets a
   *  co-op player's; set down where his car stands, going as he was. */
  private makeSim(key: string): void {
    // (the one kept from the last meeting, or made ahead — `warm`: back in the world's stepping)
    let sim = this.kept && this.kept.key === key ? this.kept.sim : null
    if (this.kept && !sim) this.kept.sim.dispose()
    this.kept = null
    if (sim) sim.body.setEnabled(true)
    else sim = this.buildSim()
    this.sim = sim
    this.solid = { body: sim.body, key }
    this.placeSim()
    this.boundYours()
  }
  /** HIS CAR'S SIM KEPT between meetings, its body out of the world's stepping (disabled: nothing meets it, nothing
   *  steps it): making one — its body's triangle mesh, its hulls, its bound — is 7–12 ms on the Mac, a hitch the
   *  moment before a blow on a phone (compcarcost.mjs). So it is made ONCE a car of his, a second after his car
   *  first stands in the world (`warm` — never at a meeting), and kept till he has another car. */
  private kept: { sim: TruckSim; key: string } | null = null
  /** His driving's solid (kinematic) put by while his car is a car of the physics — out of the stepping too. */
  private kin: { body: RAPIER.RigidBody; key: string } | null = null
  private warmT = 0
  private warm(key: string, dt: number): void {
    if (this.kept && this.kept.key !== key) { this.kept.sim.dispose(); this.kept = null; this.warmT = 0 }
    // (your car's bound with it — kept on while his is: it meets only his, and his is out of the world; made again
    //  when your car is another)
    if (this.kept) { this.boundYours(); return }
    if (!COMP_PHYS || this.sim || !this.solid || !this.car.model || (this.warmT += dt) < 1) return
    const sim = this.buildSim()
    sim.body.setEnabled(false)
    this.kept = { sim, key }
    this.boundYours()
  }
  private buildSim(): TruckSim {
    const pw = this.physics.pw, model = this.car.model!
    const sim = new TruckSim(pw, model, { ...vehicleDef(this.car.id).stock })
    // HOW THE TWO CARS MEET: BOUND ON BOUND — each car's whole outline as one convex solid (`carBound`), and nothing
    // else of the two. Tried first, and why not (compram.mjs, each 3 runs):
    //   body on body — Rapier does make contacts between two triangle meshes, and two hollow shells have no inside:
    //     365 contacts after a ram at 54 km/h, each a centimetre through the other and pushed on from both sides —
    //     your car sat clamped to his under full throttle, free the moment his was lifted away;
    //   your inner pieces on his — a sparse set each: at 13 m/s yours went on THROUGH his, centre to 1.45 m of centre,
    //     his car given 2 m/s of it.
    // So his exact body leaves a car's out (his hulls never met one), and the bounds meet.
    for (let i = 0, n = sim.body.numColliders(); i < n; i++) {
      const c = sim.body.collider(i), g = c.collisionGroups(), member = g >>> 16
      if (member & Groups.VehicleMesh) c.setCollisionGroups(group(member, g & 0xffff & ~Groups.VehicleMesh))
    }
    const hb = carBound(pw.R, sim.body, this.boundPts, this.car.id)
    if (hb) pw.world.createCollider(hb, sim.body)
    sim.body.recomputeMassPropertiesFromColliders()
    return sim
  }
  /** How long his car of the physics has had no reason to be one (s). */
  private physIdle = 0
  /** He is in his car where a knock left it, your way not taken again yet (he may get out there when you do). */
  private fromKnock = false
  /** IS HIS CAR TO BE A CAR OF THE PHYSICS NOW (each frame — a dozen multiplies): knocked; or your car GOING AT it
   *  and a second or so off, or less the slower it comes (at a crawl: all but touching); or, one already, the two
   *  touching and moving on each other (leaned on, pushed), or it not on its wheels (it rights itself as one), or —
   *  nobody in it — still rolling. And PHYS_LINGER s after the last of those. */
  private wantSim(dt: number): boolean {
    if (!COMP_PHYS || !this.car.model || this.scriptT > 0) { this.physIdle = 0; return false }
    let why = this.knockT > 0
    const yb = this.host.body()
    if (!why && yb && yb.isDynamic()) {
      const t = yb.translation(), P = this.carP, dx = P.x - t.x, dz = P.z - t.z, d = Math.hypot(dx, dz)
      if (d < PHYS_NEAR && Math.abs(P.y - t.y) < 6) {
        const v = yb.linvel(), hv = this.carVel, rx = v.x - hv.x, rz = v.z - hv.z
        const closing = (rx * dx + rz * dz) / Math.max(0.5, d)
        // (YOUR car going at his — he pulling up behind you, stopped, is his driving's to stop short, as ever)
        const yours = (v.x * dx + v.z * dz) / Math.max(0.5, d)
        why = (yours > 0.3 && closing > 0.3 && d - PHYS_TOUCH < 1 + closing * 1.2) || (!!this.sim && d < PHYS_TOUCH + 0.5 && Math.hypot(rx, rz) > 0.3)
      }
    }
    if (!why && this.sim) {
      const q = this.carQ, you = this.host.pos()
      why = 1 - 2 * (q.x * q.x + q.z * q.z) < 0.9 || (this.mode !== 'car' && Math.abs(this.sim.speed) > 0.3)
        // (taking your way again from where a knock left him, by your car still: as a car — what he meets on the way
        //  back, yours first, he meets as one; moved there as before he drove THROUGH yours and carried it off at
        //  14 km/h — compram.mjs)
        || (this.mode === 'car' && this.fromKnock && this.joinK < 1 && Math.hypot(you.x - this.carP.x, you.z - this.carP.z) < PHYS_NEAR)
    }
    this.physIdle = why ? 0 : this.physIdle + dt
    return this.sim ? this.physIdle < PHYS_LINGER : why
  }
  /** His cars' bounds' points, by car (made once a car a visit). */
  private readonly boundPts = new Map<string, Float32Array>()
  /** YOUR CAR'S BOUND, while his is a car of the physics: on the body your car has NOW (another car taken in a
   *  garage is another body) — looked at each step (two compares), made when it isn't there. Weightless: your car's
   *  mass is its own (`setAdditionalMassProperties`). */
  private yourBound: RAPIER.Collider | null = null
  private boundYours(): void {
    const yb = this.host.body(), c = this.yourBound, pw = this.physics.pw
    if (c && c.isValid() && yb && c.parent()?.handle === yb.handle) return
    this.boundOff()
    if (!yb) return
    const d = carBound(pw.R, yb)
    if (d) this.yourBound = pw.world.createCollider(d, yb)
  }
  private boundOff(): void {
    const c = this.yourBound
    this.yourBound = null
    if (c && c.isValid()) this.physics.pw.world.removeCollider(c, false)
  }
  /** His car's body set down where carP is (on the ground there, facing carYaw), going at his pace if he drives. */
  private placeSim(upright = false): void {
    const sim = this.sim
    if (!sim) return
    const P = this.carP, b = sim.body
    // (as his car stands — from the kinematic, brought, put on your way: its pose kept, nothing jolts; set back on its
    //  wheels: on the ground, level)
    if (upright) sim.place(P.x, this.physics.surface(P.x, P.z, this.ground(P.x, P.z)) + 0.35, P.z, this.carYaw)
    else {
      const Q = this.carQ
      b.setTranslation({ x: P.x, y: P.y + 0.03, z: P.z }, true); b.setRotation({ x: Q.x, y: Q.y, z: Q.z, w: Q.w }, true)
      b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true)
    }
    if (this.mode === 'car' && this.carSpeed > 0.5) sim.body.setLinvel({ x: -Math.sin(this.carYaw) * this.carSpeed, y: 0, z: -Math.cos(this.carYaw) * this.carSpeed }, true)
    const t = sim.body.translation(), r = sim.body.rotation()
    P.set(t.x, t.y, t.z); this.carQ.set(r.x, r.y, r.z, r.w)
    this.lastP.copy(P)
    this.vExp.on = false; this.shoveAcc = 0; this.rolledT = 0
  }
  /** (each step, before his driving) his car as the physics left it: carP, carQ, carYaw — or, PUT somewhere since,
   *  the body set there; and was it KNOCKED — moved more than his own driving moved it? */
  private simIn(dt: number): void {
    const sim = this.sim!, b = sim.body, P = this.carP
    if (!Number.isNaN(this.lastP.x) && (P.x - this.lastP.x) ** 2 + (P.z - this.lastP.z) ** 2 > 0.01) this.placeSim()
    let t = b.translation()
    // (never a car that isn't a number, nor one under the ground: set down again where it was)
    if (!Number.isFinite(t.x + t.y + t.z) || t.y < this.ground(t.x, t.z) - 3) { if (!Number.isFinite(t.x + t.z)) P.copy(this.lastP); this.placeSim(true); t = b.translation() }
    const r = b.rotation()
    P.set(t.x, t.y, t.z); this.carQ.set(r.x, r.y, r.z, r.w); this.carYaw = sim.heading
    const v = b.linvel()
    if (this.vExp.on) {
      const ex = v.x - this.vExp.x, ez = v.z - this.vExp.z, d = Math.hypot(ex, ez)
      this.shoveAcc = this.shoveAcc * Math.exp(-dt / 0.4) + Math.max(0, d - 0.08)
      if (this.shoveAcc > 1) this.knocked(this.shoveAcc)
      // (A BLOW his car felt — your car's crash names his only now and then (its nearest touch may be the ground):
      //  his own, as yours reads its own; where the two touch, the deepest; not twice for one blow — carBlow's)
      if (DAMAGE_ON && d >= DAMAGE.crash.minDv && performance.now() / 1000 - this.blowAt > 0.25) this.ownBlow(ex, ez, d)
    }
    const up = 1 - 2 * (r.x * r.x + r.z * r.z)
    // (THE SLIDE — simOut: the way the blow sent him, the most of its first steps)
    if (this.knockT > 0 && performance.now() / 1000 - this.knockAt < 0.08 && Math.hypot(v.x, v.z) > Math.hypot(this.slide.x, this.slide.z)) { this.slide.x = v.x; this.slide.z = v.z }
    // (on his side, on his roof, for a second and a half: on his wheels again, where he is)
    this.rolledT = up < 0.35 ? this.rolledT + dt : 0
    if (this.rolledT > 1.5) this.placeSim(true)
    // (driving and leaning over a second — off a rock, half over on a bank: helped on as before)
    this.tiltT = this.mode === 'car' && up < 0.7 ? this.tiltT + dt : 0
    if (this.tiltT > 1 && this.mode === 'car') { this.tiltT = 0; this.scriptT = SCRIPT_S; this.helped++ }
  }
  /** (simIn) his car's own blow: where it touches something now — the deepest point — pushed along (dx, dz) by dv */
  private ownBlow(dx: number, dz: number, dv: number): void {
    const b = this.sim!.body, pw = this.physics.pw
    let near = 0.08, hit = false
    const P = this.vp
    for (let i = 0, n = b.numColliders(); i < n; i++) {
      const c1 = b.collider(i)
      pw.world.contactPairsWith(c1, (c2) => {
        const o = c2.parent()
        // (another body: a car, a parked one, a prop — not the ground, whose touch is his wheels')
        if (!o || o.isFixed()) return
        pw.world.contactPair(c1, c2, (mf, flipped) => {
          for (let k = 0, m = mf.numContacts(); k < m; k++) {
            const d = mf.contactDist(k)
            if (d >= near) continue
            const lp = flipped ? mf.localContactPoint2(k) : mf.localContactPoint1(k)
            if (!lp) continue
            const t = c1.translation(), r = c1.rotation()
            P.set(lp.x, lp.y, lp.z).applyQuaternion(this.qt.set(r.x, r.y, r.z, r.w)).add(this.vb.set(t.x, t.y, t.z))
            near = d; hit = true
          }
        })
      })
    }
    if (!hit) return
    this.carBlow(P.x, P.y, P.z, dx / dv, 0, dz / dv, dv)
  }
  private blowAt = -1e9
  /** when the knock began (s): the first KNOCK_FREE s of it he is thrown along, off his brakes — a driver struck braces
   *  before he brakes (GTA's shove: a car rammed goes) */
  private knockAt = -1e9
  /** The way the blow sent him (m/s, the world's), let go at KNOCK_SLIDE — simIn. */
  private readonly slide = { x: 0, z: 0 }
  private knocked(dv: number): void {
    const now = performance.now() / 1000
    // (a knock begun — or, he still off his wheel from the last, another blow: thrown again)
    if (this.knockT <= 0 || now - this.knockAt > KNOCK_FREE + 0.2) { if (this.knockT <= 0) this.knocks.n++; this.knockAt = now; this.slide.x = this.slide.z = 0 }
    this.knocks.peak = Math.max(this.knocks.peak, dv)
    this.knockT = Math.max(this.knockT, Math.min(2.5, 0.9 + dv * 0.12))
    this.shoveAcc = 0
  }
  /** (each step, after his driving) his car sent toward the place his driving made — at most PHYS_A m/s² and PHYS_W
   *  rad/s² — or, knocked, parked, towed, left to its brakes; its sim stepped; carP / carQ its pose again. */
  private simOut(dt: number, driving: boolean): void {
    const sim = this.sim!, b = sim.body, c = sim.controls, m = b.mass()
    const was = this.knockT > 0
    this.knockT = Math.max(0, this.knockT - dt)
    // (back on your way from where the knock left him, at the pace he has)
    if (was && this.knockT <= 0) { this.offWay = true; this.fromKnock = true; this.carSpeed = Math.max(0, sim.speed) }
    const towing = this.towT > 0
    c.throttle = 0; c.steer = 0; c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = false
    // (never the sim's hill hold — it stands a car still whatever meets it: his brakes and his tyres hold him)
    c.towed = true
    const t = b.translation(), v = b.linvel()
    if (driving && this.knockT <= 0 && !towing && m > 0) {
      // DRIVEN AS A CAR IS: pushed along the way it points (its engine — to the pace his driving made this step), and
      // turned by its front wheels toward a point ahead on your way (pure pursuit, the autopilot's). (A push toward
      // his driving's place across the car was its tyres' to take back each step — he crept along at a walk.)
      const sim2 = this.sim!, hd = sim2.heading, fx = -Math.sin(hd), fz = -Math.cos(hd)
      // (the pace: how far along your way his driving went this step — not its step to his place, which off the way
      //  is mostly ACROSS to it, and left him a metre and a half short of pulling up, never stopping, never out;
      //  the way back onto it is the wheel's. Joining it, running you down: the step itself)
      const want = this.joinK >= 1 && Number.isFinite(this.arcStart) ? (this.arc - this.arcStart) / dt : ((this.carP.x - this.prevP.x) * fx + (this.carP.z - this.prevP.z) * fz) / dt
      const sv = v.x * fx + v.z * fz, av = Math.abs(sv)
      const still = Math.abs(want) < 0.3 && Math.hypot(v.x, v.z) < 1
      c.handbrake = false
      const lim = (still ? PHYS_A_STILL : PHYS_A) * dt
      const dv = Number.isFinite(want) ? Math.max(-lim, Math.min(lim, want - sv)) : 0
      // (stuck: wanting a pace and not making a third of it)
      if (want > 2 && sv < want * 0.35) { if ((this.simStuckT += dt) > 1.5) { this.simStuckT = 0; this.scriptT = SCRIPT_S; this.helped++ } }
      else this.simStuckT = Math.max(0, this.simStuckT - dt)
      b.applyImpulse({ x: fx * dv * m, y: 0, z: fz * dv * m }, true)
      // (the point to steer for: on your way, further the faster — while easing back onto it from off it, the place his
      //  driving made this step and on)
      const n = this.ss.length
      let yr = 0
      if (n > 1 && av > 0.3) {
        const look = Math.max(5, Math.min(18, 3 + av * 0.7))
        // (joining your way — the joining eased across by his driving: the way his driving's place went this step)
        const gx = this.carP.x - this.prevP.x, gz = this.carP.z - this.prevP.z, gl = Math.hypot(gx, gz)
        const T = this.joinK >= 1 || gl < 1e-3 ? this.along(this.arc + look, this.va) : this.va.set(t.x + (gx / gl) * look, 0, t.z + (gz / gl) * look)
        let al = Math.atan2(-(T.x - t.x), -(T.z - t.z)) - hd
        al = Math.atan2(Math.sin(al), Math.cos(al))
        const ld = Math.max(2, Math.hypot(T.x - t.x, T.z - t.z)), k = (2 * Math.sin(al)) / ld
        const wp = this.car.model!.wheelPos, L = Math.max(1.5, Math.abs(wp[0][2] - wp[wp.length - 1][2]))
        const lock = 0.62 / (1 + av * 0.12), d = Math.atan(k * L) * Math.sign(sv)
        c.steer = Math.max(-1, Math.min(1, -d / lock))
        yr = sv * k
      }
      // (and the body helped round as the wheels turn it — a little: the tyres do the rest)
      const w = b.angvel(), dw = Math.max(-PHYS_W * dt, Math.min(PHYS_W * dt, yr - w.y)) * 0.5
      if (Number.isFinite(dw) && av > 0.3) b.setAngvel({ x: w.x, y: w.y + dw, z: w.z }, true)
    } else {
      // (knocked: on his brakes — after the first moments of it; parked: its handbrake too; on a line: rolling where
      //  it takes him)
      //  (THE PEDAL IS `footBrake` — `brake` is the arcade drift's tap, no brake at all; and under `towed` a car with
      //  its pedals up rolls: a knocked car rolled on for all of its knock, down any slope.) A parked car: its
      //  handbrake — the rear wheels, so a car leaning on it budges it, as GTA's — and on a slope (over ~10°) all four
      //  (it never slides off down a hill by itself); knocked, the first moments on the handbrake alone.
      const thrown = this.knockT > 0 && (performance.now() / 1000 - this.knockAt < KNOCK_FREE || Math.hypot(this.slide.x, this.slide.z) > 0.3)
      const up = 1 - 2 * (this.carQ.x * this.carQ.x + this.carQ.z * this.carQ.z)
      c.handbrake = !towing && !driving
      c.footBrake = towing || thrown ? 0 : driving ? 1 : up < 0.985 ? 1 : 0
    }
    sim.step(dt)
    // THE SLIDE (GTA's shove — a car rammed GOES): the sim's tyres hold a car sideways as a kerb would — 0.8 m/s
    // taken off it a step, 4 g: a T-bone at 32 km/h moved him 0.46 m and stopped you dead (compram.mjs) — where a
    // tyre shoved over dirt slides (μ ≈ 0.5). So, knocked, his car keeps the way the blow sent it — after its tyres'
    // say this step, before the world's —, let go at KNOCK_SLIDE m/s² till it is spent: v² / 10 m of slide — 1.4 m
    // from a T-bone at 32 km/h, 5 m at 54. On his wheels only (leaning, he is left to fall or right himself), never
    // faster than the blow made him, and nothing along a way he is going faster already (rolling, pushed on).
    if (this.knockT > 0 && !towing) {
      const S = this.slide, sl = Math.hypot(S.x, S.z)
      if (sl > 0.05) {
        const nl = Math.max(0, sl - KNOCK_SLIDE * dt), ux = S.x / sl, uz = S.z / sl
        S.x = ux * nl; S.z = uz * nl
        const r0 = b.rotation()
        if (1 - 2 * (r0.x * r0.x + r0.z * r0.z) > 0.9) {
          const v1 = b.linvel(), s1 = v1.x * ux + v1.z * uz
          if (s1 < nl) b.setLinvel({ x: v1.x + ux * (nl - s1), y: v1.y, z: v1.z + uz * (nl - s1) }, true)
        }
      }
    } else this.slide.x = this.slide.z = 0
    sim.keepAbove(this.ground(t.x, t.z))
    { const v2 = b.linvel(), f = b.userForce(); this.vExp.x = v2.x + (f.x / Math.max(1, m)) * dt; this.vExp.z = v2.z + (f.z / Math.max(1, m)) * dt; this.vExp.on = b.isDynamic() }
    const t2 = b.translation(), r = b.rotation()
    this.carP.set(t2.x, t2.y, t2.z); this.carQ.set(r.x, r.y, r.z, r.w); this.carYaw = sim.heading
    this.lastP.copy(this.carP)
  }
  /** YOUR CAR'S CCD OFF WHILE HIS IS NEAR (within 10 m; on again past 14). Rapier's CCD holds a fast body where it is
   *  for the rest of a step in which it would meet something — and his car, a hair off yours and coming on, was that
   *  something every step: your car was held (4.5 cm moved in a step its speed made 18, measured), his went on, into
   *  it — a quarter of a metre and more — and the contacts then threw both. Without it your car goes where its speed
   *  says; its inner solid pieces still keep it out of the ground. */
  private ccdOff: RAPIER.RigidBody | null = null
  private ccd(): void {
    const b = this.host.body(), you = this.host.pos()
    // (… a KINEMATIC car of his only: a car of the physics meets yours as two cars meet — with yours's CCD off, yours
    //  at 54 km/h went 2.3 m INTO it, the two held together: compram.mjs)
    const near = !!b && this.carOn && !this.sim && Math.hypot(you.x - this.carP.x, you.z - this.carP.z) < (this.ccdOff ? 14 : 10)
    const want = near ? b : null
    if (want === this.ccdOff) return
    if (this.ccdOff) { try { this.ccdOff.enableCcd(true) } catch { /* (that body is gone: another car taken) */ } }
    if (want) want.enableCcd(false)
    this.ccdOff = want
  }
  private readonly prevP = new GFX.Vector3(NaN, 0, 0)
  private readonly prevQ = new GFX.Quaternion()
  private readonly drawP = new GFX.Vector3()
  private readonly drawQ = new GFX.Quaternion()
  private unsolid(): void {
    // (his car of the physics: kept for the next meeting, out of the world's stepping — `kept`; his driving's solid,
    //  put by while it was one: gone with it)
    if (this.sim) { if (COMP_KEEP) { this.sim.body.setEnabled(false); this.kept = { sim: this.sim, key: this.solid ? this.solid.key : '' } } else this.sim.dispose(); this.sim = null; this.lastP.set(NaN, 0, 0); this.vExp.on = false; this.knockT = 0; this.boundOff() }
    else if (this.solid) this.physics.pw.world.removeRigidBody(this.solid.body)
    if (this.kin) { this.physics.pw.world.removeRigidBody(this.kin.body); this.kin = null }
    this.solid = null; this.nose = this.tail = null
  }

  // ------------------------------------------------------------------------------------------- his car's damage
  /** His car's solid body (null: none stands) — what your car's crash may have been against. */
  get carBody(): RAPIER.RigidBody | null { return this.solid ? this.solid.body : null }
  /** His car is there to be seen (its damage's effects — main.ts). */
  get carShown(): boolean { return this.carOn }
  /** How his car moves (the world's, m/s). */
  readonly carVel = new GFX.Vector3()
  // ---------------------------------------------------------------------------------------- the winch on his car
  /** HIS CAR ON A TOW ROPE (Winch.ts — 2026-12-10, the user: "check why the winch won't work on the companion's car":
   *  the winch's cars were co-op players' only — Remotes.towCar — and his isn't one): his car as one, its sizes and
   *  its three points; a friend's only (the enemy's rams you). */
  get towCar(): { root: GFX.Object3D; dims: NonNullable<RemoteCar['model']>; name: string } | null {
    const m = this.car.model
    return m && this.carOn && this.kind !== 'enemy' ? { root: this.car.root, dims: m, name: `${this.look.name}'s` } : null
  }
  /** THE LINE PULLS HIS CAR (a physics step — Winch.fixed): on its point `local` (its own space), from `from` (the
   *  winch's fairlead, the world's), `len` paid out. His car isn't simulated — his own driving moves it — so the line
   *  DRAGS it: past its length by more than its resistance stretches the line (`k`: its N a metre — a car in neutral
   *  rolling, 4 % of its weight, and the slope it's hauled up), it's moved that much along the line (≤ 30 m/s), turned
   *  to trail behind it (the point swung toward the line, as a trailer's), set on the ground. Out: the point where it
   *  is now (`out`) and his car's speed. Parked or driven alike: driving, he follows your way anyway. */
  towed(local: GFX.Vector3, from: GFX.Vector3, len: number, k: number, dt: number, out: GFX.Vector3): { x: number; y: number; z: number } {
    if (this.sim) {
      // (a car of the physics: the line's pull put on it at its point — as on yours —, out of gear, off its brakes)
      const b = this.sim.body, W = out.copy(local).applyQuaternion(this.carQ).add(this.carP)
      const dx = from.x - W.x, dy = from.y - W.y, dz = from.z - W.z, d = Math.hypot(dx, dy, dz), v = b.linvel()
      this.towT = 0.25
      if (d <= len || d < 1e-3 || dt <= 0) return v
      const ux = dx / d, uy = dy / d, uz = dz / d
      const T = Math.min(42000, k * (d - len) - k * 0.55 * Math.min(0, v.x * ux + v.y * uy + v.z * uz))
      if (T > 0) b.applyImpulseAtPoint({ x: ux * T * dt, y: uy * T * dt, z: uz * T * dt }, { x: W.x, y: W.y, z: W.z }, true)
      return v
    }
    const P = this.carP, W = out.copy(local).applyQuaternion(this.carQ).add(P), v = this.towVel.set(0, 0, 0)
    const dx = from.x - W.x, dz = from.z - W.z, dh = Math.hypot(dx, dz), d = Math.hypot(dx, from.y - W.y, dz)
    const still = this.mode === 'car' ? this.carVel : v
    if (dh < 0.05 || dt <= 0) return still
    const ux = dx / dh, uz = dz / dh
    const g = (this.ground(P.x + ux * 2, P.z + uz * 2) - this.ground(P.x - ux * 2, P.z - uz * 2)) / 4
    const over = d - len - (TOW_MASS * 9.81 * Math.max(0.02, 0.04 + g)) / k
    if (over <= 0) return still
    const step = Math.min(over, 30 * dt), lx = W.x - P.x, lz = W.z - P.z, ll = Math.hypot(lx, lz)
    P.x += ux * step; P.z += uz * step
    if (ll > 0.3) {
      let a = Math.atan2(from.x - P.x, from.z - P.z) - Math.atan2(lx, lz)
      a = Math.atan2(Math.sin(a), Math.cos(a))
      this.carYaw += a * Math.min(1, step / ll)
    }
    this.tilt(dt)
    this.towT = 0.25
    out.copy(local).applyQuaternion(this.carQ).add(P)
    return v.set((ux * step) / dt, 0, (uz * step) / dt)
  }
  private readonly towVel = new GFX.Vector3()
  /** dragged by a line lately (s): drawn between the physics' steps, as when he drives */
  private towT = 0

  private wreckT = 0
  /** HIS CAR TAKES A BLOW (Damage.ts): at (x, y, z), pushing its metal along (dx, dy, dz) — the world's —, of dv m/s.
   *  Your crash into him, his ram on you: the same blow, the other way. */
  carBlow(x: number, y: number, z: number, dx: number, dy: number, dz: number, dv: number, shot = false): void {
    const dm = this.car.damage
    if (!dm || !this.carOn) return
    // (a car of the physics reads its own blows too — simIn: one blow, once)
    if (!shot && this.sim) { const now = performance.now() / 1000; if (now - this.blowAt < 0.25) return; this.blowAt = now }
    const q = this.qt.copy(this.carQ).invert()
    const P = this.va.set(x, y, z).sub(this.carP).applyQuaternion(q), D = this.vb.set(dx, dy, dz).applyQuaternion(q)
    dm.hit(P.x, P.y, P.z, D.x, D.y, D.z, dv, shot ? 'shot' : 'crash')
    // (YOUR crash into him checks him: by how hard, his pace gone — his own ram has already taken its half of it)
    if (!shot && this.mode === 'car' && performance.now() / 1000 - this.rammedAt > 0.3) { if (this.sim) this.knocked(dv); else this.carSpeed *= Math.max(0, 1 - dv / 12) }
  }
  /** His car has BLOWN UP: in it, he is thrown out and takes the blast (the enemy: most of his strength — down). */
  carBlown(): void {
    if (this.mode !== 'car') return
    this.leaveCar()
    if (this.kind !== 'enemy') return
    this.me.hit(DAMAGE.explosion.hurt, 'body', 'blast', this.va.set(-Math.cos(this.carYaw), 0, Math.sin(this.carYaw)))
  }
  /** A BLAST at (x, z), reaching r m: on foot within it, the enemy takes up to `hurt` of his strength. */
  blast(x: number, z: number, r: number, hurt: number): void {
    if (this.kind !== 'enemy' || !this.me.alive()) return
    const p = this.hero.pos, d = Math.hypot(p.x - x, p.z - z)
    if (d < r) this.me.hit(hurt * (1 - d / r), 'body', 'blast', this.va.set((p.x - x) / (d || 1), 0, (p.z - z) / (d || 1)))
  }
  /** The moment of his last ram (s on the page's clock; 0: none yet) — your car's crash just after it is his doing. */
  rammedAt = 0

  /** The physics step (60 Hz): his walk — and HIS CAR'S WAY, made here, in the same steps as your car's: the two
   *  are compared as they stand at the same instant (frame by frame, his was up to a step ahead of yours — a hand's
   *  breadth at speed), and his solid body moves a step's worth each step, whatever the frame rate. */
  fixed(dt: number): void {
    if (!this.ready) return
    this.hero.fixed(dt)
    if (this.sim) { this.boundYours(); this.simIn(dt) }
    this.prevP.copy(this.carP); this.prevQ.copy(this.carQ)
    this.towT = Math.max(0, this.towT - dt)
    this.scriptT = Math.max(0, this.scriptT - dt)
    this.ccd()
    const driving = this.mode === 'car' && this.placed && this.host.playing()
    this.arcStart = NaN
    // (knocked, a car of the physics: his driving waits — the knock's to play out first)
    if (driving && !(this.sim && this.knockT > 0)) this.drive(dt)
    if (this.sim) this.simOut(dt, driving)
    else if (this.solid) {
      const P = this.carP, Q = this.carQ, b = this.solid.body, at = b.translation()
      // (brought somewhere — beside him, back onto your way: PUT there. Swept there in one step it had the speed of
      //  the whole move, and whatever it touched took that)
      if ((P.x - at.x) ** 2 + (P.y - at.y) ** 2 + (P.z - at.z) ** 2 > 1.5 * 1.5) { b.setTranslation({ x: P.x, y: P.y, z: P.z }, true); b.setRotation({ x: Q.x, y: Q.y, z: Q.z, w: Q.w }, true) }
      b.setNextKinematicTranslation({ x: P.x, y: P.y, z: P.z })
      b.setNextKinematicRotation({ x: Q.x, y: Q.y, z: Q.z, w: Q.w })
    }
  }

  /** After the physics: his skeleton posed. */
  animate(dt: number): void {
    if (!this.ready) return
    // (his skeleton by the distance — in a fight, every frame; a frame's skipped time carried to the next, his place kept up)
    const hero = this.hero
    if (!hero.visible) return
    this.animDt += dt
    // (a door's clip — in or out of a car, his or yours — moves on out of view too, every 8th: frozen, it never ended and
    //  he was left in it — 2026-12-12)
    const every = this.kind === 'enemy' && this.camDist < 40 ? 1 : !this.inView ? ((this.move && !this.move.done) || this.mode === 'chute' ? 8 : 0) : this.camDist < 30 ? 1 : this.camDist < 80 ? 2 : 4
    if ((every && ++this.animN >= every) || hero.isDown) { hero.update(this.animDt); this.animDt = 0; this.animN = 0 }
    else if (!hero.seated) { hero.root.position.copy(hero.pos); hero.root.updateMatrixWorld(true) }
  }

  /** Drawn only when in view; the name tag placed. */
  cull(view: GFX.Frustum, horizon: Horizon, camera: GFX.PerspectiveCamera, w: number, h: number): void {
    this.view = view
    this.yourBar()
    this.car.cull(view, horizon, this.carOn)
    if (this.ready && this.hero.visible) this.hero.cull(view, horizon)
    const p = this.where()
    const d = this.placed && this.mode !== 'passenger' ? camera.position.distanceTo(p) : Infinity
    this.camDist = this.placed ? camera.position.distanceTo(p) : 0
    this.inView = this.hero.root.visible
    if (d > TAG_FAR) { if (this.tag.style.display !== 'none') this.tag.style.display = 'none'; return }
    this.v.copy(p)
    this.v.y += this.mode === 'car' ? 2.9 : 2.3
    this.v.project(camera)
    if (this.v.z > 1 || Math.abs(this.v.x) > 1.2 || Math.abs(this.v.y) > 1.2) { if (this.tag.style.display !== 'none') this.tag.style.display = 'none'; return }
    if (this.tag.style.display === 'none') this.tag.style.display = ''
    const x = (this.v.x * 0.5 + 0.5) * w, y = (-this.v.y * 0.5 + 0.5) * h
    const k = Math.max(0.55, Math.min(1, 60 / Math.max(d, 1)))
    this.tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${k.toFixed(3)})`
    const label = d < 40 ? (this.kind === 'enemy' ? `${Math.round(this.hp)}` : '') : `${Math.round(d)} m`
    if (this.dist.textContent !== label) this.dist.textContent = label
  }
  /** Your strength's bar: shown in the enemy's game while it isn't whole, or he's within 12 m on foot. */
  private yourBar(): void {
    const show = this.kind === 'enemy' && (this.yours < 99.5 || (this.mode === 'foot' && this.host.onFoot() && this.hero.pos.distanceTo(this.host.pos()) < 12))
    const disp = show ? 'block' : 'none'
    if (this.bar.style.display !== disp) this.bar.style.display = disp
    if (show) this.barFill.style.width = `${Math.round(this.yours)}%`
  }

  dispose(): void {
    if (this.ccdOff) { try { this.ccdOff.enableCcd(true) } catch { /* (gone) */ } this.ccdOff = null }
    this.unsolid()
    if (this.kept) { this.kept.sim.dispose(); this.kept = null }
    this.boundOff()
    this.hero.hide()
    this.hero.root.removeFromParent(); this.hero.shadowMesh.removeFromParent()
    this.car.dispose()
    this.host.you().stance = null
    this.bar.remove()
    this.layer.remove()
  }
}
