// loadfreeze.mjs — WHAT FREEZES THE PAGE WHILE IT LOADS (2026-12-15 — the monitor: a 4-core, 4 GB laptop with Intel HD
// 620 took 216 s to the title, then "Page Unresponsive" on "Getting the garage ready · your car"; a friend: "a big
// issue in loading and a stutter at the beginning"). A FIRST VISIT (a fresh profile: nothing cached), the tab's CPU
// throttled CPU× from the first byte; the title's game loading behind it till the garage is ready (or PLAY=1: into
// play, SECS s of it). Every task that held the main thread over MIN ms (the browser's long-animation-frame: the
// scripts in it, their functions and places), each set against the load's marks (which step it fell in); the steps'
// own times. PASS: no task over MAXTASK ms (1000 — "Page Unresponsive" comes at ~5 s; a phone's tap at 1 s).
//   env: PORT (5200 — or a production preview's), CPU (4), MIN (200), MAXTASK (1000), PLAY, SECS (20), Q
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const PORT = process.env.PORT || 5200, CPU = Number(process.env.CPU || 4), MIN = Number(process.env.MIN || 200), MAXTASK = Number(process.env.MAXTASK || 1000)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const out = process.argv[2] ?? 'loadfreeze'
fs.mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720', '--enable-features=LongAnimationFrameTiming'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[pageerror]', e.message))
const cdp = await p.target().createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
await p.evaluateOnNewDocument(() => {
  window.__lf = []
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.__lf.push({ t: e.startTime, d: e.duration, block: e.blockingDuration, render: e.renderStart ? Math.round(e.startTime + e.duration - e.renderStart) : 0, style: e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0, scripts: (e.scripts ?? []).map((s) => ({ d: Math.round(s.duration), fn: s.sourceFunctionName, src: (s.sourceURL || '').replace(/^.*\/(src|assets|node_modules)\//, '$1/').split('?')[0], at: s.sourceCharPosition, inv: s.invoker, type: s.invokerType })).sort((a, b) => b.d - a.d).slice(0, 5) })
      }
    }).observe({ type: 'long-animation-frame', buffered: true })
  } catch { /* no LoAF */ }
})
const t0 = Date.now()
await p.goto(`http://localhost:${PORT}/?${process.env.Q ?? ''}`, { waitUntil: 'load', timeout: 900000 })
// (the title's game behind it: ready when its garage is — or into play)
await p.waitForFunction(() => window.__othGarageReady || window.__oth?.ready, { timeout: 900000, polling: 1000 })
const ready = (Date.now() - t0) / 1000
if (process.env.PLAY === '1') {
  // (the title's items: their label then their note — "PlayThe Valley")
  const t1 = Date.now()
  const hit = await p.evaluate(() => { const e = [...document.querySelectorAll('.oh-item')].find((e) => /^(Play|Continue)/.test(e.textContent ?? '')); e?.click(); return !!e })
  if (!hit) { console.log('FAIL  no PLAY on the title'); process.exit(1) }
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && !document.body.classList.contains('oth-behind'), { timeout: 900000, polling: 250 }).catch(() => {})
  console.log(`PLAY → driving in ${((Date.now() - t1) / 1000).toFixed(1)} s`)
  await p.evaluate(() => performance.mark('oth:play-in'))
  await new Promise((r) => setTimeout(r, Number(process.env.SECS || 20) * 1000))
}
const r = await p.evaluate((MIN) => {
  const marks = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('oth:')).map((m) => ({ n: m.name.slice(4), t: Math.round(m.startTime) }))
  const stepOf = (t) => { let s = 'before any mark'; for (const m of marks) if (m.t <= t) s = m.n; return s }
  const long = window.__lf.filter((e) => e.d >= MIN).map((e) => ({ t: Math.round(e.t), d: Math.round(e.d), block: Math.round(e.block ?? 0), render: e.render, style: e.style, after: stepOf(e.t), scripts: e.scripts }))
  const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null
  // (the world's own steps — World.build measures each: those over 150 ms)
  const steps = performance.getEntriesByType('measure').filter((m) => m.name.startsWith('world ') && m.duration > 150).map((m) => [m.name.slice(6), Math.round(m.duration)]).sort((a, b) => b[1] - a[1])
  return { marks, long, total: Math.round(window.__lf.reduce((a, e) => a + (e.d >= 50 ? e.d : 0), 0)), mem, steps }
}, MIN)
fs.writeFileSync(`${out}/loadfreeze.json`, JSON.stringify(r, null, 1))
console.log(`CPU ×${CPU}: ready (garage / play) in ${ready.toFixed(1)} s; JS heap ${r.mem} MB; long frames ≥ 50 ms add up to ${(r.total / 1000).toFixed(1)} s`)
console.log('the steps (ms from the first byte):', r.marks.map((m) => `${m.n} ${m.t}`).join(' · '))
console.log('the world\'s steps over 150 ms:', r.steps.map(([k, v]) => `${k} ${v}`).join(' · '))
console.log(`\ntasks ≥ ${MIN} ms: ${r.long.length}`)
for (const e of r.long.sort((a, b) => b.d - a.d).slice(0, 25)) console.log(`${String(e.d).padStart(6)} ms at ${e.t} (after ${e.after}; render ${e.render} · style+layout ${e.style} · blocking ${e.block}) — ${e.scripts.map((s) => `${s.d} ${s.fn || '?'} ${s.src}:${s.at} [${s.type}]`).join(' | ')}`)
const worst = Math.max(0, ...r.long.map((e) => e.d))
console.log(worst <= MAXTASK ? `\nPASS  the longest task ${worst} ms (≤ ${MAXTASK})` : `\nFAIL  the longest task ${worst} ms (> ${MAXTASK})`)
await b.close()
process.exit(worst <= MAXTASK ? 0 : 1)
