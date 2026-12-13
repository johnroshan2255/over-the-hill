// fuelphone.mjs [outDir] — THE PUMP'S AND THE PARACHUTE'S CARDS ON A PHONE HELD SIDEWAYS (2026-12-12 — docs/PLAN_fuel_chute.md
// §5.3, §6.1; Hank's card — docs/PLAN_hank.md): an emulated phone (touch, landscape, W × H — 780 × 360 by default, as cardclear.mjs), the car stopped in a
// shop's pump circle, then in Stillwater Field's parachute circle; checked: the card up, on the screen, clear of the door
// and the pads, its buttons a thumb's size and clear of the pads; the HUD's cans and parachute shown and on the screen;
// the fuel gauge under the speed. A frame of each.    (a dev server — PORT, 5200; ?save=0)   env: W, H
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/fuelphone'
fs.mkdirSync(dir, { recursive: true })
const W = +(process.env.W || 780), H = +(process.env.H || 360)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (v, what, d = '') => { console.log(`${v ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!v) ok = false }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage()
await p.emulate({ viewport: { width: W, height: H, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&dpr=fixed&time=0&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
await sleep(3000)
check(await p.evaluate(() => document.body.classList.contains('touch')), 'the phone\'s pads (body.touch)')
await p.evaluate(() => { window.__oth.fuel.cans = 2; window.__oth.fuel.chutes = 1; window.__oth.fuel.level = 0.4 })
await sleep(500)
const rect = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return r.width ? { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } : null }, sel)
const meet = (a, c) => a && c && a.l < c.r && a.r > c.l && a.t < c.b && a.b > c.t
const onScreen = (r) => r && r.l >= 0 && r.t >= 0 && r.r <= W && r.b <= H
const show = (r) => r ? `${r.l | 0},${r.t | 0}–${r.r | 0},${r.b | 0}` : 'none'
const pads = () => p.evaluate(() => [...document.querySelectorAll('.oth-touch button')].filter((e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > 0 && e.getBoundingClientRect().width > 0 }).map((e) => { const r = e.getBoundingClientRect(); return { k: e.dataset.k || e.dataset.key || e.className || e.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom } }))
const cardCheck = async (sel, name, shot) => {
  const card = await rect(sel), door = await rect('.oth-door.on'), P = await pads()
  console.log(`  ${name}: card ${show(card)}  door ${show(door)}`)
  check(!!card && onScreen(card), `${name}: the card up, on the screen`)
  check(!meet(card, door), `${name}: clear of the door`)
  const hit = P.filter((q) => meet(card, q))
  check(!hit.length, `${name}: clear of the pads${hit.length ? ' — under it: ' + hit.map((q) => `${q.k} ${show(q)}`).join(', ') : ''}`)
  const btns = await p.evaluate((sel) => [...document.querySelectorAll(`${sel} .oth-event-acts button`)].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } }), sel)
  check(btns.length > 0 && btns.every((r) => r.w >= 40 && r.h >= 40 && onScreen(r) && !P.some((q) => meet(r, q))), `${name}: its buttons a thumb's size, clear of the pads (${btns.map((r) => `${r.w | 0}×${r.h | 0}`).join(', ')})`)
  await p.screenshot({ path: `${dir}/${shot}.png` })
}
// 1 · a shop's pump: the car stopped in its circle
const pump = await p.evaluate(() => window.__oth.fuel.pumps.find((q) => q.kind === 'shop'))
await p.evaluate((q) => window.__oth.car.placeAt(q.x, q.z, 0), pump)
await p.waitForFunction(() => window.__oth.fuel.card, { timeout: 10000, polling: 200 }).catch(() => {})
await sleep(800)
await cardCheck('.oth-pump.on', `the pump (${pump.name})`, '1_pump')
// the HUD: cans, the parachute, the gauge
const hud = await p.evaluate(() => { const r = (e) => { if (!e) return null; const c = getComputedStyle(e); if (c.display === 'none') return null; const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width } }; return { cans: r(document.querySelector('.oth-coins .n')), chute: r(document.querySelector('.oth-coins .k.p')), gauge: r(document.querySelector('#drive .spd .fuel')) } })
check(!!hud.cans && onScreen(hud.cans), 'the cans on the HUD, on the screen', show(hud.cans))
check(!!hud.chute && onScreen(hud.chute), 'the parachute on the HUD, on the screen', show(hud.chute))
check(!!hud.gauge && onScreen(hud.gauge) && hud.gauge.w > 20, 'the fuel gauge under the speed', show(hud.gauge))
// 2 · the parachute circle by Stillwater Field
await p.evaluate(() => { window.__oth.fuel.chutes = 0 })
const cs = await p.evaluate(() => window.__oth.fuel.chuteShops()[0])
await p.evaluate((q) => window.__oth.car.placeAt(q.x, q.z, 0), cs)
await p.waitForFunction(() => window.__oth.fuel.chuteCard(), { timeout: 15000, polling: 200 }).catch(() => {})
await sleep(800)
await cardCheck('.oth-pump.on', `the parachute (${cs.name})`, '2_chute')
// 3 · HANK'S CARD (docs/PLAN_hank.md): far from a garage, the car hurt; called; at the bonnet
const hs = await p.evaluate(() => window.__oth.hank.roadSpot(700, 1400))
await p.evaluate((s) => { const o = window.__oth; o.car.placeAt(s.x, s.z, 0) }, hs)
await sleep(2500)
await p.evaluate(() => { const o = window.__oth; o.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'); o.giveCoins(2000); o.hank.call() })
await p.waitForFunction(() => window.__oth.hank.info.state === 'ready', { timeout: 240000, polling: 500 }).catch(() => {})
await sleep(800)
await cardCheck('.oth-hankcall.on', 'Hank', '3_hank')
check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
await b.close()
process.exit(ok ? 0 : 1)
