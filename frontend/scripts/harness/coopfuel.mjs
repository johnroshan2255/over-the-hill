// coopfuel.mjs [outDir] — PETROL GIVEN IN CO-OP (2026-12-12 — docs/PLAN_fuel_chute.md §5.4, as the repair kit's): two
// players; Ravi's tank nearly empty, his car stopped; Asha out on foot by it with two cans. The button over his car
// says "Petrol for Ravi"; she presses R: one of HER cans poured — his tank a quarter more on HIS screen, the toast
// there; her cans one fewer; nobody else's tank touched. Then from 40 m off: no button. Needs the server (cd backend &&
// cargo run --release) and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopfuel'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}${d ? `  (${d})` : ''}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = [], errs = []
const direct = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0&events=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  return p
}
try {
  const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
  const W = await api('POST', '/v1/worlds', { name: 'Fuel test', visibility: 'invite' }, asha.token)
  await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
  const A = await direct(asha, W.id, 'Asha'), R = await direct(ravi, W.id, 'Ravi')
  const sidR = await R.evaluate(() => window.__oth.coop.session.me.sid)
  // (both cars by the bays on the lake's grass, side by side 5 m apart: Asha gets out beside Ravi's)
  const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)], RR = [-F[1], F[0]]
  for (const [P, k] of [[A, 36], [R, 41]]) {
    const b = { x: CAR.x + F[0] * k + RR[0] * 8, z: CAR.z + F[1] * k + RR[1] * 8, h: CAR.h + Math.PI / 2 }
    await P.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.sim.place(b.x, o.height(b.x, b.z) + 0.6, b.z, b.h) }, b)
  }
  await sleep(6000)
  await R.evaluate(() => { window.__oth.fuel.level = 0.05 })
  await A.evaluate(() => { window.__oth.fuel.cans = 2; window.__oth.fuel.level = 0.6 })
  // Asha out, set 3 m off Ravi's car, facing it
  await A.evaluate(() => window.__oth.foot()); await A.waitForFunction(() => window.__oth.onFoot, { timeout: 20000 })
  // (the clip out and the turn after it — the get-out's cut — over)
  const t0 = Date.now()
  await A.waitForFunction(() => !window.__oth.fuel.gate.cut, { timeout: 20000, polling: 100 })
  console.log(`  out of her car: ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  // (turned to Ravi's car, the camera behind her: what a player does)
  await A.evaluate((sid) => { const o = window.__oth, r = o.coop.remotes.avatars.get(sid).car.root.position, h = o.hero; h.heading = Math.atan2(-(r.x - h.pos.x), -(r.z - h.pos.z)); o.footCam() }, sidR)
  const at = async (d) => A.evaluate((sid, d) => {
    const o = window.__oth, a = o.coop.remotes.avatars.get(sid), r = a.car.root
    const x = r.position.x + d, z = r.position.z + d * 0.3
    o.hero.appear(x, z, Math.atan2(-(r.position.x - x), -(r.position.z - z))); o.footCam()
    return { x, z }
  }, sidR, d).then(async (r) => {
    // (the foot camera after a jump: a step taken, it catches up — then put behind him again)
    await sleep(400); await A.keyboard.down('KeyS'); await sleep(250); await A.keyboard.up('KeyS'); await sleep(600)
    await A.evaluate(() => window.__oth.footCam())
    return r
  })
  await sleep(2500)
  console.log('  Asha from Ravi\'s car:', await A.evaluate((sid) => { const o = window.__oth, r = o.coop.remotes.avatars.get(sid).car.root.position; return Math.hypot(r.x - o.hero.pos.x, r.z - o.hero.pos.z).toFixed(1) + ' m' }, sidR))
  const btn = await A.evaluate(() => window.__oth.fuel.btn)
  if (!btn) console.log('  (gate)', JSON.stringify(await A.evaluate(() => window.__oth.fuel.gate)))
  if (!btn) console.log('  (debug)', JSON.stringify(await A.evaluate((sid) => { const o = window.__oth, cam = o.camera.position, h = o.hero.pos, cars = [...o.coop.remotes.cars()].map((c) => ({ sid: c.sid, d: Math.hypot(c.pos.x - h.x, c.pos.z - h.z).toFixed(1) })); return { cam: [cam.x, cam.y, cam.z].map((v) => v.toFixed(1)), hero: [h.x, h.z].map((v) => v.toFixed(1)), cars, onFoot: o.onFoot, cans: o.fuel.cans } }, sidR)))
  check(/Petrol for Ravi/.test(btn ?? ''), 'by Ravi\'s car with a can: the button over it', btn ?? 'none')
  await A.screenshot({ path: `${dir}/button.png` })
  const r0 = await R.evaluate(() => window.__oth.fuel.level)
  await A.keyboard.press('KeyR')
  await sleep(3500)
  const r1 = await R.evaluate(() => window.__oth.fuel.level), a1 = await A.evaluate(() => ({ cans: window.__oth.fuel.cans, level: window.__oth.fuel.level }))
  check(Math.abs(r1 - r0 - 0.25) < 0.01, 'Ravi\'s tank a quarter more — on his screen', `${r0.toFixed(3)} → ${r1.toFixed(3)}`)
  check(a1.cans === 1, 'Asha\'s cans one fewer', String(a1.cans))
  check(Math.abs(a1.level - 0.6) < 0.01, 'Asha\'s own tank untouched (on foot: nothing burnt)', a1.level.toFixed(3))
  const toast = await R.evaluate(() => document.querySelector('.oth-toast')?.textContent ?? '')
  check(/Asha gave you petrol/.test(toast), 'Ravi told who gave it', toast)
  await R.screenshot({ path: `${dir}/given.png` })
  // from 40 m: no button
  await at(40)
  await sleep(2000)
  check(!/Petrol/.test((await A.evaluate(() => window.__oth.fuel.btn)) ?? ''), '40 m off: no button')
  // no cans: no button
  await at(3.2)
  await A.evaluate(() => { window.__oth.fuel.cans = 0 })
  await sleep(1500)
  check(!/Petrol/.test((await A.evaluate(() => window.__oth.fuel.btn)) ?? ''), 'no can carried: no button')
} catch (e) { console.log('ERROR', e.message); ok = false }
check(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '))
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
for (const b of browsers) await b.close()
process.exit(ok ? 0 : 1)
