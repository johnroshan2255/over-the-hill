// (the look work, 2026-12-16) PROPOSED ROCK PLACES: the roads scanned for spots fit for a cliff wall, a gorge (walls
// both sides), a ledge (a wall above, a drop / water below) and a rocky clearing; spread out, kept off the places, the
// wetlands, water; drawn on a shaded map with numbers.   OUT=dir
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(`http://localhost:5200/?hour=15&weather=clear&sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&tier=low`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
const res = await p.evaluate(() => {
  const o = window.__oth, m = o.world.map, H = (x, z) => m.height(x, z)
  const places = o.world.places
  const lim = m.play - 120
  const wet = (x, z) => m.waterAt(x, z) !== null || m.drowned(x, z)
  const near = (x, z) => { let best = null, bd = 1e9; for (const l of places) { const d = Math.hypot(l.x - x, l.z - z); if (d < bd) { bd = d; best = l } } return { l: best, d: bd } }
  const slope = (x, z) => Math.hypot(H(x + 3, z) - H(x - 3, z), H(x, z + 3) - H(x, z - 3)) / 6
  const roads = [...m.meta.trails.lines.map((l) => ({ l, out: false })), ...(m.meta.outland?.trails?.lines ?? []).map((l) => ({ l, out: true }))]
  const cand = []
  for (const { l, out } of roads) for (let i = 2; i < l.length - 2; i += 2) {
    const [x, z] = l[i], [nx, nz] = l[i + 1]
    if (Math.abs(x) > lim || Math.abs(z) > lim || wet(x, z)) continue
    const hd = Math.atan2(-(nx - x), -(nz - z)), sx = Math.cos(hd), sz = -Math.sin(hd), y = H(x, z)
    const side = (s, d) => H(x + sx * d * s, z + sz * d * s) - y
    const wetSide = (s) => [10, 18, 26].some((d) => wet(x + sx * d * s, z + sz * d * s))
    const L = Math.max(side(-1, 9), side(-1, 15)), R = Math.max(side(1, 9), side(1, 15))
    const Ld = Math.min(side(-1, 12), side(-1, 20)), Rd = Math.min(side(1, 12), side(1, 20))
    const n = near(x, z)
    if (n.d < 160) continue
    let kind = null, score = 0
    if (L > 5 && R > 5) { kind = 'gorge'; score = Math.min(L, R) * 2 }
    else if ((L > 6 && (Rd < -5 || wetSide(1))) || (R > 6 && (Ld < -5 || wetSide(-1)))) { kind = 'ledge'; score = Math.max(L, R) + 6 }
    else if (L > 8 || R > 8) { kind = 'wall'; score = Math.max(L, R) }
    else {
      // a rocky clearing: flat ground 25 m round a point 22 m off the road, dry, few trees; rock ground within 80 m
      for (const s of [-1, 1]) {
        const cx = x + sx * 22 * s, cz = z + sz * 22 * s
        let flat = true
        for (let a = 0; a < 6.28 && flat; a += 0.8) for (const r of [10, 22]) { const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; if (wet(px, pz) || Math.abs(H(px, pz) - H(cx, cz)) > 2.2) flat = false }
        if (!flat) continue
        let rock = 0
        for (let a = 0; a < 6.28; a += 0.5) for (const r of [40, 70]) if (slope(cx + Math.cos(a) * r, cz + Math.sin(a) * r) > 0.55) rock++
        if (rock >= 6) { kind = 'clearing'; score = rock; break }
      }
    }
    if (kind) cand.push({ x, z, hd, kind, score, out, near: n.l?.name ?? '', nd: Math.round(n.d) })
  }
  // spread: ≥ 450 m apart, the best of each kind first; quotas
  const quota = { gorge: 4, ledge: 4, wall: 6, clearing: 5 }
  cand.sort((a, b) => b.score - a.score)
  const pick = []
  for (const k of ['gorge', 'ledge', 'wall', 'clearing']) {
    let n = 0
    for (const c of cand) { if (c.kind !== k || n >= quota[k]) continue; if (pick.every((q) => Math.hypot(q.x - c.x, q.z - c.z) > 450)) { pick.push(c); n++ } }
  }
  // the map: hillshade over ±play, water blue, roads tan, numbered pins
  const S = 1400, half = m.play, cv = document.createElement('canvas'); cv.width = cv.height = S
  const g = cv.getContext('2d'), img = g.createImageData(S, S), k = (2 * half) / S
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = -half + (i + 0.5) * k, z = -half + (j + 0.5) * k
    const h = H(x, z), dx = H(x + k, z) - h, dz = H(x, z + k) - h
    const sh = Math.max(0, Math.min(1, 0.62 + (-dx * 0.7 - dz * 0.7) / k * 0.5))
    let r = 150 + 60 * sh, gg = 160 + 50 * sh, bb = 120 + 30 * sh
    const st = Math.hypot(dx, dz) / k; if (st > 0.6) { r = gg = bb = 110 + 90 * sh }
    if (m.waterAt(x, z) !== null) { r = 70; gg = 120; bb = 170 }
    const q = (j * S + i) * 4; img.data[q] = r; img.data[q + 1] = gg; img.data[q + 2] = bb; img.data[q + 3] = 255
  }
  g.putImageData(img, 0, 0)
  const P = (x, z) => [(x + half) / k, (z + half) / k]
  g.strokeStyle = '#7a4a1e'; g.lineWidth = 1.6
  for (const { l } of roads) { g.beginPath(); l.forEach(([x, z], i) => { const [a, c] = P(x, z); i ? g.lineTo(a, c) : g.moveTo(a, c) }); g.stroke() }
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.setLineDash([6, 6]); const [b0] = P(-m.half, 0), [b1] = P(m.half, 0); g.strokeRect(b0, b0, b1 - b0, b1 - b0); g.setLineDash([])
  const COL = { gorge: '#d02020', ledge: '#2060d0', wall: '#e08000', clearing: '#10a040' }
  pick.forEach((c, i) => { const [a, cc] = P(c.x, c.z); g.fillStyle = COL[c.kind]; g.beginPath(); g.arc(a, cc, 13, 0, 6.29); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), a, cc + 1) })
  g.font = 'bold 22px sans-serif'; g.textAlign = 'left'; let ly = 30
  for (const [kk, c] of Object.entries(COL)) { g.fillStyle = c; g.fillRect(20, ly - 10, 20, 20); g.fillStyle = '#000'; g.fillText(kk, 48, ly + 1); ly += 30 }
  return { png: cv.toDataURL('image/png'), pick: pick.map((c, i) => ({ n: i + 1, kind: c.kind, x: Math.round(c.x), z: Math.round(c.z), hd: +c.hd.toFixed(2), where: c.out ? 'outland' : 'valley', near: c.near, nd: c.nd, score: +c.score.toFixed(1) })), counts: cand.reduce((a, c) => ((a[c.kind] = (a[c.kind] ?? 0) + 1), a), {}) }
})
fs.writeFileSync(`${OUT}/spots_map.png`, Buffer.from(res.png.split(',')[1], 'base64'))
fs.writeFileSync(`${OUT}/spots.json`, JSON.stringify(res.pick, null, 1))
console.log(JSON.stringify(res.counts)); for (const s of res.pick) console.log(JSON.stringify(s))
// each spot from the chase camera
for (const s of res.pick) {
  await p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.x, s.z); o.car.placeAt(s.x, s.z, s.hd) }, s)
  await wait(3000)
  await p.screenshot({ path: `${OUT}/spot_${String(s.n).padStart(2, '0')}.png` })
}
await b.close()
