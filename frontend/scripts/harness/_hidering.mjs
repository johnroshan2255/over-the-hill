// where coopevent's section 6 puts three cars at Lookout Peak's hide start: do they stay?
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto('http://localhost:5200/?tier=low&hour=12&time=0&weather=clear&sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&companion=off', { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 900000, polling: 300 })
const [sx, sz] = [-479.8, -571.5]
for (const [dx, dz] of [[0, -5], [6, 0], [-6, 0]]) {
  const x = sx + dx, z = sz + dz
  const r = await p.evaluate(async (x, z) => {
    const o = window.__oth, c = o.car, m = o.world.map
    c.physics.follow(x, z); c.placeAt(x, z, 0)
    await new Promise((r) => setTimeout(r, 6000))
    const P = c.pos
    // the slope there
    const e = 2, gx = (m.height(x + e, z) - m.height(x - e, z)) / (2 * e), gz = (m.height(x, z + e) - m.height(x, z - e)) / (2 * e)
    return { moved: +Math.hypot(P.x - x, P.z - z).toFixed(2), kmh: +c.speedKmh.toFixed(1), slopeDeg: +(Math.atan(Math.hypot(gx, gz)) * 180 / Math.PI).toFixed(1), y: +m.height(x, z).toFixed(1) }
  }, x, z)
  console.log(dx, dz, JSON.stringify(r))
}
await p.screenshot({ path: 'C:/Users/johnr/AppData/Local/Temp/claude/s/079570517513/scratchpad/hidering.png' })
await b.close()
