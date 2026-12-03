import type { Locker, TyreKind, VehicleSpec } from './drivetrain/spec'
import { tyreRadius } from './drivetrain/spec'

/**
 * THE GARAGE'S UPGRADES (2026-12-03 — docs/GARAGE.md; the user: "tire upgrade, power upgrade, engine upgrade, repair,
 * colour change, each needs money — we can upgrade all sorts of things like in GTA, and based on the upgrades our
 * vehicles will work in the game"): seven parts of a car, each in levels bought with ◆ at a garage (or from the pause
 * menu's GARAGE). An upgrade is DATA on the car's own spec sheet — its power, its gearbox, its springs and dampers, its
 * tyres' compound, its brakes, its lockers, its armour — so the car drives on the same simulation as ever, from a
 * different sheet (`upgradedSpec`); nothing here is per car. Each car keeps its own (journal.ts `upgrades`).
 */
export type Part = 'engine' | 'gearbox' | 'suspension' | 'tyres' | 'brakes' | 'utility' | 'armour'

export interface Level {
  name: string
  /** What it does, in a line (the garage's card). */
  line: string
  /** Its price (◆) — 0: the stock part. */
  price: number
  /** What it does to the car's sheet (the spec's own copy — `upgradedSpec`). */
  apply?: (s: VehicleSpec) => void
}

export interface PartDef { id: Part; name: string; blurb: string; levels: Level[] }

const scalePower = (k: number, kt: number) => (s: VehicleSpec) => { s.power.peakPower *= k; s.power.peakTorque *= kt }
const eachAxle = (f: (a: VehicleSpec['axles'][number]) => void) => (s: VehicleSpec) => { for (const a of s.axles) f(a) }
const tyres = (kind: TyreKind) => eachAxle((a) => { a.tyreKind = kind })
const lockers = (...add: Locker[]) => (s: VehicleSpec) => { const l = new Set(s.drive.lockers ?? []); for (const k of add) l.add(k); s.drive.lockers = [...l] }
/** (the shift time and the driveline's efficiency as resolveSpec would take them, from the sheet's own or its defaults) */
const quicker = (shiftK: number, eff: number) => (s: VehicleSpec) => {
  const t = s.transmission
  t.shift = (t.shift ?? { manual: 0.38, auto: 0.32, dct: 0.12, cvt: 0, single: 0 }[t.kind]) * shiftK
  t.efficiency = Math.min(0.95, (t.efficiency ?? (t.kind === 'manual' || t.kind === 'single' ? 0.9 : 0.86)) + eff)
}

export const PARTS: PartDef[] = [
  {
    id: 'engine', name: 'Engine', blurb: 'More power and torque: quicker off the line, up the hills and to its top speed.',
    levels: [
      { name: 'Stock engine', line: 'As it left the factory.', price: 0 },
      { name: 'Stage 1 ECU tune', line: '+8 % power, +6 % torque — the fuel and the timing remapped.', price: 350, apply: scalePower(1.08, 1.06) },
      { name: 'Stage 2 intake & exhaust', line: '+16 % power, +12 % torque — it breathes in and out freely.', price: 800, apply: scalePower(1.16, 1.12) },
      { name: 'Stage 3 engine build', line: '+28 % power, +20 % torque — forged internals, a hotter cam, bigger injectors.', price: 1600, apply: scalePower(1.28, 1.2) },
    ],
  },
  {
    id: 'gearbox', name: 'Gearbox', blurb: 'Quicker shifts and less lost on the way to the wheels.',
    levels: [
      { name: 'Stock gearbox', line: 'As it left the factory.', price: 0 },
      { name: 'Street clutch & short shifter', line: 'Shifts 25 % quicker, 2 % more of the power reaches the wheels.', price: 300, apply: quicker(0.75, 0.02) },
      { name: 'Race gearbox', line: 'Shifts 45 % quicker, 4 % more power through, a 6 % shorter final drive: more pull in every gear.', price: 900, apply: (s) => { quicker(0.55, 0.04)(s); if (s.transmission.final) s.transmission.final *= 1.06 } },
    ],
  },
  {
    id: 'suspension', name: 'Suspension', blurb: 'More wheel travel keeps the tyres on rough ground; firmer dampers keep the body calm.',
    levels: [
      { name: 'Stock suspension', line: 'As it left the factory.', price: 0 },
      { name: 'Sport dampers', line: 'Dampers 25 % firmer: less bounce and wallow over bumps and landings.', price: 300, apply: eachAxle((a) => { a.zeta = [(a.zeta?.[0] ?? 0.3) * 1.25, (a.zeta?.[1] ?? 0.5) * 1.25] }) },
      { name: 'Long-travel kit', line: '+6 cm of wheel travel, springs 10 % softer: the wheels follow the ground.', price: 750, apply: eachAxle((a) => { a.travel = (a.travel ?? 0.25) + 0.06; a.springHz = (a.springHz ?? 1.3) * 0.9; a.zeta = [(a.zeta?.[0] ?? 0.3) * 1.15, (a.zeta?.[1] ?? 0.5) * 1.15] }) },
      { name: 'Trophy-truck suspension', line: '+10 cm of travel, bypass dampers 30 % firmer: flat out over anything.', price: 1500, apply: eachAxle((a) => { a.travel = (a.travel ?? 0.25) + 0.1; a.springHz = (a.springHz ?? 1.3) * 0.95; a.zeta = [(a.zeta?.[0] ?? 0.3) * 1.3, (a.zeta?.[1] ?? 0.5) * 1.3] }) },
    ],
  },
  {
    id: 'tyres', name: 'Tyres', blurb: 'The rubber is all the grip there is — on dirt, grass, mud, sand and snow.',
    levels: [
      { name: 'Stock tyres', line: 'As it left the factory.', price: 0 },
      { name: 'All-terrain tyres', line: 'Good on the road, better off it: +15 % grip on dirt, grass and mud.', price: 300, apply: tyres('at') },
      { name: 'Mud-terrain tyres', line: 'Big open lugs: +30 % grip off the road, a little less on it.', price: 650, apply: tyres('mt') },
      { name: 'Competition mud tyres', line: 'Soft, deep and siped: +42 % grip off the road, and the road grip of an all-terrain.', price: 1200, apply: tyres('comp') },
    ],
  },
  {
    id: 'brakes', name: 'Brakes', blurb: 'Stop shorter, and keep steering while you do.',
    levels: [
      { name: 'Stock brakes', line: 'As it left the factory.', price: 0 },
      { name: 'Disc brakes all round', line: 'Discs for drums: stronger and steadier stops.', price: 250, apply: eachAxle((a) => { a.brake = 'disc' }) },
      { name: 'Discs & ABS', line: 'Anti-lock: brake hard and still steer round it.', price: 550, apply: (s) => { eachAxle((a) => { a.brake = 'disc' })(s); s.brakes = { ...s.brakes, abs: true } } },
      { name: 'Performance brakes', line: 'Big rotors, four-pot callipers and ABS: stops 15 % shorter.', price: 1000, apply: (s) => { eachAxle((a) => { a.brake = 'disc' })(s); s.brakes = { ...s.brakes, abs: true, maxDecel: 1.05 } } },
    ],
  },
  {
    id: 'utility', name: 'Utility', blurb: 'For the worst of the ground: lockers in low range (4), and gearing to crawl.',
    levels: [
      { name: 'Stock driveline', line: 'As it left the factory.', price: 0 },
      { name: 'Rear locker', line: 'Both rear wheels turn together in low range (4): one in the air no longer stops you.', price: 400, apply: lockers('rear') },
      { name: 'Front & rear lockers', line: 'Both axles locked in low range: all four wheels pull, whatever touches.', price: 900, apply: lockers('rear', 'front') },
      { name: 'Lockers & crawler gears', line: 'Both lockers and a 40 % lower low range: crawl up what nothing else climbs.', price: 1400, apply: (s) => { lockers('rear', 'front')(s); s.drive.low = Math.max(1.5, (s.drive.low ?? 2) * 1.4) } },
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
    const k = fitted(u, d.id)
    if (k > 0) d.levels[k].apply?.(s)
  }
  return s
}

/** The car's numbers as the garage shows them (kW, N·m, kg, km/h, ×grip off the road, g, × a crash's force). */
export interface CarNumbers { power: number; torque: number; weight: number; topSpeed: number; offroad: number; braking: number; toughness: number }

/** (the tyre kinds' grip off the road — drivetrain/tyre.ts TYRE_KINDS `offroad` × `mu`, kept here so the garage needs no
 *  simulation) */
const OFFROAD: Record<TyreKind, number> = { road: 1, performance: 0.935, at: 1.093, mt: 1.17, winter: 0.95, comp: 1.349 }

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

export function numbersOf(s: VehicleSpec, u: Upgrades | undefined, stock?: VehicleSpec): CarNumbers {
  const kind = s.axles[0].tyreKind ?? 'at'
  const drums = s.axles.every((a) => a.brake === 'drum')
  const kindMu = { road: 1, performance: 1.1, at: 0.95, mt: 0.9, winter: 0.95, comp: 0.95 }[kind]
  return {
    power: s.power.peakPower, torque: s.power.peakTorque, weight: s.mass.kerb,
    topSpeed: topSpeedOf(s, stock), offroad: OFFROAD[kind],
    braking: s.brakes?.maxDecel ?? (drums ? 0.65 : kindMu * 0.95) * (s.brakes?.abs ? 1.04 : 1),
    toughness: 1 / ARMOUR[fitted(u, 'armour')],
  }
}
