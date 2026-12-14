// firstminute.mjs — A GAME'S FIRST MINUTES ON A PHONE'S CPU (2026-12-14 — the monitor: a Mali-G615 phone's 1 % low was
// 4–6 fps through its first two minutes, whatever the level; a faster phone's 29). The page loaded with the tab's CPU
// throttled CPU× from the start (what a phone's load leaves running is then still running, as on the phone), ULTRA as
// a phone draws it; from the first frame of play, SECS seconds — standing, then driving (W) from HALF way: every long
// frame (> 50 ms) with what ran in it (the browser's long-animation-frame: the scripts, where they are in the source),
// the frames' 1 % low a 10 s. PASS: no frame over MAXFRAME ms (250: what the monitor calls a freeze) and the 1 % low
// over LOW fps (20) in every 10 s after the first.
//   env: PORT (5200), CPU (4), TIER (ultra), SECS (90), COOP=1 (a room of one — needs the game server), Q
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CPU = Number(process.env.CPU || 4), SECS = Number(process.env.SECS || 90), MAXFRAME = Number(process.env.MAXFRAME || 250), LOW = Number(process.env.LOW || 20)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; return c }
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 1800000, args: [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`, '--ignore-gpu-blocklist', '--window-size=950,427', '--mute-audio'], defaultViewport: { width: 950, height: 427 } })
const p = await b.newPage()
let coop = ''
if (process.env.COOP === '1') {
  const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return r.json() }
  const a = await api('POST', '/v1/players', { name: 'Minute' }), W = await api('POST', '/v1/worlds', { name: 'First minute', visibility: 'invite' }, a.token)
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), { id: a.id, name: a.name, token: a.token })
  coop = `coop=${W.id}&`
}
await p.evaluateOnNewDocument(() => {
  window.__lf = []; window.__ft = []
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        const s = [...(e.scripts ?? [])].sort((x, y) => y.duration - x.duration).slice(0, 3).map((x) => `${Math.round(x.duration)} ms ${x.invoker || x.name || ''} ${(x.sourceURL || '').split('/').pop().split('?')[0]}${x.sourceFunctionName ? ' ' + x.sourceFunctionName : ''}:${x.sourceCharPosition}`)
        window.__lf.push({ t: e.startTime, d: e.duration, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, s })
      }
    }).observe({ type: 'long-animation-frame', buffered: false })
  } catch { /* (none) */ }
})
const cdp = await p.createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
const t0 = Date.now()
await p.goto(`${BASE}/?${coop}tier=${process.env.TIER || 'ultra'}&mobile=1&save=0&hour=12&weather=clear&sound=0&tips=0&tour=0&intro=0&solorace=0&report=0${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.bringToFront()
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 1500000, polling: 300 })
console.log(`in play after ${((Date.now() - t0) / 1000).toFixed(0)} s (the CPU ${CPU}× slower)`)
const start = await p.evaluate(() => {
  const t = performance.now()
  window.__lf.length = 0
  let last = t
  const f = (n) => { window.__ft.push([n, n - last]); last = n; requestAnimationFrame(f) }
  requestAnimationFrame(f)
  return t
})
await sleep(SECS * 500)
await p.keyboard.down('KeyW')
await sleep(SECS * 500)
await p.keyboard.up('KeyW')
const { lf, ft, placed } = await p.evaluate(() => ({ lf: window.__lf, ft: window.__ft, placed: window.__oth.outlandPlaced }))
const frames = ft.filter((f) => f[0] > start + 300)
console.log(`${frames.length} frames in ${SECS} s; the outland's woods placed: ${placed}`)
let worstLow = 999
for (let k = 0; k * 10 < SECS; k++) {
  const w = frames.filter((f) => f[0] - start >= k * 10000 && f[0] - start < (k + 1) * 10000).map((f) => f[1]).sort((x, y) => y - x)
  if (!w.length) continue
  const n1 = Math.max(1, Math.round(w.length / 100)), low = 1000 / (w.slice(0, n1).reduce((s, x) => s + x, 0) / n1)
  if (k > 0) worstLow = Math.min(worstLow, low)
  console.log(`  ${String(k * 10).padStart(3)}–${String((k + 1) * 10).padEnd(3)} s${k * 10 >= SECS / 2 ? ' driving' : '        '}: ${(w.length / 10).toFixed(0).padStart(3)} fps, the 1 % low ${low.toFixed(0).padStart(3)}, the worst frame ${w[0].toFixed(0).padStart(4)} ms, over 50 ms: ${w.filter((x) => x > 50).length}`)
}
const long = lf.filter((e) => e.d > 50).sort((x, y) => y.d - x.d)
console.log(`the long frames (the browser's own, > 50 ms): ${long.length}`)
for (const e of long.slice(0, Number(process.env.TOP || 30))) console.log(`  ${Math.round(e.d).toString().padStart(4)} ms at ${((e.t - start) / 1000).toFixed(1).padStart(5)} s · ${e.s.join(' · ') || 'no script'} · render ${Math.round(e.render)} ms`)
const worst = Math.max(0, ...frames.map((f) => f[1]))
ok(worst <= MAXFRAME, `no frame over ${MAXFRAME} ms (the worst ${worst.toFixed(0)} ms)`)
ok(worstLow >= LOW, `the 1 % low over ${LOW} fps in every 10 s after the first (the lowest ${worstLow.toFixed(0)})`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
await b.close()
process.exit(fail ? 1 : 0)
