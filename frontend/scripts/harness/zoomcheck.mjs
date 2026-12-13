// the page never zoomed by the browser (src/main.ts): a pinch (Ctrl + wheel) prevented, a plain wheel left to the camera
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto('http://localhost:5200/?save=0&report=0', { waitUntil: 'domcontentloaded' })
await new Promise((r) => setTimeout(r, 4000))
await p.evaluate(() => { window.__z = []; addEventListener('wheel', (e) => window.__z.push(['wheel', e.ctrlKey, e.defaultPrevented])); addEventListener('keydown', (e) => window.__z.push(['key', e.code, e.defaultPrevented])) })
const c = await p.target().createCDPSession()
await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 360, deltaX: 0, deltaY: -120, modifiers: 2 })
await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 360, deltaX: 0, deltaY: -120, modifiers: 0 })
await p.keyboard.down('Control'); await p.keyboard.press('Equal'); await p.keyboard.up('Control')
await new Promise((r) => setTimeout(r, 300))
console.log(JSON.stringify(await p.evaluate(() => ({ events: window.__z, scale: visualViewport.scale }))))
await b.close()
