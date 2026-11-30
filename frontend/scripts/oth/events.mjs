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
  const md = fs.readFileSync(file, 'utf8')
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
const H = (x, z) => {
  const top = G.n - 1.0001, fx = Math.max(0, Math.min(top, (x - G.origin) / G.step)), fz = Math.max(0, Math.min(top, (z - G.origin) / G.step))
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j
  const a = hAt(i, j) + (hAt(i + 1, j) - hAt(i, j)) * tx, b = hAt(i, j + 1) + (hAt(i + 1, j + 1) - hAt(i, j + 1)) * tx
  return a + (b - a) * tz
}
const HALF = -G.origin, EDGE = HALF - 150 // (nothing laid within 150 m of the box's edge)
const inBox = (x, z) => Math.abs(x) < EDGE && Math.abs(z) < EDGE
const r1 = (v) => Math.round(v * 10) / 10
const slope = (x, z, d = 6) => Math.hypot(H(x + d, z) - H(x - d, z), H(x, z + d) - H(x, z - d)) / (2 * d)

// the towers: Regions.ts's five (a `fresh` one stands where it says; a `seat` moves an old one; else the map's own)
const regionsTs = fs.readFileSync(path.join(root, 'frontend/src/oth/Regions.ts'), 'utf8')
const towers = [...regionsTs.matchAll(/\{ id: (\d+), name: '([^']+)', tower: (\d+)(?:, (fresh|seat): \{ (?:name: '([^']+)', )?x: (-?[\d.]+), z: (-?[\d.]+) \})? \}/g)].map((m) => {
  const l = meta.landmarks.find((q) => q.id === Number(m[3]))
  const x = m[4] ? Number(m[6]) : l?.x, z = m[4] ? Number(m[7]) : l?.z
  if (x === undefined) throw new Error(`Regions.ts: tower ${m[3]} is nowhere`)
  return { region: Number(m[1]), regionName: m[2], id: Number(m[3]), name: m[5] ?? l?.name ?? m[2], x, z, y: r1(H(x, z)) }
})
if (towers.length !== 5) throw new Error(`Regions.ts: ${towers.length} towers read, 5 expected (VALLEY_REGIONS changed its shape?)`)

// the roads as a graph: a node a trail point, joined along its line and to any other line's point within 6 m
const nodes = [] // [x, z, line]
for (const [li, L] of meta.trails.lines.entries()) for (const p of L) nodes.push([p[0], p[1], li])
const adj = nodes.map(() => [])
const link = (a, b) => { const d = Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1]); adj[a].push([b, d]); adj[b].push([a, d]) }
{ let k = 0; for (const L of meta.trails.lines) { for (let i = 0; i + 1 < L.length; i++) link(k + i, k + i + 1); k += L.length } }
// (joined as the game's own road graph is — Nav.ts: two lines' points within 7 m (a crossing), and a line's END to
//  the nearest point of another line within 20 m (a junction))
const CELLS = new Map(), cellOf = (x, z) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`
nodes.forEach((n, i) => { const c = cellOf(n[0], n[1]); if (!CELLS.has(c)) CELLS.set(c, []); CELLS.get(c).push(i) })
const around = function* (x, z) { const cx = Math.floor(x / 20), cz = Math.floor(z / 20); for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) yield* CELLS.get(`${cx + dx},${cz + dz}`) ?? [] }
const linked = new Set()
const join = (a, b) => { const k = a < b ? `${a},${b}` : `${b},${a}`; if (!linked.has(k)) { linked.add(k); link(a, b) } }
nodes.forEach((n, i) => { for (const j of around(n[0], n[1])) if (j > i && nodes[j][2] !== n[2] && Math.hypot(nodes[j][0] - n[0], nodes[j][1] - n[1]) <= 7) join(i, j) })
{ let k = 0
  for (const L of meta.trails.lines) {
    for (const e of [k, k + L.length - 1]) {
      let best = -1, bd = 20
      for (const j of around(nodes[e][0], nodes[e][1])) { if (nodes[j][2] === nodes[e][2]) continue; const d = Math.hypot(nodes[j][0] - nodes[e][0], nodes[j][1] - nodes[e][1]); if (d < bd) { bd = d; best = j } }
      if (best >= 0) join(e, best)
    }
    k += L.length
  } }
// (the roads that hang together: a spur that touches nothing — a yard's loop — is no way to anywhere; everything is
//  laid on the largest network)
const part = new Int32Array(nodes.length).fill(-1)
let main = 0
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
  if (sizes.length > 1) console.log(`(the roads: ${sizes.length} networks — ${sizes[main]} of ${nodes.length} points hang together; the rest left out)`)
}
const onMain = (i) => part[i] === main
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
const startOk = (n, i) => (i === undefined || onMain(i)) && inBox(n[0], n[1]) && slope(n[0], n[1]) < 0.22 && H(n[0], n[1]) > lake + 2

// ---- RACE TO THE TOWER: from each tower's foot back along the roads, the shortest way, to a start 700–1000 m off
const R = kinds.race
const race = []
for (const t of towers) {
  const [foot, off] = nearestNode(t.x, t.z)
  const { dist, prev } = roads(foot)
  const cand = []
  nodes.forEach((n, i) => { if (dist[i] >= R.roadMin && dist[i] <= R.roadMax && startOk(n, i)) cand.push(i) })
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
    race.push({ name: `${t.name}${picks.length > 1 ? ` · ${'AB'[k]}` : ''}`, start: [r1(a[0]), r1(a[1])], heading: r1(Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]))), points, tower: { id: t.id, region: t.region, x: r1(t.x), z: r1(t.z), y: t.y }, road: Math.round(dist[s]), footOff: Math.round(off) })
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
  const region = towers.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
  climb.push({ name: `The top over ${near && Math.hypot(near.x - p.x, near.z - p.z) < 700 ? near.name : region.regionName}`, start: [r1(n[0]), r1(n[1])], base: r1(H(n[0], n[1])), peak: [r1(p.x), r1(p.z), r1(p.y)], rise: Math.round(p.y - H(n[0], n[1])), prominence: Math.round(p.s) })
  if (climb.length >= 4) break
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
  const n = nodes[s], region = towers.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
  king.push({ name: `The knoll by ${region.name}`, start: [r1(n[0]), r1(n[1])], top: [r1(p.x), r1(p.z), r1(p.y)], roadOff: Math.round(nearestNode(p.x, p.z)[1]) })
  if (king.length >= 4) break
}
// (two knolls by one tower: told apart)
for (const k of king) { const same = king.filter((q) => q.name === k.name); if (same.length > 1) same.forEach((q, i) => { q.name += ` · ${'ABCD'[i]}` }) }

// ---- HIDE & SEEK: a ground in each region — the ring 250 m of road from its tower
const hide = []
for (const t of towers) {
  const [foot] = nearestNode(t.x, t.z)
  const { dist } = roads(foot)
  let best = -1
  // (its whole ground inside the box: the start no nearer the box's side than the ground's radius)
  const room = HALF - kinds.hide.bounds
  nodes.forEach((n, i) => { if (startOk(n, i) && Math.abs(n[0]) < room && Math.abs(n[1]) < room && Number.isFinite(dist[i]) && (best < 0 || Math.abs(dist[i] - 250) < Math.abs(dist[best] - 250))) best = i })
  if (best >= 0 && Math.abs(dist[best] - 250) < 200) hide.push({ name: t.regionName, start: [r1(nodes[best][0]), r1(nodes[best][1])], road: Math.round(dist[best]) })
  else console.warn(`hide: no ground by ${t.name}${best >= 0 ? ` (the nearest start is ${Math.round(dist[best])} m of road off)` : ''}`)
}

const courses = { race, climb, king, hide }
for (const id of rules.order) if (!courses[id]?.length) throw new Error(`no course could be laid for "${id}"`)
const json = JSON.stringify({ map: MAP, rules, kinds, rewards, courses }, null, 2) + '\n'
if (process.argv.includes('--check')) {
  if (!fs.existsSync(out) || fs.readFileSync(out, 'utf8') !== json) { console.error('proto/events.json is out of date: node scripts/oth/events.mjs'); process.exit(1) }
  console.log('proto/events.json is up to date')
} else {
  fs.writeFileSync(out, json)
  const secs = (t) => `${t / rules.tickHz} s`
  console.log(`proto/events.json: ${rules.order.join(', ')} — call ${secs(rules.callTicks)}, count ${secs(rules.countTicks)}, one every ${secs(rules.gapTicks)}`)
  for (const c of race) console.log(`  race   ${c.name.padEnd(24)} ${String(c.road).padStart(4)} m of road, ${c.points.length} checkpoints, the tower ${c.footOff} m off the road`)
  for (const c of climb) console.log(`  climb  ${c.name.padEnd(34)} ${c.rise} m to climb (it stands ${c.prominence} m out), the top at ${c.peak.map(Math.round).join(', ')}`)
  for (const c of king) console.log(`  king   ${c.name.padEnd(34)} the top at ${c.top.map(Math.round).join(', ')}, a road ${c.roadOff} m off`)
  for (const c of hide) console.log(`  hide   ${c.name.padEnd(24)} from ${c.start.map(Math.round).join(', ')}`)
  console.log(`  pays   ${rewards.titles.length} titles (${rewards.titles.map((t) => t.name).join(', ')}), ${rewards.paints.length} paints (${rewards.paints.map((t) => t.name).join(', ')})`)
}
