// THE MAP'S ZOOM, ITS ICONS, AND TELEPORT TO THE TOWERS ONLY (2026-12-15 — the user: "the map needs to be zoomed more, the
// icons in it must be easily clickable … teleport must be only to the tower, not anywhere: once a tower is unlocked you
// can teleport to that tower only"). Two regions unlocked; the map opened: on you; an icon's size on the screen; the
// zoom in to 100 m across (the wheel; TOUCH=1: a pinch); a click on open land → a waypoint, NO teleport; on a LOCKED
// tower → a waypoint, no teleport; on an unlocked one → MARK / TELEPORT, and the car set down by it.
//   node scripts/harness/maptower.mjs [outdir]   env: PORT (5200), TOUCH, W, H
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = process.argv[2] || 'maptower'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, TOUCH = process.env.TOUCH === '1'
const VW = +(process.env.W || (TOUCH ? 851 : 1280)), VH = +(process.env.H || (TOUCH ? 393 : 720))
const WIN = process.platform === 'win32'
const CHROME = WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [WIN ? '--use-angle=d3d11' : '--use-angle=metal', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: VW, height: VH, hasTouch: TOUCH, isMobile: TOUCH, deviceScaleFactor: TOUCH ? 2 : 1 } })
const p = await b.newPage()
if (TOUCH) await p.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
let fails = 0, n = 0
const check = (ok, what, more = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${more ? '  — ' + more : ''}`) }
const shot = (name) => p.screenshot({ path: `${out}/${TOUCH ? 'phone' : 'pc'}-${name}.png` })
const click = async (x, y) => { if (TOUCH) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await sleep(450) }
const at = (x, z) => p.evaluate((x, z) => window.__oth.mapAt(x, z), x, z)
const picks = () => p.$$eval('.oth-map-pick button', (bs) => bs.map((q) => q.textContent))
const wp = () => p.evaluate(() => { const w = window.__oth.guide?.waypoint; return w ? { x: Math.round(w.x), z: Math.round(w.z), name: w.name } : null })
const box = () => p.evaluate(() => { const c = document.querySelector('.oth-map-stack > canvas:last-child').getBoundingClientRect(); return { l: c.left, t: c.top, w: c.width, h: c.height } })

await p.goto(`http://localhost:${PORT}/?tier=low&hour=12&time=0&save=0&dpr=fixed&weather=clear&sound=0&tour=0&tips=0&intro=0&companion=off&solorace=0${TOUCH ? '&rotate=0' : ''}`, { waitUntil: 'load', timeout: 180000 })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
await sleep(2500)
// two regions unlocked (the nearest two towers), the rest locked
const T = await p.evaluate(() => {
  const o = window.__oth, R = o.regions, c = o.car.pos
  const all = R.list.map((r) => { const t = R.towerAt(r); return { id: r.id, name: r.name, x: t.x, z: t.z, d: Math.hypot(t.x - c.x, t.z - c.z) } }).sort((a, b) => a.d - b.d)
  R.unlock(all[0].id, false); R.unlock(all[1].id, false)
  return { open: all.slice(0, 2), locked: all[2], car: [c.x, c.z] }
})
console.log('  unlocked:', T.open.map((t) => `${t.name} (${Math.round(t.d)} m)`).join(', '), '· locked:', T.locked.name)

// 1 · OPENS ON YOU, zoomed in
if (TOUCH) await p.evaluate(() => document.querySelector('.oth-radar')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); await sleep(200)
if (!(await p.evaluate(() => window.__oth.mapOpen))) await p.keyboard.press('Tab')
await sleep(1200)
const m = await box(), me = await at(T.car[0], T.car[1])
check(Math.abs(me.x - (m.l + m.w / 2)) < 3 && Math.abs(me.y - (m.t + m.h / 2)) < 3, 'the map opens on you', `half width ${Math.round(me.v)} m, the map ${Math.round(m.w)} px`)
check(me.v <= 1000, 'opened zoomed in (≤ 2 km across)', `${Math.round(me.v * 2)} m across`)
await shot('1-open')

// 2 · OPEN LAND: a waypoint, never a teleport
await click(m.l + m.w * 0.5 + 9, m.t + m.h * 0.16)
let pk = await picks(), w = await wp()
check(pk.length === 0 && !!w, 'a click on open land: a waypoint, no TELEPORT', JSON.stringify({ pk, w }))
await p.keyboard.press('Delete'); await sleep(200)

// 3 · ZOOM: far in (the wheel; a phone: a pinch), the icons growing
const pinch = async (cx, cy, from, to) => {
  const s = await p.target().createCDPSession()
  const pts = (d) => [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }]
  await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) })
  for (let i = 1; i <= 12; i++) { await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + ((to - from) * i) / 12) }); await sleep(30) }
  await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await s.detach(); await sleep(300)
}
// (the view moved onto the nearest unlocked tower first: Z out, then in about it)
const t0 = T.open[0]
const v0 = (await at(0, 0)).v
if (TOUCH) { for (let i = 0; i < 5; i++) { const q = await at(t0.x, t0.z); await pinch(Math.min(m.l + m.w - 50, Math.max(m.l + 50, q.x)), Math.min(m.t + m.h - 30, Math.max(m.t + 30, q.y)), 22, 110) } }
else { for (let i = 0; i < 16; i++) { const q = await at(t0.x, t0.z); await p.mouse.move(Math.min(m.l + m.w - 4, Math.max(m.l + 4, q.x)), Math.min(m.t + m.h - 4, Math.max(m.t + 4, q.y))); await p.mouse.wheel({ deltaY: -120 }); await sleep(60) } }
await sleep(500)
let q = await at(t0.x, t0.z)
check(q.v < v0 * 0.5, TOUCH ? 'a pinch zooms in' : 'the wheel zooms in', `${Math.round(v0 * 2)} → ${Math.round(q.v * 2)} m across`)
// (all the way in with the + button)
for (let i = 0; i < 12; i++) { await p.evaluate(() => [...document.querySelectorAll('.oth-map-zoom button')].find((e) => e.textContent === '+').click()); await sleep(40) }
await sleep(400)
q = await at(t0.x, t0.z)
check(q.v <= 51, 'zooms in to 100 m across', `${Math.round(q.v * 2)} m`)
const seen = q.x > m.l && q.x < m.l + m.w && q.y > m.t && q.y < m.t + m.h
await shot('2-zoomed-in')
// back out to where both towers and the locked one can be shown: 600 m across round the tower
for (let i = 0; i < 4; i++) { await p.evaluate(() => [...document.querySelectorAll('.oth-map-zoom button')].find((e) => e.textContent === '−').click()); await sleep(60) }
await sleep(400)
q = await at(t0.x, t0.z)
console.log('  the tower on the map:', JSON.stringify({ x: Math.round(q.x), y: Math.round(q.y), across: Math.round(q.v * 2), inView: seen }))
await shot('3-tower')

// 4 · AN UNLOCKED TOWER: clicked a little OFF its middle (a finger's aim) → MARK / TELEPORT
await click(q.x + (TOUCH ? 15 : 12), q.y - (TOUCH ? 12 : 9))
pk = await picks()
check(pk.some((t) => /Teleport/i.test(t)) && pk.some((t) => /Mark/i.test(t)), `a click ${TOUCH ? 19 : 15} px off an unlocked tower: MARK / TELEPORT`, JSON.stringify(pk))
await shot('4-pick')
const before = await p.evaluate(() => [window.__oth.car.pos.x, window.__oth.car.pos.z])
await p.evaluate(() => [...document.querySelectorAll('.oth-map-pick button')].find((e) => /Teleport/i.test(e.textContent))?.click())
await sleep(3500)
const r1 = await p.evaluate((t) => { const o = window.__oth, M = o.world.map, c = o.car.pos; return { d: Math.hypot(c.x - t.x, c.z - t.z), wet: M.drowned(c.x, c.z), water: M.waterAt(c.x, c.z), map: o.mapOpen, onFoot: o.onFoot, y: c.y - M.height(c.x, c.z), kmh: Math.abs(o.car.speedKmh) } }, t0)
check(r1.d >= 6 && r1.d < 60 && !r1.wet && r1.water === null && !r1.map && !r1.onFoot, `teleported: the car ${r1.d.toFixed(1)} m from ${t0.name}'s tower, dry, you in it, the map shut`, JSON.stringify(r1))
check(r1.y > -0.5 && r1.y < 2.5 && r1.kmh < 8, 'set down on the ground, at rest', `${r1.y.toFixed(2)} m over it, ${r1.kmh.toFixed(1)} km/h`)
console.log('  moved', Math.round(Math.hypot(before[0] - T.car[0], before[1] - T.car[1])), '→', Math.round(r1.d), 'm from the tower')
await shot('5-there')
await p.keyboard.down('KeyW'); await sleep(2500); await p.keyboard.up('KeyW')
check(await p.evaluate(() => Math.abs(window.__oth.car.speedKmh) > 3), 'and it drives off')

// 5 · A LOCKED TOWER: a waypoint to it, no teleport — and the second unlocked one from the whole map
await p.keyboard.press('Tab'); await sleep(900)
await p.keyboard.press('KeyZ'); await sleep(500)   // (the whole country)
const whole = await at(0, 0)
check(whole.v > 5000, 'Z: the whole country', `${Math.round(whole.v * 2)} m across`)
await shot('6-whole')
let lk = await at(T.locked.x, T.locked.z)
await click(lk.x, lk.y)
pk = await picks(); w = await wp()
check(pk.length === 0 && !!w && Math.hypot(w.x - T.locked.x, w.z - T.locked.z) < 40, `a LOCKED tower (${T.locked.name}): a waypoint, no TELEPORT`, JSON.stringify({ pk, w }))
await p.keyboard.press('Delete'); await sleep(200)
const t1 = T.open[1]
q = await at(t1.x, t1.z)
await click(q.x, q.y)
pk = await picks()
check(pk.some((t) => /Teleport/i.test(t)), `the other unlocked tower (${t1.name}), from the whole map: TELEPORT offered`, JSON.stringify(pk))
await p.evaluate(() => [...document.querySelectorAll('.oth-map-pick button')].find((e) => /Teleport/i.test(e.textContent))?.click())
await sleep(3500)
const r2 = await p.evaluate((t) => { const o = window.__oth, c = o.car.pos; return { d: Math.hypot(c.x - t.x, c.z - t.z), water: o.world.map.waterAt(c.x, c.z) } }, t1)
check(r2.d >= 6 && r2.d < 60 && r2.water === null, `teleported to ${t1.name}: ${r2.d.toFixed(1)} m from its tower`)
// (a tower made locked again can't be reached by the call either)
const no = await p.evaluate((id) => { const o = window.__oth, R = o.regions; R.unlocked.delete(id); return true }, t1.id)
void no
await p.keyboard.press('Tab'); await sleep(900)
q = await at(t1.x, t1.z)
await click(q.x, q.y)
pk = await picks()
check(pk.length === 0, 'that region locked again: its tower no longer a teleport point', JSON.stringify(pk))
check(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '))
console.log(`\n${fails ? fails + ' FAILED' : 'ALL PASS'} (${n - fails}/${n})`)
await b.close()
process.exit(fails ? 1 : 0)
