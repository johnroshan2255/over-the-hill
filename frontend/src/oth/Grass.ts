import { FADE_HW, STRIP_COVER_GLSL } from './Airstrips'
import { SEA_BOX, SEA_LEVEL } from './lakeland'
import * as GFX from './gfx'
import { lodEye } from './LodEye'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere, LOOK } from './Atmosphere'
import type { MapData } from './MapData'
import { PAINT_GLSL } from './paint'
import type { Tier } from './quality'
import { HEIGHT_GLSL, ROAD_GLSL, SHAPE_GLSL, rimDefines, shapeDefines, terrainShader, type Terrain } from './Terrain'
import { SHADOW_GLSL } from './TerrainShadow'
import { PAVE_FRAME_GLSL } from './paveTex'
import { NFAR_DECL, ocropDefines } from './ocrop'
import { createClumpTexture } from './leafTexture'
import { gameParams } from '../settings'
import { urlParams } from '../devtools'
import { PackBake, packBakes, packedFrag } from './PackBake'

/**
 * GRASS — the Over-the-Hill carpet: low-poly TUFTS of thick pointed blades (a quad + a tip, 5 vertices; the far ring a
 * single triangle) fanning out of one root, dense enough to hide the ground, round the camera in three rings of
 * world-locked tiles (one instanced draw per ring).
 *
 * THE GRASS IS THE GROUND GROWN UP: every blade takes the colour of the ground it stands on — the terrain's own
 * `groundPaint` at its root (green ground → green grass, golden → golden, thinning out toward rock / water / forest) —
 * and is lit with the ground's (soft) normal, so a grassy hill shades as one surface, like the terrain beyond the
 * grass. Only a gentle root-to-tip ramp and a per-blade nudge (blades facing the sun a touch lighter) separate them.
 *
 * Every tuft has a RANK in [0, 1): it shows only while rank < density(distance) / the ring's build density, and its
 * blades widen by the inverse square root of that share — the field thins with distance at the SAME coverage (no
 * ring edge), and LOW (fewer tufts) keeps the look: fewer, wider tufts, never a thinner field.
 */
/** (hW / hi / hj / hv: the tile corners' heights kept — a W × W toroidal table on the corner grid, by (i, j)) */
interface Ring { rin: number; rout: number; tile: number; density: number; blades: number; mesh: GFX.Mesh; geo: GFX.InstancedBufferGeometry; tiles: GFX.InstancedBufferAttribute; max: number; hW: number; hi: Int32Array; hj: Int32Array; hv: Float64Array }

/** HIGH's near tuft density: the reference the lower tiers widen their blades against. */
const REF_DENSITY = 22
const REF_FAN = 11
/** The share of the tier's tufts grown (the user: "reduce grass to 70%" — the amount): a sparser field, the ground
 *  showing between the tufts. Unlike a lower tier's budget, the blades are NOT widened to make up for it.
 *  2026-12-02, the user again: "let's say now it's 100 % — reduce 30 % from it, make it 70 %": 0.7 of the 0.7 → 0.49.
 *  `?grassamt=` sets it (the A/B: 0.7 the field before). */
const AMOUNT = Number(urlParams().get('grassamt') ?? 0.49) || 0.49

/** The grass's ring in a lens: this much smaller. */
export const LENS_THIN = 1.5
export class Grass {
  readonly group = new GFX.Group()
  private readonly rings: Ring[] = []
  private readonly frustum = new GFX.Frustum()
  private readonly box = new GFX.Box3()
  private readonly pv = new GFX.Matrix4()
  /** Blades drawn last frame (after the tile cull, before the per-tuft density cull). */
  blades = 0

  /** THE FIELD (2026-11-03): what a tuft's root reads off the map — its paint, whether and how tall it grows — baked
   *  into world-space texels round the camera; every blade vertex reads two texels, not the map + groundPaint. */
  private readonly field: GrassField
  /** THE CAR'S FOOTPRINT (2026-11-05: the meadow grew up through its floor and dash — seen from inside): its centre
   *  (x, z) and heading's cos / sin, and its half width / length (m) — the blades in it lie flat. */
  readonly carBox = { value: new GFX.Vector4(0, 0, 1, 0) }
  readonly carHalf = { value: new GFX.Vector2(0, 0) }
  /** Where the car stands now (main.ts, a frame). */
  car(x: number, z: number, heading: number, halfX: number, halfZ: number): void {
    this.carBox.value.set(x, z, Math.cos(heading), Math.sin(heading))
    this.carHalf.value.set(halfX, halfZ)
  }

  /** STONE FLOORS in the outland (Wardens.ts — 2026-11-12, docs/NEXT_outland.md "grass under the floors": out past
   *  the box there's no footprint texture, so the blades came up through a temple's platform, a plinth, a vault's floor
   *  wherever it stood low): each floor a turned rectangle (x, z, half sizes, rot) — kept in a grid of 48 m cells, ONE
   *  rectangle a cell (the last given; the sites stand far apart), as an R32F texture of n × 6n texels (six values a
   *  cell, stacked). The FIELD's bake looks at the 3 × 3 cells round a root: no blade inside a rectangle. Nothing per
   *  blade, nothing per frame — the bake only. */
  private readonly floors: GFX.IUniform = { value: new GFX.DataTexture(new Float32Array(6), 1, 6, GFX.RedFormat, GFX.FloatType) }
  private readonly floorGrid: GFX.IUniform = { value: new GFX.Vector4(0, 48, 0, 0) }
  setFloors(list: readonly [number, number, number, number, number][], half: number): { tex: GFX.DataTexture; grid: GFX.Vector4 } {
    // (the look, round 5: a COURT — a negative half depth: trodden ground, its grass short and thin, the edge soft —
    //  a ring of standing stones, a fort's yard. A second rectangle a cell, after the floors': six more values)
    // (round 6: … and a PATH — a negative half width: trodden bare down its middle, soft at its edges: a third)
    const cell = 48, n = Math.ceil((2 * half) / cell), d = new Float32Array(n * n * 18)
    for (const [x, z, hw, hd, rot] of list) {
      const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell)
      if (i < 0 || j < 0 || i >= n || j >= n) continue
      const k = j * n + i, v = [x, z, Math.abs(hw), Math.abs(hd), Math.cos(rot), Math.sin(rot)], base = hd < 0 ? 6 : hw < 0 ? 12 : 0
      for (let q = 0; q < 6; q++) d[(base + q) * n * n + k] = v[q]
    }
    const tex = new GFX.DataTexture(d, n, n * 18, GFX.RedFormat, GFX.FloatType)
    tex.minFilter = tex.magFilter = GFX.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true
    this.floors.value = tex
    ;(this.floorGrid.value as GFX.Vector4).set(n, cell, -half, 0)
    this.field.refresh()
    return { tex, grid: this.floorGrid.value as GFX.Vector4 }
  }

  /** THE TREES' CROWNS over the box (2026-12-02, the user: "on hills, or a bit slope place, grass not growing properly"
   *  — at their car, ?gcut=debug blue from edge to edge: the FOREST mask's floor, its blades × 0.4, over a hillside of a
   *  few trees and open grass between). The grass is shortened under the trees that stand, not over the forest's
   *  whole zone: each tree's crown (radius CROWN × its height, softened 2 m out) stamped on a 4 m grid (1 MB), read by
   *  the field's bake in place of the mask's forest. The outland — its trees placed after you're driving, not in this
   *  list — keeps the mask's. (n 0: none yet — the mask's everywhere) */
  private readonly canopy: GFX.IUniform = { value: new GFX.DataTexture(new Uint8Array(1), 1, 1, GFX.RedFormat, GFX.UnsignedByteType) }
  private readonly canopyGrid: GFX.IUniform = { value: new GFX.Vector4(0, 4, 0, 0) }
  /** trees: x, z, height, species a tree (Trees.shade — the box's); crown: crown radius / height */
  setCanopy(trees: Float32Array, crown: number, half: number): void {
    const step = 4, n = Math.round((2 * half) / step) + 1, d = new Uint8Array(n * n)
    for (let k = 0; k + 3 < trees.length; k += 4) stampCrown(d, n, step, half, trees[k], trees[k + 1], Math.max(1.5, crown * trees[k + 2]))
    this.canopyBox = { d, n }
    ;(this.canopyGrid.value as GFX.Vector4).set(n, step, -half, 0)
    this.canopyUpload()
  }
  /** … AND THE OUTLAND'S (2026-12-02 — docs/NEXT_ground.md 3: out there the mask's forest floor still cut whole
   *  hillsides of a few trees to 0.4): its trees, placed after you're driving (World.outlandJob), stamped as the box's
   *  are, on an 8 m grid over the playable land (±play — 2.4 MB, the outland's ground is 8 m too). Till then the mask's.
   *  In the SAME texture as the box's, beside it (an atlas: a sampler more broke the field's bake — every blade gone).
   *  data: the trees' own array (TREE_STRIDE a tree: x, y, z, height, …), the outland's from `first` to `count`.
   *  A GENERATOR: a slice of trees a step (World.outlandJob's budget). */
  *setCanopyOut(data: Float32Array, stride: number, first: number, count: number, crown: number, play: number, half: number, upload = true): Generator<void, void, void> {
    // (a TILE's at a time now — World.outlandJob, nearest first: stamped onto the grid made so far; sent up when asked)
    const step = 8, n = Math.round((2 * play) / step) + 1
    const d = (this.canopyOutGrow && this.canopyOutGrow.length === n * n ? this.canopyOutGrow : (this.canopyOutGrow = new Uint8Array(n * n)))
    for (let i = first; i < count; i++) {
      const o = i * stride, x = data[o], z = data[o + 2]
      if (Math.abs(x) < half - 8 && Math.abs(z) < half - 8) continue // (the box's: its own grid)
      stampCrown(d, n, step, play, x, z, Math.max(1.5, crown * data[o + 3]))
      if ((i - first) % 4000 === 3999) yield
    }
    if (!upload) return
    yield
    this.canopyOut = { d, n }
    ;(this.canopyOutGrid.value as GFX.Vector4).set(n, step, -play, 0)
    this.canopyUpload()
  }
  /** (setCanopyOut's grid as it's stamped, tile by tile) */
  private canopyOutGrow: Uint8Array | null = null
  private canopyBox: { d: Uint8Array; n: number } | null = null
  private canopyOut: { d: Uint8Array; n: number } | null = null
  /** (Flowers.ts) the trees' shade on the grass at (x, z), 0 … 1 — the field's `shaded`: the crowns' stamp (the box's
   *  grid, the outland's once placed), nearest texel; null: no stamp there (the mask's forest stands in) */
  shadeAt(x: number, z: number): number | null {
    const b = this.canopyBox, gb = this.canopyGrid.value as GFX.Vector4
    if (b && Math.abs(x) < -gb.z && Math.abs(z) < -gb.z) { const i = Math.round((x - gb.z) / gb.y), j = Math.round((z - gb.z) / gb.y); return i >= 0 && j >= 0 && i < b.n && j < b.n ? b.d[j * b.n + i] / 255 : 0 }
    const o = this.canopyOut, go = this.canopyOutGrid.value as GFX.Vector4
    if (o && Math.abs(x) < -go.z && Math.abs(z) < -go.z) { const i = Math.round((x - go.z) / go.y), j = Math.round((z - go.z) / go.y); return i >= 0 && j >= 0 && i < o.n && j < o.n ? o.d[j * o.n + i] / 255 : 0 }
    return null
  }
  private readonly canopyOutGrid: GFX.IUniform = { value: new GFX.Vector4(0, 8, 0, 0) }
  /** the atlas: the box's grid at x 0, the outland's after it (a texel's gap), rows from 0 */
  private canopyUpload(): void {
    const bx = this.canopyBox, ox = this.canopyOut
    const nb = bx?.n ?? 0, W = nb + (ox ? ox.n + 1 : 0), H = Math.max(nb, ox?.n ?? 0)
    if (!W) return
    const d = new Uint8Array(W * H)
    if (bx) for (let j = 0; j < nb; j++) d.set(bx.d.subarray(j * nb, (j + 1) * nb), j * W)
    if (ox) for (let j = 0; j < ox.n; j++) d.set(ox.d.subarray(j * ox.n, (j + 1) * ox.n), j * W + nb + 1)
    const tex = new GFX.DataTexture(d, W, H, GFX.RedFormat, GFX.UnsignedByteType)
    tex.minFilter = tex.magFilter = GFX.LinearFilter; tex.generateMipmaps = false; tex.unpackAlignment = 1; tex.needsUpdate = true
    ;(this.canopy.value as GFX.DataTexture).dispose?.()
    this.canopy.value = tex
    ;(this.canopyGrid.value as GFX.Vector4).w = W
    ;(this.canopyOutGrid.value as GFX.Vector4).w = H
    this.field.refresh()
  }

  /** THE AIRSTRIPS (Airstrips.ts — docs/AIRSTRIPS.md): their rectangles for the field's bake — no blade on a bare
   *  strip (gravel, earth, dust), SHORT and greener on a mown one. A: x, z, cos, sin of its heading; B: half length,
   *  half width, kind (1 mown, 2 bare; 0 none). Four at most (single vec4s — the renderer's layer sets no arrays). */
  private readonly strips: [GFX.IUniform, GFX.IUniform][] = [0, 1, 2, 3].map(() => [{ value: new GFX.Vector4() }, { value: new GFX.Vector4() }])
  setStrips(list: { x: number; z: number; heading: number; length: number; width: number; kind: number }[]): void {
    this.strips.forEach(([A, B], k) => {
      const s = list[k], a = s ? (s.heading * Math.PI) / 180 : 0
      ;(A.value as GFX.Vector4).set(s?.x ?? 0, s?.z ?? 0, Math.cos(a), Math.sin(a))
      ;(B.value as GFX.Vector4).set((s?.length ?? 0) / 2, (s?.width ?? 0) / 2, s?.kind ?? 0, 0)
    })
    this.field.refresh()
  }
  /** The footprint changed (Rocks.mark): the field re-baked at the next frame. */
  refresh(): void { this.field.refresh() }

  constructor(private readonly map: MapData, atmos: Atmosphere, terrain: Terrain, tier: Tier, rockFootprint: GFX.Texture, renderer: GFX.WebGLRenderer) {
    const GLADE = gladeOn()
    this.glade = GLADE
    const R = tier.grassRadius, D0 = tier.grassDensity * AMOUNT * (GLADE ? Number(urlParams().get('gladeamt') ?? 1) || 1 : 1) * (GLADE && FUR ? 0.3 : 1)
    const mg = map.meta.mask
    this.d0.value = this.d0Full = D0
    const t = terrain.uniforms
    const uniforms: Record<string, GFX.IUniform> = {
      ...atmos.uniforms,
      uHIn: t.uHIn, uHFar: t.uHFar, uInGrid: t.uInGrid, uFarGrid: t.uFarGrid, uInScale: t.uInScale, uFarScale: t.uFarScale,
      uBoxHalf: t.uBoxHalf, uNIn: t.uNIn, uNFar: t.uNFar, uWays: t.uWays, uWayIx: t.uWayIx,
      uShBox: t.uShBox, uShWorld: t.uShWorld, uShBoxGrid: t.uShBoxGrid, uShOn: t.uShOn,
      uTreeSh: t.uTreeSh, uTreeShGrid: t.uTreeShGrid, uTreeShOn: t.uTreeShOn,
      uMask: { value: map.maskTex },
      uOwn: { value: map.waterTex },
      uRocks: { value: rockFootprint },
      uTrail: { value: map.trailTex },
      uTrailHW: { value: map.meta.trails.hw },
            uRoad: t.uRoad, uRoadG: t.uRoadG, uSnowAt: t.uSnowAt,       // (the outland's roads and early snow: the field's bake keeps the grass off them)
      ...Object.fromEntries(Object.entries(t).filter(([k]) => /^uLake|^uStony$|^uMeadow/.test(k))),   // (… its lakes, its bog, its flower meadows)
      uMaskGrid: { value: new GFX.Vector4(mg.n, mg.step, mg.origin, 0) },
      uD0: this.d0,
      uThin: this.thin,
      uRadius: { value: R },
      // fewer tufts on the lower tiers → each blade wider by the square root: the coverage stays HIGH's
      uWidthK: { value: Math.max(1, Math.sqrt((REF_DENSITY * REF_FAN) / (tier.grassDensity * tier.grassFan))) },
      uCarBox: this.carBox, uCarHalf: this.carHalf,
      uFloors: this.floors, uFloorGrid: this.floorGrid,
      uCanopy: this.canopy, uCanopyGrid: this.canopyGrid, uCanopyOutGrid: this.canopyOutGrid,
      ...Object.fromEntries(this.strips.flatMap((u, k) => [[`uStripA${k}`, u[0]], [`uStripB${k}`, u[1]]])),
      // (the places' paving — the field grows a tuft between its stones now and then: Terrain.ts PAVE_GLSL's own)
      uPave: t.uPave, uPave0: t.uPave0, uPave1: t.uPave1, uPave2: t.uPave2, uPave3: t.uPave3,
    }
    this.field = new GrassField(renderer, R, uniforms, fieldShader(tier))
    Object.assign(uniforms, this.field.uniforms)
    // (?grass=glade: the cotton the tufts grow out of — the near ring's reach)
    if (GLADE && !FUR && !/cotton/.test(urlParams().get('gladeoff') ?? '')) { this.cotton = new Cotton(uniforms, 0.25 * R, R); this.group.add(this.cotton.mesh) }
    // (2026-10-27, 400 fps at 1080p: each ring is built at its INNER edge's density and the rank cull thins it outward —
    //  the culled tufts still cost a vertex each; the near ring (to 0.25 R) split in two halves those: its outer half
    //  built at half the density, straight blades)
    // THE GLADE'S RINGS (2026-12-01, its cost — grasscost.mjs): its cost is the vertices SENT, not their work (every
    //  tuft cut at the shader's first line still cost 0.25 of its 0.39 ms at ULTRA), and a ring sends the tufts its
    //  INNER edge wants — the rank cull drops 33–43 % of them further out, vertices and all. Eight narrower rings, each
    //  built near the density it keeps (the waste 15–24 %); the blades' ARC where it shows — three segments to ~9 m,
    //  two to ~18 m, straight past (a blade a few pixels tall); fewer blades a tuft as they go (the density's widening
    //  keeps the coverage)
    // (?gladeseg= the near rings' segments, ?gladefan= the blades a tuft × the tier's fan, ?gladeamt= the tufts × the
    //  carpet's — the glade's budget's knobs, the A/B's)
    const gq = (k: string, d: number) => { const v = Number(urlParams().get(k)); return Number.isFinite(v) && v > 0 ? v : d }
    // (THE THICK MEADOW, the defaults — 2026-12-01, the user: "why no thickness in grass, did you remove the thick meadow
    //  feel?": the budget had cut it to 0.6 of the fan, 0.8 of the tufts, two segments near — cheaper than the carpet on
    //  the Mac, thin to the eye. Every blade and tuft again, three segments near, as the first glade; the cheap one is
    //  ?gladeseg=2&gladefan=0.6&gladeamt=0.8. The far cotton stays — it hides the ground's paint cheaply)
    // (the knobs are the glade's alone — 2026-12-01: the fan's 0.6 had reached the carpet too, a fractional fan, and
    //  its tile overran its buffers: the game didn't load without ?grass=glade)
    const F = GLADE ? tier.grassFan * gq('gladefan', 1) : tier.grassFan, nearSeg = Math.max(1, Math.round(gq('gladeseg', 3)))
    const bounds = GLADE ? [0, 0.06, 0.12, 0.18, 0.25, 0.36, 0.5, 0.7, 1].map((k) => k * R) : [0, 0.12 * R, 0.25 * R, 0.55 * R, R]
    const tiles = GLADE ? [4, 4, 4, 4, 8, 8, 16, 16] : [4, 4, 8, 16]
    const blades = GLADE
      // (FUR: a tuft is 2–3 crossed CARDS — 6 vertices each — where it was ~17 blades of 7)
      ? FUR ? [3, 3, 3, 3, 2, 2, 2, 2] : [1.35, 1.35, 1.1, 1.0, 0.8, 0.7, 0.55, 0.45].map((k) => Math.max(3, Math.round(F * k)))
      : [F, F, Math.max(4, Math.round(F * 0.7)), Math.max(3, Math.round(F * 0.45))]
    // (the NEAREST ring — to 0.06 R, ~4 m at ULTRA, the blades under the chase camera, the biggest on the screen — at
    //  least three segments: ?gladeseg0=, the A/B — docs/NEXT_grass.md)
    const seg0 = Math.max(1, Math.round(gq('gladeseg0', Math.max(3, nearSeg))))
    const segs = GLADE ? [seg0, nearSeg, Math.min(2, nearSeg), Math.min(2, nearSeg), 1, 1, 1, 1] : [tier.grassSegments, 1, 1, 1]
    for (let r = 0; r < bounds.length - 1; r++) {
      const density = densityAt(D0, bounds[r])
      const geo = tuftTile(tiles[r], density, blades[r], segs[r], 0x9e37 + r * 101, GLADE && FUR)
      const max = Math.ceil(((2 * bounds[r + 1]) / tiles[r] + 2) ** 2)
      const attr = new GFX.InstancedBufferAttribute(new Float32Array(max * 2), 2)
      attr.setUsage(GFX.DynamicDrawUsage)
      geo.setAttribute('aTile', attr)
      geo.instanceCount = 0
      const mat = new GFX.ShaderMaterial({
        glslVersion: GFX.GLSL3,
        uniforms: { ...uniforms, uBuild: { value: density }, uRin: { value: bounds[r] }, uRout: { value: bounds[r + 1] }, uFan: { value: blades[r] }, ...(GLADE && FUR ? { uClump: { value: createClumpTexture() } } : {}) },
        defines: { ...shapeDefines(), ...rimDefines(), ...ocropDefines(), ...(CARFLAT_OFF ? { NO_CARFLAT: '' } : {}), ...gcut(), ...(GLADE ? { GLADE: '', ...gladeOff(), ...(FUR ? { GCARD: '' } : {}), ...(!FUR && BLADE_EDGE && r < 4 ? { GEDGE: '' } : {}) } : {}) }, // (no specular: on blades of roughness 0.85 it never showed)
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: GFX.DoubleSide,
      })
      mat.lampCast = false   // (the blades cast nothing in the headlamps — LampShadow.ts: the ground's shadow lies on them)
      const mesh = new GFX.Mesh(geo, mat)
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      mesh.renderOrder = -30 + r // nearest ring FIRST (it hides the most; 1 − r had drawn the far ring first), all before the terrain
      this.group.add(mesh)
      const hW = Math.ceil((2 * bounds[r + 1]) / tiles[r]) + 3
      this.rings.push({ rin: bounds[r], rout: bounds[r + 1], tile: tiles[r], density, blades: blades[r], mesh, geo, tiles: attr, max, hW, hi: new Int32Array(hW * hW).fill(0x7fffffff), hj: new Int32Array(hW * hW), hv: new Float64Array(hW * hW) })
    }
  }

  /** Built as the glade (always — ?grass=carpet, a developer's A/B, the carpet). */
  readonly glade: boolean = false
  /** (?grass=glade) the lumpy undercoat round the camera */
  private readonly cotton: Cotton | null = null
  /** ALOFT (Cloud.ts — 2026-12-07, "the plane high: don't draw what's on the ground"): the camera this far over the
   *  ground (> 150 m) sees no blade — each under a pixel; farshots.mjs from 150 m: the picture the same with and without
   *  them (|Δ| 0.02 of 255; 0.23 looking straight down), and 0.09–0.14 ms a frame less on the phone profile. The rings'
   *  and the cotton's own meshes not drawn — not the group's visibility, which World.focus keeps for the garage. */
  set aloft(on: boolean) {
    if (on === this._aloft) return
    this._aloft = on
    for (const r of this.rings) r.mesh.visible = !on
    if (this.cotton) this.cotton.mesh.visible = !on
  }
  get aloft(): boolean { return this._aloft }
  private _aloft = false
  /** (the world goes: its field's target with it) */
  dispose(): void { this.field.dispose() }

  /** The ground's height at corner (i, j) of a ring's tile grid (x = i × tile, z = j × tile) — asked of the map once
   *  and kept while the corner stays in reach (2026-11-07, docs/PERF.md "the garbage": each tile's four corners were
   *  asked of the map every frame, shared corners four times — the same heights, ~10 KB of boxed numbers a frame). */
  private corner(ring: Ring, i: number, j: number): number {
    const W = ring.hW, k = (((i % W) + W) % W) * W + (((j % W) + W) % W)
    if (ring.hi[k] === i && ring.hj[k] === j) return ring.hv[k]
    const h = this.map.height(i * ring.tile, j * ring.tile)
    ring.hi[k] = i; ring.hj[k] = j; ring.hv[k] = h
    return h
  }

  /** THE NEAR DENSITY (tufts a m² at the camera — the shader's rank cull reads it) */
  private readonly d0 = { value: 0 }
  private d0Full = 0
  private _thick = 1
  /** THE GRASS'S THICKNESS (2026-12-10 — the user: "only reduce some thickness of grass automatically"): 1 the tier's
   *  own; lower, fewer tufts everywhere — the same rank cull as the distance's, so no tuft pops and the survivors widen
   *  to keep the ground covered (the field thinner, never bare). main.ts's automatic step (SETTINGS › GRAPHICS › Grass
   *  thinning) sets it from 1 down to 0.45 while the game runs slow. */
  set thickness(k: number) { k = Math.max(0.2, Math.min(1, k)); if (k === this._thick) return; this._thick = k; this.d0.value = this.d0Full * k }
  get thickness(): number { return this._thick }
  /** the LENS's thinning (uThin — Flowers.ts shares it) */
  readonly thin = { value: 1 }
  private readonly lens: Ring = Object.create(null)
  /** A ring as a lens has it: its bounds drawn in by `thin`. */
  private lensRing(r: Ring, thin: number): Ring {
    const o = Object.assign(this.lens, r)
    o.rin = r.rin / thin; o.rout = r.rout / thin
    return o
  }
  update(camera: GFX.PerspectiveCamera): void {
    // (the grass grows round the DETAIL'S EYE — the camera, or in the scope a point out along the sight line, LodEye.ts)
    this.field.update(lodEye.bx, lodEye.bz)
    this.cotton?.update(lodEye.bx, lodEye.bz)
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.pv, GFX.WebGLCoordinateSystem, camera.reversedDepth)
    const cx = lodEye.bx, cz = lodEye.bz
    // (in a lens the whole ring is in view at once — from afar — where the open view holds a quarter of it: the ring
    //  drawn smaller there, the blades thinned as if that much further off: about what the open view draws)
    const thin = lodEye.on ? LENS_THIN : 1
    this.thin.value = thin
    this.blades = 0
    for (const ring0 of this.rings) {
      const ring = thin === 1 ? ring0 : this.lensRing(ring0, thin)
      const T = ring.tile, a = ring.tiles.array as Float32Array
      // (the cards' rings cross-fade 1.5 m past their bounds: their tiles there too)
      const xo = this.glade && FUR ? ring.rout + 1.5 : ring.rout, xi = this.glade && FUR ? Math.max(0, ring.rin - 1.5) : ring.rin
      const i0 = Math.floor((cx - xo) / T), i1 = Math.floor((cx + xo) / T)
      const j0 = Math.floor((cz - xo) / T), j1 = Math.floor((cz + xo) / T)
      let n = 0
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = i * T, z = j * T
          // nearest / farthest point of the tile from the camera (horizontal)
          const nx = Math.max(x - cx, 0, cx - x - T), nz = Math.max(z - cz, 0, cz - z - T)
          if (nx * nx + nz * nz > xo * xo) continue
          const fx = Math.max(Math.abs(x - cx), Math.abs(x + T - cx)), fz = Math.max(Math.abs(z - cz), Math.abs(z + T - cz))
          if (fx * fx + fz * fz < xi * xi) continue
          const h0 = this.corner(ring, i, j), h1 = this.corner(ring, i + 1, j + 1), h2 = this.corner(ring, i + 1, j), h3 = this.corner(ring, i, j + 1)
          this.box.min.set(x, Math.min(h0, h1, h2, h3) - 1.5, z)
          this.box.max.set(x + T, Math.max(h0, h1, h2, h3) + 2.5, z + T)
          if (!this.frustum.intersectsBox(this.box)) continue
          if (n >= ring.max) break
          a[n * 2] = x; a[n * 2 + 1] = z
          n++
        }
      }
      ring.geo.instanceCount = n
      ring.tiles.addUpdateRange(0, n * 2)
      ring.tiles.needsUpdate = true
      this.blades += n * Math.round(ring.density * T * T * this._thick) * ring.blades
    }
  }
}

/** Tufts per m² wanted at distance d (m): full near the camera, falling ~d^-1.5 (the eye can't count them far). */
function densityAt(d0: number, d: number): number {
  return d0 / (1 + Math.pow(d / 9, 1.5))
}

/**
 * One ring's tile: K tufts in a T × T square (stratified jitter: no clumps, no holes), each `fan` blades of `segs`
 * segments (2: a quad + the tip, 5 vertices; 1: one triangle). Per vertex: aTuft (local x, local z, rank, seed),
 * aBlade (fan angle, lean, height ×, width ×) and aV (t along the blade 0..1, side −1 / 0 / +1).
 */
function tuftTile(T: number, density: number, fan: number, segs: number, seed: number, card = false): GFX.InstancedBufferGeometry {
  const K = Math.max(1, Math.round(density * T * T))
  const g = Math.ceil(Math.sqrt(K))
  // (a CARD: three columns of two — side −1 / 0 / +1, t 0 / 1 —, four triangles)
  const vpb = card ? 6 : segs * 2 + 1
  const nv = K * fan * vpb
  const tuft = new Float32Array(nv * 4), blade = new Float32Array(nv * 4), v = new Float32Array(nv * 2), pos = new Float32Array(nv * 3)
  const idx: number[] = []
  let s = seed >>> 0
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const order = Array.from({ length: g * g }, (_, i) => i)
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  let o = 0
  for (let k = 0; k < K; k++) {
    const cell = order[k]
    const lx = ((cell % g) + rnd()) * (T / g), lz = (Math.floor(cell / g) + rnd()) * (T / g)
    const rank = (k + rnd()) / K, ts = rnd()
    for (let b = 0; b < fan; b++) {
      const ang = (b / fan) * Math.PI * 2 + (rnd() - 0.5) * 1.1
      // (a carpet: even heights, wide blades)
      const lean = rnd(), hk = 0.8 + 0.3 * rnd(), wk = 0.8 + 0.4 * rnd()
      const base = o
      for (let q = 0; q < vpb; q++, o++) {
        tuft.set([lx, lz, rank, ts], o * 4)
        blade.set([ang, lean, hk, wk], o * 4)
        const tip = q === vpb - 1
        if (card) v.set([q & 1, (q >> 1) - 1], o * 2)
        else v.set([tip ? 1 : Math.floor(q / 2) / segs, tip ? 0 : q % 2 ? 1 : -1], o * 2)
      }
      if (card) { for (let c = 0; c < 2; c++) { const a = base + c * 2; idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1) } continue }
      for (let sg = 0; sg < segs; sg++) {
        const l = base + sg * 2, r = l + 1
        if (sg < segs - 1) idx.push(l, r, l + 2, r, l + 3, l + 2)
        else idx.push(l, r, base + vpb - 1)
      }
    }
  }
  const geo = new GFX.InstancedBufferGeometry()
  geo.setAttribute('position', new GFX.BufferAttribute(pos, 3)) // (unused: the shader builds the blade)
  geo.setAttribute('aTuft', new GFX.BufferAttribute(tuft, 4))
  geo.setAttribute('aBlade', new GFX.BufferAttribute(blade, 4))
  geo.setAttribute('aV', new GFX.BufferAttribute(v, 2))
  geo.setIndex(nv > 65535 ? new GFX.Uint32BufferAttribute(idx, 1) : new GFX.Uint16BufferAttribute(idx, 1))
  return geo
}

/** The grass vertex shader's view of the FIELD: uField = (texels a side, metres a texel, 1 / the side in metres). */
const FIELD_GLSL = /* glsl */ `
uniform sampler2D uFieldA;
uniform sampler2D uFieldB;
uniform vec4 uField;
`

/** ?grass=glade (2026-12-01, the user — tiny-world's meadow, "only the grass is good in it"): its TUFTS — long thin
 *  blades that arc over and droop, splaying out and lying across each other, slim soft tips, more of them a tuft —, lit
 *  as one soft mound (dome normals), the ground's colour deeper at the root and warmer at the tip, a velvet sheen and
 *  back-lit tips, taller in soft rounded MOUNDS, growing out of a lumpy COTTON undercoat in the ground's colour round the
 *  camera (`Cotton`). The colour is the ground's own here, as the carpet's is (the field). Without it: the carpet as ever. */
// (the glade THE grass since 2026-12-02 — the user: "make ?grass=glade the default"; 2026-12-03, the user: "remove the
//  grass change in settings, our glade the default" — SETTINGS › GRAPHICS › Grass (Carpet / Glade) gone, the glade for
//  everyone. ?grass=carpet in the page's address, the old carpet: a developer's A/B only — grasscost.mjs)
export function gladeOn(): boolean { return typeof location !== 'undefined' && gameParams().get('grass') !== 'carpet' }

/** (the glade's A/B, a measurement: ?gladeoff=mound,sheen,droop,dome — that part of its blade left out) */
function gladeOff(): Record<string, string> {
  const o: Record<string, string> = {}
  for (const k of (urlParams().get('gladeoff') ?? '').split(',')) if (k) o[`GLADE_NO_${k.toUpperCase()}`] = ''
  return o
}

/** ?carflat=0 (the cost A/B): the grass not pressed flat under the car. */
/** FUR (2026-12-17 — the user: "make fur like, but in less cost"; their grass a soft furry carpet, ours straws with dark
 *  between): fewer blades a tuft (× 0.6), each wider (× 1.75) with a soft round tip — the same cover for fewer vertices —
 *  and the carpet's contrast taken out (the roots' shade, a tuft's light or dark, the root's AO): one soft pile.
 *  `?fur=0` the A/B. */
const FUR = typeof location !== 'undefined' && urlParams().get('fur') === '1'
/** The glade blade's width (m, at its root): 0.052 until 2026-12-17; `?bladew=` the A/B. */
const BLADE_W = (typeof location !== 'undefined' && Number(urlParams().get('bladew'))) || 0.068
/** TORN EDGES on the near blades (2026-12-17 — the user: "the noise on edge like we have for our tree leaf"): each
 *  edge eaten into by two octaves of value noise along the blade (leafTexture.ts SHARD's, 9 and 23 a blade), the two
 *  sides and every blade their own. A cut-out, so only the rings to ~18 m (a blade a few pixels past it); `?bladeedge=0`
 *  the A/B. */
const BLADE_EDGE = typeof location === 'undefined' || urlParams().get('bladeedge') !== '0'
const CARFLAT_OFF = typeof location !== 'undefined' && urlParams().get('carflat') === '0'

/** COST TESTS (docs/PERF.md, abq.mjs): ?gcut=early,nonorm,nowind,nosun,nolight,nofield,noh — a part of the blade's
 *  vertex shader cut out (the picture is wrong: a measurement, never a setting); nozero: the blades of no height run the
 *  whole shader again, as before 2026-11-16 (the same picture: the A/B). */
function gcut(): Record<string, string> {
  const o: Record<string, string> = {}
  if (typeof location === 'undefined') return o
  for (const k of (urlParams().get('gcut') ?? '').split(',')) if (k) o[`GCUT_${k.toUpperCase()}`] = ''
  return o
}

const VERT = /* glsl */ `
${ATMOS_GLSL}
${HEIGHT_GLSL}
#define PAINT_TEX(uv) textureLod(uNoise, uv, 0.0)
${PAINT_GLSL}
${SHADOW_GLSL}
${SHAPE_GLSL}
uniform sampler2D uMask;
uniform sampler2D uNIn;
${NFAR_DECL}
uniform sampler2D uRocks;
uniform sampler2D uTrail;
uniform float uTrailHW;
uniform vec4 uMaskGrid;
uniform float uD0;
uniform float uThin;
uniform float uBuild;
uniform float uRin;
uniform float uRout;
uniform float uRadius;
uniform float uWidthK;
uniform vec4 uCarBox;
uniform vec2 uCarHalf;
${FIELD_GLSL}
in vec4 aTuft;  // local x, local z, rank, seed
in vec4 aBlade; // fan angle, lean, height ×, width ×
in vec2 aV;     // t (0 root … 1 tip), side
in vec2 aTile;  // the tile's world corner
out vec3 vWorld;
out vec3 vColor;
out vec3 vFlower; // a flower blade's head colour (lit; = vColor on the other blades)
out float vT;
out vec3 vN;
out float vSun;
#ifdef GCARD
out vec2 vCard; // along the card in clumps (repeating), its side −1..1
#endif
#ifdef GEDGE
out float vSide; // the blade's side −1..1, + 4 × its seed (an integer: the same at all its vertices)
#endif

vec3 unpackN(vec2 e) { vec2 n = e * 2.0 - 1.0; return vec3(n.x, sqrt(max(1.0 - dot(n, n), 0.0)), n.y); }

void main() {
  vec2 root = aTile + aTuft.xy;
  float d = length(root - uLodPos.xz) * uThin;
  // density share at this distance → keep this tuft? (and how much wider, to hold the coverage)
  float share = (uD0 / (1.0 + pow(d / 9.0, 1.5))) / uBuild;
#ifdef GCARD
  // (NO POPS — 2026-12-17, the user driving: "sudden changes of grass": a clump the distance thins out SHRINKS away (its
  //  rank's last tenth), and the rings CROSS-FADE over 3 m — one ring's clumps sink as the next's rise; a card that
  //  came and went at once showed)
  float keep = step(aTuft.z, share) * step(uRin - 1.5, d) * step(d, uRout + 1.5);
  float fadeIn = clamp((share - aTuft.z) * 10.0, 0.0, 1.0) * (uRin > 0.0 ? smoothstep(uRin - 1.5, uRin + 1.5, d) : 1.0) * (1.0 - smoothstep(uRout - 1.5, uRout + 1.5, d));
#else
  float keep = step(aTuft.z, share) * step(uRin - 0.5, d) * step(d, uRout + 0.5);
#endif
  float widen = inversesqrt(clamp(share, 0.05, 1.0));
#ifdef GCUT_EARLY
  keep = 0.0;
#endif
  // (2026-10-27, 400 fps at 1080p: a tuft the rank cull drops — ~9 in 10 at 36 m — used to run the whole shader below
  //  (the ground's paint, the wind, the shadow: ~20 texture reads a vertex) only to end at height 0; now it stops here,
  //  its vertices outside the clip volume: the triangle is discarded)
  if (keep < 0.5) {
    vWorld = vec3(0.0); vColor = vec3(0.0); vFlower = vec3(0.0); vT = 0.0; vN = vec3(0.0, 1.0, 0.0); vSun = 0.0;
    gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
    return;
  }
  // the root's paint and growth: the FIELD's two texels (GrassField — baked from the map as the camera moves)
#ifdef GCUT_NOFIELD
  vec4 FA = vec4(0.5, 0.6, 0.3, 0.5), FB = vec4(0.8, 0.5, 0.0, 0.5);
#else
  vec4 FA = textureLod(uFieldA, root * uField.z, 0.0), FB = textureLod(uFieldB, root * uField.z, 0.0);
#endif
  vec3 col0 = FA.rgb * FA.rgb;
  float grow = FA.a * 2.0;   // (baked at half — 2026-12-17: the marsh's tussocks grow to ~2×; oA below)
  float approach = FB.r * 1.15;
  // (NO FLOWER BLADES — 2026-12-04, the user: "the old flower … the colour on the terrain and the grass tips that
  //  change colour to a flower — remove that": the wildflowers are Flowers.ts's now, real ones in clumps; a blade's top
  //  is never painted a flower's colour, nor stands taller for it)
  float flower = 0.0;
#if defined(GLADE) && !defined(GLADE_NO_MOUND) && !defined(GLADE_NO_FIELDMOUND)
  // (the glade: the tallness × its MOUNDS baked into the field's B.g — fieldTall below: one noise read a vertex less)
  //  (B.g 0.6 … 2.6 since 2026-12-18 — the TUSSOCKS ROUND THE BOULDERS need the room; fbG the old scale for the rest)
  float tall = (0.6 + 2.0 * FB.g) * aBlade.z, fbG = min(FB.g * (2.0 / 1.1), 1.0);
#else
  float tall = mix(0.95, 1.45, smoothstep(0.2, 0.8, FB.g)) * aBlade.z, fbG = FB.g;
#endif
  float edge = 1.0 - smoothstep(uRadius * 0.8, uRadius, d);
#ifdef GCARD
  // (full height up to a track's edge, then off — a bank's wall, not a ramp down to the dirt; in CLUMPS — mounds ~3 m
  //  across, low grass between them: the world's noise, fixed)
  float height = 0.85 * aBlade.z * (0.85 + 0.3 * fbG) * grow * edge * keep * mix(0.1, 1.0, smoothstep(0.12, 0.4, approach))
    * mix(0.75, 1.1, smoothstep(0.3, 0.7, textureLod(uNoise, root * (1.0 / 3.3) + 0.71, 0.0).b)) * fadeIn;
#else
  float height = tall * grow * edge * keep * mix(0.1, 1.0, approach) * (1.0 + 0.12 * flower);
#endif
#if defined(GLADE) && !defined(GLADE_NO_MOUND) && defined(GLADE_NO_FIELDMOUND)
  // (the glade's MOUNDS read here, a vertex at a time — ?gladeoff=fieldmound, the A/B: the field bakes them now)
  height *= 0.72 + 0.4 * smoothstep(0.32, 0.68, textureLod(uNoise, root * (1.0 / 23.0) + 0.37, 0.0).g);
#endif
#ifdef OTH_SHAPE
  // (the carpet follows the shapes: a little taller in the hollows, shorter on the crests — the field's B.a: its relief)
  float rel = (FB.a - 0.5) * 4.0;
  height *= clamp(1.0 - 0.14 * rel, 0.82, 1.22);
#endif
#ifndef NO_CARFLAT
  // UNDER THE CAR: pressed flat in its footprint (its local x = (cos h, −sin h), z = (sin h, cos h) in the world)
  vec2 rc = root - uCarBox.xy;
  vec2 rl = vec2(rc.x * uCarBox.z - rc.y * uCarBox.w, rc.x * uCarBox.w + rc.y * uCarBox.z);
  height *= 1.0 - 0.88 * step(abs(rl.x), uCarHalf.x) * step(abs(rl.y), uCarHalf.y);
#endif
  // A BLADE THAT COMES TO NOTHING STOPS HERE (2026-11-16, docs/PERF.md): where nothing grows at its root — rock, water, a
  // track's bed, the forest's floor, a paved yard — its height is 0 and its width with it (the step below): three
  // triangles of no area, no pixel. It ran the whole shader for them all the same — the ground's height (4 fetches), its
  // normals, the wind's two noise reads, the shade, the light, the haze, at each of its vertices. The field is read
  // FIRST now (the growth is its), and such a blade goes the way of a culled tuft. The picture is the same, to the pixel.
#ifndef GCUT_NOZERO
  if (height < 0.001) {
    vWorld = vec3(0.0); vColor = vec3(0.0); vFlower = vec3(0.0); vT = 0.0; vN = vec3(0.0, 1.0, 0.0); vSun = 0.0;
    gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
    return;
  }
#endif
  // THE GROUND HERE: its height and soft normal
#ifdef GCUT_NOH
  float h = uCamPos.y - 2.5;
#else
  float h = terrainHeight(root);
#endif
#ifdef GCUT_NONORM
  vec3 N = vec3(0.0, 1.0, 0.0), Nb = N;
#else
#ifdef OTH_SHAPE
  // (the ground's normal a mip up — ~4 m: the field's bumps light the blades; it was 2.5 mips, ~11 m: every bump under
  //  that lit as flat ground — 2026-11-06) and the hill's (~45 m) the small slopes' light is measured against
  vec2 nUv = ((root - uInGrid.z) / uInGrid.y + 0.5) / uInGrid.x;
  vec3 N = unpackN(textureLod(uNIn, nUv, 1.0).rg);
  vec3 Nb = unpackN(textureLod(uNIn, nUv, 4.5).rg);
#else
  vec3 N = unpackN(textureLod(uNIn, ((root - uInGrid.z) / uInGrid.y + 0.5) / uInGrid.x, 2.5).rg);
#endif
  // (THE OUTLAND: the box's normals end at its edge — its rim texel lit every blade beyond it. The world's own there)
  {
    float ebn = uBoxHalf - uInGrid.y;
    // (… handed over across the box's last ~100 m, as the ground's: Terrain.ts boxRimN)
#ifdef OTH_NO_RIM
    float kn = 0.0;
#else
    float kn = smoothstep(uBoxHalf - 100.0, uBoxHalf - 6.0, max(abs(root.x), abs(root.y)));
#endif
    if (abs(root.x) > ebn || abs(root.y) > ebn) kn = 1.0;
    if (kn > 0.0) {
      vec2 fUv = ((root - uFarGrid.z) / uFarGrid.y + 0.5) / uFarGrid.x;
      N = normalize(mix(N, unpackN(textureLod(uNFar, fUv, 0.0).rg), kn));
#ifdef OTH_SHAPE
      Nb = normalize(mix(Nb, unpackN(textureLod(uNFar, fUv, 2.5).rg), kn));
#endif
    }
  }
#endif
  // the blade: out of the tuft along its fan angle, leaning out, bending with the wind
  float ang = aBlade.x + aTuft.w * 6.2832;
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 side = vec2(-dir.y, dir.x);
  float t = aV.x;
#ifdef GLADE
  // (thin blades narrowing to a soft point — tiny-world's 1 − 0.85 t^1.2 — and more of them a tuft)
#ifdef GCARD
  // (a CARD: as wide at its top as at its root — the clump's spikes are its texture's)
  // (the far ones WIDER — fewer clumps there, the same cover: a solid mass at every distance, not a thinning field)
  float width = 0.75 * aBlade.w * uWidthK * clamp(sqrt(1.0 + pow(d / 9.0, 1.5)), 1.0, 3.5) * mix(0.55, 1.0, approach) * step(0.001, height);
#else
  // (a bit WIDER — 2026-12-17, the user: "make each blade a bit more width and the noise on the edge like our tree
  //  leaf": × 1.3; the torn edge, GEDGE, takes back ~15 % of it)
  float width = ${BLADE_W} * aBlade.w * uWidthK * widen * mix(0.55, 1.0, approach) * (1.0 - 0.85 * pow(t, 1.2)) * step(0.001, height);
#endif
#else
  float width = 0.1 * aBlade.w * uWidthK * widen * mix(0.55, 1.0, approach) * (1.0 - t * t) * step(0.001, height);
#endif
  // A FLOWER is a grass blade like its neighbours, only its TOP in bloom (2026-11-02, the user: "they're grass blades —
  // change only the top part, don't colour the grass"; it was the blade turned over, all of it the flower's colour):
  // the fragment shader paints its top third the flower's colour (vFlower, below), the rest stays the field's
#ifdef GCUT_NOWIND
  vec2 gn = vec2(0.0); float gust = 0.0;
#else
  vec2 gn = textureLod(uNoise, root * (1.0 / 37.0) - uTime * vec2(0.035, 0.02), 0.0).rg - 0.5;
  float gust = smoothstep(0.45, 0.75, textureLod(uNoise, root * (1.0 / 140.0) - uTime * vec2(0.022, 0.009), 0.0).r);
#endif
  vec2 wind = vec2(0.8, 0.35) * ((0.35 + 0.65 * sin(uTime * 1.5 + dot(root, vec2(0.21, 0.13)))) * 0.12 + gust * 0.32) + gn * 0.3;
#ifdef GLADE
  // THE GLADE'S BLADE: out along its fan, leaning out as t^1.5 (0.2–0.6 of its height sideways), its tip ARCING BACK
  // DOWN (droop 0.12–0.42: y = h (t − droop t²)), the wind bending the tip most
#ifdef GLADE_NO_DROOP
  float droop = 0.0;
  float out_ = (0.05 + 0.22 * aBlade.y) * t * t;
#else
#ifdef GCARD
  float droop = 0.0;
  float out_ = (0.08 + 0.14 * aBlade.y) * t;
#else
  float droop = 0.12 + 0.3 * fract(aTuft.w * 17.31 + aBlade.x * 2.17);
  float out_ = (0.2 + 0.4 * aBlade.y) * pow(t, 1.5);
#endif
#endif
  vec2 base = root + dir * (0.02 + 0.1 * aBlade.y);
  vec3 p = vec3(base.x, h - 0.03, base.y);
  p.xz += side * aV.y * width * 0.5 + dir * out_ * height + wind * t * t * height;
#ifdef GCARD
  // (BENT: its middle column pushed out — an arc seen from above, never a line edge-on)
  p.xz += dir * (1.0 - aV.y * aV.y) * width * 0.2;
  // (FIXED IN THE WORLD — 2026-12-17, the user's video: "it's changing every time … theirs never change, in all angles
  //  it's the same": nothing of the card follows the camera. Each LIES BACK ~35° along its own direction, for good — seen
  //  from above, its face; from the side, a bank)
  p.xz += dir * t * height * 0.15;
  // (its u in the world — one clump a 0.75 m along it, from its middle: a wider card shows more of them, none moves)
  vCard = vec2(aV.y * 0.5 * width / 0.75 + fract(aTuft.w * 13.7 + aBlade.x * 0.37), aV.y);
#endif
  p.y += height * (t - droop * t * t) * (1.0 - 0.25 * t * dot(wind, wind));
#else
  vec2 lean = dir * (0.05 + 0.22 * aBlade.y) + wind;
  vec2 base = root + dir * (0.03 + 0.12 * aBlade.y); // (roots spread: the tufts merge into one carpet)
  vec3 p = vec3(base.x, h - 0.04, base.y);
  p.xz += side * aV.y * width * 0.5 + lean * t * t * height;
  p.y += height * t * (1.0 - 0.3 * t * dot(lean, lean));
#endif
  vWorld = p;
  vT = t;
#ifdef GEDGE
  vSide = aV.y + 4.0 * floor(fract(aTuft.w * 7.13 + aBlade.x * 1.7) * 64.0);
#endif
  // the ground's colour; each blade a touch lighter facing the sun, darker away (low-poly tone), gusts lift it
  float face = dot(dir, normalize(uSunDir.xz + vec2(1e-4)));
  // (one blade in eight stands in its neighbours' shade: the field's darker strokes)
  float br = fract(aTuft.w * 31.7 + aBlade.x * 3.1);
  // (the look, round 6 — the frames' grass is blade by blade: light straws over dark, the roots in shade. Ours measured
  //  half their local contrast: the blades' tones twice as far apart, one in five in shade, the root-to-tip ramp deeper)
#ifdef GLADE
  // (the glade's colour: the ground's under the blade — a touch deeper at the root, the ground's own mid-blade, lighter
  //  and warmer at the sunlit tip; a tuft a little lighter or darker than the next — one soft carpet, not straws)
  {
    float gh = smoothstep(0.0, 1.0, t);
#ifdef GCARD
    // (the card's root the ground's own colour — it melts into it —, lighter up to the sunlit spikes)
    // (the user: "it exactly matches terrain so that we won't even notice": the ground's colour, root to tip)
    // (the root's shade only from the side — from above a root is under the grass over it: there it was a dark
    //  stroke a card, the user's "is this fluffy to you"; from above the ground's colour, the tips a touch lighter)
    float side_ = 1.0 - smoothstep(0.35, 0.8, normalize(uCamPos - vec3(root.x, h, root.y)).y);
    vColor = col0 * mix(mix(0.86, 0.82, side_), mix(0.9, 1.0, side_), smoothstep(0.0, 0.7, t));
#else
    vec3 cg = gh < 0.5 ? mix(col0 * vec3(0.84, 0.87, 0.87), col0 * 0.92, gh * 2.0) : mix(col0 * 0.92, col0 * vec3(1.08, 1.06, 0.88), (gh - 0.5) * 2.0);
    vColor = cg * (0.92 + 0.16 * fract(aTuft.w * 9.73)) * (1.0 + gust * 0.06);
#endif
  }
  // (a tuft lit as ONE SOFT MOUND: its blades' normals tilt outward up the blade, half-way back to the ground's)
#if defined(GCARD)
  vN = N; // (the card's normal the ground's, straight up: lit as the ground it grows from)
#elif defined(GLADE_NO_DOME)
  vN = normalize(N + vec3(dir.x, 0.0, dir.y) * 0.18);
#else
  vN = normalize(mix(N, normalize(N + vec3(dir.x, 0.0, dir.y) * 0.5 * t), 0.5));
#endif
#else
  vColor = col0 * ${LOOK ? '(1.0 + face * 0.07 + (br - 0.5) * 0.24) * (br < 0.2 ? 0.66 : 1.0)' : '(1.0 + face * 0.04 + (br - 0.5) * 0.1) * (br < 0.12 ? 0.8 : 1.0)'} * (1.0 + gust * 0.08);
  // the ground's light: its soft normal, leaning a little with the blade
  vN = normalize(N + vec3(dir.x, 0.0, dir.y) * 0.18);
#endif
#ifdef GCUT_NOSUN
  vSun = 1.0;
#else
  vSun = sunVisibility(root);
#endif
  // THE LIGHT, PER VERTEX (2026-10-27, 400 fps at 1080p: the carpet is several blades deep — every pixel was lit 3–4
  // times over): a blade has one soft normal its whole length, so its light only varies along it — lit here at its
  // ~5 vertices (the sun, the sky, the headlights' paint, the back-lit tips, the haze) and interpolated; the pixel
  // only tone-maps it
  vec3 Vv = normalize(uCamPos - p);
#ifdef GLADE
  // (its own root-to-tip ramp is in the colour: only a little shade at the root)
#ifdef GCARD
  float ao = 1.0;
#else
  float ao = mix(0.86, 1.0, smoothstep(0.0, 0.7, t));
#endif
  vec3 albedo = vColor;
#else
  float ao = mix(${LOOK ? '0.58' : '0.8'}, 1.0, smoothstep(0.0, 0.85, t));
  vec3 albedo = vColor * mix(${LOOK ? '0.74, 1.17' : '0.9, 1.08'}, t);
#endif
#ifdef OTH_SHAPE
  albedo *= shapeLight(rel, N, Nb, vSun);
#endif
#ifdef GCUT_NOLIGHT
  vec3 c = albedo;
#else
  vec3 c = shade(albedo, vN, Vv, 0.85, 0.03, ao, vSun, 0.62);
  c += headlight(albedo, vN, p);
#endif
  float back = pow(max(dot(-Vv, uSunDir), 0.0), 3.0);
#ifdef GLADE
  // (the glade's VELVET: the tips glow at grazing angles — a soft, furry carpet; and translucent tips lit through
  //  against the sun, warm)
  float gh2 = t * t;
#if !defined(GLADE_NO_SHEEN) && !defined(GCARD)
  c += albedo * pow(1.0 - abs(dot(Vv, N)), 2.0) * 0.1 * gh2;
  // (the tips lit through, IN THEIR OWN COLOUR and as strong as the ground under them is — Terrain.ts "the fields'
  //  sheen", col × sun × back × 0.11; t² averages ~⅓ up a blade: × 0.33. 2026-12-02, the user, toward a low sun: "ground
  //  colour and grass colour don't match — grass looks more bright than ground": it was a fixed warm 0.3, several
  //  times a dark blade's own colour)
  c += albedo * uSunColor * back * gh2 * 0.33 * vSun;
#endif
#else
  c += albedo * uSunColor * back * t * 0.16 * vSun; // (back-lit by a low sun, the tips glow: a soft rim)
#endif
#ifdef GCUT_NOLIGHT
  vColor = c;
#else
  vColor = applyAtmos(c, p);
#endif
#ifdef GCUT_DEBUG
  vColor = col0; // (?gcut=debug: what cuts the grass, unlit — R rock near, G scree near, B the forest's floor)
#endif
  // a flower's head, lit the same way (only the flower blades pay for the second light; elsewhere it is the grass)
  vFlower = vColor;
  if (flower > 0.5) {
    vec3 fa = flowerColor(root, fract(aTuft.w * 13.1)) * (0.9 + 0.2 * br) * mix(0.9, 1.08, t);
    vec3 fc = shade(fa, vN, Vv, 0.85, 0.03, ao, vSun, 0.62) + headlight(fa, vN, p) + fa * uSunColor * back * t * 0.16 * vSun;
    vFlower = applyAtmos(fc, p);
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec3 vWorld;
in vec3 vColor;
in vec3 vFlower;
in float vT;
in vec3 vN;
in float vSun;
#ifdef GCARD
in vec2 vCard;
uniform sampler2D uClump;
#endif
#ifdef GEDGE
in float vSide;
float edgeHash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float edgeNoise(float x) { float i = floor(x), f = fract(x); return mix(edgeHash(i), edgeHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
#endif

void main() {
#ifdef GEDGE
  // THE TORN EDGE: the edge eaten into by up to ~35 % of the half width, two octaves along the blade, its own each side
  {
    float k = floor((vSide + 1.0) * 0.25), s = vSide - 4.0 * k;
    float sd = k * 7.31 + (s > 0.0 ? 3.7 : 0.0);
    float cut = (edgeNoise(vT * 9.0 + sd) * 0.6 + edgeNoise(vT * 23.0 + sd * 1.3) * 0.4) * 0.36;
    if (abs(s) > 1.0 - cut) discard;
  }
#endif
#ifdef GCARD
  // THE CLUMP'S CUT-OUT: a solid base and swept spikes, alpha-tested (its colour is the vertex's)
  // (the card's two ends thinned to nothing — no straight cut)
  if (texture(uClump, vec2(vCard.x, vT)).a < 0.5 + 0.5 * smoothstep(0.75, 1.0, abs(vCard.y)) * vT + 0.5 * smoothstep(0.92, 1.0, abs(vCard.y))) discard;
#endif
  // (lit per vertex: the vertex shader's colour, interpolated — the pixel only tone-maps it; a flower blade's top
  //  third its head's colour)
  gl_FragColor = vec4(mix(vColor, vFlower, smoothstep(0.64, 0.68, vT)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`


/**
 * THE GLADE'S COTTON (?grass=glade — tiny-world's undercoat): a soft, lumpy sheet ~10 cm over the ground, the tufts
 * growing out of it — the carpet has no gaps to the ground between its tufts. A grid round the camera, its origin
 * snapped to two of its steps (every vertex lands on an old vertex's place as it moves: the lumps never crawl); each
 * vertex on the ground there, lifted by the lumps where the grass grows (the field's growth, its approach to a track,
 * pressed flat under the car) and sunk a little under the ground where it doesn't — a road, a rock, water: unseen; its
 * colour the field's (the ground's), a little darker in the lumps' hollows, lit as the ground is. One draw.
 */
class Cotton {
  /** the near sheet (lumpy, fine) and the far one (flat, coarse — out to the grass's edge) */
  readonly mesh = new GFX.Group()
  private readonly sheets: { step: number; u: GFX.Vector4 }[] = []
  /** `near`: the lumps' reach (m); `far`: the grass's (the whole sheet's). */
  constructor(uniforms: Record<string, GFX.IUniform>, readonly near: number, readonly far: number) {
    // (THE FAR SHEET — 2026-12-01, the glade's cost: the carpet's wide blades hid the GROUND out to the grass's edge —
    //  its paint, the frame's dearest pixels, never shaded there; the glade's thin ones let it through: 0.15 ms at LOW.
    //  The cotton out there too, flat and coarse — its lumps can't be seen past the near sheet — hides it as cheaply:
    //  lit once a vertex, in the field's colour, the ground's own paint)
    this.sheet(uniforms, 0.25, near, 0, 1)
    if (far > near) this.sheet(uniforms, 1.0, far, near - 1.5, 0)
  }
  private sheet(uniforms: Record<string, GFX.IUniform>, step: number, radius: number, hole: number, lumpy: number): void {
    const m = Math.ceil((radius * 2) / step) + 1, h0 = ((m - 1) * step) / 2
    const pos = new Float32Array(m * m * 3)
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      let x = -h0 + i * step, z = -h0 + j * step
      const r = Math.hypot(x, z)
      if (r > radius) { x *= radius / r; z *= radius / r }
      const k = (j * m + i) * 3
      pos[k] = x; pos[k + 2] = z
    }
    const idx: number[] = []
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) {
      // (the far sheet: no cell the near one covers whole)
      if (hole > 0) { const x = -h0 + i * step, z = -h0 + j * step; if (Math.max(Math.hypot(x, z), Math.hypot(x + step, z), Math.hypot(x, z + step), Math.hypot(x + step, z + step)) < hole) continue }
      const a = j * m + i
      idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1)
    }
    const geo = new GFX.BufferGeometry()
    geo.setAttribute('position', new GFX.BufferAttribute(pos, 3))
    geo.setIndex(new GFX.BufferAttribute(new Uint32Array(idx), 1))
    const u = new GFX.Vector4(0, 0, this.near, this.far)
    const mat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { ...uniforms, uCotton: { value: u }, uLumpy: { value: lumpy } },
      defines: { ...rimDefines(), ...ocropDefines(), ...(urlParams().get('cottondbg') ? { COTTON_DEBUG: '' } : {}) },
      vertexShader: COTTON_VERT,
      fragmentShader: COTTON_FRAG,
    })
    mat.lampCast = false
    const mesh = new GFX.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = -32 + lumpy // (before the blades and the ground: it hides the most of the ground; the far first)
    this.mesh.add(mesh)
    this.sheets.push({ step, u })
  }
  /** The sheets round (cx, cz): each origin snapped to two of its steps (no vertex ever moves in the world). */
  update(cx: number, cz: number): void {
    for (const sh of this.sheets) { const s = sh.step * 2; sh.u.x = Math.round(cx / s) * s; sh.u.y = Math.round(cz / s) * s }
  }
}

const COTTON_VERT = /* glsl */ `
${ATMOS_GLSL}
${HEIGHT_GLSL}
${SHADOW_GLSL}
uniform sampler2D uNIn;
${NFAR_DECL}
uniform vec4 uCarBox;
uniform vec2 uCarHalf;
uniform vec4 uCotton; // the snapped origin (x, z), the lumps' reach, the sheet's (the grass's)
uniform float uLumpy; // 1: the near sheet (lumpy), 0: the far (flat — 1 cm under the near's flat edge)
${FIELD_GLSL}
out vec3 vColor;
out float vSunk;
vec3 unpackN(vec2 e) { vec2 n = e * 2.0 - 1.0; return vec3(n.x, sqrt(max(1.0 - dot(n, n), 0.0)), n.y); }
// the lumps' height over the ground (m): soft, ~0.6 m and ~0.25 m across
float lumps(vec2 p) {
  return 0.1 + (textureLod(uNoise, p * (1.0 / 4.1) + 0.13, 0.0).g - 0.5) * 0.1 + (textureLod(uNoise, p * (1.0 / 1.7) + 0.61, 0.0).b - 0.5) * 0.045;
}
void main() {
  vec2 p = position.xz + uCotton.xy;
  vec4 FA = textureLod(uFieldA, p * uField.z, 0.0), FB = textureLod(uFieldB, p * uField.z, 0.0);
  float dE = length(p - uLodPos.xz);
  // (the lumps settle flat toward the near sheet's edge; the whole sheet sinks into the ground at the grass's)
  float lk = uLumpy * (1.0 - smoothstep(uCotton.z * 0.55, uCotton.z * 0.92, dE));
  float k = (1.0 - smoothstep(uCotton.w * 0.85, uCotton.w, dE)) * min(1.0, FA.a * 2.0) * mix(0.1, 1.0, min(1.0, FB.r * 1.15));
  // (pressed flat under the car, as the blades are)
  vec2 rc = p - uCarBox.xy;
  vec2 rl = vec2(rc.x * uCarBox.z - rc.y * uCarBox.w, rc.x * uCarBox.w + rc.y * uCarBox.z);
  k *= 1.0 - 0.9 * step(abs(rl.x), uCarHalf.x + 0.2) * step(abs(rl.y), uCarHalf.y + 0.2);
  float g = terrainHeight(p), L = lk > 0.0 ? lumps(p) : 0.11;
  // (WHERE NOTHING GROWS — rock, a road, water — SUNK HALF A METRE, not 5 cm: 2026-12-02, the user: "on rocks we have
  //  this dark grey, only come when you reach there — remove that" — the sheet's own grid (25 cm / 1 m) samples the
  //  height at other points than the terrain's mesh, and wherever that mesh lay more than 5 cm under it the sunk
  //  sheet came up through the rock: lens-shaped patches in the rock's grey, round the camera only. The grass's edge
  //  as before: the extra sink only where k is under 0.3 — the sheet is under the ground there anyway)
  // (… and where NOTHING AT ALL grows, TEN METRES — 2026-12-06, the user's frame of grey rock beside the car: "it's
  //  shown only near the car and under the car". The drawn ground is triangles over 2 m cells near you (4 m, 8 m
  //  further), the sheet the true height every 25 cm (1 m far): in a crease or over a bump of rock the triangles cut
  //  under the true surface — by more than the half metre on 1 % of the rock's 2 m cells, up to 3 m on a cliff, 7 m on
  //  4 m cells (measured) — and the sunk sheet came up through them, round the camera only. Under the ground it's never
  //  seen however deep; ?cottondbg=1 paints the sunk sheet magenta: none on screen at 48 rock spots)
  vec3 wp = vec3(p.x, g + k * mix(0.11 - 0.01 * (1.0 - uLumpy), L, lk) - 0.05 * (1.0 - k) - 0.45 * (1.0 - smoothstep(0.0, 0.3, k)) - 10.0 * (1.0 - smoothstep(0.0, 0.1, k)), p.y);
  // the ground's normal (the box's, the world's past it), bent by the lumps' slope
  vec3 N;
  float eb = uBoxHalf - uInGrid.y;
  if (abs(p.x) < eb && abs(p.y) < eb) N = unpackN(textureLod(uNIn, ((p - uInGrid.z) / uInGrid.y + 0.5) / uInGrid.x, 1.0).rg);
  else N = unpackN(textureLod(uNFar, ((p - uFarGrid.z) / uFarGrid.y + 0.5) / uFarGrid.x, 0.0).rg);
  if (lk > 0.0) {
    const float e = 0.12;
    vec2 dL = vec2(lumps(p + vec2(e, 0.0)) - lumps(p - vec2(e, 0.0)), lumps(p + vec2(0.0, e)) - lumps(p - vec2(0.0, e))) * k * lk / (2.0 * e);
    N = normalize(N - vec3(dL.x, 0.0, dL.y));
  }
  // THE TERRAIN'S OWN COLOUR (2026-12-20, the user: "re-add it with the exact same colour as the terrain — I can see the
  // difference"): the ground's paint (the field's) lit as Terrain.ts lights grassy ground — the blades' shade on it
  // (−14 %, lifting toward the grass's edge as the terrain's does), its roughness 0.92, specular 0.04, wrap 0.62, the
  // back-lit sheen; no darkening of its own in the hollows (it was 5–16 % darker than the ground everywhere)
  float sunV = sunVisibility(p);
  vec3 col = FA.rgb * FA.rgb * (1.0 - 0.14 * (1.0 - smoothstep(uCotton.w * 0.3, uCotton.w * 0.95, dE)));
  vec3 V = normalize(uCamPos - wp);
  vec3 c = shade(col, N, V, 0.92, 0.04, 1.0, sunV, 0.62) + headlight(col, N, wp);
  c += col * uSunColor * pow(max(dot(-V, uSunDir), 0.0), 3.0) * 0.11 * smoothstep(-0.1, 0.4, dot(N, uSunDir)) * sunV;
  vColor = applyAtmos(c, wp);
  vSunk = 1.0 - smoothstep(0.0, 0.3, k);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`
const COTTON_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec3 vColor;
in float vSunk;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#ifdef COTTON_DEBUG
  // (?cottondbg=1 — a measurement: the sheet where it's meant to be SUNK, magenta; the rest not drawn)
  if (vSunk < 0.5) discard;
  gl_FragColor = vec4(1.0, 0.0, 1.0, 1.0);
#endif
}
`

/**
 * THE GRASS FIELD (2026-11-03, docs/MIGRATION.md — every blade vertex read the map and ran groundPaint at its root:
 * ~20 texture reads and the whole paint, the same ~45 times over for a tuft's blades and their vertices). What a ROOT
 * gets from the map — its paint (the ground's colour; the desert's own grass), whether it grows (rock, water, forest,
 * snow, scree, the tracks, mud, a boulder's foot), how far it comes up toward a track / rock (approach), the field's
 * dryness (tall) and the wildflower drift — baked into two RGBA8 maps of world-space texels (12.5 cm) round the camera
 * as it moves: the window kept within 2 m of centred, each texel whose ground changed re-baked (TOROIDAL — texel c holds
 * the window's ground X ≡ c mod n, read with wrap: nothing is copied as it slides). A blade vertex reads two texels.
 * The bake reads the paint's noise at mip 0, as the vertex shader did; the colour is stored as its square root (the
 * dark greens keep their steps in 8 bits), approach / 1.15.
 */
class GrassField {
  readonly uniforms: Record<string, GFX.IUniform>
  private readonly n: number
  private readonly t = 0.125
  private readonly rt: GFX.WebGLRenderTarget
  private readonly scene = new GFX.Scene()
  private readonly cam = new GFX.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly win = new GFX.Vector4()
  /** (Direct3D) the bake packed into one output, then laid out — PackBake.ts */
  private readonly pack: PackBake | null
  private wx = NaN
  private wz = NaN

  constructor(private readonly renderer: GFX.WebGLRenderer, radius: number, grass: Record<string, GFX.IUniform>, source: GFX.ShaderSource) {
    // the window: the grass's reach + 2 m of drift + a margin, in whole 16-texel steps
    this.n = Math.ceil((2 * (radius + 6)) / this.t / 16) * 16
    this.rt = new GFX.WebGLRenderTarget(this.n, this.n, { count: 2, type: GFX.UnsignedByteType, depthBuffer: false, minFilter: GFX.LinearFilter, magFilter: GFX.LinearFilter, repeat: true })
    this.uniforms = {
      uFieldA: { value: this.rt.textures[0] },
      uFieldB: { value: this.rt.textures[1] },
      uField: { value: new GFX.Vector4(this.n, this.t, 1 / (this.n * this.t), 0) },
    }
    this.pack = packBakes() ? new PackBake(this.n, 2, this.win) : null
    const mat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { ...grass, ...this.uniforms, uWin: { value: this.win } },
      ...source,
      depthTest: false,
      depthWrite: false,
      // (NOT CULLED, 2026-11-03: the triangle writes clip space itself, so on WebGPU — where a bottom-origin target is
      //  drawn with the projection flipped and the front face swapped to match — it faced away and was culled: the
      //  field stayed empty and no grass grew, on WebGPU only)
      side: GFX.DoubleSide,
    })
    // one triangle over the whole target; the texels whose ground didn't change discard
    const geo = new GFX.BufferGeometry()
    geo.setAttribute('position', new GFX.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const mesh = new GFX.Mesh(geo, mat)
    mesh.frustumCulled = false
    this.scene.add(mesh)
  }

  /** Re-bake the whole window at the next update (the footprint changed under it — Rocks.mark). */
  refresh(): void { this.wx = NaN }

  /** Keep the window on the camera: re-bake what a move uncovered (nothing while it stays within 2 m). */
  update(cx: number, cz: number): void {
    const step = 16, n = this.n, t = this.t
    const wx = Math.floor((cx / t - n / 2) / step) * step, wz = Math.floor((cz / t - n / 2) / step) * step
    if (wx === this.wx && wz === this.wz) return
    // (the first bake, or a jump past the window: every texel — "before" a whole window away matches none)
    const all = Number.isNaN(this.wx) || Math.abs(wx - this.wx) >= n || Math.abs(wz - this.wz) >= n
    this.win.set(wx, wz, all ? wx + 4 * n : this.wx, all ? wz + 4 * n : this.wz)
    this.wx = wx
    this.wz = wz
    const r = this.renderer, target = r.getRenderTarget(), auto = r.autoClear
    r.setRenderTarget(this.rt)
    r.autoClear = false
    // (its pipeline compiled off the thread the first time — GFX.asyncDraws: not drawn till it's made, the whole
    //  window baked at the next update)
    const draw = () => r.render(this.scene, this.cam)
    if (this.pack ? this.pack.run(r, this.rt, draw, n) : GFX.asyncDraws(draw)) this.wx = NaN
    r.setRenderTarget(target)
    r.autoClear = auto
  }

  dispose(): void { this.rt.dispose() }
}

/** The field's bake for this tier — nothing of it from the map (earlyShaders.ts begins it before there is one). */
export function fieldShader(tier: Tier): GFX.ShaderSource {
  const paved = terrainShader(tier).defines.OTH_PAVE !== undefined, pack = packBakes()
  return { defines: { ...rimDefines(), ...ocropDefines(), ...(paved ? { OTH_PAVE: '' } : {}), ...(gladeOn() ? { GLADE: '', ...gladeOff() } : {}), ...gcut(), ...(pack ? { OTH_HEIGHT_LOOPS: '' } : {}) }, vertexShader: FIELD_VERT, fragmentShader: pack ? packedFrag(FIELD_FRAG) : FIELD_FRAG }
}

const FIELD_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`

const FIELD_FRAG = /* glsl */ `
${ATMOS_GLSL}
${HEIGHT_GLSL}
#define PAINT_TEX(uv) textureLod(uNoise, uv, 0.0)
${PAINT_GLSL}
${SHADOW_GLSL}
uniform sampler2D uMask;
uniform sampler2D uOwn;
uniform sampler2D uNIn;
${NFAR_DECL}
uniform sampler2D uRocks;
uniform sampler2D uTrail;
uniform float uTrailHW;
#define ROAD_TEX(uv) textureLod(uRoad, uv, 0.0)
${ROAD_GLSL}
uniform vec4 uMaskGrid;
uniform vec4 uField;
uniform vec4 uWin; // the window's first texel (x, z) now, and before
#ifdef OTH_PAVE
${PAVE_FRAME_GLSL}
#endif
uniform highp sampler2D uFloors;
uniform vec4 uFloorGrid; // cells a side (0: none), metres a cell, the grid's first corner
uniform sampler2D uCanopy;
uniform vec4 uCanopyGrid; // (Grass.setCanopy) the box's texels a side (0: none yet), metres a texel, the first texel's corner, the atlas's width
uniform vec4 uCanopyOutGrid; // (Grass.setCanopyOut) the outland's, the same (0: not placed yet; beside the box's), the atlas's height
uniform vec4 uStripA0; uniform vec4 uStripB0; uniform vec4 uStripA1; uniform vec4 uStripB1;
uniform vec4 uStripA2; uniform vec4 uStripB2; uniform vec4 uStripA3; uniform vec4 uStripB3;
${STRIP_COVER_GLSL}
// (an airstrip's cover at p — Grass.setStrips; Airstrips.ts STRIP_COVER_GLSL, the surface's own: the same islands at its
//  edge. kind out; e out: how far into its edge, the nearest strip's)
float stripIn(vec2 p, vec4 A, vec4 B, inout float kind, inout float e) {
  if (B.z < 0.5) return 0.0;
  vec2 d = p - A.xy;
  float u = d.x * A.w + d.y * A.z, v = d.x * A.z - d.y * A.w; // (along: sin, cos — across: cos, −sin)
  if (abs(u) > B.x + 20.0 || abs(v) > ${FADE_HW + 6}.0) return 0.0;
  kind = B.z;
  e = min(e, stripE(vec2(u, v), B.x));
  return stripCover(vec2(u, v), B.x);
}
layout(location = 0) out highp vec4 oA;
layout(location = 1) out highp vec4 oB;

// (a stone floor of the outland here? — Grass.setFloors: the 3 × 3 cells round the root, a turned rectangle each)
float onFloor(vec2 root) {
  int n = int(uFloorGrid.x);
  if (n < 1) return 0.0;
  ivec2 c = ivec2(floor((root - uFloorGrid.z) / uFloorGrid.y));
  float k = 0.0;
  // (a cell's two rectangles: its floor, then its COURT — neither wider than a cell, so the 3 × 3 round the root hold them)
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 q = c + ivec2(i, j);
    if (q.x < 0 || q.y < 0 || q.x >= n || q.y >= n) continue;
    for (int sl = 0; sl < 3; sl++) {
      int o = sl * 6 * n;
      float hw = texelFetch(uFloors, ivec2(q.x, q.y + 2 * n + o), 0).r;
      if (hw <= 0.0) continue;
      vec2 d = root - vec2(texelFetch(uFloors, ivec2(q.x, q.y + o), 0).r, texelFetch(uFloors, ivec2(q.x, q.y + n + o), 0).r);
      float cs = texelFetch(uFloors, ivec2(q.x, q.y + 4 * n + o), 0).r, sn = texelFetch(uFloors, ivec2(q.x, q.y + 5 * n + o), 0).r;
      // (world → the floor's own frame: Wardens' at() turned back — x' = x cos − z sin, z' = x sin + z cos)
      vec2 l = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
      float hd = texelFetch(uFloors, ivec2(q.x, q.y + 3 * n + o), 0).r;
      if (sl == 0) { if (abs(l.x) < hw && abs(l.y) < hd) k = 1.0; }
      else if (sl == 1) k = max(k, 0.68 * (1.0 - smoothstep(0.72, 1.0, max(abs(l.x) / hw, abs(l.y) / hd))));
      else k = max(k, 0.94 * (1.0 - smoothstep(0.45, 1.0, abs(l.x) / hw)) * (1.0 - smoothstep(0.9, 1.0, abs(l.y) / hd)));   // (a path: bare down its middle)
    }
  }
  return k;
}

vec3 unpackN(vec2 e) { vec2 n = e * 2.0 - 1.0; return vec3(n.x, sqrt(max(1.0 - dot(n, n), 0.0)), n.y); }

void main() {
  // this texel's ground in the window, now and before
  vec2 c = floor(gl_FragCoord.xy);
  vec2 X = uWin.xy + mod(c - uWin.xy, uField.x);
  vec2 X0 = uWin.zw + mod(c - uWin.zw, uField.x);
  if (X.x == X0.x && X.y == X0.y) discard;
  vec2 root = (X + 0.5) * uField.y;
  // (the grass vertex shader's root, as it was before 2026-11-03)
#ifdef OTH_HEIGHT_LOOPS
  float relR; vec3 slope2;
  float h = heightsAt(root, abs(root.x) > uBoxHalf - uInGrid.y || abs(root.y) > uBoxHalf - uInGrid.y, relR, slope2);
#else
  float h = terrainHeight(root);
#endif
  vec4 m; { vec2 t = (root - uMaskGrid.z) / uMaskGrid.y, i = floor(t), f = t - i; m = textureLod(uMask, (i + f * f * (3.0 - 2.0 * f) + 0.5) / uMaskGrid.x, 0.0); }   // (eased in its cell, as Terrain.ts gridUvS)
  // THE GROUND'S OWN NORMAL — the one the terrain paints with where the grass grows: mip 0 (~1 m texels; groundNormal's
  // 0.8 is a BIAS on the automatic level, which up close — a pixel, or a near cache texel, far under a texel — clamps to
  // mip 0). It was 2.5 mips (~6 m): a track's narrow cut, steep enough for the terrain to paint it grey scree, read
  // gentle here — and grew grass all over the rock (2026-11-06, the user: "where ever the place is if its rock texture
  // then no grass must be there"). The same steepness, the same rock and scree: no blade where the ground shows stone
  vec3 N = unpackN(textureLod(uNIn, ((root - uInGrid.z) / uInGrid.y + 0.5) / uInGrid.x, 0.0).rg);
  vec4 trailT = textureLod(uTrail, ((root - uInGrid.z) / uInGrid.y + 0.5) / uInGrid.x, 0.0); // (R the track, B A the mud, flowers)
  float trail = trailT.r * 8.0;
  // THE OUTLAND (2026-11-10 — the playable land beyond the box, MapData.play): the box's normal, mask and track
  // textures end at its edge (their rim texel was read for everything beyond: grass grew up the gorges' cliffs). Out
  // there the ground's own slope, from its heights (this is the bake — a few texels a frame, not the blades' shader)
  // (2026-11-11: … and the ground's own MASK — the terrain's outlandMask, from the same normal the terrain paints with
  //  and the same noises: the blades take the field's gold or green, thin on the forest's floor, none on its rock)
  Paint pn = paintNoise(root);
  float floorK = 0.0;
  {
    float eb = uBoxHalf - uInGrid.y;
    if (abs(root.x) > eb || abs(root.y) > eb) {
      N = unpackN(textureLod(uNFar, ((root - uFarGrid.z) / uFarGrid.y + 0.5) / uFarGrid.x, 0.0).rg);
#ifdef OTH_OCROP
      // (on a way's cut and banks the slope the ground is LIT and painted with — Terrain.ts VERT's vLedgeN, the drawn heights
      //  2 m either side — not the 8 m grid's: read steep there, the blades were left out as on rock, in dark wedges down
      //  every lane's bank — 2026-12-17, the user's picture: "patches")
      { float cyG; if (ledgeCut(root, 1e4, cyG) > 0.35) 
#ifdef OTH_HEIGHT_LOOPS
        N = normalize(slope2);
#else
        N = normalize(vec3(terrainHeight(root - vec2(2.0, 0.0)) - terrainHeight(root + vec2(2.0, 0.0)), 4.0, terrainHeight(root - vec2(0.0, 2.0)) - terrainHeight(root + vec2(0.0, 2.0))));
#endif
      }
#endif
      m = outlandMask(root, 1.0 - N.y, h, pn.big, pn.mid); { float st = stonyAt(root, pn.mid.g); m.r = max(m.r, st); m.a *= 1.0 - st; } trail = 99.0; trailT = vec4(0.0, 0.0, gWetO, meadowAt(root, pn.mid.b));
      floorK = onFloor(root);
    } else {
      // (the box's rim: its mask and normal handed over to the outland's, as the ground's — Terrain.ts boxRim / boxRimN)
      float rim = boxRim(root, (pn.big.g - 0.5) * 100.0 + (pn.mid.r - 0.5) * 40.0), kn = boxRimN(root);
      if (kn > 0.0) N = normalize(mix(N, unpackN(textureLod(uNFar, ((root - uFarGrid.z) / uFarGrid.y + 0.5) / uFarGrid.x, 0.0).rg), kn));
      if (rim > 0.0) {
        vec4 mo = outlandMask(root, 1.0 - N.y, h, pn.big, pn.mid); { float st = stonyAt(root, pn.mid.g); mo.r = max(mo.r, st); mo.a *= 1.0 - st; }
        m = mix(m, mo, rim);
        trailT.ba = mix(trailT.ba, vec2(gWetO, meadowAt(root, pn.mid.b)), rim);
      }
    }
  }
  // (the blade's colour is the FIELD's: painted without the track, so the blades at its edge don't take the earth)
  // (an outland road — scripts/oth/wilds.py — is a track here: its edge where the box's tracks' is)
  { float rd = roadCentre(root) - (uRoadG.z - uTrailHW); if (rd < trail) trail = rd; }
  // (… and a narrow way — paths.ts: its edge where the track's is, so the same blades keep off it)
  { float pd = pathCentre(root) - (PATH_HW - uTrailHW); if (pd < trail) trail = pd; }
  // (the rock's breadth round a way: the box's mask 10 m each side — paint.ts gRockWide)
  gRockWide = -1.0;
  if (abs(root.x) < uBoxHalf && abs(root.y) < uBoxHalf) { float w = 0.0; for (int k = 0; k < 4; k++) { vec2 o = k < 2 ? vec2(k == 0 ? 10.0 : -10.0, 0.0) : vec2(0.0, k == 2 ? 10.0 : -10.0); w += textureLod(uMask, ((root + o - uMaskGrid.z) / uMaskGrid.y + 0.5) / uMaskGrid.x, 0.0).r; } gRockWide = w * 0.25; }
  Ground g = groundPaint(root, m, h, 1.0 - N.y, pn, 0.0, 99.0, uTrailHW, 0.0); // (no painted shrub dots under the grass: the bushes are real there)
  // (the early snow, Terrain.ts earlySnow: where it lies solid, no blade; in the dusting the tips stand through it)
  // (… and none in a lake or on its wet shore; none where the snowland's snow lies — snowland.ts — the tips through its patches)
  g.snow = max(g.snow, smoothstep(0.45, 0.85, snowLand(root, 1.0 - N.y, pn.mid.g, pn.fine.g, pn.mid.b, g.forest)));
  { float eb2 = uBoxHalf - uInGrid.y; if (abs(root.x) > eb2 || abs(root.y) > eb2) { float sline; g.snow = max(max(g.snow, smoothstep(0.5, 0.9, snowFall(root, h, pn.big.r, pn.mid.g, pn.fine.g, pn.mid.b, sline))), smoothstep(-0.32, -0.2, lakeDepth(root, h))); } }
  float tx = trail < uTrailHW + 3.5 ? trackEdge(root, trail) : trail; // (beyond its reach the edge changes nothing: exact)
  float onTrack = 1.0 - smoothstep(uTrailHW - 0.35, uTrailHW + 0.15, tx); // (trackMask, its ragged distance kept)
  float roadBack = onTrack > 0.01 ? roadGrassBack(m, pn, trail) : 0.0;   // (the grass back over the road in patches — paint.ts)
  // (the blades over a patch's whole reach, its feathered rim too — 2026-12-20, the user's picture: past the nearest blades
  //  a patch's rim, the road's earth half mixed into the green, showed as flat pale-green paint with few blades on it)
  roadBack = smoothstep(0.0, 0.4, roadBack);
  onTrack *= 1.0 - roadBack;
  // (none on rock, snow, the water's gravel and the earth band along it; thinner under the forest)
  // (never on rock: none where the ground shows any rock or scree tint at all — the user: "never put grass on rock")
  // (thinner UNDER THE TREES: their crowns' stamp in the box — Grass.setCanopy —, the forest mask's floor past it)
  float shaded = g.forest;
  { vec2 atlas = vec2(uCanopyGrid.w, max(uCanopyOutGrid.w, uCanopyGrid.x));
    if (uCanopyGrid.x > 0.5 && abs(root.x) < uBoxHalf && abs(root.y) < uBoxHalf) shaded = textureLod(uCanopy, ((root - uCanopyGrid.z) / uCanopyGrid.y + 0.5) / atlas, 0.0).r;
    else if (uCanopyOutGrid.x > 0.5 && abs(root.x) < -uCanopyOutGrid.z && abs(root.y) < -uCanopyOutGrid.z) shaded = textureLod(uCanopy, ((root - uCanopyOutGrid.z) / uCanopyOutGrid.y + 0.5 + vec2(uCanopyGrid.x + 1.0, 0.0)) / atlas, 0.0).r; }
  float grow = (1.0 - smoothstep(0.02, 0.1, g.rock)) * (1.0 - smoothstep(0.855, 0.875, m.b)) * (1.0 - 0.6 * shaded) * (1.0 - g.snow) * (1.0 - smoothstep(0.02, 0.1, g.scree));
  grow *= (1.0 - smoothstep(0.3, 0.6, onTrack)); // (off the track)
  grow *= 1.0 - floorK; // (… and off a stone floor of the outland)
  // (and a little short of the scree: the terrain's far paint reads its noise blurred, which moves a patch's edge a
  //  metre or two from where this sharp bake puts it — the blades stop before the grey starts, wherever it's drawn;
  //  they were already shortened to a third there: approach)
  grow *= 1.0 - smoothstep(0.45, 0.75, g.screeNear);
  vec2 mudB = trailT.ba;
  // (THE WETLANDS — 2026-12-12: mudB.r their zone; wetShape, the terrain's own, the water and its clay bank: no grass on
  //  either, REEDS at the clay's outer rim — the cattails of the user's pictures)
  float mud = wetShape(root, mudB.r, step(max(abs(root.x), abs(root.y)), uBoxHalf - uInGrid.y)).y;
  // (WILDFLOWERS: mud.bin G, the drift — once one blade in ~5 there in bloom at its top; none now: Flowers.ts's clumps)
  grow *= 1.0 - smoothstep(0.25, 0.55, mud); // (none in the mud: a reedy fringe round it, below)
  // (GREYWATER MARSH: grass in its patches — Terrain.ts — and out on the clay TUSSOCKS, ~1–3 m clumps a few metres apart:
  //  2026-12-17, the user: "i dont see grass and bushes there")
  grow *= mix(1.0, 0.9 * smoothstep(0.6, 0.74, textureLod(uNoise, root * (1.0 / 9.0) + vec2(0.27, 0.11), 0.0).g), smoothstep(0.35, 0.65, marshMud(root, marshK(root))));
  // (… and in CLUMPS — the user: "some clump bigger and some smaller to feel natural": tussocks ~3–8 m, from half the
  //  height to nearly twice it)
  float mkR = marshK(root);
  if (mkR > 0.02) grow *= mix(1.0, mix(0.9, 2.0, smoothstep(0.32, 0.72, textureLod(uNoise, root * (1.0 / 5.3) + vec2(0.41, 0.77), 0.0).r * 0.75 + textureLod(uNoise, root * (1.0 / 1.7) + vec2(0.13, 0.59), 0.0).g * 0.25)), smoothstep(0.02, 0.2, mkR));
  if (root.x > ${SEA_BOX[0]}.0) grow *= smoothstep(${(SEA_LEVEL + 1.5).toFixed(1)}, ${(SEA_LEVEL + 2.5).toFixed(1)}, h);   // (none on the SEA'S beach — lakeland.ts; Terrain.ts paints it sand)
  // (none on a lake's or a pond's floor — mapPrep.ts waterOwner G: the depth under it, 128 + 64 / m; the desert's oasis
  //  grew a carpet under the lagoon's shallows)
  // (the box's own maps — the boulders' footprint, the water's owner — cover the BOX only — 2026-11-13, the user: "some
  //  place dont grow grass": read past it, a clamped rim texel ran on as a bare band straight across the outland, ~36 m
  //  wide wherever a boulder touched the rim. Outside the box: neither — its lakes are lakeDepth's, above)
  float inFp = step(abs(root.x), uBoxHalf) * step(abs(root.y), uBoxHalf);
  float under = (textureLod(uOwn, ((root - uMaskGrid.z) / uMaskGrid.y + 0.5) / uMaskGrid.x, 0.0).g * 255.0 - 128.0) / 64.0;
  grow *= 1.0 - inFp * smoothstep(-0.02, 0.06, under);
  vec2 inUv = ((root - uInGrid.z) / uInGrid.y + 0.5) / uInGrid.x;
  float growBase = grow;
  // (none at a boulder's foot — from 0.15 of its stamp, not its faintest trace: a grass pocket's stone (Rocks.pockets),
  //  one node of the 2 m grid, had a bare ring ~1.5 m round it, read bilinear — 2026-12-18, the user: "where is the
  //  grass?"; a boulder's own stamp rises 0 → 1 over its last 30 %: its edge moves in ~5 %)
  grow *= 1.0 - inFp * smoothstep(0.15, 0.35, textureLod(uRocks, inUv, 0.0).r);
  // GRASS BETWEEN THE STONES (2026-11-08, the user: "in between the rocks some random 1 or 2 grass — a more natural
  // feel"): on a place's paving (Landmarks keeps the field off it) a tuft comes up here and there — in about one in 5
  // patches of 0.6 m (more toward the paving's edge), only where the root is in a JOINT (the paving's texture, square
  // to its place, as the terrain lays it — or at a stone's worn rim), short (its approach half)
  float tuft = 0.0;
#ifdef OTH_PAVE
  vec4 PF;
  float pv = paveFrame(root, PF) ? textureLod(uTrail, inUv, 0.0).g : 0.0;
  if (pv > 0.05) {
    vec2 cell = floor(root / 0.6);
    float r = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
    float ph = textureLod(uPave, paveUv(root, PF), 0.0).r;
    tuft = step(r, 0.16 + 0.14 * (1.0 - pv)) * (1.0 - smoothstep(0.35, 0.55, ph)) * smoothstep(0.05, 0.3, pv);
    grow = max(grow, growBase * tuft * 0.85);
  }
#endif
  // SHORTER TOWARD BARE GROUND (the user: "when the grass comes to rock or the path, its height must reduce
  // gradually"): full height a few metres off, a tenth where it stops — the track by its ragged edge's distance (over
  // 2.5 m), terrain rock / scree by their fields read early (~2–6 m), a boulder by its footprint blurred a mip and a
  // half up (~3 m round it). (The water's banks keep their edge: the mask can't tell a bank from a wet meadow.)
  float approach = smoothstep(uTrailHW, uTrailHW + 2.5, tx);
  approach = max(approach, roadBack);   // (a patch of grass back on a road: its blades all but full, not the edge's tenth)
  approach = min(approach, (1.0 - g.rockNear) * (1.0 - g.screeNear));
  // (… only at the stone's very edge now — 2026-12-18, the user: "wherever we have rocks put bigger grass clumps near it":
  //  a few metres out the TUSSOCKS, fieldTall below)
  approach = min(approach, 1.0 - inFp * smoothstep(0.3, 0.75, textureLod(uRocks, inUv, 1.0).r));
  // (THE TUSSOCKS ROUND A BOULDER: within ~6 m of its footprint (a wider mip of it), in clumps ~2.5 m across from the
  //  noise — half as tall again to two and a half times, thickest nearest the stone; nothing a frame: the field's bake)
  float nearRock = inFp * smoothstep(0.004, 0.05, textureLod(uRocks, inUv, 2.2).r);
  // (… and SHORT, not gone, in the thin ring at a footprint's very edge (its faintest trace, ~0.5 m): a grass pocket's
  //  smooth pebbles round its big stone show there (Rocks.pockets — 2026-12-18, the user: "put the small rock near the
  //  big rock"); the tussocks start past it)
  float foot0 = inFp * smoothstep(0.01, 0.12, textureLod(uRocks, inUv, 0.0).r);
  approach = min(approach, mix(1.0, 0.35, foot0));
  float rockTall = (1.0 - foot0) * nearRock * (0.35 + 1.15 * smoothstep(0.4, 0.72, textureLod(uNoise, root * (1.0 / 2.6) + vec2(0.63, 0.21), 0.0).b)) * mix(0.6, 1.0, smoothstep(0.02, 0.2, textureLod(uRocks, inUv, 1.4).r));
  approach = max(approach * (1.0 - smoothstep(0.1, 0.3, mud)), smoothstep(0.08, 0.25, mud) * 1.15); // (REEDS: the marsh's edge tall)
  approach = max(approach, tuft * 0.5); // (a tuft between the stones: short, but there)
  approach *= 1.0 - 0.72 * floorK; // (a court's grass short — onFloor)
  // THE AIRSTRIPS (Airstrips.ts — 2026-12-02): none on a bare strip, MOWN short and greener on the meadow's — and at
  // their edges the grass comes back where the surface thins (its islands), short and sparse first, its full height
  // ~10 m past the usable edge (the user: "a proper transition … not sudden")
  float sKind = 0.0, sE = 9.0;
  float sIn = max(max(stripIn(root, uStripA0, uStripB0, sKind, sE), stripIn(root, uStripA1, uStripB1, sKind, sE)), max(stripIn(root, uStripA2, uStripB2, sKind, sE), stripIn(root, uStripA3, uStripB3, sKind, sE)));
  float mown = sKind > 0.5 && sKind < 1.5 ? sIn : 0.0;
  if (sKind > 1.5) grow *= (1.0 - sIn) * mix(0.35, 1.0, smoothstep(0.0, 1.2, sE)); // (and sparser near it: thinning, not a line)
  approach = mix(approach, min(approach, 0.16), mown);
  if (sKind > 0.5) approach = min(approach, mix(sKind > 1.5 ? 0.3 : 0.45, 1.0, smoothstep(0.0, 1.5, sE)));
  // (the desert's too, 2026-11-04: its blades take the ground's colour — the oasis floor's green, olive and khaki at its
  //  edge (paint.ts) — as the valley's do; they had a colour of their own over a red ground)
  vec3 col0 = g.col;
  col0 = mix(col0, vec3(0.13, 0.2, 0.06), mown * 0.65); // (the mown strip's green)
#ifndef OTH_HEIGHT_LOOPS
  float relR = groundRelief(root);
#endif
  oA = vec4(sqrt(max(col0, vec3(0.0))), clamp(grow * 0.5, 0.0, 1.0));
#ifdef GCUT_DEBUG
  // (?gcut=debug — what cuts the grass, a blade everywhere at full height: R rock near, G scree near, B under the trees)
  oA = vec4(sqrt(vec3(g.rockNear, g.screeNear, shaded)), 1.0); approach = 1.15;
#endif
#if defined(GLADE) && !defined(GLADE_NO_MOUND) && !defined(GLADE_NO_FIELDMOUND)
  // (?grass=glade — 2026-12-01: B.g the blade's TALLNESS × its MOUNDS — taller in soft rounded patches ~5 m across,
  //  the paint's noise, slow — 0.68 … 1.62 as (0.6 + 1.1 g): the grass's vertex reads it with the rest of the field,
  //  the noise no longer fetched at every vertex)
  float fieldTall = mix(0.95, 1.45, smoothstep(0.2, 0.8, m.g)) * (0.72 + 0.4 * smoothstep(0.32, 0.68, textureLod(uNoise, root * (1.0 / 23.0) + 0.37, 0.0).g));
  fieldTall *= 1.0 + rockTall;
  oB = vec4(clamp(approach / 1.15, 0.0, 1.0), clamp((fieldTall - 0.6) / 2.0, 0.0, 1.0), mudB.g, clamp(relR * 0.25 + 0.5, 0.0, 1.0));
#else
  oB = vec4(clamp(approach / 1.15, 0.0, 1.0), m.g, mudB.g, clamp(relR * 0.25 + 0.5, 0.0, 1.0)); // (A: the small shapes, ±2 m)
#endif
}
`

/** a tree's crown (radius r, softened 2 m out) stamped on a canopy grid of n × n texels `step` m apart from −half */
function stampCrown(d: Uint8Array, n: number, step: number, half: number, x: number, z: number, r: number): void {
  const reach = r + 2
  const i0 = Math.max(0, Math.floor((x - reach + half) / step)), i1 = Math.min(n - 1, Math.ceil((x + reach + half) / step))
  const j0 = Math.max(0, Math.floor((z - reach + half) / step)), j1 = Math.min(n - 1, Math.ceil((z + reach + half) / step))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dist = Math.hypot(i * step - half - x, j * step - half - z)
    const t = Math.min(1, Math.max(0, (reach - dist) / (reach - r + 1))), c = Math.round(255 * t * t * (3 - 2 * t))
    const o = j * n + i
    if (c > d[o]) d[o] = c
  }
}
