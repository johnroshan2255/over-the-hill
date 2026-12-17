// (scratch) the longest frame while each vehicle's model is loaded and baked (loadVehicle), in play
import puppeteer from 'puppeteer-core'
const BASE = `http://localhost:${process.env.PORT || 5201}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto(`${BASE}/?save=0&tier=ultra&hour=12&weather=clear&intro=0&tour=0&companion=off`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
await sleep(6000)
const ids = (process.env.IDS || 'wrecker,boar,lynx,woodbox,sierra,powerline,grandwagon').split(',')
for (const id of ids) {
  const r = await p.evaluate(async (id) => {
    const L = await import('/src/assets/loadModels.ts'), V = await import('/src/oth/Vehicle.ts')
    const frames = []
    const ob = new PerformanceObserver((l) => { for (const e of l.getEntries()) frames.push({ d: Math.round(e.duration), s: (e.scripts || []).slice(0, 3).map((x) => `${Math.round(x.duration)} ${x.invoker} ${(x.sourceFunctionName || '')} ${(x.sourceURL || '').split('/').pop()}:${x.sourceCharPosition}`) }) })
    ob.observe({ type: 'long-animation-frame', buffered: false })
    const t0 = performance.now()
    await L.loadVehicle(id)
    const t1 = performance.now()
    const t2 = t1
    await new Promise((r) => setTimeout(r, 500))
    ob.disconnect()
    frames.sort((a, b) => b.d - a.d)
    return { load: Math.round(t1 - t0), remote: Math.round(t2 - t1), worst: frames.slice(0, 2) }
  }, id)
  console.log(id.padEnd(11), `load ${r.load} ms, RemoteCar ${r.remote} ms · worst frames:`, JSON.stringify(r.worst))
}
await b.close()
