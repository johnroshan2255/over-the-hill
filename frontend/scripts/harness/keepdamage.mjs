// keepdamage.mjs [outDir] — A CAR'S DAMAGE KEPT (2026-12-04 — docs/DAMAGE.md "kept"; the user: changing cars and back
// mended it for nothing, the garage's REPAIR skipped):
//   1 car A crashed → car B (whole) → A again: the same damage, the same shell, wheels and engine
//   2 mended, then away and back: whole
//   3 a shell that doesn't match the copy: made again from its blows (CarDamage.replay)
//   4 the journey saved (pagehide) and continued in a reload: still damaged (save.ts `damage`)
// Needs the dev server (PORT, 5200).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const out = process.argv[2] ?? 'keepdmg'
fs.mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) { errs.push(e.message); console.log('[err]', e.message) } })
p.on('console', (m) => { if (/invalid|Invalid/.test(m.text())) errs.push(m.text().slice(0, 200)) })
await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&tier=high&hour=15&weather=clear`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(2500)
const state = () => p.evaluate(() => { const c = window.__oth.car, d = c.damage; if (!d) return null; const s = d.snapshot(); let sum = 0, n = 0; if (s) for (const m of s.meshes) if (m.shell) for (let i = 0; i < m.shell.pos.length; i += 97) { sum += m.shell.pos[i]; n++ } return { id: c.id, cost: d.cost, whole: d.whole, report: d.report, wheels: d.wheels.map((w) => +w.bend.toFixed(4)), power: d.sim.power, sum: +sum.toFixed(5), n } })
const A = await p.evaluate(() => window.__oth.car.id)
await p.evaluate(() => { const d = window.__oth.car.damage; d.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); d.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 11, 'crash'); d.hit(-0.9, 0.9, 0.5, 1, 0, 0, 9, 'crash'); d.landing(1, 9); d.update(1) })
await sleep(800)
const s0 = await state()
console.log('A crashed', JSON.stringify(s0))
await p.screenshot({ path: `${out}/1_A_crashed.png` })
check(s0 && !s0.whole && s0.cost > 0, `${A} crashed: ${s0?.cost} ◆ to mend`)
const B = await p.evaluate(() => ['sierra', 'e30', 'bronc'].find((x) => x !== window.__oth.car.id))
await p.evaluate((B) => window.__oth.car.setCar(B), B)
await p.waitForFunction((B) => window.__oth.car.id === B && !window.__oth.car.loading, { timeout: 30000, polling: 200 }, B)
await sleep(800)
const s1 = await state()
check(s1.whole, `${B} whole (${s1.cost} ◆)`)
await p.evaluate((A) => window.__oth.car.setCar(A), A)
await p.waitForFunction((A) => window.__oth.car.id === A && !window.__oth.car.loading, { timeout: 30000, polling: 200 }, A)
await sleep(1200)
const s2 = await state()
console.log('A back', JSON.stringify(s2))
await p.screenshot({ path: `${out}/2_A_back.png` })
check(s2.cost === s0.cost && JSON.stringify(s2.report) === JSON.stringify(s0.report), `${A} back with its damage: ${s2.cost} ◆ (was ${s0.cost}), ${JSON.stringify(s2.report)}`)
check(s2.sum === s0.sum && s2.n === s0.n && JSON.stringify(s2.wheels) === JSON.stringify(s0.wheels) && s2.power === s0.power, `the same shell, wheels and engine (${s2.sum} / ${s0.sum})`)
// mended, then away and back: whole
await p.evaluate(() => window.__oth.car.damage.repair())
await p.evaluate((B) => window.__oth.car.setCar(B), B)
await p.waitForFunction((B) => window.__oth.car.id === B && !window.__oth.car.loading, { timeout: 30000, polling: 200 }, B)
await p.evaluate((A) => window.__oth.car.setCar(A), A)
await p.waitForFunction((A) => window.__oth.car.id === A && !window.__oth.car.loading, { timeout: 30000, polling: 200 }, A)
await sleep(500)
const s3 = await state()
check(s3.whole, `mended, then away and back: whole (${s3.cost} ◆)`)
// the fallback: the shell made again from its blows
const fb = await p.evaluate(() => { const d = window.__oth.car.damage; d.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); d.landing(0, 9); const s = d.snapshot(); const want = d.cost; d.repair(); s.meshes = s.meshes.slice(1); d.restore(s); return { want, got: d.cost } })
check(Math.abs(fb.got - fb.want) <= 1, `a shell that doesn't match: made again from its blows (${fb.got} ◆, ${fb.want} before)`)

// 4 the journey saved and continued (a page with saving on — a fresh browser profile: nothing of the player's touched)
{
  const URL = `http://localhost:${process.env.PORT || 5200}/?tier=high&hour=15&weather=clear`
  const q = await b.newPage()
  await q.goto(URL, { waitUntil: 'load' })
  await q.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
  await sleep(4000)
  const st = () => q.evaluate(() => { const c = window.__oth.car, d = c.damage; return { id: c.id, cost: d.cost, report: d.report } })
  await q.evaluate(() => { const d = window.__oth.car.damage; d.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'); d.hit(0.8, 0.7, -1.5, -1, 0, 0.3, 11, 'crash'); d.landing(1, 9) })
  const r0 = await st()
  await q.evaluate(() => { dispatchEvent(new Event('pagehide')); sessionStorage.setItem('overhill.continue', '1') })
  const prog = await q.evaluate(() => JSON.parse(localStorage.getItem('overhill.progress.v1') ?? 'null'))
  check(!!prog?.damage?.[r0.id], `saved with the journey: ${Object.keys(prog?.damage ?? {}).join(',')} (${JSON.stringify(prog?.damage ?? {}).length} bytes)`)
  await q.goto(URL, { waitUntil: 'load' })
  await q.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
  await sleep(3000)
  const r1 = await st()
  check(r1.id === r0.id && Math.abs(r1.cost - r0.cost) <= 1 && r1.report.glass === r0.report.glass && r1.report.wheels === r0.report.wheels && Math.abs(r1.report.body - r0.report.body) < 0.01, `continued after a reload: still damaged — ${r1.cost} ◆ (was ${r0.cost})`)
}
check(errs.length === 0, `no errors (${errs.length}) ${errs.slice(0, 2).join(' | ')}`)
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
