// waytour.mjs [out.json] — EVERY WAY ON THE MAP, on a phone's CPU (2026-11-30): the valley's tracks and the outland's
// roads (SET), the car carried along each at SPEED m/s from the moment the outland's woods are in, Chrome's profiler on
// for each way; every frame's time kept. A frame over LONG ms is a DROP: its samples summed by the game's own function
// (the nearest on the stack in src/) and by what ran (self) — per way and over the whole map. The worst ways and the
// worst functions printed; everything to out.json.
//   node scripts/harness/waytour.mjs drops.json   env: SET (all | tracks | roads) SPEED (30) CPU (4) LONG (70)
//        WAYS (all | 0,5,9 — indices into the set) DEV (phone | pc) QS PORT (5200) INTERVAL (1000 µs) REPEAT (1)
//        NOWAIT (1: drive while the outland's woods are still being placed)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const file = process.argv[2] || 'waytour.json'
const SET = process.env.SET || 'all', SPEED = Number(process.env.SPEED || 30), CPU = Number(process.env.CPU || 4), LONG = Number(process.env.LONG || 70)
const DEV = process.env.DEV || 'phone', PHONE = DEV === 'phone'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function open() {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 3600000,
    args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--window-size=${PHONE ? '800,450' : '1600,900'}`, '--ignore-gpu-blocklist', ...(PHONE ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit'])] })
  const p = await b.newPage()
  if (PHONE) {
    await p.setUserAgent('Mozilla/5.0 (Linux; Android 13; SM-A346E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36')
    await p.setViewport({ width: 800, height: 450, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  } else await p.setViewport({ width: 1600, height: 900 })
  p.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&sound=0&hour=12&time=0&weather=clear&tour=0&tips=0${PHONE ? '' : '&tier=ultra&dpr=fixed'}${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
  // (NOWAIT=1: driven at once, the outland's woods still being placed a few ms a frame under the throttle — as a
  //  phone's player drives in the first minutes; else they're waited for, at the PC's full speed)
  if (!process.env.NOWAIT) await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 900000, polling: 1000 })
  const cdp = await p.createCDPSession()
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: Number(process.env.INTERVAL || 1000) })
  return { b, p, cdp }
}
let { b, p, cdp } = await open()
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { try { await b.close() } catch {} process.exit(130) })
const ways = await p.evaluate((SET) => {
  const m = window.__oth.world.map.meta
  const sets = { tracks: m.trails.lines.map((l, i) => ({ id: `track ${i}`, l })), roads: (m.outland?.trails?.lines ?? []).map((l, i) => ({ id: `road ${i}`, l })) }
  return SET === 'all' ? [...sets.tracks, ...sets.roads] : sets[SET]
}, SET)
const want = process.env.WAYS ? new Set(process.env.WAYS.split(',').map(Number)) : null
console.log(`${ways.length} ways (${SET}), ${SPEED} m/s, CPU ×${CPU}, drops over ${LONG} ms`)
const name = (n) => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url.split('/src/')[1] ?? n.callFrame.url.split('/').pop() ?? '').split('?')[0]}:${n.callFrame.lineNumber + 1}`
const total = { byGame: {}, bySelf: {}, frames: 0, drops: 0, km: 0 }, per = []
const add = (m, k, v) => { m[k] = (m[k] ?? 0) + v }
const t0 = Date.now()
// (REPEAT=n: each way driven n times running — a drop only the first time is something made once: a shader, an upload)
const REPEAT = Number(process.env.REPEAT || 1)
for (const [wi, w] of ways.flatMap((w, i) => Array.from({ length: REPEAT }, () => [i, w]))) {
  if (want && !want.has(wi)) continue
  let r, profile
  try {
    await p.evaluate((L) => { const o = window.__oth, a = L[0], q = L[Math.min(3, L.length - 1)]; o.car.placeAt(a[0], a[1], Math.atan2(-(q[0] - a[0]), -(q[1] - a[1]))) }, w.l)
    await sleep(4000)
    await cdp.send('Profiler.start')
    const tp = await p.evaluate(() => performance.now())
    r = await p.evaluate(async (L, speed) => {
      const o = window.__oth, pts = []
      for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az); for (let s = 0; s < d; s += 1) pts.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)]) }
      if (pts.length < 40) return { ts: [], km: 0 }
      const at = (d) => pts[Math.min(pts.length - 1, Math.max(0, Math.floor(d)))], head = (d) => { const a = at(d), q = at(d + 8); return Math.atan2(-(q[0] - a[0]), -(q[1] - a[1])) }
      const ts = [], where = [], T = ((pts.length - 10) / speed) * 1000, t0 = performance.now()
      await new Promise((res) => { const f = () => { const now = performance.now(), d = ((now - t0) / 1000) * speed, q = at(d); ts.push(now); where.push([Math.round(q[0]), Math.round(q[1])]); o.car.placeAt(q[0], q[1], head(d)); if (now - t0 < T) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
      return { ts, where, km: pts.length / 1000 }
    }, w.l, SPEED)
    ;({ profile } = await cdp.send('Profiler.stop'))
    r.tp = tp
  } catch (e) {
    console.log(`${w.id}: the page died (${String(e.message).slice(0, 80)}) — a new browser`)
    try { await b.close() } catch {}
    ;({ b, p, cdp } = await open())
    continue
  }
  const ts = r.ts, drops = []
  // (not the way's first second: the profiler's own start lands there)
  for (let i = 1; i < ts.length; i++) if (ts[i] - ts[0] > 1000 && ts[i] - ts[i - 1] >= LONG) drops.push([ts[i - 1], ts[i], r.where[i]])
  const dts = ts.slice(1).map((t, i) => t - ts[i]).sort((a, c) => a - c)
  // the samples inside the drops
  const nodes = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  let t = profile.startTime
  const wGame = {}, wSelf = {}
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i]
    const pt = r.tp + (t - profile.startTime) / 1000
    if (!drops.some(([a, c]) => pt > a && pt <= c)) continue
    const n = nodes.get(profile.samples[i]), dt = (profile.timeDeltas[i + 1] ?? 1000) / 1000
    let g = '(no game frame)'
    for (let id = n.id; id !== undefined; id = parent.get(id)) { const c = nodes.get(id); if (c.callFrame.url.includes('/src/')) { g = name(c); break } }
    add(wGame, g, dt); add(wSelf, name(n), dt); add(total.byGame, g, dt); add(total.bySelf, name(n), dt)
  }
  total.frames += ts.length; total.drops += drops.length; total.km += r.km
  const top = Object.entries(wGame).sort((a, c) => c[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' · ')
  per.push({ id: w.id, km: r.km, frames: ts.length, p50: dts[dts.length >> 1], p95: dts[Math.floor(dts.length * 0.95)], worst: dts.at(-1), drops: drops.map(([a, c, at]) => [Math.round(c - a), at]), game: wGame })
  console.log(`${w.id.padEnd(9)} ${r.km.toFixed(2)} km  p50 ${dts[dts.length >> 1]?.toFixed(0)} p95 ${dts[Math.floor(dts.length * 0.95)]?.toFixed(0)} worst ${dts.at(-1)?.toFixed(0)} ms · ${drops.length} drops${drops.length ? ' — ' + top : ''}  (${((Date.now() - t0) / 60000).toFixed(1)} min)`)
  fs.writeFileSync(file, JSON.stringify({ total, per }, null, 1))
}
await b.close()
const worst = (m, k) => Object.entries(m).sort((a, c) => c[1] - a[1]).slice(0, k)
console.log(`\n${total.km.toFixed(1)} km, ${total.frames} frames, ${total.drops} drops over ${LONG} ms`)
console.log('in the drops, by the game\'s function:'); for (const [k, v] of worst(total.byGame, 25)) console.log(`  ${v.toFixed(0).padStart(6)} ms  ${k}`)
console.log('… by what ran (self):'); for (const [k, v] of worst(total.bySelf, 20)) console.log(`  ${v.toFixed(0).padStart(6)} ms  ${k}`)
console.log('the worst ways:'); for (const w of [...per].sort((a, c) => c.drops.length - a.drops.length).slice(0, 15)) console.log(`  ${w.id.padEnd(9)} ${w.drops.length} drops, worst ${w.worst?.toFixed(0)} ms, at ${w.drops.slice(0, 4).map((d) => `${d[0]}ms@${d[1]}`).join(' ')}`)
