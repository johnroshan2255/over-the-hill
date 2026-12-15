/**
 * A FREE PLACE TO SET A CAR DOWN (src/oth/freeSpot.ts — docs/REST.md, 2026-12-15): the lattice of standing places and
 * the search on made-up ground. The real map: scripts/harness/spotmap.mjs; real players: coophost.mjs.
 */
import { PITCH, SETS, StandingPlaces, footGap, freeSpot, setOf, type Foot, type SpotWorld } from '../src/oth/freeSpot'

let failures = 0
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
/** a random number in [0, 1) from a seed (mulberry32) */
const rng = (seed: number) => () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

// ------------------------------------------------------------------------------------------------- the lattice
const LAT = new StandingPlaces()
const standingPlaces = (x: number, z: number, reach: number, set = -1) => LAT.near(x, z, reach, set)
{
  const P = standingPlaces(300, -1200, 120)
  let least = Infinity
  for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) least = Math.min(least, Math.hypot(P[a].x - P[b].x, P[a].z - P[b].z))
  check(Math.abs(least - PITCH) < 1e-6, `no two standing places nearer than the pitch (${least.toFixed(3)} m of ${PITCH})`)
  const n = [0, 0, 0, 0]
  for (const p of P) n[p.set]++
  check(Math.max(...n) - Math.min(...n) < P.length * 0.03, `dealt evenly into the four sets (${n.join(', ')} of ${P.length})`)
  // (a set's own points: twice the pitch apart along a row at the least — never neighbours)
  let own = Infinity
  for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) if (P[a].set === P[b].set) own = Math.min(own, Math.hypot(P[a].x - P[b].x, P[a].z - P[b].z))
  check(own > PITCH * 1.7, `a set's own places ≥ ${(PITCH * 1.7).toFixed(1)} m apart (${own.toFixed(2)} m)`)
  check(setOf(-1, 0) === 3 && setOf(0, -1) === 2 && setOf(-5, -3) === 1, 'the sets wrap below zero')
}
// (the same places whatever the search is centred on: one seen from two middles 31 m apart is one point, one set)
{
  const A = standingPlaces(-245, -341, 80), B = standingPlaces(-221, -361, 80)
  const key = (p: { x: number; z: number }) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`
  const mA = new Map(A.map((p) => [key(p), p.set]))
  let shared = 0, same = 0
  for (const p of B) { const s = mA.get(key(p)); if (s !== undefined) { shared++; if (s === p.set) same++ } }
  check(shared > 200 && same === shared, `two searches 31 m apart see the same places in the same sets (${same} of ${shared})`)
}

// ------------------------------------------------------------------------------------------- the search: ground
const car = { hx: 1.14, hz: 2.32 }
const flat: SpotWorld = { places: LAT, play: 6144, height: () => 50, wet: () => false, tree: () => false, solid: () => false }
const four = (W: SpotWorld, x: number, z: number, heading: number, others: Foot[] = [], more: Partial<Parameters<typeof freeSpot>[1]> = {}) =>
  [0, 1, 2, 3].map((set) => freeSpot(W, { x, z, heading, ...car, set, others, ...more }))
/** the least gap, box to box, among the found (and the middle's own car, if `host`) */
const leastGap = (S: (ReturnType<typeof freeSpot>)[], heading: number, host?: { x: number; z: number }): number => {
  const F: Foot[] = S.filter((s) => s).map((s) => ({ x: s!.x, z: s!.z, r: Math.hypot(car.hx, car.hz), h: heading, ...car }))
  if (host) F.push({ x: host.x, z: host.z, r: Math.hypot(car.hx, car.hz), h: heading, ...car })
  let g = Infinity
  for (let a = 0; a < F.length; a++) for (let b = a + 1; b < F.length; b++) g = Math.min(g, footGap(F[a], F[b]))
  return g
}
/** the same with each one's own heading (a road's places face along it) */
const leastGap2 = (S: NonNullable<ReturnType<typeof freeSpot>>[], host: { x: number; z: number }, hostH: number): number => {
  const R = Math.hypot(car.hx, car.hz), F: Foot[] = [...S.map((s) => ({ x: s.x, z: s.z, r: R, h: s.heading, ...car })), { x: host.x, z: host.z, r: R, h: hostH, ...car }]
  let g = Infinity
  for (let a = 0; a < F.length; a++) for (let b = a + 1; b < F.length; b++) g = Math.min(g, footGap(F[a], F[b]))
  return g
}
{
  // open flat ground, a thousand middles and headings: all four found, near, apart, off the middle
  const r = rng(7)
  let worstD = 0, least = Infinity, none = 0
  for (let n = 0; n < 1000; n++) {
    const x = (r() - 0.5) * 8000, z = (r() - 0.5) * 8000, h = r() * Math.PI * 2
    const S = four(flat, x, z, h)
    if (S.some((s) => !s)) { none++; continue }
    worstD = Math.max(worstD, ...S.map((s) => s!.d))
    least = Math.min(least, leastGap(S, h, { x, z }))
  }
  check(none === 0, 'open ground: a place for each of the four, at 1000 middles')
  check(worstD < 18, `… each within 18 m of the middle (the farthest ${worstD.toFixed(1)} m)`)
  check(least >= 1.9, `… no two cars, nor the middle's own, nearer than 1.9 m box to box (${least.toFixed(2)} m)`)
}
{
  // two players with DIFFERENT middles and headings (a host who drives; one left at the start): still never one place
  const r = rng(11), R = Math.hypot(car.hx, car.hz)
  let least = Infinity
  for (let n = 0; n < 2000; n++) {
    const x = (r() - 0.5) * 4000, z = (r() - 0.5) * 4000
    const a = freeSpot(flat, { x, z, heading: r() * 6.28, ...car, set: Math.floor(r() * 4), others: [] })!
    const sb = Math.floor(r() * 4)
    const b = freeSpot(flat, { x: x + (r() - 0.5) * 30, z: z + (r() - 0.5) * 30, heading: r() * 6.28, ...car, set: sb, others: [] })!
    if (setOf(0, 0) < 0) continue
    // (found apart by their sets alone — neither is told of the other)
    const sa = standingPlaces(a.x, a.z, 0.01)[0].set
    if (sa !== sb) least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z) - 2 * R)
  }
  check(least >= PITCH - 2 * R - 1e-6 && least > 1.5, `two of different sets, unseen by each other, any middles, any headings: their cars' circles ≥ ${(PITCH - 2 * R).toFixed(2)} m apart (${least.toFixed(2)} m)`)
}
// ------------------------------------------------------------------------------------------------- the roads
{
  // two roads that cross, one that runs 5 m beside the first for a while: every place ≥ the pitch from every other
  const line = (x0: number, z0: number, x1: number, z1: number): [number, number][] => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 8); return Array.from({ length: n + 1 }, (_, k) => [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n] as [number, number]) }
  const SP = new StandingPlaces([line(-300, 0, 300, 0), line(10, -250, -40, 260), line(-200, 5, 0, 5), line(-300, 0.5, -100, 2)])
  const P = SP.near(0, 0, 320)
  let least = Infinity
  // (by cells: 3 300 places)
  const G = new Map<string, number[]>()
  P.forEach((p, n) => { const k = `${Math.floor(p.x / 8)},${Math.floor(p.z / 8)}`; G.set(k, [...(G.get(k) ?? []), n]) })
  P.forEach((p, n) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const m of G.get(`${Math.floor(p.x / 8) + i},${Math.floor(p.z / 8) + j}`) ?? []) if (m > n) least = Math.min(least, Math.hypot(p.x - P[m].x, p.z - P[m].z)) })
  const roads = P.filter((p) => p.along !== undefined)
  check(least >= PITCH - 1e-6, `roads that cross and run side by side, and the lattice round them: no two places nearer than the pitch (${least.toFixed(3)} m; ${roads.length} on the roads, ${P.length - roads.length} off them)`)
  const first = roads.filter((p) => p.line === 0)
  check(first.length >= 73 && first.length <= 75 && [0, 1, 2, 3].every((k) => Math.abs(first.filter((p) => p.set === k).length - 18.75) < 1), `a 600 m road: a place every 8 m (${first.length}), a player's own every 32 m`)
  check(roads.filter((p) => p.line === 3).length === 0 && roads.filter((p) => p.line === 2).length < 3, 'a road laid along another: its places left out where the first has its own')
}
{
  // A ROAD ALONG A HILLSIDE: level ground only within 3.5 m of its line — the hill 60 % either side; at every angle,
  // straight and round a bend (r 60 m). The host on it, facing along it: all four in line, near, facing its way.
  let worst = 0, none = 0, tries = 0, off = 0, askew = 0
  const D: number[] = []
  for (let deg = 0; deg < 360; deg += 5) for (const bend of [0, 60]) {
    const a = (deg * Math.PI) / 180, ux = Math.cos(a), uz = Math.sin(a)
    // (the road's line: straight, or an arc of radius `bend` — its points every 8 m; the ground from the nearest of them)
    const L: [number, number][] = []
    for (let t = -160; t <= 160; t += 8) {
      if (!bend) L.push([ux * t, uz * t])
      else { const th = t / bend; L.push([(Math.sin(th) * ux - (1 - Math.cos(th)) * -uz) * bend, (Math.sin(th) * uz - (1 - Math.cos(th)) * ux) * bend]) }
    }
    const offRoad = (x: number, z: number) => {
      let best = Infinity
      for (let k = 0; k + 1 < L.length; k++) { const dx = L[k + 1][0] - L[k][0], dz = L[k + 1][1] - L[k][1], t = Math.max(0, Math.min(1, ((x - L[k][0]) * dx + (z - L[k][1]) * dz) / (dx * dx + dz * dz))); best = Math.min(best, Math.hypot(x - L[k][0] - dx * t, z - L[k][1] - dz * t)) }
      return best
    }
    const road: SpotWorld = { ...flat, places: new StandingPlaces([L]), height: (x, z) => 50 + Math.max(0, offRoad(x, z) - 3.5) * 0.6 }
    for (const k of [14, 20, 23]) {
      const h = Math.atan2(-(L[k + 1][0] - L[k][0]), -(L[k + 1][1] - L[k][1]))
      // (the host anywhere along its stretch, a little off the middle of the road)
      const hxz = { x: L[k][0] + (L[k + 1][0] - L[k][0]) * 0.37, z: L[k][1] + (L[k + 1][1] - L[k][1]) * 0.37 }
      const S = four(road, hxz.x, hxz.z, h)
      tries += 4
      for (const s of S) {
        if (!s || s.steep) { none++; continue }
        worst = Math.max(worst, s.d); D.push(s.d)
        if (offRoad(s.x, s.z) > 0.5) off++
      }
      if (S.every((s) => s) && leastGap2(S as NonNullable<(typeof S)[number]>[], hxz, h) < 2) askew++
    }
  }
  D.sort((p, q) => p - q)
  check(none === 0, `a 7 m shelf along a 60 % hillside with its road, every 5° round, straight and bent: a gentle place for all four (${tries - none} of ${tries})`)
  check(worst <= 36 && off === 0, `… all on the road, a median ${D[D.length >> 1].toFixed(0)} m from the host, the farthest ${worst.toFixed(1)} m`)
  check(askew === 0, '… each facing along the road there, no two (nor the host) nearer than 2 m box to box')
}
{
  // water: a lake's shore through the middle — nobody in it, nobody across a river
  const lake: SpotWorld = { ...flat, wet: (x) => x > 4 }
  const S = four(lake, 0, 0, 0)
  check(S.every((s) => s && s.x + car.hz + 0.3 <= 4.001), 'by a shore: all four on the land, no corner in the water')
  const river: SpotWorld = { ...flat, wet: (x) => x > 10 && x < 16 }
  const T = four(river, 0, 0, 0)
  check(T.every((s) => s && s.x < 10), 'by a river 10 m off: nobody set down on its far bank')
  // (a road over that river by a bridge: nobody on the deck; a place past it on THE ROAD THE HOST IS ON may be taken —
  //  the others' far-bank places, and the lattice's over there, not)
  const over: [number, number][] = Array.from({ length: 41 }, (_, k) => [-160 + k * 8, 0] as [number, number])
  const bridged: SpotWorld = { ...river, places: new StandingPlaces([over]) }
  const V = four(bridged, 4, 0, Math.PI / 2)
  check(V.every((s) => s && !(s.x + car.hz + 0.3 > 10 && s.x - car.hz - 0.3 < 16)), `a road over the river by a bridge, the host on it 6 m from the water: all four found, none on the deck (x ${V.map((s) => s?.x.toFixed(0)).join(', ')})`)
  // (the near bank taken up — a fifth and sixth car parked on the verge places: someone goes over the bridge, on the road)
  const full: SpotWorld = { ...bridged, wet: (x, z) => (x > 10 && x < 16) || (Math.abs(z) > 3 && x < 10) }
  const X = four(full, 4, 0, Math.PI / 2)
  check(X.every((s) => s && s.road), `… only the road dry on the near bank: all four on the road (x ${X.map((s) => s?.x.toFixed(0)).join(', ')})`)
  const W2 = four(bridged, 4, 20, Math.PI / 2)
  check(W2.every((s) => s && s.x < 10), '… the host 20 m off that road: nobody across the river')
  const cliff: SpotWorld = { ...flat, height: (x) => (x > 12 ? 62 : 50) }
  const U = four(cliff, 0, 0, 0)
  check(U.every((s) => s && s.x < 12), 'under a 12 m cliff: nobody set down on its top')
}
{
  // trees, rocks, the others
  const r = rng(3), trees: [number, number][] = []
  for (let n = 0; n < 1400; n++) trees.push([(r() - 0.5) * 200, (r() - 0.5) * 200])   // (a wood: one a 28 m²)
  const R = Math.hypot(car.hx, car.hz)
  const wood: SpotWorld = { ...flat, tree: (x, z, rr) => trees.some(([tx, tz]) => (tx - x) ** 2 + (tz - z) ** 2 < rr * rr) }
  const S = four(wood, 0, 0, 1)
  check(S.every((s) => s && !trees.some(([tx, tz]) => Math.hypot(tx - s.x, tz - s.z) < R + 0.4)), `in a wood (a tree a 28 m²): all four clear of every trunk (${S.map((s) => s?.d.toFixed(0)).join(', ')} m off)`)
  // (rocks: 4 m boulders, the physics' query stood in for by circle against the box's circle)
  const rocks: [number, number][] = []
  for (let n = 0; n < 300; n++) rocks.push([(r() - 0.5) * 200, (r() - 0.5) * 200])
  let asked = 0
  const stony: SpotWorld = { ...flat, solid: (x, z, _h, hx, hz) => { asked++; return rocks.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 2 + Math.hypot(hx, hz)) } }
  const T = four(stony, 0, 0, 1)
  check(T.every((s) => s && !rocks.some(([tx, tz]) => Math.hypot(tx - s.x, tz - s.z) < 2 + R)), 'among boulders: all four clear of every rock')
  check(asked < 80, `… the physics asked ${asked} times for the four (the cheap tests first)`)
  // (someone already standing on the place a newcomer would take: the next of its own)
  const first = freeSpot(flat, { x: 0, z: 0, heading: 0, ...car, set: 2, others: [] })!
  const parked: Foot = { x: first.x + 0.8, z: first.z - 0.5, r: R, h: 0.7, ...car }
  const next = freeSpot(flat, { x: 0, z: 0, heading: 0, ...car, set: 2, others: [parked] })!
  check(footGap({ x: next.x, z: next.z, r: R, h: 0, ...car }, parked) >= 2, `a car seen on the place: the next one, ≥ 2 m from it box to box (${footGap({ x: next.x, z: next.z, r: R, h: 0, ...car }, parked).toFixed(2)} m)`)
  const walker: Foot = { x: first.x + 1.5, z: first.z, r: 0.6 }
  const by = freeSpot(flat, { x: 0, z: 0, heading: 0, ...car, set: 2, others: [walker] })!
  check(Math.hypot(by.x - walker.x, by.z - walker.z) - R - 0.6 >= 1.5 - 1e-9, 'a walker seen there: not set down on them')
}
{
  // nowhere: all water — null, the caller leaves the car where it is; the land's edge kept
  check(freeSpot({ ...flat, wet: () => true }, { x: 0, z: 0, heading: 0, ...car, set: 0, others: [] }) === null, 'all water: null')
  const S = four(flat, 6144 - 50, 0, 0)
  check(S.every((s) => s && Math.abs(s.x) <= 6144 - 60), "by the map's edge: all four 60 m inside it")
  // (only steeper ground: taken, and said)
  const slope: SpotWorld = { ...flat, height: (x) => 50 + x * 0.36 }
  const s = freeSpot(slope, { x: 0, z: 0, heading: 0, ...car, set: 1, others: [] })
  check(!!s && s.steep, 'a 36 % hillside all round: a place taken by the steeper rule, and said so')
  check(freeSpot({ ...flat, height: (x, z) => 50 + (x + z) * 0.33 }, { x: 0, z: 0, heading: 0, ...car, set: 1, others: [] }) === null, 'a 47 % hillside across the axes (33 % along each): null — the slope measured all round')
  // (nothing within 90 m, a shelf 150 m off: found there)
  const shelf = freeSpot({ ...flat, height: (x) => (x > 140 && x < 170 ? 134 : 50 + x * 0.6) }, { x: 0, z: 0, heading: 0, ...car, set: 1, others: [] })
  check(!!shelf && shelf.x > 140 && shelf.x < 170 && !shelf.steep, `nothing within 90 m, a shelf 150 m up the hillside: found there by the longer search (${shelf?.d.toFixed(0)} m off)`)
  const far = freeSpot({ ...flat, wet: (x, z) => Math.hypot(x, z) > 2 && Math.hypot(x, z) < 120 && Math.abs(z) > 1.5 }, { x: 0, z: 0, heading: 0, ...car, set: 1, others: [] })
  check(!!far && far.d > 120, `a causeway 3 m wide through 120 m of water: too narrow to stand on — the land past it (${far?.d.toFixed(0)} m off)`)
  const wide = freeSpot({ ...flat, wet: (x, z) => Math.hypot(x, z) < 120 && Math.abs(z) > 4 }, { x: 0, z: 0, heading: Math.PI / 2, ...car, set: 1, others: [] })
  check(!!wide && Math.abs(wide.z) < 4 - car.hx, `a causeway 8 m wide through 120 m of water: a place on it or past it (${wide?.d.toFixed(0)} m off)`)
  check(freeSpot({ ...flat, height: (x) => 50 + x * 0.6 }, { x: 0, z: 0, heading: 0, ...car, set: 1, others: [] }) === null, 'a 60 % hillside all round: null')
}
// (the garage's longest car, any two headings, on neighbouring places: clear)
{
  const long = { hx: 1.1, hz: 2.53 }, R = Math.hypot(long.hx, long.hz)
  let g = Infinity
  for (let a = 0; a < 36; a++) for (let b = 0; b < 36; b++) for (let d = 0; d < 12; d++) {
    const t = (d * Math.PI) / 6
    g = Math.min(g, footGap({ x: 0, z: 0, r: R, h: (a * Math.PI) / 18, ...long }, { x: Math.cos(t) * PITCH, z: Math.sin(t) * PITCH, r: R, h: (b * Math.PI) / 18, ...long }))
  }
  check(g > 1.8, `the longest car (5.06 m) on neighbouring places, any two headings: ${g.toFixed(2)} m apart at the least`)
}
void SETS
console.log(failures ? `\n${failures} FAILED` : '\nALL PASS')
process.exit(failures ? 1 : 0)
