import type { NoteState } from './Survey'

/**
 * THE SURVEY NOTE on screen (2026-11-29 — Survey.ts; the user: "a note on screen with ticks, like a real note"): a sheet
 * of lined paper, taped, written by hand (Caveat — index.html's fonts), each thing asked with its box: ticked, the tick
 * drawn in as you watch (a pencil's scratch with it — Audio.scribble) the first time it shows done; the places found by
 * name, the rest as hints and where; how much land explored, against what's asked; and when all of it's done, a red
 * READY TO SURVEY stamp. Closed by F, Esc, Enter, Space, a click or a tap (the game sees none of those while it's up).
 * And THE TRACKER: a small line under the money — the region you're in, what its note still asks — tapped: the note.
 * The rest of the HUD's rules (index.html): square, near-black, amber; the paper is the one thing that isn't.
 */
const TICK = '<svg class="tk" viewBox="0 0 24 24"><path d="M4 13.5l5 5.5L20.5 5"/></svg>'
const BOX = '<svg class="bx" viewBox="0 0 24 24"><path d="M3.5 4.2 20.3 3.6 20.8 20.4 3.9 20.9Z"/></svg>'

export class SurveyNote {
  private readonly root: HTMLDivElement
  private readonly paper: HTMLDivElement
  private readonly track: HTMLButtonElement
  /** what each region's note showed done last time (a tick drawn in only the first time) */
  private readonly shownDone = new Map<number, { places: boolean; explore: boolean; done: boolean }>()
  private openId = -1
  private trackKey = ''
  /** Told on a tick drawn and the stamp (main.ts: the sounds). */
  onTick: (() => void) | null = null
  onStamp: (() => void) | null = null
  /** Told when the tracker is tapped (main.ts: the note of the region you're in). */
  onTrack: (() => void) | null = null
  private readonly onKey = (e: KeyboardEvent) => {
    if (!this.isOpen) return
    if (['KeyF', 'Escape', 'Enter', 'Space'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); this.close() }
  }

  constructor() {
    this.root = document.createElement('div')
    this.root.className = 'oth-note-wrap'
    this.paper = document.createElement('div')
    this.paper.className = 'oth-paper'
    this.root.append(this.paper)
    this.root.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.close() })
    document.body.append(this.root)
    this.track = document.createElement('button')
    this.track.className = 'oth-track'
    this.track.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.onTrack?.() })
    document.body.append(this.track)
    window.addEventListener('keydown', this.onKey, true)
  }

  get isOpen(): boolean { return this.openId >= 0 }

  /** The note of region s.id, on screen. */
  show(s: NoteState): void {
    const was = this.shownDone.get(s.id) ?? { places: false, explore: false, done: false }
    const fresh = (now: boolean, then: boolean) => (now && !then ? ' fresh' : '')
    const pct = Math.round(s.explored * 100), need = Math.round(s.need.explore * 100)
    const rows: string[] = []
    // (the places: found by name, ticked; then as many hints as are still wanted, and one more)
    const want = Math.max(0, s.need.places - s.found.length)
    const sub = [...s.found.map((n) => `<li class="got">${TICK}${esc(n)}</li>`), ...s.hints.slice(0, want + 1).map((h) => `<li class="hint">? ${esc(h)}</li>`)]
    rows.push(`<div class="row${s.placesDone ? ' done' : ''}${fresh(s.placesDone, was.places)}">${BOX}${s.placesDone ? TICK : ''}<span>Visit ${s.need.places} places <em>${Math.min(s.found.length, s.need.places)} / ${s.need.places}</em></span></div><ul>${sub.join('')}</ul>`)
    rows.push(`<div class="row${s.exploreDone ? ' done' : ''}${fresh(s.exploreDone, was.explore)}">${BOX}${s.exploreDone ? TICK : ''}<span>Explore the land <em>${Math.min(pct, 100)}% / ${need}%</em></span></div><div class="bar"><i style="width:${Math.min(100, (s.explored / Math.max(0.01, s.need.explore)) * 100).toFixed(0)}%"></i></div>`)
    const stamp = s.done ? `<div class="stamp${fresh(s.done, was.done)}">Ready to survey</div>` : ''
    this.paper.innerHTML = `<div class="tape"></div><h3>${esc(s.name)}</h3><p class="sub">survey notes · climb ${esc(s.tower)} when they're done</p>${rows.join('')}${stamp}<p class="close">F · Esc · tap — close</p>`
    this.root.classList.add('on')
    document.body.classList.add('oth-note-open')
    this.openId = s.id
    // (the ticks newly done: drawn in, a scratch each; the stamp after them)
    const nTicks = (s.placesDone && !was.places ? 1 : 0) + (s.exploreDone && !was.explore ? 1 : 0)
    for (let i = 0; i < nTicks; i++) setTimeout(() => this.onTick?.(), 350 + i * 420)
    if (s.done && !was.done) setTimeout(() => this.onStamp?.(), 350 + nTicks * 420 + 250)
    this.paper.style.setProperty('--stampAt', `${(0.35 + nTicks * 0.42 + 0.25).toFixed(2)}s`)
    this.shownDone.set(s.id, { places: s.placesDone, explore: s.exploreDone, done: s.done })
  }

  close(): void {
    if (!this.isOpen) return
    this.openId = -1
    this.root.classList.remove('on')
    document.body.classList.remove('oth-note-open')
  }

  /** The tracker: the region you're in while its note's open (null: hidden). */
  tracker(s: NoteState | null): void {
    const key = s ? `${s.id}|${s.found.length}|${Math.round(s.explored * 100)}|${s.done}` : ''
    if (key === this.trackKey) return
    this.trackKey = key
    this.track.classList.toggle('on', !!s)
    if (!s) return
    const pct = Math.min(100, Math.round(s.explored * 100)), need = Math.round(s.need.explore * 100)
    this.track.classList.toggle('ready', s.done)
    this.track.innerHTML = s.done
      ? `<b>${esc(s.name)}</b><span>Notes done — climb ${esc(s.tower)}</span>`
      : `<b>${esc(s.name)}</b><span><i class="${s.placesDone ? 'ok' : ''}">${Math.min(s.found.length, s.need.places)}/${s.need.places} places</i> · <i class="${s.exploreDone ? 'ok' : ''}">${pct}/${need}% land</i></span>`
  }
}

function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!) }
