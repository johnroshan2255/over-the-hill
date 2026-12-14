// cardclear.mjs [outDir] — AN EVENT CARD ON A PHONE HELD SIDEWAYS (2026-12-09 — the user's phone: the GET OUT door sat
// over the card's top, the event's distance mark over its Decline): an emulated phone (touch, landscape, W × H — a short
// one by default, 780 × 360: Chrome's bars up), the solo race's offer called, the car stopped (the door up); checked:
// the card clear of the door and its word, Accept / Decline a thumb's size and clear of the pads; the race accepted
// and the mark driven to the screen's right edge — never inside the card. A frame of each.
// (needs a dev server — PORT, 5200; ?save=0)   env: W, H
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/cardclear'
fs.mkdirSync(dir, { recursive: true })
const W = +(process.env.W || 780), H = +(process.env.H || 360)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'] })
const p = await b.newPage()
await p.emulate({ viewport: { width: W, height: H, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&dpr=fixed&time=0&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
// (onto the start's road, as solorace.mjs: a new game begins on the ridge's knoll, off every road — no race fits from
//  there; then an offer NOW — SoloRace.offer, the harness's)
await p.evaluate(() => { const o = window.__oth, m = o.world.map, P = o.car.pos; let best = null, bd = 1e9; for (const L of m.meta.trails.lines) for (const [x, z] of L) { const d = Math.hypot(x - P.x, z - P.z); if (d > 150 && d < bd) { bd = d; best = [x, z] } } o.car.physics.follow(best[0], best[1]); o.car.placeAt(best[0], best[1], 0) })
await sleep(3000)
check(await p.evaluate(() => document.body.classList.contains('touch')), 'the phone\'s pads (body.touch)')
console.log(`  offered: ${await p.evaluate(() => window.__oth.soloRace.offer())}`)
await p.waitForFunction(() => window.__oth.soloRace.state?.phase === 'offer', { timeout: 30000, polling: 200 }).catch(() => {})
await p.waitForFunction(() => document.querySelector('.oth-door.on'), { timeout: 10000, polling: 200 }).catch(() => {})
await sleep(500)
const rect = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null; const r = e.getBoundingClientRect(); return r.width ? { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } : null }, sel)
const meet = (a, c) => a && c && a.l < c.r && a.r > c.l && a.t < c.b && a.b > c.t
const show = (r) => r ? `${r.l | 0},${r.t | 0}–${r.r | 0},${r.b | 0}` : 'none'
const card = await rect('.oth-event.oth-solo.on'), door = await rect('.oth-door.on'), word = await rect('.oth-door.on span')
console.log(`  card ${show(card)}  door ${show(door)}  its word ${show(word)}`)
check(!!card, 'the offer\'s card is up')
check(!!door, 'the door is up (stopped)')
check(!meet(card, door) && !meet(card, word), 'the card clear of the door and its word')
const btns = await p.evaluate(() => [...document.querySelectorAll('.oth-event.oth-solo.on .oth-event-acts button')].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } }))
const pads = await p.evaluate(() => [...document.querySelectorAll('.oth-touch button')].filter((e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > 0 && e.getBoundingClientRect().width > 0 }).map((e) => { const r = e.getBoundingClientRect(); return { k: e.dataset.k || e.dataset.key || e.dataset.wp || e.className || e.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom } }))
check(btns.length === 2 && btns.every((r) => r.w >= 40 && r.h >= 40 && r.b <= innerHeightOf(H) && r.t >= 0), `Accept / Decline a thumb's size, on the screen (${btns.map((r) => `${r.w | 0}×${r.h | 0}`).join(', ')})`)
const hit = pads.filter((q) => meet(card, q))
check(btns.every((r) => !pads.some((q) => meet(r, q))) && !hit.length, `the card clear of the pads${hit.length ? ' — under it: ' + hit.map((q) => `${q.k} ${show(q)}`).join(', ') : ''}`)
function innerHeightOf(h) { return h }
await p.screenshot({ path: `${dir}/1_offer.png` })
// accept, then the place carried round the car (400 m out) so the mark sweeps every edge; sampled each step
await p.keyboard.press('KeyY')
await p.waitForFunction(() => window.__oth.soloRace.state?.phase === 'run', { timeout: 10000, polling: 200 }).catch(() => {})
await sleep(800)
let inside = 0, seen = 0, worst = null
for (let k = 0; k < 48; k++) {
  await p.evaluate((k) => { const o = window.__oth, r = o.soloRace.run, y = o.youPos(), a = (k / 48) * Math.PI * 2; r.x = y.x + 400 * Math.cos(a); r.z = y.z + 400 * Math.sin(a) }, k)
  await sleep(120)
  const m = await rect('.oth-event-mark.oth-solo.on'), c = await rect('.oth-event.oth-solo.on')
  if (!m || !c) continue
  seen++
  if (meet(m, c)) { inside++; worst = { m, c } }
}
check(seen > 0 && inside === 0, `the mark never in the card (${seen} frames seen, ${inside} in it${worst ? ` — mark ${show(worst.m)} card ${show(worst.c)}` : ''})`)
await p.screenshot({ path: `${dir}/2_run.png` })
check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
