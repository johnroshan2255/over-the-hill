import * as GFX from './gfx'
import { ATMOS_GLSL, type Atmosphere } from './Atmosphere'
import type { MapData } from './MapData'
import type { Vehicle } from './Vehicle'

/**
 * THE SNOW PATCH (2026-12-20 — the user: "at the game start … where the car spawns, just create a snow fall around
 * 5 m and it will create snow deposits … like a blob on the ground … and drive the car so it will push the snow
 * downwards"): a trial of snow, one place — a few metres ahead of the new game's car.
 *  - THE FALL: ~700 flakes in a column 5 m round, falling at ~1 m/s and swaying, each a dot of its own shape (a soft
 *    round, a six-armed star, a hexagon, a little clump) — ONE instanced draw, every flake moved in its vertex shader.
 *  - THE DEPOSIT: a mound of snow under it, lumpy (a few soft blobs and a fine noise), that BUILDS UP while it falls
 *    (~35 % at the start, full in ~2.5 min) — a grid laid on the ground (`N`×`N` over `SIZE` m), its edge dipping under
 *    the ground so the snow meets it in a ragged line; lit as the world (the sun, the sky, the headlights, the haze).
 *  - THE CAR IN IT: each wheel presses its path down to packed snow (a few cm), the snow pushed aside heaped in a low
 *    lip either side; the body's underside levels what stands higher than it. Fresh snow slowly fills the grooves
 *    again. Looks only: the car drives on the ground under it as before.
 * The grid's heights on the CPU (only when something changed: the wheels pressed, or the build-up's step every 0.25 s);
 * ~0.05 ms when it changes, nothing past 120 m. `?snowpatch=0` off.
 */
const SIZE = 13, N = 105, D = SIZE / (N - 1)
/** the fall's column: its radius and how high the flakes start over the ground */
const R = 5, TOP = 9
/** the deposit's build-up: from this much of it at the start to all of it over GROW s */
const GROW0 = 0.35, GROW = 150
/** packed snow under a tyre (m), and how fast fresh snow fills a groove (m/s) */
const PACKED = 0.025, REFILL = 0.0012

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
  private readonly flakes: GFX.Mesh
  private readonly uTime = { value: 0 }
  private grow = GROW0
  private t0 = -1
  private dirty = true
  private lastGrowT = -1
  private readonly last: (GFX.Vector3 | null)[] = [null, null, null, null]
  private readonly c = new GFX.Vector3()
  private readonly ox: number
  private readonly oz: number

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
    this.rebuild()
    const gy = map.drawnHeight(cx, cz)
    g.boundingSphere = new GFX.Sphere(new GFX.Vector3(cx, gy, cz), SIZE * 0.75)
    const mound = new GFX.Mesh(g, new GFX.ShaderMaterial({
      uniforms: { ...atmos.uniforms },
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
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec3 N = normalize(vN);
          vec3 V = normalize(uCamPos - vWorld);
          // snow: near white, a little blue in its hollows (the sky), a faint sparkle where the sun catches a crystal
          float g = hash(floor(vWorld.xz * 60.0));
          // (its light with less wrap than the ground's and the sky's fill bluer on the faces turned away: the lumps read)
          vec3 albedo = vec3(0.72, 0.75, 0.8) * (0.97 + 0.03 * g);
          vec3 c = shade(albedo, N, V, 0.6, 0.04, 1.0, 1.0, 0.1) + headlight(albedo, N, vWorld);
          c *= mix(vec3(0.82, 0.88, 1.0), vec3(1.0), clamp(dot(N, uSunDir) * 2.0, 0.0, 1.0));
          c += uSunColor * step(0.996, g) * max(dot(reflect(-uSunDir, N), V), 0.0) * 0.8;
          gl_FragColor = vec4(applyAtmos(c, vWorld), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    mound.renderOrder = 11 // (after the ground, as the strips)
    // THE FALL
    const n = 700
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
        varying float vKind;
        varying float vA;
        void main() {
          // falling at 0.7–1.3 m/s from TOP to the ground, each its own place in the fall; swaying as it goes
          float speed = 0.7 + aSeed.x * 0.6, H = ${TOP.toFixed(1)};
          float y = H - mod(uTime * speed + aSeed.y * H, H);
          float t = uTime + aSeed.z * 30.0;
          vec3 p = vec3(aCol.x, aCol.y + y, aCol.z) + vec3(sin(t * (0.6 + aSeed.w)) * 0.28, 0.0, cos(t * (0.5 + aSeed.x * 0.7)) * 0.28);
          // (a billboard: the quad in the view's plane; 3–8 cm, a touch larger far off so it never goes under a pixel)
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float size = (0.025 + aSeed.w * 0.04) * max(1.0, -mv.z * 0.06);
          mv.xy += position.xy * size;
          gl_Position = projectionMatrix * mv;
          vQ = position.xy;
          vKind = floor(aCol.w * 4.0);
          // (in at the top, out as it reaches the snow — the last 15 cm)
          vA = smoothstep(0.0, 0.6, H - y) * smoothstep(0.05, 0.2, y) * smoothstep(0.6, 1.8, -mv.z + size);
          // (none bigger on the screen than a flake 1.8 m off: near the lens they were coins)
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uAmbSky;
        uniform vec3 uSunColor;
        varying vec2 vQ;
        varying float vKind;
        varying float vA;
        void main() {
          float r = length(vQ), a = atan(vQ.y, vQ.x), k;
          if (vKind < 1.0) k = 1.0 - smoothstep(0.35, 1.0, r);                                   // a soft round
          else if (vKind < 2.0) {                                                                  // a six-armed star
            float arm = abs(cos(a * 3.0));
            k = (1.0 - smoothstep(0.15 + 0.75 * pow(arm, 8.0), 0.3 + 0.7 * pow(arm, 8.0), r)) * (1.0 - smoothstep(0.85, 1.0, r));
          } else if (vKind < 3.0) {                                                                // a hexagon
            float hx = max(abs(vQ.x) * 0.866 + abs(vQ.y) * 0.5, abs(vQ.y));
            k = 1.0 - smoothstep(0.6, 0.75, hx);
          } else {                                                                                 // a little clump
            k = max(1.0 - smoothstep(0.2, 0.5, length(vQ - vec2(-0.3, -0.15))), 1.0 - smoothstep(0.25, 0.55, length(vQ - vec2(0.25, 0.2))));
            k = max(k, 1.0 - smoothstep(0.15, 0.35, length(vQ - vec2(0.2, -0.45))));
          }
          float alpha = k * vA * 0.9;
          if (alpha < 0.01) discard;
          vec3 c = vec3(0.9, 0.93, 0.97) * (uAmbSky * 1.4 + uSunColor * 0.5);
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
    if (dt >= 0.25 || this.lastGrowT < 0) {
      this.grow = Math.min(1, GROW0 + ((1 - GROW0) * (t - this.t0)) / GROW)
      // (fresh snow into the grooves)
      for (let k = 0; k < this.cap.length; k++) if (this.cap[k] < 1e3) this.cap[k] += REFILL * dt
      this.lastGrowT = t
      this.dirty = true
    }
    if (car?.sim && car.model && !car.parked) this.press(car)
    if (this.dirty && !far) this.rebuild()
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
      if (!wk.contact) { this.last[k] = null; continue }
      const bottom = c.y - model.wheelRadius
      const prev = this.last[k]
      // (swept from where it was: no gaps at speed)
      const from = prev ?? c
      const len = Math.hypot(c.x - from.x, c.z - from.z), steps = Math.max(1, Math.ceil(len / 0.06))
      for (let s = 1; s <= steps; s++) {
        const f = s / steps
        this.stamp(from.x + (c.x - from.x) * f, from.z + (c.z - from.z) * f, 0.17, bottom, true)
      }
      if (prev) prev.copy(c); else this.last[k] = c.clone()
    }
    // THE BODY: its footprint (a little in from its box) levels the snow down to its underside — ~10 cm under the axles
    const hb = car.half, under = axle - 0.1
    const fx = new GFX.Vector3(1, 0, 0).applyQuaternion(q), fz = new GFX.Vector3(0, 0, 1).applyQuaternion(q)
    for (let a = -hb.z * 0.85; a <= hb.z * 0.85; a += D) for (let b = -hb.x * 0.8; b <= hb.x * 0.8; b += D) {
      const x = p.x + fx.x * b + fz.x * a, z = p.z + fx.z * b + fz.z * a
      this.capAt(x, z, under, false)
    }
  }

  /** A tyre's round print at (x, z): the snow there no higher than packed (or the tyre's bottom); what's moved heaped
   *  in a ring just outside it. */
  private stamp(x: number, z: number, rad: number, bottom: number, heap: boolean): void {
    const ci = (x - this.ox) / D, cj = (z - this.oz) / D, rr = Math.ceil((rad + 0.3) / D)
    const i0 = Math.max(0, Math.floor(ci - rr)), i1 = Math.min(N - 1, Math.ceil(ci + rr))
    const j0 = Math.max(0, Math.floor(cj - rr)), j1 = Math.min(N - 1, Math.ceil(cj + rr))
    let moved = 0
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i, d = Math.hypot((i - ci) * D, (j - cj) * D)
      if (d > rad + D) continue
      // (the print's edge rounded over its last ~13 cm: a groove's wall, not the grid's steps)
      const press = Math.max(PACKED, bottom - this.ground[k] + PACKED), wall = smooth(rad - 0.13, rad + D, d)
      const now = this.depth(k), top = press + (Math.max(press, now) - press) * wall
      if (now > top) { moved += now - top; this.cap[k] = Math.min(this.cap[k], top); this.berm[k] = 0; this.dirty = true }
    }
    if (!heap || moved <= 0) return
    // (the lip: a part of what was moved, laid in the ring 0.04–0.3 m outside the print, most at its middle)
    const add = Math.min(0.05, moved * 0.08)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i, d = Math.hypot((i - ci) * D, (j - cj) * D) - rad
      if (d <= 0.04 || d > 0.3 || this.base[k] <= 0) continue
      const w = 1 - Math.abs(d - 0.14) / 0.16
      if (w > 0) this.berm[k] = Math.min(0.09 * this.grow, this.berm[k] + add * w)
    }
  }

  private capAt(x: number, z: number, under: number, _heap: boolean): void {
    const i = Math.round((x - this.ox) / D), j = Math.round((z - this.oz) / D)
    if (i < 0 || j < 0 || i >= N || j >= N) return
    const k = j * N + i, top = Math.max(PACKED, under - this.ground[k])
    if (this.depth(k) > top) { this.cap[k] = Math.min(this.cap[k], top); this.dirty = true }
  }

  /** The snow's depth at a grid point now (m; under 0 at the edge) */
  private depth(k: number): number {
    const b = this.base[k] * this.grow
    return b <= 0 ? b : Math.min(b, this.cap[k]) + this.berm[k]
  }

  /** The grid's heights and normals again. */
  private rebuild(): void {
    this.dirty = false
    const pos = this.pos, nrm = this.nrm
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i
      pos[k * 3] = this.ox + i * D
      pos[k * 3 + 1] = this.ground[k] + this.depth(k)
      pos[k * 3 + 2] = this.oz + j * D
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i
      const l = pos[(j * N + Math.max(0, i - 1)) * 3 + 1], r = pos[(j * N + Math.min(N - 1, i + 1)) * 3 + 1]
      const b = pos[(Math.max(0, j - 1) * N + i) * 3 + 1], f = pos[(Math.min(N - 1, j + 1) * N + i) * 3 + 1]
      const nx = (l - r) / (2 * D), nz = (b - f) / (2 * D), inv = 1 / Math.hypot(nx, 1, nz)
      nrm[k * 3] = nx * inv; nrm[k * 3 + 1] = inv; nrm[k * 3 + 2] = nz * inv
    }
    this.geo.getAttribute('position').needsUpdate = true
    this.geo.getAttribute('normal').needsUpdate = true
  }
}

function smooth(a: number, b: number, x: number): number { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
