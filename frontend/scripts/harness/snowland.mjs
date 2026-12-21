// snowland.mjs — THE SNOWLAND AT LONG MERE (docs/PLAN_snowland.md): the drive in along a real road, from ~900 m outside
// the core to 300 m inside it — the car put at each stop facing in, the chase camera's view shot, the cover and the
// distance outside printed — then the place from the air and by the lake.
//   node scripts/harness/snowland.mjs OUT   env: PORT (5200) HOUR (11) Q (more URL parameters, e.g. snowland=0) TAG
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, OUT = process.argv[2] || '.', TAG = process.env.TAG || 's'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CHROME = process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe')
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=d3d11'] })
const p = await b.newPage()
await p.setViewport({ width: 1600, height: 900 })
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && /shader|glsl|ERROR|compile/i.test(t)) errs.push(t.slice(0, 800)) })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.tour', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
// (the road in: the line that runs from farthest out into the core — found once, before the page is told where to start)
const q0 = `http://localhost:${PORT}/?sound=0&solorace=0&intro=0&snowpatch=0&hour=${process.env.HOUR || 11}${process.env.Q ? '&' + process.env.Q : ''}`
await p.goto(q0, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
const route = await p.evaluate(async () => {
  const S = await import('/src/oth/snowland.ts'), m = window.__oth.world.map.meta
  const lines = [...m.trails.lines, ...(m.outland?.trails?.lines ?? [])]
  let best = null
  for (const L of lines) {
    // (each way along it: from a point ≥ 900 m out to the first point inside, all of it a walk inward)
    for (const pts of [L, [...L].reverse()]) {
      const out = pts.map(([x, z]) => S.snowOutside(x, z))
      const a = out.findIndex((d, i) => d > 900 && d < 1400 && out.slice(i).some((e) => e === 0))
      if (a < 0) continue
      const bIn = out.findIndex((d, i) => i > a && d === 0)
      // (and 300 m on inside, or as far as it goes)
      let len = 0, c = bIn
      while (c + 1 < pts.length && len < 300 && out[c + 1] === 0) { len += Math.hypot(pts[c + 1][0] - pts[c][0], pts[c + 1][1] - pts[c][1]); c++ }
      const seg = pts.slice(a, c + 1)
      if (!best || seg.length > best.length) best = seg
    }
  }
  return best && best.map(([x, z]) => [x, z, S.snowOutside(x, z), S.snowCover(x, z)])
})
// (the screen's own UI hidden: the tutorial's card dims the frame)
await sleep(2500)
await p.evaluate(() => { for (const el of document.querySelectorAll('button, a, div, span')) if (/^\s*got it\s*$/i.test(el.textContent || '') && !el.children.length) el.click() })
await p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = 'hidden' })
if (!route) { console.log('no road into the snowland found'); await b.close(); process.exit(1) }
console.log('road in:', route.length, 'points, from', Math.round(route[0][2]), 'm outside')
// (the stops: these distances outside the core, then 300 m in)
const want = [900, 650, 420, 280, 150, 40, 0]
const stops = []
for (const w of want) { const i = route.findIndex((r) => r[2] <= w); if (i >= 0) stops.push(i) }
stops.push(route.length - 1)
for (const [n, i] of [...new Set(stops)].entries()) {
  const [x, z] = route[i], [nx, nz] = route[Math.min(route.length - 1, i + 3)] ?? route[i]
  const h = Math.atan2(-(nx - x), -(nz - z))
  await p.evaluate((x, z, h) => window.__oth.car.placeAt(x, z, h), x, z, h)
  await sleep(n === 0 ? 9000 : 5000)
  // (the camera 10 m behind the car and 4 m up, looking 30 m on along the road)
  await p.evaluate((x, z, h) => { const o = window.__oth, m = o.world.map, sx = -Math.sin(h), sz = -Math.cos(h); const bx = x - sx * 10, bz = z - sz * 10, fx = x + sx * 30, fz = z + sz * 30; o.camAt([bx, m.height(bx, bz) + 4, bz, fx, m.height(fx, fz) + 1, fz]) }, x, z, h)
  await sleep(1500)
  const info = await p.evaluate(async (x, z) => { const S = await import('/src/oth/snowland.ts'); return { out: Math.round(S.snowOutside(x, z)), cover: +S.snowCover(x, z).toFixed(2) } }, x, z)
  const name = `snowland_${TAG}_${n}_${info.out}m`
  await p.screenshot({ path: `${OUT}/${name}.png` })
  console.log(name, JSON.stringify(info))
}
// (from the air over the basin, and by the lake)
const H = (x, z) => p.evaluate((x, z) => window.__oth.world.map.height(x, z), x, z)
const gy = await H(-3300, 250)
for (const [n, v] of Object.entries({ air: [-1900, gy + 900, -900, -3300, gy, 250], air2: [-4700, gy + 700, 1900, -3300, gy, 250], lake: [-3190, (await H(-3190, 420)) + 30, 420, -3456, 127, 160] })) {
  await p.evaluate((v) => window.__oth.camAt(v), v); await sleep(3500)
  await p.screenshot({ path: `${OUT}/snowland_${TAG}_${n}.png` })
}
// (the map, the area unlocked — its region's fog lifted — and centred on the basin)
await p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = '' })
await p.evaluate(() => { const o = window.__oth; for (let r = 0; r < 15; r++) try { o.unlockRegion(r) } catch {} o.car.placeAt(-3300, 250, 0) })
await sleep(6000)
await p.evaluate(() => { for (const el of document.querySelectorAll('button')) if (/got it/i.test(el.textContent || '')) el.click() })
await sleep(500)
await p.keyboard.press('KeyM'); await sleep(2500)
await p.screenshot({ path: `${OUT}/snowland_${TAG}_map.png` })
await p.keyboard.press('KeyM')
console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no page errors')
await b.close()
