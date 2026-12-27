import './daily.css'
import { vehicleDef } from '../gameplay/vehicle/catalogue'
import { owns, type Journal } from '../journal'
import { carPicture } from '../ui/Garage'

/**
 * THE 7-DAY BONUS (2026-12-27 — the user: "a 7 day daily bonus … first day 50, second day 100 and so on, on the 7th day he
 * will get a car … once the user selects his car and loads, before the helper, we show a banner and a button to claim, and
 * will show all gifts; once he closes it the helper will show; and he can open it by a button on top right").
 *
 *  - One gift a calendar day (the player's own midnight): ◆ 50 … 300, then a CAR — the first of PRIZES not theirs yet
 *    (all theirs: ◆ 1000). A day missed costs nothing: the next gift waits. After the seventh it's over, its button gone.
 *  - KEPT in the journal (`daily`: how many taken, the day of the last) — through store.ts, so on CrazyGames with the
 *    player's account; a NEW GAME starts it again, as it does the money.
 *  - IT OPENS BY ITSELF as a game starts with a gift to take (a new player's: once the car's chosen, before the helper) —
 *    solo only, never under automation but with ?daily=1; ?daily=0: never there. The button (or 0) any time.
 *  - The clock set back gives nothing (a day later than the last is asked for).
 * No cost in play: nothing runs a frame; the button looked at every 2 s. daily.mjs.
 */
export const DAILY_COINS = [50, 100, 150, 200, 250, 300] as const
export const DAILY_DAYS = 7, DAILY_ALL_OWNED = 1000
const PRIZES = ['wayfarer', 'gelande', 'guardian', 'forty', 'wagon63', 'bronc', 'sierra', 'offroader']

/** The day where the player is (days since 1970, local). */
export const localDay = (ms = Date.now()): number => Math.floor((ms - new Date(ms).getTimezoneOffset() * 60000) / 86_400_000)
export function dailyPrize(j: Journal): string | null { return PRIZES.find((id) => !owns(j, id)) ?? null }
export function dailyState(j: Journal, day = localDay()): { taken: number; ready: boolean; over: boolean } {
  const taken = j.daily?.n ?? 0, over = taken >= DAILY_DAYS
  return { taken, over, ready: !over && day > (j.daily?.day ?? -1) }
}
/** Today's gift taken into the journal: what it was, null: none to take. */
export function takeDaily(j: Journal, day = localDay()): { coins: number; car: string | null } | null {
  const s = dailyState(j, day)
  if (!s.ready) return null
  const last = s.taken === DAILY_DAYS - 1, car = last ? dailyPrize(j) : null, coins = last ? (car ? 0 : DAILY_ALL_OWNED) : DAILY_COINS[s.taken]
  j.daily = { n: s.taken + 1, day }
  j.coins += coins
  if (car) j.cars = [...(j.cars ?? []), car]
  return { coins, car }
}

export interface DailyHost {
  journal: () => Journal
  /** may the button open it now (no menu, no map, not in the garage …) */
  may: () => boolean
  onOpen: () => void
  onClose: () => void
  /** taken: kept, the counter, the sound */
  taken: (coins: number, car: string | null) => void
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
const GIFT = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 8h9v4H2zM13 8h9v4h-9zM3 13.5h8V22H3zM13 13.5h8V22h-8z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M12 7.500C10.500 4 9 2.800 7.300 2.800a2.300 2.300 0 0 0 0 4.700zM12 7.500c1.500-3.500 3-4.700 4.700-4.700a2.300 2.300 0 0 1 0 4.700z"/></svg>'
const COIN = '<svg viewBox="0 0 48 40" aria-hidden="true"><g stroke="#8a5512" stroke-width="1.600"><path fill="#d98a1e" d="M3 27v5c0 2.800 5 5 11 5s11-2.200 11-5v-5z"/><ellipse cx="14" cy="27" rx="11" ry="5" fill="#ffc653"/><path fill="#d98a1e" d="M23 25v6c0 2.800 5 5 11 5s11-2.200 11-5v-6z"/><ellipse cx="34" cy="25" rx="11" ry="5" fill="#ffc653"/><path fill="#d98a1e" d="M12 11v7c0 2.800 5 5 11 5s11-2.200 11-5v-7z"/><path fill="none" d="M12 14.500c0 2.800 5 5 11 5s11-2.200 11-5"/><ellipse cx="23" cy="11" rx="11" ry="5" fill="#ffd676"/></g></svg>'
const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.500" aria-hidden="true"><path d="M4 12.500l5.500 5.500L20 6.500"/></svg>'

export class Daily {
  isOpen = false
  private root: HTMLElement | null = null
  private after: (() => void) | null = null
  /** what was just taken (the screen says it) */
  private got: { coins: number; car: string | null } | null = null
  private readonly btn = el('button', 'oth-dailybtn')
  private is = ''

  constructor(private readonly h: DailyHost) {
    this.btn.innerHTML = `${GIFT}<span>Daily bonus</span><kbd>0</kbd>`
    this.btn.title = 'Daily bonus ( 0 )'
    this.btn.addEventListener('click', (e) => { e.stopPropagation(); this.btn.blur(); if (this.h.may()) this.open() })
    this.btn.addEventListener('pointerdown', (e) => e.stopPropagation())
    document.body.append(this.btn)
    this.look()
    setInterval(() => this.look(), 2000)
    window.addEventListener('keydown', (e) => {
      const typing = /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement)?.tagName ?? '')
      if (!this.isOpen) {
        if (e.code === 'Digit0' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typing && !dailyState(this.h.journal()).over && this.h.may()) { e.preventDefault(); e.stopImmediatePropagation(); this.open() }
        return
      }
      if (document.querySelector('.oh-front')) return
      // (nothing under it hears a key; Tab and Space keep the buttons' own)
      e.stopImmediatePropagation()
      if (e.repeat) return
      if (e.code === 'Escape' || e.code === 'Digit0') { e.preventDefault(); this.close() }
      else if (e.code === 'Enter') { e.preventDefault(); this.main() }
    }, true)
  }

  /** As a game starts: opened if there's a gift to take, `then` once it's closed — else at once. */
  first(then: () => void): void {
    if (this.isOpen || !dailyState(this.h.journal()).ready) { then(); return }
    this.after = then
    this.open()
  }

  open(): void {
    if (this.isOpen) return
    this.isOpen = true; this.got = null
    this.root = el('div', 'db')
    this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-label', '7 day daily bonus')
    for (const t of ['pointerdown', 'pointermove', 'wheel', 'touchstart', 'touchmove'] as const) this.root.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
    document.body.append(this.root)
    document.body.classList.add('oth-daily')
    this.h.onOpen()
    this.draw()
  }

  close(): void {
    if (!this.isOpen) return
    this.isOpen = false
    this.root?.remove(); this.root = null
    document.body.classList.remove('oth-daily')
    this.look()
    const f = this.after
    this.after = null
    this.h.onClose()
    f?.()
  }

  /** the big button: the gift taken, then on to the game */
  private main(): void {
    if (!dailyState(this.h.journal()).ready) { this.close(); return }
    this.got = takeDaily(this.h.journal())
    if (this.got) this.h.taken(this.got.coins, this.got.car)
    this.look()
    this.draw()
  }

  private look(): void {
    const s = dailyState(this.h.journal()), is = s.over ? 'over' : s.ready ? 'ready' : 'wait'
    if (is === this.is) return
    this.is = is
    this.btn.classList.toggle('off', s.over)
    this.btn.classList.toggle('ready', s.ready)
  }

  private draw(): void {
    const R = this.root
    if (!R) return
    const j = this.h.journal(), s = dailyState(j), just = this.got, prize = just?.car ?? (s.over ? null : dailyPrize(j)), def = prize ? vehicleDef(prize) : null
    const box = el('div', 'db-box'), head = el('header', 'db-head'), x = el('button', 'db-x', '×')
    x.setAttribute('aria-label', 'Close'); x.addEventListener('click', () => this.close())
    const name = el('div', 'db-name')
    name.innerHTML = `<i>${GIFT}</i><h2><em>7 day</em> daily bonus</h2><p>Come back each day — every gift is bigger</p>`
    head.append(name)
    if (def) {
      const c = el('figure', 'db-prize'), im = el('img', ''), cap = el('figcaption', '')
      im.src = carPicture(def.id, null) ?? ''; im.alt = def.name
      cap.innerHTML = just?.car ? '<b>It’s yours!</b>' : '<b>Day 7 — a free car</b>'
      cap.append(el('span', '', def.name))
      c.append(im, cap); head.append(c)
    }
    const row = el('ol', 'db-days')
    for (let d = 0; d < DAILY_DAYS; d++) {
      const done = d < s.taken, now = d === s.taken && s.ready, li = el('li', `${done ? 'done' : ''}${now ? ' now' : ''}${d === 6 ? ' car' : ''}${just && d === s.taken - 1 ? ' just' : ''}`)
      li.append(el('small', '', `Day ${d + 1}`))
      if (d === 6 && def) { const im = el('img', ''); im.src = carPicture(def.id, null) ?? ''; im.alt = ''; li.append(im, el('b', '', 'Free car')) }
      else { const i = el('i', ''); i.innerHTML = COIN; li.append(i, el('b', '', String(d === 6 ? DAILY_ALL_OWNED : DAILY_COINS[d]))) }
      if (done) { const t = el('span', 'db-tick'); t.innerHTML = TICK; li.append(t) }
      row.append(li)
    }
    const go = el('button', `db-go${s.ready ? '' : ' play'}`)
    if (s.ready) { go.innerHTML = GIFT; go.append(`Claim day ${s.taken + 1}`) } else go.append('Let’s drive')
    go.addEventListener('click', () => this.main())
    const what = just ? (just.car ? `${vehicleDef(just.car).name} unlocked — press B any time to drive it` : `+${just.coins} ◆ added${s.over ? '' : ` — day ${s.taken + 1} opens tomorrow`}`)
      : s.ready ? 'Miss a day? Your next gift waits for you' : `Day ${s.taken + 1} opens in ${untilMidnight()}`
    const note = el('p', 'db-note', what)
    note.setAttribute('role', 'status')
    box.append(x, head, row, go, note)
    R.replaceChildren(box)
    go.focus({ preventScroll: true })
  }
}

function untilMidnight(): string {
  const n = new Date(), m = Math.max(1, Math.ceil((new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).getTime() - n.getTime()) / 60000))
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`
}
