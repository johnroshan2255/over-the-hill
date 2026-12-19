import { urlParams } from '../devtools'
/**
 * THE PALETTE + the ground's paint, shared by the terrain and the grass (a blade takes the colour of the ground it
 * grows from). Colours are linear albedo, CALIBRATED against Over-the-Hill screenshots with scripts/oth/compare.py
 * (region medians, sRGB): golden field ≈ 254 192 105, sage-green grass (#59804A), neutral blue-grey rock ≈ 157 167 173,
 * light warm earth on the trails and banks.
 *
 * `paintNoise(xz)` samples the PAINT texture (noiseTex.ts) at three world scales. `groundPaint` is the ground's
 * colour at a point: soft painterly MOTTLING, scattered SHRUB DOTS and grey SCREE PATCHES with ragged edges (the
 * texture OTH's hillsides read by from afar), wet greens, earth, forest floor, rock, snow, the water's gravel.
 */
/** THE PLANTS' VALUE (2026-11-02, the user: "a bit darker — now 5 out of 10, I want 7"): every plant colour is × this
 *  (linear; 0.7 ≈ 15 % darker on screen, 1 = the colours calibrated against OTH) — the grass (and the ground it grows
 *  from), the shrub dots, the forest floor (here), the trees' leaves and needles (Trees.ts, their impostors too), the
 *  bushes (Bushes.ts). The rock, tracks, water, flowers, bark and the sky keep theirs. */
import { LOOK } from './Atmosphere'
import { ROCK_SMOOTH_GLSL } from './rockRelief'
import { bluffBox } from './bluff'

/** THE GREY BANK's box (bluff.ts), 30 m round it: no grey SCREE there — its turf over the boulders is steep, and the
 *  scree's slope rule turned it stone grey, grassless (2026-12-19). `?bluff=0`: as before. */
const BANK_BOX = typeof location !== 'undefined' && urlParams().get('bluff') === '0' ? [0, 0, -1, -1] : bluffBox(30)

// (2026-12-17 — the user, with Over the Hill frames: "fix the dull grass colour" — a step brighter again, 0.7 → 0.78)
export const PLANT_VALUE = 0.78
export const PLANT_VALUE_GLSL = /* glsl */ `const float PLANT_VALUE = ${PLANT_VALUE.toFixed(3)};`
/** The GOLDEN grass a step further (2026-11-02, the user: "too bright, like someone shining a torch from the ground —
 *  dark like in Over the Hill"): lit by the noon sun it sat in the tone map's shoulder, squeezed pale and flat; × this
 *  it is OTH's deeper honey-orange (≈ 15 % darker on screen, like the greens). */
const GOLD_VALUE = 0.76   // (2026-12-17: 0.66 → 0.76, with the straw more orange — their warm orange-gold fields)

/** `?goldk=r,g,b`: the golden fields' straw × this (a trial against Over the Hill's frames — 1,1,1 as it is). */
const GOLD_K = typeof location === 'undefined' ? [1, 1, 1] : (urlParams().get('goldk') ?? '1,1,1').split(',').map(Number)
const GOLD_K_GLSL = GOLD_K.every((x) => x === 1) ? '' : ` * vec3(${GOLD_K.map((x) => x.toFixed(4)).join(', ')})`

/** `?fieldpaint=0`: the meadows without their painted clumps (the A/B — groundPaint). */
const NO_FIELDPAINT = typeof location !== 'undefined' && urlParams().get('fieldpaint') === '0'

/** EVEN FIELDS (2026-12-17 — the user's video from over the valley: "the grass does not match"; OTH's meadows are one
 *  colour, ours a patchwork — green, olive and straw drifts a few metres to tens across, ±10 % mottling, all of it
 *  copied by the grass cards): a field one tone, green or gold by its dryness alone (the big shapes kept), the small
 *  drifts and the mottling gone. `?evenfield=0` the A/B. */
/** The grass back over the roads in patches (roadGrassBack): `?roadgrass=0` none — the A/B. */
const ROAD_GRASS = typeof location === 'undefined' || urlParams().get('roadgrass') !== '0'
const EVEN_FIELD = typeof location === 'undefined' || urlParams().get('evenfield') !== '0'   // (on for everyone — 2026-12-17, the user: "the same issue [random shapes] in all terrain, normal ground and grass ground")

export const PAINT_GLSL = /* glsl */ `
${ROCK_SMOOTH_GLSL}${ROAD_GRASS ? '' : '#define NO_ROADGRASS\n'}${NO_FIELDPAINT ? '#define NO_FIELDPAINT' : ''}${EVEN_FIELD ? '\n#define EVEN_FIELD' : ''}
${LOOK ? "#define OTH_LOOK" : ""}
${PLANT_VALUE_GLSL}
const float GOLD_VALUE = ${GOLD_VALUE.toFixed(3)};
const vec3 STRAW      = vec3(0.74, 0.37, 0.075) * PLANT_VALUE * GOLD_VALUE;
const vec3 STRAW_DEEP = vec3(0.62, 0.29, 0.06) * PLANT_VALUE * GOLD_VALUE;
const vec3 STRAW_PALE = vec3(0.8, 0.46, 0.15) * PLANT_VALUE * GOLD_VALUE;
// (the user's grass colour: #59804A ≈ sRGB 89 128 74 on screen, a sunlit field by day — calibrated through the
//  hue-keeping tone map, toneMap.ts; was an emerald ≈ 40 115 54; PLANT_VALUE darkens it from there)
const vec3 GREEN      = vec3(0.06, 0.17, 0.038) * PLANT_VALUE;   // (2026-12-17: a clearer green)
const vec3 GREEN_DEEP = vec3(0.0286, 0.077, 0.0249) * PLANT_VALUE;
const vec3 SHRUB      = vec3(0.05, 0.12, 0.05) * PLANT_VALUE;
const vec3 FOREST     = vec3(0.04, 0.07, 0.03) * PLANT_VALUE;
const vec3 DIRT       = vec3(0.66, 0.33, 0.15);
const vec3 SCREE      = vec3(0.125, 0.135, 0.158); // (stone grey like the slabs: brighter read as snow in the clear near air)
const vec3 ROCK       = vec3(0.52, 0.38, 0.38);
const vec3 ROCK_DEEP  = vec3(0.34, 0.23, 0.25);
// the valley's OUTCROPS (OTH: light blue-grey slabs ≈ sRGB 157 167 173), a cooler deeper grey in the crevices
// (a touch darker than the measured grey: in the clear near air a sunlit slab would read white against the grass)
// (2026-10-27: a touch lighter and warmer — with the rock's sky fill (rockFill) the shade reads pale blue-grey)
const vec3 SLAB       = vec3(0.13, 0.136, 0.15);
const vec3 SLAB_DEEP  = vec3(0.066, 0.07, 0.084);
const vec3 SNOW       = vec3(0.80, 0.85, 0.93);
// (the water's edge — 2026-12-17, the user: "make water side colour #929087": a pale stone grey, was an orange sand,
//  ours read 242 202 147 — each channel × the linear ratio)
const vec3 BED        = vec3(0.194, 0.175, 0.174);
// (OVER THE HILL'S MARSH — 2026-12-17, the user's video: by the lake country's and the wetlands' pools the water's side
//  is dark REDDISH-BROWN MUD, never the rivers' pale grey bank. gMarsh: the wetland zone, 0 … 1 — set by the caller
//  that knows it, before groundPaint — Terrain.ts; 0 elsewhere)
const vec3 MARSH_MUD  = vec3(0.118, 0.072, 0.052);
float gMarsh = 0.0;
// (the rock's breadth, 0 … 1 — the box's mask averaged 10 m round: set by the caller in the box, -1 not known (m.r
//  then). A small flat pocket of rock is the field's; a road gives way to rock only where it is WIDE — groundPaint)
float gRockWide = -1.0;
// (the tracks: the user's golden-valley reference — light sandy tan packed earth ≈ sRGB 205 158 121 in the sun)
const vec3 TRAIL      = vec3(0.40, 0.27, 0.17);
// (the look's earth — 2026-11-13: the painted frames' tracks, a mid brown ≈ sRGB 120 92 66 in the sun)
const vec3 TRAIL_LOOK = vec3(0.210, 0.181, 0.143);   // (2026-12-17 — the user: road #A99A83 — that on the screen in the sun)

// (every paint-noise read goes through PAINT_TEX: a shader that bakes the paint — Grass.ts's field — reads mip 0, as
//  a vertex shader does, where a fragment shader's texture() would pick the mip its own pixel spacing asks for)
#ifndef PAINT_TEX
#define PAINT_TEX(uv) texture(uNoise, uv)
#endif
struct Paint { vec4 fine; vec4 mid; vec4 big; vec4 grain; vec4 micro; };
Paint paintNoise(vec2 xz) {
  Paint p;
  p.micro = PAINT_TEX(xz * (1.0 / 0.85) + vec2(0.61, 0.37));
  p.grain = PAINT_TEX(xz * (1.0 / 3.7) + vec2(0.23, 0.91));
  p.fine = PAINT_TEX(xz * (1.0 / 13.0) + vec2(0.71, 0.13));
  p.mid = PAINT_TEX(xz * (1.0 / 71.0));
  p.big = PAINT_TEX(xz * (1.0 / 389.0) + vec2(0.37, 0.59));
  return p;
}

// NEVER STRETCHED (2026-12-02, the user, on a gorge's walls smeared top to bottom: "stretching is not allowed in this
// game — that's a rule"): the paint read from straight above (xz) is pulled down a slope by 1 / cos — 1.4× at 45°,
// 2× at 60°, 6× on the old gorge walls. On ground steeper than ~31° it is read THREE WAYS — from above, and from the
// two sides (zy, xy) — blended by the surface's normal (sharpened: |N|⁸, a narrow blend, little contrast lost), as the
// rock relief is (rockRelief.ts): each face takes the projection square to it, nothing stretched at any slope. Flatter
// ground reads from above only, as before (its side weights under 2 %: the same fetches, the same picture).
// (?painttri=0 — OTH_PAINT_FLAT: read from above only, as before 2026-12-02 — the cost's A/B, a wrong picture on walls)
#ifdef OTH_PAINT_FLAT
vec3 paintW(vec3 N) { return vec3(0.0, 1.0, 0.0); }
#else
vec3 paintW(vec3 N) { vec3 w = pow(abs(N), vec3(8.0)); return w / (w.x + w.y + w.z); }
#endif
vec4 paintTri(vec3 P, vec3 w, float k, vec2 o) {
  if (w.x + w.z < 0.02) return PAINT_TEX(P.xz * k + o);
  // (tried 2026-12-02: skipping a side under 1 % weight — the same picture, no cheaper on the Mac: the branches cost
  //  what the reads did)
  return PAINT_TEX(P.xz * k + o) * w.y + PAINT_TEX(P.zy * k + o) * w.x + PAINT_TEX(P.xy * k + o) * w.z;
}
Paint paintNoiseTri(vec3 P, vec3 w) {
  if (w.x + w.z < 0.02) return paintNoise(P.xz);
  Paint p;
  p.micro = paintTri(P, w, 1.0 / 0.85, vec2(0.61, 0.37));
  p.grain = paintTri(P, w, 1.0 / 3.7, vec2(0.23, 0.91));
  p.fine = paintTri(P, w, 1.0 / 13.0, vec2(0.71, 0.13));
  p.mid = paintTri(P, w, 1.0 / 71.0, vec2(0.0));
  p.big = paintTri(P, w, 1.0 / 389.0, vec2(0.37, 0.59));
  return p;
}

// Soft irregular DOTS from the paint texture's cell channel (A: distance to the nearest of 16 × 16 random points per
// tile) — one fetch, no loops, the same in the terrain's fragment shader and the grass's vertex shader. cellM = the
// cell size (m), fill ≈ the share of cells that hold a dot (picked by a second, smooth channel — dots come in
// patches), rad / soft in metres.
float dotsAt(vec2 xz, float cellM, float fill, float rad, float soft) {
  vec2 uv = xz / (cellM * 16.0);
  float d = PAINT_TEX(uv).a * cellM;
  float sel = PAINT_TEX(uv * 2.3 + vec2(0.17, 0.53)).g;
  float on = smoothstep(0.62 - fill, 0.66 - fill, sel);
  return on * (1.0 - smoothstep(rad - soft, rad + soft, d));
}

// The grass colour of a field (its sunlit mid-blade albedo): dry 0 sage green … 1 golden straw. No olive in between:
// the field is green OR golden, the edge between them a short painted blend.
// (NO STROKES IN THE FIELD'S COLOUR — 2026-12-10, the user's frame from above: "like a repeated pattern", lines drawn
//  along it: the paint's B is brush strokes, fbm stretched 1 : 6 and all one way — the field's tones (389 m: bands two
//  kilometres long), its green-to-gold line and its patches (13 m: streaks 80 m long) read it, every meadow combed the
//  same way. They read the round fbm (R, G) now; the rock's, the scree's and the woods' shapes keep theirs — the CPU's
//  copy of the ground places by them, MapData.outlandMaskAt)
vec3 grassPaint(float dry, Paint p) {
  float d = clamp(dry + (p.big.r - 0.5) * 0.35 + (p.mid.g - 0.5) * 0.12, 0.0, 1.0);
  vec3 green = mix(GREEN_DEEP, GREEN, 0.7 + (p.big.g - 0.5) * 0.5);
  vec3 straw = mix(STRAW_DEEP, STRAW, 0.78 + (p.big.g - 0.5) * 0.4);
  straw = mix(straw, STRAW_PALE, clamp((p.big.g - 0.55) * 2.0, 0.0, 1.0) * 0.45);
#ifdef OTH_LOOK
  // THE LOOK'S FIELD (2026-11-13, round 5 — the user's Moth Stones / Lanterns frames: the meadow a MIX — olive and
  // green low growth, dry straw over it in drifts — never one mustard carpet): the dryness broken by patches tens of
  // metres and a few metres across, a wide blend through a dry OLIVE, the straw a duller tan-gold (less orange) and a
  // step darker. The blades take it (Grass.ts), so the carpet and the paint beyond it agree.
#ifdef EVEN_FIELD
  float dl = clamp(d * 0.72 + 0.1, 0.0, 1.0);
  vec3 olive = vec3(0.145, 0.178, 0.048) * PLANT_VALUE;
  vec3 strawL = mix(vec3(0.5, 0.33, 0.12), vec3(0.6, 0.43, 0.19), 0.5 + (p.big.g - 0.5) * 0.6) * PLANT_VALUE * GOLD_VALUE * 0.86${GOLD_K_GLSL};
#else
  float dl = clamp(d * 0.72 + 0.1 + (p.mid.r - 0.5) * 0.7 + (p.fine.r - 0.5) * 0.28 + (p.grain.r - 0.5) * 0.18, 0.0, 1.0);
  vec3 olive = mix(vec3(0.1, 0.155, 0.04), vec3(0.19, 0.2, 0.055), p.fine.g) * PLANT_VALUE;
  vec3 strawL = mix(vec3(0.5, 0.33, 0.12), vec3(0.6, 0.43, 0.19), 0.5 + (p.big.g - 0.5) * 0.6 + (p.fine.r - 0.5) * 0.5) * PLANT_VALUE * GOLD_VALUE * 0.86${GOLD_K_GLSL};
#endif
  vec3 c = mix(green, olive, smoothstep(0.2, 0.46, dl));
  return mix(c, strawL, smoothstep(0.44, 0.74, dl));
#else
  return mix(green, straw, smoothstep(0.4, 0.56, d));
#endif
}

// THE TRACK'S EDGE, shared by the ground (paints the earth) and the grass (keeps off it, shortening toward it): the
// half width pushed in and out by grass CLUMPS a few metres across (OTH: the field's tufts overhang the track in
// scallops), a finer ragged fringe on top. trackEdge = that RAGGED distance from the centre line (m; the edge is where
// it reaches hw), trackMask = 1 on the track … 0 off it. trail = distance to the centre line (m).
float trackEdge(vec2 xz, float trail) {
  float clumps = PAINT_TEX(xz / 9.0 + vec2(0.41, 0.17)).r - 0.5;
  float fringe = PAINT_TEX(xz / 2.3 + vec2(0.23, 0.91)).b - 0.5;
  return trail + clumps * 1.5 + fringe * 0.45;
}
float trackMask(vec2 xz, float trail, float hw) { return 1.0 - smoothstep(hw - 0.35, hw + 0.15, trackEdge(xz, trail)); }
// GRASS GROWING BACK OVER THE ROADS IN PATCHES (2026-12-19 — the user, from a Blender review of five ways: "grass patches
// is good, but not in all places: places with more forest add patches, places near water make it normal; no sudden change,
// a gradual one"): 0 the road bare … 1 grass. Where the forest mask (A) is, the patches come — fewer and smaller at its
// thin edge, more and bigger deep in it; by the water (the wet mask, B) none; the amount from both, so it eases in and out
// along a road over tens of metres. The patches a few metres across (the paint's 13 m and 3.7 m noise), more off the
// wheels' lines than on them. The terrain's paint and the grass read the same: where it says grass, blades grow.
// (?roadgrass=0: none — the A/B)
float roadGrassBack(vec4 m, Paint p, float trail) {
#ifdef NO_ROADGRASS
  return 0.0;
#else
  float wild = smoothstep(0.12, 0.55, m.a + (p.big.r - 0.5) * 0.15) * (1.0 - smoothstep(0.2, 0.55, m.b));
  if (wild < 0.01) return 0.0;
  float wheels = 1.0 - smoothstep(0.35, 1.1, abs(trail - 1.0));
  // (the soft blotches R and G — B is the brush strokes, stretched 1 : 6: patches in bands across the road)
  // (+ the fine grain: a patch's edge tufty, not the soft noise's straight bilinear runs — 2026-12-20, the user's picture)
  float n = p.fine.g * 0.6 + p.grain.r * 0.4 + 0.12 * (1.0 - wheels) + (p.micro.g - 0.5) * 0.1;
  float t = mix(1.15, 0.52, wild);   // (deep in the forest about half of it grass: the road still read)
  return smoothstep(t, t + 0.07, n);
#endif
}

// THE LOOK'S DAMP (round 5): where a track's wheel lines hold the wet — stretches a few metres long inside the broad
// wheel bands (±1 m of the middle, soft), by the paint's noise. The paint darkens the earth by it; the terrain makes it
// glossy and lets its deepest hold a pool (Terrain.ts surfaceAt).
float trackDamp(float trail, Paint p) {
  float wheels = 1.0 - smoothstep(0.35, 1.1, abs(abs(trail) - 1.0));
  return wheels * smoothstep(0.5, 0.64, p.fine.r * 0.55 + p.mid.g * 0.5);
}

// THE GROUND'S COLOUR at xz — the terrain draws it, and every grass blade takes the colour of the ground it grows from.
// m = mask (rock, dryness, wet — 1 water/gravel, forest), h = height (m), steep = 1 − N.y of the smooth normal,
// foot = the pixel's footprint (m; 0 in the vertex shaders) — fades the small marks out before they'd shimmer.
// rockNear / screeNear: the same fields read EARLIER — already 1 where the rock / scree starts, rising over the few
// metres before it (the grass shortens toward them)
// dots = the SHRUB DOTS' amount, not painted in (the terrain mixes SHRUB over the finished colour by it — its distance
// fade applied there, live, whether the ground came from the cache or not; GroundCache.ts); already × what covers them
struct Ground { vec3 col; float rock; float forest; float snow; float bed; float scree; float trail; float rockNear; float screeNear; float loose; float ripK; float lawn; float dots; };
// trail = distance (m) to the nearest dirt track's centre line, hw its half width
// far = 0 within the grass's reach … 1 beyond it: the shrub dots are a far-hillside breakup only (near, a bush is a
// real bush, not a disc painted on the ground)
Ground groundPaint(vec2 xz, vec4 m, float h, float steep, Paint p, float foot, float trail, float hw, float far) {
  Ground g;
  g.loose = 0.0; g.ripK = 0.5; g.lawn = 1.0;
  g.scree = 0.0; g.screeNear = 0.0; g.dots = 0.0;
  float near = 1.0 - smoothstep(0.35, 1.2, foot); // (small marks only while they're bigger than a pixel or two)
  float grain = mix(1.0, (0.68 + 0.64 * p.micro.g) * (0.9 + 0.2 * p.micro.b), near);
  // (where the rock relief shows — HIGH / ULTRA on PCs, rockRelief.ts — the rock, slabs and scree are plain: the relief
  //  is their detail now; the painted breakup is for where it doesn't, far away and on the other tiers)
  float paintK = 1.0;
#ifdef OTH_ROCK_RELIEF
  paintK = 1.0 - reliefShow(foot);
#endif
  // rock: neutral blue-grey in broad tones (the facets do the rest) — decided FIRST: where it covers the ground whole
  // (a wall, a cliff, a slab: g.rock exactly 1) the field under it — grass, earth, scree, shrub dots — isn't painted at
  // all (2026-11-06, docs/PERF.md: exact, the rock is mixed over it at 1)
  // (NO SMALL FLAT ROCK POCKETS — 2026-12-20, the user's pictures: a few metres of the mask's rock alone in a meadow or a
  //  road showed as a flat grey oval with a dark rim, like a puddle: where the rock 10 m round is thin and the ground
  //  flat, the field's. Wide rock, and rock on a slope, as before)
  if (gRockWide >= 0.0) m.r = min(m.r, max(gRockWide * 1.6, smoothstep(0.2, 0.35, steep)));   // (a road's banks, ~10–20°, flat for this)
  float rv = m.r + (p.mid.b - 0.5) * 0.3 + (p.grain.b - 0.5) * 0.1;
  // (2026-11-13, the roads' audit: a face over ~60° is rock whatever the 4 m mask says — the mask's grassy cells under a
  //  cliff stretched down its face as gold stripes)
  rv = max(rv, smoothstep(0.5, 0.7, steep));
  g.rock = smoothstep(0.42, 0.58, rv);
  // (0.433: where g.rock reaches the grass's cut. THE HILLSIDES' SHORT GRASS — 2026-12-02, the user: "on hills, or a bit
  //  slope place, grass not growing properly — common in the game": the ramp started at 0.27, and on a hillside rv
  //  climbs slowly — the mask's rock rises with the slope — so the "few metres before the rock" ran over tens of metres
  //  of ground still painted green, its blades a tenth to a third of their height (?gcut=debug: whole slopes red). It
  //  starts just before the cut now: the blades shorten in the last metre or two, as at a boulder or a track)
  g.rockNear = smoothstep(0.39, 0.433, rv);
  // forest floor (the pines will stand here)
  g.forest = smoothstep(0.25, 0.75, m.a + (p.mid.b - 0.5) * 0.3);
  vec3 col = vec3(0.0);
  if (g.rock < 1.0) {
    col = grassPaint(m.g, p);
    // painterly mottling: soft light / dark patches a few metres across, a faint grain
#ifdef EVEN_FIELD
    col *= 0.98 + 0.04 * p.fine.g;
#else
    col *= 0.9 + 0.2 * p.fine.g + (p.mid.r - 0.5) * 0.12 + (p.grain.r - 0.5) * 0.1 * near;
#endif
    // wet hollows and stream sides: deeper green; earth on the water's very edge
    float wet = min(m.b / 0.85, 1.0);
    col = mix(col, mix(GREEN_DEEP, GREEN, p.mid.r), smoothstep(0.35, 0.85, wet) * 0.55);
    // (THE WATER'S SIDE ONE PLAIN GREY — 2026-12-17, the user: "make all like this, the new colour, no texture": the bank's
    //  earth was a mottled orange sand; now #929087 (BED), flat, from the grass in a short step, its edge only gently ragged)
    float earth = smoothstep(0.865, 0.88, m.b + (p.fine.r - 0.5) * 0.03);
    col = mix(col, mix(BED, MARSH_MUD * (0.88 + 0.24 * p.fine.g), gMarsh), earth);
    // blue-grey SCREE patches on the steeper open slopes (the hillsides' grey breakup, seen from afar; no grass on them)
    float sc = p.mid.b + (p.fine.r - 0.5) * 0.35 + (p.grain.b - 0.5) * 0.1 * near + smoothstep(0.08, 0.3, steep) * 0.5 - 0.25;
    // (none on the grey bank's turf — BANK_BOX; eased out over 10 m)
    { vec2 o = max(vec2(${BANK_BOX[0].toFixed(1)}, ${BANK_BOX[1].toFixed(1)}) - xz, xz - vec2(${BANK_BOX[2].toFixed(1)}, ${BANK_BOX[3].toFixed(1)})); sc -= 0.6 * (1.0 - smoothstep(-10.0, 0.0, max(o.x, o.y))); }
    g.scree = smoothstep(0.66, 0.7, sc) * (1.0 - smoothstep(0.5, 0.8, wet)) * smoothstep(0.06, 0.14, steep);
    g.screeNear = smoothstep(0.63, 0.665, sc) * (1.0 - smoothstep(0.5, 0.8, wet)) * smoothstep(0.06, 0.14, steep); // (0.56 before — the same hillsides' short grass, above)
    col = mix(col, SCREE * mix(1.0, 0.9 + 0.14 * p.fine.g + 0.08 * p.grain.r, paintK), g.scree);
    // THE FIELD'S CLUMPS (2026-11-06, the user: "why does our world feel empty, especially the valley"): past the blades
    // (ULTRA's 72 m, LOW's 38) a meadow was one flat colour. PATCHES a few metres across a step darker or lighter, and
    // TUSSOCKS — dark clumps of taller grass ~1.5 m round, one in about a third of 4 m cells. Every blade takes its root's
    // colour (Grass.ts), so the carpet near and the paint beyond it show the same clumps: no seam at the grass's edge. A
    // tussock melts into its average as it shrinks toward a pixel (no shimmer); the mean brightness stays as it was.
    // ?fieldpaint=0: without (the A/B)
#ifndef NO_FIELDPAINT
#ifdef EVEN_FIELD
    float lawnK = 0.0;
#else
    float lawnK = (1.0 - earth) * (1.0 - g.scree);
#endif
    if (lawnK > 0.01) {
      float patchV = smoothstep(0.25, 0.75, p.fine.r + (p.mid.g - 0.5) * 0.4);
      // (the TUSSOCKS — dark clumps ~1.5 m round — gone, 2026-11-07, the user: "these dark circles in the whole terrain, I
      //  don't want that"; the patches kept, their mean as it was with them: 0.88 + 0.24 · ½ = 1)
      col *= mix(1.0, 0.88 + 0.24 * patchV, lawnK);
#ifdef OTH_FARCAN
      // THE CANOPY'S GRAIN (2026-12-07, docs/NEXT_farground.md — from a hill the meadows past the blades were felt: a
      // field there still shows its clumps and tufts, lighter and darker a metre or a few across). Only where the
      // paint stands for blades not drawn — foot > 0: the blades' own field is baked at foot 0 and the near paint
      // under them is the cotton's, so the carpet is unchanged — and only while a clump is bigger than a texel (the
      // 3.7 m clumps to ~2 m, the 0.85 m tufts to ~0.5 m; past that the mips have averaged them: no shimmer, the mean
      // as it was). Two of the reads the paint has already made: baked in the ground cache, nothing a frame.
      float cg = (p.grain.g - 0.5) * 0.5 * (1.0 - smoothstep(1.5, 4.0, foot)) + (p.micro.r - 0.5) * 0.4 * (1.0 - smoothstep(0.3, 0.9, foot));
      float farK = smoothstep(0.02, 0.12, foot) * lawnK;
      col *= 1.0 + cg * farK;
      // THE BLADES' OWN COLOUR: past the blades the GREEN meadows stood ~10 % lighter and greyer-blue than the blades
      // on them (fargrasscal.mjs — the same view with the grass drawn and hidden, blades ÷ ground at the grass's edge
      // 0.88 0.91 0.79 on green, ~1 on the golden fields: where the land "lost its grass"). Measured, not derived — the
      // blades' warm tips, their shade among each other. Green by the colour's own tilt (sage ~2.2 G : R, olive ~1.5,
      // gold ~0.7). Baked with the rest (FAR_TINT, Terrain.ts farFieldDefines)
#endif
    }
#endif
#ifdef OTH_FARCAN
    // (THE BLADES' OWN COLOUR — the note above — kept by the EVEN FIELD too: 2026-12-17, the user — the field past the blades a
    //  lighter green than the blades on it, a line round the car; only the patches and grain went with the even field)
    { float tintK = smoothstep(0.02, 0.12, foot) * (1.0 - earth) * (1.0 - g.scree);
      col *= mix(vec3(1.0), FAR_TINT, smoothstep(0.85, 1.3, col.g / max(col.r, 1e-3)) * tintK); }
#endif
    // SHRUB DOTS: small dark-green bushes scattered over the open slopes (thicker on the green, sparse on gold)
    // (only on open grass ground: not on the water's earth / gravel, rock or forest floor)
    float open = (1.0 - g.scree) * (1.0 - smoothstep(0.8, 0.86, m.b)) * (1.0 - smoothstep(0.3, 0.5, m.r)) * (1.0 - smoothstep(0.3, 0.6, m.a));
    float fill = mix(0.16, 0.08, smoothstep(0.3, 0.7, m.g)) * open * far;
    // (two fixed layers: single bushes near, clumps of them far — a hillside of dots, never sub-pixel shimmer)
    float fade = smoothstep(2.0, 5.0, foot);
    float dots = 0.0;
    if (fill > 0.001) {
      float rv = 0.7 + 0.6 * p.fine.b; // (irregular sizes)
      if (fade < 1.0) dots = dotsAt(xz, 7.0, fill, 1.4 * rv, max(0.15, foot * 0.45)) * (1.0 - fade);
      if (fade > 0.0) dots = max(dots, dotsAt(xz + 3.1, 19.0, fill * 1.4, 3.2 * rv, max(0.3, foot * 0.45)) * fade);
    }
    g.dots = dots * 0.85 * (1.0 - smoothstep(14.0, 30.0, foot)); // (mixed in by the terrain: SHRUB over the finished colour)
    col = mix(col, mix(FOREST, GREEN_DEEP, 0.5), g.forest * 0.2); // (the pines will cover it; until then only a hint)
  }
  vec3 rock = mix(ROCK_DEEP, ROCK, 0.7 + (p.mid.r - 0.5) * 0.4 + (p.fine.g - 0.5) * 0.2 * paintK);
  // the valley's slabs: light blue-grey, soft streaks down the faces, a little lichen; the far ranges stay warm
#ifdef OTH_ROCK_SMOOTH
  // SMOOTH ROCK (2026-12-16, the user's Over the Hill videos): broad soft patches (~70 m, ~13 m) — no grain, no cracks —
  // a cool blue-grey drift here and there, the steep faces barely darker (they went black in their own shade)
  // (their cliffs: big soft light and dark patches, the dark ones a cool blue-grey; no grain, no spots)
  // (ONE PLAIN GREY — 2026-12-17, the user, from above: "on rocky hills there is grey colour but there are other shades
  //  there with random shapes, remove that": the soft patches — the paint's 70 m and 13 m noises, ±0.21 / ±0.11, and the
  //  cool drift in the dark ones — gone; the steep faces still a hair darker, the shape lit as it is)
  float rt = 0.86 - steep * 0.06;
  vec3 slab = mix(SLAB_DEEP, SLAB, rt);
#else
  vec3 slab = mix(SLAB_DEEP, SLAB, 0.78 + ((p.fine.g - 0.5) * 0.25 + (p.grain.r - 0.5) * 0.12 * near) * paintK - steep * 0.35);
  slab = mix(slab, slab * vec3(0.92, 1.0, 0.86), smoothstep(0.62, 0.8, p.mid.b) * 0.5 * paintK);
  // darker hollows a few metres across, faint cracks between the slabs
  slab *= mix(1.0, (1.0 - 0.1 * smoothstep(0.66, 0.8, p.grain.a) * near) * (0.88 + 0.2 * p.fine.a), paintK);
#endif
  // (ALL ROCK THE VALLEY'S GREY — 2026-12-07, the user, of the pale cliffs by Stillwater Field and the great cliff: "never
  //  make rock texture white like this, always our grey": the far ranges' warm ROCK, mixed in from 700 m up, read as
  //  buff-white in the sun — the slab grey everywhere now; the high steep faces still a deeper stone, below)
  rock = slab;
#ifdef OTH_LOOK
  // (round 5 — the user's frames: the far peaks are ROCK: the high ranges' steep faces a deeper stone. No beds painted
  //  across them — 2026-11-13, the user: no "m" or zigzag patterns on the rock. The valley's grey slabs are as they are.)
  rock *= mix(1.0, 0.74, smoothstep(700.0, 950.0, h) * smoothstep(0.18, 0.5, steep));
#endif
  col = mix(col, rock, g.rock);
  // snow on the high peaks, on the gentler faces
  float sl = 900.0 + (p.big.r - 0.5) * 260.0 + (p.mid.g - 0.5) * 90.0;
  g.snow = smoothstep(sl, sl + 70.0, h) * (1.0 - smoothstep(0.28, 0.42, steep));
  col = mix(col, SNOW, g.snow);
  // water + its gravel edge (mask B = 1): pebbles
  // (… never up a CLIFF: the wet mask runs down a fall's face with its stream, and its gravel stood there as an orange
  //  stripe from the lip to the pool — 2026-11-30, the user's waterfall screenshots; gravel lies on the flat, the face is rock)
  g.bed = smoothstep(0.9, 0.97, m.b) * (1.0 - smoothstep(0.18, 0.36, steep));
  float peb = g.bed > 0.01 ? dotsAt(xz, 0.6, 0.5, 0.07, max(0.015, foot * 0.5)) * near : 0.0;
  // (the water's gravel the same plain grey as the bank — no grain, no pebbles: 2026-12-17, "the new colour, no texture")
  col = mix(col, BED, g.bed);
  // the DIRT TRACKS — ONE look on every track, anywhere (the user: "the same texture for all paths", after their
  // golden-valley reference): smooth packed SANDY earth, light tan, soft broad tonal drifts and a faint fine grain, two
  // worn wheel ruts a touch darker, sparse small pebbles, darker toward the grassy edge. (Over a trekking hill's rock
  // ledges too: the track is earth there as well.)
  // (the ragged edge reaches ≤ 1.13 m out past hw: farther off, no fetch — exact, 2 reads saved on most pixels)
  g.trail = trail < hw + 1.2 ? trackMask(xz, trail, hw) * (1.0 - g.bed) : 0.0;
  // (2026-11-13, the roads' audit: a track along a cliff's foot painted its earth up the wall — the earth is by distance in
  //  plan; a face steeper than ~55° is the cliff's, not the road's)
  g.trail *= 1.0 - smoothstep(0.42, 0.62, steep);
  if (g.trail > 0.01) g.trail *= 1.0 - roadGrassBack(m, p, trail);   // (grass back over it in patches: roadGrassBack)
  // (NO ROAD PAINTED ON ROCK — 2026-12-18, the user: "we need the road but not like a clear path, show it in the map; on
  //  rock we don't need a road": where the land is rock the way is still graded, on the map and the GPS, but the rock's
  //  own colour and relief run over it — no pale band; it fades in where the rock gives way, by the same slow noise as
  //  the roads' kinds below, never a line. ?rockroad=1 as it was)
#ifndef OTH_ROCKROAD
  // (… only on WIDE rock — 2026-12-20, the user's pictures: a rock pocket a few metres across inside a dirt road left a
  //  grey oval with a dark green rim (the road gone from m.r 0.3, the rock's grey only from ~0.42) — the road kept over it)
  g.trail *= 1.0 - smoothstep(0.3, 0.48, (gRockWide < 0.0 ? m.r : min(m.r, gRockWide)) + (p.big.g - 0.5) * 0.22);
#endif
  float rut = (1.0 - smoothstep(0.15, 0.45, abs(trail - 0.85))) * near; // (a car's wheels ±0.85 m off the middle)
  float speck = mix(1.0, 0.94 + 0.12 * p.micro.g, near);
  // (the track's pale dots — the pebbles, the stones, the gravel below — about an eighth of what they were: 2026-11-13,
  //  the user: "reduce the white dots … now lets say its 100, reduce it to 10-15". Each dotsAt's fill is the share of
  //  its cells that hold a dot, measured on the noise: 0.22 → −0.04 here 72 % → 9 %; the stones' 0.3 → −0.03 87 % →
  //  10 %, 0.1 → −0.07 40 % → 5 %; the gravel's speckle 8.4 % → 1.2 % of the ground)
  float tpeb = near > 0.01 && g.trail > 0.01 ? dotsAt(xz + 0.7, 1.3, -0.04, 0.06, max(0.02, foot * 0.5)) * near : 0.0;
  vec3 track = TRAIL * (0.93 + 0.1 * p.fine.g + 0.06 * p.mid.r) * speck * (1.0 - 0.08 * rut) * (1.0 + 0.12 * tpeb);
  // the earth darkens a touch toward its edge, where the grass overhangs it
  track *= 0.9 + 0.1 * smoothstep(hw, hw * 0.5, trail);
#ifdef OTH_LOOK
  // THE LOOK'S EARTH (2026-11-13, the user's painted frames: "change the road colour to match"): a DARKER, browner
  // earth — the wheel ruts worn deep and darker still (damp), the wheels' bands darker (broad: see below)
  // along it, broad patches of darker earth a few metres across, the pebbles paler on it
  {
    // (2026-12-17 — the user: no dark smudges: the broad darker patches and the damp stretches gone, the wheel bands
    //  fainter — one even earth)
    vec3 e = TRAIL_LOOK * (0.94 + 0.08 * p.fine.g + 0.04 * p.mid.r) * speck;
    // (the WHEEL BANDS broad and soft: a box track knows its centre line only through a texture whose interpolation
    //  wobbles ~1 m — any band narrower than that broke into blocks at the texel pitch, a ladder of dashes down the track)
    float wheels = (1.0 - smoothstep(0.35, 1.1, abs(trail - 1.0))) * near;
    e *= 1.0 - 0.05 * wheels;
    e *= 1.0 + 0.35 * tpeb;
    e *= 0.93 + 0.07 * smoothstep(hw, hw * 0.45, trail);
    // (round 5 — the user's Lanterns frame: a back-country track is STONY and WET — stones bedded in the earth, drifts
    //  of gravel, the wheels' lines damp and dark in stretches. None of it keyed to a narrow distance from the centre
    //  line (the ladder above): stones and gravel by the paint's noise alone, the damp inside the broad wheel bands)
    if (near > 0.01 && g.trail > 0.01) {
      float stone = dotsAt(xz + 2.3, 0.7, -0.03, 0.075, max(0.015, foot * 0.4)) + 0.6 * dotsAt(xz - 1.7, 1.9, -0.07, 0.15, max(0.02, foot * 0.4));
      float gravel = smoothstep(0.62, 0.82, p.fine.a * 0.35 + p.mid.b * 0.75) * smoothstep(0.64, 0.74, p.micro.r);
      // (a stone: the earth's own tone gone grey and a step lighter, its sun side — never a pale disc)
      e = mix(e, (e * 1.25 + vec3(0.05, 0.047, 0.043)) * (0.75 + 0.5 * p.micro.b), min(1.0, stone * 0.8 + gravel * 0.4) * near);
    }
    track = e;
  }
#endif
  // ROADS BY THE PLACE (2026-12-18 — the user: "make some road with different texture and colour based on the place, like
  // rocky golden road and normal"): a GOLDEN road — warm sandy earth — through the dry gold country (the mask's dryness),
  // a ROCKY one — cool grey gravel, stones bedded thick in it — where the land round it is rock, the tan earth elsewhere;
  // each by the land, a slow noise moving where one turns into the next (over ~100 m of road: never a line). Baked with
  // the ground: nothing a frame.
  if (g.trail > 0.01) {
    float rockyK = smoothstep(0.16, 0.34, (gRockWide < 0.0 ? m.r : min(m.r, gRockWide)) + (p.big.g - 0.5) * 0.22 + 0.25 * smoothstep(0.18, 0.4, steep));
    float goldK = smoothstep(0.5, 0.72, m.g + (p.big.b - 0.5) * 0.35) * (1.0 - rockyK);
    vec3 GOLDEN = vec3(0.305, 0.197, 0.066) * (0.92 + 0.1 * p.fine.g + 0.06 * p.mid.r) * speck;
    vec3 ROCKY = vec3(0.168, 0.170, 0.178) * (0.88 + 0.16 * p.fine.g + 0.08 * p.mid.r) * speck;
    if (near > 0.01) {
      float st2 = dotsAt(xz + 5.1, 0.55, 0.12, 0.2, max(0.015, foot * 0.4)) + 0.7 * dotsAt(xz - 3.3, 1.4, 0.02, 0.22, max(0.02, foot * 0.4));
      ROCKY = mix(ROCKY, ROCKY * (0.55 + 0.9 * p.micro.b), min(1.0, st2) * near);
      GOLDEN *= 1.0 + 0.25 * tpeb;
    }
    track = mix(mix(track, GOLDEN, goldK), ROCKY, rockyK);
  }
  col = mix(col, track, g.trail);
  g.col = col;
  // (the dots under what was painted over them since)
  g.dots *= (1.0 - 0.2 * g.forest) * (1.0 - g.rock) * (1.0 - g.snow) * (1.0 - g.bed) * (1.0 - g.trail);
  return g;
}


// WILDFLOWERS (mud.bin G): a drift's colour — one kind per patch (a slow noise picks it), a few of the next kind mixed
// in (pick: a per-plant random). White daisies, buttercups, lilac lupines, pink campion, poppies, cornflowers; linear
// albedo near the straw's brightness (they read as colour, not as glare).
vec3 flowerColor(vec2 xz, float pick) {
  float k = fract(PAINT_TEX(xz * (1.0 / 47.0) + vec2(0.29, 0.83)).b * 0.85 + pick * 0.3);
  // (soft, not candy: daisy white and buttercup the commonest, then lilac, campion pink, a few poppies, cornflowers)
  return k < 0.27 ? vec3(0.8, 0.79, 0.72) : k < 0.52 ? vec3(0.85, 0.64, 0.12) : k < 0.71 ? vec3(0.47, 0.32, 0.72)
       : k < 0.83 ? vec3(0.84, 0.43, 0.55) : k < 0.91 ? vec3(0.74, 0.16, 0.08) : vec3(0.3, 0.42, 0.8);
}

// A per-FACET random (0..1): the same over one flat triangle (its normal), different on the next — low-poly tone.
float facetRand(vec3 n) { return fract(sin(dot(floor(n * 400.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
`
