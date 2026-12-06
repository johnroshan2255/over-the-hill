// camplane.mjs [outDir] — THE CHASE CAMERA ROUND THE PARKED PLANE (2026-12-05 — the user: "inside plane its looks so
// bad": the third-person camera was pulled into the cabin, in front of the pilot's face): at Stillwater Field, out of
// the car, in the Kestrel by its door; the camera turned round it in 12 steps of 30° (chase.turn, as the mouse does) and
// at each the camera's distance from the plane's middle — it must stay OUTSIDE the plane (≥ MIN m) — and a shot.
// Then on foot beside the fuselage, the same round the walker (≥ 0.9 m, never through the hull, no jump of over 1.5 m a frame);
// and S held in the stopped plane: she backs up.
//   node scripts/harness/camplane.mjs [outDir]      env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'camplane'
fs.mkdirSync(out, { recursive: true })
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?x=5150&z=-1665&hour=11&weather=clear&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 250 })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const key = async (code, ms) => { await p.keyboard.down(code); await wait(ms); await p.keyboard.up(code) }
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails++ }
await wait(2000)

// round a target: 12 turns of 30°; each settled 1.5 s; the camera's least distance to `at()` over the settling
async function round(label, at, min) {
  const res = []
  for (let k = 0; k < 12; k++) {
    await p.evaluate(() => window.__oth.chase.turn(-(Math.PI / 6) / 0.005, 0))
    // (the distance sampled every frame while it settles: its least, and the largest jump between two frames)
    const r = await p.evaluate((at) => new Promise((res) => {
      const o = window.__oth, f = new Function('o', `return ${at}`)
      let least = 1e9, jump = 0, last = null, n = 0
      const step = () => {
        const c = o.camera.position, t = f(o), d = Math.hypot(c.x - t.x, c.y - t.y, c.z - t.z)
        least = Math.min(least, d)
        if (last) jump = Math.max(jump, Math.abs(d - last))
        last = d
        if (++n < 90) requestAnimationFrame(step); else res({ least, end: d, jump })
      }
      requestAnimationFrame(step)
    }), at)
    res.push(r)
    await p.screenshot({ path: `${out}/${label}_${String(k * 30).padStart(3, '0')}.png` })
  }
  const least = Math.min(...res.map((r) => r.least)), jump = Math.max(...res.map((r) => r.jump))
  console.log(`  ${label}: ${res.map((r) => r.end.toFixed(1)).join(' ')} m (least ${least.toFixed(2)}, the biggest jump a frame ${jump.toFixed(2)} m)`)
  return { least, jump }
}

// IN THE PLANE: out of the car, up to its door, F
await p.evaluate(() => window.__oth.foot())
for (let t = 0; t < 40 && (await p.evaluate(() => window.__oth.cut)); t++) await wait(250)
await p.evaluate(() => { const o = window.__oth, d = o.plane.doorOutside(), h = o.plane.heading; o.hero.appear(d.x - Math.cos(h) * 1.5, d.z + Math.sin(h) * 1.5, h + Math.PI / 2, undefined, d.y + 2); o.footCam() })
await wait(800)
await key('KeyF', 60)
for (let t = 0; t < 30 && !(await p.evaluate(() => window.__oth.flying)); t++) await wait(250)
await wait(1500)
check(await p.evaluate(() => window.__oth.flying), 'in the plane')
const pl = await round('plane', 'o.plane.pos', 5.5)
check(pl.least >= 5.5, `the camera never inside the plane (least ${pl.least.toFixed(2)} m from its middle; ≥ 5.5)`)
// … and with something close beside it (the user's: a pump; here the car, parked 4 m off its side)
await p.evaluate(() => { const o = window.__oth, q = o.plane.pos, h = o.plane.heading; o.car.placeAt(q.x + Math.cos(h) * 4.5, q.z - Math.sin(h) * 4.5, h) })
await wait(1500)
const pc = await round('plane_by_car', 'o.plane.pos', 5.5)
check(pc.least >= 5.5, `with the car beside it, the camera still never inside the plane (least ${pc.least.toFixed(2)} m; ≥ 5.5)`)

// FIRST PERSON in it (V): ahead, then the head turned right round (the look eases back after 1.2 s — shot at once)
await key('KeyV', 60); await wait(1200)
await p.screenshot({ path: `${out}/fpp_ahead.png` })
for (const [n, dx] of [['right', -450], ['back', -900]]) {
  await p.evaluate((dx) => window.__oth.lookBy(dx, 0), dx)
  await wait(250)
  const s = await p.evaluate(() => { const o = window.__oth, h = new o.camera.position.constructor(); o.hero.headWorld(h); return { hide: o.hero.hideHead, d: +h.distanceTo(o.camera.position).toFixed(2) } })
  console.log(`  first person, looking ${n}: the head hidden ${s.hide}, the eye ${s.d} m from his head`)
  await p.screenshot({ path: `${out}/fpp_${n}.png` })
  check(s.hide, `first person, looking ${n}: his own head not drawn`)
  await p.evaluate((dx) => window.__oth.lookBy(-dx, 0), dx)
}
await key('KeyV', 60); await wait(800)

// BACKING UP (S held on, stopped — the user: "plan wont go back if i clikc s on ground")
{
  const at = () => p.evaluate(() => { const o = window.__oth, s = o.plane.sim; return { x: s.p.x, z: s.p.z, h: o.plane.heading, eng: s.engine } })
  const a = await at()
  await key('KeyS', 3000)
  await wait(1500)
  const b2 = await at()
  // (along her nose: −sin h, −cos h — the game's heading, 0 facing −z)
  const along = (b2.x - a.x) * -Math.sin(a.h) + (b2.z - a.z) * -Math.cos(a.h)
  console.log(`  S held 3 s: moved ${along.toFixed(2)} m along her nose (the engine ${a.eng ? 'running' : 'off'})`)
  check(along < -1.5 && along > -10, `S held, stopped on the ground: she backs up (${along.toFixed(2)} m)`)
  await key('Space', 2000) // (stopped again before getting out)
}

// ON FOOT: out of the plane, beside it
await key('KeyF', 60)
for (let t = 0; t < 40 && (await p.evaluate(() => window.__oth.flying || window.__oth.cut)); t++) await wait(250)
await wait(1500)
check(await p.evaluate(() => window.__oth.onFoot), 'out, on foot')
await p.evaluate(() => window.__oth.footCam())
await wait(1000)
// (beside the fuselage, aft of the wing, on the ground — the hull over the line to the camera at some turns)
await p.evaluate(() => { const o = window.__oth, q = o.plane.pos, h = o.plane.heading; o.hero.appear(q.x + Math.cos(h) * 1.8 + Math.sin(h) * 3.5, q.z - Math.sin(h) * 1.8 + Math.cos(h) * 3.5, h); o.footCam() })
await wait(1500)
let through = 0
const ft = await round('foot', '({ x: o.hero.drawn.x, y: o.hero.drawn.y + 1.45, z: o.hero.drawn.z })', 1.5)
// (each turn: is the plane between his shoulders and the camera? — the camera would be in it, or behind it)
for (let k = 0; k < 12; k++) {
  await p.evaluate(() => window.__oth.chase.turn(-(Math.PI / 6) / 0.005, 0))
  await wait(900)
  const hit = await p.evaluate(() => {
    const o = window.__oth, w = o.physics.pw.world, R = o.physics.pw.R, s = o.hero.drawn, c = o.camera.position
    const a = { x: s.x, y: s.y + 1.45, z: s.z }, d = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }, L = Math.hypot(d.x, d.y, d.z)
    const r = new R.Ray(a, { x: d.x / L, y: d.y / L, z: d.z / L }), pb = o.plane.body
    const h = w.castRay(r, L, true, undefined, undefined, undefined, undefined, (col) => col.parent() === pb)
    return h ? +h.timeOfImpact.toFixed(2) : null
  })
  if (hit !== null) through++
}
check(through === 0, `on foot by the plane: the camera never behind or in its hull (${through} of 12 turns)`)
check(ft.least >= 0.9, `on foot the camera never in his head (least ${ft.least.toFixed(2)} m from his shoulders; ≥ 0.9 — the hull behind him brings it over his shoulder)`)
check(ft.jump < 1.5, `on foot no jump of the camera (the biggest a frame ${ft.jump.toFixed(2)} m)`)
check(errs.length === 0, `no page errors (${errs.join(' | ').slice(0, 300)})`)
console.log(fails ? 'SOME FAILED' : 'ALL PASS')
await b.close()
process.exit(fails ? 1 : 0)
