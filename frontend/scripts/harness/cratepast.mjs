// cratepast.mjs [outDir] — THE FIRST CRATE ROLLED PAST (2026-12-25, firstten.mjs: 10 m past it the tutorial still said E, and E was the
// winch — no way on): past it and stopped, E does nothing (no winch), the drive step is back and Hank says to back up; backed into
// the circle E opens it, and the tutorial goes on.   env: PORT (5200)
import { createRequire } from 'node:module'
import fs from 'node:fs'
const pp = createRequire(import.meta.url)('puppeteer-core'), pu = pp.default ?? pp, OUT = process.argv[2]
if (OUT) fs.mkdirSync(OUT, { recursive: true })
const b = await pu.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--mute-audio', '--ignore-gpu-blocklist'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0
const check = (ok, w, m = '') => { if (!ok) bad++; console.log(ok ? 'PASS ' : 'FAIL ', w, m) }
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&time=0&save=0&dpr=fixed&weather=clear&sound=0&tour=1&intro=0&companion=off&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && document.querySelector('.oth-tut-card.on'), { timeout: 120000, polling: 200 })
const S = () => p.evaluate(() => { const o = window.__oth; return { task: document.querySelector('.oth-tut-do.on')?.innerText.replace(/\s+/g, ' ') ?? '', hank: document.querySelector('.oth-tut-hank.on')?.innerText.replace(/\s+/g, ' ') ?? '', winch: o.winch.state, near: !!o.crates.near, opened: o.crates.startersOpened, line: document.querySelector('.oth-obj')?.innerText.replace(/\s+/g, ' ') ?? '' } })
const until = async (f, ms) => { const t = Date.now(); for (;;) { const s = await S(); if (f(s)) return s; if (Date.now() - t > ms) return null; await sleep(150) } }
const put = (d) => p.evaluate((d) => { const o = window.__oth, c = o.crates.spots.find((q) => q.id >= 900000); o.car.sim.place(c.x + d, o.height(c.x + d, c.z) + 0.7, c.z, Math.PI / 2) }, d)
await sleep(900); await p.keyboard.press('Enter')
check(await until((s) => /yellow circle/i.test(s.line), 15000), 'told to drive to the circle')
await put(5); let s = await until((q) => /open the crate/i.test(q.line), 15000)
check(s, 'in the circle: open the crate', s?.line)
await put(11); s = await until((q) => /yellow circle/i.test(q.line), 6000)
check(s && !s.near, 'rolled past: the drive step is back, not "E — open"', s?.line)
s = await until((q) => /back up/i.test(q.hank), 12000); check(s, 'Hank says how', s?.hank); if (OUT) await p.screenshot({ path: `${OUT}/past.png` })
await p.keyboard.press('KeyE'); await sleep(600); s = await S()
check(s.winch === 'stowed', 'E there: no winch', s.winch)
await put(5); await until((q) => /open the crate/i.test(q.line) && q.near, 15000); await sleep(1500); await p.keyboard.press('KeyE')
s = await until((q) => q.opened > 0, 5000); check(s, 'back in the circle: E opens it')
const card = await p.waitForFunction(() => document.querySelector('.oth-tut-card.on')?.innerText.replace(/\s+/g, ' '), { timeout: 15000, polling: 150 }).then((h) => h.jsonValue(), () => null)
check(/wheel/i.test(card ?? ''), 'and the tutorial goes on: the next lesson\'s card', card?.slice(0, 60)); await sleep(800); await p.keyboard.press('Enter')
check(await until((q) => /call hank/i.test(q.line), 12000), 'closed: call Hank', (await S()).line)
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0)
