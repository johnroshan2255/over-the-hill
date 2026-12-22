// (scratch) the things made after the game is shown: the marsh's trees, the roadside fences; rain and night drawn
import puppeteer from 'puppeteer-core'
const out = process.argv[2] || '.'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|report/.test(m.text())) errs.push(m.text().slice(0, 200)) })
await p.goto(`http://localhost:5200/?save=0&intro=0&tour=0&tips=0&hour=14&weather=clear`, { waitUntil: 'domcontentloaded' })
const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
await p.waitForFunction(`(${isPlay})() || performance.getEntriesByName('oth:shown').length`, { timeout: 400000, polling: 50 })
await p.evaluate(`(${isPlay})()?.click()`)
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 400000, polling: 100 })
const at0 = await p.evaluate(() => ({ marsh: !!window.__oth.world.marshTrees, fences: window.__oth.world.clutter?.fences?.size ?? -1 }))
await new Promise((r) => setTimeout(r, 15000))
const at15 = await p.evaluate(() => ({ marsh: !!window.__oth.world.marshTrees, mcol: window.__oth.world.marshTrees?.colliders?.length ?? 0, fences: window.__oth.world.clutter?.fences?.size ?? -1, late: performance.getEntriesByType('measure').filter((m) => m.name.startsWith('oth:late')).map((m) => m.name + ' ' + Math.round(m.duration)).join(', ') }))
console.log('at shown', JSON.stringify(at0), '· 15 s later', JSON.stringify(at15))
// (the marsh from above, rain, then night)
const mt = await p.evaluate(() => { const m = window.__oth.world.marshTrees; const c = m?.colliders?.[0]?.c; return c ? [c.x, c.z] : null })
if (mt) { await p.evaluate((x, z) => window.__oth.view(x + 40, z + 40, 30, 0.8, -0.35), mt[0], mt[1]); await new Promise((r) => setTimeout(r, 4000)); await p.screenshot({ path: `${out}/late_marsh.png` }) }
await p.evaluate(() => { const a = window.__oth.atmos; a.weather = 'rain'; a.settleWeather() })
await new Promise((r) => setTimeout(r, 5000)); await p.screenshot({ path: `${out}/late_rain.png` })
await p.evaluate(() => { const a = window.__oth.atmos; a.weather = 'clear'; a.settleWeather(); a.hour = 22 })
await new Promise((r) => setTimeout(r, 5000)); await p.screenshot({ path: `${out}/late_night.png` })
console.log(errs.length ? 'errors: ' + errs.join(' | ') : 'no errors')
await b.close()
