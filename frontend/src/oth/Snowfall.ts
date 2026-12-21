import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import type { Tier } from './quality'
import { urlParams } from '../devtools'

/**
 * THE SNOWLAND'S SNOWFALL (docs/PLAN_snowland.md §5 — 2026-12-21, the user: "when I go from a normal place to there I
 * will get some snow flakes like in real life … when you almost reach the snow place some snow fall will come"): flakes
 * in a 30 × 18 × 30 m box that follows the camera, as the rain's streaks (Rain.ts) — each wrapped round it in the vertex
 * shader, no CPU per flake — falling at ~1 m/s, swaying, drifting with the wind; small round balls, the start's patch's
 * look (the start's trial patch, 2026-12-21). ONE instanced draw; how many of them show is `uSnow` (Atmosphere.blendSnow: the camera's way into
 * the place × how hard it snows there): a few from ~700 m out, steady by ~200, all of them in a heavy spell. Lit by the
 * sky and the sun, warm in the headlights' beams at night. Nothing drawn where `uSnow` is 0 — the rest of the map.
 * LOW 600 … ULTRA 3 000 flakes. `?snowfall=0`: none drawn (the air as it is — its A/B).
 */
export class Snowfall {
  readonly mesh: GFX.Mesh
  /** the fall's drift so far (m): the wind's sideways (x, z) and the blizzard's extra fall (y, in seconds of a flake's own
   *  speed) — summed each frame, not velocity × the clock: a wind that changes (the blizzard easing in) would sweep every
   *  flake across the box */
  private readonly drift = { value: new GFX.Vector3() }

  constructor(private readonly atmos: Atmosphere, tier: Tier) {
    const n = SNOW_FLAKES[tier.name] ?? 1400
    const g = new GFX.InstancedBufferGeometry()
    g.setAttribute('position', new GFX.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const seed = new Float32Array(n * 4)
    let h = 0x51ed2701
    const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296
    // (w: the order the flakes come in as uSnow grows — spread evenly, so a light fall is thin everywhere, not in clumps)
    for (let i = 0; i < n; i++) { seed[i * 4] = rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd(); seed[i * 4 + 3] = (i + rnd()) / n }
    g.setAttribute('seed', new GFX.InstancedBufferAttribute(seed, 4))
    g.instanceCount = n
    const u = atmos.uniforms
    const mat = new GFX.ShaderMaterial({
      uniforms: { uCamPos: u.uCamPos, uTime: u.uTime, uSnow: u.uSnow, uSnowStorm: u.uSnowStorm, uDrift: this.drift, uAmbSky: u.uAmbSky, uSunColor: u.uSunColor, uHeadL: u.uHeadL, uHeadR: u.uHeadR, uHeadDir: u.uHeadDir },
      vertexShader: /* glsl */ `
        attribute vec4 seed;
        uniform vec3 uCamPos;
        uniform float uTime;
        uniform float uSnow;
        uniform float uSnowStorm;
        uniform vec3 uDrift;
        varying vec2 vQ;
        varying float vA;
        varying vec3 vWorld;
        const vec3 BOX = vec3(30.0, 18.0, 30.0);
        void main() {
          // (the flakes past how hard it snows here: none — the quad collapsed, nothing drawn)
          if (seed.w > uSnow) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
          float a = seed.x * 6.2832, b = seed.z * 6.2832;
          float speed = 0.75 + fract(seed.x * 7.13 + seed.z * 3.7) * 0.6;
          // (the wind's drift and, in a BLIZZARD, its sideways drive at ~9 m/s and the faster fall — uDrift, summed on the CPU)
          vec3 p = seed.xyz * BOX + vec3(uDrift.x, -speed * (uTime + uDrift.y), uDrift.z);
          // (swaying as it falls — each its own beat)
          float t = uTime * (0.6 + seed.y * 0.5) + a;
          p += vec3(sin(t) * 0.35, 0.0, cos(t * 0.8 + b) * 0.35) * (1.0 - 0.6 * uSnowStorm);
          p = mod(p - uCamPos + BOX * 0.5, BOX) - BOX * 0.5 + uCamPos;
          vWorld = p;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          // (2.5–5 cm round — small balls, a falling clump's size: at 1.5–3.5 cm a fall of thousands hardly showed, white on
          //  the white snow — and never under ~1.5 px far off)
          float size = max(0.025 + fract(seed.y * 5.31) * 0.025, d * 0.0018);
          mv.xy += position.xy * size;
          gl_Position = projectionMatrix * mv;
          vQ = position.xy;
          // (none nearer than ~2 m — near the lens a 5 cm ball was a blurred coin over the car; out to the box's sides and
          //  its top and bottom, so it never shows as a hard edge)
          vA = smoothstep(1.3, 2.6, d) * (1.0 - smoothstep(10.0, 14.5, length(p.xz - uCamPos.xz)));
          vA *= 1.0 - smoothstep(0.3, 0.48, abs(p.y - uCamPos.y) / BOX.y);
          // (the last flakes of a thinning fall fade, not blink out)
          vA *= smoothstep(0.0, 0.08, uSnow - seed.w);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uAmbSky;
        uniform vec3 uSunColor;
        uniform vec4 uHeadL;
        uniform vec3 uHeadR;
        uniform vec3 uHeadDir;
        varying vec2 vQ;
        varying float vA;
        varying vec3 vWorld;
        void main() {
          // a little ball: round, a hint of its shade toward the lower edge (lit from above), a soft rim
          float r = length(vQ);
          float k = 1.0 - smoothstep(0.65, 1.0, r);
          float lit = 1.0 - 0.25 * smoothstep(-0.2, 0.9, -vQ.y) * r;
          float alpha = k * vA * 0.9;
          if (alpha < 0.01) discard;
          vec3 c = vec3(0.86, 0.89, 0.94) * (uAmbSky * 1.4 + uSunColor * 0.5) * lit;
          // (in the headlights' beams at night: lit warm — the flakes caught in them, as a real snowy night's drive)
          if (uHeadL.w > 0.5) {
            vec3 v = vWorld - (uHeadL.xyz + uHeadR) * 0.5;
            float ax = dot(v, uHeadDir);
            float rr = length(v - ax * uHeadDir) / max(ax, 0.5);
            c += vec3(1.0, 0.9, 0.7) * 0.8 * step(0.0, ax) * (1.0 - smoothstep(0.25, 0.45, rr)) * (1.0 - smoothstep(8.0, 22.0, ax));
          }
          // (mostly ADDED light, little of what's behind hidden: at night a flake lit only by the dim sky showed as a dark
          //  dot on the moonlit snow and the stars' sky — now it is seen where light finds it, in the beams)
          gl_FragColor = vec4(c * alpha, alpha * 0.3);
        }`,
      transparent: true,
      depthWrite: false,
      side: GFX.DoubleSide,
      blending: GFX.CustomBlending,
      blendSrc: GFX.OneFactor,
      blendDst: GFX.OneMinusSrcAlphaFactor,
      // (the sky mark for the god rays — alpha — left as it was: as the rain)
      blendSrcAlpha: GFX.ZeroFactor,
      blendDstAlpha: GFX.OneFactor,
    })
    this.mesh = new GFX.Mesh(g, mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 50
    this.mesh.visible = false
  }

  update(dt: number): void {
    const u = this.atmos.uniforms, st = u.uSnowStorm.value, w = u.uWind.value, k = 0.35 + 3.5 * st, d = this.drift.value
    // (wrapped well inside a float's precision: the box repeats every 30 m sideways)
    d.set((d.x + w.x * k * dt) % 3000, d.y + 0.8 * st * dt, (d.z + w.y * k * dt) % 3000)
    this.mesh.visible = SNOWFALL_ON && u.uSnow.value > 0.004
  }
}

const SNOWFALL_ON = typeof location === 'undefined' || urlParams().get('snowfall') !== '0'
/** flakes by the quality tier (all of them in a heavy fall in the core) */
const SNOW_FLAKES: Record<string, number> = { low: 600, medium: 1400, high: 2200, ultra: 3000 }
