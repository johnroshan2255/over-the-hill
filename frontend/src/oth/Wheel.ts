/**
 * THE ACTION WHEEL (2026-11-05, the user: "the keys are congested and overlapping … make it like GTA 5, all inside a
 * round thing we can select from"): everything that isn't driving lives in one ring — pause, map, minimap, bike / car,
 * winch, reset, lights, time, weather, sound (and on desktop the free camera). Its round button sits top right beside
 * full screen; Q opens it on a keyboard. The screen keeps only the pads you drive with.
 *
 * Tap the button then a sector, or hold the button and slide onto one and let go (GTA's way); a tap outside or in the
 * middle closes it, so does Esc / Q. The ring is one SVG (sectors as paths) built when it opens: nothing of it runs
 * while it's shut. Square UI elsewhere; the controls round (index.html).
 */
export interface WheelItem {
  id: string
  label: string | (() => string)
  /** (a long label) what its slice says — the whole label shows in the hub as it's pointed at (2026-11-29: with the
   *  repair kit beside the tow, the long labels ran into each other) */
  short?: string | (() => string)
  /** An SVG path in a 24-unit box (stroked). */
  icon: string | (() => string)
  /** The key that does the same (shown in the middle on a keyboard). */
  key?: string
  run: () => void
  /** Shown only when this is true (e.g. the winch only in the car). */
  show?: () => boolean
  /** Lit amber when true (a toggle that's on). */
  on?: () => boolean
}

const NS = 'http://www.w3.org/2000/svg'
const R = 96, r = 44, LIP = 1.25 // (outer / inner radius in the 200-unit box; a release within LIP × R still picks)

export const ICONS = {
  menu: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 3v5.5M12 15.5V21M3 12h5.5M15.5 12H21',
  /** a flag on its pole (BUILD: mark your land) */
  flag: 'M6 21V3 M6 4h11l-2.5 4L17 12H6',
  pause: 'M8 5v14M16 5v14',
  /** a speech bubble (SAY: co-op's quick phrases) */
  say: 'M4 5h16v10H11l-4 4v-4H4z M8 9h8M8 12h5',
  /** a speech bubble with a line being typed (CHAT: typed chat) */
  chat: 'M4 5h16v10H11l-4 4v-4H4z M7.5 10h1M11.5 10h1M15.5 10h1',
  map: 'M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z M9 4v13.5M15 6.5V20',
  radar: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 12l6-5 M12 7.5a4.5 4.5 0 1 0 0.01 0',
  bike: 'M5.5 14a3.5 3.5 0 1 0 0.01 0z M18.5 14a3.5 3.5 0 1 0 0.01 0z M5.5 17.5 9 10h7l2.5 7.5 M9 10l3.5 7.5 M15 6h2.5l-1.5 4',
  car: 'M3 12l2.2-5h13.6L21 12v4.5H3z M3 12h18 M7 16.5v2.5M17 16.5v2.5',
  moto: 'M5 14.5a3 3 0 1 0 0.01 0z M19 14.5a3 3 0 1 0 0.01 0z M5 17.5l4-5h5.5l2-3.5h2.5 M9 12.5 7.5 9h3.5 M14.5 12.5 19 17.5 M11 12.5l2 3h3',
  winch: 'M12 2v9 M12 11a4 4 0 1 0 4 4 M16 15l-2.2-1.6 M8.5 2h7',
  /** the wrecker's wheel lift: its boom, the lift down behind, a wheel in its cradle (Wrecker.ts) */
  lift: 'M3 17V8l5-3h5v12 M13 9h4v8 M13 17h8 M17.5 14.5a2.5 2.5 0 1 0 0.01 0z M6 20a2 2 0 1 0 0.01 0z',
  reset: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5 M4.5 4v5h5',
  /** a spanner (REPAIR) */
  repair: 'M14.5 6.5a4 4 0 0 0 5 5L11 20a2.1 2.1 0 0 1-3-3z M17 4.5l-2.5 2.5 2.5 2.5 2.5-2.5',
  kit: 'M3 9h18v10H3z M8 9V6h8v3 M3 13h18 M10 12v2 M14 12v2',
  chute: 'M3 10a9 6 0 0 1 18 0z M3 10l9 10 M21 10l-9 10 M9 10l3 10 M15 10l-3 10',
  can: 'M6 5h8l4 4v12H6z M8 5V2.5h4V5 M9.5 11.5l5 5 M14.5 11.5l-5 5',
  /** a steering wheel (the AUTOPILOT) */
  pilot: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4z M3.5 11 10 12 M14 12l6.5-1 M12 14v6.8',
  low: 'M12 2.5a2 2 0 1 0 0.01 0z M12 4.5v8.5 M7.5 13h9v8h-9z M10.5 15.5v3.5h3',
  lights: 'M11 5.5c-4.5 0-7 2.8-7 6.5s2.5 6.5 7 6.5h1v-13z M15.5 8h5.5 M15.5 12h5.5 M15.5 16h5.5',
  // (the windscreen's arc, a blade across it from its pivot)
  wipers: 'M2.5 15.5a11 11 0 0 1 19 0 M12 19.5L6.5 8.5 M10.6 19.5h2.8',
  time: 'M12 8a4 4 0 1 0 0.01 0z M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
  weather: 'M7 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.6 1.6A3.4 3.4 0 0 0 7 18.5z',
  sound: 'M4 9v6h4l5 4V5L8 9z M16.5 8.5a5 5 0 0 1 0 7 M19 6a8.5 8.5 0 0 1 0 12',
  mute: 'M4 9v6h4l5 4V5L8 9z M16 9l5 6M21 9l-5 6',
  camera: 'M3 7h12v10H3z M15 10.5 21 7v10l-6-3.5',
  eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z M12 9a3 3 0 1 0 0.01 0z',
  tpp: 'M12 3a2.2 2.2 0 1 0 0.01 0z M9 21l1.5-7-2-1 1-5h5l1 5-2 1 1.5 7 M4 21h16',
  walk: 'M13 4a1.6 1.6 0 1 0 0.01 0z M10 21l2.5-6 2.5 2v4 M8 11l3-3 3 2 2.5 2.5 M11 8l1 5-3 3',
  /** the wheel's two modes: the actions (a cog), the weapons (crossed blades) */
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1',
  fist: 'M7 11V7.5a1.5 1.5 0 0 1 3 0V11 M10 10V6.5a1.5 1.5 0 0 1 3 0V10 M13 10V7.5a1.5 1.5 0 0 1 3 0V11 M16 11V9.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-2-4a1.5 1.5 0 0 1 2.5-1.5',
  pistol: 'M3 7h17v4h-9l-1 2H7l-1 7H3z M11 11v2',
  rifle: 'M2 10h14l1-2h4v3l-3 1h-5l-1 2H9l-1 6H5l1-6-4-1z M12 12l2 5',
  scope: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z M12 2v6M12 16v6M2 12h6M16 12h6',
}

export function iconSvg(d: string, size = 20): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
}

export class ActionWheel {
  readonly button = document.createElement('button')
  private readonly root = document.createElement('div')
  private svg: SVGSVGElement | null = null
  private shown: WheelItem[] = []
  private sel = -1
  private openedAt = 0

  /** THE WHEEL'S TWO MODES (2026-11-19, the user: "two small buttons under the wheel — one is settings, the second is
   *  weapon: click weapon and it shows the collected weapons to choose in the wheel"): the actions, or the weapons you've
   *  found (`weapons` gives them; a sector puts that one in your hands). Keys 1 / 2 while it's open. */
  mode: 'actions' | 'weapons' = 'actions'
  weapons: (() => WheelItem[]) | null = null
  private readonly modeBar = document.createElement('div')

  constructor(private readonly items: WheelItem[], private readonly keyboard: boolean) {
    this.button.className = 'oth-menubtn'
    this.button.title = keyboard ? 'Menu (Q)' : 'Menu'
    this.button.setAttribute('aria-label', 'Menu')
    this.button.innerHTML = iconSvg(ICONS.menu, 22)
    this.button.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation()
      if (this.isOpen) this.close(); else this.open()
    })
    this.root.className = 'oth-wheel'
    this.root.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.pick(e, false) })
    this.root.addEventListener('pointermove', (e) => this.hover(e))
    this.root.addEventListener('pointerup', (e) => { e.stopPropagation(); this.pick(e, true) })
    // (the button's own press, held and slid onto a sector: the release lands on the ring — pointer capture is the
    //  button's, so follow it there too)
    this.button.addEventListener('pointermove', (e) => { if (this.isOpen) this.hover(e) })
    this.button.addEventListener('pointerup', (e) => { if (this.isOpen && performance.now() - this.openedAt > 180) this.pick(e, true) })
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'KeyQ' && !e.repeat && !document.querySelector('.oh-front, .oth-map.on')) { this.isOpen ? this.close() : this.open(); e.preventDefault() }
      else if (this.isOpen && e.code === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); this.close() }
      else if (this.isOpen && (e.code === 'Digit1' || e.code === 'Digit2') && this.weapons) { this.setMode(e.code === 'Digit1' ? 'actions' : 'weapons'); e.preventDefault() }
    }, true)
    document.body.append(this.button, this.root)
  }

  get isOpen(): boolean { return this.root.classList.contains('on') }

  /** The ring's other set of sectors (the two buttons under it). */
  setMode(m: 'actions' | 'weapons'): void {
    this.mode = m
    if (!this.isOpen) return
    this.shown = this.list()
    this.sel = -1
    this.build()
  }
  /** the items shown now (a harness reads their ids — menucheck.mjs, hanktest.mjs) */
  /** one of its items, shown now or not (B's list, Owned.ts, uses the kit and the can as the wheel does) */
  item(id: string): WheelItem | undefined { return this.items.find((it) => it.id === id) }
  list(): WheelItem[] { return (this.mode === 'weapons' && this.weapons ? this.weapons() : this.items).filter((it) => it.show?.() ?? true) }

  open(): void {
    this.shown = this.list()
    this.sel = -1
    this.build()
    this.openedAt = performance.now()
    this.root.classList.add('on')
    this.button.classList.add('on')
    document.body.classList.add('oth-wheel-open')
  }

  close(): void {
    this.root.classList.remove('on')
    this.button.classList.remove('on')
    document.body.classList.remove('oth-wheel-open')
    this.root.replaceChildren()
    this.svg = null
  }

  private build(): void {
    const n = this.shown.length, step = (Math.PI * 2) / n, gap = 0.012
    const svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('viewBox', '-100 -100 200 200')
    const pt = (rad: number, a: number) => `${(Math.sin(a) * rad).toFixed(2)} ${(-Math.cos(a) * rad).toFixed(2)}`
    this.shown.forEach((it, i) => {
      const a0 = (i - 0.5) * step + gap, a1 = (i + 0.5) * step - gap, big = a1 - a0 > Math.PI ? 1 : 0, am = i * step
      const g = document.createElementNS(NS, 'g')
      g.setAttribute('class', 'sec' + (it.on?.() ? ' lit' : ''))
      g.setAttribute('data-id', it.id)   // (the tutorial rings it — Tutorial.ts; a harness finds it)
      const p = document.createElementNS(NS, 'path')
      p.setAttribute('class', 'bg')
      p.setAttribute('d', `M${pt(R, a0)}A${R} ${R} 0 ${big} 1 ${pt(R, a1)}L${pt(r, a1)}A${r} ${r} 0 ${big} 0 ${pt(r, a0)}Z`)
      const mid = (R + r) / 2 + 1, cx = Math.sin(am) * mid, cy = -Math.cos(am) * mid
      const ic = document.createElementNS(NS, 'path')
      ic.setAttribute('d', typeof it.icon === 'function' ? it.icon() : it.icon)
      ic.setAttribute('class', 'ic')
      // THE LABEL FITTED TO ITS SLICE (2026-11-29: with 17 slices the labels ran into their neighbours): the room a
      // line has is the slice's width where it runs across it (top and bottom), the ring's depth where it runs along
      // the radius (the sides); the type shrinks to it (8 → 6), and past that the label goes onto two lines. (Widths
      // by estimate — Barlow Condensed's caps with their tracking ≈ 0.6 of the size each: the ring is built hidden.)
      const text = this.label(it, true)
      // (toward the sides the icon goes OUT along the slice and the label IN — stacked up and down there they ran into
      //  the next slice; near the top and bottom, the icon over the label)
      const side = Math.abs(Math.sin(am)) > 0.55, sa = Math.abs(Math.sin(am))
      const RI = R - 11, RT = r + 15
      const chord = 2 * mid * Math.sin(step / 2) - 4, across = Math.abs(Math.cos(am))
      const room = side ? Math.min(chord / Math.max(0.3, across), (2 * (RI - 9.5 - RT)) / sa) : Math.min(R - r - 8, chord / Math.max(0.3, across))
      const wid = (s: string, fs: number) => s.length * fs * 0.6
      let lines = [text], fs = Math.min(8, room / Math.max(1, wid(text, 1)))
      if (fs < 6 && text.includes(' ')) {
        // (two lines: at a ' · ' if there's one — the thing, then its price —, else at the space nearest the middle)
        const dot = text.indexOf(' · ')
        let best = -1
        for (let k = text.indexOf(' '); k >= 0; k = text.indexOf(' ', k + 1)) if (best < 0 || Math.abs(k - text.length / 2) < Math.abs(best - text.length / 2)) best = k
        lines = dot > 0 ? [text.slice(0, dot), text.slice(dot + 3)] : [text.slice(0, best), text.slice(best + 1)]
        fs = Math.min(8, room / Math.max(1, wid(lines[0].length > lines[1].length ? lines[0] : lines[1], 1)))
      }
      fs = Math.max(5.5, fs)
      // the icon over the label, the pair kept within the slice (smaller: 0.65 of the 24-unit box)
      const ih = 24 * 0.65, two = lines.length === 2, top = cy - (ih + 2 + fs * (two ? 2.1 : 1)) / 2 + 1
      const icx = side ? Math.sin(am) * RI : cx, icy = side ? -Math.cos(am) * RI : top + ih / 2
      ic.setAttribute('transform', `translate(${(icx - ih / 2).toFixed(2)} ${(icy - ih / 2).toFixed(2)}) scale(0.65)`)
      const t = document.createElementNS(NS, 'text')
      t.style.fontSize = `${fs.toFixed(2)}px`
      const tx = side ? Math.sin(am) * RT : cx, ty0 = side ? -Math.cos(am) * RT - (fs * 1.1 * (lines.length - 1)) / 2 + fs * 0.35 : top + ih + 2 + fs * 0.85
      lines.forEach((ln, k) => {
        const sp = document.createElementNS(NS, 'tspan')
        sp.setAttribute('x', tx.toFixed(2)); sp.setAttribute('y', (ty0 + fs * 1.1 * k).toFixed(2))
        sp.textContent = ln
        t.append(sp)
      })
      g.append(p, ic, t)
      svg.append(g)
    })
    const hub = document.createElementNS(NS, 'circle')
    hub.setAttribute('r', String(r - 5)); hub.setAttribute('class', 'hub')
    const title = document.createElementNS(NS, 'text'), sub = document.createElementNS(NS, 'text')
    title.setAttribute('class', 'hub-t'); title.setAttribute('y', '2')
    sub.setAttribute('class', 'hub-s'); sub.setAttribute('y', '15')
    svg.append(hub, title, sub)
    this.svg = svg
    // the two small buttons under the ring: the actions, the weapons
    this.modeBar.replaceChildren()
    if (this.weapons) {
      this.modeBar.style.cssText = 'position:absolute;left:50%;top:calc(50% + min(42vmin, 250px));transform:translateX(-50%);display:flex;gap:14px'
      for (const [m, icon, label] of [['actions', ICONS.gear, 'Actions (1)'], ['weapons', ICONS.pistol, 'Weapons (2)']] as const) {
        const b = document.createElement('button')
        const lit = this.mode === m
        b.title = label
        b.setAttribute('aria-label', label)
        b.innerHTML = iconSvg(icon, 22)
        // (the ring's own rule sizes every svg in the wheel: this one kept its own)
        ;(b.firstElementChild as SVGElement).style.cssText = 'width:22px;height:22px;flex:none;position:static;transform:none'
        b.style.cssText = `width:48px;height:48px;border-radius:50%;display:grid;place-items:center;cursor:pointer;border:2px solid ${lit ? '#e0a040' : 'rgba(255,255,255,.35)'};background:${lit ? '#e0a040' : 'rgba(8,8,8,.7)'};color:${lit ? '#111' : '#fff'}`
        for (const t of ['pointerdown', 'pointerup'] as const) b.addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); if (t === 'pointerdown') this.setMode(m) })
        this.modeBar.appendChild(b)
      }
    }
    this.root.replaceChildren(svg, this.modeBar)
    this.mark()
  }

  private label(it: WheelItem, slice = false): string {
    const l = slice && it.short !== undefined ? it.short : it.label
    return (typeof l === 'function' ? l() : l).toUpperCase()
  }

  /** The sector under the pointer (−1: the middle; −2: off the ring). */
  private at(e: PointerEvent): number {
    if (!this.svg) return -2
    const b = this.svg.getBoundingClientRect(), k = 200 / b.width
    const x = (e.clientX - (b.left + b.width / 2)) * k, y = (e.clientY - (b.top + b.height / 2)) * k, d = Math.hypot(x, y)
    if (d < r) return -1
    if (d > R * LIP) return -2
    const n = this.shown.length, a = (Math.atan2(x, -y) + Math.PI * 2 + Math.PI / n) % (Math.PI * 2)
    return Math.floor(a / ((Math.PI * 2) / n)) % n
  }

  private hover(e: PointerEvent): void {
    const i = this.at(e)
    const s = i >= 0 ? i : -1
    if (s !== this.sel) { this.sel = s; this.mark() }
  }

  /** A press picks the sector under it (lit); its release runs it. A press off the ring or in the middle closes. */
  private pick(e: PointerEvent, up: boolean): void {
    const i = this.at(e)
    if (!up) { if (i < 0) this.close(); else { this.sel = i; this.mark() }; return }
    if (i >= 0) {
      const it = this.shown[i]
      this.close()
      it.run()
    }
  }

  private mark(): void {
    if (!this.svg) return
    this.svg.querySelectorAll('.sec').forEach((g, i) => g.classList.toggle('sel', i === this.sel))
    const it = this.shown[this.sel]
    const [t, s] = this.svg.querySelectorAll('.hub-t, .hub-s')
    t.textContent = it ? this.label(it) : this.mode === 'weapons' ? 'WEAPONS' : 'MENU'
    s.textContent = it ? (this.keyboard && it.key ? `KEY ${it.key.toUpperCase()}` : '') : this.keyboard ? 'Q · ESC CLOSE' : 'TAP TO CLOSE'
  }
}
