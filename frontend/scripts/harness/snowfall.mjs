// snowfall.mjs — THE SNOWLAND'S AIR AND SNOWFALL (docs/PLAN_snowland.md §5, step 4): the drive in along a real road from
// ~900 m outside Long Mere's core to 300 m inside — at each stop the car put there facing in, the air let settle, the
// chase camera's view shot and printed: the snowland's air at the camera (atmos.snow), how hard it snows in the core
// (snowCore), the flakes shown (uSnow × their number), the world's rain let through (uRain), the haze's length. Then 60 s
// parked in the core: the snow on the car (carSnowKeep) — and 60 s back out of it: melting. NIGHT=1 the same at 22:00
// with the headlights; RAIN=1 the world raining (it must snow there, no streaks).
//   node scripts/harness/snowfall.mjs OUT   env: PORT (5200) HOUR (11) Q (more URL parameters, e.g. snowland=0) TAG
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, OUT = process.argv[2] || '.', TAG = process.env.TAG || 'f'
const HOUR = process.env.NIGHT ? 22 : process.env.HOUR || 11
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CHROME = process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe')
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=d3d11'] })
const p = await b.newPage()
await p.setViewport({ width: 1600, height: 900 })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && /shader|glsl|ERROR|compile/i.test(t)) errs.push(t.slice(0, 800)) })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.tour', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
const q0 = `http://localhost:${PORT}/?sound=0&solorace=0&intro=0&snowpatch=0&hour=${HOUR}${process.env.RAIN ? '&weather=rain' : '&weather=clear'}${process.env.Q ? '&' + process.env.Q : ''}`
await p.goto(q0, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
// (the road in — as snowland.mjs finds it)
const route = await p.evaluate(async () => {
  const S = await import('/src/oth/snowland.ts'), m = window.__oth.world.map.meta
  const lines = [...m.trails.lines, ...(m.outland?.trails?.lines ?? [])]
  let best = null
  for (const L of lines) for (const pts of [L, [...L].reverse()]) {
    const out = pts.map(([x, z]) => S.snowOutside(x, z))
    const a = out.findIndex((d, i) => d > 900 && d < 1400 && out.slice(i).some((e) => e === 0))
    if (a < 0) continue
    const bIn = out.findIndex((d, i) => i > a && d === 0)
    let len = 0, c = bIn
    while (c + 1 < pts.length && len < 300 && out[c + 1] === 0) { len += Math.hypot(pts[c + 1][0] - pts[c][0], pts[c + 1][1] - pts[c][1]); c++ }
    const seg = pts.slice(a, c + 1)
    if (!best || seg.length > best.length) best = seg
  }
  return best && best.map(([x, z]) => [x, z, S.snowOutside(x, z)])
})
await sleep(2500)
await p.evaluate(() => { for (const el of document.querySelectorAll('button, a, div, span')) if (/^\s*got it\s*$/i.test(el.textContent || '') && !el.children.length) el.click() })
const hideUI = (on) => p.evaluate((on) => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = on ? 'hidden' : '' }, on)
await hideUI(true)
if (!route) { console.log('no road into the snowland found'); await b.close(); process.exit(1) }
const air = () => p.evaluate(() => {
  const o = window.__oth, a = o.atmos ?? o.world?.atmos, u = a.uniforms, f = o.snowfall
  const cs = o.carSnowKeep?.cs
  return { snow: +a.snow.toFixed(2), core: +a.snowCore.toFixed(2), uSnow: +u.uSnow.value.toFixed(2), flakes: f ? Math.round(u.uSnow.value * f.mesh.geometry.instanceCount) : null, shown: !!f?.mesh.visible, rain: +u.uRain.value.toFixed(2), cloud: +u.uCloud.value.toFixed(2), haze: Math.round(u.uFogRange.value.y), car: cs ? { cover: +cs.cover.toFixed(2), cm: +(cs.mean * 100).toFixed(2), film: +cs.film.toFixed(2) } : null }
})
const want = [900, 650, 420, 280, 150, 40, 0]
const stops = []
for (const w of want) { const i = route.findIndex((r) => r[2] <= w); if (i >= 0) stops.push(i) }
stops.push(route.length - 1)
const place = (i) => {
  const [x, z] = route[i], [nx, nz] = route[Math.min(route.length - 1, i + 3)] ?? route[i]
  return [x, z, Math.atan2(-(nx - x), -(nz - z))]
}
for (const [n, i] of [...new Set(stops)].entries()) {
  const [x, z, h] = place(i)
  await p.evaluate((x, z, h) => window.__oth.car.placeAt(x, z, h), x, z, h)
  await sleep(n === 0 ? 9000 : 4000)
  // (the chase camera's own view; the air let settle — its 10 s ease skipped)
  await p.evaluate(() => { const o = window.__oth, a = o.atmos ?? o.world?.atmos; a.snowT = -1 })
  await sleep(1500)
  const info = await air()
  const name = `snowfall_${TAG}_${n}_${Math.round(route[i][2])}m`
  await p.screenshot({ path: `${OUT}/${name}.png` })
  console.log(name, JSON.stringify(info))
}
if (process.env.QUICK) { console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no page errors'); await b.close(); process.exit(0) }
// (parked in the core a minute: the snow on the car, then back out a minute: melting)
const [cx, cz, ch] = place(route.length - 1)
await p.evaluate((x, z, h) => window.__oth.car.placeAt(x, z, h), cx, cz, ch)
for (let s = 0; s <= 60; s += 20) { if (s) await sleep(20000); console.log(`in the core ${s}s`, JSON.stringify(await air())) }
await p.evaluate((x, z) => { const o = window.__oth, m = o.world.map; o.camAt([x + 4, m.height(x, z) + 2.2, z + 4, x, m.height(x, z) + 0.8, z]) }, cx, cz)
await sleep(1500)
await p.screenshot({ path: `${OUT}/snowfall_${TAG}_car.png` })
const [ox, oz, oh] = place(0)
await p.evaluate((x, z, h) => window.__oth.car.placeAt(x, z, h), ox, oz, oh)
for (let s = 20; s <= 60; s += 20) { await sleep(20000); console.log(`out ${s}s`, JSON.stringify(await air())) }
console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no page errors')
await b.close()
