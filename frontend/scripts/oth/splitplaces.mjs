// splitplaces.mjs — THE BUILDINGS' FAR MODELS ON THEIR OWN (2026-12-22, the download under 20 MB): places.glb (places.py's, both
// LODs — what the harnesses read) cut into places.far.glb, fetched as the game loads, and places.near.glb (2.6 of its 3.1 MB:
// drawn within 70 m only), fetched once the player's in play or by a building (Buildings.ts). Every mesh's own bytes as they
// are. Run after places.py; `--check`: are the two in step with places.glb?
//   node scripts/oth/splitplaces.mjs [--check]
import fs from 'node:fs'
const D = new URL('../../src/assets/models/places/', import.meta.url), b = fs.readFileSync(new URL('places.glb', D))
const jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl)
if (J.images?.length || J.skins?.length || J.animations?.length) throw new Error('places.glb holds more than meshes: teach this to cut them')
const pad = (u, c) => Buffer.concat([u, Buffer.alloc((4 - (u.length % 4)) % 4, c)])
function cut(keep) {
  const j = structuredClone(J), at = j.nodes.map((n, i) => (n.mesh !== undefined && keep(n.name) ? i : -1)).filter((i) => i >= 0)
  if (at.some((i) => j.nodes[i].children?.length)) throw new Error('a building with children')
  const top = new Set(j.scenes[0].nodes)
  if (at.some((i) => !top.has(i))) throw new Error('a building not at the top of the scene')
  const views = [], acc = [], parts = [], vMap = new Map(), aMap = new Map()
  let o = 0
  const view = (i) => {
    if (i === undefined) return i
    if (!vMap.has(i)) { const v = J.bufferViews[i], u = pad(Buffer.from(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)), 0); vMap.set(i, views.length); views.push({ ...v, byteOffset: o }); parts.push(u); o += u.length }
    return vMap.get(i)
  }
  const accessor = (i) => { if (!aMap.has(i)) { const a = { ...J.accessors[i] }; if (a.bufferView !== undefined) a.bufferView = view(a.bufferView); aMap.set(i, acc.length); acc.push(a) } return aMap.get(i) }
  const meshes = [], mMap = new Map()
  j.nodes = at.map((i) => {
    const n = j.nodes[i]
    if (!mMap.has(n.mesh)) {
      const m = j.meshes[n.mesh]
      for (const p of m.primitives) {
        for (const k in p.attributes) p.attributes[k] = accessor(p.attributes[k])
        if (p.indices !== undefined) p.indices = accessor(p.indices)
        const d = p.extensions?.KHR_draco_mesh_compression
        if (d) d.bufferView = view(d.bufferView)
      }
      mMap.set(n.mesh, meshes.length); meshes.push(m)
    }
    return { ...n, mesh: mMap.get(n.mesh) }
  })
  j.scenes[0].nodes = j.nodes.map((_, i) => i); j.meshes = meshes; j.accessors = acc; j.bufferViews = views; j.buffers = [{ byteLength: o }]
  const js = pad(Buffer.from(JSON.stringify(j)), 0x20), body = Buffer.concat(parts), h = Buffer.alloc(20), bh = Buffer.alloc(8)
  h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + body.length, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16)
  bh.writeUInt32LE(body.length, 0); bh.write('BIN\0', 4)
  return Buffer.concat([h, js, bh, body])
}
const far = (n) => n.endsWith('__far'), names = new Set(J.nodes.map((n) => n.name))
for (const n of names) if (!far(n) && !names.has(`${n}__far`)) throw new Error(`${n} has no far model`)
let stale = false
for (const [name, u] of [['places.far.glb', cut(far)], ['places.near.glb', cut((n) => !far(n))]]) {
  const f = new URL(name, D)
  if (process.argv.includes('--check')) { if (!fs.existsSync(f) || !fs.readFileSync(f).equals(u)) { stale = true; console.log(`${name} is stale: node scripts/oth/splitplaces.mjs`) } } else { fs.writeFileSync(f, u); console.log(name, (u.length / 1e6).toFixed(2), 'MB') }
}
if (process.argv.includes('--check')) { if (stale) process.exit(1); console.log('PASS  places.far.glb and places.near.glb are places.glb') }
