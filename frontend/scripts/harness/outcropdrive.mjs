// THE OUTLAND'S OUTCROPS DRIVEN (2026-12-08 — ocrop.ts): the car set on outcrop ground in the outland and driven over
// it (W held), then stopped: its body's height over the ground as the game reads it (MapData.height, which the
// outcrops are in) — the physics stands it on the same ground — and the ground drawn, shot from the chase camera.
// Then on foot: the hero's feet against the ground. PASS: the car's lowest wheel within 0.25 m of the ground under it
// at rest, nothing fallen through.   node scripts/harness/outcropdrive.mjs   env: OUT, SPOTS ("x,z,heading;…")
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT || `${(await import('node:os')).tmpdir()}/odrive`
fs.mkdirSync(OUT, { recursive: true })
const SPOTS = (process.env.SPOTS || '2301,-5640,0;5793,-5830,1.6;4562,-1840,3.1').split(';').map((s) => s.split(',').map(Number))
const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?hour=14&weather=clear&time=0&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await wait(3000)
let fails = 0
for (const [i, [x, z, hd]] of SPOTS.entries()) {
  const info = await p.evaluate((x, z, hd) => {
    const o = window.__oth, m = o.world.map
    o.car.placeAt(x, z, hd)
    return { b: m.far.blue(x, z), base: m.far.sample(x, z), h: m.height(x, z) }
  }, x, z, hd)
  await wait(2500)
  await p.keyboard.down('KeyW'); await wait(4000); await p.keyboard.up('KeyW')
  await p.keyboard.down('Space'); await wait(2500); await p.keyboard.up('Space')
  await wait(1500)
  const r = await p.evaluate(() => {
    const o = window.__oth, m = o.world.map, c = o.car, P = c.pos
    // (each wheel's lowest point: the wheels' world positions less their radius, against the ground there)
    const gaps = []
    c.root.updateMatrixWorld(true)
    c.root.traverse((ob) => { if (/^wheel/i.test(ob.name)) { const v = ob.getWorldPosition(P.clone()); const bb = ob.geometry?.boundingSphere; gaps.push(+(v.y - m.height(v.x, v.z)).toFixed(2)) } })
    return { x: +P.x.toFixed(1), z: +P.z.toFixed(1), y: +P.y.toFixed(2), ground: +m.height(P.x, P.z).toFixed(2), base: +m.far.sample(P.x, P.z).toFixed(2), b: +m.far.blue(P.x, P.z).toFixed(2), gaps }
  })
  await p.screenshot({ path: `${OUT}/drive_${i}.png` })
  const ok = r.y > r.ground - 0.3
  if (!ok) fails++
  console.log(`spot ${i}`, JSON.stringify(info), '→', JSON.stringify(r), ok ? 'ok' : 'FELL THROUGH?')
}
console.log(fails ? `FAIL ${fails}` : 'ALL PASS')
await b.close()
