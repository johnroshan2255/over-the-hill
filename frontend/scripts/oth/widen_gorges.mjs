// WIDEN THE GORGES (2026-12-02, the user, on a gorge's walls: "the rock texture is too stretched — make it more wide;
// never stretch anything, even if it's wide it's okay, but stretching is not allowed in this game, that's a rule").
//
// outland.py cut its gorges with walls that "fall their 40–70 m in 10 m (as steep as an 8 m grid holds)" — ~80°: a
// wall one or two 8 m cells wide, each triangle up to 70 m tall, whatever is drawn on it smeared seven times over.
// This re-cuts them: the same gorges (outland.py's own line — the same warps, the same noise, the same seed), the same
// depth (measured off the baked land, rim to floor), the same 26 m floor — and walls no steeper than MAX_DEG, the rim's
// land lowered back from the edge. Kept as they are (the user's choice "A"): the ground under each gorge BRIDGE and
// round its two ends (an abutment — the bridges keep their span), under the ROADS, round the PLACES and the LAKES.
//
//   node scripts/oth/widen_gorges.mjs [MAX_DEG=55] [WRITE=0]
//
// Re-runnable: it always starts from the copy of far.bin it keeps in scripts/oth/.cache/prewiden (made on the first
// run). After it: node scripts/oth/pack.mjs, node scripts/oth/events.mjs (the courses), cargo test in backend/.
// No Python on the Windows laptop: the noise is ported from terrainlib.py (hash2, gnoise, fbm) — checked against
// the baked land: the cells it finds as gorge floor are the land's low cuts (the log's "floor fit").
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ARGS = Object.fromEntries(process.argv.slice(2).filter((a) => a.includes('=')).map((a) => a.split('=')))
const OUT = path.resolve(HERE, '../../public/oth/valley')
const CACHE = path.resolve(HERE, '.cache/prewiden')
const MAX_DEG = Number(ARGS.MAX_DEG ?? 52)
const SEED = 7
const T0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)

// ------------------------------------------------------------------------------------------ terrainlib.py, ported
function hash2(ix, iz, s) {
  const v = ix * 374761393 + iz * 668265263 + (s * 144665 + 7)          // (exact: |v| < 2^53)
  let h = ((v % 4294967296) + 4294967296) % 4294967296                    // (& 0xffffffff, two's complement as numpy's)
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

// ------------------------------------------------------------------------------------------------------ the land
const meta = JSON.parse(fs.readFileSync(path.join(OUT, 'meta.json'), 'utf8'))
const gf = meta.far, NF = gf.n, CF = gf.step, FAR_HALF = -gf.origin, HALF = -meta.inner.origin, PLAY = meta.outland.play
fs.mkdirSync(CACHE, { recursive: true })
if (!fs.existsSync(path.join(CACHE, 'far.bin'))) { fs.copyFileSync(path.join(OUT, 'far.bin'), path.join(CACHE, 'far.bin')); fs.writeFileSync(path.join(CACHE, 'far.json'), JSON.stringify(gf)); log(`base copy of far.bin saved to ${CACHE}`) }
const g0f = JSON.parse(fs.readFileSync(path.join(CACHE, 'far.json'), 'utf8'))
const raw = fs.readFileSync(path.join(CACHE, 'far.bin'))
const H = new Float64Array(NF * NF)
for (let k = 0; k < NF * NF; k++) H[k] = g0f.min + (raw.readUInt16LE(k * 2) / 65535) * g0f.range
const xOf = (i) => -FAR_HALF + i * CF
const hat = (x, z) => {
  const fx = Math.min(NF - 1.0001, Math.max(0, (x + FAR_HALF) / CF)), fz = Math.min(NF - 1.0001, Math.max(0, (z + FAR_HALF) / CF))
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j
  return (H[j * NF + i] * (1 - tx) + H[j * NF + i + 1] * tx) * (1 - tz) + (H[(j + 1) * NF + i] * (1 - tx) + H[(j + 1) * NF + i + 1] * tx) * tz
}

// the gorges' line, as outland.py has it: g0 on the warped coordinates; gd = |g0| / |∇g0| (np.gradient over CF)
const G0 = new Float64Array(NF * NF)
for (let j = 0; j < NF; j++) for (let i = 0; i < NF; i++) {
  const X = xOf(i), Z = xOf(j)
  const wx = X + 520 * fbm(X / 3900, Z / 3900, SEED + 11, 3) + 110 * fbm(X / 800, Z / 800, SEED + 13, 2)
  const wz = Z + 520 * fbm(X / 3900 + 5.2, Z / 3900 + 1.3, SEED + 12, 3) + 110 * fbm(X / 800 + 2.7, Z / 800, SEED + 14, 2)
  G0[j * NF + i] = gnoise(wx / 2300 + 31.7, wz / 2300 + 12.9, SEED + 41)
}
log('the gorges\' noise')
const at = (A, i, j) => A[Math.min(NF - 1, Math.max(0, j)) * NF + Math.min(NF - 1, Math.max(0, i))]
const grad = (i, j) => {
  const gx = i === 0 ? (at(G0, 1, j) - at(G0, 0, j)) / CF : i === NF - 1 ? (at(G0, i, j) - at(G0, i - 1, j)) / CF : (at(G0, i + 1, j) - at(G0, i - 1, j)) / (2 * CF)
  const gz = j === 0 ? (at(G0, i, 1) - at(G0, i, 0)) / CF : j === NF - 1 ? (at(G0, i, j) - at(G0, i, j - 1)) / CF : (at(G0, i, j + 1) - at(G0, i, j - 1)) / (2 * CF)
  return [gx, gz]
}

// (THE PORT'S CHECK: outland.py put each gorge bridge across a cell of the line, gd < 5 — the ported noise must find
//  the line there too, or it is not the same noise)
{
  const near = meta.bridges.filter((b) => b.outland).map((b) => {
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, i = Math.round((x + FAR_HALF) / CF), j = Math.round((z + FAR_HALF) / CF)
    let best = 1e9
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const [gx, gz] = grad(i + di, j + dj); best = Math.min(best, Math.abs(at(G0, i + di, j + dj)) / Math.max(Math.hypot(gx, gz), 2e-5) + Math.hypot(di, dj) * CF) }
    return best
  })
  log(`the port's check — each gorge bridge's middle from the ported line: ${near.map((d) => d.toFixed(0)).join(', ')} m`)
  if (near.some((d) => d > 30)) { log('the ported noise does not find the gorges where outland.py cut them: stopped'); process.exit(1) }
}

// ------------------------------------------------------------------------------------------------ what stays put
const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; const t = L2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0; return Math.hypot(px - ax - t * dx, pz - az - t * dz) }
const bridges = meta.bridges.filter((b) => b.outland)
const roads = meta.outland.trails.lines, roadHW = meta.outland.trails.hw
const places = meta.outland.places ?? [], lakes = meta.outland.lakes ?? []
// (a coarse index of the roads' segments: 64 m cells)
const RC = 64, rIndex = new Map()
for (const L of roads) for (let k = 0; k + 1 < L.length; k++) {
  const [ax, az] = L[k], [bx, bz] = L[k + 1]
  for (let cz = Math.floor((Math.min(az, bz) - 40) / RC); cz <= Math.floor((Math.max(az, bz) + 40) / RC); cz++)
    for (let cx = Math.floor((Math.min(ax, bx) - 40) / RC); cx <= Math.floor((Math.max(ax, bx) + 40) / RC); cx++) {
      const key = cx + ',' + cz; if (!rIndex.has(key)) rIndex.set(key, []); rIndex.get(key).push([ax, az, bx, bz])
    }
}
const roadDist = (x, z) => { let d = 1e9; for (const s of rIndex.get(Math.floor(x / RC) + ',' + Math.floor(z / RC)) ?? []) d = Math.min(d, segDist(x, z, ...s)); return d }
/** 1: the land may move here … 0: it stays as it is */
function free(x, z) {
  let k = 1
  for (const b of bridges) k = Math.min(k, smoothstep(40, 90, segDist(x, z, b.x0, b.z0, b.x1, b.z1)))     // (the span and its abutments)
  k = Math.min(k, smoothstep(roadHW + 6, roadHW + 30, roadDist(x, z)))                                  // (the roads and their banks)
  for (const p of places) k = Math.min(k, smoothstep(Math.min(p.r ?? 60, 60), Math.min(p.r ?? 60, 60) + 40, Math.hypot(x - p.x, z - p.z)))
  for (const L of lakes) { const r = L.r ?? L.rx ?? 60; k = Math.min(k, smoothstep(r + 20, r + 60, Math.hypot(x - (L.x ?? L.cx), z - (L.z ?? L.cz)))) }
  return k
}

// -------------------------------------------------------------------------------------------------- the re-cut
// (a formula — outland.py's cut swapped for a wider one — was tried first and dug a trench beside the floor: the baked
//  walls stand 8–24 m from the line, not where the formula has them, after the blur and wilds.py. So, whatever their
//  shape:) THE WALLS CUT BACK to MAX_DEG: inside each gorge's band the land is only ever LOWERED, to no higher than its
// lowest neighbour + tan(MAX_DEG) × their distance — swept over and over until nothing moves. No cell goes under a
// neighbour: no pit, no trench; the floor stays, each wall leans back from it; the band's edge and what stays put
// (bridges, roads, places, lakes) blended in.
const TAN = Math.tan(MAX_DEG * Math.PI / 180)
const BAND = 120                                                     // (m from the line: the cut back reaches no further)
const band = new Float32Array(NF * NF)                               // (1 in a gorge's band … 0 out of it — and × free)
const inGorge = new Uint8Array(NF * NF)
const depth = new Float32Array(NF * NF)                              // (the gorge's own depth there: the most a cell is lowered)
let gorgeCells = 0, kept = 0
for (let j = 1; j < NF - 1; j++) for (let i = 1; i < NF - 1; i++) {
  const x = xOf(i), z = xOf(j), edge = Math.max(Math.abs(x), Math.abs(z))
  if (edge < HALF + 250 || edge > PLAY + 400) continue
  const [gx, gz] = grad(i, j), n = Math.hypot(gx, gz)
  if (n < 2e-5) continue
  const g = G0[j * NF + i], gd = Math.abs(g) / n
  if (gd > BAND) continue
  // (is there a cut here — the line's floor well under the land ±40 m out from it: outland.py's gmask not 0)
  const ux = gx / n, uz = gz / n, sg = Math.sign(g) || 1
  const cx = x - sg * gd * ux, cz = z - sg * gd * uz
  const D = (hat(cx + 40 * ux, cz + 40 * uz) + hat(cx - 40 * ux, cz - 40 * uz)) / 2 - hat(cx, cz)
  if (D < 12) continue
  gorgeCells++; inGorge[j * NF + i] = 1; depth[j * NF + i] = D
  const f = free(x, z)
  if (f < 1) kept++
  band[j * NF + i] = f * (1 - smoothstep(BAND - 30, BAND, gd))
}
// the sweeps: L = min(L, L[neighbour] + TAN × d), over the band's cells only (8 neighbours, forward then back)
const L = new Float64Array(H)
const NB = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]].map(([di, dj]) => [di, dj, TAN * CF * Math.hypot(di, dj)])
let pass = 0, changed = 1
while (changed && pass < 400) {
  changed = 0; pass++
  const fwd = pass % 2 === 1
  for (let jj = 1; jj < NF - 1; jj++) {
    const j = fwd ? jj : NF - 1 - jj
    for (let ii = 1; ii < NF - 1; ii++) {
      const i = fwd ? ii : NF - 1 - ii, k = j * NF + i
      if (band[k] <= 0) continue
      let m = L[k], floorK = H[k] - depth[k]      // (never under the gorge's own depth: the gorge widened, not the mountain beside it cut)
      for (const [di, dj, rise] of NB) { const v = L[k + dj * NF + di] + rise; if (v < m) m = v }
      if (m < floorK) m = floorK
      if (m < L[k] - 1e-6) { L[k] = m; changed++ }
    }
  }
}
// WHAT STAYS PUT AS AN ANCHOR (a road along a rim kept up while the land beside it fell 60 m made a NEW cliff by the
// road): every cell that doesn't move — out of the band, or held (free under ½) — and the land round it may fall away
// from it no steeper than MAX_DEG either: U = max(U, U[neighbour] − tan × d) swept over the band, the cut never under it
const fixed = (k) => band[k] < 0.5
const U = new Float64Array(NF * NF).fill(-Infinity)
for (let k = 0; k < NF * NF; k++) if (fixed(k)) U[k] = H[k]
let upass = 0, uchanged = 1
while (uchanged && upass < 400) {
  uchanged = 0; upass++
  const fwd = upass % 2 === 1
  for (let jj = 1; jj < NF - 1; jj++) {
    const j = fwd ? jj : NF - 1 - jj
    for (let ii = 1; ii < NF - 1; ii++) {
      const i = fwd ? ii : NF - 1 - ii, k = j * NF + i
      if (fixed(k)) continue
      let m = U[k]
      for (const [di, dj, rise] of NB) { const v = U[k + dj * NF + di] - rise; if (v > m) m = v }
      if (m > U[k] + 1e-6) { U[k] = m; uchanged++ }
    }
  }
}
const OUTH = new Float64Array(H)
let moved = 0, deepest = 0
for (let k = 0; k < NF * NF; k++) {
  if (fixed(k)) continue
  const v = Math.min(H[k], Math.max(L[k], U[k]))
  OUTH[k] = v
  if (v - H[k] < -0.05) moved++
  if (v - H[k] < deepest) deepest = v - H[k]
}
log(`the gorges: ${gorgeCells} cells in their bands, ${moved} lowered (the most ${(-deepest).toFixed(1)} m; ${pass} sweeps), ${kept} held by a bridge, road, place or lake; walls ≤ ${MAX_DEG}°`)

// how steep the outland is now (the playable part outside the box)
function steep(A, only) {
  const bins = [45, 55, 65, 75], c = [0, 0, 0, 0]; let t = 0
  for (let j = 1; j < NF - 1; j++) for (let i = 1; i < NF - 1; i++) {
    const x = xOf(i), z = xOf(j), e = Math.max(Math.abs(x), Math.abs(z)); if (e < HALF || e > PLAY || (only && !only[j * NF + i])) continue
    const d = Math.atan(Math.hypot((A[j * NF + i + 1] - A[j * NF + i - 1]) / (2 * CF), (A[(j + 1) * NF + i] - A[(j - 1) * NF + i]) / (2 * CF))) * 180 / Math.PI
    t++; bins.forEach((b, k) => { if (d > b) c[k]++ })
  }
  return bins.map((b, k) => `>${b}°: ${(c[k] / t * 100).toFixed(2)}%`).join(', ')
}
log('the outland — before:', steep(H)); log('the outland — after: ', steep(OUTH))
log('the gorges — before:', steep(H, inGorge)); log('the gorges — after: ', steep(OUTH, inGorge))
{ const movable = new Uint8Array(NF * NF), held = new Uint8Array(NF * NF); for (let k = 0; k < NF * NF; k++) if (inGorge[k]) { if (fixed(k)) held[k] = 1; else movable[k] = 1 }
  log('  of which free to move — after:', steep(OUTH, movable)); log('  of which held (bridges, roads, places, lakes) — after:', steep(OUTH, held)) }

// (PROFILE=1: a cross-section through a few gorges, before → after — the walls' shape, to see what the re-cut did)
if (ARGS.PROFILE === '1') {
  let shown = 0
  for (let j = 300; j < NF - 300 && shown < 3; j += 37) for (let i = 300; i < NF - 300 && shown < 3; i += 1) {
    const x = xOf(i), z = xOf(j), e = Math.max(Math.abs(x), Math.abs(z)); if (e < HALF + 1200 || e > PLAY - 300) continue
    const [gx, gz] = grad(i, j), n = Math.hypot(gx, gz); if (n < 2e-5) continue
    const gd = Math.abs(G0[j * NF + i]) / n; if (gd > 6) continue
    const ux = gx / n, uz = gz / n, D = (hat(x + 32 * ux, z + 32 * uz) + hat(x - 32 * ux, z - 32 * uz)) / 2 - hat(x, z); if (D < 20) continue
    if (free(x, z) < 1) continue
    shown++
    const after = (px, pz) => { const fx = (px + FAR_HALF) / CF, fz = (pz + FAR_HALF) / CF, ii = fx | 0, jj = fz | 0, tx = fx - ii, tz = fz - jj; return (OUTH[jj * NF + ii] * (1 - tx) + OUTH[jj * NF + ii + 1] * tx) * (1 - tz) + (OUTH[(jj + 1) * NF + ii] * (1 - tx) + OUTH[(jj + 1) * NF + ii + 1] * tx) * tz }
    const row = []
    for (let t = -96; t <= 96; t += 8) row.push(`${t}:${hat(x + t * ux, z + t * uz).toFixed(0)}→${after(x + t * ux, z + t * uz).toFixed(0)}`)
    log(`gorge at (${x.toFixed(0)}, ${z.toFixed(0)}) across (${ux.toFixed(3)}, ${uz.toFixed(3)}), depth ${D.toFixed(0)} m — across it (m from the line: height before→after):
  ${row.join('  ')}`)
  }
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
