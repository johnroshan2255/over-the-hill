// INTO A WETLAND AT SPEED (2026-12-14 — the user: "144 to 2 fps … when I was coming fast towards this water place"):
// the car driven straight off the land into wetland pools at SPEED m/s, Chrome's profiler on; every frame over LONG ms
// told with what ran in it. node scripts/harness/wetplunge.mjs [out.json]
// env: RIVER (1: into the river and the streams instead — MapData.waterLevel), PORT (5201), SPEED (28), N (pools, 6), LONG (50), HEADFUL, QS (more switches), TIER (ultra)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const PORT = process.env.PORT || 5201, BASE = `http://localhost:${PORT}`, SPEED = Number(process.env.SPEED || 28), N = Number(process.env.N || 6), LONG = Number(process.env.LONG || 50)
const out = process.argv[2] || 'wetplunge.json'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: process.env.HEADFUL ? false : 'new', protocolTimeout: 3600000, args: ['--window-size=1600,900', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const p = await b.newPage()
await p.setViewport({ width: 1600, height: 900 })
const errs = []
p.on('pageerror', (e) => errs.push(String(e.message)))
await p.goto(`${BASE}/?save=0&tier=${process.env.TIER || 'ultra'}&dpr=fixed&sound=0&hour=12&time=0&weather=clear&tour=0&tips=0&solorace=0&intro=0&companion=off${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
await sleep(4000)
// the pools: a wetland's water with 260 m of dry, gentle, road-free land before it (no water, no steep) on a straight line
const runs = await p.evaluate((N, RIVER) => {
  const o = window.__oth, m = typeof o.map === 'function' ? o.map() : o.map, H = (x, z) => o.height(x, z)
  const found = []
  const W = m.meta.water, cand = []
  if (RIVER) { for (const L of [W.river, ...(W.streams ?? [])]) for (let i = 0; i < L.x.length; i += 6) cand.push([L.x[i], L.z[i]]) }
  else for (let gz = -2600; gz <= 2600; gz += 97) for (let gx = -2600; gx <= 2600; gx += 97) cand.push([gx, gz])
  for (const [gx, gz] of cand) {
    if (found.length >= N * 4) break
    const wl = (x, z, a) => RIVER ? (m.lakeAt(x, z) === null ? m.waterLevel(x, z) : null) : m.wetLevel(x, z, a)
    if (wl(gx, gz, 0) === null) continue
    for (let a = 0; a < 8; a++) {
      const h = (a / 8) * Math.PI * 2, ux = Math.sin(h), uz = Math.cos(h)
      // (from the pool back along the line: the first dry point, then 260 m dry and gentle)
      let e = 0
      while (e < 120 && wl(gx + ux * e, gz + uz * e, -0.2) !== null) e += 4
      if (e >= 120) continue
      let ok = true
      for (let s = e + 6; s < e + 266 && ok; s += 6) {
        const x = gx + ux * s, z = gz + uz * s
        if (m.waterAt(x, z) !== null || m.wetLevel(x, z, -0.2) !== null || Math.abs(H(x + ux * 3, z + uz * 3) - H(x - ux * 3, z - uz * 3)) > 1.2) ok = false
      }
      if (!ok) continue
      found.push({ pool: [Math.round(gx), Math.round(gz)], from: [Math.round(gx + ux * (e + 260)), Math.round(gz + uz * (e + 260))], edge: e })
      break
    }
  }
  // (spread out: one a 600 m)
  const pick = []
  for (const f of found) if (!pick.some((q) => Math.hypot(q.pool[0] - f.pool[0], q.pool[1] - f.pool[1]) < 600)) pick.push(f)
  return pick.slice(0, N)
}, N, !!process.env.RIVER)
console.log(`${runs.length} pools, ${SPEED} m/s, a long frame ≥ ${LONG} ms`)
const cdp = await p.target().createCDPSession()
await cdp.send('Profiler.enable')
await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
const all = []
for (const R of runs) {
  await p.evaluate((R) => { const o = window.__oth, c = o.car; c.damage?.repair?.(); c.placeAt(R.from[0], R.from[1], Math.atan2(-(R.pool[0] - R.from[0]), -(R.pool[1] - R.from[1]))) }, R)
  await sleep(5000)
  await cdp.send('Profiler.start')
  const t0 = await p.evaluate(() => performance.now())
  const r = await p.evaluate(async (R, SPEED) => {
    const o = window.__oth, car = o.car, T = { x: R.pool[0], z: R.pool[1] }
    car.pilot = (dt, sim) => {
      const t = sim.body.translation(), v = Math.abs(sim.speed)
      let err = Math.atan2(-(T.x - t.x), -(T.z - t.z)) - sim.heading
      err = Math.atan2(Math.sin(err), Math.cos(err))
      const c = sim.controls
      c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = false; c.handbrake = false
      c.steer = Math.max(-1, Math.min(1, -err * 2.2)); c.throttle = v < SPEED ? 1 : 0; c.brake = false
      return true
    }
    const fr = [], T0 = performance.now()
    await new Promise((res) => { let last = T0; const f = (now) => { const c = car.pos; fr.push([now, now - last, Math.round(c.x), Math.round(c.z), Math.round(Math.abs(car.sim?.speed ?? 0) * 3.6), o.map ? 0 : 0]); last = now; if (now - T0 < 16000) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
    car.pilot = null
    const s = car.sim; if (s) { s.controls.throttle = 0; s.controls.brake = true }
    const m = typeof o.map === 'function' ? o.map() : o.map
    const inWater = fr.findIndex((q) => m.wetLevel(q[2], q[3], 0) !== null || m.waterLevel(q[2], q[3]) !== null)
    const L = fr.at(-1), near = Math.min(...fr.map((q) => Math.hypot(q[2] - T.x, q[3] - T.z)))
    return { fr, inWater, top: Math.max(...fr.map((q) => q[4])), end: [L[2], L[3]], near: Math.round(near), wetEnd: m.wetLevel(L[2], L[3], -0.3), y: +car.pos.y.toFixed(1), drowned: m.drowned(L[2], L[3]) }
  }, R, SPEED)
  const { profile } = await cdp.send('Profiler.stop')
  // (the samples' times, on the page's clock: the profile's startTime is µs on the same monotonic clock as performance.now's origin + the page's)
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]))
  const name = (n) => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url.split('/src/')[1] ?? n.callFrame.url.split('/').pop() ?? '').split('?')[0]}:${n.callFrame.lineNumber + 1}`
  const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  let t = profile.startTime; const samp = profile.samples.map((id, i) => { t += profile.timeDeltas[i]; return [t / 1000, id] })
  const off = samp.length ? r.fr[0][0] - (samp[0][0] - (samp[0][0] - profile.startTime / 1000)) : 0
  const long = r.fr.filter((q) => q[1] >= LONG)
  const fr0 = r.fr[0][0], p0 = profile.startTime / 1000   // (the profile starts ~ when the drive starts: aligned on the drive's first frame)
  const longs = long.map((q) => {
    const a = q[0] - q[1] - fr0 + (t0 - t0), bEnd = q[0] - fr0
    const self = {}, inc = {}
    for (const [ts, id] of samp) { const rel = ts - p0 - (fr0 - t0); if (rel < a - 5 || rel > bEnd + 5) continue; const n = nodes.get(id); self[name(n)] = (self[name(n)] || 0) + 0.5; let k = id; const seen = new Set(); while (k != null) { const nn = nodes.get(k), nm = name(nn); if (!seen.has(nm)) { inc[nm] = (inc[nm] || 0) + 0.5; seen.add(nm) } k = parent.get(k) } }
    const top = (o) => Object.entries(o).filter(([k]) => !/^\(root\)|^\(program\)|^\(idle\)/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(1)}`)
    return { ms: Math.round(q[1]), at: [q[2], q[3]], kmh: q[4], afterWater: r.inWater >= 0 ? Math.round(q[0] - r.fr[r.inWater][0]) : null, self: top(self), inc: top(inc) }
  })
  const dts = r.fr.map((q) => q[1]).sort((x, y) => x - y)
  const one = { pool: R.pool, top: r.top, inWater: r.inWater >= 0, p50: +dts[dts.length >> 1].toFixed(1), p99: +dts[Math.floor(dts.length * 0.99)].toFixed(1), worst: Math.round(dts.at(-1)), longs }
  all.push(one)
  console.log(`pool (${R.pool}) top ${r.top} km/h, ${one.inWater ? 'into the water' : 'NOT in the water'} (closest ${r.near} m, ended at ${r.end} y ${r.y}, water there ${r.wetEnd}, drowned ${r.drowned}) · p50 ${one.p50} p99 ${one.p99} worst ${one.worst} ms · ${longs.length} long`)
  for (const L of longs) console.log(`   ${L.ms} ms at (${L.at}) ${L.kmh} km/h${L.afterWater !== null ? `, ${L.afterWater} ms after the water` : ''}\n      self: ${L.self.join(' · ')}\n      incl: ${L.inc.join(' · ')}`)
}
fs.writeFileSync(out, JSON.stringify({ all, errs }, null, 1))
if (errs.length) console.log('page errors:', errs.slice(0, 5))
await b.close()
