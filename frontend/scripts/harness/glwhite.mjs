// glwhite.mjs — THE WORLD ON WEBGL 2 AS A PHONE DRAWS IT (2026-12-13 — a friend's Adreno 750, ULTRA, WebGL 2: the whole
// screen white, the car a white shape): a phone's screen (849×391 @3, touch), WebGL 2, ULTRA; NOCLIP=1 — the
// EXT_clip_control extension hidden (phones without it). Shots after PLAY; the depth mode and the centre's colour.
// env: GAME (http://localhost:5200), NOCLIP, OUT
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:5200', OUT = process.env.OUT || '.'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-gw-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=849,391', '--mute-audio'] })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)) })
await p.emulate({ viewport: { width: 849, height: 391, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36' })
if (process.env.NOCLIP) await p.evaluateOnNewDocument(() => { const g = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (n) { return n === 'EXT_clip_control' ? null : g.call(this, n) } })
await p.goto(`${GAME}/?save=0&intro=0&sound=0&report=0&tier=ultra`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 600000, polling: 300 })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent))?.click())
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 300000, polling: 300 })
await new Promise((r) => setTimeout(r, 6000))
const info = await p.evaluate(() => ({ api: window.__oth?.renderer?.backend ?? null, depth: window.__othDepth?.buffer, stats: window.__oth?.drawn?.() }))
const shot = path.join(OUT, `glwhite${process.env.NOCLIP ? '-noclip' : ''}.png`)
await p.screenshot({ path: shot })
console.log(JSON.stringify(info), shot)
console.log('errors', errs.length, errs.slice(0, 4).join(' | '))
await b.close()
