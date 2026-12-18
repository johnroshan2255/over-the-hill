import { urlParams } from '../devtools'
import * as GFX from './gfx'
import { type Atmosphere, LOOK } from './Atmosphere'
import type { MapData } from './MapData'
import { SHADOW_GLSL, type TerrainShadow } from './TerrainShadow'

/**
 * THE GLOW WITHOUT A POST PASS (2026-10-27, the user: "remove the post-processing, even on the laptop — but give the
 * exact look of ULTRA, the god rays and all, cheaper"; ~400 fps on the laptop so a small phone holds 60+): the scene
 * draws straight to the canvas (its own MSAA: on a phone's tile GPU resolved on-chip), and what the bloom and the god
 * rays gave is painted in the same pass, forward, from a few sprites —
 *   SUN GLARE   one camera-facing sprite on the sun: the bloom's wide warm spill over whatever stands in front of it
 *               (a ridge, a crown) and a SUNBURST of soft streaks — fading as the sun drops behind the terrain's
 *               horizon (a 32-step march over the height grid along the sun's bearing, on the CPU) or the clouds;
 *   LIGHT SHAFTS soft beams of light standing in the air among the trees round the camera, along the sun's rays, when
 *               the sun is low and in front of you (OTH's golden-hour forests) — 28 instanced cards, re-placed as the
 *               camera moves 12 m;
 *   VIGNETTE    a CSS gradient over the canvas, darkening the corners (the page's compositor blends it: no GL cost);
 * plus, in the sky / haze shaders (Atmosphere `uGlow`), the wider halo round the sun's disc and the warmer haze toward
 * it. Everything is additive or multiplied over the frame — no render target, no blit. ≈ 0.05 ms CPU, the GPU a few
 * soft quads.
 */
// (2026-12-17 — the user: "we need our old god rays": 28 → 40 beams, ~2.6× as bright, longer and wider — they had faded
//  to nothing under the new light; still one instanced draw of 40 additive quads)
const SHAFTS = 40
// (2026-12-18 — the user, on the open gold hills by Fork Lookout: "too heavy … actually it's not god rays": the beams
//  at ~40 % (their colour × 0.085, was 0.21), and out in the open — no trees for the light to come through — about a
//  third as many (the woods' mask < 0.25: 8 % of the 120 tries kept, ~10 beams — was 25 %, ~30 of the 40).
//  `?shafts=old` as they were, `?shafts=0` none)
// THE SETTING (2026-12-18 — the user: "not even real god rays … do all here based on a setting, and make sure it does not
//  cost more"; SETTINGS › GRAPHICS › God rays, settings.ts `godRays`):
//   REAL  a beam only where the sun's light really breaks through — the shade the game already has (TerrainShadow: the
//         hills' at 4 m, the forests' at 2 m) read on the CPU to place it (lit ground beside shaded ground: a gap in the
//         crowns, a ridge's shadow edge), and in its vertex shader, column by column across it, so its streaks are the
//         gaps themselves; nothing in an open field lit all over, nothing in a wood shaded all over. Same one instanced
//         draw, fewer beams drawn.
//   SOFT  the beams among the trees as before (dimmed above).
//   OFF   none; the sun's glare stays in every mode.
//  `?shafts=real|soft|0|old` forces one (old: SOFT at its old strength and count).
const SHAFT_Q = urlParams().get('shafts'), SHAFT_OLD = SHAFT_Q === 'old'
const SHAFT_K = SHAFT_OLD ? 0.21 : 0.085, OPEN_KEEP = SHAFT_OLD ? 0.25 : 0.08
const REAL_K = 0.11
export type GodRays = 'real' | 'soft' | 'off'
let MODE: GodRays = SHAFT_Q === '0' ? 'off' : SHAFT_Q === 'soft' || SHAFT_OLD ? 'soft' : 'real'
/** SETTINGS › GRAPHICS › God rays (main.ts — at the start and live); a `?shafts=` in the address wins. */
export function setGodRays(m: GodRays): void { if (SHAFT_Q === null) MODE = m }
const frac = (v: number) => v - Math.floor(v)
/** The across-columns of a beam card (REAL reads the shade at each). */
const COLS = 8

/** The page's vignette, shared by the worlds alive (counted). */
let vignette: HTMLDivElement | null = null
let vignettes = 0

export class Glow {
  readonly group = new GFX.Group()
  private readonly glare: GFX.Mesh
  private readonly glareMat: GFX.ShaderMaterial
  private readonly shafts: GFX.Mesh
  private readonly shaftAttr: GFX.InstancedBufferAttribute
  private readonly shaftMat: GFX.ShaderMaterial
  private readonly vignette: GFX.Mesh
  private readonly lastPlace = new GFX.Vector3(1e9, 0, 0)
  private vis = 1
  private placedMode: GodRays | null = null
  private readonly placedSun = new GFX.Vector3()
  private near = 1
  private readonly v = new GFX.Vector3()
  private readonly dir = new GFX.Vector3()

  /** The vignette's page overlay (dispose). */
  private overlay: HTMLDivElement | null = null

  /** Off the page (another world: World.dispose — the geometry and materials go with the world's group). */
  dispose(): void { if (this.overlay && --vignettes === 0) this.overlay.remove() }

  /** beams: the light shafts drawn (ULTRA 40; HIGH 32, MEDIUM / LOW / a phone 20 — World.ts) */
  constructor(private readonly map: MapData, private readonly atmos: Atmosphere, private readonly beams = SHAFTS, private readonly shadow: TerrainShadow | null = null, farGrid: GFX.Vector4 | null = null) {
    const u = atmos.uniforms
    // THE SUN GLARE
    this.glareMat = new GFX.ShaderMaterial({
      uniforms: { uColor: { value: new GFX.Color() }, uK: { value: 0 }, uSkirt: { value: 0 }, uTime: u.uTime, uRays: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uK;
        uniform float uSkirt;
        uniform float uTime;
        uniform float uRays;
        varying vec2 vUv;
        float n1(float x) { float i = floor(x), f = fract(x); float a = fract(sin(i * 91.7) * 43758.5), b = fract(sin((i + 1.0) * 91.7) * 43758.5); return mix(a, b, f * f * (3.0 - 2.0 * f)); }
        void main() {
          float r = length(vUv);
          if (r > 1.0) discard;
          // the bloom's spill: a hot core (the sun seen), a wide soft skirt (also while it's just behind a ridge: the
          // bright sky round it still glows over the silhouettes)
          float core = exp(-r * 9.0) * 0.9 * uK;
          float skirt = (exp(-r * 2.4) * 0.55 + (1.0 - r) * (1.0 - r) * 0.14) * uSkirt;
          // the god rays' hint: faint soft streaks round it, slowly turning, near the core
          float a = atan(vUv.y, vUv.x) * 6.0 / 3.14159;
          float st = n1(a * 4.0 + uTime * 0.03) * 0.6 + n1(a * 9.0 - uTime * 0.05) * 0.4;
          float rays = smoothstep(0.5, 0.95, st) * pow(1.0 - r, 3.0) * 0.16 * uRays * uK;
          // (eased to nothing at the rim: no ring on a dark slope)
          gl_FragColor = vec4(uColor * (core + skirt + rays) * (1.0 - smoothstep(0.6, 1.0, r)), 1.0);
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: GFX.AdditiveBlending,
      toneMapped: false,
    })
    this.glare = new GFX.Mesh(new GFX.PlaneGeometry(2, 2), this.glareMat)
    this.glare.frustumCulled = false
    this.glare.renderOrder = 900
    // THE LIGHT SHAFTS: a unit card (x across −1 … 1, y along 0 … 1) in COLS columns, instanced: centre xyz + seed
    const g = new GFX.InstancedBufferGeometry(), pos: number[] = [], idx: number[] = []
    for (let i = 0; i <= COLS; i++) { const x = -1 + (2 * i) / COLS; pos.push(x, 0, 0, x, 1, 0) }
    for (let i = 0; i < COLS; i++) { const a = i * 2; idx.push(a, a + 2, a + 3, a, a + 3, a + 1) }
    g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    this.shaftAttr = new GFX.InstancedBufferAttribute(new Float32Array(SHAFTS * 4), 4).setUsage(GFX.DynamicDrawUsage)
    g.setAttribute('aC', this.shaftAttr)
    g.instanceCount = this.beams
    this.shaftMat = new GFX.ShaderMaterial({
      uniforms: {
        uSunDir: u.uSunDir, uCamPos: u.uCamPos, uColor: { value: new GFX.Color() }, uK: { value: 0 }, uTime: u.uTime, uReal: { value: 0 },
        ...(shadow ? shadow.uniforms : { uShBox: { value: null }, uShWorld: { value: null }, uShBoxGrid: { value: new GFX.Vector4() }, uShOn: { value: 0 }, uTreeSh: { value: null }, uTreeShGrid: { value: new GFX.Vector4() }, uTreeShOn: { value: 0 } }),
        uFarGrid: { value: farGrid ?? new GFX.Vector4(2, 1, 0, 0) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aC;
        uniform vec3 uSunDir;
        uniform vec3 uCamPos;
        uniform float uTime;
        uniform float uReal;
        uniform vec4 uFarGrid;
        ${SHADOW_GLSL}
        varying vec2 vUv;
        varying float vA;
        varying float vS;
        varying float vLit;
        void main() {
          vS = aC.w;
          // the beam runs down along the sunlight from 22 m up; it turns about that axis to face the camera
          vec3 ax = -uSunDir;
          // (REAL: thinner — a shaft through a gap in the crowns, not a slab)
          float L = 34.0 + aC.w * 18.0, w = uReal > 0.5 ? 0.9 + aC.w * 1.4 : 1.6 + aC.w * 2.8;
          vec3 top = aC.xyz - ax * L * 0.55;
          vec3 mid = top + ax * L * 0.5;
          vec3 side = normalize(cross(ax, normalize(uCamPos - mid))) * w;
          vec3 p = top + ax * L * position.y + side * position.x;
          vUv = vec2(position.x, position.y);
          // (REAL: the light at the foot of this column of the beam — the ground it falls on, lit or in shade)
          vLit = 1.0;
          if (uReal > 0.5) vLit = sunVisibility(aC.xz + side.xz * position.x);
          float d = length(mid - uCamPos);
          // (gone near the lens and far off; a slow breathing per beam)
          vA = smoothstep(4.0, 12.0, d) * (1.0 - smoothstep(70.0, 100.0, d)) * (0.65 + 0.35 * sin(uTime * 0.35 + aC.w * 40.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uK;
        uniform float uReal;
        varying vec2 vUv;
        varying float vA;
        varying float vS;
        varying float vLit;
        void main() {
          float across = 1.0 - smoothstep(0.0, 1.0, abs(vUv.x));
          // RAYS, not a haze: SOFT a few thin streaks across the beam, each beam its own; REAL the light the ground under
          // each column gets — the gaps themselves
          if (uReal > 0.5) across *= vLit * vLit;
          else across *= 0.5 + 0.9 * pow(0.5 + 0.5 * sin(vUv.x * 6.0 + vS * 40.0 + vUv.y * 1.5), 2.0);
          float along = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
          gl_FragColor = vec4(uColor * across * across * along * vA * uK, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: GFX.AdditiveBlending,
      side: GFX.DoubleSide,
      toneMapped: false,
    })
    this.shafts = new GFX.Mesh(g, this.shaftMat)
    this.shafts.frustumCulled = false
    this.shafts.renderOrder = 800
    // THE VIGNETTE: a full-screen triangle, the corners multiplied darker
    const vg = new GFX.BufferGeometry()
    vg.setAttribute('position', new GFX.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    this.vignette = new GFX.Mesh(vg, new GFX.ShaderMaterial({
      vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vP; void main() { float k = 1.0 - 0.16 * smoothstep(0.55, 1.45, length(vP * vec2(0.85, 1.0))); gl_FragColor = vec4(vec3(k), 1.0); }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: GFX.MultiplyBlending,
      premultipliedAlpha: true,
      toneMapped: false,
    }))
    this.vignette.frustumCulled = false
    this.vignette.renderOrder = 1000
    this.group.add(this.shafts, this.glare)
    // (the VIGNETTE is a CSS gradient over the canvas — the page's compositor blends it with the frame for free; drawn
    //  in WebGL it was a full-screen blend over every MSAA sample: 0.11 ms at 1080p. The WebGL one stays for ?vignette=gl)
    if (urlParams().get('vignette') === 'gl') this.group.add(this.vignette)
    else {
      // (one on the page however many worlds are built: the next is built while this one plays — Crossing.ts)
      const v = (this.overlay = vignette ??= document.createElement('div'))
      // (the look, 2026-11-13: a deeper, warm-brown vignette — the painted frames' dark-amber corners)
      v.style.cssText = LOOK ? 'position:fixed;inset:0;pointer-events:none;z-index:1;background:radial-gradient(ellipse 80% 95% at 50% 48%, rgba(30,16,4,0) 50%, rgba(30,16,4,0.14) 75%, rgba(24,12,2,0.34) 100%)' : 'position:fixed;inset:0;pointer-events:none;z-index:1;background:radial-gradient(ellipse 85% 100% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.16) 100%)'
      if (vignettes++ === 0) document.body.appendChild(v)
    }
  }


  update(camera: GFX.PerspectiveCamera, dt: number): void {
    const u = this.atmos.uniforms, sun = u.uSunDir.value, night = u.uNight.value, cloud = u.uCloud.value
    const day = (1 - night) * GFX.MathUtils.smoothstep(sun.y, -0.03, 0.03)
    // (the pass's cloud hides the sun as a heavy sky does)
    const clear = (1 - GFX.MathUtils.smoothstep(cloud, 0.45, 0.9)) * (1 - GFX.MathUtils.smoothstep(u.uMist.value, 0.05, 0.55))
    // the sun above the terrain's horizon from here? (32 steps along its bearing, 8 m … 3 km)
    const c = camera.position, hl = Math.hypot(sun.x, sun.z) || 1, ux = sun.x / hl, uz = sun.z / hl, el = sun.y / hl
    let hor = -1
    for (let i = 0, d = 8; i < 32; i++, d *= 1.18) { const x = c.x + ux * d, z = c.z + uz * d; hor = Math.max(hor, (this.map.height(x, z) - c.y) / d) }
    const target = GFX.MathUtils.smoothstep(el - hor, -0.01, 0.025)
    this.vis += (target - this.vis) * Math.min(1, dt * 6)
    // (the skirt: still there while the sun is a few degrees behind the ridge — its glowing sky)
    const near = GFX.MathUtils.smoothstep(el - hor, -0.15, 0.0)
    this.near += (near - this.near) * Math.min(1, dt * 6)
    camera.getWorldDirection(this.dir)
    const facing = GFX.MathUtils.smoothstep(this.dir.dot(sun), 0.1, 0.6)
    // GLARE: the sun's own colour (vivid, warm at golden hour), stronger low in the sky
    const low = 1 - GFX.MathUtils.smoothstep(sun.y, 0.25, 0.7)
    const k = day * clear * this.vis * (0.55 + 0.45 * low), skirt = day * clear * Math.max(this.vis, this.near * 0.7) * (0.55 + 0.45 * low)
    this.glare.visible = skirt > 0.01 && this.dir.dot(sun) > -0.2
    if (this.glare.visible) {
      const D = Math.min(camera.far * 0.8, 2000), size = D * Math.tan(GFX.MathUtils.degToRad(camera.fov / 2)) * 0.9
      this.glare.position.copy(c).addScaledVector(sun, D)
      this.glare.quaternion.copy(camera.quaternion)
      this.glare.scale.setScalar(size)
      this.glareMat.uniforms.uK.value = k
      this.glareMat.uniforms.uSkirt.value = skirt
      this.glareMat.uniforms.uRays.value = 0.5 + 0.5 * low
      ;(this.glareMat.uniforms.uColor.value as GFX.Color).copy(u.uSunDisc.value).multiplyScalar(0.26)
    }
    // SHAFTS: a low sun ahead, clear sky, day
    const sk = day * clear * facing * (1 - GFX.MathUtils.smoothstep(sun.y, 0.18, 0.45)) * (0.4 + 0.6 * this.vis)
    const real = MODE === 'real' && !!this.shadow
    this.shafts.visible = sk > 0.01 && MODE !== 'off'
    if (this.shafts.visible) {
      this.shaftMat.uniforms.uK.value = sk
      this.shaftMat.uniforms.uReal.value = real ? 1 : 0
      ;(this.shaftMat.uniforms.uColor.value as GFX.Color).copy(u.uSunDisc.value).multiplyScalar(real ? REAL_K : SHAFT_K)
      // (re-placed every 12 m, a new mode, or the sun moved ~1° — REAL's shade is baked for the sun as it is)
      if (this.lastPlace.distanceToSquared(c) > 144 || this.placedMode !== MODE || this.placedSun.dot(sun) < 0.99985) {
        this.lastPlace.copy(c); this.placedMode = MODE; this.placedSun.copy(sun)
        if (real) this.placeReal(c, sun); else this.place(c, sun)
      }
    }
  }

  /** Re-place the beams: among the trees in front of the camera toward the sun (12–70 m), where the woods are. */
  private place(c: GFX.Vector3, sun: GFX.Vector3): void {
    const a = this.shaftAttr.array as Float32Array, mk: [number, number, number, number] = [0, 0, 0, 0]
    const base = Math.atan2(sun.x, sun.z)
    let n = 0
    for (let tries = 0; tries < 120 && n < this.beams; tries++) {
      const h = Math.sin((Math.floor(c.x / 12) * 73.1 + Math.floor(c.z / 12) * 19.7 + tries * 7.3) * 12.9898) * 43758.5453
      // (each in 0 … 1: `% 1` of a negative h was negative — half the tries then passed the open-ground test below
      //  whatever OPEN_KEEP said, and the beams stood all over the open fields — 2026-12-18)
      const r1 = frac(h), r2 = frac(h * 7.13), r3 = frac(h * 3.71)
      const ang = base + (r1 - 0.5) * 1.6, dist = 10 + r2 * 75
      const x = c.x + Math.sin(ang) * dist, z = c.z + Math.cos(ang) * dist
      // (where there are trees about: the woods' mask, else only a few in the open)
      if (this.map.maskAt(x, z, mk)[3] < 0.25 && r3 > OPEN_KEEP) continue
      a[n * 4] = x; a[n * 4 + 1] = this.map.height(x, z); a[n * 4 + 2] = z; a[n * 4 + 3] = r3
      n++
    }
    for (let i = n; i < this.beams; i++) { a[i * 4] = 1e6; a[i * 4 + 1] = 0; a[i * 4 + 2] = 1e6; a[i * 4 + 3] = 0 }
    this.shaftAttr.needsUpdate = true
    this.v.set(0, 0, 0)
  }

  /** REAL: the beams where the light breaks through — a GAP: lit ground (≥ 0.6) with shade (≤ 0.35) on BOTH sides
   *  across the beam, 3–5 m out, read from the bakes the ground itself is drawn with (`lit`); none where it's all one or
   *  the other, none along a ridge's shadow edge (a slab of glow, not a shaft). */
  private placeReal(c: GFX.Vector3, sun: GFX.Vector3): void {
    const a = this.shaftAttr.array as Float32Array
    const base = Math.atan2(sun.x, sun.z), hl = Math.hypot(sun.x, sun.z) || 1, px = -sun.z / hl, pz = sun.x / hl
    let n = 0
    for (let tries = 0; tries < 600 && n < this.beams; tries++) {
      const h = Math.sin((Math.floor(c.x / 12) * 73.1 + Math.floor(c.z / 12) * 19.7 + tries * 7.3) * 12.9898) * 43758.5453
      const r1 = frac(h), r2 = frac(h * 7.13), r3 = frac(h * 3.71)
      const ang = base + (r1 - 0.5) * 1.6, dist = 10 + r2 * 75
      const x = c.x + Math.sin(ang) * dist, z = c.z + Math.cos(ang) * dist
      if (this.lit(x, z) < 0.6) continue
      const o = 3 + r3 * 2, sa = this.lit(x + px * o, z + pz * o), sb = this.lit(x - px * o, z - pz * o)
      if (Math.max(sa, sb) > 0.35) continue
      a[n * 4] = x; a[n * 4 + 1] = this.map.height(x, z); a[n * 4 + 2] = z; a[n * 4 + 3] = r3
      n++
    }
    for (let i = n; i < this.beams; i++) { a[i * 4] = 1e6; a[i * 4 + 1] = 0; a[i * 4 + 2] = 1e6; a[i * 4 + 3] = 0 }
    this.shaftAttr.needsUpdate = true
  }

  /** The sun's light on the ground at (x, z), 0 … 1 — the shaders' `sunVisibility` read on the CPU from the same bakes
   *  (TerrainShadow's textures keep their bytes): the hills' (the box at 4 m, the world at 16 m) × the forests' (2 m). */
  private lit(x: number, z: number): number {
    const t = this.shadow!.uniforms, at = (tex: GFX.Texture | null, n: number, fx: number, fz: number) => {
      const d = (tex as unknown as { image?: { data?: Uint8Array } } | null)?.image?.data
      if (!d) return 1
      const i = Math.min(n - 1, Math.max(0, Math.round(fx))), j = Math.min(n - 1, Math.max(0, Math.round(fz)))
      return d[j * n + i] / 255
    }
    const bg = t.uShBoxGrid.value, e = -bg.z - bg.y, fg = this.shaftMat.uniforms.uFarGrid.value as GFX.Vector4
    let v = Math.abs(x) < e && Math.abs(z) < e
      ? at(t.uShBox.value, bg.x, (x - bg.z) / bg.y, (z - bg.z) / bg.y)
      : at(t.uShWorld.value, 1025, ((x - fg.z) / (fg.y * (fg.x - 1))) * 1024, ((z - fg.z) / (fg.y * (fg.x - 1))) * 1024)
    const tg = t.uTreeShGrid.value
    if (v > 0 && Math.abs(x) < -tg.z && Math.abs(z) < -tg.z) v *= at(t.uTreeSh.value, tg.x, (x - tg.z) / tg.y, (z - tg.z) / tg.y)
    return v
  }
}
