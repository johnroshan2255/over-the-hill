// cooptouch.mjs [outDir] — CO-OP'S SCREENS BY TOUCH (docs/NEXT_rest.md §1, 2026-12-01): a player on a PHONE (emulated —
// Pixel 5 held landscape, touch, its pixel ratio) and one on a desktop, in one session. On the phone, each co-op screen
// sized for `body.touch` (never looked at on a device) is opened and checked: every control a thumb's size (40 CSS px
// or more each way) and wholly on the screen, nothing of it under the touch pads, and it WORKS BY A TAP —
//   1 SAY: the quick phrases' panel — a phrase tapped reaches the other player
//   1b CHAT (2026-12-03): the wheel's CHAT tapped opens the line, on the screen, clear of the pads; sent, it's read
//   2 A DROP RACE's CARD: its Accept / Decline — Accept tapped: in the race
//   3 AN EVENT's CARD (a race called): clear of the pads, the menu button, the compass
//   4 ONLINE › PLAYERS: the other player's row, its KICK / REPORT buttons
// A frame of each (OUT/). An EMULATION — the layout and the touch events, not a phone's GPU or its thumbs.
// Needs the server (cd backend && cargo run) and a game server: PORT (5200 — or a preview build's).
import puppeteer, { KnownDevices } from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'cooptouch'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, p, body, token) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const launch = (w, h) => puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${w},${h}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const errs = []
const open = async (b, acct, id, who, device) => {
  const p = await b.newPage()
  if (device) await p.emulate(device); else await p.setViewport({ width: 1280, height: 720 })
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) } })
  await p.evaluateOnNewDocument((a) => {
    localStorage.setItem('overhill.player.v1', JSON.stringify(a))
    window.__toasts = []
    let last = ''
    new MutationObserver(() => { const t = document.querySelector('.oth-toast'); const s = t?.classList.contains('on') ? t.textContent : ''; if (s && s !== last) window.__toasts.push(s); last = s ?? '' }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] })
  }, acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&tour=0&tips=0&save=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  return p
}
/** The boxes of what matches `sel` that are shown (CSS px), the screen's size, and the touch pads' boxes. */
// (the pads: the touch buttons, the corner buttons and THE DOOR with its word — 2026-12-14: on Pixel 5's 393 px an offer's
//  card lay under GET OUT, DECLINE hard to tap; index.html's sideways rules now reach 480 px tall)
const boxes = (p, sel) => p.evaluate((sel) => {
  const vis = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && r.width > 0 && r.height > 0 }
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, t: e.textContent.trim().slice(0, 24) } }
  return { items: [...document.querySelectorAll(sel)].filter(vis).map(box), W: innerWidth, H: innerHeight, pads: [...document.querySelectorAll('.oth-touch button, .oth-menubtn, .oth-fs, .oth-door, .oth-door span')].filter(vis).map(box), touch: document.body.classList.contains('touch') }
}, sel)
const onScreen = (r, W, H) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= W + 0.5 && r.y + r.h <= H + 0.5
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
/** Every control a thumb's size, on the screen; and the panel `panel` clear of the pads. */
const sized = async (p, label, ctl, panel) => {
  const c = await boxes(p, ctl), pn = panel ? await boxes(p, panel) : null
  const small = c.items.filter((r) => r.w < 40 || r.h < 40), off = c.items.filter((r) => !onScreen(r, c.W, c.H))
  check(c.items.length > 0, `${label}: ${c.items.length} controls shown`)
  check(!small.length, `${label}: each a thumb's size (40 px +)${small.length ? ` — too small: ${small.map((r) => `"${r.t}" ${r.w.toFixed(0)}×${r.h.toFixed(0)}`).join(', ')}` : ` — the smallest ${Math.min(...c.items.map((r) => r.w)).toFixed(0)}×${Math.min(...c.items.map((r) => r.h)).toFixed(0)}`}`)
  check(!off.length, `${label}: wholly on the screen (${c.W}×${c.H})${off.length ? ` — off: ${off.map((r) => `"${r.t}" at ${r.x.toFixed(0)},${r.y.toFixed(0)} ${r.w.toFixed(0)}×${r.h.toFixed(0)}`).join(', ')}` : ''}`)
  if (pn?.items.length) {
    const under = pn.items.flatMap((a) => pn.pads.filter((b) => overlap(a, b)).map((b) => b.t || 'a pad'))
    check(!under.length, `${label}: clear of the touch pads and buttons${under.length ? ` — over: ${under.join(', ')}` : ''}`)
  }
  return c
}
const tap = async (p, r) => { await p.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2); await sleep(400) }

const phoneDev = KnownDevices['Pixel 5 landscape']
const [asha, ravi] = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
const W = await api('POST', '/v1/worlds', { name: 'Thumbs', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const bA = await launch(900, 420), bB = await launch(1280, 720)
const A = await open(bA, asha, W.id, 'Asha (phone)', phoneDev)
const B = await open(bB, ravi, W.id, 'Ravi')
await sleep(4000)
check((await boxes(A, 'body')).touch, `Asha's page is a touch page (body.touch — ${phoneDev.viewport.width}×${phoneDev.viewport.height} at ${phoneDev.viewport.deviceScaleFactor}×)`)
await A.screenshot({ path: `${out}/0_phone.jpg`, quality: 75 })

console.log('\n— 1 · SAY —')
{
  await A.keyboard.press('KeyT'); await sleep(500)
  const c = await sized(A, 'SAY', '.oth-say.on button', '.oth-say.on')
  await A.screenshot({ path: `${out}/1_say.jpg`, quality: 75 })
  await tap(A, c.items[0])
  await sleep(1500)
  // (what's said comes up in the chat's feed — Chat.ts, 2026-12-03)
  const told = await B.evaluate(() => [...document.querySelectorAll('.oth-chat-row')].map((r) => r.textContent))
  check(told.some((t) => t.includes(c.items[0].t.replace(/^\d/, '').trim().slice(0, 10))), `a phrase TAPPED reaches Ravi: "${told.join(' | ')}"`)
}

console.log('\n— 1b · CHAT from its button —')
{
  // (2026-12-13: CHAT is its own round button in the top-right corner, off the wheel — main.ts chatBtn)
  await sleep(2100)
  const btn = await sized(A, 'the CHAT button', '.oth-chatbtn.on')
  await A.screenshot({ path: `${out}/1b_button.jpg`, quality: 75 })
  if (btn.items[0]) await tap(A, btn.items[0])
  await sleep(500)
  check(await A.evaluate(() => document.querySelector('.oth-chat')?.classList.contains('on') && document.activeElement === document.querySelector('.oth-chat input')), 'CHAT tapped: the line open, the cursor in it (a phone\'s keyboard comes up)')
  const line = await boxes(A, '.oth-chat.on .oth-chat-line')
  check(line.items.length === 1 && onScreen(line.items[0], line.W, line.H) && !line.pads.some((b) => overlap(line.items[0], b)), `the line on the screen, clear of the pads (${line.items.map((r) => `${r.x.toFixed(0)},${r.y.toFixed(0)} ${r.w.toFixed(0)}×${r.h.toFixed(0)}`).join('')})`)
  await A.keyboard.type('on my way')
  await A.screenshot({ path: `${out}/1b_chat.jpg`, quality: 75 })
  await A.keyboard.press('Enter')
  await sleep(1500)
  const got = await B.evaluate(() => [...document.querySelectorAll('.oth-chat-row')].map((r) => r.textContent))
  check(got.some((t) => /Asha\s*on my way/.test(t)), `sent: Ravi sees it ("${got.join(' | ')}")`)
}

console.log('\n— 2 · a drop race\'s card: Accept —')
{
  const r = await A.evaluate(() => window.__oth.coop.session.callEvent('drop').then(() => 'called', (e) => e.message))
  check(r === 'called', `Asha (the host) offers a drop race (${r})`)
  await A.waitForFunction(() => document.querySelector('.oth-event.offer:not(.oth-solo)'), { timeout: 10000, polling: 200 }).catch(() => {})
  await sleep(600)
  const c = await sized(A, 'the offer\'s buttons', '.oth-event.on .oth-event-acts button', '.oth-event.on')
  await A.screenshot({ path: `${out}/2_offer.jpg`, quality: 75 })
  const yes = c.items.find((r) => /Accept/i.test(r.t))
  if (yes) await tap(A, yes)
  await sleep(1200)
  const me = await A.evaluate(() => window.__oth.coop.session.me.sid), e = await A.evaluate(() => window.__oth.events.state)
  check(!!e && e.entrants.includes(me), `Accept TAPPED: Asha is in it (${e?.entrants.length ?? 0} in)`)
  // (Ravi doesn't accept: off when the offer runs out — one alone)
  await A.waitForFunction(() => !window.__oth.events?.state, { timeout: 90000, polling: 500 }).catch(() => {})
}

console.log('\n— 3 · an event\'s card —')
{
  const r = await A.evaluate(() => window.__oth.coop.session.callEvent('race').then(() => 'called', (e) => e.message))
  check(r === 'called', `Asha calls a race (${r})`)
  await sleep(1500)
  const c = await boxes(A, '.oth-event.on')
  check(c.items.length === 1 && onScreen(c.items[0], c.W, c.H), `the card on the screen (${c.items[0] ? `${c.items[0].w.toFixed(0)}×${c.items[0].h.toFixed(0)} at ${c.items[0].x.toFixed(0)},${c.items[0].y.toFixed(0)}` : 'none'})`)
  const under = c.items.flatMap((a) => c.pads.filter((b) => overlap(a, b)).map((b) => b.t || 'a pad'))
  check(!under.length, `clear of the pads and buttons${under.length ? ` — over: ${under.join(', ')}` : ''}`)
  const mark = await boxes(A, '.oth-event-mark.on')
  check(!mark.items.length || mark.items.every((r) => onScreen(r, mark.W, mark.H)), 'its mark on the screen')
  await A.screenshot({ path: `${out}/3_card.jpg`, quality: 75 })
}

console.log('\n— 4 · ONLINE › PLAYERS: kick / report —')
{
  await A.keyboard.press('Escape'); await sleep(700)
  await A.evaluate(() => { const b = [...document.querySelectorAll('.oh-item')].find((e) => /online/i.test(e.textContent)); b?.click() }); await sleep(800)
  let found = false
  for (let i = 0; i < 12 && !found; i++) { found = await A.evaluate(() => document.querySelector('.oh-player.sel')?.textContent.includes('Ravi') ?? false); if (!found) { await A.keyboard.press('ArrowDown'); await sleep(150) } }
  check(found, 'Ravi\'s row chosen')
  await sleep(400)
  const c = await sized(A, 'his KICK / REPORT', '.oh-acts .oh-act')
  const rows = await boxes(A, '.oh-player')
  check(rows.items.every((r) => r.h >= 40), `the players' rows a thumb's height (${rows.items.map((r) => r.h.toFixed(0)).join(', ')} px)`)
  await A.screenshot({ path: `${out}/4_online.jpg`, quality: 75 })
  const rep = c.items.find((r) => /report/i.test(r.t))
  if (rep) { await tap(A, rep); await sleep(600); await sized(A, 'REPORT\'s reasons', '.oh-acts .oh-act'); await A.screenshot({ path: `${out}/4b_report.jpg`, quality: 75 }) }
}

check(errs.length === 0, `no page errors (${errs.length})`)
await bA.close(); await bB.close()
console.log(ok ? '\nco-op by touch: ALL PASSED' : '\nco-op by touch: FAILED')
process.exit(ok ? 0 : 1)
