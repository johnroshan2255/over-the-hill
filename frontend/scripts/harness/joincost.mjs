// joincost.mjs — WHAT A FRIEND COSTS ON A PHONE'S CPU (2026-12-14 — the monitor: every phone in co-op froze 350–860 ms
// at "Promise.resolve gfx…" — the gltf loader's chain: a friend's car loaded and baked in one task —, and a Mali-G615
// phone ran solo at 82 fps, co-op at 37–46 whatever the level). Player A is the one measured: ULTRA as a phone draws it
// (?mobile=1), the tab's CPU throttled CPU× (4: a mid-range phone beside this machine):
//   1 ALONE in the room: frames a second, the main thread's busy ms a frame;
//   2 B ARRIVES in another car (CARB): A's long tasks while it loads, appears and settles — the longest must stay
//     under MAXTASK ms (120);
//   3 B STANDING BY: frames a second and busy ms a frame again — what the friend costs each frame.
// PROFILE=1: the functions' self time in 2 and 3.   env: PORT (5200), CPU (4), TIER (ultra), CARA, CARB (lynx), Q
// Needs the game server on :5280 and the dev server.
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CPU = Number(process.env.CPU || 4), MAXTASK = Number(process.env.MAXTASK || 120)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = []
const launch = async () => { const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`, '--ignore-gpu-blocklist', '--window-size=950,427', '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], defaultViewport: { width: 950, height: 427 } }); browsers.push(b); return b }
const direct = async (acct, world, car, more = '') => {
  const p = await (await launch()).newPage()
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), { id: acct.id, name: acct.name, token: acct.token })
  await p.goto(`${BASE}/?coop=${world}&save=0&hour=12&weather=clear&sound=0&tips=0&tour=0&solorace=0&report=0${car ? `&car=${car}` : ''}${more}`, { waitUntil: 'load' })
  return p
}
const up = (p) => p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && window.__oth.coop && window.__oth.coop.session.host !== 0, { timeout: 400000, polling: 400 })

const [a, b] = [await api('POST', '/v1/players', { name: 'Measured' }), await api('POST', '/v1/players', { name: 'Arriving' })]
const W = await api('POST', '/v1/worlds', { name: 'Join cost', visibility: 'invite' }, a.token)
await api('POST', '/v1/worlds/join', { code: W.code }, b.token)
const A = await direct(a, W.id, process.env.CARA, `&tier=${process.env.TIER || 'ultra'}&mobile=1${process.env.Q ? '&' + process.env.Q : ''}`)
await up(A)
await A.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 400000, polling: 500 })
await A.bringToFront()
await sleep(6000)
const cdp = await A.createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 })
// (the long tasks and the frames, kept in the page)
await A.evaluate(() => {
  window.__lt = []; window.__fr = []
  window.__lf = []
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__lf.push(`${Math.round(e.duration)} ms · ${[...(e.scripts ?? [])].sort((x, y) => y.duration - x.duration).slice(0, 3).map((x) => `${Math.round(x.duration)} ms ${x.invoker || ''} ${(x.sourceURL || '').split('/').pop().split('?')[0]} ${x.sourceFunctionName || ''}`).join(', ') || 'no script'} · render ${Math.round(e.renderStart ? e.startTime + e.duration - e.renderStart : 0)} ms · blocked ${Math.round(e.blockingDuration)} ms`)
    }).observe({ type: 'long-animation-frame', buffered: false })
  } catch { /* (none) */ }
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: false })
  let last = performance.now()
  const f = (t) => { window.__fr.push(t - last); last = t; requestAnimationFrame(f) }
  requestAnimationFrame(f)
})
/** SECS of play profiled: frames a second, the worst frame, the thread's busy ms a frame, the functions' self time */
const span = async (secs, top = 0) => {
  await A.evaluate(() => { window.__fr.length = 0; window.__lt.length = 0 })
  await cdp.send('Profiler.start')
  await sleep(700)
  await A.evaluate(() => { window.__fr.length = 0; window.__lt.length = 0 })
  await sleep(secs * 1000)
  const { profile } = await cdp.send('Profiler.stop')
  const fr = await A.evaluate(() => window.__fr.slice()), lt = await A.evaluate(() => window.__lt.slice())
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const keyOf = (f) => `${f.functionName || '(anon)'}  ${(f.url.split('/').pop() || '(native)').split('?')[0]}:${f.lineNumber + 1}`
  let busy = 0
  const self = new Map(), incl = new Map()
  profile.samples.forEach((s, i) => {
    const n = byId.get(s), f = n.callFrame, dt = (profile.timeDeltas[i] ?? 0) / 1000
    if (f.functionName === '(idle)') return
    busy += dt
    self.set(keyOf(f), (self.get(keyOf(f)) ?? 0) + dt)
    // (INCLUSIVE, the game's own files: each function once a sample, whatever it called)
    const seen = new Set()
    for (let id = s; id !== undefined; id = parent.get(id)) { const c = byId.get(id).callFrame; if (!/\/src\//.test(c.url)) continue; const k = keyOf(c); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + dt) } }
  })
  if (process.env.PROFILE === '2') { console.log('     with what it calls, the game\'s own:'); for (const [k, v] of [...incl.entries()].sort((x, y) => y[1] - x[1]).slice(0, 44)) console.log(`     ${(v / (fr.length || 1)).toFixed(2).padStart(6)} ms/frame  ${k}`) }
  // (the profiler's clock runs at the throttled rate: its ms are the tab's own)
  const sorted = [...fr].sort((x, y) => x - y), n = fr.length || 1
  const out = { fps: (n * 1000) / fr.reduce((s, x) => s + x, 0), worst: sorted[n - 1] ?? 0, p99: sorted[Math.floor(n * 0.99)] ?? 0, busy: busy / n, tasks: lt.map((t) => t[1]).sort((x, y) => y - x) }
  if (top) for (const [k, v] of [...self.entries()].sort((x, y) => y[1] - x[1]).slice(0, top)) console.log(`     ${(v / n).toFixed(2).padStart(6)} ms/frame  ${(v).toFixed(0).padStart(6)} ms  ${k}`)
  return out
}
const say = (s) => `${s.fps.toFixed(1)} fps, the thread ${s.busy.toFixed(1)} ms a frame, the 99th frame ${s.p99.toFixed(0)} ms, the worst ${s.worst.toFixed(0)} ms`
const PROFILE = process.env.PROFILE === '1' ? 28 : 0
const MOVE = process.env.MOVE === '1'

console.log(`— 1 · alone in the room (ULTRA as a phone draws it, the CPU ${CPU}× slower) —`)
const alone = await span(8, PROFILE)
console.log(`   ${say(alone)}`)

console.log(`— 2 · a friend arrives in ${process.env.CARB || 'lynx'} —`)
await A.evaluate(() => { window.__fr.length = 0; window.__lt.length = 0; window.__lf.length = 0 })
await cdp.send('Profiler.start')
const B = await direct(b, W.id, process.env.CARB || 'lynx', '&tier=low')
await up(B)
await A.waitForFunction(() => window.__oth.coop.session.remotes.size >= 1, { timeout: 120000, polling: 300 })
await sleep(9000)
{
  const { profile } = await cdp.send('Profiler.stop')
  const lt = await A.evaluate(() => window.__lt.slice()), fr = await A.evaluate(() => window.__fr.slice())
  const tasks = lt.map((t) => t[1]).sort((x, y) => y - x), frames = fr.sort((x, y) => y - x)
  for (const l of (await A.evaluate(() => window.__lf.slice())).filter((l) => parseInt(l) >= 60)) console.log(`     ${l}`.slice(0, 260))
  console.log(`   the long tasks while they arrived: ${tasks.slice(0, 8).join(', ') || 'none'} ms; the longest frames: ${frames.slice(0, 5).map((x) => Math.round(x)).join(', ')} ms`)
  ok((tasks[0] ?? 0) <= MAXTASK * CPU / 4 + 0, `no task over ${MAXTASK} ms as a friend arrives (the longest ${tasks[0] ?? 0} ms)`)
  if (PROFILE) {
    // (what ran in the tasks over 50 ms: the self time of the samples inside them)
    const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
    const self = new Map(), stack = new Map()
    let t = profile.startTime / 1000
    const t0 = await A.evaluate(() => performance.timeOrigin)
    void t0
    profile.samples.forEach((s, i) => {
      const dt = (profile.timeDeltas[i] ?? 0) / 1000
      t += dt
      const f = byId.get(s).callFrame
      if (f.functionName === '(idle)' || f.functionName === '(program)') return
      const k = `${f.functionName || '(anon)'}  ${(f.url.split('/').pop() || '(native)').split('?')[0]}:${f.lineNumber + 1}`
      self.set(k, (self.get(k) ?? 0) + dt)
      // (by the game's own caller: the first frame up the stack in src/assets or src/oth)
      let id = s, own = ''
      while (id !== undefined) { const c = byId.get(id).callFrame; if (/loadModels|gltf|Remotes|Vehicle\.ts|RemoteCar|Character|collisionMesh/.test(c.url)) { own = `${c.functionName || '(anon)'}  ${c.url.split('/').pop().split('?')[0]}:${c.lineNumber + 1}`; break } id = parent.get(id) }
      if (own) stack.set(own, (stack.get(own) ?? 0) + dt)
    })
    console.log('   self time over the arrival:')
    for (const [k, v] of [...self.entries()].sort((x, y) => y[1] - x[1]).slice(0, 26)) console.log(`     ${v.toFixed(0).padStart(6)} ms  ${k}`)
    console.log('   by the game\'s nearest caller:')
    for (const [k, v] of [...stack.entries()].sort((x, y) => y[1] - x[1]).slice(0, 22)) console.log(`     ${v.toFixed(0).padStart(6)} ms  ${k}`)
  }
}

console.log(`— 3 · the friend ${MOVE ? 'driving round' : 'standing by'} —`)
if (MOVE) { await B.bringToFront(); await B.keyboard.down('KeyW'); await B.keyboard.down('KeyA'); await A.bringToFront() }
const two = await span(8, PROFILE)
console.log(`   ${say(two)}`)
console.log(`   a friend costs ${(two.busy - alone.busy).toFixed(1)} ms of the thread a frame (${alone.busy.toFixed(1)} → ${two.busy.toFixed(1)}), ${alone.fps.toFixed(1)} → ${two.fps.toFixed(1)} fps`)
ok(two.busy - alone.busy < Number(process.env.MAXCOST || 3), `a friend standing by under ${process.env.MAXCOST || 3} ms of the thread a frame`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
for (const x of browsers) await x.close()
process.exit(fail ? 1 : 0)
