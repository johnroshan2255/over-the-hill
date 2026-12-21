import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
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
 * The snow's depth on the CPU, a grid `N`×`N` (only when something changed: the wheels pressed, or the build-up's step
 * once a second), sent as a small float texture. THE SURFACE DRAWN SMOOTH (2026-12-21 — the user, again: "still showing
 * triangles when we go on snow, it must create smooth bends"): the grid 4.6 cm (9.3 before), a mesh vertex at each of its
 * points, the height there and the slope at every PIXEL from a cubic B-SPLINE through the grid's depths (the vertex and
 * fragment shaders) — a surface curved through every cell, its slope continuous, its light continuous: no flat facets,
 * no creases at the cells, no saw-toothed rims (the grid drawn as its own triangles before, a groove's wall over ~3 of
 * them, and its light bilinear from the depths). A tyre's path pressed as one swept stroke a frame, its lip a profile
 * beside it (`stamp`). Only the cells near the snow drawn. Nothing past 120 m. LOW: a 18 cm grid drawn as it is, its
 * normals on the CPU (no grooves there). THE CAR under it gathers snow too (`settle`), melting slowly once out.
 * `?snowpatch=0` off.
 */
// (2026-12-21 — the user: "it creates triangles, it must be smooth": the grid 12 → 9 cm, the groove's wall over ~3 of
//  its cells, the light from a wider stencil; later that day — "still showing triangles": the grid 9 → 4.6 cm, a groove's
//  wall over ~5 of its cells — on a diagonal a 9 cm grid sampled it as a staircase, a sawtooth down the groove's edge
//  however smooth the surface drawn through it)
const SIZE = 13
const N_FINE = 283
let N = N_FINE, D = SIZE / (N - 1)
/** the drawn mesh's cells to one of the grid's (1: a vertex at each grid point — the B-spline curves it between them) */
const MESH_K = 1
/** LOW-END DEVICES (the LOW tier — 2026-12-21, the user: "in low end device don't snow on cars, or just a low cost thing …
 *  no real bends of snow while driving … make low end faster too"): no snow settling on the car (CarSnow not made), no
 *  grooves pressed while driving (the mound as it builds up, never pressed), its grid 18 cm (a quarter of the vertices),
 *  its build-up stepped once a second, 300 flakes (not 700), its light from the grid's own normals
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
  /** the ground smoothed over ~0.5 m: the snow's light from it (not the land's flat triangles) */
  private readonly groundS = new Float32Array(N * N)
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
  /** each grid point's distance to the nearest tyre path yet (m): the lip beside the grooves a profile of it */
  private readonly near = new Float32Array(N * N).fill(1e3)
  private readonly tmpD = new Float32Array(N * N)
  private readonly tmpE = new Float32Array(N * N)
  /** what changed since the depths were last sent: all of it (the build-up's step) or a box of the grid (i0 j0 i1 j1) */
  private allDirty = true
  private readonly box4 = [N, N, -1, -1]
  /** the snow's depth at each grid point (m — under 0 at the edge): the texture the surface is drawn from */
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
  /** the body's inner box's four corners (x, z) last frame — the sweep from them (`press`) */
  private bodyLast: number[] | null = null
  private readonly span = [0, 0]
  private underE = 0
  /** the grid's box where there's snow to draw (base > 0, and the B-spline's reach round it): the depths sent only there */
  private act4 = [0, 0, N - 1, N - 1]
  /** when the wheels and body last pressed (s): 20 times a second, each from where it was then */
  private lastPressT = -1
  /** every grid point ever pressed, a box (i0 j0 i1 j1): the refill's step sends only it */
  private readonly ever4 = [N, N, -1, -1]
  private readonly hull: number[] = []
  private readonly ox: number
  private readonly oz: number

  /** The LOW tier's patch (see LOW): call before making one. */
  static setLow(low: boolean): void { LOW = low; N = low ? 71 : N_FINE; D = SIZE / (N - 1) }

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
    // (the GROUND's normals at the grid's points, once — of the ground SMOOTHED over ~0.5 m: the land is drawn in flat
    //  triangles a metre or so across, and the snow lit by their normals showed every crease between them through it —
    //  the triangles in the snow, 2026-12-21; its height stays on the ground itself, never under it)
    const gs = this.groundS
    gs.set(this.ground)
    const tmp = new Float32Array(N * N), rad = Math.max(1, Math.round(0.25 / D))
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let sum = 0
        for (let o = -rad; o <= rad; o++) sum += gs[j * N + Math.min(N - 1, Math.max(0, i + o))]
        tmp[j * N + i] = sum / (2 * rad + 1)
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let sum = 0
        for (let o = -rad; o <= rad; o++) sum += tmp[Math.min(N - 1, Math.max(0, j + o)) * N + i]
        gs[j * N + i] = sum / (2 * rad + 1)
      }
    }
    const gN = new Float32Array(N * N * 3)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i
      const G = (a: number, c: number) => gs[Math.min(N - 1, Math.max(0, j + c)) * N + Math.min(N - 1, Math.max(0, i + a))]
      const gx = G(-1, -1) + 2 * G(-1, 0) + G(-1, 1) - G(1, -1) - 2 * G(1, 0) - G(1, 1)
      const gz = G(-1, -1) + 2 * G(0, -1) + G(1, -1) - G(-1, 1) - 2 * G(0, 1) - G(1, 1)
      const nx = gx / (8 * D), nz = gz / (8 * D), inv = 1 / Math.hypot(nx, 1, nz)
      gN[k * 3] = nx * inv; gN[k * 3 + 1] = inv; gN[k * 3 + 2] = nz * inv
    }
    const g = (this.geo = new GFX.BufferGeometry())
    const idx: number[] = []
    if (LOW) {
      // LOW: the grid itself, its heights and normals made on the CPU as the snow changes
      this.pos = new Float32Array(N * N * 3)
      this.nrm = gN
      for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1) }
      g.setAttribute('position', new GFX.BufferAttribute(this.pos, 3).setUsage(GFX.DynamicDrawUsage))
      g.setAttribute('normal', new GFX.BufferAttribute(this.nrm, 3).setUsage(GFX.DynamicDrawUsage))
    } else {
      // THE FINE MESH, laid once on the ground (its height and normal bilinear between the grid's): `MESH_K` of its cells
      // to one of the grid's; the snow's height put on it in the vertex shader. Only the cells near snow (a grid cell with
      // snow within the B-spline's reach — two cells): past the ragged edge the mound is under the ground anyway
      const K = MESH_K, M = K * (N - 1) + 1, h = D / K
      this.pos = new Float32Array(M * M * 3)
      this.nrm = new Float32Array(M * M * 3)
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
        const v = j * M + i, ci = Math.min(N - 2, Math.floor(i / K)), cj = Math.min(N - 2, Math.floor(j / K)), fx = i / K - ci, fz = j / K - cj
        const a = cj * N + ci, b = a + 1, c = a + N, d = c + 1
        const w = [(1 - fx) * (1 - fz), fx * (1 - fz), (1 - fx) * fz, fx * fz]
        this.pos[v * 3] = this.ox + i * h
        this.pos[v * 3 + 1] = w[0] * this.ground[a] + w[1] * this.ground[b] + w[2] * this.ground[c] + w[3] * this.ground[d]
        this.pos[v * 3 + 2] = this.oz + j * h
        for (let e = 0; e < 3; e++) this.nrm[v * 3 + e] = w[0] * gN[a * 3 + e] + w[1] * gN[b * 3 + e] + w[2] * gN[c * 3 + e] + w[3] * gN[d * 3 + e]
      }
      const near = (ci: number, cj: number) => {
        for (let q = Math.max(0, cj - 2); q <= Math.min(N - 1, cj + 3); q++) for (let p = Math.max(0, ci - 2); p <= Math.min(N - 1, ci + 3); p++) if (this.base[q * N + p] > 0) return true
        return false
      }
      for (let cj = 0; cj < N - 1; cj++) for (let ci = 0; ci < N - 1; ci++) {
        if (!near(ci, cj)) continue
        for (let sj = 0; sj < K; sj++) for (let si = 0; si < K; si++) { const a = (cj * K + sj) * M + ci * K + si; idx.push(a, a + M, a + 1, a + 1, a + M, a + M + 1) }
      }
      g.setAttribute('position', new GFX.BufferAttribute(this.pos, 3))
      g.setAttribute('normal', new GFX.BufferAttribute(this.nrm, 3))
    }
    g.setIndex(idx)
    this.dtex = new GFX.DataTexture(this.dep, N, N, GFX.RedFormat, GFX.FloatType)
    this.rebuild()
    // (from now on the depths worked out only where there's snow — the rest stays under the ground as first sent)
    { const A = [N, N, -1, -1]
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (this.base[j * N + i] > 0) { A[0] = Math.min(A[0], i); A[1] = Math.min(A[1], j); A[2] = Math.max(A[2], i); A[3] = Math.max(A[3], j) }
      this.act4 = [Math.max(0, A[0] - 4), Math.max(0, A[1] - 4), Math.min(N - 1, A[2] + 4), Math.min(N - 1, A[3] + 4)] }
    const gy = map.drawnHeight(cx, cz)
    g.boundingSphere = new GFX.Sphere(new GFX.Vector3(cx, gy, cz), SIZE * 0.75)
    const mound = new GFX.Mesh(g, new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      defines: LOW ? {} : { FINE: '' },
      uniforms: { ...atmos.uniforms, uSnowD: { value: this.dtex }, uSnowG: { value: new GFX.Vector4(this.ox, this.oz, D, N) } },
      vertexShader: /* glsl */ `
        out vec3 vWorld;
        out vec3 vN;
        ${BSPLINE_GLSL}
        void main() {
          vec3 p = position;
          #ifdef FINE
          p.y += bsplineH((position.xz - uSnowG.xy) / uSnowG.z);
          #endif
          // (FINE: the ground's normal — the snow's slope on it per pixel; LOW: the snow's own, made on the CPU)
          vN = normal;
          vWorld = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${FRAG_OUT}
        ${ATMOS_GLSL}
        ${BSPLINE_GLSL}
        in vec3 vWorld;
        in vec3 vN;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          #ifdef FINE
          // (the snow's slope per pixel, by the same B-spline's derivative: interpolated from the vertices it showed the
          //  fine mesh's triangles as a hatch down a groove's wall — the wall's curve is too tight for them)
          vec3 Ng = normalize(vN);
          vec2 sl = bsplineS((vWorld.xz - uSnowG.xy) / uSnowG.z) / uSnowG.z;
          vec3 N = normalize(vec3(Ng.x / Ng.y - sl.x, 1.0, Ng.z / Ng.y - sl.y));
          #else
          vec3 N = normalize(vN);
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

  /** Each frame: the fall's clock, the build-up, the car's wheels and body pressing it. */
  update(t: number, car: Vehicle | null, eye: GFX.Vector3): void {
    if (this.t0 < 0) this.t0 = t
    const far = Math.hypot(eye.x - this.cx, eye.z - this.cz) > 120
    this.group.visible = !far
    this.uTime.value = t
    const dt = this.lastGrowT < 0 ? 0 : t - this.lastGrowT
    // (the build-up and the refill stepped once a second — a step of a few mm, not seen; once it's all grown, only the
    //  box that was ever pressed sent again, and nothing at all if nothing was)
    if (dt >= 1 || this.lastGrowT < 0) {
      const growing = this.grow < 1 || this.lastGrowT < 0
      this.grow = Math.min(1, GROW0 + ((1 - GROW0) * (t - this.t0)) / GROW)
      // (fresh snow into the grooves)
      const e = this.ever4
      for (let j = Math.max(0, e[1]); j <= e[3]; j++) for (let i = Math.max(0, e[0]); i <= e[2]; i++) { const k = j * N + i; if (this.cap[k] < 1e3) this.cap[k] += REFILL * dt }
      this.lastGrowT = t
      if (growing) this.dirty = this.allDirty = true
      else if (e[2] >= 0) { this.touch(e[0], e[1]); this.touch(e[2], e[3]) }
    }
    // (the wheels and the body pressed 20 times a second, each swept from where it was the last time — under the car)
    if (!LOW && car?.sim && car.model && !car.parked && (this.lastPressT < 0 || t - this.lastPressT >= 0.05 || t < this.lastPressT)) { this.lastPressT = t; this.press(car) }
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
    if (Math.hypot(p.x - this.cx, p.z - this.cz) > SIZE) { this.last.fill(null); this.bodyLast = null; return }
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
      // (its path since the last frame pressed as ONE SWEPT STROKE — each grid point by its distance to the segment — not a
      //  row of round prints 6 cm apart: their overlaps left a fine hatch down the groove and beads along its lip,
      //  2026-12-21 — the user: "still showing triangles … it must create smooth bends")
      const mvd = prev ? Math.hypot(c.x - prev.x, c.z - prev.z) : 0
      // (a wheel that hasn't moved since: nothing new to press)
      if (prev && mvd < 0.004) continue
      const from = prev && mvd < 3 ? prev : c
      // (a tyre on the ground presses to packed snow; its bottom's own height only in the air — on the ground it
      //  bounced a cm or two frame to frame, the groove's floor and wall stepped stroke by stroke: ticks down it)
      this.stamp(from.x, from.z, c.x, c.z, 0.17, wk.contact ? -1e3 : bottom)
      if (prev) prev.copy(c); else this.last[k] = c.clone()
    }
    // THE BODY: its footprint (a little in from its box) levels the snow down to its underside — ~10 cm under the axles
    // (its height eased over ~0.3 s: pressed 20 times a second, each band of it levelled at the body's height then —
    //  its bounce left rungs across the track)
    this.underE = this.bodyLast ? this.underE + (axle - 0.1 - this.underE) * 0.15 : axle - 0.1
    const hb = car.half, under = this.underE
    const fx = new GFX.Vector3(1, 0, 0).applyQuaternion(q), fz = new GFX.Vector3(0, 0, 1).applyQuaternion(q)
    // (every grid point under it — not a turned lattice stepped over the grid: that left a moiré of points hit and
    //  missed, a sawtooth down the grooves, 2026-12-21; its edge eased over 15 cm)
    // (a ROUNDED box, its edge curving up over 30 cm — a straight 15 cm ramp and square corners left a box pressed in the
    //  snow where the car stood or turned, 2026-12-21)
    // (and SWEPT from where it stood last frame — the hull of the inner box then and now, rounded: frame by frame the
    //  corners pressed apart left scallops down the edge in a turn, a sawtooth; only the points by the edge measured
    //  against it — inside, the box itself)
    const ex = hb.x * 0.8, ez = hb.z * 0.85, rc = 0.35, rr = Math.hypot(ex, ez) + 0.35
    const ix = ex - rc, iz = ez - rc
    const now = [-1, -1, 1, -1, 1, 1, -1, 1].map((v, n) => v * (n % 2 ? iz : ix))
    const cs: number[] = []
    for (let n = 0; n < 4; n++) { const a = now[n * 2], b = now[n * 2 + 1]; cs.push(p.x + a * fx.x + b * fz.x, p.z + a * fx.z + b * fz.z) }
    const was = this.bodyLast && Math.hypot(this.bodyLast[0] - cs[0], this.bodyLast[1] - cs[1]) < 3 ? this.bodyLast : null
    const hull = this.hull
    hull.length = 0
    if (was) convexHull([...cs, ...was], hull)
    const H = hull.length / 2
    let mv = 0
    if (was) for (let n = 0; n < 4; n++) mv = Math.max(mv, Math.hypot(cs[n * 2] - was[n * 2], cs[n * 2 + 1] - was[n * 2 + 1]))
    // (nothing moved a few mm since it last pressed — standing, or creeping: nothing to do yet; the sweep from there)
    if (was && mv < 0.004) return
    this.bodyLast = cs
    const z0 = p.z - rr - mv, z1 = p.z + rr + mv
    const j0 = Math.max(0, Math.floor((z0 - this.oz) / D)), j1 = Math.min(N - 1, Math.ceil((z1 - this.oz) / D))
    // (row by row only the spans of the box's edge band — the box grown by its ease and the move, less the box shrunk
    //  by the move, which was levelled last time: a few hundred points, not every one under the car)
    const oX = ex + 0.32 + mv, oZ = ez + 0.32 + mv, iX = ex - mv - 0.02, iZ = ez - mv - 0.02, inner = !!was && iX > 0 && iZ > 0
    for (let j = j0; j <= j1; j++) {
      const dz = this.oz + j * D - p.z
      if (!rowSpan(dz, oX, oZ, fx.x, fx.z, fz.x, fz.z, this.span)) continue
      const a0 = Math.max(0, Math.ceil((p.x + this.span[0] - this.ox) / D)), a1 = Math.min(N - 1, Math.floor((p.x + this.span[1] - this.ox) / D))
      let s0 = a1 + 1, s1 = a1
      if (inner && rowSpan(dz, iX, iZ, fx.x, fx.z, fz.x, fz.z, this.span)) { s0 = Math.ceil((p.x + this.span[0] - this.ox) / D); s1 = Math.floor((p.x + this.span[1] - this.ox) / D) }
      for (let i = a0; i <= a1; i++) {
      if (i >= s0 && i <= s1) { i = s1; continue }
      const wx = this.ox + i * D, wz = this.oz + j * D, dx = wx - p.x
      const b = Math.abs(dx * fx.x + dz * fx.z), a = Math.abs(dx * fz.x + dz * fz.z)
      const qx = b - ix, qz = a - iz
      const mx = qx > 0 ? qx : 0, mz = qz > 0 ? qz : 0
      let out = Math.sqrt(mx * mx + mz * mz) + Math.min(Math.max(qx, qz), 0) - rc
      if (out > 0.3 + mv) continue
      if (out > 0 && H) out = Math.min(out, hullDist(hull, wx, wz) - rc) // (inside, the floor either way)
      if (out > 0.3) continue
      const k = j * N + i, lim = Math.max(PACKED, under - this.ground[k]) + (out > 0 ? out * out * 2 : 0)
      if (this.depth(k) > lim) { this.cap[k] = Math.min(this.cap[k], Math.max(PACKED * 0.5, lim - this.berm[k])); this.touch(i, j) }
      }
    }
  }

  /** A tyre's path from (x0, z0) to (x1, z1), `rad` its half-width: the snow along it no higher than packed (or the tyre's
   *  bottom), its walls rounded up to the untouched snow; beside it (never ahead) a low lip of what it moved. */
  private stamp(x0: number, z0: number, x1: number, z1: number, rad: number, bottom: number): void {
    const sx = x1 - x0, sz = z1 - z0, L2 = sx * sx + sz * sz, reach = rad + 0.66
    const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach - this.ox) / D)), i1 = Math.min(N - 1, Math.ceil((Math.max(x0, x1) + reach - this.ox) / D))
    const j0 = Math.max(0, Math.floor((Math.min(z0, z1) - reach - this.oz) / D)), j1 = Math.min(N - 1, Math.ceil((Math.max(z0, z1) + reach - this.oz) / D))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = this.ox + i * D - x0, pz = this.oz + j * D - z0
      const t = L2 > 1e-8 ? (px * sx + pz * sz) / L2 : 0, tc = Math.max(0, Math.min(1, t))
      const ux = px - sx * tc, uz = pz - sz * tc, d = Math.sqrt(ux * ux + uz * uz)
      if (d > reach) continue
      const k = j * N + i
      // (the tread's floor flat to 8 cm in from its side, the wall rounded out to 22 cm past it — a groove's soft wall)
      const press = Math.max(PACKED, bottom - this.ground[k] + PACKED), fresh = Math.max(press, this.base[k] * this.grow)
      // (every part of it a function of this one stroke's distance or of the nearest of all — never of how many strokes
      //  touched a point: the lip of one track cut by another's wall stroke after stroke, multiplied each time, had
      //  left ticks down it, 2026-12-21)
      const nearer = d < this.near[k]
      if (nearer) this.near[k] = d
      const lipMax = Math.min(0.09 * this.grow, 0.22 * Math.max(0, fresh - PACKED))
      // (the wall a SMOOTHERSTEP — its curve eased at both ends too, not a smoothstep's: that bent within a cell at the
      //  floor's edge and the wall's top, teeth along a bend)
      if (d < rad + 0.22) {
        const wall = smoother(rad - 0.08, rad + 0.22, d)
        // (from the UNTOUCHED snow, not from what earlier strokes left: from that, stroke after stroke cut the wall again)
        // (no yes / no per point — "deeper than the wall: cut" — those decided cell by cell along a curve, a zipper at the
        //  grid's own spacing; both a min, so the same whoever touched it first)
        const top = press + (fresh - press) * wall
        const bm = Math.min(this.berm[k], lipMax * wall), cp = Math.min(this.cap[k], Math.max(PACKED * 0.5, top - bm))
        if (bm !== this.berm[k] || cp !== this.cap[k]) { this.berm[k] = bm; this.cap[k] = cp; this.touch(i, j) }
        continue
      }
      // THE LIP: a profile of the point's distance to the WHOLE path (the nearest of all its strokes — each stroke's own
      // distance gave the lip's crest to points nearer the groove from the strokes along it, beads down the lip and
      // teeth at the groove's edge); its height the snow moved here (a share of the depth there — by the snow's own
      // depth, not the tyre's: its bounce frame to frame left the lip in beads); on an older groove too (a rule "none on
      // pressed snow" decided cell by cell — a zipper)
      if (!nearer) continue
      const lip = lipMax * Math.cos(((d - rad - 0.44) / 0.22) * Math.PI * 0.5) ** 4
      if (Math.abs(lip - this.berm[k]) > 1e-4) { this.berm[k] = lip; this.touch(i, j) }
    }
  }

  /** The ground under the snow at (x, z) (its nearest grid point) */
  private groundAt(x: number, z: number): number {
    const i = Math.min(N - 1, Math.max(0, Math.round((x - this.ox) / D))), j = Math.min(N - 1, Math.max(0, Math.round((z - this.oz) / D)))
    return this.ground[j * N + i]
  }

  /** The snow's depth at a grid point now (m; under 0 at the edge) */
  /** a grid point changed: into the box sent next (`rebuild`) */
  private touch(i: number, j: number): void {
    const b = this.box4
    if (i < b[0]) b[0] = i; if (j < b[1]) b[1] = j; if (i > b[2]) b[2] = i; if (j > b[3]) b[3] = j
    const e = this.ever4
    if (i < e[0]) e[0] = i; if (j < e[1]) e[1] = j; if (i > e[2]) e[2] = i; if (j > e[3]) e[3] = j
    this.dirty = true
  }

  private depth(k: number): number {
    const b = this.base[k] * this.grow
    return b <= 0 ? b : Math.min(b, this.cap[k]) + this.berm[k]
  }

  /** The snow's depths again: the texture (the fine surface's, drawn from it) — LOW: the grid's heights and normals. */
  private rebuild(): void {
    this.dirty = false
    if (!LOW) {
      // (the depths eased once — [1 2 1] each way — before they're sent: what still curves within a cell (where two
      //  tracks meet, the body's edge) left teeth at the grid's own spacing along a bend). Only the box that changed
      //  (and a cell round it, the easing's reach) unless the build-up stepped
      const b = this.box4, all = this.allDirty
      const A = this.act4
      const i0 = Math.max(A[0], all ? 0 : b[0] - 1), j0 = Math.max(A[1], all ? 0 : b[1] - 1)
      const i1 = Math.min(A[2], all ? N - 1 : b[2] + 1), j1 = Math.min(A[3], all ? N - 1 : b[3] + 1)
      this.allDirty = false
      b[0] = b[1] = N; b[2] = b[3] = -1
      if (i1 < i0 || j1 < j0) return
      const dep = this.dep, raw = this.tmpD, row = this.tmpE, M1 = N - 1
      const ra = Math.max(0, i0 - 1), rb = Math.min(M1, i1 + 1), ja = Math.max(0, j0 - 1), jb = Math.min(M1, j1 + 1)
      for (let j = ja; j <= jb; j++) for (let i = ra; i <= rb; i++) raw[j * N + i] = this.depth(j * N + i)
      for (let j = ja; j <= jb; j++) for (let i = i0; i <= i1; i++) {
        const k = j * N + i
        row[k] = (raw[k - (i > 0 ? 1 : 0)] + 2 * raw[k] + raw[k + (i < M1 ? 1 : 0)]) * 0.25
      }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * N + i
        dep[k] = (row[k - (j > 0 ? N : 0)] + 2 * row[k] + row[k + (j < M1 ? N : 0)]) * 0.25
      }
      this.dtex.needsUpdate = true
      return
    }
    const pos = this.pos
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i
      pos[k * 3] = this.ox + i * D
      pos[k * 3 + 1] = this.ground[k] + this.depth(k)
      pos[k * 3 + 2] = this.oz + j * D
    }
    this.geo.getAttribute('position').needsUpdate = true
    // (LOW: the normals of the snow's surface itself, by its heights' central differences — no depth texture)
    const nrm = this.nrm, inv2D = 1 / (2 * D), gs = this.groundS, gr = this.ground
    for (let j = 0; j < N; j++) {
      const jm = (j > 0 ? j - 1 : 0) * N, jp = (j < N - 1 ? j + 1 : j) * N, row = j * N
      for (let i = 0; i < N; i++) {
        const k = row + i, im = i > 0 ? i - 1 : 0, ip = i < N - 1 ? i + 1 : i
        // (the snow's surface on the SMOOTHED ground: the land's own triangles not lit through it)
        const a = row + ip, b = row + im, c = jp + i, e = jm + i
        const gx = (gs[a] + pos[a * 3 + 1] - gr[a] - gs[b] - pos[b * 3 + 1] + gr[b]) * inv2D
        const gz = (gs[c] + pos[c * 3 + 1] - gr[c] - gs[e] - pos[e * 3 + 1] + gr[e]) * inv2D
        const l = 1 / Math.sqrt(gx * gx + 1 + gz * gz)
        nrm[k * 3] = -gx * l; nrm[k * 3 + 1] = l; nrm[k * 3 + 2] = -gz * l
      }
    }
    this.geo.getAttribute('normal').needsUpdate = true
  }
}

/** THE CUBIC B-SPLINE through the snow's depth grid (its texture `uSnowD`; `uSnowG`: its corner, its cell, its size) at
 *  a point `gc` in cells: the depth (the vertex shader) and its slope a cell (the fragment shader) — 4 × 4 points round
 *  it, written out (no loop). FINE only. */
const BSPLINE_GLSL = /* glsl */ `
#ifdef FINE
uniform highp sampler2D uSnowD;
uniform vec4 uSnowG;
float tapD(ivec2 c) { return texelFetch(uSnowD, clamp(c, ivec2(0), ivec2(int(uSnowG.w) - 1)), 0).r; }
vec4 rowD(ivec2 c) { return vec4(tapD(c), tapD(c + ivec2(1, 0)), tapD(c + ivec2(2, 0)), tapD(c + ivec2(3, 0))); }
vec4 bsW(float t) { float u = 1.0 - t, t2 = t * t, t3 = t2 * t; return vec4(u * u * u, 3.0 * t3 - 6.0 * t2 + 4.0, -3.0 * t3 + 3.0 * t2 + 3.0 * t + 1.0, t3) / 6.0; }
vec4 bsD(float t) { float u = 1.0 - t, t2 = t * t; return vec4(-u * u, 3.0 * t2 - 4.0 * t, -3.0 * t2 + 2.0 * t + 1.0, t2) * 0.5; }
float bsplineH(vec2 gc) {
  vec2 c = floor(gc), t = gc - c;
  ivec2 ic = ivec2(c) - 1;
  vec4 wx = bsW(t.x);
  return dot(vec4(dot(rowD(ic), wx), dot(rowD(ic + ivec2(0, 1)), wx), dot(rowD(ic + ivec2(0, 2)), wx), dot(rowD(ic + ivec2(0, 3)), wx)), bsW(t.y));
}
vec2 bsplineS(vec2 gc) {
  vec2 c = floor(gc), t = gc - c;
  ivec2 ic = ivec2(c) - 1;
  vec4 wx = bsW(t.x), dx = bsD(t.x);
  vec4 r0 = rowD(ic), r1 = rowD(ic + ivec2(0, 1)), r2 = rowD(ic + ivec2(0, 2)), r3 = rowD(ic + ivec2(0, 3));
  vec4 ax = vec4(dot(r0, wx), dot(r1, wx), dot(r2, wx), dot(r3, wx)), adx = vec4(dot(r0, dx), dot(r1, dx), dot(r2, dx), dot(r3, dx));
  return vec2(dot(adx, bsW(t.y)), dot(ax, bsD(t.y)));
}
#endif
`

/** The convex hull of points (x, z, x, z …) into `out`, anticlockwise (x right, z down the screen: the sign only matters
 *  to `hullDist`, which takes either). */
/** The span of dx (into `out`) where a row dz off a box's middle crosses it: the box's axes (ax, az) and (bx, bz), its
 *  half-sizes hA, hB along them. false: the row misses it. */
function rowSpan(dz: number, hA: number, hB: number, ax: number, az: number, bx: number, bz: number, out: number[]): boolean {
  let lo = -Infinity, hi = Infinity
  for (let n = 0; n < 2; n++) {
    const c1 = n ? bx : ax, c2 = n ? bz : az, h = n ? hB : hA, off = dz * c2
    if (Math.abs(c1) < 1e-9) { if (Math.abs(off) > h) return false; continue }
    const u = (-h - off) / c1, v = (h - off) / c1
    lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v))
  }
  if (hi < lo) return false
  out[0] = lo; out[1] = hi
  return true
}

function convexHull(pts: number[], out: number[]): void {
  const n = pts.length / 2, ix = Array.from({ length: n }, (_, k) => k).sort((a, b) => pts[a * 2] - pts[b * 2] || pts[a * 2 + 1] - pts[b * 2 + 1])
  const cross = (o: number, a: number, b: number) => (pts[a * 2] - pts[o * 2]) * (pts[b * 2 + 1] - pts[o * 2 + 1]) - (pts[a * 2 + 1] - pts[o * 2 + 1]) * (pts[b * 2] - pts[o * 2])
  const h: number[] = []
  for (const k of ix) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], k) <= 0) h.pop(); h.push(k) }
  for (let m = ix.length - 2, lo = h.length + 1; m >= 0; m--) { const k = ix[m]; while (h.length >= lo && cross(h[h.length - 2], h[h.length - 1], k) <= 0) h.pop(); h.push(k) }
  h.pop()
  for (const k of h) out.push(pts[k * 2], pts[k * 2 + 1])
}

/** The signed distance from (x, z) to a convex polygon (x, z, …; under 0 inside). */
function hullDist(h: number[], x: number, z: number): number {
  const n = h.length / 2
  let dmin = Infinity, inside = true, sgn = 0
  for (let a = 0; a < n; a++) {
    const b = (a + 1) % n, ax = h[a * 2], az = h[a * 2 + 1], ex = h[b * 2] - ax, ez = h[b * 2 + 1] - az
    const px = x - ax, pz = z - az, L2 = ex * ex + ez * ez
    const t = L2 > 0 ? Math.max(0, Math.min(1, (px * ex + pz * ez) / L2)) : 0
    const ux = px - ex * t, uz = pz - ez * t, dd = ux * ux + uz * uz
    if (dd < dmin) dmin = dd
    const c = ex * pz - ez * px
    if (c !== 0) { const sc = Math.sign(c); if (sgn === 0) sgn = sc; else if (sc !== sgn) inside = false }
  }
  dmin = Math.sqrt(dmin)
  return inside ? -dmin : dmin
}

function smoother(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * t * (t * (t * 6 - 15) + 10)
}

function smooth(a: number, b: number, x: number): number { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
