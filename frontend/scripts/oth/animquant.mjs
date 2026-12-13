// animquant.mjs — A MODEL'S ROTATION KEYS AS 16-BIT (2026-12-13 — the user: "cut it under 20 and make it fast"): the
// character's 22 clips were 936 KB of float rotations; glTF 2.0 allows an animation's rotation output as a NORMALIZED
// SHORT (/ 32767 — the spec's animation sampler table), half the bytes, the error ~3e-5 a component (≈ 0.004°). The
// meshes, the skin, the translations, the times, the images: untouched, byte for byte. Character.ts `floats` reads both.
//   node scripts/oth/animquant.mjs <in.glb> [out.glb]     (out: in place)
import fs from 'node:fs'

const [inp, out = inp] = process.argv.slice(2)
const glb = fs.readFileSync(inp)
if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error('not a .glb')
const jl = glb.readUInt32LE(12)
const json = JSON.parse(glb.subarray(20, 20 + jl).toString())
const binAt = 20 + jl + 8, bin = glb.subarray(binAt, binAt + glb.readUInt32LE(20 + jl))

// the rotation outputs (float VEC4) to quantize
const rot = new Set()
for (const an of json.animations ?? []) for (const c of an.channels) if (c.target.path === 'rotation') rot.add(an.samplers[c.sampler].output)
const todo = [...rot].filter((i) => json.accessors[i].componentType === 5126)
if (!todo.length) { console.log(`${inp}: nothing to do`); process.exit(0) }

// every view kept as it was, but the ones only these accessors read
const onlyRot = new Set(todo.map((i) => json.accessors[i].bufferView))
json.accessors.forEach((a, i) => { if (!todo.includes(i)) onlyRot.delete(a.bufferView) })
const chunks = [], views = [], remap = new Map()
let off = 0, worst = 0
const pad4 = () => { const p = (4 - (off % 4)) % 4; if (p) { chunks.push(Buffer.alloc(p)); off += p } }
json.bufferViews.forEach((v, i) => {
  if (onlyRot.has(i)) return
  pad4()
  chunks.push(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))
  remap.set(i, views.push({ ...v, byteOffset: off }) - 1)
  off += v.byteLength
})
for (const a of json.accessors) if (a.bufferView != null && remap.has(a.bufferView)) a.bufferView = remap.get(a.bufferView)
for (const im of json.images ?? []) if (im.bufferView != null) im.bufferView = remap.get(im.bufferView)
for (const m of json.meshes ?? []) for (const p of m.primitives) { const d = p.extensions?.KHR_draco_mesh_compression; if (d) d.bufferView = remap.get(d.bufferView) }
for (const ai of todo) {
  const a = json.accessors[ai], v = JSON.parse(JSON.stringify(json.bufferViews[a.bufferView]))
  const stride = v.byteStride || 16, base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const q = new Int16Array(a.count * 4)
  for (let k = 0; k < a.count; k++) {
    const f = [0, 1, 2, 3].map((c) => bin.readFloatLE(base + k * stride + c * 4))
    const l = Math.hypot(...f) || 1
    for (let c = 0; c < 4; c++) {
      const x = f[c] / l, s = Math.max(-32767, Math.min(32767, Math.round(x * 32767)))
      q[k * 4 + c] = s
      worst = Math.max(worst, Math.abs(s / 32767 - x))
    }
  }
  pad4()
  const buf = Buffer.from(q.buffer)
  chunks.push(buf)
  const vi = views.push({ buffer: 0, byteOffset: off, byteLength: buf.length }) - 1
  off += buf.length
  Object.assign(a, { bufferView: vi, byteOffset: 0, componentType: 5122, normalized: true })
  delete a.min; delete a.max
}
pad4()
json.bufferViews = views
json.buffers = [{ byteLength: off }]
const binOut = Buffer.concat(chunks)
let js = Buffer.from(JSON.stringify(json))
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)])
const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8)
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binOut.length, 8)
jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(binOut.length, 0); bh.writeUInt32LE(0x004e4942, 4)
const res = Buffer.concat([head, jh, js, bh, binOut])
fs.writeFileSync(out, res)
console.log(`${inp}: ${todo.length} rotation tracks as 16-bit; ${(glb.length / 1048576).toFixed(2)} → ${(res.length / 1048576).toFixed(2)} MB; worst ${worst.toExponential(1)} a component`)
