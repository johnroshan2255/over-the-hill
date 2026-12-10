/**
 * THE OPENING FILM'S MUSIC (2026-12-10 — the user: "also add music in the initial video"): a short score written for
 * its cuts (Intro.ts), PLAYED BY THE GAME — Web Audio oscillators through a reverb made here, nothing downloaded (the
 * first load stays as it is). D major, ~96 bpm:
 *
 *   0–8     dawn          a soft D chord fading in, a few high bells
 *   8–15.5  the tower     D – A, a plucked figure under a slow melody
 *   15.5–24 the falls     a rising breath into the TITLE (17.3 s): a low hit, the full chord, the melody high
 *   24–     the island    G – D – Em, open and slow over the bridge; from 31.5 s — the four on the climb, then on
 *                         the top — a light pulse under A – G – D/F♯ – Bm – A, the melody climbing with them
 *   44–     the tow       the pulse kept, warmer and lower: Bm – G – A, a short answering phrase
 *   50.25–  the rain      no pulse: Bm – G – Em low and held, single high notes falling like drops; a breath in …
 *   59–     the plane     … and D – Bm – A wide open, the pulse back, the melody at its highest
 *   65.25–  the tree      G – D/F♯ – Em – A, quieter
 *   72.25–  the drive     a pulse — a soft kick on the beat, a shaker off it, the bass in eighths — D – G – Bm – A
 *   83.25–  home          D, held and let go into the world's own sound as play starts
 *
 * (Its sections are WRITTEN at the times of the cut before — 2026-12-10, night: 87 s, the peak 8–23, the island from
 * 31.5, the rain from 51.5 — and MOVED to where the film has them now: `o`, below. The peak lost its second half with
 * its shot; the tow's bars are new.)
 *
 * Its notes are events on the FILM'S clock: each frame (`tick`) schedules what falls in the next 1.2 s at its place
 * on the audio clock — so it keeps to the cuts whatever the frame rate; a skip fades it out (`stop`). Its own level
 * under the Sound setting (it goes to the speakers' bus, as the game's music does — the music itself held meanwhile).
 */

type Voice = 'pad' | 'pluck' | 'bell' | 'bass' | 'kick' | 'shaker' | 'hit' | 'swell'
interface Ev { t: number; v: Voice; m: number; d: number; g: number }

const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

const CH: Record<string, number[]> = {
  D: [50, 57, 62, 66], Bm: [47, 54, 59, 62], G: [43, 55, 59, 62], A: [45, 52, 57, 61], Em: [40, 52, 55, 59], DF: [42, 54, 57, 62],
}

/** The piece, as events (s on the film's clock). */
function score(): Ev[] {
  const ev: Ev[] = []
  /** where the section being written is moved to (s) — see the header */
  let o = 0
  const add = (e: Ev) => { ev.push({ ...e, t: e.t + o }) }
  const pad = (t: number, c: string, d: number, g = 1) => { for (const m of CH[c]) add({ t, v: 'pad', m, d, g }) }
  const arp = (t0: number, t1: number, c: string, step: number, g = 1) => {
    const n = CH[c], seq = [n[1], n[2], n[3], n[2] + 12 > 80 ? n[2] : n[2] + 12, n[3], n[2]]
    let i = 0
    for (let t = t0; t < t1 - 0.05; t += step) add({ t, v: 'pluck', m: seq[i++ % seq.length], d: 1.1, g })
  }
  const mel = (list: [number, number, number][], g = 1) => { for (const [t, m, d] of list) add({ t, v: 'bell', m, d, g }) }
  const Q = 0.625, E = Q / 2
  // dawn
  pad(0.4, 'D', 8.1, 0.7)
  mel([[3.4, 81, 2.4], [5.4, 78, 2.2], [7.1, 76, 1.6]], 0.55)
  // the tower on the peak
  const p2: [number, string][] = [[8, 'D'], [11.75, 'A']]
  for (const [t, c] of p2) { pad(t, c, 3.9); add({ t, v: 'bass', m: CH[c][0], d: 3.7, g: 0.7 }); arp(t + 0.5, t + 3.75, c, Q, 0.75) }
  mel([[9.5, 78, 1.2], [11, 76, 1.2], [12.3, 73, 2.0]])
  // the falls: a breath in, the title's hit, the full chord — and on through the island, 7.5 s sooner than written
  o = -7.5
  add({ t: 22.3, v: 'swell', m: 0, d: 2.5, g: 1 })
  add({ t: 24.8, v: 'hit', m: 38, d: 3, g: 1 })
  pad(23, 'D', 4.3, 1.25); pad(24.8, 'D', 2.5, 0.6)
  for (const m of [38, 50]) add({ t: 24.8, v: 'bass', m, d: 2.5, g: 1 })
  pad(27.25, 'G', 2.2, 1.15); add({ t: 27.25, v: 'bass', m: 43, d: 2.1, g: 0.9 })
  pad(29.4, 'A', 2.2, 1.1); add({ t: 29.4, v: 'bass', m: 45, d: 2.1, g: 0.9 })
  arp(24.8, 31.5, 'D', E, 0.55)
  mel([[24.8, 81, 1.6], [26.4, 78, 0.8], [27.25, 79, 1.6], [28.85, 78, 0.6], [29.4, 76, 1.5], [30.9, 73, 0.6]], 1.1)
  // THE ISLAND: open and slow over the bridge …
  const isle: [number, string][] = [[31.5, 'G'], [34, 'D'], [36.5, 'Em'], [39, 'A'], [41.5, 'G'], [44, 'DF'], [46.5, 'Bm'], [49, 'A']]
  for (const [t, c] of isle) {
    const up = t >= 39
    pad(t, c, 2.6, up ? 0.9 : 0.8)
    if (up) { for (let k = 0; k < 4; k++) add({ t: t + k * Q, v: 'bass', m: CH[c][0], d: Q * 0.9, g: 0.6 }); arp(t, t + 2.5, c, E, 0.45) }
    else { add({ t, v: 'bass', m: CH[c][0], d: 2.4, g: 0.6 }); arp(t + 0.3, t + 2.5, c, Q, 0.6) }
  }
  // … then the car on the climb: a light pulse (a kick every other beat, the shaker between)
  for (let t = 39; t < 51.4; t += Q) { if (Math.round((t - 39) / Q) % 2 === 0) add({ t, v: 'kick', m: 0, d: 0.4, g: 0.7 }); add({ t: t + E, v: 'shaker', m: 0, d: 0.08, g: 0.8 }) }
  mel([[32.1, 79, 1.2], [33.3, 78, 0.6], [34, 81, 1.5], [35.9, 78, 0.6], [36.5, 79, 1.2], [37.7, 76, 1.2],
    [39, 76, 0.6], [39.6, 81, 1.2], [41.5, 83, 0.6], [42.1, 81, 0.6], [42.7, 79, 1.1], [44, 78, 0.6], [44.6, 81, 0.6], [45.2, 86, 1.2],
    [46.5, 83, 0.6], [47.1, 86, 1.3], [49, 85, 1.2], [50.2, 81, 1.3]], 0.95)
  // THE TOW (44–50.25, as the film has it): the pulse kept, lower — Bm – G – A, a short phrase answering the climb's
  o = 0
  const tow: [number, string, number][] = [[44, 'Bm', 2.6], [46.5, 'G', 2.6], [49, 'A', 1.35]]
  for (const [t, c, d] of tow) {
    pad(t, c, d, 0.9)
    for (let k = 0; k * Q < d - 0.1; k++) add({ t: t + k * Q, v: 'bass', m: CH[c][0], d: Q * 0.9, g: 0.65 })
    arp(t, t + d - 0.05, c, E, 0.42)
  }
  for (let t = 44; t < 50.1; t += Q) { if (Math.round((t - 44) / Q) % 2 === 0) add({ t, v: 'kick', m: 0, d: 0.4, g: 0.7 }); add({ t: t + E, v: 'shaker', m: 0, d: 0.08, g: 0.8 }) }
  mel([[44.1, 78, 1.2], [45.3, 74, 1.1], [46.5, 79, 1.2], [47.7, 76, 1.1], [49, 81, 1.2]], 0.9)
  // THE RAIN: no pulse — low held chords, single high notes like drops (and all after it: 1.25 s sooner than written)
  o = -1.25
  const rain: [number, string, number][] = [[51.5, 'Bm', 2.6], [54, 'G', 2.6], [56.5, 'Em', 2.6], [59, 'A', 1.4]]
  for (const [t, c, d] of rain) { pad(t, c, d, 0.8); add({ t, v: 'bass', m: CH[c][0] - (c === 'Bm' ? 12 : 0), d: d - 0.2, g: 0.75 }) }
  for (const [t, m] of [[52.1, 90], [52.9, 86], [53.35, 83], [54.4, 91], [55, 86], [55.9, 83], [56.7, 88], [57.6, 83], [58.1, 79], [58.9, 88], [59.5, 85]] as [number, number][]) add({ t, v: 'pluck', m, d: 1.1, g: 0.5 })
  mel([[53.5, 66, 2], [57, 64, 2], [59.1, 69, 1.2]], 0.7)
  add({ t: 59, v: 'swell', m: 0, d: 1.25, g: 1 })
  // THE PLANE: wide open, the pulse back
  const fly: [number, string, number][] = [[60.25, 'D', 2.6], [62.75, 'Bm', 2.6], [65.25, 'A', 1.35]]
  for (const [t, c, d] of fly) {
    pad(t, c, d, 1.15)
    for (let k = 0; k * E < d - 0.1; k++) add({ t: t + k * E, v: 'bass', m: CH[c][0], d: E * 0.9, g: 0.7 })
    arp(t, t + d - 0.05, c, E, 0.5)
  }
  add({ t: 60.25, v: 'bass', m: 38, d: 2.4, g: 0.9 })
  for (let t = 60.25 + Q; t < 66.3; t += Q) { add({ t, v: 'kick', m: 0, d: 0.4, g: 0.9 }); add({ t: t + E, v: 'shaker', m: 0, d: 0.08, g: 1 }) }
  mel([[60.3, 81, 1.2], [61.5, 83, 0.6], [62.1, 86, 1.4], [63.6, 85, 0.6], [64.2, 83, 0.6], [64.8, 81, 1.1], [65.9, 78, 0.6]], 1.05)
  // the World Tree: quieter
  const p4: [number, string][] = [[66.5, 'G'], [68.25, 'DF'], [70, 'Em'], [71.75, 'A']]
  for (const [t, c] of p4) { pad(t, c, 1.9, 0.85); arp(t, t + 1.75, c, Q, 0.55) }
  mel([[67, 74, 1.3], [68.4, 71, 1.4], [70, 67, 1.6], [71.8, 69, 1.6]], 0.8)
  // the drive: the pulse
  const p5: [number, string][] = [[73.5, 'D'], [76.25, 'G'], [79, 'Bm'], [81.75, 'A']]
  for (const [t, c] of p5) {
    pad(t, c, 2.85, 0.9)
    for (let k = 0; k * E < 2.74; k++) add({ t: t + k * E, v: 'bass', m: CH[c][0], d: E * 0.9, g: 0.75 })
    arp(t, t + 2.75, c, E, 0.5)
  }
  for (let t = 73.9; t < 84.4; t += Q) { add({ t, v: 'kick', m: 0, d: 0.4, g: 1 }); add({ t: t + E, v: 'shaker', m: 0, d: 0.08, g: 1 }) }
  mel([[74.5, 78, 0.6], [75.1, 81, 0.6], [75.7, 83, 1.1], [77, 81, 0.6], [77.6, 78, 1.2], [79.2, 74, 0.6], [79.8, 78, 0.6], [80.4, 76, 1.4], [82, 73, 0.6], [82.6, 76, 0.6], [83.2, 81, 1.5]], 1)
  // home: D, let go
  pad(84.5, 'D', 6.5, 1)
  add({ t: 84.5, v: 'bass', m: 38, d: 5, g: 0.8 })
  mel([[84.6, 86, 2.6], [85.4, 81, 2.6], [86.2, 74, 3.5]], 0.75)
  return ev.sort((a, b) => a.t - b.t)
}

export class IntroScore {
  private readonly bus: GainNode
  private readonly dry: GainNode
  private readonly wet: GainNode
  private readonly ev = score()
  private next = 0
  private noise: AudioBuffer
  private stopped = false

  constructor(private readonly ctx: AudioContext, out: AudioNode) {
    this.bus = ctx.createGain()
    this.bus.gain.value = 0.9
    this.bus.connect(out)
    this.dry = ctx.createGain(); this.dry.gain.value = 0.8; this.dry.connect(this.bus)
    // the REVERB: 2.8 s of decaying noise, a little different each side — a hall's tail
    const rate = ctx.sampleRate, len = Math.floor(rate * 2.8), ir = ctx.createBuffer(2, len, rate)
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) }
    const conv = ctx.createConvolver(); conv.buffer = ir
    this.wet = ctx.createGain(); this.wet.gain.value = 0.42
    this.wet.connect(conv).connect(this.bus)
    this.noise = ctx.createBuffer(1, rate, rate)
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
  }

  /** Each frame with the film's clock t: what falls in the next 1.2 s scheduled at its place. */
  tick(t: number): void {
    if (this.stopped) return
    const now = this.ctx.currentTime
    // (a jump — a seek, a long stall —: what's already past is let go, not crammed in at once)
    while (this.next < this.ev.length && this.ev[this.next].t < t - 0.25) this.next++
    while (this.next < this.ev.length && this.ev[this.next].t < t + 1.2) {
      const e = this.ev[this.next++]
      this.play(e, now + Math.max(0, e.t - t))
    }
  }

  /** Faded out (skipped) — or, seen through, let ring (its last chord into the world). */
  stop(fade = 0.9): void {
    if (this.stopped) return
    this.stopped = true
    const g = this.bus.gain, now = this.ctx.currentTime
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + fade)
    setTimeout(() => this.bus.disconnect(), (fade + 6) * 1000)
  }
  /** Seen through: the notes already sounding left to ring out; then let go. */
  end(): void { if (this.stopped) return; this.stopped = true; setTimeout(() => this.bus.disconnect(), 8000) }

  private play(e: Ev, at: number): void {
    const ctx = this.ctx
    const env = (g: GainNode, peak: number, a: number, d: number, r: number) => {
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + a)
      g.gain.setValueAtTime(peak, at + Math.max(a, d)); g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(a, d) + r)
    }
    const send = (n: AudioNode, wet: number) => { n.connect(this.dry); if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; n.connect(w).connect(this.wet) } }
    if (e.v === 'pad') {
      // two saws a few cents apart through a soft low-pass: a warm string pad, slow in and out
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 760 + (e.m - 50) * 12; f.Q.value = 0.6
      const g = ctx.createGain(); env(g, 0.034 * e.g, Math.min(1.6, e.d * 0.4), e.d, 1.8)
      for (const c of [-7, 7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midiHz(e.m); o.detune.value = c; o.connect(f); o.start(at); o.stop(at + e.d + 2) }
      f.connect(g); send(g, 0.9)
    } else if (e.v === 'pluck' || e.v === 'bell') {
      // a plucked string (a triangle, its brightness falling) — or a BELL: a sine and its octave, ringing longer
      const bell = e.v === 'bell'
      const g = ctx.createGain(); env(g, (bell ? 0.085 : 0.05) * e.g, 0.006, 0.01, bell ? e.d + 1.2 : 0.9)
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(bell ? 5200 : 3400, at); f.frequency.exponentialRampToValueAtTime(bell ? 1800 : 700, at + 0.6)
      const o = ctx.createOscillator(); o.type = bell ? 'sine' : 'triangle'; o.frequency.value = midiHz(e.m)
      o.connect(f); o.start(at); o.stop(at + e.d + 2.4)
      if (bell) { const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.type = 'sine'; o2.frequency.value = midiHz(e.m + 12); g2.gain.value = 0.28; o2.connect(g2).connect(f); o2.start(at); o2.stop(at + e.d + 2.4) }
      f.connect(g); send(g, bell ? 0.8 : 0.5)
    } else if (e.v === 'bass') {
      const g = ctx.createGain(); env(g, 0.11 * e.g, 0.04, e.d * 0.7, Math.max(0.15, e.d * 0.5))
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = midiHz(e.m)
      const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.type = 'triangle'; o2.frequency.value = midiHz(e.m); g2.gain.value = 0.35
      o.connect(g); o2.connect(g2).connect(g); o.start(at); o2.start(at); o.stop(at + e.d + 1); o2.stop(at + e.d + 1)
      send(g, 0.15)
    } else if (e.v === 'kick') {
      const g = ctx.createGain(); env(g, 0.2 * e.g, 0.003, 0.01, 0.32)
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.12)
      o.connect(g); o.start(at); o.stop(at + 0.4); send(g, 0.05)
    } else if (e.v === 'shaker') {
      const s = ctx.createBufferSource(); s.buffer = this.noise
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6500
      const g = ctx.createGain(); env(g, 0.028 * e.g, 0.004, 0.01, 0.07)
      s.connect(f).connect(g); s.start(at, Math.random() * 0.5); s.stop(at + 0.12); send(g, 0.2)
    } else if (e.v === 'hit') {
      // the title's HIT: a deep falling boom and a breath of noise, long in the reverb
      const g = ctx.createGain(); env(g, 0.32, 0.005, 0.02, e.d)
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(90, at); o.frequency.exponentialRampToValueAtTime(midiHz(e.m), at + 0.35)
      o.connect(g); o.start(at); o.stop(at + e.d + 0.5)
      const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, at); f.frequency.exponentialRampToValueAtTime(200, at + 1.5)
      const gn = ctx.createGain(); env(gn, 0.05, 0.005, 0.02, 1.6)
      s.connect(f).connect(gn); s.start(at); s.stop(at + 2)
      send(g, 0.6); send(gn, 1)
    } else if (e.v === 'swell') {
      // a rising BREATH of noise into the title
      const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(300, at); f.frequency.exponentialRampToValueAtTime(5000, at + e.d)
      const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.06, at + e.d * 0.95); g.gain.linearRampToValueAtTime(0, at + e.d + 0.05)
      s.connect(f).connect(g); s.start(at); s.stop(at + e.d + 0.1); send(g, 0.7)
    }
  }
}
