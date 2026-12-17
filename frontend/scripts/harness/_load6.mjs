import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = fs.mkdtempSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/prof-')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)))
const t0 = Date.now()
await p.goto(`http://localhost:${process.env.PORT || 4174}/?save=0&intro=0&tour=0&tips=0${process.env.QS || ""}`, { waitUntil: 'load' })
for (let i = 0; i < 120; i++) {
  await new Promise((r) => setTimeout(r, 1000))
  const s = await p.evaluate(() => [document.body.innerText.replace(/\s+/g, ' ').slice(0, 160), !!window.__oth, !!window.__oth?.ready])
  if (s[0] !== globalThis.__last) console.log(((Date.now() - t0) / 1000).toFixed(1), JSON.stringify(s[0].slice(0, 80))); globalThis.__last = s[0]
  if (i === 6) await p.keyboard.press('Enter')
  if (s[2]) break
}
await b.close()
