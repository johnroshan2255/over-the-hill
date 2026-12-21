import * as GFX from './gfx'
import { lodEye } from './LodEye'
import type { Atmosphere } from './Atmosphere'
import { Builder, SURF, woodMaterial } from './Bridges'
import type { Grass } from './Grass'
import { LENS_THIN } from './Grass'
import { type MapData, ROCK_BARE } from './MapData'
import type { Tier } from './quality'
import { samplePaint } from './noiseTex'
import { START_SPOTS } from './start'
import { isleOf } from './isle'
import type { TerrainShadow } from './TerrainShadow'

/**
 * WILDFLOWERS IN CLUMPS (2026-12-04 — the user, on tiny-world's flowers (../tiny-world, its Tiny Glade-like meadow):
 * "if I don't want a meadow, just some, like 5 or 10 — what does that cost?" … "okay, add some, no need to add a lot" …
 * "and its culling works like the normal grass's culling"):
 *
 * tiny-world's three flowers made again here (its src/world/geometry.ts), each a stem and a head in one mesh, STANDING AS
 * TALL AS THE GRASS where it grows (the user: "make sure it has the same height as the grass" — tiny-world's own rule,
 * its heads at its grass's tips): the grass's height worked out as its field bakes it and its blades draw it (grassTop),
 * the flower scaled whole to put its head there; slim stems (~1 cm) and small heads (the user: "make the flowers'
 * bodies slimmer and the flowers smaller" — a daisy's head ~13 cm across at the grass's height, a cup ~11 cm):
 *   DAISY  a ring of 8 cupped petals round a little centre      62 triangles
 *   CUP    a six-sided tulip / poppy cup (both faces: open)      90
 *   SPIKE  22 florets spiralling up a stalk (a lupine)           194
 * in its colours — five kinds and colours, one draw each (only those with a flower in view drawn).
 *
 * WHERE: a few CLUMPS of 5–10 flowers, one kind and colour a clump — about one per 32 m cell in three on the open
 * grass (more in the grass's wildflower drifts), never on a way, rock, water, a place or a ruin; and a few clumps by
 * the start's camp (start.ts `flowers`).
 * CULLED AS THE GRASS IS (the user: "add the same grass culling to the flowers … and the same wind as the grass"):
 * on the CPU as Grass.update picks its tiles — the clumps round the DETAIL'S EYE (LodEye) within the tier's grass
 * reach, each clump's box against the view's frustum, every frame; on the GPU as the blades' vertex shader does it
 * (FLOWER_VERT, the grass's own uniforms — uLodPos, uThin, the reach, the car box): a flower's distance × the lens's
 * thinning, the grass's RANK CULL (a flower kept as the share 1 / (1 + (d/9)^1.5) of the grass's tufts — counted from
 * 10 m: every flower nearer), past the reach none, SHRINKING to nothing over its last fifth, none in the car's
 * footprint (where the blades lie flat) — dropped ones cut before any other work, as the blades are. And THE GRASS'S
 * WIND, its lines as they are: the slow wave, the gusts, the noise; bending a flower as a blade of its height, more
 * toward its head (t²), dipping a little in a gust.
 * Cost (docs/LOOK.md): ~1–5 clumps in view, ≤ ~4 000 triangles; ?flowers=0: none (the A/B).
 */
type RGB = [number, number, number]
const CELL = 32
/** each kind's top over its root at scale 1 (m: the daisy's petals' tips, the cup's rim, the spike's last floret) —
 *  a flower is scaled WHOLE (never stretched) to put that at the grass's tips where it stands */
const TOP = [0.42, 0.42, 0.45, 0.45, 0.425]
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const lin = (h: string): RGB => { const n = parseInt(h.slice(1), 16), c = (v: number) => Math.pow(v / 255, 2.2) * 0.9; return [c(n >> 16), c((n >> 8) & 255), c(n & 255)] }
const STEM = lin('#6f9a45')
const CENTER = lin('#f2b631')
const VARIANTS: { kind: 'daisy' | 'cup' | 'spike'; col: RGB }[] = [
  { kind: 'daisy', col: lin('#f7f4ec') }, { kind: 'daisy', col: lin('#f7e08a') },
  { kind: 'cup', col: lin('#e2553f') }, { kind: 'cup', col: lin('#f08a3c') },
  { kind: 'spike', col: lin('#8a6fe0') },
]

function seeded(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296) }

/** positions, normals, colours, indices — one flower */
type G = { p: number[]; n: number[]; c: number[]; i: number[] }
const vtx = (g: G, x: number, y: number, z: number, nx: number, ny: number, nz: number, col: RGB) => { g.p.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; g.n.push(nx / l, ny / l, nz / l); g.c.push(...col); return g.p.length / 3 - 1 }
/** both faces of the triangles added since vertex `from` / index `i0` (an open shape: the cup) */
function twoSided(g: G, from: number, i0: number): void {
  const nv = g.p.length / 3, base = nv
  for (let v = from; v < nv; v++) vtx(g, g.p[v * 3], g.p[v * 3 + 1], g.p[v * 3 + 2], -g.n[v * 3], -g.n[v * 3 + 1], -g.n[v * 3 + 2], [g.c[v * 3], g.c[v * 3 + 1], g.c[v * 3 + 2]])
  const n = g.i.length
  for (let k = i0; k < n; k += 3) g.i.push(g.i[k] - from + base, g.i[k + 2] - from + base, g.i[k + 1] - from + base)
}
/** the stem: 3 sides, 3 segments, height h, radius r */
function stem(g: G, h: number, r: number): void {
  const b = g.p.length / 3
  for (let s = 0; s <= 3; s++) { const t = s / 3, rr = r * (1 - t * 0.5); for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; vtx(g, Math.cos(a) * rr, t * h, Math.sin(a) * rr, Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6, STEM) } }
  for (let s = 0; s < 3; s++) for (let k = 0; k < 3; k++) { const a = b + s * 3 + k, c = b + s * 3 + ((k + 1) % 3); g.i.push(a, a + 3, c, c, a + 3, c + 3) }
}
function daisy(col: RGB): G {
  const g: G = { p: [], n: [], c: [], i: [] }, rnd = seeded(3), H = 0.4, R = 0.065
  stem(g, H, 0.009)
  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * Math.PI * 2 + (rnd() - 0.5) * 0.25, len = (0.85 + rnd() * 0.25) * R, ca = Math.cos(a), sa = Math.sin(a)
    const b = vtx(g, ca * 0.12 * R, H, sa * 0.12 * R, 0, 1, 0, col)
    for (const [al, sd] of [[0.35, -0.22], [0.7, -0.26], [1, 0], [0.7, 0.26], [0.35, 0.22]]) vtx(g, ca * al * len - sa * sd * len * 0.9, H + al * al * 0.35 * len, sa * al * len + ca * sd * len * 0.9, -ca * 0.35, 1, -sa * 0.35, col)
    for (let k = 1; k < 5; k++) g.i.push(b, b + k + 1, b + k)
  }
  // the centre: an icosahedron, squashed
  const t = (1 + Math.sqrt(5)) / 2, P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  const cb = g.p.length / 3, cr = (R * 0.32) / Math.hypot(1, t)
  for (const [x, y, z] of P) vtx(g, x * cr, H + R * 0.05 + y * cr * 0.7, z * cr, x, y, z, CENTER)
  for (const [a, b, c] of F) g.i.push(cb + a, cb + b, cb + c)
  return g
}
function cup(col: RGB): G {
  const g: G = { p: [], n: [], c: [], i: [] }, H = 0.42, R = 0.055
  stem(g, H - 0.03, 0.009)
  const v0 = g.p.length / 3, i0 = g.i.length, rings = [[0, 0.15], [0.35, 0.55], [0.75, 0.62], [1, 0.48]]
  rings.forEach(([y, r], ri) => { for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2, yy = ri === 3 && k % 2 ? y - 0.15 : y; vtx(g, Math.cos(a) * r * R, H - 0.04 + yy * R * 1.3, Math.sin(a) * r * R, Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8, col) } })
  for (let ri = 0; ri < 3; ri++) for (let k = 0; k < 6; k++) { const a = v0 + ri * 6 + k, b = v0 + ri * 6 + ((k + 1) % 6); g.i.push(a, a + 6, b, b, a + 6, b + 6) }
  twoSided(g, v0, i0)
  return g
}
function spike(col: RGB): G {
  const g: G = { p: [], n: [], c: [], i: [] }, rnd = seeded(11), sH = 0.2, kH = 0.21, W = 0.15
  stem(g, sH + kH * 0.6, 0.011)
  const P = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]], F = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4]]
  for (let f = 0; f < 22; f++) {
    const t = f / 21, a = f * 2.4, r = 0.16 * (1 - t * 0.7), size = 0.11 * (1 - t * 0.55) * (0.85 + rnd() * 0.3)
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = 0.08 + t * 0.9, b = g.p.length / 3
    for (const [x, y, z] of P) vtx(g, (cx + x * size) * W, sH + (cy + y * size * 0.8) * kH, (cz + z * size) * W, x * 0.7 + Math.cos(a) * 0.3, y * 0.7 + 0.3, z * 0.7 + Math.sin(a) * 0.3, col)
    for (const [p, q, s] of F) g.i.push(b + p, b + s, b + q)
  }
  return g
}

/** THE FLOWERS' VERTEX SHADER — the props' (Bridges.ts VERT) with the GRASS'S cull and wind (Grass.ts VERT, its lines
 *  as they are): see the header. A flower's height for the bend: 0.45 m × its scale (every kind's top ~0.42–0.45). */
const FLOWER_VERT = /* glsl */ `
in vec3 color;
in float glow;
out vec3 vWorld;
out vec3 vN;
out vec3 vCol;
out float vGlow;
out float vSnow; // (the wood material's snowland share — none on a flower)
uniform vec3 uLodPos;
uniform float uTime;
uniform sampler2D uNoise;
uniform float uThin;
uniform float uRadius;
uniform vec4 uCarBox;
uniform vec2 uCarHalf;
void main() {
  vSnow = 0.0;
  vGlow = glow;
  vCol = color;
  mat4 M = modelMatrix;
#ifdef USE_INSTANCING
  M = modelMatrix * instanceMatrix;
#endif
  vec3 root3 = M[3].xyz;
  vec2 root = root3.xz;
  // THE GRASS'S CULL: its distance (the lens's thinning), its rank against the grass's share at that distance (full
  // to 10 m), the reach, the car's footprint — dropped here, its vertices out of the clip volume (no other work)
  float d = length(root - uLodPos.xz) * uThin;
  float rank = fract(sin(dot(root, vec2(12.9898, 78.233))) * 43758.5453);
  float share = 2.171 / (1.0 + pow(d / 9.0, 1.5));
  vec2 rc = root - uCarBox.xy;
  vec2 rl = vec2(rc.x * uCarBox.z - rc.y * uCarBox.w, rc.x * uCarBox.w + rc.y * uCarBox.z);
  float inCar = step(abs(rl.x), uCarHalf.x + 0.25) * step(abs(rl.y), uCarHalf.y + 0.25);
  if (rank > share || d > uRadius || inCar > 0.5) {
    vWorld = vec3(0.0); vN = vec3(0.0, 1.0, 0.0);
    gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
    return;
  }
  // (the reach's last fifth: shrinking to nothing, as the blades' edge)
  float edge = 1.0 - smoothstep(uRadius * 0.8, uRadius, d);
  vec4 w = M * vec4(position * edge, 1.0);
  // THE GRASS'S WIND (Grass.ts — the same lines): the noise, the gusts, the slow wave
  vec2 gn = textureLod(uNoise, root * (1.0 / 37.0) - uTime * vec2(0.035, 0.02), 0.0).rg - 0.5;
  float gust = smoothstep(0.45, 0.75, textureLod(uNoise, root * (1.0 / 140.0) - uTime * vec2(0.022, 0.009), 0.0).r);
  vec2 wind = vec2(0.8, 0.35) * ((0.35 + 0.65 * sin(uTime * 1.5 + dot(root, vec2(0.21, 0.13)))) * 0.12 + gust * 0.32) + gn * 0.3;
  // … bending it as a blade of its height: out along the wind as t² (t: up the flower), dipping as the blade's tip does
  float H = 0.45 * length(M[1].xyz) * edge;
  float t = clamp((w.y - root3.y) / max(H, 1e-3), 0.0, 1.0);
  w.xz += wind * t * t * H;
  w.y = root3.y + (w.y - root3.y) * (1.0 - 0.25 * t * dot(wind, wind));
  vWorld = w.xyz;
  vN = normalize(mat3(M) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

/** a clump: its centre, its box's reach, and its flowers — each x, y, z, quaternion (4), scale, kind: 9 floats */
interface Clump { x: number; y: number; z: number; r: number; f: Float32Array }
const NONE: Clump[] = []

export class Flowers {
  readonly group = new GFX.Group()
  private readonly meshes: GFX.InstancedMesh[] = []
  private readonly cells = new Map<number, Clump[]>()
  private readonly R: number
  /** the start's own clumps (start.ts), always with the cells' */
  private readonly start: Clump[] = []
  /** what was drawn last frame: flowers, triangles */
  readonly stats = { flowers: 0, tris: 0, clumps: 0 }
  private readonly tris: number[] = []

  constructor(private readonly map: MapData, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4, private readonly grass: Grass,
    private readonly open: (x: number, z: number) => boolean) {
    this.R = tier.grassRadius
    const mat = woodMaterial(atmos, shadow, tier, farGrid, undefined, false, { vertexShader: FLOWER_VERT, uniforms: { uThin: grass.thin, uRadius: { value: tier.grassRadius }, uCarBox: grass.carBox, uCarHalf: grass.carHalf } })
    for (const v of VARIANTS) {
      const g = v.kind === 'daisy' ? daisy(v.col) : v.kind === 'cup' ? cup(v.col) : spike(v.col)
      const b = new Builder(1)
      b.setSurf(SURF.plain)
      b.raw(g.p, g.n, g.c, g.i)
      // (the most in the reach at once: generous — a clump is ≤ 10, a handful of cells' worth)
      const m = new GFX.InstancedMesh(b.geometry(), mat, 400)
      m.count = 0; m.visible = false; m.frustumCulled = false
      m.instanceMatrix.setUsage(GFX.DynamicDrawUsage)
      this.meshes.push(m); this.group.add(m)
      this.tris.push(g.i.length / 3)
    }
    // (the start's camp: its clumps where start.ts puts them — off the bays and the road)
    const S = START_SPOTS[map.meta.id]
    S?.flowers?.forEach(([x, z, k], i) => { const c = this.clump(seeded(0x51a7 + i * 977), x, z, k, true); if (c) this.start.push(c) })
    // (… and the lake's island — isle.ts: its clumps about the hut and the knolls, off its roads)
    const I = isleOf(map.meta.id)
    if (I && map.onIsle(I.x, I.z)) // (none with ?isle=0)
      I.flowers.forEach(([u, v, k], i) => { const c = this.clump(seeded(0x15e1 + i * 977), I.x + u, I.z + v, k, true); if (c) this.start.push(c) })
  }

  private readonly mk: [number, number, number, number] = [0, 0, 0, 0]
  private readonly mo: [number, number, number, number] = [0, 0, 0, 0]
  /** the grass's wildflower drift at (x, z), 0 … 1 (mud.bin G; 0 outside the box) */
  private blossom(x: number, z: number): number {
    const g = this.map.meta.mask, n = g.n, fx = (x - g.origin) / g.step, fz = (z - g.origin) / g.step
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return 0
    return this.map.mud[(Math.round(fz) * n + Math.round(fx)) * 2 + 1] / 255
  }
  /** open grass at (x, z): off the ways, water, rock, places and steep banks */
  private grassy(x: number, z: number): boolean {
    const map = this.map
    if (map.wayEdge(x, z) < 1.5 || !this.open(x, z)) return false
    map.maskAt(x, z, this.mk)
    if (this.mk[2] > 0.3 || map.drowned(x, z)) return false   // (water; a wetland's water and clay)
    if ((map.inBox(x, z) ? this.mk[0] : map.outlandMaskAt(x, z, this.mo)[0]) > ROCK_BARE) return false
    const y = map.height(x, z)
    if (map.lakeShore(x, z, y, 0.8)) return false
    if ((this.grass.shadeAt(x, z) ?? 0) > 0.4) return false   // (not under the trees: in the open)
    return Math.hypot(map.height(x + 1, z) - map.height(x - 1, z), map.height(x, z + 1) - map.height(x, z - 1)) / 2 < 0.5
  }
  private readonly pn: [number, number, number, number] = [0, 0, 0, 0]
  /** HOW HIGH THE GRASS'S TIPS STAND at (x, z) (m) — Grass.ts as the field bakes it and the blades draw it (the glade):
   *  the ground's tallness (the mask's G) × its MOUNDS (the paint noise's G at 1/23 m), the trees' shade (shorter
   *  under a crown), shorter by a way (its approach), a little taller in a hollow and shorter on a crest (the small
   *  shapes — groundRelief), × a blade's mean height (0.95) and its tip arcing back down (a mean droop: 0.73 of it) */
  private grassTop(x: number, z: number): number {
    const map = this.map
    const g = map.inBox(x, z) ? (map.maskAt(x, z, this.mk), this.mk[1]) : map.outlandMaskAt(x, z, this.mo)[1]
    const mound = 0.72 + 0.4 * ss(0.32, 0.68, samplePaint(x / 23 + 0.37, z / 23 + 0.37, this.pn)[1])
    const tall = (0.95 + 0.5 * ss(0.2, 0.8, g)) * mound
    const sh = this.grass.shadeAt(x, z) ?? (map.inBox(x, z) ? this.mk[3] : this.mo[3])
    const approach = ss(0, 2.5, map.wayEdge(x, z))
    const H = (dx: number, dz: number) => map.height(x + dx, z + dz)
    const rel = Math.max(-2, Math.min(2, H(0, 0) - (H(6, 0) + H(-6, 0) + H(0, 6) + H(0, -6) + H(8.5, 8.5) + H(-8.5, -8.5) + H(8.5, -8.5) + H(-8.5, 8.5)) * 0.125))
    return tall * (1 - 0.6 * sh) * (0.1 + 0.9 * approach) * Math.max(0.82, Math.min(1.22, 1 - 0.14 * rel)) * 0.95 * 0.73
  }
  private readonly q4 = new GFX.Quaternion()
  private readonly e4 = new GFX.Euler()
  /** a clump of 5–10 of one kind round (cx, cz); `placed`: the start's (its ground known good — only the ways kept off) */
  private clump(rnd: () => number, cx: number, cz: number, kind: number, placed = false): Clump | null {
    const map = this.map
    if (!placed && !this.grassy(cx, cz)) return null
    const n = 5 + Math.floor(rnd() * 6), spread = 0.6 + rnd() * 0.7, f = new Float32Array(n * 9)
    let k = 0, r = 0.5
    for (let i = 0; i < n; i++) {
      // (gathered, as a plant seeds round itself: a gaussian about the clump's middle)
      const g = Math.sqrt(-2 * Math.log(1 - rnd() * 0.999)) * spread * 0.6, a = rnd() * 6.283
      const x = cx + Math.cos(a) * g, z = cz + Math.sin(a) * g
      const rot = rnd() * 6.283, tx = (rnd() - 0.5) * 0.4, tz = (rnd() - 0.5) * 0.4, up = 0.95 + rnd() * 0.2
      if (map.wayEdge(x, z) < 1) continue
      // (its head among the grass's tips — a little under or over them, as tiny-world's; never a stub, never a giant)
      const top = this.grassTop(x, z)
      if (top < 0.2) continue
      const sc = Math.max(0.6, Math.min(2.6, (top * up) / TOP[kind]))
      this.q4.setFromEuler(this.e4.set(tx, rot, tz, 'XYZ'))
      f.set([x, map.height(x, z) - 0.03, z, this.q4.x, this.q4.y, this.q4.z, this.q4.w, sc, kind], k * 9)
      k++
      r = Math.max(r, g + 0.4)
    }
    if (!k) return null
    return { x: cx, y: map.height(cx, cz), z: cz, r, f: f.subarray(0, k * 9) }
  }
  /** a 32 m cell's clumps, made once (its own seed): one in about three cells, more in the drifts */
  private cell(ci: number, cj: number): Clump[] {
    const key = (ci + 2048) * 4096 + (cj + 2048)
    let c = this.cells.get(key)
    if (c) return c
    const rnd = seeded(Math.imul(ci, 73856093) ^ Math.imul(cj, 19349663) ^ 0x7f10e5)
    const x = (ci + 0.15 + rnd() * 0.7) * CELL, z = (cj + 0.15 + rnd() * 0.7) * CELL, p = rnd(), kind = Math.floor(rnd() * VARIANTS.length)
    c = NONE
    if (p < 0.3 + 0.5 * this.blossom(x, z)) { const k = this.clump(rnd, x, z, kind); if (k) c = [k] }
    this.cells.set(key, c)
    if (this.cells.size > 8000) { const it = this.cells.keys(); for (let i = 0; i < 3000; i++) this.cells.delete(it.next().value as number) }
    return c
  }

  private readonly pv = new GFX.Matrix4()
  private readonly frustum = new GFX.Frustum()
  private readonly box = new GFX.Box3()
  private readonly m4 = new GFX.Matrix4()
  private readonly p3 = new GFX.Vector3()
  private readonly s3 = new GFX.Vector3()
  private readonly counts = new Array<number>(VARIANTS.length).fill(0)
  /** (this frame's eye and reach — draw()) */
  private ex = 0
  private ez = 0
  private reach = 0
  /** each frame, as the grass picks its tiles: the clumps round the detail's eye within the reach, in the view's
   *  frustum — each flower's own cull (the rank, the reach's edge, the car) and its wind are the shader's
   *  (nothing allocated a frame: the phones' collector — the counts and the stats kept, the clumps drawn by a method) */
  update(camera: GFX.Camera): void {
    const cam = camera as GFX.PerspectiveCamera
    this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.pv, GFX.WebGLCoordinateSystem, cam.reversedDepth)
    const ex = (this.ex = lodEye.bx), ez = (this.ez = lodEye.bz), R = (this.reach = this.R / (lodEye.on ? LENS_THIN : 1))
    this.counts.fill(0)
    let clumps = 0
    for (let i = 0; i < this.start.length; i++) clumps += this.draw(this.start[i])
    const i0 = Math.floor((ex - R - 2) / CELL), i1 = Math.floor((ex + R + 2) / CELL), j0 = Math.floor((ez - R - 2) / CELL), j1 = Math.floor((ez + R + 2) / CELL)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const cs = this.cell(i, j); for (let c = 0; c < cs.length; c++) clumps += this.draw(cs[c]) }
    let fl = 0, tr = 0
    for (let k = 0; k < this.meshes.length; k++) {
      const m = this.meshes[k], n = this.counts[k]
      m.count = n; m.visible = n > 0
      const im = m.instanceMatrix
      im.clearUpdateRanges()
      if (n) { im.addUpdateRange(0, n * 16); im.needsUpdate = true }
      fl += n; tr += n * this.tris[k]
    }
    const st = this.stats
    st.flowers = fl; st.tris = tr; st.clumps = clumps
  }
  /** a clump's flowers into their kinds' instances, if it's in the reach and the view: 1 drawn, 0 not */
  private draw(c: Clump): number {
    const dx = c.x - this.ex, dz = c.z - this.ez, rr = this.reach + c.r
    if (dx * dx + dz * dz > rr * rr) return 0
    this.box.min.set(c.x - c.r, c.y - 0.5, c.z - c.r); this.box.max.set(c.x + c.r, c.y + 1.6, c.z + c.r)
    if (!this.frustum.intersectsBox(this.box)) return 0
    const f = c.f, counts = this.counts
    for (let o = 0; o < f.length; o += 9) {
      const k = f[o + 8], n = counts[k]
      if (n >= 400) continue
      const s = f[o + 7]
      this.q4.set(f[o + 3], f[o + 4], f[o + 5], f[o + 6])
      this.m4.compose(this.p3.set(f[o], f[o + 1], f[o + 2]), this.q4, this.s3.set(s, s, s))
      ;(this.meshes[k].instanceMatrix.array as Float32Array).set(this.m4.elements, n * 16)
      counts[k] = n + 1
    }
    return 1
  }
}
