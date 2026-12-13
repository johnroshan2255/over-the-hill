import { urlParams } from '../devtools'
import * as GFX from './gfx'
import { separateMeshes } from './coplanar'
import gearUrl from '../assets/models/gear/gear.glb?url'
import type { TruckModel } from '../assets/loadModels'

/**
 * THE EVENTS' GEAR ON A CAR (2026-12-01 — docs/events/REWARDS.md `gear`; the pieces made in Blender, scripts/oth/gear.py):
 * a ROOF RACK — a ranger's basket on two load bars, a shovel and a high-lift jack strapped in it — and a LIGHT BAR on
 * the roof's front edge (on the rack's, with both). One set of pieces fits every car: the ROOF is MEASURED off the car's
 * own body (`roofOf`: the highest surface a rack could stand on — no snorkel's tip, no aerial — and its footprint), and
 * each piece is stretched along its one long axis only (a rail to the roof's length, a bar to its width): a tube stays
 * a tube. A car with a rack of its own (the guardian's, the wayfarer's) has the basket set on it.
 *
 * What is drawn: the gear in ONE mesh, by the car's own shader (its rain, its light, the haze — Vehicle), its colours
 * the pieces' own; the light bar's LENSES their own faces drawn again in light when the car's lamps are on — as the
 * lamps are lit on their lenses (Lamps.ts), not a blob near them.
 */
export type GearId = 'rack' | 'lightbar'
export const GEAR_IDS: readonly GearId[] = ['rack', 'lightbar']

interface Piece { pos: Float32Array; nor: Float32Array; col: Float32Array }
let pieces: Map<string, Piece> | null = null
let loading: Promise<void> | null = null
/** The pieces loaded (once, ~65 kB — only when some car wears gear). */
export function loadGear(): Promise<void> {
  return (loading ??= (async () => {
    const buf = await fetch(gearUrl).then((r) => r.arrayBuffer()).then(GFX.unpacked)
    const gltf = await new GFX.GLTFLoader().parse(buf, gearUrl)
    const out = new Map<string, Piece>()
    gltf.scene.traverse((o: GFX.Object3D) => {
      const m = o as GFX.Mesh
      if (!m.isMesh) return
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry
      const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color
      const n = P.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i)
        nor[i * 3] = N.getX(i); nor[i * 3 + 1] = N.getY(i); nor[i * 3 + 2] = N.getZ(i)
        col[i * 3] = C ? C.getX(i) : 1; col[i * 3 + 1] = C ? C.getY(i) : 1; col[i * 3 + 2] = C ? C.getZ(i) : 1
      }
      // (NOTHING IN ONE PLANE — the bar's lamps on its tube, the jack's and the shovel's plates: 2 mm apart, coplanar.ts)
      if (urlParams().get('coplanar') !== '0') separateMeshes([{ pos, idx: null }], 0.002)
      out.set(o.name, { pos, nor, col })
    })
    pieces = out
  })())
}
export const gearReady = (): boolean => !!pieces

/** A ROOF to stand gear on (car space: x right, y up, −z forward): its top (m) — a rack of its own's top, if it has
 *  one —, its footprint; `loaded`: things already stand on it (the off-roader's cans and boxes) — the surface they
 *  stand on is `y`. */
export interface Roof { y: number; x0: number; x1: number; z0: number; z1: number; loaded: boolean }
const roofs = new Map<string, Roof | null>()
/**
 * THE ROOF, measured off the body: the car seen from above on a 5 cm grid, each cell its highest point; the roof's
 * level the highest at which half a square metre of the car stands (a snorkel's cap, an aerial, a lamp pod on a bar —
 * a few cells — never makes it); its footprint the cells within 6 cm of that level that hang together with the most
 * of them (not a rear spoiler, not a pickup's bed rail) — its box. Null: nothing like a roof (a car with none).
 */
export function roofOf(truck: TruckModel): Roof | null {
  if (roofs.has(truck.id)) return roofs.get(truck.id)!
  const C = 0.05, hx = truck.half.x + 0.1, z0 = truck.front - 0.1, z1 = truck.rear + 0.1
  const nx = Math.ceil((2 * hx) / C), nz = Math.ceil((z1 - z0) / C), top = new Float32Array(nx * nz).fill(-Infinity)
  const P = truck.body.attributes.position as GFX.BufferAttribute, idx = truck.body.index
  // (each triangle sampled finer than a cell — a roof panel is two big triangles with no vertex inside)
  const tri = (a: number, b: number, c: number) => {
    const e = Math.max(Math.hypot(P.getX(a) - P.getX(b), P.getZ(a) - P.getZ(b)), Math.hypot(P.getX(b) - P.getX(c), P.getZ(b) - P.getZ(c)), Math.hypot(P.getX(c) - P.getX(a), P.getZ(c) - P.getZ(a)))
    const n = Math.max(1, Math.min(80, Math.ceil(e / (C * 0.6))))
    for (let s = 0; s <= n; s++) for (let t = 0; t <= n - s; t++) {
      const u = s / n, v = t / n, w = 1 - u - v
      const x = P.getX(a) * w + P.getX(b) * u + P.getX(c) * v, y = P.getY(a) * w + P.getY(b) * u + P.getY(c) * v, z = P.getZ(a) * w + P.getZ(b) * u + P.getZ(c) * v
      const i = Math.floor((x + hx) / C), j = Math.floor((z - z0) / C)
      if (i >= 0 && j >= 0 && i < nx && j < nz && y > top[j * nx + i]) top[j * nx + i] = y
    }
  }
  if (idx) for (let k = 0; k + 2 < idx.count; k += 3) tri(idx.getX(k), idx.getX(k + 1), idx.getX(k + 2))
  else for (let k = 0; k + 2 < P.count; k += 3) tri(k, k + 1, k + 2)
  const ys = Array.from(top).filter(Number.isFinite).sort((a, b) => b - a)
  // (the level where half a square metre stands — and lower, a square metre, one and a half, while what stands there
  //  is no roof's size: the off-roader's load on its rack is 1.15 × 0.55 m)
  for (const area of [0.5, 1.0, 1.5]) {
    const need = Math.round(area / (C * C))
    if (ys.length < need) break
    const r = patchAt(ys[need - 1])
    if (r && (r.x1 - r.x0) * (r.z1 - r.z0) >= 1.0 && r.x1 - r.x0 > 0.75 && r.z1 - r.z0 > 0.6) { roofs.set(truck.id, r); return r }
  }
  roofs.set(truck.id, null)
  return null

  function patchAt(level: number): Roof | null {
  // the cells on the roof, and the biggest patch of them that hangs together
  const on = new Uint8Array(nx * nz), seen = new Uint8Array(nx * nz)
  for (let k = 0; k < on.length; k++) on[k] = top[k] >= level - 0.06 ? 1 : 0
  let best: number[] = []
  for (let k = 0; k < on.length; k++) {
    if (!on[k] || seen[k]) continue
    const patch: number[] = [], stack = [k]
    seen[k] = 1
    while (stack.length) {
      const q = stack.pop()!, i = q % nx, j = (q - i) / nx
      patch.push(q)
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj, r = b * nx + a
        if (a >= 0 && b >= 0 && a < nx && b < nz && on[r] && !seen[r]) { seen[r] = 1; stack.push(r) }
      }
    }
    if (patch.length > best.length) best = patch
  }
  let x0 = Infinity, x1 = -Infinity, rz0 = Infinity, rz1 = -Infinity, y = 0
  for (const q of best) {
    const i = q % nx, j = (q - i) / nx
    x0 = Math.min(x0, -hx + i * C); x1 = Math.max(x1, -hx + (i + 1) * C); rz0 = Math.min(rz0, z0 + j * C); rz1 = Math.max(rz1, z0 + (j + 1) * C)
    y = Math.max(y, top[q])
  }
  // (a tenth of a square metre or more standing 20 cm over it, inside its footprint: a load on it — a rack's bars over
  //  a roof stand less, an aerial is a cell or two)
  let over = 0
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const cx = -hx + (i + 0.5) * C, cz = z0 + (j + 0.5) * C
    if (cx > x0 && cx < x1 && cz > rz0 && cz < rz1 && top[j * nx + i] > level + 0.2) over++
  }
  const loaded = over * C * C >= 0.1
  return x1 - x0 > 0.6 && rz1 - rz0 > 0.5 ? { y: loaded ? level : y, x0, x1, z0: rz0, z1: rz1, loaded } : null
  }
}

/** A piece placed: its vertices taken through `m` (scaled along its axis, moved, turned) into the merged arrays. */
class Merge {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly col: number[] = []
  private readonly v = new GFX.Vector3()
  private readonly n = new GFX.Matrix3()
  add(name: string, m: GFX.Matrix4): void {
    const p = pieces?.get(name)
    if (!p) return
    this.n.getNormalMatrix(m)
    for (let i = 0; i < p.pos.length; i += 3) {
      this.v.set(p.pos[i], p.pos[i + 1], p.pos[i + 2]).applyMatrix4(m)
      this.pos.push(this.v.x, this.v.y, this.v.z)
      this.v.set(p.nor[i], p.nor[i + 1], p.nor[i + 2]).applyMatrix3(this.n).normalize()
      this.nor.push(this.v.x, this.v.y, this.v.z)
      this.col.push(p.col[i], p.col[i + 1], p.col[i + 2])
    }
  }
  geometry(): GFX.BufferGeometry | null {
    if (!this.pos.length) return null
    const n = this.pos.length / 3, g = new GFX.BufferGeometry()
    g.setAttribute('position', new GFX.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new GFX.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('color', new GFX.Float32BufferAttribute(this.col, 3))
    // (what the car's shader reads of every vertex: none of it painted, no texture, no door, no dent)
    g.setAttribute('uv', new GFX.Float32BufferAttribute(new Float32Array(n * 2), 2))
    g.setAttribute('paintMask', new GFX.Float32BufferAttribute(new Float32Array(n), 1))
    g.setAttribute('doorId', new GFX.Float32BufferAttribute(new Float32Array(n), 1))
    g.setAttribute('dmg', new GFX.Float32BufferAttribute(new Float32Array(n), 1))
    g.computeBoundingSphere()
    return g
  }
}

const M = new GFX.Matrix4(), S = new GFX.Matrix4(), T = new GFX.Matrix4(), R = new GFX.Matrix4()
/** at (x, y, z), scaled (sx, sy, sz) in the piece's own axes, turned `yaw` about y. */
// (a tool shorter than its roof: smaller all over, never squashed along — 2026-12-02, nothing stretched)
const even = (k: number): [number, number, number] => [k, k, k]
const place = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, yaw = 0) => M.copy(T.makeTranslation(x, y, z)).multiply(R.makeRotationY(yaw)).multiply(S.makeScale(sx, sy, sz))

/**
 * THE GEAR FOR THIS CAR, fitted to its roof: `body` (the rack, the light bar's housing — drawn by the car's shader) and
 * `lens` (the light bar's lenses — lit). Null: nothing to wear, the pieces not loaded yet, or no roof.
 */
export function buildGear(truck: TruckModel, gear: readonly string[]): { body: GFX.BufferGeometry | null; lens: GFX.BufferGeometry | null; roof: Roof } | null {
  const rack = gear.includes('rack'), bar = gear.includes('lightbar')
  if (!pieces || (!rack && !bar)) return null
  const roof = roofOf(truck)
  if (!roof) return null
  const body = new Merge(), lens = new Merge()
  // the rack's size: inside the roof's edge by 6 cm, no longer than 1.9 m, no wider than 1.4 m — about the roof's middle
  const cx = (roof.x0 + roof.x1) / 2, cz = (roof.z0 + roof.z1) / 2
  const W = Math.min(1.4, roof.x1 - roof.x0 - 0.12), L = Math.min(1.9, roof.z1 - roof.z0 - 0.12)
  const fx = W / 2 - 0.04, fz = L / 2 - 0.12
  let barY = roof.y, barZ = roof.z0 + 0.08
  if (rack && roof.loaded) {
    // (a roof already loaded — a rack of its own with its cargo: the tools strapped along its sides, outboard of the load)
    body.add('shovel', place(roof.x1 - 0.07, roof.y + 0.03, cz, ...even(Math.min(1, L / 1.15))))
    body.add('jack', place(roof.x0 + 0.07, roof.y + 0.03, cz, ...even(Math.min(1, L / 1.1))))
    barZ = roof.z0 + 0.02
  } else if (rack) {
    const y0 = roof.y
    // the feet on the roof, the two load bars across them
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) body.add('foot', place(cx + sx * fx, y0, cz + sz * fz))
      body.add('cross', place(cx, y0 + 0.098, cz + sz * fz, W + 0.06, 1, 1))
    }
    // THE BASKET on the bars: its floor rails, its top rail 12 cm up, posts between, slats across
    const b0 = y0 + 0.125, b1 = b0 + 0.12, bx = W / 2 - 0.02, bz = L / 2
    for (const y of [b0, b1]) {
      for (const sx of [-1, 1]) body.add('rail', place(cx + sx * bx, y, cz, 1, 1, L))
      for (const sz of [-1, 1]) body.add('rail', place(cx, y, cz + sz * bz, 1, 1, 2 * bx, Math.PI / 2))
    }
    const posts = Math.max(3, Math.round(L / 0.45))
    for (let i = 0; i <= posts; i++) for (const sx of [-1, 1]) body.add('post', place(cx + sx * bx, b0, cz - bz + (2 * bz * i) / posts, 1, b1 - b0, 1))
    for (const sz of [-1, 1]) body.add('post', place(cx, b0, cz + sz * bz, 1, b1 - b0, 1))
    const slats = Math.max(4, Math.round(L / 0.3))
    for (let i = 1; i < slats; i++) body.add('cross', place(cx, b0 - 0.005, cz - bz + (2 * bz * i) / slats, 2 * bx, 0.7, 0.7))
    // what a ranger carries: a shovel on the right, the high-lift jack on the left, lying in it
    body.add('shovel', place(cx + bx - 0.13, b0 + 0.025, cz, ...even(Math.min(1, L / 1.15))))
    body.add('jack', place(cx - bx + 0.1, b0 + 0.03, cz, ...even(Math.min(1, L / 1.1))))
    barY = b1 + 0.016; barZ = cz - bz - 0.02
  }
  if (bar) {
    // THE LIGHT BAR: across the roof's (or the rack's) front edge, its width the roof's, at most 1.2 m (scaled whole)
    const k = Math.min(1.2, W) / 1.0
    // (gear.py makes it facing Blender's +y — the glTF's −z: the car's forward — as it is)
    const m = place(cx, barY, barZ, k, k, k)
    body.add('bar', m)
    lens.add('lens', m)
  }
  return { body: body.geometry(), lens: lens.geometry(), roof }
}

/** The light bar's LENSES lit (additive, past white — the bloom takes them), cool white. */
export function lensMaterial(): GFX.ShaderMaterial {
  return new GFX.ShaderMaterial({
    glslVersion: GFX.GLSL3,
    uniforms: { uK: { value: 0 } },
    vertexShader: /* glsl */ `
      void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      void main() { gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * uK, 1.0); }`,
    blending: GFX.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
  })
}

/**
 * THE GEAR A CAR WEARS (Vehicle, RemoteCar — each one of these): `set` it the car and what is worn (idempotent — every
 * frame is fine), `lit` it the lamps' state. Its meshes are the car root's children, made again when the car or the
 * gear changes; `mat` makes the body's material (the car's own shader, without its texture or paint).
 */
export class CarGear {
  private key = ''
  private truck: TruckModel | null = null
  private ids: string[] = []
  private body: GFX.Mesh | null = null
  private lens: GFX.Mesh | null = null
  private readonly lensMat = lensMaterial()
  private readyWas = false
  /** `ids` worn as now (the known gear among them, in any order). */
  private same(ids: readonly string[]): boolean {
    let n = 0
    for (let i = 0; i < ids.length; i++) if ((GEAR_IDS as readonly string[]).includes(ids[i])) { n++; if (!this.ids.includes(ids[i])) return false }
    return n === this.ids.length
  }
  constructor(private readonly root: GFX.Object3D, private readonly mat: () => GFX.ShaderMaterial) {}
  /** What is worn now (the harness). */
  get worn(): { ids: string[]; drawn: boolean; roof: Roof | null } { return { ids: this.ids.slice(), drawn: !!this.body?.parent, roof: this.truck ? roofOf(this.truck) : null } }
  set(truck: TruckModel | null, ids: readonly string[]): void {
    // (said every frame, for every car: nothing made when nothing changed — no array, no string)
    if (truck === this.truck && this.readyWas === gearReady() && (!this.body || this.body.parent === this.root) && this.same(ids)) return
    this.readyWas = gearReady()
    const want = GEAR_IDS.filter((g) => ids.includes(g))
    const key = `${truck?.id ?? ''}|${want.join(',')}|${gearReady() ? 1 : 0}`
    // (the car's root cleared of its children by a model change: put back)
    if (key === this.key && (!this.body || this.body.parent === this.root)) return
    this.key = key
    this.truck = truck
    this.ids = want
    if (want.length && !gearReady()) { void loadGear().then(() => { this.key = ''; this.set(this.truck, this.ids) }); }
    this.fit()
  }
  private fit(): void {
    for (const m of [this.body, this.lens]) { if (m) { m.removeFromParent(); m.geometry.dispose() } }
    ;(this.body?.material as GFX.Material | undefined)?.dispose()
    this.body = this.lens = null
    if (!this.truck || !this.ids.length) return
    const b = buildGear(this.truck, this.ids)
    if (!b) return
    if (b.body) { this.body = new GFX.Mesh(b.body, this.mat()); this.body.frustumCulled = false; this.root.add(this.body) }
    if (b.lens) { this.lens = new GFX.Mesh(b.lens, this.lensMat); this.lens.frustumCulled = false; this.lens.renderOrder = 4; this.lens.visible = false; this.root.add(this.lens) }
  }
  /** The light bar lit (with the car's head lamps): k — how bright (0: off). */
  lit(k: number): void {
    if (!this.lens) return
    this.lens.visible = k > 0.01
    this.lensMat.uniforms.uK.value = k
  }
  dispose(): void { this.ids = []; this.truck = null; this.fit(); this.lensMat.dispose() }
}
