// planeland.mjs — THE LANDING GUIDE'S PATHS FLOWN (2026-12-02): every way into each of the four strips that its hills
// let be landed (Airstrips.glideSlope — 3.5°, steeper over the hills, ≤ 9°), flown down that path from 1.9 km out by a
// test pilot following the guide's own numbers to a stop. Each must: hold the path, clear the land, say no PULL UP
// (FULL aids), land whole, stop on the strip. A shot of each stop into [outDir].
//   node scripts/harness/planeland.mjs [outDir]        env: PORT (5200), Q (extra switches)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'landshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${PORT}/?x=5150&z=-1665&hour=11&sound=0&tour=0&tips=0&save=0&weather=clear${process.env.Q ? "&" + process.env.Q : ""}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
await p.evaluate(() => window.__oth.boardPlane()); await wait(1500)
const ways = await p.evaluate(async () => {
  const A = await import('/src/oth/Airstrips.ts'), m = window.__oth.world.map
  return A.STRIPS.flatMap((s) => [1, -1].map((sg) => ({ i: A.STRIPS.indexOf(s), name: s.name, sg, slope: A.glideSlope(m, s, sg) })))
})
let ok = true
const check = (c, what, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!c) ok = false }
for (const w of ways) {
  if (w.slope === null) { console.log(`--    ${w.name} ${w.sg > 0 ? '+' : '−'}: not landed that way (its hills)`); continue }
  await p.evaluate(async (w) => {
    const A = await import('/src/oth/Airstrips.ts')
    const o = window.__oth, pl = o.plane, s = pl.sim, m = o.world.map, st = A.STRIPS[w.i], sg = w.sg
    s.repair(); s.engine = true; s.rpm = 1800; pl.pilot = null
    window.__said = []; window.__ev = []; window.__td = undefined; window.__roll = []; window.__minClear = 1e9; window.__maxOff = 0
    pl['hooks'].say = (t) => window.__said.push(t)
    if (!pl.__evw) { const ev = pl.event.bind(pl); pl.event = (e, ...r) => { if (e.t === 'wreck' || e.t === 'gear' || e.t === 'prop' || e.t === 'wing' || (e.t === 'hit' && e.speed > 5)) window.__ev.push(e.t); return ev(e, ...r) }; pl.__evw = 1 }
    const gam = w.slope * Math.PI / 180, a = st.heading * Math.PI / 180, ux = Math.sin(a) * sg, uz = Math.cos(a) * sg
    const [tdx, tdz] = A.touchdownOf(st, sg), elev = m.height(tdx, tdz)
    const D = 1900, v = 30, yaw = Math.atan2(-ux, -uz), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2)
    s.p.x = tdx - ux * D; s.p.z = tdz - uz * D; s.p.y = elev + 1.35 + D * Math.tan(gam)
    s.v.x = ux * v * Math.cos(gam); s.v.y = -v * Math.sin(gam); s.v.z = uz * v * Math.cos(gam)
    s.q = { x: 0, y: sy, z: 0, w: cy }; s.w.x = s.w.y = s.w.z = 0
    s.ctl.flaps = 3; s.flapDeg = 40; s.ctl.throttle = 0.1; s.ctl.brake = 0; s.airborne = 2; s.wheelAir.fill(2); s.jumped()
    pl.pilot = (q) => {
      const c = q.ctl, kt = q.airspeed / 0.514444, rx = tdx - q.p.x, rz = tdz - q.p.z, along = rx * ux + rz * uz, across = -rx * uz + rz * ux
      const h = q.p.y - 1.35 - elev, sp = Math.hypot(q.v.x, q.v.y, q.v.z), g = Math.asin(q.v.y / Math.max(1, sp))
      const trk = Math.atan2(q.v.x * uz - q.v.z * ux, q.v.x * ux + q.v.z * uz)
      c.roll = Math.max(-1, Math.min(1, (Math.max(-0.35, Math.min(0.35, across * 0.004 - trk * 1.2)) - q.bank) * 2.5))
      // (on the ground: the tailwheel by the pedals alone — FULL aids steer by the yoke too, so it is held level)
      c.yaw = q.grounded ? Math.max(-1, Math.min(1, trk * 3 + across * 0.05)) : 0
      if (q.grounded) c.roll = 0
      let gW = -gam + (Math.max(0, along) * Math.tan(gam) - h) * 0.006
      if (h < 5) gW = -0.06 * Math.max(0, (h - 0.5) / 4.5)
      c.pitch = Math.max(-0.6, Math.min(0.6, (gW - g) * 4 - q.w.x * 0.3))
      c.throttle = h < 5 ? 0 : Math.max(0, Math.min(0.8, 0.15 + (55 - kt) * 0.05))
      if (q.grounded) { c.throttle = 0; c.brake = kt < 45 ? 1 : 0.3; c.pitch = 1 }
      if (q.grounded && window.__td === undefined) window.__td = [Math.round(along), +across.toFixed(1), +(trk * 57.3).toFixed(1), Math.round(kt)]
      if (window.__roll && q.grounded) window.__roll.push([Math.round(along), +across.toFixed(1), +(trk * 57.3).toFixed(1), Math.round(kt), +c.yaw.toFixed(2), +c.roll.toFixed(2)])
      if (!q.grounded && along > 400) { window.__minClear = Math.min(window.__minClear, q.p.y - 1.35 - m.height(q.p.x, q.p.z)); window.__maxOff = Math.max(window.__maxOff, Math.abs(h - along * Math.tan(gam))) }
    }
  }, w)
  let r
  for (let i = 0; i < 60; i++) { await wait(2000); r = await p.evaluate(() => { const s = window.__oth.plane.sim; return { gr: s.grounded, kt: s.speed / 0.5144, wreck: s.wrecked } }); if (i === 8) await p.screenshot({ path: `${out}/${w.name.replace(/\W+/g, '_')}_${w.sg > 0 ? 'p' : 'm'}_final.png` }); if (r.wreck || (r.gr && r.kt < 1.5)) break }
  const res = await p.evaluate(async (w) => {
    const A = await import('/src/oth/Airstrips.ts'), o = window.__oth, s = o.plane.sim, st = A.STRIPS[w.i], f = A.stripFrame(st)
    const dx = s.p.x - st.x, dz = s.p.z - st.z, u = dx * f.ux + dz * f.uz, v = dx * f.vx + dz * f.vz
    return { td: window.__td, roll: window.__roll.filter((_, i) => i % 40 === 0).slice(0, 12), said: window.__said, ev: window.__ev, clear: window.__minClear, off: window.__maxOff, u, v, half: st.length / 2, hw: A.STRIP_HW, wreck: s.wrecked, kt: s.speed / 0.5144, bits: o.plane.damageBits }
  }, w)
  if (process.env.DEBUG) console.log(JSON.stringify({ td: res.td, roll: res.roll }))
  const tag = `${w.name} ${w.sg > 0 ? '+' : '−'} at ${w.slope.toFixed(1)}°`
  check(res.off < 12, `${tag}: on its path`, `${res.off.toFixed(1)} m off at worst`)
  check(res.clear > 12, `${tag}: clear of the land (400 m out and further)`, `${res.clear.toFixed(0)} m at the least`)
  check(!res.said.length, `${tag}: no PULL UP on the path`, res.said.join(', '))
  check(!res.wreck && !res.ev.length && !res.bits, `${tag}: landed whole`, `${res.ev.join(',')} bits ${res.bits}`)
  check(res.kt < 1.5 && Math.abs(res.u) < res.half && Math.abs(res.v) < res.hw, `${tag}: stopped on the strip`, `${res.u.toFixed(0)} m along, ${res.v.toFixed(1)} m across, ${res.kt.toFixed(1)} kt`)
  await p.screenshot({ path: `${out}/${w.name.replace(/\W+/g, '_')}_${w.sg > 0 ? 'p' : 'm'}.png` })
}
console.log(`errors ${errs.length}${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
console.log(ok && !errs.length ? '\nall passed' : '\nFAILED')
await b.close()
process.exit(ok && !errs.length ? 0 : 1)
