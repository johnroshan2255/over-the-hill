// cpuprof.mjs — where the main thread's frame goes on a slow CPU: the game loaded, the car driven (or a view), the tab's
// CPU throttled CPU× (a Chromebook's), then Chrome's sampling profiler for SECS; the self time by function, top 45, and
// by file. env: CPU (4), TIER (ultra), SECS (8), Q (more params), DRIVE (1: W held), VIEW (x,z,h,yaw,pitch)
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--mute-audio', '--window-size=1366,768', '--ignore-gpu-blocklist'], defaultViewport: { width: 1366, height: 768 } })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'ultra'}&sound=0&save=0&tour=0&tips=0&intro=0&solorace=0&hour=12&time=0&weather=clear&fpscap=0&${process.env.Q ?? ''}`, { waitUntil: 'load' })
await p.bringToFront()
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 400000, polling: 500 })
await sleep(3000)
if (process.env.VIEW) await p.evaluate((v) => window.__oth.view(...v), process.env.VIEW.split(',').map(Number))
const cdp = await p.createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU || 4) })
if (process.env.DRIVE === '1') await p.keyboard.down('KeyW')
await sleep(3000)
const fps0 = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { if (++n < 60) requestAnimationFrame(f); else r((n * 1000) / (performance.now() - t0)) }; requestAnimationFrame(f) }))
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
await cdp.send('Profiler.start')
await sleep(Number(process.env.SECS || 8) * 1000)
const { profile } = await cdp.send('Profiler.stop')
if (process.env.DRIVE === '1') await p.keyboard.up('KeyW')
const byId = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), total = profile.samples.length
const cnt = new Map(); for (const s of profile.samples) cnt.set(s, (cnt.get(s) ?? 0) + 1)
const byFile = new Map()
for (const [id, c] of cnt) {
  const n = byId.get(id), f = n.callFrame, file = (f.url.split('/').pop() || '(native)').split('?')[0]
  const k = `${f.functionName || '(anon)'}  ${file}:${f.lineNumber + 1}`
  self.set(k, (self.get(k) ?? 0) + c); byFile.set(file, (byFile.get(file) ?? 0) + c)
}
console.log(`fps (throttled ${process.env.CPU || 4}×) ${fps0.toFixed(1)}; samples ${total}`)
console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, c]) => `${((100 * c) / total).toFixed(1).padStart(5)}%  ${k}`).join('\n'))
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
const incl = new Map()
for (const [id, c] of cnt) { const seen = new Set(); for (let q = id; q !== undefined; q = parent.get(q)) { const f = byId.get(q).callFrame; const k = `${f.functionName || '(anon)'}  ${(f.url.split('/').pop() || '(native)').split('?')[0]}:${f.lineNumber + 1}`; if (seen.has(k)) continue; seen.add(k); incl.set(k, (incl.get(k) ?? 0) + c) } }
console.log('\ninclusive:\n' + [...incl].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, c]) => `${((100 * c) / total).toFixed(1).padStart(5)}%  ${k}`).join('\n'))
for (const fn of (process.env.CALLERS || '').split(',').filter(Boolean)) {
  const by = new Map()
  for (const [id, c] of cnt) { let q = id, hitAt = null; for (; q !== undefined; q = parent.get(q)) { if (byId.get(q).callFrame.functionName === fn) { hitAt = q; break } } if (hitAt === null) continue; const pq = parent.get(hitAt); const pf = pq !== undefined ? byId.get(pq).callFrame : null; const k = pf ? `${pf.functionName || '(anon)'}  ${(pf.url.split('/').pop() || '').split('?')[0]}:${pf.lineNumber + 1}` : '-'; by.set(k, (by.get(k) ?? 0) + c) }
  console.log(`\ncallers of ${fn}:\n` + [...by].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, c]) => `${((100 * c) / total).toFixed(1).padStart(5)}%  ${k}`).join('\n'))
}
console.log('\nby file:\n' + [...byFile].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, c]) => `${((100 * c) / total).toFixed(1).padStart(5)}%  ${k}`).join('\n'))
await b.close()
