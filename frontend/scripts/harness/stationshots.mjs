// stationshots.mjs — THE PETROL STATIONS seen (2026-12-12, docs/PLAN_fuel_chute.md §5.3): each station (or STN=name
// part) from its way, 24 m out and 4 m up, by day (15:00) and at night (21:30); a shop's pump too.
//   node scripts/harness/stationshots.mjs <outDir>   env PORT (5200), TIER (high), STN (all)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'stations'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, TIER = process.env.TIER || 'high'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[err]', e.message))
await p.goto(`http://localhost:${PORT}/?save=0&tier=${TIER}&hour=15&weather=clear&tour=0&intro=0&solorace=0&tips=0&events=0&hud=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
const list = await p.evaluate(() => window.__oth.world.places.filter((l) => l.kind === 'fuel').map((l) => ({ name: l.name, x: l.x, z: l.z, rot: l.rot })))
for (const s of list.filter((q) => !process.env.STN || q.name.includes(process.env.STN))) {
  // (out along its front, turned a little: the kiosk, the canopy and the sign in one view)
  const a = s.rot + 0.45, d = 24, x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d
  const yaw = Math.atan2(-(s.x - x), -(s.z - z))
  for (const [hour, tag] of [[15, 'day'], [21.5, 'night']]) {
    await p.evaluate((x, z, yaw, hour) => { const o = window.__oth; o.hour = hour; o.view(x, z, 4, yaw, -0.12) }, x, z, yaw, hour)
    await sleep(4500)
    const f = `${out}/${s.name.replace(/\W+/g, '_')}_${tag}.png`
    await p.screenshot({ path: f })
    console.log(f)
  }
}
await b.close()
