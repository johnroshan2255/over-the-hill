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
// places, the towers, the lakes, the airstrips, the box and its rim, the land's edge and its walls — and THE WARDENS'
// COUNTRY as the saves know it (public/oth/valley/wardens.pk — src/oth/wardenRec.ts: the plan recorded on the ground before
// this bake): its towns and lanes, every site, keep and piece on the ground it was planned on. Nothing steeper than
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
import zlib from 'node:zlib'
import { decodeWardens } from '../../src/oth/wardenRec.ts'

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
// THE WARDENS' COUNTRY (wardens.pk — 2026-12-08, the user: keep the old sites): the plan was made on this file's ground
// before the bake; every piece's height is that ground's. Held whole to WH m past each piece's, keep's, town's and
// lane's footprint — the drawn ground there is read bilinear from the 8 m grid, nodes up to 11 m off shape it — then
// eased back over WE m. Rasterised straight into a hold (88 000 pieces: too many to test cell by cell). WHOLD=0: not
// held (as the first bake, 8ccd533).
const WH = 12, WE = 30
// THE HIDDEN VALES (mapPrep.carveVales) as they were found on that ground — the plan dresses these two: pinned in
// meta.outland.valesAt (x, z, the mouth's x, z, the floor), and the ground they're cut into held whole (the hollow's
// cut reads ±200 m; the ravine's, 60 m round its line), so the load cuts them as before
const VALES_AT = [[3856, -3952, 3975.999491025411, -3744.1536092359497, 221.1667539231202], [4944, 5712, 4943.9991184307755, 5951.999999998381, 181.19911544340738]]
const WREC = decodeWardens(new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(OUT, 'wardens.pk')))))
if (ARGS.WHOLD === '0') { delete meta.outland.valesAt; delete meta.outland.knollCells; delete meta.outland.knollsAt; delete meta.outland.wardensAt; delete meta.outland.secretsAt }
else {
  const HOLD = new Float32Array(NF * NF).fill(1)
  const hold = (x, z, r) => {
    const R = r + WH + WE, i0 = Math.max(LO, Math.floor((x - R + FAR_HALF) / CF)), i1 = Math.min(HI, Math.ceil((x + R + FAR_HALF) / CF))
    const j0 = Math.max(LO, Math.floor((z - R + FAR_HALF) / CF)), j1 = Math.min(HI, Math.ceil((z + R + FAR_HALF) / CF))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * NF + i, f = smoothstep(r + WH, r + WH + WE, Math.hypot(xOf(i) - x, xOf(j) - z))
      if (f < HOLD[k]) HOLD[k] = f
    }
  }
  const P = WREC.plan, out = (x, z) => Math.max(Math.abs(x), Math.abs(z)) > HALF - 60
  let n = 0
  for (const [x, z, r] of WREC.flat) if (out(x, z)) { hold(x, z, r); n++ }
  for (const [x, z, r] of P.keep) if (out(x, z)) { hold(x, z, r + 4); n++ }
  for (const s of P.sites) if (out(s.x, s.z)) { hold(s.x, s.z, s.r ?? 10); n++ }
  for (const q of P.pieces) if (out(q.x, q.z)) { hold(q.x, q.z, Math.hypot(q.sx, q.sz) * 0.5); n++ }
  for (const c of P.cols) if (out(c.x, c.z)) { hold(c.x, c.z, Math.hypot(c.hx, c.hz)); n++ }
  for (const [L] of WREC.alleys) for (const [x, z] of L) if (out(x, z)) hold(x, z, 4)
  for (const [x, z, ex, ez] of VALES_AT) {
    hold(x, z, 200 - WH)
    for (let t = 0; t <= 1.0001; t += 1 / 24) hold(x + (ex - x) * t, z + (ez - z) * t, 80 - WH)
  }
  // (… and THE STRIPS' WAYS IN — each strip's glide slope is read from the ground under its approach, 2 km out
  //  (Airstrips.glideSlope): the hand-bake raised a rise 300 m short of Blackwater Strip, its way in went 6.7° → 8.2°
  //  and the landing guide's path put the plane into the trees there (planeland.mjs). The ground under both ends' ways
  //  in held as it was, 52 m either side of the line, eased out over 30 m more)
  for (const st of strips) {
    const r = (st.heading * Math.PI) / 180, ux = Math.sin(r), uz = Math.cos(r)
    for (const sg of [1, -1]) for (let d = 0; d <= 2100; d += 20) { const u = sg * (st.length / 2 + d); hold(st.x + ux * u, st.z + uz * u, 40) }
  }
  meta.outland.valesAt = VALES_AT
  // (and NO SECRET PASSAGE CUT THROUGH IT — paths.ts planPaths: the load cuts its gorges where the ground says, and the
  //  new ground says other places — one through a ruined town's lanes. Each site a circle round its own pieces, each
  //  flat pad its own: meta.outland.wardensAt, x z r, m)
  {
    const S = P.sites, R = S.map((s) => s.r ?? 10)
    for (const q of P.pieces) {
      let b = -1, bd = 300
      for (let i = 0; i < S.length; i++) { const d = Math.hypot(q.x - S[i].x, q.z - S[i].z); if (d < bd) { bd = d; b = i } }
      if (b >= 0) R[b] = Math.max(R[b], bd + Math.hypot(q.sx, q.sz) * 0.5)
    }
    meta.outland.wardensAt = [...S.map((s, i) => [Math.round(s.x), Math.round(s.z), Math.ceil(R[i])]), ...WREC.flat.map(([x, z, r]) => [Math.round(x), Math.round(z), Math.ceil(r)])]
    log(`no secret passage through the Wardens' country: ${meta.outland.wardensAt.length} circles`)
    // (… but the one the load cut before — its mouth by a ruined hall's pieces, laid beside it — cut where it was:
    //  handbake_secrets.json, its line as ff1e910's load drew it)
    meta.outland.secretsAt = JSON.parse(fs.readFileSync(path.join(HERE, 'handbake_secrets.json'), 'utf8'))
  }
  // THE LOAD'S KNOLLS by the Wardens (mapPrep.sculptKnolls — 2026-12-08): the load raises a knoll in most 88 m cells, the
  // candidate (its place, size and shape) from the cell's seed alone, whether it's made from the ground and the roads —
  // both changed. The plan's pieces stand on the knolls as they were: every cell whose candidate can reach the held
  // ground takes the old load's decision (handbake_knolls.json — the knolls ff1e910's load made, recorded from it: in a
  // worktree of ff1e910, mapPrep.sculptKnolls, before `if (!count) return 0`:
  // `;(meta as any).knollsAll = all.map((k) => ({ ...k }))`, then that game's `__oth.map.meta.knollsAll` at ?prepcache=0,
  // as JSON. handbake_secrets.json likewise: the lines of its `__oth.map.meta.paths` whose kind is 'secret').
  {
    const KG = 88, play = Math.max(HALF, FAR_HALF - 2048), vn2 = (x, z) => {
      const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
      const hsh = (i, j) => { let q = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296 }
      return (hsh(xi, zi) * (1 - u) + hsh(xi + 1, zi) * u) * (1 - v) + (hsh(xi, zi + 1) * (1 - u) + hsh(xi + 1, zi + 1) * u) * v
    }
    const old = JSON.parse(fs.readFileSync(path.join(HERE, 'handbake_knolls.json'), 'utf8'))
    const cellOf = (x, z) => `${Math.floor((x + play) / KG)},${Math.floor((z + play) / KG)}`
    const oldBy = new Map(old.map((k) => [cellOf(k.x, k.z), k]))
    const cells = [], kept = []
    // (… made gentle by a road as today's are — mapPrep.sculptKnolls' road rule: R ≥ 80, H ≤ 0.05 R, none on a road
    //  that climbs over 12 % — where that changes the ground under no piece of the plan by over 4 m (KNOLL_TOL): the
    //  roads' pitches over the old knolls (roadgrade.mjs, trackdrive.mjs) without a town lowered off its knoll. What
    //  it does change, the pieces move with — wardenRec.ts, the ground each stood on. 0.5 m left roads 35 and 61
    //  stalling the bot on 19–22 % climbs by towns; 2 m too; 4 m drove 61 both ways and 35 back)
    const KNOLL_TOL = Number(ARGS.KNOLL_TOL ?? 4), KNOLL_DIFF = Number(ARGS.KNOLL_DIFF ?? 0.1)
    const rh = new Map(), rk = (x, z) => Math.floor(x / 128) * 4096 + Math.floor(z / 128)
    for (const L of roads) for (const q of L) { const k = rk(q[0], q[1]); (rh.get(k) ?? rh.set(k, []).get(k)).push(q) }
    const roadNear = (x, z, r) => {
      const ci = Math.floor(x / 128), cj = Math.floor(z / 128), m = Math.ceil(r / 128)
      for (let i = ci - m; i <= ci + m; i++) for (let j = cj - m; j <= cj + m; j++) for (const q of rh.get(i * 4096 + j) ?? []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < r * r) return true
      return false
    }
    const Hn = (x, z) => H0[Math.max(0, Math.min(NF - 1, Math.round((z + FAR_HALF) / CF))) * NF + Math.max(0, Math.min(NF - 1, Math.round((x + FAR_HALF) / CF)))]
    const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
    const knollAt = (k, x, z) => {
      const dx = x - k.x, dz = z - k.z, lx = dx * k.ca + dz * k.sa, lz = -dx * k.sa + dz * k.ca, d0 = Math.hypot(lx / k.el, lz * k.el)
      if (d0 > 1.3 * k.R) return 0
      const dd = d0 + (vn2(x / 41 + k.seed, z / 41 - k.seed) - 0.5) * 0.3 * k.R, t = dd / (k.R * (1 + k.sk * Math.sign(lx) * 0.2))
      return t >= 1 ? 0 : k.H * (1 - sm(0, 1, t))
    }
    const ph = new Map(), pk = (x, z) => Math.floor(x / 64) * 4096 + Math.floor(z / 64)
    for (const q of [...P.pieces, ...P.cols]) { const k = pk(q.x, q.z); (ph.get(k) ?? ph.set(k, []).get(k)).push(q) }
    let gentle = 0, left = 0, keptOld = 0
    for (let gz = -play; gz < play; gz += KG) for (let gx = -play; gx < play; gx += KG) {
      let s = (Math.imul(Math.round(gx) + 0x3c6e, 73856093) ^ Math.imul(Math.round(gz) - 0x1f2b, 19349663) ^ 0x5eed) >>> 0
      const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
      const country = smoothstep(0.2, 0.55, vn2(gx / 1100 + 4.4, gz / 1100 - 1.7))
      if (rnd() > 0.55 + 0.45 * country) continue
      const x = gx + rnd() * KG, z = gz + rnd() * KG
      const R = Math.max(80, 50 + rnd() * 100); rnd(); rnd()
      const el = 0.7 + rnd() * 0.6, B = 1.3 * R * Math.max(el, 1 / el) + CF
      // (does its reach meet the held ground?)
      let hit = false
      const i0 = Math.max(LO, Math.floor((x - B + FAR_HALF) / CF)), i1 = Math.min(HI, Math.ceil((x + B + FAR_HALF) / CF))
      const j0 = Math.max(LO, Math.floor((z - B + FAR_HALF) / CF)), j1 = Math.min(HI, Math.ceil((z + B + FAR_HALF) / CF))
      for (let j = j0; j <= j1 && !hit; j++) for (let i = i0; i <= i1; i++) if (HOLD[j * NF + i] < 0.5 && Math.hypot(xOf(i) - x, xOf(j) - z) < B) { hit = true; break }
      if (!hit) continue
      const key = cellOf(x, z)
      cells.push([gx, gz])
      const k = oldBy.get(key)
      if (!k) continue
      let use = k
      // (by a road: its centre within 1.4 R + 8 m, as the load asks — or its oval reach, ~1.3 R / ellipticity, on one)
      if (roadNear(k.x, k.z, Math.max(k.R * 1.4 + 8, 1.3 * k.R * Math.max(k.el, 1 / k.el) + 8))) {
        const climbs = Math.hypot(Hn(k.x + 40, k.z) - Hn(k.x - 40, k.z), Hn(k.x, k.z + 40) - Hn(k.x, k.z - 40)) / 80 > 0.12
        const R2 = Math.max(k.R, 80), nk = climbs ? null : { ...k, R: R2, H: Math.min(k.H, 0.05 * R2) }
        // (the most it changes the ground under a piece or a collider of the plan)
        const B = 1.3 * R2 * Math.max(k.el, 1 / k.el), m = Math.ceil(B / 64)
        // (and how unevenly: the change's difference across 2 m under any piece — a town let down whole is the same
        //  town; one let down more at one end than the other has its walls and roofs pulled apart: KNOLL_DIFF)
        const dOf = (x, z) => knollAt(k, x, z) - (nk ? knollAt(nk, x, z) : 0)
        let worst = 0, uneven = 0
        for (let i = Math.floor(k.x / 64) - m; i <= Math.floor(k.x / 64) + m; i++) for (let j = Math.floor(k.z / 64) - m; j <= Math.floor(k.z / 64) + m; j++) for (const q of ph.get(i * 4096 + j) ?? []) {
          const d = dOf(q.x, q.z)
          worst = Math.max(worst, Math.abs(d))
          if (d !== 0) for (const [ox, oz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]]) uneven = Math.max(uneven, Math.abs(dOf(q.x + ox, q.z + oz) - d))
        }
        if (worst <= KNOLL_TOL && uneven <= KNOLL_DIFF) { use = nk; if (nk) gentle++; else left++ }
        else keptOld++
      }
      if (use) kept.push([use.x, use.z, use.R, use.H, use.ca, use.sa, use.el, use.sk, use.seed])
    }
    meta.outland.knollCells = cells
    meta.outland.knollsAt = kept
    log(`the load's knolls by the Wardens: ${cells.length} cells take the old load's decision, ${kept.length} knolls — by a road ${gentle} made gentle, ${left} left out, ${keptOld} kept as they were (over ${KNOLL_TOL} m under the plan, or over ${KNOLL_DIFF} m uneven across 2 m)`)
  }
  let held = 0
  for (let j = LO; j <= HI; j++) for (let i = LO; i <= HI; i++) { const k = j * NF + i; FREE[k] *= HOLD[k]; if (HOLD[k] <= 0) held++ }
  log(`the Wardens' country held (and its two vales; the strips' ways in): ${n} footprints, ${(held * CF * CF / 1e6).toFixed(1)} km² whole`)
}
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
