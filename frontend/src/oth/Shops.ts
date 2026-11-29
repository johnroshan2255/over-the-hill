import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { Builder, splitMeshes, woodMaterial } from './Bridges'
import { box, C } from './Kit'
import { SHOP } from './Locations'
import type { Landmark } from './MapData'
import type { Tier } from './quality'
import type { TerrainShadow } from './TerrainShadow'

/**
 * THE REPAIR SHOPS (2026-11-28 — docs/PLAN_explore.md §5, the user: "repair shops in the game for car repairing like
 * in GTA 5, and show those on the map"): GTA's Los Santos Customs — four workshops by the valley's tracks (sites found
 * flat by a track and clear of every place: scratchpad shopsite.mjs), built as landmarks (Locations.shop: the walls, the
 * sign, the bay open to the car). Drive in slowly: the ROLL-UP DOOR comes down (this file — one small mesh a shop,
 * moved, never rebuilt), the camera waits outside on the door, the car comes out mended and the price is taken (main.ts
 * `shopRepair`). On the map a wrench once its region is unlocked (Regions.hides).
 */
export interface ShopDef { id: number; name: string; x: number; z: number; rot: number }
export const SHOPS: ShopDef[] = [
  { id: 410, name: 'Summit Repairs', x: 858, z: -448, rot: -0.975 },
  { id: 411, name: 'Falls Road Garage', x: 322, z: 510, rot: 0.111 },
  { id: 412, name: 'Northfork Repairs', x: 4, z: 1346, rot: 0.852 },
  { id: 413, name: "Hank's Repairs", x: -311, z: -781, rot: -1.909 },
]

/** One shop as it stands: its landmark, its door (0 up … 1 down), the door's mesh. */
export interface Shop { l: Landmark; door: number; mesh: GFX.Object3D }

export class Shops {
  readonly list: Shop[] = []
  readonly group = new GFX.Group()

  constructor(places: Landmark[], atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4, ground: (x: number, z: number) => number) {
    const mat = woodMaterial(atmos, shadow, tier, farGrid)
    for (const l of places) {
      if (l.kind !== 'shop') continue
      // THE DOOR: corrugated steel the width of the opening and its height, built hanging down from its top (its
      // origin at the head) — rolled down by scaling it down from there
      const b = new Builder(l.id), W = SHOP.doorHW, H = SHOP.doorH
      box(b, 0, -H / 2, 0, W, H / 2, 0.035, [0.26, 0.27, 0.28])
      for (let y = -0.15; y > -H; y -= 0.22) box(b, 0, y, 0.04, W, 0.03, 0.02, [0.2, 0.21, 0.22])
      box(b, 0, -H + 0.06, 0.06, W, 0.06, 0.04, C.dark)
      const g = new GFX.Group()
      splitMeshes(b, [[0, b.count]], mat, g)
      const cr = Math.cos(l.rot), sr = Math.sin(l.rot), lz = SHOP.d / 2 + 0.06
      const x = l.x + lz * sr, z = l.z + lz * cr
      g.position.set(x, ground(x, z) + H, z)
      g.rotation.set(0, l.rot, 0)
      g.scale.set(1, 1e-3, 1)
      g.visible = false
      g.updateMatrixWorld(true)
      this.group.add(g)
      this.list.push({ l, door: 0, mesh: g })
    }
  }

  /** The shop whose BAY (x, z) is in — null: none. */
  bayAt(x: number, z: number): Shop | null {
    const B = SHOP.bay
    for (const s of this.list) {
      const dx = x - s.l.x, dz = z - s.l.z, cr = Math.cos(s.l.rot), sr = Math.sin(s.l.rot)
      const lx = dx * cr - dz * sr, lz = dx * sr + dz * cr
      if (Math.abs(lx) < B.x && lz > B.z0 && lz < B.z1) return s
    }
    return null
  }

  /** Where a car stands in the bay (its middle) and faces — world; out: the apron before the door. */
  spot(s: Shop, out = false): { x: number; z: number; heading: number } {
    const cr = Math.cos(s.l.rot), sr = Math.sin(s.l.rot), lz = out ? SHOP.d / 2 + 6 : -0.8
    // (driven in nose first: facing −z of the shop; out: the same way, the car backed out — it's the bay's way in)
    return { x: s.l.x + lz * sr, z: s.l.z + lz * cr, heading: s.l.rot }
  }

  /** Door `s` rolled to k (0 up … 1 down). */
  setDoor(s: Shop, k: number): void {
    s.door = Math.max(0, Math.min(1, k))
    s.mesh.visible = s.door > 0.002
    s.mesh.scale.y = Math.max(1e-3, s.door)
    s.mesh.updateMatrixWorld(true)
  }

  /** The nearest shop to (x, z) of those `ok` lets (null: none). */
  nearest(x: number, z: number, ok: (s: Shop) => boolean = () => true): Shop | null {
    let best: Shop | null = null, bd = Infinity
    for (const s of this.list) { if (!ok(s)) continue; const d = Math.hypot(s.l.x - x, s.l.z - z); if (d < bd) { bd = d; best = s } }
    return best
  }
}
