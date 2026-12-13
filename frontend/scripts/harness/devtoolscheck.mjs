// the production build: no developer's tools — the wheel without AUTOPILOT / BUILD / FREE CAM, URL parameters ignored, keys off
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-pt-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
await p.goto(`http://localhost:${process.env.PORT || 4173}/?tier=low&api=webgl2&intro=0`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 300000, polling: 200 })
await new Promise((r) => setTimeout(r, 3000))
const shot = async (n) => p.screenshot({ path: path.join(process.env.OUT || '.', n) })
await shot('pt_title.png')
const items = await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].map((x) => x.textContent.trim()).slice(0, 8))
console.log('title items:', items.join(' | '))
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent))?.click())
for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 1500)); if (await p.evaluate(() => performance.getEntriesByName('oth:shown').length)) break; await p.keyboard.press('Escape'); await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => /^(skip|pick|choose|drive|take)/i.test(x.textContent.trim()))?.click()) }
await new Promise((r) => setTimeout(r, 2500))
await shot('pt_after_play.png')
const st = await p.evaluate(() => ({ shown: performance.getEntriesByName('oth:shown').length, api: document.querySelector('.oth-menubtn')?.dataset.api ?? null }))
console.log('after PLAY:', JSON.stringify(st), '(api GL2 would mean ?api=webgl2 was read)')
// the wheel
await p.keyboard.down('KeyQ'); await new Promise((r) => setTimeout(r, 600)); await shot('pt_wheel.png')
const wheel = await p.evaluate(() => document.body.innerText.match(/AUTOPILOT|FREE CAM|BUILD|TIME|WEATHER|MAP|PAUSE/gi))
await p.keyboard.up('KeyQ')
console.log('wheel words:', [...new Set((wheel || []).map((w) => w.toUpperCase()))].join(' '))
console.log('errors', errs.length, errs.slice(0, 3).join(' | '))
await b.close(); fs.rmSync(dir, { recursive: true, force: true })
