import { urlParams } from '../devtools'
/**
 * ROCK RELIEF (HIGH / ULTRA on PCs and laptops — `tier.rockRelief`): the user's reference — a rock's surface CRUMPLED
 * into small sharp creases and chipped facets that the sun picks out; only the light changes, the rock keeps its
 * colour. A world-space height field from the PAINT noise (noiseTex.ts) — ridged blotches (the creases, ~1.7 m), finer
 * creases between them (~0.6 m) and a faint chipping (the cells, ~0.45 m) — projected three ways (a face at any angle
 * takes it, no stretching), turned into the surface's true world-space slope by forward differences one pixel right
 * and one up (Mikkelsen's surface gradient), and the creases' faint occlusion. The grain fades as it shrinks under a
 * pixel, the whole relief by ~5 texels a pixel (far rock skips it: a branch round all the fetches).
 *
 * Cost where it shows: 3 height samples × the projections in use (1–2 typically) × 2 fetches. Shared by the terrain's
 * rock and scree (Terrain.ts) and the boulders (Rocks.ts); needs ATMOS_GLSL (uNoise) before it.
 */
/** `?relieffine=0` (the A/B): the fine creases' read on every relief pixel, as before 2026-11-16. */
/** SMOOTH ROCK (2026-12-16 — the user's Over the Hill videos: "make rocks smooth"): no crumpled relief on rock — the
 *  ground's rock and scree, the boulders — only soft broad tone; the roads' soil relief stays (dirtRelief). Cheaper: up
 *  to 18 reads a rock pixel gone on HIGH / ULTRA. `?rocksmooth=0`: the crumpled relief as before (the A/B). */
export const ROCK_SMOOTH = typeof location === 'undefined' || urlParams().get('rocksmooth') !== '0'
export const ROCK_SMOOTH_GLSL = ROCK_SMOOTH ? '#ifndef OTH_ROCK_SMOOTH\n#define OTH_ROCK_SMOOTH\n#endif\n' : ''
const FINE_ALWAYS = typeof location !== 'undefined' && urlParams().get('relieffine') === '0'

export const ROCK_RELIEF_GLSL = /* glsl */ `
${ROCK_SMOOTH_GLSL}${FINE_ALWAYS ? '#define RELIEF_FINE_ALWAYS' : ''}
#ifdef OTH_ROCK_RELIEF
// how much of the relief shows on a pixel px metres across: 1 near … 0 once its creases shrink under a pixel (~0.2 →
// ~0.9 m). The rock's PAINTED colour breakup (paint.ts, Rocks.ts) — the fake relief from before — fades in only as
// this fades out (the user: "we don't need that colour now, we have real noise there")
vec2 gReliefWarp = vec2(0.0); // (set by rockRelief before its samples: a private global, not a uniform)
float reliefShow(float px) { return 1.0 - smoothstep(3.0, 5.0, log2(max(px * (256.0 / 7.0), 1e-4))); }
// one projection's share of the relief's height: uv = p seen along one axis, wi = its weight, o = its offset
// (written out three times, no loop: WebGPU's translators guard every loop against running forever, and the guard
//  stops the GPU compiler unrolling it — the fetches then wait on each other; docs/MIGRATION.md)
float reliefH1(vec2 uv, float wi, float o, float lod1, float lod2, float fine) {
  if (wi < 0.03) return 0.0;
  uv += gReliefWarp; // (rockRelief: the slow warp — no two 7 m tiles alike)
  // (read a mip or so blurrier than the pixel needs: the noise's finest octaves drop out — clean creases between
  //  smooth faces, not a busy grain)
  vec4 a = textureLod(uNoise, uv * (1.0 / 7.0) + o * 0.31, lod1 + 1.5);
  // (THE FINE CREASES' READ ONLY WHERE THEY SHOW — 2026-11-16, docs/PERF.md: their term below is × fine, and fine is
  //  exactly 0 once a pixel is over ~5 cm of rock (past ~50 m at 1080p) — yet the read ran out to where the whole
  //  relief ends (~900 m): 9 of a far rock pixel's 18 fetches, each multiplied by nothing. The same sum, to the bit.
  //  ?relieffine=0: read always, as before — the A/B)
#ifdef RELIEF_FINE_ALWAYS
  float g = textureLod(uNoise, uv * (1.0 / 2.3) + vec2(0.37, 0.61) + o * 0.17, lod2 + 1.0).g;
#else
  float g = fine > 0.0 ? textureLod(uNoise, uv * (1.0 / 2.3) + vec2(0.37, 0.61) + o * 0.17, lod2 + 1.0).g : 0.5;
#endif
  // ridged blotches: sharp crease lines where the noise crosses its middle; finer creases between them; the cells
  // a faint chipping
  return wi * (0.6 * (1.0 - abs(a.r * 2.0 - 1.0)) + 0.3 * fine * (1.0 - abs(g * 2.0 - 1.0)) + 0.12 * (1.0 - a.a));
}
// the relief's height (0 … ~1.1) at p; w = the three projections' weights, lod1 / lod2 = the two fetches' mip levels,
// fine = the grain's share (fading as it shrinks under a pixel)
float reliefH(vec3 p, vec3 w, float lod1, float lod2, float fine) {
  return reliefH1(p.zy, w.x, 0.0, lod1, lod2, fine) + reliefH1(p.xz, w.y, 1.0, lod1, lod2, fine) + reliefH1(p.xy, w.z, 2.0, lod1, lod2, fine);
}
// the surface normal N bent by the relief at p, strength k (0 … 1); dpx / dpy = dFdx / dFdy of p (taken outside any
// branch); cav = out: the creases' occlusion (≈ 0.9 in a crease … 1)
vec3 rockRelief(vec3 p, vec3 N, float k, vec3 dpx, vec3 dpy, out float cav) {
  cav = 1.0;
  float px = max(length(dpx), length(dpy));
  float lod1 = log2(max(px * (256.0 / 7.0), 1e-4)), lod2 = log2(max(px * (256.0 / 2.3), 1e-4));
  // (PERF, 2026-11-13: the relief is up to 18 texture reads a pixel, and it ran on every pixel whose rock share was over
  //  1 % — a meadow's stony tint, a forest floor's — where a slope of 0.07 × that bends the light by nothing one can
  //  see: measured 0.14–0.32 ms a frame. Now from 6 % up, eased in from there — no line where it starts.)
  float fade = (k * reliefShow(px) - 0.06) * (1.0 / 0.94);
  if (fade <= 0.0) return N;
  float fine = 1.0 - smoothstep(0.5, 2.5, lod2);
  lod1 = max(lod1, 0.0); lod2 = max(lod2, 0.0);
  vec3 w = pow(abs(N), vec3(4.0));
  w /= w.x + w.y + w.z;
  // THE WARP (2026-11-04 — the user: no repeated textures on the walls): the relief's texture repeats every 7 m, and
  // on a big wall the same creases came back tile after tile. A slow field (≈ 40–90 m, ±4.5 m, sines of incommensurate
  // frequencies — no fetch to wait on) shifts it, the same for this pixel's three samples (their differences, the
  // slope, unchanged) — so no two tiles match
  gReliefWarp = 4.5 * vec2(sin(0.107 * p.x + 0.071 * p.z + 1.3 * sin(0.043 * p.y)), sin(0.083 * p.y - 0.131 * p.z + 1.1 * sin(0.037 * p.x)));
  float h0 = reliefH(p, w, lod1, lod2, fine);
  float hx = reliefH(p + dpx, w, lod1, lod2, fine);
  float hy = reliefH(p + dpy, w, lod1, lod2, fine);
  // the height in metres (peak to crease ≈ 0.15 m): its differences along the pixel's two steps → the slope
  vec2 dB = vec2(hx - h0, hy - h0) * (0.07 * fade); // (half as deep: smooth rock, not crumpled — 2026-11-04)
  vec3 R1 = cross(dpy, N), R2 = cross(N, dpx);
  float det = dot(dpx, R1);
  vec3 grad = sign(det) * (dB.x * R1 + dB.y * R2);
  cav = mix(1.0, 0.9 + 0.1 * smoothstep(0.3, 0.8, h0), fade);
  return normalize(abs(det) * N - grad);
}
#endif
// THE ROCK'S NEAR STIPPLE (2026-12-17 — the user's close-up of their rock: "dot doty", fine light and dark flecks over
// the stone; the Worley grain before it read as a honeycomb): small round DOTS 2–4 cm — raised light flecks where the
// paint's fine fbm (G) is high, small dark pits where it's low, the stone smooth between —, in the light (a bump, its
// slope by two neighbour reads) and in the colour (gRockFleck, × the albedo by the caller). NEVER STRETCHED (the user's
// rule): read on all three planes, blended by the normal (sharpened), a plane that counts for little skipped. Only the
// rock right by you; the mips soften it with distance.
float gRockFleck = 1.0;
// (SAND, not dots — the user's next frame: "it should be like sand, small small rises": only RISES out of the stone, many
//  and small, in the light alone — no light / dark flecks in the colour)
// (GRAVEL — the user's picture: packed angular little stones, each a lit bump, dark cracks between: the paint's Worley
//  cells (A, ~0 in a cell's middle … its edge) raised into a STONE each, its height broken by the fbm (G) so no two are
//  alike and no honeycomb)
// (POPCORN — the user's frame of their rock: a dense stucco of small ROUND BUMPS packed all over, one size, each lit
//  on one side; no cracks, no dents, no big shapes: a dome on every Worley cell (A: 0 at its middle), heights a little
//  varied by the fbm (G))
// (LEDGES — the user's sharp frame of their rock: small irregular chips and plateaus, crisp edges, each a hard shadow
//  on one side and lit on the other, in the light alone: the fbm (G) TERRACED — flat steps, a sharp rise between)
float rockDot(vec4 h) { float t = (h.g * 0.6 + (1.0 - h.a) * 0.4) * 3.0; return floor(t) + smoothstep(0.5, 0.95, fract(t)); }
// (explicit mips: the reads sit in branches, where the GPU's own derivatives are undefined — a blurred mip, nothing seen)
float rockGrainH(vec2 uv, float lod, out vec2 g) {
  float e = exp2(lod) / 256.0;   // (a step of the mip read: the slope true at any distance)
  float f0 = rockDot(textureLod(uNoise, uv, lod)), fu = rockDot(textureLod(uNoise, uv + vec2(e, 0.0), lod)), fv = rockDot(textureLod(uNoise, uv + vec2(0.0, e), lod));
  g = vec2(fu - f0, fv - f0) * (0.004 / (e * 0.6));   // (steps 4 mm high on a 0.6 m tile)
  return f0;
}
vec3 rockGrain(vec3 p, vec3 N, float dist) {
  gRockFleck = 1.0;
  float k = 1.0 - smoothstep(6.0, 12.0, dist);   // (the user: "near means real near" — only the rock right by you)
  if (k <= 0.0) return N;
  vec3 w = pow(abs(N), vec3(4.0)); w /= w.x + w.y + w.z;
  vec3 q = p * (1.0 / 0.6), G = vec3(0.0);   // (chips ~3–8 cm)
  vec2 g;
  float f = 0.0, lod = max(log2(dist * 0.64), 0.0);   // (a pixel ≈ dist × 1.5 mm at 1080p; a texel 2.3 mm)
  if (w.x > 0.04) { f += w.x * rockGrainH(q.zy, lod, g); G += w.x * vec3(0.0, g.y, g.x); }
  if (w.y > 0.04) { f += w.y * rockGrainH(q.xz, lod, g); G += w.y * vec3(g.x, 0.0, g.y); }
  if (w.z > 0.04) { f += w.z * rockGrainH(q.xy, lod, g); G += w.z * vec3(g.x, g.y, 0.0); }
  G *= k;
  gRockFleck = 1.0;   // (the light alone)
  return normalize(N - (G - N * dot(N, G)));
}
`
