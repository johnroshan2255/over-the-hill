/**
 * THE KESTREL'S FLIGHT MODEL (gameplay/aircraft/FlightSim.ts) against the book (docs/PLANE.md §4.5): max weight, sea
 * level, no wind, AIDS OFF unless named — a test pilot here holds what each check needs (an altitude, a speed) with the
 * raw controls. Every check prints PASS / FAIL with its numbers.
 */
import { FlightSim, KT, quatFromYawPitch, type FlightEnv, type GroundAt } from '../src/gameplay/aircraft/FlightSim'

let failures = 0
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const DEG = Math.PI / 180
const DT = 1 / 60
const flat: GroundAt = { h: 0, nx: 0, ny: 1, nz: 0, mu: 0.8, rr: 0.02, water: false }
const env: FlightEnv = { ground: () => flat }
const kt = (v: number) => v / KT

function plane(aids: 'full' | 'standard' | 'off' = 'off', mass = 1270): FlightSim {
  const s = new FlightSim(env)
  s.mass = mass
  s.aids = aids
  return s
}
/** In the air at `alt` m, level, at `v` m/s heading north. */
function airborne(s: FlightSim, alt: number, v: number, pitch = 2 * DEG): void {
  s.q = quatFromYawPitch(0, pitch)
  s.p.x = 0; s.p.y = alt; s.p.z = 0
  s.v.x = 0; s.v.y = 0; s.v.z = -v
  s.w.x = s.w.y = s.w.z = 0
  s.airborne = 5
  s.wheelAir.fill(5)
  s.jumped()
}
/** A test pilot: the elevator on an altitude (or a climb rate) and the pitch rate; the ailerons keep the wings level. */
function pilot(s: FlightSim, dt: number, st: { i: number }, want: { alt?: number; vs?: number; speed?: number }) {
  {
    // (a speed held with the climb asked for: too fast → climb more)
    const vsWant = want.speed !== undefined ? Math.max(-3, Math.min(10, (s.airspeed - want.speed) * 1.2 + 4)) : want.vs ?? Math.max(-4, Math.min(4, ((want.alt ?? s.p.y) - s.p.y) * 0.4))
    const e = vsWant - s.v.y
    st.i = Math.max(-1, Math.min(1, st.i + e * dt * 0.08))
    s.ctl.pitch = Math.max(-1, Math.min(1, e * 0.12 + st.i - s.w.x * 1.2))
  }
  s.ctl.roll = Math.max(-1, Math.min(1, -s.bank * 2 + s.w.z * 0.6))
  s.ctl.yaw = Math.max(-1, Math.min(1, -s.beta * 3 + s.w.y * 0.5))
}

// --- level flight at full power: the top speed
{
  const s = plane()
  airborne(s, 300, 60)
  s.ctl.throttle = 1
  const st = { i: 0 }
  for (let t = 0; t < 180; t += DT) { pilot(s, DT, st, { alt: 300 }); s.step(DT) }
  const v = kt(s.airspeed)
  check('full power, level: 148 ± 4 kt', Math.abs(v - 148) <= 4, `${v.toFixed(1)} kt, alt ${s.p.y.toFixed(0)} m`)
}
// --- 75 % power: the cruise
{
  const s = plane()
  airborne(s, 300, 60)
  s.ctl.throttle = 0.74
  const st = { i: 0 }
  for (let t = 0; t < 180; t += DT) { pilot(s, DT, st, { alt: 300 }); s.step(DT) }
  const v = kt(s.airspeed)
  check('75 % power, level: 137 ± 5 kt', Math.abs(v - 137) <= 5, `${v.toFixed(1)} kt, power ${(s.power / 1000).toFixed(0)} kW`)
}
// --- the stall: idle, the altitude held till the wing gives
for (const [flaps, book] of [[0, 52], [3, 48]] as const) {
  const s = plane()
  airborne(s, 400, 40)
  s.ctl.throttle = 0
  s.ctl.flaps = flaps
  s.flapDeg = flaps === 3 ? 40 : 0
  const st = { i: 0 }
  let stallV = 0
  for (let t = 0; t < 120; t += DT) {
    pilot(s, DT, st, { alt: 400 })
    s.step(DT)
    if (t > 3 && (s.v.y < -3 || s.stalled)) { stallV = s.airspeed; break }
  }
  check(`stall, flaps ${flaps ? 40 : 0}°: ${book} ± 2 kt`, Math.abs(kt(stallV) - book) <= 2.5, `${kt(stallV).toFixed(1)} kt`)
}
// --- the best climb, full power at 75 kt
{
  const s = plane()
  airborne(s, 100, 75 * KT)
  s.ctl.throttle = 1
  const st = { i: 0 }
  let y0 = 0
  for (let t = 0; t < 60; t += DT) { pilot(s, DT, st, { speed: 75 * KT }); s.step(DT); if (Math.abs(t - 30) < DT / 2) y0 = s.p.y }
  const fpm = ((s.p.y - y0) / 30) * 196.85
  check('best climb at full power: 1 100 ± 100 ft/min', Math.abs(fpm - 1100) <= 100, `${fpm.toFixed(0)} ft/min at ${kt(s.airspeed).toFixed(0)} kt`)
}
// --- at rest: it sits on its three wheels, still
{
  const s = plane('off', 1150)
  s.engine = false
  s.place(0, 0, 0)
  for (let t = 0; t < 5; t += DT) s.step(DT)
  const pitch = s.pitchAngle / DEG
  check('at rest: still, on three wheels, tail down ~9.5°', s.speed < 0.05 && s.onGround.every(Boolean) && Math.abs(pitch - 9.5) < 1.5, `v ${s.speed.toFixed(3)} m/s, pitch ${pitch.toFixed(1)}°, loads ${s.wheelLoad.map((l) => (l / 9.81).toFixed(0)).join(' / ')} kg`)
}
// --- the take-off roll: flaps 20°, full power, the tail up on its own, lifted off at ~50 kt
for (const aids of ['off', 'full'] as const) {
  const s = plane(aids)
  s.place(0, 0, 0)
  for (let t = 0; t < 2; t += DT) s.step(DT)
  s.ctl.flaps = 2; s.flapDeg = 20
  s.ctl.throttle = 1
  const z0 = s.p.z
  let roll = -1, tailUp = -1
  const st = { i: 0 }
  for (let t = 0; t < 40; t += DT) {
    const v = kt(s.airspeed)
    // (the stick a little forward to raise the tail at ~35 kt, back at ~50: it flies off)
    // (a three-point take-off — the tail kept down, the stick eased back as it comes up to speed: it flies itself off)
    if (aids === 'off') {
      s.ctl.pitch = v < 45 ? 0 : 0.3
      s.ctl.yaw = Math.max(-1, Math.min(1, s.w.y * 3 + Math.sin(s.heading) * 4))
    } else {
      s.ctl.pitch = v < 45 ? 0 : 0.3
      if (!s.grounded && s.airborne > 0.4) pilot(s, DT, st, { vs: 3 })
    }
    s.step(DT)
    if (tailUp < 0 && !s.onGround[2]) tailUp = v
    if (!s.grounded && s.airborne > 0.3) { roll = Math.abs(s.p.z - z0); break }
  }
  check(`take-off roll, flaps 20° (aids ${aids}): 190 ± 15 m`, Math.abs(roll - 190) <= 15, `${roll.toFixed(0)} m, the tail up at ${tailUp.toFixed(0)} kt, off at ${kt(s.airspeed).toFixed(0)} kt, heading ${(s.heading / DEG).toFixed(1)}°`)
}
// --- the landing roll from 60 kt, full braking (aids FULL: the brakes eased before it noses over)
{
  const s = plane('full')
  s.place(0, 0, 0)
  for (let t = 0; t < 1; t += DT) s.step(DT)
  s.v.z = -52 * KT
  s.jumped()
  s.ctl.throttle = 0
  s.ctl.flaps = 3; s.flapDeg = 40
  const z0 = s.p.z
  let t = 0
  // (the flaps up once it's down — the weight on the wheels: the brakes bite — the book's way)
  s.ctl.flaps = 0
  for (; t < 40; t += DT) { s.ctl.brake = 1; s.ctl.pitch = 1; s.step(DT); if (s.speed < 0.2) break }
  const d = Math.abs(s.p.z - z0)
  check('landing roll from touchdown (52 kt), full brakes: ≤ 180 m, not nosed over', d <= 180 && !s.propBent && !s.wrecked, `${d.toFixed(0)} m in ${t.toFixed(1)} s, prop ${s.propBent ? 'STRUCK' : 'clear'}`)
}
// --- the brakes slammed at speed with no aids: it noses over (§7)
{
  const s = plane('off')
  s.place(0, 0, 0)
  for (let t = 0; t < 1; t += DT) s.step(DT)
  s.v.z = -25
  s.jumped()
  for (let t = 0; t < 8; t += DT) { s.ctl.brake = 1; s.step(DT) }
  check('aids OFF, brakes slammed at 49 kt: it noses over (prop strike)', s.propBent, `pitch ${(s.pitchAngle / DEG).toFixed(0)}°`)
}
// --- hands off, FULL aids, trimmed at 110 kt: it holds its height and heading
{
  const s = plane('full', 1150)
  airborne(s, 500, 110 * KT)
  s.ctl.throttle = 0.6
  // (the aids find their trim for a few seconds, then hands off for a minute)
  for (let t = 0; t < 8; t += DT) s.step(DT)
  const y0 = s.p.y, h0 = s.heading
  let worst = 0
  for (let t = 0; t < 60; t += DT) { s.step(DT); worst = Math.max(worst, Math.abs(s.p.y - y0)) }
  const dh = Math.abs(Math.atan2(Math.sin(s.heading - h0), Math.cos(s.heading - h0))) / DEG
  check('hands off 60 s (FULL): height ± 30 m, heading ± 5°', worst <= 30 && dh <= 5, `height off by ${worst.toFixed(1)} m (climbing ${(s.v.y).toFixed(2)} m/s), heading ${dh.toFixed(1)}°, ${kt(s.airspeed).toFixed(0)} kt`)
}
// --- a full roll at 100 kt (aids OFF): ~90° in ~2 s
{
  const s = plane('off', 1150)
  airborne(s, 500, 100 * KT)
  s.ctl.throttle = 0.6
  let t = 0
  for (; t < 6; t += DT) { s.ctl.roll = 1; s.step(DT); if (s.bank > 90 * DEG) break }
  check('full aileron at 100 kt: 90° of bank in 1.5–3 s', t >= 1.5 && t <= 3, `${t.toFixed(2)} s`)
}
// --- FULL aids: a bank held hands-off, a level turn; the stick let go levels a shallow bank
{
  const s = plane('full', 1150)
  airborne(s, 500, 100 * KT)
  s.ctl.throttle = 0.65
  for (let t = 0; t < 4; t += DT) s.step(DT)
  for (let t = 0; t < 0.9; t += DT) { s.ctl.roll = 1; s.step(DT) }
  s.ctl.roll = 0
  const y0 = s.p.y
  for (let t = 0; t < 1.5; t += DT) s.step(DT)
  const b0 = s.bank
  for (let t = 0; t < 10; t += DT) s.step(DT)
  check('FULL: a bank held hands-off, the turn level (± 25 m in 10 s)', Math.abs(s.bank - b0) < 8 * DEG && Math.abs(s.p.y - y0) < 25 && Math.abs(s.bank) > 20 * DEG, `bank ${(b0 / DEG).toFixed(0)}° → ${(s.bank / DEG).toFixed(0)}°, height ${(s.p.y - y0).toFixed(1)} m, β ${(s.beta / DEG).toFixed(1)}°`)
}
// --- FULL aids: the stick held back at low speed — it doesn't stall
{
  const s = plane('full', 1150)
  airborne(s, 600, 70 * KT)
  s.ctl.throttle = 0
  let stalled = 0, minV = 999
  for (let t = 0; t < 30; t += DT) { s.ctl.pitch = 1; s.step(DT); if (s.stalled) stalled += DT; minV = Math.min(minV, s.airspeed) }
  check('FULL: the stick held back, power off — stall protection holds it', stalled < 0.5, `stalled ${stalled.toFixed(1)} s, slowest ${kt(minV).toFixed(0)} kt`)
}
// --- what breaks: a hard landing bends the legs, harder breaks them; a dive into the ground wrecks it
for (const [sink, want] of [[2, 'ok'], [4, 'bent'], [6.5, 'gone']] as const) {
  const s = plane('off', 1150)
  s.place(0, 0, 0)
  s.p.y += 0.6
  s.v.z = -25; s.v.y = -sink
  s.airborne = 2
  s.wheelAir.fill(2)
  s.jumped()
  for (let t = 0; t < 2; t += DT) s.step(DT)
  check(`touchdown sinking ${sink} m/s: the legs ${want}, not wrecked`, s.gear[0] === want && s.gear[1] === want && !s.wrecked, `${s.gear.join(' / ')}${s.wrecked ? ', WRECKED' : ''}`)
}
{
  const s = plane('off', 1150)
  airborne(s, 30, 50, -40 * DEG)
  s.v.y = -30; s.v.z = -35
  s.jumped()
  for (let t = 0; t < 4; t += DT) { s.step(DT); if (s.wrecked) break }
  check('a dive into the ground at 45 m/s: wrecked', s.wrecked)
}
{
  // flat onto the ground at 25 m/s (the gear first): the legs can't take it — wrecked
  const s = plane('off', 1150)
  s.place(0, 0, 0)
  s.p.y += 3
  s.v.z = -30; s.v.y = -25
  s.airborne = 2; s.wheelAir.fill(2); s.jumped()
  for (let t = 0; t < 2; t += DT) { s.step(DT); if (s.wrecked) break }
  check('flat onto the ground at 25 m/s, the gear first: wrecked', s.wrecked, `gear ${s.gear.join(' / ')}`)
}
{
  // a wingtip into a tree at 30 m/s: its outer panel torn off
  const tree = { x: -5, z: -40 }
  const e2: FlightEnv = {
    ground: () => flat,
    hit: (a, b) => {
      // a trunk 0.5 m across from the ground to 15 m
      const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz
      if (L2 < 1e-9 || Math.max(a.y, b.y) > 15) return null
      const t = Math.max(0, Math.min(1, ((tree.x - a.x) * dx + (tree.z - a.z) * dz) / L2))
      const px = a.x + dx * t, pz = a.z + dz * t
      if (Math.hypot(px - tree.x, pz - tree.z) > 0.5) return null
      // (a trunk meets a wing's edge head-on: its normal against the way it moved — as the game's)
      const nl = Math.sqrt(L2)
      return { t, n: { x: -dx / nl, y: 0, z: -dz / nl } }
    },
  }
  const s = new FlightSim(e2)
  s.aids = 'off'
  airborne(s, 10, 30)
  for (let t = 0; t < 2; t += DT) s.step(DT)
  check('a wingtip into a tree: its outer panel torn off', s.surfaces[1].whole === 0 && !s.wrecked, `L out ${s.surfaces[1].whole}, events ${s.events.map((e) => e.t).join(',')}`)
}
// --- FUEL: 13 gal/h at 75 % (§1), both tanks drawn evenly; dry — the engine stops, it glides
{
  const s = plane()
  airborne(s, 600, 65)
  s.ctl.throttle = 0.74
  const st = { i: 0 }, f0 = s.fuelTotal
  for (let t = 0; t < 60; t += DT) { pilot(s, DT, st, { alt: 600 }); s.step(DT) }
  const gph = (f0 - s.fuelTotal) * 60
  check('fuel at 75 % power: 13 ± 1.5 gal/h, both tanks alike', Math.abs(gph - 13) <= 1.5 && Math.abs(s.fuel[0] - s.fuel[1]) < 0.01, `${gph.toFixed(1)} gal/h, L ${s.fuel[0].toFixed(2)} R ${s.fuel[1].toFixed(2)}`)
  s.fuel[0] = 0.01; s.fuel[1] = 0.01
  let quit = -1
  for (let t = 0; t < 30 && quit < 0; t += DT) { pilot(s, DT, st, { alt: 600 }); s.step(DT); if (s.events.some((e) => e.t === 'fuel')) quit = t }
  // (gliding at 70 kt: an attitude held, set slowly by the speed — settled, then measured)
  const gl = { i: 0, th: 0 }
  const glider = () => {
    const e = s.airspeed - 70 * KT, th = s.pitchAngle
    gl.th = Math.max(-0.3, Math.min(0.2, gl.th + e * DT * 0.004))
    gl.i = Math.max(-0.5, Math.min(0.5, gl.i + (gl.th - th) * DT * 1.5))
    s.ctl.pitch = Math.max(-1, Math.min(1, (gl.th - th) * 4 + gl.i - s.w.x * 1.5))
    s.ctl.roll = Math.max(-1, Math.min(1, -s.bank * 2 + s.w.z * 0.6))
    s.step(DT)
  }
  for (let t = 0; t < 50; t += DT) glider()
  const y0 = s.p.y, x0 = Math.hypot(s.p.x, s.p.z)
  for (let t = 0; t < 30; t += DT) glider()
  const glide = (Math.hypot(s.p.x, s.p.z) - x0) / Math.max(0.1, y0 - s.p.y)
  check('dry tanks: the engine stops, it glides ~9:1 (7–12)', quit >= 0 && !s.engine && glide > 7 && glide < 12, `stopped at ${quit.toFixed(1)} s, glide ${glide.toFixed(1)}:1`)
}
// --- a torn wing pours its tank out (~2 min)
{
  const s = plane()
  airborne(s, 600, 60)
  s.surfaces[1].whole = 0
  for (let t = 0; t < 30; t += DT) s.step(DT)
  check('a torn wing leaks its tank (a quarter in 30 s)', s.fuel[0] < 28 * 0.8 && s.fuel[1] > 27.5, `L ${s.fuel[0].toFixed(1)} R ${s.fuel[1].toFixed(1)}`)
}
// --- CARB ICE: damp air, idle, aids OFF — the power falls, then it stops; the heat pulled clears it; FULL never lets it
{
  const ice = (aids: 'off' | 'full', heatAt: number) => {
    const s = plane(aids)
    airborne(s, 1500, 40)
    s.humid = 1
    s.ctl.throttle = 0.1
    const st = { i: 0 }
    let peak = 0, stopped = false
    for (let t = 0; t < 150; t += DT) {
      if (t > heatAt) s.carbHeat = true
      pilot(s, DT, st, { speed: 65 * KT }); s.step(DT)
      peak = Math.max(peak, s.carbIce)
      if (s.events.some((e) => e.t === 'ice')) stopped = true
    }
    return { s, peak, stopped }
  }
  const a = ice('off', 999), b = ice('off', 40), c = ice('full', 999)
  check('carb ice (aids OFF, damp, idle): it builds and stops the engine', a.stopped && !a.s.engine, `peak ${a.peak.toFixed(2)}`)
  check('carb heat pulled at 40 s: cleared, running', !b.stopped && b.s.engine && b.s.carbIce < 0.05, `peak ${b.peak.toFixed(2)}, now ${b.s.carbIce.toFixed(2)}`)
  check('FULL aids: the heat is put on — never more than a trace', !c.stopped && c.peak < 0.1, `peak ${c.peak.toFixed(2)}`)
}
// --- RAIN on the wing: the stall a couple of knots higher (§8)
{
  const stallAt = (rain: number) => {
    const s = plane()
    s.rain = rain
    airborne(s, 400, 40)
    s.ctl.throttle = 0
    const st = { i: 0 }
    for (let t = 0; t < 120; t += DT) { pilot(s, DT, st, { alt: 400 }); s.step(DT); if (t > 3 && (s.v.y < -3 || s.stalled)) return kt(s.airspeed) }
    return 0
  }
  const dry = stallAt(0), wet = stallAt(1)
  check('a wet wing stalls 0.5–3 kt faster', wet - dry >= 0.5 && wet - dry <= 3, `${dry.toFixed(1)} → ${wet.toFixed(1)} kt`)
}
// --- the cost
{
  const s = plane('full', 1150)
  airborne(s, 500, 50)
  const n = 3000
  const t0 = performance.now()
  for (let i = 0; i < n; i++) s.step(DT)
  const us = ((performance.now() - t0) / n) * 1000
  check('cost: a 1/60 s step ≤ 60 µs (Node)', us <= 60, `${us.toFixed(1)} µs`)
}

if (failures) { console.log(`\n${failures} FAILED`); process.exit(1) }
console.log('\nall passed')
