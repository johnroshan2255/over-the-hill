// cbfps.mjs — a 4 GB Chromebook's frame rate, as near as this laptop can stand for it: the tab's CPU CPU× slower
// (3: a Celeron N4500 / Kompanio 520 against the Ryzen 7 7435HS, single thread), ULTRA picked by hand, mem=4, the
// production build; still at the start for 8 s, then W held for SECS. env PORT (4174), CPU (3), Q, SECS (15), RUNS
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--mute-audio', '--window-size=1366,768', '--ignore-gpu-blocklist'], defaultViewport: { width: 1366, height: 768 } })
for (const q of (process.argv[2] ?? '').split('|')) {
  const p = await b.newPage()
  await p.goto(`http://localhost:${process.env.PORT || 4174}/?tier=ultra&mem=4&sound=0&save=0&tour=0&tips=0&intro=0&solorace=0&hour=12&time=0&weather=clear&${q}&${process.env.Q ?? ''}`, { waitUntil: 'load' })
  await p.bringToFront()
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
  await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 400000, polling: 500 })
  await sleep(2000)
  const cdp = await p.createCDPSession()
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU || 3) })
  const meas = (ms) => p.evaluate((ms) => new Promise((r) => { const d = []; let last = performance.now(); const t0 = last; const f = () => { const t = performance.now(); d.push(t - last); last = t; if (t - t0 < ms) requestAnimationFrame(f); else { d.sort((a, b) => a - b); const avg = d.reduce((s, x) => s + x, 0) / d.length; r({ fps: +(1000 / avg).toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), worst: +d[d.length - 1].toFixed(0), scale: window.__oth.resScale ?? null }) } }; requestAnimationFrame(f) }), ms)
  await sleep(3000)
  const still = await meas(8000)
  // (the car onto the start's road and along it — W held)
  await p.keyboard.down('KeyW')
  await sleep(1500)
  const drive = await meas(Number(process.env.SECS || 15) * 1000)
  await p.keyboard.up('KeyW')
  console.log(`${q || '(base)'}  still ${JSON.stringify(still)}  driving ${JSON.stringify(drive)}  kmh ${(await p.evaluate(() => window.__oth.car.speedKmh)).toFixed(0)}`)
  await p.close()
}
await b.close()
