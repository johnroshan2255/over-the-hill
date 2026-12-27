/**
 * MOUSE LOOK on a desktop (2026-11-08, the user: "I need to click and drag the camera — I want it to work just while
 * moving the mouse, and when the pointer reaches the edge of the screen don't stop: the whole 360"). The first click on
 * the game (or the first key pressed in play) takes POINTER LOCK: the cursor hides and the mouse turns the camera
 * without end. Until then — and whenever the browser refuses the lock — a DRAG over the game (the button held) turns it.
 * Plain movement of the free cursor no longer does (2026-12-16, the user's video: after a reload, the cursor taken up
 * to the browser's tabs swung the camera round and up into the sky, and it stayed there). Esc gives the cursor back and pauses (main.ts); a menu, the map or the action wheel
 * releases the lock and the next click takes it again. Touch keeps its drag (ChaseCam / main.ts).
 *
 * ALT (2026-11-29, the user: "like Genshin Impact: holding Alt lets the mouse move, so you can click buttons"): held,
 * the cursor is free — the lock let go, the camera still — and the HUD (the quest line, the minimap, the buttons)
 * clickable; let go, the lock is asked for again (where the browser won't without a click, the next key or click does).
 *
 * The cameras subscribe: `onMouseLook((dx, dy) => …)` gets the movement in CSS pixels; each checks its own state.
 */
type Look = (dx: number, dy: number) => void
const subs: Look[] = []
let canvas: HTMLElement | null = null
/** A release we asked for (a menu opening) — not the player's Esc. */
let releasing = false

export function onMouseLook(f: Look): void { subs.push(f) }

/** Turn the cameras by (dx, dy) css px as the mouse would — BUILD mode's right-drag (Build.ts: the cursor is free there). */
export function lookBy(dx: number, dy: number): void { for (const f of subs) f(dx, dy) }

export function mouseLocked(): boolean { return !!canvas && document.pointerLockElement === canvas }

/** Something over the game wants the cursor: a menu, the map, the action wheel, BUILD mode (its brush follows it), the
 *  winch's pointer (Winch.ts). */
export function lookBlocked(): boolean {
  const c = document.body.classList
  return !!document.querySelector('.oh-front, .oth-map.on') || c.contains('oth-wheel-open') || c.contains('oth-build') || c.contains('oth-cursor') || c.contains('oth-quest-open') || c.contains('oth-winch-aiming') || c.contains('oth-tut-carding')
    || c.contains('oth-daily') // (the 7-day bonus — Daily.ts)
    || c.contains('oth-pick') // (the start's three cars: clicked — StartPick.ts)
    || c.contains('oth-film') // (the opening film: the cursor kept for its SKIP button — CrazyGames' one click)
}

/** ALT held: the cursor free (see above). */
export function cursorFree(): boolean { return document.body.classList.contains('oth-cursor') }

/** Ask for the lock (from a click or a key — the browser wants a user gesture; a refusal leaves the hover look). */
export function lockMouse(): void {
  if (!canvas || mouseLocked() || lookBlocked() || document.body.classList.contains('touch')) return
  const el = canvas as HTMLElement & { requestPointerLock(o?: { unadjustedMovement?: boolean }): Promise<void> | void }
  try {
    // (raw movement, no OS acceleration, where the browser has it — else the plain lock)
    const p = el.requestPointerLock({ unadjustedMovement: true })
    if (p && typeof p.catch === 'function') p.catch(() => { try { (el.requestPointerLock() as Promise<void> | void)?.catch?.(() => {}) } catch { /* refused */ } })
  } catch { /* refused: the hover look stays */ }
}

/** Give the cursor back (a menu opening) without it counting as the player's Esc. */
export function releaseMouse(): void {
  if (!mouseLocked()) return
  releasing = true
  document.exitPointerLock()
}

/**
 * Set up on the game's canvas. `onEscape`: the lock lost to the player's Esc (the browser keeps that key for itself —
 * the page never sees it) — main.ts pauses.
 */
export function initMouseLook(el: HTMLElement, onEscape: () => void): void {
  canvas = el
  let lx = NaN, ly = NaN
  el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') lockMouse() })
  window.addEventListener('mousemove', (e) => {
    if (mouseLocked()) {
      lx = NaN
      // (a stray huge jump — some browsers' first event after the lock — dropped)
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return
      for (const f of subs) f(e.movementX, e.movementY)
      return
    }
    // not locked: a DRAG over the game itself (not a button, the HUD, a menu) turns the camera — a free cursor moving
    // to the browser's own bar never does
    if (e.target !== el || lookBlocked() || document.body.classList.contains('touch') || !(e.buttons & 1)) { lx = NaN; return }
    if (!Number.isNaN(lx)) for (const f of subs) f(e.clientX - lx, e.clientY - ly)
    lx = e.clientX; ly = e.clientY
  })
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) return
    lx = NaN
    const asked = releasing
    releasing = false
    if (!asked && !lookBlocked()) onEscape()
  })
  // ALT: the cursor while it's held (its own default — Firefox's menu bar, a browser's menu key — kept from it)
  const altOff = () => {
    if (!document.body.classList.contains('oth-cursor')) return
    document.body.classList.remove('oth-cursor')
    lockMouse()
  }
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'AltLeft' && e.code !== 'AltRight') return
    e.preventDefault()
    if (e.repeat || document.body.classList.contains('touch')) return
    document.body.classList.add('oth-cursor')
    lx = NaN
    releaseMouse()
  })
  window.addEventListener('keyup', (e) => { if (e.code === 'AltLeft' || e.code === 'AltRight') { e.preventDefault(); altOff() } })
  // (Alt-Tab away: the key never comes up here)
  window.addEventListener('blur', () => document.body.classList.remove('oth-cursor'))
  // (a key pressed in play takes the lock too — driving off with W never needs a click first)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'Tab' || e.code === 'KeyQ' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
    lockMouse()
  })
}
