// loadtime.mjs — THE LOAD AS A PLAYER GETS IT (2026-12-18 — the user: "make sure the initial load — continue, new game
// or co-op — is under 5 seconds on a phone, a laptop, every device; use workers"): a plain production build, a fresh
// browser profile, then the same profile again (a returning player); each visit: when the title's menu is up, PLAY
// pressed AT ONCE (or after WAIT ms), when the game is shown (`oth:shown`) — and where the time went: the game's own
// marks, the main thread's long tasks (count, total, the worst), the bytes fetched.
//   npx vite build && npx vite preview --port 4173 &   node scripts/harness/loadtime.mjs
//   env: GAME (http://localhost:4173), CPU (1 — the CPU slowed ×N: 4 a ₹15k phone's stand-in), NET (none | 4g: 9 Mbit/s
//   down, 85 ms), WAIT (0), VISITS (2), CORES (the cores the game is told of: 4 a
//   Chromebook's — its workers go by it; the workers themselves are never slowed by CPU), PHONE=1 (a phone's screen and touch)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:4173', CPU = Number(process.env.CPU || 1), WAIT = Number(process.env.WAIT || 0)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const angle = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-lt-'))
const phone = process.env.PHONE === '1'
const view = phone ? { width: 915, height: 412, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true } : { width: 1280, height: 720 }
for (let visit = 1; visit <= Number(process.env.VISITS || 2); visit++) {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: [`--use-angle=${angle}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: view })
  const p = await b.newPage(), c = await p.createCDPSession()
  if (phone) await p.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')
  await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*/v1/report*'] })
  if (CPU > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: CPU })
  if (process.env.CORES) await c.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: Number(process.env.CORES) })   // (how many workers the game starts)
  if (process.env.NET === '4g') await c.send('Network.emulateNetworkConditions', { offline: false, latency: 85, downloadThroughput: (9e6 / 8), uploadThroughput: (1.5e6 / 8) })
  let bytes = 0, cached = 0
  c.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength })
  c.on('Network.requestServedFromCache', () => { cached++ })
  await p.evaluateOnNewDocument(() => {
    window.__lt = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
  })
  const t0 = Date.now()
  await p.goto(`${GAME}/`, { waitUntil: 'domcontentloaded' })
  const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
  await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
  const menu = Date.now() - t0
  if (WAIT) await new Promise((r) => setTimeout(r, WAIT))
  const pressed = await p.evaluate(`(() => { const x = (${isPlay})(); x.click(); return x.textContent.trim() })()`)
  const tp = Date.now() - t0
  await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 400000, polling: 50 })
  const shown = Date.now() - t0
  const r = await p.evaluate(() => ({
    marks: performance.getEntriesByType('mark').filter((m) => /^oth:/.test(m.name)).map((m) => `${m.name.slice(4)} ${(m.startTime / 1000).toFixed(2)}`).join(' | '),
    lt: window.__lt,
    prep: Object.entries(window.__oth?.world?.map?.prepMs ?? {}).filter(([, v]) => typeof v === 'number' && v > 80).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '),
    meas: performance.getEntriesByType('measure').filter((m) => m.duration > 40).sort((a, b) => a.startTime - b.startTime).map((m) => `${m.name} ${Math.round(m.duration)}@${(m.startTime / 1000).toFixed(1)}`).join(', '),
    res: performance.getEntriesByType('resource').filter((e) => e.duration > 400).sort((a, b) => b.duration - a.duration).slice(0, 8).map((e) => `${e.name.split('/').pop().slice(0, 28)} ${Math.round(e.duration)}@${(e.startTime / 1000).toFixed(1)}`).join(', '),
  }))
  const upTo = (t) => r.lt.filter((x) => x[0] < t)
  const sum = (a) => a.reduce((s, x) => s + x[1], 0)
  const worst = [...r.lt].sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => `${x[1]} ms at ${(x[0] / 1000).toFixed(1)} s`).join(', ')
  console.log(`${visit === 1 ? 'FIRST VISIT ' : 'RETURNING   '}(CPU ×${CPU}${process.env.NET ? ', ' + process.env.NET : ''}${phone ? ', phone' : ''}): the menu ${(menu / 1000).toFixed(2)} s · "${pressed}" pressed ${(tp / 1000).toFixed(2)} s · IN PLAY ${(shown / 1000).toFixed(2)} s (${((shown - tp) / 1000).toFixed(2)} s after the press) · ${(bytes / 1e6).toFixed(1)} MB fetched, ${cached} from the cache`)
  console.log(`   long tasks: ${r.lt.length}, ${sum(r.lt)} ms in all (${sum(upTo(shown))} ms before play); the worst: ${worst}`)
  console.log(`   marks: ${r.marks}`)
  console.log(`   measures > 40 ms: ${r.meas}`)
  console.log(`   slow fetches: ${r.res}`)
  if (r.prep) console.log(`   the map's preparation (its worker), steps > 80 ms: ${r.prep}`)
  await new Promise((q) => setTimeout(q, 4000))   // (the kept preparation written before the browser shuts — else the next visit prepares again)
  await b.close()
}
fs.rmSync(dir, { recursive: true, force: true })
