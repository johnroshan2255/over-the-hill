import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
const got = new Set(); p.on('response', (r) => { const u = r.url(); if (r.status() >= 400) console.log('HTTP', r.status(), u); if (/rest-|hulls\.worker/.test(u)) got.add(u.split('/').pop() + ' ' + r.status()) })
await p.goto('https://139-99-97-108.sslip.io/', { waitUntil: 'load', timeout: 120000 })
await sleep(3000)
// PLAY (the title's first entry) — Enter
await p.keyboard.press('Enter')
const T0 = Date.now(); for (let i = 0; i < 60; i++) { await sleep(2000); const t = await p.evaluate(() => (document.querySelector('[class*=load]')?.innerText ?? '') + ' | ' + [...document.querySelectorAll('*')].find((e) => /LOADING|GETTING/.test(e.innerText ?? '') && e.children.length === 0)?.innerText); if (i % 3 === 0) console.log(((Date.now() - T0) / 1000).toFixed(0) + ' s', t.replace(/\s+/g, ' ').slice(0, 120)); if (!/LOADING|GETTING/.test(t)) { console.log('loaded after', ((Date.now() - T0) / 1000).toFixed(0), 's'); break } }
await sleep(8000)
await p.screenshot({ path: 'C:/Users/johnr/AppData/Local/Temp/claude/s/610649807127/scratchpad/live.png' })
console.log('fetched:', [...got].join(', ') || 'none'); console.log('errors:', errs.length, errs.slice(0, 5).join(' | '))
await b.close()
