import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import type { GarageView } from '../ui/Garage'
import { ROOM, TABLE } from './GarageRoom'

/**
 * INSIDE THE GARAGE (2026-12-03; the room rebuilt 2026-12-04 — GarageRoom.ts, docs/GARAGE.md): the workshop's light on
 * the car and the camera that shows it. The car stands on the TURNTABLE: a drag (mouse or finger), A / D, or a view
 * turns it — the car, not the camera, as in the user's picture ("rotate model: left-click and drag") — and it runs on
 * a little after a flick (inertia). The camera stays at the room's front, framed for the screen: the car fitted into
 * the part of the screen the panels leave free (`frame`, from ui/Garage.ts), whatever its shape — a desk, a phone held
 * up or sideways.
 */
/** THE WORKSHOP'S LIGHT: the atmosphere's lighting uniforms set as a lit garage's — the sun high over the car and a little
 *  to its front, a white key, the sky's colours a studio's greys (the paint's reflections), no haze, no night, dry —
 *  and put back as they were after. */
const KEYS = ['uSunDir', 'uSunColor', 'uSkyZenith', 'uSkyHorizon', 'uSunGlow', 'uSunDisc', 'uAmbSky', 'uAmbGround', 'uFogRange', 'uFogColor', 'uHaze', 'uHazeLow', 'uHazeSun', 'uNight', 'uLamps', 'uCloud', 'uRain', 'uWet', 'uMist', 'uMistColor', 'uHighMist', 'uGlow'] as const
type Snap = Record<string, unknown>
export function studioLight(a: Atmosphere, heading: number): Snap {
  const U = a.uniforms as unknown as Record<string, { value: unknown }>, snap: Snap = {}
  for (const k of KEYS) { const v = U[k]?.value; snap[k] = v && typeof v === 'object' && 'clone' in v ? (v as { clone(): unknown }).clone() : v }
  const set = (k: string, v: unknown) => { const u = U[k]; if (!u) return; if (u.value && typeof u.value === 'object' && 'copy' in u.value) (u.value as { copy(o: unknown): void }).copy(v); else u.value = v }
  // (the key light from above, ahead and to the left of the car: its front three-quarter lit, its flank modelled)
  const fx = -Math.sin(heading), fz = -Math.cos(heading)
  set('uSunDir', new GFX.Vector3(fx * 0.45 - fz * 0.3, 0.84, fz * 0.45 + fx * 0.3).normalize())
  set('uSunColor', new GFX.Color(2.3, 2.22, 2.08))
  set('uSkyZenith', new GFX.Color(0.36, 0.37, 0.4))
  set('uSkyHorizon', new GFX.Color(0.2, 0.2, 0.21))
  set('uSunGlow', new GFX.Color(0, 0, 0))
  set('uSunDisc', new GFX.Color(0, 0, 0))
  set('uAmbSky', new GFX.Color(0.5, 0.5, 0.53))
  set('uAmbGround', new GFX.Color(0.16, 0.155, 0.15))
  set('uFogRange', new GFX.Vector2(5000, 90000))
  set('uFogColor', new GFX.Color(0.1, 0.1, 0.1))
  set('uHaze', new GFX.Vector4(0, 0, 1e5, 0))
  set('uNight', 0)
  set('uLamps', 0)
  set('uCloud', 0)
  set('uRain', 0)
  set('uWet', 0)
  set('uMist', 0)
  set('uHighMist', 0)
  set('uGlow', 0)
  return snap
}
export function restoreLight(a: Atmosphere, snap: Snap): void {
  const U = a.uniforms as unknown as Record<string, { value: unknown }>
  for (const k of KEYS) {
    const u = U[k]
    if (!u || !(k in snap)) continue
    const v = snap[k]
    if (u.value && typeof u.value === 'object' && 'copy' in u.value) (u.value as { copy(o: unknown): void }).copy(v)
    else u.value = v
  }
}

/** Where the screen's panels leave the car room: fractions of the viewport (y down). */
export interface Frame { x0: number; y0: number; x1: number; y1: number }
const TAU = Math.PI * 2
/** the car's yaw on the turntable (room space) that shows each view: π its front to the camera */
const TURN: Record<GarageView, number> = { orbit: Math.PI - 0.62, front: Math.PI, side: Math.PI / 2, rear: 0, top: Math.PI - 0.5, wheel: Math.PI / 2 + 0.42 }
const PITCH: Record<GarageView, number> = { orbit: 0.16, front: 0.1, side: 0.08, rear: 0.12, top: 1.05, wheel: 0.06 }

/** THE CAMERA AND THE TURNTABLE (the user: "rotate the displayed vehicle horizontally by dragging the mouse or
 *  swiping on mobile … smooth and responsive, with subtle inertia … the entire vehicle visible") */
export class GarageCam {
  /** the car's yaw on the turntable, room space (Vehicle.show.yaw, GarageRoom.turn) */
  turn = TURN.orbit
  /** the vertical field of view this screen takes (degrees) */
  fov = 40
  private turnV = 0
  private turnTo: number | null = TURN.orbit
  private dragV = 0
  private dragT = 0
  private dragging = false
  private spinDir = 0
  /** (the showroom's slow turn: till it's taken, and again after a while left alone) */
  private idleT = 0
  private pitch = PITCH.orbit
  private pitchTo = PITCH.orbit
  private zoomK = 1
  private zoomTo = 1
  private viewNow: GarageView = 'orbit'
  private frame: Frame = { x0: 0.3, y0: 0.12, x1: 0.7, y1: 0.78 }
  private readonly focus = { x: 0, y: 0, z: 0 }
  private readonly p = new GFX.Vector3()
  private readonly t = new GFX.Vector3()

  /** car: its half width and length, its height, its front-left wheel (car space, x right, z back; null: guessed) */
  constructor(private readonly car: { hx: number; hz: number; h: number; wheel?: [number, number, number] | null }) {}
  setCar(hx: number, hz: number, h: number, wheel?: [number, number, number] | null): void { this.car.hx = hx; this.car.hz = hz; this.car.h = h; this.car.wheel = wheel }
  /** where the panels leave the car room (ui/Garage.ts measures it as it draws) */
  setFrame(f: Frame): void { this.frame = f }
  /** a drag: across turns the turntable, up and down tips the camera */
  drag(dx: number, dy: number): void {
    const now = performance.now(), dt = Math.max(1, now - this.dragT) / 1000
    this.dragT = now
    this.dragging = true
    this.idleT = 0
    this.turnTo = null
    const d = dx * 0.0085
    this.turn += d
    // (the flick's speed, smoothed over the last few moves)
    this.dragV = this.dragV * 0.5 + (d / Math.min(dt, 0.05)) * 0.5
    this.turnV = 0
    this.pitchTo = Math.max(0.02, Math.min(1.15, this.pitchTo + dy * 0.004))
  }
  /** the finger lifted: the turntable runs on at the flick's speed, slowing */
  release(): void {
    if (!this.dragging) return
    this.dragging = false
    // (a hold before letting go is no flick)
    this.turnV = performance.now() - this.dragT > 90 ? 0 : Math.max(-7, Math.min(7, this.dragV))
    this.dragV = 0
  }
  zoom(k: number): void { this.idleT = 0; this.zoomTo = Math.max(0.42, Math.min(1.25, this.zoomTo * k)) }
  spin(dir: number): void { this.spinDir = dir; if (dir) { this.idleT = 0; this.turnTo = null } }
  view(v: GarageView, now = false): void {
    this.viewNow = v
    this.idleT = v === 'orbit' ? 0 : -1e9
    // (the shorter way round to the view's turn)
    const want = TURN[v], d = ((want - this.turn) % TAU + TAU * 1.5) % TAU - TAU / 2
    this.turnTo = this.turn + d
    this.turnV = 0
    this.pitchTo = PITCH[v]
    this.zoomTo = v === 'wheel' ? 0.42 : v === 'top' ? 1.05 : 1
    if (now) { this.turn = this.turnTo; this.pitch = this.pitchTo; this.zoomK = this.zoomTo }
  }
  /** THE DISTANCE that has every corner of the car inside the free part of the screen (half-extents `ax`, `ay` as
   *  tangents) — at whichever way the turntable has it (the worst of 16 turns: the camera doesn't breathe as it turns)
   *  — and the turntable's rim too, as the user's picture has it, unless zoomed in */
  private fit(ax: number, ay: number): number {
    const c = this.car, sp = Math.sin(this.pitch), cp = Math.cos(this.pitch)
    const yc = c.h * 0.46, y0 = -yc, y1 = c.h - yc
    let d = 3.2
    const need = (x: number, y: number, z: number) => {
      // (camera space: the camera on (0, sin p, cos p)·d from the car's middle, looking back at it)
      const depth = y * sp + z * cp, vy = y * cp - z * sp
      d = Math.max(d, depth + Math.abs(x) / ax, depth + Math.abs(vy) / ay)
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU, ca = Math.cos(a), sa = Math.sin(a)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = sx * c.hx * ca + sz * c.hz * sa, z = -sx * c.hx * sa + sz * c.hz * ca
        need(x, y0, z); need(x, y1, z)
      }
    }
    if (this.zoomTo >= 0.99) for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; need(Math.cos(a) * TABLE.r * 0.9, -yc, Math.sin(a) * TABLE.r * 0.9) }
    return d * 1.04
  }
  /** The camera for this frame, in the room `room` (its matrixWorld: room space → the world); `aspect` the screen's. */
  update(cam: GFX.PerspectiveCamera, dt: number, room: GFX.Object3D, aspect: number): void {
    const k = 1 - Math.exp(-dt * 7)
    // THE TURNTABLE: dragged, flicked (slowing), held keys, sent to a view, or the showroom's idle turn
    if (!this.dragging) {
      if (this.spinDir) this.turn += this.spinDir * dt * 1.5
      else if (this.turnTo !== null) { this.turn += (this.turnTo - this.turn) * (1 - Math.exp(-dt * 5)); if (Math.abs(this.turnTo - this.turn) < 1e-3) this.turnTo = null }
      else if (Math.abs(this.turnV) > 0.01) { this.turn += this.turnV * dt; this.turnV *= Math.exp(-dt * 2.6) }
      else if ((this.idleT += dt) > 9 && this.viewNow === 'orbit') this.turn += dt * 0.12 * Math.min(1, (this.idleT - 9) / 2)
    }
    this.pitch += (this.pitchTo - this.pitch) * k
    this.zoomK += (this.zoomTo - this.zoomK) * k
    // THE LENS by the screen's shape: ~40° up a wide screen, wider up a tall one (the car's width must fit across)
    const fovDeg = Math.max(38, Math.min(74, (2 * Math.atan(Math.tan((27 * Math.PI) / 180) / Math.max(0.3, aspect)) * 180) / Math.PI))
    this.fov += (fovDeg - this.fov) * Math.min(1, dt * 8)
    const tv = Math.tan((this.fov * Math.PI) / 360), th = tv * aspect
    // THE FRAMING: the car (whichever way it's turned) fitted into the free part of the screen, its middle at that
    // part's middle
    const F = this.frame, fx = Math.max(0.2, F.x1 - F.x0), fy = Math.max(0.2, F.y1 - F.y0)
    const c = this.car
    let d = this.fit(th * fx, tv * fy) * this.zoomK
    // (the wheel view: its wheel, wherever the turntable has it)
    const wv = this.viewNow === 'wheel' && c.wheel
    const fwx = wv ? c.wheel![0] : 0, fwz = wv ? c.wheel![2] : 0
    const cs = Math.cos(this.turn), sn = Math.sin(this.turn)
    const tx = wv ? fwx * cs + fwz * sn : 0, tz = wv ? -fwx * sn + fwz * cs : 0
    const ty = TABLE.lift + (wv ? 0.45 : c.h * 0.46)
    this.focus.x += (tx - this.focus.x) * k; this.focus.y += (ty - this.focus.y) * k; this.focus.z += (tz - this.focus.z) * k
    const T = this.focus
    // (inside the room: short of the front wall and the roof)
    const lz = Math.cos(this.pitch), ly = Math.sin(this.pitch)
    d = Math.min(d, (ROOM.zf - 0.5 - T.z) / lz, ly > 0.01 ? (ROOM.h - 0.35 - T.y) / ly : 1e9)
    const px = T.x, py = Math.max(0.35, T.y + ly * d), pz = T.z + lz * d
    // (looked at off-centre so the car stands in the middle of the free part, not of the screen)
    const cx = F.x0 + F.x1 - 1, cy = 1 - (F.y0 + F.y1)
    const ox = -cx * th * d, oy = -cy * tv * d
    this.p.set(px, py, pz).applyMatrix4(room.matrixWorld)
    this.t.set(T.x + ox, T.y + oy * lz, T.z - oy * ly).applyMatrix4(room.matrixWorld)
    cam.position.copy(this.p)
    cam.lookAt(this.t)
    cam.updateMatrixWorld()
  }
}
