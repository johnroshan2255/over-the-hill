// speedcheck.mjs — THE SPEED LIMITER IN THE GAME (speed.ts — 2026-12-14): the car along an airstrip (flat, long, clear),
// W held: the speed it tops out at against its limiter and what the dial shows (× 1.6); then with Shift (the boost), in
// reverse (about half), with the engine and the gearbox upgraded (raised, ≤ 90, reached); and down the steepest road
// with W held and off the knoll down its side — past the limiter by the slope, held from running away (the hold).
// (No steering: each run ends when the way bends — the top is the mean of its five fastest samples.)
//   node scripts/harness/speedcheck.mjs   (PORT=5200, CAR=<id>, TRACE=1 the speeds each second)
import puppeteer from 'puppeteer-core'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
await p.goto(`${BASE}/?save=0&tier=low&hour=12&weather=clear&intro=0&tour=0&companion=off&solorace=0&damage=0${process.env.CAR ? `&car=${process.env.CAR}` : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
let fail = 0
/** the dial's factor (speed.ts SPEEDO) */
const DIAL = 1.6
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++ }
// the flattest straight (≥ 320 m) and the steepest steady descent (≥ 200 m) of the ways
const spots = await p.evaluate(() => {
  const o = window.__oth, H = (x, z) => o.world.map.height(x, z), lines = o.world.map.meta.trails.lines
  let flat = null, steep = null
  for (const L of lines) {
    // (a point every 8 m along it)
    const pts = [L[0]]
    let left = 8
    for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az); let s = left; for (; s <= d; s += 8) pts.push([ax + (bx - ax) * (s / d), az + (bz - az) * (s / d)]); left = s - d }
    for (let i = 0; i + 40 < pts.length; i += 5) {
      const a = pts[i], e = pts[i + 40], len = Math.hypot(e[0] - a[0], e[1] - a[1])
      if (len < 300) continue   // (bent)
      let rise = 0, bump = 0
      for (let k = 0; k < 40; k++) { const d = H(pts[i + k + 1][0], pts[i + k + 1][1]) - H(pts[i + k][0], pts[i + k][1]); rise += d; bump = Math.max(bump, Math.abs(d)) }
      if (!flat || bump < flat.bump) flat = { a, e, bump, rise }
    }
    for (let i = 0; i + 30 < pts.length; i += 5) {
      const a = pts[i], e = pts[i + 30], len = Math.hypot(e[0] - a[0], e[1] - a[1])
      if (len < 215) continue
      const drop = H(a[0], a[1]) - H(e[0], e[1])
      for (const [s, t, dr] of [[a, e, drop], [e, a, -drop]]) if (dr > 0 && (!steep || dr > steep.drop)) steep = { a: s, e: t, drop: dr, len }
    }
  }
  return { flat, steep, car: o.car.id, limit: o.car.sim.speedLimit * 3.6 }
})
// THE FLAT RUNS ON AN AIRSTRIP (since the cars do 55–90 km/h: nothing steers here, and at 60 the flattest road's
// verge stones are met within 40 m): end to end along the first strip, 30 m in from its ends
{
  const strip = await p.evaluate(async () => { const m = await import('/src/oth/Airstrips.ts'); return JSON.parse(JSON.stringify(m.STRIPS[0])) })
  const h = (strip.heading * Math.PI) / 180, d = [-Math.sin(h), -Math.cos(h)], half = (strip.len ?? strip.length ?? 600) / 2 - 30
  spots.road = spots.flat
  spots.flat = { a: [strip.x - d[0] * half, strip.z - d[1] * half], e: [strip.x + d[0] * half, strip.z + d[1] * half], strip: strip.name ?? strip.id, len: half * 2 }
}
console.log('car', spots.car, 'limiter', spots.limit.toFixed(1), 'km/h; the flat', JSON.stringify(spots.flat), 'the descent', JSON.stringify(spots.steep))
const place = (s) => p.evaluate((s) => { const o = window.__oth; if (o.fuel) o.fuel.level = 1; o.car.placeAt(s.a[0], s.a[1], Math.atan2(-(s.e[0] - s.a[0]), -(s.e[1] - s.a[1]))) }, s)
const run = async (keys, secs) => {
  for (const k of keys) await p.keyboard.down(k)
  let max = 0, dial = 0, ground = 0 // (ground: the most with three wheels down — a fall off a crag is not the limiter's)
  const all = [], trace = []
  for (let t = 0; t < secs * 5; t++) { await sleep(200); const [v, d, on] = await p.evaluate(() => [window.__oth.car.sim.speed * 3.6, +document.querySelector('#drive .spd b').textContent, window.__oth.car.sim.wheels.filter((w) => w.contact).length]); all.push(Math.abs(v)); if (on >= 3) ground = Math.max(ground, Math.abs(v)); if (Math.abs(v) > max) { max = Math.abs(v); dial = Math.abs(d) } if (t % 5 === 0) trace.push(v.toFixed(0)) }
  for (const k of keys) await p.keyboard.up(k)
  const settled = all.sort((a, b) => b - a).slice(0, 5).reduce((a, c) => a + c, 0) / 5
  if (process.env.TRACE) console.log('   trace', trace.join(' '), JSON.stringify(await p.evaluate(() => { const o = window.__oth; return { x: +o.car.pos.x.toFixed(0), z: +o.car.pos.z.toFixed(0), gear: o.car.gear, fuel: o.fuel?.level, onFoot: o.onFoot, cut: o.cut } })))
  return { max, settled, dial, ground }
}
const L = spots.limit
// off the start's knoll, W held, straight down its side — off the road: the slope carries the car past its limiter,
// the limiter's hold keeps it from running away (speed.ts) — judged with three wheels down: the knoll ends in a crag, and a fall is a fall
const k = await run(['KeyW'], 9)
console.log(`off the knoll, W held: ${k.ground.toFixed(1)} km/h at most on its wheels, of ${L.toFixed(1)} (${Math.round((k.ground / L - 1) * 100)} % over); ${k.max.toFixed(1)} falling off its crag`)
ok(k.ground > L * 0.9 && k.ground < L * 1.25, `down the knoll's side the car is held (${k.ground.toFixed(1)} of ${L.toFixed(1)} on its wheels)`)
await place(spots.flat); await sleep(5000)
const a = await run(['KeyW'], 22)
console.log(`W on the flat: top ${a.settled.toFixed(1)}, max ${a.max.toFixed(1)}, the dial ${a.dial}`)
ok(a.settled > L * 0.93 && a.max < L * 1.06, `held at its limiter (${a.settled.toFixed(1)} of ${L.toFixed(1)} km/h, max ${a.max.toFixed(1)})`)
ok(Math.abs(a.dial - a.max * DIAL) < 4, `the dial shows × ${DIAL} (${a.dial} for ${a.max.toFixed(1)})`)
await place(spots.flat); await sleep(5000)
const bo = await run(['KeyW', 'ShiftLeft'], 18)
console.log(`W + Shift: settled ${bo.settled.toFixed(1)}, max ${bo.max.toFixed(1)}`)
ok(bo.max < L * 1.06, `the boost does not pass the limiter (max ${bo.max.toFixed(1)} of ${L.toFixed(1)})`)
// (reverse: from the far end, backing along it — its tail leads)
await p.evaluate((s) => { const o = window.__oth; o.car.placeAt(s.e[0], s.e[1], Math.atan2(-(s.e[0] - s.a[0]), -(s.e[1] - s.a[1]))) }, spots.flat); await sleep(2500)
const rv = await run(['KeyS'], 14)
console.log(`S (reverse): settled ${rv.settled.toFixed(1)}, max ${rv.max.toFixed(1)}`)
const RV = Math.min(L / 2, 30)
// (the heavy trucks' reverse gears top out first: the Powerline's at 13 km/h)
ok(rv.max < RV * 1.15 && rv.max > 12, `reverse held near half, 30 km/h at most (max ${rv.max.toFixed(1)} of ${RV.toFixed(1)})`)
// upgraded: engine 3 + gearbox 2
const up = await p.evaluate(() => { const o = window.__oth; const id = o.car.id, was = o.car.upgradesOf; o.car.upgradesOf = (i) => (i === id ? { ...(was(i) ?? {}), engine: [3, 3], gearbox: [2, 2] } : was(i)); o.car.retune(); return o.car.sim.speedLimit * 3.6 })
await place(spots.flat); await sleep(5000)
const u = await run(['KeyW'], 24)
console.log(`upgraded (engine 3, gearbox 2): limiter ${up.toFixed(1)}, settled ${u.settled.toFixed(1)}, max ${u.max.toFixed(1)}, the dial ${u.dial}`)
ok(up > L * 1.3 && up <= 90.01, `the upgrades raise the limiter (${L.toFixed(1)} → ${up.toFixed(1)}, ≤ 90)`)
ok(u.settled > up * 0.9 && u.max < up * 1.06, `… and the car reaches it (${u.settled.toFixed(1)} of ${up.toFixed(1)})`)
// down the steepest road, W held: past the limiter by the slope, held by it (speed.ts — never 25 % over on a road)
await place(spots.steep); await sleep(2500)
const d = await run(['KeyW'], 16)
console.log(`down the steepest road (${spots.steep.drop.toFixed(0)} m in ${spots.steep.len.toFixed(0)} m), W held: max ${d.max.toFixed(1)} km/h of ${up.toFixed(1)} (the dial ${(d.max * DIAL).toFixed(0)})`)
ok(d.ground < up * 1.25, `down the steepest road the car is held (max ${d.ground.toFixed(1)} of ${up.toFixed(1)}, ${Math.round((d.ground / up - 1) * 100)} % over)`)
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
await b.close()
process.exit(fail ? 1 : 0)
