// THE MULTIPLAYER SCREEN, as a player uses it (2026-12-11): the title → MULTIPLAYER → a name → HOST A GAME → in, its code → a friend: JOIN A FRIEND → in → the list
// with its code → a second player JOINS WITH THE CODE → both pick it → both in the game, each seeing the other.
// Screenshots of the screen at each step.   node scripts/harness/coopmenu.mjs <outdir>   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopmenu'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1280, height: 720 } })
const page = async () => {
  const p = await (await browser.createBrowserContext()).newPage()
  p.on('pageerror', (e) => console.log('[pageerror]', e.message))
  await p.goto(`${BASE}/`, { waitUntil: 'load' })
  await p.waitForSelector('.oh-item')
  return p
}
const clickText = (p, sel, text) => p.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find((e) => e.textContent.toLowerCase().includes(text)); b?.click(); return !!b }, sel, text)
const typeInto = async (p, sel, text) => { await p.click(sel, { clickCount: 3 }); await p.keyboard.press('Backspace'); await p.type(sel, text) }

// the host
const a = await page()
check(await clickText(a, '.oh-item', 'multiplayer'), 'the title has MULTIPLAYER')
await sleep(300)
await typeInto(a, '.oh-in-name', 'Asha')
await a.screenshot({ path: `${out}/1_coop_screen.png` })
// (2026-12-11, MULTIPLAYER made simple: HOST A GAME goes straight into the game, its code top right there; JOIN A
//  FRIEND with that code goes straight in too)
check(await clickText(a, '.oh-row', 'host a game'), 'HOST A GAME')
const inGame = (p) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 180000, polling: 250 })
await inGame(a).catch(async () => { await a.screenshot({ path: `${out}/fail_host.png` }); console.log('side:', await a.$eval('.oh-side', (e) => e.textContent).catch(() => '')); process.exit(1) })
const code = await a.evaluate(() => window.__oth.coop.session.world.code)
check(/^[A-Z0-9]{6}$/.test(code), `in the game, its code: ${code}`)
const shown = await a.evaluate((c) => [...document.querySelectorAll('body *')].some((e) => e.children.length === 0 && e.textContent.includes(c) && e.getBoundingClientRect().width > 0), code)
check(shown, 'the code is on the screen')
await a.screenshot({ path: `${out}/2_hosted.png` })

// the friend joins with the code
const b = await page()
await clickText(b, '.oh-item', 'multiplayer'); await sleep(300)
await typeInto(b, '.oh-in-name', 'Ravi')
await typeInto(b, '.oh-in-code', code.toLowerCase())
await b.keyboard.press('Enter')
await inGame(b).catch(async () => {
  await b.screenshot({ path: `${out}/fail_join.png` })
  console.log('side:', await b.$eval('.oh-side', (e) => e.textContent).catch(() => ''), '| code box:', await b.$eval('.oh-in-code', (e) => e.value).catch(() => ''))
  process.exit(1)
})
check(await b.evaluate((c) => window.__oth.coop.session.world.code === c, code), 'JOIN A FRIEND: the friend is in the same game')
await sleep(3000)
const names = async (p) => p.evaluate(() => window.__oth.coop.remotes.list.map((r) => r.name))
check((await names(a)).includes('Ravi'), 'in the game, Asha sees Ravi')
check((await names(b)).includes('Asha'), 'in the game, Ravi sees Asha')
await b.screenshot({ path: `${out}/4_in_game.png` })
// the list now says who's in
const c = await page()
await c.evaluate((acct) => localStorage.setItem('overhill.player.v1', acct), await a.evaluate(() => localStorage.getItem('overhill.player.v1')))
await c.reload({ waitUntil: 'load' }); await c.waitForSelector('.oh-item')
await clickText(c, '.oh-item', 'multiplayer')
await c.waitForFunction(() => document.querySelector('.oh-online.on'), { timeout: 10000 }).catch(() => {})
{ const t = await c.$eval('.oh-world', (e) => e.textContent).catch(() => ''); check(/2 \/ 4/.test(t) && t.includes(code), `YOUR GAMES lists it, who's in: ${t}`) }
await c.screenshot({ path: `${out}/5_list_online.png` })
await browser.close()
console.log(ok ? 'multiplayer screen: all good' : 'multiplayer screen: FAILED')
process.exit(ok ? 0 : 1)
