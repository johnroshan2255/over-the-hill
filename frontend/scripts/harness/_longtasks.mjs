// (scratch) a first visit on the production build, CPU throttled: every long task (> 50 ms) with when, the marks, and a
// CPU profile's top self / inclusive time inside the tasks over 200 ms — what still holds the page during the load
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const PORT = process.env.PORT || 4174, Q = process.env.Q || '', CPU = +(process.env.CPU || 4), PLAY = +(process.env.PLAY || 8000)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-lt-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.evaluateOnNewDocument(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true }) })
const c = await p.target().createCDPSession()
await c.send('Emulation.setCPUThrottlingRate', { rate: CPU })
await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 500 }); await c.send('Profiler.start')
const t0 = Date.now()
await p.goto(`http://localhost:${PORT}/?save=0&sound=0&intro=0&tour=0&${Q}`, { waitUntil: 'load' })
await new Promise((r) => setTimeout(r, 3000 * CPU)); await p.keyboard.press('Enter')   // PLAY (the title's first entry)
await p.waitForFunction(() => window.__oth?.ready, { timeout: 900000, polling: 200 })
const ready = Date.now() - t0
await new Promise((r) => setTimeout(r, PLAY))
const { profile } = await c.send('Profiler.stop')
const out = await p.evaluate(() => ({ lt: window.__lt, marks: performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]), meas: performance.getEntriesByType('measure').map((m) => [m.name, Math.round(m.startTime), Math.round(m.duration)]) }))
console.log('MEASURES ≥ 150 ms'); for (const [n, s, d] of out.meas.filter((m) => m[2] >= 150).sort((a, b) => b[2] - a[2]).slice(0, 40)) console.log(String(d).padStart(6), 'at', String(s).padStart(6), n)
console.log(`CPU ×${CPU}: ready after ${ready} ms (wall)`)
const big = out.lt.filter((t) => t[1] >= 200)
console.log(`long tasks: ${out.lt.length}, ≥200 ms: ${big.length}, total ${out.lt.reduce((s, t) => s + t[1], 0)} ms, longest ${Math.max(...out.lt.map((t) => t[1]))} ms`)
const near = (t) => { let best = ''; for (const [n, m] of out.marks) if (m <= t) best = `${n}@${m}`; return best }
for (const [s, d] of big.sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String(d).padStart(6), 'ms at', String(s).padStart(6), ' after', near(s))

const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map(); for (const n of profile.nodes) for (const k of n.children || []) parent.set(k, n.id)
const key = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`
const endUs = profile.endTime, nowMs = await p.evaluate(() => performance.now())
const top = big.sort((a, b) => b[1] - a[1]).slice(0, 8)
const per = top.map(() => ({ self: new Map(), inc: new Map() }))
let t = profile.startTime
for (let i = 0; i < profile.samples.length; i++) {
  t += profile.timeDeltas[i]
  const ms = nowMs - (endUs - t) / 1000
  const w = top.findIndex(([s, d]) => ms >= s - 5 && ms <= s + d + 5); if (w < 0) continue
  const dt = (profile.timeDeltas[i + 1] ?? 500) / 1000, P = per[w]
  const n = byId.get(profile.samples[i]); P.self.set(key(n), (P.self.get(key(n)) || 0) + dt)
  const seen = new Set(); let id = profile.samples[i]; while (id !== undefined) { const kk = key(byId.get(id)); if (!seen.has(kk)) { seen.add(kk); P.inc.set(kk, (P.inc.get(kk) || 0) + dt) } id = parent.get(id) }
}
top.forEach(([s, d], w) => {
  console.log('\n== TASK', d, 'ms at', s, near(s))
  console.log('  self:', [...per[w].self].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => Math.round(v) + ' ' + k).join(' | '))
  console.log('  incl:', [...per[w].inc].filter(([k]) => !/^\(root\)|^\(program\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => Math.round(v) + ' ' + k).join(' | '))
})
await b.close()
