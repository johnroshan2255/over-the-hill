// garagetest.mjs [outDir] — THE GARAGE PLAYED (2026-12-03 — docs/GARAGE.md): a player with money —
//   1 the car's pull from a standstill timed on an airstrip (flat): stock
//   2 set down on the apron before Summit Repairs, crashed, driven (W) into its yellow circle: the door down, the
//     garage's screen open on REPAIR, the world out of the draw (World.focus, the scene's children hidden) — the frame's
//     time inside and out
//   3 mended for its price; UPGRADE › Engine › Stage 3 bought (its price taken), Tyres › Mud-terrain; PAINT looked at
//     (the car in the bay painted before it's bought) and bought (150 ◆); 360° INSPECT from each view — shots of each
//   4 VEHICLE: another car brought into the bay, looked at, the car driven back
//   5 Esc: out on the apron, the world drawn again, the circle yellow
//   6 the pull timed again: Stage 3 quicker
// Needs the dev server (PORT, 5200).   env: TIER (high)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'garage'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, TIER = process.env.TIER || 'high'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log('[err]', e.message) } })
await p.goto(`${BASE}/?save=0&tier=${TIER}&hour=15&weather=clear`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
const shot = (name) => p.screenshot({ path: `${out}/${name}.png` })
/** the mean frame (ms) over `ms` */
const frameMs = (ms = 2500) => p.evaluate((ms) => new Promise((res) => { const t = []; const f = (n) => { t.push(n); if (n - t[0] < ms) requestAnimationFrame(f); else res((t[t.length - 1] - t[0]) / (t.length - 1)) }; requestAnimationFrame(f) }), ms)

await p.evaluate(() => { const o = window.__oth; o.journal.coins = 6000 })

// ------------------------------------------------------------------------------------------ 1 / 6 the pull
const strip = await p.evaluate(async () => { const m = await import('/src/oth/Airstrips.ts'); const s = m.STRIPS[0]; return JSON.parse(JSON.stringify(s)) })
const pull = async (label) => {
  const r = await p.evaluate(async (s) => {
    const o = window.__oth, c = o.car
    // (the strip's one end, facing along it)
    // (from its middle, along it: half its length either way — more than 9 s of driving)
    const h = (s.heading * Math.PI) / 180, sx = s.x, sz = s.z
    c.physics.follow(sx, sz); c.sim.place(sx, o.height(sx, sz) + 0.6, sz, h)
    return { h, sx, sz }
  }, strip)
  await sleep(4500)
  await p.keyboard.down('KeyW')
  const t0 = Date.now(); let t60 = 0, v = 0
  while (Date.now() - t0 < 9000) { await sleep(100); v = await p.evaluate(() => window.__oth.car.speedKmh); if (!t60 && v >= 37.5) t60 = (Date.now() - t0) / 1000 } // (37.5 km/h: 60 on the speedometer — speed.ts)
  await p.keyboard.up('KeyW')
  await shot(`pull_${label.split(' ')[0]}`)
  console.log(`  ${label}: 0–60 km/h ${t60 ? t60.toFixed(2) + ' s' : '—'}, ${v.toFixed(0)} km/h after 9 s (from ${r.sx.toFixed(0)}, ${r.sz.toFixed(0)})`)
  await sleep(1500)
  return { t60: t60 || 99, v9: v }
}
console.log('\n— 1 · the pull, stock —')
const stock = await pull('stock')

// ------------------------------------------------------------------------------------------ 2 into the garage
console.log('\n— 2 · into the garage —')
const before = await p.evaluate(() => {
  const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), c = o.car
  const at = o.shops.local(s, 0, 0, 17.5)
  c.physics.follow(at.x, at.z); c.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, s.l.rot)
  c.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'); c.damage.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 9, 'crash')
  return { cost: c.damage.cost, whole: c.damage.whole, kids: o.scene.children.filter((c) => !c.userData.marker).length /* (the yellow circles of crates and places come and go as you move — Marker.ts) */, coins: o.coins }
})
check(!before.whole && before.cost > 0, `the car crashed: a ${before.cost} ◆ repair`)
await sleep(2500)
// (counted once settled at the shop: the airstrip's own things, where the pull ran, go a frame after the car leaves)
before.kids = await p.evaluate(() => window.__oth.scene.children.filter((c) => !c.userData.marker).length)
const outsideMs = await frameMs()
await shot('2a_apron')
// (driven in SLOWLY — over 25 km/h the circle says "Slow down"; since 2026-12-14 the cars reach that in 17 m: W held
//  only under 12 km/h)
let inAt = 0
for (let i = 0; i < 120; i++) {
  await sleep(100)
  const g = await p.evaluate(() => ({ in: !!window.__oth.garage, kmh: window.__oth.car.speedKmh }))
  if (g.in) { inAt = i + 1; break }
  if (g.kmh < 12) await p.keyboard.down('KeyW'); else await p.keyboard.up('KeyW')
}
await p.keyboard.up('KeyW')
check(inAt > 0, 'driven into the yellow circle: the garage taken')
await p.waitForFunction(() => window.__oth.garage?.ui, { timeout: 15000, polling: 200 }).catch(() => {})
await sleep(1500)
const g = await p.evaluate(() => window.__oth.garage)
check(!!g?.ui, 'the garage screen open')
check(g?.ui?.tab === 'Repair', `opened on REPAIR (the car is damaged): ${g?.ui?.tab}`)
check(g?.focused && g.drawn <= 6, `the world out of the draw: ${g?.drawn} of ${before.kids} scene children drawn, World.focus ${g?.focused}`)
{ const a = await p.evaluate(() => window.__oth.audio()); check(a.indoors === true, `none of the world's sound inside (indoors ${a.indoors}, the world's gain ${a.world})`) }
const insideMs = await frameMs()
console.log(`  frame: outside ${outsideMs.toFixed(2)} ms, in the garage ${insideMs.toFixed(2)} ms`)
await shot('2b_garage_repair')

// ------------------------------------------------------------------------------------------ 3 repair, upgrade, paint, inspect
console.log('\n— 3 · repair, upgrades, paint, inspect —')
{
  const c0 = await p.evaluate(() => window.__oth.coins)
  await p.keyboard.press('Enter'); await sleep(800)
  const r = await p.evaluate(() => ({ whole: window.__oth.car.damage.whole, coins: window.__oth.coins, lr: window.__oth.lastRepair }))
  check(r.whole && c0 - r.coins === r.lr?.paid, `REPAIR: mended for ${c0 - r.coins} ◆ (${r.lr?.cost} ◆)`)
  await shot('3a_repaired')
  // the engine: Stage 3
  await p.evaluate(() => window.__oth.garageUi.go('Upgrade', 'engine', 3)); await sleep(500)
  await shot('3b_upgrade_engine')
  const e0 = await p.evaluate(() => ({ coins: window.__oth.coins, peak: window.__oth.car.sim.drivetrain?.R?.power?.peakPower }))
  await p.keyboard.press('Enter'); await sleep(800)
  const e1 = await p.evaluate(() => ({ coins: window.__oth.coins, peak: window.__oth.car.sim.drivetrain?.R?.power?.peakPower, up: window.__oth.journal.upgrades }))
  check(e0.coins - e1.coins === 1600, `Stage 3 bought: −${e0.coins - e1.coins} ◆`)
  check(!e0.peak || e1.peak > e0.peak * 1.2, `the car driven retuned: peak power ${(e0.peak / 1000).toFixed(0)} → ${(e1.peak / 1000).toFixed(0)} kW`)
  // tyres: mud-terrain; armour 1
  await p.evaluate(() => window.__oth.garageUi.go('Upgrade', 'tyres', 2)); await sleep(300)
  await p.keyboard.press('Enter'); await sleep(500)
  await p.evaluate(() => window.__oth.garageUi.go('Upgrade', 'armour', 1)); await sleep(300)
  await p.keyboard.press('Enter'); await sleep(500)
  const arm = await p.evaluate(() => window.__oth.car.damage.toughness)
  check(arm < 1, `armour fitted: blows ×${arm}`)
  await shot('3c_upgrade_armour')
  // paint: looked at (on the car before it's bought), then bought
  await p.evaluate(() => window.__oth.garageUi.go('Paint', undefined, 4)); await sleep(800)
  await shot('3d_paint_preview')
  const pc0 = await p.evaluate(() => window.__oth.coins)
  await p.keyboard.press('Enter'); await sleep(700)
  const pc1 = await p.evaluate(() => ({ coins: window.__oth.coins, paint: JSON.parse(localStorage.getItem('overhill.settings.v1') ?? localStorage.getItem('oth.settings') ?? '{}').paints }))
  check(pc0 - pc1.coins === 150, `resprayed for ${pc0 - pc1.coins} ◆`)
  // inspect from each view
  await p.keyboard.press('KeyF'); await sleep(400)
  for (const v of ['orbit', 'front', 'side', 'rear', 'top', 'wheel']) {
    await p.evaluate((v) => document.querySelectorAll('.gx-view').forEach((e) => { if (e.textContent.toLowerCase() === (v === 'orbit' ? '360°' : v)) e.click() }), v)
    await sleep(1300)
    await shot(`3e_inspect_${v}`)
  }
  // a drag turns it
  const cam0 = await p.evaluate(() => [window.__oth.camera?.position?.x ?? 0])
  await p.mouse.move(640, 360); await p.mouse.down(); await p.mouse.move(900, 360, { steps: 8 }); await p.mouse.up(); await sleep(800)
  await shot('3f_dragged')
  await p.keyboard.press('KeyF'); await sleep(400)
}

// ------------------------------------------------------------------------------------------ 4 another car in the bay
console.log('\n— 4 · another car brought in —')
{
  const id0 = await p.evaluate(() => window.__oth.car.id)
  await p.evaluate(() => window.__oth.garageUi.go('Vehicle')); await sleep(500)
  await p.keyboard.press('ArrowRight'); await sleep(200); await p.keyboard.press('ArrowRight')
  await p.waitForFunction((id0) => window.__oth.car.id !== id0 && !window.__oth.car.loading, { timeout: 20000, polling: 200 }, id0).catch(() => {})
  await sleep(1500)
  const id1 = await p.evaluate(() => window.__oth.car.id)
  check(id1 !== id0, `the car looked at brought into the bay: ${id0} → ${id1}`)
  await shot('4a_vehicle')
  await p.evaluate(() => window.__oth.garageUi.go('Upgrade')); await sleep(200)
  await p.waitForFunction((id0) => window.__oth.car.id === id0 && !window.__oth.car.loading, { timeout: 20000, polling: 200 }, id0).catch(() => {})
  check((await p.evaluate(() => window.__oth.car.id)) === id0, 'leaving VEHICLE: the car driven back in the bay')
}

// ------------------------------------------------------------------------------------------ 5 out
console.log('\n— 5 · out of the garage —')
await p.keyboard.press('Escape')
await p.waitForFunction(() => !window.__oth.garage, { timeout: 20000, polling: 200 }).catch(() => {})
await sleep(2000)
const after = await p.evaluate(() => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'); return { kids: o.scene.children.filter((c) => !c.userData.marker).length /* (the yellow circles of crates and places come and go as you move — Marker.ts) */, grass: o.parts().grass.visible, terrain: !!o.parts().terrain.visible, busy: s.busy, door: s.door, held: o.car.held, focused: o.world?.focused } })
check(after.kids === before.kids && after.grass && after.terrain, `the world drawn again: ${after.kids} scene children (${before.kids} before), the grass and the ground shown`)
check(after.busy === 'free' && after.door === 0 && !after.held, `out on the apron: the door up, the circle free, the car ours (${JSON.stringify(after)})`)
{ const a = await p.evaluate(() => window.__oth.audio()); check(a.indoors === false, `the world heard again (indoors ${a.indoors})`) }
await shot('5a_out')

console.log('\n— 6 · the pull, Stage 3 —')
const tuned = await pull('stage 3 + mud-terrain + armour')
check(tuned.t60 < stock.t60 || tuned.v9 > stock.v9, `quicker with Stage 3: 0–60 ${stock.t60} → ${tuned.t60} s; 9 s: ${stock.v9.toFixed(0)} → ${tuned.v9.toFixed(0)} km/h`)

check(errs.length === 0, `no page errors (${errs.length})`)
await b.close()
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
