// HOW THE KESTREL'S WRECK COMES TO REST (FlightSim STRIPPED — 2026-12-08): crashed into Stillwater Field in eight
// attitudes (pitch, roll, forward and down speed), then how the hull lies — up's y (1 upright, −1 on its back), the nose's
// pitch — and each body point's height over the ground (the stabs and the spinner are thrown: they mustn't be what
// holds it), a shot of each. Upright: up ≥ 0.99; on its back: on its wing's top and the fin, not on its nose.
//   node scripts/harness/wreckpose.mjs      env: OUT (dir), URL (the dev server, http://localhost:5210),
//                                           CASES ('[[pitch, roll, fwd, vy], …]')
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT ?? '/tmp/wreckpose', BASE = process.env.URL ?? 'http://localhost:5210'
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`${BASE}/?at=plane&hour=11&weather=clear&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
const CASES = (process.env.CASES ? JSON.parse(process.env.CASES) : [
  [-35, 0, 22, -42], [-70, 0, 10, -50], [-80, 30, 5, -50], [-30, 120, 25, -35], [-20, 180, 30, -25], [-60, 170, 10, -45], [-45, 90, 20, -40], [-85, 0, 2, -60],
])
for (const [pitch, roll, fwd, vy] of CASES) {
  await p.evaluate(() => { window.__oth.plane.reset(); window.__oth.boardPlane() })
  await wait(1200)
  await p.evaluate((pitch, roll, fwd, vy) => {
    const s = window.__oth.plane.sim
    s.aids = 'off'
    s.p.y += 70
    const f = { x: -Math.sin(s.heading), z: -Math.cos(s.heading) }
    s.v.x = f.x * fwd; s.v.y = vy; s.v.z = f.z * fwd
    // yaw about y, then pitch about x, then roll about z (body)
    const qm = (a, b) => ({ w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w })
    const ax = (x, y, z, t) => ({ x: x * Math.sin(t / 2), y: y * Math.sin(t / 2), z: z * Math.sin(t / 2), w: Math.cos(t / 2) })
    s.q = qm(qm(ax(0, 1, 0, s.heading), ax(1, 0, 0, pitch * Math.PI / 180)), ax(0, 0, 1, roll * Math.PI / 180))
    s.airborne = 2; s.wheelAir.fill(2); s.jumped()
  }, pitch, roll, fwd, vy)
  await wait(12000)
  const r = await p.evaluate(() => {
    const o = window.__oth, s = o.plane.sim, m = o.world.map, q = s.q
    const rot = (v) => { const ix = q.w * v.x + q.y * v.z - q.z * v.y, iy = q.w * v.y + q.z * v.x - q.x * v.z, iz = q.w * v.z + q.x * v.y - q.y * v.x, iw = -q.x * v.x - q.y * v.y - q.z * v.z
      return { x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x } }
    const up = rot({ x: 0, y: 1, z: 0 }), nose = rot({ x: 0, y: 0, z: -1 })
    const P = (x, y, z) => ({ x, y: y - 1.35, z: z - 2.43 })
    const pts = { spinner: P(0, 1.37, 0), cowl: P(0, 0.88, 0.7), belly: P(0, 0.88, 2.6), aftbelly: P(0, 1.15, 5), tailcone: P(0, 1.3, 7.6), fintop: P(0, 2.8, 7.3), stabL: P(-1.7, 1.5, 7), stabR: P(1.7, 1.5, 7), rootL: P(-1.6, 2.25, 2.2), rootR: P(1.6, 2.25, 2.2), roof: P(0, 2.4, 2.4) }
    const agl = {}
    for (const [k, r] of Object.entries(pts)) { const w = rot(r); agl[k] = +(s.p.y + w.y - m.height(s.p.x + w.x, s.p.z + w.z)).toFixed(2) }
    return { wrecked: s.wrecked, upY: +up.y.toFixed(2), noseY: +nose.y.toFixed(2), pitchDeg: +(Math.asin(nose.y) * 180 / Math.PI).toFixed(0), speed: +Math.hypot(s.v.x, s.v.y, s.v.z).toFixed(2), w: +Math.hypot(s.w.x, s.w.y, s.w.z).toFixed(2), agl }
  })
  console.log(JSON.stringify({ pitch, roll, fwd, vy }), JSON.stringify(r))
  await p.evaluate(() => {
    const o = window.__oth, s = o.plane.sim, m = o.world.map, d = 11, x = s.p.x + d, z = s.p.z + d * 0.6
    const dy = m.height(x, z) + 5 - s.p.y
    o.view(x, z, 5, Math.atan2(d, d * 0.6), -Math.atan2(dy, Math.hypot(d, d * 0.6)))
  })
  await wait(500)
  await p.screenshot({ path: `${OUT}/p${pitch}_r${roll}.png` })
}
await b.close()
