/**
 * THE START'S THREE CARS, THE OUTSIDE ONLY (2026-12-27 — the user: "don't load all 3 cars' entire section, we just need
 * the outer part, and once they select their car then the car will get full things"): <id>.m.glb → <id>.show.glb — the
 * cabin, the dials, the levers, the pedals, the steering wheel and the insides' faces left out; the rest simplified
 * (meshoptimizer: the seams kept, ≤ ~6 mm); positions in 16 bits over ±4 m (`extras.q` — loadModels puts them back in
 * metres), normals and colours in 8. The same names, so the game bakes it as any car. ~2 MB → ~0.3 MB a car, half of
 * that packed. After a car is rebuilt in Blender: node scripts/oth/showcars.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { MeshoptSimplifier as S } from 'meshoptimizer/simplifier'

const DIR = new URL('../../src/assets/models/vehicles/', import.meta.url)
const CARS = process.argv.length > 2 ? process.argv.slice(2) : ['offroader', 'bronc', 'sierra']
const Q = 4
const GONE = /^(cab_|dial_|needle_|gear_|lever_|pedal_|steering)/, INSIDE = /^(interior|dash|dashmetal|seat)$/
// how much of each part's triangles stay (the least the error allows)
const KEEP = { tyre: 0.3, Under: 0.2, steel: 0.4, rim: 0.7 }, ERR = 0.006
await S.ready
S.useExperimentalFeatures = true

for (const id of CARS) {
  const b = readFileSync(new URL(`${id}.m.glb`, DIR)), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString()), bin = b.subarray(28 + jl)
  const view = (i) => { const v = j.bufferViews[i]; return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength) }
  const read = (i) => {
    const a = j.accessors[i], v = view(a.bufferView), n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], el = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType]
    const st = j.bufferViews[a.bufferView].byteStride ?? n * el, o0 = a.byteOffset ?? 0, out = new Float64Array(a.count * n)
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const o = o0 + k * st + c * el; out[k * n + c] = a.componentType === 5126 ? v.readFloatLE(o) : a.componentType === 5125 ? v.readUInt32LE(o) : a.componentType === 5123 ? v.readUInt16LE(o) / (a.normalized ? 65535 : 1) : v[o] / (a.normalized ? 255 : 1) }
    return out
  }
  const chunks = [], views = [], accs = []
  let off = 0, tris0 = 0, tris1 = 0
  const put = (arr, comp, type, count, norm) => {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (buf.length % 4)) % 4
    views.push({ buffer: 0, byteOffset: off, byteLength: buf.length }); chunks.push(buf, Buffer.alloc(pad)); off += buf.length + pad
    if (comp) { accs.push({ bufferView: views.length - 1, componentType: comp, count, type, ...(norm ? { normalized: true } : {}) }); return accs.length - 1 }
    return views.length - 1
  }
  const meshes = [], nodes = []
  let wheel = -1
  for (const n of [...j.nodes].sort((p, q) => (q.name === 'wheel_FL') - (p.name === 'wheel_FL'))) {
    if (n.mesh === undefined || GONE.test(n.name) || /^wiper/.test(n.name)) continue
    // (the game draws one wheel's shape at all four corners: the other three point at it)
    if (/^wheel_/.test(n.name) && wheel >= 0) { nodes.push({ ...n, mesh: wheel }); continue }
    const prims = []
    for (const p of j.meshes[n.mesh].primitives) {
      const mat = j.materials[p.material].name
      if (INSIDE.test(mat)) continue
      const A = p.attributes, pos = Float32Array.from(read(A.POSITION)), nor = Float32Array.from(read(A.NORMAL)), uv = read(A.TEXCOORD_0), col = A.COLOR_0 !== undefined ? read(A.COLOR_0) : null
      const cn = col ? col.length / (pos.length / 3) : 0
      let idx = Uint32Array.from(read(p.indices))
      tris0 += idx.length / 3
      const want = Math.floor((idx.length / 3) * (KEEP[mat] ?? 0.55)) * 3
      if (idx.length > 300) idx = S.simplifyWithAttributes(idx, pos, 3, nor, 3, [0.25, 0.25, 0.25], null, want, ERR, ['ErrorAbsolute'])[0]
      if (!idx.length) continue
      tris1 += idx.length / 3
      // (only the points still used, in the order they're used)
      const map = new Map(), list = []
      const ix = new Uint16Array(idx.length)
      for (let k = 0; k < idx.length; k++) { let m = map.get(idx[k]); if (m === undefined) { m = list.length; map.set(idx[k], m); list.push(idx[k]) } ix[k] = m }
      const N = list.length, P = new Int16Array(N * 3), R = new Int8Array(N * 3), U = new Float32Array(N * 2), C = col ? new Uint8Array(N * 4) : null
      list.forEach((o, k) => {
        for (let c = 0; c < 3; c++) { const v = pos[o * 3 + c] / Q; if (Math.abs(v) > 1) throw new Error(`${id} ${n.name}: past ±${Q} m`); P[k * 3 + c] = Math.round(v * 32767); R[k * 3 + c] = Math.round(Math.max(-1, Math.min(1, nor[o * 3 + c])) * 127) }
        // (a texel's fraction is enough: 1/8192)
        for (let c = 0; c < 2; c++) U[k * 2 + c] = Math.round(uv[o * 2 + c] * 8192) / 8192
        if (C) for (let c = 0; c < 4; c++) C[k * 4 + c] = c < cn ? Math.round(col[o * cn + c] * 255) : 255
      })
      prims.push({ attributes: { POSITION: put(P, 5122, 'VEC3', N, true), NORMAL: put(R, 5120, 'VEC3', N, true), TEXCOORD_0: put(U, 5126, 'VEC2', N), ...(C ? { COLOR_0: put(C, 5121, 'VEC4', N, true) } : {}) }, indices: put(ix, 5123, 'SCALAR', ix.length), material: p.material })
    }
    if (!prims.length) continue
    // (the wheel's mesh named for no corner: its nodes say which)
    meshes.push({ name: n.name === 'wheel_FL' ? 'wheel' : j.meshes[n.mesh].name, primitives: prims })
    if (n.name === 'wheel_FL') wheel = meshes.length - 1
    nodes.push({ ...n, mesh: meshes.length - 1 })
  }
  const images = j.images.map((im) => ({ ...im, bufferView: put(new Uint8Array(view(im.bufferView)), 0) }))
  const { extensionsUsed: _u, extensionsRequired: _r, ...rest } = j
  const out = { ...rest, scene: 0, scenes: [{ ...j.scenes[0], nodes: nodes.map((_, i) => i), extras: { ...(j.scenes[0].extras ?? {}), q: Q } }], nodes, meshes, accessors: accs, bufferViews: views, images, buffers: [{ byteLength: off }] }
  let js = Buffer.from(JSON.stringify(out)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)])
  const body = Buffer.concat(chunks), head = Buffer.alloc(20), bh = Buffer.alloc(8)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + js.length + body.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16)
  bh.writeUInt32LE(body.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  const file = Buffer.concat([head, js, bh, body])
  writeFileSync(new URL(`${id}.show.glb`, DIR), file)
  console.log(`${id}: ${tris0} → ${tris1} triangles, ${(b.length / 1e6).toFixed(2)} → ${(file.length / 1e6).toFixed(2)} MB, packed ${(gzipSync(b, { level: 9 }).length / 1e3) | 0} → ${(gzipSync(file, { level: 9 }).length / 1e3) | 0} KB`)
}
