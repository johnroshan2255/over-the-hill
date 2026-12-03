// Z-FIGHTING IN THE WORLD AS BUILT (2026-12-03, the user: "almost all houses' colour is vibrating … some random
// places"): every mesh in the scene (not the instanced trees / rocks / grass) checked by scripts/oth/zfight.mjs —
// pairs of its triangles in one plane (≤ EPS), facing the same way, overlapping, from different pieces. Prints the
// worst meshes by area. `?save=0`.   node scripts/harness/zfightscene.mjs     env: PORT (5200), EPS (0.002 m)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, EPS = Number(process.env.EPS || 0.002)
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 1800000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${PORT}/?save=0&sound=0&tour=0&tips=0&hour=12${process.env.Q ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 }).catch(() => { console.log('not ready', errs); process.exit(1) })
await new Promise((r) => setTimeout(r, 8000))
if (process.env.CARONLY) {
  await p.evaluate(() => { const dm = window.__oth.car.damage, M = dm.model, hx = M.half.x, hy = M.half.y, len = M.rear - M.front
    for (let i = 0; i < 3; i++) dm.hit(-M.half.x * 0.35, M.bottom, M.front + len * (0.3 + 0.05 * i), 0.05, 1, -0.1, 14)
    dm.hit(-hx * 0.8, hy * 0.5, M.front + 0.15, 0.35, 0, 0.93, 19); dm.hit(hx, hy * 0.6, 0.2, -1, 0, 0, 12)
    for (let k = 0; k < 6; k++) dm.hit(hx, hy * 0.4, -0.6 + k * 0.35, -0.97, 0, 0.2, 6)
    dm.hit(-hx * 0.7, hy * 0.7, M.front + 0.2, 0.3, -0.2, 0.93, 16); dm.hit(0, hy * 0.5, M.rear - 0.1, 0, 0, -1, 9); dm.hit(-hx, hy * 0.6, 0.1, 1, 0, 0, 12)
    for (let k = 0; k < 5; k++) dm.hit(0, hy, -0.8 + k * 0.4, 0, -1, 0, 10) })
  await new Promise((r) => setTimeout(r, 1500))
}
await p.evaluate((c) => { window.__caronly = c }, !!process.env.CARONLY)
const res = await p.evaluate(async (eps) => {
  const { zfights } = await import('/scripts/oth/zfight.mjs')
  const out = [], scene = window.__oth.scene
  const seen = new Set()
  const walk = (o, path) => {
    const name = o.name || o.constructor.name
    if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position) {
      const g = o.geometry
      if (!seen.has(g)) {
        seen.add(g)
        const pos = g.attributes.position.array, idx = g.index ? g.index.array : null, n = idx ? idx.length / 3 : pos.length / 9
        if (n > 20 && n < 400000 && (!window.__caronly || g.attributes.dmg)) out.push({ path: path + '/' + name, g, n, o })
      }
    }
    for (const c of o.children ?? []) walk(c, path + '/' + name)
  }
  walk(scene, '')
  const rows = []
  const t0 = performance.now()
  for (const m of out) {
    const g = m.g, P = g.attributes.position.array, I = g.index ? g.index.array : Uint32Array.from({ length: P.length / 3 }, (_, i) => i)
    const pos = Float64Array.from(P)
    // (pieces: the geometry's connected parts by shared vertex index — a box's 24 vertices share none with the next box's)
    const z = zfights([{ pos, idx: I }], eps, 2e-5)
    if (!z.length) continue
    if (window.__caronly) {
      const same = (s, t) => [s.A, s.B, s.C].every((P) => [t.A, t.B, t.C].some((Q) => Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]) < 1e-5))
      const ex = z.filter((q) => q.gap < 1e-6)
      const ident = ex.filter((q) => same(q.s, q.t))
      const col = g.attributes.color?.array, pm = g.attributes.paintMask?.array
      window.__exact = { exact: ex.length, identical: ident.length, area: ex.reduce((a, q) => a + q.area, 0), notIdent: ex.filter((q) => !same(q.s, q.t)).slice(0, 12).map((q) => ({ at: q.s.A.map((v) => +v.toFixed(2)), n: q.s.n.map((v) => +v.toFixed(2)), cm2: +(q.area * 1e4).toFixed(1) })) }
    }
    let area = 0; for (const q of z) area += q.area
    const c = z[0].s.A
    g.computeBoundingBox?.(); const bb = g.boundingBox, mat = m.o.material, wp = m.o.getWorldPosition ? m.o.getWorldPosition(new m.o.position.constructor()) : m.o.position
    const ud = (o) => o ? Object.keys(o.userData ?? {}).join(',') : ''
    const who = [mat?.name, mat?.type, Object.keys(mat?.defines ?? {}).slice(0, 6).join('+'), 'ud:' + ud(m.o) + '|' + ud(m.o.parent) + '|' + ud(m.o.parent?.parent), 'attrs:' + Object.keys(g.attributes).join(',')].join(' ')
    rows.push({ path: m.path.slice(-60), tris: m.n, pairs: z.length, area: +area.toFixed(3), at: c.map((v) => +v.toFixed(1)), who, size: bb ? [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map((v) => +v.toFixed(1)) : null, wp: [wp.x, wp.y, wp.z].map((v) => +v.toFixed(0)), dup: z.filter((q) => q.gap < 1e-6).length })
  }
  return { meshes: out.length, ms: Math.round(performance.now() - t0), rows: rows.sort((a, b) => b.area - a.area) }
}, EPS)
console.log(`${res.meshes} meshes checked in ${res.ms} ms; ${res.rows.length} with pairs`)
for (const r of res.rows.slice(0, 60)) console.log(`${String(r.area).padStart(8)} m²  ${String(r.pairs).padStart(6)} pairs (${r.dup} exact)  ${String(r.tris).padStart(7)} tris  at ${r.at} size ${r.size} world ${r.wp}
           ${r.who}`)
if (process.env.CARONLY) console.log(JSON.stringify(await p.evaluate(() => window.__exact), null, 0))
console.log('errors', errs.length, errs[0] ?? '')
await b.close()
