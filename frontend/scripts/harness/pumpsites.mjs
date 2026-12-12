// pumpsites.mjs — THE PETROL STATIONS' SITES (2026-12-12, docs/PLAN_fuel_chute.md §5.3): beside the valley's tracks and
// the outland's roads, flat (±0.5 m over 9 m round), dry, off rock, ≥ 90 m from every place, ≥ 1.4 km from the repair
// shops (their own pumps) and from each other — the farthest-apart picked, N of them. Prints them for pumpDefs.ts.
//   node scripts/harness/pumpsites.mjs [N=6]    env PORT (5200)
import puppeteer from 'puppeteer-core'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const N = Number(process.argv[2] || 6)
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--window-size=640,360', '--mute-audio'], defaultViewport: { width: 640, height: 360 } })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=low&save=0&sound=0&tips=0&tour=0&intro=0&events=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth && window.__oth.ready, { timeout: 180000, polling: 500 })
const out = await p.evaluate((N) => {
  const w = window.__oth.world, m = w.map, meta = m.meta
  const lines = [...(meta.trails?.lines ?? []), ...(meta.outland?.trails?.lines ?? [])]
  const places = w.places, shops = places.filter((l) => l.kind === 'shop')
  const mk = [0, 0, 0, 0], lim = m.play - 600
  const cands = [], why = { way: 0, flat: 0, mask: 0, place: 0, shop: 0, lim: 0, all: 0 }
  for (const L of lines) for (let i = 1; i < L.length; i++) {
    const [ax, az] = L[i - 1], [bx, bz] = L[i], len = Math.hypot(bx - ax, bz - az)
    if (len < 1) continue
    const tx = (bx - ax) / len, tz = (bz - az) / len
    for (let s = 0; s < len; s += 30) for (const side of [-1, 1]) {
      const cx = ax + tx * s, cz = az + tz * s
      // (the station's middle ~13 m off the way's middle: its apron reaches the way)
      const x = cx - tz * side * 13, z = cz + tx * side * 13
      why.all++
      if (Math.abs(x) > lim || Math.abs(z) > lim) { why.lim++; continue }
      // (trailDist is read off a grid that ends at 8 m: past it, beside the track)
      if (m.trailDist(x, z) < 7.9 || m.roadEdge(x, z) < 5 || m.pathEdge(x, z) < 4) { why.way++; continue }
      const h0 = m.height(x, z)
      let flat = true
      for (let k = 0; k < 12 && flat; k++) { const a = k * Math.PI / 6; if (Math.abs(m.height(x + Math.cos(a) * 9, z + Math.sin(a) * 9) - h0) > 0.5) flat = false }
      if (!flat) { why.flat++; continue }
      m.maskAt(x, z, mk)
      if (mk[0] > 0.2 || mk[2] > 0.05 || m.waterAt(x, z) !== null) { why.mask++; continue }
      if (places.some((l) => Math.hypot(l.x - x, l.z - z) < 90)) { why.place++; continue }
      if (shops.some((l) => Math.hypot(l.x - x, l.z - z) < 1400)) { why.shop++; continue }
      // (facing the way: its front (+z of its own frame) toward the way's middle)
      cands.push({ x: Math.round(x), z: Math.round(z), rot: +Math.atan2(cx - x, cz - z).toFixed(3), h: +h0.toFixed(1) })
    }
  }
  // (the airstrips' yards too — their own circle: the plane's petrol)
  for (const a of (window.__oth.world.airstrips?.list ?? [])) for (let i = cands.length - 1; i >= 0; i--) if (Math.hypot(a.x - cands[i].x, a.z - cands[i].z) < 400) cands.splice(i, 1)
  // the farthest-apart: each next the candidate farthest from the shops and those taken
  const taken = [], far = (c) => Math.min(...shops.map((l) => Math.hypot(l.x - c.x, l.z - c.z)), ...taken.map((t) => Math.hypot(t.x - c.x, t.z - c.z)))
  for (let k = 0; k < N && cands.length; k++) { let best = null, bd = -1; for (const c of cands) { const d = far(c); if (d > bd) { bd = d; best = c } } if (bd < 1400) break; taken.push({ ...best, apart: Math.round(bd) }) }
  return { n: cands.length, taken, play: m.play, why, lines: lines.length, shops: shops.length }
}, N)
console.log(`${out.n} candidates (play ±${out.play})`, out.why, out.lines, 'lines', out.shops, 'shops')
for (const t of out.taken) console.log(JSON.stringify(t))
await b.close()
