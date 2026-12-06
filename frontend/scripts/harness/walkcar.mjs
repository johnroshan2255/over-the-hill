// walkcar.mjs [outDir] — ON FOOT AGAINST A CAR (2026-12-06 — the user's video: 143 fps, down to 50 … 10 while he and
// the companion walked into the parked car; the CPU 4 → 15 … 85 ms, the GPU ~1 ms). Measured, the frame's CPU (rAF
// gaps), uncapped:
//   A walking in the open, the car away
//   B walking INTO the parked car's side (held there, W)
//   C B with the companion pressed against the car too (sent into it each frame)
//   + a CPU profile of B/C: the functions with the most self time
// (needs a dev server — PORT, 5200 — ?save=0)   env: TIER (high), CPU (1: a CPU slowed ×N), PROFILE (1), EXTRA (more query: carmesh=exact the A/B)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/walkcar'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720', '--disable-background-timer-throttling', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
const cdp = await p.createCDPSession()
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'high'}&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0&solorace=0${process.env.EXTRA ? '&' + process.env.EXTRA : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
await sleep(3000)
if (+process.env.CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU })
// (the frames' gaps, from now: read by `take`)
await p.evaluate(() => { window.__gaps = []; let t0 = performance.now(); const f = (t) => { window.__gaps.push(t - t0); t0 = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
const take = async (ms) => {
  await p.evaluate(() => { window.__gaps.length = 0 })
  await sleep(ms)
  const g = await p.evaluate(() => window.__gaps.slice(1))
  g.sort((a, b) => a - b)
  const mean = g.reduce((a, b) => a + b, 0) / g.length
  return { n: g.length, mean: +mean.toFixed(2), p50: +g[g.length >> 1].toFixed(2), p95: +g[Math.floor(g.length * 0.95)].toFixed(2), max: +g[g.length - 1].toFixed(1) }
}
// out of the car: on foot by its door
const companion = process.env.COMPANION !== '0'
if (companion) { await p.evaluate(() => window.__oth.setCompanion('friend')); await sleep(4000) }
await p.evaluate(() => window.__oth.foot())
await p.waitForFunction(() => window.__oth.onFoot, { timeout: 20000 })
await sleep(3000)
const face = (to) => p.evaluate((to) => {
  const o = window.__oth, h = o.hero, c = o.car.pos
  const tx = to === 'car' ? c.x : h.pos.x + (h.pos.x - c.x), tz = to === 'car' ? c.z : h.pos.z + (h.pos.z - c.z)
  h.heading = Math.atan2(-(tx - h.pos.x), -(tz - h.pos.z))
  o.footCam()
}, to)
// A: walked away from the car, in the open
await face('away')
await p.keyboard.down('KeyW'); await sleep(800)
const A = await take(4000)
await p.keyboard.up('KeyW'); await sleep(500)
// back to it: walked into its side, held there
await face('car')
await p.keyboard.down('KeyW')
for (let i = 0; i < 60; i++) { await sleep(100); if (await p.evaluate(() => { const o = window.__oth; return Math.hypot(o.hero.pos.x - o.car.pos.x, o.hero.pos.z - o.car.pos.z) < 2.6 })) break }
await sleep(800)
const prof = process.env.PROFILE !== '0'
const hold = async () => p.evaluate(() => { const o = window.__oth, h = o.hero, c = o.car.pos; h.heading = Math.atan2(-(c.x - h.pos.x), -(c.z - h.pos.z)) })
const keepFacing = setInterval(() => { void hold().catch(() => {}) }, 150)
const B = await take(4000)
const near = await p.evaluate(() => { const o = window.__oth; return +Math.hypot(o.hero.pos.x - o.car.pos.x, o.hero.pos.z - o.car.pos.z).toFixed(2) })
// C: the companion pressed against the car too (walked to the far side of it, each frame)
let C = null
if (companion) {
  await p.evaluate(() => {
    const o = window.__oth, cp = o.companion
    window.__push = true
    const f = () => { if (!window.__push) return; const c = o.car.pos, h = o.hero.pos; cp.goTo?.(c.x + (c.x - h.x), c.z + (c.z - h.z)); requestAnimationFrame(f) }
    f()
  })
  await sleep(3000)
  C = await take(4000)
}
let top = null
if (prof) {
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
  await cdp.send('Profiler.start')
  await sleep(4000)
  const { profile } = await cdp.send('Profiler.stop')
  const self = new Map(), dt = profile.timeDeltas, byId = new Map(profile.nodes.map((n) => [n.id, n]))
  const cnt = new Map()
  for (let i = 0; i < profile.samples.length; i++) cnt.set(profile.samples[i], (cnt.get(profile.samples[i]) ?? 0) + (dt[i] ?? 0))
  let total = 0
  for (const [id, us] of cnt) { const n = byId.get(id), cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`; self.set(k, (self.get(k) ?? 0) + us); total += us }
  top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, us]) => `${(100 * us / total).toFixed(1).padStart(5)}%  ${k}`)
  fs.writeFileSync(`${dir}/walkcar.cpuprofile`, JSON.stringify(profile))
}
clearInterval(keepFacing)
await p.evaluate(() => { window.__push = false })
await p.keyboard.up('KeyW')
await p.screenshot({ path: `${dir}/against.png` })
console.log(`A in the open:            ${JSON.stringify(A)}`)
console.log(`B against the car (${near} m): ${JSON.stringify(B)}`)
if (C) console.log(`C + the companion there:  ${JSON.stringify(C)}`)
if (top) console.log('the profile (self time):\n' + top.join('\n'))
check(B.p95 < A.p95 * 1.6 + 1.5, `against the car, the frames' p95 ${B.p95} ms — in the open ${A.p95}`)
if (C) check(C.p95 < A.p95 * 1.6 + 1.5, `with the companion there too, ${C.p95} ms`)
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'nothing thrown')
await b.close()
console.log(ok ? 'on foot against a car: all good' : 'on foot against a car: FAILED')
process.exit(ok ? 0 : 1)
