// ramtotal.mjs — THE WHOLE GAME'S RAM (2026-12-13 — the user: "reduce RAM usage so that a 4 GB RAM Chromebook can play
// this in ULTRA … check memory leak"): a fresh Chrome per variant, the game loaded at TIER (ultra), a full GC, then
//   the JS heap (after GC), the GPU's memory (PlayCanvas's count — __oth.vram), the RSS of this Chrome's renderer and GPU
//   process (Windows: the working set);
// then the car carried to SPOTS places across the valley and the outland (each a few seconds: the streaming, the
// outland's woods, the physics round it), and measured again after each, a full GC first. A leak shows as a climb
// round after round: LAPS times round the same spots (the second lap's last ≤ the first lap's last + slack).
//   node scripts/harness/ramtotal.mjs "|wet=0"     env: PORT (5200), TIER (ultra), LAPS (2), WAIT (5000 ms)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execSync } from 'node:child_process'
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const variants = (process.argv[2] ?? '').split('|')
const LAPS = +(process.env.LAPS || 2), WAIT = +(process.env.WAIT || 5000)
// (the valley's spawn country, a wetland, the lake's shore, the outland's four quarters, a hill road)
const SPOTS = [[-438, -1262], [186, -1126], [-231, -1252], [1400, 900], [3500, 2300], [-3800, 3200], [-4200, -4000], [4600, -3700], [0, 4800], [-1500, 200]]
for (const q of variants) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ramtotal-'))
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, userDataDir: prof, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--enable-precise-memory-info'], defaultViewport: { width: 1280, height: 720 } })
  const rss = () => {
    const out = process.platform === 'win32'
      ? [].concat(JSON.parse(execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='chrome.exe'\\" | Select-Object WorkingSetSize,CommandLine | ConvertTo-Json -Compress"`, { maxBuffer: 1 << 26 }).toString() || '[]'))
          .map((r) => `${Math.round(r.WorkingSetSize / 1024)} ${r.CommandLine || ''}`).filter((l) => l.includes(prof))
      : execSync('ps -axo rss=,command=', { maxBuffer: 1 << 26 }).toString().split('\n').filter((l) => l.includes(prof))
    let page = 0, gpu = 0
    for (const l of out) { const kb = +l.trim().split(/\s+/)[0]; if (l.includes('--type=renderer')) page += kb; else if (l.includes('--type=gpu-process')) gpu += kb }
    return { page: Math.round(page / 1024), gpu: Math.round(gpu / 1024) }
  }
  const p = await b.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'ultra'}&hour=14&time=0&save=0&sound=0&tips=0&tour=0&solorace=0&intro=0${q ? `&${q}` : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
  await sleep(4000)
  const cdp = await p.createCDPSession()
  await cdp.send('HeapProfiler.enable')
  const measure = async () => {
    await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage'); await sleep(600)
    const m = await p.evaluate(() => { const o = window.__oth; return { heap: Math.round(performance.memory.usedJSHeapSize / 1e6), vram: Math.round((o.vram?.total ?? o.vram ?? 0) / 1e6) } })
    const r = rss()
    return { ...m, ...r, sum: r.page + r.gpu }
  }
  const first = await measure()
  console.log(`${q || '(base)'}  loaded: heap ${first.heap} MB · vram ${first.vram} MB · renderer ${first.page} MB · gpu ${first.gpu} MB · together ${first.sum} MB`)
  const laps = []
  for (let lap = 0; lap < LAPS; lap++) {
    let last = null, peak = 0
    for (const [x, z] of SPOTS) {
      await p.evaluate((x, z) => { const o = window.__oth; o.car.physics.follow(x, z); o.car.placeAt(x, z, 0) }, x, z)
      await sleep(WAIT)
      last = await measure(); peak = Math.max(peak, last.sum)
    }
    laps.push(last)
    console.log(`  lap ${lap + 1}: heap ${last.heap} MB · vram ${last.vram} MB · renderer ${last.page} MB · gpu ${last.gpu} MB · together ${last.sum} MB (peak ${peak})`)
  }
  if (laps.length > 1) { const a = laps[0], z = laps[laps.length - 1]; console.log(`  ${z.heap <= a.heap + 15 && z.sum <= a.sum + 80 ? 'PASS' : 'FAIL'}  no build-up: heap ${a.heap} → ${z.heap} MB, together ${a.sum} → ${z.sum} MB`) }
  if (errs.length) console.log('  errors: ' + errs.slice(0, 4).join(' | '))
  await b.close()
  try { fs.rmSync(prof, { recursive: true, force: true }) } catch {}
}
