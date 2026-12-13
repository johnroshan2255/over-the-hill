// coopwrecker.mjs [outDir] — THE WRECKER IN CO-OP (Wrecker.ts — docs/WRECKER.md, 2026-12-12; the `lift` event):
// two players, each in their own browser:
//   1 A takes the garage's wrecker: B sees A in a wrecker, B's own one in that bay not drawn (A's stands there)
//   2 A's lift down: B sees it down
//   3 A backs up to B's car (B at its wheel): "Lift Ravi's car by its front" — I: B's game lifts B's car's front onto
//     A's cradle (its front wheels off the ground), B's car in neutral
//   4 A tows it to the garage: B's car follows on A's lift in B's own game — the same place on both screens
//   5 DELIVERED: A's truck stopped on the circle — B's game opens B's garage, A's lift lets go; B out again, not pulled back
//   6 A lifts its OWN car: B draws it hanging off A's lift
//   7 A back in its own car: B sees A's car again; no errors
//   node scripts/harness/coopwrecker.mjs <outdir>   env: PORT (5200), TIER (low)   (the server behind the dev server's /v1)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopwreckershots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const accts = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
const world = await api('POST', '/v1/worlds', { name: 'Wrecker valley', map: 'valley' }, accts[0].token)
await api('POST', '/v1/worlds/join', { code: world.code }, accts[1].token)
const errs = [], browsers = []
const open = async (who, car) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1100,620', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1100, height: 620 } })
  browsers.push(b)
  const page = await b.newPage()
  page.on('pageerror', (e) => { errs.push(`${who.name}: ${e.message}`); console.log(`[${who.name} pageerror]`, e.message) })
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { errs.push(`${who.name}: ${m.text().slice(0, 200)}`); console.log(`[${who.name}]`, m.text().slice(0, 300)) } })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  await page.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&weaponsites=0&weather=clear&sound=0&tour=0&tips=0&companion=off&solorace=0&car=${car}`, { waitUntil: 'load', timeout: 180_000 })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 240_000, polling: 250 })
  return page
}
const A = await open(accts[0], 'fortyfive'), B = await open(accts[1], 'sierra')
await sleep(5000)
const sid = (p) => p.evaluate(() => window.__oth.coop.session.me.sid)
const sA = await sid(A), sB = await sid(B)
const until = async (p, f, arg, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f, arg)) return true; await sleep(150) } return false }
const shoot = async (p, name) => { await p.bringToFront(); await sleep(250); await p.screenshot({ path: `${out}/${name}.png` }) }
const key = async (p, code, ms = 60) => { await p.bringToFront(); await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }
const W = (p) => p.evaluate(() => window.__oth.wrecker.state)
const SHOP = 'Falls Road Garage'
// (both by the garage: B's car 30 m out on the apron's track FACING THE DOOR, A's 18 m out beside it facing away)
for (const [p, k] of [[A, 18], [B, 30]]) await p.evaluate((name, k) => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === name), c = o.car, at = o.shops.local(s, k === 18 ? 7 : 0, 0, k); c.physics.follow(at.x, at.z); c.placeAt(at.x, at.z, k === 18 ? s.l.rot + Math.PI : s.l.rot) }, SHOP, k)
await sleep(4000)

// ---------------------------------------------------------------------------------------------- 1 A takes it
console.log('\n— 1 · A takes the wrecker —')
check(await until(A, () => window.__oth.wrecker.state.bays.some((b) => b.drawn), null, 30000), "A: the garage's wrecker drawn")
await A.evaluate(() => window.__oth.foot())
await until(A, () => window.__oth.hero.state === 'move' && !window.__oth.fuel.gate.cut, null, 15000)
const bayA = (await W(A)).bays.find((b) => b.drawn)
await A.evaluate((bay) => { const o = window.__oth, rc = o.wrecker.bays.find((b) => b.shop.l.id === bay.shop).rc, d = rc.driverSeat.door.applyQuaternion(rc.root.quaternion).add(rc.root.position); o.hero.shift(d.x - o.hero.pos.x, o.height(d.x, d.z) + 0.05 - o.hero.pos.y, d.z - o.hero.pos.z) }, bayA)
await sleep(500)
await A.evaluate(() => window.__oth.foot())
check(await until(A, () => window.__oth.car.id === 'wrecker' && !window.__oth.fuel.gate.onFoot && !window.__oth.fuel.gate.cut, null, 25000), 'A: in the wrecker')
check(await until(B, (sA) => window.__oth.coop.remotes.carOf(sA)?.id === 'wrecker' && !!window.__oth.coop.remotes.carOf(sA).rig, sA, 20000), "B: sees A in a wrecker, its lift drawn")
check(await until(B, (shop) => window.__oth.wrecker.state.bays.find((b) => b.shop === shop)?.covered, bayA.shop, 10000), "B: B's own wrecker in that bay not drawn — A's stands there")
// (2026-12-13 — the user: "I took the wrecker, my car was somewhere else … his car disappeared from my PC"): A's own car,
//  left standing, drawn on B's screen where A left it; on A's map as "Your car"
const leftA = await A.evaluate(() => { const p = window.__oth.wrecker.own?.rc.root.position; return p ? { x: p.x, z: p.z } : null })
check(await until(B, ([sA, at]) => { const a = window.__oth.coop.remotes.avatars.get(sA), c = a?.own; return !!c && c.id === 'fortyfive' && !!c.model && c.root.userData.on && !!at && Math.hypot(c.root.position.x - at.x, c.root.position.z - at.z) < 1.5 }, [sA, leftA], 15000), "B: A's own car drawn where A left it, while A drives the wrecker")
check(await until(A, () => window.__oth.marks().some((m) => m.name === 'Your car'), null, 5000), "A: the map marks A's own car (\"Your car\")")
await shoot(B, '1_b_sees_a_wrecker')

// ---------------------------------------------------------------------------------------------- 2 the lift down
console.log('\n— 2 · the lift down —')
await key(A, 'KeyI')
check(await until(A, () => { const s = window.__oth.wrecker.state.lift; return s.state === 1 && !s.busy }, null, 8000), 'A: I — the lift down')
check(await until(B, (sA) => window.__oth.wrecker.state.theirs.find((t) => t.sid === sA)?.state === 1 && window.__oth.wrecker.state.theirs.find((t) => t.sid === sA).a > 1.6, sA, 8000), "B: A's lift drawn down")

// ---------------------------------------------------------------------------------------------- 3 lifted
console.log("\n— 3 · B's car lifted —")
await A.evaluate((sB) => {
  const o = window.__oth, W = o.wrecker, rc = o.coop.remotes.carOf(sB), tr = rc.model, c = o.car, V = c.pos.constructor
  const ax = new V((tr.wheelPos[0][0] + tr.wheelPos[1][0]) / 2, tr.wheelPos[0][1], (tr.wheelPos[0][2] + tr.wheelPos[1][2]) / 2).applyQuaternion(rc.root.quaternion).add(rc.root.position)
  const f = new V(0, 0, -1).applyQuaternion(rc.root.quaternion), h = Math.atan2(-f.x, -f.z), c0 = W.cradleRest(c.model, c.rig, new V()), z = c0.z + 0.15, cs = Math.cos(h), sn = Math.sin(h)
  const x = ax.x - (c0.x * cs + z * sn), zz = ax.z - (-c0.x * sn + z * cs); c.physics.follow(x, zz); c.placeAt(x, zz, h)
}, sB)
check(await until(A, (sB) => window.__oth.wrecker.state.under?.to === sB, sB, 10000), "A: backed up to B's car — the lift finds it")
await sleep(1500)
const prA = await A.evaluate(() => window.__oth.wrecker.prompt()?.[1])
check(/^Lift Ravi's car by its front$/.test(prA ?? ''), `A's prompt: "${prA}"`)
const by0 = await B.evaluate(() => { const o = window.__oth, c = o.car, tr = c.model, V = c.pos.constructor, a = new V(0, tr.wheelPos[0][1], tr.wheelPos[0][2]).applyQuaternion(c.root.quaternion).add(c.root.position); return a.y - tr.wheelPos[0][1] - o.height(a.x, a.z) })
await key(A, 'KeyI')
check(await until(A, () => { const s = window.__oth.wrecker.state; return s.lift.state === 2 && !s.lift.busy && s.load }, null, 8000), "A: I — up, B's car on it")
check(await until(B, () => window.__oth.wrecker.lifted, null, 8000), "B: B's game has its car on A's lift")
await sleep(2500)
const by1 = await B.evaluate(() => { const o = window.__oth, c = o.car, tr = c.model, V = c.pos.constructor, a = new V(0, tr.wheelPos[0][1], tr.wheelPos[0][2]).applyQuaternion(c.root.quaternion).add(c.root.position), r = new V(0, tr.wheelPos[2][1], tr.wheelPos[2][2]).applyQuaternion(c.root.quaternion).add(c.root.position); return { front: a.y - tr.wheelPos[0][1] - o.height(a.x, a.z), rear: r.y - tr.wheelPos[2][1] - o.height(r.x, r.z), held: window.__oth.wrecker.held } })
check(by1.front > by0 + 0.12 && by1.rear < 0.15, `B: its front wheels up ${by0.toFixed(2)} → ${by1.front.toFixed(2)} m, its back on the ground (${by1.rear.toFixed(2)}) — held by ${(by1.held / 1000).toFixed(1)} kN`)
await shoot(B, '3_b_lifted')
await shoot(A, '3_a_lifting')

// ---------------------------------------------------------------------------------------------- 4 towed
console.log('\n— 4 · towed to the garage —')
const b0 = await B.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))
await A.bringToFront()
let gapWorst = 0, onMark = false
const t0 = Date.now()
// (slowly — under 14 km/h — till A's truck stands in the circle)
while (Date.now() - t0 < 25000) {
  const a = await A.evaluate((name) => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === name), c = o.car; return { kmh: c.speedKmh, d: Math.hypot(c.pos.x - s.mark.x, c.pos.z - s.mark.z) } }, SHOP)
  if (a.d < 2.2) { onMark = true; break }
  if (a.kmh < 12 && a.d > 4) await A.keyboard.down('KeyW'); else await A.keyboard.up('KeyW')
  if (a.d <= 4 && a.kmh < 4) { await A.keyboard.down('KeyW'); await sleep(80); await A.keyboard.up('KeyW') }
  // (B's car on B's screen against A's cradle as B draws A's truck)
  const g = await B.evaluate((sA) => { const o = window.__oth, W = o.wrecker, rc = o.coop.remotes.carOf(sA), c = o.car, tr = c.model, V = c.pos.constructor
    if (!rc?.rig || !W.lifted) return 0
    const ax = new V(0, tr.wheelPos[0][1], (tr.wheelPos[0][2] + tr.wheelPos[1][2]) / 2).applyQuaternion(c.root.quaternion).add(c.root.position)
    const cr = W.cradle(rc.rig, tr.wheelPos[0][1], new V()).applyQuaternion(rc.root.quaternion).add(rc.root.position)
    return Math.hypot(ax.x - cr.x, ax.z - cr.z) }, sA)
  if (Date.now() - t0 > 2500) gapWorst = Math.max(gapWorst, g)
  await sleep(100)
}
await A.keyboard.up('KeyW')
await A.keyboard.down('Space'); await until(A, () => Math.abs(window.__oth.car.speedKmh) < 1, null, 8000); await A.keyboard.up('Space')
const b1 = await B.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))
const went = Math.hypot(b1.x - b0.x, b1.z - b0.z)
check(onMark, "A's truck stopped on the garage's circle")
// (driven off its bay: a fresh one stands there in B's game for anyone to take — 2026-12-14, every player a wrecker)
check(await until(B, (shop) => { const b = window.__oth.wrecker.state.bays.find((b) => b.shop === shop); return b?.covered === false && b.drawn }, bayA.shop, 8000), "B: a fresh wrecker in that bay in B's game with A's away from it")
check(went > 10, `B's car towed ${went.toFixed(1)} m in B's own game`)
check(gapWorst < 0.6, `on B's screen it rode on A's cradle (at most ${gapWorst.toFixed(2)} m off, A's truck drawn ~0.1 s behind)`)

// ---------------------------------------------------------------------------------------------- 5 delivered
console.log('\n— 5 · delivered —')
check(await until(B, () => !!window.__oth.garage, null, 10000), "B: B's garage opens — its car delivered on A's lift")
await shoot(B, '5_b_delivered')
check(await until(A, () => { const s = window.__oth.wrecker.state; return !s.load && s.lift.state === 1 }, null, 8000), "A: its lift lets go (B in its garage) — down, empty")
await sleep(2000)
check(await B.evaluate(() => !window.__oth.wrecker.lifted), "B: in the garage, nothing pulls its car")
await B.bringToFront(); await B.keyboard.press('Escape')
check(await until(B, () => !window.__oth.garage, null, 15000), 'B: out of its garage')
await sleep(3000)
const bOut = await B.evaluate((sA) => { const o = window.__oth, rc = o.coop.remotes.carOf(sA), c = o.car; return { lifted: o.wrecker.lifted, d: rc ? Math.hypot(rc.root.position.x - c.pos.x, rc.root.position.z - c.pos.z) : -1, kmh: c.speedKmh } }, sA)
check(!bOut.lifted && Math.abs(bOut.kmh) < 3, `B: out on the apron, free — not on A's lift (${bOut.d.toFixed(1)} m from A's truck, ${bOut.kmh.toFixed(1)} km/h)`)

// ---------------------------------------------------------------------------------------------- 6 A's own car
console.log("\n— 6 · A tows its own car —")
await A.evaluate(() => {
  const o = window.__oth, W = o.wrecker, own = W.own.rc, tr = own.model, c = o.car, V = c.pos.constructor
  const ax = new V((tr.wheelPos[0][0] + tr.wheelPos[1][0]) / 2, tr.wheelPos[0][1], (tr.wheelPos[0][2] + tr.wheelPos[1][2]) / 2).applyQuaternion(own.root.quaternion).add(own.root.position)
  const f = new V(0, 0, -1).applyQuaternion(own.root.quaternion), h = Math.atan2(-f.x, -f.z), c0 = W.cradleRest(c.model, c.rig, new V()), z = c0.z + 0.15, cs = Math.cos(h), sn = Math.sin(h)
  const x = ax.x - (c0.x * cs + z * sn), zz = ax.z - (-c0.x * sn + z * cs); c.physics.follow(x, zz); c.placeAt(x, zz, h)
})
check(await until(A, () => window.__oth.wrecker.state.under?.to === 0, null, 10000), 'A: under its own car')
await sleep(1500)
await key(A, 'KeyI')
check(await until(A, () => { const s = window.__oth.wrecker.state; return s.lift.state === 2 && !s.lift.busy && s.own?.towed }, null, 8000), 'A: its own car up')
check(await until(B, (sA) => { const t = window.__oth.wrecker.state.theirs.find((t) => t.sid === sA); return t?.car === 'fortyfive' }, sA, 10000), "B: draws A's own car on A's lift")
await sleep(2000)
await shoot(B, "6_b_sees_a_towing_its_own")

// ---------------------------------------------------------------------------------------------- 7 back in its car
console.log('\n— 7 · A back in its own car —')
await key(A, 'KeyI')
await until(A, () => { const s = window.__oth.wrecker.state; return s.lift.state === 1 && !s.lift.busy && !s.load }, null, 8000)
await A.keyboard.down('KeyW'); await sleep(2200); await A.keyboard.up('KeyW')
await A.keyboard.down('Space'); await until(A, () => Math.abs(window.__oth.car.speedKmh) < 1, null, 8000); await A.keyboard.up('Space')
await A.evaluate(() => window.__oth.foot())
await until(A, () => window.__oth.hero.state === 'move' && !window.__oth.fuel.gate.cut, null, 15000)
await A.evaluate(() => { const o = window.__oth, rc = o.wrecker.own.rc, d = rc.driverSeat.door.applyQuaternion(rc.root.quaternion).add(rc.root.position); o.hero.shift(d.x - o.hero.pos.x, o.height(d.x, d.z) + 0.05 - o.hero.pos.y, d.z - o.hero.pos.z) })
await sleep(500)
await A.evaluate(() => window.__oth.foot())
check(await until(A, () => window.__oth.car.id === 'fortyfive' && !window.__oth.fuel.gate.onFoot, null, 20000), 'A: back in its own car')
check(await until(B, (shop) => window.__oth.wrecker.state.bays.find((b) => b.shop === shop)?.covered === false, bayA.shop, 15000), "B: the wrecker back in its bay in B's game once A is out of it")
check(await until(B, (sA) => window.__oth.coop.remotes.carOf(sA)?.id === 'fortyfive' && !window.__oth.wrecker.state.theirs.some((t) => t.sid === sA), sA, 15000), "B: sees A's own car again, no wrecker of A's")
check(errs.length === 0, `no errors (${errs.length})`)
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
for (const b of browsers) await b.close()
process.exit(ok ? 0 : 1)
