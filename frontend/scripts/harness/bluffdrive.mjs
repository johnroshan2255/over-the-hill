// THE GREY BANK (src/oth/bluff.ts — 2026-12-19): does a car STOP CLEANLY against its wall? A car set on the track's far
// side, aimed square at the wall, full throttle for 7 s, at four points along it. Reports per run: how far into the
// wall's line it got (d — + into the bank; its faces stand at ~−0.4), its top speed, whether it climbed (its height over
// the ground at its start), flipped, and the physics' worst step. SHOTS=<dir>: a picture of each end.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'high'}&dpr=fixed&time=0&hour=11&weather=clear&sound=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth && window.__oth.ready && window.__oth.car.sim, { timeout: 180000, polling: 200 })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// (from bluff.ts: points on the faces' line, and 14 m out across the track)
const RUNS = [[-197.1, -1049.7, -183.1, -1049.4], [-200.0, -1069.3, -186.9, -1074.3], [-208.8, -1087.2, -196.9, -1094.6], [-198.9, -1039.9, -185.6, -1035.6]]
let bad = 0
for (const [wx, wz, x0, z0] of RUNS) {
  await p.evaluate((wx, wz, x0, z0) => {
    const o = window.__oth, car = o.car, sim = car.sim
    o.drive(true)
    o.physics.follow(x0, z0)
    sim.place(x0, o.physics.surface(x0, z0, o.height(x0, z0)) + 0.6, z0, Math.atan2(-(wx - x0), -(wz - z0)))
    car.shift(0, 0, 0)
    const bot = (window.__bd = { t: 0, vmax: 0, dmax: -99, ymax: -99, flips: 0, worst: 0 })
    if (!sim.__s0) sim.__s0 = sim.step.bind(sim)
    const step = sim.__s0, nx = (wx - x0) / Math.hypot(wx - x0, wz - z0), nz = (wz - z0) / Math.hypot(wx - x0, wz - z0), y0 = o.height(x0, z0)
    sim.step = (dt) => {
      bot.t += dt
      const t = sim.body.translation()
      let err = Math.atan2(-(wx - t.x), -(wz - t.z)) - sim.heading
      err = Math.atan2(Math.sin(err), Math.cos(err))
      sim.controls.steer = bot.t < 3 ? Math.max(-1, Math.min(1, -err * 2)) : 0
      sim.controls.throttle = 1; sim.controls.brake = false; sim.controls.handbrake = false
      const t0 = performance.now(); step(dt); bot.worst = Math.max(bot.worst, performance.now() - t0)
      bot.vmax = Math.max(bot.vmax, Math.abs(sim.speed))
      bot.dmax = Math.max(bot.dmax, (t.x - wx) * nx + (t.z - wz) * nz)
      bot.ymax = Math.max(bot.ymax, t.y - y0)
      const q = sim.body.rotation(); if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.2) bot.flips += dt
    }
  }, wx, wz, x0, z0)
  await sleep(7000)
  const r = await p.evaluate(() => { const o = window.__oth, sim = o.car.sim, r = window.__bd; sim.step = sim.__s0; sim.controls.throttle = 0; return { into: +r.dmax.toFixed(2), vmax_kmh: +(r.vmax * 3.6).toFixed(1), climbed: +r.ymax.toFixed(2), flipped: +r.flips.toFixed(1), worstStep: +r.worst.toFixed(1) } })
  // (the car's nose is ~2 m ahead of its middle: its middle stopping 1.5+ m short of the faces' line is a clean stop)
  const ok = r.into < 0.5 && r.flipped === 0
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} wall [${wx}, ${wz}]:`, JSON.stringify(r))
  if (process.env.SHOTS) {
    fs.mkdirSync(process.env.SHOTS, { recursive: true })
    await p.evaluate((x0, z0) => { const o = window.__oth, t = o.car.sim.body.translation(); const dx = t.x - x0, dz = t.z - z0, l = Math.hypot(dx, dz); const cx = t.x - dx / l * 9 + dz / l * 6, cz = t.z - dz / l * 9 - dx / l * 6; o.view(cx, cz, 4, Math.atan2(-(t.x - cx), -(t.z - cz)), -0.18) }, x0, z0)
    await sleep(2500)
    await p.screenshot({ path: `${process.env.SHOTS}/bluff_${wx}_${wz}.png` })
  }
}
console.log(bad ? `${bad} FAILED` : 'all stopped clean', errs.length ? 'ERR ' + errs.join(' | ') : '')
await b.close()
process.exit(bad ? 1 : 0)
