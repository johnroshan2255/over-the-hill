// WHAT YOU OWN (2026-12-17 — the user: "need to see bought cars and things when I press B, on the right side as a small
// list, and you can choose it"): B opens a small panel on the right — your cars (the one you're in marked; picked: you're
// put in it, as the garage's pick), then what you carry (repair kits, petrol cans — used from here when they can be;
// the parachute, used by a jump). W / S or the arrows move, Enter or a number picks, a click picks, B or Esc closes.

/** A row of the panel. */
export interface OwnedRow {
  key: string
  label: string
  /** the right-hand note: "In use", "× 2", why it can't be used */
  note: string
  /** pickable now */
  can: boolean
  /** marked (the car you're in) */
  on?: boolean
  /** a picture (a car's — the garage's, in its paint) */
  img?: string
  run: () => void
}

export interface OwnedHost {
  cars: () => OwnedRow[]
  items: () => OwnedRow[]
  /** may the panel open now (not flying, no menu, no garage …) */
  may: () => boolean
  onOpen: () => void
  onClose: () => void
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export class Owned {
  private readonly root: HTMLDivElement
  private sel = 0
  private rows: OwnedRow[] = []
  private timer = 0
  private html = ''

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.type !== 'keydown' || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.tagName === 'INPUT') return
    const c = e.code
    if (!this.isOpen) {
      if (c === 'KeyB' && !e.shiftKey && !e.repeat && this.h.may()) { e.preventDefault(); e.stopImmediatePropagation(); this.open() }
      return
    }
    const n = this.rows.length
    if (c === 'KeyB' || c === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.close(); return }
    if (c === 'ArrowUp' || c === 'KeyW') { this.sel = (this.sel - 1 + n) % n; this.render() }
    else if (c === 'ArrowDown' || c === 'KeyS') { this.sel = (this.sel + 1) % n; this.render() }
    else if ((c === 'Enter' || c === 'NumpadEnter' || c === 'Space') && !e.repeat) this.pick(this.sel)
    else if (/^(Digit|Numpad)[1-9]$/.test(c) && !e.repeat) this.pick(Number(c.slice(-1)) - 1)
    else return
    e.preventDefault(); e.stopImmediatePropagation()
  }

  constructor(private readonly h: OwnedHost) {
    this.root = document.createElement('div')
    this.root.className = 'oth-owned'
    this.root.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault()
      const t = e.target as HTMLElement
      if (t.closest('.ow-x')) { this.close(); return }
      const r = t.closest('[data-i]') as HTMLElement | null
      if (r) this.pick(Number(r.dataset.i))
    })
    document.body.appendChild(this.root)
    window.addEventListener('keydown', this.onKey, true)
  }

  get isOpen(): boolean { return this.root.classList.contains('on') }

  open(): void {
    this.collect()
    this.sel = Math.max(0, this.rows.findIndex((r) => r.on))
    this.render()
    this.root.classList.add('on')
    // (counts and what can be used change as you drive: kept fresh while it's open)
    this.timer = window.setInterval(() => { if (!this.h.may()) { this.close(); return } this.collect(); this.render() }, 500)
    this.h.onOpen()
  }
  close(): void {
    if (!this.isOpen) return
    clearInterval(this.timer)
    this.root.classList.remove('on')
    this.h.onClose()
  }
  toggle(): void { if (this.isOpen) this.close(); else if (this.h.may()) this.open() }

  private collect(): void { this.rows = [...this.h.cars(), ...this.h.items()]; this.sel = Math.min(this.sel, this.rows.length - 1) }

  private pick(i: number): void {
    const r = this.rows[i]
    if (!r) return
    this.sel = i
    if (!r.can) { this.render(); return }
    this.close()
    r.run()
  }

  private render(): void {
    const cars = this.h.cars().length
    const row = (r: OwnedRow, i: number) => `${i === 0 ? '<small>Vehicles</small>' : i === cars ? '<small>Items</small>' : ''}<button data-i="${i}" class="ow-row${i === this.sel ? ' sel' : ''}${r.can ? '' : ' off'}${r.on ? ' on' : ''}"><i>${i < 9 ? i + 1 : ''}</i>${r.img ? `<img src="${r.img}" alt="" draggable="false">` : ''}<b>${esc(r.label)}</b><em>${esc(r.note)}</em></button>`
    const html = `<header><b>Owned</b><button class="ow-x" title="Close (B / Esc)">✕</button></header>${this.rows.map(row).join('')}<footer>W S · Enter · 1–9 · B close</footer>`
    // (kept fresh every half second: written only when it changed — the pictures never reloaded, no flicker)
    if (html !== this.html) { this.html = html; this.root.innerHTML = html }
  }
}
