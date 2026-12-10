import { isMobileDevice } from '../rendering/quality/DeviceProfile'
import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import type { MapData } from './MapData'
import { IntroFlock } from './IntroFlock'
import { GAME_NAME } from '../platform'

/**
 * THE OPENING FILM (docs/PLAN_intro.md — built 2026-12-09; the user: "build the intro film, ending at the zoomed-out
 * place we have for the start" — then, with a capture of a calm, slow opening for reference: "simple and elegant, we
 * are complicating everything"): every NEW solo game opens with ~86 s (46 at first) drawn live by the game — no video file — a few
 * LONG, SLOW shots of the country's good places, and ends in play's first view, the car on the ridge's knoll, no cut.
 *
 *   A  0–8     black, then dawn on the ridge: the pines dark against the low sun, a skein of geese going over
 *   B  –15.5   out of WHITE, a slow drift round the lookout tower on the peak's top — THE VALLEY / LOOKOUT PEAK
 *              (till 2026-12-10, late, a far push at the peak in the haze came first: cut for the co-op shots' room)
 *   D  –24     over Hidden Falls — the game's name, plain, over the water
 *   CO-OP, 26 s (2026-12-10, late — the user: "we never show others, the co-op thing: add four players, show the
 *   events and all — within 20–30 seconds; cut some section if you want … also helping others"): FOUR CARS — the
 *   player's own and three friends' (the same model in other paints: nothing more downloaded) — on the lake's island
 *   G  –31.5   THE ISLAND (2026-12-10 — the user: "show our small island too, and some driving on it, up to its
 *              top"): low over the broken bridge toward it, the four in convoy on its shore road — THE LAKE / THE
 *              ISLAND
 *   H  –38     THE HILL CLIMB: the four racing up the road to the island's peak, one pulling out to pass, seen from
 *              the bank above — CO-OP · UP TO FOUR / HILL CLIMB
 *   I  –44     KING OF THE HILL: they come out on the top and stop in a pack; the camera rises round them — the
 *              lake, the valley — CO-OP EVENTS / KING OF THE HILL
 *   T  –50.25  THE TOW: the player's car hauling a friend's up the hill on its winch line (Winch.ts — the line from
 *              the friend's winch to our rear hitch), slowly — THE WINCH / NO ONE LEFT BEHIND
 *   J  –59     RAIN (the film's own shower, there and gone under the black; the user: "a first-person drive in the
 *              rain with the wipers on, on some hill, zoomed in and out, the far view"): from the driver's eyes down
 *              the valley peak's track — his hands on the wheel, the wipers going, the lens pushing in through the
 *              swept glass — then (a cut, 55.75 s) from behind and above, pulling back: the car small on the hill
 *   K  –65.25  THE PLANE round the island's peak, the camera off its wing; it pulls ahead and away
 *   E  –72.25  the World Tree from afar — THE FAR COUNTRY / THE WORLD TREE
 *   F  –85.75  THE DRIVE HOME (2026-12-10 — the user: "the video doesn't include any driving"): the car climbing the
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
    path: GFX.Vector3[] | null
    /** the island's road to its top, and the valley peak's track down (the rain drive) — ground points; null: none */
    isle: GFX.Vector3[] | null
    hill: GFX.Vector3[] | null
    car: { pose: (p: readonly number[], q: readonly number[], speed: number, dt: number) => void }
    /** where the real car stands, turned, its height over the ground — read as the drive starts */
    end: () => { p: GFX.Vector3; q: GFX.Quaternion; lift: number }
    /** which is drawn: the film's car, the real one (neither: the shots it isn't in) — the driver sits in the one drawn */
    show: (film: boolean, real: boolean) => void
    /** from the driver's eyes in the film's car: his eye and the view's turn — false: not seated yet (its model loading) */
    eye: (pos: GFX.Vector3, quat: GFX.Quaternion) => boolean
    /** the rain drive: the car wet, its wipers going, its lamps lit */
    wet: (on: boolean) => void
    /** THE FRIENDS' CARS (co-op's shots): how many, one posed and drawn this frame, none drawn (asked each frame first) */
    others?: { n: number; pose: (i: number, p: readonly number[], q: readonly number[], speed: number, dt: number) => void; none: () => void }
    /** the tow: friend i's winch line out to our car's rear hitch, drawn now (−1: put away) */
    rope?: (i: number) => void
  }
  /** the film's shower: on at once, off at once (asked under the black between two shots) */
  rain: (on: boolean) => void
  /** the lens's exposure, × the game's own (1: as play's) — opened in the rain: a dark cabin, a dim morning */
  expose: (k: number) => void
  /** THE PLANE (a copy of the Kestrel — main.ts): posed and drawn flying — false: not loaded yet; and put away */
  plane?: { pose: (p: GFX.Vector3, q: GFX.Quaternion, dt: number) => boolean; hide: () => void }
}

type V3 = [number, number, number]
export const INTRO_S = 85.75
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
/** THE LAKE'S ISLAND (isle.ts, isles.json): the lake's level, the broken bridge from the shore to its landing, its peak's
 *  plate (36 m over the water) */
const LAKE_Y = 58
const BRIDGE: [V3, V3] = [[-399.7, 60, -1255.3], [-392, 60, -1364]]
const ISLE_TOP: V3 = [-334, 94, -1587]

/** The shots: each from its time on the film's clock. */
const B0 = 8, D0 = 15.5, G0 = 24, H0 = 31.5, I0 = 38, T0 = 44, J0 = 50.25, J1 = 55.75, K0 = 59, E0 = 65.25, F0 = 72.25
/** the film's car on the island (m/s — 26 km/h) and down the hill in the rain (29) */
const ISLE_V = 7.2, HILL_V = 8
/** THE FRIENDS (co-op's shots), each [m behind our car along the way, m to its right, m/s faster]: the convoy to the
 *  island, the hill climb (the first pulling out and gaining), the pack on the top */
type Spot = readonly [number, number, number]
const CONVOY: Spot[] = [[11, 0, 0], [22, 0.4, 0], [33, -0.3, 0]]
const CLIMBERS: Spot[] = [[9, 1.7, 0.55], [17, -1.2, 0.3], [27, 0.8, 0]]
const KINGS: Spot[] = [[7.5, 1.9, 0], [14.5, -1.7, 0], [22, 1.2, 0]]
/** the tow: its pace (m/s — 11 km/h), the towed car behind ours (m, middle to middle: 5.7 m of line between their
 *  bumpers), where on the island's road it starts (m before its end) */
const TOW_V = 3.1, TOW_GAP = 9.6, TOW_S0 = 124
/** the top's camera: round the car's stop, from behind its tail (rad off straight behind) */
const TOP_A0 = 1.2, TOP_A1 = 2.0
/** the rain drive's exposure (× play's): from the driver's eyes — the cabin's dark —, and from outside */
const RAIN_EXP = [1.8, 1.3]
/** the rain drive: where on its track it starts (m from the way's first point — main.ts FILM_HILL) */
const HILL_S0 = 0
/** the plane's turn round the island's peak: its radius (m), its speed (m/s), where on the circle it starts, which way */
const FLY_R = 330, FLY_V = 46, FLY_A0 = 0.6, FLY_DIR = 1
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
  private readonly skipEl: HTMLButtonElement
  private skipHeld = 0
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
      card(B0 + 0.8, D0 - 0.6, 'The Valley', 'Lookout Peak', 'place'),
      card(D0 + 1.8, G0 - 0.7, '', GAME_NAME, 'title'),
      card(G0 + 0.9, H0 - 0.6, 'The Lake', 'The Island', 'place'),
      card(H0 + 0.8, I0 - 0.6, 'Co-op · up to four', 'Hill Climb', 'place'),
      card(I0 + 0.8, T0 - 0.6, 'Co-op events', 'King of the Hill', 'place'),
      card(T0 + 0.8, J0 - 0.6, 'The winch', 'No one left behind', 'place'),
      card(E0 + 0.9, F0 - 0.6, 'The Far Country', 'The World Tree', 'place'),
    ]
    // THE SKIP (2026-12-10, CrazyGames — "land new users in gameplay … a maximum of one click"): a SKIP button always
    //  there, one click or tap ends the film; Space, Enter or Esc too. (A touch held anywhere else still skips, as before.)
    //  The device by CrazyGames' word when there is one (body.touch — DeviceProfile), never by the pointer's kind.
    const touch = isMobileDevice()
    this.skipEl = Object.assign(document.createElement('button'), { className: 'oth-intro-skip', type: 'button' })
    this.skipEl.innerHTML = touch ? '<span>Skip</span><i>▸</i>' : '<kbd>Space</kbd><span>Skip</span><i>▸</i>'
    this.skipEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!this.over && this.skipping < 0) this.skipping = 0 })
    document.body.append(this.veil, ...this.cards.map((c) => c.el), this.skipEl)
    h.cine(true)
    const down = (e: KeyboardEvent) => {
      if (this.over) return
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Escape') {
        e.preventDefault(); e.stopPropagation()
        if (!e.repeat && this.skipping < 0) this.skipping = 0
      }
    }
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') this.skipHeld = 0 }
    const pd = (e: PointerEvent) => { if (this.over) return; if (e.pointerType !== 'mouse') this.skipHeld = Math.max(this.skipHeld, 1e-3) }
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
    this.skipEl.classList.toggle('on', this.t > 1.2)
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
    this.h.rain(false)
    this.h.expose(1)
    this.h.drive?.wet(false)
    this.h.plane?.hide()
    this.h.drive?.others?.none()
    this.h.drive?.rope?.(-1)
    this.h.drive?.show(false, true)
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
    this.carOn = this.realOn = this.fpp = false
    // (the friends' cars and the tow line: the shots they're in ask for them)
    h.drive?.others?.none()
    if (t < T0 || t >= J0) h.drive?.rope?.(-1)
    // (the shower: the rain drive's alone — on and off under the black of its two ends)
    const wet = t >= J0 && t < K0
    h.rain(wet)
    h.drive?.wet(wet)
    h.expose(!wet ? 1 : t < J1 ? RAIN_EXP[0] : RAIN_EXP[1])
    if (t < K0 || t >= E0) h.plane?.hide()
    // the veil: black at the start and between the shots, WHITE into the peak's
    if (this.skipping < 0) {
      const dip = (at: number) => clamp01(1 - Math.abs(t - at) / 0.45)
      const white = t >= B0 - 0.5 && t < B0 + 2 ? (t < B0 ? (t - (B0 - 0.5)) / 0.5 : 1 - smooth((t - B0) / 2)) : 0
      const black = Math.max(t < 1 ? 1 : t < 3.5 ? 1 - smooth((t - 1) / 2.5) : 0, dip(D0), dip(G0), dip(H0), dip(I0), dip(T0), dip(J0), dip(K0), dip(E0), dip(F0))
      if (white > 0) this.setVeil('#f6f3ec', white)
      else this.setVeil('#000', black)
    }
    this.showCards(t)

    let fov: number
    if (t < B0) fov = this.dawn(t)
    else if (t < D0) {
      // B: round the lookout tower on the peak's top — close, slow, the country falling away behind it
      const u = (t - B0) / (D0 - B0), a = 2.3 + 0.55 * u, r = 34 - 6 * u
      cam.set(PEAK[0] + Math.cos(a) * r, PEAK[1] + 11 + 4 * u, PEAK[2] + Math.sin(a) * r)
      look.set(PEAK[0], PEAK[1] + 12, PEAK[2])
      fov = 48
    } else if (t < G0) fov = along([
      // D: Hidden Falls from downstream (west) — low over the pool, drifting in toward the white water
      { t: D0, p: [FALLS[0] - 72, FALLS[1] + 7, FALLS[2] + 10], l: [FALLS[0] + 9, FALLS[1] + 19, FALLS[2] - 1], fov: 48 },
      { t: G0, p: [FALLS[0] - 46, FALLS[1] + 10, FALLS[2] + 4], l: [FALLS[0] + 9, FALLS[1] + 22, FALLS[2] - 1], fov: 46 },
    ], t, cam, look, (u) => u)
    else if (t < H0) fov = this.isleReveal(t)
    else if (t < I0) fov = this.isleClimb(t)
    else if (t < T0) fov = this.isleTop(t)
    else if (t < J0) fov = this.tow(t)
    else if (t < K0) fov = this.rainDrive(t)
    else if (t < E0) fov = this.flight(t)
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

    // (the car: the film's in its shots — drawn there already —, else none; the real one once the drive has ended on it)
    if (!this.carOn) h.drive?.show(false, this.realOn)
    if (this.fpp) {
      // (from the driver's eyes: his eye and his view, as they are)
      h.camera.position.copy(cam)
      h.camera.quaternion.copy(this.fq)
    } else {
      // never under the ground (1.5 m) or the water
      const g = Math.max(h.map.height(cam.x, cam.z), h.map.waterAt(cam.x, cam.z) ?? -1e9) + 1.5
      if (cam.y < g) cam.y = g
      h.camera.position.copy(cam)
      h.camera.lookAt(look)
    }
    h.camera.updateMatrixWorld()
    h.setFov(fov)
  }

  // ---- the film's car on a way ---------------------------------------------------------------------------------
  private carOn = false
  private realOn = false
  private fpp = false
  private readonly fq = new GFX.Quaternion()
  private readonly lens = new Map<GFX.Vector3[], number[]>()
  private lastWay: GFX.Vector3[] | null = null
  private lift: number | null = null
  private readonly pa = new GFX.Vector3()
  private readonly pb = new GFX.Vector3()
  /** A way's lengths: to each of its points (m). */
  private lenOf(P: GFX.Vector3[]): number[] {
    let S = this.lens.get(P)
    if (!S) { let s = 0; S = P.map((p, i) => (s += i ? p.distanceTo(P[i - 1]) : 0)); this.lens.set(P, S) }
    return S
  }
  /** The point s metres along the way P (x, z — its height the ground's). */
  private wayAt(P: GFX.Vector3[], s: number, out: GFX.Vector3): GFX.Vector3 {
    const S = this.lenOf(P), ss = Math.max(0, Math.min(S[S.length - 1], s))
    let i = 0
    while (i < S.length - 2 && S[i + 1] < ss) i++
    return out.lerpVectors(P[i], P[i + 1], clamp01((ss - S[i]) / Math.max(1e-3, S[i + 1] - S[i])))
  }
  /** The film's car s metres along the way P: where (dp), turned (dq) — heading for the way 7 m on (no step at a
   *  point of it: the view from the driver's eyes turns with it), tilted as the ground under its wheels. */
  private carAt(P: GFX.Vector3[], s: number, lift: number, side = 0): void {
    const map = this.h.map, a = this.wayAt(P, s, this.pa), b = this.wayAt(P, s + 7, this.pb)
    let x = a.x, z = a.z
    let hx = b.x - x, hz = b.z - z
    // (the way's end: on as it was going)
    if (hx * hx + hz * hz < 1) { const c = this.wayAt(P, s - 3, this.pb); hx = x - c.x; hz = z - c.z }
    const hl = Math.hypot(hx, hz) || 1
    const fx = hx / hl, fz = hz / hl, rx = -fz, rz = fx
    // (`side` m to the way's right: a friend's car beside the line)
    x += rx * side; z += rz * side
    const hF = map.height(x + fx * 1.4, z + fz * 1.4), hB = map.height(x - fx * 1.4, z - fz * 1.4), hR = map.height(x + rx * 0.9, z + rz * 0.9), hL = map.height(x - rx * 0.9, z - rz * 0.9)
    this.dy.set(-(hR - hL) / 1.8 * rx - (hF - hB) / 2.8 * fx, 1, -(hR - hL) / 1.8 * rz - (hF - hB) / 2.8 * fz).normalize()
    this.dz.set(-fx, 0, -fz)                                          // (the car's forward is its −z)
    this.dx.crossVectors(this.dy, this.dz).normalize()
    this.dz.crossVectors(this.dx, this.dy).normalize()
    this.dm.makeBasis(this.dx, this.dy, this.dz)
    this.dq.setFromRotationMatrix(this.dm)
    this.dp.set(x, (hF + hB + hR + hL) / 4 + lift, z)
  }
  /** The film's car drawn at (dp, dq) this frame, going at `speed` on the way P (a new way, a seek: no turn read
   *  from the jump). */
  private put(P: GFX.Vector3[], speed: number, t: number): void {
    const D = this.h.drive!
    const dt = this.lastWay !== P || this.lastDrive < 0 || t < this.lastDrive || t - this.lastDrive > 0.25 ? 0 : t - this.lastDrive
    this.lastWay = P
    this.lastDrive = t
    this.carOn = true
    this.dtLast = Math.min(dt, 0.1)
    D.show(true, false)
    D.car.pose([this.dp.x, this.dp.y, this.dp.z], [this.dq.x, this.dq.y, this.dq.z, this.dq.w], speed, this.dtLast)
  }
  private dtLast = 0
  private readonly hp = new GFX.Vector3()
  private readonly hq = new GFX.Quaternion()
  /** THE FRIENDS' CARS on the way with ours (co-op's shots — ours at s, just put): each at its spot behind and beside
   *  it, `tau` s into its gaining; (dp, dq) left ours. */
  private friends(P: GFX.Vector3[], s: number, speed: number, tau: number, spots: readonly Spot[]): void {
    const O = this.h.drive?.others
    if (!O) return
    this.hp.copy(this.dp); this.hq.copy(this.dq)
    for (let i = 0; i < Math.min(O.n, spots.length); i++) {
      const [back, side, dv] = spots[i]
      this.carAt(P, Math.max(0, s - back + dv * tau), this.lift ?? 0, side)
      O.pose(i, [this.dp.x, this.dp.y, this.dp.z], [this.dq.x, this.dq.y, this.dq.z, this.dq.w], speed + dv, this.dtLast)
    }
    this.dp.copy(this.hp); this.dq.copy(this.hq)
  }
  /** The car's forward on the ground (x, z), from dq. */
  private ahead(): [number, number] {
    const q = this.dq, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), fl = Math.hypot(fx, fz) || 1
    return [fx / fl, fz / fl]
  }

  /** G — THE ISLAND: low over the broken bridge toward it, the peak ahead; the car small on its shore road. */
  private isleReveal(t: number): number {
    const D = this.h.drive, P = D?.isle
    if (D && P) { const s = 46 + ISLE_V * (t - G0); this.carAt(P, s, (this.lift ??= D.end().lift)); this.put(P, ISLE_V, t); this.friends(P, s, ISLE_V, 0, CONVOY) }
    const [a, b] = BRIDGE, dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L
    return along([
      // (from behind the shore end, along the deck's side and down to it — the island and its peak the end of the line)
      { t: G0, p: [a[0] - ux * 26 - uz * 8, LAKE_Y + 13, a[2] - uz * 26 + ux * 8], l: [ISLE_TOP[0], ISLE_TOP[1] - 14, ISLE_TOP[2]], fov: 46 },
      { t: H0, p: [a[0] + ux * 34 - uz * 5, LAKE_Y + 8, a[2] + uz * 34 + ux * 5], l: [ISLE_TOP[0], ISLE_TOP[1] - 8, ISLE_TOP[2]], fov: 43 },
    ], t, this.cam, this.look, (u) => u)
  }

  /** H — THE CLIMB: the car on the road up the island's peak, seen from the bank above it — the lake behind. */
  private isleClimb(t: number): number {
    const D = this.h.drive, P = D?.isle, map = this.h.map, u = (t - H0) / (I0 - H0)
    if (!D || !P) return this.isleRound(u, 0)
    const S = this.lenOf(P), L = S[S.length - 1], s0 = L - 196
    this.carAt(P, s0 + ISLE_V * (t - H0), (this.lift ??= D.end().lift))
    this.put(P, ISLE_V, t)
    this.friends(P, s0 + ISLE_V * (t - H0), ISLE_V, t - H0, CLIMBERS)
    // (a tripod on the high side of the road where the car will pass, drifting a little; it turns with the car)
    const m = this.wayAt(P, s0 + ISLE_V * (I0 - H0) * 0.93, this.pa), n = this.wayAt(P, s0 + ISLE_V * (I0 - H0) * 0.93 + 4, this.pb)
    const tx = n.x - m.x, tz = n.z - m.z, tl = Math.hypot(tx, tz) || 1, sx = -tz / tl, sz = tx / tl
    const up = map.height(m.x + sx * 8, m.z + sz * 8) >= map.height(m.x - sx * 8, m.z - sz * 8) ? 1 : -1
    const cx = m.x + sx * up * (8 - 1.2 * u) + (tx / tl) * (1.5 * u), cz = m.z + sz * up * (8 - 1.2 * u) + (tz / tl) * (1.5 * u)
    this.cam.set(cx, map.height(cx, cz) + 2.5 + 0.5 * u, cz)
    // (on the race: from our car, leading, back to the middle of the four as they come by)
    const mid = this.wayAt(P, s0 + ISLE_V * (t - H0) - 9 * smooth(u), this.pb)
    this.look.set(mid.x, map.height(mid.x, mid.z) + 0.9, mid.z)
    return 48 - 3 * u
  }

  /** I — THE TOP: the car comes out on the peak's plate and stops; the camera rises round it — the lake, the valley. */
  private isleTop(t: number): number {
    const D = this.h.drive, P = D?.isle, u = (t - I0) / (T0 - I0)
    if (!D || !P) return this.isleRound(u, 1)
    // (steady, then braking over 2.5 s to a stop 5 m short of the plate's middle — half a second before the shot ends)
    const S = this.lenOf(P), stop = S[S.length - 1] - 5, T = T0 - I0 - 0.5, tau = Math.min(T, t - I0), brake = T - 2.5
    const run = tau < brake ? ISLE_V * tau : ISLE_V * brake + ISLE_V * ((tau - brake) - (tau - brake) ** 2 / 5)
    const speed = tau < brake ? ISLE_V : Math.max(0, ISLE_V * (1 - (tau - brake) / 2.5))
    const s = stop - (ISLE_V * brake + ISLE_V * 1.25) + run
    this.carAt(P, s, (this.lift ??= D.end().lift))
    this.put(P, speed, t)
    this.friends(P, s, speed, 0, KINGS)
    // (round where it will stop: from low by the road's last bend — the car coming on out of the sunrise — up and
    //  round to its west side: the car on the top against the morning, the lake under it)
    const e = this.wayAt(P, stop, this.pa), b = this.wayAt(P, stop - 6, this.pb), back = Math.atan2(b.z - e.z, b.x - e.x)
    const k = smooth(u), a = back + TOP_A0 + (TOP_A1 - TOP_A0) * k, r = 10 + 5 * k
    this.cam.set(e.x + Math.cos(a) * r, e.y + 1.8 + 3.4 * k, e.z + Math.sin(a) * r)
    this.look.set(this.dp.x + (e.x - this.dp.x) * k, this.dp.y + 1.0 + 0.5 * k, this.dp.z + (e.z - this.dp.z) * k)
    return 46 + 3 * k
  }
  /** T — THE TOW: our car hauling a friend's up the island's hill on the winch line, slowly; from low on the bank
   *  ahead of them, the two coming up toward the lens — the lake behind. */
  private tow(t: number): number {
    const D = this.h.drive, P = D?.isle, map = this.h.map, u = (t - T0) / (J0 - T0)
    if (!D || !P) return this.isleRound(u, 0.5)
    const S = this.lenOf(P), s0 = S[S.length - 1] - TOW_S0, s = s0 + TOW_V * (t - T0)
    this.carAt(P, s, (this.lift ??= D.end().lift))
    this.put(P, TOW_V, t)
    this.friends(P, s, TOW_V, 0, [[TOW_GAP, 0, 0]])
    D.rope?.(0)
    // (a tripod on the road's high side, a little past where they'll be at the end; it looks back down the line —
    //  from our car's tail to the friend's nose, the line between them)
    const e = s0 + TOW_V * (J0 - T0)
    const m = this.wayAt(P, e + 5, this.pa), n = this.wayAt(P, e + 9, this.pb)
    const tx = n.x - m.x, tz = n.z - m.z, tl = Math.hypot(tx, tz) || 1, sx = -tz / tl, sz = tx / tl
    const up = map.height(m.x + sx * 8, m.z + sz * 8) >= map.height(m.x - sx * 8, m.z - sz * 8) ? 1 : -1
    const cx = m.x + sx * up * (3 + 0.5 * u), cz = m.z + sz * up * (3 + 0.5 * u)
    this.cam.set(cx, map.height(cx, cz) + 2.1 + 0.4 * u, cz)
    const mid = this.wayAt(P, s - TOW_GAP * 0.5, this.pb)
    this.look.set(mid.x, map.height(mid.x, mid.z) + 0.8, mid.z)
    return 40 - 3 * u
  }
  /** (no car for the island — ?introdrive=0, ?isle=0) H, I: round the peak from the air instead. */
  private isleRound(u: number, half: number): number {
    const a = 1.2 + 0.35 * (u + half), r = 150 - 30 * (u + half) * 0.5
    this.cam.set(ISLE_TOP[0] + Math.cos(a) * r, ISLE_TOP[1] + 18 + 6 * u, ISLE_TOP[2] + Math.sin(a) * r)
    this.look.set(ISLE_TOP[0], ISLE_TOP[1] - 6, ISLE_TOP[2])
    return 46
  }

  /** J — THE RAIN DRIVE: down the valley peak's track in a shower. From the driver's eyes — the wheel in his hands, the
   *  wipers going, the lens pushing in through the swept glass to the far land; then (J1, a cut) from behind and above,
   *  pulling back and widening: the car small on the hillside, the country in the rain. */
  private rainDrive(t: number): number {
    const D = this.h.drive, P = D?.hill
    if (!D || !P) {
      // (no car: the valley's peak in the rain, a slow drift)
      const u = (t - J0) / (K0 - J0), a = 0.9 + 0.3 * u
      this.cam.set(PEAK[0] + Math.cos(a) * 120, PEAK[1] + 6 + 8 * u, PEAK[2] + Math.sin(a) * 120)
      this.look.set(PEAK[0], PEAK[1] - 4, PEAK[2])
      return 48
    }
    this.carAt(P, HILL_S0 + HILL_V * (t - J0), (this.lift ??= D.end().lift))
    this.put(P, HILL_V, t)
    if (t < J1 && D.eye(this.cam, this.fq)) {
      this.fpp = true
      // (the cabin's own lens — the wheel, the dials, the blades —, held a second; then in, the view lifting off the
      //  dials to the land past the bonnet)
      const k = smooth(clamp01(((t - J0) / (J1 - J0) - 0.22) / 0.78))
      this.fq.multiply(this.dq.setFromAxisAngle(this.dx.set(1, 0, 0), 0.17 * k))
      return 62 - 15 * k
    }
    // (behind and above, along the way it was going at the cut — no swing as the track bends —, pulling back)
    const c = this.wayAt(P, HILL_S0 + HILL_V * (J1 - J0), this.pa), n = this.wayAt(P, HILL_S0 + HILL_V * (J1 - J0) + 12, this.pb)
    const hx = n.x - c.x, hz = n.z - c.z, hl = Math.hypot(hx, hz) || 1, fx = hx / hl, fz = hz / hl
    const u = clamp01((t - J1) / (K0 - J1)), k = smooth(u), back = 8 + 20 * k, side = 3.5 + 3 * k
    this.cam.set(this.dp.x - fx * back - fz * side, this.dp.y + 3 + 10 * k, this.dp.z - fz * back + fx * side)
    this.look.set(this.dp.x + fx * (6 + 30 * k), this.dp.y + 0.8 - 2 * k, this.dp.z + fz * (6 + 30 * k))
    return 44 + 10 * k
  }

  private lastFly = -1
  private readonly fp = new GFX.Vector3()
  /** K — THE PLANE: round the island's peak in a banked turn, low over the lake; the camera off its outer wing, a
   *  little above — the island and the water turning under it —, then falling behind as it pulls ahead and away. */
  private flight(t: number): number {
    const h = this.h, u = (t - K0) / (E0 - K0), R = FLY_R, w = (FLY_V / R) * FLY_DIR
    const at = (a: number, r: number, y: number, out: GFX.Vector3) => out.set(ISLE_TOP[0] + Math.cos(a) * r, y, ISLE_TOP[2] + Math.sin(a) * r)
    const a = FLY_A0 + w * (t - K0), y = LAKE_Y + 74 + 5 * u
    const p = at(a, R, y, this.fp)
    // (its nose along the circle, a little up; its wings banked into the turn — tan φ = v² / g R)
    const fx = -Math.sin(a) * FLY_DIR, fz = Math.cos(a) * FLY_DIR, bank = Math.atan((FLY_V * FLY_V) / (9.81 * R))
    this.dz.set(-fx, -0.04, -fz).normalize()
    this.dy.set(-Math.cos(a) * Math.sin(bank), Math.cos(bank), -Math.sin(a) * Math.sin(bank))
    this.dx.crossVectors(this.dy, this.dz).normalize()
    this.dy.crossVectors(this.dz, this.dx).normalize()
    this.dm.makeBasis(this.dx, this.dy, this.dz)
    this.dq.setFromRotationMatrix(this.dm)
    const dt = this.lastFly < 0 || t < this.lastFly || t - this.lastFly > 0.25 ? 0 : t - this.lastFly
    this.lastFly = t
    h.plane?.pose(p, this.dq, dt)
    // the camera: outside the turn, behind its wing and over it — then further behind
    const lag = (12 + 20 * u * u) / R * FLY_DIR
    at(a - lag, R + 12 - 2 * u, y + 4 + 3 * u, this.cam)
    this.look.set(p.x + fx * 6 * u, p.y - 0.5, p.z + fz * 6 * u)
    return 46 - 3 * u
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
  /** The car on the way home at the film's second t: where (dp), turned (dq) — its speed returned. */
  private drivePose(t: number): number {
    const D = this.h.drive!, P = D.path!, end = (this.endPose ??= D.end())
    const S = this.lenOf(P), L = S[S.length - 1]
    // (at a steady pace, then braking over its last 3 s to a stop at the end)
    const T = DRIVE_S, v0 = L / (T - 1.5), tau = clamp01((t - F0) / T) * T, brake = T - 3
    const s = tau < brake ? v0 * tau : v0 * brake + v0 * ((tau - brake) - (tau - brake) ** 2 / 6)
    const speed = tau < brake ? v0 : Math.max(0, v0 * (1 - (tau - brake) / 3))
    this.carAt(P, s, end.lift)
    // (its last second: eased onto the real car's own pose — the swap unseen)
    const w = smooth(clamp01((tau - (T - 1.2)) / 1.2))
    if (w > 0) { this.dp.lerp(end.p, w); this.dq.slerp(end.q, w) }
    return speed
  }

  /** F — THE DRIVE HOME: the car up the hillside to the knoll, the camera beside it, then round to play's first view. */
  private home(t: number): number {
    this.hand ??= this.h.handoff()
    const D = this.h.drive
    this.realOn = true
    if (D && D.path) {
      const speed = this.drivePose(t)
      // (the film's car drawn till it has stopped on the real one's place — then the real one, the same pose)
      if (t < F0 + DRIVE_S + 0.3) { this.realOn = false; this.put(D.path, speed, t) }
      // the camera: low on the way's side a little ahead, the car coming past it — falling behind, rising; then round
      // to the hand-off
      const k = clamp01((t - F0) / DRIVE_S)
      const [ux, uz] = this.ahead(), sx = -uz, sz = ux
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
