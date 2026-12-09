/**
 * THE TOUR — the first game's tutorial (2026-11-29, the user: "like a new website after you make an account — next,
 * next, or skip; and when it asks you to press W, A, S or D, nothing else works until you do it or skip — like Genshin
 * Impact's start").
 *
 * 2026-12-03 (the user: "helpers need to be clear and concise, not just some text in a box — players won't read most
 * of the time"): LEARNED BY DOING, nothing to read —
 *  - a GLANCE first (3.5 s, on its own): the HUD's parts each outlined with a word on it — MAP, QUEST, ◆ MONEY …;
 *    the game's own screen under it, not dimmed;
 *  - then the DO steps, Genshin's prompt low in the middle: the KEYS big (lit while held, a bar filling for a hold),
 *    ONE word for what they do, a hint of three words at most — and ONLY those keys reach the game (`gate`, asked
 *    before anything else: main.ts) till it's done; on a phone the pad it's about is the one hole in the cover. Esc
 *    still pauses (the browser keeps it); a key let go always goes through;
 *  - the last: FOLLOW ♜ over the quest, gone by itself.
 * Dots say how far along; SKIP ✕ ends it, any time. Kept once played or skipped (`oth.tour`); the pause menu plays it
 * again.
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
  /** what's lit: the first of these on screen (none: nothing) */
  at?: string[]
  /** the ONE word (or two) for what this step teaches */
  word: string
  /** a hint under it — three words at most */
  hint?: string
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
  /** done by itself after this long (s) — and nothing held back meanwhile: the GLANCE, the last word */
  auto?: number
  /** THE GLANCE: these parts of the HUD outlined, each with its word */
  tags?: [sel: string[], word: string][]
}

const SEEN = 'oth.tour'

export class Tour {
  private readonly cover: HTMLDivElement
  private readonly blocks: HTMLDivElement[] = []
  private readonly ring: HTMLDivElement
  private readonly card: HTMLDivElement
  /** (the glance's outlines and words) */
  private readonly tagEls: HTMLDivElement[] = []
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
      e.preventDefault()
      if (t.closest('.tr-skip')) this.end(false)
      // (the glance, the last word: a tap on the card moves on)
      else if (this.steps[this.i]?.auto) this.next()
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
  /** (the harness) the step on now: its word, and how many there are */
  get step(): { i: number; n: number; word: string; auto: boolean } | null {
    const s = this.steps[this.i]
    return s ? { i: this.i, n: this.steps.length, word: s.word, auto: !!s.auto } : null
  }

  start(): void {
    // (ONCE A PLAYER — 2026-12-09, the user: "keep a mark of the player's first game, so the initial helper only shows
    //  once per player, in solo or even in co-op"): kept as seen the moment it starts, not only played through or
    //  skipped — a game left halfway never brings it back; a NEW GAME does (since that night — save.ts). The pause menu's
    //  TUTORIAL plays it again any time.
    try { localStorage.setItem(SEEN, 'done') } catch { /* (not kept) */ }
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
    // (the glance, the last word: Enter / Space move on; anything else goes to the game — nothing's taught yet)
    if (s.auto) {
      if (!e.repeat && ['Enter', 'NumpadEnter', 'Space'].includes(e.code)) { this.next(); return false }
      return true
    }
    if (s.keys?.includes(e.code)) { this.held.add(e.code); this.hit.add(e.code); return true }
    if (!e.repeat && s.keys) this.nudge()
    return false
  }

  /** Each frame (main.ts): a DO step's progress; the light kept on what it's about (the HUD moves). */
  update(dt: number): void {
    if (!this.isOpen) return
    if ((this.placeT -= dt) <= 0) { this.placeT = 0.25; this.place() }
    const s = this.steps[this.i]
    if (this.h.paused()) return
    let done = false
    if (s.auto) { this.acc += dt; done = this.acc >= s.auto }
    else if (s.hold) { if (s.hold[0].some((k) => this.held.has(k))) this.acc += dt; done = this.acc >= s.hold[1] }
    else if (s.all) done = s.all.every((k) => this.hit.has(k))
    else if (s.any) done = s.any.some((k) => this.hit.has(k))
    else if (s.until) done = s.until(this.h)
    if (done) { this.next(); return }
    for (const c of this.card.querySelectorAll<HTMLElement>('.tr-caps kbd')) { const k = c.dataset.k ?? ''; c.classList.toggle('on', this.held.has(k) || (!!s.all && this.hit.has(k))) }
    const bar = this.card.querySelector('.tr-bar i') as HTMLElement | null
    if (bar) bar.style.width = `${Math.min(100, (this.acc / (s.auto ?? s.hold?.[1] ?? 1)) * 100).toFixed(0)}%`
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
    for (const t of this.tagEls) t.style.display = 'none'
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
    const s = this.steps[this.i], doing = !!(s.keys || s.pads)
    const caps = (s.caps ?? []).map((c) => { const [k, label] = c.split('|'); return `<kbd data-k="${k}">${label ?? k}</kbd>` }).join('')
    // (the steps are ours, written here — no player's text goes into this markup)
    const dots = this.steps.map((_, k) => `<i${k < this.i ? ' class="done"' : k === this.i ? ' class="on"' : ''}></i>`).join('')
    this.card.className = `tr-card${doing ? ' do' : ''}${s.auto ? ' auto' : ''}${s.tags ? ' glance' : ''}`
    this.card.innerHTML = `${caps ? `<div class="tr-caps">${caps}</div>` : ''}<b>${s.word}</b>${s.hint ? `<p>${s.hint}</p>` : ''}${s.hold || s.auto ? '<div class="tr-bar"><i></i></div>' : ''}<div class="tr-foot"><span class="tr-dots">${dots}</span><button class="tr-skip">Skip ✕</button></div>`
    // THE GLANCE's outlines (made once, as many as it needs)
    const tags = s.tags ?? []
    while (this.tagEls.length < tags.length) { const t = document.createElement('div'); t.className = 'tr-tag'; t.appendChild(document.createElement('b')); this.cover.appendChild(t); this.tagEls.push(t) }
    this.tagEls.forEach((t, k) => { (t.firstChild as HTMLElement).textContent = tags[k]?.[1] ?? '' })
  }

  /** The light on the step's part of the screen, the cover around it, the card beside it; the glance's outlines. */
  private place(): void {
    const s = this.steps[this.i]
    if (!s) return
    const W = innerWidth, H = innerHeight, pad = 6
    // the glance: each part found outlined, its word on its inner edge (the parts not on this screen left out)
    const tags = s.tags ?? []
    this.tagEls.forEach((t, k) => {
      const e = tags[k] ? this.find(tags[k][0]) : null
      if (!e) { t.style.display = 'none'; return }
      const b = e.getBoundingClientRect()
      t.style.cssText = `display:block;left:${b.left - 3}px;top:${b.top - 3}px;width:${b.width + 6}px;height:${b.height + 6}px`
      t.classList.toggle('low', b.top > H / 2)
    })
    const el = s.at ? this.find(s.at) : null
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
    // the cover: four blocks round the lit part, lightly dimmed — the ring over the part takes its clicks too, except
    // on a phone's DO step (its pads pressed through it); nothing lit: the game's screen as it is (a DO step's keys
    // held back all the same — the gate; a phone's whole screen covered but its pads)
    const bl = this.blocks, doing = !!(s.keys || s.pads)
    const set = (e: HTMLDivElement, l: number, t: number, w: number, hh: number) => { e.style.cssText = `left:${l}px;top:${t}px;width:${Math.max(0, w)}px;height:${Math.max(0, hh)}px` }
    if (r) {
      set(bl[0], 0, 0, W, r.t); set(bl[1], 0, r.b, W, H - r.b)
      set(bl[2], 0, r.t, r.l, r.b - r.t); set(bl[3], r.r, r.t, W - r.r, r.b - r.t)
    } else for (const e of bl) set(e, 0, 0, 0, 0)
    this.ring.style.cssText = r ? `display:block;left:${r.l}px;top:${r.t}px;width:${r.r - r.l}px;height:${r.b - r.t}px;pointer-events:${s.pads ? 'none' : 'auto'}` : 'display:none'
    this.cover.classList.remove('dim')
    this.cover.classList.toggle('half', doing && !!r)
    // the card: low in the middle (Genshin's prompt) — above the phone's pads, out of the map's middle when it's open;
    // beside the part it lights when low would cover it
    const cw = this.card.offsetWidth || 240, ch = this.card.offsetHeight || 120
    let x = (W - cw) / 2, y = H - ch - (this.h.touch ? Math.max(70, H * 0.3) : 40)
    if (!r && doing && this.h.mapOpen()) { x = W - cw - 12; y = H - ch - 60 }
    // (a phone's pad: the prompt just over it, pointing at what to press — not over the car in the middle)
    else if (r && s.pads && r.t > H / 2) {
      y = Math.max(8, r.t - ch - 10); x = Math.max(8, Math.min(W - cw - 8, (r.l + r.r) / 2 - cw / 2))
      // (not over GET OUT, above the right-hand pads: beside it instead)
      const d = document.querySelector('.oth-door')?.getBoundingClientRect()
      if (d && d.width && x < d.right && x + cw > d.left && y < d.bottom && y + ch > d.top) x = Math.max(8, d.left - cw - 8)
    }
    else if (r && y < r.b && y + ch > r.t) {
      const below = r.b + 12, above = r.t - 12 - ch
      y = below + ch <= H - 8 ? below : above >= 8 ? above : y
      if (y < r.b && y + ch > r.t) x = r.r + 12 + cw <= W - 8 ? r.r + 12 : Math.max(8, r.l - 12 - cw)
    }
    this.card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }
}

// ---- THE STEPS
const RADAR = ['.oth-radar', '.oth-radar-tab'], COMPASS = ['.oth-compass'], QUEST = ['.oth-obj.on'], COINS = ['.oth-coins'], SPEED = ['#drive .spd']
const DRIVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD']
const GLANCE = (touch: boolean): Step => ({ word: 'Your screen', auto: 3.5, tags: [[RADAR, 'Map'], [COMPASS, 'Heading'], [QUEST, 'Quest'], [COINS, '◆ Money'], [SPEED, 'Speed'], ...(touch ? [[['.oth-menubtn'], 'Menu'] as [string[], string]] : [])] })
const FOLLOW: Step = { at: QUEST, word: 'Follow ♜', hint: 'to the first tower', auto: 3 }

const DESK: Step[] = [
  GLANCE(false),
  { word: 'Drive', hint: 'mouse: look around', keys: ['KeyW'], caps: ['KeyW|W'], hold: [['KeyW'], 1.0] },
  { word: 'Steer', keys: ['KeyW', 'KeyA', 'KeyD'], caps: ['KeyA|A', 'KeyD|D'], all: ['KeyA', 'KeyD'] },
  { word: 'Brake · reverse', keys: DRIVE, caps: ['KeyS|S'], hold: [['KeyS'], 0.6] },
  { at: RADAR, word: 'Map', keys: ['Tab'], caps: ['Tab|Tab'], until: (h) => h.mapOpen() },
  { word: 'Close map', keys: ['Tab'], caps: ['Tab|Tab'], until: (h) => !h.mapOpen() },
  { at: QUEST, word: 'Quests', keys: ['KeyJ'], caps: ['KeyJ|J'], until: (h) => h.questOpen() },
  { word: 'Close', hint: 'Track one to head there', keys: ['KeyJ', 'ArrowUp', 'ArrowDown', 'Enter'], caps: ['KeyJ|J'], until: (h) => !h.questOpen() },
  FOLLOW,
]
const TOUCH: Step[] = [
  GLANCE(true),
  { at: ['.oth-touch [data-k="gas"]'], word: 'Hold gas', hint: 'drag: look around', pads: ['gas'], hold: [['pad:gas'], 1.0] },
  { at: ['.oth-touch [data-k="left"]'], word: 'Steer ◀ ▶', pads: ['left', 'right'], all: ['pad:left', 'pad:right'] },
  { at: ['.oth-touch [data-k="brake"]'], word: 'Brake · reverse', pads: ['brake'], hold: [['pad:brake'], 0.6] },
  { at: QUEST, word: 'Tap: quests', pads: ['quest'], until: (h) => h.questOpen() },
  { at: ['.oth-quest .q-close'], word: 'Close', hint: 'Track one to head there', pads: ['close'], until: (h) => !h.questOpen() },
  FOLLOW,
]
