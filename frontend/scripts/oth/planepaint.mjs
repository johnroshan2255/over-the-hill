// planepaint.mjs — THE PLANE'S PAINT ON ITS OWN (2026-12-22, the download under 20 MB): kestrel.glb (plane.py's) cut into
// kestrel.lite.glb — the same, its 2048² paint a 64² stand-in — and kestrel.paint.jpg, its own bytes, fetched once the player's in
// (Plane.ts). Run after plane.py, on a Mac (`sips` makes the stand-in).   node scripts/oth/planepaint.mjs [--check]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const D = fileURLToPath(new URL('../../src/assets/models/vehicles/', import.meta.url))
const read = (f) => { const b = fs.readFileSync(D + f), jl = b.readUInt32LE(12); return { j: JSON.parse(b.subarray(20, 20 + jl)), bin: b.subarray(28 + jl) } }
const view = (g, i) => { const v = g.j.bufferViews[i]; return g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength) }
const G = read('kestrel.glb'), im = G.j.images[0], paint = view(G, im.bufferView)
if (G.j.images.length !== 1 || im.mimeType !== 'image/jpeg') throw new Error('kestrel.glb: one JPEG paint expected')
if (process.argv.includes('--check')) {
  const L = read('kestrel.lite.glb'), same = G.j.bufferViews.every((_, i) => i === im.bufferView || view(G, i).equals(view(L, i)))
  if (!same || !fs.readFileSync(D + 'kestrel.paint.jpg').equals(paint)) { console.log('kestrel.lite.glb is stale: node scripts/oth/planepaint.mjs'); process.exit(1) }
  console.log('PASS  kestrel.lite.glb and kestrel.paint.jpg are kestrel.glb'); process.exit(0)
}
fs.writeFileSync(D + 'kestrel.paint.jpg', paint)
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'paint-')), 'small.jpg')
execFileSync('sips', ['-Z', '64', D + 'kestrel.paint.jpg', '--out', tmp], { stdio: 'ignore' })
const small = fs.readFileSync(tmp), pad = (u, c) => Buffer.concat([u, Buffer.alloc((4 - (u.length % 4)) % 4, c)])
let o = 0
const parts = G.j.bufferViews.map((v, i) => { const raw = i === im.bufferView ? small : Buffer.from(view(G, i)), u = pad(raw, 0); v.byteOffset = o; v.byteLength = raw.length; o += u.length; return u })
G.j.buffers = [{ byteLength: o }]
const js = pad(Buffer.from(JSON.stringify(G.j)), 0x20), h = Buffer.alloc(20), bh = Buffer.alloc(8)
h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + o, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16)
bh.writeUInt32LE(o, 0); bh.write('BIN\0', 4)
fs.writeFileSync(D + 'kestrel.lite.glb', Buffer.concat([h, js, bh, ...parts]))
console.log(`kestrel.lite.glb ${(fs.statSync(D + 'kestrel.lite.glb').size / 1e6).toFixed(2)} MB, kestrel.paint.jpg ${(paint.length / 1e6).toFixed(2)} MB`)
