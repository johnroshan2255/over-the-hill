// cratecheck.mjs [outDir] — THE CRATES BY THE ROADS (Crates.ts, 2026-12-10 — the user: "add crates at random places
// that will give some money — 20, max 60 — make the crate look like a crate … within a 4 metre radius show a button
// above the crate: on PC a key or the mouse gives it, on mobile just tap the button on the screen"):
//   1 today's crates: how many, where (the valley, the outland); each pays ◆ 20–60
//   2 the nearest to the start, driven up to: it stands on dry, level ground off the track, clear of trunks and
//     boulders; SHOTS of it (near, from the road, at night)
//   3 12 m off: no button; within 4 m: the button over the crate, "E  OPEN CRATE"
//   4 E: paid 20–60, the crate gone, its box gone from the physics; the winch's pointer did NOT come out
//   5 another: a LEFT CLICK takes it
//   6 another, as a PHONE (touch): no key on the button; a TAP on it takes it
//   7 kept: a new page the same day (the save on) — the ones taken are still gone
//   8 its cost: the 0.25 s look through the list, a settle
// Needs the dev server (PORT, 5200).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const OUT = process.argv[2] || 'cratecheck'
fs.mkdirSync(OUT, { recursive: true })
const PROFILE = path.resolve(OUT, 'profile')
fs.rmSync(PROFILE, { recursive: true, force: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const errs = []
const open = async (query, phone = false) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: phone ? { width: 915, height: 412, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { width: 1280, height: 720 }, userDataDir: PROFILE })
  const p = await b.newPage()
  if (phone) await p.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log('[err]', e.message) } })
  await p.goto(`${BASE}/?hour=12&time=0&weather=clear&sound=0&tour=0&tips=0&solorace=0&intro=0&dpr=fixed&tier=${process.env.TIER || 'high'}${query}`, { waitUntil: 'load', timeout: 120000 })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && window.__oth.crates, { timeout: 600000, polling: 500 })
  await sleep(1500)
  return { b, p }
}
const spotsOf = (p) => p.evaluate(() => window.__oth.crates.spots.map((s) => ({ id: s.id, tx: s.tx, tz: s.tz, nx: s.nx, nz: s.nz, hw: s.hw, coins: s.coins, state: s.state, x: s.x, y: s.y, z: s.z })))
const spot = (p, id) => p.evaluate((id) => { const s = window.__oth.crates.spots.find((s) => s.id === id); return { id: s.id, tx: s.tx, tz: s.tz, nx: s.nx, nz: s.nz, hw: s.hw, coins: s.coins, state: s.state, x: s.x, y: s.y, z: s.z, mesh: !!s.mesh, solid: !!s.solid } }, id)
/** The car set down on the track by spot s, `back` m before it, facing along the track; then settled. */
const park = async (p, s, d) => {
  // (on the crate's side of the track's middle, d from the crate, facing along the track)
  await p.evaluate((s, d) => {
    const o = window.__oth, ax = -s.nz, az = s.nx
    // (from the track's point toward the crate: n; along the track: a) — the car on the line through the crate across the track
    const side = Math.sign((s.x - s.tx) * s.nx + (s.z - s.tz) * s.nz) || 1
    const x = s.x - s.nx * side * d, z = s.z - s.nz * side * d
    o.car.physics.follow(x, z)
    o.car.placeAt(x, z, Math.atan2(-ax, -az))
  }, s, d)
  await sleep(2200)
}
const btn = (p) => p.evaluate(() => { const b = document.querySelector('.oth-crate-btn'), r = b.getBoundingClientRect(); return { on: b.classList.contains('on') && getComputedStyle(b).display !== 'none', text: b.textContent.trim().replace(/\s+/g, ' '), kbd: getComputedStyle(b.querySelector('kbd')).display !== 'none', x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, near: window.__oth.crates.near } })
const coins = (p) => p.evaluate(() => window.__oth.journal.coins)
/** The nearest untaken crate to (x, z) that stands once the car is by it. */
const nearest = async (p, from, skip) => {
  const all = (await spotsOf(p)).filter((s) => s.state < 2 && !skip.has(s.id)).sort((a, b) => Math.hypot(a.tx - from.x, a.tz - from.z) - Math.hypot(b.tx - from.x, b.tz - from.z))
  for (const c of all.slice(0, 12)) {
    await p.evaluate((c) => { const o = window.__oth; o.car.physics.follow(c.tx, c.tz); o.car.placeAt(c.tx, c.tz, 0) }, c)
    await sleep(2500)
    const s = await spot(p, c.id)
    if (s.state === 1) return s
    console.log(`  (place ${c.id}: nowhere good for a crate — none there today)`)
    skip.add(c.id)
  }
  return null
}

// ---- 1 today's
let { b, p } = await open('')
const all = await spotsOf(p)
const half = await p.evaluate(() => window.__oth.world.map.half)
const inner = await p.evaluate(() => { const g = window.__oth.world.map.inner; return g ? [g.origin, g.origin + g.step * g.n] : null })
const inValley = (s) => inner ? s.tx > inner[0] && s.tx < inner[1] && s.tz > inner[0] && s.tz < inner[1] : false
const day = await p.evaluate(() => window.__oth.crates.day)
console.log(`  day ${day}: ${all.length} crates — ${all.filter(inValley).length} in the valley, ${all.filter((s) => !inValley(s)).length} out in the outland (the map ±${half} m); ◆ ${Math.min(...all.map((s) => s.coins))}–${Math.max(...all.map((s) => s.coins))}, ${all.reduce((a, s) => a + s.coins, 0)} in all`)
check(all.length >= 60 && all.length <= 200 && all.filter(inValley).length >= 6, `today's crates: ${all.length}`)
check(all.every((s) => s.coins >= 20 && s.coins <= 60 && s.coins % 5 === 0), 'each pays ◆ 20–60')
// ---- 2 the nearest: where it stands
const start = await p.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))
const skip = new Set()
const A = await nearest(p, start, skip)
check(!!A, `a crate stands by the start's roads (place ${A?.id}, ${A ? Math.hypot(A.x - start.x, A.z - start.z).toFixed(0) : '—'} m from the start)`)
const where = await p.evaluate((s) => {
  const o = window.__oth, m = o.world.map, w = m.waterLevel(s.x, s.z), t = o.world.trees.nearest(s.x, s.z, 6)
  return { ground: m.height(s.x, s.z), water: w, slope: Math.hypot(m.height(s.x + 0.8, s.z) - m.height(s.x - 0.8, s.z), m.height(s.x, s.z + 0.8) - m.height(s.x, s.z - 0.8)) / 1.6, track: Math.hypot(s.x - s.tx, s.z - s.tz), tree: t ? Math.hypot(t.x - s.x, t.z - s.z) : null, rock: !!o.world.rocks.biggestNear(s.x, s.z, 2.2), settleMs: o.crates.settleMs }
}, A)
console.log('  ', JSON.stringify(where))
check((where.water === null || where.ground > where.water + 0.5) && where.slope <= 0.3 && where.track >= A.hw + 2.5 && where.track <= A.hw + 13 && (where.tree === null || where.tree >= 2.4) && !where.rock, `it stands on dry, level ground ${where.track.toFixed(1)} m from the track's middle (its half width ${A.hw} m), clear of trunks and boulders`)
// shots: near, from the road, at night
await park(p, A, 12)
const b12 = await btn(p)
check(!b12.on && !b12.near, '12 m off: no button')
const cam = (dx, dy, dz, ly = 0.45) => p.evaluate((s, dx, dy, dz, ly) => window.__oth.camAt([s.x + dx, s.y + dy, s.z + dz, s.x, s.y + ly, s.z]), A, dx, dy, dz, ly)
await cam(1.9, 1.25, 1.7); await sleep(900); await p.screenshot({ path: path.join(OUT, '1_near.png') })
await cam(-1.6, 0.9, 2.1); await sleep(600); await p.screenshot({ path: path.join(OUT, '2_other.png') })
await cam(0.3, 2.6, 0.5, 0.2); await sleep(600); await p.screenshot({ path: path.join(OUT, '3_top.png') })
await p.evaluate(() => window.__oth.camAt()); await sleep(500); await p.screenshot({ path: path.join(OUT, '4_from_car_12m.png') })
// ---- 3 within 4 m: the button
await park(p, A, 3.2)
const b3 = await btn(p)
const dist = await p.evaluate((s) => Math.hypot(window.__oth.car.pos.x - s.x, window.__oth.car.pos.z - s.z), A)
check(b3.on && b3.near && /^E ?Open crate$/i.test(b3.text) && b3.kbd, `${dist.toFixed(1)} m off: the button over the crate — "${b3.text}" at (${b3.x.toFixed(0)}, ${b3.y.toFixed(0)})`)
await p.screenshot({ path: path.join(OUT, '5_button.png') })
// ---- 4 E
const c0 = await coins(p)
await p.keyboard.press('KeyE')
await sleep(700)
const c1 = await coins(p), a1 = await spot(p, A.id), w1 = await p.evaluate(() => ({ aiming: window.__oth.winch.aiming, btn: document.querySelector('.oth-crate-btn').classList.contains('on') }))
check(c1 - c0 === A.coins && c1 - c0 >= 20 && c1 - c0 <= 60, `E: paid ◆ ${c1 - c0} (the crate's ${A.coins})`)
check(a1.state === 3 && !a1.mesh && !a1.solid && !w1.btn, 'the crate gone, its box out of the physics, the button down')
check(!w1.aiming, "the winch's pointer did not come out")
await p.screenshot({ path: path.join(OUT, '6_taken.png') })
await p.keyboard.press('KeyE'); await sleep(500)
const w2 = await p.evaluate(() => window.__oth.winch.aiming)
check(w2 && (await coins(p)) === c1, 'E again, no crate there: the winch\'s pointer, as ever — nothing paid twice')
await p.keyboard.press('KeyE'); await sleep(300)
// ---- 5 another: a left click
skip.add(A.id)
const B = await nearest(p, A, skip)
if (check(!!B, `another crate (place ${B?.id})`)) {
  await park(p, B, 3)
  const bb = await btn(p), cb0 = await coins(p)
  await p.mouse.click(640, 200)
  await sleep(700)
  const cb1 = await coins(p)
  check(bb.on && cb1 - cb0 === B.coins, `a left click on the view: paid ◆ ${cb1 - cb0}`)
  skip.add(B.id)
}
// night shot of a third, then left standing
const C = await nearest(p, B ?? A, skip)
if (C) {
  await park(p, C, 9)
  await p.evaluate(() => { window.__oth.atmos.hour = 22.5 }); await sleep(1500)
  await p.screenshot({ path: path.join(OUT, '7_night_from_car.png') })
}
// ---- 8 the cost
const cost = await p.evaluate(() => {
  const K = window.__oth.crates, view = { intersectsSphere: () => true }
  let t0 = performance.now()
  for (let i = 0; i < 2000; i++) { K.t = 0; K.update(0.016, view) }
  const look = (performance.now() - t0) / 2000
  t0 = performance.now()
  for (let i = 0; i < 20000; i++) { K.t = 1; K.update(0.016, view) }
  const frame = (performance.now() - t0) / 20000
  return { look, frame, meshes: K.spots.filter((s) => s.mesh).length, settle: K.settleMs }
})
console.log(`  cost: the look through the list ${cost.look.toFixed(4)} ms (4 a second = ${(cost.look * 4 / 60).toFixed(5)} ms a frame at 60), every frame ${cost.frame.toFixed(5)} ms; ${cost.meshes} crate(s) drawn now; a settle ${cost.settle.toFixed(2)} ms once a place`)
check(cost.look * 4 / 60 + cost.frame < 0.01, 'under 0.01 ms a frame')
await p.evaluate(() => window.dispatchEvent(new Event('pagehide')))
await b.close()
// ---- 7 kept: a new page the same day
;({ b, p } = await open(''))
const kept = await p.evaluate((ids) => ids.map((id) => window.__oth.crates.spots.find((s) => s.id === id)?.state), [A.id, B?.id].filter((v) => v !== undefined))
check(kept.every((s) => s === 3), `a new page the same day: the ones taken are still gone (${kept.join(', ')})`)
await b.close()
// ---- 7b A NEW DAY while playing (the user, 2026-12-10: "make sure crates respawn every day"): the clock turned past
//      UTC midnight — yesterday's crates put away, today's planned, one taken yesterday forgotten (a test drive's page)
;({ b, p } = await open('&save=0'))
const nd = await p.evaluate(async () => {
  const K = window.__oth.crates, d0 = K.day, before = K.spots.map((s) => s.id + ':' + s.coins).join(',')
  const s0 = K.spots[0]; s0.state = 3; K.taken.add(s0.id)
  K.today = () => d0 + 1; K.dayT = 0
  await new Promise((r) => setTimeout(r, 1500))
  const after = K.spots.map((s) => s.id + ':' + s.coins).join(',')
  return { d0, d1: K.day, n: K.spots.length, taken: K.taken.size, same: before === after, stuck: K.spots.filter((s) => s.state === 3).length, toast: document.querySelector('#oth-toast, .toast')?.textContent ?? '' }
})
console.log(`  a new day: ${nd.d0} → ${nd.d1}, ${nd.n} crates (another set: ${!nd.same}), taken today ${nd.taken}, any standing taken ${nd.stuck} — "${nd.toast.trim()}"`)
check(nd.d1 === nd.d0 + 1 && nd.n >= 60 && !nd.same && nd.taken === 0 && nd.stuck === 0, 'a new day while playing: fresh crates, what was taken yesterday forgotten')
await b.close()
// ---- 9 the model by the rules: NOTHING IN ONE PLANE (scripts/oth/zfight.mjs over its triangles, 4 mm), NOTHING INSIDE
//      OUT (every triangle wound the way its normal points; the whole a positive volume)
;({ b, p } = await open('&release=0&lean=0&save=0'))
const model = await p.evaluate(async () => {
  const { zfights } = await import('/scripts/oth/zfight.mjs')
  const g = window.__oth.crates.geo, A = g.attributes.position.array, N = g.attributes.normal.array
  const idx = g.index ? g.index.array : Uint32Array.from({ length: A.length / 3 }, (_, i) => i)
  const z = zfights([{ pos: Float64Array.from(A), idx }], 0.004, 2e-5)
  let flipped = 0, vol = 0
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
    const ux = A[b] - A[a], uy = A[b + 1] - A[a + 1], uz = A[b + 2] - A[a + 2], vx = A[c] - A[a], vy = A[c + 1] - A[a + 1], vz = A[c + 2] - A[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    if (nx * N[a] + ny * N[a + 1] + nz * N[a + 2] < 0) flipped++
    vol += (A[a] * (A[b + 1] * A[c + 2] - A[b + 2] * A[c + 1]) - A[a + 1] * (A[b] * A[c + 2] - A[b + 2] * A[c]) + A[a + 2] * (A[b] * A[c + 1] - A[b + 1] * A[c])) / 6
  }
  g.computeBoundingBox()
  const bb = g.boundingBox
  return { tris: idx.length / 3, zf: z.length, cm2: z.reduce((s, q) => s + q.area * 1e4, 0), worst: z.sort((a, b) => b.area - a.area).slice(0, 3).map((q) => `${(q.area * 1e4).toFixed(1)} cm² gap ${(q.gap * 1000).toFixed(1)} mm at ${q.s.A.map((v) => v.toFixed(2))}`), flipped, vol, size: [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map((v) => +v.toFixed(2)) }
})
console.log(`  the model: ${model.tris} triangles, ${model.size.join(' × ')} m (with its pennant)`)
check(model.cm2 < 1, `nothing in one plane: ${model.zf} pairs, ${model.cm2.toFixed(2)} cm²${model.worst.length ? ' — ' + model.worst.join('; ') : ''}`)
check(model.flipped === 0 && model.vol > 0, `nothing inside out: ${model.flipped} triangles wound against their normal, volume ${model.vol.toFixed(3)} m³`)
await b.close()
// ---- 6 a phone: a tap
;({ b, p } = await open('', true))
const touch = await p.evaluate(() => document.body.classList.contains('touch'))
const skipP = new Set([A.id, B?.id])
const D = await nearest(p, A, skipP)
if (check(touch && !!D, `as a phone (touch ${touch}): a crate (place ${D?.id})`)) {
  await park(p, D, 3)
  const bd = await btn(p), cd0 = await coins(p)
  check(bd.on && !bd.kbd && bd.h >= 40, `the button, no key on it, ${bd.w.toFixed(0)} × ${bd.h.toFixed(0)} px: "${bd.text}"`)
  await p.screenshot({ path: path.join(OUT, '8_phone_button.png') })
  await p.touchscreen.tap(bd.x, bd.y)
  await sleep(700)
  const cd1 = await coins(p)
  check(cd1 - cd0 === D.coins, `a tap on it: paid ◆ ${cd1 - cd0}`)
}
await b.close()
check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
