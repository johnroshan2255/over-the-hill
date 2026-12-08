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
export const OCROP_MAX = 2.2

const hsh = (i: number, j: number) => { let q = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296 }
// (each layer keeps its last cell's four corners: the reads come in runs — a chunk's rows, a cell's corners — so most
//  skip the hashing; the same numbers either way)
type Cell = { i: number; j: number; a: number; b: number; c: number; d: number }
const cell = (): Cell => ({ i: 0x7fffffff, j: 0, a: 0, b: 0, c: 0, d: 0 })
const L0 = cell(), L1 = cell(), L2 = cell()
function vn(x: number, z: number, m: Cell): number {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
  if (xi !== m.i || zi !== m.j) { m.i = xi; m.j = zi; m.a = hsh(xi, zi); m.b = hsh(xi + 1, zi); m.c = hsh(xi, zi + 1); m.d = hsh(xi + 1, zi + 1) }
  return (m.a * (1 - u) + m.b * u) * (1 - v) + (m.c * (1 - u) + m.d * u) * v
}
const ridge = (x: number, z: number, c: number, s: number, m: Cell) => 1 - Math.abs(2 * vn(x / c + s, z / c - s, m) - 1)
/** The weight from the rock (B, 0..1). */
export function ocropW(b: number): number { const t = Math.max(0, Math.min(1, (b - OCROP_LO) / (OCROP_HI - OCROP_LO))); return t * t * (3 - 2 * t) }
/** The outcrop's height (m) over the grid at (x, z), weight w — mapPrep.rockOutcrops' shape, term for term. */
export function ocropH(x: number, z: number, w: number): number {
  if (w <= 0) return 0
  const swell = 0.55 + 0.45 * vn(x / 23 + 1.7, z / 23 - 4.1, L0)
  const slab = 0.62 * ridge(x, z, 9.5, 3.3, L1) + 0.38 * ridge(x, z, 4.1, 7.9, L2)
  let h = 2.2 * swell * (0.35 + 0.65 * slab)
  h = h * 0.5 + Math.floor(h / 0.45) * 0.45 * 0.5
  return h * w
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
  float swell = 0.55 + 0.45 * ocVn(vec2(xz.x / 23.0 + 1.7, xz.y / 23.0 - 4.1));
  float slab = 0.62 * ocRidge(xz, 9.5, 3.3) + 0.38 * ocRidge(xz, 4.1, 7.9);
  float h = 2.2 * swell * (0.35 + 0.65 * slab);
  h = h * 0.5 + floor(h / 0.45) * 0.45 * 0.5;
  return h * w;
}
float ocropH(vec2 xz) { return ocropHw(xz, smoothstep(${OCROP_LO.toFixed(3)}, ${OCROP_HI.toFixed(3)}, ocB(xz))); }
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
  vec3 swell = 0.55 + 0.45 * ocVn3(vec2(e0.x / 23.0 + 1.7, e0.y / 23.0 - 4.1), vec2(ex.x / 23.0 + 1.7, ex.y / 23.0 - 4.1), vec2(ez.x / 23.0 + 1.7, ez.y / 23.0 - 4.1));
  vec3 r1 = 1.0 - abs(2.0 * ocVn3(vec2(e0.x / 9.5 + 3.3, e0.y / 9.5 - 3.3), vec2(ex.x / 9.5 + 3.3, ex.y / 9.5 - 3.3), vec2(ez.x / 9.5 + 3.3, ez.y / 9.5 - 3.3)) - 1.0);
  vec3 r2 = 1.0 - abs(2.0 * ocVn3(vec2(e0.x / 4.1 + 7.9, e0.y / 4.1 - 7.9), vec2(ex.x / 4.1 + 7.9, ex.y / 4.1 - 7.9), vec2(ez.x / 4.1 + 7.9, ez.y / 4.1 - 7.9)) - 1.0);
  vec3 slab = 0.62 * r1 + 0.38 * r2;
  vec3 h = 2.2 * swell * (0.35 + 0.65 * slab);
  h = h * 0.5 + floor(h / 0.45) * 0.45 * 0.5;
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
export const OCROP_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('ocrop') !== '0'
export function ocropDefines(): Record<string, string> { return OCROP_ON ? { OTH_OCROP: '', ...(typeof location !== 'undefined' && new URLSearchParams(location.search).get('ocropn') === '1' ? { OTH_OCROP_N1: '' } : {}), ...(typeof location !== 'undefined' && new URLSearchParams(location.search).get('ocn3') === '0' ? { OTH_OCROP_3X: '' } : {}) } : {} }
