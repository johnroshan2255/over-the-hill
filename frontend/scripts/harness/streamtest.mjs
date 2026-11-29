// streamtest.mjs — THE PHYSICS CIRCLE, streamed (2026-11-29, docs/PLAN_perf_drive.md §2): is what's built what should
// be? At spots along a track (the car placed there, the queue let run out): every rock within ROCK_REACH (+ half its
// size), every prop within PROP_REACH (not switched off), every trunk within TRUNK_REACH (not felled) has its collider —
// none missing (more is fine: kept to 25 % past the reach); right after a jump, everything within URGENT m of the car
// is there AT ONCE; the reused hulls: a rock's collider bounds as its own points' hull's (to 2 cm); each follow() call's
// time while carried along (the stream's own clock).
//   node scripts/harness/streamtest.mjs     env: PORT (5200) TRACK (0)
import puppeteer from 'puppeteer-core'
const CHROME = process.env.CHROME ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&sound=0&tour=0&tips=0&hour=12&time=0&weather=clear`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
await sleep(2000)
const spots = await p.evaluate((ti) => {
  const L = window.__oth.world.map.meta.trails.lines[ti], out = []
  for (let k = 0; k < L.length; k += Math.max(1, Math.floor(L.length / 8))) out.push(L[k])
  return out
}, Number(process.env.TRACK || 0))
// (the expected sets, by brute force over everything, against what's built)
const audit = () => p.evaluate(() => {
  const o = window.__oth, ph = o.physics, c = o.car.root.position, x = c.x, z = c.z
  const miss = { rocks: 0, props: 0, trunks: 0 }, want = { rocks: 0, props: 0, trunks: 0 }
  const all = ph.rockSet.all
  for (let i = 0; i < all.length; i++) { const r = all[i], R = 160 + r.s * 0.5; if ((r.x - x) ** 2 + (r.z - z) ** 2 <= R * R) { want.rocks++; if (!ph.rocks.has(i)) miss.rocks++ } }
  for (let i = 0; i < ph.props.length; i++) { const q = ph.props[i]; if (!q.off && (q.x - x) ** 2 + (q.z - z) ** 2 <= 70 * 70) { want.props++; if (!ph.propCols.has(i)) miss.props++ } }
  const t = ph.trees
  if (t) for (let i = 0; i < t.count; i++) { const k = i * 11; void k }
  if (t) { const S = t.data.length / t.count; for (let i = 0; i < t.count; i++) { const dx = t.data[i * S] - x, dz = t.data[i * S + 2] - z; if (!t.gone.has(i) && dx * dx + dz * dz <= 70 * 70) { want.trunks++; if (!ph.trunks.has(i)) miss.trunks++ } } }
  return { miss, want, built: { rocks: ph.rocks.size, props: ph.propCols.size, trunks: ph.trunks.size }, queue: ph.queue.length, tiles: ph.tiles.size }
})
let worstMiss = 0
for (const [i, s] of spots.entries()) {
  // a jump: what's within URGENT m is there at once (the follow placeAt makes)
  const urgent = await p.evaluate((s) => {
    const o = window.__oth, ph = o.physics
    o.car.placeAt(s[0], s[1], 0)
    const x = s[0], z = s[1], all = ph.rockSet.all
    let miss = 0, n = 0
    for (let i = 0; i < all.length; i++) { const r = all[i], R = 30 + r.s * 0.5; if ((r.x - x) ** 2 + (r.z - z) ** 2 <= R * R) { n++; if (!ph.rocks.has(i)) miss++ } }
    const t = ph.trees, S = t ? t.data.length / t.count : 0
    if (t) for (let i = 0; i < t.count; i++) { const dx = t.data[i * S] - x, dz = t.data[i * S + 2] - z; if (!t.gone.has(i) && dx * dx + dz * dz <= 30 * 30) { n++; if (!ph.trunks.has(i)) miss++ } }
    // the ground under the car: its tile and the 8 round it
    const g = o.world.map.inner, size = 64 * g.step, ti = Math.floor((x - g.origin) / size), tj = Math.floor((z - g.origin) / size)
    let tilesMiss = 0
    for (let j = tj - 1; j <= tj + 1; j++) for (let k = ti - 1; k <= ti + 1; k++) if (k >= 0 && j >= 0 && !ph.tiles.has(k * 1024 + j)) tilesMiss++
    return { n, miss, tilesMiss }
  }, s)
  check(urgent.miss === 0 && urgent.tilesMiss === 0, `spot ${i}: right after the jump — ${urgent.n} things within 30 m all built, the ground's 3 × 3 there (${JSON.stringify(urgent)})`)
  // the queue let run out (the game's own frames call follow)
  for (let k = 0; k < 60; k++) { await sleep(100); if ((await p.evaluate(() => window.__oth.physics.queue.length)) === 0) break }
  const a = await audit()
  worstMiss = Math.max(worstMiss, a.miss.rocks + a.miss.props + a.miss.trunks)
  check(a.miss.rocks + a.miss.props + a.miss.trunks === 0 && a.queue === 0, `spot ${i}: settled — wanted ${JSON.stringify(a.want)}, built ${JSON.stringify(a.built)}, missing ${JSON.stringify(a.miss)}, tiles ${a.tiles}`)
}
// the hulls reused: bounds as the old way's (each rock's own points' hull)
const hull = await p.evaluate(() => {
  const o = window.__oth, ph = o.physics, W = ph.pw.world, R = ph.R
  let worst = 0, n = 0
  for (const [i, cs] of ph.rocks) {
    if (n >= 60 || !cs[0]) continue
    const r = ph.rockSet.all[i], src = ph.rockSet.shapes[r.v], m = new o.camera.matrixWorld.constructor()
    ph.rockSet.matrixOf(r, m)
    const e = m.elements, pts = new Float32Array(src.length)
    for (let k = 0; k < src.length; k += 3) { const X = src[k], Y = src[k + 1], Z = src[k + 2]; pts[k] = e[0] * X + e[4] * Y + e[8] * Z + e[12]; pts[k + 1] = e[1] * X + e[5] * Y + e[9] * Z + e[13]; pts[k + 2] = e[2] * X + e[6] * Y + e[10] * Z + e[14] }
    const ref = W.createCollider(R.ColliderDesc.convexHull(pts), ph.rockBody)
    const vA = cs[0].shape.vertices, vB = ref.shape.vertices
    const box = (v) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let k = 0; k < v.length; k += 3) for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], v[k + a]); b[a + 3] = Math.max(b[a + 3], v[k + a]) } return b }
    const A = box(vA), B = box(vB)
    for (let a = 0; a < 6; a++) worst = Math.max(worst, Math.abs(A[a] - B[a]))
    W.removeCollider(ref, false)
    n++
  }
  return { n, worst }
})
check(hull.n > 10 && hull.worst < 0.02, `the reused hulls: ${hull.n} rocks, bounds as their own hull's to ${(hull.worst * 100).toFixed(2)} cm`)
// carried along the track: each follow call's time (the stream's clock)
const run = await p.evaluate(async (ti) => {
  const o = window.__oth, ph = o.physics, L = o.world.map.meta.trails.lines[ti], pts = []
  for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az); for (let s = 0; s < d; s += 1) pts.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)]) }
  o.car.placeAt(pts[0][0], pts[0][1], 0)
  await new Promise((r) => setTimeout(r, 2000))
  Object.assign(ph.stream, { built: 0, tiles: 0, ms: 0, worst: 0, calls: 0 })
  const t0 = performance.now()
  await new Promise((r) => { const f = () => { const d = (performance.now() - t0) / 1000 * 25; const q = pts[Math.min(pts.length - 1, Math.floor(d))]; o.car.placeAt(q[0], q[1], 0); if (d < pts.length - 2 && performance.now() - t0 < 40000) requestAnimationFrame(f); else r() }; requestAnimationFrame(f) })
  return { ...ph.stream, km: Math.min(pts.length, (performance.now() - t0) / 1000 * 25) / 1000 }
}, Number(process.env.TRACK || 0))
console.log(`   carried ${run.km.toFixed(2)} km at 25 m/s: ${run.calls} follow calls, ${run.built} things + ${run.tiles} tiles built, ${(run.ms / Math.max(1, run.calls)).toFixed(3)} ms a call, the longest ${run.worst.toFixed(2)} ms`)
check(run.worst < 6, `no follow call over 6 ms (the longest ${run.worst.toFixed(2)})`)
check(errs.length === 0, `no page errors (${errs.slice(0, 2).join(' | ')})`)
console.log(ok ? 'stream: all good' : 'stream: PROBLEMS')
await b.close()
