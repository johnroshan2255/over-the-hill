// fallshots.mjs — EVERY WATERFALL IN THE GAME, SHOT (2026-12-17 — the user: "fix all the water falls in the game, not
// just the one you saw"): each fall of meta.water.falls from its side and from in front a little above, at noon, the
// car parked off it; one contact sheet out (fallshots/sheet.png, each frame numbered by the fall's index) and the frames.
// Also listed: the falls with no cliff under their lip (Falls.ts draws none), and each one's lip found.
//   node scripts/harness/fallshots.mjs   env: PORT (5200) ONLY (0,4,7 — those falls) QS (extra URL params)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = 'fallshots'
fs.mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio'] })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { try { await b.close() } catch {} process.exit(130) })
try {
  const p = await b.newPage()
  await p.setViewport({ width: 960, height: 540 })
  p.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=ultra&hour=12&time=0&weather=clear&world=valley&sound=0&save=0&intro=0&tour=0&tips=0&hud=0${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 240000, polling: 250 })
  const info = await p.evaluate(async () => {
    const { fallLip } = await import('/src/oth/Falls.ts')
    const m = window.__oth.map
    return (m.meta.water.falls ?? []).map((f, i) => ({ i, f, lip: !!fallLip(m, f) }))
  })
  console.log(`${info.length} falls; no cliff under the lip: ${info.filter((x) => !x.lip).map((x) => x.i).join(', ') || 'none'}`)
  const only = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null
  const shots = []
  for (const { i, f } of info) {
    if (only && !only.includes(i)) continue
    const dx = f.bx - f.x, dz = f.bz - f.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, nx = -uz, nz = ux
    const H = Math.max(2, f.y - f.by), R = 14 + H * 1.2
    await p.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), f.x + nx * (R + 25), f.z + nz * (R + 25))
    await sleep(6000)
    for (const [k, cam] of [['side', [f.x + nx * R + ux * 3, f.y + H * 0.4 + 3, f.z + nz * R + uz * 3]], ['front', [f.bx + ux * R * 0.9 + nx * R * 0.35, f.by + H * 0.7 + 4, f.bz + uz * R * 0.9 + nz * R * 0.35]]]) {
      await p.evaluate((cam, t) => window.__oth.camAt([...cam, ...t]), cam, [(f.x + f.bx) / 2, (f.y + f.by) / 2, (f.z + f.bz) / 2])
      await sleep(2500)
      const file = `${out}/fall${i}-${k}.png`
      await p.screenshot({ path: file })
      shots.push([i, k, file])
    }
  }
  await p.evaluate(() => window.__oth.camAt())
  // the contact sheet
  const q = await b.newPage()
  const cols = 4, w = 480, h = 270
  await q.setViewport({ width: cols * w, height: Math.ceil(shots.length / cols) * (h + 18) })
  const img = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64')
  await q.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(${cols},${w}px);font:12px sans-serif;color:#fc0">${shots.map(([i, k, f]) => `<div><div>fall ${i} · ${k}</div><img src="${img(f)}" width=${w} height=${h}></div>`).join('')}</body>`)
  await sleep(500)
  await q.screenshot({ path: `${out}/sheet.png`, fullPage: true })
  console.log(`${shots.length} frames → ${out}/sheet.png`)
} finally { await b.close() }
