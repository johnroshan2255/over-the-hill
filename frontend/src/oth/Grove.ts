/**
 * THE WORLD TREE'S GROVE AT NIGHT (2026-12-10 — the user: "give a different vibe there: fireflies at night … some
 * water and all, make it amazing"). Under the great tree, from dusk to dawn (the lamps' hours — Atmosphere `uLamps`):
 *
 *   FIREFLIES   hundreds over the glade between its roots, thickest over the water (the Root Spring and the six root
 *               pools — mapPrep.grovePools), drifting and blinking each to its own rhythm (Props.ts' fly, wider);
 *   SPRITES     blue-green ones low over each pool;
 *   MOTES       slow gold sparks rising round the trunk in a long spiral, from the roots up into the crown;
 *   THE POOLS   each one's water LIT from within — a soft blue-green shimmer lying on it (the paint noise drifting
 *               two ways). (A halo in the air over each was tried: a soft additive disc that big shows its rim.)
 *
 * Painted light, no real lights: ONE additive draw of camera-facing quads (moved in the vertex shader — nothing a
 * frame on the CPU) and one of flat discs on the pools; neither drawn by day or from farther than the tree's own
 * reach (Wonders.cull) — by day and anywhere else they cost nothing. ?grove=0: none of it (nor the pools, nor the
 * place's music); ?groveflies=0: these alone.
 */
import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import type { MapData, OutPlace } from './MapData'
import { BILLBOARD, glowMaterial, quads } from './Props'
import type { Tier } from './quality'
import { gameParams } from '../settings'

const FLY_GLSL = /* glsl */ `
in vec4 aFly;     // its home (x, y, z), its own number
in vec4 aKind;    // how far it wanders, how high, what it is (0 a firefly, 1 a mote, 2 a pool's sprite), a mote's climb
${BILLBOARD}
void main() {
  float s = aFly.w, kind = aKind.z;
  vec3 c = aFly.xyz;
  float glow, size;
  if (kind > 0.5 && kind < 1.5) {
    // a MOTE: up round the trunk in a slow spiral, in and out a little, gone at the top
    float life = fract(uTime * (0.014 + 0.01 * fract(s * 5.3)) + fract(s * 9.7));
    float ang = s * 40.0 + life * (2.2 + 2.4 * fract(s * 3.3)), rad = aKind.x * (0.8 + 0.2 * sin(life * 9.0 + s * 5.0));
    c += vec3(cos(ang) * rad, life * aKind.w, sin(ang) * rad);
    glow = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.7, 1.0, life)) * (0.55 + 0.45 * sin(uTime * 1.7 + s * 30.0)) * 1.5;
    size = 0.26;
  } else {
    // a FIREFLY (a sprite the same, lower and closer in): wandering round its home, blinking
    float t = uTime * (0.2 + 0.18 * fract(s * 7.13));
    c += vec3(sin(t + s * 12.9) + 0.26 * sin(t * 2.3 + s * 3.1), 0.0, cos(t * 0.8 + s * 7.7) + 0.26 * sin(t * 1.9 + s * 1.7)) * aKind.x;
    c.y += aKind.y * (0.55 + 0.33 * sin(t * 0.9 + s * 5.7) + 0.12 * sin(t * 2.9 + s));
    float ph = fract(uTime * (0.16 + 0.16 * fract(s * 3.71)) + fract(s * 9.17));
    glow = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.3, 0.55, ph)) * 1.8;
    size = 0.17;
  }
  float d = length(c - uCamPos);
  vA = glow * uLamps * (1.0 - smoothstep(280.0, 420.0, d)) * smoothstep(0.8, 2.6, d);
  vTint = kind < 0.5 ? vec3(0.72, 1.0, 0.32) : kind < 1.5 ? vec3(1.0, 0.8, 0.36) : vec3(0.36, 1.0, 0.82);
  place(c, size + 0.0055 * d, 0.0);
}`

/** A pool's light: a disc lying on its water, brightest in its middle, its shimmer the paint noise drifting two ways. */
const POOL_VERT = /* glsl */ `
${ATMOS_GLSL}
in vec4 aPool;    // x, its water's level, z, its reach
out vec2 vQ;
out vec3 vWorld;
out float vA;
void main() {
  vQ = position.xy * 2.0;
  vWorld = vec3(aPool.x + position.x * 2.0 * aPool.w, aPool.y + 0.05, aPool.z + position.y * 2.0 * aPool.w);
  vA = uLamps * (1.0 - fogAmount(vWorld)) * (1.0 - smoothstep(500.0, 700.0, length(vWorld - uCamPos)));
  gl_Position = vA < 0.004 ? vec4(0.0, 0.0, -2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`
const POOL_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec2 vQ;
in vec3 vWorld;
in float vA;
void main() {
  float r = length(vQ);
  float a = (1.0 - smoothstep(0.25, 1.0, r)) * vA;
  if (a < 0.003) discard;
  float n = texture(uNoise, vWorld.xz * 0.045 + uTime * vec2(0.011, 0.007)).r * texture(uNoise, vWorld.xz * 0.07 - uTime * vec2(0.009, 0.013)).g;
  gl_FragColor = vec4(vec3(0.16, 0.85, 0.72) * a * (0.1 + 1.5 * n), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export interface Grove { flies: GFX.Mesh; pools: GFX.Mesh | null; c: GFX.Vector3; r: number }

/** The grove's lights round the World Tree `p` (K: its size over a 150 m tree's); null with ?grove=0 / ?groveflies=0. */
export function buildGrove(map: MapData, atmos: Atmosphere, tier: Tier, p: OutPlace, K: number): Grove | null {
  const q = gameParams()
  if (q.get('grove') === '0' || q.get('groveflies') === '0') return null
  const n = tier.name === 'low' ? 260 : tier.name === 'medium' ? 480 : 760
  let s = 0xf12ef1e5
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const waters = (map.meta.outland?.lakes ?? []).filter((L) => L.x1 === undefined && Math.hypot(L.x - p.x, L.z - p.z) < 100 * K)
  const fly: number[] = [], kind: number[] = [], pool: number[] = []
  const y0 = map.height(p.x, p.z)
  const nMote = Math.round(n * 0.14), nWater = waters.length ? Math.round(n * 0.42) : 0
  // over the water: the fireflies thick there, one in three a blue-green sprite low over it
  for (let k = 0; k < nWater; k++) {
    const L = waters[k % waters.length], a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * (L.r + 9), x = L.x + Math.cos(a) * d, z = L.z + Math.sin(a) * d
    const sprite = rnd() < 0.34
    fly.push(x, Math.max(L.level, map.height(x, z)) + 0.25, z, rnd() * 97)
    kind.push(sprite ? 2.2 : 3.6 + 2 * rnd(), sprite ? 1.1 : 1.6 + 2.6 * rnd(), sprite ? 2 : 0, 0)
  }
  // over the glade: between the roots, out to the ring road
  for (let k = 0; k < n - nWater - nMote; k++) {
    const a = rnd() * Math.PI * 2, d = (16 + Math.sqrt(rnd()) * 66) * K, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d
    fly.push(x, map.height(x, z) + 0.3, z, rnd() * 97)
    kind.push(4 + 3 * rnd(), 1.4 + 5 * rnd() * rnd(), 0, 0)
  }
  // the motes: round the trunk, up into the crown
  for (let k = 0; k < nMote; k++) { fly.push(p.x, y0, p.z, rnd() * 97); kind.push((13 + 17 * rnd()) * K, 0, 1, (40 + 45 * rnd()) * K) }
  // each pool's light on its water
  for (const L of waters) pool.push(L.x, L.level, L.z, L.r * 0.92)
  const attr = new GFX.InstancedBufferAttribute(new Float32Array(fly), 4)
  const flies = quads(attr, 'aFly', glowMaterial(atmos, FLY_GLSL))
  ;(flies.geometry as GFX.InstancedBufferGeometry).setAttribute('aKind', new GFX.InstancedBufferAttribute(new Float32Array(kind), 4))
  let pools: GFX.Mesh | null = null
  if (pool.length) {
    pools = quads(new GFX.InstancedBufferAttribute(new Float32Array(pool), 4), 'aPool', new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3, uniforms: { ...atmos.uniforms }, transparent: true, depthWrite: false, blending: GFX.AdditiveBlending, side: GFX.DoubleSide,
      vertexShader: POOL_VERT, fragmentShader: POOL_FRAG,
    }))
    pools.renderOrder = 21   // (over the water's sheet — Wonders.addLakes: 20)
  }
  return { flies, pools, c: new GFX.Vector3(p.x, y0 + 40 * K, p.z), r: 300 * K + 400 }
}
