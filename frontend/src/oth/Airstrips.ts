import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import { type CullPart, cullHidden } from './Bridges'
import type { Horizon } from './Horizon'
import type { Landmark, MapData } from './MapData'
import { HEIGHT_GLSL, type Terrain } from './Terrain'
import { SHADOW_GLSL } from './TerrainShadow'
import DEFS from './airstrips.json'

/**
 * THE AIRSTRIPS (docs/AIRSTRIPS.md — 2026-12-02, the user: "a smooth place where you can land a plane properly and take
 * off properly … far away, random places in our huge map … all different looking"): four bush strips in the outland's
 * far corners, their ground planed flat in far.bin (scripts/oth/airstrips.mjs) and kept from the load's own shaping
 * (mapPrep.ts stripKeep). Here: each a PLACE on the map (kind 'airstrip' — what stands at it: AirstripKit.ts), its ground
 * and approaches cleared (World.build's keep), and its SURFACE — a mesh on its plane in its look's own shader: mown grass
 * in the mower's bands, gravel, packed earth with the wheels' tracks, pale dust; soft at its edges into the ground.
 */
export type StripLook = 'meadow' | 'gravel' | 'earth' | 'rim'
export interface Strip { id: number; name: string; look: StripLook; x: number; z: number; heading: number; length: number; width: number; side?: number }
export const STRIPS = DEFS.strips as Strip[]
/** The strip's usable surface, half its width (m): its markers stand at its edge, its yard is measured from it. */
export const STRIP_HW = 12
/** … and how far its surface can reach, fading out (m from its middle): whole to STRIP_HW, then its edge wanders 0–6 m
 *  further out (never in) and fades over 10 m in a ragged band of islands, the ground and its grass coming through them
 *  (2026-12-02, the user: "the sides look like they suddenly came — I want a proper transition, not a sudden colour
 *  change"). The graded core reaches past it (±36 m: every triangle under it flat — airstrips.mjs). */
export const FADE_HW = 28
/** HOW MUCH OF A STRIP covers a point — the surface's opacity (Airstrips' shader) and where the grass comes back
 *  (Grass.ts — the same noise, the same edge): uv in the strip's metres (along, across), halfL its half length. Needs
 *  uNoise. e: 0 at the usable edge … 1 at the fade's outer edge (ragged); cover 1 … 0 in islands, none past it. */
export const STRIP_COVER_GLSL = /* glsl */ `
float stripE(vec2 uv, float halfL) {
  // (its line wanders OUT 0–6 m — over ~60 m and over ~6 —, never into the usable width: never a ruled edge)
  vec4 big = textureLod(uNoise, uv / 61.0 + 0.31, 0.0), mid = textureLod(uNoise, uv / 6.3 + 0.17, 0.0);
  float wander = clamp((big.g - 0.5) * 8.0 + (mid.r - 0.5) * 3.0 + 3.0, 0.0, 6.0);
  float ev = (abs(uv.y) - ${STRIP_HW.toFixed(1)} - wander) / 10.0;
  float eu = (abs(uv.x) - halfL - wander * 0.66) / 9.0; // (its ends fray over 9 m past them)
  return max(ev, eu);
}
float stripCover(vec2 uv, float halfL) {
  float e = stripE(uv, halfL);
  if (e <= -0.3) return 1.0;
  float p = textureLod(uNoise, uv / 2.9 + 0.63, 0.0).g * 0.6 + textureLod(uNoise, uv / 1.1 + 0.29, 0.0).b * 0.4;
  return clamp((p * 0.9 + 0.25 - e) * 3.5, 0.0, 1.0) * (1.0 - smoothstep(0.82, 1.0, e));
}
`
/** The looks as the grass reads them (Grass.setStrips): 1 mown (short), 2 bare (none). */
export const LOOK_GRASS: Record<StripLook, number> = { meadow: 1, gravel: 2, earth: 2, rim: 2 }

/** A strip's frame: u along it (heading), v across (u turned −90° — the landmark's local +x). */
export function stripFrame(s: Strip): { ux: number; uz: number; vx: number; vz: number; at: (u: number, v: number) => [number, number] } {
  const a = (s.heading * Math.PI) / 180, ux = Math.sin(a), uz = Math.cos(a), vx = uz, vz = -ux
  return { ux, uz, vx, vz, at: (u, v) => [s.x + ux * u + vx * v, s.z + uz * u + vz * v] }
}

/** The strips as PLACES (the map's ✈, found when you drive onto one, the GPS): their local +z along the strip. */
export function airstripPlaces(map: MapData): Landmark[] {
  return STRIPS.map((s) => ({ id: s.id, kind: 'airstrip' as const, name: s.name, x: s.x, z: s.z, y: map.height(s.x, s.z), rot: (s.heading * Math.PI) / 180, r: 60 }))
}

/** Is a strip's end open — the land under a 1:12 climb for 800 m past it? (sg −1 / +1: which end) */
export function endClear(map: MapData, s: Strip, sg: number): boolean {
  const f = stripFrame(s), [ex, ez] = f.at(sg * s.length / 2, 0), eh = map.height(ex, ez)
  for (let d = 25; d <= 800; d += 25) if (map.height(ex + f.ux * sg * d, ez + f.uz * sg * d) > eh + d / 12 + 4) return false
  return true
}

/** THE YARD (AirstripKit's buildings): by the blocked end of a one-way strip (you land toward it and park there), else a
 *  third of the way along; on the side whose ground lies nearest the strip's level there. z: along the strip (its
 *  middle 0), side ±1 (the landmark's local x), x: its middle's local x. */
const YARDS = new WeakMap<MapData, Map<number, { z: number; side: number; x: number }>>()
export function stripYard(map: MapData, s: Strip): { z: number; side: number; x: number } {
  let m = YARDS.get(map)
  if (!m) YARDS.set(map, (m = new Map()))
  let y = m.get(s.id)
  if (!y) m.set(s.id, (y = yardOf(map, s)))
  return y
}
/** The YARD's middle in the world (x, z) — where its hangar, its fuel and its windsock stand (AirstripKit): a plane
 *  stopped within YARD_R of it is refuelled and can be repaired (Plane.ts). */
export function yardAt(map: MapData, s: Strip): [number, number] {
  const y = stripYard(map, s)
  return stripFrame(s).at(y.z, y.x)
}
export const YARD_R = 45
/** Which way a strip is landed (+1 along its heading, −1 against it — or 0: either): toward a blocked end (AIRSTRIPS.md:
 *  a one-way strip is flown in over its open end and out the same way). */
export function landWay(map: MapData, s: Strip): number {
  let m = WAYS.get(map)
  if (!m) WAYS.set(map, (m = new Map()))
  let w = m.get(s.id)
  if (w === undefined) {
    const cm = endClear(map, s, -1), cp = endClear(map, s, 1)
    m.set(s.id, (w = cm && !cp ? 1 : !cm && cp ? -1 : 0))
  }
  return w
}
/** (each strip's way in, worked out once — the landing guide asks every frame) */
const WAYS = new WeakMap<MapData, Map<number, number>>()
/** Where a landing that way (sg +1: flown along the heading, −1: against it) touches down: 60 m in from its end. */
export function touchdownOf(s: Strip, sg: number): [number, number] { return stripFrame(s).at(sg * (-s.length / 2 + TD_IN), 0) }
export const TD_IN = 60
/** THE GLIDE SLOPE landed that way (degrees): 3.5° — or steeper, as a bush pilot comes in over the hills, so the path
 *  clears the land under its 2 km final by 20 m (less near the threshold: 0 there, the full 20 by 400 m out); null where
 *  that would take more than 9° (that way isn't flown in — a one-way strip's blocked end: 14–24°; the open ways of the
 *  three hemmed-in strips 6.5–6.7°, Skyfall Rim's 5–6°, 2026-12-02). The landing guide (Plane.ts) and its PULL UP fly
 *  by it. Worked out once. */
export function glideSlope(map: MapData, s: Strip, sg: number): number | null {
  let m = SLOPES.get(map)
  if (!m) SLOPES.set(map, (m = new Map()))
  const k = s.id * 2 + (sg > 0 ? 1 : 0)
  let a = m.get(k)
  if (a === undefined) {
    const f = stripFrame(s), [tx, tz] = touchdownOf(s, sg), th = map.height(tx, tz)
    let t = Math.tan((GLIDE_MIN * Math.PI) / 180)
    for (let d = 25; d <= 2000; d += 10) t = Math.max(t, (map.height(tx - f.ux * sg * d, tz - f.uz * sg * d) + 20 * Math.min(1, d / 400) - th) / d)
    const deg = (Math.atan(t) * 180) / Math.PI
    m.set(k, (a = deg <= GLIDE_MAX ? deg : null))
  }
  return a
}
export const GLIDE_MIN = 3.5, GLIDE_MAX = 9
const SLOPES = new WeakMap<MapData, Map<number, number | null>>()
function yardOf(map: MapData, s: Strip): { z: number; side: number; x: number } {
  const cm = endClear(map, s, -1), cp = endClear(map, s, 1), L = s.length, hw = STRIP_HW
  const z = cm && !cp ? L / 2 - 110 : !cm && cp ? -L / 2 + 110 : -L / 6
  const f = stripFrame(s), h = (v: number) => map.height(...f.at(z, v))
  const side = Math.abs(h(hw + 16) - h(0)) <= Math.abs(h(-hw - 16) - h(0)) ? 1 : -1
  return { z, side, x: side * (hw + 16) }
}

/** On an airstrip — its graded ground and 20 m past its ends — or in its yard, r m round (x, z)? (Wardens.ts takes its
 *  walls and ruins' pieces off them: a dry wall stood across Cutbank Strip, 2026-12-02.) */
export function onAirstrip(map: MapData, x: number, z: number, r: number): boolean {
  for (const s of STRIPS) {
    const f = stripFrame(s), dx = x - s.x, dz = z - s.z
    if (dx * dx + dz * dz > (s.length / 2 + 80 + r) ** 2) continue
    const u = dx * f.ux + dz * f.uz, v = dx * f.vx + dz * f.vz
    if (Math.abs(u) <= s.length / 2 + 20 + r && Math.abs(v) <= s.width / 2 + 6 + r) return true
    const y = stripYard(map, s), [yx, yz] = f.at(y.z, y.x + y.side * 4)
    if ((x - yx) ** 2 + (z - yz) ** 2 < (30 + r) ** 2) return true
  }
  return false
}

/** THE GROUND KEPT CLEAR (World.build — the places' keep: no tree, bush, stone or clutter): the strip and its sides, and
 *  past each end its run-out — 300 m widening where the end is open (the climb out, the way in), 100 m where it isn't. */
export function airstripKeep(map: MapData): [number, number, number][] {
  const out: [number, number, number][] = []
  for (const s of STRIPS) {
    const f = stripFrame(s), hw = s.width / 2
    for (let u = -s.length / 2; u <= s.length / 2 + 0.01; u += 12) out.push([...f.at(u, 0), hw + 12])
    // (its yard: the buildings, the drums, the pickup — 30 m round)
    { const y = stripYard(map, s); for (const dz of [-24, -8, 8, 24]) out.push([...f.at(y.z + dz, y.x + y.side * 4), 22]) }
    for (const sg of [-1, 1]) {
      const run = endClear(map, s, sg) ? 300 : 100
      for (let d = 12; d <= run; d += 12) out.push([...f.at(sg * (s.length / 2 + d), 0), hw + 12 + (d / 300) * 18])
    }
  }
  return out
}

export class Airstrips {
  readonly group = new GFX.Group()
  horizon: Horizon | null = null
  private parts: CullPart[] = []

  constructor(map: MapData, atmos: Atmosphere, terrain: Terrain) {
    const t = terrain.uniforms
    const uniforms = {
      ...atmos.uniforms,
      uHIn: t.uHIn, uHFar: t.uHFar, uInGrid: t.uInGrid, uFarGrid: t.uFarGrid, uInScale: t.uInScale, uFarScale: t.uFarScale, uBoxHalf: t.uBoxHalf,
      uShBox: t.uShBox, uShWorld: t.uShWorld, uShBoxGrid: t.uShBoxGrid, uShOn: t.uShOn, uTreeSh: t.uTreeSh, uTreeShGrid: t.uTreeShGrid, uTreeShOn: t.uTreeShOn,
    }
    // (a material each: its look, its length — four strips, four draws)
    const mat = (s: Strip) => new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms, defines: { [`LOOK_${s.look.toUpperCase()}`]: '', HALF_L: (s.length / 2).toFixed(1) }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false })
    for (const s of STRIPS) {
      // a grid on the strip's plane: 4 m along it, 2 m across — its corners' heights the ground's own (the plane), a few
      // cm over it; aUV = (u, v) in metres from its middle
      // (over the fade: ±FADE_HW across, 14 m past its ends)
      const f = stripFrame(s), L = s.length + 28, W = 2 * FADE_HW, du = 4, dv = 2
      const nu = Math.round(L / du) + 1, nv = Math.round(W / dv) + 1
      const pos = new Float32Array(nu * nv * 3), uv = new Float32Array(nu * nv * 2), idx: number[] = []
      const box = new GFX.Box3()
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const u = -L / 2 + i * du, v = -W / 2 + j * dv, [x, z] = f.at(u, v), k = i * nv + j
        pos[k * 3] = x; pos[k * 3 + 1] = map.drawnHeight(x, z) + 0.03; pos[k * 3 + 2] = z
        uv[k * 2] = u; uv[k * 2 + 1] = v
        box.expandByPoint(new GFX.Vector3(x, pos[k * 3 + 1], z))
      }
      // (wound to face UP: +v × … the other way faced down — culled from above, 2026-12-02)
      for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const a = i * nv + j; idx.push(a, a + nv, a + 1, a + 1, a + nv, a + nv + 1) }
      const geo = new GFX.BufferGeometry()
      geo.setAttribute('position', new GFX.BufferAttribute(pos, 3))
      geo.setAttribute('aUV', new GFX.BufferAttribute(uv, 2))
      geo.setIndex(idx)
      geo.computeBoundingSphere()
      const mesh = new GFX.Mesh(geo, mat(s))
      mesh.renderOrder = 11 // (after the ground — its last opaque thing — before the water)
      this.group.add(mesh)
      box.expandByScalar(2)
      this.parts.push({ obj: mesh, box })
    }
  }

  /** Skip the strips the hills hide (once a frame; the view culls the rest). */
  cull(): void { cullHidden(this.parts, this.horizon) }
}

const VERT = /* glsl */ `
uniform vec3 uCamPos;
in vec2 aUV;
out vec2 vUV;
out vec3 vWorld;
void main() {
  vUV = aUV;
  vWorld = position;
  // (drawn a little toward the eye, more the farther it is — ~1 m at 800 m: the ground under it lies exactly on its
  //  plane, and from afar the two fought — the ground's squares came through the gravel, 2026-12-02)
  vec3 toEye = uCamPos - position;
  vec3 p = position + normalize(toEye) * (0.03 + length(toEye) * 0.0012);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${HEIGHT_GLSL}
${SHADOW_GLSL}
${STRIP_COVER_GLSL}
in vec2 vUV;   // (u along the strip, v across it — metres from its middle)
in vec3 vWorld;
float n2(vec2 p) { return textureLod(uNoise, p, 0.0).r; }
void main() {
  float u = vUV.x, v = vUV.y, av = abs(v);
  vec2 xz = vWorld.xz;
  // the paint noise at a few scales, in the strip's own metres (never stretched: u and v are both metres)
  // (the fine reads turned off the strip's axis: square with it, the noise's own tiles lined up into a grid down it)
  vec2 uvR = mat2(0.8, -0.6, 0.6, 0.8) * vUV;
  vec4 big = texture(uNoise, uvR / 37.0 + 0.31), mid = texture(uNoise, uvR / 6.3 + 0.17), fine = texture(uNoise, uvR / 0.9 + 0.53);
  // THE EDGE (STRIP_COVER_GLSL): the surface thins out in islands over its last 7 m — the ground and its grass come
  // through — and wears as it thins: the look's verge colour, duller, a little darker (never a line of colour)
  float cover = stripCover(vUV, HALF_L), e = clamp(stripE(vUV, HALF_L), 0.0, 1.0);
  vec3 albedo; float rough = 0.95; float alphaK = 1.0;
#if defined(LOOK_MEADOW)
  // MOWN GRASS: the mower's bands down its length, light and dark (4 m each, its passes), the grass a fresh green over
  // the meadow's gold — short blades stand on it (Grass.setStrips)
  // (the bands soft — the light on the cut blades leaning two ways, not two paints: a pitch's stripes read as sport)
  float band = smoothstep(0.42, 0.58, abs(fract((v + 12.0) / 8.0) - 0.5) * 2.0);
  // (THE MEADOW'S OWN TONE — 2026-12-07, the user, from above at evening: "fix the ground colour, why does it have a
  //  different colour": the strip was 3× the meadow round it in linear light at every hour (groundtone.mjs — noon
  //  0.21 / 0.25 / 0.08 against 0.064 / 0.082 / 0.031), a pale rectangle with a ragged edge. Its greens now the
  //  meadow's, the bands ±5 %: mown, not painted)
  vec3 g0 = vec3(0.04, 0.071, 0.025), g1 = vec3(0.044, 0.079, 0.028);
  albedo = mix(g0, g1, band) * (0.88 + 0.2 * mid.g + 0.08 * (fine.r - 0.5));
  albedo = mix(albedo, vec3(0.084, 0.088, 0.036), smoothstep(0.62, 0.8, big.b) * 0.35); // (a drier patch)
  alphaK = 0.92;
#elif defined(LOOK_GRAVEL)
  // GRAVEL: grey stone chips, a few darker and lighter, the wheels' line down its middle a little cleaner and darker
  // (its grain fine — stones of a few cm, ~11 cm noise: up close a speckle, from afar its mip's even grey; the ~1 m
  //  blobs it had read as cobbles)
  // (… gone where a stone is under a pixel — the pixel's footprint: a grain finer than that shimmers in a crosshatch)
  float chipK = 1.0 - smoothstep(0.025, 0.08, length(fwidth(vUV)));
  float chip = chipK > 0.0 ? texture(uNoise, mat2(0.6, 0.8, -0.8, 0.6) * vUV / 0.11 + 0.71).r - 0.5 : 0.0;
  albedo = vec3(0.19, 0.185, 0.175) * (1.0 + 0.28 * chip * chipK + 0.1 * (fine.r - 0.5)) * (0.92 + 0.16 * mid.b);
  albedo = mix(albedo, vec3(0.15, 0.14, 0.13), (1.0 - smoothstep(1.5, 4.5, av)) * 0.35);
  albedo = mix(albedo, vec3(0.24, 0.21, 0.17), smoothstep(0.65, 0.8, big.r) * 0.3); // (dust blown over it)
  rough = 0.9;
#elif defined(LOOK_EARTH)
  // PACKED EARTH: red-brown, two worn wheel tracks down it (the main gear's, ±1.4 m) darker and smoother, the middle's
  // ridge lighter, cracks in the dry
  albedo = vec3(0.26, 0.16, 0.095) * (0.84 + 0.3 * mid.g + 0.12 * (fine.b - 0.5));
  float track = 1.0 - smoothstep(0.35, 0.9, abs(av - 1.4 + (mid.r - 0.5) * 0.25));
  albedo = mix(albedo, vec3(0.18, 0.11, 0.07), track * 0.55);
  albedo = mix(albedo, vec3(0.31, 0.21, 0.13), (1.0 - smoothstep(0.2, 0.8, av)) * 0.25);
  albedo *= 1.0 - 0.25 * smoothstep(0.78, 0.86, texture(uNoise, vUV / 2.6 + 0.4).b) * (1.0 - track); // (cracks)
  rough = 0.97;
#else
  // THE RIM's DUST: pale compacted ground, its tyre marks faint, small pebbles; the whitewashed stones line it
  // (AirstripKit)
  albedo = vec3(0.29, 0.26, 0.21) * (0.86 + 0.24 * mid.g + 0.12 * (fine.g - 0.5));
  albedo = mix(albedo, vec3(0.23, 0.21, 0.17), (1.0 - smoothstep(0.3, 1.0, abs(av - 1.4))) * 0.3);
  albedo = mix(albedo, vec3(0.2, 0.19, 0.18), smoothstep(0.72, 0.8, fine.b) * 0.5);
  rough = 0.96;
#endif
  // (worn toward its edge: the colour dulled toward a grey-brown earth, as a verge is — then the ground's own)
#ifdef LOOK_MEADOW
  vec3 verge = vec3(0.049, 0.066, 0.026) * (0.85 + 0.3 * mid.b); // (the meadow's: no worn rim between mown and uncut)
#else
  vec3 verge = vec3(0.17, 0.15, 0.11) * (0.85 + 0.3 * mid.b);
#endif
  albedo = mix(albedo, mix(albedo, verge, 0.6), smoothstep(0.0, 0.9, e));
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(uCamPos - vWorld);
  float sun = sunVisibility(xz);
  vec3 c = shade(albedo, N, V, rough, 0.03, 1.0, sun, 0.35) + headlight(albedo, N, vWorld);
  float alpha = cover * alphaK;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(applyAtmos(c, vWorld), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
