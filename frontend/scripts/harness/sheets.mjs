// sheets.mjs — THE PAPER PIECES (2026-12-06, docs/ZFIGHT.md's sibling — the user: "rock pillars and buildings — it's
// actually a paper showing nothing inside; make sure it looks real"): every mesh the game draws as a THING (not the
// ground, grass, trees, water, sky, the car or the people) split into its CONNECTED PIECES (vertices merged within
// 1 mm), and each piece judged: CLOSED (every edge shared by two faces — a solid), or OPEN — then how thick it is (the
// thinnest of its box's three axes, in the piece's own best frame: the two largest spreads and what's left). A piece
// open and under 3 cm thick with 0.25 m² or more is a SHEET: a wall of no thickness, a roof one face deep, a curled
// panel — paper from its edge and from behind (one-sided: nothing at all). Listed by area, with the place they stand by.
// And INSIDE OUT: a CLOSED piece whose faces wind inward (its signed volume below zero, the mesh's mirroring counted) —
// one side drawn, from outside you see its far inner faces: an open box of paper (places.py's boxes, 2026-12-06).
//   node scripts/harness/sheets.mjs       env PORT (4174), TOP (40), AREA (m², 0.25), THICK (m, 0.03), Q
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 4174, TOP = Number(process.env.TOP || 40), AREA = Number(process.env.AREA || 0.25), THICK = Number(process.env.THICK || 0.03)
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 3600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(), errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${PORT}/?save=0&sound=0&tour=0&tips=0&hour=12&release=0&lean=0${process.env.Q ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.outlandPlaced, { timeout: 600000, polling: 500 })
await new Promise((r) => setTimeout(r, 4000))
const res0 = await p.evaluate((AREA, THICK) => {
  const o = window.__oth, W = o.world, places = o.map.meta.landmarks ?? []
  const near = (x, z) => { let best = null, d = 1e9; for (const l of places) { const e = Math.hypot(l.x - x, l.z - z); if (e < d) { d = e; best = l } } return best && d < 80 ? `${best.kind} ${best.name ?? ''} (${Math.round(d)} m)` : 'on its own' }
  const owners = new Map()
  for (const [k, v] of Object.entries(W)) { const g = v?.group ?? v?.mesh; if (g?.isObject3D) owners.set(g, k) }
  for (const [k, v] of Object.entries(o)) { try { const g = v?.group; if (g?.isObject3D && !owners.has(g)) owners.set(g, k) } catch {} }
  const ownerOf = (x) => { for (let q = x; q; q = q.parent) if (owners.has(q)) return owners.get(q); return '?' }
  const SKIP = /^(terrain|grass|trees|bushes|water|sky|clouds|birds|rain|dust|mist|flowers|clutter|far|horizon|car|hero|companion|remotes|tracks|glow|falls|winch|arsenal|edge)$/i
  const sc = o.scene; sc.updateMatrixWorld(true)
  const out = [], seen = new Set(), inout = []
  sc.traverse((m) => {
    if (!m.isMesh || !m.geometry?.attributes?.position || seen.has(m.geometry)) return
    // (FOLIAGE: leaf cards — the World Tree's crown, in `wonders` — are two-sided sheets by design, as the trees' this skips by owner)
    if (m.material?.uniforms?.uLeafTex) return
    const own = ownerOf(m)
    if (SKIP.test(own)) return
    seen.add(m.geometry)
    const g = m.geometry, A = g.attributes.position.array
    if (!A.length || g.attributes.position.itemSize !== 3) return
    const idx = g.index ? g.index.array : null, nt = idx ? idx.length / 3 : A.length / 9
    if (nt > 300000) return
    const V = (t, c) => (idx ? idx[t * 3 + c] : t * 3 + c)
    const key = new Map(), vid = new Int32Array(A.length / 3)
    for (let i = 0; i < vid.length; i++) { const k = `${Math.round(A[i * 3] * 1000)},${Math.round(A[i * 3 + 1] * 1000)},${Math.round(A[i * 3 + 2] * 1000)}`; let v = key.get(k); if (v === undefined) { v = key.size; key.set(k, v) } vid[i] = v }
    const par = new Int32Array(key.size).map((_, i) => i), find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a] } return a }
    const edges = new Map()
    for (let t = 0; t < nt; t++) {
      const a = vid[V(t, 0)], bb = vid[V(t, 1)], c = vid[V(t, 2)]
      if (a === bb || bb === c || a === c) continue
      par[find(a)] = find(bb); par[find(bb)] = find(c)
      for (const [u, w] of [[a, bb], [bb, c], [c, a]]) { const k = u < w ? u * 4194304 + w : w * 4194304 + u; edges.set(k, (edges.get(k) ?? 0) + 1) }
    }
    // the pieces: their triangles, area, open edges, extent along their own axes
    const pc = new Map()
    const P = (q) => [A[q * 3], A[q * 3 + 1], A[q * 3 + 2]]
    for (let t = 0; t < nt; t++) {
      const a = vid[V(t, 0)], bb = vid[V(t, 1)], c = vid[V(t, 2)]
      if (a === bb || bb === c || a === c) continue
      const r = find(a)
      let s = pc.get(r); if (!s) pc.set(r, (s = { tris: [], area: 0, open: 0, vol: 0, cx: 0, cy: 0, cz: 0, n: 0, nx: 0, ny: 0, nz: 0 }))
      const p0 = P(V(t, 0)), p1 = P(V(t, 1)), p2 = P(V(t, 2))
      const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], ar = Math.hypot(...cr) / 2
      s.vol += (p0[0] * (p1[1] * p2[2] - p1[2] * p2[1]) - p0[1] * (p1[0] * p2[2] - p1[2] * p2[0]) + p0[2] * (p1[0] * p2[1] - p1[1] * p2[0])) / 6
      s.area += ar; s.tris.push(t); s.nx += Math.abs(cr[0]); s.ny += Math.abs(cr[1]); s.nz += Math.abs(cr[2])
      for (const q of [p0, p1, p2]) { s.cx += q[0]; s.cy += q[1]; s.cz += q[2]; s.n++ }
      for (const [u, w] of [[a, bb], [bb, c], [c, a]]) { const k = u < w ? u * 4194304 + w : w * 4194304 + u; if (edges.get(k) === 1) s.open++ }
    }
    const Mw = m.matrixWorld.elements
    const copies = m.isInstancedMesh ? m.count : 1
    const det = Mw[0] * (Mw[5] * Mw[10] - Mw[6] * Mw[9]) - Mw[4] * (Mw[1] * Mw[10] - Mw[2] * Mw[9]) + Mw[8] * (Mw[1] * Mw[6] - Mw[2] * Mw[5])
    for (const s of pc.values()) {
      if (!s.open && s.vol * Math.sign(det || 1) < -Math.max(1e-4, 0.001 * s.area) /* (a two-faced panel — a tent's, inside and out on one set of edges — closes with no volume: not inside out) */ && m.material?.side !== 2) {
        const cx = s.cx / s.n, cy = s.cy / s.n, cz = s.cz / s.n
        const wx = Mw[0] * cx + Mw[4] * cy + Mw[8] * cz + Mw[12], wz = Mw[2] * cx + Mw[6] * cy + Mw[10] * cz + Mw[14]
        let lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const t of s.tris)for(let c=0;c<3;c++){const q=P(V(t,c));for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],q[i]);hi[i]=Math.max(hi[i],q[i])}}
        const CA=g.attributes.color?.array, col=[0,0,0]; if (CA) { for (const t of s.tris) for (let c=0;c<3;c++){const q=V(t,c);for(let i=0;i<3;i++)col[i]+=CA[q*3+i]/(s.tris.length*3)} }
        inout.push({ col: col.map((v)=>+v.toFixed(2)), c: [cx,cy,cz].map((v)=>+v.toFixed(1)), vol: +s.vol.toFixed(4), size: hi.map((v,i)=>+(v-lo[i]).toFixed(2)), tris: s.tris.length, mesh: m.name || m.parent?.name || "", own, area: s.area * copies, n: copies, where: m.isInstancedMesh ? `instanced ×${copies}` : near(wx, wz), at: [wx, wz].map(Math.round) })
      }
      if (!s.open || s.area < AREA) continue
      const cx = s.cx / s.n, cy = s.cy / s.n, cz = s.cz / s.n
      // (its thickness: the spread along the axis it varies least — the covariance's smallest eigenvector, by power
      //  iteration on (trace·I − C))
      const C = [0, 0, 0, 0, 0, 0, 0, 0, 0]
      for (const t of s.tris) for (let c = 0; c < 3; c++) { const q = P(V(t, c)); const d = [q[0] - cx, q[1] - cy, q[2] - cz]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += d[i] * d[j] }
      const tr = C[0] + C[4] + C[8], Mx = C.map((v, i) => (i % 4 === 0 ? tr - v : -v))
      let ax = [0.3, 0.5, 0.8]
      for (let it = 0; it < 40; it++) { const nx = [Mx[0] * ax[0] + Mx[1] * ax[1] + Mx[2] * ax[2], Mx[3] * ax[0] + Mx[4] * ax[1] + Mx[5] * ax[2], Mx[6] * ax[0] + Mx[7] * ax[1] + Mx[8] * ax[2]]; const l = Math.hypot(...nx) || 1; ax = nx.map((v) => v / l) }
      let lo = 1e9, hi = -1e9
      for (const t of s.tris) for (let c = 0; c < 3; c++) { const q = P(V(t, c)); const d = (q[0] - cx) * ax[0] + (q[1] - cy) * ax[1] + (q[2] - cz) * ax[2]; lo = Math.min(lo, d); hi = Math.max(hi, d) }
      const thick = hi - lo
      // (a curled sheet's thinnest axis is its curl's depth: the faces' normals tell — a sheet's faces face one way
      //  and its opposite are missing; a solid's face both ways. Its "one-wayness": |Σ n| / Σ |n| along its main axis)
      if (thick > THICK && s.open < 3) continue
      const wx = Mw[0] * cx + Mw[4] * cy + Mw[8] * cz + Mw[12], wy = Mw[1] * cx + Mw[5] * cy + Mw[9] * cz + Mw[13], wz = Mw[2] * cx + Mw[6] * cy + Mw[10] * cz + Mw[14]
      out.push({ own, name: m.name || m.parent?.name || '', area: +s.area.toFixed(2), thick: +thick.toFixed(3), open: s.open, tris: s.tris.length, copies, side: m.material?.side === 2 ? 'double' : m.material?.side === 1 ? 'back' : 'front', at: [wx, wy, wz].map(Math.round), where: m.isInstancedMesh ? `instanced ×${copies}` : near(wx, wz) })
    }
  })
  return { out, inout }
}, AREA, THICK)
const { inout } = res0
const res = res0.out
const sheets = res.filter((r) => r.thick <= THICK)
const by = {}
for (const r of sheets) { const k = `${r.own} · ${r.where.replace(/ \(\d+ m\)/, '')}`; const e = (by[k] ??= { area: 0, n: 0, at: r.at }); e.area += r.area * r.copies; e.n += r.copies }
console.log(`SHEETS (open, ≤ ${THICK * 100} cm thick, ≥ ${AREA} m²): ${sheets.length} pieces, ${Math.round(sheets.reduce((a, r) => a + r.area * r.copies, 0))} m²`)
for (const [k, v] of Object.entries(by).sort((a, b) => b[1].area - a[1].area).slice(0, TOP)) console.log(`  ${String(Math.round(v.area)).padStart(6)} m² in ${v.n} pieces — ${k} at ${v.at.join(',')}`)
const thickOpen = res.filter((r) => r.thick > THICK).sort((a, b) => b.area - a.area)
console.log(`open but thick (curled or a box missing faces): ${thickOpen.length}; the largest:`)
for (const r of thickOpen.slice(0, 12)) console.log(`  ${r.area} m², ${r.thick} m, ${r.open} open edges, ${r.tris} tris, ${r.side} — ${r.own} · ${r.where} at ${r.at.join(',')}`)
{
  const by = {}
  for (const r of inout) { const k = `${r.own} · ${r.where.replace(/ (d+ m)/, '')}`; const e = (by[k] ??= { area: 0, n: 0, at: r.at }); e.area += r.area; e.n += r.n }
  console.log(`INSIDE OUT (closed, wound inward, one-sided): ${inout.reduce((a, r) => a + r.n, 0)} pieces, ${Math.round(inout.reduce((a, r) => a + r.area, 0))} m²`)
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].area - a[1].area).slice(0, TOP)) console.log(`  ${String(Math.round(v.area)).padStart(6)} m² in ${v.n} pieces — ${k} at ${v.at.join(',')}`)
}
if (process.env.DETAIL) for (const r of inout.filter((r) => r.where.includes(process.env.DETAIL))) console.log(`   ${r.area.toFixed(1)} m², vol ${r.vol} m³, ${r.tris} tris, size ${r.size.join(" × ")} m, col ${r.col} local ${r.c} — ${r.where}`)
if (errs.length) console.log('errors:', errs.join(' | ').slice(0, 300))
await b.close()
