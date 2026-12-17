// rotdrop.mjs — THE CAMERA TURNED IN PLACE (2026-12-17 — the user: "just rotate the camera to see fps drops"): the car
// parked at (X, Z), the camera orbiting it (R m out, H m up, one turn in TURN s) for SECS s, uncapped, ULTRA 1080p;
// each variant (extra URL params) in a fresh browser, one after another; every frame's time, the long ones (≥ LONG ms)
// profiled — the game's functions in them by self time.
//   node scripts/harness/rotdrop.mjs "|lanerocks=0|ways=0|tech=0"   env: X Y Z (a technical district's lane) R (9) H (3.5)
//        TURN (4) SECS (12) LONG (25) TIER (ultra) PORT (5200)
import puppeteer from 'puppeteer-core'
const variants = (process.argv[2] ?? '').split('|')
const X = Number(process.env.X ?? -3508.3), Z = Number(process.env.Z ?? 668.9), R = Number(process.env.R ?? 9), H = Number(process.env.H ?? 3.5)
const TURN = Number(process.env.TURN ?? 4), SECS = Number(process.env.SECS ?? 12), LONG = Number(process.env.LONG ?? 25), TIER = process.env.TIER || 'ultra'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
for (const v of variants) {
  const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
    args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--window-size=1920,1080', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
  try {
    const p = await b.newPage()
    await p.setViewport({ width: 1920, height: 1080 })
    await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${TIER}&hour=12&dpr=fixed&time=0&weather=clear&world=valley&sound=0&save=0&intro=0&tour=0&tips=0${v ? '&' + v : ''}`, { waitUntil: 'load' })
    await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 240000, polling: 250 })
    await p.evaluate((X, Z) => { const o = window.__oth; o.car.placeAt(X, Z, 0) }, X, Z)
    await sleep(12000)
    // (a first turn unmeasured: whatever streams in for the view the first time is the teleport's, not the turn's)
    const orbit = (secs) => p.evaluate(async (X, Z, R, H, TURN, secs) => {
      const o = window.__oth, m = o.map, y = m.height(X, Z), ts = [], t0 = performance.now()
      await new Promise((res) => { const f = () => { const now = performance.now(); ts.push(now); const a = ((now - t0) / 1000 / TURN) * Math.PI * 2; o.camAt([X + Math.cos(a) * R, y + H, Z + Math.sin(a) * R, X, y + 1.2, Z]); if (now - t0 < secs * 1000) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
      o.camAt()
      return ts
    }, X, Z, R, H, TURN, secs)
    await orbit(TURN + 1)
    const cdp = await p.createCDPSession()
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
    await cdp.send('Profiler.start')
    const t0page = await p.evaluate(() => performance.now())
    const ts = await orbit(SECS)
    const { profile } = await cdp.send('Profiler.stop')
    const dts = ts.slice(1).map((t, i) => t - ts[i]), s = [...dts].sort((a, c) => a - c), q = (f) => s[Math.min(s.length - 1, Math.floor(s.length * f))]
    const wins = []; for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] >= LONG) wins.push([ts[i - 1], ts[i]])
    const info = await p.evaluate(async () => ({ rocks: window.__oth.world?.rocks?.all?.length ?? -1, fullest: (await import('/src/oth/ways.ts')).wayGridFullest?.() }))
    console.log(`[${v || 'as is'}] rocks ${info.rocks}, way cell fullest ${info.fullest}: ${dts.length} frames, mean ${(dts.reduce((a, c) => a + c, 0) / dts.length).toFixed(2)} ms (${(1000 * dts.length / (ts.at(-1) - ts[0])).toFixed(0)} fps), p50 ${q(0.5).toFixed(2)}, p95 ${q(0.95).toFixed(2)}, p99 ${q(0.99).toFixed(2)}, worst ${s.at(-1).toFixed(1)}; ≥ ${LONG} ms: ${wins.length} [${wins.map(([a, c]) => Math.round(c - a)).join(' ')}]`)
    // the samples in the long frames, by self — and the 'all frames' share
    const nodes = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
    const name = (n) => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url.split('/src/')[1] ?? n.callFrame.url.split('/').pop() ?? '').split('?')[0]}:${n.callFrame.lineNumber + 1}`
    const selfL = new Map(), selfA = new Map(), chainA = new Map()
    let t = profile.startTime
    for (let i = 0; i < profile.samples.length; i++) {
      t += profile.timeDeltas[i]
      const pt = t0page + (t - profile.startTime) / 1000, n = nodes.get(profile.samples[i]), k = name(n)
      selfA.set(k, (selfA.get(k) ?? 0) + 0.2)
      const chain = []; for (let id = n.id; id !== undefined; id = parent.get(id)) { const c = nodes.get(id); if (c.callFrame.url.includes('/src/')) chain.push(name(c)) }
      const ck = chain.slice(-3).reverse().join(' → ') || '(engine) ' + k
      chainA.set(ck, (chainA.get(ck) ?? 0) + 0.2)
      if (wins.some(([a, c]) => pt > a && pt <= c)) selfL.set(k, (selfL.get(k) ?? 0) + 0.2)
    }
    const top = (m, k) => [...m].sort((a, c) => c[1] - a[1]).slice(0, k)
    if (wins.length) { console.log('  in the long frames, self:'); for (const [k, x] of top(selfL, 10)) console.log(`    ${x.toFixed(1).padStart(7)} ms  ${k}`) }
    console.log('  all frames, by the game\'s chain:'); for (const [k, x] of top(chainA, 12)) console.log(`    ${x.toFixed(1).padStart(7)} ms  ${k}`)
  } finally { await b.close() }
}
