// THE KESTREL'S REST (docs/PLANE.md — 2026-12-02): its LIGHTS at night (the nav lights, the beacon, the landing light and
// its pool on the ground), RAIN on its windscreen (beads parked, runs pushed up it in the air), FUEL (burnt, refilled in
// a strip's yard), REPAIRS (priced, mended in the yard), a DITCHING (it floats, then sinks; F: swum ashore), the MAP's
// track. Prints what it saw; shots to OUT.
//   node scripts/harness/planeextras.mjs [OUT=dir] [URL=http://localhost:5200] [ONLY=night,rain,yard,ditch,map]
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')))
const OUT = arg.OUT ?? '/tmp/planeextras', BASE = arg.URL ?? 'http://localhost:5200'
const ONLY = arg.ONLY ? arg.ONLY.split(',') : null, on = (k) => !ONLY || ONLY.includes(k)
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let errs = 0
async function open(q) {
  const p = await b.newPage()
  p.on('pageerror', (e) => { errs++; console.log('pageerror', e.message) })
  p.on('console', (m) => { if (m.type() === 'error' && !/AudioContext/.test(m.text())) console.log('console', m.text().slice(0, 200)) })
  await p.goto(`${BASE}/?x=5150&z=-1665&sound=0&tour=0&tips=0&save=0&${q}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
  await wait(3000)
  await p.evaluate(() => window.__oth.boardPlane())
  await wait(1500)
  return p
}
const shot = async (p, n) => { await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('  shot', n) }
const key = async (p, code, ms = 60) => { await p.keyboard.down(code); await wait(ms); await p.keyboard.up(code) }
// (put it in the air: h m over the ground, at kt, level, on its heading — the controls held so)
const air = (p, h, kt) => p.evaluate((h, kt) => {
  const o = window.__oth, s = o.plane.sim, map = o.world.map
  const yaw = s.heading, v = kt * 0.514444, cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), pt = 3 * Math.PI / 180
  s.p.y = map.height(s.p.x, s.p.z) + h
  s.v.x = -Math.sin(yaw) * v; s.v.y = 0; s.v.z = -Math.cos(yaw) * v
  s.q = { x: cy * Math.sin(pt / 2), y: sy * Math.cos(pt / 2), z: -sy * Math.sin(pt / 2), w: cy * Math.cos(pt / 2) }
  s.w.x = s.w.y = s.w.z = 0; s.ctl.throttle = 0.65; s.ctl.flaps = 0; s.flapDeg = 0; s.engine = true; s.rpm = 2300
  s.airborne = 2; s.wheelAir.fill(2); s.jumped()
}, h, kt)

if (on('night')) {
  const p = await open('hour=22&weather=clear')
  await wait(1500)
  console.log('NIGHT, parked, engine on:', await p.evaluate(() => { const pl = window.__oth.plane; return { lamps: +window.__oth.plane['hooks'].lamps().toFixed(2), landing: pl.landingOn, mode: pl.lightMode, eng: pl.sim.engine } }))
  await shot(p, 'night_parked')
  // low over the strip on the landing light (its pool on the grass ahead), then up
  await air(p, 18, 68); await wait(1200)
  await shot(p, 'night_low')
  await air(p, 120, 85); await wait(2500)
  console.log('NIGHT, 120 m up:', await p.evaluate(() => ({ landing: window.__oth.plane.landingOn })))
  await shot(p, 'night_air')
  await key(p, 'KeyL'); await wait(300)
  console.log('L: lights', await p.evaluate(() => window.__oth.plane.lightMode))
  await key(p, 'KeyL'); await wait(300); await key(p, 'KeyL'); await wait(300)
  await p.close()
}
if (on('rain')) {
  const p = await open('hour=11&weather=rain')
  await wait(6000)
  await key(p, 'KeyV'); await wait(1500)
  console.log('RAIN, parked, first person:', await p.evaluate(() => { const r = window.__oth.plane.rain.uniforms; return { wet: +(r.uDropW?.value ?? r.uWet?.value ?? 0).toString().slice(0, 5) } }))
  await shot(p, 'rain_fpp_parked')
  await air(p, 300, 95); await wait(5000)
  await shot(p, 'rain_fpp_air')
  console.log('RAIN in the air:', await p.evaluate(() => { const s = window.__oth.plane.sim; return { rain: +s.rain.toFixed(2), humid: +s.humid.toFixed(2), ice: +s.carbIce.toFixed(3), wind: [+s.env.wind.x.toFixed(1), +s.env.wind.y.toFixed(2), +s.env.wind.z.toFixed(1)] } }))
  await p.close()
}
if (on('yard')) {
  const p = await open('hour=11&weather=clear')
  // half-empty tanks, a bent leg and a bent prop; then stood in the nearest strip's yard
  await p.evaluate(() => { const s = window.__oth.plane.sim; s.fuel[0] = 9; s.fuel[1] = 7; s.gear[0] = 'bent'; s.propBent = true })
  console.log('YARD: damage', await p.evaluate(() => ({ bits: window.__oth.plane.damageBits, cost: window.__oth.plane.repairCost() })))
  await p.evaluate(() => {
    const o = window.__oth, pl = o.plane, s = pl.sim, y = pl.nearestYard()
    s.p.x = y.x; s.p.z = y.z; s.p.y = o.world.map.height(y.x, y.z) + 1.4; s.v.x = s.v.y = s.v.z = 0; s.jumped()
  })
  await wait(4000)
  const y0 = await p.evaluate(() => ({ yard: window.__oth.plane.yard?.name ?? null, fuel: +window.__oth.plane.sim.fuelTotal.toFixed(1) }))
  await wait(6000)
  console.log('YARD: in', y0.yard, 'fuel', y0.fuel, '→', await p.evaluate(() => +window.__oth.plane.sim.fuelTotal.toFixed(1)))
  await shot(p, 'yard')
  await p.evaluate(() => window.__oth.plane.repair())
  console.log('YARD: repaired', await p.evaluate(() => ({ bits: window.__oth.plane.damageBits, cost: window.__oth.plane.repairCost(), prop: window.__oth.plane.sim.propBent })))
  await p.close()
}
if (on('ditch')) {
  const p = await open('hour=11&weather=clear')
  // the nearest deep water to the field: set down on it at 25 kt
  const at = await p.evaluate(() => {
    const o = window.__oth, map = o.world.map, s = o.plane.sim
    for (let r = 100; r < 6000; r += 50) for (let a = 0; a < 48; a++) {
      const x = s.p.x + Math.cos(a / 48 * 6.283) * r, z = s.p.z + Math.sin(a / 48 * 6.283) * r, wl = map.waterAt(x, z)
      if (wl !== null && wl > map.height(x, z) + 3 && [[30, 0], [-30, 0], [0, 30], [0, -30]].every(([dx, dz]) => { const w = map.waterAt(x + dx, z + dz); return w !== null && w > map.height(x + dx, z + dz) + 1 })) return { x, z, wl }
    }
    return null
  })
  console.log('DITCH at', at)
  if (at) {
    await p.evaluate((at) => {
      const s = window.__oth.plane.sim, yaw = s.heading, v = 25 * 0.514444
      s.p.x = at.x; s.p.z = at.z; s.p.y = at.wl + 2.2; s.v.x = -Math.sin(yaw) * v; s.v.y = -1; s.v.z = -Math.cos(yaw) * v
      s.airborne = 2; s.wheelAir.fill(2); s.engine = false; s.jumped()
    }, at)
    for (let t = 0; t < 32; t++) {
      await wait(1000)
      const s = await p.evaluate(() => { const s = window.__oth.plane.sim, m = window.__oth.world.map; return { water: s.inWater, t: +s.waterT.toFixed(1), depth: +((m.waterAt(s.p.x, s.p.z) ?? 0) - s.p.y).toFixed(2), spd: +s.speed.toFixed(1) } })
      if (t % 4 === 0) console.log('  afloat', s)
      if (t === 6) await shot(p, 'ditch_afloat')
      if (t === 28) await shot(p, 'ditch_sunk')
    }
    await key(p, 'KeyF'); await wait(1500)
    console.log('DITCH: F —', await p.evaluate(() => { const o = window.__oth, m = o.world.map, h = o.hero.pos, wl = m.waterAt(h.x, h.z); return { onFoot: o.onFoot, dry: wl === null || wl < m.height(h.x, h.z) + 0.2, fromPlane: Math.round(Math.hypot(h.x - o.plane.pos.x, h.z - o.plane.pos.z)) } }))
    await shot(p, 'ditch_ashore')
  }
  await p.close()
}
if (on('map')) {
  const p = await open('hour=11&weather=clear')
  await air(p, 250, 95)
  await key(p, 'KeyD', 700); await wait(9000); await key(p, 'KeyA', 700); await wait(6000)
  console.log('MAP: track points', await p.evaluate(() => window.__oth.plane.track.length / 2))
  await key(p, 'Tab'); await wait(1500)
  await shot(p, 'map_track')
  await p.close()
}
console.log('errors', errs)
await b.close()
