// carsnow.mjs — SNOW ON THE CAR AS A REAL DEPOSIT (2026-12-21, CarSnow.ts): a new game; the car driven into the snow
// patch's fall and stopped; the deposit's own clock run ahead (`AHEAD`: 15 / 45 / 120 s of fall) with shots from above,
// the side, close on the roof and from the driver's seat (the windscreen from inside); then out of the fall, melting.
// Also: the step's cost (ms) under the fall and melting, the drape's triangles. Shots to OUT (a dev server — PORT, 5200).
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, OUT = process.argv[2] || '.'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CHROME = process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe')
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.env.UNCAP ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=d3d11'])] })
const p = await b.newPage()
await p.setViewport({ width: 1600, height: 900 })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && /shader|glsl|ERROR|compile/i.test(t)) errs.push(t.slice(0, 600)) })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.tour', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
await p.goto(`http://localhost:${PORT}/?sound=0&solorace=0&intro=0&hour=${process.env.HOUR || 9}${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && performance.getEntriesByName('oth:shown').length, { timeout: 600000, polling: 500 })
await sleep(3000)
await p.evaluate(() => { for (const el of document.querySelectorAll('button, a, div, span')) if (/^\s*got it\s*$/i.test(el.textContent || '') && !el.children.length) el.click() })
await sleep(800)
await p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = 'hidden' })
// (driven by its controls each step)
await p.evaluate(() => { const o = window.__oth, sim = o.car.sim; window.__T = 0; if (!sim.__s0) sim.__s0 = sim.step.bind(sim); sim.step = (dt) => { sim.controls.throttle = window.__T; sim.controls.steer = 0; sim.controls.handbrake = !!window.__B; sim.__s0(dt) } })
const drive = async (T, ms) => { await p.evaluate((T) => { window.__T = T }, T); await sleep(ms); await p.evaluate(() => { window.__T = 0 }) }
// (into the fall: its middle 8 m ahead — stopped about there)
await drive(Number(process.env.THR || 0.3), Number(process.env.FWD || 2600))
await p.evaluate(() => { window.__B = true }); await sleep(2500)
const st = () => p.evaluate(() => { const o = window.__oth, s = o.snowPatch, c = o.car.root.position, cs = s?.carSnow; return { d: s ? +Math.hypot(c.x - s.cx, c.z - s.cz).toFixed(1) : null, kmh: Math.round(o.car.sim.speed * 3.6), carSnow: cs ? { ready: !cs.raster, cover: +cs.cover.toFixed(2), meanCm: +(cs.mean * 100).toFixed(1), vis: cs.mesh.visible } : null } })
console.log('stopped', JSON.stringify(await st()))
// LOWCHECK=1 (with Q=tier=low, or none for the normal tier's numbers): the patch's grid, the car's snow (none on LOW), the
// cells the wheels pressed (none on LOW), the mound's rebuild timed; shots; then done
if (process.env.LOWCHECK) {
  await sleep(4000)
  const r = await p.evaluate(() => {
    const s = window.__oth.snowPatch
    let pressed = 0; for (const c of s.cap) if (c < 1e3) pressed++
    const t0 = performance.now(); for (let i = 0; i < 200; i++) s.rebuild(); const ms = (performance.now() - t0) / 200
    return { gridN: Math.round(Math.sqrt(s.cap.length)), flakes: s.flakes.geometry.instanceCount, carSnow: !!s.carSnow, pressedCells: pressed, rebuildMs: +ms.toFixed(3), tier: window.__oth.tier?.name ?? window.__oth.quality?.name }
  })
  console.log('lowcheck', JSON.stringify(r))
  for (const [name, [P, O, D]] of Object.entries({ top: [0.75, 2.4, 7], low: [0.2, 0.8, 6] })) { await p.evaluate((P, O, D) => window.__oth.chase.hold(O, P, D), P, O, D); await sleep(600); await p.screenshot({ path: `${OUT}/lowcheck_${name}.png` }) }
  console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no page errors')
  await b.close(); process.exit(0)
}
// (the top rasterized over frames: waited for)
await p.waitForFunction(() => { const cs = window.__oth.snowPatch?.carSnow; return cs && !cs.raster }, { timeout: 60000, polling: 200 })
console.log('grid', JSON.stringify(await p.evaluate(() => { const cs = window.__oth.snowPatch.carSnow; let n = 0; for (const t of cs.top) if (t > -1e9) n++; return { nx: cs.nx, nz: cs.nz, cellsOnCar: n } })))
// (the deposit's clock run ahead: `s` seconds of fall (or of melting) in 0.1 s steps, the step's cost measured)
const ahead = (s, under) => p.evaluate((s, under) => {
  const cs = window.__oth.snowPatch.carSnow, n = Math.round(s / 0.1), t0 = performance.now()
  for (let i = 0; i < n; i++) cs.update(0.1, under, under ? 0 : 8)
  const ms = (performance.now() - t0) / n
  let tris = 0; const I = cs.idx; for (let i = 0; i < I.length; i += 3) if (I[i] !== I[i + 1]) tris++
  return { msPerStep: +ms.toFixed(3), tris, cover: +cs.cover.toFixed(2), meanCm: +(cs.mean * 100).toFixed(1), maxCm: +(Math.max(...cs.depth) * 100).toFixed(1) }
}, s, under)
const views = { top: [0.75, 2.4, 7], side: [0.06, 1.57, 5], roof: [0.35, 0.7, 4], front: [0.3, 3.14, 5.5], close: [0.55, 2.5, 3.5] }
const shoot = async (tag) => {
  for (const [name, [P, O, D]] of Object.entries(views)) {
    await p.evaluate((P, O, D) => window.__oth.chase.hold(O, P, D), P, O, D)
    await sleep(500)
    await p.screenshot({ path: `${OUT}/carsnow_${tag}_${name}.png` })
  }
}
let t = 0
for (const at of (process.env.AHEAD || '5,20,60,150').split(',').map(Number)) {
  console.log(`fall ${at}s`, JSON.stringify(await ahead(at - t, true))); t = at
  await shoot(`f${at}`)
}
// THE COST (covered — 150 s of fall): the snow's drape shown / hidden in turns, the GPU's frame time (its timer query) and
// the CPU's, the draws; `AB` rounds of 2 s each way
// (ABGLASS=1: the snow on the glass shown / not instead — from the seat, where the glass is most of the frame)
if (process.env.AB !== '0') {
  if (process.env.ABGLASS) { await p.evaluate(() => { const o = window.__oth; o.snowPatch.carSnow.glass = () => {}; o.aim(o.car.sim.heading, 0) }); await sleep(1500) }
  else { await p.evaluate(() => window.__oth.chase.hold(0.6, 0.35, 5)); await sleep(800) }
  await p.evaluate(() => window.__oth.gpuTime()); await sleep(500)
  const sample = (on) => p.evaluate(async (on) => {
    const o = window.__oth, cs = o.snowPatch.carSnow
    if (window.__abGlass) o.car.setGlassSnow(on ? 1 : 0, on ? 1 : 0, 0)
    else { cs.hidden = !on; cs.mesh.visible = on }
    await new Promise((r) => setTimeout(r, 600))
    const g = [], c = [], fr = []
    const t0 = performance.now()
    while (performance.now() - t0 < 2000) { await new Promise((r) => requestAnimationFrame(r)); const f = o.gpuTime().frame; if (f !== undefined) g.push(f); c.push(o.stats().cpuMs); fr.push(performance.now()) }
    const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN }
    const dt = fr.slice(1).map((t, i) => t - fr[i])
    return { gpu: med(g), cpu: med(c), frame: med(dt), draws: o.stats().draws, n: g.length, nf: dt.length }
  }, on)
  await p.evaluate((g) => { window.__abGlass = g }, !!process.env.ABGLASS)
  const A = [], B = []
  for (let r = 0; r < Number(process.env.AB || 6); r++) { A.push(await sample(true)); B.push(await sample(false)) }
  await p.evaluate(() => { const o = window.__oth, cs = o.snowPatch.carSnow; cs.hidden = false; cs.mesh.visible = true; if (window.__abGlass) { delete cs.glass; o.car.setGlassSnow(1, 1, 0); o.thirdPerson() } })
  const med = (a, k) => { const b = a.map((x) => x[k]).filter(Number.isFinite).sort((x, y) => x - y); return b.length ? +b[b.length >> 1].toFixed(3) : null }
  console.log('cost A/B', JSON.stringify({ snowOn: { gpuMs: med(A, 'gpu'), frameMs: med(A, 'frame'), cpuMs: med(A, 'cpu'), draws: A[0].draws }, snowOff: { gpuMs: med(B, 'gpu'), frameMs: med(B, 'frame'), cpuMs: med(B, 'cpu'), draws: B[0].draws }, frames: A[0].nf, rounds: A.map((a, i) => [+a.frame.toFixed(2), +B[i].frame.toFixed(2)]) }))
}
// (from the seat: the windscreen from inside — first person looking ahead, then up at the glass's top)
await p.evaluate(() => { const o = window.__oth; o.aim(o.car.sim.heading, 0) }); await sleep(1500)
await p.screenshot({ path: `${OUT}/carsnow_inside.png` })
await p.evaluate(() => { const o = window.__oth; o.aim(o.car.sim.heading, 0.35) }); await sleep(800)
await p.screenshot({ path: `${OUT}/carsnow_inside_up.png` })
// THE WIPERS (P) over the snowed windscreen, from the seat: on for `WIPE` s (real time — the blades' own clock), the
// update's cost while they sweep, the grid's cells under the fans and the glass's film; a shot as they sweep, then off,
// shots from the seat and in front
{
  const state = () => p.evaluate(() => { const cs = window.__oth.snowPatch.carSnow; let d = 0; for (const k of cs.wipeCells) d += cs.depth[k]; return { fanCells: cs.wipeCells.length, onFansCm: +((d / Math.max(1, cs.wipeCells.length)) * 100).toFixed(2), film: +cs.film.toFixed(2), fanBack: +cs.fanBack.toFixed(2) } })
  const before = await state()
  await p.evaluate(() => { const o = window.__oth; o.aim(o.car.sim.heading, 0) }); await sleep(1200)
  await p.screenshot({ path: `${OUT}/carsnow_glass_inside.png` })
  await p.evaluate(() => { const o = window.__oth, cs = o.snowPatch.carSnow; window.__wt = 0; window.__wn = 0; const u0 = cs.update.bind(cs); cs.__u0 = u0; cs.update = (...a) => { const t = performance.now(); u0(...a); window.__wt += performance.now() - t; window.__wn++ }; o.car.wipers = true })
  await sleep(Number(process.env.WIPE || 3.3) * 1000)
  await p.screenshot({ path: `${OUT}/carsnow_wiping_inside.png` })
  const during = await p.evaluate(() => ({ msPerFrame: +(window.__wt / Math.max(1, window.__wn)).toFixed(3), frames: window.__wn }))
  await p.evaluate(() => { const o = window.__oth, cs = o.snowPatch.carSnow; o.car.wipers = false; cs.update = cs.__u0 }); await sleep(1500)
  const after = await state()
  console.log('wipers', JSON.stringify({ before, during, after }))
  await p.screenshot({ path: `${OUT}/carsnow_wiped_inside.png` })
  await p.evaluate(() => window.__oth.thirdPerson()); await sleep(800)
  for (const [name, [P, O, D]] of Object.entries({ front: views.front, close: views.close })) { await p.evaluate((P, O, D) => window.__oth.chase.hold(O, P, D), P, O, D); await sleep(500); await p.screenshot({ path: `${OUT}/carsnow_wiped_${name}.png` }) }
}
await p.evaluate(() => window.__oth.thirdPerson()); await sleep(800)
// (out of the fall: melting, driving — 60 s and 150 s)
console.log('melt 60s', JSON.stringify(await ahead(60, false))); await shoot('m60')
console.log('melt 150s', JSON.stringify(await ahead(90, false))); await shoot('m150')
console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no page errors')
await b.close()
