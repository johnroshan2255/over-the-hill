// watercheck.mjs [outDir] — WHERE THE WATER IS CUT OFF (2026-11-30, the user's screenshots: a stream that stops at a
// cliff, a fall with dry rock under it). In the loaded game (the ground as mapPrep left it — the beds carved):
//  - along every stream and the river, every 2 m: the ground above the water's surface (the ribbon under the land —
//    the water HIDDEN), and how long each such stretch runs;
//  - every fall: water at its lip (a ribbon within 6 m, at the lip's level) and at its foot (a ribbon, a pond or the
//    lake within 8 m, at the foot's level) — a sheet with no water above or below it is cut off;
//  - every stream's two ends: on the river, a pond, the lake, another stream or a fall — or nowhere (a dead end).
// Then a frame of each fall, from downstream looking back up at it (OUT/fall_N.jpg).
//   node scripts/harness/watercheck.mjs out   env: PORT (5200) SHOTS (1) QS
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] || 'watercheck'
fs.mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,600'], defaultViewport: { width: 960, height: 600 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=high&hour=13&time=0&weather=clear&save=0&sound=0&tour=0&tips=0&drive=0${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
const r = await p.evaluate(() => {
  const o = window.__oth, map = o.world.map, W = map.meta.water
  const lines = [{ id: 'river', ...W.river }, ...(W.streams ?? []).map((s, i) => ({ id: `stream ${i}`, ...s }))]
  const at = (L, i, t) => [L.x[i] + (L.x[i + 1] - L.x[i]) * t, L.z[i] + (L.z[i + 1] - L.z[i]) * t, L.y[i] + (L.y[i + 1] - L.y[i]) * t]
  // every 2 m along each: the ground over the surface
  const hidden = []
  for (const L of lines) {
    let run = null
    for (let i = 0; i + 1 < L.x.length; i++) {
      const seg = Math.hypot(L.x[i + 1] - L.x[i], L.z[i + 1] - L.z[i]), n = Math.max(1, Math.ceil(seg / 2))
      for (let k = 0; k < n; k++) {
        const [x, z, y] = at(L, i, k / n), g = map.height(x, z), over = g - y
        if (over > 0.25) { if (!run) run = { id: L.id, i, x: Math.round(x), z: Math.round(z), len: 0, max: 0 }; run.len += seg / n; run.max = Math.max(run.max, over) }
        else if (run) { if (run.len >= 4) hidden.push(run); run = null }
      }
    }
    if (run && run.len >= 4) hidden.push(run)
  }
  // is there water near (x, z) at about level y?
  const near = (x, z, y, r, skip) => {
    for (const L of lines) {
      if (L.id === skip) continue
      for (let i = 0; i + 1 < L.x.length; i++) {
        const ax = L.x[i], az = L.z[i], bx = L.x[i + 1], bz = L.z[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t
        if (Math.hypot(px - x, pz - z) <= r + (L.hw[i] ?? 2) && Math.abs(L.y[i] + (L.y[i + 1] - L.y[i]) * t - y) < 3) return L.id
      }
    }
    for (const P of [W.lake, ...(W.ponds ?? [])]) {
      const c = Math.cos(P.rot), s = Math.sin(P.rot), lx = (x - P.cx) * c + (z - P.cz) * s, lz = -(x - P.cx) * s + (z - P.cz) * c
      if ((lx / (P.rx + r)) ** 2 + (lz / (P.rz + r)) ** 2 <= 1 && Math.abs(P.level - y) < 3) return 'still water'
    }
    // (an outland lake — the falls' tarns, the Emerald Narrows under Skyfall: its water within r of here at about y)
    if (map.meta.outland?.lakes?.length) for (let k = 0; k < 16; k++) {
      const qx = x + Math.cos(k * 0.3927) * r, qz = z + Math.sin(k * 0.3927) * r, lv = map.lakeAt(qx, qz)
      if (lv !== null && Math.abs(lv - y) < 3) return map.meta.outland.lakes.find((q) => q.level === lv)?.name ?? 'an outland lake'
    }
    return null
  }
  const falls = (W.falls ?? []).map((f, i) => ({ i, x: Math.round(f.x), z: Math.round(f.z), drop: +(f.y - f.by).toFixed(1), top: near(f.x, f.z, f.y, 6), foot: near(f.bx, f.bz, f.by, 8), groundAtFoot: +(map.height(f.bx, f.bz) - f.by).toFixed(1) }))
  // each stream's ends
  const ends = []
  for (const L of lines.slice(1)) for (const k of [0, L.x.length - 1]) {
    const x = L.x[k], z = L.z[k], y = L.y[k]
    const w = near(x, z, y, 10, L.id) ?? ((W.falls ?? []).some((f) => Math.hypot(f.x - x, f.z - z) < 12 || Math.hypot(f.bx - x, f.bz - z) < 12) ? 'a fall' : null)
    if (!w) ends.push({ id: L.id, end: k === 0 ? 'mouth' : 'source', x: Math.round(x), z: Math.round(z), y: +y.toFixed(1) })
  }
  // THE RIBBONS AS DRAWN (Water.ts — after its own trims, smoothing and the still water's levels): each vertex pair's
  // middle against the ground — a run of pairs under it is water not drawn
  const drawn = []
  o.world.water.group.traverse((m) => {
    if (!m.material?.defines || !('RAPIDS' in m.material.defines)) return
    const P = m.geometry.attributes.position.array, I = m.geometry.index.array
    // (the pairs that make quads: from the index, each quad's first pair)
    const pairs = new Set()
    for (let q = 0; q < I.length; q += 6) pairs.add(Math.min(I[q], I[q + 1], I[q + 2]) & ~1)
    let run = null
    for (const k of [...pairs].sort((a, c) => a - c)) {
      const mx = (P[3 * k] + P[3 * k + 3]) / 2, mz = (P[3 * k + 2] + P[3 * k + 5]) / 2, my = (P[3 * k + 1] + P[3 * k + 4]) / 2
      const under = map.height(mx, mz) - my
      if (under > 0.2) { if (!run) run = { x: Math.round(mx), z: Math.round(mz), n: 0, max: 0 }; run.n++; run.max = Math.max(run.max, under) }
      else if (run) { if (run.n >= 3) drawn.push(run); run = null }
    }
    if (run && run.n >= 3) drawn.push(run)
  })
  return { hidden, drawn, falls, ends, nStreams: lines.length - 1 }
})
console.log(`${r.nStreams} streams + the river`)
console.log(`\nWATER HIDDEN UNDER THE GROUND (≥ 4 m running): ${r.hidden.length}`)
for (const h of r.hidden.sort((a, c) => c.len - a.len)) console.log(`  ${h.id.padEnd(10)} at ${h.x},${h.z} (pt ${h.i}): ${h.len.toFixed(0)} m, the ground up to ${h.max.toFixed(1)} m over it`)
console.log(`\nRIBBONS AS DRAWN, UNDER THE GROUND (≥ 3 samples, ~12 m): ${r.drawn.length}`)
for (const d of r.drawn.sort((a, c) => c.n - a.n)) console.log(`  at ${d.x},${d.z}: ${d.n} samples, up to ${d.max.toFixed(1)} m under`)
console.log(`\nFALLS (${r.falls.length}): water at the top / at the foot`)
for (const f of r.falls) console.log(`  fall ${String(f.i).padStart(2)} at ${f.x},${f.z} drop ${f.drop} m: top ${f.top ?? 'NONE'} · foot ${f.foot ?? 'NONE'}${f.groundAtFoot > 0.3 ? ` · the ground ${f.groundAtFoot} m over the foot's water` : ''}`)
console.log(`\nSTREAM ENDS ON NO WATER: ${r.ends.length}`)
for (const e of r.ends) console.log(`  ${e.id.padEnd(10)} ${e.end.padEnd(6)} at ${e.x},${e.z} (${e.y} m)`)
fs.writeFileSync(`${out}/water.json`, JSON.stringify(r, null, 1))
if (process.env.SHOTS !== '0') {
  const F = await p.evaluate(() => window.__oth.world.map.meta.water.falls ?? [])
  for (const [i, f] of F.entries()) {
    const dx = f.bx - f.x, dz = f.bz - f.z, l = Math.hypot(dx, dz) || 1, mx = (f.x + f.bx) / 2, mz = (f.z + f.bz) / 2
    // (from downstream, 22 + the drop m out along the way the water goes, looking back up at it — as a player comes to it)
    const D = 22 + (f.y - f.by), cx = f.bx + (dx / l) * D, cz = f.bz + (dz / l) * D
    await p.evaluate((cx, cz, mx, mz, y) => { const o = window.__oth, h = o.world.map.height(cx, cz); o.view(cx, cz, Math.max(12, y + 8 - h), Math.atan2(-(mx - cx), -(mz - cz)), Math.atan2(y - 2 - Math.max(12 + h, y + 8), 40)) }, cx, cz, mx, mz, (f.y + f.by) / 2)
    await sleep(1500)
    await p.screenshot({ path: `${out}/fall_${String(i).padStart(2, '0')}.jpg`, quality: 70 })
  }
}
await b.close()
