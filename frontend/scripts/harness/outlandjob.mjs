// outlandjob.mjs — THE FIRST MINUTES ON A PHONE (2026-12-06, docs/PERF.md): the game standing at its start on a phone's
// screen and CPU (×4 from PLAY) while the outland's woods are placed (World.outlandJob) — every frame's time, the job's
// longest single step per phase (w.ojob) — then AFTER s more once they're in. Frames over 70 ms: during vs after.
//   node scripts/harness/outlandjob.mjs   env: PORT (4174 — a production build), AFTER (240 s)
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 1800000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=800,450'] })
const p = await b.newPage()
await p.setUserAgent('Mozilla/5.0 (Linux; Android 13; SM-A346E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36')
await p.setViewport({ width: 800, height: 450, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await p.goto(`http://localhost:${process.env.PORT || 4174}/?save=0&sound=0&hour=12&time=0&weather=clear&tour=0&tips=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 200 })
const c = await p.createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 })
await p.evaluate(() => { window.__ft = []; let l = performance.now(); const f = () => { const n = performance.now(); window.__ft.push(n - l); l = n; requestAnimationFrame(f) }; requestAnimationFrame(f) })
await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 1500000, polling: 2000 })
const r = await p.evaluate(() => { const ft = window.__ft.slice().sort((a, b) => a - b); return { ojob: window.__oth.world.ojob, t: window.__oth.world.timings.outland, n: ft.length, p50: ft[ft.length >> 1], p95: ft[Math.floor(ft.length * 0.95)], over70: ft.filter((x) => x > 70).length, worst: ft[ft.length - 1] } })
console.log(JSON.stringify(r))
await p.evaluate(() => { window.__ft = [] })
await new Promise((res) => setTimeout(res, Number(process.env.AFTER || 240) * 1000))
console.log('after:', JSON.stringify(await p.evaluate(() => { const ft = window.__ft.slice().sort((a, b) => a - b); return { n: ft.length, p50: ft[ft.length >> 1], p95: ft[Math.floor(ft.length * 0.95)], over70: ft.filter((x) => x > 70).length, worst: ft[ft.length - 1] } })))
await b.close()
