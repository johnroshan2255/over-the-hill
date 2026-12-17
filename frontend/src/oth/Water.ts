import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import type { MapData } from './MapData'
import { LAKE_DISC, RIVER_WIDEN, STREAM_WIDEN } from './mapPrep'
import { FALL_LEAD, fallLip } from './Falls'
import { POND_GLSL } from './pond'
import { SEA_BOX, seaDist } from './lakeland'
import type { Tier } from './quality'
import { HEIGHT_GLSL, type Terrain } from './Terrain'
import { SHADOW_GLSL } from './TerrainShadow'
import { gameParams } from '../settings'

/**
 * WATER — the lake and the ponds (a disc each at its level) and the FLOWING water — the river and the streams (a ribbon
 * along each centre line at its sloping surface) — ALL ONE LOOK, the pond water (pond.ts — 2026-12-02, the user: "the
 * same pond water in all places"): calm, see-through green-teal → deep teal, the sky by Fresnel, sun glints on drifting
 * ripples — on the ribbons drifting with the current. The depth under every pixel comes from the height grid itself
 * (HEIGHT_GLSL: no depth pre-pass); a thin white line where the water meets the bank. (The falls' sheets: Falls.ts,
 * the same water.)
 */
/** COST TESTS (docs/PERF.md, abq.mjs): ?wcut=sky,sun,atmos,depth,flat — a part of the water's shader cut. */
function wcut(): Record<string, string> {
  const o: Record<string, string> = {}
  for (const k of (gameParams().get('wcut') ?? '').split(',')) if (k) o[`WC_${k.toUpperCase()}`] = ''
  return o
}

export class Water {
  readonly group = new GFX.Group()
  /** The still water's material for a pool of its own (its depth per vertex: aUV.x) — the outland's lakes (Wonders). */
  readonly poolMaterial: () => GFX.ShaderMaterial
  private readonly still: GFX.ShaderMaterial
  /** The wetlands' water's material (addWetland): the still water's, its sheet wherever it lies — no owner to ask. */
  private readonly wetMaterial: GFX.ShaderMaterial
  /** The sea's (addSea): the wetlands' sheet with its depth read a pixel, never faded with distance. */
  private readonly seaMaterial: GFX.ShaderMaterial
  /** The players' ponds (GroundEdits.ts): a disc each, at its level (eased up as it fills). */
  private readonly dug = new Map<string, GFX.Mesh>()

  constructor(map: MapData, atmos: Atmosphere, terrain: Terrain, tier: Tier, rockFootprint: GFX.Texture) {
    const t = terrain.uniforms
    const uniforms = {
      ...atmos.uniforms,
      uHIn: t.uHIn, uHFar: t.uHFar, uInGrid: t.uInGrid, uFarGrid: t.uFarGrid, uInScale: t.uInScale, uFarScale: t.uFarScale, uBoxHalf: t.uBoxHalf, uWays: t.uWays, uWayIx: t.uWayIx,
      uShBox: t.uShBox, uShWorld: t.uShWorld, uShBoxGrid: t.uShBoxGrid, uShOn: t.uShOn, uTreeSh: t.uTreeSh, uTreeShGrid: t.uTreeShGrid, uTreeShOn: t.uTreeShOn,
      uRocks: { value: rockFootprint },
      // (the ground the still water owns — mapPrep.ts waterOwner: the lake / ponds draw only on it, the ribbons off it)
      uOwn: { value: map.waterTex }, uOwnGrid: { value: new GFX.Vector3(map.meta.mask.n, map.meta.mask.step, map.meta.mask.origin) },
    }
    const material = (rapids: boolean) => new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms,
      defines: { ...(tier.spec ? { OTH_SPEC: '' } : {}), ...(rapids ? { RAPIDS: '' } : {}), ...wcut(), ...(gameParams().get('water') === 'oth' ? { OTH_WATER: '' } : {}) },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: GFX.DoubleSide,
    })
    const still = material(false), flowing = material(true)
    this.still = still
    this.wetMaterial = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3, uniforms,
      defines: { ...(tier.spec ? { OTH_SPEC: '' } : {}), WET_SHEET: '', ...wcut() },
      vertexShader: VERT_WET, fragmentShader: FRAG, transparent: true, depthWrite: false, side: GFX.DoubleSide,
    })
    this.seaMaterial = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3, uniforms,
      defines: { ...(tier.spec ? { OTH_SPEC: '' } : {}), SEA_SHEET: '', ...wcut() },
      vertexShader: VERT_WET, fragmentShader: FRAG, transparent: true, depthWrite: false, side: GFX.DoubleSide,
    })
    // A POOL OF ITS OWN (the outland's lakes — Wonders.addLakes): the still water's own shader, its depth from the
    //  pool's shape (aUV.x)
    this.poolMaterial = () => new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3, uniforms,
      defines: { ...(tier.spec ? { OTH_SPEC: '' } : {}), STILL_POOL: '' },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: GFX.DoubleSide,
    })
    // the lake: a disc round its ellipse (the shore clips it); the PONDS and small lakes: a disc each, at its level —
    // all in ONE mesh (2026-11-02: a draw each, up to 17 in a view, most of them behind the hills); the parts under
    // the banks cost little: the water is drawn after the terrain, its depth test drops them before they're shaded
    const pos: number[] = [], idx: number[] = []
    const disc = (cx: number, cz: number, rx: number, rz: number, rot: number, level: number, seg: number) => {
      const g = new GFX.CircleGeometry(1, seg)
      g.rotateX(-Math.PI / 2)
      g.scale(rx, 1, rz)
      g.rotateY(-rot)
      g.translate(cx, level, cz)
      const base = pos.length / 3
      pos.push(...(g.attributes.position.array as Float32Array))
      for (const i of g.index!.array) idx.push(base + i)
      g.dispose()
    }
    const L = map.meta.water.lake
    disc(L.cx, L.cz, L.rx * LAKE_DISC, L.rz * LAKE_DISC, L.rot, L.level, 96)
    for (const P of map.meta.water.ponds ?? []) disc(P.cx, P.cz, P.rx, P.rz, P.rot, P.level, 48)
    const g = new GFX.BufferGeometry()
    const n = pos.length / 3
    g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
    g.setAttribute('aFlow', new GFX.BufferAttribute(new Float32Array(n * 2), 2))
    g.setAttribute('aUV', new GFX.BufferAttribute(new Float32Array(n * 4), 4))
    g.setIndex(idx)
    g.computeBoundingSphere()
    const m = new GFX.Mesh(g, still)
    m.renderOrder = 5
    this.group.add(m)
    // the river (and on beyond the box, where the desert's gorge goes on) and the streams: ribbons (the banks clip
    // them) — one draw for all of them
    const r = map.meta.water.river, out = map.meta.water.riverOut
    // (a stream that runs over a fall's lip stops at the lip — Falls.ts fallLip, the ground's real edge: the runs above
    //  the valley's Hidden Falls and Veil Falls hung on out over the drop, 20 m up in front of their cliffs)
    const lips = (map.meta.water.falls ?? []).map((F) => fallLip(map, F)).filter((p) => p !== null)
    const streams = (map.meta.water.streams ?? []).map((S) => intoRiver(trimAtLips(S, lips), r))
    this.group.add(ribbons([{ ...r, widen: RIVER_WIDEN, stream: false }, ...(out ? [{ ...out, widen: RIVER_WIDEN, stream: false }] : []), ...streams.map((S) => ({ ...S, widen: STREAM_WIDEN, stream: true }))].filter((L) => L.x.length > 1).map(downstreamFirst).map(smooth).map((L) => meetStill(L, map)), flowing, lips.length ? { h: (x, z) => map.height(x, z), near: (x, z) => lips.some((p) => Math.hypot(x - p.x, z - p.z) < 14) } : undefined))
  }

  /** A PLAYER'S POND (GroundEdits.ts — dug in a claim): the still water's disc at (x, z), r across, its surface at y
   *  (moved as it fills: `setDugLevel`). The ground it owns is MapData.addPond's. */
  addDug(id: string, x: number, z: number, r: number, y: number): void {
    this.removeDug(id)
    const g = new GFX.CircleGeometry(r * 1.06, 48)
    g.rotateX(-Math.PI / 2)
    const n = g.attributes.position.count
    g.setAttribute('aFlow', new GFX.BufferAttribute(new Float32Array(n * 2), 2))
    g.setAttribute('aUV', new GFX.BufferAttribute(new Float32Array(n * 4), 4))
    g.computeBoundingSphere()
    const m = new GFX.Mesh(g, this.still)
    m.position.set(x, y, z)
    m.renderOrder = 5
    this.group.add(m)
    this.dug.set(id, m)
  }
  /**
   * THE WETLANDS' WATER (2026-12-13 — the user: "see its not water, just blue colour … each watery place must be in a
   * basin … add actual water"): the pools dug at load (mapPrep.carveWetlands) and THE PONDS' OWN WATER in them — its
   * depth from the height grid under each pixel, the shallows clear over the silt, the sky by Fresnel, the ripples, the
   * sun's glint, the thin foam line at the waterline (stillLook). A sheet a 2 km tile, WET_MARGIN under the ground as it
   * was: the banks stand over it and the depth test drops it there before it's shaded. Once, after MapData.dryAround
   * (World); the arrays let go once on the GPU. One draw a tile in view.
   */
  /** The wetlands' sheets, each a tile (mapPrep: 1 km), drawn only within WET_FAR of the camera (World.update). */
  private readonly wet: GFX.Mesh[] = []
  updateWet(cam: GFX.Vector3): void {
    for (const m of this.wet) {
      const s = m.geometry.boundingSphere!
      m.visible = Math.hypot(s.center.x - cam.x, s.center.y - cam.y, s.center.z - cam.z) - s.radius < WET_FAR
    }
  }
  addWetland(map: MapData): number {
    let n = 0
    if (gameParams().get('wetsheet') === '0') return 0
    for (const S of map.wetSheets) {
      const g = new GFX.BufferGeometry()
      g.setAttribute('position', new GFX.BufferAttribute(S.pos, 3))
      g.setAttribute('aDep', new GFX.BufferAttribute(S.dep, 1))
      g.setIndex(new GFX.BufferAttribute(S.idx, 1))
      g.computeBoundingSphere()
      g.releasable = true
      const m = new GFX.Mesh(g, this.wetMaterial)
      m.renderOrder = 5
      this.group.add(m)
      this.wet.push(m)
      n += S.idx.length / 3
    }
    if (gameParams().get('wetkeep') !== '1') map.wetSheets = []
    return n
  }
  /**
   * THE SEA'S WATER (2026-12-17 — lakeland.ts, mapPrep.seaCut): one sheet at its level over its coast's box, 48 m cells
   * wherever a corner is within 80 m of the sea — the land behind stands over its level, the depth test drops the sheet
   * there before it's shaded. The ponds' own look (stillLook), its depth read from the ground under each pixel (the
   * shore exact), drawn as far as the land is: no fade. One draw. Nothing with ?sea=0 (meta.sea absent).
   */
  addSea(map: MapData): number {
    const S = map.meta.sea
    if (!S) return 0
    const C = 48, x0 = SEA_BOX[0] - 100, z0 = SEA_BOX[1], nx = Math.ceil((Math.min(SEA_BOX[2], -map.meta.far.origin) - x0) / C), nz = Math.ceil((SEA_BOX[3] - z0) / C)
    const wet = new Uint8Array((nx + 1) * (nz + 1))
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) wet[j * (nx + 1) + i] = seaDist(x0 + i * C, z0 + j * C) > -80 ? 1 : 0
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3), idx: number[] = []
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const q = (j * (nx + 1) + i) * 3; pos[q] = x0 + i * C; pos[q + 1] = S.level; pos[q + 2] = z0 + j * C }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1
      if (wet[a] | wet[b] | wet[c] | wet[d]) idx.push(a, c, b, b, c, d)
    }
    if (!idx.length) return 0
    const g = new GFX.BufferGeometry()
    g.setAttribute('position', new GFX.BufferAttribute(pos, 3))
    g.setAttribute('aDep', new GFX.BufferAttribute(new Float32Array(pos.length / 3), 1))
    g.setIndex(new GFX.BufferAttribute(new Uint32Array(idx), 1))
    g.computeBoundingSphere()
    g.releasable = true
    const m = new GFX.Mesh(g, this.seaMaterial)
    m.renderOrder = 5
    this.group.add(m)
    return idx.length / 3
  }
  setDugLevel(id: string, y: number): void { const m = this.dug.get(id); if (m) m.position.y = y }
  removeDug(id: string): void {
    const m = this.dug.get(id)
    if (!m) return
    this.group.remove(m); m.geometry.dispose(); this.dug.delete(id)
  }
}

/** A line as the ribbons take it, downstream first: the valley's river and streams are written that way, the desert's
 *  river from its head (104 m) down to the gorge (66 m) — read as it was, it flowed uphill and its rapids were still. */
function downstreamFirst<L extends { x: number[]; z: number[]; y: number[]; hw: number[] }>(L: L): L {
  return L.y[0] > L.y[L.y.length - 1] ? { ...L, x: [...L.x].reverse(), z: [...L.z].reverse(), y: [...L.y].reverse(), hw: [...L.hw].reverse() } : L
}

type Line = { x: number[]; z: number[]; y: number[]; hw: number[]; wk?: number[] }
/** A stream's line without the points out past a fall's lip at its level (over the drop): the first of them moved back
 *  onto the lip's edge, the rest dropped. */
function trimAtLips<L extends Line>(L: L, lips: NonNullable<ReturnType<typeof fallLip>>[]): L {
  let cur: L = L
  for (const p of lips) {
    const past = cur.x.map((x, i) => {   // (each point's way past the lip, −1 none)
      const ex = x - p.x, ez = cur.z[i] - p.z, along = ex * p.dx + ez * p.dz, side = -ex * p.dz + ez * p.dx
      // (from FALL_LEAD up the lip on: the fall's sheet begins there, on the stream's surface — Falls.ts; its end 1.5 m under it)
      return along > -FALL_LEAD + 1.5 && along < 30 && Math.abs(side) < p.hw * 2 + 4 && Math.abs(cur.y[i] - p.y) < Math.min(1.5, 0.4 * p.drop) ? along : -1
    })
    if (!past.some((a) => a > 0)) continue
    const x: number[] = [], z: number[] = [], y: number[] = [], hw: number[] = [], wk: number[] = []
    let moved = false
    for (let i = 0; i < cur.x.length; i++) {
      if (past[i] < 0) { x.push(cur.x[i]); z.push(cur.z[i]); y.push(cur.y[i]); hw.push(cur.hw[i]); if (cur.wk) wk.push(cur.wk[i]); continue }
      // (the past points are at one end — the run's downstream end: keep one, on the edge, next to the kept ones)
      const nextKept = (i > 0 && past[i - 1] < 0) || (i < cur.x.length - 1 && past[i + 1] < 0)
      if (nextKept && !moved) { moved = true; x.push(cur.x[i] - p.dx * (past[i] + FALL_LEAD - 1.5)); z.push(cur.z[i] - p.dz * (past[i] + FALL_LEAD - 1.5)); y.push(cur.y[i]); hw.push(cur.hw[i]); if (cur.wk) wk.push(cur.wk[i]) }
    }
    cur = { ...cur, x, z, y, hw, ...(cur.wk ? { wk } : {}) }
  }
  return cur
}

/** A stream whose mouth is on the river runs on 16 m into it (its own way): it fades out in the river's water
 *  (waterOwner A), and where it meets the river end to end — the desert's creek into the river's head — the two ribbons'
 *  square-cut ends left a wedge of bed between them. */
function intoRiver<L extends Line>(S: L, R: Line): L {
  const n = S.x.length
  if (n < 2) return S
  const m = S.y[0] <= S.y[n - 1] ? 0 : n - 1, p = m === 0 ? 1 : n - 2
  let best = Infinity, rhw = 0
  for (let i = 0; i < R.x.length; i++) { const d = Math.hypot(R.x[i] - S.x[m], R.z[i] - S.z[m]); if (d < best) { best = d; rhw = R.hw[i] } }
  if (best > rhw * 1.5 + 4) return S
  let dx = S.x[m] - S.x[p], dz = S.z[m] - S.z[p]
  const l = Math.hypot(dx, dz) || 1
  dx /= l; dz /= l
  const add = <T,>(a: T[], v: T) => (m === 0 ? [v, ...a] : [...a, v])
  return { ...S, x: add(S.x, S.x[m] + dx * 16), z: add(S.z, S.z[m] + dz * 16), y: add(S.y, S.y[m]), hw: add(S.hw, S.hw[m]), ...(S.wk ? { wk: add(S.wk, S.wk[m]) } : {}) }
}

/** A line resampled every ≤ 4 m through a Catmull-Rom of its points (the height and the half width linear): the
 *  ribbon's edges were straight 18–26 m chords with a corner at every point (2026-11-04, the user's screenshot of the
 *  desert's lagoon). */
function smooth<L extends Line>(L: L): L {
  const n = L.x.length
  if (n < 3) return L
  const x: number[] = [], z: number[] = [], y: number[] = [], hw: number[] = [], wk: number[] = []
  const P = (i: number) => Math.min(n - 1, Math.max(0, i))
  for (let k = 0; k < n - 1; k++) {
    const len = Math.hypot(L.x[k + 1] - L.x[k], L.z[k + 1] - L.z[k]), m = Math.max(1, Math.ceil(len / 4))
    const a = P(k - 1), b = k, c = k + 1, d = P(k + 2)
    for (let i = 0; i < m; i++) {
      const t = i / m, t2 = t * t, t3 = t2 * t
      const cr = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3)
      x.push(cr(L.x[a], L.x[b], L.x[c], L.x[d])); z.push(cr(L.z[a], L.z[b], L.z[c], L.z[d]))
      y.push(L.y[b] + (L.y[c] - L.y[b]) * t); hw.push(L.hw[b] + (L.hw[c] - L.hw[b]) * t)
      if (L.wk) wk.push(L.wk[b] + (L.wk[c] - L.wk[b]) * t)
    }
  }
  x.push(L.x[n - 1]); z.push(L.z[n - 1]); y.push(L.y[n - 1]); hw.push(L.hw[n - 1])
  if (L.wk) wk.push(L.wk[n - 1])
  return { ...L, x, z, y, hw, ...(L.wk ? { wk } : {}) }
}

/** A ribbon's line meeting the lake / pond it runs into or out of at that water's EXACT level (on its fine 4 m line:
 *  mapPrep.ts reconcileWater eases the meta's 18–26 m points, and between two of them the surface was already 15 cm
 *  down where the two waters hand over — a crack of bed showing between them): on the still water's ground (and a cell
 *  round it — MapData.stillLevel — at its middle or either edge: the shore crosses a channel aslant) at its level, held
 *  there 6 m on, then changing by at most 5 % until it meets its own profile. */
function meetStill<L extends Line & { widen: number }>(L: L, map: MapData): L {
  const n = L.x.length, HOLD = 6, SLOPE = 0.05
  const s = new Float64Array(n)
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(L.x[i] - L.x[i - 1], L.z[i] - L.z[i - 1])
  const lv = L.x.map((x, i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
    let tx = L.x[b] - L.x[a], tz = L.z[b] - L.z[a]
    const l = Math.hypot(tx, tz) || 1, w = L.hw[i] * (L.wk ? L.wk[i] : L.widen)
    tx /= l; tz /= l
    return map.stillLevel(x, L.z[i]) ?? map.stillLevel(x - tz * w, L.z[i] + tx * w) ?? map.stillLevel(x + tz * w, L.z[i] - tx * w)
  })
  if (lv.every((v) => v === null)) return L
  const y = [...L.y]
  // (… HANDED BACK to its own profile over the 40 m after the hold, and never under the ground — 2026-11-30: a stream
  //  steeper than 5 % never met its profile again, held under its own bed for its whole length — stream 21, 150 m of
  //  dry gravel from its pond up to the fall over it, its ribbon 3–9 m under the ground)
  const BACK = 40
  const pull = (i: number, at: number, level: number) => {
    const d = Math.abs(s[i] - at)
    if (d >= HOLD + BACK) return
    const r = SLOPE * Math.max(0, d - HOLD), held = Math.min(Math.max(y[i], level - r), level + r)
    const u = Math.max(0, d - HOLD) / BACK, k = u * u * (3 - 2 * u)
    y[i] = held + (y[i] - held) * k
  }
  for (let i = 0, at = NaN, level = 0; i < n; i++) { const v = lv[i]; if (v !== null) { at = s[i]; level = v } if (!Number.isNaN(at)) pull(i, at, level) }
  for (let i = n - 1, at = NaN, level = 0; i >= 0; i--) { const v = lv[i]; if (v !== null) { at = s[i]; level = v } if (!Number.isNaN(at)) pull(i, at, level) }
  // (off the still water itself, 10 cm over the bed at the least: drawn — the bed was carved to the stream's own surface)
  for (let i = 0; i < n; i++) if (lv[i] === null) y[i] = Math.max(y[i], map.height(L.x[i], L.z[i]) + 0.1)
  return { ...L, y }
}

/** Flowing-water ribbons, one mesh: each along x / z (surface y, half width hw × widen each side — less on the inside
 *  of a tight bend, where the offset edge folded over itself into a sharp corner), downstream toward index 0 — aFlow =
 *  the downstream direction × speed (faster where the surface drops more), aUV = (metres downstream from its source,
 *  metres across, −1 … 1 across: the outer edge fades out, never a cut). */
/** The ground for a ribbon held back over a fall's drop: its height, and whether a point is by a lip. */
interface Ground { h: (x: number, z: number) => number; near: (x: number, z: number) => boolean }
function ribbons(lines: (Line & { widen: number; stream: boolean })[], mat: GFX.Material, ground?: Ground): GFX.Mesh {
  const total = lines.reduce((a, L) => a + L.x.length, 0)
  const pos = new Float32Array(total * 2 * 3), flow = new Float32Array(total * 2 * 2), uv = new Float32Array(total * 2 * 4), idx: number[] = []
  let o = 0
  for (const { x, z, y, hw, wk, widen, stream } of lines) {
    o += ribbon(x, z, y, hw, wk ?? null, widen, stream, pos, flow, uv, idx, o, ground)
  }
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.BufferAttribute(pos, 3))
  g.setAttribute('aFlow', new GFX.BufferAttribute(flow, 2))
  g.setAttribute('aUV', new GFX.BufferAttribute(uv, 4))
  g.setIndex(idx)
  g.computeBoundingSphere()
  const m = new GFX.Mesh(g, mat)
  m.renderOrder = 5
  return m
}
/** One ribbon written from vertex pair o on; returns its pair count. */
function ribbon(x: number[], z: number[], y: number[], hw: number[], wk: number[] | null, widen: number, stream: boolean, pos: Float32Array, flow: Float32Array, uv: Float32Array, idx: number[], o: number, ground?: Ground): number {
  const n = x.length
  // arc length from the source (the last point) down
  const s = new Float32Array(n)
  for (let i = n - 2; i >= 0; i--) s[i] = s[i + 1] + Math.hypot(x[i + 1] - x[i], z[i + 1] - z[i])
  // the bend: the heading's turn per metre, over ±3 points (~±12 m)
  const head = new Float32Array(n), kap = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
    head[i] = Math.atan2(z[b] - z[a], x[b] - x[a])
    if (i > 0) { let d = head[i] - head[i - 1]; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; head[i] = head[i - 1] + d }
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3)
    kap[i] = b > a ? (head[b] - head[a]) / Math.max(0.5, s[a] - s[b]) : 0
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
    let tx = x[b] - x[a], tz = z[b] - z[a]
    const l = Math.hypot(tx, tz) || 1
    tx /= l; tz /= l
    // (the heading turning + bends the line toward the (−tz, tx) side — the first vertex's: its edge is the inner one;
    //  there the reach is held to 85 % of the bend's radius, never under the water's own half width)
    const w = hw[i] * (wk ? wk[i] : widen), inner = Math.max(hw[i] * 1.05, 0.85 / Math.max(1e-4, Math.abs(kap[i])))
    let wl = kap[i] > 0 ? Math.min(w, inner) : w, wr = kap[i] < 0 ? Math.min(w, inner) : w
    // (NEVER OUT OVER A DROP — 2026-12-17, the user's picture of a stream at a fall's lip: its widened edge a flat flap out
    //  in the air where the bank fell away. Walked out from the line: a side that meets its BANK — ground over the water —
    //  is kept whole (the bank clips it, as everywhere); one that never does is held to where the ground under it stood
    //  highest, never under 0.6 of its half width. Its bed lies under the water as every bed: that alone holds nothing back)
    // (only within 14 m of a fall's lip — the falls alone: every other river and stream as it was)
    if (ground && ground.near(x[i], z[i])) {
      const keep = (sx: number, sz: number, ww: number) => {
        let best = -1e9, at = ww
        for (let k = 0; k <= ww + 0.01; k += 0.5) {
          const g = ground.h(x[i] + sx * k, z[i] + sz * k)
          if (g > y[i]) return ww
          if (g > best + 0.02) { best = g; at = k }
        }
        return y[i] - best > 0.6 ? Math.max(hw[i] * 0.6, Math.min(ww, at + 0.5)) : ww
      }
      wl = keep(-tz, tx, wl); wr = keep(tz, -tx, wr)
    }
    pos.set([x[i] - tz * wl, y[i], z[i] + tx * wl, x[i] + tz * wr, y[i], z[i] - tx * wr], (o + i) * 6)
    const drop = Math.max(0, (y[b] - y[a]) / l) // (the surface's fall per metre, downstream)
    // (a stream calms over its last 30 m into the water it joins — the river, a lake: the same calm water at the mouth)
    const sp = Math.min(4.5, 1.3 + 30 * drop * (stream ? Math.min(1, (s[0] - s[i]) / 30) : 1))
    flow.set([-tx * sp, -tz * sp, -tx * sp, -tz * sp], (o + i) * 4)
    uv.set([s[i], -wl, -1, stream ? 1 : 0, s[i], wr, 1, stream ? 1 : 0], (o + i) * 8)
    if (i < n - 1) { const k = (o + i) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
  }
  return n
}

const VERT = /* glsl */ `
in vec2 aFlow;
in vec4 aUV;
out vec3 vWorld;
out vec2 vFlow;
out vec4 vUV;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz; // (identity but for the players' ponds: moved up as they fill)
  vFlow = aFlow;
  vUV = aUV;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`

// (the wetlands' sheets: their vertices where they lie, no flow, no ribbon's place)
/** How far the wetlands' water is drawn (m): faded out from 0.7 of it; past it the pools' painted beds are the water. */
export const WET_FAR = 1200
const VERT_WET = /* glsl */ `
in float aDep;
out vec3 vWorld;
out vec2 vFlow;
out vec4 vUV;
void main() {
  vWorld = position;
  vFlow = vec2(0.0);
  vUV = vec4(aDep, 0.0, 0.0, 0.0);   // (the depth at the vertex — mapPrep: the level over the ground as dug)
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${HEIGHT_GLSL}
${SHADOW_GLSL}
${POND_GLSL}
uniform sampler2D uOwn;
uniform vec3 uOwnGrid; // n, step, origin (the mask's 4 m grid)
in vec3 vWorld;
in vec2 vFlow;
in vec4 vUV; // (ribbons: metres downstream, metres across, −1 … 1 across, 1 on a stream)

// (SHALLOW, DEEP: the pond water's — pond.ts)
// the waterline LAPPING: a few cm up and down, in its own time along the shore (m — added to the depth)
float shoreLap(vec2 xz) {
  float ph = uTime * 1.25 + dot(xz, vec2(0.23, 0.17)) + texture(uNoise, xz / 23.0).r * 7.0;
  return 0.028 * sin(ph) + 0.012 * sin(ph * 2.3 + 1.7);
}
// (the foam's white: ?water=oth's streaks and shore line)
const vec3 FOAM = vec3(0.83, 0.89, 0.94);
// the desert's gueltas (≈ sRGB 97 91 44 looking down into one) and the sandstone their canyons mirror (paint.ts STONE)
// (2026-11-04, the stylised look: a pale glossy blue, light where shallow — was round 4's olive guelta)
// (2026-11-04, round 2 — the user's reference frames: an oasis lagoon a pale MILKY sky-blue, ≈ sRGB 172 198 222 — ours
//  read 136 166 193: lighter, the deep less dark; the walls in it the stacks' sandstone)
const vec3 G_SHALLOW = vec3(0.5, 0.7, 0.84);
const vec3 G_DEEP = vec3(0.26, 0.48, 0.68);
const vec3 G_WALL = vec3(0.44, 0.19, 0.11);

// THE STILL WATER's look — the lake and the ponds; a ribbon takes it as it comes to them (flowK: how much its ripples
// drift with the current)
vec4 stillLook(vec2 xz, float depth, vec3 V, float sun, float dcam, float flowK, float shoreM) {
  // ripples: two noise layers drifting (with the current, flowK of it), the surface lit — the pond water (pond.ts)
  // (ripples fade with distance: far water is calm — and no moiré; past 160 m, where they're gone, not read at all)
  vec2 slope = pondRipple(xz, vFlow * uTime * flowK, 1.0 - smoothstep(25.0, 160.0, dcam));
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  // body colour: see-through shallows → deep teal; the sky by Fresnel; the sun's glint
  // (the deep sooner — 2026-12-17, the user's frames: turquoise along the banks, blue-teal mid-river a metre or two down;
  //  and broad soft patches over it, lighter and darker, 30–60 m across: the water's own depth and silt, never one flat colour)
  float patchN = texture(uNoise, xz / 47.0 + vec2(uTime * 0.0015, 0.0)).g;
  float k = clamp(1.0 - exp(-depth * 0.95) + (patchN - 0.5) * 0.22, 0.0, 1.0), F;
  vec3 c = pondSurface(N, V, k, sun, F);
  // THE SHORE (2026-11-08, the user's screenshot — a milky pale band along the beach: "the sides of the water must be
  // properly shaded and look real good"): the water ABSORBS — clear at the edge, the bed showing through darkened and
  // tinted green-teal, deepening to the dark teal (its opacity 1 − e^(−1.4 d): 13 % at 10 cm, 57 % at 60 cm, 94 % at
  // 2 m), never a pale sheet; at the waterline a THIN broken foam line that LAPS in and out (the line's depth rising and
  // falling a few cm, unevenly along the shore) — the bank's wet band is main()'s
  float lap = shoreLap(xz);
  float dl = depth + lap;
  // (the white line at the waterline a little broader — the user's frames: a clear wavy white edge along every shore)
  // (by the metres from the waterline, not the depth: on a steep bank the few cm of depth were a hair's width — no line)
  float wav = texture(uNoise, xz / 5.0 + vec2(uTime * 0.02, 0.0)).r;
  float foam = smoothstep(-0.004, 0.004, dl) * (1.0 - smoothstep(0.12 + 0.2 * wav, 0.3 + 0.3 * wav, shoreM + lap * 4.0));
  if (foam > 0.0) foam *= (0.35 + 0.65 * smoothstep(0.25, 0.7, texture(uNoise, xz / 7.0 + vec2(uTime * 0.01, 0.0)).r)) * (1.0 - smoothstep(60.0, 140.0, dcam)); // (a soft line, thicker and thinner along the shore — never dashes)
  c = mix(c, vec3(0.86, 0.9, 0.92) * (ambient(vec3(0.0, 1.0, 0.0)) * 1.3 + uSunColor * 0.5 * sun), foam * 0.8);
  // (MILKY: the bed shows only in the first few cm — 0.35 at once, opaque by ~1 m; it was clear glass to 2 m)
  float alpha = clamp((0.35 + 0.65 * (1.0 - exp(-max(dl, 0.0) * 2.6))) * smoothstep(0.0, 0.03, dl) + F * 0.3 * smoothstep(0.0, 0.05, dl) + foam * 0.7, 0.0, 1.0);
  return vec4(c, alpha);
}

void main() {
  vec2 xz = vWorld.xz;
#ifdef WC_FLAT
  gl_FragColor = vec4(0.1, 0.4, 0.44, 0.9);
  return;
#endif
  // the ground the still water owns (mapPrep.ts waterOwner): the lake and the ponds draw only there, the ribbons only
  // off it — and a ribbon's outer edge fades out (where its bank is under the water: never a straight cut)
#if defined(STILL_POOL) || defined(WET_SHEET) || defined(SEA_SHEET)
  vec4 ow = vec4(1.0, 0.5, 0.0, 0.0);   // (a pool of its own, a wetland's: the owner mask not asked)
#else
  vec4 ow = texture(uOwn, ((xz - uOwnGrid.z) / uOwnGrid.y + 0.5) / uOwnGrid.x);
#endif
#ifdef WC_DEPTH
  float depth = 2.0;
#elif defined(WET_SHEET) || defined(SEA_SHEET)
  // (2026-12-13: a wetland's depth READ HERE from the ground as dug — its 4 m vertices' depths drew straight-edged pale
  //  patches and lines across a pool where a corner stood on a bank; the shore exact, curved, wherever the ground meets it)
  float depth = vWorld.y - terrainHeight(xz);
#elif defined(STILL_POOL)
  // (the depth at the vertices, between them interpolated — no height read a pixel: a wetland's sheet and its ground
  //  lie on one grid, so its waterline is where the two meet)
  float depth = vUV.x;
#elif defined(OTH_WATER) && !defined(RAPIDS)
  // (Over the Hill's still water: its depth from the owner mask's G — the lake's and the ponds' own depth, baked on the
  //  4 m grid, to 2 m — which is read anyway: the height grid's four fetches a pixel not made at all)
  float depth = (ow.g * 255.0 - 128.0) * (1.0 / 64.0);
#else
  float depth = vWorld.y - terrainHeight(xz);
#endif
#ifdef WET_SHEET
  // (a marsh's water is MURKY — peat, silt and weed: a wetland's pool, 2–48 cm, lit as the pond water three times as deep;
  //  as clear as that it read as bare mud from anywhere above it. Its waterline where it is: the depth only scaled)
  // (GREYWATER MARSH — 2026-12-17, the user: "reduce water blue, make it bit transparent": as it is, the mud seen through)
  depth *= 1.2;
#endif
// (the wet bank above the waterline: the TERRAIN draws it — Terrain.ts uShore; this sheet lies under the bank there)
  if (depth < 0.0) discard;
  // (one or the other — the two looks are one at their seam; a cross-fade of two half-clear layers let the floor
  //  show through, a pale line across the river's mouth)
  float own = step(0.5, ow.r);
#ifdef RAPIDS
  float keep = (1.0 - own) * (1.0 - smoothstep(0.8, 1.0, abs(vUV.z)));
  keep *= 1.0 - vUV.w * smoothstep(0.3, 0.9, ow.a); // (a stream fades out in the river it joins: never a second layer)
  keep *= smoothstep(0.0, 8.0, vUV.x); // (and every ribbon fades in from its source — over a creek running into it, at a fall's foot — never a square cut)
#elif defined(STILL_POOL) || defined(WET_SHEET) || defined(SEA_SHEET)
  float keep = 1.0;
#else
  float keep = own;
#endif
  if (keep < 0.004) discard;
  vec3 V = normalize(uCamPos - vWorld);
#if defined(WC_SUN) || defined(OTH_WATER) || defined(WET_SHEET) || defined(SEA_SHEET)
  float sun = 1.0;
#else
  float sun = sunVisibility(xz);
#endif
  vec3 light = ambient(vec3(0.0, 1.0, 0.0)) + uSunColor * 0.45 * sun;
  float dcam = length(uCamPos - vWorld);
  // how far (m) to the waterline: the depth over its slope (its change per pixel over the pixel's size, from screen-space
  // derivatives — taken here, in uniform control flow)
  float px = max(length(vec2(dFdx(xz.x), dFdy(xz.x))), length(vec2(dFdx(xz.y), dFdy(xz.y))));
  float shoreM = depth / max(length(vec2(dFdx(depth), dFdy(depth))) / max(px, 1e-4), 0.02);

#ifdef OTH_WATER
  // OVER THE HILL'S WATER (2026-11-13, the user: "check how can we make it like Over the Hill, a cheaper way" — its
  // frames, refer/: a FLAT pastel sheet — its colour by depth alone, pale and clear at the edge to a soft blue in the
  // deep; a broad soft sheen of the sky at a glance; one THIN WHITE LINE along the shore; no ripples, no glints, no
  // streaks). No noise read on still water, no sky function, no reflection vector, no shadow read: the depth (the
  // height grid) and the owner mask are all it fetches. A fast stream keeps ONE streak read. (?water=oth)
  float kd = 1.0 - exp(-depth * 1.1);
  vec3 body = mix(vec3(0.34, 0.58, 0.64), vec3(0.11, 0.38, 0.5), kd) * light;
  float fr = 1.0 - max(V.y, 0.0);
  fr *= fr * fr;
  vec3 c = mix(body, uSkyHorizon * 0.92, 0.06 + 0.5 * fr);
#ifdef RAPIDS
  // (a fast stream: soft white streaks down the current — one read, only where it runs)
  float spd = length(vFlow);
  if (spd > 1.7) c = mix(c, FOAM * light, smoothstep(0.6, 0.8, texture(uNoise, vec2(vUV.y / 1.1, (vUV.x - uTime * spd) / 11.0) + vec2(0.13, 0.0)).r) * smoothstep(1.7, 2.6, spd) * 0.6);
#endif
  // the shore's line: ~12 cm of white at the waterline, a constant width along it (shoreM: metres from the line)
  float line = (1.0 - smoothstep(0.1, 0.24, shoreM)) * (1.0 - smoothstep(0.25, 1.2, px));
  c = mix(c, FOAM * (light * 1.1), line * 0.9);
  float alpha = clamp(smoothstep(0.0, 0.05, depth) * mix(0.45, 0.98, min(kd * 1.15, 1.0)) + 0.3 * fr + line * 0.9, 0.0, 1.0);   // (opaque by ~2 m: the mask's depth ends there — no bed's mottling through the deep)
#else
#ifdef RAPIDS
  // THE FLOWING WATER IS THE POND WATER (2026-12-02, the user: "the same pond water in all places"): the river and the
  // streams take the ponds' own look — its colour by depth, its ripples (drifting with the current: the water still
  // moves), its light, its shore line — where they were a third look of their own (rapids: white foam patches)
  vec4 st = stillLook(xz, depth, V, sun, dcam, 1.0, shoreM);
  vec3 c = st.rgb;
  float alpha = st.a;
#elif defined(WET_SHEET) || defined(SEA_SHEET)
  // A WETLAND'S WATER IS THE PONDS' OWN (2026-12-13 — the user: "we already have water in the game … make it like that"):
  // the lake's and the ponds' look — its colour by depth, ripples, the sky, the foam line lapping at the waterline —
  // still (no current); only the sun's shadow not read (sun 1)
  vec4 st = stillLook(xz, depth, V, sun, dcam, 0.0, shoreM);
  vec3 c = st.rgb;
  float alpha = st.a;
#ifdef WET_SHEET
  // (the marsh's water: less blue — half toward its own grey — and a little clear: the brown bed through it)
  c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.95, 1.0, 1.02), 0.45);
  alpha *= 0.72;
#endif
#else
  vec4 st = stillLook(xz, depth, V, sun, dcam, 1.0, shoreM);
  vec3 c = st.rgb;
  float alpha = st.a;
#endif
#endif
#ifdef WET_SHEET
  // (faded out toward its reach — WET_FAR: past it the ground's own paint is the water, Terrain.ts BED)
  keep *= 1.0 - smoothstep(${WET_FAR * 0.7}.0, ${WET_FAR}.0, dcam);
#endif
#ifdef WC_ATMOS
  gl_FragColor = vec4(c, alpha * keep);
#else
  gl_FragColor = vec4(applyAtmos(c, vWorld), alpha * keep);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
