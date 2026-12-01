// longframes.mjs — what fills the long frames WHILE THE OUTLAND IS PLACED (World.outlandJob): a phone (UA, 800×450 ×2,
// CPU ×N), the car carried along a valley track from the moment the game is ready, Chrome's profiler on, every frame's
// time kept in the page until the outland is placed + TAIL s; the samples inside each frame ≥ LONG ms, by the game's chain.
//   node scripts/harness/longframes.mjs   env: PROF (1) CPU (4) LONG (40) TAIL (8) MINSECS (0: at least this long) SPEED (15) WAY (0) QS PORT (5200) ROWS (6)
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CPU = Number(process.env.CPU || 4), LONG = Number(process.env.LONG || 40), TAIL = Number(process.env.TAIL || 8), SPEED = Number(process.env.SPEED || 15)
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000,
  args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=800,450', '--ignore-gpu-blocklist'] })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { try { await b.close() } catch {} process.exit(130) })
const p = await b.newPage()
await p.setUserAgent('Mozilla/5.0 (Linux; Android 13; SM-A346E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36')
await p.setViewport({ width: 800, height: 450, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
p.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&sound=0&hour=12&time=0&weather=clear&tour=0&tips=0${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 100 })
const cdp = await p.createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
const PROF = process.env.PROF !== '0'   // (PROF=0: the frames alone — the profiler's own cost off)
if (PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start') }
const t0page = await p.evaluate(() => performance.now())
const run = await p.evaluate(async (way, speed, tail, minSecs) => {
  const o = window.__oth, L = o.world.map.meta.trails.lines[way], pts = []
  for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az); for (let s = 0; s < d; s += 1) pts.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)]) }
  const at = (d) => pts[Math.min(pts.length - 1, Math.floor(d % (pts.length - 10)))], head = (d) => { const a = at(d), q = at(d + 8); return Math.atan2(-(q[0] - a[0]), -(q[1] - a[1])) }
  const t0 = performance.now(), ts = [], placedAt = []
  await new Promise((r) => { const f = () => { const now = performance.now(); ts.push(now); if (o.outlandPlaced && !placedAt.length) placedAt.push(now); const d = ((now - t0) / 1000) * speed, q = at(d); o.car.placeAt(q[0], q[1], head(d)); if (!placedAt.length || now - placedAt[0] < tail * 1000 || now - t0 < minSecs * 1000) requestAnimationFrame(f); else r() }; requestAnimationFrame(f) })
  return { ts, placed: placedAt[0], timings: { outland: o.world.timings.outland, trees: o.world.timings.outlandTrees, steps: o.world.ojob } }
}, Number(process.env.WAY || 0), SPEED, TAIL, Number(process.env.MINSECS || 0))
const { profile } = PROF ? await cdp.send('Profiler.stop') : { profile: { nodes: [], samples: [], timeDeltas: [], startTime: 0 } }
const frames = run.ts
const wins = []
for (let i = 1; i < frames.length; i++) if (frames[i] - frames[i - 1] >= LONG) wins.push([frames[i - 1], frames[i]])
const dts = frames.slice(1).map((t, i) => t - frames[i]).sort((a, c) => a - c)
console.log(`${frames.length} frames over ${((frames.at(-1) - frames[0]) / 1000).toFixed(1)} s (outland placed at ${((run.placed - frames[0]) / 1000).toFixed(1)} s), median ${dts[dts.length >> 1].toFixed(1)} ms, p95 ${dts[Math.floor(dts.length * 0.95)].toFixed(1)}, worst ${dts.at(-1).toFixed(0)}; ${wins.length} ≥ ${LONG} ms; over 50: ${dts.filter((d) => d > 50).length}, over 100: ${dts.filter((d) => d > 100).length}`)
console.log('job', JSON.stringify(run.timings))
const nodes = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
const perWin = []
let t = profile.startTime
const name = (n) => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url.split('/src/')[1] ?? n.callFrame.url.split('/').pop() ?? '').split('?')[0]}:${n.callFrame.lineNumber + 1}`
for (let i = 0; i < profile.samples.length; i++) {
  t += profile.timeDeltas[i]
  const pt = t0page + (t - profile.startTime) / 1000
  const wi = wins.findIndex(([a, c]) => pt > a && pt <= c)
  if (wi < 0) continue
  const n = nodes.get(profile.samples[i]), dt = profile.timeDeltas[i + 1] / 1000 || 0.25
  const chain = []
  for (let id = n.id; id !== undefined; id = parent.get(id)) { const c = nodes.get(id); if (c.callFrame.url.includes('/src/')) chain.push(name(c)) }
  const pw = perWin[wi] ??= new Map(), k1 = chain.slice(0, 3).reverse().join(' → ') + ' ⇒ ' + name(n)
  pw.set(k1, (pw.get(k1) ?? 0) + dt)
}
const top = (m, k) => [...m].sort((a, c) => c[1] - a[1]).slice(0, k)
wins.forEach(([a, c], i) => {
  const sum = [...(perWin[i] ?? new Map()).values()].reduce((x, y) => x + y, 0)
  console.log(`  ${Math.round(c - a)} ms (at ${((a - frames[0]) / 1000).toFixed(1)} s), ${sum.toFixed(0)} ms sampled:`)
  for (const [k, v] of top(perWin[i] ?? new Map(), Number(process.env.ROWS || 6))) console.log(`    ${v.toFixed(1).padStart(6)} ms  ${k}`)
})
await b.close()
