import VERSION from 'virtual:prep-version'

/** Does this build carry the prepared map (vite.config.ts readyMap)? The dev server doesn't: it makes it, as ever. */
export const READY_BUILT = import.meta.env?.PROD === true
/** The prepared map's file (ready.ts) in a map's folder. */
export const readyFile = (): string => `ready.${VERSION}.pk`

/** THE PREPARED MAP FETCHED FROM THE PAGE'S FIRST SCRIPT (src/main.ts): it is over half the first download, and asked for
 *  by the map's worker it only began once the game's own scripts were in — 5 s into a phone's load. Taken once, by
 *  MapData.fresh; null: the worker fetches it itself. */
let early: { url: string; p: Promise<ArrayBuffer | null> } | null = null
export function fetchReady(base: string): void {
  if (!READY_BUILT) return
  const url = `${base}/${readyFile()}`
  early ??= { url, p: fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null) }
}
export async function takeReady(base: string): Promise<ArrayBuffer | null> {
  const e = early
  if (e?.url !== `${base}/${readyFile()}`) return null
  early = null
  return e.p
}
