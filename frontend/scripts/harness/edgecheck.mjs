// edgecheck.mjs [outDir] — THE MAP'S EDGE (2026-12-07, docs/EDGE.md): the car driven at the line, on foot walked at
// it, the plane flown straight at it high and LOW (40 m — the old invisible cliff), the free camera pushed past it.
// CHECKED: the bands in order (the tint rising, the banner, the chimes), the barrier drawn near the line, the car
// stopped short of it whole, the plane turned back and never struck, the free camera held. Pictures of each band.
//   node scripts/harness/drivetour.mjs-like: PORT (5200), Q (extra URL switches)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] || 'screenshots/edge'
fs.mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 3600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'] })
const p = await b.newPage()
await p.setViewport({ width: 1280, height: 720 })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&tier=high&hour=12&time=0&weather=clear&tour=0&tips=0&solorace=0&companion=off${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await p.waitForFunction(() => window.__oth.outlandPlaced, { timeout: 600000, polling: 500 })
await sleep(2000)
const shot = (n) => p.screenshot({ path: `${out}/${n}.png` })
let bad = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++ }
const st = () => p.evaluate(() => ({ ...window.__oth.edge.state }))

// THE APPROACH: of the four sides, the lane whose last 340 m to the line is gentlest (no cliff, no water) with no tree
// within 5 m of it (the car is driven blind). A side: its outward normal n, its tangent t; a place on it (u in from the
// line, w along it) is n·(B − u) + t·w; facing out is the heading h (the cars' way: forward (−sin h, −cos h)).
const site = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, B = o.edge.B, t = o.world.trees
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  let best = null
  for (const [nx, nz] of sides) {
    const tx = Math.abs(nz), tz = Math.abs(nx)
    const at = (u, w) => [nx * (B - u) + tx * w, nz * (B - u) + tz * w]
    const lane = new Set()
    if (t) for (let i = 0; i < t.count; i++) {
      const x = t.data[i * 8], z = t.data[i * 8 + 2]
      if (x * nx + z * nz > B - 360) { const w = x * tx + z * tz; for (let ww = Math.ceil((w - 5) / 20) * 20; ww <= w + 5; ww += 20) lane.add(ww) }
    }
    for (let w = -5200; w <= 5200; w += 20) {
      if (lane.has(w)) continue
      let worst = 0, wet = false
      for (let u = 340; u > 4; u -= 6) {
        const [x, z] = at(u, w), [x2, z2] = at(u - 6, w), [xa, za] = at(u, w + 3), [xb, zb] = at(u, w - 3)
        const a = m.height(x, z)
        worst = Math.max(worst, Math.abs(m.height(x2, z2) - a) / 6, Math.abs(m.height(xa, za) - m.height(xb, zb)) / 6)
        if (m.waterLevel?.(x, z) > a) wet = true
      }
      if (!wet && (!best || worst < best.worst)) best = { nx, nz, tx, tz, w, worst }
    }
  }
  // (the plane's run: 1.6 km in to the line — the highest ground under it)
  const topOf = (U) => { let top = -1e9; for (let u = U; u > 0; u -= 10) top = Math.max(top, m.height(best.nx * (B - u) + best.tx * best.w, best.nz * (B - u) + best.tz * best.w)); return top }
  return { B, ...best, top: topOf(1600), top800: topOf(800), h: Math.atan2(-best.nx, -best.nz) }
})
const AT = (s, u, w = s.w) => ({ x: s.nx * (s.B - u) + s.tx * w, z: s.nz * (s.B - u) + s.tz * w })
const OUT = (s, x, z) => x * s.nx + z * s.nz
console.log('the line', site.B, '— the side', site.nx, site.nz, 'the lane at', site.w, 'its steepest', site.worst.toFixed(2), "the plane run's highest ground", site.top.toFixed(0))

// 1. THE CAR, driven straight at the line (the pilot: the gas, the wheel on a point 25 m on along the lane)
await p.evaluate((s) => {
  const o = window.__oth, car = o.car
  const at = (u) => ({ x: s.nx * (s.B - u) + s.tx * s.w, z: s.nz * (s.B - u) + s.tz * s.w })
  car.damage?.repair?.()
  const a = at(330)
  car.placeAt(a.x, a.z, s.h)
  car.pilot = (dt, sim) => {
    const c = sim.controls, t = sim.body.translation()
    const u = s.B - (t.x * s.nx + t.z * s.nz), g = at(Math.max(-30, u - 25))
    const want = Math.atan2(-(g.x - t.x), -(g.z - t.z))
    let err = want - sim.heading; err = Math.atan2(Math.sin(err), Math.cos(err))
    c.steer = Math.max(-1, Math.min(1, -err * 2.2)); c.throttle = 0.8; c.brake = false; c.handbrake = false; c.parked = false; c.boost = false; c.footBrake = 0; c.lift = 0
    return true
  }
}, site)
const log = []
let shots = { notice: false, warn: false, wall: false }
for (let t = 0; t < 140; t++) {
  await sleep(250)
  const s = await st(), [d, ...whole] = await p.evaluate((s) => { const o = window.__oth, q = o.car.pos; return [s.B - (q.x * s.nx + q.z * s.nz), o.car.damage ? o.car.damage.whole : true, o.car.damage ? JSON.stringify([o.car.damage.engine, o.car.damage.crush, o.car.damage.lamps, o.car.damage.panes.map((q) => q.state), o.car.damage.wheels.map((w) => [w.bend, w.flat, w.off])]) : ''] }, site)
  log.push({ ...s, cd: d, whole: whole[0] ?? whole, sig: whole[1] })
  if (!shots.notice && s.d < 250) { shots.notice = true; await shot('car_1_notice') }
  if (!shots.warn && s.d < 70) { shots.warn = true; await shot('car_2_warn') }
  if (t > 20 && Math.abs(d - log[log.length - 5]?.cd) < 0.3) break
}
await shot('car_3_wall')
const carEnd = await p.evaluate((s) => {
  const o = window.__oth, q = o.car.pos
  // (the brakes on: still before getting out)
  o.car.pilot = (dt, sim) => { const c = sim.controls; c.throttle = 0; c.brake = true; c.handbrake = true; c.steer = 0; return true }
  const D = o.car.damage
  const what = D ? { engine: +D.engine.toFixed(0), crush: +(+D.crush).toFixed(2), lamps: D.lamps.filter(Boolean).length, panes: D.panes.filter((q) => q.state).length, wheels: D.wheels.filter((w) => w.bend > 0 || w.flat || w.off).length, doors: D.doorsOff.filter(Boolean).length } : null
  return { d: s.B - (q.x * s.nx + q.z * s.nz), whole: D ? D.whole : true, dead: !!D?.dead, what }
}, site)
const first = (f) => log.find(f)
console.log('car: the tint first at d', first((s) => s.k > 0)?.d.toFixed(0), '· the banner at', first((s) => s.msg)?.d.toFixed(0), '· the barrier at', first((s) => s.sides > 0)?.d.toFixed(0), '· chimes', log.at(-1).chimes, '· first dented at d', first((s) => !s.whole)?.cd.toFixed(0), '· stopped at d', carEnd.d.toFixed(1), JSON.stringify(carEnd))
check(first((s) => s.k > 0)?.d <= 300 && first((s) => s.msg)?.d <= 300, 'car: the tint and the banner come within 300 m')
check(first((s) => s.sides > 0)?.d <= 150, 'car: the barrier drawn within 150 m')
check(log.at(-1).chimes >= 2, 'car: chimed (in, then the last 100 m)')
const at75 = first((s) => s.cd < 80)
check(carEnd.d > 0 && carEnd.d < 30 && at75 && at75.sig === log.at(-1).sig, 'car: stopped short of the line — no blow in the soft stop (its last 80 m)')
check(log.at(-1).k >= 0.9 && log.at(-1).msg.includes('Turn back'), 'car: at the line the tint full, TURN BACK')
await sleep(1500)
await p.evaluate(() => { window.__oth.car.pilot = null })

// 2. ON FOOT: out of the car, walked at the line
await p.evaluate(() => window.__oth.foot())
for (let t = 0; t < 60 && (await p.evaluate(() => window.__oth.cut || !window.__oth.onFoot)); t++) await sleep(250)
await sleep(500)
await p.evaluate((s) => { const o = window.__oth, x = s.nx * (s.B - 60) + s.tx * (s.w + 8), z = s.nz * (s.B - 60) + s.tz * (s.w + 8); o.hero.appear(x, z, s.h, undefined, o.world.map.height(x, z) + 1.2); o.footCam() }, site)
await sleep(600)
console.log('on foot: put at d', await p.evaluate((s) => { const q = window.__oth.hero.pos; return +(s.B - (q.x * s.nx + q.z * s.nz)).toFixed(1) }, site), 'onFoot', await p.evaluate(() => window.__oth.onFoot))
await p.keyboard.down('KeyW'); await sleep(9000); await p.keyboard.up('KeyW')
const foot = await st()
await shot('foot_wall')
console.log('on foot:', JSON.stringify(foot))
check(foot.msg.includes('Turn back') && foot.sides > 0 && foot.d < 60, 'on foot: the banner and the barrier')

// 3. THE FREE CAMERA (from on foot), put past the line and flown on out
await p.keyboard.down('ShiftLeft'); await p.keyboard.press('KeyV'); await p.keyboard.up('ShiftLeft')
await sleep(500)
await p.evaluate((s) => { const o = window.__oth; o.fly.place(s.nx * (s.B - 30) + s.tx * s.w, s.nz * (s.B - 30) + s.tz * s.w, 20, s.h, -0.05) }, site)
await p.keyboard.down('KeyW'); await sleep(3000); await p.keyboard.up('KeyW')
const cam = await p.evaluate((s) => { const q = window.__oth.fly.camera.position; return q.x * s.nx + q.z * s.nz }, site)
const free = await st()
await shot('free_wall')
console.log('free camera: x', cam, '— the line', site.B, JSON.stringify(free))
check(cam !== null && cam <= site.B + 1e-3 && free.sides > 0, 'free camera: held at the line, the barrier seen')

await p.keyboard.down('ShiftLeft'); await p.keyboard.press('KeyV'); await p.keyboard.up('ShiftLeft')
await sleep(800)

// 4. THE PLANE, flown level straight at the line — high (300 m) at cruise, then low (40 m: the walls struck it there)
for (const [agl, name] of [[300, 'high'], [40, 'low']]) {
  await p.evaluate(() => { window.__oth.plane.reset(); window.__oth.boardPlane() })
  await sleep(1500)
  await p.evaluate((s, agl) => {
    // (high: 1.5 km out; low: 800 m out — over the gentle lane, 40 m above its highest ground)
    const U = agl > 100 ? 1500 : 800, o = window.__oth, sim = o.plane.sim, x = s.nx * (s.B - U) + s.tx * s.w, z = s.nz * (s.B - U) + s.tz * s.w
    sim.aids = 'full'
    sim.p.x = x; sim.p.z = z; sim.p.y = (agl > 100 ? s.top : s.top800) + agl
    const yaw = s.h
    sim.q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
    sim.v.x = 58 * s.nx; sim.v.y = 0; sim.v.z = 58 * s.nz; sim.w.x = sim.w.y = sim.w.z = 0
    sim.engine = true; sim.ctl.throttle = 0.75; sim.ctl.flaps = 0; sim.flapDeg = 0
    sim.airborne = 2; sim.wheelAir.fill(2); sim.jumped()
    // (the hands: hold it straight and level at the line — the turn back must take over from them)
    o.plane.pilot = (sm) => { sm.ctl.roll = Math.max(-1, Math.min(1, -sm.bank * 2)); sm.ctl.pitch = 0; sm.ctl.throttle = 0.75 }
  }, site, agl)
  let maxX = -1e9, turned = false, banner = '', took = null, lowest = 1e9
  for (let t = 0; t < 120; t++) {
    await sleep(250)
    const r = await p.evaluate((S) => { const o = window.__oth, s = o.plane.sim; return { x: s.p.x * S.nx + s.p.z * S.nz, h: s.heading, turning: o.plane.turning, wreck: s.wrecked, whole: s.surfaces.every((q) => q.whole > 0), agl: s.p.y - o.world.map.height(s.p.x, s.p.z), vx: s.v.x * S.nx + s.v.z * S.nz, flying: o.flying } }, site)
    const e = await st()
    maxX = Math.max(maxX, r.x); if (r.turning) lowest = Math.min(lowest, r.agl)
    if (r.turning && !turned) { turned = true; banner = e.msg; took = site.B - r.x; await shot(`plane_${name}_turning`) }
    if (!r.flying || r.wreck) { took ??= null; break }
    if (turned && !r.turning && r.vx < -20) break
  }
  const end = await p.evaluate((S) => { const o = window.__oth, s = o.plane.sim; o.plane.pilot = null; return { x: s.p.x * S.nx + s.p.z * S.nz, vx: s.v.x * S.nx + s.v.z * S.nz, wreck: s.wrecked, whole: s.surfaces.every((q) => q.whole > 0), flying: o.flying, agl: +(s.p.y - o.world.map.height(s.p.x, s.p.z)).toFixed(0) } }, site)
  await shot(`plane_${name}_after`)
  console.log(`plane ${name}: took over at d ${took?.toFixed(0)} — "${banner}" · furthest ${(maxX - site.B).toFixed(0)} m past the line · lowest in the turn ${lowest.toFixed(0)} m · after`, JSON.stringify(end))
  check(turned && banner.includes('Turning back'), `plane ${name}: turned back by itself, TURNING BACK said`)
  check(end.vx < 0 && end.flying && !end.wreck && end.whole, `plane ${name}: heading back in, whole, still flying`)
  check(maxX < site.B, `plane ${name}: never past the line`)
}
await p.evaluate(() => { window.__oth.plane.pilot = null })

console.log(errs.length ? `page errors: ${errs.slice(0, 5).join(' | ')}` : 'no page errors')
console.log(bad ? `${bad} FAILED` : 'all ok')
await b.close()
process.exit(bad ? 1 : 0)
