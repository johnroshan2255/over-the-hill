// THE DAMAGE CALL (main.ts — 2026-12-13): the car hurt past 60 % → the panel (CALL HANK half, REPAIR HERE double);
// REPAIR HERE pays double and mends; Hank's price half. env: GAME (http://localhost:5200), OUT
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:5200', OUT = process.env.OUT || '.'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-dc-'))
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`${GAME}/?save=0&intro=0&sound=0&report=0`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 400000, polling: 200 })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent))?.click())
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 200000, polling: 200 })
await new Promise((r) => setTimeout(r, 3000))
const state = () => p.evaluate(() => { const d = window.__oth.car.damage, el = document.querySelector('.oth-dmgcall'); return { pct: Math.round(d.percent * 100), cost: d.cost, coins: window.__oth.journal.coins, shown: el.classList.contains('on'), text: el.innerText.replace(/\s+/g, ' ') } })
console.log('whole:', JSON.stringify(await state()))
// a light knock: under 60 %
await p.evaluate(() => window.__oth.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 9, 'crash'))
await new Promise((r) => setTimeout(r, 600))
console.log('light knock:', JSON.stringify(await state()))
// hard crashes till past 60 %
for (let i = 0; i < 8; i++) {
  const s = await state(); if (s.pct >= 60) break
  await p.evaluate(() => { const d = window.__oth.car.damage; d.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); d.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 11, 'crash') })
  await new Promise((r) => setTimeout(r, 300))
}
await new Promise((r) => setTimeout(r, 600))
const hurt = await state()
console.log('badly hurt:', JSON.stringify(hurt))
await p.screenshot({ path: path.join(OUT, 'dmgcall.png') })
// enough coins to pay double, then 6
await p.evaluate((c) => { window.__oth.journal.coins = c }, hurt.cost * 2 + 50)
await new Promise((r) => setTimeout(r, 400))
const before = await state()
await p.keyboard.press('Digit6')
await new Promise((r) => setTimeout(r, 2500))
const after = await state()
console.log('repair here:', JSON.stringify(after), `paid ${before.coins - after.coins} (cost ${hurt.cost} × 2 = ${hurt.cost * 2})`)
// 100 % only with the engine dead (the user, 2026-12-13): heavy body damage with the engine running stays under 100 %
for (let i = 0; i < 30; i++) await p.evaluate(() => window.__oth.car.damage.hit(1.1, 0.5, 0.5, -1, 0, 0, 12, 'crash'))
await new Promise((r) => setTimeout(r, 600))
const body = await p.evaluate(() => { const d = window.__oth.car.damage; return { pct: Math.round(d.percent * 100), engine: Math.round(d.engine), dead: d.dead, text: document.querySelector('.oth-dmgcall em')?.textContent } })
console.log('side blows (body):', JSON.stringify(body), body.dead || body.pct < 100 ? 'OK' : 'FAIL — 100 % with a running engine')
// THE PERCENTAGE IS THE ENGINE'S (2026-12-14 — the user: "car won't blast, only the engine will stop working … make
// sure the damage percentage is shown according to the engine"): the share of the engine's health gone — a battered
// body with a sound engine reads low, and the panel's number is that same share
const eng = (d) => Math.min(99, Math.round((1 - d.engine / 1000) * 100))
console.log("the engine's share:", `${body.pct} % shown, engine ${body.engine} / 1000 → ${eng(body)} %`, body.dead || Math.abs(body.pct - eng(body)) <= 1 ? 'OK' : "FAIL — not the engine's")
// (the body wrecked on a mended engine: every pane, lamp and wheel — still the engine's share)
const bodyOnly = await p.evaluate(() => { const d = window.__oth.car.damage; d.engine = 1000; for (const w of d.wheels) w.flat = true; for (let k = 0; k < d.lamps.length; k++) d.lamps[k] = true; return { pct: Math.round(d.percent * 100), engine: d.engine, whole: d.whole } })
console.log('a battered body, the engine sound:', JSON.stringify(bodyOnly), bodyOnly.pct === 0 ? 'OK' : 'FAIL — the body counted')
await p.evaluate(() => { const d = window.__oth.car.damage; for (let i = 0; i < 40 && !d.dead; i++) d.hit(0, 0.6, -2.1, 0, 0, 1, 16, 'crash') })
await new Promise((r) => setTimeout(r, 600))
const dead = await p.evaluate(() => { const d = window.__oth.car.damage; return { pct: Math.round(d.percent * 100), engine: Math.round(d.engine), dead: d.dead, text: document.querySelector('.oth-dmgcall em')?.textContent } })
console.log('engine killed:', JSON.stringify(dead), dead.dead === (dead.pct === 100) ? 'OK' : 'FAIL')
console.log('errors', errs.length, errs.slice(0, 3).join(' | '))
await b.close(); fs.rmSync(dir, { recursive: true, force: true })
