/**
 * THE GARAGE'S UPGRADES, FELT (2026-12-04, the user: "if I increase grip I must feel it in real play … if I increase
 * power, I must feel it in game. Make sure it works for all cars."): every car of the garage driven in the sim as the
 * game drives it (full aids, the off-road assist on — the defaults), each part at each level against the level below —
 * each must be better at what it's for, by at least a margin a driver notices:
 *   ENGINE      a 20 s drag race from rest on asphalt: the ground covered, the speed at the end
 *   GEARBOX     the same
 *   SUSPENSION  over rough dirt at held speeds: the body's jolts (g RMS) + the wheels' time in the air
 *   TYRES       the grip across a turn on dirt (g)
 *   BRAKES      the stop from 100 km/h on asphalt (m)
 *   UTILITY     how far up a 12° and a 6° climb in 12 s with a front and a rear wheel on ice (cross-axle)
 *   ARMOUR      not here — Damage's toughness and the weight: tests/upgrades.test.ts
 * A level not for a car (upgrades.ts notFor — a rear-drive car's front locker) is skipped. The garage's numbers each
 * level moves are tests/upgrades.test.ts's. Slow (about 90 s): `npm run test:upfeel`; CARS=sierra,e30 PARTS=tyres to run
 * some, VERBOSE=1 for every number.
 */
import { group, Groups, PhysicsWorld } from '../src/physics/PhysicsWorld'
import { TruckSim, type Controls, type TruckTune } from '../src/gameplay/vehicle/VehicleSim'
import { SPECS } from '../src/gameplay/vehicle/specs'
import CARS from '../src/gameplay/vehicle/cars.json'
import WRECKER from '../src/gameplay/vehicle/wrecker.json'
import { resolveSpec, type VehicleSpec } from '../src/gameplay/vehicle/drivetrain/spec'
import { Surf, type SurfaceMix } from '../src/gameplay/vehicle/drivetrain/tyre'
import { notFor, partDef, speedLimitKmh, upgradedSpec, type Part, type Upgrades } from '../src/gameplay/vehicle/upgrades'

let failures = 0
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const R = await PhysicsWorld.load()

type Model = { wheelPos: [number, number, number][]; wheelRadius: number; half: { x: number; y: number; z: number } }
const MODELS: Record<string, Model> = {
  offroader: { wheelPos: [[-0.82, 0.48, -1.425], [0.82, 0.48, -1.425], [-0.82, 0.48, 1.425], [0.82, 0.48, 1.425]], wheelRadius: 0.476, half: { x: 1.141, y: 1.195, z: 2.284 } },
  ...Object.fromEntries(Object.entries(CARS as unknown as Record<string, Model>).map(([id, c]) => [id, { wheelPos: c.wheelPos, wheelRadius: c.wheelRadius, half: c.half }])),
  g500: { wheelPos: [[-0.918, 0.483, -1.448], [0.918, 0.482, -1.448], [-0.914, 0.482, 1.448], [0.914, 0.482, 1.448]], wheelRadius: 0.482, half: { x: 1.1, y: 0.96, z: 2.34 } },
  e30: { wheelPos: [[-0.719, 0.3, -1.285], [0.719, 0.3, -1.285], [-0.719, 0.3, 1.285], [0.719, 0.3, 1.285]], wheelRadius: 0.3, half: { x: 0.857, y: 0.605, z: 2.159 } },
  wrecker: { wheelPos: WRECKER.wheelPos as [number, number, number][], wheelRadius: WRECKER.wheelRadius, half: WRECKER.half },
}

/** Flat ground, with a ramp rising toward −Z from z = −4 when `deg` is given. */
function world(deg = 0): PhysicsWorld {
  const p = new PhysicsWorld(R)
  const ground = p.world.createRigidBody(R.RigidBodyDesc.fixed())
  p.world.createCollider(R.ColliderDesc.cuboid(4000, 0.5, 4000).setTranslation(0, -0.5, 0).setCollisionGroups(group(Groups.Terrain, 0xffff)), ground)
  if (deg > 0) {
    const L = 80, t = (deg * Math.PI) / 180, q = { x: Math.sin(t / 2), y: 0, z: 0, w: Math.cos(t / 2) }
    const off = { y: 0.5 * Math.cos(t) - L * Math.sin(t), z: 0.5 * Math.sin(t) + L * Math.cos(t) }
    p.world.createCollider(R.ColliderDesc.cuboid(8, 0.5, L).setRotation(q).setTranslation(0, -off.y, -4 - off.z).setCollisionGroups(group(Groups.Terrain, 0xffff)), ground)
  }
  return p
}
type Surface = (x: number, z: number, out: SurfaceMix) => void
const flat = (s: number, rough = 0, stones = 0): Surface => (_x, _z, out) => { out.w.fill(0); out.w[s] = 1; out.wet = 0; out.rough = rough; out.stones = stones }
function car(p: PhysicsWorld, id: string, u: Upgrades | undefined, surf: Surface): TruckSim {
  const spec: VehicleSpec = SPECS[id as keyof typeof SPECS], m = MODELS[id]
  const stock: TruckTune = { power: spec.power.peakPower, force: Math.min(22, 8 + spec.mass.kerb / 300), boost: 2, grip: 2.4, suspension: 40, tyre: 1, mass: Math.min(3600, spec.mass.kerb) }
  const t = new TruckSim(p, m, { ...stock })
  t.setDrivetrain(resolveSpec(upgradedSpec(spec, u), m), stock)
  t.drivetrain!.aids = 'full'
  t.offroadAssist = true
  t.surface = surf
  t.place(0, 0, 0, 0)
  return t
}
function run(p: PhysicsWorld, t: TruckSim, seconds: number, ctl: Partial<Controls>, each?: (s: number) => boolean | void): void {
  Object.assign(t.controls, { throttle: 0, steer: 0, handbrake: false, boost: false, lift: 0, parked: false, footBrake: 0, ...ctl })
  for (let i = 0; i < Math.round(seconds * 60); i++) { t.step(1 / 60); p.world.step(); if (each?.(i / 60)) return }
}
/** (held straight down −Z: the heading back to 0 and the car back over x = 0) */
const straight = (t: TruckSim) => { const h = Math.atan2(Math.sin(t.heading), Math.cos(t.heading)); t.controls.steer = Math.max(-1, Math.min(1, h * 3 + t.body.translation().x * 0.15)) }

// ---- the drives
/** a drag race: from rest flat out on asphalt for `secs` — [the ground covered (m), the speed at the end (km/h)]: the
 *  pull at every speed, not one time to one speed (that turns on where a single shift lands) */
function drag(id: string, u: Upgrades | undefined, secs: number): number[] {
  const p = world(), t = car(p, id, u, flat(Surf.Asphalt))
  run(p, t, 1, {})
  const a = t.body.translation()
  run(p, t, secs, { throttle: 1 }) // (hands off: a steering loop at 200 km/h is its own wobble)
  const b = t.body.translation(), d = [Math.hypot(b.x - a.x, b.z - a.z), t.speed * 3.6]
  p.dispose()
  return d
}
/** over rough dirt at a held speed (steered straight): the body's vertical acceleration (g, RMS) + the share of wheel-steps
 *  off the ground — what the suspension soaks up and keeps on it; the mean of four roughnesses × five speeds (one run alone is chaos: a bump met a hair later) */
function rough(id: string, u: Upgrades | undefined): number {
  let sum = 0, n = 0
  for (const rgh of [0.1, 0.15, 0.2, 0.25]) for (const kmh of [30, 40, 50, 60, 70]) {
    const p = world(), t = car(p, id, u, flat(Surf.Dirt, rgh, 1))
    run(p, t, 1, {})
    run(p, t, 30, { throttle: 1 }, () => { straight(t); return t.speed * 3.6 >= kmh })
    let vy = t.body.linvel().y, sa = 0, k = 0, air = 0
    run(p, t, 12, {}, () => {
      t.controls.throttle = t.speed * 3.6 < kmh ? 1 : 0
      straight(t)
      const v = t.body.linvel().y, a = (v - vy) * 60
      vy = v; sa += a * a; k++
      for (let i = 0; i < 4; i++) if (!t.wheels[i]?.contact) air++
    })
    p.dispose()
    sum += Math.sqrt(sa / k) / 9.81 + air / (4 * k); n++
  }
  return sum / n
}
/** the mean acceleration across the direction of travel (g) steered hard at 45 km/h on dirt */
function corner(id: string, u: Upgrades | undefined): number {
  const p = world(), t = car(p, id, u, flat(Surf.Dirt))
  run(p, t, 1, {})
  run(p, t, 60, { throttle: 1 }, () => t.speed * 3.6 >= 45)
  let sum = 0, n = 0, pv = t.body.linvel(), px = pv.x, pz = pv.z
  run(p, t, 2.5, { throttle: 0.6, steer: 0.6 }, (s) => {
    const lv = t.body.linvel(), ax = (lv.x - px) * 60, az = (lv.z - pz) * 60
    px = lv.x; pz = lv.z
    const v = Math.hypot(lv.x, lv.z)
    if (s < 0.6 || v < 1) return
    sum += Math.abs((ax * -lv.z + az * lv.x) / v); n++
  })
  p.dispose()
  return sum / n / 9.81
}
/** the stop (m) from 100 km/h on asphalt, the pedal floored */
function stop(id: string, u: Upgrades | undefined): number {
  const p = world(), t = car(p, id, u, flat(Surf.Asphalt))
  run(p, t, 1, {})
  run(p, t, 60, { throttle: 1 }, () => { straight(t); return t.speed * 3.6 >= 100 })
  const a = t.body.translation()
  run(p, t, 20, { throttle: 0, footBrake: 1 }, () => t.speed < 0.3)
  const b = t.body.translation(), d = Math.hypot(b.x - a.x, b.z - a.z)
  p.dispose()
  return d
}
/** how far (m) up a `deg` climb in 12 s with the front-left and rear-right wheels on ice, the others on dirt */
function crossAxle(id: string, u: Upgrades | undefined, deg: number): number {
  let t: TruckSim | null = null
  const p = world(deg)
  t = car(p, id, u, (x, z, out) => {
    out.w.fill(0); out.wet = 0; out.rough = 0; out.stones = 0
    const b = t ? t.body.translation() : { x: 0, z: 0 }, h = t ? t.heading : 0
    const dx = x - b.x, dz = z - b.z, fwd = -(dx * Math.sin(h) + dz * Math.cos(h)), side = dx * Math.cos(h) - dz * Math.sin(h)
    out.w[(side < 0) === (fwd > 0) ? Surf.Ice : Surf.Dirt] = 1
  })
  const r = (deg * Math.PI) / 180
  t.place(0, 8 * Math.sin(r), -4 - 8 * Math.cos(r), 0, r)
  run(p, t, 1, { footBrake: 1 })
  const z0 = t.body.translation().z
  run(p, t, 12, { throttle: 1 }, () => straight(t!))
  const d = z0 - t.body.translation().z
  p.dispose()
  return d
}

// ---- each part, level by level
const lv = (part: Part, k: number): Upgrades | undefined => (k ? ({ [part]: [k, k] } as Upgrades) : undefined)
const ids = process.env.CARS ? process.env.CARS.split(',') : Object.keys(SPECS)
const only = process.env.PARTS ? process.env.PARTS.split(',') : null
const f1 = (x: number) => x.toFixed(2)
/** `measure` at every level of `part` that fits the car: `better(the level below's, this one's)` says if it is felt */
function ladder(id: string, part: Part, what: string, measure: (u: Upgrades | undefined) => number[], better: (a: number[], b: number[]) => boolean): void {
  if (only && !only.includes(part)) return
  const spec = SPECS[id as keyof typeof SPECS], L = partDef(part).levels
  let prev = measure(undefined)
  const got = [prev], show = () => got.map((g) => g.map(f1).join('/')).join(' → ')
  for (let k = 1; k < L.length; k++) {
    if (notFor(spec, part, k)) continue
    const now = measure(lv(part, k))
    got.push(now)
    check(`${id}: ${part} ${k} — ${what} better than ${k - 1}`, better(prev, now), show())
    prev = now
  }
  if (process.env.VERBOSE) console.log(`      ${id.padEnd(12)} ${part.padEnd(10)} ${what.padEnd(22)} ${show()}`)
}

const t0 = Date.now()
// THE SPEED LIMITER (speed.ts — 2026-12-14): every car floored on asphalt for 40 s, stock and with the engine and the
// gearbox at their top: its speed within −6 … +2 % of its limiter, the upgraded one ≥ 15 % over the stock one, and
// backing up for 15 s at about half of it (30–58 %: the E30 runs on a little past it, the Woodbox's reverse gear tops out first).
if (!only || only.includes('limit')) for (const id of ids) {
  const spec = SPECS[id as keyof typeof SPECS], top = { engine: [3, 3], gearbox: [2, 2] } as Upgrades
  const got: number[] = []
  for (const u of [undefined, top]) {
    const L = speedLimitKmh(spec, u)
    const p = world(), c = car(p, id, u, flat(Surf.Asphalt))
    c.speedLimit = L / 3.6
    run(p, c, 1, {})
    run(p, c, 40, { throttle: 1 }, () => { straight(c) })
    const v = c.speed * 3.6
    check(`${id}: ${u ? 'engine 3 + gearbox 2' : 'stock'} held at its limiter ${L.toFixed(1)} km/h`, v >= L * 0.94 && v <= L * 1.02, `${v.toFixed(1)} km/h`)
    got.push(v)
    if (!u) {
      run(p, c, 8, { footBrake: 1 })
      let back = 0
      run(p, c, 15, { throttle: -1 }, () => { back = Math.max(back, -c.speed * 3.6) })
      check(`${id}: reverse held to half of its limiter`, back <= L * 0.58 && back > L * 0.3, `${back.toFixed(1)} km/h of ${(L / 2).toFixed(1)}`)
    }
    p.dispose()
  }
  check(`${id}: the top engine and gearbox raise the limiter ≥ 15 %`, got[1] >= got[0] * 1.15, got.map((v) => v.toFixed(1)).join(' → '))
  if (process.env.VERBOSE) console.log(`      ${id.padEnd(12)} limiter ${got.map((v) => v.toFixed(1)).join(' → ')} km/h`)
}
for (const id of ids) {
  if (only && !only.some((p) => p !== 'limit')) break
  // ENGINE, GEARBOX: the pull — a 20 s drag race from rest, felt as 1 m more ground or 2 km/h more at the end, neither
  // worse than a hair (a light rear-drive car spins its tyres to 100 km/h and more: its launch may cost what its top end
  // gives back; a governed truck's end speed can't rise)
  const pull = (a: number[], b: number[]) => (b[0] - a[0] >= 1 || b[1] - a[1] >= 2) && b[0] >= a[0] * 0.995 && b[1] >= a[1] - 1
  ladder(id, 'engine', 'drag 20 s m / km/h', (u) => drag(id, u, 20), pull)
  ladder(id, 'gearbox', 'drag 20 s m / km/h', (u) => drag(id, u, 20), pull)
  ladder(id, 'suspension', 'rough: jolts + air', (u) => [rough(id, u)], (a, b) => a[0] - b[0] >= 0.01)
  ladder(id, 'tyres', 'dirt cornering g', (u) => [corner(id, u)], (a, b) => b[0] - a[0] >= 0.01)
  ladder(id, 'brakes', 'stop from 100 m', (u) => [stop(id, u)], (a, b) => a[0] - b[0] >= 0.5)
  // UTILITY: cross-axle (a front and a rear wheel on ice) up 12° and up 6° — each level further up one of them by 3 m,
  // and no more than 5 % less far up the other (the heavy trucks are out of power on 12°: their gain is on 6°)
  ladder(id, 'utility', 'cross-axle 12° / 6° m', (u) => [crossAxle(id, u, 12), crossAxle(id, u, 6)],
    (a, b) => Math.max(b[0] - a[0], b[1] - a[1]) >= 3 && [0, 1].every((j) => a[j] <= 5 || b[j] >= a[j] * 0.95))
}

console.log(failures ? `upfeel: ${failures} FAILED` : `upfeel: every level felt (${ids.length} cars, ${((Date.now() - t0) / 1000).toFixed(0)} s)`)
process.exit(failures ? 1 : 0)
