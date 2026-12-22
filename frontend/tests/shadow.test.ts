// THE HILLS' SHADE, BOUNDED (src/oth/shadowBake.ts — 2026-12-22): the same bytes as the march that reads every step —
// on a made-up country of hills, crags and a flat, over suns from the horizon to high noon.   npm run test:shadow
import { bake, type Grid, ground } from '../src/oth/shadowBake'

const hill = (x: number, z: number) => 220 + 130 * Math.sin(x / 610) * Math.cos(z / 470) + 45 * Math.sin(x / 140 + z / 210) + 9 * Math.sin(x / 23) * Math.sin(z / 31) + (Math.sin(x / 90) * Math.sin(z / 75) > 0.8 ? 40 : 0)
const grid = (n: number, step: number): Grid => { const h = new Float32Array(n * n), origin = (-(n - 1) * step) / 2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = hill(origin + i * step, origin + j * step); return { h, n, step, origin } }
const inner = grid(513, 2), far = grid(257, 16)

function sample(g: Grid, x: number, z: number): number {
  const n = g.n
  let fx = (x - g.origin) / g.step, fz = (z - g.origin) / g.step
  fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx
  fz = fz < 0 ? 0 : fz > n - 1.0001 ? n - 1.0001 : fz
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * n + i, h = g.h
  const a = h[k] + (h[k + 1] - h[k]) * tx, b = h[k + n] + (h[k + n + 1] - h[k + n]) * tx
  return a + (b - a) * tz
}
const heightAt = (x: number, z: number) => { const e = -inner.origin - inner.step; return x > -e && x < e && z > -e && z < e ? sample(inner, x, z) : sample(far, x, z) }
function plain(g: { n: number; step: number; origin: number }, dx: number, dz: number, tanE: number, s0: number): Uint8Array {
  const out = new Uint8Array(g.n * g.n)
  for (let j = 0; j < g.n; j++) for (let i = 0; i < g.n; i++) {
    const x = g.origin + i * g.step, z = g.origin + j * g.step, y0 = heightAt(x, z) + 0.6
    let worst = -1
    for (let s = s0; s < 9000; s *= 1.075) { const a = (heightAt(x + dx * s, z + dz * s) - y0) / s - tanE; if (a > worst) worst = a; if (worst > 0.06) break }
    const t = Math.min(1, Math.max(0, (0.035 - worst) / 0.07))
    out[j * g.n + i] = Math.round(t * t * (3 - 2 * t) * 255)
  }
  return out
}
const G = ground(inner, far)
let bad = 0
for (const [el, az] of [[0.5, 20], [3, 80], [12, 95], [16, 265], [35, 130], [60, 180], [89, 10]]) {
  const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a), tan = Math.max(Math.sin(e), 0.005) / Math.cos(e)
  let off = 0, dark = 0, n = 0
  for (const [g, s0] of [[{ n: 257, step: 4, origin: inner.origin }, 3], [far, 12]] as const) { const p = plain(g, dx, dz, tan, s0), q = bake(G, g, dx, dz, tan, s0); n += p.length; for (let i = 0; i < p.length; i++) { if (p[i] !== q[i]) off++; if (p[i] < 128) dark++ } }
  if (off) bad++
  console.log(`${off ? 'FAIL' : 'PASS'}  the sun ${el}° up: ${n - off} of ${n} texels the same, ${dark} in shade`)
}
process.exit(bad ? 1 : 0)
