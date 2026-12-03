// Z-FIGHTING IN A MODEL (2026-12-03 — the user: "almost all houses' colour is vibrating, inside my car too"): every
// pair of triangles that lie in one plane (a few mm apart), face the same way and overlap — two surfaces the depth
// buffer can't tell apart, flickering as the camera moves. Across a model's meshes and within one.
//   node scripts/oth/zfight.mjs <file.glb> [eps m = 0.004] [--list] [--each]
// --each: each mesh (by its node's name, every material of it) on its own — a file that holds many things side by side at
// its origin (places.glb, kit.glb, gear.glb, debris.glb) is read as the game places them: each alone.
// Reads plain and Draco-compressed .glb (draco3d). Prints the pairs by mesh pair and material, with their area.

export async function readGlb(file) {
  const fs = await import('node:fs')
  const b = fs.readFileSync(file)
  const jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString())
  const bin = b.subarray(20 + jl + 8)
  const view = (ai) => {
    const a = j.accessors[ai], bv = j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType]
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride
    if (stride && stride !== n * T.BYTES_PER_ELEMENT) {
      const out = new T(a.count * n)
      for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = new T(bin.buffer.slice(bin.byteOffset + off + i * stride + k * T.BYTES_PER_ELEMENT, bin.byteOffset + off + i * stride + (k + 1) * T.BYTES_PER_ELEMENT))[0]
      return out
    }
    return new T(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + a.count * n * T.BYTES_PER_ELEMENT))
  }
  let draco = null
  const prims = []
  // node transforms (TRS or matrix), walked from the scene's roots
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o }
  const trs = (n) => {
    if (n.matrix) return n.matrix
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0]
    return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1]
  }
  const walk = async (ni, M) => {
    const n = j.nodes[ni], W = mul(M, trs(n))
    if (n.mesh !== undefined) {
      const mesh = j.meshes[n.mesh]
      for (const [pi, p] of mesh.primitives.entries()) {
        let pos, idx
        const dr = p.extensions?.KHR_draco_mesh_compression
        if (dr) {
          if (!draco) { const d3 = (await import('draco3d')).default; draco = await d3.createDecoderModule() }
          const bv = j.bufferViews[dr.bufferView], data = new Int8Array(bin.buffer.slice(bin.byteOffset + (bv.byteOffset || 0), bin.byteOffset + (bv.byteOffset || 0) + bv.byteLength))
          const dec = new draco.Decoder(), buf = new draco.DecoderBuffer(); buf.Init(data, data.length)
          const g = new draco.Mesh(); const st = dec.DecodeBufferToMesh(buf, g); if (!st.ok()) throw new Error('draco ' + st.error_msg())
          const att = dec.GetAttributeByUniqueId(g, dr.attributes.POSITION), nv = g.num_points(), arr = new draco.DracoFloat32Array()
          dec.GetAttributeFloatForAllPoints(g, att, arr); pos = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) pos[i] = arr.GetValue(i)
          const nf = g.num_faces(), fa = new draco.DracoInt32Array(); idx = new Uint32Array(nf * 3)
          for (let f = 0; f < nf; f++) { dec.GetFaceFromMesh(g, f, fa); idx[f * 3] = fa.GetValue(0); idx[f * 3 + 1] = fa.GetValue(1); idx[f * 3 + 2] = fa.GetValue(2) }
          draco.destroy(arr); draco.destroy(fa); draco.destroy(g); draco.destroy(buf); draco.destroy(dec)
        } else {
          pos = view(p.attributes.POSITION)
          idx = p.indices !== undefined ? view(p.indices) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i)
        }
        const wp = new Float64Array(pos.length)
        for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; wp[i] = W[0] * x + W[4] * y + W[8] * z + W[12]; wp[i + 1] = W[1] * x + W[5] * y + W[9] * z + W[13]; wp[i + 2] = W[2] * x + W[6] * y + W[10] * z + W[14] }
        prims.push({ node: n.name ?? `node${ni}`, mesh: mesh.name ?? `mesh${n.mesh}`, prim: pi, mat: p.material !== undefined ? j.materials[p.material]?.name ?? `mat${p.material}` : '-', pos: wp, idx })
      }
    }
    for (const c of n.children ?? []) await walk(c, W)
  }
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  for (const r of j.scenes[j.scene ?? 0].nodes) await walk(r, I)
  return prims
}

/** The triangles of `prims` that z-fight: pairs within eps of one plane, facing the same way, overlapping. */
export function zfights(prims, eps = 0.004, minArea = 2e-5) {
  const T = []
  for (const [pi, p] of prims.entries()) {
    const P = p.pos, X = p.idx
    for (let t = 0; t < X.length; t += 3) {
      const a = X[t] * 3, b = X[t + 1] * 3, c = X[t + 2] * 3
      const A = [P[a], P[a + 1], P[a + 2]], B = [P[b], P[b + 1], P[b + 2]], C = [P[c], P[c + 1], P[c + 2]]
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n)
      if (l < 1e-9) continue
      n[0] /= l; n[1] /= l; n[2] /= l
      T.push({ p: pi, A, B, C, n, d: n[0] * A[0] + n[1] * A[1] + n[2] * A[2], area: l / 2, lo: [Math.min(A[0], B[0], C[0]), Math.min(A[1], B[1], C[1]), Math.min(A[2], B[2], C[2])], hi: [Math.max(A[0], B[0], C[0]), Math.max(A[1], B[1], C[1]), Math.max(A[2], B[2], C[2])] })
    }
  }
  // a grid over the boxes (its cell at least a quarter of the largest triangle's span: a mesh of a few huge triangles —
  //  a ground sheet kilometres wide — would fill millions of cells)
  let big = 0
  for (const t of T) big = Math.max(big, t.hi[0] - t.lo[0], t.hi[1] - t.lo[1], t.hi[2] - t.lo[2])
  const cell = Math.max(0.5, big / 4), grid = new Map(), key = (x, y, z) => `${x},${y},${z}`
  T.forEach((t, i) => {
    for (let x = Math.floor(t.lo[0] / cell); x <= Math.floor(t.hi[0] / cell); x++) for (let y = Math.floor(t.lo[1] / cell); y <= Math.floor(t.hi[1] / cell); y++) for (let z = Math.floor(t.lo[2] / cell); z <= Math.floor(t.hi[2] / cell); z++) {
      const k = key(x, y, z); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i)
    }
  })
  const seen = new Set(), out = []
  // (overlap of two triangles in their shared plane: clip one by the other — Sutherland–Hodgman in 2D)
  const overlap = (s, t) => {
    const n = s.n, ax = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2
    const i0 = (ax + 1) % 3, i1 = (ax + 2) % 3, to2 = (P) => [P[i0], P[i1]]
    let poly = [to2(s.A), to2(s.B), to2(s.C)]
    const clip = [to2(t.A), to2(t.B), to2(t.C)]
    const sgn = Math.sign((clip[1][0] - clip[0][0]) * (clip[2][1] - clip[0][1]) - (clip[1][1] - clip[0][1]) * (clip[2][0] - clip[0][0]))
    for (let e = 0; e < 3 && poly.length; e++) {
      const p0 = clip[e], p1 = clip[(e + 1) % 3], inside = (q) => sgn * ((p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0])) > 1e-9
      const res = []
      for (let k = 0; k < poly.length; k++) {
        const c = poly[k], pr = poly[(k + poly.length - 1) % poly.length], ci = inside(c), pi = inside(pr)
        if (ci !== pi) { const dx = c[0] - pr[0], dy = c[1] - pr[1], ex = p1[0] - p0[0], ey = p1[1] - p0[1], den = dx * ey - dy * ex; if (Math.abs(den) > 1e-15) { const f = ((p0[0] - pr[0]) * ey - (p0[1] - pr[1]) * ex) / den; res.push([pr[0] + dx * f, pr[1] + dy * f]) } }
        if (ci) res.push(c)
      }
      poly = res
    }
    let a = 0
    for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1] }
    return Math.abs(a) / 2 / Math.max(1e-9, Math.abs(n[ax]))
  }
  for (const l of grid.values()) for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) {
    const i = l[x], k = l[y], s = T[i], t = T[k]
    if (s.n[0] * t.n[0] + s.n[1] * t.n[1] + s.n[2] * t.n[2] < 0.995) continue
    if (s.lo[0] > t.hi[0] + eps || t.lo[0] > s.hi[0] + eps || s.lo[1] > t.hi[1] + eps || t.lo[1] > s.hi[1] + eps || s.lo[2] > t.hi[2] + eps || t.lo[2] > s.hi[2] + eps) continue
    // (each corner of t within eps of s's plane)
    const dist = (P) => Math.abs(s.n[0] * P[0] + s.n[1] * P[1] + s.n[2] * P[2] - s.d)
    if (dist(t.A) > eps || dist(t.B) > eps || dist(t.C) > eps) continue
    const pk = i < k ? `${i}:${k}` : `${k}:${i}`
    if (seen.has(pk)) continue
    seen.add(pk)
    const a = overlap(s, t)
    if (a < minArea) continue
    out.push({ s, t, area: a, gap: Math.max(dist(t.A), dist(t.B), dist(t.C)) })
  }
  return out
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('zfight.mjs')) {
  const file = process.argv[2], eps = Number(process.argv[3]?.startsWith('--') ? 0.004 : process.argv[3] ?? 0.004)
  const prims = await readGlb(file)
  if (process.argv.includes('--each')) {
    const groups = new Map()
    for (const p of prims) { const k = p.node; let g = groups.get(k); if (!g) groups.set(k, (g = [])); g.push(p) }
    const rows = []
    for (const [k, g] of groups) {
      const z = zfights(g, eps)
      if (!z.length) continue
      const by = new Map()
      for (const q of z) { const m = `${g[q.s.p].mat} × ${g[q.t.p].mat}`; const e = by.get(m) ?? { n: 0, area: 0, at: q.s.A.map((v) => +v.toFixed(2)) }; e.n++; e.area += q.area; by.set(m, e) }
      rows.push({ k, area: z.reduce((a, q) => a + q.area, 0), n: z.length, by })
    }
    rows.sort((a, b) => b.area - a.area)
    console.log(`${file}: ${groups.size} meshes, ${rows.length} with pairs within ${eps * 1000} mm — ${(rows.reduce((a, r) => a + r.area, 0) * 1e4).toFixed(0)} cm² in all`)
    for (const r of rows.slice(0, process.argv.includes('--list') ? 500 : 40)) {
      console.log(`  ${(r.area * 1e4).toFixed(0).padStart(7)} cm²  ${String(r.n).padStart(5)} tris  ${r.k}`)
      if (process.argv.includes('--list')) for (const [m, e] of [...r.by].sort((a, b) => b[1].area - a[1].area).slice(0, 4)) console.log(`             ${(e.area * 1e4).toFixed(0).padStart(6)} cm²  ${m}  e.g. at ${e.at}`)
    }
    process.exit(0)
  }
  const pairs = zfights(prims, eps)
  const by = new Map()
  for (const z of pairs) {
    const a = prims[z.s.p], b = prims[z.t.p]
    const k = `${a.mesh}[${a.mat}] × ${b.mesh}[${b.mat}]`
    const e = by.get(k) ?? { n: 0, area: 0, at: null }
    e.n++; e.area += z.area; e.at ??= z.s.A.map((v) => +v.toFixed(2))
    by.set(k, e)
  }
  console.log(`${file}: ${prims.length} primitives, ${pairs.length} pairs within ${eps * 1000} mm`)
  for (const [k, e] of [...by].sort((a, b) => b[1].area - a[1].area).slice(0, process.argv.includes('--list') ? 200 : 25)) console.log(`  ${(e.area * 1e4).toFixed(0).padStart(6)} cm²  ${String(e.n).padStart(4)} tris  ${k}  e.g. at ${e.at}`)
}
