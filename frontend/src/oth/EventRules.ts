import EVENTS from '../../../proto/events.json'
import type { EventKind } from '../net/wire'

/**
 * THE RULES AT THE START (2026-12-03, the user: "when a game starts it must tell the rules, and it must be skippable —
 * players won't read text in a box"): through an event's count — five seconds, every entrant's car held on its brakes,
 * the one moment nobody is driving — a strip under the compass: the event's name and THREE TILES, each a picture and at
 * most four words, as a game's mode card. The numbers are the events' own (proto/events.json, out of docs/events/*.md).
 * Gone at GO, or sooner: a tap on it, or any key that isn't driving (W A S D, the arrows, Space, Shift are held through
 * a count — they don't throw it away). Hide & seek has two cards: the hider's and the seekers'.
 */
const K = EVENTS.kinds, TICK_S = 1 / EVENTS.rules.tickHz
const secs = (t: number) => Math.round(t * TICK_S)
const mins = (t: number) => `${Math.round((t * TICK_S) / 60)} min`
/** (a course's own clock, exact — 2:55) */
const mss = (t: number) => { const s = Math.round(t * TICK_S); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** The pictures: 24 × 24, drawn in strokes (currentColor). */
const ICON: Record<string, string> = {
  ring: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  ladder: '<path d="M7 2v20M17 2v20M7 6h10M7 11h10M7 16h10"/>',
  trophy: '<path d="M7 3h10v5a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4M17 5h4v2a4 4 0 0 1-4 4M12 13v4M8 21h8M9 17h6v4H9z"/>',
  peak: '<path d="M2 21l7-12 4 6 3-4 6 10z"/><path d="M15 3v6M12 6l3-3 3 3"/>',
  boot: '<path d="M7 3h5v8l7 4v4H5v-6l2-2z"/><path d="M5 19h14"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M10 2h4"/>',
  crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
  push: '<rect x="2" y="9" width="8" height="6"/><rect x="14" y="9" width="8" height="6"/><path d="M10 12h4M12 6l2 3M12 18l2-3"/>',
  eyeoff: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  area: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  tag: '<circle cx="8" cy="12" r="3"/><circle cx="17" cy="12" r="3"/><path d="M11 12h3" stroke-dasharray="1.5 1.5"/><path d="M4 4l3 3M20 4l-3 3"/>',
  wait: '<rect x="7" y="5" width="3" height="14" fill="currentColor"/><rect x="14" y="5" width="3" height="14" fill="currentColor"/>',
  convoy: '<rect x="1" y="10" width="6" height="5"/><rect x="9" y="10" width="6" height="5"/><rect x="17" y="10" width="6" height="5"/><path d="M7 12.5h2M15 12.5h2"/>',
  gap: '<rect x="2" y="9" width="6" height="6"/><rect x="16" y="9" width="6" height="6"/><path d="M8 12h8M10 10l-2 2 2 2M14 10l2 2-2 2"/>',
  gem: '<path d="M12 2l8 10-8 10-8-10z"/>',
  gate: '<path d="M4 21V5h16v16M4 5l8 6 8-6"/><path d="M10 15l2 2 2-2"/>',
  flag: '<path d="M5 22V3M5 3h13l-3 4 3 4H5"/>',
}
const svg = (k: string) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICON[k]}</svg>`

type Tile = [icon: string, words: string]
/** Each event's three (four words at most each — they're read in a glance, not studied). */
export function rulesOf(kind: EventKind, opts: { hider?: boolean; to?: string; limitTicks?: number } = {}): { name: string; tiles: Tile[] } {
  switch (kind) {
    case 'race': return { name: K.race.name, tiles: [['ring', 'Every checkpoint, in order'], ['ladder', 'Out, up the tower'], ['trophy', 'First on top wins']] }
    case 'climb': return { name: K.climb.name, tiles: [['peak', 'Get as high as you can'], ['boot', 'Drive, then on foot'], ['clock', `${mss(opts.limitTicks ?? K.climb.limitMinTicks)} · highest wins`]] }
    case 'king': return { name: K.king.name, tiles: [['crown', 'Hold the ring, in your car'], ['push', 'Two in it: push them out'], ['clock', `${mins(K.king.runTicks)} · longest wins`]] }
    case 'hide': return opts.hider
      ? { name: 'You hide', tiles: [['eyeoff', `${secs(K.hide.headTicks)} s head start`], ['area', 'Stay in the area'], ['clock', `${mins(K.hide.runTicks)} unfound: you win`]] }
      : { name: 'You seek', tiles: [['wait', `Wait ${secs(K.hide.headTicks)} s`], ['eye', 'Search the area'], ['tag', `Within ${K.hide.tagRadius} m: tagged`]] }
    case 'convoy': return { name: K.convoy.name, tiles: [['convoy', 'Drive it together'], ['gap', `Keep within ${K.convoy.gap} m`], ['gem', `All in: +${K.convoy.wholePay} ◆ each`]] }
    case 'drop': return { name: K.drop.name, tiles: [['gate', 'Through every box'], ['flag', opts.to ? `First to ${opts.to}` : 'First there wins'], ['gem', `Winner +${K.drop.pay[0]} ◆`]] }
  }
}

/** Tells whether a key is one a player holds to drive through the count (it must not throw the card away). */
const DRIVING = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'])

export class RulesCard {
  readonly el = document.createElement('div')
  private t = 0
  private readonly onKey = (e: KeyboardEvent) => {
    if (!this.isOn || e.repeat || DRIVING.has(e.code) || e.ctrlKey || e.metaKey || e.altKey) return
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return
    this.hide()
  }
  /** (the harness: how it went last — shown, then skipped or timed out) */
  last: { kind: string; shown: number; gone: number; how: 'skip' | 'go' | 'time' | '' } | null = null

  constructor() {
    this.el.className = 'oth-event-rules'
    this.el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.hide('skip') })
    document.body.append(this.el)
    window.addEventListener('keydown', this.onKey, true)
  }
  get isOn(): boolean { return this.el.classList.contains('on') }

  show(kind: EventKind, opts: { hider?: boolean; to?: string; limitTicks?: number } = {}, ms = 6000): void {
    const r = rulesOf(kind, opts)
    const head = document.createElement('b')
    head.textContent = r.name
    const skip = document.createElement('i')
    skip.textContent = 'Skip ✕'
    const row = document.createElement('div')
    for (const [ic, words] of r.tiles) {
      const tile = document.createElement('span')
      tile.innerHTML = svg(ic) // (our own pictures — no text from anyone goes in here)
      const w = document.createElement('em')
      w.textContent = words
      tile.append(w)
      row.append(tile)
    }
    this.el.replaceChildren(head, skip, row)
    this.el.classList.add('on')
    document.body.classList.add('oth-rules-on')
    this.last = { kind: r.name, shown: Date.now(), gone: 0, how: '' }
    clearTimeout(this.t)
    this.t = window.setTimeout(() => this.hide('time'), ms)
  }
  hide(how: 'skip' | 'go' | 'time' = 'skip'): void {
    if (!this.isOn) return
    this.el.classList.remove('on')
    document.body.classList.remove('oth-rules-on')
    clearTimeout(this.t)
    if (this.last && !this.last.gone) { this.last.gone = Date.now(); this.last.how = how }
  }
  dispose(): void {
    clearTimeout(this.t)
    document.body.classList.remove('oth-rules-on')
    window.removeEventListener('keydown', this.onKey, true)
    this.el.remove()
  }
}
