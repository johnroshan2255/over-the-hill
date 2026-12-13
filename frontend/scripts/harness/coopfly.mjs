// coopfly.mjs — NOBODY THROWN BY A BLOW IN CO-OP (2026-12-13 — the user: "another player collided into my car and
// something big happened and his car flew"): two players in one room on open flat ground, the blows harder than
// coopram's — a T-bone at 90 km/h, head-on with both moving, crossing, a rear-end — each car's height over the ground and
// how upright it is, every frame, on BOTH screens (its own and as the other draws it): none over 1.5 m, none past ~45°.
// Needs the server and the dev server.   env: PORT (5200), CARA / CARB, TIER (low)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopfly'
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
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=${process.env.TIER || 'low'}&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0${car ? `&car=${car}` : ''}${process.env.Q ? `&${process.env.Q}` : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
  await sleep(2500)
  await p.evaluate(() => { window.__gaps = []; let t0 = performance.now(); const f = (t) => { window.__gaps.push(t - t0); t0 = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
  return p
}
const frames = async (p, ms) => {
  await p.evaluate(() => { window.__gaps.length = 0 })
  await sleep(ms)
  const g = (await p.evaluate(() => window.__gaps.slice(1))).sort((a, b) => a - b)
  return { p50: +g[g.length >> 1].toFixed(1), p95: +g[Math.floor(g.length * 0.95)].toFixed(1) }
}
const asha = await api('POST', '/v1/players', { name: 'Asha' }), ravi = await api('POST', '/v1/players', { name: 'Ravi' })
const W = await api('POST', '/v1/worlds', { name: 'Ram test', visibility: 'invite' }, asha.token)
await api('POST', '/v1/worlds/join', { code: W.code }, ravi.token)
const A = await direct(asha, W.id, 'Asha', process.env.CARA), R = await direct(ravi, W.id, 'Ravi', process.env.CARB)
// (THE TWO CARS' WEIGHTS: a blow is shared by them — hers keeps k of her speed, his is given k of it, k = hers ÷ both;
//  the marks below are two equal cars', scaled: his slide by (2k)², her speed after by 2k)
const mA = await A.evaluate(() => window.__oth.car.sim.body.mass()), mR = await R.evaluate(() => window.__oth.car.sim.body.mass())
const K = mA / (mA + mR), S2 = Math.min(1, (2 * K) ** 2), S1 = Math.min(1, 2 * K)
console.log(`Asha: ${process.env.CARA || 'offroader'} ${Math.round(mA)} kg; Ravi: ${process.env.CARB || 'offroader'} ${Math.round(mR)} kg; k ${K.toFixed(2)}`)
const sidR = await R.evaluate(() => window.__oth.coop.session.me.sid)
// (both to the start's bays first — open turf by the lake — and a FLAT, CLEAR spot found there: 0.6 m of rise within
//  14 m at most, no water within 20, nothing solid within 12)
const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)], RR = [-F[1], F[0]]
for (const [P, k] of [[A, 30], [R, 50]]) await P.evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.placeAt(b.x, b.z, b.h) }, { x: CAR.x + F[0] * k + RR[0] * 8, z: CAR.z + F[1] * k + RR[1] * 8, h: CAR.h })
await sleep(5000)
const spot = await R.evaluate(async () => {
  const o = window.__oth, pw = o.physics.pw, R = pw.R, PW = await import('/src/physics/PhysicsWorld.ts'), G = PW.Groups, c = o.car.pos
  const box = new R.Cuboid(12, 2, 12), solid = PW.group(0xffff, G.Static | G.StaticMesh | G.Place)
  const ok = (x, z) => {
    const y = o.height(x, z); let lo = y, hi = y
    for (let a = 0; a < 12; a++) for (const r of [5, 10, 14]) { const h = o.height(x + Math.cos(a * Math.PI / 6) * r, z + Math.sin(a * Math.PI / 6) * r); lo = Math.min(lo, h); hi = Math.max(hi, h) }
    if (hi - lo > 0.6) return false
    // (no tree within 9 m — the trees' own list: the physics has only those near the car, and a spot 20–200 m off is
    //  outside it; 2026-12-13 the wetlands' placing put a trunk on the old spot and Ravi's car was set down on it)
    if (o.world.trees.nearest(x, z, 9)) return false
    for (let a = 0; a < 8; a++) if (o.map.waterAt(x + Math.cos(a * Math.PI / 4) * 20, z + Math.sin(a * Math.PI / 4) * 20) !== null) return false
    let hit = false
    pw.world.intersectionsWithShape({ x, y: y + 2, z }, { x: 0, y: 0, z: 0, w: 1 }, box, (col) => { const p = col.parent(); if (p?.isDynamic() || p?.isKinematic()) return true; hit = true; return false }, undefined, solid)
    return !hit
  }
  for (let r = 20; r < 800; r += 6) for (let k = 0; k < 36; k++) { const x = c.x + Math.cos(k * Math.PI / 18) * r, z = c.z + Math.sin(k * Math.PI / 18) * r; if (ok(x, z)) return { x, z } }
  return null
})
if (!check(!!spot, `a flat, clear spot found (${spot ? [Math.round(spot.x), Math.round(spot.z)] : '—'})`)) process.exit(1)
// Ravi's car at the spot facing east (heading −π/2); Asha's `back` m south of it, facing north — square at his side
const H_R = -Math.PI / 2, H_A = 0
const setUp = async (back) => {
  // (in their cars: on foot from the last case → F)
  for (const P of [A, R]) if (await P.evaluate(() => window.__oth.onFoot)) { await P.evaluate(() => { const o = window.__oth, c = o.car, h = c.sim.heading; o.hero.appear(c.pos.x - Math.cos(h) * 2.2, c.pos.z + Math.sin(h) * 2.2, h) }); await sleep(500); await P.evaluate(() => window.__oth.foot()); await P.waitForFunction(() => !window.__oth.onFoot, { timeout: 15000 }).catch(() => {}) }
  for (const P of [A, R]) await P.evaluate(() => { const d = window.__oth.car.damage; if (d && !d.whole) d.repair(); window.__oth.car.peakDv = 0 })
  // (hers first, back off his spot — then his: his car never set down where hers is drawn on his screen)
  await A.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.h) }, { x: spot.x, z: spot.z + back, h: H_A })
  await sleep(1500)
  await R.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.h) }, { ...spot, h: H_R })
  await sleep(4500)
}
// ---------------------------------------------------------------------------------------- the watch
/** Each page, every frame for `ms`: its own car's and the other's drawn car's height over the ground, upright, up speed. */
const watch = (P, ms) => P.evaluate((ms) => new Promise((res) => {
  const o = window.__oth, out = { own: { top: 0, low: 1, vy: 0 }, other: { top: 0, low: 1, vy: 0 } }, t0 = performance.now()
  let lastY = null
  const f = () => {
    const c = o.car, q = c.root.quaternion, b = c.sim.body, v = b.linvel()
    out.own.top = Math.max(out.own.top, c.pos.y - o.height(c.pos.x, c.pos.z)); out.own.low = Math.min(out.own.low, 1 - 2 * (q.x * q.x + q.z * q.z)); out.own.vy = Math.max(out.own.vy, v.y)
    for (const a of o.coop.remotes.avatars.values()) {
      if (!a.car?.root?.visible) continue
      const p = a.car.root.position, qq = a.car.root.quaternion
      const h = p.y - o.height(p.x, p.z)
      out.other.top = Math.max(out.other.top, h); out.other.low = Math.min(out.other.low, 1 - 2 * (qq.x * qq.x + qq.z * qq.z))
      if (lastY !== null) out.other.vy = Math.max(out.other.vy, (p.y - lastY) * 60)
      lastY = p.y
    }
    if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(out)
  }
  requestAnimationFrame(f)
}), ms)
const r2 = (x) => +x.toFixed(2)
/** Sets both off: hers at `va` m/s along her heading; his at `vr` along his (a heading given, m/s) — no gas, a clean
 *  blow; watched on both screens for 3 s */
const go = async (label, { back, ha, hr, ax = 0, va, vr, swap = false }) => {
  for (const P of [A, R]) await P.evaluate(() => { const d = window.__oth.car.damage; if (d && !d.whole) d.repair() })
  const at = (P, s) => P.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.h) }, s)
  if (!swap) { await at(A, { x: spot.x + ax, z: spot.z + back, h: ha }); await sleep(1500); await at(R, { ...spot, h: hr }) }
  // (she crossing east from `back`·0.4 m west of where he'll meet her; he `back` m south)
  else { await at(A, { x: spot.x - (va ? va * back / vr : 0), z: spot.z, h: ha }); await sleep(1500); await at(R, { x: spot.x, z: spot.z + back, h: hr }) }
  await sleep(4500)
  const shoot = (P, v) => P.evaluate((v) => { const o = window.__oth, b = o.car.sim.body, h = o.car.sim.heading; b.setLinvel({ x: -Math.sin(h) * v, y: 0, z: -Math.cos(h) * v }, true) }, v)
  const wA = watch(A, 3000), wR = watch(R, 3000)
  await Promise.all([shoot(A, va), vr ? shoot(R, vr) : null])
  const [a, r] = await Promise.all([wA, wR])
  const worst = Math.max(a.own.top, a.other.top, r.own.top, r.other.top), tilt = Math.min(a.own.low, a.other.low, r.own.low, r.other.low)
  console.log(`   ${label}: on HER screen — hers ${r2(a.own.top)} m up, upright ≥ ${r2(a.own.low)}; his drawn ${r2(a.other.top)} m up, ≥ ${r2(a.other.low)}, up at ${r2(a.other.vy)} m/s`)
  console.log(`   ${' '.repeat(label.length)}  on HIS screen — his ${r2(r.own.top)} m up, upright ≥ ${r2(r.own.low)}, up at ${r2(r.own.vy)} m/s; hers drawn ${r2(r.other.top)} m up, ≥ ${r2(r.other.low)}, up at ${r2(r.other.vy)} m/s`)
  check(worst < 1.5 && tilt > 0.7, `${label}: no car thrown on either screen (highest ${r2(worst)} m, least upright ${r2(tilt)})`)
}
// (SLOW=4: Ravi's a phone — his CPU slowed 4×, the 2026-12-13 report's other player a Mali phone at 60 fps)
if (process.env.SLOW) { const s = await R.target().createCDPSession(); await s.send('Emulation.setCPUThrottlingRate', { rate: +process.env.SLOW }); console.log(`   (Ravi's CPU slowed ${process.env.SLOW}×)`) }
// (she is south of his spot facing north (heading 0 = −z): `back` m off; heading π: facing south)
console.log('\n— a T-bone at 90 km/h, his car standing —')
await go('T-bone 90', { back: 40, ha: 0, hr: -Math.PI / 2, va: 25, vr: 0 })
console.log('\n— head-on, both moving (50 + 50 km/h) —')
await go('head-on', { back: 36, ha: 0, hr: Math.PI, va: 14, vr: 14 })
console.log('\n— T-bone, both moving (70 km/h into him crossing at 40) —')
await go('crossing', { back: 30, ha: 0, hr: -Math.PI / 2, ax: 17, va: 19, vr: 11 })
console.log('\n— into his back at 80 km/h, him going away at 20 —')
await go('rear-end', { back: 30, ha: 0, hr: 0, va: 22, vr: 5.5 })
// HE DRIVES INTO HER (the user's: "another player collided into my car") — her car crossing in front of his, and
// standing; his game the one that strikes
console.log('\n— he drives into her at 80 km/h as she crosses at 40 —')
await go('he hits her crossing', { back: 30, ha: -Math.PI / 2, hr: 0, ax: 0, va: 11, vr: 22, swap: true })
console.log('\n— he drives into her standing, at 100 km/h —')
await go('he hits her standing', { back: 40, ha: -Math.PI / 2, hr: 0, va: 0, vr: 28, swap: true })
console.log('\n— head-on at 80 + 80 —')
await go('head-on fast', { back: 50, ha: 0, hr: Math.PI, va: 22, vr: 22 })
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
