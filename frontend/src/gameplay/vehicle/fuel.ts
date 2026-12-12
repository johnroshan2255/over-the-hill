import type { VehicleSpec } from './drivetrain/spec'

/**
 * PETROL (2026-12-12 — docs/PLAN_fuel_chute.md §5; the user: "now we need petrol in our cars … a new upgrade option in
 * the garage, mileage … 5 petrol cans at most a player, 50 each … bought at petrol pumps"). Every car has a TANK (its
 * litres from its size — `tankLitres`) and burns it as it is driven: a little idling, more the harder the throttle is
 * pressed (`burn`), sped up as the plane's is (Plane.ts FUEL_TIME) — A FULL TANK IS ~30 MIN OF ORDINARY DRIVING. The
 * level is a share of the tank (0 … 1), each car its own (journal.ts `fuel`), saved with the journey. Out of it: the
 * engine stops, the car rolls (Vehicle.ts) — a can, a friend's can (co-op), or the tow.
 *
 * The garage's MILEAGE (upgrades.ts) is the sheet's `fuelUse` (× the burn) and `tankScale` (× the tank).
 */
export const FUEL = {
  /** minutes a full tank lasts at the AVERAGE throttle below (ordinary driving: on and off it, hills, bends) */
  fullMin: 30,
  avgThrottle: 0.55,
  /** the burn idling, against flat out (1) */
  idle: 0.12,
  /** the warning under this share of the tank */
  lowAt: 0.15,
  /** A CAN: a quarter of the tank (four fill an empty one), 50 ◆, five carried at most */
  canShare: 0.25,
  canPrice: 50,
  cans: 5,
  /** AT A PUMP: the tank filled for 1.2 ◆ a hundredth of it — a full tank 120 ◆ (cans: 200 ◆) */
  pricePerTank: 120,
} as const

/** A car's tank (litres): by its size — 50 L a small car, ~70 a big 4×4, ~110 a truck; × the long-range tank. */
export function tankLitres(s: VehicleSpec): number {
  return Math.round((20 + s.mass.kerb * 0.025) * (s.tankScale ?? 1))
}

/** The share of the tank burnt in `dt` s at `throttle` (|…| 0 … 1; 0 idling), on the sheet `s` (its Mileage).
 *  `running`: the engine on — nothing burnt when it isn't. */
export function burn(dt: number, throttle: number, s: VehicleSpec | null, running = true): number {
  if (!running) return 0
  const t = Math.min(1, Math.abs(throttle))
  const per = (FUEL.idle + (1 - FUEL.idle) * t) / (FUEL.fullMin * 60 * (FUEL.idle + (1 - FUEL.idle) * FUEL.avgThrottle))
  return per * dt * (s?.fuelUse ?? 1) / (s?.tankScale ?? 1)
}

/** Minutes a full tank lasts at the average throttle, on the sheet `s` (the garage's RANGE). */
export function rangeMin(s: VehicleSpec): number {
  return Math.round((FUEL.fullMin * (s.tankScale ?? 1)) / (s.fuelUse ?? 1))
}

/** What filling the tank from `level` costs at a pump (◆, 0 when full). */
export function fillPrice(level: number): number {
  return Math.max(0, Math.ceil((1 - Math.max(0, Math.min(1, level))) * FUEL.pricePerTank))
}
