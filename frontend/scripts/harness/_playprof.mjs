// PLAY on the title → the player in control (oth:play → oth:shown), each stage's marks and measures; visit 1 cold, 2 warm
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const PORT = process.env.PORT || 4173, Q = process.env.Q || ''
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-play-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
for (const visit of [1]) {
  const p = await b.newPage(), t0 = Date.now()
  await p.goto(`http://localhost:${PORT}/?sound=0&save=0&${Q}`, { waitUntil: 'load' })
  await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 120000, polling: 100 })
  const title = Date.now() - t0
  const clicked = await p.evaluate(() => { const el = [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent)); el?.click(); return el?.textContent?.trim().slice(0, 30) })
  const tp = Date.now()
  await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 120000, polling: 50 })
  const play = Date.now() - tp
  const m = await p.evaluate(() => { const at = performance.getEntriesByName('oth:play')[0]?.startTime ?? 0; return [...performance.getEntriesByType('mark'), ...performance.getEntriesByType('measure')].filter((e) => e.startTime >= at - 1).sort((a, b) => a.startTime - b.startTime).map((e) => [e.name, Math.round(e.startTime - at), Math.round(e.duration)]) })
  console.log(`visit ${visit}: title ${title} ms · clicked "${clicked}" · PLAY → shown ${play} ms`)
  for (const [n, t, d] of m) console.log(String(t).padStart(7), d ? `(${d} ms)`.padStart(10) : ''.padStart(10), n)
  const r = await p.evaluate(() => { const at = performance.getEntriesByName('oth:play')[0].startTime; return performance.getEntriesByType('resource').filter((e) => e.startTime >= at).map((e) => [e.name.replace(location.origin, ''), Math.round(e.startTime - at), e.encodedBodySize]).sort((a, b) => b[2] - a[2]) })
  console.log('after PLAY:', (r.reduce((a, x) => a + x[2], 0) / 1048576).toFixed(2), 'MB', r.length, 'files'); for (const x of r.slice(0, 25)) console.log((x[2] / 1048576).toFixed(3).padStart(7), 'MB at', String(x[1]).padStart(6), x[0].slice(0, 80))
  await p.close()
}
await b.close(); fs.rmSync(dir, { recursive: true, force: true })
