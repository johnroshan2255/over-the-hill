// prodcheck.mjs — THE PRODUCTION BUILD's models, every kind LOADED (2026-11-18: the build gzips its .glb / .wasm —
// vite.config.ts `packAssets`, `rapierWasm` — and the game unpacks them). Two builds, told apart by the page itself:
//  · a plain `vite build` (the box, CrazyGames — 2026-12-13: no developer's tools, every URL parameter ignored, no
//    window.__oth): ONE run — the title's PLAY pressed, the game waited on by its own `oth:shown` mark (main.ts), the
//    player's default car; then a few seconds of W held, the page's errors listed;
//  · `npm run build:test` (the same packed assets WITH the tools): the game started with each vehicle in turn (?car=),
//    on the bike (?ride=moto) and on foot (?ride=foot).
// Each run: the page's errors, failed requests and warnings about a model listed; a shot of each into [outDir].
// Against `npx vite build && npx vite preview --port 4173` (or `npm run build:test && npx vite preview --port 4173`).
//   node scripts/harness/prodcheck.mjs [outDir]        env: PORT (4173) GAME (the page — the box: https://139-99-97-108.sslip.io) CARS (a,b,c — default: every one in the catalogue)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const out = process.argv[2], PORT = process.env.PORT || 4173, GAME = process.env.GAME || `http://localhost:${PORT}`
if (out) fs.mkdirSync(out, { recursive: true })
const cat = fs.readFileSync(new URL('../../src/gameplay/vehicle/catalogue.ts', import.meta.url), 'utf8')
// (the catalogue's own entries — `id: '…'` — and the kit's rows — `['id', 'Name', …`)
const cars = process.env.CARS ? process.env.CARS.split(',') : [...new Set([...cat.matchAll(/^ {4}id: '([^']+)'/gm), ...cat.matchAll(/^ {2}\['([a-z0-9_]+)', '/gm)].map((m) => m[1]))]
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const angle = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const launch = (dir) => puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, userDataDir: dir,
  args: [`--use-angle=${angle}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const watch = (p, msgs) => {
  p.on('pageerror', (e) => msgs.push('error: ' + e.message.slice(0, 160)))
  // (the game's report and the server's calls 404 on a preview that serves only files — not the build's trouble)
  p.on('console', (m) => { const t = m.text(), u = m.location()?.url || ''; if (/\/v1\//.test(u)) return; if ((m.type() === 'error' && !/favicon/.test(t)) || (m.type() === 'warning' && /model|glb|gltf|load|naga|rapier|kit|places/i.test(t))) msgs.push(`${m.type()}: ${t.slice(0, 160)}${/Failed to load resource/.test(t) ? ' ' + u.replace(/^https?:\/\/[^/]+/, '') : ''}`) })
  // (a streamed sound — an <audio> element's, Audio.ts Bed — is cut off and asked again in ranges by the browser: ERR_ABORTED)
  p.on('requestfailed', (r) => { const why = r.failure()?.errorText || ''; if (/\/v1\//.test(r.url()) || (r.resourceType() === 'media' && /ABORTED/.test(why))) return; msgs.push(`request failed (${r.resourceType()} ${why}): ` + r.url().slice(-50)) })
}
// (the game's own report — net/report.ts — kept off the box's /monitor: a plain build ignores ?report=0)
const quiet = async (p) => { const c = await p.createCDPSession(); await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*/v1/report*'] }) }
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

// WHICH BUILD: a plain one has no developer's tools — `?car=` would be ignored (devtools.ts DEV_TOOLS)
const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-pc-'))
let b = await launch(probeDir)
let p = await b.newPage(); await quiet(p)
// (?play=1: a build with the tools goes straight into play — no title — and gets window.__oth there; a plain build
//  ignores it and puts up the title with its PLAY, long before window.__oth could come)
await p.goto(`${GAME}/?play=1&save=0&report=0&sound=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth || [...document.querySelectorAll('button.oh-item')].some((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim())), { timeout: 400000, polling: 250 }).catch(() => {})
const tools = await p.evaluate(() => !!window.__oth)
await b.close()
let bad = 0, runs = 0
if (!tools) {
  // A PLAIN PRODUCTION BUILD: the title, PLAY, the game as a player gets it
  console.log('a plain production build (no developer\'s tools): PLAY pressed, the default car')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-pc-'))
  b = await launch(dir); p = await b.newPage(); const msgs = []; watch(p, msgs); await quiet(p)
  const t0 = Date.now()
  await p.goto(`${GAME}/`, { waitUntil: 'load' })
  let ok = true
  try {
    await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 400000, polling: 250 })
    const title = (Date.now() - t0) / 1000
    const pressed = await p.evaluate(() => { const x = [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim())); x?.click(); return x?.textContent.trim() ?? null })
    if (!pressed) throw new Error('no PLAY on the title')
    await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 200000, polling: 250 })
    console.log(`  the title in ${title.toFixed(1)} s, "${pressed}" pressed, in play ${((Date.now() - t0) / 1000).toFixed(1)} s from the start`)
    await new Promise((r) => setTimeout(r, 3000))
    if (out) await p.screenshot({ path: `${out}/prod-stand.png` })
    await p.keyboard.down('KeyW'); await new Promise((r) => setTimeout(r, 5000)); await p.keyboard.up('KeyW')
    await new Promise((r) => setTimeout(r, 1500))
    if (out) await p.screenshot({ path: `${out}/prod-drive.png` })
    // (no developer's hooks to read the car — the frames say the page is alive)
    const fps = await p.evaluate(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 2000) requestAnimationFrame(f); else res(n / ((performance.now() - t) / 1000)) }; requestAnimationFrame(f) }))
    console.log(`  ${fps.toFixed(0)} frames a second after the drive (headless — alive, not a measure)`)
  } catch (e) { ok = false; msgs.push(String(e.message).slice(0, 120)) }
  runs++; if (!ok || msgs.length) bad++
  console.log(`${'prod'.padEnd(16)} ${ok ? 'started' : 'DID NOT START'}${msgs.length ? '  ' + msgs.join(' | ') : ''}`)
  await b.close()
} else {
  // `build:test`: each vehicle by ?car=
  console.log('a build with the developer\'s tools (build:test): every vehicle by ?car=')
  b = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'oth-pc-')))
  const list = [...cars.map((c) => [`car=${c}`, c]), ['ride=moto&moto=1', 'moto'], ['ride=foot', 'foot']]
  for (const [qs, name] of list) {
    const pg = await b.newPage(), msgs = []; watch(pg, msgs)
    await pg.goto(`${GAME}/?tier=ultra&hour=12&dpr=fixed&time=0&weather=clear&sound=0&save=0&report=0&intro=0&${qs}`, { waitUntil: 'load' })
    let ok = true
    // (a harness's ?save=0 run goes straight into play — window.__oth.ready)
    try { await pg.waitForFunction(() => window.__oth?.ready && (window.__oth.car?.sim || window.__oth.onFoot !== undefined), { timeout: 120000, polling: 250 }) } catch { ok = false }
    await new Promise((r) => setTimeout(r, 6000))
    if (out) await pg.screenshot({ path: `${out}/${name}.png` })
    runs++; if (!ok || msgs.length) bad++
    console.log(`${name.padEnd(16)} ${ok ? 'started' : 'DID NOT START'}${msgs.length ? '  ' + msgs.join(' | ') : ''}`)
    await pg.close()
  }
  await b.close()
}
console.log(bad ? `${bad} of ${runs} with trouble` : `all ${runs} loaded clean`)
process.exit(bad ? 1 : 0)
