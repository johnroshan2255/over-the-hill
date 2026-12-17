// (scratch — the look study, round 2) boulders by a road, a forest road, the knoll; at 15:00, 19:00 (dusk) and 23:00;
// and a close-up of a boulder and of the car at night.   OUT=dir
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(`http://localhost:5200/?hour=15&weather=clear&sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&quality=ultra&hud=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(5000)
const spots = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, rocks = o.world.rocks.all, trees = o.world.trees
  const lines = m.meta.trails.lines
  const rockRoad = [], forest = []
  for (const l of lines) for (let i = 1; i < l.length - 1; i += 2) {
    const [x, z] = l[i], [nx, nz] = l[i + 1], hd = Math.atan2(-(nx - x), -(nz - z))
    // boulders 8–25 m ahead-ish
    let n = 0
    for (const r of rocks) { const d = Math.hypot(r.x - x, r.z - z); if (d > 6 && d < 25 && r.s > 1.5) n++ }
    if (n >= 3) rockRoad.push({ x, z, hd, n })
    let t = 0
    for (let a = 0; a < 6.28; a += 0.5) if (trees.nearestIndex(x + Math.cos(a) * 9, z + Math.sin(a) * 9, 4, 2) >= 0) t++
    if (t >= 9) forest.push({ x, z, hd, t })
  }
  rockRoad.sort((a, b) => b.n - a.n); forest.sort((a, b) => b.t - a.t)
  const pick = (arr, k) => { const out = []; for (const c of arr) { if (out.every((q) => Math.hypot(q.x - c.x, q.z - c.z) > 500)) out.push(c); if (out.length >= k) break } return out }
  return [...pick(rockRoad, 2), ...pick(forest, 2)]
})
console.log(JSON.stringify(spots.map((s) => ({ x: Math.round(s.x), z: Math.round(s.z), n: s.n, t: s.t }))))
const shoot = async (tag) => {
  for (const [i, s] of spots.entries()) {
    await p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.hd) }, s)
    await wait(3500)
    await p.screenshot({ path: `${OUT}/${tag}_${i}.png` })
  }
}
for (const [h, tag] of [[15, 'day'], [18.9, 'dusk'], [23, 'night']]) { await p.evaluate((h) => { window.__oth.atmos.hour = h }, h); await wait(2500); await shoot(tag) }
await b.close()
