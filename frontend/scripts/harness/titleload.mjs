// titleload.mjs [outDir] — THE TITLE AND ITS GARAGE WHILE THE GAME LOADS BEHIND IT (2026-12-04 — the user: the title's
// garage "showed the older one first, then lags a bit, then loads the original one"; then: a loader before the menu was
// "too much loading", it said only "Loading…", and the garage blinked through the title once it was in):
//   1 the menu at once (the game loading behind it); nothing of the garage ever shows through the title meanwhile
//     (body.oth-garage never put on: oth/main.ts warmMenuStage opens it quiet)
//   2 GARAGE pressed at once: a bar that says what's loading and how far (never the picture), then the room and the car
//   3 Esc, GARAGE again: the room at once, no frame over 50 ms
//   the marks: how long the garage took to get ready.   env: BASE (http://localhost:5200; the LAN server:
//   https://localhost:5300; the production build: http://localhost:4173)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'titleload'
fs.mkdirSync(out, { recursive: true })
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', acceptInsecureCerts: true, protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--ignore-certificate-errors', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log('[err]', e.message) } })
// (the garage's look put on the page before GARAGE is pressed: the room showing through the title)
await p.evaluateOnNewDocument(() => {
  // (every frame over 50 ms, from the start: [when it began, how long])
  window.__long = []
  { let last = 0; const f = (n) => { if (last && n - last > 50) window.__long.push([last, n - last]); last = n; requestAnimationFrame(f) }; requestAnimationFrame(f) }
  window.__blink = 0
  window.__pressed = false
  const watch = () => new MutationObserver(() => { if (!window.__pressed && document.body?.classList.contains('oth-garage')) window.__blink++ }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['class'] })
  if (document.documentElement) watch(); else document.addEventListener('readystatechange', watch, { once: true })
})
const t0 = Date.now()
await p.goto(`${BASE}/?save=0`, { waitUntil: 'load', timeout: 120000 })
await p.waitForFunction(() => document.querySelectorAll('.oh-item').length > 0, { timeout: 120000, polling: 100 })
const menuAt = (Date.now() - t0) / 1000
check(menuAt < 8, `the menu at once: ${menuAt.toFixed(1)} s`)
const clickGarage = () => p.evaluate(() => { window.__pressed = true; [...document.querySelectorAll('.oh-item')].find((e) => e.textContent.startsWith('Garage')).click() })
await clickGarage()
await sleep(400)
const w = await p.evaluate(() => ({ text: document.querySelector('.oh-front .oth-ld')?.textContent ?? '', ready: !!window.__othGarageReady, ui: !!document.querySelector('.gx-tabs, .gx') }))
await p.screenshot({ path: `${out}/1_garage_waiting.png` })
console.log(`  pressed at once: ${JSON.stringify(w).replace(/(\\n| )+/g, ' ')}`)
check(w.ready || (/garage/i.test(w.text) && /\d+%/.test(w.text) && !w.ui), `GARAGE pressed early: a bar that says what it's doing ("${w.text}"), not the picture`)
const tw = Date.now()
await p.waitForFunction(() => document.body.classList.contains('oth-garage') && document.querySelector('.gx-tabs, .gx'), { timeout: 120000, polling: 100 })
console.log(`  the room ${((Date.now() - tw) / 1000).toFixed(1)} s later`)
await sleep(1500)
await p.screenshot({ path: `${out}/2_garage_room.png` })
const marks = await p.evaluate(() => Object.fromEntries(performance.getEntriesByType('mark').filter((m) => /stage|loop-start|warm-done/.test(m.name)).map((m) => [m.name, Math.round(m.startTime)])))
console.log('  marks', JSON.stringify(marks))
// Esc back — THE WORLD WARMED BEFORE IT'S DRAWN (2026-12-04: the garage opened before the world's warm-up began, the
// warm-up saw nothing queued and ended at once; the first world frame after Esc made ~60 shaders on the main thread,
// 0.9–5 s): once the warm-up is done (and its overlays down, 0.7 s), no frame over 50 ms
const escAt = await p.evaluate(() => performance.now())
await p.keyboard.press('Escape')
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 60000, polling: 100 })
await sleep(3000)
const after = await p.evaluate((escAt) => { const wd = performance.getEntriesByName('oth:warm-done')[0].startTime, from = Math.max(wd + 1000, escAt); return { from: Math.round(from - escAt), long: window.__long.filter(([t]) => t >= from).map(([t, d]) => [Math.round(t - escAt), Math.round(d)]) } }, escAt)
check(after.long.length === 0, `the world drawn after the garage, warmed: no frame over 50 ms from ${after.from} ms after Esc (${JSON.stringify(after.long)})`)
// and GARAGE again: at once
await p.evaluate(() => { window.__ft = []; let last = performance.now(); const f = (n) => { window.__ft.push(n - last); last = n; if (window.__ft.length < 240) requestAnimationFrame(f) }; requestAnimationFrame(f) })
await clickGarage()
await sleep(250)
const again = await p.evaluate(() => ({ room: document.body.classList.contains('oth-garage'), ui: !!document.querySelector('.gx-tabs, .gx'), loading: !!document.querySelector('.oh-front .oth-ld') }))
check(again.room && again.ui && !again.loading, `GARAGE again: the room at once (${JSON.stringify(again)})`)
await sleep(2500)
await p.screenshot({ path: `${out}/3_garage_again.png` })
const ft = await p.evaluate(() => window.__ft)
const over = ft.filter((x) => x > 50).length
check(over === 0, `no frame over 50 ms as it opens (worst ${Math.max(...ft).toFixed(0)} ms)`)
check((await p.evaluate(() => window.__blink)) === 0, 'nothing of the garage shown through the title while it loaded')
check(errs.length === 0, `no page errors (${errs.length})`)
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
