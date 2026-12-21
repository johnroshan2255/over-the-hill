import { urlParams } from '../devtools'
import * as GFX from './gfx'
import { lodEye } from './LodEye'
import { parklandOf } from './Trees'
import type { Horizon } from './Horizon'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import { SNOWCAP_GLSL, SNOWLAND_GLSL } from './snowland'
import { type MapData, ROCK_BARE } from './MapData'
import type { Tier } from './quality'
import { gameParams } from '../settings'
import { cellSeed, type Rocks } from './Rocks'
import { grovesOf } from './Groves'
import { MARSH_POLY, marshK } from './lakeland'
import { LEAF_GLSL } from './leafTexture'
import { PLANT_VALUE_GLSL } from './paint'
import { SHADOW_GLSL, type TerrainShadow } from './TerrainShadow'

/**
 * BUSHES — Over-the-Hill shrubs, built like the broadleaf crowns (the user: "make the bushes the same way as the
 * leaves"): a few low clumps of LEAF CARDS showing tiny separate leaves with gaps between them (leafTexture.ts),
 * a dark woody core, soft-shaded as one round volume, dark at the foot. Green shrubs,
 * dark junipers and a few autumn-red bushes, scattered over the slopes and meadows — thicker in the green hollows and
 * along the forest edges, never on a track, in water or on rock. Placed once (deterministic, a jittered 9 m grid).
 *
 * 2 LODs (one instanced draw each): 5 clumps × 6 cards near (`tier.bushNear`, 128 vertices), 3 × 3 bigger cards to
 * `tier.bushReach` (40); beyond, the ground's painted shrub dots take over.
 */
const TILE = 64
const STRIDE = 7 // x, y, z, size, rotation, kind, seed

const _dir = new GFX.Vector3()
export class Bushes {
  readonly group = new GFX.Group()
  /** (grown once by append: the outland's, placed after the game has begun) */
  data: Float32Array
  count: number
  private readonly tiles = new Map<number, number[]>()
  private readonly lods: { geo: GFX.InstancedBufferGeometry; a0: GFX.InstancedBufferAttribute; a1: GFX.InstancedBufferAttribute; max: number; n: number }[] = []
  private readonly frustum = new GFX.Frustum()
  private readonly pv = new GFX.Matrix4()
  private readonly box = new GFX.Box3()
  private readonly lastPos = new GFX.Vector3(1e9, 0, 0)
  private readonly lastDir = new GFX.Vector3()
  private readonly near: number
  private readonly reach: number
  drawn = [0, 0]

  /** placed: the bushes already placed (placeBushes, a row a step — World.build); else placed here. */
  constructor(private readonly map: MapData, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, rocks: Rocks, leafTex: GFX.Texture, placed?: Float32Array) {
    this.near = tier.bushNear
    this.reach = tier.bushReach
    if (!placed) { const out: number[] = []; for (const _ of placeBushes(map, rocks, out)); placed = new Float32Array(out) }
    this.data = placed
    this.count = 0
    this.tile(this.data.length / STRIDE)
    const mat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { ...atmos.uniforms, ...shadow.uniforms, uFarGrid: { value: new GFX.Vector4(map.far.n, map.far.step, map.far.origin, 0) }, uLeafTex: { value: leafTex } },
      defines: { ...(tier.msaa ? { A2C: '' } : {}) }, // (no specular: leaves of roughness 0.9 never showed one)
      vertexColors: true,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: GFX.DoubleSide,
      alphaToCoverage: tier.msaa,
    })
    for (let l = 0; l < 2; l++) {
      const r0 = l ? this.near : 0, r1 = l ? this.reach : this.near
      const max = Math.min(30000, Math.ceil(Math.PI * (r1 * r1 - r0 * r0) / 40 * 0.6) + 64)
      const src = bushGeometry(l)
      const geo = new GFX.InstancedBufferGeometry()
      for (const n of ['position', 'normal', 'color', 'leaf']) geo.setAttribute(n, src.getAttribute(n))
      geo.setIndex(src.getIndex())
      const a0 = new GFX.InstancedBufferAttribute(new Float32Array(max * 4), 4), a1 = new GFX.InstancedBufferAttribute(new Float32Array(max * 4), 4)
      a0.setUsage(GFX.DynamicDrawUsage); a1.setUsage(GFX.DynamicDrawUsage)
      geo.setAttribute('aB0', a0); geo.setAttribute('aB1', a1)
      geo.instanceCount = 0
      const mesh = new GFX.Mesh(geo, mat)
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      this.group.add(mesh)
      this.lods.push({ geo, a0, a1, max, n: 0 })
    }
  }

  /** (the bushes from `count` to n into their 64 m tiles) */
  private tile(n: number): void {
    for (let i = this.count; i < n; i++) {
      const o = i * STRIDE, k = this.key(Math.floor(this.data[o] / TILE), Math.floor(this.data[o + 2] / TILE))
      let l = this.tiles.get(k)
      if (!l) this.tiles.set(k, (l = []))
      l.push(i)
    }
    this.count = n
  }
  /** MORE BUSHES after the rest (World.outlandJob: the outland's, placed once the game has begun) — a generator, as
   *  Trees.append: the data joined at once, the tiles a slice a step. */
  *append(more: Float32Array, slice = 8000): Generator<void, void, void> {
    if (!more.length) return
    // (room to grow — Trees.append: the outland's a tile at a time, nearest first; the array grown by half when full)
    this.used ??= this.data.length
    if (this.used + more.length > this.data.length) {
      const d = new Float32Array(Math.max(this.used + more.length, Math.ceil((this.data.length * 1.5) / STRIDE) * STRIDE))
      d.set(this.data.subarray(0, this.used))
      this.data = d
    }
    this.data.set(more, this.used)
    this.used += more.length
    yield
    const n = this.used / STRIDE
    while (this.count < n) {
      this.tile(Math.min(n, this.count + slice))
      this.lastPos.set(1e9, 0, 0)
      yield
    }
  }
  /** floats of `data` in use (past them: room to grow) */
  private used: number | null = null
  private key(i: number, j: number): number { return (i + 512) * 1024 + (j + 512) }

  /** Terrain occlusion (main.ts sets it): tiles behind the hills are skipped. */
  horizon: Horizon | null = null
  private readonly tileTop = new Map<number, number>()
  private lodRev = 0

  update(camera: GFX.PerspectiveCamera): void {
    const dir = camera.getWorldDirection(_dir)
    // (in a lens — the scope, LodEye.ts: chosen again after a small part of the lens's turn, and when the detail's eye
    //  moves; a bush's reach and its near shape by how far it stands from the SIGHT LINE)
    const E = lodEye, lens = E.on
    if (camera.position.distanceToSquared(this.lastPos) < 9 && dir.dot(this.lastDir) > E.turn(0.999) && E.rev === this.lodRev) return
    this.lodRev = E.rev
    this.lastPos.copy(camera.position); this.lastDir.copy(dir)
    this.pv.multiplyMatrices(lens ? E.proj : camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.pv, GFX.WebGLCoordinateSystem, camera.reversedDepth)
    const cx = camera.position.x, cz = camera.position.z, R = this.reach, d = this.data
    for (const l of this.lods) l.n = 0
    const i0 = Math.floor((lens ? E.x0(R) : cx - R) / TILE), i1 = Math.floor((lens ? E.x1(R) : cx + R) / TILE), j0 = Math.floor((lens ? E.z0(R) : cz - R) / TILE), j1 = Math.floor((lens ? E.z1(R) : cz + R) / TILE)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const list = this.tiles.get(this.key(i, j))
      if (!list) continue
      if (lens && E.far(i * TILE, j * TILE, TILE, R)) continue
      const x0 = i * TILE, z0 = j * TILE, hc = this.map.height(x0 + TILE / 2, z0 + TILE / 2)
      this.box.min.set(x0 - 2, hc - 60, z0 - 2)
      this.box.max.set(x0 + TILE + 2, hc + 60, z0 + TILE + 2)
      if (!this.frustum.intersectsBox(this.box)) continue
      if (this.horizon) {
        let top = this.tileTop.get(this.key(i, j))
        if (top === undefined) { top = -1e9; for (const b of list) top = Math.max(top, d[b * STRIDE + 1] + d[b * STRIDE + 3] * 1.2); this.tileTop.set(this.key(i, j), top) }
        if (this.horizon.hidden(x0 - 2, z0 - 2, x0 + TILE + 2, z0 + TILE + 2, top)) continue // (behind a hill)
      }
      for (const b of list) {
        const o = b * STRIDE, dx = d[o] - cx, dz = d[o + 2] - cz, dist2 = lens ? E.d2(d[o], d[o + 2]) : dx * dx + dz * dz
        if (dist2 > R * R) continue
        const L = this.lods[dist2 < this.near * this.near ? 0 : 1]
        if (L.n >= L.max) continue
        const a = L.a0.array as Float32Array, c = L.a1.array as Float32Array, w = L.n * 4
        a[w] = d[o]; a[w + 1] = d[o + 1]; a[w + 2] = d[o + 2]; a[w + 3] = d[o + 3]
        c[w] = d[o + 4]; c[w + 1] = d[o + 5]; c[w + 2] = d[o + 6]; c[w + 3] = Math.sqrt(dist2) / R
        L.n++
      }
    }
    for (let l = 0; l < 2; l++) {
      const L = this.lods[l]
      L.geo.instanceCount = L.n
      L.a0.addUpdateRange(0, L.n * 4); L.a1.addUpdateRange(0, L.n * 4)
      L.a0.needsUpdate = L.a1.needsUpdate = true
      this.drawn[l] = L.n
    }
  }
}

/** A bush (unit size ≈ 1 m across, the base at y 0): low clumps of leaf cards round a dark woody core.
 *  Attributes: position, normal (the bush's soft volume), color (r AO, g 1, b height), leaf (card u v, 1 + tile + tint). */
function bushGeometry(lod: number): GFX.BufferGeometry {
  let s = 0x2468ace + lod * 97
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const clumps = lod === 0
    ? [[0, 0.42, 0, 0.3], [0.26, 0.3, 0.12, 0.24], [-0.24, 0.28, 0.14, 0.23], [0.04, 0.3, -0.27, 0.24], [-0.06, 0.62, -0.04, 0.22]]
    : [[0, 0.38, 0, 0.36], [0.22, 0.3, -0.1, 0.3], [-0.2, 0.32, 0.12, 0.3]]
  const per = lod === 0 ? 6 : 3
  const pos: number[] = [], nor: number[] = [], col: number[] = [], leaf: number[] = [], idx: number[] = []
  const centre = new GFX.Vector3(0, 0.3, 0)
  const uu = new GFX.Vector3(), vv = new GFX.Vector3(), tmp = new GFX.Vector3()
  for (const [bx, by, bz, br] of clumps) {
    const cc = new GFX.Vector3(bx, by, bz)
    for (let k = 0; k < per; k++) {
      const zz = 1 - (2 * (k + 0.5)) / per, rr = Math.sqrt(1 - zz * zz), ph = k * 2.39996 + rnd()
      const d = new GFX.Vector3(Math.cos(ph) * rr, zz * 0.8 + 0.2, Math.sin(ph) * rr).normalize()
      const c = cc.clone().addScaledVector(d, br * (0.35 + 0.25 * rnd()))
      const n = d.clone().add(new GFX.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.8)).normalize()
      if (Math.abs(n.y) > 0.62) { n.y = Math.sign(n.y) * 0.62; const l = Math.hypot(n.x, n.z) || 1; n.x *= 0.785 / l; n.z *= 0.785 / l }
      uu.crossVectors(n, new GFX.Vector3(0, 1, 0)).normalize()
      vv.crossVectors(n, uu)
      const sp = rnd() * Math.PI * 2, cu = Math.cos(sp), su = Math.sin(sp)
      const a1 = uu.clone().multiplyScalar(cu).addScaledVector(vv, su), a2 = uu.clone().multiplyScalar(-su).addScaledVector(vv, cu)
      const h = br * (lod === 0 ? 1.0 : 1.15) * (0.85 + 0.3 * rnd())
      const o = new GFX.Vector3().subVectors(c, centre).normalize()
      const sn = o.clone().multiplyScalar(0.75).addScaledVector(n, 0.25).normalize()
      const ao = Math.min(1.1, (0.55 + 0.45 * Math.max(0, d.dot(o))) * (0.7 + 0.5 * Math.min(1, c.y / 0.6)))
      const lz = 1 + Math.floor(rnd() * 4) + rnd() * 0.9
      const base = pos.length / 3
      for (const [ua, vb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        tmp.copy(c).addScaledVector(a1, ua * h).addScaledVector(a2, vb * h)
        pos.push(tmp.x, Math.max(-0.05, tmp.y), tmp.z); nor.push(sn.x, sn.y, sn.z); col.push(ao, 1, Math.min(1, Math.max(0, tmp.y))); leaf.push(ua, vb, lz)
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  }
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new GFX.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new GFX.Float32BufferAttribute(col, 3))
  g.setAttribute('leaf', new GFX.Float32BufferAttribute(leaf, 3))
  g.setIndex(idx)
  return g
}

const VERT = /* glsl */ `
${ATMOS_GLSL}
uniform vec4 uFarGrid;
${SHADOW_GLSL}
${PLANT_VALUE_GLSL}
in vec4 aB0; // x, y, z, size
in vec4 aB1; // rotation, kind, seed, distance share
in vec3 leaf;
out vec3 vLeaf;
out vec3 vWorld;
out vec3 vN;
out vec3 vAlb;
out float vAo;
out float vSun;
out vec3 vMul;
out vec3 vAdd;
out float vSnow;
${SNOWLAND_GLSL}
void main() {
  float c = cos(aB1.x), s = sin(aB1.x), S = aB0.w;
  vSnow = snowObj(aB0.xz, fract(aB1.z * 5.17)); // (THE SNOWLAND — snowland.ts: this bush's share of the snow)
  vec3 p = position;
  // (a touch wider than tall, each bush its own proportions)
  p.xz *= 1.0 + 0.25 * fract(aB1.z * 3.7);
  vec3 q = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c) * S;
  q.xz += vec2(0.8, 0.35) * sin(uTime * 1.7 + aB1.z * 40.0) * 0.03 * S * color.b;
  vWorld = aB0.xyz + q;
  vLeaf = leaf;
  vN = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c);
  vAo = color.r;
  float j = fract(aB1.z * 9.13) - 0.5;
  vec3 green = mix(vec3(0.035, 0.1, 0.03), vec3(0.12, 0.26, 0.06), 0.55 + j * 0.4);
  vec3 juniper = mix(vec3(0.02, 0.05, 0.03), vec3(0.06, 0.14, 0.07), 0.55 + j * 0.4);
  vec3 autumn = mix(vec3(0.35, 0.08, 0.02), vec3(0.7, 0.2, 0.04), 0.55 + j * 0.4);
  vAlb = (aB1.y > 1.5 ? autumn : aB1.y > 0.5 ? juniper : green) * PLANT_VALUE; // (paint.ts: the plants' value)
  vSun = sunVisibility(aB0.xz);
  // THE LIGHT, PER VERTEX (2026-10-27, 400 fps at 1080p: the clumps are many cards deep): it is linear in the leaf's
  // colour — the sun, the sky, the headlights' paint, the back-lit rim and the haze come down to a multiplier and an
  // added haze here; the pixel keeps only what must be per pixel (the leaf texture's cut-out and tones)
  vec3 Vv = normalize(uCamPos - vWorld);
  vec3 M = shade(vec3(1.0), vN, Vv, 0.9, 0.03, mix(0.5, 1.0, vAo), vSun, 0.45) + headlight(vec3(1.0), vN, vWorld)
         + uSunColor * pow(max(dot(-Vv, uSunDir), 0.0), 3.0) * 0.3 * vAo * vSun;
  float f = fogAmount(vWorld);
  float hv = uHighMist > 0.001 ? highVeil(length(uCamPos - vWorld)) : 0.0;
  vMul = M * (1.0 - f) * (1.0 - hv);
  vAdd = fogColor(-Vv) * f * (1.0 - hv) + uMistColor * hv;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${LEAF_GLSL}
in vec3 vLeaf;
in vec3 vWorld;
in vec3 vN;
in vec3 vAlb;
in float vAo;
in float vSun;
in vec3 vMul;
in vec3 vAdd;
in float vSnow;
${SNOWCAP_GLSL}
void main() {
  // tiny separate leaves, the gaps cut out
  vec4 lt = leafCard(vLeaf.xy, vLeaf.z);
  float alpha = 1.0;
#ifdef A2C
  alpha = clamp((lt.a - 0.35) / 0.3, 0.0, 1.0);
  if (alpha < 0.02) discard;
#else
  if (lt.a < 0.5) discard;
#endif
  vec3 albedo = vAlb * mix(0.35, 1.1, vAo) * (0.55 + 0.6 * lt.r) * (0.62 + 0.38 * lt.g) * (0.85 + 0.3 * fract(vLeaf.z));
  albedo = snowCap(albedo, vSnow, normalize(vN), vWorld);
  gl_FragColor = vec4(albedo * vMul + vAdd, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`


/** Where the bushes stand, into `out` (STRIDE numbers a bush): a row of the grid at a time — it YIELDS after each (a
 *  world built behind another spreads it over frames: World.build). */
/** part: as placeTrees' — 'box' the valley's, 'out' the outland's (after the trees' 'out': the parkland's groves), 'all'. */
export function* placeBushes(map: MapData, rocks: Rocks, out: number[], part: 'all' | 'box' | 'out' = 'all', rect?: [number, number, number, number], parkFrom = 0): Generator<void, void, void> {
  const G = 9, half = map.half - 50
  let s = 0x1b873593
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const mk: [number, number, number, number] = [0, 0, 0, 0]
  const hw = map.meta.trails.hw, fp = rocks.footprint.image.data as Uint8Array, g = map.inner
  if (part !== 'out') for (let gz = -half; gz < half; gz += G, yield) {
    for (let gx = -half; gx < half; gx += G) {
      // (the desert: each cell its own seed — a mask change elsewhere moves no bush here; DESERT_MATCH round 6. The
      //  valley keeps its one stream)
      const x = gx + rnd() * G, z = gz + rnd() * G
      map.placeMask(x, z, mk)
      if (mk[2] > 0.8 || mk[0] > ROCK_BARE || map.onIsle(x, z)) continue // (the lake's island — isle.ts — as the lake it was)
      const edge = Math.max(0, 1 - Math.abs(mk[3] - 0.3) / 0.25) // the forest's edge
      const green = 1 - Math.min(1, mk[1] / 0.6)
      // (+ thick along the river banks, lining the tracks and round the spawn — the user: "bushes near the river, near
      //  the trees")
      const td = map.trackDist(x, z), rd = map.riverDist(x, z), sd = Math.hypot(x - map.meta.spawn.x, z - map.meta.spawn.z)
      const p = 0.05 + 0.18 * green + 0.3 * edge + 0.12 * Math.min(1, mk[2] / 0.6) - 0.15 * Math.max(0, mk[3] - 0.6)
        + (rd > 11 && rd < 34 ? 0.45 : 0) + (td > hw + 1.5 && td < 12 ? 0.3 : 0) + (sd > 12 && sd < 150 ? 0.25 : 0)
      if (rnd() > p) continue
      if (map.trailDist(x, z) < hw + 1.2 || map.roadEdge(x, z) < 1.2) continue
      const gi = Math.round((x - g.origin) / g.step), gj = Math.round((z - g.origin) / g.step)
      if (fp[gj * g.n + gi] > 60) continue
      const size = 0.7 + 1.4 * Math.pow(rnd(), 1.6)
      const r = rnd(), kind = r < 0.06 ? 2 : r < 0.3 ? 1 : 0
      const rot = rnd() * Math.PI * 2, tint = rnd()
      // (none standing in a lake's or a pond's shallows — the lagoon's, where the mask's wet band stops short of the
      //  water; tested after this bush's draws, so every other bush keeps its place)
      if (map.stillDepth(x, z) > -0.2) continue
      out.push(x, map.height(x, z) - 0.12 * size, z, size, rot, kind, tint)
    }
  }
  // THE GROVES' BUSHES (Groves.ts): about the feet of each group of trees
  if (part !== 'out') for (const gv of grovesOf(map, rocks)) for (const [x, z, size, kind] of gv.bushes) {
    s = cellSeed(Math.round(x * 3), Math.round(z * 3), 78)
    out.push(x, map.height(x, z) - 0.12 * size, z, size, rnd() * Math.PI * 2, kind, rnd())
  }
  // THE VERGES (2026-11-06, the user: "the valley feels empty"): ~3.6 bushes stood within 25 m of a track — groups of
  // one to three along both edges, thick on the green and at the forest's edge, sparse on the gold; each spot its own
  // seed, after the field: no bush above moves. ?verge=0: without them (the A/B)
  // (?verge=0 used to end the placing here — the outland's bushes went with it; now only the verges go)
  if (part !== 'out' && gameParams().get('verge') !== '0') for (const L of map.meta.trails.lines) {
    let t = 0
    for (let i = 1; i < L.length; i++) {
      const [x0, z0] = L[i - 1], dx = L[i][0] - x0, dz = L[i][1] - z0, l = Math.hypot(dx, dz)
      if (l < 1e-3) continue
      const ux = dx / l, uz = dz / l
      for (; t < l; t += 7) {
        const cx = x0 + ux * t, cz = z0 + uz * t
        for (const side of [-1, 1]) {
          s = cellSeed(Math.round(cx), Math.round(cz), side > 0 ? 51 : 52)
          const off = hw + 1.8 + Math.pow(rnd(), 1.4) * 10, slide = (rnd() - 0.5) * 5
          const gx = cx - uz * off * side + ux * slide, gz = cz + ux * off * side + uz * slide
          map.placeMask(gx, gz, mk)
          const edge = Math.max(0, 1 - Math.abs(mk[3] - 0.3) / 0.25), green = 1 - Math.min(1, mk[1] / 0.6)
          if (rnd() > 0.2 + 0.32 * green + 0.3 * edge) continue
          for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) {
            const x = gx + (rnd() - 0.5) * 4.4, z = gz + (rnd() - 0.5) * 4.4
            // (over the ~1 m grass: the field's 0.7–2.1 m hid in it)
            const size = 1.0 + 1.5 * Math.pow(rnd(), 1.3), r = rnd(), kind = r < 0.06 ? 2 : r < 0.3 ? 1 : 0, rot = rnd() * Math.PI * 2, tint = rnd()
            map.placeMask(x, z, mk)
            if (mk[2] > 0.8 || mk[0] > ROCK_BARE || map.trailDist(x, z) < hw + 1.2 || map.stillDepth(x, z) > -0.2) continue
            const gi = Math.round((x - g.origin) / g.step), gj = Math.round((z - g.origin) / g.step)
            if (gi < 0 || gj < 0 || gi >= g.n || gj >= g.n || fp[gj * g.n + gi] > 60) continue
            out.push(x, map.height(x, z) - 0.12 * size, z, size, rot, kind, tint)
          }
        }
      }
      t -= l
    }
    yield
  }
  // THE OUTLAND'S BUSHES (2026-11-11 — the playable land beyond the box; the user: "bushes and boulders out there"): no
  // mask out there, so the land says where — THICKETS (a slow noise picks them) on the valleys' floors and the lower
  // flanks, thinner up the hills and gone by 600 m, none on a slope a bush couldn't hold, on a road, in a lake or in
  // the snow; and a hedge of them along both verges of every road. A 13 m grid, each cell on its own seed (nothing in
  // the box moves; most cells turned away by the noise before the ground is asked). ?obush=0: none (the A/B).
  if (part !== 'box' && map.play > map.half + 100 && urlParams().get('obush') !== '0') {
    const GO = 13, ho = map.play - 60, hb = map.half - 50, sn = map.meta.outland?.snow
    // (2026-11-17 — the outland as the valley: half the valley's bushes / km² out there; now as many — the thickets
    //  fuller and the open country's scatter thicker. ?oveg=0: as it was)
    const OVEG = urlParams().get('oveg') !== '0'
    const vn = (x: number, z: number, c: number, salt: number) => {
      const fx = x / c, fz = z / c, ix = Math.floor(fx), iz = Math.floor(fz), u0 = fx - ix, w0 = fz - iz, u = u0 * u0 * (3 - 2 * u0), w = w0 * w0 * (3 - 2 * w0)
      const h = (a: number, b: number) => cellSeed(a, b, salt) / 4294967296
      return (h(ix, iz) * (1 - u) + h(ix + 1, iz) * u) * (1 - w) + (h(ix, iz + 1) * (1 - u) + h(ix + 1, iz + 1) * u) * w
    }
    const stand = (x: number, z: number): number | null => {
      if (map.roadEdge(x, z) < 1.4 || rocks.onCrag(x, z, 0.8)) return null
      if (OVEG && map.onOutlandRock(x, z, ROCK_BARE)) return null   // (the knolls' bare caps: mapPrep.outlandRock)
      const y = map.height(x, z)
      if (y > 600 || map.lakeShore(x, z, y, 0.4)) return null
      if (sn && y > sn.line + 150 && Math.hypot(x - sn.x, z - sn.z) < sn.r * 0.7) return null
      if (Math.hypot(map.height(x + 4, z) - map.height(x - 4, z), map.height(x, z + 4) - map.height(x, z - 4)) / 8 > 0.8) return null
      return y
    }
    const bush = (x: number, z: number, y: number) => {
      const size = 0.9 + 1.5 * Math.pow(rnd(), 1.3), r = rnd(), kind = r < 0.06 ? 2 : r < 0.3 ? 1 : 0
      out.push(x, y - 0.12 * size, z, size, rnd() * Math.PI * 2, kind, rnd())
    }
    // (a yield every 128 cells, not only at a row's end — as Trees.ts placeTrees': the outland is placed a slice a frame)
    // (TILES — World.outlandJob: `rect` [x0, z0, x1, z1] — the cells, the groves, the roads' stretches whose corner,
    //  middle or start is in it; each its own seed: the same bushes whatever order the tiles come in)
    const inR = (x: number, z: number) => !rect || (x >= rect[0] && x < rect[2] && z >= rect[1] && z < rect[3])
    const nR = Math.ceil((2 * ho) / GO - 1e-9)
    const j0 = rect ? Math.max(0, Math.ceil((rect[1] + ho) / GO - 1e-9)) : 0, j1 = rect ? Math.min(nR, Math.ceil((rect[3] + ho) / GO - 1e-9)) : nR
    let cells = 0
    for (let j = j0, gz = -ho + j0 * GO; j < j1; j++, gz = -ho + j * GO, yield) for (let gx = -ho; gx < ho; gx += GO) {
      if (rect && gx >= rect[2]) break
      if (gx > -hb && gx < hb && gz > -hb && gz < hb) { gx = hb; continue }       // (the box: placed above)
      if (rect && gx < rect[0]) continue
      if (++cells % 128 === 0) yield
      const thick = Math.min(1, Math.max(0, (0.6 * vn(gx, gz, 260, 61) + 0.4 * vn(gx, gz, 70, 62) - 0.47) / 0.2))
      s = cellSeed(Math.round(gx), Math.round(gz), 63)
      if (rnd() > (OVEG ? 0.24 + 1.25 * thick : 0.012 + 0.34 * thick)) continue
      const x = gx + rnd() * GO, z = gz + rnd() * GO, y = stand(x, z)
      if (y === null || rnd() < (y - 380) / 220) continue
      bush(x, z, y)
    }
    // GREYWATER MARSH (2026-12-17 — the user: "i dont see grass and bushes there"): bushes on the land between its pools,
    // alone and in twos and threes, ~one a 20 m cell — never in the water, on a road or on the sea's shore; each cell its
    // own seed (a tile's: those whose cell is in it)
    {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
      for (const [px, pz] of MARSH_POLY) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz) }
      const GM = 20
      for (let gz = Math.floor(z0 / GM) * GM; gz < z1; gz += GM, yield) for (let gx = Math.floor(x0 / GM) * GM; gx < x1; gx += GM) {
        if (!inR(gx, gz)) continue
        s = cellSeed(Math.round(gx), Math.round(gz), 64)
        if (rnd() > 0.55) continue
        const n = 1 + Math.floor(rnd() * rnd() * 3), cx = gx + rnd() * GM, cz = gz + rnd() * GM
        for (let k = 0; k < n; k++) {
          const x = cx + (rnd() - 0.5) * 4 * k, z = cz + (rnd() - 0.5) * 4 * k
          if (marshK(x, z) < 0.3 || map.wetLevel(x, z, -0.05) !== null || map.seaLevel(x, z, -0.5) !== null || map.roadEdge(x, z) < 1.4) continue
          bush(x, z, map.height(x, z))
        }
      }
    }
    // (the PARKLAND's groves — Trees.ts parklandOf: a ring of bushes about their feet, a few out on the meadow)
    let groves = 0
    // (a tile's: the groves ITS trees made — parkFrom on, World.outlandJob — wherever their middle stands)
    for (const [cx, cz, R] of rect ? parklandOf(map).slice(parkFrom) : parklandOf(map)) {
      if (++groves % 64 === 0) yield
      s = cellSeed(Math.round(cx), Math.round(cz), 66)
      for (let q = 0, n = 3 + Math.floor(rnd() * 6); q < n; q++) {
        const a = rnd() * Math.PI * 2, d = R * (0.55 + 0.7 * rnd()), bx = cx + Math.cos(a) * d, bz = cz + Math.sin(a) * d, y = stand(bx, bz)
        if (y !== null) bush(bx, bz, y)
      }
    }
    const hw = map.roadHW
    for (const L of map.meta.outland?.trails?.lines ?? []) {
      for (let k = 0; k + 1 < L.length; k += 2) {
        if (!inR(L[k][0], L[k][1])) continue
        const ux = L[k + 1][0] - L[k][0], uz = L[k + 1][1] - L[k][1], l = Math.hypot(ux, uz) || 1
        for (const side of [-1, 1]) {
          s = cellSeed(Math.round(L[k][0]), Math.round(L[k][1]), side > 0 ? 64 : 65)
          if (rnd() > 0.3) continue
          const off = hw + 1.7 + Math.pow(rnd(), 1.4) * 9, x = L[k][0] - (uz / l) * off * side, z = L[k][1] + (ux / l) * off * side
          if (Math.abs(x) < hb && Math.abs(z) < hb) continue                        // (inside the box the valley's own bushes line it)
          for (let q = 0, n = 1 + Math.floor(rnd() * 3); q < n; q++) {
            const bx = x + (rnd() - 0.5) * 4.4, bz = z + (rnd() - 0.5) * 4.4, y = stand(bx, bz)
            if (y !== null) bush(bx, bz, y)
          }
        }
      }
      yield
    }
  }
  // (the NARROW WAYS — paths.ts: a bush standing in one is taken off, after every draw: no other bush moves)
  if (map.meta.paths?.lines.length) {
    let w = 0
    for (let k = 0; k < out.length; k += STRIDE) {
      if ((k / STRIDE) % 1500 === 1499) yield   // (the outland's 200 000-odd at once were a 280 ms step on a phone's CPU)
      // (… or on a ROAD of the outland's kind in the box — the dead ends' joins, roadjoin.ts: the box's own placement knows only its tracks)
      if (map.pathEdge(out[k], out[k + 2]) < 0.3 + out[k + 3] * 0.35 || map.roadEdge(out[k], out[k + 2]) < 0.6 + out[k + 3] * 0.35) continue
      if (w !== k) for (let c = 0; c < STRIDE; c++) out[w + c] = out[k + c]
      w += STRIDE
    }
    out.length = w
  }
}
