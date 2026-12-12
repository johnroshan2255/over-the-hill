// fueltest.mjs — PETROL IN SOLO (2026-12-12, docs/PLAN_fuel_chute.md §5): the gauge and the cans on the HUD; the tank
// burnt by driving (a full one ~30 min of ordinary driving — measured flat out here, and with the MILEAGE upgrade); the
// last of it coughing, then dry: the engine stops, the car rolls to a stop, the hint; a can poured; the pumps — ten
// circles (six stations, four shops), the card in one, FILL by the litre, BUY CANS up to five; the GPS to the nearest;
// the stations on the map; the tank kept over a reload (save.ts). Shots of a station by day and at night.
//   node scripts/harness/fueltest.mjs <outDir>   env PORT (5200), TIER (high)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'fuel'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, TIER = process.env.TIER || 'high'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what, detail = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log('[err]', e.message) } })
const Q = `tier=${TIER}&hour=15&weather=clear&tour=0&intro=0&solorace=0&tips=0&events=0`
await p.goto(`${BASE}/?save=0&${Q}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
const shot = (name) => p.screenshot({ path: `${out}/${name}.png` })
const F = () => p.evaluate(() => { const f = window.__oth.fuel; return { level: f.level, on: f.on, dry: f.dry, cans: f.cans, at: f.at, card: f.card, gauge: f.gauge, cansHud: f.cansHud, busy: f.busy, kmh: window.__oth.car.speedKmh } })
/** the car put at (x, z) facing h, the land round it streamed in, settled */
const put = async (x, z, h = 0, wait = 6000) => {
  await p.evaluate((x, z, h) => { const o = window.__oth, c = o.car; c.damage?.repair(); c.physics.follow(x, z); c.sim.place(x, o.height(x, z) + 0.6, z, h) }, x, z, h)
  await sleep(wait)
}
const hold = async (key, ms) => { await p.keyboard.down(key); await sleep(ms); await p.keyboard.up(key) }

console.log('— 1 · the HUD —')
let s = await F()
check(s.on, 'petrol burnt in play (fuelOn)')
check(s.gauge?.shown && /scaleX\(1(\.00)?\)/.test(s.gauge.w), 'the gauge under the speed, full', JSON.stringify(s.gauge))
check(s.cansHud === String(s.cans), `the cans beside the kits: ${s.cansHud}`)

// (a long straight: the first airstrip — the land's own, flat)
const strip = await p.evaluate(async () => { const m = await import('/src/oth/Airstrips.ts'); return JSON.parse(JSON.stringify(m.STRIPS[0])) })
const sh = (strip.heading * Math.PI) / 180
// (from the strip's near end, the whole of it ahead — the car's forward is (−sin h, −cos h))
const back = strip.length / 2 - 25
const startRun = async () => { await put(strip.x + Math.sin(sh) * back, strip.z + Math.cos(sh) * back, sh, 5000) }

console.log('\n— 2 · the burn —')
const burn = async (label) => {
  await startRun()
  await p.evaluate(() => { window.__oth.fuel.level = 1 })
  const a = (await F()).level
  await hold('KeyW', 10000)
  const d = a - (await F()).level
  console.log(`  ${label}: ${(d * 100).toFixed(3)} % in 10 s flat out → a full tank ${(10 / d / 60).toFixed(1)} min flat out`)
  await hold('KeyS', 2500)
  return d
}
const dStock = await burn('stock')
// (flat out burns 1 / (0.12 + 0.88·0.55) of the average: a full tank ~18 min flat out, 30 at the average)
check(dStock > 0.0065 && dStock < 0.0125, 'stock: ~18 min flat out (30 at ordinary driving)', `${(10 / dStock / 60).toFixed(1)} min`)
await p.evaluate(() => { const o = window.__oth; (o.journal.upgrades ??= {})[o.car.id] = { mileage: [3, 3] }; o.car.retune() })
const dMile = await burn('Mileage 3')
check(Math.abs(dMile / dStock - 0.5) < 0.08, 'Mileage 3: half the share a second (−25 % burnt, a tank half again)', `× ${(dMile / dStock).toFixed(2)}`)
await p.evaluate(() => { const o = window.__oth; delete o.journal.upgrades[o.car.id]; o.car.retune() })

console.log('\n— 3 · running dry —')
await startRun()
await p.evaluate(() => { window.__oth.fuel.level = 0.006 })
await p.keyboard.down('KeyW')
let dryAt = 0, vmax = 0
const t0 = Date.now()
while (Date.now() - t0 < 30000) { await sleep(200); s = await F(); vmax = Math.max(vmax, s.kmh); if (s.dry && !dryAt) { dryAt = Date.now(); break } }
check(!!dryAt, 'the last of it burnt: dry', `${((dryAt - t0) / 1000).toFixed(1)} s, ${vmax.toFixed(0)} km/h top`)
await sleep(800)
const v1 = (await F()).kmh
await sleep(4000)
s = await F()
check(s.kmh < v1 - 3 || s.kmh < 2, 'dry with the gas held: the car slows (no drive)', `${v1.toFixed(0)} → ${s.kmh.toFixed(0)} km/h`)
const hud = await p.evaluate(() => document.querySelector('.oth-toast')?.textContent ?? '')
check(/Out of petrol/.test(hud), 'told: out of petrol', hud)
check((await F()).gauge?.low, 'the gauge red and blinking')
await p.keyboard.up('KeyW')
await shot('dry')
await hold('KeyS', 6000)

console.log('\n— 4 · a can —')
await startRun()
await p.evaluate(() => { window.__oth.fuel.level = 0 })
await p.evaluate(() => { window.__oth.fuel.cans = 2 })
await p.evaluate(() => window.__oth.fuel.useCan())
await sleep(2200)
s = await F()
check(Math.abs(s.level - 0.25) < 0.01 && s.cans === 1 && !s.dry, 'a can poured: a quarter tank, one fewer carried', `${s.level.toFixed(3)}, ${s.cans}`)
await p.keyboard.down('KeyW'); await sleep(3000)
const dbg = await p.evaluate(() => { const c = window.__oth.car; return { held: c.held, thr: c.sim.controls.throttle, brake: c.sim.controls.brake, gear: c.gear, fuel: c.fuel, rpm: c.sim.drivetrain?.rpm } })
await p.keyboard.up('KeyW')
check((await F()).kmh > 15, 'it drives again', JSON.stringify(dbg))
await hold('KeyS', 3000)

console.log('\n— 5 · the pumps —')
const pumps = await p.evaluate(() => window.__oth.fuel.pumps)
check(pumps.length === 10 && pumps.filter((q) => q.kind === 'fuel').length === 6, 'ten pumps: six stations, four shops', pumps.map((q) => q.name).join(', '))
await p.evaluate(() => { window.__oth.journal.coins = 1000; window.__oth.fuel.level = 0.3; window.__oth.fuel.cans = 0 })
for (const which of ['shop', 'fuel']) {
  const q = pumps.find((x) => x.kind === which)
  await put(q.x, q.z, 0, 7000)
  s = await F()
  check(s.at === q.name && /Petrol/i.test(s.card ?? ''), `stopped in ${q.name}'s circle: the card`, s.card ?? 'none')
  await shot(`card_${which}`)
  if (which === 'shop') {
    const c0 = await p.evaluate(() => window.__oth.journal.coins)
    await p.evaluate(() => window.__oth.fuel.fill())
    await sleep(3500)
    s = await F()
    const c1 = await p.evaluate(() => window.__oth.journal.coins)
    check(s.level > 0.99 && Math.abs(c0 - c1 - 84) <= 1, 'FILL: 70 % for 84 ◆ (120 a tank — what idling burnt meanwhile on top)', `${s.level.toFixed(3)}, −${c0 - c1} ◆`)
    for (let k = 0; k < 6; k++) { await p.evaluate(() => window.__oth.fuel.buy()); await sleep(150) }
    s = await F()
    const c2 = await p.evaluate(() => window.__oth.journal.coins)
    check(s.cans === 5 && c1 - c2 === 250 && s.cansHud === '5', 'BUY CANS: five, 50 ◆ each, no sixth', `${s.cans}, −${c1 - c2} ◆`)
  }
}
// (the station by day: from the way — the shot's camera the chase's, the car in the circle)
await p.evaluate(() => { window.__oth.hour = 21.5 })
await sleep(2500)
await shot('station_night')
await p.evaluate(() => { window.__oth.hour = 15 })
// the GPS: the nearest pump from a spot between
await p.evaluate(() => { window.__oth.fuel.level = 0.2 })
await put(strip.x, strip.z, sh, 4000)
const near = await p.evaluate(() => { const o = window.__oth, c = o.car.pos; let best = null, bd = 1e9; for (const q of o.fuel.pumps) { const d = Math.hypot(q.x - c.x, q.z - c.z); if (d < bd) { bd = d; best = q.name } } return best })
console.log(`  the nearest pump from the strip: ${near}`)

console.log('\n— 6 · the map —')
await p.keyboard.press('Tab')
await sleep(1500)
await shot('map')
await p.keyboard.press('Tab')
await sleep(500)

console.log('\n— 7 · kept over a reload —')
await p.goto(`${BASE}/?save=1&${Q}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(4000)
await p.evaluate(() => { window.__oth.fuel.level = 0.42; window.dispatchEvent(new Event('pagehide')) })
await p.reload({ waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(4000)
// (behind the title the car is the title's: CONTINUE puts the journey's back — read what's kept, and the car once in play)
const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('overhill.fuel.v1') ?? 'null'))
console.log('  kept:', JSON.stringify(kept))
check(kept && Object.values(kept.cars).some((v) => Math.abs(v - 0.42) < 0.002), 'the tank saved (save.ts overhill.fuel.v1)')
await p.evaluate(() => localStorage.clear())

check(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '))
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
await b.close()
process.exit(ok ? 0 : 1)
