import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2]
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.goto('http://localhost:4175/', { waitUntil: 'domcontentloaded' })
const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
await p.evaluate(`(${isPlay})().click()`)
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 400000, polling: 200 })
await new Promise((q) => setTimeout(q, 5000))
await b.close()
