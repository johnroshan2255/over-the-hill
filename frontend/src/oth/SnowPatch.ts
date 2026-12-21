import * as GFX from './gfx'
import { ATMOS_GLSL, type Atmosphere } from './Atmosphere'
import type { MapData } from './MapData'
import type { Vehicle } from './Vehicle'
import { CarSnow } from './CarSnow'
import { urlParams } from '../devtools'

/**
 * THE SNOW PATCH (2026-12-20 — the user: "at the game start … where the car spawns, just create a snow fall around
 * 5 m and it will create snow deposits … like a blob on the ground … and drive the car so it will push the snow
 * downwards"): a trial of snow, one place — a few metres ahead of the new game's car.
 *  - THE FALL: ~700 flakes in a column 5 m round, falling at ~1 m/s and swaying — small round balls (stylized; stars,
 *    hexagons and clumps before 2026-12-21) — ONE instanced draw, every flake moved in its vertex shader.
 *  - THE DEPOSIT: a mound of snow under it, lumpy (a few soft blobs and a fine noise), that BUILDS UP while it falls
 *    (~35 % at the start, full in ~2.5 min) — a grid laid on the ground (`N`×`N` over `SIZE` m), its edge dipping under
 *    the ground so the snow meets it in a ragged line; lit as the world (the sun, the sky, the headlights, the haze).
 *  - THE CAR IN IT: each wheel presses its path down to packed snow (a few cm), the snow pushed aside heaped in a low
 *    lip either side; the body's underside levels what stands higher than it. Fresh snow slowly fills the grooves
 *    again. Looks only: the car drives on the ground under it as before.
 * The grid's heights on the CPU (only when something changed: the wheels pressed, or the build-up's step every 0.25 s);
 * ~0.05 ms when it changes, nothing past 120 m. THE CAR under it gathers snow too (`settle`), melting slowly once out.
 * `?snowpatch=0` off.
 */
// (2026-12-21 — the user: "it creates triangles, it must be smooth": the grid 12 → 9 cm, the groove's wall over ~3 of
//  its cells, the light from a wider stencil)
const SIZE = 13
let N = 141, D = SIZE / (N - 1)
/** LOW-END DEVICES (the LOW tier — 2026-12-21, the user: "in low end device don't snow on cars, or just a low cost thing …
 *  no real bends of snow while driving … make low end faster too"): no snow settling on the car (CarSnow not made), no
 *  grooves pressed while driving (the mound as it builds up, never pressed), its grid 18 cm (a quarter of the vertices),
 *  its build-up stepped once a second (not four times), 300 flakes (not 700), its light from the grid's own normals
 *  (no depth texture read 16 times a pixel) — `SnowPatch.setLow` before it is made. */
let LOW = false
/** the fall's column: its radius and how high the flakes start over the ground */
const R = 5, TOP = 9
/** the deposit's build-up: from this much of it at the start to all of it over GROW s */
const GROW0 = 0.35, GROW = 150
/** packed snow under a tyre (m), and how fast fresh snow fills a groove (m/s) */
const PACKED = 0.025, REFILL = 0.0012
/** `?carsnow=0`: none settling on the car */
const CAR_SNOW = typeof location === 'undefined' || urlParams().get('carsnow') !== '0'

export class SnowPatch {
  readonly group = new GFX.Group()
  private readonly ground = new Float32Array(N * N)
  /** the deposit's full depth (m, negative at the edge: under the ground) */
  private readonly base = new Float32Array(N * N)
  /** the most snow each place holds now (the wheels' presses; +∞ untouched) */
  private readonly cap = new Float32Array(N * N).fill(1e3)
  /** the snow pushed aside, heaped */
  private readonly berm = new Float32Array(N * N)
  private readonly pos: Float32Array
  private readonly nrm: Float32Array
  private readonly geo: GFX.BufferGeometry
  /** the snow's depth for the light: read per pixel, smooth across the grid's triangles (2026-12-21) */
  private readonly dep = new Float32Array(N * N)
  private readonly dtex: GFX.DataTexture
  private readonly flakes: GFX.Mesh
  private readonly uTime = { value: 0 }
  private grow = GROW0
  private t0 = -1
  private dirty = true
  private lastGrowT = -1
  private lastT = -1
  private readonly last: (GFX.Vector3 | null)[] = [null, null, null, null]
  private readonly c = new GFX.Vector3()
  private readonly ox: number
  private readonly oz: number

  /** The LOW tier's patch (see LOW): call before making one. */
  static setLow(low: boolean): void { LOW = low; N = low ? 71 : 141; D = SIZE / (N - 1) }

  /** cx, cz: the patch's middle (world) */
  constructor(map: MapData, atmos: Atmosphere, readonly cx: number, readonly cz: number) {
    this.ox = cx - SIZE / 2
    this.oz = cz - SIZE / 2
    // THE MOUND: a few soft blobs inside the column, a fine lumpy noise, all eased out to the column's edge — and a
    // little under 0 past it (hidden by the ground)
    let h = 0x2545f491
    const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296
    const blobs: [number, number, number, number][] = []
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 3.6
      blobs.push([Math.cos(a) * r, Math.sin(a) * r, 0.9 + rnd() * 1.4, 0.14 + rnd() * 0.24])
    }
    // (and small clumps on it: the lumps a fall leaves — 0.3–0.7 m, a few cm to a hand high)
    for (let i = 0; i < 40; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 4.4
      blobs.push([Math.cos(a) * r, Math.sin(a) * r, 0.3 + rnd() * 0.45, 0.04 + rnd() * 0.09])
    }
    const lump = (x: number, z: number) => Math.sin(x * 2.1 + Math.sin(z * 1.3)) * Math.cos(z * 2.4 - x * 0.7) * 0.5 + Math.sin(x * 5.3 - z * 4.1) * 0.25
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * D - SIZE / 2, z = j * D - SIZE / 2, k = j * N + i
      const r = Math.hypot(x, z)
      // (the edge ragged: its radius wanders ±0.6 m round it)
      const a = Math.atan2(z, x), edge = R + 0.35 * Math.sin(a * 3 + 1.2) + 0.25 * Math.sin(a * 7 + 0.4)
      let d = 0.08
      for (const [bx, bz, br, bh] of blobs) { const q = ((x - bx) ** 2 + (z - bz) ** 2) / (br * br); d += bh * Math.exp(-q) }
      d *= 1 + 0.18 * lump(x, z)
      const fall = 1 - smooth(edge - 1.6, edge, r)
      this.base[k] = d * fall - 0.07 * (1 - fall)
      this.ground[k] = map.drawnHeight(cx + x, cz + z)
    }
    // THE GRID
    this.pos = new Float32Array(N * N * 3)
    this.nrm = new Float32Array(N * N * 3)
    const idx: number[] = []
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1) }
    const g = (this.geo = new GFX.BufferGeometry())
    g.setAttribute('position', new GFX.BufferAttribute(this.pos, 3).setUsage(GFX.DynamicDrawUsage))
    g.setAttribute('normal', new GFX.BufferAttribute(this.nrm, 3).setUsage(GFX.DynamicDrawUsage))
    g.setIndex(idx)
    // (the GROUND's own normals, once: the snow's relief comes per pixel from its depth — the texture below)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i
      const G = (a: number, c: number) => this.ground[Math.min(N - 1, Math.max(0, j + c)) * N + Math.min(N - 1, Math.max(0, i + a))]
      const gx = G(-1, -1) + 2 * G(-1, 0) + G(-1, 1) - G(1, -1) - 2 * G(1, 0) - G(1, 1)
      const gz = G(-1, -1) + 2 * G(0, -1) + G(1, -1) - G(-1, 1) - 2 * G(0, 1) - G(1, 1)
      const nx = gx / (8 * D), nz = gz / (8 * D), inv = 1 / Math.hypot(nx, 1, nz)
      this.nrm[k * 3] = nx * inv; this.nrm[k * 3 + 1] = inv; this.nrm[k * 3 + 2] = nz * inv
    }
    this.dtex = new GFX.DataTexture(this.dep, N, N, GFX.RedFormat, GFX.FloatType)
    this.rebuild()
    const gy = map.drawnHeight(cx, cz)
    g.boundingSphere = new GFX.Sphere(new GFX.Vector3(cx, gy, cz), SIZE * 0.75)
    const mound = new GFX.Mesh(g, new GFX.ShaderMaterial({
      defines: LOW ? { LOW_SNOW: '' } : {},
      uniforms: { ...atmos.uniforms, uSnowD: { value: this.dtex }, uSnowG: { value: new GFX.Vector4(this.ox, this.oz, D, N) } },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec3 vN;
        void main() {
          vWorld = position;
          vN = normal;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOS_GLSL}
        varying vec3 vWorld;
        varying vec3 vN;
        uniform sampler2D uSnowD;
        uniform vec4 uSnowG;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        // the depth at grid point g (in cells), bilinear by hand (a float texture: no filtering on every GPU)
        float tap(vec2 c) { return texture(uSnowD, (clamp(c, vec2(0.0), vec2(uSnowG.w - 1.0)) + 0.5) / uSnowG.w).r; }
        float depAt(vec2 g) {
          vec2 c = floor(g), f = g - c;
          return mix(mix(tap(c), tap(c + vec2(1.0, 0.0)), f.x), mix(tap(c + vec2(0.0, 1.0)), tap(c + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          // THE LIGHT PER PIXEL (2026-12-21 — the user: "it creates triangles, it must be smooth"): the ground's slope
          // (its normal, smooth) and the snow's from its depth, read across two cells — not the grid's corners
          vec3 Ng = normalize(vN);
          #ifdef LOW_SNOW
          vec3 N = Ng; // (LOW: the grid's own normals — the snow's surface's, made on the CPU as it changes)
          #else
          vec2 gc = (vWorld.xz - uSnowG.xy) / uSnowG.z;
          float dx = (depAt(gc + vec2(1.0, 0.0)) - depAt(gc - vec2(1.0, 0.0))) / (2.0 * uSnowG.z);
          float dz = (depAt(gc + vec2(0.0, 1.0)) - depAt(gc - vec2(0.0, 1.0))) / (2.0 * uSnowG.z);
          vec3 N = normalize(vec3(Ng.x / Ng.y - dx, 1.0, Ng.z / Ng.y - dz));
          #endif
          vec3 V = normalize(uCamPos - vWorld);
          // snow: near white, a little blue in its hollows (the sky), a faint sparkle where the sun catches a crystal
          float g = hash(floor(vWorld.xz * 60.0));
          // (its light with less wrap than the ground's and the sky's fill bluer on the faces turned away: the lumps read)
          // (2026-12-21 — "too white": a soft blue-grey white, the stylized world's, never paper)
          vec3 albedo = vec3(0.4, 0.43, 0.49) * (0.97 + 0.03 * g);
          vec3 c = shade(albedo, N, V, 0.6, 0.04, 1.0, 1.0, 0.1) + headlight(albedo, N, vWorld);
          c *= mix(vec3(0.78, 0.85, 1.0), vec3(1.0), clamp(dot(N, uSunDir) * 2.0, 0.0, 1.0));
          c += uSunColor * step(0.996, g) * max(dot(reflect(-uSunDir, N), V), 0.0) * 0.8;
          gl_FragColor = vec4(applyAtmos(c, vWorld), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    mound.renderOrder = 11 // (after the ground, as the strips)
    // THE FALL
    const n = LOW ? 300 : 700
    const fg = new GFX.InstancedBufferGeometry()
    fg.setAttribute('position', new GFX.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    fg.setIndex([0, 1, 2, 0, 2, 3])
    const seed = new Float32Array(n * 4), col = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * R
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r
      col[i * 4] = x; col[i * 4 + 1] = map.drawnHeight(x, z); col[i * 4 + 2] = z; col[i * 4 + 3] = rnd()
      seed[i * 4] = rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd(); seed[i * 4 + 3] = rnd()
    }
    fg.setAttribute('aCol', new GFX.InstancedBufferAttribute(col, 4))
    fg.setAttribute('aSeed', new GFX.InstancedBufferAttribute(seed, 4))
    fg.instanceCount = n
    const u = atmos.uniforms
    this.flakes = new GFX.Mesh(fg, new GFX.ShaderMaterial({
      uniforms: { uTime: this.uTime, uCamPos: u.uCamPos, uAmbSky: u.uAmbSky, uSunColor: u.uSunColor },
      vertexShader: /* glsl */ `
        attribute vec4 aCol;
        attribute vec4 aSeed;
        uniform float uTime;
        varying vec2 vQ;
        varying float vA;
        void main() {
          // falling at 0.7–1.3 m/s from TOP to the ground, each its own place in the fall; swaying as it goes
          float speed = 0.7 + aSeed.x * 0.6, H = ${TOP.toFixed(1)};
          float y = H - mod(uTime * speed + aSeed.y * H, H);
          float t = uTime + aSeed.z * 30.0;
          vec3 p = vec3(aCol.x, aCol.y + y, aCol.z) + vec3(sin(t * (0.6 + aSeed.w)) * 0.28, 0.0, cos(t * (0.5 + aSeed.x * 0.7)) * 0.28);
          // (a billboard: the quad in the view's plane; 3–8 cm, a touch larger far off so it never goes under a pixel)
          vec4 mv = viewMatrix * vec4(p, 1.0);
          // (2026-12-21 — the user: "small small balls, not stars": 1.5–3.5 cm round)
          float size = (0.015 + aSeed.w * 0.02) * max(1.0, -mv.z * 0.05);
          mv.xy += position.xy * size;
          gl_Position = projectionMatrix * mv;
          vQ = position.xy;
          // (in at the top, out as it reaches the snow — the last 15 cm)
          vA = smoothstep(0.0, 0.6, H - y) * smoothstep(0.05, 0.2, y) * smoothstep(0.6, 1.8, -mv.z + size);
          // (none bigger on the screen than a flake 1.8 m off: near the lens they were coins)
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uAmbSky;
        uniform vec3 uSunColor;
        varying vec2 vQ;
        varying float vA;
        void main() {
          // a little ball: round, a hint of its shade toward the lower edge (lit from above), a soft rim
          float r = length(vQ);
          float k = 1.0 - smoothstep(0.7, 1.0, r);
          float lit = 1.0 - 0.25 * smoothstep(-0.2, 0.9, -vQ.y) * r;
          float alpha = k * vA * 0.95;
          if (alpha < 0.01) discard;
          vec3 c = vec3(0.86, 0.89, 0.94) * (uAmbSky * 1.4 + uSunColor * 0.5) * lit;
          gl_FragColor = vec4(c * alpha, alpha);
        }`,
      transparent: true,
      depthWrite: false,
      side: GFX.DoubleSide,
      blending: GFX.CustomBlending,
      blendSrc: GFX.OneFactor,
      blendDst: GFX.OneMinusSrcAlphaFactor,
      blendSrcAlpha: GFX.ZeroFactor,
      blendDstAlpha: GFX.OneFactor,
    }))
    this.flakes.frustumCulled = false
    this.flakes.renderOrder = 50
    this.group.add(mound, this.flakes)
  }

  /** Whether (x, z) is on the snow (its ragged edge's outer reach) */
  covers(x: number, z: number): boolean { return Math.hypot(x - this.cx, z - this.cz) < R + 0.8 }

  /** Each frame: the fall's clock, the build-up, the car's wheels and body pressing it. */
  update(t: number, car: Vehicle | null, eye: GFX.Vector3): void {
    if (this.t0 < 0) this.t0 = t
    const far = Math.hypot(eye.x - this.cx, eye.z - this.cz) > 120
    this.group.visible = !far
    this.uTime.value = t
    const dt = this.lastGrowT < 0 ? 0 : t - this.lastGrowT
    if (dt >= (LOW ? 1 : 0.25) || this.lastGrowT < 0) {
      this.grow = Math.min(1, GROW0 + ((1 - GROW0) * (t - this.t0)) / GROW)
      // (fresh snow into the grooves)
      for (let k = 0; k < this.cap.length; k++) if (this.cap[k] < 1e3) this.cap[k] += REFILL * dt
      this.lastGrowT = t
      this.dirty = true
    }
    if (!LOW && car?.sim && car.model && !car.parked) this.press(car)
    if (car && !LOW) this.settle(car, this.lastT < 0 ? 0 : Math.min(0.1, t - this.lastT))
    this.lastT = t
    if (this.dirty && !far) this.rebuild()
  }

  /** SNOW ON THE CAR (2026-12-21 — the user: "when the car is under the snowfall it gets small small deposits … and when
   *  you get out of the snow place it goes, not suddenly — it takes time, as in real life"; later that day: "it looks
   *  like a paint … it must get a height … if snow falls on the same spot it will grow"): a real deposit, CarSnow.ts —
   *  made the first time the car stands under the fall, made again for another car or model (the garage). */
  carSnow: CarSnow | null = null
  private settle(car: Vehicle, dt: number): void {
    if (!CAR_SNOW || !car.model) return
    const p = car.root.position, under = Math.hypot(p.x - this.cx, p.z - this.cz) < R + 0.3 && car.root.visible
    let cs = this.carSnow
    if (cs && (cs.car !== car || cs.model !== car.model || cs.mesh.parent !== car.root)) { cs.dispose(); cs = this.carSnow = null }
    if (!cs) { if (!under) return; cs = this.carSnow = new CarSnow(car) }
    cs.update(dt, under, car.sim?.speed ?? 0)
  }

  /** The wheels' paths pressed down, the snow they move heaped beside; the body levelling what stands above it. */
  private press(car: Vehicle): void {
    const sim = car.sim!, model = car.model!, q = car.root.quaternion, p = car.root.position
    if (Math.hypot(p.x - this.cx, p.z - this.cz) > SIZE) { this.last.fill(null); return }
    let axle = 0
    for (let k = 0; k < 4; k++) {
      const wk = sim.wheels[k]
      const [hx, hy, hz] = model.wheelPos[k]
      const c = this.c.set(hx, hy + wk.lift, hz).applyQuaternion(q).add(p)
      axle += c.y / 4
      const bottom = c.y - model.wheelRadius
      const prev = this.last[k]
      // (swept from where it was: no gaps at speed — and through a frame its tyre is off the ground for an instant (a
      //  bump): restarted there, the round prints left gaps — the grooves' walls scalloped, a zigzag, 2026-12-21;
      //  a real hop of more than ~8 cm off the snow leaves none)
      if (!wk.contact && bottom - this.groundAt(c.x, c.z) > 0.08) { if (prev) prev.copy(c); else this.last[k] = c.clone(); continue }
      const from = prev && Math.hypot(c.x - prev.x, c.z - prev.z) < 1.5 ? prev : c
      const len = Math.hypot(c.x - from.x, c.z - from.z), steps = Math.max(1, Math.ceil(len / 0.06))
      for (let s = 1; s <= steps; s++) {
        const f = s / steps
        this.stamp(from.x + (c.x - from.x) * f, from.z + (c.z - from.z) * f, 0.17, bottom, len > 1e-3 ? (c.x - from.x) / len : 0, len > 1e-3 ? (c.z - from.z) / len : 0)
      }
      if (prev) prev.copy(c); else this.last[k] = c.clone()
    }
    // THE BODY: its footprint (a little in from its box) levels the snow down to its underside — ~10 cm under the axles
    const hb = car.half, under = axle - 0.1
    const fx = new GFX.Vector3(1, 0, 0).applyQuaternion(q), fz = new GFX.Vector3(0, 0, 1).applyQuaternion(q)
    // (every grid point under it — not a turned lattice stepped over the grid: that left a moiré of points hit and
    //  missed, a sawtooth down the grooves, 2026-12-21; its edge eased over 15 cm)
    const ex = hb.x * 0.8, ez = hb.z * 0.85, rr = Math.hypot(ex, ez) + 0.2
    const i0 = Math.max(0, Math.floor((p.x - rr - this.ox) / D)), i1 = Math.min(N - 1, Math.ceil((p.x + rr - this.ox) / D))
    const j0 = Math.max(0, Math.floor((p.z - rr - this.oz) / D)), j1 = Math.min(N - 1, Math.ceil((p.z + rr - this.oz) / D))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = this.ox + i * D - p.x, dz = this.oz + j * D - p.z
      const b = Math.abs(dx * fx.x + dz * fx.z), a = Math.abs(dx * fz.x + dz * fz.z)
      const out = Math.max(b - ex, a - ez)
      if (out > 0.15) continue
      const k = j * N + i, lim = Math.max(PACKED, under - this.ground[k]) + Math.max(0, out) * 0.6
      if (this.depth(k) > lim) { this.cap[k] = Math.min(this.cap[k], Math.max(PACKED * 0.5, lim - this.berm[k])); this.dirty = true }
    }
  }

  /** A tyre's round print at (x, z): the snow there no higher than packed (or the tyre's bottom); what's moved heaped
   *  in a ring just outside it. */
  private stamp(x: number, z: number, rad: number, bottom: number, mx: number, mz: number): void {
    const ci = (x - this.ox) / D, cj = (z - this.oz) / D, rr = Math.ceil((rad + 0.55) / D)
    const i0 = Math.max(0, Math.floor(ci - rr)), i1 = Math.min(N - 1, Math.ceil(ci + rr))
    const j0 = Math.max(0, Math.floor(cj - rr)), j1 = Math.min(N - 1, Math.ceil(cj + rr))
    let moved = 0
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i, d = Math.hypot((i - ci) * D, (j - cj) * D)
      if (d > rad + 0.2) continue
      // (the print's edge rounded from 12 cm in to 20 cm out: a groove's soft wall, never the grid's steps)
      const press = Math.max(PACKED, bottom - this.ground[k] + PACKED), wall = smooth(rad - 0.12, rad + 0.2, d)
      // (the wall rounded from the UNTOUCHED snow, not from what earlier prints left: from that, print after print cut
      //  the wall again — a flat floor and a sheer, ragged edge, the zigzag of 2026-12-21)
      const fresh = Math.max(press, this.base[k] * this.grow), now = this.depth(k), top = press + (fresh - press) * wall
      // (the lip of an earlier print lowered by the same rounded wall — zeroed cell by cell it was a step on the grid:
      //  the grooves' sawtooth, 2026-12-21)
      if (now > top) { moved += now - top; this.berm[k] *= wall; this.cap[k] = Math.min(this.cap[k], Math.max(PACKED * 0.5, top - this.berm[k])); this.dirty = true }
    }
    if (moved <= 0 || (mx === 0 && mz === 0)) return
    // (the lip: a part of what was moved, laid in the ring 0.15–0.55 m outside the print, rounded, most at its middle)
    const add = Math.min(0.05, moved * 0.08)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i, d = Math.hypot((i - ci) * D, (j - cj) * D) - rad
      // (only BESIDE the tyre — across its way, never ahead or behind: heaped behind it, it rose in the groove just made
      //  print after print, a sawtooth down it — 2026-12-21) and never into snow a tyre has pressed
      const ax = (i - ci) * D, az = (j - cj) * D, along = Math.abs(ax * mx + az * mz)
      if (d <= 0.15 || d > 0.55 || this.base[k] <= 0 || along > 0.12 || this.cap[k] < 1e3) continue
      const w = Math.cos(((d - 0.35) / 0.2) * Math.PI * 0.5) ** 2
      if (w > 0) this.berm[k] = Math.min(0.09 * this.grow, this.berm[k] + add * w * (1 - along / 0.12))
    }
  }

  /** The ground under the snow at (x, z) (its nearest grid point) */
  private groundAt(x: number, z: number): number {
    const i = Math.min(N - 1, Math.max(0, Math.round((x - this.ox) / D))), j = Math.min(N - 1, Math.max(0, Math.round((z - this.oz) / D)))
    return this.ground[j * N + i]
  }

  /** The snow's depth at a grid point now (m; under 0 at the edge) */
  private depth(k: number): number {
    const b = this.base[k] * this.grow
    return b <= 0 ? b : Math.min(b, this.cap[k]) + this.berm[k]
  }

  /** The grid's heights and normals again. */
  private rebuild(): void {
    this.dirty = false
    const pos = this.pos
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i
      pos[k * 3] = this.ox + i * D
      const d = this.depth(k)
      pos[k * 3 + 1] = this.ground[k] + d
      this.dep[k] = Math.max(d, 0)
      pos[k * 3 + 2] = this.oz + j * D
    }
    this.geo.getAttribute('position').needsUpdate = true
    if (!LOW) { this.dtex.needsUpdate = true; return }
    // (LOW: the normals of the snow's surface itself, by its heights' central differences — no depth texture)
    const nrm = this.nrm, inv2D = 1 / (2 * D)
    for (let j = 0; j < N; j++) {
      const jm = (j > 0 ? j - 1 : 0) * N, jp = (j < N - 1 ? j + 1 : j) * N, row = j * N
      for (let i = 0; i < N; i++) {
        const k = row + i, im = i > 0 ? i - 1 : 0, ip = i < N - 1 ? i + 1 : i
        const gx = (pos[(row + ip) * 3 + 1] - pos[(row + im) * 3 + 1]) * inv2D, gz = (pos[(jp + i) * 3 + 1] - pos[(jm + i) * 3 + 1]) * inv2D
        const l = 1 / Math.sqrt(gx * gx + 1 + gz * gz)
        nrm[k * 3] = -gx * l; nrm[k * 3 + 1] = l; nrm[k * 3 + 2] = -gz * l
      }
    }
    this.geo.getAttribute('normal').needsUpdate = true
  }
}

function smooth(a: number, b: number, x: number): number { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
