import DEFS from './airstrips.json'
import type { MapData } from './MapData'

/**
 * THE AIRSTRIPS' NUMBERS, with nothing of the renderer's (2026-12-15 — out of Airstrips.ts, which re-exports them, so
 * the hired pilot's flight and its node test can read them: PilotFlight.ts, tests/pilot.test.ts): the strips, a
 * strip's frame, where a landing touches down, the glide slope each way.
 */
export type StripLook = 'meadow' | 'gravel' | 'earth' | 'rim'
export interface Strip { id: number; name: string; look: StripLook; x: number; z: number; heading: number; length: number; width: number; side?: number }
export const STRIPS = DEFS.strips as Strip[]
/** The strip's usable surface, half its width (m): its markers stand at its edge, its yard is measured from it. */
export const STRIP_HW = 12

export function stripFrame(s: Strip): { ux: number; uz: number; vx: number; vz: number; at: (u: number, v: number) => [number, number] } {
  const a = (s.heading * Math.PI) / 180, ux = Math.sin(a), uz = Math.cos(a), vx = uz, vz = -ux
  return { ux, uz, vx, vz, at: (u, v) => [s.x + ux * u + vx * v, s.z + uz * u + vz * v] }
}

/** Where a landing that way (sg +1: flown along the heading, −1: against it) touches down: 60 m in from its end. */
export function touchdownOf(s: Strip, sg: number): [number, number] { return stripFrame(s).at(sg * (-s.length / 2 + TD_IN), 0) }
export const TD_IN = 60
/** THE GLIDE SLOPE landed that way (degrees): 3.5° — or steeper, as a bush pilot comes in over the hills, so the path
 *  clears the land under its 2 km final by 20 m (less near the threshold: 0 there, the full 20 by 400 m out); null where
 *  that would take more than 9° (that way isn't flown in — a one-way strip's blocked end: 14–24°; the open ways of the
 *  three hemmed-in strips 6.5–6.7°, Skyfall Rim's 5–6°, 2026-12-02). The landing guide (Plane.ts) and its PULL UP fly
 *  by it. Worked out once. */
export function glideSlope(map: MapData, s: Strip, sg: number): number | null {
  let m = SLOPES.get(map)
  if (!m) SLOPES.set(map, (m = new Map()))
  const k = s.id * 2 + (sg > 0 ? 1 : 0)
  let a = m.get(k)
  if (a === undefined) {
    const f = stripFrame(s), [tx, tz] = touchdownOf(s, sg), th = map.height(tx, tz)
    let t = Math.tan((GLIDE_MIN * Math.PI) / 180)
    for (let d = 25; d <= 2000; d += 10) t = Math.max(t, (map.height(tx - f.ux * sg * d, tz - f.uz * sg * d) + 20 * Math.min(1, d / 400) - th) / d)
    const deg = (Math.atan(t) * 180) / Math.PI
    m.set(k, (a = deg <= GLIDE_MAX ? deg : null))
  }
  return a
}
export const GLIDE_MIN = 3.5, GLIDE_MAX = 9
const SLOPES = new WeakMap<MapData, Map<number, number | null>>()
