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
 * (its real top speed read across the range, less for its weight — `stockLimitKmh`), the ENGINE's three stages × 1.10,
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
 * THE SPEEDOMETER shows SPEEDO × the real speed (the HUD's number, the cockpit's needle, the garage's figures): the
 * start's car at its stock 62 km/h reads 100.
 *
 * QUICKER AGAIN (2026-12-14, night — the user, after driving it: "still the speed feels slow make 60 -90, differs for
 * other cars, max low 55 max high 90 … make sure upgrade works accordingly … don't have same speed setting for all
 * cars"): the slowest car's stock limiter 55 km/h, the fastest fully upgraded 90 — stock 55 … 65, each car's own (its
 * real top speed read across three points, so the thirteen 4×4s between 125 and 165 km/h are told apart; less 1 km/h
 * a tonne over the lightest's 1.2 t), the engine's and the gearbox's levels on it as before (× 1.38 at their top: 76 …
 * 90, no car at the cap before its last level). The dial × 1.6 (was × 2.5): what it reads at a car's limiter is what
 * it read before — the start's car ~100 stock, ~136 upgraded. Reverse at half the limiter, never over 30 km/h.
 */
export const SPEEDO = 1.6
/** the stock limiter's range (km/h, real) and the most any car may be upgraded to */
export const STOCK_LO = 55
export const STOCK_HI = 65
export const CAP = 90
/** backing: half the limiter, never over this (km/h) */
export const REVERSE_MAX = 30
/** the real top speeds (km/h) the stock range is read across, and how far up it each stands (0 … 1): the slowest
 *  sheet's (the Powerline, ~100, heavy) … the 4×4s' upper end … the E30's — two slopes, the 4×4s given most of it */
const TOPS: [number, number][] = [[89, 0], [170, 0.85], [235, 1]]
/** less for its weight: km/h a tonne over the lightest car's */
const KG_FROM = 1200, KMH_A_TONNE = 1
/** past the limiter the car is HELD BACK (the brakes' share, 0 … 1): from this × the limit, full at this × — the
 *  steeper the slope the further past it runs, never away */
export const HOLD_FROM = 1.02
export const HOLD_FULL = 1.45
/** the engine's levels and the gearbox's on the limiter */
export const ENGINE_LIMIT = [1, 1.1, 1.2, 1.33]
export const GEARBOX_LIMIT = [1, 1.02, 1.04]

/** A car's stock limiter (km/h, real) from its real top speed (km/h — the sheet's published figure) and weight (kg). */
export function stockLimitKmh(realTop: number | undefined, kg: number | undefined): number {
  const t = Math.max(TOPS[0][0], Math.min(TOPS[TOPS.length - 1][0], realTop ?? 150))
  let k = 0
  for (let i = 1; i < TOPS.length; i++) if (t >= TOPS[i - 1][0]) k = TOPS[i - 1][1] + ((t - TOPS[i - 1][0]) / (TOPS[i][0] - TOPS[i - 1][0])) * (TOPS[i][1] - TOPS[i - 1][1])
  const v = STOCK_LO + k * (STOCK_HI - STOCK_LO) - (Math.max(0, (kg ?? 1800) - KG_FROM) / 1000) * KMH_A_TONNE
  return Math.max(STOCK_LO, Math.min(STOCK_HI, v))
}

/** What the speedometer shows for a real speed (km/h). */
export const shownKmh = (real: number): number => real * SPEEDO
