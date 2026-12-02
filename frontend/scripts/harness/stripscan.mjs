// stripscan.mjs — WHERE AN AIRSTRIP FITS (docs/AIRSTRIPS.md): in the loaded game, the best site in each far corner of the
// outland, every check in: grade, earthwork, cross-slope, 1:15 approaches, no water / road / place / ruin in the
// strip or 150 m past its ends (the outland's lakes too, where the ground is under their level), a 1:12 approach over 800 m
// at one end at least (one clear end: a one-way strip), a road within 300 m.   node scripts/harness/stripscan.mjs  env: PORT (5200)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 3600000, args: ['--use-angle=metal', '--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:${PORT}/?play=1&tier=low&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.outlandPlaced, { timeout: 600000, polling: 500 })
const res = await p.evaluate(() => {
  const w = window.__oth.world, m = w.map, meta = m.meta, L = 520, W = 30, G = 16, half = m.play, N = Math.ceil((2 * half) / G)
  // the roads' distance on a 16 m grid (stamped per segment, ≤ 300 m)
  const rd = new Float32Array(N * N).fill(1e9)
  for (const R of [...meta.trails.lines, ...(meta.outland.trails?.lines ?? [])]) for (let i = 0; i + 1 < R.length; i++) {
    const [ax, az] = R[i], [bx, bz] = R[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1
    const x0 = Math.min(ax, bx) - 300, x1 = Math.max(ax, bx) + 300, z0 = Math.min(az, bz) - 300, z1 = Math.max(az, bz) + 300
    for (let gj = Math.max(0, Math.floor((z0 + half) / G)); gj <= Math.min(N - 1, Math.ceil((z1 + half) / G)); gj++) for (let gi = Math.max(0, Math.floor((x0 + half) / G)); gi <= Math.min(N - 1, Math.ceil((x1 + half) / G)); gi++) {
      const x = gi * G - half, z = gj * G - half, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t), k = gj * N + gi
      if (d < rd[k]) rd[k] = d
    }
  }
  const road = (x, z) => { const i = Math.round((x + half) / G), j = Math.round((z + half) / G); return i < 0 || j < 0 || i >= N || j >= N ? 1e9 : rd[j * N + i] }
  const things = w.places.map((l) => [l.x, l.z, (l.r ?? 10) + 10])
  const OL = meta.outland.lakes ?? []
  const capD = (x, z, l) => { if (l.x1 === undefined) return Math.hypot(x - l.x, z - l.z); const dx = l.x1 - l.x, dz = l.z1 - l.z, t = Math.max(0, Math.min(1, ((x - l.x) * dx + (z - l.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - l.x - dx * t, z - l.z - dz * t) }
  const wetAt = (x, z) => m.waterLevel(x, z) !== null || OL.some((l) => capD(x, z, l) < l.r + 25 && m.height(x, z) < l.level + 3)
  const region = (x, z) => x > 3300 && Math.abs(z) < 3300 ? 'E' : z > 3300 ? 'N' : x < -3300 && z > -1500 ? 'W' : z < -2300 && x < 1000 ? 'S' : null
  const best = {}
  for (let cx = -half + 700; cx <= half - 700; cx += 80) for (let cz = -half + 700; cz <= half - 700; cz += 80) {
    const reg = region(cx, cz)
    if (!reg || (Math.abs(cx) < m.half + 600 && Math.abs(cz) < m.half + 600)) continue
    for (let a = 0; a < 180; a += 15) {
      const r = (a * Math.PI) / 180, ux = Math.sin(r), uz = Math.cos(r), vx = uz, vz = -ux
      const hs = []; let bad = false, cross = 0
      for (let s = -L / 2; s <= L / 2 && !bad; s += 16) {
        const x = cx + ux * s, z = cz + uz * s, h = m.height(x, z)
        hs.push([s, h])
        for (const o of [-W / 2 - 8, 0, W / 2 + 8]) { const px = x + vx * o, pz = z + vz * o; if (wetAt(px, pz) || road(px, pz) < 14) { bad = true; break } }
        cross = Math.max(cross, Math.abs(m.height(x - vx * W / 2, z - vz * W / 2) - h), Math.abs(m.height(x + vx * W / 2, z + vz * W / 2) - h))
      }
      if (bad || cross > 7) continue
      const n = hs.length, sx = hs.reduce((q, [s]) => q + s, 0) / n, sh = hs.reduce((q, [, h]) => q + h, 0) / n
      const k = hs.reduce((q, [s, h]) => q + (s - sx) * (h - sh), 0) / hs.reduce((q, [s]) => q + (s - sx) ** 2, 0)
      const grade = Math.abs(k), work = Math.max(...hs.map(([s, h]) => Math.abs(h - (sh + k * (s - sx)))))
      if (grade > 0.04 || work > 12) continue
      // nothing standing in the strip or 200 m past either end (±60 m across)
      for (const [tx, tz, tr] of things) { const dx = tx - cx, dz = tz - cz, u = dx * ux + dz * uz, v = dx * vx + dz * vz; if (Math.abs(u) < L / 2 + 150 + tr && Math.abs(v) < 50 + tr) { bad = true; break } }
      if (bad) continue
      // the approaches: 1:15 for 1 km, and no water or road in the first 200 m past each end
      const ends = []
      for (const sg of [-1, 1]) {
        const ex = cx + ux * sg * L / 2, ez = cz + uz * sg * L / 2, eh = sh + k * (sg * L / 2 - sx)
        let ok = true
        for (let d = 25; d <= 800 && ok; d += 25) { const x = ex + ux * sg * d, z = ez + uz * sg * d; if (m.height(x, z) > eh + d / 12 + 4 || (d <= 150 && (wetAt(x, z) || road(x, z) < 12))) ok = false }
        ends.push(ok)
      }
      if (!ends[0] && !ends[1]) continue
      const oneWay = !(ends[0] && ends[1])
      // a road to drive there: within 150 m of its middle or an end
      const reach = Math.min(road(cx, cz), road(cx + ux * L / 2, cz + uz * L / 2), road(cx - ux * L / 2, cz - uz * L / 2))
      if (reach > 300) continue
      const score = work + grade * 100 * 1.5 + cross + reach / 60 + (oneWay ? 2 : 0)
      if (!best[reg] || score < best[reg].score) best[reg] = { reg, x: cx, z: cz, a, grade: +(grade * 100).toFixed(1), work: +work.toFixed(1), cross: +cross.toFixed(1), h: Math.round(sh), reach: Math.round(reach), oneWay, score: +score.toFixed(2) }
    }
  }
  return best
})
for (const k of Object.keys(res)) console.log(JSON.stringify(res[k]))
await b.close()
