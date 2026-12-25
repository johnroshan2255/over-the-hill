import { TRAILER, TrailerModel } from './Trailer'
import { MOTO_ON } from './features'
import EVENTS from '../../../proto/events.json'
import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { Character } from './Character'
import type { Horizon } from './Horizon'
import type { MapData } from './MapData'
import type { OthPhysics } from './Physics'
import { MotoBike } from './Bike'
import type { TerrainShadow } from './TerrainShadow'
import { carPaint, carSolid, type PushTarget, RemoteCar } from './Vehicle'
import type { TowCar } from './Winch'
import { type CarDamage, DAMAGE_ON } from './Damage'
import { FLAG_AIM, FLAG_HITCHED, Kind, SIT_ROLL, Slot } from '../net/pose'
import { FIXED_DT, group, Groups } from '../physics/PhysicsWorld'
import type RAPIER from '@dimforge/rapier3d-compat'
import type { Remote, Session } from '../net/Session'
import { holdOther, isGun, type Model, standOther, type Target, type WeaponId, type Zone, weaponMaterial, weaponModel } from './Weapons'
import { TAXI, type DentKind, type WireWeapon } from '../net/wire'
import { driverSpot, type SeatCar, SeatMove, type SeatSpot, seatsOf, seatWorld, sitAt } from './Seats'
import { vehicleDef } from '../gameplay/vehicle/catalogue'
import { CYCLE } from './Climb'
import type { PlaneCopy } from './Plane'
import { CHUTE, ChuteRig } from './Chute'
import { urlParams } from '../devtools'

/** A blow told of their car (`dent`), done to the copy we draw: a crash, a round, a hard landing, its going up, the repair. */
function blow(dm: CarDamage, px: number, py: number, pz: number, dx: number, dy: number, dz: number, dv: number, kind: DentKind): void {
  if (kind === 'repair') dm.repair()
  else if (kind === 'land') dm.landing(Math.max(0, Math.min(3, Math.round(px))), dv)
  else if (kind === 'blast') dm.explode()
  else if (kind === 'door') dm.tearDoor(Math.round(dv), dx, dy, dz)
  else dm.hit(px, py, pz, dx, dy, dz, dv, kind)
}

/**
 * THE OTHER PLAYERS (co-op — docs/MULTIPLAYER.md): each drawn as they are — in their car (the same models as ours, in
 * its paint as theirs has it — the `ride` event — and them at its wheel), on the motorbike with the rider on it, or on foot (the same walker, its stride by their speed) with
 * their car parked where they left it. Posed from the session's smoothed poses (net/Session.ts) every frame; a NAME TAG
 * over each (their colour, the distance), fading with distance.
 *
 * Built only when first needed (a walker's and a bike's models load the first time someone is on foot / riding) and
 * dropped when they leave. Each costs what ours does: the car three draws, the walker one (GPU skinning), the bike one.
 *
 * ARMED (docs/WEAPONS.md, co-op): what each holds is drawn in their hands by the same hold as ours in third person
 * (Weapons.ts `holdOther`: carried — GTA's —, up while their pose says they aim (FLAG_AIM, at its pitch) and for a
 * second after each shot, kicked by it); a
 * hit staggers them, down they lie till the server's `up`; their health a bar under their name. On foot each is a TARGET
 * of our weapons (`targets`): a hit is sent to the server, which checks it and takes the health.
 *
 * SOLID: each is a kinematic body in our physics (Rapier) where it's drawn — their car its own shape (Vehicle.carSolid),
 * their walker a capsule, their bike a narrow box — in the Static group: our car hits it and is pushed by it, our
 * walker can't walk through it (and can stand on its roof).
 */
/** A kinematic solid of theirs here; `vx, vz` how fast it goes as drawn (m/s — Remotes.stepped); a CAR's (`lim`):
 *  where it's going (`tx, ty, tz`, `tq` — the drawn pose), eased to it a step at a time (Remotes.ease) */
interface Solid { body: RAPIER.RigidBody; key: string; vx: number; vz: number; lim: boolean; tx: number; ty: number; tz: number; tq: [number, number, number, number] }
/** (co-op) another player's KESTREL: a copy of ours (main.ts sets it once the plane's loaded — Plane.copy) */
export const remotePlane: { make: (() => PlaneCopy | null) | null; seats: (() => SeatSpot[]) | null; pilot?: () => SeatSpot; half: { x: number; z: number }; roof: number; hulls: Float32Array[]; ours: (() => GFX.Vector3 | null) | null } = { make: null, seats: null, half: { x: 1.5, z: 2.9 }, roof: 0.86, hulls: [], ours: null }
/** A PLANE whose pilot left (co-op): where it was and how it moved the moment they went — a passenger takes over
 *  (main.ts — PLANE.md §9.3). Read within a few seconds of their going. */
export interface PlaneGone { sid: number; p: GFX.Vector3; q: GFX.Quaternion; v: GFX.Vector3; dmg: number; at: number; seats: Map<number, number>; copy: PlaneCopy | null }
/** (how long a pilotless plane is drawn coasting on, for its passengers to take over — then it's let go) */
const GONE_MS = 6000

interface Avatar {
  r: Remote
  /** their plane, drawn flown (Kind.Plane) or where they left it (Slot.Plane) — its doors open as passengers climb in */
  plane: PlaneCopy | null
  /** its speed as drawn (m/s, eased — a passenger waits for it to stop) and its velocity (a passenger taking over) */
  planeV: { v: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; still: number }
  /** their plane's solid in our physics (its six hulls — Plane.hullPoints) */
  solidPlane: Solid | null
  car: RemoteCar
  hero: Character | null
  moto: InstanceType<typeof MotoBike> | null
  loading: boolean
  tag: HTMLDivElement
  name: HTMLSpanElement
  dist: HTMLElement
  /** What they're on now (the player entity's kind), -1 none. */
  kind: number
  /** Where they are (for the map, the radar, the tags). */
  pos: GFX.Vector3
  heading: number
  shown: boolean
  /** From the last cull: the camera's distance; the walker or the bike in view (the animation LOD). */
  camDist: number
  inView: boolean
  animDt: number
  animN: number
  /** Its kinematic bodies: the car, and the player (on foot / the bike). */
  solidCar: Solid | null
  solidMe: Solid | null
  /** THE CAR THEY LEFT STANDING while they drive a wrecker (Remote.own — 2026-12-13): drawn and solid where their parked
   *  slot says; their wrecker, while they're out of it, is `car` at their trailer slot (kind Jeep) */
  own: RemoteCar | null
  solidOwn: Solid | null
  /** (frames a door's clip has waited for their car's model) */
  doorWait?: number
  /** Their trailer (Trailer.ts' model alone), its body solid; made the first time they have one. */
  trailer: TrailerModel | null
  trailerLoading: boolean
  solidTr: Solid | null
  trailerAt: GFX.Vector3
  /** In their hands: each weapon's model (made the first time they hold it), the gun's kick and pitch, the holds. */
  arms: { models: Map<WeaponId, Model>; w: WeaponId | null; recoil: number; pitch: number; shotAt: number; k: number; clips: boolean; posed: boolean; gunL: GFX.Matrix4; ik: () => void }
  target: Target
  hpBar: HTMLElement
  hpShown: number
  /** A PASSENGER (Seats.ts): the car and seat we've sat them in (the car's root: sat again if it changes); the getting
   *  in or out playing now. */
  seatAt: { to: number; seat: number; root: GFX.Object3D } | null
  move: SeatMove | null
  /** AT THEIR DRIVER'S DOOR (pose Kind.Door — 2026-12-12): the clip seen begun (1 in, 2 out, 0 none) — played once a
   *  start, by `move`; and whether it ended here (held where it ended till their pose moves on) */
  doorWas: number
  doorEnded: boolean
  /** AT THE WHEEL (2026-11-28 — the user: "one saw the other inside the car, the other didn't see him"): the car model
   *  their walker was last sat in as its driver (sat again when it changes). */
  drives: unknown
  /** ON A LADDER (pose kind Climb): its clips loaded, the height they were at last (up or down) */
  climbClips: boolean
  /** (the Kestrel's door clips asked for) */
  climbPlane?: boolean
  /** THE PARACHUTE (pose Kind.Foot + FLAG_HITCHED — FLAG_AIM: still falling): its clips asked for, the canopy drawn, how
   *  far it is open (0 … 1, filled here as theirs fills), the last kind seen (their plane left in the air: `planeLeft`),
   *  the landing's clip playing (s left) */
  chuteClips?: boolean
  /** SAT ON A BENCH (their pose rolled — Benches.ts): sat here (its clips played), the stand's time left, the clips asked for */
  sitOn?: boolean
  sitUpT?: number
  restClips?: boolean
  chute?: ChuteRig | null
  chuteOpen?: number
  chuteH?: number
  chuteBank?: number
  landT?: number
  kindWas?: number
  /** their plane as last FLOWN: where, turned how, how fast (planeLeft's — planeV is cleared the frame it isn't) */
  planeLast?: { p: GFX.Vector3; q: GFX.Quaternion; v: GFX.Vector3; at: number; agl: number }
  climbY: number
  /** Their car's speed as drawn (m/s, eased) and where it last stood. */
  carV: { x: number; z: number; px: number; pz: number }
  /** THEIR CAR PUSHED BY OURS (docs/PUSH.md): drawn pushed at once, till their own poses show it (Remotes.pushStep) */
  pr: Shove
}

/** A PUSH FORETOLD (Remotes.pushStep): `ox, oz, oa` how far our pushes have moved / turned their car so far (m, rad) —
 *  `vx, vz, w` how fast they still move it —; their poses show that only `lag` s later (our push to them, their car
 *  pushed there, its poses back to us): drawn at their pose + (what we've pushed by now − what we had `lag` ago), held
 *  in `h` (t, ox, oz, oa — a ring of HN). Nothing pushed lately and all shown: off. */
interface Shove { sx: number; sz: number; cx: number; cz: number; sent: number; on: boolean; ox: number; oz: number; oa: number; vx: number; vz: number; w: number; last: number; lag: number; h: Float64Array; head: number; n: number; dx: number; dz: number; da: number }
const HN = 96
const UPV = new GFX.Vector3(0, 1, 0)
const newShove = (): Shove => ({ sx: 0, sz: 0, cx: 0, cz: 0, sent: 0, on: false, ox: 0, oz: 0, oa: 0, vx: 0, vz: 0, w: 0, last: 0, lag: 0.25, h: new Float64Array(HN * 4), head: 0, n: 0, dx: 0, dz: 0, da: 0 })
/** (pushStep) how a pushed car's own tyres take the push off it (m/s²): across them — sliding —, along them standing
 *  (its brakes on), along them rolling (driven); its turn, eased away (s) */
const PUSH_SLIDE = 6.5, PUSH_STOOD = 5, PUSH_ROLL = 1.2, PUSH_SPIN = 0.45
/** `?push=0`: another's car a wall to ours, as before 2026-12-11 (the A/B) */
export const PUSH_ON = typeof location === 'undefined' || urlParams().get('push') !== '0'

/** A car someone can sit in, as drawn here: where it is, its doors, its seats. */
export interface SeatHost { car: SeatCar; seats: SeatSpot[]; speed: number; id: string; half: { x: number; z: number }; roof?: number }

/** The ranger titles' names by their ids (docs/events/REWARDS.md → proto/events.json). */
export const TITLE_NAMES: Record<string, string> = Object.fromEntries(EVENTS.rewards.titles.map((t) => [t.id, t.name]))
const TAG_FAR = 900 // m: no tag beyond
const HIDE_NAME = 30 // m: the hider's name, to a seeker (docs/events/HIDE.md `nameWithin`)
/** Another's solids made within SOLID_NEAR m of us, let go past SOLID_FAR (Remotes.ourDist). */
const SOLID_NEAR = 120, SOLID_FAR = 160
/** (Remotes.solid) a solid moved further than this in one step was put there, not driven there: set down, not swept —
 *  a car at 200 km/h goes 2.8 m in a 20 fps frame, 0.9 m in a 60 fps one (their jumps come flagged: Coop.ts `placed`) */
const SOLID_JUMP = 4
/** A CAR'S SOLID EASED TO ITS POSE (Remotes.ease — 2026-12-13): a step's move no more than its drawn speed and
 *  SOLID_SLACK m/s more across the ground, SOLID_RISE m/s up and SOLID_FALL down; turned no faster than SOLID_TURN rad/s */
const SOLID_SLACK = 6, SOLID_RISE = 4, SOLID_FALL = 15, SOLID_TURN = 5

export class Remotes {
  private readonly avatars = new Map<number, Avatar>()
  /** (the game's report — net/report.ts) how many others are in */
  get count(): number { return this.avatars.size }
  private readonly layer: HTMLDivElement
  private readonly s = { p: [0, 0, 0] as [number, number, number], q: [0, 0, 0, 1] as [number, number, number, number], speed: 0, kind: 0 as Kind }
  /** (scratch: a parked car's, a trailer's pose — one a frame each, not a new object per player per frame) */
  private readonly ps = { p: [0, 0, 0] as [number, number, number], q: [0, 0, 0, 1] as [number, number, number, number], speed: 0, kind: 0 as Kind }
  private readonly pOwn = { p: [0, 0, 0] as [number, number, number], q: [0, 0, 0, 1] as [number, number, number, number], speed: 0, kind: 0 as Kind }
  private readonly pp = { p: [0, 0, 0] as [number, number, number], q: [0, 0, 0, 1] as [number, number, number, number], speed: 0, kind: 0 as Kind }
  /** (the seats as they were a moment ago — the server unseats a plane's passengers as its pilot goes, before we drop
   *  the pilot: PlaneGone keeps who sat where) */
  private readonly seatsWas = new Map<number, { to: number; seat: number }>()
  private readonly v = new GFX.Vector3()
  private readonly qq = new GFX.Quaternion()
  private readonly v2 = new GFX.Vector3()
  private wmat: GFX.ShaderMaterial | null = null
  private readonly armsGroup = new GFX.Group()
  private readonly unlisten: () => void
  /** (the harness) what we've claimed to hit, by weapon. */
  readonly sent: Record<string, number> = {}

  constructor(
    private readonly session: Session,
    private readonly scene: GFX.Scene,
    private readonly map: () => MapData,
    private readonly physics: OthPhysics,
    private readonly atmos: Atmosphere,
    private readonly shadow: TerrainShadow,
    private readonly farGrid: GFX.Vector4,
    private readonly urls: { char: string; moto: string; rider: string; fight: string; climb?: string; plane?: string; chute?: string; rest?: string },
  ) {
    this.layer = document.createElement('div')
    this.layer.className = 'oth-tags'
    document.body.appendChild(this.layer)
    scene.add(this.armsGroup)
    physics.pw.afterSteps.add(this.stepped)
    // THE FIGHT as the server tells it: a shot's kick, a hit's stagger, down and up
    this.unlisten = session.on((e) => {
      // (THE CONTROLS HANDED ON — the server's one pick: docs/PLAN_fuel_chute.md §6.2)
      if (e.t === 'pilot') { this.picks.set(e.sid, { to: e.to, at: performance.now() }); this.pilotFrom.set(e.to, { from: e.sid, at: performance.now() }); return }
      if (e.t !== 'shot' && e.t !== 'health' && e.t !== 'down' && e.t !== 'up' && e.t !== 'armed') return
      const a = this.avatars.get(e.sid)
      if (!a) return
      if (e.t === 'armed') { if (e.weapon !== 'fists') this.fightClips(a); return }
      const h = a.hero
      if (e.t === 'shot') { a.arms.recoil = 1; a.arms.shotAt = performance.now(); a.arms.pitch = Math.asin(Math.max(-0.9, Math.min(0.9, e.dy))) }
      else if (e.t === 'health') {
        this.fightClips(a)
        if (e.hp > 0 && e.by && !h?.striking) h?.puppetStrike(e.zone === 'head' ? 'hit_head' : 'hit_body')
      } else if (e.t === 'down') { this.fightClips(a); h?.knockdown(600) }
      else if (e.t === 'up') h?.standUp()
    })
  }

  /** Their fight's clips (the staggers, the fall): loaded the first time they're armed or hit. */
  private fightClips(a: Avatar): void {
    if (a.arms.clips || !a.hero) return
    a.arms.clips = true
    void a.hero.loadClips(this.urls.fight).then(() => { if (a.r.down && a.hero && !a.hero.isDown) a.hero.knockdown(600) })
  }

  /** EVERYONE ELSE ON FOOT, as our weapons see them (Weapons.ts `Target`): a hit is told to the server with how far
   *  they were from `me` — it checks it against their poses and takes the health; we take nothing ourselves. */
  targets(me: GFX.Vector3): Target[] {
    const out: Target[] = []
    for (const a of this.avatars.values()) {
      if (!a.shown || a.kind !== Kind.Foot || a.r.down || !a.hero) continue
      a.target.pos.copy(a.pos)
      ;(a.target as { me?: GFX.Vector3 }).me = me
      out.push(a.target)
    }
    return out
  }

  /** THE TOW ROPES (Winch.ts): a player's car as drawn here — driven or parked — with its sizes; null if not drawn. */
  towCar(sid: number): TowCar | null {
    const a = this.avatars.get(sid), m = a?.car.model
    if (!a || !m || !a.car.root.userData.on) return null
    return { root: a.car.root, dims: m, name: `${a.r.name}'s` }
  }
  /** THE WRECKER (Wrecker.ts): a player's car itself as drawn here — its rig posed, a lift under it; null if not drawn. */
  carOf(sid: number): RemoteCar | null {
    const a = this.avatars.get(sid)
    return a && a.car.model && a.car.root.userData.on ? a.car : null
  }
  /** A player's walker (on foot, drawn), for the hook in their hand. */
  walker(sid: number): Character | null { const h = this.avatars.get(sid)?.hero; return h?.visible ? h : null }

  /** EVERYONE IN THE SESSION as last drawn (the pause menu's ONLINE): who, where, on what (a pose kind; -1 not yet
   *  seen), and whose car they ride in. */
  players(): { sid: number; id: string; name: string; colour: string; x: number; z: number; kind: number; in: number }[] {
    const S = this.session
    return [...S.remotes.values()].map((r) => {
      const a = this.avatars.get(r.sid)
      return { sid: r.sid, id: r.id, name: r.name, colour: r.colour, x: a?.pos.x ?? NaN, z: a?.pos.z ?? NaN, kind: a?.shown ? a.kind : -1, in: S.seats.get(r.sid)?.to ?? 0 }
    })
  }

  /** HIDE & SEEK (Events.ts — docs/events/HIDE.md): the player who hides from us — their arrow off the map and the
   *  minimap, their name tag shown only within HIDE_NAME m. 0: nobody. */
  hide = 0

  /** Everyone else, for the map and the radar. */
  get list(): { x: number; z: number; heading: number; colour: string; name: string }[] {
    const out = []
    for (const a of this.avatars.values()) if (a.shown && a.r.sid !== this.hide) out.push({ x: a.pos.x, z: a.pos.z, heading: a.heading, colour: a.r.colour, name: a.r.name })
    return out
  }

  private make(r: Remote): Avatar {
    const car = new RemoteCar(this.map(), this.atmos, this.shadow, this.farGrid)
    // (their car's damage: the blows their game tells of — dent)
    car.damageOn = DAMAGE_ON
    this.scene.add(car.root, car.shadow)
    const tag = document.createElement('div')
    tag.className = 'oth-tag'
    // (their RANGER TITLE over their name — what the events have earned them, docs/events/REWARDS.md)
    const title = document.createElement('u')
    tag.appendChild(title)
    tag.style.setProperty('--c', r.colour)
    const name = document.createElement('span'), dist = document.createElement('small')
    name.textContent = r.name
    // (their health: a thin bar under the name, shown while it isn't whole)
    const hpBar = document.createElement('i')
    hpBar.style.cssText = 'display:none;height:3px;margin:2px auto 0;background:var(--c, #e0a040);width:60px;box-shadow:0 0 0 1px rgba(0,0,0,.6)'
    tag.append(name, dist, hpBar)
    this.layer.appendChild(tag)
    const S = this.session
    const target: Target & { me?: GFX.Vector3 } = {
      id: `p:${r.sid}`,
      pos: new GFX.Vector3(),
      alive: () => !r.down && !S.closed,
      hit: (_damage: number, zone: Zone, weapon: string) => {
        const d = target.me ? target.me.distanceTo(target.pos) : 0
        S.hit(r.sid, weapon as WireWeapon, zone, d)
        this.sent[weapon] = (this.sent[weapon] ?? 0) + 1
      },
    }
    const arms: Avatar['arms'] = { models: new Map(), w: null, recoil: 0, pitch: 0, shotAt: -1e9, k: 0, clips: false, posed: false, gunL: new GFX.Matrix4(), ik: () => {} }
    // (asked as their walker is posed: the gun's place in his space, his hands on it)
    arms.ik = () => { const h = this.avatars.get(r.sid)?.hero; if (h && arms.w) { holdOther(h, arms.w, arms.pitch, arms.k, arms.recoil, arms.gunL); arms.posed = true } }
    return { plane: null, planeV: { v: 0, px: NaN, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, still: 0 }, solidPlane: null, hpBar, hpShown: 100, target, arms, r, car, hero: null, moto: null, loading: false, tag, name, dist, kind: -1, pos: new GFX.Vector3(), heading: 0, shown: false, solidCar: null, solidMe: null, own: null, solidOwn: null, trailer: null, trailerLoading: false, solidTr: null, trailerAt: new GFX.Vector3(NaN, 0, 0), camDist: 0, inView: true, animDt: 0, animN: 0, seatAt: null, move: null, doorWas: 0, doorEnded: false, drives: null, climbClips: false, climbY: NaN, carV: { x: 0, z: 0, px: NaN, pz: NaN }, pr: newShove() }
  }

  /** Their car's damage — if what's built is the car they drive now (`ride`), else null: not built yet. */
  private damageOf(a: Avatar): CarDamage | null {
    const c = a.car, want = a.r.car
    return c.damage && c.damageFor === c.id && (!want || c.id === want) ? c.damage : null
  }
  /** Dents told before their car was in (a newcomer hears them all at once). */
  private readonly pendingDents = new Map<number, { car: string; q: [number, number, number, number, number, number, number, DentKind][] }>()
  /** A BLOW TO THEIR CAR (the `dent` event — in its own space, as their game took it), or its repair. */
  dent(sid: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number, dv: number, kind: DentKind): void {
    const a = this.avatars.get(sid), dm = a ? this.damageOf(a) : null
    // (their car not loaded yet — a newcomer is told every dent at once: kept till it is. Nor the car they've just
    //  changed to — its blows told right after it (a car of theirs come back damaged: CarDamage.retell) went onto the
    //  last car's copy, thrown away as the new one was built: drawn whole, 2026-12-04)
    // (each car's own: a car changed before the last was ever built — the last one's blows dropped, as the server does)
    if (!dm) {
      const car = a?.r.car ?? '', was = this.pendingDents.get(sid), p = was && was.car === car ? was : { car, q: [] }
      if (kind === 'repair') p.q.length = 0; else if (p.q.length < 160) p.q.push([px, py, pz, dx, dy, dz, dv, kind])
      this.pendingDents.set(sid, p)
      return
    }
    blow(dm, px, py, pz, dx, dy, dz, dv, kind)
  }
  /** (the repair kit's spanner — main.ts) each other player's car as drawn, if it's hurt: where, and whose */
  *hurtCars(): Generator<{ sid: number; name: string; pos: GFX.Vector3; wrecked: boolean }> {
    for (const a of this.avatars.values()) {
      const dm = a.car.damage
      if (dm && !dm.whole && a.car.root.userData.on && a.shown) yield { sid: a.r.sid, name: a.r.name, pos: a.car.root.position, wrecked: dm.wrecked }
    }
  }
  /** THEIR CARS, drawn (a can poured into one — main.ts `fuelFriend`). */
  *cars(): Generator<{ sid: number; name: string; pos: GFX.Vector3 }> {
    for (const a of this.avatars.values()) if (a.car.root.userData.on && a.shown) yield { sid: a.r.sid, name: a.r.name, pos: a.car.root.position }
  }
  /** THEIR CARS AS DRAWN, for what a moving car does to someone on foot (main.ts `carShove`): where each stands, turned
   *  how, its body's box (car space), how fast it goes (m/s, over the last frames). */
  *carBoxes(): Generator<{ x: number; y: number; z: number; heading: number; cx: number; cz: number; hx: number; hz: number; vx: number; vz: number }> {
    for (const a of this.avatars.values()) {
      if (!a.car.root.userData.on || !a.shown) continue
      const p = a.car.root.position, b = a.car.box, fw = this.v2.set(0, 0, -1).applyQuaternion(a.car.root.quaternion)
      yield { x: p.x, y: p.y, z: p.z, heading: Math.atan2(-fw.x, -fw.z), cx: b?.c.x ?? 0, cz: b?.c.z ?? 0, hx: b?.h.x ?? 1, hz: b?.h.z ?? 2.3, vx: a.carV.x, vz: a.carV.z }
    }
  }
  /** Their cars with damage on them, as drawn (main.ts: the smoke, the fire, the pieces — DamageFx). */
  *damaged(): Generator<{ car: RemoteCar; vx: number; vz: number }> {
    for (const a of this.avatars.values()) if (a.car.damage && a.car.root.userData.on && a.shown) yield { car: a.car, vx: 0, vz: 0 }
  }

  /** The walker and the bike, loaded the first time this player needs them. */
  private async people(a: Avatar): Promise<void> {
    if (a.loading || a.hero) return
    a.loading = true
    const hero = new Character(this.map(), this.physics, this.atmos, this.shadow, this.farGrid)
    // (the motorbike off — features.ts: never fetched for an avatar either)
    const moto = MOTO_ON ? new MotoBike(this.map(), this.physics, this.atmos, this.shadow, this.farGrid) : null
    await Promise.all([hero.load(this.urls.char), moto?.load(this.urls.moto, this.urls.rider)])
    if (!this.avatars.has(a.r.sid)) return
    hero.root.visible = hero.shadowMesh.visible = false
    this.scene.add(hero.root, hero.shadowMesh)
    if (moto) {
      moto.skinned = true // (the skinned walker rides it — the bike's own segment rider not drawn)
      moto.root.visible = moto.shadowMesh.visible = false
      this.scene.add(moto.root, moto.shadowMesh)
    }
    a.hero = hero
    a.moto = moto
    // (armed, hurt or down before their walker was in — a newcomer hears it all at once: the fight's clips now)
    if (a.r.weapon !== 'fists' || a.r.hp < 100 || a.r.down) this.fightClips(a)
  }

  /** OURS (main.ts): our car's body in plan (its middle, heading, half width and length) and our walker — another
   *  player's solid is made only once it's clear of them. Everyone in a world starts on the same track: the last to
   *  come spawned INSIDE the others' cars, solid in its physics, and the solver threw its car 850 m (measured,
   *  scripts/harness/syncplay.mjs, 2026-11-24). Claims' flag pole keeps the same rule. */
  ours: (() => { car: { x: number; z: number; h: number; hx: number; hz: number } | null; me: GFX.Vector3 | null }) | null = null
  /** The plan's box at (x, z), heading h (−z forward turned by h), half sizes hx × hz: clear of our car (and 0.3 m) and
   *  of our walker? */
  private clear(x: number, z: number, h: number, hx: number, hz: number): boolean {
    const o = this.ours?.()
    if (!o) return true
    if (o.me) {
      // (the walker: a circle of 0.6 m against the box)
      const dx = o.me.x - x, dz = o.me.z - z, c = Math.cos(h), sn = Math.sin(h)
      const lx = dx * c - dz * sn, lz = dx * sn + dz * c
      const qx = Math.max(Math.abs(lx) - hx, 0), qz = Math.max(Math.abs(lz) - hz, 0)
      if (qx * qx + qz * qz < 0.6 * 0.6) return false
    }
    const b = o.car
    if (!b) return true
    // (two boxes in plan, by their four axes: apart along any one — clear)
    const ax = [[Math.cos(h), -Math.sin(h)], [Math.sin(h), Math.cos(h)], [Math.cos(b.h), -Math.sin(b.h)], [Math.sin(b.h), Math.cos(b.h)]]
    const dx = b.x - x, dz = b.z - z, M = 0.3
    for (const [ux, uz] of ax) {
      const ra = hx * Math.abs(ux * Math.cos(h) - uz * Math.sin(h)) + hz * Math.abs(ux * Math.sin(h) + uz * Math.cos(h))
      const rb = b.hx * Math.abs(ux * Math.cos(b.h) - uz * Math.sin(b.h)) + b.hz * Math.abs(ux * Math.sin(b.h) + uz * Math.cos(b.h))
      if (Math.abs(dx * ux + dz * uz) > ra + rb + M) return true
    }
    return false
  }
  /** NEAR US (m to our car or us — the nearer): another's solids are made within SOLID_NEAR, let go past SOLID_FAR.
   *  A car's exact solid took 6.8 ms to make on the Mac (several times that on a phone): made for everyone the moment
   *  they came, however far — a stall for each player joining, 2 km off where nothing could touch it. */
  private ourDist(x: number, z: number): number {
    const o = this.ours?.()
    if (!o) return 0
    let d = Infinity
    if (o.car) d = Math.hypot(o.car.x - x, o.car.z - z)
    if (o.me) d = Math.min(d, Math.hypot(o.me.x - x, o.me.z - z))
    return d
  }
  /** (x, z) in a garage's bay — a car there is its player's, in their garage (2026-12-04: anyone in any garage at once —
   *  the user): not drawn, not solid, not in anyone's way (main.ts: Shops.inBay) */
  inBay: ((x: number, z: number) => boolean) | null = null
  /** WHERE PLAYER `sid` IS (2026-12-09 — a newcomer set down by the host: main.ts joinCoop): where they stand and which
   *  way they face, in a car or on foot — null till their first pose is in, while they fly, or in a garage's bay
   *  (`any`: there too). */
  whereIs(sid: number, any = false): { x: number; z: number; heading: number } | null {
    const a = this.avatars.get(sid)
    if (!a || a.kind < 0 || (!any && a.kind === Kind.Plane) || !Number.isFinite(a.pos.x + a.pos.z + a.heading)) return null
    if (!any && this.inBay?.(a.pos.x, a.pos.z)) return null
    return { x: a.pos.x, z: a.pos.z, heading: a.heading }
  }
  /** Where their cars (driven or parked) and walkers stand — a newcomer's car is set down clear of them (main.ts). */
  /** The others SAT on a bench now — where, and who (Benches' `rival`: one a place). */
  sitters(): { x: number; z: number; sid: number }[] {
    const out: { x: number; z: number; sid: number }[] = []
    for (const a of this.avatars.values()) if (a.shown && a.kind === Kind.Foot && a.sitOn) out.push({ x: a.pos.x, z: a.pos.z, sid: a.r.sid })
    return out
  }
  occupied(): { x: number; z: number; r: number; h?: number; hx?: number; hz?: number }[] {
    const out: { x: number; z: number; r: number; h?: number; hx?: number; hz?: number }[] = []
    for (const a of this.avatars.values()) {
      if (a.car.root.userData.on) {
        // (a car: its box too — where it stands, which way, how big: the box's own centre, turned with the car)
        const b = a.car.box, cp = a.car.root.position, fw = this.v2.set(0, 0, -1).applyQuaternion(a.car.root.quaternion), h = Math.atan2(-fw.x, -fw.z)
        const c = Math.cos(h), sn = Math.sin(h), bx = b?.c.x ?? 0, bz = b?.c.z ?? 0
        out.push({ x: cp.x + bx * c + bz * sn, z: cp.z - bx * sn + bz * c, r: b ? Math.hypot(b.h.x, b.h.z) : 2.6, h, hx: b?.h.x ?? 1, hz: b?.h.z ?? 2.3 })
      }
      if (a.shown && a.kind === Kind.Foot) out.push({ x: a.pos.x, z: a.pos.z, r: 0.6 })
      // (their plane parked — nobody flying it: a circle round its wings)
      if (a.plane?.root.visible && a.kind !== Kind.Plane) out.push({ x: a.plane.root.position.x, z: a.plane.root.position.z, r: 6.5 })
    }
    return out
  }

  // ------------------------------------------------------------------------------- their cars pushed (docs/PUSH.md)
  /** (Vehicle.pushOf) the car of anyone whose solid body this is: its weight, and what takes our push — null: none. */
  pushOf(h: number): PushTarget | null {
    for (const a of this.avatars.values()) {
      if (a.solidCar?.body.handle !== h) continue
      const t = this.pushTargets.get(a) ?? this.target(a)
      // (its weight: the car's own, as its sheet has it — an E30 1 200 kg, the Sierra 3 000)
      if (a.car.id) t.mass = vehicleDef(a.car.id).stock.mass
      return t
    }
    return null
  }
  private readonly pushTargets = new Map<Avatar, PushTarget>()
  private target(a: Avatar): PushTarget {
    const t: PushTarget = {
      sid: a.r.sid,
      mass: 1800,
      push: (dvx, dvz, x, z) => {
        const pr = a.pr, now = performance.now() / 1000
        // (told them, a few times a second: what ours gave theirs since — Session.shove)
        pr.sx += dvx; pr.sz += dvz; pr.cx = x; pr.cz = z
        if (!pr.on) { pr.on = true; pr.ox = pr.oz = pr.oa = pr.vx = pr.vz = pr.w = 0; pr.n = 0; pr.head = 0 }
        pr.vx += dvx; pr.vz += dvz
        // (and its solid moved by it in THIS step — not only at the next frame's pose: else, a step or two, ours met
        //  it standing where it stood and lost the half it had kept)
        { const b = a.solidCar?.body
          if (b) { const n = b.nextTranslation(); b.setNextKinematicTranslation({ x: n.x + dvx * FIXED_DT, y: n.y, z: n.z + dvz * FIXED_DT }) } }
        // (its turn: the push off its middle — the lever about its up, over its own turning weight, a box's)
        const c = a.car.root.position, half = a.car.half, rx = x - c.x, rz = z - c.z
        const I = (t.mass * (4 * half.x * half.x + 4 * half.z * half.z)) / 12
        pr.w += (t.mass * (rz * dvx - rx * dvz)) / Math.max(1, I)
        pr.last = now
        const c2 = a.r.clock
        pr.lag = Math.max(0.08, Math.min(0.7, (this.session.rtt + 2 * (Number.isFinite(c2.delay) ? c2.delay : 100)) / 1000))
      },
    }
    this.pushTargets.set(a, t)
    return t
  }
  /** (the harness) shoves told */
  shovesOut = 0
  /** (Vehicle.pushNear) another's car's solid within r m of (x, z) */
  pushNear(x: number, z: number, r: number): boolean {
    if (!PUSH_ON) return false
    for (const a of this.avatars.values()) { const b = a.solidCar; if (!b) continue; const t = b.body.translation(); if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) return true }
    return false
  }
  /** (Vehicle.pushComing — ours held, parked) … and moving */
  pushComing(x: number, z: number, r: number): boolean {
    if (!PUSH_ON) return false
    for (const a of this.avatars.values()) {
      const b = a.solidCar
      if (!b) continue
      const t = b.body.translation()
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r && (Math.hypot(a.carV.x, a.carV.z) > 0.4 || a.pr.on)) return true
    }
    return false
  }
  /** (each frame, each player) a push foretold, moved on: their tyres taking it off, its turn easing; what of it to
   *  draw now (pr.dx, dz, da) — what we've pushed it by, less what their poses show already (all of it `lag` ago). */
  private pushStep(a: Avatar, dt: number, heading: number, still: boolean): void {
    const pr = a.pr
    // (what ours gave theirs, told them — at most eight times a second, nothing under 5 cm/s)
    if (pr.sx !== 0 || pr.sz !== 0) {
      const now = performance.now()
      if (now - pr.sent >= 120) {
        if (Math.hypot(pr.sx, pr.sz) >= 0.05) { this.session.shove(a.r.sid, pr.sx, pr.sz, pr.cx, pr.cz); pr.sent = now; this.shovesOut++ }
        pr.sx = pr.sz = 0
      }
    }
    if (!pr.on) { pr.dx = pr.dz = pr.da = 0; return }
    const now = performance.now() / 1000
    // (its tyres: across them it slides, along them it rolls — or stands on its brakes)
    const fx = -Math.sin(heading), fz = -Math.cos(heading)
    let along = pr.vx * fx + pr.vz * fz, across = pr.vx * fz - pr.vz * fx
    const ease = (v: number, a2: number) => (Math.abs(v) <= a2 * dt ? 0 : v - Math.sign(v) * a2 * dt)
    along = ease(along, still ? PUSH_STOOD : PUSH_ROLL); across = ease(across, PUSH_SLIDE)
    pr.vx = along * fx + across * fz; pr.vz = along * fz - across * fx
    pr.w *= Math.exp(-dt / PUSH_SPIN)
    pr.ox += pr.vx * dt; pr.oz += pr.vz * dt; pr.oa += pr.w * dt
    // (kept: where it had been pushed to at each moment — the ring)
    const h = pr.h, i = pr.head * 4
    h[i] = now; h[i + 1] = pr.ox; h[i + 2] = pr.oz; h[i + 3] = pr.oa
    pr.head = (pr.head + 1) % HN; pr.n = Math.min(HN, pr.n + 1)
    // (what their poses show already: where we'd pushed it `lag` ago — the first before that: nothing)
    const want = now - pr.lag
    let bx = 0, bz = 0, ba = 0
    for (let k = 1; k <= pr.n; k++) {
      const j = ((pr.head - k + HN) % HN) * 4
      if (h[j] <= want) { bx = h[j + 1]; bz = h[j + 2]; ba = h[j + 3]; break }
    }
    pr.dx = pr.ox - bx; pr.dz = pr.oz - bz; pr.da = pr.oa - ba
    // (all shown and nothing moving it: off — a car their game never felt pushed comes back where it is, eased)
    if (now - pr.last > pr.lag + 0.4 && Math.abs(pr.vx) + Math.abs(pr.vz) < 0.02 && Math.abs(pr.w) < 0.01 && Math.abs(pr.dx) + Math.abs(pr.dz) < 0.01) { pr.on = false; pr.dx = pr.dz = pr.da = 0 }
  }
  /** Their car's pose (p, q) with the push foretold on it: into this.po / this.pq */
  private readonly po: [number, number, number] = [0, 0, 0]
  /** (the car's solid: where it's set — Remotes.update) */
  private readonly sp: [number, number, number] = [0, 0, 0]
  private readonly pq4: [number, number, number, number] = [0, 0, 0, 1]
  private readonly pqA = new GFX.Quaternion()
  private readonly pqB = new GFX.Quaternion()
  private shoved(a: Avatar, p: readonly number[], q: readonly number[]): { p: readonly number[]; q: readonly number[] } {
    const pr = a.pr
    if (!pr.on || (pr.dx === 0 && pr.dz === 0 && pr.da === 0)) return { p, q }
    const x = p[0] + pr.dx, z = p[2] + pr.dz, m = this.map()
    this.po[0] = x; this.po[2] = z
    this.po[1] = p[1] + (m.height(x, z) - m.height(p[0], p[2]))
    this.pqB.set(q[0], q[1], q[2], q[3])
    this.pqA.setFromAxisAngle(UPV, pr.da).multiply(this.pqB)
    this.pq4[0] = this.pqA.x; this.pq4[1] = this.pqA.y; this.pq4[2] = this.pqA.z; this.pq4[3] = this.pqA.w
    return { p: this.po, q: this.pq4 }
  }

  /** A kinematic body of shape `key` (made by `make`: one shape in the Static group, or its own list, groups set) moved
   *  to p, q this step — made again when the shape changes. Not made while `free` says it would stand in something of
   *  ours (null then: tried again next frame).
   *  A JUMP (2026-12-11 — `coophost.mjs` 1b): a solid moved more than SOLID_JUMP m in one step — a teleport (a newcomer
   *  set down by the host from where a game starts, spread out, called, sent to a grid), not driving — was SWEPT there
   *  by setNextKinematicTranslation: a kinematic body's speed is its move over the step, so a 7 m jump was a wall at
   *  ~400 km/h through whatever stood between; the host's car was thrown 20 m up and off the knoll, the newcomers 50–200 m
   *  down it (docs/REST.md §0's "the car moved 64 m while typing"). Now set there outright, no speed — only if the new
   *  spot is clear of ours; else let go, made again once it's clear (as at first). */
  private solid(cur: Solid | null, key: string, make: () => RAPIER.ColliderDesc | RAPIER.ColliderDesc[], p: readonly number[], q: readonly number[], free?: () => boolean, v?: { x: number; z: number }): Solid | null {
    const pw = this.physics.pw
    if (cur && cur.key !== key) { pw.world.removeRigidBody(cur.body); cur = null }
    if (cur) {
      const t = cur.body.translation()
      if ((t.x - p[0]) ** 2 + (t.z - p[2]) ** 2 + (t.y - p[1]) ** 2 > SOLID_JUMP * SOLID_JUMP) {
        if (free && !free()) { pw.world.removeRigidBody(cur.body); return null }
        cur.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true)
        cur.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true)
      }
    }
    if (!cur && free && !free()) return null
    if (!cur) {
      const body = pw.world.createRigidBody(pw.R.RigidBodyDesc.kinematicPositionBased().setTranslation(p[0], p[1], p[2]).setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }))
      const m = make()
      for (const d of Array.isArray(m) ? m : [m.setCollisionGroups(group(Groups.Static, 0xffff)).setFriction(0.8)]) pw.world.createCollider(d, body)
      cur = { body, key, vx: 0, vz: 0, lim: false, tx: 0, ty: 0, tz: 0, tq: [0, 0, 0, 1] }
    }
    cur.vx = v?.x ?? 0; cur.vz = v?.z ?? 0
    // (a car's: eased there — `ease`; a walker's, a bike's, a trailer's, a plane's: set there, as ever)
    cur.lim = !!v
    if (cur.lim) {
      cur.tx = p[0]; cur.ty = p[1]; cur.tz = p[2]; cur.tq[0] = q[0]; cur.tq[1] = q[1]; cur.tq[2] = q[2]; cur.tq[3] = q[3]
      this.ease(cur)
      return cur
    }
    cur.body.setNextKinematicTranslation({ x: p[0], y: p[1], z: p[2] })
    cur.body.setNextKinematicRotation({ x: q[0], y: q[1], z: q[2], w: q[3] })
    return cur
  }

  /**
   * THEIR CAR'S SOLID EASED TO WHERE IT'S DRAWN, A STEP AT A TIME (2026-12-13 — the user: "another player collided into
   * my car and something big happened and his car flew"; `coopfly.mjs` with one game's CPU slowed 4×, a phone's): the
   * solid was set each frame to the drawn pose outright, so a frame's first step carried the whole frame's move — a
   * game whose frames take 50 ms (three steps), or whose physics falls behind the clock, met a car crossing at 40 km/h
   * as one at 120 — and the pose's height and tilt went with it, the network's, a step's jolt. A kinematic body's speed
   * is its move over the step: that was a hammer, and the car it met was flung 2 m up and over. Now each step it goes
   * toward its pose no faster than its drawn speed and SOLID_SLACK m/s more (it catches up in a few steps; a big jump is
   * SOLID_JUMP's, set outright), up and down at SOLID_RISE / SOLID_FALL, turned at SOLID_TURN rad/s at most. On a fast
   * machine that is the move it was making; on a slow one the solid trails its drawn car a little instead of striking.
   */
  private ease(s: Solid): void {
    const t = s.body.translation()
    let dx = s.tx - t.x, dy = s.ty - t.y, dz = s.tz - t.z
    const hm = (Math.hypot(s.vx, s.vz) + SOLID_SLACK) * FIXED_DT, h = Math.hypot(dx, dz)
    if (h > hm) { dx *= hm / h; dz *= hm / h }
    dy = Math.max(-SOLID_FALL * FIXED_DT, Math.min(SOLID_RISE * FIXED_DT, dy))
    s.body.setNextKinematicTranslation({ x: t.x + dx, y: t.y + dy, z: t.z + dz })
    const r = s.body.rotation(), qa = this.eqA.set(r.x, r.y, r.z, r.w), qb = this.eqB.set(s.tq[0], s.tq[1], s.tq[2], s.tq[3])
    const ang = qa.angleTo(qb), mx = SOLID_TURN * FIXED_DT
    if (ang > mx) qa.slerp(qb, mx / ang)
    else qa.copy(qb)
    s.body.setNextKinematicRotation({ x: qa.x, y: qa.y, z: qa.z, w: qa.w })
  }
  private readonly eqA = new GFX.Quaternion()
  private readonly eqB = new GFX.Quaternion()

  /** AFTER EACH PHYSICS STEP: their cars' solids set to move on at the speed they're drawn going, in case the next
   *  step comes before the next frame's pose (2026-12-11): a frame that takes two steps — any frame over 16.7 ms: a
   *  60 Hz screen's hitch, ?fpscap=60 on a 144 Hz one — moved the solid its whole frame's way in the first and not at
   *  all in the second: a car at 15 m/s met ours as a wall at 30, then as one standing — `coopram.mjs` at 60 fps: the
   *  struck truck thrown 2 m up and over. The next frame's pose, when it comes, sets it as before. */
  private readonly stepped = (): void => {
    for (const a of this.avatars.values()) {
      const s = a.solidCar
      if (!s) continue
      // (eased: its pose carried on at its speed, and the solid toward it — a step behind still catches up)
      if (s.lim) { s.tx += s.vx * FIXED_DT; s.tz += s.vz * FIXED_DT; this.ease(s); continue }
      if (s.vx === 0 && s.vz === 0) continue
      const t = s.body.translation()
      s.body.setNextKinematicTranslation({ x: t.x + s.vx * FIXED_DT, y: t.y, z: t.z + s.vz * FIXED_DT })
    }
  }

  private unsolid(b: Solid | null): null {
    if (b) this.physics.pw.world.removeRigidBody(b.body)
    return null
  }

  /** THE PILOTS PICKED (the server's `pilot` event): plane sid → who has its controls now; and the other way. */
  private readonly picks = new Map<number, { to: number; at: number }>()
  private readonly pilotFrom = new Map<number, { from: number; at: number }>()
  /** (harnesses) their walker: what it plays, whether sat on a bench (Benches.ts) */
  walkerOf(sid: number): { playing: string | null; sitOn: boolean; x: number; y: number; z: number } | null { const a = this.avatars.get(sid), h = a?.hero; return a && h ? { playing: h.playing ?? null, sitOn: !!a.sitOn, x: h.pos.x, y: h.pos.y, z: h.pos.z } : null }
  /** What player sid is drawn as now (a pose Kind; −1: nothing). */
  kindOf(sid: number): number { return this.avatars.get(sid)?.kind ?? -1 }
  /** Who took the controls of player sid's plane (their jump or their going), if the server has said — in the last 8 s. */
  pickOf(sid: number): number | null { const p = this.picks.get(sid); return p && performance.now() - p.at < 8000 ? p.to : null }
  /** THEIR PLANE LEFT IN THE AIR — they jumped (a parachute): as if they'd dropped (`drop`), the plane coasting on with
   *  its passengers in it till one of them flies it. */
  /** Who sat in sid's plane: by seat. (The server's pick heard first — its seat moves come on the socket before the
   *  jump's pose or the leaving: those aboard are then the new pilot and whoever sits in the new pilot's plane now.) */
  private aboard(sid: number): Map<number, number> {
    const seats = new Map<number, number>()
    for (const [p, st] of this.session.seats) if (st.to === sid) seats.set(p, st.seat)
    for (const [p, st] of this.seatsWas) if (st.to === sid && !seats.has(p)) seats.set(p, st.seat)
    const pick = this.pickOf(sid)
    if (pick !== null) { if (!seats.has(pick)) seats.set(pick, 0); for (const [p, st] of this.session.seats) if (st.to === pick && !seats.has(p)) seats.set(p, st.seat) }
    return seats
  }
  private planeLeft(a: Avatar): void {
    const L = a.planeLast
    if (!a.plane || !L || performance.now() - L.at > 1500 || L.v.length() < 12 || L.agl < 8) return
    const seats = this.aboard(a.r.sid)
    if (!seats.size) return
    this.release(a.r.sid)
    // (the copy where it was last flown — its pose here may have been set since by a parked plane's slot)
    a.plane.root.position.copy(L.p); a.plane.root.quaternion.copy(L.q); a.plane.root.visible = a.plane.debris.visible = true; a.plane.root.updateMatrixWorld(true)
    this.planesGone.push({ sid: a.r.sid, p: L.p.clone(), q: L.q.clone(), v: L.v.clone(), dmg: a.r.pdmg, at: performance.now(), seats, copy: a.plane })
    a.plane = null
    a.solidPlane = this.unsolid(a.solidPlane)
    while (this.planesGone.length > 4) this.release(this.planesGone[0].sid)
  }
  /** SAT ON A BENCH (Benches.ts): held where they sit, sat down once its clips are here, then resting */
  private sitStep(a: Avatar, hero: Character, p: number[]): void {
    if (!a.restClips && this.urls.rest) { a.restClips = true; void hero.loadClips(this.urls.rest) }
    a.sitUpT = 0
    hero.stage(p[0], p[1], p[2], a.heading)
    if (!a.sitOn && hero.hasClip('sit_down')) {
      a.sitOn = true
      hero.play('sit_down', { fade: 0.15, then: () => { if (a.sitOn) hero.play('sit_rest', { fade: 0.3 }) } })
    }
  }
  /** (the canopies' material — the weapons': lit, hazed, vertex coloured) */
  private chuteMat: GFX.ShaderMaterial | null = null
  /** THEIR PARACHUTE drawn: the fall's clip or the hang's, the canopy filling as it opens, banked into their turn; the
   *  pack on their back while they fall. */
  private chuteStep(a: Avatar, hero: Character, p: number[], falling: boolean, dt: number): void {
    if (!a.chuteClips && this.urls.chute) { a.chuteClips = true; void hero.loadClips(this.urls.chute) }
    hero.stage(p[0], p[1], p[2], a.heading)
    if (!a.chute) { this.chuteMat ??= weaponMaterial(this.atmos, this.shadow, this.farGrid); a.chute = new ChuteRig(this.chuteMat); this.scene.add(a.chute.canopy, a.chute.pack) }
    const turn = a.chuteH === undefined ? 0 : Math.atan2(Math.sin(a.heading - a.chuteH), Math.cos(a.heading - a.chuteH)) / Math.max(dt, 1e-3)
    a.chuteH = a.heading
    a.chuteBank = (a.chuteBank ?? 0) + (Math.max(-0.45, Math.min(0.45, turn * 0.45)) - (a.chuteBank ?? 0)) * Math.min(1, dt * 2.5)
    a.chuteOpen = falling ? 0 : Math.min(1, (a.chuteOpen ?? 0) + dt / CHUTE.openTime)
    const want = falling ? 'chute_fall' : 'chute_hang'
    if (hero.playing !== want) hero.play(want, { fade: falling ? 0.2 : 0.6 })
    const sp = hero.boneWorld('Spine2', this.spineM) ? this.spineM : null
    a.chute.place(a.pos, a.heading, a.chuteBank, a.chuteOpen, a.inView ? sp : null)
  }
  private readonly spineM = new GFX.Matrix4()

  /** The planes whose pilots left in the air, the last few seconds' (PlaneGone). */
  readonly planesGone: PlaneGone[] = []
  /** The plane player sid left in the air (a few seconds since), if any. */
  gone(sid: number): PlaneGone | null { return this.planesGone.find((g) => g.sid === sid && performance.now() - g.at < GONE_MS) ?? null }
  /** A pilotless plane's copy let go (one of its passengers has the controls — theirs is drawn now — or its time is up). */
  release(sid: number): void {
    const i = this.planesGone.findIndex((g) => g.sid === sid)
    if (i < 0) return
    const c = this.planesGone[i].copy
    c?.root.removeFromParent(); c?.gone()
    this.planesGone.splice(i, 1)
  }
  /** (each frame) the pilotless planes coast on — let go when one of theirs flies a plane of their own, or in time. */
  private coast(dt: number): void {
    const now = performance.now()
    for (const g of [...this.planesGone]) {
      const taken = [...g.seats.keys()].some((sid) => this.avatars.get(sid)?.kind === Kind.Plane)
      if (now - g.at > GONE_MS + 4000 || (g.copy && (taken || now - g.at > GONE_MS))) { if (g.copy) { g.copy.root.removeFromParent(); g.copy.gone(); g.copy = null } }
      if (now - g.at > GONE_MS + 4000) { this.planesGone.splice(this.planesGone.indexOf(g), 1); continue }
      if (!g.copy) continue
      g.p.addScaledVector(g.v, dt)
      const R = g.copy.root
      R.position.copy(g.p); R.quaternion.copy(g.q); R.updateMatrixWorld(true)
      g.copy.flying(true, dt)
    }
  }
  private drop(a: Avatar): void {
    this.pushTargets.delete(a)
    // (flying when they went: the plane as it was, for a passenger to take over)
    if (a.kind === Kind.Plane && a.plane && Number.isFinite(a.planeV.px)) {
      const v = a.planeV, seats = this.aboard(a.r.sid)
      // (drawn on, coasting along its last velocity, while it has passengers: they sit in it till one takes the controls)
      const copy = seats.size ? a.plane : null
      this.planesGone.push({ sid: a.r.sid, p: a.plane.root.position.clone(), q: a.plane.root.quaternion.clone(), v: new GFX.Vector3(v.vx, v.vy, v.vz), dmg: a.r.pdmg, at: performance.now(), seats, copy })
      if (copy) a.plane = null
      while (this.planesGone.length > 4) this.release(this.planesGone[0].sid)
    }
    a.plane?.root.removeFromParent(); a.plane?.gone()
    a.chute?.dispose(); a.chute = null
    a.solidPlane = this.unsolid(a.solidPlane)
    a.solidCar = this.unsolid(a.solidCar)
    a.solidMe = this.unsolid(a.solidMe)
    a.solidTr = this.unsolid(a.solidTr)
    a.solidOwn = this.unsolid(a.solidOwn)
    a.own?.dispose(); a.own = null
    a.trailer?.root.removeFromParent()
    a.car.dispose()
    if (a.hero) { a.hero.hide(); a.hero.root.removeFromParent(); a.hero.shadowMesh.removeFromParent() }
    if (a.moto) { a.moto.root.removeFromParent(); a.moto.shadowMesh.removeFromParent() }
    for (const m of a.arms.models.values()) m.mesh.removeFromParent()
    a.tag.remove()
  }

  /** WHAT THEY HOLD (before their walker is posed): the gun's model made the first time they hold it; up for a second
   *  after each shot (GTA's), carried otherwise; their hands bent to it as they are posed (`arms.ik`). */
  private armBefore(a: Avatar, dt: number, aimed: boolean, pitch: number): void {
    const r = a.r, h = a.hero, A = a.arms
    A.recoil = Math.max(0, A.recoil - dt * 9)
    // (aimed — their pose says so, FLAG_AIM — at the pitch it carries; between shots otherwise the pitch eases level)
    if (aimed) A.pitch += (pitch - A.pitch) * Math.min(1, dt * 12)
    else A.pitch *= Math.max(0, 1 - dt * 0.8)
    const up = aimed || performance.now() - A.shotAt < 1100
    A.k += ((up ? 1 : 0) - A.k) * Math.min(1, dt * (up ? 16 : 7))
    const w = isGun(r.weapon) ? r.weapon : null
    A.w = w && a.kind === Kind.Foot && h?.visible && !h.isDown ? w : null
    if (A.w && !A.models.has(A.w)) {
      const id = A.w
      A.models.set(id, { mesh: new GFX.Mesh() })
      this.wmat ??= weaponMaterial(this.atmos, this.shadow, this.farGrid)
      void weaponModel(id, this.wmat).then((m) => { if (!this.avatars.has(r.sid)) return; A.models.set(id, m); this.armsGroup.add(m.mesh) })
    }
    if (!A.w || !A.models.get(A.w)?.mesh.geometry.attributes.position) A.w = null
    if (!h) return
    standOther(h, A.w, A.pitch, A.k)
    h.handIK = A.w ? A.ik : null
    if (!A.w) A.posed = false
  }
  /** (after) the gun where his hands hold it: his matrix × its place in his space, as he was last posed. */
  private armAfter(a: Avatar): void {
    const A = a.arms, h = a.hero
    for (const [id, m] of A.models) {
      const on = id === A.w && A.posed && !!h && a.inView
      m.mesh.visible = on
      if (on && h) { m.mesh.matrix.multiplyMatrices(h.root.matrixWorld, A.gunL); m.mesh.matrixWorld.copy(m.mesh.matrix) }
    }
  }

  /** OUR CAR as a passenger's (main.ts): where it is, its doors, its seats — the others who sit in it are drawn in it. */
  ourCar: (() => SeatHost | null) | null = null
  /** THE HIRED PILOT'S PLANE as drawn here (main.ts — Pilot.host): the seats' `to` = TAXI are in it */
  taxiHost: (() => SeatHost | null) | null = null
  /** The ground under (x, z) near height `above` (main.ts: the physics' surface) — where one steps out of a car. */
  ground: ((x: number, z: number, above: number) => number) | null = null

  /** PLAYER sid'S CAR as drawn here (driven or parked) — the seats a passenger may take. */
  seatHost(sid: number): SeatHost | null {
    if (sid === this.session.me.sid) return this.ourCar?.() ?? null
    if (sid === TAXI) return this.taxiHost?.() ?? null
    const a0 = this.avatars.get(sid)
    // (a plane whose pilot just left — dropped, or jumped —, coasting on: its passengers still sit in it — PlaneGone)
    if ((!a0 || a0.kind !== Kind.Plane) && remotePlane.seats) {
      const g = this.gone(sid), c = g?.copy
      if (g && c) return { car: { root: c.root, setDoor: c.setDoor }, seats: remotePlane.seats(), speed: g.v.length(), id: 'kestrel', half: remotePlane.half, roof: remotePlane.roof }
      // (the new pilot named, their own plane not drawn yet: the one they took over is what's sat in meanwhile)
      const f = this.pilotFrom.get(sid)
      if (f && performance.now() - f.at < 6000 && a0?.kind !== Kind.Plane) {
        if (f.from === this.session.me.sid) { const o = this.ourCar?.(); if (o?.id === 'kestrel') return o }
        const g2 = this.gone(f.from), c2 = g2?.copy
        if (g2 && c2) return { car: { root: c2.root, setDoor: c2.setDoor }, seats: remotePlane.seats(), speed: g2.v.length(), id: 'kestrel', half: remotePlane.half, roof: remotePlane.roof }
      }
    }
    // (flying: THEIR PLANE is what one gets in — Plane.ts's seats, its copy's doors; their car stands parked, empty)
    if (a0 && a0.kind === Kind.Plane && a0.plane && remotePlane.seats) {
      const pl = a0.plane
      return { car: { root: pl.root, setDoor: pl.setDoor }, seats: remotePlane.seats(), speed: a0.planeV.v, id: 'kestrel', half: remotePlane.half, roof: remotePlane.roof }
    }
    const a = a0, m = a?.car.model
    if (!a || !m || !a.car.root.userData.on) return null
    const car = a.car
    return { car: { root: car.root, setDoor: (k, v) => car.setDoor(k, v) }, seats: seatsOf(m, vehicleDef(car.id).seatHip), speed: car.speedNow, id: car.id, half: { x: m.half.x, z: m.half.z }, roof: car.box ? car.box.c.y + car.box.h.y : undefined }
  }
  /** A CAR CHANGING HANDS (docs/BUGS_1215.md §3): player sid's car, as drawn from their poses, not drawn here nor solid
   *  while ours is the one there — their `parked` car till its pose stops coming (they lent it to us), their `driven` one
   *  while they still drive it (they handed us the wheel); `ms` at the most. */
  hideCar(sid: number, what: 'parked' | 'driven', ms = 6000): void { this.hidden.set(sid, { what, until: performance.now() + ms }) }
  private readonly hidden = new Map<number, { what: 'parked' | 'driven'; until: number }>()
  /** (update) sid's car not drawn now — the hide ended once what it was for has */
  private carHidden(sid: number, a: Avatar, kind: number, parkedLive: boolean): boolean {
    const h = this.hidden.get(sid)
    if (!h) return false
    const driven = kind === Kind.Jeep || kind === Kind.E30
    if (performance.now() > h.until || (h.what === 'parked' && (!parkedLive || driven)) || (h.what === 'driven' && !driven)) { this.hidden.delete(sid); return false }
    void a
    return true
  }
  /** Player sid's car drawn here as theirs to drive — driven, or stood waiting for them (the trailer's slot: a car they
   *  took and walk to, a wrecker) — a car handed to them has come (main.ts). */
  carShown(sid: number): boolean {
    const a = this.avatars.get(sid)
    if (!a || !a.car.model || !a.car.root.userData.on) return false
    return a.kind === Kind.Jeep || a.kind === Kind.E30 || !!a.r.own
  }
  /** Player sid's car where it is drawn (its pose; null: not drawn) — and how it's turned. */
  carPose(sid: number): { p: [number, number, number]; q: [number, number, number, number]; id: string } | null {
    const a = this.avatars.get(sid)
    if (!a || !a.car.model || !a.car.root.userData.on) return null
    const R = a.car.root
    return { p: [R.position.x, R.position.y, R.position.z], q: [R.quaternion.x, R.quaternion.y, R.quaternion.z, R.quaternion.w], id: a.car.id }
  }
  /** THE EMPTY CARS within `r` m of (x, z) — another player's car nobody drives (parked while they're on foot, fly, ride
   *  with someone; or their own left standing while they drive another's): whose, its root and doors, and how far its
   *  driver's door is. The nearest door first. */
  emptyCars(x: number, z: number, r: number): { sid: number; root: GFX.Object3D; model: NonNullable<RemoteCar['model']>; door: number; at: { x: number; z: number } }[] {
    const out: { sid: number; root: GFX.Object3D; model: NonNullable<RemoteCar['model']>; door: number; at: { x: number; z: number } }[] = []
    const S = this.session
    for (const [sid, a] of this.avatars) {
      if (S.driverOf(sid)) continue
      const driven = a.kind === Kind.Jeep || a.kind === Kind.E30
      // (their own car: drawn as `car` while it's parked and nothing else of theirs stands; as `own` while they drive another's)
      const c = S.drives.has(sid) ? (a.own?.root.userData.on ? a.own : null) : !driven && !a.r.own && a.kind !== Kind.Plane ? a.car : a.kind === Kind.Plane && !a.r.own ? a.car : null
      if (!c?.model || !c.root.userData.on) continue
      const R = c.root, p = R.position
      if (Math.hypot(p.x - x, p.z - z) > r + 4) continue
      const ds = driverSpot(c.model)
      const dp = ds ? this.v2.copy(ds.hips).setX(ds.hips.x - 0.8).applyQuaternion(R.quaternion).add(p) : p
      const d = Math.hypot(dp.x - x, dp.z - z)
      if (d < r) out.push({ sid, root: R, model: c.model, door: d, at: { x: dp.x, z: dp.z } })
    }
    return out.sort((p, q) => p.door - q.door)
  }
  /** Player sid's car's solid in our physics (a passenger's camera looks out past the car they sit in). */
  solidOf(sid: number): RAPIER.RigidBody | null { return this.avatars.get(sid)?.solidCar?.body ?? null }
  /** The other players' cars within `r` m of (x, z) — the nearest first (getting in: F). */
  carsNear(x: number, z: number, r: number): number[] {
    const out: [number, number][] = []
    for (const [sid, a] of this.avatars) {
      // (their plane, when they fly it — else their car)
      const pl = a.kind === Kind.Plane && a.plane ? a.plane.root : null
      if (!pl && (!a.car.root.userData.on || !a.car.model)) continue
      const p = pl ? pl.position : a.car.root.position, d = Math.hypot(p.x - x, p.z - z)
      if (d < r) out.push([d, sid])
    }
    return out.sort((p, q) => p[0] - q[0]).map(([, s]) => s)
  }

  /** THEIR DRIVER'S DOOR (pose Kind.Door — 2026-12-12): the moment their getting in or out begins, the same clip played
   *  on their walker at the door of what they get into — their car, or their plane where it stands (the nearer of the
   *  two to where they are) — the door swung with the hand, as a passenger's (SeatMove). Their pose turns to the car's
   *  (in) or to walking (out) as it ends; a move still playing then plays out (`seated` holds it). */
  private doorStep(a: Avatar, kind: number, out: boolean): void {
    const way = kind === Kind.Door ? (out ? 2 : 1) : 0
    if (way === a.doorWas) return
    // (their car's model still loading — they changed cars, the wrecker and back: 2026-12-13, the clip was played at the
    //  last car's seat, up on the roof of this one — waited for, 1.5 s at most)
    const m0 = a.car.model
    if (way && m0 && a.car.id && m0.id !== a.car.id && (a.doorWait = (a.doorWait ?? 0) + 1) < 90) return
    a.doorWait = 0
    a.doorWas = way
    a.doorEnded = false
    if (!way || a.move || !a.hero) return
    const hero = a.hero, p = a.pos
    let best: { car: SeatCar; spot: SeatSpot } | null = null, bd = 5
    const m = a.car.model, spot = m ? driverSpot(m) : null
    if (spot && a.car.root.userData.on) {
      const car: SeatCar = { root: a.car.root, setDoor: (k, v) => a.car.setDoor(k, v) }
      const d = seatWorld(car, spot).distanceTo(p)
      if (d < bd) { bd = d; best = { car, spot } }
    }
    const pl = a.plane
    if (pl && pl.root.visible && remotePlane.pilot) {
      const car: SeatCar = { root: pl.root, setDoor: pl.setDoor }, spot = remotePlane.pilot()
      const d = seatWorld(car, spot).distanceTo(p)
      if (d < bd) { bd = d; best = { car, spot } }
    }
    if (!best) return
    a.drives = null
    // (the ground beside the door, through the car itself — its own solid was taken for the ground: up on its roof)
    const skip = best.car.root === a.car.root ? a.solidCar?.body : a.solidPlane?.body
    const ground = (x: number, z: number, above: number) => this.physics.surface(x, z, this.map().height(x, z), above, skip)
    a.move = new SeatMove(hero, best.car, best.spot, way === 1 ? 'enter' : 'exit', ground, () => { a.doorEnded = true })
  }

  /** A PASSENGER drawn in the car they sit in — getting in or out played as it changes (Seats.ts). */
  private seated(a: Avatar): boolean {
    const S = this.session, st = S.seats.get(a.r.sid) ?? null, hero = a.hero
    if (!hero) { if (st) void this.people(a); return !!st }
    const ground = this.ground ?? ((x: number, z: number) => this.map().height(x, z))
    if (a.move) {
      // (never more than 6 s: then as if played through — 2026-12-12)
      if (a.move.age > 6) a.move.end()
      a.move.step()
      if (a.move.done) a.move = null
      else return true
    }
    if (st) {
      const host = this.seatHost(st.to), spot = host?.seats.find((s) => s.seat === st.seat)
      if (!host || !spot) { if (hero.visible && !hero.seated) hero.hide(); return true }
      const same = a.seatAt && a.seatAt.to === st.to && a.seatAt.seat === st.seat
      // (the Kestrel's own clips for its front door — loaded the first time they're needed; till then, a car's)
      if (host.id === 'kestrel' && !a.climbPlane && this.urls.plane) { a.climbPlane = true; void hero.loadClips(this.urls.plane) }
      if (!same) {
        // (in by its door — they were walking up to it, near and drawn: the clip; else seated at once)
        const door = seatWorld(host.car, spot)
        const near = hero.visible && !hero.seated && Math.hypot(hero.pos.x - door.x, hero.pos.z - door.z) < 6
        a.seatAt = { to: st.to, seat: st.seat, root: host.car.root }
        if (near) a.move = new SeatMove(hero, host.car, spot, 'enter', ground, () => {})
        else sitAt(hero, host.car, spot)
      } else if (!hero.seated && !a.move) sitAt(hero, host.car, spot)
      else if (a.seatAt && a.seatAt.root !== host.car.root) { a.seatAt.root = host.car.root; sitAt(hero, host.car, spot) }
      a.pos.copy(seatWorld(host.car, spot))
      return true
    }
    if (a.seatAt) {
      // (out: by their door, if the car is drawn — the clip; their walking poses take over after)
      const was = a.seatAt
      a.seatAt = null
      const host = this.seatHost(was.to), spot = host?.seats.find((s) => s.seat === was.seat)
      if (host && spot && hero.seated) { a.move = new SeatMove(hero, host.car, spot, 'exit', ground, () => {}); return true }
    }
    // (still telling us they sit — their own clip out still playing there: left standing where ours put them)
    return a.kind === Kind.Seat && !hero.seated
  }

  /** Every frame (after our own update): everyone posed where the session says they are. */
  /** (the cost A/B — scripts/harness/coopcost.mjs) nobody drawn or posed */
  off = false
  /** (reconnected — Session.epoch) everyone made again: their cars, dents, weapons and seats come again */
  private epoch = 0

  update(dt: number): void {
    if (this.off) return
    const S = this.session
    if (S.epoch !== this.epoch) {
      this.epoch = S.epoch
      for (const a of this.avatars.values()) this.drop(a)
      this.avatars.clear()
      this.pendingDents.clear()
    }
    for (const [sid, a] of this.avatars) if (!S.remotes.has(sid)) { this.drop(a); this.avatars.delete(sid) }
    const s = this.s, now = performance.now()
    for (const r of S.remotes.values()) {
      const t = S.drawTickOf(r, now)
      let a = this.avatars.get(r.sid)
      if (!a) this.avatars.set(r.sid, (a = this.make(r)))
      const me = r.tracks.get(Slot.Player), parked = r.tracks.get(Slot.ParkedCar)
      a.shown = !!me?.last
      if (!me?.last) { a.kind = -1; continue }
      me.at(t, s)
      const kind: number = s.kind
      const chuting = kind === Kind.Foot && !!((me.last.flags ?? 0) & FLAG_HITCHED)
      // (their plane left in the air — they jumped: coasting on with whoever sat in it)
      //  (a jump's first poses may come before its parachute's flag: any way out of a plane flown fast and high but its
      //  door — out of it in the air is a jump)
      if (a.kindWas === Kind.Plane && kind !== Kind.Plane && kind !== Kind.Door) this.planeLeft(a)
      a.kindWas = kind
      a.kind = kind
      a.pos.set(s.p[0], s.p[1], s.p[2])
      this.qq.set(s.q[0], s.q[1], s.q[2], s.q[3])
      this.v.set(0, 0, -1).applyQuaternion(this.qq)
      a.heading = Math.atan2(-this.v.x, -this.v.z)
      // (sat on a bench: the pose rolled about the way they face — its up leant sideways; a heading or an aim never is)
      const sits = kind === Kind.Foot && (() => { const u = this.v2.set(0, 1, 0).applyQuaternion(this.qq); return Math.abs(u.x * Math.cos(a.heading) - u.z * Math.sin(a.heading)) > Math.sin(SIT_ROLL / 2) })()
      // (on foot, aimed: the rotation carries the aim's pitch too)
      const pitch = Math.asin(Math.max(-1, Math.min(1, this.v.y)))
      // (driving too: their walker sits at its wheel — seen through the windows, from the seat beside them)
      if (kind === Kind.Foot || kind === Kind.Moto || kind === Kind.Seat || kind === Kind.Jeep || kind === Kind.E30 || kind === Kind.Climb || kind === Kind.Door) void this.people(a)
      // (their plane drawn near: the Kestrel's door clips loaded for their walker before they climb in or out of it)
      if (a.plane && a.hero && !a.climbPlane && this.urls.plane && a.plane.root.visible) { a.climbPlane = true; void a.hero.loadClips(this.urls.plane) }
      // THEIR PLANE (Plane.ts): flown (Kind.Plane) — the Kestrel at its CG, turned as it flies, its prop a blur; or
      // standing where they left it (Slot.Plane — landed somewhere, or in its bay); broken as their `pdmg` says
      const pk = r.tracks.get(Slot.Plane), flown = kind === Kind.Plane
      // (parked where OURS stands — left in one another's place: ours wins, theirs not drawn nor solid here)
      let onOurs = false
      if (!flown && pk?.live(t)) { pk.at(t, this.pp); const o = remotePlane.ours?.(); onOurs = !!o && Math.hypot(this.pp.p[0] - o.x, this.pp.p[2] - o.z) < 9 }
      if ((flown || pk?.live(t)) && !onOurs) {
        if (!a.plane && remotePlane.make) { a.plane = remotePlane.make(); if (a.plane) this.scene.add(a.plane.root, a.plane.debris) }
        if (a.plane) {
          const R = a.plane.root, v = a.planeV, ps = this.pp
          if (!flown) pk!.at(t, ps)
          const p = flown ? s.p : ps.p, q = flown ? s.q : ps.q
          // (moved this frame — a pose held while the next is awaited, a jump's, is no slowing down)
          const movedNow = flown && Number.isFinite(v.px) && Math.hypot(p[0] - v.px, p[1] - v.py, p[2] - v.pz) > 0.02
          R.visible = a.plane.debris.visible = true; R.position.set(p[0], p[1], p[2]); R.quaternion.set(q[0], q[1], q[2], q[3]); R.updateMatrixWorld(true)
          if (movedNow && dt > 1e-4) {
            // (a jump — a teleport — not a speed: farther than the fastest a plane goes in the frame's time and 40 m; a long
            //  frame — a slow device, four tabs — moved it more than 40 m and its speed read 0)
            const jx = p[0] - v.px, jy = p[1] - v.py, jz = p[2] - v.pz, d = Math.hypot(jx, jy, jz), k = d < Math.max(40, 140 * dt) ? 1 / dt : 0
            v.v += (d * k - v.v) * 0.3; v.vx += (jx * k - v.vx) * 0.3; v.vy += (jy * k - v.vy) * 0.3; v.vz += (jz * k - v.vz) * 0.3
            v.still = 0
          } else if (!flown) { v.v = v.vx = v.vy = v.vz = 0 }
          // (a frame or two held while the next pose is awaited is no stop — still for a quarter second, it has stopped:
          //  a passenger waiting to get out once it's down reads this)
          else if ((v.still += dt) > 0.25) { v.v = v.vx = v.vy = v.vz = 0 }
          v.px = p[0]; v.py = p[1]; v.pz = p[2]
          if (!flown) v.px = NaN
          a.plane.flying(flown, dt)
          a.plane.damage(r.pdmg, v)
          if (movedNow) {
            const L = (a.planeLast ??= { p: new GFX.Vector3(), q: new GFX.Quaternion(), v: new GFX.Vector3(), at: 0, agl: 0 })
            L.p.copy(R.position); L.q.copy(R.quaternion); L.v.set(v.vx, v.vy, v.vz); L.at = performance.now(); L.agl = p[1] - this.map().height(p[0], p[2])
          }
          // (solid near us: our car, our walker, our own plane meet it — a mid-air collision is a blow on ours)
          const hulls = remotePlane.hulls
          if (hulls.length && this.ourDist(p[0], p[2]) < (a.solidPlane ? SOLID_FAR : SOLID_NEAR)) {
            const PR = this.physics.pw.R
            a.solidPlane = this.solid(a.solidPlane, 'plane', () => hulls.map((h) => PR.ColliderDesc.convexHull(h)).filter((d): d is RAPIER.ColliderDesc => !!d).map((d) => d.setCollisionGroups(group(Groups.Static, 0xffff)).setFriction(0.6)), p, q)
          } else a.solidPlane = this.unsolid(a.solidPlane)
        }
      } else if (a.plane) { a.plane.root.visible = a.plane.debris.visible = false; a.planeV.px = NaN; a.planeV.v = 0; a.solidPlane = this.unsolid(a.solidPlane) }
      // the car: driven (the player entity), their WRECKER standing while they're out of it (the trailer slot, kind Jeep —
      // their own car then in the parked slot, drawn as `own`), or parked (their second entity)
      const wtr = r.tracks.get(Slot.Trailer), wrk = !!r.own && kind !== Kind.Jeep && kind !== Kind.E30 && !!wtr?.live(t) && wtr.last?.kind === Kind.Jeep
      // (a car changing hands — ours now: theirs not drawn here — hideCar)
      const hideC = this.hidden.size > 0 && this.carHidden(r.sid, a, kind, !!parked?.live(t) && !r.own)
      if (hideC) a.pr.on = false
      else if (kind === Kind.Jeep || kind === Kind.E30) {
        // (in THEIR paint — what their garage has, else the car's own: the same on every screen, 2026-11-28)
        { const id = kind === Kind.Jeep ? r.car || 'offroader' : 'e30'; void a.car.setCar(id, r.paint || carPaint(id)) }
        // (pushed by ours: drawn so at once — docs/PUSH.md)
        this.pushStep(a, dt, a.heading, s.speed < 0.5)
        const o = this.shoved(a, s.p, s.q)
        a.car.pose(o.p, o.q, s.speed, dt)
      } else if (wrk) {
        const ps = this.ps
        wtr!.at(t, ps)
        { const id = r.car || 'wrecker'; void a.car.setCar(id, r.paint || carPaint(id)) }
        this.qq.set(ps.q[0], ps.q[1], ps.q[2], ps.q[3]); this.v.set(0, 0, -1).applyQuaternion(this.qq)
        this.pushStep(a, dt, Math.atan2(-this.v.x, -this.v.z), true)
        const o = this.shoved(a, ps.p, ps.q)
        a.car.pose(o.p, o.q, 0, dt)
      } else if (parked?.live(t) && !r.own) {
        const ps = this.ps
        parked.at(t, ps)
        { const id = ps.kind === Kind.E30 ? 'e30' : r.car || 'offroader'; void a.car.setCar(id, r.paint || carPaint(id)) }
        this.qq.set(ps.q[0], ps.q[1], ps.q[2], ps.q[3]); this.v.set(0, 0, -1).applyQuaternion(this.qq)
        this.pushStep(a, dt, Math.atan2(-this.v.x, -this.v.z), true)
        const o = this.shoved(a, ps.p, ps.q)
        a.car.pose(o.p, o.q, 0, dt)
      } else a.pr.on = false
      a.car.root.userData.on = !hideC && (kind === Kind.Jeep || kind === Kind.E30 || wrk || (!r.own && !!parked?.live(t))) && !this.session.garageOf(r.sid) && !this.inBay?.(a.car.root.position.x, a.car.root.position.z)
      { const p = this.pendingDents.get(r.sid), dm = this.damageOf(a)
        if (p && dm) { if (!p.car || p.car === a.car.id) for (const d of p.q) blow(dm, ...d); this.pendingDents.delete(r.sid) } }
      // (their car's own shape — its panels, not the box round its mirrors and bars: Vehicle.carSolid, as the enemy's)
      const shape = a.car.shape, box = a.car.box, R = this.physics.pw.R
      // (how fast their car goes, as drawn: eased over a few frames — carBoxes)
      { const cp = a.car.root.position, v = a.carV
        if (dt > 1e-4 && Number.isFinite(v.px)) { const jx = cp.x - v.px, jz = cp.z - v.pz; if (jx * jx + jz * jz < 25) { v.x += (jx / dt - v.x) * 0.35; v.z += (jz / dt - v.z) * 0.35 } else v.x = v.z = 0 }
        v.px = cp.x; v.pz = cp.z }
      const cd = this.ourDist(a.car.root.position.x, a.car.root.position.z)
      if (a.car.root.userData.on && (shape || box) && cd < (a.solidCar ? SOLID_FAR : SOLID_NEAR)) {
        const cp = a.car.root.position, cq = a.car.root.quaternion
        // (PUSHED: never set back against the push — 2026-12-11, `coopram.mjs` at 144 Hz: a push moves the solid in
        //  its own step, a step's worth; the next frame's pose has moved it only a frame's — 7 ms of the step's 16.7 —,
        //  and set there the solid stepped back INTO ours: hers stopped dead by a T-bone, a parked car hardly moved. It
        //  waits for the pose instead. The drawn car is left as it is: drawn ahead, ours follows it into theirs on
        //  their screen — wedged under, rolled over)
        const sp = this.sp; sp[0] = cp.x; sp[1] = cp.y; sp[2] = cp.z
        { const pr = a.pr, b = a.solidCar?.body, pv = Math.hypot(pr.vx, pr.vz)
          if (pr.on && b && pv > 0.05) { const t = b.translation(), back = ((cp.x - t.x) * pr.vx + (cp.z - t.z) * pr.vz) / pv; if (back < 0 && back > -0.5) { sp[0] -= (back * pr.vx) / pv; sp[2] -= (back * pr.vz) / pv } } }
        a.solidCar = this.solid(a.solidCar, `car:${a.car.id}:${shape ? 'shape' : 'box'}`, () => (shape ? carSolid(R, shape, 0.8) : R.ColliderDesc.cuboid(box!.h.x, box!.h.y, box!.h.z).setTranslation(box!.c.x, box!.c.y, box!.c.z)), sp, [cq.x, cq.y, cq.z, cq.w], () => {
          const bb = box ?? { c: { x: 0, z: 0 }, h: { x: 1, z: 2.3 } }, fw = this.v2.set(0, 0, -1).applyQuaternion(cq), h = Math.atan2(-fw.x, -fw.z)
          const c = Math.cos(h), sn = Math.sin(h)
          return this.clear(cp.x + bb.c.x * c + bb.c.z * sn, cp.z - bb.c.x * sn + bb.c.z * c, h, bb.h.x, bb.h.z)
        }, a.carV)
      } else a.solidCar = this.unsolid(a.solidCar)
      // THE CAR THEY LEFT STANDING (their wrecker taken): drawn where they left it, solid near us
      if (r.own && parked?.live(t)) {
        if (!a.own) { a.own = new RemoteCar(this.map(), this.atmos, this.shadow, this.farGrid); a.own.damageOn = DAMAGE_ON; this.scene.add(a.own.root, a.own.shadow) }
        const po = this.pOwn, oc = a.own
        parked.at(t, po)
        void oc.setCar(r.own, r.ownPaint || carPaint(r.own))
        oc.pose(po.p, po.q, 0, dt)
        oc.root.userData.on = !this.session.garageOf(r.sid) && !this.inBay?.(po.p[0], po.p[2])
        const os = oc.shape, ob = oc.box
        if (oc.root.userData.on && (os || ob) && this.ourDist(po.p[0], po.p[2]) < (a.solidOwn ? SOLID_FAR : SOLID_NEAR))
          a.solidOwn = this.solid(a.solidOwn, `own:${oc.id}:${os ? 'shape' : 'box'}`, () => (os ? carSolid(R, os, 0.8) : R.ColliderDesc.cuboid(ob!.h.x, ob!.h.y, ob!.h.z).setTranslation(ob!.c.x, ob!.c.y, ob!.c.z)), po.p, po.q)
        else a.solidOwn = this.unsolid(a.solidOwn)
      } else if (a.own) { a.own.root.userData.on = false; a.solidOwn = this.unsolid(a.solidOwn) }
      const md = this.ourDist(s.p[0], s.p[2])
      if (md > (a.solidMe ? SOLID_FAR : SOLID_NEAR)) a.solidMe = this.unsolid(a.solidMe)
      // (their walker blocks OUR WALKER only — 2026-11-28: as a kinematic body it met our car too, and one walking up to
      //  its door to ride with us shoved the two tonnes of it along, or over on its side)
      else if (kind === Kind.Foot) a.solidMe = this.solid(a.solidMe, 'foot', () => [R.ColliderDesc.capsule(0.55, 0.3).setTranslation(0, 0.85, 0).setCollisionGroups(group(Groups.Static, Groups.Player)).setFriction(0.8)], s.p, [0, 0, 0, 1], () => this.clear(s.p[0], s.p[2], 0, 0.3, 0.3))
      else if (kind === Kind.Moto) a.solidMe = this.solid(a.solidMe, 'moto', () => R.ColliderDesc.cuboid(0.3, 0.55, 1.0).setTranslation(0, 0.6, 0), s.p, s.q, () => this.clear(s.p[0], s.p[2], a.heading, 0.3, 1.0))
      else a.solidMe = this.unsolid(a.solidMe)
      // their TRAILER: where they say, its wheels turning by how far it went, its jockey wheel up when it's hitched
      const tt = r.tracks.get(Slot.Trailer)
      if (tt?.live(t) && tt.last?.kind !== Kind.Jeep) {
        if (!a.trailer && !a.trailerLoading) {
          a.trailerLoading = true
          const m = new TrailerModel()
          void m.load(this.atmos, this.shadow, this.farGrid).then(() => { a.trailer = m; this.scene.add(m.root) })
        }
        const ps = this.ps
        tt.at(t, ps)
        if (a.trailer) {
          const m = a.trailer
          m.root.visible = true
          m.root.position.set(ps.p[0], ps.p[1], ps.p[2]); m.root.quaternion.set(ps.q[0], ps.q[1], ps.q[2], ps.q[3]); m.root.updateMatrixWorld(true)
          const d = Number.isNaN(a.trailerAt.x) ? 0 : this.v.set(0, 0, -1).applyQuaternion(m.root.quaternion).dot(this.v2.copy(m.root.position).sub(a.trailerAt))
          a.trailerAt.copy(m.root.position)
          m.animate(d, !!((tt.last?.flags ?? 0) & FLAG_HITCHED), dt)
        }
        const R = this.physics.pw.R
        if (this.ourDist(ps.p[0], ps.p[2]) > (a.solidTr ? SOLID_FAR : SOLID_NEAR)) a.solidTr = this.unsolid(a.solidTr)
        else a.solidTr = this.solid(a.solidTr, 'trailer', () => R.ColliderDesc.cuboid(TRAILER.bedW / 2, 0.25, TRAILER.bedL / 2).setTranslation(0, TRAILER.floor + 0.05, 0), ps.p, ps.q, () => { const fw = this.v2.set(0, 0, -1).applyQuaternion(this.qq.set(ps.q[0], ps.q[1], ps.q[2], ps.q[3])); return this.clear(ps.p[0], ps.p[2], Math.atan2(-fw.x, -fw.z), TRAILER.bedW / 2, TRAILER.bedL / 2) })
      } else {
        if (a.trailer) a.trailer.root.visible = false
        a.solidTr = this.unsolid(a.solidTr)
      }
      const hero = a.hero, moto = a.moto
      // A PASSENGER: in the car they sit in, getting in or out as it changes — their walker is that, not their poses
      if (hero) this.doorStep(a, kind, !!((me.last.flags ?? 0) & FLAG_HITCHED))
      const inSeat = this.seated(a)
      if (moto) {
        if (kind === Kind.Moto) {
          moto.puppet(s.p[0], s.p[1], s.p[2], s.q[0], s.q[1], s.q[2], s.q[3], a.heading)
          if (hero && !hero.ridingOn(moto.root)) hero.rideOn(moto)
        } else if (moto.root.visible) { moto.root.visible = moto.shadowMesh.visible = false }
      }
      if (hero) {
        // (sat on a bench, then in a car or up a ladder — an event's start took them off it: not stood up from it
        //  the next time they are on foot)
        if ((kind !== Kind.Foot || inSeat) && (a.sitOn || a.sitUpT)) { a.sitOn = false; a.sitUpT = 0 }
        if (inSeat) { /* (Seats.ts has them) */ }
        else if (chuting) { this.chuteStep(a, hero, s.p, !!((me.last.flags ?? 0) & FLAG_AIM), dt); a.drives = null; a.landT = 0 }
        // (down from under the canopy: the landing's steps played where they touched, then walked as their poses say)
        else if (kind === Kind.Foot && (a.chuteOpen ?? 0) > 0.5 && !a.landT && hero.playing === 'chute_hang') { a.chute?.hide(); a.chuteOpen = 0; a.landT = 1.35; hero.stage(s.p[0], s.p[1], s.p[2], a.heading); hero.play('chute_land', { fade: 0.15 }) }
        else if (kind === Kind.Foot && (a.landT ?? 0) > 0) { a.landT = Math.max(0, (a.landT ?? 0) - dt); if (!a.landT) hero.puppet(s.p[0], s.p[1], s.p[2], a.heading, s.speed, dt) }
        else if (sits) { this.sitStep(a, hero, s.p); a.drives = null }
        else if (kind === Kind.Foot && a.sitOn) { a.sitOn = false; a.sitUpT = 1.45; hero.play('sit_up', { fade: 0.2 }) }
        else if (kind === Kind.Foot && (a.sitUpT ?? 0) > 0) { a.sitUpT = Math.max(0, (a.sitUpT ?? 0) - dt); if (!a.sitUpT) hero.puppet(s.p[0], s.p[1], s.p[2], a.heading, s.speed, dt) }
        else if (kind === Kind.Foot) { hero.puppet(s.p[0], s.p[1], s.p[2], a.heading, s.speed, dt); a.drives = null; a.climbY = NaN }
        else if (kind === Kind.Door) {
          // (the door's clip played and done before their pose said so — held as it ended: seated, or stood by the
          //  door; none could be played — their car not drawn here yet: walked as on foot)
          if (!a.doorEnded) { hero.puppet(s.p[0], s.p[1], s.p[2], a.heading, 0, dt); a.drives = null }
        }
        else if (kind === Kind.Climb) {
          // ON A TOWER'S LADDER (Climb.ts): the ladder's clip by how high they are over the ground at its foot — up or
          // down by which way they're going
          if (!a.climbClips && this.urls.climb) { a.climbClips = true; void hero.loadClips(this.urls.climb) }
          const y = s.p[1], down = !Number.isNaN(a.climbY) && y < a.climbY - 0.002
          a.climbY = y
          hero.stage(s.p[0], y, s.p[2], a.heading)
          const k = (y - this.map().height(s.p[0], s.p[2]) - 0.07) / CYCLE
          hero.scrub(down ? 'ladder_down' : 'ladder_up', down ? -k : k)
          a.drives = null
        }
        else if ((kind === Kind.Jeep || kind === Kind.E30) && a.car.model) {
          // AT THE WHEEL of their car, as ours sits in ours: the hips by the steering wheel, the hands on its rim
          if (a.drives !== a.car.model || !hero.sittingIn(a.car.root)) {
            const d = a.car.driverPlace()
            if (d) { hero.sitIn(a.car.root, d.hips, d.hands); a.drives = a.car.model }
          }
        } else if (kind !== Kind.Moto && hero.visible) { hero.hide(); a.drives = null }
        // (what they hold: raised when they aim, at the pitch their pose carries — set before they're posed)
        const aimed = kind === Kind.Foot && !chuting && !!((me.last.flags ?? 0) & FLAG_AIM)
        if (!chuting && a.chute && (a.chute.canopy.visible || a.chute.pack.visible) && !a.landT) { a.chute.hide(); a.chuteOpen = 0 }
        // (ANIMATION LOD: the skeleton posed every frame near, every 2nd beyond 30 m, every 4th beyond 80 m, never out of
        //  view — a frame's skipped time carried to the next; its place kept up every frame)
        a.animDt += dt
        //  — a door's clip (a.move) out of view moves on all the same, every 8th: left frozen it never ended — 2026-12-12)
        const every = !a.inView ? (a.move ? 8 : 0) : a.camDist < 30 ? 1 : a.camDist < 80 ? 2 : 4
        this.armBefore(a, dt, aimed, pitch)
        if (hero.visible && every && ++a.animN >= every) { hero.update(a.animDt); a.animDt = 0; a.animN = 0 }
        else if (hero.visible) { hero.root.position.copy(hero.pos); hero.root.updateMatrixWorld(true) }
      }
      this.armAfter(a)
      if (Math.round(r.hp) !== a.hpShown) {
        a.hpShown = Math.round(r.hp)
        a.hpBar.style.display = r.hp < 100 ? 'block' : 'none'
        a.hpBar.style.width = `${Math.max(0, r.hp) * 0.6}px`
      }
    }
    // (the passengers placed again now every car has moved — one of them posed before the car they sit in was a frame
    //  behind it: 0.3 m at 60 km/h)
    for (const a of this.avatars.values()) if (a.seatAt && !a.move && a.hero?.seated) a.hero.update(0)
    this.coast(dt)
    this.seatsWas.clear()
    for (const [k, v] of S.seats) this.seatsWas.set(k, v)
  }

  /** Drawn only what's in view and not behind the hills; the name tags placed. */
  cull(view: GFX.Frustum, horizon: Horizon, camera: GFX.PerspectiveCamera, w: number, h: number, you?: GFX.Vector3): void {
    if (this.off) {
      for (const a of this.avatars.values()) {
        a.car.root.visible = a.car.shadow.visible = false
        if (a.hero) a.hero.root.visible = a.hero.shadowMesh.visible = false
        if (a.moto) a.moto.root.visible = a.moto.shadowMesh.visible = false
        a.tag.style.display = "none"
      }
      return
    }
    for (const a of this.avatars.values()) {
      a.car.cull(view, horizon, !!a.car.root.userData.on && a.shown)
      a.own?.cull(view, horizon, !!a.own.root.userData.on && a.shown)
      if (a.hero?.visible) a.hero.cull(view, horizon)
      if (a.moto && a.kind === Kind.Moto) a.moto.cull(view, horizon)
      // the tag: over the head / the roof, its size and fade by the distance
      const d = a.shown ? camera.position.distanceTo(a.pos) : Infinity
      a.camDist = d
      // (its steering wheel: drawn near — its driver's hands on it)
      a.car.near = a.car.root.visible && camera.position.distanceTo(a.car.root.position) < 25
      // (its dials and levers: drawn close — its passenger, someone at its door)
      a.car.close = a.car.near && camera.position.distanceTo(a.car.root.position) < 7
      // (the events' gear they wear, on their car — as last told, `look`)
      a.car.setGear(a.r.gear)
      a.inView = !!(a.hero?.root.visible || a.moto?.root.visible)
      // (the hider's name: within 30 m of YOU, the seeker — not of the camera, a chase camera's 6–9 m behind: 2026-12-03,
      //  at 21 m a seeker's camera stood 30 m off and the name never showed)
      const far = a.r.sid === this.hide ? (you && a.shown ? you.distanceTo(a.pos) : d) > HIDE_NAME : d > TAG_FAR
      if (far) { if (a.tag.style.display !== 'none') a.tag.style.display = 'none'; continue }
      this.v.copy(a.pos)
      this.v.y += a.kind === Kind.Foot ? 2.3 : a.kind === Kind.Moto ? 2.2 : 2.9
      this.v.project(camera)
      if (this.v.z > 1 || Math.abs(this.v.x) > 1.2 || Math.abs(this.v.y) > 1.2) { if (a.tag.style.display !== 'none') a.tag.style.display = 'none'; continue }
      if (a.tag.style.display === 'none') a.tag.style.display = ''
      // (their ranger title, as last told — `look`)
      const tt = TITLE_NAMES[a.r.title] ?? '', te = a.tag.firstElementChild as HTMLElement
      if (te.textContent !== tt) te.textContent = tt
      const x = (this.v.x * 0.5 + 0.5) * w, y = (-this.v.y * 0.5 + 0.5) * h
      const k = Math.max(0.55, Math.min(1, 60 / Math.max(d, 1)))
      a.tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${k.toFixed(3)})`
      a.tag.style.opacity = (1 - Math.max(0, (d - TAG_FAR * 0.6) / (TAG_FAR * 0.4))).toFixed(2)
      const label = d < 40 ? '' : `${Math.round(d)} m`
      if (a.dist.textContent !== label) a.dist.textContent = label
    }
  }

  dispose(): void {
    this.physics.pw.afterSteps.delete(this.stepped)
    this.unlisten()
    this.armsGroup.removeFromParent()
    for (const a of this.avatars.values()) this.drop(a)
    this.avatars.clear()
    this.layer.remove()
  }
}
