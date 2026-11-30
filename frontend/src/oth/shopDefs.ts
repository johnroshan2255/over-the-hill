/** THE REPAIR SHOPS' places (Shops.ts — 2026-11-28, docs/PLAN_explore.md §5): kept apart from the shops' building so the
 *  map's loader (its worker: mapPrep.ts — the dead ends' joins keep off them) and scripts/oth/events.mjs read them too. */
export interface ShopDef { id: number; name: string; x: number; z: number; rot: number }
export const SHOPS: ShopDef[] = [
  { id: 410, name: 'Summit Repairs', x: 858, z: -448, rot: -0.975 },
  { id: 411, name: 'Falls Road Garage', x: 322, z: 510, rot: 0.111 },
  { id: 412, name: 'Northfork Repairs', x: 4, z: 1346, rot: 0.852 },
  { id: 413, name: "Hank's Repairs", x: -311, z: -781, rot: -1.909 },
]
