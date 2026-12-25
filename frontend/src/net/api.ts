import { store } from '../store'
import { urlParams } from '../devtools'
import type { Bag } from './wire'
import type { Rules, SessionKind, WorldInfo } from './wire'
export type { SessionKind } from './wire'

/**
 * THE SERVER'S API (backend/README.md) — the player's account and their worlds. The server is reached on the page's
 * own origin (`/v1`: the Vite dev / preview server passes it through — vite.config.ts), so a phone on the Wi-Fi gets it
 * the same way — or at the address the build was given (`SERVER` below). The account is a name and a token kept in
 * this browser (no passwords yet).
 *
 * ONE PLAYER A TAB (2026-11-28 — the user: "joined players are not showing anywhere"): the account was the browser's,
 * so a second tab was the SAME player — its name box showed the first's, renaming it renamed both, and driving in the
 * server let the first go ("joined from somewhere else"): nobody saw anybody. Now each open tab holds a SLOT (the
 * browser's Web Locks; a heartbeat in localStorage where there are none — plain http on the LAN): the first tab is slot
 * 0 (the account as it always was), a second at once slot 1 — its own account, kept for whichever tab holds slot 1 next.
 * A reload keeps its slot.
 */
export interface Account { id: string; name: string; token: string }
/** A session as the server lists it: who's in now, its kind (GTA's — public / friends / invite / solo), its host. */
export interface WorldRow extends WorldInfo { online: number; owner_name: string }

const BASE_KEY = 'overhill.player.v1'
let KEY = BASE_KEY
const SLOTS = 8
const TAB_SLOT = 'overhill.slot'
let slot = -1
let slotting: Promise<number> | null = null

/** This tab's player slot (0: the browser's first) — claimed once; every account call waits for it. */
export function accountSlot(): Promise<number> {
  return (slotting ??= claimSlot().then((k) => {
    slot = k
    KEY = k ? `${BASE_KEY}.${k}` : BASE_KEY
    try { sessionStorage.setItem(TAB_SLOT, String(k)) } catch { /* (not kept) */ }
    return k
  }))
}
/** (sync, after accountSlot) the slot held: -1 before it's known. */
export const heldSlot = (): number => slot

async function claimSlot(): Promise<number> {
  let want = 0
  try { want = Math.max(0, Math.min(SLOTS - 1, Number(sessionStorage.getItem(TAB_SLOT)) || 0)) } catch { /* (none) */ }
  const order = [want, ...Array.from({ length: SLOTS }, (_, i) => i).filter((i) => i !== want)]
  const locks = (navigator as Navigator & { locks?: LockManager }).locks
  if (locks?.request) {
    for (const k of order) {
      // (held for as long as the tab is open: the lock's callback never ends)
      const got = await new Promise<boolean>((res) => {
        locks.request(`overhill.player.slot.${k}`, { ifAvailable: true }, (lock) => {
          if (!lock) { res(false); return undefined }
          res(true)
          return new Promise<void>(() => {})
        }).catch(() => res(false))
      })
      if (got) return k
    }
    return 0
  }
  // (no Web Locks — plain http on a LAN address: a heartbeat each tab keeps fresh; let go as the page goes)
  const me = Math.random().toString(36).slice(2)
  const beat = (k: number) => `overhill.slot.beat.${k}`
  const free = (k: number) => {
    try {
      const v = localStorage.getItem(beat(k))
      if (!v) return true
      const [who, t] = v.split(':')
      return who === me || Date.now() - Number(t) > 6000
    } catch { return true }
  }
  const k = order.find(free) ?? 0
  const keep = () => { try { localStorage.setItem(beat(k), `${me}:${Date.now()}`) } catch { /* (not kept) */ } }
  keep()
  setInterval(keep, 2000)
  addEventListener('pagehide', () => { try { localStorage.removeItem(beat(k)) } catch { /* (gone) */ } })
  return k
}

/** A name for a new player here: the first tab's own with this tab's number, or "Driver NN". */
export function defaultName(): string {
  let first: Account | null = null
  try { first = JSON.parse(store.getItem(BASE_KEY) ?? 'null') as Account | null } catch { /* (none) */ }
  if (slot > 0 && first?.name) return `${first.name.slice(0, 17)} ${slot + 1}`
  return `Driver ${Math.floor(10 + Math.random() * 90)}`
}

export class ApiError extends Error {
  constructor(readonly status: number, msg: string) { super(msg) }
}

/** WHERE THE SERVER IS (2026-11-30 — docs/NEXT_coop.md §3): the page's own origin by default (`/v1` — the dev and
 *  preview servers pass it through, and a host that serves the game beside the server does too); a build for a host
 *  that only serves files — CrazyGames — is told the server's own address: `VITE_SERVER=https://play.example.com npm
 *  run build` (the server then names this page's origin in `OVERHILL_ORIGINS`). `?server=` overrides it (a test). */
export const SERVER: string = (() => {
  let s = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SERVER ?? ''
  try { s = urlParams().get('server') ?? s } catch { /* (no page: the tests) */ }
  return /^https?:\/\/[^/]+/.test(s) ? s.replace(/\/+$/, '') : ''
})()

/** CO-OP OFFERED (2026-12-10 — a build for CrazyGames before the server is live): a server named (`VITE_SERVER`,
 *  `?server=`), or a page served beside one (dev, preview, our own host). On CrazyGames' files with no server named
 *  there is nothing to talk to: no CO-OP on the title, invites and "instant multiplayer" ignored. `?coop=1` forces it. */
export const COOP_ON: boolean = (() => {
  if (SERVER) return true
  try {
    if (urlParams().get('coop') === '1') return true
    return !/(^|\.)crazygames\.com$/.test(location.hostname) && !urlParams().has('nocoop')
  } catch { return true }
})()

/** A CONNECTION THAT DROPPED, tried again by itself (2026-12-25 — HOST A GAME answered "Can't reach the server" and the next press
 *  worked: a new player doesn't press twice): twice more, 0.6 s and 1.5 s on; only what may safely be asked twice — a read, a player
 *  made, a game made (an empty one left over closes by itself) —, never after a timeout (they've waited 15 s). */
const AGAIN = [600, 1500]
const mayRepeat = (method: string, path: string) => method === 'GET' || (method === 'POST' && (path === '/v1/players' || path === '/v1/worlds'))

async function call<T>(method: string, path: string, body?: unknown, token?: string, tries = 0): Promise<T> {
  // (15 s, then given up: the Multiplayer screen is shut under its loader while a call runs — Menu.coopWait — and a
  //  server that never answers would keep it shut)
  let res: Response, text: string
  try {
    res = await fetch(SERVER + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...(typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? { signal: AbortSignal.timeout(15000) } : {}),
    })
    text = await res.text()
  } catch (e) {
    if (tries < AGAIN.length && (e as Error)?.name !== 'TimeoutError' && mayRepeat(method, path)) {
      await new Promise((r) => setTimeout(r, AGAIN[tries]))
      return call<T>(method, path, body, token, tries + 1)
    }
    throw new ApiError(0, "Can't reach the server")
  }
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { /* (not JSON: a proxy's error page) */ }
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string } | null)?.error ?? (res.status >= 500 ? "Can't reach the game server — try again in a minute" : `Error ${res.status}`))
  return data as T
}

export function loadAccount(): Account | null {
  try {
    const a = JSON.parse(store.getItem(KEY) ?? 'null') as Account | null
    return a && a.id && a.token ? a : null
  } catch {
    return null
  }
}

function keep(a: Account): Account {
  try { store.setItem(KEY, JSON.stringify(a)) } catch { /* (not kept) */ }
  return a
}

/** Signed in as `name`: the account kept here (renamed if the name changed), or a new one. */
export async function signIn(name: string): Promise<Account> {
  await accountSlot()
  const have = loadAccount()
  if (have) {
    try {
      if (have.name !== name) {
        const me = await call<{ id: string; name: string }>('PATCH', '/v1/me', { name }, have.token)
        return keep({ ...have, name: me.name })
      }
      await call('GET', '/v1/me', undefined, have.token)
      return have
    } catch (e) {
      // (the server forgot us — a fresh database: a new account; anything else is the server's trouble)
      if (!(e instanceof ApiError) || e.status !== 401) throw e
    }
  }
  return keep(await call<Account>('POST', '/v1/players', { name }))
}

/** THE BOT's account (oth/Bot.ts): its own name and token, kept beside ours — never ours (the server would see one
 *  player twice). Named after its owner ("Asha · bot", ≤ 20 characters: the server's limit); a fresh one if the
 *  server forgot it. */
const BOT_KEY0 = 'overhill.bot.v1'
export async function botAccount(owner: string): Promise<Account> {
  // (each tab's bot its own, as each tab's player is)
  const BOT_KEY = (await accountSlot()) ? `${BOT_KEY0}.${slot}` : BOT_KEY0
  const name = `${owner.trim().slice(0, 14) || 'Player'} · bot`
  let have: Account | null = null
  try { have = JSON.parse(localStorage.getItem(BOT_KEY) ?? 'null') as Account | null } catch { /* (none) */ }
  if (have?.token) {
    try {
      if (have.name !== name) have = { ...have, name: (await call<{ id: string; name: string }>('PATCH', '/v1/me', { name }, have.token)).name }
      else await call('GET', '/v1/me', undefined, have.token)
      try { localStorage.setItem(BOT_KEY, JSON.stringify(have)) } catch { /* (not kept) */ }
      return have
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) throw e
    }
  }
  const a = await call<Account>('POST', '/v1/players', { name })
  try { localStorage.setItem(BOT_KEY, JSON.stringify(a)) } catch { /* (not kept) */ }
  return a
}

/** The build catalogue (backend catalog.rs): every piece, its name, its group, what it costs. */
export interface PieceInfo { kind: string; name: string; group: string; cost: Bag }
export const getCatalog = () => call<{ pieces: PieceInfo[]; carry: number }>('GET', '/v1/catalog')
export const listWorlds = (a: Account) => call<WorldRow[]>('GET', '/v1/worlds', undefined, a.token)
export const createWorld = (a: Account, name: string, map = 'valley', rules?: Partial<Rules>, visibility: SessionKind = 'invite') => call<WorldRow>('POST', '/v1/worlds', { name, map, rules, visibility }, a.token)
export const joinWorld = (a: Account, code: string) => call<WorldRow>('POST', '/v1/worlds/join', { code }, a.token)
/** FIND A PUBLIC SESSION (the server's matchmaking: the fullest public one with room, else a new one) — joined. */
export const findPublic = (a: Account) => call<WorldRow>('POST', '/v1/sessions/public', {}, a.token)
/** Your friends' closed friend sessions (the server's friends: who you've shared a world with by its code). */
export const friendsSessions = (a: Account) => call<WorldRow[]>('GET', '/v1/sessions/friends', undefined, a.token)
/** Into a session by its id (public: anyone; friends': a friend of the host; else one you're in already). */
export const enterWorld = (a: Account, id: string) => call<WorldRow>('POST', `/v1/worlds/${encodeURIComponent(id)}/enter`, {}, a.token)

/** WHAT THE EVENTS HAVE EARNED A PLAYER (the server's `feats` — docs/events/REWARDS.md): events played and won (`won`:
 *  of each kind — race, climb, king, hide), the rewards unlocked (ids: proto/events.json `rewards`), what's worn. */
export interface Feats { played: number; wins: number; won: number[]; unlocked: string[]; title: string; gear: string[] }
export const myRewards = (a: Account) => call<Feats>('GET', '/v1/me/rewards', undefined, a.token)
/** A title ('' none) and gear worn — outside a session (in one, the room's `wear` does it: Session.wear). */
export const putLook = (a: Account, title: string, gear: string[] = []) => call<Feats>('PUT', '/v1/me/look', { title, gear }, a.token)

/** The world's WebSocket address (ws / wss as the page is). */
/** THE POSES OVER UDP (Udp.ts): our data channel's offer (SDP) → the server's answer (SDP). 404: the server has no UDP. */
export async function rtcAnswer(a: Account, world: string, offer: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(`${SERVER}/v1/worlds/${encodeURIComponent(world)}/rtc`, { method: 'POST', headers: { 'content-type': 'application/sdp', authorization: `Bearer ${a.token}` }, body: offer, signal })
  const text = await res.text()
  if (!res.ok) throw new ApiError(res.status, text || `Error ${res.status}`)
  return text
}

export function socketUrl(world: string, a: Account): string {
  // (the server's own address when the build names one — SERVER: https → wss)
  const base = SERVER ? SERVER.replace(/^http/, 'ws') : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`
  return `${base}/v1/worlds/${encodeURIComponent(world)}/ws?token=${encodeURIComponent(a.token)}`
}

/** The co-op world to start in (the title screen's CO-OP → the game, across the module load). */
const COOP = 'overhill.coop'
const COOP_KIND = 'overhill.coop.kind'
export function requestCoop(world: string | null, kind?: SessionKind): void {
  try {
    if (world) sessionStorage.setItem(COOP, world); else sessionStorage.removeItem(COOP)
    if (world && kind) sessionStorage.setItem(COOP_KIND, kind); else sessionStorage.removeItem(COOP_KIND)
  } catch { /* (not kept) */ }
}
/** The kind of the co-op session asked for (the pause menu's ONLINE says it). */
export function coopKind(): SessionKind | null {
  try { return (sessionStorage.getItem(COOP_KIND) as SessionKind | null) ?? null } catch { return null }
}
export function coopRequested(): string | null {
  try { return urlParams().get('coop') ?? sessionStorage.getItem(COOP) } catch { return null }
}
