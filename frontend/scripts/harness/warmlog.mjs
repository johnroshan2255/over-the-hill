// warmlog.mjs — THE WARM-UP FRAME BY FRAME (2026-12-15, docs/PERF.md): ?play straight in, WebGL2, ULTRA, ?warmlog=1 —
// per variant its frames, its time, its longest frames and a sample of [ms, pending, hidden, inflight, warming] rows.
//   QS="|linkcap=6|gpucatch=0" node scripts/harness/warmlog.mjs        (variants split by |; the dev server on :5200)
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1920,1080'], defaultViewport: { width: 1920, height: 1080 } })
for (const q of (process.env.QS ?? '|worldasync=0&asyncdraws=0&linkfence=0&linkcap=0&gpucatch=0&cpworker=0').split('|')) {
  const ctx = await b.createBrowserContext(); const p = await ctx.newPage()
  await p.goto(`http://localhost:5200/?play&api=webgl2&tier=ultra&save=0&warmlog=1&${q}`, { waitUntil: 'load', timeout: 900000 })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 900000, polling: 500 })
  const log = await p.evaluate(() => window.__warmLog)
  const gaps = log.map((r, i) => (i ? r[0] - log[i - 1][0] : r[0]))
  console.log(`[${q || 'base'}] ${log.length} frames, ${log.at(-1)[0]} ms; longest frames: ${[...gaps].sort((a, b) => b - a).slice(0, 5).join(' ')}`)
  for (let i = 0; i < log.length; i += Math.max(1, Math.floor(log.length / 14))) console.log('   ', log[i].join(' '))
  await ctx.close()
}
await b.close()
