// THE EVENTS' NUMBERS AND COURSES, out of their specs and the map (docs/EVENTS.md): docs/EVENTS.md's own json block
// (the rules they share) and each docs/events/*.md's (an event's numbers) collected, and the COURSES laid on the
// valley — a race's road and checkpoints to each tower, the peaks to climb, the hilltops to hold, the grounds to hide
// in — worked out here from the map's own files (public/oth/valley: meta.json's trails, height.bin) and the towers'
// places (src/oth/Regions.ts). Written to proto/events.json: the server (backend/src/events.rs) and the game
// (src/oth/Events.ts) both read it — one set of numbers, the specs'.
//   node scripts/oth/events.mjs          (in frontend/; --check: fails if proto/events.json is out of date)
// Run it again after a map bake that moves the trails or the ground, or a tower moved in Regions.ts.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../../..')
const docs = path.join(root, 'docs'), out = path.join(root, 'proto/events.json')
const MAP = 'valley', mapDir = path.join(root, 'frontend/public/oth', MAP)

// ---- the specs
const block = (file) => {
  const md = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') // (a Windows checkout's CRLF)
  const blocks = [...md.matchAll(/```json\n([\s\S]*?)```/g)]
  if (!blocks.length) throw new Error(`${file}: no json block`)
  const j = JSON.parse(blocks[blocks.length - 1][1])
  // every time is a whole number of ticks
  const walk = (o, at) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') walk(v, `${at}.${k}`); else if (/Ticks$/.test(k) && (!Number.isInteger(v) || v < 0)) throw new Error(`${file}: ${at}.${k} = ${v} is not a whole number of ticks`) } }
  walk(j, path.basename(file))
  return j
}
const rules = block(path.join(docs, 'EVENTS.md'))
// (what the events pay beside the ◆ — docs/events/REWARDS.md: titles, paints; not an event's spec)
const rewards = block(path.join(docs, 'events', 'REWARDS.md'))
{
  const ids = new Set()
  for (const group of ['titles', 'paints', 'gear']) for (const r of rewards[group] ?? []) {
    if (!r.id || ids.has(r.id)) throw new Error(`REWARDS.md: no id, or "${r.id}" twice`)
    ids.add(r.id)
    const n = r.need ?? {}, keys = Object.keys(n)
    if (keys.length !== 1 || !['played', 'wins', 'won', 'each'].includes(keys[0])) throw new Error(`REWARDS.md: ${r.id}'s need is one of played / wins / won / each`)
    if (group === 'paints' && !/^#[0-9a-f]{6}$/.test(r.hex)) throw new Error(`REWARDS.md: ${r.id}'s hex`)
  }
}
const kinds = {}
for (const f of fs.readdirSync(path.join(docs, 'events')).filter((f) => f.endsWith('.md') && f !== 'REWARDS.md').sort()) {
  const k = block(path.join(docs, 'events', f))
  if (!k.id || kinds[k.id]) throw new Error(`${f}: no id, or the id twice`)
  kinds[k.id] = { ...k, spec: `docs/events/${f}` }
}
for (const id of rules.order) if (!kinds[id]) throw new Error(`docs/EVENTS.md orders "${id}", which has no spec`)
for (const r of [...rewards.titles, ...rewards.paints, ...rewards.gear]) if (r.need.won && !kinds[r.need.won]) throw new Error(`REWARDS.md: ${r.id} needs a "${r.need.won}" won — no such event`)

// ---- the map: the ground (as the server's map.rs reads it), the trails, the towers
const meta = JSON.parse(fs.readFileSync(path.join(mapDir, 'meta.json'), 'utf8'))
const G = meta.inner, raw = fs.readFileSync(path.join(mapDir, 'height.bin'))
if (raw.length < G.n * G.n * 2) throw new Error('height.bin is short')
const hAt = (i, j) => { i = Math.max(0, Math.min(G.n - 1, i)); j = Math.max(0, Math.min(G.n - 1, j)); return G.min + (raw.readUInt16LE((j * G.n + i) * 2) * G.range) / 65535 }
// (THE OUTLAND too, 2026-12-01: the world's 8 m grid out of the box — far.bin, as the server's map.rs reads it now)
const F = meta.far, rawF = fs.readFileSync(path.join(mapDir, 'far.bin'))
if (rawF.length < F.n * F.n * 2) throw new Error('far.bin is short')
const fAt = (i, j) => { i = Math.max(0, Math.min(F.n - 1, i)); j = Math.max(0, Math.min(F.n - 1, j)); return F.min + (rawF.readUInt16LE((j * F.n + i) * 2) * F.range) / 65535 }
const HF = (x, z) => {
  const top = F.n - 1.0001, fx = Math.max(0, Math.min(top, (x - F.origin) / F.step)), fz = Math.max(0, Math.min(top, (z - F.origin) / F.step))
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j
  const a = fAt(i, j) + (fAt(i + 1, j) - fAt(i, j)) * tx, b = fAt(i, j + 1) + (fAt(i + 1, j + 1) - fAt(i, j + 1)) * tx
  return a + (b - a) * tz
}
const H = (x, z) => {
  if (Math.abs(x) > -G.origin - G.step || Math.abs(z) > -G.origin - G.step) return HF(x, z)
  const top = G.n - 1.0001, fx = Math.max(0, Math.min(top, (x - G.origin) / G.step)), fz = Math.max(0, Math.min(top, (z - G.origin) / G.step))
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j
  const a = hAt(i, j) + (hAt(i + 1, j) - hAt(i, j)) * tx, b = hAt(i, j + 1) + (hAt(i + 1, j + 1) - hAt(i, j + 1)) * tx
  return a + (b - a) * tz
}
const HALF = -G.origin, EDGE = HALF - 150 // (nothing laid within 150 m of the box's edge)
const inBox = (x, z) => Math.abs(x) < EDGE && Math.abs(z) < EDGE
// (the outland's play area — meta.outland.play, the half of it — 150 m in from its edge)
const PLAY = (meta.outland?.play ?? HALF) - 150
const inPlay = (x, z) => Math.abs(x) < PLAY && Math.abs(z) < PLAY
const r1 = (v) => Math.round(v * 10) / 10
const slope = (x, z, d = 6) => Math.hypot(H(x + d, z) - H(x - d, z), H(x, z + d) - H(x, z - d)) / (2 * d)

// the towers: Regions.ts's five (a `fresh` one stands where it says; a `seat` moves an old one; else the map's own)
// (the VALLEY's five, then — 2026-12-03 — the OUTLAND's ten (OUTLAND_REGIONS, 12-02: the whole country's regions): a
//  race, a hide ground for each of them too, and climbs and knolls out there; the valley's courses first, as they were)
const regionsAll = fs.readFileSync(path.join(root, 'frontend/src/oth/Regions.ts'), 'utf8')
const regionsTs = regionsAll.slice(regionsAll.indexOf('export const VALLEY_REGIONS'), regionsAll.indexOf('export class Regions'))
const towers = [...regionsTs.replace(/name: "([^"]+)"/g, (_, n) => `name: '${n.replace(/'/g, '\u2019')}'`).matchAll(/\{ id: (\d+), name: '([^']+)', tower: (\d+)(?:, (fresh|seat): \{ (?:name: '([^']+)', )?x: (-?[\d.]+), z: (-?[\d.]+) \})? \}/g)].map((m) => {
  const l = meta.landmarks.find((q) => q.id === Number(m[3]))
  const x = m[4] ? Number(m[6]) : l?.x, z = m[4] ? Number(m[7]) : l?.z
  if (x === undefined) throw new Error(`Regions.ts: tower ${m[3]} is nowhere`)
  // (a name with an apostrophe — "Hawk's Rest" — written in double quotes there: read as one, given back as written)
  const nm = (v) => v?.replace(/\u2019/g, "'")
  return { region: Number(m[1]), regionName: nm(m[2]), id: Number(m[3]), name: nm(m[5]) ?? l?.name ?? nm(m[2]), x, z, y: r1(H(x, z)) }
})
if (towers.length !== 15) throw new Error(`Regions.ts: ${towers.length} towers read, 15 expected (VALLEY_REGIONS / OUTLAND_REGIONS changed their shape?)`)
const valleyTowers = towers.filter((t) => t.region < 5)

// the roads as a graph: a node a trail point, joined along its line and to any other line's point within 6 m — the valley's
// trails and the OUTLAND's roads (2026-12-01: courses out there too — the long open roads)
const LINES = [...meta.trails.lines, ...(meta.outland?.trails?.lines ?? [])]
const nodes = [] // [x, z, line]
for (const [li, L] of LINES.entries()) for (const p of L) nodes.push([p[0], p[1], li])
const adj = nodes.map(() => [])
const link = (a, b) => { const d = Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1]); adj[a].push([b, d]); adj[b].push([a, d]) }
{ let k = 0; for (const L of LINES) { for (let i = 0; i + 1 < L.length; i++) link(k + i, k + i + 1); k += L.length } }
// (joined as the game's own road graph is — Nav.ts: two lines' points within 7 m (a crossing), and a line's END to
//  the nearest point of another line within 20 m (a junction))
const CELLS = new Map(), cellOf = (x, z) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`
nodes.forEach((n, i) => { const c = cellOf(n[0], n[1]); if (!CELLS.has(c)) CELLS.set(c, []); CELLS.get(c).push(i) })
const around = function* (x, z) { const cx = Math.floor(x / 20), cz = Math.floor(z / 20); for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) yield* CELLS.get(`${cx + dx},${cz + dz}`) ?? [] }
const linked = new Set()
const join = (a, b) => { const k = a < b ? `${a},${b}` : `${b},${a}`; if (!linked.has(k)) { linked.add(k); link(a, b) } }
nodes.forEach((n, i) => { for (const j of around(n[0], n[1])) if (j > i && nodes[j][2] !== n[2] && Math.hypot(nodes[j][0] - n[0], nodes[j][1] - n[1]) <= 7) join(i, j) })
{ let k = 0
  for (const L of LINES) {
    for (const e of [k, k + L.length - 1]) {
      let best = -1, bd = 20
      for (const j of around(nodes[e][0], nodes[e][1])) { if (nodes[j][2] === nodes[e][2]) continue; const d = Math.hypot(nodes[j][0] - nodes[e][0], nodes[j][1] - nodes[e][1]); if (d < bd) { bd = d; best = j } }
      if (best >= 0) join(e, best)
    }
    k += L.length
  } }
// (the roads that hang together: a spur that touches nothing — a yard's loop — is no way to anywhere; everything is
//  laid on a NETWORK — 400 points or more: the valley's, the outland's, whether or not they meet)
const part = new Int32Array(nodes.length).fill(-1)
let main = 0, big = new Set()
{
  const sizes = []
  for (let i = 0; i < nodes.length; i++) {
    if (part[i] >= 0) continue
    const id = sizes.length, stack = [i]
    let n = 0
    part[i] = id
    while (stack.length) { const u = stack.pop(); n++; for (const [v] of adj[u]) if (part[v] < 0) { part[v] = id; stack.push(v) } }
    sizes.push(n)
  }
  main = sizes.indexOf(Math.max(...sizes))
  big = new Set(sizes.map((n, id) => (n >= 400 ? id : -1)).filter((id) => id >= 0))
  if (sizes.length > 1) console.log(`(the roads: ${sizes.length} networks — ${[...big].map((id) => sizes[id]).join(' + ')} of ${nodes.length} points in ${big.size} big enough; the rest left out)`)
}
const onMain = (i) => big.has(part[i])
const nearestNode = (x, z, ok0 = () => true) => {
  const ok = (n, d, i) => onMain(i) && ok0(n, d, i)
  let best = -1, bd = Infinity; nodes.forEach((n, i) => { const d = Math.hypot(n[0] - x, n[1] - z); if (d < bd && ok(n, d, i)) { bd = d; best = i } }); return [best, bd] }
/** The road distance from node `from` to every node, and the way back (Dijkstra, a plain binary heap). */
const roads = (from) => {
  const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1), heap = [[0, from]]
  dist[from] = 0
  const up = (i) => { while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const down = (i) => { for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } }
  while (heap.length) {
    const [d, u] = heap[0]
    const last = heap.pop()
    if (heap.length) { heap[0] = last; down(0) }
    if (d > dist[u]) continue
    for (const [v, w] of adj[u]) if (d + w < dist[v]) { dist[v] = d + w; prev[v] = u; heap.push([d + w, v]); up(heap.length - 1) }
  }
  return { dist, prev }
}
/** A place to line up on: on a road, inside the box, level enough, dry enough (2 m over the lake). */
const lake = meta.water?.lake?.level ?? -Infinity
// (DRY: over the valley's lake's level — or, lower, clear of the lake itself (its ellipse, half again) and 25 m off the
//  river: the low ground by Ridge Lookout is under that level and dry all the same, 2026-12-01; out of the box the land
//  falls below it everywhere)
const LK = meta.water?.lake, RV = meta.water?.river
// (the lake and the ponds — their ellipses half again; the river 25 m either side, a stream 12 m)
const inEllipse = (L, x, z) => {
  const c = Math.cos(-L.rot), s = Math.sin(-L.rot), dx = x - L.cx, dz = z - L.cz, u = dx * c - dz * s, v = dx * s + dz * c
  return (u / (L.rx * 1.5)) ** 2 + (v / (L.rz * 1.5)) ** 2 < 1
}
const inLake = (x, z) => (!!LK && inEllipse(LK, x, z)) || (meta.water?.ponds ?? []).some((P) => inEllipse(P, x, z))
const nearLine = (L, x, z, r) => {
  for (let i = 0; i + 1 < L.x.length; i++) {
    const ax = L.x[i], az = L.z[i], bx = L.x[i + 1] - ax, bz = L.z[i + 1] - az, l2 = bx * bx + bz * bz || 1
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2))
    if (Math.hypot(x - ax - bx * t, z - az - bz * t) < r) return true
  }
  return false
}
const nearRiver = (x, z) => (!!RV?.x && nearLine(RV, x, z, 25)) || (meta.water?.streams ?? []).some((S) => nearLine(S, x, z, 12))
const dry = (x, z) => !inBox(x, z) || H(x, z) > lake + 2 || (!inLake(x, z) && !nearRiver(x, z))
const startOk = (n, i, out = false) => (i === undefined || onMain(i)) && (out ? inPlay : inBox)(n[0], n[1]) && slope(n[0], n[1]) < 0.22 && dry(n[0], n[1])

// ---- RACE TO THE TOWER: from each tower's foot back along the roads, the shortest way, to a start 700–1000 m off
/** A climb's time limit (docs/events/CLIMB.md): the slope start → top at the spec's speed + the slack, kept in its range. */
const climbLimit = (n, base, p) => { const L = Math.hypot(Math.hypot(p.x - n[0], p.z - n[1]), p.y - base); return Math.max(kinds.climb.limitMinTicks, Math.min(kinds.climb.limitMaxTicks, Math.round((L / kinds.climb.speedForLimit) * rules.tickHz) + kinds.climb.limitSlackTicks)) }
const R = kinds.race
const race = []
for (const t of towers) {
  const [foot, off] = nearestNode(t.x, t.z)
  const { dist, prev } = roads(foot)
  const cand = []
  nodes.forEach((n, i) => { if (dist[i] >= R.roadMin && dist[i] <= R.roadMax && startOk(n, i)) cand.push(i) })
  // (a tower whose roads come from outside the box — Ridge Lookout: a start out in the outland, 2026-12-01)
  if (!cand.length) nodes.forEach((n, i) => { if (dist[i] >= R.roadMin && dist[i] <= R.roadMax && startOk(n, i, true)) cand.push(i) })
  // (a tower whose roads are short — at the box's edge: the longest way there is, 400 m at least)
  if (!cand.length) {
    let far = -1
    nodes.forEach((n, i) => { if (dist[i] >= 400 && dist[i] < R.roadMax && startOk(n, i) && (far < 0 || dist[i] > dist[far])) far = i })
    if (far >= 0) cand.push(far)
  }
  if (!cand.length) { console.warn(`race: no start for ${t.name} — no road within reach of it`); continue }
  // the farthest from the tower as the crow flies (the most of a journey); a second from another side of it, if any
  const away = (i) => Math.hypot(nodes[i][0] - t.x, nodes[i][1] - t.z), ang = (i) => Math.atan2(nodes[i][0] - t.x, nodes[i][1] - t.z)
  cand.sort((a, b) => away(b) - away(a))
  const picks = [cand[0]]
  const other = cand.find((i) => Math.abs(Math.atan2(Math.sin(ang(i) - ang(cand[0])), Math.cos(ang(i) - ang(cand[0])))) > 1.2)
  if (other !== undefined) picks.push(other)
  for (const [k, s] of picks.entries()) {
    const way = []
    for (let u = s; u !== -1; u = prev[u]) way.push(u) // (start … foot)
    const points = []
    let since = 0
    for (let i = 1; i < way.length; i++) {
      since += Math.hypot(nodes[way[i]][0] - nodes[way[i - 1]][0], nodes[way[i]][1] - nodes[way[i - 1]][1])
      // (none within 100 m of road of the tower: the foot's own ring is the last)
      if (since >= R.checkpointEvery && dist[way[i]] > 100) { points.push([r1(nodes[way[i]][0]), r1(nodes[way[i]][1])]); since = 0 }
    }
    points.push([r1(t.x), r1(t.z)])
    const a = nodes[way[0]], b = nodes[way[Math.min(way.length - 1, 5)]]
    race.push({ name: `${t.name}${picks.length > 1 ? ` · ${'AB'[k]}` : ''}`, start: [r1(a[0]), r1(a[1])], heading: r1(Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]))), points, tower: { id: t.id, region: t.region, x: r1(t.x), z: r1(t.z), y: t.y }, road: Math.round(dist[s]), footOff: Math.round(off), limitTicks: Math.round((dist[s] / R.speedForLimit) * rules.tickHz) + R.limitSlackTicks })
  }
}

// ---- HILL CLIMB: the summits that stand out, a road at their foot
const C = kinds.climb
const ringMean = (x, z, r) => { let s = 0; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; s += H(x + Math.cos(a) * r, z + Math.sin(a) * r) } return s / 16 }
const tops = (step, win, score) => {
  const out = []
  for (let z = -EDGE; z <= EDGE; z += step) for (let x = -EDGE; x <= EDGE; x += step) {
    const h = H(x, z)
    let top = true
    for (let dz = -win; dz <= win && top; dz += step) for (let dx = -win; dx <= win; dx += step) if ((dx || dz) && H(x + dx, z + dz) > h) { top = false; break }
    if (top) { const s = score(x, z, h); if (s !== null) out.push({ x, z, y: h, s }) }
  }
  return out.sort((a, b) => b.s - a.s)
}
const apart = (list, d, max) => { const out = []; for (const p of list) { if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= d)) out.push(p); if (out.length >= max) break } return out }
const climb = []
for (const p of apart(tops(16, 240, (x, z, h) => { const pr = h - ringMean(x, z, C.prominenceRing); return pr >= C.prominence ? pr : null }), 700, 6)) {
  // the start: a road point 350–600 m off and 60 m or more below — the one nearest 450 m
  const [s] = nearestNode(p.x, p.z, (n, d) => d >= C.startMin && d <= C.startMax && p.y - H(n[0], n[1]) >= C.startBelow && startOk(n))
  if (s < 0) continue
  const [, d] = nearestNode(p.x, p.z)
  if (d > C.roadWithin) continue
  const n = nodes[s], near = meta.landmarks.filter((l) => l.kind !== 'tower').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
  const region = valleyTowers.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
  climb.push({ name: `The top over ${near && Math.hypot(near.x - p.x, near.z - p.z) < 700 ? near.name : region.regionName}`, start: [r1(n[0]), r1(n[1])], base: r1(H(n[0], n[1])), peak: [r1(p.x), r1(p.z), r1(p.y)], rise: Math.round(p.y - H(n[0], n[1])), prominence: Math.round(p.s), limitTicks: climbLimit(n, H(n[0], n[1]), p) })
  if (climb.length >= 4) break
}
// (… and OUT IN THE OUTLAND — 2026-12-03: its summits by a road, one a region at most, searched coarser — its land is
//  nine times the valley's)
const outTops = (step, win, score) => {
  const out = []
  for (let z = -PLAY; z <= PLAY; z += step) for (let x = -PLAY; x <= PLAY; x += step) {
    if (Math.abs(x) < HALF + win && Math.abs(z) < HALF + win) continue
    const h = H(x, z)
    let top = true
    for (let dz = -win; dz <= win && top; dz += step) for (let dx = -win; dx <= win; dx += step) if ((dx || dz) && H(x + dx, z + dz) > h) { top = false; break }
    if (top) { const sc = score(x, z, h); if (sc !== null) out.push({ x, z, y: h, s: sc }) }
  }
  return out.sort((a, b) => b.s - a.s)
}
const regionOf = (x, z) => towers.slice().sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]
{
  const used = new Set()
  for (const p of apart(outTops(32, 256, (x, z, h) => { const pr = h - ringMean(x, z, C.prominenceRing); return pr >= C.prominence ? pr : null }), 1500, 40)) {
    const region = regionOf(p.x, p.z)
    if (region.region < 5 || used.has(region.region)) continue
    const [s] = nearestNode(p.x, p.z, (n, d) => d >= C.startMin && d <= C.startMax && p.y - H(n[0], n[1]) >= C.startBelow && startOk(n, undefined, true))
    if (s < 0) continue
    const [, d] = nearestNode(p.x, p.z)
    if (d > C.roadWithin) continue
    used.add(region.region)
    const n = nodes[s], near = [...meta.landmarks, ...(meta.outland?.places ?? [])].filter((l) => l.kind !== 'tower' && l.name).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
    climb.push({ name: `The top over ${near && Math.hypot(near.x - p.x, near.z - p.z) < 700 ? near.name : region.regionName}`, start: [r1(n[0]), r1(n[1])], base: r1(H(n[0], n[1])), peak: [r1(p.x), r1(p.z), r1(p.y)], rise: Math.round(p.y - H(n[0], n[1])), prominence: Math.round(p.s), out: true, limitTicks: climbLimit(n, H(n[0], n[1]), p) })
  }
}

// ---- KING OF THE HILL: knolls a car can stand on, near a road
const K = kinds.king
const level = Math.tan((K.levelDeg * Math.PI) / 180) * K.ringRadius
const king = []
for (const p of apart(tops(8, 40, (x, z, h) => {
  const kn = h - ringMean(x, z, K.knollRing)
  if (kn < K.knoll || h < lake + 3) return null
  // (not where something stands — a tower on its knoll, a cabin: the ring is for cars)
  if (towers.some((t) => Math.hypot(t.x - x, t.z - z) < 70) || meta.landmarks.some((l) => Math.hypot(l.x - x, l.z - z) < (l.r ?? 10) + 40)) return null
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; if (Math.abs(H(x + Math.cos(a) * K.ringRadius, z + Math.sin(a) * K.ringRadius) - h) > level) return null }
  const [, d] = nearestNode(x, z)
  // (the nearer a road the better: it's a car's game)
  return d <= K.roadWithin ? kn - d * 0.05 : null
}), 600, 8)) {
  const [s] = nearestNode(p.x, p.z, (n, d) => d >= K.startMin && d <= K.startMax && startOk(n))
  if (s < 0) continue
  const n = nodes[s], region = valleyTowers.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
  king.push({ name: `The knoll by ${region.name}`, start: [r1(n[0]), r1(n[1])], top: [r1(p.x), r1(p.z), r1(p.y)], roadOff: Math.round(nearestNode(p.x, p.z)[1]) })
  if (king.length >= 4) break
}
// (… and THE ISLAND'S HILL — the co-op HILL POINT, 2026-12-04 (src/oth/isle.ts, isles.json; the user: "make it like a
//  hill with a co-op hill point"): its top a level plate 17 m in radius, 20 m over the lake, raised at load — not in
//  the bins this script reads, so put here as it's built (isle.ts isleKing). Its start on the start's shore by the
//  bridge (12 m back along it), where a new room's cars stand: the course the rooms there are offered first)
{
  const isles = JSON.parse(fs.readFileSync(path.join(root, 'frontend/src/oth/isles.json'), 'utf8'))
  const I = isles[meta.id]
  if (I) {
    const L = Math.hypot(I.x - I.shore[0], I.z - I.shore[1]), dx = (I.x - I.shore[0]) / L, dz = (I.z - I.shore[1]) / L
    king.push({ name: I.king, start: [r1(I.shore[0] - dx * 12), r1(I.shore[1] - dz * 12)], top: [r1(I.x + I.hill.u), r1(I.z + I.hill.v), r1(meta.water.lake.level + I.hill.top)], roadOff: 0 })
  }
}
// (… and out in the outland: a knoll a region at most, by a road)
{
  const used = new Set()
  const knoll = (x, z, h) => {
    const kn = h - ringMean(x, z, K.knollRing)
    if (kn < K.knoll) return null
    if (towers.some((t) => Math.hypot(t.x - x, t.z - z) < 70) || meta.landmarks.some((l) => Math.hypot(l.x - x, l.z - z) < (l.r ?? 10) + 40)) return null
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; if (Math.abs(H(x + Math.cos(a) * K.ringRadius, z + Math.sin(a) * K.ringRadius) - h) > level) return null }
    const [, d] = nearestNode(x, z)
    return d <= K.roadWithin ? kn - d * 0.05 : null
  }
  for (const p of apart(outTops(12, 48, knoll), 1500, 40)) {
    const region = regionOf(p.x, p.z)
    if (region.region < 5 || used.has(region.region)) continue
    const [s] = nearestNode(p.x, p.z, (n, d) => d >= K.startMin && d <= K.startMax && startOk(n, undefined, true))
    if (s < 0) continue
    used.add(region.region)
    const n = nodes[s]
    king.push({ name: `The knoll by ${region.name}`, start: [r1(n[0]), r1(n[1])], top: [r1(p.x), r1(p.z), r1(p.y)], roadOff: Math.round(nearestNode(p.x, p.z)[1]), out: true })
  }
}
// (two knolls by one tower: told apart)
for (const k of king) { const same = king.filter((q) => q.name === k.name); if (same.length > 1) same.forEach((q, i) => { q.name += ` · ${'ABCD'[i]}` }) }

// ---- HIDE & SEEK: a ground in each region — the ring 250 m of road from its tower
// (ROOMY — 2026-12-03: the players wait in its ring, the seekers held there through the head start: the ground round
//  it no ledge — a road cut into a hillside at Lookout Peak had 41–46° either side 6 m off, the cars slid out of it)
const roomy = (n) => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (slope(n[0] + 7 * Math.cos(a), n[1] + 7 * Math.sin(a)) > 0.35) return false } return true }
const hide = []
for (const t of towers) {
  const [foot] = nearestNode(t.x, t.z)
  const { dist } = roads(foot)
  let best = -1
  // (its whole ground inside the box: the start no nearer the box's side than the ground's radius)
  const room = HALF - kinds.hide.bounds
  nodes.forEach((n, i) => { if (startOk(n, i) && roomy(n) && Math.abs(n[0]) < room && Math.abs(n[1]) < room && Number.isFinite(dist[i]) && (best < 0 || Math.abs(dist[i] - 250) < Math.abs(dist[best] - 250))) best = i })
  // (a tower by the box's side — Lookout Peak, Ridge Lookout: no ground of 450 m fits inside the valley's box there.
  //  2026-12-03: the whole country is played, the outland's ground is the server's too — the ground may reach out into
  //  it, as the race's start does)
  if (best < 0 || Math.abs(dist[best] - 250) >= 200) {
    const room2 = PLAY + 150 - kinds.hide.bounds
    nodes.forEach((n, i) => { if (startOk(n, i, true) && roomy(n) && Math.abs(n[0]) < room2 && Math.abs(n[1]) < room2 && Number.isFinite(dist[i]) && (best < 0 || Math.abs(dist[i] - 250) < Math.abs(dist[best] - 250))) best = i })
  }
  // (… and a tower on a steep peak — Lookout Peak: its road climbs it at more than 1 in 5 for 800 m, no start can stand
  //  on it — the nearest start that can, if it is still in the tower's country: within two grounds' width of it)
  const holds = best >= 0 && Math.hypot(nodes[best][0] - t.x, nodes[best][1] - t.z) < kinds.hide.bounds * 2
  if (best >= 0 && (Math.abs(dist[best] - 250) < 200 || holds)) hide.push({ name: t.regionName, start: [r1(nodes[best][0]), r1(nodes[best][1])], road: Math.round(dist[best]) })
  else {
    console.warn(`hide: no ground by ${t.name}${best >= 0 ? ` (the nearest start is ${Math.round(dist[best])} m of road off, ${Math.round(Math.hypot(nodes[best][0] - t.x, nodes[best][1] - t.z))} m as the crow flies)` : ''}`)
    if (process.env.DEBUG_HIDE) { const near = nodes.map((n, i) => [i, Math.hypot(n[0] - t.x, n[1] - t.z)]).filter(([, d]) => d < 500).sort((a, b) => a[1] - b[1]).slice(0, 12); for (const [i, d] of near) console.warn(`   node ${i} ${Math.round(d)} m: main ${onMain(i)} box ${inBox(nodes[i][0], nodes[i][1])} slope ${slope(nodes[i][0], nodes[i][1]).toFixed(2)} dry ${dry(nodes[i][0], nodes[i][1])} road ${Math.round(dist[i])}`) }
  }
}

// ---- DROP RACE (docs/events/DROP.md): to a place, from a start 900 m – 2.5 km of road off, a box every ~125 m
const D = kinds.drop
const shopsTs = fs.readFileSync(path.join(root, 'frontend/src/oth/shopDefs.ts'), 'utf8')
const shops = [...shopsTs.matchAll(/\{ id: (\d+), name: (?:'([^']+)'|"([^"]+)"), x: (-?[\d.]+), z: (-?[\d.]+), rot: (-?[\d.]+) \}/g)].map((m) => ({ name: m[2] ?? m[3], x: Number(m[4]), z: Number(m[5]) }))
if (shops.length !== 4) throw new Error(`shopDefs.ts: ${shops.length} shops read, 4 expected (SHOPS changed its shape?)`)
const towerIds = new Set(towers.map((t) => t.id))
const places = [
  ...towers.map((t) => ({ name: t.name, x: t.x, z: t.z, ...(inBox(t.x, t.z) ? {} : { out: true }) })),
  ...shops,
  ...meta.landmarks.filter((l) => !towerIds.has(l.id) && l.kind !== 'tower' && inBox(l.x, l.z)).map((l) => ({ name: l.name, x: l.x, z: l.z })),
  // (THE OUTLAND's places — its peaks' shoulders, lakes, the canyon, the arch …: a road within 150 m of them; `out` —
  //  started anywhere in the play area, 2026-12-01)
  // (… a big one — a lake, a peak, the World Tree, a mesa — measured from its EDGE, its radius `r`: the road along a
  //  lake's shore is at it, though 300 m from its middle — 2026-12-02)
  ...(meta.outland?.places ?? []).filter((l) => !inBox(l.x, l.z) && inPlay(l.x, l.z)).map((l) => ({ name: l.name, x: l.x, z: l.z, r: l.r ?? 0, out: true })),
]
// (A JOURNEY, NOT A LOOP: the place at least 45 % of the road off as the crow flies — or a third, where the way CLIMBS
//  60 m or more to it: switchbacks up a mesa fold the road on itself, a climb all the same — Table Rock, 2026-12-02.
//  Only where no start passes the 45 %: every course laid before stays as it was)
const journeyK = (i, fin, climb) => (climb && H(nodes[fin][0], nodes[fin][1]) - H(nodes[i][0], nodes[i][1]) >= 60 ? 0.33 : 0.45)
const drop = []
// (a way's polyline: its points, the road run to each; a point and the way's direction at any run along it)
const along = (pts) => { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return cum }
const at = (pts, cum, d) => {
  d = Math.max(0, Math.min(cum[cum.length - 1], d))
  let i = 1
  while (i < cum.length - 1 && cum[i] < d) i++
  const t = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
}
const dirAt = (pts, cum, d, span = 8) => { const a = at(pts, cum, d - span), b = at(pts, cum, d + span), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
const d3 = (v) => Math.round(v * 1000) / 1000
for (const pl of places) {
  const [fin, off] = nearestNode(pl.x, pl.z)
  const inside = pl.out ? inPlay : inBox
  if (fin < 0 || off - (pl.r ?? 0) > 150 || !inside(nodes[fin][0], nodes[fin][1])) { console.warn(`drop: ${pl.name} has no road within 150 m of it`); continue }
  const { dist, prev } = roads(fin)
  const lo = D.courseMin + D.gridRun, hi = D.courseMax + D.gridRun
  const cand = []
  nodes.forEach((n, i) => { if (dist[i] >= lo && dist[i] <= hi && startOk(n, i, pl.out)) cand.push(i) })
  const away = (i) => Math.hypot(nodes[i][0] - pl.x, nodes[i][1] - pl.z), ang = (i) => Math.atan2(nodes[i][0] - pl.x, nodes[i][1] - pl.z)
  const climb = !cand.some((i) => away(i) >= 0.45 * dist[i])
  // (two lengths, for a mix: the first ~1.3 km of road, the second ~2 km from another side — each a journey, not a
  //  loop: the place at least 45 % of its road off as the crow flies)
  const TARGET = [1300, 2000]
  const picks = []
  for (let attempt = 0; attempt < 2; attempt++) {
    const pool = cand.filter((i) => away(i) >= journeyK(i, fin, climb) * dist[i]).sort((a, b) => Math.abs(dist[a] - TARGET[picks.length] - D.gridRun) - Math.abs(dist[b] - TARGET[picks.length] - D.gridRun))
    for (const s of pool) {
    if (picks.length > attempt) break
    if (picks.some((p) => Math.abs(Math.atan2(Math.sin(ang(s) - ang(p)), Math.cos(ang(s) - ang(p)))) < 1.2)) continue
    // the way, start … the place's road point
    const way = []
    for (let u = s; u !== -1; u = prev[u]) way.push(u)
    const pts = way.map((i) => [nodes[i][0], nodes[i][1]]), cum = along(pts), len = cum[cum.length - 1]
    // THE GRID: five rows, two a row, on the first 40 m, facing along it — every slot on level, dry ground in the box
    const grid = []
    let level = true
    for (let r = 0; r < D.gridRows && level; r++) {
      const d = D.gridRun - 6 - r * D.gridGap, c = at(pts, cum, d), f = dirAt(pts, cum, d), hd = Math.atan2(-f[0], -f[1])
      for (const side of [-1, 1]) {
        const x = c[0] + -f[1] * D.gridSide * side, z = c[1] + f[0] * D.gridSide * side
        if (!inside(x, z) || slope(x, z, 3) > 0.25 || !dry(x, z)) { level = false; break }
        grid.push([r1(x), r1(z), d3(hd)])
      }
    }
    if (!level) continue
    // THE BOXES from the start line on: ~125 m apart, 100 on a bend (the road turning > 30° in the 30 m after), never
    // past 150, none within 60 m of the finish — and the finish at the place's road point
    const ln = at(pts, cum, D.gridRun), lf = dirAt(pts, cum, D.gridRun)
    const boxes = []
    let last = D.gridRun
    const bend = (d) => { const a = dirAt(pts, cum, d), b = dirAt(pts, cum, d + 30); return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) > (D.bendDeg * Math.PI) / 180 }
    for (let d = D.gridRun + D.boxMin; d < len - D.finishClear; d += 5) {
      const since = d - last
      if (since >= D.boxMax || since >= D.boxEvery || (since >= D.boxMin && bend(d))) {
        const c = at(pts, cum, d), f = dirAt(pts, cum, d)
        boxes.push([r1(c[0]), r1(c[1]), d3(f[0]), d3(f[1])])
        last = d
      }
    }
    { const c = pts[pts.length - 1], f = dirAt(pts, cum, len - 8, 8); boxes.push([r1(c[0]), r1(c[1]), d3(f[0]), d3(f[1])]) }
    // (every box on a road: the nearest trail point within the road's half-width + 2 m)
    // (the outland's roads are wider: their own half-width)
    const hw = pl.out ? (meta.outland?.trails?.hw ?? meta.trails.hw) : meta.trails.hw
    if (boxes.some(([x, z]) => nearestNode(x, z)[1] > hw + 6)) continue
    const run = Math.round(len - D.gridRun)
    picks.push(s)
    drop.push({ name: pl.name, to: pl.name, place: [r1(pl.x), r1(pl.z)], len: run, start: [r1(ln[0]), r1(ln[1])], line: [r1(ln[0]), r1(ln[1]), d3(lf[0]), d3(lf[1])], pass: r1(hw + D.passSlack), boxes, grid, limitTicks: Math.round((run / D.speedForLimit) * rules.tickHz) + D.limitSlackTicks })
    }
  }
  if (!picks.length) console.warn(`drop: no course to ${pl.name} (${cand.length} starts ${lo}–${hi} m of road off, none with a level grid)`)
}
// (… and THE ISLAND'S RACE — 2026-12-06, the user: "in coop we have race right so make sure to add island as well": a
//  drop race ON THE ISLAND: its grid on the spur by the BROKEN BRIDGE's island end, then south down the middle road,
//  round the west loop back north, east to the climb and up it to LOOKOUT PEAK's plate — the king's ring. (Not from
//  the shore road over the bridge: its line was ~10 m before a right angle onto the narrow deck — a bot at race pace
//  hit the rail and went into the lake, and four cars at once would pile up there; the accepters are brought to the
//  grid anyway.) The island's roads aren't in the bins this script reads (built at load: isle.ts), so its course is
//  laid here from the baked roads (isleGrid.ts ISLE_ROADS) — the boxes by the same rules as above. The middle road's
//  70 m between the Y and the loop is driven out and back (the loop's 460 m between). Its start ~120 m from the bays:
//  the nearest drop race to a room there)
{
  const isles = JSON.parse(fs.readFileSync(path.join(root, 'frontend/src/oth/isles.json'), 'utf8'))
  const I = isles[meta.id]
  if (I) {
    const gridSrc = fs.readFileSync(path.join(root, 'frontend/src/oth/isleGrid.ts'), 'utf8')
    const RD = Object.fromEntries(JSON.parse(gridSrc.match(/export const ISLE_ROADS[^=]*= (\[.*\])\s*\n/)[1]).map((r) => [r.name, r.pts.map(([u, v]) => [I.x + u, I.z + v])]))
    const near = (l, p) => l.reduce((b, q, i) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(l[b][0] - p[0], l[b][1] - p[1]) ? i : b), 0)
    const mid = RD.middle, west = RD.west, loopJ = near(mid, west[0])
    const pts = [
      ...RD.spur, ...mid.slice(1),                                       // (the spur — the grid on it —, the middle road south to its end)
      ...west.slice().reverse().slice(1),                                // (the west loop back north)
      ...mid.slice(0, loopJ + 1).reverse(),                              // (the middle road back to the Y)
      ...RD.east.slice(1), ...RD.climb.slice(1),                         // (east, and up the climb to the plate)
    ]
    for (let i = pts.length - 1; i > 0; i--) if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) < 0.5) pts.splice(i, 1)
    const cum = along(pts), len = cum[cum.length - 1]
    const grid = []
    for (let r = 0; r < D.gridRows; r++) {
      const d = D.gridRun - 6 - r * D.gridGap, c = at(pts, cum, d), f = dirAt(pts, cum, d), hd = Math.atan2(-f[0], -f[1])
      for (const side of [-1, 1]) grid.push([r1(c[0] + -f[1] * D.gridSide * side), r1(c[1] + f[0] * D.gridSide * side), d3(hd)])
    }
    const ln = at(pts, cum, D.gridRun), lf = dirAt(pts, cum, D.gridRun)
    const boxes = []
    let last = D.gridRun
    const bend = (d) => { const a = dirAt(pts, cum, d), b = dirAt(pts, cum, d + 30); return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) > (D.bendDeg * Math.PI) / 180 }
    for (let d = D.gridRun + D.boxMin; d < len - D.finishClear; d += 5) {
      const since = d - last
      if (since >= D.boxMax || since >= D.boxEvery || (since >= D.boxMin && bend(d))) {
        const c = at(pts, cum, d), f = dirAt(pts, cum, d)
        boxes.push([r1(c[0]), r1(c[1]), d3(f[0]), d3(f[1])])
        last = d
      }
    }
    { const c = pts[pts.length - 1], f = dirAt(pts, cum, len - 8, 8); boxes.push([r1(c[0]), r1(c[1]), d3(f[0]), d3(f[1])]) }
    const run = Math.round(len - D.gridRun), top = pts[pts.length - 1]
    drop.push({ name: I.king, to: I.king, place: [r1(top[0]), r1(top[1])], len: run, start: [r1(ln[0]), r1(ln[1])], line: [r1(ln[0]), r1(ln[1]), d3(lf[0]), d3(lf[1])], pass: r1((meta.outland?.trails?.hw ?? meta.trails.hw) + D.passSlack), boxes, grid, limitTicks: Math.round((run / D.speedForLimit) * rules.tickHz) + D.limitSlackTicks })
  }
}
// (two to one place: told apart)
for (const c of drop) { const same = drop.filter((q) => q.name === c.name); if (same.length > 1 && !/ · [AB]$/.test(c.name)) same.forEach((q, i) => { q.name += ` · ${'AB'[i]}` }) }

// ---- CONVOY (docs/events/CONVOY.md): to a place, from a start 1.2–2 km of road off, a waypoint every ~200 m
const V = kinds.convoy
const convoy = []
for (const pl of places) {
  const [fin, off] = nearestNode(pl.x, pl.z)
  if (fin < 0 || off - (pl.r ?? 0) > 150 || !(pl.out ? inPlay : inBox)(nodes[fin][0], nodes[fin][1])) continue
  const { dist, prev } = roads(fin)
  const away = (i) => Math.hypot(nodes[i][0] - pl.x, nodes[i][1] - pl.z)
  // (a journey, not a loop: the place at least 45 % of the road off as the crow flies; the one nearest 1.6 km of road)
  const mid = (V.roadMin + V.roadMax) / 2
  let s = -1
  for (const climb of [false, true]) {
    if (s < 0) nodes.forEach((n, i) => { if (dist[i] >= V.roadMin && dist[i] <= V.roadMax && startOk(n, i, pl.out) && away(i) >= journeyK(i, fin, climb) * dist[i] && (s < 0 || Math.abs(dist[i] - mid) < Math.abs(dist[s] - mid))) s = i })
  }
  if (s < 0) { console.warn(`convoy: no start for ${pl.name} (${V.roadMin}–${V.roadMax} m of road off)`); continue }
  const way = []
  for (let u = s; u !== -1; u = prev[u]) way.push(u) // (start … the place's road point)
  const points = []
  let since = 0
  for (let i = 1; i < way.length; i++) {
    since += Math.hypot(nodes[way[i]][0] - nodes[way[i - 1]][0], nodes[way[i]][1] - nodes[way[i - 1]][1])
    if (since >= V.waypointEvery && dist[way[i]] > 100) { points.push([r1(nodes[way[i]][0]), r1(nodes[way[i]][1])]); since = 0 }
  }
  points.push([r1(nodes[fin][0]), r1(nodes[fin][1])])
  const a = nodes[s], road = Math.round(dist[s])
  convoy.push({ name: pl.name, to: pl.name, place: [r1(pl.x), r1(pl.z)], start: [r1(a[0]), r1(a[1])], points, road, limitTicks: Math.round((road / V.speedForLimit) * rules.tickHz) + V.limitSlackTicks })
}

const courses = { race, climb, king, hide, drop, convoy }
for (const id of [...rules.order, 'drop']) if (!courses[id]?.length) throw new Error(`no course could be laid for "${id}"`)
// (an array of numbers on one line — a drop course is ~70 of them: a number a line was 6 000 lines, 111 KB)
const json = JSON.stringify({ map: MAP, rules, kinds, rewards, courses }, null, 2).replace(/\[\s+(-?[\d.e-]+(?:,\s+-?[\d.e-]+)*)\s+\]/g, (_, l) => `[${l.split(/,\s+/).join(', ')}]`) + '\n'
if (process.argv.includes('--check')) {
  if (!fs.existsSync(out) || fs.readFileSync(out, 'utf8') !== json) { console.error('proto/events.json is out of date: node scripts/oth/events.mjs'); process.exit(1) }
  console.log('proto/events.json is up to date')
} else {
  fs.writeFileSync(out, json)
  const secs = (t) => `${t / rules.tickHz} s`
  console.log(`proto/events.json: ${rules.order.join(', ')} — call ${secs(rules.callTicks)}, count ${secs(rules.countTicks)}, one every ${secs(rules.gapTicks)}`)
  for (const c of race) console.log(`  race   ${c.name.padEnd(24)} ${String(c.road).padStart(4)} m of road, ${c.points.length} checkpoints, the tower ${c.footOff} m off the road, limit ${secs(c.limitTicks)}`)
  for (const c of climb) console.log(`  climb  ${c.name.padEnd(34)} ${c.rise} m to climb (it stands ${c.prominence} m out), the top at ${c.peak.map(Math.round).join(', ')}, limit ${secs(c.limitTicks)}`)
  for (const c of king) console.log(`  king   ${c.name.padEnd(34)} the top at ${c.top.map(Math.round).join(', ')}, a road ${c.roadOff} m off`)
  for (const c of hide) console.log(`  hide   ${c.name.padEnd(24)} from ${c.start.map(Math.round).join(', ')}`)
  for (const c of drop) console.log(`  drop   ${c.name.padEnd(28)} ${String(c.len).padStart(4)} m, ${c.boxes.length} boxes (every ${Math.round(c.len / c.boxes.length)} m), limit ${secs(c.limitTicks)}`)
  for (const c of convoy) console.log(`  convoy ${c.name.padEnd(28)} ${String(c.road).padStart(4)} m, ${c.points.length} waypoints, limit ${secs(c.limitTicks)}`)
  console.log(`  pays   ${rewards.titles.length} titles (${rewards.titles.map((t) => t.name).join(', ')}), ${rewards.paints.length} paints (${rewards.paints.map((t) => t.name).join(', ')})`)
}
