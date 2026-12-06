// loadtwice.mjs [query] — THE LOAD, TWICE (2026-12-06, docs/PERF.md): two visits in one browser profile — the first with
// nothing kept, the second with the map's preparation and the shaders' WGSL translations kept (prepCache.ts, gfx/core.ts);
// each one's time to oth:shown. A production build (PORT 4174). "prepcache=0&wgslcache=0": neither kept (the A/B).
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const q = process.argv[2] || ''
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-load-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
for (const visit of [1, 2]) {
  const p = await b.newPage(), t0 = Date.now()
  await p.goto(`http://localhost:${process.env.PORT || 4174}/?tier=ultra&hour=12&time=0&weather=clear&sound=0&save=0&tour=0&${q}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth && window.__oth.ready && performance.getEntriesByName('oth:shown').length, { timeout: 300000, polling: 50 })
  const shown = await p.evaluate(() => Math.round(performance.getEntriesByName('oth:shown')[0].startTime))
  console.log(`${q || '(default)'} visit ${visit}: shown ${shown} ms (wall ${Date.now() - t0} ms)`)
  await p.close()
}
await b.close()
fs.rmSync(dir, { recursive: true, force: true })
