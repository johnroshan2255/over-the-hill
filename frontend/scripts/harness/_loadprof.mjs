// (scratch) a CPU profile of one vehicle's load in play: self time by function
import puppeteer from 'puppeteer-core'
const BASE = `http://localhost:${process.env.PORT || 5201}`, ID = process.env.ID || 'wrecker'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto(`${BASE}/?save=0&tier=ultra&hour=12&weather=clear&intro=0&tour=0&companion=off`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(6000)
await p.evaluate(async () => { await import('/src/assets/loadModels.ts') })
const cdp = await p.target().createCDPSession()
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start')
await p.evaluate(async (id) => { const L = await import('/src/assets/loadModels.ts'); await L.loadVehicle(id) }, ID)
const { profile } = await cdp.send('Profiler.stop')
const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]))
const dt = profile.timeDeltas, tot = new Map()
for (let i = 0; i < profile.samples.length; i++) { const n = byId.get(profile.samples[i]); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000) }
// inclusive: walk parents
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id)
for (let i = 0; i < profile.samples.length; i++) { const seen = new Set(); let id = profile.samples[i]; while (id !== undefined) { const n = byId.get(id); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`; if (!seen.has(k)) { seen.add(k); tot.set(k, (tot.get(k) || 0) + (dt[i] || 0) / 1000) } id = parent.get(id) } }
console.log('SELF'); for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 18)) console.log(v.toFixed(0).padStart(6), k)
console.log('INCLUSIVE'); for (const [k, v] of [...tot].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(v.toFixed(0).padStart(6), k)
// children of bakeVehicle: time by the function it called directly
const kids = new Map()
for (let i = 0; i < profile.samples.length; i++) { let id = profile.samples[i], prev = null; while (id !== undefined) { const n = byId.get(id); if (n.callFrame.functionName === 'bakeVehicle') { const k = prev ? (prev.callFrame.functionName || '(anon)') + ':' + (prev.callFrame.lineNumber + 1) : '(self)'; kids.set(k, (kids.get(k) || 0) + (dt[i] || 0) / 1000); break } prev = n; id = parent.get(id) } }
console.log('BAKE CHILDREN'); for (const [k, v] of [...kids].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(v.toFixed(0).padStart(6), k)
await b.close()
