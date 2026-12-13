// coopram.mjs [outDir] — ANOTHER PLAYER'S CAR RAMMED AND PUSHED, IN CO-OP (2026-12-11 — the user: "on a hill I want to
// hit his car for fun like in a real GTA game and push his car, budge it, give damage" — docs/PUSH.md). Two players in
// one room, on open flat ground; Asha's car is sent at Ravi's (its speed set, no gas — a clean blow), then pushed:
//   1  T-BONE at 32 km/h, Ravi in his car, stopped: on HIS screen his car is pushed (≥ 1 m); on HERS it is drawn pushed
//      at once (≥ 1 m) and ends where his game has it (≤ 1.5 m); hers is NOT stopped dead (a wall's blow: ~0 km/h after)
//   2  RAMMED at 54 km/h: both cars dented (each its own game's crash watch); neither thrown (≤ 1.2 m over the ground,
//      upright)
//   3  HELD AGAINST IT (W for 4 s, nose on his side): his car shoved along (≥ 2 m), hers still moving
//   4  HIS CAR PARKED, he on foot beside it: rammed at 25 km/h — it comes live and is pushed (≥ 0.5 m on his screen)
//   5  the frames: Asha's rAF p95 pushing against the open
// `Q=push=0` (the A/B): as before — the cars walls to each other (1 and 3 fail there, as they should).
// Needs the server (cd backend && cargo run --release) and the dev server.   env: PORT (5200), Q, CARA / CARB (each
// player's car — the marks scaled by the two weights)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopram'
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
/** where Ravi's car is — on his screen (his own) and on hers (as drawn) */
const ravis = async () => ({
  own: await R.evaluate(() => { const c = window.__oth.car, q = c.root.quaternion; return { x: c.pos.x, z: c.pos.z, y: c.pos.y - window.__oth.height(c.pos.x, c.pos.z), up: 1 - 2 * (q.x * q.x + q.z * q.z), whole: c.damage ? c.damage.whole : null } }),
  drawn: await A.evaluate((sid) => { const a = window.__oth.coop.remotes.avatars.get(sid), p = a?.car.root.position; return p ? { x: p.x, z: p.z, on: a.pr.on } : null }, sidR),
})
const ashas = () => A.evaluate(() => { const c = window.__oth.car, q = c.root.quaternion; return { x: c.pos.x, z: c.pos.z, kmh: c.speedKmh, y: c.pos.y - window.__oth.height(c.pos.x, c.pos.z), up: 1 - 2 * (q.x * q.x + q.z * q.z), whole: c.damage ? c.damage.whole : null, pushed: { ...c.pushed } } })
/** Asha's car sent AT HIS — turned to face it from where hers stands (set down a few metres aside when something
 *  stood on its place: a Powerline went past a Bronc's nose) — at v m/s (no gas: a clean blow); her speed and height
 *  every 50 ms for ms */
const send = async (v, ms) => { const T = await R.evaluate(() => { const c = window.__oth.car.pos; return { x: c.x, z: c.z } }); return A.evaluate((v, ms, T) => new Promise((res) => {
  const o = window.__oth, b = o.car.sim.body, out = [], t = b.translation()
  const dx = T.x - t.x, dz = T.z - t.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d, yaw = Math.atan2(-ux, -uz)
  b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true)
  b.setLinvel({ x: ux * v, y: 0, z: uz * v }, true)
  const t0 = performance.now()
  const f = () => { const c = o.car, q = c.root.quaternion, lv = b.linvel(); out.push([Math.round(performance.now() - t0), +c.speedKmh.toFixed(1), +((lv.x * ux + lv.z * uz) * 3.6).toFixed(1), +(c.pos.y - o.height(c.pos.x, c.pos.z)).toFixed(2), +(1 - 2 * (q.x * q.x + q.z * q.z)).toFixed(2)]); if (performance.now() - t0 < ms) setTimeout(f, 50); else res(out) }
  f()
}), v, ms, T) }
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// ------------------------------------------------------------------ 1 T-bone at 32 km/h
console.log('\n— 1 · T-bone at 32 km/h, Ravi in his car —')
await setUp(8)
let r0 = await ravis()
const open = await frames(A, 1500)
const rtr = process.env.DBG ? R.evaluate(() => new Promise((res) => { const o = window.__oth, out = [], t0 = performance.now(); const f = () => { const c = o.car, b = c.sim.body, v = b.linvel(), fw = c.sim.axes().f; out.push([Math.round(performance.now() - t0), +c.speedKmh.toFixed(1), +((v.x * fw[0] + v.z * fw[2]) * 3.6).toFixed(1), +c.sim.heading.toFixed(2), +c.sim.controls.throttle.toFixed(2), c.shovesIn, b.isDynamic() ? 'D' : 'K', +b.angvel().y.toFixed(2)]); if (performance.now() - t0 < 4500) setTimeout(f, 150); else res(out) }; f() })) : null
for (const P of [A, R]) await P.evaluate(() => { window.__gaps.length = 0 })
// (BUSY=1: each page's CPU profile round the first blow; the stretches of work over 12 ms without a break — a long
//  frame — and what they were spent on, inclusive)
const busyProf = process.env.BUSY ? await Promise.all([A, R].map(async (P) => { const s = await P.target().createCDPSession(); await s.send('Profiler.enable'); await s.send('Profiler.setSamplingInterval', { interval: 100 }); await s.send('Profiler.start'); return s })) : null
const tr = await send(9, 2500)
if (busyProf) for (const [i, cdp] of busyProf.entries()) {
  const { profile } = await cdp.send('Profiler.stop')
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
  for (const n of profile.nodes) for (const ch of n.children ?? []) parent.set(ch, n.id)
  const key = (n) => { const fr = n.callFrame; return `${fr.functionName || '(anon)'} ${(fr.url || '').split('/').pop().split('?')[0]}:${fr.lineNumber + 1}` }
  const idle = (id) => /^\((idle|program)\)$/.test(byId.get(id).callFrame.functionName)
  const runs = []; let cur = null
  profile.samples.forEach((id, k) => { const d = profile.timeDeltas[k] ?? 0; if (idle(id)) { if (cur) { runs.push(cur); cur = null } return } (cur ??= { ms: 0, ids: [] }); cur.ms += d / 1000; cur.ids.push([id, d]) })
  if (cur) runs.push(cur)
  const long = runs.filter((r) => r.ms > 12)
  console.log(`   ${i ? 'Ravi' : 'Asha'}: ${long.length} stretches of work over 12 ms: ${long.map((r) => r.ms.toFixed(0)).join(' ')} ms`)
  for (const r of long.sort((a, b) => b.ms - a.ms).slice(0, 3)) {
    const incl = new Map()
    for (const [id, d] of r.ids) { const seen = new Set(); let n = id; while (n != null) { const k = key(byId.get(n)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + d) } n = parent.get(n) } }
    console.log(`     — a stretch of ${r.ms.toFixed(1)} ms:`)
    for (const [k, v] of [...incl].filter(([k]) => !/^\(root\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(`        ${(v / 1000).toFixed(1).padStart(5)}  ${k}`)
  }
}
// (the longest frames on each screen round the first blow — a stall there is what a player feels: 2026-12-13, the user's
//  1 % lows of 31–67 fps in co-op at 140)
for (const [P, who] of [[A, 'Asha (hitting)'], [R, 'Ravi (hit)']]) { const g = await P.evaluate(() => window.__gaps.slice(1)); console.log(`   ${who}: the longest frames round the first blow ${[...g].sort((x, y) => y - x).slice(0, 6).map((x) => x.toFixed(0)).join(' ')} ms (of ${g.length})`) }
const hit = tr.findIndex((s, i) => i > 0 && s[1] < tr[i - 1][1] - 3)
// (her speed along her way just after it: the most in the 50–200 ms after — a wall's leaves ~0. A light car into a
//  heavy one — k under 0.45 — keeps its quarter of its speed for a step or three, then the truck's brakes are its
//  own to push against, and it has not the weight: stopped within 50 ms, as it would be — not asked of it; that the
//  truck MOVED is)
const after = hit >= 0 ? Math.max(...tr.slice(hit + 1, hit + 4).map((s) => s[2])) : null
await sleep(1500)
let r1 = await ravis()
console.log(`   Asha's speed: ${tr.filter((_, i) => i % 4 === 0).map((s) => s[1]).join(' ')} km/h — after the blow ${after}`)
if (process.env.DBG) console.log('   ' + JSON.stringify(tr.slice(Math.max(0, hit - 3), hit + 14)))
if (rtr) console.log('   ravi [ms, km/h, along his nose, heading, throttle, shoves in, body, yaw rate]: ' + JSON.stringify(await rtr))
console.log(`   Ravi's car on his screen moved ${dist(r0.own, r1.own).toFixed(2)} m; drawn on hers ${r0.drawn && r1.drawn ? dist(r0.drawn, r1.drawn).toFixed(2) : '—'} m; the two ${r1.drawn ? dist(r1.own, r1.drawn).toFixed(2) : '—'} m apart`)
check(dist(r0.own, r1.own) >= 1 * S2, `his car pushed on his screen (${dist(r0.own, r1.own).toFixed(2)} m)`)
check(!!r1.drawn && dist(r0.drawn, r1.drawn) >= 1 * S2, `drawn pushed on hers (${r1.drawn ? dist(r0.drawn, r1.drawn).toFixed(2) : '—'} m)`)
check(!!r1.drawn && dist(r1.own, r1.drawn) <= 1.5, `where his game has it on hers, within 1.5 m (${r1.drawn ? dist(r1.own, r1.drawn).toFixed(2) : '—'} m)`)
if (K >= 0.45) check(after !== null && after > 6 * S1, `hers not stopped dead by it (${after} km/h after the blow — a wall's: ~0)`)
else console.log(`   (hers, the lighter by far: ${after} km/h after the blow)`)

// ------------------------------------------------------------------ 2 rammed at 54 km/h
console.log('\n— 2 · rammed at 54 km/h —')
await setUp(22)
r0 = await ravis()
const seen = () => A.evaluate((sid) => { const o = window.__oth, a = o.coop.remotes.avatars.get(sid), p = a.car.root.position, sb = a.solidCar?.body, t = sb?.translation(); return { own: [o.car.pos.x, o.car.pos.z].map((v) => +v.toFixed(1)), drawn: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), on: a.car.root.userData.on, solid: t ? [t.x, t.y, t.z].map((v) => +v.toFixed(1)) : null, colliders: sb ? sb.numColliders() : 0, enabled: sb ? sb.isEnabled() : null, pr: { on: a.pr.on, dx: +a.pr.dx.toFixed(2), dz: +a.pr.dz.toFixed(2) }, kind: a.r?.kind ?? null, shape: !!a.car.shape, id: a.car.id } }, sidR)
if (process.env.DBG) console.log('   on her screen before: ' + JSON.stringify(await seen()) + ' — his own: ' + JSON.stringify([r0.own.x, r0.own.z].map((v) => +v.toFixed(1))))
// (TR2=1: his car on his own screen through the blow, every 40 ms — [ms, km/h across the ground, up m/s, its roll rate
//  rad/s, upright, over the ground m, shoves made up so far, contacts with her solid])
const rtr2 = process.env.TR2 ? R.evaluate(() => new Promise((res) => { const o = window.__oth, out = [], t0 = performance.now(); const f = () => { const c = o.car, b = c.sim.body, v = b.linvel(), w = b.angvel(), fw = c.sim.axes().f, q = c.root.quaternion; let n = 0; const pw = o.physics.pw; for (let i = 0; i < b.numColliders(); i++) pw.world.contactPairsWith(b.collider(i), (c2) => { if (c2.parent()?.isKinematic()) n++ }); out.push([Math.round(performance.now() - t0), +(Math.hypot(v.x, v.z) * 3.6).toFixed(1), +v.y.toFixed(2), +(w.x * fw[0] + w.y * fw[1] + w.z * fw[2]).toFixed(2), +(1 - 2 * (q.x * q.x + q.z * q.z)).toFixed(2), +(c.pos.y - o.height(c.pos.x, c.pos.z)).toFixed(2), c.shovesIn, n]); if (performance.now() - t0 < 3000) setTimeout(f, 40); else res(out) }; f() })) : null
const tr2 = await send(15, 2500)
if (rtr2) { const t = await rtr2, i0 = Math.max(0, t.findIndex((s) => s[1] > 1 || s[7] > 0) - 2); console.log('   his [ms, km/h, up, roll rate, upright, over, shoves in, kin contacts]: ' + JSON.stringify(t.slice(i0, i0 + 30))) }
if (process.env.DBG) console.log('   on her screen after: ' + JSON.stringify(await seen()))
await sleep(1500)
r1 = await ravis()
const a2 = await ashas()
console.log(`   shoves: told by Asha ${await A.evaluate(() => window.__oth.coop.remotes.shovesOut)}, made up on Ravi's ${await R.evaluate(() => window.__oth.car.shovesIn)}`)
const top = Math.max(...tr2.map((s) => s[3])), low = Math.min(...tr2.map((s) => s[4]))
if (process.env.DBG) console.log('   her speed: ' + tr2.filter((_, i) => i % 3 === 0).map((s) => s[2]).join(' ') + `; she ${dist(a2, r1.own).toFixed(1)} m from his car at the end`)
console.log(`   his car moved ${dist(r0.own, r1.own).toFixed(2)} m; hers at most ${top} m over the ground, least upright ${low}; his ${r1.own.y.toFixed(2)} m over it, upright ${r1.own.up.toFixed(2)}; pushes ${a2.pushed.steps} steps, the most ${a2.pushed.peak.toFixed(2)} m/s`)
check(a2.whole === false && r1.own.whole === false, `both dented (hers whole: ${a2.whole}, his: ${r1.own.whole})`)
check(top < 1.2 && low > 0.8 && r1.own.y < 1.2 && r1.own.up > 0.8, 'neither thrown (≤ 1.2 m over the ground, upright)')
check(dist(r0.own, r1.own) >= 2 * S2, `his car knocked along (${dist(r0.own, r1.own).toFixed(2)} m)`)

// ------------------------------------------------------------------ 3 held against it
console.log('\n— 3 · held against it, W for 4 s —')
await setUp(7)
r0 = await ravis()
const tr3 = process.env.DBG ? Promise.all([A, R].map((P) => P.evaluate(() => new Promise((res) => { const o = window.__oth, out = [], t0 = performance.now(); const f = () => { const c = o.car; out.push([Math.round(performance.now() - t0), +c.pos.x.toFixed(1), +c.pos.z.toFixed(1), +c.speedKmh.toFixed(1)]); if (performance.now() - t0 < 5000) setTimeout(f, 250); else res(out) }; f() })))) : null
// (PROF=1: Asha's CPU profile while she pushes, and the same drive with his car out of the way — where the frame goes,
//  by function, time inclusive of what it calls)
const profOf = async (label, run) => {
  const cdp = await A.target().createCDPSession()
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start')
  const r = await run()
  const { profile } = await cdp.send('Profiler.stop')
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const key = (n) => { const f = n.callFrame; return `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop().split('?')[0]}:${f.lineNumber + 1}` }
  const incl = new Map(), dt = profile.timeDeltas; let busy = 0
  profile.samples.forEach((id, i) => {
    const n0 = byId.get(id); if (/^\((idle|program|garbage collector)\)$/.test(n0.callFrame.functionName)) { if (n0.callFrame.functionName === '(garbage collector)') { incl.set('GC', (incl.get('GC') ?? 0) + (dt[i] ?? 0)); busy += dt[i] ?? 0 } return }
    busy += dt[i] ?? 0
    const seen = new Set(); let n = id
    while (n != null) { const k = key(byId.get(n)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + (dt[i] ?? 0)) } n = parent.get(n) }
  })
  console.log(`   PROFILE ${label}: JS busy ${(busy / 1000).toFixed(0)} ms of ${(dt.reduce((a, b) => a + b, 0) / 1000).toFixed(0)}`)
  for (const [k, v] of [...incl].filter(([k]) => !/^\(root\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log(`     ${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`)
  return r
}
if (process.env.PROF) {
  // (the same drive, his car 300 m off: what driving costs by itself)
  await R.evaluate(() => { const o = window.__oth, c = o.car; o.car.physics.follow(c.pos.x + 300, c.pos.z); c.placeAt(c.pos.x + 300, c.pos.z, 0) })
  await sleep(2500)
  await A.keyboard.down('KeyW')
  const free = await profOf('driving, nothing near', () => frames(A, 4000))
  await A.keyboard.up('KeyW')
  console.log(`   frames driving alone p50 ${free.p50} p95 ${free.p95}`)
  await setUp(7)
  r0 = await ravis()
}
await A.keyboard.down('KeyW')
const hold = process.env.PROF ? await profOf('pushing', () => frames(A, 4000)) : await frames(A, 4000)
const a3 = await ashas()
await A.keyboard.up('KeyW')
await sleep(1500)
r1 = await ravis()
if (tr3) { const [ta, trr] = await tr3; console.log('   asha', JSON.stringify(ta)); console.log('   ravi', JSON.stringify(trr)) }
console.log(`   his car shoved ${dist(r0.own, r1.own).toFixed(2)} m (drawn on hers ${r1.drawn ? dist(r0.drawn, r1.drawn).toFixed(2) : '—'}); hers at ${a3.kmh.toFixed(1)} km/h at the end; frames p95 ${hold.p95} ms pushing, ${open.p95} in the open`)
// (a car well lighter than the one it leans on — k under 0.45 — has not the grip to shove it standing on its brakes:
//  it budges it and stalls, as it would)
if (K >= 0.45) {
  check(dist(r0.own, r1.own) >= 2 * S1, `pushed along (${dist(r0.own, r1.own).toFixed(2)} m)`)
  check(a3.kmh > 2, `hers still moving as it pushes (${a3.kmh.toFixed(1)} km/h)`)
} else check(dist(r0.own, r1.own) >= 0.3, `the heavier car budged (${dist(r0.own, r1.own).toFixed(2)} m — the light one stalls on it at ${a3.kmh.toFixed(1)} km/h)`)
check(hold.p95 <= open.p95 * 1.5 + 2, `no cost to the frame (p95 ${hold.p95} pushing vs ${open.p95})`)

// ------------------------------------------------------------------ 4 his car parked
console.log('\n— 4 · his car parked, rammed at 25 km/h —')
await setUp(12)
await R.evaluate(() => window.__oth.foot())
await R.waitForFunction(() => window.__oth.onFoot, { timeout: 15000 })
// (he walks off 8 m — out of the way)
await R.evaluate(() => { const o = window.__oth, c = o.car; o.hero.appear(c.pos.x + 9, c.pos.z - 4, 0) })
await sleep(4000)
r0 = await ravis()
await send(7, 2500)
await sleep(2000)
r1 = await ravis()
console.log(`   his parked car moved ${dist(r0.own, r1.own).toFixed(2)} m on his screen; drawn on hers ${r1.drawn && r0.drawn ? dist(r0.drawn, r1.drawn).toFixed(2) : '—'} m`)
check(dist(r0.own, r1.own) >= 0.5 * S2, `the parked car pushed (${dist(r0.own, r1.own).toFixed(2)} m)`)
await A.screenshot({ path: `${dir}/asha.png` }); await R.screenshot({ path: `${dir}/ravi.png` })

check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
