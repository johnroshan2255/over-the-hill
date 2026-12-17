import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[' + m.type() + ']', m.text().slice(0, 300)) })
p.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
p.on('requestfailed', (r) => console.log('[reqfail]', r.url().slice(-80), r.failure()?.errorText))
await p.goto(`http://localhost:${process.env.PORT || 4174}/${process.env.Q ?? '?save=0&intro=0&tour=0'}`, { waitUntil: 'load' })
for (let i = 0; i < 12; i++) { await sleep(5000); const s = await p.evaluate(() => ({ ready: !!window.__oth?.ready, has: !!window.__oth, title: document.body.className.slice(0, 120), text: document.body.innerText.slice(0, 160).replace(/\s+/g, ' ') })); console.log(i, JSON.stringify(s)); if (s.ready) break }
await p.screenshot({ path: 'C:/Users/johnr/AppData/Local/Temp/claude/s/610649807127/scratchpad/prod.png' })
await b.close()
