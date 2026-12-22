// _startshot.mjs — a new game's first view (the start's trial snow patch gone, 2026-12-21): page errors, a shot
import puppeteer from 'puppeteer-core'
const OUT = process.argv[2] || '.', sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1600,900', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] })
const p = await b.newPage(); await p.setViewport({ width: 1600, height: 900 })
const errs = []; p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
await p.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('t.s')) { sessionStorage.setItem('t.s', '1'); localStorage.setItem('oth.howto', '1'); sessionStorage.setItem('overhill.erase', '1') } })
await p.goto('http://localhost:5200/?sound=0&solorace=0&intro=0', { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && performance.getEntriesByName('oth:shown').length, { timeout: 600000, polling: 500 })
await sleep(5000)
console.log(JSON.stringify(await p.evaluate(() => { const o = window.__oth, c = o.car.root.position; return { pos: [Math.round(c.x), Math.round(c.z)], snowPatch: 'snowPatch' in o, flakesShown: o.snowfall.mesh.visible, carSnow: !!o.carSnowKeep.cs } })))
await p.screenshot({ path: `${OUT}/start.png` })
console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no page errors')
await b.close()
