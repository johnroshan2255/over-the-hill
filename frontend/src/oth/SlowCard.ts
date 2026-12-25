/**
 * "GAME FEELING SLOW?" (2026-12-25 — the user: "if graphics are low people won't like it, so first we need to ask … it's the
 * user's choice"): everyone starts at the full look; where the game runs under SLOW fps for SECS seconds of driving, the
 * event card's place, top right under the coins, asks — MAKE IT SMOOTHER (Y) or KEEP BEST LOOK (N). Nothing paused.
 *
 *   smoother  the resolution to 75 % at once, no reload (a reload counts as a crash on CrazyGames) — the levels hardly
 *             change what a weak GPU does, the pixels do (tiergpu.mjs). UNDO on the card; SETTINGS › GRAPHICS after.
 *             CHECKED: CHECK s later no faster by GAIN — it wasn't the pixels — the full look put back, and said so.
 *   keep      never asked again on this device. Left alone, it goes by itself and asks once more later in another game.
 *
 * THE BUTTON AT THE TOP (the user: "put our new button on top as well, if they want best look"): LOOK · BEST / SMOOTH by the
 * corner's buttons, on a PC — / or a click changes it any time (the mouse is the camera's in play: the key).
 *
 * Not asked where the time is the processor's own (`cpuMs` most of the frame: fewer pixels wouldn't help), nor under
 * another card, a race, a menu, the tutorial's cards. Costs a few additions a frame. `?slowcard=0` never,
 * `?slowcard=1` under automation too (`?slowfps=` the threshold); slowcard.mjs.
 */
export interface SlowCardHost {
  /** driving, nothing else on the screen */
  may: () => boolean
  /** the frame's own work on the processor (ms, smoothed) */
  cpuMs: () => number
  resolution: () => string
  setResolution: (v: string) => void
  toast: (t: string, ms?: number) => void
}
const SECS = 10, REST = 20, SHOWN = 25, DONE = 9, CHECK = 8, GAIN = 1.1, TO = '75', KEY = 'overhill.slowcard'
const el = (tag: string, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e }

export class SlowCard {
  private readonly card = el('div', 'oth-event offer mine oth-slow')
  private readonly title = el('b', '')
  private readonly line = el('span', '')
  private readonly yes = el('button', 'yes')
  private readonly no = el('button', '')
  private readonly top = el('button', 'oth-lookbtn')
  private topIs = ''
  private paintT = 0
  /** 'ask' the question, 'done' the change made (UNDO on it) */
  phase: 'off' | 'ask' | 'done' = 'off'
  /** seconds of play before it's looked at (what's made behind the first seconds isn't the machine's speed), then a run's */
  private rest = REST
  private t = 0
  private n = 0
  private busy = 0
  private left = 0
  /** the frame time asked at (ms), the resolution before, and the check after it (s to it, its seconds and frames) */
  private was = 0
  private from = '100'
  private check = 0
  private ct = 0
  private cn = 0
  /** (the harness) how it ended */
  last: 'smoother' | 'undone' | 'kept' | 'lapsed' | 'no help' | 'helped' | null = null

  constructor(private readonly h: SlowCardHost, private readonly slowFps = 30) {
    const acts = el('div', 'oth-event-acts')
    acts.append(this.yes, this.no)
    this.card.append(this.title, this.line, acts)
    document.body.append(this.card, this.top)
    this.top.title = 'Best look or a smoother game ( / )'
    this.top.addEventListener('click', (e) => { e.stopPropagation(); this.top.blur(); this.toggle() })
    this.top.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.paint()
    this.yes.addEventListener('click', (e) => { e.stopPropagation(); this.accept() })
    this.no.addEventListener('click', (e) => { e.stopPropagation(); this.decline() })
    for (const b of [this.yes, this.no]) b.addEventListener('pointerdown', (e) => e.stopPropagation())
    window.addEventListener('keydown', (e) => {
      if ((e.code === 'Slash' || e.key === '/') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && (e.target as HTMLElement)?.tagName !== 'INPUT' && this.h.may()) { e.preventDefault(); this.toggle(); return }
      if (!this.card.classList.contains('on') || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.tagName === 'INPUT' || document.querySelector('.oh-front')) return
      if (e.code !== 'KeyY' && e.code !== 'KeyN') return
      e.stopImmediatePropagation(); e.preventDefault()
      if (e.code === 'KeyY') this.accept(); else this.decline()
    }, true)
  }

  private get answered(): boolean { try { return localStorage.getItem(KEY) !== null } catch { return false } }
  private keep(v: string): void { try { localStorage.setItem(KEY, v) } catch { /* (asked again next time) */ } }
  /** (another card in this place — a race's, a pump's, Hank's) */
  private other(): boolean { return !!document.querySelector('.oth-event.on:not(.oth-slow)') }
  private say(title: string, line: string, yes: string, no: string): void {
    this.title.textContent = title; this.line.textContent = line
    this.yes.replaceChildren(el('kbd', '', 'Y'), yes); this.no.replaceChildren(el('kbd', '', 'N'), no)
  }

  private get smooth(): boolean { return Number(this.h.resolution()) <= 75 }
  private paint(): void {
    const w = this.smooth ? 'Smooth' : 'Best'
    if (w === this.topIs) return
    this.topIs = w
    this.top.replaceChildren(el('kbd', '', '/'), 'Look', el('em', '', w))
  }
  /** The button's: the other of the two, as the player's own word (never put back by itself, never asked again). */
  toggle(): void {
    const to = !this.smooth
    this.h.setResolution(to ? TO : '100')
    this.check = 0; this.phase = 'off'; this.last = to ? 'smoother' : 'kept'; this.keep(to ? 'smoother' : 'best')
    this.paint()
    this.h.toast(to ? 'Smoother game — press / for the best look' : 'Best look — press / for a smoother game', 2500)
  }

  ask(): void {
    this.phase = 'ask'; this.left = SHOWN
    this.say('Game feeling slow?', 'A little softer picture, a faster game', 'Smoother', 'Keep best look')
  }
  private accept(): void {
    if (this.phase === 'done') { this.phase = 'off'; return }
    this.from = this.h.resolution()
    this.h.setResolution(TO)
    this.last = 'smoother'; this.keep('smoother')
    this.phase = 'done'; this.left = DONE; this.paintT = 0
    this.check = CHECK; this.ct = this.cn = 0
    this.say('Done', 'Change it any time: Settings › Graphics › Resolution', 'OK', 'Undo')
  }
  private decline(): void {
    if (this.phase === 'done') { this.h.setResolution(this.from); this.check = 0; this.last = 'undone' } else this.last = 'kept'
    this.keep('best')
    this.phase = 'off'; this.paintT = 0
  }

  /** Each frame of play: its real length (s). */
  update(s: number): void {
    // (its word read again now and then — SETTINGS may have changed it — not every frame: it's read from the browser's store)
    if ((this.paintT -= s) <= 0) { this.paintT = 1; this.paint() }
    const may = this.h.may() && !this.other()
    this.card.classList.toggle('on', this.phase !== 'off' && may)
    if (!may || s > 0.4) { if (this.phase === 'off') this.t = this.n = this.busy = 0; return }
    if (this.phase !== 'off' && (this.left -= s) <= 0) { if (this.phase === 'ask') this.last = 'lapsed'; this.phase = 'off' }
    if (this.check > 0) {
      // (the first second is the new targets' own)
      if (this.check < CHECK - 1) { this.ct += s; this.cn++ }
      if ((this.check -= s) <= 0 && this.was / ((this.ct / this.cn) * 1000) < GAIN) {
        this.h.setResolution(this.from); this.phase = 'off'; this.last = 'no help'
        this.h.toast('That didn\'t make it faster — the best look is back', 4500)
      } else if (this.check <= 0) this.last = 'helped'
      return
    }
    if (this.last || (this.rest -= s) > 0) return
    this.t += s; this.n++; this.busy += this.h.cpuMs()
    if (this.t < SECS) return
    const ms = (this.t / this.n) * 1000, cpu = this.busy / this.n
    this.t = this.n = this.busy = 0
    if (ms < 1000 / this.slowFps || cpu > ms * 0.75 || Number(this.h.resolution()) <= 75 || this.answered) return
    this.was = ms
    this.ask()
  }
}
