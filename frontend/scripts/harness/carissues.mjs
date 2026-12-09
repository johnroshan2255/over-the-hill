// carissues.mjs [outDir] — WHAT THE USER FELT DRIVING (2026-12-09): "when I stop on a slope then try to drive again
// it's stuck, so I have to drive a bit back then go forward … check manual gear shift too … bouncing like a spring,
// easily rotates and falls … R on a fallen car: it comes back straight but bounces like a spring and 40 % of the time
// falls again … even a small bump makes the car bounce like a spring". Every car (CARS=a,b for some), by its keys
// (the game's own path — Vehicle.fixed; a pilot hook only presses them and records each fixed step):
//   HILL   on a real slope (found on the map: ~10°, ~16°, ~22° over 40 m, nothing in the way), the nose uphill:
//          W 3 s up it, S to a stop (let go the moment it stands), 1.5 s untouched, then W 5 s — how far up it goes,
//          the gear before and after; AUTO, then MANUAL (shifted up to 2nd–3rd on the way up with X, as a driver does)
//   BUMP   40 km/h on the flat strip, a 10 cm bump under the front-left wheel's worth of a kick (an impulse at that
//          corner): the body's bounce after it — the heave's and roll's swings, how long till it's still
//   DROP   set down on the flat: how many times it bounces, how long to settle
//   RESET  on its roof / its side on 0°, ~12°, ~20°, ~28° side slopes (across the fall line, as a roll leaves it), R
//          pressed (the game's own Vehicle.reset): does it stand, does it fall over again, how much it bounces
//   ROLL   full lock at 40, 60, 80 km/h on the flat: does it roll over, its most lean, wheels up
// Needs the game served (npm run preview:lan — https :5300 — or a dev server: PORT, HTTPS=0). TESTS=hill,bump,… to pick.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] || 'vg/carissues'
fs.mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PORT = process.env.PORT || 5300, BASE = `${process.env.HTTPS === '0' ? 'http' : 'https'}://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const ALL = ['offroader', 'sierra', 'powerline', 'fortyfive', 'squarebody', 'bronc', 'scoutling', 'steppe', 'eightyeight', 'guardian', 'gelande', 'forty', 'seventy', 'lynx', 'wayfarer', 'wagon63', 'grandwagon', 'boar', 'woodbox']
const CARS = process.env.CARS ? process.env.CARS.split(',') : ALL
const TESTS = new Set((process.env.TESTS || 'hill,bump,drop,reset,roll').split(','))
const EXTRA = process.env.Q ? `&${process.env.Q}` : ''
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', acceptInsecureCerts: true, protocolTimeout: 900000,
  args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--ignore-certificate-errors', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) console.log('  [pageerror]', e.message.slice(0, 200)) })
await p.goto(`${BASE}/?tier=low&sound=0&tour=0&tips=0&solorace=0&save=0&edge=0${EXTRA}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await p.evaluate(() => window.__oth.drive(true))
await sleep(2000)

await p.evaluate(() => {
  const o = window.__oth, car = o.car
  const rec = { on: false, steps: [], t: 0, script: null, kick: null }
  window.__rec = rec
  const orig = car.pilot
  car.pilot = (dt, sim, manual, up) => {
    rec.t += dt
    if (rec.script) { const keys = car.keys; keys.clear(); for (const k of rec.script(rec.t, sim)) keys.add(k) }
    if (rec.kick) { rec.kick(sim); rec.kick = null }
    if (rec.on) {
      const t = sim.body.translation(), v = sim.body.linvel(), w = sim.body.angvel(), q = sim.body.rotation(), D = sim.real
      rec.steps.push([rec.t, t.x, t.y, t.z, v.x, v.y, v.z, w.x, w.y, w.z, q.x, q.y, q.z, q.w, sim.speed, sim.wheels.filter((x) => x.contact).length, D ? D.gear : 0, D ? (D.selector === 'R' ? -1 : D.selector === 'D' ? 1 : 0) : 0, D ? D.we ?? 0 : 0, dt])
    }
    return orig ? orig(dt, sim, manual, up) : false
  }
  // keys pressed in the real game (X / Z shift a manual box: the keydown handler, not the held set)
  rec.press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.slice(3).toLowerCase(), bubbles: true }))
})

const deg = (r) => (r * 180) / Math.PI
function pose(s) {
  const [x, y, z, w] = [s[10], s[11], s[12], s[13]]
  const up = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]
  const fw = [-(2 * (x * z + w * y)), -(2 * (y * z - w * x)), -(1 - 2 * (x * x + y * y))]
  const rt = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)]
  return { up, fw, rt, pitch: Math.asin(Math.max(-1, Math.min(1, fw[1]))), roll: Math.asin(Math.max(-1, Math.min(1, rt[1]))) }
}
async function run(script, maxS, until, opts = {}) {
  await p.evaluate((src, untilSrc, kick) => {
    const f = window.__rec
    f.steps = []; f.t = 0; f.done = false
    const fn = new Function('t', 'sim', src)
    const stop = untilSrc ? new Function('t', 'sim', untilSrc) : () => false
    f.script = (t, sim) => { if (f.done) return []; if (stop(t, sim)) { f.done = true; return [] } return fn(t, sim) }
    if (kick) f.kick = new Function('sim', kick)
    f.on = true
  }, script, until ?? '', opts.kick ?? '')
  const t0 = Date.now()
  while (Date.now() - t0 < maxS * 1000 * 5) {
    const st = await p.evaluate(() => ({ t: window.__rec.t, done: window.__rec.done }))
    if (st.done || st.t >= maxS) break
    await sleep(150)
  }
  return p.evaluate(() => { const f = window.__rec; f.on = false; f.script = () => []; return f.steps })
}
// heading that points the car's nose along (dx, dz) — its forward is −(sin h, cos h)
const headTo = (dx, dz) => Math.atan2(-dx, -dz)
async function place(x, z, h, settle = 2500) {
  await p.evaluate((x, z, h) => { const o = window.__oth; window.__rec.script = () => []; o.car.placeAt(x, z, h) }, x, z, h)
  await sleep(settle)
}
const setManual = (on) => p.evaluate((on) => { const c = window.__oth.car; c.driving.manual = on; const D = c.sim.real; if (D) D.manual = on }, on)

// THE SLOPES: found once on the map — near the strip and the start, the grade over 40 m along its fall line
const STRIP = { x: 3516, z: 5356, heading: 75 }
const sa = (STRIP.heading * Math.PI) / 180, sux = Math.sin(sa), suz = Math.cos(sa)
const slopes = await p.evaluate(() => {
  const o = window.__oth, H = (x, z) => o.height(x, z)
  const want = [10, 16, 22, 28], found = {}
  const centres = [[3516, 5356], [o.youPos().x, o.youPos().z], [0, 0], [2500, 4000], [-2000, 1500]]
  for (const [cx, cz] of centres) {
    for (let r = 100; r < 2500 && Object.keys(found).length < want.length; r += 37) {
      for (let a = 0; a < Math.PI * 2; a += 0.13) {
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r
        const gx = (H(x + 4, z) - H(x - 4, z)) / 8, gz = (H(x, z + 4) - H(x, z - 4)) / 8, g = Math.hypot(gx, gz)
        const d = (Math.atan(g) * 180) / Math.PI
        const w = want.find((w) => !found[w] && Math.abs(d - w) < 1.5)
        if (!w) continue
        // even along the fall line ±20 m and across ±6 m (no lip, no gully), nothing in the way
        const ux = gx / g, uz = gz / g
        let ok = true
        for (let s = -20; s <= 20 && ok; s += 5) for (const c of [-6, 0, 6]) {
          const px = x + ux * s - uz * c, pz = z + uz * s + ux * c
          const ggx = (H(px + 3, pz) - H(px - 3, pz)) / 6, ggz = (H(px, pz + 3) - H(px, pz - 3)) / 6
          const dd = (Math.atan(Math.hypot(ggx, ggz)) * 180) / Math.PI
          if (Math.abs(dd - w) > 4) ok = false
        }
        if (!ok) continue
        if (o.rockNear(x, z, 25) || (() => { try { return o.treeNear(x, z, 12, -1, 0) } catch { return null } })()) continue
        found[w] = { x, z, ux, uz, deg: d }
      }
    }
  }
  return found
})
console.log('the slopes:', Object.entries(slopes).map(([w, s]) => `${w}° at ${Math.round(s.x)},${Math.round(s.z)} (${s.deg.toFixed(1)}°)`).join(' · '))

// OFF-ROAD RUNS: straight lines 150 m over open ground (no tree within 5 m of the line, no rock model), on the
// hand-baked outland's hummocks and knolls — found once
const lines = await p.evaluate((n) => {
  const o = window.__oth, out = []
  const ok = (x, z) => { try { return !o.treeNear(x, z, 5, -1, 0) && !o.rockNear(x, z, 6) } catch { return true } }
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let k = 0; k < 4000 && out.length < n; k++) {
    const x = 3516 + (rnd() - 0.5) * 2400, z = 5356 + (rnd() - 0.5) * 2400, a = rnd() * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a)
    let good = true, rise = 0, prev = o.height(x, z), rough = 0
    for (let d = 0; d <= 150 && good; d += 5) {
      const px = x + dx * d, pz = z + dz * d, h = o.height(px, pz)
      if (!ok(px, pz)) good = false
      rise = Math.max(rise, Math.abs(h - prev) / 5); rough += Math.abs(h - prev); prev = h
    }
    // not a cliff (≤ 25 % over 5 m), but not flat either: some shape to drive over
    if (!good || rise > 0.25 || rough < 6) continue
    out.push({ x, z, dx, dz, rough: +rough.toFixed(1) })
  }
  return out
}, Number(process.env.LINES || 6))
console.log('the off-road lines:', lines.map((l) => `${Math.round(l.x)},${Math.round(l.z)} (${l.rough} m up and down)`).join(' · '))
if (process.env.LINEDUMP) console.log(JSON.stringify(lines))

const results = []
for (const id of CARS) {
  const got = await p.evaluate(async (id) => { const o = window.__oth; try { await o.car.setCar(id); return o.car.id } catch (e) { return 'ERR ' + e.message } }, id)
  if (got !== id) { console.log(`\n— ${id}: could not load (${got})`); continue }
  console.log(`\n— ${id} —`)
  if (process.env.STATE) console.log('  state', JSON.stringify(await p.evaluate(() => { const c = window.__oth.car, b = c.sim.body, t = b.translation(); return { parked: c.parked, held: c.held, enabled: b.isEnabled(), type: b.bodyType(), y: +(t.y - window.__oth.height(t.x, t.z)).toFixed(2), x: Math.round(t.x), z: Math.round(t.z), sleeping: b.isSleeping(), loading: c.loading, settleT: c.settleT, driving: window.__oth.driving, onFoot: window.__oth.onFoot } })))
  const R = { id }

  if (TESTS.has('hill')) {
    for (const mode of ['auto', 'manual']) {
      for (const w of [10, 16, 22]) {
        const s = slopes[w]
        if (!s) continue
        await setManual(mode === 'manual')
        // the bottom of the run: 18 m down the fall line, nose uphill (up the gradient: +g)
        await place(s.x - s.ux * 18, s.z - s.uz * 18, headTo(s.ux, s.uz))
        // up it (manual: up to 2nd at 2.5 s — X, as a driver would), S to a stop, untouched 1.5 s
        const up = await run(`
          const f = window.__rec
          if (f.phase == null) f.phase = 0
          if (f.phase === 0) { if (${mode === 'manual'} && t > 1.6 && !f.x1) { f.x1 = true; f.press('KeyX') } if (${mode === 'manual'} && t > 2.6 && !f.x2) { f.x2 = true; f.press('KeyX') } if (t > 3.2) f.phase = 1; return ['KeyW'] }
          if (f.phase === 1) { if (Math.abs(sim.speed) < 0.25) { f.phase = 2; f.t2 = t } return ['KeyS'] }
          return []`, 9, 'const f = window.__rec; return f.phase === 2 && t - f.t2 > 1.5')
        await p.evaluate(() => { window.__rec.phase = null; window.__rec.x1 = window.__rec.x2 = false })
        const before = up.at(-1)
        const go = await run("return ['KeyW']", 5)
        const a0 = go[0], a1 = go.at(-1)
        const climbed = (a1[1] - a0[1]) * s.ux + (a1[3] - a0[3]) * s.uz
        const gearB = before?.[16], gearA = a1[16]
        const k = `${mode}${w}`
        R[`hill_${k}`] = climbed
        console.log(`  hill ${mode} ${s.deg.toFixed(0)}°: stopped in gear ${gearB}${before?.[17] === -1 ? ' (R)' : ''}; W 5 s → ${climbed.toFixed(1)} m up (gear ${gearA}, ${(a1[14] * 3.6).toFixed(0)} km/h, engine ${Math.round((a1[18] * 60) / (2 * Math.PI))} rpm)`)
      }
    }
    await setManual(false)
  }

  if (TESTS.has('drop')) {
    const [x, z] = [STRIP.x - sux * 150, STRIP.z - suz * 150]
    await p.evaluate((x, z, h) => { const o = window.__oth; window.__rec.script = () => []; o.car.placeAt(x, z, h) }, x, z, headTo(sux, suz))
    const st = await run('return []', 4)
    const ys = st.map((s) => s[2])
    let peaks = 0
    for (let i = 2; i < ys.length - 2; i++) if (ys[i] > ys[i - 1] && ys[i] >= ys[i + 1] && ys[i] - Math.min(...ys.slice(i, i + 20)) > 0.01) peaks++
    const yEnd = ys.at(-1)
    let settle = 0
    for (let i = ys.length - 1; i >= 0; i--) if (Math.abs(ys[i] - yEnd) > 0.01) { settle = st[i][0] - st[0][0]; break }
    const lifts = st.filter((s, i) => i > 10 && s[15] < 4).length
    R.dropBounces = peaks; R.dropSettle = settle
    console.log(`  drop: ${peaks} bounces, still in ${settle.toFixed(2)} s, wheels off the ground ${lifts} steps`)
  }

  if (TESTS.has('bump')) {
    // STANDING, a corner kicked (a 10 cm bump's worth under the front-left wheel: m × 0.55 m/s up at its hub), then
    // a side kick (a wheel dropping off a stone: the roll alone) — the body's free swings, nothing else moving it
    const [x, z] = [STRIP.x - sux * 200, STRIP.z - suz * 200]
    const out = []
    for (const [name, kick] of [['corner', 'const hp = sim.vc.wheelHardPoint(0) ?? sim.body.translation(); sim.body.applyImpulseAtPoint({ x: 0, y: sim.body.mass() * 0.55, z: 0 }, hp, true)'],
                                ['side', 'const m = sim.body.mass(), a = sim.vc.wheelHardPoint(0), c = sim.vc.wheelHardPoint(1); sim.body.applyImpulseAtPoint({ x: 0, y: m * 0.4, z: 0 }, a, true); sim.body.applyImpulseAtPoint({ x: 0, y: -m * 0.4, z: 0 }, c, true)']]) {
      await place(x, z, headTo(sux, suz), 3000)
      const st = await run('return []', 4, '', { kick })
      const vy = st.map((s) => s[5])
      const rollRate = st.map((s) => { const q = pose(s); return s[7] * q.fw[0] + s[8] * q.fw[1] + s[9] * q.fw[2] })
      const pitchRate = st.map((s) => { const q = pose(s); return s[7] * q.rt[0] + s[8] * q.rt[1] + s[9] * q.rt[2] })
      const swings = (xs, floor) => { let n = 0, last = 0; for (const v of xs) { if (Math.abs(v) < floor) continue; const sg = Math.sign(v); if (last && sg !== last) n++; last = sg } return n }
      const still = (xs, floor) => { for (let i = xs.length - 1; i >= 0; i--) if (Math.abs(xs[i]) > floor) return st[i][0] - st[0][0]; return 0 }
      const r = { heave: swings(vy, 0.03), roll: swings(rollRate, 0.03), pitch: swings(pitchRate, 0.03), still: Math.max(still(vy, 0.03), still(rollRate, 0.03), still(pitchRate, 0.03)), lean: deg(Math.max(...st.map((s) => Math.abs(pose(s).roll)))), air: st.filter((s) => s[15] < 4).length }
      R[`bump_${name}`] = r
      if (process.env.TRACE) console.log('   trace', name, st.filter((_, i) => i % 6 === 0).map((s) => `${(s[0] - st[0][0]).toFixed(1)}:y${s[2].toFixed(3)}:${(rollRate[st.indexOf(s)]).toFixed(3)}/${s[5].toFixed(3)}/${(pitchRate[st.indexOf(s)]).toFixed(3)}`).join(' '))
      out.push(`${name}: heave ${r.heave} roll ${r.roll} pitch ${r.pitch} swings, still in ${r.still.toFixed(2)} s, lean ${r.lean.toFixed(1)}°, ${r.air} steps a wheel up`)
    }
    console.log(`  bump (standing) — ${out.join(' · ')}`)
  }

  if (TESTS.has('speedbump')) {
    // A SPEED BUMP — a 12 cm board (Groups.Static: what the tyres and the body meet, as a rock's box) across the strip
    // at u = −150: crossed at 30, 50, 70 km/h, the gas held to the speed. After it: the body's bounces (its height
    // over the ground, from where it settles), its pitch swings, the most it's thrown up, wheels in the air, how long
    // till it's still
    const bu = -150, [bx, bz] = [STRIP.x + sux * bu, STRIP.z + suz * bu]
    if (process.env.NOBUMP) await p.evaluate(() => { window.__noBump = true })
    await p.evaluate((bx, bz, a) => {
      const sim = window.__oth.car.sim, W = sim.physics.world, R = sim.R
      if (window.__bump || window.__noBump) return
      const y = window.__oth.height(bx, bz)
      const body = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(bx, y + 0.12 - 0.1, bz).setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }))
      W.createCollider(R.ColliderDesc.cuboid(5, 0.1, 0.22).setCollisionGroups(((0x0002 & 0xffff) << 16) | 0xffff).setFriction(0.9), body)
      window.__bump = body
    }, bx, bz, sa)
    const res = []
    for (const kmh of [30, 50, 70]) {
      await place(STRIP.x - sux * 240, STRIP.z - suz * 240, headTo(sux, suz))
      const st = await run(`return sim.speed * 3.6 < ${kmh} ? ['KeyW'] : []`, 14, `const p = sim.body.translation(); return ((p.x - ${STRIP.x}) * ${sux} + (p.z - ${STRIP.z}) * ${suz}) > ${bu + 45}`)
      const u = (s) => (s[1] - STRIP.x) * sux + (s[3] - STRIP.z) * suz
      const i0 = st.findIndex((s) => u(s) > bu - 3)
      if (i0 < 0) { res.push(`${kmh}: never got there`); continue }
      const after = st.slice(i0)
      // the body's height over the ground under it (the map's), its settled value: the mean of the last 0.5 s
      const hs = await p.evaluate((pts) => pts.map(([x, y, z]) => y - window.__oth.height(x, z)), after.map((s) => [s[1], s[2], s[3]]))
      const tail = hs.slice(-30), base = tail.reduce((a, b) => a + b, 0) / tail.length
      const dev = hs.map((h) => h - base)
      let peaks = 0
      for (let i = 2; i < dev.length - 2; i++) if (dev[i] > dev[i - 1] && dev[i] >= dev[i + 1] && dev[i] > 0.015) peaks++
      const pitchRate = after.map((s) => { const q = pose(s); return s[7] * q.rt[0] + s[8] * q.rt[1] + s[9] * q.rt[2] })
      let sw = 0, last = 0
      for (const v of pitchRate) { if (Math.abs(v) < 0.08) continue; const g = Math.sign(v); if (last && g !== last) sw++; last = g }
      let still = 0
      for (let i = dev.length - 1; i >= 0; i--) if (Math.abs(dev[i]) > 0.015 || Math.abs(pitchRate[i]) > 0.08) { still = after[i][0] - after[0][0]; break }
      const up = Math.max(...dev), air = after.filter((s) => s[15] === 0).length, air2 = after.filter((s) => s[15] <= 2).length
      R[`sb${kmh}`] = { peaks, sw, still, up, air }
      res.push(`${kmh}: ${peaks} bounces, ${sw} pitch swings, thrown ${(up * 100).toFixed(0)} cm, all wheels up ${air} steps (≤2 wheels ${air2}), still in ${still.toFixed(2)} s`)
    }
    console.log(`  speed bump — ${res.join(' · ')}`)
  }

  if (TESTS.has('offroad')) {
    // each line at 50 km/h (the gas held to it): rollovers, the most lean, all four wheels up, two or fewer down
    let rolled = 0, air = 0, two = 0, lean = 0, hops = 0
    const notes = []
    for (const [i, l] of lines.entries()) {
      await place(l.x, l.z, headTo(l.dx, l.dz), 2000)
      const kmh = Number(process.env.KMH || 50)
      const st = await run(`return sim.speed * 3.6 < ${kmh} ? ['KeyW'] : []`, 13, `const p = sim.body.translation(); return Math.hypot(p.x - ${l.x}, p.z - ${l.z}) > 150`)
      const ups = st.map((s) => pose(s).up[1])
      const r = Math.min(...ups) < 0.3
      const a = st.filter((s) => s[15] === 0).length, t2 = st.filter((s) => s[15] <= 2).length
      const ln = deg(Math.max(...st.map((s) => Math.abs(pose(s).roll))))
      let hp = 0, wasAir = false
      for (const s of st) { const inAir = s[15] === 0; if (inAir && !wasAir) hp++; wasAir = inAir }
      if (r) rolled++
      air += a; two += t2; lean = Math.max(lean, ln); hops += hp
      notes.push(`${i}:${r ? 'ROLLED' : 'ok'} lean ${ln.toFixed(0)}° air ${a} hops ${hp}`)
    }
    R.offRolled = rolled; R.offAir = air; R.offTwo = two; R.offLean = lean; R.offHops = hops
    console.log(`  off-road ${lines.length} lines: rolled ${rolled}, all wheels up ${air} steps in ${hops} hops, ≤2 wheels ${two} steps, most lean ${lean.toFixed(0)}° — ${notes.join(' · ')}`)
  }

  if (TESTS.has('reset')) {
    let ok = 0, n = 0, bounces = 0
    const notes = []
    for (const w of [0, 12, 20, 28]) {
      const s = w === 0 ? { x: STRIP.x - sux * 100, z: STRIP.z - suz * 100, ux: 0, uz: 1 } : slopes[w === 12 ? 10 : w === 20 ? 22 : 28] ?? slopes[16]
      if (!s) continue
      for (const lie of ['roof', 'left', 'right']) {
        // across the fall line (nose along the contour), laid on its roof or a side, let lie
        const h = headTo(-s.uz, s.ux)
        await place(s.x, s.z, h, 1500)
        await p.evaluate((lie) => {
          const sim = window.__oth.car.sim, q = sim.body.rotation(), t = sim.body.translation()
          // the body turned about its own nose axis: π (roof) or ±π/2 (a side)
          const a = lie === 'roof' ? Math.PI : lie === 'left' ? Math.PI / 2 : -Math.PI / 2
          const fq = { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) }
          const m = { w: q.w * fq.w - q.x * fq.x - q.y * fq.y - q.z * fq.z, x: q.w * fq.x + q.x * fq.w + q.y * fq.z - q.z * fq.y, y: q.w * fq.y - q.x * fq.z + q.y * fq.w + q.z * fq.x, z: q.w * fq.z + q.x * fq.y - q.y * fq.x + q.z * fq.w }
          sim.body.setRotation(m, true); sim.body.setTranslation({ x: t.x, y: t.y + 1.2, z: t.z }, true)
        }, lie)
        await sleep(3000)
        const lay = await p.evaluate(() => { const r = window.__oth.car.sim.body.rotation(); return 1 - 2 * (r.x * r.x + r.z * r.z) })
        await p.evaluate(() => window.__oth.car.reset())
        const st = await run('return []', 4)
        const ups = st.map((s) => pose(s).up[1])
        const ys = st.map((s) => s[2])
        let pk = 0
        for (let i = 2; i < ys.length - 2; i++) if (ys[i] > ys[i - 1] && ys[i] >= ys[i + 1] && ys[i] - Math.min(...ys.slice(i, i + 20)) > 0.02) pk++
        const stands = ups.at(-1) > 0.75 && st.at(-1)[15] >= 3
        n++; if (stands) ok++; bounces += pk
        if (!stands || pk > 1) notes.push(`${w}° ${lie}: ${stands ? 'stood' : 'FELL'} (up ${ups.at(-1).toFixed(2)}, least ${Math.min(...ups).toFixed(2)}), ${pk} bounces`)
        void lay
      }
    }
    R.resetOk = ok / Math.max(1, n); R.resetBounce = bounces / Math.max(1, n)
    console.log(`  reset: stood ${ok} of ${n}, ${(bounces / Math.max(1, n)).toFixed(1)} bounces each${notes.length ? ' — ' + notes.join('; ') : ''}`)
  }

  if (TESTS.has('roll')) {
    const res = []
    for (const kmh of [40, 60, 80]) {
      const [x, z] = [STRIP.x - sux * 240, STRIP.z - suz * 240]
      await place(x, z, headTo(sux, suz))
      const st = await run(`
        const f = window.__rec
        if (f.tl == null) { if (sim.speed * 3.6 >= ${kmh}) f.tl = t; return ['KeyW'] }
        return t - f.tl < 2.5 ? ['KeyD'] : []`, 16, 'const f = window.__rec; return f.tl != null && t - f.tl > 4')
      const t0 = await p.evaluate(() => { const v = window.__rec.tl; window.__rec.tl = null; return v })
      if (t0 == null) { res.push(`${kmh}: never got there`); continue }
      const after = st.filter((s) => s[0] >= t0)
      const ups = after.map((s) => pose(s).up[1])
      const rolled = Math.min(...ups) < 0.3
      const lean = deg(Math.max(...after.map((s) => Math.abs(pose(s).roll))))
      const two = after.filter((s) => s[15] <= 2).length
      R[`roll${kmh}`] = rolled ? 1 : 0
      res.push(`${kmh}: ${rolled ? 'ROLLED' : 'stayed'} (lean ${lean.toFixed(0)}°, ${two} steps on two wheels)`)
    }
    console.log(`  full lock — ${res.join(' · ')}`)
  }
  results.push(R)
}
fs.writeFileSync(`${out}/issues.json`, JSON.stringify(results, null, 1))
await b.close()
