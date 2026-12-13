// coopstrangers.mjs [outDir] — READY FOR STRANGERS (docs/NEXT_coop.md §3), played in browsers, every step checked:
//   1 FOUR STRANGERS put in one public session by matchmaking; the chip and ONLINE say "4 / 4"
//   2 A QUICK PHRASE (T, then its number) reaches the others in the chat's feed; a page whose platform has chat
//     disabled (?disableChat=true — CrazyGames' own switch) neither shows it nor may say one
//   2b TYPED CHAT (2026-12-03, Chat.ts — strangers too): Enter, a line typed — the car doesn't drive on its letters —,
//     Enter: on the others' feeds in the sender's colour; a bad word and a link starred out on every screen; the same
//     line again refused; Esc puts the line away without pausing; MUTE (ONLINE › M): a muted player's lines not shown
//     there, kept in the browser; a report "what they said" carries their last lines
//   3 A REPORT from the pause menu's ONLINE › PLAYERS (its key, its note)
//   4 A VOTE: one vote is told to all ("1 of 2"), the second puts the player out — their game says why and doesn't
//     come back; matchmaking sends them to another room
//   5 A FLOOD from a raw socket (a client that isn't the game): cut off — "too many messages" — the others play on
//   6 A DRAINING RESTART mid-game: everyone told, let go at its end, and BACK IN BY THEMSELVES on the new server
//   7 THROUGH WSS (CADDY=<its binary>): Caddy with a local certificate before the server, the block the shipped
//     Caddyfile has — a player on https joins over wss and sees the others; the health page answers through it
// It runs the server itself (a scratch database, a 4 s drain): SERVER=<the binary> (../backend/target/debug/
// overhill-server), on :5280 — the dev server's /v1 goes there. Needs the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const out = process.argv[2] ?? 'coopstrangers'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const SERVER = process.env.SERVER || '../backend/target/debug/overhill-server'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }

// ---- the server, ours to start and stop
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-strangers-'))
let server = null
const startServer = async () => {
  server = spawn(SERVER, [], { env: { ...process.env, OVERHILL_ADDR: '127.0.0.1:5280', OVERHILL_DB: path.join(tmp, 'game.db'), OVERHILL_MAPS: path.resolve('public/oth'), OVERHILL_DRAIN_SECS: '4', OVERHILL_ADMIN: 'the-harness-admin-token', RUST_LOG: 'warn' }, stdio: ['ignore', 'inherit', 'inherit'] })
  for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:5280/health')).ok) return } catch { /* (not up yet) */ } await sleep(100) }
  throw new Error('the server did not start')
}
const stopServer = (signal = 'SIGTERM') => new Promise((res) => { if (!server) return res(); server.once('exit', res); server.kill(signal) })
await startServer()
process.on('exit', () => { try { server?.kill('SIGKILL') } catch { /* (gone) */ } })

const api = async (method, p, body, token) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw Object.assign(new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`), { status: r.status })
  return j
}
const errs = []
const browsers = []
const launch = async (w = 800, h = 450, extra = []) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', `--window-size=${w},${h}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...extra], defaultViewport: { width: w, height: h } })
  browsers.push(b)
  return b
}
const watch = (p, who) => {
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  // (the restart's own refusals — a socket that can't open, a 502 — are the step, not errors)
  p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon|ERR_|404|502|500|503|WebSocket|AudioContext/.test(t)) { errs.push(`${who}: ${t.slice(0, 200)}`); console.log(`[${who}]`, t.slice(0, 240)) } } })
  return p
}
/** A player straight into world `id` — every toast the page shows kept in window.__toasts. */
const direct = async (b, acct, id, who, base = BASE, more = '') => {
  const p = watch(await b.newPage(), who)
  await p.evaluateOnNewDocument((a) => {
    localStorage.setItem('overhill.player.v1', JSON.stringify(a))
    window.__toasts = []
    let last = ''
    new MutationObserver(() => { const t = document.querySelector('.oth-toast'); const s = t?.classList.contains('on') ? t.textContent : ''; if (s && s !== last) window.__toasts.push(s); last = s ?? '' }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] })
  }, acct)
  await p.goto(`${base}/?coop=${id}&tier=low&save=0${more}`, { waitUntil: 'load' })
  return p
}
const inGame = (p, ms = 180000) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: ms, polling: 500 })
const toasts = (p) => p.evaluate(() => window.__toasts.slice())
const sawToast = async (p, re, ms = 6000) => { for (let t = 0; t < ms; t += 200) { if ((await toasts(p)).some((x) => re.test(x))) return true; await sleep(200) } return false }
const sidOf = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
/** The chat's feed: each row's name and text (Chat.ts). */
const feed = (p) => p.evaluate(() => [...document.querySelectorAll('.oth-chat-row')].map((r) => `${r.querySelector('b')?.textContent ?? ''}|${r.querySelector('span')?.textContent ?? ''}`))
const sawFeed = async (p, re, ms = 6000) => { for (let t = 0; t < ms; t += 200) { if ((await feed(p)).some((x) => re.test(x))) return true; await sleep(200) } return false }
const clickText = (p, sel, text) => p.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find((e) => e.textContent.toLowerCase().includes(text)); b?.click(); return !!b }, sel, text)
/** The pause menu's ONLINE › PLAYERS open on `p`, the row of the player named `name` chosen. */
const onlineAt = async (p, name) => {
  await p.bringToFront()
  await p.keyboard.press('Escape'); await sleep(600)
  await clickText(p, '.oh-item', 'online'); await sleep(700)
  for (let i = 0; i < 12; i++) {
    if (await p.evaluate((n) => document.querySelector('.oh-player.sel')?.textContent.includes(n) ?? false, name)) return true
    await p.keyboard.press('ArrowDown'); await sleep(150)
  }
  return false
}
const closeMenu = async (p) => { await p.keyboard.press('Escape'); await sleep(250); await p.keyboard.press('Escape'); await sleep(500) }

// ================================================================================================ 1 four strangers
console.log('\n— 1 · four strangers, one public session —')
const NAMES = ['Asha', 'Ravi', 'Meera', 'Dev']
const accts = []
for (const n of NAMES) accts.push(await api('POST', '/v1/players', { name: n }))
const rooms = []
for (const a of accts) rooms.push((await api('POST', '/v1/sessions/public', {}, a.token)).id)
check(new Set(rooms).size === 1, `matchmaking put all four in one room (${rooms[0]})`)
const room = rooms[0]
const pages = []
for (let i = 0; i < 4; i++) {
  // (Meera's platform has chat disabled — CrazyGames' switch, forced as their docs say)
  pages.push(await direct(await launch(), accts[i], room, NAMES[i], BASE, i === 2 ? '&disableChat=true' : ''))
  await sleep(1200)
}
for (const p of pages) await inGame(p).catch(async () => { await p.reload({ waitUntil: 'load' }); await inGame(p, 240000) })
await sleep(3000)
const [A, B, C, D] = pages
{
  const chip = await A.evaluate(() => document.querySelector('.oth-coop')?.textContent ?? '')
  // (four a room since 2026-12-04 — MAX_ROOM)
  check(/4\/4/.test(chip), `the chip: "${chip.replace(/\s+/g, ' ').trim()}"`)
  const o = await A.evaluate(() => window.__oth.online())
  check(o.kind === 'public' && o.max === 4 && o.kick === 'vote', `ONLINE: ${o.kind}, ${o.players.length} / ${o.max}, kicking is a ${o.kick}`)
}

// ================================================================================================ 2 quick phrases
console.log('\n— 2 · quick phrases —')
{
  await A.bringToFront()
  await A.keyboard.press('KeyT'); await sleep(400)
  check(await A.evaluate(() => document.querySelector('.oth-say')?.classList.contains('on') ?? false), 'T opens SAY')
  await A.screenshot({ path: `${out}/2a_say.png` })
  await A.keyboard.press('Digit2')
  check(await sawFeed(B, /^Asha\|Follow me$/), 'Ravi is told "Asha: Follow me" (the feed)')
  check(await sawFeed(D, /^Asha\|Follow me$/), 'Dev too')
  check(await sawFeed(A, /^Asha\|Follow me$/), 'Asha sees her own')
  await sleep(600)
  check(!(await feed(C)).length && !(await toasts(C)).some((t) => /Follow me/.test(t)), 'Meera, chat disabled, is shown nothing')
  await C.bringToFront()
  await C.keyboard.press('KeyT'); await sleep(400)
  check(!(await C.evaluate(() => document.querySelector('.oth-say')?.classList.contains('on') ?? false)) && (await sawToast(C, /Chat is turned off/)), 'and may say nothing ("Chat is turned off")')
  await C.keyboard.press('Enter'); await sleep(400)
  check(!(await C.evaluate(() => document.querySelector('.oth-chat')?.classList.contains('on') ?? false)), 'nor type (Enter opens nothing)')
}

// ================================================================================================ 2b typed chat
console.log('\n— 2b · typed chat —')
{
  await B.bringToFront()
  // (C and the CHAT BUTTON — 2026-12-13: C opens the line; the round button in the corner shows with others in, not on a
  //  page whose platform has chat disabled; Esc puts it away; the wheel has no CHAT)
  check(await B.evaluate(() => document.querySelector('.oth-chatbtn')?.classList.contains('on')), 'the chat button shows (others in)')
  check(!(await C.evaluate(() => document.querySelector('.oth-chatbtn')?.classList.contains('on'))), 'not for Meera (chat disabled)')
  await B.keyboard.press('KeyC'); await sleep(300)
  check(await B.evaluate(() => document.querySelector('.oth-chat')?.classList.contains('on') && document.activeElement === document.querySelector('.oth-chat input') && document.querySelector('.oth-chat input').value === ''), 'C opens the line, empty, the cursor in it')
  await B.keyboard.press('Escape'); await sleep(300)
  await B.evaluate(() => document.querySelector('.oth-chatbtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
  await sleep(300)
  check(await B.evaluate(() => document.querySelector('.oth-chat')?.classList.contains('on')), 'the chat button opens it too')
  await B.keyboard.press('Escape'); await sleep(300)
  const at0 = await B.evaluate(() => { const P = window.__oth.car.root.position; return [P.x, P.z] })
  // (a trace of the car while typing — what moved it, when it did: 2026-12-11)
  await B.evaluate(() => { const o = window.__oth, t0 = performance.now(); window.__trace = []; window.__traceT = setInterval(() => { const c = o.car, P = c.root.position; window.__trace.push([Math.round(performance.now() - t0), +P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1), +c.speedKmh.toFixed(1), o.onFoot ? 'foot' : '', c.held ? 'held' : '']) }, 100) })
  await B.keyboard.press('Enter'); await sleep(300)
  check(await B.evaluate(() => document.querySelector('.oth-chat')?.classList.contains('on') && document.activeElement === document.querySelector('.oth-chat input')), 'Enter opens the line, the cursor in it')
  // (letters the car drives on — W A S D, Space — typed, not driven; held a while as a typist's are)
  for (const ch of 'wait, we drive west') { await B.keyboard.down(ch === ' ' ? 'Space' : ch); await sleep(60); await B.keyboard.up(ch === ' ' ? 'Space' : ch) }
  await B.screenshot({ path: `${out}/2b_typing.png` })
  const typedIn = await B.evaluate(() => document.querySelector('.oth-chat input').value)
  check(typedIn === 'wait, we drive west', `the letters in the line: "${typedIn}"`)
  const at1 = await B.evaluate(() => { const P = window.__oth.car.root.position; return [P.x, P.z] })
  const trace = await B.evaluate(() => { clearInterval(window.__traceT); return window.__trace })
  if (Math.hypot(at1[0] - at0[0], at1[1] - at0[1]) >= 0.3) console.log('   (the car while typing — ms, x, y, z, km/h:', JSON.stringify(trace.filter((_, i) => i % 2 === 0)), ')')
  check(Math.hypot(at1[0] - at0[0], at1[1] - at0[1]) < 0.3, `the car stayed put while typing (${Math.hypot(at1[0] - at0[0], at1[1] - at0[1]).toFixed(2)} m)`)
  await B.keyboard.press('Enter')
  check(await sawFeed(A, /^Ravi\|wait, we drive west$/), 'Asha sees "Ravi: wait, we drive west"')
  check(await sawFeed(D, /^Ravi\|wait, we drive west$/), 'Dev too')
  check(await sawFeed(B, /^Ravi\|wait, we drive west$/), 'Ravi sees his own (the server\'s copy)')
  check(!(await B.evaluate(() => document.querySelector('.oth-chat').classList.contains('on'))), 'Enter sent it and put the line away')
  const colour = await A.evaluate(() => getComputedStyle([...document.querySelectorAll('.oth-chat-row b')].find((b) => b.textContent === 'Ravi')).color)
  const want = await A.evaluate(() => { const r = [...window.__oth.coop.session.remotes.values()].find((q) => q.name === 'Ravi'); const d = document.createElement('i'); d.style.color = r.colour; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c })
  check(colour === want, `in Ravi's colour (${colour})`)
  check(!(await feed(C)).length, 'Meera, chat disabled: nothing')
  // (a bad word and a link: starred on every screen, the sender's too)
  await sleep(2100)
  await B.keyboard.press('Enter'); await sleep(200)
  await B.keyboard.type('free skins at free-skins.com you ass'); await B.keyboard.press('Enter')
  check(await sawFeed(A, /^Ravi\|free skins at \*\*\* you \*\*\*$/), 'a link and a bad word starred out: "free skins at *** you ***"')
  check(await sawFeed(B, /^Ravi\|free skins at \*\*\* you \*\*\*$/), 'on his own screen too')
  await sleep(2100)
  await B.keyboard.press('Enter'); await sleep(200)
  await B.keyboard.type('free skins at free-skins.com you ass'); await B.keyboard.press('Enter')
  check(await sawFeed(B, /^\|You just said that$/), 'the same line again: "You just said that"')
  // (Esc: the line away — the game not paused)
  await B.keyboard.press('Enter'); await sleep(200); await B.keyboard.type('never mind'); await B.keyboard.press('Escape'); await sleep(400)
  check(await B.evaluate(() => !document.querySelector('.oth-chat').classList.contains('on') && !document.querySelector('.oh-front')), 'Esc puts the line away, nothing sent, no pause menu')
  check(!(await sawFeed(A, /never mind/, 1500)), 'and the others saw nothing of it')
  // (the feed fades on its own: 10 s on, its rows .old)
  await sleep(10500)
  check(await A.evaluate(() => [...document.querySelectorAll('.oth-chat-row')].every((r) => r.classList.contains('old'))), 'ten seconds on, the feed has faded')
  await A.screenshot({ path: `${out}/2b_faded.png` })
  // MUTE: Asha mutes Ravi — his next line isn't shown to her; Dev still sees it
  check(await onlineAt(A, 'Ravi'), 'Asha: ONLINE › PLAYERS, Ravi chosen')
  const acts = await A.$$eval('.oh-act', (es) => es.map((e) => e.textContent))
  check(acts.some((t) => /mute their chat/i.test(t)) && acts.some((t) => /what they said/i.test(t)), `Mute and "Report: what they said" offered: ${acts.join(' · ')}`)
  await A.keyboard.press('KeyM'); await sleep(700)
  const note = await A.evaluate(() => [...document.querySelectorAll('.oh-side .oh-note')].map((e) => e.textContent).join(' | '))
  check(/Ravi muted/.test(note), `its note: "${note}"`)
  check(await A.evaluate(() => document.querySelector('.oh-player.sel')?.textContent.includes('muted') ?? false), 'his row says "muted"')
  check(await A.evaluate(() => !window.__oth.audio().muted), 'the sound is NOT muted by that M (the menu kept the key)')
  await closeMenu(A)
  await sleep(1500)
  await B.bringToFront(); await B.keyboard.press('Enter'); await sleep(200); await B.keyboard.type('can anyone hear me'); await B.keyboard.press('Enter')
  check(await sawFeed(D, /can anyone hear me/), 'Dev sees Ravi\'s next line')
  check(!(await sawFeed(A, /can anyone hear me/, 1500)), 'Asha, who muted him, does not')
  check(await A.evaluate(() => (localStorage.getItem('oth.muted') ?? '').length > 4), 'kept in her browser')
  // (back as it was: unmuted)
  await onlineAt(A, 'Ravi'); await A.keyboard.press('KeyM'); await sleep(600)
  check(/Ravi unmuted/.test(await A.evaluate(() => document.querySelector('.oh-side')?.textContent ?? '')), 'M again: unmuted')
  // (a report of what he said: it carries his lines as typed)
  await A.keyboard.press('Digit4'); await sleep(900)
  await closeMenu(A)
  const reports = await (await fetch('http://127.0.0.1:5280/v1/admin/reports', { headers: { authorization: 'Bearer the-harness-admin-token' } })).json()
  const r = reports.find((q) => q.name === 'Ravi')
  check(r && r.why === 'abuse' && r.said.includes('free-skins.com you ass') && r.said.includes('can anyone hear me'), `the report carries what he typed: ${JSON.stringify(r?.said)}`)
}

// ================================================================================================ 3 a report
console.log('\n— 3 · a report —')
{
  check(await onlineAt(A, 'Dev'), 'ONLINE › PLAYERS, Dev chosen')
  const acts = await A.$$eval('.oh-act', (es) => es.map((e) => e.textContent))
  check(acts.some((t) => /vote to kick/i.test(t)) && acts.filter((t) => /report/i.test(t)).length === 4, `what can be done: ${acts.join(' · ')}`)
  await A.screenshot({ path: `${out}/3a_online_player.png` })
  await A.keyboard.press('Digit3'); await sleep(900)
  const note = await A.evaluate(() => [...document.querySelectorAll('.oh-side .oh-note')].map((e) => e.textContent).join(' | '))
  check(/Dev reported/i.test(note), `its note: "${note}"`)
  const reports = await (await fetch('http://127.0.0.1:5280/v1/admin/reports', { headers: { authorization: 'Bearer the-harness-admin-token' } })).json()
  check(reports.length === 2 && reports[0].name === 'Dev' && reports[0].why === 'griefing' && reports[0].by_name === 'Asha', `kept for whoever runs the server: ${JSON.stringify(reports[0])}`)
}

// ================================================================================================ 4 a vote
console.log('\n— 4 · a vote to kick —')
{
  // (Asha is still at Dev's row)
  await A.keyboard.press('KeyK'); await sleep(900)
  const note = await A.evaluate(() => [...document.querySelectorAll('.oh-side .oh-note')].map((e) => e.textContent).join(' | '))
  check(/vote to kick Dev is in/i.test(note), `Asha's vote: "${note}"`)
  await closeMenu(A)
  check(await sawToast(B, /Vote to kick Dev: 1 of 2/), 'Ravi is told "Vote to kick Dev: 1 of 2"')
  check(await sawToast(D, /Vote to kick you: 1 of 2/), 'Dev is told too')
  check(await D.evaluate(() => !window.__oth.coop.session.closed), 'one vote of three others: Dev is still in')
  check(await onlineAt(B, 'Dev'), 'Ravi: ONLINE › PLAYERS, Dev chosen')
  await B.keyboard.press('KeyK'); await sleep(1200)
  await closeMenu(B)
  await D.waitForFunction(() => window.__oth.coop.session.closed, { timeout: 8000, polling: 200 }).catch(() => {})
  check(await D.evaluate(() => window.__oth.coop.session.closed && !window.__oth.coop.session.reconnecting), 'the second vote: Dev is out, and his game does not try again')
  check(await sawToast(D, /kicked from the session/i), 'Dev is told why')
  check(await sawToast(A, /Dev was voted out/), 'the others are told "Dev was voted out"')
  await D.screenshot({ path: `${out}/4a_kicked.png` })
  await sleep(600)
  const back = await api('POST', `/v1/worlds/${room}/enter`, {}, accts[3].token).then(() => 'let in', (e) => e.status)
  check(back === 403, `not let back in (${back})`)
  const next = await api('POST', '/v1/sessions/public', {}, accts[3].token)
  check(next.id !== room, 'matchmaking sends him to another room')
  check((await A.evaluate(() => window.__oth.online().players.length)) === 3, 'three left in the room')
}

// ================================================================================================ 5 a flood
console.log('\n— 5 · a flood of sends —')
{
  // (a client that isn't the game: a fifth player's raw socket from Ravi's page, 600 poses in one go)
  const eve = await api('POST', '/v1/players', { name: 'Eve' })
  await api('POST', `/v1/worlds/${room}/enter`, {}, eve.token)
  const why = await B.evaluate((room, token) => new Promise((res) => {
    const ws = new WebSocket(`ws://${location.host}/v1/worlds/${room}/ws?token=${token}`)
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => { const f = new Uint8Array(4 + 17); f[0] = 1; f[1] = 1; f[4] = 4; for (let i = 0; i < 600; i++) ws.send(f) }
    ws.onclose = (e) => res(e.reason || `closed (${e.code})`)
    setTimeout(() => res('still open'), 8000)
  }), room, eve.token)
  check(/too many messages/.test(why), `cut off: "${why}"`)
  const st = await (await fetch('http://127.0.0.1:5280/v1/status')).json()
  // (dropped until the flood is plain — 200 over the rate — then let go: what was still on its way is never read)
  check(st.totals.flooders === 1 && st.totals.frames_dropped >= 200, `the health page: ${st.totals.flooders} let go, ${st.totals.frames_dropped} frames dropped`)
  check(await A.evaluate(() => !window.__oth.coop.session.closed && !window.__oth.coop.session.reconnecting) && st.players === 3, 'the others play on')
}

// ================================================================================================ 6 a draining restart
console.log('\n— 6 · a draining restart —')
{
  const before = await Promise.all([A, B].map(sidOf))
  const t0 = Date.now()
  const gone = stopServer('SIGTERM') // (systemd's signal: drain — 4 s here — then out)
  // (ON WINDOWS there is no SIGTERM: Node's kill ends the process outright, so no drain — the told / refused / let-go
  //  checks are a Unix box's (systemd's restart); the server's own drain is tests/flow.rs ready_for_strangers, which
  //  runs everywhere. The reconnect after it is checked here on every system.)
  const UNIX = process.platform !== 'win32'
  if (!UNIX) console.log('   (Windows: no SIGTERM — the drain\'s messages skipped; tests/flow.rs checks the drain itself)')
  if (UNIX) check(await sawToast(A, /server restarts for an update/i, 4000), 'everyone is told: "The server restarts for an update…"')
  const refused = UNIX ? await api('POST', '/v1/sessions/public', {}, accts[0].token).then(() => 0, (e) => e.status) : 503
  if (UNIX) check(refused === 503, `nobody new is let in meanwhile (${refused})`)
  await gone
  console.log(`   the old server ended after ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  if (UNIX) check(await sawToast(A, /server is restarting — back in a moment/i, 6000), 'let go at its end: "The server is restarting — back in a moment…"')
  check(await A.evaluate(() => !!window.__oth.coop.session.reconnecting), 'the game is reconnecting on its own')
  await startServer() // (the new build)
  for (const p of [A, B]) await p.waitForFunction(() => !window.__oth.coop.session.reconnecting && !window.__oth.coop.session.closed && window.__oth.coop.session.epoch > 0, { timeout: 40000, polling: 250 }).catch(() => {})
  const st = await Promise.all([A, B].map((p) => p.evaluate(() => ({ closed: window.__oth.coop.session.closed, re: window.__oth.coop.session.reconnecting, n: window.__oth.coop.session.remotes.size, sid: window.__oth.coop.session.me.sid }))))
  check(st.every((s) => !s.closed && !s.re), `Asha and Ravi are back in by themselves, ${((Date.now() - t0) / 1000).toFixed(1)} s after the signal`)
  await sleep(4000)
  const names = await A.evaluate(() => [...window.__oth.coop.session.remotes.values()].map((r) => r.name))
  check(names.includes('Ravi'), `Asha sees ${names.join(', ')} again`)
  check(await sawToast(A, /^Reconnected$/), '"Reconnected"')
  void before
}

// ================================================================================================ 7 through wss
if (process.env.CADDY) {
  console.log('\n— 7 · through wss (Caddy) —')
  // (the shipped Caddyfile's own block before the server; the dev server stands in for the game's files; a local
  //  certificate nobody has to trust — the browser is told to take it)
  const cf = path.join(tmp, 'Caddyfile')
  fs.writeFileSync(cf, `{
	admin off
	auto_https disable_redirects
	local_certs
	skip_install_trust
	storage file_system ${path.join(tmp, 'caddy')}
}
https://localhost:8443 {
	@server path /v1/* /health /status
	handle @server {
		reverse_proxy 127.0.0.1:5280 {
			stream_timeout 24h
			stream_close_delay 5m
		}
	}
	handle {
		reverse_proxy localhost:${PORT}
	}
}
`)
  // (its log kept beside the frames: why it didn't come up, if it didn't)
  const clog = fs.openSync(path.join(out, 'caddy.log'), 'w')
  const caddy = spawn(process.env.CADDY, ['run', '--config', cf, '--adapter', 'caddyfile'], { stdio: ['ignore', clog, clog] })
  try {
    await sleep(2500)
    const bw = await launch(800, 450, ['--ignore-certificate-errors'])
    const eve = await api('POST', '/v1/players', { name: 'Wren' })
    await api('POST', `/v1/worlds/${room}/enter`, {}, eve.token)
    const W = await direct(bw, eve, room, 'Wren', 'https://localhost:8443')
    const up = await inGame(W).then(() => true, () => false)
    const s = await W.evaluate(() => ({ secure: location.protocol === 'https:' && isSecureContext, url: window.__oth?.coop?.session?.ws?.url ?? '', closed: window.__oth?.coop?.session?.closed ?? true }))
    check(up && s.secure && s.url.startsWith('wss://localhost:8443/v1/worlds/') && !s.closed, `a player on https, the world's socket ${s.url.split('?')[0]}`)
    if (!up) throw new Error(`the page behind Caddy did not come up (${JSON.stringify(await W.evaluate(() => ({ href: location.href, ready: !!window.__oth?.ready, coop: !!window.__oth?.coop, closed: window.__oth?.coop?.session?.closed, toast: document.querySelector('.oth-toast')?.textContent ?? '' })).catch((e) => e.message))})`)
    await sleep(3500)
    const sees = await W.evaluate(() => [...window.__oth.coop.session.remotes.values()].map((r) => r.name))
    check(sees.includes('Asha') && sees.includes('Ravi'), `Wren sees ${sees.join(', ')} over wss`)
    check((await A.evaluate(() => [...window.__oth.coop.session.remotes.values()].map((r) => r.name))).includes('Wren'), 'and they see Wren')
    const poses = await W.evaluate(() => new Promise((res) => { const S = window.__oth.coop.session, b0 = S.bytesIn; setTimeout(() => res(S.bytesIn - b0), 3000) }))
    check(poses > 0, `frames arrive through it (${poses} B in 3 s)`)
    const health = await W.evaluate(() => fetch('/v1/status').then((r) => r.json()).then((j) => `${j.players} players in ${j.rooms} room`, () => 'no answer'))
    check(/players in/.test(health), `the health page through Caddy: ${health}`)
    await W.screenshot({ path: `${out}/7a_wss.png` })
  } catch (e) { check(false, `through wss: ${e.message}`) } finally { caddy.kill('SIGTERM') }
} else console.log('\n— 7 · through wss: skipped (CADDY=<its binary> to play it) —')

for (const b of browsers) await b.close().catch(() => {})
await stopServer('SIGINT')
fs.rmSync(tmp, { recursive: true, force: true })
console.log(errs.length ? `\n${errs.length} page errors:\n${errs.slice(0, 12).join('\n')}` : '\nno page errors')
console.log(ok ? 'ready for strangers: all good' : 'ready for strangers: FAILED')
process.exit(ok ? 0 : 1)
