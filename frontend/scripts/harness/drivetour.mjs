// drivetour.mjs [out.json] — THE WHOLE MAP DRIVEN, NOT CARRIED (2026-12-07 — the user: "drive all the map and mark the
// fps drops and the places, then fix them; maybe it's caused by something else, so check a place drops twice; with the
// companion and without, him in a different car, and in co-op"). waytour.mjs carries the car (placeAt each frame) and
// the autopilot crawls (~150 m a minute); here a DRIVER of the harness's own takes the controls (Vehicle.pilot — as the
// autopilot does) and drives every valley track and outland road AT SPEED with the real physics: it looks ahead along
// the way, slows for its bends (SPEED m/s on the straights), and when it's stuck, rolled or off the way it is put back on
// the line further on (a RESET — the 3 s after one aren't counted: the teleport's own streaming). Chrome's profiler on;
// a frame of LONG ms or more is a DROP — where (the way, the metre along it, x z), how fast, and the game's functions in it.
//   node scripts/harness/drivetour.mjs out.json   env: SET (all | tracks | roads) SHARD (i/n: every n-th way from i)
//        (each way begun repaired and FULL — a tank lasts ~30 min: a long tour ran dry and was "stuck" every 30 m, 2026-12-14)
//        SPEED (22) LONG (25) DEV (pc | phone) CPU (1) PORT (5200) QS PLAIN (1: the player's own settings — sound, tips…)
//        WAYS (0,5,9) AGAIN (drops.json: drive only a stretch round each drop of that run — FROM 250 m before to 120 m after)
//        COMPCAR (1: the companion in his own car, following) HEADFUL (1: a real window) REVERSE (1: the last way first) COOP (n: a room of n — the server on :5280)
//        VSYNC (1: Chrome's vsync and frame limit kept — on a Mac uncapped, Metal runs out of drawables every ~300 ms: a
//        ~57 ms frame parked or driving, getCurrentTexture / submit waiting, not the game's; with vsync none — 2026-12-07)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const file = process.argv[2] || 'drivetour.json'
const SET = process.env.SET || 'all', SPEED = Number(process.env.SPEED || 22), LONG = Number(process.env.LONG || 25)
const DEV = process.env.DEV || 'pc', PHONE = DEV === 'phone', CPU = Number(process.env.CPU || (PHONE ? 4 : 1))
const [SI, SN] = (process.env.SHARD || '0/1').split('/').map(Number)
const CHROME = process.env.CHROME ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const [W, H] = PHONE ? [800, 450] : [1600, 900]
const BASE = `http://localhost:${process.env.PORT || 5200}`
const COOP = Number(process.env.COOP || 0)
async function open(acct, world) {
  const args = [`--use-angle=${ANGLE}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', `--window-size=${W},${H}`, '--ignore-gpu-blocklist']
  if (!PHONE && !process.env.VSYNC) args.push('--disable-gpu-vsync', '--disable-frame-rate-limit')
  const b = await puppeteer.launch({ executablePath: CHROME, headless: process.env.HEADFUL ? false : 'new', protocolTimeout: 3600000, args })
  const p = await b.newPage()
  if (PHONE) await p.setUserAgent('Mozilla/5.0 (Linux; Android 13; SM-A346E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36')
  await p.setViewport({ width: W, height: H, deviceScaleFactor: PHONE ? 2 : 1, isMobile: PHONE, hasTouch: PHONE })
  const errs = []; p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
  if (acct) await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?save=0${world ? '&coop=' + world : ''}${process.env.PLAIN ? '' : '&sound=0&hour=12&time=0&weather=clear&tour=0&tips=0&solorace=0'}${PHONE ? '' : '&tier=ultra&dpr=fixed'}${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
  if (world) await p.waitForFunction(() => window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 600000, polling: 1000 })
  if (process.env.WAITO !== '0') await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 900000, polling: 1000 })
  await sleep(2000)
  const cdp = await p.createCDPSession()
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: PHONE ? 1000 : 250 })
  return { b, p, cdp, errs }
}
// CO-OP (COOP=n): a room of n — each in a browser of their own, one invite world —, all driving the same way at once
// in a convoy 30 m apart (each draws the others' cars, close behind or ahead, and is profiled on its own)
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
const NAMES = ['Asha', 'Ravi', 'Meera', 'Kabir']
let accts = [], world = null
if (COOP) {
  for (const n of NAMES.slice(0, COOP)) accts.push(await api('POST', '/v1/players', { name: n }))
  const W = await api('POST', '/v1/worlds', { name: 'Drive test', visibility: 'invite' }, accts[0].token)
  for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
  world = W.id
}
const pages = []
for (let k = 0; k < Math.max(1, COOP); k++) pages.push(await open(accts[k], world))   // (one by one: loads at once starve each other)
let { b, p, cdp, errs } = pages[0]
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { for (const q of pages) try { await q.b.close() } catch {} process.exit(130) })
if (COOP) { await sleep(4000); console.log('each page sees', (await Promise.all(pages.map((q) => q.p.evaluate(() => window.__oth.coop.remotes.occupied().length)))).join(', '), 'others') }
const all = await p.evaluate(() => {
  const m = window.__oth.world.map.meta
  return [...m.trails.lines.map((l, i) => ({ id: `track ${i}`, l })), ...(m.outland?.trails?.lines ?? []).map((l, i) => ({ id: `road ${i}`, l }))]
})
// (each way as points every 2 m)
const dense = (L) => { const pts = []; for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az); for (let s = 0; s < d; s += 2) pts.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)]) } if (L.length) pts.push(L.at(-1)); return pts }
let jobs
if (process.env.AGAIN) {
  // (a stretch round each drop of an earlier run: from 250 m before it to 120 m after — the same way, the same direction)
  const prev = JSON.parse(fs.readFileSync(process.env.AGAIN, 'utf8'))
  const seen = new Set()
  jobs = []
  for (const d of prev.drops) {
    const k = `${d.way}/${Math.round(d.i / 60)}`
    if (seen.has(k)) continue
    seen.add(k)
    const w = all.find((q) => q.id === d.way), pts = dense(w.l)
    jobs.push({ id: d.way, pts: pts.slice(Math.max(0, d.i - 125), d.i + 60), from: d })
  }
} else {
  const set = all.filter((w) => SET === 'all' || (SET === 'tracks' ? w.id.startsWith('track') : w.id.startsWith('road')))
  const want = process.env.WAYS ? new Set(process.env.WAYS.split(',').map(Number)) : null
  jobs = set.map((w, i) => ({ id: w.id, i, pts: dense(w.l) })).filter((j) => (want ? want.has(j.i) : j.i % SN === SI) && j.pts.length > 20)
  // (REVERSE=1: the set's last way first — a second tour from the other end, the two meeting in the middle)
  if (process.env.REVERSE) jobs.reverse()
}
console.log(`${jobs.length} ${process.env.AGAIN ? 'stretches round the drops of ' + process.env.AGAIN : `ways (${SET}, shard ${SI}/${SN})`}, ${SPEED} m/s, a drop ≥ ${LONG} ms${CPU > 1 ? `, CPU ×${CPU}` : ''}`)
const name = (n) => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url.split('/src/')[1] ?? n.callFrame.url.split('/').pop() ?? '').split('?')[0]}:${n.callFrame.lineNumber + 1}`
const total = { byGame: {}, bySelf: {}, frames: 0, drops: 0, km: 0, resets: 0 }, per = [], drops = []
const add = (m, k, v) => { m[k] = (m[k] ?? 0) + v }
const t0 = Date.now()
async function drive(P, job, k) {
  let { b, p, cdp, errs } = P
  const who = COOP ? ` [${NAMES[k]}]` : '', lead = COOP ? (COOP - 1 - k) * 15 : 0
  let r, profile, tp
  try {
    await p.evaluate((pts, lead) => { const o = window.__oth, a = pts[Math.min(lead, pts.length - 6)], q = pts[Math.min(lead + 4, pts.length - 1)]; o.car.damage?.repair?.(); if (o.fuel) o.fuel.level = 1; o.car.placeAt(a[0], a[1], Math.atan2(-(q[0] - a[0]), -(q[1] - a[1]))) }, job.pts, lead) // (a wrecked car can't drive: whole again at each way's start — damage is on in the player's settings)
    // (COMPCAR=1: the companion out of your car and off to HIS OWN — brought within 80 m of him: he drives after you)
    if (process.env.COMPCAR) await p.evaluate(() => { const c = window.__oth.companion; if (c) { if (c.mode === 'passenger') c.outOfYours?.(); c.mode = 'toCar' } })
    await sleep(4000)
    if (process.env.TRACE) await p.tracing.start({ path: `${process.env.TRACE}_${job.id.replace(' ', '')}_${k}.json`, categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'v8', 'v8.execute', 'blink.user_timing', 'gpu', 'gpu.service', 'toplevel', 'cc', 'viz', 'disabled-by-default-gpu.service', 'blink.console', 'netlog'] })
    await cdp.send('Profiler.start')
    tp = await p.evaluate(() => { performance.mark('drv0'); return performance.now() })
    r = await p.evaluate(async (pts, SPEED, LEAD, COMPCAR) => {
      const o = window.__oth, car = o.car
      let idx = LEAD, resetAt = -1e9, bestIdx = 0, bestT = 0, rolled = 0
      const ts = [], where = [], resets = [], stuckAt = []
      // THE DRIVER: look ahead along the way, the wheel against the heading's error (the autopilot's −2.2), slowing for
      // what's ahead's bend
      car.pilot = (dt, sim) => {
        const t = sim.body.translation()
        let bi = idx, bd = 1e18
        for (let i = Math.max(0, idx - 5); i < Math.min(pts.length, idx + 60); i++) { const d = (pts[i][0] - t.x) ** 2 + (pts[i][1] - t.z) ** 2; if (d < bd) { bd = d; bi = i } }
        idx = bi
        const v = Math.abs(sim.speed), P = pts[Math.min(pts.length - 1, idx + Math.round((5 + 0.55 * v) / 2))]
        let err = Math.atan2(-(P[0] - t.x), -(P[1] - t.z)) - sim.heading
        err = Math.atan2(Math.sin(err), Math.cos(err))
        let bend = 0
        for (let k = 0; k < 3; k++) {
          const a = pts[Math.min(pts.length - 1, idx + k * 8)], b = pts[Math.min(pts.length - 1, idx + k * 8 + 8)], c = pts[Math.min(pts.length - 1, idx + k * 8 + 16)]
          const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]), h2 = Math.atan2(c[0] - b[0], c[1] - b[1])
          bend = Math.max(bend, Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))))
        }
        const target = Math.max(7, SPEED - bend * 30)
        const c = sim.controls
        c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = false; c.handbrake = false
        c.steer = Math.max(-1, Math.min(1, -err * 2.2))
        const over = v - target
        c.throttle = over < 0 ? Math.min(1, -over * 0.4 + 0.35) : 0
        c.brake = over > 1.5
        return true
      }
      const T0 = performance.now(), cap = (pts.length * 2 / 8 + 20) * 1000
      await new Promise((res) => {
        const f = (now) => {
          const sim = car.sim, c = car.pos
          ts.push(now); where.push([Math.round(c.x), Math.round(c.z), Math.round(Math.abs(sim?.speed ?? 0) * 3.6), idx])
          if (idx > bestIdx + 1) { bestIdx = idx; bestT = now }
          // (COMPCAR: kept off to his own car while you pull away — once you're moving he can't board, and follows in it)
          if (COMPCAR && now - T0 < 2500) { const cp = o.companion; if (cp && cp.mode !== 'toCar' && cp.mode !== 'car') { if (cp.mode === 'passenger' || cp.mode === 'climbing') cp.outOfYours?.(); cp.mode = 'toCar' } }
          const q = sim?.body.rotation(), upY = q ? 1 - 2 * (q.x * q.x + q.z * q.z) : 1
          rolled = upY < 0.4 ? rolled + 1 : 0
          const off = Math.hypot(pts[idx][0] - c.x, pts[idx][1] - c.z)
          // stuck (no progress for 4 s), rolled (half a second), or off the way (25 m): put back on the line, further on
          if (now - resetAt > 2000 && (now - bestT > 4000 || rolled > 30 || off > 25)) {
            stuckAt.push([Math.round(c.x), Math.round(c.z), now - bestT > 4000 ? 'stuck' : rolled > 30 ? 'rolled' : 'off', Math.max(idx, bestIdx) * 2])
            const j = Math.min(pts.length - 2, Math.max(idx, bestIdx) + 15), q2 = pts[Math.min(pts.length - 1, j + 3)]
            car.placeAt(pts[j][0], pts[j][1], Math.atan2(-(q2[0] - pts[j][0]), -(q2[1] - pts[j][1])))
            idx = bestIdx = j; bestT = resetAt = now; resets.push(now)
          }
          if (idx < pts.length - 4 && now - T0 < cap) requestAnimationFrame(f); else res()
        }
        requestAnimationFrame(f)
      })
      car.pilot = null
      const sim = car.sim; if (sim) { sim.controls.throttle = 0; sim.controls.brake = true; sim.controls.steer = 0 }
      return { ts, where, resets, stuckAt, done: idx >= pts.length - 4 }
    }, job.pts, SPEED, lead, !!process.env.COMPCAR)
    ;({ profile } = await cdp.send('Profiler.stop'))
    if (process.env.TRACE) { await p.tracing.stop(); fs.writeFileSync(`${process.env.TRACE}_${job.id.replace(' ', '')}_${k}.frames.json`, JSON.stringify({ tp, ts: r.ts, where: r.where })) }
  } catch (e) {
    console.log(`${job.id}${who}: the page died (${String(e.message).slice(0, 100)})${COOP ? '' : ' — a new browser'}`)
    if (!COOP) { try { await b.close() } catch {} Object.assign(P, await open()) }
    return
  }
  const ts = r.ts, mine = []
  const afterReset = (t) => r.resets.some((x) => t >= x && t - x < 3000)
  let km = 0
  for (let i = 1; i < ts.length; i++) {
    km += Math.hypot(r.where[i][0] - r.where[i - 1][0], r.where[i][1] - r.where[i - 1][1]) < 30 ? Math.hypot(r.where[i][0] - r.where[i - 1][0], r.where[i][1] - r.where[i - 1][1]) / 1000 : 0
    if (ts[i] - ts[0] > 1000 && ts[i] - ts[i - 1] >= LONG && !afterReset(ts[i])) mine.push([ts[i - 1], ts[i], r.where[i]])
  }
  const dts = ts.slice(1).map((t, i) => t - ts[i]).sort((a, c) => a - c)
  const nodes = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  let t = profile.startTime
  const each = mine.map(() => ({})), eachSelf = mine.map(() => ({}))
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i]
    const pt = tp + (t - profile.startTime) / 1000, di = mine.findIndex(([a, c]) => pt > a && pt <= c)
    if (di < 0) continue
    const n = nodes.get(profile.samples[i]), dt = (profile.timeDeltas[i + 1] ?? 250) / 1000
    let g = n.callFrame.functionName === '(garbage collector)' ? '(garbage collector)' : '(native)'
    for (let id = n.id; id !== undefined; id = parent.get(id)) { const c = nodes.get(id); if (c.callFrame.url.includes('/src/')) { g = name(c); break } }
    add(total.byGame, g, dt); add(total.bySelf, name(n), dt); add(each[di], g, dt); add(eachSelf[di], name(n), dt)
  }
  const T = Date.now()
  for (const [kk, d] of mine.entries()) {
    const top = Object.entries(each[kk]).sort((a, c) => c[1] - a[1]).slice(0, 4).map(([f, v]) => `${f} ${v.toFixed(0)}`)
    const self = Object.entries(eachSelf[kk]).sort((a, c) => c[1] - a[1]).slice(0, 4).map(([f, v]) => `${f} ${v.toFixed(0)}`)
    drops.push({ self, who: who.trim(), way: job.id, i: (job.from ? Math.max(0, job.from.i - 125) : 0) + d[2][3], ms: Math.round(d[1] - d[0]), x: d[2][0], z: d[2][1], kmh: d[2][2], t: T, top, again: job.from ? `${job.from.ms} ms at (${job.from.x}, ${job.from.z})` : undefined })
  }
  total.frames += ts.length; total.drops += mine.length; total.km += km; total.resets += r.resets.length
  per.push({ who: who.trim(), id: job.id, km, frames: ts.length, p50: dts[dts.length >> 1], p99: dts[Math.floor(dts.length * 0.99)], worst: dts.at(-1), drops: mine.length, resets: r.resets.length, stuckAt: r.stuckAt, done: r.done })
  const comp = await p.evaluate(() => window.__oth.companion?.mode ?? null).catch(() => null)
  console.log(`${job.id.padEnd(9)}${who} ${km.toFixed(2)} km${r.done ? '' : ' (cut short)'}  p50 ${dts[dts.length >> 1]?.toFixed(1)} p99 ${dts[Math.floor(dts.length * 0.99)]?.toFixed(1)} worst ${dts.at(-1)?.toFixed(0)} ms · ${mine.length} drops · ${r.resets.length} resets${job.from ? ` — again round ${job.from.ms} ms at (${job.from.x}, ${job.from.z})` : ''}  ${comp ? ` · the companion: ${comp}` : ''}  (${((Date.now() - t0) / 60000).toFixed(1)} min)`)
  for (const d of drops.filter((q) => q.who === who.trim() && q.way === job.id && q.t === T)) console.log(`     ${String(d.ms).padStart(4)} ms at (${d.x}, ${d.z}) ${d.kmh} km/h, ${d.i * 2} m along — ${d.top.join(' · ')}
            self: ${d.self.join(' · ')}`)
  fs.writeFileSync(file, JSON.stringify({ total, per, drops, errs: pages.flatMap((q) => q.errs) }, null, 1))
}
for (const job of jobs) await Promise.all(pages.map((P, k) => drive(P, job, k)))
for (const q of pages) await q.b.close()
const worst = (m, k) => Object.entries(m).sort((a, c) => c[1] - a[1]).slice(0, k)
console.log(`\n${total.km.toFixed(1)} km, ${total.frames} frames, ${total.drops} drops ≥ ${LONG} ms (${(100 * total.drops / Math.max(1, total.frames)).toFixed(4)} %), ${total.resets} resets`)
console.log('in the drops, by the game\'s function:'); for (const [k, v] of worst(total.byGame, 25)) console.log(`  ${v.toFixed(0).padStart(6)} ms  ${k}`)
console.log('… by what ran (self):'); for (const [k, v] of worst(total.bySelf, 20)) console.log(`  ${v.toFixed(0).padStart(6)} ms  ${k}`)
if (errs.length) console.log('page errors:', errs.slice(0, 5).join(' | '))
