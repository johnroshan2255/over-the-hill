// carfeel.mjs [outDir] — HOW EACH CAR FEELS TO DRIVE (2026-12-09 — the user: "check our vehicles. when you drive did
// you feel anything?"). Every car in the garage driven by its KEYS (the game's own path: the gas squeezed on over
// 0.6 s, the wheel wound on — Vehicle.fixed), the same moves on Ptarmigan Strip (flat graded gravel, 520 m), each fixed
// step recorded (pilot hook — it never takes the wheel) and each drawn frame (the camera, the car as drawn):
//   PARK    3 s untouched: does it creep, shimmy, rock on its springs?
//   ACCEL   W 10 s from a stand: 0–50 / 0–80 km/h, its speed at 10 s; the line held with no hand on the wheel (a pull),
//           the body's wobble (roll / pitch) and bounce (vertical acceleration) on flat gravel, wheels off the ground
//   BRAKE   S from there to a stop: the distance, the time, the nose's dive, the line held (does it slew?)
//   SWERVE  at 60 km/h: D 0.5 s, A 0.5 s, let go — a lane change: the yaw's peak, the roll, the slide (slip angle), the
//           heading it ends on, and the FISHTAIL after (the yaw rate's swings once the wheel's let go)
//   ROUGH   the autopilot 25 s down a real dirt track: the bounce, the pitch / roll's swing, wheels in the air
//   SCREEN  each drawn frame in ACCEL: the car's on-screen step against its true speed (judder), the camera's shake
//           in the car's frame
// Needs the game served (npm run preview:lan — https :5300 — or a dev server: PORT, HTTPS=0). CARS=a,b to pick some.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] || 'vg/carfeel'
fs.mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PORT = process.env.PORT || 5300, BASE = `${process.env.HTTPS === '0' ? 'http' : 'https'}://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const ALL = ['offroader', 'sierra', 'powerline', 'fortyfive', 'squarebody', 'bronc', 'scoutling', 'steppe', 'eightyeight', 'guardian', 'gelande', 'forty', 'seventy', 'lynx', 'wayfarer', 'wagon63', 'grandwagon', 'boar', 'woodbox']
const CARS = process.env.CARS ? process.env.CARS.split(',') : ALL
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', acceptInsecureCerts: true, protocolTimeout: 900000,
  args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--ignore-certificate-errors', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) console.log('  [pageerror]', e.message.slice(0, 200)) })
await p.goto(`${BASE}/?tier=low&sound=0&tour=0&tips=0&solorace=0&save=0&edge=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await p.evaluate(() => window.__oth.drive(true))
await sleep(2000)

// the recorder and the hands, in the page: a pilot that never drives, called every fixed step
await p.evaluate(() => {
  const o = window.__oth, car = o.car
  const rec = { on: false, steps: [], frames: [], t: 0, script: null }
  window.__feel = rec
  const orig = car.pilot
  car.pilot = (dt, sim, manual, up) => {
    rec.t += dt
    if (rec.script) { const keys = car.keys; keys.clear(); for (const k of rec.script(rec.t, sim)) keys.add(k) }
    if (rec.on) {
      const t = sim.body.translation(), v = sim.body.linvel(), w = sim.body.angvel(), q = sim.body.rotation(), c = sim.controls
      rec.steps.push([rec.t, t.x, t.y, t.z, v.x, v.y, v.z, w.x, w.y, w.z, q.x, q.y, q.z, q.w, sim.speed, sim.wheels.filter((x) => x.contact).length, c.throttle, c.steer, c.brake ? 1 : 0, dt])
    }
    return orig ? orig(dt, sim, manual, up) : false
  }
  const frame = () => {
    if (rec.on && rec.frames) { const r = car.root.position, c = o.camPos; rec.frames.push([performance.now(), rec.t, r.x, r.y, r.z, c[0], c[1], c[2], car.sim.speed]) }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
})

const STRIP = { x: 3516, z: 5356, heading: 75, length: 520 }
const a = (STRIP.heading * Math.PI) / 180, ux = Math.sin(a), uz = Math.cos(a)
const along = (u) => [STRIP.x + ux * u, STRIP.z + uz * u]

// put the car at u along the strip, its nose along it (the heading convention found once: whichever way it drives)
let headingSign = null
async function place(u) {
  const [x, z] = along(u)
  await p.evaluate((x, z, h) => { const o = window.__oth; window.__feel.script = () => []; o.car.placeAt(x, z, h) }, x, z, Math.atan2(ux, uz) + (headingSign === -1 ? Math.PI : 0))
  await sleep(2500) // (the ground's colliders round it, the car down on its springs)
}
async function run(script, maxS, until) {
  await p.evaluate((src, untilSrc) => {
    const f = window.__feel
    f.steps = []; f.frames = []; f.t = 0
    const fn = new Function('t', 'sim', src)
    const stop = untilSrc ? new Function('t', 'sim', untilSrc) : () => false
    f.done = false
    f.script = (t, sim) => { if (f.done) return []; if (stop(t, sim)) { f.done = true; return [] } return fn(t, sim) }
    f.on = true
  }, script, until ?? '')
  const t0 = Date.now()
  while (Date.now() - t0 < maxS * 1000 * 4) {
    const st = await p.evaluate(() => ({ t: window.__feel.t, done: window.__feel.done }))
    if (st.done || st.t >= maxS) break
    await sleep(200)
  }
  return p.evaluate(() => { const f = window.__feel; f.on = false; f.script = () => []; return { steps: f.steps, frames: f.frames } })
}

// the maths on a run's steps
const deg = (r) => (r * 180) / Math.PI
function pose(s) {
  // the body's axes from its quaternion: right, up, forward (the car's -z is its nose, Vehicle's heading)
  const [x, y, z, w] = [s[10], s[11], s[12], s[13]]
  const up = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]
  const fw = [-(2 * (x * z + w * y)), -(2 * (y * z - w * x)), -(1 - 2 * (x * x + y * y))]
  const rt = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)]
  return { up, fw, rt, pitch: Math.asin(Math.max(-1, Math.min(1, fw[1]))), roll: Math.asin(Math.max(-1, Math.min(1, rt[1]))), yaw: Math.atan2(fw[0], fw[2]) }
}
const std = (xs) => { if (!xs.length) return 0; const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) }
const rms = (xs) => (xs.length ? Math.sqrt(xs.reduce((a, b) => a + b * b, 0) / xs.length) : 0)
const wrap = (r) => Math.atan2(Math.sin(r), Math.cos(r))
// (a high-pass: what's left after a 0.5 s running mean — the wobble, not the lean into a turn)
const hp = (xs, n = 30) => xs.map((v, i) => { const a = Math.max(0, i - n), bb = Math.min(xs.length, i + n + 1); let m = 0; for (let j = a; j < bb; j++) m += xs[j]; return v - m / (bb - a) })
const vertAcc = (st) => { const o = []; for (let i = 1; i < st.length; i++) o.push((st[i][5] - st[i - 1][5]) / st[i][19]); return o }
const zeroCross = (xs, floor) => { let n = 0, last = 0; for (const v of xs) { if (Math.abs(v) < floor) continue; const sgn = Math.sign(v); if (last && sgn !== last) n++; last = sgn } return n }

const results = []
for (const id of CARS) {
  console.log(`\n— ${id} —`)
  const ok = await p.evaluate(async (id) => { const o = window.__oth; try { await o.car.setCar(id); return o.car.id } catch (e) { return 'ERR ' + e.message } }, id)
  if (ok !== id) { console.log(`  could not load: ${ok}`); continue }
  const R = { id }
  // which way is its nose? (found once, on the first car: W pressed, which way it goes)
  if (headingSign === null) {
    headingSign = 1
    await place(-200)
    const r = await run("return ['KeyW']", 2.5)
    const s0 = r.steps[0], s1 = r.steps.at(-1), mv = (s1[1] - s0[1]) * ux + (s1[3] - s0[3]) * uz
    headingSign = mv >= 0 ? 1 : -1
    console.log(`  (placed along the strip it drives ${headingSign > 0 ? 'along' : 'against'} its heading — ${mv.toFixed(1)} m)`)
  }

  // PARK
  await place(-230)
  { const { steps } = await run('return []', 3)
    const s0 = steps[0], s1 = steps.at(-1)
    R.parkCreep = Math.hypot(s1[1] - s0[1], s1[3] - s0[3])
    R.parkShimmy = rms(steps.map((s) => Math.hypot(s[7], s[8], s[9])))   // rad/s
    R.parkBob = std(steps.map((s) => s[2])) * 100                          // cm
    console.log(`  park: creeps ${R.parkCreep.toFixed(3)} m, turns ${R.parkShimmy.toFixed(3)} rad/s rms, bobs ${R.parkBob.toFixed(2)} cm`) }

  // ACCEL then BRAKE
  { const { steps, frames } = await run("return ['KeyW']", 10)
    const kmh = steps.map((s) => s[14] * 3.6)
    const tTo = (k) => { const i = kmh.findIndex((v) => v >= k); return i < 0 ? null : steps[i][0] - steps[0][0] }
    R.t50 = tTo(50); R.t80 = tTo(80); R.v10 = kmh.at(-1)
    const p0 = pose(steps[0]), p1 = pose(steps.at(-1))
    R.pull = deg(wrap(p1.yaw - p0.yaw))
    // (the line: sideways off where its nose first pointed)
    const nx = p0.fw[0], nz = p0.fw[2], nn = Math.hypot(nx, nz)
    R.offLine = ((steps.at(-1)[1] - steps[0][1]) * (-nz / nn) + (steps.at(-1)[3] - steps[0][3]) * (nx / nn))
    const cruise = steps.filter((s) => s[14] > 8)
    const poses = cruise.map(pose)
    R.rollWob = deg(std(hp(poses.map((q) => q.roll))))
    R.pitchWob = deg(std(hp(poses.map((q) => q.pitch))))
    R.bounce = rms(hp(vertAcc(cruise), 8))
    R.airborne = cruise.filter((s) => s[15] < 4).length / Math.max(1, cruise.length)
    R.squat = deg(Math.max(...steps.slice(0, 90).map((s) => pose(s).pitch)) - p0.pitch)
    // SCREEN: drawn frames at speed — the car's step each frame against what its speed says it should be
    const fr = frames.filter((f) => f[8] > 8)
    const judder = [], shake = []
    for (let i = 2; i < fr.length; i++) {
      const dtw = (fr[i][0] - fr[i - 1][0]) / 1000, dts = fr[i][1] - fr[i - 1][1]
      if (dtw <= 0 || dtw > 0.1) continue
      const step = Math.hypot(fr[i][2] - fr[i - 1][2], fr[i][4] - fr[i - 1][4])
      const want = Math.abs(fr[i][8]) * dtw
      judder.push(Math.abs(step - want) / Math.max(0.01, want))
      // the camera relative to the car, its second difference (shake)
      const rel = (f) => [f[5] - f[2], f[6] - f[3], f[7] - f[4]]
      const a0 = rel(fr[i - 2]), a1 = rel(fr[i - 1]), a2 = rel(fr[i])
      shake.push(Math.hypot(a2[0] - 2 * a1[0] + a0[0], a2[1] - 2 * a1[1] + a0[1], a2[2] - 2 * a1[2] + a0[2]) * 100)
      void dts
    }
    const sorted = [...judder].sort((x, y) => x - y)
    R.judderMed = sorted[Math.floor(sorted.length / 2)] ?? 0
    R.judder90 = sorted[Math.floor(sorted.length * 0.9)] ?? 0
    R.camShake = rms(shake)
    R.fps = fr.length > 1 ? (fr.length - 1) / ((fr.at(-1)[0] - fr[0][0]) / 1000) : 0
    console.log(`  accel: 0–50 ${R.t50?.toFixed(1) ?? '—'} s, 0–80 ${R.t80?.toFixed(1) ?? '—'} s, ${R.v10.toFixed(0)} km/h at 10 s; pull ${R.pull.toFixed(2)}° (${R.offLine.toFixed(2)} m off its line); squat ${R.squat.toFixed(1)}°`)
    console.log(`         wobble roll ${R.rollWob.toFixed(2)}° pitch ${R.pitchWob.toFixed(2)}°, bounce ${R.bounce.toFixed(2)} m/s² rms, wheels up ${(R.airborne * 100).toFixed(1)} % of steps`)
    console.log(`  screen: ${R.fps.toFixed(0)} fps; the car's step vs its speed: median ${(R.judderMed * 100).toFixed(1)} %, 90th ${(R.judder90 * 100).toFixed(1)} %; camera shake ${R.camShake.toFixed(2)} cm rms`)
    const b = await run("return ['KeyS']", 10, 'return Math.abs(sim.speed) < 0.4 && t > 0.3')
    const bs = b.steps, b0 = bs[0], b1 = bs.at(-1)
    R.brakeFrom = b0[14] * 3.6
    R.brakeDist = Math.hypot(b1[1] - b0[1], b1[3] - b0[3])
    R.brakeTime = b1[0] - b0[0]
    const bp0 = pose(b0)
    R.dive = deg(Math.min(...bs.map((s) => pose(s).pitch)) - bp0.pitch)
    R.brakeSlew = deg(wrap(pose(b1).yaw - bp0.yaw))
    console.log(`  brake: from ${R.brakeFrom.toFixed(0)} km/h, ${R.brakeDist.toFixed(1)} m in ${R.brakeTime.toFixed(1)} s, nose dives ${R.dive.toFixed(1)}°, slews ${R.brakeSlew.toFixed(2)}°`) }

  // SWERVE at 60 km/h (or its best by 9 s)
  await place(-240)
  { const r = await run(`
      const f = window.__feel
      if (f.sw == null) { if (sim.speed * 3.6 >= 60 || t > 9) f.sw = t; return ['KeyW'] }
      const s = t - f.sw
      return s < 0.5 ? ['KeyW', 'KeyD'] : s < 1.0 ? ['KeyW', 'KeyA'] : s < 4.0 ? ['KeyW'] : []`, 14, 'return window.__feel.sw != null && t - window.__feel.sw > 4')
    const sw = await p.evaluate(() => { const v = window.__feel.sw; window.__feel.sw = null; return v })
    const st = r.steps.filter((s) => s[0] >= sw)
    const after = st.filter((s) => s[0] >= sw + 1.0)
    const yawRate = st.map((s) => s[8])
    const poses = st.map(pose)
    R.swSpeed = st[0][14] * 3.6
    R.swYawPeak = deg(Math.max(...yawRate.map(Math.abs)))
    R.swRoll = deg(Math.max(...poses.map((q) => Math.abs(q.roll))))
    R.swSlip = deg(Math.max(...st.map((s) => { const q = pose(s), vf = s[4] * q.fw[0] + s[6] * q.fw[2], vr = s[4] * q.rt[0] + s[6] * q.rt[2]; return Math.abs(vf) > 3 ? Math.abs(Math.atan2(vr, Math.abs(vf))) : 0 })))
    R.swEnd = deg(wrap(poses.at(-1).yaw - poses[0].yaw))
    R.fishtail = zeroCross(after.map((s) => s[8]), 0.05)
    R.settle = (() => { for (let i = after.length - 1; i >= 0; i--) if (Math.abs(after[i][8]) > 0.05) return after[i][0] - (sw + 1.0); return 0 })()
    R.swLeft = st.at(-1)[14] * 3.6
    console.log(`  swerve at ${R.swSpeed.toFixed(0)} km/h: yaw peak ${R.swYawPeak.toFixed(0)}°/s, roll ${R.swRoll.toFixed(1)}°, slide ${R.swSlip.toFixed(1)}°; ends ${R.swEnd.toFixed(1)}° off; after the wheel's let go ${R.fishtail} swings, settled in ${R.settle.toFixed(2)} s`) }

  results.push(R)
  await p.screenshot({ path: `${out}/${id}.png` })
}

// ROUGH: a real track — the autopilot down it, the first car and every car after (the same course)
const ROUGH = process.env.ROUGH !== '0'
if (ROUGH) {
  // a dirt track near the strip: the GPS to a place ~600 m off by road; the autopilot drives
  for (const R of results) {
    await p.evaluate(async (id) => { await window.__oth.car.setCar(id) }, R.id)
    await place(200)
    const [tx, tz] = along(-200)
    void tx; void tz
    const got = await p.evaluate(() => {
      const o = window.__oth, me = o.youPos()
      // the nearest place 500–1500 m off, by road
      const ps = o.world.places.filter((q) => { const d = Math.hypot(q.x - me.x, q.z - me.z); return d > 500 && d < 1500 })
      ps.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))
      const q = ps[0]
      if (!q) return null
      o.guide.set({ world: o.world.id, x: q.x, z: q.z, name: q.name }, me)
      o.autopilot.start()
      return q.name
    })
    if (!got) { console.log(`  ${R.id} rough: no place`); continue }
    const { steps } = await run('return []', 25)
    const moving = steps.filter((s) => s[14] > 4)
    const poses = moving.map(pose)
    R.roughTo = got
    R.roughKmh = moving.length ? (moving.reduce((a, s) => a + s[14], 0) / moving.length) * 3.6 : 0
    R.roughBounce = rms(hp(vertAcc(moving), 8))
    R.roughRoll = deg(std(hp(poses.map((q) => q.roll))))
    R.roughPitch = deg(std(hp(poses.map((q) => q.pitch))))
    R.roughAir = moving.filter((s) => s[15] < 2).length / Math.max(1, moving.length)
    await p.evaluate(() => window.__oth.autopilot.stop?.())
    console.log(`  ${R.id} rough (to ${got}, ${R.roughKmh.toFixed(0)} km/h): bounce ${R.roughBounce.toFixed(2)} m/s², roll ${R.roughRoll.toFixed(2)}°, pitch ${R.roughPitch.toFixed(2)}°, two+ wheels up ${(R.roughAir * 100).toFixed(1)} %`)
  }
}

fs.writeFileSync(`${out}/feel.json`, JSON.stringify(results, null, 1))
console.log('\nthe table:')
const cols = ['id', 't50', 't80', 'v10', 'pull', 'rollWob', 'pitchWob', 'bounce', 'brakeDist', 'dive', 'brakeSlew', 'swYawPeak', 'swRoll', 'swSlip', 'swEnd', 'fishtail', 'settle', 'roughBounce', 'roughRoll', 'roughPitch', 'judder90', 'camShake', 'parkCreep', 'parkShimmy']
console.log(cols.join('\t'))
for (const R of results) console.log(cols.map((c) => (typeof R[c] === 'number' ? R[c].toFixed(2) : R[c] ?? '—')).join('\t'))
await b.close()
