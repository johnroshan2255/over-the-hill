/** THE PETROL STATIONS' places (2026-12-12 — docs/PLAN_fuel_chute.md §5.3; Pumps.ts, Locations.fuelStation): six out on
 *  the outland's roads, the farthest apart of every flat, dry, clear site beside a way (scripts/harness/pumpsites.mjs),
 *  each facing its way (its front, +z of its own frame). The four repair shops' pumps are the others (Pumps.ts). */
export interface PumpDef { id: number; name: string; x: number; z: number; rot: number }
export const PUMPS: PumpDef[] = [
  { id: 414, name: 'Far Corner Fuel', x: 5474, z: 5136, rot: 2.678 },
  { id: 415, name: 'Westreach Fuel', x: -5450, z: 2179, rot: 2.543 },
  { id: 416, name: 'Southgate Fuel', x: -3063, z: -4866, rot: 0.927 },
  { id: 417, name: 'North Road Fuel', x: -2069, z: 5337, rot: -1.889 },
  { id: 418, name: 'Mesa Road Fuel', x: 4700, z: -2549, rot: -1.09 },
  { id: 419, name: 'Eastern Fuel', x: 4877, z: 1455, rot: -2.16 },   // (moved 2026-12-18 out of the sea, lakeland.ts — onto The Shallows' headland, by its road)
]
