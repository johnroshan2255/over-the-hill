import type { Landmark } from './MapData'
import type { Regions } from './Regions'
import type { Survey } from './Survey'

/**
 * THE QUESTS (2026-11-29 — the user: "the left side shows tips but I can't click it and can't see details; like
 * Genshin's quests: click on it and show the details"): J, or the objective line clicked (hold ALT for the cursor) or
 * tapped. Genshin's quest menu in the game's own look: on the left every region as a quest — surveyed, ready to climb,
 * in progress, under fog — on the right the one chosen: what's being asked and why, its steps ticked off (the places
 * still to find, as hints and where), the land explored as a bar, the reward, and TRACK (the line, the marker and the
 * GPS turn to it). ↑ ↓ choose, Enter tracks, J or Esc closes. Over the game (the map's own layer and up); no key
 * reaches the car while it's open.
 */
export interface QuestHost {
  regions: Regions
  survey: Survey
  places(): readonly Landmark[]
  isFound(l: Landmark): boolean
  /** what to do now (Objectives.current) */
  now(): { head: string; text: string; sub: string; region: number }
  tracked(): number | null
  track(id: number | null): void
  /** the reward for a region surveyed (◆) */
  reward: number
  onOpen(): void
  onClose(): void
}

export class QuestLog {
  private readonly root: HTMLDivElement
  private sel = -1
  private readonly onKey = (e: KeyboardEvent) => {
    if (!this.isOpen) return
    if (e.type === 'keyup') return
    e.stopImmediatePropagation()
    if (e.code === 'Tab') e.preventDefault()
    if (e.repeat && !['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(e.code)) return
    const n = this.h.regions.list.length
    if (e.code === 'Escape' || e.code === 'KeyJ') { e.preventDefault(); this.close() }
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); this.sel = (this.sel - 1 + n) % n; this.render() }
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); this.sel = (this.sel + 1) % n; this.render() }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); this.trackSel() }
  }

  constructor(private readonly h: QuestHost) {
    this.root = document.createElement('div')
    this.root.className = 'oth-quest'
    this.root.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      const t = e.target as HTMLElement
      if (t === this.root || t.closest('.q-x, .q-close')) { e.preventDefault(); this.close(); return }
      const row = t.closest('[data-q]') as HTMLElement | null
      if (row) { e.preventDefault(); this.sel = Number(row.dataset.q); this.render(); return }
      if (t.closest('.q-track')) { e.preventDefault(); this.trackSel() }
    })
    document.body.appendChild(this.root)
    window.addEventListener('keydown', this.onKey, true)
  }

  get isOpen(): boolean { return this.root.classList.contains('on') }

  /** Opened on region `id` (default: the one the current objective is about). */
  open(id?: number): void {
    const now = this.h.now()
    this.sel = id ?? (now.region >= 0 ? now.region : this.firstOpen())
    this.render()
    this.root.classList.add('on')
    document.body.classList.add('oth-quest-open')
    this.h.onOpen()
  }
  toggle(): void { if (this.isOpen) this.close(); else this.open() }
  close(): void {
    if (!this.isOpen) return
    this.root.classList.remove('on')
    document.body.classList.remove('oth-quest-open')
    this.h.onClose()
  }

  private firstOpen(): number {
    const R = this.h.regions
    return R.list.find((r) => !R.unlocked.has(r.id))?.id ?? 0
  }
  private trackSel(): void {
    const R = this.h.regions
    if (this.sel < 0 || R.unlocked.has(this.sel)) return
    this.h.track(this.h.tracked() === this.sel ? null : this.sel)
    this.render()
  }

  /** A region's places (the towers aside): all of them, and how many are found. */
  private placesOf(id: number): { all: number; found: number } {
    const R = this.h.regions
    let all = 0, found = 0
    for (const l of this.h.places()) {
      if (R.ofTower(l.id) || R.of(l.x, l.z).id !== id) continue
      all++
      if (this.h.isFound(l)) found++
    }
    return { all, found }
  }

  private status(id: number): { key: string; label: string } {
    const R = this.h.regions, s = this.h.survey.state(id)
    if (R.unlocked.has(id)) return { key: 'done', label: 'Surveyed' }
    if (s.done) return { key: 'ready', label: 'Ready to climb' }
    if (s.found.length > 0 || s.explored > 0.02) return { key: 'on', label: 'In progress' }
    return { key: 'fog', label: 'Under fog' }
  }

  private render(): void {
    const H = this.h, R = H.regions, now = H.now(), tracked = H.tracked()
    const list = R.list.map((r) => {
      const st = this.status(r.id), s = H.survey.state(r.id)
      const prog = st.key === 'done' ? `${this.placesOf(r.id).found}/${this.placesOf(r.id).all} places` : `${Math.min(s.found.length, s.need.places)}/${s.need.places} · ${Math.min(100, Math.round(s.explored * 100))}%`
      // (the outland's regions under a heading of their own — 2026-12-02, the whole country locked)
      return `${r.id === 5 ? '<small>Survey the outland</small>' : ''}<button data-q="${r.id}" class="q-row ${st.key}${r.id === this.sel ? ' sel' : ''}"><i>${st.key === 'done' ? '✔' : '♜'}</i><span><b>${esc(r.name)}</b><small>${st.label} · ${prog}</small></span>${r.id === tracked ? '<em title="Tracked">◆</em>' : r.id === now.region ? '<em class="now" title="Now">▶</em>' : ''}</button>`
    }).join('')
    const id = this.sel, r = R.list[id], s = H.survey.state(id), st = this.status(id), P = this.placesOf(id)
    const pct = Math.min(100, Math.round(s.explored * 100)), need = Math.round(s.need.explore * 100)
    const want = Math.max(0, s.need.places - s.found.length)
    const desc = st.key === 'done'
      ? `Surveyed — the fog is gone and ${esc(r.name)} is on your map. ${P.found} of its ${P.all} places found; the rest still pay ◆ when you find them.`
      : st.key === 'ready'
        ? `Your survey notes for ${esc(r.name)} are done. Climb ${esc(s.tower)} — at the top the fog clears and the region goes on your map.`
        : `${esc(r.name)} lies under fog. Survey it: visit ${s.need.places} of its places and explore ${need}% of its land, then climb ${esc(s.tower)} to clear the fog and put the region on your map.`
    const hints = st.key === 'done' ? '' : [...s.found.map((n) => `<li class="got"><i>✔</i>${esc(n)}</li>`), ...s.hints.slice(0, want + 1).map((x) => `<li class="hint"><i>?</i>${esc(x)}</li>`)].join('')
    const step = (done: boolean, label: string, val = '') => `<li class="q-step${done ? ' done' : ''}"><u></u><span>${label}</span>${val ? `<em>${val}</em>` : ''}</li>`
    const steps = [
      step(st.key === 'done' || s.placesDone, 'Visit places', `${Math.min(s.found.length, s.need.places)} / ${s.need.places}`),
      hints ? `<ul class="q-hints">${hints}</ul>` : '',
      step(st.key === 'done' || s.exploreDone, 'Explore the land', `${pct} / ${need}%`),
      st.key === 'done' ? '' : `<div class="q-bar"><i style="width:${Math.min(100, (s.explored / Math.max(0.01, s.need.explore)) * 100).toFixed(0)}%"></i></div>`,
      step(st.key === 'done', `Climb ${esc(s.tower)}`),
    ].join('')
    const isNow = now.region === id
    const trackBtn = st.key === 'done' ? '' : `<button class="q-track${tracked === id ? ' on' : ''}">${tracked === id ? '◆ Tracking — untrack' : 'Track'}</button>`
    this.root.innerHTML = `<div class="q-box">
      <header><b>Quests</b><span>${R.unlocked.size} / ${R.list.length} regions surveyed</span><button class="q-x" title="Close (J / Esc)">✕</button></header>
      <div class="q-body"><nav class="q-list"><small>Survey the valley</small>${list}</nav>
      <section class="q-detail">
        <small>Survey · region ${id + 1} of ${R.list.length}</small>
        <h3>Survey ${esc(r.name)}</h3><span class="q-st ${st.key}">${st.label}</span>
        ${isNow && st.key !== 'done' ? `<div class="q-now"><small>${esc(now.head)}</small><b>${esc(now.text)}</b><span>${esc(now.sub)}</span></div>` : ''}
        <p>${desc}</p>
        <h4>Steps</h4><ul class="q-steps">${steps}</ul>
        <h4>Reward</h4><div class="q-reward"><b>${H.reward} ◆</b> · the fog cleared · ${P.all} places on your map</div>
      </section></div>
      <footer>${trackBtn}<button class="q-close">Close</button><span class="q-keys"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> track · <kbd>J</kbd> close</span></footer></div>`
  }
}

function esc(s: string): string { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!) }
