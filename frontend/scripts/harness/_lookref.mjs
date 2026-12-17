// (scratch — the look study of 2026-12-16) our game where the reference video was: a road beside a steep rock wall, a
// boulder field, a gorge, by day and at night, from the chase camera.   OUT=dir
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(`http://localhost:5200/?hour=15&weather=clear&sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&quality=ultra`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(5000)
// road points with the steepest ground within 6–14 m of them (a wall beside the road): the valley's and the outland's
const spots = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, H = (x, z) => m.height(x, z)
  const lines = [...m.meta.trails.lines, ...(m.meta.outland?.trails?.lines ?? [])]
  const all = []
  for (const l of lines) for (let i = 1; i < l.length - 1; i += 3) {
    const [x, z] = l[i], [nx, nz] = l[i + 1], hd = Math.atan2(-(nx - x), -(nz - z))
    if (m.waterAt(x, z) !== null) continue
    let best = 0, side = 0
    for (const s of [-1, 1]) { const px = x + Math.cos(hd) * 10 * s, pz = z - Math.sin(hd) * 10 * s; const rise = H(px, pz) - H(x, z); if (rise > best) { best = rise; side = s } }
    if (best > 6) all.push({ x, z, hd, rise: best, side, both: Math.min(H(x + Math.cos(hd) * 10, z - Math.sin(hd) * 10), H(x - Math.cos(hd) * 10, z + Math.sin(hd) * 10)) - H(x, z) })
  }
  all.sort((a, b) => b.rise - a.rise)
  const pick = [], gorge = all.filter((a) => a.both > 4).sort((a, b) => b.both - a.both)
  for (const c of [...gorge.slice(0, 20), ...all]) { if (pick.every((q) => Math.hypot(q.x - c.x, q.z - c.z) > 400)) pick.push(c); if (pick.length >= 5) break }
  return pick
})
console.log(JSON.stringify(spots.map((s) => ({ x: Math.round(s.x), z: Math.round(s.z), rise: +s.rise.toFixed(1), both: +s.both.toFixed(1) }))))
const shoot = async (tag) => {
  for (const [i, s] of spots.entries()) {
    await p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.hd) }, s)
    await wait(3500)
    await p.screenshot({ path: `${OUT}/${tag}_${i}.png` })
  }
}
await shoot('day')
await p.evaluate(() => { window.__oth.atmos.hour = 22.5 })
await wait(3000)
await shoot('night')
await b.close()
