// navstop.mjs — THE GPS's SEARCH STOPPED EARLY (2026-12-06, Nav.ts RoadGraph.early): N routes between random points on
// the map's tracks and roads (and from them to off-road spots), each planned with the early stop and without it — the
// routes compared point by point (they must be the same), the time of each. The dev server (it imports Nav.ts).
//   node scripts/harness/navstop.mjs   env: PORT (5200) N (300) CPU (1) SPLIT (1: each also planned without obstacles, without ground)
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 1800000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1280,720'] })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&sound=0&tour=0&tips=0&hour=12&time=0&weather=clear`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 900000, polling: 1000 })
await new Promise((r) => setTimeout(r, 5000))   // (the GPS's obstacles gathered — Nav.adopt)
if (Number(process.env.CPU || 1) > 1) { const c = await p.createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) }) }
const r = await p.evaluate(async (N, SPLIT) => {
  const { RoadGraph } = await import('/src/oth/Nav.ts')
  const o = window.__oth, map = o.world.map, g = RoadGraph.of(map.meta), ob = o.guide.gathered ?? undefined
  const lines = [...map.meta.trails.lines, ...(map.meta.outland?.trails?.lines ?? [])]
  let q = 12345
  const rnd = () => ((q = (Math.imul(q ^ (q >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const pick = () => { const l = lines[Math.floor(rnd() * lines.length)], pt = l[Math.floor(rnd() * l.length)]; const off = rnd() < 0.3 ? 60 + rnd() * 200 : 0, a = rnd() * 6.283; return [pt[0] + Math.cos(a) * off, pt[1] + Math.sin(a) * off] }
  globalThis.__split = !!SPLIT
  const tA = [], tB = [], bad = []
  for (let i = 0; i < N; i++) {
    const [sx, sz] = pick(), [tx, tz] = pick()
    if (ob) ob.except = { x: tx, z: tz }
    RoadGraph.early = false
    let t = performance.now(); const A = g.route(sx, sz, tx, tz, map, ob); tA.push(performance.now() - t)
    RoadGraph.early = true
    t = performance.now(); const B = g.route(sx, sz, tx, tz, map, ob); tB.push(performance.now() - t)
    if (globalThis.__split) { RoadGraph.early = true; let u = performance.now(); g.route(sx, sz, tx, tz, map, undefined); (globalThis.__noOb ??= []).push(performance.now() - u); u = performance.now(); g.route(sx, sz, tx, tz, undefined, undefined); (globalThis.__noMap ??= []).push(performance.now() - u) }
    const a = Array.from(A.pts ?? []), bb = Array.from(B.pts ?? [])
    if (a.length !== bb.length || a.some((v, k) => Math.abs(v - bb[k]) > 1e-6)) bad.push([sx | 0, sz | 0, tx | 0, tz | 0, a.length, bb.length])
  }
  const st = (v) => { const s = v.slice().sort((x, y) => x - y), sum = s.reduce((x, y) => x + y, 0); return { mean: +(sum / s.length).toFixed(2), p50: +s[s.length >> 1].toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), max: +s.at(-1).toFixed(2) } }
  return { n: N, size: g.size, whole: st(tA), early: st(tB), ...(SPLIT ? { earlyNoObstacles: st(globalThis.__noOb), earlyNoGround: st(globalThis.__noMap) } : {}), differ: bad.length, bad: bad.slice(0, 5), hasPts: 'pts' in (g.route(0, 0, 10, 10, map) ?? {}) }
}, Number(process.env.N || 300), !!process.env.SPLIT)
console.log(JSON.stringify(r))
await b.close()
