// THE WRECK GOES HOME (Plane.update, RESPAWN_S — 2026-12-07, the user: "once the plane crashes, after 5 min it must
// respawn to its original place"): crash the plane, the pilot thrown clear; the clock wound on to just short of
// RESPAWN_S; then the plane stands whole in its bay on its home strip, the wreck's pieces gone, the engine off.
// And the PROP (the user's video — "jiggling"): at idle the blades are drawn no faster than 2.5 turns a second.
//   node scripts/harness/planeback.mjs   (the dev server on :5200)
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fails++ }
await p.goto('http://localhost:5200/?at=plane&hour=11&weather=clear&sound=0&tour=0&tips=0&save=0', { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
const home = await p.evaluate(() => { const s = window.__oth.plane.sim; return { x: s.p.x, z: s.p.z, h: s.heading } })
await p.evaluate(() => window.__oth.boardPlane())
await wait(1500)
// (the prop at idle: its drawn turn a frame)
const prop = await p.evaluate(() => new Promise((res) => {
  const pl = window.__oth.plane, out = []
  let last = pl.propAngle, t0 = performance.now(), lt = t0
  const f = () => {
    const now = performance.now(), a = pl.propAngle, d = (((a - last) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
    out.push({ d, dt: (now - lt) / 1000 }); last = a; lt = now
    if (now - t0 < 2000) requestAnimationFrame(f); else res({ rpm: pl.sim.rpm, revS: out.reduce((s, o) => s + o.d, 0) / (2 * Math.PI) / out.reduce((s, o) => s + o.dt, 0), maxDeg: Math.max(...out.map((o) => (o.d * 180) / Math.PI)) })
  }
  requestAnimationFrame(f)
}))
console.log('prop', JSON.stringify(prop))
ok(prop.rpm > 500 && prop.revS <= 2.6, `idle ${prop.rpm.toFixed(0)} rpm: the blades drawn at ${prop.revS.toFixed(2)} turns/s (real ${(prop.rpm / 60).toFixed(1)})`)
// the crash: 70 m up, nose down at 42 m/s
await p.evaluate(() => {
  const s = window.__oth.plane.sim
  s.aids = 'off'; s.p.y += 70
  const f = { x: -Math.sin(s.heading), z: -Math.cos(s.heading) }
  s.v.x = f.x * 22; s.v.y = -42; s.v.z = f.z * 22
  const yaw = s.heading, pt = -35 * Math.PI / 180, cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2)
  s.q = { x: cy * Math.sin(pt / 2), y: sy * Math.cos(pt / 2), z: -sy * Math.sin(pt / 2), w: cy * Math.cos(pt / 2) }
  s.airborne = 2; s.wheelAir.fill(2); s.jumped()
})
await p.waitForFunction(() => window.__oth.plane.sim.wrecked, { timeout: 30000, polling: 100 })
await wait(4000)
const wrecked = await p.evaluate(() => { const o = window.__oth, pl = o.plane; return { flying: o.flying, pieces: pl.wreck.pieces.length, t: pl.wreckT } })
console.log('wrecked', JSON.stringify(wrecked))
ok(!wrecked.flying && wrecked.pieces > 0, 'the pilot thrown clear, the pieces lying there')
// a minute in: still there
await p.evaluate(() => { window.__oth.plane.wreckT = 60 })
await wait(1000)
ok(await p.evaluate(() => window.__oth.plane.sim.wrecked), 'at a minute the wreck still lies there')
// wound on to 1 s before RESPAWN_S
await p.evaluate(() => { window.__oth.plane.wreckT = 299 })
await wait(2500)
const back = await p.evaluate((home) => {
  const pl = window.__oth.plane, s = pl.sim
  return { wrecked: s.wrecked, pieces: pl.wreck.pieces.length, d: Math.hypot(s.p.x - home.x, s.p.z - home.z), dh: Math.abs(s.heading - home.h), engine: s.engine, t: pl.wreckT, visible: pl.root.visible, toast: [...document.querySelectorAll('.oth-toast, .toast')].map((e) => e.textContent).join(' | ') }
}, home)
console.log('back', JSON.stringify(back))
ok(!back.wrecked && back.pieces === 0, 'whole again, the pieces gone')
ok(back.d < 3, `in its bay (${back.d.toFixed(1)} m from where it stood)`)
ok(!back.engine && back.t < 0, 'parked, the engine off, the clock stopped')
console.log(fails ? `${fails} FAILED` : 'ALL PASS')
await b.close()
process.exit(fails ? 1 : 0)
