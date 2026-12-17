import * as GFX from './gfx'
import type { Seat } from './benchSeats'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import { Builder, type CullPart, cullHidden, splitMeshes, SURF, woodMaterial } from './Bridges'
import type { Horizon } from './Horizon'
import type { LandmarkCollider } from './Landmarks'
import { lakeOff, type MapData, type OutPlace } from './MapData'
import type { Tier } from './quality'
import type { TerrainShadow } from './TerrainShadow'
import { gameParams } from '../settings'
import { createLeafTexture, LEAF_GLSL } from './leafTexture'
import { PLANT_VALUE_GLSL } from './paint'
import { buildWorldTree } from './WorldTree'
import { buildGrove, type Grove } from './Grove'

/**
 * THE WILDS' WONDERS (2026-11-11, the user: "a world tree … natural beautiful places … adventure and natural beauty
 * mixed" — meta.outland.places, scripts/oth/wilds.py, which shaped the ground under each and brought a road to it):
 *
 *   THE WORLD TREE   on its knoll in the quiet basin: a trunk 150 m tall, seven buttresses running down into seven
 *                    ROOTS that lie along the ridges the land was given for them (a car can climb over them: they are
 *                    ground to its wheels), a ring of great boughs and a leader, a crown of leaf masses 190 m across
 *                    — green, gold where the light takes it — and small pale lights in it that never go out.
 *                    (2026-12-10: drawn as a TREE — WorldTree.ts: a smooth fluted trunk, limbs forking into
 *                    every leaf mass, a crown of lobes; what's below in `worldTree` is the one before, ?wtree=old)
 *   THE GIANT'S GATE a stone arch standing over a road (the road runs through it), a few needles of the same rock
 *                    beside it.
 *
 *   THE LAKES        (meta.outland.lakes) the valley's own still water — Water.poolMaterial — over each bowl wilds.py
 *                    dug: a sheet at the lake's level, its depth at every corner the ground's (so the shore is where
 *                    the land comes up through it).
 *   (THE RALLY STAGES — start / finish gates, marker posts, bend boards, the clock — were here 2026-11-11 and taken
 *                    out 2026-11-12: the user wanted dirt roads, "not a racing thing". The roads stay; the mud
 *                    on them is MapData.findMires.)
 *
 * (The crater, the mesa, the peaks and the views are the land's own shape: nothing to draw.) Built here, once, with the
 * landmarks' Builder — flat facets, a colour each, the landmarks' material (this world's light, shadow and haze): a
 * mesh a wonder, ~7 k triangles for the tree and ~1.5 k for the gate, drawn when in view and not behind the hills.
 */
type V3 = GFX.Vector3
const v3 = (x: number, y: number, z: number) => new GFX.Vector3(x, y, z)
type RGB = [number, number, number]
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k]

/** A quad whose front faces away from `centre`. */
function quadOut(b: Builder, p0: V3, p1: V3, p2: V3, p3: V3, centre: V3, col: RGB): void {
  const n = new GFX.Vector3().subVectors(p1, p0).cross(new GFX.Vector3().subVectors(p3, p0))
  if (n.dot(new GFX.Vector3().subVectors(p0, centre)) >= 0) { b.tri(p0, p1, p2, col); b.tri(p0, p2, p3, col) } else { b.tri(p0, p2, p1, col); b.tri(p0, p3, p2, col) }
}

/** A LIMB: a tube along `path`, `sides` round, its radius at each point `radii` (× `shape(k, angle)` — a buttress, a
 *  rock's bulge), each facet its own colour `colour(k / (n − 1), angle)`; capped at its far end. */
function limb(b: Builder, path: V3[], radii: number[], sides: number, colour: (t: number, a: number) => RGB, shape?: (k: number, a: number) => number): void {
  const n = path.length, rings: V3[][] = []
  let ref = v3(0, 1, 0)
  for (let k = 0; k < n; k++) {
    const t = new GFX.Vector3().subVectors(path[Math.min(n - 1, k + 1)], path[Math.max(0, k - 1)]).normalize()
    if (Math.abs(t.dot(ref)) > 0.95) ref = v3(1, 0, 0)
    const u = new GFX.Vector3().crossVectors(ref, t).normalize(), w = new GFX.Vector3().crossVectors(t, u).normalize()
    ref = w.clone()                                   // (the frame carried along: no twist where the limb turns)
    const ring: V3[] = []
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, r = radii[k] * (shape ? shape(k, a) : 1)
      ring.push(v3(path[k].x + (u.x * Math.cos(a) + w.x * Math.sin(a)) * r, path[k].y + (u.y * Math.cos(a) + w.y * Math.sin(a)) * r, path[k].z + (u.z * Math.cos(a) + w.z * Math.sin(a)) * r))
    }
    rings.push(ring)
  }
  for (let k = 0; k + 1 < n; k++) for (let s = 0; s < sides; s++) {
    const s1 = (s + 1) % sides, c = new GFX.Vector3().addVectors(path[k], path[k + 1]).multiplyScalar(0.5)
    quadOut(b, rings[k][s], rings[k][s1], rings[k + 1][s1], rings[k + 1][s], c, colour((k + 0.5) / (n - 1), ((s + 0.5) / sides) * Math.PI * 2))
  }
  const end = rings[n - 1], tip = path[n - 1], back = path[n - 2]
  for (let s = 0; s < sides; s++) { const p0 = end[s], p1 = end[(s + 1) % sides]; quadOut(b, p0, p1, tip, tip, back, colour(1, 0)) }
}

/** An icosphere's faces, subdivided once (80 triangles): the leaf masses' and the boulders' base shape. */
const ICO: [V3, V3, V3][] = (() => {
  const t = (1 + Math.sqrt(5)) / 2
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(([x, y, z]) => v3(x, y, z).normalize())
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  const out: [V3, V3, V3][] = []
  for (const [a, c, d] of F) {
    const A = V[a], B = V[c], C = V[d], ab = A.clone().add(B).normalize(), bc = B.clone().add(C).normalize(), ca = C.clone().add(A).normalize()
    out.push([A, ab, ca], [B, bc, ab], [C, ca, bc], [ab, bc, ca])
  }
  return out
})()
/** A LUMP: a faceted, uneven ball at c — radii rx (across) and ry (up), each corner pushed in or out by its own
 *  amount (the same for a corner shared by faces: no cracks), each facet coloured by `colour(its normal's up, rnd)`. */
function lump(b: Builder, c: V3, rx: number, ry: number, rough: number, seed: number, colour: (up: number, r: number) => RGB): void {
  const h = (p: V3) => { const s = Math.sin(p.x * 127.1 + p.y * 311.7 + p.z * 74.7 + seed * 13.37) * 43758.5453; return s - Math.floor(s) }
  const at = (p: V3) => { const k = 1 + (h(p) - 0.5) * 2 * rough; return v3(c.x + p.x * rx * k, c.y + p.y * ry * k, c.z + p.z * rx * k) }
  for (const [A, B, C] of ICO) {
    const p0 = at(A), p1 = at(B), p2 = at(C)
    const n = new GFX.Vector3().subVectors(p1, p0).cross(new GFX.Vector3().subVectors(p2, p0)).normalize()
    const out = n.dot(new GFX.Vector3().subVectors(p0, c)) >= 0
    b.tri(p0, out ? p1 : p2, out ? p2 : p1, colour(out ? n.y : -n.y, h(A.clone().add(B).add(C))))
  }
}

/** how many times the old World Tree threw the builder's dice (worldTree, ?wtree=old — counted there) */
const WT_OLD_THROWS = 2994

export class Wonders {
  readonly group = new GFX.Group()
  /** What a car runs into / over (boxes; `ground`: the wheels climb it) — joined to the landmarks' (World.ts). */
  readonly colliders: LandmarkCollider[] = []
  /** the lookouts' benches (Benches.ts): joined to the landmarks' seats (World) */
  readonly seats: Seat[] = []
  horizon: Horizon | null = null
  private readonly parts: CullPart[] = []
  private readonly mat: GFX.ShaderMaterial | null = null
  /** The World Tree's falling leaves (one draw, moved in the vertex shader): shown from within `r` of it. */
  private leaves: { mesh: GFX.Mesh; c: V3; r: number } | null = null
  /** The World Tree's grove at night (Grove.ts: fireflies, motes, the pools' light): shown near it, in the lamps' hours. */
  private grove: Grove | null = null
  /** Where the World Tree stands (its foot) and how tall — the place's own music is heard round it (Audio `grove`). */
  tree: { x: number; y: number; z: number; h: number } | null = null

  constructor(private readonly map: MapData, private readonly atmos: Atmosphere, shadow: TerrainShadow, private readonly tier: Tier, farGrid: GFX.Vector4) {
    const places = gameParams().get('wonders') === '0' || map.play <= map.half + 100 ? [] : map.meta.outland?.places ?? []   // (?wonders=0: none — the A/B; the map shrunk to the valley: none)
    if (!places.some((p) => p.kind === 'worldtree' || p.kind === 'arch' || p.kind === 'view' || p.kind === 'pass')) return
    const b = new Builder(20261111), ranges: [number, number][] = []
    // (THE LOOKOUTS ONE MESH A 2 KM TILE — 2026-12-17: the ways gave every open end a lookout, 88 of them each its own draw:
    //  +59 draws from 400 m up, +1.65 ms a frame on a phone's CPU. Each is built in its tile's builder with the main
    //  one's random state handed over and back — every lookout, and the World Tree after them, exactly as before)
    const tiles = new Map<number, Builder>()
    for (const p of places) {
      if (p.kind === 'view' || p.kind === 'pass') {
        const k = (Math.floor(p.x / 2000) + 64) * 256 + Math.floor(p.z / 2000) + 64
        let bt = tiles.get(k)
        if (!bt) tiles.set(k, (bt = new Builder(1)))
        bt.takeState(b); this.lookout(bt, p); b.takeState(bt)
        continue
      }
      const from = b.count
      if (p.kind === 'worldtree') this.worldTree(b, p)
      else if (p.kind === 'arch') this.gate(b, p)
      if (b.count > from) ranges.push([from, b.count])
    }
    this.mat = woodMaterial(atmos, shadow, tier, farGrid)
    this.parts = splitMeshes(b, ranges, this.mat, this.group)
    for (const bt of tiles.values()) if (bt.count) this.parts.push(...splitMeshes(bt, [[0, bt.count]], this.mat, this.group))
  }

  /** The lakes' water (World.ts hands the valley's still-water material: Water.poolMaterial). */
  addLakes(mat: GFX.ShaderMaterial): void {
    const map = this.map
    if (gameParams().get('wonders') === '0' || gameParams().get('lakes') === '0') return   // (?lakes=0: dry bowls)
    // (the World Tree's six root pools — mapPrep.grovePools: ONE sheet between them, one draw)
    const gp: number[] = [], guv: number[] = [], gidx: number[] = []
    const sheet = (pos: number[], uv: number[], idx: number[]) => {
      const g = new GFX.BufferGeometry(), nv = pos.length / 3
      g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
      g.setAttribute('aFlow', new GFX.BufferAttribute(new Float32Array(nv * 2), 2))
      g.setAttribute('aUV', new GFX.Float32BufferAttribute(uv, 4))
      g.setIndex(idx); g.computeBoundingBox(); g.computeBoundingSphere()
      const m = new GFX.Mesh(g, mat); m.renderOrder = 20
      this.group.add(m); this.parts.push({ obj: m, box: g.boundingBox! })
    }
    for (const L of map.meta.outland?.lakes ?? []) {
      // (a long lake — the canyon's: the box round its line; a coarser sheet: its shore is a cliff's foot)
      const xa = Math.min(L.x, L.x1 ?? L.x) - L.r, za = Math.min(L.z, L.z1 ?? L.z) - L.r, xb = Math.max(L.x, L.x1 ?? L.x) + L.r, zb = Math.max(L.z, L.z1 ?? L.z) + L.r
      const S = L.x1 === undefined ? (L.r < 20 ? 3 : 6) : 8, nx = Math.ceil((xb - xa) / S) + 1, nz = Math.ceil((zb - za) / S) + 1, n = nx, x0 = xa, z0 = za
      const dep = new Float32Array(nx * nz), id = new Int32Array(nx * nz).fill(-1)
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * S, z = z0 + j * S; dep[j * n + i] = lakeOff(L, x, z) < L.r ? L.level - map.height(x, z) : -3 }
      const own = !L.grove, pos: number[] = own ? [] : gp, uv: number[] = own ? [] : guv, idx: number[] = own ? [] : gidx
      const vert = (i: number, j: number) => { const k = j * n + i; if (id[k] < 0) { id[k] = pos.length / 3; pos.push(x0 + i * S, L.level, z0 + j * S); uv.push(dep[k], 0, 0, 0) } return id[k] }
      for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
        // (a cell with any corner near the water: the shore runs through it — the shader fades it out where there's none)
        if (Math.max(dep[j * n + i], dep[j * n + i + 1], dep[(j + 1) * n + i], dep[(j + 1) * n + i + 1]) < -0.25) continue
        const a = vert(i, j), c = vert(i + 1, j), d = vert(i + 1, j + 1), e = vert(i, j + 1)
        idx.push(a, e, d, a, d, c)
      }
      if (own && idx.length) sheet(pos, uv, idx)
    }
    if (gidx.length) sheet(gp, guv, gidx)
  }

  cull(cam?: GFX.Vector3): void {
    cullHidden(this.parts, this.horizon)
    if (this.leaves && cam) this.leaves.mesh.visible = cam.distanceTo(this.leaves.c) < this.leaves.r
    if (this.grove && cam) {
      const on = this.atmos.uniforms.uLamps.value > 0.004 && cam.distanceTo(this.grove.c) < this.grove.r
      this.grove.flies.visible = on
      if (this.grove.pools) this.grove.pools.visible = on
    }
  }

  // ------------------------------------------------------------------------------------------------ THE LOOKOUTS
  /** A VIEW's mark: a CAIRN and a pole with a pennant where a road ends on a mountain's shoulder or a pass — and, where
   *  the view is over a cliff's edge (`deck`: the canyon's overlook), a timber DECK out over the brink with a rail
   *  round it (the wheels and the feet stand on it). */
  private lookout(b: Builder, p: OutPlace): void {
    const map = this.map, R = () => b.rnd(), y0 = map.height(p.x, p.z), UP = v3(0, 1, 0)
    const STONE: RGB = [0.4, 0.4, 0.4], STONE_D: RGB = [0.24, 0.25, 0.27]
    if (p.deck) {
      const f = v3(Math.cos(p.rot ?? 0), 0, Math.sin(p.rot ?? 0)), ax = v3(-f.z, 0, f.x), HW = 3.6
      // (out from the road's end to 2.5 m past the brink: the ground's last metre within 3 m of the deck's height)
      let reach = 6
      while (reach < 26 && map.height(p.x + f.x * reach, p.z + f.z * reach) > y0 - 3) reach += 0.5
      const L = reach + 2.5, top = y0 + 0.35, c = v3(p.x + f.x * (L / 2 + 1), top - 0.12, p.z + f.z * (L / 2 + 1))
      b.setSurf(SURF.wood)
      const N = Math.round(L / 0.42)
      for (let i = 0; i < N; i++) { const o = -L / 2 + (i + 0.5) * (L / N); b.box(v3(c.x + f.x * o, c.y, c.z + f.z * o), ax, UP, f, HW, 0.06, L / N / 2 - 0.02, b.wood(0.9 + 0.3 * R())) }
      for (const sd of [-1, 1]) {
        b.box(v3(c.x + ax.x * HW * sd, c.y - 0.22, c.z + ax.z * HW * sd), f, UP, ax, L / 2, 0.16, 0.12, b.wood(0.7))                          // the joists
        b.box(v3(c.x + ax.x * HW * sd, top + 0.95, c.z + ax.z * HW * sd), f, UP, ax, L / 2, 0.06, 0.06, b.wood(0.8))                          // the side rails
        b.box(v3(c.x + ax.x * HW * sd, top + 0.5, c.z + ax.z * HW * sd), f, UP, ax, L / 2, 0.04, 0.04, b.wood(0.8))
        for (let o = -L / 2; o <= L / 2 + 0.01; o += L / 6) b.box(v3(c.x + f.x * o + ax.x * HW * sd, top + 0.5, c.z + f.z * o + ax.z * HW * sd), ax, UP, f, 0.07, 0.55, 0.07, b.wood(0.75))
        this.box(c.x + ax.x * HW * sd, top + 0.6, c.z + ax.z * HW * sd, L / 2, 0.7, 0.12, -(p.rot ?? 0), false)
      }
      const e = v3(c.x + f.x * (L / 2), top, c.z + f.z * (L / 2))                                                                              // the front rail, over the drop
      b.box(v3(e.x, top + 0.95, e.z), ax, UP, f, HW, 0.06, 0.06, b.wood(0.8)); b.box(v3(e.x, top + 0.5, e.z), ax, UP, f, HW, 0.04, 0.04, b.wood(0.8))
      for (let o = -HW; o <= HW + 0.01; o += HW / 2) b.box(v3(e.x + ax.x * o, top + 0.5, e.z + ax.z * o), ax, UP, f, 0.07, 0.55, 0.07, b.wood(0.75))
      this.box(e.x, top + 0.6, e.z, 0.12, 0.7, HW, -(p.rot ?? 0), false)
      // (its legs: down to the ground under it, the outer pair braced back to the cliff)
      for (const sd of [-1, 1]) for (const o of [-L / 2 + 0.6, 0, L / 2 - 0.5]) {
        const x = c.x + f.x * o + ax.x * (HW - 0.3) * sd, z = c.z + f.z * o + ax.z * (HW - 0.3) * sd, g = Math.max(map.height(x, z), top - 9)
        b.box(v3(x, (top + g) / 2 - 0.2, z), ax, UP, f, 0.13, (top - g) / 2 + 0.2, 0.13, b.wood(0.6))
      }
      this.box(c.x, top - 0.25, c.z, L / 2, 0.25, HW, -(p.rot ?? 0), true)
      // a bench on the deck, back from the front rail, looking out over the drop
      this.bench(b, e.x - f.x * 1.6, e.z - f.z * 1.6, f, top - 0.06)
      b.setSurf(SURF.wood)
      return
    }
    // the cairn (five stones, the largest at its foot) and the pole 4 m off it
    b.setSurf(SURF.stone)
    const cx = p.x + 5, cz = p.z + 3, cy = map.height(cx, cz)
    let yy = cy - 0.1
    for (let k = 0; k < 5; k++) { const r = 0.75 - 0.12 * k; lump(b, v3(cx + (R() - 0.5) * 0.2, yy + r * 0.55, cz + (R() - 0.5) * 0.2), r, r * 0.62, 0.22, k + 31, (up, q) => mul(mix(STONE_D, STONE, 0.5 + 0.5 * up), 0.8 + 0.4 * q)); yy += r * 0.95 }
    this.box(cx, cy + 1, cz, 0.7, 1.2, 0.7, 0, false)
    b.setSurf(SURF.plain)
    const px = p.x + 5, pz = p.z - 3, py = map.height(px, pz)
    b.box(v3(px, py + 2.6, pz), v3(1, 0, 0), UP, v3(0, 0, 1), 0.05, 2.7, 0.05, [0.3, 0.31, 0.33])
    b.box(v3(px + 0.55, py + 4.85, pz), v3(1, 0, 0), UP, v3(0, 0, 1), 0.5, 0.3, 0.015, [0.9, 0.55, 0.08])
    // a bench past the road's end looking on the way it went — on ground level enough, clear of the cairn and the pole
    const f = v3(Math.cos(p.rot ?? 0), 0, Math.sin(p.rot ?? 0)), ax = v3(-f.z, 0, f.x)
    // (EVERY lookout has one — 2026-12-14, later: five on a shoulder too steep for the first eight places had none: the
    //  first place level within 0.45 m, else, of more places further out, the most level one — its legs reach down)
    let best: [number, number, number] | null = null
    for (const [a, s] of [[3, 0], [3, 2.2], [3, -2.2], [5, 0], [1.5, 3.5], [1.5, -3.5], [6, 2.5], [6, -2.5],
      [4.5, 4.5], [4.5, -4.5], [8, 0], [8, 3.5], [8, -3.5], [2, 6], [2, -6], [0.5, 5], [0.5, -5], [10, 0], [10, 5], [10, -5], [6, 7], [6, -7]]) {
      const x = p.x + f.x * a + ax.x * s, z = p.z + f.z * a + ax.z * s
      if (Math.hypot(x - cx, z - cz) < 2.2 || Math.hypot(x - px, z - pz) < 1.6) continue
      const hs = [-0.85, 0, 0.85].flatMap((u) => [-0.3, 0.6].map((w) => map.height(x + ax.x * u + f.x * w, z + ax.z * u + f.z * w)))
      const d = Math.max(...hs) - Math.min(...hs)
      if (!best || d < best[2]) best = [x, z, d]
      if (d <= 0.45) break
    }
    if (best) this.bench(b, best[0], best[1], f, null)
    b.setSurf(SURF.wood)
  }

  /** A BENCH (2026-12-14 — the user: "put bench in all view point … so that user can sit there" — Benches.ts): a plank
   *  seat on two legs and a back rail, its middle at (x, z), one sat on it looking along f; on the ground (null: the
   *  highest under it) or a deck's top. A solid for the feet and the wheels; its seat in `seats`. */
  private bench(b: Builder, x: number, z: number, f: V3, deck: number | null): void {
    const map = this.map, UP = v3(0, 1, 0), ax = v3(-f.z, 0, f.x)
    const gnd = (u: number, w: number) => map.height(x + ax.x * u + f.x * w, z + ax.z * u + f.z * w)
    const y = deck ?? Math.max(gnd(-0.8, 0), gnd(0.8, 0), gnd(0, 0), gnd(0, 0.35))
    b.setSurf(SURF.wood)
    b.box(v3(x, y + 0.47, z), ax, UP, f, 0.95, 0.03, 0.2, b.wood(1.0))                                                   // the seat
    b.box(v3(x - f.x * 0.17, y + 0.8, z - f.z * 0.17), ax, UP, f, 0.95, 0.11, 0.025, b.wood(0.95))                         // the back
    for (const s of [-0.8, 0.8]) {
      const lx = x + ax.x * s, lz = z + ax.z * s, lg = (deck ?? Math.min(gnd(s, 0), y)) - 0.06
      b.box(v3(lx, (y + 0.44 + lg) / 2, lz), ax, UP, f, 0.045, (y + 0.44 - lg) / 2, 0.17, b.wood(0.7))                  // a leg
      b.box(v3(lx - f.x * 0.2, y + 0.69, lz - f.z * 0.2), ax, UP, f, 0.035, 0.2, 0.03, b.wood(0.75))                    // the back's post
    }
    this.box(x - f.x * 0.04, y + 0.28, z - f.z * 0.04, 0.24, 0.28, 0.95, -Math.atan2(f.z, f.x), false)
    this.seats.push({ x, y: y + 0.5, z, h: Math.atan2(f.x, f.z), half: 0.9 })
  }

  private box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw: number, ground: boolean): void {
    this.colliders.push({ c: v3(cx, cy, cz), h: v3(hx, hy, hz), q: new GFX.Quaternion().setFromAxisAngle(v3(0, 1, 0), yaw), ground })
  }

  // ------------------------------------------------------------------------------------------------ THE WORLD TREE
  /** THE WORLD TREE AS A TREE (2026-12-10 — WorldTree.ts: a smooth fluted trunk, limbs that curve and fork into every
   *  leaf mass, a crown of lobes): its wood and its crown a draw each, built there; here what a car meets (the trunk's
   *  post, the roots' boxes — as they were), the lamps under its leaves, its falling leaves, the old stones. */
  private worldTree2(b: Builder, p: OutPlace): void {
    const map = this.map, K = (p.h ?? 150) / 150, ox = p.x, oz = p.z, oy = map.height(p.x, p.z) - 1.5
    const rootAngle = (k: number, d: number) => (2 * Math.PI * k - 0.6 - 2 * Math.sin(d / (70 * K))) / 7
    // (what the wheels feel of each root: two boxes along it, ground — where they have always been)
    for (let k = 0; k < 7; k++) {
      const D = [12, 20, 30, 42, 56], RR = [4.6, 3.6, 2.6, 1.7, 0.6], path: V3[] = []
      for (let i = 0; i < D.length; i++) {
        const a = rootAngle(k, D[i] * K), x = ox + Math.cos(a) * D[i] * K, z = oz + Math.sin(a) * D[i] * K
        path.push(v3(x, map.height(x, z) + (i === 0 ? 3.2 : 0.55 - i * 0.28) * RR[i] * K, z))
      }
      for (let i = 1; i + 1 < D.length; i += 2) {
        const A = path[i], C = path[i + 1], L = Math.hypot(C.x - A.x, C.z - A.z), yaw = Math.atan2(-(C.z - A.z), C.x - A.x), r = 0.5 * (RR[i] + RR[i + 1]) * K
        this.box((A.x + C.x) / 2, (A.y + C.y) / 2 - 0.25 * r, (A.z + C.z) / 2, L / 2, r * 0.8, r * 0.8, yaw, true)
      }
    }
    for (const yaw of [0, Math.PI / 4]) this.box(ox, oy + 30 * K, oz, 11.2 * K, 32 * K, 11.2 * K, yaw, false)
    const T = buildWorldTree(map, this.atmos, p)
    this.group.add(T.wood, T.crown)
    this.parts.push({ obj: T.wood, box: T.woodBox }, { obj: T.crown, box: T.crownBox })
    // (the builder's dice thrown as the old tree threw them: the stones here and every wonder built after it stand
    //  exactly where they stood)
    for (let i = 0; i < WT_OLD_THROWS; i++) b.rnd()
    // the LIGHTS in it: small pale lamps under the leaf masses (they glow by day too: the landmarks' lamp surface)
    let sd = 0x1a3b
    const R = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
    b.setSurf(SURF.lamp)
    const LIGHT: RGB = [0.5, 0.46, 0.26]
    for (let k = 0; k < 170; k++) {
      const m = T.pads[Math.floor(R() * T.pads.length)], a = R() * Math.PI * 2, d = Math.sqrt(R()) * m.r * 0.8, s = (0.35 + 0.5 * R()) * K
      const c = v3(m.c.x + Math.cos(a) * d, m.c.y - m.r * m.flat * (0.85 + 0.35 * R()), m.c.z + Math.sin(a) * d)
      b.tri(v3(c.x - s, c.y, c.z), v3(c.x + s, c.y, c.z), v3(c.x, c.y + 1.7 * s, c.z), LIGHT); b.tri(v3(c.x + s, c.y, c.z), v3(c.x - s, c.y, c.z), v3(c.x, c.y - 1.7 * s, c.z), LIGHT)
      b.tri(v3(c.x, c.y, c.z - s), v3(c.x, c.y, c.z + s), v3(c.x, c.y + 1.7 * s, c.z), LIGHT); b.tri(v3(c.x, c.y, c.z + s), v3(c.x, c.y, c.z - s), v3(c.x, c.y - 1.7 * s, c.z), LIGHT)
    }
    b.setSurf(SURF.wood)
    this.fallingLeaves(T.pads, v3(T.top.x, oy + 90 * K, T.top.z), 110 * K)
    if (gameParams().get('wtstones') !== '0') this.stoneRing(b, p, K)               // (?wtstones=0: none — the A/B)
    this.tree = { x: p.x, y: oy, z: p.z, h: p.h ?? 150 }
    this.grove = buildGrove(map, this.atmos, this.tier, p, K)
    if (this.grove) { this.group.add(this.grove.flies); if (this.grove.pools) this.group.add(this.grove.pools) }
  }

  private worldTree(b: Builder, p: OutPlace): void {
    if (gameParams().get('wtree') !== 'old') { this.worldTree2(b, p); return }       // (?wtree=old: the tree before — the A/B)
    const map = this.map, K = (p.h ?? 150) / 150, ox = p.x, oz = p.z, oy = map.height(p.x, p.z) - 1.5
    const P = (x: number, y: number, z: number) => v3(ox + x * K, oy + y * K, oz + z * K)
    const R = () => b.rnd()
    // (a step darker — 2026-12-10: in the far haze the trunk read pale, as boards)
    const BARK: RGB = [0.155, 0.115, 0.085], BARK_D: RGB = [0.085, 0.062, 0.047], BARK_L: RGB = [0.22, 0.17, 0.12], MOSS: RGB = [0.17, 0.24, 0.09]
    const bark = (t: number, a: number): RGB => {
      const k = 0.5 + 0.5 * Math.sin(a * 9 + t * 7) * Math.sin(a * 4 - t * 3)
      return mul(mix(mix(BARK_D, BARK, k), BARK_L, Math.max(0, Math.sin(a * 2 + 1)) * 0.5), 0.95 + 0.1 * R())
    }
    // (the buttresses stand where the land's seven root ridges leave the trunk — wilds.py: cos(7a + 2 sin(d / 70) + 0.6))
    const rootAngle = (k: number, d: number) => (2 * Math.PI * k - 0.6 - 2 * Math.sin(d / (70 * K))) / 7
    b.setSurf(SURF.wood)
    // the TRUNK: 62 m of it, leaning a little, flaring into seven buttresses at its foot
    const TY = [0, 3, 7, 13, 21, 31, 42, 52, 62], TR = [15.5, 13.6, 11.8, 10.3, 9.3, 8.7, 8.3, 8.1, 8.4]
    const lean = (y: number) => [1.6 * Math.sin(y / 34), 1.2 * Math.sin(y / 27 + 1)]
    limb(b, TY.map((y) => P(lean(y)[0], y, lean(y)[1])), TR.map((r) => r * K), 28,
      (t, a) => (t < 0.16 ? mix(bark(t, a), MOSS, 0.45 * (1 - t / 0.16) * R()) : bark(t, a)),
      (k, a) => 1 + 0.42 * Math.max(0, 1 - TY[k] / 20) ** 1.5 * Math.max(0, Math.cos(7 * (a - rootAngle(0, 14 * K)))) ** 2 + 0.05 * Math.sin(a * 13 + k * 2.1))
    // … its ROOTS: one down each buttress and out along its ridge, sinking into the ground 56 m out
    for (let k = 0; k < 7; k++) {
      const D = [12, 20, 30, 42, 56], RR = [4.6, 3.6, 2.6, 1.7, 0.6], path: V3[] = []
      for (let i = 0; i < D.length; i++) {
        const a = rootAngle(k, D[i] * K), x = ox + Math.cos(a) * D[i] * K, z = oz + Math.sin(a) * D[i] * K
        path.push(v3(x, map.height(x, z) + (i === 0 ? 3.2 : 0.55 - i * 0.28) * RR[i] * K, z))
      }
      limb(b, path, RR.map((r) => r * K), 7, (t, a) => mix(bark(t, a), MOSS, 0.3 * R()))
      // (what the wheels feel of it: two boxes along it, ground)
      for (let i = 1; i + 1 < D.length; i += 2) {
        const A = path[i], C = path[i + 1], L = Math.hypot(C.x - A.x, C.z - A.z), yaw = Math.atan2(-(C.z - A.z), C.x - A.x), r = 0.5 * (RR[i] + RR[i + 1]) * K
        this.box((A.x + C.x) / 2, (A.y + C.y) / 2 - 0.25 * r, (A.z + C.z) / 2, L / 2, r * 0.8, r * 0.8, yaw, true)
      }
    }
    // (the trunk itself: an eight-sided post — two boxes — out to its buttresses' waists)
    for (const yaw of [0, Math.PI / 4]) this.box(ox, oy + 30 * K, oz, 11.2 * K, 32 * K, 11.2 * K, yaw, false)
    // the BOUGHS: six great ones leaving the trunk's head, out and up, and a leader straight on
    const ends: { at: V3; r: number }[] = []
    const top = P(lean(60)[0], 60, lean(60)[1])
    const bough = (a0: number, reach: number, rise: number, r0: number) => {
      const path: V3[] = [], rad: number[] = [], N = 6
      const bend = (R() - 0.5) * 0.5, sag = 0.6 + 0.4 * R()
      for (let i = 0; i <= N; i++) {
        const t = i / N, a = a0 + bend * t * t, d = (4 + reach * (t ** 0.9)) * K, y = 58 * K + (rise * (1 - (1 - t) ** 1.7) * sag + 4 * Math.sin(t * 6 + a0)) * K
        path.push(v3(top.x + Math.cos(a) * d, oy + y, top.z + Math.sin(a) * d)); rad.push(r0 * K * (1 - 0.8 * t) + 0.5 * K)
      }
      limb(b, path, rad, 9, bark)
      ends.push({ at: path[N], r: 1 }, { at: path[N - 2], r: 0.85 }, { at: path[N - 3], r: 0.7 })
      // two branches off it, up into the crown
      for (const f of [0.45, 0.75]) {
        const i = Math.round(f * N), s = path[i], a = a0 + (R() - 0.5) * 1.6, L = (16 + 14 * R()) * K
        const q = [s, v3(s.x + Math.cos(a) * L * 0.45, s.y + L * 0.5, s.z + Math.sin(a) * L * 0.45), v3(s.x + Math.cos(a) * L * 0.8, s.y + L * 0.95, s.z + Math.sin(a) * L * 0.8)]
        limb(b, q, [rad[i] * 0.55, rad[i] * 0.36, 0.3 * K], 6, bark)
        ends.push({ at: q[2], r: 0.75 })
      }
    }
    for (let k = 0; k < 6; k++) bough((k / 6) * Math.PI * 2 + 0.3 + (R() - 0.5) * 0.4, 62 + 18 * R(), 36 + 16 * R(), 5.4)
    for (let k = 0; k < 3; k++) bough((k / 3) * Math.PI * 2 + 1.2 + (R() - 0.5) * 0.5, 30 + 10 * R(), 58 + 10 * R(), 4.4)   // (the inner ones, steeper)
    const lead = [top, P(lean(80)[0] + 2, 80, lean(80)[1] - 1), P(-3, 100, 2), P(1, 118, -2)]
    limb(b, lead, [6.6 * K, 4.6 * K, 2.8 * K, 0.8 * K], 9, bark)
    ends.push({ at: lead[3], r: 1.1 }, { at: lead[2], r: 0.9 })
    // the CROWN: a leaf mass on every bough's and branch's end, more between and above them — wide and a little flat,
    // dark green underneath, a clear green on their sides, gold-green where they face the sky
    b.setSurf(SURF.plain)
    const LEAF_D: RGB = [0.05, 0.14, 0.06], LEAF: RGB = [0.13, 0.33, 0.1], LEAF_L: RGB = [0.33, 0.5, 0.14], GOLD: RGB = [0.62, 0.56, 0.16]
    const leaf = (gold: number) => (up: number, r: number): RGB => {
      const c = up < 0 ? mix(LEAF, LEAF_D, Math.min(1, -up * 1.6)) : mix(LEAF, LEAF_L, up)
      return mul(mix(c, GOLD, gold * Math.max(0, up) * (0.4 + 0.6 * r)), 0.86 + 0.28 * r)
    }
    const masses: { c: V3; r: number }[] = []
    for (const e of ends) masses.push({ c: v3(e.at.x + (R() - 0.5) * 8 * K, e.at.y + (5 + 7 * R()) * K, e.at.z + (R() - 0.5) * 8 * K), r: (17 + 9 * R()) * e.r * K })
    for (let k = 0; k < 14; k++) {                    // (the crown's top and the gaps between the boughs)
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * 58 * K, y = (112 + 30 * (1 - d / (58 * K)) + 8 * R()) * K
      masses.push({ c: v3(top.x + Math.cos(a) * d, oy + y, top.z + Math.sin(a) * d), r: (16 + 10 * R()) * K })
    }
    // THE CROWN (2026-12-10 — the user: "the World Tree is just a big blob, not a tree"): each leaf mass a DARK CORE (a
    // faceted ball at 0.78 of its size, the crown's shaded inside — no sky through its middle) clad in LEAF CARDS of the
    // valley's own leaf texture (Wonders.crown: tiny separate leaves, the sky between them, a ragged leafy outline),
    // lit as the crown's volume; at night its gold masses glow a little, the green ones faintly
    const gilt: boolean[] = []
    for (const [i, m] of masses.entries()) {
      const gold = R() < 0.3, flat = 0.58 + 0.16 * R()
      gilt.push(gold)
      ;(m as { flat?: number }).flat = flat
      // (?wtcrown=0, the A/B: the old faceted lumps)
      if (gameParams().get('wtcrown') === '0') { b.setGlow(gold ? 0.16 : 0.04); lump(b, m.c, m.r, m.r * flat, 0.16, i + 1, leaf(gold ? 0.9 : 0.25)) }
    }
    b.setGlow(0)
    this.crown(masses as { c: V3; r: number; flat: number }[], gilt, v3(top.x, oy + 100 * K, top.z), K)
    // … and the LIGHTS in it: small pale lamps under the leaf masses, a few down among the boughs (they glow by day
    // too: the landmarks' lamp surface)
    b.setSurf(SURF.lamp)
    const LIGHT: RGB = [0.5, 0.46, 0.26]
    for (let k = 0; k < 170; k++) {
      const m = masses[Math.floor(R() * masses.length)], a = R() * Math.PI * 2, d = Math.sqrt(R()) * m.r * 0.85, s = (0.35 + 0.5 * R()) * K
      const c = v3(m.c.x + Math.cos(a) * d, m.c.y - m.r * (0.55 + 0.35 * R()), m.c.z + Math.sin(a) * d)
      b.tri(v3(c.x - s, c.y, c.z), v3(c.x + s, c.y, c.z), v3(c.x, c.y + 1.7 * s, c.z), LIGHT); b.tri(v3(c.x + s, c.y, c.z), v3(c.x - s, c.y, c.z), v3(c.x, c.y - 1.7 * s, c.z), LIGHT)
      b.tri(v3(c.x, c.y, c.z - s), v3(c.x, c.y, c.z + s), v3(c.x, c.y + 1.7 * s, c.z), LIGHT); b.tri(v3(c.x, c.y, c.z + s), v3(c.x, c.y, c.z - s), v3(c.x, c.y - 1.7 * s, c.z), LIGHT)
    }
    b.setSurf(SURF.wood)
    this.fallingLeaves(masses, v3(top.x, oy + 90 * K, top.z), 110 * K)
    if (gameParams().get('wtstones') !== '0') this.stoneRing(b, p, K)               // (?wtstones=0: none — the A/B)
  }

  /** THE OLD STONES round the World Tree (2026-12-10 — the user: "it feels empty there … a different vibe"): a ring of
   *  eleven standing stones out past its roots (~175 m), weathered grey, a little lichen, each leaning its own way, a
   *  few fallen in the grass beside it — none on the road. Ground to nothing; each a box the car runs into. */
  private stoneRing(b: Builder, p: OutPlace, K: number): void {
    const map = this.map, R = () => b.rnd()
    const ST: RGB = [0.27, 0.265, 0.25], ST_D: RGB = [0.15, 0.15, 0.16], LICHEN: RGB = [0.24, 0.27, 0.13]
    const stone = (seed: number) => (t: number, an: number): RGB => {
      const k = 0.5 + 0.5 * Math.sin(an * 2 + seed * 1.7 + t * 3)
      return mul(mix(mix(ST_D, ST, 0.35 + 0.65 * k), LICHEN, t < 0.35 && Math.sin(an * 3 + seed) > 0.4 ? 0.45 : 0), 0.95 + 0.1 * R())
    }
    b.setSurf(SURF.stone)
    const N = 11, RAD = 82 * K
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2 + 0.2 + (R() - 0.5) * 0.12, d = RAD + (R() - 0.5) * 8
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d
      if (map.roadEdge(x, z) < 5) continue   // (roadEdge: 8 and over — no road near)
      const y0 = map.height(x, z) - 1.2, h = 10 + 7 * R(), w = 2.8 + 1.1 * R(), fallen = R() < 0.18
      if (fallen) {
        // (lying in the grass, half sunk)
        const yaw = R() * Math.PI, ux = Math.cos(yaw), uz = Math.sin(yaw), L = h * 0.85
        const path = [v3(x - ux * L / 2, y0 + 1.6, z - uz * L / 2), v3(x, y0 + 1.9, z), v3(x + ux * L / 2, y0 + 1.5, z + uz * L / 2)]
        limb(b, path, [w * 0.8, w, w * 0.7], 6, stone(k), (i, an) => 1 + 0.12 * Math.sin(an * 2 + i + k))
        this.box(x, y0 + 1.6, z, L / 2, w * 0.7, w * 0.8, -yaw, false)
        continue
      }
      const lx = (R() - 0.5) * 0.12, lz = (R() - 0.5) * 0.12, path: V3[] = [], rad: number[] = []
      for (let i = 0; i <= 4; i++) { const t = i / 4; path.push(v3(x + lx * h * t, y0 + (h + 1.2) * t, z + lz * h * t)); rad.push(w * (1 - 0.35 * t ** 1.5) + 0.2) }
      // (a slab, not a post: flattened across the ring's line)
      limb(b, path, rad, 6, stone(k), (i, an) => (0.62 + 0.38 * Math.abs(Math.cos(an - a))) * (1 + 0.08 * Math.sin(an * 3 + i * 1.3 + k)))
      this.box(x, y0 + h * 0.45, z, w * 0.75, h * 0.5, w * 0.75, -a, false)
      // (a stone or two at its foot)
      for (let j = 0; j < 2; j++) { const o = R() * Math.PI * 2, r = 0.5 + 0.6 * R(), sx = x + Math.cos(o) * (w + 1.2), sz = z + Math.sin(o) * (w + 1.2); lump(b, v3(sx, map.height(sx, sz) + r * 0.25, sz), r, r * 0.7, 0.25, k * 7 + j, (up, q) => mul(mix(ST_D, ST, 0.5 + 0.5 * up), 0.85 + 0.3 * q)) }
    }
    b.setSurf(SURF.wood)
  }

  /** THE WORLD TREE'S CROWN as leaves: over each leaf mass (its centre c, radius r, squashed to flat × r upward)
   *  LEAF CARDS — octagons showing a cluster of the leaf texture's tiny leaves (leafTexture.ts), ~6 m across here (each
   *  leaf ~1 m: a giant's tree) — spread over the mass's skin on a golden spiral, every one a little in or out, turned
   *  any way. Lit as the whole crown's volume (its normal out from the crown's centre, tilted up, a tenth the card's
   *  own); AO deeper in a mass and lower in the crown. One draw (~3 900 cards — 31 k vertices, 23 k triangles),
   *  culled with the tree. */
  private crown(masses: { c: V3; r: number; flat: number }[], gold: boolean[], centre: V3, K: number): void {
    if (gameParams().get('wtcrown') === '0') return                                // (?wtcrown=0: the old lumps alone — the A/B)
    let sd = 0x7ee5
    const rnd = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
    const pos: number[] = [], nor: number[] = [], lf: number[] = [], tone: number[] = [], idx: number[] = []
    const OCT = 0.96 / Math.cos(Math.PI / 8), H = 6.5 * K
    const lo = centre.y - 70 * K, hi = centre.y + 50 * K
    const box = new GFX.Box3()
    // each mass's CORE: a round ball at 0.8 of it (an icosphere subdivided twice, its corners pushed in or out a little —
    // the same for a corner shared: no cracks), its normals smooth and the crown's volume's — leafy in the shader (the
    // leaf noise's cells), never a facet
    const core: [V3, V3, V3][] = []
    for (const [A, B, C] of ICO) {
      const ab = A.clone().add(B).normalize(), bc = B.clone().add(C).normalize(), ca = C.clone().add(A).normalize()
      core.push([A, ab, ca], [B, bc, ab], [C, ca, bc], [ab, bc, ca])
    }
    const volN = (p: V3) => { const vn = new GFX.Vector3().subVectors(p, centre); vn.y = vn.y * 1.4 + 0.45 * vn.length(); return vn.normalize() }
    for (const [mi, m] of masses.entries()) {
      const at = (u: V3) => { const hh = Math.sin(u.x * 127.1 + u.y * 311.7 + u.z * 74.7 + mi * 13.37) * 43758.5453, q = 0.8 * (1 + (hh - Math.floor(hh) - 0.5) * 0.22); return v3(m.c.x + u.x * m.r * q, m.c.y + u.y * m.r * m.flat * q, m.c.z + u.z * m.r * q) }
      const g0 = gold[mi] ? 0.6 : 0
      // (a corner shared by its faces: one vertex — 162 a ball)
      const ids = new Map<string, number>()
      const vid = (u: V3) => {
        const key = `${u.x.toFixed(5)},${u.y.toFixed(5)},${u.z.toFixed(5)}`
        let i = ids.get(key)
        if (i === undefined) {
          const p = at(u), sn = volN(p).multiplyScalar(0.7).addScaledVector(u, 0.3).normalize()
          const ao = (0.45 + 0.4 * Math.max(0, u.y * 0.5 + 0.5)) * (0.72 + 0.38 * Math.min(1, Math.max(0, (p.y - lo) / (hi - lo))))
          i = pos.length / 3
          pos.push(p.x, p.y, p.z); nor.push(sn.x, sn.y, sn.z); lf.push(u.x, u.z, 0); tone.push(ao, g0, (p.y - lo) / (hi - lo))
          box.expandByPoint(p)
          ids.set(key, i)
        }
        return i
      }
      for (const tri of core) {
        const [i0, i1, i2] = tri.map(vid)
        // (wound outward)
        const p0 = v3(pos[i0 * 3], pos[i0 * 3 + 1], pos[i0 * 3 + 2]), p1 = v3(pos[i1 * 3], pos[i1 * 3 + 1], pos[i1 * 3 + 2]), p2 = v3(pos[i2 * 3], pos[i2 * 3 + 1], pos[i2 * 3 + 2])
        const fn = new GFX.Vector3().subVectors(p1, p0).cross(new GFX.Vector3().subVectors(p2, p0))
        if (fn.dot(new GFX.Vector3().subVectors(p0, m.c)) >= 0) idx.push(i0, i1, i2); else idx.push(i0, i2, i1)
      }
    }
    for (const [mi, m] of masses.entries()) {
      // (as many cards as the mass's skin wants: ~1.6 layers of them)
      const n = Math.max(24, Math.round((4 * Math.PI * m.r * m.r * (0.4 + 0.6 * m.flat)) / (2.6 * H * H * 2.2) * 3.2))
      for (let k = 0; k < n; k++) {
        const zz = 1 - (2 * (k + 0.5)) / n, rr = Math.sqrt(1 - zz * zz), ph = k * 2.39996 + rnd() * 0.5
        const d = v3(Math.cos(ph) * rr, zz, Math.sin(ph) * rr)
        const depth = 0.82 + 0.26 * rnd()
        const c = v3(m.c.x + d.x * m.r * depth, m.c.y + d.y * m.r * m.flat * depth, m.c.z + d.z * m.r * depth)
        // its face: outward with a good deal of turn (never flat to the sky: edge-on from below it's a streak)
        const fn = v3(d.x + (rnd() - 0.5) * 1.4, d.y * 0.6 + (rnd() - 0.5) * 1.2, d.z + (rnd() - 0.5) * 1.4).normalize()
        if (Math.abs(fn.y) > 0.62) { fn.y = Math.sign(fn.y) * 0.62; const l = Math.hypot(fn.x, fn.z) || 1, q = Math.sqrt(1 - 0.62 * 0.62) / l; fn.x *= q; fn.z *= q; if (l < 1e-3) fn.x = 0.78 }
        const uu = new GFX.Vector3().crossVectors(fn, Math.abs(fn.y) < 0.95 ? v3(0, 1, 0) : v3(1, 0, 0)).normalize(), vv = new GFX.Vector3().crossVectors(fn, uu)
        const sp = rnd() * Math.PI * 2, a1 = uu.clone().multiplyScalar(Math.cos(sp)).addScaledVector(vv, Math.sin(sp)), a2 = uu.clone().multiplyScalar(-Math.sin(sp)).addScaledVector(vv, Math.cos(sp))
        // (the crown's volume: out from its centre, up a little — its lower side faces the sky too, only its very bottom down)
        const vn = new GFX.Vector3().subVectors(c, centre); vn.y = vn.y * 1.4 + 0.45 * vn.length(); vn.normalize()
        const sn = vn.multiplyScalar(0.88).addScaledVector(d, 0.12).normalize()
        const h = H * (0.8 + 0.45 * rnd())
        const ao = Math.min(1.1, (0.55 + 0.45 * (depth - 0.82) / 0.26 + 0.2 * Math.max(0, d.y)) * (0.72 + 0.38 * Math.min(1, Math.max(0, (c.y - lo) / (hi - lo)))))
        const lz = 1 + Math.floor(rnd() * 4) + rnd() * 0.9, g = gold[mi] ? 0.55 + 0.45 * rnd() : rnd() < 0.08 ? 0.35 : 0
        const base = pos.length / 3
        for (let q = 0; q < 8; q++) {
          const an = (q + 0.5) * (Math.PI / 4), ua = Math.cos(an) * OCT, vb = Math.sin(an) * OCT
          const x = c.x + (a1.x * ua + a2.x * vb) * h, y = c.y + (a1.y * ua + a2.y * vb) * h, z = c.z + (a1.z * ua + a2.z * vb) * h
          pos.push(x, y, z); nor.push(sn.x, sn.y, sn.z); lf.push(ua, vb, lz); tone.push(ao, g, (c.y - lo) / (hi - lo))
          box.expandByPoint(v3(x, y, z))
        }
        for (let q = 1; q < 7; q++) idx.push(base, base + q, base + q + 1)
      }
    }
    const g = new GFX.BufferGeometry()
    g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new GFX.Float32BufferAttribute(nor, 3))
    g.setAttribute('aLeaf', new GFX.Float32BufferAttribute(lf, 3))
    g.setAttribute('aTone', new GFX.Float32BufferAttribute(tone, 3))
    g.setIndex(idx); g.computeBoundingBox(); g.computeBoundingSphere()
    const mat = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { ...this.atmos.uniforms, uLeafTex: { value: createLeafTexture() } }, side: GFX.DoubleSide, vertexShader: CROWN_VERT, fragmentShader: CROWN_FRAG })
    const mesh = new GFX.Mesh(g, mat)
    this.group.add(mesh)
    this.parts.push({ obj: mesh, box })
  }

  /** THE LEAVES that fall from it, always: each from under a leaf mass down to the ground below, swaying wider as it
   *  comes, turning — gold or green, a faint ember at night. One instanced draw (a quad a leaf), nothing on the CPU per
   *  frame; not drawn from further than the crown's reach + 700 m (they're a metre across: a thing seen from under it). */
  private fallingLeaves(masses: { c: V3; r: number }[], c: V3, reach: number): void {
    if (gameParams().get('leaves') === '0') return                                  // (?leaves=0: none — the A/B)
    const n = this.tier.name === 'low' ? 260 : this.tier.name === 'medium' ? 520 : 900
    let s = 0x1eaf
    const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
    const at: number[] = [], seed: number[] = []
    for (let k = 0; k < n; k++) {
      const m = masses[Math.floor(rnd() * masses.length)], a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * m.r * 0.95
      const x = m.c.x + Math.cos(a) * d, z = m.c.z + Math.sin(a) * d, g = this.map.height(x, z) + 0.4
      at.push(x, g, z, Math.max(10, m.c.y - m.r * 0.45 - g))
      seed.push(rnd(), 0.7 + 0.9 * rnd(), 2.2 + 1.8 * rnd(), rnd() < 0.45 ? 1 : 0)
    }
    const g = new GFX.InstancedBufferGeometry()
    g.setAttribute('position', new GFX.Float32BufferAttribute([0, 0.5, 0, 0.34, 0, 0, 0, -0.5, 0, -0.34, 0, 0], 3))
    g.setIndex([0, 3, 1, 1, 3, 2])
    g.setAttribute('aAt', new GFX.InstancedBufferAttribute(new Float32Array(at), 4))
    g.setAttribute('aSeed', new GFX.InstancedBufferAttribute(new Float32Array(seed), 4))
    g.instanceCount = n
    const mat = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: { ...this.atmos.uniforms }, side: GFX.DoubleSide, vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG })
    const mesh = new GFX.Mesh(g, mat)
    mesh.frustumCulled = false
    mesh.visible = false
    this.group.add(mesh)
    this.leaves = { mesh, c, r: reach + 700 }
  }

  // ------------------------------------------------------------------------------------------------ THE GIANT'S GATE
  private gate(b: Builder, p: OutPlace): void {
    const map = this.map, R = () => b.rnd(), a = p.rot ?? 0
    // (the road runs along (cos a, sin a); the arch spans across it)
    const ax = -Math.sin(a), az = Math.cos(a), SPAN = 17, TOP = 25
    const ROCK: RGB = [0.36, 0.35, 0.34], ROCK_D: RGB = [0.2, 0.2, 0.21], ROCK_W: RGB = [0.47, 0.43, 0.37], LICHEN: RGB = [0.33, 0.36, 0.2]
    const rock = (seed: number) => (t: number, an: number): RGB => {
      const bed = 0.5 + 0.5 * Math.sin(t * 23 + seed), k = 0.5 + 0.5 * Math.sin(an * 3 + seed * 1.7)
      return mul(mix(mix(mix(ROCK_D, ROCK, bed), ROCK_W, k * 0.6), LICHEN, R() < 0.12 ? 0.6 : 0), 0.82 + 0.34 * R())
    }
    b.setSurf(SURF.stone)
    const N = 12, path: V3[] = [], rad: number[] = []
    for (let i = 0; i <= N; i++) {
      const t = i / N, th = Math.PI * t, s = -Math.cos(th) * SPAN * (1 + 0.06 * Math.sin(th * 2)), x = p.x + ax * s, z = p.z + az * s
      const foot = Math.min(t, 1 - t) < 0.01 ? map.height(x, z) - 4 : p.y
      path.push(v3(x + Math.cos(a) * 1.5 * Math.sin(th * 3), foot + Math.sin(th) ** 0.8 * TOP, z + Math.sin(a) * 1.5 * Math.sin(th * 3)))
      rad.push(4.2 + 3.6 * Math.abs(Math.cos(th)) ** 1.4 + 0.9 * Math.sin(i * 2.3))
    }
    limb(b, path, rad, 9, rock(1), (k, an) => 1 + 0.2 * Math.sin(an * 2 + k * 1.3) + 0.12 * Math.sin(an * 5 - k * 0.7))
    for (const s of [-SPAN, SPAN]) { const x = p.x + ax * s, z = p.z + az * s; this.box(x, map.height(x, z) + 6, z, 6.2, 8, 6.2, -a, false) }
    // its footing: fallen blocks at each leg
    for (const s of [-SPAN, SPAN]) for (let k = 0; k < 4; k++) {
      const d = s + Math.sign(s) * (5 + 7 * R()), o = (R() - 0.5) * 22, x = p.x + ax * d + Math.cos(a) * o, z = p.z + az * d + Math.sin(a) * o, r = 1.6 + 2.6 * R()
      if (map.roadEdge(x, z) < r + 1.5) continue
      lump(b, v3(x, map.height(x, z) + r * 0.35, z), r, r * 0.75, 0.3, k + 7, (up, q) => mul(mix(ROCK_D, ROCK, 0.5 + 0.5 * up), 0.8 + 0.4 * q))
      this.box(x, map.height(x, z) + r * 0.3, z, r * 0.75, r * 0.7, r * 0.75, 0, false)
    }
    // the NEEDLES: spires of the same rock standing off the road
    for (let k = 0; k < 7; k++) {
      const d = (k % 2 ? 1 : -1) * (34 + 70 * R()), o = (R() - 0.5) * 170, x = p.x + ax * d + Math.cos(a) * o, z = p.z + az * d + Math.sin(a) * o
      const h = 14 + 30 * R(), r0 = 3.2 + h * 0.11
      if (map.roadEdge(x, z) < r0 + 3) continue
      const y0 = map.height(x, z) - 3, lx = (R() - 0.5) * 0.16, lz = (R() - 0.5) * 0.16
      const sp: V3[] = [], sr: number[] = []
      for (let i = 0; i <= 5; i++) { const t = i / 5; sp.push(v3(x + lx * h * t * t, y0 + (h + 3) * t, z + lz * h * t * t)); sr.push(r0 * (1 - 0.82 * t ** 1.3) + 0.3) }
      limb(b, sp, sr, 7, rock(k + 2), (i, an) => 1 + 0.22 * Math.sin(an * 2 + i * 1.9 + k))
      this.box(x, y0 + h * 0.4, z, r0 * 0.75, h * 0.45, r0 * 0.75, 0, false)
    }
    b.setSurf(SURF.wood)
  }
}

/** The World Tree's leaf cards: swaying a little (more toward the crown's top and edge), lit as the crown's volume. */
const CROWN_VERT = /* glsl */ `
${ATMOS_GLSL}
in vec3 aLeaf;    // the card's u, v (−1…1) and 1 + its texture tile + its tint × 0.9
in vec3 aTone;    // AO, gold (0…1), height in the crown (0…1)
out vec3 vWorld;
out vec3 vN;
out vec3 vLeaf;
out vec3 vTone;
void main() {
  vec3 p = position;
  float k = 0.25 + aTone.z;
  p.x += (sin(uTime * 0.5 + p.z * 0.021 + p.y * 0.013) * 0.55 + sin(uTime * 1.7 + p.x * 0.11) * 0.12) * k;
  p.z += (cos(uTime * 0.43 + p.x * 0.019) * 0.45 + cos(uTime * 1.9 + p.z * 0.13) * 0.1) * k;
  p.y += sin(uTime * 1.3 + p.x * 0.07 + p.z * 0.05) * 0.12 * k;
  vWorld = p;
  vN = normal;
  vLeaf = aLeaf;
  vTone = aTone;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const CROWN_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${PLANT_VALUE_GLSL}
${LEAF_GLSL}
in vec3 vWorld;
in vec3 vN;
in vec3 vLeaf;
in vec3 vTone;
void main() {
  vec3 N = normalize(vN);
  vec4 lt;
  if (vLeaf.z > 0.5) {
    lt = leafCard(vLeaf.xy, vLeaf.z);
    // (the rim dithered — interleaved gradient noise — as the valley's trees on one pass)
    if (lt.a < 0.5 - 0.12 * (fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5)) discard;
  } else {
    // a CORE: leaves as the valley's leaf masses (Trees.ts leafMass) — the noise's cells, triplanar, ~1.2 m a leaf; the
    // gaps between them dark
    vec3 w = pow(abs(N), vec3(4.0)); w /= w.x + w.y + w.z;
    vec3 q = vWorld / 18.0;
    float f1 = texture(uNoise, q.zy).a * w.x + texture(uNoise, q.xz + 0.37).a * w.y + texture(uNoise, q.xy + 0.71).a * w.z;
    float tn = texture(uNoise, q.xz * 0.5 + q.y * 0.3).g;
    lt = vec4(0.35 + 0.65 * tn, smoothstep(0.62, 0.3, f1), 0.0, 1.0);
  }
  vec3 V = normalize(uCamPos - vWorld);
  float tint = fract(vLeaf.z) / 0.9;
  // the oak's lush green (Trees.ts), each card its own shade; gold where the crown is gilt
  vec3 green = mix(vec3(0.07, 0.19, 0.035), vec3(0.2, 0.36, 0.06), 0.35 + 0.6 * tint);
  vec3 gilt = mix(vec3(0.5, 0.36, 0.05), vec3(0.78, 0.6, 0.12), tint);
  vec3 albedo = mix(green, gilt, vTone.y) * PLANT_VALUE;
  albedo *= (0.8 + 0.28 * lt.r) * (0.78 + 0.22 * lt.g) * mix(0.84, 1.04, smoothstep(-0.5, 0.8, N.y));
  float ao = vTone.x;
  albedo *= mix(0.4, 1.12, clamp(ao, 0.0, 1.1));
  vec3 c = shade(albedo, N, V, 0.85, 0.03, mix(0.55, 1.0, clamp(ao, 0.0, 1.0)), 1.0, 0.3);
  // back-lit by a low sun the leaves glow; at night the gilt ones hold a little of the day
  float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  c += albedo * uSunColor * back * 0.45 * clamp(ao, 0.0, 1.0);
  c += vec3(1.0, 0.66, 0.3) * (0.015 + 0.09 * vTone.y) * uLamps * (0.6 + 0.4 * lt.r);
  gl_FragColor = vec4(applyAtmos(c, vWorld), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const LEAF_VERT = /* glsl */ `
${ATMOS_GLSL}
in vec4 aAt;      // where it lands (x, the ground's y, z) and how far it falls
in vec4 aSeed;    // its seed, its size m, its fall m/s, gold (1) or green
out vec3 vWorld;
out vec3 vN;
out vec3 vAlb;
out float vGold;
void main() {
  float s = aSeed.x, ph = fract(uTime * aSeed.z / aAt.w + s);
  vec3 c = vec3(aAt.x, aAt.y + aAt.w * (1.0 - ph), aAt.z);
  float w = 2.0 + 7.0 * ph;
  c.x += sin(uTime * 0.31 + s * 40.0) * w + sin(uTime * 1.3 + s * 91.0) * 0.8;
  c.z += cos(uTime * 0.27 + s * 71.0) * w + cos(uTime * 1.1 + s * 53.0) * 0.8;
  float k = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.96, 1.0, ph)) * (1.0 - smoothstep(520.0, 700.0, distance(c, uCamPos)));
  if (k < 0.01) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  float a = uTime * (1.2 + 2.0 * fract(s * 3.3)) + s * 50.0, b = s * 17.0 + uTime * 0.4;
  vec3 U = vec3(cos(b), 0.0, sin(b)), W = vec3(-sin(b), 0.0, cos(b)), V = vec3(0.0, cos(a), 0.0) + W * sin(a);
  vec3 wpos = c + (U * position.x + V * position.y) * aSeed.y * k;
  vN = cross(U, V);
  vGold = aSeed.w;
  vAlb = mix(vec3(0.16, 0.36, 0.1), vec3(0.74, 0.6, 0.14), aSeed.w) * (0.8 + 0.4 * fract(s * 23.0));
  vWorld = wpos;
  gl_Position = projectionMatrix * viewMatrix * vec4(wpos, 1.0);
}`

const LEAF_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec3 vWorld;
in vec3 vN;
in vec3 vAlb;
in float vGold;
void main() {
  vec3 N = normalize(vN);
  // (a leaf is thin: the sun through it as on it)
  vec3 col = vAlb * (ambient(N) + uSunColor * (0.3 + 0.7 * abs(dot(N, uSunDir))) * 0.7);
  col += vec3(1.0, 0.66, 0.3) * (0.1 + 0.35 * vGold) * uLamps;
  gl_FragColor = vec4(applyAtmos(col, vWorld), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
