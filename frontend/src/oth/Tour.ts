import { store } from '../store'
/**
 * THE FIRST GAME's HELPER (2026-12-09 — the user, with a capture of a calm opening for reference: "make the helper like
 * that, and the quest like that — simple and elegant; we are complicating everything"). Before it (2026-11-29 / 12-03):
 * a cover over the screen, every key held back but the one taught, the HUD outlined — all gone. Now, as there:
 *
 *  - ONE VOICE: Hank (the valley's garages are his — Hank's Garage, Hank's Repairs) on the radio — a line at a time in
 *    a small card high in the middle, under the compass: his face, his name, the words typed out; a click on it moves on;
 *  - a CHECKLIST on the left, under the quest line: what to do, each with its key — ticked as it's DONE (the camera
 *    turned each way and zoomed, W held, A and D, S; the map opened and closed). Nothing is held back: the game plays
 *    as ever all along — the list only watches;
 *  - THE QUEST in his words: the first tower to climb — then the quest line under the minimap takes it on; and as the
 *    first-game tips move on (Objectives.ts — at the tower's region, its notes done, its fog lifted) he says what's
 *    next (`say`).
 *
 * Kept as seen once it starts (`oth.tour` — a NEW GAME erases it, save.ts); the pause menu plays it again, or skips it.
 */
export interface TourHost {
  touch: boolean
  mapOpen(): boolean
  paused(): boolean
  /** something holds the screen (the garage, a scene, a menu): the card waits, hidden */
  busy(): boolean
  /** the player's own turns of the camera so far (ChaseCam.moved) */
  moved(): { left: number; right: number; up: number; down: number; zin: number; zout: number }
  /** the car's speed, m/s (a gamepad's drive ticks DRIVE by it) */
  speed(): number
  /** the first tower the quest is for (its name) */
  tower(): string
  /** the quest line: shown fresh (its detail out again) */
  quest(): void
  /** a sound: a box ticked, Hank's radio */
  sound(s: 'tick' | 'radio'): void
  /** the helper ended: played through (true) or skipped */
  onEnd(completed: boolean): void
}

/** A thing to do: its key(s) and words; done when `done` says so (from where it was when the list came up). */
interface Item { caps: string[]; label: string; done: (w: Watch) => boolean }
/** What the lists watch: the camera's turns since the list came up, the keys and pads held and pressed. */
interface Watch {
  m: { left: number; right: number; up: number; down: number; zin: number; zout: number }
  held: (k: string) => number
  hit: (k: string) => boolean
  speed: number
  map: boolean
  mapWas: boolean
}
/** A beat of the script: a line said, a list put up (the next beat waits for it), and Hank's nudge if it's slow. */
interface Beat { say: string; list?: Item[]; nudge?: string; quest?: boolean }

const SEEN = 'oth.tour'
/** Hank's face: drawn here (a cap, a grey beard — the palette's amber) — no image to load. */
const FACE = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="#2a241d"/><path d="M5 48c2-9 10-13 19-13s17 4 19 13z" fill="#3a5878"/><path d="M20 29h8v8h-8z" fill="#a8774f"/><ellipse cx="24" cy="23.5" rx="9.6" ry="11" fill="#c8946a"/><path d="M14.5 23.5c.3 9.5 4.6 13.6 9.5 13.6s9.2-4.1 9.5-13.6c-2.3 4.1-5.6 5.7-9.5 5.7s-7.2-1.6-9.5-5.7z" fill="#a7a197"/><path d="M19.3 27.6c1.6-1.5 3.6-1.2 4.7-.5 1.1-.7 3.1-1 4.7.5-1.6 1.2-3.6 1-4.7.6-1.1.4-3.1.6-4.7-.6z" fill="#7f7a71"/><circle cx="20.4" cy="22.2" r="1.15" fill="#2a1d14"/><circle cx="27.6" cy="22.2" r="1.15" fill="#2a1d14"/><path d="M18.3 19.7h4.3M25.4 19.7h4.3" stroke="#6f6a62" stroke-width="1.4" stroke-linecap="round"/><path d="M13.6 18.6C13.6 10 18.4 6.6 24 6.6s10.4 3.4 10.4 12z" fill="#f2a93b"/><path d="M12 18.2h24l-1.4 2.6H13.4z" fill="#b87a1c"/><circle cx="24" cy="12" r="1.6" fill="#b87a1c"/></svg>'

export class Tour {
  private readonly card: HTMLDivElement
  private readonly text: HTMLElement
  private readonly listEl: HTMLDivElement
  private beats: Beat[] = []
  private i = -1
  private open = false
  // the line on the card: what it says, how much of it is out, how long it has stood
  private line = ''
  private shown = 0
  private stood = 0
  private queue: string[] = []
  private saying = false
  // the list up, its items' state, the watch's start, how long it has waited
  private list: Item[] | null = null
  private ticked: boolean[] = []
  private listT = 0
  private nudged = false
  private listDone = -1
  private base = { left: 0, right: 0, up: 0, down: 0, zin: 0, zout: 0 }
  private readonly heldT = new Map<string, number>()
  private readonly down = new Set<string>()
  private readonly hits = new Set<string>()
  private mapWas = false
  private placeT = 0

  constructor(private readonly h: TourHost) {
    this.card = document.createElement('div')
    this.card.className = 'oth-hank'
    this.card.innerHTML = `<i>${FACE}</i><div><small>Hank · on the radio</small><p></p></div>`
    this.text = this.card.querySelector('p')!
    this.card.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.hurry() })
    this.listEl = document.createElement('div')
    this.listEl.className = 'oth-todo'
    // (a phone's pads: what the drive list watches — pressed through, never taken)
    const padOf = (e: Event) => ((e.target as HTMLElement | null)?.closest?.('[data-k]') as HTMLElement | null)?.dataset.k
    document.addEventListener('pointerdown', (e) => { const k = padOf(e); if (k) { this.down.add('pad:' + k); this.hits.add('pad:' + k) } }, true)
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) document.addEventListener(t, (e) => { const k = padOf(e); if (k) this.down.delete('pad:' + k) }, true)
    document.body.append(this.card, this.listEl)
  }

  get isOpen(): boolean { return this.open }
  static get due(): boolean { try { return store.getItem(SEEN) !== 'done' } catch { return false } }
  /** (the harness) the beat on now, how many; what the card says; the list's items and which are ticked */
  get step(): { i: number; n: number; say: string; list: { label: string; done: boolean }[] } | null {
    if (!this.open) return null
    return { i: this.i, n: this.beats.length, say: this.line, list: (this.list ?? []).map((it, k) => ({ label: it.label, done: this.ticked[k] })) }
  }

  start(): void {
    // (kept as seen the moment it starts — a game left halfway never brings it back; a NEW GAME does — save.ts)
    try { store.setItem(SEEN, 'done') } catch { /* (not kept) */ }
    this.beats = script(this.h.touch, this.h.tower())
    this.i = -1
    this.open = true
    this.queue = []
    document.body.classList.add('oth-guide')
    this.next()
  }

  /** Skipped (the pause menu): the card and the list away, the quest line left to it. */
  skip(): void { this.end(false) }

  /** HANK SAYS a line (the tips as they move on — main.ts): after what he's saying now. */
  say(line: string): void {
    if (this.saying || this.queue.length) this.queue.push(line)
    else this.speak(line)
  }

  /** Every key, first (main.ts): watched, never held back. */
  gate(e: KeyboardEvent): boolean {
    if (e.type === 'keyup') { this.down.delete(e.code); return true }
    if (!e.repeat) { this.down.add(e.code); this.hits.add(e.code) }
    // (Enter moves Hank on, as a click on his card)
    if (this.saying && !e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter') && !this.h.paused()) this.hurry()
    return true
  }

  /** Each frame (main.ts). */
  update(dt: number): void {
    const away = this.h.paused() || this.h.busy()
    this.card.classList.toggle('away', away)
    this.listEl.classList.toggle('away', this.h.paused() || this.h.busy())
    if (away) return
    const side = this.h.mapOpen()
    if ((this.placeT -= dt) <= 0 || side !== this.card.classList.contains('side')) { this.placeT = 0.5; this.place() }
    for (const k of this.down) this.heldT.set(k, (this.heldT.get(k) ?? 0) + dt)
    // THE CARD: the line typed out (40 a second), stood long enough to read, then away — the next in the queue
    if (this.saying) {
      if (this.shown < this.line.length) {
        this.shown = Math.min(this.line.length, this.shown + dt * 40)
        this.text.textContent = this.line.slice(0, Math.floor(this.shown))
      } else if ((this.stood += dt) > Math.max(2.6, 1.2 + this.line.length * 0.05)) {
        this.saying = false
        this.card.classList.remove('on')
        if (this.queue.length) this.speak(this.queue.shift()!)
      }
    }
    if (!this.open) return
    // THE LIST: ticked as it's done; once all are, it goes (0.9 s on) and the script moves on
    if (this.list) {
      this.listT += dt
      const w = this.watch()
      this.list.forEach((it, k) => {
        if (this.ticked[k] || !it.done(w)) return
        this.ticked[k] = true
        this.listEl.children[k]?.classList.add('done')
        this.h.sound('tick')
      })
      this.mapWas = this.mapWas || w.map
      if (this.listDone < 0 && this.ticked.every(Boolean)) this.listDone = 0
      if (this.listDone >= 0 && (this.listDone += dt) > 0.9) { this.hideList(); this.next(); return }
      // (slow: Hank says how, once)
      const b = this.beats[this.i]
      if (b?.nudge && !this.nudged && this.listT > 22 && !this.saying) { this.nudged = true; this.speak(b.nudge) }
      return
    }
    // a beat with no list: on once its line is said
    if (!this.saying && !this.queue.length) this.next()
  }

  private next(): void {
    this.i++
    if (this.i >= this.beats.length) { this.end(true); return }
    const b = this.beats[this.i]
    this.speak(b.say)
    if (b.quest) this.h.quest()
    if (b.list) this.showList(b.list)
  }

  private end(completed: boolean): void {
    if (!this.open) return
    this.open = false
    this.hideList()
    if (!completed) { this.queue = []; this.saying = false; this.card.classList.remove('on') }
    document.body.classList.remove('oth-guide')
    try { store.setItem(SEEN, 'done') } catch { /* (not kept) */ }
    this.h.onEnd(completed)
  }

  private speak(line: string): void {
    this.line = line
    this.shown = 0
    this.stood = 0
    this.saying = true
    this.text.textContent = ''
    this.card.classList.remove('on'); void this.card.offsetWidth; this.card.classList.add('on')
    this.h.sound('radio')
  }
  /** a click on the card, Enter: the line out at once — or, out already, on to the next */
  private hurry(): void {
    if (!this.saying) return
    if (this.shown < this.line.length) { this.shown = this.line.length; this.text.textContent = this.line }
    else this.stood = 1e3
  }

  private showList(items: Item[]): void {
    this.list = items
    this.ticked = items.map(() => false)
    this.listT = 0
    this.listDone = -1
    this.nudged = false
    this.base = { ...this.h.moved() }
    this.hits.clear()
    this.heldT.clear()
    this.mapWas = false
    // (the items are ours, written here — no player's text in this markup)
    this.listEl.innerHTML = items.map((it) => `<div class="it"><em></em>${it.caps.map((c) => `<kbd>${c}</kbd>`).join('')}<span>${it.label}</span></div>`).join('')
    this.listEl.classList.remove('on'); void this.listEl.offsetWidth; this.listEl.classList.add('on')
    this.place()
  }
  private hideList(): void {
    this.list = null
    this.listEl.classList.remove('on')
  }

  private watch(): Watch {
    const m = this.h.moved(), b = this.base
    return {
      m: { left: m.left - b.left, right: m.right - b.right, up: m.up - b.up, down: m.down - b.down, zin: m.zin - b.zin, zout: m.zout - b.zout },
      held: (k) => this.heldT.get(k) ?? 0,
      hit: (k) => this.hits.has(k),
      speed: this.h.speed(),
      map: this.h.mapOpen(),
      mapWas: this.mapWas,
    }
  }

  /** The list under the quest line (it moves with the minimap); the card under the compass and its plate. */
  private place(): void {
    let y = 170
    for (const q of ['.oth-obj.on', '.oth-radar', '.oth-radar-tab']) {
      const e = document.querySelector(q) as HTMLElement | null
      if (!e || !e.getClientRects().length) continue
      const r = e.getBoundingClientRect()
      if (r.height > 0 && r.top < innerHeight / 2) y = Math.max(y, r.bottom + 10)
    }
    this.listEl.style.top = `${Math.round(y)}px`
    // (the map open: the card to the free column on the left, under the list — not over the map)
    const side = this.h.mapOpen()
    this.card.classList.toggle('side', side)
    if (side) {
      const r = this.listEl.getBoundingClientRect()
      this.card.style.top = `${Math.round(this.list ? r.bottom + 12 : y)}px`
      return
    }
    let c = 66
    for (const q of ['.oth-compass', '.oth-compass-near']) {
      const e = document.querySelector(q) as HTMLElement | null
      if (!e || !e.getClientRects().length) continue
      const r = e.getBoundingClientRect()
      if (r.height > 0 && r.top < innerHeight / 3) c = Math.max(c, r.bottom + 10)
    }
    // (a small screen — CrazyGames' 800×450: the card, centred, would lie over the quest line's right end — under it then)
    const o = document.querySelector('.oth-obj.on') as HTMLElement | null
    if (o?.getClientRects().length) {
      const r = o.getBoundingClientRect(), w = this.card.offsetWidth || 420, h = this.card.offsetHeight || 64
      const left = innerWidth / 2 - w / 2
      if (r.height > 0 && r.right > left && r.top < c + h && r.bottom > c && r.top < innerHeight / 2) c = Math.max(c, r.bottom + 8)
    }
    this.card.style.top = `${Math.round(c)}px`
  }
}

// ---- THE SCRIPT: Hank's words, the lists (a phone's are its pads and fingers)
function script(touch: boolean, tower: string): Beat[] {
  const PX = 90
  const look: Item[] = touch
    ? [
      { caps: ['Drag ◀'], label: 'Look left', done: (w) => w.m.left > PX },
      { caps: ['Drag ▶'], label: 'Look right', done: (w) => w.m.right > PX },
      { caps: ['Drag ▲'], label: 'Look up', done: (w) => w.m.up > PX * 0.6 },
      { caps: ['Drag ▼'], label: 'Look down', done: (w) => w.m.down > PX * 0.6 },
      { caps: ['Pinch'], label: 'Zoom in', done: (w) => w.m.zin > 0 },
      { caps: ['Pinch'], label: 'Zoom out', done: (w) => w.m.zout > 0 },
    ]
    : [
      { caps: ['Mouse ◀'], label: 'Look left', done: (w) => w.m.left > PX },
      { caps: ['Mouse ▶'], label: 'Look right', done: (w) => w.m.right > PX },
      { caps: ['Mouse ▲'], label: 'Look up', done: (w) => w.m.up > PX * 0.6 },
      { caps: ['Mouse ▼'], label: 'Look down', done: (w) => w.m.down > PX * 0.6 },
      { caps: ['Wheel'], label: 'Zoom in', done: (w) => w.m.zin > 0 },
      { caps: ['Wheel'], label: 'Zoom out', done: (w) => w.m.zout > 0 },
    ]
  const drive: Item[] = touch
    ? [
      { caps: ['Gas'], label: 'Hold to drive', done: (w) => w.held('pad:gas') > 1 || w.speed > 5 },
      { caps: ['◀', '▶'], label: 'Steer', done: (w) => w.hit('pad:left') && w.hit('pad:right') },
      { caps: ['Brake'], label: 'Brake · reverse', done: (w) => w.held('pad:brake') > 0.5 },
    ]
    : [
      { caps: ['W'], label: 'Drive', done: (w) => w.held('KeyW') > 1 || w.held('ArrowUp') > 1 || w.speed > 5 },
      { caps: ['A', 'D'], label: 'Steer', done: (w) => (w.hit('KeyA') || w.hit('ArrowLeft')) && (w.hit('KeyD') || w.hit('ArrowRight')) },
      { caps: ['S'], label: 'Brake · reverse', done: (w) => w.held('KeyS') > 0.5 || w.held('ArrowDown') > 0.5 },
    ]
  const map: Item[] = [
    { caps: [touch ? 'Tap the minimap' : 'M'], label: 'Open the map', done: (w) => w.map || w.mapWas },
    { caps: [touch ? '✕' : 'M'], label: 'Close it', done: (w) => w.mapWas && !w.map },
  ]
  // (SHORT — 2026-12-10, the user: "shorten Hank's speech": four lines, not eight; no looking-about list — the camera
  //  is learnt by using it; the first line points at the starter crates' circles down the hill — Crates.starter)
  void look
  return [
    // (the first crate is straight ahead of the car — out of the first view's frame, in the chase camera's once you drive)
    { say: touch ? "Morning, I'm Hank. Drive ahead into the yellow circle — tap OPEN for the crate." : "Morning, I'm Hank. Drive ahead into the yellow circle — E opens the crate.", list: drive, nudge: touch ? 'Hold GAS to get her rolling — the arrows steer.' : 'Hold W to get her rolling — A and D steer.' },
    { say: 'Circles mark crates and places. Find places and they go in your notes.' },
    { say: `Climb ${tower} to lift the fog. It's on your map.`, list: map, nudge: touch ? 'Tap the minimap — top left.' : 'M opens the map.' },
    { say: "Follow the marker. I'll be on the radio.", quest: true },
  ]
}
