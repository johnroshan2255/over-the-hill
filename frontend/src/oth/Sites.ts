import type { Landmark, MapData } from './MapData'
import type { Prop } from './Places'
import type { Rocks } from './Rocks'
import { breather } from './breath'

/**
 * THE VALLEY'S NEW PLACES (2026-11-06, the user: "a player drives along a mountain road, notices smoke rising behind
 * the trees, leaves the road … discovers an abandoned campsite, an old cabin by a lake, an old vehicle and a strange
 * note"; "caves big enough to drive through, lights on the walls"; "broken houses, hidden places — a terror feel"):
 * where they go, picked ONCE from the map (deterministic — the same valley every session), each by its own rule:
 *
 *   ghost     the HOLLOW HOUSE deep in the forest, far from every track
 *   ruin      two stone house ruins in the meadows and the woods' edges
 *   ranger    a ranger station beside a road, on its high ground
 *   garage    a roadside garage
 *   shelter   lean-tos on the river's banks
 *   hamlet    an abandoned hamlet in a forest clearing
 *   research  a survey camp on the high ground
 *   dock      docks at the ponds no cabin or camp has taken
 *   wreck     a truck lost at a river crossing
 *
 * Each keeps a disc of ground for itself (`keep`: the trees, bushes and stones there are taken out — World.build) and
 * leaves room round the places that were there. A NOTE at some (main.ts shows it when you stop by): a story the places
 * tell between them. Also here: the old landmarks' PADS grown back over (`regrowPads`).
 * (The cave — Sky Hollow, CaveWorld.ts — was REMOVED whole on 2026-12-02 at the user's word: planSites still spends
 *  its draws and its id, so every other place stands where it stood and keeps its number.)
 */
export interface SitePlan { sites: Landmark[]; keep: [number, number, number][] }

/** The NOTES — what the places say (by name; the old landmarks' too). */
export const NOTES: Record<string, { title: string; text: string }> = {
  'Survey Camp': { title: 'Field log, day 19', text: 'Readings off the scale again below the north ridge. Ivers says the instruments are fine. They are not fine. We pack up at first light. — the rest of the page is torn out.' },
  'Ranger Station 7': { title: 'Duty board', text: 'SURVEY TEAM OVERDUE 3 DAYS. Last radio contact from the north ridge. If found, bring them here. Do NOT go up there after dark.' },
  'The Hollow House': { title: 'Nailed to the door', text: 'WE ARE NOT HOME. — and under it, in another hand: They never left.' },
  'Ashford': { title: 'A water-stained register', text: 'Winter, \'58. The Hollow family stopped coming down to the village. The lamp in their upstairs window kept burning all the same.' },
  'The Drowned Truck': { title: 'A delivery slip on the seat', text: 'Ashford store — paraffin, rope, forty candles. URGENT. Deliver before dark.' },
  "Hank's Garage": { title: 'The workshop calendar', text: 'Every day crossed off but one, circled twice: "Ivers — collect survey truck." It was never collected.' },
  'Kingfisher Shelter': { title: 'Carved into the bench', text: 'Fished this river forty years. Never caught a thing after dark. Never stayed to try.' },
  'Copper Mine': { title: "Foreman's notice", text: 'Shaft 2 is CLOSED by order. Any man hearing tapping below the forty-metre level is to report it — and NOT to tap back.' },
  'Old Hut': { title: 'A letter under the stove', text: 'Hank — the lights are back on the ridge. I\'ve gone to my sister\'s in town. Feed the dog if he comes round. Don\'t go up there.' },
}

/** The places' names. */
const NAME: Partial<Record<Landmark['kind'], string[]>> = {
  ghost: ['The Hollow House'], ruin: ['Stonewall Ruin', "Miller's Ruin"],
  ranger: ['Ranger Station 7'], garage: ["Hank's Garage"], shelter: ['Kingfisher Shelter', 'River Lean-to'], hamlet: ['Ashford'],
  research: ['Survey Camp'], dock: ['Heron Dock', 'Old Jetty', 'Quiet Pier', "Fisher's Landing"], wreck: ['The Drowned Truck'],
}

/** Where the new places go (the valley only), clear of `taken` (the landmarks and camps there), of the things placed
 *  (props) and of each other. ids from `idBase`. */
export async function planSites(map: MapData, rocks: Rocks, props: Prop[], taken: Landmark[], idBase = 1000): Promise<SitePlan> {
  const sites: Landmark[] = [], keep: [number, number, number][] = []
  // (a scan's rows a breath apart — breath.ts: the same places, the page answering while they're found)
  const breath = breather()
  const half = map.half - 140
  const H = (x: number, z: number) => map.height(x, z)
  const mk: [number, number, number, number] = [0, 0, 0, 0]
  const mask = (x: number, z: number) => map.placeMask(x, z, mk)
  /** Rise and fall across a disc (its rim and half-rim, 16 ways): how far from flat. */
  const relief = (x: number, z: number, r: number) => {
    let lo = Infinity, hi = -Infinity
    for (let a = 0; a < 16; a++) for (const f of [0, 0.5, 1]) { const h = H(x + Math.cos(a * 0.3927) * r * f, z + Math.sin(a * 0.3927) * r * f); lo = Math.min(lo, h); hi = Math.max(hi, h) }
    return hi - lo
  }
  const dry = (x: number, z: number, r: number) => {
    for (let a = 0; a < 8; a++) for (const f of [0, 1]) {
      const px = x + Math.cos(a * 0.785) * r * f, pz = z + Math.sin(a * 0.785) * r * f
      if (mask(px, pz)[2] > 0.45 || map.onIsle(px, pz) || map.waterLevel(px, pz) !== null || map.placeMudAt(px, pz) > 0.3 || map.bridgeAt(px, pz) !== null) return false
    }
    return true
  }
  const all = () => [...taken, ...sites]
  const farFrom = (x: number, z: number, d: number) => all().every((l) => (l.x - x) ** 2 + (l.z - z) ** 2 > (d + l.r) ** 2)
  // (the small things — pebbles, logs, stumps — don't hold a place back: World.build clears them off its ground)
  const SMALL = new Set(['stones', 'log', 'stump', 'logs'])
  const big = props.filter((p) => !SMALL.has(p.kind))
  const propClear = (x: number, z: number, r: number) => big.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > r * r)
  // the big stones by 32 m cell (a check per candidate must not read all eleven thousand)
  const RC = 32, rockCells = new Map<number, { x: number; z: number; s: number }[]>()
  for (const k of rocks.all) if (k.s > 2.5) { const key = Math.floor(k.x / RC) * 4096 + Math.floor(k.z / RC); const l = rockCells.get(key); if (l) l.push(k); else rockCells.set(key, [k]) }
  const bigRock = (x: number, z: number, r: number) => {
    for (let i = Math.floor((x - r - 10) / RC); i <= Math.floor((x + r + 10) / RC); i++) for (let j = Math.floor((z - r - 10) / RC); j <= Math.floor((z + r + 10) / RC); j++) {
      for (const k of rockCells.get(i * 4096 + j) ?? []) if ((k.x - x) ** 2 + (k.z - z) ** 2 < (r + k.s * 0.5) ** 2) return true
    }
    return false
  }
  /** The way to the nearest track (rad, as a place's +z: atan2(dx, dz)) — the trackDist's slope, downhill. */
  const toTrack = (x: number, z: number) => { const e = 6, gx = map.trackDist(x + e, z) - map.trackDist(x - e, z), gz = map.trackDist(x, z + e) - map.trackDist(x, z - e); return Math.atan2(-gx, -gz) }
  let s = 0x5173e5
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const add = (kind: Landmark['kind'], x: number, z: number, rot: number, r: number, keepR: number, extra: Partial<Landmark> = {}) => {
    const names = NAME[kind] ?? [kind], n = sites.filter((l) => l.kind === kind).length
    const name = names[n % names.length]
    // (id + 1: the cave's, 2026-12-02 — the others keep their numbers)
    const l: Landmark = { id: idBase + 1 + sites.length, kind, name, x: +x.toFixed(2), z: +z.toFixed(2), y: +H(x, z).toFixed(2), rot: +rot.toFixed(3), r, ...extra }
    if (NOTES[name]) l.note = NOTES[name]
    sites.push(l)
    keep.push([x, z, keepR])
  }
  /** The best of a scan (a jittered grid, `step` m): ok() filters, score() ranks; n picked, `sep` m apart. */
  const pick = async (step: number, n: number, sep: number, ok: (x: number, z: number) => boolean, score: (x: number, z: number) => number, place: (x: number, z: number) => void) => {
    const cand: [number, number, number][] = []
    for (let gz = -half; gz < half; gz += step) for (let gx = -half; gx < half; gx += step) {
      if (gx === -half) { const w = breath(); if (w) await w }
      const x = gx + rnd() * step, z = gz + rnd() * step
      if (!farFrom(x, z, sep) || !ok(x, z)) continue
      cand.push([x, z, score(x, z)])
    }
    cand.sort((a, b) => b[2] - a[2])
    let got = 0
    for (const [x, z] of cand) { if (got >= n) break; if (!farFrom(x, z, sep)) continue; place(x, z); got++ }
  }
  const sp = map.meta.spawn
  const fromSpawn = (x: number, z: number) => Math.hypot(x - sp.x, z - sp.z)

  // (THE CAVE WORLD stood here, first — removed 2026-12-02: its scan's draws still spent, so every place after it is
  //  where it was)
  for (let gz = -half; gz < half; gz += 48) for (let gx = -half; gx < half; gx += 48) { rnd(); rnd() }
  // (… and its ground still HELD from the others — its mouth and its hill's apron, as they stood: the places after it
  //  chose round it then, and stay where they were; an open patch of the valley there now, its own trees standing)
  taken.push({ id: -1, kind: 'view', name: '', rot: 0, y: 0, r: 24, x: 1324.64, z: -1660.96 }, { id: -1, kind: 'view', name: '', rot: 0, y: 0, r: 125, x: 1324.64, z: -1751.21 })
  // ---- THE HOLLOW HOUSE: deep in the forest, as far from the tracks as the map will say (≥ 40 m), flat enough
  await pick(28, 1, 380, (x, z) => map.trackDist(x, z) > 40 && relief(x, z, 11) < 2.2 && dry(x, z, 12) && mask(x, z)[0] < 0.3 && !bigRock(x, z, 12),
    (x, z) => { let f = 0; for (let a = 0; a < 8; a++) f += mask(x + Math.cos(a * 0.785) * 28, z + Math.sin(a * 0.785) * 28)[3]; return f - relief(x, z, 11) * 0.5 },
    (x, z) => add('ghost', x, z, toTrack(x, z), 14, 18))
  // ---- THE HAMLET: a broad clearing at the forest's edge, off the road
  await pick(32, 1, 300, (x, z) => map.trackDist(x, z) > 34 && relief(x, z, 22) < 4.0 && dry(x, z, 22) && mask(x, z)[0] < 0.25 && !bigRock(x, z, 20),
    (x, z) => { let f = 0; for (let a = 0; a < 8; a++) f += mask(x + Math.cos(a * 0.785) * 34, z + Math.sin(a * 0.785) * 34)[3]; return Math.min(f, 4) - relief(x, z, 22) * 0.6 },
    (x, z) => add('hamlet', x, z, toTrack(x, z), 24, 28))
  // ---- THE SURVEY CAMP: on the high ground near a track
  await pick(30, 1, 280, (x, z) => { const td = map.trackDist(x, z); return td > 16 && td < 46 && relief(x, z, 10) < 2.4 && dry(x, z, 10) && !bigRock(x, z, 9) },
    (x, z) => H(x, z) - relief(x, z, 10) * 3, (x, z) => add('research', x, z, toTrack(x, z), 10, 12))
  // ---- THE RANGER STATION: beside a road (seen from it), on a rise
  await pick(22, 1, 220, (x, z) => { const td = map.trackDist(x, z); return td > 12 && td < 28 && relief(x, z, 10) < 2.4 && dry(x, z, 10) && !bigRock(x, z, 10) && propClear(x, z, 14) },
    (x, z) => H(x, z) * 0.05 - relief(x, z, 10) * 2 - Math.abs(fromSpawn(x, z) - 900) / 600, (x, z) => add('ranger', x, z, toTrack(x, z), 10, 13))
  // ---- THE GARAGE: by a road, on the low ground
  await pick(22, 1, 220, (x, z) => { const td = map.trackDist(x, z); return td > 12 && td < 24 && relief(x, z, 11) < 2.0 && dry(x, z, 11) && !bigRock(x, z, 11) && propClear(x, z, 16) },
    (x, z) => -H(x, z) * 0.03 - relief(x, z, 11) * 3, (x, z) => add('garage', x, z, toTrack(x, z), 11, 14))
  // ---- THE RUINS: open ground, the woods' edge, off the road
  await pick(30, 2, 360, (x, z) => map.trackDist(x, z) > 30 && relief(x, z, 8) < 1.8 && dry(x, z, 9) && !bigRock(x, z, 9),
    (x, z) => { const f = mask(x, z)[3]; return 1 - Math.abs(f - 0.35) * 2 - relief(x, z, 8) * 0.5 + rnd() * 0.3 }, (x, z) => add('ruin', x, z, rnd() * 6.283, 8, 10))
  // ---- THE RIVER SHELTERS: on the river's banks, flat, facing the water
  await pick(16, 2, 350, (x, z) => { const rd = map.riverDist(x, z); return rd > 9 && rd < 20 && map.trackDist(x, z) > 16 && relief(x, z, 5) < 1.0 && dry(x, z, 5) && !bigRock(x, z, 6) },
    (x, z) => -relief(x, z, 5) + rnd() * 0.5, (x, z) => {
      const e = 4, gx = map.riverDist(x + e, z) - map.riverDist(x - e, z), gz = map.riverDist(x, z + e) - map.riverDist(x, z - e)
      add('shelter', x, z, Math.atan2(-gx, -gz), 6, 7)
    })
  // ---- THE DOCKS: the ponds no landmark or camp is near — from the bank nearest a track, out toward the middle
  for (const P of map.meta.water.ponds ?? []) {
    if (sites.filter((l) => l.kind === 'dock').length >= 4) break
    if (Math.max(P.rx, P.rz) < 18 || !farFrom(P.cx, P.cz, 70 + Math.max(P.rx, P.rz))) continue
    const a = toTrack(P.cx, P.cz)
    let sx = P.cx, sz = P.cz, ok = false
    for (let d = 4; d < Math.max(P.rx, P.rz) * 1.6; d += 1) { sx = P.cx + Math.sin(a) * d; sz = P.cz + Math.cos(a) * d; if (H(sx, sz) > P.level + 0.3) { ok = true; break } }
    if (!ok || !propClear(sx, sz, 8)) continue
    add('dock', sx, sz, a + Math.PI, 6, 6, { style: String(P.level) })
  }
  // ---- THE WRECK: where a track fords the river, a little way down the bank
  {
    let done = false
    for (const L of map.meta.trails.lines) {
      if (done) break
      for (let i = 0; i < L.length && !done; i += 2) {
        const [x0, z0] = L[i]
        if (map.riverDist(x0, z0) > 3 || map.bridgeAt(x0, z0) !== null) continue
        for (let a = 0; a < 12 && !done; a++) {
          const x = x0 + Math.cos(a * 0.5236) * 14, z = z0 + Math.sin(a * 0.5236) * 14, rd = map.riverDist(x, z)
          if (rd < 2 || rd > 7 || map.trailDist(x, z) < 7 || !farFrom(x, z, 200) || !propClear(x, z, 10)) continue
          const wl = map.waterLevel(x0, z0) ?? H(x0, z0)
          add('wreck', x, z, a * 0.5236, 6, 7, { style: String(wl) })
          done = true
        }
      }
    }
  }
  return { sites, keep }
}

/** THE PADS GROWN BACK (2026-11-06 — scenery.mjs levelled each landmark's pad and painted it TRACK: a bald sand disc
 *  under every building): their ground is the real tracks' again (the distance to the tracks' centre lines, worked out
 *  afresh), a worn YARD before the door and a PATH from it to the nearest track; the rest grows grass. Into the trail
 *  texture (MapData.trailTex) after everything is placed (nothing moves). */
export function regrowPads(map: MapData, landmarks: Landmark[]): void {
  const g = map.inner, tex = map.trailTex.image.data as Uint8Array, hw = map.meta.trails.hw
  const lines = map.meta.trails.lines
  const KINDS = new Set(['cabin', 'shack', 'sawmill', 'mine', 'tower', 'view', 'meteorite'])
  const yardR: Record<string, number> = { cabin: 2.6, shack: 2.2, sawmill: 9, mine: 4.5, tower: 3.5, view: 3, meteorite: 0 }
  for (const l of landmarks) {
    if (!KINDS.has(l.kind)) continue
    const R = l.r + 9
    // the tracks' segments near it
    const segs: number[] = []
    for (const L of lines) for (let i = 0; i < L.length - 1; i++) {
      const [ax, az] = L[i], [bx, bz] = L[i + 1]
      if (Math.min(Math.hypot(ax - l.x, az - l.z), Math.hypot(bx - l.x, bz - l.z)) < R + 60) segs.push(ax, az, bx, bz)
    }
    const segD = (x: number, z: number) => {
      let best = 1e9
      for (let i = 0; i < segs.length; i += 4) {
        const ax = segs[i], az = segs[i + 1], dx = segs[i + 2] - ax, dz = segs[i + 3] - az, L2 = dx * dx + dz * dz || 1
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2))
        best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
      }
      return best
    }
    // the door's yard (in front, +z) and the path from it to the nearest track point
    const cs = Math.cos(l.rot), sn = Math.sin(l.rot), fz = l.kind === 'cabin' ? 6.4 : l.kind === 'shack' ? 4 : 2
    const yx = l.x + fz * sn, yz = l.z + fz * cs, yr = yardR[l.kind] ?? 2.5
    let px = yx, pz = yz, pd = 1e9
    for (let i = 0; i < segs.length; i += 4) for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const x = segs[i] + (segs[i + 2] - segs[i]) * t, z = segs[i + 1] + (segs[i + 3] - segs[i + 1]) * t, d = Math.hypot(x - yx, z - yz)
      if (d < pd) { pd = d; px = x; pz = z }
    }
    const pathD = (x: number, z: number) => {
      const dx = px - yx, dz = pz - yz, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - yx) * dx + (z - yz) * dz) / L2))
      return Math.hypot(x - yx - dx * t, z - yz - dz * t)
    }
    const i0 = Math.max(0, Math.floor((l.x - R - g.origin) / g.step)), i1 = Math.min(g.n - 1, Math.ceil((l.x + R - g.origin) / g.step))
    const j0 = Math.max(0, Math.floor((l.z - R - g.origin) / g.step)), j1 = Math.min(g.n - 1, Math.ceil((l.z + R - g.origin) / g.step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.origin + i * g.step, z = g.origin + j * g.step
      if (Math.hypot(x - l.x, z - l.z) > R) continue
      // (as a distance from a track's centre line: the ground paint draws a track where it's under hw)
      let d = segD(x, z)
      if (pd < 70) d = Math.min(d, pathD(x, z) + hw - 1.0)          // the path: ~2 m wide
      if (yr > 0) d = Math.min(d, Math.hypot(x - yx, z - yz) - yr + hw) // the yard
      const v = Math.round(Math.min(1, Math.max(0, d / 8)) * 255)
      const k = (j * g.n + i) * 4 // (R of the RGBA8: G the paving, B A the mud)
      // (on the old pad: the ground as worked out here; past it only the path and yard are added — whatever else the
      //  trail texture holds there stays)
      tex[k] = Math.hypot(x - l.x, z - l.z) < l.r + 7.5 ? v : Math.min(tex[k], v)
    }
  }
  map.trailTex.needsUpdate = true
}
