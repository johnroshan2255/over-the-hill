import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT } from './Atmosphere'
import { SHADOW_GLSL } from './TerrainShadow'
import { WIPE_SWEEP, wipeAngle } from './Drops'
import type { Vehicle } from './Vehicle'

/**
 * SNOW ON THE CAR AS A REAL DEPOSIT (2026-12-21 — the user: "on the car it looks like a paint. i want it to be like gradual
 * snow deposit … when a part is covered with snow then snow won't fall there … it must get a height too … if snow falls on
 * the same spot it will grow … on windows from inside it looks like a black sand"). Before it: one number for the whole car
 * uncovering a fixed speck pattern in the car's shader, its "height" only a bent light, the same everywhere once covered.
 *
 *  - A DEPTH GRID over the car seen from above (`C` = 4 cm cells, in the car's own space): its TOP — the highest face of
 *    the shell over each cell (body, cabin, doors, glass), rasterized once, a few ms a frame till done — and the snow's
 *    depth there. Flakes land one by one at random cells (a soft 3 × 3 heap each, some places catching more than others),
 *    so snow lands ON snow and grows where it fell; it holds on what faces up and slides off a steep panel (down to the
 *    next one: a windscreen's foot gathers it); at an edge of the shell it rounds over into a shoulder (its slope held
 *    under ~30°) and what goes over falls off; never deeper than `MAX`.
 *  - A DRAPED MESH: one vertex a cell at the top plus the snow (sunk 2.5 mm where there is none: the shell hides it, and
 *    the snow's thin edge comes out of the paint, never lies on it), the quads that hold snow only; its normals from the
 *    snow's own surface — the light rounds over each heap; its edges real from the side.
 *  - FROM INSIDE (its back faces, through the windows): the light through it — bright where thin, grey where thick, never
 *    dark grains.
 *  - OUT OF THE FALL it melts (~4 min for a full cover, quicker driving), the thin places first: it breaks into patches.
 *  - ON THE GLASS a FILM of flakes besides (Vehicle.ts GLASS_SNOW — a windscreen is too steep for the grid: from above
 *    it is a few cells deep): scattered flakes joining into a cover in ~45 s under the fall, melting out of it.
 *  - THE WIPERS (P) WIPE IT (2026-12-21, the user: "make sure the wiper can wipe it from the window like we do for rain"):
 *    each blade's fan the rain's own (Drops.ts `CarRain.fans`), the cells under it found once; each frame the cells the
 *    blade passed over are cleared, half of what lay there heaped just past that end of its stroke (the ridges real
 *    wipers leave at the foot of the glass and its sides), the rest thrown off.
 *
 * COST: nothing till snow first falls on the car — no object, no draw, nothing in the car's shader (its old snow branch
 * gone with this). While it has snow: one draw (≤ 2 triangles a cell, ~11k for a car), the grid stepped 10 times a second
 * (~0.1–0.2 ms then, its buffers re-sent only when it changed). `?carsnow=0`: none on the car.
 */
const C = 0.04
/** the deepest it gets (m) */
const MAX = 0.08
/** snow added a second on flat, open ground under the fall (m/s): a few cm in two minutes */
const RATE = 0.00045
/** one flake's heap (m — the sum over its 3 × 3 cells) */
const FLAKE = 0.006
/** melting out of the fall (m/s): a full cover in ~4 min, standing */
const MELT = MAX * 0.7 / 240
/** the snow's own slope it holds over a cell (rise per cell: ~31°) — a roof's edge rounded over a few cm */
const REPOSE = 0.6 * C
/** the shell dropping more than this over one cell is an edge (the roof's to the side, the bonnet's to the grille) */
const EDGE = 0.04
/** the step (s) */
const STEP = 0.1
const SINK = 0.0025
/** THE SNOW ON THE GLASS (its film — the car's glass shader, GLASS_SNOW): seconds to a full cover under the fall, and to
 *  melt it away out of it (standing) */
const FILM_UP = 45, FILM_MELT = 200

export class CarSnow {
  readonly mesh: GFX.Mesh
  private readonly x0: number
  private readonly z0: number
  private readonly nx: number
  private readonly nz: number
  /** the shell's top over each cell (−∞ none) */
  private readonly top: Float32Array
  /** how much of the full depth it holds there, by the face's lean (0 … 1) */
  private readonly hold: Float32Array
  /** a place catching more or less of the fall (0.6 … 1.4) */
  private readonly catchK: Float32Array
  readonly depth: Float32Array
  private readonly moved: Float32Array
  private readonly pos: Float32Array
  private readonly nrm: Float32Array
  private readonly dep: Float32Array
  private readonly idx: Uint16Array
  private readonly geo = new GFX.BufferGeometry()
  /** the rasterizing still to do: its triangles' iterator, null once the top is known */
  private raster: Generator<void, void, void> | null
  private acc = 0
  private dirty = false
  private seed = 0x9e3779b9
  /** the snow's share of the car's top it covers (0 … 1), and its mean depth there (m) — for the harness */
  cover = 0
  mean = 0
  /** (a harness's A/B — carsnow.mjs: the drape not drawn, the snow still kept) */
  hidden = false
  /** THE WIPERS' FANS: the cells under a blade's sweep, the blade's angle over each (rad from rest), where what it
   *  pushes past each end of its stroke is left (−1: off the car); the blade's angle at the last frame (−1: not yet) */
  private wipeCells = new Int32Array(0)
  private wipePhi = new Float32Array(0)
  private wipeHi = new Int32Array(0)
  private wipeLo = new Int32Array(0)
  private wipeAt = -1
  /** the glass's film (0 … 1), what has come back on the wipers' fans since they stopped, the wipers' clock last frame */
  private film = 0
  private fanBack = 0
  private wipeClock = -1

  /** the car's model it was made for (another — the garage's switch — and it is made again) */
  readonly model: unknown

  constructor(readonly car: Vehicle) {
    this.model = car.model
    const surf = car.snowSurfaces()
    // (the grid's bounds: the shell's plan, a cell to spare)
    let ax = Infinity, az = Infinity, bx = -Infinity, bz = -Infinity
    for (const s of surf) {
      const p = s.geo.getAttribute('position').array
      for (let i = 0; i < p.length; i += 3) { const x = p[i] + s.at[0], z = p[i + 2] + s.at[2]; if (x < ax) ax = x; if (x > bx) bx = x; if (z < az) az = z; if (z > bz) bz = z }
    }
    this.x0 = ax - C; this.z0 = az - C
    this.nx = Math.ceil((bx - ax) / C) + 3; this.nz = Math.ceil((bz - az) / C) + 3
    const n = this.nx * this.nz
    this.top = new Float32Array(n).fill(-Infinity)
    this.hold = new Float32Array(n)
    this.catchK = new Float32Array(n)
    this.depth = new Float32Array(n)
    this.moved = new Float32Array(n)
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.x0 + i * C, z = this.z0 + j * C
      this.catchK[j * this.nx + i] = 0.6 + 0.8 * vnoise(x / 0.32, z / 0.32) * 0.65 + 0.8 * vnoise(x / 0.11 + 7.3, z / 0.11 - 2.1) * 0.35
    }
    this.raster = this.rasterize(surf)
    // THE DRAPE: a vertex a cell; the index rewritten as the snow changes (a quad without snow: a degenerate triangle)
    this.pos = new Float32Array(n * 3)
    this.nrm = new Float32Array(n * 3)
    this.dep = new Float32Array(n)
    this.idx = new Uint16Array((this.nx - 1) * (this.nz - 1) * 6)
    const g = this.geo
    g.setAttribute('position', new GFX.BufferAttribute(this.pos, 3).setUsage(GFX.DynamicDrawUsage))
    g.setAttribute('normal', new GFX.BufferAttribute(this.nrm, 3).setUsage(GFX.DynamicDrawUsage))
    g.setAttribute('aDepth', new GFX.BufferAttribute(this.dep, 1).setUsage(GFX.DynamicDrawUsage))
    g.setIndex(new GFX.BufferAttribute(this.idx, 1).setUsage(GFX.DynamicDrawUsage))
    g.boundingSphere = new GFX.Sphere(new GFX.Vector3(this.x0 + (this.nx * C) / 2, 1, this.z0 + (this.nz * C) / 2), Math.hypot(this.nx * C, this.nz * C, 2) / 2)
    const mat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: car.lightUniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: GFX.DoubleSide,
    })
    this.mesh = new GFX.Mesh(g, mat)
    this.mesh.visible = false
    this.mesh.frustumCulled = true
    car.root.add(this.mesh)
    car.prepareGlassSnow()
  }

  /** Each frame: `fall` how hard it snows on it, 0 … 1 (true: all of it — the start's patch; 0 / false: out of it,
   *  melting); `speed` the car's (m/s). */
  update(dt: number, fall: number | boolean, speed: number): void {
    const f = fall === true ? 1 : fall === false ? 0 : Math.min(1, Math.max(0, fall)), under = f > 0.02
    this.glass(dt, under ? f : 0, speed)
    if (this.raster) {
      // (the top a few ms a frame — the fall waits for it)
      const t0 = performance.now()
      while (performance.now() - t0 < 3) if (this.raster.next().done) { this.raster = null; this.edges(); this.wipeSetup(); break }
      return
    }
    if (this.wipe()) this.dirty = true
    if (!under && this.mean <= 0) return
    this.acc = Math.min(this.acc + dt, STEP * 3)
    while (this.acc >= STEP) {
      this.acc -= STEP
      if (under) this.fall(STEP * f)
      else this.melt(STEP, speed)
      this.relax()
      this.dirty = true
    }
    if (this.dirty) this.rebuild()
  }

  dispose(): void {
    this.car.setGlassSnow(0, 0, 0)
    this.mesh.removeFromParent()
    this.geo.dispose()
    ;(this.mesh.material as GFX.Material).dispose()
  }

  /** THE GLASS'S FILM: up under the fall, down out of it (quicker driving); on the wipers' fans nothing while they
   *  sweep but what fell since the blade passed (the shader's, per pixel), what comes back once they stop. */
  private glass(dt: number, f: number, speed: number): void {
    const wc = this.car.wipeClock, sweeping = this.wipeClock >= 0 && wc !== this.wipeClock, under = f > 0
    this.wipeClock = wc
    if (!under && this.film <= 0) return
    const up = (dt * f) / FILM_UP, down = (dt / FILM_MELT) * (1 + Math.min(3, Math.abs(speed) / 6))
    this.film = Math.max(0, Math.min(1, this.film + (under ? up : -down)))
    this.fanBack = sweeping ? 0 : Math.max(0, Math.min(this.film, this.fanBack + (under ? up : -down)))
    this.car.setGlassSnow(this.film, this.fanBack, under ? f / FILM_UP : 0)
  }

  /** THE TOP: every triangle of the shell laid on the grid from above, the highest face over each cell's middle kept. */
  private *rasterize(surf: { geo: GFX.BufferGeometry; at: [number, number, number] }[]): Generator<void, void, void> {
    const { nx, nz, x0, z0, top, hold } = this
    let done = 0
    for (const s of surf) {
      const p = s.geo.getAttribute('position').array, I = s.geo.getIndex()?.array, [ox, oy, oz] = s.at
      const tris = I ? I.length / 3 : p.length / 9
      for (let t = 0; t < tris; t++) {
        const a = (I ? I[t * 3] : t * 3) * 3, b = (I ? I[t * 3 + 1] : t * 3 + 1) * 3, c = (I ? I[t * 3 + 2] : t * 3 + 2) * 3
        const ax = p[a] + ox, ay = p[a + 1] + oy, az = p[a + 2] + oz
        const bx = p[b] + ox, by = p[b + 1] + oy, bz = p[b + 2] + oz
        const cx = p[c] + ox, cy = p[c + 1] + oy, cz = p[c + 2] + oz
        // (its normal: one standing on its edge holds nothing from above)
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az
        const qx = uy * vz - uz * vy, qy = uz * vx - ux * vz, qz = ux * vy - uy * vx
        const ql = Math.hypot(qx, qy, qz)
        if (ql < 1e-12) continue
        const ny = Math.abs(qy) / ql
        if (ny < 0.08) continue
        const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
        if (Math.abs(det) < 1e-12) continue
        const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / C)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / C))
        const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / C)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / C))
        for (let j = j0; j <= j1; j++) {
          const z = z0 + j * C
          for (let i = i0; i <= i1; i++) {
            const x = x0 + i * C
            const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2
            if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue
            const y = l1 * ay + l2 * by + l3 * cy, k = j * nx + i
            if (y > top[k]) { top[k] = y; hold[k] = ny }
          }
        }
        if (++done % 400 === 0) yield
      }
    }
  }

  /** What each cell holds by its face's lean: all of it up to ~35°, none past ~58°. */
  private edges(): void {
    const { hold, top } = this
    for (let k = 0; k < hold.length; k++) hold[k] = top[k] === -Infinity ? 0 : smooth(0.53, 0.82, hold[k])
  }

  /** THE WIPERS' FANS on the grid: every cell of the top a blade's rubber passes over (its pivot's plane within 10 cm, its
   *  reach, its sweep — the rain's own test, Drops.ts `wipedBy`), and the cells just past each end of the stroke. */
  private wipeSetup(): void {
    const { nx, nz, x0, z0, top } = this
    const cells: number[] = [], phis: number[] = [], his: number[] = [], los: number[] = []
    const v = new GFX.Vector3(), cr = new GFX.Vector3(), q = new GFX.Vector3()
    for (const f of this.car.rain.fans()) {
      const ax = f.axis, pv = f.pivot, reach = pv.w
      const at = (r: number, a: number, off: number): number => {
        q.copy(f.rest).applyAxisAngle(ax, a).multiplyScalar(r).add(v.set(pv.x, pv.y, pv.z)).addScaledVector(ax, off)
        const i = Math.round((q.x - x0) / C), j = Math.round((q.z - z0) / C)
        return i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 || top[j * nx + i] === -Infinity ? -1 : j * nx + i
      }
      for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i
        if (top[k] === -Infinity) continue
        v.set(x0 + i * C - pv.x, top[k] - pv.y, z0 + j * C - pv.z)
        const off = v.dot(ax)
        if (Math.abs(off) > 0.1) continue
        v.addScaledVector(ax, -off)
        const r = v.length()
        if (r < reach * 0.13 || r > reach + C * 0.5) continue
        const phi = Math.atan2(cr.crossVectors(f.rest, v).dot(ax), f.rest.dot(v))
        if (phi < -0.03 || phi > WIPE_SWEEP + 0.03) continue
        // (past the end by a cell and a half at its radius, at least ~7°)
        const past = Math.max(0.12, (1.5 * C) / r)
        cells.push(k); phis.push(phi); his.push(at(r, WIPE_SWEEP + past, off)); los.push(at(r, -past, off))
      }
    }
    this.wipeCells = Int32Array.from(cells); this.wipePhi = Float32Array.from(phis)
    this.wipeHi = Int32Array.from(his); this.wipeLo = Int32Array.from(los)
    this.wipeAt = -1
  }

  /** THE BLADES' STROKE since the last frame: what lay where they passed cleared — half heaped past the end they're
   *  going to, the rest off. True if anything moved. */
  private wipe(): boolean {
    const cells = this.wipeCells
    if (!cells.length) return false
    const a = wipeAngle(this.car.wipeClock), a0 = this.wipeAt
    this.wipeAt = a
    if (a0 < 0 || Math.abs(a - a0) < 1e-5 || this.mean <= 0) return false
    const { depth, wipePhi, wipeHi, wipeLo } = this
    const lo = Math.min(a, a0) - 0.03, hi = Math.max(a, a0) + 0.03, ends = a > a0 ? wipeHi : wipeLo
    let any = false
    for (let n = 0; n < cells.length; n++) {
      const phi = wipePhi[n]
      if (phi < lo || phi > hi) continue
      const k = cells[n], d = depth[k]
      if (d <= 0) continue
      const to = ends[n]
      if (to >= 0) depth[to] = Math.min(MAX, depth[to] + d * 0.5)
      depth[k] = 0
      any = true
    }
    return any
  }

  private rnd(): number {
    let h = (this.seed = (this.seed + 0x6d2b79f5) | 0)
    h = Math.imul(h ^ (h >>> 15), h | 1)
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61)
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296
  }

  /** THE FALL: flakes at random cells, each a soft heap — where it lands on snow, the snow grows. */
  private fall(dt: number): void {
    const { nx, nz, top, depth, catchK } = this
    const flakes = Math.round((RATE * dt * nx * nz) / FLAKE)
    for (let f = 0; f < flakes; f++) {
      const i = 1 + Math.floor(this.rnd() * (nx - 2)), j = 1 + Math.floor(this.rnd() * (nz - 2)), k = j * nx + i
      if (top[k] === -Infinity || this.rnd() * 1.4 > catchK[k]) continue
      // (a heap: 0.36 at its middle, 0.12 beside, 0.04 at the corners — over cells of the same face only)
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const q = k + dj * nx + di
        if (top[q] === -Infinity || Math.abs(top[q] - top[k]) > EDGE) continue
        depth[q] += FLAKE * (di === 0 && dj === 0 ? 0.36 : di === 0 || dj === 0 ? 0.12 : 0.04)
      }
    }
  }

  /** OUT OF IT: melting, the thin places first (and where it caught little, a touch quicker) — patches; driving, the wind. */
  private melt(dt: number, speed: number): void {
    const { depth, catchK } = this
    const m = MELT * dt * (1 + Math.min(3, Math.abs(speed) / 6))
    for (let k = 0; k < depth.length; k++) if (depth[k] > 0) depth[k] = Math.max(0, depth[k] - m * (1.5 - 0.5 * catchK[k]))
  }

  /** THE SNOW SETTLING: too much for its face's lean slides down to the next cell (or off); its slope held under
   *  REPOSE; at an edge of the shell it rounds over and what goes over falls off. */
  private relax(): void {
    const { nx, nz, top, hold, depth, moved } = this
    moved.fill(0)
    let sum = 0, cells = 0, covered = 0
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i, t = top[k]
      if (t === -Infinity) continue
      cells++
      let d = depth[k]
      if (d <= 0) continue
      // (more than its lean holds: down the face to its lowest neighbour, or off)
      const cap = MAX * hold[k]
      if (d > cap) {
        const ex = (d - cap) * 0.5
        let lo = -1, ly = t - 0.002
        for (let e = 0; e < 4; e++) { const q = k + (e === 0 ? -1 : e === 1 ? 1 : e === 2 ? -nx : nx); if (top[q] !== -Infinity && top[q] < ly && t - top[q] <= EDGE) { lo = q; ly = top[q] } }
        moved[k] -= ex
        if (lo >= 0) moved[lo] += ex
        d -= ex
      }
      // (its slope over each side: past an edge of the shell the snow's surface goes on down at the slope it holds — the
      //  last cell keeps next to none, it rounds over from there in: never a cliff at the panel's edge (its steps were the
      //  grid's, a sawtooth); what goes over, falls)
      const s = t + d
      for (let e = 0; e < 4; e++) {
        const q = k + (e === 0 ? -1 : e === 1 ? 1 : e === 2 ? -nx : nx)
        const edge = top[q] === -Infinity || t - top[q] > EDGE
        const sq = edge ? t - REPOSE + 0.001 : top[q] + depth[q]
        const over = s - sq - REPOSE
        if (over <= 0) continue
        const tr = Math.min(d * 0.25, over * 0.2)
        moved[k] -= tr
        if (!edge) moved[q] += tr
        d -= tr
      }
    }
    for (let k = 0; k < depth.length; k++) {
      if (moved[k] !== 0) depth[k] = Math.min(MAX, Math.max(0, depth[k] + moved[k]))
      if (depth[k] > 0.002) { covered++; sum += depth[k] }
    }
    this.cover = cells ? covered / cells : 0
    this.mean = covered ? sum / covered : 0
    if (!covered) for (let k = 0; k < depth.length; k++) depth[k] = 0
  }

  /** The drape again: heights, normals by the snow's surface, the quads holding snow. */
  private rebuild(): void {
    this.dirty = false
    const { nx, nz, x0, z0, top, depth, pos, nrm, dep, idx } = this
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, t = top[k]
      pos[k * 3] = x0 + i * C
      pos[k * 3 + 2] = z0 + j * C
      if (t === -Infinity) { pos[k * 3 + 1] = 0; dep[k] = 0; nrm[k * 3 + 1] = 1; continue }
      const d = depth[k]
      pos[k * 3 + 1] = t + d - SINK
      dep[k] = d
      // (the normal by the snow's surface across the cell's neighbours on the same face)
      const sk = t + d
      let gx = 0, gz = 0
      if (i > 0 && i < nx - 1) gx = (slopeOf(top, depth, k + 1, t, sk) - slopeOf(top, depth, k - 1, t, sk)) * 0.5
      if (j > 0 && j < nz - 1) gz = (slopeOf(top, depth, k + nx, t, sk) - slopeOf(top, depth, k - nx, t, sk)) * 0.5
      const inv = 1 / Math.hypot(gx, 1, gz)
      nrm[k * 3] = -gx * inv; nrm[k * 3 + 1] = inv; nrm[k * 3 + 2] = -gz * inv
    }
    let o = 0, any = false
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1
      const ta = top[a], tb = top[b], tc = top[c], td = top[d]
      const ok = ta !== -Infinity && tb !== -Infinity && tc !== -Infinity && td !== -Infinity
        && Math.max(ta, tb, tc, td) - Math.min(ta, tb, tc, td) <= EDGE
        && depth[a] + depth[b] + depth[c] + depth[d] > 0.0004
      if (ok) { idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d; any = true }
      else { idx[o++] = 0; idx[o++] = 0; idx[o++] = 0; idx[o++] = 0; idx[o++] = 0; idx[o++] = 0 }
    }
    this.mesh.visible = any && !this.hidden
    this.geo.getAttribute('position').needsUpdate = true
    this.geo.getAttribute('normal').needsUpdate = true
    this.geo.getAttribute('aDepth').needsUpdate = true
    this.geo.index!.needsUpdate = true
  }
}

/** the snow's rise to cell q over one cell (m / m — 0 across an edge of the shell: no slope to what isn't on this face) */
function slopeOf(top: Float32Array, depth: Float32Array, q: number, t: number, sk: number): number {
  const tq = top[q]
  return tq !== -Infinity && Math.abs(tq - t) <= EDGE ? (tq + depth[q] - sk) / C : 0
}
function smooth(a: number, b: number, x: number): number { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
function hash2(i: number, j: number): number { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
/** value noise 0 … 1 */
function vnoise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz)
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

const VERT = /* glsl */ `
in float aDepth;
out vec3 vWorld;
out vec3 vN;
out float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vDepth = aDepth;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
uniform vec4 uFarGrid;
${SHADOW_GLSL}
in vec3 vWorld;
in vec3 vN;
in float vDepth;
float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamPos - vWorld);
  float sun = sunVisibility(vWorld.xz);
  vec3 c;
  if (gl_FrontFacing) {
    // ON IT: the ground's snow's own soft blue-grey white (the start's patch's, 2026-12-21), lit as the world; its thin edge a touch darker
    // (the paint under it), a faint sparkle where the sun catches a crystal
    float g = sHash(floor(vWorld.xz * 70.0) + floor(vWorld.y * 70.0));
    vec3 albedo = vec3(0.4, 0.43, 0.49) * (0.97 + 0.03 * g) * mix(0.78, 1.0, smoothstep(0.0, 0.01, vDepth));
    c = shade(albedo, N, V, 0.6, 0.04, 1.0, sun, 0.1) + headlight(albedo, N, vWorld);
    c *= mix(vec3(0.78, 0.85, 1.0), vec3(1.0), clamp(dot(N, uSunDir) * 2.0, 0.0, 1.0));
    c += uSunColor * step(0.996, g) * max(dot(reflect(-uSunDir, N), V), 0.0) * 0.8 * sun;
  } else {
    // FROM INSIDE, THROUGH THE GLASS: the day's light through it — bright where it's thin, a soft grey where it's thick
    float through = exp(-vDepth / 0.022);
    vec3 day = uAmbSky * 1.25 + uSunColor * max(uSunDir.y, 0.0) * 0.4 * sun;
    c = vec3(0.86, 0.9, 0.96) * day * mix(0.32, 1.0, through);
  }
  gl_FragColor = vec4(applyAtmos(c, vWorld), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** THE ONE KEEPER OF THE SNOW ON YOUR CAR (2026-12-21 — the snowland's fall lays it; the start's trial patch did too): made the
 *  first time snow falls on the car, made again for another car or model (the garage); fed each frame how hard it snows
 *  on it (main.ts: the patch's column, or Atmosphere.snowFallAt where the car stands), melting out of it. Not on the LOW
 *  tier (the low-end rule of 2026-12-21) nor with ?carsnow=0. */
export class CarSnowKeeper {
  cs: CarSnow | null = null
  update(car: Vehicle, dt: number, fall: number, speed: number): void {
    let cs = this.cs
    if (cs && (cs.car !== car || cs.model !== car.model || cs.mesh.parent !== car.root)) { cs.dispose(); cs = this.cs = null }
    if (!car.model) return
    const f = car.root.visible ? fall : 0
    if (!cs) { if (f <= 0.02) return; cs = this.cs = new CarSnow(car) }
    cs.update(dt, f, speed)
  }
}
export const carSnowKeep = new CarSnowKeeper()
