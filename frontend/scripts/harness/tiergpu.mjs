// tiergpu.mjs — EACH QUALITY ON THE GPU'S OWN CLOCK, WebGL2 (2026-12-25 — PlayCanvas's gpuProfiler, disjoint timer
// queries): rAF counting says nothing of it (the CPU sets the pace here). One page a variant `tier/gpu/scale[/extra]`,
// still at the start, no frame limit; the median of 150 frames' GPU ms.   env PORT (4177)
//   node scripts/harness/tiergpu.mjs ultra/full/100,ultra/weak/100,high/weak/100,medium/weak/100,low/weak/100
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 120000, args: ['--use-angle=d3d11', '--mute-audio', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--window-size=1536,864'], defaultViewport: { width: 1536, height: 864, deviceScaleFactor: 1.25 } })
for (const v of process.argv[2].split(',')) {
  const [tier, gpu, scale, extra] = v.split('/'), p = await b.newPage()
  await p.goto(`http://127.0.0.1:${process.env.PORT || 4177}/index.html?tier=${tier}&gpu=${gpu}&scale=${scale}&adaptive=0&sound=0&save=0&tour=0&tips=0&intro=0&solorace=0&hour=12&time=0&weather=clear&lampwait=999999&companion=off&${extra || ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 100000, polling: 200 })
  await sleep(3500)
  const r = await p.evaluate(async () => {
    const o = window.__oth, d = window.__pc?.AppBase?.getApplication()?.graphicsDevice ?? o.renderer?.device ?? o.device
    if (!d) return 'no device: ' + Object.keys(o).filter((k) => /ren|dev|gfx/i.test(k))
    d.gpuProfiler.enabled = true
    const f = []; let last = -1, t0 = performance.now()
    while (f.length < 150 && performance.now() - t0 < 8000) { await new Promise(requestAnimationFrame); const t = d.gpuProfiler._frameTime ?? d.gpuProfiler.frameTime; if (t && t !== last) { f.push(t); last = t } }
    f.sort((a, b) => a - b); return `${(f[f.length >> 1] ?? NaN).toFixed(2)} ms on the GPU (${f.length} frames, canvas ${document.querySelector('canvas').width})`
  })
  console.log(v.padEnd(26), r); await p.close()
}
await b.close()
