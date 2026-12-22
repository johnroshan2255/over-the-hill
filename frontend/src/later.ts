/** WHAT CAN WAIT TILL THE PLAYER'S IN (2026-12-22 — the download under CrazyGames' 20 MB to the first gameplayStart): fetched from
 *  a moment after it on — the houses' near models, the plane's full paint, the garage's view. `playerIn`: platform.ts. */
let go!: () => void
const started = new Promise<void>((r) => (go = r))
export function playerIn(): void { setTimeout(go, 1500) }
/** Resolves `ms` after that moment (at once, if it's long past). */
export const onceIn = (ms = 0): Promise<void> => started.then(() => (ms ? new Promise<void>((r) => setTimeout(r, ms)) : undefined))
