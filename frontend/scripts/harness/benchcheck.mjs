// benchcheck.mjs [out.png] — THE BENCHMARK RUNS END TO END (oth/Bench.ts, ?benchmark=1 — 2026-12-10, the user: "I want
// exact numbers because I am going to publish"): the page opened as a player would by the link, START pressed, the film
// and the drive measured, the results screen shown and shot —
//   1  the START screen comes after the load, the film held black till it's pressed
//   2  the run ends on its own (~2 min) with a result: every film part and the drive, frames in each
//   3  the drive DROVE — the car moved ≥ 300 m along its track in its 40 s
//   4  nothing saved (the journey's key untouched), no page errors
// env: PORT (5200 — the dev server; 4173 a production preview) CPU (1: Chrome's CPU throttle) Q (more URL switches)
//      CONT (1: the tab left asking to CONTINUE a saved game — as after a setting's APPLY & RESTART: the benchmark must
//      still start fresh, the film on — 2026-12-10, the user's run skipped the film) QUICK (1: stop at the START screen)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, CPU = Number(process.env.CPU || 1), OUT = process.argv[2]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1366, height: 768 } })
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails++ }
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
if (process.env.CONT) await p.evaluateOnNewDocument(() => {
  if (sessionStorage.getItem('bc.once')) return
  sessionStorage.setItem('bc.once', '1')
  sessionStorage.setItem('overhill.continue', '1')
  localStorage.setItem('overhill.progress.v1', JSON.stringify({ v: 1, map: 'valley', car: 'offroader', x: 300, z: -200, heading: 0, hour: 12, travelled: 1000, playSeconds: 600, savedAt: Date.now() }))
})
const t0 = Date.now()
await p.goto(`http://localhost:${PORT}/?benchmark=1${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
console.log('the URL as the game took it:', await p.evaluate(() => location.search))
await p.waitForSelector('.oth-bench [data-go]', { timeout: 900000 })
const held = await p.evaluate(() => ({ on: window.__oth?.intro?.on, t: window.__oth?.intro?.t }))
await sleep(1500)
const held2 = await p.evaluate(() => window.__oth?.intro?.t)
check(held.on && held.t <= 0.01 && held2 <= 0.01, `the START screen after ${((Date.now() - t0) / 1000).toFixed(0)} s of loading, the film held at its start (t ${held.t} → ${held2})`)
if (process.env.QUICK) { await b.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0) }
if (CPU > 1) await (await p.createCDPSession()).send('Emulation.setCPUThrottlingRate', { rate: CPU })
await p.click('.oth-bench [data-go]')
// (the car's way during the drive: sampled once the film is over)
const path = []
const t1 = Date.now()
while (Date.now() - t1 < 300000) {
  await sleep(1000)
  const s = await p.evaluate(() => ({ done: !!window.__othBench, film: window.__oth.intro.on, car: window.__oth.car ? [window.__oth.car.pos.x, window.__oth.car.pos.z] : null }))
  if (!s.film && s.car) path.push(s.car)
  if (s.done) break
}
const r = await p.evaluate(() => window.__othBench)
check(!!r, `a result after ${((Date.now() - t1) / 1000).toFixed(0)} s`)
if (r) {
  for (const q of [...r.parts, r.overall]) console.log(`  ${q.name.padEnd(18)} ${String(q.frames).padStart(5)} frames ${q.seconds.toFixed(1).padStart(5)} s  ${q.fps.toFixed(0).padStart(4)} fps  1% low ${q.low1.toFixed(0).padStart(4)}  worst ${q.worstMs.toFixed(0).padStart(4)} ms  >50 ms ${q.over50}  cpu ${q.cpuMs.toFixed(2)} ms  gpu ${q.gpuMs ?? 'n/a'}  grass ≥ ${q.grassMin.toFixed(2)}`)
  console.log('  device:', JSON.stringify(r.device))
  check(r.parts.length >= 12 && r.parts.every((q) => q.frames > 10), `every part measured: ${r.parts.map((q) => q.name).join(', ')}`)
  check(r.parts.at(-1)?.name === 'The drive' && r.parts.at(-1).seconds > 35, `the drive measured ${r.parts.at(-1)?.seconds} s`)
}
let km = 0
for (let i = 1; i < path.length; i++) km += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])
check(km > 300, `the car drove ${km.toFixed(0)} m in the drive`)
const saved = process.env.CONT ? [] : await p.evaluate(() => Object.keys(localStorage).filter((k) => k === 'overhill.progress.v1' || k === 'overhill.damage.v1' || k === 'oth.intro'))
check(saved.length === 0, `nothing saved (${saved.join(', ') || 'no progress'})`)
check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
if (OUT) { await p.screenshot({ path: OUT }); console.log('shot:', OUT) }
await b.close()
console.log(fails ? `${fails} FAILED` : 'all passed')
process.exit(fails ? 1 : 0)
