// cgsizes.mjs <out> — READABLE IN CRAZYGAMES' FRAMES (2026-12-10, docs.crazygames.com/requirements/gameplay: "text and
// images must be legible on devicePixelRatio 1 … 907×510, 1216×684, 1077×606, 821×462 (desktop, not fullscreen) …
// 800×450 (mobile), 1080×607 (tablet)"). At the smallest desktop frame, the mobile one and the tablet one, DPR 1: the
// title, the game's HUD, the pause menu, the garage — a shot of each, and the smallest text found on screen (px).
//   node scripts/harness/cgsizes.mjs <out>      (a dev server — PORT, 5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const OUT = process.argv[2] || 'cgsizes', PORT = process.env.PORT || 5200
fs.mkdirSync(OUT, { recursive: true })
const SIZES = [['desk821', 821, 462, false], ['desk907', 907, 510, false], ['mobile800', 800, 450, true], ['tablet1080', 1080, 607, true]]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const small = (p) => p.evaluate(() => {
  // the smallest visible text: each element with its own text, shown, its font size
  const out = []
  for (const e of document.querySelectorAll('body *')) {
    if (!e.childNodes.length || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    if (r.width < 1 || r.height < 1 || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue
    let hidden = false
    for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) { hidden = true; break } }
    if (hidden) continue
    out.push([parseFloat(cs.fontSize), e.textContent.trim().slice(0, 28), e.className?.toString?.().slice(0, 24) ?? ''])
  }
  out.sort((a, b) => a[0] - b[0])
  return out.slice(0, 6)
})
for (const [name, w, h, touch] of SIZES) {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch } })
  const p = await b.newPage()
  if (touch) await p.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')
  await p.goto(`http://localhost:${PORT}/?sound=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => document.querySelectorAll('button.oh-item').length > 0, { timeout: 300000, polling: 300 })
  await sleep(2500)
  await p.screenshot({ path: path.join(OUT, `${name}_1title.png`) })
  const t = await small(p)
  await b.close()
  const b2 = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch } })
  const q = await b2.newPage()
  if (touch) await q.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')
  await q.goto(`http://localhost:${PORT}/?sound=0&save=0&intro=0&tier=medium&hour=10&weather=clear&solorace=0&tour=1`, { waitUntil: 'load' })
  await q.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
  await sleep(6000)
  await q.screenshot({ path: path.join(OUT, `${name}_2hud.png`) })
  const hud = await small(q)
  await q.keyboard.press('Escape'); await sleep(1200)
  await q.screenshot({ path: path.join(OUT, `${name}_3pause.png`) })
  const pause = await small(q)
  await b2.close()
  const f = (l) => l.map(([s, t, c]) => `${s}px "${t}"${c ? ' .' + c : ''}`).join(' · ')
  console.log(`${name} ${w}×${h}${touch ? ' touch' : ''}\n  title: ${f(t)}\n  HUD:   ${f(hud)}\n  pause: ${f(pause)}`)
}
