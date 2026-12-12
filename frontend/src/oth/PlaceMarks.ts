import * as GFX from './gfx'
import type { Horizon } from './Horizon'
import type { Landmark, MapData } from './MapData'
import type { Landmarks } from './Landmarks'
import { markerMaterial, markerMesh } from './Marker'

/**
 * THE PLACES' CIRCLES (2026-12-10 — the user: "add a yellow circle … like we have in garage, and do that in all the
 * places we discover, so to discover you need to go into that circle"). Every place still to be found — a cabin, a
 * ruin, a camp, a lookout, a Wardens' site, an airstrip… (Landmarks.list; not a repair shop: its garage has its own
 * circle; not a region's tower: climbed — Climb.ts) — has the garage's yellow circle (Marker.ts) standing at it, and is
 * FOUND WHEN YOU ARE IN IT — in the car (its middle) or on foot, checked every frame (a car at 70 km/h crosses it in
 * 0.4 s). Found, it goes. `?placemarks=0`: none — found by coming within 40 m, as before.
 *
 *  WHERE. Settled when you first come within SETTLE m (the outland's woods are planted as you drive): of the points on
 *  rings round the place's middle (its pad's radius × 0, 0.35 … 1.2, and 5 … 32 m past it — a beacon on its knoll; 12 a ring, turned by the
 *  place's id), the best one where the circle stands whole — on dry ground, level within 1 m across, no trunk, boulder
 *  or building in it (the place's own boxes — Landmarks.colliders; within NEAR_SURE m again, every box the physics
 *  holds, the yards' props too: it may move a little then, never after). Best: the nearest the middle, and near a
 *  track (the car comes to it). Nowhere: no circle — that place is found by coming within 40 m (a dock's on the water).
 *  THE COST. One circle drawn for each unfound place within SHOW m (one, two at most, mostly none) — ~290 triangles, a
 *  draw; a list of ~200 places looked through twice a second; a place settled once, a few ms.
 */
export const PLACE_MARK = { r: 3.5, h: 1.6 } as const
const SETTLE = 320, NEAR_SURE = 60, SHOW = 300, HIDE = 340

export interface PlaceMarksHost {
  scene: GFX.Scene
  map: () => MapData
  landmarks: () => Landmarks
  horizon: () => Horizon
  /** where the player is: the car's middle, or you on foot */
  pos: () => { x: number; y: number; z: number }
  /** nothing found, no circle drawn: the title, the film, a garage, the free camera… */
  idle: () => boolean
  /** a place found only by climbing (a region's tower) */
  climbed: (l: Landmark) => boolean
  /** the trunks and the boulders within r of (x, z): x, z pairs (gathered once a settle — each look over the whole map
   *  for every spot tried was 65 ms) */
  near: (x: number, z: number, r: number, trees: number[], rocks: number[]) => void
  /** no box of the physics (buildings, the yards' props) in the way of a box there */
  boxFree: (x: number, z: number, rot: number, hx: number, hz: number, hy: number) => boolean
}

interface Mark { x: number; y: number; z: number; sure: boolean; mesh: GFX.Mesh | null }

export class PlaceMarks {
  /** each place's circle once settled (null: nowhere for one — found by coming near) */
  readonly marks = new Map<number, Mark | null>()
  private readonly mat = markerMaterial().mat
  private readonly sphere = new GFX.Sphere(new GFX.Vector3(), PLACE_MARK.r + 0.3)
  private shown: { l: Landmark; m: Mark }[] = []
  private t = 0
  private lm: Landmarks | null = null
  /** (the harness) ms the last settle took */
  settleMs = 0

  constructor(private readonly h: PlaceMarksHost) {}

  /** A place with a circle — found only by going into it (Landmarks.byCircle). Not settled yet: it will be (SETTLE m out,
   *  before its old 40 m) — so yes. */
  has(l: Landmark): boolean {
    if ((l.kind === 'shop' || l.kind === 'fuel') || this.h.climbed(l)) return false
    const m = this.marks.get(l.id)
    return m !== null
  }

  /** Where the circle of `l` stands — the best spot, or null. `sure`: the physics' boxes looked at too. */
  private settle(l: Landmark, sure: boolean): Mark | null {
    const t0 = performance.now(), map = this.h.map(), lm = this.h.landmarks(), R = PLACE_MARK.r
    const far = l.r * 1.2 + 32 + R + 1, trees: number[] = [], rocks: number[] = []
    this.h.near(l.x, l.z, far, trees, rocks)
    const near = (a: number[], x: number, z: number, r: number) => { for (let i = 0; i < a.length; i += 2) if ((a[i] - x) ** 2 + (a[i + 1] - z) ** 2 < r * r) return true; return false }
    const boxes = lm.colliders.filter((c) => !c.ground && Math.abs(c.c.x - l.x) < l.r + 40 && Math.abs(c.c.z - l.z) < l.r + 40)
    const inv = new GFX.Quaternion(), v = new GFX.Vector3()
    const clearOfBoxes = (x: number, z: number) => {
      for (const c of boxes) {
        v.set(x - c.c.x, 0, z - c.c.z).applyQuaternion(inv.copy(c.q).invert())
        if (Math.abs(v.x) < c.h.x + R && Math.abs(v.z) < c.h.z + R) return false
      }
      return true
    }
    let tol = 1
    const ok = (x: number, z: number): boolean => {
      if (Math.abs(x) > map.play - 60 || Math.abs(z) > map.play - 60) return false
      const y = map.height(x, z), w = map.waterLevel(x, z)
      if ((w !== null && y < w + 0.4) || map.lakeShore(x, z, y, 0.4)) return false
      // (level across: the ring's points within 1 m of each other, none in water)
      let lo = y, hi = y
      for (let k = 0; k < 8; k++) {
        const px = x + Math.cos(k * 0.785) * R, pz = z + Math.sin(k * 0.785) * R, py = map.height(px, pz), pw = map.waterLevel(px, pz)
        if (pw !== null && py < pw + 0.3) return false
        lo = Math.min(lo, py); hi = Math.max(hi, py)
      }
      if (hi - lo > tol) return false
      if (near(trees, x, z, R + 0.6) || near(rocks, x, z, R + 0.4) || !clearOfBoxes(x, z)) return false
      if (sure && !this.h.boxFree(x, z, 0, R * 0.75, R * 0.75, 1)) return false
      return true
    }
    let best: Mark | null = null, bs = Infinity
    const turn = (l.id * 2.399963) % (Math.PI * 2)
    // (level within 1 m across the circle; none so: within 1.8 — ~15°, a beacon's knoll)
    for (tol of [1, 1.8]) {
    if (best) break
    for (const f of [0, 0.35, 0.6, 0.85, 1, 1.2]) for (const add of f === 1.2 ? [0, 5, 10, 16, 24, 32] : [0]) {
      const d = l.r * f + add, n = d < 0.5 ? 1 : 12
      for (let i = 0; i < n; i++) {
        const a = turn + (i / n) * Math.PI * 2, x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d
        // (the nearer the middle the better — and the nearer a track: the car comes to it)
        const score = d + 0.35 * Math.min(25, map.trackDist(x, z), map.trailDist(x, z))
        if (score >= bs || !ok(x, z)) continue
        bs = score
        best = { x, y: map.height(x, z), z, sure, mesh: null }
      }
    }
    }
    this.settleMs = performance.now() - t0
    return best
  }

  private show(m: Mark): void {
    const map = this.h.map()
    m.mesh = markerMesh(m.x, m.z, PLACE_MARK.r, PLACE_MARK.h, (x, z) => map.height(x, z), this.mat)
    this.h.scene.add(m.mesh)
  }
  private hide(m: Mark): void {
    if (!m.mesh) return
    m.mesh.removeFromParent(); m.mesh.geometry.dispose(); m.mesh = null
  }

  /** Each frame: twice a second the places round the player settled, their circles made or freed; every frame the
   *  circles drawn culled, and the one you're in found. */
  update(dt: number, view: GFX.Frustum): void {
    const h = this.h, lm = h.landmarks()
    // (another world: its own places — the old circles gone)
    if (lm !== this.lm) {
      for (const { m } of this.shown) this.hide(m)
      this.shown = []; this.marks.clear(); this.lm = lm
      lm.byCircle = (l) => this.has(l)
    }
    const p = h.pos(), idle = h.idle()
    if ((this.t -= dt) <= 0) {
      this.t = 0.5
      let settled = false
      const keep: { l: Landmark; m: Mark }[] = []
      for (const l of lm.list) {
        if (lm.found.has(l.id) || (l.kind === 'shop' || l.kind === 'fuel') || h.climbed(l)) continue
        const d = Math.hypot(l.x - p.x, l.z - p.z)
        let m = this.marks.get(l.id)
        // (one settle a look round: never a stall of many at once)
        if (m === undefined) { if (d < SETTLE && !settled && !idle) { m = this.settle(l, false); this.marks.set(l.id, m); settled = true } else continue }
        if (!m) continue
        if (!m.sure && Math.hypot(m.x - p.x, m.z - p.z) < NEAR_SURE && !settled && !idle) {
          const n = this.settle(l, true)
          settled = true
          this.hide(m)
          this.marks.set(l.id, n)
          if (!n) continue
          m = n
        }
        const dm = Math.hypot(m.x - p.x, m.z - p.z)
        if (dm < SHOW && !m.mesh) this.show(m)
        else if (dm > HIDE && m.mesh) this.hide(m)
        if (m.mesh) keep.push({ l, m })
      }
      // (found meanwhile — by a friend, a tower: its circle gone)
      for (const s of this.shown) if (!keep.includes(s) && s.m.mesh && lm.found.has(s.l.id)) this.hide(s.m)
      this.shown = keep
    }
    const hz = h.horizon(), R = PLACE_MARK.r
    for (const s of this.shown) {
      const m = s.m
      if (!m.mesh) continue
      if (lm.found.has(s.l.id)) { this.hide(m); continue }
      // FOUND: in the circle
      if (!idle && (m.x - p.x) ** 2 + (m.z - p.z) ** 2 < (R + 0.3) ** 2 && Math.abs(p.y - m.y) < 4) { lm.discover(s.l); this.hide(m); continue }
      this.sphere.center.set(m.x, m.y + 0.8, m.z)
      m.mesh.visible = !idle && view.intersectsSphere(this.sphere) && !hz.hidden(m.x - R, m.z - R, m.x + R, m.z + R, m.y + 1.6)
    }
  }
}
