// garagecost.mjs — WHAT THE GARAGE COSTS (docs/GARAGE.md): the frame on the apron before Summit Repairs and inside its
// garage (the world out of the draw — World.focus, main.ts garageFocus), uncapped, interleaved out / in / out / in.
// env: TIER (high), SLOW (1: the CPU slowed n× — 4 stands for a ₹15k phone's), PORT (5200). Needs the dev server.
import puppeteer from 'puppeteer-core'

const PORT = process.env.PORT || 5200, TIER = process.env.TIER || 'high', SLOW = Number(process.env.SLOW || 1)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1920,1080', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[err]', e.message))
await p.goto(`http://localhost:${PORT}/?save=0&tier=${TIER}&hour=15&weather=clear&dpr=fixed`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 300 })
// (the outland's trees placed first — World.outlandJob runs on in the garage, by design: it's not the garage's cost)
await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 900000, polling: 1000 })
await sleep(4000)
if (SLOW > 1) { const c = await p.target().createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: SLOW }) }
const frameMs = (ms = 4000) => p.evaluate((ms) => new Promise((res) => { const t = []; const f = (n) => { t.push(n); if (n - t[0] < ms) requestAnimationFrame(f); else { const d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b); res({ mean: (t[t.length - 1] - t[0]) / (t.length - 1), p95: d[Math.floor(d.length * 0.95)] }) } }; requestAnimationFrame(f) }), ms)
const apron = async () => {
  await p.evaluate(() => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), c = o.car, at = o.shops.local(s, 0, 0, 17.5); c.physics.follow(at.x, at.z); c.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, s.l.rot) })
  await sleep(4000)
}
const enter = async () => {
  await p.keyboard.down('KeyW')
  for (let i = 0; i < 80; i++) { await sleep(100); if (await p.evaluate(() => !!window.__oth.garage)) break }
  await p.keyboard.up('KeyW')
  await p.waitForFunction(() => window.__oth.garage?.ui, { timeout: 30000, polling: 200 })
  await sleep(2500)
}
const leave = async () => { await p.keyboard.press('Escape'); await p.waitForFunction(() => !window.__oth.garage, { timeout: 30000, polling: 200 }); await sleep(1500) }
const outs = [], ins = []
for (let r = 0; r < 2; r++) {
  await apron(); outs.push(await frameMs())
  await enter(); ins.push(await frameMs())
  await leave()
}
// (PROF=1: where the garage's frame goes — the CPU's self time by function, 4 s inside)
if (process.env.PROF === '1') {
  await apron(); await enter()
  const c = await p.target().createCDPSession()
  await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 }); await c.send('Profiler.start')
  await sleep(4000)
  const { profile } = await c.send('Profiler.stop')
  const self = new Map(), dt = profile.timeDeltas, byId = new Map(profile.nodes.map((n) => [n.id, n]))
  profile.samples.forEach((id, i) => { const n = byId.get(id), k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0)) })
  const tot = [...self.values()].reduce((a, b) => a + b, 0)
  for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`  ${(v / tot * 100).toFixed(1).padStart(5)} %  ${k}`)
  await leave()
}
const avg = (a, k) => a.reduce((s, x) => s + x[k], 0) / a.length
console.log(`tier ${TIER}, CPU ×${SLOW}, 1080p uncapped`)
console.log(`  on the apron:   ${avg(outs, 'mean').toFixed(2)} ms (p95 ${avg(outs, 'p95').toFixed(2)})  ${(1000 / avg(outs, 'mean')).toFixed(0)} fps`)
console.log(`  in the garage:  ${avg(ins, 'mean').toFixed(2)} ms (p95 ${avg(ins, 'p95').toFixed(2)})  ${(1000 / avg(ins, 'mean')).toFixed(0)} fps`)
await b.close()
