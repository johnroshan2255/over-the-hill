// THE LOADER (ui/loader.ts): PLAY pressed, and a load straight in — its lines change, say nothing technical, the % never goes back.
//   PORT=5200 node scripts/harness/loadercheck.mjs <out dir>
import { createRequire } from 'node:module'
const puppeteer = createRequire(import.meta.url)('puppeteer-core')
const out = process.argv[2]
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1366, height: 768 } })
const errs = []
for (const [n, q] of [['play', ''], ['direct', '?play=1']]) {
  const p = await b.newPage(); await p.bringToFront(); p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`http://localhost:${process.env.PORT}/${q}`, { waitUntil: 'domcontentloaded' })
  if (!q) { await p.waitForSelector('.oh-item'); await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /^(Continue|Play)/.test(e.textContent)).click()) }
  const t0 = Date.now(), seen = []; let k = 0, last = '', gone = false
  while (Date.now() - t0 < 120000) {
    const v = await p.evaluate(() => { const l = [...document.querySelectorAll('.oth-ld')].filter((e) => getComputedStyle(e).visibility !== 'hidden').pop(); return l ? { t: l.querySelector('.ol-text').textContent, pc: l.querySelector('.ol-pc').textContent } : null }).catch(() => undefined)
    if (v === null) { gone = true; break }
    if (v && v.t !== last) { last = v.t; seen.push(`${((Date.now() - t0) / 1000).toFixed(0)}s ${v.pc} ${v.t}`); if (k++ < 3) await p.screenshot({ path: `${out}/real_${n}_${k}.png` }).catch(() => {}) }
    await new Promise((r) => setTimeout(r, 250))
  }
  const pcs = seen.map((s) => +/ (\d+)%/.exec(s)[1]); const back = pcs.some((x, i) => i && x < pcs[i - 1])
  const tech = seen.filter((s) => /shader|loading|map|terrain|valley|webg/i.test(s.replace('Holding the map upside down', '')))
  console.log(n, gone && seen.length > 1 && !tech.length && !back ? 'PASS' : 'FAIL', `gone after ${((Date.now() - t0) / 1000).toFixed(0)} s`); seen.forEach((s) => console.log('   ' + s)); await p.close()
}
console.log('page errors', errs.length, errs.slice(0, 3)); await b.close()
