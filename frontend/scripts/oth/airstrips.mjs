// THE AIRSTRIPS' GROUND (docs/AIRSTRIPS.md — 2026-12-02, the user: "a smooth place where you can land a plane properly
// and take off properly"): each strip of src/oth/airstrips.json planed into the outland's heights (far.bin, 8 m).
//
// Along a strip, ONE straight plane — fitted to the land along its middle (its own grade kept), level across — and every
// grid point under the strip (and a cell past its edges and ends) put ON it: the ground is triangles between the grid's
// points, and points on one plane make flat triangles — no bump for a wheel, the physics' heightfield the same. Round
// it the land eased back to its own over SIDE m (a bench where it's cut into a slope, never a wall); the roads held where
// they are (a shoulder never lifts or sinks one).
//
//   node scripts/oth/airstrips.mjs [WRITE=0] [SIDE=30]
//
// Re-runnable: it always starts from the copy of far.bin it keeps in scripts/oth/.cache/prestrips (made on its first
// run). After ANY outland bake: widen_gorges.mjs (delete .cache/prewiden first), then delete .cache/prestrips and run
// this. After it: node scripts/oth/pack.mjs, node scripts/oth/events.mjs, cargo test in backend/.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ARGS = Object.fromEntries(process.argv.slice(2).filter((a) => a.includes('=')).map((a) => a.split('=')))
const OUT = path.resolve(HERE, '../../public/oth/valley')
const CACHE = path.resolve(HERE, '.cache/prestrips')
const SIDE0 = Number(ARGS.SIDE ?? 30), SIDE_MAX = 140, SLOPE = Number(ARGS.SLOPE ?? 0.21) // (the eased sides: 30 m at least, ≤ 12° at their steepest)
const STRIPS = JSON.parse(fs.readFileSync(path.resolve(HERE, '../../src/oth/airstrips.json'), 'utf8')).strips
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// ------------------------------------------------------------------------------------------------------ the land
const meta = JSON.parse(fs.readFileSync(path.join(OUT, 'meta.json'), 'utf8'))
const gf = meta.far, NF = gf.n, CF = gf.step, FAR_HALF = -gf.origin, HALF = -meta.inner.origin
fs.mkdirSync(CACHE, { recursive: true })
if (!fs.existsSync(path.join(CACHE, 'far.bin'))) { fs.copyFileSync(path.join(OUT, 'far.bin'), path.join(CACHE, 'far.bin')); fs.writeFileSync(path.join(CACHE, 'far.json'), JSON.stringify(gf)); console.log(`base copy of far.bin saved to ${CACHE}`) }
const g0 = JSON.parse(fs.readFileSync(path.join(CACHE, 'far.json'), 'utf8'))
const raw = fs.readFileSync(path.join(CACHE, 'far.bin'))
const H = new Float64Array(NF * NF)
for (let k = 0; k < NF * NF; k++) H[k] = g0.min + (raw.readUInt16LE(k * 2) / 65535) * g0.range
const OUTH = Float64Array.from(H)
const xOf = (i) => i * CF - FAR_HALF
const hat = (x, z) => {
  const fx = Math.min(NF - 1.0001, Math.max(0, (x + FAR_HALF) / CF)), fz = Math.min(NF - 1.0001, Math.max(0, (z + FAR_HALF) / CF))
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j
  return (H[j * NF + i] * (1 - tx) + H[j * NF + i + 1] * tx) * (1 - tz) + (H[(j + 1) * NF + i] * (1 - tx) + H[(j + 1) * NF + i + 1] * tx) * tz
}
// the roads (the valley's tracks and the outland's) — their half width and the segments near the strips
const roadHW = meta.outland?.trails?.hw ?? meta.trails.hw
const segs = []
for (const L of [...meta.trails.lines, ...(meta.outland?.trails?.lines ?? [])]) for (let i = 0; i + 1 < L.length; i++) segs.push([L[i][0], L[i][1], L[i + 1][0], L[i + 1][1]])
const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; const t = L2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0; return Math.hypot(px - ax - t * dx, pz - az - t * dz) }

for (const s of STRIPS) {
  if (Math.abs(s.x) < HALF && Math.abs(s.z) < HALF) throw new Error(`${s.name}: in the box — its heights are height.bin's, not handled here`)
  const r = (s.heading * Math.PI) / 180, ux = Math.sin(r), uz = Math.cos(r), vx = uz, vz = -ux
  const L = s.length, W = s.width
  // THE PLANE: the land along the middle, fitted (least squares) — h(u) = h0 + k·u, level across
  const pts = []
  for (let u = -L / 2; u <= L / 2; u += 4) pts.push([u, hat(s.x + ux * u, s.z + uz * u)])
  const mu = pts.reduce((q, [u]) => q + u, 0) / pts.length, mh = pts.reduce((q, [, h]) => q + h, 0) / pts.length
  const k = pts.reduce((q, [u, h]) => q + (u - mu) * (h - mh), 0) / pts.reduce((q, [u]) => q + (u - mu) ** 2, 0)
  const h0 = mh - k * mu, plane = (u) => h0 + k * u
  // the core (on the plane): the strip, a cell past its edges and its ends — every triangle under its surface (to ±19 m,
  // its fade into the ground — Airstrips.ts FADE_HW, 28 m, and a grid cell more) flat
  const CU = L / 2 + 22, CV = W / 2 + 21, R = Math.hypot(CU + SIDE_MAX, CV + SIDE_MAX)
  // THE SIDES AS WIDE AS THE CUT NEEDS (2026-12-02, the user: "the sides look like they suddenly came … proper
  // transition, no stretching"): the eased side as wide as the deepest cut or fill round the core asks, so no shoulder is
  // steeper than SLOPE (a smoothstep's steepest is 1.5 × its rise over its run): a 15 m cut eases over ~110 m, not 30 —
  // a gentle bench the land's own bumps come back on (mapPrep roughenOutland: off on ground over ~24°), grass on it, never
  // a smooth grey ramp. ONE width round the strip (a width point by point jumped between neighbours: walls, 2026-12-02);
  // where the cut is shallow the wide easing changes little — the land there is near the plane already
  let deep = 0
  for (let k = 0; k < 400; k++) {
    const t = k / 400, per = 2 * (2 * CU + 2 * CV), d0 = t * per
    const [bu, bv] = d0 < 2 * CU ? [-CU + d0, -CV] : d0 < 2 * CU + 2 * CV ? [CU, -CV + d0 - 2 * CU] : d0 < 4 * CU + 2 * CV ? [CU - (d0 - 2 * CU - 2 * CV), CV] : [-CU, CV - (d0 - 4 * CU - 2 * CV)]
    deep = Math.max(deep, Math.abs(hat(s.x + ux * bu + vx * bv, s.z + uz * bu + vz * bv) - plane(Math.max(-CU, Math.min(CU, bu)))))
  }
  const SIDE = Math.max(SIDE0, Math.min(SIDE_MAX, (1.5 * deep) / SLOPE))
  const near = segs.filter(([ax, az, bx, bz]) => segDist(s.x, s.z, ax, az, bx, bz) < R + 60)
  let cut = 0, fill = 0, n = 0
  const i0 = Math.max(0, Math.floor((s.x - R + FAR_HALF) / CF)), i1 = Math.min(NF - 1, Math.ceil((s.x + R + FAR_HALF) / CF))
  const j0 = Math.max(0, Math.floor((s.z - R + FAR_HALF) / CF)), j1 = Math.min(NF - 1, Math.ceil((s.z + R + FAR_HALF) / CF))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = xOf(i), z = xOf(j), dx = x - s.x, dz = z - s.z, u = dx * ux + dz * uz, v = dx * vx + dz * vz
    const ou = Math.max(0, Math.abs(u) - CU), ov = Math.max(0, Math.abs(v) - CV), out = Math.hypot(ou, ov)
    if (out >= SIDE) continue
    // (the plane past the ends: held at the end's height — the approach's land is the land's own past the shoulder)
    const target = plane(Math.max(-CU, Math.min(CU, u)))
    let t = smoothstep(0, SIDE, out)
    // (a road crossing the eased side moves WITH it — held at its own height it stood a wall beside the cut, 65°: the
    //  sides are gentle, ≤ 12°, a road takes that; its grade is checked below)
    const kk = j * NF + i, before = H[kk]
    OUTH[kk] = target * (1 - t) + before * t
    if (out === 0) { const d = OUTH[kk] - before; cut = Math.max(cut, -d); fill = Math.max(fill, d); n++ }
  }
  // the steepest shoulder as graded (an 8 m cell's rise, round the strip out to its sides' reach)
  let steep = 0
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const x = xOf(i), z = xOf(j), dx = x - s.x, dz = z - s.z, u = dx * ux + dz * uz, v = dx * vx + dz * vz
    if (Math.abs(u) <= CU && Math.abs(v) <= CV) continue
    const kk = j * NF + i, gx = (OUTH[kk + 1] - OUTH[kk - 1]) / (2 * CF), gz = (OUTH[kk + NF] - OUTH[kk - NF]) / (2 * CF), g0x = (H[kk + 1] - H[kk - 1]) / (2 * CF), g0z = (H[kk + NF] - H[kk - NF]) / (2 * CF)
    if (Math.abs(OUTH[kk] - H[kk]) > 0.3) { const a = Math.atan(Math.hypot(gx, gz)) * 57.3 - Math.atan(Math.hypot(g0x, g0z)) * 57.3; if (a > steep) { steep = a; let rd = 1e9; for (const sg of near) rd = Math.min(rd, segDist(x, z, ...sg)); s._steepAt = `(u ${u.toFixed(0)}, v ${v.toFixed(0)}, road ${rd.toFixed(0)} m, moved ${(OUTH[kk] - H[kk]).toFixed(1)} m)` } }
  }
  // the roads near it as graded: their steepest grade along them (before → after)
  let roadWas = 0, roadNow = 0
  for (const [ax, az, bx, bz] of near) {
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 8))
    for (let q = 0; q < n; q++) {
      const x0 = ax + ((bx - ax) * q) / n, z0 = az + ((bz - az) * q) / n, x1 = ax + ((bx - ax) * (q + 1)) / n, z1 = az + ((bz - az) * (q + 1)) / n, d = l / n
      const dx0 = x0 - s.x, dz0 = z0 - s.z; if (Math.hypot(Math.max(0, Math.abs(dx0 * ux + dz0 * uz) - CU), Math.max(0, Math.abs(dx0 * vx + dz0 * vz) - CV)) > SIDE_MAX) continue
      const hO = (x, z) => H[Math.round((z + FAR_HALF) / CF) * NF + Math.round((x + FAR_HALF) / CF)], hN = (x, z) => OUTH[Math.round((z + FAR_HALF) / CF) * NF + Math.round((x + FAR_HALF) / CF)]
      roadWas = Math.max(roadWas, Math.abs(hO(x1, z1) - hO(x0, z0)) / Math.max(d, CF)); roadNow = Math.max(roadNow, Math.abs(hN(x1, z1) - hN(x0, z0)) / Math.max(d, CF))
    }
  }
  if (near.length) console.log(`  (the roads by it: steepest ${(roadWas * 100).toFixed(0)} % → ${(roadNow * 100).toFixed(0)} %)`)
  // the approaches as graded: the land under a 1:12 climb for 800 m past each end?
  const ends = [-1, 1].map((sg) => {
    const eh = plane(sg * L / 2)
    for (let d = 25; d <= 800; d += 25) { const x = s.x + ux * sg * (L / 2 + d), z = s.z + uz * sg * (L / 2 + d); if (hat(x, z) > eh + d / 12 + 4) return `blocked ${d} m out` }
    return 'clear'
  })
  s._grade = k; s._ends = ends
  console.log(`  (its steepest graded shoulder ${steep.toFixed(0)}° over the land's own slope there ${s._steepAt ?? ''})`)
  console.log(`  (its sides eased over ${SIDE.toFixed(0)} m — the deepest cut / fill round it ${deep.toFixed(1)} m)`)
  console.log(`${s.name.padEnd(17)} (${s.look}) grade ${(k * 100).toFixed(2)} % (${k > 0 ? 'rising' : 'falling'} toward heading ${s.heading}°), h ${plane(-L / 2).toFixed(1)} → ${plane(L / 2).toFixed(1)} m · cut ≤ ${cut.toFixed(1)} m, fill ≤ ${fill.toFixed(1)} m (${n} points on the plane) · the −end ${ends[0]}, the +end ${ends[1]}`)
}

if (ARGS.WRITE === '0') { console.log('WRITE=0: nothing written'); process.exit(0) }
let lo = Infinity, hi = -Infinity
for (const v of OUTH) { if (v < lo) lo = v; if (v > hi) hi = v }
const buf = Buffer.alloc(NF * NF * 2)
for (let k = 0; k < NF * NF; k++) buf.writeUInt16LE(Math.round(((OUTH[k] - lo) / (hi - lo)) * 65535), k * 2)
fs.writeFileSync(path.join(OUT, 'far.bin'), buf)
meta.far = { ...gf, min: lo, range: hi - lo }
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta))
console.log(`wrote ${OUT}/far.bin and meta.json (far: ${lo.toFixed(1)} … ${hi.toFixed(1)} m)`)
