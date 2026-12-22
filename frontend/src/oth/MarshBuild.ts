import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { Builder, type CullPart, cullHidden, splitMeshes, woodMaterial } from './Bridges'
import type { Horizon } from './Horizon'
import type { RGB } from './Kit'
import { MARSH_POLY, marshK } from './lakeland'
import { deadTree } from './Locations'
import type { MapData } from './MapData'
import type { Tier } from './quality'
import type { TerrainShadow } from './TerrainShadow'

type Col = { c: GFX.Vector3; h: GFX.Vector3; q: GFX.Quaternion; ground: boolean }

/**
 * GREYWATER MARSH's DEAD TREES (2026-12-17 — the user: "dead trees must be actual trees, not the needle looking pines";
 * then, with a picture: "a black dead tree like this"): SNAGS — a tall slender near-black trunk, tapering to a broken
 * point, a slight bend, a few short stubs (`snag`) — and one in four the island's forking dead tree (Locations.deadTree)
 * as dark; 8–18 m, standing in the clay and in the shallow pools; ~one a 26 m cell, none within 6 m of a way. One mesh a
 * 320 m tile (one draw each, the landmarks' wood material — fogged as all), culled by the hills and past the tier's
 * reach; a trunk is run into as a landmark is (`colliders`). `?marshtrees=0`: none.
 */
export class MarshTrees {
  readonly group = new GFX.Group()
  readonly colliders: Col[] = []
  horizon: Horizon | null = null
  private parts: CullPart[] = []
  private readonly reach: number
  count = 0

  constructor(tier: Tier) { this.reach = tier.rockReach + 250 }

  /** Built a tree at a time (World.build's `sliced`: the browser between — 2026-12-20, "Page Unresponsive" on a small
   *  device: one 4.3 s task at a 6× slower CPU), each tile's mesh made in turn. */
  *build(map: MapData, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4): Generator<void, void, void> {
    let b = new Builder(0x3a25f1)
    const g = (x: number, z: number) => map.height(x, z)
    const hash = (i: number, j: number, k: number) => {
      let h = Math.imul(i * 374761393 + j * 668265263 + k * 2147483647, 1274126177) >>> 0
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const [x, z] of MARSH_POLY) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
    const C = 26, T = 320, tiles = new Map<number, [number, number, number, number][]>()
    for (let j = Math.floor(z0 / C); j <= Math.ceil(z1 / C); j++) for (let i = Math.floor(x0 / C); i <= Math.ceil(x1 / C); i++) {
      if (hash(i, j, 1) > 0.6) continue
      const x = (i + 0.15 + 0.7 * hash(i, j, 2)) * C, z = (j + 0.15 + 0.7 * hash(i, j, 3)) * C
      // (not wayEdge: its trailDist is the box's alone, 0 out here)
      if (marshK(x, z) < 0.45 || map.seaLevel(x, z, 0) !== null || Math.min(map.roadEdge(x, z), map.pathEdge(x, z)) < 6) continue
      const key = Math.floor(z / T) * 4096 + Math.floor(x / T), l = tiles.get(key), t: [number, number, number, number] = [x, z, 8 + 10 * hash(i, j, 4), (i * 92821 + j * 68917) >>> 0]
      if (l) l.push(t); else tiles.set(key, [t])
    }
    // (a builder a tile — 2026-12-22: one for them all, its growing arrays and its first mesh were 30–45 ms of a frame)
    const mat = woodMaterial(atmos, shadow, tier, farGrid)
    for (const list of tiles.values()) {
      b = new Builder(0x3a25f1).takeState(b)
      for (const [x, z, h, seed] of list) {
        const k = 0.85 + 0.3 * hash(seed, 7, 5), bark: RGB = [0.06 * k, 0.055 * k, 0.05 * k]
        if (hash(seed, 3, 9) < 0.25) deadTree(b, x, z, g, h * 0.8, seed, bark)
        else snag(b, x, z, g(x, z), h, seed, bark)
        this.colliders.push({ c: new GFX.Vector3(x, g(x, z) + 2, z), h: new GFX.Vector3(0.25, 2, 0.25), q: new GFX.Quaternion(), ground: false })
        this.count++
        yield
      }
      this.parts.push(...splitMeshes(b, [[0, b.count]], mat, this.group))
      yield
    }
  }

  /** By the hills, past the reach. */
  cull(cam?: GFX.Vector3): void {
    cullHidden(this.parts, this.horizon)
    if (!cam) return
    for (const p of this.parts) {
      if (!p.obj.visible) continue
      const dx = Math.max(p.box.min.x - cam.x, 0, cam.x - p.box.max.x), dz = Math.max(p.box.min.z - cam.z, 0, cam.z - p.box.max.z)
      if (dx * dx + dz * dz > this.reach * this.reach) p.obj.visible = false
    }
  }
}

const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]

/** A SNAG (the user's picture): a dead trunk, near black — 7 pieces tapering from ~0.2 m to a broken point, bent a
 *  little one way, 2–4 short stubs up its upper half (one forked now and then). */
function snag(b: Builder, x: number, z: number, y: number, h: number, seed: number, bark: RGB): void {
  let s = (seed * 2654435761) >>> 0
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const a = rnd() * 6.2832, lean = 0.02 + 0.07 * rnd(), ux = Math.cos(a), uz = Math.sin(a), r0 = 0.17 + 0.08 * rnd()
  const at = (t: number) => new GFX.Vector3(x + ux * lean * h * t * t + Math.sin(t * 7 + seed) * 0.08, y - 0.5 + (h + 0.5) * t, z + uz * lean * h * t * t + Math.cos(t * 5 + seed) * 0.08)
  const N = 7
  for (let k = 0; k < N; k++) {
    const t0 = k / N, t1 = (k + 1) / N
    b.log(at(t0), at(t1), Math.max(0.025, r0 * (1 - 0.88 * (t0 + t1) / 2)), shade(bark, 0.9 + 0.2 * rnd()))
  }
  const stubs = 2 + Math.floor(rnd() * 3)
  for (let k = 0; k < stubs; k++) {
    const t = 0.4 + 0.5 * rnd(), p = at(t), ba = rnd() * 6.2832, up = 0.5 + 0.6 * rnd(), len = (0.5 + 1.6 * rnd()) * (1.2 - t)
    const d = new GFX.Vector3(Math.cos(ba), up, Math.sin(ba)).normalize(), e = p.clone().addScaledVector(d, len * 2)
    const rr = Math.max(0.02, r0 * (1 - 0.88 * t) * 0.45)
    b.log(p, e, rr, bark)
    if (rnd() < 0.3) { const d2 = new GFX.Vector3(Math.cos(ba + 0.8), up + 0.4, Math.sin(ba + 0.8)).normalize(); b.log(e, e.clone().addScaledVector(d2, len), rr * 0.6, bark) }
  }
}
