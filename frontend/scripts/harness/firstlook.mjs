// firstlook.mjs — THE FIRST SECONDS A PLAYER SEES (2026-12-22 — the user: "when user get to see the game after loading, it
// must be smooth, if not user will say oh lag … and they won't play"). firstminute.mjs goes straight in by ?save=0; here as a
// player does: the title, PLAY pressed at once (or after WAIT ms), the profile kept — from the first frame shown, SECS seconds:
//   new        a first game: the opening film
//   continue   the same player back: CONTINUE, into the car; W held from the 3rd second
// Each second's frames, average and longest; every frame over 50 ms with the scripts in it (long-animation-frames).
// PASS: after the first 0.5 s no frame over MAXFRAME ms (100), each second's average at LOW fps (30) or more.
//   node scripts/harness/firstlook.mjs    env: PORT (5200) CPU (4) CORES (4) SECS (20) WAIT (0) TIER WAY (new,continue) Q
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const E = process.env, PORT = E.PORT || 5200, CPU = Number(E.CPU || 4), SECS = Number(E.SECS || 20), WAIT = Number(E.WAIT || 0), MAX = Number(E.MAXFRAME || 100), LOW = Number(E.LOW || 30)
const CHROME = E.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-look-')), sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
for (const way of (E.WAY || 'new,continue').split(',')) {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', userDataDir: dir, protocolTimeout: 300000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required'] })
  const p = await b.newPage(), c = await p.createCDPSession(), errs = []
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
  await p.setViewport({ width: 1920, height: 1080 })
  await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*/v1/report*'] })
  await c.send('Emulation.setCPUThrottlingRate', { rate: CPU })
  await c.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: Number(E.CORES || 4) })
  await p.evaluateOnNewDocument(() => {
    const F = (window.__f = []), L = (window.__l = []); let last = 0
    const tick = (t) => { if (last) F.push([t, t - last]); last = t; requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    new PerformanceObserver((l) => { for (const e of l.getEntries()) L.push({ t: e.startTime, d: e.duration, r: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, s: e.scripts.map((s) => [Math.round(s.duration), `${s.invoker?.slice(0, 40)} ${s.sourceURL.split('/').pop().slice(0, 24)} ${s.sourceFunctionName}:${s.sourceCharPosition}`]).filter((x) => x[0] > 4) }) }).observe({ type: 'long-animation-frame', buffered: true })
  })
  await p.goto(`http://localhost:${PORT}/?sound=0&solorace=0${E.TIER ? `&tier=${E.TIER}` : ''}${way === 'new' ? '&intro=1' : ''}${E.Q ? '&' + E.Q : ''}`, { waitUntil: 'domcontentloaded' })
  const btn = `(() => [...document.querySelectorAll('button.oh-item')].find((e) => /^${way === 'continue' ? '(Continue|Play|New start)' : '(Play|New start)'}/i.test(e.textContent.trim())))`
  await p.waitForFunction(`${btn}()`, { timeout: 120000, polling: 50 })
  if (WAIT) await sleep(WAIT)
  const what = await p.evaluate(`(() => { const x = ${btn}(); x.click(); return x.textContent.trim() })()`)
  await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 120000, polling: 50 })
  if (way === 'continue') { await sleep(3000); await p.keyboard.down('KeyW') }
  await sleep(SECS * 1000 + 300 - (way === 'continue' ? 3000 : 0))
  const r = await p.evaluate(() => ({ t0: performance.getEntriesByName('oth:shown')[0].startTime, f: window.__f, l: window.__l }))
  const F = r.f.filter((x) => x[0] > r.t0 && x[0] < r.t0 + SECS * 1000)
  console.log(`\n— ${way}: "${what}", ${F.length} frames in ${SECS} s (CPU ×${CPU}) —`)
  const sec = []; for (let s = 0; s < SECS; s++) { const q = F.filter((x) => Math.floor((x[0] - r.t0) / 1000) === s).map((x) => x[1]); sec.push([q.length, Math.max(0, ...q)]) }
  console.log('  each second, fps/longest ms: ' + sec.map(([n, m]) => `${n}/${Math.round(m)}`).join('  '))
  for (const x of r.l.filter((x) => x.t > r.t0 - 20 && x.t < r.t0 + SECS * 1000).sort((a, z) => z.d - a.d).slice(0, Number(E.ROWS || 14))) console.log(`  ${Math.round(x.d)} ms at ${((x.t - r.t0) / 1000).toFixed(2)} s · ${x.s.map((q) => `${q[0]} ${q[1]}`).join(' · ')} · render ${Math.round(x.r)}`)
  const w = Math.max(0, ...F.filter((x) => x[0] > r.t0 + 500).map((x) => x[1])), lo = Math.min(...sec.map((x) => x[0]))
  for (const [ok, s] of [[w <= MAX, `no frame over ${MAX} ms (the longest ${Math.round(w)})`], [lo >= LOW, `every second at ${LOW} fps or more (the lowest ${lo})`], [!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`]]) { console.log(`${ok ? 'PASS' : 'FAIL'}  ${way}: ${s}`); if (!ok) bad++ }
  if (way === 'continue') await p.keyboard.up('KeyW')
  await sleep(1500); await b.close()
}
fs.rmSync(dir, { recursive: true, force: true })
console.log(bad ? 'SOME FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0)
