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
 *
 * STOOD UP ONTO WHAT'S THERE (2026-12-14, later — benchall.mjs, every seat sat on and left): the step on after standing
 * went to the LAND's height half a metre before the seat whatever stood there — off a lookout's DECK he was set down
 * on the ground 6 and 10 m under it, and by a camp's fire INSIDE its ring's box, where he could not move. Now the place
 * to step to is looked for (`exit`): the nearest before the seat, then aside, where his capsule meets nothing and the
 * floor is the seat's own (the deck's top, or the land — not a prop's top). And the keys that stand him up are the
 * game's only (`keys`): the pause menu's and the map's W / S / arrows / E stood him up behind them.
 */
export interface BenchesHost {
  camera: GFX.PerspectiveCamera
  hero: Character
  seats: () => Seat[]
  map: { height: (x: number, z: number) => number }
  /** what's solid under (x, z) from the height `from` down: the land, a deck's top, a prop's (Physics.surface) */
  ground: (x: number, z: number, from: number) => number
  /** room for him to stand at (x, z), his feet at y: his capsule in nothing static (Physics.standFree) */
  room: (x: number, z: number, y: number) => boolean
  /** the keys are the game's now (no pause menu, no map, no card over it) */
  keys: () => boolean
  /** on foot, free to sit (nothing else going on: no cut, no pause, no map …) */
  free: () => boolean
  /** the controls held while sat (main.ts: its cut) — null: given back */
  hold: (f: ((dt: number) => void) | null) => void
  /** the controls still held by f (something else — an event's start, a teleport — may have taken them) */
  holds: (f: (dt: number) => void) => boolean
  /** the other players on foot near (a seat taken by one is not offered) */
  others: () => { x: number; z: number }[]
  /** (co-op) another player who goes first sits on this very place — two pressed SIT on one place at the same moment,
   *  before either saw the other there: the one who goes second gets up again (main.ts: the lower session id first) */
  rival?: (x: number, z: number) => boolean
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
/** WHERE TO STEP TO, tried in order (m: before the place, to its right) — the nearest first: straight on, then aside
 *  (a camp's log has its fire 1.2 m before it: the way out is along the log), then past the seat's ends */
const EXITS: [number, number][] = []
for (const d of [STEP_OFF, 0.75, 1.05, 1.4]) for (const l of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) EXITS.push([d, l])
EXITS.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]))
/** (m/s) the step's pace */
const STEP_V = 1.5

/** (h: the walker's heading sat — he faces (−sin h, −cos h), as the cars: the seat's way + π) */
interface Spot { seat: Seat; x: number; z: number; y: number; h: number }

export class Benches {
  private readonly btn: HTMLButtonElement
  private at: Spot | null = null
  /** sat (or sitting down / standing up) — its spot and phase */
  private sat: { spot: Spot; phase: 'glide' | 'down' | 'rest' | 'up' | 'off'; t: number; fx: number; fz: number; fh: number; exit?: { x: number; y: number; z: number; h: number; d: number }; yield?: boolean } | null = null
  private scanT = 0
  private rivalT = 0
  private readonly v = new GFX.Vector3()

  constructor(private readonly h: BenchesHost) {
    this.btn = Object.assign(document.createElement('button'), { className: 'oth-crate-btn', type: 'button' })
    document.body.appendChild(this.btn)
    this.btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.press() })
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return
      // (the game's keys only: behind the pause menu or the map their W / S / arrows / E stood him up — 2026-12-14)
      if (!this.h.keys()) return
      if (e.code === 'KeyE' && (this.at || this.sat)) { e.preventDefault(); e.stopImmediatePropagation(); this.press(); return }
      // (sat: a step or a jump stands him up)
      if (this.sat?.phase === 'rest' && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) this.stand()
    }, true)
    this.label()
  }

  /** sat or busy sitting / standing (the controls held, the camera its own) */
  get sitting(): boolean { return !!this.sat }
  /** ON THE SEAT — sitting down or resting: (co-op) said in the pose. Not the walk to it nor the standing up: the
   *  others' screens play their own sit-down and stand-up from the moment it turns (Remotes.sitStep) — said through
   *  the stand too, they saw him get up 1.7 s late, then jump to where he had walked meanwhile. */
  get seated(): boolean { return this.sat?.phase === 'down' || this.sat?.phase === 'rest' }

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
    S.exit = this.exit(S.spot)
    // (stood: a step on, clear of the seat's solid — given back there, he stood in it and could not move)
    this.h.hero.play('sit_up', { fade: 0.2, then: () => { if (this.sat !== S) return; S.phase = 'off'; S.t = 0; this.h.hero.play('walk', { fade: 0.15 }) } })
    this.label()
  }

  /** stood again: given back to the controller where he stands */
  private done(): void {
    const S = this.sat
    if (!S) return
    this.sat = null
    const e = S.exit ?? this.exit(S.spot)
    this.h.hold(null)
    this.h.hero.appear(e.x, e.z, e.h, e.y)
    this.btn.classList.remove('on')
    this.label()
  }

  /** WHERE HE STEPS TO, stood up from `sp`: the nearest of EXITS where his capsule meets nothing static and the floor
   *  is the seat's own — on a DECK (the seat well over the land) its top, else the land itself, never a prop's top (a
   *  fire ring's stones, a crate). None free: straight on, on what's solid there. (h: facing the way he steps.) */
  private exit(sp: Spot): { x: number; y: number; z: number; h: number; d: number } {
    const h = this.h, fx = Math.sin(sp.seat.h), fz = Math.cos(sp.seat.h), rx = fz, rz = -fx
    const deck = sp.y - h.map.height(sp.x, sp.z) > 0.6
    const at = (d: number, l: number) => {
      const x = sp.x + fx * d + rx * l, z = sp.z + fz * d + rz * l
      return { x, z, y: h.ground(x, z, sp.y + 1.2), h: Math.atan2(-(fx * d + rx * l), -(fz * d + rz * l)), d: Math.hypot(d, l) }
    }
    for (const [d, l] of EXITS) {
      const e = at(d, l)
      if (deck ? Math.abs(e.y - sp.y) > 0.25 : e.y - h.map.height(e.x, e.z) > 0.08 || Math.abs(e.y - sp.y) > 0.9) continue
      if (h.room(e.x, e.z, e.y)) return e
    }
    return at(STEP_OFF, 0)
  }

  private readonly stepFn = (dt: number) => this.step(dt)
  /** (each frame while held — main's cut) the glide, then the clips */
  private step(dt: number): void {
    const S = this.sat
    if (!S) return
    const H = this.h.hero, sp = S.spot
    if (S.phase === 'off') {
      // (the step to the place found — `exit`: turned the way it goes, his feet to its floor)
      const e = (S.exit ??= this.exit(sp))
      S.t = Math.min(1, S.t + dt / Math.max(0.35, e.d / STEP_V))
      const k = S.t * S.t * (3 - 2 * S.t)
      H.pos.set(sp.x + (e.x - sp.x) * k, sp.y + (e.y - sp.y) * k, sp.z + (e.z - sp.z) * k)
      H.heading = sp.h + Math.atan2(Math.sin(e.h - sp.h), Math.cos(e.h - sp.h)) * Math.min(1, S.t * 2)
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
        H.play('sit_down', { fade: 0.15, then: () => { if (this.sat !== S) return; S.phase = 'rest'; if (S.yield) this.stand(); else H.play('sit_rest', { fade: 0.3 }) } })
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
      // (ONE A PLACE — co-op: taken at the same moment by a player who goes first: up again, once sat)
      if (h.rival && S.phase !== 'up' && S.phase !== 'off' && (this.rivalT -= dt) <= 0) {
        this.rivalT = 0.25
        if (h.rival(S.spot.x, S.spot.z)) { if (S.phase === 'rest') this.stand(); else S.yield = true }
      }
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
