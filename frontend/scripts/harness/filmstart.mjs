// filmstart.mjs — NOTHING OF THE GAME SEEN BEFORE THE OPENING FILM (2026-12-10 — the user: "it blinks the game first,
// then starts the video"). A new game begun each way a player can, the screen recorded frame by frame (the browser's
// screencast — every frame it presents), from the loading to the film's first seconds:
//   WAY=direct  NEW GAME on the title (the page again, straight in)
//   WAY=title   a first visit: the title, PLAY pressed once the game has loaded behind it
//   WAY=early   …PLAY pressed at once, the game still loading
// Between the last frame of the loading / the title and the film's first picture every frame must be BLACK (the
// film's veil): a frame brighter than that with the film's clock still at 0 is the game seen — a FAIL, its frames kept.
//   node scripts/harness/filmstart.mjs <out>        (a dev server — PORT, 5200; TIER)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
const OUT = process.argv[2] || 'filmstart'
const PORT = process.env.PORT || 5200
const WAYS = (process.env.WAY || 'direct,title,early').split(',')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// (A SECOND VISIT is the one that matters: the map's preparation and the shaders are kept between visits — the first
//  frames come sooner; each way is run TWICE in one profile, the second judged — VISITS=1: the first only)
const VISITS = Number(process.env.VISITS || 2)
const PROFILE = path.resolve(OUT, 'profile')
fs.rmSync(PROFILE, { recursive: true, force: true })
let ok = true
for (const way of WAYS) for (let visit = 1; visit <= VISITS; visit++) {
  const dir = path.join(OUT, `${way}${visit}`)
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 }, userDataDir: PROFILE })
  const p = await b.newPage()
  const errs = []
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
  // (what the page says is up, each frame: the loading's cover / words, the title, the film's veil and clock)
  await p.evaluateOnNewDocument((way) => {
    if (!sessionStorage.getItem('t.seeded')) { sessionStorage.setItem('t.seeded', '1'); if (way === 'direct') sessionStorage.setItem('overhill.erase', '1'); else for (const k of Object.keys(localStorage)) if (/^(oth|overhill)\./.test(k) && !/cache/i.test(k)) localStorage.removeItem(k) }
    window.__fs = []
    const tick = () => {
      const o = window.__oth, v = document.querySelector('.oth-intro-veil'), c = document.querySelector('canvas')
      window.__fs.push([Date.now(), document.querySelector('.oth-warm-cover') ? 1 : 0, document.getElementById('status') ? 1 : 0, document.querySelector('.oh-front, .oh-menu') ? 1 : 0, v ? Number(v.style.opacity) : -1, o?.intro?.on ? 1 : 0, o?.intro?.t ?? -1, c ? (getComputedStyle(c).visibility === 'hidden' ? 0 : 1) : -1])
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, way)
  p.on('framenavigated', (f) => { if (f === p.mainFrame()) console.log(`  (the page: ${f.url().replace(/^https?:\/\/[^/]+/, '')})`) })
  const cdp = await p.createCDPSession()
  const frames = []
  cdp.on('Page.screencastFrame', (f) => {
    const n = frames.length
    frames.push({ n, at: f.metadata.timestamp * 1000 })
    fs.writeFileSync(path.join(dir, `f${String(n).padStart(5, '0')}.jpg`), Buffer.from(f.data, 'base64'))
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 480, maxHeight: 270, everyNthFrame: 1 })
  await p.goto(`http://localhost:${PORT}/?sound=0&solorace=0&intro=1${way === 'direct' && process.env.TIER ? `&tier=${process.env.TIER}` : ''}${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
  if (way !== 'direct') {
    await p.waitForFunction(() => [...document.querySelectorAll('.oh-item')].some((e) => /^(Play|New game)/i.test(e.textContent)), { timeout: 120000, polling: 100 })
    if (way === 'title') await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length > 0, { timeout: 600000, polling: 200 }).then(() => sleep(1500))
    else await sleep(600)
    const what = await p.evaluate(() => { const e = [...document.querySelectorAll('.oh-item')].find((e) => /^(Play|New game)/i.test(e.textContent)); e.click(); return e.textContent })
    console.log(`  (${way}: "${what.trim()}" pressed)`)
  }
  await p.waitForFunction(() => window.__oth?.intro?.t > 2.5, { timeout: 600000, polling: 100 })
  await cdp.send('Page.stopScreencast')
  const log = await p.evaluate(() => window.__fs)
  fs.writeFileSync(path.join(dir, 'frames.json'), JSON.stringify({ frames, log }))
  await b.close()
  // (each frame's brightness, the page's state at its time — the verdict and a sheet of the frames round the start)
  const r = execFileSync('python3', [path.join(path.dirname(new URL(import.meta.url).pathname), 'filmstart.py'), dir], { encoding: 'utf8' })
  process.stdout.write(r)
  const pass = /^VERDICT ok/m.test(r) && !errs.length
  if (visit < VISITS) { console.log(`  (${way}: the first visit — the caches filled)`); continue }
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${way}, visit ${visit}: ${pass ? 'nothing of the game before the film' : 'the game seen before the film — ' + path.join(dir, 'sheet.png')}${errs.length ? ' · page errors: ' + errs.join(' | ') : ''}`)
  if (!pass) ok = false
}
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
