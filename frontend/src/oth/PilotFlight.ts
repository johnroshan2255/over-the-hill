import { STRIPS, glideSlope, stripFrame, touchdownOf, type Strip } from './stripDefs'
import type { MapData } from './MapData'

/**
 * THE HIRED PILOT'S FLIGHT — ON RAILS (docs/PLAN_pilot.md §2 — 2026-12-15; the user: "he will properly land at the
 * nearest proper landing place without crashing"). Never the flight model: a guided point — where it is, the way it
 * goes, its speed and climb — stepped at the physics' rate. It cannot stall, ground-loop or nose over; what it must
 * not do is meet the land, and that is what its rules are for:
 *   - away from a strip's centreline it is never under the land ahead + CLEAR (the highest of the next 1.5 km, looked
 *     at a sample a step — nothing a frame);
 *   - it comes down only ON a strip's centreline, on the slope `Airstrips.glideSlope` already proved clear of the land;
 *     high or wide at the fence, it goes round again;
 *   - it lands only the ways a strip can be flown into (a blocked end is never used, in or out).
 * Pure: the map's height and the strips — `tests/pilot.test.ts` flies it on made-up land, `pilottest.mjs` on the real.
 */
export type FlightPhase = 'parked' | 'taxi' | 'roll' | 'climb' | 'cruise' | 'downwind' | 'final' | 'rollout' | 'stopped'
/** (the wire's numbers of them) */
const PHASES: FlightPhase[] = ['parked', 'taxi', 'roll', 'climb', 'cruise', 'downwind', 'final', 'rollout', 'stopped']
type Ground = Pick<MapData, 'height'>
const DEG = Math.PI / 180, G = 9.81
/** speeds (m/s): the wheels leave at V_OFF, the cruise, the approach, taxiing */
const V_OFF = 28, V_CRUISE = 46, V_APP = 30, V_TAXI = 5
/** the turn (rad/s) — a 25° bank at the cruise; the climb and the sink (m/s) */
const TURN = 6 * DEG, CLIMB = 4.5, SINK = 5, SINK_FINAL = 8, EDGE_TURN = 15 * DEG
/** over the land ahead in the cruise (m); never nearer it than FLOOR off a centreline */
const CLEAR = 140, FLOOR = 60
/** the final: on the centreline from FINAL m out, level till the slope starts SLOPE_FROM m out; the downwind's fix that
 *  far out again and SIDE m to its side */
const FINAL = 3000, SLOPE_FROM = 1800, SIDE = 900
/** the shortest final (m): the slope's start and 200 m level before it — where the edge leaves less, that end isn't
 *  flown in while the other has the room */
const MIN_FINAL = 2000
/** … and where a strip's only way in comes over the edge (Stillwater Field's, the pilot's own — 750 m in from the edge's
 *  line, its open end toward it): a short final, 900 m — the 1 : 12 the strips keep clear for 800 m past an end
 *  (docs/AIRSTRIPS.md) —, its circuit tight: the fix abeam the final's start SHORT_SIDE m aside, a steep turn onto it */
const SHORT_FINAL = 900, SHORT_SIDE = 380
/** the axle's height over the ground (the Kestrel's root over its wheels' feet) */

export class PilotFlight {
  x = 0; y = 0; z = 0
  /** the way it goes: (sin c, cos c) — the strips' way of an angle */
  course = 0
  v = 0; vy = 0
  /** drawn: nose up (rad), right wing down (rad) */
  pitch = 0; bank = 0
  phase: FlightPhase = 'parked'
  /** the strip it is going to, the way it lands there (+1 along its heading), asked to land */
  dest: Strip | null = null
  way = 1
  /** (its tests) how many times it went round again */
  rounds = 0
  private side = 1
  private ahead = 0; private aheadI = 0; private aheadMax = 0
  private offWay = 1
  private from: Strip | null = null
  /** the root's height over the ground under its wheels, stood (the model's — Pilot.ts sets it) */
  gear = 0
  /** … and its nose up stood on its tailwheel (rad); `tail`: how much of that it shows now (down at a walk, up once she gathers way) */
  rest = 0
  tail = 0
  /** THE MAP'S EDGE (2026-12-16 — docs/BUGS_1215.md §1, the user: "the pilot … go out side danger zone, and when i
   *  click me for land he never landed me"): every strip is in a corner of the outland, 750 m from the edge's line —
   *  a final 3 km long, the circuit's fix 4.5 km out and 900 m aside, the climb-out 1.9 km straight on all lay past it,
   *  out over the rim's mountains: there, a final too high at the fence, round again, out again… never down. Every
   *  point he flies to is kept inside `bound` (a square, ± m), the final shortened to the room it has (an end with too
   *  little of it not flown in while the other end has room), the circuit flown on the inner side, the climb-out
   *  turned before the edge. */
  constructor(private readonly map: Ground, private readonly strips: readonly Strip[] = STRIPS, readonly bound = Infinity) {}
  /** how far from (x, z) along (dx, dz) — a unit way — before the bound */
  private room(x: number, z: number, dx: number, dz: number): number {
    const B = this.bound
    if (!Number.isFinite(B)) return Infinity
    let t = Infinity
    if (dx > 1e-6) t = Math.min(t, (B - x) / dx); else if (dx < -1e-6) t = Math.min(t, (-B - x) / dx)
    if (dz > 1e-6) t = Math.min(t, (B - z) / dz); else if (dz < -1e-6) t = Math.min(t, (-B - z) / dz)
    return Math.max(0, t)
  }
  /** a landing that way's final: how long (m) — FINAL, or what room the bound leaves (never under MIN_FINAL) */
  finalOf(s: Strip, sg: number): number {
    const f = stripFrame(s), [tx, tz] = touchdownOf(s, sg)
    return Math.max(SHORT_FINAL, Math.min(FINAL, this.room(tx, tz, -f.ux * sg, -f.uz * sg) - 150))
  }
  /** that way has the room for a final (the slope's whole length and a little level before it) */
  private roomy(s: Strip, sg: number): boolean {
    const f = stripFrame(s), [tx, tz] = touchdownOf(s, sg)
    return this.room(tx, tz, -f.ux * sg, -f.uz * sg) >= MIN_FINAL + 150
  }
  /** the ways a strip is flown into — those with room first, or any if none has */
  private ways(s: Strip): number[] {
    const ok = [1, -1].filter((sg) => this.slope(s, sg) !== null), roomy = ok.filter((sg) => this.roomy(s, sg))
    return roomy.length ? roomy : ok
  }
  private clampIn(x: number, z: number): [number, number] {
    const B = this.bound
    return [Math.max(-B, Math.min(B, x)), Math.max(-B, Math.min(B, z))]
  }

  /** The cars' heading of the way it goes (forward (−sin h, −cos h)). */
  get heading(): number { return this.course + Math.PI }
  get flying(): boolean { return this.phase === 'climb' || this.phase === 'cruise' || this.phase === 'downwind' || this.phase === 'final' }
  /** Over the land under it (m). */
  get agl(): number { return this.y - this.map.height(this.x, this.z) }

  /** Stood at (x z), facing `course`. */
  park(x: number, z: number, course: number): void {
    this.x = x; this.z = z; this.course = course; this.y = this.map.height(x, z) + this.gear
    this.v = 0; this.vy = 0; this.pitch = 0; this.bank = 0; this.phase = 'parked'; this.dest = null; this.from = null; this.tail = this.rest
  }
  /** The ways strip `s` can be landed (their slopes, degrees) — a blocked end's is null. */
  slope(s: Strip, sg: number): number | null { return glideSlope(this.map as MapData, s, sg) }
  /** The strip it stands on or by (within 400 m of its middle line), or null. */
  stripHere(): Strip | null {
    let best: Strip | null = null, bd = 400
    for (const s of this.strips) { const f = stripFrame(s), dx = this.x - s.x, dz = this.z - s.z, u = dx * f.ux + dz * f.uz, w = Math.abs(dx * f.vx + dz * f.vz); if (Math.abs(u) < s.length / 2 + 60 && w < bd) { bd = w; best = s } }
    return best
  }
  /** OFF FROM WHERE IT STANDS (on or by a strip) for `dest` — the next strip round if none is given. False: not by a
   *  strip, or it has no way out. */
  depart(dest?: Strip): boolean {
    const s = this.stripHere()
    if (!s || (this.phase !== 'parked' && this.phase !== 'stopped')) return false
    // (out over an end that can be flown IN over: the climb-out is that approach backwards)
    const ways = [1, -1].filter((d) => this.slope(s, -d) !== null)
    if (!ways.length) return false
    // (the way that needs the shorter taxi to its start)
    const f = stripFrame(s), u = (this.x - s.x) * f.ux + (this.z - s.z) * f.uz
    // (… with room ahead first: out over an end toward the edge, the climb-out turned at once and tight)
    const f0 = stripFrame(s), ahead = (d: number) => { const [ex, ez] = f0.at(d * s.length / 2, 0); return this.room(ex, ez, f0.ux * d, f0.uz * d) >= 1500 ? 0 : 1 }
    ways.sort((a, b) => ahead(a) - ahead(b) || Math.abs(-a * (s.length / 2 - 40) - u) - Math.abs(-b * (s.length / 2 - 40) - u))
    this.offWay = ways[0]
    this.from = s
    this.dest = dest ?? this.strips[(this.strips.indexOf(s) + 1) % this.strips.length]
    this.pickWay()
    this.phase = 'taxi'
    this.rounds = 0
    return true
  }
  /** ASKED TO LAND: the nearest strip by the way round to its final — not by the straight line. */
  land(): void {
    // (on a final already: that IS the landing — the strip ahead)
    if (!this.flying || this.phase === 'final') return
    let best: Strip | null = null, bw = 1, bd = Infinity
    for (const s of this.strips) for (const sg of this.ways(s)) {
      const f = stripFrame(s), [tx, tz] = touchdownOf(s, sg), fin = this.finalOf(s, sg)
      // (to the final's start, then down it — and the turn it takes to face it)
      const fx = tx - f.ux * sg * fin, fz = tz - f.uz * sg * fin
      const c = Math.atan2(f.ux * sg, f.uz * sg), turn = Math.abs(wrap(c - Math.atan2(fx - this.x, fz - this.z)))
      const d = Math.hypot(fx - this.x, fz - this.z) + fin + turn * (V_CRUISE / TURN)
      if (d < bd) { bd = d; best = s; bw = sg }
    }
    if (!best) return
    this.dest = best; this.way = bw
    if (this.phase !== 'climb') this.phase = 'cruise'
  }
  /** Could it leave from where it stands (by a strip, an end to fly out over)? */
  get canDepart(): boolean {
    const s = this.stripHere()
    return !!s && (this.phase === 'parked' || this.phase === 'stopped') && [1, -1].some((d) => this.slope(s, -d) !== null)
  }
  /** CO-OP (docs/PLAN_pilot.md — the wire's `taxi`): the flight as numbers — its keeper's game tells it, the others'
   *  draw it and can fly it on from there (`unpack`). */
  pack(): { phase: number; x: number; y: number; z: number; course: number; v: number; vy: number; pitch: number; bank: number; dest: number; from: number; bits: number } {
    const S = this.strips
    return { phase: PHASES.indexOf(this.phase), x: this.x, y: this.y, z: this.z, course: this.course, v: this.v, vy: this.vy, pitch: this.pitch, bank: this.bank, dest: this.dest ? S.indexOf(this.dest) + 1 : 0, from: this.from ? S.indexOf(this.from) + 1 : 0, bits: (this.way > 0 ? 1 : 0) | (this.offWay > 0 ? 2 : 0) | (this.side > 0 ? 4 : 0) }
  }
  /** … taken: where it goes (always), and where it is (`pose` — else left as drawn: the others ease it there). */
  unpack(w: { phase: number; x: number; y: number; z: number; course: number; v: number; vy: number; pitch: number; bank: number; dest: number; from: number; bits: number }, pose: boolean): void {
    const S = this.strips
    this.phase = PHASES[w.phase] ?? 'parked'
    this.dest = S[w.dest - 1] ?? null; this.from = S[w.from - 1] ?? null
    this.way = w.bits & 1 ? 1 : -1; this.offWay = w.bits & 2 ? 1 : -1; this.side = w.bits & 4 ? 1 : -1
    if (pose) { this.x = w.x; this.y = w.y; this.z = w.z; this.course = w.course; this.v = w.v; this.vy = w.vy; this.pitch = w.pitch; this.bank = w.bank; this.lookAgain() }
  }
  /** (flown on from where another game had it) the land ahead read afresh */
  lookAgain(): void { this.ahead = this.aheadMax = this.map.height(this.x, this.z); this.aheadI = 0; this.want = this.course }
  private pickWay(): void {
    const s = this.dest!
    const ok = this.ways(s)
    // (the way whose final starts nearer)
    const f = stripFrame(s), fa = (g: number) => this.finalOf(s, g)
    ok.sort((a, b) => { const [ax, az] = touchdownOf(s, a), [bx, bz] = touchdownOf(s, b); return Math.hypot(ax - f.ux * a * fa(a) - this.x, az - f.uz * a * fa(a) - this.z) - Math.hypot(bx - f.ux * b * fa(b) - this.x, bz - f.uz * b * fa(b) - this.z) })
    this.way = ok[0] ?? 1
  }

  /** The highest land along the next 1.5 km — of the way it goes and of the way it is turning to (a turn swings it
   *  over land the straight line never looked at): one sample a step, the round kept. */
  private landAhead(): number {
    const d = 100 + (this.aheadI >> 1) * 100, c = this.aheadI & 1 ? this.want : this.course
    this.aheadMax = Math.max(this.aheadMax, this.map.height(this.x + Math.sin(c) * d, this.z + Math.cos(c) * d))
    if (++this.aheadI >= 30) { this.ahead = this.aheadMax; this.aheadMax = this.map.height(this.x, this.z); this.aheadI = 0 }
    return Math.max(this.ahead, this.aheadMax, this.map.height(this.x, this.z))
  }
  /** the way it is turning to */
  private want = 0
  private turnTo(c: number, dt: number, rate = TURN): number {
    this.want = c
    // (near the edge, flying at it: a steep turn — 15°/s, 180 m across at the cruise, not 440)
    if (this.flying && rate === TURN && this.room(this.x, this.z, Math.sin(this.course), Math.cos(this.course)) < 1100) rate = EDGE_TURN
    const e = wrap(c - this.course), w = Math.max(-rate, Math.min(rate, e / Math.max(dt, 0.4)))
    this.course = wrap(this.course + w * dt)
    return w
  }
  private speedTo(v: number, dt: number, acc = 2.5): void { this.v += Math.max(-acc * dt, Math.min(acc * dt, v - this.v)) }
  private heightTo(h: number, dt: number, up = CLIMB, down = SINK): void {
    // (well under where it must be — the land ahead rose: up at what it takes, to 12 m/s)
    if (h - this.y > 15) up = Math.max(up, 12)
    const want = Math.max(-down, Math.min(up, (h - this.y) * 0.5))
    this.vy += Math.max(-3 * dt, Math.min(3 * dt, want - this.vy))
    this.y += this.vy * dt
  }
  private drawn(w: number, dt: number): void {
    const b = Math.max(-50 * DEG, Math.min(50 * DEG, Math.atan((this.v * w) / G))), p = this.v > 1 ? Math.atan2(this.vy, this.v) + (this.flying ? 3 * DEG : 0) : 0
    this.bank += (b - this.bank) * Math.min(1, dt * 2.5)
    this.pitch += (p - this.pitch) * Math.min(1, dt * 3)
  }

  /** The tail: down stood and at a walk, up past 12 m/s and in the air. */
  easeTail(dt: number): void { this.tail += ((this.flying || this.v > 12 ? 0 : this.rest) - this.tail) * Math.min(1, dt * 1.5) }
  step(dt: number): void {
    const M = this.map
    this.easeTail(dt)
    let w = 0
    switch (this.phase) {
      case 'parked': case 'stopped': return
      case 'taxi': {
        // to the start of the roll: 40 m in from the end it leaves behind, on the middle line — then turned along it
        const s = this.from!, f = stripFrame(s), d = this.offWay, [sx, sz] = f.at(-d * (s.length / 2 - 40), 0)
        const dx = sx - this.x, dz = sz - this.z, dist = Math.hypot(dx, dz), along = Math.atan2(f.ux * d, f.uz * d)
        if (dist > 3) { w = this.turnTo(Math.atan2(dx, dz), dt, 40 * DEG); this.speedTo(Math.abs(wrap(Math.atan2(dx, dz) - this.course)) > 0.5 ? 1.5 : Math.min(V_TAXI, 1 + dist * 0.3), dt, 2) }
        else { this.speedTo(0, dt, 3); w = this.turnTo(along, dt, 40 * DEG); if (Math.abs(wrap(along - this.course)) < 0.02) { this.course = along; this.phase = 'roll' } }
        this.x += Math.sin(this.course) * this.v * dt; this.z += Math.cos(this.course) * this.v * dt
        this.y = M.height(this.x, this.z) + this.gear; this.vy = 0
        this.bank *= 1 - Math.min(1, dt * 4); this.pitch *= 1 - Math.min(1, dt * 4)
        return
      }
      case 'roll': {
        this.speedTo(V_OFF + 2, dt, 2.6)
        this.x += Math.sin(this.course) * this.v * dt; this.z += Math.cos(this.course) * this.v * dt
        this.y = M.height(this.x, this.z) + this.gear; this.vy = 0
        // (the tail up as she gathers way)
        this.pitch += ((this.v > 12 ? -2 * DEG : 0) - this.pitch) * Math.min(1, dt * 2)
        if (this.v >= V_OFF) this.phase = 'climb'
        return
      }
      case 'climb': {
        // straight out over the end, at the slope that end is flown in on and a degree more (6° at the least)
        const s = this.from!, g = Math.max(6, (this.slope(s, -this.offWay) ?? 6) + 1) * DEG
        this.speedTo(V_CRUISE - 8, dt, 1.5)
        // (… and steeper if the land ahead asks — a round again toward a strip's shut end)
        const up = Math.max(this.v * Math.tan(g), Math.min(14, (this.landAhead() + FLOOR - this.y) / 6))
        this.vy += Math.max(-4 * dt, Math.min(4 * dt, up - this.vy))
        this.y += this.vy * dt
        this.x += Math.sin(this.course) * this.v * dt; this.z += Math.cos(this.course) * this.v * dt
        this.y = Math.max(this.y, M.height(this.x, this.z) + this.gear)
        const f = stripFrame(s), out = ((this.x - s.x) * f.ux + (this.z - s.z) * f.uz) * this.offWay - s.length / 2
        // (… and before the edge: 900 m short of it, the turn there a steep one — turnTo)
        const edge = out > 150 && this.room(this.x, this.z, Math.sin(this.course), Math.cos(this.course)) < 900
        if (out > 1900 || edge || (out > 300 && this.y > this.landAhead() + CLEAR - 20)) { this.phase = 'cruise'; this.ahead = this.aheadMax = M.height(this.x, this.z); this.aheadI = 0 }
        this.drawn(0, dt)
        return
      }
      case 'cruise': case 'downwind': {
        const s = this.dest!, f = stripFrame(s), sg = this.way, [tx, tz] = touchdownOf(s, sg), fin = this.finalOf(s, sg)
        // (how far out along the final's line we are, and to its side)
        const dx = this.x - tx, dz = this.z - tz, out = -(dx * f.ux + dz * f.uz) * sg, lat = dx * f.vx + dz * f.vz
        if (this.phase === 'cruise') {
          // inside the final's start, or off to its side past it: the downwind's fix first — out past the start, on our side
          const aligned = out > fin - 600 && Math.abs(lat) < 500 && Math.abs(wrap(Math.atan2(f.ux * sg, f.uz * sg) - this.course)) < 1
          if (out < fin + 300 && !aligned) {
            this.side = lat >= 0 ? 1 : -1
            // (the circuit on the inner side: its fix past the edge on ours — the other side)
            const o = fin + (fin < FINAL ? 0 : 1500), sd = fin < FINAL ? SHORT_SIDE : SIDE, sx = tx - f.ux * sg * o, sz = tz - f.uz * sg * o, inside = (k: number) => { const B = this.bound, x = sx + f.vx * k * sd, z = sz + f.vz * k * sd; return Math.max(Math.abs(x), Math.abs(z)) <= B }
            if (!inside(this.side) && inside(-this.side)) this.side = -this.side
            this.phase = 'downwind'
          }
        }
        const dw = this.phase === 'downwind'
        const short = fin < FINAL, o = dw ? fin + (short ? 0 : 1500) : fin, sd = short ? SHORT_SIDE : SIDE
        // (the final's start never moved — the line is the line; the circuit's fix kept inside the bound where it can be)
        const gx0 = tx - f.ux * sg * o + (dw ? f.vx * this.side * sd : 0), gz0 = tz - f.uz * sg * o + (dw ? f.vz * this.side * sd : 0)
        const [gx, gz] = dw && !short ? this.clampIn(gx0, gz0) : [gx0, gz0]
        if (Math.hypot(gx - this.x, gz - this.z) < (dw ? (short ? 150 : 350) : 500)) this.phase = 'final'
        w = this.turnTo(Math.atan2(gx - this.x, gz - this.z), dt)
        this.speedTo(dw && short ? V_APP + 6 : V_CRUISE, dt, 1.5)
        // (a short final's circuit: down to the slope's height at its start on the way — never under the land under it
        //  and the next 600 m + FLOOR — or it reached the fence too high and went round, again and again)
        if (dw && short) {
          const tan = Math.tan((this.slope(s, sg) ?? 3.5) * DEG), near = Math.max(M.height(this.x, this.z), M.height(this.x + Math.sin(this.course) * 300, this.z + Math.cos(this.course) * 300), M.height(this.x + Math.sin(this.course) * 600, this.z + Math.cos(this.course) * 600))
          this.heightTo(Math.max(M.height(tx, tz) + this.gear + fin * tan + 10, near + FLOOR), dt, CLIMB, SINK_FINAL)
        } else this.heightTo(this.landAhead() + CLEAR, dt)
        this.x += Math.sin(this.course) * this.v * dt; this.z += Math.cos(this.course) * this.v * dt
        this.y = Math.max(this.y, M.height(this.x, this.z) + FLOOR)
        this.drawn(w, dt)
        return
      }
      case 'final': {
        const s = this.dest!, f = stripFrame(s), sg = this.way, [tx, tz] = touchdownOf(s, sg), th = M.height(tx, tz)
        const dx = this.x - tx, dz = this.z - tz, out = -(dx * f.ux + dz * f.uz) * sg, lat = (dx * f.vx + dz * f.vz) * sg
        const line = Math.atan2(f.ux * sg, f.uz * sg), tan = Math.tan((this.slope(s, sg) ?? 3.5) * DEG)
        // the line held: a course cut toward it, flatter as it nears (60 m off: 17°)
        // (lat: metres to the RIGHT of the line as flown; a course grows turning right)
        w = this.turnTo(line - Math.atan(lat / 200), dt)
        const on = Math.abs(lat) < 35 && Math.abs(wrap(line - this.course)) < 12 * DEG
        const slopeH = th + this.gear + Math.max(0, Math.min(out, SLOPE_FROM)) * tan
        // (down the slope only on the line; off it, never under the land ahead + FLOOR)
        const floor = on && out < SLOPE_FROM + 200 ? -Infinity : this.landAhead() + FLOOR
        this.speedTo(out < SLOPE_FROM + 600 ? (this.y - slopeH > 25 ? V_APP - 4 : V_APP) : V_CRUISE - 6, dt, 1.5)
        const gy = M.height(this.x, this.z) + this.gear, h = this.y - gy
        // (the flare: the last 5 m of height the sink eased to 0.6 m/s — over the strip, the ground under it the mark)
        const flare = on && out < 400 && h < 5
        this.heightTo(out > 0 && !flare ? Math.max(slopeH, floor) : flare ? gy - 2 : Math.max(gy - 2, floor), dt, CLIMB, flare ? Math.max(0.6, h * 0.9) : SINK_FINAL)
        if (!on || out > SLOPE_FROM + 200) this.y = Math.max(this.y, M.height(this.x, this.z) + FLOOR * 0.5)
        this.x += Math.sin(this.course) * this.v * dt; this.z += Math.cos(this.course) * this.v * dt
        // AT THE FENCE (250 m out) high or wide, or still flying a third of the strip in: ROUND AGAIN — a climb straight
        // on, then the downwind once more
        if ((out < 250 && out > 0 && (!on || this.y - slopeH > 14)) || (out < -s.length / 3 && h > 0.5)) { this.rounds++; this.from = s; this.offWay = sg; this.phase = 'climb'; this.side = lat >= 0 ? 1 : -1; this.drawn(w, dt); return }
        const g2 = M.height(this.x, this.z) + this.gear
        if (this.y <= g2 + 0.05 && out < 400) { this.y = g2; this.vy = 0; this.phase = 'rollout' }
        this.drawn(w, dt)
        return
      }
      case 'rollout': {
        const s = this.dest!, f = stripFrame(s), sg = this.way, line = Math.atan2(f.ux * sg, f.uz * sg)
        // (kept to the middle line as it slows)
        const lat = ((this.x - s.x) * f.vx + (this.z - s.z) * f.vz) * sg
        this.turnTo(line - Math.atan(lat / 40), dt, 20 * DEG)
        this.speedTo(0, dt, 3)
        this.x += Math.sin(this.course) * this.v * dt; this.z += Math.cos(this.course) * this.v * dt
        this.y = M.height(this.x, this.z) + this.gear; this.vy = 0
        this.bank *= 1 - Math.min(1, dt * 4); this.pitch += ((this.v < 10 ? 0 : -1 * DEG) - this.pitch) * Math.min(1, dt * 2)
        if (this.v <= 0.02) { this.v = 0; this.phase = 'stopped'; this.from = null }
        return
      }
    }
  }
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
