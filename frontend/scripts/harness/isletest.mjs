// isletest.mjs [outDir] — THE LAKE'S ISLAND DRIVEN (isle.ts, docs/CRATE.md — 2026-12-04): from the start's bay 0 a bot
// drives (pure pursuit) onto the BROKEN BRIDGE, across it (~180 m over the lake), up the SPUR to the hut, to THE DAILY
// CRATE by the spur and the east road — then on UP LOOKOUT PEAK by the climb to its plate: the co-op HILL POINT (the
// king's ring — proto/events.json "Island Lookout"); round there at a walk, down, and every other road (2026-12-05: the
// island from the user's heightmap — isleheight.mjs). Checks:
//   - never in the water (the car's y over the lake's level all the way across), never flipped, never stalled
//   - the crate taken by driving to it: +200 ◆, gone after (drawn no more, `mine`), and not taken twice
//   - the roads driven whole (the descent, the east road back, the middle valley, the west loop)
//   - the hill climbed: the car on its top's plate, in the king's ring, at the course's height
//   - the frames: none over 50 ms once driving (the load's own aside), and the mean
// (needs `npm run dev`, :5200 — PORT=4174 a production preview, needed with PHONE=1; ?save=0 — the player's journey and their crate are never written)   env: TIER (low)
//   SETTLE=1: the drive begun once the load's background work is done.   PHONE=1: a phone — an Android browser's 800 × 450 at ×2, its CPU ×4 (CPU=n another), LOW; the check then: under
//   0.1 % of frames over 70 ms (docs/PERF.md's mark for every way on a phone), none over 150
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/isle'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false }
const PHONE = process.env.PHONE === '1', CPU = Number(process.env.CPU || (PHONE ? 4 : 1))
const VW = PHONE ? 800 : 1280, VH = PHONE ? 450 : 720
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 1000000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${VW},${VH}`], defaultViewport: { width: VW, height: VH, deviceScaleFactor: PHONE ? 2 : 1, isMobile: PHONE, hasTouch: PHONE } })
const p = await b.newPage()
if (CPU > 1) await (await p.target().createCDPSession()).send('Emulation.setCPUThrottlingRate', { rate: CPU })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'low'}${PHONE ? '' : '&dpr=fixed'}&time=0&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth && window.__oth.ready && window.__oth.car.sim, { timeout: 180000, polling: 200 })
await sleep(1500)
// (SETTLE=1: the load's own work in the background done first — the outland's trees placed — so the frames are the
//  drive's: on a phone's CPU it runs on for a minute and more after PLAY)
if (process.env.SETTLE === '1') { const t = Date.now(); await p.waitForFunction(() => window.__oth.outlandPlaced, { timeout: 900000, polling: 1000 }); console.log(`  (the outland placed ${((Date.now() - t) / 1000).toFixed(0)} s after ready)`); await sleep(3000) }

// the path: bay 0 → the bridge's shore end → its island end → the spur, the east road to the hut → the crate
// (the island's roads the outland's last five: spur, east, middle, west, climb — isleGrid.ts ISLE_ROADS)
const plan = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map.meta, br = m.bridges.find((q) => q.kind === 'broken'), L = m.outland.trails.lines
  const [spur, east, middle, west, climb] = L.slice(-5)
  return { br, spur, east, middle, west, climb, level: m.water.lake.level, coins: o.coins, crate: o.crate }
})
check(!!plan.br, `the broken bridge is in the map (${plan.br ? Math.hypot(plan.br.x1 - plan.br.x0, plan.br.z1 - plan.br.z0).toFixed(0) + ' m' : 'none'})`)
check(plan.crate.shown && plan.crate.drawn && !plan.crate.mine, `the crate is there at the start of the day (${JSON.stringify(plan.crate)})`)
const CRATE = JSON.parse(fs.readFileSync(new URL('../../../proto/crate.json', import.meta.url), 'utf8'))
const { br } = plan
const dx = br.x1 - br.x0, dz = br.z1 - br.z0, BL = Math.hypot(dx, dz)
const near = (P, x, z) => P.reduce((bi, q, i) => (Math.hypot(q[0] - x, q[1] - z) < Math.hypot(P[bi][0] - x, P[bi][1] - z) ? i : bi), 0)
const ec = near(plan.east, CRATE.x, CRATE.z)
const toCrate = [[-407.2, -1242], [br.x0 - (dx / BL) * 12, br.z0 - (dz / BL) * 12], [br.x0, br.z0], [br.x1, br.z1], ...plan.spur.slice(1), ...plan.east.slice(1, ec + 1), [CRATE.x, CRATE.z]]

await p.evaluate((path) => {
  const o = window.__oth, car = o.car, sim = car.sim
  o.drive(true)
  const [x0, z0] = path[0], [x1, z1] = path[1]
  sim.place(x0, o.height(x0, z0) + 0.7, z0, Math.atan2(-(x1 - x0), -(z1 - z0)))
  car.shift(0, 0, 0)
  const bot = (window.__bot = { path, i: 1, done: false, minY: Infinity, onBridgeMinY: Infinity, speed: 9, long: [], frames: 0, sum: 0, all: [], at: [], shot: 0, t0: performance.now() })
  { let last = 0; const f = (n) => { if (bot.shot) { bot.shot--; last = 0 } if (last) { const d = n - last; bot.frames++; bot.sum += d; bot.all.push(d); if (d > 50) { const c = o.car.pos; bot.long.push(Math.round(d)); bot.at.push([Math.round(d), Math.round((n - bot.t0) / 100) / 10, Math.round(c.x), Math.round(c.z), !!o.outlandPlaced]); (bot.win ??= []).push([last, n]) } } last = n; requestAnimationFrame(f) }; requestAnimationFrame(f) }
  const step = sim.step.bind(sim)
  sim.step = (dt) => {
    const t = sim.body.translation(), v = Math.abs(sim.speed), P = bot.path
    bot.minY = Math.min(bot.minY, t.y)
    if (o.world.map.bridgeAt(t.x, t.z) !== null) bot.onBridgeMinY = Math.min(bot.onBridgeMinY, t.y)
    // the next point within 5 m: passed
    while (bot.i < P.length - 1 && Math.hypot(P[bot.i][0] - t.x, P[bot.i][1] - t.z) < 5 + 0.3 * v) bot.i++
    const [tx, tz] = P[bot.i], last = bot.i === P.length - 1, d = Math.hypot(tx - t.x, tz - t.z)
    if (last && d < 1.5) bot.done = true
    if (bot.done) { sim.controls.throttle = 0; sim.controls.brake = true; sim.controls.steer = 0; step(dt); return }
    let err = Math.atan2(-(tx - t.x), -(tz - t.z)) - sim.heading
    err = Math.atan2(Math.sin(err), Math.cos(err))
    // (slowing by the way to the END from 20 m out — not only on its last leg: past a point 3 m short of the crate, at
    //  speed, the car slid on downhill — 2026-12-05)
    // (and SLOWED FOR A BEND as a driver is: the way's point far round — over ~35° off the nose — at walking pace, not
    //  at full lock at 29 km/h: where the way to the hill meets the climb, a 135° hairpin rolled the car — 2026-12-05)
    const dl = Math.hypot(P[P.length - 1][0] - t.x, P[P.length - 1][1] - t.z), bend = Math.abs(err) > 0.6 ? 3.5 : Math.abs(err) > 0.3 ? 6 : Infinity
    const target = Math.min(bend, dl < 20 ? Math.min(bot.speed, 1 + dl * 0.5) : bot.speed)
    sim.controls.steer = Math.max(-1, Math.min(1, -err * 2.2))
    const over = v - target
    sim.controls.throttle = over < 0 ? Math.min(1, -over * 0.5 + 0.2) : 0
    sim.controls.brake = over > 0.8
    sim.controls.handbrake = false
    step(dt)
  }
}, toCrate)

// (a screenshot stalls the page — at ×2 on a phone's CPU, 100–200 ms: the frames round it not counted)
const shoot = async (path) => { await p.evaluate(() => { window.__bot.shot = 1e9 }); await p.screenshot({ path }); await p.evaluate(() => { window.__bot.shot = 2 }) }
const state = () => p.evaluate(() => {
  const o = window.__oth, c = o.car.pos, B = window.__bot, q = o.car.root.quaternion
  return { x: +c.x.toFixed(1), z: +c.z.toFixed(1), y: +c.y.toFixed(2), kmh: +o.car.speedKmh.toFixed(0), i: B.i, n: B.path.length, done: B.done, upY: +(1 - 2 * (q.x * q.x + q.z * q.z)).toFixed(2), minY: +B.minY.toFixed(2), coins: o.coins, crate: o.crate }
})
const drive = async (label, secs) => {
  const t0 = Date.now()
  let last = null, stall = 0, s
  while ((Date.now() - t0) / 1000 < secs) {
    await sleep(2000)
    s = await state()
    console.log(`  ${label} ${String(Math.round((Date.now() - t0) / 1000)).padStart(3)}s`, JSON.stringify({ ...s, crate: undefined }))
    if (s.upY < 0.3) { await shoot(`${dir}/${label}_flip.png`); return { ...s, why: 'flipped' } }
    if (last && Math.hypot(s.x - last.x, s.z - last.z) < 0.5 && !s.done) { if (++stall > 4) { await shoot(`${dir}/${label}_stall.png`); return { ...s, why: 'stalled' } } } else stall = 0
    last = s
    if (s.done) return { ...s, why: 'arrived' }
  }
  return { ...s, why: 'timed out' }
}
const r1 = await drive('crate', 150)
await sleep(800)
const after = await state()
await shoot(`${dir}/1_at_crate.png`)
const bridge = await p.evaluate(() => window.__bot.onBridgeMinY)
check(r1.why === 'arrived', `driven from the bay over the bridge to the crate (${r1.why})`)
check(bridge > plan.level + 0.3, `on the bridge the car stayed on its deck (lowest ${bridge.toFixed(2)} m, the lake ${plan.level})`)
check(after.minY > plan.level - 0.2, `never in the lake (lowest ${after.minY})`)
check(after.coins === plan.coins + CRATE.coins, `the crate paid +${CRATE.coins} ◆ (${plan.coins} → ${after.coins})`)
check(!after.crate.drawn && after.crate.mine && !after.crate.shown, `the crate gone for today once taken (${JSON.stringify(after.crate)})`)

// UP THE PEAK — on from the crate (never a U-turn in the hut's yard): the east road on to the hollow, the climb round
// Lookout Peak to its plate's middle
const { east, middle, west } = plan
const KING = JSON.parse(fs.readFileSync(new URL('../../../proto/events.json', import.meta.url), 'utf8')).courses.king.find((k) => k.name === 'Island Lookout')
check(!!KING, `the co-op hill point is a king course (${JSON.stringify(KING)})`)
// (PROF=1: Chrome's sampling profiler on from here to the end; what the long frames were spent on, printed at the end)
let cdp = null, tp0 = 0
if (process.env.PROF === '1') { cdp = await p.createCDPSession(); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); tp0 = await p.evaluate(() => performance.now()) }
await p.evaluate((path) => { const B = window.__bot; B.path = path; B.i = 1; B.done = false; B.speed = 8 }, [[after.x, after.z], ...east.slice(ec + 1), ...plan.climb.slice(1, -3)])
let r3 = await drive('hill', 200)
// (onto the plate's middle at a walk — at the climb's pace it ran on to the plate's edge)
if (r3.why === 'arrived') {
  const s0 = await state()
  await p.evaluate((path) => { const B = window.__bot; B.path = path; B.i = 1; B.done = false; B.speed = 3 }, [[s0.x, s0.z], ...plan.climb.slice(-3), [KING.top[0], KING.top[1]]])
  r3 = await drive('hill', 60)
}
await sleep(1500)
const topS = await state()
await shoot(`${dir}/2_on_the_hill.png`)
const inRing = Math.hypot(topS.x - KING.top[0], topS.z - KING.top[1])
check(r3.why === 'arrived' && inRing < 12, `the peak climbed: on its top, ${inRing.toFixed(1)} m from the ring's middle (${r3.why})`)
check(Math.abs(topS.y - 0.6 - KING.top[2]) < 1.2, `at the course's height (the car ${topS.y}, the top ${KING.top[2]})`)

// ROUND THE ISLAND by its roads: down the climb, back along the east road to the spur's head, up the middle valley to
// the north shore, round the west arc, down the middle again to the spur's head
const mw = near(middle, west[0][0], west[0][1])
// (the descent joined a few points down from the nearest, never a U-turn over the plate's edge)
// (turned round on the plate at a walk, then down at the climb's pace)
const down = [...plan.climb].reverse(), dk = near(down.slice(0, 12), topS.x, topS.z) + 3 // (on the plate's own stretch: the lap below is nearer as the crow flies)
// (a half circle of 6 m on the plate's west half — facing north up the climb, round to face south, onto the descent)
const turn = [[topS.x, topS.z]]
for (let k = 1; k <= 8; k++) { const t = (-Math.PI * k) / 8; turn.push([KING.top[0] - 6 + 6 * Math.cos(t), KING.top[1] + 6 * Math.sin(t)]) }
turn.push([KING.top[0] - 8, KING.top[1] + 9], ...down.slice(dk, dk + 3))
await p.evaluate((path) => { const B = window.__bot; B.path = path; B.i = 1; B.done = false; B.speed = 2.5 }, turn)
const rt = await drive('roads', 60)
check(rt.why === 'arrived', `turned round on the top (${rt.why})`)
const t1 = await state()
const loop = [[t1.x, t1.z], ...down.slice(dk + 3), ...[...east].reverse(), ...middle, ...[...west].reverse(), ...middle.slice(0, mw + 1).reverse()]
await p.evaluate((path) => { const B = window.__bot; B.path = path; B.i = 1; B.done = false; B.speed = 8 }, loop)
const r2 = await drive('roads', 420)
await shoot(`${dir}/3_roads_done.png`)
check(r2.why === 'arrived', `the island's roads driven whole (${r2.why}, ${loop.length} points)`)
const end = await state()
check(end.coins === after.coins, `the crate not paid twice (${end.coins})`)
const fr = await p.evaluate(() => { const B = window.__bot, a = [...B.all].sort((x, y) => x - y), over = (t) => a.filter((d) => d > t).length; return { n: B.frames, mean: B.sum / B.frames, p95: a[Math.floor(a.length * 0.95)], o33: over(33), o50: over(50), o70: over(70), o100: over(100), worst: a[a.length - 1], long: B.long } })
console.log(`  frames: ${fr.n}, mean ${fr.mean.toFixed(1)} ms, p95 ${fr.p95.toFixed(1)}, over 33 / 50 / 70 / 100 ms: ${fr.o33} / ${fr.o50} / ${fr.o70} / ${fr.o100}, the worst ${fr.worst.toFixed(0)} ms`)
if (cdp) {
  const { profile } = await cdp.send('Profiler.stop'), wins = (await p.evaluate(() => window.__bot.win ?? [])).filter(([a]) => a > tp0)
  const nodes = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const name = (n) => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url.split('/src/')[1] ?? n.callFrame.url.split('/').pop() ?? '').split('?')[0]}:${n.callFrame.lineNumber + 1}`
  const per = wins.map(() => new Map())
  let t = profile.startTime
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i]
    const pt = tp0 + (t - profile.startTime) / 1000, wi = wins.findIndex(([a, c]) => pt > a && pt <= c)
    if (wi < 0) continue
    const n = nodes.get(profile.samples[i]), chain = []
    for (let id = n.id; id !== undefined; id = parent.get(id)) { const c = nodes.get(id); if (c.callFrame.url.includes('/src/')) chain.push(name(c)) }
    const k = chain.slice(-4).reverse().join(' → ') + ' ⇒ ' + name(n)
    per[wi].set(k, (per[wi].get(k) ?? 0) + 0.2)
  }
  wins.forEach(([a, c], i) => { console.log(`  long ${Math.round(c - a)} ms:`); for (const [k, v] of [...per[i]].sort((x, y) => y[1] - x[1]).slice(0, 10)) console.log(`    ${v.toFixed(1).padStart(6)} ms  ${k}`) })
}
if (process.env.WHEN) console.log('  the long frames (ms, s, x, z, outland placed):', JSON.stringify(await p.evaluate(() => window.__bot.at)))
if (PHONE || CPU > 1) check(fr.o70 / fr.n < 0.001 && fr.worst < 150, `a phone's CPU: under 0.1 % of frames over 70 ms (${(100 * fr.o70 / fr.n).toFixed(3)} %), none over 150 ms`)
else check(fr.long.length === 0, `no frame over 50 ms while driving (${JSON.stringify(fr.long)})`)
check(errs.length === 0, `no page errors (${errs.slice(0, 3).join(' | ')})`)
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
