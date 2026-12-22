// (scratch) a FIRST visit's map preparation, step by step (MapData.prepMs)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:4175'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-pm-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--window-size=1920,1080'] })
const p = await b.newPage()
await p.goto(`${GAME}/`, { waitUntil: 'domcontentloaded' })
const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
await p.evaluate(`(${isPlay})().click()`)
await p.waitForFunction(() => window.__oth?.world?.map?.prepMs, { timeout: 400000, polling: 200 })
const ms = await p.evaluate(() => window.__oth.world.map.prepMs)
console.log(Object.entries(ms).sort((a, c) => c[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' | '))
console.log('total', Object.values(ms).reduce((a, c) => a + c, 0))
await b.close()
