import { urlParams } from './devtools'
/**
 * THE PLATFORM — CRAZYGAMES (2026-11-29, docs.crazygames.com/requirements: the SDK's GAMEPLAY START is what the
 * initial download is measured to — without it the TOTAL size counts, ≤ 50 MB, and ours is ~107 MB; their device
 * detection, not touch detection, decides the phone's controls; their muteAudio setting overrides ours; their own
 * fullscreen button, never ours). MULTIPLAYER (2026-11-30, docs.crazygames.com/requirements/multiplayer): the room told
 * (`updateRoom` — their Join / Invite work from it), an invite taken at the start or while playing, "instant
 * multiplayer", the player's CrazyGames name shown, their "disable chat" obeyed.
 *
 * The SDK (crazygames-sdk-v3.js) is loaded only where it can work — inside a frame (CrazyGames, its preview) or with
 * ?sdk=1 — so playing the game directly costs nothing; loaded ASYNC, alongside the game's own loading, never waited on
 * past SDK_WAIT. Every call below does nothing when there's no SDK (or it says 'disabled').
 */
import { playerIn } from './later'
import { type DataModule, useRemote } from './store'
type Env = 'none' | 'local' | 'crazygames' | 'disabled'
type InviteParams = Record<string, string>
interface CgSettings { muteAudio?: boolean; disableChat?: boolean }
interface CgSdk {
  init(): Promise<void>
  environment: 'local' | 'crazygames' | 'disabled'
  game: {
    loadingStart(): void; loadingStop(): void; gameplayStart(): void; gameplayStop(): void; happytime(): void
    settings?: CgSettings; addSettingsChangeListener?(f: (s: CgSettings) => void): void
    // (multiplayer — docs.crazygames.com/sdk/game, read 2026-11-30: ROOM DATA replaces the invite button)
    isInstantMultiplayer?: boolean
    inviteParams?: InviteParams | null
    updateRoom?(r: { roomId?: string; isJoinable?: boolean; inviteParams?: InviteParams }): void
    leftRoom?(): void
    inviteLink?(p: InviteParams): string
    addJoinRoomListener?(f: (p: InviteParams) => void): void
  }
  data?: DataModule
  user?: { systemInfo?: { device?: { type?: 'desktop' | 'tablet' | 'mobile' } }; isUserAccountAvailable?: boolean; getUser?(): Promise<{ username?: string } | null> }
}

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
// (8 s, was 4 — 2026-12-23: the title waits for the player's saved progress, store.ts; an ad blocker's refusal ends it at once)
const SDK_WAIT = 8000

export const platform = {
  env: 'none' as Env,
  /** The device as CrazyGames says it is (null: not known — the game's own guess, src/oth/main.ts) */
  device: null as 'desktop' | 'tablet' | 'mobile' | null,
  /** CrazyGames' "mute the game" (overrides the game's own Sound setting) */
  muteAudio: false,
  /** The progress is kept by CrazyGames (their Data module — store.ts), not only by this browser */
  saves: false,
  /** Told when muteAudio changes */
  onMute: null as ((m: boolean) => void) | null,
  /** CrazyGames' "disable chat" (their requirement for a game with chat: obeyed — no phrases shown or sent) */
  disableChat: false,
  /** Told when disableChat changes */
  onChat: null as ((off: boolean) => void) | null,
  /** THE INVITE the game was started from (CrazyGames' inviteParams — a friend's JOIN, an invite link): the session's
   *  code; null: none. Taken once (`takeInvite`). */
  invite: null as string | null,
  /** Started from CrazyGames' multiplayer page: straight into a session friends can join */
  instantMultiplayer: false,
  /** The player's CrazyGames name (their requirement: shown in the game so friends know each other); null: not signed in */
  username: null as string | null,
  /** Told when a friend's invite is taken while the game is already up (the room join listener): the session's code */
  onInvite: null as ((code: string) => void) | null,
  /** On CrazyGames (or its preview): the platform's own fullscreen button is used, never ours */
  get onCrazyGames(): boolean { return this.env === 'crazygames' || this.env === 'local' },
}

let sdk: CgSdk | null = null
let ready: Promise<void> | null = null
// (their docs: "locally you can use ?disableChat=true to force this" — taken here too, SDK or none: the tests)
try { if (urlParams().get('disableChat') === 'true') platform.disableChat = true } catch { /* (no page) */ }
const wanted = (() => {
  try {
    const q = urlParams()
    if (q.get('sdk') === '0') return false
    return q.get('sdk') === '1' || window.top !== window.self
  } catch { return true } // (a cross-origin parent throws on window.top access in some browsers: framed)
})()

/** IN ANOTHER SITE'S PAGE, or at CrazyGames' own address — known without their SDK (slow, or stopped by an ad blocker, it
 *  says nothing): no fullscreen button of ours there (2026-12-22, the user: "make sure fullscreen is off"). */
export function embedded(): boolean {
  try { if (window.top !== window.self) return true } catch { return true }
  return /(^|\.)crazygames\.[a-z.]+$/i.test(location.hostname)
}

/** Their SDK is asked for on this page (framed, ?sdk=1): the player's progress may come with it — main.ts waits. */
export const sdkWanted = (): boolean => wanted
/** Begun at once (main.ts): the script fetched and the SDK started alongside everything else. */
export function initPlatform(): Promise<void> {
  if (ready) return ready
  if (!wanted) return (ready = Promise.resolve())
  ready = new Promise<void>((done) => {
    let late = false
    const giveUp = () => { late = true; done() }
    let give = setTimeout(giveUp, SDK_WAIT)
    const s = document.createElement('script')
    s.src = SDK_URL
    s.async = true
    s.onerror = () => { clearTimeout(give); done() }
    s.onload = async () => {
      // (their SDK is here: the account's data given 12 s — it answers from its own copy after 10)
      if (!late) { clearTimeout(give); give = setTimeout(giveUp, 12000) }
      try {
        const S = (window as unknown as { CrazyGames?: { SDK?: CgSdk } }).CrazyGames?.SDK
        if (!S) { done(); return }
        await S.init()
        platform.env = S.environment
        if (S.environment !== 'disabled') {
          sdk = S
          // (the player's progress with their account — before anything reads it; come too late, never: store.ts)
          if (!late && S.data) platform.saves = useRemote(S.data)
          platform.device = S.user?.systemInfo?.device?.type ?? null
          platform.muteAudio = !!S.game.settings?.muteAudio
          platform.disableChat = !!S.game.settings?.disableChat
          S.game.addSettingsChangeListener?.((st) => {
            const m = !!st.muteAudio; if (m !== platform.muteAudio) { platform.muteAudio = m; platform.onMute?.(m) }
            const c = !!st.disableChat; if (c !== platform.disableChat) { platform.disableChat = c; platform.onChat?.(c) }
          })
          // (multiplayer: the invite we were started from, the multiplayer page's "straight in", a friend's join while
          //  we're up; the player's CrazyGames name)
          platform.invite = codeOf(S.game.inviteParams)
          platform.instantMultiplayer = !!S.game.isInstantMultiplayer
          S.game.addJoinRoomListener?.((p) => { const c = codeOf(p); if (c) platform.onInvite?.(c) })
          if (S.user?.isUserAccountAvailable) void S.user.getUser?.().then((u) => { platform.username = u?.username?.slice(0, 20) || null }).catch(() => {})
          if (room) sdk.game.updateRoom?.(room)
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
export function gameplayStart(): void { if (playing) return; playing = true; playerIn(); call((s) => s.game.gameplayStart()) }
export function gameplayStop(): void { if (!playing) return; playing = false; call((s) => s.game.gameplayStop()) }
// ---- multiplayer (CrazyGames' ROOM DATA: their Join / Invite buttons work from what the game says of its room)
/** A session's 6-letter code out of an invite's parameters. */
const codeOf = (p: InviteParams | null | undefined): string | null => { const c = String(p?.code ?? '').trim().toUpperCase(); return /^[A-Z0-9]{6}$/.test(c) ? c : null }
let room: { roomId: string; isJoinable: boolean; inviteParams: InviteParams } | null = null
/** WE ARE IN session `id` (its `code` the way in): told to the platform — `joinable` while friends may come (a room
 *  with a seat left, of a kind that takes a code: not a solo one). Told again as the room fills and empties. */
export function inRoom(id: string, code: string, joinable: boolean): void {
  if (room && room.roomId === id && room.isJoinable === joinable) return
  room = { roomId: id, isJoinable: joinable, inviteParams: { code } }
  call((s) => s.game.updateRoom?.(room!))
}
/** We left it (back to the title, alone). */
export function leftRoom(): void { if (!room) return; room = null; call((s) => s.game.leftRoom?.()) }
/** A link a friend can open to join the session with `code` — CrazyGames' own page for the game; elsewhere, null (the
 *  code itself is shared). */
export function inviteLink(code: string): string | null {
  let link: string | null = null
  call((s) => { link = s.game.inviteLink?.({ code }) ?? null })
  return link
}
/** The invite the game was started from, once (the title joins it). */
export function takeInvite(): string | null { const c = platform.invite; platform.invite = null; return c }

/** A real achievement (a region surveyed): the site celebrates. */
export function happytime(): void { call((s) => s.game.happytime()) }

/** THE GAME'S NAME (2026-11-29 — CrazyGames: a name not easily confused with another game's; "Overhill" was a step from
 *  an existing off-road game's). One place: the title screen, the page's title, the garage's maker. */
export const GAME_NAME = 'Beyond the Ridge' // (2026-12-02, the user — was Ridgewild)
