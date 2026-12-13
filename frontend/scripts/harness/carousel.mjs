// carousel.mjs [outDir] — THE GARAGE'S CAROUSEL SLIDES ONE WAY (2026-12-06 — the user: "when I click the arrow it moves but
// it's jiggling — it must be smooth, no back and forth; if I move left it must go left, or right"). A GARAGE (by its circle; the pause menu had one till 2026-12-12), the
// VEHICLE tab; the › arrow clicked N times, then ‹ N times, at a player's pace (and once quickly, many presses in a row);
// the strip's scroll position read EVERY FRAME. Checks:
//   - pressing › it never goes back left, pressing ‹ never right (more than half a pixel)
//   - no frame's step bigger than a tile (no jump)
//   - each press that has room moves it (it ends where the car looked at is in the middle, as far as its ends allow)
//   - the car looked at is the one the arrows asked for
// (needs a dev server — PORT, 5200 — ?save=0)   env: N (5)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = process.argv[2] || 'vg/carousel'
fs.mkdirSync(dir, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const N = Number(process.env.N || 5)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&save=0&sound=0&tips=0&tour=0&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 500 })
await sleep(2000)
// (a garage — the pause menu has none since 2026-12-12: docs/PLAN_hank.md — its VEHICLE tab)
check(await p.evaluate(() => window.__oth.hank.intoGarage()), 'a garage opened')
await p.waitForFunction(() => window.__oth.garage?.ui, { timeout: 30000, polling: 200 })
await sleep(1500)
await p.evaluate(() => window.__oth.garageUi.go('Vehicle'))
await p.waitForFunction(() => document.querySelector('.gx-strip .gx-tile'), { timeout: 30000, polling: 200 })
await sleep(2500)
// (the strip's place every frame, and where the car looked at is)
await p.evaluate(() => {
  window.__xs = []
  const f = () => { const s = document.querySelector('.gx-strip'); if (s) window.__xs.push(s.scrollLeft); window.__rec = requestAnimationFrame(f) }
  f()
})
const info = () => p.evaluate(() => {
  const s = document.querySelector('.gx-strip'), tiles = [...s.querySelectorAll('.gx-tile')], i = tiles.findIndex((t) => t.classList.contains('gx-sel'))
  const sr = s.getBoundingClientRect(), tr = tiles[i].getBoundingClientRect()
  return { i, n: tiles.length, x: s.scrollLeft, max: s.scrollWidth - s.clientWidth, tile: tr.width, mid: tr.left + tr.width / 2 - (sr.left + sr.width / 2), name: tiles[i].querySelector('.gx-tname')?.textContent }
})
const arrow = (which) => p.evaluate((which) => { const a = [...document.querySelectorAll('.gx-arrow')]; (which === 'next' ? a[a.length - 1] : a[0]).click() }, which)
const run = async (which, presses, gap) => {
  const before = await info()
  await p.evaluate(() => { window.__xs.length = 0 })
  for (let k = 0; k < presses; k++) { await arrow(which); await sleep(gap) }
  await sleep(1200)
  const xs = await p.evaluate(() => window.__xs.slice())
  const after = await info()
  const sign = which === 'next' ? 1 : -1
  let back = 0, jump = 0
  for (let i = 1; i < xs.length; i++) { const d = (xs[i] - xs[i - 1]) * sign; back = Math.max(back, -d); jump = Math.max(jump, Math.abs(d)) }
  const want = which === 'next' ? Math.min(before.n - 1, before.i + presses) : Math.max(0, before.i - presses)
  console.log(`${which} ×${presses} (every ${gap} ms): tile ${before.i} → ${after.i} (${after.name}); the strip ${before.x.toFixed(0)} → ${after.x.toFixed(0)} px of ${after.max.toFixed(0)}, ${xs.length} frames; the most it went back ${back.toFixed(1)} px, its biggest step ${jump.toFixed(1)} px (a tile ${after.tile.toFixed(0)}); the car ${after.mid.toFixed(0)} px from the middle`)
  check(back <= 0.5, `${which} ×${presses}: it never went the other way (${back.toFixed(1)} px)`)
  check(jump < after.tile, `${which} ×${presses}: no jump (the biggest step a frame ${jump.toFixed(0)} px, a tile ${after.tile.toFixed(0)})`)
  check(after.i === want, `${which} ×${presses}: the car looked at the one asked for (tile ${after.i}, wanted ${want})`)
  const room = which === 'next' ? after.x < after.max - 0.5 : after.x > 0.5
  check(Math.abs(after.mid) < 2 || !room, `${which} ×${presses}: the car in the middle (${after.mid.toFixed(0)} px), unless the strip is at its end`)
  return xs
}
await run('next', N, 700)
await p.screenshot({ path: `${dir}/after_next.png` })
await run('prev', N, 700)
await run('next', N, 120)
await run('prev', N, 120)
await p.screenshot({ path: `${dir}/end.png` })
check(errs.length === 0, errs.length ? `errors: ${errs.slice(0, 3).join(' | ')}` : 'no page errors')
await b.close()
console.log(ok ? 'the carousel: all good' : 'the carousel: FAILED')
process.exit(ok ? 0 : 1)
