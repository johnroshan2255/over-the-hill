/**
 * THE CARS' SPEEDS (2026-12-14 — the user, from a friend: "cars are too fast for this game … reduce the overall speed
 * like in Over the Hill … upgrades must work based on that … every car has its own … in the speedometer show like 100
 * but actually it's like 40"; the range chosen: ~28 → 48 km/h, stock → fully upgraded).
 *
 * Over the Hill (Funselektor's — the community's figures, overthehill.app): each class has a SPEED LIMITER that cuts
 * the throttle at its top speed — Trail 27 / 31 / 34 km/h (stock / Engine Stage 2 / 3), Wagon 29 / 32 / 36,
 * Workhorse 22 / 25 / 29, Expedition 20 / 23 / 27: the heavier the slower, the engine's stages ~+15 % and ~+33 %.
 *
 * Ours the same way, a little quicker for a far bigger map: a LIMITER on every car (VehicleSim `speedLimit` — the
 * throttle eased off over the last 8 % below it; reverse at half of it), its STOCK speed from the car's own sheet
 * (its real top speed — 130 … 235 km/h → 26 … 36 — less 2 km/h a tonne over 2 t), the ENGINE's three stages × 1.10,
 * 1.20, 1.33 and the GEARBOX's × 1.02 … 1.05 on it (upgrades.ts `speedLimitKmh`), never over CAP. The car itself is the
 * same simulation, its power and gears its own: only how fast it may go is held.
 *
 * THE SPEEDOMETER shows SPEEDO × the real speed (the HUD's number, the cockpit's needle, the garage's figures): a car
 * at its 40 km/h reads 100.
 */
export const SPEEDO = 2.5
/** the stock limiter's range (km/h, real) and the most any car may be upgraded to */
export const STOCK_LO = 26
export const STOCK_HI = 36
export const CAP = 48
/** the engine's levels and the gearbox's on the limiter */
export const ENGINE_LIMIT = [1, 1.1, 1.2, 1.33]
export const GEARBOX_LIMIT = [1, 1.02, 1.04]

/** A car's stock limiter (km/h, real) from its real top speed (km/h — the sheet's published figure) and weight (kg). */
export function stockLimitKmh(realTop: number | undefined, kg: number | undefined): number {
  const t = realTop ?? 150
  const v = STOCK_LO + ((t - 130) / (235 - 130)) * (STOCK_HI - STOCK_LO) - Math.max(0, ((kg ?? 1800) - 2000) / 1000) * 2
  return Math.max(24, Math.min(STOCK_HI, v))
}

/** What the speedometer shows for a real speed (km/h). */
export const shownKmh = (real: number): number => real * SPEEDO
