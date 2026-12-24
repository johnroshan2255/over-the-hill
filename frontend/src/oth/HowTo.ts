import { store } from '../store'
import { MOTO_ON } from './features'
/**
 * HOW TO PLAY (2026-11-29 — the user: "I don't know what to do"; "the how-to-play thing, they can skip it, like in all
 * games before they start, they teach"; CrazyGames' onboarding guideline: in the game, skippable, pictures over text,
 * the controls shown): four cards — explore, the survey notes, the tower, money and repairs — and the controls for
 * this device (keys, or the pads). Shown the first time a game starts (`oth.howto` — kept), and from the title and
 * the pause menu. LET'S GO, SKIP, a tap outside it or ANY key closes it — a driving key goes on to the car (CrazyGames:
 * no extra click between PLAY and the game; the player who just presses W is driving).
 */
const SEEN = 'oth.howto'

const ICON: Record<string, string> = {
  explore: '<path d="M3 17l4-9 5 6 3-4 6 7z M8 5.5a1.6 1.6 0 1 0 .01 0"/>',
  notes: '<path d="M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4"/><path d="M4.5 7.5l1 1 2-2" />',
  tower: '<path d="M8 21l2-12h4l2 12 M9 13h6 M8.5 17h7 M7 9h10l-1-4H8z M12 5V2"/>',
  money: '<path d="M12 3l4 5-4 13-4-13z M8 8h8"/><path d="M17 15l4 4 M19 13l-4 4 2 2 4-4"/>',
}
const CARDS: [string, string, string][] = [
  ['explore', 'Explore', `The valley is under fog. Drive anywhere — ${MOTO_ON ? 'car, bike' : 'in the car'} or on foot.`],
  ['notes', 'Fill the notes', 'In each region, visit places and drive around. Your notes fill up (J).'],
  ['tower', 'Climb the tower', 'Notes done? Climb the region\'s tower — the fog clears, the map opens.'],
  ['money', 'Earn & repair', 'Every find pays ◆. Fix the car at a shop or with a repair kit. Buy new cars.'],
]

const PRIVACY = `<h3>Privacy</h3>
<p>Your game — the journey, money, cars, settings — is saved in this browser. On CrazyGames, CrazyGames saves it: signed in, with your account, so it follows you to any computer. We don't get a copy.</p>
<p>In <b>co-op</b> our game server keeps what it needs to run the sessions: the name you play under (your CrazyGames username when you're signed in), your sessions and what you earn in them, the chat you send (typed or quick phrases, filtered) while a session runs, reports players make (with the last lines the reported player typed), and your IP address for a short while to stop abuse. None of it is sold or shared, and nothing is used for advertising.</p>
<p>So we can fix slow loading, low frame rates and errors, the game sends our server a small <b>performance report</b> about once a minute: loading time, frame rate, errors, where in the valley a slowdown happened, your car, solo or co-op, and your browser, system, graphics card, screen, memory, language and time zone (from which we guess the country). It has no name in it, only a random number made new each time the game loads.</p>
<p>NEW GAME erases your save. CrazyGames' own privacy policy covers their site, their account and any ads they show.</p>`

const CREDITS = `<h3>Credits</h3>
<p><b>Engine recordings</b> (CC BY 4.0, freesound.org — cut, levelled and pitch-tracked): "Idle and Rev - Engine" by wikusv · "1951 Mercury — turnover and cold start" and "1953 Studebaker — starts, rev and idle" by lonemonk · "20050821.engine.VWGolf" by dobroide. The other engines (CC0): romanholtwick, Therancher01, inspire153, jodybruchon, craigsmith, kyles, TRP, Ears68, vumseplutten1709, dobrymolodec, Evilmikie, Alex_hears_things; gear levers: mtsmith89, conicity.</p>
<p><b>Sound</b>: Joseph Sardin and Le tiroir du fond (BigSoundBank) · Kenney. <b>Music</b>: "Etirwer" by Kistol, "In the middle of nowhere" by Centurion_of_war (OpenGameArt); the film's and the World Tree's scores written in code.</p>
<p><b>Textures</b>: ambientCG (CC0). <b>Character base</b>: Quaternius (CC0); moves from Mixamo and our own. <b>Fonts</b>: Anton, Barlow Condensed (SIL OFL). <b>Built with</b> PlayCanvas, Rapier, naga, Draco.</p>`

export class HowTo {
  private readonly root: HTMLDivElement
  private onClose: (() => void) | null = null
  private readonly onKey = (e: KeyboardEvent) => {
    if (!this.isOpen || e.repeat || ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return
    // (Enter, Space, Esc: taken — Esc would open the pause menu; any other key closes it and goes on: W drives)
    if (['Enter', 'Space', 'Escape', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); e.stopPropagation() }
    this.close()
  }

  constructor(private readonly touch: () => boolean) {
    this.root = document.createElement('div')
    this.root.className = 'oth-howto'
    document.body.appendChild(this.root)
    window.addEventListener('keydown', this.onKey, true)
    // (a tap outside the box: closed)
    this.root.addEventListener('pointerdown', (e) => { if (e.target === this.root) { e.preventDefault(); e.stopPropagation(); this.close() } })
  }

  get isOpen(): boolean { return this.root.classList.contains('on') }
  /** Not seen yet in this browser (the first game: shown before it starts). */
  static get due(): boolean { try { return store.getItem(SEEN) !== '1' } catch { return false } }

  open(onClose?: () => void): void {
    this.onClose = onClose ?? null
    const t = this.touch()
    const keys: [string, string][] = t
      ? [['◀ ▶', 'Steer'], ['GAS · BRAKE', 'Drive'], ['Drag', 'Look'], ['Door', 'Get out / in'], ['☰', 'Menu']]
      : [['W A S D', 'Drive / walk'], ['Mouse', 'Look'], ['F', 'Get out / in · climb'], ['Space', 'Handbrake'], ['M', 'Map'], ['B', 'Your cars & items'], ['J', 'Notes'], ['Q', 'Menu']]
    this.root.innerHTML = `<div class="hw-box"><h2>How to play</h2>
      <div class="hw-cards">${CARDS.map(([ic, title, text], i) => `<div class="hw-card"><i>${i + 1}</i><svg viewBox="0 0 24 24">${ICON[ic]}</svg><b>${title}</b><span>${text}</span></div>`).join('')}</div>
      <div class="hw-keys">${keys.map(([k, what]) => `<span><kbd>${k}</kbd>${what}</span>`).join('')}</div>
      <div class="hw-go"><button class="hw-legal">Privacy &amp; credits</button><button class="hw-skip">Skip</button><button class="hw-start">Let's go</button></div></div>`
    for (const b of this.root.querySelectorAll('button')) b.addEventListener('click', (e) => { e.stopPropagation(); if (b.classList.contains('hw-legal')) this.about(onClose); else this.close() })
    this.root.classList.add('on')
    document.body.classList.add('oth-howto-open')
  }

  /** PRIVACY & CREDITS (2026-12-10 — CrazyGames: a game that keeps more than their SDK does tells its players so; the
   *  CC-BY recordings' authors shown to players, as their licence asks): from How to play and the title. */
  about(onClose?: () => void): void {
    this.onClose = onClose ?? this.onClose
    this.root.innerHTML = `<div class="hw-box hw-about"><h2>Privacy &amp; credits</h2>
      <div class="hw-cols"><div>${PRIVACY}</div><div>${CREDITS}</div></div>
      <div class="hw-go"><button class="hw-start">Back</button></div></div>`
    for (const b of this.root.querySelectorAll('button')) b.addEventListener('click', (e) => { e.stopPropagation(); this.close() })
    this.root.classList.add('on')
    document.body.classList.add('oth-howto-open')
  }

  close(): void {
    if (!this.isOpen) return
    this.root.classList.remove('on')
    document.body.classList.remove('oth-howto-open')
    try { store.setItem(SEEN, '1') } catch { /* (not kept) */ }
    const f = this.onClose
    this.onClose = null
    f?.()
  }
}
