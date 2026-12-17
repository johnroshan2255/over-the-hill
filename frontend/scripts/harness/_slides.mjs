// (the look work, 2026-12-16) THE LANDSLIDES: how many, their stones; four from the ground (from past the fan, looking
// up the scar) and one from the air.   OUT=dir TAG=name QS=
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT, TAG = process.env.TAG ?? 's', QS = process.env.QS ?? ''
fs.mkdirSync(OUT, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
p.on('console', (m) => { if (/error/i.test(m.type())) console.log('console', m.text().slice(0, 300)) })
const t0 = Date.now()
await p.goto(`http://localhost:5200/?hour=15&weather=clear&sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&quality=ultra${QS}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
console.log('ready in', ((Date.now() - t0) / 1000).toFixed(1), 's')
await wait(4000)
const info = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, S = m.meta.slides ?? []
  const box = S.filter((s) => s.box).length
  return { n: S.length, box, out: S.length - box, rocks: o.world.rocks.all.length, pick: [S.find((s) => s.box), S.filter((s) => s.box)[5], S.find((s) => !s.box), S.filter((s) => !s.box)[17]].filter(Boolean) }
})
console.log(JSON.stringify({ n: info.n, box: info.box, out: info.out, rocks: info.rocks }))
for (const [i, s] of info.pick.entries()) {
  // from the fan's far side, ~fan + 25 m past the foot, looking back up the scar
  const L = Math.hypot(s.fx - s.x, s.fz - s.z), ux = (s.fx - s.x) / L, uz = (s.fz - s.z) / L
  const x = s.fx + ux * (s.fan * 1.1 + 22) + uz * 18, z = s.fz + uz * (s.fan * 1.1 + 22) - ux * 18
  const hd = Math.atan2(ux, uz)
  await p.evaluate((x, z, hd) => { const o = window.__oth; o.car.physics.follow(x, z); o.car.placeAt(x, z, hd) }, x, z, hd)
  await wait(5000)
  await p.screenshot({ path: `${OUT}/${TAG}_${i}_${s.box ? 'box' : 'out'}.png` })
}
await b.close()
