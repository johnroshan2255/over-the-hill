// compwinch.mjs [outDir] — THE WINCH ON THE COMPANION'S CAR (2026-12-10 — the user: "check why the winch won't work on
// the companion's car": the winch's cars were co-op players' only — Winch.gather read the session's remotes; his car
// is the companion's own, run here). Solo, the companion a friend; on open flat ground, your car with his car parked
// 11 m ahead, facing you, empty — HE RIDES WITH YOU (left alone, he'd take it the moment you drive off):
//   E, the pointer over his car: the circle closes on it — "<his name>'s car — front …"
//   a click: hooked on it (the line drawn)
//   E: winched in — the two come together, HIS CAR DRAGGED too (not only yours pulled to it)
//   reversing away (S): his car TOWED after yours, along the ground, upright
//   hold E: unhooked
//   node scripts/harness/compwinch.mjs <outdir>   env: PORT (5200) TIER (low)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'compwinchshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message) })
await p.goto(`http://localhost:${PORT}/?hour=12&time=0&weather=clear&sound=0&tour=0&tips=0&save=0&tier=${process.env.TIER || 'low'}&solorace=0&intro=0&dpr=fixed&companion=friend`, { waitUntil: 'load', timeout: 120000 })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.companion, { timeout: 600000, polling: 500 })
await sleep(4000)
const key = async (code, holdMs = 60) => { await p.keyboard.down(code); await sleep(holdMs); await p.keyboard.up(code) }

// open flat ground near the car: no tree within 14 m of a 40 m stretch, level, dry
const spot = await p.evaluate(() => {
  const o = window.__oth, T = o.world.trees, d = T.data, m = o.world.map, c = o.car.pos
  for (let r = 0; r < 900; r += 25) for (let a = 0; a < 12; a++) {
    const x = c.x + Math.sin(a * 0.52) * r, z = c.z + Math.cos(a * 0.52) * r
    if (m.waterAt(x, z) !== null) continue
    for (let hk = 0; hk < 4; hk++) {
      const h = hk * 1.5708, fx = -Math.sin(h), fz = -Math.cos(h)
      let flat = true
      for (let s = -20; s <= 20 && flat; s += 4) for (const q of [-4, 0, 4]) { const px = x + fx * s + fz * q, pz = z + fz * s - fx * q; if (Math.abs(m.height(px, pz) - m.height(x, z)) > 0.6 || m.waterAt(px, pz) !== null) flat = false }
      for (let i = 0; i < T.count && flat; i++) { const tx = d[i * 8], tz = d[i * 8 + 2]; if (Math.abs(tx - x) < 40 && Math.abs(tz - z) < 40) for (let s = -20; s <= 20 && flat; s += 4) if (Math.hypot(tx - (x + fx * s), tz - (z + fz * s)) < 14) flat = false }
      if (flat) return { x, z, h, fx, fz }
    }
  }
  return null
})
if (!spot) { console.log('no open ground found'); await b.close(); process.exit(1) }
console.log(`  the place: (${spot.x.toFixed(0)}, ${spot.z.toFixed(0)}), heading ${spot.h.toFixed(2)}`)
// your car; him beside it (he gets in with you); his car fetched (its model) and parked 11 m ahead, facing you
await p.evaluate((s) => {
  const o = window.__oth, c = o.companion
  o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.h)
  c.standAt(s.x + s.fz * 4, s.z - s.fx * 4, s.h)
  c.mode = 'foot'
  c.bringCar()
}, spot)
await p.waitForFunction(() => !!window.__oth.companion.car.model, { timeout: 60000, polling: 250 })
await p.evaluate((s) => {
  const o = window.__oth, c = o.companion, hx = s.x + s.fx * 11, hz = s.z + s.fz * 11
  c.carYaw = s.h + Math.PI
  c.carP.set(hx, o.world.map.height(hx, hz) + c.rideH, hz)
  c.tilt(0)
  c.carOn = true
}, spot)
const aboard = await p.waitForFunction(() => window.__oth.companion.mode === 'passenger', { timeout: 30000, polling: 250 }).then(() => true, () => false)
await sleep(1500)
const H = () => p.evaluate(() => { const c = window.__oth.companion, w = window.__oth.winch, me = window.__oth.car; return { his: [c.carP.x, c.carP.y, c.carP.z], up: 1 - 2 * (c.carQ.x ** 2 + c.carQ.z ** 2), mode: c.mode, carOn: c.carOn, me: [me.pos.x, me.pos.z], state: w.state, len: +w.len.toFixed(2), pointed: w.pointed, hooked: w.hooked, lines: w.lines.filter((l) => l.mesh.visible).length, label: document.querySelector('.oth-winch-aim span')?.textContent } })
const scr = (x, y, z) => p.evaluate((x, y, z) => { const c = window.__oth.camera, M = c.matrixWorldInverse.elements, P = c.projectionMatrix.elements
  const vx = M[0] * x + M[4] * y + M[8] * z + M[12], vy = M[1] * x + M[5] * y + M[9] * z + M[13], vz = M[2] * x + M[6] * y + M[10] * z + M[14], w = -vz
  return { x: (P[0] * vx + P[8] * vz) / w * 0.5 * innerWidth + innerWidth / 2, y: -(P[5] * vy + P[9] * vz) / w * 0.5 * innerHeight + innerHeight / 2 } }, x, y, z)
let s0 = await H()
check(aboard && s0.carOn, `he rides with you (${s0.mode}), his car parked ahead (${s0.his.map((v) => v.toFixed(1)).join(', ')}), he waits`)

// 1. E and the pointer over his car
await key('KeyE')
await sleep(500)
const at = await scr(s0.his[0], s0.his[1] + 0.6, s0.his[2])
await p.mouse.move(at.x, at.y, { steps: 6 })
await sleep(500)
let w = await H()
check(w.state === 'aim' && /car/.test(w.pointed?.what ?? '') && w.pointed.ok, `the pointer over his car: "${w.label}" (${JSON.stringify(w.pointed)})`)
await p.screenshot({ path: `${out}/1-aim.png` })
// 2. the click: hooked
await p.mouse.down(); await sleep(40); await p.mouse.up()
await sleep(900)
w = await H()
check(w.state === 'hooked' && w.hooked?.kind === 'car' && w.lines === 1, `hooked on his car (${JSON.stringify(w.hooked)}, the line ${w.len} m, drawn ${w.lines})`)
await p.screenshot({ path: `${out}/2-hooked.png` })
// 3. E: winched in — both move
const b3 = await H()
await key('KeyE')
await sleep(6000)
w = await H()
const gap0 = Math.hypot(b3.his[0] - b3.me[0], b3.his[2] - b3.me[1]), gap1 = Math.hypot(w.his[0] - w.me[0], w.his[2] - w.me[1]), hisMoved = Math.hypot(w.his[0] - b3.his[0], w.his[2] - b3.his[2])
check(gap0 - gap1 > 2 && hisMoved > 0.5, `6 s of winch: the cars ${gap0.toFixed(1)} → ${gap1.toFixed(1)} m apart, his car dragged ${hisMoved.toFixed(2)} m (the line ${w.len} m)`)
await p.screenshot({ path: `${out}/3-winched.png` })
// (the drum stopped, if it still runs)
if ((await p.evaluate(() => window.__oth.winch.reel))) await key('KeyE')
// 4. reverse away: his car towed
const b4 = await H()
await p.keyboard.down('KeyS')
await sleep(7000)
await p.keyboard.up('KeyS')
await sleep(1500)
w = await H()
const towed = Math.hypot(w.his[0] - b4.his[0], w.his[2] - b4.his[2]), mine = Math.hypot(w.me[0] - b4.me[0], w.me[1] - b4.me[1]), gap = Math.hypot(w.his[0] - w.me[0], w.his[2] - w.me[1])
const gy = await p.evaluate((x, z) => window.__oth.world.map.height(x, z), w.his[0], w.his[2])
check(mine > 6 && towed > mine * 0.6 && gap < 30, `reversing: you went ${mine.toFixed(1)} m, his car towed ${towed.toFixed(1)} m after you (now ${gap.toFixed(1)} m apart)`)
check(w.up > 0.9 && Math.abs(w.his[1] - gy) < 2, `his car on its wheels on the ground (up ${w.up.toFixed(2)}, ${(w.his[1] - gy).toFixed(2)} m over it)`)
await p.screenshot({ path: `${out}/4-towed.png` })
// 5. hold E: unhooked
await key('KeyE', 700)
await sleep(800)
check((await H()).state === 'stowed', 'hold E: unhooked')
check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
await b.close()
console.log(ok ? 'all passed' : 'FAILED')
process.exit(ok ? 0 : 1)
