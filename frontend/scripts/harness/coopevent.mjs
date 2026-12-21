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

const out = process.argv[2] ?? 'coopevent'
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
// (ONLY=9: the convoy alone)
if (process.env.ONLY !== '9') {
// ================================================================================================ 1 the host calls a race
console.log('\n— 1 · the host calls a race —')
const [asha, ravi, meera] = [await mk('Asha'), await mk('Ravi'), await mk('Meera')]
const W = await api('POST', '/v1/worlds', { name: 'Race night', visibility: 'invite' }, asha.token)
for (const a of [ravi, meera]) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const A = await direct(await launch(), asha, W.id, 'Asha')
const B = await direct(await launch(), ravi, W.id, 'Ravi')
const C = await direct(await launch(), meera, W.id, 'Meera')
const all = [A, B, C], NAMES = ['Asha', 'Ravi', 'Meera']
for (const p of all) await up(p)
await sleep(5000)
const sids = await Promise.all(all.map(sidOf))
{
  check(/host/.test(await call(B, 'race')), 'a guest can\'t start one ("only the host…")')
  const o = await A.evaluate(() => window.__oth.online())
  check(o.canCall, 'the host\'s ONLINE › SESSION offers START AN EVENT')
  check((await call(A, 'race')) === 'called', 'Asha, the host, calls a race')
  await sleep(1200)
}
const e0 = await ev(A)
const course = EV.courses.race[e0?.course ?? 0]
{
  check(e0?.kind === 'race' && e0.phase === 'call', `called: ${course.name} — ${course.road} m of road, ${course.points.length} checkpoints`)
  for (const [i, p] of all.entries()) {
    const c = await card(p), e = await ev(p)
    check(!!c && c.title === `Race to the tower · ${course.name}` && /Drive into the ring to join · [\d.]+ k?m/.test(c.line) && /^\d:\d\d$/.test(c.clock), `${NAMES[i]}'s card: "${c?.title}" / "${c?.line}" / ${c?.clock}`)
    if (i === 0) check(Math.abs(e.target.x - course.start[0]) < 0.2 && e.target.r === EV.rules.startRadius && e.target.label === 'Start', 'the ring is the start\'s, 14 m')
  }
  // (2026-12-03: the card says it — no banner across the screen saying it again)
  check(!(await sawToast(B, /drive into the ring to join/i, 1500)), 'no banner across the screen saying it again')
  const mark = await B.evaluate(() => { const m = document.querySelector('.oth-event-mark:not(.oth-solo)'); return m?.classList.contains('on') ? m.textContent : '' })
  check(/\d/.test(mark), `the mark on Ravi's screen points to it (${mark})`)
  await B.bringToFront(); await sleep(500)
  await B.screenshot({ path: `${out}/1a_called.png` })
  // (the map: a diamond at the start)
  await B.keyboard.press('Tab'); await sleep(1200)
  await B.screenshot({ path: `${out}/1b_map.png` })
  await B.keyboard.press('Tab'); await sleep(400)
}

// ================================================================================================ 2 into the ring
console.log('\n— 2 · into the ring, the count —')
{
  const [sx, sz] = course.start
  await put(A, sx, sz - 5); await put(B, sx + 6, sz + 2)
  await sleep(2200)
  const cA = await card(A), eA = await ev(A)
  check(cA?.mine && /You're in · 2 ready/.test(cA.line) && eA.entrants.length === 2, `Asha and Ravi in the ring: "${cA?.line}"`)
  check(eA.left > 20000, `Meera isn't: the call's minute runs on (${Math.round(eA.left / 1000)} s left)`)
  const cC = await card(C)
  check(/Drive into the ring to join .* · 2 in/.test(cC?.line ?? ''), `Meera's card: "${cC?.line}"`)
  await put(C, sx - 6, sz - 2)
  const t0 = Date.now()
  check(await phase(A, 'count', 8000), `all three in: the count comes ${((Date.now() - t0) / 1000).toFixed(1)} s on — not at the minute's end`)
  await A.bringToFront(); await sleep(1200)
  const big = await A.evaluate(() => { const c = document.querySelector('.oth-event-count'); return c?.classList.contains('on') ? c.textContent : '' })
  check(/^[1-5]$/.test(big), `the count on the screen: ${big}`)
  // THE RULES (EventRules.ts): three pictures and a few words on every entrant's screen through the count; Meera skips
  // hers with a tap
  const rules = await Promise.all(all.map((p) => p.evaluate(() => { const r = document.querySelector('.oth-event-rules'); return r?.classList.contains('on') ? { head: r.querySelector('b').textContent, tiles: [...r.querySelectorAll('span')].map((t) => (t.querySelector('svg') ? '▣ ' : '') + t.textContent) } : null })))
  check(rules.every((r) => r?.head === 'Race to the tower' && r.tiles.length === 3 && r.tiles.every((t) => t.startsWith('▣ ') && t.split(' ').length <= 6)), `the rules on every screen: ${JSON.stringify(rules[0])}`)
  await C.evaluate(() => document.querySelector('.oth-event-rules').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
  check(await C.evaluate(() => !document.querySelector('.oth-event-rules').classList.contains('on') && window.__oth.events.rules.last?.how === 'skip'), 'Meera taps them away')
  await A.keyboard.down('KeyW'); await sleep(100); await A.keyboard.up('KeyW')
  check(await A.evaluate(() => document.querySelector('.oth-event-rules').classList.contains('on')), 'W (held to drive off) leaves them up')
  check((await Promise.all(all.map((p) => p.evaluate(() => window.__oth.car.held)))).every(Boolean), 'every car held on its brakes')
  await A.screenshot({ path: `${out}/2a_count.png` })
  check(await phase(A, 'run', 8000), 'GO')
  await sleep(300)
  check(!(await A.evaluate(() => window.__oth.car.held)), 'the cars let go')
  check(await A.evaluate(() => !document.querySelector('.oth-event-rules').classList.contains('on') && window.__oth.events.rules.last?.how === 'go'), 'the rules gone at GO')
  // THE ANNOUNCER (Audio.ts say): "three, two, one, GO" on every screen, each line within a ping of the others' —
  // the numbers off the end the server gave, GO off its word that it runs (one clock here: the pages are one machine's)
  const said = await Promise.all(all.map((p) => p.evaluate(() => window.__oth.audio().announcer.said.filter((s) => Date.now() - s.at < 15000))))
  check(said.every((l) => l.map((s) => s.line).join() === '3,2,1,go'), `said on each screen: ${said.map((l) => l.map((s) => s.line).join(' ')).join(' | ')}`)
  for (const line of ['3', '1', 'go']) {
    const at = said.map((l) => l.find((s) => s.line === line)?.at ?? NaN), spread = Math.max(...at) - Math.min(...at)
    check(spread < 150, `"${line}" heard together: ${spread} ms between the first screen and the last`)
  }
}

// ================================================================================================ 3 the race
console.log('\n— 3 · the race —')
const before = await Promise.all(all.map(coins))
const foundBefore = await Promise.all(all.map((p) => p.evaluate(() => window.__toasts.filter((t) => /Discovered|found /.test(t)).reduce((n, t) => n + Number(/\+(\d+) ◆/.exec(t)?.[1] ?? 0), 0))))
{
  const pts = course.points, n = pts.length, tw = course.tower
  // three paces: Ravi a checkpoint every 0.9 s, Asha every 1.5 s, Meera every 2.6 s — each set down ON each in turn
  const drive = async (p, every, upTo = n - 1) => { for (let k = 0; k < upTo; k++) { await put(p, pts[k][0], pts[k][1], every) } }
  const racing = [drive(B, 900), drive(A, 1500), drive(C, 2600, 3)]
  await sleep(4000)  // (4.0 s: Ravi 5, Asha 3 — her 4th due at 4.5 —, Meera 2 — her 3rd at 5.2; at 3.2 Asha's 3rd, due 3.0, slipped on a busy machine)
  const board = await C.evaluate(() => [...document.querySelectorAll('.oth-event-stand div')].map((d) => d.querySelector('u').textContent))
  check(board[0] === 'Ravi' && board[1] === 'Asha' && board[2] === 'You', `the standings on Meera's screen, 4 s in: ${board.join(', ')}`)
  const cB = await card(B)
  // (2026-12-22: on a slow machine he can be past the last checkpoint by now — the tower's foot is the same card's next line)
  check(/Checkpoint \d of \d+ · \d+ m|To the tower's foot · \d+ m/.test(cB?.line ?? ''), `Ravi's card: "${cB?.line}"`)
  await B.bringToFront(); await sleep(300)
  await B.screenshot({ path: `${out}/3a_racing.png` })
  await racing[0]
  // Ravi at the tower's foot (9 m from it), out of the car, to the ladder, F: up
  // (each its own spot by the tower's foot: the second's car set down on the first's, left parked there, bounced off it
  //  and could not be got out of — 2026-12-11)
  const climb = async (p, side = 0) => {
    await put(p, tw.x + 9, tw.z + side, 700)
    const line = (await card(p))?.line ?? ''
    await p.bringToFront()
    // (F again while the car still settles from being set down — "Stop the car to get out" — as a player presses it again)
    for (let k = 0; k < 8 && (await p.evaluate(() => !window.__oth.onFoot && !window.__oth.busy?.cut)); k++) { await p.evaluate(() => window.__oth.foot()); await sleep(1500) }
    await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 100 }).catch(async (e) => {
      console.log('   (could not get out:', JSON.stringify(await p.evaluate(() => { const o = window.__oth, c = o.car; return { onFoot: o.onFoot, hero: o.hero?.state, kmh: +(c.speedKmh ?? 0).toFixed(1), pos: [+c.pos.x.toFixed(1), +c.pos.y.toFixed(1), +c.pos.z.toFixed(1)], toasts: (window.__toasts ?? []).slice(-4), phase: o.events?.state?.phase, passenger: !!o.passenger } })), ')')
      throw e
    })
    await p.evaluate(() => { const o = window.__oth, e = o.events.state, l = o.world.places.find((q) => Math.abs(q.x - e.target.x) < 1 && Math.abs(q.z - e.target.z) < 1), z = 2.65 + 0.3 + 0.45 + 0.5; o.hero.appear(l.x + z * Math.sin(l.rot), l.z + z * Math.cos(l.rot), l.rot) })
    await sleep(600)
    await p.evaluate(() => window.__oth.foot())
    return line
  }
  const footLine = await climb(B)
  check(/Out of the car and up the ladder|To the tower's foot/.test(footLine), `at the tower's foot, Ravi's card: "${footLine}"`)
  await racing[1]
  await climb(A, 7) // (Asha on the ladder a few seconds behind him)
  await B.bringToFront()
  const upB = await B.waitForFunction(() => window.__oth.events.lastResult || [...document.querySelectorAll('.oth-event:not(.oth-solo) span')].some((s) => /You're up/.test(s.textContent)), { timeout: 40000, polling: 100 }).then(() => true, () => false)
  check(upB, 'Ravi is up the ladder: "You\'re up — waiting for the rest"')
  await racing[2]
}

// ================================================================================================ 4 the result
console.log('\n— 4 · the result —')
{
  await Promise.all(all.map((p) => p.waitForFunction(() => window.__oth.events.lastResult, { timeout: 45000, polling: 200 }).catch(() => {})))
  // (GTA's end, big on each screen — 2026-12-09: the winner's gold, a place, and who never got up the tower FAILED, red)
  const ends = await Promise.all(all.map(splashOf))
  check(/^Race won!/.test(ends[1]) && /^2nd place/.test(ends[0]) && /^Race failed!.*not up the tower/.test(ends[2]) && /fail/.test(ends[2]), `the end on each screen: ${ends.join(' / ')}`)
  const rows = await A.evaluate(() => window.__oth.events.lastResult)
  const placeOf = (i) => rows?.find((r) => r.sid === sids[i])
  check(placeOf(1)?.place === 1 && placeOf(0)?.place === 2 && placeOf(2)?.place === 3, `the order of arrival: ${rows?.filter((r) => r.place).map((r) => `${r.place} ${r.name}`).join(' · ')}`)
  // (the announcer: the winner's "you win", the others' "congratulations" — and a "hurry up" only to who was still out)
  const last = await Promise.all(all.map((p) => p.evaluate(() => window.__oth.audio().announcer.said.at(-1)?.line)))
  check(last[1] === 'you_win' && last[0] === 'congratulations' && last[2] === 'time_over', `said at the end: ${last.join(' / ')}`)
  check(placeOf(1)?.pay === 160 && placeOf(0)?.pay === 100 && placeOf(2)?.pay === 40, `the pay: ${rows?.map((r) => `${r.name} +${r.pay}`).join(', ')} ◆ (three took part: a share each, the first two a bonus)`)
  // (what else came into a purse on the way — a place found by the road, shared by the crew — is its own line's)
  const found = await Promise.all(all.map((p) => p.evaluate(() => window.__toasts.filter((t) => /Discovered|found /.test(t)).reduce((n, t) => n + Number(/\+(\d+) ◆/.exec(t)?.[1] ?? 0), 0))))
  const after = await Promise.all(all.map(coins)), got = after.map((c, i) => c - before[i] - (found[i] - foundBefore[i]))
  check(got[1] === 160 && got[0] === 100 && got[2] === 40, `in their purses: Ravi +${got[1]}, Asha +${got[0]}, Meera +${got[2]} ◆${found.some((f, i) => f !== foundBefore[i]) ? ` (and ${found[0] - foundBefore[0]} ◆ each for a place found by the road)` : ''}`)
  const same = (await Promise.all(all.map((p) => p.evaluate(() => JSON.stringify(window.__oth.events.lastResult))))).every((r, _, a) => r === a[0])
  check(same, 'the same result on every screen')
  await C.bringToFront(); await sleep(300)
  // (the card comes after GTA's big end — 3.2 s on, since 2026-12-09)
  await C.waitForFunction(() => document.querySelector('.oth-event-result')?.classList.contains('on'), { timeout: 6000, polling: 100 }).catch(() => {})
  const res = await C.evaluate(() => { const r = document.querySelector('.oth-event-result'); return r?.classList.contains('on') ? [...r.querySelectorAll('div')].map((d) => d.textContent).join(' | ') : '' })
  check(/1Ravi.*\+160/.test(res) && /2Asha.*\+100/.test(res), `the card on Meera's screen: ${res}`)
  await C.screenshot({ path: `${out}/4a_result.png` })
  check(await noEvent(A, 20000), 'ten seconds on, the card goes: nothing running')
  // (the climbers back down the ladder, beside their cars, and in — F each time; a note or the tower's own survey
  //  may be up first: F again, as a player would)
  for (const p of [A, B]) {
    await p.bringToFront()
    for (let i = 0; i < 40 && (await p.evaluate(() => !!window.__oth.climb || window.__oth.camHeld)); i++) {
      if (await p.evaluate(() => !window.__oth.camHeld && window.__oth.climb?.atTop)) await p.evaluate(() => window.__oth.foot())
      await sleep(1000)
    }
    for (let i = 0; i < 6 && (await p.evaluate(() => window.__oth.onFoot)); i++) {
      await p.waitForFunction(() => window.__oth.hero.state === 'move' && !window.__oth.busy.cut, { timeout: 15000, polling: 200 }).catch(() => {})
      await p.evaluate(() => { const o = window.__oth, c = o.car, h = c.sim.heading; o.hero.appear(c.pos.x - Math.cos(h) * 2.2, c.pos.z + Math.sin(h) * 2.2, h) })
      await sleep(600)
      await p.evaluate(() => window.__oth.foot())
      await p.waitForFunction(() => !window.__oth.onFoot, { timeout: 12000, polling: 200 }).catch(() => {})
    }
  }
  // (in, the door shut, the getting-in over: the controls are theirs again)
  for (const p of [A, B]) await p.waitForFunction(() => !window.__oth.onFoot && !window.__oth.busy.cut, { timeout: 20000, polling: 200 }).catch(() => {})
  await sleep(500)
  const back = await Promise.all([A, B].map((p) => p.evaluate(() => ({ onFoot: window.__oth.onFoot, climb: window.__oth.climb?.phase ?? null, cam: window.__oth.camHeld, note: window.__oth.survey.noteOpen }))))
  check(back.every((q) => !q.onFoot && !q.climb), `the climbers are down and back in their cars${back.every((q) => !q.onFoot && !q.climb) ? '' : ` — ${JSON.stringify(back)}`}`)
  // WHAT IT EARNED (docs/events/REWARDS.md — kept with the account): the winner the titles Ranger and Trail Runner,
  // the others Ranger; said on their screens; in the server's own record
  check(await sawToast(B, /Earned: the title Ranger, the title Trail Runner — GARAGE › RANGER/, 8000), 'Ravi is told: "Earned: the title Ranger, the title Trail Runner"')
  check(await sawToast(C, /Earned: the title Ranger — GARAGE › RANGER/, 4000), 'Meera: "Earned: the title Ranger"')
  const feats = await api('GET', '/v1/me/rewards', undefined, ravi.token)
  check(feats.played === 1 && feats.wins === 1 && feats.won[0] === 1 && feats.unlocked.join() === 'ranger,runner', `the server's record of Ravi: ${JSON.stringify(feats)}`)
  // he wears it — from the pause menu's GARAGE › RANGER: on his name tag on the others' screens, and in ONLINE
  await B.bringToFront()
  // (Esc: whatever is up first — a survey note from the tower — is put away; again, and the pause menu is up)
  let menuUp = false
  for (let i = 0; i < 4 && !menuUp; i++) {
    await B.keyboard.press('Escape')
    menuUp = await B.waitForSelector('.oh-item', { timeout: 2500 }).then(() => true, () => false)
  }
  if (!menuUp) console.log('   (no pause menu)', JSON.stringify(await B.evaluate(() => ({ note: window.__oth.survey.noteOpen, busy: window.__oth.busy, map: window.__oth.mapOpen, cam: window.__oth.camHeld, front: !!document.querySelector('.oh-front'), quest: document.querySelector('.oth-quest')?.classList.contains('on') }))))
  await sleep(400)
  // (2026-12-12 — docs/PLAN_hank.md: the pause menu has no GARAGE; his titles and paints in a garage, by its circle)
  check(await B.evaluate(() => !document.querySelector('.oh-front .oh-item') || !![...document.querySelectorAll('.oh-front .oh-item')].every((e) => !/garage/i.test(e.textContent))), 'the pause menu has no GARAGE')
  await B.keyboard.press('Escape'); await sleep(600)
  check(await B.evaluate(() => window.__oth.hank.intoGarage()), 'into a garage')
  await B.waitForFunction(() => window.__oth.garage?.ui, { timeout: 30000, polling: 200 }).catch(() => {})
  await sleep(1500)
  // (the garage as rebuilt 2026-12-03/04 — ui/Garage.ts: its tabs VEHICLE … RANGER clicked, its rows .gx-row; E on
  //  VEHICLE steps the cars now, not the tabs)
  const tab = (name) => B.evaluate((name) => { const t = [...document.querySelectorAll('.gx-tab')].find((e) => e.textContent === name); t?.click(); return !!t }, name)
  await B.waitForSelector('.gx-tab', { timeout: 15000 }).catch(() => {})
  await tab('Ranger')
  await sleep(1500)
  const titles = await B.$$eval('.gx-row', (es) => es.map((e) => e.textContent))
  check(titles.some((r) => /Trail RunnerYours/.test(r)) && titles.some((r) => /Summit HandLocked/.test(r)), `GARAGE › RANGER: ${titles.join(' · ')}`)
  await B.screenshot({ path: `${out}/4b_garage_ranger.png` })
  await B.evaluate(() => [...document.querySelectorAll('.gx-row')].find((e) => /^Trail Runner/.test(e.textContent))?.click()); await sleep(1200)
  check((await B.$$eval('.gx-row', (es) => es.map((e) => e.textContent))).some((r) => /Trail RunnerWorn/.test(r)), 'Trail Runner picked: worn')
  // (the paints: the events' four are there, locked — his three more events away)
  await tab('Paint'); await sleep(600)
  const locked = await B.$$eval('.gx-swatch.locked', (es) => es.length)
  check(locked === 4, `GARAGE › PAINT: ${locked} event paints, locked`)
  await B.screenshot({ path: `${out}/4c_garage_paint.png` })
  await B.keyboard.press('Escape')
  await B.waitForFunction(() => !window.__oth.garage, { timeout: 30000, polling: 200 }).catch(() => {})
  await sleep(2500)
  await put(A, course.tower.x + 30, course.tower.z + 6, 300); await put(B, course.tower.x + 22, course.tower.z + 6, 1500)
  const tag = await A.evaluate(() => { const a = [...window.__oth.coop.remotes.avatars.values()].find((q) => q.r.name === 'Ravi'); return { title: a?.r.title, shown: a?.tag.firstElementChild?.textContent } })
  check(tag.title === 'runner' && tag.shown === 'Trail Runner', `on Asha's screen his name tag says "${tag.shown}"`)
  const on = await A.evaluate(() => window.__oth.online().players.find((p) => p.name === 'Ravi')?.title)
  check(on === 'Trail Runner', `and her ONLINE lists him as Ravi · ${on}`)
  await A.bringToFront(); await sleep(400)
  await A.screenshot({ path: `${out}/4d_title_tag.png` })
  check((await api('GET', '/v1/me/rewards', undefined, ravi.token)).title === 'runner', 'kept with his account')
}

// ================================================================================================ 5 one alone
console.log('\n— 5 · one alone is cancelled —')
{
  check((await call(A, 'king')) === 'called', 'Asha calls king of the hill')
  await sleep(1000)
  const e = await ev(A), k = EV.courses.king[e.course]
  await put(A, k.start[0], k.start[1] - 5)
  await sleep(2500)
  check((await ev(A)).entrants.length === 1, `only Asha comes to ${k.name}'s ring`)
  const t0 = Date.now()
  // (2026-12-22: the call is the minute PLUS THE DRIVE to a far start — events.rs call_more: waited for the clock it shows)
  const [cm, cs] = ((await card(A))?.clock ?? '1:00').split(':').map(Number)
  check(await noEvent(A, (cm * 60 + cs + 12) * 1000), `off when the call's clock (${cm}:${String(cs).padStart(2, '0')}) ends (${((Date.now() - t0) / 1000).toFixed(0)} s on)`)
  check(await sawToast(A, /Not enough players came — the event is off/), 'said so: "Not enough players came — the event is off"')
  // (the others' cards go with the same tick's word — given 3 s, as a screen a frame behind would be; and if not, what it says)
  const gone = await B.waitForFunction(() => !document.querySelector('.oth-event:not(.oth-solo)')?.classList.contains('on'), { timeout: 3000, polling: 100 }).then(() => true, () => false)
  if (!gone) console.log('   (Ravi\'s card still:', JSON.stringify(await card(B)), JSON.stringify(await ev(B)), ')')
  check(gone, 'the card gone from the others\' screens too')
}

// ================================================================================================ 6 hide & seek
console.log('\n— 6 · hide & seek —')
{
  check((await call(A, 'hide')) === 'called', 'Asha calls hide & seek')
  await sleep(1000)
  const e = await ev(A), g = EV.courses.hide[e.course], [sx, sz] = g.start
  await put(A, sx, sz - 5); await put(B, sx + 6, sz); await put(C, sx - 6, sz)
  check(await phase(A, 'run', 20000), `all three in ${g.name}'s ring: it starts`)
  await sleep(600)
  const st = await ev(A), hi = sids.indexOf(st.hider), H = all[hi], seekers = all.filter((_, i) => i !== hi), S0 = seekers[0]
  console.log('   (the start: entrants', JSON.stringify(st.entrants), 'hider', st.hider, 'sids', JSON.stringify(sids), 'where', JSON.stringify(await Promise.all(all.map((q) => q.evaluate((sx, sz) => { const o = window.__oth, c = o.car.pos; return { sid: o.coop.session.me.sid, off: +Math.hypot(c.x - sx, c.z - sz).toFixed(1), seen: o.events?.state?.entrants } }, sx, sz)))), ')')
  check(hi >= 0, `${NAMES[hi]} hides`)
  check(/Hide! They come in/.test((await card(H))?.line ?? ''), `the hider's card: "${(await card(H))?.line}"`)
  check(new RegExp(`${NAMES[hi]} is hiding · you go in`).test((await card(S0))?.line ?? ''), `a seeker's: "${(await card(S0))?.line}"`)
  check((await Promise.all(seekers.map((p) => p.evaluate(() => window.__oth.car.held)))).every(Boolean) && !(await H.evaluate(() => window.__oth.car.held)), 'the seekers\' cars held through the head start; the hider\'s free')
  // the hider 200 m off: gone from the seekers' maps, their name not shown
  await put(H, sx + 200, sz + 40, 1500)
  const seen = await S0.evaluate((name) => { const o = window.__oth, a = [...o.coop.remotes.avatars.values()].find((q) => q.r.name === name); return { onMap: o.coop.remotes.list.some((q) => q.name === name), tag: a ? a.tag.style.display !== 'none' : null, hide: o.coop.remotes.hide } }, NAMES[hi])
  check(!seen.onMap && seen.tag === false && seen.hide === st.hider, `off the seekers' map and minimap, the name tag gone (${JSON.stringify(seen)})`)
  const others = await H.evaluate(() => window.__oth.coop.remotes.list.length)
  check(others === 2, 'the hider still sees both seekers on the map')
  // a seeker beside the hider before the head start is over: no tag
  await S0.evaluate(() => { window.__oth.car.held = false })
  await put(S0, sx + 204, sz + 40, 1500)
  check((await ev(A)).phase === 'run', 'a seeker beside the hider during the head start: no tag')
  await put(S0, sx, sz, 300)
  // the head start over: the seeker comes within 8 m — found
  await S0.waitForFunction(() => { const c = document.querySelector('.oth-event:not(.oth-solo) span'); return c && /Find /.test(c.textContent) }, { timeout: 60000, polling: 250 }).catch(() => {})
  check(/Find /.test((await card(S0))?.line ?? ''), `the head start over, a seeker's card: "${(await card(S0))?.line}"`)
  await put(S0, sx + 204, sz + 40, 300)
  await S0.waitForFunction(() => window.__oth.events.lastResult, { timeout: 8000, polling: 100 }).catch(() => {})
  const rows = await S0.evaluate(() => window.__oth.events.lastResult)
  const s0 = sids[all.indexOf(S0)]
  const hiderPage = all[sids.indexOf(st.hider)]
  const e0 = await splashOf(S0), eh = hiderPage ? await splashOf(hiderPage) : ''
  check(/^Found them!/.test(e0) && /^Found!/.test(eh) && /fail/.test(eh), `the end: the seeker "${e0}", the hider "${eh}"`)
  check(rows?.find((r) => r.sid === s0)?.place === 1 && rows?.find((r) => r.sid === st.hider)?.place === 2, `found: ${rows?.filter((r) => r.place).map((r) => `${r.place} ${r.name} +${r.pay} ◆`).join(' · ')}`)
  await sleep(800)
  check((await S0.evaluate(() => window.__oth.coop.remotes.hide)) === 0 && (await S0.evaluate((name) => window.__oth.coop.remotes.list.some((q) => q.name === name), NAMES[hi])), 'over: the hider is back on the map')
  await noEvent(A, 20000)
}

// ================================================================================================ 7 leaving mid-event
console.log('\n— 7 · a player who leaves mid-event drops out —')
{
  await C.browser().close() // (Meera goes home: two left)
  await sleep(2500)
  const said7 = await call(A, 'king')
  if (said7 !== 'called') console.log('   (the call refused:', said7, JSON.stringify(await ev(A)), ')')
  check(said7 === 'called', 'Asha calls king of the hill, two in the room')
  await sleep(1000)
  const e = await ev(A), k = EV.courses.king[e.course]
  await put(A, k.start[0], k.start[1] - 5); await put(B, k.start[0] + 6, k.start[1])
  check(await phase(A, 'run', 20000), 'both in: it runs')
  await put(A, k.top[0], k.top[1], 400); await put(B, k.top[0] + 4, k.top[1], 2600)
  const contested = await A.evaluate(() => { const o = window.__oth.events; return o.state && document.querySelector('.oth-event:not(.oth-solo) span').textContent })
  const s1 = await A.evaluate((sid) => { const r = [...document.querySelectorAll('.oth-event-stand div')]; return r.map((d) => d.textContent).join(' | ') }, sids[0])
  check(/you 0 s/.test(contested ?? ''), `both on the top: nobody is king ("${contested}" · ${s1})`)
  await B.browser().close()
  await sleep(4500)
  const eA = await ev(A)
  check(eA?.phase === 'run' && eA.entrants.length === 1, 'Ravi leaves the room: out of it — the event goes on with Asha')
  const line = (await card(A))?.line ?? ''
  check(/you [2-9] s/.test(line), `alone on the top, her time runs: "${line}"`)
  const board = await A.evaluate(() => [...document.querySelectorAll('.oth-event-stand div')].map((d) => d.textContent).join(' | '))
  check(/Ravi\s*left/.test(board), `the standings: ${board}`)
  await A.bringToFront(); await sleep(300)
  await A.screenshot({ path: `${out}/7a_king_alone.png` })
}

// ================================================================================================ 8 a public room's own
console.log('\n— 8 · a public room calls its own —')
{
  const [pia, quinn, rey] = [await mk('Pia'), await mk('Quinn'), await mk('Rey')]
  let room = ''
  for (const a of [pia, quinn, rey]) room = (await api('POST', '/v1/sessions/public', {}, a.token)).id
  const P = await direct(await launch(), pia, room, 'Pia')
  const Q = await direct(await launch(), quinn, room, 'Quinn')
  // (Rey has SETTINGS › CO-OP › EVENTS off)
  const R = await direct(await launch(), rey, room, 'Rey', { events: false })
  for (const p of [P, Q, R]) await up(p)
  await sleep(3000)
  check(/public/.test(await call(P, 'race')), 'nobody calls one by hand in a public session')
  check(!(await ev(P)), 'none on yet (the first comes 2 minutes after the second player)')
  // (whoever runs the server: the room's next event due in 2 s — a race: since 2026-12-12 the room's own pick is any
  //  kind at random, a drop race too, which has no ring to drive into)
  const r = await fetch(`http://127.0.0.1:${SPORT}/v1/admin/event`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ADMIN}` }, body: JSON.stringify({ world: room, in: 2, kind: 'race' }) })
  check(r.ok, 'brought forward by the server\'s admin')
  check(await phase(P, 'call', 10000), 'the room calls one by itself')
  const e = await ev(P), c = await card(Q)
  check(!!c && /Drive into the ring to join/.test(c.line), `Quinn's card: "${c?.title}" / "${c?.line}"`)
  const off = await R.evaluate(() => ({ card: document.querySelector('.oth-event:not(.oth-solo)')?.classList.contains('on') ?? false, mark: document.querySelector('.oth-event-mark:not(.oth-solo)')?.classList.contains('on') ?? false, toasts: window.__toasts.filter((t) => /ring to join/.test(t)).length }))
  check(!off.card && !off.mark && off.toasts === 0, 'Rey, events off: no card, no mark, no line')
  // Rey drives into the ring all the same: never entered
  const st = EV.courses[e.kind][e.course].start
  await put(R, st[0], st[1]); await put(P, st[0] + 5, st[1])
  await sleep(2500)
  const e2 = await ev(P), rsid = await sidOf(R)
  check(e2.entrants.length === 1 && !e2.entrants.includes(rsid), 'Rey in the ring is not entered; Pia is')
  await Q.bringToFront(); await sleep(300)
  await Q.screenshot({ path: `${out}/8a_public_call.png` })
}

}
// ================================================================================================ 9 a convoy
console.log('\n— 9 · a convoy —')
{
  const [kai, lin, mo] = [await mk('Kai'), await mk('Lin'), await mk('Mo')]
  const W2 = await api('POST', '/v1/worlds', { name: 'Convoy', visibility: 'invite' }, kai.token)
  for (const a of [lin, mo]) await api('POST', '/v1/worlds/join', { code: W2.code }, a.token)
  const K = await direct(await launch(), kai, W2.id, 'Kai'), L = await direct(await launch(), lin, W2.id, 'Lin'), M = await direct(await launch(), mo, W2.id, 'Mo')
  for (const p of [K, L, M]) await up(p)
  await sleep(4000)
  // (each at the wheel: a convoy counts cars — one who came in on foot, as Lin's page did, is nobody's company and never
  //  arrives, the harness moving their parked car the while)
  for (const p of [K, L, M]) await p.evaluate(() => window.__oth.drive(true))
  await sleep(2500)
  const kinds = await K.evaluate(() => [...window.__oth.coop.remotes.avatars.values()].map((a) => [a.r.name, a.kind]))
  check(kinds.length === 2 && kinds.every((k) => k[1] !== 0), `all three at the wheel (as Kai sees the others: ${JSON.stringify(kinds)})`)
  const purse0 = await Promise.all([K, L, M].map(coins))
  check((await call(K, 'convoy')) === 'called', 'Kai, the host, calls a convoy')
  await sleep(1200)
  const e = await ev(K), cv = EV.courses.convoy[e?.course ?? 0]
  check(e?.kind === 'convoy' && e.phase === 'call', `called: to ${cv.name} — ${cv.road} m of road, ${cv.points.length} waypoints`)
  const c0 = await card(L)
  check(!!c0 && c0.title === `Convoy · ${cv.name}` && /Drive into the ring to join/.test(c0.line), `Lin's card: "${c0?.title}" / "${c0?.line}"`)
  const [sx, sz] = cv.start
  await put(K, sx, sz - 5); await put(L, sx + 5, sz + 2); await put(M, sx - 5, sz - 2)
  check(await phase(K, 'run', 20000), 'all three in the ring: it runs')
  // the way: the start, then the waypoints — a point every 12 m along it, a step each 0.4 s (30 m/s: the server takes a
  //  jump of more than 90 m/s · dt + 5 m as one no car could make, and holds the last pose — at 25 m a step it held
  //  Lin's past a waypoint's ring now and then, and Lin never 'arrived')
  const way = [cv.start, ...cv.points], cum = [0]
  for (let i = 1; i < way.length; i++) cum.push(cum[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]))
  const at = (d) => { d = Math.max(0, Math.min(cum[cum.length - 1], d)); let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const t = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]); return [way[i - 1][0] + (way[i][0] - way[i - 1][0]) * t, way[i - 1][1] + (way[i][1] - way[i - 1][1]) * t] }
  const len = cum[cum.length - 1], STEP = 12, LAG = 30 // (Mo sets off 30 steps — 12 s, 360 m — behind)
  let mid = null
  for (let s = 0; s * STEP <= len + LAG * STEP; s++) {
    const d = s * STEP
    // (each in a lane of its own, 5 m apart across the way: at the start all three stood on one spot — three cars set down
    //  inside each other, a crash that threw Lin out of the car, on foot from then on)
    const side = (q, dd, o) => { const a = at(dd - 4), b = at(dd + 4), dx = b[0] - a[0], dz = b[1] - a[1], n = Math.hypot(dx, dz) || 1; return [q[0] - (dz / n) * o, q[1] + (dx / n) * o] }
    const k = side(at(d), d, 0), l = side(at(d - 10), d - 10, 5), m = side(at(d - LAG * STEP), d - LAG * STEP, -5)
    await Promise.all([K.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), k[0], k[1]), L.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), l[0], l[1]), M.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), m[0], m[1])])
    await sleep(400)
    // (halfway: what each card says)
    if (!mid && d > len / 2) mid = { k: (await card(K))?.line ?? '', m: (await card(M))?.line ?? '', board: await K.evaluate(() => [...document.querySelectorAll('.oth-event-stand div')].map((x) => x.textContent).join(' | ')), target: (await ev(K))?.target }
  }
  check(/with the convoy/.test(mid?.k ?? ''), `halfway, Kai beside Lin: "${mid?.k}"`)
  check(/alone — close up/.test(mid?.m ?? ''), `Mo, a way behind: "${mid?.m}"`)
  check(/Waypoint \d+|To /.test(mid?.target?.label ?? '') && mid?.target?.r === EV.kinds.convoy.waypointRadius, `the ring on the next waypoint (${mid?.target?.label}, ${mid?.target?.r} m)`)
  console.log(`  the standings then: ${mid?.board}`)
  await K.bringToFront(); await sleep(300)
  await K.screenshot({ path: `${out}/9a_convoy.png` })
  const left = await K.evaluate(() => window.__oth.events['stand'])
  console.log('   (Mo at the end: his own', JSON.stringify(await M.evaluate(() => { const c = window.__oth.car; return { p: [+c.pos.x.toFixed(1), +c.pos.z.toFixed(1)], kmh: +(c.speedKmh ?? 0).toFixed(0), foot: window.__oth.onFoot, target: window.__oth.events.state?.target } })), '— on Kai\'s screen', JSON.stringify(await K.evaluate(() => window.__oth.coop.remotes.list.filter((r) => r.name === 'Mo').map((r) => [+r.x.toFixed(1), +r.z.toFixed(1)]))), ')')
  console.log(`  as the last one comes in (state 1: there): ${JSON.stringify(left)}`)
  await K.waitForFunction(() => window.__oth.events.lastResult, { timeout: 60000, polling: 200 }).catch(() => {})
  const rows = await K.evaluate(() => window.__oth.events.lastResult)
  const sk = await sidOf(K), sl = await sidOf(L), sm = await sidOf(M)
  console.log(`  the end on each screen: ${(await Promise.all([K, L, M].map(splashOf))).join(' / ')}`)
  const of = (sid) => rows?.find((r) => r.sid === sid)
  console.log(`  the result: ${rows?.map((r) => `${r.place || '–'} ${r.name} ${Math.round(r.score)} s +${r.pay} ◆`).join(' · ')}`)
  // (Kai and Lin together all the way: the same seconds together, and the last jump takes both through the last
  //  waypoint in one tick — then the server keeps the order they joined in: either may be first)
  const [a1, a2] = of(sk)?.place === 1 ? [sk, sl] : [sl, sk]
  check(of(a1)?.place === 1 && of(a2)?.place === 2 && of(sm)?.place === 3 && (a1 === sk || Math.round(of(sk).score) === Math.round(of(sl).score)), 'Kai and Lin first and second (the most time together — Kai in first, or a tie), Mo third')
  const w = EV.kinds.convoy.wholePay, P = EV.rules.pay
  check(of(a1)?.pay === P.part + P.places[0] + w && of(a2)?.pay === P.part + P.places[1] + w && of(sm)?.pay === P.part + w, `all in within 20 s of each other — the convoy WHOLE: each ${w} ◆ more (${[sk, sl, sm].map((s) => of(s)?.pay).join(' / ')})`)
  await sleep(1500)
  const purse1 = await Promise.all([K, L, M].map(coins))
  // (their purses also took the ◆ for the places found on the way: at least the pay, then)
  check(purse1.every((c, i) => c - purse0[i] >= (of([sk, sl, sm][i])?.pay ?? Infinity)), `into their purses (${purse1.map((c, i) => `+${c - purse0[i]}`).join(' ')} — the places found on the way too)`)
  const res = await M.evaluate(() => [...document.querySelectorAll('.oth-event-result div')].map((d) => d.textContent).join(' | '))
  check(/s together/.test(res), `the result card: ${res}`)
  await M.bringToFront(); await sleep(300)
  await M.screenshot({ path: `${out}/9b_convoy_result.png` })
}

for (const b of browsers) await b.close().catch(() => {})
await stopServer()
fs.rmSync(tmp, { recursive: true, force: true })
console.log(errs.length ? `\n${errs.length} page errors:\n${errs.slice(0, 12).join('\n')}` : '\nno page errors')
console.log(ok ? 'the events: all good' : 'the events: FAILED')
process.exit(ok ? 0 : 1)
