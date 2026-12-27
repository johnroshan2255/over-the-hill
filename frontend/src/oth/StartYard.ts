import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { Builder, type CullPart, cullHidden, splitMeshes, SURF, woodMaterial } from './Bridges'
import type { Horizon } from './Horizon'
import { partsOn, type PlacedCol } from './IsleBuild'
import { beam, box, C, crate, type Ground, type RGB, shade, V, Z } from './Kit'
import type { MapData } from './MapData'
import type { Tier } from './quality'
import { START_SPOTS } from './start'
import type { TerrainShadow } from './TerrainShadow'

/**
 * THE START'S YARD (2026-12-27 — the user's picture for the car choosing: "make the place match this image; no need of the
 * far hill tower"): on the base of three cars (start.ts `base`) — an open timber WORKSHOP at its left (a bench, a red tool
 * chest, tyres on the wall, a lamp from its beam), a BANNER on its post, heavy rail FENCES with lanterns, a SIGNPOST,
 * chunky grey BOULDERS round the edge. All one mesh (one draw, the landmarks' material), its colliders the landmarks' kind.
 * The yard's frame: x to the right and z toward the chooser's camera, the middle car at 0, 0; the way out is the gap in
 * the far fence. ?yard=0: none of it (the A/B).
 */
const NAVY: RGB = [0.03, 0.045, 0.09], CLOTH: RGB = [0.62, 0.6, 0.54], RED: RGB = [0.45, 0.045, 0.03], LAMP: RGB = [1.0, 0.62, 0.18]
const ROCK: RGB = [0.19, 0.192, 0.205]

export class StartYard {
  readonly group = new GFX.Group()
  readonly colliders: PlacedCol[] = []
  horizon: Horizon | null = null
  private parts: CullPart[] = []
  private readonly reach: number

  constructor(map: MapData, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4, footprint?: GFX.DataTexture) {
    this.reach = tier.rockReach + 150
    const B = START_SPOTS[map.meta.id]?.base
    if (!B) return
    const b = new Builder(0x57a27), part = partsOn(map, b, this.colliders, footprint)
    const rot = B.heading + Math.PI, c = Math.cos(rot), s = Math.sin(rot)
    /** a part at (x, z) of the yard, turned `r` from it */
    const at = (x: number, z: number, r: number, f: Parameters<typeof part>[3]) => part(B.x + x * c + z * s, B.z - x * s + z * c, rot + r, f)

    at(...B.shed, (k) => { workshop(b, k.g); k.clear(0, 0, SHED.w / 2, SHED.d / 2)
      k.col(0, 1.4, -SHED.d / 2, SHED.w / 2, 1.4, 0.12); k.col(-SHED.w / 2, 1.4, 0, 0.12, 1.4, SHED.d / 2)
      k.col(-0.4, 0.5, -SHED.d / 2 + 0.55, 2.9, 0.5, 0.42); k.col(3.05, 0.55, -1.2, 0.5, 0.55, 0.32)
      for (const x of SHED.posts) k.col(x, 1.7, SHED.d / 2 - 0.15, 0.16, 1.7, 0.16) })
    at(-11.2, 4.4, 0.3, (k) => { banner(b, k.g); k.col(0, 2.4, 0, 0.18, 2.4, 0.18) })
    // tyres stacked and leaning by it
    at(-9.4, 2.7, 0, (k) => {
      for (let i = 0; i < 3; i++) tyre(b, V(0.05 * (i % 2), k.g(0, 0) + 0.13 + 0.26 * i, 0), V(0, 1, 0), 0.42, 0.25)
      tyre(b, V(0.95, k.g(0.95, 0.1) + 0.36, 0.1), V(0.3, 0.42, 0.86).normalize(), 0.42, 0.25)
      k.col(0, 0.4, 0, 0.42, 0.4, 0.42); k.col(0.95, 0.35, 0.1, 0.4, 0.35, 0.25)
    })
    // THE FENCES: the camera's left, the right side, the far edge with the way out between
    for (const [pts, lamps] of FENCES) for (let i = 1; i < pts.length; i++) {
      const [x0, z0] = pts[i - 1], [x1, z1] = pts[i], L = Math.hypot(x1 - x0, z1 - z0), r = Math.atan2(-(z1 - z0), x1 - x0)
      at((x0 + x1) / 2, (z0 + z1) / 2, r, (k) => {
        rails(b, L, k.g, i === pts.length - 1)
        k.col(0, 0.6, 0, L / 2, 0.6, 0.12)
        if (lamps.includes(i - 1)) lampPost(b, -L / 2, k.g)
        if (i === pts.length - 1 && lamps.includes(i)) lampPost(b, L / 2, k.g)
      })
    }
    at(9.4, -4.2, -0.25, (k) => { signpost(b, k.g); k.col(0, 1.2, 0, 0.14, 1.2, 0.14) })
    // THE BOULDERS
    BOULDERS.forEach(([x, z, r, h], i) => at(x, z, i * 1.7, (k) => {
      boulder(b, V(0, k.g(0, 0) + h * 0.3, 0), V(r * 1.12, h * 1.15, r * (0.86 + 0.08 * (i % 4))), i + 3)
      if (r > 0.5) k.col(0, h * 0.35, 0, r * 0.72, h * 0.75, r * 0.58)
    }))
    this.parts = splitMeshes(b, [[0, b.count]], woodMaterial(atmos, shadow, tier, farGrid), this.group)
    if (footprint) footprint.needsUpdate = true
  }

  cull(cam?: GFX.Vector3): void {
    cullHidden(this.parts, this.horizon)
    if (cam) for (const p of this.parts) {
      const dx = (p.box.min.x + p.box.max.x) / 2 - cam.x, dz = (p.box.min.z + p.box.max.z) / 2 - cam.z
      if (dx * dx + dz * dz > this.reach * this.reach) p.obj.visible = false
    }
  }
}

const SHED = { w: 8.6, d: 5.4, front: 3.55, back: 2.75, posts: [-4.15, 0.3, 4.15] }
/** x, z of each corner; which of them carry a lantern */
const FENCES: readonly [[number, number][], number[]][] = [
  [[[-9.6, 7.4], [-7.2, 8.6], [-4.7, 9.9]], [1, 2]],
  [[[10.8, 3.6], [10.9, 0.2], [10.2, -3.2], [8.2, -6.4], [6.2, -8.4]], [4]],
  [[[-0.7, -8.7], [-3.8, -8.5], [-6.6, -8]], [0]],
]
/** x, z, half across, half high */
const BOULDERS: readonly [number, number, number, number][] = [
  [-8.9, 9.9, 1.15, 0.9], [-6.0, 11.3, 0.95, 0.6], [-3.6, 10.9, 0.5, 0.34],
  [8.6, 6.4, 0.9, 0.85], [10.0, 5.8, 0.7, 0.6], [7.7, 8.4, 0.9, 0.7], [9.4, 8.6, 1.25, 1.1], [12.0, 5.0, 1.1, 1.0],
  [-14.4, 2.6, 1.8, 1.9], [-13.2, 5.0, 1.1, 1.0], [12.0, -5.4, 1.2, 1.1],
  [3.6, 5.6, 0.2, 0.1], [-1.6, 6.8, 0.26, 0.12], [6.4, 4.4, 0.18, 0.09], [1.2, 7.6, 0.17, 0.08], [-5.6, 5.4, 0.2, 0.1],
]

/** warm sawn timber, its tone its own */
const timber = (b: Builder, k = 1): RGB => shade(b.wood(1), 1.75 * k)
const square = (b: Builder, x: number, z: number, y0: number, y1: number, h: number, c: RGB) => box(b, x, (y0 + y1) / 2, z, h, (y1 - y0) / 2, h, c)

function workshop(b: Builder, g: Ground): void {
  const { w, d, front, back } = SHED, hw = w / 2, hd = d / 2
  const roofY = (z: number) => back + ((z + hd) / d) * (front - back)
  // the posts on their stones, the braces under the beam
  for (const x of SHED.posts) {
    b.setSurf(SURF.stone); box(b, x, g(x, hd) + 0.2, hd - 0.15, 0.3, 0.42, 0.3, shade(C.stone, 0.95 + 0.2 * b.rnd())); b.setSurf(SURF.wood)
    square(b, x, hd - 0.15, 0.6, front - 0.14, 0.14, timber(b))
    for (const sx of [-1, 1]) if (Math.abs(x + sx * 0.9) < hw) beam(b, V(x + sx * 0.1, front - 1.0, hd - 0.15), V(x + sx * 0.85, front - 0.22, hd - 0.15), 0.12, 0.12, timber(b, 0.9))
  }
  for (const x of [-hw + 0.15, hw - 0.15]) square(b, x, -hd + 0.15, -0.4, back - 0.1, 0.13, timber(b, 0.85))
  beam(b, V(-hw - 0.35, front - 0.02, hd - 0.15), V(hw + 0.35, front - 0.02, hd - 0.15), 0.22, 0.26, timber(b, 1.05))
  beam(b, V(-hw - 0.2, back - 0.02, -hd + 0.15), V(hw + 0.2, back - 0.02, -hd + 0.15), 0.2, 0.2, timber(b, 0.85))
  // the rafters, out past the eaves; the roof's boards over them, front to back, each its own tone
  const over = 0.75, z0 = -hd - 0.45, z1 = hd + over
  for (let i = 0; i <= 6; i++) { const x = -hw + 0.1 + (i * (w - 0.2)) / 6; beam(b, V(x, roofY(z0 + 0.1) + 0.2, z0 + 0.1), V(x, roofY(z1 - 0.12) + 0.2, z1 - 0.12), 0.12, 0.18, timber(b, 0.8)) }
  const n = 24, bw = (w + 1.1) / n
  for (let i = 0; i < n; i++) {
    const x = -hw - 0.55 + (i + 0.5) * bw, j = 0.05 * b.rnd()
    beam(b, V(x, roofY(z0) + 0.34 + 0.012 * (i % 2), z0 + j), V(x, roofY(z1) + 0.34 + 0.012 * (i % 2), z1 - j), bw * 0.97, 0.06, timber(b, 0.85 + 0.35 * b.rnd()))
  }
  beam(b, V(-hw - 0.6, roofY(z1) + 0.27, z1 + 0.03), V(hw + 0.6, roofY(z1) + 0.27, z1 + 0.03), 0.06, 0.22, timber(b, 1.15))
  for (const sx of [-1, 1]) beam(b, V(sx * (hw + 0.6), roofY(z0) + 0.27, z0), V(sx * (hw + 0.6), roofY(z1) + 0.27, z1), 0.06, 0.22, timber(b, 1.05))
  // the boarded walls: the back, the left side
  for (let i = 0; i < 12; i++) {
    const y = -0.25 + i * 0.245
    if (y < back - 0.15) box(b, 0, y, -hd + 0.0 + 0.008 * (i % 2), hw - 0.02, 0.118, 0.035, timber(b, 0.6 + 0.2 * b.rnd()))
    // (the side's cut to the roof's slope)
    const zs = Math.max(-hd, y + 0.14 > back ? -hd + ((y + 0.14 - back) / (front - back)) * d : -hd)
    if (zs < hd - 0.6) box(b, -hw + 0.008 * (i % 2), y, (zs + hd - 0.3) / 2 + 0.02, 0.035, 0.118, (hd - 0.34 - zs) / 2, timber(b, 0.65 + 0.2 * b.rnd()))
  }
  // THE BENCH along the back: its slab, legs, a shelf; what's on it
  const bz = -hd + 0.55
  box(b, -0.4, 0.94, bz, 2.9, 0.055, 0.4, timber(b, 1.0))
  for (const x of [-3.1, -0.4, 2.3]) for (const z of [-0.28, 0.28]) square(b, x, bz + z, -0.05, 0.88, 0.06, timber(b, 0.8))
  box(b, -0.4, 0.34, bz, 2.8, 0.03, 0.34, timber(b, 0.7))
  crate(b, -2.5, 0.37, bz, 0.1, 0.4); crate(b, -1.5, 0.37, bz + 0.02, -0.08, 0.36)
  b.setSurf(SURF.metal)
  box(b, 0.1, 0.56, bz, 0.26, 0.19, 0.2, [0.08, 0.16, 0.12]); box(b, 1.3, 0.53, bz, 0.34, 0.16, 0.22, C.steel)
  box(b, 1.7, 1.1, bz + 0.18, 0.13, 0.1, 0.16, [0.1, 0.17, 0.26]); box(b, 1.7, 1.24, bz + 0.22, 0.09, 0.05, 0.2, C.steel)
  for (const [x, h, k] of [[-2.9, 0.16, 0], [-2.6, 0.12, 1], [-2.25, 0.2, 2], [-0.6, 0.13, 1], [-0.25, 0.17, 0]] as const) b.log(V(x, 0.995, bz - 0.12), V(x, 0.995 + h * 1.6, bz - 0.12), 0.085, ([[0.35, 0.05, 0.03], [0.42, 0.3, 0.06], [0.1, 0.18, 0.22]] as RGB[])[k])
  box(b, -1.4, 1.1, bz + 0.05, 0.3, 0.1, 0.16, RED); box(b, -1.4, 1.23, bz + 0.05, 0.12, 0.02, 0.025, C.steel)
  // the tools on their board, a shelf over it
  b.setSurf(SURF.wood)
  box(b, -0.6, 1.72, -hd + 0.075, 1.5, 0.4, 0.02, timber(b, 1.0))
  b.setSurf(SURF.metal)
  for (let i = 0; i < 9; i++) { const x = -1.9 + i * 0.32, L = 0.13 + 0.12 * ((i * 7) % 5) / 4; box(b, x, 1.82 - L * 0.5, -hd + 0.115, 0.018, L, 0.012, C.steel); box(b, x, 1.84, -hd + 0.118, 0.05, 0.035, 0.016, i % 3 ? C.steel : RED) }
  // tyres hung on the wall, one stacked pair in the corner
  tyre(b, V(1.75, 1.85, -hd + 0.2), Z, 0.38, 0.22); tyre(b, V(2.65, 1.85, -hd + 0.2), Z, 0.38, 0.22)
  tyre(b, V(-hw + 0.72, 0.1, 1.0), V(0, 1, 0), 0.42, 0.25); tyre(b, V(-hw + 0.75, 0.36, 1.02), V(0, 1, 0), 0.42, 0.25)
  // THE RED TOOL CHEST on its wheels
  const cx = 3.05, cz = -1.2
  b.setSurf(SURF.metal)
  box(b, cx, 0.62, cz, 0.46, 0.46, 0.28, RED); box(b, cx, 1.12, cz, 0.42, 0.03, 0.25, shade(RED, 0.7))
  for (let i = 0; i < 5; i++) { box(b, cx, 0.27 + i * 0.175, cz + 0.29, 0.42, 0.075, 0.012, shade(RED, 1.15)); box(b, cx, 0.305 + i * 0.175, cz + 0.312, 0.24, 0.012, 0.014, [0.5, 0.5, 0.52]) }
  b.setSurf(SURF.plain)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.log(V(cx + sx * 0.36 - 0.03, 0.08, cz + sz * 0.2), V(cx + sx * 0.36 + 0.03, 0.08, cz + sz * 0.2), 0.08, C.rubber)
  b.setSurf(SURF.wood)
  // THE LAMP under the front beam, one more over the bench
  b.setSurf(SURF.metal); b.log(V(-1.9, front - 0.7, hd - 0.15), V(-1.9, front - 0.1, hd - 0.15), 0.014, C.steel); b.log(V(-0.6, 2.46, -0.9), V(-0.6, 3.0, -0.9), 0.012, C.steel); b.setSurf(SURF.wood)
  lampBox(b, -1.9, front - 1.05, hd - 0.15, 1); lampBox(b, -0.6, 2.12, -0.9, 0.9)
}

/** A LANTERN, its middle at y: a foot, a lit glass in four bars, a peaked cap. Burns day and night. */
function lampBox(b: Builder, x: number, y: number, z: number, k: number): void {
  const iron: RGB = [0.05, 0.045, 0.045]
  b.setSurf(SURF.lamp); box(b, x, y, z, 0.1 * k, 0.17 * k, 0.1 * k, LAMP)
  b.setSurf(SURF.metal)
  box(b, x, y - 0.2 * k, z, 0.15 * k, 0.03 * k, 0.15 * k, iron)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, x + sx * 0.115 * k, y, z + sz * 0.115 * k, 0.014 * k, 0.175 * k, 0.014 * k, iron)
  box(b, x, y + 0.2 * k, z, 0.17 * k, 0.028 * k, 0.17 * k, iron); box(b, x, y + 0.26 * k, z, 0.11 * k, 0.032 * k, 0.11 * k, iron); box(b, x, y + 0.32 * k, z, 0.05 * k, 0.028 * k, 0.05 * k, iron)
  b.setSurf(SURF.wood)
}
/** A lantern on a fence's own post */
function lampPost(b: Builder, x: number, g: Ground): void {
  const y = g(x, 0) + 1.42
  box(b, x, y, 0, 0.22, 0.04, 0.22, timber(b, 1.15))
  lampBox(b, x, y + 0.24, 0, 0.95)
}
/** A length of heavy rail fence along x, −L/2 … L/2: square posts, two flat rails on their near side. */
function rails(b: Builder, L: number, g: Ground, last: boolean): void {
  const n = Math.max(1, Math.round(L / 2.6))
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + (i * L) / n, y = g(x, 0)
    if (i < n || last) { square(b, x, 0, y - 0.5, y + 1.3, 0.115, timber(b, 0.95)); box(b, x, y + 1.33, 0, 0.15, 0.035, 0.15, timber(b, 1.15)) }
    if (i === n) continue
    const x2 = x + L / n, y2 = g(x2, 0)
    for (const h of [0.48, 0.98]) beam(b, V(x - 0.06, y + h + 0.02 * b.rnd(), 0.15), V(x2 + 0.06, y2 + h + 0.02 * b.rnd(), 0.152), 0.07, 0.2, timber(b, 1 + 0.2 * b.rnd()))
  }
}

/** Three arrow boards on a post. */
function signpost(b: Builder, g: Ground): void {
  const y = g(0, 0)
  square(b, 0, 0, y - 0.5, y + 2.75, 0.1, timber(b, 0.9))
  for (const [h, dir, r, L] of [[2.35, 1, 0.15, 0.78], [1.85, -1, -0.12, 0.85], [1.38, 1, 0.3, 0.7]] as const) {
    const col = timber(b, 1.25), cr = Math.cos(r), sr = Math.sin(r), hh = 0.17, t = 0.03
    // (the board and its point, one outline pushed out)
    const o: [number, number][] = [[-L * 0.6, -hh], [L * 0.75, -hh], [L, 0], [L * 0.75, hh], [-L * 0.6, hh]].map(([x, yy]) => [x * dir, yy])
    if (dir < 0) o.reverse()
    const P = (i: number, z: number) => { const [x, yy] = o[i % 5], zz = 0.14 + z; return V(x * cr + zz * sr, y + h + yy, -x * sr + zz * cr) }
    for (let i = 1; i < 4; i++) { b.tri(P(0, t), P(i, t), P(i + 1, t), col); b.tri(P(0, -t), P(i + 1, -t), P(i, -t), shade(col, 0.8)) }
    for (let i = 0; i < 5; i++) b.quad(P(i, -t), P(i + 1, -t), P(i + 1, t), P(i, t), shade(col, 0.85))
  }
}

/** THE BANNER: a tall post, its arm, a navy cloth with two white peaks and the name under them. */
function banner(b: Builder, g: Ground): void {
  const y = g(0, 0)
  square(b, 0, 0, y - 0.6, y + 5.2, 0.15, timber(b, 1)); box(b, 0, y + 5.24, 0, 0.19, 0.04, 0.19, timber(b, 1.2))
  beam(b, V(-0.45, y + 4.85, 0), V(2.45, y + 4.85, 0), 0.17, 0.2, timber(b, 1.1))
  beam(b, V(0.1, y + 4.0, 0), V(0.75, y + 4.76, 0), 0.11, 0.11, timber(b, 0.9))
  const x0 = 0.42, x1 = 2.22, top = y + 4.62, bot = y + 1.75, cx = (x0 + x1) / 2
  b.setSurf(SURF.metal)
  for (const x of [x0 + 0.15, cx, x1 - 0.15]) b.log(V(x, top - 0.02, 0), V(x, top + 0.16, 0), 0.012, C.steel)
  b.setSurf(SURF.wood); b.log(V(x0 - 0.06, top, 0), V(x1 + 0.06, top, 0), 0.035, timber(b, 1.1))
  b.setSurf(SURF.fabric)
  box(b, cx, (top + bot) / 2, 0, (x1 - x0) / 2, (top - bot) / 2, 0.016, NAVY)
  for (const f of [0.024, -0.024]) {
    // (a stroke on the cloth's face: read from the front, and from behind)
    const line = (ax: number, ay: number, bx: number, by: number, w: number, lift = 0) => { const m = f > 0 ? 1 : -1; beam(b, V(cx + ax * m, ay, f + Math.sign(f) * lift), V(cx + bx * m, by, f + Math.sign(f) * lift), 0.008, w, CLOTH, new GFX.Vector3(-(by - ay), (bx - ax) * m, 0).normalize()) }
    const my = y + 3.25
    const peaks: [number, number][] = [[-0.68, 0], [-0.2, 0.72], [0.06, 0.34], [0.26, 0.56], [0.68, 0]]
    peaks.slice(1).forEach((p, i) => line(peaks[i][0], my + peaks[i][1], p[0], my + p[1], 0.085, 0.002 * (i % 2)))
    const snow: [number, number][] = [[-0.38, 0.33], [-0.24, 0.22], [-0.14, 0.36], [-0.02, 0.2]]
    snow.slice(1).forEach((p, i) => line(snow[i][0], my + snow[i][1], p[0], my + p[1], 0.05, 0.005 + 0.002 * (i % 2)))
    const word = 'OVERLANDER', lw = 0.105, gap = 0.043, W0 = -(word.length * lw + (word.length - 1) * gap) / 2
    ;[...word].forEach((ch, i) => LETTERS[ch].forEach(([ax, ay, bx, by], j) => line(W0 + i * (lw + gap) + ax * lw, my - 0.44 + ay * 0.2, W0 + i * (lw + gap) + bx * lw, my - 0.44 + by * 0.2, 0.028, 0.002 * (j % 3))))
  }
  b.setSurf(SURF.wood)
}
/** letters as strokes in a 1 × 1 cell */
const LETTERS: Record<string, [number, number, number, number][]> = {
  O: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]], V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]], E: [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0.5, 0.8, 0.5], [0, 0, 1, 0]],
  R: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0.5], [1, 0.5, 0, 0.5], [0.4, 0.5, 1, 0]], L: [[0, 1, 0, 0], [0, 0, 1, 0]], A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.22, 0.35, 0.78, 0.35]],
  N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]], D: [[0, 0, 0, 1], [0, 1, 0.7, 1], [0.7, 1, 1, 0.7], [1, 0.7, 1, 0.3], [1, 0.3, 0.7, 0], [0.7, 0, 0, 0]],
}

/** A TYRE with its hole: middle c, its axle along `ax`, r out, w wide. */
function tyre(b: Builder, c: GFX.Vector3, ax: GFX.Vector3, r: number, w: number): void {
  const S = 16, u = new GFX.Vector3().crossVectors(ax, Math.abs(ax.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), v = new GFX.Vector3().crossVectors(ax, u)
  const prof: [number, number][] = [[r * 0.58, -w * 0.4], [r * 0.86, -w * 0.5], [r, -w * 0.34], [r, w * 0.34], [r * 0.86, w * 0.5], [r * 0.58, w * 0.4]]
  const P = (i: number, k: number) => { const a = ((k % S) / S) * Math.PI * 2, [q, h] = prof[i % prof.length]; return c.clone().addScaledVector(ax, h).addScaledVector(u, Math.cos(a) * q).addScaledVector(v, Math.sin(a) * q) }
  b.setSurf(SURF.plain)
  for (let k = 0; k < S; k++) for (let i = 0; i < prof.length; i++) b.quad(P(i, k), P(i, k + 1), P(i + 1, k + 1), P(i + 1, k), shade(C.rubber, i === 2 ? (k % 2 ? 0.8 : 1.5) : 1.1))
  b.setSurf(SURF.wood)
}

/** The unit ball every boulder is pushed out of, its corners shared: made once a detail. */
const BALLS: Record<number, { pts: GFX.Vector3[]; ix: number[] }> = {}
function ball(detail: number): { pts: GFX.Vector3[]; ix: number[] } {
  if (BALLS[detail]) return BALLS[detail]
  const src = new GFX.IcosahedronGeometry(1, detail).toNonIndexed().getAttribute('position'), ids = new Map<number, number>(), pts: GFX.Vector3[] = [], ix: number[] = []
  const q = (v: number) => Math.round((v + 1) * 2000)
  for (let i = 0; i < src.count; i++) {
    const p = V(src.getX(i), src.getY(i), src.getZ(i)).normalize(), key = (q(p.x) * 4096 + q(p.y)) * 4096 + q(p.z)
    let id = ids.get(key)
    if (id === undefined) { id = pts.length; ids.set(key, id); pts.push(p) }
    ix.push(id)
  }
  return (BALLS[detail] = { pts, ix })
}
/** A BOULDER as in the user's picture (not a pebble): a chunky block of flat broken faces — a tilted top, five or six steep
 *  sides, a few knocked-off corners — met in soft worn edges, its top pale, its sides darker, each face its own tone. The
 *  faces are planes; the surface the smooth meeting of them (a high power norm), its normal exact: flat on a face, turning
 *  only over the edge. */
function boulder(b: Builder, c: GFX.Vector3, half: GFX.Vector3, seed: number): void {
  let q = (seed * 2654435761) >>> 0
  const rnd = () => ((q = (Math.imul(q ^ (q >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const F: { n: GFX.Vector3; d: number; t: number }[] = []
  const face = (a: number, up: number, d: number) => F.push({ n: V(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)), d, t: 0.86 + 0.28 * rnd() })
  const a0 = rnd() * 6.283, sides = 5 + (seed % 2)
  face(a0 + 1, 1.25 + 0.15 * rnd(), 0.66 + 0.08 * rnd())
  for (let i = 0; i < sides; i++) face(a0 + ((i + 0.5 * (rnd() - 0.5)) * 6.283) / sides, 0.1 + 0.3 * rnd(), 0.72 + 0.16 * rnd())
  for (let i = 0; i < 4; i++) face(a0 + 0.6 + ((i + 0.6 * rnd()) * 6.283) / 4, 0.62 + 0.3 * rnd(), 0.76 + 0.1 * rnd())
  face(0, -1.57, 0.7)
  const big = half.x > 0.5, K = big ? 22 : 12
  const { pts, ix } = ball(big ? 5 : 1), pos: number[] = [], nor: number[] = [], col: number[] = [], tone = 0.95 + 0.12 * rnd(), n = V(0, 0, 0)
  for (const p of pts) {
    let sum = 0, t = 0
    n.set(0, 0, 0)
    for (const f of F) { const u = Math.max(0, p.dot(f.n)) / f.d, w = u ** K; sum += w; t += w * f.t; n.addScaledVector(f.n, w / f.d) }
    const r = sum ** (-1 / K)
    n.set(n.x / half.x, n.y / half.y, n.z / half.z).normalize()
    const k = tone * (t / sum) * (0.72 + 0.5 * Math.max(0, n.y))
    pos.push(c.x + p.x * r * half.x, c.y + p.y * r * half.y, c.z + p.z * r * half.z); nor.push(n.x, n.y, n.z); col.push(ROCK[0] * k, ROCK[1] * k, ROCK[2] * k)
  }
  b.setSurf(SURF.stone)
  b.raw(pos, nor, col, ix)
  b.setSurf(SURF.wood)
}
