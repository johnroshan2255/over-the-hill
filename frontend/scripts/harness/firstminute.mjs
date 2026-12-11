// firstminute.mjs [outDir] — A NEW GAME'S FIRST MINUTE (2026-12-10 — the user: "to make people play at least 1 min we
// need something interesting at the beginning … make the circles thing and shorten Hank's speech"):
//   1  a new game (Hank's helper due): Hank's first line points at the circles; his script 4 beats (was 8)
//   2  the STARTER CRATES (start.ts `starters`, Crates.starter): 3, each settled on dry ground in its yellow circle
//   3  DRIVEN, as a player would — from the knoll to each in turn (a driver on the car's own controls), E at each:
//      paid, and WHEN, in seconds from driving off (the first by ~10 s on W alone; the others by the game's autopilot,
//      which creeps off-road at ~6 km/h — a player is quicker)
//   4  a continued game (no helper): no starter crates; shots of the first view and a circle
//   node scripts/harness/firstminute.mjs <outDir>   env: PORT (5200) TIER (low) Q (more of the query, e.g. knollpad=0)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'firstminuteshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const errs = []
const open = async (b, extra) => {
  const p = await b.newPage()
  p.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message) })
  await p.goto(`http://localhost:${PORT}/?sound=0&save=0&tier=${process.env.TIER || 'low'}&solorace=0&dpr=fixed${extra}${process.env.Q ? `&${process.env.Q}` : ""}`, { waitUntil: 'load', timeout: 120000 })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
  return p
}

// ---- 1 a new game
let b = await launch()
let p = await open(b, '&tour=1')
await p.waitForFunction(() => window.__oth.tour?.step?.say?.length > 10, { timeout: 60000, polling: 200 }).catch(() => {})
await sleep(1500)
const s1 = await p.evaluate(() => ({ step: window.__oth.tour.step, card: document.querySelector('.oth-hank')?.textContent ?? '' }))
console.log(`  Hank: "${s1.step?.say}" (beat ${s1.step?.i + 1} of ${s1.step?.n})`)
check(s1.step && s1.step.n <= 4 && /circle/i.test(s1.step.say), `Hank's first line points at the circles; ${s1.step?.n} beats (was 8)`)
await p.screenshot({ path: `${out}/1-first-view.png` })

// ---- 2 the starter crates
await p.keyboard.down('KeyW'); await sleep(400); await p.keyboard.up('KeyW') // (driving: the crates settle as you play)
await p.waitForFunction(() => window.__oth.crates.spots.filter((s) => s.free && s.state !== 0).length >= 1, { timeout: 30000, polling: 250 }).catch(() => {})
const st = await p.evaluate(() => window.__oth.crates.spots.filter((s) => s.free).map((s) => ({ id: s.id, state: s.state, x: s.x, y: s.y, z: s.z, coins: s.coins, tx: s.tx, tz: s.tz })))
console.log('  starters:', st.map((s) => `${s.id} state ${s.state} at (${s.x.toFixed(0)}, ${s.z.toFixed(0)}) ${Math.hypot(s.x - s.tx, s.z - s.tz).toFixed(1)} m from its point, ◆ ${s.coins}`).join(' · '))
check(st.length === 3 && st[0].state === 1, 'three starter crates, the first standing (the others settle as you come near)')

// ---- 3 driven to each
const car0 = await p.evaluate(() => { const c = window.__oth.car.pos; return [c.x, c.z] })
const got = []
const T0 = Date.now()
const trace = setInterval(async () => { try { const q = await p.evaluate(() => { const o = window.__oth; return [o.car.pos.x.toFixed(0), o.car.pos.z.toFixed(0), o.car.speedKmh.toFixed(0), o.car.held ?? null] }); console.log(`    ${((Date.now() - T0) / 1000).toFixed(0)} s: ${q.join(' ')}`) } catch {} }, 3000)
let shot = false
await p.evaluate(() => { window.__fmGo = (x, z) => { window.__fmGo0 = [x, z] } })
for (const s0 of st) {
  // (toward its point till it has settled, then to the crate)
  let s = s0
  const tS = Date.now()
  for (;;) {
    if (Date.now() - tS > 60000) { console.log('  (never settled — 60 s)'); break }
    s = await p.evaluate((id) => { const q = window.__oth.crates.spots.find((v) => v.id === id); return { id, state: q.state, x: q.x, z: q.z, tx: q.tx, tz: q.tz, coins: q.coins } }, s0.id)
    if (s.state !== 0) break
    await p.evaluate((x, z) => { window.__fmGo?.(x, z) }, s.tx, s.tz)
    await sleep(250)
  }
  if (s.state !== 1) { console.log(`  crate ${s.id}: none (state ${s.state})`); continue }
  // (THE GAME'S OWN AUTOPILOT — round the trees and rocks, as a player steers — to 25 m of it; then the last metres slow)
  await p.evaluate((x, z) => { const o = window.__oth; if (window.__fmOrig) o.car.pilot = window.__fmOrig; window.__fmOrig ??= o.car.pilot; o.guide.set({ world: o.world.id, x, z, name: 'crate' }, o.car.pos) }, s.x, s.z)
  await sleep(300)
  const far = await p.evaluate((x, z) => Math.hypot(window.__oth.car.pos.x - x, window.__oth.car.pos.z - z), s.x, s.z)
  if (far > 26) {
    await p.evaluate(() => window.__oth.autopilot.start())
    await p.waitForFunction(() => !window.__oth.autopilot.on, { timeout: 60000, polling: 100 }).catch(() => {})
  }
  await p.evaluate((x, z) => {
    const o = window.__oth, car = o.car
    window.__fmDone = false
    window.__fmGo = (nx, nz) => { x = nx; z = nz }
    car.pilot = (dt, sim) => {
      const t = sim.body.translation(), d = Math.hypot(x - t.x, z - t.z), v = Math.abs(sim.speed)
      let err = Math.atan2(-(x - t.x), -(z - t.z)) - sim.heading
      err = Math.atan2(Math.sin(err), Math.cos(err))
      // (as a player: a target behind and near — back up turning, a three-point turn; slow into the circle)
      const target = d < 3.2 ? 0 : Math.min(15, 1.5 + d * 0.3) * Math.max(0.3, Math.cos(err))
      const c = sim.controls
      c.boost = false; c.footBrake = 0; c.lift = 0; c.parked = false; c.handbrake = false
      const back = false // (forward only, slowed on full lock — no three-point turns: a player's would be quicker)
      c.steer = Math.max(-1, Math.min(1, (back ? err : -err) * 2.2))
      const over = v - target
      c.throttle = back ? -1 : over < 0 ? Math.min(1, -over * 0.4 + 0.35) : 0
      c.brake = back ? false : over > 1 || d < 3.2
      if (d < 3.6 && v < 1) window.__fmDone = true
      return true
    }
  }, s.x, s.z)
  await p.waitForFunction(() => window.__fmDone, { timeout: 60000, polling: 100 }).catch(() => {})
  await sleep(500)
  if (!shot) { shot = true; await p.screenshot({ path: `${out}/2-at-a-starter.png` }) }
  const before = await p.evaluate(() => window.__oth.coins)
  await p.keyboard.press('KeyE')
  await sleep(700)
  const r = await p.evaluate((id) => ({ coins: window.__oth.coins, state: window.__oth.crates.spots.find((q) => q.id === id)?.state }), s.id)
  const t = (Date.now() - T0) / 1000
  got.push({ id: s.id, paid: r.coins - before, t, state: r.state })
  console.log(`  crate ${s.id}: ◆ +${r.coins - before} at ${t.toFixed(1)} s from driving off (state ${r.state})`)
}
clearInterval(trace)
await p.evaluate(() => { window.__oth.car.pilot = null })
check(got.length === 3 && got.every((g, i) => g.paid === st[i].coins && g.state === 3), `all three paid (${got.map((g) => g.paid).join(', ')} ◆)`)
// (the harness drives at ≤ 54 km/h and stops dead at each: a player is no slower)
// (the times past the first are the AUTOPILOT's — it creeps off-road at ~6 km/h; a player drives it at 30–40)
check(got[0]?.t < 15, `the first at ${got[0]?.t.toFixed(0)} s, the last at ${got[2]?.t.toFixed(0)} s (${Math.hypot(st[2].x - car0[0], st[2].z - car0[1]).toFixed(0)} m from the start)`)
await b.close()

// ---- 4 a continued game: none
b = await launch()
p = await open(b, '&tour=0')
await sleep(3000)
const none = await p.evaluate(() => window.__oth.crates.spots.filter((s) => s.free).length)
check(none === 0, `a game without the helper: no starter crates (${none})`)
await b.close()

check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? 'all passed' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
