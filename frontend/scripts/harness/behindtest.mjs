// THE GAME LOADED BEHIND THE TITLE (src/main.ts, oth/main.ts titleGate — 2026-11-28, the loading pass): checks the
// title stays the title while the game loads under it, a key held on the title moves nothing, PLAY lets the game in,
// CONTINUE puts the journey back where it was saved (its spot, its hour), NEW GAME warns first and then erases it all
// (the next load straight into a fresh game at the start), and the sound begins.
// A throwaway browser profile (its own saves — never the player's).
//   node scripts/harness/behindtest.mjs [url=http://localhost:4173/] [out=dir for the title's pictures]
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const URL0 = process.argv[2] ?? 'http://localhost:4173/'
const OUT = process.argv[3] ?? null
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-behind-'))
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', userDataDir: dir, protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--window-size=1280,720', '--autoplay-policy=user-gesture-required'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errors = []
p.on('pageerror', (e) => errors.push(String(e.message ?? e)))
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails++ }
const item = (re) => p.evaluate((src) => { const r = new RegExp(src, 'i'); const e = [...document.querySelectorAll('.oh-item')].find((x) => r.test(x.textContent)); if (e) e.click(); return !!e }, re.source)
const playing = () => p.waitForFunction(() => window.__oth?.ready && !document.getElementById('status') && !document.querySelector('.oh-front'), { timeout: 300000, polling: 100 })
const loadedBehind = () => p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length > 0, { timeout: 300000, polling: 200 })

// 1. THE TITLE while the game loads under it; a key held there
await p.goto(URL0, { waitUntil: 'domcontentloaded' })
await p.waitForSelector('.oh-item', { timeout: 60000 })
if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await sleep(2500); await p.screenshot({ path: path.join(OUT, 'title_2s.png') }) }
await loadedBehind()
if (OUT) await p.screenshot({ path: path.join(OUT, 'title_loaded.png') })
check(await p.evaluate(() => getComputedStyle(document.querySelector('.oh-front')).zIndex === '45'), 'the title over the game while it loads')
await p.keyboard.down('KeyW'); await sleep(1500); await p.keyboard.up('KeyW')
const t0 = Date.now()
check(await item(/^\s*play/), 'PLAY on the title')
await playing()
console.log(`     playing ${Date.now() - t0} ms after PLAY`)
const spawn = await p.evaluate(() => window.__oth.youPos())
const kmh = await p.evaluate(() => Math.abs(window.__oth.car.speedKmh))
check(kmh < 1, `the key held on the title moved nothing (${kmh.toFixed(1)} km/h)`)
await sleep(500)
check(await p.evaluate(() => window.__oth.sound) !== 'off', `the sound begun after PLAY (${await p.evaluate(() => window.__oth.sound)})`)

// 2. A JOURNEY to come back to: the car 150 m on, the hour 19.5 — saved as the page goes
const spot = { x: spawn.x + 120, z: spawn.z + 90 }
await p.evaluate((s) => { window.__oth.car.placeAt(s.x, s.z, 1.0) }, spot)
await sleep(3000)
const placed = await p.evaluate(() => window.__oth.youPos())
await p.evaluate(() => { window.__oth.hour = 19.5 })
await sleep(1500)
await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
const savedHour = await p.evaluate(() => window.__oth.hour)

// 3. CONTINUE
await p.goto(URL0, { waitUntil: 'domcontentloaded' })
await p.waitForSelector('.oh-item', { timeout: 60000 })
await loadedBehind()
check(await item(/continue/), 'CONTINUE on the title')
await playing()
const back = await p.evaluate(() => window.__oth.youPos())
const dBack = Math.hypot(back.x - placed.x, back.z - placed.z), hBack = await p.evaluate(() => window.__oth.hour)
check(dBack < 8, `CONTINUE back where it was saved (${dBack.toFixed(1)} m off)`)
check(Math.abs(hBack - savedHour) < 0.2, `…at its hour (${hBack.toFixed(2)} for ${savedHour.toFixed(2)})`)

// 4. NEW GAME (2026-11-29): the warning first — KEEP MY GAME selected —, then erased: the next load straight in, at the
//    start, the journey gone
await p.goto(URL0, { waitUntil: 'domcontentloaded' })
await p.waitForSelector('.oh-item', { timeout: 60000 })
await loadedBehind()
check(await item(/new game/), 'NEW GAME on the title')
await sleep(300)
check(await p.evaluate(() => /keep my game/i.test(document.querySelector('.oh-warn-nav .oh-item.sel')?.textContent ?? '') && /new game/i.test(document.querySelector('.oh-warn')?.textContent ?? '')), 'the warning, KEEP MY GAME selected')
const reloaded = p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 })
check(await item(/erase everything/), 'ERASE EVERYTHING & START NEW')
await reloaded
await playing()
check(await p.evaluate(() => localStorage.getItem('overhill.progress.v1') === null || JSON.parse(localStorage.getItem('overhill.progress.v1')).travelled < 50), 'the journey erased')
const fresh = await p.evaluate(() => window.__oth.youPos())
const dFresh = Math.hypot(fresh.x - spawn.x, fresh.z - spawn.z)
check(dFresh < 15, `NEW GAME at the start (${dFresh.toFixed(1)} m from it)`)

check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
await b.close()
fs.rmSync(dir, { recursive: true, force: true })
console.log(fails ? `${fails} FAILED` : 'all passed')
process.exit(fails ? 1 : 0)
