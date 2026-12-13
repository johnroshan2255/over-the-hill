// hanktest.mjs [outDir] — CALL HANK, SOLO (2026-12-12 — docs/PLAN_hank.md §3; the user: "if no garage is near and we
// need to repair our car and we don't have a repair kit, we call Hank: he comes with that car and repairs our car;
// petrol the same; it costs the same"). Checked, in order:
//   1 · far from a garage (a road 700–1400 m off), the car hurt and low: the wheel offers CALL HANK, not the GPS
//   2 · called: he starts out of view, ~300 m off along the road; the card says he's coming
//   3 · he comes by the road, stops short of the car, never touching it; climbs out, walks to the bonnet; the card
//   4 · REPAIR: the car mended for what a garage asks; FILL UP: the tank full for what a pump asks; a KIT, a CAN
//   5 · DONE: he walks back, climbs in, drives off and is gone
//   6 · called off on his way; you drive off while he's there — he goes
//   7 · a burnt-out car: the tow — in the garage, mended at the garage's price, Hank gone
//   8 · near a garage (≤ 500 m): no Hank — the wheel's GPS to it
// A frame of him at work.    (a dev server — PORT, 5200; ?save=0)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/hank'
fs.mkdirSync(dir, { recursive: true })
const PORT = process.env.PORT || 5200
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (v, what, d = '') => { console.log(`${v ? 'PASS' : 'FAIL'}  ${what}${d !== '' ? '  (' + d + ')' : ''}`); if (!v) ok = false }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'] })
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.goto(`http://localhost:${PORT}/?tier=low&time=0&hour=12&weather=clear&sound=0&save=0&tips=0&tour=0&solorace=0&intro=0&companion=${process.env.COMP || 'off'}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
await sleep(2500)
const H = () => p.evaluate(() => window.__oth.hank.info)
const card = () => p.evaluate(() => window.__oth.hank.card)
const st = () => p.evaluate(() => ({ coins: window.__oth.coins, kits: window.__oth.kits, cans: window.__oth.fuel.cans, fuel: window.__oth.fuel.level, whole: window.__oth.car.damage.whole, cost: window.__oth.car.damage.cost, wrecked: window.__oth.car.damage.wrecked, pos: [window.__oth.car.pos.x, window.__oth.car.pos.z] }))
const waitState = async (s, secs) => { const t0 = Date.now(); while (Date.now() - t0 < secs * 1000) { const h = await H(); if ([].concat(s).includes(h.state)) return { h, t: (Date.now() - t0) / 1000 }; await sleep(250) } return { h: await H(), t: secs } }
/** the car set down at a road spot `from` its index, hurt, low on petrol, no kits, ◆ to spend */
const setUp = async (from) => {
  const s = await p.evaluate((from) => window.__oth.hank.roadSpot(700, 1400, from), from)
  await p.evaluate((s) => { const o = window.__oth; o.hank.reset(); o.car.placeAt(s.x, s.z, 0) }, s)
  await sleep(2500)
  await p.evaluate(() => { const o = window.__oth; o.car.damage.repair(); o.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'); o.kits = 0; o.fuel.cans = 0; o.fuel.level = 0.3; o.giveCoins(5000 - o.coins) })
  await sleep(600)
  // (COMP=friend: the companion caught up first — he is by you when you call, as in play)
  if (process.env.COMP) {
    const t0 = Date.now()
    let d = 1e9
    while (Date.now() - t0 < 90000) { d = await p.evaluate(() => { const o = window.__oth, c = o.fuel.comp(); return c ? Math.hypot(c.x - o.car.pos.x, c.z - o.car.pos.z) : 1e9 }); if (d < 25) break; await sleep(1000) }
    console.log(`  the companion caught up: ${d.toFixed(1)} m (${((Date.now() - t0) / 1000).toFixed(0)} s)`)
    await sleep(4000)
  }
  return s
}

console.log('\n— 1 · far from a garage —')
const s1 = await setUp(0)
console.log(`  at road node ${s1.i}: ${s1.d} m from ${s1.garage}`)
let ids = await p.evaluate(() => window.__oth.wheelIds)
check(ids.includes('hank') && !ids.includes('garagegps'), 'the wheel: CALL HANK, no GPS', ids.join(','))
check(!ids.includes('kit'), 'no kit carried: no KIT')

console.log('\n— 2 · called —')
const car0 = (await st()).pos
await p.evaluate(() => window.__oth.hank.call())
await sleep(600)
let h = await H()
check(h.state === 'coming', 'he is coming', h.state)
check(!!h.from && h.from.d >= 280 && h.from.d <= 900, 'he starts 280–900 m off along the road', h.from && Math.round(h.from.d))
await sleep(1500)
h = await H()
const seenAtStart = h.drawn
check(!seenAtStart, 'out of view where he starts', JSON.stringify({ x: h.x, z: h.z }))
check(/on his way/i.test((await card()) ?? ''), 'the card: on his way', await card())

console.log('\n— 3 · he comes, stops, climbs out, walks to the bonnet —')
let minGap = 1e9, maxV = 0
const t0 = Date.now()
while (Date.now() - t0 < 120000) {
  h = await H()
  const d = Math.hypot(h.x - car0[0], h.z - car0[1])
  if (h.state === 'coming') { minGap = Math.min(minGap, d); maxV = Math.max(maxV, h.v) }
  if (h.state === 'ready') break
  await sleep(250)
}
const took = (Date.now() - t0) / 1000
check(h.state === 'ready', `at the bonnet, ready (${took.toFixed(0)} s)`, h.state)
check(h.age < 70, 'there within 70 s of game time', `${h.age} s game, ${took.toFixed(0)} s wall`)
check(minGap > 5 && minGap < 16, 'the truck stops 5–16 m from the car', minGap.toFixed(1))
check(maxV > 8 && maxV <= 12.1, 'he drives at road speed (≤ 12 m/s)', maxV.toFixed(1))
check(h.afoot && h.solid, 'out on foot, the truck solid', JSON.stringify({ afoot: h.afoot, solid: h.solid }))
const car1 = (await st()).pos
check(Math.hypot(car1[0] - car0[0], car1[1] - car0[1]) < 0.6, 'our car never pushed', Math.hypot(car1[0] - car0[0], car1[1] - car0[1]).toFixed(2))
const c3 = await card()
check(/Repair/i.test(c3 ?? '') && /Fill/i.test(c3 ?? '') && /Kit/i.test(c3 ?? '') && /Can/i.test(c3 ?? '') && /Done/i.test(c3 ?? ''), 'the card: repair, fill up, kit, can, done', c3)
await p.evaluate(() => window.__oth.thirdPerson())
await sleep(400)
await p.screenshot({ path: `${dir}/1_ready.png` })
/** a frame from beside Hank (a harness camera — the play unchanged), then the chase camera back */
const closeShot = async (name, side = 1) => {
  const q = await H(), y = await p.evaluate(() => window.__oth.car.pos.y)
  const fx = -Math.sin(q.wh), fz = -Math.cos(q.wh)
  await p.evaluate((c) => window.__oth.camAt(c), [q.wx + fx * 3.2 + fz * 2.6 * side, y + 1.6, q.wz + fz * 3.2 - fx * 2.6 * side, q.wx, y + 0.6, q.wz])
  await sleep(700)
  await p.screenshot({ path: `${dir}/${name}.png` })
  await p.evaluate(() => window.__oth.camAt())
}
await closeShot('1b_at_bonnet')
if (process.env.COMP) {
  const q = await H(), c = await p.evaluate(() => window.__oth.fuel.comp())
  const dCar = c.car ? Math.hypot(c.car.x - q.x, c.car.z - q.z) : null, dHero = Math.hypot(c.x - q.wx, c.z - q.wz)
  console.log(`  the companion (${c.inCar}): his car ${dCar?.toFixed(1) ?? 'none'} m from the truck, he ${dHero.toFixed(1)} m from Hank`)
  check(dCar === null || dCar > 5.5, 'the truck clear of his car', dCar?.toFixed(1))
  check(dHero > 0.9, 'Hank clear of him', dHero.toFixed(1))
}
{ const q = await H(), y = await p.evaluate(() => window.__oth.car.pos.y); await p.evaluate((c) => window.__oth.camAt(c), [q.x + 7, y + 3, q.z + 7, q.x, y + 1, q.z]); await sleep(700); await p.screenshot({ path: `${dir}/1c_truck.png` }); await p.evaluate(() => window.__oth.camAt()) }

console.log('\n— 4 · repair, fill up, a kit, a can — at a garage\'s and a pump\'s prices —')
let a = await st()
const cost = a.cost
await p.evaluate(() => window.__oth.hank.press('Y'))
await sleep(1500)
h = await H()
check(h.working, 'at work', h.state)
await p.screenshot({ path: `${dir}/2_work.png` })
await closeShot('2b_working', -1)
await sleep(4000)
let z = await st()
check(z.whole, 'the car mended')
// (Hank's price HALF the garage's — 2026-12-13, main.ts HANK_SHARE)
check(a.coins - z.coins === Math.ceil(cost / 2), `paid half what a garage asks (${Math.ceil(cost / 2)} of ${cost} ◆)`, a.coins - z.coins)
const want = await p.evaluate(() => window.__oth.hank.fillCost())
a = z
await p.evaluate(() => window.__oth.hank.press('7'))
await sleep(4000)
z = await st()
check(z.fuel > 0.98, 'the tank full', z.fuel.toFixed(2))
check(a.coins - z.coins === want, `paid a pump's price (${want} ◆)`, a.coins - z.coins)
a = z
await p.evaluate(() => { window.__oth.hank.press('8'); window.__oth.hank.press('9') })
await sleep(500)
z = await st()
check(z.kits === 1 && z.cans === 1, 'a kit and a can bought', JSON.stringify({ kits: z.kits, cans: z.cans }))
check(a.coins - z.coins === 200 + 50, 'at their prices (a kit 200 ◆, a can 50 ◆)', a.coins - z.coins)

console.log('\n— 5 · DONE: home —')
await p.evaluate(() => window.__oth.hank.press('N'))
const back = await waitState('leaving', 30)
check(back.h.state === 'leaving', `back in the cab, driving off (${back.t.toFixed(0)} s)`, back.h.state)
const gone = await waitState('off', 70)
check(gone.h.state === 'off', `gone (${gone.t.toFixed(0)} s)`, gone.h.state)
check(!(await card()), 'the card down')

console.log('\n— 6 · called off; you drive off —')
await setUp(3)
await p.evaluate(() => window.__oth.hank.call()); await sleep(2000)
await p.evaluate(() => window.__oth.hank.press('N'))
let w6 = await waitState(['leaving', 'off'], 5)
check(['leaving', 'off'].includes(w6.h.state), 'called off on his way: he turns home', w6.h.state)
await waitState('off', 70)
await p.evaluate(() => window.__oth.hank.call())
const r6 = await waitState('ready', 120)
check(r6.h.state === 'ready', 'called again: there', r6.h.state)
await p.evaluate(() => { const c = window.__oth.car.pos; window.__oth.car.placeAt(c.x + 45, c.z, 0) })
w6 = await waitState(['back', 'out', 'leaving'], 6)
check(['back', 'out', 'leaving'].includes(w6.h.state), 'you drove off: he goes', w6.h.state)
await waitState('off', 80)

console.log('\n— 8 · near a garage: the GPS, no Hank —')
const g8 = await p.evaluate(() => window.__oth.hank.garage())
await p.evaluate((g) => { const o = window.__oth; o.car.placeAt(g.x + 120, g.z + 120, 0) }, g8)
await sleep(2500)
await p.evaluate(() => { const o = window.__oth; o.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash') })
await sleep(500)
const d8 = (await p.evaluate(() => window.__oth.hank.garage())).d
ids = await p.evaluate(() => window.__oth.wheelIds)
check(d8 < 500 && ids.includes('garagegps') && !ids.includes('hank'), `${Math.round(d8)} m from a garage: the GPS, no Hank`, ids.join(','))
await p.evaluate(() => window.__oth.hank.call())
await sleep(500)
check((await H()).state === 'off', 'calling sets the GPS, Hank stays home')

console.log('\n— 7 · a dead engine: the tow —')
await setUp(5)
// (2026-12-13: no fire, no blast — a car past a roadside fix is one whose engine is dead: blows on its nose till it is)
await p.evaluate(() => { const d = window.__oth.car.damage; for (let i = 0; i < 80 && !d.dead; i++) d.hit(0, 0.6, -2.1, 0, 0, 1, 25, 'crash') })
await sleep(800)
ids = await p.evaluate(() => window.__oth.wheelIds)
check(ids.includes('hank'), 'engine dead: CALL HANK on the wheel')
await p.evaluate(() => window.__oth.hank.call())
const r7 = await waitState('ready', 120)
check(r7.h.state === 'ready', 'he is there', r7.h.state)
check(/Tow to/i.test((await card()) ?? ''), 'the card offers the tow', await card())
a = await st()
const cost7 = a.cost
await p.evaluate(() => window.__oth.hank.press('Y'))
const g7 = await p.evaluate(() => window.__oth.hank.garage())
await p.waitForFunction(() => window.__oth.car.damage.whole, { timeout: 40000, polling: 300 }).catch(() => {})
await sleep(1500)
z = await st()
const at7 = await p.evaluate(() => window.__oth.hank.garage())
check(at7.d < 40, 'towed to the garage', `${Math.round(at7.d)} m from ${g7.name}`)
const b7 = await p.evaluate(() => window.__oth.busy)
check(!b7.onFoot, 'you came with it — at its wheel, not left where it burned', JSON.stringify(b7))
check(z.whole, 'mended there')
// (OUT ON THE APRON — 2026-12-13, the user: "when Hank takes me to the garage and I come out, I go into the garage again
//  because of the yellow circle": the car left past the circle, and no garage opens as it stands there)
await sleep(3000)
const gate7 = await p.evaluate(() => window.__oth.garageGate)
check(gate7.at === null, 'left outside the yellow circle', JSON.stringify(gate7))
check(!gate7.camHold && !gate7.cut, 'no garage opened by itself (no garage camera, no cut)', JSON.stringify(gate7))
// (the coins can grow meanwhile — the garage found the first time pays: the garage's own record of the repair read)
const lr7 = await p.evaluate(() => window.__oth.lastRepair)
check(!!lr7 && lr7.cost === Math.ceil(cost7 / 2) && lr7.paid === lr7.cost, `paid half the garage's price (${Math.ceil(cost7 / 2)} of ${cost7} ◆, no tow on top)`, JSON.stringify(lr7))
check((await H()).state === 'off', 'Hank gone')

check(!errs.length, 'no errors', errs.join(' | '))
await b.close()
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
