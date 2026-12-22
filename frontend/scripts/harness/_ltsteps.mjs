// (scratch) a returning visit's every measure and mark in order, with the gaps between — where the load's time goes
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:4175'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-lts-'))
for (let visit = 1; visit <= Number(process.env.VISITS || 2); visit++) {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
  const p = await b.newPage()
  const t0 = Date.now()
  await p.goto(`${GAME}/`, { waitUntil: 'domcontentloaded' })
  const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
  await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
  await p.evaluate(`(${isPlay})().click()`)
  await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 400000, polling: 50 })
  console.log(`visit ${visit}: shown ${((Date.now() - t0) / 1000).toFixed(2)} s · ` + await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => /world-start|world-built|warm-start|warm-shaders|play$|shown/.test(m.name)).map((m) => m.name.slice(4) + ' ' + (m.startTime / 1000).toFixed(2)).join(' | ')))
  if (visit === Number(process.env.VISITS || 2) || process.env.BOTH) {
    const e = await p.evaluate(() => [...performance.getEntriesByType('mark'), ...performance.getEntriesByType('measure')].map((x) => [x.name, x.startTime, x.duration, x.entryType]).sort((a, b) => a[1] - b[1]))
    console.log('  backend', await p.evaluate(() => document.querySelector('.oth-gpu, [class*=gpu]')?.textContent ?? '?'))
    console.log('  shown wait (ms a frame, − = shadow not ready):', JSON.stringify(await p.evaluate(() => window.__shownWait)))
    const wt = await p.evaluate(() => window.__oth?.world?.timings ?? {})
    console.log('  world.timings:', Object.entries(wt).filter(([k, v]) => !k.startsWith('@') && v > 30).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + Math.round(v)).join(', '))
    console.log('  @:', Object.entries(wt).filter(([k]) => k.startsWith('@')).sort((a, b) => a[1] - b[1]).map(([k, v]) => k.slice(1) + ' ' + (v / 1000).toFixed(2)).join(', '))
    for (const [n, s, d, t] of e) if (t === 'mark' || d > (Number(process.env.MIN) || 15)) console.log(`  ${(s / 1000).toFixed(2).padStart(6)}  ${t === 'mark' ? '  mark' : String(Math.round(d)).padStart(6)}  ${n}`)
  }
  await new Promise((q) => setTimeout(q, 4000))
  await b.close()
}
fs.rmSync(dir, { recursive: true, force: true })
