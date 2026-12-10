import * as GFX from './gfx'
import type { MapData } from './MapData'
import { onMouseLook } from './mouseLook'

/** What the camera follows (main.ts: the car, or the bike while riding): its place, and its heading and speed when there. */
export interface ChaseTarget {
  readonly pos: GFX.Vector3
  readonly sim: { readonly heading: number; readonly speed: number } | null | undefined
  /** The heading as drawn this frame (interpolated), when there is one — else sim.heading (the physics step's). */
  readonly yaw?: number
  /** (a plane) its pitch as drawn — the camera goes under it in a climb, over it in a dive (most of the way) */
  readonly pitch?: number
}

/**
 * The CHASE CAMERA: behind and above the car, swinging round after its heading with a little lag (so a slide shows),
 * pulled back a touch with speed. The MOUSE turns it just by moving (mouseLook.ts: pointer lock, a whole 360); a finger
 * drags it; it eases back behind the car 1.5 s after the last turn. ZOOM (3.5–40 m, eased): the mouse wheel, a two-finger pinch, the + / − keys and the on-screen + / − buttons
 * (`zoom`). Never under the ground.
 */
/** The lowest the camera goes round the car (its angle over the look point); turned on down past it, the camera stays
 *  there and its AIM tilts up instead — to the sky, ~88° at PITCH_MIN (2026-11-08, the user: "it still can't see the
 *  sky, I need to look 90° up"). */
const PITCH_LOW = -0.1
const PITCH_MIN = PITCH_LOW - 1.6

export class ChaseCam {
  private yaw = 0
  private orbit = 0
  private pitch = 0.22
  private dist = 9
  private distTo = 9
  private idle = 0
  private drag = false
  private lx = 0
  private ly = 0
  private readonly touches = new Map<number, { x: number; y: number }>()
  private pinch = 0
  enabled = true
  /** THE PLAYER'S OWN TURNS of the camera so far — px each way (the mouse's, a finger's drag), the zoom's steps in and
   *  out (the wheel, a pinch, + / −). Never the camera's own easing back behind the car: the first game's checklist
   *  (Tour.ts) ticks "look left" … "zoom out" off these. */
  readonly moved = { left: 0, right: 0, up: 0, down: 0, zin: 0, zout: 0 }
  private readonly look = new GFX.Vector3()
  /** The first solid thing (a slab stack, a formation) on the line from the look point out to the camera: its distance
   *  (m), or null — main.ts gives it the physics. The camera stops in front of it (2026-11-04: in among the desert's
   *  slab walls it went into the rock and showed its inside). */
  obstruct: ((ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, len: number) => number | null) | null = null
  /** The distance the rock last allowed (eased back out, never in: the camera snaps in front of a wall). */
  private room = 1e4
  /** 0 … 1: how far the camera has risen over the car (rock close behind it). */
  private lift = 0
  /** ON FOOT (main.ts, each frame): the rise over what's followed when something's close behind it held lower — 34°,
   *  not the car's 66° — on a rock slope the walker was seen from straight above (2026-11-29). */
  foot = false
  /** The nearest the camera comes to what it follows when something's in the way (m — main.ts: the plane's 6.5, its
   *  wings 11 m across; else 0). */
  minRoom = 0
  /** How high over the vehicle it looks (m): the car's 1.6, the bike's lower. */
  private lookH = 1.6
  private lookHNow = 1.6

  constructor(readonly camera: GFX.PerspectiveCamera, private readonly map: MapData, private readonly car: ChaseTarget, dom: HTMLElement) {
    dom.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest?.('.oth-touch') || e.pointerType === 'mouse') return
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.drag = this.touches.size === 1; this.lx = e.clientX; this.ly = e.clientY
      if (this.touches.size === 2) this.pinch = this.spread()
    })
    const up = (e: PointerEvent) => {
      this.touches.delete(e.pointerId)
      this.drag = false
      this.pinch = 0
    }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('pointermove', (e) => {
      const t = this.touches.get(e.pointerId)
      if (t) { t.x = e.clientX; t.y = e.clientY }
      if (!this.enabled) return
      // two fingers: PINCH to zoom (apart = closer)
      if (this.touches.size === 2 && this.pinch > 0) {
        const d = this.spread()
        if (d > 0) { this.zoom(this.pinch / d); this.pinch = d }
        return
      }
      if (!this.drag) return
      this.held = false
      this.count(e.clientX - this.lx, e.clientY - this.ly)
      this.orbit -= (e.clientX - this.lx) * 0.006
      this.pitch = GFX.MathUtils.clamp(this.pitch + (e.clientY - this.ly) * 0.004, PITCH_MIN, 1.2)
      this.lx = e.clientX; this.ly = e.clientY
      this.idle = 0
    })
    onMouseLook((dx, dy) => { if (this.enabled) this.turn(dx, dy) })
    dom.addEventListener('wheel', (e) => { if (this.enabled) this.zoom(e.deltaY > 0 ? 1.12 : 0.89) }, { passive: true })
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Equal' || e.code === 'NumpadAdd') this.zoom(0.85)
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.zoom(1.18)
    })
  }

  /** The mouse's turn (px) — mouseLook.ts calls it; a harness too. */
  turn(dx: number, dy: number): void {
    this.count(dx, dy)
    // (kept within ±π: round and round, the ease back behind the car takes the short way)
    const o = this.orbit - dx * 0.005
    this.orbit = Math.atan2(Math.sin(o), Math.cos(o))
    this.held = false
    this.pitch = GFX.MathUtils.clamp(this.pitch + dy * 0.0035, PITCH_MIN, 1.2)
    this.idle = 0
  }

  private count(dx: number, dy: number): void {
    const m = this.moved
    if (dx < 0) m.left -= dx; else m.right += dx
    if (dy < 0) m.up -= dy; else m.down += dy
  }

  /** How far back it is (m, eased) — PerfMarks keeps it. */
  get distance(): number { return this.dist }

  /** THE BUILDER'S VIEW (BUILD mode — Build.ts): up and back over the player — ~40° down, at least 34 m off — so a
   *  brush 80 m across is in view; eased in and out. */
  aerial = false
  private aerialK = 0

  /** Zoom: the distance × k (< 1 closer), 3.5–40 m; the camera eases there. */
  zoom(k: number): void {
    this.heldDist = NaN // (zoomed by hand: kept)
    if (k < 1) this.moved.zin++; else if (k > 1) this.moved.zout++
    this.distTo = GFX.MathUtils.clamp(this.distTo * k, 3.5, 40)
  }

  /** Framed for another vehicle: its distance (m) and look height — eased there. */
  frame(dist: number, lookH: number): void {
    this.heldDist = NaN
    this.distTo = dist
    this.lookH = lookH
  }

  private spread(): number {
    const [a, b] = [...this.touches.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  snap(): void {
    if (this.car.sim) this.yaw = this.car.sim.heading
  }
  /** A VIEW HELD (a new game's first — start.ts spawn): behind the car's heading turned by `orbit`, at `pitch`, kept
   *  there — not eased back behind the car — till the player drives off (> 1.5 m/s) or turns the camera. */
  hold(orbit: number, pitch: number, dist?: number): void {
    this.snap()
    this.orbit = Math.atan2(Math.sin(orbit), Math.cos(orbit))
    this.pitch = GFX.MathUtils.clamp(pitch, PITCH_MIN, 1.2)
    this.held = true
    // (… and farther off — 2026-12-09, the user: "zoom out a bit more": the car small on its knoll, the country round
    //  it — at once, not eased out; back to the distance it had once the car drives off, unless the wheel moved it)
    if (dist !== undefined && Number.isFinite(dist)) { this.heldDist = this.distTo; this.distTo = this.dist = GFX.MathUtils.clamp(dist, 3.5, 40) }
  }
  private held = false
  /** The distance to go back to once the car drives off (NaN: none held — or zoomed by hand since). */
  private heldDist = NaN
  /** OVER THE SHOULDER (a gun aimed — Weapons.ts): the look point this far to the right of what's followed (m);
   *  eased there (`sideNow`). */
  side = 0
  private sideNow = 0
  /** (aiming on foot) the view kept where it looks while what it follows turns to face it: its own yaw taken to the
   *  target's heading, the difference left in the orbit; no ease back behind. */
  aimHold(): void {
    if (!this.car.sim) return
    const c = this.yaw + this.orbit, h = this.car.sim.heading
    this.yaw = h
    this.orbit = Math.atan2(Math.sin(c - h), Math.cos(c - h))
    this.idle = 0
  }
  /** A JOLT (a blow taken or landed, a ram, a bolt): the view shaken — k 0 … 1 — dying away in a third of a second. */
  shake(k: number): void { this.shakeK = Math.max(this.shakeK, k) }
  private shakeK = 0
  private shakeT = 0
  /** The view kicked up (rad) and aside by a shot. */
  kick(up: number, side: number): void { this.pitch = GFX.MathUtils.clamp(this.pitch - up, PITCH_MIN, 1.2); this.orbit += side }

  private speedNow = 0
  update(dt: number): void {
    if (!this.car.sim) return
    // (the DRAWN heading — the physics one moves at 60 Hz only: the camera turned in steps on a 120 / 144 Hz screen)
    const h = this.car.yaw ?? this.car.sim.heading
    // (NEVER A CAMERA THAT ISN'T A NUMBER — 2026-12-06, the user: "game stuck, car was not showing, in garage no cars
    //  showing": the car's pose was NaN for a moment, the eased values below took it and kept it — NaN eased is NaN —
    //  and the camera stood nowhere: nothing drawn, the world, the car or the garage's. A pose that isn't one: the
    //  camera stays where it was; any eased value gone bad starts again from its rest)
    const F = Number.isFinite, P = this.car.pos
    if (!F(P.x + P.y + P.z) || !F(h)) return
    if (!F(this.yaw)) this.yaw = h
    if (!F(this.orbit)) this.orbit = 0
    if (!F(this.pitch)) this.pitch = 0.22
    if (!F(this.distTo)) this.distTo = 9
    if (!F(this.dist)) this.dist = this.distTo
    if (!F(this.room)) this.room = 1e4
    if (!F(this.lift)) this.lift = 0
    if (!F(this.speedNow)) this.speedNow = 0
    if (!F(this.sideNow)) this.sideNow = 0
    if (!F(this.lookHNow)) this.lookHNow = this.lookH
    if (!F(this.aerialK)) this.aerialK = 0
    if (!F(this.shakeK)) this.shakeK = 0
    let d = h - this.yaw
    d = Math.atan2(Math.sin(d), Math.cos(d))
    if (this.foot) {
      // ON FOOT (2026-12-05 — the user: "camera in human is really bad"): the MOUSE owns the view — its turn folded
      // into the yaw, never eased back behind him. It swung after his heading as a car's does, and W A S D walk the
      // way the camera looks: A turned him, the camera after him, him again — round and round. Now it comes round
      // behind him only as he walks AWAY from it (within ~70° of its own way), gently, a moment after the last turn of
      // the mouse; walking at it, or across it, leaves it where it is (as GTA's).
      this.yaw = Math.atan2(Math.sin(this.yaw + this.orbit), Math.cos(this.yaw + this.orbit)); this.orbit = 0
      const sp = Math.abs(this.car.sim.speed)
      if (sp > 0.8 && this.idle > 0.6 && Math.abs(d) < 1.2) this.yaw += d * Math.min(1, dt * 0.9 * Math.min(1, sp / 4))
    } else this.yaw += d * Math.min(1, dt * 3.2)
    if (Math.abs(this.car.sim.speed) > 1.5) {
      this.held = false
      if (!Number.isNaN(this.heldDist)) { this.distTo = this.heldDist; this.heldDist = NaN }
    }
    if (!this.drag) {
      this.idle += dt // (the mouse look zeroes it as it turns)
      if (this.idle > 1.5 && !this.held) this.orbit *= Math.max(0, 1 - dt * 1.8)
      // (a look at the sky eases back down once you drive on; stopped, it stays)
      if (this.idle > 1.5 && this.pitch < PITCH_LOW && Math.abs(this.car.sim.speed) > 2) this.pitch += (PITCH_LOW - this.pitch) * Math.min(1, dt * 1.8)
    }
    this.dist += (this.distTo - this.dist) * Math.min(1, dt * 8)
    this.aerialK += ((this.aerial ? 1 : 0) - this.aerialK) * Math.min(1, dt * 3)
    const ak = this.aerialK * this.aerialK * (3 - 2 * this.aerialK)
    const a = this.yaw + this.orbit
    // (the speed's pull-back eased: the raw speed changes at the 60 Hz steps — the distance jumped with it)
    this.speedNow += (Math.abs(this.car.sim.speed) - this.speedNow) * Math.min(1, dt * 6)
    const speed = this.speedNow
    const dist0 = this.dist * (1 + Math.min(speed, 30) / 90)
    const dist = dist0 + (Math.max(dist0, 34) - dist0) * ak
    const p = this.car.pos
    // (over the shoulder: the camera itself moved aside with what it looks at — the view stays along its own line —
    //  and the look height eased: a frame's change of either was a jump)
    this.sideNow += (this.side - this.sideNow) * Math.min(1, dt * 9)
    if (this.sideNow > 1e-3 || this.side > 0) this.lookHNow += (this.lookH - this.lookHNow) * Math.min(1, dt * 9)
    else { this.lookHNow = this.lookH; this.sideNow = 0 }
    const LH = this.lookHNow, sx = Math.cos(a) * this.sideNow, sz = -Math.sin(a) * this.sideNow
    this.look.set(p.x + sx, p.y + LH, p.z + sz)
    // (rock close behind — the car backed against a wall: the camera rises over the car instead of coming in to it)
    const po = Math.max(this.pitch, PITCH_LOW), tilt = PITCH_LOW - Math.min(this.pitch, PITCH_LOW)
    const pe0 = po + Math.max(0, (this.foot ? 0.6 : 1.15) - po) * this.lift
    const pe = pe0 + (Math.max(pe0, 0.7) - pe0) * ak
    const pf = this.car.pitch, pe2 = pf === undefined ? pe : Math.max(-1.3, Math.min(1.3, pe - pf * 0.85))
    const ux = Math.sin(a) * Math.cos(pe2), uy = Math.sin(pe2), uz = Math.cos(a) * Math.cos(pe2)
    let dd = dist
    if (this.obstruct) {
      // (from the car's own middle, not the look point 1.6 m up: pressed under an overhang, the look point is in the
      //  rock and the camera stayed in it — a grey screen)
      const oy = p.y + LH * 0.56, hitLow = this.obstruct(p.x, oy, p.z, ux, uy, uz, dist + 0.6 + 0.7)
      // (and along the camera's OWN line, from the look point — 2026-11-07, the cave world then — any low roof, an arch: under it the camera,
      //  0.44 × lookH over the low ray, went up into the rock and looked out through the hill)
      const hitTop = this.obstruct(p.x, p.y + LH, p.z, ux, uy, uz, dist + 0.6 + 0.7)
      const hit0 = hitLow === null ? hitTop : hitTop === null ? hitLow : Math.min(hitLow, hitTop)
      const hit = hit0 === null ? null : Math.max(0, hit0 - 0.7)
      const free = hit === null ? 1e4 : Math.max(1.2, hit - 0.6) // (finite: Infinity − Infinity in the ease was NaN — a black screen)
      // (on foot IN quickly but not in one frame — a parked car's corner or a bump of ground across the line for a
      //  frame or two threw the camera to his back and out again: the video's "flickering"; no LIFT on foot either:
      //  with a car beside him it rose and looked down on his head)
      //  (the plane's camera as well: 17 m out, a car crossing its line threw it 10 m in one frame)
      const ease = this.foot || this.minRoom > 0
      this.room = free < this.room ? (ease ? this.room + (free - this.room) * Math.min(1, dt * (this.foot ? 16 : 8)) : free) : this.room + (free - this.room) * Math.min(1, dt * (this.foot ? 1.6 : 2.5))
      // (never nearer than `minRoom` — the PLANE: a pump or a hangar a few metres off its side pulled the camera to
      //  1.2 m from its middle, into the cabin beside the pilot — 2026-12-05, the user: "inside plane its looks so bad";
      //  rather through the thing in the way than inside our own; it rises over the plane instead, below)
      dd = Math.max(Math.min(dist, this.minRoom), Math.min(dist, this.room))
      const blocked = !this.foot && free < Math.min(dist, Math.max(4.5, this.minRoom)) ? 1 : 0
      this.lift += (blocked - this.lift) * Math.min(1, dt * (blocked ? 4 : 1.2))
    }
    const cx = p.x + sx + ux * dd
    const cz = p.z + sz + uz * dd
    let cy = p.y + LH + uy * dd
    cy = Math.max(cy, this.map.height(cx, cz) + 0.75 * LH)
    this.camera.position.set(cx, cy, cz)
    if (tilt > 0.001) {
      // (looking up: the line to the car raised by the tilt, kept short of straight up — lookAt's up vector)
      const lx = this.look.x - cx, ly = this.look.y - cy, lz = this.look.z - cz, lh = Math.hypot(lx, lz) || 1e-4
      const el = Math.min(Math.atan2(ly, lh) + tilt, 1.54), ce = Math.cos(el)
      this.look.set(cx + (lx / lh) * ce, cy + Math.sin(el), cz + (lz / lh) * ce)
    }
    if (this.shakeK > 0.004) {
      // (two quick sines out of step on each axis: a rattle, not a wobble — the camera a few centimetres, its aim more)
      this.shakeT += dt
      const t = this.shakeT, k = this.shakeK
      this.camera.position.x += Math.sin(t * 61) * 0.035 * k; this.camera.position.y += Math.sin(t * 79 + 1.3) * 0.045 * k; this.camera.position.z += Math.sin(t * 53 + 2.1) * 0.035 * k
      this.look.x += Math.sin(t * 47 + 0.7) * 0.11 * k; this.look.y += Math.sin(t * 67 + 2.9) * 0.14 * k; this.look.z += Math.sin(t * 59 + 4.2) * 0.11 * k
      this.shakeK *= Math.exp(-dt * 9)
    } else this.shakeK = 0
    this.camera.lookAt(this.look)
    this.camera.updateMatrixWorld()
  }
}
