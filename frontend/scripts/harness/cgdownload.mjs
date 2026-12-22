// cgdownload.mjs — WHAT CRAZYGAMES WILL MEASURE (2026-12-10, docs.crazygames.com/requirements/technical: "the initial
// download size is measured between the start of loading and the first Gameplay start event"; ≤ 50 MB, ≤ 20 MB for the
// mobile homepage). A fresh browser on the PRODUCTION build, the title, PLAY (a new game: the opening film), until the
// game calls gameplayStart (platform.ts — after the film for a new game, at once for a continued one) — the bytes at
// each moment: the title up, PLAY, the film's first frame, gameplayStart; over the wire as served here (vite preview
// sends scripts uncompressed — `gz`: what a host that gzips them would send; the .glb / .wasm are gzipped in the build).
//   npx vite build && npx vite preview --port 4173 &   node scripts/harness/cgdownload.mjs     env: PORT (4173), PHONE=1
import puppeteer from 'puppeteer-core'
import zlib from 'node:zlib'
import fs from 'node:fs'
import path from 'node:path'
const PORT = process.env.PORT || 4173, DIST = process.env.DIST || 'dist'
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: process.env.PHONE ? { width: 915, height: 412, isMobile: true, hasTouch: true } : { width: 1280, height: 720 } })
const p = await b.newPage(), cdp = await p.createCDPSession()
if (process.env.PHONE) await p.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')
await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
const reqs = new Map()
let phase = 'title'
cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId) ?? {}; r.url = e.response.url; r.phase ??= phase; reqs.set(e.requestId, r) })
cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId) ?? { phase }; r.bytes = e.encodedDataLength; reqs.set(e.requestId, r) })
// (gameplayStart seen: platform.ts calls the SDK's — here a stand-in SDK records it)
await p.evaluateOnNewDocument(() => {
  window.__cg = []
  window.CrazyGames = { SDK: { environment: 'local', init: async () => {}, game: new Proxy({}, { get: (_, k) => (typeof k === 'string' && /^(loadingStart|loadingStop|gameplayStart|gameplayStop|happytime)$/.test(k) ? () => window.__cg.push([k, performance.now()]) : undefined) }), user: { systemInfo: { device: { type: 'desktop' } }, isUserAccountAvailable: false } } }
})
// (the SDK's script stood in for: platform.ts loads it only when framed or ?sdk=1)
await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://sdk.crazygames.com/*' }] })
cdp.on('Fetch.requestPaused', (e) => cdp.send('Fetch.fulfillRequest', { requestId: e.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: '' }).catch(() => {}))
const sum = (ph) => { let raw = 0, gz = 0; for (const r of reqs.values()) { if (!r.bytes || (ph && !ph.includes(r.phase))) continue; raw += r.bytes; gz += r.gz ?? r.bytes } return { raw, gz } }
const t0 = Date.now()
await p.goto(`http://localhost:${PORT}/?sdk=1`, { waitUntil: 'load' })
await p.waitForFunction(() => [...document.querySelectorAll('button.oh-item')].some((x) => /^(Play|New start)/.test(x.textContent)) && performance.getEntriesByName('oth:warm-done').length, { timeout: 600000, polling: 300 })
const atTitle = Date.now() - t0
phase = 'play'
await p.evaluate(() => { [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start)/.test(x.textContent)).click() })
await p.waitForFunction(() => window.__oth?.intro?.on || window.__cg.some((c) => c[0] === 'gameplayStart'), { timeout: 600000, polling: 200 })
const film = await p.evaluate(() => !!window.__oth?.intro?.on)
phase = 'film'
const atFilm = Date.now() - t0
await p.waitForFunction(() => window.__cg.some((c) => c[0] === 'gameplayStart'), { timeout: 600000, polling: 500 })
const atPlay = Date.now() - t0
phase = 'after'
await new Promise((r) => setTimeout(r, 8000))
const calls = await p.evaluate(() => window.__cg.map(([k, t]) => `${k} ${(t / 1000).toFixed(1)}s`))
await b.close()
// what a gzipping host would send of what wasn't gzipped already
for (const r of reqs.values()) {
  if (!r.url || !r.bytes) continue
  try { const f = path.join(DIST, decodeURIComponent(new URL(r.url).pathname)); const buf = fs.readFileSync(f); r.gz = buf[0] === 0x1f && buf[1] === 0x8b ? r.bytes : /\.(js|json|css|html|wasm|pk|bin|svg)$/.test(f) ? Math.min(r.bytes, zlib.gzipSync(buf, { level: 6 }).length) : r.bytes } catch { r.gz = r.bytes }
}
const MB = (n) => (n / 1e6).toFixed(2)
const a = sum(['title']), b2 = sum(['title', 'play']), c = sum(['title', 'play', 'film']), d = sum(null)
console.log(`the SDK's calls: ${calls.join(' · ')}`)
console.log(`the title, the game loaded behind it: ${MB(a.raw)} MB as served (${MB(a.gz)} MB gzipped) — ${(atTitle / 1000).toFixed(0)} s`)
console.log(`PLAY → ${film ? "the film's first frame" : 'in play'}: ${MB(b2.raw)} MB (${MB(b2.gz)} gz) — ${(atFilm / 1000).toFixed(0)} s`)
console.log(`→ gameplayStart (what CrazyGames measures): ${MB(c.raw)} MB (${MB(c.gz)} gz) — ${(atPlay / 1000).toFixed(0)} s`)
console.log(`+ 8 s of play: ${MB(d.raw)} MB (${MB(d.gz)} gz)`)
const top = [...reqs.values()].filter((r) => r.bytes && r.phase === 'film').sort((x, y) => y.bytes - x.bytes).slice(0, 10)
console.log("fetched during the film (the largest):\n" + top.map((r) => `  ${MB(r.bytes)} MB  ${decodeURIComponent(new URL(r.url).pathname).slice(-60)}`).join('\n'))
if (process.env.TOP) {
  const all = [...reqs.values()].filter((r) => r.bytes && r.url && r.phase !== 'after').sort((x, y) => y.bytes - x.bytes).slice(0, +process.env.TOP)
  console.log('to gameplayStart, the largest:\n' + all.map((r) => `  ${MB(r.bytes)} MB  ${r.phase.padEnd(5)} ${decodeURIComponent(new URL(r.url).pathname).slice(-70)}`).join('\n'))
}
