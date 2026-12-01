// doortear.mjs — A DOOR TORN OFF (docs/DAMAGE.md §6, 2026-12-01 — GTA IV's): a door standing open, struck by a crash,
// comes off its hinges — gone from the car (the body's copy hidden, its pivot too), thrown, tumbling, then lying flat on
// the ground; a door shut, or a blow too soft, or one far from it, takes nothing of the kind; mended, it's back.
//   node scripts/harness/doortear.mjs [outDir]     env: PORT (5200), TIER (low)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'doortear'
fs.mkdirSync(out, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message.slice(0, 400)) })
p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) console.log('[console]', m.text().slice(0, 300)) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'low'}&hour=12&time=0&weather=clear&sound=0&save=0&tour=0&tips=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && window.__oth.car.damage, { timeout: 180000, polling: 250 })
await sleep(2500)

// the car's doors (car space): which is the driver's, each one's open middle — and a blow there
const info = await p.evaluate(() => {
  const c = window.__oth.car, m = c.model
  return { id: c.id, doors: m.doors.map((d, k) => ({ k, side: d.side, hinge: d.hinge, length: d.length, bottom: d.bottom, top: d.top })), driver: m.doors.indexOf(m.doors.filter((d) => d.side === -1).sort((a, z) => a.hinge[2] - z.hinge[2])[0]) }
})
console.log(`the car: ${info.id}, ${info.doors.length} doors (the driver's: ${info.driver})`)
if (!check(info.doors.length >= 1 && info.driver >= 0, 'a car with doors')) process.exit(1)
/** A blow at door k's open middle (or at its middle shut), from outside, `dv` m/s; `open` how far it stands open. */
const strike = (k, dv, open) => p.evaluate((k, dv, open) => {
  const o = window.__oth, c = o.car, dm = c.damage, d = c.model.doors[k], driver = k === c.model.doors.indexOf(c.model.doors.filter((q) => q.side === -1).sort((a, z) => a.hinge[2] - z.hinge[2])[0])
  if (driver) c.doorOpen = open; else c.setDoor(k, open)
  const e = open * open * (3 - 2 * open), a = d.side * 1.15 * e
  const x = d.hinge[0] + Math.sin(a) * d.length * 0.5, y = d.hinge[1] + (d.bottom + d.top) * 0.5, z = d.hinge[2] + Math.cos(a) * d.length * 0.5
  // (from outside the door, toward the car's middle)
  dm.hit(x + d.side * 0.3, y, z, -d.side, 0, 0, dv, 'crash')
  return { off: dm.doorsOff.slice(), whole: dm.whole, cost: dm.cost }
}, k, dv, open)
const state = () => p.evaluate(() => { const o = window.__oth; return { off: o.car.damage.doorsOff.slice(), loose: o.damageFx.looseDoors, counts: o.damageFx.counts } })

console.log('\n— 1 · shut, soft, or far: nothing torn —')
let r = await strike(info.driver, 12, 0)
check(!r.off[info.driver], `the driver's door SHUT, a 12 m/s blow on it: still on (dented only)`)
await p.evaluate(() => window.__oth.car.damage.repair())
r = await strike(info.driver, 3, 1)
check(!r.off[info.driver], 'open, a 3 m/s knock: still on (under the 4 m/s the spec tears at)')
await p.evaluate(() => window.__oth.car.damage.repair())
r = await p.evaluate((k) => {
  const c = window.__oth.car, dm = c.damage
  c.doorOpen = 1
  // (the far corner from it: the other side's tail)
  dm.hit(-c.model.doors[k].side * c.model.half.x, 0.8, c.model.rear - 0.1, c.model.doors[k].side, 0, 0, 12, 'crash')
  return { off: dm.doorsOff.slice() }
}, info.driver)
check(!r.off[info.driver], 'open, a 12 m/s blow on the far corner: still on')
await p.evaluate(() => window.__oth.car.damage.repair())

console.log('\n— 2 · open, struck: torn off —')
const before = await p.evaluate(() => { const t = window.__oth.car.root.position; return { x: t.x, y: t.y, z: t.z } })
r = await strike(info.driver, 8, 1)
check(r.off[info.driver], "the driver's door open, an 8 m/s blow on it: TORN OFF")
check(!r.whole && r.cost > 0, `the car is no longer whole — mending costs ${r.cost} ◆`)
await sleep(300)
let s = await state()
check(s.counts.doors === 1, `one door loose in the world (${s.counts.doors})`)
const hidden = await p.evaluate(() => { const c = window.__oth.car; c.doorOpen = 1; return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(c.doorPivot ? c.doorPivot.visible : null)))) })
check(hidden === false, `the car's own door is not drawn — even with the door "open" (pivot shown: ${hidden})`)
// (where it goes and how it comes to rest)
const path = []
for (let t = 0; t < 8; t++) { await sleep(500); s = await state(); path.push(s.loose[0]) }
const last = path[path.length - 1]
console.log(`  its way: ${path.map((q) => `${(q.y - q.ground).toFixed(2)}${q.rest ? '·' : ''}`).join(' ')} (m over the ground; · at rest)`)
check(!!last && last.rest, 'it came to rest')
check(!!last && last.y - last.ground < 0.3 && last.y - last.ground > -0.05, `lying on the ground, not in it nor floating (${last ? (last.y - last.ground).toFixed(2) : '?'} m)`)
const outSide = await p.evaluate((d) => { const c = window.__oth.car, l = c.root.worldToLocal(new c.root.position.constructor(d.x, d.y, d.z)); return l.x }, last)
check(outSide < -0.5, `on the side it hung from — the driver's, the car's left (${outSide.toFixed(2)} m in its own x)`)
check(!!last && Math.hypot(last.x - before.x, last.z - before.z) < 15, `near the car (${last ? Math.hypot(last.x - before.x, last.z - before.z).toFixed(1) : '?'} m off)`)
// a picture: the car with its hole, the door on the ground
await p.evaluate((d) => {
  // (from beyond the door, looking back over it at the car's open side)
  const o = window.__oth, c = o.car, t = c.root.position, ux = d.x - t.x, uz = d.z - t.z, l = Math.hypot(ux, uz) || 1
  // (high and close: the grass hides a door lying in it from a man's height)
  const cx = d.x + (ux / l) * 4, cz = d.z + (uz / l) * 4
  o.view(cx, cz, 5.5, Math.atan2(-((t.x * 0.6 + d.x * 0.4) - cx), -((t.z * 0.6 + d.z * 0.4) - cz)), -0.62)
}, last)
await sleep(1200)
await p.screenshot({ path: `${out}/1_torn.jpg`, quality: 80 })
// a second blow on the same side: nothing more to tear
const again = await strike(info.driver, 10, 1)
check(again.off.filter(Boolean).length === 1 && (await state()).counts.doors === 1, 'struck again: the hole takes nothing more (one door off, one loose)')

console.log('\n— 3 · a passenger door —')
const pass = info.doors.find((d) => d.k !== info.driver)
if (pass) {
  r = await strike(pass.k, 9, 0.8)
  check(r.off[pass.k], `door ${pass.k} (${pass.side < 0 ? 'left' : 'right'}) open, struck: torn off`)
  await sleep(400)
  check((await state()).counts.doors === 2, 'two loose doors')
  const shown = await p.evaluate((k) => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => { const u = window.__oth.car; res(u.doorSet ? [u.doorSet.piv[k]?.visible ?? null, u.doorSet.hide.toArray()[k]] : null) }))), pass.k)
  check(!!shown && shown[0] !== true && shown[1] === 1, `its pivot not drawn, its place in the body hidden (${JSON.stringify(shown)})`)
} else console.log('  (a car with one door: skipped)')

console.log('\n— 4 · mended —')
const mended = await p.evaluate(() => { const o = window.__oth, c = o.car; c.damage.repair(); c.doorOpen = 1; return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res({ off: c.damage.doorsOff.some(Boolean), whole: c.damage.whole, shown: c.doorPivot ? c.doorPivot.visible : null })))) })
check(!mended.off && mended.whole && mended.shown !== false, `every door back on, the car whole (driver's shown: ${mended.shown})`)
await p.evaluate(() => { window.__oth.car.doorOpen = 0 })

check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? '\nthe door: ALL PASSED' : '\nthe door: FAILED')
await b.close()
process.exit(ok ? 0 : 1)
