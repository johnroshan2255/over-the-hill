import * as GFX from './gfx'
import { SNOWLAND_GLSL } from './snowland'
import { SEA_BOX, SEA_LEVEL } from './lakeland'
import { lodEye } from './LodEye'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import type { MapData } from './MapData'
import { ROAD_REACH, ROAD_STEP } from './mapPrep'
import { WET_A_GLSL } from './wet'
import { PATH_HW, PATH_REACH } from './paths'
import { PAINT_GLSL } from './paint'
import { CUT_HW, wayAtlasNow, wayGridSize, WAYS } from './ways'
import { TECH, TECH_EASE } from './technical'
import { MARSH_POLY } from './lakeland'
/** (GLSL) marshK — lakeland.ts's, Greywater Marsh's outline as constants: how far into it xz is, 0 … 1 (60 m out → 150 m in) */
function marshGlsl(): string {
  const f = (v: number) => v.toFixed(1), P = MARSH_POLY
  const edges = P.map((b, i) => {
    const a = P[(i + P.length - 1) % P.length], ez = b[1] - a[1] || 1e-3
    return `  { vec2 e = vec2(${f(b[0] - a[0])}, ${f(b[1] - a[1])}), w = p - vec2(${f(a[0])}, ${f(a[1])}); vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0); d = min(d, dot(q, q));
    if (((${f(a[1])} > p.y) != (${f(b[1])} > p.y)) && p.x < ${f(a[0])} + (p.y - ${f(a[1])}) * ${f(b[0] - a[0])} / ${ez.toFixed(3)}) ins = !ins; }`
  }).join('\n')
  return `float marshK(vec2 p) {
  if (p.x < 3100.0 || p.x > 4900.0 || p.y < 1250.0 || p.y > 4350.0) return 0.0;
  float d = 1e12; bool ins = false;
${edges}
  return smoothstep(-60.0, 150.0, ins ? sqrt(d) : -sqrt(d));
}`
}
/** (GLSL) techK — technical.ts's, the districts as constants: how far into one xz is, 0 … 1 */
function techGlsl(): string {
  const f = (v: number) => v.toFixed(1)
  return `float techK(vec2 xz) {\n  float k = 0.0;\n${TECH.map(([x, z, r]) => `  k = max(k, 1.0 - smoothstep(${f(r - TECH_EASE)}, ${f(r)}, distance(xz, vec2(${f(x)}, ${f(z)}))));`).join('\n')}\n  return k;\n}`
}
import { LEDGES, NFAR_DECL, OCROP_GLSL, OCROP_HI, OCROP_LO, OCROP_MAX, ocropDefines } from './ocrop'
import { ROCK_RELIEF_GLSL } from './rockRelief'
import { DIRT_RELIEF_GLSL } from './dirtRelief'
import type { Tier } from './quality'
import { SHADOW_GLSL, type TerrainShadow } from './TerrainShadow'
import { gameParams } from '../settings'
import { GroundCache, cacheDefines } from './GroundCache'
import { createPaveTexture, PAVE_FRAME_GLSL } from './paveTex'
import { urlParams } from '../devtools'

/** ?zones=0: the outland's boulder field, bog and flower meadows unpainted (the A/B). */
const ZONES_ON = () => urlParams().get('zones') !== '0'

/** The paving's texture (paveTex.ts): made once, shared by every world. */
let paveTex: GFX.DataTexture | null = null
const paveTexture = () => (paveTex ??= createPaveTexture())

/**
 * THE GROUND — continuous distance-dependent LOD (CDLOD) on the GPU, the whole 16 km world in ONE instanced draw.
 *
 * One patch mesh (G × G quads) is instanced once per selected quadtree node; the vertex shader places it, reads the
 * height from the R16UI grids (the box's 2 m one inside it, the world's 16 m one outside) and GEOMORPHS each vertex
 * by its distance: from 62 % to 100 % of its level's range the odd vertices slide onto the next coarser grid, so a
 * patch meets its coarser neighbour exactly and LOD changes never pop. Up to three levels are morphed per vertex,
 * which lets the selection stay the plain "split while the camera is within the finer level's range" rule.
 *
 * Selection (CPU, per frame, ~0.05 ms): the quadtree from a 16 km root down to `tier.terrainLeaf` patches; a node
 * splits while its nearest point is closer than R(level−1) = near · 2^(level−1); nodes outside the view frustum (boxes
 * from a min/max height pyramid) are skipped. Distance is horizontal + the camera's height above the ground, so
 * flying high coarsens it all.
 *
 * Fragment: the per-pixel normal from the RG8 normal grids (the far ranges keep their ridges with coarse vertices),
 * the box's mask (rock, dryness, wet, forest) or a procedural one outside, painted by PAINT_GLSL, lit by the shared
 * ATMOS_GLSL `shade` and hazed by `applyAtmos`.
 */
export class Terrain {
  readonly mesh: GFX.Mesh
  private readonly geo: GFX.InstancedBufferGeometry
  private readonly nodes: GFX.InstancedBufferAttribute
  private readonly maxNodes = 2048
  private readonly leaf: number
  private readonly levels: number
  private readonly origin: number
  private readonly near: number
  /** min / max height per node, per level (level 0 = leaf cells), row-major. */
  private readonly minH: Float32Array[] = []
  private readonly maxH: Float32Array[] = []
  private readonly frustum = new GFX.Frustum()
  private readonly box = new GFX.Box3()
  private readonly pv = new GFX.Matrix4()
  private count = 0
  private cx = 0
  private cz = 0
  private agl2 = 0
  /** This frame's picks before the near → far sort: x0, z0, size, level, distance (m). */
  private readonly picked = new Float32Array(2048 * 5)
  private readonly order: number[] = []
  /** What the hills hide (main.ts: the trees' and rocks' Horizon) — whole patches behind a ridge are skipped. */
  horizon: { hidden(x0: number, z0: number, x1: number, z1: number, top: number): boolean } | null = null
  /** Patches skipped behind the hills this frame (the HUD). */
  occluded = 0
  readonly uniforms: Record<string, GFX.IUniform>
  /** The ground's surface baked round the camera (GroundCache.ts; `tier.groundCache`, `?gcache=0` off). */
  readonly cache: GroundCache | null = null

  constructor(private readonly map: MapData, atmos: Atmosphere, tier: Tier, shadow: TerrainShadow, renderer: GFX.WebGLRenderer) {
    const G = tier.terrainGrid
    this.leaf = tier.terrainLeaf
    this.near = tier.terrainNear
    this.origin = -map.farHalf
    this.levels = Math.ceil(Math.log2((2 * map.farHalf) / this.leaf))
    this.buildPyramid()
    // (the WAYS' CUTS in the boxes — ways.ts: a shelf or a pass 10–20 m under the land the pyramid knows; a box whose
    //  bottom sat over a cut's floor was culled looking down into it — 2026-12-17)
    for (const W of WAYS) for (let i = 1; i < W.pts.length; i++) {
      const a = W.pts[i - 1], b = W.pts[i], r = (W.hw ?? CUT_HW) + 44
      // (… and UP to the road and its lip: a pass built out over a slope stands tens of metres over the land the pyramid knows —
      //  its fill under it was over the box's top, the box went out of the view first and the ground with it, the sky
      //  through a hole beside the road — 2026-12-17, the user: "terrain disappears when moving the camera")
      this.widen(Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.min(a[2], b[2]) - 4, Math.max(a[2], b[2]) + 4)
    }
    // (the LEDGES' benches — ocrop.ts: stepped down to a bench up to a step under the grid; the boxes over a site a step deeper)
    for (const S of LEDGES) this.deepen(S.x - S.r, S.z - S.r, S.x + S.r, S.z + S.r, S.step + 1)

    // the patch: (G+1)² vertices, quads split along alternating diagonals (no directional grain)
    const pos = new Float32Array((G + 1) * (G + 1) * 3)
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
      const k = (j * (G + 1) + i) * 3
      pos[k] = i; pos[k + 2] = j
    }
    const idx = new Uint16Array(G * G * 6)
    let n = 0
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const a = j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1
      if ((i + j) & 1) { idx[n++] = a; idx[n++] = c; idx[n++] = b; idx[n++] = b; idx[n++] = c; idx[n++] = d }
      else { idx[n++] = a; idx[n++] = c; idx[n++] = d; idx[n++] = a; idx[n++] = d; idx[n++] = b }
    }
    this.geo = new GFX.InstancedBufferGeometry()
    this.geo.setAttribute('position', new GFX.BufferAttribute(pos, 3))
    this.geo.setIndex(new GFX.BufferAttribute(idx, 1))
    this.nodes = new GFX.InstancedBufferAttribute(new Float32Array(this.maxNodes * 4), 4)
    this.nodes.setUsage(GFX.DynamicDrawUsage)
    this.geo.setAttribute('aNode', this.nodes)
    this.geo.instanceCount = 0

    const g = (h: MapData['far']) => new GFX.Vector4(h.n, h.step, h.origin, 0)
    const sc = (h: MapData['far']) => new GFX.Vector2(h.g.min, h.g.range / 65535)
    const mg = map.meta.mask
    this.uniforms = {
      ...atmos.uniforms,
      ...shadow.uniforms,
      uHIn: { value: map.inner.tex },
      uHFar: { value: map.far.tex },
      uNIn: { value: map.inner.normalTex },
      uNFar: { value: map.far.normalTex },
      ...(() => { const w = waysTextures(); return { uWays: { value: w.at }, uWayIx: { value: w.ix } } })(),   // (the ways baked — ways.ts)
      uMask: { value: map.maskTex },
      uInGrid: { value: g(map.inner) },
      uFarGrid: { value: g(map.far) },
      uInScale: { value: sc(map.inner) },
      uFarScale: { value: sc(map.far) },
      uMaskGrid: { value: new GFX.Vector4(mg.n, mg.step, mg.origin, 0) },
      uBoxHalf: { value: map.half },
      uGridN: { value: G },
      uNear: { value: this.near },
      uWorldOrigin: { value: this.origin },
      uAgl2: { value: 0 },
      uWater: { value: map.meta.water.lake.level },
      uTrail: { value: map.trailTex },
      uTrailHW: { value: map.meta.trails.hw },
      // (the outland's roads: the field, then its half side, 1 / its side, the roads' half width, the field's reach —
      //  and the early snow: x, z, its radius, the snow line there; radius 0: none)
      uRoad: { value: map.roadTex },
      uRoadG: { value: new GFX.Vector4(map.roadHalf, 1 / (2 * map.roadHalf), map.roadHW, ROAD_REACH) },
      uSnowAt: { value: new GFX.Vector4(map.meta.outland?.snow?.x ?? 0, map.meta.outland?.snow?.z ?? 0, gameParams().get('snow') === '0' ? 0 : map.meta.outland?.snow?.r ?? 0, map.meta.outland?.snow?.line ?? 900) },   // (?snow=0: no early snow — the A/B)
      // (the outland's lakes, up to six: x, z, reach, level — reach 0: none)
      ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((k) => { const L = map.meta.outland?.lakes?.[k]; return [[`uLake${k}`, { value: L ? new GFX.Vector4(L.x, L.z, L.r, L.level) : new GFX.Vector4(0, 0, 0, 0) }], [`uLakeB${k}`, { value: L ? new GFX.Vector4(L.x1 ?? L.x, L.z1 ?? L.z, L.cut ? L.cut[0] / L.cut[2] : 0, L.cut ? L.cut[1] / L.cut[2] : 0) : new GFX.Vector4(0, 0, 0, 0) }]] })),
      // (the outland's bog — x, z, reach — and its flower meadows, up to three)
      // (?zones=0: no boulder field's bed, bog or flower meadows painted — the A/B)
      uStony: { value: (() => { const Z = ZONES_ON() ? map.meta.outland?.zones?.find((q) => q.kind === 'rocks') : undefined; return Z ? new GFX.Vector4(Z.x, Z.z, Z.r * 1.12, 0) : new GFX.Vector4(0, 0, 0, 0) })() },
      // (the look, round 6 — the Wardens' trodden PATHS and COURTS, Grass.setFloors' grid: the ground cache's bake paints
      //  them as earth; setFloors)
      uFloors: { value: new GFX.DataTexture(new Float32Array(18), 1, 18, GFX.RedFormat, GFX.FloatType) }, uFloorGrid: { value: new GFX.Vector4(0, 48, 0, 0) },
      // (2026-11-12, docs/NEXT_outland.md §2 "flowers": five more than wilds.py's three — MORE_MEADOWS, by the lakes
      //  and on the shoulders; ?meadows=0: the three)
      ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const M = ZONES_ON() && map.meta.outland?.meadows ? [...map.meta.outland.meadows.slice(0, 3), ...(gameParams().get('meadows') === '0' ? [] : MORE_MEADOWS)][k] : undefined; return [`uMeadow${k}`, { value: M ? new GFX.Vector4(M.x, M.z, M.r, 0) : new GFX.Vector4(0, 0, 0, 0) }] })),
      uGrassR: { value: tier.grassRadius },
      uBushR: { value: tier.bushReach },
      uPave: { value: paveTexture() },
      // (the four paved places nearest the camera: x, z, rot, the paving's reach — Terrain.update; r 0: none)
      uPave0: { value: new GFX.Vector4(0, 0, 0, 0) }, uPave1: { value: new GFX.Vector4(0, 0, 0, 0) },
      uPave2: { value: new GFX.Vector4(0, 0, 0, 0) }, uPave3: { value: new GFX.Vector4(0, 0, 0, 0) },
      // (the four still waters nearest the camera: x, z, reach, level — the wet bank, Terrain.update; reach 0: none)
      uShore0: { value: new GFX.Vector4(0, 0, 0, 0) }, uShore1: { value: new GFX.Vector4(0, 0, 0, 0) },
      uShore2: { value: new GFX.Vector4(0, 0, 0, 0) }, uShore3: { value: new GFX.Vector4(0, 0, 0, 0) },
    }
    const defines = groundDefines(tier)
    if (tier.groundCache > 0 && gameParams().get('gcache') !== '0') {
      this.cache = new GroundCache(renderer, tier.groundCache, 2 * map.farHalf, this.uniforms, defines)
      Object.assign(this.uniforms, this.cache.uniforms)
    }
    const mat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: this.uniforms,
      ...terrainShader(tier),
    })
    this.mesh = new GFX.Mesh(this.geo, mat)
    this.mesh.frustumCulled = false // the selection culls per node
    this.mesh.matrixAutoUpdate = false
    // LAST of the opaque things (2026-10-27, 400 fps at 1080p): the grass, rocks, trees, bushes and the car draw first
    // and the depth test then skips the ground's paint under them — drawn first, every pixel under the carpet was
    // painted and then covered
    this.mesh.renderOrder = 10
  }

  /** THE CLAIMS' GROUND EDITS (GroundEdits.ts): the patches over (x0, z0) … (x1, z1) widened to hold heights lo … hi
   *  (their bounds only grow — a patch's box a little loose after a dig back, never too tight). */
  widen(x0: number, z0: number, x1: number, z1: number, lo: number, hi: number): void {
    for (let L = 0; L <= this.levels; L++) {
      const size = this.leaf * 2 ** L, c = 2 ** (this.levels - L), mn = this.minH[L], mx = this.maxH[L]
      const a0 = Math.floor((x0 - this.origin) / size), a1 = Math.floor((x1 - this.origin) / size)
      const b0 = Math.floor((z0 - this.origin) / size), b1 = Math.floor((z1 - this.origin) / size)
      for (let j = Math.max(0, b0); j <= Math.min(c - 1, b1); j++) for (let i = Math.max(0, a0); i <= Math.min(c - 1, a1); i++) {
        const k = j * c + i
        if (lo < mn[k]) mn[k] = lo
        if (hi > mx[k]) mx[k] = hi
      }
    }
  }

  /** The patches over x0 … x1, z0 … z1 a further `by` m deep (a bench stepped down in them). */
  private deepen(x0: number, z0: number, x1: number, z1: number, by: number): void {
    for (let L = 0; L <= this.levels; L++) {
      const size = this.leaf * 2 ** L, c = 2 ** (this.levels - L), mn = this.minH[L]
      for (let j = Math.max(0, Math.floor((z0 - this.origin) / size)); j <= Math.min(c - 1, Math.floor((z1 - this.origin) / size)); j++) for (let i = Math.max(0, Math.floor((x0 - this.origin) / size)); i <= Math.min(c - 1, Math.floor((x1 - this.origin) / size)); i++) mn[j * c + i] -= by
    }
  }
  /** Min / max heights per node, per level: the map's (computed with it in the loader's worker, mapPrep.ts). */
  private buildPyramid(): void {
    const P = this.map.pyramid
    if (P.leaf !== this.leaf || P.levels !== this.levels) throw new Error('Terrain: the map was prepared for another leaf size')
    this.minH.push(...P.minH)
    this.maxH.push(...P.maxH)
  }

  /** Pick this frame's patches. */
  update(camera: GFX.PerspectiveCamera): void {
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.pv, GFX.WebGLCoordinateSystem, camera.reversedDepth)
    // (the patches and the painted ground are laid round the DETAIL'S EYE — the camera, or in the scope a point out
    //  along the sight line, LodEye.ts; the shader's own measures with it: uLodPos)
    this.cx = lodEye.bx
    this.cz = lodEye.bz
    const agl = Math.max(0, lodEye.by - this.map.height(this.cx, this.cz))
    this.agl2 = agl * agl
    this.uniforms.uAgl2.value = this.agl2
    // (the wet banks: the four still waters nearest the camera — by their shore's distance)
    // (both picked with nothing allocated — no arrays, no closures, no sorts each frame: garbage is a stall later,
    //  docs/PERF.md "the garbage"; the PERF MARKS drive, 2026-11-08)
    {
      const W = this.map.meta.water, n = 1 + (W.ponds?.length ?? 0), sh = this.shoreSlot
      sh.fill(-1); this.shoreD.fill(Infinity)
      for (let i = 0; i < n; i++) {
        const p = i === 0 ? W.lake : W.ponds![i - 1]
        const d = Math.max(0, Math.hypot(p.cx - this.cx, p.cz - this.cz) - (Math.max(p.rx, p.rz) * 1.15 + 12))
        nearest4(sh, this.shoreD, i, d)
      }
      for (let k = 0; k < 4; k++) {
        const v = this.uniforms[`uShore${k}`].value as GFX.Vector4, i = sh[k]
        const p = i < 0 ? null : i === 0 ? W.lake : W.ponds![i - 1]
        if (p) v.set(p.cx, p.cz, Math.max(p.rx, p.rz) * 1.15 + 12, p.level); else v.set(0, 0, 0, 0)
      }
    }
    // (the paving's frames: the four paved places nearest the camera — ~15 places, once a frame; past them, a few
    //  hundred metres off, a place's paving is a few pixels: the ground's own colour there)
    if (this.paved.length) {
      const sl = this.paveSlot, P = this.paved
      sl.fill(-1); this.paveD.fill(Infinity)
      for (let i = 0; i < P.length; i += 4) nearest4(sl, this.paveD, i, (P[i] - this.cx) ** 2 + (P[i + 1] - this.cz) ** 2)
      for (let k = 0; k < 4; k++) {
        const v = this.uniforms[`uPave${k}`].value as GFX.Vector4, i = sl[k]
        if (i < 0) v.set(0, 0, 0, 0); else v.set(P[i], P[i + 1], P[i + 2], P[i + 3])
      }
    }
    this.count = 0
    this.occluded = 0
    this.select(0, 0, this.levels)
    // NEAR → FAR (2026-10-27, the hidden valleys): the patches draw in one instanced call in the order written, so the
    // nearest ground fills the depth buffer first and everything it hides fails the early depth test — the ground
    // behind a ridge costs no shading (it was quadtree order: a far patch could be shaded, then painted over)
    const P = this.picked, ord = this.order
    ord.length = this.count
    for (let n = 0; n < this.count; n++) ord[n] = n
    // (an insertion sort — stable, as Array.sort is: the same order — on the ~60 patches, nothing allocated: the
    //  comparator closure and TimSort's scratch were garbage every frame — 2026-11-07, docs/PERF.md "the garbage")
    for (let n = 1; n < this.count; n++) {
      const u = ord[n], key = P[u * 5 + 4]
      let m = n - 1
      while (m >= 0 && P[ord[m] * 5 + 4] > key) { ord[m + 1] = ord[m]; m-- }
      ord[m + 1] = u
    }
    const a = this.nodes.array as Float32Array
    let m = 0
    for (let n = 0; n < this.count; n++) {
      const o = ord[n] * 5, x0 = P[o], z0 = P[o + 1], sz = P[o + 2]
      a[m * 4] = x0; a[m * 4 + 1] = z0; a[m * 4 + 2] = sz; a[m * 4 + 3] = P[o + 3]; m++
    }
    this.geo.instanceCount = m
    this.nodes.addUpdateRange(0, m * 4)
    this.nodes.needsUpdate = true
    this.cache?.update(this.cx, this.cz)
  }

  /** (the world goes: the cache's atlas with it) */
  /** The paved places (x, z, rot, the paving's reach each — Landmarks.paved): each one's flagstones laid square to it. */
  setPaved(list: number[]): void { this.paved = list }
  private paved: number[] = []
  private readonly paveSlot = new Int32Array(4)
  private readonly paveD = new Float64Array(4)
  private readonly shoreSlot = new Int32Array(4)
  private readonly shoreD = new Float64Array(4)

  /** The Wardens' floors grid (Grass.setFloors' texture and its layout): the trodden paths and courts — painted as
   *  earth in the ground cache's bake (surfaceAt, GC_BAKE); the cache is baked again. */
  setFloors(tex: GFX.DataTexture, grid: GFX.Vector4): void {
    this.uniforms.uFloors.value = tex
    ;(this.uniforms.uFloorGrid.value as GFX.Vector4).copy(grid)
    this.cache?.invalidate()
  }
  dispose(): void { this.cache?.dispose() }

  private select(i: number, j: number, level: number): void {
    const size = this.leaf * 2 ** level
    const x0 = this.origin + i * size, z0 = this.origin + j * size
    if (x0 >= -this.origin || z0 >= -this.origin) return // past the world's edge
    const c = 2 ** (this.levels - level), k = j * c + i
    this.box.min.set(x0, this.minH[level][k] - 1, z0)
    this.box.max.set(x0 + size, this.maxH[level][k] + 1 + OCROP_MAX, z0 + size)   // (+ the outland's outcrops — ocrop.ts)
    if (!this.frustum.intersectsBox(this.box)) return
    const dx = Math.max(x0 - this.cx, 0, this.cx - x0 - size), dz = Math.max(z0 - this.cz, 0, this.cz - z0 - size)
    const dh = Math.sqrt(dx * dx + dz * dz)
    // BEHIND THE HILLS: a node whose highest point stays under the horizon (Horizon.ts) is skipped with all it holds —
    // judged with its top raised 3 m + 1.5 % of its distance (the horizon is rebuilt every 4 m the camera moves: a
    // ridge's far side must never open as a hole between two rebuilds)
    if (this.horizon && dh > 60 && this.horizon.hidden(x0, z0, x0 + size, z0 + size, this.maxH[level][k] + 3 + OCROP_MAX + dh * 0.015)) { this.occluded++; return }
    if (level > 0) {
      const d = Math.sqrt(dh * dh + this.agl2)
      if (d < this.near * 2 ** (level - 1)) {
        this.select(2 * i, 2 * j, level - 1); this.select(2 * i + 1, 2 * j, level - 1)
        this.select(2 * i, 2 * j + 1, level - 1); this.select(2 * i + 1, 2 * j + 1, level - 1)
        return
      }
    }
    if (this.count >= this.maxNodes) return
    const o = this.count++ * 5, P = this.picked
    P[o] = x0; P[o + 1] = z0; P[o + 2] = size; P[o + 3] = level; P[o + 4] = Math.sqrt(dh * dh + this.agl2)
  }

  get patches(): number { return this.count }
}

/** COST TESTS (docs/PERF.md, scripts/harness/abq.mjs): ?tcut=flat,relief,atmos (… nosurf, surfonly, nonorm, nonb, nobank, nopave: 2026-11-16) — a part of the ground's fragment
 *  shader cut (TC_FLAT: a plain colour, hazed — the floor any paint can reach); nothing is cut without it. */
/** The ground's own defines (the terrain's shader and the ground cache's bake). */
export function groundDefines(tier: Tier): Record<string, string> {
  return { ...(gameParams().get('paths') === '0' ? { OTH_NO_PATH: '' } : {}), ...(gameParams().get('painttri') === '0' ? { OTH_PAINT_FLAT: '' } : {}), ...(gameParams().get('wallN') === '0' ? { OTH_WALLN_OFF: '' } : {}), ...(tier.spec ? { OTH_SPEC: '' } : {}), ...(tier.rockRelief ? { OTH_ROCK_RELIEF: '' } : {}), ...shapeDefines(), ...rimDefines(), ...farFieldDefines(), ...ocropDefines() }
}
/** The terrain's shader for this tier — nothing of it from the map (earlyShaders.ts begins it before there is one). */
export function terrainShader(tier: Tier): GFX.ShaderSource {
  // (the places' paving — PAVE_GLSL: the valley's only; the full look on PCs, the texture alone on phones)
  const pave: Record<string, string> = gameParams().get('pave') === '0' ? {} : { OTH_PAVE: '', ...(tier.paveHi ? { OTH_PAVE_HI: '' } : {}) }
  // (THE FIELD SEEN FROM ABOVE — OTH_TUFTS in FRAG: OFF since 2026-12-17 — the user, from a hill: "what is that small
  //  rounds of green and yellow" — each clump dark at its foot and light at its rim read as rings, a pattern over every
  //  field; ?tufts=1: back, the A/B)
  const tufts: Record<string, string> = gameParams().get('tufts') === '1' ? { OTH_TUFTS: '' } : {}
  const cached = tier.groundCache > 0 && gameParams().get('gcache') !== '0'
  return { defines: { ...groundDefines(tier), ...(cached ? cacheDefines() : {}), ...tcut(), ...pave, ...tufts }, vertexShader: VERT, fragmentShader: FRAG }
}
function tcut(): Record<string, string> {
  const o: Record<string, string> = {}
  for (const k of (gameParams().get('tcut') ?? '').split(',')) if (k) o[`TC_${k.toUpperCase()}`] = ''
  return o
}

/** THE FAR FIELD AS GRASS (2026-12-07, docs/NEXT_farground.md): the canopy's grain and the blades' own colour baked
 *  into the ground's paint (paint.ts, OTH_FARCAN — the ground cache's bake: nothing a frame). ?farcan=0 without it
 *  (the A/B); ?fartint=0 the grain alone. */
function farFieldDefines(): Record<string, string> {
  const q = gameParams()
  const rr: Record<string, string> = q.get('rockroad') === '1' ? { OTH_ROCKROAD: '' } : {}   // (paint.ts: a road painted over rock as before)
  if (q.get('farcan') === '0') return rr
  return { ...rr, OTH_FARCAN: '', FAR_TINT: q.get('fartint') === '0' ? 'vec3(1.0)' : 'vec3(0.88, 0.91, 0.79)' }
}

/** Height lookup shared by the terrain and the grass vertex shaders (needs uHIn/uHFar, uInGrid/uFarGrid, scales). */
/** The outland's flower meadows beyond wilds.py's three (meta.outland.meadows): the shores of Long Mere and Stillwater,
 *  the two western shoulders' saddles, the open south-west. (x, z, radius — the paint's noise breaks each into drifts.) */
const MORE_MEADOWS = [{ x: -3456, z: 160, r: 340 }, { x: 5376, z: -1120, r: 380 }, { x: -4700, z: 3950, r: 300 }, { x: -1700, z: -3100, r: 280 }, { x: -2100, z: 4700, r: 400 }]

/** ?lake9=0: the ninth lake slot (the falls' tarn) left out of the ground's and the grass's shaders — the A/B of its cost. */
const LAKE9 = typeof location === 'undefined' || gameParams().get('lake9') !== '0'
export const HEIGHT_GLSL = /* glsl */ `
uniform highp usampler2D uHIn;
uniform highp usampler2D uHFar;
uniform vec4 uInGrid;   // n, step, origin
uniform vec4 uFarGrid;
uniform vec2 uInScale;  // min, range / 65535
uniform vec2 uFarScale;
uniform float uBoxHalf;

float gridHeight(highp usampler2D t, vec4 g, vec2 sc, vec2 xz) {
  vec2 f = clamp((xz - g.z) / g.y, vec2(0.0), vec2(g.x - 1.001));
  vec2 i = floor(f);
  vec2 w = f - i;
  ivec2 p = ivec2(i);
  float a = float(texelFetch(t, p, 0).r);
  float b = float(texelFetch(t, p + ivec2(1, 0), 0).r);
  float c = float(texelFetch(t, p + ivec2(0, 1), 0).r);
  float d = float(texelFetch(t, p + ivec2(1, 1), 0).r);
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y) * sc.y + sc.x;
}
bool inBox(vec2 xz) {
  float e = uBoxHalf - uInGrid.y;
  return abs(xz.x) < e && abs(xz.y) < e;
}
#ifdef OTH_OCROP
${NFAR_DECL}
${OCROP_GLSL}
#endif
float terrainHeight(vec2 xz) {
  if (inBox(xz)) return gridHeight(uHIn, uInGrid, uInScale, xz);
#ifdef OTH_OCROP
  // (the outland's rock raised into outcrops — ocrop.ts, as MapData.height)
  float g = gridHeight(uHFar, uFarGrid, uFarScale, xz);
  return g + ocropG(xz, g);   // (… and the ledges — ocrop.ts)
#else
  return gridHeight(uHFar, uFarGrid, uFarScale, xz);
#endif
}
// THE GROUND'S SMALL SHAPES (2026-11-06, the user: "in the grass fields it all looks a plane, but there are bumps and
// dips and shallow hollows we can't tell"): how far xz lies above (+) or below (−) the ground round it (m) — rings at
// 6 m and 12 m; a plane, however steep, is 0 — only the bumps, dips, hollows and crests. Baked (GroundCache, the
// grass field), never per pixel: 9 height reads
#ifdef OTH_HEIGHT_LOOPS
// (Direct3D's bakes — PackBake.ts: the same reads and sums in the same order, but ONE copy of terrainHeight in a loop
//  the compiler can't unroll — its count is a uniform's —, not eleven or fifteen pasted: 12 s of a first visit's compile.)
//  The height at p; rel: groundRelief's; with steep, slope: from the heights 2 m either side, not normalized
float heightsAt(vec2 p, bool steep, out float rel, out vec3 slope) {
  float a = 0.0, b = 0.0, m = 0.0;
  vec4 q = vec4(0.0);
  int n = uInGrid.x > 0.0 ? (steep ? 13 : 9) : 0;
  for (int i = 0; i < n; i++) {
    float s = (i & 1) == 0 ? 1.0 : -1.0;
    vec2 o = i < 2 ? vec2(6.0 * s, 0.0) : i < 4 ? vec2(0.0, 6.0 * s) : i < 6 ? vec2(8.5 * s, 8.5 * s) : i < 8 ? vec2(8.5 * s, -8.5 * s)
      : i == 8 ? vec2(0.0) : i < 11 ? vec2(2.0 * s, 0.0) : vec2(0.0, -2.0 * s);
    float h = terrainHeight(p + o);
    if (i < 4) a += h; else if (i < 8) b += h; else if (i == 8) m = h;
    else if (i == 9) q.x = h; else if (i == 10) q.y = h; else if (i == 11) q.w = h; else q.z = h;
  }
  rel = m - (a + b) * 0.125;
  slope = vec3(q.x - q.y, 4.0, q.z - q.w);
  return m;
}
#else
float groundRelief(vec2 xz) {
  float a = terrainHeight(xz + vec2(6.0, 0.0)) + terrainHeight(xz - vec2(6.0, 0.0)) + terrainHeight(xz + vec2(0.0, 6.0)) + terrainHeight(xz - vec2(0.0, 6.0));
  float b = terrainHeight(xz + vec2(8.5, 8.5)) + terrainHeight(xz - vec2(8.5, 8.5)) + terrainHeight(xz + vec2(8.5, -8.5)) + terrainHeight(xz + vec2(-8.5, 8.5));
  return terrainHeight(xz) - (a + b) * 0.125;
}
#endif
`

/** THE SHAPES' LIGHT (2026-11-06 — the fields read flat: their light is wrapped and S-curved for the soft look, so a
 *  10° bump at noon moved its brightness ~1 %): OTH_SHAPE — on the ground and the grass, the hollows a little darker and
 *  the crests lighter (groundRelief, baked), and the SMALL slopes' light against the hill's broad one (the light the
 *  local normal gets minus what the hill's normal ~30 m across gets) — the hills keep their soft light, the bumps on
 *  them come back. `?shape=0` off; `?shapeao=` (per m of hollow), `?shapesun=` the strengths. */
/** ?rim=0: the box's rim handed over to the outland at a line, as before 2026-11-11 (the A/B — ROAD_GLSL boxRim). */
export function rimDefines(): Record<string, string> { return { ...(gameParams().get('landdry') === '0' ? {} : { OTH_LANDDRY: '' }), ...(gameParams().get('rim') === '0' ? { OTH_NO_RIM: '' } : {}), ...(gameParams().get('orock2') === '0' ? { OTH_NO_OBARE: '' } : { OBARE_T: OBARE_T.toFixed(3) }) } }
/** The outland's bare-rock patches' threshold (outlandBare — the GPU's and MapData.outlandMaskAt's): measured to give
 *  the open country the valley's share of bare rock. */
export const OBARE_T = 0.45
export function shapeDefines(): Record<string, string> {
  const q = gameParams()
  if (q.get('shape') === '0') return {}
  const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.get(k) !== null && Number.isFinite(v) ? v : d }
  return { OTH_SHAPE: '', SHAPE_AO: num('shapeao', 0.09).toFixed(3), SHAPE_SUN: num('shapesun', 1.1).toFixed(3) }
}
/** The same light in GLSL (needs ATMOS_GLSL): the hollow's darkening (rel = groundRelief, m) and the small slope's
 *  light (N the local normal, Nb the hill's), × the albedo. */
export const SHAPE_GLSL = /* glsl */ `
#ifdef OTH_SHAPE
float shapeLight(float rel, vec3 N, vec3 Nb, float sun) {
  float hollow = clamp(1.0 + SHAPE_AO * rel, 0.8, 1.08);
  float slope = clamp(1.0 + SHAPE_SUN * (dot(N, uSunDir) - dot(Nb, uSunDir)) * sun, 0.72, 1.22);
  return hollow * slope;
}
#endif
`

const VERT = /* glsl */ `
${ATMOS_GLSL}
${HEIGHT_GLSL}
uniform float uGridN;
uniform float uNear;
uniform float uWorldOrigin;
uniform float uAgl2;
in vec4 aNode; // x0, z0, size, level
out vec3 vWorld;
out vec4 vLedgeN;   // (the ledges' normal at the vertex — ocrop.ts; 0 elsewhere; w 1 where it is one: across a triangle it fades out toward a vertex without)

// one geomorph step: level L's vertices that its coarser parent lacks slide onto the parent's edge as dist nears L's rim
vec2 morphStep(vec2 xz, float dist, float L, float c) {
  float R = uNear * exp2(L);
  float m = clamp((dist - R * 0.62) / (R * 0.38), 0.0, 1.0);
  vec2 odd = step(vec2(0.25), fract((xz - uWorldOrigin) / (2.0 * c)));
  return xz - odd * c * m;
}

void main() {
  float cell = aNode.z / uGridN;
  vec2 xz = aNode.xy + position.xz * cell;
  vec2 d2 = xz - uLodPos.xz;
  float dist = sqrt(dot(d2, d2) + uAgl2);
  // geomorph through up to three coarser levels (written out, no loop — rockRelief.ts says why; a level whose blend
  // is 0 moves nothing, and every coarser one's is 0 too)
  xz = morphStep(xz, dist, aNode.w, cell);
  xz = morphStep(xz, dist, aNode.w + 1.0, cell * 2.0);
  xz = morphStep(xz, dist, aNode.w + 2.0, cell * 4.0);
  float h = terrainHeight(xz);
  vWorld = vec3(xz.x, h, xz.y);
  vLedgeN = vec4(0.0);
#ifdef OTH_OCROP
  // (THE LEDGES' LIGHT — ocrop.ts: their benches are in the drawn heights, not the 8 m grid's normals. Their normal from
  //  the heights 1 m either side, at each vertex, blended across the triangles: lit by the triangles' own flat facets
  //  it was the 2 m triangles everywhere, every face a mosaic)
  if (!inBox(xz)) {
    float lr, lb, ls;
    // (its span the mesh's own cell, 2 m near and 4 … 16 m on the coarser levels — 2026-12-17, the user: "all smooth, no
    //  big triangles": taken 1 m apart on a 16 m cell, each vertex caught its own riser and every big triangle a shade of
    //  its own)
    float cy, e = max(1.0, cell);
    // (only where the cut shapes the ground — 2026-12-17, the user's picture: "patches": its faint far ease, 40 m out on the
    //  grass, lit by the coarse rings' big triangles came out a scatter of dark angular patches)
    if (ledgeW(xz, lr, lb, ls) > 0.0 || ledgeCut(xz, 1e4, cy) > 0.35) vLedgeN = vec4(terrainHeight(xz - vec2(e, 0.0)) - terrainHeight(xz + vec2(e, 0.0)), 2.0 * e, terrainHeight(xz - vec2(0.0, e)) - terrainHeight(xz + vec2(0.0, e)), 1.0);
  }
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`

/**
 * THE GROUND'S SURFACE at a point — everything about it that doesn't depend on the light, the weather or where the
 * camera is: its colour (the paint, the cliffs' beds and streaks, mud), rock, roughness, the forest / bed shade, the
 * grass's shade under it and the sheen's share, the rock relief's strength, the track, the puddles' inputs, the shrub
 * dots' and wildflowers' amounts (their distance fades applied by the caller), the desert's ripples (a normal offset).
 * Run per pixel (the live path: the walls, the far ground, `?gcache=0`) and per texel by GroundCache's bake — ONE
 * code path, so the cached ground and the live ground are the same paint. The includer declares uInGrid, uFarGrid,
 * uBoxHalf (and, for the far ground, the noise: ATMOS_GLSL), then PAINT_GLSL, then this.
 */
/**
 * THE OUTLAND'S ROADS and its EARLY SNOW (2026-11-11 — scripts/oth/wilds.py), for the ground and for the grass's bake.
 * roadCentre: metres to the nearest outland road's centre line (its field holds the signed distance to the road's
 * EDGE, uRoadG: the field's half side, 1 / its side, the roads' half width, the field's reach) — 99 where there is none.
 * earlySnow: 0 … 1 — within uSnowAt's radius the snow line comes down from the far ranges' 900 m to uSnowAt.w: above
 * it a DUSTING first (in patches, by the paint's noises: the hollows hold it, the grass shows through between), solid
 * 110–230 m higher; on a steep face only in streaks, none where it's too steep to hold any. Needs the paint's noises (big.r, mid.g, fine.g, mid.b).
 */
export const ROAD_GLSL = /* glsl */ `
${SNOWLAND_GLSL}
// THE SNOWLAND's ground (snowland.ts, docs/PLAN_snowland.md): how white the ground is, 0 … 1 — whole in the core; across the
// fringe the cover breaks into PATCHES (the paint's noises: what's left lies in the hollows and the forest's shade
// first), shed off the steepest faces as the early snow is. Needs the paint's noises (mid.g, fine.g, mid.b).
float snowLand(vec2 xz, float steep, float nMid, float nFine, float nMid2, float shade) {
  float c = snowCover(xz);
  if (c <= 0.0) return 0.0;
  float n = nFine * 0.45 + nMid2 * 0.35 + nMid * 0.2 + shade * 0.18;
  float t = 1.08 - c * 1.15;
  float s = max(smoothstep(t - 0.06, t + 0.06, n), smoothstep(0.82, 0.97, c));
  float hold = 1.0 - smoothstep(0.5, 0.85, steep + (nMid2 - 0.5) * 0.3);
  return s * max(hold, 0.25 * c);
}
#define PATH_HW ${PATH_HW.toFixed(2)}
#define PATH_REACH ${PATH_REACH.toFixed(1)}
#define ROAD_STEP_M ${ROAD_STEP.toFixed(1)}
uniform vec4 uRoadG;
uniform vec4 uSnowAt;
// THE BOX'S RIM (2026-11-11, the user: "the lines … and sudden colour changes" — a hard line across the field and the
// road where the 4 km box ends: inside it the ground's mask is mask.bin's, beyond it the outland's own, each its own
// gold; the 2 m normals beside the 8 m): 0 inside the box … 1 at its edge and beyond — the box's mask hands over to the
// outland's across its last ~220 m, the hand-over's line pushed in and out by jit (m, ±70 at most: the edge itself is
// always 1); boxRimN: the normals' — narrower, the same for every reader (no noise to hand)
#ifdef OTH_NO_RIM
float boxRim(vec2 xz, float jit) { return 0.0; }
float boxRimN(vec2 xz) { return 0.0; }
#else
float boxRim(vec2 xz, float jit) { return smoothstep(uBoxHalf - 300.0, uBoxHalf - 80.0, max(abs(xz.x), abs(xz.y)) + jit); }
float boxRimN(vec2 xz) { return smoothstep(uBoxHalf - 100.0, uBoxHalf - 6.0, max(abs(xz.x), abs(xz.y))); }
#endif
// THE OUTLAND'S MASK (rock, dryness, wet, forest — what mask.bin holds inside the box), from the slope, the height and
// the paint's two broad noises: the ground paints with it — and the grass's bake asks the SAME (2026-11-11, the user:
// "it does not grow grass based on terrain colour": the bake had taken a mask of zeros out there — lush green blades
// over golden ground, grass on the grey rock)
// (2026-11-17 — the outland as the valley: its open country was grass from road to hill, where the valley's has BARE
//  ROCK on its hills — the knolls' caps, their shoulders' ledges — and its outcrops stand at their edges. The same
//  here, from the outland's rock map (mapPrep.outlandRock, from the heights), none under the woods —
//  MapData.outlandMaskAt is the CPU's copy (Rocks.ts stands the outcrops by it). OTH_NO_OBARE (?orock2=0): none.)
#ifndef OBARE_T
#define OBARE_T 0.7
#endif
// (nf: the world grid's normals' texel at xz — outlandMask's one fetch: B the rock map, A the dryness)
float outlandBare(vec4 nf, vec4 mid) {
#ifdef OTH_NO_OBARE
  return 0.0;
#else
  // (mapPrep.outlandRock: the knolls' caps and shoulders, on the world grid — its edge broken by the paint noise)
  // (in the world grid's normals' B — mapPrep.withRock: the terrain's materials have no texture slot left)
  return smoothstep(OBARE_T, OBARE_T + 0.12, nf.b + (mid.g - 0.5) * 0.3 + (mid.b - 0.5) * 0.15);
#endif
}
// (the last outlandMask's wetland zone, 0 … 1 — the world grid's A below WET_A: mapPrep.wetlands; read after it)
float gWetO = 0.0;
${WET_A_GLSL}
${techGlsl()}
vec4 outlandMask(vec2 xz, float steep, float h, vec4 big, vec4 mid) {
  float rock = smoothstep(0.1, 0.24, steep + (big.b - 0.5) * 0.12) + smoothstep(700.0, 1100.0, h) * smoothstep(0.04, 0.14, steep);
  // (THE TECHNICAL DISTRICTS — technical.ts, 2026-12-17, the user: "only expose rock faces on steep, natural breaks": their
  //  masses' flanks, 30–45°, came out grey all over; in a district rock from ~42°, whole by ~54°)
  float tk = techK(xz);
  if (tk > 0.0) rock = mix(rock, smoothstep(0.26, 0.42, steep + (big.b - 0.5) * 0.06), tk);
  float forest = smoothstep(0.52, 0.62, big.r + mid.g * 0.25) * (1.0 - smoothstep(560.0, 820.0, h + (mid.r - 0.5) * 160.0));
  // (a bare cap clears the forest's floor — the trees keep off it, Trees.ts: the valley's rock has no wood on it)
  vec4 nf = texture(uNFar, ((xz - uFarGrid.z) / uFarGrid.y + 0.5) / uFarGrid.x);
  float bare = outlandBare(nf, mid);
  rock = max(rock, bare);
  forest *= 1.0 - bare;
  // (dryness — 2026-11-17, the user: "70 % of the world green, only 30 % golden": the field green OR golden, not one
  //  straw-olive carpet — golden on the broad noise's top 30 %, a short blend at its edge; the box's mask.bin the same,
  //  terrain.py DRY_GOLD. Measured over the play area's fields: 70 % green, 30 % golden)
  // (2026-12-07 — "the paint's big pattern from the air": that noise read as camouflage over the hills. OTH_LANDDRY:
  //  the gold and the green BY THE LAND — sunny faces, rises and slopes gold, hollows green — baked at load into the
  //  world grid's normals' A, soft about 0.5 (mapPrep.outlandDryness; the box's mask the same, landDryness); still 30 %
  //  gold. The same fetch as the bare patches'; ?landdry=0 the noise as it was)
  // (THE WETLANDS share the channel — mapPrep.WET_A: above it the dryness, below it the wetness; gWetO the latter)
  gWetO = clamp(1.0 - nf.a / WET_A, 0.0, 1.0);
#ifdef OTH_LANDDRY
  return vec4(clamp(rock, 0.0, 1.0), smoothstep(0.44, 0.56, (nf.a - WET_A) / (1.0 - WET_A)), 0.0, forest);
#else
  return vec4(clamp(rock, 0.0, 1.0), smoothstep(0.525, 0.645, big.g), 0.0, forest);
#endif
}
// THE OUTLAND'S LAKES (meta.outland.lakes — x, z, reach, level each; nine — the falls' tarn the ninth, mapPrep.tarnsOf; no uniform arrays in the gfx layer):
// the water's depth over ground at height h (metres; negative: that far above it, −9 away from every lake)
uniform vec4 uLake0; uniform vec4 uLake1; uniform vec4 uLake2; uniform vec4 uLake3; uniform vec4 uLake4; uniform vec4 uLake5; uniform vec4 uLake6; uniform vec4 uLake7; uniform vec4 uLake8;
// (each lake's other end — uLakeB.xy: a long lake lies within its reach of the LINE between the two, the canyon's; a
//  round one's is its own middle)
uniform vec4 uLakeB0; uniform vec4 uLakeB1; uniform vec4 uLakeB2; uniform vec4 uLakeB3; uniform vec4 uLakeB4; uniform vec4 uLakeB5; uniform vec4 uLakeB6; uniform vec4 uLakeB7; uniform vec4 uLakeB8;
float lakeOne(vec4 L, vec4 B, vec2 xz, float h) {
  if (L.z <= 0.0) return -9.0;
  vec2 pa = xz - L.xy, ba = B.xy - L.xy;
  vec2 d = pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  // (past its cut — MapData.cutLakes, uLakeB.zw = its line's normal / its distance: the low ground over the rim — none)
  if (dot(pa, B.zw) > 1.0) return -9.0;
  return dot(d, d) < L.z * L.z ? L.w - h : -9.0;
}
float lakeDepth(vec2 xz, float h) {
  float d = max(max(max(lakeOne(uLake0, uLakeB0, xz, h), lakeOne(uLake1, uLakeB1, xz, h)), max(lakeOne(uLake2, uLakeB2, xz, h), lakeOne(uLake3, uLakeB3, xz, h))),
                max(max(lakeOne(uLake4, uLakeB4, xz, h), lakeOne(uLake5, uLakeB5, xz, h)), max(lakeOne(uLake6, uLakeB6, xz, h), lakeOne(uLake7, uLakeB7, xz, h))));
  // (the ninth — the falls' tarn, 2026-11-30; ?lake9=0 leaves it out of the shaders: its cost's A/B, docs/PERF.md)
  ${LAKE9 ? 'd = max(d, lakeOne(uLake8, uLakeB8, xz, h));' : ''}
  return d;
}
// THE OUTLAND'S BOG and its FLOWER MEADOWS (meta.outland.zones / meadows — what mud.bin's two channels hold inside the
// box): the mud thick at the bog's middle, broken by the paint's noise; the flowers in patches inside each meadow
uniform vec4 uStony; uniform vec4 uMeadow0; uniform vec4 uMeadow1; uniform vec4 uMeadow2; uniform vec4 uMeadow3; uniform vec4 uMeadow4; uniform vec4 uMeadow5; uniform vec4 uMeadow6; uniform vec4 uMeadow7;
// THE WETLANDS' SHAPE (2026-12-12 — docs/PLAN_wetland.md, the user's four pictures): the zone (0 … 1 — mapPrep.wetlands:
// the box's mud R, the outland's gWetO) broken by two of the paint's noises (~47 m and ~13 m) into WATER — channels and
// pools winding round grass islands, more water toward the zone's heart — and round it a BANK of wet clay, ~1–2 m.
// x: the water (its edge ~0.3 m), y: the bank (0 … 1, the water inside it), z: the white line along the water's edge.
// The grass's bake reads the same; MapData.wetAt is the CPU's copy (the tyres, the placers).
// fine: the valley's box (1) — its 2 m ground dug with the 13 m islands too; the outland (0) — its 8 m ground, the 47 m
// pools alone (wet.ts wetV; mapPrep.carveWetlands digs the same)
// (the noise read at its own level, never a mip: the pools are DUG where the CPU's sharp copy says — a blurred read in the
//  ground cache's coarse rings lost the islands, and painted pool over the dry ground between)
vec4 wetShape(vec2 xz, float zone, float fine) {
  if (zone < 0.02) return vec4(0.0);
  // (THE LAKE COUNTRY — wet.ts wetV, the same to the digit: three tiles that never line up, the box's 47 m one more)
  // (warped — the eroded shapes: wet.ts the same)
  vec2 wp = xz + vec2(textureLod(uNoise, xz * (1.0 / 173.0) + vec2(0.41, 0.05), 0.0).r - 0.5, textureLod(uNoise, xz * (1.0 / 173.0) + vec2(0.83, 0.29), 0.0).g - 0.5) * 70.0;
  float a = (textureLod(uNoise, xz * (1.0 / 731.0) + vec2(0.13, 0.71), 0.0).g - 0.5) * 0.2
    + (textureLod(uNoise, wp * (1.0 / 263.0) + vec2(0.37, 0.19), 0.0).r - 0.5) * 0.3
    + (textureLod(uNoise, wp * (1.0 / 97.0) + vec2(0.61, 0.83), 0.0).g - 0.5) * 0.4
    + (textureLod(uNoise, wp * (1.0 / 61.0) + vec2(0.07, 0.53), 0.0).r - 0.5) * 0.22;
  if (fine > 0.5) a += (textureLod(uNoise, xz * (1.0 / 47.0) + vec2(0.29, 0.47), 0.0).r - 0.5) * 0.1;
  float v = 0.62 + a * 3.4 + (min(zone, 1.0) - 0.7) * 0.35 + 0.14 - (1.0 - smoothstep(0.02, 0.15, zone)) * 0.6;
  // (w: how deep toward the pool's heart, 0 … 1 — wet.ts wetDepth's ramp; z the white line, ~0.5 m, at the waterline)
  return vec4(smoothstep(0.615, 0.625, v), smoothstep(0.58, 0.61, v), smoothstep(0.603, 0.61, v) * (1.0 - smoothstep(0.618, 0.628, v)), smoothstep(0.68, 1.07, v));
}
// GREYWATER MARSH'S GROUND (2026-12-17 — the user: "green place is less there, most of the place will be brown wet clay
// mud, green grass … at some random place … the road … most wet clay mud"): over the marsh's zone (the wetlands' zone —
// lakeland.ts: the marsh its one district) MUD, the roads too, GRASS only in patches ~10–40 m, about a quarter of it.
// 1: the mud. Grass.ts reads the same (no blades on the mud).
${marshGlsl()}
float marshMud(vec2 xz, float zone) {
  if (zone < 0.02) return 0.0;
  float n = textureLod(uNoise, xz * (1.0 / 61.0) + vec2(0.17, 0.43), 0.0).r * 0.7 + textureLod(uNoise, xz * (1.0 / 17.0) + vec2(0.71, 0.29), 0.0).g * 0.3;
  // (GREEN PATCHES ~20–60 m, ragged, never round — a quarter of it: 2026-12-17, the user: "add some green place often …
  //  random shape, so we can grow grass, big grasses")
  return smoothstep(0.02, 0.2, zone) * (1.0 - smoothstep(0.555, 0.6, n));
}
// (the BOULDER FIELD's bed — the zone 'rocks': bare grey stone under its boulders, whole at its middle, broken into
//  islands of grass toward its rim)
float stonyAt(vec2 xz, float n) { if (uStony.z <= 0.0) return 0.0; float d = distance(xz, uStony.xy) / uStony.z; return d < 1.0 ? smoothstep(0.44, 0.6, n * 0.62 + 0.78 * (1.0 - d * d)) : 0.0; }
float meadowOne(vec4 M, vec2 xz) { return M.z > 0.0 ? 1.0 - smoothstep(0.6, 1.0, distance(xz, M.xy) / M.z) : 0.0; }
float meadowAt(vec2 xz, float n) { return max(max(max(meadowOne(uMeadow0, xz), meadowOne(uMeadow1, xz)), max(meadowOne(uMeadow2, xz), meadowOne(uMeadow3, xz))), max(max(meadowOne(uMeadow4, xz), meadowOne(uMeadow5, xz)), max(meadowOne(uMeadow6, xz), meadowOne(uMeadow7, xz)))) * smoothstep(0.32, 0.62, n); }
#ifndef ROAD_TEX
#define ROAD_TEX(uv) texture(uRoad, uv)
#endif
uniform sampler2D uRoad;
float roadCentre(vec2 xz) {
  if (max(abs(xz.x), abs(xz.y)) >= uRoadG.x) return 99.0;
  float sd = ROAD_TEX(xz * uRoadG.y + 0.5).r * 2.0 * uRoadG.w - uRoadG.w;
  return sd > uRoadG.w - 0.2 ? 99.0 : sd + uRoadG.z;
}
// THE NARROW WAYS (paths.ts — 2026-11-14: paths to the lakes and valleys, shortcuts, secret passages, the towns' alleys):
// metres to the nearest one's centre line, from the road field's G (99: none near). That holds the UNSIGNED distance,
// a V across the line — read bilinear between 4 m texels its bottom fills in (a 3.4 m way would vanish where it runs
// between two), but never under the truth: far reads far, no more. Near one, the four texels round xz and the signs
// that put them on one plane (a line's signed distance is a plane: f00 + f11 = f10 + f01) — that plane read at xz:
// exact on a straight way, near it on a bend. MapData.pathCentre does the same on the CPU (paths.ts pathCentreAt).
// (… and whose slope is a line's: a metre a metre — 0.4 of the field a texel. Four distances alone can't tell a way
//  running between two rows of texels from none there at all — (2, 2, 2, 2) is both — but nothing is flat)
void pathTry(vec4 d, vec3 s, inout float best, inout vec3 sg) {
  float r = abs(d.x + s.z * d.w - s.x * d.y - s.y * d.z);
  vec2 gr = vec2(s.x * d.y - d.x + s.z * d.w - s.y * d.z, s.y * d.z - d.x + s.z * d.w - s.x * d.y) * 0.5;
  r += abs(length(gr) - ROAD_STEP_M / PATH_REACH);
  if (r < best - 1e-6) { best = r; sg = s; }
}
float pathCentre(vec2 xz) {
#ifdef OTH_NO_PATH
  return 99.0;   // (?paths=0: none — the A/B: not even read)
#endif
  if (max(abs(xz.x), abs(xz.y)) >= uRoadG.x - 8.0) return 99.0;
  float lin = ROAD_TEX(xz * uRoadG.y + 0.5).g * PATH_REACH;
  if (lin > PATH_HW + 4.2) return lin > PATH_REACH - 0.3 ? 99.0 : lin;
  vec2 f = (xz + uRoadG.x) / ROAD_STEP_M - 0.5;
  ivec2 c = ivec2(floor(f));
  vec2 t = f - vec2(c);
  vec4 d = vec4(texelFetch(uRoad, c, 0).g, texelFetch(uRoad, c + ivec2(1, 0), 0).g, texelFetch(uRoad, c + ivec2(0, 1), 0).g, texelFetch(uRoad, c + ivec2(1, 1), 0).g);
  float best = 1e9; vec3 sg = vec3(1.0);
  pathTry(d, vec3(1.0, 1.0, 1.0), best, sg); pathTry(d, vec3(1.0, 1.0, -1.0), best, sg); pathTry(d, vec3(1.0, -1.0, 1.0), best, sg); pathTry(d, vec3(1.0, -1.0, -1.0), best, sg);
  pathTry(d, vec3(-1.0, 1.0, 1.0), best, sg); pathTry(d, vec3(-1.0, 1.0, -1.0), best, sg); pathTry(d, vec3(-1.0, -1.0, 1.0), best, sg); pathTry(d, vec3(-1.0, -1.0, -1.0), best, sg);
  return abs(mix(mix(d.x, sg.x * d.y, t.x), mix(sg.y * d.z, sg.z * d.w, t.x), t.y)) * PATH_REACH;
}
// (THE MIRES — the outland roads' mud holes, mireK / mireMud — and the bog's mud, bogMud: gone 2026-12-12 with the
//  brown mud, the wetlands in their place — wetShape, docs/PLAN_wetland.md)
// (how much snow has FALLEN here, 0 … 1 — before the slope sheds any: the grass's bake asks this: no blade in the snow's
//  country, on a face too steep to stay white either)
float snowFall(vec2 xz, float h, float nBig, float nMid, float nFine, float nMid2, out float line) {
  line = 900.0;
  if (uSnowAt.z <= 0.0) return 0.0;
  float k = 1.0 - smoothstep(0.45 * uSnowAt.z, uSnowAt.z, distance(xz, uSnowAt.xy));
  if (k <= 0.0) return 0.0;
  line = mix(900.0, uSnowAt.w, k) + (nBig - 0.5) * 150.0 + (nMid - 0.5) * 60.0;
  if (h < line) return 0.0;
  float full = smoothstep(line + 110.0, line + 230.0, h);
  float dust = smoothstep(line, line + 110.0, h) * smoothstep(0.4, 0.58, nFine * 0.55 + nMid2 * 0.45 + 0.28 * smoothstep(line, line + 200.0, h));
  return max(full, dust * 0.88);
}
float earlySnow(vec2 xz, float h, float steep, float nBig, float nMid, float nFine, float nMid2) {
  float line;
  float fall = snowFall(xz, h, nBig, nMid, nFine, nMid2, line);
  if (fall <= 0.0) return 0.0;
  // (it lies whole to ~45°; steeper, in the gullies and on the ledges only — streaks down a face — and none past ~65° but near the summits)
  float hold = 1.0 - smoothstep(0.3, 0.62, steep + (nMid2 - 0.5) * 0.34 + (nFine - 0.5) * 0.1);
  // (… but high on the massif the wind plasters it on anything: the summits stand white)
  hold = max(hold, smoothstep(line + 200.0, line + 420.0, h) * (0.8 + 0.2 * nMid2));
  return fall * hold;
}
`

export const SURF_GLSL = /* glsl */ `
uniform sampler2D uNIn;
${NFAR_DECL}
uniform sampler2D uMask;
uniform sampler2D uTrail;
uniform vec4 uMaskGrid;
uniform float uTrailHW;
${ROAD_GLSL}
// where the grass stands (the grass shader's rule: not on rock, not in water, thinner in the forest)
float grassy0(vec4 m, float rk, float fo) { return (1.0 - smoothstep(0.02, 0.1, rk)) * (1.0 - smoothstep(0.9, 0.97, m.b)) * (1.0 - 0.55 * fo); }
vec2 gridUv(vec4 g, vec2 xz) { return ((xz - g.z) / g.y + 0.5) / g.x; }
// (the MASK read SMOOTH — 2026-12-18, the user: "fix the pattern": its 4 m cells read bilinear and cut at the rock's
//  threshold drew straight-sided, cornered patches; the fraction eased within each cell (one tap still) rounds them.
//  Grass.ts reads it the same way, so the blades end where the rock begins)
vec2 gridUvS(vec4 g, vec2 xz) { vec2 t = (xz - g.z) / g.y, i = floor(t), f = t - i; return (i + f * f * (3.0 - 2.0 * f) + 0.5) / g.x; }
// a smooth 1D value noise (0..1): the cliffs' beds by height, of uneven thickness
float strataH(float i) { return fract(sin(i * 12.9898 + 4.1) * 43758.5453); }
float strataN(float x) { float i = floor(x), f = x - i; return mix(strataH(i), strataH(i + 1.0), f * f * (3.0 - 2.0 * f)); }
vec3 unpackN(vec2 e) { vec2 n = e * 2.0 - 1.0; return vec3(n.x, sqrt(max(1.0 - dot(n, n), 0.0)), n.y); }
bool inTheBox(vec2 xz) { float e = uBoxHalf - uInGrid.y; return abs(xz.x) < e && abs(xz.y) < e; }
// the smooth normal: the box's 2 m grid a few mips up (rolling shapes), the world's 16 m one outside
// (… handed over to the world's across the box's last ~100 m — boxRimN: a seam of light at its edge otherwise)
// THE WALLS' BANDS (2026-12-02, docs/NEXT_ground.md 4): on the outland's 8 m grid a steep wall's normal read bilinear
// is lit column by column — its slope jumps at every texel, a vertical band of light each 8 m down a cliff. Past ~50°
// it is read from the next mips too (the columns' normals averaged across their neighbours), blended in with the
// steepness — the flatter ground as it was. ?wallN=0: off (the A/B)
#ifdef OTH_OCROP
${OCROP_GLSL}
#endif
vec3 farNormal(vec2 xz) {
  vec2 uv = gridUv(uFarGrid, xz);
  vec4 t0 = texture(uNFar, uv, 0.0);
  vec3 n = unpackN(t0.rg);
#ifndef OTH_WALLN_OFF
  float k = smoothstep(0.3, 0.5, 1.0 - n.y);
  if (k > 0.0) n = normalize(mix(n, unpackN(texture(uNFar, uv, 1.6).rg), k));
#endif
#ifdef OTH_OCROP
  // (THE OUTCROPS' SLOPE — ocrop.ts: their shape is in the drawn heights, not in the 8 m grid's normals; added here,
  //  its steps a metre apart — where the rock is (B) within reach of them only; the weights read filtered, one fetch
  //  each, not the vertices' four texels: the same within a hair at a pixel)
  if (t0.b > ${(OCROP_LO - 0.13).toFixed(3)}) {
#ifdef OTH_OCROP_N1
    // (?ocropn=1: as it was — its slope over 1 m: every ledge and fissure lit sharp, the faces covered in squiggles)
    vec2 e0 = xz, ex = xz + vec2(1.0, 0.0), ez = xz + vec2(0.0, 1.0);
    const float SPAN = 1.0;
#else
    // (THE VALLEY'S WAY — 2026-12-08, handbake: the valley's outcrops are the same shape in its 2 m grid, their
    //  normals over 4 m (normalsOf) read a hair blurred — soft sculpted forms, not the 0.45 m ledges' every line. The
    //  same here: three points 4 m apart round xz — the same three reads as before)
    vec2 e0 = xz - vec2(2.0), ex = e0 + vec2(4.0, 0.0), ez = e0 + vec2(0.0, 4.0);
    const float SPAN = 4.0;
#endif
    // (e0's weight xz's: the 8 m grid's B the same within a hair 2 m off — no fetch more)
    float w0 = smoothstep(${OCROP_LO.toFixed(3)}, ${OCROP_HI.toFixed(3)}, t0.b);
    float wx = smoothstep(${OCROP_LO.toFixed(3)}, ${OCROP_HI.toFixed(3)}, texture(uNFar, gridUv(uFarGrid, ex), 0.0).b);
    float wz = smoothstep(${OCROP_LO.toFixed(3)}, ${OCROP_HI.toFixed(3)}, texture(uNFar, gridUv(uFarGrid, ez), 0.0).b);
#ifdef OTH_OCROP_3X
    // (?ocn3=0: the three points one by one, each cell's corners hashed for each — the A/B of ocropH3)
    float h0 = ocropHw(e0, w0), hx = ocropHw(ex, wx), hz = ocropHw(ez, wz);
#else
    // (the three at once, their noise cells' corners shared — ocrop.ts ocropH3: the same numbers, about half the
    //  hashing; nothing where none of the three is rock)
    vec3 h3 = w0 + wx + wz > 0.0 ? ocropH3(e0, ex, ez, vec3(w0, wx, wz)) : vec3(0.0);
    float h0 = h3.x, hx = h3.y, hz = h3.z;
#endif
    float ny = max(n.y, 0.2);
    n = normalize(vec3(n.x / ny - (hx - h0) / SPAN, 1.0, n.z / ny - (hz - h0) / SPAN));
  }
#endif
  return n;
}
vec3 groundNormal(vec2 xz, bool box) {
  if (!box) return farNormal(xz);
  vec2 nuv = gridUv(uInGrid, xz);
  vec3 n = unpackN(texture(uNIn, nuv, 0.8).rg);
  // (A WALL LIT SMOOTH — 2026-12-18, the user: "see the triangle pattern, smoothen it": a cliff cut across the 2 m grid is a
  //  zigzag of triangles, and its 2 m normals lit every tooth a shade of its own; on a wall the normal read ~2 mips
  //  blurrier, the zigzag averaged out — one more tap, on walls only)
  if (n.y < 0.66) n = normalize(mix(n, unpackN(texture(uNIn, nuv, 2.8).rg), smoothstep(0.66, 0.42, n.y)));
  float k = boxRimN(xz);
  return k > 0.0 ? normalize(mix(n, farNormal(xz), k)) : n;
}

// (shape: the ground's small relief, groundRelief — from the cache; 0 painted live: the walls)
struct Surf { vec3 col; float rock; float rough; float aoB; float grassy; float under; float relief; float trail; float bog; float pudN; float dots; float flower; vec2 rip; float shape; };

// xz, h: the point; Ns: its smooth normal; nfY: the flat facet's up (the ledges' moss); foot: the pixel's (or texel's)
// footprint on the ground (m); farG: the far ground's cheap paint; farDots / beyond: the shrub dots' / the flowers'
// distance fades (1 in the bake: applied when it's read); pud: the puddles' noise wanted (rain, or the bake)
#if defined(GC_BAKE) && defined(OTH_LOOK)
// THE TRODDEN GROUND (the look, round 6 — the user's frames: the track runs to the stones, a dirt path leaves the fort's
// gate, its yard is worn): Wardens.ts' PATHS and COURTS (Grass.setFloors: a turned rectangle each, two a 48 m cell)
// read here — in the ground cache's BAKE only (a few texel fetches a baked texel, nothing a frame): x a path's worn
// middle, y a court. The blades are thinned by the same grid (Grass.ts).
uniform highp sampler2D uFloors;
uniform vec4 uFloorGrid;
vec2 trodAt(vec2 root) {
  int n = int(uFloorGrid.x);
  vec2 k = vec2(0.0);
  if (n < 1) return k;
  ivec2 c = ivec2(floor((root - uFloorGrid.z) / uFloorGrid.y));
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 q = c + ivec2(i, j);
    if (q.x < 0 || q.y < 0 || q.x >= n || q.y >= n) continue;
    for (int sl = 1; sl < 3; sl++) {
      int o = sl * 6 * n;
      float hw = texelFetch(uFloors, ivec2(q.x, q.y + 2 * n + o), 0).r;
      if (hw <= 0.0) continue;
      vec2 d = root - vec2(texelFetch(uFloors, ivec2(q.x, q.y + o), 0).r, texelFetch(uFloors, ivec2(q.x, q.y + n + o), 0).r);
      float cs = texelFetch(uFloors, ivec2(q.x, q.y + 4 * n + o), 0).r, sn = texelFetch(uFloors, ivec2(q.x, q.y + 5 * n + o), 0).r;
      vec2 l = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
      float hd = texelFetch(uFloors, ivec2(q.x, q.y + 3 * n + o), 0).r;
      if (sl == 1) k.y = max(k.y, 1.0 - smoothstep(0.72, 1.0, max(abs(l.x) / hw, abs(l.y) / hd)));
      else k.x = max(k.x, (1.0 - smoothstep(0.3, 1.0, abs(l.x) / hw)) * (1.0 - smoothstep(0.9, 1.0, abs(l.y) / hd)));
    }
  }
  return k;
}
#endif
Surf surfaceAt(vec2 xz, float h, vec3 Ns, float nfY, float foot, bool farG, bool box, float farDots, float beyond, bool pud) {
  Surf s;
  // THE FAR GROUND, CHEAP (2026-10-27, phones at full resolution): past 2 km the haze has taken half and the fine marks
  // are under a pixel — only the paint's two broad octaves are read there (2 fetches, not 5) and no shrub dots
  Paint p;
  // (never stretched down a slope: read three ways where the ground is steep — paint.ts paintNoiseTri)
  vec3 P3 = vec3(xz.x, h, xz.y), pw = paintW(Ns);
  if (farG) {
    p.mid = paintTri(P3, pw, 1.0 / 71.0, vec2(0.0));
    p.big = paintTri(P3, pw, 1.0 / 389.0, vec2(0.37, 0.59));
    p.fine = p.grain = p.micro = vec4(0.5);
  } else if (foot > 1.6) {
    // (2026-10-27, the cost of the new look: an octave whose marks are under ~2 pixels reads its mip's average —
    //  ≈ 0.5, and every use of the grain / micro already fades by near there: skip the fetch, keep the look)
    p.mid = paintTri(P3, pw, 1.0 / 71.0, vec2(0.0));
    p.big = paintTri(P3, pw, 1.0 / 389.0, vec2(0.37, 0.59));
    p.fine = foot > 8.0 ? vec4(0.5) : paintTri(P3, pw, 1.0 / 13.0, vec2(0.71, 0.13));
    p.grain = p.micro = vec4(0.5);
  } else p = paintNoiseTri(P3, pw);
  float steep = 1.0 - Ns.y; // 0 flat … 0.3 ≈ 45°

  // the mask: baked inside the box; outside it, painted from slope, height and noise (the far ranges)
  // (the box's rim: its mask handed over to the outland's — boxRim; 1 beyond the box)
  float rim = box ? boxRim(xz, (p.big.g - 0.5) * 100.0 + (p.mid.r - 0.5) * 40.0) : 1.0;
  vec4 m = vec4(0.0);
  if (box) m = texture(uMask, gridUvS(uMaskGrid, xz));
  if (rim > 0.0) {
    vec4 mo;
    mo = outlandMask(xz, steep, h, p.big, p.mid);
    { float st = stonyAt(xz, p.mid.g); mo.r = max(mo.r, st); mo.a *= 1.0 - st; }
    m = mix(m, mo, rim);
  }
  vec4 trailT = box ? texture(uTrail, gridUv(uInGrid, xz)) : vec4(1.0, 0.0, 0.0, 0.0); // (R the track, B A the mud, flowers)
  if (rim > 0.0) trailT.ba = mix(trailT.ba, vec2(gWetO, meadowAt(xz, p.mid.b)), rim); // (the outland's wetlands — gWetO, its mask's — and flower meadows)
  float trail = trailT.r * 8.0;
  float thw = uTrailHW;
  // (an outland road, where it's nearer than a track of the box: the same earth, its own width)
  float rd = roadCentre(xz), outRoad = 0.0;
  if (rd - uRoadG.z < trail - thw) { trail = rd; thw = uRoadG.z; outRoad = 1.0; }
  // (a NARROW WAY — paths.ts: the same earth, one car wide)
  { float pd = pathCentre(xz); if (pd - PATH_HW < trail - thw) { trail = pd; thw = PATH_HW; outRoad = 0.0; } }
  gMarsh = smoothstep(0.02, 0.12, trailT.b);
  // (the rock's breadth round a way: the box's mask 10 m each side — paint.ts gRockWide)
  gRockWide = -1.0;
  if (box) { { float w = 0.0; for (int k = 0; k < 4; k++) { vec2 o = k < 2 ? vec2(k == 0 ? 10.0 : -10.0, 0.0) : vec2(0.0, k == 2 ? 10.0 : -10.0); w += texture(uMask, gridUvS(uMaskGrid, xz + o)).r; } gRockWide = w * 0.25; } gRockWide = mix(gRockWide, m.r, rim); }
  Ground g = groundPaint(xz, m, h, steep, p, foot, trail, thw, farG ? 0.0 : farDots); // (painted shrub dots only beyond the real bushes)
  vec3 col = g.col;
  // (a road of the outland is not one earth from end to end: grey GRAVEL as it climbs — whole by ~560 m — and darker,
  //  damp, under the forest's patches; the valley runs keep the tracks' tan)
  if (outRoad > 0.5 && g.trail > 0.01) col = mix(col, col * mix(vec3(1.0), vec3(0.7, 0.73, 0.78), smoothstep(360.0, 560.0, h + (p.mid.r - 0.5) * 60.0)) * (1.0 - 0.2 * g.forest), g.trail);
  // THE SNOWLAND (snowland.ts — Long Mere): where its cover lies a blue-grey white, its tone drifting a little (the
  // game's exposure lifts it: 0.5 already reads white in the sun, more burns out flat); the roads PACKED — grey, the
  // ground's own ruts and stones showing through it, whiter at their ploughed edges
  { float sl = snowLand(xz, steep, p.mid.g, p.fine.g, p.mid.b, g.forest);
    if (sl > 0.0) {
      vec3 sc = vec3(0.5, 0.535, 0.6) * (0.94 + 0.08 * p.mid.g + 0.05 * p.fine.g);
      vec3 packed = col * 0.55 + vec3(0.14, 0.15, 0.17);
      float pk = smoothstep(0.15, 0.75, g.trail) * (0.75 + 0.25 * p.fine.g);
      col = mix(col, mix(sc, packed, pk), sl);
      g.snow = max(g.snow, sl * (1.0 - 0.7 * pk));
    } }
  // THE EARLY SNOW (uSnowAt — the outland's high massif): the first fall of the year (the outland's paint from the box's rim on)
  if (rim > 0.0) {
    float sn = earlySnow(xz, h, steep, p.big.r, p.mid.g, p.fine.g, p.mid.b) * (1.0 - 0.8 * g.trail);
    col = mix(col, SNOW, sn);
    g.snow = max(g.snow, sn);
    // THE CLIFFS' TONE: out here a cliff would be one flat grey — its faces take broad PATCHES of tone instead, slate to
    // warm buff to pale grey, by the paint's 2D noises (a few hundred metres and ~70 m across). NO BEDS BY HEIGHT
    // (2026-11-11, night — the user, of the striped peaks: "fix all repeated line like this"): the strata painted every
    // 46 / 15 / 5 m with a dark ledge line under each read as stripes over every peak and through the snow — gone.
    // (REMOVED 2026-12-07 — the user, of the outland's cliffs by Stillwater Field: "never make rock texture white like
    //  this, always our grey colour, and no stretching — like the valley's rock": the tones were 0.33 … 0.5, three to
    //  four times the valley's slab (0.13), buff and white in the sun, their patches read from above and pulled down the
    //  walls. The outland's rock is the valley's slab grey, its relief and all.)
    // a LAKE's shore and bed: wet gravel from half a metre over the water down
    float lw = lakeDepth(xz, h);
    // (its colour gone — 2026-12-17, the user: "remove this texture": the land's own ground to the water, as in the valley)
    if (lw > -0.55) {
      float shore = smoothstep(-0.55, 0.05, lw + (p.fine.r - 0.5) * 0.3);
      g.bed = max(g.bed, shore); g.snow *= 1.0 - shore; g.trail *= 1.0 - shore;
    }
  }
  // (2026-11-04 — the user: "I can see lots of triangles instead of a smooth surface": no low-poly facets — the smooth
  //  normal everywhere, no per-triangle tone; the light rolls over the land in soft gradients)
  // HIGH / ULTRA on PCs: the rock's (and the scree's) crumpled 3D relief — the light only (the terrain applies it)
  s.relief = max(g.rock, g.scree * 0.6) * (1.0 - g.trail); // (never on a track)
#ifdef OTH_LOOK
  // (the look, 2026-11-13 — the user: "the rock 3D shader on the ruins, the ground and all": the TRACKS' earth takes
  //  the relief too, softer — clods and wheel-churned creases the low sun picks out)
  // (PERF, 2026-11-13: within ~30 … 90 m only — a pixel 3 … 9 cm of ground: farther off a clod is under a pixel, and
  //  the relief's reads ran down every track to the horizon)
#ifndef OTH_DIRT
  s.relief = max(s.relief, g.trail * 0.55 * (1.0 - smoothstep(0.03, 0.09, foot)));
#endif
  // (… since 2026-12-09 the tracks' earth takes the SOIL's relief instead — dirtRelief.ts; ?dirt=0 the creases)
#endif
  s.rip = vec2(0.0);
  // CLIFF FACES (2026-10-27, "cliffs … the colour is the key"): a steep rock face reads as LAYERED stone — beds of
  // UNEVEN thickness (two smooth 1D noises sharing no period), soft tones, no seams; darker streaks running down from
  // the ledges at two scales with no common period; moss and grass on the ledges (the facets that face up). The small
  // beds and the streaks fade into the plain colour as they shrink toward a pixel. Rock only.
  float cliffK = g.rock * smoothstep(0.22, 0.5, steep) * (1.0 - g.trail);
  if (cliffK > 0.01) {
    float nearK = 1.0 - smoothstep(0.8, 3.5, foot);
    // (no beds by height — 2026-11-11, night, the user: "fix all repeated line like this": the 13 m / 4 m bands were
    //  horizontal stripes up every steep face; the face's tone is the paint's, the streaks and the ledges' moss stay)
    vec3 band = vec3(1.0);
    float wx = smoothstep(0.3, 0.7, abs(Ns.x) / (abs(Ns.x) + abs(Ns.z) + 1e-4));
    // (the dark STREAKS down the faces — a noise read 29 m across and 230 m down, stretched eight times on purpose —
    //  REMOVED 2026-12-07 by the rule: nothing stretched (the user, of the cliffs' vertical streaks). The ledges' moss stays.)
    float streak = 0.0;
    col *= mix(vec3(1.0), band * (1.0 - 0.16 * streak), cliffK);
    // (the ledges' MOSS on a face's flat facets — REMOVED 2026-12-17, the user: "one texture to another makes a triangle
    //  shape … remove that in all the map": a facet's own up is a triangle's — green triangles cut into every grey face)
  }

  float rough = mix(0.92, 0.62, g.rock);
  rough = mix(rough, 0.45, g.snow);
  // MUD (the marsh, the tracks' mud holes, the slow banks — mud.bin): dark wet earth in soft painted patches, glossy,
  // dragged into streaks; the thickest of it holds standing water (the terrain, with the rain's puddles)
  vec2 mudB = trailT.ba;
  float mud = mudB.r;
  // (WILDFLOWERS are the grass's own — Grass.ts, a blade's top in bloom — and NOT painted on the ground: 2026-12-04, the
  //  user: "we have flowers in our game, and we use colour in the ground to show that — remove that". The field's
  //  speckle of the drift's colour beyond the blades is gone; s.flower stays 0 — the ground cache's slot unused.)
  s.flower = 0.0;
  float mudA = 0.0, mudPool = 0.0;
  // (GREYWATER MARSH's wet clay all over — marshMud by its outline, the roads too: brown, darker and glossier in its wet
  //  hollows, grass in patches; the pools' banks and beds over it, below)
  if (!box) { float mm = marshMud(xz, marshK(xz));
    if (mm > 0.0) { vec4 mc = texture(uNoise, xz * 0.21 + vec2(0.53, 0.07));
      // (ONE COLOUR — the user: "no 2 color needed there" — a faint grain only; no dark patches, no pools in its hollows)
      vec3 CLAYW = vec3(0.13, 0.08, 0.058) * (0.94 + 0.12 * mc.r);
      // (its TEXTURE — the user's picture, 2026-12-17: the clay churned into WAVY RAISED RIDGES ~1.1 m apart, each a pale
      //  lit edge and a thin shadow behind it — embossed, not drawn: "remove this black lines". Worked out from the
      //  ridges' own profile, no normal and no extra read — the same on a phone as on a PC; bent by two noises (never
      //  straight, never repeating), broken into lengths, faded where a ridge is under a pixel)
      float wt = dot(xz, vec2(0.6, 0.8)) * 0.9 + (texture(uNoise, xz * 0.043 + vec2(0.11, 0.37)).r - 0.5) * 14.0 + (mc.g - 0.5) * 2.6;
      float rd = fract(wt); rd = rd > 0.5 ? rd - 1.0 : rd;
      float rk = (1.0 - smoothstep(0.035, 0.13, abs(rd))) * smoothstep(0.22, 0.4, mc.b) * (1.0 - smoothstep(0.18, 0.45, fwidth(wt)));
      float rs = clamp(-rd / 0.05, -1.0, 1.0);
      CLAYW *= 1.0 + rk * (0.45 * max(rs, 0.0) - 0.2 * max(-rs, 0.0));
      col = mix(col, CLAYW, mm);
      rough = mix(rough, 0.5, mm); } }
  if (mud > 0.02) {
    // THE WETLANDS (2026-12-12 — docs/PLAN_wetland.md, the user's four pictures; the brown mud they took the place of):
    // channels and pools round grass islands (wetShape), a band of wet reddish CLAY round them; since 2026-12-13 the
    // pools DUG (mapPrep.carveWetlands) and REAL WATER in them (Water.ts addWetland — the ponds' own: its depth, the sky,
    // its foam line at the waterline): painted here only the clay and the dark SILT of the bed it lies over. Baked with
    // the ground (the cache): nothing a frame.
    vec4 wsh = wetShape(xz, mud, box ? 1.0 : 0.0);
    vec4 ch = texture(uNoise, xz * 0.47 + vec2(0.37, 0.11));        // (the clay's grain: ~2 m)
    float nearW = smoothstep(0.55, 0.95, wsh.y);                   // (darker, wetter clay toward the water)
    // (THE LAKES' SHORE — 2026-12-17, docs/PLAN_lakeland.md: the marsh's red clay gone for a band of GRAVEL and stone, the
    //  ground's rock grey warmed a touch, darker and wetter toward the water; its grain the same one read)
    // (OVER THE HILL'S MARSH — 2026-12-17, the user's video: the banks REDDISH-BROWN MUD, dark and wet at the water, never
    //  a pale sand; the grey gravel of that morning gone)
    vec3 CLAY = mix(vec3(0.125, 0.072, 0.052), vec3(0.07, 0.042, 0.033), nearW) * (0.86 + 0.28 * ch.r);
    CLAY *= 1.0 - 0.12 * smoothstep(0.6, 0.85, ch.g);              // (stones darker here and there)
    // (the pool's bed MURKY TEAL — the water's own colour from above: under the sheet it's hardly seen through the murk;
    //  past the sheet's reach — Water.ts WET_FAR, the far ground and the cache's outer rings — it IS the water)
    // (2026-12-13 — "what the hell is this blue sheets": one flat teal read as paint. Now the shallows a lighter green-olive
    //  silt, the heart a dark blue-teal — the water's depth seen through it near, and past the sheet's reach its look)
    // (2026-12-13 — the user: "remove the blue paint used for water, I never asked for a paint": NO WATER PAINTED — the
    //  bed is the earth it is, dark wet silt; the water over it is the sheet's alone, and where no sheet is, none shows)
    // (OVER THE HILL'S MARSH — 2026-12-17, the user's video: the ground round and under the pools DARK REDDISH-BROWN MUD,
    //  broken by patches of dark grass — where the dug bed stands over the water it showed as a pale tan sand)
    vec3 BED = mix(vec3(0.112, 0.068, 0.05), vec3(0.07, 0.044, 0.034), wsh.w) * (0.86 + 0.28 * ch.b);
    mudA = wsh.y;
    col = mix(col, CLAY, wsh.y * (1.0 - wsh.x));
    vec3 dryCol = col;
    col = mix(col, BED, wsh.x);
    // (the grass's dark patches into the mud, ~3–6 m — the video's banks: never one bare ring round a pool)
    { float gp = smoothstep(0.52, 0.64, ch.g * 0.55 + texture(uNoise, xz * 0.11 + vec2(0.23, 0.61)).r * 0.6 - 0.08 * nearW);
      col = mix(col, dryCol * vec3(0.62, 0.74, 0.62), gp * wsh.y * 0.85); }
    // (the pictures' WHITE LINE along the water's edge — baked: the far wetlands keep it where the sheet's own foam is gone)
    // (thin and BROKEN — theirs: a white thread along the edge with gaps, never a ring round every pool)
    col = mix(col, vec3(0.6, 0.66, 0.66) * (0.9 + 0.2 * ch.r), wsh.z * 0.6 * smoothstep(0.42, 0.62, ch.g) * (1.0 - g.rock));
    rough = mix(rough, mix(0.6, 0.35, wsh.x), wsh.y);
    s.flower *= 1.0 - mudA;
    // (no mirror painted on it now: the water over it is real — s.bog stays 0, the puddles' pass not taken for it)
  }
  // THE SEA'S SHORE (2026-12-17 — lakeland.ts: its level ${SEA_LEVEL} m, the outland's east past x ${SEA_BOX[0]}): SAND and
  // SHINGLE from under the waterline to ~2 m over it, wet and darker at the water, pebbles here and there; the land's own
  // rock keeps its grey. Baked with the ground (the cache): nothing a frame.
  if (!box && xz.x > ${SEA_BOX[0]}.0 && h < ${(SEA_LEVEL + 2.4).toFixed(1)}) {
    vec4 sc = texture(uNoise, xz * 0.31 + vec2(0.71, 0.23));
    float sk = 1.0 - smoothstep(${(SEA_LEVEL + 1).toFixed(1)}, ${(SEA_LEVEL + 2.4).toFixed(1)}, h + (sc.b - 0.5) * 0.6);
    vec3 SAND = mix(vec3(0.43, 0.39, 0.31), vec3(0.27, 0.245, 0.2), smoothstep(${(SEA_LEVEL + 0.7).toFixed(1)}, ${(SEA_LEVEL - 0.2).toFixed(1)}, h)) * (0.9 + 0.2 * sc.r);
    SAND *= 1.0 - 0.2 * smoothstep(0.62, 0.8, sc.g);   // (pebbles)
    col = mix(col, SAND, sk * (1.0 - 0.7 * g.rock));
    rough = mix(rough, 0.7, sk);
  }
  // (round 5's standing pools and wet gloss in the wheel lines are GONE — 2026-11-13, the user: "remove water on the
  //  road". The damp stretches went too — 2026-12-21, no wheel lines; the mires' mud keeps its own pools.)
  s.col = col;
  s.rock = g.rock;
  s.rough = rough;
  s.aoB = mix(1.0, 0.7, g.forest) * mix(1.0, 0.85, g.bed);
  // under the grass the ground lies in the blades' shade (the terrain fades it toward the grass's edge)
  s.under = grassy0(m, g.rock, g.forest) * (1.0 - smoothstep(0.02, 0.1, g.scree)) * (1.0 - g.trail);
  // the fields' sheen's share: open grass (a low back-lit sun glows on it)
  s.grassy = (1.0 - g.rock) * (1.0 - g.forest) * (1.0 - g.snow) * (1.0 - g.bed);
  s.trail = g.trail;
  // (the bare earth that isn't a way — a worn path, a yard: the rain's pools lie there, never on a track or a road)
  float trodE = 0.0;
#if defined(GC_BAKE) && defined(OTH_LOOK)
  // (the trodden ground — trodAt: a path worn to the earth down its ragged middle, a court worn in patches; the look's
  //  own track earth, a little paler and drier — no grass's shade or sheen on it)
  if (!box) {
    vec2 tk = trodAt(xz);
    if (tk.x + tk.y > 0.0) {
      float pth = smoothstep(0.3, 0.62, tk.x + (p.grain.r - 0.5) * 0.3 + (p.fine.b - 0.5) * 0.25);
      float yard = tk.y * smoothstep(0.52, 0.7, p.fine.g * 0.6 + p.mid.r * 0.45 + (p.grain.b - 0.5) * 0.25);
      float e = max(pth, yard * 0.85) * (1.0 - g.rock) * (1.0 - g.bed) * (1.0 - g.snow) * (1.0 - g.trail);
      vec3 earth = TRAIL_LOOK * vec3(1.12, 1.06, 0.95) * (0.9 + 0.22 * p.fine.g + 0.14 * p.grain.g);
      s.col = mix(s.col, earth, e);
      s.under *= 1.0 - e; s.grassy *= 1.0 - e; s.flower *= 1.0 - e;
#ifdef OTH_DIRT
      s.trail = max(s.trail, e); // (the worn earth is DIRT: the soil's relief, the rain's pools — dirtRelief.ts)
      trodE = e;
#endif
    }
  }
#endif
  // the puddles' inputs: the bog (thick mud: water at any weather) and the ruts' pools' noise (filled by the rain)
  s.bog = mudPool;   // (the wetlands' water — any weather)
  // (2026-12-12 — the user: "when rain, the road gets the dirt texture; only dirt places need it": the rain's pools, their
  //  damp rims and rings on the dirt places — the worn paths, the yards; a track or a road only darkens)
  // (2026-12-20 — the user's pictures: a grey oval in a road, blue-grey shards and dark rims along a road's edge on a gold
  //  hill: pools on ROCK — since 2026-12-18 a road's rock pockets are bare rock, so its pools came in the road. None on
  //  rock now, in a road or out of one)
  s.pudN = pud && trodE > 0.2 ? texture(uNoise, xz * 0.085).g + texture(uNoise, xz * 0.31).r * 0.16 : 0.0;
  s.dots = g.dots;
  s.shape = 0.0;
  return s;
}
`

/**
 * The CACHE's read side (GroundCache.ts): the surface from the baked levels round the camera — the level by the pixel's
 * footprint (a texel ≈ a pixel) or, farther than the finer levels reach, by the distance; two levels blended; past
 * the coarsest, the FAR level (the whole world). uGC = (texels a level's side N, the finest texel (m), 1 / the atlas's
 * side, the far level's texel (m)).
 */
export const GC_READ_GLSL = /* glsl */ `
#ifdef GC_ON
uniform sampler2D uGC0;
uniform sampler2D uGC1;
uniform sampler2D uGC2;
uniform sampler2D uGC3;
uniform vec4 uGC;
// the level for a pixel at xz with footprint foot, as L + w (w: the blend toward L + 1): L the level whose texel
// matches the pixel — or, nearer the edge of the finer levels' reach, the FINEST whose window holds xz (centred on the
// camera within 16 texels, 2 more for the filter), blended into the next over the last quarter of its reach (a
// hillside facing the camera across a valley is reach-bound: the texel no coarser than it must be)
float gcLevel(vec2 xz, float foot) {
  vec2 d = abs(xz - uLodPos.xz);
  float r = max(max(d.x, d.y), 1e-3) / ((uGC.x * 0.5 - 20.0) * uGC.y); // (the distance in level-0 reaches)
  float lf = max(log2(foot * GC_BIAS / uGC.y), 0.0);
  float L = max(floor(lf), ceil(log2(r)));
  float w = max(floor(lf) >= L ? fract(lf) : 0.0, smoothstep(0.75, 1.0, r * exp2(-L)));
  return L + min(w, 0.999);
}
// level L (GC_LEVELS: the far one) at xz — its tile in the 3 × 3 atlas, the texel wrapped into its window
void gcTap(vec2 xz, float L, out vec4 a, out vec4 b, out vec4 c, out vec4 d) {
  float t = L >= GC_LEVELS ? uGC.w : uGC.y * exp2(L), S = uGC.x + 4.0;
  vec2 cf = mod(xz / t - 0.5, uGC.x);
  vec2 uv = (vec2(mod(L, 3.0), floor(L / 3.0)) * S + 2.5 + cf) * uGC.z;
  a = textureLod(uGC0, uv, 0.0); b = textureLod(uGC1, uv, 0.0); c = textureLod(uGC2, uv, 0.0); d = textureLod(uGC3, uv, 0.0);
}
Surf gcSurface(vec2 xz, float Lf) {
  float L = min(floor(Lf), GC_LEVELS), w = L >= GC_LEVELS ? 0.0 : Lf - L;
  vec4 a, b, c, d;
  gcTap(xz, L, a, b, c, d);
#ifdef GC_NOBLEND
  if (w > 0.5) {
#else
  if (w > 0.004) {
#endif
    vec4 a2, b2, c2, d2;
    gcTap(xz, L + 1.0, a2, b2, c2, d2);
    a = mix(a, a2, w); b = mix(b, b2, w); c = mix(c, c2, w); d = mix(d, d2, w);
  }
  Surf s;
  s.col = a.rgb * a.rgb; s.rock = a.a;
  s.rough = b.r; s.aoB = b.g; s.grassy = b.b; s.under = b.a;
  s.shape = (c.r - 0.5) * 4.0; s.trail = c.g; s.bog = c.b; s.pudN = c.a * 1.2;
  s.dots = d.b; s.flower = d.a * 0.3;
  s.relief = d.r; s.rip = vec2(0.0); // (the relief's strength — drawn live: GroundCache's bake)
  return s;
}
#endif
`

/**
 * THE PAVING (2026-11-08, the user: "places like houses, broken houses — no grass there: change the terrain's shader
 * there; on mobile just a texture, on PC something like [weathered flagstones]; the colour from the terrain's"; "don't
 * change it so sudden — I need the transition"). Where a place cleared its ground (Landmarks PAVED: its floors and
 * yards, MapData.trailTex G — 1 up to 0.6 m past the cleared box, 0 at 4 m) the ground is laid with the flagstones of
 * `paveTex.ts`, drawn live over the surface (cached or not), never baked:
 *  - THE EDGE, gradual: the stamped cover pushed in and out by the paint noise (blobs ~6 m, a finer fringe — no line,
 *    no box), and as it falls the stones DROP OUT one by one (a stone is laid while the cover is over its id), the
 *    ones left SINK (the dirt creeps over their rims, each shows smaller) and the joints' dark dirt fades to the
 *    ground's own colour — paving, then broken paving, then a few stones in the dirt, then the field (the grass comes
 *    back over the last of it, shorter: Landmarks' footprint);
 *  - THE COLOUR from the ground under it: a stone grey with a third of the ground's hue (gold field → warm sandstone
 *    grey, green → cool green-grey), each stone its own tone; the joints the ground's colour darkened (gold → amber
 *    grit, green → moss);
 *  - PHONES / weak GPUs (no OTH_PAVE_HI): the texture alone — one fetch (+ one for the edge's noise), its height, its
 *    baked normal, its id; PCs (OTH_PAVE_HI) add the joints warped off the ruler, the ground's grime and dust in patches
 *    on the stones, the moss creeping over their rims, fine pitting, the stone's lower roughness.
 * k = the stone's share (0 … 1), returned: the grass's shade, its sheen, the rock relief and the shrub dots kept off.
 */
const PAVE_GLSL = /* glsl */ `
#ifdef OTH_PAVE
${PAVE_FRAME_GLSL}
float paveAt(vec2 xz, float mk, float foot, vec4 F, inout vec3 col, inout vec3 N, inout float rough) {
  vec4 nb = texture(uNoise, xz * (1.0 / 6.1) + vec2(0.13, 0.71));
  float cover = clamp(mk * 1.3 - 0.14 + (nb.r - 0.5) * 0.6 + (nb.b - 0.5) * 0.25, 0.0, 1.0);
  if (cover < 0.005) return 0.0;
  // laid square to its place (the nearer of the two): its own frame, from its centre
  vec2 uv = paveUv(xz, F);
#ifdef OTH_PAVE_HI
  vec4 nw = texture(uNoise, xz * (1.0 / 2.3) + vec2(0.57, 0.29));
  uv += (nw.rg - 0.5) * (0.1 / PAVE_TILE); // (the joints off the ruler: ±5 cm)
#endif
  vec4 t = texture(uPave, uv);
  float h = t.r, id = t.a;
  // (far off a texel averages several stones: no single stone to drop or sink — the cover alone)
  float farK = smoothstep(0.05, 0.2, foot);
  float laid = mix(smoothstep(-0.04, 0.04, cover - id), cover, farK);
  float sink = (1.0 - cover) * 0.5 * (1.0 - farK);
  float k = laid * smoothstep(sink + 0.03, sink + 0.14, h);
  // the colour from the ground's: its hue (over a quarter of it) in a stone grey, each stone its own tone
  float lum = max(dot(col, vec3(0.3, 0.55, 0.15)), 1e-4);
  vec3 tint = clamp(col / lum, vec3(0.0), vec3(3.0));
  float tone = fract(id * 37.7);
  vec3 stone = vec3(0.128, 0.128, 0.13) * mix(vec3(1.0), tint, 0.28) * (0.76 + 0.42 * tone);
  stone *= mix(0.78, 1.0, smoothstep(0.25, 0.7, h)); // (the worn rims a little darker)
  // the joints: the ground's colour, dulled and darkened into grit (its own colour again toward the paving's edge)
  vec3 joint = mix(col, mix(col, vec3(lum), 0.35) * 0.4 + vec3(0.008, 0.006, 0.004), cover);
#ifdef OTH_PAVE_HI
  float nearK = 1.0 - smoothstep(0.02, 0.09, foot);
  // the ground's grime and dust in patches, the moss / straw creeping over the rims, fine pitting
  stone = mix(stone, col * 0.85, smoothstep(0.55, 0.85, nb.g) * 0.3);
  stone = mix(stone, joint, (1.0 - smoothstep(0.25, 0.5, h)) * smoothstep(0.4, 0.7, nw.b) * 0.6);
  stone *= mix(1.0, 0.9 + 0.2 * texture(uNoise, xz * (1.0 / 0.37) + vec2(0.31, 0.83)).r, nearK);
  rough = mix(rough, 0.68, k);
#endif
  col = mix(joint, stone, k);
  // the stones' bevels and tilts in the light (the texture's normal: none far off, none where the dirt covers a rim)
  vec2 nt = (t.gb - 0.5) * 2.0;
  nt = vec2(nt.x * F.z + nt.y * F.w, -nt.x * F.w + nt.y * F.z); // (back from its place's frame)
  N = normalize(N + vec3(nt.x, 0.0, nt.y) * laid * (1.0 - farK) * smoothstep(sink, sink + 0.1, h));
  return k;
}
#endif
`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${ROCK_RELIEF_GLSL}
${DIRT_RELIEF_GLSL}
${PAINT_GLSL}
uniform vec4 uInGrid;
uniform vec4 uFarGrid;
uniform float uBoxHalf;
uniform float uWater;
${SURF_GLSL}
${GC_READ_GLSL}
${SHADOW_GLSL}
${SHAPE_GLSL}
${PAVE_GLSL}
in vec3 vWorld;
in vec4 vLedgeN;

uniform float uGrassR;
uniform float uBushR;
uniform float uSnowFill; // (the snowland's roads filling in with fresh snow, 0 … 1 — Atmosphere.blendSnow)
uniform vec4 uShore0; // (the wet bank: the four still waters nearest the camera — x, z, reach, level)
uniform vec4 uShore1;
uniform vec4 uShore2;
uniform vec4 uShore3;

void main() {
#ifdef TC_FLAT
  gl_FragColor = vec4(applyAtmos(vec3(0.12, 0.13, 0.06), vWorld), 1.0);
#else
  vec2 xz = vWorld.xz;
  bool box = inTheBox(xz);
#if defined(TC_NONORM)
  vec3 Ns = vec3(0.0, 1.0, 0.0);
#else
  vec3 Ns = groundNormal(xz, box);
#endif
  vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld);
#if defined(OTH_OCROP) && !defined(TC_NONORM)
  // (THE LEDGES — ocrop.ts: their benches are in the drawn heights, not the 8 m grid's normals — their own normal, the vertex's, VERT)
  if (!box && vLedgeN.w > 0.0) {
    float lr, lb, ls, cy, lw = ledgeW(xz, lr, lb, ls), cw = ledgeCut(xz, 1e4, cy);
    vec3 nl = normalize(vLedgeN.xyz);
    // (THE WAY'S OWN SURFACE LIT AT THE PIXEL — 2026-12-17, the user: "remove the pattern": on its road, its lip and the
    //  lip's rise the drawn height IS the way's (cw 1), so its normal is read from the way's atlas round the pixel, a metre
    //  each side — not the mesh's corners, which made a narrow 2 m lip a row of lit and dark teeth; its banks, half the
    //  land's, as before)
    if (cw > 0.9) {
      float yx0, yx1, yz0, yz1;
      float c1 = min(min(ledgeCut(xz - vec2(1.0, 0.0), 1e4, yx0), ledgeCut(xz + vec2(1.0, 0.0), 1e4, yx1)), min(ledgeCut(xz - vec2(0.0, 1.0), 1e4, yz0), ledgeCut(xz + vec2(0.0, 1.0), 1e4, yz1)));
      if (c1 > 0.9) nl = normalize(mix(nl, normalize(vec3(yx0 - yx1, 2.0, yz0 - yz1)), smoothstep(0.9, 0.99, min(cw, c1))));
    }
    // (faded across a triangle toward a vertex without one — 2026-12-17, the user's picture: "patches": one vertex's bank
    //  normal held over a whole coarse triangle, out on the grass, a dark wedge under every lane)
    Ns = normalize(mix(Ns, nl, max(lw * lr, cw) * smoothstep(0.0, 1.0, vLedgeN.w)));
  }
#endif
  float dcam = length(vWorld.xz - uLodPos.xz);
  bool farG = dcam > 2000.0;
  // the pixel's footprint on the ground (m): the paint's small marks fade before they'd shimmer
  float foot = max(length(fwidth(xz)), 0.001);
  float steep = 1.0 - Ns.y;
  float farDots = farG ? 0.0 : smoothstep(uBushR * 0.7, uBushR, dcam);
  float beyond = smoothstep(uGrassR * 0.55, uGrassR * 0.9, dcam);
  // THE GROUND CACHE (GroundCache.ts, docs/PERF.md): the surface baked round the camera, read in 4–8 fetches instead of
  // painting it again on every pixel every frame — not on the steep walls (a top-down texel stretches down a wall: the
  // live paint there), nor past the cache's reach (the far ground's cheap live paint)
  // (the STEEP walls within its reach are painted live: a top-down texel stretches down a wall — its beds smeared, its
  //  creases lost; past the reach, the far level holds them too: there a texel is under a pixel's worth of haze)
  Surf s;
  bool cached = false;
#ifdef TC_NOSURF
  s.col = vec3(0.12, 0.13, 0.06); s.rock = 0.0; s.rough = 0.9; s.aoB = 1.0; s.grassy = 1.0; s.under = 0.5; s.relief = 0.0; s.trail = 0.0; s.bog = 0.0; s.pudN = 0.0; s.dots = 0.0; s.flower = 0.0; s.rip = vec2(0.0); s.shape = 0.0;
#else
#ifdef GC_ON
  float Lf = farG ? GC_LEVELS : gcLevel(xz, foot);
  if (steep < GC_STEEP || Lf >= GC_LEVELS) {
    s = gcSurface(xz, Lf); cached = true; s.dots *= farDots; s.flower *= beyond;
    // (the small shapes' light — the hollows darkened, up to a fifth — is the CACHE's: a wall painted live has none.
    //  At a bank's foot, a hollow, the cached ground stood a shade darker than the live face over it, the seam along
    //  the steepness cut-off wandering over the slope in scallops — 2026-11-13, the user: "almost all the places we can
    //  see this 2 color … and the mmm pattern". Faded out toward the cut-off: the two paints meet as one)
    s.shape *= 1.0 - smoothstep(GC_STEEP - 0.17, GC_STEEP - 0.02, steep);
  }
  else
#endif
  {
    vec3 Nf = normalize(cross(dpx, dpy));
    s = surfaceAt(xz, vWorld.y, Ns, abs(Nf.y), foot, farG, box, farDots, beyond, uWet > 0.05);
  }
#endif
#ifdef TC_SURFONLY
  gl_FragColor = vec4(applyAtmos(s.col * (0.4 + 0.6 * max(Ns.y, 0.0)), vWorld), 1.0);
#else
  vec3 col = s.col;
  vec3 N = Ns;
#ifdef OTH_PAVE
  // THE PAVING (PAVE_GLSL): the places' flagstones, live over the ground — where the paving's mask reaches
  // (only within a near paved place's reach — an ALU test first, no texture read elsewhere)
  vec4 PF;
#ifdef TC_NOPAVE
  if (false) {
#else
  if (box && paveFrame(xz, PF)) {
#endif
    float pmk = texture(uTrail, gridUv(uInGrid, xz)).g;
    if (pmk > 0.004) {
      float pk = paveAt(xz, pmk, foot, PF, col, N, s.rough);
      s.dots *= 1.0 - pk; s.flower *= 1.0 - pk; s.under *= 1.0 - pk; s.grassy *= 1.0 - pk;
#ifdef OTH_LOOK
      s.relief = mix(s.relief, 0.7, pk); // (the look: the flagstones chiselled — the relief on them too)
#else
      s.relief *= 1.0 - pk;
#endif
    }
  }
#endif
  // THE WET BANK (2026-11-08, the user: "the sides of the water — properly shaded, real good"): round a lake or a pond
  // (the four nearest — uShore: x, z, reach, level) the ground from its waterline to ~30 cm above it darkened and a
  // little glossy, its top edge ragged — the bed under the water as wet (the water's own sheet can't draw it: the bank
  // stands over its plane)
#ifdef TC_NOBANK
  if (false) {
#else
  if (box) {
#endif
    vec4 S0 = uShore0, S1 = uShore1, S2 = uShore2, S3 = uShore3;
    float lv = -1e6;
    if (dot(xz - S0.xy, xz - S0.xy) < S0.z * S0.z) lv = S0.w;
    else if (dot(xz - S1.xy, xz - S1.xy) < S1.z * S1.z) lv = S1.w;
    else if (dot(xz - S2.xy, xz - S2.xy) < S2.z * S2.z) lv = S2.w;
    else if (dot(xz - S3.xy, xz - S3.xy) < S3.z * S3.z) lv = S3.w;
    float up = vWorld.y - lv;
    if (up < 0.5) {
      // (the ragged edge's noise read only where it can change anything — 2026-11-16, docs/PERF.md: the edge lies
      //  between 0.1 and 0.44 m up, so at up ≤ 0.1 — the whole bed under the water, and the first 10 cm of bank — the
      //  smoothstep is 0 whatever the noise says and wet is exactly 1. It was read on every pixel of a lake's floor.)
      float wet = 1.0;
      if (up > 0.1) {
        float rag = texture(uNoise, xz * (1.0 / 3.3)).g;
        wet = 1.0 - smoothstep(0.1 + 0.12 * rag, 0.3 + 0.14 * rag, up);
      }
      // (no darkened band — 2026-12-17: the water's side the one plain grey, "no texture")
      s.rough = mix(s.rough, 0.5, wet * 0.7);
      s.grassy *= 1.0 - wet;
    }
  }
  // THE WATER'S SIDE (2026-12-17 — the user: the water's side #929087, then "the smooth transition from green to the
  // water's side starts 1–2 metres out, no need for that much — just 20 cm"): grey from the waterline to ~30 cm over the
  // water (its top ragged, ±8 cm by a slow noise), and from the grass into it over ~20 cm ACROSS THE GROUND whatever the
  // slope (horizontal metres = height ÷ the facet's tan) — by the ground's own height, never a mask's band with straight,
  // triangular edges; under the water darker with depth. The valley's still waters (uShore), the outland's lakes (lakeDepth)
  {
    float lvl = -1e6;
    if (box) {
      if (dot(xz - uShore0.xy, xz - uShore0.xy) < uShore0.z * uShore0.z) lvl = uShore0.w;
      else if (dot(xz - uShore1.xy, xz - uShore1.xy) < uShore1.z * uShore1.z) lvl = uShore1.w;
      else if (dot(xz - uShore2.xy, xz - uShore2.xy) < uShore2.z * uShore2.z) lvl = uShore2.w;
      else if (dot(xz - uShore3.xy, xz - uShore3.xy) < uShore3.z * uShore3.z) lvl = uShore3.w;
    } else {
      float lw = lakeDepth(xz, vWorld.y);
      if (lw > -8.9) lvl = vWorld.y + lw;
    }
    float up = vWorld.y - lvl;
    if (up < 0.6 && up > -6.0) {
      vec3 nf = normalize(cross(dpx, dpy));
      float ny = max(abs(nf.y), 0.05), tn = max(sqrt(max(1.0 - ny * ny, 0.0)) / ny, 0.002);
      float rag = texture(uNoise, xz * (1.0 / 2.7)).g, top = 0.22 + 0.16 * rag;
      float band = 1.0 - smoothstep(-0.1, 0.1, (up - top) / tn);
      col = mix(col, BED, band);   // (plain — "the new colour, no texture", under the water too)
      s.grassy *= 1.0 - band;
    }
  }
  col = mix(col, SHRUB, s.dots);
#ifdef OTH_TUFTS
  // THE FIELD SEEN FROM ABOVE (2026-12-10 — the user, a frame of another game's land from the air: "from the top the
  // terrain looks filled with grass and things, ours a random green colour"): past the blades' reach, on the grassy
  // ground — CLUMPS at three sizes, each shown while it is bigger than a pixel or two and gone (its mean, 1) as it
  // shrinks, so from any height something at the pixel's own scale: TUFTS ~0.5 m round (near the grass's edge), CLUMPS
  // ~1.5 m (from a hill, the plane low), TUSSOCK PATCHES ~4 m (the plane up high). Each a clump round one of the paint
  // texture's cell points (its A: the distance to the nearest of 16² random points a tile — no texture more: the
  // terrain's shader holds the 16 a stage WebGPU allows): dark at its foot, light at its rim, its SHADOW cast on the
  // ground away from the sun (the same read a little toward it); here and there a seed head or a yellow flower. The
  // mean held at the ground's own colour: the far ground as it was. Live (the cache's texels are coarser than them)
  {
    // (past the blades by the true distance — from above, none are drawn under the camera)
    float tk = s.grassy * smoothstep(uGrassR * 0.55, uGrassR * 0.9, length(vWorld - uLodPos)) * (1.0 - s.rock) * (1.0 - s.trail);
    if (tk > 0.01 && foot < 2.2) {
      vec2 sd = normalize(uSunDir.xz + vec2(1e-4)) * (1.0 - smoothstep(0.35, 0.95, uSunDir.y)) * 0.6;
      float tone = 1.0;
      // (one scale: cell C m, the clump's radius r, its strength k)
      #define OTH_CLUMP(C, R, K, O) { \
        float d = texture(uNoise, (xz + O) * (1.0 / (C * 16.0))).a * C; \
        float ds = texture(uNoise, (xz + O + sd * R) * (1.0 / (C * 16.0))).a * C; \
        float inT = 1.0 - smoothstep(R * 0.8, R * 1.15, d); \
        float t = mix(0.94, 0.8 + 0.36 * smoothstep(0.0, R, d), inT); \
        t *= 1.0 - 0.22 * (1.0 - smoothstep(R * 0.8, R * 1.15, ds)) * (1.0 - inT); \
        tone *= mix(1.0, t, K); }
      float k1 = 1.0 - smoothstep(0.08, 0.3, foot), k2 = 1.0 - smoothstep(0.3, 0.9, foot), k3 = smoothstep(0.15, 0.4, foot) * (1.0 - smoothstep(0.9, 2.2, foot));
      if (k1 > 0.0) OTH_CLUMP(0.8, 0.27, k1, vec2(0.0))
      if (k2 > 0.0) OTH_CLUMP(2.4, 0.75, k2 * 0.85, vec2(3.7, 1.9))
      if (k3 > 0.0) OTH_CLUMP(5.6, 1.7, k3 * 0.7, vec2(-11.3, 6.1))
      #undef OTH_CLUMP
      // (renormalised: a clump's mean over its cell ~1.02 … the ground's colour unchanged on average)
      col *= mix(1.0, tone * 0.985, tk);
      // (a seed head pale, a flower yellow — fewer and duller on the dry gold; only while they show)
      if (k1 > 0.0) {
        float gold = smoothstep(1.1, 0.75, col.g / max(col.r, 1e-3));
        float fl = dotsAt(xz + 7.3, 1.9, 0.1, 0.075, 0.03);
        vec3 fc = mix(vec3(0.62, 0.6, 0.5), vec3(0.75, 0.6, 0.12), step(0.5, fract((xz.x + xz.y) * 0.37))) * mix(1.0, 0.75, gold);
        col = mix(col, fc, fl * tk * k1 * mix(0.85, 0.4, gold));
      }
    }
  }
#endif
  // THE SNOWLAND'S ROADS FILLING IN (uSnowFill — Atmosphere.blendSnow; docs/PLAN_snowland.md §4, Over the Hill's "as snow
  // accumulates, trails may become harder to follow"): after a while of hard snow, fresh snow over the packed tracks —
  // in drifts across them first (the paint's noise), never wholly (a road still reads as a fainter, smoother band); the
  // GPS knows them as before. LIVE, after the cached paint (the cache can't follow it); only road pixels, only while it's
  // filling, only in the core's INNER BOX (SL_IN: two thirds of it, the cover whole there — faded over its last 150 m; the
  // outline walked per road pixel in the fringe cost LOW ~0.1 ms) — elsewhere one uniform test
  float freshK = 0.0;
  if (uSnowFill > 0.001 && s.trail > 0.02) {
    float ib = min(min(xz.x - SL_IN.x, SL_IN.z - xz.x), min(xz.y - SL_IN.y, SL_IN.w - xz.y));
    if (ib > 0.0 && SNOWLAND_ON_F > 0.5) {
      float fn = texture(uNoise, xz * 0.031 + 0.17).g;
      freshK = s.trail * smoothstep(0.0, 150.0, ib) * smoothstep(fn * 0.55, fn * 0.55 + 0.45, uSnowFill) * 0.34;   // (0.82 hid the road whole: the packed grey is already pale under the exposure)
      col = mix(col, vec3(0.5, 0.535, 0.6) * (0.95 + 0.06 * fn), freshK);
    }
  }
  float cav = 1.0;
  // THE ROCK'S RELIEF, LIVE on every rock pixel — cached ground or not, as before the ground cache (2026-11-06, the
  // user: "all should have the same … the same as 2 days before"; GroundCache's bake says why)
#if defined(OTH_ROCK_RELIEF) && !defined(TC_RELIEF) && !defined(OTH_ROCK_SMOOTH)
  N = rockRelief(vWorld, N, s.relief, dpx, dpy, cav);
#endif
#if defined(OTH_ROCK_SMOOTH) && !defined(TC_RELIEF)
  if (s.relief > 0.05) N = normalize(mix(N, rockGrain(vWorld, N, length(uCamPos - vWorld)), s.relief));
#endif
#if defined(OTH_ROCK_RELIEF) && defined(OTH_DIRT) && !defined(TC_RELIEF)
  // THE DIRT'S RELIEF (dirtRelief.ts): the bare earth's clods, stones and cracks in the light — the tracks, the roads,
  // the Wardens' worn paths and yards
  {
    float dirtK = s.trail * (1.0 - s.rock) * (1.0 - freshK);   // (under fresh snow: no clods, no stones)
    // (not in the marsh: its roads are its clay, its ridges painted (above); the soil's stones read as dry ground)
    { float mk0 = marshK(vWorld.xz); if (mk0 > 0.0) dirtK *= 1.0 - smoothstep(0.02, 0.3, marshMud(vWorld.xz, mk0)); }
    if (dirtK > 0.02) { float dcav; N = dirtRelief(vWorld, N, dirtK, dpx, dpy, dcav); cav *= dcav; }
  }
#endif
#ifdef TC_RDBG
  // (?tcut=rdbg: R the relief's strength, G how much survives the pixel's size, B cached)
  gl_FragColor = vec4(s.relief, reliefShow(max(length(dpx), length(dpy))), cached ? 1.0 : 0.0, 1.0); return;
#endif

  float wrap = mix(0.62, 0.45, s.rock); // (rock's light softer at its edge too)
  float ao = s.aoB * cav;
  vec3 V = normalize(uCamPos - vWorld);
  // (the 4 m shadow bake on a near-vertical face: a stripe at every texel row. A steep face reads its shade a few
  //  metres out in front of it instead — the open ground there, in the wall's shadow or not; its facing does the rest)
  float wallK = smoothstep(0.3, 0.6, steep);
  vec2 outward = Ns.xz / max(length(Ns.xz), 1e-3);
#ifdef TC_SUN
  float sun = 1.0;
#else
  float sun = sunVisibility(xz + outward * 6.0 * wallK);
#endif
  // under the grass the ground lies in the blades' shade (it shows between them); the shade lifts toward the
  // grass's edge, where the ground alone must look like the field from afar
  float under = s.under * (1.0 - smoothstep(uGrassR * 0.3, uGrassR * 0.95, length(vWorld - uLodPos)));
  vec3 lit = col * (1.0 - 0.14 * under);
#if defined(OTH_ROCK_SMOOTH) && !defined(TC_RELIEF)
  lit *= mix(1.0, gRockFleck, s.relief); // (the near rock's stipple, rockRelief.ts)
#endif
#ifdef OTH_DIRT
  // THE WET EARTH (dirtRelief.ts): darker and glossier in its hollows than on its crests — where the soil's shape shows
  // (no even sheet of gloss: farther off the rain's darkening alone, Atmosphere's shade)
  // (the stones bedded in the earth: a paler, greyer stone — the earth's own tone, a step lighter, as the paint's pebbles)
  // (only where the soil's relief was read: elsewhere — most of the land — nothing to do; a few ALU a pixel over the
  //  whole screen measured +0.02 ms)
  if (gDirtF > 0.0) {
    lit = mix(lit, vec3(dot(lit, vec3(0.3, 0.4, 0.3))) * vec3(1.4, 1.38, 1.33), smoothstep(0.0, 0.5, gDirtS) * 0.85);
    // (on a way — no pools there, s.pudN 0 — the hollows only a little darker: a wet road, not a muddy one)
    float wetHollow = uWet * gDirtF * smoothstep(0.8, 0.35, gDirtH) * (s.pudN > 0.0 ? 1.0 : 0.35);
    lit *= 1.0 - 0.2 * wetHollow;
    s.rough = mix(s.rough, 0.42, wetHollow);
  }
#endif
#ifdef OTH_SHAPE
  // the small shapes' light: the hollows, and the bumps' slopes against the hill's (its normal ~30 m across)
#ifdef TC_NONB
  vec3 Nb = Ns;
#else
  vec3 Nb = box ? normalize(mix(unpackN(texture(uNIn, gridUv(uInGrid, xz), 4.0).rg), Ns, boxRimN(xz))) : Ns;
#endif
  lit *= shapeLight(s.shape, Ns, Nb, sun);
#endif
#ifdef TC_SHADE
  vec3 c = lit * (0.4 + 0.6 * max(dot(N, uSunDir), 0.0));
#else
  vec3 c = shade(lit, N, V, s.rough, 0.04, ao, sun, wrap);
#endif
  c += rockFillS(lit, N, sun) * s.rock * ao;
  c += headlight(lit, N, vWorld);
  // PUDDLES (the rain): pools in the tracks' ruts and dips, a still dark mirror of the sky, spreading as it gets wetter
  // (and on bare FLAT rock — 2026-11-07, the user: "just some water on the ground": where the rain lies and shows; the
  //  grass hides its own)
  float pudOn = max(s.trail, s.rock * smoothstep(0.955, 0.985, Ns.y));
  // (none on GREYWATER MARSH's clay — its roads too: dark pools read as black stains on it, the user 2026-12-17)
  { float mkP = marshK(xz); if (mkP > 0.0) pudOn *= 1.0 - smoothstep(0.02, 0.3, marshMud(xz, mkP)); }
#ifdef TC_PUD
  if (false) {   // (?tcut=pud — pudOn declared above it: in the other arm the cut did not compile, 2026-11-11)
#else
  // (no pools where none can lie — a way: s.pudN 0 — the branch not taken)
  if ((uWet > 0.05 && pudOn > 0.2 && s.pudN > 0.0) || s.bog > 0.0) {
#endif
#ifdef OTH_DIRT
    // (2026-12-09 — "rain on the ground is like a plane sheet": the water fills the HOLLOWS first — its edge ragged
    //  round the clods, the stones standing out of it (gDirtH, where the soil's relief was read; elsewhere a finer noise
    //  breaks the edge); shallow at its edge, the bed showing through; a damp, darker rim round it; rain rings on it)
    // (in the dry only a mire's mud pools come here — as before: deep, no rim, no rings)
    float pud = 0.0, pDeep = 1.0, ringLit = 0.0;
    vec3 Nw = vec3(0.0, 1.0, 0.0);
    if (uWet > 0.05) {
      float pn = s.pudN + (uWet - 1.0) * 0.35 - (gDirtH - 0.5) * 0.14 * gDirtF;
      if (foot < 0.1 && gDirtF < 0.5) pn += (texture(uNoise, xz * 1.7 + 0.3).r - 0.5) * 0.05 * (1.0 - gDirtF);
      pud = smoothstep(0.72, 0.745, pn) * pudOn;
      pDeep = max(smoothstep(0.745, 0.85, pn), s.bog);
      c *= 1.0 - 0.28 * smoothstep(0.62, 0.725, pn) * (1.0 - pud) * pudOn * uWet;   // (the damp rim)
      vec2 ring = rainRings(xz, uRain * step(0.01, pud) * (1.0 - smoothstep(0.008, 0.025, foot)));
      Nw = normalize(vec3(-ring.x, 1.0, -ring.y));
      ringLit = length(ring); // (a ring's crest catches the light: under a grey sky a tilted mirror shows the same grey)
    }
#else
    float pud = smoothstep(0.71, 0.76, s.pudN + (uWet - 1.0) * 0.35) * pudOn * step(0.05, uWet);
    float pDeep = 1.0;
    vec3 Nw = vec3(0.0, 1.0, 0.0);
    float ringLit = 0.0;
#endif
    pud = max(pud, s.bog * 0.85);
    float fr = 0.12 + 0.6 * pow(1.0 - max(V.y, 0.0), 4.0);
    // (dark muddy water: the bed shows through, the sky in it at a glance; the bed LIT — at night the water dark too)
    // (a MUD pool — s.bog — is TURBID: from above it's milky brown, paler than the wet mud round it, not a black
    //  hole; and it takes more of the sky at a glance than a film of rain does)
    // (2026-12-12: the WETLANDS' water — s.bog — CLEAR and shallow, teal over its pale bed as in the user's pictures)
    float tb = s.bog * 0.75;
    // (the sky in it worked out ONCE — 2026-12-13: three skyColor()s of one direction a water pixel, two blended away)
    vec3 skyR = skyColor(reflect(-V, Nw));
    vec3 mirror = mix(mix(c * 0.3, c * 0.14, pDeep), c * vec3(0.62, 1.02, 1.0), tb) + skyR * mix(fr * 0.55, 0.1 + 0.62 * pow(1.0 - max(V.y, 0.0), 3.0), tb) + headlight(vec3(0.5), vec3(0.0, 1.0, 0.0), vWorld) * 0.6;
#ifdef OTH_LOOK
    // (round 4 — the roads' audit: under the look's pale sky the mires' pools mirrored it near white and read as snow
    //  lying on the road: a mud pool takes less of the sky, and that sky browned by the silt in it)
    mirror = mix(mirror, mix(mix(c * 0.3, c * 0.14, pDeep), c * vec3(0.6, 0.98, 0.96), tb) + skyR * vec3(0.7, 0.82, 0.86) * mix(fr * 0.45, 0.06 + 0.3 * pow(1.0 - max(V.y, 0.0), 3.0), tb), s.bog);
#endif
    // (the WETLANDS' water — s.bog: clear, shallow, TEAL over its silt as in the user's pictures; the sky in it only
    //  at a glance, and tinted by the water)
    mirror = mix(mirror, c + skyR * vec3(0.6, 0.8, 0.8) * (0.03 + 0.35 * pow(1.0 - max(V.y, 0.0), 5.0)), s.bog);
    mirror += skyColor(vec3(0.0, 1.0, 0.0)) * ringLit * 0.55;
    c = mix(c, mirror, pud * 0.9);
  }
  // the fields' sheen: grass back-lit by a low sun glows warm
  float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  c += col * uSunColor * back * 0.11 * s.grassy * smoothstep(-0.1, 0.4, dot(N, uSunDir)) * sun;
#ifdef TC_ATMOS
  gl_FragColor = vec4(c, 1.0);
#else
  gl_FragColor = vec4(applyAtmos(c, vWorld), 1.0);
#endif
#endif
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** Keep the 4 nearest: `slot` (ids, −1 empty) and `dist` sorted near → far; `id` at `d` goes in its place (if nearer). */
function nearest4(slot: Int32Array, dist: Float64Array, id: number, d: number): void {
  if (d >= dist[3]) return
  let k = 3
  while (k > 0 && dist[k - 1] > d) { dist[k] = dist[k - 1]; slot[k] = slot[k - 1]; k-- }
  dist[k] = d; slot[k] = id
}
/** uWays: the ways baked (ways.ts wayAtlas — RG halves); uWayIx: a 64 m cell's tile and base (RG floats) — both read
 *  exact (texelFetch), bilinear by hand as MapData.height reads them. */
function waysTextures(): { at: GFX.DataTexture; ix: GFX.DataTexture } {
  const a = wayAtlasNow(), g = wayGridSize()
  const at = new GFX.DataTexture(a ? a.data : new Uint16Array(2), a ? a.aw : 1, a ? a.ah : 1, GFX.RGFormat, GFX.HalfFloatType)
  const ix = new GFX.DataTexture(a ? a.ix : new Float32Array([-1, 0]), a ? g.w : 1, a ? g.h : 1, GFX.RGFormat, GFX.FloatType)
  for (const t of [at, ix]) { t.minFilter = t.magFilter = GFX.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true }
  return { at, ix }
}
