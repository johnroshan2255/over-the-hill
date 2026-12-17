/**
 * LANDSLIDES (2026-12-16 — the user, after Over the Hill's videos: "this is the best chance to fix outland — add land
 * slides often there, so the flatness will go … this way we can reduce so much grass … don't forget the valley"):
 * where a steep face runs down to gentle ground, a SCAR of bare rock and scree down the face and a FAN of debris at its
 * foot, smooth boulders strewn over both (Rocks.ts). Found once at load (mapPrep.ts, after the wetlands) on a grid —
 * each cell its own seed, nothing else moves — and kept in `meta.slides`:
 *   the ground: the scar and the fan stamped into the rock the ground paints — the outland's rock map (the world grid's
 *     B), the box's mask (R) — so the grass, the woods and the paint all keep off it: bare ground where a meadow was,
 *     and the grass's blades fewer (the frame cheaper, not dearer)
 *   the stones: Rocks.place reads the list (their own grid's matrices made once — no per-rock work a frame)
 * Clear of every road, track and narrow way (12 m past the edge), the places, the bridges, the lakes, the water and
 * the wetlands. ?slides=0: none (the A/B).
 */
import { urlParams } from '../devtools'
import type { Grid, MapMeta } from './MapData'
import { WET_A } from './wet'

export interface Slide {
  /** the scar's top (x, z) and the foot (fx, fz) it runs down to; w: its half-width at the foot (m); fan: the debris
   *  fan's radius (m); seed: its own */
  x: number; z: number; fx: number; fz: number; w: number; fan: number; seed: number
  /** in the box (the valley's mask) or out (the outland's rock map) */
  box: boolean
}

export const SLIDES_ON = typeof location === 'undefined' || urlParams().get('slides') !== '0'

function hash(a: number, b: number, salt: number): number {
  let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(salt, 83492791) ^ 0x2545f491) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}
/** A rnd() on its own seed. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
}
/** A smooth value noise ~`cell` m across, 0 … 1 (the scar's and the fan's ragged edges). */
function vnoise(x: number, z: number, cell: number, salt: number): number {
  const fx = x / cell, fz = z / cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
  const h = (a: number, b: number) => (hash(a, b, salt) & 0xffff) / 0xffff
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v)
  return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv
}

/** How much of the slide (0 … 1) lies at (x, z): the scar (narrow at its top, widening down) and the fan. */
export function slideAt(s: Slide, x: number, z: number, fan = true): number {
  const dx = s.fx - s.x, dz = s.fz - s.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L
  const px = x - s.x, pz = z - s.z, along = px * ux + pz * uz, across = Math.abs(-px * uz + pz * ux)
  const rag = 0.78 + 0.44 * vnoise(x, z, 9, s.seed & 0xffff)
  let v = 0
  if (along > -4 && along < L) {
    const t = Math.max(0, along / L), hw = s.w * (0.32 + 0.68 * t) * rag
    const e = 1 - smooth(hw * 0.7, hw, across)
    v = e * smooth(-4, L * 0.08, along)
  }
  // the fan: an ellipse past the foot, wider across than along
  const cx = s.fx + ux * s.fan * 0.3, cz = s.fz + uz * s.fan * 0.3, qx = x - cx, qz = z - cz
  const fa = (qx * ux + qz * uz) / (s.fan * 0.85), fc = (-qx * uz + qz * ux) / (s.fan * 1.2)
  const r = Math.hypot(fa, fc) / rag
  return fan ? Math.max(v, 1 - smooth(0.7, 1, r)) : v
}
function smooth(a: number, b: number, t: number): number { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }

/** A height grid read bilinear. */
function sampler(H: Float32Array, g: Grid): (x: number, z: number) => number {
  const n = g.n
  return (x, z) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x - g.origin) / g.step)), fz = Math.min(n - 1.001, Math.max(0, (z - g.origin) / g.step))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v
  }
}

/**
 * THE SLIDES FOUND: a grid (the outland's 240 m, the box's 190 m), up to 8 tries a cell for a face over ~27°; from it
 * down the fall line in 4 m steps to where the ground eases under ~9° — a run 45–260 m long and 14 m down at least —,
 * every point of it and of its fan clear (above). `mask` / `mud`: the box's (RGBA / RG), `odry`: the world grid's
 * dryness and wetness (below WET_A: a wetland).
 */
export function planSlides(meta: MapMeta, innerH: Float32Array, farH: Float32Array, mask: Uint8Array, mud: Uint8Array, odry: Uint8Array | undefined): Slide[] {
  if (!SLIDES_ON) return []
  const hIn = sampler(innerH, meta.inner), hFar = sampler(farH, meta.far)
  const half = -meta.inner.origin, play = meta.outland ? Math.max(half, -meta.far.origin - 2048) : half   // (as MapData's)
  const inBox = (x: number, z: number) => Math.abs(x) < half - 30 && Math.abs(z) < half - 30
  const H = (x: number, z: number) => (inBox(x, z) ? hIn(x, z) : hFar(x, z))
  const grad = (x: number, z: number): [number, number] => [(H(x + 4, z) - H(x - 4, z)) / 8, (H(x, z + 4) - H(x, z - 4)) / 8]
  // the ways, bucketed by 64 m cell: segments (x0, z0, x1, z1, half-width)
  const C = 64, segs = new Map<number, number[]>()
  const key = (i: number, j: number) => (i + 1024) * 2048 + (j + 1024)
  const addLine = (P: number[][], hw: number) => {
    for (let k = 0; k + 1 < P.length; k++) {
      const [ax, az] = P[k], [bx, bz] = P[k + 1]
      for (let j = Math.floor((Math.min(az, bz) - 40) / C); j <= Math.floor((Math.max(az, bz) + 40) / C); j++) for (let i = Math.floor((Math.min(ax, bx) - 40) / C); i <= Math.floor((Math.max(ax, bx) + 40) / C); i++) {
        const q = key(i, j); let l = segs.get(q); if (!l) segs.set(q, (l = [])); l.push(ax, az, bx, bz, hw)
      }
    }
  }
  for (const L of meta.trails.lines) addLine(L, meta.trails.hw)
  for (const L of meta.outland?.trails?.lines ?? []) addLine(L, (meta.outland?.trails as { hw?: number } | undefined)?.hw ?? 4.5)
  for (const L of meta.paths?.lines ?? []) addLine(L as number[][], 2.5)
  for (const b of meta.bridges ?? []) addLine([[b.x0, b.z0], [b.x1, b.z1]], 30)
  const wayGap = (x: number, z: number) => {
    let best = 1e9
    const l = segs.get(key(Math.floor(x / C), Math.floor(z / C)))
    if (l) for (let k = 0; k < l.length; k += 5) {
      const ax = l[k], az = l[k + 1], dx = l[k + 2] - ax, dz = l[k + 3] - az
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz) - l[k + 4])
    }
    return best
  }
  const keep: [number, number, number][] = [
    [meta.spawn.x, meta.spawn.z, 160],
    ...(meta.landmarks ?? []).map((l) => [l.x, l.z, (l.r ?? 20) + 45] as [number, number, number]),
    ...(meta.outland?.places ?? []).map((q) => [q.x, q.z, (q.kind === 'worldtree' ? 260 : q.r ?? 40) + 50] as [number, number, number]),
  ]
  const lakes = meta.outland?.lakes ?? []
  const mg = meta.mask, fg = meta.far
  const wetBox = (x: number, z: number) => {
    const i = Math.round((x - mg.origin) / mg.step), j = Math.round((z - mg.origin) / mg.step)
    if (i < 0 || j < 0 || i >= mg.n || j >= mg.n) return false
    const k = j * mg.n + i
    return mask[k * 4 + 2] > 110 || (mud.length === mg.n * mg.n * 2 && mud[k * 2] > 20)
  }
  const wetFar = (x: number, z: number) => {
    if (!odry) return false
    const i = Math.round((x - fg.origin) / fg.step), j = Math.round((z - fg.origin) / fg.step)
    if (i < 0 || j < 0 || i >= fg.n || j >= fg.n) return true
    return odry[j * fg.n + i] < WET_A * 255 + 3
  }
  const lake = (x: number, z: number, y: number) => lakes.some((L) => {
    const ax = L.x, az = L.z, bx = L.x1 ?? L.x, bz = L.z1 ?? L.z, dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(x - ax - t * dx, z - az - t * dz) < L.r + 60 && y < L.level + 12
  })
  const out: Slide[] = []
  const clearAt = (x: number, z: number, box: boolean) => {
    if (Math.max(Math.abs(x), Math.abs(z)) > play - 160) return false
    if (wayGap(x, z) < 12) return false
    if (keep.some(([kx, kz, kr]) => (x - kx) ** 2 + (z - kz) ** 2 < kr * kr)) return false
    if (box ? wetBox(x, z) : wetFar(x, z)) return false
    return !lake(x, z, H(x, z))
  }
  for (const [box, G, salt] of [[true, 190, 501], [false, 170, 502]] as [boolean, number, number][]) {
    const lo = box ? -half + 40 : -play + 160, hi = box ? half - 40 : play - 160
    for (let gz = lo; gz < hi; gz += G) for (let gx = lo; gx < hi; gx += G) {
      // (each grid takes its own ground: the box's cells in the box, the outland's out of it)
      const mx = gx + G / 2, mz = gz + G / 2
      if (!box && Math.abs(mx) < half + G / 2 && Math.abs(mz) < half + G / 2) continue
      const rnd = seeded(hash(Math.round(gx), Math.round(gz), salt))
      if (rnd() > (box ? 0.7 : 0.95)) continue
      let bx = 0, bz = 0, bs = 0
      for (let t = 0; t < 8; t++) {
        const x = gx + rnd() * G, z = gz + rnd() * G, [a, b] = grad(x, z), sl = Math.hypot(a, b)
        if (sl > bs && sl < 1.6 && (box ? inBox(x, z) : !inBox(x, z))) { bs = sl; bx = x; bz = z }
      }
      if (bs < (box ? 0.5 : 0.3)) continue
      // down the fall line (a long hill: the scar its last 260 m above the foot)
      let x = bx, z = bz, flat = 0
      const path: [number, number][] = [[bx, bz]]
      for (let k = 0; k < 160; k++) {
        const [a, b] = grad(x, z), sl = Math.hypot(a, b)
        if (sl < 0.16) { if (++flat >= 2) break } else flat = 0
        if (sl < 1e-3) break
        x -= (a / sl) * 4; z -= (b / sl) * 4; path.push([x, z])
      }
      if (flat < 2) continue
      const top = path[Math.max(0, path.length - 66)]
      bx = top[0]; bz = top[1]
      const run = Math.hypot(x - bx, z - bz), drop = H(bx, bz) - H(x, z)
      if (run < 40 || drop < (box ? 14 : 10)) continue
      const w = Math.min(46, Math.max(14, run * (0.2 + 0.12 * rnd()))), fan = w * (1.15 + 0.4 * rnd())
      const s: Slide = { x: bx, z: bz, fx: x, fz: z, w, fan, seed: hash(Math.round(bx), Math.round(bz), 503), box }
      // every point of it clear: its outline and its middle, every ~8 m
      const ux = (x - bx) / run, uz = (z - bz) / run
      let ok = true
      for (let a = -0.05; a <= 1.0 && ok; a += 8 / run) {
        const px = bx + (x - bx) * a, pz = bz + (z - bz) * a, hw = w * (0.32 + 0.68 * Math.max(0, a))
        for (const c of [-1, 0, 1]) if (!clearAt(px - uz * hw * c, pz + ux * hw * c, box)) { ok = false; break }
      }
      const fcx = x + ux * fan * 0.3, fcz = z + uz * fan * 0.3
      for (let a = 0; a < 6.283 && ok; a += 0.5) for (const r of [0.5, 1.05]) {
        const ca = Math.cos(a) * fan * 0.85 * r, cc = Math.sin(a) * fan * 1.2 * r
        if (!clearAt(fcx + ux * ca - uz * cc, fcz + uz * ca + ux * cc, box)) { ok = false; break }
      }
      if (ok) out.push(s)
    }
  }
  return out
}

/**
 * THE SLIDES STAMPED into the rock the ground paints: the outland's rock map (`orock`, the world grid's) and the box's
 * mask's R — the max of what was and the slide (so a bare cap stays bare); the box's forest (A) cleared under it.
 */
export function stampSlides(meta: MapMeta, slides: Slide[], mask: Uint8Array, orock: Uint8Array): void {
  // (BOTH grids, wherever each reaches: the box's last ~300 m paints the outland's rock map blended over its mask —
  //  Terrain.ts boxRim — so a slide of the box near its edge must be in the rock map too, or it shows grass there)
  for (const s of slides) {
    const r = Math.hypot(s.fx - s.x, s.fz - s.z) + s.fan * 1.6 + 10
    for (const box of [true, false]) {
      const g = box ? meta.mask : meta.far
      const i0 = Math.max(0, Math.floor((Math.min(s.x, s.fx) - r - g.origin) / g.step)), i1 = Math.min(g.n - 1, Math.ceil((Math.max(s.x, s.fx) + r - g.origin) / g.step))
      const j0 = Math.max(0, Math.floor((Math.min(s.z, s.fz) - r - g.origin) / g.step)), j1 = Math.min(g.n - 1, Math.ceil((Math.max(s.z, s.fz) + r - g.origin) / g.step))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        // (the user, 2026-12-17: "what the hell is this" — a fan painted bare read as a grey plain: only the scar's
        //  face is bare; the fan stays grass, its boulders standing in it, as theirs)
        const v = slideAt(s, g.origin + i * g.step, g.origin + j * g.step, false) * 0.9
        if (v <= 0.01) continue
        const k = j * g.n + i
        if (box) {
          mask[k * 4] = Math.max(mask[k * 4], Math.round(255 * v))
          mask[k * 4 + 3] = Math.round(mask[k * 4 + 3] * (1 - v))
        } else orock[k] = Math.max(orock[k], Math.round(255 * Math.min(1, v * 1.1)))
      }
    }
  }
}

/**
 * A SLIDE'S STONES (x, z, size): strewn thin down the scar, thicker over the fan, the big ones at the fan's toe and
 * edges (where a fall's blocks roll to) — one per ~170 m² of the scar, ~70 m² of the fan; 0.7–2.4 m mostly, a fifth
 * 2.5–5.5 m. On its own seed: the same on every client.
 */
export function slideStones(s: Slide): [number, number, number][] {
  const rnd = seeded(s.seed ^ 0x51d3), out: [number, number, number][] = []
  const L = Math.hypot(s.fx - s.x, s.fz - s.z) || 1, ux = (s.fx - s.x) / L, uz = (s.fz - s.z) / L
  // the scar
  const nScar = Math.round((L * s.w * 1.3) / 650)
  for (let k = 0; k < nScar; k++) {
    const t = 0.35 + 0.65 * Math.sqrt(rnd()), hw = s.w * (0.32 + 0.68 * t) * 0.7, c = (rnd() * 2 - 1) * hw
    const x = s.x + ux * L * t - uz * c, z = s.z + uz * L * t + ux * c
    if (slideAt(s, x, z) < 0.6) continue
    out.push([x, z, 4 + rnd() * 5])
  }
  // the fan: by its own ellipse, the bigger stones out at its rim
  const cx = s.fx + ux * s.fan * 0.3, cz = s.fz + uz * s.fan * 0.3
  const nFan = Math.round((Math.PI * s.fan * 0.85 * s.fan * 1.2) / 300)
  for (let k = 0; k < nFan; k++) {
    const r = 0.45 + 0.5 * Math.sqrt(rnd()), a = rnd() * Math.PI * 2, fa = Math.cos(a) * r * s.fan * 0.85, fc = Math.sin(a) * r * s.fan * 1.2
    const x = cx + ux * fa - uz * fc, z = cz + uz * fa + ux * fc
    if (slideAt(s, x, z) < 0.5) continue
    const size = 4 + rnd() * 7
    out.push([x, z, size])
    // (a big one's smaller fellow against it, now and then)
  }
  return out
}
