// (scratch) time to ready, and a shot after
import puppeteer from 'puppeteer-core'
const BASE = `http://localhost:${process.env.PORT || 5201}`, QS = process.env.QS || ''
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)))
const t0 = Date.now()
await p.goto(`${BASE}/?save=0&tier=ultra&hour=12&weather=clear&intro=0&tour=0${QS}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 100 })
const t = (Date.now() - t0) / 1000
await new Promise((r) => setTimeout(r, 4000))
await p.screenshot({ path: process.env.SHOT || 'C:/Users/johnr/AppData/Local/Temp/claude/s/610649807127/scratchpad/ready.png' })
console.log(`${QS || 'default'}: ready in ${t.toFixed(1)} s; warm total`, await p.evaluate(() => window.__oth.warm?.total ?? '?'), 'errors', errs)
await b.close()
