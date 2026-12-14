// carloadcost.mjs — A CAR'S MODEL LOADED IN PLAY (2026-12-14 — the monitor: every phone froze 350–860 ms once a
// session at "Promise.resolve gfx…", the gltf loader's chain: the wrecker fetched 15 s in, a friend's car as they
// arrive — its whole bake in one task). The game in play, the tab's CPU throttled CPU× (4: a mid-range phone beside
// this machine); each car of CARS loaded as the game loads one (assets/loadModels `loadVehicle`), the main thread's
// tasks watched: none over MAXTASK ms (60). PROFILE=1: where the time goes, with what each function calls.
//   env: PORT (5200), CPU (4), CARS (wrecker,lynx,pickup…: ids, comma-separated), TIER (ultra), Q
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CPU = Number(process.env.CPU || 4), MAXTASK = Number(process.env.MAXTASK || 60)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; return c }
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`, '--ignore-gpu-blocklist', '--window-size=950,427', '--mute-audio'], defaultViewport: { width: 950, height: 427 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`${BASE}/?tier=${process.env.TIER || 'ultra'}&mobile=1&save=0&hour=12&weather=clear&sound=0&tips=0&tour=0&intro=0&solorace=0&report=0&wreckerfetch=0&companion=off${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.bringToFront()
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && window.__oth.outlandPlaced !== false, { timeout: 400000, polling: 400 })
await sleep(4000)
const cars = (process.env.CARS || 'wrecker,lynx').split(',')
const cdp = await p.createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 })
await p.evaluate(() => {
  window.__lt = []; window.__fr = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) }).observe({ type: 'longtask', buffered: false })
  let last = performance.now()
  const f = (t) => { window.__fr.push(t - last); last = t; requestAnimationFrame(f) }
  requestAnimationFrame(f)
})
await sleep(1500)
for (const id of cars) {
  await p.evaluate(() => { window.__lt.length = 0; window.__fr.length = 0 })
  if (process.env.PROFILE === '1') await cdp.send('Profiler.start')
  const r = await p.evaluate(async (id) => {
    const t0 = performance.now()
    await window.__oth.loadCar(id) // (and what the game reads of it as it builds the car: its collider, its hulls)
    const took = performance.now() - t0
    await new Promise((res) => setTimeout(res, 400))
    return { took, tasks: window.__lt.slice().sort((a, b) => b - a), frames: window.__fr.slice().sort((a, b) => b - a).slice(0, 4).map(Math.round) }
  }, id).catch((e) => ({ err: String(e) }))
  if (r.err) { ok(false, `${id}: ${r.err}`); continue }
  console.log(`${id}: loaded in ${r.took.toFixed(0)} ms; the tasks over 50 ms: ${r.tasks.join(', ') || 'none'}; the longest frames ${r.frames.join(', ')} ms`)
  ok((r.tasks[0] ?? 0) <= MAXTASK, `${id}: no task over ${MAXTASK} ms while it loads (the longest ${r.tasks[0] ?? '< 50'} ms)`)
  if (process.env.PROFILE === '1') {
    const { profile } = await cdp.send('Profiler.stop')
    const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
    const keyOf = (f) => `${f.functionName || '(anon)'}  ${(f.url.split('/').pop() || '(native)').split('?')[0]}:${f.lineNumber + 1}`
    const incl = new Map(), self = new Map()
    profile.samples.forEach((s, i) => {
      const dt = (profile.timeDeltas[i] ?? 0) / 1000
      // (only what ran under the loader: a sample with loadModels / gltf / collisionMesh up its stack)
      let under = false
      for (let x = s; x !== undefined; x = parent.get(x)) if (/loadModels|gltf\.ts|collisionMesh|geometry|coplanar|underCabin/.test(byId.get(x).callFrame.url)) { under = true; break }
      if (!under) return
      self.set(keyOf(byId.get(s).callFrame), (self.get(keyOf(byId.get(s).callFrame)) ?? 0) + dt)
      const seen = new Set()
      for (let x = s; x !== undefined; x = parent.get(x)) { const c = byId.get(x).callFrame; if (!/\/src\//.test(c.url)) continue; const k = keyOf(c); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + dt) } }
    })
    console.log('   with what it calls:')
    for (const [k, v] of [...incl.entries()].sort((x, y) => y[1] - x[1]).slice(0, 30)) console.log(`     ${v.toFixed(0).padStart(5)} ms  ${k}`)
    console.log('   self:')
    for (const [k, v] of [...self.entries()].sort((x, y) => y[1] - x[1]).slice(0, 14)) console.log(`     ${v.toFixed(0).padStart(5)} ms  ${k}`)
  }
}
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
await b.close()
process.exit(fail ? 1 : 0)
