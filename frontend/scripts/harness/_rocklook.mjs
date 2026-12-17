// (the look work, 2026-12-16) the rock look before / after: fixed spots (found once → SPOTS file), shot at 15:00 from the
// chase camera.   OUT=dir  TAG=name  QS="&x=1" (extra URL params)  SPOTS=file
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT, TAG = process.env.TAG ?? 'a', QS = process.env.QS ?? '', SPOTS = process.env.SPOTS
fs.mkdirSync(OUT, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(`http://localhost:5200/?hour=15&weather=clear&sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&quality=ultra&hud=0${QS}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(4000)
let spots = SPOTS && fs.existsSync(SPOTS) ? JSON.parse(fs.readFileSync(SPOTS, 'utf8')) : null
if (!spots) {
  spots = await p.evaluate(() => {
    const o = window.__oth, m = o.world.map, rocks = o.world.rocks.all, H = (x, z) => m.height(x, z)
    const slope = (x, z) => Math.hypot(H(x + 4, z) - H(x - 4, z), H(x, z + 4) - H(x, z - 4)) / 8
    const out = []
    const pick = (arr, k, tag) => { let n = 0; for (const c of arr) { if (out.every((q) => Math.hypot(q.x - c.x, q.z - c.z) > 500)) { out.push({ ...c, tag }); if (++n >= k) break } } }
    const rockRoad = [], face = [], foot = []
    for (const l of m.meta.trails.lines) for (let i = 1; i < l.length - 1; i += 2) {
      const [x, z] = l[i], [nx, nz] = l[i + 1], hd = Math.atan2(-(nx - x), -(nz - z))
      let n = 0
      for (const r of rocks) { const d = Math.hypot(r.x - x, r.z - z); if (d > 6 && d < 25 && r.s > 1.5) n++ }
      if (n >= 3) rockRoad.push({ x, z, hd, n })
      // a painted rock face beside: looking sideways at a slope > 0.7 rising 12–30 m off
      for (const s of [-1, 1]) { const sx = Math.cos(hd) * s, sz = -Math.sin(hd) * s; let k = 0; for (const d of [12, 18, 24]) if (slope(x + sx * d, z + sz * d) > 0.65 && H(x + sx * d, z + sz * d) > H(x, z) + 4) k++; if (k === 3) face.push({ x, z, hd: Math.atan2(-sx, -sz), n: k }) }
    }
    for (const l of m.meta.outland?.trails?.lines ?? []) for (let i = 1; i < l.length - 1; i += 3) {
      const [x, z] = l[i], [nx, nz] = l[i + 1], hd = Math.atan2(-(nx - x), -(nz - z))
      for (const s of [-1, 1]) { const sx = Math.cos(hd) * s, sz = -Math.sin(hd) * s; if (slope(x + sx * 15, z + sz * 15) < 0.12 && slope(x + sx * 60, z + sz * 60) > 0.5 && H(x + sx * 90, z + sz * 90) > H(x, z) + 25) foot.push({ x, z, hd: Math.atan2(-sx, -sz), n: 1 }) }
    }
    rockRoad.sort((a, b) => b.n - a.n)
    pick(rockRoad, 2, 'road'); pick(face, 2, 'face'); pick(foot.filter((_, i) => i % 7 === 0), 3, 'outfoot')
    // a boulder close up: the biggest rock near the first road spot
    const r0 = out[0], big = rocks.filter((r) => Math.hypot(r.x - r0.x, r.z - r0.z) < 40 && r.s > 2).sort((a, b) => b.s - a.s)[0]
    if (big) { const a = Math.atan2(r0.x - big.x, r0.z - big.z), d = big.s * 1.2 + 6; out.push({ x: big.x + Math.sin(a) * d, z: big.z + Math.cos(a) * d, hd: Math.atan2(Math.sin(a), Math.cos(a)), tag: 'close' }) }
    return out.map((s) => ({ x: +s.x.toFixed(1), z: +s.z.toFixed(1), hd: +s.hd.toFixed(3), tag: s.tag }))
  })
  if (SPOTS) fs.writeFileSync(SPOTS, JSON.stringify(spots))
}
console.log(JSON.stringify(spots))
for (const [i, s] of spots.entries()) {
  await p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.hd) }, s)
  await wait(4500)
  await p.screenshot({ path: `${OUT}/${TAG}_${i}_${s.tag}.png` })
}
await b.close()
