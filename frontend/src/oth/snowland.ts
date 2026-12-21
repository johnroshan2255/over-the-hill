import { gameParams } from '../settings'

/**
 * THE SNOWLAND AT LONG MERE (docs/PLAN_snowland.md — 2026-12-21, the user: "lowland with some hills … bigger than the
 * claymud area, almost twice"; "when I almost reach the snow place some snow fall will come, and some snow on the ground
 * and on trees and rocks"): Long Mere's basin in the outland west of the valley, ~6.1 km² (Greywater Marsh: 3.1), and a
 * FRINGE round it where the snow comes and goes.
 *
 * ONE NUMBER for everything that shows it — `cover(x, z)`, 0 … 1: 1 in the core, down to 0 across the fringe, its edge
 * pushed in and out by a slow noise (never a line ruled on the map). The same function in GLSL (`SNOWLAND_GLSL`, the
 * outline written in as constants — no uniform, no texture: the terrain's shader has no texture unit to spare), with a
 * box test first so the rest of the map pays nothing. `?snowland=0`: none of it.
 */

/** the core's outline (x, z): kept ~100 m clear of the valley's box (x −2048), whose ground is its own */
export const SNOW_POLY: [number, number][] = [
  [-4499, -952], [-3924, -1108], [-3297, -1035], [-2670, -1098], [-2200, -900], [-2150, -325], [-2190, 302], [-2150, 877],
  [-2305, 1452], [-2879, 1608], [-3506, 1535], [-4081, 1598], [-4572, 1295], [-4614, 668], [-4530, -11], [-4604, -482],
]
/** the fringe's width (m): the snow from nothing to whole across it */
export const SNOW_FRINGE = 420
/** how far the edge wanders in and out (m) */
export const SNOW_WOBBLE = 110
/** the place's name on the map */
export const SNOWLAND_NAME = 'Long Mere Snows'

/** a box well inside the core (every point ≥ the wobble + 10 m in from the outline — found by a search): cover 1 there
 *  with no outline walked — two thirds of the core (the live paint on LOW: +0.036 ms at the lake without it) */
export const SNOW_INNER = [-4400, -820, -2400, 1260]

export const SNOWLAND_ON = typeof location === 'undefined' || gameParams().get('snowland') !== '0'

const BOX = (() => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const [x, z] of SNOW_POLY) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
  const m = SNOW_FRINGE + SNOW_WOBBLE + 10
  return [x0 - m, z0 - m, x1 + m, z1 + m]
})()

/** the slow wobble of the edge, −1 … 1 (the same sums as the GLSL's) */
export function snowWobble(x: number, z: number): number {
  return Math.sin(x * 0.0041 + Math.sin(z * 0.0023) * 1.7) * 0.5 + Math.sin(z * 0.0037 - x * 0.0019 + 1.3) * 0.35 + Math.sin((x + z) * 0.011) * 0.15
}

/** Signed distance (m) to the core's outline: under 0 inside. */
export function snowPolyDist(x: number, z: number): number {
  const P = SNOW_POLY, n = P.length
  let d = Infinity, inside = false
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i]
    const ex = bx - ax, ez = bz - az, px = x - ax, pz = z - az
    const t = Math.max(0, Math.min(1, (px * ex + pz * ez) / (ex * ex + ez * ez)))
    const ux = px - ex * t, uz = pz - ez * t
    d = Math.min(d, ux * ux + uz * uz)
    if ((az > z) !== (bz > z) && x < ax + ((z - az) * ex) / ez) inside = !inside
  }
  return inside ? -Math.sqrt(d) : Math.sqrt(d)
}

/** Metres outside the core's (wobbled) edge — 0 inside it; far: a large number. (The place's shape: ?snowland=0 too.) */
export function snowOutside(x: number, z: number): number {
  if (x > SNOW_INNER[0] && x < SNOW_INNER[2] && z > SNOW_INNER[1] && z < SNOW_INNER[3]) return 0
  if (x < BOX[0] - 2000 || x > BOX[2] + 2000 || z < BOX[1] - 2000 || z > BOX[3] + 2000) return 1e5
  return Math.max(0, snowPolyDist(x, z) - SNOW_WOBBLE * snowWobble(x, z))
}

/** How much snow lies here, 0 … 1 (1 in the core, down to 0 across the fringe). */
export function snowCover(x: number, z: number): number {
  if (!SNOWLAND_ON || x < BOX[0] || x > BOX[2] || z < BOX[1] || z > BOX[3]) return 0
  const t = Math.min(1, snowOutside(x, z) / SNOW_FRINGE)
  return 1 - t * t * (3 - 2 * t)
}

const f = (v: number) => v.toFixed(1)
/** The same in GLSL: `snowCover(xz)`, `snowOutside(xz)`. */
export const SNOWLAND_GLSL = /* glsl */ `
#ifndef OTH_SNOWLAND
#define OTH_SNOWLAND
#define SL_N ${SNOW_POLY.length}
const vec2 SL_P[SL_N] = vec2[SL_N](${SNOW_POLY.map(([x, z]) => `vec2(${f(x)}, ${f(z)})`).join(', ')});
const vec4 SL_BOX = vec4(${BOX.map(f).join(', ')});
const vec4 SL_IN = vec4(${SNOW_INNER.map(f).join(', ')});
const float SNOWLAND_ON_F = ${SNOWLAND_ON ? '1.0' : '0.0'};
float snowWobble(vec2 p) {
  return sin(p.x * 0.0041 + sin(p.y * 0.0023) * 1.7) * 0.5 + sin(p.y * 0.0037 - p.x * 0.0019 + 1.3) * 0.35 + sin((p.x + p.y) * 0.011) * 0.15;
}
float snowPolyDist(vec2 p) {
  float d = 1e12;
  bool inside = false;
  int j = SL_N - 1;
  for (int i = 0; i < SL_N; i++) {
    vec2 a = SL_P[j], e = SL_P[i] - a, q = p - a;
    vec2 u = q - e * clamp(dot(q, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(u, u));
    if ((a.y > p.y) != (SL_P[i].y > p.y) && p.x < a.x + (p.y - a.y) * e.x / e.y) inside = !inside;
    j = i;
  }
  return inside ? -sqrt(d) : sqrt(d);
}
float snowOutside(vec2 p) {
  ${SNOWLAND_ON ? '' : 'return 1e5;'}
  if (p.x < SL_BOX.x || p.x > SL_BOX.z || p.y < SL_BOX.y || p.y > SL_BOX.w) return 1e5;
  if (p.x > SL_IN.x && p.x < SL_IN.z && p.y > SL_IN.y && p.y < SL_IN.w) return 0.0;
  return max(0.0, snowPolyDist(p) - ${f(SNOW_WOBBLE)} * snowWobble(p));
}
float snowCover(vec2 p) {
  ${SNOWLAND_ON ? '' : 'return 0.0;'}
  if (p.x < SL_BOX.x || p.x > SL_BOX.z || p.y < SL_BOX.y || p.y > SL_BOX.w) return 0.0;
  if (p.x > SL_IN.x && p.x < SL_IN.z && p.y > SL_IN.y && p.y < SL_IN.w) return 1.0;
  return 1.0 - smoothstep(0.0, ${f(SNOW_FRINGE)}, snowOutside(p));
}
// AN OBJECT's share of the snow (a tree, a rock, a ruin — from where it stands and its own seed 0 … 1): whole in the core;
// across the fringe some carry it and some don't yet, the nearer the core the more of them and the more on each
float snowObj(vec2 p, float seed) {
  float c = snowCover(p);
  return c <= 0.0 ? 0.0 : clamp((c - 0.45 * seed) * 2.2, 0.0, 1.0);
}
#endif
`

/** THE SNOW ON THINGS (trees, bushes, rocks, ruins — docs/PLAN_snowland.md §4), for a fragment shader: `snowCap(albedo, obj,
 *  N, p)` whitens what faces up — obj its share (snowObj, worked out per vertex), N the surface's normal, p where it is —
 *  in soft clumps (the paint's noise, one read where there's snow), none on a face that leans much. After ATMOS_GLSL. */
export const SNOWCAP_GLSL = /* glsl */ `
#ifndef OTH_SNOWCAP
#define OTH_SNOWCAP
const vec3 SNOW_CAP = vec3(0.56, 0.6, 0.67);
// (the clumps: about −0.75 … 0.75 — the paint's noise, one read (ATMOS_GLSL's uNoise: every includer has it); a sum or
//  product of sines read as a lattice, a checkerboard on a billboard)
float snowClump(vec3 p) { vec4 n = texture(uNoise, p.xz * 0.23 + p.y * vec2(0.11, -0.07)); return (n.r * 0.65 + n.b * 0.35 - 0.5) * 1.6; }
vec3 snowCap(vec3 albedo, float obj, vec3 N, vec3 p) {
  if (obj <= 0.0) return albedo;
  float a = obj * smoothstep(0.42, 0.78, N.y + snowClump(p) * 0.35 - (1.0 - obj) * 0.35);
  return mix(albedo, SNOW_CAP, a);
}
#endif
`

/** THE APPROACH (docs/PLAN_snowland.md §3 — the user: "when you almost reach the snow place some snow fall will come"):
 *  how much of the snowland's air and fall reaches a point `d` m outside the core (snowOutside) — 1 in it, ~0.45 at
 *  200 m (steady light snow), ~0.2 at 400 (flurries), ~0.06 at 700 (the first few flakes), none past 900. */
export function snowAirK(d: number): number {
  if (!SNOWLAND_ON) return 0
  if (d <= 0) return 1
  if (d >= 900) return 0
  const t = Math.min(1, Math.max(0, (d - 600) / 300))
  return Math.exp(-d / 250) * (1 - t * t * (3 - 2 * t))
}
