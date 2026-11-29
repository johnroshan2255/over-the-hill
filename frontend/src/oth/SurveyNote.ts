import type { NoteState } from './Survey'

/**
 * THE SURVEY NOTES on screen (Survey.ts) — 2026-11-29, the user: "make the note look like the notes used in games, not
 * a paper note" (and CrazyGames: one consistent look): a HUD PANEL in the game's own style — near-black, square,
 * condensed capitals, the amber — at the side, never over the road: the region, what its note asks (a square filling
 * amber when it's done, a pop and a click the first time it shows done), the places found by name and the rest as hints
 * and where, the land explored as a bar, and what comes next (CLIMB … — lit when the notes are done, READY on the head).
 * At a tower it shows by itself for a few seconds and slides away; J (or the objective line, tapped) opens and shuts
 * it; Esc shuts it. It never takes F: you climb with the panel up.
 */
export class SurveyNote {
  private readonly root: HTMLDivElement
  private readonly shownDone = new Map<number, { places: boolean; explore: boolean; done: boolean }>()
  private openId = -1
  private autoT = 0
  /** Told on a line newly done and the notes complete (main.ts: the sounds). */
  onTick: (() => void) | null = null
  onStamp: (() => void) | null = null
  private readonly onKey = (e: KeyboardEvent) => {
    if (this.isOpen && e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close() }
  }

  constructor() {
    this.root = document.createElement('div')
    this.root.className = 'oth-notes'
    this.root.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.close() })
    document.body.append(this.root)
    window.addEventListener('keydown', this.onKey, true)
  }

  get isOpen(): boolean { return this.openId >= 0 }
  get openRegion(): number { return this.openId }

  /** Region s.id's notes on screen; `auto`: for a few seconds only (arriving at a tower). */
  show(s: NoteState, auto = false): void {
    const was = this.shownDone.get(s.id) ?? { places: false, explore: false, done: false }
    const fresh = (now: boolean, then: boolean) => (now && !then ? ' fresh' : '')
    const pct = Math.min(100, Math.round(s.explored * 100)), need = Math.round(s.need.explore * 100)
    const want = Math.max(0, s.need.places - s.found.length)
    const sub = [...s.found.map((n) => `<li class="got"><i>✔</i>${esc(n)}</li>`), ...s.hints.slice(0, want + 1).map((h) => `<li class="hint"><i>?</i>${esc(h)}</li>`)]
    this.root.innerHTML = `<header><i class="tw">♜</i><div><small>Survey notes</small><b>${esc(s.name)}</b></div>${s.done ? `<em class="ready${fresh(s.done, was.done)}">Ready</em>` : ''}</header>
      <div class="row${s.placesDone ? ' done' : ''}${fresh(s.placesDone, was.places)}"><u></u><span>Visit places</span><em>${Math.min(s.found.length, s.need.places)} / ${s.need.places}</em></div>
      <ul>${sub.join('')}</ul>
      <div class="row${s.exploreDone ? ' done' : ''}${fresh(s.exploreDone, was.explore)}"><u></u><span>Explore the land</span><em>${pct} / ${need}%</em></div>
      <div class="bar"><i style="width:${Math.min(100, (s.explored / Math.max(0.01, s.need.explore)) * 100).toFixed(0)}%"></i><b style="left:100%"></b></div>
      <footer class="${s.done ? 'go' : ''}"><span>▶ Then climb ${esc(s.tower)}</span><kbd>F</kbd></footer>`
    this.root.classList.add('on')
    document.body.classList.add('oth-note-open')
    this.openId = s.id
    this.autoT = auto ? 6 : 0
    const nTicks = (s.placesDone && !was.places ? 1 : 0) + (s.exploreDone && !was.explore ? 1 : 0)
    for (let i = 0; i < nTicks; i++) setTimeout(() => this.onTick?.(), 250 + i * 300)
    if (s.done && !was.done) setTimeout(() => this.onStamp?.(), 250 + nTicks * 300 + 150)
    this.shownDone.set(s.id, { places: s.placesDone, explore: s.exploreDone, done: s.done })
  }

  /** Each frame (main.ts): an automatic showing slides away on its own. */
  update(dt: number): void {
    if (this.autoT > 0 && (this.autoT -= dt) <= 0) this.close()
  }

  close(): void {
    if (!this.isOpen) return
    this.openId = -1
    this.autoT = 0
    this.root.classList.remove('on')
    document.body.classList.remove('oth-note-open')
  }

}

function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!) }
