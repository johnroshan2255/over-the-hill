// nancar.mjs [outDir] — NEVER A CAR THAT ISN'T A NUMBER (2026-12-06 — the user: "game stuck, car was not showing, in
// garage no cars showing"; the dev server's log: a crash heard at NaN, then the tyres' sound NaN every frame). Driven with
// the SOUND ON, each of these done to the car, and after each: the car set down again, drawn, driving, the camera a
// number, nothing thrown:
//   1 its body's speed made NaN mid-drive (Vehicle.sane: set down where it last was)
//   2 its body's place made NaN
//   3 a crash of NaN told to its damage (Damage.hit: left out) — the damage still numbers
//   4 a landing of NaN (Damage.landing: left out)
//   5 after all that, a garage (by its circle — the pause menu has none since 2026-12-12) shows the car in its bay
// (needs a dev server — PORT, 5200 — ?save=0)   env: TIER (high)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/nancar'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = [], warns = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('  [pageerror]', e.message.slice(0, 200)) })
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error') { errs.push(t); console.log('  [console error]', t.slice(0, 200)) } else if (m.type() === 'warn' && /weren't numbers/.test(t)) warns.push(t) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'high'}&hour=12&weather=clear&save=0&tips=0&tour=0&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
await sleep(3000)
await p.mouse.click(640, 360) // (a gesture: the audio runs)
await sleep(500)
console.log('  the sound:', JSON.stringify(await p.evaluate(() => window.__oth.audio())).slice(0, 160))
const state = () => p.evaluate(() => {
  const o = window.__oth, c = o.car, F = Number.isFinite
  let vis = 0; c.root.traverse((x) => { if (x.isMesh && x.visible) vis++ })
  const t = c.sim.body.translation(), d = c.damage
  return { pos: [c.pos.x, c.pos.y, c.pos.z].every(F) && [t.x, t.y, t.z].every(F), cam: o.camPos.every(F), vis, kmh: c.speedKmh, dmg: !d || (F(d.engine) && d.wheels.every((w) => F(w.bend)) && [...d.sim.toe, ...d.sim.grip, d.sim.power].every(F)) }
})
// (each case from the start's bay turned round — its bay faces the lake: driven into the water a car is slow)
const home0 = await p.evaluate(() => { const t = window.__oth.car.sim.body.translation(); return { x: t.x, z: t.z, h: window.__oth.car.sim.heading + Math.PI } })
const home = async () => { await p.evaluate((h) => { const o = window.__oth, c = o.car; c.physics.follow(h.x, h.z); c.sim.place(h.x, o.height(h.x, h.z) + 0.6, h.z, h.h) }, home0); await sleep(1500) }
const drive = async (ms) => { await p.keyboard.down('KeyW'); await sleep(ms); await p.keyboard.up('KeyW') }
const after = async (label) => {
  await sleep(1500)
  let s = await state()
  check(s.pos && s.cam && s.vis > 3, `${label}: the car a number again, drawn (${s.vis} meshes), the camera a number`)
  // (its best over 3 s of gas: the hillside may stop it after — a rock, a roll)
  await p.keyboard.down('KeyW')
  let top = 0
  for (let i = 0; i < 12; i++) { await sleep(250); s = await state(); top = Math.max(top, s.kmh) }
  await p.keyboard.up('KeyW')
  // (back on its wheels for the next: R)
  await p.keyboard.press('KeyR'); await sleep(1500)
  check(top > 5 && s.pos && s.cam && s.dmg, `${label}: driving again — up to ${top.toFixed(0)} km/h; its damage numbers`)
}
await home()
await p.keyboard.down('KeyW'); await sleep(3000)
check((await state()).kmh > 5, `driving before: ${(await state()).kmh.toFixed(0)} km/h`)
await p.keyboard.up('KeyW'); await sleep(500)
console.log('— 1 · its speed made NaN mid-drive —')
await home()
await p.keyboard.down('KeyW'); await sleep(2000)
await p.evaluate(() => window.__oth.car.sim.body.setLinvel({ x: NaN, y: NaN, z: NaN }, true))
await sleep(400); await p.keyboard.up('KeyW')
await after('1')
console.log('— 2 · its place made NaN —')
await home()
await p.evaluate(() => window.__oth.car.sim.body.setTranslation({ x: NaN, y: NaN, z: NaN }, true))
await after('2')
console.log('— 3 · a crash of NaN —')
await home()
const cost3 = await p.evaluate(() => window.__oth.car.damage.cost)
await p.evaluate(() => window.__oth.car.damage.hit(NaN, 0, 0, 1, 0, 0, NaN))
check(await p.evaluate((c) => window.__oth.car.damage.cost === c, cost3), 'the NaN crash left out: the damage as it was')
await after('3')
console.log('— 4 · a landing of NaN —')
await home()
await p.evaluate(() => { for (let k = 0; k < 4; k++) window.__oth.car.damage.landing(k, NaN) })
await after('4')
check(warns.length === 2, `said in the console, once each time it happened (${warns.length})`)
await p.screenshot({ path: `${dir}/4_driving.png` })
console.log('— 5 · a garage —')
// (the pause menu has none since 2026-12-12 — docs/PLAN_hank.md: one by its circle)
await p.evaluate(() => window.__oth.hank.intoGarage())
await p.waitForFunction(() => window.__oth.garage?.ui, { timeout: 30000, polling: 200 }).catch(() => {})
await sleep(3000)
const st = await p.evaluate(() => { const o = window.__oth, c = o.car; if (!o.garage?.ui) return null; let vis = 0, m = 0; c.root.traverse((x) => { if (x.isMesh) { m++; if (x.visible) vis++ } }); return { model: !!c.model && !c.loading && c.root.visible && vis > 3, vis, m, pos: [c.pos.x, c.pos.y, c.pos.z].map((v) => +v.toFixed(1)), at: o.garage.at } })
await p.screenshot({ path: `${dir}/5_garage.png` })
check(!!st?.model && (await state()).cam, `a car on the garage's turntable (${JSON.stringify(st)}), the camera a number`)
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'nothing thrown')
await b.close()
console.log(ok ? 'a car that isn\'t a number: all good' : 'a car that isn\'t a number: FAILED')
process.exit(ok ? 0 : 1)
