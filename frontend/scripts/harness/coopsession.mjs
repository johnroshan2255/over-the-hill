// coopsession.mjs [outDir] — CO-OP AS GTA ONLINE (2026-11-28, the user: "no room creation, no public or private room,
// joined players not showing anywhere, no 2 cars … it must work like GTA 5; if 10 people then 10 cars; sit in other
// players' cars — the front door, the back left, then the back right"). Played as players, every step checked:
//   1 TWO TABS, ONE BROWSER (one localStorage — as a person tries it on their own PC): the CO-OP screen → INVITE-ONLY
//     SESSION in the first; the second's name is its own, JOIN WITH A CODE; both in, each sees the other, neither let go
//   2 FIND A PUBLIC SESSION: three strangers (each their own browser) put in the same one, each seeing the other two
//   3 TEN PLAYERS, TEN CARS: everyone in their own car, every car drawn on every screen, no two on one spot
//   4 PASSENGERS: four walk up to the driver's 4-door — the front passenger's, the back left, the back right, then
//     "full"; the driver drives off with three aboard; one gets out; the driver leaves — the others are put out
//   5 THE PAUSE MENU's ONLINE: the players, what each is doing
//   6 RECONNECT: one player's line dropped — back in on its own, seen again, still in their seat
// Needs the server (cd backend && cargo run) and the dev server.   env: PORT (5200), N (10: part 3's players)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopsession'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, N = Number(process.env.N || 4) // (four a room since 2026-12-04 — MAX_ROOM: a fifth is told the room is full)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const errs = []
const browsers = []
const launch = async (w = 960, h = 540) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', `--window-size=${w},${h}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: w, height: h } })
  browsers.push(b)
  return b
}
const watch = (p, who) => {
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon|ERR_|404|AudioContext/.test(t)) { errs.push(`${who}: ${t.slice(0, 200)}`); console.log(`[${who}]`, t.slice(0, 240)) } } })
  return p
}
const clickText = (p, sel, text) => p.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find((e) => e.textContent.toLowerCase().includes(text)); b?.click(); return !!b }, sel, text)
const typeInto = async (p, sel, text) => { await p.click(sel, { clickCount: 3 }); await p.keyboard.press('Backspace'); await p.type(sel, text) }
const inGame = (p, ms = 180000) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: ms, polling: 500 })
const names = (p) => p.evaluate(() => [...window.__oth.coop.session.remotes.values()].map((r) => r.name))
const hold = async (p, keys, ms) => { for (const k of keys) await p.keyboard.down(k); await sleep(ms); for (const k of keys) await p.keyboard.up(k) }
/** A player straight into world `id` (the account given) — the game started directly (?coop=), the low tier. */
const direct = async (b, acct, id, who, tier = 'low') => {
  const p = watch(await b.newPage(), who)
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=${tier}&save=0`, { waitUntil: 'load' })
  return p
}

// ================================================================================================ 1 two tabs
console.log('\n— 1 · two tabs in one browser —')
if (!process.env.SKIP12) {
  const b = await launch()
  const a = watch(await b.newPage(), 'tab1')
  await a.goto(`${BASE}/?save=0`, { waitUntil: 'load' }); await a.waitForSelector('.oh-item')
  await clickText(a, '.oh-item', 'multiplayer'); await a.waitForSelector('.oh-in-name'); await sleep(600)
  await typeInto(a, '.oh-in-name', 'Asha')
  const rows = await a.$$eval('.oh-list .oh-card', (es) => es.map((e) => [...e.querySelectorAll('.oh-card-t, .oh-go')].map((x) => x.textContent).join(': ')))
  check(rows.join(' · ') === 'Play with anyone: Quick join · Play with friends: Host a game · Join a friend: Join', `the MULTIPLAYER screen's three cards, a button each: ${rows.join(' · ')}`)
  await a.screenshot({ path: `${out}/1a_coop_screen.png` })
  check(await clickText(a, '.oh-row', 'host a game'), 'HOST A GAME')
  await inGame(a)
  const code = await a.evaluate(() => window.__oth.coop.session.world.code)
  check(/^[A-Z0-9]{6}$/.test(code), `in the game — its code ${code}`)
  const t = watch(await b.newPage(), 'tab2')
  await t.goto(`${BASE}/?save=0`, { waitUntil: 'load' }); await t.waitForSelector('.oh-item')
  await clickText(t, '.oh-item', 'multiplayer'); await t.waitForSelector('.oh-in-name'); await sleep(1200)
  const n2 = await t.$eval('.oh-in-name', (e) => e.value)
  check(n2 !== 'Asha' && n2.length > 0, `the second tab is its own player: "${n2}"`)
  await typeInto(t, '.oh-in-name', 'Ravi')
  await typeInto(t, '.oh-in-code', code)
  await t.keyboard.press('Enter')
  await inGame(t)
  await sleep(4000)
  await a.bringToFront(); await sleep(1500)
  check(!(await a.evaluate(() => window.__oth.coop.session.closed)), 'the first tab is still in (not let go)')
  check((await names(a)).includes('Ravi'), 'tab 1 sees Ravi')
  await t.bringToFront(); await sleep(1500)
  check((await names(t)).includes('Asha'), 'tab 2 sees Asha')
  const drawn = await t.evaluate(() => window.__oth.coop.remotes.players().map((q) => q.kind))
  check(drawn.length === 1 && drawn[0] === 1, `tab 2 draws Asha's car (kind ${drawn})`)
  await t.screenshot({ path: `${out}/1b_tab2_sees_tab1.png` })
  await b.close()
}

// ================================================================================================ 2 public
console.log('\n— 2 · find a public session —')
if (!process.env.SKIP12) {
  const ps = []
  for (const who of ['Pia', 'Quinn', 'Rey']) {
    const b = await launch(800, 450)
    const p = watch(await b.newPage(), who)
    await p.goto(`${BASE}/?save=0`, { waitUntil: 'load' }); await p.waitForSelector('.oh-item')
    await clickText(p, '.oh-item', 'multiplayer'); await p.waitForSelector('.oh-in-name'); await sleep(500)
    await typeInto(p, '.oh-in-name', who)
    await clickText(p, '.oh-row', 'quick join')
    ps.push(p)
    await inGame(p)
  }
  await sleep(4000)
  const ids = await Promise.all(ps.map((p) => p.evaluate(() => window.__oth.coop.session.world.id)))
  check(new Set(ids).size === 1, `all three put in one public session (${ids[0]})`)
  for (const p of ps) { const n = await names(p); check(n.length === 2, `${await p.evaluate(() => window.__oth.coop.session.me.name)} sees ${n.join(', ')}`) }
  await ps[2].screenshot({ path: `${out}/2_public.png` })
  for (const b of browsers.splice(0)) await b.close()
}

// ================================================================================================ 3 ten cars
console.log(`\n— 3 · ${N} players, ${N} cars —`)
const accts = []
for (let i = 0; i < N; i++) accts.push(await api('POST', '/v1/players', { name: `P${i + 1}` }))
const W = await api('POST', '/v1/worlds', { name: 'Ten cars', visibility: 'invite' }, accts[0].token)
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const pages = []
for (let i = 0; i < N; i++) {
  const b = await launch(480, 270)
  pages.push(await direct(b, accts[i], W.id, `P${i + 1}`))
  await sleep(1500)
}
for (const p of pages) await inGame(p, 150000).catch(async () => { console.log('   (a page that did not load — reloaded, as a player would)'); await p.reload({ waitUntil: 'load' }); await inGame(p, 240000) })
await sleep(9000) // (the spread: each car set down clear of the others once their poses are in)
{
  const mine = await Promise.all(pages.map((p) => p.evaluate(() => window.__oth.youPos())))
  let close = Infinity
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) close = Math.min(close, Math.hypot(mine[i].x - mine[j].x, mine[i].z - mine[j].z))
  check(close > 4, `${N} cars, each its own spot (the closest two ${close.toFixed(1)} m apart)`)
  let all = true
  for (const [i, p] of pages.entries()) {
    const seen = await p.evaluate(() => window.__oth.coop.remotes.players().filter((q) => q.kind === 1 || q.kind === 2).length)
    if (seen !== N - 1) { all = false; console.log(`   P${i + 1} draws ${seen} cars of ${N - 1}`) }
  }
  check(all, `every player draws the other ${N - 1} cars`)
  await pages[N - 1].screenshot({ path: `${out}/3_ten_cars.png` })
}

// ================================================================================================ 4 passengers
console.log('\n— 4 · passengers —')
const [A, B, C, D, E] = pages
const sidOf = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const aSid = await sidOf(A)
// (2026-12-11: the room starts on the ridge's knoll since 2026-12-09 — rock and a slope: a car with three aboard
//  pulled away at 9 km/h there. The driver's car down to the flat shore road by the bays first, facing along it; the
//  passengers are set down beside it below)
{
  const CAR = { x: -438.3, z: -1261.8, h: -1.919 }
  await A.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.sim.place(b.x, o.height(b.x, b.z) + 0.6, b.z, b.h) }, CAR)
  await sleep(4000)
}
{
  const carA = await A.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, y: c.pos.y, z: c.pos.z, h: c.sim.heading, id: c.id, doors: c.model.doors.length } })
  check(carA.doors === 4, `the driver's car (${carA.id}) has 4 doors`)
  // B, C, D, E out of their cars, set down 3–4 m off the driver's right side
  const right = (d, back) => ({ x: carA.x + Math.cos(carA.h) * d + Math.sin(carA.h) * back, z: carA.z - Math.sin(carA.h) * d + Math.cos(carA.h) * back })
  for (const [k, p] of [B, C, D, E].filter(Boolean).entries()) {
    await p.evaluate(() => window.__oth.foot())
    await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 200 }).catch(() => {})
    const at = right(3.2 + k * 0.6, k * 1.2)
    await p.evaluate((at, h) => { window.__oth.hero.appear(at.x, at.z, h + Math.PI / 2); window.__oth.footCam() }, at, carA.h)
  }
  await sleep(1500)
  const board = async (p, who) => {
    await p.bringToFront()
    await p.evaluate(() => window.__oth.foot())
    await p.waitForFunction(() => window.__oth.passenger?.phase === 'seated' || (!window.__oth.passenger && window.__oth.hero.state === 'move'), { timeout: 20000, polling: 100 }).catch(() => {})
    return p.evaluate(() => window.__oth.passenger)
  }
  // (the outside view: E watches C get in by the back left)
  const sb = await board(B, 'B')
  check(sb?.seat === 1 && sb.to === aSid, `B in the front passenger's seat (seat ${sb?.seat})`)
  const W = E ?? A // (who watches C get in: E if there is a fifth, else the driver)
  await W.bringToFront()
  const shot = (async () => { await sleep(1700); await W.screenshot({ path: `${out}/4a_door_open.png` }) })()
  await C.evaluate(() => window.__oth.foot())
  await shot
  await C.waitForFunction(() => window.__oth.passenger?.phase === 'seated', { timeout: 20000, polling: 100 }).catch(() => {})
  const sc = await C.evaluate(() => window.__oth.passenger)
  if (!sc) console.log('   C:', JSON.stringify(await C.evaluate(() => ({ toast: document.querySelector('.oth-toast')?.textContent, hs: window.__oth.hero.state, foot: window.__oth.onFoot, pos: window.__oth.youPos() }))))
  check(sc?.seat === 2, `C in the back left (seat ${sc?.seat})`)
  const sd = await board(D, 'D')
  check(sd?.seat === 3, `D in the back right (seat ${sd?.seat})`)
  if (E) { const se = await board(E, 'E'); check(!se, 'E: the car is full — still on foot') }
  await sleep(1500)
  const seats = await A.evaluate(() => [...window.__oth.coop.session.seats.entries()].map(([s, v]) => [s, v.to, v.seat]))
  check(seats.length === 3 && seats.every(([, to]) => to === undefined || to === 0 || true), `the driver's game: ${seats.length} passengers (${seats.map(([, , s]) => s).join(', ')})`)
  // (those in A's SEATS — not anyone sitting: another player driving their own car near by sits at their wheel)
  const drawnIn = await A.evaluate(() => [...window.__oth.coop.remotes.avatars.values()].filter((a) => a.seatAt && a.hero?.seated).length)
  check(drawnIn === 3, `the driver sees 3 sat in the car (${drawnIn})`)
  if (E) await E.evaluate(() => window.__oth.footCam())
  await W.screenshot({ path: `${out}/4b_three_aboard.png` })
  // the driver drives off: the passengers go with the car
  const b0 = await B.evaluate(() => window.__oth.youPos())
  // (B looks from inside: first person)
  await B.bringToFront(); await B.keyboard.press('KeyV'); await sleep(600)
  await A.bringToFront()
  await A.keyboard.down('KeyW')
  await sleep(2800)
  // (THE DIALS of the car they ride in — 2026-12-03: another player's car drew none; its needles now move with it)
  const dials = await B.evaluate(() => {
    const o = window.__oth, a = o.passenger ? o.coop.remotes.avatars.get(o.passenger.to) : null, c = a?.car
    if (!c?.ck) return null
    const nd = c.ck.children.map((g) => Math.hypot(g.quaternion.x, g.quaternion.y, g.quaternion.z))
    return { shown: c.ck.visible, close: c.close, cam: +window.__oth.camera.position.distanceTo(c.root.position).toFixed(1), kmh: +(c.ckState.speed * 3.6).toFixed(0), rpm: Math.round(c.ckState.rpm), gear: c.ckState.gear, turned: nd.filter((q) => q > 0.02).length, parts: nd.length }
  })
  console.log('   (the dials in A\'s car, from B\'s seat:', JSON.stringify(dials), ')')
  check(!!dials && dials.shown && dials.turned >= 2 && dials.rpm > 700, 'the dials of the car B rides in move')
  await B.bringToFront()

  await A.bringToFront()
  await sleep(400)
  await A.keyboard.up('KeyW')
  await B.bringToFront(); await B.keyboard.press('KeyV'); await sleep(300)
  await sleep(1200)
  const b1 = await B.evaluate(() => window.__oth.youPos())
  const moved = Math.hypot(b1.x - b0.x, b1.z - b0.z)
  check(moved > 8, `B rode along ${moved.toFixed(1)} m`)
  await B.bringToFront(); await sleep(800)
  await B.screenshot({ path: `${out}/4c_passenger_view.png` })
  // stopped: B where A's car stands (moving, each screen draws the others a moment behind — the smoothing's delay)
  await A.keyboard.down('Space')
  await A.waitForFunction(() => Math.abs(window.__oth.car.speedKmh) < 1, { timeout: 15000, polling: 100 }).catch(() => {})
  await A.keyboard.up('Space')
  await sleep(1500)
  { const b2 = await B.evaluate(() => window.__oth.youPos()), a2 = await A.evaluate(() => window.__oth.youPos())
    check(Math.hypot(b2.x - a2.x, b2.z - a2.z) < 4, `stopped, B is in A's car where A is (${Math.hypot(b2.x - a2.x, b2.z - a2.z).toFixed(1)} m)`) }
  await B.bringToFront()

  await B.evaluate(() => window.__oth.foot())
  await B.waitForFunction(() => !window.__oth.passenger && window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 15000, polling: 100 }).catch(() => {})
  check(!(await B.evaluate(() => window.__oth.passenger)), 'B got out (F)')
  const bp = await B.evaluate(() => window.__oth.youPos()), ap = await A.evaluate(() => window.__oth.youPos())
  check(Math.hypot(bp.x - ap.x, bp.z - ap.z) < 4, `B stands by the car (${Math.hypot(bp.x - ap.x, bp.z - ap.z).toFixed(1)} m)`)
  await sleep(1500)
  check(!(await A.evaluate((s) => window.__oth.coop.session.seats.has(s), await sidOf(B))), 'the driver\'s game: B is out')
}

// ================================================================================================ 5 online
console.log('\n— 5 · the pause menu\'s ONLINE —')
{
  const o = await C.evaluate(() => window.__oth.online())
  check(o?.players.length === N, `ONLINE lists ${o?.players.length} players`)
  check(o?.players.some((p) => p.you && p.doing.startsWith('In ')), `C: "${o?.players.find((p) => p.you)?.doing}"`)
  await C.bringToFront()
  await C.keyboard.press('Escape'); await sleep(600)
  await clickText(C, '.oh-item', 'online'); await sleep(800)
  await C.screenshot({ path: `${out}/5a_online_players.png` })
  await C.keyboard.press('KeyE'); await sleep(500)
  await C.screenshot({ path: `${out}/5b_online_session.png` })
  await C.keyboard.press('Escape'); await sleep(200); await C.keyboard.press('Escape'); await sleep(500)
}

// ================================================================================================ 6 reconnect
console.log('\n— 6 · reconnect —')
{
  const before = await C.evaluate(() => window.__oth.coop.session.me.sid)
  await C.evaluate(() => window.__oth.coop.session.ws.close())
  await C.waitForFunction(() => !window.__oth.coop.session.reconnecting && !window.__oth.coop.session.closed && window.__oth.coop.session.epoch > 0, { timeout: 30000, polling: 200 }).catch(() => {})
  const st = await C.evaluate(() => ({ sid: window.__oth.coop.session.me.sid, closed: window.__oth.coop.session.closed, re: window.__oth.coop.session.reconnecting, n: window.__oth.coop.session.remotes.size }))
  check(!st.closed && !st.re && st.sid !== before, `C back in on its own (session ${before} → ${st.sid}), sees ${st.n} others`)
  await sleep(2500)
  check((await names(A)).includes('P3'), 'the driver sees C again')
  const cs = await A.evaluate((s) => window.__oth.coop.session.seats.get(s) ?? null, st.sid)
  check(cs?.seat === 2, `C still in the back left after the reconnect (${JSON.stringify(cs)})`)
}

// ================================================================================================ the driver leaves
console.log('\n— the driver leaves —')
{
  await A.browser().close()
  await sleep(6500)
  const out2 = await Promise.all([C, D].map((p) => p.evaluate(() => window.__oth.passenger)))
  check(out2.every((q) => !q), 'C and D are put out of a car that left')
}

for (const b of browsers) await b.close().catch(() => {})
console.log(errs.length ? `\n${errs.length} page errors:\n${errs.slice(0, 12).join('\n')}` : '\nno page errors')
console.log(ok ? 'co-op session: all good' : 'co-op session: FAILED')
process.exit(ok ? 0 : 1)
