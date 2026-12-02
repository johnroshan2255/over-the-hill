/**
 * THE TOUR — the first game's tutorial (2026-11-29, the user: "instead of how-to-play at the start: like a new website
 * after you make an account — this menu is for this, next, next, or skip; and when it asks you to press W, A, S or D,
 * nothing else works until you do it or skip — like Genshin Impact's start").
 *
 * Two kinds of step:
 *  - SHOW: one part of the screen lit (the rest dimmed, nothing under it clickable) and what it's for — NEXT (Enter,
 *    Space, a click) or SKIP TUTORIAL;
 *  - DO: Genshin's prompt — the keys to press (lit while held, a bar filling for a hold) — and ONLY those keys reach
 *    the game (`gate`, asked before anything else: main.ts) until it's done; on a phone the pad it's about is the one
 *    hole in the cover. Esc still pauses (the browser keeps it); a key let go always goes through.
 * Kept once played or skipped (`oth.tour`); the pause menu plays it again.
 */
export interface TourHost {
  touch: boolean
  mapOpen(): boolean
  questOpen(): boolean
  paused(): boolean
  /** the tour ended: played through (true) or skipped */
  onEnd(completed: boolean): void
}

interface Step {
  /** what's lit: the first of these on screen (none: nothing — the middle of the screen) */
  at?: string[]
  title: string
  text: string
  /** DO: the keys that reach the game (the rest held back) — or, on a phone, the pads that matter (data-k) */
  keys?: string[]
  pads?: string[]
  /** the keys shown as caps: "code|label" */
  caps?: string[]
  /** done: any of these held this long (s) */
  hold?: [string[], number]
  /** done: each of these pressed once */
  all?: string[]
  /** done: any of these pressed */
  any?: string[]
  /** done: the game says so (the map open, the quests closed …) */
  until?: (h: TourHost) => boolean
}

const SEEN = 'oth.tour'

export class Tour {
  private readonly cover: HTMLDivElement
  private readonly blocks: HTMLDivElement[] = []
  private readonly ring: HTMLDivElement
  private readonly card: HTMLDivElement
  private steps: Step[] = []
  private i = -1
  private readonly held = new Set<string>()
  private readonly hit = new Set<string>()
  private acc = 0
  private placeT = 0

  constructor(private readonly h: TourHost) {
    this.cover = document.createElement('div')
    this.cover.className = 'oth-tour'
    for (let k = 0; k < 4; k++) { const b = document.createElement('div'); b.className = 'tr-block'; this.cover.appendChild(b); this.blocks.push(b) }
    this.ring = document.createElement('div')
    this.ring.className = 'tr-ring'
    this.card = document.createElement('div')
    this.card.className = 'tr-card'
    this.cover.append(this.ring, this.card)
    this.ring.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.nudge() })
    // (the cover takes every click but the card's — and, on a phone's DO step, the hole's)
    for (const b of this.blocks) b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.nudge() })
    this.card.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      const t = e.target as HTMLElement
      if (t.closest('.tr-next')) { e.preventDefault(); this.next() }
      else if (t.closest('.tr-skip')) { e.preventDefault(); this.end(false) }
    })
    // (a phone's pads pressed through the hole: what a DO step watches)
    const padOf = (e: Event) => ((e.target as HTMLElement | null)?.closest?.('[data-k]') as HTMLElement | null)?.dataset.k
    document.addEventListener('pointerdown', (e) => { const k = padOf(e); if (k && this.isOpen) { this.held.add('pad:' + k); this.hit.add('pad:' + k) } }, true)
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) document.addEventListener(t, (e) => { const k = padOf(e); if (k) this.held.delete('pad:' + k) }, true)
    addEventListener('resize', () => { if (this.isOpen) this.place() })
    document.body.appendChild(this.cover)
  }

  get isOpen(): boolean { return this.i >= 0 }
  static get due(): boolean { try { return localStorage.getItem(SEEN) !== 'done' } catch { return false } }

  start(): void {
    this.steps = this.h.touch ? TOUCH : DESK
    this.i = -1
    this.held.clear()
    document.body.classList.add('oth-touring')
    this.cover.classList.add('on')
    this.next()
  }

  /** THE GATE (main.ts asks it first, for every key): false — the key never reaches the game. */
  gate(e: KeyboardEvent): boolean {
    if (!this.isOpen) return true
    if (e.type === 'keyup') { this.held.delete(e.code); return true }
    if (this.h.paused() || e.code === 'Escape') return true
    const s = this.steps[this.i]
    if (!s.keys) {
      if (!e.repeat && ['Enter', 'NumpadEnter', 'Space'].includes(e.code)) this.next()
      else if (!e.repeat && !s.pads) this.nudge()
      return false
    }
    if (s.keys.includes(e.code)) { this.held.add(e.code); this.hit.add(e.code); return true }
    if (!e.repeat) this.nudge()
    return false
  }

  /** Each frame (main.ts): a DO step's progress; the light kept on what it's about (the HUD moves). */
  update(dt: number): void {
    if (!this.isOpen) return
    if ((this.placeT -= dt) <= 0) { this.placeT = 0.25; this.place() }
    const s = this.steps[this.i]
    if (this.h.paused()) return
    let done = false
    if (s.hold) { if (s.hold[0].some((k) => this.held.has(k))) this.acc += dt; done = this.acc >= s.hold[1] }
    else if (s.all) done = s.all.every((k) => this.hit.has(k))
    else if (s.any) done = s.any.some((k) => this.hit.has(k))
    else if (s.until) done = s.until(this.h)
    if (done) { this.next(); return }
    for (const c of this.card.querySelectorAll<HTMLElement>('.tr-caps kbd')) { const k = c.dataset.k ?? ''; c.classList.toggle('on', this.held.has(k) || (!!s.all && this.hit.has(k))) }
    if (s.hold) { const bar = this.card.querySelector('.tr-bar i') as HTMLElement | null; if (bar) bar.style.width = `${Math.min(100, (this.acc / s.hold[1]) * 100).toFixed(0)}%` }
  }

  private next(): void {
    this.i++
    this.acc = 0
    this.hit.clear()
    if (this.i >= this.steps.length) { this.end(true); return }
    const s = this.steps[this.i]
    // (a step about something not on screen now — tucked away, not on this device: passed over)
    if (s.at && !this.find(s.at) && (!s.keys || s.pads)) { this.next(); return }
    this.render()
    this.place()
  }

  private end(completed: boolean): void {
    if (!this.isOpen) return
    this.i = -1
    this.held.clear()
    this.cover.classList.remove('on')
    document.body.classList.remove('oth-touring')
    try { localStorage.setItem(SEEN, 'done') } catch { /* (not kept) */ }
    this.h.onEnd(completed)
  }

  /** "not that one": the card shakes */
  private nudge(): void { this.card.classList.remove('shake'); void this.card.offsetWidth; this.card.classList.add('shake') }

  private find(sel: string[]): HTMLElement | null {
    for (const q of sel) {
      const e = document.querySelector(q) as HTMLElement | null
      if (e && e.getClientRects().length) { const r = e.getBoundingClientRect(); if (r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight) return e }
    }
    return null
  }

  private render(): void {
    const s = this.steps[this.i], n = this.steps.length, doing = !!(s.keys || s.pads)
    const caps = (s.caps ?? []).map((c) => { const [k, label] = c.split('|'); return `<kbd data-k="${k}">${label ?? k}</kbd>` }).join('')
    this.card.className = `tr-card${doing ? ' do' : ''}`
    this.card.innerHTML = `<small>Tutorial · ${this.i + 1} / ${n}</small><b>${s.title}</b><p>${s.text}</p>${caps ? `<div class="tr-caps">${caps}</div>` : ''}${s.hold ? '<div class="tr-bar"><i></i></div>' : ''}
      <div class="tr-btns"><button class="tr-skip">Skip tutorial</button>${doing ? '' : `<button class="tr-next">${this.i === n - 1 ? 'Start exploring' : 'Next'}${this.h.touch ? '' : ' <kbd>Enter</kbd>'}</button>`}</div>`
  }

  /** The light on the step's part of the screen, the cover around it, the card beside it. */
  private place(): void {
    const s = this.steps[this.i]
    if (!s) return
    const el = s.at ? this.find(s.at) : null
    const W = innerWidth, H = innerHeight, pad = 6
    let r: { l: number; t: number; r: number; b: number } | null = null
    if (el) {
      const b = el.getBoundingClientRect()
      r = { l: Math.max(0, b.left - pad), t: Math.max(0, b.top - pad), r: Math.min(W, b.right + pad), b: Math.min(H, b.bottom + pad) }
      // (a phone's steering: both pads lit together)
      if (s.pads?.includes('right')) {
        const o = document.querySelector('.oth-touch [data-k="right"]')?.getBoundingClientRect()
        if (o) { r.l = Math.min(r.l, o.left - pad); r.r = Math.min(W, Math.max(r.r, o.right + pad)); r.t = Math.min(r.t, o.top - pad); r.b = Math.max(r.b, o.bottom + pad) }
      }
    }
    // the cover: four blocks round the lit part, dimmed — the ring over the part takes its clicks too, except on a
    // phone's DO step (its pads pressed through it); nothing lit: one block over all (dimmed for a SHOW step)
    const bl = this.blocks, doing = !!(s.keys || s.pads)
    const set = (e: HTMLDivElement, l: number, t: number, w: number, hh: number) => { e.style.cssText = `left:${l}px;top:${t}px;width:${Math.max(0, w)}px;height:${Math.max(0, hh)}px` }
    if (r) {
      set(bl[0], 0, 0, W, r.t); set(bl[1], 0, r.b, W, H - r.b)
      set(bl[2], 0, r.t, r.l, r.b - r.t); set(bl[3], r.r, r.t, W - r.r, r.b - r.t)
    } else { set(bl[0], 0, 0, W, H); for (const e of bl.slice(1)) set(e, 0, 0, 0, 0) }
    this.ring.style.cssText = r ? `display:block;left:${r.l}px;top:${r.t}px;width:${r.r - r.l}px;height:${r.b - r.t}px;pointer-events:${s.pads ? 'none' : 'auto'}` : 'display:none'
    this.cover.classList.toggle('dim', !doing)
    this.cover.classList.toggle('half', doing && !!r)
    // the card: a DO step's low in the middle (Genshin's prompt) unless it lights something; a SHOW step's beside its part
    const cw = this.card.offsetWidth || 320, ch = this.card.offsetHeight || 160
    let x: number, y: number
    if (!r && doing && this.h.mapOpen()) { x = W - cw - 12; y = H - ch - 60 } // (the map open: out of its middle)
    else if (!r) { x = (W - cw) / 2; y = doing ? H - ch - Math.max(80, H * 0.16) : (H - ch) / 2 }
    else {
      const below = r.b + 12, above = r.t - 12 - ch
      y = below + ch <= H - 8 ? below : above >= 8 ? above : Math.max(8, Math.min(H - ch - 8, (r.t + r.b) / 2 - ch / 2))
      x = Math.max(8, Math.min(W - cw - 8, (r.l + r.r) / 2 - cw / 2))
      // (beside it when above / below would cover it)
      if (y < r.b && y + ch > r.t) x = r.r + 12 + cw <= W - 8 ? r.r + 12 : Math.max(8, r.l - 12 - cw)
    }
    this.card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }
}

// ---- THE STEPS
const show = (at: string[] | undefined, title: string, text: string): Step => ({ at, title, text })
const RADAR = ['.oth-radar', '.oth-radar-tab'], COMPASS = ['.oth-compass'], QUEST = ['.oth-obj.on'], COINS = ['.oth-coins'], SPEED = ['#drive .spd']
const DRIVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD']

const DESK: Step[] = [
  show(undefined, 'Welcome to Beyond the Ridge', 'A valley under fog, and you with a 4×4. A minute to learn the basics — or skip it.'),
  show(RADAR, 'Minimap', 'Where you are (the arrow), the route (purple) and what\'s near. Click it — or press Tab — for the full map.'),
  show(COMPASS, 'Compass', 'Your heading — and the way to your target, with how far it is.'),
  show(QUEST, 'Your quest', 'What to do now. Click it — or press J — for the details: the steps, hints and the reward.'),
  show(COINS, 'Money & repair kits', 'Every place you find pays ◆. Spend it on repairs, repair kits and new cars.'),
  show(SPEED, 'Speedometer', 'Speed, gear and the time of day. A spanner here means the car is damaged.'),
  { title: 'Drive', text: 'Hold <kbd>W</kbd> to drive forward.', keys: ['KeyW'], caps: ['KeyW|W'], hold: [['KeyW'], 1.2] },
  { title: 'Steer', text: 'Press <kbd>A</kbd> and <kbd>D</kbd> to steer left and right.', keys: ['KeyW', 'KeyA', 'KeyD'], caps: ['KeyA|A', 'KeyD|D'], all: ['KeyA', 'KeyD'] },
  { title: 'Brake', text: 'Hold <kbd>S</kbd> to brake — keep holding to reverse.', keys: DRIVE, caps: ['KeyS|S'], hold: [['KeyS'], 0.8] },
  { title: 'The mouse', text: 'In the game the mouse turns the camera. Hold <kbd>Alt</kbd> to show the cursor and click anything on screen; let go to look around again.', keys: [...DRIVE, 'AltLeft', 'AltRight'], caps: ['AltLeft|Alt'], any: ['AltLeft', 'AltRight'] },
  { at: RADAR, title: 'The map', text: 'Press <kbd>Tab</kbd> to open the full map.', keys: ['Tab'], caps: ['Tab|Tab'], until: (h) => h.mapOpen() },
  { title: 'The map', text: 'Press <kbd>Tab</kbd> again to close it.', keys: ['Tab'], caps: ['Tab|Tab'], until: (h) => !h.mapOpen() },
  { at: QUEST, title: 'Quests', text: 'Press <kbd>J</kbd> to open your quests.', keys: ['KeyJ'], caps: ['KeyJ|J'], until: (h) => h.questOpen() },
  { title: 'Quests', text: 'Every region is a quest — its steps, hints and reward. TRACK one to head for it. Press <kbd>J</kbd> to close.', keys: ['KeyJ', 'ArrowUp', 'ArrowDown', 'Enter'], caps: ['KeyJ|J'], until: (h) => !h.questOpen() },
  show(undefined, 'You\'re ready', 'Follow your quest (top left): the ♜ marker and the purple route lead to the first tower. Esc pauses — How to play and this tutorial are in the pause menu.'),
]
const TOUCH: Step[] = [
  show(undefined, 'Welcome to Beyond the Ridge', 'A valley under fog, and you with a 4×4. A minute to learn the basics — or skip it.'),
  show(RADAR, 'Minimap', 'Where you are (the arrow), the route (purple) and what\'s near. Tap it for the full map.'),
  show(COMPASS, 'Compass', 'Your heading — and the way to your target, with how far it is.'),
  show(QUEST, 'Your quest', 'What to do now. Tap it for the details: the steps, hints and the reward.'),
  show(COINS, 'Money & repair kits', 'Every place you find pays ◆. Spend it on repairs, repair kits and new cars.'),
  show(['.oth-menubtn'], 'Menu', 'The map, the winch, repairs, the camera, pause — everything else is here.'),
  { at: ['.oth-touch [data-k="gas"]'], title: 'Drive', text: 'Hold GAS to drive forward.', pads: ['gas'], hold: [['pad:gas'], 1.2] },
  { at: ['.oth-touch [data-k="left"]'], title: 'Steer', text: 'Tap ◀ and ▶ to steer left and right.', pads: ['left', 'right'], all: ['pad:left', 'pad:right'] },
  { at: ['.oth-touch [data-k="brake"]'], title: 'Brake', text: 'Hold BRAKE to slow down — keep holding to reverse.', pads: ['brake'], hold: [['pad:brake'], 0.8] },
  { at: QUEST, title: 'Quests', text: 'Tap your quest to open its details.', pads: ['quest'], until: (h) => h.questOpen() },
  { at: ['.oth-quest .q-close'], title: 'Quests', text: 'Every region is a quest — its steps, hints and reward. TRACK one to head for it. Tap CLOSE.', pads: ['close'], until: (h) => !h.questOpen() },
  show(undefined, 'You\'re ready', 'Follow your quest (top left): the ♜ marker and the purple route lead to the first tower.'),
]
