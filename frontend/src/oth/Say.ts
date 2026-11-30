import { PHRASES } from '../net/phrases'

/**
 * SAY (2026-11-30 — docs/NEXT_coop.md §3: the quick phrases, the only chat strangers have): T in a co-op session, or
 * the wheel's SAY. A list of the phrases at the left of the screen — the game goes on under it: you can say "Wait for
 * me" at the wheel. 1 … 9, 0 or a tap says one; T or Esc puts it away; left alone 8 s it goes by itself. While it's
 * up the number keys are its own (they reach nothing else). Not shown at all when the platform has chat disabled
 * (CrazyGames' setting — platform.ts) or there's nobody to hear.
 */
export class Say {
  private readonly root: HTMLDivElement
  private timer = 0
  private readonly onKey = (e: KeyboardEvent) => {
    if (!this.isOpen) return
    const digit = /^(Digit|Numpad)(\d)$/.exec(e.code)
    if (digit) {
      e.preventDefault(); e.stopImmediatePropagation()
      if (!e.repeat) this.pick(digit[2] === '0' ? 9 : Number(digit[2]) - 1)
    } else if (e.code === 'Escape' || e.code === 'KeyT') {
      e.preventDefault(); e.stopImmediatePropagation()
      this.close()
    }
  }

  /** `send`: the phrase said (→ false: not now — said too fast; the reason is the caller's to show). */
  constructor(private readonly send: (phrase: number) => void) {
    this.root = document.createElement('div')
    this.root.className = 'oth-say'
    const rows = PHRASES.map((p, i) => `<button data-p="${i}"><kbd>${i < 9 ? i + 1 : i === 9 ? 0 : ''}</kbd>${p}</button>`).join('')
    this.root.innerHTML = `<header><b>Say</b><span>T · Esc</span></header>${rows}`
    this.root.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      const b = (e.target as HTMLElement).closest('[data-p]') as HTMLElement | null
      if (b) { e.preventDefault(); this.pick(Number(b.dataset.p)) }
    })
    document.body.appendChild(this.root)
    window.addEventListener('keydown', this.onKey, true)
  }

  get isOpen(): boolean { return this.root.classList.contains('on') }

  open(): void {
    this.root.classList.add('on')
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.close(), 8000)
  }
  close(): void { clearTimeout(this.timer); this.root.classList.remove('on') }
  toggle(): void { if (this.isOpen) this.close(); else this.open() }

  private pick(i: number): void {
    if (i < 0 || i >= PHRASES.length) return
    this.close()
    this.send(i)
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey, true)
    clearTimeout(this.timer)
    this.root.remove()
  }
}
