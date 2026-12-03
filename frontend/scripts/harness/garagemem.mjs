// THE GARAGE'S MEMORY (2026-12-04 — the user: "repeated vehicle switching or entering and exiting the garage must not
// cause memory usage to keep increasing"): driven into Summit Repairs with W, the cars switched along the carousel (E,
// each one waited out; then a run of quick flicks: only the last one wanted is brought in), out with Esc, back in —
// ROUNDS times; the GPU's memory (PlayCanvas's count — __oth.vram), the JS heap and the models kept after each round.
// Passes when the last rounds' memory is no higher than the first's (a little slack: the browser's own).
//   node scripts/harness/garagemem.mjs            (the dev server on :5200; PORT= another; ROUNDS=4; CPU=4 a phone's CPU;
//                                                  MOB=1 a phone's screen and touch)
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const puppeteer = require('puppeteer-core')
// (CONTROL=1: the same rounds and waits on the apron, never in — what the world's own work does to the memory meanwhile)
const CONTROL = process.env.CONTROL === '1'
const PORT = process.env.PORT ?? '5200', ROUNDS = +(process.env.ROUNDS ?? 4), CPU = +(process.env.CPU ?? 1), MOB = process.env.MOB === '1'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 1800000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-precise-memory-info', '--js-flags=--expose-gc'] })
const p = await b.newPage()
await p.setViewport(MOB ? { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720 })
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${PORT}/?save=0&sound=0&tour=0&tips=0&hour=15&weather=clear&release=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 300 })
const cdp = await p.createCDPSession()
if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })

const measure = async (tag) => {
  await sleep(1500)
  // (a full collection first, twice — what's left is what's held)
  await cdp.send('HeapProfiler.collectGarbage'); await sleep(200); await cdp.send('HeapProfiler.collectGarbage')
  const m = await p.evaluate(() => {
    try { window.gc?.() } catch { /* (no gc) */ }
    const o = window.__oth, v = o.vram, kept = o.carsKept
    return { vram: +(v.total / 1048576).toFixed(1), tex: +(v.tex / 1048576).toFixed(1), vb: +(v.vb / 1048576).toFixed(1), heap: +((performance.memory?.usedJSHeapSize ?? 0) / 1048576).toFixed(1), kept: kept.map(([k, n]) => `${k.split(':')[0]}${n ? '*' : ''}`).join(' '), car: o.car.id, scene: o.scene?.children?.length ?? -1 }
  })
  console.log(tag.padEnd(16), `vram ${String(m.vram).padStart(6)} MB (tex ${m.tex}, vb ${m.vb})  heap ${String(m.heap).padStart(6)} MB  car ${m.car}  kept [${m.kept}]  scene ${m.scene}`)
  return m
}
const driveIn = async () => {
  await p.evaluate((d) => { const o = window.__oth, s = o.shops.list.find((q) => q.l.name === 'Summit Repairs'), c = o.car, at = o.shops.local(s, 0, 0, d); c.physics.follow(at.x, at.z); c.sim.place(at.x, o.height(at.x, at.z) + 0.6, at.z, s.l.rot) }, CONTROL ? 45 : 12)
  await sleep(2500)
  if (CONTROL) { await sleep(4000); return }
  await p.keyboard.down('KeyW')
  for (let i = 0; i < 120; i++) { await sleep(100); if (await p.evaluate(() => !!window.__oth.garage)) break }
  await p.keyboard.up('KeyW')
  await p.waitForFunction(() => window.__oth.garage?.ui, { timeout: 60000, polling: 200 })
  await sleep(2000)
  await p.evaluate(() => window.__oth.garageUi.go('Vehicle'))
  await sleep(600)
}
const leave = async () => {
  if (CONTROL) { await sleep(2500); return }
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => !window.__oth.garage, { timeout: 60000, polling: 200 })
  await sleep(2500)
}
const settled = async () => {
  try { await p.waitForFunction(() => { const u = window.__oth.garageUi; return u && !u.loading }, { timeout: 120000, polling: 200 }) } catch (e) {
    console.log('  ! still bringing a car in after 120 s:', await p.evaluate(() => { const u = window.__oth.garageUi, o = window.__oth; return JSON.stringify({ loading: u?.loading, want: u?.previewWant, car: o.car.id, carLoading: o.car.loading, kept: o.carsKept }) }).catch(() => '(page gone)'))
    throw e
  }
}

// (the outland's trees and bushes are placed after you're driving — World.outlandJob: ~30 MB of the heap, minutes at a
//  phone's CPU; waited out first, or it reads as the garage's)
await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 900000, polling: 1000 })
const rows = []
rows.push(await measure('start (driving)'))
for (let r = 1; r <= ROUNDS; r++) {
  await driveIn()
  // (along the carousel: each car brought in and looked at)
  if (CONTROL) { await sleep(9000); rows.push(await measure(`round ${r} (apron)`)); await leave(); rows.push(await measure(`round ${r} (apron)`)); continue }
  for (let i = 0; i < 5; i++) { await p.keyboard.press(r % 2 ? 'KeyE' : 'KeyQ'); await sleep(400); await settled(); await sleep(700) }
  // (a run of quick flicks — rapid switching: only the last wanted is brought in)
  for (let i = 0; i < 6; i++) { await p.keyboard.press(i % 3 === 2 ? 'KeyQ' : 'KeyE'); await sleep(60) }
  await sleep(400); await settled()
  const want = await p.evaluate(() => window.__oth.garageUi.previewWant ?? null)
  const shown = await p.evaluate(() => window.__oth.car.id)
  rows.push(await measure(`round ${r} in`))
  if (want && want !== shown) console.log(`  ! the car shown (${shown}) isn't the one last wanted (${want})`)
  await leave()
  rows.push(await measure(`round ${r} out`))
}
const outs = rows.filter((_, i) => i > 0 && i % 2 === 0)
// (the rounds alternate their way along the carousel — E then Q: the last two rounds against the first two, the worse
//  of each pair — like against like)
const worst = (rs, k) => Math.max(...rs.map((r) => r[k]))
const first = outs.slice(0, 2), last = outs.slice(-2)
const grow = worst(last, 'vram') - worst(first, 'vram'), heapGrow = worst(last, 'heap') - worst(first, 'heap')
console.log(`\nout of the garage, the last two rounds against the first two — GPU memory${grow >= 0 ? '+' : ''}${grow.toFixed(1)} MB; JS heap ${heapGrow >= 0 ? '+' : ''}${heapGrow.toFixed(1)} MB`)
console.log(errs.length ? `page errors:\n  ${errs.join('\n  ')}` : 'no page errors')
console.log(grow <= 4 && heapGrow <= 12 && !errs.length ? 'PASS' : 'FAIL')
await b.close()
process.exit(grow <= 4 && heapGrow <= 12 && !errs.length ? 0 : 1)
