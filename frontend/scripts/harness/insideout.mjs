// insideout.mjs — NOTHING INSIDE OUT (2026-12-06 — the user: "it's actually a paper showing nothing inside"): every
// CLOSED piece of a model (its vertices merged at 1 mm, every edge shared) whose faces wind INWARD — its signed volume
// below zero. The game draws one side: from outside such a piece shows its far inner faces, an open box of paper.
// (assetkit.box built every right-handed box so, and every tube: places.glb had ~7 700, kit.glb 1 362.) A two-faced
// panel (a tent's: inside and out on one set of edges) closes with no volume and isn't counted.
//   node scripts/harness/insideout.mjs <a.glb> [b.glb …]   (each mesh read at its origin, as zfight.mjs --each)
//   DETAIL=<mesh name part>: each such piece — its triangles, area, volume, box
import { readGlb } from '../oth/zfight.mjs'
for (const file of process.argv.slice(2)) {
  const prims = await readGlb(file), by = {}
  for (const p of prims) {
    const key = new Map(), vid = new Int32Array(p.pos.length / 3)
    for (let i = 0; i < vid.length; i++) { const k = `${Math.round(p.pos[i * 3] * 1000)},${Math.round(p.pos[i * 3 + 1] * 1000)},${Math.round(p.pos[i * 3 + 2] * 1000)}`; let v = key.get(k); if (v === undefined) { v = key.size; key.set(k, v) } vid[i] = v }
    const par = new Int32Array(key.size).map((_, i) => i), find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a] } return a }
    const edges = new Map(), nt = p.idx.length / 3
    for (let t = 0; t < nt; t++) { const a = vid[p.idx[t * 3]], b = vid[p.idx[t * 3 + 1]], c = vid[p.idx[t * 3 + 2]]; par[find(a)] = find(b); par[find(b)] = find(c); for (const [u, w] of [[a, b], [b, c], [c, a]]) { const k = u < w ? u * 4194304 + w : w * 4194304 + u; edges.set(k, (edges.get(k) ?? 0) + 1) } }
    const pc = new Map()
    for (let t = 0; t < nt; t++) {
      const ia = p.idx[t * 3], ib = p.idx[t * 3 + 1], ic = p.idx[t * 3 + 2], a = vid[ia], b = vid[ib], c = vid[ic]
      const r = find(a); let s = pc.get(r); if (!s) pc.set(r, (s = { vol: 0, area: 0, open: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], tris: 0 }))
      const P = (i) => [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]], p0 = P(ia), p1 = P(ib), p2 = P(ic)
      s.vol += (p0[0] * (p1[1] * p2[2] - p1[2] * p2[1]) - p0[1] * (p1[0] * p2[2] - p1[2] * p2[0]) + p0[2] * (p1[0] * p2[1] - p1[1] * p2[0])) / 6
      const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]
      s.tris++; for (const q of [p0, p1, p2]) for (let j = 0; j < 3; j++) { s.lo[j] = Math.min(s.lo[j], q[j]); s.hi[j] = Math.max(s.hi[j], q[j]) }
      s.area += Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2
      for (const [u, w] of [[a, b], [b, c], [c, a]]) { const k = u < w ? u * 4194304 + w : w * 4194304 + u; if (edges.get(k) === 1) s.open++ }
    }
    const e = (by[p.node] ??= { n: 0, inv: 0, area: 0 })
    for (const s of pc.values()) { if (s.open) continue; e.n++; if (s.vol < -Math.max(1e-4, 0.001 * s.area)) { e.inv++; e.area += s.area; if (process.env.DETAIL && p.node.includes(process.env.DETAIL)) console.log(`   ${p.node}: ${s.tris} tris, ${s.area.toFixed(2)} m², vol ${s.vol.toFixed(4)} m³, from ${s.lo.map((x) => x.toFixed(2))} to ${s.hi.map((x) => x.toFixed(2))}`) } }
  }
  const rows = Object.entries(by).filter(([, e]) => e.inv).sort((a, b) => b[1].area - a[1].area)
  console.log(`${file}: ${rows.reduce((a, [, e]) => a + e.inv, 0)} closed pieces inside out, ${rows.reduce((a, [, e]) => a + e.area, 0).toFixed(1)} m²`)
  if (rows.length) process.exitCode = 1
  for (const [k, e] of rows.slice(0, 12)) console.log(`   ${k}: ${e.inv} of ${e.n} closed pieces, ${e.area.toFixed(1)} m²`)
}
