/**
 * THE OPENING FILM'S MUSIC (2026-12-10 — the user: "also add music in the initial video"): a short score written for
 * its cuts (Intro.ts), PLAYED BY THE GAME — Web Audio oscillators through a reverb made here, nothing downloaded (the
 * first load stays as it is). D major, ~96 bpm:
 *
 *   0–8     dawn          a soft D chord fading in, a few high bells
 *   8–23    the peak      D – Bm – G – A, a plucked figure under a slow melody
 *   23–31.5 the falls     a rising breath into the TITLE (24.8 s): a low hit, the full chord, the melody high
 *   31.5–   the tree      G – D/F♯ – Em – A, quieter
 *   38.5–   the drive     a pulse — a soft kick on the beat, a shaker off it, the bass in eighths — D – G – Bm – A
 *   49.5–   home          D, held and let go into the world's own sound as play starts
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
  const pad = (t: number, c: string, d: number, g = 1) => { for (const m of CH[c]) ev.push({ t, v: 'pad', m, d, g }) }
  const arp = (t0: number, t1: number, c: string, step: number, g = 1) => {
    const n = CH[c], seq = [n[1], n[2], n[3], n[2] + 12 > 80 ? n[2] : n[2] + 12, n[3], n[2]]
    let i = 0
    for (let t = t0; t < t1 - 0.05; t += step) ev.push({ t, v: 'pluck', m: seq[i++ % seq.length], d: 1.1, g })
  }
  const mel = (list: [number, number, number][], g = 1) => { for (const [t, m, d] of list) ev.push({ t, v: 'bell', m, d, g }) }
  const Q = 0.625, E = Q / 2
  // dawn
  pad(0.4, 'D', 8.1, 0.7)
  mel([[3.4, 81, 2.4], [5.4, 78, 2.2], [7.1, 76, 1.6]], 0.55)
  // the peak and its tower
  const p2: [number, string][] = [[8, 'D'], [11.75, 'Bm'], [15.5, 'G'], [19.25, 'A']]
  for (const [t, c] of p2) { pad(t, c, 3.9); ev.push({ t, v: 'bass', m: CH[c][0], d: 3.7, g: 0.7 }); arp(t + 0.5, t + 3.75, c, Q, 0.75) }
  mel([[9.5, 78, 1.2], [11, 76, 1.2], [12.3, 74, 2.2], [15.6, 71, 1.1], [16.8, 74, 1.1], [18, 76, 1.4], [19.5, 69, 2.2], [21.5, 73, 1.4]])
  // the falls: a breath in, the title's hit, the full chord
  ev.push({ t: 22.3, v: 'swell', m: 0, d: 2.5, g: 1 })
  ev.push({ t: 24.8, v: 'hit', m: 38, d: 3, g: 1 })
  pad(23, 'D', 4.3, 1.25); pad(24.8, 'D', 2.5, 0.6)
  for (const m of [38, 50]) ev.push({ t: 24.8, v: 'bass', m, d: 2.5, g: 1 })
  pad(27.25, 'G', 2.2, 1.15); ev.push({ t: 27.25, v: 'bass', m: 43, d: 2.1, g: 0.9 })
  pad(29.4, 'A', 2.2, 1.1); ev.push({ t: 29.4, v: 'bass', m: 45, d: 2.1, g: 0.9 })
  arp(24.8, 31.5, 'D', E, 0.55)
  mel([[24.8, 81, 1.6], [26.4, 78, 0.8], [27.25, 79, 1.6], [28.85, 78, 0.6], [29.4, 76, 1.5], [30.9, 73, 0.6]], 1.1)
  // the World Tree: quieter
  const p4: [number, string][] = [[31.5, 'G'], [33.25, 'DF'], [35, 'Em'], [36.75, 'A']]
  for (const [t, c] of p4) { pad(t, c, 1.9, 0.85); arp(t, t + 1.75, c, Q, 0.55) }
  mel([[32, 74, 1.3], [33.4, 71, 1.4], [35, 67, 1.6], [36.8, 69, 1.6]], 0.8)
  // the drive: the pulse
  const p5: [number, string][] = [[38.5, 'D'], [41.25, 'G'], [44, 'Bm'], [46.75, 'A']]
  for (const [t, c] of p5) {
    pad(t, c, 2.85, 0.9)
    for (let k = 0; k * E < 2.74; k++) ev.push({ t: t + k * E, v: 'bass', m: CH[c][0], d: E * 0.9, g: 0.75 })
    arp(t, t + 2.75, c, E, 0.5)
  }
  for (let t = 38.9; t < 49.4; t += Q) { ev.push({ t, v: 'kick', m: 0, d: 0.4, g: 1 }); ev.push({ t: t + E, v: 'shaker', m: 0, d: 0.08, g: 1 }) }
  mel([[39.5, 78, 0.6], [40.1, 81, 0.6], [40.7, 83, 1.1], [42, 81, 0.6], [42.6, 78, 1.2], [44.2, 74, 0.6], [44.8, 78, 0.6], [45.4, 76, 1.4], [47, 73, 0.6], [47.6, 76, 0.6], [48.2, 81, 1.5]], 1)
  // home: D, let go
  pad(49.5, 'D', 6.5, 1)
  ev.push({ t: 49.5, v: 'bass', m: 38, d: 5, g: 0.8 })
  mel([[49.6, 86, 2.6], [50.4, 81, 2.6], [51.2, 74, 3.5]], 0.75)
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
