import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)) })
await p.goto(process.argv[2], { waitUntil: 'domcontentloaded' })
await new Promise((r) => setTimeout(r, Number(process.argv[4] || 60000)))
await p.screenshot({ path: process.argv[3] })
console.log(await p.evaluate(() => [...document.querySelectorAll('button')].map((x) => x.textContent.trim().slice(0, 30)).join(' | ')))
console.log(await p.evaluate(() => document.body.innerText.slice(0, 300)))
console.log('errors:', errs.join(' || ').slice(0, 2000))
await b.close()
