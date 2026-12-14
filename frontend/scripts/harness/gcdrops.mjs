// gcdrops.mjs — WHAT THE SLOW FRAMES WHILE DRIVING ARE (2026-12-14 — the user's session on /monitor: an RTX 4050 laptop
// at 144 Hz, 1 % low 36–59 fps in a third of its minutes, the main thread IDLE in those frames — the GPU's or the
// compositor's, not the game's code): the car driven at speed along the longest straight road near the start, vsync
// kept (as a player has it), and every frame's time put beside what the frame did on the GPU's side — the ground
// cache's texels baked (GroundCache.baked), the warm-up's queue (GFX.warm), how far the car moved.
//   node scripts/harness/gcdrops.mjs        env: PORT (5200) SECS (40) LIVE (1: the game's own clock and weather, as in play) HEADFUL (1: a real window) SOUND (1: its sound on) QS (more URL parameters — gcstep=…) CAR
import puppeteer from 'puppeteer-core'
const SECS = +(process.env.SECS || 40), CAR = process.env.CAR || 'offroader'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: CHROME, headless: process.env.HEADFUL ? false : 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', ...(process.env.SOUND ? [] : ['--mute-audio']), '--disable-background-timer-throttling', '--window-size=1920,1080'], defaultViewport: process.env.HEADFUL ? null : { width: 1920, height: 1080 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=ultra${process.env.LIVE ? '' : '&hour=12&time=0&weather=clear'}${process.env.SOUND ? '' : '&sound=0'}&save=0&tips=0&tour=0&solorace=0&car=${CAR}${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 600000, polling: 1000 }).catch(() => {})
const spot = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, P = o.car.pos
  let best = null
  for (const L of m.meta.trails.lines) for (let i = 0; i + 1 < L.length; i++) {
    const [x, z] = L[i]; if (Math.hypot(x - P.x, z - P.z) > 3000) continue
    let j = i + 1, run = 0
    const h0 = Math.atan2(L[i + 1][0] - x, L[i + 1][1] - z)
    while (j < L.length) { const h = Math.atan2(L[j][0] - L[j - 1][0], L[j][1] - L[j - 1][1]); let d = h - h0; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > 0.1 || Math.abs(m.height(L[j][0], L[j][1]) - m.height(x, z)) > 6) break; run = Math.hypot(L[j][0] - x, L[j][1] - z); j++ }
    if (!best || run > best.run) best = { x, z, run, dx: Math.sin(h0), dz: Math.cos(h0) }
  }
  return best
})
console.log(`  the straight: ${spot.run.toFixed(0)} m at (${spot.x.toFixed(0)}, ${spot.z.toFixed(0)})`)
// (driven along it: a lap there and back — the car carried, the game's own frame running; 22 m/s)
await p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, Math.atan2(-s.dx, -s.dz)) }, spot)
await sleep(4000)
const out = await p.evaluate(async (s, SECS) => {
  const o = window.__oth, gc = o.world.terrain.cache, W = window.__oth.gfxWarm ?? null
  const rows = []
  let last = performance.now(), d = 0, dir = 1
  const t0 = last
  await new Promise((res) => {
    const f = () => {
      const now = performance.now(), dt = now - last
      last = now
      // (the car carried along the straight at 22 m/s, there and back — the frame's own work as in play)
      d += dir * 22 * Math.min(dt, 50) / 1000
      if (d > s.run - 20) dir = -1; else if (d < 0) dir = 1
      o.car.placeAt(s.x + s.dx * d, s.z + s.dz * d, Math.atan2(-s.dx * dir, -s.dz * dir))
      o.car.physics.follow(s.x + s.dx * d, s.z + s.dz * d)
      rows.push([Math.round(dt * 10) / 10, gc ? gc.baked : -1, Math.round(d)])
      if (now - t0 < SECS * 1000) requestAnimationFrame(f); else res()
    }
    requestAnimationFrame(f)
  })
  return rows
}, spot, SECS)
const dts = out.map((r) => r[0]).sort((a, b) => a - b)
const med = dts[dts.length >> 1]
console.log(`  ${out.length} frames, median ${med} ms, p99 ${dts[Math.floor(dts.length * 0.99)]} ms, worst ${dts.at(-1)} ms`)
// (a slow frame: over 1.6 × the median; what the frame BEFORE it baked — its GPU work lands in the next present)
const slow = [], fine = []
for (let i = 2; i < out.length; i++) (out[i][0] > med * 1.6 ? slow : fine).push(Math.max(out[i - 1][1], out[i][1]))
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)
const big = (a) => a.filter((v) => v > 0).length / Math.max(1, a.length)
console.log(`  slow frames: ${slow.length} (${(100 * slow.length / out.length).toFixed(2)} %) — texels baked in them or the one before: avg ${avg(slow).toFixed(0)}, ${(100 * big(slow)).toFixed(0)} % baked something`)
console.log(`  the rest:    ${fine.length} — avg ${avg(fine).toFixed(0)}, ${(100 * big(fine)).toFixed(0)} % baked something`)
// by how much was baked: the share of frames slow
const bins = [[0, 0], [1, 20000], [20001, 100000], [100001, 400000], [400001, 1e12]]
for (const [lo, hi] of bins) {
  let n = 0, s = 0
  for (let i = 2; i < out.length; i++) { const v = Math.max(out[i - 1][1], out[i][1]); if (v >= lo && v <= hi) { n++; if (out[i][0] > med * 1.6) s++ } }
  console.log(`    baked ${String(lo).padStart(6)}–${hi > 1e11 ? '∞' : hi}: ${String(n).padStart(5)} frames, ${(100 * s / Math.max(1, n)).toFixed(1)} % slow`)
}
console.log(`  the slowest: ${out.map((r, i) => [r, i]).sort((a, b) => b[0][0] - a[0][0]).slice(0, 8).map(([r, i]) => `${r[0]} ms (baked ${out[i - 1]?.[1] ?? 0} / ${r[1]}, at ${r[2]} m)`).join(' · ')}`)
console.log(errs.length ? 'errors: ' + errs.slice(0, 3).join(' | ') : 'no errors')
await b.close()
