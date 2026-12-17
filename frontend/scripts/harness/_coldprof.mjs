// a first visit on the production build: every mark, every file (size, start, end), until oth:shown (+ PLAY if asked)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const PORT = process.env.PORT || 4173, Q = process.env.Q || ''
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-cold-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const c = await p.target().createCDPSession(); await c.send('Network.enable')
const sizes = new Map(); c.on('Network.loadingFinished', (e) => sizes.set(e.requestId, e.encodedDataLength)); const urls = new Map(); c.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url))
const t0 = Date.now()
await p.goto(`http://localhost:${PORT}/?save=0&sound=0&${Q}`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 600000, polling: 100 })
const out = await p.evaluate(() => ({ marks: performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]), res: performance.getEntriesByType('resource').map((r) => [r.name.replace(location.origin, ''), Math.round(r.startTime), Math.round(r.responseEnd), r.encodedBodySize]) }))
console.log('wall to oth:warm-done (loadingStop)', Date.now() - t0, 'ms')
for (const [n, t] of out.marks) console.log(String(t).padStart(7), n)
let tot = 0; const rs = out.res.sort((a, b) => b[3] - a[3])
for (const r of rs) tot += r[3]
console.log('files', rs.length, 'MB', (tot / 1048576).toFixed(2))
for (const r of rs.slice(0, 60)) console.log((r[3] / 1048576).toFixed(2).padStart(6), 'MB', String(r[1]).padStart(6), '→', String(r[2]).padStart(6), r[0].slice(0, 90))
await b.close(); fs.rmSync(dir, { recursive: true, force: true })
