import * as GFX from './gfx'
import type { RigPart } from '../assets/loadModels'
const { mergeGeometries } = GFX

/**
 * A CAR'S RIG, POSED AND DRAWN (2026-12-12 — docs/WRECKER.md: the wrecker's boom, its wheel lift, the lift's arms, the
 * winch's drum and cable, the lockers, the beacons): each part of `TruckModel.rig` (wrecker.py's movers, in car space as
 * it stands at rest) given a value — an angle (turn, spin), a distance (slide) — and its transform worked out as the
 * build's own `pose` did: carried by the part it `rides`, a ram's half turned to keep pointing at the other's end, the
 * cable stretched from the drum to the sheave.
 *
 * DRAWN CHEAP: at rest the whole rig is ONE draw (its parts merged as they stand); only while something has moved is
 * each part its own draw on its own matrix (26 on the wrecker) — a parked one costs one draw, as a body part.
 */
export class Rig {
  /** Each part's value: turn / spin an angle (rad), slide a distance (m); 0 is the rest pose. */
  readonly v = new Map<string, number>()
  readonly group = new GFX.Group()
  private readonly by = new Map<string, RigPart>()
  private readonly M = new Map<string, GFX.Matrix4>()
  private readonly done = new Set<string>()
  private readonly meshes: { part: RigPart; mesh: GFX.Mesh }[] = []
  private readonly rest: GFX.Mesh
  private readonly restGeo: GFX.BufferGeometry
  private readonly mA = new GFX.Matrix4()
  private readonly mB = new GFX.Matrix4()
  private readonly qA = new GFX.Quaternion()
  private readonly va = new GFX.Vector3()
  private readonly vb = new GFX.Vector3()
  private readonly vc = new GFX.Vector3()
  private readonly vd = new GFX.Vector3()

  constructor(readonly parts: readonly RigPart[], material: GFX.Material) {
    for (const p of parts) {
      this.by.set(p.name, p)
      this.M.set(p.name, new GFX.Matrix4())
      const m = new GFX.Mesh(p.geo, material)
      m.matrixAutoUpdate = false
      m.frustumCulled = false
      m.visible = false
      this.group.add(m)
      this.meshes.push({ part: p, mesh: m })
    }
    this.restGeo = mergeGeometries(parts.map((p) => p.geo), false)!
    this.restGeo.computeBoundingSphere()
    this.rest = new GFX.Mesh(this.restGeo, material)
    this.group.add(this.rest)
  }

  /** Part `name` (null: none), as last posed (car space). */
  matrix(name: string | null): GFX.Matrix4 | null { return name ? this.M.get(name) ?? null : null }
  part(name: string): RigPart | undefined { return this.by.get(name) }

  /** Every part's transform from the values now; the parts drawn one by one while any is off its rest. */
  pose(): void {
    this.done.clear()
    for (const p of this.parts) this.solve(p)
    let moved = false
    for (const [, x] of this.v) if (Math.abs(x) > 1e-4) { moved = true; break }
    this.rest.visible = !moved
    for (const { part, mesh } of this.meshes) {
      mesh.visible = moved
      if (moved) mesh.matrix.copy(this.M.get(part.name)!)
    }
  }

  /** A point given in part `name`'s rest pose (car space), where it is now (car space). */
  point(name: string, p: readonly number[], out: GFX.Vector3): GFX.Vector3 {
    const M = this.M.get(name)
    out.set(p[0], p[1], p[2])
    return M ? out.applyMatrix4(M) : out
  }

  private solve(p: RigPart): GFX.Matrix4 {
    const M = this.M.get(p.name)!
    if (this.done.has(p.name)) return M
    this.done.add(p.name)
    const ride = p.rides ? this.by.get(p.rides) : undefined
    const mp = ride ? this.solve(ride) : null
    const x = this.v.get(p.name) ?? 0
    if (p.kind === 'turn' || p.kind === 'spin') {
      const [px, py, pz] = p.pivot ?? [0, 0, 0]
      this.va.set(...(p.axis ?? [1, 0, 0]))
      // T(p) R T(−p)
      M.makeTranslation(px, py, pz).multiply(this.mA.makeRotationAxis(this.va, x)).multiply(this.mB.makeTranslation(-px, -py, -pz))
      if (mp) M.premultiply(mp)
    } else if (p.kind === 'slide') {
      const [dx, dy, dz] = p.dir ?? [0, 0, 0]
      M.makeTranslation(dx * x, dy * x, dz * x)
      if (mp) M.premultiply(mp)
    } else {
      // (a ram's half, the cable: its pivot carried by what it rides, its aim by what that rides — turned from where
      //  its aim was to where it is; the cable stretched to fit)
      const pv = p.pivot ?? [0, 0, 0], am = p.aim ?? [0, 0, 0]
      const aimRide = p.aimRides ? this.by.get(p.aimRides) : undefined
      const ma = aimRide ? this.solve(aimRide) : null
      const p1 = this.va.set(pv[0], pv[1], pv[2])
      if (mp) p1.applyMatrix4(mp)
      const q1 = this.vb.set(am[0], am[1], am[2])
      if (ma) q1.applyMatrix4(ma)
      const r0 = this.vc.set(am[0] - pv[0], am[1] - pv[1], am[2] - pv[2])
      const n = this.vd.copy(q1).sub(p1)
      const l0 = r0.length(), l1 = n.length()
      if (l0 < 1e-6 || l1 < 1e-6) { M.identity(); return M }
      r0.multiplyScalar(1 / l0)
      this.qA.setFromUnitVectors(r0, n.clone().multiplyScalar(1 / l1))
      // T(p1) R S T(−pivot) — S: along the rest line, the length's ratio (the cable only)
      M.makeTranslation(-pv[0], -pv[1], -pv[2])
      if (p.kind === 'stretch') {
        const s = l1 / l0 - 1, u = r0, S = this.mA.identity(), e = S.elements
        // (I + (s − 1)·u uᵀ, column-major)
        e[0] += s * u.x * u.x; e[4] += s * u.x * u.y; e[8] += s * u.x * u.z
        e[1] += s * u.y * u.x; e[5] += s * u.y * u.y; e[9] += s * u.y * u.z
        e[2] += s * u.z * u.x; e[6] += s * u.z * u.y; e[10] += s * u.z * u.z
        M.premultiply(S)
      }
      M.premultiply(this.mB.makeRotationFromQuaternion(this.qA))
      M.premultiply(this.mA.makeTranslation(p1.x, p1.y, p1.z))
    }
    return M
  }

  dispose(): void {
    this.group.removeFromParent()
    this.restGeo.dispose()
  }
}
