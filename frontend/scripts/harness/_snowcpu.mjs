// _snowcpu.mjs — the snowland's CPU a frame (step 4): the snow on the car (carSnowKeep.update) and the air (Atmosphere.blendSnow,
// snowFallAt), timed in the page over 30 s each — parked in the core, then in the fringe (the outline walked)
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] })
const p = await b.newPage(); await p.setViewport({ width: 1600, height: 900 })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.tour', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
await p.goto(`http://localhost:5200/?sound=0&solorace=0&intro=0&snowpatch=0&hour=11&weather=rain${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
await p.evaluate(() => {
  const o = window.__oth, k = o.carSnowKeep, a = o.atmos
  window.__t = { car: 0, air: 0, n: 0, max: 0 }
  const ku = k.update.bind(k); k.update = (...x) => { const t = performance.now(); ku(...x); const d = performance.now() - t; window.__t.car += d; window.__t.max = Math.max(window.__t.max, d); window.__t.n++ }
  const bs = a.blendSnow.bind(a); a.blendSnow = (...x) => { const t = performance.now(); bs(...x); window.__t.air += performance.now() - t }
})
for (const [name, x, z] of [['core', -3300, 250], ['fringe', -3000, 1860]]) {
  await p.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0.6), x, z)
  await sleep(10000)
  await p.evaluate(() => { window.__t.car = window.__t.air = window.__t.n = window.__t.max = 0 })
  await sleep(30000)
  console.log(name, JSON.stringify(await p.evaluate(() => { const t = window.__t, cs = window.__oth.carSnowKeep.cs; return { frames: t.n, carMs: +(t.car / t.n).toFixed(4), carMax: +t.max.toFixed(2), airMs: +(t.air / t.n).toFixed(4), cover: cs ? +cs.cover.toFixed(2) : null, fall: +window.__oth.atmos.snowFallAt(window.__oth.car.root.position.x, window.__oth.car.root.position.z).toFixed(2) } })))
}
await b.close()
