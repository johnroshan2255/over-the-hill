// ZFIGHTBUILT (2026-12-03, docs/ZFIGHT.md) — what's BUILT IN CODE (the Builder's geometries: the places, camps, yards,
// props — the wrecks and logging trucks —, bridges, claims, wonders, the wardens' kit, the shops) checked for pairs of
// faces in one plane, facing the same way, overlapping (scripts/oth/zfight.mjs), with coplanar.ts on and off
// (?coplanar=0). An instanced prop is checked once, in its own frame. Prints the area by place and the pass's cost.
//   node scripts/harness/zfightbuilt.mjs        env: PORT (5200), EPS (0.004 m), TOP (25), Q (more URL params)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, EPS = Number(process.env.EPS || 0.004), TOP = Number(process.env.TOP || 25)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 3600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const scan = async (q) => {
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`http://localhost:${PORT}/?save=0&sound=0&tour=0&tips=0&hour=12&release=0&lean=0${q}${process.env.Q ?? ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
  await new Promise((r) => setTimeout(r, 6000))
  const res = await p.evaluate(async (eps) => {
    const { zfights } = await import('/scripts/oth/zfight.mjs')
    const P = window.__oth.parts(), rows = [], seen = new Set()
    const places = window.__oth.map.meta.landmarks ?? []
    const near = (x, z) => { let best = null, d = 1e9; for (const l of places) { const e = Math.hypot(l.x - x, l.z - z); if (e < d) { d = e; best = l } } return best && d < 60 ? `${best.kind}${best.name ? ' ' + best.name : ''}` : 'out on its own' }
    const scene = window.__oth.scene, W = window.__oth.world
    const owners = new Map()
    for (const [k, v] of Object.entries(W)) { const g = v?.group ?? v?.mesh; if (g?.isObject3D) owners.set(g, k) }
    for (const [k, v] of Object.entries(window.__oth)) { try { const g = v?.group; if (g?.isObject3D && !owners.has(g)) owners.set(g, k) } catch {} }
    const ownerOf = (o) => { for (let q = o; q; q = q.parent) if (owners.has(q)) return owners.get(q); return '?' }
    scene.updateMatrixWorld(true)
    const meshes = []
    scene.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position && o.geometry.attributes.glow && !seen.has(o.geometry)) { seen.add(o.geometry); meshes.push(o) } })
    for (const o of meshes) {
      const g = o.geometry, A = g.attributes.position.array, n = g.index ? g.index.count / 3 : A.length / 9
      if (!A.length) continue
      { const e = o.matrixWorld.elements, sy = Math.hypot(e[4], e[5], e[6]), sx = Math.hypot(e[0], e[1], e[2]), sz = Math.hypot(e[8], e[9], e[10]); if (Math.min(sx, sy, sz) < 0.05) continue } // (a door rolled up: squashed, hidden)
      const inst = !!o.isInstancedMesh, e = inst ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : o.matrixWorld.elements, pos = new Float64Array(A.length)
      for (let i = 0; i < A.length; i += 3) { const x = A[i], y = A[i + 1], z = A[i + 2]; pos[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] }
      const idx = g.index ? g.index.array : Uint32Array.from({ length: A.length / 3 }, (_, i) => i)
      let z
      try { z = zfights([{ pos, idx }], eps, 2e-5) } catch (err) { g.computeBoundingBox?.(); rows.push({ where: `UNSCANNED ${o.name || o.parent?.name || '?'} (${n} tris, ${String(err.message).slice(0, 40)})`, cm2: 0, pairs: 0, at: [0, 0, 0], n }); continue }
      const by = new Map()
      for (const q of z) { const c = q.s.A, w = `${ownerOf(o)} · ` + (inst ? `instanced (${o.count} placed)` : near(c[0], c[2])); const r = by.get(w) ?? { cm2: 0, n: 0, at: c.map((v) => Math.round(v)) }; r.cm2 += q.area * 1e4; r.n++; by.set(w, r) }
      z.sort((a, b) => b.area - a.area)
      const sample = z.slice(0, 3).map((q) => `${(q.area * 1e4).toFixed(0)}cm² gap ${(q.gap * 1000).toFixed(1)}mm dot ${(q.s.n[0] * q.t.n[0] + q.s.n[1] * q.t.n[1] + q.s.n[2] * q.t.n[2]).toFixed(4)} n ${q.s.n.map((v) => v.toFixed(2))} at ${q.s.A.map((v) => v.toFixed(1))} tris ${q.s.area.toFixed(2)}/${q.t.area.toFixed(2)}m²`)
      for (const [w, r] of by) rows.push({ where: w, cm2: r.cm2, pairs: r.n, at: r.at, n, sample })
    }
    return { rows, cop: window.__oth.coplanar, meshes: meshes.length }
  }, EPS)
  await p.close()
  return { ...res, errs }
}
const show = (tag, r) => {
  const agg = new Map()
  for (const x of r.rows) { const a = agg.get(x.where) ?? { cm2: 0, pairs: 0, at: x.at, sample: x.sample }; a.cm2 += x.cm2; a.pairs += x.pairs; agg.set(x.where, a) }
  const list = [...agg].sort((a, b) => b[1].cm2 - a[1].cm2)
  console.log(`\n${tag}: ${(list.reduce((s, [, a]) => s + a.cm2, 0) / 1e4).toFixed(2)} m² in ${list.length} places (${r.meshes} meshes) — the pass: ${r.cop.ms.toFixed(0)} ms, ${r.cop.pairs} pairs, ${r.cop.faces} faces`)
  for (const [k, a] of list.slice(0, TOP)) { console.log(`  ${a.cm2.toFixed(0).padStart(7)} cm²  ${String(a.pairs).padStart(5)} pairs  ${k}  at ${a.at.join(',')}`); if (process.env.SAMPLE) for (const q of a.sample ?? []) console.log('             ' + q) }
  if (r.errs.length) console.log('  errors', r.errs)
}
if (process.env.BEFORE !== '0') show('?coplanar=0 (before)', await scan('&coplanar=0'))
show('coplanar.ts (now)', await scan(''))
await b.close()
