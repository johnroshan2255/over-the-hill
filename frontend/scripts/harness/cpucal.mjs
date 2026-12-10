// cpucal.mjs — THE CPU THROTTLE CALIBRATED (2026-12-10 — the user: "I don't have a Chromebook … make my system work like
// a Chromebook"): Speedometer 3.0 (browserbench.org — the browsers' own benchmark, published for Chromebooks) run in this
// Chrome at each of Chrome's CPU throttle rates, so the rate that scores as a given Chromebook is MEASURED, not guessed.
// Published Speedometer 3 (helentech.jp, one bench, 8 GB): Celeron N4020 4 · Celeron N4500 5 · Kompanio 540 6 · N100 9.
//   node scripts/harness/cpucal.mjs        env: RATES (1,4,6) ITER (5 — Speedometer's iterations)
// (needs the internet: the benchmark's own page; nothing of the game is sent)
import puppeteer from 'puppeteer-core'
const RATES = (process.env.RATES || '1,4,6').split(',').map(Number), ITER = process.env.ITER || '5'
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 3600000, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 1366, height: 768 } })
for (const rate of RATES) {
  const p = await b.newPage()
  const cdp = await p.createCDPSession()
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  const t0 = Date.now()
  await p.goto(`https://browserbench.org/Speedometer3.0/?iterationCount=${ITER}&startAutomatically=true`, { waitUntil: 'load', timeout: 120000 })
  // (the score shown once the runs are done)
  await p.waitForFunction(() => { const e = document.querySelector('#result-number'); return e && /\d/.test(e.textContent) }, { timeout: 3500000, polling: 2000 })
  const score = await p.evaluate(() => document.querySelector('#result-number').textContent.trim())
  console.log(`CPU ×${rate}: Speedometer 3.0 ${score}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`)
  await p.close()
}
await b.close()
