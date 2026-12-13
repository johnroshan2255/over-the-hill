// coopram4.mjs [outDir] — FOUR PLAYERS, FOUR DIFFERENT CARS, RAMMING EACH OTHER (2026-12-11 — the user: "we can't
// predict what car others use, so check it with different cars: 4 people in a room with 4 different cars attacking
// each other" — docs/PUSH.md). One room, four players, each in another car (CARS — a light one, heavy ones, a van):
//   ROUND ROBIN — each in turn sent at the next one's side at 43 km/h (its speed set, no gas), the other two parked
//     18 m off, watching:
//       the struck car pushed on its own screen (≥ 1 m × (2k)², k = the rammer's weight ÷ both)
//       on EVERY other screen it ends where its own game has it (≤ 1.5 m)
//       the rammer and the struck both dented; neither thrown (≤ 1.2 m over the ground, upright)
//   THE MELEE — all four from 11 m at the middle, W held 4 s, then left 5 s:
//       nobody thrown (≤ 1.5 m over the ground at the end, on their wheels), every position a number
//       every car, on every other screen, where its own game has it (≤ 2 m)
//       the frames, each player's, against what the pile cost as walls (Q=push=0); no page errors
// Needs the server and the dev server (coopsuite.sh coopram4).   env: PORT (5200), CARS (four ids, commas), Q
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/coopram4'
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
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--enable-precise-memory-info', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(`[${who}] ${e.message}`) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&save=0&hour=14&sound=0&tips=0&tour=0&solorace=0${car ? `&car=${car}` : ''}${process.env.Q ? `&${process.env.Q}` : ''}`, { waitUntil: 'load' })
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
const CARS = (process.env.CARS || 'offroader,scoutling,boar,wagon63').split(',')
const NAMES = ['Asha', 'Ravi', 'Meera', 'Kiran']
const accts = []
for (const n of NAMES) accts.push(await api('POST', '/v1/players', { name: n }))
const W = await api('POST', '/v1/worlds', { name: 'Ram of four', visibility: 'invite' }, accts[0].token)
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const P = []
for (let i = 0; i < 4; i++) P.push(await direct(accts[i], W.id, NAMES[i], CARS[i]))
await sleep(3000)
const sid = [], mass = []
for (const p of P) { sid.push(await p.evaluate(() => window.__oth.coop.session.me.sid)); mass.push(await p.evaluate(() => window.__oth.car.sim.body.mass())) }
console.log(NAMES.map((n, i) => `${n}: ${CARS[i]} ${Math.round(mass[i])} kg`).join('; '))
check(new Set(sid).size === 4, `four players in the room (${sid.join(', ')})`)
const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)], RR = [-F[1], F[0]]
for (let i = 0; i < 4; i++) await P[i].evaluate((b) => { const o = window.__oth; o.car.physics.follow(b.x, b.z); o.car.placeAt(b.x, b.z, b.h) }, { x: CAR.x + F[0] * (50 - i * 9) + RR[0] * 8, z: CAR.z + F[1] * (50 - i * 9) + RR[1] * 8, h: CAR.h })
await sleep(5000)
const spot = await P[0].evaluate(async () => {
  const o = window.__oth, pw = o.physics.pw, R = pw.R, PW = await import('/src/physics/PhysicsWorld.ts'), G = PW.Groups, c = o.car.pos
  const box = new R.Cuboid(12, 2, 12), solid = PW.group(0xffff, G.Static | G.StaticMesh | G.Place)
  const ok = (x, z) => {
    const y = o.height(x, z); let lo = y, hi = y
    for (let a = 0; a < 12; a++) for (const r of [5, 10, 14]) { const h = o.height(x + Math.cos(a * Math.PI / 6) * r, z + Math.sin(a * Math.PI / 6) * r); lo = Math.min(lo, h); hi = Math.max(hi, h) }
    if (hi - lo > 0.6) return false
    // (no tree within 9 m — the trees' own list: the physics holds only those near the car — coopram.mjs, 2026-12-13)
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
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const place = (p, x, z, h) => p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.h); const d = o.car.damage; if (d && !d.whole) d.repair() }, { x, z, h })
/** player i's car: on its own screen, and as each other screen draws it */
const own = (i) => P[i].evaluate(() => { const o = window.__oth, c = o.car, q = c.root.quaternion; return { x: c.pos.x, z: c.pos.z, y: c.pos.y - o.height(c.pos.x, c.pos.z), up: 1 - 2 * (q.x * q.x + q.z * q.z), whole: c.damage ? c.damage.whole : null, kmh: c.speedKmh } })
const drawn = (i, on) => P[on].evaluate((s) => { const a = window.__oth.coop.remotes.avatars.get(s), p = a?.car.root.position; return p ? { x: p.x, z: p.z } : null }, sid[i])
const apart = async (i) => { const o = await own(i); let worst = 0, seen = 0; for (let j = 0; j < 4; j++) if (j !== i) { const d = await drawn(i, j); if (d) { seen++; worst = Math.max(worst, dist(o, d)) } } return { worst, seen } }
const send = (p, v, ms) => p.evaluate((v, ms) => new Promise((res) => {
  const o = window.__oth, b = o.car.sim.body, out = []
  b.setLinvel({ x: 0, y: 0, z: -v }, true)
  const t0 = performance.now()
  const f = () => { const c = o.car, q = c.root.quaternion; out.push([+(c.pos.y - o.height(c.pos.x, c.pos.z)).toFixed(2), +(1 - 2 * (q.x * q.x + q.z * q.z)).toFixed(2)]); if (performance.now() - t0 < ms) setTimeout(f, 50); else res(out) }
  f()
}), v, ms)

const open = []
for (const p of P) open.push((await frames(p, 1500)).p95)

// ------------------------------------------------------------------ the round robin
for (let i = 0; i < 4; i++) {
  const v = (i + 1) % 4, by = [0, 1, 2, 3].filter((j) => j !== i && j !== v)
  const k = mass[i] / (mass[i] + mass[v]), need = Math.min(1, (2 * k) ** 2)
  console.log(`\n— ${NAMES[i]} (${CARS[i]}) rams ${NAMES[v]} (${CARS[v]}) at 43 km/h — k ${k.toFixed(2)} —`)
  // (the rammer first, back off the spot; the watchers; then the struck — never set down where another is drawn)
  await place(P[i], spot.x, spot.z + 10, 0)
  await place(P[by[0]], spot.x - 18, spot.z - 4, 0); await place(P[by[1]], spot.x + 18, spot.z - 4, 0)
  await sleep(1500)
  await place(P[v], spot.x, spot.z, -Math.PI / 2)
  await sleep(5000)
  const v0 = await own(v)
  const tr = await send(P[i], 12, 2500)
  await sleep(2500)
  const v1 = await own(v), a1 = await own(i), ap = await apart(v)
  const top = Math.max(...tr.map((s) => s[0])), low = Math.min(...tr.map((s) => s[1]))
  console.log(`   ${NAMES[v]}'s car moved ${dist(v0, v1).toFixed(2)} m on its own screen; on the other ${ap.seen} screens at most ${ap.worst.toFixed(2)} m from there; the rammer at most ${top} m over the ground, least upright ${low}`)
  check(dist(v0, v1) >= need, `${NAMES[v]}'s car pushed (${dist(v0, v1).toFixed(2)} m, ≥ ${need.toFixed(2)})`)
  check(ap.seen === 3 && ap.worst <= 1.5, `where its game has it on all three other screens (${ap.worst.toFixed(2)} m, seen on ${ap.seen})`)
  check(v1.whole === false && a1.whole === false, `both dented (${NAMES[v]} whole: ${v1.whole}, ${NAMES[i]}: ${a1.whole})`)
  check(top < 1.2 && low > 0.8 && v1.y < 1.2 && v1.up > 0.8 && a1.up > 0.8, 'neither thrown')
}

// ------------------------------------------------------------------ the melee
console.log('\n— the melee: all four at the middle, W for 4 s —')
const at = [[0, 11, 0], [11, 0, Math.PI / 2], [0, -11, Math.PI], [-11, 0, -Math.PI / 2]]
for (let i = 0; i < 4; i++) { await place(P[i], spot.x + at[i][0], spot.z + at[i][1], at[i][2]); await sleep(1200) }
await sleep(4000)
for (const p of P) await p.keyboard.down('KeyW')
const fr = await Promise.all(P.map((p) => frames(p, 4000)))
for (const p of P) await p.keyboard.up('KeyW')
await sleep(5000)
let thrown = 0, off = 0, nan = 0, whole = 0
for (let i = 0; i < 4; i++) {
  const o = await own(i), ap = await apart(i)
  if (!Number.isFinite(o.x + o.y + o.z)) nan++
  if (o.y > 1.5 || o.up < 0.5) thrown++
  if (ap.seen !== 3 || ap.worst > 2) off++
  if (o.whole !== false) whole++
  console.log(`   ${NAMES[i]}: ${o.y.toFixed(2)} m over the ground, upright ${o.up.toFixed(2)}, dented ${o.whole === false}; on the other screens at most ${ap.worst.toFixed(2)} m off; frames p95 ${fr[i].p95} ms (open ${open[i]})`)
}
check(nan === 0, 'every position a number')
check(thrown === 0, `nobody thrown (${thrown})`)
check(off === 0, `every car where its game has it on every screen (${off} off)`)
check(whole <= 1, `the cars dented (${4 - whole} of 4)`)
// (four cars piled on each other, four browsers on one machine: the pile's own cost — measured WITHOUT the push,
//  `Q=push=0`, p95 17–67 ms a player over two runs (mean 42); with it 17–50 (mean 31) — docs/PUSH.md §4. The
//  mark is that A/B's: never worse than the walls were)
check(fr.every((f) => f.p95 <= 70), `the frames in the pile no worse than as walls — p95/open ${fr.map((f, i) => `${f.p95}/${open[i]}`).join(' ')} ms (as walls, Q=push=0: 17–67)`)
// ------------------------------------------------------------------ nothing builds up (the user: "check any build-up
// is happening and filling up RAM"): MELEES more piles (3), the physics world's bodies and colliders and the JS heap
// after a full GC on each player's page, after the first pile and after the last
const MELEES = +(process.env.MELEES ?? 3)
if (MELEES > 0) {
  console.log(`\n— ${MELEES} more piles: what is kept —`)
  const cdps = await Promise.all(P.map(async (p) => { const c = await p.createCDPSession(); await c.send('HeapProfiler.enable'); return c }))
  const mem = async (i) => { await cdps[i].send('HeapProfiler.collectGarbage'); await cdps[i].send('HeapProfiler.collectGarbage'); return P[i].evaluate(() => { const o = window.__oth, w = o.physics.pw.world; return { bodies: w.bodies.len(), colliders: w.colliders.len(), heap: Math.round(performance.memory.usedJSHeapSize / 1e6) } }) }
  const pile = async () => {
    for (let i = 0; i < 4; i++) { await place(P[i], spot.x + at[i][0], spot.z + at[i][1], at[i][2]); await sleep(1200) }
    await sleep(2500)
    for (const p of P) await p.keyboard.down('KeyW')
    await sleep(4000)
    for (const p of P) await p.keyboard.up('KeyW')
    await sleep(4000)
  }
  await pile()
  const m0 = []; for (let i = 0; i < 4; i++) m0.push(await mem(i))
  for (let k = 1; k < MELEES; k++) await pile()
  for (let i = 0; i < 4; i++) await place(P[i], spot.x + at[i][0], spot.z + at[i][1], at[i][2])
  await pile()
  const m1 = []; for (let i = 0; i < 4; i++) m1.push(await mem(i))
  for (let i = 0; i < 4; i++) console.log(`   ${NAMES[i]}: bodies ${m0[i].bodies} → ${m1[i].bodies}, colliders ${m0[i].colliders} → ${m1[i].colliders}, heap after GC ${m0[i].heap} → ${m1[i].heap} MB`)
  // (DBG=1: every body on each screen — its kind, where, its colliders — to name what was kept)
  if (process.env.DBG) for (let i = 0; i < 4; i++) console.log(`   ${NAMES[i]}'s bodies: ` + await P[i].evaluate(() => { const o = window.__oth, w = o.physics.pw.world, me = o.car?.pos, out = []; w.bodies.forEach((b) => { const t = b.translation(), d = me ? Math.hypot(t.x - me.x, t.z - me.z) : 0; out.push(`${['D', 'F', 'Kp', 'Kv'][b.bodyType()] ?? b.bodyType()}${b.isEnabled() ? '' : '(off)'} ${d.toFixed(0)}m c${b.numColliders()} m${b.mass().toFixed(0)}`) }); return out.sort().join(' | ') }))
  check(m1.every((m, i) => m.bodies <= m0[i].bodies + 2 && m.colliders <= m0[i].colliders + 40), 'no body or collider left behind on any screen')
  check(m1.every((m, i) => m.heap <= m0[i].heap + 10), `the JS heap level on every screen (${m1.map((m, i) => m.heap - m0[i].heap).join(', ')} MB)`)
}
for (let i = 0; i < 4; i++) await P[i].screenshot({ path: `${dir}/${NAMES[i].toLowerCase()}.png` })
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
