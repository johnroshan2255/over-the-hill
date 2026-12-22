/**
 * THE MAP'S GRIDS PACKED TIGHTER THAN GZIP (2026-12-22 — the download under CrazyGames' 20 MB for their mobile homepage): a grid's
 * sample guessed from the ones before it (W, N, NW), and what's left coded by how rough the ground was just there — gzip
 * knows only the bytes, not where they lie. Exact. An rANS coder (31-bit state, 12-bit counts, one table a context, made by the
 * packer: nothing adapts, so a sample is a lookup and a multiply), the long residuals' low bits as they are beside it.
 *
 *   mode 0: what's left of the plane W + N − NW, by the residuals round it (20 contexts)
 *   mode 1: the same, of the median edge guess
 *   mode 2: the value itself, by its W and N (a grid mostly 0 and 255 — the outland's rock; 8 bits only)
 *
 * The bytes: u8 mode · u8 bits (8 / 16) · u16 contexts · u16 symbols · u32 w · u32 h · u32 words · u32 the low bits' bytes ·
 * the counts (u16 each, context by context) · the coder's words (u16, in reading order) · the low bits. Little-endian.
 */
const P = 12, ONE = 1 << P, LOW = 1 << 15, HEAD = 22
const ERR = 20, Q = 11
/** (residuals round a sample, summed → its context) */
const CTX = new Uint8Array(4096)
for (let e = 0; e < 4096; e++) CTX[e] = e === 0 ? 0 : Math.min(ERR - 1, 1 + Math.floor(Math.log2(e) * 1.8))
/** (mode 2: a neighbour's value in 11 steps) */
const QV = new Uint8Array(256)
for (let v = 0; v < 256; v++) QV[v] = v === 0 ? 0 : v === 255 ? Q - 1 : 1 + Math.floor(((v - 1) * (Q - 2)) / 254)
const med = (a: number, b: number, c: number) => (a > b ? (c >= a ? b : c <= b ? a : a + b - c) : c >= b ? a : c <= a ? b : a + b - c)
/** a zig-zagged residual's token (its own up to 15, then two an octave) and how many low bits go beside it */
const token = (z: number) => { if (z < 16) return z; const b = 31 - Math.clz32(z); return 16 + (b - 4) * 2 + ((z >> (b - 1)) & 1) }
const SYMS = 16 + 13 * 2

/** Walk a grid as the reader will: `f(context, symbol, low bits, how many)`. */
function walk(a: Uint8Array | Uint16Array, w: number, h: number, mode: number, f: (c: number, s: number, low: number, n: number) => void): void {
  const bits = a.BYTES_PER_ELEMENT * 8, M = (1 << bits) - 1, half = 1 << (bits - 1)
  if (mode === 2) {
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) f(QV[i ? a[k - 1] : 0] * Q + QV[j ? a[k - w] : 0], a[k], 0, 0)
    return
  }
  let up = new Uint16Array(w + 2), row = new Uint16Array(w + 2)
  for (let j = 0, k = 0; j < h; j++) {
    let e1 = 0, e2 = 0
    for (let i = 0; i < w; i++, k++) {
      const W = i ? a[k - 1] : j ? a[k - w] : 0, N = j ? a[k - w] : W, C = i && j ? a[k - w - 1] : N
      let d = (a[k] - (mode ? med(W, N, C) : W + N - C)) & M
      if (d >= half) d -= M + 1
      const e = 2 * e1 + 2 * up[i + 1] + up[i] + up[i + 2] + e2, z = d >= 0 ? d * 2 : -d * 2 - 1, s = token(z), n = z < 16 ? 0 : 30 - Math.clz32(z)
      f(CTX[e > 4095 ? 4095 : e], s, z & ((1 << n) - 1), n)
      e2 = e1; e1 = d < 0 ? -d : d; row[i + 1] = e1
    }
    const t = up; up = row; row = t
  }
}

export function putGrid(a: Uint8Array | Uint16Array, w: number, h: number, mode: number): Uint8Array {
  const nc = mode === 2 ? Q * Q : ERR, ns = mode === 2 ? 256 : SYMS, H = new Float64Array(nc * ns), n = w * h
  const S = new Uint32Array(n)
  const low: number[] = []
  let k = 0, acc = 0, na = 0
  walk(a, w, h, mode, (c, s, l, b) => {
    H[c * ns + s]++; S[k++] = c * ns + s
    for (let i = b - 1; i >= 0; i--) { acc = (acc << 1) | ((l >> i) & 1); if (++na === 8) { low.push(acc); acc = na = 0 } }
  })
  if (na) low.push(acc << (8 - na))
  // the counts to 4096 a context: none that comes up at 0
  const F = new Uint16Array(nc * ns), A = new Uint16Array(nc * ns)
  for (let c = 0; c < nc; c++) {
    let sum = 0
    for (let s = 0; s < ns; s++) sum += H[c * ns + s]
    if (!sum) continue
    let left = ONE
    for (let s = 0; s < ns; s++) { const q = H[c * ns + s]; if (q) { F[c * ns + s] = Math.max(1, Math.min(ONE, Math.round((q / sum) * ONE))); left -= F[c * ns + s] } }
    // (the rounding made good where it costs least)
    while (left) {
      let at = -1, best = Infinity
      const step = left > 0 ? 1 : -1
      for (let s = 0; s < ns; s++) { const q = H[c * ns + s], f = F[c * ns + s]; if (!q || f + step < 1) continue; const cost = -q * Math.log2((f + step) / f); if (cost < best) { best = cost; at = s } }
      F[c * ns + at] += step; left -= step
    }
    for (let s = 0, o = 0; s < ns; s++) { A[c * ns + s] = o; o += F[c * ns + s] }
  }
  // (coded from the last sample to the first: read forwards)
  const words: number[] = []
  let x = LOW
  for (let i = n - 1; i >= 0; i--) {
    const q = S[i], f = F[q]
    if (x >= f * 524288) { words.push(x & 65535); x = Math.floor(x / 65536) }
    x = Math.floor(x / f) * ONE + (x % f) + A[q]
  }
  words.push(x & 65535, Math.floor(x / 65536))
  words.reverse()
  const o = new Uint8Array(HEAD + F.length * 2 + words.length * 2 + low.length), v = new DataView(o.buffer)
  o[0] = mode; o[1] = a.BYTES_PER_ELEMENT * 8; v.setUint16(2, nc, true); v.setUint16(4, ns, true); v.setUint32(6, w, true); v.setUint32(10, h, true); v.setUint32(14, words.length, true); v.setUint32(18, low.length, true)
  let p = HEAD
  for (const f of F) { v.setUint16(p, f, true); p += 2 }
  for (const q of words) { v.setUint16(p, q, true); p += 2 }
  o.set(low, p)
  return o
}

export function getGrid(b: Uint8Array): Uint8Array | Uint16Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), mode = b[0], nc = v.getUint16(2, true), ns = v.getUint16(4, true), w = v.getUint32(6, true), h = v.getUint32(10, true)
  const nw = v.getUint32(14, true), F = new Uint16Array(b.slice(HEAD, HEAD + nc * ns * 2).buffer), at = HEAD + nc * ns * 2, W = new Uint16Array(b.slice(at, at + nw * 2).buffer), L = b.subarray(at + nw * 2)
  // a context's 4096 slots: the count, how far into it, the symbol — in one word (12 bits + 12 + 8: a count of 4096 as 0)
  const T = new Uint32Array(nc << P)
  for (let c = 0; c < nc; c++) for (let s = 0, o = c << P; s < ns; s++) { const f = F[c * ns + s]; for (let i = 0; i < f; i++) T[o++] = ((s << 24) | (i << 12) | (f & 4095)) >>> 0 }
  let q = 0, x = W[q++] * 65536
  x += W[q++]
  if (mode === 2) {
    const a = new Uint8Array(w * h)
    let k = 0
    for (let j = 0; j < h; j++) for (let i = 0, l = 0; i < w; i++, k++) {
      const t = T[((QV[l] * Q + QV[j ? a[k - w] : 0]) << P) | (x & 4095)]
      x = ((t & 4095) || ONE) * (x >>> P) + ((t >>> 12) & 4095)
      if (x < LOW) x = (x << 16) | W[q++]
      a[k] = l = t >>> 24
    }
    return a
  }
  const a = b[1] === 8 ? new Uint8Array(w * h) : new Uint16Array(w * h), M = b[1] === 8 ? 255 : 65535
  let up = new Uint16Array(w + 2), row = new Uint16Array(w + 2), p = 0, acc = 0, na = 0
  for (let j = 0, k = 0; j < h; j++) {
    let e1 = 0, e2 = 0, l = j ? a[k - w] : 0, C = l
    for (let i = 0; i < w; i++, k++) {
      const N = j ? a[k - w] : l, e = 2 * e1 + 2 * up[i + 1] + up[i] + up[i + 2] + e2
      const t = T[(CTX[e > 4095 ? 4095 : e] << P) | (x & 4095)]
      x = ((t & 4095) || ONE) * (x >>> P) + ((t >>> 12) & 4095)
      if (x < LOW) x = (x << 16) | W[q++]
      let z = t >>> 24
      if (z > 15) {
        const n = 3 + ((z - 16) >> 1)
        while (na < n) { acc = ((acc << 8) | L[p++]) & 0xffffff; na += 8 }
        na -= n
        z = ((2 | (z & 1)) << n) | ((acc >> na) & ((1 << n) - 1))
      }
      const d = (z >>> 1) ^ -(z & 1)
      l = ((mode ? med(l, N, C) : l + N - C) + d) & M
      C = N
      if (!j) C = l
      a[k] = l
      e2 = e1; e1 = d < 0 ? -d : d; row[i + 1] = e1
    }
    const s = up; up = row; row = s
  }
  return a
}
