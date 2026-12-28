/**
 * A KEY WHEN IT'S NEEDED (2026-12-28 — the user: "E only when they're stuck for like 5 s in the same place … calling
 * Hank when it's really damaged"): one prompt low in the middle of the screen, the first times only —
 *
 *  - STUCK: the pedal held 5 s and the car going nowhere (standing still to look about is not stuck) — E, the winch,
 *    when a tree is within its rope; its next step after (the tree, the pull); R when no tree is;
 *  - OVER on its side or roof for 2 s — R.
 * (Hank: the damage panel's own, at half damage — main.ts DMG_CALL_AT. The first game's drives: Tutorial.ts watches them.)
 *
 * A hint is over for good once its key has done its work (kept: `oth.hints`, store.ts; a NEW GAME erases it — save.ts), and none
 * is shown more than SHOWS times. A few reads five times a second; nothing drawn while there's nothing to say.
 */
import { store } from '../store'
import { keyCap } from './Tutorial'

export interface HintsHost {
  touch: boolean
  /** not now: a menu, a scene, on foot, flying, another prompt up */
  blocked(): boolean
  pedal(): boolean
  /** m/s */
  speed(): number
  /** on its side or its roof */
  over(): boolean
  /** a tree within the winch's rope */
  tree(): boolean
  winch(): { state: 'stowed' | 'aim' | 'hooked'; reel: boolean }
}

type Hint = 'winch' | 'reset'
const KEY = 'oth.hints'
const STUCK_S = 5, OVER_S = 2, SHOW_S = 14, SHOWS = 3

export class Hints {
  private readonly el = document.createElement('div')
  private readonly known: Set<string>
  private readonly shows: Record<Hint, number> = { winch: 0, reset: 0 }
  private t = 0
  private stuckT = 0
  private overT = 0
  private left = 0
  private quiet = 0
  private html = ''
  /** The one up now (null: none) */
  on: Hint | null = null

  constructor(private readonly h: HintsHost, private readonly keep: boolean) {
    let k: string[] = []
    try { if (keep) k = JSON.parse(store.getItem(KEY) ?? '[]') as string[] } catch { /* (none) */ }
    this.known = new Set(Array.isArray(k) ? k : [])
    this.el.className = 'oth-tut-do oth-hint'
    document.body.append(this.el)
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyR' && this.on === 'reset') this.learnt('reset') })
  }

  private learnt(k: Hint): void {
    if (!this.known.has(k)) {
      this.known.add(k)
      if (this.keep) try { store.setItem(KEY, JSON.stringify([...this.known])) } catch { /* (not kept) */ }
    }
    if (this.on === k) this.hide()
  }
  private hide(): void { this.on = null; this.html = ''; this.stuckT = this.overT = 0; this.quiet = 6; this.el.classList.remove('on') }
  private may(k: Hint): boolean { return !this.known.has(k) && this.shows[k] < SHOWS }

  update(frame: number): void {
    if ((this.t += frame) < 0.2) return
    const dt = this.t, h = this.h
    this.t = 0
    const w = h.winch()
    if (w.reel) this.learnt('winch')
    if (h.blocked()) { this.stuckT = this.overT = 0; if (this.on) this.hide(); return }
    const still = h.speed() < 0.7
    this.stuckT = still && h.pedal() ? this.stuckT + dt : 0
    this.overT = h.speed() < 2 && h.over() ? this.overT + dt : 0
    if (this.on) {
      // (gone once it's driving again, or read long enough; the winch's stays while it's in hand)
      const moved = h.speed() > 3, busy = this.on === 'winch' && w.state !== 'stowed'
      if (moved || (!busy && (this.left -= dt) <= 0)) { this.hide(); return }
      this.draw(w.state)
      return
    }
    if ((this.quiet -= dt) > 0) return
    const next: Hint | null = this.overT >= OVER_S ? 'reset' : this.stuckT >= STUCK_S && w.state === 'stowed' ? (h.tree() ? 'winch' : 'reset') : null
    if (!next || !this.may(next)) return
    this.on = next
    this.shows[next]++
    this.left = SHOW_S
    this.draw(w.state)
    this.el.classList.add('on')
  }

  private draw(winch: 'stowed' | 'aim' | 'hooked'): void {
    const T = this.h.touch
    const [key, say] = this.on === 'reset' ? ['R', T ? 'Wheel › RESET puts you back on your wheels' : 'Back on your wheels']
        : winch === 'aim' ? ['', T ? 'Tap a tree' : 'Click a tree']
          : winch === 'hooked' ? ['E', T ? 'Wheel › WINCH IN' : 'Pull yourself out']
            : ['E', T ? 'Stuck? Wheel › WINCH' : 'Stuck? Winch to a tree']
    const html = `${key && !T ? keyCap(key) : ''}<span>${say}</span>`
    if (html !== this.html) { this.html = html; this.el.innerHTML = html }
  }
}
