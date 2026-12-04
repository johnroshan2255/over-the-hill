// coopkeepdamage.mjs — A CAR'S DAMAGE KEPT, IN CO-OP (2026-12-04 — docs/DAMAGE.md "kept"):
//   1 Asha's car crashed: Ravi sees it dented
//   2 she changes to the Sierra: Ravi sees it whole; back to her car: hers still damaged, and Ravi sees it dented again
//     (CarDamage.retell after the `ride`; Remotes.dent waits for the car the blows are of)
//   3 Chen joins after: the server tells him her car's dents
//   4 her line dropped and back (a new sid): Ravi still sees it dented (Session.onRejoin)
// Needs the server (cd backend && cargo run) and the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = []
const direct = async (acct, id, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) console.log(`[${who}]`, e.message) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  return p
}
const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
const W = await api('POST', '/v1/worlds', { name: 'Keep test', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const A = await direct(asha, W.id, 'Asha'), R = await direct(ravi, W.id, 'Ravi')
const aSid = await A.evaluate(() => window.__oth.coop.session.me.sid)
// (Ravi beside her, so her car is drawn)
await R.evaluate(() => {})
await A.evaluate(() => { const o = window.__oth; window.__at = { x: o.car.pos.x, z: o.car.pos.z } })
const at = await A.evaluate(() => window.__at)
await R.evaluate((at) => { const o = window.__oth; o.car.physics.follow(at.x + 8, at.z); o.car.sim.place(at.x + 8, o.height(at.x + 8, at.z) + 0.6, at.z, 0) }, at)
await sleep(4000)
const seen = () => R.evaluate((sid) => { const av = window.__oth.coop.remotes.avatars.get(sid), c = av?.car, d = c?.damage; return c ? { id: c.id ?? c.carId, whole: d ? d.whole : null, cost: d ? d.cost : null, report: d?.report } : null }, aSid)
const mine = () => A.evaluate(() => { const c = window.__oth.car, d = c.damage; return { id: c.id, whole: d.whole, cost: d.cost, report: d.report } })
console.log('Ravi sees', JSON.stringify(await seen()))
await A.evaluate(() => { const d = window.__oth.car.damage; d.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); d.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 11, 'crash'); d.landing(1, 9) })
await sleep(2500)
const m0 = await mine(), r0 = await seen()
console.log('crashed: Asha', JSON.stringify(m0), 'Ravi sees', JSON.stringify(r0))
check(r0 && r0.whole === false, `Ravi sees her car dented (${r0?.cost} ◆ on his copy)`)
const A0 = m0.id
await A.evaluate(() => window.__oth.car.setCar('sierra'))
await A.waitForFunction(() => window.__oth.car.id === 'sierra' && !window.__oth.car.loading, { timeout: 30000, polling: 200 })
await sleep(5000)
const r1 = await seen()
console.log('she drives the sierra: Ravi sees', JSON.stringify(r1))
check(r1 && r1.id === 'sierra' && r1.whole !== false, 'Ravi sees her sierra, whole')
await A.evaluate((id) => window.__oth.car.setCar(id), A0)
await A.waitForFunction((id) => window.__oth.car.id === id && !window.__oth.car.loading, { timeout: 30000, polling: 200 }, A0)
await sleep(6000)
const m2 = await mine(), r2 = await seen()
console.log('back: Asha', JSON.stringify(m2), 'Ravi sees', JSON.stringify(r2))
check(m2.cost === m0.cost, `Asha's ${A0} back with its damage (${m2.cost} ◆)`)
check(r2 && r2.id === A0 && r2.whole === false && JSON.stringify(r2.report) === JSON.stringify(r0.report), `Ravi sees her ${A0} dented again, as before (${JSON.stringify(r2?.report)})`)
// a newcomer: told her car's dents by the server
const chen = await api('POST', '/v1/players', { name: 'Chen' })
await api('POST', '/v1/worlds/join', { code: W.code }, chen.token)
const C = await direct(chen, W.id, 'Chen')
await C.evaluate((at) => { const o = window.__oth; o.car.physics.follow(at.x - 8, at.z); o.car.sim.place(at.x - 8, o.height(at.x - 8, at.z) + 0.6, at.z, 0) }, at)
await sleep(6000)
const seenBy = (P) => P.evaluate((sid) => { const av = window.__oth.coop.remotes.avatars.get(sid), c = av?.car, d = c?.damage; return c ? { id: c.id, whole: d ? d.whole : null, report: d?.report } : null }, aSid)
const c0 = await seenBy(C)
check(c0 && c0.whole === false && JSON.stringify(c0.report) === JSON.stringify(r0.report), `Chen, joining after, sees it dented (${JSON.stringify(c0?.report)})`)
// her line dropped: back in, the others still see it dented
await A.evaluate(() => window.__oth.coop.session.ws.close())
await sleep(12000)
const sid2 = await A.evaluate(() => window.__oth.coop.session.me.sid)
console.log('sid', aSid, '→', sid2)
const r3 = await R.evaluate((sid) => { const av = window.__oth.coop.remotes.avatars.get(sid), c = av?.car, d = c?.damage; return c ? { id: c.id, whole: d ? d.whole : null, report: d?.report } : null }, sid2)
check(r3 && r3.whole === false && JSON.stringify(r3.report) === JSON.stringify(r0.report), `her line dropped and back: Ravi still sees it dented (${JSON.stringify(r3?.report)})`)
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
