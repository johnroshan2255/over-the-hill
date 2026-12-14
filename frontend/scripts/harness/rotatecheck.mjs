// rotatecheck.mjs — THE ROTATE SCREEN (ui/rotate.ts, index.html `.oth-rotate` — 2026-12-14): a phone held upright sees
// it first — up before the game's code has come down, over the whole screen, its type ≥ 12 px; turned sideways it is
// gone; turned upright in play the game is PAUSED under it; MANDATORY — no way past it but the turn; TURN IT FOR ME does no harm
// where the browser refuses; never on a desk, a narrow desktop window or a tablet. Shots → rotateshots/.
//   node scripts/harness/rotatecheck.mjs   (PORT=5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const MAC = process.platform === 'darwin'
const CHROME = process.env.CHROME || (MAC ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync('rotateshots', { recursive: true })
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++ }
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const up = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, side = { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${MAC ? 'metal' : 'd3d11'}`, '--ignore-gpu-blocklist', '--mute-audio'] })
const state = (p) => p.evaluate(() => { const e = document.querySelector('.oth-rotate'); if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
  const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2), small = [...e.querySelectorAll('.rt-title, .rt-sub, button')].filter((x) => getComputedStyle(x).display !== 'none').map((x) => parseFloat(getComputedStyle(x).fontSize))
  return { on: cs.display !== 'none', covers: r.width >= innerWidth && r.height >= innerHeight, onTop: !!top && e.contains(top), minType: Math.min(...small), turn: getComputedStyle(e.querySelector('.rt-turn')).display !== 'none' } })
const errs = []

console.log('— 1 · a phone held upright: the first thing on the screen —')
let s
{
  // (the game's own code held back: the screen must be up without it — the page's load waits on that script, so the
  //  visit isn't awaited)
  const q = await b.newPage()
  await q.emulate({ viewport: up, userAgent: UA })
  await q.setRequestInterception(true)
  let held = 0
  q.on('request', (r) => { if (/\/src\/main\.ts/.test(r.url())) held++; else r.continue() })
  q.goto(`${BASE}/?rotate=1&save=0`, { waitUntil: 'load', timeout: 60000 }).catch(() => {})
  await q.waitForSelector('.oth-rotate', { timeout: 30000 })
  await sleep(800)
  ok(held > 0 && !(await q.evaluate(() => !!document.querySelector('.oh-item'))), `(the game's code held back: ${held} request)`)
  s = await state(q)
  ok(s?.on && s.covers && s.onTop, `up before the game's code has come down, over the whole screen (${JSON.stringify(s)})`)
  ok(s?.minType >= 12, `its type ≥ 12 px (${s?.minType})`)
  await q.screenshot({ path: 'rotateshots/1_upright.png' })
  await q.close()
}
const p = await b.newPage()
p.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
await p.emulate({ viewport: up, userAgent: UA })
await p.goto(`${BASE}/?rotate=1&save=0&tier=low&intro=0&tour=0&companion=off&solorace=0&hour=12&weather=clear`, { waitUntil: 'load', timeout: 120000 })
// (these words in the address start the game by themselves: no title to click through)
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 300 })
await sleep(3000)
s = await state(p)
ok(s?.on && s.onTop, 'still up, over the game once it has loaded')
await p.screenshot({ path: 'rotateshots/2_upright_game.png' })

console.log('— 2 · turned sideways: gone —')
await p.emulate({ viewport: side, userAgent: UA }); await sleep(700)
s = await state(p)
ok(s && !s.on, 'gone when the phone is turned')
await p.screenshot({ path: 'rotateshots/3_sideways_game.png' })

console.log('— 3 · turned upright in play: the game paused under it —')
const free = await p.evaluate(() => [...document.querySelectorAll('.oh-item')].filter((e) => e.offsetParent).length)
ok(free === 0, `sideways and in play: no menu up (${free} items)`)
await sleep(1500)
const before = await p.evaluate(() => window.__oth.hud?.paused?.() ?? null)
await p.emulate({ viewport: up, userAgent: UA }); await sleep(1200)
s = await state(p)
const paused = await p.evaluate(() => ({ menu: [...document.querySelectorAll('.oh-item')].filter((e) => e.offsetParent).length }))
ok(s?.on && s.onTop, 'up again over the game')
await p.emulate({ viewport: side, userAgent: UA }); await sleep(900)
const menu = await p.evaluate(() => [...document.querySelectorAll('.oh-item')].filter((e) => e.offsetParent).map((e) => e.textContent.trim().split(/\s{2,}|\n/)[0]).slice(0, 4))
ok(menu.length > 0, `the game paused under it: turned back, the pause menu is up (${menu.join(', ')}; before ${before}, items ${paused.menu})`)
await p.screenshot({ path: 'rotateshots/4_sideways_paused.png' })

console.log('— 4 · mandatory: no way past it but turning the phone —')
await p.emulate({ viewport: up, userAgent: UA }); await sleep(700)
const ways = await p.evaluate(() => [...document.querySelectorAll('.oth-rotate button')].filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.textContent.trim()))
ok(!ways.some((t) => !/turn/i.test(t)) && !(await p.evaluate(() => !!document.querySelector('.oth-rotate .rt-skip'))), `no button but the one that turns it (${ways.join(', ') || 'none'})`)
// (taps all over it, Escape: still up, nothing under it touched — the pause menu as it was)
const menu0 = await p.evaluate(() => [...document.querySelectorAll('.oh-item')].filter((e) => e.offsetParent).length)
for (const [x, y] of [[195, 60], [20, 20], [370, 20], [20, 824], [370, 824], [40, 300]]) await p.touchscreen.tap(x, y)
await p.keyboard.press('Escape'); await sleep(600)
s = await state(p)
const menu1 = await p.evaluate(() => [...document.querySelectorAll('.oh-item')].filter((e) => e.offsetParent).length)
ok(s?.on && s.onTop, 'tapped all over, Escape pressed: still up')
ok(menu1 === menu0, `nothing under it touched (the menu's ${menu0} items → ${menu1})`)
await p.emulate({ viewport: side, userAgent: UA }); await sleep(500); await p.emulate({ viewport: up, userAgent: UA }); await sleep(600)
s = await state(p)
ok(s?.on, 'turned and turned back upright: up again')
await p.screenshot({ path: 'rotateshots/5_upright_again.png' })
await p.close()

console.log('— 5 · TURN IT FOR ME, where the browser refuses —')
{
  const q = await b.newPage()
  q.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
  await q.emulate({ viewport: up, userAgent: UA })
  await q.goto(`${BASE}/?rotate=1&save=0`, { waitUntil: 'load' })
  await q.waitForFunction(() => document.querySelectorAll('.oh-item').length > 0, { timeout: 240000, polling: 300 })
  await sleep(800)
  s = await state(q)
  console.log(`   the button ${s.turn ? 'shown' : 'not shown'} here`)
  if (s.turn) {
    const t = await q.evaluate(() => { const r = document.querySelector('.oth-rotate .rt-turn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
    await q.touchscreen.tap(t.x, t.y); await sleep(1200)
    s = await state(q)
    ok(!!s, `tapped: nothing broken (${s.on ? 'still asking' : 'turned'}, the button ${s.turn ? 'kept' : 'taken away'})`)
    await q.screenshot({ path: 'rotateshots/6_after_turn.png' })
  }
  await q.close()
}

console.log('— 6 · never on a desk, a narrow window, a tablet, a phone already sideways —')
for (const [name, vp, ua] of [['a desk 1280×720', { width: 1280, height: 720 }, null], ['a narrow desktop window 400×800', { width: 400, height: 800 }, null],
  ['a tablet upright 820×1180', { width: 820, height: 1180, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'],
  ['a phone sideways 844×390', side, UA]]) {
  const q = await b.newPage()
  if (ua) await q.emulate({ viewport: vp, userAgent: ua }); else await q.setViewport(vp)
  await q.goto(`${BASE}/?rotate=1&save=0`, { waitUntil: 'domcontentloaded' }); await sleep(900)
  s = await state(q)
  ok(s && !s.on, `${name}: not shown`)
  await q.close()
}
// (and the other harnesses: under automation without ?rotate=1 it is off — an upright phone shot as before)
{
  const q = await b.newPage()
  await q.emulate({ viewport: up, userAgent: UA })
  await q.goto(`${BASE}/?save=0`, { waitUntil: 'load' })
  await q.waitForFunction(() => document.querySelectorAll('.oh-item').length > 0, { timeout: 240000, polling: 300 }); await sleep(500)
  s = await state(q)
  ok(s && !s.on, 'the other harnesses (no ?rotate=1): off once the code is up')
  await q.close()
}
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
await b.close()
process.exit(fail ? 1 : 0)
