/**
 * THE HILLS' SHADE, the arithmetic (terrainShadow.worker.ts runs it): for every texel, march toward the sun over the
 * height grids and keep the highest angle the ground rises above the sun's ray — a soft visibility.
 *
 * WHAT CAN'T CHANGE THE ANSWER ISN'T READ (2026-12-22, the load on a Chromebook: every start waits for the first bake —
 * 1–2 s of a desktop's core, 5–10 of a slow one's): the shade is full light from 0.035 under the ray down, so a stretch
 * whose highest ground — by 64 m tiles, for 8 × 8 texels at once — can't rise past that, or past the worst
 * found, is passed over by its bound alone. The same bytes to the last one: `npm run test:shadow`, against the march
 * that reads every step.
 */
export interface Grid { h: Float32Array; n: number; step: number; origin: number }
export interface Ground { inner: Grid; far: Grid; /** the highest ground in each TILE m square and its neighbours' edge; over all */ top: Float32Array; tn: number; to: number; max: number }
const TILE = 64

export function ground(inner: Grid, far: Grid): Ground {
  const to = far.origin, tn = Math.ceil(((far.n - 1) * far.step) / TILE) + 1, top = new Float32Array(tn * tn).fill(-1e9)
  let max = -1e9
  // (each sample into every tile whose reads can touch it: a bilinear read takes the samples round its cell)
  for (const g of [far, inner]) for (let j = 0; j < g.n; j++) {
    const z = g.origin + j * g.step - to, j0 = Math.max(0, Math.floor((z - g.step) / TILE)), j1 = Math.min(tn - 1, Math.floor((z + g.step) / TILE))
    for (let i = 0; i < g.n; i++) {
      const v = g.h[j * g.n + i], x = g.origin + i * g.step - to
      if (v > max) max = v
      const i0 = Math.max(0, Math.floor((x - g.step) / TILE)), i1 = Math.min(tn - 1, Math.floor((x + g.step) / TILE))
      for (let q = j0; q <= j1; q++) for (let p = i0; p <= i1; p++) if (v > top[q * tn + p]) top[q * tn + p] = v
    }
  }
  return { inner, far, top, tn, to, max }
}

function sample(g: Grid, x: number, z: number): number {
  const n = g.n
  let fx = (x - g.origin) / g.step, fz = (z - g.origin) / g.step
  fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx
  fz = fz < 0 ? 0 : fz > n - 1.0001 ? n - 1.0001 : fz
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * n + i, h = g.h
  const a = h[k] + (h[k + 1] - h[k]) * tx
  const b = h[k + n] + (h[k + n + 1] - h[k + n]) * tx
  return a + (b - a) * tz
}

const REACH = 9000, LIT = -0.035
/** (the march's distances: s0, s0 × 1.075, …) */
function steps(s0: number): Float64Array { const o: number[] = []; for (let s = s0; s < REACH; s *= 1.075) o.push(s); return Float64Array.from(o) }

const B = 8
export function bake(G: Ground, g: { n: number; step: number; origin: number }, dx: number, dz: number, tanE: number, s0: number): Uint8Array {
  const n = g.n, out = new Uint8Array(n * n), S = steps(s0), N = S.length, { inner, far, top, tn, to } = G, e = -inner.origin - inner.step
  const at = (x: number, z: number) => (x > -e && x < e && z > -e && z < e ? sample(inner, x, z) : sample(far, x, z))
  const tile = (v: number) => { const t = Math.floor((v - to) / TILE); return t < 0 ? 0 : t >= tn ? tn - 1 : t }
  // (the steps that could shade any of a block's texels, and the highest ground each could meet: asked once for all 64)
  const near = new Float64Array(N), high = new Float64Array(N), Y = new Float64Array(B * B)
  for (let bj = 0; bj < n; bj += B) for (let bi = 0; bi < n; bi += B) {
    const ei = Math.min(n, bi + B), ej = Math.min(n, bj + B)
    let low = 1e9
    for (let j = bj; j < ej; j++) for (let i = bi; i < ei; i++) { const y = (Y[(j - bj) * B + i - bi] = at(g.origin + i * g.step, g.origin + j * g.step) + 0.6); if (y < low) low = y }
    const x0 = g.origin + bi * g.step - 0.01, x1 = g.origin + (ei - 1) * g.step + 0.01, z0 = g.origin + bj * g.step - 0.01, z1 = g.origin + (ej - 1) * g.step + 0.01
    let m = 0
    for (let k = 0; k < N; k++) {
      const s = S[k]
      if (G.max + 0.01 - low <= (LIT + tanE) * s) break
      const i0 = tile(x0 + dx * s), i1 = tile(x1 + dx * s), j0 = tile(z0 + dz * s), j1 = tile(z1 + dz * s)
      let h = -1e9
      for (let q = j0; q <= j1; q++) for (let p = i0; p <= i1; p++) if (top[q * tn + p] > h) h = top[q * tn + p]
      h += 0.01
      if (h - low > (LIT + tanE) * s) { near[m] = s; high[m++] = h }
    }
    for (let j = bj; j < ej; j++) for (let i = bi; i < ei; i++) {
      const x = g.origin + i * g.step, z = g.origin + j * g.step, y0 = Y[(j - bj) * B + i - bi]
      let worst = LIT
      for (let k = 0; k < m; k++) {
        const s = near[k]
        if (high[k] - y0 <= (worst + tanE) * s) continue
        const a = (at(x + dx * s, z + dz * s) - y0) / s - tanE // how far above the ray the ground stands (as a slope)
        if (a > worst) worst = a
        if (worst > 0.06) break
      }
      // a sun disc ~1.1°, softened a little more for the painterly look
      const t = Math.min(1, Math.max(0, (0.035 - worst) / 0.07))
      out[j * n + i] = Math.round(t * t * (3 - 2 * t) * 255)
    }
  }
  return out
}
