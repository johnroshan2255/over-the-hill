// compcarcost.mjs — WHAT HIS CAR AS A CAR OF THE PHYSICS COSTS (2026-12-11 — docs/PUSH.md §4): the companion's own code
// timed in the page (update + fixed + the car's pose, ms a frame, JS only), he in his car, in three states —
//   following you as you drive (his car his driving's: the cost before, plus `wantSim` a frame)
//   waiting behind you, stopped
//   rammed and knocked (a car of the physics: its sim's step, the bound's contact) — the 3 s from the blow
// — and the whole physics step's (pw.step) beside it, and the longest single call (the car made a car of the physics:
// its sim, its body's mesh, its bound — once a meeting). Run for each of Q='' and Q=compcar=old, interleaved by RUNS.
//   node scripts/harness/compcarcost.mjs     env: PORT (5200), RUNS (2), CAR
import puppeteer from 'puppeteer-core'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const one = async (q) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio'], defaultViewport: { width: 960, height: 540 } })
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log('[pageerror]', e.message))
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&hour=14&time=0&save=0&sound=0&tips=0&tour=0&solorace=0&intro=0&companion=friend${process.env.CAR ? `&car=${process.env.CAR}` : ''}${q ? `&${q}` : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.companion && window.__oth.car?.sim, { timeout: 240000, polling: 500 })
  await sleep(3000)
  const key = async (code, ms = 120) => { await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }
  const look = () => p.evaluate(() => window.__oth.companion.mode)
  const footIs = async (v) => { for (let i = 0; i < 100 && !(await p.evaluate((v) => { const o = window.__oth; return o.onFoot === v && (!v || o.hero.state === 'move') }, v)); i++) await sleep(250); await sleep(v ? 1500 : 600) }
  // (to the bays' open turf; him into his own car)
  const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)]
  await p.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.placeAt(b.x, b.z, b.h) }, { x: CAR.x + F[0] * 40, z: CAR.z + F[1] * 40, h: CAR.h })
  await sleep(4000)
  await key('KeyF'); await footIs(true)
  for (let i = 0; i < 40 && (await look()) !== 'foot'; i++) await sleep(500)
  await sleep(1000)
  await p.evaluate(() => { const o = window.__oth, y = o.youPos(); o.companion.standAt(y.x + 25, y.z + 18) })
  await key('KeyF'); await footIs(false)
  await p.evaluate(() => {
    const o = window.__oth, T = (window.__cost = { ms: 0, step: 0, frames: 0, max: 0 })
    const wrap = (obj, name, k) => { const f = obj[name].bind(obj); obj[name] = (...a) => { const t = performance.now(); const r = f(...a); const d = performance.now() - t; T[k] += d; if (k === 'ms' && d > T.max) T.max = d; return r } }
    const c = o.companion
    wrap(c, 'update', 'ms'); wrap(c, 'fixed', 'ms'); wrap(o.physics.pw.world, 'step', 'step')
    const f = () => { T.frames++; requestAnimationFrame(f) }; requestAnimationFrame(f)
  })
  const take = async (ms) => { await p.evaluate(() => { const T = window.__cost; T.ms = T.step = T.frames = T.max = 0 }); await sleep(ms); return p.evaluate(() => { const T = window.__cost; return { max: +T.max.toFixed(2), comp: +(T.ms / T.frames).toFixed(3), step: +(T.step / T.frames).toFixed(3), sim: !!window.__oth.companion.sim } }) }
  await p.keyboard.down('KeyW')
  for (let i = 0; i < 30 && (await look()) !== 'car'; i++) await sleep(500)
  await sleep(2000)
  const follow = await take(5000)
  await p.keyboard.up('KeyW')
  await p.keyboard.down('Space'); await sleep(1500); await p.keyboard.up('Space')
  for (let i = 0; i < 24; i++) { await sleep(500); if (await p.evaluate(() => Math.abs(window.__oth.companion.carSpeed) < 0.2)) break }
  await sleep(1500)
  const wait = await take(4000)
  // (rammed: yours set 12 m off his side, sent at him at 12 m/s)
  await p.evaluate(() => { const o = window.__oth, b = o.car.sim.body, C = o.companion, H = C.car.root.position, t = b.translation(), hy = C.carYaw, fx = -Math.sin(hy), fz = -Math.cos(hy), x = H.x - fz * 12, z = H.z + fx * 12, ux = fz, uz = -fx, yaw = Math.atan2(-ux, -uz); b.setTranslation({ x, y: t.y - o.height(t.x, t.z) + o.height(x, z), z }, true); b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); b.setLinvel({ x: ux * 12, y: 0, z: uz * 12 }, true) })
  const ram = await take(3000)
  await b.close()
  return { follow, wait, ram, mode: await Promise.resolve('car') }
}
const RUNS = +(process.env.RUNS || 2), out = { new: [], old: [] }
for (let i = 0; i < RUNS; i++) { out.new.push(await one('')); out.old.push(await one('compcar=old')) }
const mean = (a, f) => +(a.reduce((s, x) => s + f(x), 0) / a.length).toFixed(3)
for (const st of ['follow', 'wait', 'ram']) console.log(`${st.padEnd(7)} the companion's code: ${mean(out.new, (r) => r[st].comp)} ms a frame (as before: ${mean(out.old, (r) => r[st].comp)}); the physics step: ${mean(out.new, (r) => r[st].step)} (as before: ${mean(out.old, (r) => r[st].step)})   [a car of the physics during it: ${out.new.map((r) => r[st].sim)}; the longest single call ${out.new.map((r) => r[st].max)} ms, as before ${out.old.map((r) => r[st].max)}]`)
