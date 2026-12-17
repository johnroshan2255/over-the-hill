import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto(`http://localhost:5201/?save=0&tier=ultra&hour=12&weather=clear&intro=0&tour=0&companion=off&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(2000)
const r = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map
  return o.world.landmarks.seats.map((s) => {
    const l = o.world.landmarks.list.filter((l) => Math.hypot(l.x - s.x, l.z - s.z) < 14)[0]
    return `${l?.kind} ${l?.name}: seat top ${(s.y).toFixed(2)}, ground under it ${m.height(s.x, s.z).toFixed(2)}, ground in front ${m.height(s.x + Math.sin(s.h) * 0.5, s.z + Math.cos(s.h) * 0.5).toFixed(2)}, place y ${l?.y.toFixed(2)}`
  }).join('\n')
})
console.log(r)
await b.close()
