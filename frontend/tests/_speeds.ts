import { SPECS } from '../src/gameplay/vehicle/specs'
import type { VehicleSpec } from '../src/gameplay/vehicle/drivetrain/spec'
import { numbersOf, upgradedSpec, speedLimitKmh, PARTS, type Upgrades } from '../src/gameplay/vehicle/upgrades'
const full = {}
for (const p of PARTS) (full as never as Record<string, number[]>)[p.id] = [p.levels.length - 1, p.levels.length - 1]
const F = full as unknown as Upgrades
for (const [id, s] of Object.entries(SPECS) as [string, VehicleSpec][]) {
  const st = numbersOf(upgradedSpec(s, undefined), undefined, s), mx = numbersOf(upgradedSpec(s, F), F, s)
  console.log(id.padEnd(12), String(s.mass.kerb).padStart(5), 'kg real', speedLimitKmh(s, undefined).toFixed(1), '→', speedLimitKmh(s, F).toFixed(1), 'km/h · shown', st.topSpeed, '→', mx.topSpeed, '· 0–60 shown', st.accel, '→', mx.accel, 's · stop', st.stop, '→', mx.stop, 'm')
}
