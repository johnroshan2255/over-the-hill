// THE DAMAGE CALL (main.ts — 2026-12-13; ONE BUTTON AND ITS CHOICES since 2026-12-15): the car hurt past 60 % → the
// panel's REPAIR (5) → PAY double (7) · USE KIT (8) · CALL HANK half (9), each greyed when it can't be had; the tank
// EMPTY → PETROL (6) → USE CAN (8) · CALL HANK (9). Every choice taken and refused, by the keys — and, PHONE=1, on a
// phone's screen by taps (the same panel, clear of the pedals). Then the percentage's rules (the engine's alone).
//   node scripts/harness/dmgcall.mjs     env: GAME (http://localhost:5200), OUT (shots), PHONE=1
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:5200', OUT = process.env.OUT || os.tmpdir(), PHONE = !!process.env.PHONE
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-dc-'))
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
if (PHONE) await p.emulate({ viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fail++ }
// (?hankfar= huge: every place is "near a garage" — a car that drives is offered the GPS, one that can't gets Hank)
await p.goto(`${GAME}/?save=0&intro=0&tour=0&tips=0&solorace=0&sound=0&report=0&companion=off&hankfar=100000${PHONE ? '&tier=low&rotate=0' : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 400000, polling: 200 })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent))?.click())
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 200000, polling: 200 })
await sleep(3000)
const state = () => p.evaluate(() => {
  const o = window.__oth, d = o.car.damage, el = document.querySelector('.oth-dmgcall')
  const btn = (x) => ({ t: x.innerText.replace(/\s+/g, ' ').trim(), off: x.disabled })
  return { pct: Math.round(d.percent * 100), cost: d.cost, dead: d.dead, whole: d.whole, coins: o.journal.coins, kits: o.journal.kits ?? 0, cans: o.journal.cans ?? 0, fuel: +o.car.fuel.toFixed(2),
    shown: el.classList.contains('on'), head: el.querySelector('.h').innerText.replace(/\s+/g, ' ').trim(), rows: [...el.querySelectorAll('.rows button')].map(btn), open: el.classList.contains('open'), opts: el.classList.contains('open') ? [...el.querySelectorAll('.opts button')].map(btn) : [], hank: o.hank.info?.state ?? null }
})
const set = (v) => p.evaluate((v) => { const o = window.__oth; for (const k of ['coins', 'kits', 'cans']) if (k in v) o.journal[k] = v[k]; if ('fuel' in v) o.car.fuel = v.fuel }, v).then(() => sleep(450))
// (a button pressed: its key on a desk, a tap on a phone)
const press = async (sel, key) => {
  if (!PHONE) await p.keyboard.press(key)
  else { const r = await p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const q = e.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2] }, sel); if (r) await p.touchscreen.tap(r[0], r[1]) }
  await sleep(450)
}
const main = (a) => press(`.oth-dmgcall .rows button[data-a="${a}"]`, a === 'repair' ? 'Digit5' : 'Digit6')
const opt = (n, key) => press(`.oth-dmgcall .opts button[data-o="${n}"]`, `Digit${key}`)
const kill = () => p.evaluate(() => { const d = window.__oth.car.damage; for (let i = 0; i < 60 && !d.dead; i++) d.hit(0, 0.6, -2.1, 0, 0, 1, 16, 'crash') }).then(() => sleep(600))
const offs = (s) => s.opts.map((o) => (o.off ? 'off' : 'on')).join(' ')
const shot = (n) => p.screenshot({ path: path.join(OUT, `dmgcall${PHONE ? '-phone' : ''}-${n}.png`) })

let s = await state()
ok(!s.shown, `a whole car, the tank not empty: no panel`)
await p.evaluate(() => window.__oth.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 9, 'crash')); await sleep(600)
s = await state()
ok(!s.shown, `a light knock (${s.pct} %): no panel`)
for (let i = 0; i < 8; i++) {
  s = await state(); if (s.pct >= 60) break
  await p.evaluate(() => { const d = window.__oth.car.damage; d.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); d.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 11, 'crash') }); await sleep(300)
}
await sleep(600)
s = await state()
ok(s.shown && s.rows.length === 1 && /^(5 )?Repair$/i.test(s.rows[0].t) && !s.open, `badly hurt (${s.pct} %): the panel, one REPAIR button, nothing open — "${s.head}" [${s.rows.map((r) => r.t).join(' | ')}]`)
await main('repair'); s = await state()
ok(s.open && s.opts.length === 3 && /pay/i.test(s.opts[0].t) && /kit/i.test(s.opts[1].t), `REPAIR pressed: three choices — ${s.opts.map((o) => o.t).join(' | ')}`)
ok(/garage .* gps/i.test(s.opts[2].t) && !s.opts[2].off, `a car that drives, a garage near: the third is the GPS to it — "${s.opts[2].t}"`)
await main('repair'); s = await state()
ok(!s.open, 'REPAIR pressed again: closed')

// THE USER'S CASE: the engine dead, two kits, no money
await kill(); await set({ coins: 0, kits: 0 }); await main('repair'); s = await state()
ok(s.pct === 100 && /call hank · tow/i.test(s.opts[2]?.t ?? ''), `the engine dead (100 %): Hank's tow whatever the distance — "${s.opts[2]?.t}"`)
ok(offs(s) === 'off off off', `no money, no kit: all three greyed (${offs(s)}) — ${s.opts.map((o) => o.t).join(' | ')}`)
await shot('none')
await opt(0, 7); await opt(1, 8); await opt(2, 9); await sleep(2600); s = await state()
ok(s.dead && s.hank === 'off' && s.coins === 0, 'greyed choices pressed: nothing happens')
await set({ kits: 2 }); s = await state()
ok(offs(s) === 'off on off' && /2 left/i.test(s.opts[1].t), `two kits, no money: only USE KIT lit (${offs(s)}) — "${s.opts[1].t}"`)
await shot('kit')
await opt(1, 8); await sleep(3000); s = await state()
ok(s.whole && s.kits === 1 && !s.shown, `USE KIT: the car whole, ${s.kits} kit left, the panel gone`)
// paid for
await kill(); s = await state(); const pay = s.cost * 2, half = Math.ceil(s.cost / 2)
await set({ coins: pay + 7, kits: 0 }); await main('repair'); s = await state()
ok(offs(s) === 'on off on' && s.opts[0].t.includes(`${pay} ◆`) && s.opts[2].t.includes(`${half} ◆`), `the money for it, no kit: PAY and HANK lit (${offs(s)}) — ${s.opts.map((o) => o.t).join(' | ')}`)
await opt(0, 7); await sleep(2400); s = await state()
ok(s.whole && s.coins === 7, `PAY: the car whole, ${pay} ◆ paid (${s.coins} left)`)
// Hank's price only
await kill(); s = await state(); const half2 = Math.ceil(s.cost / 2)
await set({ coins: half2 - 1 }); await main('repair'); s = await state()
ok(offs(s) === 'off off off', `one ◆ short of Hank's ${half2}: all greyed (${offs(s)})`)
await set({ coins: half2 }); s = await state()
ok(offs(s) === 'off off on', `Hank's ${half2} ◆ in hand: only CALL HANK lit (${offs(s)})`)
await opt(2, 9); await sleep(1200); s = await state()
ok(s.hank === 'coming' && !s.shown, `CALL HANK: he is ${s.hank}, the panel gone`)
await p.evaluate(() => { const o = window.__oth; o.hank.reset(); o.car.damage.repair() }); await sleep(800)

// PETROL: the tank empty
await set({ fuel: 0, coins: 0, cans: 0 }); s = await state()
ok(s.shown && /out of petrol/i.test(s.head) && s.rows.length === 1 && /petrol/i.test(s.rows[0].t), `the tank empty: the panel — "${s.head}" [${s.rows.map((r) => r.t).join(' | ')}]`)
await main('petrol'); s = await state()
ok(s.opts.length === 2 && offs(s) === 'off off', `PETROL pressed, no can, no money: both greyed — ${s.opts.map((o) => o.t).join(' | ')}`)
await shot('petrol-none')
await set({ cans: 1 }); s = await state()
ok(offs(s) === 'on off', `a can carried: USE CAN lit (${offs(s)}) — "${s.opts[0].t}"`)
await opt(0, 8); await sleep(2200); s = await state()
ok(s.fuel >= 0.24 && s.cans === 0 && !s.shown, `USE CAN: the tank ${Math.round(s.fuel * 100)} %, no can left, the panel gone`)
await set({ fuel: 0, coins: 500 }); await main('petrol'); s = await state()
ok(offs(s) === 'off on' && /call hank · fill \d+ ◆/i.test(s.opts[1].t), `money, no can: CALL HANK lit (${offs(s)}) — "${s.opts[1].t}"`)
await opt(1, 9); await sleep(1200); s = await state()
ok(s.hank === 'coming' && !s.shown, `CALL HANK for petrol: he is ${s.hank}${s.hank === 'coming' ? '' : ' — ' + await p.evaluate(() => document.querySelector('.oth-toast')?.textContent)}`)
await p.evaluate(() => window.__oth.hank.reset()); await sleep(600)
// both at once
await kill(); await set({ fuel: 0, coins: 0, kits: 1, cans: 1 }); await main('repair'); s = await state()
ok(s.rows.length === 2 && s.opts.length === 3, `dead AND dry: REPAIR and PETROL, REPAIR's three open — [${s.rows.map((r) => r.t).join(' | ')}]`)
// (nothing of it off the screen, and on a phone clear of the pedals' side: the right half's lower part)
const box = await p.evaluate(() => { const q = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] }; const el = document.querySelector('.oth-dmgcall'); return { panel: q(el), opts: q(el.querySelector('.opts')), w: innerWidth, h: innerHeight, small: Math.min(...[...el.querySelectorAll('button span, .h b')].map((e) => parseFloat(getComputedStyle(e).fontSize))) } })
// (… and on a phone clear of the pedals below and of the door button beside it)
const clear = await p.evaluate(() => { const q = (e) => (e && getComputedStyle(e).display !== 'none' ? e.getBoundingClientRect() : null); const el = document.querySelector('.oth-dmgcall'), mine = [q(el), q(el.querySelector('.opts'))]; const hit = (a, c) => a && c && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom; const bad = []; for (const sel of ['.oth-door', '.oth-touch button', '.oth-coins', '.oth-wheel-btn', '.oth-fixbtn.on']) for (const e of document.querySelectorAll(sel)) { const r = q(e); if (r && r.width && mine.some((m) => hit(m, r))) bad.push(sel + ' ' + (e.textContent || '').trim().slice(0, 12)) } return bad })
ok(box.opts[0] >= 0 && box.panel[2] <= box.w && Math.max(box.panel[3], box.opts[3]) <= box.h && clear.length === 0, `on the screen, over no other button: the panel ${box.panel}, its choices ${box.opts} of ${box.w}×${box.h}${clear.length ? ' — over ' + clear.join(', ') : ''}`)
ok(box.small >= 12, `its text ≥ 12 px (${box.small})`)
await shot('both')
await main('petrol'); s = await state()
ok(s.opts.length === 2 && /can/i.test(s.opts[0].t), `PETROL pressed: its two instead — ${s.opts.map((o) => o.t).join(' | ')}`)
await p.evaluate(() => { const o = window.__oth; o.car.damage.repair(); o.car.fuel = 1 }); await sleep(600)

// THE PERCENTAGE IS THE ENGINE'S (2026-12-14 — the user: "car won't blast, only the engine will stop working … make
// sure the damage percentage is shown according to the engine"): 100 % only with the engine dead; a battered body with
// a sound engine reads low, and the panel's number is that same share
for (let i = 0; i < 30; i++) await p.evaluate(() => window.__oth.car.damage.hit(1.1, 0.5, 0.5, -1, 0, 0, 12, 'crash'))
await sleep(600)
const body = await p.evaluate(() => { const d = window.__oth.car.damage; return { pct: Math.round(d.percent * 100), engine: Math.round(d.engine), dead: d.dead } })
const eng = (d) => Math.min(99, Math.round((1 - d.engine / 1000) * 100))
ok(body.dead || body.pct < 100, `side blows: ${body.pct} % with the engine ${body.dead ? 'dead' : 'running'}`)
ok(body.dead || Math.abs(body.pct - eng(body)) <= 1, `the engine's share: ${body.pct} % shown, engine ${body.engine} / 1000 → ${eng(body)} %`)
const bodyOnly = await p.evaluate(() => { const d = window.__oth.car.damage; d.engine = 1000; for (const w of d.wheels) w.flat = true; for (let k = 0; k < d.lamps.length; k++) d.lamps[k] = true; return { pct: Math.round(d.percent * 100) } })
ok(bodyOnly.pct === 0, `a battered body, the engine sound: ${bodyOnly.pct} %`)
await kill()
const dead = await p.evaluate(() => { const d = window.__oth.car.damage; return { pct: Math.round(d.percent * 100), dead: d.dead, text: document.querySelector('.oth-dmgcall em')?.textContent } })
ok(dead.dead && dead.pct === 100 && dead.text === '100 %', `the engine killed: ${dead.pct} %, the panel "${dead.text}"`)
ok(errs.length === 0, `no page errors ${errs.slice(0, 3).join(' | ')}`)
console.log(fail ? 'SOME FAILED' : 'ALL PASS')
await b.close(); fs.rmSync(dir, { recursive: true, force: true })
process.exit(fail ? 1 : 0)
