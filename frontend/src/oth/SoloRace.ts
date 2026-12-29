import { urlParams } from '../devtools'
import EVENTS from '../../../proto/events.json'
import * as GFX from './gfx'
import { GroundRing } from './GroundRing'
import type { MapData } from './MapData'
import { RoadGraph, fmtDist } from './Nav'
import type { VoiceLine } from './Audio'
import { markClearOfCard } from './markClear'

/**
 * THE SOLO TIME RACE (2026-12-06 — the user: "like in gta san andreas we will get a random mission in solo mode where
 * u will get a notification accept/reject. if accept u will see a marker on map and a time so u need to reach there
 * within it. and u will get a reward. but in coop we will have multiple events"). Solo play only — co-op has the
 * room's events (Events.ts).
 *
 * - THE OFFER, now and then while you drive (the first ~2 min into the game, then 3–5 min after the last one ended):
 *   the event card, top right — "TIME RACE · to Veil Falls · 1.5 km", the pay and the time it allows, Y / a tap
 *   accepts, N / ✕ declines; unanswered, it goes after 20 s. Nothing is taken from you for declining.
 * - ACCEPTED: the clock starts at once. The place's road point (the drop races' finish there — proto/events.json, so
 *   every place a drop race goes to, valley, outland and island) is the GPS's waypoint, a diamond on the map and the
 *   minimap, a ring on the ground and a mark on the screen; the card counts down; "hurry up" at 15 s.
 * - THERE IN TIME (within 18 m): "MADE IT! +220 ◆" — the pay into the purse; out of time: "OUT OF TIME", no pay.
 * - THE COUNTDOWN FIRST (2026-12-09 — the user: "randomly 25 s, 50 s or 3 min or 5 min, not a fixed one … if it's 5
 *   min make sure the distance is that long"): each offer rolls one of COUNTDOWNS — 25 s, 50 s, 1:30, 3:00, 5:00 —,
 *   then looks for a finish whose time allowed comes within ±20 % of it (never over 5:00): a point on the road graph
 *   whose road time from here (the GPS's own — Nav.ts reach) fits, named for the nearest place — the place's own name
 *   when it's its finish, "near …" otherwise —, then routed whole. None fits from here: the next nearest countdown.
 *   SPRINT (≤ 1 min), TIME RACE, LONG RACE (≥ 2:45) on the card.
 * - THE TIME ALLOWED: the GPS's own estimate for the route from where you are when it's offered (40 km/h on the tracks,
 *   slower on rough ones, off-road legs slower still — Nav.ts) + 15 % + 10 s, to the next 5 s (it was + 30 s: a
 *   sprint's whole clock) — and only a route the GPS averages 29 km/h or more on (no rock crawls: a race at walking
 *   pace is none). THE PAY: 50 ◆ + 90 a km of that route, to the nearest 10 (a tower is 250, a place 60 —
 *   journal.ts REWARD).
 * - FAILED (the same day — "when I accept a race and fail, say some message like in GTA SA"): out of time, the big
 *   red RACE FAILED! in the middle of the screen, as San Andreas' MISSION FAILED!, why under it.
 * - THE DISTANCE on the card while it runs (the same day — "check the counter is proper to the distance"): the GPS's
 *   road still to drive, as the time allowed was reckoned on — not the crow's line, which fell short of it and jumped.
 * The clock is game time: it stops with the pause menu. Called off (quietly) if you go into co-op or the title.
 * `?solorace=0`: never offered (the harnesses); `__oth.soloRace.offer()` offers one now.
 */
// (its card, mark and title are the co-op events' look — `oth-solo` besides, so the co-op harnesses tell theirs apart)
const C = EVENTS.courses
const RADIUS = 18
const OFFER_S = 20
/** (the first tower's race: this much longer on its clock, s — a new player's first is one to win) */
const FIRST_MORE = 20
// (2026-12-12 — the user: "events start too soon … it must come randomly": as co-op's one clock — the first at random
//  6–10 min of driving in, the next 12–20 min after the last ended; never one while one is on)
// (2026-12-28 — launch's plays last 4½ min on average: a player back gets one 1½–3 min in, the next 3–5 min after the last)
const FIRST_S: [number, number] = [90, 180]
const EVERY_S: [number, number] = [180, 300]
/** THE COUNTDOWNS an offer rolls among (s), and how near the time allowed must come to the one rolled (±) */
const COUNTDOWNS = [25, 50, 90, 180, 300]
/** (THE FIRST ONE, 2026-12-29: offered under the first tower, 110 m of slow hillside from the track — every short course was
 *  refused for its average and the "short" first race came out 1.5 km and 4:45; m/s) */
const FIRST_AVG = 3.5
/** (its clock at the most, to the garage; further — a short one near by, s) */
const FIRST_MAX = 220
const WITHIN = 0.2
/** never more than 5 minutes on the clock */
const MAX_LIMIT = 300
/** the GPS's estimate → the time allowed: × this + this (s), to the next 5 s — the GPS reckons the tracks at 40 km/h,
 *  the cars do 55–90 (speed.ts): × 1.35 — at the old × 1.15 the harness's driver made it with 6 s in hand (× 1.8 and
 *  × 1.5 on it while the cars were held to 24–48 and 32–56, 2026-12-14) */
const SLACK_K = 1.35
/** finishes tried for one offer (one route planned a frame) */
const TRIES = 10
/** a road point's name: the nearest place within this (m), else "a checkpoint" */
const NAME_R = 700
/** the shortest road a race may have (m) */
const ROAD_MIN = 120
/** (m/s: the slowest average a race's route may have, by the GPS's estimate) and the seconds over that estimate allowed */
const MIN_AVG = 8
const SLACK = 10

export interface SoloRaceHost {
  map(): MapData
  camera: GFX.PerspectiveCamera
  scene: GFX.Scene
  /** where our player is */
  pos(): { x: number; y: number; z: number }
  /** the nearest garage: THE FIRST RACE ends by it — its pay is spent there, on the next car */
  garage?(): { name: string; x: number; z: number } | null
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
  /** may getting there count now — at the wheel (not flown there, not on foot): a race is DRIVEN (eventplay.mjs) */
  driving?(): boolean
  /** the car can't go on — its engine dead, its tank dry: the race failed there and then, as GTA's "vehicle destroyed" */
  broken?(): boolean
}

interface Run { to: string; x: number; z: number; road: number; limit: number; pay: number; phase: 'offer' | 'run'; left: number; long: boolean; kind: string }
type Finish = { to: string; x: number; z: number; target: number }
/** the card's title for a race allowed `limit` s */
const kindOf = (limit: number) => (limit <= 60 ? 'Sprint' : limit >= 165 ? 'Long race' : 'Time race')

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
  private wait = FIRST_S[0] + Math.random() * (FIRST_S[1] - FIRST_S[0])
  private lastTo = ''
  private readonly all = places()
  private readonly card = el('div', 'oth-event oth-solo')
  private readonly title = el('b', '', 'Time race')
  private readonly where = el('small', '')
  private readonly line = el('span', '')
  private readonly clock = el('em', '')
  private readonly acts = el('div', 'oth-event-acts')
  private readonly mark = el('div', 'oth-event-mark oth-solo')
  private readonly markDist = el('span', '')
  private readonly splash = el('div', 'oth-event-splash oth-solo')
  private splashT = 0
  private readonly ring: GroundRing
  private readonly onKey: (e: KeyboardEvent) => void
  private hudT = 0
  private hurried = false
  private readonly v = new GFX.Vector3()
  /** (the harness) how the last one ended */
  last: 'won' | 'late' | 'broken' | 'declined' | 'lapsed' | 'off' | null = null
  readonly enabled = typeof location === 'undefined' || urlParams().get('solorace') !== '0'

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

  /** (the finishes still to try for the next offer — one route planned a frame: five in one frame were up to 129 ms on
   *  a ×4 CPU, a phone's hitch; one is ~10–50 ms there, as the GPS's own when a waypoint is set) */
  private trying: Finish[] | null = null
  /** (the countdowns still to roll through for this offer, the one rolled first) */
  private rolls: number[] = []

  /** The countdowns in the order to try: `first`, then the rest nearest it first. */
  private order(first: number): number[] { return [...COUNTDOWNS].sort((a, b) => Math.abs(Math.log(a / first)) - Math.abs(Math.log(b / first))) }

  /** (the roads' reach from where the offer is looked for — once an offer: every node's road time, Nav.ts reach) */
  private reachAt: { x: number; z: number; t: Float64Array } | null = null
  /** Up to TRIES finishes for a countdown of `target` s, at random (never the last one): points on the road graph whose
   *  ROAD TIME from here — the GPS's own reckoning — makes a clock within ±20 % of it; named after the nearest place
   *  (its own name when the point is its finish). Each is then routed whole (tryPlace): the off-road legs, the ends. */
  private candidates(target: number): Finish[] {
    const p = this.h.pos(), map = this.h.map(), g = RoadGraph.of(map.meta)
    if (!this.reachAt || Math.hypot(this.reachAt.x - p.x, this.reachAt.z - p.z) > 20) this.reachAt = { x: p.x, z: p.z, t: g.reach(p.x, p.z, (MAX_LIMIT - SLACK) / SLACK_K + 5, map) }
    const T = this.reachAt.t, lo = (target * (1 - WITHIN) - SLACK) / SLACK_K, hi = (Math.min(MAX_LIMIT, target * (1 + WITHIN)) - SLACK) / SLACK_K
    const at: number[] = []
    for (let i = 0; i < T.length; i++) if (T[i] >= lo && T[i] <= hi && Math.hypot(g.x[i] - p.x, g.z[i] - p.z) >= ROAD_MIN * 0.6) at.push(i)
    const out: Finish[] = []
    for (let k = 0; k < TRIES && at.length; k++) {
      const i = at.splice(Math.floor(Math.random() * at.length), 1)[0], x = g.x[i], z = g.z[i]
      let best: { to: string; x: number; z: number } | null = null, bd = NAME_R
      for (const q of this.all) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q } }
      const name = !best ? 'a checkpoint' : bd < 40 ? best.to : `a checkpoint near ${best.to}`
      if (name === this.lastTo) continue
      out.push(bd < 40 && best ? { to: best.to, x: best.x, z: best.z, target } : { to: name, x, z, target })
    }
    return out
  }
  /** One finish tried: its route planned from here — offered if its time allowed comes near its countdown (true). */
  /** THE FIRST ONE'S FINISH (2026-12-29): the track by the nearest garage — a node of it, so the ring is never in its yard. */
  private byGarage(): Finish[] {
    const G = this.firstOne ? this.h.garage?.() : null
    if (!G) return []
    const g = RoadGraph.of(this.h.map().meta)
    let bi = -1, bd = NAME_R
    for (let i = 0; i < g.x.length; i++) { const d = Math.hypot(g.x[i] - G.x, g.z[i] - G.z); if (d > 18 && d < bd) { bd = d; bi = i } }
    return bi < 0 ? [] : [{ to: G.name, x: g.x[bi], z: g.z[bi], target: 0 }]
  }
  private tryPlace(q: Finish): boolean {
    const p = this.h.pos(), map = this.h.map()
    const r = RoadGraph.of(map.meta).route(p.x, p.z, q.x, q.z, map)
    // (a race on the tracks: never one whose way is mostly a rock crawl or off the road — the GPS's average under
    //  29 km/h: Lookout Peak's last 400 m are a crawl at 9 km/h, a race of 8 minutes at walking pace)
    if (!(r.length >= ROAD_MIN) || !Number.isFinite(r.time) || r.length / r.time < (this.firstOne ? FIRST_AVG : MIN_AVG)) return false
    const limit = Math.ceil((r.time * SLACK_K + SLACK) / 5) * 5, pay = 50 + Math.round((r.length / 1000) * 9) * 10
    // (the countdown rolled: the time allowed within ±20 % of it — the distance is what that clock is)
    if (q.target ? Math.abs(limit - q.target) > q.target * WITHIN + 2.5 || limit > MAX_LIMIT : limit > FIRST_MAX) return false
    const kind = kindOf(limit)
    this.run = { to: q.to, x: q.x, z: q.z, road: r.length, limit: this.firstOne ? limit + FIRST_MORE : limit, pay, phase: 'offer', left: this.firstOne ? OFFER_S * 2 : OFFER_S, long: kind === 'Long race', kind }
    this.title.textContent = this.firstOne ? 'Your first race' : kind
    this.firstOne = false
    this.lastTo = q.to
    this.hurried = false
    this.hudT = 0
    this.h.chime()
    return true
  }

  /** THE FIRST TOWER'S RACE (2026-12-25 — the user: "when they unlock the first tower give them a race"): offered a few seconds
   *  after you're next at the wheel with nothing else on (the tutorial's rest done), a short one, its card up twice as long;
   *  it was 6–10 min of driving to the first, and most of launch day's players had left by then. */
  first(): void { if (!this.run) { this.firstOne = true; this.trying = null; this.wait = 3 } }
  private firstOne = false

  /** Offer one now, every finish tried in this frame (the harness; `target`: that countdown first, s — else one rolled).
   *  False: none fits from here. */
  offer(target = COUNTDOWNS[Math.floor(Math.random() * COUNTDOWNS.length)]): boolean {
    if (this.run) return false
    this.trying = null
    this.reachAt = null
    for (const t of this.order(target)) for (const q of this.candidates(t)) if (this.tryPlace(q)) return true
    return false
  }

  accept(): void {
    const r = this.run
    if (r?.phase !== 'offer') return
    r.phase = 'run'
    r.left = r.limit
    this.hudT = 0
    this.h.gps({ x: r.x, z: r.z, name: `Time race · ${r.to}` })
    this.title2(r.kind, `to ${r.to} · ${fmtDist(r.road)} · ${mmss(r.limit)}`, 2600)
    this.h.say('go')
  }

  decline(): void { if (this.run?.phase === 'offer') this.end('declined') }
  /** (the harness) called off quietly, whatever its phase */
  callOff(): void { if (this.run) this.end('off') }

  /** Over: the card, the ring, the mark gone; the GPS given back; the next offer in 3–5 min. */
  private end(why: 'won' | 'late' | 'broken' | 'declined' | 'lapsed' | 'off'): void {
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
    } else if (why === 'broken') {
      this.title2('Race failed!', 'Your car broke down', 4600, 'fail')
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
        const q = this.trying.shift()
        if (q && this.tryPlace(q)) { this.trying = null; this.rolls = [] }
        else if (!this.trying.length) {
          // (none for this countdown: the next nearest it; none for any: again in 20 s)
          const t = this.rolls.shift()
          if (t !== undefined) this.trying = this.candidates(t)
          else { this.trying = null; this.wait = 20 }
        }
      } else if ((this.wait -= dt) <= 0) {
        // THE COUNTDOWN rolled first — then a finish that far
        this.rolls = this.order(this.firstOne ? 50 : COUNTDOWNS[Math.floor(Math.random() * COUNTDOWNS.length)])
        this.reachAt = null
        const home = this.byGarage()
        this.trying = home.length ? home : this.candidates(this.rolls.shift()!)
      }
      return
    }
    r.left -= dt
    const p = this.h.pos(), d = Math.hypot(r.x - p.x, r.z - p.z)
    if (r.phase === 'offer') {
      if (r.left <= 0) { this.end('lapsed'); return }
    } else {
      if (d <= RADIUS && (this.h.driving?.() ?? true)) { this.end('won'); return }
      if (this.h.broken?.()) { this.end('broken'); return }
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
    const sx = (x * 0.5 + 0.5) * innerWidth, sy = markClearOfCard(this.card, sx, (-y * 0.5 + 0.5) * innerHeight)
    this.mark.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`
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
