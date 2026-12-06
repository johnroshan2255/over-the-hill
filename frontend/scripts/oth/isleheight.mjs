// isleheight.mjs — THE ISLAND'S GROUND FROM THE USER'S HEIGHTMAP (2026-12-05 — the user: "our island is not looking
// good. i will give u a height map and an example image … make the terrain like this in the heightmap"):
// scripts/oth/isle_heightmap.png — the user's: a grey render of an island seen from the SOUTH, tilted (the far side up
// the picture, a height lifting a point up the picture too), brighter = higher — un-tilted here into a plan grid:
//   each of its island's pixels (grey ≥ B0 — the black is the lake; the corner's sparkle left out) has a height by its
//   grey (TOP × ((grey − B0) / (255 − B0))^GAM metres over the lake), and stands in plan at
//     u = (x − cx) / PX,   v = (y / PX + COS × h) / SIN   (m — PX the pixels a metre across, the view ~38° down)
//   splatted into 1 m cells (the mean of what falls in each), the gaps the tilt left (the backs of the ridges) filled
//   from their neighbours; THE FAR SIDE the picture can't show (behind the peak's skyline) given a flank falling from
//   it to the water; brought to 2 m cells, softened once, and NO SLOPE OVER 50° (NOTHING STRETCHED: the highs lowered
//   until it holds — the cliffs cut back as the gorges' are).
// Then isles.json's DESIGN on it: the RIVER (a least-cost channel cut under the lake's level, filled with its water),
//   the PADS levelled, the ROADS (A* over the ground, smoothed to no bend under MINR, graded ≤ GMAX, their beds cut and
//   filled) and the CLIMB traced along the contours round the peak onto its plate (`trace`: its grade, its bends' least
//   radius); the slopes clamped again round all of it.
// Out: src/oth/isleGrid.ts — the grid (base64): per cell the height over the lake ((H / 1024) − 16 m, u16) and the
//   signed distance to the water (m + 128, u8 — the river's counted), the roads' points and the river's line — isle.ts
//   reads them all; and a picture to look at (PREVIEW=out.png). Then `node scripts/oth/events.mjs` (the king's course).
//   node scripts/oth/isleheight.mjs        env: PREVIEW (a PNG: the plan, shaded, the steep grey, contours every 5 m)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = path.join(here, 'isle_heightmap.png'), OUT = path.join(here, '../../src/oth/isleGrid.ts')
const B0 = 44, TOP = Number(process.env.TOP || 37), GAM = 1.15, PX = 945 / 440, SIN = 0.62, COS = 0.785, MAXSLOPE = 50
const CELL = 2
const T0 = Date.now(), lap = (w) => process.env.LAPS && console.log(`  [${((Date.now() - T0) / 1000).toFixed(1)} s] ${w}`)

const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' })
const page = await browser.newPage()
const img = await page.evaluate(async (b64) => {
  const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode()
  const c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0)
  const d = x.getImageData(0, 0, im.width, im.height).data, g = []
  for (let i = 0; i < d.length; i += 4) g.push(Math.round((d[i] + d[i + 1] + d[i + 2]) / 3))
  return { w: im.width, h: im.height, g }
}, fs.readFileSync(SRC).toString('base64'))

// ---- the picture SOFTENED first (a Gaussian, σ = SIGMA px): its grey carries the render's fine erosion and shading —
// ±2 m a pixel, half a metre apart: read as height it was a washboard (0° to 52° every few metres); the ground's own
// shape is the picture's large forms, not its grain
const SIGMA = Number(process.env.SIGMA || 4)
{
  const r = Math.ceil(SIGMA * 2.5), K = []
  for (let k = -r; k <= r; k++) K.push(Math.exp(-(k * k) / (2 * SIGMA * SIGMA)))
  const W = img.w, Hh = img.h, a = Float32Array.from(img.g), b = new Float32Array(a.length)
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { let s2 = 0, c = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx < 0 || xx >= W) continue; s2 += a[y * W + xx] * K[k + r]; c += K[k + r] } b[y * W + x] = s2 / c }
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { let s2 = 0, c = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy < 0 || yy >= Hh) continue; s2 += b[yy * W + x] * K[k + r]; c += K[k + r] } a[y * W + x] = s2 / c }
  img.soft = a
}
lap("the island's pixels → ")
// ---- the island's pixels → plan (1 m cells)
const hOf = (b) => TOP * Math.pow(Math.max(0, (b - B0) / (255 - B0)), GAM)
const isLand = (x, y, b) => b >= B0 - 8 && !(x > 1000 && y > 400) && y > 30
let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9
const pts = []
for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
  const b = img.g[y * img.w + x]
  if (!isLand(x, y, b)) continue
  const h = hOf(Math.max(B0, img.soft[y * img.w + x])), u = (x - img.w / 2) / PX, v = (y / PX + COS * h) / SIN
  pts.push(u, v, h)
  minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v)
}
// (centred: the middle of what the picture shows, the far flank's room added north)
const FAR = 60, cu = (minU + maxU) / 2, cv = (minV - FAR + maxV) / 2
const HW = Math.ceil((maxU - minU) / 2 + 40), HH = Math.ceil((maxV - minV + FAR) / 2 + 40)
const n1u = 2 * HW + 1, n1v = 2 * HH + 1, sum = new Float32Array(n1u * n1v), cnt = new Uint16Array(n1u * n1v)
for (let k = 0; k < pts.length; k += 3) {
  const i = Math.round(pts[k] - cu + HW), j = Math.round(pts[k + 1] - cv + HH)
  if (i < 0 || j < 0 || i >= n1u || j >= n1v) continue
  sum[j * n1u + i] += pts[k + 2]; cnt[j * n1u + i]++
}
// the land: the hit cells CLOSED (grown 4 m and shrunk back: the tilt's gaps between hits are land) and no hole left
// inside it (the water reached from the grid's edge is the lake; the rest is land); a speck under 20 m² dropped
const h1 = new Float32Array(n1u * n1v).fill(NaN)
for (let q = 0; q < h1.length; q++) if (cnt[q]) h1[q] = sum[q] / cnt[q]
const dist1 = (inside, M) => {
  const D = new Float32Array(n1u * n1v).fill(1e6)
  for (let q = 0; q < D.length; q++) if (!!M[q] === inside) D[q] = 0
  const st = [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]]
  for (let j = 0; j < n1v; j++) for (let i = 0; i < n1u; i++) { const q = j * n1u + i; for (const [a, b, w] of st) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < n1u) D[q] = Math.min(D[q], D[y * n1u + x] + w) } }
  for (let j = n1v - 1; j >= 0; j--) for (let i = n1u - 1; i >= 0; i--) { const q = j * n1u + i; for (const [a, b, w] of st) { const x = i - a, y = j - b; if (x >= 0 && x < n1u && y < n1v) D[q] = Math.min(D[q], D[y * n1u + x] + w) } }
  return D
}
const hitM = new Uint8Array(n1u * n1v); for (let q = 0; q < hitM.length; q++) hitM[q] = cnt[q] ? 1 : 0
const grown = dist1(true, hitM), land = new Uint8Array(n1u * n1v)
for (let q = 0; q < land.length; q++) land[q] = grown[q] <= 4 ? 1 : 0
const back = dist1(false, land)
for (let q = 0; q < land.length; q++) land[q] = back[q] > 4 ? 1 : 0
for (let q = 0; q < land.length; q++) if (cnt[q]) land[q] = 1
{ // the holes
  const sea = new Uint8Array(n1u * n1v), st = []
  for (let i = 0; i < n1u; i++) st.push(i, (n1v - 1) * n1u + i)
  for (let j = 0; j < n1v; j++) st.push(j * n1u, j * n1u + n1u - 1)
  while (st.length) { const q = st.pop(); if (sea[q] || land[q]) continue; sea[q] = 1; const i = q % n1u; if (i > 0) st.push(q - 1); if (i < n1u - 1) st.push(q + 1); if (q >= n1u) st.push(q - n1u); if (q + n1u < sea.length) st.push(q + n1u) }
  for (let q = 0; q < land.length; q++) if (!sea[q]) land[q] = 1
  // the specks
  const seen = new Uint8Array(n1u * n1v)
  for (let q0 = 0; q0 < land.length; q0++) {
    if (!land[q0] || seen[q0]) continue
    const comp = [], st2 = [q0]; seen[q0] = 1
    while (st2.length) { const q = st2.pop(); comp.push(q); const i = q % n1u; for (const o of [i > 0 ? q - 1 : -1, i < n1u - 1 ? q + 1 : -1, q - n1u, q + n1u]) if (o >= 0 && o < land.length && land[o] && !seen[o]) { seen[o] = 1; st2.push(o) } }
    if (comp.length < 20) for (const q of comp) land[q] = 0
  }
}
// fill the gaps' heights from their neighbours (passes of the mean of the known round them)
for (let pass = 0; pass < 200; pass++) {
  let left = 0
  for (let j = 1; j < n1v - 1; j++) for (let i = 1; i < n1u - 1; i++) {
    const q = j * n1u + i
    if (!land[q] || !Number.isNaN(h1[q])) continue
    let s = 0, c = 0
    for (const o of [-1, 1, -n1u, n1u, -n1u - 1, -n1u + 1, n1u - 1, n1u + 1]) if (!Number.isNaN(h1[q + o])) { s += h1[q + o]; c++ }
    if (c) h1[q] = s / c; else left++
  }
  if (!left) break
}
// THE FAR SIDE (what the picture can't show — the peak's back, the west hill's): from each column's high ground a flank
// north at ~35° (an ENVELOPE carried north, a metre at a time): over the lake past the skyline, and over the skyline's
// own band (its dark, anti-aliased rim read as low ground under a 45 m peak) — never into the land the picture shows
const SKY = 22, FLANK = 0.7
for (let i = 0; i < n1u; i++) {
  let j0 = -1
  for (let j = 0; j < n1v; j++) if (land[j * n1u + i]) { j0 = j; break }
  if (j0 < 0) continue
  let env = 0
  for (let j = Math.min(n1v - 1, j0 + 60); j >= 0; j--) {
    const q = j * n1u + i, h = land[q] && !Number.isNaN(h1[q]) ? h1[q] : 0
    env = Math.max(h, env - FLANK)
    if (j < j0 + SKY && env > h + 0.05 && env > 0.6) { h1[q] = env; land[q] = 1 }
  }
}
// (the far flank's columns joined: a column's own run differs from its neighbour's — softened across)
lap("to 2 m cells")
// ---- to 2 m cells
const nu = Math.floor(n1u / CELL), nv = Math.floor(n1v / CELL), H = new Float32Array(nu * nv), L = new Uint8Array(nu * nv)
for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
  let s = 0, c = 0, l = 0
  for (let b = 0; b < CELL; b++) for (let a = 0; a < CELL; a++) { const q = (j * CELL + b) * n1u + i * CELL + a; if (land[q]) { l++; if (!Number.isNaN(h1[q])) { s += h1[q]; c++ } } }
  L[j * nu + i] = l * 2 >= CELL * CELL ? 1 : 0
  H[j * nu + i] = c ? s / c : 0
}
// a lone cell of water inside the land (a pixel's gap) is land; a lone cell of land out in the water, water
for (let j = 1; j < nv - 1; j++) for (let i = 1; i < nu - 1; i++) {
  const q = j * nu + i, k = L[q - 1] + L[q + 1] + L[q - nu] + L[q + nu]
  if (!L[q] && k >= 3) L[q] = 1
  else if (L[q] && k === 0) L[q] = 0
}
// softened once (3 × 3), the water's cells at the lake's level
const blur = (A) => { const B = new Float32Array(A.length); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { let s = 0, c = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= nu || y >= nv) continue; const w = a === 0 && b === 0 ? 4 : a === 0 || b === 0 ? 2 : 1; s += (L[y * nu + x] ? A[y * nu + x] : 0) * w; c += w } B[j * nu + i] = s / c } return B }
let G = H
for (let k = 0; k < Number(process.env.BLURS || 2); k++) G = blur(G)
for (let q = 0; q < G.length; q++) if (!L[q]) G[q] = 0
// ---- the cells' coordinates: u = U0 + i × CELL, v = V0 + j × CELL (even metres: the world's 2 m grid's nodes, the
// island's middle on one) — cropped at the end
let U0 = -2 * Math.floor(nu / 2), V0 = -2 * Math.floor(nv / 2)
const Uc = (i) => U0 + i * CELL, Vc = (j) => V0 + j * CELL
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const N8 = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, 1, Math.SQRT2]]
// the signed distance to the shore (m: + out in the water, − in on the land) — a chamfer, both ways
const signedDist = (M) => {
  const sd = (inside) => {
    const D = new Float32Array(nu * nv).fill(1e6)
    for (let q = 0; q < D.length; q++) if (!!M[q] !== inside) D[q] = 0
    const st = [[-1, 0, 1], [0, -1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2]]
    for (let r = 0; r < 2; r++) {
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * nu + i; for (const [a, b, w] of st) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < nu) D[q] = Math.min(D[q], D[y * nu + x] + w) } }
      for (let j = nv - 1; j >= 0; j--) for (let i = nu - 1; i >= 0; i--) { const q = j * nu + i; for (const [a, b, w] of st) { const x = i - a, y = j - b; if (x >= 0 && x < nu && y < nv) D[q] = Math.min(D[q], D[y * nu + x] + w) } }
    }
    return D
  }
  const Din = sd(true), Dout = sd(false), S = new Float32Array(nu * nv)
  for (let q = 0; q < S.length; q++) S[q] = M[q] ? -(Din[q] - 0.5) * CELL : (Dout[q] - 0.5) * CELL
  return S
}
const at = (A, u, v) => {
  const x = (u - U0) / CELL, y = (v - V0) / CELL, i = Math.max(0, Math.min(nu - 2, Math.floor(x))), j = Math.max(0, Math.min(nv - 2, Math.floor(y)))
  const fx = Math.max(0, Math.min(1, x - i)), fy = Math.max(0, Math.min(1, y - j)), q = j * nu + i
  return (A[q] * (1 - fx) + A[q + 1] * fx) * (1 - fy) + (A[q + nu] * (1 - fx) + A[q + nu + 1] * fx) * fy
}
const segDist = (u, v, ax, av, bx, bv) => { const dx = bx - ax, dv = bv - av, l2 = dx * dx + dv * dv || 1e-9, t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - av) * dv) / l2)); return [Math.hypot(u - ax - t * dx, v - av - t * dv), t] }
const chaikin = (P, k) => { let A = P; for (let r = 0; r < k; r++) { const B = [A[0]]; for (let i = 0; i + 1 < A.length; i++) { const [a, b] = [A[i], A[i + 1]]; B.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]) } B.push(A.at(-1)); A = B } return A }
const resample = (L, step) => {
  const out = [L[0]]
  let carry = 0
  for (let i = 0; i + 1 < L.length; i++) {
    const [ax, az] = L[i], [bx, bz] = L[i + 1], d = Math.hypot(bx - ax, bz - az)
    let t = step - carry
    for (; t <= d; t += step) out.push([ax + ((bx - ax) * t) / d, az + ((bz - az) * t) / d])
    carry = d - (t - step)
  }
  const e = L.at(-1), o = out.at(-1)
  if (Math.hypot(e[0] - o[0], e[1] - o[1]) > step * 0.3) out.push(e); else out[out.length - 1] = e
  return out
}

const D = JSON.parse(fs.readFileSync(path.join(here, '../../src/oth/isles.json'), 'utf8')).valley
const ROADHW = 3.3, GMAX = 0.12, BANK = 46, MINR = 13
lap("THE LAND LIFTED")
// ---- THE LAND LIFTED: its floor 2 m over the lake, eased in over 14 m from the shore (the beaches where they were)
{
  const S0 = signedDist(L)
  for (let q = 0; q < G.length; q++) if (L[q]) G[q] = Math.max(0.35, G[q] + 2 * ss(0, 14, -S0[q]))
}
// ---- THE STEEPEST (MAXSLOPE): the higher of two cells lowered till the step holds (the water's edge counts at 0.35 m)
const lowerOnly = (maxDeg, skip) => {
  const lim = CELL * Math.tan((maxDeg * Math.PI) / 180)
  for (let pass = 0; pass < 300; pass++) {
    let moved = 0
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const q = j * nu + i
      if (!L[q] || skip?.[q]) continue
      let lo = Infinity
      for (const [a, b, w] of N8) {
        const x = i + a, y = j + b
        const o = x < 0 || y < 0 || x >= nu || y >= nv || !L[y * nu + x] ? 0.35 : G[y * nu + x]
        lo = Math.min(lo, o + lim * w)
      }
      if (G[q] > lo + 1e-3) { G[q] = lo; moved++ }
    }
    if (!moved) break
  }
}
lowerOnly(MAXSLOPE)

lap("THE RIVER (")
// ---- THE RIVER (the user's picture's dark channel by the east ridge — "Winding Pass"): the lowest way between its two
// mouths (a cell's cost climbs with its height), smoothed, its bed cut RIVER_BED under the lake's level (the lake's own
// water fills it: mapPrep's waterOwner floods every cell under the level its shore reaches) — wadeable — its banks ~1 in 2
const RIVER_BED = -0.8, RIVER_HW = Number(D.riverHW ?? 5)
const W = new Uint8Array(nu * nv)
let river = []
if (D.river) {
  const cellOf = ([u, v]) => [Math.round((u - U0) / CELL), Math.round((v - V0) / CELL)]
  const [si, sj] = cellOf(D.river[0]), [ti, tj] = cellOf(D.river.at(-1))
  const dist = new Float64Array(nu * nv).fill(Infinity), prev = new Int32Array(nu * nv).fill(-1)
  const heap = []
  const push = (q, d) => { heap.push([d, q]); let k = heap.length - 1; while (k) { const p2 = (k - 1) >> 1; if (heap[p2][0] <= heap[k][0]) break; [heap[p2], heap[k]] = [heap[k], heap[p2]]; k = p2 } }
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m } } return top }
  dist[sj * nu + si] = 0; push(sj * nu + si, 0)
  while (heap.length) {
    const [d, q] = pop()
    if (d > dist[q]) continue
    if (q === tj * nu + ti) break
    const i = q % nu, j = (q / nu) | 0
    for (const [a, b, w] of N8) {
      const x = i + a, y = j + b
      if (x < 0 || y < 0 || x >= nu || y >= nv) continue
      const o = y * nu + x, h = G[o], c = d + w * (L[o] ? 1 + 0.5 * h * h : 400)
      if (c < dist[o]) { dist[o] = c; prev[o] = q; push(o, c) }
    }
  }
    const P = []
  for (let q = tj * nu + ti; q >= 0; q = prev[q]) P.push([Uc(q % nu), Vc((q / nu) | 0)])
  P.reverse()
  lap(`river traced ${P.length}`)
  river = resample(chaikin(resample(P, 10), 3), 3)
  lap(`river ${river.length}`)
  // cut: the bed within RIVER_HW, the banks from it out to RIVER_HW + 2 + 0.5 × the cut (only ever lowered)
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const u = Uc(i), v = Vc(j), q = j * nu + i
    let d = Infinity
    for (let k = 0; k + 1 < river.length; k++) {
      const [a, b] = river[k], [c, e] = river[k + 1]
      if (Math.abs(u - a) > 40 || Math.abs(v - b) > 40) continue
      d = Math.min(d, segDist(u, v, a, b, c, e)[0])
    }
    if (d === Infinity) continue
    const reach = RIVER_HW + 3 + 1.6 * Math.max(0, G[q] - RIVER_BED)
    if (d > reach) continue
    const y = d <= RIVER_HW ? RIVER_BED : RIVER_BED + (G[q] - RIVER_BED) * ss(RIVER_HW, reach, d)
    if (L[q] && y < G[q]) G[q] = y
    if (d <= RIVER_HW + 0.5) W[q] = 1
  }
}

lap("THE PADS")
// ---- THE PADS, level: the bridge's landing (at the deck's 1.6 m), the hut's, the wreck's, THE PEAK's plate (Lookout
// Peak — the co-op KING OF THE HILL's ring: its top `hill.top`, topR m round)
const fixed = new Uint8Array(nu * nv)
const pad = (u0, v0, r0, r1, y) => {
  if (y === undefined) { let s2 = 0, c = 0; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) if (Math.hypot(Uc(i) - u0, Vc(j) - v0) < r0) { s2 += G[j * nu + i]; c++ } y = s2 / c }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const q = j * nu + i, d = Math.hypot(Uc(i) - u0, Vc(j) - v0)
    if (d >= r1 || !L[q] || W[q]) continue
    const w = 1 - ss(r0, r1, d)
    G[q] += (y - G[q]) * w
    if (d < r0) fixed[q] = 1
  }
  return y
}
pad(D.landing[0], D.landing[1], 8, 15, 1.6)
pad(D.hill.u, D.hill.v, D.hill.topR, D.hill.topR + 6, D.hill.top)
for (const [u, v, r0, r1, y] of D.pads ?? []) pad(u, v, r0, r1, y)

lap("THE ROADS (")
// ---- THE ROADS (isles.json's roads: each through its points, its way between two found here): the cheapest way at
// most GMAX (12 %) up or down the ground as it stands, in 16 headings, turning ≤ 22.5° a ~4 m step (no corner tighter
// than ~10 m), off the water, the shore's 4 m and the steepest ground, its cost the length × (1 + 8 × the grade + 3 ×
// the ground's cross-fall²) + a turn's; then smoothed (Chaikin) to points every 3 m, its PROFILE the ground's eased and
// held to GMAX, and GRADED: its bed at the profile within ROADHW + 0.8, its banks easing back over 2 + 1.3 × the cut
const DIRS = [[2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [-1, 2], [-2, 2], [-2, 1], [-2, 0], [-2, -1], [-2, -2], [-1, -2], [0, -2], [1, -2], [2, -2], [2, -1]]
let Sx = signedDist(L.map((l, q) => (l && !W[q] ? 1 : 0)))
const slopeAt = (i, j) => { const q = j * nu + i; if (i < 1 || j < 1 || i >= nu - 1 || j >= nv - 1) return 0; return Math.hypot(G[q + 1] - G[q - 1], G[q + nu] - G[q - nu]) / (2 * CELL) }
const roadOut = []
const findWay = (A, B, d0) => {
  const ci = (u) => Math.round((u - U0) / CELL), cj = (v) => Math.round((v - V0) / CELL)
  const si = ci(A[0]), sj = cj(A[1]), ti = ci(B[0]), tj = cj(B[1])
  const best = new Float64Array(nu * nv * 16).fill(Infinity), prev = new Int32Array(nu * nv * 16).fill(-1)
  const heap = []
  const push = (s2, f, g) => { heap.push([f, g, s2]); let k = heap.length - 1; while (k) { const p2 = (k - 1) >> 1; if (heap[p2][0] <= heap[k][0]) break; [heap[p2], heap[k]] = [heap[k], heap[p2]]; k = p2 } }
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m } } return top }
  const hcost = (i, j) => Math.hypot(i - ti, j - tj) * CELL
  for (let d = 0; d < 16; d++) {
    if (d0 !== undefined && Math.min((d - d0 + 16) % 16, (d0 - d + 16) % 16) > 1) continue
    const s2 = (sj * nu + si) * 16 + d
    best[s2] = 0; push(s2, hcost(si, sj), 0)
  }
  let goal = -1, near = 1e9, nearAt = null, pops = 0
  while (heap.length) {
    const [, g, s2] = pop()
    if (g > best[s2]) continue
    const d = s2 % 16, q = (s2 - d) / 16, i = q % nu, j = (q / nu) | 0
    pops++; const hd = Math.hypot(i - ti, j - tj) * CELL; if (hd < near) { near = hd; nearAt = [Uc(i), Vc(j)] }
    if (Math.hypot(i - ti, j - tj) * CELL <= 3) { goal = s2; break }
    for (const dd of [-1, 0, 1]) {
      const nd = (d + dd + 16) % 16, [a, b] = DIRS[nd], x = i + a, y = j + b
      if (x < 1 || y < 1 || x >= nu - 1 || y >= nv - 1) continue
      const o = y * nu + x, m = (j + (b >> 1)) * nu + i + (a >> 1)
      const nearEnds = Math.min(Math.hypot(x - si, y - sj), Math.hypot(x - ti, y - tj)) * CELL < 12
      if (!L[o] || W[o] || W[m] || (!nearEnds && (Sx[o] > -5 || slopeAt(x, y) > 0.9))) continue
      const len = Math.hypot(a, b) * CELL, gr = Math.abs(G[o] - G[q]) / len
      if (gr > 0.3) continue
      const tu = a / Math.hypot(a, b), tv = b / Math.hypot(a, b), gx = (G[o + 1] - G[o - 1]) / (2 * CELL), gz = (G[o + nu] - G[o - nu]) / (2 * CELL), cross = Math.abs(-tv * gx + tu * gz)
      const c = g + len * (1 + 8 * gr + 60 * Math.max(0, gr - GMAX) + 3 * cross * cross) + (dd ? 1.2 : 0)
      const n2 = o * 16 + nd
      if (c < best[n2]) { best[n2] = c; prev[n2] = s2; push(n2, c + hcost(x, y), c) }
    }
  }
  if (goal < 0) { console.log(`    (no way: ${pops} states, nearest ${near.toFixed(0)} m at ${nearAt})`); return null }
  const P = []
  for (let s2 = goal; s2 >= 0; s2 = prev[s2]) { const q = (s2 - (s2 % 16)) / 16; P.push([Uc(q % nu), Vc((q / nu) | 0)]) }
  P.reverse()
  P[0] = [A[0], A[1]]; P[P.length - 1] = [B[0], B[1]]
  return { P, d: goal % 16 }
}
const grade = (pts, prof) => {
  const want = new Map()
  for (let k = 0; k + 1 < pts.length; k++) {
    const [a, b] = pts[k], [c, e] = pts[k + 1]
    const cut = Math.max(Math.abs(prof[k] - at(G, a, b)), Math.abs(prof[k + 1] - at(G, c, e))), reach = ROADHW + 0.8 + 2 + 1.3 * cut
    const i0 = Math.max(0, Math.floor((Math.min(a, c) - reach - U0) / CELL)), i1 = Math.min(nu - 1, Math.ceil((Math.max(a, c) + reach - U0) / CELL))
    const j0 = Math.max(0, Math.floor((Math.min(b, e) - reach - V0) / CELL)), j1 = Math.min(nv - 1, Math.ceil((Math.max(b, e) + reach - V0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = j * nu + i
      if (!L[q] || W[q]) continue
      const [d, t] = segDist(Uc(i), Vc(j), a, b, c, e)
      if (d > reach) continue
      const y = prof[k] + (prof[k + 1] - prof[k]) * t, w = 1 - ss(ROADHW + 0.8, reach, d)
      const was = want.get(q)
      if (!was || w > was[1]) want.set(q, [y, w, d <= ROADHW + 0.8])
    }
  }
  for (const [q, [y, w, bed]] of want) { if (fixed[q] && !bed) continue; G[q] += (y - G[q]) * w; if (bed) fixed[q] = 1 }
}
// THE CLIMB (a road given `trace`: up the hill — the peak): it winds round the hill's middle ON ITS CONTOURS — at
// each bearing (from its first point's, turning `turn` rad one way or the other) the radius where the ground (softened:
// the picture's grain left out) stands at the road's height there, its height rising EVENLY with the distance driven —
// eased in from its first point, the radii smoothed (no bend tighter than the hill allows), never inside the plate's
// ring (topR + 9) — then on into the plate. Of every turn and way tried, the one with the least cut and fill, off the
// water by a bank's width, no steeper than `grade`
const soft = (() => { let A = G; for (let k = 0; k < 4; k++) A = blur(A); return A })
const traceClimb = (R) => {
  const Gs = soft(), [su, sv] = R.pts[0], y0 = at(G, su, sv), top = D.hill.top, [hu, hv] = [D.hill.u, D.hill.v], gmax = R.trace.grade
  const a0 = Math.atan2(sv - hv, su - hu), r0 = Math.hypot(su - hu, sv - hv), rMin = D.hill.topR + 9
  // (never nearer the plate than its bank needs: the road's edge to the plate's at ≤ ~42° — a loop passing under it)
  const contourR = (th, y) => { const c = Math.cos(th), sn = Math.sin(th), r0b = Math.max(rMin, D.hill.topR + ROADHW + 2 + (top - y) / 0.9); for (let r = 110; r > r0b; r -= 1) if (at(Gs, hu + c * r, hv + sn * r) >= y && at(Sx, hu + c * r, hv + sn * r) < -2) return r; return r0b }
  let best = null
  for (const dir of [-1, 1]) for (let turn = 2.5; turn <= 9; turn += 0.1) {
    const K = 360, th = [], y = []
    for (let k = 0; k <= K; k++) { th.push(a0 + dir * turn * (k / K)); y.push(y0 + ((top - y0) * k) / K) }
    let P, S2 = 0
    for (let it = 0; it < 3; it++) {
      let r = th.map((t, k) => contourR(t, y[k]))
      // (never wider than where it starts: the contour of its foot lies further out — it swung back from the junction in a hairpin)
      r = r.map((x, k) => r0 + (Math.min(x, r0) - r0) * ss(0, 0.12, k / K))
      for (let m = 0; m < 60; m++) { const z = r.slice(); for (let k = 1; k < K; k++) z[k] = 0.25 * r[k - 1] + 0.5 * r[k] + 0.25 * r[k + 1]; r = z }
      P = th.map((t, k) => [hu + Math.cos(t) * r[k], hv + Math.sin(t) * r[k]])
      const sl = [0]; for (let k = 1; k <= K; k++) sl.push(sl[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]))
      S2 = sl[K]
      for (let k = 0; k <= K; k++) y[k] = y0 + ((top - y0) * sl[k]) / S2
    }
    if ((top - y0) / S2 > gmax) continue
    let e2 = 0, emax = 0, wet = 0
    for (let k = 0; k <= K; k++) {
      const e = Math.abs(at(Gs, P[k][0], P[k][1]) - y[k]); e2 += e * e; emax = Math.max(emax, e)
      if (at(Sx, P[k][0], P[k][1]) > -(ROADHW + 3 + y[k] / 0.9)) wet++
    }
    const rms = Math.sqrt(e2 / (K + 1)), score = rms + 0.3 * emax + 20 * wet + 0.002 * S2
    if (!best || score < best.score) best = { score, P, dir, turn, S2, emax, rms, wet }
  }
  const B = best
  B.P.push([hu, hv])
  console.log(`  (the climb: turning ${B.dir > 0 ? '+' : '−'}${B.turn.toFixed(1)} rad on the contours: ${B.S2.toFixed(0)} m at ${((100 * (top - y0)) / B.S2).toFixed(1)} %, the ground ${B.rms.toFixed(1)} m off it (at most ${B.emax.toFixed(1)}), ${B.wet} points near the water)`)
  return B.P
}
for (const R of process.env.NOROADS ? [] : D.roads ?? []) {
  let way = [], d0
  if (R.trace) way = traceClimb(R)
  else for (let k = 0; k + 1 < R.pts.length; k++) {
    lap(`  ${R.name} ${k}`)
    const f = findWay(R.pts[k], R.pts[k + 1])
    if (!f) { const q = (u, v) => { const i = Math.round((u - U0) / CELL), j = Math.round((v - V0) / CELL), o = j * nu + i; return `L ${L[o]} W ${W[o]} S ${Sx[o].toFixed(1)} h ${G[o].toFixed(1)} slope ${slopeAt(i, j).toFixed(2)} fixed ${fixed[o]}` }; console.log('  from:', q(...R.pts[k]), ' to:', q(...R.pts[k + 1])) }
    if (!f) throw new Error(`no way for the road "${R.name}" from ${R.pts[k]} to ${R.pts[k + 1]}`)
    way.push(...(k ? f.P.slice(1) : f.P)); d0 = f.d
  }
  lap(`  found ${R.name}`)
  // (smoothed until no bend is tighter than ~MINR m — the way's corners and the climb's kinks eased; the ends kept)
  let pts = resample(chaikin(resample(way, 6), 3), 3)
  const minR = (P) => { let m = Infinity; for (let k = 1; k + 1 < P.length; k++) { const a = Math.atan2(P[k][1] - P[k - 1][1], P[k][0] - P[k - 1][0]), b = Math.atan2(P[k + 1][1] - P[k][1], P[k + 1][0] - P[k][0]), d = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); m = Math.min(m, Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) / Math.max(1e-6, d)) } return m }
  // (only where a bend is too tight, and round it: a spiral smoothed all over shrinks — the climb lost 40 % of its length)
  const radAt = (P, k) => { if (k < 1 || k + 1 >= P.length) return Infinity; const a = Math.atan2(P[k][1] - P[k - 1][1], P[k][0] - P[k - 1][0]), b = Math.atan2(P[k + 1][1] - P[k][1], P[k + 1][0] - P[k][0]), d = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); return Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) / Math.max(1e-6, d) }
  const MR = R.trace ? (R.trace.minR ?? MINR) : MINR
  for (let it = 0; it < 600 && minR(pts) < MR; it++) {
    const q = pts.map((x) => x.slice())
    for (let k = 1; k + 1 < pts.length; k++) {
      let tight = false
      for (let m = k - 3; m <= k + 3; m++) if (radAt(pts, m) < MR) tight = true
      if (tight) for (const c of [0, 1]) q[k][c] = pts[k][c] + 0.5 * ((pts[k - 1][c] + pts[k + 1][c]) / 2 - pts[k][c])
    }
    pts = it % 10 === 9 ? resample(q, 3) : q
  }
  // the profile: the ground's, eased (±4 points), held to GMAX (both ways, eased again, a few rounds); its ends the ground's
  const s = [0]; for (let k = 1; k < pts.length; k++) s.push(s[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]))
  const g0 = pts.map(([u, v]) => at(G, u, v))
  let y = g0.map((_, k) => { let a = 0, c = 0; for (let m = Math.max(0, k - 4); m <= Math.min(g0.length - 1, k + 4); m++) { a += g0[m]; c++ } return a / c })
  const n = y.length
  if (R.trace) { y = s.map((x) => g0[0] + ((D.hill.top - g0[0]) * Math.min(1, x / s[n - 7])) ) }
  const cellQ = ([u, v]) => Math.round((v - V0) / CELL) * nu + Math.round((u - U0) / CELL)
  const pin0 = fixed[cellQ(pts[0])], pin1 = fixed[cellQ(pts[n - 1])]
  y[0] = g0[0]; y[n - 1] = g0[n - 1]
  for (let r = 0; r < (R.trace ? 0 : 30); r++) {
    for (let k = 1; k < n; k++) y[k] = Math.min(y[k - 1] + GMAX * (s[k] - s[k - 1]), Math.max(y[k - 1] - GMAX * (s[k] - s[k - 1]), y[k]))
    for (let k = n - 2; k >= 0; k--) y[k] = Math.min(y[k + 1] + GMAX * (s[k + 1] - s[k]), Math.max(y[k + 1] - GMAX * (s[k + 1] - s[k]), y[k]))
    if (pin0) y[0] = g0[0]
    if (pin1) y[n - 1] = g0[n - 1]
    if (r < 29) { const z = y.slice(); for (let k = 1; k < n - 1; k++) z[k] = 0.25 * y[k - 1] + 0.5 * y[k] + 0.25 * y[k + 1]; y = z }
  }
  grade(pts, y)
  let gm = 0, cm = 0; for (let k = 1; k < n; k++) gm = Math.max(gm, Math.abs(y[k] - y[k - 1]) / (s[k] - s[k - 1])); for (let k = 0; k < n; k++) cm = Math.max(cm, Math.abs(y[k] - g0[k]))
  console.log(`  road "${R.name}": ${s[n - 1].toFixed(0)} m, the tightest bend ${minR(pts).toFixed(0)} m, ${y[0].toFixed(1)} → ${y[n - 1].toFixed(1)} m, steepest ${(gm * 100).toFixed(1)} %, the most cut / filled ${cm.toFixed(1)} m`)
  roadOut.push({ name: R.name, pts: pts.map(([u, v], k) => [+u.toFixed(2), +v.toFixed(2), +y[k].toFixed(2)]) })
}

lap("NO SLOPE OVER BANK")
// ---- NO SLOPE OVER BANK° round what's fixed (the roads' beds, the pads, the water): every other cell, nearest first,
// held within the limit of its neighbours already settled — lowered over a cutting, raised under a fill
{
  const lim = CELL * Math.tan((BANK * Math.PI) / 180)
  const order = new Float32Array(nu * nv).fill(Infinity), done = new Uint8Array(nu * nv), q0 = []
  for (let q = 0; q < order.length; q++) if (fixed[q] || W[q] || !L[q]) { order[q] = 0; done[q] = 1; q0.push(q) }
  let front = q0
  for (let ring = 1; front.length; ring++) {
    const next = []
    for (const q of front) {
      const i = q % nu, j = (q / nu) | 0
      for (const [a, b] of N8) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= nu || y >= nv) continue; const o = y * nu + x; if (order[o] === Infinity) { order[o] = ring; next.push(o) } }
    }
    for (const q of next) {
      const i = q % nu, j = (q / nu) | 0
      let lo = -Infinity, hi = Infinity
      for (const [a, b, w] of N8) {
        const x = i + a, y = j + b
        if (x < 0 || y < 0 || x >= nu || y >= nv) continue
        const o = y * nu + x
        if (!done[o]) continue
        const h = L[o] ? G[o] : 0.35
        lo = Math.max(lo, h - lim * w); hi = Math.min(hi, h + lim * w)
      }
      G[q] = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, G[q]))
      done[q] = 1
    }
    for (const q of next) done[q] = 1
    front = next
  }
}
// (… and relaxed both ways a few rounds: two settled sides close together — a road passing under the plate — left a
//  cell between them that the first pass couldn't fit)
{
  const lim = CELL * Math.tan(((BANK + 1.5) * Math.PI) / 180)
  for (let pass = 0; pass < 200; pass++) {
    let moved = 0
    for (let j = 1; j < nv - 1; j++) for (let i = 1; i < nu - 1; i++) {
      const q = j * nu + i
      if (!L[q] || W[q] || fixed[q]) continue
      let lo = -Infinity, hi = Infinity
      for (const [a, b, w] of N8) { const o = (j + b) * nu + i + a, h = L[o] ? G[o] : 0.35; lo = Math.max(lo, h - lim * w); hi = Math.min(hi, h + lim * w) }
      const y = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, G[q]))
      if (Math.abs(y - G[q]) > 1e-3) { G[q] = y; moved++ }
    }
    if (!moved) break
  }
}

// ---- the shore as it stands: the land the river's water isn't on; the lake's cells its bank (1 in 2.4 down), the
// river's its cut bed
const Lw = L.map((l, q) => (l && !W[q] && G[q] > 0 ? 1 : 0))
const S = signedDist(Lw)
for (let q = 0; q < G.length; q++) if (!L[q]) G[q] = Math.max(-12.5, 0.35 - 0.42 * S[q])
// the steepest anywhere (for the log): the land's, cell to cell
let steep = 0, steepAt = null
for (let j = 0; j < nv; j++) for (let i = 0; i + 1 < nu; i++) { const q = j * nu + i; for (const o of [q + 1, q + nu]) { if (o >= G.length || !Lw[q] || !Lw[o]) continue; const st = Math.abs(G[o] - G[q]) / CELL; if (st > steep) { steep = st; steepAt = [Uc(i), Vc(j), fixed[q], fixed[o], G[q].toFixed(1), G[o].toFixed(1)] } } }
if (Math.atan(steep) > (BANK + 3) * Math.PI / 180) { console.log('  (the steepest at', steepAt.join(' '), ')'); if (process.env.NB) { const i0 = (steepAt[0] - U0) / CELL, j0 = (steepAt[1] - V0) / CELL; for (let j = j0 - 3; j <= j0 + 3; j++) { let r = ''; for (let i = i0 - 3; i <= i0 + 3; i++) r += (G[j * nu + i].toFixed(1) + (fixed[j * nu + i] ? '*' : ' ')).padStart(7); console.log(r) } } }

lap("cropped to the land")
// ---- cropped to the land and its bank (30 m out), even
let ia = nu, ib = 0, ja = nv, jb = 0
for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) if (S[j * nu + i] < 30) { ia = Math.min(ia, i); ib = Math.max(ib, i); ja = Math.min(ja, j); jb = Math.max(jb, j) }
ia = Math.max(0, ia - 1); ja = Math.max(0, ja - 1); ib = Math.min(nu - 1, ib + 1); jb = Math.min(nv - 1, jb + 1)
const cu2 = ib - ia + 1, cv2 = jb - ja + 1
const hb = new Uint16Array(cu2 * cv2), sb = new Uint8Array(cu2 * cv2)
let top = -99, topAt = [0, 0]
for (let j = 0; j < cv2; j++) for (let i = 0; i < cu2; i++) {
  const q = (j + ja) * nu + i + ia, o = j * cu2 + i
  hb[o] = Math.max(0, Math.min(65535, Math.round((G[q] + 16) * 1024)))
  sb[o] = Math.max(0, Math.min(255, Math.round(S[q] + 128)))
  if (G[q] > top) { top = G[q]; topAt = [Uc(i + ia), Vc(j + ja)] }
}
const gU0 = Uc(ia), gV0 = Vc(ja)
// (the grid's packing — isle.ts grid() unpacks it: H in 1/64 m from −16 m, as changes; S as changes mod 256)
function packH(hb) {
  const out = []; let prev = 0
  for (const x of hb) { const q = Math.round(x / 16), d = q - prev; if (d >= -127 && d <= 127) out.push(d & 255); else out.push(128, q & 255, q >> 8); prev = q }
  return Buffer.from(out).toString('base64')
}
function packS(sb) { const out = Buffer.alloc(sb.length); for (let i = 0; i < sb.length; i++) out[i] = (sb[i] - (i ? sb[i - 1] : 0)) & 255; return out.toString('base64') }
const ts = `// GENERATED by scripts/oth/isleheight.mjs from scripts/oth/isle_heightmap.png (the user's heightmap, 2026-12-05) and
// isles.json's design (the river, the pads, the roads' points) — do not edit: run it again. The island's ground: ${cu2} × ${cv2}
// cells of ${CELL} m, cell (i, j) at the island's local (u, v) = (u0 + ${CELL} i, v0 + ${CELL} j), row by row from −v (north) — H: the
// height over the lake's level in 1/64 m from −16 m, each cell as the CHANGE from the one before (a signed byte; 0x80 then
// the value's own two bytes, little-endian, where the change won't fit); S: the signed distance to the water's edge (m +
// 128: over 128 in the water — the lake's or the river's —, under it on the land), each the change from the one before
// (mod 256). Delta-coded so the download gzips to ~38 kB (it ships twice: the map's worker and the game — 2026-12-05). The highest ${top.toFixed(1)} m at (${topAt.join(', ')}).
// ROADS: each the island's road (outland kind) as graded, its points (u, v, the bed's height over the lake) every ~3 m.
// RIVER: the river's centre line (u, v), its bed ${RIVER_BED} m, half width ${RIVER_HW} m.
export const ISLE_GRID = { nu: ${cu2}, nv: ${cv2}, cell: ${CELL}, u0: ${gU0}, v0: ${gV0}, top: ${top.toFixed(2)}, topAt: [${topAt.join(', ')}] as [number, number] }
export const ISLE_H = '${packH(hb)}'
export const ISLE_S = '${packS(sb)}'
export const ISLE_ROADS: { name: string; pts: [number, number, number][] }[] = ${JSON.stringify(roadOut)}
export const ISLE_RIVER: [number, number][] = ${JSON.stringify(river.map(([u, v]) => [+u.toFixed(1), +v.toFixed(1)]))}
`
fs.writeFileSync(OUT, ts)
let landN = 0; for (const l of Lw) landN += l
console.log(`${cu2} × ${cv2} cells of ${CELL} m from (${gU0}, ${gV0}), land ${((landN * CELL * CELL) / 1e4).toFixed(1)} ha, the top ${top.toFixed(1)} m at ${topAt.join(', ')}, the steepest ${((Math.atan(steep) * 180) / Math.PI).toFixed(1)}°, the river ${river.length * 3} m → ${path.relative(process.cwd(), OUT)} (${(ts.length / 1024).toFixed(0)} kB)`)

// ---- a picture: shaded from the north-west, the steep (≥ 33°) grey, contours every 5 m, the water blue
if (process.env.PREVIEW) {
  const b64 = await page.evaluate((nu, nv, G, L, cell) => {
    const c = new OffscreenCanvas(nu * 2, nv * 2), x = c.getContext('2d'), im = x.createImageData(nu * 2, nv * 2)
    for (let j = 0; j < nv * 2; j++) for (let i = 0; i < nu * 2; i++) {
      const a = Math.min(nu - 2, i >> 1), b = Math.min(nv - 2, j >> 1), q = b * nu + a, o = (j * nu * 2 + i) * 4
      if (!L[q]) { im.data.set([60, 90, 130, 255], o); continue }
      const dx = (G[q + 1] - G[q]) / cell, dz = (G[q + nu] - G[q]) / cell, sl = Math.atan(Math.hypot(dx, dz)) * 180 / Math.PI
      const shade = Math.max(0.35, Math.min(1.3, 0.85 - (dx + dz) * 0.9))
      let col = sl > 33 ? [140, 135, 128] : [90 + G[q] * 1.5, 140 + G[q], 70]
      if (Math.floor(G[q] / 5) !== Math.floor(G[q + 1] / 5) || Math.floor(G[q] / 5) !== Math.floor(G[q + nu] / 5)) col = [40, 50, 30]
      im.data.set([col[0] * shade, col[1] * shade, col[2] * shade, 255], o)
    }
    x.putImageData(im, 0, 0)
    return c.convertToBlob().then((bl) => bl.arrayBuffer()).then((ab) => { let s = ''; const u = new Uint8Array(ab); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s) })
  }, nu, nv, Array.from(G), Array.from(L), CELL)
  fs.writeFileSync(process.env.PREVIEW, Buffer.from(b64, 'base64'))
}
await browser.close()
