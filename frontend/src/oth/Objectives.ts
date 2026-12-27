import { store } from '../store'
import * as GFX from './gfx'
import type { Landmark } from './MapData'
import type { Regions } from './Regions'
import type { Survey } from './Survey'

/**
 * WHAT TO DO NOW (2026-11-29 — the user: "even now I don't know what to do"; CrazyGames: "clear goals the player can
 * reach", onboarding in the game, skippable): ONE line under the minimap — what to do and how far along — a MARKER in
 * the world on where to go (its distance; on the screen's edge with an arrow when it's out of view), and the GPS's
 * route to it. Worked out ~2.5 times a second; the marker placed each frame (one projection).
 *
 * FIRST GAME — THE TIPS (a tutorial played in the game, its steps the game's own — the keys are the tour's, Tour.ts): to the
 * first tower → fill its region's notes (a marker on one of its places — the first region only: what "visit" means) →
 * climb → the next tower from the map. ✕ on the line skips them (`oth.tutorial` kept). After them (or skipped), the
 * line goes on with whatever's next: explore the region you're in, climb its tower when the notes are done, head for
 * the nearest region still under fog.
 */
export interface ObjectiveHost {
  camera: GFX.PerspectiveCamera
  regions: Regions
  survey: Survey
  places(): readonly Landmark[]
  isFound(l: Landmark): boolean
  pos(): { x: number; y: number; z: number }
  height(x: number, z: number): number
  onFoot(): boolean
  touch: boolean
  /** where a tower is driven to (its ladder's foot — the GPS's end) */
  foot(l: Landmark): { x: number; z: number }
  /** the GPS to (x, z) — null: ours cleared */
  gps(t: { x: number; z: number; name: string; keep?: boolean } | null): void
  /** the line clicked or tapped: the quest's details (QuestLog.ts) */
  openQuests(): void
  /** THE TIPS MOVED ON (Hank says what's next — Tour.say, main.ts): at the first tower's region, its notes done, its fog
   *  lifted */
  tip?(stage: 'notes' | 'climb' | 'next', at: { region: string; tower: string }): void
  /** THE TUTORIAL's step (Tutorial.ts): while it runs, the line is its own — what to do, its marker */
  lesson?(): { head: string; text: string; sub: string; target?: Target } | null
}

type Stage = 'goto' | 'notes' | 'climb' | 'next' | 'off'
interface Target { x: number; y: number; z: number; label: string; kind: 'tower' | 'place'; /** shown however near (the tutorial's tree, crate, ladder) */ near?: boolean; /** the GPS's way there too, kept while it's the target (the tutorial's crate) */ route?: boolean }
const KEY = 'oth.tutorial'
/** how long the line's detail shows after what to do changes (s) */
const FRESH_S = 8

export class Objectives {
  private readonly line: HTMLDivElement
  private readonly mark: HTMLDivElement
  private stage: Stage
  private t = 0
  private stageT = 0
  /** the region the tips are teaching on (the first tower's) */
  private tr: number | null = null
  private target: Target | null = null
  /** the region the player chose to TRACK in the quest log (null: the nearest, as it comes) */
  private tracked: number | null = null
  /** the objective as last worked out, and the region it's about (the quest log's "now") */
  private cur: { head: string; text: string; sub: string; region: number } = { head: '', text: '', sub: '', region: -1 }
  private gpsKey = ''
  /** The objective's waypoint set again at the next update (a drop race had the GPS — Events.ts — and gave it back). */
  gpsAgain(): void { this.gpsKey = '(again)' }
  private shown = ''
  private readonly v = new GFX.Vector3()
  // (the marker's parts held, and what was last written: a frame writes the DOM only where something changed)
  private mI!: HTMLElement
  private mB!: HTMLElement
  private mE!: HTMLElement
  private mState = ''
  private mXY = ''
  private mAng = ''
  private lineT = 0
  /** (the minimap and its tab watched: shown, tucked, the route's plate — the line moved at once, not on the next read) */
  private ro: ResizeObserver | null = null
  private whatWas = ''
  private freshT = 0

  constructor(private readonly h: ObjectiveHost, tips = true) {
    let done = false
    try { done = store.getItem(KEY) === 'done' } catch { /* (none) */ }
    this.stage = !tips || done || h.regions.unlocked.size > 0 ? 'off' : 'goto'
    this.line = document.createElement('div')
    this.line.className = 'oth-obj'
    this.line.innerHTML = '<small></small><b></b><span></span><button class="skip" title="Skip the tips">✕</button>'
    this.line.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation()
      if ((e.target as HTMLElement).closest('.skip')) { this.skip(); return }
      this.h.openQuests()
    })
    this.mark = document.createElement('div')
    this.mark.className = 'oth-goal'
    this.mark.innerHTML = '<i></i><b></b><em></em>'
    this.mI = this.mark.querySelector('i')!; this.mB = this.mark.querySelector('b')!; this.mE = this.mark.querySelector('em')!
    document.body.append(this.line, this.mark)
  }

  get tutorial(): boolean { return this.stage !== 'off' }
  /** (the tips kept as seen — once) */
  private marked = false
  /** What to do now and which region it's about (QuestLog.ts). */
  get current(): { head: string; text: string; sub: string; region: number } { return this.cur }
  get trackedRegion(): number | null { return this.tracked }
  /** The quest log's TRACK: this region's tower is the target from now on (null: back to the nearest). The tips end —
   *  the player has chosen. */
  track(id: number | null): void {
    this.tracked = id
    if (id !== null && this.stage !== 'off') this.end()
    this.t = 0
  }
  /** The tour played through (Tour.ts): driving's been taught — the tips start at the tower. */
  taught(): void { /* (2026-12-03: the tips start on the way, tour or not) */ }
  /** The tutorial done (Tutorial.ts taught it all — the first tower climbed): no tips after it */
  finish(): void { if (this.stage !== 'off') this.end() }
  /** The first tower the tips are for — the nearest region's still under fog (its name: Hank's quest — Tour.ts). */
  firstTower(): string {
    const R = this.h.regions, p = this.h.pos()
    let id = this.tr
    if (id === null) {
      let bd = Infinity
      for (const r of R.list) { if (R.unlocked.has(r.id)) continue; const t = R.towerAt(r), d = Math.hypot(t.x - p.x, t.z - p.z); if (d < bd) { bd = d; id = r.id } }
    }
    if (id === null) return 'the nearest tower'
    return this.h.places().find((l) => l.id === R.list[id!].tower)?.name ?? R.list[id].fresh?.name ?? 'the nearest tower'
  }
  /** The line shown fresh: its detail out again, a pop (Hank has just given the quest). */
  flash(): void {
    this.freshT = FRESH_S
    this.line.classList.add('fresh')
    this.line.classList.remove('pop'); void this.line.offsetWidth; this.line.classList.add('pop')
  }
  /** ✕ — no more tips (the line stays: what's next) */
  skip(): void { this.end() }
  private end(): void {
    this.stage = 'off'
    try { store.setItem(KEY, 'done') } catch { /* (not kept) */ }
    this.t = 0
  }

  update(dt: number, hidden: boolean): void {
    this.placeMark(hidden)
    // (shown / hidden the frame it changes — a class compared, nothing written otherwise: the quests closing, the
    //  tour's light on it the next moment)
    if (this.line.classList.contains('on') === hidden) { this.line.classList.toggle('on', !hidden); this.lineT = 0; if (!hidden) this.placeLine() }
    // (the first-game tips ONCE A PLAYER — 2026-12-09, the user: "only shows once per player, in solo or even in
    //  co-op": kept as seen the first frame they're on the screen; this game's go on to their end, no later game
    //  shows them — solo or co-op — but a NEW GAME, which erases the mark (save.ts, since that night))
    if (!this.marked && this.tutorial && !hidden) { this.marked = true; try { store.setItem(KEY, 'done') } catch { /* (not kept) */ } }
    // (the tips' clock stands while they're hidden — how to play up, a scene, the map)
    if (!hidden) this.stageT += dt
    if (this.freshT > 0 && !hidden && (this.freshT -= dt) <= 0) this.line.classList.remove('fresh')
    if ((this.t -= dt) > 0) return
    this.t = 0.4
    const o = this.objective()
    this.target = o.target ?? null
    this.cur = { head: o.head, text: o.text, sub: o.sub, region: o.region ?? -1 }
    // (the GPS to a TOWER aimed at — once a target, never fought with a waypoint the player set: Nav's own)
    const gk = o.target && (o.target.kind === 'tower' || o.target.route) ? `${Math.round(o.target.x)},${Math.round(o.target.z)}` : ''
    if (gk !== this.gpsKey) { this.gpsKey = gk; this.h.gps(o.target && gk ? { x: o.target.x, z: o.target.z, name: o.target.label, keep: o.target.route } : null) }
    // (the tutorial's crate — 2026-12-27, the user: "you can't see the crate, so you may drive to other places and get
    //  stuck": reached or passed and driven away from, its way is there again)
    else if (o.target?.route) this.h.gps({ x: o.target.x, z: o.target.z, name: o.target.label, keep: true })
    const key = `${o.head}|${o.text}|${o.sub}|${this.tutorial}`
    // (2026-12-03, the user: "the screen is filled with things" — the line is ONE line: what to do; its detail shows
    //  for a while when that changes, then folds away — hover or the quest log for it after)
    const what = `${o.head}|${o.text}`
    if (what !== this.whatWas) { this.whatWas = what; this.freshT = FRESH_S; this.line.classList.add('fresh') }
    if (key !== this.shown) {
      this.shown = key
      ;(this.line.querySelector('small') as HTMLElement).textContent = o.head
      ;(this.line.querySelector('b') as HTMLElement).textContent = o.text
      ;(this.line.querySelector('span') as HTMLElement).textContent = o.sub
      this.line.classList.toggle('tips', this.tutorial)
      this.line.classList.remove('pop'); void this.line.offsetWidth; this.line.classList.add('pop')
    }
    if (!this.ro && typeof ResizeObserver !== 'undefined') {
      const els = [document.querySelector('.oth-radar'), document.querySelector('.oth-radar-tab')].filter((e): e is Element => !!e)
      if (els.length) { this.ro = new ResizeObserver(() => { if (this.line.classList.contains('on')) this.placeLine() }); for (const e of els) this.ro.observe(e) }
    }
    // (where the minimap ends: read every 2 s — a layout read — or as the line shows; the observer between)
    if (!hidden && (this.lineT -= 0.4) <= 0) { this.lineT = 2; this.placeLine() }
  }

  /** Under the minimap (or its tab, or the corner when there's neither): measured, not guessed — the minimap's plate
   *  comes and goes with the route. */
  private placeLine(): void {
    const r = document.querySelector('.oth-radar') as HTMLElement | null, tab = document.querySelector('.oth-radar-tab') as HTMLElement | null
    let y = 12
    // (getClientRects: a fixed element has no offsetParent — that test let the line sit over the minimap)
    for (const e of [r, tab]) if (e && e.getClientRects().length) { const b = e.getBoundingClientRect(); if (b.height > 0 && b.top < innerHeight / 2) y = Math.max(y, b.bottom + 8) }
    this.line.style.top = `${Math.round(y)}px`
  }

  private objective(): { head: string; text: string; sub: string; target?: Target; region?: number } {
    const L = this.h.lesson?.()
    if (L) return L
    const h = this.h, R = h.regions, p = h.pos()
    const towerOf = (id: number) => h.places().find((l) => l.id === R.list[id].tower)
    const tgtTower = (id: number): Target | undefined => { const l = towerOf(id); if (!l) return undefined; const f = h.foot(l); return { x: f.x, y: (l.y ?? h.height(l.x, l.z)) + 15, z: f.z, label: l.name, kind: 'tower' } }
    const nearestLocked = () => {
      let best = -1, bd = Infinity
      for (const r of R.list) { if (R.unlocked.has(r.id)) continue; const t = R.towerAt(r), d = Math.hypot(t.x - p.x, t.z - p.z); if (d < bd) { bd = d; best = r.id } }
      return best
    }
    const progress = (id: number) => { const s = h.survey.state(id); return { s, sub: `${Math.min(s.found.length, s.need.places)}/${s.need.places} places · ${Math.min(100, Math.round(s.explored * 100))}/${Math.round(s.need.explore * 100)}% land` } }
    // ---- THE TIPS
    if (this.stage !== 'off') {
      if (this.tr === null) { const n = nearestLocked(); if (n < 0) { this.end(); return this.objective() } this.tr = n }
      const id = this.tr, tower = towerOf(id), tt = R.towerAt(R.list[id]), dT = Math.hypot(tt.x - p.x, tt.z - p.z)
      // (the region opened another way — co-op, a skip: the tips move on)
      if (R.unlocked.has(id) && this.stage !== 'next') this.go('next')
      switch (this.stage) {
        // (2026-12-03: no "Tip: drive — W A S D" — the tour teaches the keys by doing them; the tips start on the way)
        case 'goto':
          if (dT < 70) this.go('notes')
          return { head: 'Tip 1 / 4', text: `Drive to ${tower?.name ?? 'the tower'}`, sub: 'Follow the route on the minimap', target: tgtTower(id), region: id }
        case 'notes': {
          const { s, sub } = progress(id)
          if (s.done) this.go('climb')
          // (the first region only: a marker on its nearest place not yet found — what "visit places" means)
          let place: Target | undefined
          if (!s.placesDone) {
            let bd = Infinity
            for (const l of h.places()) {
              if (R.ofTower(l.id) || R.of(l.x, l.z).id !== id || h.isFound(l)) continue
              const d = Math.hypot(l.x - p.x, l.z - p.z)
              if (d < bd) { bd = d; place = { x: l.x, y: (l.y ?? h.height(l.x, l.z)) + 6, z: l.z, label: '?', kind: 'place' } }
            }
          }
          return { head: 'Tip 2 / 4', text: `Fill ${s.name}'s survey notes`, sub, target: place, region: id }
        }
        case 'climb':
          if (R.unlocked.has(id)) this.go('next')
          return { head: 'Tip 3 / 4', text: `Climb ${tower?.name ?? 'the tower'}`, sub: h.onFoot() ? 'Walk to the ladder — F' : 'Drive there, get out — F, then the ladder', target: tgtTower(id), region: id }
        case 'next':
          if (this.stageT > 10) { this.end(); return this.objective() }
          return { head: 'Tip 4 / 4', text: 'Region surveyed — well done!', sub: h.touch ? 'Open the map and pick the next tower' : 'Open the map (M) and pick the next tower', region: id }
      }
    }
    // ---- WHAT'S NEXT: the region tracked in the quest log, else the one you're in while it's under fog, else the
    //      nearest still under it
    const here = R.of(p.x, p.z)
    if (this.tracked !== null && R.unlocked.has(this.tracked)) this.tracked = null
    const focus = this.tracked ?? (!R.unlocked.has(here.id) ? here.id : nearestLocked())
    const head = this.tracked !== null ? 'Tracked quest' : 'Objective'
    if (focus >= 0 && focus === here.id) {
      const { s, sub } = progress(focus)
      if (s.done) return { head, text: `Climb ${s.tower}`, sub: 'Your notes are done — survey the region', target: tgtTower(focus), region: focus }
      return { head, text: `Explore ${here.name}`, sub, region: focus }
    }
    if (focus >= 0) {
      const s = h.survey.state(focus)
      return { head, text: s.done ? `Climb ${s.tower}` : `Head for ${s.tower}`, sub: s.done ? 'Your notes are done — survey the region' : `${s.name} is still under fog`, target: tgtTower(focus), region: focus }
    }
    const all = h.places(), found = all.filter((l) => h.isFound(l)).length
    return { head: 'Objective', text: 'The valley is mapped', sub: `${found}/${all.length} places found — the rest are out there` }
  }
  private go(s: Stage): void {
    this.stage = s
    this.stageT = 0
    const id = this.tr
    if (id !== null && s !== 'off' && s !== 'goto') {
      const R = this.h.regions
      this.h.tip?.(s, { region: R.list[id].name, tower: this.h.places().find((l) => l.id === R.list[id].tower)?.name ?? 'the tower' })
    }
  }

  /** Each frame: the marker over the target — on the screen's edge (an arrow pointing round) when it's out of view. */
  private placeMark(hidden: boolean): void {
    const T = this.target, m = this.mark
    if (!T || hidden) { this.markState(''); return }
    const p = this.h.pos(), d = Math.hypot(T.x - p.x, T.z - p.z)
    if (d < (T.near ? 2.5 : 14)) { this.markState(''); return }
    const cam = this.h.camera, v = this.v.set(T.x, T.y, T.z).project(cam)
    const W = innerWidth, H = innerHeight, behind = v.z > 1
    let x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H
    if (behind) { x = W - x; y = H - y }
    const pad = 44, off = behind || x < pad || x > W - pad || y < pad || y > H - pad
    let ang = 0
    if (off) {
      // (to the edge, along the line from the screen's middle)
      const cx = W / 2, cy = H / 2, dx = x - cx || 1e-3, dy = (behind ? Math.max(y, H * 0.6) : y) - cy
      const k = Math.min((W / 2 - pad) / Math.abs(dx), (H / 2 - pad) / Math.abs(dy || 1e-3))
      x = cx + dx * k; y = cy + dy * k
      ang = Math.atan2(dy, dx)
    }
    this.markState(`oth-goal on${off ? ' edge' : ''}${T.kind === 'place' ? ' place' : ''}`)
    const xy = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`
    if (xy !== this.mXY) { this.mXY = xy; m.style.transform = xy }
    const a = off ? ang.toFixed(2) : '0'
    if (a !== this.mAng) { this.mAng = a; this.mE.style.transform = `rotate(${a}rad)` }
    const txt = d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`
    if (this.mB.textContent !== txt) this.mB.textContent = txt
    const ic = T.kind === 'place' ? '?' : '♜'
    if (this.mI.textContent !== ic) this.mI.textContent = ic
  }
  private markState(cls: string): void {
    if (cls === this.mState) return
    this.mState = cls
    this.mark.className = cls || 'oth-goal'
  }
}
