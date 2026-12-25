// slowcard.mjs [outDir] — "GAME FEELING SLOW?" (src/oth/SlowCard.ts — 2026-12-25): every machine counted slow (?slowfps=1000):
//   it asks after some seconds at the wheel, in the event card's place, on the screen and over nothing; N keeps the best look
//   for good; Y draws at 75 % at once, UNDO puts it back; no faster — put back by itself; faster — kept; never while paused.
//   env: PORT (5200), CHROME
import { createRequire } from 'node:module'
import fs from 'node:fs'
const pp = createRequire(import.meta.url)('puppeteer-core'), puppeteer = pp.default ?? pp
const PORT = process.env.PORT || 5200, OUT = process.argv[2]
if (OUT) fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 200000, args: ['--use-angle=d3d11', '--mute-audio', '--ignore-gpu-blocklist'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)))
let bad = 0, n = 0
const check = (ok, what, more = '') => { n++; if (!ok) bad++; console.log(ok ? 'PASS ' : 'FAIL ', what, more) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const S = () => p.evaluate(() => { const o = window.__oth, c = o.slowCard, e = document.querySelector('.oth-slow'), r = e.getBoundingClientRect(); return { phase: c.phase, last: c.last, on: e.classList.contains('on'), text: e.innerText.replace(/\s+/g, ' '), box: [r.left, r.top, r.right, r.bottom].map(Math.round), res: JSON.parse(localStorage.getItem('overhill.settings.v1') ?? '{}').resolution ?? '100', w: document.querySelector('canvas').width, key: localStorage.getItem('overhill.slowcard') } })
const until = async (f, ms) => { const t = Date.now(); for (;;) { const s = await S(); if (f(s)) return s; if (Date.now() - t > ms) return null; await sleep(200) } }
const again = () => p.evaluate(() => { const c = window.__oth.slowCard; localStorage.removeItem('overhill.slowcard'); c.last = null; c.rest = 0; c.t = 9; c.n = 540; c.busy = 0 })
const shot = (name) => OUT && p.screenshot({ path: `${OUT}/${name}.png` })
await p.goto(`http://localhost:${PORT}/?tier=ultra&time=0&hour=12&slowcard=1&slowfps=1000&save=0&tour=0&tips=0&intro=0&solorace=0&companion=off&sound=0&weather=clear`, { waitUntil: 'load', timeout: 120000 })
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length && window.__oth?.slowCard, { timeout: 120000, polling: 200 })
const w0 = (await S()).w
check(!(await S()).on, 'not asked at once')
let s = await until((q) => q.on, 60000)
check(s?.phase === 'ask', 'asked after some seconds at the wheel', s?.text)
await shot('1-ask-1280')
await p.setViewport({ width: 836, height: 426 }); await sleep(400); await shot('2-ask-836'); s = await S()
check(s.box[0] >= 0 && s.box[2] <= 836 && s.box[3] <= 426, 'whole on CrazyGames\' small frame', JSON.stringify(s.box))
const over = await p.evaluate(() => { const c = document.querySelector('.oth-slow').getBoundingClientRect(); return [...document.querySelectorAll('body > div, body > button')].filter((e) => { const r = e.getBoundingClientRect(), st = getComputedStyle(e); return !e.classList.contains('oth-slow') && e.innerText?.trim() && r.width < 700 && st.display !== 'none' && st.visibility !== 'hidden' && +st.opacity > 0.05 && r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top }).map((e) => e.className) })
check(!over.length, 'over nothing else on the screen', over.join(', '))
await p.setViewport({ width: 1280, height: 720 }); await sleep(300)
await p.keyboard.press('KeyN'); await sleep(300); s = await S()
check(!s.on && s.last === 'kept' && s.res === '100' && s.key === 'best', 'N: the best look kept, and remembered')
await p.evaluate(() => { const c = window.__oth.slowCard; c.last = null; c.t = 9; c.n = 540 }); await sleep(2500)
check(!(await S()).on, 'answered: not asked again')
await again(); s = await until((q) => q.on, 8000); check(!!s, '(asked afresh)')
await p.keyboard.press('KeyY'); await sleep(500); s = await S()
check(s.phase === 'done' && s.res === '75' && Math.abs(s.w / w0 - 0.75) < 0.02, 'Y: drawn at 75 % at once, no reload', `${w0} → ${s.w} px`)
await shot('3-done')
await p.keyboard.press('KeyN'); await sleep(400); s = await S()
check(s.last === 'undone' && s.res === '100' && s.w === w0, 'UNDO: as it was')
await again(); await until((q) => q.on, 8000)
await p.evaluate(() => document.querySelector('.oth-slow button.yes').click()); await p.evaluate(() => { window.__oth.slowCard.was = 0.001 })
s = await until((q) => q.last === 'no help', 14000)
check(s?.res === '100' && s?.w === w0, 'the button too; no faster for it: the best look put back by itself')
await again(); await until((q) => q.on, 8000); await p.keyboard.press('KeyY'); await p.evaluate(() => { window.__oth.slowCard.was = 1000 })
s = await until((q) => q.last === 'helped', 14000); await sleep(300)
check(s?.res === '75', 'faster for it: kept')
const top = () => p.evaluate(() => document.querySelector('.oth-lookbtn').innerText.replace(/\s+/g, ' '))
check(/smooth/i.test(await top()), 'the button at the top says so', await top())
await p.keyboard.press('Slash'); await sleep(400); s = await S()
check(s.res === '100' && s.w === w0 && /best/i.test(await top()), '/: the best look back', await top())
await p.evaluate(() => document.querySelector('.oth-lookbtn').click()); await sleep(400); s = await S()
check(s.res === '75' && s.key === 'smoother', 'the button clicked: smoother'); await shot('4-top-1280')
await p.evaluate(() => document.body.classList.add('oth-fs-none')); await p.setViewport({ width: 836, height: 426 }); await sleep(3500); await shot('5-top-836')
const lap = await p.evaluate(() => { const c = document.querySelector('.oth-lookbtn').getBoundingClientRect(); return [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(), st = getComputedStyle(e); const q = e.closest('.oth-compass')?.getBoundingClientRect(); return !(q && q.right <= c.left) && !e.closest('.oth-lookbtn') && !e.children.length && r.width && r.width < 700 && st.visibility !== 'hidden' && +st.opacity > 0.05 && e.tagName !== 'CANVAS' && r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top }).map((e) => e.className || e.tagName) })
check(!lap.length, 'the button over nothing on the small frame', lap.join(', ')); await p.setViewport({ width: 1280, height: 720 }); await sleep(300)
await p.keyboard.press('Slash'); await sleep(300)
await again(); await p.evaluate(() => window.__oth.slowCard.ask()); await sleep(300); await p.keyboard.press('Backquote'); await sleep(700)
const paused = await p.evaluate(() => { const e = document.querySelector('.oth-slow'), m = document.querySelector('.oh-front'); if (!m) return 'no menu'; const r = e.getBoundingClientRect(); return r.width ? (m.contains(document.elementFromPoint(r.left + 20, r.top + 10)) ? 'under' : 'OVER') : 'hidden' })
check(paused === 'under' || paused === 'hidden', 'never over the pause menu', paused)
check(!errs.length, 'no page errors', errs.join(' | '))
console.log(bad ? `${bad} FAILED of ${n}` : `ALL PASS (${n}/${n})`); await b.close(); process.exit(bad ? 1 : 0)
