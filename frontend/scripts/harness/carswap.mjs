// carswap.mjs [outDir] — CHANGING CARS AND BACK (2026-12-06 — the user: "i bought a new car with money, and drove it a bit
// and then i switched back to my previous car — it was damaged, so persist the damage until it's repaired. also when i
// switch back to other vehicles the game got stuck: the car was not showing, in the garage no cars showing"):
//   1 the Offroader crashed (a repair's price)
//   2 A GARAGE › VEHICLE (2026-12-12: the pause menu has no GARAGE — docs/PLAN_hank.md): another car bought, out — the
//     car swapped in; driven a bit
//   3 a garage again: the car in its bay; VEHICLE › the Offroader picked, the menu closed — back in it, drawn,
//     driving, ITS DAMAGE as it was left (the same price)
//   4 again to the new car and back once more — each time drawn, driving, the Offroader's damage kept
//   5 SAVED AND LOADED: the journey saved, the page loaded again (Continue) — the Offroader's damage still there; then a
//     shop's GARAGE: in by its circle, VEHICLE › the bought car driven off in, in again, the Offroader back — drawn
// (needs a dev server — PORT, 5200; its own localStorage: a fresh profile — the journey written and read in it)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const dir = process.argv[2] || 'vg/carswap'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const BASE = `http://localhost:${process.env.PORT || 5200}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-carswap-'))
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', userDataDir: profile, protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log('  [pageerror]', e.message) } })
p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon|AudioContext|ERR_|404/.test(t)) { errs.push(t.slice(0, 300)); console.log('  [console error]', t.slice(0, 300)) } } })
const shot = (n) => p.screenshot({ path: `${dir}/${n}.png` })
const ready = () => p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
await p.goto(`${BASE}/?tier=low&hour=12&weather=clear&sound=0&tips=0&tour=0&solorace=0`, { waitUntil: 'load' })
await ready()
await sleep(4000)
const VEH = await p.evaluate(async () => (await import('/src/gameplay/vehicle/catalogue.ts')).VEHICLES.map((v) => v.id))

/** the car as the game has it: which, drawn (its root in the scene, visible, meshes in it), driving, its damage */
const carNow = () => p.evaluate(() => {
  const o = window.__oth, c = o.car
  let meshes = 0, vis = 0
  c.root.traverse((x) => { if (x.isMesh) { meshes++; if (x.visible) vis++ } })
  let inScene = false
  for (let q = c.root; q; q = q.parent) if (q === o.scene) inScene = true
  return { id: c.id, loading: c.loading, sim: !!c.sim, model: !!c.model, visible: c.root.visible, inScene, meshes, vis, cost: c.damage?.cost ?? null, whole: c.damage?.whole ?? null, kmh: c.speedKmh, x: c.pos.x, z: c.pos.z, dented: [...c.dented.keys()] }
})
const drawn = (s) => s.sim && s.model && s.visible && s.inScene && s.vis > 3 && !s.loading
// (driven from where the game set the car down — the knoll's pad, open ground ahead: out of a garage the car faces
//  whatever stands by its door — at Summit Repairs a birch, which dented it — 2026-12-12)
let home = null
const drive = async (ms) => {
  await p.evaluate((h) => { const o = window.__oth, c = o.car; c.physics.follow(h.x, h.z); c.sim.place(h.x, o.height(h.x, h.z) + 0.4, h.z, h.h) }, home)
  await sleep(2500)
  await p.keyboard.down('KeyW'); await sleep(ms); await p.keyboard.up('KeyW'); await sleep(800)
}
/** Into Summit Repairs' garage by its yellow circle: rolled in slowly, its screen up */
const intoShop = async (label) => {
  await p.evaluate(() => {
    const o = window.__oth, sh = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), c = o.car
    // (away from it first: a garage opens once the car has left its circle and come back)
    const off = o.shops.local(sh, 0, 0, 90)
    c.physics.follow(off.x, off.z); c.sim.place(off.x, o.height(off.x, off.z) + 0.6, off.z, sh.l.rot)
  })
  await sleep(2500)
  await p.evaluate(() => {
    const o = window.__oth, sh = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), c = o.car
    const at = o.shops.local(sh, 0, 0, 17.5)
    c.physics.follow(at.x, at.z); c.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, sh.l.rot)
  })
  await sleep(2500)
  // (rolled in slowly — over 25 km/h the garage says "slow down" and the car goes on past its circle)
  for (let i = 0; i < 80 && !(await p.evaluate(() => !!window.__oth.garage)); i++) {
    const v = await p.evaluate(() => window.__oth.car.speedKmh)
    if (v < 12) await p.keyboard.down('KeyW'); else await p.keyboard.up('KeyW')
    await sleep(100)
  }
  await p.keyboard.up('KeyW')
  await p.waitForFunction(() => window.__oth.garage?.ui, { timeout: 20000, polling: 200 }).catch(() => {})
  await sleep(1500)
  check(await p.evaluate(() => !!window.__oth.garage?.ui), `${label}: in the garage, its screen up`)
  if (!(await p.evaluate(() => !!window.__oth.garage?.ui))) { await shot(`${label}_notin`); console.log('  state:', JSON.stringify(await p.evaluate(() => { const o = window.__oth, sh = o.shops.list.find((q) => q.l.name === 'Summit Repairs'); return { car: [Math.round(o.car.pos.x), Math.round(o.car.pos.z)], kmh: o.car.speedKmh, garage: !!o.garage, busy: sh.busy, door: sh.door, front: !!document.querySelector('.oh-front'), held: o.car.held, fade: !!document.querySelector('.oth-fade'), gate: o.garageGate } }))) }
}
// (2026-12-12 — docs/PLAN_hank.md: the pause menu has no GARAGE any more — in a game a car is changed in a garage, by
//  its yellow circle: the same VEHICLE tab, the same pick; the name kept for the steps below)
const pauseGarage = async (id, label) => {
  await intoShop(label)
  const stage = await p.evaluate(() => { const g = window.__oth.garage; return g ? { id: g.driven, model: !!window.__oth.garageRoom } : null })
  await shot(`${label}_stage`)
  await p.evaluate(() => window.__oth.garageUi.go('Vehicle')); await sleep(600)
  // the car's tile (the catalogue's order): a click looks at it, the next picks it — a car not ours asks first, the
  // next confirms the buy
  const i = VEH.indexOf(id)
  const tile = () => p.evaluate((i) => { const t = document.querySelectorAll('.gx-carousel .gx-tile')[i]; if (!t) return null; t.click(); return t.textContent }, i)
  const t0 = await tile()
  await sleep(1500)
  for (let k = 0; k < 4; k++) {
    if (await p.evaluate((id) => JSON.parse(localStorage.getItem('overhill.settings.v1') ?? '{}').car === id, id)) break
    await tile(); await sleep(900)
  }
  const sel = { i, tile: t0 }
  await sleep(800)
  await shot(`${label}_picked`)
  const picked = await p.evaluate(() => JSON.parse(localStorage.getItem('overhill.settings.v1') ?? '{}').car)
  // out of the garage
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => !window.__oth.garage, { timeout: 30000, polling: 200 }).catch(() => {})
  await p.waitForFunction((id) => window.__oth.car.id === id && !window.__oth.car.loading, { timeout: 30000, polling: 200 }, id).catch(() => {})
  await sleep(2500)
  return { stage, tab: true, sel, picked }
}

// ---- 1 crashed
home = await p.evaluate(() => { const o = window.__oth, c = o.car, f = new o.car.root.position.constructor(0, 0, -1).applyQuaternion(c.root.quaternion); return { x: c.pos.x, z: c.pos.z, h: Math.atan2(-f.x, -f.z) } })
console.log('  home:', JSON.stringify(home))
console.log('— 1 · the Offroader crashed —')
await p.evaluate(() => { window.__oth.journal.coins = 9000 })
const first = (await carNow()).id
await p.evaluate(() => { const c = window.__oth.car; c.damage.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'); c.damage.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 9, 'crash') })
await sleep(1500)
const s1 = await carNow()
check(!s1.whole && s1.cost > 0, `${first} crashed: a ${s1.cost} ◆ repair`)
// ---- 2 another bought in the pause menu's garage
console.log('— 2 · A GARAGE: another car bought —')
const other = process.env.OTHER || VEH.find((v) => v !== first && !['offroader'].includes(v))
let r = await pauseGarage(other, '2')
console.log(`  stage ${JSON.stringify(r.stage)}, tile ${r.sel.i} (${r.sel.tile}), saved car ${r.picked}, coins ${await p.evaluate(() => window.__oth.coins)}`)
let s = await carNow()
check(s.id === other && drawn(s), `in the ${other}: ${JSON.stringify({ ...s, dented: undefined })}`)
await drive(3000)
s = await carNow()
check(s.kmh > 5 || Math.hypot(s.x - s1.x, s.z - s1.z) > 5, `driven: ${s.kmh.toFixed(0)} km/h`)
await shot('2_driving')
// ---- 3 back to the first
console.log('— 3 · A GARAGE: back to the first car —')
r = await pauseGarage(first, '3')
check(!!r.stage?.model, `the garage's turntable shows a car (${JSON.stringify(r.stage)})`)
s = await carNow()
check(s.id === first && drawn(s), `back in the ${first}, drawn: ${JSON.stringify({ ...s, dented: undefined })}`)
check(!s.whole && s.cost === s1.cost, `its damage kept: a ${s.cost} ◆ repair (${s1.cost} when left)`)
await drive(3000)
s = await carNow()
check(s.kmh > 5, `driving: ${s.kmh.toFixed(0)} km/h`)
await shot('3_back')
// ---- 4 again and back
console.log('— 4 · again, and back —')
for (let k = 0; k < 2; k++) {
  r = await pauseGarage(other, `4${k}a`)
  s = await carNow()
  check(s.id === other && drawn(s) && !!r.stage?.model, `${k + 1}: the ${other}, drawn; the turntable's car ${r.stage?.model}`)
  r = await pauseGarage(first, `4${k}b`)
  s = await carNow()
  check(s.id === first && drawn(s) && !!r.stage?.model && s.cost === s1.cost, `${k + 1}: the ${first}, drawn, its ${s.cost} ◆ damage; the turntable's car ${r.stage?.model}`)
}
// ---- 5 saved and loaded
console.log('— 5 · in the other car, saved, the page loaded again —')
// (left in the ${other}: the ${first}'s damage is a car not driven when the journey is saved)
r = await pauseGarage(other, '5a')
// (the pause menu saves the journey as it opens)
await p.keyboard.press('Escape'); await sleep(1200); await p.keyboard.press('Escape'); await sleep(800)
// (no tier / hour in the address: the title — CONTINUE)
await p.goto(`${BASE}/?sound=0&tips=0&tour=0&solorace=0`, { waitUntil: 'load' })
await sleep(8000)
await p.evaluate(() => { const bt = [...document.querySelectorAll('.oh-front button, .oh-front .oh-item, .oh-front li')].find((e) => /continue/i.test(e.textContent)); bt?.click() })
await ready().catch(() => {})
await sleep(6000)
s = await carNow()
check(s.id === other && drawn(s), `continued in the ${other}, drawn`)
r = await pauseGarage(first, '5b')
s = await carNow()
check(s.id === first && drawn(s), `back in the ${first}, drawn`)
check(!s.whole && Math.abs(s.cost - s1.cost) <= 1, `its damage kept over the reload: a ${s.cost} ◆ repair (${s1.cost})`)
await shot('5_continued')

// ---- 6 a shop's garage: the car in the bay swapped as you look
console.log("— 6 · a shop's garage —")
const shopPick = async (id, label) => {
  await p.evaluate(() => window.__oth.garageUi.go('Vehicle')); await sleep(600)
  // (looked through the cars quickly — each brought into the bay — then the one wanted, picked)
  for (const k of [2, 3, 4]) { await p.evaluate((k) => document.querySelectorAll('.gx-carousel .gx-tile')[k]?.click(), k); await sleep(250) }
  const i = VEH.indexOf(id)
  await p.evaluate((i) => document.querySelectorAll('.gx-carousel .gx-tile')[i]?.click(), i)
  await p.waitForFunction((id) => window.__oth.car.id === id && !window.__oth.car.loading, { timeout: 30000, polling: 200 }, id).catch(() => {})
  await sleep(800)
  await p.evaluate((i) => document.querySelectorAll('.gx-carousel .gx-tile')[i]?.click(), i)
  await sleep(800)
  await shot(`${label}_bay`)
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => !window.__oth.garage, { timeout: 30000, polling: 200 }).catch(() => {})
  await sleep(2500)
}
await intoShop('6a')
await shopPick(other, '6a')
s = await carNow()
check(s.id === other && drawn(s), `out of the shop in the ${other}, drawn: ${JSON.stringify({ ...s, dented: undefined })}`)
await drive(2500)
await intoShop('6b')
await shopPick(first, '6b')
s = await carNow()
check(s.id === first && drawn(s), `out of the shop in the ${first}, drawn: ${JSON.stringify({ ...s, dented: undefined })}`)
check(!s.whole && Math.abs(s.cost - s1.cost) <= 1, `its damage kept: a ${s.cost} ◆ repair (${s1.cost})`)
await drive(2500)
s = await carNow()
check(s.kmh > 5, `driving: ${s.kmh.toFixed(0)} km/h`)
await shot('6_out')
// (the pause menu's garage after the shop's: its turntable's car)
r = await pauseGarage(first, '6c')
check(!!r.stage?.model, `a garage again after the shop: the car in its bay (${JSON.stringify(r.stage)})`)
s = await carNow()
check(s.id === first && drawn(s), 'still in it, drawn')
// ---- 7 a car whose model won't load (its download fails): never stuck
console.log('— 7 · a car whose model will not load —')
const bad = VEH[6]
const badUrl = await p.evaluate(async (id) => { const m = await import('/src/gameplay/vehicle/catalogue.ts'); const d = m.vehicleDef(id); return [d.url, d.urlSmall].filter(Boolean).map((u) => u.split('/').pop().split('?')[0]) }, bad)
let blocking = true
await p.setRequestInterception(true)
p.on('request', (q) => { if (blocking && badUrl.some((u) => q.url().includes(u))) q.abort(); else q.continue() })
const errs0 = errs.length
await intoShop('7a')
await p.evaluate(() => window.__oth.garageUi.go('Vehicle')); await sleep(600)
await p.evaluate((i) => document.querySelectorAll('.gx-carousel .gx-tile')[i]?.click(), VEH.indexOf(bad))
await sleep(4000)
s = await carNow()
check(s.id === first && drawn(s), `the ${bad} looked at in the bay — it won't load: the ${first} still there, drawn`)
await p.keyboard.press('Escape')
await p.waitForFunction(() => !window.__oth.garage, { timeout: 30000, polling: 200 }).catch(() => {})
await sleep(2500)
s = await carNow()
const world = await p.evaluate(() => { const o = window.__oth; return { garage: !!o.garage, terrain: !!o.parts().terrain.visible, grass: o.parts().grass.visible } })
check(!world.garage && world.terrain && world.grass && s.id === first && drawn(s), `out of the garage all the same: the world drawn, in the ${first} (${JSON.stringify(world)})`)
await drive(2000)
check((await carNow()).kmh > 5, 'driving')
r = await pauseGarage(bad, '7b')
s = await carNow()
check(s.id === first && drawn(s) && !s.loading, `a garage › the ${bad}: it won't load — still in the ${first}, drawn, and nothing left waiting (loading ${s.loading})`)
// (the menu still opens: not stuck)
await p.keyboard.press('Escape'); await sleep(800)
check(await p.evaluate(() => !!document.querySelector('.oh-front')), 'the pause menu opens')
await p.keyboard.press('Escape'); await sleep(800)
// (the download let through again: picked, it comes)
blocking = false
r = await pauseGarage(bad, '7c')
s = await carNow()
check(s.id === bad && drawn(s), `its download back: the ${bad} picked, in it, drawn`)
const failErrs = errs.splice(errs0).filter((e) => !/would not load|Failed to load|ERR_FAILED|net::/.test(e))
check(failErrs.length === 0, `only the failed download's own errors (${failErrs.join(' | ')})`)
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 4).join(' | ')}` : 'no page errors')
await b.close()
fs.rmSync(profile, { recursive: true, force: true })
console.log(ok ? 'changing cars: all good' : 'changing cars: FAILED')
process.exit(ok ? 0 : 1)
