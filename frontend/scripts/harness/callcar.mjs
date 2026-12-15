// CALL VEHICLE (main.ts — docs/VEHICLES.md is the cars'; the call in docs/NEXT_left.md's list): on foot ≥ 500 m from the
// car the button shows; X brings the car beside you — never in water, a tree, a wall or a rock, never on you or the
// plane. Three places: open ground, by the plane in its bay on Stillwater Field, among a ruin's walls.
//   node scripts/harness/callcar.mjs   (the dev server on :5200)   OUT= a folder for the shots
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
const WIN = process.platform === 'win32'
const OUT = process.env.OUT || `${os.tmpdir()}/callcar`
fs.mkdirSync(OUT, { recursive: true })
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, args: [WIN ? '--use-angle=d3d11' : '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?hour=12&weather=clear&sound=0&tour=0&tips=0&save=0&tier=high&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
await p.evaluate(() => window.__oth.foot())
await p.waitForFunction(() => window.__oth.onFoot && !window.__oth.cut, { timeout: 60000, polling: 250 })
await wait(1000)
let fails = 0
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fails++ }
// where to stand: [name, a function of the page giving {x, z, h}]
const places = [
  ['open', () => { const o = window.__oth, c = o.car.pos, m = o.world.map; for (let a = 0; a < 64; a++) { const x = c.x + Math.cos(a) * 650, z = c.z + Math.sin(a) * 650; if (m.waterAt(x, z) === null && m.inBox(x, z)) return { x, z, h: 0.7 } } return null }],
  ['plane', () => { const pl = window.__oth.plane; return { x: pl.pos.x + 3, z: pl.pos.z + 4, h: 2.0 } }],
  ['ruin', () => { const o = window.__oth, m = o.world.map, c = o.car.pos; const L = (m.meta?.landmarks ?? m.landmarks ?? []).filter((l) => Math.hypot(l.x - c.x, l.z - c.z) > 700); const l = L[0]; return l ? { x: l.x + 6, z: l.z + 6, h: 0 } : null }],
]
for (const [name, at] of places) {
  const s = await p.evaluate(at)
  if (!s) { console.log('SKIP', name, '(no spot)'); continue }
  await p.evaluate((s) => { const o = window.__oth; o.hero.appear(s.x, s.z, s.h); o.footCam() }, s)
  await wait(2500)
  const before = await p.evaluate(() => { const o = window.__oth, c = o.car.pos, h = o.hero.pos; return { d: Math.hypot(c.x - h.x, c.z - h.z), shown: document.querySelector('.oth-callcar')?.classList.contains('on'), text: document.querySelector('.oth-callcar')?.textContent } })
  ok(before.shown && before.d >= 500, `${name}: the button at ${before.d.toFixed(0)} m — "${before.text}"`)
  await p.screenshot({ path: `${OUT}/${name}_before.png` })
  await p.keyboard.press('KeyX')
  await wait(4000)
  const r = await p.evaluate(() => {
    const o = window.__oth, c = o.car.pos, h = o.hero.pos, m = o.world.map, pl = o.plane.pos
    const sim = o.car.sim, wheels = sim.wheels.filter((w) => w.contact).length
    return { d: Math.hypot(c.x - h.x, c.z - h.z), dPlane: Math.hypot(c.x - pl.x, c.z - pl.z), water: m.waterAt(c.x, c.z), gap: c.y - m.height(c.x, c.z), wheels, parked: o.car.parked, shown: document.querySelector('.oth-callcar')?.classList.contains('on') }
  })
  console.log(name, JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)))
  ok(r.d < 32 && r.d > 2.5, `${name}: the car ${r.d.toFixed(1)} m from you`)
  ok(r.water === null && r.wheels >= 3 && Math.abs(r.gap) < 2, `${name}: on dry ground on its wheels (${r.wheels})`)
  ok(r.dPlane > 8, `${name}: clear of the plane (${r.dPlane.toFixed(1)} m)`)
  ok(!r.shown, `${name}: the button gone`)
  await p.screenshot({ path: `${OUT}/${name}_after.png` })
  // (and back out: the car taken away again for the next place)
  await p.evaluate(() => { const o = window.__oth, c = o.car.pos, m = o.world.map; for (let a = 0; a < 64; a++) { const x = c.x + Math.cos(a) * 900, z = c.z + Math.sin(a) * 900; if (m.waterAt(x, z) === null && m.inBox(x, z)) { o.car.unpark?.({ x, z, heading: 0 }); o.car.park(); return } } })
  await wait(2000)
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS')
await b.close()
process.exit(fails ? 1 : 0)
