// (scratch) the map fog after the load: its canvas in, no warning, the map opened (M) — a shot
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const logs = []
p.on('console', (m) => { if (/fog|error/i.test(m.text())) logs.push(m.type() + ': ' + m.text().slice(0, 200)) })
p.on('pageerror', (e) => logs.push('pageerror: ' + e.message))
await p.goto(`${process.env.GAME || 'http://localhost:5200'}/?save=0&intro=0&tour=0&tips=0`, { waitUntil: 'domcontentloaded' })
const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
await p.evaluate(`(${isPlay})().click()`)
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 600000, polling: 100 })
await new Promise((r) => setTimeout(r, 3000))
await p.keyboard.press('KeyM')
await new Promise((r) => setTimeout(r, 2500))
console.log('fog canvas:', await p.evaluate(() => { const c = document.querySelector('canvas.oth-map-fog'); return c ? `${c.width}x${c.height} shown ${getComputedStyle(c).display !== 'none'}` : 'none' }))
await p.screenshot({ path: process.argv[2] })
console.log(logs.join('\n') || 'no fog warnings, no errors')
await b.close()
