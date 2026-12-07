// THE GRASS AGAINST THE GROUND BY HOUR (2026-12-07 — the user: from above at evening "the ground has a different colour"
// where the blades are; at night "the sides of the road, the grass, go dark"): the same views at noon, evening, night —
// looking down from 40 and 120 m, and along a dirt road at a car's height — with the grass drawn and hidden.
//   node scripts/harness/groundtone.mjs   env: OUT, TAG, Q, HOURS ("12,18.5,21.5")
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT || 'C:/Users/johnr/AppData/Local/Temp/claude/s/444566117958/scratchpad/tone'
const TAG = process.env.TAG || 'a', HOURS = (process.env.HOURS || '12,18.5,21.5').split(',').map(Number)
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:5200/?at=plane&tier=ultra&time=0&weather=clear&sound=0&hud=0&tour=0&tips=0&save=0${process.env.Q ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
// a dirt road through meadow near the start: the nearest trail point to the spawn with grass both sides
const road = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, s = { x: o.plane.root.position.x, z: o.plane.root.position.z }
  let best = null
  for (let r = 60; r < 900 && !best; r += 20) for (let a = 0; a < 6.283; a += 8 / r) {
    const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r
    if (m.waterAt(x, z) !== null) continue
    const on = (x, z) => m.wayEdge(x, z) < -1.2
    if (on(x, z)) {
      // along the road: the direction where it stays a trail
      let dir = 0, bestRun = -1
      for (let k = 0; k < 16; k++) { const d = k / 16 * 6.283; let run = 0; for (let q = 4; q < 40; q += 4) if (on(x + Math.sin(d) * q, z + Math.cos(d) * q)) run++; if (run > bestRun) { bestRun = run; dir = d } }
      best = { x, z, dir }; break
    }
  }
  return best ?? { x: s.x, z: s.z, dir: 0, none: true }
})
console.log('road', JSON.stringify(road))
const spot = await p.evaluate(() => ({ x: window.__oth.plane.root.position.x, z: window.__oth.plane.root.position.z }))
const views = [
  ['down40', spot.x + 60, spot.z + 60, 40, 0.6, -1.35],
  ['down120', spot.x + 60, spot.z + 60, 120, 0.6, -1.0],
  ['road', road.x - Math.sin(road.dir) * 8, road.z - Math.cos(road.dir) * 8, 2.2, road.dir + Math.PI, -0.12],
]
for (const h of HOURS) for (const [n, x, z, up, yaw, pitch] of views) {
  for (const g of [1, 0]) {
    await p.evaluate((x, z, up, yaw, pitch, h, g) => { const o = window.__oth; o.setHour(h); o.view(x, z, up, yaw, pitch); o.parts().grass.visible = !!g }, x, z, up, yaw, pitch, h, g)
    await wait(2200)
    await p.screenshot({ path: `${OUT}/${TAG}_${n}_${h}_${g ? 'grass' : 'bare'}.png` })
  }
}
await p.evaluate(() => { window.__oth.parts().grass.visible = true })
await b.close()
