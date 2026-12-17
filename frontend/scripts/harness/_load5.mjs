// (scratch) THE FIRST LOAD: a fresh profile (nothing kept) then the same profile again — page open → the title ready →
// PLAY → the world ready; the load's own account (prepMs, marks).   env: PORT (4174) QS
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const BASE = `http://localhost:${process.env.PORT || 4174}`, QS = process.env.QS || ''
const dir = fs.mkdtempSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/prof-')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
for (const run of ['cold', 'warm']) {
  const p = await b.newPage()
  const t0 = Date.now()
  await p.goto(`${BASE}/?save=0&intro=0&tour=0&tips=0${QS}`, { waitUntil: 'load' })
  const tLoad = Date.now() - t0
  // the title: its loading line reads "ready… 100%" when the world behind it is built
  await p.waitForFunction(() => /100%|ready/i.test(document.body.innerText) || window.__oth?.ready, { timeout: 300000, polling: 100 })
  const tTitle = Date.now() - t0
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 100 })
  const tReady = Date.now() - t0
  const acc = await p.evaluate(() => ({ prep: window.__oth?.world?.map?.prepMs, marks: performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]) }))
  const sum = acc.prep ? Object.values(acc.prep).reduce((a, v) => a + v, 0) : 0
  console.log(run, { pageLoad: tLoad, titleReady: tTitle, playReady: tReady, prepSum: sum })
  console.log('  marks', JSON.stringify(acc.marks))
  console.log('  prep', JSON.stringify(acc.prep))
  await p.close()
}
await b.close()
