import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto(`http://localhost:5201/?save=0&tier=ultra&hour=12&weather=clear&intro=0&tour=0&companion=off&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(3000)
await p.evaluate(() => window.__oth.foot())
await sleep(4000)
const r = await p.evaluate(async () => {
  const o = window.__oth, s = o.world.landmarks.seats.find((s) => s.half === 0.9)
  const x = s.x + Math.sin(s.h) * 1.4, z = s.z + Math.cos(s.h) * 1.4
  const before = { onFoot: o.onFoot, st: o.hero.state, cut: o.cut, pos: [o.hero.pos.x, o.hero.pos.y, o.hero.pos.z] }
  o.hero.appear(x, z, s.h + Math.PI)
  await new Promise((r) => setTimeout(r, 2500))
  return { before, s, want: [x, z], pos: [o.hero.pos.x, o.hero.pos.y, o.hero.pos.z], st: o.hero.state, b: o.benches.state }
})
console.log(JSON.stringify(r))
await b.close()
