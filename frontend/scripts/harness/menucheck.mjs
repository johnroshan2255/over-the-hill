// menucheck.mjs — NO GARAGE FROM THE MENU, KITS ONLY AT A GARAGE OR FROM HANK (2026-12-12 — docs/PLAN_hank.md §2; the
// user: "we can easily press ESC, go to the garage and buy a repair kit … when the game starts remove the garage option
// from the main menu, so the user must go to a garage or call Hank"). Checked:
//   1 · the pause menu (Esc) has no GARAGE; SETTINGS › PLAY has the garage's driving settings (Gearbox …)
//   2 · the wheel never buys a kit: a whole car with none shows no KIT; a damaged car with none shows no KIT and
//       useKit buys nothing; with one carried, KIT shows and mends the car
//   3 · the title's GARAGE (another page, the title): its REPAIR tab has no repair-kit row
// (a dev server — PORT, 5200; ?save=0)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (v, what, d = '') => { console.log(`${v ? 'PASS' : 'FAIL'}  ${what}${d ? '  (' + d + ')' : ''}`); if (!v) ok = false }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'] })
const click = (p, sel, text) => p.evaluate((sel, t) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().toLowerCase().startsWith(t.toLowerCase())); if (e) e.click(); return !!e }, sel, text)
const items = (p) => p.evaluate(() => [...document.querySelectorAll('.oh-item')].filter((e) => e.offsetParent).map((e) => e.textContent.trim()))

{
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 })
  const errs = []; p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
  await p.goto(`http://localhost:${PORT}/?tier=low&time=0&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0&solorace=0&intro=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
  await sleep(2500)
  console.log('\n— 1 · the pause menu —')
  await p.keyboard.press('Escape'); await sleep(700)
  const it = await items(p)
  console.log('  ', it.join(' | '))
  check(it.some((t) => /^resume/i.test(t)), 'the pause menu is up')
  check(!it.some((t) => /^garage/i.test(t)), 'no GARAGE on the pause menu')
  check(await click(p, '.oh-item', 'Settings'), 'SETTINGS opens'); await sleep(500)
  check(await click(p, '.oh-tab', 'Play'), 'its PLAY tab'); await sleep(400)
  const txt = await p.evaluate(() => [...document.querySelectorAll('.oh-front')].map((e) => e.innerText).join(' '))
  check(/Gearbox/i.test(txt) && /Driving aids/i.test(txt) && /Off-road assist/i.test(txt), 'SETTINGS › PLAY: Gearbox, Driving aids, Off-road assist', /Gearbox/i.test(txt) ? '' : txt.slice(0, 300).replace(/\n/g, ' / '))
  await p.keyboard.press('Escape'); await sleep(300); await p.keyboard.press('Escape'); await sleep(300)
  // (back in play)
  const paused = await p.evaluate(() => !!document.querySelector('.oh-front'))
  if (paused) { await p.keyboard.press('Escape'); await sleep(400) }

  console.log('\n— 2 · the wheel never buys a kit —')
  await p.evaluate(() => { const o = window.__oth; o.car.damage.repair(); o.kits = 0; o.giveCoins(5000) })
  await sleep(300)
  let ids = await p.evaluate(() => window.__oth.wheelIds)
  check(!ids.includes('kit'), 'a whole car, no kit: no KIT on the wheel', ids.join(','))
  const c0 = await p.evaluate(() => window.__oth.coins)
  await p.evaluate(() => { const c = window.__oth.car; c.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash') })
  await sleep(300)
  ids = await p.evaluate(() => window.__oth.wheelIds)
  check(!ids.includes('kit'), 'damaged, no kit: no KIT on the wheel', ids.join(','))
  await p.evaluate(() => window.__oth.useKit()); await sleep(2800)
  const r1 = await p.evaluate(() => ({ kits: window.__oth.kits, coins: window.__oth.coins, whole: window.__oth.car.damage.whole }))
  check(r1.kits === 0 && r1.coins === c0 && !r1.whole, 'useKit with none: nothing bought, nothing mended', JSON.stringify(r1))
  await p.evaluate(() => { window.__oth.kits = 1 }); await sleep(300)
  ids = await p.evaluate(() => window.__oth.wheelIds)
  check(ids.includes('kit'), 'one carried: KIT on the wheel')
  await p.evaluate(() => window.__oth.useKit()); await sleep(2800)
  const r2 = await p.evaluate(() => ({ kits: window.__oth.kits, coins: window.__oth.coins, whole: window.__oth.car.damage.whole }))
  check(r2.kits === 0 && r2.whole && r2.coins === c0, 'it mends the car, the kit used, nothing paid', JSON.stringify(r2))
  ids = await p.evaluate(() => window.__oth.wheelIds)
  check(!ids.includes('kit'), 'whole again, none left: no KIT')
  check(!errs.length, 'no errors', errs.join(' | '))
  await p.close()
}

{
  console.log('\n— 3 · the title\'s garage —')
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 })
  const errs = []; p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
  await p.goto(`http://localhost:${PORT}/?save=0&sound=0`, { waitUntil: 'load', timeout: 120000 }); await sleep(2500)
  const it = await items(p)
  check(it.some((t) => /^garage/i.test(t)), 'GARAGE on the title', it.join(' | '))
  await click(p, '.oh-item', 'Garage')
  await p.waitForFunction(() => !!document.querySelector('.gx'), { timeout: 120000, polling: 300 }).catch(() => {})
  await sleep(800)
  await click(p, '.gx-tab', 'Repair'); await sleep(600)
  const t = await p.evaluate(() => document.querySelector('.gx')?.innerText ?? '')
  check(!!t, 'the title\'s garage opens')
  check(!/Buy a repair kit/i.test(t), 'its REPAIR has no kit to buy')
  check(/Hank/.test(t), 'it says Hank comes')
  check(!errs.length, 'no errors', errs.join(' | '))
  await p.close()
}
await b.close()
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
