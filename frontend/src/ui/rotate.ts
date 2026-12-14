/**
 * THE ROTATE SCREEN (2026-12-14 — the user: "in mobiles first show a rotate screen first"): a phone held upright sees
 * it before anything else. The screen itself is in the page (index.html: `.oth-rotate`, shown by a media query — a
 * touch phone, upright, ≤ 600 px wide — so it is up before this code has come down, and gone the moment the phone is
 * turned — and only then: it is MANDATORY, the user: "remove the play upright button, make rotate mandatory"); here
 * its button and what it does to the game:
 *  · TURN IT FOR ME — full screen and the orientation locked to landscape, where the browser can (Android's Chrome:
 *    it turns even with the phone's auto-rotate off; not in a frame — CrazyGames' full screen is its own; iPhone has
 *    no such lock: the button isn't there, the line under the title says to switch the rotation lock off);
 *  · coming up in play (the phone turned upright while driving) it PAUSES the game — the pause key, as pressed;
 *  · nothing under it gets a touch or a key.
 * `?rotate=0`: never. Under automation (`navigator.webdriver` — the harnesses that shoot and tap an upright phone) it
 * is off unless `?rotate=1` asks for it (`scripts/harness/rotatecheck.mjs`).
 */
const QUERY = '(orientation: portrait) and (pointer: coarse) and (hover: none) and (max-width: 600px)'

export function rotateScreen(): void {
  const root = document.documentElement, el = document.querySelector<HTMLElement>('.oth-rotate')
  if (!el) return
  const ask = new URLSearchParams(location.search).get('rotate')
  if (ask === '0' || (navigator.webdriver && ask !== '1')) { root.classList.add('oth-upright'); return }
  const mq = matchMedia(QUERY)
  const shown = () => mq.matches && !root.classList.contains('oth-upright')
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click', 'wheel'])
    el.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
  // TURN IT FOR ME: the orientation can only be locked full screen, and only where the page is its own (not framed)
  const doc = document.documentElement as unknown as { requestFullscreen?: (o?: FullscreenOptions) => Promise<void>; webkitRequestFullscreen?: () => void }
  const so = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined
  let framed = true
  try { framed = window.top !== window } catch { /* (another site's frame: framed) */ }
  if (!framed && typeof so?.lock === 'function' && !!(doc.requestFullscreen ?? doc.webkitRequestFullscreen)) el.classList.add('can-turn')
  el.querySelector('.rt-turn')?.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) { if (doc.requestFullscreen) await doc.requestFullscreen({ navigationUI: 'hide' }); else doc.webkitRequestFullscreen?.() }
      await so!.lock!('landscape')
    } catch { el.classList.remove('can-turn') /* (refused: the line under the title is what's left) */ }
  })
  // … and no key (a phone with a keyboard on it): caught first, at the window — this runs before the game listens
  let own = false
  const key = (e: Event) => { if (!own && shown()) { e.stopImmediatePropagation(); e.preventDefault() } }
  for (const t of ['keydown', 'keyup', 'keypress']) window.addEventListener(t, key, true)
  // turned upright in play: the game paused under it (Esc's twin — oth/main.ts listens for `Pause`)
  mq.addEventListener('change', () => { if (!shown()) return; own = true; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Pause' })); own = false })
}
