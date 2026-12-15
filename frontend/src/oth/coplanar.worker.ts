/**
 * THE BUILDER'S FACES IN ONE PLANE HELD APART, OFF THE MAIN THREAD (2026-12-15 — the monitor: a 4 GB HD 620 laptop
 * "Page Unresponsive" in the load; `loadprofile.mjs`: coplanar.ts was 2.7 s of the load's main thread at a 4× slower CPU
 * — the landmarks', wonders', bridges', the isle's and the shops' meshes, each `Builder.geometry`). The same
 * `separateCoplanar`, on the positions in doubles about their first vertex as Builder.geometry lays them; the moved
 * positions handed back (Bridges.ts splitMeshes writes them into the geometry before it's ever drawn).
 */
import { separateCoplanar } from './coplanar'

interface Ask { id: number; loc: Float64Array; idx: Uint32Array; piece: Int32Array }
self.onmessage = (e: MessageEvent<Ask>) => {
  const { id, loc, idx, piece } = e.data
  try {
    const r = separateCoplanar(loc, idx, piece)
    ;(self as unknown as Worker).postMessage({ id, loc, pairs: r.pairs, faces: r.faces }, [loc.buffer])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String(err) })
  }
}
