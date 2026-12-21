import type { Landmark, MapData, MapMeta, OutPlace } from './MapData'

/**
 * THE CHART: a world's ground painted top-down once — hillshade (light from the north-west), 40 m contours, the colour
 * fields (meadow green → golden straw, forest, rock, snow, water, mud) under a warm paper tint — for the MAP (MapView)
 * and the RADAR (Radar). The tracks, bridges, places and the route are drawn over it as lines each time (sharp at any
 * zoom, and never stale).
 *
 * Painted a SLICE A FRAME (`step(ms)`: the heights, then the colours, a few rows at a time) from the moment a world is
 * entered — no hitch; the map opened before it's done finishes it at once (~60 ms on a PC at 1024²).
 * The OTHER world's chart (the map's other tab, before it's ever built) is the baked `chart.webp` beside its map files
 * (scripts/harness/chartbake.mjs — re-run it after a map is rebuilt).
 */
export class Chart {
  readonly canvas = document.createElement('canvas')
  /** THE OUTLAND's chart (2026-11-11 — the playable land beyond the box, MapData.play): the same paper, coarser — its
   *  relief, rock, the early snow — farS² over ± `farHalf`; null for a world that is all box. The map lays the box's
   *  chart over its middle. */
  readonly far: HTMLCanvasElement | null = null
  readonly farHalf: number = 0
  /** The box's chart painted (the map and the minimap draw it). */
  ready = false
  /** … and the outland's (`far`): painted only once `farGo` — 2026-11-30, the whole country back: ~1.1 s of a phone's
   *  load went to the outland's chart while the world was still building; now after the game has begun (main.ts). */
  farReady = false
  farGo = false
  private readonly gen: Generator<void, void, void>

  constructor(map: MapData, readonly S: number) {
    this.canvas.width = this.canvas.height = S
    if (map.play > map.half + 100) { this.far = document.createElement('canvas'); this.far.width = this.far.height = farS(S); this.farHalf = map.play }
    this.gen = this.paint(map)
  }

  /** Paint for up to `ms` (the outland's part only once `farGo`). */
  step(ms: number): void {
    if (this.farReady || (this.ready && !this.farGo)) return
    const t = performance.now()
    while (performance.now() - t < ms) {
      if (this.ready && !this.farGo) return
      if (this.gen.next().done) { this.ready = true; this.farReady = !!this.far; return }
    }
  }

  /** Everything painted now (the full map opened: what it shows) — the outland's part too once `farGo` (the map opened
   *  behind the loading, to warm it, paints the box's alone: 2 s of a phone's load was the outland's, there). */
  finish(): void { while (!this.done) this.step(1e9) }
  /** Painted as far as `finish` would paint it. */
  get done(): boolean { return this.farReady || (this.ready && (!this.far || !this.farGo)) }

  private *paint(map: MapData): Generator<void, void, void> {
    const S = this.S, g = this.canvas.getContext('2d')!, img = g.createImageData(S, S), half = map.half, mk: [number, number, number, number] = [0, 0, 0, 0]
    const cell = (2 * half) / S
    const H = new Float32Array(S * S)
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) H[j * S + i] = map.coarseHeight(-half + (i + 0.5) * cell, -half + (j + 0.5) * cell)
      yield   // (every row: on a PC the far chart's row is 1 536 heights)
    }
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const x = -half + (i + 0.5) * cell, z = -half + (j + 0.5) * cell, h = H[j * S + i]
        const m = map.maskAt(x, z, mk)
        // the colour fields
        const dry = m[1]
        let r = 0.44 + (0.83 - 0.44) * dry, gg = 0.58 + (0.72 - 0.58) * dry, b = 0.33 + (0.45 - 0.33) * dry
        const f = m[3]; r += (0.24 - r) * f; gg += (0.4 - gg) * f; b += (0.25 - b) * f
        const rk = Math.min(1, m[0] * 1.3); r += (0.6 - r) * rk; gg += (0.59 - gg) * rk; b += (0.57 - b) * rk
        const sn = Math.max(0, Math.min(1, (h - 470) / 80)); r += (0.94 - r) * sn; gg += (0.95 - gg) * sn; b += (0.97 - b) * sn
        ;[r, gg, b] = wetTint(map, x, z, r, gg, b)
        if (m[2] > 0.9) { r = 0.47; gg = 0.67; b = 0.79 }
        // hillshade (light from the north-west; scaled to the 640² chart's 6.4 m cells) and 40 m contours
        const hx = H[j * S + Math.min(S - 1, i + 1)] - H[j * S + Math.max(0, i - 1)], hz = H[Math.min(S - 1, j + 1) * S + i] - H[Math.max(0, j - 1) * S + i]
        // THE BOX'S RIM (2026-11-11, the user: a hard seam on the radar where the box's chart met the outland's — its
        // greens beside the outland's gold): the box's colours hand over to the outland chart's over its last 240 m
        if (this.far) {
          const e = Math.max(Math.abs(x), Math.abs(z)), w = Math.min(1, Math.max(0, (e - (half - 260)) / 240))
          if (w > 0) { const t = w * w * (3 - 2 * w), [fr, fg, fb] = farTint(map, x, z, h, Math.hypot(hx, hz) / (2 * cell)); r += (fr - r) * t; gg += (fg - gg) * t; b += (fb - b) * t }
        }
        const sh = Math.max(0.55, Math.min(1.25, 1 + (-hx - hz) * 0.06 * (6.4 / cell)))
        let k = isWater(r, gg, b) ? 1 : sh   // (water flat: no hillshade or contours of the bed under it)
        if (k !== 1 && m[2] <= 0.9 && Math.floor(h / 40) !== Math.floor(H[j * S + Math.min(S - 1, i + 1)] / 40)) k *= 0.9
        if (k !== 1 && m[2] <= 0.9 && Math.floor(h / 40) !== Math.floor(H[Math.min(S - 1, j + 1) * S + i] / 40)) k *= 0.9
        // a warm paper tint over all
        const o = (j * S + i) * 4
        img.data[o] = Math.min(255, (r * k * 0.86 + 0.95 * 0.14) * 255)
        img.data[o + 1] = Math.min(255, (gg * k * 0.86 + 0.9 * 0.14) * 255)
        img.data[o + 2] = Math.min(255, (b * k * 0.86 + 0.78 * 0.14) * 255)
        img.data[o + 3] = 255
      }
      // (A YIELD EVERY ROW — 2026-12-06, the frame drops on a phone's CPU in the first minutes: a step was 8–16 rows,
      //  10–25 thousand pixels, 30–60 ms at ×4, and step() checks its 2.5 ms only between steps. The same picture.)
      // (and put on the canvas a band at a time as it's done — 2026-12-10: the whole image put at the end was one native
      //  call of ~40 ms, a frame dropped in the opening film; putImageData's dirty rectangle, ≤ 32 rows a step)
      if ((j & 31) === 31 || j === S - 1) { const y0 = j & ~31; g.putImageData(img, 0, 0, 0, y0, S, j + 1 - y0) }
      yield
    }
    // (the box's chart is drawn from here on; the outland's waits for `farGo`)
    if (this.far) { this.ready = true; yield; yield* this.paintFar(map, this.far) }
  }

  /** The outland: meadow, rock where it's steep, the early snow (meta.outland.snow) and the far ranges', hillshade, 80 m contours. */
  private *paintFar(map: MapData, canvas: HTMLCanvasElement): Generator<void, void, void> {
    const S = canvas.width, g = canvas.getContext('2d')!, img = g.createImageData(S, S), half = map.play, cell = (2 * half) / S
    const H = new Float32Array(S * S)
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) H[j * S + i] = map.coarseHeight(-half + (i + 0.5) * cell, -half + (j + 0.5) * cell)
      yield   // (every row: on a PC the far chart's row is 1 536 heights)
    }
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const x = -half + (i + 0.5) * cell, z = -half + (j + 0.5) * cell, h = H[j * S + i]
        const hx = H[j * S + Math.min(S - 1, i + 1)] - H[j * S + Math.max(0, i - 1)], hz = H[Math.min(S - 1, j + 1) * S + i] - H[Math.max(0, j - 1) * S + i]
        const slope = Math.hypot(hx, hz) / (2 * cell)
        const [r, gg, b] = farTint(map, x, z, h, slope)
        let k = isWater(r, gg, b) ? 1 : Math.max(0.55, Math.min(1.25, 1 + (-hx - hz) * 0.06 * (6.4 / cell)))
        if (k !== 1 && (Math.floor(h / 80) !== Math.floor(H[j * S + Math.min(S - 1, i + 1)] / 80) || Math.floor(h / 80) !== Math.floor(H[Math.min(S - 1, j + 1) * S + i] / 80))) k *= 0.92
        const o = (j * S + i) * 4
        img.data[o] = Math.min(255, (r * k * 0.86 + 0.95 * 0.14) * 255)
        img.data[o + 1] = Math.min(255, (gg * k * 0.86 + 0.9 * 0.14) * 255)
        img.data[o + 2] = Math.min(255, (b * k * 0.86 + 0.78 * 0.14) * 255)
        img.data[o + 3] = 255
      }
      if ((j & 31) === 31 || j === S - 1) { const y0 = j & ~31; g.putImageData(img, 0, 0, 0, y0, S, j + 1 - y0) }   // (a band at a time, as above)
      yield   // (every row, as above)
    }
  }
}
/** The outland chart's side: 1536 (8 m a pixel over ±6144 — the world grid's own: a gorge 50–70 m across was 3–4
 *  pixels at 768, its rims a chain of beads on the radar, 2026-11-11) where the box's chart is 1024 (PCs), 768 on phones. */
const farS = (boxS: number) => (boxS >= 1024 ? 1536 : 768)

/** The outland chart's colour at x, z (before the hillshade): meadow, the valley floors greener, rock where it's steep
 *  (slope: rise / run), the early snow (meta.outland.snow) and the far ranges', the lakes — the box's chart hands over
 *  to it at its rim. */
function farTint(map: MapData, x: number, z: number, h: number, slope: number): [number, number, number] {
  const sn0 = map.meta.outland?.snow
  let r = 0.66, gg = 0.66, b = 0.41
  const low = Math.max(0, Math.min(1, (330 - h) / 160)); r += (0.5 - r) * low * 0.6; gg += (0.6 - gg) * low * 0.6; b += (0.34 - b) * low * 0.6   // (the valley floors greener)
  const rk = Math.max(0, Math.min(1, (slope - 0.5) / 0.4)); r += (0.6 - r) * rk; gg += (0.59 - gg) * rk; b += (0.57 - b) * rk
  let line = 900
  if (sn0) { const d = Math.hypot(x - sn0.x, z - sn0.z), t = Math.max(0, Math.min(1, (d - 0.45 * sn0.r) / (0.55 * sn0.r))); line = sn0.line + (900 - sn0.line) * t * t * (3 - 2 * t) }
  const sn = Math.max(0, Math.min(1, (h - line - 40) / 150)) * (1 - 0.6 * rk); r += (0.95 - r) * sn; gg += (0.96 - gg) * sn; b += (0.98 - b) * sn
  // (THE SNOWLAND — snowland.ts: white where its cover lies, in patches across its fringe as the ground paints it)
  const sc = snowCover(x, z)
  if (sc > 0) {
    const n = vnoise(x / 41 + 0.31, z / 41 + 0.77) * 0.6 + vnoise(x / 13 + 0.5, z / 13 + 0.2) * 0.4, t = 1.08 - sc * 1.15
    const w = Math.max(Math.min(1, Math.max(0, (n - t + 0.08) / 0.16)), Math.min(1, Math.max(0, (sc - 0.82) / 0.15))) * (1 - 0.5 * rk)
    r += (0.93 - r) * w; gg += (0.95 - gg) * w; b += (0.98 - b) * w
  }
  if (map.lakeAt(x, z) !== null) { r = 0.47; gg = 0.67; b = 0.79 }
  ;[r, gg, b] = marshTint(x, z, r, gg, b)
  return wetTint(map, x, z, r, gg, b)
}
/** GREYWATER MARSH ON THE MAP (2026-12-20 — the user: "in map, the rainy place not showing — the ones with dead trees
 *  and clay mud"): its wet clay over its outline as the ground paints it (Terrain.ts marshMud — the grass in ragged
 *  patches, about a quarter), its dead trees a dark speckle; its pools are the water's blue over it (wetTint). */
function marshTint(x: number, z: number, r: number, g: number, b: number): [number, number, number] {
  const mk = marshK(x, z)
  if (mk < 0.02) return [r, g, b]
  const n = vnoise(x / 61 + 0.17, z / 61 + 0.43) * 0.7 + vnoise(x / 17 + 0.71, z / 17 + 0.29) * 0.3
  const st = (a: number, c: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (c - a))); return t * t * (3 - 2 * t) }
  const zone = st(0.02, 0.2, mk), mud = zone * (1 - st(0.5, 0.6, n))
  // (the clay a warm dark brown — the ground's own, lifted to read on the paper; the grass patches a damp green)
  r += (0.46 - r) * mud * 0.92; g += (0.3 - g) * mud * 0.92; b += (0.23 - b) * mud * 0.92
  const grass = zone * (1 - mud); r += (0.46 - r) * grass * 0.6; g += (0.55 - g) * grass * 0.6; b += (0.33 - b) * grass * 0.6
  // (its dead trees: ~one in 9 pixels a near-black dot where it's well inside)
  if (zone > 0.5 && hash2(Math.floor(x / 8), Math.floor(z / 8)) < 0.11 * zone) { r *= 0.45; g *= 0.42; b *= 0.4 }
  return [r, g, b]
}
const hash2 = (i: number, j: number) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
/** (value noise, 0 … 1, a cell a unit — the chart's own: no texture to read on the CPU) */
function vnoise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz)
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}
/** (the chart's water colour — flat, never hillshaded) */
const isWater = (r: number, g: number, b: number) => (r === 0.47 && g === 0.67 && b === 0.79) || (r === MARSH_WATER[0] && g === MARSH_WATER[1] && b === MARSH_WATER[2])
/** (Greywater Marsh's pools: murky grey-green, as the game draws them — Water.ts — never the lakes' blue: on the map the
 *  marsh read as one more lake) */
const MARSH_WATER: [number, number, number] = [0.46, 0.53, 0.5]
/** THE LAKES AND THE SEA on the map (2026-12-12 the wetlands; 2026-12-17 the lake country and the sea — lakeland.ts): the
 *  WATER AS IT LIES (MapData.wetLevel: the lakes dug at load, the sea) in the lakes' blue, their gravel shore band grey
 *  (wetAt's bank, as the ground paints it), the sea's beach sand. */
function wetTint(map: MapData, x: number, z: number, r: number, g: number, b: number): [number, number, number] {
  if (map.wetLevel(x, z, 0) !== null) return marshK(x, z) > 0.3 ? [...MARSH_WATER] : [0.47, 0.67, 0.79]
  if (map.meta.sea && x > SEA_BOX[0]) {
    const h = map.coarseHeight(x, z)
    if (h < map.meta.sea.level + 2.2) { const c = 1 - Math.max(0, Math.min(1, (h - map.meta.sea.level - 1) / 1.2)); r += (0.8 - r) * c; g += (0.74 - g) * c; b += (0.58 - b) * c }
  }
  const w = map.wetAt(x, z)
  if (w[1] <= 0) return [r, g, b]
  const c = w[1] * (1 - w[0]) * 0.7
  r += (0.56 - r) * c; g += (0.55 - g) * c; b += (0.5 - b) * c
  return [r, g, b]
}

// ------------------------------------------------------------------------------------------------- shared drawing
export const ICON: Record<Landmark['kind'], string> = { airstrip: '✈', tower: '♜', view: '◭', cabin: '⌂', shack: '⌂', sawmill: '▤', mine: '⛏', meteorite: '✶', falls: '≋', meadow: '✿', camp: '▲', oasis: '≈', aqueduct: '⌓', arch: '⌒', spires: '▴', gorge: '≍', ksar: '▦', dunes: '∿', slickrock: '◒', ghost: '☗', ruin: '⌂', ranger: '⚑', garage: '⚙', shelter: '⌂', hamlet: '⌂', research: '◬', dock: '⚓', wreck: '✕', warden: '◈', shop: '⚒', fuel: '⛽' }
/** The route's colour (GTA's waypoint violet: it reads on green and on sand). */
export const ROUTE = '#a24dff'

/** A projection: world (x, z) → canvas px. */
export type Project = (x: number, z: number) => [number, number]

/** Each line's box [x0, z0, x1, z1] (made once a set of lines). */
const lineBoxes = new WeakMap<object, number[][]>()
function boxesOf(lines: number[][][]): number[][] {
  let b = lineBoxes.get(lines)
  if (!b) { b = lines.map((L) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const [x, z] of L) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z) } return [x0, z0, x1, z1] }); lineBoxes.set(lines, b) }
  return b
}
/** THE OUTLAND'S ROADS (meta.outland.trails): gravel roads — drawn as the tracks are, a little wider. `view` (world m):
 *  only the roads whose box meets it, 50 m round — the minimap's few hundred metres were stroking all 17 000 points of
 *  the outland's 16 km every redraw (2026-12-01, the drive's profile: 3 % of a slow phone's frame); what's drawn in
 *  the view is the same to the pixel (the canvas clips the rest; a road's stroke is far less than 50 m wide). */
/** Which of a set of lines SHOW (Regions.lineOpen — none lying wholly under the fog is stroked); none: all of them. */
export type LineShown = (lines: readonly (readonly [number, number][])[], i: number) => boolean

export function drawRoads(g: CanvasRenderingContext2D, meta: MapMeta, P: Project, w: number, view?: { x0: number; z0: number; x1: number; z1: number }, shown?: LineShown): void {
  const lines = meta.outland?.trails?.lines
  if (!lines) return
  const boxes = view ? boxesOf(lines) : null
  g.lineJoin = g.lineCap = 'round'; g.setLineDash([])
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? 'rgba(150, 100, 58, 0.95)' : 'rgba(250, 236, 205, 0.9)'; g.lineWidth = pass ? w : w * 2
    g.beginPath()
    lines.forEach((L, i) => {
      if (view && boxes) { const q = boxes[i]; if (q[2] < view.x0 - 50 || q[0] > view.x1 + 50 || q[3] < view.z0 - 50 || q[1] > view.z1 + 50) return }
      if (shown && !shown(lines, i)) return
      L.forEach(([x, z], k) => { const [px, py] = P(x, z); if (k) g.lineTo(px, py); else g.moveTo(px, py) })
    })
    g.stroke()
  }
}
/** THE NARROW WAYS (meta.paths — paths.ts: paths to the lakes and valleys, shortcuts, the towns' alleys): a thin dashed
 *  line in the tracks' brown, `w` px; the SECRET passages are on no map. */
export function drawPaths(g: CanvasRenderingContext2D, meta: MapMeta, P: Project, w: number, view?: { x0: number; z0: number; x1: number; z1: number }, shown?: LineShown): void {
  const ps = meta.paths
  if (!ps?.lines.length) return
  g.lineJoin = g.lineCap = 'round'
  for (const pass of [0, 1]) {
    g.setLineDash(pass ? [w * 2.2, w * 1.6] : [])
    g.strokeStyle = pass ? 'rgba(120, 78, 44, 0.95)' : 'rgba(250, 236, 205, 0.75)'; g.lineWidth = pass ? w : w * 2
    g.beginPath()
    ps.lines.forEach((L, i) => {
      if (ps.kind[i] === 'secret') return
      if (view && !L.some(([x, z]) => x > view.x0 - 50 && x < view.x1 + 50 && z > view.z0 - 50 && z < view.z1 + 50)) return
      if (shown && !shown(ps.lines, i)) return
      L.forEach(([x, z], k) => { const [px, py] = P(x, z); if (k) g.lineTo(px, py); else g.moveTo(px, py) })
    })
    g.stroke()
  }
  g.setLineDash([])
}
/** YOUR PLANE (the Kestrel — 2026-12-02, the user: "mark the plane's place on the map"): a white disc rimmed in the
 *  game's amber, a plane's top view in it turned to its heading (`heading`: rad, clockwise from north on the chart);
 *  drawn over the fog, as GTA marks your own aircraft. `k` its size. */
export function drawPlane(g: CanvasRenderingContext2D, x: number, y: number, k: number, heading: number): void {
  g.save()
  g.translate(x, y)
  g.fillStyle = 'rgba(255, 255, 255, 0.97)'; g.strokeStyle = '#f5a623'; g.lineWidth = 2.2 * k
  g.beginPath(); g.arc(0, 0, 11 * k, 0, Math.PI * 2); g.fill(); g.stroke()
  g.rotate(heading)
  g.fillStyle = '#1c2a3a'
  const s = k * 0.95
  g.beginPath()
  // (nose up: the fuselage, the high wing across, the tailplane)
  g.moveTo(0, -8 * s); g.lineTo(1.2 * s, -6.5 * s); g.lineTo(1.2 * s, -2.6 * s); g.lineTo(8.4 * s, -1.6 * s); g.lineTo(8.4 * s, 0.4 * s)
  g.lineTo(1.2 * s, 0.6 * s); g.lineTo(0.9 * s, 5 * s); g.lineTo(3.6 * s, 5.8 * s); g.lineTo(3.6 * s, 7.2 * s); g.lineTo(0, 7 * s)
  g.lineTo(-3.6 * s, 7.2 * s); g.lineTo(-3.6 * s, 5.8 * s); g.lineTo(-0.9 * s, 5 * s); g.lineTo(-1.2 * s, 0.6 * s); g.lineTo(-8.4 * s, 0.4 * s)
  g.lineTo(-8.4 * s, -1.6 * s); g.lineTo(-1.2 * s, -2.6 * s); g.lineTo(-1.2 * s, -6.5 * s)
  g.closePath(); g.fill()
  g.restore()
}

/** A place of the outland (the World Tree, the crater, the mesa, the arch, a view, a lake) and a peak: its mark. */
const OUT_ICON: Record<OutPlace['kind'], string> = { worldtree: '♣', crater: '◎', mesa: '▬', arch: '∩', peak: '▲', view: '◭', pass: '⇡', lake: '≈', canyon: '⋁', rocks: '∎', bog: '∴', ford: '≋' }
export function drawOutPlace(g: CanvasRenderingContext2D, kind: OutPlace['kind'], x: number, y: number, k: number): void {
  const big = kind === 'worldtree'
  g.fillStyle = big ? 'rgba(232, 246, 214, 0.97)' : 'rgba(255, 246, 228, 0.95)'
  g.beginPath(); g.arc(x, y, (big ? 11 : 9) * k, 0, Math.PI * 2); g.fill()
  g.strokeStyle = big ? '#2f6a22' : '#8a3a1c'; g.lineWidth = 1.6 * k; g.stroke()
  g.fillStyle = big ? '#2a5a1e' : '#5a2a14'
  g.font = `600 ${Math.round((big ? 15 : 12) * k)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(OUT_ICON[kind], x, y + 0.5 * k)
}

/** The tracks (rock-crawling routes dashed) and the bridges, `w` px wide, the ones whose box meets the view. */
export function drawTracks(g: CanvasRenderingContext2D, meta: MapMeta, P: Project, w: number, view: { x0: number; z0: number; x1: number; z1: number }, shown?: LineShown): void {
  const rough = new Set(meta.trails.rough ?? [])
  const boxes = trackBoxes(meta)
  g.lineJoin = g.lineCap = 'round'
  for (const pass of [0, 1]) {
    meta.trails.lines.forEach((L, i) => {
      const b = boxes[i]
      if (b[2] < view.x0 || b[0] > view.x1 || b[3] < view.z0 || b[1] > view.z1) return
      if (shown && !shown(meta.trails.lines, i)) return
      g.beginPath()
      L.forEach(([x, z], k) => { const [px, py] = P(x, z); if (k) g.lineTo(px, py); else g.moveTo(px, py) })
      g.setLineDash(rough.has(i) ? [w * 1.3, w] : [])
      g.strokeStyle = pass ? (rough.has(i) ? 'rgba(110, 70, 40, 0.95)' : 'rgba(135, 88, 50, 0.95)') : 'rgba(250, 236, 205, 0.9)'
      g.lineWidth = pass ? w : w * 2
      g.stroke()
    })
  }
  g.setLineDash([])
  for (const br of meta.bridges ?? []) {
    const [ax, ay] = P(br.x0, br.z0), [bx, by] = P(br.x1, br.z1)
    g.strokeStyle = '#3b2616'; g.lineWidth = w * 2.2
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke()
  }
}
const boxCache = new WeakMap<MapMeta, [number, number, number, number][]>()
function trackBoxes(meta: MapMeta): [number, number, number, number][] {
  let b = boxCache.get(meta)
  if (!b) {
    b = meta.trails.lines.map((L) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
      for (const [x, z] of L) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z) }
      return [x0, z0, x1, z1] as [number, number, number, number]
    })
    boxCache.set(meta, b)
  }
  return b
}

/** A route: the part still ahead (from route point `from` and the car's spot on it), a dark edge under the violet, the
 *  off-road legs dashed. */
export function drawRoute(g: CanvasRenderingContext2D, pts: Float32Array, off: Uint8Array, P: Project, w: number, from = 0, start?: [number, number]): void {
  const n = pts.length / 2
  if (n < 2) return
  g.lineJoin = g.lineCap = 'round'
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? ROUTE : 'rgba(30, 10, 50, 0.75)'
    g.lineWidth = pass ? w : w + 2.5
    // (runs of the same kind in one path each)
    let s = from
    while (s < n - 1) {
      const kind = off[s]
      g.setLineDash(kind ? [w * 1.6, w * 1.3] : [])
      g.beginPath()
      const [ax, ay] = s === from && start ? P(start[0], start[1]) : P(pts[2 * s], pts[2 * s + 1])
      g.moveTo(ax, ay)
      while (s < n - 1 && off[s] === kind) { const [bx, by] = P(pts[2 * s + 2], pts[2 * s + 3]); g.lineTo(bx, by); s++ }
      g.stroke()
    }
  }
  g.setLineDash([])
}

/** The WAYPOINT: a violet pin (its point at x, y). */
export function drawPin(g: CanvasRenderingContext2D, x: number, y: number, k: number, colour = ROUTE): void {
  g.save()
  g.translate(x, y)
  g.fillStyle = colour; g.strokeStyle = '#fff'; g.lineWidth = 2 * k
  g.beginPath()
  g.moveTo(0, 0)
  g.bezierCurveTo(-3 * k, -6 * k, -8 * k, -9 * k, -8 * k, -15 * k)
  g.arc(0, -15 * k, 8 * k, Math.PI, 0)
  g.bezierCurveTo(8 * k, -9 * k, 3 * k, -6 * k, 0, 0)
  g.closePath(); g.fill(); g.stroke()
  g.fillStyle = '#fff'
  g.beginPath(); g.arc(0, -15 * k, 3 * k, 0, Math.PI * 2); g.fill()
  g.restore()
}

/** A map label with a pale halo (legible on any ground). */
/** (co-op) a claim on a map: its circle tinted and edged dashed in its owner's colour, a little flag at its middle. */
export function drawClaim(g: CanvasRenderingContext2D, x: number, y: number, rPx: number, colour: string, k: number, mine: boolean): void {
  g.save()
  g.globalAlpha = 0.22
  g.fillStyle = colour
  g.beginPath(); g.arc(x, y, rPx, 0, Math.PI * 2); g.fill()
  g.globalAlpha = 1
  g.strokeStyle = colour; g.lineWidth = (mine ? 2.6 : 2) * k
  g.setLineDash([5 * k, 3.5 * k])
  g.stroke()
  g.setLineDash([])
  // the flag: a pole and a pennant
  g.strokeStyle = '#16120d'; g.lineWidth = 1.6 * k
  g.beginPath(); g.moveTo(x, y + 6 * k); g.lineTo(x, y - 9 * k); g.stroke()
  g.fillStyle = colour; g.strokeStyle = '#fff'; g.lineWidth = 1.2 * k
  g.beginPath(); g.moveTo(x, y - 9 * k); g.lineTo(x + 9 * k, y - 6 * k); g.lineTo(x, y - 3 * k); g.closePath(); g.fill(); g.stroke()
  g.restore()
}

/** (co-op) whose land it is, over its flag: a dark tag with the owner's colour down its left edge (the HUD's look). */
export function claimTag(g: CanvasRenderingContext2D, t: string, x: number, y: number, colour: string, k: number): void {
  g.save()
  g.font = `700 ${Math.round(11.5 * k)}px 'Barlow Condensed', system-ui`
  const w = g.measureText(t.toUpperCase()).width + 12 * k, h = 15 * k
  g.fillStyle = 'rgba(8, 8, 10, 0.82)'; g.fillRect(x - w / 2, y - h, w, h)
  g.fillStyle = colour; g.fillRect(x - w / 2, y - h, 3 * k, h)
  g.fillStyle = '#f4efe6'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(t.toUpperCase(), x + 1.5 * k, y - h / 2 + 0.5 * k)
  g.restore()
}

/** (co-op) a claim as the maps get it. */
export interface ClaimMark { x: number; z: number; r: number; colour: string; name: string; mine: boolean }

export function label(g: CanvasRenderingContext2D, t: string, x: number, y: number, color: string, size: number, italic: boolean): void {
  g.font = `${italic ? 'italic ' : ''}600 ${size}px 'Barlow Condensed', system-ui`
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.lineWidth = 3; g.strokeStyle = 'rgba(255, 248, 232, 0.85)'; g.strokeText(t, x, y)
  g.fillStyle = color; g.fillText(t, x, y)
}

/** Is this place on the MAP at all? (2026-11-12, round 2 — the Wardens' 502 ruins crowded the chart with "?"s: a
 *  small ruin is drawn once FOUND; the ones seen from far — the beacon towers, the giants — always, as the other places.) */
export const wardenBig = (l: Landmark): boolean => l.style === 'tower' || l.style === 'giant' || l.style === 'town' || l.style === 'fort'
export const onMap = (l: Landmark, found: boolean): boolean => l.kind !== 'warden' || found || wardenBig(l)

/** A place's icon: a pale disc with its glyph once found, a dark one with "?" until then. */
export function drawPlace(g: CanvasRenderingContext2D, l: Landmark, found: boolean, x: number, y: number, k: number): void {
  // (a GARAGE — GTA's own colour for it: a yellow square, a dark wrench — docs/GARAGE.md)
  if (l.kind === 'shop') {
    const r = 9.5 * k
    g.fillStyle = '#f2b01e'; g.fillRect(x - r, y - r, r * 2, r * 2)
    g.strokeStyle = '#2a1a08'; g.lineWidth = 1.8 * k; g.strokeRect(x - r, y - r, r * 2, r * 2)
    g.fillStyle = '#1e1306'
    g.font = `700 ${Math.round(13 * k)}px system-ui`
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('⚒', x, y + 0.5 * k)
    return
  }
  // (a PETROL STATION — docs/PLAN_fuel_chute.md §5.3: a red square, a pale pump drawn on it — no font's glyph)
  if (l.kind === 'fuel') {
    const r = 9 * k
    g.fillStyle = '#c8321c'; g.fillRect(x - r, y - r, r * 2, r * 2)
    g.strokeStyle = '#2a0c06'; g.lineWidth = 1.8 * k; g.strokeRect(x - r, y - r, r * 2, r * 2)
    g.fillStyle = '#fff3e0'
    g.fillRect(x - 5 * k, y - 6 * k, 6.5 * k, 12 * k)
    g.fillStyle = '#c8321c'; g.fillRect(x - 3.6 * k, y - 4.6 * k, 3.7 * k, 3.2 * k)
    g.strokeStyle = '#fff3e0'; g.lineWidth = 1.5 * k
    g.beginPath(); g.moveTo(x + 1.5 * k, y - 3 * k); g.lineTo(x + 4.5 * k, y - 1 * k); g.lineTo(x + 4.5 * k, y + 4 * k); g.lineTo(x + 3 * k, y + 5 * k); g.stroke()
    return
  }
  g.fillStyle = found ? 'rgba(255, 246, 228, 0.95)' : 'rgba(60, 42, 30, 0.75)'
  g.beginPath(); g.arc(x, y, 9 * k, 0, Math.PI * 2); g.fill()
  g.strokeStyle = found ? '#8a3a1c' : 'rgba(255, 240, 220, 0.85)'; g.lineWidth = 1.6 * k; g.stroke()
  g.fillStyle = found ? '#5a2a14' : '#fff6ea'
  g.font = `${Math.round(11 * k)}px system-ui`
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(found ? ICON[l.kind] : '?', x, y + 0.5 * k)
}

import { SEA_BOX, marshK } from './lakeland'
import { snowCover } from './snowland'
