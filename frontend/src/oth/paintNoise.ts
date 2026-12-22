/**
 * THE PAINT NOISE'S NUMBERS (split from noiseTex.ts 2026-12-13 — no renderer in it): the map's worker reads it to dig the
 * wetlands' pools (mapPrep.carveWetlands) as the ground's shader draws them (Terrain.ts wetShape, PAINT_TEX).
 */
export const N = 256

function hash(ix: number, iy: number, s: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 144665)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Periodic gradient noise (period px × py cells), ~[-1, 1]. */
// (each lattice's gradients worked out once — cos and sin of the same angles as before, the very same numbers: the
//  map's worker builds this table too, and it was 0.8 s there with a cos and a sin at every texel's every corner)
const GRADS = new Map<number, Float64Array>()
function grads(px: number, py: number, s: number): Float64Array {
  const key = (px * 1024 + py) * 4096 + s
  let G = GRADS.get(key)
  if (!G) {
    G = new Float64Array(px * py * 2)
    for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) { const a = hash(i, j, s) * Math.PI * 2; G[(j * px + i) * 2] = Math.cos(a); G[(j * px + i) * 2 + 1] = Math.sin(a) }
    GRADS.set(key, G)
  }
  return G
}
function gnoise(x: number, y: number, px: number, py: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, G = grads(px, py, s)
  const g = (dx: number, dy: number) => {
    const k = ((((iy + dy) % py) + py) % py * px + ((((ix + dx) % px) + px) % px)) * 2
    return G[k] * (fx - dx) + G[k + 1] * (fy - dy)
  }
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const a = g(0, 0) + (g(1, 0) - g(0, 0)) * ux
  const b = g(0, 1) + (g(1, 1) - g(0, 1)) * ux
  return (a + (b - a) * uy) * 1.4
}

function fbm(u: number, v: number, p0: number, oct: number, s: number, sx = 1, sy = 1): number {
  let t = 0, amp = 1, norm = 0, p = p0
  for (let o = 0; o < oct; o++) {
    t += amp * gnoise(u * p * sx, v * p * sy, p * sx, p * sy, s + o * 31)
    norm += amp
    amp *= 0.5
    p *= 2
  }
  return t / norm
}

function worley(u: number, v: number, cells: number, s: number): number {
  const x = u * cells, y = v * cells, ix = Math.floor(x), iy = Math.floor(y)
  let d = 9
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, wx = ((cx % cells) + cells) % cells, wy = ((cy % cells) + cells) % cells
    const px = cx + hash(wx, wy, s), py = cy + hash(wx, wy, s + 7)
    d = Math.min(d, Math.hypot(px - x, py - y))
  }
  return Math.min(1, d)
}

/** The paint texture's texels (RGBA8, N × N) — made once, shared: the GPU's texture and the CPU's reads of the same
 *  noise (MapData.paintAt — the outland's ground, placed by what the ground paints). */
let PAINT: Uint8Array | null = null
/** … made already in the map loader's worker (mapLoad.worker.ts), while it waited for its files. */
export function paintGiven(d: Uint8Array): void { PAINT ??= d }
export function paintData(): Uint8Array {
  if (PAINT) return PAINT
  const data = new Uint8Array(N * N * 4)
  const to8 = (v: number) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)))
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, k = (y * N + x) * 4
      data[k] = to8(fbm(u, v, 4, 5, 1) * 1.6)
      data[k + 1] = to8(fbm(u, v, 4, 5, 2) * 1.6)
      data[k + 2] = to8(fbm(u, v, 2, 4, 3, 1, 6) * 1.7)
      data[k + 3] = Math.round(worley(u, v, 16, 4) * 255)
    }
  }
  return (PAINT = data)
}
/** The paint texture at uv (its own repeat, bilinear between texels — the GPU's LinearFilter at mip 0), into out (0..1). */
/** The paint's R and G alone (the wetlands' two noises — wet.ts): the whole table's (stride 4) once it's made, else
 *  those two channels made by themselves (stride 2 — the map's worker: the strokes and the cells never needed there). */
let RG: Uint8Array | null = null
export function paintRG(): { d: Uint8Array; stride: number } {
  if (PAINT) return { d: PAINT, stride: 4 }
  if (!RG) {
    const d = new Uint8Array(N * N * 2), to8 = (v: number) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)))
    // (fbm's own arithmetic, in its order — the very same bytes — inlined: its lattices are powers of two)
    const one = (u: number, v: number, s: number) => {
      let t = 0, amp = 1, norm = 0, p = 4
      for (let o = 0; o < 5; o++) {
        const x = u * p, y = v * p, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, G = grads(p, p, s + o * 31), M = p - 1
        const i0 = ix & M, i1 = (ix + 1) & M, j0 = (iy & M) * p, j1 = ((iy + 1) & M) * p
        const g00 = G[(j0 + i0) * 2] * fx + G[(j0 + i0) * 2 + 1] * fy, g10 = G[(j0 + i1) * 2] * (fx - 1) + G[(j0 + i1) * 2 + 1] * fy
        const g01 = G[(j1 + i0) * 2] * fx + G[(j1 + i0) * 2 + 1] * (fy - 1), g11 = G[(j1 + i1) * 2] * (fx - 1) + G[(j1 + i1) * 2 + 1] * (fy - 1)
        const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
        const a = g00 + (g10 - g00) * ux, b = g01 + (g11 - g01) * ux
        t += amp * ((a + (b - a) * uy) * 1.4)
        norm += amp; amp *= 0.5; p *= 2
      }
      return t / norm
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, k = (y * N + x) * 2; d[k] = to8(one(u, v, 1) * 1.6); d[k + 1] = to8(one(u, v, 2) * 1.6) }
    RG = d
  }
  return { d: RG, stride: 2 }
}
export function samplePaint(u: number, v: number, out: [number, number, number, number]): [number, number, number, number] {
  const d = paintData(), x = u * N - 0.5, y = v * N - 0.5, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
  const x0 = ((ix % N) + N) % N, y0 = ((iy % N) + N) % N, x1 = (x0 + 1) % N, y1 = (y0 + 1) % N
  const a = (y0 * N + x0) * 4, b = (y0 * N + x1) * 4, c = (y1 * N + x0) * 4, e = (y1 * N + x1) * 4
  for (let k = 0; k < 4; k++) out[k] = ((d[a + k] * (1 - fx) + d[b + k] * fx) * (1 - fy) + (d[c + k] * (1 - fx) + d[e + k] * fx) * fy) / 255
  return out
}

