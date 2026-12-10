// mpshots.mjs [outDir] — THE MULTIPLAYER SCREEN (2026-12-11, the user: "rename co-op to multiplayer, make these menus
// simple and easy so anyone will understand"): the title's item, then the screen with each choice picked — shots.
//   node scripts/harness/mpshots.mjs <outDir>   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'mpshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--window-size=1226,702', '--mute-audio'], defaultViewport: { width: 1226, height: 702 } })
const p = await b.newPage()
await p.goto(`http://localhost:${PORT}/?sound=0`, { waitUntil: 'load', timeout: 120000 })
await p.waitForFunction(() => [...document.querySelectorAll('button.oh-item')].some((x) => /multiplayer/i.test(x.textContent)), { timeout: 120000, polling: 300 })
const items = await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].map((x) => x.textContent))
console.log('the title:', items.join(' | '))
await p.screenshot({ path: `${out}/0-title.png` })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /multiplayer/i.test(x.textContent)).click())
await p.waitForSelector('.oh-in-name')
await sleep(2500)
const rows = await p.evaluate(() => [...document.querySelectorAll('.oh-row')].map((r) => r.textContent))
console.log('the screen:', rows.join(' | '))
await p.screenshot({ path: `${out}/1-multiplayer.png` })
for (let i = 1; i <= 3; i++) {
  await p.keyboard.press('ArrowDown'); await sleep(300)
  await p.screenshot({ path: `${out}/${1 + i}-row${i}.png` })
}
await b.close()
