// _snowfill.mjs — the snowland's roads filling in (uSnowFill): the same view of a road in the core at fill 0, 0.5, 1
import puppeteer from 'puppeteer-core'
const OUT = process.argv[2], sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] })
const p = await b.newPage(); await p.setViewport({ width: 1600, height: 900 })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.tour', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
await p.goto(`http://localhost:5200/?sound=0&solorace=0&intro=0&snowpatch=0&hour=11&weather=clear&snowfall=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await sleep(2500)
await p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.querySelectorAll('*')) if (el !== c && !el.contains(c)) el.style.visibility = 'hidden' })
// (a road point deep in the core and the way it runs)
const r = await p.evaluate(async () => {
  const S = await import('/src/oth/snowland.ts'), m = window.__oth.world.map.meta
  for (const L of [...m.trails.lines, ...(m.outland?.trails?.lines ?? [])]) for (let i = 3; i < L.length - 3; i++) if (S.snowCover(L[i][0], L[i][1]) >= 1 && S.snowOutside(L[i][0], L[i][1]) === 0 && Math.abs(L[i][0] + 3300) < 600 && Math.abs(L[i][1] - 300) < 600) return [L[i - 3], L[i], L[i + 3]]
})
const [[ax, az], [x, z], [bx, bz]] = r, h = Math.atan2(-(bx - ax), -(bz - az))
await p.evaluate((x, z, h) => window.__oth.car.placeAt(x + 30 * Math.sin(h), z + 30 * Math.cos(h), h), x, z, h)
await sleep(8000)
for (const f of [0, 0.5, 1]) {
  await p.evaluate((f, x, z, h) => { const o = window.__oth, m = o.world.map, sx = -Math.sin(h), sz = -Math.cos(h); o.atmos.uniforms.uSnowFill.value = f; o.atmos.snowCore = 0.3; o.camAt([x - sx * 14, m.height(x - sx * 14, z - sz * 14) + 3, z - sz * 14, x + sx * 30, m.height(x + sx * 30, z + sz * 30), z + sz * 30]) }, f, x, z, h)
  await sleep(1500)
  await p.screenshot({ path: `${OUT}/fill_${f}.png` })
}
await b.close()
