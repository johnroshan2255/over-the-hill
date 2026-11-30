import EVENTS from '../../../proto/events.json'
import * as GFX from './gfx'
import { GroundRing } from './GroundRing'
import type { MapData } from './MapData'
import type { Session } from '../net/Session'
import type { Ev, EventKind } from '../net/wire'

/**
 * THE EVENTS, as a game shows them (2026-11-30 — docs/EVENTS.md, each event's spec in docs/events/*.md; the numbers
 * and the courses: proto/events.json, the server's too). The SERVER runs an event — calls it, keeps its clock, judges
 * everyone from their poses, says the result; here it is only SHOWN and JOINED:
 *
 * - the CARD (top right, under the co-op chip): what's on and where, what to do now, the clock;
 * - the RING on the ground — the start while the call is up, then the event's own (a race's next checkpoint, the
 *   hilltop to hold, the ground to hide in) — and a MARK that points to it from anywhere on the screen, its distance;
 *   the same place on the map and the minimap (`marks` — main.ts adds them to the others');
 * - "I'M IN": said by itself while our player stands in the start ring (`enter`), till the server lists us;
 * - the COUNT (5 … 1, our car held on its brakes), the STANDINGS through the run (once a second from the server), the
 *   RESULT card — and our pay into the purse.
 * HIDE & SEEK: for a seeker the hider's arrow is off the maps and their name shows only within 30 m (`host.hide`);
 * a seeker's car is held through the hider's head start.
 * Off (SETTINGS › PLAY › CO-OP EVENTS): none of it — nothing shown, never entered.
 */
export type { EventKind } from '../net/wire'
type EventMsg = Extract<Ev, { t: 'event' }>
type Row = Extract<Ev, { t: 'result' }>['rows'][number]

const R = EVENTS.rules, K = EVENTS.kinds, C = EVENTS.courses
const TICK = 1000 / R.tickHz
export const EVENT_NAMES: Record<EventKind, string> = { race: K.race.name, climb: K.climb.name, king: K.king.name, hide: K.hide.name }

export interface EventHost {
  session: Session
  map: () => MapData
  scene: GFX.Scene
  camera: GFX.PerspectiveCamera
  /** where our player is (the car, the bike, on foot) */
  pos(): { x: number; y: number; z: number }
  /** SETTINGS › PLAY › CO-OP EVENTS */
  enabled(): boolean
  toast(m: string, ms?: number): void
  chime(): void
  tick(): void
  /** ◆ into the purse (an event's pay) */
  pay(n: number): void
  /** our car held on its brakes (the count; a seeker's wait) */
  hold(on: boolean): void
  /** the player whose arrow is off the maps and whose name shows only close (the hider, when we seek) — 0: nobody */
  hide(sid: number): void
}

interface Cur { id: number; kind: EventKind; phase: 'call' | 'count' | 'run' | 'done'; course: number; endAt: number; headAt: number; entrants: number[]; hider: number }
interface Target { x: number; z: number; r: number; label: string }

const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const el = (tag: string, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e }

export class CoopEvents {
  private cur: Cur | null = null
  private stand: { sid: number; score: number; state: number }[] = []
  private readonly card = el('div', 'oth-event')
  private readonly title = el('b', '')
  private readonly where = el('small', '')
  private readonly line = el('span', '')
  private readonly clock = el('em', '')
  private readonly count = el('div', 'oth-event-count')
  private readonly board = el('div', 'oth-event-stand')
  private readonly result = el('div', 'oth-event-result')
  private readonly mark = el('div', 'oth-event-mark')
  private readonly markDist = el('span', '')
  private readonly ring: GroundRing
  private readonly off: () => void
  private hudT = 0
  private enterT = 0
  private held = false
  private countWas = -1
  private readonly v = new GFX.Vector3()
  /** (the harness) the last result's rows */
  lastResult: Row[] | null = null

  constructor(private readonly h: EventHost) {
    this.card.append(this.title, this.clock, this.where, this.line)
    this.mark.append(el('i', ''), this.markDist)
    document.body.append(this.card, this.count, this.board, this.result, this.mark)
    this.ring = new GroundRing(h.map, { fill: true, lift: 0.16, renderOrder: 5 })
    this.ring.visible = false
    h.scene.add(this.ring.mesh)
    if (this.ring.fill) h.scene.add(this.ring.fill)
    this.off = h.session.on((e) => {
      if (e.t === 'event') this.onEvent(e)
      else if (e.t === 'standing') { if (this.cur?.id === e.id) { this.stand = e.rows; this.cur.endAt = performance.now() + e.left * TICK } }
      else if (e.t === 'result') this.onResult(e.rows, e.id)
      // (a new welcome — back after a dropped line: what was on is told again, or it's over)
      else if (e.t === 'left' && this.cur) this.cur.entrants = this.cur.entrants.filter((s) => s !== e.sid)
    })
  }

  /** In the room's event (an entrant) — the game leaves the camp prompt and such alone meanwhile. */
  get mine(): boolean { return !!this.cur && this.cur.phase !== 'done' && this.cur.entrants.includes(this.h.session.me.sid) }
  /** (the harness) the event as this game has it */
  get state(): (Cur & { left: number; target: Target | null; shown: boolean }) | null {
    return this.cur ? { ...this.cur, left: Math.max(0, this.cur.endAt - performance.now()), target: this.target(), shown: this.card.classList.contains('on') } : null
  }

  private onEvent(e: EventMsg): void {
    const now = performance.now(), was = this.cur
    if (e.phase === 'off') {
      // (called off before it ran — and we had come to its ring: said)
      if (was && was.phase !== 'done' && this.h.enabled() && (was.entrants.includes(this.h.session.me.sid) || this.near(was) < 60)) {
        this.h.toast(e.why === 'few' ? 'Not enough players came — the event is off' : 'The event is off', 3500)
      }
      this.cur = null
      this.stand = []
      this.release()
      return
    }
    const fresh = !was || was.id !== e.id
    this.cur = { id: e.id, kind: e.kind, phase: e.phase, course: e.course, endAt: now + e.left * TICK, headAt: now + e.head * TICK, entrants: e.entrants, hider: e.hider }
    if (fresh) { this.stand = []; this.result.classList.remove('on'); this.lastResult = null; this.names.clear() }
    for (const sid of e.entrants) this.name(sid)
    if (!this.h.enabled()) return
    if (fresh && e.phase === 'call') { this.h.toast(`${EVENT_NAMES[e.kind]} · ${this.courseName()} — drive into the ring to join`, 5200); this.h.chime() }
    if (was && was.phase !== e.phase && e.phase === 'run' && this.mine) {
      this.h.chime()
      if (e.kind === 'hide') this.h.toast(e.hider === this.h.session.me.sid ? 'You hide — get away, out of sight' : `${this.name(e.hider)} hides — wait for the count`, 4200)
    }
    this.hudT = 0
  }

  private onResult(rows: Row[], id: number): void {
    this.lastResult = rows
    const me = rows.find((r) => r.sid === this.h.session.me.sid)
    if (me?.pay) this.h.pay(me.pay)
    this.release()
    if (!this.h.enabled() || !this.cur || this.cur.id !== id) return
    const kind = this.cur.kind
    // the card: the places first, each one's score and pay — ours marked
    const score = (r: Row) => (kind === 'race' ? (r.place && r.score > C.race[this.cur!.course].points.length ? 'Up the tower' : `${Math.floor(r.score)} checkpoints`) : kind === 'climb' ? `+${Math.round(r.score)} m` : `${Math.round(r.score)} s`)
    this.result.replaceChildren(
      el('b', '', EVENT_NAMES[kind]),
      el('span', '', me ? (me.place === 1 ? 'You won' : me.place ? `You came ${['', 'first', 'second', 'third'][me.place] ?? `${me.place}th`}` : 'Over') : 'Over'),
      ...rows.filter((r) => r.place || r.sid === me?.sid).slice(0, 6).map((r) => {
        const row = el('div', r.sid === me?.sid ? 'me' : '')
        row.append(el('i', '', r.place ? String(r.place) : '–'), el('u', '', r.name), el('small', '', score(r)), el('em', '', r.pay ? `+${r.pay} ◆` : ''))
        return row
      }),
    )
    this.result.classList.add('on')
    if (me) this.h.chime()
    setTimeout(() => this.result.classList.remove('on'), R.resultTicks * TICK)
  }

  /** (an entrant's name outlives their leaving the room: the standings still say who "left") */
  private readonly names = new Map<number, string>()
  private name(sid: number): string {
    if (sid === this.h.session.me.sid) return 'You'
    const n = this.h.session.remotes.get(sid)?.name
    if (n) { this.names.set(sid, n); return n }
    return this.names.get(sid) ?? 'Someone'
  }
  private courseName(): string { const c = this.cur; return c ? (C[c.kind] as { name: string }[])[c.course]?.name ?? '' : '' }
  private start(c: Cur): [number, number] { return (C[c.kind] as { start: number[] }[])[c.course].start as [number, number] }
  private near(c: Cur): number { const p = this.h.pos(), s = this.start(c); return Math.hypot(p.x - s[0], p.z - s[1]) }
  private myScore(): number { return this.stand.find((r) => r.sid === this.h.session.me.sid)?.score ?? 0 }

  /** Where to go now: the start ring while it's called; then the event's own place. */
  private target(): Target | null {
    const c = this.cur
    if (!c || c.phase === 'done') return null
    const s = this.start(c)
    if (c.phase !== 'run') return { x: s[0], z: s[1], r: R.startRadius, label: 'Start' }
    if (c.kind === 'race') {
      const pts = C.race[c.course].points, cp = Math.min(pts.length - 1, Math.floor(this.myScore()))
      if (this.stand.find((r) => r.sid === this.h.session.me.sid)?.state === 1) return null
      const last = cp === pts.length - 1
      return { x: pts[cp][0], z: pts[cp][1], r: last ? K.race.footRadius : K.race.checkpointRadius, label: last ? 'The tower' : `Checkpoint ${cp + 1}` }
    }
    if (c.kind === 'climb') { const p = C.climb[c.course].peak; return { x: p[0], z: p[1], r: K.climb.summitRadius, label: 'The top' } }
    if (c.kind === 'king') { const t = C.king[c.course].top; return { x: t[0], z: t[1], r: K.king.ringRadius, label: 'The hill' } }
    return { x: s[0], z: s[1], r: K.hide.bounds, label: 'The ground' }
  }

  /** The event's places for the map and the minimap (a diamond each, named). */
  marks(out: { x: number; z: number; heading: number; colour: string; name: string; site?: boolean }[]): void {
    if (!this.cur || !this.h.enabled()) return
    const t = this.target()
    if (t) out.push({ x: t.x, z: t.z, heading: 0, colour: '#f2a93b', name: `${EVENT_NAMES[this.cur.kind]} · ${t.label}`, site: true })
  }

  private release(): void {
    if (this.held) { this.held = false; this.h.hold(false) }
    this.h.hide(0)
    this.count.classList.remove('on')
    this.countWas = -1
  }

  /** Every frame. */
  update(dt: number): void {
    const c = this.cur, on = !!c && this.h.enabled()
    if (!on) {
      if (this.card.classList.contains('on')) { this.card.classList.remove('on'); document.body.classList.remove('oth-event-on'); this.board.classList.remove('on'); this.mark.classList.remove('on'); this.ring.visible = false; this.release() }
      return
    }
    const now = performance.now(), me = this.h.session.me.sid, mine = c.entrants.includes(me), p = this.h.pos()
    // "I'm in": said while we stand in the start ring, till the server lists us (asked again every 1.5 s: a pose late)
    if (c.phase === 'call' && !mine && (this.enterT -= dt) <= 0 && this.near(c) <= R.startRadius) {
      this.enterT = 1.5
      this.h.session.ask({ t: 'enter', event: c.id }).catch(() => {})
    }
    // held on the brakes: the count; a seeker through the hider's head start
    const seeking = c.kind === 'hide' && c.phase === 'run' && mine && c.hider !== me
    const hold = mine && (c.phase === 'count' || (seeking && now < c.headAt))
    if (hold !== this.held) { this.held = hold; this.h.hold(hold) }
    this.h.hide(c.kind === 'hide' && c.phase !== 'done' && mine && c.hider !== me && c.hider ? c.hider : 0)
    // the count: 5 … 1
    if (c.phase === 'count' && mine) {
      const n = Math.max(1, Math.ceil((c.endAt - now) / 1000))
      if (n !== this.countWas) { this.countWas = n; this.count.textContent = String(n); this.count.classList.add('on'); this.h.tick() }
    } else if (this.countWas !== -1) {
      this.countWas = -1
      if (c.phase === 'run' && mine) { this.count.textContent = c.kind === 'hide' && c.hider !== me ? 'Wait' : 'Go'; setTimeout(() => this.count.classList.remove('on'), 900) } else this.count.classList.remove('on')
    }
    // the ring and the mark that points to it
    const t = this.target()
    this.ring.visible = !!t
    if (t) {
      this.ring.set(t.x, t.z, t.r, t.r > 100 ? 2.4 : 0.9)
      this.ring.uniforms.uTime.value += dt
      this.placeMark(t, p)
    } else this.mark.classList.remove('on')
    if ((this.hudT -= dt) > 0) return
    this.hudT = 0.2
    // the card
    const d = t ? Math.max(0, Math.hypot(t.x - p.x, t.z - p.z) - (t.r > 100 ? 0 : t.r)) : 0
    const dist = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 5) * 5} m`
    let line = '', clock = mmss(c.endAt - now)
    if (c.phase === 'call') line = mine ? `You're in · ${c.entrants.length} ready` : `Drive into the ring to join · ${dist}${c.entrants.length ? ` · ${c.entrants.length} in` : ''}`
    else if (c.phase === 'count') line = mine ? 'Get ready' : `${c.entrants.length} about to start`
    else if (c.phase === 'done') line = 'Over'
    else if (!mine) line = `${c.entrants.length} playing — the next one is yours`
    else if (c.kind === 'race') {
      const done = this.stand.find((r) => r.sid === me)?.state === 1
      line = done ? "You're up — waiting for the rest" : t?.label === 'The tower' ? (d < 1 ? 'Out of the car and up the ladder — F' : `To the tower's foot · ${dist}`) : `${t?.label ?? ''} of ${C.race[c.course].points.length} · ${dist}`
    } else if (c.kind === 'climb') line = `Get as high as you can · your best +${Math.round(this.myScore())} m`
    else if (c.kind === 'king') line = `Hold the ring alone, in your car · you ${Math.round(this.myScore())} s`
    else if (c.hider === me) { if (now < c.headAt) { line = 'Hide! They come in'; clock = mmss(c.headAt - now) } else line = 'Stay out of sight · stay in the ground' }
    else if (now < c.headAt) { line = `${this.name(c.hider)} is hiding · you go in`; clock = mmss(c.headAt - now) }
    else line = `Find ${this.name(c.hider)} — get within ${K.hide.tagRadius} m`
    const title = EVENT_NAMES[c.kind], where = this.courseName()
    if (this.title.textContent !== title) this.title.textContent = title
    if (this.where.textContent !== where) this.where.textContent = where
    if (this.line.textContent !== line) this.line.textContent = line
    if (this.clock.textContent !== clock) this.clock.textContent = clock
    this.card.classList.add('on')
    document.body.classList.add('oth-event-on')
    this.card.classList.toggle('mine', mine)
    // the standings (a run we're in, or watch): the best first
    const show = c.phase === 'run' && this.stand.length > 0 && c.kind !== 'hide'
    this.board.classList.toggle('on', show)
    if (show) {
      const rows = this.stand.slice().sort((a, b) => (b.state === 1 ? 1 : 0) - (a.state === 1 ? 1 : 0) || b.score - a.score).slice(0, 6)
      const fmt = (r: { score: number; state: number }) => (r.state === 2 ? 'left' : c.kind === 'race' ? (r.state === 1 ? 'up' : `${Math.floor(r.score)}`) : c.kind === 'climb' ? `+${Math.round(r.score)} m` : `${Math.round(r.score)} s`)
      const key = rows.map((r) => `${r.sid}:${fmt(r)}`).join('|')
      if (this.board.dataset.k !== key) {
        this.board.dataset.k = key
        this.board.replaceChildren(...rows.map((r, i) => { const row = el('div', r.sid === me ? 'me' : ''); row.append(el('i', '', String(i + 1)), el('u', '', this.name(r.sid)), el('em', '', fmt(r))); return row }))
      }
    }
  }

  /** The mark on the screen: over the target when it's in view, on the screen's edge toward it when it isn't. */
  private placeMark(t: Target, p: { x: number; y: number; z: number }): void {
    const d = Math.hypot(t.x - p.x, t.z - p.z)
    // (inside the ring — or the hiding ground: no mark)
    if (d <= t.r) { this.mark.classList.remove('on'); return }
    const cam = this.h.camera
    this.v.set(t.x, this.h.map().height(t.x, t.z) + 6, t.z).project(cam)
    let x = this.v.x, y = this.v.y
    const behind = this.v.z > 1
    if (behind) { x = -x; y = -y }
    const out = behind || Math.abs(x) > 0.9 || Math.abs(y) > 0.8
    if (out) { const k = 1 / Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.8, 1e-6); x *= k; y *= k; if (behind) y = Math.min(y, -0.2) }
    this.mark.style.transform = `translate(${((x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`
    this.mark.classList.toggle('edge', out)
    const label = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 5) * 5} m`
    if (this.markDist.textContent !== label) this.markDist.textContent = label
    this.mark.classList.add('on')
  }

  dispose(): void {
    this.off()
    this.release()
    this.h.scene.remove(this.ring.mesh)
    if (this.ring.fill) this.h.scene.remove(this.ring.fill)
    for (const e of [this.card, this.count, this.board, this.result, this.mark]) e.remove()
    document.body.classList.remove('oth-event-on')
  }
}
