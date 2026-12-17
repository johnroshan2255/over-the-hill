import puppeteer from 'puppeteer-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:5200/?hour=15&sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&quality=low`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
console.log(await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, S = m.meta.slides, R = o.world.rocks
  const s = S.find((q) => q.box)
  const near = R.all.filter((r) => Math.hypot(r.x - s.fx, r.z - s.z) < 1e9 && Math.hypot(r.x - s.fx, r.z - s.fz) < s.fan * 1.5).length
  return JSON.stringify({ s, near, verge: R.verge?.length, all: R.all.length })
}))
await b.close()
