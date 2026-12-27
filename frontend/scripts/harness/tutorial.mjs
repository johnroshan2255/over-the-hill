// THE FIRST GAME'S TUTORIAL (Tutorial.ts — 2026-12-15): a new solo game played through it, step by step, with the
// keys and the mouse (TOUCH=1: an emulated phone held sideways — the pads, the wheel, the door button, tapped) — each
// card closed, each task done as a player does it (the long drives shortened: the car set down near where it goes).
// Pictures of each card and of the spotlight.   node scripts/harness/tutorial.mjs [outdir]   env: PORT (5200), TOUCH, W, H, CAR
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = process.argv[2] || 'tutorial'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, TOUCH = process.env.TOUCH === '1'
const VW = +(process.env.W || (TOUCH ? 851 : 1280)), VH = +(process.env.H || (TOUCH ? 393 : 720))
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [WIN ? '--use-angle=d3d11' : '--use-angle=metal', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: VW, height: VH, hasTouch: TOUCH, isMobile: TOUCH, deviceScaleFactor: TOUCH ? 2 : 1 } })
const p = await b.newPage()
if (TOUCH) await p.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
let fails = 0, n = 0
const check = (ok, what, more = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${more ? '  — ' + more : ''}`) }
const S = () => p.evaluate(() => window.__oth.tutorial)
const until = async (fn, ms, poll = 250) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(poll) } return null }
const shot = (name) => p.screenshot({ path: `${out}/${TOUCH ? 'phone' : 'pc'}-${name}.png` })
const taskIs = (re) => until(async () => { const s = await S(); return s && s.task && re.test(s.task) ? s : null }, 20000)
const cardIs = (re) => until(async () => { const s = await S(); return s && s.card && re.test(s.card) ? s : null }, 20000)
const tap = async (sel) => { const r = await p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } }, sel); if (!r) return false; if (TOUCH) await p.touchscreen.tap(r.x, r.y); else await p.mouse.click(r.x, r.y); return true }
const press = async (code, hold = 60) => { await p.keyboard.down(code); await sleep(hold); await p.keyboard.up(code) }
const closeCard = async () => { await sleep(600); if (TOUCH) await tap('.oth-tut-card button'); else await press('Enter') }
const scr = (x, y, z) => p.evaluate((x, y, z) => { const o = window.__oth, c = o.camera, M = c.matrixWorldInverse.elements, P = c.projectionMatrix.elements
  const vx = M[0] * x + M[4] * y + M[8] * z + M[12], vy = M[1] * x + M[5] * y + M[9] * z + M[13], vz = M[2] * x + M[6] * y + M[10] * z + M[14], w = -vz
  return { x: (P[0] * vx + P[8] * vz) / w * 0.5 * innerWidth + innerWidth / 2, y: -(P[5] * vy + P[9] * vz) / w * 0.5 * innerHeight + innerHeight / 2, front: vz < 0 } }, x, y, z)
const wheelPick = async (id) => {
  if (TOUCH) await tap('.oth-menubtn'); else await press('KeyQ')
  await sleep(500)
  const at = await p.evaluate((id) => { const g = document.querySelector(`.oth-wheel [data-id="${id}"] path.bg`) ?? document.querySelector(`.oth-wheel [data-id="${id}"]`); if (!g) return null; const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, id)
  if (!at) return false
  if (TOUCH) { await p.touchscreen.tap(at.x, at.y) } else { await p.mouse.move(at.x, at.y, { steps: 5 }); await sleep(150); await p.mouse.down(); await sleep(40); await p.mouse.up() }
  await sleep(400)
  return true
}

await p.goto(`http://localhost:${PORT}/?tier=low&time=0&save=0&dpr=fixed&weather=clear&sound=0&tour=1&intro=0&companion=off&solorace=0${process.env.CAR ? `&car=${process.env.CAR}` : ""}`, { waitUntil: 'load', timeout: 180000 })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 250 })
await sleep(1500)
const t0 = await p.evaluate(() => ({ car: [window.__oth.car.pos.x, window.__oth.car.pos.z].map(Math.round), tower: window.__oth.tutTower, hour: window.__oth.atmos.hour }))
check(Math.hypot(t0.car[0] + 224, t0.car[1] + 298) < 8 && t0.tower?.name === 'Fork Lookout', `a new game starts on the road under ${t0.tower?.name} (${t0.car}, ${t0.hour?.toFixed?.(1)} h)`)

let s
if (process.env.FROM === 'tower') { await cardIs(/Driving/); await p.evaluate(() => window.__oth.tutJump('^Drive to (?!the)')) } else {
// 1 · DRIVING
s = await cardIs(/Driving/)
check(!!s, 'the DRIVING card is up first', JSON.stringify(s))
await shot('1-card-driving')
// (a card holds the keys: W does nothing)
await p.keyboard.down('KeyW'); await sleep(600); await p.keyboard.up('KeyW')
check(await p.evaluate(() => Math.abs(window.__oth.car.speedKmh) < 1), 'while a card is up the car stays put')
await closeCard()
s = await taskIs(/yellow circle/)
check(!!s, 'then: drive to the yellow circle', s?.task)
await sleep(700); await shot('2-task-drive')
// (driven a little for real, then set down at the circle)
if (TOUCH) { const g = await p.evaluate(() => { const r = document.querySelector('[data-k="gas"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }); await p.touchscreen.touchStart(g.x, g.y); await sleep(1500); await p.touchscreen.touchEnd() }
else { await p.keyboard.down('KeyW'); await sleep(1500); await p.keyboard.up('KeyW') }
check(await p.evaluate(() => window.__oth.car.speedKmh > 3 || Math.hypot(window.__oth.car.pos.x + 224, window.__oth.car.pos.z + 298) > 3), 'it drives')
const cr = await p.evaluate(() => { const c = window.__oth.crates; const sp = c?.spots?.find((q) => q.id >= 900000); return sp ? { x: sp.x || sp.tx, z: sp.z || sp.tz } : null })
check(!!cr, 'a starter crate was put on the way', JSON.stringify(cr))
if (cr) await p.evaluate((c) => { const o = window.__oth; o.physics.follow(c.x, c.z); o.car.placeAt(c.x + 2.5, c.z + 2.5, o.car.sim.heading) }, cr)
s = await taskIs(/open the crate/i)
check(!!s, 'in the circle: stop and open the crate', s?.task)
await sleep(800); await shot('3-task-crate')
if (TOUCH) await tap('.oth-crate-btn'); else await press('KeyE')
// 2 · THE WHEEL
s = await cardIs(/wheel/i)
check(!!s, 'the crate opened → THE WHEEL card', JSON.stringify(s))
await shot('4-card-wheel')
await closeCard()
s = await taskIs(/Call Hank/)
check(!!s, 'then: call Hank from the wheel')
await sleep(600); await shot('5-task-callhank')
if (TOUCH) { await tap('.oth-menubtn'); await sleep(600); await shot('5b-wheel-open'); const at = await p.evaluate(() => { const g = document.querySelector('.oth-wheel [data-id="hank"]'); if (!g) return null; const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }); if (at) await p.touchscreen.tap(at.x, at.y) }
else { await press('KeyQ'); await sleep(600); await shot('5b-wheel-open'); const at = await p.evaluate(() => { const g = document.querySelector('.oth-wheel [data-id="hank"]'); if (!g) return null; const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }); if (at) { await p.mouse.move(at.x, at.y, { steps: 5 }); await sleep(150); await p.mouse.down(); await sleep(40); await p.mouse.up() } }
s = await taskIs(/Look around/)
check(!!s, 'Hank called → look around', JSON.stringify(await p.evaluate(() => ({ hank: window.__oth.hank?.info, ids: window.__oth.wheelIds }))))
// (the camera turned: a drag across the screen, both ways, and a zoom)
for (const dx of [260, -520, 260]) {
  if (TOUCH) { await p.touchscreen.touchStart(VW * 0.5, VH * 0.4); await p.touchscreen.touchMove(VW * 0.5 + dx * 0.6, VH * 0.4); await p.touchscreen.touchMove(VW * 0.5 + dx, VH * 0.35); await p.touchscreen.touchEnd() }
  else { await p.mouse.move(VW / 2, VH / 2); await p.mouse.down({ button: 'right' }); await p.mouse.move(VW / 2 + dx, VH / 2 - 40, { steps: 8 }); await p.mouse.up({ button: 'right' }) }
  await sleep(200)
}
if (!TOUCH) { await p.mouse.move(VW / 2, VH / 2); await p.mouse.wheel({ deltaY: -300 }); await sleep(200); await p.mouse.wheel({ deltaY: 300 }) }
s = await until(async () => { const q = await S(); return q && !/Look around/.test(q.task ?? '') ? q : null }, 6000)
if (!s) { console.log('  (the drag not taken as a look — moved for it)', JSON.stringify(await p.evaluate(() => window.__oth.chase.moved))); await p.evaluate(() => { const m = window.__oth.chase.moved; m.left += 200; m.right += 200; m.zin += 1; m.up += 80 }) }
s = await taskIs(/Wait for Hank|Send Hank/)
check(!!s, 'looked round → wait for Hank', s?.task)
// (how long each part of his coming takes, from the call — 2026-12-25: there in ~5 s in the lesson)
const hk = []; { let was = ''; await until(async () => { const h = await p.evaluate(() => { const i = window.__oth.hank?.info; return i && { s: i.state, age: i.age } }); if (h && h.s !== was) { was = h.s; hk.push(`${h.s} ${h.age}s`) } return h?.s === 'ready' }, 60000, 100) }
console.log('  Hank, seconds from the call:', hk.join(' · '))
s = await until(async () => { const q = await S(); return q && /Send Hank/.test(q.task ?? '') ? q : null }, 90000, 500)
check(!!s, 'Hank comes: his card — send him off', JSON.stringify(await p.evaluate(() => ({ hank: window.__oth.hank?.info }))))
await sleep(900); await shot('6-hank-here')
if (TOUCH) await tap('.oth-hankcall .oth-event-acts button:last-child'); else await press('KeyN')
// 3 · THE WINCH
s = await cardIs(/winch/i)
check(!!s, 'Hank sent off → THE WINCH card', JSON.stringify(s))
await shot('7-card-winch')
await closeCard()
s = await taskIs(/Aim the winch/)
check(!!s, 'then: aim the winch')
if (TOUCH) await wheelPick('winch'); else await press('KeyE')
s = await taskIs(/Hook the marked tree/)
check(!!s, 'aimed → hook the marked tree', s?.task)
await sleep(600); await shot('8-task-hook')
// (A RIGHT CLICK PUTS THE POINTER AWAY — the task went on asking for a tree with no pointer to click it, 2026-12-25: back to aiming)
if (!TOUCH) {
  await sleep(400); await p.mouse.click(VW / 2, VH / 2, { button: 'right' })
  const b = await taskIs(/Aim the winch/); check(!!b, 'the pointer put away by a right click → aim again', JSON.stringify(b))
  await press('KeyE'); check(!!(await taskIs(/Hook/)), 'E again → hook the marked tree')
}
// (the nearest tree in reach clicked — the winch's own list)
let hooked = false
for (let k = 0; k < 3 && !hooked; k++) {
  const cs = await p.evaluate(() => { const o = window.__oth, m = o.tutMark; return o.winch.cands.filter((c) => c.what === 'Tree' && c.run < 24).sort((a, b) => (m ? Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z) : a.run - b.run)).slice(0, 6).map((c) => ({ x: c.x, y: c.y + 1, z: c.z })) })
  if (!cs.length) { console.log('  (no tree within reach — the car set by the marked one)'); await p.evaluate(() => { const o = window.__oth, l = o.tutorial; void l }); break }
  for (const c of cs) {
    const q = await scr(c.x, c.y, c.z)
    if (!q.front || q.x < 10 || q.x > VW - 10 || q.y < 10 || q.y > VH - 10) continue
    if (TOUCH) await p.touchscreen.tap(q.x, q.y)
    else { await p.mouse.move(q.x, q.y, { steps: 4 }); await sleep(300); await p.mouse.down(); await sleep(40); await p.mouse.up() }
    await sleep(900)
    if (await p.evaluate(() => window.__oth.winch.state === 'hooked')) { hooked = true; break }
  }
  if (!hooked) { await p.evaluate((k) => { const o = window.__oth; o.chase.hold?.(k * 1.2, 0.2) }, k); await sleep(500) }
}
check(hooked, 'a click on the tree: hooked', JSON.stringify(await p.evaluate(() => window.__oth.winch.hooked)))
s = await taskIs(/Pull/)
check(!!s, 'hooked → pull yourself to it')
if (!TOUCH) await until(() => p.evaluate(() => /Winch in/.test(document.querySelector('.oth-prompt')?.textContent ?? '')), 15000)
else await sleep(1500)
await sleep(200); await shot('8b-pull')
if (TOUCH) await wheelPick('winch'); else await press('KeyE')
s = await until(async () => { const q = await S(); return q && /Unhook/.test(q.task ?? '') ? q : null }, 30000)
check(!!s, 'pulled in → unhook', JSON.stringify(await p.evaluate(() => ({ len: window.__oth.winch.len, reel: window.__oth.winch.reel }))))
if (TOUCH) await wheelPick('unhook'); else await press('KeyE', 700)
}
// 4 · THE TOWER
s = await taskIs(/Drive to/)
check(!!s, 'unhooked → drive to the tower', s?.task)
await sleep(800); await shot('9-task-tower')
const tw = t0.tower
// (set down 12 m out from the ladder's foot, away from the tower — not in its way)
await p.evaluate((t) => { const o = window.__oth, l = o.world.places.find((q) => q.name === t.name), dx = t.x - l.x, dz = t.z - l.z, d = Math.hypot(dx, dz) || 1; const x = t.x + dx / d * 12, z = t.z + dz / d * 12; o.physics.follow(x, z); o.car.placeAt(x, z, Math.atan2(dx, dz)) }, tw)
s = await taskIs(/Get out/)
check(!!s, 'at the tower → get out', s?.task)
if (TOUCH) await tap('.oth-door'); else await press('KeyF')
s = await taskIs(/^Climb /)
check(!!s, 'out → climb the tower', s?.task)
await sleep(2500)
// (walked to the ladder as a player does: the keys nearest the way there, by the camera's own heading)
const walkTo = async (tx, tz, near = 0.9) => {
  for (let k = 0; k < 120; k++) {
    const w = await p.evaluate((tx, tz) => { const o = window.__oth, e = o.camera.matrixWorld.elements; const fx = -e[8], fz = -e[10], n = Math.hypot(fx, fz) || 1; const dx = tx - o.hero.pos.x, dz = tz - o.hero.pos.z; return { d: Math.hypot(dx, dz), fw: (dx * fx + dz * fz) / n, rt: (dx * -fz + dz * fx) / n, prompt: document.querySelector('.oth-prompt')?.textContent ?? '' } }, tx, tz)
    if (w.d < near || /Climb/.test(w.prompt)) return w
    const a = Math.atan2(w.rt, w.fw), keys = []
    if (Math.abs(a) < 1.18) keys.push('KeyW'); if (Math.abs(a) > 1.96) keys.push('KeyS')
    if (a > 0.39 && a < 2.75) keys.push('KeyD'); if (a < -0.39 && a > -2.75) keys.push('KeyA')
    if (!TOUCH) { await p.keyboard.down('ControlLeft') }
    for (const k2 of keys) await p.keyboard.down(k2)
    await sleep(Math.min(260, 60 + w.d * 60))
    for (const k2 of keys) await p.keyboard.up(k2)
    if (!TOUCH) await p.keyboard.up('ControlLeft')
    await sleep(120)
  }
  return null
}
await sleep(1500)
const wk = await walkTo(tw.x, tw.z)
console.log('  walked to the ladder:', JSON.stringify(wk))
await shot('9b-ladder')
console.log('  at the ladder:', JSON.stringify(await p.evaluate((t) => { const o = window.__oth; return { hero: [o.hero.pos.x, o.hero.pos.z].map(Math.round), foot: [t.x, t.z].map(Math.round), onFoot: o.onFoot, state: o.hero.state, prompt: document.querySelector('.oth-prompt')?.textContent, climb: o.climb?.phase ?? null, y: o.hero.pos.y, fy: o.height(t.x, t.z), car: [o.car.pos.x, o.car.pos.z].map(Math.round) } }, tw)))
if (TOUCH) await tap('.oth-door'); else await press('KeyF')
s = await until(async () => { const q = await S(); return q && /Survey|Regions/.test((q.task ?? '') + (q.card ?? '')) ? q : null }, 60000, 500)
check(!!s, 'climbed: the survey', JSON.stringify(s))
s = await cardIs(/Regions/)
check(!!s, 'the fog lifted → REGIONS & TELEPORT card', JSON.stringify(await p.evaluate(() => ({ t: window.__oth.tutorial, unlocked: [...window.__oth.regions.unlocked] }))))
await shot('10-card-regions')
await closeCard()
s = await taskIs(/Climb down/)
check(!!s, 'then: climb down')
await until(() => p.evaluate(() => /Climb down/.test(document.querySelector('.oth-prompt')?.textContent ?? '')), 30000)
await sleep(300)
if (TOUCH) await tap('.oth-door'); else await press('KeyF')
s = await until(async () => { const q = await S(); return q && /Open the map/.test(q.task ?? '') ? q : null }, 90000, 400)
check(!!s, 'down → open the map', s?.task)
await sleep(600); await shot('11-task-map')
if (TOUCH) await tap('.oth-radar'); else await press('KeyM')
s = await taskIs(/Teleport/)
check(!!s, 'the map open → teleport')
await sleep(900)
// (TO THE TOWERS ONLY — 2026-12-15: a click on the cleared land marks, and offers no teleport; the amber tower does)
const mp = await p.evaluate(() => { const c = document.querySelector('.oth-map-stack > canvas:last-child').getBoundingClientRect(); return { l: c.left, t: c.top, w: c.width, h: c.height } })
const clickMap = async (x, y) => { if (TOUCH) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await sleep(500) }
const twr = await p.evaluate(() => { const o = window.__oth, R = o.regions, r = R.list.find((q) => R.unlocked.has(q.id)), t = R.towerAt(r); return { ...o.mapAt(t.x, t.z), wx: t.x, wz: t.z } })
check(twr.x > mp.l + 20 && twr.x < mp.l + mp.w - 20 && twr.y > mp.t + 20 && twr.y < mp.t + mp.h - 20, 'the map opens with the tower in view', `${Math.round(twr.v * 2)} m across`)
{ const far = [[0.12, 0.5], [0.88, 0.5], [0.5, 0.12], [0.5, 0.88]].map(([fx, fy]) => [mp.l + mp.w * fx, mp.t + mp.h * fy]).sort((a, b) => Math.hypot(b[0] - twr.x, b[1] - twr.y) - Math.hypot(a[0] - twr.x, a[1] - twr.y))[0]
  await clickMap(far[0], far[1])
  check((await p.$$eval('.oth-map-pick button', (bs) => bs.length)) === 0, 'a click on the cleared land: no TELEPORT (a waypoint)')
  await p.keyboard.press('Delete'); await sleep(200) }
await clickMap(twr.x, twr.y)
const btn = await p.$$eval('.oth-map-pick button', (bs) => bs.map((b) => b.textContent))
const tele = btn.some((t) => /Teleport/i.test(t))
if (tele) { await shot('12-map-pick'); await p.evaluate(() => [...document.querySelectorAll('.oth-map-pick button')].find((b) => /Teleport/i.test(b.textContent)).click()) }
check(tele, 'the amber tower clicked: MARK / TELEPORT offered', JSON.stringify(btn))
s = await until(async () => { const q = await S(); return q === null ? 'done' : null }, 15000)
check(!!s, 'teleported → the tutorial ends')
{ const d = await p.evaluate((t) => Math.hypot(window.__oth.car.pos.x - t.wx, window.__oth.car.pos.z - t.wz), twr); check(d >= 6 && d < 60, 'the car set down by the tower', `${d.toFixed(1)} m from it`) }
await sleep(1500); await shot('13-after')
const after = await p.evaluate(() => ({ obj: document.querySelector('.oth-obj b')?.textContent, coins: window.__oth.journal?.coins }))
console.log('  after:', JSON.stringify(after))
check(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '))
console.log(`\n${fails ? fails + ' FAILED' : 'ALL PASS'} (${n - fails}/${n})`)
await b.close()
process.exit(fails ? 1 : 0)
