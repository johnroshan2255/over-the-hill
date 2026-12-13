// coopgarage.mjs [outDir] — ANYONE IN ANY GARAGE in co-op (2026-12-04 — docs/GARAGE.md; the user: "in co-op if one user is
// using the garage the others can't — change that, all can use it. But when they come out make sure each user's car is
// placed correctly, no collision and overlapping of cars"): two players in one session —
//   1 Asha drives into Summit Repairs: in its garage. Ravi sees its door open, its circle not red, and her car (in the
//     bay) not drawn, not solid
//   2 Ravi drives into the same circle: in too — both in one garage
//   3 both come out at the same moment: each car on the apron, clear of the other's (on both screens), neither moved by
//     the other — no overlap
//   4 Asha's car left parked on the apron's first spot: Ravi in and out again — set down clear of it
//   5 Ravi's pause menu: no GARAGE (2026-12-12 — docs/PLAN_hank.md: a car is mended at a garage or by Hank)
//   6 Ravi's tab closed while he's in it: Asha's copy says he's in none
// Needs the server (cd backend && cargo run) and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopgarage'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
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
const errs = [], browsers = []
const launch = async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  return b
}
const direct = async (acct, id, who) => {
  const p = await (await launch()).newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  await p.evaluate(() => { window.__oth.journal.coins = 5000 })
  return p
}
/** set down on shop `name`'s apron, facing its door, 17.5 m out — then W till the garage takes it (or `ms` passes) */
const driveIn = async (p, name, ms = 9000) => {
  await p.evaluate((name) => {
    const o = window.__oth, s = o.shops.list.find((q) => q.l.name === name), c = o.car, at = o.shops.local(s, 0, 0, 17.5)
    c.physics.follow(at.x, at.z); c.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, s.l.rot)
  }, name)
  await sleep(2500)
  // (rolled in under 12 km/h — 2026-12-12: the cars pull harder off the line now; flat out from 17.5 m one crossed the
  //  circle over 25 km/h — "slow down" — and stopped just past it, as a player would who came in too fast)
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const v = await p.evaluate(() => (window.__oth.garage ? -1 : window.__oth.car.speedKmh))
    if (v < 0) break
    if (v < 12) await p.keyboard.down('KeyW'); else await p.keyboard.up('KeyW')
    await sleep(100)
  }
  await p.keyboard.up('KeyW')
  await sleep(2500)
}
const shop = (p, name) => p.evaluate((name) => { const s = window.__oth.shops.list.find((q) => q.l.name === name); return { id: s.l.id, busy: s.busy, door: s.door, red: s.mark.u.uColor.value.g < 0.5 } }, name)
const toastOf = (p) => p.evaluate(() => document.querySelector('.oth-toast')?.textContent ?? '')

const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
const W = await api('POST', '/v1/worlds', { name: 'Garage test', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const A = await direct(asha, W.id, 'Asha'), R = await direct(ravi, W.id, 'Ravi')

/** on page p: the others' cars drawn, and how far ours is from each — box to box (main.ts footGap: < 0 overlapping) */
const cars = (p) => p.evaluate(() => {
  const o = window.__oth, h = o.car.half, me = { x: o.car.pos.x, z: o.car.pos.z, r: Math.hypot(h.x, h.z), h: o.car.sim.heading, hx: h.x, hz: h.z }
  const others = o.coop.remotes.occupied().filter((q) => q.hx !== undefined)
  return { others, gaps: others.map((q) => o.footGap(me, q)) }
})
const leave = async (p) => { await p.keyboard.press('Escape'); await p.waitForFunction(() => !window.__oth.garage, { timeout: 20000, polling: 200 }).catch(() => {}) }

console.log('\n— 1 · Asha into Summit Repairs —')
await driveIn(A, 'Summit Repairs')
await A.waitForFunction(() => window.__oth.garage?.ui, { timeout: 15000, polling: 200 }).catch(() => {})
const ga = await A.evaluate(() => window.__oth.garage)
check(!!ga?.ui, `Asha in its garage (${ga?.name})`)
if (!ga?.ui) { console.log('  (why)', JSON.stringify(await A.evaluate(() => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), c = o.shops.local(s, 0, 0, 0); return { car: [o.car.pos.x, o.car.pos.z].map(Math.round), circle: [c.x, c.z].map(Math.round), kmh: o.car.speedKmh, toast: document.querySelector('.oth-toast')?.textContent, wrecker: o.wrecker?.info ?? null, gate: o.garageGate, onFoot: o.onFoot, cut: !!o.fuel?.gate?.cut } }))); await A.screenshot({ path: `${out}/1_notin.png` }) }
await sleep(1500)
const s1 = await shop(R, 'Summit Repairs')
check(s1.busy === 'free' && s1.door === 0 && !s1.red, `Ravi sees it open to him: its door up, its circle not red (${JSON.stringify(s1)})`)
const aSid = await A.evaluate(() => window.__oth.coop.session.me.sid)
check((await R.evaluate((sid) => window.__oth.coop.session.garageOf(sid), aSid)) === s1.id, 'the server told Ravi she is in it')
await R.evaluate((s) => { const o = window.__oth, sh = o.shops.list.find((q) => q.l.name === s), at = o.shops.local(sh, -3, 0, 15); o.car.physics.follow(at.x, at.z); o.car.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, sh.l.rot + 0.5) }, 'Summit Repairs')
await sleep(2500)
check((await cars(R)).others.length === 0, 'her car in the bay not drawn on his screen, not solid')
await R.screenshot({ path: `${out}/1_ravi_outside.png` })

console.log('\n— 2 · Ravi into the same garage —')
await driveIn(R, 'Summit Repairs')
await R.waitForFunction(() => window.__oth.garage?.ui, { timeout: 15000, polling: 200 }).catch(() => {})
check((await R.evaluate(() => window.__oth.garage?.name)) === 'Summit Repairs', 'Ravi in Summit Repairs too')
check(!!(await A.evaluate(() => window.__oth.garage?.ui)), 'Asha still in it')
await R.screenshot({ path: `${out}/2_ravi_inside.png` })

console.log('\n— 3 · both out at once —')
await Promise.all([leave(A), leave(R)])
await sleep(3500)
{
  const ca = await cars(A), cr = await cars(R)
  const gA = ca.gaps[0] ?? NaN, gR = cr.gaps[0] ?? NaN
  check(ca.others.length === 1 && cr.others.length === 1, `each sees the other's car (${ca.others.length}, ${cr.others.length})`)
  check(gA > 0.5 && gR > 0.5, `clear of each other: ${gA.toFixed(1)} m between them on Asha's screen, ${gR.toFixed(1)} m on Ravi's`)
  const sa = await A.evaluate(() => window.__oth.car.speedKmh), sr = await R.evaluate(() => window.__oth.car.speedKmh)
  check(sa < 2 && sr < 2, `neither pushed by the other (${sa.toFixed(1)}, ${sr.toFixed(1)} km/h)`)
  await A.screenshot({ path: `${out}/3_asha_out.png` }); await R.screenshot({ path: `${out}/3_ravi_out.png` })
}

console.log("\n— 4 · Asha's car parked on the first spot: Ravi in and out —")
await A.evaluate(() => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), at = o.shops.leaveSpot(s); o.car.physics.follow(at.x, at.z); o.car.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, at.heading) })
await sleep(2500)
// (onto the circle itself — her car stands where the run-up would be)
await R.evaluate(() => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'); o.car.physics.follow(s.mark.x, s.mark.z); o.car.sim.place(s.mark.x, o.height(s.mark.x, s.mark.z) + 0.6, s.mark.z, s.l.rot) })
await R.waitForFunction(() => window.__oth.garage?.ui, { timeout: 15000, polling: 200 }).catch(() => {})
check(!!(await R.evaluate(() => window.__oth.garage?.ui)), 'Ravi in again (past her car)')
await leave(R)
await sleep(3500)
{
  const cr = await cars(R), g = cr.gaps[0] ?? NaN
  check(g > 0.5, `set down clear of her parked car: ${g.toFixed(1)} m between`)
  await R.screenshot({ path: `${out}/4_ravi_out_past_her.png` })
}

console.log("\n— 5 · Ravi's pause menu: NO garage in co-op either (2026-12-12 — docs/PLAN_hank.md) —")
{
  await R.keyboard.press('Escape'); await sleep(800)
  const items = await R.evaluate(() => [...document.querySelectorAll('.oh-front .oh-item')].map((e) => e.textContent.trim()))
  check(items.length > 0 && !items.some((t) => /garage/i.test(t)), 'PAUSE: no GARAGE — a car is mended at a garage or by Hank', items.join(' · '))
  await R.screenshot({ path: `${out}/5_ravi_pause.png` })
  await R.keyboard.press('Escape'); await sleep(800)
  check(await R.evaluate(() => !document.querySelector('.oh-front')), 'back in the game')
}

console.log("\n— 6 · Ravi's tab closed inside —")
await A.evaluate(() => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), at = o.shops.local(s, 25, 0, 30); o.car.physics.follow(at.x, at.z); o.car.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, 0) })
await sleep(1500)
// (onto the circle — his engine's Stage 1 has him past 25 km/h before it from the run-up: "slow down")
await R.evaluate(() => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'); o.car.physics.follow(s.mark.x, s.mark.z); o.car.sim.place(s.mark.x, o.height(s.mark.x, s.mark.z) + 0.6, s.mark.z, s.l.rot) })
await R.waitForFunction(() => window.__oth.garage?.ui, { timeout: 15000, polling: 200 }).catch(() => {})
const rSid = await R.evaluate(() => window.__oth.coop.session.me.sid)
check(!!(await R.evaluate(() => window.__oth.garage?.ui)), 'Ravi in it again')
await sleep(1000)
check((await A.evaluate((sid) => window.__oth.coop.session.garageOf(sid), rSid)) === s1.id, 'Asha told he is in it')
await browsers[1].close()
let gone = false
for (let i = 0; i < 40 && !gone; i++) { await sleep(500); gone = (await A.evaluate((sid) => window.__oth.coop.session.garageOf(sid), rSid)) === 0 }
check(gone, 'in none once he went')

check(errs.length === 0, `no page errors (${errs.length})`)
for (const b of browsers) await b.close().catch(() => {})
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
