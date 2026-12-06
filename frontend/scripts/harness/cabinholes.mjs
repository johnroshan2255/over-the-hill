// cabinholes.mjs — THE KESTREL'S CABIN CLOSED ROUND THE PILOT (2026-12-06 — the user: "plane in fpp needs an inside body
// like other vehicles have"): from the pilot's eye (the model's eye_0) a ray every 5° round and from 60° down to 60° up,
// each against what the game DRAWS — one-sided (a face seen from its back is culled), the colliders and the damage
// pieces left out — and the glass. A ray that leaves the plane through no glass and hits nothing facing it is a HOLE:
// the outside seen through a wall, the floor, the back. (2026-12-06: before the fix, the lining's 156 faces all faced
// out — every wall a hole.)
//   node scripts/harness/cabinholes.mjs [file.glb …]   (default: both Kestrels)   env STEP (°, 5), SEATS (0: the pilot; 'all': every seat's eye)
import fs from 'node:fs'
import { readGlb } from '../oth/zfight.mjs'

const files = process.argv.slice(2).length ? process.argv.slice(2) : ['src/assets/models/vehicles/kestrel.glb', 'src/assets/models/vehicles/kestrel.m.glb']
let fails = 0
for (const file of files) {
  const prims = await readGlb(file)
  // the eye: eye_0 through its nodes' transforms (readGlb's walk, for an empty)
  const b = fs.readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString())
  const mul = (a, c) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) for (let k = 0; k < 4; k++) o[q * 4 + r] += a[k * 4 + r] * c[q * 4 + k]; return o }
  const trs = (n) => {
    if (n.matrix) return n.matrix
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0]
    return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1]
  }
  const eyes = {}, kinds = {}
  const walk = (ni, M) => {
    const n = j.nodes[ni], W = mul(M, trs(n))
    kinds[n.name] = n.extras?.kind
    if (/^eye_[0-9]$/.test(n.name)) eyes[n.name] = [W[12], W[13], W[14]]
    for (const c of n.children ?? []) walk(c, W)
  }
  for (const r of j.scenes[j.scene ?? 0].nodes) walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  // (the airframe's frame: forward −z, up +y — turned nose-up by its rest pitch; the rays are in the airframe's level frame)
  const af = j.nodes.find((n) => n.name === 'airframe'), q = af.rotation ?? [0, 0, 0, 1]
  const rot = (v) => { const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2]; return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x] }
  const T = { solid: [], glass: [] }
  for (const p of prims) {
    const k = kinds[p.node]
    if (k === 'collider' || k === 'variant' || p.node === 'prop_disc' || /^col_/.test(p.node)) continue
    const glass = k === 'glass' || p.node.startsWith('glass')
    for (let t = 0; t < p.idx.length; t += 3) {
      const A = [p.pos[p.idx[t] * 3], p.pos[p.idx[t] * 3 + 1], p.pos[p.idx[t] * 3 + 2]], B = [p.pos[p.idx[t + 1] * 3], p.pos[p.idx[t + 1] * 3 + 1], p.pos[p.idx[t + 1] * 3 + 2]], C = [p.pos[p.idx[t + 2] * 3], p.pos[p.idx[t + 2] * 3 + 1], p.pos[p.idx[t + 2] * 3 + 2]]
      ;(glass ? T.glass : T.solid).push({ A, B, C, node: p.node })
    }
  }
  // Möller–Trumbore: t along the ray, and whether the face is seen from its front
  const hit = (o, d, tr) => {
    const e1 = [tr.B[0] - tr.A[0], tr.B[1] - tr.A[1], tr.B[2] - tr.A[2]], e2 = [tr.C[0] - tr.A[0], tr.C[1] - tr.A[1], tr.C[2] - tr.A[2]]
    const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]
    if (Math.abs(det) < 1e-12) return null
    const inv = 1 / det, s = [o[0] - tr.A[0], o[1] - tr.A[1], o[2] - tr.A[2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv
    if (u < 0 || u > 1) return null
    const qv = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) * inv
    if (v < 0 || u + v > 1) return null
    const t = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) * inv
    return t > 0.01 ? { t, front: det > 0 } : null
  }
  const STEP = Number(process.env.STEP ?? 5)
  if (!eyes.eye_0) { console.log(`FAIL  ${file}: no eye_0 in it`); fails++; continue }
  for (const en of process.env.SEATS === 'all' ? Object.keys(eyes).sort() : ['eye_0']) {
  const eye = eyes[en]
  const holes = [], N = { rays: 0, wall: 0, window: 0 }
  for (let pitch = -60; pitch <= 60; pitch += STEP) for (let yaw = 0; yaw < 360; yaw += STEP) {
    const a = (yaw * Math.PI) / 180, e = (pitch * Math.PI) / 180
    // yaw 0: ahead, 90: the pilot's left
    const d = rot([-Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)])
    let solid = Infinity, by = null, glass = Infinity
    for (const tr of T.solid) { const h = hit(eye, d, tr); if (h && h.front && h.t < solid) { solid = h.t; by = tr.node } }
    for (const tr of T.glass) { const h = hit(eye, d, tr); if (h && h.t < glass) glass = h.t }
    N.rays++
    if (solid < glass) N.wall++
    else if (glass < Infinity) N.window++
    else {
      // (what it passes: the nearest face either way — a back seen from behind)
      let any = Infinity, an = null
      for (const tr of T.solid) { const h = hit(eye, d, tr); if (h && h.t < any) { any = h.t; an = tr.node } }
      holes.push([yaw, pitch, an, any < Infinity ? [0, 1, 2].map((k) => (eye[k] + d[k] * any).toFixed(2)).join(',') : 'nothing'])
    }
  }
  const ok = holes.length === 0
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${file} ${en}: eye ${eye.map((v) => v.toFixed(2)).join(',')} — ${N.rays} rays: ${N.wall} on the cabin's insides, ${N.window} out through glass, ${holes.length} through a HOLE`)
  if (holes.length) console.log('   holes (yaw° from ahead, + to the left; pitch°):', holes.slice(0, 40).map(([y, p, n, at]) => `${y}/${p} (past the back of ${n} at ${at})`).join(' · '))
  }
}
process.exit(fails ? 1 : 0)
