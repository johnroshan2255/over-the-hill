import * as GFX from '../oth/gfx'

/**
 * WHAT LIES JUST BEHIND THE CABIN, GONE (2026-12-03 — the user, a dented jeep: "inside my car the colour is
 * vibrating"; scripts/oth/zfight.mjs): the cabin (`cab_*` — the floor, the headliner, the firewall's board) lies 3.7–4
 * mm in front of the body's own inner faces, painted the car's colour — on every car, 0.2–0.7 m² of it. Whole, that
 * holds; a dent moves both — the roof's skin and the headliner each close by their own share of their gap to the
 * safety cell, creased on top, sampled at each mesh's own corners, the body's triangles far bigger than the cabin's —
 * and the red pan came through the dark trim in patches that swapped as the car rocked. Those faces are never to be
 * seen, so they go: every part of a `back` triangle that lies under a `front` triangle facing the same way, behind it
 * by no more than `eps` (or in its plane, when `flush`), is cut away — a triangle under it whole is made a point (its
 * indices one corner); one partly under it is split in four, and again, down to pieces of ~0.2 cm², and only the
 * pieces under it whole go (their corners new vertices, every attribute blended). Run both ways: the body behind the cabin,
 * the cabin behind the body's trim. Returns the triangles dropped and the pieces added.
 * A `back` WITHOUT AN INDEX STAYS WITHOUT ONE, every vertex where it was (2026-12-07): a triangle cut away is made a point
 * in its own place, the pieces kept of one added after the last. Indexed, the car's body was made a plain list again in
 * the index's order when the car was built (Vehicle.ts mergeParts) — and every vertex the lamps had (Lamps.ts: the
 * lenses' own vertices, by number) was another: the lenses' light was put on other faces of the body (white slivers by
 * the wheels and the lamps) and every car's lamps were dark from 2026-12-03 to 2026-12-07.
 */
export function* dropHidden(back: GFX.BufferGeometry, front: GFX.BufferGeometry, eps = 0.008, flush = true): Generator<void, { dropped: number; added: number }, void> {
  const fp = front.attributes.position.array as ArrayLike<number>, fi = front.index?.array as ArrayLike<number> | undefined
  const nF = fi ? fi.length / 3 : fp.length / 9
  // the front's triangles: corners, unit normal, plane offset — in a grid of 0.25 m cells by their box
  const C = new Float64Array(nF * 13), BX = new Float64Array(nF * 6)
  const CELL = 0.25, grid = new Map<number, number[]>()
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512)
  for (let t = 0; t < nF; t++) {
    if ((t & 1023) === 1023) yield
    const a = fi ? fi[t * 3] : t * 3, b = fi ? fi[t * 3 + 1] : t * 3 + 1, c = fi ? fi[t * 3 + 2] : t * 3 + 2
    const o = t * 13
    for (let k = 0; k < 3; k++) { C[o + k] = fp[a * 3 + k]; C[o + 3 + k] = fp[b * 3 + k]; C[o + 6 + k] = fp[c * 3 + k] }
    const ux = C[o + 3] - C[o], uy = C[o + 4] - C[o + 1], uz = C[o + 5] - C[o + 2], vx = C[o + 6] - C[o], vy = C[o + 7] - C[o + 1], vz = C[o + 8] - C[o + 2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-10) { C[o + 9] = NaN; continue }
    nx /= l; ny /= l; nz /= l
    C[o + 9] = nx; C[o + 10] = ny; C[o + 11] = nz; C[o + 12] = nx * C[o] + ny * C[o + 1] + nz * C[o + 2]
    for (let k = 0; k < 3; k++) { BX[t * 6 + k] = Math.min(C[o + k], C[o + 3 + k], C[o + 6 + k]) - eps; BX[t * 6 + 3 + k] = Math.max(C[o + k], C[o + 3 + k], C[o + 6 + k]) + eps }
    const lo = (k: number) => Math.floor((Math.min(C[o + k], C[o + 3 + k], C[o + 6 + k]) - eps) / CELL), hi = (k: number) => Math.floor((Math.max(C[o + k], C[o + 3 + k], C[o + 6 + k]) + eps) / CELL)
    for (let x = lo(0); x <= hi(0); x++) for (let y = lo(1); y <= hi(1); y++) for (let z = lo(2); z <= hi(2); z++) {
      const kk = key(x, y, z); let l2 = grid.get(kk); if (!l2) grid.set(kk, (l2 = [])); l2.push(t)
    }
  }
  const top = flush ? 1e-4 : -1e-4 // (how far in front of the front's plane a point may be and still count as under it)
  // (is point p inside front triangle t, seen along its normal, and just behind its plane?)
  const under = (t: number, px: number, py: number, pz: number): boolean => {
    const o = t * 13
    const s = C[o + 9] * px + C[o + 10] * py + C[o + 11] * pz - C[o + 12]
    if (s < -eps || s > top) return false
    const ax = C[o], ay = C[o + 1], az = C[o + 2]
    const v0x = C[o + 6] - ax, v0y = C[o + 7] - ay, v0z = C[o + 8] - az, v1x = C[o + 3] - ax, v1y = C[o + 4] - ay, v1z = C[o + 5] - az, v2x = px - ax, v2y = py - ay, v2z = pz - az
    const d00 = v0x * v0x + v0y * v0y + v0z * v0z, d01 = v0x * v1x + v0y * v1y + v0z * v1z, d11 = v1x * v1x + v1y * v1y + v1z * v1z
    const d20 = v2x * v0x + v2y * v0y + v2z * v0z, d21 = v2x * v1x + v2y * v1y + v2z * v1z, den = d00 * d11 - d01 * d01
    if (Math.abs(den) < 1e-14) return false
    const u = (d11 * d20 - d01 * d21) / den, v = (d00 * d21 - d01 * d20) / den
    return u >= -1e-4 && v >= -1e-4 && u + v <= 1 + 1e-4
  }
  const bp = back.attributes.position.array as ArrayLike<number>
  const nV = back.attributes.position.count
  const soup = !back.index
  const gone: number[] = [], pieces: number[] = [] // (soup: the triangles cut, and the pieces kept of them — corners)
  const bi: ArrayLike<number> = back.index ? back.index.array : Uint32Array.from({ length: nV }, (_, i) => i)
  const nB = bi.length / 3
  const keep: number[] = [] // (the index, rebuilt)
  const extra: number[] = [] // (new vertices: [a, b, c, wa, wb, wc] each)
  let dropped = 0, added = 0, touched = false
  const cand: number[] = []
  const SAMPLES = [[1 / 3, 1 / 3, 1 / 3], [0.9, 0.05, 0.05], [0.05, 0.9, 0.05], [0.05, 0.05, 0.9], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]
  for (let t = 0; t < nB; t++) {
    if ((t & 63) === 63) yield   // (a breath between, for its caller: 73 ms of one frame on a slow CPU, whole)
    const a = bi[t * 3], b = bi[t * 3 + 1], c = bi[t * 3 + 2]
    const A = [bp[a * 3], bp[a * 3 + 1], bp[a * 3 + 2]], B = [bp[b * 3], bp[b * 3 + 1], bp[b * 3 + 2]], Cc = [bp[c * 3], bp[c * 3 + 1], bp[c * 3 + 2]]
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-10) { keep.push(a, b, c); continue }
    nx /= l; ny /= l; nz /= l
    // the front's triangles that could hide it: facing its way, their plane through it (within eps behind)
    cand.length = 0
    const seen = new Set<number>()
    const lo = (k: number) => Math.floor(Math.min(A[k], B[k], Cc[k]) / CELL), hi = (k: number) => Math.floor(Math.max(A[k], B[k], Cc[k]) / CELL)
    for (let x = lo(0); x <= hi(0); x++) for (let y = lo(1); y <= hi(1); y++) for (let z = lo(2); z <= hi(2); z++) {
      const L = grid.get(key(x, y, z))
      if (L) for (const f of L) {
        if (seen.has(f)) continue
        seen.add(f)
        const o = f * 13
        if (Number.isNaN(C[o + 9]) || C[o + 9] * nx + C[o + 10] * ny + C[o + 11] * nz < 0.995) continue
        const s = (C[o + 9] * (A[0] + B[0] + Cc[0]) + C[o + 10] * (A[1] + B[1] + Cc[1]) + C[o + 11] * (A[2] + B[2] + Cc[2])) / 3 - C[o + 12]
        if (s < -eps - 0.02 || s > top + 0.02) continue
        cand.push(f)
      }
    }
    if (!cand.length) { keep.push(a, b, c); continue }
    // how much of a piece (corners as weights of a, b, c) is under it: of 7 points, how many
    const coverage = (w: number[][], cs: number[]): number => {
      let n = 0
      for (const [s0, s1, s2] of SAMPLES) {
        const w0 = w[0][0] * s0 + w[1][0] * s1 + w[2][0] * s2, w1 = w[0][1] * s0 + w[1][1] * s1 + w[2][1] * s2, w2 = w[0][2] * s0 + w[1][2] * s1 + w[2][2] * s2
        const px = A[0] * w0 + B[0] * w1 + Cc[0] * w2, py = A[1] * w0 + B[1] * w1 + Cc[1] * w2, pz = A[2] * w0 + B[2] * w1 + Cc[2] * w2
        for (const f of cs) if (under(f, px, py, pz)) { n++; break }
      }
      return n
    }
    const whole = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    const cov = coverage(whole, cand)
    if (cov === 0) { keep.push(a, b, c); continue }
    touched = true
    gone.push(t)
    if (cov === SAMPLES.length) { dropped++; continue }
    // partly under it: split, keep what isn't under it whole
    dropped++
    const k0 = keep.length
    const verts = new Map<string, number>()
    const vert = (w: number[]): number => {
      if (w[0] > 0.9999) return a
      if (w[1] > 0.9999) return b
      if (w[2] > 0.9999) return c
      const k = `${w[0].toFixed(7)},${w[1].toFixed(7)}`
      let v = verts.get(k)
      if (v === undefined) { v = nV + extra.length / 6; extra.push(a, b, c, w[0], w[1], w[2]); verts.set(k, v) }
      return v
    }
    // (down to pieces of ~0.2 cm²: a 1.6 m² headliner under 5 cm roof bows, cut 5 deep, left 16 cm² pieces fighting)
    const area0 = l / 2, at = (w: number[], k: number) => A[k] * w[0] + B[k] * w[1] + Cc[k] * w[2]
    const split = (w: number[][], depth: number, cs: number[]) => {
      if (depth) {
        // (the front's triangles whose box meets this piece's)
        const lo = [0, 1, 2].map((k) => Math.min(at(w[0], k), at(w[1], k), at(w[2], k))), hi = [0, 1, 2].map((k) => Math.max(at(w[0], k), at(w[1], k), at(w[2], k)))
        cs = cs.filter((f) => BX[f * 6] <= hi[0] && BX[f * 6 + 3] >= lo[0] && BX[f * 6 + 1] <= hi[1] && BX[f * 6 + 4] >= lo[1] && BX[f * 6 + 2] <= hi[2] && BX[f * 6 + 5] >= lo[2])
      }
      const cv = depth ? (cs.length ? coverage(w, cs) : 0) : cov
      if (cv === SAMPLES.length) return
      if (cv === 0 || depth >= 10 || area0 / 4 ** depth < 2e-5) { keep.push(vert(w[0]), vert(w[1]), vert(w[2])); added++; return }
      const m = (p: number[], q: number[]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]
      const m01 = m(w[0], w[1]), m12 = m(w[1], w[2]), m20 = m(w[2], w[0])
      split([w[0], m01, m20], depth + 1, cs); split([m01, w[1], m12], depth + 1, cs); split([m20, m12, w[2]], depth + 1, cs); split([m01, m12, m20], depth + 1, cs)
    }
    split(whole, 0, cand.slice())
    for (let i = k0; i < keep.length; i++) pieces.push(keep[i])
  }
  if (!touched) return { dropped: 0, added: 0 }
  // the new vertices: every attribute blended from the three corners
  const nNew = extra.length / 6, total = nV + nNew
  for (const name of Object.keys(back.attributes)) {
    const at = back.attributes[name], s = at.itemSize, src = at.array as unknown as ArrayLike<number> & { constructor: new (n: number) => GFX.TypedArray }
    const out = new src.constructor(total * s) as GFX.TypedArray
    ;(out as unknown as { set(a: ArrayLike<number>): void }).set(src)
    const isFloat = out instanceof Float32Array || out instanceof Float64Array
    for (let k = 0; k < nNew; k++) {
      const e = k * 6, va = extra[e], vb = extra[e + 1], vc = extra[e + 2], wa = extra[e + 3], wb = extra[e + 4], wc = extra[e + 5]
      let len = 0
      for (let q = 0; q < s; q++) {
        let v = src[va * s + q] * wa + src[vb * s + q] * wb + src[vc * s + q] * wc
        if (!isFloat) v = Math.round(v)
        out[(nV + k) * s + q] = v
        len += v * v
      }
      if (name === 'normal' && isFloat && len > 0) { const f = 1 / Math.sqrt(len); for (let q = 0; q < s; q++) out[(nV + k) * s + q] *= f }
    }
    if (soup) {
      // (every vertex where it was; a triangle cut a point at its first corner; the pieces after the last)
      const fin = new src.constructor((nV + pieces.length) * s) as GFX.TypedArray
      ;(fin as unknown as { set(a: ArrayLike<number>): void }).set((out as unknown as { subarray(a: number, b: number): ArrayLike<number> }).subarray(0, nV * s))
      for (const t of gone) for (let k = 1; k < 3; k++) for (let q = 0; q < s; q++) fin[(t * 3 + k) * s + q] = out[t * 3 * s + q]
      for (let i = 0; i < pieces.length; i++) for (let q = 0; q < s; q++) fin[(nV + i) * s + q] = out[pieces[i] * s + q]
      back.setAttribute(name, new GFX.BufferAttribute(fin, s, at.normalized))
    } else back.setAttribute(name, new GFX.BufferAttribute(out, s, at.normalized))
  }
  if (!soup) back.setIndex(new GFX.BufferAttribute(total > 65535 ? Uint32Array.from(keep) : Uint16Array.from(keep), 1))
  return { dropped, added }
}
