// brakecheck.mjs — THE BRAKES IN PLAY (2026-12-14 — the user: "when click brake it's not working properly, the car goes a
// lot forward then it brakes"): the car put on a straight bit of road, W held to SPEED (km/h on the dial), then S held
// (KEY=touch: the phone's BRAKE pad instead); every 50 ms the dial, the pedal, the drivetrain's brake / gas / selector;
// the distance and time to a stand, against the car's own v²/2a. env: CAR (offroader), SPEED (80), KEY (S | touch | both — W kept held)
import puppeteer from 'puppeteer-core'
const CAR = process.env.CAR || 'offroader', SPEED = +(process.env.SPEED || 80), KEY = process.env.KEY || 'S'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&dpr=fixed&time=0&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0&solorace=0&car=${CAR}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 240000, polling: 500 })
// (the longest straight, level run of road near the start: 160 m with its heading)
const spot = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, P = o.car.pos
  let best = null
  for (const L of m.meta.trails.lines) for (let i = 0; i + 1 < L.length; i++) {
    const [x, z] = L[i]; if (Math.hypot(x - P.x, z - P.z) > 3000) continue
    let j = i + 1, run = 0
    const h0 = Math.atan2(L[i + 1][0] - x, L[i + 1][1] - z)
    while (j < L.length) { const h = Math.atan2(L[j][0] - L[j - 1][0], L[j][1] - L[j - 1][1]); let d = h - h0; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > 0.08 || Math.abs(m.height(L[j][0], L[j][1]) - m.height(x, z)) > 4) break; run = Math.hypot(L[j][0] - x, L[j][1] - z); j++ }
    if (!best || run > best.run) best = { x, z, run, dx: Math.sin(h0), dz: Math.cos(h0) }
  }
  return best
})
console.log(`  a straight of ${spot.run.toFixed(0)} m at (${spot.x.toFixed(0)}, ${spot.z.toFixed(0)})`)
await p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, Math.atan2(-s.dx, -s.dz)) }, spot)
await sleep(2500)
const st = () => p.evaluate(() => { const o = window.__oth, s = o.car.sim, D = s.drivetrain, t = s.body.translation(); return { v: s.speed, x: t.x, z: t.z, dial: +(document.querySelector('#drive .oth-kmh, #drive b')?.textContent ?? NaN), thr: s.controls.throttle, br: D?.brake ?? -1, gas: D?.gas ?? -1, sel: D ? D.selector : '?', gb: s.govBrake ?? 0, lim: s.speedLimit } })
await p.keyboard.down('KeyW')
const t0 = Date.now()
let s0 = await st()
while (Date.now() - t0 < 20000) { s0 = await st(); if (s0.v * 3.6 * 1.6 >= SPEED || s0.v * 3.6 >= SPEED / 1.6) break; await sleep(50) }
if (KEY !== 'both') await p.keyboard.up('KeyW') // (KEY=both: the gas KEPT held as the brake goes down — a phone's thumbs)
console.log(`  up to ${(s0.v * 3.6).toFixed(0)} km/h real (dial ×1.6 ≈ ${(s0.v * 3.6 * 1.6).toFixed(0)}; the limiter ${(s0.lim * 3.6).toFixed(0)} real) in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
const touch = KEY === 'touch'
if (touch) await p.evaluate(() => { window.__oth.car.touch.brake = 1 }); else await p.keyboard.down('KeyS')
const tb = Date.now(), rows = []
let s = s0, stopAt = null
while (Date.now() - tb < 12000) {
  s = await st()
  rows.push(`${((Date.now() - tb) / 1000).toFixed(2)}s ${(s.v * 3.6).toFixed(1)}km/h thr${s.thr.toFixed(2)} brake${s.br.toFixed(2)} gas${s.gas.toFixed(2)} ${s.sel} gov${s.gb.toFixed(2)} ${Math.hypot(s.x - s0.x, s.z - s0.z).toFixed(1)}m`)
  if (Math.abs(s.v) < 0.3 && !stopAt) { stopAt = { t: (Date.now() - tb) / 1000, d: Math.hypot(s.x - s0.x, s.z - s0.z) }; break }
  await sleep(50)
}
if (touch) await p.evaluate(() => { window.__oth.car.touch.brake = 0 }); else await p.keyboard.up('KeyS'); if (KEY === 'both') await p.keyboard.up('KeyW')
console.log(rows.filter((_, i) => i % 3 === 0 || i === rows.length - 1).map((r) => '    ' + r).join('\n'))
const ideal = (s0.v * s0.v) / (2 * 0.8 * 9.81)
console.log(stopAt ? `  STOPPED from ${(s0.v * 3.6).toFixed(0)} km/h real in ${stopAt.d.toFixed(1)} m, ${stopAt.t.toFixed(2)} s (0.8 g would be ${ideal.toFixed(1)} m)` : '  NOT stopped in 12 s')
console.log(errs.length ? 'errors: ' + errs.slice(0, 3).join(' | ') : 'no errors')
await b.close()
