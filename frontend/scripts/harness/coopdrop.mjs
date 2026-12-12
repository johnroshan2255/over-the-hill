// coopdrop.mjs [outDir] — A DROP RACE (docs/events/DROP.md), played in browsers, every step checked:
//   1 THE HOST OFFERS ONE in a session of their own: on every screen the offer's card — "Drop race · to <place> ·
//     <km> · winner 300 ◆", its clock, Accept / Decline —; the place's diamond on the map
//   2 ASHA ACCEPTS with Y; RAVI gets out of his car, then taps ACCEPT; MEERA DECLINES with N — her card goes, and her
//     minimap stays as it was (N is the minimap's key otherwise)
//   3 THE OFFER CLOSES (20 s — not everyone accepted): Asha and Ravi BROUGHT TO THE GRID — in their cars (Ravi off his
//     feet), on their slots, facing along the road, held through the count; Meera left where she was, shown no grid,
//     no boxes, no card — only the race's mark on her map
//   4 THE RACE through the boxes in order: Ravi through every one (each crossed 4 m off its middle, never set down in
//     one); Asha MISSES box 3 — her card says so and her next stays box 3 — then goes back through it and on. The
//     gates drawn: the next bright, the one after faint
//   5 THE RESULT: Ravi first (300 ◆), Asha there second of two (a finisher, 25 ◆); in their purses; Meera none of it;
//     the server's record: Ravi a drop race won — Courier
//   6 A PUBLIC ROOM OFFERS ITS OWN (brought forward by the server's admin): two strangers get the card; one with
//     SETTINGS › CO-OP › EVENTS off is shown none of it
// It runs the server itself (a scratch database): SERVER=<the binary> (../backend/target/debug/overhill-server), on
// :5281. Needs the dev server.   env: PORT (5200), AT=x,z (everyone there first: AT=4800,1500 — an outland race)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const out = process.argv[2] ?? 'coopdrop'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const SERVER = process.env.SERVER || '../backend/target/debug/overhill-server'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const EV = JSON.parse(fs.readFileSync(new URL('../../../proto/events.json', import.meta.url), 'utf8'))
const D = EV.kinds.drop
const ADMIN = 'the-harness-admin-token'
const SRV = 'http://127.0.0.1:5281'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-drop-'))
let server = null
const startServer = async () => {
  server = spawn(SERVER, [], { env: { ...process.env, OVERHILL_ADDR: '127.0.0.1:5281', OVERHILL_DB: path.join(tmp, 'game.db'), OVERHILL_MAPS: path.resolve('public/oth'), OVERHILL_DRAIN_SECS: '0', OVERHILL_ADMIN: ADMIN, RUST_LOG: 'warn' }, stdio: ['ignore', 'inherit', 'inherit'] })
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${SRV}/health`)).ok) return } catch { /* (not up yet) */ } await sleep(100) }
  throw new Error('the server did not start')
}
const stopServer = () => new Promise((res) => { if (!server) return res(); server.once('exit', res); server.kill('SIGINT') })
await startServer()
process.on('exit', () => { try { server?.kill('SIGKILL') } catch { /* (gone) */ } })

const api = async (method, p, body, token) => {
  const r = await fetch(SRV + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const errs = [], browsers = []
const launch = async (w = 960, h = 540) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', `--window-size=${w},${h}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: w, height: h } })
  browsers.push(b)
  return b
}
/** A player straight into world `id` (this harness's own server — VITE_SERVER is the dev server's: ?server=) */
const direct = async (b, acct, id, who, settings = null) => {
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon|ERR_|404|502|500|503|WebSocket|AudioContext/.test(t)) { errs.push(`${who}: ${t.slice(0, 200)}`); console.log(`[${who}]`, t.slice(0, 240)) } } })
  await p.evaluateOnNewDocument((a, settings) => {
    localStorage.setItem('overhill.player.v1', JSON.stringify(a))
    if (settings) localStorage.setItem('overhill.settings.v1', JSON.stringify(settings))
    window.__toasts = []
    let last = ''
    new MutationObserver(() => { const t = document.querySelector('.oth-toast'); const s = t?.classList.contains('on') ? t.textContent : ''; if (s && s !== last) window.__toasts.push(s); last = s ?? '' }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] })
  }, acct, settings)
  await p.goto(`${BASE}/?coop=${id}&tier=low&tour=0&save=0&server=${encodeURIComponent(SRV)}`, { waitUntil: 'load' })
  return p
}
const inGame = (p, ms = 180000) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: ms, polling: 500 })
const up = async (p) => { await inGame(p).catch(async () => { await p.reload({ waitUntil: 'load' }); await inGame(p, 240000) }) }
const put = async (p, x, z, ms = 350, h = 0) => { await p.evaluate((x, z, h) => window.__oth.car.placeAt(x, z, h), x, z, h); await sleep(ms) }
const sidOf = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const coins = (p) => p.evaluate(() => window.__oth.coins)
const ev = (p) => p.evaluate(() => { const s = window.__oth.events?.state; return s ? { id: s.id, kind: s.kind, phase: s.phase, course: s.course, left: s.left, entrants: s.entrants, target: s.target } : null })
const drop = (p) => p.evaluate(() => window.__oth.events?.drop ?? null)
const card = (p) => p.evaluate(() => { const c = document.querySelector('.oth-event:not(.oth-solo)'); return c?.classList.contains('on') ? { title: `${c.querySelector('b').textContent} · ${c.querySelector('small').textContent}`, line: c.querySelector('span').textContent, clock: c.querySelector('em').textContent, mine: c.classList.contains('mine'), offer: c.classList.contains('offer') } : null })
const phase = (p, want, ms = 30000) => p.waitForFunction((want) => window.__oth.events?.state?.phase === want, { timeout: ms, polling: 100 }, want).then(() => true, () => false)
const call = (p, kind) => p.evaluate((kind) => window.__oth.coop.session.callEvent(kind).then(() => 'called', (e) => e.message), kind)
/** (a box's spot: k m before (−) or past (+) it along the way through, side m off its middle) */
const by = (b, k, side) => [b[0] + b[2] * k - b[3] * side, b[1] + b[3] * k + b[2] * side]
const headOf = (b) => Math.atan2(-b[2], -b[3])

// ================================================================================================ 1 the host offers one
console.log('\n— 1 · the host offers a drop race —')
const mk = (n) => api('POST', '/v1/players', { name: n })
const [asha, ravi, meera] = [await mk('Asha'), await mk('Ravi'), await mk('Meera')]
const W = await api('POST', '/v1/worlds', { name: 'Drop night', visibility: 'invite' }, asha.token)
for (const a of [ravi, meera]) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const A = await direct(await launch(), asha, W.id, 'Asha')
const B = await direct(await launch(), ravi, W.id, 'Ravi')
const C = await direct(await launch(), meera, W.id, 'Meera')
const all = [A, B, C], NAMES = ['Asha', 'Ravi', 'Meera']
for (const p of all) await up(p)
await sleep(5000)
const sids = await Promise.all(all.map(sidOf))
// (AT=x,z: everyone there first — the race is offered from the courses nearest the room: AT in the outland, one of its)
if (process.env.AT) {
  const [ax, az] = process.env.AT.split(',').map(Number)
  for (const [i, p] of all.entries()) await put(p, ax + i * 8, az, 400)
  await sleep(2500)
}
const meeraAt = await C.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))
check((await call(B, 'drop')).includes('host'), 'a guest can\'t offer one ("only the host…")')
check((await call(A, 'drop')) === 'called', 'Asha, the host, offers a drop race')
await sleep(1200)
const e0 = await ev(A)
const course = EV.courses.drop[e0?.course ?? 0]
check(e0?.kind === 'drop' && e0.phase === 'call', `offered: to ${course.to} — ${course.len} m of road, ${course.boxes.length} boxes, ${course.limitTicks / 20} s to do it in`)
if (process.env.AT) check(Math.max(Math.abs(course.start[0]), Math.abs(course.start[1])) > 2048, `out in the outland, near where they are (its start at ${course.start.map(Math.round).join(', ')})`)
check(e0.left > 15000 && e0.left <= D.offerTicks * 50, `the offer is up ${Math.round(e0.left / 1000)} s (20)`)
for (const [i, p] of all.entries()) {
  const c = await card(p)
  check(!!c && c.offer && c.title === `Drop race · to ${course.to} · ${(course.len / 1000).toFixed(1)} km` && /Winner 300 ◆ — accept/.test(c.line), `${NAMES[i]}'s card: "${c?.title}" / "${c?.line}" / ${c?.clock}${c?.offer ? ' · Accept / Decline' : ''}`)
}
const mapMark = await C.evaluate(() => { const o = []; window.__oth.events.marks(o); return o.map((m) => m.name) })
check(mapMark.some((n) => n === `Drop race · ${course.to}`), `on the map: ${mapMark.join(', ')}`)
await A.bringToFront(); await sleep(400)
await A.screenshot({ path: `${out}/1a_offer.png` })

// ================================================================================================ 2 the answers
console.log('\n— 2 · two accept, one declines —')
await A.bringToFront(); await A.keyboard.press('KeyY')
await sleep(1200)
check((await card(A))?.mine && /You're in · 1 \/ 10/.test((await card(A))?.line ?? ''), `Asha, Y: "${(await card(A))?.line}"`)
// Ravi out of his car first (on foot when it closes: put in his car at the start)
await B.bringToFront()
await B.evaluate(() => window.__oth.foot())
await B.waitForFunction(() => window.__oth.onFoot, { timeout: 15000, polling: 200 }).catch(() => {})
if (!(await B.evaluate(() => window.__oth.onFoot))) console.log('   (Ravi still in:', JSON.stringify(await B.evaluate(() => { const o = window.__oth, c = o.car; return { hero: o.hero?.state, kmh: +(c.speedKmh ?? 0).toFixed(1), pos: [+c.pos.x.toFixed(1), +c.pos.y.toFixed(1), +c.pos.z.toFixed(1)], toast: document.querySelector('.oth-toast')?.textContent } })), ')')
check(await B.evaluate(() => window.__oth.onFoot), 'Ravi is out of his car, on foot')
// (the button as a player sees it: up within 5 s, or why not)
const yesUp = await B.waitForSelector('.oth-event.offer:not(.oth-solo) .oth-event-acts button.yes', { visible: true, timeout: 5000 }).then(() => true, () => false)
if (!yesUp) console.log('   (no ACCEPT on Ravi\'s screen:', JSON.stringify(await B.evaluate(() => { const c = document.querySelector('.oth-event:not(.oth-solo)'), s = window.__oth.events?.state; return { card: c?.className, body: document.body.className, phase: s?.phase, kind: s?.kind, leftMs: Math.round(s?.left ?? -1), offering: window.__oth.events?.offering } })), ')')
check(yesUp, "Ravi's card has ACCEPT on foot")
// (the event's own card: the solo time race has an ACCEPT of its own, hidden, earlier in the page — SoloRace.ts)
await B.click('.oth-event:not(.oth-solo) .oth-event-acts button.yes')
await sleep(1200)
check((await ev(A)).entrants.length === 2, 'Ravi taps ACCEPT: two in')
const offerLine = (await card(C))?.line ?? ''
check(/Winner 300 ◆ · 2 in: (Asha, Ravi|Ravi, Asha)/.test(offerLine), `Meera's card names them: "${offerLine}"`)
await C.bringToFront()
const radarBefore = await C.evaluate(() => (localStorage.getItem('oth.radar') ?? '') + (window.__oth.mapOpen ? 'map' : ''))
await C.keyboard.press('KeyN')
await sleep(700)
check(!(await card(C)) && (await drop(C))?.declined, 'Meera, N: her card goes')
check((await C.evaluate(() => (localStorage.getItem('oth.radar') ?? '') + (window.__oth.mapOpen ? 'map' : ''))) === radarBefore, 'and her minimap is as it was (N taken by the offer)')
check((await ev(A)).entrants.length === 2, 'nothing else changes: two in')

// ================================================================================================ 3 to the grid
console.log('\n— 3 · the offer closes: to the grid —')
const t0 = Date.now()
check(await phase(A, 'count', 25000), `it closes at the offer's end (${((Date.now() - t0) / 1000).toFixed(1)} s on): the count`)
const ents = (await ev(A)).entrants
await sleep(2500)
for (const [i, p] of [[0, A], [1, B]]) {
  const slot = course.grid[ents.indexOf(sids[i])]
  const at = await p.evaluate(() => { const o = window.__oth; return { x: o.car.pos.x, z: o.car.pos.z, h: o.car.sim.heading, held: o.car.held, onFoot: o.onFoot } })
  const off = Math.hypot(at.x - slot[0], at.z - slot[1]), dh = Math.abs(Math.atan2(Math.sin(at.h - slot[2]), Math.cos(at.h - slot[2])))
  check(off < 2.5 && dh < 0.35 && at.held && !at.onFoot, `${NAMES[i]} on slot ${ents.indexOf(sids[i]) + 1}: ${off.toFixed(1)} m off it, ${(dh * 57.3).toFixed(0)}° off its heading, in the car, held`)
}
const mAt = await C.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z, held: window.__oth.car.held }))
check(Math.hypot(mAt.x - meeraAt.x, mAt.z - meeraAt.z) < 5 && !mAt.held, 'Meera left where she was, free')
check(!(await card(C)) && (await drop(C))?.gates === 0, 'Meera sees no card, no gates')
const mm = await C.evaluate(() => { const o = []; window.__oth.events.marks(o); return o.map((m) => m.name) })
check(mm.length === 1 && mm[0] === `Drop race · ${course.to}`, `only its mark on her map: ${mm.join(', ')}`)
await B.bringToFront(); await sleep(1500)
const big = await B.evaluate(() => { const c = document.querySelector('.oth-event-count'); return c?.classList.contains('on') ? c.textContent : '' })
check(/^[1-5]$/.test(big), `the count on Ravi's screen: ${big}`)
check((await drop(B))?.gates >= 1, `the start's gates drawn (${(await drop(B))?.gates})`)
await B.screenshot({ path: `${out}/3a_grid.png` })
check(await phase(A, 'run', 12000), 'GO')
await sleep(300)
check(!(await A.evaluate(() => window.__oth.car.held)), 'the cars let go')

// ================================================================================================ 4 the boxes
console.log('\n— 4 · through the boxes —')
const before = await Promise.all(all.map(coins))
// (what else comes into a purse on the way — a place found by the road, shared by the crew — is its own line's)
const found = (p) => p.evaluate(() => window.__toasts.filter((t) => /Discovered|found /.test(t)).reduce((n, t) => n + Number(/\+(\d+) ◆/.exec(t)?.[1] ?? 0), 0))
const foundBefore = await Promise.all(all.map(found))
const bx = course.boxes, n = bx.length
{
  // a gate ahead, on Asha's screen: 35 m before box 1, facing along the way
  await put(A, ...by(bx[0], -35, 0), 900, headOf(bx[0]))
  await A.bringToFront(); await sleep(700)
  check((await drop(A))?.gates === 2, `Asha's screen: the next gate and the one after (${(await drop(A))?.gates})`)
  await A.screenshot({ path: `${out}/4a_gate_ahead.png` })
  // Ravi: through every box, 4 m off its middle, the poses 8 m before and after (never in one) — 16 m in 0.4 s: a
  // jump faster than a car (the server's MAX_SPEED, 90 m/s) and not flagged a teleport (> 40 m) is IGNORED by the server
  const through = async (p, k, side = 4) => { await put(p, ...by(bx[k], -8, side), 400, headOf(bx[k])); await put(p, ...by(bx[k], 8, side), 400, headOf(bx[k])) }
  const ravi = (async () => { for (let k = 0; k < n; k++) await through(B, k) })()
  // Asha: boxes 1 and 2, then past box 3 well wide of it (14 m off) to box 4's approach — box 3 missed
  await through(A, 0); await through(A, 1)
  await put(A, ...by(bx[2], -12, 14), 300, headOf(bx[2])); await put(A, ...by(bx[2], 30, 14), 300, headOf(bx[2]))
  await put(A, ...by(bx[3], -25, 0), 900, headOf(bx[3]))
  const dA = await drop(A), cA = await card(A)
  check(dA?.box === 2 && dA.missed && /Missed box 3 — back to it/.test(cA?.line ?? ''), `Asha misses box 3: her next is still box ${dA ? dA.box + 1 : '?'} — "${cA?.line}"`)
  await sleep(1500)
  const srvA = await A.evaluate((sid) => window.__oth.events.state && document.querySelectorAll('.oth-event-stand div').length, sids[0])
  const eA = await ev(A)
  check(eA.target?.label === 'Box 3', `the mark and the GPS's line back to it (${eA.target?.label})`)
  await A.screenshot({ path: `${out}/4b_missed.png` })
  // back through it, and on to the finish
  await through(A, 2)
  check((await drop(A))?.box === 3 && !(await drop(A)).missed, 'back through box 3: on to box 4')
  await ravi
  await B.waitForFunction(() => /You're there/.test(document.querySelector('.oth-event:not(.oth-solo) span')?.textContent ?? '') || window.__oth.events.lastResult, { timeout: 8000, polling: 100 }).catch(() => {})
  check(/You're there/.test((await card(B))?.line ?? '') || !!(await B.evaluate(() => window.__oth.events.lastResult)), `Ravi through the finish: "${(await card(B))?.line}"`)
  // (the standings are the server's, once a second)
  await A.waitForFunction(() => [...document.querySelectorAll('.oth-event-stand div')].some((d) => /Ravi\s*there/.test(d.textContent)), { timeout: 3000, polling: 100 }).catch(() => {})
  const board = await A.evaluate(() => [...document.querySelectorAll('.oth-event-stand div')].map((d) => d.textContent).join(' | '))
  check(/Ravi\s*there/.test(board), `the standings on Asha's screen: ${board}`)
  for (let k = 3; k < n; k++) await through(A, k)
}

// ================================================================================================ 5 the result
console.log('\n— 5 · the result —')
{
  // (the splash is up 3.2 s — watched for from the start, not read after the purses' wait: a place found by the road
  //  as he crossed the line once made that wait outlast it)
  const splashP = B.waitForFunction(() => { const s = document.querySelector('.oth-event-splash:not(.oth-solo)'); return s?.classList.contains('on') && s.textContent }, { timeout: 60000, polling: 100 }).then((h) => h.jsonValue()).catch(() => '')
  await Promise.all([A, B].map((p) => p.waitForFunction(() => window.__oth.events.lastResult, { timeout: 60000, polling: 200 }).catch(() => {})))
  const rows = await A.evaluate(() => window.__oth.events.lastResult)
  const of = (i) => rows?.find((r) => r.sid === sids[i])
  check(of(1)?.place === 1 && of(1)?.pay === D.pay[0], `Ravi first: +${of(1)?.pay} ◆`)
  check(of(0)?.place === 2 && of(0)?.pay === D.finishPay, `Asha there second of two — a finisher's +${of(0)?.pay} ◆ (second pays a place when three race)`)
  check(!of(2), 'Meera, who declined, isn\'t in it')
  await sleep(1500)
  const foundAfter = await Promise.all(all.map(found))
  const after = await Promise.all(all.map(coins)), got = after.map((c, i) => c - before[i] - (foundAfter[i] - foundBefore[i]))
  check(got[1] === D.pay[0] && got[0] === D.finishPay && got[2] === 0, `in their purses: Ravi +${got[1]}, Asha +${got[0]}, Meera +${got[2]} ◆${foundAfter.some((f, i) => f !== foundBefore[i]) ? ` (and ${foundAfter[2] - foundBefore[2]} ◆ each for a place found by the road)` : ''}`)
  // (GTA's end first — "RACE WON! +300 ◆" big in the middle —, then the card with everyone's, 3.2 s on)
  const splash = await splashP
  check(/Race won!/i.test(splash) && /\+300 ◆/.test(splash), `Ravi's screen: "${splash}"`)
  await B.waitForFunction(() => document.querySelector('.oth-event-result')?.classList.contains('on'), { timeout: 6000, polling: 100 }).catch(() => {})
  const res = await B.evaluate(() => { const r = document.querySelector('.oth-event-result'); return r?.classList.contains('on') ? r.textContent : '' })
  check(/Drop race/.test(res) && /You won/.test(res), `then the card on Ravi's screen: ${res}`)
  check(!(await C.evaluate(() => document.querySelector('.oth-event-result')?.classList.contains('on'))), 'none on Meera\'s')
  await B.bringToFront(); await sleep(300)
  await B.screenshot({ path: `${out}/5a_result.png` })
  const feats = await api('GET', '/v1/me/rewards', undefined, ravi.token)
  check(feats.wins === 1 && feats.won[4] === 1 && feats.unlocked.includes('courier'), `the server's record of Ravi: ${JSON.stringify(feats)}`)
  check(await B.waitForFunction(() => window.__toasts.some((t) => /the title Courier/.test(t)), { timeout: 8000, polling: 200 }).then(() => true, () => false), 'Ravi is told: "Earned: … the title Courier"')
}

// ================================================================================================ 6 a public room's own
console.log('\n— 6 · a public room offers its own —')
{
  const [pia, quinn, rey] = [await mk('Pia'), await mk('Quinn'), await mk('Rey')]
  let room = ''
  for (const a of [pia, quinn, rey]) room = (await api('POST', '/v1/sessions/public', {}, a.token)).id
  const P = await direct(await launch(), pia, room, 'Pia')
  const Q = await direct(await launch(), quinn, room, 'Quinn')
  const R = await direct(await launch(), rey, room, 'Rey', { events: false })
  for (const p of [P, Q, R]) await up(p)
  await sleep(3000)
  check((await call(P, 'drop')).includes('public'), 'nobody offers one by hand in a public session')
  const r = await fetch(`${SRV}/v1/admin/event`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ADMIN}` }, body: JSON.stringify({ world: room, in: 2, drop: true }) })
  check(r.ok, 'its offer brought forward by the server\'s admin')
  check(await phase(P, 'call', 10000), 'the room offers one by itself')
  await Q.waitForFunction(() => document.querySelector('.oth-event:not(.oth-solo)')?.classList.contains('offer'), { timeout: 3000, polling: 100 }).catch(() => {})
  const e = await ev(P), c = await card(Q)
  check(e.kind === 'drop' && !!c?.offer, `Quinn's card: "${c?.title}" / "${c?.line}"`)
  const off = await R.evaluate(() => ({ card: document.querySelector('.oth-event:not(.oth-solo)')?.classList.contains('on') ?? false, offering: window.__oth.events.offering }))
  check(!off.card && !off.offering, 'Rey, events off: no card, no offer')
  await R.bringToFront(); await R.keyboard.press('KeyY'); await sleep(1500)
  check(!(await ev(P)).entrants.includes(await sidOf(R)), 'Rey\'s Y does nothing')
  await Q.bringToFront(); await sleep(300)
  await Q.screenshot({ path: `${out}/6a_public_offer.png` })
}

for (const b of browsers) await b.close().catch(() => {})
await stopServer()
fs.rmSync(tmp, { recursive: true, force: true })
console.log(errs.length ? `\n${errs.length} page errors:\n${errs.slice(0, 12).join('\n')}` : '\nno page errors')
console.log(ok ? 'the drop race: all good' : 'the drop race: FAILED')
process.exit(ok ? 0 : 1)
