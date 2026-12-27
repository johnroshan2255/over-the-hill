import { fetchReady } from './oth/readyName'
import { urlParams } from './devtools'
import { asset } from './paths'
import { continueRequested, eraseRequested, requestContinue, requestErase } from './save'
import { COOP_ON, coopRequested, requestCoop } from './net/api'
import { loadSettings } from './settings'
import { Menu } from './ui/Menu'
import { fullscreenButton } from './ui/fullscreen'
import { embedded, initPlatform, loadingStart, platform, sdkWanted, takeInvite } from './platform'
import { HowTo } from './oth/HowTo'
import { rotateScreen } from './ui/rotate'
import { PICK_CARS, pickDue } from './oth/pickDue'
import { mountLoader } from './ui/loader'
import { isMobileDevice } from './rendering/quality/DeviceProfile'

/**
 * OVERHILL — the entry: the TITLE screen first (ui/Menu.ts), the game (oth/main.ts) loaded only when the player
 * starts — its code, three and Rapier are separate chunks the title screen fetches while it waits.
 *
 * While the title screen is up, in idle time: the physics (Rapier's WASM compiled ahead — the slowest part
 * of a cold start), the chosen car's model (loaded and baked into the same cache the game reads), and the valley's
 * data files (into the HTTP cache). By the time the player presses PLAY most of the loading is done.
 *
 * Straight into the game (no title): a dev / shot-harness URL (?tier= ?drive= ?x= …), or APPLY & RESTART / CONTINUE
 * after a reload (save.ts `requestContinue`).
 */
// NO BROWSER ZOOM (2026-12-13 — the user's screenshot: the game "all zoomed, like 720p in 1080"): a touchpad pinch
// comes as Ctrl + wheel and zoomed the whole page (the HUD off the screen, no zoom icon to say so) — the cameras'
// wheel listeners are passive. Ctrl + wheel, Ctrl + plus / minus / 0 and Safari's gestures are the game's, never the
// page's (the canvas's own wheel zoom still gets the event).
window.addEventListener('wheel', (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault() }, { passive: false, capture: true })
window.addEventListener('keydown', (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && ['Equal', 'Minus', 'Digit0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0'].includes(e.code)) e.preventDefault() }, { capture: true })
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) window.addEventListener(g, (e) => e.preventDefault(), { passive: false })
// A DROPPED DOWNLOAD TRIED AGAIN (2026-12-16 — /monitor: "promise: Failed to fetch" ×2 in a player's co-op session, and
// once in coopborrow.mjs): a model, a sound, a map file fetched in play over a connection that blinked threw, and some
// of the game's loaders don't catch it. The game's own files only (GET, this site's): a network failure tried again
// twice (0.6 s, then 1.8 s) before it's given up; anything the server answers (a 404 …), the API, an abort: as before.
{
  const raw = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const ours = method === 'GET' && new URL(url, location.href).origin === location.origin
    for (let i = 0; ; i++) {
      try { return await raw(input, init) } catch (e) {
        const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
        if (!ours || i >= 2 || signal?.aborted || !(e instanceof TypeError)) throw e
        await new Promise((r) => setTimeout(r, i ? 1800 : 600))
      }
    }
  }
}

// THE BENCHMARK (oth/Bench.ts — ?benchmark=1 | gpu): a fresh game every run — nothing loaded or saved, the opening film,
// no companion, tour, tips or race offers, no frame-rate limit; the player's graphics settings kept
{
  const u = urlParams()
  if (u.has('benchmark')) {
    for (const [k, v] of [['save', '0'], ['intro', '1'], ['companion', 'off'], ['solorace', '0'], ['tour', '0'], ['fpscap', '0'], ['ride', 'car']]) u.set(k, v)
    // (a CONTINUE left asked for in this tab — a setting's APPLY & RESTART — never taken: it loaded the saved game, away
    //  from the start, and the film never played — 2026-12-10, the user's run measured the drive alone)
    try { sessionStorage.removeItem('overhill.continue') } catch { /* (none) */ }
    u.delete('coop')
    history.replaceState(null, '', `${location.pathname}?${u}${location.hash}`)
  }
}
const url = urlParams()
const status = document.getElementById('status')!
// THE LOADER over it (ui/loader.ts — 2026-12-20): the valley, the car driving, the bar; what the game writes to #status read into it
mountLoader(status)
// THE PLATFORM (platform.ts — CrazyGames' SDK, framed only): begun now, the load reported. The map's download begins beside
// it; on CrazyGames the rest WAITS for it (a few tenths of a second; 8 s at most): the player's progress is in it (store.ts)
const MAP = asset('oth/valley')
if (url.get('ready') !== '0') fetchReady(MAP) // (the prepared map, over half the first download: begun at once — oth/readyName.ts)
loadingStart()
// (nothing of the game's imported before it: some files read the settings as they load — Damage.ts DAMAGE_ON)
if (sdkWanted()) await initPlatform()
// (overhill.direct: once, straight in — a setting changed on the title that builds the world differently, oth/main.ts)
// (a NEW GAME asked for on the title — save.ts: the progress erased before anything reads it, and straight in)
const erased = eraseRequested()
const directOnce = (() => { try { const d = sessionStorage.getItem('overhill.direct') === '1'; sessionStorage.removeItem('overhill.direct'); return d } catch { return false } })()
const direct = ['tier', 'play', 'drive', 'x', 'z', 'hour', 'coop', 'at', 'benchmark'].some((k) => url.has(k)) || continueRequested() || !!coopRequested() || directOnce || erased // (?coop=: into a co-op world)


function preload(): void {
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 800))
  idle(() => {
    void import('./physics/PhysicsWorld').then((m) => m.PhysicsWorld.load())
    // (the car, at the size this device will draw it: the tier as the game will pick it — phones their own file)
    void Promise.all([import('./assets/loadModels'), import('./oth/quality')]).then(([m, q]) => { m.carDetailFor(q.pickTier()); return Promise.all(pickDue() ? PICK_CARS.map((id) => m.loadVehicle(id, undefined, true)) : [m.loadVehicle(loadSettings().car)]) }).catch(() => {})
    // (the valley's map itself — fetched AND prepared in its worker: ~2 s of the load done while the title is up)
    void Promise.all([import('./oth/MapData'), import('./oth/quality')]).then(([m, q]) => m.MapData.preload(MAP, q.pickTier().terrainLeaf)).catch(() => {})
  })
}

/** (behind the title) lets the game, loading already, in — oth/main.ts titleGate */
let letIn: (() => void) | null = null

/** The game's own status line (oth/main.ts) fed into the title screen's bar — till `stop()`. */
function feedBar(menu: Menu, first: string): { stop(): void } {
  menu.loading(first, 0.04)
  const feed = () => {
    const t = status.textContent ?? ''
    const m = /(\d+)%/.exec(t)
    menu.loading(t.replace(/[\s…]*\d+%$/, '').replace(/…$/, '') || first, m ? Number(m[1]) / 100 : NaN)   // (no number — "Getting the valley ready…", the last step: the bar stays; it fell back to 8 %)
  }
  const watch = new MutationObserver(feed)
  watch.observe(status, { childList: true, characterData: true, subtree: true })
  if (status.textContent) feed()
  return { stop: () => watch.disconnect() }
}

async function start(resume: boolean, menu: Menu | null): Promise<void> {
  requestContinue(resume)
  if (menu) {
    const bar = feedBar(menu, 'Loading the valley')
    window.addEventListener('overhill:started', () => { bar.stop(); menu.close(); document.body.classList.remove('oth-behind') }, { once: true })
  }
  letIn?.()
  await import('./oth/main')
}

// THE ROTATE SCREEN (ui/rotate.ts): a phone held upright — the page shows it by itself, its buttons from here
rotateScreen()
/** (the title screen, when there is one: a friend's invite and "instant multiplayer" go through it) */
let title: Menu | null = null
void initPlatform().then(() => {
  // (CrazyGames has its own fullscreen button — "custom in-game fullscreen buttons are prohibited")
  // (a phone or a tablet by CrazyGames' word, or the browser's — never by the pointer's kind: body.touch from here on)
  if (isMobileDevice()) document.body.classList.add('touch')
  if (platform.onCrazyGames || embedded()) document.body.classList.add('oth-fs-none')
  else fullscreenButton() // (top right, from the title into the game)
  // MULTIPLAYER, CrazyGames' way (docs.crazygames.com/requirements/multiplayer): started from a friend's invite —
  // straight into their session, nothing to click through; from the multiplayer page ("instant multiplayer") —
  // straight into a session of our own that friends can join; an invite taken while the title is still up — the same
  // (once in play, oth/main.ts hears it)
  if (!title || !COOP_ON) return
  const t = title
  platform.onInvite = (code) => t.joinCode(code)
  const code = takeInvite()
  if (code) t.joinCode(code)
  else if (platform.instantMultiplayer) t.hostNow()
})

if (direct) {
  void start(continueRequested(), null)
} else {
  status.style.visibility = 'hidden' // (the title screen shows the loading)
  const howTo = new HowTo(() => isMobileDevice())
  const menu: Menu = (title = new Menu('title', { onHowTo: () => howTo.open(), onAbout: () => howTo.about(), onPlay: (resume) => { requestCoop(null); void start(resume, menu) }, onNewGame: () => { requestCoop(null); requestContinue(false); requestErase(); location.reload() }, onCoop: (world, kind) => { requestCoop(world, kind); void start(false, menu) } }))
  // BEHIND THE TITLE (2026-11-28, the loading pass): the whole game loaded while the title is up — the map, the
  // world, the car, every shader — and let in when PLAY is pressed (oth/main.ts titleGate). ?behind=0: the old way,
  // only the files fetched ahead.
  if (url.get('behind') !== '0') {
    ;(window as unknown as { __othGate?: Promise<void> }).__othGate = new Promise<void>((res) => { letIn = res })
    document.body.classList.add('oth-behind')
    // (the physics, the car and the map's files fetched alongside — the game's own load takes them one after another)
    preload()
    requestAnimationFrame(() => setTimeout(() => void import('./oth/main'), 0))
  } else preload()
}
