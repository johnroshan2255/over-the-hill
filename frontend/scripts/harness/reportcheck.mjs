// the game's report (net/report.ts) end to end: a game played against a local server (?server=), then the monitor page
// signed in — its tiles and the game's row shown. env: GAME (http://localhost:5200), SERVER (http://127.0.0.1:5288),
// TOKEN (the server's OVERHILL_ADMIN), OUT (screenshots)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:5200', SERVER = process.env.SERVER || 'http://127.0.0.1:5288', OUT = process.env.OUT || '.'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-rep-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const beacons = []
p.on('request', (r) => { if (r.url().includes('/v1/report')) beacons.push(r.postData()?.slice(0, 160)) })
await p.goto(`${GAME}/?server=${encodeURIComponent(SERVER)}&save=0&intro=0&sound=0`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 400000, polling: 200 })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent))?.click())
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 200000, polling: 200 })
await new Promise((r) => setTimeout(r, 26000))
console.log('reports sent:', beacons.length, beacons.map((x) => (x ?? '').slice(0, 90)).join('\n  '))
await p.close()
await new Promise((r) => setTimeout(r, 1500))
const m = await b.newPage()
await m.setViewport({ width: 1500, height: 1000 })
await m.goto(`${SERVER}/monitor`, { waitUntil: 'load' })
await m.type('#tok', process.env.TOKEN)
await m.click('#login button')
await m.waitForSelector('#t_games tr.sess', { timeout: 20000 })
await new Promise((r) => setTimeout(r, 800))
await m.click('#t_games tr.sess')
await new Promise((r) => setTimeout(r, 400))
await m.screenshot({ path: path.join(OUT, 'monitor.png'), fullPage: true })
console.log('tiles:', await m.$eval('#tiles', (e) => e.innerText.replace(/\n/g, ' ')))
console.log('first row:', await m.$eval('#t_games tr.sess', (e) => e.innerText.replace(/\s+/g, ' ')))
await b.close(); fs.rmSync(dir, { recursive: true, force: true })
