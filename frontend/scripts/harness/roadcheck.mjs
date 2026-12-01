// roadcheck.mjs [outDir] — WHERE A ROAD STOPS FOR NOTHING (2026-11-30, the user: "several places where the road cuts off
// in the middle — if a road cuts off there should be something to see, or it must be the end of a mountain like GTA 5's
// Chiliad, not cut off in a random place"). In the loaded game (the loader's own joins made, the narrow ways laid):
// every END of every valley track, outland road and narrow way — and what is there: another road (a junction), a place
// (a landmark, a site, a camp, an outland place, a lake), a bridge, the map's edge, a summit (the ground 15 m over its
// 60 m ring) — or NOTHING: a dead end. Each dead end with the nearest road it could meet and a frame of it (SHOTS=1).
//   node scripts/harness/roadcheck.mjs out   env: PORT (5200) SHOTS (0) QS
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] || 'roadcheck'
fs.mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,600'], defaultViewport: { width: 960, height: 600 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=high&hour=13&time=0&weather=clear&save=0&sound=0&tour=0&tips=0&drive=0${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
const r = await p.evaluate(() => {
  const o = window.__oth, map = o.world.map, m = map.meta
  const lines = [
    ...m.trails.lines.map((l, i) => ({ id: `track ${i}`, l })),
    ...(m.outland?.trails?.lines ?? []).map((l, i) => ({ id: `road ${i}`, l })),
    ...(m.paths?.lines ?? []).map((l, i) => ({ id: `${m.paths.kind[i]} ${i}`, l })),
  ]
  // every road point in a 32 m hash: [x, z, line]
  const H = new Map(), key = (x, z) => Math.floor(x / 32) * 100000 + Math.floor(z / 32)
  lines.forEach((L, li) => { for (let k = 0; k + 1 < L.l.length; k++) { const [ax, az] = L.l[k], [bx, bz] = L.l[k + 1], d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 4)); for (let s = 0; s <= n; s++) { const x = ax + (bx - ax) * s / n, z = az + (bz - az) * s / n, kk = key(x, z); if (!H.has(kk)) H.set(kk, []); H.get(kk).push([x, z, li, k + s / n]) } } })
  const near = (x, z, r, skip) => { let best = null, bd = r; const ci = Math.floor(x / 32), cj = Math.floor(z / 32), q = Math.ceil(r / 32); for (let i = ci - q; i <= ci + q; i++) for (let j = cj - q; j <= cj + q; j++) for (const pt of H.get(i * 100000 + j) ?? []) { if (skip(pt)) continue; const d = Math.hypot(pt[0] - x, pt[1] - z); if (d < bd) { bd = d; best = pt } } return best ? { pt: best, d: bd } : null }
  const places = [...o.world.places.map((l) => ({ x: l.x, z: l.z, r: (l.r ?? 10) + 35, name: l.name })), ...(m.outland?.places ?? []).map((q) => ({ x: q.x, z: q.z, r: (q.r ?? 20) + 45, name: q.name })), ...(m.outland?.lakes ?? []).map((q) => ({ x: q.x, z: q.z, r: q.r + 40, name: q.name }))]
  const bridges = (m.bridges ?? []).flatMap((b) => [[b.x0, b.z0], [b.x1, b.z1]])
  const edge = Math.max(m.outland?.play ?? 0, map.half) - 70
  const ring = (x, z, r) => { let s = 0; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; s += map.height(x + Math.cos(a) * r, z + Math.sin(a) * r) } return s / 12 }
  const ends = []
  lines.forEach((L, li) => {
    if (L.l.length < 2) return
    for (const end of [0, 1]) {
      const [x, z] = end ? L.l[L.l.length - 1] : L.l[0], kEnd = end ? L.l.length - 1 : 0
      // another way here (its own line too, if far along it: a loop)
      const j = near(x, z, 14, (pt) => pt[2] === li && Math.abs(pt[3] - kEnd) < 6)
      if (j) continue
      const pl = places.find((q) => Math.hypot(q.x - x, q.z - z) < q.r)
      if (pl) continue
      if (bridges.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 30)) continue
      if (Math.max(Math.abs(x), Math.abs(z)) > edge) continue
      const y = map.height(x, z), top = y - ring(x, z, 60) > 15
      const other = near(x, z, 400, (pt) => pt[2] === li && Math.abs(pt[3] - kEnd) < 40)
      ends.push({ id: L.id, end: end ? 'end' : 'start', x: Math.round(x), z: Math.round(z), y: Math.round(y), summit: top, len: Math.round(L.l.reduce((s, q, k) => s + (k ? Math.hypot(q[0] - L.l[k - 1][0], q[1] - L.l[k - 1][1]) : 0), 0)), nearest: other ? { id: lines[other.pt[2]].id, d: Math.round(other.d), x: Math.round(other.pt[0]), z: Math.round(other.pt[1]) } : null })
    }
  })
  const joins = (o.world.deadEnds ?? []).map((d) => ({ ...d })), joinMs = Math.round(o.world.timings.joins ?? 0)
  return { joins, joinMs, lines: lines.length, counts: { tracks: m.trails.lines.length, roads: m.outland?.trails?.lines.length ?? 0, paths: m.paths?.lines.length ?? 0 }, ends }
})
console.log(`${r.lines} ways (${JSON.stringify(r.counts)})`)
console.log(`THE JOINS (roadjoin.ts, ${r.joinMs} ms): ${r.joins.filter((d) => d.joined).length} of ${r.joins.length} dead ends joined`)
for (const d of r.joins) console.log(`  ${d.line.padEnd(10)} at ${d.x},${d.z}: ${d.joined ? `joined, ${d.len} m` : `NOT JOINED — ${d.why}`}`)
console.log(`DEAD ENDS LEFT: ${r.ends.length}`)
for (const e of r.ends) console.log(`  ${e.id.padEnd(10)} ${e.end.padEnd(5)} at ${e.x},${e.z} (${e.y} m${e.summit ? ', a summit' : ''}) — the way ${e.len} m long; the nearest other way ${e.nearest ? `${e.nearest.id} ${e.nearest.d} m off at ${e.nearest.x},${e.nearest.z}` : 'none within 400 m'}`)
fs.writeFileSync(`${out}/roads.json`, JSON.stringify(r, null, 1))
// (the frames: every dead end the joins looked at — joined or given a lookout — from 30 m up, 34 m off)
if (process.env.SHOTS === '1') for (const [i, e] of r.joins.entries()) {
  await p.evaluate((x, z) => { const o = window.__oth; o.view(x + 24, z + 24, 30, Math.atan2(24, 24), -0.75) }, e.x, e.z)
  await sleep(1400)
  await p.screenshot({ path: `${out}/end_${String(i).padStart(2, '0')}_${e.line.replace(' ', '')}_${e.joined ? 'joined' : 'lookout'}.jpg`, quality: 65 })
}
await b.close()
