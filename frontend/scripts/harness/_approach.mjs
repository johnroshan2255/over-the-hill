// (scratch) the freeze driving toward a garage (its wrecker coming into range): 20 s in play standing, then floored toward
// Falls Road Garage from 470 m — the worst frame and what ran in it
import puppeteer from 'puppeteer-core'
const BASE = `http://localhost:${process.env.PORT || 5201}`, QS = process.env.QS || ''
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.evaluateOnNewDocument(() => {
  const G = WebGL2RenderingContext.prototype, src = new WeakMap(), att = new WeakMap()
  const ss = G.shaderSource; G.shaderSource = function (s, code) { src.set(s, code); return ss.call(this, s, code) }
  const as = G.attachShader; G.attachShader = function (p, s) { const l = att.get(p) || []; l.push(s); att.set(p, l); return as.call(this, p, s) }
  const gp = G.getProgramParameter; window.__links = []
  G.getProgramParameter = function (p, k) { const t = performance.now(); const r = gp.call(this, p, k); const d = performance.now() - t; if (d > 30) { const codes = (att.get(p) || []).map((s) => src.get(s) || ''); const name = codes.map((c) => (c.match(/#define SHADER_NAME (\S+)/) || [])[1] || (c.match(/uniform\s+\w+\s+(u[A-Z]\w+)/) || [])[1] || '?').join(' / '); window.__links.push({ after: !!window.__t0, at: Math.round((t - (window.__t0 || 0)) / 100) / 10, ms: Math.round(d), name, len: codes.map((c) => c.length).join('+') }) } return r }
})
await p.goto(`${BASE}/?save=0&tier=ultra&hour=12&weather=clear&intro=0&tour=0&companion=off&solorace=0${QS}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(20000)
const at = await p.evaluate(() => {
  const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Falls Road Garage'), c = o.car
  const a = 0.6, x = s.l.x + Math.cos(a) * 470, z = s.l.z + Math.sin(a) * 470, h = Math.atan2(-(s.l.x - x), -(s.l.z - z))
  c.physics.follow(x, z); c.placeAt(x, z, h)
  window.__lf = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lf.push({ at: Math.round((e.startTime - (window.__t0 || 0)) / 100) / 10, d: Math.round(e.duration), s: (e.scripts || []).slice(0, 2).map((x) => `${Math.round(x.duration)} ${x.invoker} ${(x.sourceURL || '').split('/').pop().split('?')[0]}:${x.sourceCharPosition}`) }) }).observe({ type: 'long-animation-frame' })
  return { x, z }
})
await sleep(12000)
await p.evaluate(() => { window.__lf.length = 0; window.__t0 = performance.now() })
const cdp = await p.target().createCDPSession(); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start')
await p.keyboard.down('KeyW')
const t0 = Date.now(); let dmin = 1e9
while (Date.now() - t0 < 45000) {
  await sleep(500)
  const d = await p.evaluate(() => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Falls Road Garage'), c = o.car, h = Math.atan2(-(s.l.x - c.pos.x), -(s.l.z - c.pos.z)); const dh = Math.atan2(Math.sin(h - c.sim.heading), Math.cos(h - c.sim.heading)); return { d: Math.hypot(s.l.x - c.pos.x, s.l.z - c.pos.z), dh } })
  dmin = Math.min(dmin, d.d)
  await p.keyboard.up('KeyA'); await p.keyboard.up('KeyD')
  if (d.dh > 0.15) await p.keyboard.down('KeyA'); else if (d.dh < -0.15) await p.keyboard.down('KeyD')
  if (d.d < 300) break
}
await p.keyboard.up('KeyW')
await sleep(3000)
const r = await p.evaluate(() => { const L = window.__lf.sort((a, b) => b.d - a.d); return { links: window.__links.filter((l) => l.after), n: L.length, worst: L.slice(0, 3), bays: window.__oth.wrecker.state.bays.filter((b) => b.drawn).length } })
console.log(JSON.stringify(r.links, null, 0)); console.log(`${QS || 'default'}: closest ${dmin.toFixed(0)} m, wreckers drawn ${r.bays}, long frames ${r.n}, worst:`, JSON.stringify(r.worst))
const { profile } = await cdp.send('Profiler.stop')
// the samples in the worst frame's window: inclusive by function
const W = r.worst[0], byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id)
let tt = profile.startTime; const inc = new Map(); let total = 0
for (let i = 0; i < profile.samples.length; i++) { tt += profile.timeDeltas[i]; const ms = (profile.timeDeltas[i] || 0) / 1000; let id = profile.samples[i], seen = new Set(); const n0 = byId.get(id); if (n0.callFrame.functionName === '(idle)' || n0.callFrame.functionName === '(program)') continue
  // keep only long stretches: a frame's samples — the biggest stacks over the whole drive
  total += ms; while (id !== undefined) { const n = byId.get(id); const k = (n.callFrame.functionName || '(anon)') + ' ' + n.callFrame.url.split('/').pop().split('?')[0] + ':' + (n.callFrame.lineNumber + 1); if (!seen.has(k)) { seen.add(k); inc.set(k, (inc.get(k) || 0) + ms) } id = parent.get(id) } }
for (const [k, v] of [...inc].sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log(v.toFixed(0).padStart(6), k)
await b.close()
