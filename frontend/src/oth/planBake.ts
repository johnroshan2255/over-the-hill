import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { MapData } from './MapData'
import type { PreparedMap } from './mapPrep'
import { placeThings } from './Places'
import { freshTowers, seatTowers } from './Regions'
import { Rocks } from './Rocks'
import { planSites } from './Sites'
import type { TerrainShadow } from './TerrainShadow'
import { placeTrees, TREE_STRIDE, type Trees } from './Trees'
import { SHOPS } from './shopDefs'
import type { Tier } from './quality'
import type { LaidWardens, Plans } from './plans'
import { placeBushes } from './Bushes'
import { boxGround, roundRows, shortNumbers } from './ready'
import { cullWardens } from './wardenCull'
import { planWardens } from './Wardens'
import { decodeWardens, encodeWardens, type WardenRec } from './wardenRec'

/** The Wardens' plan finished (Wardens.ts planWardens, wardenCull.ts), in the recording's form, with what it did to the map. */
async function layOut(map: MapData, rocks: Rocks, rec: WardenRec): Promise<LaidWardens> {
  const N = map.far.nb, was = N.slice(), paths = map.meta.paths, n0 = paths?.lines.length ?? 0
  const plan = await planWardens(map, rocks, rec)
  cullWardens(map, plan)
  const at: number[] = [], to: number[] = []
  let last = 0
  for (let i = 0; i < N.length; i++) if (N[i] !== was[i]) { if (i % 4 !== 2) throw new Error("the Wardens' plan changed more of the outland's grid than its rock"); at.push(i - last); to.push(N[i]); last = i }
  const P = map.meta.paths, alleys = P ? P.lines.slice(n0).map((L, i) => [L, P.to[n0 + i]] as [[number, number][], string]) : []
  const whole = { plan: plan as unknown as WardenRec['plan'], flat: [], alleys }
  const bytes = encodeWardens(whole), back = decodeWardens(bytes)
  near(plan, back.plan, 'the plan', new Set())
  return { plan: bytes, rockAt: new Uint32Array(at), rock: new Uint8Array(to) }
}
/** The two the same — numbers to a millimetre (the form's own step), or it throws. */
function near(a: unknown, b: unknown, at: string, seen: Set<unknown>): void {
  if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 0.00101) throw new Error(`${at}: ${a} read back as ${b}`); return }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if (seen.has(a)) return
    seen.add(a)
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) near((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`, seen)
    return
  }
  if (a !== b) throw new Error(`${at}: ${String(a)} read back as ${String(b)}`)
}

/**
 * THE SMALL THINGS AND THE NEW SITES PLACED BY THE BUILD (plans.ts — 2026-12-22): World.build's own steps, in its order,
 * up to `planSites` and the Wardens' plan, on the prepared map — in Node (scripts/oth/ready.mjs). Nothing is drawn: the rocks are made for
 * where they stand. Change World.build's order there, change it here: `placedcheck.mjs` compares the two worlds.
 */
export async function bakePlans(p: PreparedMap, rec: WardenRec): Promise<Plans> {
  const g = boxGround(p.innerH.slice(), p.meta.inner)   // (the ground as it's read back: the rows' heights stand on it)
  const map = new (MapData as unknown as new (p: PreparedMap) => MapData)(p)
  const run = <R>(g: Generator<void, R, void>): R => { for (;;) { const r = g.next(); if (r.done) return r.value } }
  seatTowers(map)
  const rocks = new Rocks(map, { uniforms: {} } as unknown as Atmosphere, { uniforms: {} } as unknown as TerrainShadow, { name: 'ultra', rockReach: 900, rockNear: 200 } as unknown as Tier, new GFX.Vector4())
  const joins = map.meta.joins
  if (joins?.roads.length) rocks.removeWithin(joins.roads.flatMap((L) => L.map(([x, z]) => [x, z, map.roadHW + 2.5] as [number, number, number])))
  run(rocks.stampFootprint())
  const t: number[] = []
  run(placeTrees(map, rocks, t, 'box'))
  const data = new Float32Array(t)
  const b: number[] = []
  run(placeBushes(map, rocks, b, 'box'))
  const placed = run(placeThings(map, rocks, { data, count: data.length / TREE_STRIDE } as unknown as Trees))
  const things = JSON.stringify(placed, shortNumbers)   // (as they were given: what follows may touch them)
  map.meta.landmarks = [...(map.meta.landmarks ?? []), ...freshTowers(map), ...SHOPS.map((s) => ({ id: s.id, kind: 'shop' as const, name: s.name, x: s.x, z: s.z, y: map.height(s.x, s.z), rot: s.rot, r: 9 }))]
  const sites = await planSites(map, rocks, placed.props, [...(map.meta.landmarks ?? []), ...placed.camps], 1000)
  return { trees: t.length / TREE_STRIDE, placed: JSON.parse(things), sites, woods: roundRows(data, TREE_STRIDE, g), scrub: roundRows(new Float32Array(b), 7, g), wardens: await layOut(map, rocks, rec) }
}
