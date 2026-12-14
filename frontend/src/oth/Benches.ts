import * as GFX from './gfx'
import type { Character } from './Character'
import type { Seat } from './benchSeats'

/**
 * SIT AND REST ON A BENCH (2026-12-14 — the user: "add new animation to users for sitting and resting. users can sit on
 * any bench in the game. so show a btn when users reach a bench, so put bench in all view point and in camps"):
 * every seat the places built (benchSeats.ts — the viewpoints' benches, the camps' log seats, the river shelters' log)
 * offers itself to a player on foot within REACH of it: a button over it, as the crates' (E, a click on it, a tap). Sat:
 * the walker glides the last steps to it, turns, sits down (rest.glb — scripts/oth/fight.py SET=rest), rests — a loop,
 * breathing, looking round —, and stands up again at E, the button, a step (W A S D) or a jump. Two to a long bench, side
 * by side; a place another player sits in is not offered (co-op: their seat seen in their pose — Remotes). ?benches=0: none.
 */
export interface BenchesHost {
  camera: GFX.PerspectiveCamera
  hero: Character
  seats: () => Seat[]
  map: { height: (x: number, z: number) => number }
  /** on foot, free to sit (nothing else going on: no cut, no pause, no map …) */
  free: () => boolean
  /** the controls held while sat (main.ts: its cut) — null: given back */
  hold: (f: ((dt: number) => void) | null) => void
  /** the controls still held by f (something else — an event's start, a teleport — may have taken them) */
  holds: (f: (dt: number) => void) => boolean
  /** the other players on foot near (a seat taken by one is not offered) */
  others: () => { x: number; z: number }[]
  /** (phones: no key on the button) */
  touch: () => boolean
}

/** (m) how near the place one stands to sit from: the button up */
const REACH = 1.6
/** the clip's seat: its top this far over his feet's ground, its middle this far behind where he stood (fight.py) */
const SEAT_H = 0.45, SEAT_BACK = 0.22
/** (s) the glide to the place before sitting */
const GLIDE = 0.35
/** (m) the step on after standing: clear of the seat's solid (a bench's reaches 0.3 m before its middle, the walker's 0.3 m round) */
const STEP_OFF = 0.5

/** (h: the walker's heading sat — he faces (−sin h, −cos h), as the cars: the seat's way + π) */
interface Spot { seat: Seat; x: number; z: number; y: number; h: number }

export class Benches {
  private readonly btn: HTMLButtonElement
  private at: Spot | null = null
  /** sat (or sitting down / standing up) — its spot and phase */
  private sat: { spot: Spot; phase: 'glide' | 'down' | 'rest' | 'up' | 'off'; t: number; fx: number; fz: number; fh: number } | null = null
  private scanT = 0
  private readonly v = new GFX.Vector3()

  constructor(private readonly h: BenchesHost) {
    this.btn = Object.assign(document.createElement('button'), { className: 'oth-crate-btn', type: 'button' })
    document.body.appendChild(this.btn)
    this.btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.press() })
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return
      if (e.code === 'KeyE' && (this.at || this.sat)) { e.preventDefault(); e.stopImmediatePropagation(); this.press(); return }
      // (sat: a step or a jump stands him up)
      if (this.sat?.phase === 'rest' && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) this.stand()
    }, true)
    this.label()
  }

  /** sat or busy sitting / standing: (co-op) said in the pose */
  get sitting(): boolean { return !!this.sat }

  private label(): void {
    const up = !!this.sat
    this.btn.innerHTML = `<kbd>E</kbd><span>${up ? 'Stand up' : 'Sit'}</span>`
  }

  private press(): void {
    if (this.sat) { if (this.sat.phase === 'rest') this.stand(); return }
    const s = this.at
    if (!s || !this.h.free()) return
    const H = this.h.hero
    this.sat = { spot: s, phase: 'glide', t: 0, fx: H.pos.x, fz: H.pos.z, fh: H.heading }
    this.at = null
    H.stage(H.pos.x, H.pos.y, H.pos.z, H.heading)
    H.play('idle', { fade: 0.15 })
    this.h.hold(this.stepFn)
    this.label()
  }

  private stand(): void {
    const S = this.sat
    if (!S || S.phase !== 'rest') return
    S.phase = 'up'
    // (stood: a step on, clear of the seat's solid — given back there, he stood in it and could not move)
    this.h.hero.play('sit_up', { fade: 0.2, then: () => { if (this.sat !== S) return; S.phase = 'off'; S.t = 0; this.h.hero.play('walk', { fade: 0.15 }) } })
    this.label()
  }

  /** stood again: given back to the controller where he stands */
  private done(): void {
    const S = this.sat
    if (!S) return
    this.sat = null
    const sp = S.spot, fx = Math.sin(sp.seat.h), fz = Math.cos(sp.seat.h)
    const x = sp.x + fx * STEP_OFF, z = sp.z + fz * STEP_OFF
    this.h.hold(null)
    this.h.hero.appear(x, z, sp.h, this.h.map.height(x, z))
    this.btn.classList.remove('on')
    this.label()
  }

  private readonly stepFn = (dt: number) => this.step(dt)
  /** (each frame while held — main's cut) the glide, then the clips */
  private step(dt: number): void {
    const S = this.sat
    if (!S) return
    const H = this.h.hero, sp = S.spot
    if (S.phase === 'off') {
      S.t = Math.min(1, S.t + dt / 0.35)
      const fx = Math.sin(sp.seat.h), fz = Math.cos(sp.seat.h)
      H.pos.set(sp.x + fx * STEP_OFF * S.t, H.pos.y + (this.h.map.height(sp.x + fx * STEP_OFF * S.t, sp.z + fz * STEP_OFF * S.t) - H.pos.y) * Math.min(1, dt * 10), sp.z + fz * STEP_OFF * S.t)
      if (S.t >= 1) this.done()
      return
    }
    if (S.phase === 'glide') {
      S.t = Math.min(1, S.t + dt / GLIDE)
      const k = S.t * S.t * (3 - 2 * S.t)
      const d = Math.atan2(Math.sin(sp.h - S.fh), Math.cos(sp.h - S.fh))
      H.pos.set(S.fx + (sp.x - S.fx) * k, H.pos.y + (sp.y - H.pos.y) * Math.min(1, dt * 12), S.fz + (sp.z - S.fz) * k)
      H.heading = S.fh + d * k
      if (S.t >= 1) {
        H.pos.set(sp.x, sp.y, sp.z)
        H.heading = sp.h
        S.phase = 'down'
        H.play('sit_down', { fade: 0.15, then: () => { if (this.sat === S) { S.phase = 'rest'; H.play('sit_rest', { fade: 0.3 }) } } })
      }
    }
  }

  /** The places one could sit at: each seat's one or two (two on a long bench, side by side). */
  private spots(seat: Seat, out: Spot[]): void {
    const fx = Math.sin(seat.h), fz = Math.cos(seat.h), rx = fz, rz = -fx
    const o = seat.half >= 0.7 ? Math.min(0.45, seat.half - 0.3) : 0
    for (const s of o ? [-o, o] : [0]) {
      const x = seat.x + rx * s + fx * SEAT_BACK, z = seat.z + rz * s + fz * SEAT_BACK
      out.push({ seat, x, z, y: seat.y - SEAT_H, h: seat.h + Math.PI })
    }
  }
  private readonly tmp: Spot[] = []

  update(dt: number): void {
    const h = this.h, S = this.sat
    if (S && !h.holds(this.stepFn)) {
      // (the controls taken by something else while sat: it has him now — let go, nothing touched)
      this.sat = null
      this.btn.classList.remove('on')
      this.label()
      return
    }
    if (S) {
      // the button: over his head, to stand up
      if (S.phase === 'rest') this.place(S.spot.x, S.spot.y + 1.75, S.spot.z)
      else this.btn.classList.remove('on')
      this.btn.classList.toggle('touch', h.touch())
      return
    }
    if (!h.free()) { this.at = null; this.btn.classList.remove('on'); return }
    // (looked through 5 times a second: ~150 seats)
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.2
      const p = h.hero.pos, others = h.others()
      let best: Spot | null = null, bd = REACH * REACH
      for (const seat of h.seats()) {
        if (Math.abs(seat.x - p.x) > 4 || Math.abs(seat.z - p.z) > 4 || Math.abs(seat.y - SEAT_H - p.y) > 1.2) continue
        this.tmp.length = 0
        this.spots(seat, this.tmp)
        for (const s of this.tmp) {
          const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2
          if (d >= bd) continue
          if (others.some((o) => (o.x - s.x) ** 2 + (o.z - s.z) ** 2 < 0.45 * 0.45)) continue
          bd = d; best = s
        }
      }
      if (best !== this.at) { this.at = best; this.label() }
    }
    const s = this.at
    if (!s) { this.btn.classList.remove('on'); return }
    this.btn.classList.toggle('touch', h.touch())
    this.place(s.seat.x, s.seat.y + 0.9, s.seat.z)
  }

  private place(x: number, y: number, z: number): void {
    const v = this.v.set(x, y, z).project(this.h.camera)
    const W = innerWidth, H = innerHeight
    let px = (v.x * 0.5 + 0.5) * W, py = (1 - (v.y * 0.5 + 0.5)) * H
    if (v.z > 1 || v.z < -1 || px < 70 || px > W - 70 || py < 60 || py > H - 90) { px = W / 2; py = H * 0.7 }
    this.btn.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%)`
    this.btn.classList.add('on')
  }

  /** (the harness) the seats and where we are */
  get state(): { seats: number; at: boolean; phase: string | null } { return { seats: this.h.seats().length, at: !!this.at, phase: this.sat?.phase ?? null } }
  /** (the harness / a pause) sit at the nearest now — as the button */
  sit(): boolean { if (!this.at) return false; this.press(); return !!this.sat }
  up(): void { this.stand() }
}
