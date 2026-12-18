// carrig.mjs [outDir] [id] — ONE CAR'S RIG SEEN (2026-12-19, for the Dune): the driver in his seat with every door open
// and shut (from the driver's side, square and through the open door), the wipers mid-sweep, the cockpit in first
// person (V), the tailpipe's smoke. Needs `npm run dev` (PORT 5200).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const [out = 'screenshots/carrig', id = 'dune'] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const p = await b.newPage(); const errs = []
p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|502/.test(m.text())) errs.push(m.text().slice(0, 200)) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=ultra&dpr=fixed&time=0&hour=13&weather=clear&sound=0&save=0&car=${id}${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth && window.__oth.ready && window.__oth.car.sim, { timeout: 120000, polling: 200 })
await sleep(2000)
const look = (from, at) => p.evaluate(([from, at]) => {
  const o = window.__oth, c = o.car, q = c.root.quaternion, P = c.root.position
  const V = (v) => o.camera.position.clone().set(v[0], v[1], v[2]).applyQuaternion(q).add(P)
  const a = V(from), t = V(at)
  o.view(a.x, a.z, a.y - o.world.map.height(a.x, a.z), Math.atan2(-(t.x - a.x), -(t.z - a.z)), Math.atan2(t.y - a.y, Math.hypot(t.x - a.x, t.z - a.z)))
}, [from, at])
const info = await p.evaluate(() => { const c = window.__oth.car, m = c.model; return { doors: m.doors.map((d) => d.name ?? d.key ?? '?'), controls: m.controls.map((k) => k.kind), front: m.front, rear: m.rear, wheelR: m.wheelRadius } })
console.log(JSON.stringify(info))
const doors = (v) => p.evaluate((v) => { const c = window.__oth.car; for (let k = 0; k < c.model.doors.length; k++) c.setDoor(k, v) }, v)
const shot = async (name, from, at) => { await look(from, at); await sleep(500); await p.screenshot({ path: `${out}/${id}_${name}.png` }) }
await shot('side_shut', [-5.2, 1.3, 0.2], [0, 1.0, 0.2])
await doors(1); await sleep(400)
await shot('side_open', [-5.2, 1.3, 0.2], [0, 1.0, 0.2])
await shot('door_in', [-1.9, 1.45, -0.35], [-0.3, 1.1, -0.1])
await shot('front34_open', [-3.6, 1.8, -3.6], [0, 1.0, 0])
await shot('rear34_open', [-3.4, 1.6, 3.8], [0, 1.0, 0])
await doors(0); await sleep(400)
await p.evaluate(() => { window.__oth.car.wipers = true })
await sleep(330)
await shot('wipers', [0, 1.9, -3.4], [0, 1.6, 0])
await p.evaluate(() => { window.__oth.car.wipers = false })
await shot('exhaust', [-1.2, 0.9, 4.2], [-0.5, 0.7, 2.0])
// (first person in a fresh page: the free camera above holds the view)
const q = await b.newPage()
await q.goto(p.url(), { waitUntil: 'load' })
await q.waitForFunction(() => window.__oth && window.__oth.ready && window.__oth.car.sim, { timeout: 120000, polling: 200 })
await sleep(2500)
await q.keyboard.down('KeyV'); await sleep(60); await q.keyboard.up('KeyV'); await sleep(1500)
await q.screenshot({ path: `${out}/${id}_fpp.png` })
await q.evaluate(() => { window.__oth.car.wipers = true }); await sleep(380)
await q.screenshot({ path: `${out}/${id}_fpp_wipe.png` })
console.log(errs.length ? 'ERRORS: ' + [...new Set(errs)].join(' | ') : 'ok')
await b.close()
