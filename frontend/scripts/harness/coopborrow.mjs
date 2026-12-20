// coopborrow.mjs [outDir] — DRIVING ANOTHER PLAYER'S CAR (2026-12-16, docs/BUGS_1215.md §3 — the user: "every one can
// drive other car in coop"): four players in one room, each in a car of their own (CARS), on a flat clear spot —
//   (a) Asha out of her car and away; Kiran sat in it, empty; Ravi at its driver's door — F says "Drive Asha's car" —
//       F: Ravi at its wheel (Asha's model, paint), his own left standing; Asha's game: hers out with him (stowed, not
//       drawn twice); Kiran still in it, on every screen; every game: Ravi drives Asha's; Ravi drives off
//   (b) Asha 600 m away: X refused ("… is driving your car"), the button greyed; Ravi out — the car left where he
//       stopped, hers again (every game), Kiran sat in it still; Ravi in his own model where he left it; then X brings
//       it to Asha (Kiran with it)
//   (c) Asha drives, Meera in her passenger seat asks (Y): Asha's card; N — Meera told; asks again, Y — Meera at the
//       wheel of Asha's car, Asha in Meera's seat; every game agrees
//   (d) FOUR IN TWO CARS: Ravi drives his own with Kiran in it, Meera Asha's with Asha in it; both drive off; Kiran asks
//       Ravi, Ravi yes — Kiran drives Ravi's, Ravi sat; every game agrees; everyone out — every car its owner's again,
//       standing; nobody's car hidden or doubled; no page errors
// Needs the server and the dev server (coopsuite.sh coopborrow).   env: PORT (5200), CARS (four ids, commas)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopborrow'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = [], errs = []
const direct = async (acct, id, who, car) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(`[${who}] ${e.message}`); console.log(`[${who} pageerror]`, e.message) } })
  p.on('console', (m) => { if (m.type() === 'warning' && /their car|our car/.test(m.text())) console.log(`[${who}] ${m.text()}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0&car=${car}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  // (every toast said, kept — they come and go)
  await p.evaluate(() => { window.__toasts = []; let last = ''; setInterval(() => { const t = document.querySelector('.oth-toast'); const s = t && getComputedStyle(t).opacity !== '0' ? t.textContent : ''; if (s && s !== last) window.__toasts.push(s); last = s }, 100) })
  return p
}
const CARS = (process.env.CARS || 'offroader,scoutling,boar,wagon63').split(',')
const NAMES = ['Asha', 'Ravi', 'Meera', 'Kiran']
const accts = []
for (const n of NAMES) accts.push(await api('POST', '/v1/players', { name: n }))
const W = await api('POST', '/v1/worlds', { name: 'Borrow test', visibility: 'invite' }, accts[0].token)
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const P = []
for (let i = 0; i < 4; i++) P.push(await direct(accts[i], W.id, NAMES[i], CARS[i]))
const [A, R, M, K] = P
await sleep(3000)
const sid = []
for (const p of P) sid.push(await p.evaluate(() => window.__oth.coop.session.me.sid))
const [aS, rS, mS, kS] = sid
check(new Set(sid).size === 4, `four players in the room (${sid.join(', ')})`)
const paint = []
for (const p of P) paint.push(await p.evaluate(() => window.__oth.car.paint))
console.log(NAMES.map((n, i) => `${n} ${sid[i]}: ${CARS[i]} ${paint[i]}`).join('; '))

// (a flat clear spot — coopram4's finder)
const spot = await A.evaluate(async () => {
  const o = window.__oth, pw = o.physics.pw, R = pw.R, PW = await import('/src/physics/PhysicsWorld.ts'), G = PW.Groups, c = o.car.pos
  const box = new R.Cuboid(22, 2, 22), solid = PW.group(0xffff, G.Static | G.StaticMesh | G.Place)
  const ok = (x, z) => {
    const y = o.height(x, z); let lo = y, hi = y
    for (let a = 0; a < 12; a++) for (const r of [6, 12, 20, 26]) { const h = o.height(x + Math.cos(a * Math.PI / 6) * r, z + Math.sin(a * Math.PI / 6) * r); lo = Math.min(lo, h); hi = Math.max(hi, h) }
    // (2.5 m: the valley rolls since 2026-12-18 — docs/REROUTE.md)
    if (hi - lo > 2.5) return false
    if (o.world.trees.nearest(x, z, 20)) return false
    for (let a = 0; a < 8; a++) if (o.map.waterAt(x + Math.cos(a * Math.PI / 4) * 30, z + Math.sin(a * Math.PI / 4) * 30) !== null) return false
    let hit = false
    pw.world.intersectionsWithShape({ x, y: y + 2, z }, { x: 0, y: 0, z: 0, w: 1 }, box, (col) => { const p = col.parent(); if (p?.isDynamic() || p?.isKinematic()) return true; hit = true; return false }, undefined, solid)
    return !hit
  }
  for (let r = 20; r < 3000; r += 8) for (let k = 0; k < 36; k++) { const x = c.x + Math.cos(k * Math.PI / 18) * r, z = c.z + Math.sin(k * Math.PI / 18) * r; if (ok(x, z)) return { x, z } }
  return null
})
if (!check(!!spot, `a flat, clear spot found (${spot ? [Math.round(spot.x), Math.round(spot.z)] : '—'})`)) process.exit(1)
const H = 0, F = [-Math.sin(H), -Math.cos(H)], RR = [-F[1], F[0]]
const at = (f, r) => ({ x: spot.x + F[0] * f + RR[0] * r, z: spot.z + F[1] * f + RR[1] * r })
const BAY = [at(0, 0), at(0, 14), at(0, -14), at(-16, 0)]
for (let i = 0; i < 4; i++) await P[i].evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.placeAt(b.x, b.z, b.h) }, { ...BAY[i], h: H })
await sleep(5000)
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const carOf = (p) => p.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, z: c.pos.z, h: c.sim.heading, id: c.id, paint: c.paint, stowed: c.stowed, foreign: !!c.foreign } })
const stand = (p) => p.evaluate(() => { const o = window.__oth; return { foot: o.onFoot, cut: o.cut, state: o.hero.state, pas: o.passenger, borrow: o.borrow, lent: o.lent } })
const toasts = (p) => p.evaluate(() => window.__toasts.splice(0))
const waitFor = async (p, fn, arg, ms = 20000) => { try { await p.waitForFunction(fn, { timeout: ms, polling: 200 }, arg); return true } catch { return false } }
const out = async (p) => {
  const s = await p.evaluate(() => ({ foot: window.__oth.onFoot, pas: !!window.__oth.passenger }))
  if (s.foot && !s.pas) return
  await p.evaluate(() => window.__oth.foot())
  await waitFor(p, () => window.__oth.onFoot && !window.__oth.passenger && !window.__oth.cut && window.__oth.hero.state === 'move')
}
const heroTo = (p, x, z, h = 0) => p.evaluate((s) => { const o = window.__oth; o.hero.appear(s.x, s.z, s.h); o.footCam() }, { x, z, h })
/** player p by owner `os`'s car (as p draws it), its right side, F: sat in it */
const sitIn = async (p, os) => {
  const c = await p.evaluate((s) => { const q = window.__oth.coop.remotes.carPose(s); return q ? { x: q.p[0], z: q.p[2], q: q.q } : null }, os)
  if (!c) return false
  // (its right: the car's +x turned by its rotation)
  const [x, y, z, w] = c.q, rx = 1 - 2 * (y * y + z * z), rz = 2 * (x * z - w * y)
  await heroTo(p, c.x + rx * 3, c.z + rz * 3, Math.atan2(-rx, -rz))
  await sleep(1500)
  await p.evaluate(() => window.__oth.foot())
  return waitFor(p, () => window.__oth.passenger?.phase === 'seated', null, 20000)
}
/** player p into its own car (the one it drives now) from near it */
const intoOwn = async (p) => {
  const c = await carOf(p)
  await heroTo(p, c.x - Math.cos(c.h) * 3, c.z + Math.sin(c.h) * 3)
  await sleep(1200)
  await p.evaluate(() => window.__oth.foot())
  return waitFor(p, () => !window.__oth.onFoot && !window.__oth.cut, null, 20000)
}
const drive = async (p, ms) => { await p.bringToFront(); await p.keyboard.down('KeyW'); await sleep(ms); await p.keyboard.up('KeyW'); await p.keyboard.down('Space'); await sleep(2500); await p.keyboard.up('Space') }
/** every game's word: who drives whose car, who sits in whose */
const agree = async (want, what) => {
  const got = []
  for (const p of P) got.push(await p.evaluate(() => { const S = window.__oth.coop.session; return { drives: [...S.drives].map(([k, v]) => `${k}>${v.owner}`).sort().join(','), seats: [...S.seats].filter(([, v]) => v.to).map(([k, v]) => `${k}@${v.to}`).sort().join(',') } }))
  const all = got.every((g) => g.drives === want.drives && g.seats === want.seats)
  check(all, `${what}: every game — drives [${want.drives}] seats [${want.seats}]${all ? '' : ` — got ${JSON.stringify(got)}`}`)
}
/** on p's screen, sid s's car: drawn on? where */
const drawnCar = (p, s) => p.evaluate((s) => { const a = window.__oth.coop.remotes.avatars.get(s); if (!a) return null; const c = a.car.root, o = a.own?.root; return { on: !!c.userData.on, x: c.position.x, z: c.position.z, id: a.r.car, own: o?.userData.on ? { x: o.position.x, z: o.position.z, id: a.r.own } : null, kind: a.kind } }, s)

console.log('\n— (a) Ravi takes Asha\'s empty car —')
for (const p of P) await out(p)
const aCar = await carOf(A)
await heroTo(A, aCar.x + 20, aCar.z + 20)
check(await sitIn(K, aS), 'Kiran sat in Asha\'s empty car')
await sleep(1500)
const door = await R.evaluate((c) => window.__oth.coop.remotes.emptyCars(c.x, c.z, 8).map((e) => ({ sid: e.sid, at: e.at })), aCar)
const dA = door.find((d) => d.sid === aS)
check(!!dA, `Ravi's game: Asha's car empty, its driver's door known (${JSON.stringify(door)})`)
await heroTo(R, dA.at.x, dA.at.z, aCar.h + Math.PI / 2)
await sleep(1500)
const prompt = await R.evaluate(() => window.__oth.actionNow)
check(prompt === 'Drive Asha\'s car', `F says "Drive Asha's car" at its door (${prompt})`)
await R.evaluate(() => window.__oth.foot())
const took = await waitFor(R, () => window.__oth.borrow?.phase === 'in' && !window.__oth.onFoot && !window.__oth.cut, null, 25000)
check(took, `Ravi at the wheel of Asha's car (${JSON.stringify(await stand(R))})`)
await sleep(3000)
const rc = await carOf(R)
check(rc.id === CARS[0] && rc.paint === paint[0] && rc.foreign, `Ravi's car is Asha's: ${rc.id} ${rc.paint} (foreign ${rc.foreign})`)
check(dist(rc, aCar) < 2.5, `… where hers stood (${dist(rc, aCar).toFixed(2)} m)`)
const rb = (await stand(R)).borrow
check(rb?.owner === aS && rb.own?.id === CARS[1] && rb.own.standing, `Ravi's own ${CARS[1]} left standing (${JSON.stringify(rb)})`)
const al = await stand(A), ac = await carOf(A)
check(al.lent?.to === rS && al.lent.shown && ac.stowed, `Asha's game: her car out with Ravi, hers not drawn (${JSON.stringify(al.lent)}, stowed ${ac.stowed})`)
await agree({ drives: `${rS}>${aS}`, seats: `${kS}@${rS}` }, '(a) Ravi drives Asha\'s, Kiran with it')
for (const [p, n] of [[M, 'Meera'], [K, 'Kiran'], [A, 'Asha']]) {
  const ra = await drawnCar(p, rS), aa = await drawnCar(p, aS)
  check(ra?.on && ra.id === CARS[0] && ra.own?.id === CARS[1] && dist(ra.own, BAY[1]) < 2.5, `${n}'s game: Ravi in Asha's ${ra?.id}, his ${ra?.own?.id} standing in his bay`)
  check(!aa?.on, `${n}'s game: Asha's car not drawn a second time where it stood`)
}
check((await K.evaluate(() => window.__oth.passenger?.phase)) === 'seated', 'Kiran still sat in it (his game)')
await drive(R, 4500)
const r2 = await carOf(R)
check(dist(r2, aCar) > 12, `Ravi drove it off (${dist(r2, aCar).toFixed(1)} m)`)
const kp = await K.evaluate(() => ({ x: window.__oth.hero.pos.x, z: window.__oth.hero.pos.z }))
check(dist(kp, r2) < 3, `Kiran went with it (${dist(kp, r2).toFixed(2)} m from it)`)
if (dist(kp, r2) >= 3) console.log('  Kiran\'s view:', JSON.stringify(await K.evaluate((s) => { const o = window.__oth, R = o.coop.remotes, h = R.seatHost(s); return { pas: o.passenger, kind: R.kindOf(s), seat: o.coop.session.seats.get(o.coop.session.me.sid), host: h ? { id: h.id, x: h.car.root.position.x, z: h.car.root.position.z } : null, drawn: (() => { const a = R.avatars.get(s); return a ? { on: a.car.root.userData.on, x: a.car.root.position.x, z: a.car.root.position.z, own: a.r.own } : null })() } }, rS)), 'car at', JSON.stringify(r2))
for (const [p, n] of [[M, 'Meera'], [A, 'Asha']]) { const ra = await drawnCar(p, rS); check(ra && dist(ra, r2) < 3, `${n}'s game: the car where Ravi has it (${ra ? dist(ra, r2).toFixed(2) : '—'} m)`) }

console.log('\n— (b) Asha 600 m away: X refused; Ravi out; X brings it —')
await heroTo(A, r2.x + 600, r2.z)
await sleep(3500)
await toasts(A)
await A.evaluate(() => window.__oth.callVehicle())
await sleep(600)
const ta = await toasts(A)
check(ta.some((t) => /Ravi is driving your car/.test(t)), `X: "${ta.join(' | ')}"`)
check(await A.evaluate(() => document.querySelector('.oth-callcar')?.classList.contains('busy')), 'the CALL VEHICLE button greyed — who has it said')
check((await carOf(A)).stowed, 'her car still out with Ravi')
await R.bringToFront()
await R.keyboard.down('Space'); await sleep(1500); await R.keyboard.up('Space')
const left = await carOf(R)
await out(R)
const back = await waitFor(R, () => !window.__oth.borrow, null, 15000)
check(back, `Ravi out — the car not his any more (${JSON.stringify(await stand(R))})`)
await sleep(2500)
const r3 = await carOf(R)
check(r3.id === CARS[1] && !r3.stowed && !r3.foreign && dist(r3, BAY[1]) < 2.5, `Ravi's game: his own ${r3.id} where he left it (${dist(r3, BAY[1]).toFixed(2)} m)`)
const a3 = await carOf(A)
check(!a3.stowed && !(await stand(A)).lent && dist(a3, left) < 2.5, `Asha's game: hers again, where Ravi left it (${dist(a3, left).toFixed(2)} m)`)
check((await toasts(A)).some((t) => /Ravi left your car/.test(t)), 'Asha told where Ravi left it')
await agree({ drives: '', seats: `${kS}@${aS}` }, '(b) nobody borrows; Kiran sat in Asha\'s, standing')
for (const [p, n] of [[M, 'Meera'], [K, 'Kiran'], [R, 'Ravi']]) {
  const aa = await drawnCar(p, aS)
  check(aa?.on && dist(aa, left) < 2.5, `${n}'s game: Asha's car drawn where Ravi left it (${aa ? dist(aa, left).toFixed(2) : '—'} m)`)
}
await A.evaluate(() => window.__oth.callVehicle())
await sleep(7000)
const a4 = await carOf(A), ah = await A.evaluate(() => ({ x: window.__oth.hero.pos.x, z: window.__oth.hero.pos.z }))
check(dist(a4, ah) < 40, `X now brings it to her (${dist(a4, ah).toFixed(1)} m from her)`)
await sleep(2500)
// (Kiran sat in it: called, he comes with it — as he would with Asha's own call before; sat in it on every screen)
{ const kp2 = await K.evaluate(() => ({ x: window.__oth.hero.pos.x, z: window.__oth.hero.pos.z, pas: window.__oth.passenger }))
  check(kp2.pas?.to === aS && dist(kp2, a4) < 3, `Kiran, sat in it, came with it (${dist(kp2, a4).toFixed(2)} m)`) }
await agree({ drives: '', seats: `${kS}@${aS}` }, '(b) after the call: Kiran still in Asha\'s')

console.log('\n— (c) Meera in Asha\'s car asks to drive —')
for (const p of P) await out(p)
await A.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.placeAt(b.x, b.z, b.h) }, { ...BAY[0], h: H })
await heroTo(A, BAY[0].x - 3, BAY[0].z)
await sleep(3500)
check(await intoOwn(A), 'Asha in her car')
await sleep(1500)
check(await sitIn(M, aS), 'Meera sat in Asha\'s car')
await sleep(1200)
await M.evaluate(() => window.__oth.askToDrive())
check(await waitFor(A, () => !!window.__oth.asked && /asks to drive/.test(window.__oth.driveCard ?? ''), null, 6000), `Asha's card: "${await A.evaluate(() => window.__oth.driveCard)}"`)
await A.evaluate(() => window.__oth.sayNo())
await sleep(1200)
check((await toasts(M)).some((t) => /Asha keeps the wheel/.test(t)), 'N: Meera told Asha keeps the wheel')
check(!(await A.evaluate(() => window.__oth.asked)) && !(await stand(M)).borrow, '… and nothing changed')
await sleep(6200)
await M.evaluate(() => window.__oth.askToDrive())
check(await waitFor(A, () => !!window.__oth.asked && !!window.__oth.driveCard, null, 6000), 'asked again')
await A.bringToFront(); await A.keyboard.press('KeyY')
await sleep(1500)
console.log(`  (Asha's toasts: ${(await toasts(A)).join(' | ') || '—'})`)
const swapped = await waitFor(M, () => window.__oth.borrow?.phase === 'in' && !window.__oth.onFoot && !window.__oth.passenger, null, 15000)
check(swapped, `Y: Meera at the wheel (${JSON.stringify(await stand(M))})`)
check(await waitFor(A, () => window.__oth.passenger?.phase === 'seated', null, 10000), `Asha in Meera's seat (${JSON.stringify(await stand(A))})`)
const mc = await carOf(M)
check(mc.id === CARS[0] && mc.paint === paint[0], `Meera drives Asha's ${mc.id} ${mc.paint}`)
check((await stand(A)).lent?.to === mS && (await carOf(A)).stowed, 'Asha\'s game: her car with Meera')
await agree({ drives: `${mS}>${aS}`, seats: `${aS}@${mS}` }, '(c) Meera drives Asha\'s, Asha in it')

console.log('\n— (d) four in two cars —')
const rcar = await carOf(R)
await heroTo(R, rcar.x - 3, rcar.z)
check(await intoOwn(R), 'Ravi in his own car')
await sleep(1500)
check(await sitIn(K, rS), 'Kiran sat in Ravi\'s car')
await sleep(1500)
await agree({ drives: `${mS}>${aS}`, seats: [`${aS}@${mS}`, `${kS}@${rS}`].sort().join(',') }, '(d) four in two cars')
await Promise.all([drive(M, 3500), drive(R, 3500)])
await sleep(1500)
for (const [p, n, to] of [[A, 'Asha', M], [K, 'Kiran', R]]) {
  const c = await carOf(to), h = await p.evaluate(() => ({ x: window.__oth.hero.pos.x, z: window.__oth.hero.pos.z }))
  check(dist(c, h) < 3, `${n} rides along in the car (${dist(c, h).toFixed(2)} m)`)
}
await K.evaluate(() => window.__oth.askToDrive())
check(await waitFor(R, () => !!window.__oth.asked, null, 6000), 'Kiran asks Ravi')
await R.evaluate(() => window.__oth.letDrive())
check(await waitFor(K, () => window.__oth.borrow?.phase === 'in' && !window.__oth.onFoot, null, 15000), 'Kiran at the wheel of Ravi\'s car')
check(await waitFor(R, () => window.__oth.passenger?.phase === 'seated', null, 10000), 'Ravi in Kiran\'s seat')
await sleep(2000)
await agree({ drives: [`${mS}>${aS}`, `${kS}>${rS}`].sort().join(','), seats: [`${aS}@${mS}`, `${rS}@${kS}`].sort().join(',') }, '(d) Kiran drives Ravi\'s, Ravi in it')
for (const p of P) await p.screenshot({ path: `${dir}/d_${NAMES[P.indexOf(p)]}.png` })

console.log('\n— everyone out —')
const mLeft = await carOf(M), kLeft = await carOf(K)
await out(M); await out(K)
await sleep(3000)
await out(A); await out(R)
await sleep(4000)
await agree({ drives: '', seats: '' }, 'everyone out: nobody borrows, nobody sat')
for (let i = 0; i < 4; i++) {
  const s = await stand(P[i]), c = await carOf(P[i])
  check(!s.borrow && !s.lent && !c.stowed && !c.foreign && c.id === CARS[i], `${NAMES[i]}: own ${c.id}, standing, nothing lent (${JSON.stringify({ b: s.borrow, l: s.lent, st: c.stowed })})`)
}
check(dist(await carOf(A), mLeft) < 2.5, 'Asha\'s car where Meera left it')
check(dist(await carOf(R), kLeft) < 2.5, 'Ravi\'s car where Kiran left it')
for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
  if (i === j) continue
  const c = await drawnCar(P[i], sid[j]), mine = await carOf(P[j])
  check(c?.on && !c.own && dist(c, mine) < 2.5, `${NAMES[i]} draws ${NAMES[j]}'s car once, where it is (${c ? dist(c, mine).toFixed(2) : '—'} m)`)
}

console.log('\n— (f) Asha rides in her own car Meera drives, and takes the wheel back without asking —')
// (2026-12-20, the user: "when someone else drives your vehicle … when you try to get in it says the other guy is driving
//  … if a seat is available you should get in … if you are the owner you can switch back to driver without asking")
{
  const ac0 = await carOf(A), mc0 = await carOf(M)
  await heroTo(A, ac0.x + 20, ac0.z + 20)
  await sleep(1500)
  const dA2 = (await M.evaluate((c) => window.__oth.coop.remotes.emptyCars(c.x, c.z, 8).map((e) => ({ sid: e.sid, at: e.at })), ac0)).find((d) => d.sid === aS)
  await heroTo(M, dA2.at.x, dA2.at.z)
  await sleep(1500)
  await M.evaluate(() => window.__oth.foot())
  check(await waitFor(M, () => window.__oth.borrow?.phase === 'in' && !window.__oth.onFoot && !window.__oth.cut, null, 25000), 'Meera at the wheel of Asha\'s car — standing where it stood')
  await M.bringToFront(); await M.keyboard.down('Space'); await sleep(1500); await M.keyboard.up('Space')
  // (the bug: her own car hidden where it was taken — the same spot — and F said "Meera is driving your car")
  const mc1 = await carOf(M)
  const [x, y, z, w] = await M.evaluate(() => { const q = window.__oth.car.root.quaternion; return [q.x, q.y, q.z, q.w] })
  const rx = 1 - 2 * (y * y + z * z), rz = 2 * (x * z - w * y)
  await heroTo(A, mc1.x + rx * 3, mc1.z + rz * 3, Math.atan2(-rx, -rz))
  await sleep(1500)
  await toasts(A)
  const pr = await A.evaluate(() => window.__oth.actionNow)
  check(pr === 'Ride with Meera', `F by her own car Meera drives says "Ride with Meera" (${pr})`)
  await A.evaluate(() => window.__oth.foot())
  check(await waitFor(A, () => window.__oth.passenger?.phase === 'seated', null, 20000), `Asha sat in her own car (toasts: ${(await toasts(A)).join(' | ') || '—'})`)
  await agree({ drives: `${mS}>${aS}`, seats: `${aS}@${mS}` }, '(f) Meera drives Asha\'s, Asha in it')
  // (her Y: no card on Meera's screen — the wheel hers again as it stands)
  await A.evaluate(() => window.__oth.askToDrive())
  check(await waitFor(A, () => !window.__oth.passenger && !window.__oth.onFoot && !window.__oth.lent, null, 12000), `Y: Asha at her own wheel at once (${JSON.stringify(await stand(A))})`)
  check(!(await M.evaluate(() => window.__oth.driveCard)), 'no card asked of Meera')
  check(await waitFor(M, () => window.__oth.passenger?.phase === 'seated' && !window.__oth.borrow, null, 10000), `Meera in Asha's seat, the car not hers (${JSON.stringify(await stand(M))})`)
  await sleep(1500)
  await agree({ drives: '', seats: `${mS}@${aS}` }, '(f) Asha drives her own, Meera in it')
  // (a non-owner still asks: Meera's Y — Asha's card)
  await M.evaluate(() => window.__oth.askToDrive())
  check(await waitFor(A, () => !!window.__oth.asked && !!window.__oth.driveCard, null, 6000), 'Meera (not its owner) still asks — Asha\'s card')
  await A.evaluate(() => window.__oth.letDrive())
  check(await waitFor(M, () => window.__oth.borrow?.phase === 'in' && !window.__oth.onFoot, null, 15000), 'Asha says yes: Meera at the wheel again')
  check(await waitFor(A, () => window.__oth.passenger?.phase === 'seated', null, 10000), 'Asha in the seat')
  await sleep(1500)
  // (MOVING: her Y — Meera told, the car handed over once it stands)
  await M.bringToFront(); await M.keyboard.down('KeyW'); await sleep(2500)
  await A.evaluate(() => window.__oth.askToDrive())
  await sleep(1500)
  check(!!(await M.evaluate(() => window.__oth.borrow)) && !(await M.evaluate(() => window.__oth.onFoot)), 'moving: Meera keeps it till it stands')
  await M.keyboard.up('KeyW'); await M.keyboard.down('Space')
  const mt = (await toasts(M)).join(' | ')
  check(/wants their car back/.test(mt), `Meera told: "${mt}"`)
  const handed = await waitFor(A, () => !window.__oth.passenger && !window.__oth.onFoot && !window.__oth.lent, null, 15000)
  await M.keyboard.up('Space')
  check(handed, `stopped: Asha at her wheel (${JSON.stringify(await stand(A))})`)
  await sleep(2000)
  await agree({ drives: '', seats: `${mS}@${aS}` }, '(f) Asha drives her own again, Meera in it')
  await out(M); await out(A)
  await sleep(3000)
  const mc2 = await carOf(M)
  check(!mc2.stowed && !mc2.foreign && mc2.id === CARS[2] && dist(mc2, mc0) < 2.5, `Meera's own ${mc2.id} where she left it (${dist(mc2, mc0).toFixed(2)} m)`)
  await agree({ drives: '', seats: '' }, '(f) everyone out')
}

console.log('\n— (e) Ravi takes Meera\'s car and leaves the room in it —')
{
  const mc0 = await carOf(M)
  await heroTo(M, mc0.x + 20, mc0.z + 20)
  await sleep(1500)
  const rp = await R.evaluate(() => ({ x: window.__oth.hero.pos.x, z: window.__oth.hero.pos.z }))
  await heroTo(R, mc0.x + 6, mc0.z)
  await sleep(1500)
  const d2 = (await R.evaluate((c) => window.__oth.coop.remotes.emptyCars(c.x, c.z, 8).map((e) => ({ sid: e.sid, at: e.at })), mc0)).find((d) => d.sid === mS)
  if (check(!!d2, 'Meera\'s car empty on Ravi\'s screen')) {
    await heroTo(R, d2.at.x, d2.at.z)
    await sleep(1500)
    await toasts(R)
    console.log(`  (Ravi's F: ${await R.evaluate(() => window.__oth.actionNow)}; his car ${dist(await carOf(R), d2.at).toFixed(1)} m off)`)
    await R.evaluate(() => window.__oth.foot())
    await sleep(1500)
    console.log(`  (Ravi's toasts: ${(await toasts(R)).join(' | ') || '—'}; ${JSON.stringify(await stand(R))})`)
    check(await waitFor(R, () => window.__oth.borrow?.phase === 'in' && !window.__oth.onFoot && !window.__oth.cut, null, 25000), 'Ravi at the wheel of Meera\'s car')
    await drive(R, 3000)
    // (stopped first: still rolling, his game told it on till the browser closed — 3.5 m on, once — where it was LAST
    //  told is where it's left)
    for (let i = 0; i < 20; i++) { const a = await carOf(R); await sleep(300); if (dist(await carOf(R), a) < 0.05) break }
    const gone = await carOf(R)
    void rp
    await browsers[1].close()
    await sleep(6000)
    const m5 = await carOf(M), s5 = await stand(M)
    check(!s5.lent && !m5.stowed && dist(m5, gone) < 3, `Meera's car hers again where Ravi was when he left (${dist(m5, gone).toFixed(2)} m, lent ${JSON.stringify(s5.lent)})`)
    for (const [p, n] of [[A, 'Asha'], [K, 'Kiran']]) {
      const c = await drawnCar(p, mS)
      check(c?.on && dist(c, gone) < 3, `${n}'s game: Meera's car there (${c ? dist(c, gone).toFixed(2) : '—'} m)`)
      check(!(await p.evaluate(() => window.__oth.coop.session.drives.size)), `${n}'s game: nobody drives another's`)
    }
  }
}
P.splice(1, 1)
console.log(errs.length ? `errors: ${errs.join(' | ')}` : 'no page errors')
check(!errs.length, 'no page errors')
for (const b of browsers) await b.close().catch(() => {})
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
