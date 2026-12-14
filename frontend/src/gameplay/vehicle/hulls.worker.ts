/**
 * A CAR'S CONVEX PIECES CUT OFF THE MAIN THREAD (2026-12-14 — the user: "a 144 → 2 fps freeze while driving"; the freeze
 * recorder: 820 ms, the glTF's promise — every car's model loaded in play cut its body into hulls on the main thread,
 * 300–460 ms: the garage's wrecker coming into range, another player's car, the companion's). The same `bodyHulls`,
 * here; loadModels.loadVehicle waits for it and hands the pieces to the model before anyone asks.
 */
import { bodyHulls, type HullWheel } from './hulls'

interface Ask { id: number; tris: Float32Array; wheels: HullWheel[]; travel: number }
self.onmessage = (e: MessageEvent<Ask>) => {
  const { id, tris, wheels, travel } = e.data
  try {
    const hulls = bodyHulls(tris, wheels, travel)
    ;(self as unknown as Worker).postMessage({ id, hulls }, hulls.map((h) => h.buffer))
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String(err) })
  }
}
