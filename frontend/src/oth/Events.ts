import EVENTS from '../../../proto/events.json'
import * as GFX from './gfx'
import { Checkpoint } from './Checkpoint'
import { GroundRing } from './GroundRing'
import { DropGates, type Gate } from './DropGates'
import type { MapData } from './MapData'
import type { Session } from '../net/Session'
import type { Ev, EventKind } from '../net/wire'
import type { VoiceLine } from './Audio'
import { RulesCard } from './EventRules'
import { markClearOfCard } from './markClear'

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
 * A DROP RACE (docs/events/DROP.md): its call is an OFFER — the card for everyone, Y / a tap accepts (`enter`, from
 * anywhere), N / ✕ declines (the card goes; only this game knows). Whoever accepted is BROUGHT TO THE GRID when it
 * closes (`host.toGrid` — their slot is their place in the entrants' list), held through the count, then through the
 * BOX GATES in order (DropGates.ts — the next bright, the one after faint): passed as the server passes them, judged
 * here too from our own position each frame (the gate flashes at once; the server's standings, once a second, have
 * the last word). Who didn't accept sees nothing of it but its mark on the map.
 * A CONVOY (docs/events/CONVOY.md, 2026-12-01): the race's ring on the next waypoint (judged here as the server does
 * — in order, within its radius), and on the card whether we're WITH the convoy: the server's own word, from the
 * standings — our seconds together rose since the last.
 * Off (SETTINGS › PLAY › CO-OP EVENTS): none of it — nothing shown, never entered.
 */
export type { EventKind } from '../net/wire'
type EventMsg = Extract<Ev, { t: 'event' }>
type Row = Extract<Ev, { t: 'result' }>['rows'][number]

const R = EVENTS.rules, K = EVENTS.kinds, C = EVENTS.courses
const TICK = 1000 / R.tickHz
export const EVENT_NAMES: Record<EventKind, string> = { race: K.race.name, climb: K.climb.name, king: K.king.name, hide: K.hide.name, drop: K.drop.name, convoy: K.convoy.name }
const D = K.drop
/** (a drop race's box: [x, z, dx, dz] → a gate) */
const gate = (b: number[]): Gate => ({ x: b[0], z: b[1], dx: b[2], dz: b[3] })
/** THROUGH A BOX — as the server's events.rs `through`: within `pass` of its middle, or across its line (from behind it to
 *  past it, along the way through) within `pass` of its middle where the line was crossed. */
export function throughBox(b: number[], ax: number, az: number, px: number, pz: number, pass: number): boolean {
  const [bx, bz, dx, dz] = b
  if (Math.hypot(px - bx, pz - bz) <= pass) return true
  const u0 = (ax - bx) * dx + (az - bz) * dz, u1 = (px - bx) * dx + (pz - bz) * dz
  if (!(u0 < 0 && u1 >= 0)) return false
  const s0 = -(ax - bx) * dz + (az - bz) * dx, s1 = -(px - bx) * dz + (pz - bz) * dx, t = u0 / (u0 - u1)
  return Math.abs(s0 + (s1 - s0) * t) <= pass
}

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
  /** THE ANNOUNCER (Audio.ts say): three, two, one, GO … — called off the server's clock, so heard together */
  say(line: VoiceLine): void
  /** ◆ into the purse (an event's pay) */
  pay(n: number): void
  /** our car held on its brakes (the count; a seeker's wait) */
  hold(on: boolean): void
  /** (a drop race) our car put on the start grid at (x, z) facing `heading` — behind a fade; out of the bike, off
   *  our feet into it */
  toGrid(x: number, z: number, heading: number): void
  /** (any other event, accepted — 2026-12-16, the user: "when each accepts then must teleport to that place … not
   *  collide / overlap") our car set down IN THE START RING at (x, z) (its middle), facing `heading` — on a free place
   *  of our own (freeSpot.ts); null: done, else why not (we drive there then) */
  toStart?(x: number, z: number, heading: number, r: number, slack: number): string | null
  /** (a drop race) why we can't race now (a passenger in someone's car …) — null: we can */
  canRace(): string | null
  /** (a race, a climb, King) why what we do now scores nothing — a passenger in someone's car, the plane — null: it
   *  counts (the server's `by_own_way`, 2026-12-16) */
  notOwnWay?(): string | null
  /** the GPS's line: a drop race's next box; an accepted event's start ring (null: given back) */
  gps(t: { x: number; z: number; name: string } | null): void
  /** the player whose arrow is off the maps and whose name shows only close (the hider, when we seek) — 0: nobody */
  hide(sid: number): void
}

interface Cur { id: number; kind: EventKind; phase: 'call' | 'count' | 'run' | 'done'; course: number; endAt: number; headAt: number; entrants: number[]; hider: number }
/** `gate`: a race's checkpoint / a convoy's waypoint — drawn as GTA's (Checkpoint), the next one's way in it (null: the last) */
interface Target { x: number; z: number; r: number; label: string; gate?: { next: { x: number; z: number } | null } }

/** 1st, 2nd, 3rd, 4th … */
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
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
  private readonly acts = el('div', 'oth-event-acts')
  /** THE MISSION TITLE and its end (GTA San Andreas': the race's name big on the screen as it starts — "DROP RACE /
   *  to Lookout Peak" —, and "RACE WON! +300 ◆" as its "MISSION PASSED! $300") */
  private readonly splash = el('div', 'oth-event-splash')
  private splashT = 0
  private readonly ring: GroundRing
  /** a race's checkpoint, a convoy's waypoint: GTA's cylinder and chevrons (Checkpoint) */
  private readonly gate: Checkpoint
  private readonly gates: DropGates
  /** (a drop race) the offer we declined (its id); the one we were put on the grid for; the next box as we judge it
   *  (and for which race), where we were last frame; a box missed */
  private declined = 0
  /** (any other event — 2026-12-09, the user on the phone: "a notification for hide and seek but no accept / reject
   *  button") the call we ACCEPTED: the GPS to its start ring — in by driving into it, as ever (the server's rule) */
  private accepted = 0
  private gridFor = 0
  private box = 0
  private boxFor = 0
  private last: { x: number; z: number } | null = null
  private missed = false
  /** (a convoy) the next waypoint as we judge it, and for which event; with the convoy at the last standing; our
   *  seconds together then */
  private wp = 0
  private wpFor = 0
  private together = false
  private togetherWas = -1
  /** (the GPS's waypoint as we last set it: "id:box" — set again only when the next box changes) */
  private gpsKey = ''
  private readonly onKey: (e: KeyboardEvent) => void
  private readonly off: () => void
  private hudT = 0
  private enterT = 0
  private held = false
  private countWas = -1
  /** THE RULES at the start (EventRules.ts): through the count, ours to skip — (public: the harness reads `last`) */
  readonly rules = new RulesCard()
  private rulesFor = -1
  /** (the event "hurry up" was said in) */
  private hurryFor = -1
  private readonly v = new GFX.Vector3()
  /** (the harness) the last result's rows */
  lastResult: Row[] | null = null

  constructor(private readonly h: EventHost) {
    this.card.append(this.title, this.clock, this.where, this.line, this.acts)
    this.mark.append(el('i', ''), this.markDist)
    document.body.append(this.card, this.count, this.board, this.result, this.mark, this.splash)
    this.gate = new Checkpoint(h.map)
    h.scene.add(this.gate.group)
    this.ring = new GroundRing(h.map, { fill: true, lift: 0.16, renderOrder: 5 })
    this.ring.visible = false
    h.scene.add(this.ring.mesh)
    if (this.ring.fill) h.scene.add(this.ring.fill)
    this.gates = new DropGates(h.map, { width: D.gateWidth, height: D.gateHeight, depth: D.gateDepth })
    h.scene.add(this.gates.group)
    // THE OFFER's two answers: a tap (or a click), or Y / N — N is the minimap's key otherwise: taken first while an
    // offer is up (a capture listener), so it doesn't fold the minimap too
    const yes = el('button', 'yes'), no = el('button', '')
    yes.append(el('kbd', '', 'Y'), 'Accept'); no.append(el('kbd', '', 'N'), 'Decline')
    yes.addEventListener('click', (e) => { e.stopPropagation(); this.accept() })
    no.addEventListener('click', (e) => { e.stopPropagation(); this.decline() })
    for (const b of [yes, no]) b.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.acts.append(yes, no)
    this.onKey = (e) => {
      // (not under the pause menu, nor typing)
      if (!this.offering || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.tagName === 'INPUT' || document.querySelector('.oh-front')) return
      if (e.code === 'KeyY') { e.stopPropagation(); e.preventDefault(); this.accept() }
      else if (e.code === 'KeyN') { e.stopPropagation(); e.preventDefault(); this.decline() }
    }
    window.addEventListener('keydown', this.onKey, true)
    this.off = h.session.on((e) => {
      if (e.t === 'event') this.onEvent(e)
      else if (e.t === 'standing') {
        if (this.cur?.id !== e.id) return
        this.stand = e.rows
        this.cur.endAt = performance.now() + e.left * TICK
        // (a convoy: with it when our seconds together rose since the last standing — the server's judgement)
        const mine = e.rows.find((r) => r.sid === this.h.session.me.sid)
        if (this.cur.kind === 'convoy' && mine) { this.together = this.togetherWas >= 0 && mine.score > this.togetherWas + 0.4; this.togetherWas = mine.score }
      }
      else if (e.t === 'result') this.onResult(e.rows, e.id)
      // (a new welcome — back after a dropped line: what was on is told again, or it's over)
      else if (e.t === 'left' && this.cur) this.cur.entrants = this.cur.entrants.filter((s) => s !== e.sid)
    })
  }

  /** In the room's event (an entrant) — the game leaves the camp prompt and such alone meanwhile. */
  get mine(): boolean { return !!this.cur && this.cur.phase !== 'done' && this.cur.entrants.includes(this.h.session.me.sid) }
  /** An event called and offered to us, not answered yet (the card's buttons and Y / N are live) — a drop race, and
   *  since 2026-12-09 every other kind too. */
  get offering(): boolean {
    const c = this.cur
    return !!c && c.phase === 'call' && this.declined !== c.id && this.accepted !== c.id && !c.entrants.includes(this.h.session.me.sid) && this.h.enabled()
  }
  /** Accept the offer. A drop race: in — brought to the start when it closes. Any other: the GPS to its start ring —
   *  driven into, we're in ("I'm in", as ever). */
  accept(): void {
    const c = this.cur
    if (!c || c.phase !== 'call') return
    const why = this.h.canRace()
    if (why) { this.h.toast(why, 3200); return }
    if (c.kind !== 'drop') {
      this.accepted = c.id; this.hudT = 0
      this.h.chime()
      if (this.near(c) <= R.startRadius) { this.h.toast("You're at the start — stay in the ring", 3200); return }
      // (TELEPORTED to the start — the ring entered once we stand in it, as ever: `enter` asked from there)
      const s = this.start(c), no = this.h.toStart?.(s[0], s[1], this.startHeading(c), R.startRadius - 2.5, R.startRadius + R.enterSlack - 2) ?? 'none'
      if (no) this.h.toast(no === 'none' ? 'Drive into the ring to join — it\'s on the GPS' : `${no} — drive into the ring to join (on the GPS)`, 3600)
      return
    }
    this.h.session.ask({ t: 'enter', event: c.id }).then(() => this.h.chime(), (e: unknown) => this.h.toast(e instanceof Error ? e.message : 'Not now', 3000))
  }
  /** The big title in the middle of the screen for `ms` (`win`: the end's gold). */
  private title2(head: string, sub: string, ms: number, tone: 'win' | 'fail' | '' = ''): void {
    this.splash.replaceChildren(el('b', '', head), el('span', '', sub))
    this.splash.classList.toggle('win', tone === 'win')
    this.splash.classList.toggle('fail', tone === 'fail')
    this.splash.classList.add('on')
    clearTimeout(this.splashT)
    this.splashT = window.setTimeout(() => this.splash.classList.remove('on'), ms)
  }
  /** Decline: the card, its ring and mark go (only this game knows); nothing else changes. */
  decline(): void { if (this.cur?.phase === 'call' && !this.cur.entrants.includes(this.h.session.me.sid)) { this.declined = this.cur.id; this.hudT = 0 } }
  /** (the harness) a drop race as this game judges it: the next box, a box missed, the gates drawn */
  get drop(): { box: number; missed: boolean; gates: number; declined: boolean; next: number[] | null } | null {
    const c = this.cur
    return c?.kind === 'drop' ? { box: this.box, missed: this.missed, gates: this.gates.shown, declined: this.declined === c.id, next: C.drop[c.course].boxes[this.box] ?? null } : null
  }
  /** (the harness) the event as this game has it */
  /** (the harness — racegate.mjs) the checkpoint as drawn: where, the way on, the ground ring hidden */
  get gateNow(): { on: boolean; ring: boolean; x: number; z: number; next: boolean } | null {
    const t = this.target()
    return t?.gate ? { on: this.gate.visible, ring: this.ring.visible, x: t.x, z: t.z, next: !!t.gate.next } : null
  }
  /** (the harness) the race's or convoy's points now */
  coursePts(): number[][] { const c = this.cur; return !c ? [] : c.kind === 'race' ? C.race[c.course].points : c.kind === 'convoy' ? C.convoy[c.course].points : [] }
  get state(): (Cur & { left: number; target: Target | null; shown: boolean }) | null {
    return this.cur ? { ...this.cur, left: Math.max(0, this.cur.endAt - performance.now()), target: this.target(), shown: this.card.classList.contains('on') } : null
  }

  private onEvent(e: EventMsg): void {
    const now = performance.now(), was = this.cur
    if (e.phase === 'off') {
      // (called off before it ran — and we had come to its ring: said)
      // (a drop race: only who accepted is told — a drop race has no ring to stand near)
      const told = was && was.phase !== 'done' && this.h.enabled() && (was.entrants.includes(this.h.session.me.sid) || (was.kind !== 'drop' && this.near(was) < 60))
      if (told && was.kind === 'drop') this.h.toast(e.why === 'few' ? 'Nobody else accepted — no race this time' : 'The race is off', 3500)
      else if (told) {
        this.h.toast(e.why === 'few' ? 'Not enough players came — the event is off' : 'The event is off', 3500)
      }
      this.cur = null
      this.stand = []
      this.release()
      this.rules.hide('go')
      return
    }
    const fresh = !was || was.id !== e.id
    this.cur = { id: e.id, kind: e.kind, phase: e.phase, course: e.course, endAt: now + e.left * TICK, headAt: now + e.head * TICK, entrants: e.entrants, hider: e.hider }
    if (fresh) { this.stand = []; this.result.classList.remove('on'); this.lastResult = null; this.names.clear() }
    for (const sid of e.entrants) this.name(sid)
    if (!this.h.enabled()) return
    const me = this.h.session.me.sid
    if (fresh && e.phase === 'call') {
      // (the card top right says what it is and where — 2026-12-03: no banner across the screen saying it again)
      this.h.chime()
    }
    // A DROP RACE CLOSED with us in it: to our slot on the grid (once), our box count from the start line
    if (e.kind === 'drop' && e.phase === 'count' && e.entrants.includes(me) && this.gridFor !== e.id) {
      this.gridFor = e.id
      const dc = C.drop[e.course], g = dc.grid, slot = g[Math.max(0, e.entrants.indexOf(me)) % g.length]
      this.h.toGrid(slot[0], slot[1], slot[2])
      // (the title once the fade lifts: the race's name, where it goes, how many are on the grid)
      setTimeout(() => { if (this.cur?.id === e.id) this.title2(EVENT_NAMES.drop, `to ${dc.to} · ${(dc.len / 1000).toFixed(1)} km · ${e.entrants.length} racing`, 2600) }, 1100)
    }
    // THE RULES as the count starts (we're in it): three pictures, gone at GO — a drop race's after its title
    if (e.phase === 'count' && e.entrants.includes(me) && this.rulesFor !== e.id) {
      this.rulesFor = e.id
      // (a climb's clock is its course's own — docs/events/CLIMB.md, 2026-12-09)
      const left = e.left * TICK, opts = { hider: e.hider === me, to: e.kind === 'drop' ? C.drop[e.course]?.to : undefined, limitTicks: e.kind === 'climb' ? C.climb[e.course]?.limitTicks : undefined }
      if (e.kind === 'drop') setTimeout(() => { if (this.cur?.id === e.id && this.cur.phase === 'count') this.rules.show('drop', opts, left - 3800 + 600) }, 3800)
      else this.rules.show(e.kind, opts, left + 600)
    }
    if (e.phase === 'run' || e.phase === 'done') this.rules.hide('go')
    if (e.kind === 'drop' && this.boxFor !== e.id && (e.phase === 'count' || e.phase === 'run')) { this.boxFor = e.id; this.box = 0; this.last = null; this.missed = false }
    if (e.kind === 'convoy' && this.wpFor !== e.id) { this.wpFor = e.id; this.wp = 0; this.together = false; this.togetherWas = -1 }
    if (was && was.phase !== e.phase && e.phase === 'run' && this.mine) {
      // GO — the server's word that it runs (every player's within their ping): a hider's "go, go, go!", a seeker
      // waits in silence
      if (e.kind === 'hide') { if (e.hider === me) this.h.say('gogogo') } else this.h.say('go')
      if (e.kind === 'hide') this.h.toast(e.hider === this.h.session.me.sid ? 'You hide — get away, out of sight' : `${this.name(e.hider)} hides — wait for the count`, 4200)
      // (riding along, or in the plane: said once at GO — the server counts only your own way)
      else if (e.kind === 'race' || e.kind === 'climb' || e.kind === 'king') { const why = this.h.notOwnWay?.(); if (why) this.h.toast(why, 4500) }
    }
    this.hudT = 0
  }

  /** How the event ended for us, said big (GTA's): the head, the line under it, gold / plain / red. */
  private finale(kind: EventKind, me: Row, rows: Row[], boxes: number): { head: string; sub: string; tone: 'win' | 'fail' | '' } {
    const nth = me.place ? `${ord(me.place)} place` : ''
    const won = (head: string, sub = '') => ({ head, sub, tone: 'win' as const })
    const failed = (head: string, sub: string) => ({ head, sub, tone: 'fail' as const })
    switch (kind) {
      case 'drop': return me.place === 1 ? won('Race won!') : me.place ? { head: nth, sub: 'only who gets there is paid', tone: '' } : failed('Race failed!', `${Math.floor(me.score)} of ${boxes} boxes — out of time`)
      case 'race': {
        const n = C.race[this.cur!.course].points.length, up = me.score > n
        if (!up) return failed('Race failed!', `${Math.min(n, Math.floor(me.score))} of ${n} checkpoints — not up the tower in time`)
        return me.place === 1 ? won('Race won!', 'first up the tower') : { head: nth, sub: 'up the tower', tone: '' }
      }
      case 'convoy': return me.place ? (me.place === 1 ? won('Convoy done!', `${Math.round(me.score)} s together`) : { head: nth, sub: `${Math.round(me.score)} s together`, tone: '' }) : failed('Convoy failed!', "didn't arrive in time")
      case 'climb': return me.place === 1 ? won('Climb won!', `+${Math.round(me.score)} m — the highest`) : me.place ? { head: nth, sub: `+${Math.round(me.score)} m`, tone: '' } : failed('Climb failed!', 'never left the start')
      case 'king': return me.place === 1 ? won('King of the hill!', `${Math.round(me.score)} s held`) : me.place ? { head: nth, sub: `${Math.round(me.score)} s held`, tone: '' } : failed('Hill lost!', 'never held it alone')
      case 'hide': {
        const hider = this.cur!.hider === me.sid
        if (hider) return me.place === 1 ? won('Never found!', 'you win') : failed('Found!', 'they got within ' + K.hide.tagRadius + ' m')
        if (me.place === 1) return won('Found them!', 'you win')
        const first = rows.find((r) => r.place === 1)
        return failed('Seek failed!', first && first.sid !== this.cur!.hider ? `${this.name(first.sid)} found them first` : 'not found in time')
      }
    }
  }

  private onResult(rows: Row[], id: number): void {
    this.lastResult = rows
    const me = rows.find((r) => r.sid === this.h.session.me.sid)
    if (me?.pay) this.h.pay(me.pay)
    this.release()
    if (!this.h.enabled() || !this.cur || this.cur.id !== id) return
    const kind = this.cur.kind
    // (a drop race we weren't in: no card — it was theirs)
    if (kind === 'drop' && !me) return
    this.gates.hide()
    // GTA's END FIRST (San Andreas' MISSION PASSED! / MISSION FAILED! — 2026-12-09, the user: "when you fail in a race
    // give a message", every event): won in gold, a place, or FAILED in red with why — then the card with everyone's
    const late = me ? 3200 : 0
    const boxes = kind === 'drop' ? C.drop[this.cur.course].boxes.length : 0
    const end = me ? this.finale(kind, me, rows, boxes) : null
    if (me && end) {
      const pay = me.pay ? `+${me.pay} ◆` : ''
      this.title2(end.head, [end.sub, pay].filter(Boolean).join(' · '), late + (end.tone === 'fail' ? 1400 : 0), end.tone)
    }
    // the card: the places first, each one's score and pay — ours marked
    const score = (r: Row) => (kind === 'convoy' ? `${Math.round(r.score)} s together${r.place ? '' : " · didn't arrive"}` : kind === 'race' ? (r.place && r.score > C.race[this.cur!.course].points.length ? 'Up the tower' : `${Math.floor(r.score)} checkpoints`) : kind === 'drop' ? (r.score >= boxes ? 'There' : `${Math.floor(r.score)} / ${boxes} boxes`) : kind === 'climb' ? `+${Math.round(r.score)} m` : `${Math.round(r.score)} s`)
    this.result.replaceChildren(
      el('b', '', EVENT_NAMES[kind]),
      el('span', '', me ? (me.place === 1 ? 'You won' : me.place ? `You came ${['', 'first', 'second', 'third'][me.place] ?? `${me.place}th`}` : 'Over') : 'Over'),
      ...rows.filter((r) => r.place || r.sid === me?.sid).slice(0, 6).map((r) => {
        const row = el('div', r.sid === me?.sid ? 'me' : '')
        row.append(el('i', '', r.place ? String(r.place) : '–'), el('u', '', r.name), el('small', '', score(r)), el('em', '', r.pay ? `+${r.pay} ◆` : ''))
        return row
      }),
    )
    setTimeout(() => this.result.classList.add('on'), late)
    // how it went, said: a win (shared at the top: a tie), a place, or out of time
    if (me) {
      const tie = me.place === 1 && rows.filter((r) => r.place === 1).length > 1
      this.h.say(end?.tone === 'fail' ? 'time_over' : tie ? 'its_a_tie' : me.place === 1 ? 'you_win' : me.place ? 'congratulations' : 'time_over')
    }
    setTimeout(() => this.result.classList.remove('on'), late + R.resultTicks * TICK)
  }

  /** (an entrant's name outlives their leaving the room: the standings still say who "left") */
  private readonly names = new Map<number, string>()
  private name(sid: number): string {
    if (sid === this.h.session.me.sid) return 'You'
    const n = this.h.session.remotes.get(sid)?.name
    if (n) { this.names.set(sid, n); return n }
    return this.names.get(sid) ?? 'Someone'
  }
  private courseName(): string { const c = this.cur; return c ? (c.kind === 'drop' ? C.drop[c.course]?.to : (C[c.kind] as { name: string }[])[c.course]?.name) ?? '' : '' }
  private start(c: Cur): [number, number] { return (C[c.kind] as { start: number[] }[])[c.course].start as [number, number] }
  /** the way to face at the start: along the course — at its first point (a race's gate, a convoy's waypoint) — else north */
  private startHeading(c: Cur): number {
    const s = this.start(c), pts = (C[c.kind] as { points?: number[][] }[])[c.course].points ?? []
    const p = pts.find((q) => Math.hypot(q[0] - s[0], q[1] - s[1]) > 5)
    return p ? Math.atan2(-(p[0] - s[0]), -(p[1] - s[1])) : 0
  }
  private near(c: Cur): number { const p = this.h.pos(), s = this.start(c); return Math.hypot(p.x - s[0], p.z - s[1]) }
  private myScore(): number { return this.stand.find((r) => r.sid === this.h.session.me.sid)?.score ?? 0 }

  /** Where to go now: the start ring while it's called; then the event's own place. */
  private target(): Target | null {
    const c = this.cur
    if (!c || c.phase === 'done') return null
    const s = this.start(c)
    if (c.kind === 'drop') {
      // (the offer: nowhere to go — you're brought; then the next box, the finish last)
      const mine = c.entrants.includes(this.h.session.me.sid)
      if (c.phase === 'call' || !mine) return null
      const bx = C.drop[c.course].boxes, k = Math.min(this.box, bx.length - 1)
      if (c.phase !== 'run') return { x: s[0], z: s[1], r: 4, label: 'The start' }
      if (this.box >= bx.length || this.stand.find((r) => r.sid === this.h.session.me.sid)?.state === 1) return null
      return { x: bx[k][0], z: bx[k][1], r: 4, label: k === bx.length - 1 ? 'The finish' : `Box ${k + 1}` }
    }
    if (c.phase !== 'run') return { x: s[0], z: s[1], r: R.startRadius, label: 'Start' }
    if (c.kind === 'race') {
      const pts = C.race[c.course].points, cp = Math.min(pts.length - 1, Math.floor(this.myScore()))
      if (this.stand.find((r) => r.sid === this.h.session.me.sid)?.state === 1) return null
      const last = cp === pts.length - 1
      return { x: pts[cp][0], z: pts[cp][1], r: last ? K.race.footRadius : K.race.checkpointRadius, label: last ? 'The tower' : `Checkpoint ${cp + 1}`, gate: { next: last ? null : { x: pts[cp + 1][0], z: pts[cp + 1][1] } } }
    }
    if (c.kind === 'convoy') {
      const pts = C.convoy[c.course].points
      if (this.wp >= pts.length || this.stand.find((r) => r.sid === this.h.session.me.sid)?.state === 1) return null
      const lastW = this.wp === pts.length - 1
      return { x: pts[this.wp][0], z: pts[this.wp][1], r: K.convoy.waypointRadius, label: lastW ? C.convoy[c.course].to : `Waypoint ${this.wp + 1}`, gate: { next: lastW ? null : { x: pts[this.wp + 1][0], z: pts[this.wp + 1][1] } } }
    }
    if (c.kind === 'climb') { const p = C.climb[c.course].peak; return { x: p[0], z: p[1], r: K.climb.summitRadius, label: 'The top' } }
    if (c.kind === 'king') { const t = C.king[c.course].top; return { x: t[0], z: t[1], r: K.king.ringRadius, label: 'The hill' } }
    return { x: s[0], z: s[1], r: K.hide.bounds, label: 'The ground' }
  }

  /** The event's places for the map and the minimap (a diamond each, named). */
  marks(out: { x: number; z: number; heading: number; colour: string; name: string; site?: boolean }[]): void {
    if (!this.cur || !this.h.enabled()) return
    // (a drop race: where it goes — for everyone, in it or not; and, for who's in it, the next box)
    if (this.cur.kind === 'drop' && this.cur.phase !== 'done') {
      const dc = C.drop[this.cur.course]
      out.push({ x: dc.place[0], z: dc.place[1], heading: 0, colour: '#f2a93b', name: `${EVENT_NAMES.drop} · ${dc.to}`, site: true })
    }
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
    this.gates.update(dt)
    // (a drop race not ours — declined, let run out, or it closed without us: nothing of it but its mark on the map;
    //  any other event declined: nothing of it at all)
    const notOurs = !!c && !c.entrants.includes(this.h.session.me.sid) && (this.declined === c.id || (c.kind === 'drop' && c.phase !== 'call'))
    if (!on || notOurs) {
      if (this.gpsKey) { this.gpsKey = ''; this.h.gps(null) }
      if (this.card.classList.contains('on')) { this.card.classList.remove('on', 'offer'); document.body.classList.remove('oth-event-on'); this.board.classList.remove('on'); this.mark.classList.remove('on'); this.ring.visible = false; this.gate.visible = false; this.release() }
      this.gates.hide()
      return
    }
    const now = performance.now(), me = this.h.session.me.sid, mine = c.entrants.includes(me), p = this.h.pos()
    // A DROP RACE's BOXES, judged here as the server judges them (the gate goes the moment we're through; the server's
    // standings — once a second — can only move us on, never back)
    if (c.kind === 'drop' && mine && (c.phase === 'count' || c.phase === 'run')) {
      const dc = C.drop[c.course], bx = dc.boxes, n = bx.length
      if (c.phase === 'run') {
        const was = this.last ?? { x: p.x, z: p.z }
        while (this.box < n && throughBox(bx[this.box], was.x, was.z, p.x, p.z, dc.pass)) {
          this.gates.passed(gate(bx[this.box]), this.box === n - 1)
          this.box++
          if (this.box < n) this.h.tick(); else this.h.chime()
        }
        const srv = this.stand.find((r) => r.sid === me)
        if (srv) this.box = Math.max(this.box, srv.state === 1 ? n : Math.floor(srv.score))
        // (missed: past the next box's line and nearer the one after it — the next stays the one missed)
        if (this.box < n - 1) {
          const b = bx[this.box], q = bx[this.box + 1]
          this.missed = (p.x - b[0]) * b[2] + (p.z - b[1]) * b[3] > 6 && Math.hypot(p.x - q[0], p.z - q[1]) < Math.hypot(p.x - b[0], p.z - b[1])
        } else this.missed = false
      }
      this.last = { x: p.x, z: p.z }
      // (the count: the start line's gate in front of the grid, box 1 beyond it)
      if (c.phase === 'count') this.gates.show([gate(dc.line), gate(bx[0])], 0)
      else this.gates.show(bx.map(gate), this.box)
      // (the GPS to the next box — the one missed, if one was — once a box)
      const done = this.box >= n || this.stand.find((r) => r.sid === me)?.state === 1
      const key = c.phase === 'run' && !done ? `${c.id}:${this.box}` : ''
      if (key !== this.gpsKey) {
        this.gpsKey = key
        // (aimed 30 m PAST a box, along the way through: the GPS "arrives" ~15 m short of what it's sent to — sent to
        //  the box, its line and the autopilot stopped before the gate; the finish itself is the end)
        const b = bx[Math.min(this.box, n - 1)], past = this.box === n - 1 ? 0 : 30
        this.h.gps(key ? { x: b[0] + b[2] * past, z: b[1] + b[3] * past, name: this.box === n - 1 ? `Drop race · ${dc.to}` : `Drop race · box ${this.box + 1}` } : null)
      }
    } else {
      this.gates.hide()
      // THE MAP MARKED FOR THE EVENT (2026-12-16 — the user: "if an event starts make sure the map gets marked there,
      // after the event it's reverted to where it was before"): called (not declined) — the GPS to its start ring, for
      // everyone in the room; running and in it — where to go next: the race's checkpoint, the convoy's waypoint, the
      // climb's top, King's hill (hide & seek: none — the seekers aren't shown the hider). Given back when it's over:
      // main.ts puts our own mark from before back.
      let to: { x: number; z: number; name: string } | null = null
      if (c.kind !== 'drop' && c.phase === 'call' && !mine) { const s = this.start(c); to = { x: s[0], z: s[1], name: `${EVENT_NAMES[c.kind]} · the start` } }
      else if (c.kind !== 'drop' && c.kind !== 'hide' && c.phase === 'run' && mine) { const g = this.target(); if (g) to = { x: g.x, z: g.z, name: `${EVENT_NAMES[c.kind]} · ${g.label}` } }
      const key = to ? `${c.id}:${to.name}` : ''
      if (key !== this.gpsKey) {
        this.gpsKey = key
        this.h.gps(to)
      }
    }
    // A CONVOY's waypoints, in order, as the server takes them
    if (c.kind === 'convoy' && mine && c.phase === 'run') {
      const pts = C.convoy[c.course].points
      while (this.wp < pts.length && Math.hypot(p.x - pts[this.wp][0], p.z - pts[this.wp][1]) <= K.convoy.waypointRadius) { this.wp++; if (this.wp < pts.length) this.h.tick(); else this.h.chime() }
    }
    // "I'm in": said while we stand in the start ring, till the server lists us (asked again every 1.5 s: a pose late)
    if (c.phase === 'call' && c.kind !== 'drop' && !mine && (this.enterT -= dt) <= 0 && this.near(c) <= R.startRadius + R.enterSlack - 1) {
      this.enterT = 1.5
      this.h.session.ask({ t: 'enter', event: c.id }).catch(() => {})
    }
    // held on the brakes: the count; a seeker through the hider's head start
    const seeking = c.kind === 'hide' && c.phase === 'run' && mine && c.hider !== me
    const hold = mine && (c.phase === 'count' || (seeking && now < c.headAt))
    if (hold !== this.held) { this.held = hold; this.h.hold(hold) }
    this.h.hide(c.kind === 'hide' && c.phase !== 'done' && mine && c.hider !== me && c.hider ? c.hider : 0)
    // HURRY UP, once, 15 s from the end — for who still has to get somewhere (not king / hide: there, lasting is it)
    if (c.phase === 'run' && mine && this.hurryFor !== c.id && c.kind !== 'king' && c.kind !== 'hide' && c.endAt - now < 15_000 && c.endAt - now > 11_000 && this.stand.find((r) => r.sid === me)?.state !== 1) {
      this.hurryFor = c.id
      this.h.say('hurry_up')
    }
    // the count: 5 … 1 (a drop race: first the cars to the grid — no number till the last five)
    const left = Math.ceil((c.endAt - now) / 1000)
    if (c.phase === 'count' && mine && left <= R.countTicks / R.tickHz) {
      const n = Math.max(1, left)
      if (n !== this.countWas) {
        this.countWas = n; this.count.textContent = String(n); this.count.classList.add('on')
        // (the announcer the last three — "three, two, one" — the ticks before; one of them, never both)
        if (n <= 3) this.h.say(String(n) as '3' | '2' | '1'); else this.h.tick()
      }
    } else if (this.countWas !== -1 && !(c.phase === 'count' && mine)) {
      this.countWas = -1
      if (c.phase === 'run' && mine) { this.count.textContent = c.kind === 'hide' && c.hider !== me ? 'Wait' : 'Go'; setTimeout(() => this.count.classList.remove('on'), 900) } else this.count.classList.remove('on')
    }
    // the ring and the mark that points to it
    const t = this.target()
    this.ring.visible = !!t && c.kind !== 'drop' && !t.gate
    this.gate.visible = !!t?.gate
    if (t) {
      if (t.gate) { this.gate.set(t.x, t.z, t.r, t.gate.next); this.gate.update(dt, this.h.camera.position) }
      else this.ring.set(t.x, t.z, t.r, t.r > 100 ? 2.4 : 0.9)
      this.ring.uniforms.uTime.value += dt
      this.placeMark(t, p)
    } else this.mark.classList.remove('on')
    if ((this.hudT -= dt) > 0) return
    this.hudT = 0.2
    // the card
    const d = t ? Math.max(0, Math.hypot(t.x - p.x, t.z - p.z) - (t.r > 100 ? 0 : t.r)) : 0
    const dist = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 5) * 5} m`
    let line = '', clock = mmss(c.endAt - now)
    const dc = c.kind === 'drop' ? C.drop[c.course] : null
    if (dc && c.phase === 'call') line = mine ? `You're in · ${c.entrants.length} / 10 — to the start when it closes` : c.entrants.length ? `Winner ${D.pay[0]} ◆ · ${c.entrants.length} in: ${c.entrants.slice(0, 3).map((s) => this.name(s)).join(', ')}${c.entrants.length > 3 ? ' …' : ''}` : `Winner ${D.pay[0]} ◆ — accept and you're brought to the start`
    else if (dc && c.phase === 'count') line = c.endAt - now > (R.countTicks / R.tickHz) * 1000 ? 'To the start…' : 'Get ready'
    else if (dc && c.phase === 'run') {
      const n = dc.boxes.length, done = this.box >= n || this.stand.find((r) => r.sid === me)?.state === 1
      // (where we stand among them — GTA's race HUD: "2nd of 3")
      const rank = this.stand.length ? this.stand.slice().sort((a, b) => (b.state === 1 ? 1 : 0) - (a.state === 1 ? 1 : 0) || b.score - a.score).findIndex((r) => r.sid === me) + 1 : 0
      const pos = rank > 0 && c.entrants.length > 1 ? ` · ${ord(rank)} of ${c.entrants.length}` : ''
      line = done ? "You're there — waiting for the rest" : this.missed ? `Missed box ${this.box + 1} — back to it · ${dist}` : this.box === n - 1 ? `To the finish · ${dist}${pos}` : `Box ${this.box + 1} / ${n} · ${dist}${pos}`
    }
    else if (c.phase === 'call') line = mine ? `You're in · ${c.entrants.length} ready` : `Drive into the ring to join · ${dist}${c.entrants.length ? ` · ${c.entrants.length} in` : ''}`
    else if (c.phase === 'count') line = mine ? 'Get ready' : `${c.entrants.length} about to start`
    else if (c.phase === 'done') line = 'Over'
    else if (!mine) line = `${c.entrants.length} playing — the next one is yours`
    else if (c.kind === 'race') {
      const done = this.stand.find((r) => r.sid === me)?.state === 1
      line = done ? "You're up — waiting for the rest" : t?.label === 'The tower' ? (d < 1 ? 'Out of the car and up the ladder — F' : `To the tower's foot · ${dist}`) : `${t?.label ?? ''} of ${C.race[c.course].points.length} · ${dist}`
    } else if (c.kind === 'convoy') {
      const n = C.convoy[c.course].points.length, done = this.wp >= n || this.stand.find((r) => r.sid === me)?.state === 1
      line = done ? "You're there — waiting for the convoy" : `${this.wp === n - 1 ? `To ${t?.label ?? 'the end'}` : `${t?.label ?? ''} of ${n}`} · ${dist} · ${this.togetherWas < 0 ? 'keep together' : this.together ? 'with the convoy' : 'alone — close up'}`
    } else if (c.kind === 'climb') line = `Get as high as you can · your best +${Math.round(this.myScore())} m`
    else if (c.kind === 'king') line = `Hold the ring alone, in your car · you ${Math.round(this.myScore())} s`
    else if (c.hider === me) { if (now < c.headAt) { line = 'Hide! They come in'; clock = mmss(c.headAt - now) } else line = 'Stay out of sight · stay in the ground' }
    else if (now < c.headAt) { line = `${this.name(c.hider)} is hiding · you go in`; clock = mmss(c.headAt - now) }
    else line = `Find ${this.name(c.hider)} — get within ${K.hide.tagRadius} m`
    const title = EVENT_NAMES[c.kind], where = dc ? `to ${dc.to} · ${(dc.len / 1000).toFixed(1)} km` : this.courseName()
    if (this.title.textContent !== title) this.title.textContent = title
    if (this.where.textContent !== where) this.where.textContent = where
    if (this.line.textContent !== line) this.line.textContent = line
    if (this.clock.textContent !== clock) this.clock.textContent = clock
    this.card.classList.add('on')
    document.body.classList.add('oth-event-on')
    this.card.classList.toggle('mine', mine)
    this.card.classList.toggle('offer', this.offering)
    // the standings (a run we're in, or watch): the best first
    const show = c.phase === 'run' && this.stand.length > 0 && c.kind !== 'hide'
    this.board.classList.toggle('on', show)
    if (show) {
      const rows = this.stand.slice().sort((a, b) => (b.state === 1 ? 1 : 0) - (a.state === 1 ? 1 : 0) || b.score - a.score).slice(0, 6)
      const fmt = (r: { score: number; state: number }) => (r.state === 2 ? 'left' : c.kind === 'convoy' ? `${Math.round(r.score)} s${r.state === 1 ? ' · there' : ''}` : c.kind === 'race' ? (r.state === 1 ? 'up' : `${Math.floor(r.score)}`) : c.kind === 'drop' ? (r.state === 1 ? 'there' : `${Math.floor(r.score)} / ${dc!.boxes.length}`) : c.kind === 'climb' ? `+${Math.round(r.score)} m` : `${Math.round(r.score)} s`)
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
    const sx = (x * 0.5 + 0.5) * innerWidth
    const sy = markClearOfCard(this.card, sx, (-y * 0.5 + 0.5) * innerHeight)
    this.mark.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`
    this.mark.classList.toggle('edge', out)
    const label = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 5) * 5} m`
    if (this.markDist.textContent !== label) this.markDist.textContent = label
    this.mark.classList.add('on')
  }

  dispose(): void {
    this.off()
    this.release()
    window.removeEventListener('keydown', this.onKey, true)
    this.h.scene.remove(this.gates.group)
    this.h.scene.remove(this.ring.mesh)
    if (this.ring.fill) this.h.scene.remove(this.ring.fill)
    for (const e of [this.card, this.count, this.board, this.result, this.mark, this.splash]) e.remove()
    this.rules.dispose()
    clearTimeout(this.splashT)
    document.body.classList.remove('oth-event-on')
  }
}
