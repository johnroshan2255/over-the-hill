// coopevent.mjs [outDir] — THE EVENTS (docs/EVENTS.md, docs/NEXT_coop.md §5), played in browsers, every step checked:
//   1 THE HOST CALLS A RACE in a session of their own: on every screen the card, the mark that points to the start
//     ring, the diamond on the map
//   2 three drive into the ring: "you're in"; all in — it starts 3 s on, not at the minute's end; the COUNT, the cars
//     held on their brakes
//   3 THE RACE: along the checkpoints at three paces — the standings on every screen in that order; the fastest out
//     at the tower's foot and UP THE LADDER (a real climb): first. The second up after: second. The third never
//     climbs: the race ends 30 s after the winner
//   4 THE RESULT on every screen — the ORDER OF ARRIVAL —, each player's pay in their purse (160 / 100 / 40 ◆)
//   5 ONE ALONE IS CANCELLED: a hill called, only one comes to its ring — off when the call's minute ends, said so
//   6 HIDE & SEEK: the one who hides is off the seekers' map and minimap, their name gone beyond 30 m; the seekers'
//     cars held through the 45 s head start; then a seeker comes within 8 m: found — the seeker wins
//   7 A PLAYER WHO LEAVES MID-EVENT DROPS OUT: king of the hill with two, one leaves — the other plays on, their time
//     as king running
//   8 A PUBLIC ROOM CALLS ITS OWN (brought forward by the server's admin): two strangers get the call; a player with
//     SETTINGS › CO-OP › EVENTS off is shown none of it and is never entered
//   9 A CONVOY (2026-12-01): two drive the road together, a third sets off 12 s behind — "with the convoy" on the
//     two's cards, "alone — close up" on the third's; all in within 20 s: the convoy WHOLE, each paid for it
// It runs the server itself (a scratch database): SERVER=<the binary> (../backend/target/debug/overhill-server), on
// :5280 (SPORT — another, beside a server already running there: the dev server's proxy then pointed at it,
// OVERHILL_SERVER=http://127.0.0.1:<SPORT> npx vite …). Needs the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const out = process.argv[2] ?? 'racegate'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const SERVER = process.env.SERVER || '../backend/target/debug/overhill-server'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const EV = JSON.parse(fs.readFileSync(new URL('../../../proto/events.json', import.meta.url), 'utf8'))
const ADMIN = 'the-harness-admin-token'
const SPORT = process.env.SPORT || 5280
/** the big title on a screen now (the event's end — GTA's), and its tone: "Race failed!: … [fail]" */
const splashOf = (p) => p.evaluate(() => [...document.querySelectorAll('.oth-event-splash.on')].map((e) => `${e.querySelector('b')?.textContent}: ${e.querySelector('span')?.textContent}${e.classList.contains('fail') ? ' [fail]' : e.classList.contains('win') ? ' [win]' : ''}`).join(' | '))

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-event-'))
let server = null
const startServer = async () => {
  server = spawn(SERVER, [], { env: { ...process.env, OVERHILL_ADDR: `127.0.0.1:${SPORT}`, OVERHILL_DB: path.join(tmp, 'game.db'), OVERHILL_MAPS: path.resolve('public/oth'), OVERHILL_DRAIN_SECS: '0', OVERHILL_ADMIN: ADMIN, RUST_LOG: 'warn' }, stdio: ['ignore', 'inherit', 'inherit'] })
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${SPORT}/health`)).ok) return } catch { /* (not up yet) */ } await sleep(100) }
  throw new Error('the server did not start')
}
const stopServer = (signal = 'SIGINT') => new Promise((res) => { if (!server) return res(); server.once('exit', res); server.kill(signal) })
await startServer()
process.on('exit', () => { try { server?.kill('SIGKILL') } catch { /* (gone) */ } })

const api = async (method, p, body, token) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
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
/** A player straight into world `id` — every toast kept in window.__toasts; `settings`: kept as theirs. */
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
  await p.goto(`${BASE}/?coop=${id}&tier=low&tour=0&save=0`, { waitUntil: 'load' })
  return p
}
const inGame = (p, ms = 180000) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: ms, polling: 500 })
const up = async (p) => { await inGame(p).catch(async () => { await p.reload({ waitUntil: 'load' }); await inGame(p, 240000) }) }
const sawToast = async (p, re, ms = 6000) => { for (let t = 0; t < ms; t += 200) { if ((await p.evaluate(() => window.__toasts.slice())).some((x) => re.test(x))) return true; await sleep(200) } return false }
const put = async (p, x, z, ms = 350) => { await p.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), x, z); await sleep(ms) }
const sidOf = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const coins = (p) => p.evaluate(() => window.__oth.coins)
/** The event as a page has it (null: none). */
const ev = (p) => p.evaluate(() => { const s = window.__oth.events?.state; return s ? { id: s.id, kind: s.kind, phase: s.phase, course: s.course, left: s.left, entrants: s.entrants, hider: s.hider, shown: s.shown, target: s.target } : null })
const card = (p) => p.evaluate(() => { const c = document.querySelector('.oth-event:not(.oth-solo)'); return c?.classList.contains('on') ? { title: `${c.querySelector('b').textContent} · ${c.querySelector('small').textContent}`, line: c.querySelector('span').textContent, clock: c.querySelector('em').textContent, mine: c.classList.contains('mine') } : null })
const phase = (p, want, ms = 30000) => p.waitForFunction((want) => window.__oth.events?.state?.phase === want, { timeout: ms, polling: 100 }, want).then(() => true, () => false)
const noEvent = (p, ms = 30000) => p.waitForFunction(() => !window.__oth.events?.state, { timeout: ms, polling: 200 }).then(() => true, () => false)
const call = (p, kind) => p.evaluate((kind) => window.__oth.coop.session.callEvent(kind).then(() => 'called', (e) => e.message), kind)

const mk = (n) => api('POST', '/v1/players', { name: n })
// RACE CHECKPOINTS AS GTA'S (Checkpoint.ts — 2026-12-16): two players race; shots from behind a checkpoint, between,
// at the finish (the flag), and from inside one; the checkpoint's state checked on the racer's screen.
const [asha, ravi] = [await mk('Asha'), await mk('Ravi')]
const W = await api('POST', '/v1/worlds', { name: 'Gates', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const A = await direct(await launch(1280, 720), asha, W.id, 'Asha')
const B = await direct(await launch(1280, 720), ravi, W.id, 'Ravi')
for (const p of [A, B]) await up(p)
await sleep(4000)
check((await call(A, 'race')) === 'called', 'a race called')
await sleep(1200)
const e0 = await ev(A), course = EV.courses.race[e0?.course ?? 0], pts = course.points
const [sx, sz] = course.start
await put(A, sx, sz - 5); await put(B, sx + 6, sz + 2)
check(await phase(A, 'run', 40000), 'GO')
await sleep(500)
const gate = (p) => p.evaluate(() => { const g = window.__oth.events.gateNow; return g ? { ...g } : null })
const look = async (p, tx, tz, back, side, h, name) => {
  // (the camera `back` m short of (tx, tz) along the way from the checkpoint before, `h` m over the ground)
  const yaw = await p.evaluate((tx, tz, back, side, h) => {
    const o = window.__oth, pts = o.events.coursePts(), k = pts.findIndex((q) => Math.hypot(q[0] - tx, q[1] - tz) < 1)
    const fx = k > 0 ? pts[k - 1][0] : tx - 50, fz = k > 0 ? pts[k - 1][1] : tz
    const L = Math.hypot(tx - fx, tz - fz) || 1, ux = (tx - fx) / L, uz = (tz - fz) / L
    const cx = tx - ux * back - uz * side, cz = tz - uz * back + ux * side
    const cy = o.height(cx, cz) + h, ty = o.height(tx, tz) + 3
    const yaw = Math.atan2(-(tx - cx), -(tz - cz))
    o.view(cx, cz, h, yaw, Math.atan2(ty - cy, Math.hypot(tx - cx, tz - cz)))
    return yaw
  }, tx, tz, back, side, h)
  await p.bringToFront(); await sleep(900)
  await p.screenshot({ path: `${out}/${name}.png` })
  return yaw
}
{
  const g = await gate(B)
  check(g?.on && !g.ring && Math.hypot(g.x - pts[0][0], g.z - pts[0][1]) < 1 && g.next, `the first checkpoint drawn as a gate, the way on in it (${JSON.stringify(g)})`)
  await look(B, pts[0][0], pts[0][1], 45, 0, 3, '1_ahead')
  await look(B, pts[0][0], pts[0][1], 20, 6, 2.2, '2_near')
  await look(B, pts[0][0], pts[0][1], 0.5, 0, 2, '3_inside')
  // (on through them all but the last: the flag)
  for (let k = 0; k < pts.length - 1; k++) await put(B, pts[k][0], pts[k][1], 900)
  await sleep(1200)
  const g2 = await gate(B)
  check(g2?.on && !g2.next, `the last: the flag, no chevrons (${JSON.stringify(g2)})`)
  const L = pts[pts.length - 1]
  await look(B, L[0], L[1], 40, 0, 3, '4_finish')
  await look(B, L[0], L[1], 15, -5, 2, '5_finish_near')
}
check(!errs.length, `no page errors (${errs.length})`)
for (const b of browsers) await b.close()
await stopServer()
console.log(ok ? 'ALL GOOD' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
