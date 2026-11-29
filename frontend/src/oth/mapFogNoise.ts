/** THE MAP FOG's NOISE VOLUME (MapFog.ts) — made in its own worker (mapFog.worker.ts): ~350 ms on a PC, ~1.4 s on a
 *  phone, never on the main thread. */
/** A tileable N³ volume of billowy noise (0–255): two octaves of value noise under inverted Worley puffs. */
export function noiseVolume(N: number): Uint8Array {
  const out = new Uint8Array(N * N * N)
  // value noise on a lattice of `g` cells a side, tiled
  const lattice = (g: number, seed: number) => {
    const v = new Float32Array(g * g * g)
    let s = seed
    for (let i = 0; i < v.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; v[i] = s / 4294967296 }
    return (x: number, y: number, z: number) => {
      const fx = (x / N) * g, fy = (y / N) * g, fz = (z / N) * g
      const x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz)
      const tx = fx - x0, ty = fy - y0, tz = fz - z0
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), sz = tz * tz * (3 - 2 * tz)
      const at = (i: number, j: number, k: number) => v[(((i % g) + g) % g) + ((((j % g) + g) % g) + (((k % g) + g) % g) * g) * g]
      const a = at(x0, y0, z0) + (at(x0 + 1, y0, z0) - at(x0, y0, z0)) * sx
      const b = at(x0, y0 + 1, z0) + (at(x0 + 1, y0 + 1, z0) - at(x0, y0 + 1, z0)) * sx
      const c = at(x0, y0, z0 + 1) + (at(x0 + 1, y0, z0 + 1) - at(x0, y0, z0 + 1)) * sx
      const d = at(x0, y0 + 1, z0 + 1) + (at(x0 + 1, y0 + 1, z0 + 1) - at(x0, y0 + 1, z0 + 1)) * sx
      const ab = a + (b - a) * sy, cd = c + (d - c) * sy
      return ab + (cd - ab) * sz
    }
  }
  // Worley: a point in each of `g`³ cells, tiled; 1 − the distance to the nearest (in cells)
  const worley = (g: number, seed: number) => {
    const pts = new Float32Array(g * g * g * 3)
    let s = seed
    for (let i = 0; i < pts.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; pts[i] = s / 4294967296 }
    return (x: number, y: number, z: number) => {
      const fx = (x / N) * g, fy = (y / N) * g, fz = (z / N) * g
      const cx = Math.floor(fx), cy = Math.floor(fy), cz = Math.floor(fz)
      let best = 9
      for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const X = cx + i, Y = cy + j, Z = cz + k
        const q = ((((X % g) + g) % g) + ((((Y % g) + g) % g) + (((Z % g) + g) % g) * g) * g) * 3
        const dx = X + pts[q] - fx, dy = Y + pts[q + 1] - fy, dz = Z + pts[q + 2] - fz
        const d = dx * dx + dy * dy + dz * dz
        if (d < best) best = d
      }
      return 1 - Math.min(1, Math.sqrt(best))
    }
  }
  const v1 = lattice(8, 11), v2 = lattice(16, 29), w1 = worley(6, 47), w2 = worley(12, 83)
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const val = v1(x, y, z) * 0.65 + v2(x, y, z) * 0.35
    const puff = w1(x, y, z) * 0.7 + w2(x, y, z) * 0.3
    // (the Worley puffs carve the value noise into cauliflower billows)
    const n = Math.min(1, Math.max(0, val * 0.55 + puff * 0.75 - 0.2))
    out[x + (y + z * N) * N] = Math.round(n * 255)
  }
  return out
}
