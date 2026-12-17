// reroute.mjs DUMP_DIR — THE ROADS RE-ROUTED OVER THE HILLS (2026-12-18 — the user: "almost all the road and bridges we created
// is on the flat terrain not the side of bumpy hill … remove current road then redo proper connected roads"): every road of
// meta.json (the valley's tracks and the outland's) laid again between the points everything hangs on — its ends, its
// junctions and crossings, its bridges and fords, the places and towers it serves — by a search over the ground AS THE GAME
// SHAPES IT (the dump: scratchpad dump.mjs — its rolls, knolls and sculpt) that PREFERS THE HILLSIDES: flat ground costs,
// a moderate side slope is cheap, a grade over ~14 % along the way costs steeply and over ~22 % is shut, water, rock, cliffs,
// the map's rim and the places' ground shut. Kept: the anchors' points as they were (meta.trailsOrig holds the originals —
// a re-run starts from them). The load (mapPrep) smooths the old beds away, grades the new ones and paints them.
import fs from 'node:fs'
import path from 'node:path'
const D = process.argv[2], META = path.resolve('public/oth/valley/meta.json')
const meta = JSON.parse(fs.readFileSync(META, 'utf8'))
const keep = JSON.parse(fs.readFileSync(path.join(D, 'keep.json'), 'utf8'))
const N = 2048, S = 8, ORG = -8192
const H16 = new Int16Array(fs.readFileSync(path.join(D, 'h8.i16')).buffer.slice(0))
const F = new Uint8Array(fs.readFileSync(path.join(D, 'f8.u8')))
const H = (i, j) => H16[Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))] / 10
const ci = (x) => Math.round((x - ORG) / S)
if (!meta.trailsOrig) meta.trailsOrig = { valley: meta.trails.lines, outland: meta.outland.trails.lines }
const V0 = meta.trailsOrig.valley, O0 = meta.trailsOrig.outland
const ALL = [...V0, ...O0]
// the lines the load adds (joins, the shelf roads) — their points anchor what they touch
const extra = keep.outLines.slice(O0.length)
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
// point hash for "near another line"
const PH = new Map(), key = (x, z) => Math.floor(x / 32) * 4096 + Math.floor(z / 32)
ALL.forEach((L, li) => L.forEach((p) => { const k = key(p[0], p[1]); (PH.get(k) ?? PH.set(k, []).get(k)).push([p[0], p[1], li]) }))
extra.forEach((L) => L.forEach((p) => { const k = key(p[0], p[1]); (PH.get(k) ?? PH.set(k, []).get(k)).push([p[0], p[1], -1]) }))
const nearOther = (x, z, li, r) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of PH.get(key(x + a * 32, z + b * 32)) ?? []) if (q[2] !== li && (q[0] - x) ** 2 + (q[1] - z) ** 2 < r * r) return true; return false }
const PLACES = [...keep.lm.filter((l) => l[0] !== 'warden'), ...keep.op]
const WARD = keep.lm.filter((l) => l[0] === 'warden')
const segD = (x, z, b) => { const dx = b[2] - b[0], dz = b[3] - b[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - b[0]) * dx + (z - b[1]) * dz) / l2)); return Math.hypot(x - b[0] - dx * t, z - b[1] - dz * t) }
const anchored = (x, z, li) => {
  if (nearOther(x, z, li, 16)) return true
  for (const b of keep.br) if (segD(x, z, b) < 70) return true
  for (const [, px, pz, r] of PLACES) if ((x - px) ** 2 + (z - pz) ** 2 < (r + 45) ** 2) return true
  // (a ford: water at or near the line)
  const i = ci(x), j = ci(z)
  for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (F[(j + b) * N + i + a] & 1) return true
  return false
}
// the cell costs: slope over 16 m, the side slope's reward, the shut cells
const slopeAt = (i, j) => Math.hypot(H(i + 1, j) - H(i - 1, j), H(i, j + 1) - H(i, j - 1)) / (4 * S)
const shut = new Uint8Array(N * N), base = new Float32Array(N * N)
for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
  const k = j * N + i, f = F[k], s = slopeAt(i, j)
  if (f & 5 || s > 0.34) { shut[k] = 1; continue }
  // flat ground dear (×2.6 at dead flat), a hillside cheap (0.06 … 0.18), steeper dear again and shut past 0.34 (the
  // outland's ground is an 8 m grid: no level bed can be cut across a steeper side slope — trackdrive's flips), rock dearer
  base[k] = 1 + 1.6 * (1 - sm(0.025, 0.085, s)) + 6 * sm(0.18, 0.32, s) + (f & 2 ? 2.5 : 0)
}
for (const [, x, z, r] of [...PLACES, ...WARD]) { const R = Math.ceil((r + 6) / S); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (a * a + b * b <= R * R) { const k = (ci(z) + b) * N + ci(x) + a; if (k >= 0 && k < N * N) shut[k] = 1 } }
// A* over a corridor
const g = new Float32Array(N * N), st = new Int32Array(N * N), from = new Int32Array(N * N), cor = new Int32Array(N * N)
let gen = 0
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]]
function route(sub, li) {
  gen++
  const L = sub.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - sub[k - 1][0], p[1] - sub[k - 1][1]) : 0), 0)
  const W = Math.max(100, Math.min(380, 0.4 * L)), R = Math.ceil(W / S)
  for (let k = 0; k < sub.length; k++) { const i0 = ci(sub[k][0]), j0 = ci(sub[k][1]); for (let b = -R; b <= R; b += 1) for (let a = -R; a <= R; a += 1) if (a * a + b * b <= R * R) cor[(j0 + b) * N + i0 + a] = gen }
  const s0 = ci(sub[0][1]) * N + ci(sub[0][0]), t0 = ci(sub.at(-1)[1]) * N + ci(sub.at(-1)[0]), ti = t0 % N, tj = (t0 / N) | 0
  const heap = [], push = (k, f) => { heap.push([f, k]); let c = heap.length - 1; while (c) { const pa = (c - 1) >> 1; if (heap[pa][0] <= heap[c][0]) break; [heap[pa], heap[c]] = [heap[c], heap[pa]]; c = pa } }
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m } } return top }
  g[s0] = 0; st[s0] = gen; from[s0] = -1; push(s0, 0)
  let found = false, iters = 0
  while (heap.length && iters++ < 4e6) {
    const [, k] = pop(); if (k === t0) { found = true; break }
    const i = k % N, j = (k / N) | 0, hk = H(i, j), gk = g[k]
    for (const [a, b] of DIRS) {
      const ni = i + a, nj = j + b, nk = nj * N + ni
      if (cor[nk] !== gen || (shut[nk] && nk !== t0)) continue
      const l = Math.hypot(a, b) * S, gr = Math.abs(H(ni, nj) - hk) / l
      if (gr > 0.22) continue
      const near = nearOther(ORG + ni * S, ORG + nj * S, li, 24) && nk !== t0 ? 3 : 0
      const c = l * ((base[k] + base[nk]) / 2 + near + 40 * Math.max(0, gr - 0.13))
      const ng = gk + c
      if (st[nk] !== gen || ng < g[nk]) { st[nk] = gen; g[nk] = ng; from[nk] = k; push(nk, ng + Math.hypot(ni - ti, nj - tj) * S) }
    }
  }
  if (!found) return null
  const cells = []
  for (let k = t0; k !== -1; k = from[k]) cells.push([ORG + (k % N) * S, ORG + ((k / N) | 0) * S])
  cells.reverse()
  // the ends exactly the anchors; Chaikin ×3 (the corners rounded), resampled ~4 m
  let pts = [[sub[0][0], sub[0][1]], ...cells.slice(1, -1), [sub.at(-1)[0], sub.at(-1)[1]]]
  for (let it = 0; it < 3; it++) { const q = [pts[0]]; for (let k = 0; k + 1 < pts.length; k++) { const A = pts[k], B = pts[k + 1]; q.push([0.75 * A[0] + 0.25 * B[0], 0.75 * A[1] + 0.25 * B[1]], [0.25 * A[0] + 0.75 * B[0], 0.25 * A[1] + 0.75 * B[1]]) } q.push(pts.at(-1)); pts = q }
  const out = [pts[0]]
  let acc = 0
  for (let k = 1; k < pts.length; k++) { acc += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (acc >= 4 || k === pts.length - 1) { out.push([+pts[k][0].toFixed(1), +pts[k][1].toFixed(1)]); acc = 0 } }
  // (the bends eased — 2026-12-18, trackdrive: the 8 m search's corners, rounded only by Chaikin, left bends a car ran
  //  off: 40 Laplacian passes over the ~4 m points, the ends held; a point never moved into water, a place or a cliff)
  const ok = (x, z) => { const k = ci(z) * N + ci(x); return !shut[k] }
  for (let it = 0; it < 40; it++) for (let k = 1; k < out.length - 1; k++) {
    const nx = out[k][0] + 0.5 * ((out[k - 1][0] + out[k + 1][0]) / 2 - out[k][0]), nz = out[k][1] + 0.5 * ((out[k - 1][1] + out[k + 1][1]) / 2 - out[k][1])
    if (ok(nx, nz)) out[k] = [+nx.toFixed(1), +nz.toFixed(1)]
  }
  return { pts: out, L }
}
let moved = 0, kept = 0, failed = 0, lenOld = 0, lenNew = 0
const redo = (L, li) => {
  const an = L.map((p, k) => k === 0 || k === L.length - 1 || anchored(p[0], p[1], li))
  const out = []
  let k = 0
  while (k < L.length) {
    if (an[k]) { out.push(L[k]); k++; continue }
    let e = k; while (!an[e]) e++
    const sub = L.slice(k - 1, e + 1)
    const segL = sub.reduce((s, p, q) => (q ? s + Math.hypot(p[0] - sub[q - 1][0], p[1] - sub[q - 1][1]) : 0), 0)
    const r = segL > 60 ? route(sub, li) : null
    if (r) { out.pop(); out.push(...r.pts.slice(0, -1)); moved++; lenOld += segL; lenNew += r.pts.reduce((s, p, q) => (q ? s + Math.hypot(p[0] - r.pts[q - 1][0], p[1] - r.pts[q - 1][1]) : 0), 0) }
    else { out.push(...L.slice(k, e)); if (segL > 60) failed++; else kept++ }
    k = e
  }
  return out
}
const t = Date.now()
const unkink = (L) => { for (let it = 0; it < 3; it++) for (let k = L.length - 2; k >= 1; k--) { const a = L[k - 1], b = L[k], c = L[k + 1], ax = b[0] - a[0], az = b[1] - a[1], bx = c[0] - b[0], bz = c[1] - b[1]; if ((ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1) < -0.17) L.splice(k, 1) } return L }
meta.trails.lines = V0.map((L, li) => unkink(redo(L, li)))
meta.outland.trails.lines = O0.map((L, li) => unkink(redo(L, V0.length + li)))
meta.trailsRerouted = 1
fs.writeFileSync(META, JSON.stringify(meta))
console.log(`rerouted ${moved} stretches (${(lenOld / 1000).toFixed(1)} km → ${(lenNew / 1000).toFixed(1)} km), ${failed} kept as they were (no way found), ${kept} short ones kept — ${((Date.now() - t) / 1000).toFixed(1)} s`)
