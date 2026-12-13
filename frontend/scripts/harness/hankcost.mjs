// hankcost.mjs — WHAT HANK COSTS (2026-12-12 — docs/PLAN_hank.md): nothing while he isn't called (his code returns at
// once: `off`); called — the wrecker driven, him walking, working — his own code timed in the page (Hank.update, ms a
// frame, JS only), and the frame with him drawn vs not (his group hidden), interleaved ABAB…, GPU-drained (pace.mjs),
// 1920 × 1080 uncapped. Chase camera behind your car, the truck and him in view at your bonnet.
//   node scripts/harness/hankcost.mjs        env: TIER (ultra), CPU (n: the tab's CPU n× slower — a phone's), REPS (6),
//                                            PORT (5200)
import puppeteer from 'puppeteer-core'
import { PACE } from './pace.mjs'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const TIER = process.env.TIER || 'ultra', REPS = +(process.env.REPS || 10), CPU = +(process.env.CPU || 1)
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000,
  args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1920,1080', '--mute-audio'],
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[pageerror]', e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${TIER}&hour=12&time=0&weather=clear&save=0&sound=0&tips=0&tour=0&solorace=0&intro=0&companion=off`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
await sleep(3000)
const s = await p.evaluate(() => window.__oth.hank.roadSpot(700, 1400))
await p.evaluate((s) => window.__oth.car.placeAt(s.x, s.z, 0), s)
await sleep(4000)
await p.evaluate(() => {
  const o = window.__oth, h = o.hank.obj, T = (window.__hc = { ms: 0, frames: 0 })
  const f = h.update.bind(h)
  h.update = (dt) => { const t = performance.now(); f(dt); T.ms += performance.now() - t }
  const r = () => { T.frames++; requestAnimationFrame(r) }; requestAnimationFrame(r)
})
const cdp = await p.createCDPSession()
// (CPU=n: the tab slowed only while a number is taken — the waits between at full speed)
const slow = (on) => (CPU > 1 ? cdp.send('Emulation.setCPUThrottlingRate', { rate: on ? CPU : 1 }) : null)
const js = async (ms) => { await slow(true); await p.evaluate(() => { window.__hc.ms = 0; window.__hc.frames = 0 }); await sleep(ms); const r = await p.evaluate(() => +(window.__hc.ms / Math.max(1, window.__hc.frames)).toFixed(4)); await slow(false); return r }
const off = await js(3000)
await p.evaluate(() => { const o = window.__oth; o.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'); o.hank.call() })
await sleep(1500)
const coming = await js(6000)
await p.waitForFunction(() => window.__oth.hank.info.state === 'ready', { timeout: 300000, polling: 500 })
await sleep(1500)
const ready = await js(4000)
await p.evaluate(() => window.__oth.hank.press('Y'))
await sleep(500)
const working = await js(3000)
await p.waitForFunction(() => window.__oth.hank.info.state === 'ready', { timeout: 30000, polling: 300 }).catch(() => {})
await sleep(800)
// (the frame: him and his truck drawn, then hidden — interleaved)
const A = [], B = []
await slow(true)
for (let i = 0; i < REPS; i++) {
  for (const [vis, arr] of i % 2 ? [[false, B], [true, A]] : [[true, A], [false, B]]) {
    await p.evaluate((v) => { window.__oth.hank.obj.group.visible = v }, vis)
    await sleep(400)
    arr.push(await p.evaluate(PACE))
  }
}
await p.evaluate(() => { window.__oth.hank.obj.group.visible = true })
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const info = await p.evaluate(() => window.__oth.hank.info)
console.log(`tier ${TIER}${CPU > 1 ? `, CPU ×${CPU}` : ''} — Hank's code a frame: off ${off} ms · coming ${coming} · at the bonnet ${ready} · at work ${working}`)
console.log(`the frame, him drawn: ${mean(A).toFixed(3)} ms   hidden: ${mean(B).toFixed(3)} ms   → ${(mean(A) - mean(B)).toFixed(3)} ms  (${A.map((x) => x.toFixed(2)).join(' ')} | ${B.map((x) => x.toFixed(2)).join(' ')})  [drawn ${info.drawn}]`)
await b.close()
