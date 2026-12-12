import * as GFX from './gfx'
import { FUEL_STN, SHOP } from './Locations'
import type { Landmark } from './MapData'
import { markerMaterial, markerMesh, type MarkerUniforms } from './Marker'

/**
 * THE PETROL PUMPS (2026-12-12 — docs/PLAN_fuel_chute.md §5.3, the user: "petrol pump machines … a yellow circle, the
 * car drives to the circle, then it shows the option to buy petrol"): a yellow circle (Marker.ts, the garages') beside
 * every pump — the six PETROL STATIONS' (Locations.fuelStation — pumpDefs.ts) and the four REPAIR SHOPS' (the pump on
 * each one's apron, Locations.shop). Stopped in one — in the car or on foot —, the pump's card (main.ts `pumpCard`):
 * FILL THE TANK by the litre, BUY CANS. On the map from the start (the stations: Chart.drawPlace's red square; the
 * shops' wrench). Its cost: a circle near (< 400 m) is one draw of ~290 triangles; none farther.
 */
export interface Pump { l: Landmark; name: string; x: number; z: number; mesh: GFX.Mesh; u: MarkerUniforms }

/** The pump's circle: its radius (m) and its column's height. */
export const PUMP_MARK = { r: 2.2, h: 1.1 } as const

export class Pumps {
  readonly list: Pump[] = []
  readonly group = new GFX.Group()

  constructor(places: Landmark[], ground: (x: number, z: number) => number) {
    for (const l of places) {
      // (a station's: beside its island; a shop's: beside the pump on its apron, left of the garage's own circle)
      const at = l.kind === 'fuel' ? FUEL_STN.mark : l.kind === 'shop' ? { x: -SHOP.w / 2 + 0.4 - 2.9, z: SHOP.d / 2 + 3.2 } : null
      if (!at) continue
      const cr = Math.cos(l.rot), sr = Math.sin(l.rot)
      const x = l.x + at.x * cr + at.z * sr, z = l.z - at.x * sr + at.z * cr
      const { mat, u } = markerMaterial()
      const mesh = markerMesh(x, z, PUMP_MARK.r, PUMP_MARK.h, ground, mat)
      mesh.visible = false
      this.group.add(mesh)
      this.list.push({ l, name: l.kind === 'fuel' ? l.name : `${l.name} pump`, x, z, mesh, u })
    }
  }

  /** The pump whose circle (x, z) stands in — null: none. */
  markAt(x: number, z: number): Pump | null {
    for (const p of this.list) if ((x - p.x) ** 2 + (z - p.z) ** 2 < (PUMP_MARK.r + 0.4) ** 2) return p
    return null
  }

  /** The nearest pump to (x, z) — and how far (m). */
  nearest(x: number, z: number): { p: Pump; d: number } | null {
    let best: Pump | null = null, bd = Infinity
    for (const p of this.list) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p } }
    return best ? { p: best, d: bd } : null
  }

  /** (each frame) a circle drawn only near the camera; `off`: one we're using (its card open) not drawn. */
  update(cx: number, cz: number, off: Pump | null = null): void {
    for (const p of this.list) {
      const on = p !== off && (p.x - cx) ** 2 + (p.z - cz) ** 2 < 400 * 400
      if (p.mesh.visible !== on) p.mesh.visible = on
    }
  }
}
