/** Beside the map's worker (mapPrep.ts fromReadyFile): some rows of the ways' atlas (ways.ts wayTiles), or the prepared map's grids
 *  read (gridCode.ts), one at a time as they're asked for. */
import { getGrid } from './gridCode'
import { wayGround, wayTiles, type WayGround } from './ways'
type Ask = { G: WayGround; j0: number; j1: number } | { b: Uint8Array }
const me = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: unknown, t: Transferable[]): void }
me.onmessage = (e) => {
  const m = e.data
  if ('b' in m) { const a = getGrid(m.b); me.postMessage(a, [a.buffer]); return }
  const t = wayTiles(...wayGround(m.G), m.j0, m.j1)
  me.postMessage(t, [t.cells.buffer, t.base.buffer, t.data.buffer])
}
