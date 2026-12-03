// THE VERTEX COLOURS OF A DRACO GLB, PER MATERIAL (2026-12-03 — Blender 5.2's exporter wrote all but the first material's
// colours as 1.0: docs/ZFIGHT.md): each primitive's mean COLOR_0 and how many alphas are over 0.5 — old against new.
//   node scripts/harness/glbcol.mjs <mesh name> <a.glb> [b.glb …]
import fs from 'node:fs'
import d3 from 'draco3d'
const draco = await d3.createDecoderModule()
for (const file of process.argv.slice(3)) {
  const b = fs.readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString()), bin = b.subarray(20 + jl + 8)
  const m = j.meshes.find((m) => m.name === process.argv[2])
  for (const p of m.primitives) {
    const dr = p.extensions.KHR_draco_mesh_compression, bv = j.bufferViews[dr.bufferView]
    const data = new Int8Array(bin.buffer.slice(bin.byteOffset + (bv.byteOffset || 0), bin.byteOffset + (bv.byteOffset || 0) + bv.byteLength))
    const dec = new draco.Decoder(), buf = new draco.DecoderBuffer(); buf.Init(data, data.length); const g = new draco.Mesh(); dec.DecodeBufferToMesh(buf, g)
    const att = dec.GetAttributeByUniqueId(g, dr.attributes.COLOR_0), n = g.num_points(), arr = new draco.DracoFloat32Array()
    dec.GetAttributeFloatForAllPoints(g, att, arr)
    const k = att.num_components(); const s = [0, 0, 0, 0]; let a1 = 0
    for (let i = 0; i < n; i++) { for (let c = 0; c < k; c++) s[c] += arr.GetValue(i * k + c); if (k === 4 && arr.GetValue(i * k + 3) > 0.5) a1++ }
    console.log(file.slice(-22), j.materials[p.material].name.padEnd(8), 'n', n, 'mean', s.map((v) => (v / n).toFixed(3)).join(','), 'alpha>0.5:', a1)
  }
}
