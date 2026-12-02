// abplane.mjs [tier] — THE KESTREL'S COSTS (2026-12-02): (1) the rain's drops on its glass (Drops.ts on the plane's
// windscreen and windows — ULTRA on a strong GPU only, as the cars'): frame time in first person, parked in rain,
// ?drops=1 vs ?drops=0, interleaved A B B A, uncapped 1920×1080, the slowest and fastest tenth of the frames dropped;
// (2) the plane's own CPU a frame while flying (update + its fixed steps: the weather, the yard, the guide, the lights,
// the HUD), timed in the page.
import puppeteer from 'puppeteer-core'
const tier = process.argv[2] || 'ultra'
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1920,1080', '--mute-audio'],
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function run(drops) {
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log('pageerror', e.message))
  await p.goto(`http://localhost:5200/?tier=${tier}&x=5150&z=-1665&hour=12&time=0&weather=rain&sound=0&tour=0&tips=0&save=0&dpr=fixed&drops=${drops}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
  await sleep(4000)
  await p.evaluate(() => window.__oth.boardPlane()); await sleep(1500)
  await p.keyboard.press('KeyV'); await sleep(6000)
  const ft = await p.evaluate(() => new Promise((r) => { const d = []; const t = performance.now(); let l = t; const tick = () => { const n = performance.now(); d.push(n - l); l = n; if (n - t < 3000) requestAnimationFrame(tick); else { d.sort((a, b) => a - b); const k = Math.floor(d.length * 0.1), m = d.slice(k, d.length - k); r(m.reduce((a, b) => a + b, 0) / m.length) } }; requestAnimationFrame(tick) }))
  // the plane's CPU in flight: its update and fixed steps timed
  const cpu = await p.evaluate(() => new Promise((r) => {
    const pl = window.__oth.plane, s = pl.sim, m = window.__oth.world.map
    const yaw = s.heading, v = 48, cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2)
    s.p.y = m.height(s.p.x, s.p.z) + 250; s.v.x = -Math.sin(yaw) * v; s.v.y = 0; s.v.z = -Math.cos(yaw) * v; s.q = { x: 0, y: sy, z: 0, w: cy }
    s.ctl.throttle = 0.7; s.engine = true; s.rpm = 2300; s.airborne = 2; s.wheelAir.fill(2); s.jumped()
    pl.pilot = (q) => { q.ctl.pitch = Math.max(-0.5, Math.min(0.5, -Math.asin(q.v.y / Math.max(1, q.speed)) * 3)); q.ctl.roll = -q.bank * 2 }
    let acc = 0, n = 0
    const wrap = (k) => { const f = pl[k].bind(pl); pl[k] = (...a) => { const t = performance.now(); const o = f(...a); acc += performance.now() - t; return o } }
    wrap('update'); wrap('fixed')
    const t0 = performance.now()
    const tick = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(tick); else r(acc / n) }
    requestAnimationFrame(tick)
  }))
  await p.close()
  return { ft, cpu }
}
const res = { 1: [], 0: [] }
for (const d of [1, 0, 0, 1]) { const r = await run(d); res[d].push(r); console.log(`drops=${d}`, `${r.ft.toFixed(3)} ms/frame (${(1000 / r.ft).toFixed(0)} fps)`, `plane CPU ${r.cpu.toFixed(3)} ms/frame`) }
const avg = (a, k) => a.reduce((s, x) => s + x[k], 0) / a.length
console.log(`\n${tier}: drops on ${avg(res[1], 'ft').toFixed(3)} ms, off ${avg(res[0], 'ft').toFixed(3)} ms — the drops cost ${(avg(res[1], 'ft') - avg(res[0], 'ft')).toFixed(3)} ms; the plane's CPU flying ${avg([...res[1], ...res[0]], 'cpu').toFixed(3)} ms/frame`)
await b.close()
