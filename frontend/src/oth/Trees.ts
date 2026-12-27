import { grovesOf } from './Groves'
import { isleOf, isleTrees } from './isle'
import { roadPlacesBy, ROAD_PLACES_ON } from './narrows'
import { START_SPOTS } from './start'
import * as GFX from './gfx'
import { lodEye } from './LodEye'
import type { Horizon } from './Horizon'
import { ATMOS_GLSL, FRAG_OUT, LOOK, LOOK_REACH, type Atmosphere } from './Atmosphere'
import { SNOWCAP_GLSL, SNOWLAND_GLSL } from './snowland'
import { type MapData, ROCK_BARE } from './MapData'
import type { Tier } from './quality'
import { gameParams } from '../settings'
import { marshK } from './lakeland'
import { cellSeed, type Rocks } from './Rocks'
import { SHADOW_GLSL, type TerrainShadow } from './TerrainShadow'
import { createFrondTexture, createLeafTexture, FROND_GLSL, LEAF_GLSL } from './leafTexture'
import { PLANT_VALUE_GLSL } from './paint'
import { broadleafGeometry, CROWN, spruceGeometry } from './treeGeometry'

/**
 * THE FORESTS — Over-the-Hill woods, four trees in five a green spruce (the stylized conifer); the rest in small groves:
 * golden larch, white-trunked birches and red-orange aspens (the broadleaf, treeGeometry.ts), a few bare snags; lone
 * trees on the meadows. Placed once at load, deterministic, from
 * the map's forest mask (a jittered ~6.5 m grid), never on a track, in water, on rock or a boulder.
 *
 * Drawn in 5 instanced draws: per shape family a near LOD (`tier.treeNear`; conifer ~2 000 vertices, broadleaf ~1 150) and
 * a mid LOD (to `treeMid`), and for every species together
 * beyond, IMPOSTORS to `treeReach`: at load each species is rendered (its near LOD) from 12 directions × 3 heights
 * into an image atlas — albedo × AO and the tree-space normal (two render targets at once) — and a far tree is one
 * camera-facing quad showing the baked views either side of its own (dithered between them), relit with the sun from
 * the normal image: 2 triangles,
 * the full plume detail, the same light. Its alpha test is corrected by the mip level (no shrinking or shimmer far
 * away). Beyond `treeFar` only a share of the impostors is drawn (rank cull), each a little bigger — the last to go
 * shrinking out. The lists are rebuilt from 64 m tiles (frustum- and distance-culled) when the camera has moved a few
 * metres or turned; a tree whose LOD changed then dissolves from one to the other (LOD_GLSL).
 *
 * SHADOWS: every tree stamps a soft shadow (offset away from the sun by its height) into the terrain shadow's tree
 * texture (2 m) — the ground, the grass, the water, the rocks and the car darken under the forest; a tree's lower
 * crown also takes the shade it stands in.
 */
const TILE = 64
/** The share of the rank cull's survivors (past `treeFar`) that are shrinking out — the last to go first. */
const RANK_FADE = 0.15
/** The LOD dissolve's length (s): a tree changing its detail drawn in both meanwhile — the shaders' LOD_GLSL. */
const LOD_FADE = 0.35
/** Values per tree in `data`: x, y, z, height, rotation, species, seed, rank.
 *  Species: 0 spruce, 1 larch, 2 snag (the conifer shape) · 3 birch (gold), 4 aspen (red / orange), 5 green broadleaf
 *  (the broadleaf shape, white trunks) — OTH's mixed autumn woods · 6 OAK (2026-11-12: the broadleaf shape widened into a
 *  round dome on a stout brown trunk — oakShape — the parkland's big green trees). */
export const TREE_STRIDE = 8
/** The shape family of a species: 0 conifer, 1 broadleaf. */
const family = (sp: number) => (sp >= 3 ? 1 : 0)
/** The species with impostors, in atlas row order (a snag is a pixel there). */
const IMP_SPECIES = [0, 1, 3, 4, 5, 6]
/** The oak's impostor frame is wider (its crown 1.5× the broadleaf's): IMP.FW × this. */
const OAK_FW = 1.62

const _dir = new GFX.Vector3()
export class Trees {
  readonly group = new GFX.Group()
  /** Every tree (TREE_STRIDE floats each) — grown once by append (the outland's, placed after the game has begun). */
  data: Float32Array
  count: number
  private readonly tiles = new Map<number, number[]>()
  private readonly tileMaxH = new Map<number, number>()
  private readonly lods: { geo: GFX.InstancedBufferGeometry; a0: GFX.InstancedBufferAttribute; a1: GFX.InstancedBufferAttribute; max: number; n: number }[] = []
  private readonly frustum = new GFX.Frustum()
  private readonly pv = new GFX.Matrix4()
  private readonly box = new GFX.Box3()
  private readonly lastPos = new GFX.Vector3(1e9, 0, 0)
  /** (update's scratch: per LOD slot the trees picked — distance, data offset, growth — and a sort order) */
  private readonly pick: number[][] = [[], [], [], [], []]
  private readonly ord: number[] = []
  private readonly lastDir = new GFX.Vector3()
  private readonly ranges: number[]
  drawn = [0, 0, 0, 0, 0]
  private readonly impMat: GFX.ShaderMaterial
  /** ?treemid=geo: the conifers' mid LOD mesh (A/B) — else their impostors start at the near ring. */
  private readonly midGeo = gameParams().get('treemid') === 'geo'
  private readonly rankFade = gameParams().get('rankfade') !== '0'
  /** ?rankcut=0: every far tile's trees walked one by one, as before (the A/B of tile()'s order by rank) */
  private readonly rankCut = gameParams().get('rankcut') !== '0'
  /** THE LOD DISSOLVE's bookkeeping (?lodfade=0: swapped whole, as before): each tree within the near and mid rings at
   *  the last pick, by its number — the LOD it had; the trees mid-dissolve — the LOD they leave and when they began. */
  private readonly lodFade = gameParams().get('lodfade') !== '0'
  private lodWas = new Int8Array(0)
  private lodIs = new Int8Array(0)
  /** (the trees set in each: cleared by them, not the whole array) */
  private lodWasN: number[] = []
  private lodIsN: number[] = []
  private goFrom = new Int8Array(0)
  private goT = new Float32Array(0)
  /** (the trees mid-dissolve) */
  private goN: number[] = []
  /** (when the last dissolve under way ends: a pick then drops the copies gone wholly) */
  private lodEnd = -1
  /** THE SEE-THROUGH (seeThrough): what the camera follows (x, y, z) and its radius (m); 0: off. */
  private readonly see = { value: new GFX.Vector4() }
  /** (the LOD dissolve's clock: seconds, mod 1000 — real time, not the game's: a frozen world still fades) */
  private readonly lodNow = { value: 0 }
  /** (its cone from the camera, per frame — update: the unit direction to it + its distance L; the cone's slope, where the
   *  cut ends and where its fade starts along it) */
  private readonly seeD = { value: new GFX.Vector4() }
  private readonly seeK = { value: new GFX.Vector4() }
  private readonly noiseU: GFX.IUniform
  private readonly leafU: GFX.IUniform
  private readonly frondU: GFX.IUniform
  /** The leaf texture (the bushes are built of the same leaf cards). */
  get leafTexture(): GFX.Texture { return this.leafU.value }

  /** shade: hand the trees' shade to the terrain shadow now (not when built behind another world — World.adopt). */
  /** placed: the trees already placed (placeTrees, a row a step — World.build); else placed here. */
  constructor(private readonly map: MapData, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, rocks: Rocks, shade = true, placed?: Float32Array) {
    this.noiseU = atmos.uniforms.uNoise
    this.ranges = [tier.treeNear, tier.treeMid, tier.treeFar, tier.treeReach * LOOK_REACH]   // (the far images' reach under the look's haze — Atmosphere LOOK_REACH)
    if (!placed) { const out: number[] = []; for (const _ of placeTrees(map, rocks, out)); placed = new Float32Array(out) }
    this.data = placed
    this.count = 0
    this.tile(this.data.length / TREE_STRIDE)
    // the forests' shade: stamped by the terrain shadow's worker at every sun position (off the main thread — at a low
    // sun every shadow is long: stamping 25 000 of them froze the game 100–180 ms each time, all evening and night)
    // (the BOX's trees only: the shade's grid is the box's — the outland's woods, MapData.play, cast none yet)
    const hb = map.half
    let nb = 0
    for (let i = 0; i < this.count; i++) { const o = i * TREE_STRIDE; if (Math.abs(this.data[o]) < hb && Math.abs(this.data[o + 2]) < hb) nb++ }
    const sh = (this.shade = new Float32Array(nb * 4))
    for (let i = 0, w = 0; i < this.count; i++) { const o = i * TREE_STRIDE; if (Math.abs(this.data[o]) < hb && Math.abs(this.data[o + 2]) < hb) { sh[w] = this.data[o]; sh[w + 1] = this.data[o + 2]; sh[w + 2] = this.data[o + 3]; sh[w + 3] = this.data[o + 5]; w += 4 } }
    if (shade) shadow.setTrees(sh, CROWN)
    this.leafU = { value: createLeafTexture() }
    this.frondU = { value: createFrondTexture() }
    // THE LEAVES' DEPTH PRE-PASS (2026-11-06, docs/PERF.md — the near trees were 0.85 ms of the spawn's frame): a leaf
    // card's cut-out needs a discard, and a shader that may discard turns the early depth test off — every card in a
    // crown was shaded, the hidden ones too. Now a first pass writes only the depth, the cut-out and nothing else (one
    // texture read; MSAA: its alpha-to-coverage, so the edges keep their soft coverage per sample); then the shading
    // pass, depth test EQUAL, no discard: only the leaf the pre-pass kept, at each sample, is shaded — once. The two
    // passes run the same vertex shader (the same depth, bit for bit). ?treepre=0: the one pass, as before.
    const pre = gameParams().get('treepre') !== '0'
    const leafMat = (pass: 'one' | 'depth' | 'shade', extraDefs: Record<string, string> = {}, extraUni: Record<string, GFX.IUniform> = {}) => new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { ...atmos.uniforms, ...shadow.uniforms, uFarGrid: { value: new GFX.Vector4(map.far.n, map.far.step, map.far.origin, 0) }, uLeafTex: this.leafU, uFrondTex: this.frondU, uSee: this.see, uSeeD: this.seeD, uSeeK: this.seeK, uLodNow: this.lodNow, ...extraUni },
      vertexColors: true,
      defines: { LOD_FADE: LOD_FADE.toFixed(3), ...(tier.spec ? { OTH_SPEC: '' } : {}), ...(tier.msaa ? { A2C: '' } : {}), ...(pass === 'depth' ? { TREE_DEPTH: '' } : pass === 'shade' ? { TREE_SHADE: '' } : {}), ...extraDefs },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: GFX.DoubleSide,
      // MSAA tiers: the leaf cards' gaps resolve to soft coverage (no hard, shimmering cut-out) — in the pass that cuts
      alphaToCoverage: tier.msaa && pass !== 'shade',
      colorWrite: pass !== 'depth',
      depthWrite: pass !== 'shade',
      depthEqual: pass === 'shade',
    })
    this.leafMat = (defs, uni) => leafMat('one', defs, uni)
    const mat = leafMat(pre ? 'shade' : 'one')
    const depthMat = pre ? leafMat('depth') : null
    this.impMat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: {
        ...atmos.uniforms, ...shadow.uniforms, uFarGrid: { value: new GFX.Vector4(map.far.n, map.far.step, map.far.origin, 0) },
        uLodNow: this.lodNow, uImpAlb: { value: null }, uImpNor: { value: null }, uImpSize: { value: new GFX.Vector2(IMP.cols * IMP.fw, IMP.rows * IMP.fh) },
      },
      defines: { LOD_FADE: LOD_FADE.toFixed(3), ...(tier.spec ? { OTH_SPEC: '' } : {}), IMP_NA: IMP.cols.toFixed(1), IMP_ROWS: IMP.rows.toFixed(1), IMP_FW: IMP.FW.toFixed(3), IMP_FW_OAK: (IMP.FW * OAK_FW).toFixed(3), IMP_FH: IMP.FH.toFixed(3), IMP_CY: IMP.CY.toFixed(3), IMP_E1: ((IMP.elev[0] + IMP.elev[1]) / 2).toFixed(3), IMP_E2: ((IMP.elev[1] + IMP.elev[2]) / 2).toFixed(3),
        IMP_EL0: IMP.elev[0].toFixed(3), IMP_EL1: IMP.elev[1].toFixed(3), IMP_EL2: IMP.elev[2].toFixed(3),
        // (?impblend=0: the nearest view alone, as before; ?impband=: the share of a step that's blended)
        ...(gameParams().get('impblend') !== '0' ? { IMP_BLEND: '', IMP_BAND: Math.min(1, Math.max(0.05, Number(gameParams().get('impband') ?? 0.5))).toFixed(3), IMP_MIXD: Number(gameParams().get('impmixd') ?? 150).toFixed(1) } : {}) },
      vertexShader: IMP_VERT,
      fragmentShader: IMP_FRAG,
      // MSAA tiers: the alpha edge resolves to smooth coverage (no hard, shimmering cut-out); LOW keeps the test
      alphaToCoverage: tier.msaa,
    })
    // capacities: the most trees a LOD can hold in view (its ring's area × the densest forest), capped
    // draws: 0 conifer near, 1 conifer mid, 2 broadleaf near, 3 broadleaf mid, 4 impostors (every species)
    const dens = 1 / 30
    const ring = [[0, this.ranges[0]], [this.ranges[0], this.ranges[1]], [0, this.ranges[0]], [this.ranges[0], this.ranges[1]], [this.ranges[1], this.ranges[3]]]
    for (let l = 0; l < 5; l++) {
      const [r0, r1] = ring[l]
      const max = Math.min(l === 4 ? 60000 : 30000, Math.ceil(Math.PI * (r1 * r1 - r0 * r0) * dens * 0.6) + 64)
      // (the desert: its palms in the broadleaf family's place — their LODs, their impostors)
      const src = l === 4 ? impostorQuad() : l < 2 ? spruceGeometry(l) : broadleafGeometry(l - 2)
      const geo = new GFX.InstancedBufferGeometry()
      for (const n of l < 4 ? ['position', 'normal', 'color', 'leaf', 'cardC'] : ['position']) geo.setAttribute(n, src.getAttribute(n))
      geo.setIndex(src.getIndex()) // (indexed: the near tree is 947 shared vertices)
      const a0 = new GFX.InstancedBufferAttribute(new Float32Array(max * 4), 4), a1 = new GFX.InstancedBufferAttribute(new Float32Array(max * 4), 4)
      a0.setUsage(GFX.DynamicDrawUsage); a1.setUsage(GFX.DynamicDrawUsage)
      geo.setAttribute('aT0', a0); geo.setAttribute('aT1', a1)
      geo.instanceCount = 0
      const mesh = new GFX.Mesh(geo, l < 4 ? mat : this.impMat)
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      if (l === 4) mesh.visible = false // (until the atlas is baked)
      this.group.add(mesh)
      this.lods.push({ geo, a0, a1, max, n: 0 })
    }
    // the pre-pass: the same instances, first of all the opaque things (children 5–8; the impostors stay child 4)
    if (depthMat) for (let l = 0; l < 4; l++) {
      const m = new GFX.Mesh(this.lods[l].geo, depthMat)
      m.frustumCulled = false
      m.matrixAutoUpdate = false
      m.renderOrder = -40
      this.group.add(m)
    }
  }

  private key(i: number, j: number): number { return (i + 512) * 1024 + (j + 512) }

  /** (the trees from `count` to n into their 64 m tiles) */
  private tile(n: number): void {
    const dirty = new Set<number[]>()
    for (let i = this.count; i < n; i++) {
      const o = i * TREE_STRIDE, k = this.key(Math.floor(this.data[o] / TILE), Math.floor(this.data[o + 2] / TILE))
      let l = this.tiles.get(k)
      if (!l) this.tiles.set(k, (l = []))
      l.push(i)
      dirty.add(l)
      this.tileMaxH.set(k, Math.max(this.tileMaxH.get(k) ?? 0, this.data[o + 1] + this.data[o + 3]))
    }
    // each tile's list BY RANK (2026-12-17 — the user: "reduce tree cost"): past treeFar the rank cull keeps only the
    // trees whose rank is under the share, so update() stops at the first one over its tile's best share — the far
    // tiles' trees, most of the ~485 000, no longer walked one by one at each repick. Nothing drawn changes.
    const d = this.data
    for (const l of dirty) l.sort((a, b) => d[a * TREE_STRIDE + 7] - d[b * TREE_STRIDE + 7])
    this.count = n
  }
  /** MORE TREES after the rest (World.outlandJob: the outland's woods, placed once the game has begun): numbered after
   *  every tree there is — no tree's number changes (co-op's felled trees are by number). Returns the first's. They
   *  cast no shade (the shade's grid is the box's). A GENERATOR: the data joined at once, the tiles taken a slice of
   *  `slice` trees a step — a tree counts (drawn, a trunk, felled) once it's in its tile (373 000 tiled at once were
   *  130 ms on a phone's CPU — World.outlandJob runs it within its budget). Returns the first's number. */
  *append(more: Float32Array, slice = 8000, tile = -1): Generator<void, number, void> {
    const first = this.count
    if (!more.length) return first
    // (ROOM TO GROW — 2026-12-06: the outland's woods come a TILE at a time now, nearest first — a few hundred appends:
    //  the array grown by half again when it's full, not copied whole each time. Past `count`, nothing is read)
    this.used ??= this.data.length
    if (this.used + more.length > this.data.length) {
      const d = new Float32Array(Math.max(this.used + more.length, Math.ceil((this.data.length * 1.5) / TREE_STRIDE) * TREE_STRIDE))
      d.set(this.data.subarray(0, this.used))
      this.data = d
    }
    this.data.set(more, this.used)
    this.used += more.length
    if (tile >= 0) this.named.push([first, more.length / TREE_STRIDE, tile])
    yield
    const n = this.used / TREE_STRIDE
    while (this.count < n) {
      this.tile(Math.min(n, this.count + slice))
      this.lastPos.set(1e9, 0, 0)
      yield
    }
    return first
  }

  /** floats of `data` in use (the rest: room to grow — append) */
  private used: number | null = null

  // ============================================================================================ co-op's numbers
  /** CO-OP'S NUMBER for a tree (Gather.ts, Bot.ts, the server's stumps — 2026-12-06): the box's trees are their index;
   *  the outland's are placed a TILE at a time in the order THIS screen wants them (nearest it first — World.outlandJob),
   *  so their index differs from screen to screen. On the wire they're named by their tile and their place in it —
   *  OUT_WIRE + tile × TILE_IDS + k — the same on every screen. (A stump the server kept under an older number is found
   *  by where it stood: Gather.local.) */
  static readonly OUT_WIRE = 1 << 24
  static readonly TILE_IDS = 1 << 15
  /** each tile's trees: [its first index here, how many, the tile] — in index order */
  private readonly named: [number, number, number][] = []
  private readonly tileFirst = new Map<number, [number, number]>()
  wireOf(i: number): number {
    const a = this.named
    if (!a.length || i < a[0][0]) return i
    let lo = 0, hi = a.length - 1
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m][0] <= i) lo = m; else hi = m - 1 }
    const [f, n, t] = a[lo]
    return i < f + n ? Trees.OUT_WIRE + t * Trees.TILE_IDS + (i - f) : i
  }
  /** the tree here by its co-op number — −1: an outland tree not placed here yet */
  fromWire(w: number): number {
    if (w < Trees.OUT_WIRE) return w
    const t = Math.floor((w - Trees.OUT_WIRE) / Trees.TILE_IDS), k = (w - Trees.OUT_WIRE) % Trees.TILE_IDS
    if (this.tileFirst.size !== this.named.length) for (const [f, n, tt] of this.named) this.tileFirst.set(tt, [f, n])
    const r = this.tileFirst.get(t)
    return r && k < r[1] ? r[0] + k : -1
  }

  // ============================================================================================ felling (co-op)
  /** FELLED (docs/MULTIPLAYER.md §1 — Gather.ts): these trees aren't drawn and have no trunk (Physics skips them). */
  readonly gone = new Set<number>()
  private leafMat!: (defs: Record<string, string>, uni: Record<string, GFX.IUniform>) => GFX.ShaderMaterial
  private readonly fallers: { mesh: GFX.Mesh; geo: GFX.InstancedBufferGeometry; u: { value: GFX.Vector4 }; t: number; dx: number; dz: number; landed: boolean; onLand?: () => void }[] = []
  fell(i: number): void { if (!this.gone.has(i)) { this.gone.add(i); this.lastPos.set(1e9, 0, 0) } }
  restore(i: number): void { if (this.gone.delete(i)) this.lastPos.set(1e9, 0, 0) }
  /** THE GROUND EDITED (GroundEdits.ts) over (x0, z0) … (x1, z1): each tree there moved up / down by dy(x, z) — it
   *  stays standing in the ground, not floating over a dug pond or buried in a raised yard. Returns the ones moved. */
  reground(x0: number, z0: number, x1: number, z1: number, dy: (x: number, z: number) => number): number[] {
    const d = this.data, moved: number[] = []
    for (let j = Math.floor(z0 / TILE); j <= Math.floor(z1 / TILE); j++) for (let i = Math.floor(x0 / TILE); i <= Math.floor(x1 / TILE); i++) {
      for (const t of this.tiles.get(this.key(i, j)) ?? []) {
        const o = t * TREE_STRIDE, x = d[o], z = d[o + 2]
        if (x < x0 || x > x1 || z < z0 || z > z1) continue
        const v = dy(x, z)
        if (Math.abs(v) > 0.005) { d[o + 1] += v; moved.push(t) }
      }
    }
    if (moved.length) this.lastPos.set(1e9, 0, 0)
    return moved
  }
  /** Tree i: where it stands, how tall, its species. */
  treeAt(i: number): { x: number; y: number; z: number; h: number; species: number } {
    const o = i * TREE_STRIDE, d = this.data
    return { x: d[o], y: d[o + 1], z: d[o + 2], h: d[o + 3], species: d[o + 5] }
  }
  /** The nearest STANDING tree to (x, z) within r (its index; −1 none) — from the 64 m tiles, cheap enough per frame. */
  nearestIndex(x: number, z: number, r: number, minH = 2): number {
    let best = -1, bd = r * r
    const d = this.data
    for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) {
      const list = this.tiles.get(this.key(i, j))
      if (!list) continue
      for (const t of list) {
        if (this.gone.has(t)) continue
        const o = t * TREE_STRIDE
        if (d[o + 3] < minH) continue
        const q = (d[o] - x) ** 2 + (d[o + 2] - z) ** 2
        if (q < bd) { bd = q; best = t }
      }
    }
    return best
  }
  /** Every STANDING tree within r of (x, z), at least minH tall: their indices (the bot's woods — Bot.ts). */
  standingNear(x: number, z: number, r: number, minH = 4): number[] {
    const out: number[] = [], d = this.data
    for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) {
      const list = this.tiles.get(this.key(i, j))
      if (!list) continue
      for (const t of list) {
        if (this.gone.has(t)) continue
        const o = t * TREE_STRIDE
        if (d[o + 3] >= minH && (d[o] - x) ** 2 + (d[o + 2] - z) ** 2 < r * r) out.push(t)
      }
    }
    return out
  }
  /**
   * A TREE FALLS (2026-11-09): drawn on its own while it goes — its near LOD and the trees' own shader (TREE_FALL: the
   * whole tree turned about its foot, toward (dx, dz)), the way a cut trunk goes: slowly at first, then all at once
   * (the angle ∝ t^2.2 over 2.4 s), a bounce where the crown hits, a moment on the ground, then gone (shrunk into
   * its foot in 0.4 s) — `onLand` when it lands (the logs, the dust). Its standing self is hidden at once.
   */
  fall(i: number, dx: number, dz: number, onLand?: () => void): void {
    const o = i * TREE_STRIDE, d = this.data, sp = d[o + 5]
    this.fell(i)
    const L = Math.hypot(dx, dz) || 1
    const src = this.lods[family(sp) * 2].geo
    const geo = new GFX.InstancedBufferGeometry()
    for (const n of ['position', 'normal', 'color', 'leaf', 'cardC']) geo.setAttribute(n, src.getAttribute(n))
    geo.setIndex(src.getIndex())
    const a0 = new GFX.InstancedBufferAttribute(new Float32Array([d[o], d[o + 1], d[o + 2], d[o + 3]]), 4)
    const a1 = new GFX.InstancedBufferAttribute(new Float32Array([d[o + 4], sp, d[o + 6], 1]), 4)
    geo.setAttribute('aT0', a0); geo.setAttribute('aT1', a1)
    geo.instanceCount = 1
    const u = { value: new GFX.Vector4(dx / L, dz / L, 0, 1) }
    const mat = this.leafMat({ TREE_FALL: '' }, { uFall: u })
    const mesh = new GFX.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    this.group.add(mesh)
    this.fallers.push({ mesh, geo, u, t: 0, dx: dx / L, dz: dz / L, landed: false, onLand })
  }
  /** Once a frame: the falling trees. */
  updateFalls(dt: number): void {
    const T = 2.4, A = Math.PI / 2 - 0.06
    for (let k = this.fallers.length - 1; k >= 0; k--) {
      const f = this.fallers[k]
      f.t += dt
      const t = f.t
      let ang = A, scale = 1
      if (t < T) ang = A * Math.pow(t / T, 2.2)
      else if (t < T + 0.5) { const v = (t - T) / 0.5; ang = A - 0.09 * Math.sin(Math.PI * v) * (1 - v) }
      if (t >= T && !f.landed) { f.landed = true; f.onLand?.() }
      if (t > T + 1.6) scale = Math.max(0, 1 - (t - T - 1.6) / 0.4)
      f.u.value.z = ang; f.u.value.w = scale
      if (scale <= 0) {
        this.group.remove(f.mesh)
        f.geo.deleteAttribute('aT0'); f.geo.deleteAttribute('aT1')
        ;(f.mesh.material as GFX.ShaderMaterial).dispose()
        this.fallers.splice(k, 1)
      }
    }
  }


  /**
   * THE SEE-THROUGH (2026-11-06, the user: "from above the trees block our camera to see the car" — Over the Hill's
   * way): the leaves between the camera and the car cut away in a circle round the car — a CONE from the camera to it,
   * so on screen a disc ~1.6 × the car's own size wherever along the way a crown stands; only in front of the car
   * (the trees behind it and beside it stay), only the foliage (the trunks stay: a thin line, and the tree still
   * stands there), its rim dithered (MSAA: alpha-to-coverage; LOW: a screen-space dither). It is part of the leaves'
   * own cut-out — the depth pre-pass drops those pixels and the shading pass never sees them: nothing drawn twice, a
   * hidden car's leaves not shaded at all. r = 0: off (first person, the map, the free camera).
   */
  seeThrough(p: GFX.Vector3, r: number): void { this.see.value.set(p.x, p.y + 0.25 * r, p.z, this.seeOff ? 0 : r) }
  /** ?see=0: never (A/B). */
  private readonly seeOff = gameParams().get('see') === '0'

  /** The nearest tree of `species` (−1 any) to (x, z) within r — the shot harness frames trees with it. */
  nearest(x: number, z: number, r: number, species = -1, minH = 0): { x: number; y: number; z: number; h: number } | null {
    let best = -1, bd = r * r
    for (let i = 0; i < this.count; i++) {
      const o = i * TREE_STRIDE
      if (species >= 0 && this.data[o + 5] !== species) continue
      if (this.data[o + 3] < minH) continue
      const d = (this.data[o] - x) ** 2 + (this.data[o + 2] - z) ** 2
      if (d < bd) { bd = d; best = o }
    }
    return best < 0 ? null : { x: this.data[best], y: this.data[best + 1], z: this.data[best + 2], h: this.data[best + 3] }
  }

  /** No tree crown within `clear` m of the segment (ax, az) → (bx, bz) (the shot harness). */
  clearLine(ax: number, az: number, bx: number, bz: number, clear: number): boolean {
    const d = this.data, vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1
    for (let i = 0; i < this.count; i++) {
      const o = i * TREE_STRIDE, px = d[o] - ax, pz = d[o + 2] - az
      const t = Math.max(0, Math.min(1, (px * vx + pz * vz) / L2))
      if ((px - t * vx) ** 2 + (pz - t * vz) ** 2 < clear * clear) return false
    }
    return true
  }

  /** For the shot harness: the nearest tree of `species` ≥ minH tall to (x, z) that a camera `dist` × its height away
   *  (on the yaw side) sees in the open — no other tree's crown within 9 m of the camera or of the sight line. */
  clearShot(x: number, z: number, species: number, minH: number, dist: number, yaw: number): { x: number; y: number; z: number; h: number; cx: number; cz: number } | null {
    const d = this.data, c: number[] = []
    for (let i = 0; i < this.count; i++) {
      const o = i * TREE_STRIDE
      if ((species >= 0 && d[o + 5] !== species) || d[o + 3] < minH) continue
      c.push(o)
    }
    c.sort((a, b) => ((d[a] - x) ** 2 + (d[a + 2] - z) ** 2) - ((d[b] - x) ** 2 + (d[b + 2] - z) ** 2))
    for (const o of c.slice(0, 400)) {
      const D = d[o + 3] * dist, cx = d[o] + Math.sin(yaw) * D, cz = d[o + 2] + Math.cos(yaw) * D
      let blocked = false
      for (let i = 0; i < this.count && !blocked; i++) {
        const p = i * TREE_STRIDE
        if (p === o) continue
        const px = d[p] - cx, pz = d[p + 2] - cz
        if (px * px + pz * pz > (D + 20) ** 2) continue
        // distance from the segment camera → tree
        const ax = d[o] - cx, az = d[o + 2] - cz, L2 = ax * ax + az * az
        const t = Math.max(0, Math.min(1, (px * ax + pz * az) / L2))
        if ((px - t * ax) ** 2 + (pz - t * az) ** 2 < 9 * 9 && t < 0.92) blocked = true
      }
      if (!blocked) return { x: d[o], y: d[o + 1], z: d[o + 2], h: d[o + 3], cx, cz }
    }
    return null
  }

  /** Terrain occlusion (main.ts sets it): tiles behind the hills are skipped. */
  horizon: Horizon | null = null
  /** Tiles skipped as hidden at the last rebuild (the HUD). */
  occluded = 0
  private lodRev = 0

  update(camera: GFX.PerspectiveCamera): void {
    // the see-through's cone, every frame (before the lists' early out: the car moves when the camera doesn't)
    const se = this.see.value
    if (se.w > 0) {
      const dx = se.x - camera.position.x, dy = se.y - camera.position.y, dz = se.z - camera.position.z, L = Math.max(0.01, Math.hypot(dx, dy, dz))
      this.seeD.value.set(dx / L, dy / L, dz / L, L)
      this.seeK.value.set((1.6 * se.w) / L, L - 0.35 * se.w, L - 0.9 * se.w, 0)
    }
    const dir = camera.getWorldDirection(_dir)
    const now = (performance.now() / 1000) % 1000
    this.lodNow.value = now
    const ended = this.lodEnd >= 0 && (now - this.lodEnd + 1000) % 1000 < 500
    // (in a lens — the scope, LodEye.ts: chosen again after a small part of the lens's turn, and when the detail's eye moves)
    const E = lodEye, lens = E.on
    if (!ended && camera.position.distanceToSquared(this.lastPos) < 16 && dir.dot(this.lastDir) > E.turn(0.9985) && E.rev === this.lodRev) return
    this.lodEnd = -1
    this.lodRev = E.rev
    this.lastPos.copy(camera.position)
    this.lastDir.copy(dir)
    this.pv.multiplyMatrices(lens ? E.proj : camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.pv, GFX.WebGLCoordinateSystem, camera.reversedDepth)
    const cx = camera.position.x, cz = camera.position.z, R = this.ranges
    const reach = R[3]
    const pick = this.pick
    for (const P of pick) P.length = 0
    this.occluded = 0
    // (… and every tree's detail is by how far it stands from the SIGHT LINE, not from where you stand)
    const i0 = Math.floor((lens ? E.x0(reach) : cx - reach) / TILE), i1 = Math.floor((lens ? E.x1(reach) : cx + reach) / TILE), j0 = Math.floor((lens ? E.z0(reach) : cz - reach) / TILE), j1 = Math.floor((lens ? E.z1(reach) : cz + reach) / TILE)
    const d = this.data
    const fade = this.lodFade, fadeR = R[1] + 12
    if (fade && this.lodWas.length < this.count) {
      const n = Math.ceil(this.count * 1.25), w = new Int8Array(n).fill(-1), i2 = new Int8Array(n).fill(-1), gf = new Int8Array(n).fill(-1), gt = new Float32Array(n)
      w.set(this.lodWas); i2.set(this.lodIs); gf.set(this.goFrom); gt.set(this.goT)
      this.lodWas = w; this.lodIs = i2; this.goFrom = gf; this.goT = gt
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = this.key(i, j), list = this.tiles.get(k)
      if (!list) continue
      const x0 = i * TILE, z0 = j * TILE
      const nx = Math.max(x0 - cx, 0, cx - x0 - TILE), nz = Math.max(z0 - cz, 0, cz - z0 - TILE)
      if (lens ? E.far(x0, z0, TILE, reach) : nx * nx + nz * nz > reach * reach) continue
      this.box.min.set(x0 - 6, this.map.height(x0 + TILE / 2, z0 + TILE / 2) - 60, z0 - 6)
      this.box.max.set(x0 + TILE + 6, (this.tileMaxH.get(k) ?? 0) + 2, z0 + TILE + 6)
      if (!this.frustum.intersectsBox(this.box)) continue
      if (this.horizon?.hidden(x0 - 6, z0 - 6, x0 + TILE + 6, z0 + TILE + 6, this.box.max.y)) { this.occluded++; continue } // (behind a hill)
      // (a tile wholly past treeFar: its list is by rank, and no tree in it ranks past its nearest point's share — tile())
      const dmin = Math.sqrt(nx * nx + nz * nz), cut = !lens && dmin > R[2] && this.rankCut ? Math.pow(R[2] / dmin, 0.85) : 2
      for (const t of list) {
        if (d[t * TREE_STRIDE + 7] > cut) break
        if (this.gone.has(t)) continue
        const o = t * TREE_STRIDE
        const dx = d[o] - cx, dz = d[o + 2] - cz, away = Math.sqrt(dx * dx + dz * dz), dist = lens ? Math.sqrt(E.d2(d[o], d[o + 2])) : away
        if (dist > reach) continue
        // (a spruce / larch past the near ring: its IMPOSTOR, not the mid LOD — 2026-11-06, the user: "the far image is far
        //  better than the LOD, a fuller tree" — the impostor is the near LOD's own picture; the mid LOD's one ring of
        //  fronds read thin. 2 triangles, not ~480. ?treemid=geo: the mid LOD as before. A snag keeps its mesh.)
        // (in a lens the near shapes reach three quarters as far from the sight line: all of them are in the glass at once)
        const sp = d[o + 5], lod = dist < (lens ? R[0] * 0.75 : R[0]) ? 0 : dist < R[1] && (sp >= 2 || this.midGeo) ? 1 : 2
        let grow = 1
        const slot = lod === 2 ? 4 : family(d[o + 5]) * 2 + lod
        // (THE LOD DISSOLVE: a tree seen at the last pick whose LOD has changed since — the copy going drawn in its old
        //  LOD as well, until LOD_FADE has run; both marked in their grow — LOD_GLSL)
        if (fade && dist < fadeR) {
          this.lodIs[t] = lod
          this.lodIsN.push(t)
          const was = this.lodWas[t]
          let gl = this.goFrom[t]
          if (was >= 0 && was !== lod) { this.goFrom[t] = gl = was; this.goT[t] = now; this.goN.push(t) }
          const gt = this.goT[t]
          if (gl >= 0 && (gl === lod || (now - gt + 1000) % 1000 >= LOD_FADE)) this.goFrom[t] = gl = -1
          if (gl >= 0) {
            if (!(gl === 2 && sp === 2)) pick[gl === 2 ? 4 : family(sp) * 2 + gl].push(away, o, -(3001 + gt))
            grow = -(1 + gt)
            const end = (gt + LOD_FADE + 0.02) % 1000
            if (this.lodEnd < 0 || (end - this.lodEnd + 1000) % 1000 < 500) this.lodEnd = end
          }
        }
        if (lod === 2) {
          if (d[o + 5] === 2) continue // (no snag impostors: a bare trunk is a pixel there)
          // beyond treeFar the forest thins with distance (rank cull) and the survivors grow a little to keep its cover
          if (dist > R[2]) {
            const share = Math.pow(R[2] / dist, 0.85)
            if (d[o + 7] > share) continue
            grow = Math.min(1.45, Math.pow(1 / share, 0.35))
            // (SHRUNK OUT, not dropped — 2026-12-08: a tree whose rank the share is about to pass goes down to its foot
            //  over the last RANK_FADE of it, ~70 m of flight at 400 m, instead of vanishing whole; coming nearer, it
            //  grows up out of the ground. ?rankfade=0: as before)
            if (this.rankFade) {
              const f = (share - d[o + 7]) / (share * RANK_FADE)
              if (f < 1) grow *= f * f * (3 - 2 * f)
            }
          }
        }
        pick[slot].push(away, o, grow)   // (drawn nearest first: by the camera's own distance)
      }
    }
    if (fade) {
      const was = this.lodWas, wn = this.lodWasN
      for (const t of wn) was[t] = -1
      wn.length = 0
      this.lodWas = this.lodIs; this.lodWasN = this.lodIsN
      this.lodIs = was; this.lodIsN = wn
      const gn = this.goN
      let k = 0
      for (const t of gn) { if (this.lodWas[t] < 0) this.goFrom[t] = -1; else if (this.goFrom[t] >= 0) gn[k++] = t }
      gn.length = k
    }
    // NEAR → FAR (2026-11-03, every GPU): each LOD's trees written nearest first — a leaf card drawn first fills the
    // depth buffer, and the leaves of every tree behind it fail the early depth test unshaded (a leaf card's discard /
    // alpha-to-coverage keeps a tiled GPU from sorting that out itself; a desktop GPU never does). Over the budget the
    // farthest go, not whichever tile came last.
    const ord = this.ord
    for (let l = 0; l < 5; l++) {
      const L = this.lods[l], P = pick[l], n = P.length / 3
      ord.length = n
      for (let k = 0; k < n; k++) ord[k] = k * 3
      ord.sort((u, v) => P[u] - P[v])
      L.n = Math.min(n, L.max)
      const a = L.a0.array as Float32Array, b = L.a1.array as Float32Array
      for (let k = 0; k < L.n; k++) {
        const q = ord[k], o = P[q + 1], w = k * 4
        a[w] = d[o]; a[w + 1] = d[o + 1]; a[w + 2] = d[o + 2]; a[w + 3] = d[o + 3]
        b[w] = d[o + 4]; b[w + 1] = d[o + 5]; b[w + 2] = d[o + 6]; b[w + 3] = P[q + 2]
      }
      L.geo.instanceCount = L.n
      L.a0.addUpdateRange(0, L.n * 4); L.a1.addUpdateRange(0, L.n * 4)
      L.a0.needsUpdate = L.a1.needsUpdate = true
      this.drawn[l] = L.n
    }
  }

  /**
   * Bake the IMPOSTOR atlas (once, at load): each species' near LOD from IMP.cols azimuths × IMP.elev heights, one
   * frame each, into two images at once (multiple render targets): albedo × AO (sqrt-encoded: dark greens keep their
   * steps in 8 bits) and the tree-space normal. Orthographic frames IMP.FW × IMP.FH tree heights, centred IMP.CY up.
   */
  bakeImpostors(renderer: GFX.WebGLRenderer): void {
    const W = IMP.cols * IMP.fw, Hh = IMP.rows * IMP.fh
    const rt = new GFX.WebGLRenderTarget(W, Hh, { count: 2, type: GFX.UnsignedByteType, depthBuffer: true, generateMipmaps: true, minFilter: GFX.LinearMipmapLinearFilter, magFilter: GFX.LinearFilter })
    for (const t of rt.textures) { t.generateMipmaps = true; t.minFilter = GFX.LinearMipmapLinearFilter; t.magFilter = GFX.LinearFilter; t.colorSpace = GFX.NoColorSpace }
    const bake = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { uSpecies: { value: 0 }, uNoise: this.noiseU, uLeafTex: this.leafU, uFrondTex: this.frondU }, vertexColors: true, defines: {}, vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, side: GFX.DoubleSide })
    const scene = new GFX.Scene(), geos = [spruceGeometry(0), broadleafGeometry(0)], mesh = new GFX.Mesh(geos[0], bake)
    scene.add(mesh)
    const cam = new GFX.OrthographicCamera(-IMP.FW / 2, IMP.FW / 2, IMP.FH / 2, -IMP.FH / 2, 0.01, 10)
    const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new GFX.Color()), prevAlpha = renderer.getClearAlpha()
    const prevAuto = renderer.autoClear, prevTM = renderer.toneMapping
    renderer.autoClear = true
    renderer.toneMapping = GFX.NoToneMapping
    const center = new GFX.Vector3(0, IMP.CY, 0)
    // (the background: transparent BLACK — the atlas is premultiplied by coverage (a drawn texel's alpha is 1), so its
    //  mips average only the tree and IMP_FRAG divides by the coverage: an edge is the tree's own colour, never the
    //  background's. 2026-11-02: a mid colour per species was meant here, but three premultiplies a clear colour by its
    //  alpha — it was always black, and with no division every far tree had a dark rim)
    // ONE CLEAR of the whole atlas, then the tiles drawn without clearing (they never overlap): WebGPU can't clear a
    // two-output target tile by tile (PlayCanvas clears a scissored rect with a one-output quad)
    renderer.setClearColor(0x000000, 0)
    rt.scissorTest = false
    rt.viewport.set(0, 0, W, Hh)
    renderer.setRenderTarget(rt)
    mesh.visible = false
    renderer.render(scene, cam)
    mesh.visible = true
    renderer.autoClear = false
    for (let ri = 0; ri < IMP_SPECIES.length; ri++) {
      const sp = IMP_SPECIES[ri]
      bake.uniforms.uSpecies.value = sp
      mesh.geometry = geos[family(sp)]
      const fw = (IMP.FW / 2) * (sp === 6 ? OAK_FW : 1)
      cam.left = -fw; cam.right = fw; cam.updateProjectionMatrix()
      for (let e = 0; e < IMP.elev.length; e++) {
        for (let a = 0; a < IMP.cols; a++) {
          const az = (a / IMP.cols) * Math.PI * 2, el = IMP.elev[e]
          cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(3).add(center)
          cam.up.set(0, 1, 0)
          cam.lookAt(center)
          cam.updateMatrixWorld()
          const row = ri * IMP.elev.length + e
          rt.viewport.set(a * IMP.fw, row * IMP.fh, IMP.fw, IMP.fh)
          rt.scissor.set(a * IMP.fw, row * IMP.fh, IMP.fw, IMP.fh)
          rt.scissorTest = true
          renderer.setRenderTarget(rt)
          renderer.render(scene, cam)
        }
      }
    }
    renderer.setRenderTarget(prevRT)
    renderer.setClearColor(prevClear, prevAlpha)
    renderer.autoClear = prevAuto
    renderer.toneMapping = prevTM
    for (const g of geos) g.dispose()
    bake.dispose()
    this.impMat.uniforms.uImpAlb.value = rt.textures[0]
    this.impMat.uniforms.uImpNor.value = rt.textures[1]
    this.group.children[4].visible = true
    this.atlas = rt
  }
  /** The impostor atlas (two textures: albedo, normal) — kept for the harness / a debug view. */
  atlas: GFX.WebGLRenderTarget | null = null
  /** Every tree's x, z, height, species — the terrain shadow's worker stamps their shade. */
  readonly shade: Float32Array


}

/** The impostor atlas layout: `cols` azimuths × 3 elevations (rad) × 2 species (rows), frames fw × fh px framing
 *  FW × FH tree heights centred CY up (the crown with its plumes, from the side to 55° above). */
const IMP = { cols: 12, elev: [0.05, 0.45, 0.95], rows: 18, fw: 80, fh: 160, FW: 0.56, FH: 1.08, CY: 0.52 }

/** A unit quad (x −0.5…0.5, y 0…1): the impostor's billboard. */
function impostorQuad(): GFX.BufferGeometry {
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}

/** THE LOOK'S RIM LIGHT (2026-11-13, round 5 — the user's frames: a low sun catches every crown's sunward EDGE in gold,
 *  ours were black silhouettes): the faces turned from the eye and toward the sun take a share of its light — strongest
 *  in the golden hour, a trace by day, none at night. A few instructions, no fetch. */
// (PERF, 2026-11-13: only while the sun is under ~38° — by day the rim is a trace and every leaf's fragment paid for
//  it; a branch on a uniform. `?trim=0`: never — the A/B.)
const TRIM = gameParams().get('trim') !== '0'
/** THEIR TREES' COLOUR (2026-12-17 — the user's OTH frames side by side, "what is the difference?"): their spruce a deep
 *  BLUE-GREEN (12 66 42 lit, 2 32 24 in its shade), ours an olive grey-green (58 68 46 lit, 59 69 48 shaded — no
 *  difference); their larch a saturated gold (164 115 3). The red out of the green, the gold deeper, and the crown's
 *  sun side against its shaded side as theirs (`TREE_LIT`: a few instructions, no fetch). `?tcol=old`: as it was. */
/** `?grasstrees=0`: no grass-coloured spruces (the A/B). */
const GRASS_TREES = gameParams().get('grasstrees') !== '0'
const TCOL = gameParams().get('tcol') !== 'old'
/** THE SPRUCE'S GREEN AS THEIRS IN DAYLIGHT (2026-12-18 — the user, of Over the Hill's meadow frame: "make our green tree
 *  colour like theirs"): off that frame, darkest to lightest, their spruce is a WARM, soft green — 40 54 32 · 45 67 41 ·
 *  45 83 55 · 65 99 60 · 90 133 74 (hue 98–136°, saturation 39–46 %) — ours was a cold saturated teal — 16 48 31 ·
 *  24 56 38 · 25 64 43 · 27 72 49 · 32 98 67 (hue 146–152°, 57–67 %): almost no red in it. (The frames of 2026-12-17
 *  were of their dusk, where it IS a blue-green: the light's, not the needles'.) The needles' two colours × SPRUCE_K —
 *  the red up, a little blue: 37 58 31 · 45 72 39 · 51 82 44 · 56 92 50 · 72 122 66 (hue 107–114°, 46 %); folded into
 *  the constants, so nothing a frame; the impostors bake from the same; the grass-coloured spruces' multiplier divided
 *  by it, so they stay the meadow's. `?tgreen=old`: as it was; `?tgreenk=r,g,b`: another. */
const SPRUCE_K = gameParams().get('tgreen') === 'old' ? [1, 1, 1] : (gameParams().get('tgreenk') ?? '4.25,1.53,0.98').split(',').map(Number)   // (× 0.85 of 5.0 1.8 1.15 — 2026-12-20, the user's picture: the green spruce a bit darker, toward the olive ones; those unchanged: divided by it)
/** THE GOLDEN LARCH AS THEIRS (2026-12-18 — the user: "make it same"): off their lake-shore frame in daylight their golden
 *  conifer is a SOFT gold — 170 129 49 in its shade · 231 174 69 · 252 205 89 at its tips (saturation 57–71 %) — ours
 *  the same hue and brightness but a pure orange — 161 95 2 · 234 152 1 · 253 188 21 (92–100 %: no blue in it at all).
 *  Its two golds × LARCH_C — the blue in, the green up a little: 151 104 40 · 227 168 63 · 251 207 92 (63–74 %); folded
 *  into the constants, the impostors bake from the same. `?tlarch=old`: as it was; `?tlarchk=r,g,b`: another. */
const LARCH_C = gameParams().get('tlarch') === 'old' ? [1, 1, 1] : (gameParams().get('tlarchk') ?? '1,1.27,19').split(',').map(Number)
const SK = (v: number[]) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`
const TREE_LIT = (c: string, N: string) => !TCOL ? '' : /* glsl */ `
  { float nl = dot(${N}, uSunDir);
    ${c} *= mix(1.0, mix(0.8, 1.1, smoothstep(-0.2, 0.8, nl)) * mix(0.9, 1.0, vSun), (1.0 - uNight) * smoothstep(0.0, 0.12, uSunDir.y)); }`
/** `?tbirch=0`: the tracks' and roads' spruce stay spruce (the look's birches among them — the A/B). */
const TBIRCH = gameParams().get('tbirch') !== '0'
const RIM = (c: string, ao: string) => !TRIM ? '' : /* glsl */ `if (uSunDir.y < 0.62 && uNight < 0.99) {
    float rimK = 1.0 - max(dot(N, V), 0.0);
    ${c} += albedo * uSunColor * (rimK * rimK * smoothstep(-0.25, 0.55, dot(N, uSunDir)) * mix(0.7, 0.0, smoothstep(0.15, 0.62, uSunDir.y)) * (1.0 - uNight)) * ${ao} * vSun;
  }`
/** The species' colours (spruce, larch, snag trunk), a little different per tree (j = −0.5…0.5). */
const GRASS_TREE_GLSL = /* glsl */ `
vec3 grassTree(float species, float seed) {
  return species < 0.5 && fract(seed * 3.17 + 0.41) < 0.3 ? ${SK([9.0 / SPRUCE_K[0], 1.03 / SPRUCE_K[1], 0.78 / SPRUCE_K[2]])} : vec3(1.0);   // (× the spruce mid green: the meadow GROUND on the screen, 95 100 47 — the user: "make it ground colour")
}
`
const SPECIES_GLSL = /* glsl */ `
${PLANT_VALUE_GLSL}
// a LEAF MASS's surface: small round leaves (the paint texture's cell channel, in the tree's own space: every tree of a
// species alike, its impostor too), each its own tone, dark gaps between them; p = object position, n = normal
vec3 leafMass(vec3 albedo, vec3 p, vec3 n) {
  // triplanar (no stretched stripes on the sides), 16 cells per 0.26 → a leaf ≈ 0.016 of the height
  vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
  vec3 q = p / 0.26;
  float f1 = texture(uNoise, q.zy).a * w.x + texture(uNoise, q.xz + 0.37).a * w.y + texture(uNoise, q.xy + 0.71).a * w.z;
  float tone = texture(uNoise, q.xz * 0.5 + q.y * 0.3).g;
  return albedo * mix(0.68, 1.08, smoothstep(0.6, 0.3, f1)) * (0.88 + 0.24 * tone);
}
// a conifer BRANCH PLATE (the frond texture: ft = tone, depth, coverage; s 0 its base … 1 its end): one smooth
// colour, dark by the trunk, lighter out to its spiky end, the end a touch yellower in the sun (a larch's paler gold)
// (tint 0…1 per plate: each its own shade — the references' layered plates catch the light differently)
vec3 frondTone(vec3 albedo, vec4 ft, float s, float tint, float species) {
  albedo *= (0.4 + 0.8 * ft.r) * (0.55 + 0.45 * ft.g) * ${TCOL ? '(0.5 + 0.75 * tint)' : '(0.82 + 0.36 * tint)'};
  return albedo * mix(vec3(1.0), species < 0.5 ? vec3(1.15, 1.12, 0.92) : vec3(1.1, 1.06, 0.95), smoothstep(0.5, 1.0, s) * ${TCOL ? '0.0' : '1.0'});
}
// a leaf CARD's tint (0…1 per card): a little lighter / darker, one card in eight of a birch still yellow-green
vec3 leafTone(vec3 albedo, float tint, float species) {
  if (species < 2.5) return albedo;
  albedo *= 0.9 + 0.18 * fract(tint * 7.13);
  return tint > 0.88 && species < 3.5 ? mix(albedo, vec3(0.42, 0.5, 0.08) * PLANT_VALUE, 0.6) : albedo;
}
// a broadleaf LEAF's light (lt: the leaf texture — each leaf's tone, its depth in the cluster; N: the crown's normal)
// (2026-11-06, the user: the broadleaf "doesn't match our valley" — every leaf its own random brightness, 0.34 … 1.15,
//  drowned the crown's light and shade: the leaves keep their own tones, the dots, but over a third of the range, and
//  the crown's underside darker — a lit top, a shaded underside, the spruce's volume)
vec3 leafLight(vec3 albedo, vec4 lt, vec3 N) {
  return albedo * (0.8 + 0.28 * lt.r) * (0.8 + 0.2 * lt.g) * mix(0.84, 1.04, smoothstep(-0.5, 0.8, N.y));
}
// a birch / aspen TRUNK (h01: up the tree; n: the bark's normal): grey and dark at its foot, white above, the birch's
// dark marks across it in short dashes (2026-11-06: one flat bright white glowed — a stick, not a trunk)
vec3 barkLight(vec3 albedo, float h01, vec3 n) {
  float row = floor(h01 * 46.0), side = floor((atan(n.z, n.x) + 3.1416) * 0.95);
  float k = fract(sin(row * 12.9898 + side * 78.233) * 43758.547), band = fract(h01 * 46.0);
  float mark = step(0.66, k) * smoothstep(0.05, 0.2, band) * smoothstep(0.6, 0.45, band);
  return albedo * mix(0.42, 1.0, smoothstep(0.0, 0.2, h01)) * (1.0 - 0.62 * mark);
}
// the darkest a tree gets inside (its AO's floor): a spruce's dense needles darkest; a larch's thin needles and a
// broadleaf's leaves let the light in
// THE OAK (species 6 — 2026-11-12): the broadleaf geometry made a wide round DOME on a short, stout trunk — the crown
// 1.5× as wide and pulled down a little, the trunk 2.4× as thick below the fork, its limbs spread with the crown
// (2026-11-12, round 2 — up close the crown was big dark OVALS: the whole crown was stretched 1.5× across, and every leaf
//  card with it. Now each card's CENTRE goes where the wide crown puts it (cc: the card's middle, on all its vertices —
//  treeGeometry cardC) and the card keeps its own shape about it, a fifth bigger each way to fill the wider dome: round
//  leaves again.)
vec3 oakShape(vec3 p, float fol, vec3 cc) {
  if (fol < 0.5) {
    if (p.y < 0.33) { p.xz *= 2.4; p.y *= 0.86; }
    else { p.xz *= 1.6; p.y = 0.284 + (p.y - 0.33) * 0.84; }
    return p;
  }
  return vec3(cc.x * 1.5, 0.27 + (cc.y - 0.3) * 0.86, cc.z * 1.5) + (p - cc) * 1.22;
}
float aoFloor(float species) { return species > 2.5 ? 0.4 : species > 0.5 ? 0.36 : 0.22; }
// (the spruce, TCOL — the user, 2026-12-17: "make the gradient stronger like theirs"): the same green by the trunk, the
// branch BRIGHT out at its tip
float aoRamp(float species, float ao) { return species < 0.5 ? mix(0.22, 1.75, pow(ao, 1.35)) : mix(aoFloor(species), 1.15, ao); }
// GRASS-COLOURED TREES (2026-12-17 — the user: "make some trees have grass colour"; their golden trees match their golden
// fields): three spruces in ten, by the tree's own seed, their needles the meadow's green (paint.ts GREEN, the user's
// #59804A field) — a multiplier on the spruce's mid green, so the near tree and its impostor (its tint) agree
${GRASS_TREE_GLSL}
const float LARCH_K = 1.2;   // (2026-12-17 — the user: the golden larch's own colour, "just a bit lighter")
vec3 treeAlbedo(float species, float fol, float j) {
  if (fol < 0.5) {
    if (species > 5.5) return vec3(0.17, 0.11, 0.07);         // the oak: a warm dark brown
    if (species > 2.5) return vec3(0.62, 0.61, 0.57);         // birch / aspen: white bark (a little grey: barkLight)
    return species > 1.5 ? vec3(0.36, 0.33, 0.29) : vec3(0.1, 0.055, 0.03); // (a snag's weathered silver-grey · the spruce's dark brown)
  }
  // (the spruce: the user's OTH reference — a clear deep green; a gold larch; ss2's aspens: gold, orange, red, a few
  //  still green)
  //  (× PLANT_VALUE, paint.ts: the leaves and needles a touch darker; the bark above keeps its own)
  // (2026-11-07, the user: "a darker green to the trees, not the grass" — the spruce ~28 % deeper, the same hue)
  if (species < 0.5) return ${TCOL ? `mix(${SK([0.004, 0.055, 0.022].map((x, i) => x * SPRUCE_K[i]))}, ${SK([0.012, 0.21, 0.08].map((x, i) => x * SPRUCE_K[i]))}, 0.5 + j * 0.35)` : 'mix(vec3(0.022, 0.062, 0.03), vec3(0.078, 0.215, 0.088), 0.5 + j * 0.35)'} * PLANT_VALUE;
  // (the look, round 5: the larch a deeper orange-gold with its tones further apart, the birch a touch deeper — in the
  //  golden hour the pure yellows sat in the tone map's shoulder, flat bright cones)
  if (species < 1.5) return ${TCOL ? `mix(${SK([0.44, 0.18, 0.003].map((x, i) => x * LARCH_C[i]))}, ${SK([0.8, 0.42, 0.008].map((x, i) => x * LARCH_C[i]))}, 0.5 + j * 0.8) * LARCH_K` : LOOK ? 'mix(vec3(0.4, 0.19, 0.03), vec3(0.8, 0.5, 0.085), 0.5 + j * 0.9)' : 'mix(vec3(0.6, 0.33, 0.04), vec3(0.95, 0.66, 0.12), 0.55 + j * 0.4)'} * PLANT_VALUE;
  // (2026-11-06, in the valley's colours: the aspen ORANGE to gold, a deep red-orange only at one end of its range —
  //  the near-pure red was the strongest colour in the valley; the birch a clean gold, not a mustard)
  if (species < 3.5) return ${TCOL ? 'mix(vec3(0.46, 0.19, 0.003), vec3(0.78, 0.4, 0.008), 0.5 + j * 0.8)' : LOOK ? 'mix(vec3(0.58, 0.33, 0.045), vec3(0.86, 0.6, 0.1), 0.5 + j * 0.8)' : 'mix(vec3(0.7, 0.42, 0.05), vec3(0.92, 0.67, 0.11), 0.5 + j * 0.8)'} * PLANT_VALUE;
  if (species < 4.5) return mix(vec3(0.62, 0.15, 0.03), vec3(0.9, 0.5, 0.08), 0.5 + j * 0.9) * PLANT_VALUE;
  if (species > 5.5) return mix(vec3(0.07, 0.19, 0.035), vec3(0.2, 0.36, 0.06), 0.5 + j * 0.8) * PLANT_VALUE; // (the oak: a lush, bright green — the user's Genshin frames)
  return mix(vec3(0.06, 0.15, 0.03), vec3(0.15, 0.26, 0.045), 0.5 + j * 0.8) * PLANT_VALUE; // (the green broadleaf deeper too)
}
`

// THE LOD DISSOLVE (2026-12-08 — a tree changing its detail with distance, near → mid → impostor, swapped whole in one
// frame: a crown's top jumped). Now for LOD_FADE seconds after a change the tree is drawn in BOTH, each keeping the
// pixels the other lets go of — a screen-space dither, so the two never overlap and never leave a hole. Its instance
// says so in its grow (aT1.w, then 1): −(1 + t0) the one coming in, −(3001 + t0) the one going, t0 its start on
// uLodNow's clock (seconds, mod 1000). vKeep: the share of the dither this copy keeps — [lo, hi).
const LOD_GLSL = /* glsl */ `
uniform float uLodNow;
float lodGrow(float g, out vec2 keep) {
  keep = vec2(0.0, 2.0);
  if (g >= 0.0) return g;
  float m = -g, go = step(3000.0, m), t0 = m - 1.0 - 3000.0 * go;
  float f = clamp(mod(uLodNow - t0 + 1000.0, 1000.0) / LOD_FADE, 0.0, 1.0);
  keep = go > 0.5 ? vec2(f, 2.0) : vec2(0.0, f);
  return 1.0;
}
`
// (the dither: interleaved gradient noise — the same in every pass and both copies)
const LOD_KEEP = /* glsl */ `
  { float hd = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (hd < vKeep.x || hd >= vKeep.y) discard; }
`

const VERT = /* glsl */ `
${ATMOS_GLSL}
${SPECIES_GLSL}
${LOD_GLSL}
uniform vec4 uFarGrid;
${SHADOW_GLSL}
in vec4 aT0; // x, y, z, height
in vec4 aT1; // rotation, species, seed, grow
in vec3 leaf; // a broadleaf leaf's disc coordinates + its tint (0 0 0 elsewhere)
in vec3 cardC; // a leaf card's centre (the vertex itself off a card)
uniform vec4 uSee;
uniform vec4 uSeeD;
uniform vec4 uSeeK;
#ifdef TREE_FALL
uniform vec4 uFall; // the fall's direction (x, z), its angle, the tree's scale
#endif
out vec3 vLeaf;
out float vFol;
out vec3 vWorld;
out vec3 vN;
out vec3 vAlb;
out float vAo;
out float vSun;
out float vSpecies;
out float vH;
out vec2 vKeep;
out float vSnow;
${SNOWLAND_GLSL}

void main() {
  float H = aT0.w * lodGrow(aT1.w, vKeep);
  float species = aT1.y;
  vec3 p = position;
  float fol = color.g;
  // a snag: the trunk alone, thick and BROKEN OFF under half the height (not a needle up to the sky), the foliage
  // collapsed away
  if (species > 1.5 && species < 2.5) { p = fol > 0.5 ? vec3(0.0) : vec3(p.x * 2.2, min(p.y, 0.42) * 0.9, p.z * 2.2); }
  if (species > 5.5) p = oakShape(p, fol, cardC);
  // a broadleaf's own crown, from the tree's seed (one geometry, every tree a different outline): its base raised a
  // little (the top kept), its width ×0.8–1.2 — each way its own, an oval from above, not a ball — and its depth
  // ×0.88–1.12 about its middle; and the whole tree LEANS a little (up to ~4°, the foot kept) — 2026-11-06: the one
  // upright egg on a stick, every tree alike, read as a toy beside the spruce
  if (species > 2.5) {
    if (leaf.z > 0.5) {
      float lift = 0.05 * fract(aT1.z * 5.31), tall = 0.88 + 0.24 * fract(aT1.z * 9.13);
      p.y = 0.97 - (0.97 - p.y) * (0.66 - lift) / 0.66;
      p.y = 0.64 + (p.y - 0.64) * tall;
      p.xz *= vec2(0.8 + 0.4 * fract(aT1.z * 13.7), 0.8 + 0.4 * fract(aT1.z * 3.97));
    }
    float la = fract(aT1.z * 21.7) * 6.2832;
    p.xz += vec2(cos(la), sin(la)) * (0.07 * fract(aT1.z * 17.3)) * smoothstep(0.1, 1.0, p.y);
  }
  float c = cos(aT1.x), s = sin(aT1.x);
  vec3 q = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c) * H;
  vec3 n = normal;
  n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
  // wind: the crown sways, more toward the top
  float h01 = color.b;
  float sw = sin(uTime * 1.1 + aT1.z * 31.0) * 0.6 + sin(uTime * 2.3 + aT1.z * 17.0) * 0.25;
  q.xz += vec2(0.8, 0.35) * sw * 0.012 * H * h01 * h01;
#ifdef TREE_FALL
  {
    // turned about its foot, its top toward the fall (the axis: up × the direction)
    vec3 k = normalize(vec3(uFall.y, 0.0, -uFall.x));
    float ca = cos(uFall.z), sa = sin(uFall.z);
    q = (q * ca + cross(k, q) * sa + k * dot(k, q) * (1.0 - ca)) * uFall.w;
    n = n * ca + cross(k, n) * sa + k * dot(k, n) * (1.0 - ca);
  }
#endif
  vWorld = aT0.xyz + q;
  vN = n;
  vLeaf = leaf;
  vFol = fol;
  // THE SEE-THROUGH, per tree: a crown that reaches into the cone (Trees.seeThrough) marks its foliage 2 — only its
  // leaves run the cut, per pixel; every other tree's skip it
  if (fol > 0.5 && uSee.w > 0.0) {
    vec3 qc = aT0.xyz + vec3(0.0, 0.62 * H, 0.0) - uCamPos;
    float rho = 0.5 * H, tc = dot(qc, uSeeD.xyz), pc = sqrt(max(dot(qc, qc) - tc * tc, 0.0));
    if (tc > -rho && tc < uSeeK.y + rho && pc < uSeeK.x * max(tc + rho, 0.0) + rho) vFol = 2.0;
    // (and a crown the camera is in or beside: its leaves at the lens cut — seeKeep — 2026-11-29: on foot by a tree the
    //  screen went dark green)
    if (dot(qc, qc) < (rho + 3.0) * (rho + 3.0)) vFol = 2.0;
  }
  vAo = color.r;
  vH = h01;
  vSpecies = species;
  // THE SNOWLAND (snowland.ts): this tree's share of the snow — a broadleaf only dusted (its gold kept), a snag little
  vSnow = snowObj(aT0.xz, fract(aT1.z * 3.37)) * (species > 2.5 ? 0.6 : species > 1.5 ? 0.4 : 1.0);
  // the species' colour, a little different per tree
  vAlb = treeAlbedo(species, fol, fract(aT1.z * 7.31) - 0.5);
${GRASS_TREES ? '  if (fol > 0.5) vAlb *= grassTree(species, aT1.z);\n' : ''}  // the light where it stands: terrain + tree shadow at the root for the lower crown, open sky toward the top
  float rootSun = sunVisibility(aT0.xz);
  // (a broadleaf's crown starts low — a third of the way up: the shade at the root only for its lowest leaves, or the
  //  whole lower half of every crown sat in its own shadow, a hard dark band under a bright top)
  vSun = mix(rootSun, sunVisibilityTerrain(aT0.xz), species > 2.5 ? smoothstep(0.2, 0.5, h01) : smoothstep(0.25, 0.85, h01));
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${SPECIES_GLSL}
${LEAF_GLSL}
${FROND_GLSL}
in vec3 vLeaf;
in float vFol;
in vec3 vWorld;
in vec3 vN;
in vec3 vAlb;
in float vAo;
in float vSun;
in float vSpecies;
in float vH;
in vec2 vKeep;
in float vSnow;
uniform vec4 uSeeD;
uniform vec4 uSeeK;
${SNOWCAP_GLSL}

// THE SEE-THROUGH (Trees.seeThrough): 1 kept … 0 cut — p inside the cone from the camera to what it follows, in front of
// it (fading out over its last metre or so: the leaves beside the car stay)
float seeKeep(vec3 p) {
  vec3 q = p - uCamPos;
  // (the leaves at the lens — within ~2 m of the camera — cut, faded in over the next metre and a half)
  float near = smoothstep(1.3, 2.8, length(q));
  float t = dot(q, uSeeD.xyz);
  if (t <= 0.0 || t > uSeeK.y) return near;
  float R = uSeeK.x * t;
  float r = sqrt(max(dot(q, q) - t * t, 0.0) / (R * R));
  return min(near, clamp(max(r, smoothstep(uSeeK.z, uSeeK.y, t)) * 4.0 - 3.0, 0.0, 1.0));
}

void main() {
  vec3 N = normalize(vN);
  // a frond's underside (a broadleaf's LEAF CARD has none: lit as the crown's volume, whichever way the card faces —
  // its back half darkened at random was most of the crown's speckle)
  bool card = vLeaf.z > 0.5;
  float under = gl_FrontFacing || card ? 1.0 : ${TCOL ? "0.92" : "0.62"};
  if (!gl_FrontFacing && !card) N.y = ${TCOL ? "N.y" : "-abs(N.y) * 0.4"};
  vec3 V = normalize(uCamPos - vWorld);
  // tips light, the inside of the crown dark; the top of the tree a touch lighter
  vec3 albedo = vAlb * ${TCOL ? "aoRamp(vSpecies, vAo)" : "mix(aoFloor(vSpecies), 1.15, vAo)"} * under * (0.9 + 0.18 * vH);
  ${TCOL ? `// (the user, 2026-12-17: "hide the inside brown thing … they make it look fluffy"): a conifer's trunk INSIDE its crown
  //  takes the crown's own dark core green — brown only below the branches
  if (vFol < 0.5 && vSpecies < 1.5) albedo = mix(albedo * 0.35, treeAlbedo(vSpecies, 1.0, 0.0) * 0.6, smoothstep(0.1, 0.18, vH));` : ''}
  // broadleaf: each LEAF a round disc, its own tone, one in ten still yellow-green
  // a broadleaf LEAF CARD: tiny separate leaves, the gaps between them cut out (the sky shows through); a conifer
  // BRANCH FROND: needle-covered sprigs, the gaps between them cut out (feathery edges, fingered ends)
  // (the cut-out: by the depth pre-pass, or here when there's one pass; the shading pass after the pre-pass never
  //  discards — its EQUAL depth test already keeps only what the pre-pass kept)
  float alpha = 1.0;
  vec4 lt = vec4(1.0), ft = vec4(1.0);
  if (card) lt = leafCard(vLeaf.xy, vLeaf.z);
  if (vLeaf.z < -0.5) ft = frondCard(vLeaf.x, vLeaf.y, -vLeaf.z);
#ifndef TREE_SHADE
  ${LOD_KEEP}
  float cut = card ? lt.a : vLeaf.z < -0.5 ? ft.a : 1.0;
  float keep = vFol > 1.5 ? seeKeep(vWorld) : 1.0; // (the see-through: the foliage of the trees in its cone)
#ifdef A2C
  alpha = clamp((cut - 0.35) / 0.3, 0.0, 1.0) * keep;
  if (alpha < 0.02) discard;
#else
  // (the rim dithered: interleaved gradient noise)
  if (cut < 0.5 || keep < fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
#endif
#endif
#ifdef TREE_DEPTH
  // (the depth pre-pass: the cut-out alone — no early return before the shading below: WebGPU's first shader
  //  compiler rejected the unreachable code and fell back to the slow one)
  gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
#else
  if (card) albedo = leafLight(leafTone(albedo, fract(vLeaf.z) / 0.9, vSpecies), lt, N);
  if (vLeaf.z < -0.5) albedo = frondTone(albedo, ft, vLeaf.x, fract(-vLeaf.z) / 0.9, vSpecies);
  if (vFol < 0.5 && vSpecies > 2.5 && vSpecies < 5.5) albedo = barkLight(albedo, vH, N);
  // THE SNOWLAND (snowland.ts): snow LAID ON the branches — a frond's top face along its middle (its tips and edges green,
  // its underside never), in clumps; a broadleaf crown's top dusted; a trunk none
  if (vSnow > 0.0 && gl_FrontFacing) {
    float along = vLeaf.z < -0.5 ? (1.0 - smoothstep(0.4, 0.8, vLeaf.x)) * (1.0 - smoothstep(0.2, 0.62, abs(vLeaf.y))) : card ? 0.8 : 0.0;
    float sa = vSnow * along * smoothstep(0.45, 0.85, N.y + snowClump(vWorld * 1.7) * 0.4 - (1.0 - vSnow) * 0.3);
    albedo = mix(albedo, SNOW_CAP * 0.92, sa);
  }
#ifdef TREE_SHADE
  alpha = 1.0;
#endif
  vec3 c = shade(albedo, N, V, 0.85, 0.03, mix(0.55, 1.0, vAo), vSun, 0.3);
  c += headlight(albedo, N, vWorld);
  // RAIN DROPLETS on the needles and leaves (2026-11-07, the user: "trees all get white — put some water droplets
  // instead"): small bright beads, sparse, on what faces up, near the camera only (far they'd shimmer)
  if (uWet > 0.02) {
    float dc = length(uCamPos - vWorld);
    if (dc < 32.0) {
      vec4 nz = texture(uNoise, vWorld.xz * 2.7 + vWorld.y * vec2(1.9, -1.3));
      float drop = smoothstep(0.83, 0.9, nz.r * 0.65 + nz.b * 0.35) * uWet * (1.0 - smoothstep(14.0, 32.0, dc)) * smoothstep(-0.2, 0.5, N.y);
      c += (uSunColor * 0.45 * vSun + uAmbSky * 1.1) * drop * 0.4;
    }
  }
  // back-lit by a low sun the needles glow (the larch most)
  float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  c += albedo * uSunColor * back * (vSpecies > 0.5 ? 0.55 : 0.25) * vAo * vSun;
  ${LOOK ? RIM('c', 'vAo') : ''}
  ${TREE_LIT('c', 'N')}
  gl_FragColor = vec4(applyAtmos(c, vWorld), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#endif
}
`

// IMPOSTOR BAKE: the near LOD, unlit — albedo × AO (sqrt-encoded) and the tree-space normal, two targets at once.
const BAKE_VERT = /* glsl */ `
uniform sampler2D uNoise;
${SPECIES_GLSL}
uniform float uSpecies;
in vec3 leaf;
in vec3 cardC;
out vec3 vLeaf;
out float vFol;
out vec3 vP;
out vec3 vN;
out vec3 vAlb;
out float vAo;
out float vH;
void main() {
  vN = normal;
  vP = position;
  vLeaf = leaf;
  vFol = color.g;
  vAo = color.r;
  vH = color.b;
  vAlb = treeAlbedo(uSpecies, color.g, 0.0);
  vec3 p = uSpecies > 5.5 ? oakShape(position, color.g, cardC) : position;
  vP = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`
const BAKE_FRAG = /* glsl */ `
uniform sampler2D uNoise;
${SPECIES_GLSL}
${LEAF_GLSL}
${FROND_GLSL}
uniform float uSpecies;
layout(location = 0) out highp vec4 gAlbedo;
layout(location = 1) out highp vec4 gNormal;
in vec3 vLeaf;
in float vFol;
in vec3 vP;
in vec3 vN;
in vec3 vAlb;
in float vAo;
in float vH;
void main() {
  vec3 N = normalize(vN);
  // (as the tree's own shader: a leaf card has no underside)
  bool card = vLeaf.z > 0.5;
  float under = gl_FrontFacing || card ? 1.0 : ${TCOL ? "0.92" : "0.62"};
  if (!gl_FrontFacing && !card) N.y = ${TCOL ? "N.y" : "-abs(N.y) * 0.4"};
  vec3 albedo = vAlb * ${TCOL ? "aoRamp(uSpecies, vAo)" : "mix(aoFloor(uSpecies), 1.15, vAo)"} * under * (0.9 + 0.18 * vH);
  ${TCOL ? `// (the user, 2026-12-17: "hide the inside brown thing … they make it look fluffy"): a conifer's trunk INSIDE its crown
  //  takes the crown's own dark core green — brown only below the branches
  if (vFol < 0.5 && uSpecies < 1.5) albedo = mix(albedo * 0.35, treeAlbedo(uSpecies, 1.0, 0.0) * 0.6, smoothstep(0.1, 0.18, vH));` : ''}
  if (card) {
    vec4 lt = leafCard(vLeaf.xy, vLeaf.z);
    if (lt.a < 0.5) discard;
    albedo = leafLight(leafTone(albedo, fract(vLeaf.z) / 0.9, uSpecies), lt, N);
  }
  if (vFol < 0.5 && uSpecies > 2.5 && uSpecies < 5.5) albedo = barkLight(albedo, vH, N);
  if (vLeaf.z < -0.5) {
    vec4 ft = frondCard(vLeaf.x, vLeaf.y, -vLeaf.z);
    if (ft.a < 0.5) discard;
    albedo = frondTone(albedo, ft, vLeaf.x, fract(-vLeaf.z) / 0.9, uSpecies);
  }
  gAlbedo = vec4(sqrt(clamp(albedo, 0.0, 1.0)), 1.0);
  gNormal = vec4(normalize(N) * 0.5 + 0.5, vAo);
}
`

// IMPOSTOR: a camera-facing quad showing the baked views either side of this tree's own (its rotation and the camera's
// direction from it — dithered between them, IMP_BLEND), relit with the sun from the baked normal.
const IMP_VERT = /* glsl */ `
${ATMOS_GLSL}
${LOD_GLSL}
${GRASS_TREE_GLSL}
uniform vec4 uFarGrid;
${SHADOW_GLSL}
in vec4 aT0; // x, y, z, height
in vec4 aT1; // rotation, species, seed, grow
out vec2 vCell; // (0…1 across and up the tree's own view in the atlas)
out vec4 vFrame; // the two azimuth columns and the two elevation rows this view lies between
out vec2 vW;     // how far toward the second of each (0: the first alone)
out float vMix;  // 1: mixed (a near impostor, big on the screen), 0: dithered
out vec3 vWorld;
out float vSun;
out float vRot;
out float vSpecies;
out vec3 vTint;
out vec2 vKeep;
out float vSnow;
${SNOWLAND_GLSL}
void main() {
  float H = aT0.w * lodGrow(aT1.w, vKeep);
  vSnow = snowObj(aT0.xz, fract(aT1.z * 3.37)) * (aT1.y > 2.5 ? 0.6 : 1.0); // (the near tree's — the snowland's snow)
  vec3 center = aT0.xyz + vec3(0.0, IMP_CY * H, 0.0);
  vec3 toCam = normalize(uCamPos - center);
  float c = cos(aT1.x), s = sin(aT1.x);
  vec3 dl = vec3(toCam.x * c + toCam.z * s, toCam.y, -toCam.x * s + toCam.z * c); // into the tree's own frame
  float az = atan(dl.x, dl.z);
  if (az < 0.0) az += 6.2831853;
  float el = asin(clamp(dl.y, -1.0, 1.0));
  vMix = 0.0;
#ifdef IMP_BLEND
  vMix = step(length(uCamPos - center), IMP_MIXD);
  // (BLENDED — 2026-12-08: the nearest view alone snapped a tree's crown 30° at once as you went round it, and every
  //  tree at one elevation at once as the plane climbed through 14° or 40°. Now the two views either side, mixed over
  //  the middle IMP_BAND of the step between them; out of it, one view as before)
  float fa = az / 6.2831853 * IMP_NA, a0 = floor(fa);
  float te = el < IMP_EL1 ? (el - IMP_EL0) / (IMP_EL1 - IMP_EL0) : 1.0 + (el - IMP_EL1) / (IMP_EL2 - IMP_EL1);
  te = clamp(te, 0.0, 2.0);
  float e0 = min(floor(te), 1.0);
  vW = clamp((vec2(fa - a0, te - e0) - 0.5) / IMP_BAND + 0.5, 0.0, 1.0);
  float ia = mod(a0, IMP_NA), ie = e0;
  vFrame = vec4(ia, mod(a0 + 1.0, IMP_NA), 0.0, 1.0);
#else
  float ia = mod(floor(az / 6.2831853 * IMP_NA + 0.5), IMP_NA);
  float ie = el < IMP_E1 ? 0.0 : el < IMP_E2 ? 1.0 : 2.0;
  vW = vec2(0.0);
  vFrame = vec4(ia, ia, 0.0, 0.0);
#endif
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  vec3 upv = cross(toCam, right);
  vec3 p = center + right * (position.x * (aT1.y > 5.5 ? IMP_FW_OAK : IMP_FW) * H) + upv * ((position.y - 0.5) * IMP_FH * H);
  float row = (aT1.y < 1.5 ? aT1.y : aT1.y - 1.0) * 3.0 + ie; // (IMP_SPECIES order: 0 1 3 4 5 6)
  vCell = vec2(position.x + 0.5, position.y);
  vFrame.zw += row;
  // (wholly the second view: that one alone — one read, not two)
  if (vW.x >= 1.0) { vFrame.x = vFrame.y; vW.x = 0.0; }
  if (vW.y >= 1.0) { vFrame.z = vFrame.w; vW.y = 0.0; }
  vWorld = p;
  vRot = aT1.x;
  vSpecies = aT1.y;
  vTint = (0.92 + 0.16 * fract(aT1.z * 7.31)) * ${GRASS_TREES ? 'grassTree(aT1.y, aT1.z)' : 'vec3(1.0)'};
  vSun = mix(sunVisibility(aT0.xz), sunVisibilityTerrain(aT0.xz), position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`
const IMP_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
uniform sampler2D uImpAlb;
uniform sampler2D uImpNor;
uniform vec2 uImpSize;
in vec2 vCell;
in vec4 vFrame;
in vec2 vW;
in float vMix;
in vec3 vWorld;
in float vSun;
in float vRot;
in float vSpecies;
in vec3 vTint;
in vec2 vKeep;
in float vSnow;
${SNOWCAP_GLSL}
void main() {
  // (the mip level from the cell's own derivatives — the frame may differ from one pixel to the next below)
  vec2 fr = 1.0 / vec2(IMP_NA, IMP_ROWS);
  vec2 px = vCell * uImpSize * fr;
  float lod = max(0.0, 0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
  // (BLENDED BY DITHER: each pixel takes the view on one side or the other, as often as the blend's weight says — a
  //  screen-space dither, so the two views mix on the screen as the eye sees a blend, and a pixel reads two textures
  //  as before: a true mix's second and third reads cost +0.1–0.17 ms over a town's woods from the air)
  //  — far only: on a near impostor, many pixels high, the two views' needles stippled; there they're MIXED, the second
  //  view read only by the trees between two (IMP_MIXD: few trees, so the reads add nothing measurable)
  vec4 a, nb;
  if (vMix > 0.5) {
    vec2 u1 = (vFrame.xz + vCell) * fr;
    a = textureLod(uImpAlb, u1, lod); nb = textureLod(uImpNor, u1, lod);
    if (vW.x > 0.0) {
      vec2 u2 = (vFrame.yz + vCell) * fr;
      a = mix(a, textureLod(uImpAlb, u2, lod), vW.x); nb = mix(nb, textureLod(uImpNor, u2, lod), vW.x);
    }
    if (vW.y > 0.0) {
      vec2 u3 = (vFrame.xw + vCell) * fr;
      vec4 a3 = textureLod(uImpAlb, u3, lod), n3 = textureLod(uImpNor, u3, lod);
      if (vW.x > 0.0) {
        vec2 u4 = (vFrame.yw + vCell) * fr;
        a3 = mix(a3, textureLod(uImpAlb, u4, lod), vW.x); n3 = mix(n3, textureLod(uImpNor, u4, lod), vW.x);
      }
      a = mix(a, a3, vW.y); nb = mix(nb, n3, vW.y);
    }
  } else {
    float hd = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 uv = (vec2(hd < vW.x ? vFrame.y : vFrame.x, fract(hd + 0.618034) < vW.y ? vFrame.w : vFrame.z) + vCell) * fr;
    a = textureLod(uImpAlb, uv, lod); nb = textureLod(uImpNor, uv, lod);
  }
  // alpha test, corrected by the mip level (mips average the alpha down: far trees would thin out and shimmer)
  float alpha = clamp((a.a * (1.0 + 0.45 * lod) - 0.35) / 0.3, 0.0, 1.0);
  // (the view above this one in the atlas starts with its trunk's foot: blurred down a mip, it showed as a dark dash
  //  over the tree's top — the top texels, as many as the mip blurs across, are left out; the tip stands lower)
  if (vCell.y > 1.0 - (exp2(lod) + 0.5) / (uImpSize.y / IMP_ROWS)) discard;
  if (alpha < 0.02) discard;
  ${LOD_KEEP}
  // (premultiplied by coverage, both targets — see bakeImpostors: divided back, a mip's edge is the tree's own average)
  float cov = max(a.a, 0.004);
  vec4 nn = nb / cov;
  nn.a = min(nn.a, 1.0);
  vec3 n = normalize(nn.rgb * 2.0 - 1.0);
  float c = cos(vRot), s = sin(vRot);
  vec3 N = normalize(vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c));
  vec3 V = normalize(uCamPos - vWorld);
  // (the edge texels mix in the background's meaningless normal: lean them to the crown's silhouette normal —
  //  toward the camera and up — so the outline never darkens)
  N = normalize(mix(normalize(V + vec3(0.0, 1.0, 0.0)), N, smoothstep(0.5, 0.95, a.a)));
  vec3 alb = min(a.rgb / cov, vec3(1.0));
  // (THE GRASS-COLOURED SPRUCES' TINT ON THE NEEDLES ONLY — 2026-12-18, the user: "the trunk of pine look red from far": its
  //  red × 9 lit the baked trunk's brown a bright red; the near tree tints its needles alone. A texel is needles where its
  //  green tops its red — the trunk keeps the tree's own shade (the tint's brightness jitter, its R × 9 not))
  vec3 albedo = alb * alb * mix(vec3(vTint.g), vTint, smoothstep(-0.004, 0.012, alb.g - alb.r));
  // (the snowland's snow as the near tree carries it: on its tiers' tops, the tips green — fewer texels for it here)
  // (its baked normals face up almost everywhere on a spruce: only the flattest, in clumps, and a needle texel — its
  //  green over its red — never wholly, so the far tree keeps the near one's dark green between its white tiers)
  if (vSnow > 0.0) albedo = mix(albedo, SNOW_CAP * 0.92, vSnow * 0.62 * smoothstep(0.78, 0.97, N.y + (texture(uNoise, vCell * vec2(0.55, 1.4) + vRot * 0.37).r - 0.5) * 0.5));
  // (… its clumps read in the tree's own picture, offset per tree: by the world a billboard's texels lie along one line
  //  across the noise — streaks)
  vec3 col = shade(albedo, N, V, 0.85, 0.03, mix(0.55, 1.0, nn.a), vSun, 0.3);
  col += headlight(albedo, N, vWorld);
  float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  col += albedo * uSunColor * back * (vSpecies > 0.5 ? 0.55 : 0.25) * nn.a * vSun;
  ${LOOK ? RIM('col', 'nn.a') : ''}
  ${TREE_LIT('col', 'N')}
  gl_FragColor = vec4(applyAtmos(col, vWorld), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** Deterministic placement from the forest mask, into `out` (TREE_STRIDE numbers a tree): a row of the grid at a
 *  time — it YIELDS after each, so a world built behind another one spreads the work over frames (World.build; ~80 ms
 *  in one go was the longest frame of a crossing's build). */
/** part: 'box' the valley's own (the box, its groves, off its roads), 'out' the outland's woods and parkland alone,
 *  'all' both — the outland's cells each on their own seed, so 'box' then 'out' is 'all' (World.build: the outland's
 *  placed after the game has begun). */
export function* placeTrees(map: MapData, rocks: Rocks, out: number[], part: 'all' | 'box' | 'out' = 'all', rect?: [number, number, number, number]): Generator<void, void, void> {
  const G = 6.5, half = map.half - 50
  const woods = gameParams().get('woods') !== '0'
  // FULLER (2026-12-17 — the user, with Over the Hill frames: "make more trees to feel fuller" — the woods cost ~nothing on
  // the GPU, abq forest / hill / spawn ±0.05 ms with them hidden): the stands wider, the copses and the lone trees more;
  // the outland's the same (below). ?full=0: as before (the A/B).
  const FULL = gameParams().get('full') !== '0'
  const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
  let s = 0x7f4a7c15
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const mk: [number, number, number, number] = [0, 0, 0, 0]
  const hw = map.meta.trails.hw
  const fp = rocks.footprint.image.data as Uint8Array, g = map.inner
  const sp = map.meta.spawn
  // a slow noise: golden larch stands among the spruce
  const vn = (x: number, z: number) => {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi
    const h = (a: number, b: number) => (((Math.imul(a, 374761393) + Math.imul(b, 668265263)) ^ 0x5bd1e995) >>> 0) % 1000 / 1000
    const u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz)
    return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - w) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * w
  }
  // a per-spot hash 0..1 (no rnd() draw: picking a species must not move the trees after it)
  const hash01 = (x: number, z: number) => (((Math.imul(Math.floor(x * 8), 73856093) ^ Math.imul(Math.floor(z * 8), 19349663)) >>> 0) % 1000) / 1000
  // the HIDDEN PLACES' floors stay open (meta.hidden): a flower hollow's meadow clear to its banks, a falls basin's
  // view of its fall clear — no tree on the pool's shore or between the way in and the fall
  const hid = map.meta.hidden ?? []
  const hiddenClear = (x: number, z: number) => hid.some((h) => {
    const dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz)
    if (d > h.r) return false
    if (h.kind === 'meadow') return d < h.r - 6
    const ox = Math.sin(h.open), oz = Math.cos(h.open), along = dx * ox + dz * oz, across = Math.abs(dx * oz - dz * ox)
    return across < 22 || along < -h.r * 0.45
  })
  if (part !== 'out') for (let gz = -half; gz < half; gz += G, yield) {
    for (let gx = -half; gx < half; gx += G) {
      // (jittered past the cell's edges: no rows — a dense grove's cells all hold a tree, and an even grid shows)
      const x = gx + (rnd() * 1.7 - 0.35) * G, z = gz + (rnd() * 1.7 - 0.35) * G
      map.placeMask(x, z, mk)
      const forest = Math.min(1, Math.max(0, (mk[3] - 0.22) / 0.45))
      // (OTH woods are open: clumps and gaps, the ground showing between; lone trees on the meadows — fewer pines:
      //  the user, "no need of that many pine trees")
      const clump = vn(x / 45 + 17, z / 45 - 9)
      // (broadleaf GROVES are dense — OTH ss2: crowns side by side — conifer stands open)
      const groveN = vn(x / 260 + 5, z / 260 - 3)
      // TIGHTNESS (the user: "no need of that many trees — put them near him, at the sides, near the river; I need to
      // feel the tightness like OTH"): the big stands thinner, and clumps where the player IS — round the spawn,
      // lining the tracks (5–26 m off them), along the river banks (14–45 m)
      const td = map.trackDist(x, z), rd = map.riverDist(x, z), sd = Math.hypot(x - sp.x, z - sp.z)
      const clumpS = vn(x / 28 - 3, z / 28 + 21)
      const bands = (td > hw + 3 && td < 26 ? 0.33 * (1 - (td - 5) / 21) : 0) + (rd > 14 && rd < 45 ? 0.34 : 0)
        + (sd < 300 ? 0.52 * (1 - sd / 300) : 0)
      // (a little denser everywhere — the user: "feel a bit denser, but not a lot")
      // WOODS, NOT A SCATTER (2026-11-05, the user: "make it feel full, remove emptiness, without increasing cost"):
      // the trees gathered into STANDS — a stand's core crown to crown, a dark mass with an edge, the ground between
      // open; the even half-filled scatter read as empty — and COPSES of a few on the open meadows (~20 m, where the
      // small noise peaks). ~86 % more trees than the scatter (42.9k, was 23.1k): the farther ones are impostors, which
      // the mid LOD now hands over to sooner and the far rank cull thins sooner (quality.ts) — the same mean frame time,
      // measured (docs/ARCHITECTURE.md "Woods"). `?woods=0`: the old scatter and ranges (A/B).
      const stand = woods ? (FULL ? smooth(0.36, 0.54, clump) : smooth(0.42, 0.58, clump)) : 0
      const copse = woods ? (1 - forest) * smooth(0.62, 0.72, clumpS) * smooth(0.35, 0.6, clump) : 0
      const p = woods
        ? forest * (0.012 + 0.78 * stand) * (groveN > 0.55 ? 1.4 : 1) + bands * Math.max(0, clumpS * 1.6 - 0.42) * 0.85
          + (FULL ? 0.007 : 0.003) + 0.018 * Math.max(0, mk[3] - 0.08) + (FULL ? 0.65 : 0.45) * copse
        : forest * (0.058 + 0.25 * clump) * (groveN > 0.55 ? 2 : 1) + bands * Math.max(0, clumpS * 1.6 - 0.42)
          + 0.005 + 0.034 * Math.max(0, mk[3] - 0.08)
      const r = rnd()
      if (r > p) continue
      if (mk[2] > 0.75 || mk[0] > ROCK_BARE || map.onIsle(x, z)) continue // water / its banks, rock (the lake's island — isle.ts: as the lake it was)
      if (map.rockShown(x, z, mk[0]) > ROCK_BARE) continue // (… and the outland's rock showing in the box's last 300 m — 2026-12-15)
      if (map.trailDist(x, z) < hw + 3 || map.roadEdge(x, z) < 3) continue   // (… and the roads of the road field — the ways, the joins: ways.ts)
      if ((x - sp.x) ** 2 + (z - sp.z) ** 2 < 16 * 16) continue
      if (hiddenClear(x, z)) continue
      const gi = Math.round((x - g.origin) / g.step), gj = Math.round((z - g.origin) / g.step)
      if (fp[gj * g.n + gi] > 40) continue // a boulder
      const y = map.height(x, z)
      const sl = Math.hypot(map.height(x + 3, z) - map.height(x - 3, z), map.height(x, z + 3) - map.height(x, z - 3)) / 6
      if (sl > 0.85) continue
      // conifer stands and broadleaf groves by a slow noise (about half each); in a grove birch / aspen / green
      // (by the river and round the spawn mostly broadleaf: birch and aspen line the water in OTH)
      // (and round the spawn a few PINE clumps among them — the user: "add some pines near")
      const pines = sd < 320 && vn(x / 55 + 31, z / 55 - 13) > 0.6
      const broad = !pines && groveN + (rnd() - 0.5) * 0.3 + (forest < 0.2 ? 0.25 : 0) + (rd < 45 ? 0.3 : 0) + (sd < 260 ? 0.15 : 0) > 0.55
      let species: number
      if (broad) {
        const k = vn(x / 120 - 7, z / 120 + 11) + (rnd() - 0.5) * 0.5
        species = k < 0.4 ? 3 : k < 0.86 ? 4 : 5 // (gold 40 %, red / orange 45 %, a few still green)
      } else {
        const larch = vn(x / 230, z / 230) + (rnd() - 0.5) * 0.45 > 0.6 ? 1 : 0
        species = rnd() < 0.05 ? 2 : pines && rnd() < 0.8 ? 0 : larch
      }
      // 80 % PINES (the user: "reduce other trees count and increase our pine tree — 80 % pine, 20 % other"): a green
      // spruce everywhere but in small groves (~60 m) of the rest, a fifth of the trees (0.7: measured on the placed
      // trees); there a tree keeps the species picked above (a spruce turns golden larch).
      // (the picks above still run: the same rnd() draws, so every tree stands where it did)
      const other = vn(x / 60 - 23, z / 60 + 41) + (hash01(x + 0.37, z + 0.11) - 0.5) * 0.3 > 0.7
      if (!other) species = 0
      else if (species === 0) species = 1
      // (the look, round 5 — the user's forest-track frame: gold BIRCHES and aspens stand among the spruce along a track.
      //  One spruce in five within 30 m of one turns — a hash picks it, no rnd() draw: no tree moves, none is added)
      if (LOOK && TBIRCH && species === 0 && td < 30 && hash01(x - 0.19, z + 0.57) < 0.2) species = hash01(x + 0.43, z - 0.31) < 0.7 ? 3 : 4
      // (a broadleaf 8–16.5 m — 2026-11-06: at 7–15 m beside the spruce, up to 36 m, the groves read as toys)
      let H = family(species) === 1 ? (8 + 8.5 * Math.pow(rnd(), 0.8)) * (0.85 + 0.15 * forest) : (6 + 15 * Math.pow(rnd(), 0.8)) * (0.75 + 0.25 * forest)
      // BIG PINES (a size, not a tree more — the vertices are the same): a stand's spruce a little taller toward its
      // core (no more: the cost is fill — a dense stand's near crowns), and one spruce in ~9 an old giant of 26–36 m — the
      // scale the hills are read by
      if (woods && species === 0) {
        H *= 1 + 0.12 * stand
        if (hash01(x + 0.71, z - 0.29) < 0.11) H = Math.max(H, 26 + 10 * hash01(x - 0.53, z + 0.17))
      }
      out.push(x, y - 0.3, z, H, rnd() * Math.PI * 2, species, rnd(), rnd())
    }
  }
  // THE GROVES (Groves.ts — 2026-11-07, the user: "some places with a group of trees, 5–10 together, and bushes, like a
  //  natural place"): after the rest, each on its own seed — no tree above moves
  if (part !== 'out') for (const gv of grovesOf(map, rocks)) {
    for (const [x, z, h, species] of gv.trees) {
      const k = hash01(x + 0.13, z - 0.41)
      out.push(x, map.height(x, z) - 0.3, z, h, k * Math.PI * 2, species, hash01(x - 0.27, z + 0.61), hash01(x + 0.83, z + 0.07))
    }
  }
  // (the outland's roads run a little way into the box, to its own tracks — scripts/oth/wilds.py: no tree stands on
  //  one. Taken off AFTER the box's placement, so its one shared random sequence is as it was: no other tree moves)
  // (… nor in a NARROW WAY — paths.ts: 1.4 m clear of its edge, the crowns still meeting over it)
  if (part !== 'out' && map.roadHalf > 1) {
    // (… nor over the start's yard, before the chooser's camera — start.ts `base`)
    const B = START_SPOTS[map.meta.id]?.base, on = !!B && gameParams().get('base') !== '0'
    const bx = on ? B.x - Math.sin(B.heading) * 6 : 0, bz = on ? B.z - Math.cos(B.heading) * 6 : 0
    let w = 0
    for (let k = 0; k < out.length; k += 8) {
      if (on && (out[k] - bx) ** 2 + (out[k + 2] - bz) ** 2 < 14.5 * 14.5) continue
      if (map.roadEdge(out[k], out[k + 2]) < 2.2 || map.pathEdge(out[k], out[k + 2]) < 1.4) continue
      if (w !== k) for (let c = 0; c < 8; c++) out[w + c] = out[k + c]
      w += 8
    }
    out.length = w
  }
  // (the pines behind the start's workshop — start.ts `base`; after the box's own: no tree above moves)
  const SB = part !== 'out' && gameParams().get('base') !== '0' ? START_SPOTS[map.meta.id]?.base : undefined
  for (const [x, z, H] of SB?.pines ?? []) out.push(x, map.height(x, z) - 0.3, z, H, hash01(x, z) * Math.PI * 2, 0, hash01(x + 0.3, z), hash01(x, z + 0.7))
  // THE LAKE'S ISLAND'S TREES (isle.ts isleTrees — 2026-12-05, the user: "add some trees in the island"): after the box's
  // own, each spot hashed — no tree above moves (?isle=0: none)
  const isle = isleOf(map.meta.id)
  if (part !== 'out' && isle && map.onIsle(isle.x, isle.z)) {
    for (const [x, z, H, sp, rot, seed, rank] of isleTrees(isle, map.meta.water.lake.level, map.meta.outland?.trails?.hw ?? hw)) out.push(x, map.height(x, z) - 0.3, z, H, rot, sp, seed, rank)
  }
  // THE OUTLAND'S WOODS (2026-11-10 — the playable land beyond the box, MapData.play; scripts/oth/outland.py): no forest
  // mask out there, so the land itself says where: STANDS (a slow noise picks the wooded country, a faster one the
  // stands in it) on the valley floors and the lower flanks, thinning from 420 m and gone by 640 m (the tree line: the
  // ranges stand bare above it), never on a slope a tree couldn't hold. Spruce, with larch stands and — low down —
  // broadleaf groves. An 11 m grid (the box's is 6.5): ~1.1 M cells, each on its own seed, most turned away by the
  // noises alone before the ground is asked. The tiles (64 m) keep the frame's cost to what is near.
  if (part !== 'box' && map.play > map.half + 100) {
    const GO = 11, ho = map.play - 60, hb = map.half - 50
    // MORE WOODS (2026-11-12, the user after playing it: "make it congested, not a big plain place … check out the initial
    // place for that" — the valley's box is forest with clearings; the outland was clearings with a few stands): the
    // wooded country starts lower on the slow noise (0.14, was 0.34: most of the land, not a third), its thinnest
    // cells hold more (0.13 of them a tree, was 0.03), and the open country takes a grove in more of its cells.
    // ?woods=0: as it was (the A/B).
    const WOODS = gameParams().get('woods') !== '0', R0 = WOODS ? 0.14 : 0.34, R1 = WOODS ? 0.42 : 0.6, THIN = WOODS ? 0.13 : 0.03
    // THE OUTLAND AS THE VALLEY (2026-11-17, the user: "some places look boring — make them look like the main valley"):
    // measured against the box (trees / km², the gold share), the outland had two thirds of its trees and half of them
    // gold — larch stands, birch and aspen groves. Now the valley's own rules: as many trees (the stands' cells fuller,
    // the thin country thicker), 80 % spruce (the user's rule for the valley: "80 % pine, 20 % other" — the same slow
    // noise picks the 20 %), and the parkland's groves mostly spruce, as the valley's are. ?oveg=0: as it was (the A/B).
    const OROADS = gameParams().get('oroads') !== '0'
    const OGROUPS = gameParams().get('ogroups') !== '0', GROUP_P = 0.25
    const OVEG = gameParams().get('oveg') !== '0', THIN2 = OVEG ? (FULL ? 0.48 : 0.36) : THIN, STAND2 = OVEG ? (FULL ? 1.5 : 1.2) : 0.6
    // (clear of the outland's places — the ranger towers — and of the gorge bridges' ends)
    const keepOff: [number, number, number][] = [...(map.meta.landmarks ?? []).filter((l) => Math.abs(l.x) > map.half || Math.abs(l.z) > map.half).map((l) => [l.x, l.z, 18] as [number, number, number]),
      ...(map.meta.bridges ?? []).flatMap((b) => (Math.abs(b.x0) > map.half || Math.abs(b.z0) > map.half ? [[b.x0, b.z0, 12], [b.x1, b.z1, 12]] as [number, number, number][] : [])),
      // (… the boulder field and the bog are open ground)
      ...(map.meta.outland?.zones ?? []).flatMap((Z) => (Z.kind === 'rocks' ? [[Z.x, Z.z, Z.r * 1.1]] : Z.kind === 'bog' ? [[Z.x, Z.z, Z.r * 0.85]] : []) as [number, number, number][]),
      // (… and of the wilds' places: the World Tree stands alone on its hill — 260 m clear since 2026-12-10, the woods
      //  and its rock field closer: "it feels empty there" —, the crater's floor is a meadow, the arch's feet are bare)
      ...(map.meta.outland?.places ?? []).flatMap((q) => (q.kind === 'worldtree' ? [[q.x, q.z, 0.82 * (q.h ?? 150)]] : q.kind === 'crater' ? [[q.x, q.z, (q.floor ?? 170) + 20]] : q.kind === 'arch' ? [[q.x, q.z, 42]] : q.kind === 'view' ? [[q.x, q.z, 22]] : []) as [number, number, number][])]
    // (… in a grid of 64 m cells, each disc in every cell it reaches — 2026-12-06: every tree tested against all of them
    //  was the most of the outland's placing, on a phone's CPU minutes of it. The same test, the same trees)
    const KC = 64, kGrid = new Map<number, [number, number, number][]>()
    for (const d of keepOff) {
      for (let i = Math.floor((d[0] - d[2]) / KC); i <= Math.floor((d[0] + d[2]) / KC); i++) for (let j = Math.floor((d[1] - d[2]) / KC); j <= Math.floor((d[1] + d[2]) / KC); j++) {
        const k = (i + 4096) * 8192 + (j + 4096), l = kGrid.get(k)
        if (l) l.push(d); else kGrid.set(k, [d])
      }
    }
    const keptOff = (x: number, z: number): boolean => {
      const l = kGrid.get((Math.floor(x / KC) + 4096) * 8192 + Math.floor(z / KC) + 4096)
      if (l) for (const [kx, kz, kr] of l) if ((x - kx) ** 2 + (z - kz) ** 2 < kr * kr) return true
      return false
    }
    // (a yield every 24 cells, not only at a row's end: a row is ~1 100 cells, 15–35 ms on a phone's CPU — the outland
    //  is placed after the start, a slice a frame: World.outlandJob)
    // (TILES — World.outlandJob, 2026-12-06: `rect` [x0, z0, x1, z1] — only the cells whose corner is in it; each cell
    //  its own seed, so a tile's trees are the same whatever order the tiles are placed in)
    const rowsIn = (G0: number): [number, number] => {
      const n = Math.ceil((2 * ho) / G0 - 1e-9)
      return rect ? [Math.max(0, Math.ceil((rect[1] + ho) / G0 - 1e-9)), Math.min(n, Math.ceil((rect[3] + ho) / G0 - 1e-9))] : [0, n]
    }
    let cells = 0
    const [j0, j1] = rowsIn(GO)
    for (let j = j0, gz = -ho + j0 * GO; j < j1; j++, gz = -ho + j * GO, yield) for (let gx = -ho; gx < ho; gx += GO) {
      if (rect && gx >= rect[2]) break
      if (gx > -hb && gx < hb && gz > -hb && gz < hb) { gx = hb; continue }       // (the box: placed above)
      if (rect && gx < rect[0]) continue
      if (++cells % 24 === 0) yield   // (24, not 96 — 2026-12-06: 96 cells of groups were up to 22 ms at ×4 CPU, the job's budget 3)
      const region = vn(gx / 420 + 7.3, gz / 420 - 2.1)
      if (region < R0) continue
      const stand = smooth(0.44, 0.6, vn(gx / 58 - 11, gz / 58 + 4))
      let q = cellSeed(Math.round(gx), Math.round(gz), 91)
      const r1 = () => ((q = (Math.imul(q ^ (q >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
      // GROUPS (2026-11-17, the user: "instead of randomly putting each tree, make groups of 3–6 trees at some places —
      // single trees and groups as well, so it feels natural"): a quarter of the cells that take a tree take a GROUP —
      // 3–6 of one kind standing together 3–7 m apart, the tallest in the middle — the rest a lone tree. The cells' odds
      // lowered by the groups' extra trees: as many trees as before. ?ogroups=0: every cell its one tree (the A/B).
      const pw = smooth(R0, R1, region) * (THIN2 + STAND2 * stand) / (OGROUPS ? 1 + GROUP_P * 3.5 : 1)
      if (r1() > pw) continue
      // one tree at (x, z), its height × hK; its kind given (a group's) or picked here — the kind it took, or −1 (none)
      const plant = (x: number, z: number, hK: number, given: number): number => {
        if (keptOff(x, z)) return -1
        if (map.roadEdge(x, z) < 4.0 || map.pathEdge(x, z) < 1.4) return -1          // (off the outland's roads, and their verges — and the narrow ways)
        // (… and CLEARINGS along them — 2026-11-17, the outland as the valley: the woods walled both verges twice as often
        //  as the valley's tracks; now stretches where the road runs out in the open, a slow noise along it. ?oroads=0)
        if (OROADS && map.roadEdge(x, z) < 7.9 && vn(x / 85 + 13.7, z / 85 - 6.1) > 0.56) return -1
        if (rocks.onCrag(x, z, 1.5)) return -1                                        // (… and the crags, the ledges: Rocks.ts)
        if (OVEG && map.onOutlandRock(x, z, ROCK_BARE)) return -1                            // (… and the knolls' bare caps: mapPrep.outlandRock)
        const y = map.height(x, z)
        if (map.lakeShore(x, z, y, 0.6)) return -1   // (not in a lake, nor on its wet shore)
        if (y > 640 || r1() < (y - 420) / 220) return -1
        const sl = Math.hypot(map.height(x + 5, z) - map.height(x - 5, z), map.height(x, z + 5) - map.height(x, z - 5)) / 10
        if (sl > 0.6) return -1
        const low = y < 270 && vn(x / 150 + 3, z / 150 + 9) > 0.62
        let species = low ? (r1() < 0.5 ? 3 : 4) : vn(x / 230, z / 230) > 0.66 ? 1 : r1() < 0.03 ? 2 : 0
        // (the valley's 80 / 20: a spruce everywhere but in the slow noise's groves of the rest — a hash, no draw)
        if (OVEG) {
          const other = vn(x / 60 - 23, z / 60 + 41) + (hash01(x + 0.37, z + 0.11) - 0.5) * 0.3 > 0.76   // (0.76: the parkland's groves and the roads' birches are the rest of the 20 %)
          if (!other) species = 0
          else if (species === 0) species = low ? 6 : 1
        }
        // (the look, round 5: birches and aspens among the spruce along a road, as along the box's tracks — its own cell's seed)
        // (… one in twelve with OVEG: the outland's roads are many, and a fifth of their spruce made a gold avenue of each)
        if (LOOK && TBIRCH && species === 0 && map.roadEdge(x, z) < 30 && hash01(x - 0.19, z + 0.57) < (OVEG ? 0.08 : 0.22)) species = hash01(x + 0.43, z - 0.31) < 0.7 ? 3 : 4
        if (given >= 0) species = given
        let H = family(species) === 1 ? 8 + 8.5 * Math.pow(r1(), 0.8) : (7 + 15 * Math.pow(r1(), 0.8)) * (0.8 + 0.2 * stand)
        if (species === 0 && r1() < 0.1 && hK >= 1) H = Math.max(H, 26 + 10 * r1())
        out.push(x, y - 0.3, z, H * hK, r1() * Math.PI * 2, species, r1(), r1())
        return species
      }
      const x = gx + (r1() * 1.6 - 0.3) * GO, z = gz + (r1() * 1.6 - 0.3) * GO
      if (!OGROUPS || r1() >= GROUP_P) { plant(x, z, 1, -1); continue }
      // a group: the middle one first (its kind the group's — now and then one of another among them), the rest round it
      const kind = plant(x, z, 1.12, -1)
      if (kind < 0) continue
      const placed: [number, number][] = [[x, z]]
      for (let i = 0, n = 2 + Math.floor(r1() * 4), tries = 0; i < n && tries < n * 4; tries++) {
        const a = r1() * Math.PI * 2, d = 3.2 + r1() * 3.8, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d
        if (placed.some(([qx, qz]) => (qx - px) ** 2 + (qz - pz) ** 2 < 3.2 * 3.2)) continue
        const sp = r1() < 0.15 ? (kind === 0 ? 6 : 0) : kind   // (a spruce group's odd one a green oak: the gold stays the valley's share)
        if (plant(px, pz, 0.72 + 0.22 * r1(), sp) >= 0) placed.push([px, pz])
        i++
      }
    }
    // THE PARKLAND (2026-11-12, the user's Genshin Impact frames: "just an empty place … we need naturality, beauty like
    // this"): the open country between the stands was bare grass to the hills. Now, every ~110 m cell its own seed —
    // likelier where there's no stand (the region noise low) — a GROVE of round broadleaf trees (green, or birch gold,
    // or aspen orange, 4–9 together, the tallest in the middle) or a LONE BIG TREE standing out on the meadow (the eye
    // always has one to go to). Off the roads (8 m), the lakes, the slopes a tree couldn't hold, the places. The groves'
    // middles are kept (parklandOf) — the bushes ring their feet (Bushes.ts). ?park=0: none (the A/B).
    // (a tile's groves added to those placed before — parklandOf: the bushes ring them)
    const park: [number, number, number][] = rect ? (PARK.get(map) ?? []) : []
    PARK.set(map, park)
    if (gameParams().get('park') !== '0') {
      const PG = 72
      const [p0, p1] = rowsIn(PG)
      for (let j = p0, gz = -ho + p0 * PG; j < p1; j++, gz = -ho + j * PG, yield) for (let gx = -ho; gx < ho; gx += PG) {
        if (rect && gx >= rect[2]) break
        if (gx > -hb && gx < hb && gz > -hb && gz < hb) { gx = hb; continue }
        if (rect && gx < rect[0]) continue
        if (++cells % 24 === 0) yield
        let q = cellSeed(Math.round(gx), Math.round(gz), 97)
        const r1 = () => ((q = (Math.imul(q ^ (q >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
        const region = vn(gx / 420 + 7.3, gz / 420 - 2.1)
        if (r1() > (WOODS ? (region < R0 ? 0.9 : 0.5) : region < 0.34 ? 0.78 : 0.34)) continue
        const cx = gx + (0.1 + 0.8 * r1()) * PG, cz = gz + (0.1 + 0.8 * r1()) * PG
        const ok = (x: number, z: number) => {
          if (keptOff(x, z) || map.roadEdge(x, z) < 6.5 || map.pathEdge(x, z) < 1.4 || rocks.onCrag(x, z, 2)) return null
          // (never on the rock the ground paints — 2026-12-15, the user's picture by Stag Ridge Lookout: "no tree should be
          //  on rock" — the groves climb to ~37°, the outland's rock starts at ~14° and on the heights: the check the
          //  woods above have was missing here)
          if (OVEG && map.onOutlandRock(x, z, ROCK_BARE)) return null
          const y = map.height(x, z)
          if (y > 760 || map.lakeShore(x, z, y, 0.8)) return null
          // (up the hillsides too — half the outland is over 23°, and that was where it stood bare: to ~37°)
          if (Math.hypot(map.height(x + 4, z) - map.height(x - 4, z), map.height(x, z + 4) - map.height(x, z - 4)) / 8 > 0.75) return null
          return y
        }
        if (ok(cx, cz) === null) continue
        // (on a hillside: smaller groups, a lone tree more often)
        const hill = Math.hypot(map.height(cx + 6, cz) - map.height(cx - 6, cz), map.height(cx, cz + 6) - map.height(cx, cz - 6)) / 12 > 0.42
        const kind = r1(), lone = kind < (hill ? 0.45 : 0.28)
        // (the grove's species: mostly OAK — the round green dome; birch gold; aspen orange — one or two of another among them)
        // (… and the valley's groves are mostly spruce: over half of them now, a third oak, the rest birch and aspen)
        const m0 = kind < 0.2 ? (r1() < 0.7 ? 6 : 3) : kind < 0.62 ? 6 : kind < 0.88 ? 3 : 4
        const main = OVEG ? (kind < 0.55 ? 0 : kind < 0.85 ? 6 : kind < 0.94 ? 3 : 4) : m0, other = OVEG ? (main === 0 ? 6 : 0) : main === 6 ? 3 : 6
        const n = lone ? 1 + (r1() < 0.35 ? 1 : 0) : hill ? 2 + Math.floor(r1() * 3) : 4 + Math.floor(r1() * 6)
        const placed: [number, number][] = []
        for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
          const a = r1() * Math.PI * 2, d = i === 0 ? 0 : 3.5 + r1() * (lone ? 6 : 4 + n * 1.2)
          const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d
          if (placed.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 5.2 * 5.2)) continue
          const y = ok(x, z)
          if (y === null) continue
          placed.push([x, z]); i++
          const sp = r1() < 0.22 ? other : main
          const H = (lone ? 14 + 5 * r1() : (i === 1 ? 13 : 8.5) + 5 * r1()) * (sp === 6 ? 0.9 : 1)
          out.push(x, y - 0.3, z, H, r1() * Math.PI * 2, sp, r1(), r1())
        }
        if (placed.length) park.push([cx, cz, lone ? 6 : 6 + n * 1.3])
      }
    }
  }
  // THE WETLANDS' ISLANDS WOODED (2026-12-13 — the user: "in the land between those watery places add trees, so that I can
  //  use the winch to escape"): a tree on most islands and banks between the pools — a winch's knot within a rope's
  //  reach of anyone stuck in one. Last of all, each spot hashed (no rnd() draw): no tree above moves. A 14 m grid over
  //  the wetland zone; dry ground 1.5 m clear of the water all round; off the roads, the rock, the steep.
  yield* wetIsleTrees(map, out, part, rect)
  // THE ROADS' PLACES — their trees (narrows.ts, 2026-12-17 — the user's Over the Hill frames): FOREST — spruce and
  // golden larch standing right at the track's edge, two rows, the car squeezing between trunks; BURNT — a stand of
  // dead grey trees (the snag) over the slope the track crosses. Last of all, each hashed (no rnd() draw): no tree above
  // moves. A stand belongs to the tile its spot lies in.
  yield* roadWoods(map, out, part, rect)
}
function* roadWoods(map: MapData, out: number[], part: 'all' | 'box' | 'out', rect?: [number, number, number, number]): Generator<void, void, void> {
  if (!ROAD_PLACES_ON) return
  const half = map.half, play = map.play - 80, hw = map.meta.trails.hw
  const h01 = (x: number, z: number, k: number) => ((((Math.imul(Math.floor(x * 3) + k * 7919, 73856093) ^ Math.imul(Math.floor(z * 3) - k * 104729, 19349663)) >>> 0) % 10007) / 10007)
  const mk: [number, number, number, number] = [0, 0, 0, 0]
  const [rx0, rz0, rx1, rz1] = rect ?? (part === 'box' ? [-half, -half, half, half] : [-play, -play, play, play])
  const ok = (x: number, z: number): number | null => {
    if (Math.max(Math.abs(x), Math.abs(z)) > play) return null
    if (map.trailDist(x, z) < hw + 1.2 || map.roadEdge(x, z) < 1.2 || map.pathEdge(x, z) < 1) return null
    if (map.waterAt(x, z) !== null || map.drowned(x, z)) return null
    if (Math.hypot(map.height(x + 3, z) - map.height(x - 3, z), map.height(x, z + 3) - map.height(x, z - 3)) / 6 > 0.75) return null
    if (Math.abs(x) < half && Math.abs(z) < half) { map.placeMask(x, z, mk); if (map.rockShown(x, z, mk[0]) > ROCK_BARE || mk[2] > 0.75) return null }
    else if (map.onOutlandRock(x, z, ROCK_BARE)) return null
    return map.height(x, z)
  }
  let n = 0
  for (const P of yield* roadPlacesBy(map)) {
    if (P.kind !== 'forest' && P.kind !== 'burnt') continue
    // (the burnt stands OFF — 2026-12-17: the snag drew as short white stumps, not a burnt wood; ?burnt=1 brings them)
    if (P.kind === 'burnt' && gameParams().get('burnt') !== '1') continue
    const inBox = Math.abs(P.cx) < half && Math.abs(P.cz) < half
    if ((part === 'box' && !inBox) || (part === 'out' && inBox)) continue
    if (P.cx < rx0 || P.cx >= rx1 || P.cz < rz0 || P.cz >= rz1) continue
    if (++n % 16 === 0) yield
    const { cx, cz, ux, uz } = P, w = P.hw
    if (P.kind === 'forest') {
      const len = 40 + 40 * h01(cx, cz, 1)
      for (let a = -len / 2, i = 0; a < len / 2; a += 4.2 + 2.8 * h01(cx + a, cz, 2), i++) for (const side of [-1, 1]) for (const row of [0, 1]) {
        const k = h01(cx + a * 1.3, cz + side * 7 + row * 3, 3)
        if (row === 1 && k > 0.7) continue
        const off = row === 0 ? w + 1.5 + 2.2 * k : w + 6 + 4 * k, sl = (h01(cx, cz + a, 4 + row) - 0.5) * 2.5
        const x = cx + ux * (a + sl) - uz * off * side, z = cz + uz * (a + sl) + ux * off * side
        const y = ok(x, z)
        if (y === null) continue
        const q = h01(x, z, 6), sp = q < 0.6 ? 0 : 1
        out.push(x, y - 0.3, z, (sp === 0 ? 11 : 10) + 7 * h01(x, z, 7), h01(x, z, 8) * Math.PI * 2, sp, h01(x, z, 9), h01(x, z, 10))
      }
    } else {
      // (the burnt stand: 25–45 bare trunks over ~±55 m along the way, out to ~45 m either side)
      const m = 25 + Math.floor(20 * h01(cx, cz, 11))
      for (let i = 0; i < m; i++) {
        const a = (h01(cx + i, cz, 12) - 0.5) * 110, side = h01(cx, cz + i, 13) < 0.5 ? -1 : 1, off = w + 2 + 43 * Math.pow(h01(cx - i, cz, 14), 0.8)
        const x = cx + ux * a - uz * off * side, z = cz + uz * a + ux * off * side
        const y = ok(x, z)
        if (y === null) continue
        out.push(x, y - 0.3, z, 9 + 8 * h01(x, z, 15), h01(x, z, 16) * Math.PI * 2, 2, h01(x, z, 17), h01(x, z, 18))
      }
    }
  }
}
function* wetIsleTrees(map: MapData, out: number[], part: 'all' | 'box' | 'out', rect?: [number, number, number, number]): Generator<void, void, void> {
  if (gameParams().get('wettrees') === '0') return
  const G = 14, half = map.half, play = map.play - 80, hw = map.meta.trails.hw
  const h01 = (x: number, z: number, k: number) => ((((Math.imul(Math.floor(x) + k * 7919, 73856093) ^ Math.imul(Math.floor(z) - k * 104729, 19349663)) >>> 0) % 10007) / 10007)
  const mk: [number, number, number, number] = [0, 0, 0, 0]
  // (a tile at the map's edge runs to ±1e9 — World.outlandJob: held to the playable land)
  const [rx0, rz0, rx1, rz1] = rect ?? (part === 'box' ? [-half, -half, half, half] : [-play, -play, play, play])
  const x0 = Math.max(-play, rx0), z0 = Math.max(-play, rz0), x1 = Math.min(play, rx1), z1 = Math.min(play, rz1)
  for (let gz = Math.ceil(z0 / G) * G; gz < z1; gz += G, yield) for (let gx = Math.ceil(x0 / G) * G; gx < x1; gx += G) {
    const inBox = Math.abs(gx) < half && Math.abs(gz) < half
    if ((part === 'box' && !inBox) || (part === 'out' && inBox)) continue
    // (in a wetland, or on an ISLAND — 2026-12-13: a marsh lies level, its higher ground an island with the zone taken
    //  out — water within 10 m of it)
    const inMarsh = marshK(gx, gz) > 0.3
    if (!inMarsh && map.wetZone(gx, gz) < 0.3 && !(map.drowned(gx + 10, gz) || map.drowned(gx - 10, gz) || map.drowned(gx, gz + 10) || map.drowned(gx, gz - 10))) continue
    // (GREYWATER MARSH — 2026-12-17, the user's video: dark spruce and green broadleaf, thicker there — up to two a cell
    //  on its land, "to look fuller"; its DEAD TREES are MarshBuild.ts's, never the pine snag)
    for (let t = 0; t < (inMarsh ? 2 : 1); t++) {
    if (h01(gx + t * 5.3, gz, 1) > (inMarsh ? (t ? 0.55 : 0.92) : 0.55)) continue
    const x = gx + (h01(gx + t * 5.3, gz, 2) - 0.5) * G * 0.9, z = gz + (h01(gx, gz + t * 5.3, 3) - 0.5) * G * 0.9
    if ((map.drowned(x, z) || map.drowned(x + 1.5, z) || map.drowned(x - 1.5, z) || map.drowned(x, z + 1.5) || map.drowned(x, z - 1.5))) continue
    if (map.trailDist(x, z) < hw + 3 || map.roadEdge(x, z) < 3 || map.pathEdge(x, z) < 2) continue
    if (Math.hypot(map.height(x + 3, z) - map.height(x - 3, z), map.height(x, z + 3) - map.height(x, z - 3)) / 6 > 0.5) continue
    if (inBox) { map.placeMask(x, z, mk); if (map.rockShown(x, z, mk[0]) > ROCK_BARE || mk[2] > 0.75) continue }
    else if (map.onOutlandRock(x, z, ROCK_BARE)) continue   // (the outland's rock too — 2026-12-15: it had no check)
    // (the marsh's own trees: birch and aspen — gold, orange — and alder-green oak; a spruce now and then)
    const k = h01(x, z, 4), sp = inMarsh ? (k < 0.6 ? 0 : 6) : k < 0.35 ? 3 : k < 0.6 ? 4 : k < 0.85 ? 6 : 0
    const H = (sp === 0 ? 9 : 7.5) + 6 * h01(x, z, 5)
    out.push(x, map.height(x, z) - 0.3, z, H, h01(x, z, 6) * Math.PI * 2, sp, h01(x, z, 7), h01(x, z, 8))
    }
  }
}
/** The parkland's groves (x, z, reach) — Trees.placeTrees makes them, Bushes.placeBushes rings them. */
const PARK = new WeakMap<MapData, [number, number, number][]>()
export function parklandOf(map: MapData): [number, number, number][] { return PARK.get(map) ?? [] }
