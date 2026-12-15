/**
 * THE HIRED PILOT'S FLIGHT ON RAILS (src/oth/PilotFlight.ts — docs/PLAN_pilot.md §2) on made-up land: hills round the
 * four strips' real places. Every strip to every other, and LAND asked at many moments of each flight: always stopped
 * on a strip's surface, never under the land, never near it away from a final. The real map: pilottest.mjs.
 */
import { PilotFlight } from '../src/oth/PilotFlight'
import { STRIPS, STRIP_HW, glideSlope, stripFrame, type Strip } from '../src/oth/stripDefs'
import type { MapData } from '../src/oth/MapData'

let failures = 0
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
// rolling hills ±170 m over ~2 km, ridges over ~700 m; level within 380 m of a strip's line, rising over the next 2.2 km
const pad = (x: number, z: number) => { let k = 1; for (const s of STRIPS) { const f = stripFrame(s), dx = x - s.x, dz = z - s.z, u = Math.max(0, Math.abs(dx * f.ux + dz * f.uz) - s.length / 2), w = Math.abs(dx * f.vx + dz * f.vz); k = Math.min(k, Math.max(0, (Math.hypot(u, w) - 380) / 2200)) } return k }
const base = (s: Strip) => 300 + (s.id % 4) * 60
const map = { height: (x: number, z: number) => {
  let near = STRIPS[0], nd = Infinity
  for (const s of STRIPS) { const d = Math.hypot(x - s.x, z - s.z); if (d < nd) { nd = d; near = s } }
  const k = pad(x, z)
  return base(near) * (1 - Math.min(1, k * 4)) + 400 * Math.min(1, k * 4) + k * (170 * Math.sin(x / 330 + 1) * Math.cos(z / 290) + 60 * Math.sin((x + z) / 110))
} } as unknown as MapData
for (const s of STRIPS) console.log(`${s.name}: flown in at ${[1, -1].map((g) => glideSlope(map, s, g)?.toFixed(1) ?? 'shut').join(' / ')}°`)

const fly = (from: Strip, to: Strip, landAt: number): { ok: boolean; why: string; secs: number; low: number; rounds: number; at: Strip | null } => {
  const F = new PilotFlight(map, STRIPS), f = stripFrame(from), [px, pz] = f.at(-from.length / 6, 8)
  F.park(px, pz, Math.atan2(f.ux, f.uz))
  if (!F.depart(to)) return { ok: false, why: 'no way out', secs: 0, low: 0, rounds: 0, at: null }
  let t = 0, low = Infinity, asked = false, why = ''
  const dt = 1 / 60
  while (F.phase !== 'stopped' && t < 3600) {
    F.step(dt); t += dt
    if (!asked && landAt >= 0 && t >= landAt && F.flying) { F.land(); asked = true }
    const agl = F.y - map.height(F.x, F.z)
    if (agl < -0.02) why ||= `under the land by ${(-agl).toFixed(1)} m in ${F.phase} at ${t.toFixed(0)} s`
    if (F.flying) {
      // (away from a final's last 600 m and a climb-out's first 600: well clear)
      const d = F.dest!, nearEnd = Math.hypot(F.x - d.x, F.z - d.z) < d.length / 2 + 700 || Math.hypot(F.x - from.x, F.z - from.z) < from.length / 2 + 700
      // (on a final's slope the land is 20 m under by the slope's own rule; anywhere else 25 at the least)
      if (!nearEnd) { low = Math.min(low, agl); if (agl < (F.phase === 'final' ? 14 : 25)) why ||= `${agl.toFixed(0)} m over the land in ${F.phase} at ${t.toFixed(0)} s` }
    }
  }
  const d = F.dest
  if (F.phase !== 'stopped') why ||= `still ${F.phase} after an hour`
  else if (d) { const g = stripFrame(d), u = (F.x - d.x) * g.ux + (F.z - d.z) * g.uz, w = (F.x - d.x) * g.vx + (F.z - d.z) * g.vz; if (Math.abs(u) > d.length / 2 - 10 || Math.abs(w) > STRIP_HW - 4) why ||= `stopped ${u.toFixed(0)} m along, ${w.toFixed(1)} m across ${d.name}` }
  return { ok: !why, why, secs: t, low, rounds: F.rounds, at: d }
}
let n = 0, rounds = 0, long = 0, low = Infinity
for (const a of STRIPS) for (const b of STRIPS) {
  if (a === b) continue
  const r = fly(a, b, -1)
  n++; rounds += r.rounds; long = Math.max(long, r.secs); low = Math.min(low, r.low)
  check(r.ok && r.at === b, `${a.name} → ${b.name}: landed and stopped in ${(r.secs / 60).toFixed(1)} min, ${r.rounds} round${r.rounds === 1 ? '' : 's'} again, never under ${r.low.toFixed(0)} m en route${r.why ? ' — ' + r.why : ''}`)
}
// LAND asked every 20 s of every flight
let asks = 0, bad = 0, worst = ''
for (const a of STRIPS) for (const b of STRIPS) {
  if (a === b) continue
  for (let t = 25; t < 600; t += 20) { const r = fly(a, b, t); asks++; rounds += r.rounds; low = Math.min(low, r.low); if (!r.ok) { bad++; if (bad < 12) console.log(`   ${a.name} → ${b.name}, asked at ${t} s: ${r.why}`); worst ||= `${a.name} → ${b.name}, asked at ${t} s: ${r.why}` } }
}
check(bad === 0, `LAND asked at ${asks} moments: every one stopped on a strip, never under the land${worst ? ' — ' + worst : ''}`)
console.log(`${n + asks} flights, ${rounds} rounds again, the longest ${(long / 60).toFixed(1)} min, the lowest en route ${low.toFixed(0)} m`)
console.log(failures ? `${failures} FAILED` : 'pilot: all passed')
process.exit(failures ? 1 : 0)
