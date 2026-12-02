// THE KESTREL IN THE GAME (Plane.ts — docs/PLANE.md): out of the car by the plane, in at its door, the engine, the
// take-off from Stillwater Field (flaps 20°, full power, eased back), the climb, a turn held hands-off, first and third
// person, a landing on the strip and the roll-out on the brakes, out again; then a crash (a dive into the ground: it
// goes up, the pilot thrown clear) and R (a new plane on the nearest strip). Prints what it saw; shots to OUT.
//   node scripts/harness/planetest.mjs [OUT=dir] [URL=http://localhost:5200]
import puppeteer from 'puppeteer-core'
const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')))
const OUT = arg.OUT ?? '/tmp/planetest', BASE = arg.URL ?? 'http://localhost:5200'
import fs from 'node:fs'
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('pageerror', e.message) })
p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 200)) })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`${BASE}/?x=5150&z=-1665&hour=11&weather=clear&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(4000)
const st = () => p.evaluate(() => { const o = window.__oth, s = o.plane.sim; return { flying: o.flying, onFoot: o.onFoot, kt: +(s.airspeed / 0.514444).toFixed(1), agl: +(s.p.y - o.world.map.height(s.p.x, s.p.z)).toFixed(1), vs: +s.v.y.toFixed(2), pitch: +(s.pitchAngle * 57.3).toFixed(1), bank: +(s.bank * 57.3).toFixed(1), hdg: +(s.heading * 57.3).toFixed(1), thr: +s.ctl.throttle.toFixed(2), flaps: s.flapDeg.toFixed(0), ground: s.onGround.map(Number).join(''), gear: s.gear.join('/'), prop: s.propBent, wreck: s.wrecked, eng: s.engine, rpm: Math.round(s.rpm), x: +s.p.x.toFixed(0), z: +s.p.z.toFixed(0) } })
const shot = async (n) => { await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('  shot', n) }
const key = async (code, ms) => { await p.keyboard.down(code); await wait(ms); await p.keyboard.up(code) }
console.log('start', await st())
// out of the car, in the plane (by its door)
await p.evaluate(() => window.__oth.foot())
await wait(1500)
for (let t = 0; t < 40 && (await p.evaluate(() => window.__oth.cut)); t++) await wait(250)
console.log('on foot', await p.evaluate(() => window.__oth.onFoot))
// UP THE STEP (fight.py SET=plane): stood 3 m off its door, F — walked there, the clip, seated
await p.evaluate(() => { const o = window.__oth, d = o.plane.doorOutside(), h = o.plane.heading; o.hero.appear(d.x - Math.cos(h) * 1.5, d.z + Math.sin(h) * 1.5, h + Math.PI / 2, undefined, d.y + 2); o.footCam() })
await wait(800)
await key('KeyF', 60)
console.log('F by the door: a cut', await p.evaluate(() => window.__oth.cut))
await wait(1400); await shot('00a_enter_door')
await wait(1100); await shot('00b_enter_step')
await wait(900); await shot('00c_enter_seat')
for (let t = 0; t < 20 && !(await p.evaluate(() => window.__oth.flying)); t++) await wait(250)
await wait(600)
console.log('boarded', JSON.stringify(await st()), 'fuel', await p.evaluate(() => window.__oth.plane.sim.fuelTotal.toFixed(1)))
await shot('01_tpp_ground')
await key('KeyV', 60); await wait(1200); await shot('02_fpp_ground'); await key('KeyV', 60); await wait(600)
// take-off: two notches of flaps, full power
await key('KeyG', 60); await wait(150); await key('KeyG', 60)
await p.keyboard.down('KeyW'); await wait(2000); await p.keyboard.up('KeyW')
let pulled = false, off = -1
for (let t = 0; t < 40; t++) {
  await wait(500)
  const s = await st()
  if (t % 2 === 0) console.log('roll', t / 2, 's', s)
  if (!pulled && s.kt > 50) { pulled = true; await p.keyboard.down('ArrowDown') }
  if (pulled && s.agl > 6) { await p.keyboard.up('ArrowDown'); if (off < 0) off = t / 2 }
  if (t === 10) await shot('03_takeoff_roll')
  if (s.agl > 25) break
}
await p.keyboard.up('ArrowDown')
await shot('04_lifted_off')
// climb at 70–75 kt: flaps up, a little back pressure, then hands off
await key('KeyB', 60); await wait(100); await key('KeyB', 60)
await key('ArrowDown', 500)
for (let t = 0; t < 10; t++) { await wait(1000); const s = await st(); if (t % 3 === 0) console.log('climb', s) }
await shot('05_climb_tpp')
await key('KeyV', 60); await wait(1500); await shot('06_climb_fpp'); await key('KeyV', 60)
// a turn: right roll 0.8 s, then hands off — the bank held, level
await key('KeyD', 800)
await wait(1500)
const b0 = await st()
await wait(6000)
const b1 = await st()
console.log('turn: bank', b0.bank, '→', b1.bank, 'agl', b0.agl, '→', b1.agl, 'hdg', b0.hdg, '→', b1.hdg)
await shot('07_turn')
await key('KeyA', 800); await wait(3000)
console.log('level again', await st())
// THE LANDING: set on final for Stillwater Field (the strip's line, 1.2 km out, 70 m up, 65 kt, flaps 40, power back)
await p.evaluate(() => {
  const o = window.__oth, pl = o.plane, s = pl.sim
  const strip = { x: 5356, z: -1564, heading: 70, length: 520 }
  const a = strip.heading * Math.PI / 180, ux = Math.sin(a), uz = Math.cos(a)
  // (one-way: landed toward the blocked west end — from the east, the clear approach)
  const u0 = strip.length / 2 + 900
  const x = strip.x + ux * u0, z = strip.z + uz * u0
  const yaw = a, g = o.world.map.height(strip.x + ux * (strip.length / 2 - 60), strip.z + uz * (strip.length / 2 - 60))
  const v = 65 * 0.514444, gam = Math.atan2(70 - 1, 960)
  s.p.x = x; s.p.y = Math.max(g + 70, o.world.map.height(x, z) + 40); s.p.z = z
  s.v.x = -ux * v * Math.cos(gam); s.v.y = -v * Math.sin(gam); s.v.z = -uz * v * Math.cos(gam)
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), pt = 2 * Math.PI / 180
  s.q = { x: cy * Math.sin(pt / 2), y: sy * Math.cos(pt / 2), z: -sy * Math.sin(pt / 2), w: cy * Math.cos(pt / 2) }
  s.w.x = s.w.y = s.w.z = 0
  s.ctl.flaps = 3; s.flapDeg = 40; s.ctl.throttle = 0.25
  s.jumped()
  window.__landing = { ux, uz, x0: strip.x, z0: strip.z, L: strip.length }
})
// fly it down — a test pilot on the plane's own controls each step (Plane.pilot): the 3.5° glide path to a point 60 m
// in from the threshold (its height over THAT point, not the ground under — a valley lies under the approach), 62 kt
// on the power, the centre line by the bank; the flare from 5 m; on the ground: the stick back, the brakes, the line
await p.evaluate(() => {
  const L = window.__landing, o = window.__oth, sm = o.plane.sim, map = o.world.map
  const tdU = L.L / 2 - 60, tdX = L.x0 + L.ux * tdU, tdZ = L.z0 + L.uz * tdU, elev = map.height(tdX, tdZ)
  let down = 0
  window.__ap = { phase: 'final' }
  o.plane.pilot = (s, dt) => {
    const c = s.ctl, kt = s.airspeed / 0.514444
    const dx = s.p.x - L.x0, dz = s.p.z - L.z0, u = dx * L.ux + dz * L.uz, v = dx * L.uz - dz * L.ux
    const d = u - tdU, h = s.p.y - 1.3 - elev; window.__ap.d = d; window.__ap.h = h
    const sp = Math.hypot(s.v.x, s.v.y, s.v.z), gam = Math.asin(s.v.y / Math.max(1, sp))
    // the line: the heading's error (flying −u) and the offset; the bank asked for, the roll to it
    const trk = Math.atan2(-(s.v.x * L.uz - s.v.z * L.ux), -(s.v.x * L.ux + s.v.z * L.uz))
    if (s.grounded) down += dt
    if (down > 0.3) {
      window.__ap.phase = 'rollout'
      c.pitch = kt > 42 ? 0.15 : 1; c.roll = 0; c.throttle = 0; c.brake = s.airspeed > 3 ? 1 : 0
      c.yaw = Math.max(-1, Math.min(1, (-v * 0.15 - trk * 3)))
      return
    }
    const bankWant = Math.max(-0.3, Math.min(0.3, -(v * 0.01 + trk * 1.2) * -1))
    c.roll = Math.max(-1, Math.min(1, (bankWant - s.bank) * 2.5))
    let gWant = -3.5 * Math.PI / 180 + (Math.max(0, d) * Math.tan(3.5 * Math.PI / 180) - h) * -0.0 + (d * Math.tan(3.5 * Math.PI / 180) - h) * 0.004
    if (h < 6) { window.__ap.phase = 'flare'; gWant = -3.5 * Math.PI / 180 * Math.max(0, (h - 0.6) / 5.4) }
    c.pitch = Math.max(-0.6, Math.min(0.6, (gWant - gam) * 4 - s.w.x * 0.3))
    c.throttle = h < 6 ? 0 : Math.max(0, Math.min(0.7, 0.25 + (62 - kt) * 0.06))
  }
})
let td = null, flareShot = false
for (let t = 0; t < 140; t++) {
  await wait(250)
  const s = await st()
  const ph = await p.evaluate(() => window.__ap.phase)
  if (t % 6 === 0) console.log(ph, s)
  if (t === 16) { await shot('08_final'); console.log('the guide', await p.evaluate(() => { const g = window.__oth.plane.guide(); return g && { name: g.name, dist: Math.round(g.dist), along: Math.round(g.along), h: +g.h.toFixed(1), glide: +g.glide.toFixed(2), side: +g.side.toFixed(2), harness: [Math.round(window.__ap.d), +window.__ap.h.toFixed(1)], fuel: +window.__oth.plane.sim.fuelTotal.toFixed(2) } })) }
  if (ph === 'flare' && !td && !flareShot) { flareShot = true; await shot('08b_flare') }
  if (!td && s.ground.includes('1')) { td = s; console.log('TOUCHDOWN', s) }
  if (td && s.kt < 6) break
}
await shot('09_rollout')
for (let t = 0; t < 30; t++) { await wait(500); const s = await st(); if (s.kt < 5.5) break }
await p.evaluate(() => { window.__oth.plane.pilot = null })
await p.keyboard.down('Space'); await wait(1500); await p.keyboard.up('Space')
const stop = await st()
const onStrip = await p.evaluate(() => { const L = window.__landing, s = window.__oth.plane.sim, dx = s.p.x - L.x0, dz = s.p.z - L.z0; return { u: +(dx * L.ux + dz * L.uz).toFixed(0), v: +(dx * L.uz - dz * L.ux).toFixed(1) } })
console.log('stopped', stop, 'on the strip at', onStrip)
await shot('10_stopped')
console.log('fuel after the flight', await p.evaluate(() => window.__oth.plane.sim.fuelTotal.toFixed(2)))
await key('KeyF', 60); await wait(900); await shot('10a_exit_door')
await wait(900); await shot('10b_exit_step')
for (let t = 0; t < 20 && (await p.evaluate(() => window.__oth.cut)); t++) await wait(250)
await wait(500)
console.log('out', await p.evaluate(() => ({ onFoot: window.__oth.onFoot, flying: window.__oth.flying, door: window.__oth.plane.doorTo })))
await shot('11_out')
// THE CRASH: in again, put 60 m up diving at 50 m/s into the field
await p.evaluate(() => { window.__oth.plane.reset(); window.__oth.boardPlane() })
await wait(800)
await p.evaluate(() => {
  const s = window.__oth.plane.sim
  s.aids = 'off' // (the FULL aids pull out of a dive: they'd save it)
  s.p.y += 60; s.v.x = 0; s.v.y = -30; s.v.z = 0
  const f = { x: -Math.sin(s.heading), z: -Math.cos(s.heading) }
  s.v.x = f.x * 40; s.v.z = f.z * 40
  const yaw = s.heading, pt = -35 * Math.PI / 180, cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2)
  s.q = { x: cy * Math.sin(pt / 2), y: sy * Math.cos(pt / 2), z: -sy * Math.sin(pt / 2), w: cy * Math.cos(pt / 2) }
  s.airborne = 2; s.wheelAir.fill(2); s.jumped()
})
for (let t = 0; t < 20; t++) { await wait(200); const s = await st(); if (s.wreck) { console.log('crashed', s); break } }
await wait(700)
await shot('12_crash')
await wait(1500)
console.log('after the crash', await p.evaluate(() => ({ onFoot: window.__oth.onFoot, flying: window.__oth.flying })), await st())
await shot('13_after')
// R: back in, a new plane on the nearest strip
await p.evaluate(() => { window.__oth.plane.reset(); window.__oth.boardPlane(); window.__oth.plane.sim.aids = 'full' })
await wait(1500)
console.log('reset', await st())
await shot('14_reset')
const fps = await p.evaluate(async () => { let n = 0; const t0 = performance.now(); await new Promise((r) => { const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r() }; requestAnimationFrame(f) }); return n / 3 })
console.log('fps (headless)', fps.toFixed(0), 'errors', errs.length)
await b.close()
