// explore.mjs [outDir] — THE EXPLORER'S VALLEY PLAYED (2026-11-28 — docs/PLAN_explore.md): a fresh player —
//   1 the map under fog (every region locked; only the towers shown)
//   2 on foot to the first tower (Eagle Point, by the start), F: the climb up the ladder, over the top, the survey,
//     the camera's sweep round the tower, the map burning open — filmed frame by frame; the money in; F: down again
//   3 the car crashed, driven slowly into a repair shop's yellow circle: its GARAGE (docs/GARAGE.md) — REPAIR, paid, out
//   4 crashed again and towed (the wheel): mended at a shop, paid with the truck
//   5 (co-op, CO=1) A climbs a tower: B gets the region and the money too
// Needs the dev server and (for 5) the server.   env: PORT (5200), TIER (high), CO (0),
//   FT=1 — SMOOTHNESS: no screenshots (they stall the page); every frame's time kept and, for each step, its frames,
//   the 99th percentile and the worst, and how many took over 50 ms (a hitch a player sees); SLOW=<n>: the CPU slowed
//   n× (a phone's, roughly)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'explore'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, TIER = process.env.TIER || 'high'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const errs = [], browsers = []
const launch = async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1280, height: 720 } })
  browsers.push(b)
  return b
}
const FT = process.env.FT === '1', SLOW = Number(process.env.SLOW || 0)
const page = async (b, who, url) => {
  const p = await b.newPage()
  if (FT) await p.evaluateOnNewDocument(() => {
    // (each frame: the time between the game's own animation frames)
    const raf = window.requestAnimationFrame.bind(window), ft = (window.__ft = []), seen = { t: 0 }
    window.__ftMarks = []
    window.requestAnimationFrame = (cb) => raf((t) => { if (t !== seen.t) { ft.push(t); seen.t = t; if (ft.length > 200000) ft.splice(0, 100000) } cb(t) })
  })
  if (SLOW > 1) { const c = await p.target().createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: SLOW }) }
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(`${who}: ${e.message}`); console.log(`[${who} err]`, e.message) } })
  await p.goto(url, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
  await sleep(3000)
  return p
}
const shot = (p, name) => (FT ? Promise.resolve() : p.screenshot({ path: `${out}/${name}.png` }))
/** (FT) a step begins: the frames from here on are its own */
const phase = (p, name) => (FT ? p.evaluate((n) => window.__ftMarks.push([n, window.__ft.length]), name) : Promise.resolve())
const report = async (p) => {
  if (!FT) return
  const { ft, marks } = await p.evaluate(() => ({ ft: window.__ft, marks: window.__ftMarks }))
  console.log('\nstep                     frames   mean    p99     worst   >50 ms')
  marks.forEach(([n, i], k) => {
    const j = k + 1 < marks.length ? marks[k + 1][1] : ft.length, d = []
    for (let q = Math.max(1, i); q < j; q++) d.push(ft[q] - ft[q - 1])
    if (!d.length) return
    const s = [...d].sort((a, b) => a - b), mean = d.reduce((a, b) => a + b, 0) / d.length
    console.log(`${n.padEnd(24)} ${String(d.length).padStart(6)} ${mean.toFixed(1).padStart(6)} ${s[Math.floor(s.length * 0.99)].toFixed(1).padStart(7)} ${s[s.length - 1].toFixed(1).padStart(7)} ${String(d.filter((x) => x > 50).length).padStart(7)}`)
  })
}
const st = (p) => p.evaluate(() => { const o = window.__oth; return { unlocked: [...o.regions.unlocked], coins: o.coins, climb: o.climb?.phase ?? null, foot: o.onFoot, cam: o.camHeld, map: o.mapOpen, toast: document.querySelector('.oth-toast')?.textContent ?? '', prompt: document.querySelector('.oth-prompt')?.textContent ?? '' } })

const A = await page(await launch(), 'A', `${BASE}/?save=0&tier=${TIER}&hour=16`)

// ---------------------------------------------------------------------------------------------- 1 the fog
console.log('\n— 1 · the map under fog —')
await phase(A, 'driving (idle)')
await sleep(3000)
await phase(A, 'map open (fog)')
{
  const s = await st(A)
  check(s.unlocked.length === 0, `no region unlocked at the start (${s.unlocked.length})`)
  const hidden = await A.evaluate(() => { const w = window.__oth.world, lm = w.landmarks, R = window.__oth.regions; return { hidden: w.places.filter((l) => lm.hidden(l)).length, towers: w.places.filter((l) => R.ofTower(l.id) && !lm.hidden(l)).length, regions: R.list.length, garages: w.places.filter((l) => l.kind === 'shop' && !lm.hidden(l)).length, all: w.places.length } })
  check(hidden.hidden > 30 && hidden.towers === hidden.regions && hidden.garages === 4, `under fog: ${hidden.hidden} of ${hidden.all} places hidden, the ${hidden.towers} towers (of ${hidden.regions} regions) and the ${hidden.garages} garages shown`)
  await A.keyboard.press('Tab'); await sleep(1200)
  await shot(A, '1_map_fog')
  await A.keyboard.press('Tab'); await sleep(400)
}

// ---------------------------------------------------------------------------------------------- 2 the tower
console.log('\n— 2 · the first tower —')
{
  // (its survey note done first — the survey is refused till it is: Survey.ts; notetest.mjs plays the note itself)
  await A.evaluate(() => window.__oth.survey.fill(0))
  await A.evaluate(() => window.__oth.foot())
  await A.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move' && !window.__oth.busy.cut, { timeout: 20000, polling: 200 })
  // set down a few steps back from the ladder's foot, facing it
  const f = await A.evaluate(() => { const o = window.__oth, l = o.world.places.find((p) => p.id === o.regions.list[0].tower); const c = Math.cos(l.rot), s = Math.sin(l.rot), z = 2.65 + 0.3 + 0.45 + 2.2; return { x: l.x + z * s, z: l.z + z * c, h: l.rot, name: l.name } })
  await A.evaluate((f) => { window.__oth.hero.appear(f.x, f.z, f.h); window.__oth.footCam() }, f)
  await sleep(1200)
  // (arrived at the tower: its note shows — Survey.ts — closed first, as a player would)
  if (await A.evaluate(() => window.__oth.survey.noteOpen)) { await A.keyboard.press('Escape'); await sleep(400) }
  await A.keyboard.down('KeyW'); await sleep(700); await A.keyboard.up('KeyW'); await sleep(500)
  let s = await st(A)
  check(/Climb/.test(s.prompt), `at the ladder's foot: "${s.prompt}"`)
  await shot(A, '2a_foot')
  await phase(A, 'climb up')
  await A.keyboard.press('KeyF')
  let n = 0
  const t0 = Date.now()
  // the climb, filmed
  for (let i = 0; i < 80 && (await st(A)).climb !== 'top' && (await st(A)).climb !== 'survey'; i++) { await sleep(400); if (i % 4 === 1) await shot(A, `2b_climb_${String(n++).padStart(2, '0')}`) }
  s = await st(A)
  check(s.climb === 'top' || s.climb === 'survey', `up the ladder and over the top in ${((Date.now() - t0) / 1000).toFixed(1)} s (${s.climb})`)
  const y = await A.evaluate(() => { const o = window.__oth, l = o.world.places.find((p) => p.id === o.regions.list[0].tower); return { hero: o.hero.pos.y, deck: l.y + 13.24 } })
  check(Math.abs(y.hero - y.deck) < 0.15, `stood on the deck (${y.hero.toFixed(2)} vs ${y.deck.toFixed(2)})`)
  // the survey and the sweep, filmed
  await phase(A, 'survey + sweep')
  n = 0
  for (let i = 0; i < 40 && !(await st(A)).map; i++) { await sleep(350); await shot(A, `2c_sweep_${String(n++).padStart(2, '0')}`) }
  // the map burning open
  await phase(A, 'map burning open')
  n = 0
  for (let i = 0; i < 14; i++) { await shot(A, `2d_reveal_${String(n++).padStart(2, '0')}`); await sleep(330) }
  s = await st(A)
  check(s.unlocked.includes(0), `Eagle Point unlocked (${JSON.stringify(s.unlocked)})`)
  check(s.coins === 250, `paid: ${s.coins} ◆`)
  const shown = await A.evaluate(() => { const o = window.__oth, w = o.world, lm = w.landmarks; return w.places.filter((l) => o.regions.of(l.x, l.z).id === 0 && !lm.hidden(l)).map((l) => l.name) })
  check(shown.length > 5 && shown.includes('Summit Repairs'), `Eagle Point's places on the map now (${shown.length}: ${shown.slice(0, 6).join(', ')} …)`)
  await sleep(3500)
  await shot(A, '2e_map_after')
  if ((await st(A)).map) { await A.keyboard.press('Tab'); await sleep(500) }
  await sleep(1500)
  s = await st(A)
  check(/Climb down/.test(s.prompt), `at the top: "${s.prompt}"`)
  await phase(A, 'climb down')
  await A.keyboard.press('KeyF')
  for (let i = 0; i < 40 && (await st(A)).climb; i++) { await sleep(400); if (i === 4) await shot(A, '2f_down') }
  s = await st(A)
  check(!s.climb && s.foot, 'down the ladder, on foot again')
}

// ---------------------------------------------------------------------------------------------- 3 the shop
console.log('\n— 3 · a repair shop —')
{
  // (back in the car: set down by its driver's door, F)
  await A.evaluate(() => { const o = window.__oth, c = o.car, h = c.sim.heading; o.hero.appear(c.pos.x - Math.cos(h) * 2.2, c.pos.z + Math.sin(h) * 2.2, h) })
  await sleep(800)
  await A.evaluate(() => window.__oth.foot())
  await A.waitForFunction(() => !window.__oth.onFoot, { timeout: 20000, polling: 200 }).catch(() => {})
  await sleep(1500)
  // the car crashed (a blow to its front), set down on the apron before Summit Repairs, facing its door
  const before = await A.evaluate(() => {
    const o = window.__oth, dm = o.car.damage
    dm.hit(0, 0.6, -2.1, 0, 0, 1, 12, 'crash'); dm.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 9, 'crash')
    const s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), at = o.shops.local(s, 0, 0, 17.5)
    o.car.physics.follow(at.x, at.z); o.car.sim.place(at.x, o.height(at.x, at.z) + 0.8, at.z, s.l.rot)
    return { cost: dm.cost, whole: dm.whole }
  })
  check(!before.whole && before.cost > 0, `the car crashed: a ${before.cost} ◆ repair`)
  await sleep(2500)
  await shot(A, '3a_before_shop')
  const c0 = (await st(A)).coins
  await phase(A, 'repair shop')
  await A.keyboard.down('KeyW'); await sleep(1300); await A.keyboard.up('KeyW')
  await A.waitForFunction(() => window.__oth.garage?.ui, { timeout: 15000, polling: 200 }).catch(() => {})
  const g = await A.evaluate(() => window.__oth.garage)
  check(g?.ui?.tab === 'Repair', `driven into the circle: the garage, on REPAIR (${g?.name}, ${g?.ui?.tab})`)
  await sleep(800)
  await shot(A, '3b_garage')
  await A.keyboard.press('Enter'); await sleep(800)
  await A.keyboard.press('Escape')
  await A.waitForFunction(() => !window.__oth.garage, { timeout: 20000, polling: 200 }).catch(() => {})
  await sleep(1500)
  const after = await A.evaluate(() => ({ whole: window.__oth.car.damage.whole }))
  const c1 = (await st(A)).coins
  check(after.whole, 'the car came out mended')
  const lr = await A.evaluate(() => window.__oth.lastRepair)
  check(!!lr && c0 - c1 === lr.paid && lr.paid === Math.min(lr.cost, c0), `paid what the mending cost: ${c0 - c1} ◆ (${lr?.cost} ◆; ${c0} → ${c1})`)
  await shot(A, '3c_after_shop')
}

// ---------------------------------------------------------------------------------------------- 4 the tow
console.log('\n— 4 · the tow —')
{
  const p = await A.evaluate(() => { const o = window.__oth; o.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); const x = 600, z = -700; o.car.physics.follow(x, z); o.car.sim.place(x, o.height(x, z) + 0.8, z, 0); return o.car.damage.cost })
  await sleep(2500)
  const c0 = (await st(A)).coins
  const cost = await A.evaluate(() => window.__oth.car.damage.cost)
  await phase(A, 'tow')
  await A.evaluate(() => window.__oth.towToShop())
  let held = false
  for (let i = 0; i < 30; i++) { await sleep(300); const s = await st(A); if (s.cam) held = true; else if (held) break }
  const c1 = (await st(A)).coins, whole = await A.evaluate(() => window.__oth.car.damage.whole)
  check(held && whole, 'towed to a shop and mended')
  const lr = await A.evaluate(() => window.__oth.lastRepair)
  check(!!lr && c0 - c1 === lr.paid && lr.paid === Math.min(lr.cost, c0) && lr.cost >= cost + 25, `paid the repair and the truck: ${c0 - c1} ◆ (${lr?.cost} ◆ at the shop: the mending and 25 for the truck)`)
}


// ---------------------------------------------------------------------------------------------- 5 the garage
console.log('\n— 5 · buying a car —')
{
  await A.evaluate(() => window.__oth.giveCoins(500))
  await phase(A, 'garage')
  const c0 = (await st(A)).coins
  await A.keyboard.press('Escape'); await sleep(700)
  await A.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /garage/i.test(e.textContent))?.click()); await sleep(700)
  const tile = await A.evaluate(() => { const t = [...document.querySelectorAll('.gx-tile')].find((e) => /Steppe/.test(e.textContent)); const locked = t?.classList.contains('locked'); t?.click(); return { locked, text: t?.textContent ?? '' } })
  check(tile.locked, `the Steppe is locked in the garage (${tile.text.replace(/\s+/g, ' ').slice(0, 60)})`)
  await sleep(500)
  await shot(A, '5a_garage_locked')
  await A.evaluate(() => document.querySelector('.gx-panel .gx-act')?.click()); await sleep(400)
  await shot(A, '5b_garage_confirm')
  await A.evaluate(() => document.querySelector('.gx-panel .gx-act')?.click()); await sleep(1500)
  const c1 = (await st(A)).coins, owned = await A.evaluate(() => window.__oth.carsOwned)
  check(owned.includes('steppe') && c0 - c1 === 400, `bought the Steppe: ${c0 - c1} ◆ (${owned.join(', ')})`)
  await shot(A, '5c_garage_bought')
  await A.keyboard.press('Escape'); await sleep(300); await A.keyboard.press('Escape'); await sleep(2500)
  check((await A.evaluate(() => window.__oth.car.id)) === 'steppe', 'driving the Steppe now')
}

// ---------------------------------------------------------------------------------------------- 6 co-op
if (process.env.CO === '1') {
  console.log('\n— 6 · co-op: found together —')
  const api = async (m, p, body, tok) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return r.json() }
  const acc = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
  const W = await api('POST', '/v1/worlds', { name: 'Explorers' }, acc[0].token)
  await api('POST', '/v1/worlds/join', { code: W.code }, acc[1].token)
  const P = []
  for (const a of acc) {
    const b = await launch(), p = await b.newPage()
    p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(`${a.name}: ${e.message}`); console.log(`[${a.name} err]`, e.message) } })
    await p.evaluateOnNewDocument((x) => localStorage.setItem('overhill.player.v1', JSON.stringify(x)), a)
    await p.goto(`${BASE}/?coop=${W.id}&tier=low&save=0`, { waitUntil: 'load' })
    P.push(p)
  }
  for (const p of P) await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 240000, polling: 500 })
  await sleep(4000)
  const [CA, CB] = P
  await CA.evaluate(() => window.__oth.unlockRegion(2))
  await sleep(2500)
  const b = await st(CB)
  check(b.unlocked.includes(2) && b.coins >= 250, `A surveyed The Fork: B has it too, and the money (${JSON.stringify(b.unlocked)}, ${b.coins} ◆) — "${b.toast}"`)
  // a place A finds: B finds it too
  const placeId = await CA.evaluate(() => { const o = window.__oth, l = o.world.places.find((q) => q.name === 'Falls Road Garage'); const x = l.x + 30, z = l.z; o.car.physics.follow(x, z); o.car.sim.place(x, o.height(x, z) + 0.8, z, 0); return l.id })
  await sleep(3500)
  const fb = await CB.evaluate((id) => window.__oth.world.landmarks.found.has(id), placeId)
  check(fb, 'A found Falls Road Garage: B has it found too')
  await CB.keyboard.press('Tab'); await sleep(1000); await shot(CB, '6a_B_map')
  await CB.keyboard.press('Tab'); await sleep(400)
  // A climbs Eagle Point's tower: B sees A on the ladder (the ladder's clip, not a walker floating up it)
  const tw = await CA.evaluate(() => { const o = window.__oth, l = o.world.places.find((p) => p.id === o.regions.list[0].tower); return { x: l.x, y: l.y, z: l.z, rot: l.rot } })
  await CA.evaluate(() => window.__oth.foot())
  await CA.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move' && !window.__oth.busy.cut, { timeout: 20000, polling: 200 })
  await CA.evaluate((l) => { const z = 2.65 + 0.3 + 0.45 + 0.5; window.__oth.hero.appear(l.x + z * Math.sin(l.rot), l.z + z * Math.cos(l.rot), l.rot) }, tw)
  await sleep(800)
  await CA.keyboard.press('KeyF')
  await sleep(6000)
  const seen = await CB.evaluate(() => { const a = [...window.__oth.coop.remotes.avatars.values()][0]; return { clip: a?.hero?.playing ?? null, y: a?.pos.y ?? 0 } })
  const cam = (l) => { const c = Math.cos(l.rot), s = Math.sin(l.rot), at = (x, y, z) => [l.x + x * c + z * s, l.y + y, l.z - x * s + z * c]; return [...at(5, 7, 14), ...at(0, 6, 2)] }
  await CB.evaluate((c) => window.__oth.camAt(c), cam(tw)); await sleep(500)
  await shot(CB, '6b_B_sees_A_climb')
  await CB.evaluate(() => window.__oth.camAt())
  check(seen.clip === 'ladder_up' && seen.y > tw.y + 2, `B sees A climbing the ladder (${seen.clip}, ${(seen.y - tw.y).toFixed(1)} m up)`)
  const doing = await CB.evaluate(() => window.__oth.online()?.players.find((p) => !p.you)?.doing)
  check(doing === 'Climbing a tower', `B's ONLINE: "${doing}"`)
}

await phase(A, 'end')
await report(A)
check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? '\nexplore: all good' : '\nexplore: FAILED')
for (const b of browsers) await b.close()
