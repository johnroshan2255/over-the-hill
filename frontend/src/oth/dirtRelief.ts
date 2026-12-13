import { urlParams } from '../devtools'
/**
 * DIRT RELIEF (2026-12-09 — the user: "make the dirt place has a dirt shader / texture like we have rock … now dirt and
 * rain on ground is like a plane sheet"): the bare earth — the tracks and roads, the Wardens' worn paths and yards —
 * lit as SOIL, as the rock relief lights the rock (rockRelief.ts): soft CLODS (~1.6 m), small STONES bedded in it
 * (domes, ~0.45 m apart where they fall), a fine GRIT, and in the dry a net of shallow CRACKS (they close as it gets
 * wet). Only the light changes (and the hollows' occlusion): the earth keeps its painted colour. The tracks took the
 * ROCK's creases before (Terrain.ts SURF_GLSL, the look's `g.trail * 0.55`) — rock on a road; this replaces them.
 *
 * One projection, from above: the earth lies flat or nearly (a track's ≤ 17 % — a stretch of 1.4 %; the banks steeper
 * than ~37° are faded out — NOTHING STRETCHED). Three height samples (this pixel, one right, one up — Mikkelsen's
 * surface gradient, as rockRelief) × 2 fetches: 6, against the rock creases' 6–12 it replaces. Only where a clod is
 * still over a pixel (`dirtShow`: gone by ~6 cm a pixel, ~60 m at 1080p) — a branch round the fetches.
 *
 * THE RAIN (the same day, the same words): the height is kept (`gDirtH`) for the puddles — Terrain.ts fills the
 * hollows first, their edges ragged round the clods and the stones standing out of them, a damp darker rim round
 * each; RAIN RINGS on the water (`rainRings`); the wet earth darker and glossier in its hollows than on its crests.
 *
 * `?dirt=0`: the rock's creases on the tracks again and the flat puddles — the A/B. Needs ATMOS_GLSL (uNoise, uWet,
 * uRain, uTime) before it; OTH_ROCK_RELIEF (HIGH / ULTRA on PCs — tier.rockRelief) for the relief; the rings
 * everywhere it rains.
 */
const DIRT_OFF = typeof location !== 'undefined' && urlParams().get('dirt') === '0'
export const DIRT_ON = !DIRT_OFF

export const DIRT_RELIEF_GLSL = /* glsl */ `
${DIRT_OFF ? '' : '#define OTH_DIRT'}
#ifdef OTH_DIRT
float gDirtH = 0.5; // (dirtRelief: the soil's height at this pixel, 0 … ~1 — the puddles fill below it; 0.5: none read)
float gDirtF = 0.0; // (… and how much of the soil's shape shows there: 0 where none was read)
float gDirtS = 0.0; // (… and a stone there: 0 … 1 — the terrain pales it to a stone's grey)
float gStone = 0.0; // (dirtH's stone at its last sample)
float gStoneK = 1.0; // (how much the stones show: gone before a stone is a few pixels — else only its shaded side, a black speck)
// how much of the soil's shape shows on a pixel px metres across: 1 near … 0 once a clod is under a few pixels
float dirtShow(float px) { return 1.0 - smoothstep(0.016, 0.04, px); }
// the soil's height at uv (m on the ground): the paint noise's soft blotches (R) — packed earth's swells — and its
// CELLS (A, Worley F1: low at each cell's point) — the stones, 5–10 cm, here and there. Never its brush strokes (B,
// stretched 1 : 6: they read as slashes in the earth). Sets gStone.
float dirtH(vec2 uv, float lod1) {
  vec4 a = textureLod(uNoise, uv * (1.0 / 1.3) + vec2(0.13, 0.71), lod1 + 0.5);
  gStone = max(0.0, 1.0 - a.a * a.a / (0.07 + 0.12 * smoothstep(0.62, 0.9, a.g) * a.r)) * smoothstep(0.58, 0.7, a.g);   // (big and small)
  gStone *= gStoneK;
  return 0.5 * smoothstep(0.15, 0.85, a.r) + 0.32 * sqrt(gStone);
}
// the normal N bent by the soil at p, strength k (0 … 1); dpx / dpy = dFdx / dFdy of p (taken outside any branch);
// cav = out: the hollows' occlusion (≈ 0.85 in a crack or round a stone … 1). Sets gDirtH, gDirtF, gDirtS.
// (THE FINE GRAIN — the grit, the dry's hairline cracks — is read ONCE, at the pixel, and only darkens: the slope from
//  three reads of it cost more than the rock's creases it replaced, for marks a few millimetres deep — 4 fetches, not 6)
vec3 dirtRelief(vec3 p, vec3 N, float k, vec3 dpx, vec3 dpy, out float cav) {
  cav = 1.0;
  float px = max(length(dpx), length(dpy));
  float fade = k * dirtShow(px) * smoothstep(0.8, 0.9, N.y); // (never down a bank: one projection, from above)
  if (fade <= 0.02) return N;
  float lod1 = max(log2(max(px * (256.0 / 1.3), 1e-4)), 0.0), lod2 = log2(max(px * (256.0 / 0.38), 1e-4));
  float fine = 1.0 - smoothstep(0.5, 2.5, lod2);
  gStoneK = 1.0 - smoothstep(0.004, 0.011, px);
  // (the warp: the noise's 1.3 m tile never twice the same — rockRelief's, slower)
  vec2 w = 2.5 * vec2(sin(0.091 * p.x + 0.067 * p.z), sin(0.077 * p.z - 0.113 * p.x));
  float hx = dirtH(p.xz + dpx.xz + w, lod1);
  float hy = dirtH(p.xz + dpy.xz + w, lod1);
  float h0 = dirtH(p.xz + w, lod1);
  gDirtH = mix(0.5, h0, fade); gDirtF = fade; gDirtS = gStone * fade;
  // (peak to hollow ≈ 5 cm: a rutted, stony earth — not a ploughed field)
  vec2 dB = vec2(hx - h0, hy - h0) * (0.05 * fade);
  vec3 R1 = cross(dpy, N), R2 = cross(N, dpx);
  float det = dot(dpx, R1);
  vec3 grad = sign(det) * (dB.x * R1 + dB.y * R2);
  float g = 0.0;
  if (fine > 0.0) {
    float r = textureLod(uNoise, p.xz * (1.0 / 0.38) + w + vec2(0.57, 0.29), max(lod2, 0.0) + 0.5).r;
    g = fine * (0.5 * (1.0 - uWet) * pow(1.0 - abs(r * 2.0 - 1.0), 16.0) + 0.12 * r);   // (the cracks; the grit)
  }
  cav = mix(1.0, (0.88 + 0.12 * smoothstep(0.1, 0.5, h0)) * (1.0 - g), fade);
  return normalize(abs(det) * N - grad);
}
#endif
// RAIN RINGS on standing water: drops landing, each a ring running out and fading (~0.8 s), two layers of cells (no
// two alike: each cell's drop hashed — its place, its moment). Returns the water's slope (xz) at q; k = its strength.
// ALU only (no fetch); the terrain calls it on a puddle's pixels within ~15 m while it rains.
vec2 ringCell(vec2 q, float cell, float t, float seed) {
  vec2 id = floor(q / cell), f = q / cell - id;
  vec3 hs = fract(vec3(id.xyx + seed * 17.0) * vec3(0.1031, 0.1030, 0.0973));   // (a hash without sin: ALU only)
  hs += dot(hs, hs.yxz + 33.33);
  hs = fract((hs.xxy + hs.yxx) * hs.zyx);
  vec2 c = 0.25 + 0.5 * hs.xy;                     // (the drop's place: rings to 0.25 a cell stay inside it)
  float ph = fract(t * 1.25 + hs.z);               // (its moment)
  vec2 d = f - c;
  float r = length(d), x = (r - ph * 0.25) / 0.035;
  if (abs(x) >= 1.0 || r < 1e-4) return vec2(0.0);
  float a = (1.0 - ph) * (1.0 - ph);
  return d / r * (cos(x * 3.14159) + 1.0) * sin(x * 3.14159) * a;
}
vec2 rainRings(vec2 q, float k) {
  if (k <= 0.0) return vec2(0.0);
  return (ringCell(q, 0.55, uTime, 0.0) + ringCell(q + vec2(0.21, 0.37), 0.41, uTime * 1.13, 0.5)) * (0.18 * k);
}
`
