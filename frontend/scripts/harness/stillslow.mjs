// stillslow.mjs — a slow graphics card (an 8K picture, every frame rate counted slow): 67 % by itself and never lower, no question in the middle
// of its look, then STILL SLOW? (SlowCard.ts, 2026-12-29). A `--mode devtools` build served:  node scripts/harness/stillslow.mjs <port> <out> Y|N|X
//   Y faster, 50 % kept · N 67 % kept · X no faster: back to 67 %, and said so
import { createRequire } from 'node:module'
import fs from 'node:fs'
const puppeteer = createRequire(import.meta.url)('puppeteer-core')
const [port, out, key] = process.argv.slice(2), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); fs.mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 170000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 4 } })
const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); let bad = 0
const ok = (c, w, x = '') => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', `[${key}]`, w, typeof x === 'string' ? x : JSON.stringify(x)) }
await p.goto(`http://localhost:${port}/?time=0&hour=12&slowcard=1&slowfps=1000&autofps=1000&save=0&tour=0&tips=0&intro=0&solorace=0&daily=0&pick=0&companion=off&sound=0&weather=clear&report=0&maxdpr=4`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length && window.__oth?.slowCard, { timeout: 120000, polling: 200 })
await p.evaluate(() => { window.__log = []; window.__toasts = new Set(); let l = ''; setInterval(() => { const c = window.__oth.slowCard, s = [document.querySelector('canvas').width, c.phase, !!(c.aWas || c.aTo), c.last].join('|'); if (s !== l) window.__log.push(l = s); const t = document.querySelector('.oth-toast.on')?.textContent; if (t) window.__toasts.add(t) }, 100) })
const S = () => p.evaluate(() => { const c = window.__oth.slowCard, e = document.querySelector('.oth-slow'); return { w: document.querySelector('canvas').width, phase: c.phase, last: c.last, steps: c.steps.join('>'), word: localStorage.getItem('overhill.slowcard'), on: e.classList.contains('on'), text: e.innerText.replace(/\s+/g, ' '), look: document.querySelector('.oth-lookbtn').innerText.replace(/\s+/g, ' ') } })
const until = async (f, ms) => { const t = Date.now(); let s; do { s = await S(); if (f(s)) return s; await sleep(150) } while (Date.now() - t < ms); return null }
const w0 = (await S()).w
let s = await until((q) => q.on, 75000)
ok(s && /still slow/i.test(s.text), 'the first question is STILL SLOW?', s ?? await S())
ok(s && Math.abs(s.w / w0 - .67) < .02 && !/50/.test(s.steps), 'at 67 % by itself, never 50', s?.steps)
const log = await p.evaluate(() => window.__log); ok(!log.some((l) => { const q = l.split('|'); return q[1] === 'ask' && q[2] === 'true' }), 'no question in the middle of its look', log)
await p.screenshot({ path: `${out}/${key}-ask.jpg`, type: 'jpeg', quality: 70 })
if (key === 'N') {
  await p.keyboard.press('KeyN'); await sleep(14000); s = await S()
  ok(!s.on && Math.abs(s.w / w0 - .67) < .02 && s.word === 'best', 'N: 67 % kept, not asked again', s)
} else {
  if (key === 'Y') await p.evaluate(() => { window.__oth.slowCard.was = 0 })
  await p.keyboard.press('KeyY'); await sleep(500); s = await S()
  ok(Math.abs(s.w / w0 - .5) < .02 && s.phase === 'done', 'Y: 50 % at once', s)
  await p.evaluate((k) => { window.__oth.slowCard.was = k === 'Y' ? 1000 : 0.001 }, key); await sleep(9500); s = await S()
  if (key === 'Y') ok(Math.abs(s.w / w0 - .5) < .02 && s.last === 'helped', 'faster: 50 % kept', s)
  else { ok(Math.abs(s.w / w0 - .67) < .02 && s.last === 'no help', 'no faster: back to 67 %', s); const t = await p.evaluate(() => [...window.__toasts]); ok(t.some((x) => /as it was/.test(x)) && !t.some((x) => /best look is back/.test(x)), 'and says so truly', t) }
}
await p.keyboard.press('Slash'); await sleep(700); s = await S(); ok(s.w === w0 && s.word === 'best', '/ : the best look', s)
ok(!errs.length, 'no page errors', errs); await b.close(); process.exit(bad ? 1 : 0)
