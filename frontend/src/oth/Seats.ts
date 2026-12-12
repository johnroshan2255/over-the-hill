import * as GFX from './gfx'
import { type CarDoor, driverDoor } from '../assets/loadModels'
import type { Character, ClipName } from './Character'

/**
 * THE PASSENGER SEATS (2026-11-28 — the user: "sit in another player's car: open the door; if there's a seat in the back
 * open the back door, and if the back left is taken the back right — like GTA"): a car's seats come from its doors —
 * the driver's (the front left: its owner's), SEAT 1 the front passenger's (the front right), SEAT 2 the back left and
 * SEAT 3 the back right where the car has back doors (the off-roader, the wagons, the boar — five of the 21). Getting in
 * takes the first free of 1, 2, 3.
 *
 * Getting in or out is the driver's own clips (Mixamo's, climbing in on the left): on the right-hand side, the same
 * clips mirrored (Character.mirrorClip) — the door opened and shut by the hand in step with the clip, as the driver's.
 * The same moves play on our walker (main.ts) and on another player's (Remotes.ts), each at the car's seat.
 */
export interface SeatSpot {
  /** 1 front passenger, 2 back left, 3 back right */
  seat: number
  /** its door: the model's index */
  door: number
  /** −1 the left side, 1 the right */
  side: number
  /** the hips, car space */
  hips: GFX.Vector3
  /** a plane's seat by a door with a step on the gear leg below it: in and out by the Kestrel's own clips (fight.py
   *  SET=plane), not a car's */
  plane?: boolean
}

/** A car's passenger seats (seat 1, then the back ones it has), car space. `hipY`: the seat's height where the
 *  catalogue says (the driver's — `seatHip`). */
export function seatsOf(m: { doors: CarDoor[] }, hipY?: number): SeatSpot[] {
  const drv = driverDoor(m)
  if (!drv) return []
  const side = (s: number) => m.doors.filter((d) => d.side === s).sort((a, b) => a.hinge[2] - b.hinge[2])
  const L = side(-1), R = side(1)
  const out: SeatSpot[] = []
  const spot = (seat: number, d: CarDoor | undefined) => {
    if (!d) return
    // (in from the door's sill as the driver's seat is from his: half a metre in, a little behind the door's middle)
    const hips = new GFX.Vector3(d.hinge[0] - d.side * 0.42, hipY ?? d.hinge[1] + d.bottom + 0.42, d.hinge[2] + d.length * (seat === 1 ? 0.62 : 0.55))
    out.push({ seat, door: m.doors.indexOf(d), side: d.side, hips })
  }
  spot(1, R[0])
  spot(2, L[1])
  spot(3, R[1])
  return out
}

/** THE DRIVER'S SEAT as a seat (seat 0, the front left door — 2026-12-12: another player's driver, and the companion
 *  at his own wheel, in and out by the door's clip as a passenger is): its hips where ours sit (Vehicle.driverDoor). */
export function driverSpot(m: { doors: CarDoor[] }): SeatSpot | null {
  const d = driverDoor(m)
  if (!d) return null
  return { seat: 0, door: m.doors.indexOf(d), side: d.side, hips: new GFX.Vector3(d.hinge[0] + 0.42, d.hinge[1] + d.bottom + 0.42, d.hinge[2] + d.length * 0.62) }
}

/** The first free seat of `seats` — taken: the seat numbers in use. */
export function firstFree(seats: SeatSpot[], taken: Set<number>): SeatSpot | null {
  for (const n of [1, 2, 3]) { const s = seats.find((q) => q.seat === n); if (s && !taken.has(n)) return s }
  return null
}

/** The car a move is played at: where it stands, and its doors. */
export interface SeatCar {
  root: GFX.Object3D
  setDoor(k: number, v: number): void
}

const smooth = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
const rot = (x: number, z: number, h: number): [number, number] => [x * Math.cos(h) + z * Math.sin(h), -x * Math.sin(h) + z * Math.cos(h)]
const _v = new GFX.Vector3()
/** The car's heading (its forward is −z). */
export function headingOf(root: GFX.Object3D): number {
  _v.set(0, 0, -1).applyQuaternion(root.quaternion)
  return Math.atan2(-_v.x, -_v.z)
}
/** A seat's hips in the world. */
export function seatWorld(car: SeatCar, s: SeatSpot, out = new GFX.Vector3()): GFX.Vector3 {
  return out.copy(s.hips).applyQuaternion(car.root.quaternion).add(car.root.position)
}
/** Where one stands to get in by seat `s`'s door (the clip's start) — world. */
export function doorStand(hero: Character, car: SeatCar, s: SeatSpot): { x: number; z: number; heading: number } {
  const clip = clipOf(hero, 'enter', s)
  const h = headingOf(car.root), hs = h + (s.side > 0 ? Math.PI / 2 : -Math.PI / 2)
  // (where the clip is staged: its end's hips land on the seat — main.ts walks him there, as to the driver's door)
  const seat = seatWorld(car, s), e = hero.hipsAt(clip, 1)
  const [ex, ez] = rot(e[0], e[2], hs)
  return { x: seat.x - ex, z: seat.z - ez, heading: hs }
}

function clipOf(hero: Character, way: 'enter' | 'exit', s: SeatSpot): ClipName {
  const pl = s.plane && hero.has(way === 'enter' ? 'plane_enter' : 'plane_exit')
  const base: ClipName = pl ? (way === 'enter' ? 'plane_enter' : 'plane_exit') : way === 'enter' ? 'car_enter' : 'car_exit'
  if (s.side < 0) return base
  const r: ClipName = pl ? (way === 'enter' ? 'plane_enter_r' : 'plane_exit_r') : way === 'enter' ? 'car_enter_r' : 'car_exit_r'
  return hero.mirrorClip(base, r) ? r : base
}
/** WHEN IN EACH CLIP (its progress 0 … 1): the door opening [a, b], shutting [c, d], the body carried up or down [e, f]
 *  — the car's clips' (the hand on the door — 2026-11-05) and the Kestrel's (fight.py SET=plane: their frames / 114, / 96) */
export const DOOR_TIMES: Record<string, { enter: number[]; exit: number[] }> = {
  car: { enter: [0.12, 0.3, 0.6, 0.75, 0.36, 0.55], exit: [0.07, 0.27, 0.62, 0.74, 0.34, 0.55] },
  plane: { enter: [0.08, 0.18, 0.82, 0.9, 0.26, 0.76], exit: [0.09, 0.21, 0.78, 0.87, 0.44, 0.8] },
}
const timesOf = (clip: ClipName, way: 'enter' | 'exit') => DOOR_TIMES[clip.startsWith('plane_') ? 'plane' : 'car'][way]

/**
 * ONE GETTING IN OR OUT of a passenger seat, played on `hero` (ours, or another player's walker) at `car`: `step` it
 * every frame till it says it's done. In: the clip from beside the door to the seat, the door pulled open and shut,
 * then seated (the hands on the knees); out: from the seat to beside the door, then `onOut` with where he stands.
 */
export class SeatMove {
  done = false
  /** (when it began — performance.now(); a move never plays on for ever: `age`, `end`) */
  private readonly t0 = performance.now()
  /** Seconds since it began. */
  get age(): number { return (performance.now() - this.t0) / 1000 }
  private readonly clip: ClipName
  private y0 = 0
  private y1 = 0
  private gy = 0
  private x0 = 0
  private z0 = 0
  private h = 0
  constructor(
    private readonly hero: Character,
    private readonly car: SeatCar,
    readonly spot: SeatSpot,
    readonly way: 'enter' | 'exit',
    ground: (x: number, z: number, above: number) => number,
    private readonly then: (at: { x: number; z: number; heading: number } | null) => void,
  ) {
    this.clip = clipOf(hero, way, spot)
    const h = (this.h = headingOf(car.root)), seat = seatWorld(car, spot)
    if (!hero.has(this.clip)) { this.finish(); return }
    if (way === 'enter') {
      // the clip starts facing the car's side and ends seated: its end put on the seat
      const hs = h + (spot.side > 0 ? Math.PI / 2 : -Math.PI / 2), e = hero.hipsAt(this.clip, 1)
      const [ex, ez] = rot(e[0], e[2], hs)
      this.x0 = seat.x - ex; this.z0 = seat.z - ez
      this.gy = ground(this.x0, this.z0, seat.y + 0.5)
      this.y1 = seat.y - e[1]
      this.h = hs
      hero.stage(this.x0, this.gy, this.z0, hs)
      hero.play(this.clip, { fade: 0.2, rate: 1.3, then: () => this.finish() })
    } else {
      // the clip starts seated: its hips put on the seat; it climbs out of the door
      const [hx, hy, hz] = hero.hipsAt(this.clip, 0), [ox, oz] = rot(hx, hz, h)
      this.x0 = seat.x - ox; this.z0 = seat.z - oz; this.y0 = seat.y - hy
      const e = hero.hipsAt(this.clip, 1), [ex, ez] = rot(e[0], e[2], h)
      this.gy = ground(this.x0 + ex, this.z0 + ez, seat.y + 1)
      hero.unseat()
      hero.stage(this.x0, this.y0, this.z0, h)
      hero.play(this.clip, { fade: 0, rate: 1.3, then: () => this.finish() })
    }
  }

  /** Each frame while it plays: the door with the hand, the body up into the seat (or down out of it). */
  step(): void {
    if (this.done) return
    const p = this.hero.progress, k = this.spot.door, [a, b, c, d, e, f] = timesOf(this.clip, this.way)
    // (as the driver's: the hand pulls the door open, the body climbs in, the door shut — or pushed open, the body
    //  down, pushed shut from outside — when the clip's hand does it)
    this.car.setDoor(k, smooth((p - a) / (b - a)) * (1 - smooth((p - c) / (d - c))))
    if (this.way === 'enter') this.hero.pos.y = this.gy + (this.y1 - this.gy) * smooth((p - e) / (f - e))
    else this.hero.pos.y = this.y0 + (this.gy - this.y0) * smooth((p - e) / (f - e))
  }

  /** Ended now as if played through (it ran too long — a frozen clip, a lost frame): seated, or stood by the door. */
  end(): void { this.finish() }
  /** Stopped where it is (the car drove off): the door shut, nothing more told. */
  cancel(): void {
    if (this.done) return
    this.done = true
    this.car.setDoor(this.spot.door, 0)
  }

  private finish(): void {
    if (this.done) return
    this.done = true
    this.car.setDoor(this.spot.door, 0)
    if (this.way === 'enter') { sitAt(this.hero, this.car, this.spot); this.then(null); return }
    const tr = this.hero.travel(), [tx, tz] = rot(tr.dx, tr.dz, this.h)
    this.then({ x: this.x0 + tx, z: this.z0 + tz, heading: this.h + tr.yaw })
  }
}

/** Seated at `s` in `car` at once (the seated clip, the hands on the knees) — moved with the car. */
export function sitAt(hero: Character, car: SeatCar, s: SeatSpot): void {
  const hips = s.hips, knees: [GFX.Vector3, GFX.Vector3] = [new GFX.Vector3(hips.x - 0.17, hips.y + 0.1, hips.z - 0.36), new GFX.Vector3(hips.x + 0.17, hips.y + 0.1, hips.z - 0.36)]
  hero.sitIn(car.root, hips, () => knees)
}
