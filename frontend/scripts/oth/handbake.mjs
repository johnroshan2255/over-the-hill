// THE OUTLAND HAND-BAKED (2026-12-08 — the user: "make sure it's like the valley, like hand-baked … but don't change
// the huge hills, we still need them — make it hand-baked").
//
// The valley's ground was baked by terrain.py: its macro shape, then DROPLET EROSION (1.6 M drops at 4 m — the gullies,
// spurs and fans every hillside of it has), then the HUMMOCKS (3.3·fbm(/28) + 1.6·fbm(/11) + 5·fbm(/70)) and 420 small
// KNOLLS (4–14 m, 20–60 m across). The outland (outland.py) is noise at 8 m and nothing more: its mountains smooth
// sheets, its rock paint (which reads the slope) one grey plane down a whole face — measured (handbaked.mjs): its rock
// in runs of 203 m against the valley's 112, its relief over 12 m 99 cm against 144.
//
// This gives the outland the same two passes, on its own 8 m grid: terrainlib's erosion (ported, the same droplets —
// the valley's weights: fine on the steep and high ground, its broad shaping only on the gentle), then the valley's
// hummocks and knolls (its own numbers, its density). THE HUGE HILLS KEPT: the change is the erosion's own (a few metres;
// clamped at CAP), never a hill moved or flattened. Kept AS THEY ARE: the roads and their banks, the bridges, the
// places, the towers, the lakes, the airstrips, the box and its rim, the land's edge and its walls. Nothing steeper than
// MAX_DEG made where it wasn't (NOTHING STRETCHED — the gorges' walls).
//
//   node scripts/oth/handbake.mjs [WRITE=0] [DROPS=4000000] [CAP=14] [CAP_STEEP=40]
//
// Re-runnable: it always starts from the copy of far.bin it keeps in scripts/oth/.cache/prehand (made on its first
// run). The LAST of the outland's bakes: after outland.py / wilds.py → widen_gorges.mjs → airstrips.mjs, delete
// .cache/prehand and run it. After it: node scripts/oth/pack.mjs, node scripts/oth/events.mjs, cargo test in backend/.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ARGS = Object.fromEntries(process.argv.slice(2).filter((a) => a.includes('=')).map((a) => a.split('=')))
const OUT = path.resolve(HERE, '../../public/oth/valley')
const CACHE = path.resolve(HERE, '.cache/prehand')
const SEED = 7
const DROPS = Number(ARGS.DROPS ?? 4000000), CAP = Number(ARGS.CAP ?? 14), CAP_STEEP = Number(ARGS.CAP_STEEP ?? 40), MAX_DEG = Number(ARGS.MAX_DEG ?? 52)
const T0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)

// ------------------------------------------------------------------------------------------ terrainlib.py, ported
function hash2(ix, iz, s) {
  const v = ix * 374761393 + iz * 668265263 + (s * 144665 + 7)
  let h = ((v % 4294967296) + 4294967296) % 4294967296
  h = (h ^ (h >>> 13)) >>> 0
  h = Math.imul(h, 1274126177) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}
function gnoise(x, z, s) {
  const fx0 = Math.floor(x), fz0 = Math.floor(z), fx = x - fx0, fz = z - fz0
  const g = (dx, dz) => { const a = (hash2(fx0 + dx, fz0 + dz, s) & 1023) * (2 * Math.PI / 1024); return Math.cos(a) * (fx - dx) + Math.sin(a) * (fz - dz) }
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
  let a = g(0, 0); const b = g(1, 0); a += (b - a) * ux
  let c = g(0, 1); const d = g(1, 1); c += (d - c) * ux
  return (a + (c - a) * uz) * 1.4
}
const _C = Math.cos(0.65), _S = Math.sin(0.65)
function fbm(x, z, s, octaves, gain = 0.5, lac = 2.03) {
  let tot = 0, amp = 1, norm = 0
  for (let o = 0; o < octaves; o++) {
    tot += amp * gnoise(x, z, s + o * 101); norm += amp
    const nx = (x * _C - z * _S) * lac, nz = (x * _S + z * _C) * lac; x = nx; z = nz
    amp *= gain
  }
  return tot / norm
}
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
let rs = (SEED * 2654435761) >>> 0
const rnd = () => { rs = (rs + 0x6d2b79f5) >>> 0; let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

// ------------------------------------------------------------------------------------------------------ the land
const meta = JSON.parse(fs.readFileSync(path.join(OUT, 'meta.json'), 'utf8'))
const gf = meta.far, NF = gf.n, CF = gf.step, FAR_HALF = -gf.origin, HALF = -meta.inner.origin, PLAY = meta.outland.play
fs.mkdirSync(CACHE, { recursive: true })
if (!fs.existsSync(path.join(CACHE, 'far.bin'))) { fs.copyFileSync(path.join(OUT, 'far.bin'), path.join(CACHE, 'far.bin')); fs.writeFileSync(path.join(CACHE, 'far.json'), JSON.stringify(gf)); log(`base copy of far.bin saved to ${CACHE}`) }
const g0f = JSON.parse(fs.readFileSync(path.join(CACHE, 'far.json'), 'utf8'))
const raw = fs.readFileSync(path.join(CACHE, 'far.bin'))
const H0 = new Float64Array(NF * NF)
for (let k = 0; k < NF * NF; k++) H0[k] = g0f.min + (raw.readUInt16LE(k * 2) / 65535) * g0f.range
const xOf = (i) => -FAR_HALF + i * CF
// (the cells the bake works on: the outland's playable land and a margin — i, j from LO to HI)
const LO = Math.max(1, Math.floor((FAR_HALF - PLAY - 200) / CF)), HI = Math.min(NF - 2, Math.ceil((FAR_HALF + PLAY + 200) / CF))

// ------------------------------------------------------------------------------------------------ what stays put
const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; const t = L2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0; return Math.hypot(px - ax - t * dx, pz - az - t * dz) }
const outside = (p) => Math.max(Math.abs(p.x), Math.abs(p.z)) > HALF - 50
const bridges = meta.bridges.filter((b) => b.outland || Math.max(Math.abs(b.x0), Math.abs(b.z0)) > HALF)
const roads = meta.outland.trails.lines, roadHW = meta.outland.trails.hw
// (round things held: [x, z, r held whole, r eased out to])
const discs = []
for (const p of meta.outland.places ?? []) { const r = Math.min(p.r ?? 60, 60); discs.push([p.x, p.z, r, r + 40]) }
for (const L of meta.landmarks ?? []) if (outside(L)) { const r = (L.r || 10) + 12; discs.push([L.x, L.z, r, r + 40]) }
for (const L of meta.outland.lakes ?? []) { const x1 = L.x1 ?? L.x, z1 = L.z1 ?? L.z; for (let t = 0; t <= 1.0001; t += 0.125) discs.push([L.x + (x1 - L.x) * t, L.z + (z1 - L.z) * t, L.r + 20, L.r + 60]) }
const strips = JSON.parse(fs.readFileSync(path.resolve(HERE, '../../src/oth/airstrips.json'), 'utf8')).strips
const segs = []   // [ax, az, bx, bz, held, eased]
for (const b of bridges) segs.push([b.x0, b.z0, b.x1, b.z1, 40, 90])
for (const s of strips) { const r = (s.heading * Math.PI) / 180, ux = Math.sin(r), uz = Math.cos(r), L = s.length / 2 + 60; segs.push([s.x - ux * L, s.z - uz * L, s.x + ux * L, s.z + uz * L, s.width / 2 + 120, s.width / 2 + 200]) }
const RC = 64, rIndex = new Map(), dIndex = new Map()
const put = (m, key, v) => { const l = m.get(key); if (l) l.push(v); else m.set(key, [v]) }
for (const L of roads) for (let k = 0; k + 1 < L.length; k++) {
  const [ax, az] = L[k], [bx, bz] = L[k + 1]
  for (let cz = Math.floor((Math.min(az, bz) - 60) / RC); cz <= Math.floor((Math.max(az, bz) + 60) / RC); cz++)
    for (let cx = Math.floor((Math.min(ax, bx) - 60) / RC); cx <= Math.floor((Math.max(ax, bx) + 60) / RC); cx++) put(rIndex, cx + ',' + cz, [ax, az, bx, bz])
}
for (const d of discs) { const m = Math.ceil(d[3] / RC); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) put(dIndex, (Math.floor(d[0] / RC) + i) + ',' + (Math.floor(d[1] / RC) + j), d) }
const roadDist = (x, z) => { let d = 1e9; for (const s of rIndex.get(Math.floor(x / RC) + ',' + Math.floor(z / RC)) ?? []) d = Math.min(d, segDist(x, z, s[0], s[1], s[2], s[3])); return d }
/** 1: the land may change here … 0: it stays as it is; and how near a road (m) */
function free(x, z) {
  const e = Math.max(Math.abs(x), Math.abs(z))
  let k = smoothstep(HALF + 150, HALF + 400, e) * (1 - smoothstep(PLAY - 400, PLAY - 150, e))   // (the box's rim; the land's edge and its walls)
  if (k <= 0) return 0
  // (held whole to 12 m past the edge: a road's surface is read bilinear from the 8 m grid — samples up to 11 m off its
  //  line shape it; at + 5 m a crest moved 0.4 m under the line, trackdrive.mjs SET=outland stalled on it)
  k *= smoothstep(roadHW + 12, roadHW + 34, roadDist(x, z))
  if (k <= 0) return 0
  for (const d of dIndex.get(Math.floor(x / RC) + ',' + Math.floor(z / RC)) ?? []) { k *= smoothstep(d[2], d[3], Math.hypot(x - d[0], z - d[1])); if (k <= 0) return 0 }
  for (const s of segs) { k *= smoothstep(s[4], s[5], segDist(x, z, s[0], s[1], s[2], s[3])); if (k <= 0) return 0 }
  return k
}
const FREE = new Float32Array(NF * NF), RD = new Float32Array(NF * NF).fill(1e9)
for (let j = LO; j <= HI; j++) for (let i = LO; i <= HI; i++) { const x = xOf(i), z = xOf(j); FREE[j * NF + i] = free(x, z); RD[j * NF + i] = roadDist(x, z) }
log(`what stays put: ${discs.length} discs, ${segs.length} spans and strips, ${roads.length} roads`)

// ------------------------------------------------------------------------------------- 1. the droplets (terrain.py)
function blur1(A, lo, hi) {
  // (terrain.py's blur(a, 1): a 3-box twice, each way — over [lo, hi] only)
  const T = new Float64Array(A.length)
  for (let pass = 0; pass < 2; pass++) {
    for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) { const k = j * NF + i; T[k] = (A[k - 1] + A[k] + A[k + 1]) / 3 }
    for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) { const k = j * NF + i; A[k] = (T[k - NF] + T[k] + T[k + NF]) / 3 }
  }
}
function blurR(A, r, lo, hi) {
  const out = new Float64Array(A), T = new Float64Array(A.length), w = 2 * r + 1
  for (let pass = 0; pass < 2; pass++) {
    for (let j = lo; j <= hi; j++) { let s = 0; for (let t = -r; t <= r; t++) s += out[j * NF + Math.max(lo, Math.min(hi, lo + t))]; for (let i = lo; i <= hi; i++) { T[j * NF + i] = s / w; s += out[j * NF + Math.min(hi, i + r + 1)] - out[j * NF + Math.max(lo, i - r)] } }
    for (let i = lo; i <= hi; i++) { let s = 0; for (let t = -r; t <= r; t++) s += T[Math.max(lo, Math.min(hi, lo + t)) * NF + i]; for (let j = lo; j <= hi; j++) { out[j * NF + i] = s / w; s += T[Math.min(hi, j + r + 1) * NF + i] - T[Math.max(lo, j - r) * NF + i] } }
  }
  return out
}
function erode(H0, cell, drops, { batch = 60000, steps = 48, inertia = 0.12, cap = 1.4, minSlope = 0.02, erodeR = 0.035, depoR = 0.08, evap = 0.025, grav = 6.0 } = {}) {
  const H = new Float64Array(H0), before = new Float64Array(H0.length)
  const lo = LO + 1, hi = HI - 1
  let done = 0
  while (done < drops) {
    const N = Math.min(batch, drops - done); done += N
    for (let j = LO; j <= HI; j++) for (let i = LO; i <= HI; i++) before[j * NF + i] = H[j * NF + i]
    for (let d = 0; d < N; d++) {
      let x = lo + rnd() * (hi - lo), z = lo + rnd() * (hi - lo), dx = 0, dz = 0, vel = 1, water = 1, sed = 0
      for (let s = 0; s < steps; s++) {
        const i = x | 0, j = z | 0, fx = x - i, fz = z - j, k = j * NF + i
        const h00 = H[k], h10 = H[k + 1], h01 = H[k + NF], h11 = H[k + NF + 1]
        const gx = (h10 - h00) * (1 - fz) + (h11 - h01) * fz, gz = (h01 - h00) * (1 - fx) + (h11 - h10) * fx
        const h = (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz
        let ddx = dx * inertia - gx * (1 - inertia), ddz = dz * inertia - gz * (1 - inertia)
        let L = Math.hypot(ddx, ddz)
        if (L < 1e-9) { const a = rnd() * 2 * Math.PI; ddx = Math.cos(a); ddz = Math.sin(a); L = 1 }
        ddx /= L; ddz /= L
        const nx = x + ddx, nz = z + ddz, out = nx < lo || nx > hi || nz < lo || nz > hi
        const nxc = Math.min(hi - 0.001, Math.max(lo, nx)), nzc = Math.min(hi - 0.001, Math.max(lo, nz))
        const i2 = nxc | 0, j2 = nzc | 0, fx2 = nxc - i2, fz2 = nzc - j2, k2 = j2 * NF + i2
        const nh = (H[k2] * (1 - fx2) + H[k2 + 1] * fx2) * (1 - fz2) + (H[k2 + NF] * (1 - fx2) + H[k2 + NF + 1] * fx2) * fz2
        const dh = nh - h
        const capc = Math.max(-dh, minSlope * cell) * vel * water * cap
        const amt = sed > capc || dh > 0 ? (dh > 0 ? Math.min(dh, sed) : (sed - capc) * depoR) : -Math.min((capc - sed) * erodeR, Math.max(-dh, 0))
        sed -= amt
        H[k] += amt * (1 - fx) * (1 - fz); H[k + 1] += amt * fx * (1 - fz); H[k + NF] += amt * (1 - fx) * fz; H[k + NF + 1] += amt * fx * fz
        vel = Math.min(Math.sqrt(Math.max(vel * vel - (dh * grav) / cell, 0)), 6)
        water *= 1 - evap
        dx = ddx; dz = ddz; x = nx; z = nz
        if (out) break
      }
    }
    // (a brush: this batch's change spread over its neighbours, and clamped — no single-cell pits or spikes)
    const lim = 0.08 * cell, D = new Float64Array(H.length)
    for (let j = LO; j <= HI; j++) for (let i = LO; i <= HI; i++) { const k = j * NF + i; D[k] = Math.max(-lim, Math.min(lim, H[k] - before[k])) }
    blur1(D, LO + 1, HI - 1)
    for (let j = LO; j <= HI; j++) for (let i = LO; i <= HI; i++) { const k = j * NF + i; H[k] = before[k] + D[k] }
    if ((done / batch) % 10 === 0) log(`  ${(done / 1e6).toFixed(2)} M drops`)
  }
  return H
}
log(`the droplets: ${(DROPS / 1e6).toFixed(1)} M on ${HI - LO + 1}² cells at ${CF} m`)
const He = erode(H0, CF, DROPS, { cap: 1.8, erodeR: 0.045 })
// (the valley's weights: gullies, ridges and fans on the steep and high ground; the gentle keeps only the erosion's
//  broad shaping — on a soft slope the droplets' parallel channels read as ripples)
const Draw = new Float64Array(NF * NF)
for (let j = LO; j <= HI; j++) for (let i = LO; i <= HI; i++) { const k = j * NF + i; Draw[k] = He[k] - H0[k] }
const D1 = new Float64Array(Draw); blur1(D1, LO + 1, HI - 1)
const D4 = blurR(Draw, 4, LO, HI)
const Wfine = new Float32Array(NF * NF)
for (let j = LO + 1; j < HI; j++) for (let i = LO + 1; i < HI; i++) {
  const k = j * NF + i, sl = Math.hypot(H0[k + 1] - H0[k - 1], H0[k + NF] - H0[k - NF]) / (2 * CF)
  Wfine[k] = Math.min(1, smoothstep(0.12, 0.4, sl) + smoothstep(500, 800, H0[k]))
}

// ------------------------------------------------------------------------------- 2. the hummocks and the knolls
// (the valley's: 3.3·fbm(/28) + 5·fbm(/70) — its 1.6·fbm(/11) is under the 8 m grid: the game's load adds its own
//  there, mapPrep.roughenOutland —; 420 knolls on its 13.7 km² → the same density here)
const area = ((2 * PLAY) ** 2 - (2 * HALF) ** 2) / 1e6, NK = Math.round((420 / 13.7) * area)
const BUMP = new Float64Array(NF * NF)
for (let j = LO; j <= HI; j++) for (let i = LO; i <= HI; i++) {
  const x = xOf(i), z = xOf(j)
  BUMP[j * NF + i] = 3.3 * fbm(x / 28, z / 28, SEED + 232, 2) + 5.0 * fbm(x / 70, z / 70, SEED + 234, 2)
}
let knolls = 0
for (let n = 0; n < NK; n++) {
  const kx = (rnd() * 2 - 1) * PLAY, kz = (rnd() * 2 - 1) * PLAY, kr = 20 + rnd() * 40, kh = 4 + rnd() * 10
  if (Math.max(Math.abs(kx), Math.abs(kz)) < HALF + 250) continue
  knolls++
  const i0 = Math.max(LO, Math.floor((kx - 2 * kr + FAR_HALF) / CF)), i1 = Math.min(HI, Math.ceil((kx + 2 * kr + FAR_HALF) / CF))
  const j0 = Math.max(LO, Math.floor((kz - 2 * kr + FAR_HALF) / CF)), j1 = Math.min(HI, Math.ceil((kz + 2 * kr + FAR_HALF) / CF))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = ((xOf(i) - kx) ** 2 + (xOf(j) - kz) ** 2) / (kr * kr); BUMP[j * NF + i] += kh * Math.exp(-1.8 * q) }
}
log(`the hummocks and ${knolls} knolls`)
{
  const parts = { erosion: (k) => D1[k] * Wfine[k] + D4[k] * (1 - Wfine[k]), bump: (k) => BUMP[k] }
  for (const [name, f] of Object.entries(parts)) {
    const v = []
    for (let j = LO; j <= HI; j += 3) for (let i = LO; i <= HI; i += 3) { const k = j * NF + i; if (FREE[k] > 0.99) v.push(f(k)) }
    v.sort((a, b) => a - b)
    const q = (t) => v[Math.floor(t * (v.length - 1))].toFixed(1), rms = Math.sqrt(v.reduce((a, b) => a + b * b, 0) / v.length)
    log(`  ${name}: rms ${rms.toFixed(2)} m, mean ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)}, 1/10/50/90/99 %: ${q(0.01)} ${q(0.1)} ${q(0.5)} ${q(0.9)} ${q(0.99)}`)
  }
}

// ----------------------------------------------------------------------------------------------- 3. all together
// (the change clamped softly at CAP: the erosion's own few metres, never a hill moved; by a road no ground raised over
//  it more than 1.5 m — the sediment fans keep out of the ditches)
const OUTH = new Float64Array(H0)
let moved = 0, most = 0, sum2 = 0
for (let j = LO; j <= HI; j++) for (let i = LO; i <= HI; i++) {
  const k = j * NF + i, f = FREE[k]
  if (f <= 0) continue
  let d = D1[k] * Wfine[k] + D4[k] * (1 - Wfine[k]) + BUMP[k]
  // (the gullies cut deep where the valley's are — the steep and high ground: CAP_STEEP; what's laid down, and the
  //  gentle ground, CAP — no valley floor buried, no hill moved)
  const cap = d < 0 ? CAP + (CAP_STEEP - CAP) * Wfine[k] : CAP
  d = cap * Math.tanh(d / cap)
  if (RD[k] < 80) d = Math.min(d, 1.5 + (RD[k] / 80) * 6)
  d *= f
  OUTH[k] = H0[k] + d
  if (Math.abs(d) > 0.05) moved++
  most = Math.max(most, Math.abs(d)); sum2 += d * d
}
log(`changed: ${moved} cells, rms ${Math.sqrt(sum2 / Math.max(1, moved)).toFixed(2)} m, the most ${most.toFixed(1)} m`)

// ---------------------------------------------------------------- 4. nothing steeper than MAX_DEG where it wasn't
const TAN = Math.tan((MAX_DEG * Math.PI) / 180)
const slopeAt = (A, k) => Math.hypot(A[k + 1] - A[k - 1], A[k + NF] - A[k - NF]) / (2 * CF)
let fixes = 0
for (let pass = 0; pass < 30; pass++) {
  let n = 0
  for (let j = LO + 1; j < HI; j++) for (let i = LO + 1; i < HI; i++) {
    const k = j * NF + i
    if (FREE[k] <= 0) continue
    const s = slopeAt(OUTH, k), s0 = slopeAt(H0, k)
    if (s <= TAN || s <= s0 + 0.02) continue
    // (eased back toward where it was, by the part that made it steeper)
    const t = Math.min(1, (s - Math.max(TAN, s0)) / Math.max(1e-6, s - s0))
    for (const q of [k, k - 1, k + 1, k - NF, k + NF]) if (FREE[q] > 0) OUTH[q] -= (OUTH[q] - H0[q]) * t * 0.5
    n++
  }
  fixes += n
  if (!n) break
}
log(`steeper than ${MAX_DEG}° where it wasn't: ${fixes} cells eased back`)

// ------------------------------------------------------------------------------------------------------ the numbers
function stats(A) {
  const b = [10, 20, 30, 40, 52], c = [0, 0, 0, 0, 0]
  let t = 0, r12 = 0
  for (let j = LO + 2; j < HI - 2; j += 2) for (let i = LO + 2; i < HI - 2; i += 2) {
    const x = xOf(i), z = xOf(j), e = Math.max(Math.abs(x), Math.abs(z))
    if (e < HALF + 400 || e > PLAY - 400) continue
    const k = j * NF + i, d = (Math.atan(slopeAt(A, k)) * 180) / Math.PI
    t++; b.forEach((v, q) => { if (d > v) c[q]++ })
    const ring = (A[k - 2] + A[k + 2] + A[k - 2 * NF] + A[k + 2 * NF]) / 4 - A[k]   // (16 m)
    r12 += ring * ring
  }
  return `${b.map((v, q) => `>${v}°: ${((c[q] / t) * 100).toFixed(1)}%`).join(', ')}; relief over 16 m: rms ${(100 * Math.sqrt(r12 / t)).toFixed(0)} cm`
}
log('before:', stats(H0)); log('after: ', stats(OUTH))
// (the huge hills: the highest tops before → after)
{
  const tops = (meta.outland.peaks ?? []).slice(0, 8).map((p) => { const i = Math.round((p.x + FAR_HALF) / CF), j = Math.round((p.z + FAR_HALF) / CF); return `${p.name} ${H0[j * NF + i].toFixed(0)}→${OUTH[j * NF + i].toFixed(0)}` })
  log('the peaks:', tops.join(', '))
}
if (ARGS.WRITE === '0') { log('WRITE=0: nothing written'); process.exit(0) }
let lo = Infinity, hi = -Infinity
for (const v of OUTH) { if (v < lo) lo = v; if (v > hi) hi = v }
const buf = Buffer.alloc(NF * NF * 2)
for (let k = 0; k < NF * NF; k++) buf.writeUInt16LE(Math.round(((OUTH[k] - lo) / (hi - lo)) * 65535), k * 2)
fs.writeFileSync(path.join(OUT, 'far.bin'), buf)
meta.far = { ...gf, min: lo, range: hi - lo }
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta))
log(`wrote ${OUT}/far.bin and meta.json (far: ${lo.toFixed(1)} … ${hi.toFixed(1)} m)`)
