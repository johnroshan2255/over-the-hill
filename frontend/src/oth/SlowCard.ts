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
 * BY ITSELF (2026-12-29 — launch: 22 % of games under 15 fps, a quarter of them past 3 minutes; the user's yes to a lower
 * resolution there, and "if a system has power then it must get high at 60 or ultra at 60"): only the resolution, no reload,
 * never where the player has answered the card, pressed LOOK or set a resolution:
 *   under AUTO_FPS (20), any PC      67 %, never lower: at 50 % the car, its wheels and the trees show their pixels (looked at side by
 *                                    side, 2026-12-29 — the user: "the player may think, oh, a low-res game"). Still under it: ASKED (STILL SLOW?)
 *   a STRONG PC short of 60          90 %, then 75 % — its level (ULTRA) as it is, never lower than that
 * Each step looked at AFTER s later, then the bigger one put back 3 s: only where that's slower again is it kept; else left
 * alone for this visit. LOOK · BEST undoes it for good.
 * A weak PC at 20–30 fps is still asked, as before.
 *
 * Not asked where the time is the processor's own (`cpuMs` most of the frame: fewer pixels wouldn't help), nor under
 * another card, a race, a menu, the tutorial's cards. Costs a few additions a frame. `?slowcard=0` never,
 * `?slowcard=1` under automation too (`?slowfps=` the threshold); slowcard.mjs.
 */
export interface SlowCardHost {
  /** driving, nothing else on the screen */
  may: () => boolean
  /** a PC with the power for 60 (its GPU by name — quality.ts) */
  strong?: () => boolean
  /** the frame's own work on the processor (ms, smoothed) */
  cpuMs: () => number
  resolution: () => string
  setResolution: (v: string) => void
  toast: (t: string, ms?: number) => void
}
const AUTO_FPS = 20, SMOOTH_FPS = 54, AUTO_REST = 4, AUTO_SECS = 4, AFTER = 5, AUTO_GAIN = 1.08, SETTLED = 0.93, BACK_SECS = 2.5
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
  /** what SMOOTHER sets: 75 %, or 50 % where 67 % by itself wasn't enough */
  private to = TO
  /** the frame time asked at (ms), the resolution before, and the check after it (s to it, its seconds and frames) */
  private was = 0
  private from = '100'
  private check = 0
  private ct = 0
  private cn = 0
  /** (the harness) how it ended */
  last: 'smoother' | 'undone' | 'kept' | 'lapsed' | 'no help' | 'helped' | null = null
  // by itself: s to go before it looks, its seconds, frames and processor's share; the step being looked at (its frame before, ms)
  private aRest = AUTO_REST
  private at = 0
  private an = 0
  private aBusy = 0
  private aWas = 0
  /** the seconds before these: their frame (ms) */
  private aPrev = 0
  /** faster at this one: the bigger one back for a moment, to be sure of it; its frame (ms) */
  private aTo = ''
  private aLow = 0
  private aFrom = '100'
  private aOff = false
  /** (the harness) the steps it took by itself */
  readonly steps: string[] = []

  constructor(private readonly h: SlowCardHost, private readonly slowFps = 30, private readonly autoFps = AUTO_FPS) {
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

  private get word(): string | null { try { return localStorage.getItem(KEY) } catch { return null } }
  private get answered(): boolean { const w = this.word; return w !== null && !w.startsWith('auto') }
  /** the resolution now is the one it set by itself (`auto:67`) — any other, the player's */
  private get ours(): boolean { return this.word === `auto:${this.h.resolution()}` }
  private keep(v: string | null): void { try { if (v === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v) } catch { /* (asked again next time) */ } }
  /** (another card in this place — a race's, a pump's, Hank's) */
  private other(): boolean { return !!document.querySelector('.oth-event.on:not(.oth-slow)') }
  private say(title: string, line: string, yes: string, no: string): void {
    this.title.textContent = title; this.line.textContent = line
    this.yes.replaceChildren(el('kbd', '', 'Y'), yes); this.no.replaceChildren(el('kbd', '', 'N'), no)
  }

  private get smooth(): boolean { return Number(this.h.resolution()) < 100 }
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

  ask(deep = false): void {
    this.phase = 'ask'; this.left = SHOWN; this.to = deep ? '50' : TO
    if (deep) this.say('Still slow?', 'A much softer picture, a faster game', 'Faster', 'Keep this look')
    else this.say('Game feeling slow?', 'A little softer picture, a faster game', 'Smoother', 'Keep best look')
  }
  private accept(): void {
    if (this.phase === 'done') { this.phase = 'off'; return }
    this.from = this.h.resolution()
    this.h.setResolution(this.to)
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

  private step(to: string): void {
    this.h.setResolution(to); this.keep(`auto:${to}`); this.steps.push(to); this.paint()
    this.aRest = AFTER - AUTO_SECS
  }
  /** no use here: left as it is for this visit */
  private none(): void { this.aOff = true; this.last = 'no help'; this.steps.push(`back ${this.aFrom}`) }

  /** BY ITSELF: a step down where it's needed, looked at after, put back where it was no use. */
  private auto(s: number): void {
    if (this.aOff || this.answered || this.phase !== 'off' || this.check > 0) return
    // (set in SETTINGS since: the player's, left alone from now on)
    if (this.word ? !this.ours : this.h.resolution() !== '100') { this.aOff = true; this.aWas = 0; if (this.word) this.keep('best'); return }
    if ((this.aRest -= s) > 0) return
    this.at += s; this.an++; this.aBusy += this.h.cpuMs()
    if (this.at < (this.aTo ? BACK_SECS : AUTO_SECS)) return
    const ms = (this.at / this.an) * 1000, cpu = this.aBusy / this.an, now = this.h.resolution()
    this.at = this.an = this.aBusy = 0
    // (the last question's answer: back at the bigger one it was slower again — the smaller one it is)
    if (this.aTo) {
      const to = this.aTo, first = now === '100'
      this.aTo = ''
      if (ms / this.aLow < AUTO_GAIN) { this.none(); return }
      this.last = 'helped'
      this.step(to)
      if (first) this.h.toast(`Smoother game on — ${document.body.classList.contains('touch') ? 'SETTINGS › GRAPHICS to change it' : 'press / for the best look'}`, 4000)
      return
    }
    if (this.aWas) {
      const helped = this.aWas / ms >= AUTO_GAIN
      this.aWas = 0
      // (FASTER — BUT BY ITSELF? the start's yard left behind, the first seconds over: 18 → 28 fps on a Chromebook's processor
      //  whatever the resolution. So the bigger one back for a moment: as fast there, it stays — levels.mjs)
      if (helped) { this.aTo = now; this.aLow = ms }
      this.h.setResolution(this.aFrom); this.keep(this.aFrom === '100' ? null : `auto:${this.aFrom}`); this.paint()
      if (helped) this.aRest = 0.5; else this.none()
      return
    }
    // (SETTLED FIRST: the first ~20 s speed up by themselves on a slow processor — 18 → 28 fps on a Chromebook's; judged then,
    //  the resolution got the credit and it stayed at 50 % for nothing — levels.mjs)
    const prev = this.aPrev
    this.aPrev = ms
    if (!prev || ms < prev * SETTLED) return
    // (the processor's time: fewer pixels wouldn't help)
    if (cpu > ms * 0.6) return
    const slow = ms > 1000 / this.autoFps
    const to = slow ? (Number(now) > 67 ? '67' : '') : this.h.strong?.() && ms > 1000 / SMOOTH_FPS ? (now === '100' ? '90' : '75') : ''
    if (!to || Number(to) >= Number(now)) return
    this.aFrom = now; this.aWas = ms; this.aPrev = 0
    this.step(to)
  }

  /** Each frame of play: its real length (s). */
  update(s: number): void {
    // (its word read again now and then — SETTINGS may have changed it — not every frame: it's read from the browser's store)
    if ((this.paintT -= s) <= 0) { this.paintT = 1; this.paint() }
    const may = this.h.may() && !this.other()
    if (this.h.may() && s < 1) this.auto(s)
    this.card.classList.toggle('on', this.phase !== 'off' && may)
    if (!may || s > 0.4) { if (this.phase === 'off') this.t = this.n = this.busy = 0; return }
    if (this.phase !== 'off' && (this.left -= s) <= 0) { if (this.phase === 'ask') this.last = 'lapsed'; this.phase = 'off' }
    if (this.check > 0) {
      // (the first second is the new targets' own)
      if (this.check < CHECK - 1) { this.ct += s; this.cn++ }
      if ((this.check -= s) <= 0 && this.was / ((this.ct / this.cn) * 1000) < GAIN) {
        this.h.setResolution(this.from); this.phase = 'off'; this.last = 'no help'
        this.h.toast(`That didn't make it faster — ${this.from === '100' ? 'the best look is back' : 'the picture is back as it was'}`, 4500)
      } else if (this.check <= 0) this.last = 'helped'
      return
    }
    // (67 % by itself, and it was some use: only its own question — 50 % — is left to ask)
    const deep = this.ours && this.h.resolution() === '67' && (!this.last || this.last === 'helped')
    if ((this.last && !deep) || (this.rest -= s) > 0) return
    // (never in the middle of its own look — 2026-12-29: the card came up a moment before the answer and held it at 14 fps)
    if (this.aWas || this.aTo) { this.t = this.n = this.busy = 0; return }
    this.t += s; this.n++; this.busy += this.h.cpuMs()
    if (this.t < SECS) return
    const ms = (this.t / this.n) * 1000, cpu = this.busy / this.n
    this.t = this.n = this.busy = 0
    if (ms < 1000 / (deep ? this.autoFps : this.slowFps) || cpu > ms * 0.75 || (!deep && Number(this.h.resolution()) <= 75) || this.answered) return
    this.was = ms
    this.ask(deep)
  }
}
