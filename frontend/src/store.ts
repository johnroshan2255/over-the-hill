/**
 * WHERE THE PLAYER'S PROGRESS IS KEPT (2026-12-23 — CrazyGames' "Does your game save progress?"; the user: "use theirs"):
 * one small localStorage for everything that is the PLAYER's (the journey, the journal, regions, cars, settings, the
 * co-op account …). Everywhere but CrazyGames it IS localStorage, the same keys as ever. On CrazyGames it is their SDK's
 * DATA MODULE: signed in, it follows the account to any computer; a guest's stays in the browser and goes to the account
 * at the first sign-in (their page reloads the game then). It writes through at once, a string a key, ≤ 1 MB in all.
 *
 * `useRemote` is called by platform.ts once the SDK is up, BEFORE anything is read (main.ts waits). Never later: a game
 * begun without it stays with the browser's for that visit, and so never writes a new game over an account's saved one.
 * What is the DEVICE's own (graphics, a tab's slot, a shader fallback) stays in localStorage, not here.
 */
export interface DataModule { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

/** (the Data module can't list its keys: ours, kept beside them) */
const INDEX = 'overhill.keys'
let remote: DataModule | null = null
let listed = new Set<string>()
/** WHAT'S KEPT, HELD HERE — each key asked of the SDK ONCE, at the start (2026-12-23, the user's "Page Unresponsive" in their
 *  Preview: every call is told to their page — with SDK Debug on it adds a line to a log for each —, and the settings are read
 *  in loops and in play: thousands of lines, till the page stopped answering). Only a change reaches it from here on. */
let held = new Map<string, string>()

/** The Data module from here on; false: it's switched off for this game (its methods throw) — the browser's stays. */
export function useRemote(d: DataModule): boolean {
  try {
    const list = JSON.parse(d.getItem(INDEX) ?? '[]') as string[]
    const all = new Map<string, string>()
    for (const k of list) { const v = d.getItem(k); if (v !== null && v !== undefined) all.set(k, v) }
    held = all
    listed = new Set(list)
    remote = d
    return true
  } catch { return false }
}

export const store = {
  /** Kept by CrazyGames (their Data module), not by this browser */
  get remote(): boolean { return !!remote },
  getItem(k: string): string | null { return remote ? held.get(k) ?? null : localStorage.getItem(k) },
  setItem(k: string, v: string): void {
    if (!remote) { localStorage.setItem(k, v); return }
    if (held.get(k) === v) return
    held.set(k, v)
    if (!listed.has(k)) { listed.add(k); remote.setItem(INDEX, JSON.stringify([...listed])) }
    remote.setItem(k, v)
  },
  removeItem(k: string): void { if (!remote) localStorage.removeItem(k); else if (held.delete(k)) remote.removeItem(k) },
  /** Every key kept (the list made first: removing while walking it is safe). */
  keys(): string[] { return remote ? [...held.keys()] : Object.keys(localStorage) },
}
