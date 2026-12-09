import EVENTS from '../../../proto/events.json'
import * as GFX from './gfx'
import { GroundRing } from './GroundRing'
import type { MapData } from './MapData'
import { RoadGraph, fmtDist } from './Nav'
import type { VoiceLine } from './Audio'

/**
 * THE SOLO TIME RACE (2026-12-06 — the user: "like in gta san andreas we will get a random mission in solo mode where
 * u will get a notification accept/reject. if accept u will see a marker on map and a time so u need to reach there
 * within it. and u will get a reward. but in coop we will have multiple events"). Solo play only — co-op has the
 * room's events (Events.ts).
 *
 * - THE OFFER, now and then while you drive (the first ~2 min into the game, then 4–7 min after the last one ended):
 *   the event card, top right — "TIME RACE · to Veil Falls · 1.5 km", the pay and the time it allows, Y / a tap
 *   accepts, N / ✕ declines; unanswered, it goes after 20 s. Nothing is taken from you for declining.
 * - ACCEPTED: the clock starts at once. The place's road point (the drop races' finish there — proto/events.json, so
 *   every place a drop race goes to, valley, outland and island) is the GPS's waypoint, a diamond on the map and the
 *   minimap, a ring on the ground and a mark on the screen; the card counts down; "hurry up" at 15 s.
 * - THERE IN TIME (within 18 m): "MADE IT! +220 ◆" — the pay into the purse; out of time: "OUT OF TIME", no pay.
 * - THE TIME ALLOWED: the GPS's own estimate for the route from where you are when it's offered (40 km/h on the tracks,
 *   slower on rough ones, off-road legs slower still — Nav.ts) + 30 s, to the next 5 s — and only a route the GPS
 *   averages 29 km/h or more on (no rock crawls: a race at walking pace is none). THE PAY: 100 ◆ + 80 a km of
 *   that route, to the nearest 10 (a tower is 250, a place 60 — journal.ts REWARD).
 * - THE PLACE: one 600 m – 1.8 km from you as the crow flies, 0.8 – 2.6 km of road, never the last one offered.
 * - A LONG RACE now and then (2026-12-09 — the user: "sometimes randomly make long races, like 3 min or 5 min"): one
 *   offer in three, a place 1.2 – 3 km off with 2 – 3.4 km of road whose time allowed comes to 3 – 5 minutes (ten
 *   places tried, one a frame); the card says LONG RACE. None fits from here: a short one instead.
 * - FAILED (the same day — "when I accept a race and fail, say some message like in GTA SA"): out of time, the big
 *   red RACE FAILED! in the middle of the screen, as San Andreas' MISSION FAILED!, why under it.
 * - THE DISTANCE on the card while it runs (the same day — "check the counter is proper to the distance"): the GPS's
 *   road still to drive, as the time allowed was reckoned on — not the crow's line, which fell short of it and jumped.
 * The clock is game time: it stops with the pause menu. Called off (quietly) if you go into co-op or the title.
 * `?solorace=0`: never offered (the harnesses); `__oth.soloRace.offer()` offers one now.
 */
const C = EVENTS.courses
const RADIUS = 18
const OFFER_S = 20
const FIRST_S = 120
const EVERY_S: [number, number] = [240, 420]
const CROW: [number, number] = [600, 1800]
const ROAD: [number, number] = [800, 2600]
/** A LONG RACE: how often (one offer in …), how far, how much road, and the time it allows (s, the slack in) */
const LONG_P = 1 / 3
// (3 – 5 min at the GPS's ~40 km/h, 30 s of it slack: 2 – 3.4 km of road — and a place no farther by the crow)
const CROW_LONG: [number, number] = [1200, 3000]
const ROAD_LONG: [number, number] = [2000, 3400]
const LIMIT_LONG: [number, number] = [180, 300]
/** places tried for one offer (one route planned a frame): a long one's road misses more often — the GPS's way round */
const TRIES = 5, TRIES_LONG = 10
/** (m/s: the slowest average a race's route may have, by the GPS's estimate) and the seconds over that estimate allowed */
const MIN_AVG = 8
const SLACK = 30

export interface SoloRaceHost {
  map(): MapData
  camera: GFX.PerspectiveCamera
  scene: GFX.Scene
  /** where our player is */
  pos(): { x: number; y: number; z: number }
  /** may one be offered now (solo, playing, driving our car, nothing else on) */
  canOffer(): boolean
  /** may one go on (solo, not behind the title) — false: called off quietly */
  live(): boolean
  toast(m: string, ms?: number): void
  chime(): void
  tick(): void
  say(line: VoiceLine): void
  pay(n: number): void
  /** the GPS's waypoint: ours set (null: given back) */
  gps(t: { x: number; z: number; name: string } | null): void
  /** the road still to drive to our waypoint, by the GPS (m) — null while the GPS isn't on ours (the player set one) */
  left?(): number | null
}

interface Run { to: string; x: number; z: number; road: number; limit: number; pay: number; phase: 'offer' | 'run'; left: number; long: boolean }

const mmss = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }
const el = (tag: string, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e }

/** Every place a drop race goes to, once each: its name and its finish (the road's point nearest it). */
function places(): { to: string; x: number; z: number }[] {
  const seen = new Map<string, { to: string; x: number; z: number }>()
  for (const c of C.drop) { const b = c.boxes[c.boxes.length - 1]; if (!seen.has(c.to)) seen.set(c.to, { to: c.to, x: b[0], z: b[1] }) }
  return [...seen.values()]
}

export class SoloRace {
  private run: Run | null = null
  /** s till the next offer (game time, while one may be offered) */
  private wait = FIRST_S
  private lastTo = ''
  private readonly all = places()
  private readonly card = el('div', 'oth-event')
  private readonly title = el('b', '', 'Time race')
  private readonly where = el('small', '')
  private readonly line = el('span', '')
  private readonly clock = el('em', '')
  private readonly acts = el('div', 'oth-event-acts')
  private readonly mark = el('div', 'oth-event-mark')
  private readonly markDist = el('span', '')
  private readonly splash = el('div', 'oth-event-splash')
  private splashT = 0
  private readonly ring: GroundRing
  private readonly onKey: (e: KeyboardEvent) => void
  private hudT = 0
  private hurried = false
  private readonly v = new GFX.Vector3()
  /** (the harness) how the last one ended */
  last: 'won' | 'late' | 'declined' | 'lapsed' | 'off' | null = null
  readonly enabled = typeof location === 'undefined' || new URLSearchParams(location.search).get('solorace') !== '0'

  constructor(private readonly h: SoloRaceHost) {
    this.card.append(this.title, this.clock, this.where, this.line, this.acts)
    this.mark.append(el('i', ''), this.markDist)
    document.body.append(this.card, this.mark, this.splash)
    this.ring = new GroundRing(h.map, { fill: true, lift: 0.16, renderOrder: 5 })
    this.ring.visible = false
    h.scene.add(this.ring.mesh)
    if (this.ring.fill) h.scene.add(this.ring.fill)
    const yes = el('button', 'yes'), no = el('button', '')
    yes.append(el('kbd', '', 'Y'), 'Accept'); no.append(el('kbd', '', 'N'), 'Decline')
    yes.addEventListener('click', (e) => { e.stopPropagation(); this.accept() })
    no.addEventListener('click', (e) => { e.stopPropagation(); this.decline() })
    for (const b of [yes, no]) b.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.acts.append(yes, no)
    // (Y / N while the offer is up — taken first, as the co-op offer's: N is the minimap's key otherwise)
    this.onKey = (e) => {
      if (this.run?.phase !== 'offer' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.tagName === 'INPUT' || document.querySelector('.oh-front')) return
      if (e.code === 'KeyY') { e.stopPropagation(); e.preventDefault(); this.accept() }
      else if (e.code === 'KeyN') { e.stopPropagation(); e.preventDefault(); this.decline() }
    }
    window.addEventListener('keydown', this.onKey, true)
  }

  /** (the harness) what's on */
  get state(): (Run & { shown: boolean }) | null { return this.run ? { ...this.run, shown: this.card.classList.contains('on') } : null }
  /** A race on (accepted, running): the game leaves its own prompts alone meanwhile. */
  get mine(): boolean { return this.run?.phase === 'run' }

  /** (the places still to try for the next offer — one route planned a frame: five in one frame were up to 129 ms on a
   *  ×4 CPU, a phone's hitch; one is ~10–50 ms there, as the GPS's own when a waypoint is set) */
  private trying: { to: string; x: number; z: number }[] | null = null
  /** (the offer being looked for: a long one — LONG_P of them) */
  private long = false

  /** Up to five places 600 m – 1.8 km off (a long race: ten, 1.2 – 3 km), at random (never the last one). */
  private candidates(long = this.long): { to: string; x: number; z: number }[] {
    const p = this.h.pos(), [lo, hi] = long ? CROW_LONG : CROW
    const near = this.all.filter((q) => { const d = Math.hypot(q.x - p.x, q.z - p.z); return d >= lo && d <= hi && q.to !== this.lastTo })
    for (let k = near.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [near[k], near[j]] = [near[j], near[k]] }
    return near.slice(0, long ? TRIES_LONG : TRIES)
  }
  /** One place tried: its route planned from here — offered if it's a race (true). */
  private tryPlace(q: { to: string; x: number; z: number }, long = this.long): boolean {
    const p = this.h.pos(), map = this.h.map()
    const r = RoadGraph.of(map.meta).route(p.x, p.z, q.x, q.z, map)
    // (a race on the tracks: never one whose way is mostly a rock crawl or off the road — the GPS's average under
    //  29 km/h: Lookout Peak's last 400 m are a crawl at 9 km/h, a race of 8 minutes at walking pace)
    const [lo, hi] = long ? ROAD_LONG : ROAD
    if (!(r.length >= lo && r.length <= hi) || !Number.isFinite(r.time) || r.length / r.time < MIN_AVG) return false
    const limit = Math.ceil((r.time + SLACK) / 5) * 5, pay = 100 + Math.round((r.length / 1000) * 8) * 10
    // (a long one: its clock 3 – 5 minutes)
    if (long && (limit < LIMIT_LONG[0] || limit > LIMIT_LONG[1])) return false
    this.run = { to: q.to, x: q.x, z: q.z, road: r.length, limit, pay, phase: 'offer', left: OFFER_S, long }
    this.title.textContent = long ? 'Long race' : 'Time race'
    this.lastTo = q.to
    this.hurried = false
    this.hudT = 0
    this.h.chime()
    return true
  }

  /** Offer one now, every place tried in this frame (the harness; `long`: a long one only). False: no place fits. */
  offer(long = false): boolean {
    if (this.run) return false
    this.trying = null
    for (const q of this.candidates(long)) if (this.tryPlace(q, long)) return true
    return false
  }

  accept(): void {
    const r = this.run
    if (r?.phase !== 'offer') return
    r.phase = 'run'
    r.left = r.limit
    this.hudT = 0
    this.h.gps({ x: r.x, z: r.z, name: `Time race · ${r.to}` })
    this.title2(r.long ? 'Long race' : 'Time race', `to ${r.to} · ${fmtDist(r.road)} · ${mmss(r.limit)}`, 2600)
    this.h.say('go')
  }

  decline(): void { if (this.run?.phase === 'offer') this.end('declined') }

  /** Over: the card, the ring, the mark gone; the GPS given back; the next offer in 4–7 min. */
  private end(why: 'won' | 'late' | 'declined' | 'lapsed' | 'off'): void {
    const r = this.run
    // (how far short — the GPS's road, read before it's given back)
    const short = r && why === 'late' ? (this.h.left?.() ?? Math.max(0, Math.hypot(r.x - this.h.pos().x, r.z - this.h.pos().z) - RADIUS)) : 0
    this.run = null
    this.last = why
    this.wait = EVERY_S[0] + Math.random() * (EVERY_S[1] - EVERY_S[0])
    this.card.classList.remove('on', 'offer', 'mine')
    document.body.classList.remove('oth-event-on')
    this.mark.classList.remove('on')
    this.ring.visible = false
    if (r?.phase === 'run') this.h.gps(null)
    if (why === 'won' && r) {
      this.h.pay(r.pay)
      this.title2('Made it!', `+${r.pay} ◆ · ${mmss(r.left)} to spare`, 4200, 'win')
      this.h.say('objective_achieved')
    } else if (why === 'late') {
      // (San Andreas' MISSION FAILED!: big, red, why under it)
      this.title2('Race failed!', `Out of time · ${fmtDist(short)} short of ${r?.to ?? 'it'}`, 4600, 'fail')
      this.h.say('time_over')
    }
  }

  /** The big title in the middle of the screen for `ms` (`win`: the gold; `fail`: the red). */
  private title2(head: string, sub: string, ms: number, tone: 'win' | 'fail' | '' = ''): void {
    this.splash.replaceChildren(el('b', '', head), el('span', '', sub))
    this.splash.classList.toggle('win', tone === 'win')
    this.splash.classList.toggle('fail', tone === 'fail')
    this.splash.classList.add('on')
    clearTimeout(this.splashT)
    this.splashT = window.setTimeout(() => this.splash.classList.remove('on'), ms)
  }

  /** Every frame the world runs (not under the pause menu: the clock is game time). */
  update(dt: number): void {
    if (!this.enabled) return
    const r = this.run
    if (!this.h.live()) { if (r) this.end('off'); return }
    if (!r) {
      // (the next offer counts down only while one could be made — driving, nothing else on; then a place tried a
      //  frame; none fits from here: again in 20 s)
      if (!this.h.canOffer()) { this.trying = null; return }
      if (this.trying) {
        const q = this.trying.shift() as { to: string; x: number; z: number; short?: boolean } | undefined
        if (q && this.tryPlace(q, this.long && !q.short)) this.trying = null
        else if (!this.trying.length) { this.trying = null; this.wait = 20 }
      } else if ((this.wait -= dt) <= 0) {
        // (one offer in three a LONG race; none of those fits from here: a short one's places after them)
        this.long = Math.random() < LONG_P
        this.trying = this.long ? [...this.candidates(true), ...this.candidates(false).map((q) => ({ ...q, short: true }))] : this.candidates(false)
      }
      return
    }
    r.left -= dt
    const p = this.h.pos(), d = Math.hypot(r.x - p.x, r.z - p.z)
    if (r.phase === 'offer') {
      if (r.left <= 0) { this.end('lapsed'); return }
    } else {
      if (d <= RADIUS) { this.end('won'); return }
      if (r.left <= 0) { this.end('late'); return }
      if (!this.hurried && r.left < 15) { this.hurried = true; this.h.say('hurry_up') }
      this.ring.visible = true
      this.ring.set(r.x, r.z, 8, 0.9)
      this.ring.uniforms.uTime.value += dt
      this.placeMark(r, p, d)
    }
    if ((this.hudT -= dt) > 0) return
    this.hudT = 0.2
    const where = `to ${r.to} · ${fmtDist(r.road)}`
    // (to go: the GPS's road still to drive — what the clock was reckoned on; the crow's line only while the GPS is on
    //  another waypoint)
    const go = r.phase === 'run' ? (this.h.left?.() ?? Math.max(0, d - RADIUS)) : 0
    const line = r.phase === 'offer' ? `+${r.pay} ◆ if you're there in ${mmss(r.limit)} — accept?` : `${fmtDist(go)} to go · +${r.pay} ◆`
    const clock = mmss(r.left)
    if (this.where.textContent !== where) this.where.textContent = where
    if (this.line.textContent !== line) this.line.textContent = line
    if (this.clock.textContent !== clock) this.clock.textContent = clock
    this.card.classList.add('on')
    this.card.classList.toggle('offer', r.phase === 'offer')
    this.card.classList.toggle('mine', r.phase === 'run')
    document.body.classList.add('oth-event-on')
  }

  /** The place for the map and the minimap (a diamond, named) — while it runs. */
  marks(out: { x: number; z: number; heading: number; colour: string; name: string; site?: boolean }[]): void {
    const r = this.run
    if (r?.phase === 'run') out.push({ x: r.x, z: r.z, heading: 0, colour: '#f2a93b', name: `Time race · ${r.to}`, site: true })
  }

  /** The mark on the screen: over the place when it's in view, on the screen's edge toward it when it isn't. */
  private placeMark(r: Run, p: { x: number; y: number; z: number }, d: number): void {
    const cam = this.h.camera
    this.v.set(r.x, this.h.map().height(r.x, r.z) + 6, r.z).project(cam)
    let x = this.v.x, y = this.v.y
    const behind = this.v.z > 1
    if (behind) { x = -x; y = -y }
    const out = behind || Math.abs(x) > 0.9 || Math.abs(y) > 0.8
    if (out) { const k = 1 / Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.8, 1e-6); x *= k; y *= k; if (behind) y = Math.min(y, -0.2) }
    this.mark.style.transform = `translate(${((x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`
    this.mark.classList.toggle('edge', out)
    const label = fmtDist(d)
    if (this.markDist.textContent !== label) this.markDist.textContent = label
    this.mark.classList.add('on')
    void p
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey, true)
    this.h.scene.remove(this.ring.mesh)
    if (this.ring.fill) this.h.scene.remove(this.ring.fill)
    for (const e of [this.card, this.mark, this.splash]) e.remove()
    clearTimeout(this.splashT)
  }
}
