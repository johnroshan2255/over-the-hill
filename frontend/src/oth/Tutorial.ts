/**
 * THE FIRST GAME'S TUTORIAL (2026-12-15 — the user: "spawn at the first tower, and helper Hank will tell him how to
 * unlock it — small tasks like checking the controls, then call Hank and he tells how to use the winch and all, then
 * he asks him to climb the tower and it gets unlocked, so the user knows things and the objective … do it like Genshin
 * Impact, how they teach … make sure it works well on PC and phone"; and "once unlocked show users they can teleport").
 *
 * Genshin's way, in our look (square edges, condensed upper-case, near-black, the amber):
 *  - A CARD for each new thing (DRIVING, THE WHEEL, THE WINCH, REGIONS & TELEPORT): the screen dimmed, a picture of the
 *    keys — or, on a phone, of its pads and buttons — and two lines; GOT IT (Enter, Space). The car held while it's up.
 *  - Then the thing DONE, not read: a TASK at a time — the quest line top left says it (TUTORIAL · 3 / 12), the world's
 *    marker on where (Objectives' marker; a tower's the GPS too), a PROMPT of the keys under the middle, and on a phone a
 *    SPOTLIGHT — a ring pulsing round the button to press (dimmed round it while the car stands) — ticked as it's done.
 *  - HANK ON THE RADIO for the words between (the card under the compass, typed out; a click moves him on).
 * Solo, a new game's (main.ts — Tour.due); the pause menu's TUTORIAL plays it again, or skips it.
 */
import { store } from '../store'
import { releaseMouse } from './mouseLook'

export interface TutorialHost {
  touch: boolean
  paused(): boolean
  /** something holds the screen (the garage, a menu, how to play): all waits, hidden */
  busy(): boolean
  mapOpen(): boolean
  wheelOpen(): boolean
  speed(): number
  car(): { x: number; z: number }
  onFoot(): boolean
  me(): { x: number; z: number }
  /** the player's own turns of the camera so far (ChaseCam.moved) */
  moved(): { left: number; right: number; up: number; down: number; zin: number; zout: number }
  /** a starter crate's circle reached; starter crates opened so far */
  crateNear(): boolean
  cratesOpened(): number
  hank(): string
  hankEta(): number
  winch(): { state: string; len: number; reel: boolean; on: string | null }
  /** on a ladder: 0 none, 1 climbing, 2 at the top */
  climb(): number
  /** the region taught's fog lifted */
  unlocked(): boolean
  teleports(): number
  /** the first tower: its name, its ladder's foot */
  tower(): { name: string; x: number; z: number }
  /** a point d m along the GPS's way from the start to the tower (the crate's) */
  along(d: number): { x: number; z: number }
  /** the nearest standing tree within r m (null: none) */
  tree(x: number, z: number, r: number): { x: number; z: number } | null
  height(x: number, z: number): number
  /** the starter crate put on the way (Crates.starter) */
  crate(x: number, z: number): void
  /** where it really stands (settled on flat, open ground near that point) */
  crateSpot(): { x: number; z: number } | null
  /** stuck: the car back on the road of the way, facing along it — short of (x, z) if that's on it */
  rescue(before: { x: number; z: number } | null): void
  /** the car off the way's road, or over on its side */
  astray(): boolean
  /** the car held (a card up) */
  hold(on: boolean): void
  /** the wheel offers CALL HANK, anywhere (the lesson's) */
  allowHank(on: boolean): void
  sound(s: 'tick' | 'radio' | 'card' | 'done'): void
  /** the quest line shown fresh */
  quest(): void
  onEnd(completed: boolean): void
}

type Key = string
interface Card { title: string; art: string; lines: string[] }
interface Task {
  text: string
  sub?: string
  keys?: Key[]
  /** what the keys do (the prompt's words) */
  say?: string
  /** on a phone: the button to ring (a selector, or one by the moment); dim round it */
  spot?: string | (() => string)
  dim?: boolean
  /** on a PC too */
  spotPc?: string | (() => string)
  target?: () => { x: number; y: number; z: number; label: string; kind: 'tower' | 'place'; near?: boolean; route?: boolean } | null
  start?: () => void
  done: () => boolean
  /** Hank's word when it's slow (s) */
  nudge?: [number, string]
  /** done anyway after this long (s) — what a player can't make happen (Hank's way blocked) never holds the rest */
  giveUp?: number
  /** a drive: S when it comes in too fast (`slow`: within this many m), R back onto the road when stuck */
  drive?: { slow?: number }
  /** undone: back to the step before (off the ladder half way up) */
  back?: () => boolean
}
interface Step { hank?: string; card?: Card; task?: Task; end?: true }

const SEEN = 'oth.tour'
/** stuck: less than this far (m) in this long (s), once it has rolled */
const STUCK_M = 7, STUCK_S = 5, PUSH_S = 3
const FACE = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="#2a241d"/><path d="M5 48c2-9 10-13 19-13s17 4 19 13z" fill="#3a5878"/><path d="M20 29h8v8h-8z" fill="#a8774f"/><ellipse cx="24" cy="23.5" rx="9.6" ry="11" fill="#c8946a"/><path d="M14.5 23.5c.3 9.5 4.6 13.6 9.5 13.6s9.2-4.1 9.5-13.6c-2.3 4.1-5.6 5.7-9.5 5.7s-7.2-1.6-9.5-5.7z" fill="#a7a197"/><circle cx="20.4" cy="22.2" r="1.15" fill="#2a1d14"/><circle cx="27.6" cy="22.2" r="1.15" fill="#2a1d14"/><path d="M13.6 18.6C13.6 10 18.4 6.6 24 6.6s10.4 3.4 10.4 12z" fill="#f2a93b"/><path d="M12 18.2h24l-1.4 2.6H13.4z" fill="#b87a1c"/></svg>'

const CSS = `
.oth-tut-card{position:fixed;inset:0;z-index:400;display:none;align-items:center;justify-content:center;background:rgba(6,6,8,.7)}
.oth-tut-card.on{display:flex;animation:othTutIn .28s ease-out}
@keyframes othTutIn{from{opacity:0}to{opacity:1}}
.oth-tut-card .pane{width:min(560px,92vw);max-height:92vh;overflow:auto;background:rgba(14,14,16,.97);border-left:4px solid #f5a623;box-shadow:0 18px 60px rgba(0,0,0,.6);color:#efe8dc;font-family:var(--oh-ui);animation:othTutUp .32s cubic-bezier(.2,.8,.3,1)}
@keyframes othTutUp{from{transform:translateY(18px);opacity:0}to{transform:none;opacity:1}}
.oth-tut-card .hd{display:flex;align-items:baseline;gap:12px;padding:16px 22px 6px}
.oth-tut-card .hd small{color:#f5a623;letter-spacing:.18em;font-size:12px;text-transform:uppercase}
.oth-tut-card .hd b{font:400 30px/1 var(--oh-title);letter-spacing:.04em;text-transform:uppercase}
.oth-tut-card .art{margin:8px 22px;padding:18px 10px;background:linear-gradient(180deg,#1d1c1a,#151413);display:flex;align-items:center;justify-content:center;gap:22px;flex-wrap:wrap;min-height:120px}
.oth-tut-card ul{list-style:none;margin:6px 22px 4px;padding:0}
.oth-tut-card li{font-family:var(--oh-ui);font-size:17px;line-height:1.45;padding:5px 0 5px 16px;position:relative;color:#ddd5c8}
.oth-tut-card li:before{content:'';position:absolute;left:0;top:12px;width:6px;height:6px;background:#f5a623}
.oth-tut-card .ft{display:flex;justify-content:flex-end;padding:12px 22px 18px}
.oth-tut-card button{all:unset;cursor:pointer;background:#f5a623;color:#111;font:600 16px/1 var(--oh-ui);letter-spacing:.12em;text-transform:uppercase;padding:12px 26px}
.oth-tut-card button:hover{background:#ffbf4a}
.oth-tut-k{display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:34px;padding:0 8px;box-sizing:border-box;border:2px solid #efe8dc;border-bottom-width:4px;color:#efe8dc;font:600 16px/1 var(--oh-ui);text-transform:uppercase;background:#2a2826}
.oth-tut-k.w{min-width:64px}.oth-tut-k.hot{border-color:#f5a623;color:#f5a623}
.oth-tut-grid{display:grid;grid-template-columns:repeat(3,38px);gap:4px}
.oth-tut-grid span:empty{visibility:hidden}
.oth-tut-lbl{font:500 12px/1.2 var(--oh-ui);letter-spacing:.1em;color:#a59c8e;text-transform:uppercase;text-align:center;margin-top:6px}
.oth-tut-col{display:flex;flex-direction:column;align-items:center}
.oth-tut-pad{display:inline-flex;align-items:center;justify-content:center;width:62px;height:62px;border-radius:50%;border:2px solid rgba(239,232,220,.8);color:#efe8dc;font:600 13px/1 var(--oh-ui);background:rgba(255,255,255,.06)}
.oth-tut-pad.sq{border-radius:6px;width:74px;height:54px}.oth-tut-pad.hot{border-color:#f5a623;color:#f5a623;box-shadow:0 0 0 4px rgba(245,166,35,.25)}
.oth-tut-arrow{color:#f5a623;font:600 22px/1 var(--oh-ui)}
@media (max-height:560px){
.oth-tut-card .pane{width:min(660px,94vw);max-height:96vh}
.oth-tut-card .hd{padding:10px 18px 2px}.oth-tut-card .hd b{font-size:22px}
.oth-tut-card .art{margin:6px 18px;padding:8px;min-height:0;gap:14px;zoom:.78}
.oth-tut-card ul{margin:2px 18px 0}.oth-tut-card li{font-size:14px;line-height:1.3;padding:3px 0 3px 14px}.oth-tut-card li:before{top:9px}
.oth-tut-card .ft{padding:6px 18px 10px}.oth-tut-card button{padding:10px 22px;font-size:15px}
}
.oth-tut-do{position:fixed;left:50%;bottom:128px;transform:translateX(-50%);z-index:120;display:none;align-items:center;gap:10px;padding:10px 18px 10px 12px;background:rgba(12,12,14,.88);border-left:3px solid #f5a623;color:#efe8dc;font:600 16px/1 var(--oh-ui);letter-spacing:.06em;text-transform:uppercase;pointer-events:none;white-space:nowrap}
.oth-tut-do.on{display:flex;animation:othTutDo .3s ease-out}
@keyframes othTutDo{from{transform:translate(-50%,14px);opacity:0}to{transform:translate(-50%,0);opacity:1}}
.oth-tut-do .oth-tut-k{height:30px;min-width:30px;font-size:14px}
.oth-tut-do.ok{border-left-color:#7ccf6b}.oth-tut-do.ok:after{content:'✓';color:#7ccf6b;margin-left:6px;font-size:20px}
body.touch .oth-tut-do{bottom:max(58px,13vh);font-size:14px;max-width:52vw;white-space:normal;padding:8px 14px 8px 10px}
.oth-tut-spot{position:fixed;z-index:29;display:none;pointer-events:none;border:3px solid #f5a623;border-radius:10px;box-sizing:border-box}
.oth-tut-spot.on{display:block}
.oth-tut-spot:before{content:'';position:absolute;inset:-3px;border:3px solid #f5a623;border-radius:10px;animation:othTutPulse 1.1s ease-out infinite;will-change:transform,opacity}
.oth-tut-spot.dim{box-shadow:0 0 0 200vmax rgba(0,0,0,.5)}
.oth-tut-spot i{position:absolute;left:50%;top:100%;transform:translate(-50%,8px);background:#f5a623;color:#111;font:600 12px/1 var(--oh-ui);letter-spacing:.14em;padding:5px 9px;white-space:nowrap;font-style:normal}
.oth-tut-spot.up i{top:auto;bottom:100%;transform:translate(-50%,-8px)}
.oth-tut-spot.side i{left:100%;top:50%;bottom:auto;transform:translate(8px,-50%)}
@keyframes othTutPulse{from{transform:scale(1);opacity:.9}to{transform:scale(1.18);opacity:0}}
.oth-tut-hank{position:fixed;left:16px;top:40vh;z-index:31;display:none;align-items:center;gap:10px;max-width:min(440px,40vw);padding:8px 14px 8px 8px;background:rgba(12,12,14,.9);border-left:3px solid #f5a623;color:#efe8dc;cursor:pointer}
.oth-tut-hank.on{display:flex;animation:othTutUp .25s ease-out}
.oth-tut-hank i{flex:0 0 44px;width:44px;height:44px;display:block}.oth-tut-hank svg{width:100%;height:100%}
.oth-tut-hank small{display:block;font:500 11px/1 var(--oh-ui);letter-spacing:.16em;color:#f5a623;text-transform:uppercase;margin-bottom:4px}
.oth-tut-hank p{margin:0;font:500 15px/1.35 var(--oh-ui)}
body.touch .oth-tut-hank{left:10px;max-width:min(380px,42vw);padding:6px 10px 6px 6px}body.touch .oth-tut-hank i{flex-basis:34px;width:34px;height:34px}body.touch .oth-tut-hank p{font-size:13px}
body:has(.oh-front) .oth-tut-hank,body:has(.oh-front) .oth-tut-do,body:has(.oh-front) .oth-tut-spot,.oth-tut-hank.over,.oth-tut-do.over{visibility:hidden}
body.oth-tutorial .oth-obj .skip{display:none}
.oth-tut-hank.away,.oth-tut-do.away,.oth-tut-spot.away,.oth-tut-card.away{visibility:hidden}
`

const k = (t: string, cls = '') => `<span class="oth-tut-k ${t.length > 2 ? 'w' : ''} ${cls}">${t}</span>`
const pad = (t: string, cls = '') => `<span class="oth-tut-pad ${cls}">${t}</span>`
const col = (inner: string, lbl: string) => `<div class="oth-tut-col">${inner}<div class="oth-tut-lbl">${lbl}</div></div>`

export class Tutorial {
  private readonly card: HTMLDivElement
  private readonly doEl: HTMLDivElement
  private readonly spot: HTMLDivElement
  private readonly radio: HTMLDivElement
  private readonly radioText: HTMLElement
  private steps: Step[] = []
  private i = -1
  private open = false
  private cardOn = false
  private cardAt = 0
  private task: Task | null = null
  private taskN = 0
  private taskT = 0
  private nudged = false
  /** the nearest it's been to what's driven to (m) */
  private nearest = Infinity
  private okT = -1
  private spotT = 0
  // Hank's line typed out
  private line = ''
  private shown = 0
  private stood = 0
  private saying = false
  private queue: string[] = []
  private base = { left: 0, right: 0, up: 0, down: 0, zin: 0, zout: 0 }
  private mark = 0
  private treeAt: { x: number; z: number } | null = null
  private crateAt: { x: number; z: number } | null = null
  private hookLen = 0
  private reelAt = 0
  private placeT = 0
  private lastLesson: ReturnType<Tutorial['lesson']> = null

  constructor(private readonly h: TutorialHost) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st)
    this.card = document.createElement('div'); this.card.className = 'oth-tut-card'
    this.doEl = document.createElement('div'); this.doEl.className = 'oth-tut-do'
    this.spot = document.createElement('div'); this.spot.className = 'oth-tut-spot'; this.spot.innerHTML = '<i></i>'
    this.radio = document.createElement('div'); this.radio.className = 'oth-tut-hank'
    this.radio.innerHTML = `<i>${FACE}</i><div><small>Hank · on the radio</small><p></p></div>`
    this.radioText = this.radio.querySelector('p')!
    this.radio.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.hurry() })
    this.card.addEventListener('pointerdown', (e) => e.stopPropagation())
    document.body.append(this.card, this.doEl, this.spot, this.radio)
  }

  static get due(): boolean { try { return store.getItem(SEEN) !== 'done' } catch { return false } }
  get isOpen(): boolean { return this.open }
  /** a card is up (main: the keys held back, the mouse free) */
  get carding(): boolean { return this.cardOn }
  /** (the harness) where it is */
  get step(): { i: number; n: number; task: string | null; card: string | null; hank: string } | null {
    if (!this.open) return null
    return { i: this.i, n: this.steps.length, task: this.task?.text ?? null, card: this.cardOn ? this.steps[this.i]?.card?.title ?? null : null, hank: this.line }
  }
  /** THE QUEST LINE while it runs (Objectives' lesson): TUTORIAL · n / N, what to do, its marker */
  lesson(): { head: string; text: string; sub: string; target?: { x: number; y: number; z: number; label: string; kind: 'tower' | 'place'; near?: boolean; route?: boolean } } | null {
    if (!this.open) return null
    // (a card up before the first task: the line is the tutorial's already, never the tips')
    if (!this.task) return this.lastLesson ?? { head: 'Tutorial', text: 'Hank is on the radio', sub: '' }
    const total = this.steps.filter((s) => s.task).length
    const t = this.task.target?.() ?? undefined
    return (this.lastLesson = { head: `Tutorial · ${this.taskN} / ${total}`, text: this.task.text, sub: this.task.sub ?? '', target: t })
  }

  start(): void {
    try { store.setItem(SEEN, 'done') } catch { /* (not kept) */ }
    this.steps = this.script()
    this.i = -1; this.taskN = 0
    this.open = true
    this.queue = []
    document.body.classList.add('oth-guide', 'oth-tutorial')
    this.next()
  }
  skip(): void { this.end(false) }
  /** (the harness) on to the first step whose task or card matches */
  jump(re: RegExp): boolean {
    if (!this.open) return false
    const j = this.steps.findIndex((s, k) => k > this.i && re.test(s.task?.text ?? s.card?.title ?? ''))
    if (j < 0) return false
    if (this.cardOn) { this.cardOn = false; this.card.classList.remove('on'); document.body.classList.remove('oth-tut-carding'); this.h.hold(false) }
    this.task = null; this.okT = -1; this.doEl.classList.remove('on', 'ok')
    this.taskN += this.steps.slice(this.i + 1, j).filter((s) => s.task).length
    this.i = j - 1
    this.next()
    return true
  }

  /** the winch not taught yet: E isn't its key till then (main.ts) */
  get noWinch(): boolean { return this.open && this.steps.findIndex((s) => /^Aim the winch/.test(s.task?.text ?? '')) > this.i }
  private pastSaid = false

  /** Every key first (main.ts keyGate): false — held back (a card up: only its own keys) */
  gate(e: KeyboardEvent): boolean {
    // (a pedal pressed: they know W — no way made from here on is stuck, not waiting to be told)
    if (['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(e.code)) { if (e.type === 'keydown') { this.pedals.add(e.code); if (this.task?.drive) this.rolled = true } else this.pedals.delete(e.code) }
    if (!this.open || this.h.paused() || this.h.busy()) return true
    if (this.cardOn) {
      if (e.type === 'keydown' && !e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') && performance.now() - this.cardAt > 450) { e.preventDefault(); this.closeCard() }
      return e.code === 'Escape'
    }
    // (R on a tutorial's drive: back on the road — else it only rights the car where it is)
    if (e.type === 'keydown' && !e.repeat && e.code === 'KeyR' && this.task?.drive && this.okT < 0 && !this.h.onFoot()) {
      e.preventDefault(); this.stillT = 0; this.pushT = 0; this.rolled = false
      const to = this.task.target?.() ?? null
      this.h.rescue(to && { x: to.x, z: to.z }); this.stillAt = this.h.car()
      return false
    }
    if (e.type === 'keydown' && !e.repeat && this.saying && (e.code === 'Enter' || e.code === 'NumpadEnter')) this.hurry()
    return true
  }

  update(dt: number): void {
    const away = this.h.paused() || this.h.busy()
    for (const el of [this.radio, this.doEl, this.spot, this.card]) el.classList.toggle('away', away)
    // (the wheel or the map open: they're what to look at — the words out of their way, the ring on its slice kept)
    const over = this.h.wheelOpen() || this.h.mapOpen()
    // (the map's MARK / TELEPORT choice up: the line off it — on a phone's small map it lay on the TELEPORT button)
    this.radio.classList.toggle('over', over); this.doEl.classList.toggle('over', this.h.wheelOpen() || (this.h.mapOpen() && !!document.querySelector('.oth-map-pick')))
    // (the radio under the quest line, wherever the GPS's bar has pushed it — measured, twice a second; the top's
    //  middle is the game's own toasts')
    if (this.saying && (this.placeT -= dt) <= 0) {
      this.placeT = 0.5
      const q = document.querySelector('.oth-obj.on') as HTMLElement | null, b = q?.getBoundingClientRect()
      this.radio.style.top = `${Math.round(b && b.height > 0 ? b.bottom + 8 : innerHeight * 0.4)}px`
    }
    if (away) return
    // Hank's line: typed out, stood long enough to read, then the next
    if (this.saying) {
      if (this.shown < this.line.length) { this.shown = Math.min(this.line.length, this.shown + dt * 42); this.radioText.textContent = this.line.slice(0, Math.floor(this.shown)) }
      // (stood long enough to read — less when the next is waiting: a quick player isn't told the last step's words)
      else if ((this.stood += dt) > (this.queue.length ? Math.max(1.6, this.line.length * 0.03) : Math.max(2.8, 1.4 + this.line.length * 0.055))) {
        this.saying = false; this.radio.classList.remove('on')
        if (this.queue.length) this.speak(this.queue.shift()!)
      }
    }
    if (!this.open) return
    if (this.cardOn) return
    const t = this.task
    // (the next step once Hank's line is out and read a moment — he talks on over it, as Genshin's guide does)
    if (!t) { if (!this.queue.length && (!this.saying || (this.shown >= this.line.length && this.stood > 1.2))) this.next(); return }
    this.taskT += dt
    // the spotlight on its button (a phone's — or a PC's own), read 6 times a second
    if (this.okT < 0 && (this.spotT -= dt) <= 0) { this.spotT = 0.16; this.placeSpot(t) }
    if (this.okT >= 0) { if ((this.okT += dt) > 0.75) { this.okT = -1; this.doEl.classList.remove('on', 'ok'); this.task = null; this.next() } return }
    if (t.drive) this.watchDrive(t, dt)
    if (t.nudge && !this.nudged && this.taskT > t.nudge[0] && !(t.drive && this.rolled)) { this.nudged = true; this.say(t.nudge[1]) }
    // (THE WRONG WAY: 45 m further off than it's been — Hank says so; again only another 45 m on)
    const aim = t.target?.()
    if (aim?.route) {
      const c = this.h.car(), d = Math.hypot(aim.x - c.x, aim.z - c.z)
      if (d < this.nearest) this.nearest = d
      else if (d > this.nearest + 45 && !this.saying) { this.nearest = d; this.say("You're going away from the crate — follow the line on the map back to it.") }
    }
    if (t.back?.()) { this.task = null; this.taskN -= 2; this.i -= 2; this.next(true); return }
    if (t.done() || (t.giveUp !== undefined && this.taskT > t.giveUp)) {
      this.okT = 0
      this.doEl.classList.add('ok')
      this.spot.classList.remove('on', 'dim')
      this.h.sound('tick')
    }
  }

  /** Hank says a line (after what he's saying) */
  say(line: string): void { if (this.saying || this.queue.length) this.queue.push(line); else this.speak(line) }

  // ---------------------------------------------------------------------------------------------- the steps
  private next(quiet = false): void {
    this.i++
    if (this.i >= this.steps.length) { this.end(true); return }
    const s = this.steps[this.i]
    if (s.hank && !quiet) this.say(s.hank)
    // (already driving while Hank says hello: no card about W over the windscreen — the prompt below says the keys)
    if (s.card?.title === 'Driving' && !this.h.onFoot() && this.h.speed() > 3) { this.next(quiet); return }
    if (s.card) { this.showCard(s.card); return }
    if (s.task) { this.begin(s.task); return }
    if (s.end) this.end(true)
  }
  private begin(t: Task): void {
    this.task = t; this.taskN++; this.taskT = 0; this.nudged = false; this.nearest = Infinity; this.okT = -1
    t.start?.()
    this.mode = 'as told'; this.rolled = false; this.stillT = 0; this.pushT = 0; this.stillAt = this.h.car()
    this.prompt(t.keys ?? [], t.say ?? t.text)
    this.spotT = 0
    this.h.quest()
  }
  private prompt(keys: Key[], say: string): void {
    this.doEl.innerHTML = `${keys.map((x) => k(x)).join('')}<span>${say}</span>`
    this.doEl.classList.remove('ok', 'on'); void this.doEl.offsetWidth; this.doEl.classList.add('on')
  }
  /** A DRIVE WATCHED (2026-12-25 — played as a newcomer: W alone, 60 km/h into the tree by the first crate at 0:15, wedged there, R only
   *  righting the car where it stood and Hank saying "Hold W"): S asked for while it comes in too fast; no way made in STUCK s
   *  once it has rolled — R puts it back on the road (always, on these drives). */
  private mode: 'as told' | 'slow' | 'stuck' = 'as told'
  private rolled = false
  private stillT = 0
  private stillAt = { x: 0, z: 0 }
  /** the pedals held now; how long they've been pressed with no way made (s) */
  private readonly pedals = new Set<string>()
  private pushT = 0
  private watchDrive(t: Task, dt: number): void {
    if (this.h.onFoot()) return
    const c = this.h.car(), v = this.h.speed(), to = t.target?.(), d = to ? Math.hypot(to.x - c.x, to.z - c.z) : Infinity
    if (v > 3) this.rolled = true
    if (Math.hypot(c.x - this.stillAt.x, c.z - this.stillAt.z) > STUCK_M) { this.stillAt = c; this.stillT = 0; this.pushT = 0 } else if (this.rolled) { this.stillT += dt; if (this.pedals.size) this.pushT += dt }
    const slow = d < (t.drive?.slow ?? 0) && v > (this.mode === 'slow' ? 6 : 9)
    // (stopped on the road to read or look round isn't stuck: off it, or the pedals pressed and nothing come of it)
    const mode = this.stillT > STUCK_S && (this.pushT > PUSH_S || this.h.astray()) && !this.h.touch ? 'stuck' : slow && !this.h.touch ? 'slow' : 'as told'
    if (mode === this.mode) return
    this.mode = mode
    if (mode === 'stuck') { this.prompt(['R'], 'Stuck? Back on the road'); this.say('Wedged? Press R — back on the road you go.') }
    else if (mode === 'slow') this.prompt(['S'], 'Brake — slow down')
    else this.prompt(t.keys ?? [], t.say ?? t.text)
  }
  private showCard(c: Card): void {
    this.cardOn = true; this.cardAt = performance.now()
    this.h.hold(true)
    this.card.innerHTML = `<div class="pane"><div class="hd"><small>Tutorial</small><b>${c.title}</b></div><div class="art">${c.art}</div><ul>${c.lines.map((l) => `<li>${l}</li>`).join('')}</ul><div class="ft"><button type="button">Got it</button></div></div>`
    this.card.querySelector('button')!.addEventListener('click', () => this.closeCard())
    this.card.classList.add('on')
    this.h.sound('card')
    // (the cursor free for GOT IT — the game's own release: a lock lost otherwise is Esc, the pause menu)
    document.body.classList.add('oth-tut-carding')
    releaseMouse()
  }
  private closeCard(): void {
    if (!this.cardOn) return
    this.cardOn = false
    this.card.classList.remove('on')
    document.body.classList.remove('oth-tut-carding')
    this.h.hold(false)
    this.next()
  }
  private end(completed: boolean): void {
    if (!this.open) return
    this.open = false
    if (this.cardOn) { this.cardOn = false; this.card.classList.remove('on'); document.body.classList.remove('oth-tut-carding'); this.h.hold(false) }
    this.task = null
    this.doEl.classList.remove('on', 'ok')
    this.spot.classList.remove('on', 'dim')
    this.h.allowHank(false)
    if (!completed) { this.queue = []; this.saying = false; this.radio.classList.remove('on') }
    document.body.classList.remove('oth-guide', 'oth-tutorial')
    try { store.setItem(SEEN, 'done') } catch { /* (not kept) */ }
    this.h.onEnd(completed)
  }
  private placeSpot(t: Task): void {
    const s0 = this.h.touch ? t.spot : t.spotPc, sel = typeof s0 === 'function' ? s0() : s0
    const el = sel ? (document.querySelector(sel) as HTMLElement | null) : null
    const r = el && el.getClientRects().length ? el.getBoundingClientRect() : null
    if (!r || r.width < 2 || getComputedStyle(el!).visibility === 'hidden') { this.spot.classList.remove('on', 'dim'); return }
    const p = 6
    this.spot.style.left = `${r.left - p}px`; this.spot.style.top = `${r.top - p}px`
    this.spot.style.width = `${r.width + 2 * p}px`; this.spot.style.height = `${r.height + 2 * p}px`
    this.spot.classList.toggle('up', r.bottom > innerHeight * 0.72)
    // (the minimap, top left: the quest line is under it — the tag beside it instead)
    this.spot.classList.toggle('side', r.top < innerHeight * 0.3 && r.right < innerWidth * 0.4)
    ;(this.spot.firstChild as HTMLElement).textContent = this.h.touch ? 'Tap' : 'Click'
    this.spot.classList.add('on')
    this.spot.classList.toggle('dim', !!t.dim && this.h.speed() < 1.5)
  }
  private speak(line: string): void {
    this.line = line; this.shown = 0; this.stood = 0; this.saying = true; this.placeT = 0
    this.radioText.textContent = ''
    this.radio.classList.remove('on'); void this.radio.offsetWidth; this.radio.classList.add('on')
    this.h.sound('radio')
  }
  private hurry(): void {
    if (!this.saying) return
    if (this.shown < this.line.length) { this.shown = this.line.length; this.radioText.textContent = this.line }
    else this.stood = 1e3
  }

  // ---------------------------------------------------------------------------------------------- the script
  private script(): Step[] {
    const H = this.h, T = H.touch, tw = H.tower()
    const at = (p: { x: number; z: number } | null, label: string, kind: 'tower' | 'place' = 'place') => (p ? { x: p.x, y: H.height(p.x, p.z) + (kind === 'tower' ? 15 : 3), z: p.z, label, kind, near: kind === 'place' } : null)
    const crateMark = () => { const m = at(H.crateSpot() ?? this.crateAt, 'Crate'); return m && { ...m, route: true } }
    const moved = () => { const m = H.moved(), b = this.base; return { lr: m.left - b.left + m.right - b.right, z: m.zin - b.zin + m.zout - b.zout, ud: m.up - b.up + m.down - b.down } }
    // (the crate on the way: ~70 m along the GPS's line to the tower — a tree within the winch's reach, if one's near)
    let crate = H.along(70), crateD = 70
    // (on open ground — no tree within 7 m: the ring is driven into, not threaded — and one in the winch's reach)
    for (const d of [70, 80, 60, 90, 100, 110, 120, 130]) { const p = H.along(d); if (H.tree(p.x, p.z, 7)) continue; if (H.tree(p.x, p.z, 18)) { crate = p; crateD = d; break } }
    // (the tree to winch to: AHEAD, up the road — Hank is sent off home first)
    const winchTree = () => {
      const c = H.car()
      for (const ah of [14, 20, 8, 26]) { const a = H.along(crateD + ah), tr = H.tree(a.x, a.z, 12); if (tr && Math.hypot(tr.x - c.x, tr.z - c.z) < 23 && Math.hypot(tr.x - c.x, tr.z - c.z) > 5) return tr }
      return H.tree(c.x, c.z, 24) ?? H.tree(c.x, c.z, 150)
    }
    const fresh = H.cratesOpened() === 0
    const drive: Card = T
      ? { title: 'Driving', art: col(`<div style="display:flex;gap:8px">${pad('◀')}${pad('▶')}</div>`, 'Steer') + `<span class="oth-tut-arrow">·</span>` + col(`<div style="display:flex;gap:8px">${pad('BRAKE', 'sq')}${pad('GAS', 'sq hot')}</div>`, 'Brake · drive'),
        lines: ['Hold <b>GAS</b> to drive. <b>BRAKE</b> stops you — hold it at a stop to reverse.', 'The arrows on the left steer. Drag anywhere else to look around; pinch to zoom.'] }
      : { title: 'Driving', art: col(`<div class="oth-tut-grid"><span></span>${k('W', 'hot')}<span></span>${k('A')}${k('S')}${k('D')}</div>`, 'Drive · steer') + col(`<div style="display:flex;gap:6px">${k('Mouse')}${k('Wheel')}</div>`, 'Look · zoom'),
        lines: ['<b>W</b> drives. <b>S</b> brakes — hold it at a stop to reverse. <b>A</b> and <b>D</b> steer.', 'Move the mouse to look round; the mouse wheel zooms.'] }
    const wheel: Card = {
      title: 'The wheel',
      art: col(T ? pad('◎', 'hot') : k('Q', 'hot'), T ? 'The wheel — top right' : 'Opens the wheel') + `<span class="oth-tut-arrow">➜</span>` + col(`<div style="display:flex;gap:6px">${k('Call Hank', 'hot')}${k('Winch')}${k('Car')}</div>`, 'Pick one'),
      lines: ['Everything you can call or use is on the wheel — Hank, the winch, your car, repairs.', 'Hank comes to you anywhere: repairs, petrol, kits and cans at half the garage\'s price.'],
    }
    const winch: Card = {
      title: 'The winch',
      art: col(T ? k('Winch', 'hot') : k('E', 'hot'), T ? 'Wheel › Winch' : 'Aim') + `<span class="oth-tut-arrow">➜</span>` + col(k(T ? 'Tap' : 'Click'), 'A tree') + `<span class="oth-tut-arrow">➜</span>` + col(T ? k('Winch in', 'hot') : k('E', 'hot'), 'Pull') + `<span class="oth-tut-arrow">➜</span>` + col(T ? k('Unhook') : k('Hold E'), 'Let go'),
      lines: ['Stuck in a bog or on a slope? Hook the winch to a tree, a stump or a friend\'s car and it pulls you out.', T ? 'Wheel › WINCH, tap a tree, then Wheel › WINCH IN to pull. Wheel › UNHOOK lets go.' : '<b>E</b> to aim, click a tree to hook, <b>E</b> to pull — <b>hold E</b> to unhook.'],
    }
    const regions: Card = {
      title: 'Regions & teleport',
      art: col(k('Tower', 'hot'), 'Climb') + `<span class="oth-tut-arrow">➜</span>` + col(k('Fog lifts'), 'Its land on the map') + `<span class="oth-tut-arrow">➜</span>` + col(`<div style="display:flex;flex-direction:column;gap:3px">${k('◆ Mark')}${k('➜ Teleport', 'hot')}</div>`, T ? 'Tap its tower on the map' : 'Click its tower on the map'),
      lines: ['Every tower you climb lifts the fog off its land: its places on the map, and ◆ for the survey.', `A tower you've climbed turns amber on the map: ${T ? 'tap' : 'click'} it and choose <b>TELEPORT</b> — you and your car, at that tower at once.`],
    }
    const steps: Step[] = [
      { hank: `Morning, ranger! Hank here — I keep this valley's cars going. ${tw.name} is up the road; let's get you ready for it.` },
      { card: drive },
      fresh
        ? { task: { text: 'Drive to the yellow circle', sub: 'A crate waits in it — follow the line on the map', drive: { slow: 45 }, keys: T ? [] : ['W', 'A', 'S', 'D'], say: T ? 'Hold GAS — the arrows steer' : 'Drive · brake with S · steer', spot: '[data-k="gas"]', start: () => { if (!this.crateAt) H.crate(crate.x, crate.z); this.crateAt = crate }, target: () => crateMark(), done: () => H.crateNear(), nudge: [25, T ? 'Hold GAS to get her rolling — the arrows steer.' : 'Hold W to get her rolling — A and D steer.'] } }
        : {},
      fresh
        ? { hank: 'Crates like that are all over — money for the garage.', task: { text: 'Stop and open the crate', keys: T ? [] : ['S', 'E'], say: T ? 'BRAKE, then tap OPEN CRATE' : 'Brake · open the crate', spot: '.oth-crate-btn', spotPc: '.oth-crate-btn', target: () => crateMark(), done: () => H.cratesOpened() > 0,
            // (ROLLED PAST IT, out of its reach — 2026-12-25, firstten.mjs: the line still said E, and E was the winch: stuck)
            back: () => { const past = !H.crateNear() && H.cratesOpened() === 0; if (past && !this.pastSaid) { this.pastSaid = true; this.say(T ? 'You rolled past it — hold REVERSE, back into the circle.' : 'You rolled past it — hold S and back up into the circle.') } return past } } }
        : {},
      { card: wheel },
      { task: { text: 'Call Hank from the wheel', sub: 'He drives out to you', keys: T ? [] : ['Q'], say: T ? 'Tap the wheel, then CALL HANK' : 'Q — then CALL HANK', spot: () => (H.wheelOpen() ? '.oth-wheel [data-id="hank"]' : '.oth-menubtn'), spotPc: () => (H.wheelOpen() ? '.oth-wheel [data-id="hank"]' : '.oth-menubtn'), dim: true, start: () => H.allowHank(true), done: () => H.hank() !== 'off', nudge: [20, T ? 'The round button top right — then Call Hank.' : 'Q opens the wheel — pick Call Hank.'] } },
      { hank: "On my way. Have a look round while I drive over.", task: { text: 'Look around', sub: 'While Hank drives over', keys: T ? [] : ['Mouse', 'Wheel'], say: T ? 'Drag to look · pinch to zoom' : 'Look round · zoom', giveUp: 45, start: () => { this.base = { ...H.moved() } }, done: () => { const m = moved(); return m.lr > 240 || (m.lr > 120 && (m.z > 0 || m.ud > 40)) } } },
      { task: { text: 'Wait for Hank', sub: 'He comes down the road ahead', say: 'Hank is on his way', done: () => H.hank() === 'ready' || H.hank() === 'working' || H.hank() === 'off', giveUp: 150 } },
      { hank: "Here I am. Repairs, petrol, kits, cans — call me anywhere, half the garage's price. Take what you need, then send me off.", task: { text: "Send Hank off", sub: 'Repair if you like — then DONE', keys: T ? [] : ['N'], say: T ? 'Tap DONE on Hank\'s card' : 'N — done', spot: '.oth-hankcall .oth-event-acts button:last-child', spotPc: '.oth-hankcall .oth-event-acts button:last-child', done: () => H.hank() !== 'ready' && H.hank() !== 'working', nudge: [25, T ? 'Tap DONE on my card.' : 'Press N — done.'] } },
      { hank: "One more thing before the tower — the winch. Try it on that tree.", card: winch },
      { task: { text: 'Aim the winch', keys: T ? [] : ['E'], say: T ? 'Wheel › WINCH' : 'E — aim the winch', spot: () => (H.wheelOpen() ? '.oth-wheel [data-id="winch"]' : '.oth-menubtn'), start: () => { this.treeAt = winchTree() }, target: () => at(this.treeAt, 'Tree'), done: () => H.winch().state !== 'stowed', nudge: [20, T ? 'Open the wheel and pick WINCH.' : 'Press E — in the car.'], giveUp: 60 } },
      { task: { text: 'Hook the marked tree', sub: 'Within 25 m — drive nearer if it says too far', say: T ? 'Tap the tree' : 'Click the tree', target: () => at(this.treeAt, 'Tree'), done: () => { const w = H.winch(); if (w.state === 'hooked') this.hookLen = w.len; return w.state === 'hooked' && (w.on === 'tree' || w.on === 'stump') },
        // (the aim put away — a right click, E again: back to the step that says how to aim. Before 2026-12-25 it said
        //  "click the tree" for ever, with nothing to click with; and never held longer than a minute by it)
        back: () => H.winch().state === 'stowed', nudge: [15, T ? 'Tap the marked tree — drag to look round to it.' : 'Point at the marked tree and left-click it.'], giveUp: 60 } },
      { task: { text: 'Pull yourself to it', keys: T ? [] : ['E'], say: T ? 'Wheel › WINCH IN' : 'E — pull', spot: () => (H.wheelOpen() ? '.oth-wheel [data-id="winch"]' : '.oth-menubtn'), start: () => { this.reelAt = 0 }, done: () => { const w = H.winch(); if (w.reel && !this.reelAt) this.reelAt = performance.now(); return w.state !== 'hooked' || w.len < this.hookLen - 1.5 || (this.reelAt > 0 && performance.now() - this.reelAt > 1200) }, giveUp: 45 } },
      { task: { text: 'Unhook the winch', keys: T ? [] : ['Hold E'], say: T ? 'Wheel › UNHOOK' : 'Hold E — unhook', spot: () => (H.wheelOpen() ? '.oth-wheel [data-id="unhook"]' : '.oth-menubtn'), done: () => H.winch().state === 'stowed', giveUp: 30 } },
      { hank: `That's the winch. Now — ${tw.name}. Follow the marker; the GPS has the way.`, task: { text: `Drive to ${tw.name}`, sub: 'Follow the GPS', drive: { slow: 30 }, target: () => at(tw, tw.name, 'tower'), done: () => { const c = H.onFoot() ? H.me() : H.car(); return Math.hypot(c.x - tw.x, c.z - tw.z) < 14 } } },
      { task: { text: 'Get out of the car', keys: T ? [] : ['F'], say: T ? 'Tap the door button' : 'F — get out', spot: '.oth-door', done: () => H.onFoot() } },
      { hank: 'Up you go. From the top you survey the land.', task: { text: `Climb ${tw.name}`, sub: 'Walk to the ladder', keys: T ? [] : ['F'], say: T ? 'Walk to the ladder — tap the button' : 'At the ladder: F — climb', spot: '.oth-door', target: () => at(tw, 'Ladder', 'place'), done: () => H.climb() >= 1 || H.unlocked() } },
      { task: { text: `Climb ${tw.name}`, sub: 'Up the ladder', say: 'Climbing…', done: () => H.climb() === 2 || H.unlocked(), back: () => H.climb() === 0 && !H.unlocked() } },
      { task: { text: 'Survey the land', say: 'Watch the fog lift', done: () => H.unlocked() } },
      { hank: 'There she goes — the fog\'s off. That\'s your land now.', card: regions },
      { task: { text: 'Climb down', keys: T ? [] : ['F'], say: T ? 'Tap the button' : 'F — climb down', spot: '.oth-door', done: () => H.climb() === 0 } },
      { task: { text: 'Open the map', keys: T ? [] : ['M'], say: T ? 'Tap the minimap' : 'M — the map', spot: '.oth-radar', spotPc: '.oth-radar', dim: true, done: () => H.mapOpen() } },
      { task: { text: 'Teleport', sub: T ? `Tap ${tw.name}'s amber tower — TELEPORT` : `Click ${tw.name}'s amber tower — TELEPORT`, say: T ? 'Tap the amber tower → TELEPORT' : 'Click the amber tower → TELEPORT', start: () => { this.mark = H.teleports() }, done: () => H.teleports() > this.mark, nudge: [30, T ? `Tap the amber tower on the map — ${tw.name} — then TELEPORT. Pinch to zoom in.` : `Click the amber tower on the map — ${tw.name} — then TELEPORT. The wheel zooms in.`] } },
      { hank: "That's the job, ranger. Climb every tower, find every place — the whole country's out there. I'm on the wheel if you need me.", end: true },
    ]
    return steps.filter((s) => s.hank || s.card || s.task || s.end)
  }
}
