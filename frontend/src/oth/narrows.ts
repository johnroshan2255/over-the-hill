/**
 * THE ROADS' PLACES (2026-12-17 — the user's Over the Hill frames: "we need a lot of places like this"): along every road,
 * one spot every ~130 m is given a KIND by its own hash — so the rocks (Rocks.ts) and the trees (Trees.ts) agree on
 * where each kind lies and never pile onto one stretch:
 *   wet     water within ~55 m: boulders on both sides of the way and out in the shallows (Rocks)
 *   narrow  big boulders lining the way, both sides or one (Rocks)
 *   gorge   the way running downhill: HUGE boulders, taller than the car, close on both sides (Rocks)
 *   ledge   a hillside track: blocky rocks stacked into a wall along its downhill edge, boulders up the other (Rocks)
 *   forest  trees — spruce and larch — standing right at the track's edge, both sides, two rows (Trees)
 *   burnt   a stand of dead grey trees on the slope the track crosses (Trees)
 * Never near the start, the places, the bridges' ends or the map's edge. ?narrows=0: none of them (the A/B).
 */
import { gameParams } from '../settings'
import type { MapData } from './MapData'
import { START_SPOTS } from './start'

export type RoadPlaceKind = 'wet' | 'narrow' | 'gorge' | 'ledge' | 'forest' | 'burnt'
export interface RoadPlace {
  /** the spot on the way's centre line, its direction, the way's half width */
  cx: number; cz: number; ux: number; uz: number; hw: number
  kind: RoadPlaceKind
  /** the side (−1 / 1, across: x − uz·side, z + ux·side) the ground falls to (ledge), or the water lies (wet) */
  side: number
  seed: number
}

export const ROAD_PLACES_ON = gameParams().get('narrows') !== '0'

const CACHE = new WeakMap<MapData, RoadPlace[]>()

function hash(a: number, b: number, salt: number): number {
  let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(salt, 83492791) ^ 0x2545f491) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}

/** Every road's places (made once a map). */
export function roadPlaces(map: MapData): RoadPlace[] { const g = roadPlacesBy(map); for (;;) { const r = g.next(); if (r.done) return r.value } }
/** … a stretch of road at a time (the outland's woods are placed in play: all at once it was a frame of ~130 ms on a slow CPU). */
export function* roadPlacesBy(map: MapData): Generator<void, RoadPlace[], void> {
  if (!ROAD_PLACES_ON) return []
  const had = CACHE.get(map)
  if (had) return had
  const out: RoadPlace[] = []
  const lines: [number[][], number][] = [
    ...map.meta.trails.lines.map((L) => [L, map.meta.trails.hw] as [number[][], number]),
    ...(map.play > map.half + 100 ? (map.meta.outland?.trails?.lines ?? []).map((L) => [L, map.roadHW] as [number[][], number]) : []),
  ]
  const avoid: [number, number, number][] = [
    [map.meta.spawn.x, map.meta.spawn.z, 70],
    ...(map.meta.landmarks ?? []).map((l) => [l.x, l.z, (l.r ?? 20) + 25] as [number, number, number]),
    ...(map.meta.outland?.places ?? []).map((q) => [q.x, q.z, (q.r ?? 40) + 25] as [number, number, number]),
    ...(map.meta.bridges ?? []).flatMap((b) => [[b.x0, b.z0, 35], [b.x1, b.z1, 35], [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 35]] as [number, number, number][]),
  ]
  // (the lane of the start's base — start.ts: open, no wood set along the first metres driven)
  const foot = START_SPOTS[map.meta.id]?.base?.lane.at(-1)
  const lim = map.play - 60
  // (the user: "make sure the entire map is like this — the outland is full of free space, use it there": out there a spot
  //  every ~95 m and most of them given a kind; the valley's every ~130 m)
  const inBox = (x: number, z: number) => Math.abs(x) < map.half && Math.abs(z) < map.half
  const wet = (x: number, z: number) => map.waterAt(x, z) !== null
  let seen = 0
  for (const [L, hw] of lines) {
    if (foot && Math.hypot(L[0][0] - foot[0], L[0][1] - foot[1]) < 0.5) continue
    let t = 0
    for (let i = 1; i < L.length; i++) {
      const [x0, z0] = L[i - 1], dx = L[i][0] - x0, dz = L[i][1] - z0, l = Math.hypot(dx, dz)
      if (l < 1e-3) continue
      const ux = dx / l, uz = dz / l
      for (; t < l; t += inBox(x0 + ux * t, z0 + uz * t) ? 130 : 95) {
        if (++seen % 8 === 0) yield
        const cx = x0 + ux * t, cz = z0 + uz * t, box = inBox(cx, cz)
        if (Math.max(Math.abs(cx), Math.abs(cz)) > lim || avoid.some(([ax, az, ar]) => (cx - ax) ** 2 + (cz - az) ** 2 < ar * ar)) continue
        const seed = hash(Math.round(cx), Math.round(cz), 91), u = (seed & 0xffff) / 0xffff
        let water = 0
        for (const side of [-1, 1]) for (const d of [14, 30, 55]) if (!water && wet(cx - uz * (hw + d) * side, cz + ux * (hw + d) * side)) water = side
        if (water) { if (u < 0.8) out.push({ cx, cz, ux, uz, hw, kind: 'wet', side: water, seed }); continue }
        const yc = map.height(cx, cz)
        const yl = map.height(cx + uz * (hw + 10), cz - ux * (hw + 10)), yr = map.height(cx - uz * (hw + 10), cz + ux * (hw + 10))
        const cross = Math.abs(yl - yr) / (2 * (hw + 10)), down = yl < yr ? -1 : 1
        const along = Math.abs(map.height(cx + ux * 15, cz + uz * 15) - map.height(cx - ux * 15, cz - uz * 15)) / 30
        void yc
        let kind: RoadPlaceKind | null = null
        if (box) {
          if (cross > 0.32) kind = u < 0.32 ? 'ledge' : u < 0.42 ? 'burnt' : u < 0.56 ? 'forest' : null
          else if (along > 0.07) kind = u < 0.24 ? 'gorge' : u < 0.36 ? 'forest' : u < 0.44 ? 'narrow' : null
          else kind = u < 0.14 ? 'narrow' : u < 0.32 ? 'forest' : u < 0.36 ? 'burnt' : u < 0.42 ? 'gorge' : null
        } else {
          if (cross > 0.32) kind = u < 0.4 ? 'ledge' : u < 0.56 ? 'burnt' : u < 0.78 ? 'forest' : null
          else if (along > 0.07) kind = u < 0.3 ? 'gorge' : u < 0.52 ? 'forest' : u < 0.68 ? 'narrow' : null
          else kind = u < 0.22 ? 'narrow' : u < 0.5 ? 'forest' : u < 0.6 ? 'burnt' : u < 0.7 ? 'gorge' : null
        }
        if (kind) out.push({ cx, cz, ux, uz, hw, kind, side: down, seed })
      }
      t -= l
    }
  }
  CACHE.set(map, out)
  return out
}
