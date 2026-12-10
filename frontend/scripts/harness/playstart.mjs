// playstart.mjs [outDir] — THE FIRST VIEW AFTER PLAY (2026-12-11 — the user: "when the game starts we show a zoomed-in
// car's back first, then the normal start … for like 1 sec"): a fresh browser, the title, PLAY — the screen captured
// every frame (CDP screencast) from the click till 6 s after the loading cover is gone; each frame's camera (its
// distance from the car) logged, so a chase view behind the car before the start's held view shows.
//   npx vite build && npx vite preview --port 4173 &   node scripts/harness/playstart.mjs <outDir>   env: PORT (4173)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'playstartshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 4173
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: process.env.HEADFUL ? false : 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=1280,760', '--mute-audio'], defaultViewport: process.env.HEADFUL ? null : { width: 1280, height: 720 } })
// (CONT=1: a game played first in this browser — 15 s, saved — then a new page and PLAY: the continued game's start)
if (process.env.CONT) {
  const p0 = await b.newPage()
  await p0.goto(`http://localhost:${PORT}/?sound=0`, { waitUntil: 'load', timeout: 120000 })
  await p0.waitForFunction(() => [...document.querySelectorAll('button.oh-item')].some((x) => /^(Continue|Play|New start)/.test(x.textContent)) && performance.getEntriesByName('oth:warm-done').length, { timeout: 600000, polling: 300 })
  await p0.evaluate(() => { [...document.querySelectorAll('button.oh-item')].find((x) => /^(Continue|Play|New start)/.test(x.textContent)).click() })
  await sleep(15000)
  await p0.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  console.log('  saved:', await p0.evaluate(() => (localStorage.getItem('overhill.progress.v1') ?? '').slice(0, 120)))
  await p0.close()
}
const p = await b.newPage()
// (every frame's camera from the car, from the moment the title closes — 'overhill:started')
await p.evaluateOnNewDocument(() => {
  window.__ps = []
  window.__pre = []
  const g = () => { const o = window.__oth; if (o?.camera && o.car?.pos) { const c = o.camera.position, q = o.car.pos; window.__pre.push([performance.now(), Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z), document.querySelector('.oth-warm-cover') ? 1 : 0]); if (window.__pre.length > 20000) window.__pre.shift() } if (!window.__started) requestAnimationFrame(g) }
  requestAnimationFrame(g)
  addEventListener('overhill:started', () => { window.__started = performance.now() })
  addEventListener('overhill:started', () => {
    const t0 = performance.now()
    const f = () => { const o = window.__oth; if (o?.camera && o.car) { const c = o.camera.position, q = o.car.pos; window.__ps.push([performance.now() - t0, Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z)]) } if (performance.now() - t0 < 3000) requestAnimationFrame(f) }
    requestAnimationFrame(f)
  })
})
await p.goto(`http://localhost:${PORT}/?sound=0${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load', timeout: 120000 })
if (process.env.ERASE) await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('ps.once')) { sessionStorage.setItem('ps.once', '1'); sessionStorage.setItem('overhill.erase', '1') } })
if (process.env.ERASE) await p.reload({ waitUntil: 'load' })
if (!process.env.ERASE) await p.waitForFunction(() => [...document.querySelectorAll('button.oh-item')].some((x) => /^(Continue|Play|New start)/.test(x.textContent)) && performance.getEntriesByName('oth:warm-done').length, { timeout: 600000, polling: 300 })
await sleep(1000)
const cdp = await p.createCDPSession()
const frames = []
const t0 = Date.now()
cdp.on('Page.screencastFrame', async (f) => { frames.push({ t: Date.now() - t0, data: f.data }); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }) } catch {} })
const cams = []
const poll = setInterval(async () => { try { const c = await p.evaluate(() => { const o = window.__oth; if (!o?.camera || !o.car) return null; const c = o.camera.position, q = o.car.pos; return [Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z).toFixed(1), !!document.querySelector('.oth-warm, #oth-warm'), o.ready ?? null] }); cams.push([Date.now() - t0, c]) } catch {} }, 50)
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 })
if (!process.env.ERASE) await p.evaluate(() => { [...document.querySelectorAll('button.oh-item')].find((x) => /^(Continue|Play|New start)/.test(x.textContent)).click() })
await sleep(+(process.env.SECS || 25) * 1000)
await cdp.send('Page.stopScreencast')
clearInterval(poll)
const ps = await p.evaluate(() => window.__ps)
const pre = await p.evaluate(() => window.__pre.map(([t, d, c]) => [t - window.__started, d, c]))
const firstSeen = pre.findIndex(([, , c], i) => i > 0 && !c && pre[i - 1][2])
if (firstSeen >= 0) console.log('  the cover down — the next frames: ' + pre.slice(firstSeen, firstSeen + 12).map(([t, d]) => `${t.toFixed(0)} ms ${d.toFixed(1)} m`).join(' · '))
let lk = null
for (const [t, d, c] of pre) { const k = d.toFixed(0) + c; if (k !== lk) { console.log(`  before the title closed: ${t.toFixed(0)} ms ${d.toFixed(1)} m${c ? ' (the cover up)' : ''}`); lk = k } }
const pick = [0, 1, 2, 3, 5, 10, 20, 40, 80].map((i) => ps[i]).filter(Boolean)
console.log('  after the title closed — the camera from the car: ' + pick.map(([t, d]) => `${t.toFixed(0)} ms ${d.toFixed(1)} m`).join(' · '))
const final = ps.at(-1)?.[1] ?? 0, near = ps.filter(([, d]) => d < final * 0.8)
console.log(`  frames nearer than 80 % of its final ${final.toFixed(1)} m: ${near.length} of ${ps.length}${near.length ? ` (till ${near.at(-1)[0].toFixed(0)} ms)` : ''}`)
let last = null
for (const [t, c] of cams) { const k = JSON.stringify(c); if (k !== last) { console.log(`  ${(t / 1000).toFixed(2)} s: camera ${c ? c[0] + ' m from the car, cover ' + c[1] + ', ready ' + c[2] : '—'}`); last = k } }
frames.forEach((f, i) => { if (i % 2 === 0) fs.writeFileSync(`${out}/f${String(f.t).padStart(6, '0')}.jpg`, Buffer.from(f.data, 'base64')) })
console.log(`${frames.length} frames → ${out}`)
await b.close()
