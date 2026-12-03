/**
 * NOTHING IN ONE PLANE, for what's built in code (2026-12-03 — the user: "fix z-fighting all places, vehicles,
 * buildings … the broken cars at random places too"; docs/ZFIGHT.md): the procedural builder (Bridges.ts `Builder` —
 * the places, camps, yards, props, the wrecks and logging trucks, bridges, claims, the wardens' kit) lays a board on a
 * wall, a sill on a frame, a trim on a door in the same plane as what's under it. Two faces facing the same way, in one
 * plane, overlapping, from different pieces: the depth buffer can't tell them apart and the colour swaps pixel by pixel
 * as the camera moves.
 *
 * `separateCoplanar` finds every such pair (within `gap` of one plane — the depth buffer's step at ~150 m) and holds them
 * `gap` apart, as `assetkit.separate_coplanar` does for the Blender models: in build order each fighting face takes the
 * least move along its normal that leaves it `gap` from every overlapping face already placed — out (in front: a later
 * piece is the detail laid on top) or, when it was already a little behind, further back, keeping which one shows. The
 * move takes every vertex of the piece on that face's plane: a box grows (or shrinks) by that much on that side and
 * nothing cracks; a flat quad moves whole. A piece never moves back through itself (its depth behind the face ≥ 3×).
 * Same vertex count, same triangles, same normals.
 *
 * Cost: one pass over the triangles (a hash by plane) when a geometry is made — `?coplanar=0` the A/B.
 */

/** pos: xyz per vertex (moved in place); idx: triangles; piece: each vertex's piece (a box, a log, a quad …). */
export function separateCoplanar(pos: Float32Array | Float64Array | number[], idx: ArrayLike<number>, piece: Int32Array, gap = 0.005, minArea = 2e-5): { pairs: number; faces: number } {
  const nt = Math.floor(idx.length / 3)
  if (nt < 2) return { pairs: 0, faces: 0 }
  const N = new Float32Array(nt * 3), D = new Float64Array(nt), B = new Float32Array(nt * 6)
  // TWO HASHES, each pair looked for in both (the near set drops one found twice before its overlap is measured):
  //  EXACT — a triangle's own normal (to 1e-3) and its own plane (slabs 2 × WIN thick, in the next one too when within
  //    WIN of its edge): faces exactly parallel meet whatever their size — a fort's 30 m² wall and a board on it;
  //  NEAR — every normal cell (Q wide, centred on 0 and ±1) within H of its normal, and in each the slab (DC thick) its
  //    centroid is in along that cell's own normal, swept with the next slab: faces a little off parallel meet (no two
  //    planes' d compared across normals that differ)
  const exact = new Map<number, number[]>(), nearly = new Map<number, number[]>()
  const Q = 0.04, H = 0.004, DC = 0.03
  // (pairs found out to 3 × gap: a face moved gap must not land on one that started a little further off — each
  //  placed face's neighbours all hold it apart; one already ≥ gap from all of them stays where it is)
  const WIN = gap * 3, SL = WIN * 2
  const put = (m: Map<number, number[]>, key: number, t: number) => { const l = m.get(key); if (l) l.push(t); else m.set(key, [t]) }
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz)
    if (l < 2 * minArea) { D[t] = NaN; continue }
    nx /= l; ny /= l; nz /= l
    N[t * 3] = nx; N[t * 3 + 1] = ny; N[t * 3 + 2] = nz
    D[t] = nx * pos[a] + ny * pos[a + 1] + nz * pos[a + 2]
    B[t * 6] = Math.min(pos[a], pos[b], pos[c]); B[t * 6 + 1] = Math.min(pos[a + 1], pos[b + 1], pos[c + 1]); B[t * 6 + 2] = Math.min(pos[a + 2], pos[b + 2], pos[c + 2])
    B[t * 6 + 3] = Math.max(pos[a], pos[b], pos[c]); B[t * 6 + 4] = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]); B[t * 6 + 5] = Math.max(pos[a + 2], pos[b + 2], pos[c + 2])
    // exact
    const nh = Math.imul(Math.round(nx * 1000), 73856093) ^ Math.imul(Math.round(ny * 1000), 19349663) ^ Math.imul(Math.round(nz * 1000), 83492791)
    const sq = Math.floor(D[t] / SL)
    put(exact, (nh ^ Math.imul(sq, 2654435761)) | 0, t)
    if (D[t] - sq * SL > SL - WIN) put(exact, (nh ^ Math.imul(sq + 1, 2654435761)) | 0, t)
    // near
    const cx = (pos[a] + pos[b] + pos[c]) / 3, cy = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, cz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3
    const x0 = Math.floor((nx - H) / Q + 0.5), x1 = Math.floor((nx + H) / Q + 0.5), y0 = Math.floor((ny - H) / Q + 0.5), y1 = Math.floor((ny + H) / Q + 0.5), z0 = Math.floor((nz - H) / Q + 0.5), z1 = Math.floor((nz + H) / Q + 0.5)
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = z0; k <= z1; k++) {
      // (a small integer: the normal's cell × 512 slabs — slabs far apart sharing a key only make a bucket bigger)
      put(nearly, ((((i + 28) * 57 + (j + 28)) * 57 + (k + 28)) << 9) | (Math.floor((i * Q * cx + j * Q * cy + k * Q * cz) / DC) & 511), t)
    }
  }
  // ---- the pairs
  const near: [number, number][] = [], found = new Set<number>()
  const test = (s: number, t: number) => {
    if (piece[idx[s * 3]] === piece[idx[t * 3]]) return
    if (N[s * 3] * N[t * 3] + N[s * 3 + 1] * N[t * 3 + 1] + N[s * 3 + 2] * N[t * 3 + 2] < 0.995) return
    for (let k = 0; k < 3; k++) if (B[s * 6 + k] > B[t * 6 + 3 + k] + WIN || B[t * 6 + k] > B[s * 6 + 3 + k] + WIN) return
    for (let q = 0; q < 3; q++) {
      const v = idx[t * 3 + q] * 3
      if (Math.abs(N[s * 3] * pos[v] + N[s * 3 + 1] * pos[v + 1] + N[s * 3 + 2] * pos[v + 2] - D[s]) >= WIN) return
    }
    const pk = s < t ? s * nt + t : t * nt + s
    if (found.has(pk)) return
    if (overlap(pos, idx, N, s, t) < minArea) return
    found.add(pk)
    near.push([s, t])
  }
  // (each bucket swept along x — a pair whose boxes are apart in x is never looked at; NEAR's with its next slab's)
  const byX = (a: number, b: number) => B[a * 6] - B[b * 6]
  const sweep = (m: Map<number, number[]>, upOf: ((k: number) => number) | null) => {
    for (const list of m.values()) if (list.length > 1) list.sort(byX)
    for (const [k, list] of m) {
      const up = upOf ? m.get(upOf(k)) : undefined
      if (list.length === 1 && !up) continue
      for (let i = 0; i < list.length; i++) {
        const s = list[i], lo = B[s * 6] - WIN, end = B[s * 6 + 3] + WIN
        for (let j = i + 1; j < list.length; j++) { const t = list[j]; if (B[t * 6] > end) break; test(s, t) }
        if (up && up !== list) for (let j = 0; j < up.length; j++) { const t = up[j]; if (B[t * 6] > end) break; if (B[t * 6 + 3] >= lo) test(s, t) }
      }
    }
  }
  sweep(exact, null)
  sweep(nearly, (k) => (k & ~511) | (((k & 511) + 1) & 511))
  if (!near.length) return { pairs: 0, faces: 0 }
  // ---- the faces (a piece's triangles in one plane), their overlaps
  interface Face { piece: number; n: [number, number, number]; d: number; at: number; off: number; with: Set<Face> }
  const faces = new Map<string, Face>()
  const faceOf = (t: number): Face => {
    const p = piece[idx[t * 3]], n: [number, number, number] = [N[t * 3], N[t * 3 + 1], N[t * 3 + 2]]
    const key = `${p}|${Math.round(n[0] * 100)},${Math.round(n[1] * 100)},${Math.round(n[2] * 100)}|${Math.round(D[t] / 5e-4)}`
    let f = faces.get(key)
    if (!f) faces.set(key, (f = { piece: p, n, d: D[t], at: t, off: 0, with: new Set() }))
    return f
  }
  for (const [s, t] of near) { const a = faceOf(s), b = faceOf(t); a.with.add(b); b.with.add(a) }
  // ---- each piece's vertices (to move a face's plane) and its depth behind each face
  const order = [...faces.values()].sort((a, b) => a.piece - b.piece || a.at - b.at)
  const verts = new Map<number, number[]>()
  for (const f of order) if (!verts.has(f.piece)) verts.set(f.piece, [])
  const nv = Math.floor(pos.length / 3)
  for (let v = 0; v < nv; v++) { const l = verts.get(piece[v]); if (l) l.push(v) }
  const done = new Set<Face>()
  for (const f of order) {
    // where each placed neighbour's plane is, along f's normal
    const others: number[] = []
    for (const g of f.with) if (done.has(g)) {
      const a = idx[g.at * 3] * 3
      others.push(f.n[0] * pos[a] + f.n[1] * pos[a + 1] + f.n[2] * pos[a + 2])
    }
    done.add(f)
    if (!others.length) continue
    const vs = verts.get(f.piece)!
    let behind = 0
    for (const v of vs) behind = Math.max(behind, f.d - (f.n[0] * pos[v * 3] + f.n[1] * pos[v * 3 + 1] + f.n[2] * pos[v * 3 + 2]))
    const ok = (dl: number) => {
      if (dl < 0 && behind > 1e-3 && -dl * 3 > behind) return false
      for (const o of others) if (Math.abs(f.d + dl - o) < gap - 1e-6) return false
      return true
    }
    let best = ok(0) ? 0 : NaN
    if (Number.isNaN(best)) {
      const cands: number[] = []
      for (const o of others) cands.push(o + gap - f.d, o - gap - f.d)
      cands.sort((a, b) => Math.abs(a) - Math.abs(b) || b - a)
      for (const c of cands) if (ok(c)) { best = c; break }
      if (Number.isNaN(best)) best = Math.max(...others) + gap - f.d
    }
    if (best === 0) continue
    // move the piece's vertices on this plane
    for (const v of vs) {
      const o = v * 3
      if (Math.abs(f.n[0] * pos[o] + f.n[1] * pos[o + 1] + f.n[2] * pos[o + 2] - f.d) > 6e-4) continue
      pos[o] += f.n[0] * best; pos[o + 1] += f.n[1] * best; pos[o + 2] += f.n[2] * best
    }
    f.d += best
    f.off = best
  }
  return { pairs: near.length, faces: faces.size }
}

/** The area two triangles in (nearly) one plane overlap: t clipped by s in the plane's main axes (Sutherland–Hodgman). */
function overlap(pos: Float32Array | Float64Array | number[], idx: ArrayLike<number>, N: Float32Array, s: number, t: number): number {
  const nx = Math.abs(N[s * 3]), ny = Math.abs(N[s * 3 + 1]), nz = Math.abs(N[s * 3 + 2])
  const ax = nx > ny ? (nx > nz ? 0 : 2) : ny > nz ? 1 : 2, i0 = (ax + 1) % 3, i1 = (ax + 2) % 3
  const pt = (tri: number, q: number): [number, number] => { const v = idx[tri * 3 + q] * 3; return [pos[v + i0], pos[v + i1]] }
  let poly: [number, number][] = [pt(t, 0), pt(t, 1), pt(t, 2)]
  const clip = [pt(s, 0), pt(s, 1), pt(s, 2)]
  const sgn = Math.sign((clip[1][0] - clip[0][0]) * (clip[2][1] - clip[0][1]) - (clip[1][1] - clip[0][1]) * (clip[2][0] - clip[0][0]))
  for (let e = 0; e < 3 && poly.length; e++) {
    const p0 = clip[e], p1 = clip[(e + 1) % 3]
    const inside = (q: [number, number]) => sgn * ((p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0])) > 1e-12
    const res: [number, number][] = []
    for (let k = 0; k < poly.length; k++) {
      const c = poly[k], pr = poly[(k + poly.length - 1) % poly.length], ci = inside(c), pi = inside(pr)
      if (ci !== pi) {
        const dx = c[0] - pr[0], dy = c[1] - pr[1], ex = p1[0] - p0[0], ey = p1[1] - p0[1], den = dx * ey - dy * ex
        if (Math.abs(den) > 1e-15) { const f = ((p0[0] - pr[0]) * ey - (p0[1] - pr[1]) * ex) / den; res.push([pr[0] + dx * f, pr[1] + dy * f]) }
      }
      if (ci) res.push(c)
    }
    poly = res
  }
  let a = 0
  for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1] }
  return Math.abs(a) / 2 / Math.max(1e-9, Math.abs(N[s * 3 + ax]))
}

/** The same for MODELS AS LOADED (a car's body, its wheels, its doors — loadModels.ts): their pieces are not known, so a
 *  PIECE is what triangles join or a shared position joins (glTF splits a box's corners by its faces' normals). Each
 *  entry's positions (xyz, float) moved in place, every entry together (pairs across them held apart too). Returns the
 *  pairs found. */
export function separateMeshes(list: { pos: Float32Array; idx: ArrayLike<number> | null }[], gap: number): number {
  let nv = 0
  for (const m of list) nv += m.pos.length / 3
  if (!nv) return 0
  const pos = new Float64Array(nv * 3), idx: number[] = [], up = new Int32Array(nv)
  for (let i = 0; i < nv; i++) up[i] = i
  const root = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i] } return i }
  const join = (a: number, b: number) => { const ra = root(a), rb = root(b); if (ra !== rb) up[ra] = rb }
  const at = new Map<string, number>()
  let base = 0
  for (const { pos: A, idx: I } of list) {
    const n = A.length / 3
    for (let i = 0; i < n * 3; i++) pos[base * 3 + i] = A[i]
    for (let i = 0; i < n; i++) {
      const key = `${Math.round(A[i * 3] * 1e4)},${Math.round(A[i * 3 + 1] * 1e4)},${Math.round(A[i * 3 + 2] * 1e4)}`
      const o = at.get(key)
      if (o === undefined) at.set(key, base + i); else join(o, base + i)
    }
    const m = I ? I.length : n
    for (let i = 0; i + 2 < m; i += 3) {
      const a = base + (I ? I[i] : i), b = base + (I ? I[i + 1] : i + 1), c = base + (I ? I[i + 2] : i + 2)
      idx.push(a, b, c); join(a, b); join(b, c)
    }
    base += n
  }
  const piece = new Int32Array(nv)
  for (let i = 0; i < nv; i++) piece[i] = root(i)
  const r = separateCoplanar(pos, idx, piece, gap)
  if (!r.pairs) return 0
  base = 0
  for (const { pos: A } of list) { for (let i = 0; i < A.length; i++) A[i] = pos[base * 3 + i]; base += A.length / 3 }
  return r.pairs
}
