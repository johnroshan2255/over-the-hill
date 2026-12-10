// damagenextday.mjs — A BROKEN CAR IS STILL BROKEN THE NEXT DAY, THE PLAYER'S (2026-12-10 — the user: "if the car has
// broken, then when we continue the next day the issues still need to persist for that user"; save.ts `saveDamage`).
// One player's browser profile kept between "days" (the browser closed and opened again):
//   1 day one, CO-OP: Asha's car crashed in a room; she leaves (the page closed)
//   2 day two, a NEW room: her car is as she left it — the same repair bill, the same parts — and Ravi, there, sees it
//     dented (co-op's damage was the room's alone: leaving and coming back mended it for nothing)
//   3 day three, SOLO: the same car, the same damage
//   4 mended there (the garage's REPAIR), then co-op again: whole
//   5 crashed again, then a NEW GAME: whole — a new player's
// Needs the server (cd backend && cargo run) and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const OUT = process.argv[2] || 'damagenextday'
const PROFILE = path.resolve(OUT, 'asha')
fs.rmSync(PROFILE, { recursive: true, force: true }); fs.mkdirSync(PROFILE, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false }
const api = async (method, p, body, token) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${p} → ${r.status} ${JSON.stringify(j)}`); return j }
const errs = []
/** A day: the browser opened (Asha's profile, or a throwaway one), the page at `url`, in play. */
const open = async (url, { profile, acct, erase } = {}) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 960, height: 540 }, ...(profile ? { userDataDir: profile } : {}) })
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log('[err]', e.message) } })
  await p.evaluateOnNewDocument((a, erase) => { if (a) localStorage.setItem('overhill.player.v1', JSON.stringify(a)); if (erase && !sessionStorage.getItem('t.e')) { sessionStorage.setItem('t.e', '1'); sessionStorage.setItem('overhill.erase', '1') } }, acct ?? null, !!erase)
  await p.goto(BASE + url, { waitUntil: 'load' })
  await p.waitForFunction((coop) => window.__oth?.ready && window.__oth.car?.sim && (!coop || (window.__oth.coop && !window.__oth.coop.session.closed)), { timeout: 240000, polling: 500 }, /coop=/.test(url))
  await sleep(2500)
  return { b, p }
}
/** (the day ends: the journey saved as the page goes — pagehide —, the browser closed) */
const close = async ({ b, p }) => { await p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await sleep(300); await b.close() }
const mine = (p) => p.evaluate(() => { const c = window.__oth.car, d = c.damage; return { id: c.id, whole: d.whole, cost: d.cost, report: d.report } })
const same = (a, b) => a.id === b.id && a.cost === b.cost && JSON.stringify(a.report) === JSON.stringify(b.report)
const room = async (name, host, ...guests) => { const W = await api('POST', '/v1/worlds', { name, visibility: 'invite' }, host.token); for (const g of guests) await api('POST', '/v1/worlds/join', { code: W.code }, g.token); return W }

const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
// ---- 1 day one, co-op: crashed
let W = await room('Day one', asha)
let A = await open(`/?coop=${W.id}&tier=low&hour=14&intro=0&tour=0`, { profile: PROFILE, acct: asha })
check((await mine(A.p)).whole, 'day one: her car whole')
await A.p.evaluate(() => { const d = window.__oth.car.damage; d.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); d.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 11, 'crash'); d.landing(1, 9) })
await sleep(800)
const d1 = await mine(A.p)
console.log('  crashed:', JSON.stringify(d1))
check(!d1.whole && d1.cost > 0, `crashed in co-op: ${d1.cost} ◆ to mend`)
await close(A)
// ---- 2 day two, a new room: still broken; Ravi sees it
W = await room('Day two', asha, ravi)
A = await open(`/?coop=${W.id}&tier=low&hour=14&intro=0&tour=0`, { profile: PROFILE })
const d2 = await mine(A.p)
check(same(d1, d2), `the next day, another room: her ${d2.id} as she left it — ${d2.cost} ◆ (was ${d1.cost}), ${JSON.stringify(d2.report)}`)
const R = await open(`/?coop=${W.id}&tier=low&save=0&hour=14`, { acct: ravi })
const at = await A.p.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z, sid: window.__oth.coop.session.me.sid }))
await R.p.evaluate((at) => { const o = window.__oth; o.car.physics.follow(at.x + 8, at.z); o.car.sim.place(at.x + 8, o.height(at.x + 8, at.z) + 0.6, at.z, 0) }, at)
await sleep(6000)
const r2 = await R.p.evaluate((sid) => { const c = window.__oth.coop.remotes.avatars.get(sid)?.car, d = c?.damage; return c ? { id: c.id, whole: d ? d.whole : null, report: d?.report } : null }, at.sid)
check(!!r2 && r2.whole === false && JSON.stringify(r2.report) === JSON.stringify(d2.report), `Ravi, in that room, sees it dented the same (${JSON.stringify(r2?.report)})`)
await R.b.close()
await close(A)
// ---- 3 day three, solo
A = await open('/?tier=low&hour=14&intro=0&tour=0', { profile: PROFILE })
const d3 = await mine(A.p)
check(same(d1, d3), `the day after, SOLO: the same car, the same damage — ${d3.cost} ◆`)
// ---- 4 mended, then co-op: whole
await A.p.evaluate(() => window.__oth.car.damage.repair())
await sleep(300)
check((await mine(A.p)).whole, 'mended (REPAIR)')
await close(A)
W = await room('Day four', asha)
A = await open(`/?coop=${W.id}&tier=low&hour=14&intro=0&tour=0`, { profile: PROFILE })
const d4 = await mine(A.p)
check(d4.whole && d4.cost === 0, `co-op the day after the repair: whole (${d4.cost} ◆)`)
// ---- 5 crashed again; a NEW GAME: a new player's car
await A.p.evaluate(() => window.__oth.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'))
await sleep(500)
check(!(await mine(A.p)).whole, 'crashed again')
await close(A)
A = await open('/?tier=low&hour=14&intro=0&tour=0', { profile: PROFILE, erase: true })
const d5 = await mine(A.p)
check(d5.whole, `a NEW GAME: the car whole (${d5.cost} ◆) — a new player's`)
await A.b.close()
check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
