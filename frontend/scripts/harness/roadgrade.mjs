// THE ROADS' GRADES AS THE GAME HAS THEM (2026-12-08 — the user: "make sure the roads are all drivable … if you find
// an existing one, fix that too"): wilds.py builds every outland road to 20 % at most (G_ROAD); trackdrive.mjs's car
// stalled on 22–33 % pitches. In the loaded game (after every load-time shaping — the knolls, the bumps, the banks,
// the joins, the beds): each outland road's line sampled every 2 m, its grade over 8 m (the car's length and a half);
// every stretch over LIMIT listed with its steepest grade, its length and where — and the ground's own grade there
// ±40 m beside the road (a pitch the land gave it vs. one a later shaping put in).
//   node scripts/harness/roadgrade.mjs   env: PORT (5200), LIMIT (0.22), Q (extra switches — e.g. knolls=0)
import puppeteer from 'puppeteer-core'
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${WIN ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 640, height: 360 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&time=0&sound=0&hud=0&tour=0&tips=0&save=0&freeze=1${process.env.Q ? '&' + process.env.Q : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
const r = await p.evaluate((LIMIT) => {
  const m = window.__oth.world.map, lines = m.meta.outland.trails.lines, out = []
  let total = 0, over = 0
  lines.forEach((L, li) => {
    const pts = []
    for (let k = 0; k + 1 < L.length; k++) {
      const [ax, az] = L[k], [bx, bz] = L[k + 1], l = Math.hypot(bx - ax, bz - az)
      for (let t = 0; t < l; t += 2) pts.push([ax + ((bx - ax) * t) / l, az + ((bz - az) * t) / l])
    }
    const y = pts.map(([x, z]) => m.height(x, z))
    let run = null
    for (let k = 4; k < pts.length; k++) {
      const g = Math.abs(y[k] - y[k - 4]) / 8
      total += 2
      if (g > LIMIT) {
        over += 2
        if (!run) run = { line: li, at: pts[k - 2], max: g, len: 2, k }
        else { run.len += 2; if (g > run.max) { run.max = g; run.at = pts[k - 2]; run.k = k } }
      } else if (run) { out.push(run); run = null }
    }
    if (run) out.push(run)
  })
  for (const s of out) {
    const [x, z] = s.at
    s.land = Math.hypot(m.height(x + 40, z) - m.height(x - 40, z), m.height(x, z + 40) - m.height(x, z - 40)) / 80
    s.at = s.at.map(Math.round); s.max = +s.max.toFixed(3); s.land = +s.land.toFixed(3)
    s.box = Math.max(Math.abs(x), Math.abs(z)) < m.half
    delete s.k
  }
  return { total, over, out }
}, Number(process.env.LIMIT || 0.22))
console.log(`the roads: ${(r.total / 1000).toFixed(1)} km; over ${process.env.LIMIT || 0.22}: ${r.over} m in ${r.out.length} stretches`)
for (const s of r.out.sort((a, b) => b.max - a.max)) console.log(`  road ${String(s.line).padEnd(3)} at ${s.at.join(',').padEnd(12)} ${(s.max * 100).toFixed(0)} % over ${s.len} m — the land beside ${(s.land * 100).toFixed(0)} %${s.box ? ' (in the box)' : ''}`)
await b.close()
