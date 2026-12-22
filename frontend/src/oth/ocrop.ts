import { urlParams } from '../devtools'
import { WAYS, wayCutAt, wayGlsl, wayNear } from './ways'
/**
 * THE OUTLAND'S OUTCROPS (2026-12-08 — the user, of the outland's bare rock lying flat in the grass, a grey sheet a
 * track ran across: "never make rock texture plane / flat — make it like the valley: the valley's rock texture and the
 * terrain's shape where the rock is are too good; I want the same method in all the game").
 *
 * The valley raises its rock into outcrops as the map loads (mapPrep.rockOutcrops — a swell, slabs and fissures, ledges
 * every 0.45 m, into its 2 m grid). The outland's grid is 8 m: shapes 4–10 m across can't be baked into it, and a 2 m
 * grid over the whole country would be ~134 MB. So out there the SAME shape is a function, added where it's read:
 *   - JS: MapData.height (everything that stands on the ground, the physics' heightfields — 2 m cells where it rises);
 *   - GLSL: terrainHeight (the drawn ground — its 2 m cells near the camera —, the grass) under OTH_OCROP, and its
 *     slope added to the ground's normal (Terrain.ts farNormal).
 * Its WEIGHT is the outland's rock in the world grid's normals' B (no texture slot is left on the terrain's
 * materials): the knolls' bare caps (mapPrep.outlandRock) and — mapPrep.outcropRock — the rock the paint lays by the
 * slope (25–40°: the cliffs past that keep their own strata), from OCROP_LO up, whole by OCROP_HI: the valley's
 * outcrops rise from its mask's 0.25 under the paint's ~0.42 — these from 0.3 under the outland paint's 0.45. Kept
 * off the roads, the places, the strips, the lakes and the narrow ways by B held at OCROP_LO there. The noise is the valley's own (vn2: an
 * integer hash — GLSL ES 3's uint arithmetic wraps as Math.imul does, the same bits both sides). ?ocrop=0: off.
 *
 * WHAT IT COSTS (measured 2026-12-08, abq.mjs 'ocrop', 'orocks', 'oair', 'spawn'): nothing a frame on any tier
 * (ULTRA ±0.05 ms, LOW and WebGL2 within the noise — the fragment's slope reads its weights filtered, one fetch each);
 * height() 0.35 µs out there, not 0.25 (MapData.ocChunk: a 64 m chunk of the lattice cached once it's read again and
 * again, a lone read worked out at its four corners); a physics tile of 2 m cells filled 0.3 ms a frame
 * (Physics.farWork — at once only within 48 m of the car); the load within its noise, the outland's woods ~2 s later.
 * The tools: outcropground.mjs (physics = drawn = height(), against the valley's own), outcropdrive.mjs, flatgrey.mjs.
 */
export const OCROP_LO = 0.3
export const OCROP_HI = 0.75
/** The most an outcrop stands over the grid (m) — the terrain's culling boxes allow for it. */
export const OCROP_MAX = 5   // (2.2 the outcrops; the ledges' blocks stand up to ~5 m over the grid)

const hsh = (i: number, j: number) => { let q = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296 }
// (each layer keeps its last cell's four corners: the reads come in runs — a chunk's rows, a cell's corners — so most
//  skip the hashing; the same numbers either way)
type Cell = { i: number; j: number; a: number; b: number; c: number; d: number }
const cell = (): Cell => ({ i: 0x7fffffff, j: 0, a: 0, b: 0, c: 0, d: 0 })
const L0 = cell(), L1 = cell()
function vn(x: number, z: number, m: Cell): number {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
  if (xi !== m.i || zi !== m.j) { m.i = xi; m.j = zi; m.a = hsh(xi, zi); m.b = hsh(xi + 1, zi); m.c = hsh(xi, zi + 1); m.d = hsh(xi + 1, zi + 1) }
  return (m.a * (1 - u) + m.b * u) * (1 - v) + (m.c * (1 - u) + m.d * u) * v
}
/** The weight from the rock (B, 0..1). */
export function ocropW(b: number): number { const t = Math.max(0, Math.min(1, (b - OCROP_LO) / (OCROP_HI - OCROP_LO))); return t * t * (3 - 2 * t) }
/** The outcrop's height (m) over the grid at (x, z), weight w — mapPrep.rockOutcrops' shape, term for term. */
export function ocropH(x: number, z: number, w: number): number {
  if (w <= 0) return 0
  // (ZOOMED OUT — 2026-12-17, the user, from above: "random shapes … remove that … need to zoom out": the 9.5 / 4.1 m ridged slabs and the 0.45 m ledges read as stamped blobs; now one broad swell ~60 m and soft forms ~24 m, no steps — the same 0.5 … 2.2 m)
  const swell = 0.55 + 0.45 * vn(x / 60 + 1.7, z / 60 - 4.1, L0)
  const slab = vn(x / 24 + 3.3, z / 24 - 3.3, L1)
  const h = 2.2 * swell * (0.35 + 0.65 * slab)
  return h * w
}

/**
 * THE LEDGES (2026-12-17 — the user's frame of a lake's shore climbing in broad flat-topped benches of grey rock, the
 * track on a shelf by the water: "real terrain change, not rocks … just terrain is enough"): within a site the ground
 * is STEPPED — the 8 m grid's own height h read in benches STEP m apart, each a flat tread and a riser RF of the step
 * (≈ 60° on a 0.3 slope), the risers' line wavered by noise so the benches aren't contour lines. The treads keep their
 * height exactly (base + k · STEP): where the land is gentle a tread is wide, on a steep face narrow. A function, as the
 * outcrops (the 8 m grid can't hold a 2 m riser): the same in JS (MapData.height, the physics' 2 m tiles) and GLSL
 * (terrainHeight), the outcrops' own bumps let go inside a site; the roads through it kept as they are (their
 * centre lines here: hw + 1.5 m clear, eased to hw + 7); its rock painted (mapPrep — the B of its cells), lit by
 * the drawn triangles' own facets (Terrain.ts FRAG). ?ledges=0: none.
 */
export interface LedgeSite { x: number; z: number; r: number; base: number; step: number; seg: number[][]; /** its lake's centre and level: the ground between the road and the water raised to the road (mapPrep.ledgeBake) */ lake?: [number, number, number]
  /** its shelf road: an index into ways.ts WAYS (the water's side of it not raised — mapPrep.ledgeBake) */
  way?: number }
const LEDGE_ON = typeof location === 'undefined' || urlParams().get('ledges') !== '0'
const LEDGE_HW = 3.3, LEDGE_RF = 0.4, LEDGE_CELL = 16   // (RF: the riser's share of a step — 2.8 m of a 7 m one: over a 2 m triangle or more, rounded top and foot)
export const LEDGES: LedgeSite[] = LEDGE_ON ? [
  // Heron Lake's north shore — the beach, the slope up to the shore road and the hill over it
  { x: 96, z: 3075, r: 130, base: 132.35, step: 7, lake: [96, 3264, 131.15],
    // (the shelf road by the water — 7 m in from the waterline, 215° … 320° round the lake's centre, 1.8 m over the water; its
    //  way down from the main road on the west GONE — 2026-12-17, the user: "never asked to lift that place, just stop it at the end")
    way: 0, seg: [[-50.4,3060.4,-42.7,3058.2],[-42.7,3058.2,-35,3056],[-35,3056,-27.3,3053.7],[-27.3,3053.7,-19.7,3051.3],[-19.7,3051.3,-12.1,3048.9],[-12.1,3048.9,-4.4,3046.5],[-4.4,3046.5,3.2,3044],[3.2,3044,10.8,3041.6],[10.8,3041.6,18.4,3039.1],[18.4,3039.1,26,3036.6],[26,3036.6,33.6,3034.1],[33.6,3034.1,41.2,3031.6],[41.2,3031.6,48.8,3029],[48.8,3029,56.4,3026.5],[56.4,3026.5,64,3024],[16,3040,24,3040.8],[24,3040.8,31.9,3041.7],[31.9,3041.7,39.8,3042.8],[39.8,3042.8,47.7,3044.2],[47.7,3044.2,55.6,3045.7],[55.6,3045.7,63.4,3047.4],[63.4,3047.4,71.1,3049.4],[71.1,3049.4,78.9,3051.5],[78.9,3051.5,86.6,3053.6],[86.6,3053.6,94.3,3055.8],[94.3,3055.8,102,3058],[102,3058,109.6,3060.3],[109.6,3060.3,117.3,3062.6],[117.3,3062.6,124.9,3065],[124.9,3065,132.5,3067.4],[132.5,3067.4,140.1,3070],[140.1,3070,147.6,3072.8],[147.6,3072.8,155.1,3075.5],[155.1,3075.5,162.6,3078.4],[162.6,3078.4,170,3081.4],[170,3081.4,177.4,3084.6],[177.4,3084.6,184.7,3087.9],[184.7,3087.9,191.9,3091.2],[191.9,3091.2,199,3095],[199,3095,207,3098],[207,3098,214,3101],[214,3101,221,3105],[221,3105,228,3108],[228,3108,236,3111]] },
] : []
const L3 = cell()
const sstep = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
/** The site at (x, z) (its index, −1 none) and its weights — LW.disc (the site's), LW.road (1 clear of its roads). */
export const LW = { site: -1, disc: 0, road: 1 }
/** Each site's road segments by 16 m cell — those that can come within the shelf's reach of a point in it (none: the road is
 *  too far to matter, `road` 1 — the least of the ones kept is the least of all wherever it counts: the same numbers).
 *  (2026-12-22, the load at a slow CPU: every point walked its site's 40 segments, 0.42 s of the main thread; a memo of
 *  the distances by point before it) */
const SEGC: (Float64Array | null)[][] = []
const CW = 16
function segCells(s: number): (Float64Array | null)[] {
  const S = LEDGES[s], n = Math.ceil((2 * S.r) / CW), out: (Float64Array | null)[] = [], far = LEDGE_HW + 7 + CW * 0.7072 + 0.01
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = S.x - S.r + (i + 0.5) * CW, cz = S.z - S.r + (j + 0.5) * CW, l: number[] = []
    for (const [ax, az, bx, bz] of S.seg) {
      const ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((cx - ax) * ux + (cz - az) * uz) / (ux * ux + uz * uz)))
      if (!(Math.hypot(cx - ax - ux * t, cz - az - uz * t) > far)) l.push(ax, az, bx, bz)
    }
    out.push(l.length ? Float64Array.from(l) : null)
  }
  return out
}
export function ledgeW(x: number, z: number): typeof LW {
  LW.site = -1; LW.disc = 0; LW.road = 1
  for (let s = 0; s < LEDGES.length; s++) {
    const S = LEDGES[s], dx = x - S.x, dz = z - S.z, d2 = dx * dx + dz * dz
    if (d2 >= S.r * S.r) continue
    // (its roads' segments flat in one array, Math.hypot's own sum written out — the same bits: 2026-12-18, the load)
    const C = (SEGC[s] ??= segCells(s)), n = Math.ceil((2 * S.r) / CW)
    const G = C[Math.min(n - 1, Math.floor((z - S.z + S.r) / CW)) * n + Math.min(n - 1, Math.floor((x - S.x + S.r) / CW))]
    let rd = 1e9
    if (G) for (let k = 0; k < G.length; k += 4) {
      const ax = G[k], az = G[k + 1], ux = G[k + 2] - ax, uz = G[k + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)))
      const ex = Math.abs(x - ax - ux * t), ez = Math.abs(z - az - uz * t), em = ex > ez ? ex : ez
      const d = em > 0 ? Math.sqrt((ex / em) * (ex / em) + (ez / em) * (ez / em)) * em : 0
      if (d < rd) rd = d
    }
    LW.site = s; LW.disc = 1 - sstep(S.r * 0.6, S.r, Math.sqrt(d2)); LW.road = sstep(LEDGE_HW + 1.5, LEDGE_HW + 7, rd)
    return LW
  }
  return LW
}
/** The way at (x, z) — ways.ts (the shelf roads, the passes) */
export const ledgeCut = wayCutAt   // (the baked atlas on the main thread — what's drawn; the search itself in the worker)
/** Whether a site (or its shelf road) reaches into x0 … x1, z0 … z1. */
export function ledgeNear(x0: number, z0: number, x1: number, z1: number): boolean {
  for (const S of LEDGES) {
    if (S.x + S.r > x0 && S.x - S.r < x1 && S.z + S.r > z0 && S.z - S.r < z1) return true
  }
  return wayNear(x0, z0, x1, z1)
}
/** … round one point (2 m about it), asked at every height read out there: a 32 m cell with none in it, 2 m wider all round,
 *  answers at once — 1 no, 2 ask. (2026-12-22, the whole map driven: up to a tenth of a frame at a slow CPU by the lanes, where a
 *  64 m cell of the ways' grid is full of chunks. The same answer: the point's box lies in the cell's.) */
const NEAR = new Uint8Array(512 * 512)
export function ledgeAt(x: number, z: number): boolean {
  const i = (x + 8192) >> 5, j = (z + 8192) >> 5
  if (i < 0 || j < 0 || i >= 512 || j >= 512) return ledgeNear(x - 2, z - 2, x + 2, z + 2)
  const k = j * 512 + i
  if (!NEAR[k]) { const x0 = i * 32 - 8192, z0 = j * 32 - 8192; NEAR[k] = ledgeNear(x0 - 2.01, z0 - 2.01, x0 + 34.01, z0 + 34.01) ? 2 : 1 }
  return NEAR[k] === 2 && ledgeNear(x - 2, z - 2, x + 2, z + 2)
}
/** THE BLOCKS (the user: "see the size compared to the car"): a site's benches broken into blocks ~16 m across — the
 *  cells of a jittered grid, the nearest seed's — each its risers shifted and its top a little higher or lower: cracks
 *  between blocks, the benches not one line. Its offset −0.5 … 0.5 (of a step). */
function ledgeBlock(x: number, z: number): number {
  const fx = x / LEDGE_CELL, fz = z / LEDGE_CELL, ix = Math.floor(fx), iz = Math.floor(fz)
  // (the crack between two blocks eased over ~2.5 m — the nearest seed's offset blended into the second's by how far
  //  apart their distances lie: a hard step cut the 2 m triangles into a zigzag along it)
  let b1 = 1e9, b2 = 1e9, id1 = 0, id2 = 0
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const i = ix + di, j = iz + dj
    const sx = i + 0.15 + 0.7 * hsh(i, j), sz = j + 0.15 + 0.7 * hsh(i + 71, j - 13), d = Math.sqrt((sx - fx) * (sx - fx) + (sz - fz) * (sz - fz))
    const id = hsh(i * 7 + 3, j * 13 + 5)
    if (d < b1) { b2 = b1; id2 = id1; b1 = d; id1 = id } else if (d < b2) { b2 = d; id2 = id }
  }
  return id2 + (id1 - id2) * (0.5 + 0.5 * sstep(0, 0.16, b2 - b1)) - 0.5
}
/** The benches' change (m) to the grid's height g at (x, z) in site s — unweighted. */
function ledgeStep(x: number, z: number, g: number, s: number): number {
  const S = LEDGES[s]
  // (one broad waver, 17 m: a finer one sawed the risers into 2 m teeth along the triangles)
  const warp = (vn(x / 17 + 11.3, z / 17 - 5.1, L3) - 0.5) * 3.2
  const t0 = (g - S.base + warp) / S.step
  if (t0 <= 0) return 0
  const off = ledgeBlock(x, z), t = t0 + off * 0.6
  if (t <= 0) return S.base - g
  const k = Math.floor(t), f = t - k
  return S.base + S.step * (k + sstep(1 - LEDGE_RF, 1, f)) - (k >= 1 ? off * S.step * 0.25 : 0) - g
}
/** The outcrops' rise (weight w) and the ledges' change together over the grid's height g at (x, z). */
export function ocropG(x: number, z: number, w: number, g: (x: number, z: number) => number): number {
  const o = w > 0 ? ocropH(x, z, w) : 0
  if (!LEDGES.length && !WAYS.length) return o
  const L = ledgeW(x, z)
  let v = o
  if (L.site >= 0) { const disc = L.disc, road = L.road, site = L.site; v = o * (1 - disc) + ledgeStep(x, z, g(x, z), site) * disc * road }
  const gz = g(x, z), c = ledgeCut(x, z, gz)
  return c.w > 0 ? v + (c.y - gz - v) * c.w : v
}
function ledgeGlsl(): string {
  if (!LEDGES.length) return 'float ledgeW(vec2 xz, out float road, out float base, out float st) { road = 1.0; base = 0.0; st = 1.0; return 0.0; }\n' + wayGlsl()
  const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v))
  const all = LEDGES.flatMap((S) => S.seg)
  let s = `const vec4 LEDGE_SEG[${all.length}] = vec4[${all.length}](${all.map((q) => `vec4(${q.map(f).join(', ')})`).join(', ')});
float ledgeSegD(vec2 p, vec4 q) { vec2 a = q.xy, b = q.zw - q.xy; float t = clamp(dot(p - a, b) / dot(b, b), 0.0, 1.0); return length(p - a - b * t); }
float ledgeW(vec2 xz, out float road, out float base, out float st) {
  road = 1.0; base = 0.0; st = 1.0;
  vec2 d; float r; int k, z0 = int(step(1e30, abs(xz.x)));   // (z0: a zero the compiler can't know — D3D unrolled the constant bound, 17 s of the first load's shader compiling in the ground cache's pass alone, 2026-12-17)\n`
  let k0 = 0
  for (const S of LEDGES) {
    const k1 = k0 + S.seg.length
    s += `  d = xz - vec2(${f(S.x)}, ${f(S.z)}); r = length(d);
  if (r < ${f(S.r)}) { float rd = 1e9; for (k = ${k0}; k < ${k1} + z0; k++) rd = min(rd, ledgeSegD(xz, LEDGE_SEG[k])); road = smoothstep(${f(LEDGE_HW + 1.5)}, ${f(LEDGE_HW + 7)}, rd); base = ${f(S.base)}; st = ${f(S.step)}; return 1.0 - smoothstep(${f(S.r * 0.6)}, ${f(S.r)}, r); }\n`
    k0 = k1
  }
  s += '  return 0.0;\n}\n'
  return s + wayGlsl()
}
/** The same in GLSL: needs uNFar (the world grid's normals, B the rock) and uFarGrid declared before it. Included once
 *  however many includers ask (OTH_OCROP_FNS). */
export const OCROP_GLSL = /* glsl */ `
#ifndef OTH_OCROP_FNS
#define OTH_OCROP_FNS
uint ocHash(ivec2 p) { uint q = uint(p.x) * 374761393u + uint(p.y) * 668265263u; q = (q ^ (q >> 13u)) * 1274126177u; return q ^ (q >> 16u); }
float ocVn(vec2 p) {
  vec2 f0 = floor(p), f = p - f0, u = f * f * (3.0 - 2.0 * f);
  ivec2 i = ivec2(f0);
  float a = float(ocHash(i)) / 4294967296.0, b = float(ocHash(i + ivec2(1, 0))) / 4294967296.0;
  float c = float(ocHash(i + ivec2(0, 1))) / 4294967296.0, d = float(ocHash(i + ivec2(1, 1))) / 4294967296.0;
  return (a * (1.0 - u.x) + b * u.x) * (1.0 - u.y) + (c * (1.0 - u.x) + d * u.x) * u.y;
}
float ocRidge(vec2 xz, float c, float s) { return 1.0 - abs(2.0 * ocVn(vec2(xz.x / c + s, xz.y / c - s)) - 1.0); }
// (the rock, B, read bilinear from its four texels as MapData.chan reads it — the same clamp, the same order)
float ocB(vec2 xz) {
  vec2 f = clamp((xz - uFarGrid.z) / uFarGrid.y, vec2(0.0), vec2(uFarGrid.x - 1.001));
  vec2 i0 = floor(f), w = f - i0;
  ivec2 p = ivec2(i0);
  float a = texelFetch(uNFar, p, 0).b, b = texelFetch(uNFar, p + ivec2(1, 0), 0).b;
  float c = texelFetch(uNFar, p + ivec2(0, 1), 0).b, d = texelFetch(uNFar, p + ivec2(1, 1), 0).b;
  return (a * (1.0 - w.x) + b * w.x) * (1.0 - w.y) + (c * (1.0 - w.x) + d * w.x) * w.y;
}
float ocropHw(vec2 xz, float w) {
  if (w <= 0.0) return 0.0;
  float swell = 0.55 + 0.45 * ocVn(vec2(xz.x / 60.0 + 1.7, xz.y / 60.0 - 4.1));
  float slab = ocVn(vec2(xz.x / 24.0 + 3.3, xz.y / 24.0 - 3.3));
  float h = 2.2 * swell * (0.35 + 0.65 * slab);   // (zoomed out, no steps — as ocropH)
  return h * w;
}
float ocropH(vec2 xz) { return ocropHw(xz, smoothstep(${OCROP_LO.toFixed(3)}, ${OCROP_HI.toFixed(3)}, ocB(xz))); }
// THE LEDGES (ledgeW, ocropG in JS): the grid's height g stepped in a site, the outcrops' bumps let go there
${ledgeGlsl()}float ocropG(vec2 xz, float g) {
  float road, base, st, disc = ledgeW(xz, road, base, st), cy, cw = ledgeCut(xz, g, cy);
  float o = ocropH(xz);
  if (disc <= 0.0) return cw > 0.0 ? mix(o, cy - g, cw) : o;
  float warp = (ocVn(vec2(xz.x / 17.0 + 11.3, xz.y / 17.0 - 5.1)) - 0.5) * 3.2;
  float t0 = (g - base + warp) / st, dl = 0.0;
  if (t0 > 0.0) {
    // (the blocks — ledgeBlock)
    vec2 f = xz / ${LEDGE_CELL}.0, i0 = floor(f);
    float b1 = 1e9, b2 = 1e9, id1 = 0.0, id2 = 0.0;
    int z1 = int(step(1e30, abs(xz.x)));   // (as ledgeW's z0: not unrolled)
    for (int dj = -1; dj <= 1 + z1; dj++) for (int di = -1; di <= 1 + z1; di++) {
      ivec2 c = ivec2(i0) + ivec2(di, dj);
      vec2 sd = vec2(c) + 0.15 + 0.7 * vec2(float(ocHash(c)), float(ocHash(c + ivec2(71, -13)))) / 4294967296.0;
      float d = length(sd - f), id = float(ocHash(ivec2(c.x * 7 + 3, c.y * 13 + 5))) / 4294967296.0;
      if (d < b1) { b2 = b1; id2 = id1; b1 = d; id1 = id; } else if (d < b2) { b2 = d; id2 = id; }
    }
    float off = mix(id2, id1, 0.5 + 0.5 * smoothstep(0.0, 0.16, b2 - b1)) - 0.5, t = t0 + off * 0.6;
    dl = t <= 0.0 ? base - g : base + st * (floor(t) + smoothstep(${(1 - LEDGE_RF).toFixed(2)}, 1.0, fract(t))) - (t >= 1.0 ? off * st * 0.25 : 0.0) - g;
  }
  float v = o * (1.0 - disc) + dl * disc * road;
  return cw > 0.0 ? mix(v, cy - g, cw) : v;
}
// THE SAME AT THREE POINTS AT ONCE (2026-12-08 — the ground's normal, Terrain.ts farNormal: xz, a step along x, a step
// along z, the step under a noise cell): ocropHw three times hashed each cell's four corners three times, 36 hashes a
// pixel of rock — 0.22 ms of a full screen of it on the phone profile. The three points share their corners: the step
// along x stays in the row (the same z), along z in the column, at most one cell over — so a layer's corners are
// hashed once, and the next column's or row's two only when a point lies in it. The same numbers, bit for bit: each
// point's own floor and fraction, the same corners, the same sums in the same order.
float ocLerp4(float a, float b, float c, float d, vec2 u) { return (a * (1.0 - u.x) + b * u.x) * (1.0 - u.y) + (c * (1.0 - u.x) + d * u.x) * u.y; }
float ocHf(ivec2 p) { return float(ocHash(p)) / 4294967296.0; }
vec3 ocVn3(vec2 p0, vec2 px, vec2 pz) {
  vec2 f0 = floor(p0), f = p0 - f0, u = f * f * (3.0 - 2.0 * f);
  ivec2 i = ivec2(f0);
  float a = ocHf(i), b = ocHf(i + ivec2(1, 0)), c = ocHf(i + ivec2(0, 1)), d = ocHf(i + ivec2(1, 1));
  float v0 = ocLerp4(a, b, c, d, u);
  // (px: p0's row — its z the same, so its fraction along z too)
  float gx = floor(px.x), fx = px.x - gx, ux = fx * fx * (3.0 - 2.0 * fx);
  float vx = gx == f0.x ? ocLerp4(a, b, c, d, vec2(ux, u.y)) : ocLerp4(b, ocHf(i + ivec2(2, 0)), d, ocHf(i + ivec2(2, 1)), vec2(ux, u.y));
  // (pz: p0's column)
  float gz = floor(pz.y), fz = pz.y - gz, uz = fz * fz * (3.0 - 2.0 * fz);
  float vz = gz == f0.y ? ocLerp4(a, b, c, d, vec2(u.x, uz)) : ocLerp4(c, d, ocHf(i + ivec2(0, 2)), ocHf(i + ivec2(1, 2)), vec2(u.x, uz));
  return vec3(v0, vx, vz);
}
// (e0, ex = e0 + (step, 0), ez = e0 + (0, step) — step ≤ 4 m, under the finest layer's 4.1 m cell; w their weights)
vec3 ocropH3(vec2 e0, vec2 ex, vec2 ez, vec3 w) {
  vec3 swell = 0.55 + 0.45 * ocVn3(vec2(e0.x / 60.0 + 1.7, e0.y / 60.0 - 4.1), vec2(ex.x / 60.0 + 1.7, ex.y / 60.0 - 4.1), vec2(ez.x / 60.0 + 1.7, ez.y / 60.0 - 4.1));
  vec3 slab = ocVn3(vec2(e0.x / 24.0 + 3.3, e0.y / 24.0 - 3.3), vec2(ex.x / 24.0 + 3.3, ex.y / 24.0 - 3.3), vec2(ez.x / 24.0 + 3.3, ez.y / 24.0 - 3.3));
  vec3 h = 2.2 * swell * (0.35 + 0.65 * slab);   // (zoomed out, no steps — as ocropH)
  return h * w;
}
#endif
`

/** The declaration of uNFar, once however many parts of a shader ask for it. */
export const NFAR_DECL = /* glsl */ `
#ifndef OTH_NFAR
#define OTH_NFAR
uniform sampler2D uNFar;
#endif`
/** ?ocrop=0: the outland's rock flat as before (the A/B). */
export const OCROP_ON = typeof location === 'undefined' || urlParams().get('ocrop') !== '0'
export function ocropDefines(): Record<string, string> { return OCROP_ON ? { OTH_OCROP: '', ...(typeof location !== 'undefined' && urlParams().get('ocropn') === '1' ? { OTH_OCROP_N1: '' } : {}), ...(typeof location !== 'undefined' && urlParams().get('ocn3') === '0' ? { OTH_OCROP_3X: '' } : {}) } : {} }
