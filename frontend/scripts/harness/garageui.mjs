// garageui.mjs <outDir> — THE GARAGE's screens from the TITLE (ui/Garage.ts — docs/GARAGE.md) shot on a desktop, a
// phone and a phone held sideways: VEHICLE (the cars along the bottom), UPGRADE, PAINT, REPAIR, DRIVING — and tapped
// through on the phones (a tab, a car, a part). (2026-11-16; the new garage 2026-12-03.) Needs `npm run dev`.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio'] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const click = (p, sel, text) => p.evaluate((sel, t) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().toLowerCase().startsWith(t.toLowerCase())); if (e) e.click(); return !!e }, sel, text)
let ok = true
for (const [name, vp] of [['desk', { width: 1280, height: 720 }], ['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['phone-land', { width: 780, height: 360, isMobile: true, hasTouch: true }]]) {
  const p = await b.newPage(); await p.setViewport(vp)
  const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.goto('http://localhost:5200/?save=0', { waitUntil: 'load', timeout: 120000 }); await sleep(2500)
  const opened = await click(p, '.oh-item', 'Garage'); await sleep(900)
  const on = await p.evaluate(() => !!document.querySelector('.gx'))
  console.log(name, 'garage', opened && on ? 'open' : 'NOT OPEN'); if (!on) ok = false
  await p.screenshot({ path: `${out}/${name}_vehicle.png` })
  // a car tapped in the carousel: looked at
  await p.evaluate(() => document.querySelectorAll('.gx-tile')[3]?.click()); await sleep(700)
  await p.screenshot({ path: `${out}/${name}_vehicle2.png` })
  for (const t of ['Upgrade', 'Paint', 'Repair', 'Driving']) {
    await click(p, '.gx-tab', t); await sleep(600)
    if (t === 'Upgrade') { await click(p, '.gx-part', 'Tyres'); await sleep(200); await p.evaluate(() => document.querySelectorAll('.gx-level')[2]?.click()); await sleep(400) }
    await p.screenshot({ path: `${out}/${name}_${t.toLowerCase()}.png` })
  }
  // (out of view: anything that spills off the screen)
  const spill = await p.evaluate(() => [...document.querySelectorAll('.gx-left, .gx-right, .gx-top, .gx-carousel, .gx-hints')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1) }).map((e) => e.className))
  if (spill.length) { console.log(name, 'SPILLS', spill.join(', ')); ok = false }
  await p.keyboard.press('Escape'); await sleep(400)
  const back = await p.evaluate(() => !document.querySelector('.gx') && !!document.querySelector('.oh-item.sel'))
  console.log(name, 'Esc back to the title', back); if (!back) ok = false
  if (errs.length) { console.log('ERR', errs.join(' | ')); ok = false }
  await p.close()
}
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
