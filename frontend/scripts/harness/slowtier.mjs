// slowtier.mjs — A SLOW LAPTOP, EACH QUALITY (2026-12-25): loaded at full speed, then the tab's CPU CPU× slower: SETTLE (8 s)
// to settle, still 4 s, W held 8 s — average fps, frames over 100 ms, draw calls. The levels one after another and back.
// The GPU is this machine's: an integrated one adds to it.  env PORT (4177) CPU (4) TIERS (ultra,high,medium,low and back)
import puppeteer from 'puppeteer-core'
const E = process.env, sleep = (ms) => new Promise((r) => setTimeout(r, ms))
for (const tier of (E.TIERS || 'ultra,high,medium,low,low,medium,high,ultra').split(',')) {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 300000, args: ['--use-angle=d3d11', '--mute-audio', '--ignore-gpu-blocklist', '--window-size=1366,768'], defaultViewport: { width: 1366, height: 768 } })
  const p = await b.newPage(), cdp = await p.createCDPSession()
  const t0 = Date.now()
  await p.goto(`http://127.0.0.1:${E.PORT || 4177}/index.html?tier=${tier}&gpu=weak&mem=4&sound=0&save=0&tour=0&tips=0&intro=0&solorace=0&hour=12&time=0&weather=clear&${E.Q || ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 200000, polling: 200 })
  const load = (Date.now() - t0) / 1000
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(E.CPU || 4) })
  await sleep(+(E.SETTLE || 8000))
  const meas = (ms) => p.evaluate((ms) => new Promise((r) => { let n = 0, bad = 0, last = performance.now(); const t0 = last; const f = () => { const t = performance.now(); n++; if (t - last > 100) bad++; last = t; if (t - t0 < ms) requestAnimationFrame(f); else r(`${(n * 1000 / (t - t0)).toFixed(1).padStart(5)} fps (${bad} over 100 ms)`) }; requestAnimationFrame(f) }), ms)
  const still = await meas(4000); await p.keyboard.down('KeyW'); await sleep(1000); const drive = await meas(8000); await p.keyboard.up('KeyW')
  console.log(`${tier.padEnd(6)} load ${load.toFixed(1)} s   still ${still}   driving ${drive}   outland placed: ${await p.evaluate(() => window.__oth.outlandPlaced)}`)
  await b.close()
}
