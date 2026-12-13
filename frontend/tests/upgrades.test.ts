/**
 * THE GARAGE'S UPGRADES (gameplay/vehicle/upgrades.ts — docs/GARAGE.md): every part's levels for every car — the sheet
 * each makes still resolves, the stock sheet is never touched, each level does what its card says (power, tyres, brakes,
 * lockers, armour, weight), prices climb, a bought level refits for nothing, and a save's junk is cleaned. The car driven
 * with them is checked in the game (scripts/harness/garagetest.mjs: Stage 3 timed on an airstrip).
 */
import { SPECS } from '../src/gameplay/vehicle/specs'
import CARS from '../src/gameplay/vehicle/cars.json'
import { resolveSpec, type VehicleSpec } from '../src/gameplay/vehicle/drivetrain/spec'
import { ARMOUR, bought, cleanUpgrades, fitted, fittedFor, notFor, numbersOf, PART_STATS, PARTS, priceOf, upgradedCount, upgradedSpec, type CarNumbers, type Upgrades } from '../src/gameplay/vehicle/upgrades'

let failures = 0
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const geo = (id: string) => {
  const c = (CARS as Record<string, { wheelPos: [number, number, number][]; half: { x: number; y: number; z: number } }>)[id]
  return c ? { wheelPos: c.wheelPos, half: c.half } : { wheelPos: [[-0.82, 0.48, -1.425], [0.82, 0.48, -1.425], [-0.82, 0.48, 1.425], [0.82, 0.48, 1.425]] as [number, number, number][], half: { x: 1.1, y: 1.2, z: 2.3 } }
}
const top = (p: string) => PARTS.find((d) => d.id === p)!.levels.length - 1

// ---- the parts themselves
for (const d of PARTS) {
  check(`${d.id}: level 0 is the stock part, free`, d.levels[0].price === 0 && !d.levels[0].apply)
  for (let k = 1; k < d.levels.length; k++) {
    check(`${d.id}: level ${k} costs more than level ${k - 1}`, d.levels[k].price > d.levels[k - 1].price, `${d.levels[k].price}`)
    check(`${d.id}: level ${k} does something`, !!d.levels[k].apply)
  }
}

let cars = 0
for (const [id, spec] of Object.entries(SPECS) as [string, VehicleSpec][]) {
  cars++
  const frozen = JSON.stringify(spec)
  const stock = numbersOf(upgradedSpec(spec, undefined), undefined, spec)
  // every level of every part alone, and all at their top: the sheet resolves, its numbers are finite
  for (const d of PARTS) for (let k = 0; k < d.levels.length; k++) {
    const u: Upgrades = { [d.id]: [k, k] }
    const s = upgradedSpec(spec, u)
    let ok = true
    try { resolveSpec(s, geo(id)) } catch { ok = false }
    const n = numbersOf(s, u, spec)
    if (!ok || !Object.values(n).every(Number.isFinite)) check(`${id}: ${d.id} ${k} resolves`, false)
  }
  const full: Upgrades = Object.fromEntries(PARTS.map((d) => [d.id, [top(d.id), top(d.id)]]))
  const fs = upgradedSpec(spec, full)
  let ok = true
  try { resolveSpec(fs, geo(id)) } catch (e) { ok = false; console.log(e) }
  check(`${id}: fully upgraded resolves`, ok)
  check(`${id}: the stock sheet untouched`, JSON.stringify(spec) === frozen)
  // what each does
  const eng = numbersOf(upgradedSpec(spec, { engine: [3, 3] }), { engine: [3, 3] }, spec)
  check(`${id}: Stage 3 +28 % power, +20 % torque`, Math.abs(eng.power / stock.power - 1.28) < 1e-6 && Math.abs(eng.torque / stock.torque - 1.2) < 1e-6)
  check(`${id}: Stage 3 a higher top speed`, eng.topSpeed >= stock.topSpeed, `${stock.topSpeed} → ${eng.topSpeed}`)
  const br = upgradedSpec(spec, { brakes: [2, 2] })
  check(`${id}: discs and ABS`, br.axles.every((a) => a.brake !== 'drum') && !!br.brakes?.abs)
  const lk = upgradedSpec(spec, { utility: [2, 2] })
  if (!notFor(spec, 'utility', 2)) check(`${id}: auto-lockers front and rear`, (lk.drive.autoLock ?? []).includes('rear') && (lk.drive.autoLock ?? []).includes('front'))
  else check(`${id}: a level not for it fits the one below`, fittedFor(spec, { utility: [3, 3] }, 'utility') === 1 && JSON.stringify(upgradedSpec(spec, { utility: [3, 3] })) === JSON.stringify(upgradedSpec(spec, { utility: [1, 1] })))
  // EVERY LEVEL SHOWS: each part's own number (its first in PART_STATS) better at each level than the one below —
  // the garage's bars move with every upgrade, on every car
  const BETTER: Partial<Record<keyof CarNumbers, 1 | -1>> = { power: 1, topSpeed: 1, accel: -1, travel: 1, roadGrip: 1, offroad: 1, stop: -1, traction: 1, toughness: 1, range: 1 }
  for (const d of PARTS) {
    const key = PART_STATS[d.id][0], sgn = BETTER[key]!
    let prev = numbersOf(spec, undefined, spec)[key]
    for (let k = 1; k < d.levels.length; k++) {
      if (notFor(spec, d.id, k)) continue
      const u: Upgrades = { [d.id]: [k, k] }, v = numbersOf(upgradedSpec(spec, u), u, spec)[key]
      check(`${id}: ${d.id} ${k} shows a better ${key}`, (v - prev) * sgn > 0, `${prev} → ${v}`)
      prev = v
    }
  }
  // the tyres move the road's grip too, and with the garage's ABS (the tyre then the limit, not the brake) the stop
  const t3 = numbersOf(upgradedSpec(spec, { tyres: [3, 3] }), { tyres: [3, 3] }, spec)
  const bt: Upgrades = { tyres: [3, 3], brakes: [3, 3] }, b3 = numbersOf(upgradedSpec(spec, { brakes: [3, 3] }), { brakes: [3, 3] }, spec)
  check(`${id}: competition tyres: more road grip; with race brakes a shorter stop`, t3.roadGrip > stock.roadGrip && numbersOf(upgradedSpec(spec, bt), bt, spec).stop < b3.stop)
  const ar = numbersOf(upgradedSpec(spec, { armour: [3, 3] }), { armour: [3, 3] }, spec)
  check(`${id}: armour heavier and tougher`, ar.weight > stock.weight && ar.toughness > 2, `${stock.weight} → ${ar.weight} kg, ×${ar.toughness.toFixed(2)}`)
  const su = upgradedSpec(spec, { suspension: [2, 2] }), R0 = resolveSpec(spec, geo(id)), R1 = resolveSpec(su, geo(id))
  check(`${id}: long-travel suspension travels further`, R1.axles.every((a, i) => a.travel > R0.axles[i].travel))
}
check('every car checked', cars >= 18, `${cars}`)

// ---- prices and the save
const u: Upgrades = { engine: [1, 3] }
check('a level bought refits for nothing', priceOf(u, 'engine', 2) === 0 && priceOf(u, 'engine', 3) === 0 && priceOf(u, 'engine', 0) === 0)
check('a level not bought is its price', priceOf(u, 'gearbox', 1) === PARTS.find((d) => d.id === 'gearbox')!.levels[1].price)
check('fitted and bought read back', fitted(u, 'engine') === 1 && bought(u, 'engine') === 3 && fitted(u, 'tyres') === 0)
check('upgradedCount counts what is fitted', upgradedCount({ engine: [1, 3], tyres: [0, 2], armour: [2, 2] }) === 2)
const junk = cleanUpgrades({ engine: [9, 9], tyres: ['x', 1], nitro: [1, 1], brakes: [2, 1], armour: [-1, 2], gearbox: 'stage2' })
check('a save cleaned: levels in range, bought ≥ fitted, unknown parts gone', fitted(junk, 'engine') <= top('engine') && !('nitro' in junk) && bought(junk, 'brakes') >= fitted(junk, 'brakes') && fitted(junk, 'armour') >= 0, JSON.stringify(junk))
check('armour scales a crash down', ARMOUR[0] === 1 && ARMOUR.every((a, i) => i === 0 || a < ARMOUR[i - 1]))

console.log(failures ? `upgrades: ${failures} FAILED` : `upgrades: all passed (${cars} cars)`)
process.exit(failures ? 1 : 0)
