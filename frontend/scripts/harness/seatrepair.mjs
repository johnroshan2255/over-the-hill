// seatrepair.mjs [outDir] — (2026-12-11, the user: "even from inside the car users can repair their car, no need to
// come outside; and for the new game give them 2 repair kits and 100 money"):
//   1  a new player: ◆ 100 and 2 repair kits (journal.ts NEW_COINS / NEW_KITS) — on the screen too
//   2  the car damaged, driving: no repair button (moving)
//   3  stopped, in the seat: the button over the car — "U  Repair · kit (2)"; U: repaired, a kit used (2 → 1)
//   4  a tap on the button works as well (the second kit) — a phone's way; on a desk the mouse is the view's: U
//   5  on foot the button still says R
//   node scripts/harness/seatrepair.mjs <outDir>   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'seatrepairshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message) })
// (a fresh browser: a new player; the save on — this browser's own, thrown away after)
await p.goto(`http://localhost:${PORT}/?sound=0&tour=0&tips=0&tier=low&solorace=0&dpr=fixed&damage=1`, { waitUntil: 'load', timeout: 120000 })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await sleep(3000)

// 1
const s1 = await p.evaluate(() => ({ coins: window.__oth.coins, kits: window.__oth.kits, shown: document.querySelector('.oth-coins .k b, .k b')?.textContent ?? null }))
check(s1.coins === 100 && s1.kits === 2, `a new player: ◆ ${s1.coins}, ${s1.kits} repair kits (on the screen: ${s1.shown})`)

// 2 damaged, moving
await p.evaluate(() => { const c = window.__oth.car; c.damage.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); c.damage.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 9, 'crash') })
await p.keyboard.down('KeyW')
await sleep(2500)
const moving = await p.evaluate(() => ({ kmh: window.__oth.car.speedKmh, on: document.querySelector('.oth-fixbtn')?.classList.contains('on'), whole: window.__oth.car.damage.whole }))
await p.keyboard.up('KeyW')
check(!moving.whole && moving.kmh > 5 && !moving.on, `damaged and moving (${moving.kmh.toFixed(0)} km/h): no repair button`)

// 3 stopped: the button, U
await p.keyboard.down('KeyS'); await sleep(2500); await p.keyboard.up('KeyS')
await p.waitForFunction(() => Math.abs(window.__oth.car.speedKmh) < 5, { timeout: 15000, polling: 100 }).catch(() => {})
await sleep(500)
const btn = await p.evaluate(() => { const e = document.querySelector('.oth-fixbtn'); return { on: e?.classList.contains('on'), text: e?.textContent ?? '' } })
await p.screenshot({ path: `${out}/1-seat-repair-button.png` })
check(btn.on && /^U/.test(btn.text) && /Repair · kit \(2\)/.test(btn.text), `stopped, in the seat: the button over the car — "${btn.text}"`)
await p.keyboard.press('KeyU')
await sleep(3200)
const r1 = await p.evaluate(() => ({ whole: window.__oth.car.damage.whole, kits: window.__oth.kits }))
check(r1.whole && r1.kits === 1, `U: repaired from the seat (whole ${r1.whole}), a kit used — ${r1.kits} left`)

// 4 a click on it
await p.evaluate(() => { const c = window.__oth.car; c.damage.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash') })
await sleep(800)
const at = await p.evaluate(() => { const e = document.querySelector('.oth-fixbtn.on'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
console.log('  the button at', at, at && await p.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className + ' z ' + getComputedStyle(e).zIndex : null }, at[0], at[1]), await p.evaluate(() => ({ whole: window.__oth.car.damage.whole, kmh: window.__oth.car.speedKmh, kit: window.__oth.kits })))
// (the button pressed as a finger does — a pointerdown on it; on a desk the mouse is held by the view while driving: U)
if (at) await p.evaluate(() => document.querySelector('.oth-fixbtn.on').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })))
await sleep(3200)
const r2 = await p.evaluate(() => ({ whole: window.__oth.car.damage.whole, kits: window.__oth.kits }))
check(!!at && r2.whole && r2.kits === 0, `a tap on the button: repaired — ${r2.kits} kits left`)

// 5 on foot: R
await p.evaluate(() => { const c = window.__oth.car; c.damage.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash') })
await p.keyboard.press('KeyF')
await sleep(4000)
const foot = await p.evaluate(() => ({ onFoot: window.__oth.onFoot ?? window.__oth.hero?.root?.visible ?? null, whole: window.__oth.car.damage.whole, any: document.querySelector('.oth-fixbtn')?.className, text: document.querySelector('.oth-fixbtn.on')?.textContent ?? '', key: document.querySelector('.oth-fixbtn kbd')?.textContent }))
console.log('  on foot:', JSON.stringify(foot))
check(foot.key === 'R', `on foot: the button's key back to R ("${foot.key}")`)

check(errs.length === 0, `no page errors (${errs.length})`)
await b.close()
console.log(ok ? 'all passed' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
