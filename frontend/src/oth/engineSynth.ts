/**
 * ENGINE SYNTH (the user: "the car sound isn't realistic — I need it like Over the Hill"; OTH's own recordings are
 * Funselektor's, so the engine is MODELLED instead — physically informed, after Baldan et al. 2015, "Physically
 * informed car engine sound synthesis"): an AudioWorklet (the audio thread — never the game's frame) that turns the
 * car's rpm and load into sound, sample by sample:
 *   COMBUSTION   every cylinder at its own firing angle in the 720° cycle opens its exhaust valve ~140° after firing
 *                → a pressure BLOW-DOWN (a fast rise, a decay over ~¼ turn) and the gas's turbulence, each cycle a
 *                little different (a real engine is never even); off the throttle the pulses are weak, and at high
 *                revs on the overrun one now and then POPS;
 *   EXHAUST      each bank's pulses run down its pipe (a delay line: the reflection off the open end, damped, makes
 *                the pipe's resonances) and a short header, then the MUFFLER (its body resonance + a low-pass that
 *                opens on load);
 *   INTAKE       the induction roar: noise band-passed, swelling with each intake stroke and the throttle;
 *   MECHANICAL   the valvetrain's ticks; a TURBO's whistle and blow-off (the G-wagen);
 *   then a soft saturation and a DC block. STARTING: the starter cranks (~230 rpm, weak and missing), the engine
 *   catches, flares and settles to the sim's idle; STOPPING: the revs run down. A gear change dips the drive.
 * Each car is its own VOICE (cylinders, firing angles, banks, pipes, muffler): the G-wagen's cross-plane V8 (each
 * bank fed unevenly — the burble), the E30 M3's raspy four, the kei van's three.
 * The processor's code is a string (loaded from a Blob: the same in dev and in the build); `EngineCore` is plain
 * DSP (tests can run it in Node).
 */
export interface EngineVoice {
  /** firing angle of each cylinder, as a share of the 720° cycle */
  firing: number[]
  /** the exhaust bank each cylinder blows into (0 / 1) */
  bank: number[]
  /** each bank's pipe length (m) and the header's */
  pipe: [number, number]
  header: number
  /** the muffler's body resonance (Hz) and its low-pass on full load (Hz) */
  muffler: number
  open: number
  /** levels 0…1: the intake's roar, the valvetrain, a turbo */
  intake: number
  mech: number
  turbo: number
  gain: number
}

// The off-roader's (and the shelved G500 4×4²'s — the same machine): a cross-plane V8 (firing order 1-5-4-8-6-3-7-2, 90° apart; bank A = 1–4, B = 5–8 — each bank fires
// at uneven intervals: the V8 burble), twin pipes, a deep muffler, two turbos
const V8: EngineVoice = { firing: [0, 0.875, 0.625, 0.25, 0.125, 0.5, 0.75, 0.375], bank: [0, 0, 0, 0, 1, 1, 1, 1], pipe: [2.5, 2.75], header: 0.45, muffler: 78, open: 2600, intake: 0.25, mech: 0.3, turbo: 0.55, gain: 1.0 }

export const VOICES: Record<string, EngineVoice> = {
  // THE KESTREL's flat six (O-470 class — docs/PLANE.md): even firing 120° apart, two banks of three, short straight
  // stacks out under the cowl (hardly a muffler: the open, crackling rasp of a light plane), loud valvetrain
  o470: { firing: [0, 4 / 6, 2 / 6, 5 / 6, 1 / 6, 3 / 6], bank: [0, 1, 0, 1, 0, 1], pipe: [0.9, 0.95], header: 0.3, muffler: 170, open: 3800, intake: 0.35, mech: 0.65, turbo: 0, gain: 1.15 },
  offroader: V8,
  // THE KIT'S CARS' voices (catalogue `voice`): a small-block V8 (the off-roader's burble, one pipe, no turbos); an
  // inline SIX (even, 120° apart: smooth, a low hum); a FOUR (the E30's order, a duller pipe); a DIESEL four (slow, loud in
  // its works, a closed-up muffler)
  v8: { ...V8, pipe: [2.7, 2.7], muffler: 95, open: 3000, turbo: 0, mech: 0.4, gain: 1.0 },
  i6: { firing: [0, 4 / 6, 2 / 6, 5 / 6, 1 / 6, 3 / 6], bank: [0, 0, 0, 0, 0, 0], pipe: [2.8, 2.8], header: 0.5, muffler: 105, open: 3200, intake: 0.35, mech: 0.45, turbo: 0, gain: 1.0 },
  i4: { firing: [0, 0.75, 0.25, 0.5], bank: [0, 0, 0, 0], pipe: [2.4, 2.4], header: 0.5, muffler: 130, open: 3600, intake: 0.5, mech: 0.55, turbo: 0, gain: 0.95 },
  d4: { firing: [0, 0.75, 0.25, 0.5], bank: [0, 0, 0, 0], pipe: [2.6, 2.6], header: 0.45, muffler: 85, open: 2200, intake: 0.3, mech: 0.9, turbo: 0.3, gain: 1.05 },
  g500: V8,
  // E30 M3 (S14): an inline four (180° apart), a 4-2-1 header, a bright muffler, a loud intake (throttle bodies)
  e30: { firing: [0, 0.75, 0.25, 0.5], bank: [0, 0, 0, 0], pipe: [2.9, 2.9], header: 0.6, muffler: 150, open: 4200, intake: 0.8, mech: 0.55, turbo: 0, gain: 0.95 },
  // the kei van: a 660 cm³ inline three (240° apart), a short pipe, a small buzzy muffler
  // THE MOTORBIKE: a 450 cm³ single (one pulse every 720°), a short header into a small, bright silencer, a loud intake
  // and a busy valvetrain — the thump at idle, the rasp up high
  moto: { firing: [0], bank: [0], pipe: [1.25, 1.25], header: 0.55, muffler: 190, open: 5600, intake: 0.75, mech: 0.5, turbo: 0, gain: 1.25 },
}

export const ENGINE_WORKLET = /* js */ `
const C = 500 // the speed of sound in the hot exhaust (m/s)
const REC_K = 1.7 // the recording's level against the synth's (an idle at −26 dBFS; engcheck.mjs)
class EngineCore {
  constructor(fs) {
    this.fs = fs
    this.phase = 0; this.seed = 0x2f6b1c3d
    this.rpm = 0; this.rpmHost = 800; this.load = 0; this.loadHost = 0; this.thr = 0; this.thrHost = 0
    this.idle = 800; this.red = 6000
    this.mode = 'off'; this.modeT = 0; this.from = 0
    this.dip = 0; this.boost = 0; this.tPhase = 0; this.bov = 0; this.lastLoad = 0
    this.dc1 = 0; this.dcY = 0; this.lpA = 0; this.lpB = 0; this.hp1 = 0; this.whine = 0
    this.setVoice(null)
    // the RECORDING (setRec): its grains, the share it has (0 cranking → 1 running), the synth's share above its revs
    this.rec = null; this.recIn = 0; this.mixS = 0; this.gNext = 0; this.cur = null
    // the LOOP BANK (setBank): loops at fixed revs, on and off the throttle — over the recording when it has one
    this.bank = null; this.onK = 0
    this.grains = [0, 1, 2, 3].map(() => ({ on: false, pos: 0, t: 0, len: 0, rate: 1, coh: false }))
  }
  rand() { let s = this.seed; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.seed = s >>> 0; return this.seed / 4294967296 }
  noise() { return this.rand() * 2 - 1 }
  setVoice(v) {
    v = v || { firing: [0, 0.25, 0.5, 0.75], bank: [0, 0, 0, 0], pipe: [2.5, 2.5], header: 0.5, muffler: 120, open: 3000, intake: 0.4, mech: 0.4, turbo: 0, gain: 1 }
    this.v = v
    const n = v.firing.length, fs = this.fs
    this.evo = v.firing.map((f) => (f + 0.195) % 1) // exhaust valve opens ~140° after firing
    this.ivo = v.firing.map((f) => (f + 0.5) % 1)   // the intake stroke, a turn later
    this.t = new Float64Array(n).fill(9); this.amp = new Float64Array(n); this.pop = new Float64Array(n); this.tick = 9
    this.pipe = [0, 1].map((b) => new Float32Array(Math.max(8, Math.round((2 * v.pipe[b] / C) * fs))))
    this.head = [0, 1].map(() => new Float32Array(Math.max(4, Math.round((2 * v.header / C) * fs))))
    this.pi = [0, 0]; this.hi = [0, 0]; this.plp = [0, 0]
    this.bp = this.biquad(v.muffler, 0.85); this.bpS = [0, 0, 0, 0]
    this.ib = this.biquad(600, 1.3); this.ibS = [0, 0, 0, 0]
  }
  // RBJ band-pass (constant 0 dB peak)
  biquad(f, q) {
    const w = 2 * Math.PI * f / this.fs, a = Math.sin(w) / (2 * q), a0 = 1 + a
    return [a / a0, 0, -a / a0, (-2 * Math.cos(w)) / a0, (1 - a) / a0]
  }
  bq(c, s, x) { const y = c[0] * x + c[1] * s[0] + c[2] * s[1] - c[3] * s[2] - c[4] * s[3]; s[1] = s[0]; s[0] = x; s[3] = s[2]; s[2] = y; return y }
  /** THE RECORDING (2026-12-09 — scripts/oth/engines.mjs): a real engine's sound and its frames' table — the pitch
   *  relative to its idle (ratio), usable or not, the revs' direction (+1 rising, −1 falling), the level (1 = its idle).
   *  Played as GRAINS (110–160 ms, 30 ms equal-power crossfades): each from the frame whose revs are the sim's (rising
   *  ones with the throttle open, falling with it shut), carried on from where the last one ended while that still
   *  fits — the recording's own idle, its own pull, not a loop —, read at the rate that puts its pitch on the sim's rpm
   *  exactly (ratio × the car's idle → the rpm), at the sim's loudness (the recording's own level divided out). Above
   *  the recording's highest revs its top is pitched up and the synth's voice (the same rpm) comes in under it. */
  setRec(r) {
    if (!r) { this.rec = null; return }
    const n = r.ratio.length, okIdx = []
    for (let i = 0; i < n; i++) if (r.ok[i]) okIdx.push(i)
    okIdx.sort((a, b) => r.ratio[a] - r.ratio[b])
    const run = new Int32Array(n + 1)
    for (let i = n - 1; i >= 0; i--) run[i] = r.ok[i] ? run[i + 1] + 1 : 0
    // the level smoothed over ~150 ms (the firing pulses inside a frame are the sound's, not its loudness)
    const lv = new Float32Array(n)
    for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) (a += r.level[k]), c++; lv[i] = Math.max(0.05, a / c) }
    const sorted = okIdx.map((i) => r.ratio[i])
    this.rec = { ...r, n, okIdx, sorted, run, lv, top: sorted.length ? sorted[Math.floor(sorted.length * 0.98)] : 1 }
    for (const g of this.grains) g.on = false
    this.gNext = 0; this.cur = null
  }
  /** THE LOOP BANK (2026-12-10 — the user: "the engine sound is real shit … buy a loop pack"): the way a driving game
   *  plays an engine — seamless LOOPS each recorded at one steady rpm, ON the throttle (under load) and OFF it (the
   *  overrun); the two loops either side of the sim's rpm crossfaded (equal power, by the rpm's log between theirs),
   *  each read at the rate that puts its rpm on the sim's (0.5 … 2), the on and off sets blended by the load. Nothing
   *  jumps: a loop plays on round itself, its place kept while it's out of the mix. b: { loops: [{ rpm, on, off }]
   *  (Float32Array; off may be null — then on stands for both), sr, gain } */
  setBank(b) {
    if (!b || !b.loops || !b.loops.length) { this.bank = null; return }
    const loops = b.loops.slice().sort((x, y) => x.rpm - y.rpm).map((l) => ({ rpm: l.rpm, on: l.on, off: l.off || l.on, pOn: 0, pOff: 0 }))
    this.bank = { loops, sr: b.sr, gain: b.gain || 1 }
  }
  loopRead(l, which, rate) {
    const d = which ? l.on : l.off, n = d.length
    let p = which ? l.pOn : l.pOff
    const i = Math.floor(p), t = p - i, a = d[i % n], c = d[(i + 1) % n]
    p += rate; if (p >= n) p -= n
    if (which) l.pOn = p; else l.pOff = p
    return a + (c - a) * t
  }
  bankSample(rpm, load) {
    const B = this.bank, L = B.loops, k = B.sr / this.fs
    // (on / off the throttle, eased: a lift or a change of gear is heard as the overrun, then the pull again)
    this.onK += ((load > 0.05 ? Math.min(1, 0.35 + load) : 0) - this.onK) * 0.0015
    let j = 0
    while (j < L.length - 1 && L[j + 1].rpm <= rpm) j++
    const lo = L[j], hi = L[Math.min(L.length - 1, j + 1)]
    const t = hi === lo ? 0 : Math.max(0, Math.min(1, Math.log(Math.max(rpm, 1) / lo.rpm) / Math.log(hi.rpm / lo.rpm)))
    let y = 0
    for (const [l, w] of [[lo, Math.cos(1.5707963 * t)], [hi, Math.sin(1.5707963 * t)]]) {
      if (w < 0.001) continue
      const rate = Math.max(0.5, Math.min(2, rpm / l.rpm)) * k
      const on = this.onK > 0.001 ? this.loopRead(l, 1, rate) : 0, off = this.onK < 0.999 ? this.loopRead(l, 0, rate) : 0
      y += w * (on * Math.sin(1.5707963 * this.onK) + off * Math.cos(1.5707963 * this.onK))
    }
    return y * B.gain
  }
  /** the frame for a grain at the ratio rr, the revs' way wanted (want: +1 / −1 / 0) */
  pickFrame(rr, want, need) {
    const R = this.rec, S = R.sorted, I = R.okIdx
    if (!S.length) return -1
    let lo = 0, hi = S.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (S[m] < rr) lo = m + 1; else hi = m }
    let best = -1, bs = Infinity
    for (let k = 0; k < 24; k++) {
      const c = Math.max(0, Math.min(S.length - 1, lo + Math.round((this.rand() - 0.5) * 2 * Math.max(4, S.length * 0.03))))
      const i = I[c]
      const sc = Math.abs(Math.log(S[c] / rr)) * 10 + (want && R.dir[i] !== want ? 0.5 : 0) + (R.run[i] < need ? 1 : 0) + this.rand() * 0.15
      if (sc < bs) (bs = sc), (best = i)
    }
    return best
  }
  /** the recording's frame under a grain now */
  frameOf(g) { const R = this.rec; return Math.max(0, Math.min(R.n - 1, Math.round((g.pos / R.sr - R.centre) / R.hop))) }
  /** the recording read between its samples */
  at(x) { const d = this.rec.data, p = Math.floor(x); if (p < 0 || p + 1 >= d.length) return 0; return d[p] + (d[p + 1] - d[p]) * (x - p) }
  /** the playback rate that puts frame f's pitch on the rpm */
  rateAt(f, rpm) { return Math.max(0.45, Math.min(2.6, rpm / Math.max(60, this.rec.ratio[f] * this.idle))) }
  /** WHERE A JUMP LANDS (2026-12-10 — the user: "the cars' sound is really bad … on any PC"): a new grain crossfaded
   *  over the one playing must be IN STEP with it, or the two cancel and reinforce by turns — the comb filter's warble,
   *  nine times a second. As WSOLA does: from the frame picked, the start within one engine cycle either way whose next
   *  12 ms look most like what the playing grain is about to play (normalized correlation, every 4th sample). Returns
   *  the start (samples) and how alike the two are (−1 … 1). */
  align(cur, p0, rate, f) {
    const R = this.rec, sr = R.sr, M = 96, step = (0.012 / M) * sr
    const ref = this.ref ??= new Float32Array(M)
    let er = 0
    for (let k = 0; k < M; k++) { const v = this.at(cur.pos + k * step * cur.rate); ref[k] = v; er += v * v }
    if (er < 1e-9) return [p0, 0]
    const P = Math.min(0.04 * sr, sr / Math.max(8, (R.f0 || 30) * R.ratio[f])), dstep = Math.max(1, P / 160)
    let best = p0, bc = -2
    for (let dl = -P; dl <= P; dl += dstep) {
      const q = p0 + dl
      if (q < 0 || q + M * step * rate + 2 >= R.data.length) continue
      let xy = 0, yy = 0
      for (let k = 0; k < M; k++) { const v = this.at(q + k * step * rate); xy += ref[k] * v; yy += v * v }
      const c = yy > 1e-9 ? xy / Math.sqrt(er * yy) : -1
      if (c > bc) (bc = c), (best = q)
    }
    return [best, bc]
  }
  recSample(rpm, on, dt) {
    const R = this.rec, fs = this.fs, X = 0.03
    const rr0 = rpm / Math.max(200, this.idle), rr = Math.min(rr0, R.top)
    this.mixS = Math.max(0, Math.min(0.5, (rr0 / R.top - 1.3) / 0.8)) // (its own top pitched up to ×1.3 first)
    // the next grain due (the one playing into its fade)
    this.gNext -= dt
    if (this.gNext <= 0) {
      const len = 0.11 + 0.05 * this.rand(), need = Math.ceil(len / R.hop)
      const want = this.load > 0.25 && this.thr > 0.2 ? 1 : this.thr < 0.05 && rr0 > 1.3 ? -1 : 0
      const cur = this.cur && this.cur.on ? this.cur : null, j = cur ? this.frameOf(cur) : -1
      if (cur && R.ok[j] && R.run[j] >= need && Math.abs(Math.log(R.ratio[j] / rr)) < 0.04 && (!want || R.dir[j] === want || R.dir[j] === 0)) {
        // CARRIED ON: the recording where it is still fits the revs — it plays on; nothing crossfaded, nothing to warble
        cur.len += len - X
        this.gNext = len - X
      } else {
        const g = this.grains.find((x) => !x.on)
        const i = g ? this.pickFrame(rr, want, need) : -1
        if (g && i >= 0) {
          const rate = this.rateAt(i, rpm)
          let pos = (i * R.hop + R.centre) * R.sr, c = 0
          if (cur) [pos, c] = this.align(cur, pos, rate, i)
          // (in step: the two summed in amplitude — sin² / cos², a steady level; not alike: in power — sin / cos)
          const coh = !!cur && c > 0.5
          if (cur) cur.coh = coh
          g.on = true; g.t = 0; g.len = len; g.pos = pos; g.rate = rate; g.coh = coh
          this.cur = g
          this.gNext = len - X
        } else this.gNext = 0.005
      }
    }
    // the sim's loudness: up with the revs, up under load (1 = the idle's, as the recording was levelled)
    const span = Math.max(1, (this.red - this.idle)), lvT = (1 + 2.2 * Math.min(1.2, Math.max(0, rpm - this.idle) / span)) * (0.7 + 0.6 * on)
    let y = 0
    for (const g of this.grains) {
      if (!g.on) continue
      const fi = (g.pos / R.sr - R.centre) / R.hop, f = Math.max(0, Math.min(R.n - 1, Math.floor(fi))), f1 = Math.min(R.n - 1, f + 1), ft = Math.max(0, Math.min(1, fi - f))
      const ratio = R.ratio[f] + (R.ratio[f1] - R.ratio[f]) * ft, lev = R.lv[f] + (R.lv[f1] - R.lv[f]) * ft
      g.rate = Math.max(0.45, Math.min(2.6, rpm / Math.max(60, ratio * this.idle)))
      const p = Math.floor(g.pos), pt = g.pos - p, d = R.data
      if (p + 1 >= d.length) { g.on = false; continue }
      const x = d[p] + (d[p + 1] - d[p]) * pt
      const u = Math.max(0, g.t < X ? g.t / X : g.t > g.len - X ? (g.len - g.t) / X : 1)
      const w = Math.sin(1.5707963 * u)
      y += x * (g.coh ? w * w : w) * Math.max(0.25, Math.min(4, lvT / lev))
      g.pos += g.rate * R.sr / fs
      g.t += dt
      if (g.t >= g.len) g.on = false
    }
    return y
  }
  set(rpm, load, thr, idle, red) { this.rpmHost = rpm; this.loadHost = load; this.thrHost = thr; if (idle > 0) this.idle = idle; if (red > 0) this.red = red }
  event(e) {
    if (e === 'start') { this.mode = 'crank'; this.modeT = 0 }
    else if (e === 'stop') { this.mode = 'stop'; this.modeT = 0; this.from = this.rpm }
    else if (e === 'shift') this.dip = 1
  }
  process(out) {
    const fs = this.fs, dt = 1 / fs, v = this.v, n = v.firing.length
    const kS = 1 - Math.exp(-dt / 0.02), kL = 1 - Math.exp(-dt / 0.06)
    for (let s = 0; s < out.length; s++) {
      // the revs: the sim's — or the starter's, the catch's, the run-down's
      this.modeT += dt
      let target = this.rpmHost, crank = false
      if (this.mode === 'off') target = 0
      else if (this.mode === 'crank') { target = 230 + 35 * Math.sin(this.modeT * 21); crank = true; if (this.modeT > 0.85) { this.mode = 'catch'; this.modeT = 0 } }
      else if (this.mode === 'catch') { const k = Math.min(1, this.modeT / 0.9); target = (this.idle * 1.7) * (1 - k) + this.rpmHost * k; if (k >= 1) this.mode = 'run' }
      else if (this.mode === 'stop') { target = this.from * Math.max(0, 1 - this.modeT / 0.9); if (this.modeT > 1.0) this.mode = 'off' }
      this.rpm += (target - this.rpm) * (this.mode === 'run' ? kS : kS * 2)
      this.load += (this.loadHost - this.load) * kL
      this.thr += (this.thrHost - this.thr) * kL
      const rpm = Math.max(0, this.rpm), on = Math.max(0, this.load), off = Math.max(0, -this.load)
      // the crank: 1 cycle = 720°
      const prev = this.phase
      this.phase += (rpm / 120) * dt
      const wrap = this.phase >= 1
      if (wrap) this.phase -= 1
      const crossed = (a) => (wrap ? (a > prev || a <= this.phase) : (a > prev && a <= this.phase))
      // COMBUSTION → the exhaust pulses
      const tauD = 0.22 * 60 / Math.max(rpm, 120), tauA = 0.00025
      let bankIn0 = 0, bankIn1 = 0, intakeEnv = 0
      for (let c = 0; c < n; c++) {
        if (rpm > 40 && crossed(this.evo[c])) {
          this.t[c] = 0
          let a = (0.2 + 0.8 * on) * (1 + 0.36 * (this.rand() - 0.5))
          if (crank) a *= this.rand() < 0.45 ? 0.05 : 0.3 // (cranking: weak, missing)
          this.amp[c] = a
          this.pop[c] = off > 0.15 && rpm > 2300 && this.rand() < 0.1 * off ? 1.3 + this.rand() : 0
          this.tick = 0
        }
        const t = this.t[c]
        if (t < 0.25) {
          const a = this.amp[c]
          let p = a * (1 - Math.exp(-t / tauA)) * Math.exp(-t / tauD) + a * 0.45 * this.noise() * Math.exp(-t / (0.6 * tauD))
          if (this.pop[c]) p += this.pop[c] * this.noise() * Math.exp(-t / 0.0016)
          if (v.bank[c]) bankIn1 += p; else bankIn0 += p
          this.t[c] = t + dt
        }
        // the intake stroke of this cylinder (a ¼-cycle swell)
        let q = this.phase - this.ivo[c]; if (q < 0) q += 1
        if (q < 0.25) intakeEnv += Math.sin(q * 4 * Math.PI)
      }
      // EXHAUST: each bank down its header and its pipe (inverted reflection off the open end, damped in the loop)
      let exh = 0
      for (let b = 0; b < 2; b++) {
        const x = b ? bankIn1 : bankIn0
        const H = this.head[b], hi = this.hi[b], hd = H[hi]
        const h = x + 0.32 * hd
        H[hi] = h; this.hi[b] = (hi + 1) % H.length
        const P = this.pipe[b], pi = this.pi[b]
        this.plp[b] += (P[pi] - this.plp[b]) * 0.42
        const y = h - 0.62 * this.plp[b]
        P[pi] = y; this.pi[b] = (pi + 1) % P.length
        exh += y
      }
      // the MUFFLER: its body resonance + a low-pass opening with the load
      const fc = v.open * (0.4 + 0.6 * on), a = 1 - Math.exp(-2 * Math.PI * fc * dt)
      this.lpA += (exh - this.lpA) * a; this.lpB += (this.lpA - this.lpB) * a
      const body = this.bq(this.bp, this.bpS, exh)
      let y = 0.8 * this.lpB + 1.5 * body
      // INTAKE roar
      y += v.intake * 0.22 * (0.15 + 0.85 * this.thr) * (0.35 + 0.65 * Math.min(1, rpm / this.red)) * intakeEnv * this.bq(this.ib, this.ibS, this.noise())
      // MECHANICAL ticks (high-passed noise bursts at each valve event)
      if (this.tick < 0.01) { const k = this.noise() * Math.exp(-this.tick / 0.00035); y += v.mech * 0.05 * (0.4 + rpm / 5000) * (k - this.hp1); this.hp1 = k; this.tick += dt }
      // TURBO: the whistle building with load and revs, the blow-off when the throttle snaps shut
      if (v.turbo) {
        this.boost += ((on * Math.min(1, Math.max(0, (rpm - 1500) / 3000))) - this.boost) * (1 - Math.exp(-dt / 0.35))
        this.tPhase += (1800 + 4200 * this.boost) * dt
        y += v.turbo * 0.02 * this.boost * Math.sin(2 * Math.PI * this.tPhase)
        if (this.lastLoad > 0.55 && this.load < 0.05 && this.boost > 0.3) this.bov = 1
        this.lastLoad = this.load
        if (this.bov > 0.001) { y += v.turbo * 0.05 * this.bov * this.noise(); this.bov *= Math.exp(-dt / 0.12) }
      }
      // the STARTER motor's whine while cranking
      if (crank) { this.whine += 680 * dt; y += 0.04 * Math.sin(2 * Math.PI * this.whine) + 0.02 * this.noise() }
      // louder with revs; soft saturation
      y *= v.gain * (0.55 + 0.45 * Math.min(1.2, rpm / this.red)) * (this.mode === 'off' ? 0 : 1)
      y = Math.tanh(1.5 * y) / 1.5
      // THE RECORDING over the synth: none while the starter cranks (the synth's crank), in as it catches, out as it
      // runs down; above the recording's revs the synth under it
      if (this.rec || this.bank) {
        const want = this.mode === 'run' ? 1 : this.mode === 'catch' ? Math.min(1, this.modeT / 0.6) : this.mode === 'stop' ? Math.min(1, rpm / Math.max(1, 0.6 * this.idle)) : 0
        this.recIn += (want - this.recIn) * (1 - Math.exp(-dt / 0.05))
        const r = this.recIn > 0.001 || this.mode === 'run' ? (this.bank ? this.bankSample(rpm, this.load) : this.recSample(rpm, on, dt)) : 0
        if (this.bank) this.mixS = 0
        y = y * (1 - this.recIn * (1 - this.mixS)) + REC_K * r * this.recIn * (1 - this.mixS)
      }
      // a gear change: the drive dips for a moment
      if (this.dip > 0.001) { y *= 1 - (this.bank ? 0.15 : 0.6) * this.dip; this.dip *= Math.exp(-dt / 0.09) }
      const d = y - this.dc1 + 0.995 * this.dcY; this.dc1 = y; this.dcY = d
      out[s] = d
    }
  }
}
if (typeof registerProcessor === 'function') {
  registerProcessor('oth-engine', class extends AudioWorkletProcessor {
    constructor() {
      super()
      this.core = new EngineCore(sampleRate)
      this.port.onmessage = (e) => {
        const m = e.data
        if (m.voice) this.core.setVoice(m.voice)
        if ('rec' in m) this.core.setRec(m.rec)
        if ('bank' in m) this.core.setBank(m.bank)
        if (m.set) this.core.set(m.set[0], m.set[1], m.set[2], m.set[3], m.set[4])
        if (m.event) this.core.event(m.event)
      }
    }
    process(_in, outs) { const o = outs[0]; if (o && o[0]) { this.core.process(o[0]); for (let c = 1; c < o.length; c++) o[c].set(o[0]) } return true }
  })
}
`
