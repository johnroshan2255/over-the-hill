// (scratch) the limiter in the game: the stock car floored along an airstrip, then with engine 3 + gearbox 2 — the real
// speed, the HUD's number, the needle's
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'C:/Users/johnr/AppData/Local/Temp/claude/s/610649807127/scratchpad/speed'
fs.mkdirSync(out, { recursive: true })
const BASE = `http://localhost:${process.env.PORT || 5201}`, CAR = process.env.CAR
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 240000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) console.log('[err]', e.message) })
await p.goto(`${BASE}/?save=0&tier=high&hour=15&weather=clear&intro=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
if (CAR) { await p.evaluate((id) => window.__oth.car.setCar(id), CAR); await sleep(3000) }
const strip = await p.evaluate(async () => { const m = await import('/src/oth/Airstrips.ts'); return JSON.parse(JSON.stringify(m.STRIPS[0])) })
const pull = async (label) => {
  await p.evaluate((s) => { const o = window.__oth, c = o.car, h = (s.heading * Math.PI) / 180; c.physics.follow(s.x, s.z); c.sim.place(s.x, o.height(s.x, s.z) + 0.6, s.z, h) }, strip)
  await sleep(4500)
  await p.keyboard.down('KeyW')
  const t0 = Date.now(); const rows = []
  while (Date.now() - t0 < 14000) { await sleep(1000); rows.push(await p.evaluate(() => ({ v: window.__oth.car.speedKmh, hud: document.querySelector('.spd b')?.textContent, lim: window.__oth.car.sim.speedLimit * 3.6 }))) }
  await p.keyboard.up('KeyW')
  await p.screenshot({ path: `${out}/${label}.png` })
  console.log(`${label} (${await p.evaluate(() => window.__oth.car.id)}): limiter ${rows[0].lim.toFixed(1)} km/h — each second: ${rows.map((r) => `${r.v.toFixed(1)}/${r.hud}`).join('  ')}`)
  await sleep(1500)
}
await pull('stock')
await p.evaluate(() => { const c = window.__oth.car; c.upgradesOf = () => ({ engine: [3, 3], gearbox: [2, 2] }); c.retune() })
await pull('upgraded')
await b.close()
