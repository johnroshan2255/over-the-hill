import type { Locker, Resolved, VehicleSpec } from './drivetrain/spec'
import { CLASS_DEFAULTS, curveTorque, resolveSpec, tyreRadius } from './drivetrain/spec'
import { TYRE_KINDS } from './drivetrain/tyre'
import { rangeMin } from './fuel'
import { CAP, ENGINE_LIMIT, GEARBOX_LIMIT, SPEEDO, stockLimitKmh } from './speed'

/**
 * THE GARAGE'S UPGRADES (2026-12-03 — docs/GARAGE.md; the user: "tire upgrade, power upgrade, engine upgrade, repair,
 * colour change, each needs money — we can upgrade all sorts of things like in GTA, and based on the upgrades our
 * vehicles will work in the game"): seven parts of a car, each in levels bought with ◆ at a garage (or from the pause
 * menu's GARAGE). An upgrade is DATA on the car's own spec sheet — its power, its gearbox, its springs and dampers, its
 * tyres' compound, its brakes, its lockers, its armour — so the car drives on the same simulation as ever, from a
 * different sheet (`upgradedSpec`); nothing here is per car. Each car keeps its own (journal.ts `upgrades`).
 *
 * EVERY LEVEL A STEP UP, ON EVERY CAR, FELT IN PLAY (2026-12-04 — the user: "each upgrade must show the increase in
 * stats … if I increase grip I must feel it in real play … make sure it works for all cars"): each level is RELATIVE
 * to the car's own part (its tread keeps its character, a better compound goes on it; its brakes gain on what they
 * were; its gearbox keeps its top gear), so no level is a step down for a car that came with a better part, and none
 * is nothing for a car that came with it. Measured in the simulation for every car and level, as the game drives
 * (full aids, the off-road assist on): tests/upfeel.test.ts.
 */
export type Part = 'engine' | 'gearbox' | 'suspension' | 'tyres' | 'brakes' | 'utility' | 'armour' | 'mileage'

export interface Level {
  name: string
  /** What it does, in a line (the garage's card). */
  line: string
  /** Its price (◆) — 0: the stock part. */
  price: number
  /** What it does to the car's sheet (the spec's own copy — `upgradedSpec`). */
  apply?: (s: VehicleSpec) => void
  /** Why it isn't for this car (the garage shows it, and sells it not) — none: it fits every car. */
  notFor?: (s: VehicleSpec) => string | null
}

export interface PartDef { id: Part; name: string; blurb: string; levels: Level[] }

type Axle = VehicleSpec['axles'][number]
const scalePower = (k: number, kt: number) => (s: VehicleSpec) => { s.power.peakPower *= k; s.power.peakTorque *= kt }
const eachAxle = (f: (a: Axle, s: VehicleSpec) => void) => (s: VehicleSpec) => { for (const a of s.axles) f(a, s) }
/** (an axle's own numbers as resolveSpec would take them: the sheet's, else its class's) */
const zetaOf = (a: Axle, s: VehicleSpec): [number, number] => a.zeta ?? CLASS_DEFAULTS[s.class].zeta
const hzOf = (a: Axle, s: VehicleSpec): number => a.springHz ?? CLASS_DEFAULTS[s.class].rideHz
const travelOf = (a: Axle): number => a.travel ?? (a.suspension === 'solid-coil' || a.suspension === 'solid-leaf' ? 0.28 : a.suspension === 'portal' ? 0.3 : 0.18)
/** The suspension: `cm` more wheel travel, springs × `hz`, dampers × `zeta` (bump and rebound).
 *  (2026-12-15: the stock dampers went up by half — spec.ts CLASS_DEFAULTS —, so firmer still buys little: each level
 *  now a little softer in the spring too, with its longer travel — 1.15 / 1.3 / 1.4 on the dampers alone no longer
 *  rode rough ground better level by level: tests/upfeel.test.ts.) */
const suspension = (cm: number, hz: number, zeta: number) => eachAxle((a, s) => {
  const z = zetaOf(a, s)
  a.travel = travelOf(a) + cm / 100
  a.springHz = hzOf(a, s) * hz
  a.zeta = [z[0] * zeta, z[1] * zeta]
})
/** The tyres' compound: × grip on the road and off it — on the car's own tread. */
const compound = (road: number, off: number) => eachAxle((a) => { a.grip = [road, off] })
/** The brakes: discs all round, × their torque, the garage's ABS (`abs` its level: 1 modern, 2 + the distribution, 3 race). */
const brakes = (gain: number, abs: 0 | 1 | 2 | 3) => (s: VehicleSpec) => {
  for (const a of s.axles) a.brake = 'disc'
  s.brakes = { ...s.brakes, gain, ...(abs ? { abs: true, absLevel: abs } : {}) }
}
/** The lockers that lock by themselves (fitted if the car hasn't them). */
/** (a front axle the engine turns: 4×4s and front-drives — a front locker is nothing on a rear-drive car) */
const drivesFront = (s: VehicleSpec): boolean => s.drive.layout !== 'FR' && s.drive.layout !== 'MR' && s.drive.layout !== 'RR'
const needsFront = (s: VehicleSpec): string | null => (drivesFront(s) ? null : 'Not for this car — its front wheels aren\'t driven.')
const autoLockers = (...l: Locker[]) => (s: VehicleSpec) => {
  const has = new Set(s.drive.lockers ?? [])
  for (const k of l) has.add(k)
  s.drive.lockers = [...has]
  s.drive.autoLock = [...l]
}
/** (the shift time and the driveline's efficiency as resolveSpec would take them, from the sheet's own or its defaults) */
const quicker = (shiftK: number, eff: number) => (s: VehicleSpec) => {
  const t = s.transmission
  t.shift = (t.shift ?? { manual: 0.38, auto: 0.32, dct: 0.12, cvt: 0, single: 0 }[t.kind]) * shiftK
  t.efficiency = Math.min(0.95, (t.efficiency ?? (t.kind === 'manual' || t.kind === 'single' ? 0.9 : 0.86)) + eff)
}
/** Every gear but the top one × k (shorter: more pull in each) — the top speed kept where it was; built for the car: no
 *  shorter than keeps 60–140 km/h each in the gear it was in (one more shift on the way costs more than the shorter gears give;
 *  up at 0.93 of the red line, as the sim's gearbox). */
const closeRatios = (k: number) => (s: VehicleSpec) => {
  const r = s.transmission.ratios, fin = s.transmission.final
  if (!r || r.length < 2 || !fin) return
  const rad = tyreRadius(s.axles[s.axles.length - 1].tyre), red = (((s.power.redline ?? s.power.powerRpm * 1.08) * Math.PI) / 30) * 0.93
  const gearFor = (g: number[], kmh: number) => g.findIndex((x) => ((red / (x * fin)) * rad * 3.6) >= kmh)
  const shorter = (kk: number) => r.map((g, i) => (i < r.length - 1 ? g * kk : g))
  const moreShifts = (g: number[]) => [60, 80, 100, 120, 140].some((v) => gearFor(g, v) > gearFor(r, v) && gearFor(r, v) >= 0)
  let kk = k
  while (kk > 1 && moreShifts(shorter(kk))) kk -= 0.005
  s.transmission.ratios = shorter(Math.max(1, kk))
}

export const PARTS: PartDef[] = [
  {
    id: 'engine', name: 'Engine', blurb: 'More power and torque, and the limiter raised: quicker off the line, up the hills, and a higher top speed.',
    levels: [
      { name: 'Stock engine', line: 'As it left the factory.', price: 0 },
      { name: 'Stage 1 ECU tune', line: '+8 % power, +6 % torque, top speed +10 % — the fuel, the timing and the limiter remapped.', price: 350, apply: scalePower(1.08, 1.06) },
      { name: 'Stage 2 intake & exhaust', line: '+16 % power, +12 % torque, top speed +20 % — it breathes in and out freely.', price: 800, apply: scalePower(1.16, 1.12) },
      { name: 'Stage 3 engine build', line: '+28 % power, +20 % torque, top speed +33 % — forged internals, a hotter cam, bigger injectors.', price: 1600, apply: scalePower(1.28, 1.2) },
    ],
  },
  {
    id: 'gearbox', name: 'Gearbox', blurb: 'Quicker shifts, less lost on the way to the wheels, more pull in every gear.',
    levels: [
      { name: 'Stock gearbox', line: 'As it left the factory.', price: 0 },
      { name: 'Street clutch & short shifter', line: 'Shifts 25 % quicker, 2 % more of the power reaches the wheels, top speed +2 %.', price: 300, apply: quicker(0.75, 0.02) },
      { name: 'Close-ratio race gearbox', line: 'Shifts 45 % quicker, 4 % more power through, every gear but the top 7 % shorter: more pull, top speed +4 %.', price: 900, apply: (s) => { quicker(0.55, 0.04)(s); closeRatios(1.07)(s) } },
    ],
  },
  {
    id: 'suspension', name: 'Suspension', blurb: 'More wheel travel and better dampers: the tyres stay on rough ground, the body calm after a jump.',
    levels: [
      { name: 'Stock suspension', line: 'As it left the factory.', price: 0 },
      { name: 'Off-road shocks', line: '+4 cm of wheel travel, springs 5 % softer, dampers 10 % firmer: less bounce over bumps, steadier landings.', price: 300, apply: suspension(4, 0.95, 1.1) },
      { name: 'Long-travel kit', line: '+7 cm of wheel travel, springs 10 % softer, dampers 15 % firmer: the wheels follow the ground, the body rides over it.', price: 750, apply: suspension(7, 0.9, 1.15) },
      { name: 'Trophy-truck suspension', line: '+14 cm of travel, springs 15 % softer, bypass dampers 20 % firmer: flat out over anything, a jump soaked up.', price: 1500, apply: suspension(14, 0.85, 1.2) },
    ],
  },
  {
    id: 'tyres', name: 'Tyres', blurb: 'The rubber is all the grip there is — to turn, to pull and to stop, on the road and off it.',
    levels: [
      { name: 'Stock tyres', line: 'As it left the factory.', price: 0 },
      { name: 'Premium all-terrain tyres', line: '+12 % grip off the road, +4 % on it: tighter turns, quicker starts, shorter stops.', price: 300, apply: compound(1.04, 1.12) },
      { name: 'Mud-terrain tyres', line: 'Big open lugs: +25 % grip off the road, +6 % on it.', price: 650, apply: compound(1.06, 1.25) },
      { name: 'Competition tyres', line: 'Soft, deep and siped: +40 % grip off the road, +10 % on it.', price: 1200, apply: compound(1.1, 1.4) },
    ],
  },
  {
    id: 'brakes', name: 'Brakes', blurb: 'Stop shorter, on the road and off it, and keep steering while you do.',
    levels: [
      { name: 'Stock brakes', line: 'As it left the factory.', price: 0 },
      { name: 'Uprated pads & ABS', line: 'Discs all round, 15 % more stopping power, a modern ABS that holds each tyre near its grip.', price: 250, apply: brakes(1.15, 1) },
      { name: 'Big brakes & EBD', line: '25 % more stopping power, the ABS sharing it out: every wheel braked as hard as it can take.', price: 550, apply: brakes(1.25, 2) },
      { name: 'Race brakes & ABS', line: 'Big rotors, four-pot callipers, 40 % more stopping power and a race ABS at the very edge: the shortest stops.', price: 1000, apply: brakes(1.4, 3) },
    ],
  },
  {
    id: 'utility', name: 'Utility', blurb: 'For the worst of the ground: lockers that lock by themselves when a wheel spins — a wheel in the air, one on ice.',
    levels: [
      { name: 'Stock driveline', line: 'As it left the factory.', price: 0 },
      { name: 'Rear auto-locker', line: 'When a rear wheel spins at a crawl (a wheel in the air, one on ice) both rear wheels turn together: the one that grips pulls you out.', price: 400, apply: autoLockers('rear') },
      { name: 'Front & rear auto-lockers', line: 'Both axles lock by themselves at a crawl: all four wheels pull, whatever touches.', price: 900, apply: autoLockers('rear', 'front'), notFor: needsFront },
      { name: 'Pro auto-lockers', line: 'Both lockers bite at the first slip and stay in to 55 km/h: through a rutted, icy stretch at speed, not only at a crawl.', price: 1400, apply: (s) => { autoLockers('rear', 'front')(s); s.drive.autoQuick = true }, notFor: needsFront },
    ],
  },
  {
    id: 'armour', name: 'Armour', blurb: 'Crashes do less to the body, the glass, the axles and the engine.',
    levels: [
      { name: 'Stock body', line: 'As it left the factory.', price: 0 },
      { name: 'Bull bar & skid plates', line: 'Crashes hit 25 % softer. +40 kg.', price: 400, apply: (s) => { s.mass.kerb += 40 } },
      { name: 'Reinforced body', line: 'Crashes hit 45 % softer. +80 kg.', price: 900, apply: (s) => { s.mass.kerb += 80 } },
      { name: 'Roll cage & armour', line: 'Crashes hit 60 % softer. +150 kg.', price: 1700, apply: (s) => { s.mass.kerb += 150 } },
    ],
  },
  // MILEAGE (2026-12-12 — docs/PLAN_fuel_chute.md §5.2, the user: "a new upgrade option in the garage, mileage"): less
  // petrol burnt a kilometre, then a bigger tank — a full tank's range (fuel.ts rangeMin)
  {
    id: 'mileage', name: 'Mileage', blurb: 'Less petrol burnt for every kilometre — and at the top a bigger tank: further between the pumps.',
    levels: [
      { name: 'Stock fuel system', line: 'As it left the factory.', price: 0 },
      { name: 'Tuned injection', line: 'Burns 12 % less petrol.', price: 350, apply: (s) => { s.fuelUse = 0.88 } },
      { name: 'Economy tune', line: 'Burns 25 % less petrol.', price: 800, apply: (s) => { s.fuelUse = 0.75 } },
      { name: 'Long-range tank', line: 'Burns 25 % less, and a tank half as big again.', price: 1400, apply: (s) => { s.fuelUse = 0.75; s.tankScale = 1.5 } },
    ],
  },
]

/** What each armour level leaves of a crash's force (Damage.ts `toughness`). */
export const ARMOUR = [1, 0.75, 0.55, 0.4]

/** A car's upgrades: each part's FITTED level and the highest BOUGHT (a lower one is fitted back for nothing). */
export type Upgrades = Partial<Record<Part, [fitted: number, bought: number]>>

export const partDef = (p: Part): PartDef => PARTS.find((d) => d.id === p)!
export const fitted = (u: Upgrades | undefined, p: Part): number => Math.max(0, Math.min(partDef(p).levels.length - 1, u?.[p]?.[0] ?? 0))
export const bought = (u: Upgrades | undefined, p: Part): number => Math.max(fitted(u, p), Math.min(partDef(p).levels.length - 1, u?.[p]?.[1] ?? 0))
/** What level `k` of part `p` costs now: nothing if it's been bought (or is the stock part). */
export const priceOf = (u: Upgrades | undefined, p: Part, k: number): number => (k <= bought(u, p) ? 0 : partDef(p).levels[k].price)
/** (a save's upgrades, made safe: only the parts there are, each level in range) */
export function cleanUpgrades(raw: unknown): Upgrades {
  const out: Upgrades = {}
  if (!raw || typeof raw !== 'object') return out
  for (const d of PARTS) {
    const v = (raw as Record<string, unknown>)[d.id]
    if (!Array.isArray(v)) continue
    const n = d.levels.length - 1, f = Math.max(0, Math.min(n, v[0] | 0)), b = Math.max(f, Math.min(n, v[1] | 0))
    if (f || b) out[d.id] = [f, b]
  }
  return out
}
/** How many parts are upgraded (the garage's tile). */
export const upgradedCount = (u: Upgrades | undefined): number => PARTS.filter((d) => fitted(u, d.id) > 0).length

/** THE SHEET with the upgrades fitted: a deep copy of `spec`, each part's fitted level applied in turn. */
export function upgradedSpec(spec: VehicleSpec, u: Upgrades | undefined): VehicleSpec {
  const s = structuredClone(spec) as VehicleSpec
  for (const d of PARTS) {
    const k = fittedFor(spec, u, d.id)
    if (k > 0) d.levels[k].apply?.(s)
  }
  return s
}
/** The level of `p` that works on the car of sheet `spec`: the fitted one, or — one not for this car (an old save's,
 *  or the bars' FULL) — the best below it that is. */
export function fittedFor(spec: VehicleSpec, u: Upgrades | undefined, p: Part): number {
  const L = partDef(p).levels
  let k = fitted(u, p)
  while (k > 0 && L[k].notFor?.(spec)) k--
  return k
}
/** Why level `k` of part `p` isn't for the car of sheet `spec` (null: it is). */
export const notFor = (spec: VehicleSpec, p: Part, k: number): string | null => partDef(p).levels[k]?.notFor?.(spec) ?? null

// ------------------------------------------------------------------------------------------------- the numbers
/**
 * The car's numbers as the garage shows them — each part moves at least one (PART_STATS): kW, N·m, kg; 0–60 on the dial (s)
 * and the top speed on the dial (speed.ts: its limiter × SPEEDO); grip on the road and off it (× the road's, 1 a plain road tyre's on asphalt); the
 * stop from 100 km/h (m, on asphalt as the game brakes — the ABS's own share in it); wheel travel (cm); TRACTION (0
 * open diffs, 0.5 lockers by hand in low range, 1 / 2 auto-lockers, 3 the pro ones); toughness (× a crash's force).
 */
export interface CarNumbers { power: number; torque: number; weight: number; accel: number; topSpeed: number; roadGrip: number; offroad: number; stop: number; travel: number; traction: number; toughness: number; range: number }

/** Which numbers each part moves (the garage shows those beside its levels). */
export const PART_STATS: Record<Part, (keyof CarNumbers)[]> = {
  engine: ['power', 'torque', 'accel', 'topSpeed'],
  gearbox: ['topSpeed', 'accel', 'power', 'torque'], // (its top speed first: 0–60 on the dial is all in first gear — speed.ts)
  suspension: ['travel', 'offroad', 'accel', 'topSpeed'],
  tyres: ['roadGrip', 'offroad', 'stop', 'accel'],
  brakes: ['stop', 'roadGrip', 'offroad', 'accel'],
  utility: ['traction', 'offroad', 'accel', 'topSpeed'],
  armour: ['toughness', 'weight', 'accel', 'topSpeed'],
  mileage: ['range'],
}

/** (the sheet resolved without its model: the wheels where its tyres put them — the garage has no model to measure) */
function resolveBare(s: VehicleSpec): Resolved {
  const wheelPos: [number, number, number][] = []
  s.axles.forEach((a, i) => { const r = tyreRadius(a.tyre), z = -1.4 + (2.8 * i) / Math.max(1, s.axles.length - 1); wheelPos.push([-0.8, r, z], [0.8, r, z]) })
  return resolveSpec(s, { wheelPos, half: { x: 0.95, y: 0.95, z: 2.2 } })
}

/** A car's top speed (km/h, estimated): the lower of where its power meets the air and the road, and its top gear at the
 *  red line. With `stock` given and a published top speed, scaled from that (the sheet's real figure). */
export function topSpeedOf(s: VehicleSpec, stock?: VehicleSpec): number {
  const est = (v: VehicleSpec) => {
    const P = v.power.peakPower * 1000 * (v.transmission.efficiency ?? 0.88)
    const cdA = v.aero?.cdA ?? (v.aero?.cd && v.aero.frontalArea ? v.aero.cd * v.aero.frontalArea : 1.2)
    const m = v.mass.kerb, crr = 0.015
    let lo = 1, hi = 120
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (0.6 * cdA * mid ** 3 + crr * m * 9.81 * mid > P) hi = mid; else lo = mid }
    const t = v.transmission, r = tyreRadius(v.axles[v.axles.length - 1].tyre)
    const red = v.power.redline ?? v.power.powerRpm * 1.08
    const gTop = t.ratios?.[t.ratios.length - 1] ?? 1
    const gear = t.final ? ((red * Math.PI) / 30) * r / (gTop * t.final) : Infinity
    return Math.min(lo, gear) * 3.6
  }
  const pub = stock?.published?.topSpeed ?? s.published?.topSpeed
  if (stock && pub) return Math.round(pub * est(s) / est(stock))
  return Math.round(est(s))
}

/** 0–100 km/h (s), estimated: the car as a point on asphalt, in each gear its engine's torque through the gearbox, the
 *  driven tyres' grip the most it can push (the launch control's), nothing pushed while it shifts, the air and the road
 *  against it. */
function zeroTo100(R: Resolved, kmh = 100): number {
  const P = R.power, gb = R.gearbox, M = R.mass, g = 9.81
  const drivenI = R.axles.map((a, i) => (a.driven && (R.drive.layout !== 'part-time-4WD' || i === R.axles.length - 1) ? i : -1)).filter((i) => i >= 0)
  const share = drivenI.reduce((s, i) => s + R.axles[i].share, 0) || 1, ax = R.axles[drivenI[0] ?? R.axles.length - 1]
  const mu = TYRE_KINDS[ax.tyreKind].mu * ax.grip[0], r = ax.radius
  // (the launch control's cap: 95 % of what the driven tyres hold — the rear's load grown a little as it squats)
  const grip = 0.95 * mu * g * M * Math.min(1, share + 0.08)
  // (the off-road assist's torque — on by default: SETTINGS › DRIVING; the numbers are the car as it's driven)
  const boost = 1.6
  const ratios = gb.kind === 'cvt' || gb.kind === 'single' ? null : gb.ratios
  let v = 0, t = 0, gear = 0, shifting = 0
  const dt = 0.01
  while (v < kmh / 3.6 && t < 90) {
    let F = 0
    if (shifting > 0) shifting -= dt
    else if (ratios) {
      const G = ratios[gear] * gb.final, w = (v / r) * G
      if (w > P.wRedline * 0.93 && gear < ratios.length - 1) { gear++; shifting = gb.shift; continue }
      F = (boost * curveTorque(P, Math.max(w, P.wTorque[0])) * G * gb.efficiency) / r
    } else F = boost * Math.min((P.peakPower * gb.efficiency) / Math.max(v, 1), (P.peakTorque * gb.range[0] * gb.final * gb.efficiency) / r)
    F = Math.min(F, grip) - 0.5 * 1.2 * R.cdA * v * v - 0.015 * M * g
    v += (Math.max(0, F) / M) * dt
    t += dt
  }
  return t + 0.6 // (the clutch's bite and the first wheelspin)
}

/** The stop from 100 km/h (m) on asphalt as the game brakes it (full aids: an assist ABS on every car — the car's own, or
 *  the garage's finer one): the brakes' torque or the tyres' grip, whichever runs out first — fitted to the sim's own
 *  stops, every car at every brake level, stock and competition tyres (within 3 m). Without an
 *  ABS of its own a car's rear brakes are proportioned down and it is the torque that runs out (0.8 of it); with one,
 *  the grip, × what the ABS keeps of it (the assist's 78 %, the garage's 82 / 87.5 / 89 % — level 2 fills each wheel to 88 % since 2026-12-04, Drivetrain). */
function stopFrom100(R: Resolved, kmh = 100): number {
  const mu = TYRE_KINDS[R.axles[0].tyreKind].mu * R.axles[0].grip[0]
  const torque = (R.brakes.abs ? 0.92 : 0.8) * R.brakes.maxDecel
  const keep = [0.78, 0.815, 0.875, 0.89][R.brakes.absLevel] ?? 0.78
  const a = Math.min(torque, mu * keep) * 9.81
  return (kmh / 3.6) ** 2 / (2 * a)
}

/** THE SPEED LIMITER of car `spec` (its stock sheet) with upgrades `u` (km/h, real — speed.ts): its stock one × the
 *  engine's stage × the gearbox's, never over CAP. */
export function speedLimitKmh(spec: VehicleSpec, u: Upgrades | undefined): number {
  const base = stockLimitKmh(spec.published?.topSpeed ?? topSpeedOf(spec), spec.mass.kerb)
  return Math.min(CAP, base * (ENGINE_LIMIT[fittedFor(spec, u, 'engine')] ?? 1) * (GEARBOX_LIMIT[fittedFor(spec, u, 'gearbox')] ?? 1))
}

export function numbersOf(s: VehicleSpec, u: Upgrades | undefined, stock?: VehicleSpec): CarNumbers {
  const R = resolveBare(s), a0 = R.axles[0], kind = TYRE_KINDS[a0.tyreKind]
  // (as the game drives it, not the sheet's published figure — the off-road assist's torque makes most quicker: within
  //  ~1 s of the sim's own on every car, each upgrade's change within a few %)
  // (the speedometer's numbers — speed.ts: 0–60 on its dial, the stop from 100 on it; the top speed the limiter's)
  const accel = zeroTo100(R, 60 / SPEEDO)
  const auto = R.drive.autoLock.length
  return {
    power: s.power.peakPower, torque: s.power.peakTorque, weight: s.mass.kerb,
    accel: Math.round(accel * 10) / 10,
    topSpeed: Math.round(speedLimitKmh(stock ?? s, u) * SPEEDO),
    roadGrip: kind.mu * a0.grip[0], offroad: kind.mu * kind.offroad * a0.grip[1],
    stop: Math.round(stopFrom100(R, 100 / SPEEDO) * 10) / 10,
    travel: Math.round(R.axles.reduce((m, a) => m + a.travel, 0) / R.axles.length * 100),
    // (0.5: the car's own lockers, put in with low range (4) — the offroader's, the Gelände's)
    traction: auto + (R.drive.autoQuick ? 1 : 0) + (!auto && R.drive.lockers.some((l) => l !== 'centre') ? 0.5 : 0),
    toughness: 1 / ARMOUR[fitted(u, 'armour')],
    // (minutes of ordinary driving on a full tank — fuel.ts)
    range: rangeMin(s),
  }
}
