// coopgaragepass.mjs [outDir] — A GARAGE EMPTIES THE CAR (2026-12-16, docs/BUGS_1215.md §7 — the user: "if 4 people in the
// car then driver goto garage other 3 will stay on ground, but when driver come out from garage in his car still shows
// other 3"): Asha's car on Summit Repairs' apron, Ravi into its front passenger's seat; Asha drives into the garage —
//   1 Ravi on foot by it, in no seat (his game and the server's word)
//   2 Asha's game: nobody in her car (the session's seats, her copy of him not seated)
//   3 Asha out of the garage: still nobody drawn in her car; Ravi's copy on the ground
// Needs the server and the dev server.   env: PORT (5200)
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

const aSid = await A.evaluate(() => window.__oth.coop.session.me.sid), rSid = await R.evaluate(() => window.__oth.coop.session.me.sid)
// Asha's car on the apron, 17.5 m out, facing the door
await A.evaluate((name) => {
  const o = window.__oth, s = o.shops.list.find((q) => q.l.name === name), c = o.car, at = o.shops.local(s, 0, 0, 17.5)
  c.physics.follow(at.x, at.z); c.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, s.l.rot)
}, 'Summit Repairs')
await sleep(3500)
const carA = await A.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, z: c.pos.z, h: c.sim.heading } })
// Ravi out of his car, by her right side, F
await R.evaluate(() => window.__oth.foot())
await R.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 200 }).catch(() => {})
await R.evaluate((c) => { const o = window.__oth, x = c.x + Math.cos(c.h) * 3.2, z = c.z - Math.sin(c.h) * 3.2; o.hero.appear(x, z, c.h + Math.PI / 2); o.footCam() }, carA)
await sleep(2500)
await R.bringToFront()
await R.evaluate(() => window.__oth.foot())
await R.waitForFunction(() => window.__oth.passenger?.phase === 'seated', { timeout: 20000, polling: 200 }).catch(() => {})
check((await R.evaluate(() => window.__oth.passenger?.phase)) === 'seated', 'Ravi sat in Asha\'s car')
await sleep(2000)
check((await A.evaluate((s) => window.__oth.coop.session.seats.get(s)?.to, rSid)) === aSid, 'Asha\'s game: Ravi in her car')

console.log('\n— Asha drives into the garage —')
await A.bringToFront()
{
  const t0 = Date.now()
  while (Date.now() - t0 < 12000) {
    const v = await A.evaluate(() => (window.__oth.garage ? -1 : window.__oth.car.speedKmh))
    if (v < 0) break
    if (v < 12) await A.keyboard.down('KeyW'); else await A.keyboard.up('KeyW')
    await sleep(100)
  }
  await A.keyboard.up('KeyW')
}
await A.waitForFunction(() => window.__oth.garage?.ui, { timeout: 15000, polling: 200 }).catch(() => {})
check(!!(await A.evaluate(() => window.__oth.garage?.ui)), 'Asha in the garage')
await sleep(4000)
const rv = await R.evaluate(() => ({ p: window.__oth.passenger?.phase ?? null, foot: window.__oth.onFoot, seat: window.__oth.coop.session.seats.get(window.__oth.coop.session.me.sid) ?? null }))
check(!rv.p && rv.foot, `1 Ravi on foot (${JSON.stringify(rv)})`)
check(!rv.seat, '1 … and in no seat by the server\'s word on his screen')
const seatsA = () => A.evaluate((s) => ({ seat: window.__oth.coop.session.seats.get(s) ?? null, drawn: [...window.__oth.coop.remotes.avatars.values()].filter((a) => a.seatAt || a.hero?.seated).length }), rSid)
const a1 = await seatsA()
check(!a1.seat && a1.drawn === 0, `2 Asha's game: nobody in her car (${JSON.stringify(a1)})`)

console.log('\n— Asha out —')
await leave(A)
await sleep(6000)
const a2 = await seatsA()
check(!a2.seat && a2.drawn === 0, `3 out of the garage: still nobody drawn in her car (${JSON.stringify(a2)})`)
await A.screenshot({ path: `${out}/3_asha_out.png` })
console.log(errs.length ? `errors: ${errs.join(' | ')}` : 'no page errors')
for (const b of browsers) await b.close().catch(() => {})
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
