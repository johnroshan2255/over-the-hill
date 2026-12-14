/**
 * A CAR'S CONVEX PIECES CUT OFF THE MAIN THREAD (2026-12-14 — the user: "a 144 → 2 fps freeze while driving"; the freeze
 * recorder: 820 ms, the glTF's promise — every car's model loaded in play cut its body into hulls on the main thread,
 * 300–460 ms: the garage's wrecker coming into range, another player's car, the companion's). The same `bodyHulls`,
 * here; loadModels.loadVehicle waits for it and hands the pieces to the model before anyone asks.
 */
import { bodyHulls, type HullWheel } from './hulls'
import { collisionMesh, collisionReady } from './collisionMesh'
import { separateMeshes } from '../../oth/coplanar'

interface Ask { id: number; tris: Float32Array; wheels: HullWheel[]; travel: number; collider?: boolean; sep?: { list: { pos: Float32Array; idx: Uint32Array | null }[]; gap: number } }
self.onmessage = async (e: MessageEvent<Ask>) => {
  const { id, tris, wheels, travel } = e.data
  try {
    // (THE FACES IN ONE PLANE HELD APART — oth/coplanar.ts separateMeshes, loadModels separateGently: the positions
    //  moved in place, handed back)
    if (e.data.sep) {
      const { list, gap } = e.data.sep
      const pairs = separateMeshes(list, gap)
      ;(self as unknown as Worker).postMessage({ id, pairs, pos: list.map((m) => m.pos) }, list.map((m) => m.pos.buffer))
      return
    }
    const hulls = bodyHulls(tris, wheels, travel)
    // (THE COLLIDER too — 2026-12-14: the simplifier fetched here as on the page, so the same mesh comes of it; a copy
    //  of its own when the mesh was small enough to be kept as it is — `tris` is not ours to hand back)
    let collider: Float32Array | undefined
    if (e.data.collider) {
      await collisionReady()
      const c = collisionMesh(tris)
      collider = c === tris ? tris.slice() : c
    }
    ;(self as unknown as Worker).postMessage({ id, hulls, collider }, [...hulls.map((h) => h.buffer), ...(collider ? [collider.buffer] : [])])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String(err) })
  }
}
