/**
 * THE CARS' SPEEDS (2026-12-14 — the user, from a friend: "cars are too fast for this game … reduce the overall speed
 * like in Over the Hill … upgrades must work based on that … every car has its own … in the speedometer show like 100
 * but actually it's like 40"; the range chosen then: ~28 → 48 km/h, stock → fully upgraded; later that day, after
 * the map driven at it — "set it to 32-42 stock, cap 56 … downhill must also work like in over the hill": 32 → 56).
 *
 * Over the Hill (Funselektor's — the community's figures, overthehill.app): each class has a SPEED LIMITER that cuts
 * the throttle at its top speed — Trail 27 / 31 / 34 km/h (stock / Engine Stage 2 / 3), Wagon 29 / 32 / 36,
 * Workhorse 22 / 25 / 29, Expedition 20 / 23 / 27: the heavier the slower, the engine's stages ~+15 % and ~+33 %.
 *
 * Ours the same way, a little quicker for a far bigger map: a LIMITER on every car (VehicleSim `speedLimit` — the
 * throttle eased off over the last 8 % below it; reverse at half of it), its STOCK speed from the car's own sheet
 * (its real top speed — 95 … 235 km/h → 32 … 42 — less 1 km/h a tonne over 2 t: no two sheets the same speed but
 * where their figures are), the ENGINE's three stages × 1.10,
 * 1.20, 1.33 and the GEARBOX's × 1.02 … 1.05 on it (upgrades.ts `speedLimitKmh`), never over CAP. The car itself is the
 * same simulation, its power and gears its own: only how fast it may go is held.
 *
 * DOWN A HILL (VehicleSim `governed` — the user: "downhill must also work like in over the hill … it may pass the limit
 * because gravity"): Over the Hill's limiter only cuts the gas, so a slope does carry its cars past it — but not far:
 * their gearing is short (the class sheets': top gear ~20–28 : 1 against a 4 000–5 000 rpm rev limit, ~24–36 km/h),
 * so the engine holds them some 20–30 % over the stock limiter at most. Ours the same: gravity takes the car past its
 * limiter, and the further past, the harder it is held back through its own wheels (the brakes eased on from 2 % over
 * — a 10° road ~8 % over, 20° ~15 %, 30° ~25 %), gas or no gas, forward and backing; where the tyres can't hold (ice,
 * a wet clay bank) it slides as it would. Not in the air, not on a tow.
 *
 * THE SPEEDOMETER shows SPEEDO × the real speed (the HUD's number, the cockpit's needle, the garage's figures): a car
 * at its 40 km/h reads 100.
 */
export const SPEEDO = 2.5
/** the stock limiter's range (km/h, real) and the most any car may be upgraded to */
export const STOCK_LO = 32
export const STOCK_HI = 42
export const CAP = 56
/** the real top speeds (km/h) the stock range is read across: the slowest sheet's (the Powerline, ~100) … the E30's */
const TOP_LO = 95, TOP_HI = 235
/** past the limiter the car is HELD BACK (the brakes' share, 0 … 1): from this × the limit, full at this × — the
 *  steeper the slope the further past it runs, never away */
export const HOLD_FROM = 1.02
export const HOLD_FULL = 1.45
/** the engine's levels and the gearbox's on the limiter */
export const ENGINE_LIMIT = [1, 1.1, 1.2, 1.33]
export const GEARBOX_LIMIT = [1, 1.02, 1.04]

/** A car's stock limiter (km/h, real) from its real top speed (km/h — the sheet's published figure) and weight (kg). */
export function stockLimitKmh(realTop: number | undefined, kg: number | undefined): number {
  const t = realTop ?? 150
  const v = STOCK_LO + ((t - TOP_LO) / (TOP_HI - TOP_LO)) * (STOCK_HI - STOCK_LO) - Math.max(0, ((kg ?? 1800) - 2000) / 1000)
  return Math.max(STOCK_LO, Math.min(STOCK_HI, v))
}

/** What the speedometer shows for a real speed (km/h). */
export const shownKmh = (real: number): number => real * SPEEDO
