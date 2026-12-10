import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import type { MapData } from './MapData'
import { IntroFlock } from './IntroFlock'
import { GAME_NAME } from '../platform'

/**
 * THE OPENING FILM (docs/PLAN_intro.md — built 2026-12-09; the user: "build the intro film, ending at the zoomed-out
 * place we have for the start" — then, with a capture of a calm, slow opening for reference: "simple and elegant, we
 * are complicating everything"): every NEW solo game opens with ~46 s drawn live by the game — no video file — a few
 * LONG, SLOW shots of the country's good places, and ends in play's first view, the car on the ridge's knoll, no cut.
 *
 *   A  0–8     black, then dawn on the ridge: the pines dark against the low sun, a skein of geese going over
 *   B  8–15.5  out of WHITE, the peak in the morning haze — its card: THE VALLEY / LOOKOUT PEAK
 *   C  –23     a slow drift round the lookout tower on its top
 *   D  –31.5   over Hidden Falls — the game's name, plain, over the water
 *   E  –38.5   the World Tree from afar — THE FAR COUNTRY / THE WORLD TREE
 *   F  –52     THE DRIVE HOME (2026-12-10 — the user: "the video doesn't include any driving"): the car climbing the
 *              hillside to the knoll at dawn, the camera low beside it, falling behind as it passes, then rising and
 *              round to play's first view as it stops — where the real car stands (swapped unseen)
 *
 * Black between them (0.45 s each way), one camera move a shot, eased; the hour from dawn (06:24) up to the start's
 * (06:57). Each shot is a function of the film's clock — `seek` draws any second (introshots.mjs). Skipped by HOLDING
 * Space (or a finger) 0.6 s — any key or touch says how.
 */

/** What the game lends the film (main.ts). */
export interface IntroHost {
  camera: GFX.PerspectiveCamera
  scene: GFX.Scene
  atmos: Atmosphere
  map: MapData
  /** the film's hour (it runs the clock itself) */
  setHour: (h: number) => void
  /** the hour play starts at (the start's) */
  hourTo: number
  /** the field of view (null: the game's own) */
  setFov: (fov: number | null) => void
  /** the HUD hidden (true) or back */
  cine: (on: boolean) => void
  /** where the chase camera will be in play's first frame — the film lands there */
  handoff: () => { pos: GFX.Vector3; look: GFX.Vector3 }
  /** where the outland's woods are planted first (the World Tree's, before its shot) — null: as in play */
  focus: (p: { x: number; z: number } | null) => void
  /** the film is over (skipped or seen through): play */
  done: (skipped: boolean) => void
  /** its music (IntroScore — Audio.score): null till the sound's awake */
  score?: () => { tick: (t: number) => void; stop: () => void; end: () => void } | null
  /** THE DRIVE HOME (its last shot — main.ts filmDrive): the way (ground points ~2 m apart, the last the car's own
   *  place), a car posed along it (the player's own, drawn as another's is — RemoteCar), its height over the ground, and
   *  where the real car stands (the drive ends there exactly: the two swapped unseen) — none: the glide in alone */
  drive?: {
    path: GFX.Vector3[]
    car: { pose: (p: readonly number[], q: readonly number[], speed: number, dt: number) => void }
    /** where the real car stands, turned, its height over the ground — read as the drive starts */
    end: () => { p: GFX.Vector3; q: GFX.Quaternion; lift: number }
    /** which is drawn: the film's car (true), the real one (false) */
    show: (film: boolean) => void
  }
}

type V3 = [number, number, number]
export const INTRO_S = 52
const HOUR_FROM = 6.4

/** A key: at time t the camera at p looking at l (fov: the lens, default 50). */
interface Key { t: number; p: V3; l: V3; fov?: number }
/** Centripetal Catmull-Rom through four points (Barry–Goldman), at u ∈ [0, 1] between p1 and p2. */
function crc(p0: V3, p1: V3, p2: V3, p3: V3, u: number, out: GFX.Vector3): GFX.Vector3 {
  const d = (a: V3, b: V3) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])))
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), t = t1 + (t2 - t1) * u
  const r = [0, 0, 0]
  for (let i = 0; i < 3; i++) {
    const A1 = ((t1 - t) * p0[i] + (t - t0) * p1[i]) / (t1 - t0), A2 = ((t2 - t) * p1[i] + (t - t1) * p2[i]) / (t2 - t1), A3 = ((t3 - t) * p2[i] + (t - t2) * p3[i]) / (t3 - t2)
    const B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0), B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1)
    r[i] = ((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1)
  }
  return out.set(r[0], r[1], r[2])
}
/** The keys at time t, the whole run eased by `ease`: the camera's place, where it looks; its lens returned. */
function along(keys: Key[], t: number, cam: GFX.Vector3, look: GFX.Vector3, ease: (u: number) => number = smooth): number {
  const a = keys[0].t, b = keys[keys.length - 1].t, tt = a + (b - a) * ease(clamp01((t - a) / (b - a)))
  let i = 0
  while (i < keys.length - 2 && tt > keys[i + 1].t) i++
  const k1 = keys[i], k2 = keys[i + 1], k0 = keys[i - 1], k3 = keys[i + 2]
  const u = clamp01((tt - k1.t) / Math.max(1e-6, k2.t - k1.t))
  // (an end: its neighbour mirrored — the curve leaves it along the chord, no kink)
  const mir = (a: V3, b: V3): V3 => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]]
  crc(k0 ? k0.p : mir(k1.p, k2.p), k1.p, k2.p, k3 ? k3.p : mir(k2.p, k1.p), u, cam)
  crc(k0 ? k0.l : mir(k1.l, k2.l), k1.l, k2.l, k3 ? k3.l : mir(k2.l, k1.l), u, look)
  return (k1.fov ?? 50) + ((k2.fov ?? 50) - (k1.fov ?? 50)) * smooth(u)
}
const smooth = (u: number) => u * u * (3 - 2 * u)
const clamp01 = (u: number) => Math.max(0, Math.min(1, u))

// the places (world metres)
const KNOLL: V3 = [-1084, 170, -1476]
const PEAK: V3 = [-1180, 322, -645]
/** Hidden Falls' drop: its foot (the pool, 85 m) — the water comes over 25 m up, 9 m east (map.meta.water.falls) */
const FALLS: V3 = [432.5, 85.5, 521.3]
const TREE: V3 = [3648, 193, 4960]

/** The shots: each from its time on the film's clock. */
const B0 = 8, C0 = 15.5, D0 = 23, E0 = 31.5, F0 = 38.5
/** the drive's length (s): F0 to its stop; then the camera's last glide to play's view */
const DRIVE_S = 11

export class Intro {
  /** the film's clock (s) */
  t = 0
  private readonly flock: IntroFlock
  private readonly cam = new GFX.Vector3()
  private readonly look = new GFX.Vector3()
  private readonly sun = new GFX.Vector3()
  private readonly veil: HTMLDivElement
  /** the cards and the title — each made once, shown by its opacity; all HIGH on the screen (2026-12-09,
   *  introshots.mjs PLAY: the first card shown low — the title over the falls, then the World Tree's — stalled the GPU
   *  45–120 ms, Chrome's compositor making new pipelines; high, where the first card comes in through the white,
   *  nothing) */
  private readonly cards: { el: HTMLDivElement; a: number; b: number; op: string }[]
  private readonly skipEl: HTMLDivElement
  private skipHeld = 0
  private skipShownAt = -10
  private skipping = -1
  private over = false
  private hand: { pos: GFX.Vector3; look: GFX.Vector3 } | null = null
  private readonly unlisten: () => void

  constructor(private readonly h: IntroHost) {
    this.flock = new IntroFlock(h.atmos)
    h.scene.add(this.flock.mesh)
    // the veil (black, or white into the peak's shot), the cards and the title, the skip's hint
    this.veil = Object.assign(document.createElement('div'), { className: 'oth-intro-veil' })
    this.veil.style.opacity = '1'
    const card = (a: number, b: number, small: string, big: string, kind: string) => {
      const el = Object.assign(document.createElement('div'), { className: `oth-intro-card ${kind}` })
      el.append(...(small ? [Object.assign(document.createElement('small'), { textContent: small })] : []), Object.assign(document.createElement('b'), { textContent: big }))
      return { el, a, b, op: '' }
    }
    this.cards = [
      card(B0 + 0.8, C0 - 0.6, 'The Valley', 'Lookout Peak', 'place'),
      card(D0 + 1.8, E0 - 0.7, '', GAME_NAME, 'title'),
      card(E0 + 0.9, F0 - 0.6, 'The Far Country', 'The World Tree', 'place'),
    ]
    this.skipEl = Object.assign(document.createElement('div'), { className: 'oth-intro-skip' })
    this.skipEl.textContent = matchMedia('(pointer: coarse)').matches ? 'Hold to skip' : 'Hold Space to skip'
    document.body.append(this.veil, ...this.cards.map((c) => c.el), this.skipEl)
    h.cine(true)
    // THE SKIP: a hold of 0.6 s — a stray key doesn't end it; any key or touch shows how
    const down = (e: KeyboardEvent) => {
      if (this.over) return
      this.skipShownAt = this.t
      if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); this.skipHeld = Math.max(this.skipHeld, 1e-3) }
    }
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') this.skipHeld = 0 }
    const pd = (e: PointerEvent) => { if (this.over) return; this.skipShownAt = this.t; if (e.pointerType !== 'mouse') this.skipHeld = Math.max(this.skipHeld, 1e-3) }
    const pu = () => { this.skipHeld = 0 }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('pointerdown', pd, true)
    window.addEventListener('pointerup', pu, true)
    window.addEventListener('pointercancel', pu, true)
    this.unlisten = () => {
      window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true)
      window.removeEventListener('pointerdown', pd, true); window.removeEventListener('pointerup', pu, true); window.removeEventListener('pointercancel', pu, true)
    }
  }

  get done(): boolean { return this.over }

  /** Each frame (main.ts — camHold): the clock on, the shot drawn. */
  update(dt: number): void {
    if (this.over) return
    if (this.skipHeld > 0 && (this.skipHeld += dt) > 0.6 && this.skipping < 0) this.skipping = 0
    if (this.skipping >= 0) {
      // (down to black in 0.4 s, then play — the black lifts off it)
      this.skipping += dt
      this.setVeil('#000', Math.min(1, this.skipping / 0.4))
      this.shot(this.t)
      if (this.skipping >= 0.42) this.finish(true)
      return
    }
    this.t += Math.min(dt, 0.1)
    this.music ??= this.h.score?.() ?? null
    this.music?.tick(this.t)
    this.shot(this.t)
    this.skipEl.classList.toggle('on', this.t - this.skipShownAt < 3)
    if (this.t >= INTRO_S) this.finish(false)
  }

  /** (introshots.mjs) the film at second t. */
  seek(t: number): void { this.t = t; this.shot(t) }

  private finish(skipped: boolean): void {
    if (this.over) return
    this.over = true
    this.unlisten()
    this.skipEl.remove()
    for (const c of this.cards) c.el.remove()
    this.h.cine(false)
    this.h.setFov(null)
    this.h.focus(null)
    this.h.setHour(this.h.hourTo)
    this.h.drive?.show(false)
    if (skipped) this.music?.stop(); else this.music?.end()
    this.flock.dispose()
    // (the veil lifts off play: from the skip's black — or, seen through, there's none)
    const v = this.veil
    v.style.transition = 'opacity .6s'
    requestAnimationFrame(() => requestAnimationFrame(() => { v.style.opacity = '0' }))
    setTimeout(() => v.remove(), 800)
    this.h.done(skipped)
  }

  private veilWas = ''
  private setVeil(colour: string, a: number): void {
    const k = `${colour}${a.toFixed(3)}`
    if (k === this.veilWas) return
    this.veilWas = k
    this.veil.style.background = colour
    this.veil.style.opacity = a.toFixed(3)
  }
  /** The cards and the title at time t: each faded in and out over its [a, b), rising a little as it shows. */
  private showCards(t: number): void {
    for (const c of this.cards) {
      // (never quite 0 nor 1 while the film runs: Chrome's compositor draws a card under 1 through its own render pass
      //  and at 1 straight — each way's first use compiled its shaders in the GPU process, a 38–50 ms frame (a trace:
      //  SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass) where a card first showed and where it reached 1. Kept in
      //  0.002 … 0.996 — under a level of an 8-bit pixel either end — it's drawn one way from the film's first frame)
      const f = t < c.a || t >= c.b ? 0 : Math.min(clamp01((t - c.a) / 1.1), clamp01((c.b - t) / 0.9))
      const op = Math.min(Math.max(f, 0.002), 0.996).toFixed(3)
      if (op === c.op) continue
      c.op = op
      c.el.style.opacity = op
      c.el.style.transform = `translateY(${(4 - 8 * clamp01((t - c.a) / (c.b - c.a))).toFixed(1)}px)`
    }
  }

  // ---- the shots -------------------------------------------------------------------------------------------------
  private shot(t: number): void {
    const h = this.h, cam = this.cam, look = this.look
    h.setHour(HOUR_FROM + (h.hourTo - HOUR_FROM) * smooth(clamp01((t - 4) / (INTRO_S - 4))))
    // (the World Tree's woods planted before its shot; then play's own)
    h.focus(t < E0 + 3 ? { x: TREE[0], z: TREE[2] } : null)
    this.flock.mesh.visible = false
    // the veil: black at the start and between the shots, WHITE into the peak's
    if (this.skipping < 0) {
      const dip = (at: number) => clamp01(1 - Math.abs(t - at) / 0.45)
      const white = t >= B0 - 0.5 && t < B0 + 2 ? (t < B0 ? (t - (B0 - 0.5)) / 0.5 : 1 - smooth((t - B0) / 2)) : 0
      const black = Math.max(t < 1 ? 1 : t < 3.5 ? 1 - smooth((t - 1) / 2.5) : 0, dip(C0), dip(D0), dip(E0), dip(F0))
      if (white > 0) this.setVeil('#f6f3ec', white)
      else this.setVeil('#000', black)
    }
    this.showCards(t)

    let fov: number
    if (t < B0) fov = this.dawn(t)
    else if (t < C0) fov = along([
      // B: the peak in the haze, far off — a slow push in, rising a little
      // (from the east-south-east, 380 m out, over the morning's fog sea — the low ground there)
      { t: B0, p: [PEAK[0] + 330, PEAK[1] - 34, PEAK[2] + 190], l: [PEAK[0], PEAK[1] + 6, PEAK[2]], fov: 44 },
      { t: C0, p: [PEAK[0] + 268, PEAK[1] - 26, PEAK[2] + 140], l: [PEAK[0], PEAK[1] + 9, PEAK[2]], fov: 42 },
    ], t, cam, look, (u) => u)
    else if (t < D0) {
      // C: round the lookout tower on its top — close, slow, the country falling away behind it
      const u = (t - C0) / (D0 - C0), a = 2.3 + 0.55 * u, r = 34 - 6 * u
      cam.set(PEAK[0] + Math.cos(a) * r, PEAK[1] + 11 + 4 * u, PEAK[2] + Math.sin(a) * r)
      look.set(PEAK[0], PEAK[1] + 12, PEAK[2])
      fov = 48
    } else if (t < E0) fov = along([
      // D: Hidden Falls from downstream (west) — low over the pool, drifting in toward the white water
      { t: D0, p: [FALLS[0] - 72, FALLS[1] + 7, FALLS[2] + 10], l: [FALLS[0] + 9, FALLS[1] + 19, FALLS[2] - 1], fov: 48 },
      { t: E0, p: [FALLS[0] - 46, FALLS[1] + 10, FALLS[2] + 4], l: [FALLS[0] + 9, FALLS[1] + 22, FALLS[2] - 1], fov: 46 },
    ], t, cam, look, (u) => u)
    else if (t < F0) {
      // E: the World Tree from afar — 320 m of it over the plain, the camera wheeling slowly round
      // (from the east — the low, open side; the morning sun behind the camera, on the tree's face)
      // (900 m out and looking over it: the whole tree in the middle, its card above the crown — every card high: the
      //  first one shown LOW on the screen stalled the GPU 45–120 ms, a new compositor pipeline, wherever it came)
      const u = (t - E0) / (F0 - E0), a = 0.35 + 0.2 * u, r = 900 - 80 * u
      cam.set(TREE[0] + Math.cos(a) * r, TREE[1] + 70 + 10 * u, TREE[2] + Math.sin(a) * r)
      look.set(TREE[0], TREE[1] + 180, TREE[2])
      fov = 50
    } else fov = this.home(t)

    // never under the ground (1.5 m) or the water
    const g = Math.max(h.map.height(cam.x, cam.z), h.map.waterAt(cam.x, cam.z) ?? -1e9) + 1.5
    if (cam.y < g) cam.y = g
    h.camera.position.copy(cam)
    h.camera.lookAt(look)
    h.camera.updateMatrixWorld()
    h.setFov(fov)
  }

  /** A — dawn on the ridge behind the knoll: low among its pines, looking into the sunrise; the geese going over. */
  private dawn(t: number): number {
    const s = this.h.atmos.lightAt(HOUR_FROM, this.sun), az = Math.atan2(s.z, s.x)
    const fx = Math.cos(az), fz = Math.sin(az), rx = -fz, rz = fx
    // (from 70 m west of the knoll's top, toward the sun — the crest and its pines between)
    const u = t / B0, bx = KNOLL[0] - fx * 70 + rx * (6 - 10 * u), bz = KNOLL[2] - fz * 70 + rz * (6 - 10 * u)
    const gy = this.h.map.height(bx, bz)
    this.cam.set(bx, gy + 2.2 + 1.5 * u, bz)
    this.look.set(bx + fx * 100, gy + 12 + 3 * u, bz + fz * 100)
    // the skein: across the sun, right to left, high over the crest (forward = (−sin h, −cos h): along −right)
    const ft = Math.max(0, t - 1.5), head = Math.atan2(rx, rz)
    const px = bx + fx * 70 + rx * (34 - 11 * ft), pz = bz + fz * 70 + rz * (34 - 11 * ft)
    this.flock.mesh.visible = true
    this.flock.set(px, gy + 24 - ft * 0.4, pz, head, 0.05, t)
    return 44
  }

  private readonly dq = new GFX.Quaternion()
  private readonly dm = new GFX.Matrix4()
  private readonly dx = new GFX.Vector3()
  private readonly dy = new GFX.Vector3()
  private readonly dz = new GFX.Vector3()
  private readonly dp = new GFX.Vector3()
  private lastDrive = -1
  private music: { tick: (t: number) => void; stop: () => void; end: () => void } | null = null
  private endPose: { p: GFX.Vector3; q: GFX.Quaternion; lift: number } | null = null
  /** the drive's length (m) along its way, worked out once */
  private driveLen: number[] | null = null
  /** The car on the way at the film's second t: where (dp), turned (dq), its speed — and the camera's tracking pose. */
  private drivePose(t: number): number {
    const D = this.h.drive!, P = D.path, map = this.h.map, end = (this.endPose ??= D.end())
    if (!this.driveLen) { let s = 0; this.driveLen = P.map((p, i) => (s += i ? p.distanceTo(P[i - 1]) : 0)) }
    const S = this.driveLen, L = S[S.length - 1]
    // (at a steady pace, then braking over its last 3 s to a stop at the end)
    const T = DRIVE_S, v0 = L / (T - 1.5), tau = clamp01((t - F0) / T) * T, brake = T - 3
    const s = tau < brake ? v0 * tau : v0 * brake + v0 * ((tau - brake) - (tau - brake) ** 2 / 6)
    const speed = tau < brake ? v0 : Math.max(0, v0 * (1 - (tau - brake) / 3))
    let i = 0
    while (i < S.length - 2 && S[i + 1] < s) i++
    const u = clamp01((s - S[i]) / Math.max(1e-3, S[i + 1] - S[i])), a = P[i], b = P[i + 1]
    const x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u
    // (its heading along the way — looked a little ahead, smoothing the corners —, its tilt the ground's under its wheels)
    const j = Math.min(S.length - 1, i + 2), hx = P[j].x - x, hz = P[j].z - z, hl = Math.hypot(hx, hz) || 1
    const fx = hx / hl, fz = hz / hl, rx = -fz, rz = fx
    const hF = map.height(x + fx * 1.4, z + fz * 1.4), hB = map.height(x - fx * 1.4, z - fz * 1.4), hR = map.height(x + rx * 0.9, z + rz * 0.9), hL = map.height(x - rx * 0.9, z - rz * 0.9)
    this.dy.set(-(hR - hL) / 1.8 * rx - (hF - hB) / 2.8 * fx, 1, -(hR - hL) / 1.8 * rz - (hF - hB) / 2.8 * fz).normalize()
    this.dz.set(-fx, 0, -fz)                                          // (the car's forward is its −z)
    this.dx.crossVectors(this.dy, this.dz).normalize()
    this.dz.crossVectors(this.dx, this.dy).normalize()
    this.dm.makeBasis(this.dx, this.dy, this.dz)
    this.dq.setFromRotationMatrix(this.dm)
    this.dp.set(x, (hF + hB + hR + hL) / 4 + end.lift, z)
    // (its last second: eased onto the real car's own pose — the swap unseen)
    const w = smooth(clamp01((tau - (T - 1.2)) / 1.2))
    if (w > 0) { this.dp.lerp(end.p, w); this.dq.slerp(end.q, w) }
    return speed
  }

  /** F — THE DRIVE HOME: the car up the hillside to the knoll, the camera beside it, then round to play's first view. */
  private home(t: number): number {
    this.hand ??= this.h.handoff()
    const D = this.h.drive
    if (D) {
      const speed = this.drivePose(t)
      const dt = this.lastDrive < 0 ? 0 : Math.max(0, t - this.lastDrive)
      this.lastDrive = t
      // (the film's car drawn till it has stopped on the real one's place — then the real one, the same pose)
      const filmCar = t < F0 + DRIVE_S + 0.3
      D.show(filmCar)
      D.car.pose([this.dp.x, this.dp.y, this.dp.z], [this.dq.x, this.dq.y, this.dq.z, this.dq.w], speed, Math.min(dt, 0.1))
      // the camera: low on the way's side a little ahead, the car coming past it — falling behind, rising; then round
      // to the hand-off
      const k = clamp01((t - F0) / DRIVE_S)
      const fx = -2 * (this.dq.x * this.dq.z + this.dq.w * this.dq.y), fz = -(1 - 2 * (this.dq.x * this.dq.x + this.dq.y * this.dq.y))
      const fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl, sx = -uz, sz = ux
      const side = 8 + 5 * k, ahead = 9 - 17 * smooth(k), up = 2.8 + 4.5 * k * k   // (over the tall grass)
      const tx = this.dp.x + sx * side + ux * ahead, tz = this.dp.z + sz * side + uz * ahead
      const ty = Math.max(this.dp.y, this.h.map.height(tx, tz)) + up
      const w = smooth(clamp01((t - (F0 + DRIVE_S - 3.5)) / (INTRO_S - (F0 + DRIVE_S - 3.5))))
      const H = this.hand!
      this.cam.set(tx + (H.pos.x - tx) * w, ty + (H.pos.y - ty) * w, tz + (H.pos.z - tz) * w)
      const lx = this.dp.x, ly = this.dp.y + 0.7, lz = this.dp.z
      this.look.set(lx + (H.look.x - lx) * w, ly + (H.look.y - ly) * w, lz + (H.look.z - lz) * w)
      return 46 + (55 - 46) * w                                      // (play's lens at the end — main.ts fovWant)
    }
    return this.glide(t)
  }

  /** (no way for the drive found) F — home: high over the lake, down to the knoll, round behind the car. */
  private glide(t: number): number {
    const H = this.hand!, c = H.look
    // (the hand-off's side, a quarter round: the camera comes down across the car's front and swings behind it)
    const ox = H.pos.x - c.x, oz = H.pos.z - c.z
    const keys: Key[] = [
      // (a long glide in from the lake's shore, east of the knoll — low, the car the end of it; then round to the view)
      { t: F0, p: [c.x + 330, c.y + 40, c.z + 60], l: [c.x, c.y + 2, c.z], fov: 42 },
      { t: F0 + 4.2, p: [c.x + oz * 2.2 + ox * 0.5, c.y + 16, c.z - ox * 2.2 + oz * 0.5], l: [c.x, c.y + 1, c.z], fov: 48 },
      { t: INTRO_S, p: [H.pos.x, H.pos.y, H.pos.z], l: [c.x, c.y, c.z], fov: 55 }, // (play's lens — main.ts fovWant)
    ]
    return along(keys, t, this.cam, this.look, smooth)
  }
}
