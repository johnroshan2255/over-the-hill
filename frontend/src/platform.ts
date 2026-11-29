/**
 * THE PLATFORM — CRAZYGAMES (2026-11-29, docs.crazygames.com/requirements: the SDK's GAMEPLAY START is what the
 * initial download is measured to — without it the TOTAL size counts, ≤ 50 MB, and ours is ~107 MB; their device
 * detection, not touch detection, decides the phone's controls; their muteAudio setting overrides ours; their own
 * fullscreen button, never ours).
 *
 * The SDK (crazygames-sdk-v3.js) is loaded only where it can work — inside a frame (CrazyGames, its preview) or with
 * ?sdk=1 — so playing the game directly costs nothing; loaded ASYNC, alongside the game's own loading, never waited on
 * past SDK_WAIT. Every call below does nothing when there's no SDK (or it says 'disabled').
 */
type Env = 'none' | 'local' | 'crazygames' | 'disabled'
interface CgSdk {
  init(): Promise<void>
  environment: 'local' | 'crazygames' | 'disabled'
  game: { loadingStart(): void; loadingStop(): void; gameplayStart(): void; gameplayStop(): void; happytime(): void; settings?: { muteAudio?: boolean; disableChat?: boolean }; addSettingsChangeListener?(f: (s: { muteAudio?: boolean; disableChat?: boolean }) => void): void }
  user?: { systemInfo?: { device?: { type?: 'desktop' | 'tablet' | 'mobile' } } }
}

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
const SDK_WAIT = 4000

export const platform = {
  env: 'none' as Env,
  /** The device as CrazyGames says it is (null: not known — the game's own guess, src/oth/main.ts) */
  device: null as 'desktop' | 'tablet' | 'mobile' | null,
  /** CrazyGames' "mute the game" (overrides the game's own Sound setting) */
  muteAudio: false,
  /** Told when muteAudio changes */
  onMute: null as ((m: boolean) => void) | null,
  /** On CrazyGames (or its preview): the platform's own fullscreen button is used, never ours */
  get onCrazyGames(): boolean { return this.env === 'crazygames' || this.env === 'local' },
}

let sdk: CgSdk | null = null
let ready: Promise<void> | null = null
const wanted = (() => {
  try {
    const q = new URLSearchParams(location.search)
    if (q.get('sdk') === '0') return false
    return q.get('sdk') === '1' || window.top !== window.self
  } catch { return true } // (a cross-origin parent throws on window.top access in some browsers: framed)
})()

/** Begun at once (main.ts): the script fetched and the SDK started alongside everything else. */
export function initPlatform(): Promise<void> {
  if (ready) return ready
  if (!wanted) return (ready = Promise.resolve())
  ready = new Promise<void>((done) => {
    const give = setTimeout(done, SDK_WAIT)
    const s = document.createElement('script')
    s.src = SDK_URL
    s.async = true
    s.onerror = () => { clearTimeout(give); done() }
    s.onload = async () => {
      try {
        const S = (window as unknown as { CrazyGames?: { SDK?: CgSdk } }).CrazyGames?.SDK
        if (!S) { done(); return }
        await S.init()
        platform.env = S.environment
        if (S.environment !== 'disabled') {
          sdk = S
          platform.device = S.user?.systemInfo?.device?.type ?? null
          platform.muteAudio = !!S.game.settings?.muteAudio
          S.game.addSettingsChangeListener?.((st) => { const m = !!st.muteAudio; if (m !== platform.muteAudio) { platform.muteAudio = m; platform.onMute?.(m) } })
          if (pendingLoading) sdk.game.loadingStart()
          if (playing) sdk.game.gameplayStart()
        }
      } catch { /* (no SDK: the game as it is) */ }
      clearTimeout(give)
      done()
    }
    document.head.appendChild(s)
  })
  return ready
}

let pendingLoading = false
let loadingOn = false
let playing = false
const call = (f: (s: CgSdk) => void) => { try { if (sdk) f(sdk) } catch { /* (an SDK error never stops the game) */ } }

/** The game started loading (main.ts, at boot) / is loaded (the title is up, the world behind it ready). */
export function loadingStart(): void { if (loadingOn) return; loadingOn = true; pendingLoading = true; call((s) => s.game.loadingStart()) }
export function loadingStop(): void { if (!loadingOn) return; loadingOn = false; pendingLoading = false; call((s) => s.game.loadingStop()) }
/** The player in control (in play) / out of it (the pause menu, a full-screen menu). Told only on a change. */
export function gameplayStart(): void { if (playing) return; playing = true; call((s) => s.game.gameplayStart()) }
export function gameplayStop(): void { if (!playing) return; playing = false; call((s) => s.game.gameplayStop()) }
/** A real achievement (a region surveyed): the site celebrates. */
export function happytime(): void { call((s) => s.game.happytime()) }

/** THE GAME'S NAME (2026-11-29 — CrazyGames: a name not easily confused with another game's; "Overhill" was a step from
 *  an existing off-road game's). One place: the title screen, the page's title, the garage's maker. */
export const GAME_NAME = 'Ridgewild'
