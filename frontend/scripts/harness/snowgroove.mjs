import fs from 'fs'
// snowgroove.mjs — THE GROOVES IN THE SNOW PATCH up close (2026-12-21 — the user: "still showing triangles when we go on
// snow, it must create smooth bends"): a new game's car driven through the patch with a turn (STEER), backed out, then
// shots of its grooves from low and near (SnowPatch.ts). Shots to OUT (a dev server — PORT, 5200).
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, OUT = process.argv[2] || '.', TAG = process.env.TAG || 'g'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CHROME = process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe')
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.env.UNCAP ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=d3d11'] })
const p = await b.newPage()
await p.setViewport({ width: 1600, height: 900 })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && /shader|glsl|ERROR|compile/i.test(t)) errs.push(t.slice(0, 600)) })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.tour', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
await p.goto(`http://localhost:${PORT}/?sound=0&solorace=0&intro=0&carsnow=0&hour=${process.env.HOUR || 9}${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && performance.getEntriesByName('oth:shown').length, { timeout: 600000, polling: 500 })
await sleep(3000)
await p.evaluate(() => { for (const el of document.querySelectorAll('button, a, div, span')) if (/^\s*got it\s*$/i.test(el.textContent || '') && !el.children.length) el.click() })
await sleep(800)
await p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = 'hidden' })
await p.evaluate(() => { const o = window.__oth, sim = o.car.sim; window.__T = 0; window.__S = 0; if (!sim.__s0) sim.__s0 = sim.step.bind(sim); sim.step = (dt) => { sim.controls.throttle = window.__T; sim.controls.steer = window.__S; sim.controls.handbrake = !!window.__B; sim.__s0(dt) } })
const drive = async (T, S, ms) => { await p.evaluate((T, S) => { window.__T = T; window.__S = S }, T, S); await sleep(ms); await p.evaluate(() => { window.__T = 0; window.__S = 0 }) }
// (the mound grown to its full height first: its clock set back)
await p.evaluate(() => { const s = window.__oth.snowPatch; s.t0 -= 1000 }); await sleep(600)
// (in at a crawl, turning (STEER) from 2 m short of its middle, stopped 1.5 m past it — the distance watched, not a clock)
const dist = () => p.evaluate(() => { const o = window.__oth, s = o.snowPatch, c = o.car.root.position; return Math.hypot(c.x - s.cx, c.z - s.cz) })
await p.evaluate(() => { window.__T = 0.25 })
let d0 = await dist(), passed = false
for (let t = 0; t < 400; t++) {
  await sleep(50)
  const d = await dist()
  if (d < Number(process.env.TURNAT || 2.2)) await p.evaluate((S) => { window.__S = S }, Number(process.env.STEER || 0.5))
  if (d < d0 - 0.01) d0 = d; else if (d0 < 3 && d > d0 + 0.05) passed = true
  if (passed && d > d0 + Number(process.env.PAST || 0.2)) break
}
if (process.env.DUMP) {
  const a = await p.evaluate(() => { const s = window.__oth.snowPatch; s.rebuild(); return { N: Math.round(Math.sqrt(s.dep.length)), dep: Array.from(s.dep), berm: Array.from(s.berm), cap: Array.from(s.cap), near: Array.from(s.near), ground: Array.from(s.ground), base: Array.from(s.base), grow: s.grow } })
  fs.writeFileSync(process.env.DUMP, JSON.stringify(a))
}
if (!process.env.NOCOST) {
// (the cost: a rebuild — the depths into the texture — and a stroke pressed, on the CPU)
console.log('cost', JSON.stringify(await p.evaluate(() => {
  const s = window.__oth.snowPatch, n = 40
  let t = performance.now(); for (let i = 0; i < n; i++) { s.allDirty = true; s.rebuild() } const rb = (performance.now() - t) / n
  t = performance.now(); for (let i = 0; i < n; i++) s.stamp(s.cx, s.cz, s.cx + 0.04, s.cz + 0.01, 0.17, -1e3); const st = (performance.now() - t) / n
  const car = window.__oth.car; t = performance.now(); for (let i = 0; i < n; i++) { s.bodyLast = null; s.last.fill(null); s.press(car) } const bodyFirst = (performance.now() - t) / n
  // (driving: the body moved 6 cm a frame — set back each time so the sweep is measured, not the still frame's skip)
  const bl = s.bodyLast; let pr = 0
  let fr = 0
  for (let i = 0; i < n; i++) { s.bodyLast = bl.map((v, m) => v - (m % 2 ? 0 : 0.15)); s.last = s.last.map((c) => c && c.clone().setX(c.x - 0.15)); const t0 = performance.now(); s.press(car); pr += (performance.now() - t0) / n; s.cap.fill(1e3); s.berm.fill(0); s.near.fill(1e3); s.touch(0, 0); s.touch(282, 282); s.rebuild() }
  // (a driving frame: the press after fresh snow — every point it reaches changes — and the box it changed sent)
  for (let i = 0; i < n; i++) { s.bodyLast = bl.map((v, m) => v - (m % 2 ? 0 : 0.15)); s.last = s.last.map((c) => c && c.clone().setX(c.x - 0.15)); s.cap.fill(1e3); s.berm.fill(0); s.near.fill(1e3); s.allDirty = false; s.box4[0] = s.box4[1] = 999; s.box4[2] = s.box4[3] = -1; const t0 = performance.now(); s.press(car); s.rebuild(); fr += (performance.now() - t0) / n }
  t = performance.now(); for (let i = 0; i < n; i++) s.press(car); const still = (performance.now() - t) / n
  return { pressAndSendMs: +fr.toFixed(3), driveFrameAvgMs: +(fr / 3).toFixed(3), pressMs: +pr.toFixed(3), pressStillMs: +still.toFixed(3), pressNoSweepMs: +bodyFirst.toFixed(3), rebuildMs: +rb.toFixed(3), strokeMs: +st.toFixed(4), grid: Math.round(Math.sqrt(s.dep.length)), tris: s.geo.index.count / 3 }
})))
}
await p.evaluate(() => { window.__T = -0.6; window.__S = 0; window.__B = true }); await sleep(700); await p.evaluate(() => { window.__T = 0 }); await sleep(2000)
const st = await p.evaluate(() => { const o = window.__oth, s = o.snowPatch, c = o.car.root.position; let pressed = 0; for (const v of s.cap) if (v < 1e3) pressed++; return { d: +Math.hypot(c.x - s.cx, c.z - s.cz).toFixed(1), pressed } })
console.log('driven', JSON.stringify(st))
// (the grooves from low and near — the camera put anywhere (camAt) round the patch's middle —, and from above)
const C = await p.evaluate(() => { const o = window.__oth, s = o.snowPatch, c = o.car.root.position; return { cx: s.cx, cz: s.cz, y: s.ground[(s.ground.length - 1) >> 1], hx: c.x - s.cx, hz: c.z - s.cz } })
const L = Math.hypot(C.hx, C.hz), ux = C.hx / L, uz = C.hz / L
const views = {
  grazing: [C.cx - ux * 4.5 + uz * 1.2, C.y + 0.9, C.cz - uz * 4.5 - ux * 1.2, C.cx + ux * 0.5, C.y, C.cz + uz * 0.5],
  across: [C.cx + uz * 3.2, C.y + 1.3, C.cz - ux * 3.2, C.cx - uz * 0.3, C.y, C.cz + ux * 0.3],
  above: [C.cx - ux * 0.6, C.y + 3.6, C.cz - uz * 0.6, C.cx + ux * 0.2, C.y, C.cz + uz * 0.2],
}
for (const [n, v] of Object.entries(views)) { await p.evaluate((v) => window.__oth.camAt(v), v); await sleep(700); await p.screenshot({ path: `${OUT}/groove_${TAG}_${n}.png` }) }
await p.evaluate(() => window.__oth.camAt())
// AB=n (with UNCAP=1): the frame's cost of the mound drawn, the camera low over it so it fills the screen — the mound
// shown / hidden, n rounds of 2 s each way, interleaved (NOCOST=1 for an older SnowPatch.ts without the CPU probes)
if (process.env.AB) {
  const c = await p.evaluate(() => { const s = window.__oth.snowPatch; return [s.cx, s.cz] })
  const gy = await p.evaluate(() => { const o = window.__oth, s = o.snowPatch; return o.world.map.drawnHeight(s.cx, s.cz) })
  await p.evaluate((v) => window.__oth.camAt(v), [c[0] + 4, gy + 1.6, c[1] + 4, c[0] - 1, gy, c[1] - 1]); await sleep(800)
  await p.evaluate(() => window.__oth.gpuTime()); await sleep(500)
  const sample = (on) => p.evaluate(async (on) => {
    const o = window.__oth, m = o.snowPatch.group.children.find((x) => !x.geometry?.isInstancedBufferGeometry && !x.isPoints) ?? o.snowPatch.group.children[0]
    m.visible = on
    await new Promise((r) => setTimeout(r, 600))
    const g = [], fr = []
    const t0 = performance.now()
    while (performance.now() - t0 < 2000) { await new Promise((r) => requestAnimationFrame(r)); const f = o.gpuTime().frame; if (f !== undefined) g.push(f); fr.push(performance.now()) }
    const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN }
    return { gpu: med(g), frame: med(fr.slice(1).map((t, i) => t - fr[i])) }
  }, on)
  const A = [], B = []
  for (let r = 0; r < Number(process.env.AB); r++) { A.push(await sample(true)); B.push(await sample(false)) }
  const med = (a, k) => { const b = a.map((x) => x[k]).filter(Number.isFinite).sort((x, y) => x - y); return b.length ? +b[b.length >> 1].toFixed(3) : null }
  console.log('mound A/B', JSON.stringify({ on: { gpuMs: med(A, 'gpu'), frameMs: med(A, 'frame') }, off: { gpuMs: med(B, 'gpu'), frameMs: med(B, 'frame') } }))
}
console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no page errors')
await b.close()
