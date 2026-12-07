import * as GFX from './gfx'
import type { MapData } from './MapData'

/**
 * THE KESTREL'S WRECK (2026-12-07 — the user: "when I crash the plane it sinks into the ground; it must blast and the
 * plane's parts must be there, like GTA San Andreas"). When it's wrecked (FlightSim.wreck — a crash past ~22 m/s) and
 * goes up (Plane.update, 0.4 s on): the BLAST at the cabin and both wings' tanks (the cars' fireball, DamageFx), the
 * PARTS TORN OFF and thrown — each outer wing with its aileron and its tip's lamp, the flaps, the tailplane with its
 * elevators, the rudder, the prop and its spinner, the doors, each wheel on its leg, the struts, the tailwheel — each
 * tumbling, bouncing, sliding to a stop and settling flat on its broadest face; the hull left CHARRED (its own copies
 * of its pieces' geometry, their vertex colour sooted — a remote player's copy of the model keeps the clean ones), on
 * the ground (FlightSim keeps its contact once wrecked), BURNING — the cabin and the wings' roots under black smoke —,
 * then smouldering out over a minute. All of it lies there till the plane is
 * mended or towed (R — Plane.showDamage → clear()).
 * Nothing a frame while there's no wreck; with one, ≤ 15 small meshes (draws) and their few dozen lines of physics.
 */
const PIECES: string[][] = [
  ['wing_L_out', 'aileron_L', 'lamp_nav_L'], ['wing_R_out', 'aileron_R', 'lamp_nav_R'],
  ['flap_L'], ['flap_R'],
  ['stab', 'elevator_L', 'elevator_R'], ['rudder'],
  ['prop', 'prop_bent', 'spinner'],
  ['door_L'], ['door_R'], ['door_cargo'],
  ['wheel_L', 'gear_L', 'gear_L_bent'], ['wheel_R', 'gear_R', 'gear_R_bent'],
  ['strut_L'], ['strut_R'],
  ['tailwheel', 'tailfork', 'tailspring'],
]
/** the torn wings' stubs shown on the hull */
const STUBS = ['wing_L_out_torn', 'wing_R_out_torn']
/** how long it BURNS (s) — the flames over the cabin and the wings' roots, a column of black smoke — then smoulders
 *  (smaller flames, greyer smoke) till SMOKE_T */
const BURN_T = 22
const SMOKE_T = 70

interface Piece { obj: GFX.Group; p: GFX.Vector3; v: GFX.Vector3; q: GFX.Quaternion; w: GFX.Vector3; half: GFX.Vector3; thin: 0 | 1 | 2; rest: boolean }

export class PlaneWreck {
  /** wrecked and blown: the pieces out, the hull charred */
  blown = false
  private readonly pieces: Piece[] = []
  /** the originals hidden (their scale as it was) */
  private readonly hidden = new Map<GFX.Object3D, GFX.Vector3>()
  /** the hull's meshes' clean geometry (swapped back on clear) */
  private readonly clean = new Map<GFX.Mesh, GFX.BufferGeometry>()
  private readonly shown: GFX.Object3D[] = []
  private smokeT = 0
  private fAcc = 0
  private sAcc = 0
  private frame: GFX.Object3D | null = null
  private readonly at = new GFX.Vector3()
  private seed = 1
  private readonly v1 = new GFX.Vector3()
  private readonly v2 = new GFX.Vector3()
  private readonly v3 = new GFX.Vector3()
  private readonly qa = new GFX.Quaternion()
  private readonly qb = new GFX.Quaternion()

  constructor(private readonly map: MapData) {}

  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647 }

  /** IT GOES UP: `parts` the model's named nodes, `airframe` their parent; (vx, vy, vz) the plane's velocity; `scene`
   *  where the pieces lie; `blast` the fireballs (x, y, z) — null (a co-op copy first seen wrecked, long down): no
   *  fireballs, nothing burning, the pieces laid at once where they'd come to rest (settle). */
  blow(parts: Map<string, GFX.Object3D>, airframe: GFX.Object3D, vx: number, vy: number, vz: number, scene: GFX.Object3D, blast: ((x: number, y: number, z: number) => void) | null): void {
    if (this.blown) return
    this.blown = true
    airframe.updateWorldMatrix(true, true)
    // (seeded by where it lies, on an 8 m grid: the pilot's screen and the others' copies throw the pieces alike)
    const E = airframe.matrixWorld.elements
    this.seed = (Math.abs(Math.round(E[12] / 8) * 7919 + Math.round(E[14] / 8) * 104729) % 2147483646) + 1
    const A = airframe.matrixWorld, Ai = new GFX.Matrix4().copy(A).invert()
    const mid = this.at.setFromMatrixPosition(A)
    // the fireballs: the cabin, then each wing's tank
    if (blast) {
      blast(mid.x, mid.y + 0.4, mid.z)
      for (const s of [-1, 1]) { const p = this.v1.set(s * 2.6, 0.9, 0).applyMatrix4(A); blast(p.x, p.y, p.z) }
    }
    // the hull charred first (the pieces mirror its sooted geometry)
    airframe.traverse((o) => {
      const m = o as GFX.Mesh
      if (!m.isMesh || !m.geometry?.attributes?.glow || !m.geometry.attributes.color) return
      // (the colour RGBA or RGB — the model's own is RGBA: its alpha left alone. Linear light: ×0.1 showed as a mid grey
      //  over the white paint, not burnt — 0.03 … 0.09 is soot)
      const g = m.geometry.clone(), ca = g.attributes.color, c = ca.array as Float32Array, st = ca.itemSize
      for (let i = 0; i + 2 < c.length; i += st) {
        const k = 0.03 + 0.06 * ((((i / st) * 2654435761) >>> 0) / 4294967296)   // (patchy soot)
        c[i] *= k; c[i + 1] *= k * 0.95; c[i + 2] *= k * 0.9
      }
      g.attributes.color.needsUpdate = true
      this.clean.set(m, m.geometry)
      m.geometry = g
    })
    for (const names of PIECES) {
      const nodes = names.map((n) => parts.get(n)).filter((o): o is GFX.Object3D => !!o && o.visible && o.scale.x > 0)
      if (!nodes.length) continue
      // its box in the airframe's frame: every mesh of its nodes
      const box = new GFX.Box3()
      const rel = new GFX.Matrix4()
      for (const n of nodes) n.traverse((o) => {
        const m = o as GFX.Mesh
        if (!m.isMesh || !o.visible) return
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        const b = m.geometry.boundingBox!.clone().applyMatrix4(rel.multiplyMatrices(Ai, m.matrixWorld))
        box.union(b)
      })
      if (box.isEmpty()) continue
      const c = box.getCenter(new GFX.Vector3()), half = box.getSize(new GFX.Vector3()).multiplyScalar(0.5)
      half.max(this.v1.set(0.03, 0.03, 0.03))
      const W = new GFX.Matrix4().multiplyMatrices(A, new GFX.Matrix4().makeTranslation(c.x, c.y, c.z)), Wi = new GFX.Matrix4().copy(W).invert()
      const obj = new GFX.Group()
      const p = new GFX.Vector3(), q = new GFX.Quaternion(), s = new GFX.Vector3()
      W.decompose(p, q, s)
      obj.position.copy(p); obj.quaternion.copy(q)
      for (const n of nodes) {
        const copy = mirror(n)
        new GFX.Matrix4().multiplyMatrices(Wi, n.matrixWorld).decompose(copy.position, copy.quaternion, copy.scale)
        obj.add(copy)
        this.hidden.set(n, n.scale.clone())
        n.scale.setScalar(0)
      }
      scene.add(obj)
      // thrown: the plane's way a little, out from the cabin, up; spun
      const out = this.v2.copy(p).sub(mid)
      out.y = 0
      if (out.lengthSq() < 0.01) out.set(this.rnd() - 0.5, 0, this.rnd() - 0.5)
      // (GTA's way: round the wreck, ~5 … 25 m, not over the field)
      // (the plane's own way at most 3 m/s of it — a dive at 50 m/s threw them ~40 m before)
      out.normalize().multiplyScalar(2 + this.rnd() * 4)
      const hv = Math.hypot(vx, vz), kv = Math.min(0.12, 3 / Math.max(hv, 1e-6))
      const v = new GFX.Vector3(vx * kv + out.x, Math.min(2, Math.max(0, vy * 0.1)) + 4 + this.rnd() * 5, vz * kv + out.z)
      const w = new GFX.Vector3((this.rnd() - 0.5) * 12, (this.rnd() - 0.5) * 8, (this.rnd() - 0.5) * 12)
      const thin = half.x <= half.y && half.x <= half.z ? 0 : half.y <= half.z ? 1 : 2
      this.pieces.push({ obj, p: p.clone(), v, q: q.clone(), w, half, thin, rest: false })
    }
    for (const n of STUBS) { const o = parts.get(n); if (o && !o.visible) { o.visible = true; this.shown.push(o) } }
    this.smokeT = SMOKE_T
    this.frame = airframe
    if (!blast) this.settle()
  }

  /** The pieces where they'd have come to rest, at once (a co-op copy first seen wrecked: long down — not burning). */
  settle(): void {
    this.smokeT = 0
    for (let i = 0; i < 1800 && this.pieces.some((d) => !d.rest); i++) this.update(1 / 60)
  }

  /** Each frame: the pieces fall, bounce, slide and lie; the hull burns (`fire`: DamageFx.fire). */
  update(dt: number, fire?: (x: number, y: number, z: number, r: number, flames: number, smoke: number, k: number) => void): void {
    if (!this.blown) return
    for (const d of this.pieces) {
      if (d.rest) continue
      const ax = this.v1.set(1, 0, 0).applyQuaternion(d.q), ay = this.v2.set(0, 1, 0).applyQuaternion(d.q), az = this.v3.set(0, 0, 1).applyQuaternion(d.q)
      const reach = d.half.x * Math.abs(ax.y) + d.half.y * Math.abs(ay.y) + d.half.z * Math.abs(az.y)
      d.v.y -= 9.81 * dt
      d.p.addScaledVector(d.v, dt)
      const wl = d.w.length()
      if (wl > 1e-4) d.q.premultiply(this.qa.setFromAxisAngle(this.v1.copy(d.w).divideScalar(wl), wl * dt)).normalize()
      const floor = this.map.height(d.p.x, d.p.z) + reach
      if (d.p.y <= floor) {
        d.p.y = floor
        d.v.y = d.v.y < -2.5 ? -d.v.y * 0.3 : 0
        // (scraping the ground: slowed hard, its spin taken)
        const sp = Math.hypot(d.v.x, d.v.z), slow = Math.max(0, sp - 8 * dt) / Math.max(sp, 1e-6)
        d.v.x *= slow; d.v.z *= slow
        d.w.multiplyScalar(Math.max(0, 1 - 5 * dt))
        // (over onto its broadest face: its thinnest axis turned to the sky or the ground, whichever is nearer)
        const n = this.v1.set(d.thin === 0 ? 1 : 0, d.thin === 1 ? 1 : 0, d.thin === 2 ? 1 : 0).applyQuaternion(d.q)
        this.qb.setFromUnitVectors(n, this.v2.set(0, Math.sign(n.y) || 1, 0)).multiply(d.q)
        d.q.slerp(this.qb, Math.min(1, dt * 3))
        if (sp < 0.05 && d.w.lengthSq() < 0.01 && Math.abs(n.y) > 0.995 && Math.abs(d.v.y) < 0.01) d.rest = true
      }
      d.obj.position.copy(d.p)
      d.obj.quaternion.copy(d.q)
    }
    // the hull BURNS: the cabin and each wing's root (its tank) in flames under a column of black smoke; then it
    // smoulders — the flames fewer and smaller, the smoke greyer and thinner — and goes out
    if (this.smokeT > 0 && fire && this.frame) {
      this.smokeT -= dt
      const age = SMOKE_T - this.smokeT, k = age < BURN_T ? 1 : Math.max(0, this.smokeT / (SMOKE_T - BURN_T))
      this.fAcc += dt * (age < BURN_T ? 42 : 14 * k)
      this.sAcc += dt * (age < BURN_T ? 14 : 2 + 6 * k)
      const nf = Math.floor(this.fAcc), ns = Math.floor(this.sAcc)
      this.fAcc -= nf; this.sAcc -= ns
      if (nf + ns) {
        const A = this.frame.matrixWorld
        for (let i = 0; i < 3; i++) {
          // (the cabin takes half the fire; the roots the rest)
          const f = i === 0 ? nf - 2 * Math.floor(nf / 4) : Math.floor(nf / 4), m = i === 0 ? ns - 2 * Math.floor(ns / 3) : Math.floor(ns / 3)
          if (!f && !m) continue
          const p = this.v1.set(i === 0 ? 0 : i === 1 ? -1.3 : 1.3, 0.5, i === 0 ? 0.3 : 0).applyMatrix4(A)
          fire(p.x, p.y, p.z, i === 0 ? 1.1 : 0.6, f, m, k)
        }
      }
    }
  }

  /** Mended or towed: the pieces gone, the parts back, the hull clean. */
  clear(): void {
    if (!this.blown) return
    this.blown = false
    for (const d of this.pieces) d.obj.removeFromParent()
    this.pieces.length = 0
    for (const [o, s] of this.hidden) o.scale.copy(s)
    this.hidden.clear()
    for (const [m, g] of this.clean) { m.geometry.dispose(); m.geometry = g }
    this.clean.clear()
    for (const o of this.shown) o.visible = false
    this.shown.length = 0
    this.smokeT = 0
    this.frame = null
  }

  /** A mesh's geometry as the model has it — a charred hull's clean one (Plane.copy shares ours: never the sooted copy,
   *  disposed on clear). */
  geometryOf(m: GFX.Mesh): GFX.BufferGeometry { return this.clean.get(m) ?? m.geometry }

  /** A node's scale as the model has it (a hidden piece's is 0 here — Plane.copy builds the others' planes from ours). */
  scaleOf(o: GFX.Object3D): GFX.Vector3 { return this.hidden.get(o) ?? o.scale }
}

/** A node and its children as new objects sharing their geometry and material (the gfx layer has no clone). */
function mirror(o: GFX.Object3D): GFX.Object3D {
  const m = o as GFX.Mesh
  const n: GFX.Object3D = m.isMesh ? new GFX.Mesh(m.geometry, m.material) : new GFX.Group()
  n.visible = o.visible
  for (const c of o.children) {
    const k = mirror(c)
    k.position.copy(c.position); k.quaternion.copy(c.quaternion); k.scale.copy(c.scale)
    n.add(k)
  }
  return n
}
