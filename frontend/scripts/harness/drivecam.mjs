// drivecam.mjs — THE DRIVE AGAINST THE FREE CAMERA (2026-11-29, docs/PLAN_perf_drive.md §1; the user: "with the free
// camera there's no fps drop at all, driving drops — why?"). The same way at the same pace, three ways, each in a fresh
// browser (nothing warmed by the one before):
//   A  DRIVEN  — the autopilot drives the car along the GPS route to WAY (real physics, real streaming); its path (the
//              car and the camera, frame by frame) recorded → path.json
//   B  CARRIED — the car placed along A's path each frame (car.placeAt: the streaming without the car's simulation)
//   C  FREE    — the free camera (V) flown along A's camera path, the car parked at the start
// Each: mean, p50, p95, p99, worst, frames over 33 / 50 / 100 ms; JUDDER (how unevenly the camera moves frame to frame
// at a steady pace: the median change of its speed between frames, %); with PROF=1 the game's functions by share of the
// samples. A − C: the car's whole cost; A − B: its simulation; B − C: the streaming.
//   node scripts/harness/drivecam.mjs            env: DEV (pc | phone | chromebook) CPU (1; ×N throttled) SECS (45)
//        MODES (A,B,C) ROUNDS (1) WAY (Lookout Peak) OUT (drivecam) PROF PORT (5200) QS CAP (a steady pace, Hz)
// (pc: uncapped, 1600×900, ULTRA; phone: an Android browser 800×450 ×2; chromebook: ChromeOS 1366×768, the weak-GPU
//  path — the game's own tier on both)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const DEV = process.env.DEV || 'pc', CPU = Number(process.env.CPU || 1), SECS = Number(process.env.SECS || 45)
const MODES = (process.env.MODES || 'A,B,C').split(','), ROUNDS = Number(process.env.ROUNDS || 1), OUT = process.env.OUT || 'drivecam'
const WAY = process.env.WAY || 'Lookout Peak'
const CHROME = process.env.CHROME ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
fs.mkdirSync(OUT, { recursive: true })
const PHONE = DEV === 'phone', BOOK = DEV === 'chromebook'
const UA = PHONE ? 'Mozilla/5.0 (Linux; Android 13; SM-A346E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
  : BOOK ? 'Mozilla/5.0 (X11; CrOS x86_64 15633.69.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' : null
const [W, H] = PHONE ? [800, 450] : BOOK ? [1366, 768] : [1600, 900]

async function open() {
  const args = [`--use-angle=${ANGLE}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--window-size=${W},${H}`, '--ignore-gpu-blocklist']
  if (DEV === 'pc') args.push('--disable-gpu-vsync', '--disable-frame-rate-limit')
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args })
  const p = await b.newPage()
  if (UA) await p.setUserAgent(UA)
  await p.setViewport({ width: W, height: H, deviceScaleFactor: PHONE ? 2 : 1, isMobile: PHONE, hasTouch: PHONE })
  const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  const tier = DEV === 'pc' ? '&tier=ultra&dpr=fixed' : ''
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&sound=0&hour=12&time=0&weather=clear&tour=0&tips=0${tier}${BOOK ? '&gpu=weak' : ''}${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
  // (the outland's woods placed after the start — World.outlandJob: driven with them; WAITO=0 drives as they're placed)
  if (process.env.WAITO !== '0') await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 600000, polling: 500 })
  await sleep(3000)
  const cdp = await p.createCDPSession()
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
  // CAP: a screen's steady pace (60 / 120 / 144 Hz) — every frame callback held to it (once loaded: held from the
  // start it starved the loading)
  if (process.env.CAP) await p.evaluate((cap) => { const raf = window.requestAnimationFrame.bind(window), P = 1000 / cap; window.requestAnimationFrame = (f) => { const at = Math.floor(performance.now() / P); return raf(function g(t) { if (Math.floor(t / P) <= at) return raf(g); f(t) }) } }, Number(process.env.CAP))
  return { b, p, cdp, errs }
}

async function profStart(cdp) { if (!process.env.PROF) return; await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start') }
async function profStop(cdp) {
  if (!process.env.PROF) return ''
  const { profile } = await cdp.send('Profiler.stop')
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const inc = new Map(), tot = profile.samples.length
  for (const id of profile.samples) {
    const seen = new Set()
    for (let x = id; x !== undefined; x = parent.get(x)) {
      const cf = byId.get(x).callFrame, u = cf.url || ''
      if (!/\/src\/.*\.ts/.test(u)) continue
      const k = `${cf.functionName || '(anon)'} ${u.split('/src/')[1].split('?')[0]}`
      if (!seen.has(k)) { seen.add(k); inc.set(k, (inc.get(k) || 0) + 1) }
    }
  }
  return [...inc].sort((a, b) => b[1] - a[1]).slice(0, 28).map(([k, v]) => `     ${(100 * v / tot).toFixed(1).padStart(5)}%  ${k}`).join('\n')
}

// the frame loop in the page: each frame's time and the camera's place; `step(t)` moves what the mode moves
const LOOP = `(async (SECS, step) => {
  const o = window.__oth, cam = o.camera
  const ft = [], cams = [], path = []
  // (timed by the frame's own timestamp — the one the game's frame runs on; performance.now() here jittered by when this
  //  callback ran: a "judder" of 20 % that wasn't there — 1.5 % by the timestamps, judder.mjs)
  let t0 = -1, last = 0
  await new Promise((res) => {
    const f = (ts) => {
      if (t0 < 0) { t0 = last = ts }
      const n = ts, t = (n - t0) / 1000
      ft.push(n - last); last = n
      const more = step(t, o)
      cam.updateMatrixWorld()
      const d = new o.camera.position.constructor(); cam.getWorldDirection(d)
      const cp = cam.position, car = o.car.root.position
      cams.push([t, cp.x, cp.y, cp.z])
      path.push([t, car.x, car.z, o.car.sim?.heading ?? 0, cp.x, cp.y - o.height(cp.x, cp.z), cp.z, Math.atan2(-d.x, -d.z), Math.asin(Math.max(-1, Math.min(1, d.y)))])
      if (t < SECS && more !== false) requestAnimationFrame(f); else res()
    }
    requestAnimationFrame(f)
  })
  return { ft, cams, path }
})`

function stats(ft, cams) {
  const f = ft.slice(5), s = [...f].sort((a, b) => a - b), q = (k) => s[Math.min(s.length - 1, Math.floor(s.length * k))]
  const mean = f.reduce((a, b) => a + b, 0) / f.length
  // judder: the camera's speed frame to frame (m/s), the median relative change between neighbours — frames where it
  // barely moves left out
  const sp = []
  for (let i = 1; i < cams.length; i++) { const dt = cams[i][0] - cams[i - 1][0]; if (dt <= 0) continue; sp.push(Math.hypot(cams[i][1] - cams[i - 1][1], cams[i][2] - cams[i - 1][2], cams[i][3] - cams[i - 1][3]) / dt) }
  const ch = []
  for (let i = 1; i < sp.length; i++) if (sp[i] > 2 && sp[i - 1] > 2) ch.push(Math.abs(sp[i] / sp[i - 1] - 1))
  ch.sort((a, b) => a - b)
  const km = cams.reduce((a, c, i) => i ? a + Math.hypot(c[1] - cams[i - 1][1], c[3] - cams[i - 1][3]) : 0, 0) / 1000
  return { frames: f.length, mean, p50: q(0.5), p95: q(0.95), p99: q(0.99), worst: s[s.length - 1], o33: f.filter((x) => x > 33.4).length, o50: f.filter((x) => x > 50).length, o100: f.filter((x) => x > 100).length, judder: ch.length ? 100 * ch[Math.floor(ch.length / 2)] : NaN, j90: ch.length ? 100 * ch[Math.floor(ch.length * 0.9)] : NaN, km }
}
const line = (m, r) => `${m}  ${r.frames} fr  ${r.km.toFixed(2)} km  mean ${r.mean.toFixed(2)} ms (${(1000 / r.mean).toFixed(0)} fps)  p50 ${r.p50.toFixed(1)}  p95 ${r.p95.toFixed(1)}  p99 ${r.p99.toFixed(1)}  worst ${r.worst.toFixed(0)}  >33 ${r.o33}  >50 ${r.o50}  >100 ${r.o100}  judder ${r.judder.toFixed(1)}% (p90 ${r.j90.toFixed(1)}%)`

const pathFile = `${OUT}/path.json`
const all = {}
for (let round = 0; round < ROUNDS; round++) for (const M of MODES) {
  const { b, p, cdp, errs } = await open()
  try {
    let r
    if (M === 'A') {
      // (START=x,z: the car put there first, a few seconds to settle and stream in)
      if (process.env.START) { const [sx, sz] = process.env.START.split(',').map(Number); await p.evaluate((sx, sz) => window.__oth.car.placeAt(sx, sz, 0), sx, sz); await sleep(6000) }
      const ok = await p.evaluate((WAY) => {
        const o = window.__oth, l = o.world.places.find((q) => q.name === WAY)
        if (!l) return 'no place ' + WAY
        o.guide.set({ world: o.world.id, x: l.x, z: l.z, name: l.name }, o.car.pos)
        o.autopilot.start()
        return o.autopilot.on ? 'on' : 'off'
      }, WAY)
      if (ok !== 'on') throw new Error('autopilot: ' + ok)
      await sleep(1500)
      await profStart(cdp)
      r = await p.evaluate(`${LOOP}(${SECS}, (t, o) => o.autopilot.on)`)
      if (!fs.existsSync(pathFile) || round === 0) fs.writeFileSync(pathFile, JSON.stringify(r.path))
    } else {
      const path = JSON.parse(fs.readFileSync(pathFile, 'utf8'))
      await p.evaluate((path, M) => {
        window.__path = path
        // (the frame's place on the path at time t: the two samples round it, mixed)
        window.__at = (t) => { const P = window.__path; let i = 1; while (i < P.length - 1 && P[i][0] < t) i++; const a = P[i - 1], b = P[i], k = Math.max(0, Math.min(1, (t - a[0]) / Math.max(1e-6, b[0] - a[0]))); return a.map((v, j) => j === 3 || j === 7 ? v + Math.atan2(Math.sin(b[j] - v), Math.cos(b[j] - v)) * k : v + (b[j] - v) * k) }
        const o = window.__oth, s = path[0]
        if (M === 'B') o.car.placeAt(s[1], s[2], s[3])
        else o.view(s[4], s[6], s[5], s[7], s[8])
      }, path, M)
      await sleep(3000)
      await profStart(cdp)
      const T = Math.min(SECS, JSON.parse(fs.readFileSync(pathFile, 'utf8')).at(-1)[0])
      r = await p.evaluate(`${LOOP}(${T}, (t, o) => { const q = window.__at(t); if (${JSON.stringify(M)} === 'B') o.car.placeAt(q[1], q[2], q[3]); else o.view(q[4], q[6], q[5], q[7], q[8]); return true })`)
    }
    const prof = await profStop(cdp)
    const st = stats(r.ft, r.cams)
    ;(all[M] ??= []).push(st)
    console.log(line(M === 'A' ? 'A driven ' : M === 'B' ? 'B carried' : 'C free   ', st) + (errs.length ? `  ERR ${errs[0].slice(0, 80)}` : ''))
    if (prof) console.log(prof)
  } catch (e) { console.log(`${M}: failed — ${String(e.message).slice(0, 160)}`) }
  try { await b.close() } catch { /* (gone) */ }
}
fs.writeFileSync(`${OUT}/result-${DEV}-cpu${CPU}.json`, JSON.stringify(all, null, 1))
console.log(`${DEV} cpu×${CPU}: written ${OUT}/result-${DEV}-cpu${CPU}.json`)
