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
// (CONNECTING: the loader is over the screen till the server has answered — nothing typed under it)
const idle = (p) => p.waitForFunction(() => document.querySelector('.oh-in-name') && !document.querySelector('.oh-wait'), { timeout: 20000, polling: 100 })
await idle(a)
await typeInto(a, '.oh-in-name', 'Asha')
await a.screenshot({ path: `${out}/1_coop_screen.png` })
// THE LOADER (2026-12-14 — the user: "once they click something show a proper loader, don't allow to do anything
// else. now we can select or click other buttons"): the server's answer to HOST A GAME held 3 s here — the loader over
// the whole page, QUICK JOIN under it clicked (the mouse, and a click sent to the button itself), the arrows, Enter
// and Esc pressed: one session made, none looked for, the row picked the same, still this screen; and once the game
// is going in, the rows never back under its loading bar
// (held in the page's own fetch — a browser-level interception stalled the map's worker)
await a.evaluate(() => {
  const f = window.fetch.bind(window)
  window.__posts = 0; window.__quick = 0
  window.fetch = (u, o) => {
    const url = String(u), m = o?.method
    if (m === 'POST' && /\/v1\/worlds$/.test(url)) { window.__posts++; return new Promise((r) => setTimeout(r, 3000)).then(() => f(u, o)) }
    if (m === 'POST' && /\/v1\/sessions\/public$/.test(url)) window.__quick++
    return f(u, o)
  }
})
const asked = () => a.evaluate(() => [window.__posts, window.__quick])
check(await clickText(a, '.oh-row', 'host a game'), 'HOST A GAME')
{
  await sleep(500)
  const rowAt = () => a.evaluate(() => { const b = [...document.querySelectorAll('.oh-row')].find((e) => /quick join/i.test(e.textContent)).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } })
  const at = await rowAt()
  const w1 = await a.evaluate((at) => {
    const w = document.querySelector('.oh-wait'), r = w?.getBoundingClientRect()
    return { text: w?.textContent ?? '', full: !!r && r.width >= innerWidth - 1 && r.height >= innerHeight - 1, over: !!document.elementFromPoint(at.x, at.y)?.closest('.oh-wait'),
      font: w ? Math.min(...[...w.querySelectorAll('b, span')].map((e) => parseFloat(getComputedStyle(e).fontSize))) : 0, moves: w ? getComputedStyle(w.querySelector('i'), '::after').animationName : '' }
  }, at)
  check(/making your session/i.test(w1.text) && w1.full && w1.over, `the loader is up over the whole page: "${w1.text}" (full ${w1.full}, over the rows ${w1.over})`)
  check(w1.font >= 12 && w1.moves === 'oh-wait', `its text ${w1.font} px, its bar moving (${w1.moves})`)
  await a.screenshot({ path: `${out}/1b_loader.png` })
  const sel = () => a.evaluate(() => [...document.querySelectorAll('.oh-row')].findIndex((e) => e.classList.contains('sel')))
  const s0 = await sel()
  await a.mouse.move(at.x, at.y); await a.mouse.click(at.x, at.y)
  await clickText(a, '.oh-row', 'quick join')
  await clickText(a, '.oh-btn', 'join')
  for (const k of ['ArrowDown', 'ArrowDown', 'Enter', 'Escape', 'Backspace']) await a.keyboard.press(k)
  await a.keyboard.type('zz')
  await sleep(300)
  const w2 = await a.evaluate(() => ({ wait: !!document.querySelector('.oh-wait'), here: !!document.querySelector('.oh-in-name'), name: document.querySelector('.oh-in-name')?.value, shut: document.querySelector('.oh-in-name')?.disabled && document.querySelector('.oh-in-code')?.disabled }))
  const [posts, quick] = await asked()
  check(w2.wait && w2.here && posts === 1 && quick === 0, `clicked and keyed under it: still the loader on this screen, ${posts} session asked for, ${quick} looked for`)
  check((await sel()) === s0 && w2.name === 'Asha' && w2.shut, `the row picked the same (${s0} → ${await sel()}), the boxes shut, the name as typed (${w2.name})`)
  // (the game going in: the Multiplayer rows never back under the loading bar — sampled till the game is up)
  // (till they're IN THE SESSION: the game's own `ready` comes while the title is up — it loads behind it, and then there's
  //  no loading bar to see)
  let rowsBack = 0, bar = 0, loaded = false, n = 0
  for (let i = 0; i < 480; i++) {
    await sleep(250)
    const v = await a.evaluate(() => ({ rows: document.querySelectorAll('.oh-row').length, wait: !!document.querySelector('.oh-wait'), bar: !!document.querySelector('.oh-front .oth-ld'), up: !!window.__oth?.ready && !!window.__oth.coop, ready: !!window.__oth?.ready })).catch(() => null)
    if (!v || v.up) break
    n++
    if (v.ready) loaded = true
    if (v.rows && !v.wait) rowsBack++
    if (v.bar) bar++
  }
  const made = (await asked())[0]
  check(rowsBack === 0 && (bar > 0 || loaded) && made === 1, `going in: the rows never live again (${rowsBack} of ${n} looks), ${loaded && !bar ? 'the game already loaded: straight in' : `the loading bar shown (${bar})`}, ${made} session made`)
}
const inGame = (p) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 180000, polling: 250 })
await inGame(a).catch(async () => { await a.screenshot({ path: `${out}/fail_host.png` }); console.log('side:', await a.$eval('.oh-side', (e) => e.textContent).catch(() => '')); process.exit(1) })
const code = await a.evaluate(() => window.__oth.coop.session.world.code)
check(/^[A-Z0-9]{6}$/.test(code), `in the game, its code: ${code}`)
const shown = await a.evaluate((c) => [...document.querySelectorAll('body *')].some((e) => e.children.length === 0 && e.textContent.includes(c) && e.getBoundingClientRect().width > 0), code)
check(shown, `the code is on the screen (the toast: "${await a.evaluate(() => document.querySelector('.oth-toast')?.textContent ?? '')}")`)
await a.screenshot({ path: `${out}/2_hosted.png` })

// the friend joins with the code
const b = await page()
await clickText(b, '.oh-item', 'multiplayer'); await idle(b)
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
// THE PAUSE MENU'S ONLINE › LEAVE: the same loader over it till the page has gone to the title
{
  await b.keyboard.press('Escape'); await sleep(700)
  await clickText(b, '.oh-item', 'online'); await sleep(500)
  await b.keyboard.press('KeyE'); await sleep(400)
  const r = await b.evaluate(() => { const row = [...document.querySelectorAll('.oh-row')].find((e) => /leave/i.test(e.textContent)); row?.click(); const w = document.querySelector('.oh-wait'); row?.click(); return { row: !!row, text: w?.textContent ?? '' } })
  check(r.row && /leaving/i.test(r.text), `ONLINE › Leave: the loader over it ("${r.text}")`)
  await b.waitForFunction(() => !window.__oth?.coop && document.querySelector('.oh-item'), { timeout: 60000, polling: 250 }).catch(() => {})
  check(await b.evaluate(() => !!document.querySelector('.oh-item') && !document.querySelector('.oh-wait')), 'and back at the title')
}
await browser.close()
console.log(ok ? 'multiplayer screen: all good' : 'multiplayer screen: FAILED')
process.exit(ok ? 0 : 1)
