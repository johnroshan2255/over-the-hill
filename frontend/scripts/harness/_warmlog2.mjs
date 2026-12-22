// (scratch) the warm-up's counts each frame (?warmlog=1) on a returning visit — dev server
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-wl-'))
const Q = process.env.Q || ''
for (let v = 1; v <= 2; v++) {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
  const p = await b.newPage()
  await p.goto(`http://localhost:5200/?warmlog=1&save=0&intro=0&tour=0&tips=0${Q}`, { waitUntil: 'domcontentloaded' })
  const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
  await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
  await p.evaluate(`(${isPlay})().click()`)
  await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 400000, polling: 200 })
  if (v === 2) {
    const l = await p.evaluate(() => window.__warmLog)
    console.log('frames', l.length, 'last', JSON.stringify(l.at(-1)))
    const step = Math.max(1, Math.floor(l.length / 40))
    for (let i = 0; i < l.length; i += step) console.log(JSON.stringify(l[i]))
    console.log(await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => /warm|shown|play/.test(m.name)).map((m) => m.name + ' ' + (m.startTime / 1000).toFixed(2)).join(' | ')))
  }
  await new Promise((q) => setTimeout(q, 3000))
  await b.close()
}
fs.rmSync(dir, { recursive: true, force: true })
