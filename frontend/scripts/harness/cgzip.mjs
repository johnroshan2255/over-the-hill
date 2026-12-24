// cgzip.mjs — THE UPLOAD, PLAYED AS CRAZYGAMES SERVES IT (2026-12-10): the game's zip unpacked under a folder of a
// static server, opened at a *.crazygames.com name (Chrome's host map to this machine), framed by nothing, CrazyGames'
// SDK stood in for (its calls recorded). Checks: the title up; no CO-OP (no server named in this build — api.ts
// COOP_ON); PRIVACY & CREDITS there; PLAY → the film; its SKIP one click → in play, the SDK told gameplayStart; no
// request to /v1; no page error.
//   (unzip the zip into <root>/beyond-the-ridge/1/; python3 -m http.server 8123 in <root>)
//   node scripts/harness/cgzip.mjs [<out dir for shots>]     env: URL (http://beyond-the-ridge.game-files.crazygames.com:8123/beyond-the-ridge/1/index.html)
//   SERVER=https://… — a build that names its server (2026-12-11: every build since — vite.config.ts BOX): CO-OP on the
//   title, and every call to /v1 to that server, none failing
// (no python? any static server of <root> does — e.g. `npx http-server <root> -p 8123`)
import puppeteer from 'puppeteer-core'
import path from 'node:path'
import fs from 'node:fs'
const OUT = process.argv[2] || 'cgzip'
fs.mkdirSync(OUT, { recursive: true })
const SERVER = (process.env.SERVER || '').replace(/\/+$/, '')
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const URL = process.env.URL || 'http://beyond-the-ridge.game-files.crazygames.com:8123/beyond-the-ridge/1/index.html'
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails++ }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--host-resolver-rules=MAP *.crazygames.com 127.0.0.1, EXCLUDE sdk.crazygames.com'], defaultViewport: { width: 1216, height: 684 } })
const p = await b.newPage(), cdp = await p.createCDPSession()
const errs = [], api = [], bad = []
p.on('pageerror', (e) => errs.push(e.message))
p.on('requestfailed', (r) => bad.push(r.url()))
p.on('request', (r) => { if (/\/v1\//.test(r.url())) api.push(r.url()) })
p.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`) })
await p.evaluateOnNewDocument(() => {
  window.__cg = []
  window.__fsAsked = 0
  const rf = Element.prototype.requestFullscreen
  Element.prototype.requestFullscreen = function (...a) { window.__fsAsked++; return rf.apply(this, a) }
  window.CrazyGames = { SDK: { environment: 'crazygames', init: async () => {}, game: new Proxy({}, { get: (_, k) => (typeof k === 'string' && /^(loadingStart|loadingStop|gameplayStart|gameplayStop|happytime|updateRoom|leftRoom)$/.test(k) ? (...a) => window.__cg.push(k) : k === 'settings' ? { muteAudio: false, disableChat: false } : undefined) }), user: { systemInfo: { device: { type: 'desktop' } }, isUserAccountAvailable: false } } }
})
await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://sdk.crazygames.com/*' }] })
cdp.on('Fetch.requestPaused', (e) => cdp.send('Fetch.fulfillRequest', { requestId: e.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: '' }).catch(() => {}))
await p.goto(URL + '?sdk=1', { waitUntil: 'load' })
await p.waitForFunction(() => [...document.querySelectorAll('button.oh-item')].some((x) => /^Play/.test(x.textContent)) && performance.getEntriesByName('oth:warm-done').length, { timeout: 600000, polling: 300 })
await new Promise((r) => setTimeout(r, 1500))
await p.screenshot({ path: path.join(OUT, '1_title.png') })
const items = await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].map((x) => x.firstChild?.textContent ?? x.textContent))
if (SERVER) check(items.length > 3 && items.some((t) => /co-op|multiplayer/i.test(t)), `the title, CO-OP (MULTIPLAYER) with its server (${items.join(' · ')})`)
else check(items.length > 3 && !items.some((t) => /co-op|multiplayer/i.test(t)), `the title, no CO-OP without a server (${items.join(' · ')})`)
// (their rule: no fullscreen button of ours — nor the rotate screen's)
const fsOff = () => p.evaluate(() => !document.querySelector('.oth-fs') && !document.querySelector('.oth-rotate.can-turn') && document.body.classList.contains('oth-fs-none') && !document.fullscreenElement)
check(await fsOff(), 'no fullscreen button of ours on the title')
check(await p.evaluate(() => !!document.querySelector('.oh-legal')), 'PRIVACY & CREDITS on the title')
// (a real mouse, not .click(): 2026-12-24 the hints' strip lay over it in the game gone live, and .click() never knew)
const lg = await p.evaluate(() => { const r = document.querySelector('.oh-legal').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
await p.mouse.click(lg[0], lg[1])
await new Promise((r) => setTimeout(r, 600))
await p.screenshot({ path: path.join(OUT, '2_about.png') })
check(await p.evaluate(() => /CC BY 4\.0/.test(document.querySelector('.oth-howto.on')?.textContent ?? '')), 'the credits name the CC BY recordings')
await p.evaluate(() => document.querySelector('.oth-howto.on .hw-start').click())
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^Play/.test(x.textContent)).click())
// (THE FILM — off for players since 2026-12-11, features.ts FILM_ON: "CrazyGames wants play at once"; if a build has
//  it, its SKIP is clicked once)
await p.waitForFunction(() => document.querySelector('.oth-intro-skip.on') || window.__cg.includes('gameplayStart'), { timeout: 240000, polling: 200 })
const film = await p.evaluate(() => !!document.querySelector('.oth-intro-skip.on'))
if (film) {
  await new Promise((r) => setTimeout(r, 2500))
  await p.screenshot({ path: path.join(OUT, '3_film.png') })
  const s = await p.evaluate(() => { const r = document.querySelector('.oth-intro-skip.on').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
  await p.mouse.click(s[0], s[1])
}
await p.waitForFunction(() => window.__cg.includes('gameplayStart'), { timeout: 30000, polling: 200 }).catch(() => {})
await new Promise((r) => setTimeout(r, 3000))
await p.screenshot({ path: path.join(OUT, '4_play.png') })
const cg = await p.evaluate(() => window.__cg)
check(cg.includes('gameplayStart'), `PLAY → ${film ? 'the film, SKIP one click → ' : ''}in play; the SDK's calls: ${[...new Set(cg)].join(' · ')}`)
check((await fsOff()) && !(await p.evaluate(() => window.__fsAsked)), 'nor in play, and full screen never asked for')
if (SERVER) check(api.every((u) => u.startsWith(SERVER + '/v1/')), `calls to its server only (${api.length}${api.filter((u) => !u.startsWith(SERVER)).slice(0, 2).map((u) => ' · ' + u).join('')})`)
else check(!api.length, `no call to a server (${api.length})`)
check(!bad.length, `nothing missing (${bad.slice(0, 4).join(' · ')})`)
check(!errs.length, `no page error (${errs.slice(0, 2).join(' · ')})`)
// THEIR SDK STOPPED (an ad blocker): the page has only its address to go by — still no button of ours (2026-12-22)
{
  const q = await b.newPage(), c = await q.createCDPSession()
  await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*sdk.crazygames.com*'] })
  await q.goto(URL, { waitUntil: 'load' })
  await q.waitForFunction(() => document.body.classList.contains('oth-fs-none') || document.querySelector('.oth-fs'), { timeout: 60000, polling: 200 }).catch(() => {})
  check(await q.evaluate(() => !document.querySelector('.oth-fs') && document.body.classList.contains('oth-fs-none')), 'their SDK blocked: no fullscreen button of ours either')
}
await b.close()
console.log(fails ? 'SOME FAILED' : 'ALL PASS')
