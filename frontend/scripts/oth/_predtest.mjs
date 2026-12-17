import fs from 'node:fs'; import zlib from 'node:zlib'
for (const name of ['height', 'far']) {
  const buf = fs.readFileSync(`public/oth/valley/${name}.bin`)
  const n = Math.round(Math.sqrt(buf.length / 2)), h = new Uint16Array(buf.buffer, buf.byteOffset, n * n)
  const at = (x, y) => (x < 0 || y < 0 ? 0 : h[y * n + x])
  const preds = {
    plane: (x, y) => at(x - 1, y) + at(x, y - 1) - at(x - 1, y - 1),
    med: (x, y) => { const a = at(x - 1, y), b = at(x, y - 1), c = at(x - 1, y - 1); return c >= Math.max(a, b) ? Math.min(a, b) : c <= Math.min(a, b) ? Math.max(a, b) : a + b - c },
    plane2: (x, y) => { // the plane, plus half the change of the slope from the row above
      const p = at(x - 1, y) + at(x, y - 1) - at(x - 1, y - 1); const q = x > 1 && y > 1 ? at(x - 2, y) + at(x - 1, y - 1) - at(x - 2, y - 1) : p; const r = x > 0 && y > 0 ? (at(x - 1, y) - (at(x - 2, y) + at(x - 1, y - 1) - at(x - 2, y - 1))) : 0; return p + (r >> 1) },
    avg: (x, y) => { const a = at(x - 1, y), b = at(x, y - 1), c = at(x - 1, y - 1), d = at(x + 1, y - 1); return Math.round((3 * a + 3 * b - 2 * c + (x + 1 < n ? d : b) - b) / 4 + (0)) },
  }
  for (const [k, f] of Object.entries(preds)) {
    const hi = new Uint8Array(n * n), lo = new Uint8Array(n * n)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let r = (h[y * n + x] - f(x, y)) & 0xffff; r = (r << 16) >> 16; const z = ((r << 1) ^ (r >> 31)) & 0xffff; hi[y * n + x] = z >> 8; lo[y * n + x] = z & 255 }
    const g = zlib.gzipSync(Buffer.concat([hi, lo]), { level: 9 }).length
    const g2 = zlib.gzipSync(Buffer.concat([hi, lo]), { level: 9, memLevel: 9, strategy: zlib.constants.Z_FILTERED }).length
    const br = zlib.brotliCompressSync(Buffer.concat([hi, lo]), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 24 } }).length
    // the low bytes' entropy (order 0) — what an arithmetic coder could reach
    const cnt = new Float64Array(65536); for (let i = 0; i < n * n; i++) cnt[(hi[i] << 8) | lo[i]]++
    let H = 0; for (const c of cnt) if (c) H -= c * Math.log2(c / (n * n))
    console.log(name.padEnd(7), k.padEnd(7), 'gzip', (g / 1048576).toFixed(2), 'filtered', (g2 / 1048576).toFixed(2), 'brotli', (br / 1048576).toFixed(2), 'order-0 entropy', (H / 8 / 1048576).toFixed(2), 'MB')
  }
}
