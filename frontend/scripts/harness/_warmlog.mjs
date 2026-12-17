import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = fs.mkdtempSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/prof-')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto(`http://localhost:5200/?save=0&intro=0&tour=0&tips=0&warmlog=1${process.env.QS || ''}`, { waitUntil: 'domcontentloaded' })
await new Promise((r) => setTimeout(r, 1500))
await p.keyboard.press('Enter')
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 200 })
const r = await p.evaluate(() => ({ log: window.__warmLog, marks: performance.getEntriesByType('mark').filter((m) => /oth:/.test(m.name)).map((m) => m.name.replace('oth:', '') + ' ' + Math.round(m.startTime)) }))
console.log(r.marks.join(' | '))
let prev = 0
const L = r.log ?? []
console.log('frames', L.length)
for (const f of L) { if (f[0] - prev > 300 || L.indexOf(f) < 4 || L.indexOf(f) === L.length - 1) console.log('t', f[0], 'gap', f[0] - prev, 'pend', f[1], 'hid', f[2], 'infl', f[3], 'count', f[4]); prev = f[0] }
await b.close()
