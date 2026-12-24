import { store } from '../store'
/**
 * CHAT (2026-12-03 — the user: typed chat for everyone, filtered, GTA Online's way): ENTER in a co-op session with
 * others in opens a line at the left to type in (140 at most); Enter sends it, Esc (or Enter on nothing) puts it away.
 * What's said — typed, or a quick phrase (T, Say.ts) — comes up in a FEED above it, the name in the player's colour,
 * each line fading 10 s on; while the line is open the last ones all show. The server reads every line (bad words and
 * links starred out — backend filter.rs), refuses a flood and the same line again; the game shows the server's copy
 * of ours, starred as the others see it. A player MUTED (the pause menu's ONLINE › their row › M) is never shown here
 * — by their account's id, kept in this browser. Nothing at all when the platform has chat disabled (CrazyGames'
 * setting — platform.ts): the line takes codes only then, and the feed takes nothing.
 * CHEAT CODES (2026-12-15 — cheats.ts): a line that is a code is never sent; main.ts applies it to this player's own
 * journal and notes it here. Alone (solo, a solo session) C still opens the line — for the codes only.
 *
 * THE KEYS while the line is open are its own: `key` is called from main.ts's FIRST capture listener on the window,
 * which stops every keydown there (W types a w, it doesn't drive) — the character still reaches the line, a key's
 * default isn't stopped. Key-ups go on to the game, so a key held as it opened is let go.
 */
export interface ChatLine { name: string; colour: string; text: string; phrase?: boolean; note?: boolean }

export const CHAT_LEN = 140
const SHOW_MS = 10_000
const KEEP = 8
const MUTED_KEY = 'oth.muted'

export class Chat {
  private readonly root: HTMLDivElement
  private readonly feed: HTMLDivElement
  private readonly line: HTMLInputElement
  private readonly muted: Set<string>

  /** `send`: a line typed — resolves when the server took it, rejects with why not. */
  constructor(private readonly send: (text: string) => Promise<void>) {
    this.root = document.createElement('div')
    this.root.className = 'oth-chat'
    this.feed = document.createElement('div')
    this.feed.className = 'oth-chat-feed'
    const bar = document.createElement('label')
    bar.className = 'oth-chat-line'
    const tag = document.createElement('b')
    tag.textContent = 'Say'
    this.line = document.createElement('input')
    this.line.type = 'text'
    this.line.maxLength = CHAT_LEN
    this.line.enterKeyHint = 'send'
    this.line.autocomplete = 'off'
    this.line.spellcheck = false
    this.line.setAttribute('aria-label', 'Chat')
    // (a phone: its keyboard's own send, and the line left by tapping away)
    this.line.addEventListener('blur', () => { if (this.isOpen && !this.line.value) this.close() })
    bar.append(tag, this.line)
    this.root.append(this.feed, bar)
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation())
    document.body.appendChild(this.root)
    let m: string[] = []
    try { m = JSON.parse(store.getItem(MUTED_KEY) ?? '[]') } catch { /* a bad entry: nobody muted */ }
    this.muted = new Set(Array.isArray(m) ? m.filter((x) => typeof x === 'string') : [])
  }

  get isOpen(): boolean { return this.root.classList.contains('on') }

  open(): void {
    this.root.classList.add('on')
    this.line.value = ''
    this.line.focus({ preventScroll: true })
  }
  close(): void {
    this.root.classList.remove('on')
    this.line.blur()
  }

  /** A keydown while it's open (main.ts's first capture listener): every one is ours — Enter sends, Esc closes.
   *  True: taken (the game must not see it). */
  key(e: KeyboardEvent): boolean {
    if (!this.isOpen) return false
    e.stopImmediatePropagation()
    if (e.code === 'Escape') { e.preventDefault(); this.close(); return true }
    // (a phone's keyboard: its send key comes as key 'Enter', its code sometimes empty)
    if ((e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter') && !e.isComposing) {
      e.preventDefault()
      const text = this.line.value.trim()
      this.close()
      if (text) this.send(text).catch((err: unknown) => this.note(why(err)))
      return true
    }
    // (the game's keys are typed here, not played — but focus lost some way, a key brings it back)
    if (document.activeElement !== this.line) this.line.focus({ preventScroll: true })
    return true
  }

  /** A line said (Coop.ts — the server's chat / said; a muted player's never reach here). */
  push(l: ChatLine): void {
    const row = document.createElement('div')
    row.className = 'oth-chat-row' + (l.phrase ? ' phrase' : '') + (l.note ? ' note' : '')
    if (!l.note) {
      const who = document.createElement('b')
      who.textContent = l.name
      who.style.color = l.colour
      row.append(who)
    }
    const what = document.createElement('span')
    what.textContent = l.text
    row.append(what)
    this.feed.append(row)
    while (this.feed.children.length > KEEP) this.feed.firstElementChild?.remove()
    // (fades on its own clock — CSS: .old)
    setTimeout(() => row.classList.add('old'), SHOW_MS)
  }

  /** The game's own word in the feed (said too fast, not sent). */
  note(text: string): void { this.push({ name: '', colour: '', text, note: true }) }

  /** MUTE — by account id: their lines (typed and phrases) never shown again in this browser. */
  isMuted(id: string): boolean { return this.muted.has(id) }
  setMuted(id: string, on: boolean): void {
    if (on) this.muted.add(id); else this.muted.delete(id)
    try { store.setItem(MUTED_KEY, JSON.stringify([...this.muted].slice(-500))) } catch { /* full: this session only */ }
  }

  /** Everything said cleared (a new session). */
  clear(): void { this.feed.replaceChildren() }

  dispose(): void { this.root.remove() }
}

/** The server's answer → the line shown. */
function why(err: unknown): string {
  const m = err instanceof Error ? err.message : ''
  if (/slow/.test(m)) return 'Not so fast — wait a moment'
  if (/just said/.test(m)) return 'You just said that'
  if (/too long/.test(m)) return 'Too long'
  if (/nobody/.test(m)) return 'Nobody here to hear it'
  if (/chat off/.test(m)) return 'Chat is turned off'
  return 'Not sent'
}
