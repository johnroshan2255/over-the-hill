// loadprofile.mjs — WHERE THE LOAD'S MAIN THREAD GOES (2026-12-15, with loadfreeze.mjs): a first visit, the CPU throttled
// CPU×, a V8 CPU profile from the first byte till the title's garage is ready; the functions by their own time (and by
// the time under them — `total`), the top N. On the dev server the names and files are the source's.
//   env: PORT (5200), CPU (4), N (40), Q, PLAY (1: on into play), SECS (15: of driving)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const PORT = process.env.PORT || 5200, CPU = Number(process.env.CPU || 4), N = Number(process.env.N || 40)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const out = process.argv[2] ?? 'loadprofile'
fs.mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const cdp = await p.target().createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
await cdp.send('Profiler.enable')
await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
await cdp.send('Profiler.start')
await p.goto(`http://localhost:${PORT}/?${process.env.Q ?? ''}`, { waitUntil: 'load', timeout: 900000 })
await p.waitForFunction(() => window.__othGarageReady || window.__oth?.ready, { timeout: 900000, polling: 1000 })
// (PLAY=1: on through PLAY on the title into the first SECS of driving — the warm-up behind the title, the first frames)
if (process.env.PLAY === '1') {
  await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /^(Play|Continue)/.test(e.textContent ?? ''))?.click())
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && !document.body.classList.contains('oth-behind'), { timeout: 900000, polling: 500 }).catch(() => {})
  await new Promise((r) => setTimeout(r, Number(process.env.SECS || 15) * 1000))
}
const { profile } = await cdp.send('Profiler.stop')
fs.writeFileSync(`${out}/load.cpuprofile`, JSON.stringify(profile))
// self time by node, then by function (name + file + line)
const dt = new Map()
profile.samples.forEach((id, i) => dt.set(id, (dt.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)))
const byId = new Map(profile.nodes.map((n) => [n.id, n]))
const parent = new Map()
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
const key = (n) => { const f = n.callFrame; return `${f.functionName || '(anon)'} ${(f.url || '').replace(/^.*\/(src|node_modules)\//, '$1/').split('?')[0]}:${f.lineNumber + 1}` }
const self = new Map(), total = new Map()
for (const [id, t] of dt) {
  const n = byId.get(id)
  if (!n) continue
  const k = key(n)
  self.set(k, (self.get(k) ?? 0) + t)
  // (the time under each function once per sample, however deep it recurs)
  const seen = new Set()
  for (let q = id; q !== undefined; q = parent.get(q)) { const kk = key(byId.get(q)); if (!seen.has(kk)) { seen.add(kk); total.set(kk, (total.get(kk) ?? 0) + t) } }
}
const skip = /^\((idle|program|garbage collector|root)\)/
const top = (m) => [...m].filter(([k]) => !skip.test(k)).sort((a, b) => b[1] - a[1]).slice(0, N).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(7)} ms  ${k}`)
const gc = [...self].filter(([k]) => /garbage/.test(k)).reduce((a, [, v]) => a + v, 0)
console.log(`CPU ×${CPU} — garbage collection ${(gc / 1000).toFixed(0)} ms\n\nBY OWN TIME:\n${top(self).join('\n')}\n\nBY TIME UNDER (src/ only):\n${[...total].filter(([k]) => / src\//.test(k)).sort((a, b) => b[1] - a[1]).slice(0, N).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(7)} ms  ${k}`).join('\n')}`)
await b.close()
