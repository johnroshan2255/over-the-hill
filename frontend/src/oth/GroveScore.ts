/**
 * THE WORLD TREE'S OWN MUSIC (2026-12-10 — the user, of the World Tree's place: "give a different vibe there …
 * different music and all"): under the great tree the game's music gives way to the place's own — slow, in A♭, a harp
 * and a soft choir, a flute's line by day; at night the same piece on glass bells, sparser, lower. PLAYED BY THE GAME
 * as the film's score is (IntroScore.ts): Web Audio oscillators through a reverb made here — nothing downloaded.
 *
 *   A LOOP of 16 bars at 60 bpm (64 s): Fm9 – D♭maj7 – A♭ – E♭sus, twice, each chord two bars; the second time the
 *   line climbs. Its notes are events on its own clock (the audio's): each frame `tick` schedules what falls in the
 *   next 1.2 s, and sets how loud it is — Audio.grove hands it 0 … 1 by how near the tree you are. Day or night is
 *   chosen bar by bar, so dusk under the tree changes the players, not the tune.
 */

type Voice = 'choir' | 'harp' | 'flute' | 'glass' | 'drone'
interface Ev { t: number; v: Voice; m: number; d: number; g: number; when: 0 | 1 | 2 }   // (when: 0 always, 1 by day, 2 at night)

const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12)
const BAR = 4, LOOP = 16 * BAR

const CH: Record<string, number[]> = {
  Fm9: [41, 53, 56, 60, 63, 67], Db: [37, 49, 56, 60, 65, 68], Ab: [44, 51, 56, 60, 63, 70], Eb: [39, 51, 56, 58, 63, 65],
}

/** The piece, as events (s from the loop's start). */
function score(): Ev[] {
  const ev: Ev[] = []
  const prog = ['Fm9', 'Db', 'Ab', 'Eb', 'Fm9', 'Db', 'Ab', 'Eb']
  prog.forEach((c, i) => {
    const t = i * 2 * BAR, n = CH[c]
    // the choir: the chord's upper notes, held through both bars; the drone under it
    for (const m of n.slice(2)) ev.push({ t, v: 'choir', m, d: 2 * BAR, g: 1, when: 0 })
    ev.push({ t, v: 'drone', m: n[0], d: 2 * BAR, g: 1, when: 0 })
    // the harp: up the chord in eighths and back, the first bar full, the second thinning (by day); at night one
    // slow rise a bar
    const up = [n[1], n[2], n[3], n[4], n[5], n[4] + 12, n[5], n[4], n[3], n[4], n[5], n[3] + 12]
    up.forEach((m, k) => ev.push({ t: t + k * 0.5, v: 'harp', m, d: 1.6, g: k < 8 ? 1 : 0.7, when: 1 }))
    ;[n[1], n[3], n[5], n[3] + 12].forEach((m, k) => ev.push({ t: t + k * 1.5, v: 'harp', m, d: 2.4, g: 0.8, when: 2 }))
  })
  // the line (the flute's by day, glass bells' at night — an octave up, each note let ring): (bar, beat, note, beats)
  const line: [number, number, number, number][] = [
    [0, 2, 72, 2], [1, 0, 75, 3], [1, 3, 72, 1], [2, 0, 73, 3], [2, 3, 68, 1], [3, 0, 72, 4],
    [4, 2, 68, 1], [4, 3, 70, 1], [5, 0, 72, 3], [5, 3, 75, 1], [6, 0, 70, 4], [7, 1, 67, 3],
    [8, 2, 75, 2], [9, 0, 79, 3], [9, 3, 77, 1], [10, 0, 77, 2], [10, 2, 73, 2], [11, 0, 75, 4],
    [12, 1, 80, 2], [12, 3, 79, 1], [13, 0, 75, 2], [13, 2, 72, 2], [14, 0, 70, 3], [14, 3, 72, 1], [15, 0, 70, 4],
  ]
  for (const [bar, beat, m, beats] of line) {
    ev.push({ t: bar * BAR + beat, v: 'flute', m, d: beats * 0.96, g: 1, when: 1 })
    ev.push({ t: bar * BAR + beat, v: 'glass', m: m + 12, d: beats, g: 1, when: 2 })
  }
  // a few high bells by day too, where the line rests
  for (const [bar, beat, m] of [[3, 2, 87], [7, 0, 84], [11, 2, 91], [15, 2, 87]] as [number, number, number][]) ev.push({ t: bar * BAR + beat, v: 'glass', m, d: 2, g: 0.5, when: 1 })
  return ev.sort((a, b) => a.t - b.t)
}

export class GroveScore {
  private readonly bus: GainNode
  private readonly dry: GainNode
  private readonly wet: GainNode
  private readonly ev = score()
  private readonly noise: AudioBuffer
  private next = 0
  /** the audio clock at the current loop's start */
  private t0: number
  private level = 0
  private dead = false

  constructor(private readonly ctx: AudioContext, out: AudioNode) {
    this.bus = ctx.createGain()
    this.bus.gain.value = 0
    this.bus.connect(out)
    this.dry = ctx.createGain(); this.dry.gain.value = 0.7; this.dry.connect(this.bus)
    // the REVERB: 3.2 s of decaying noise, a little different each side — a wide, still place
    const rate = ctx.sampleRate, len = Math.floor(rate * 3.2), ir = ctx.createBuffer(2, len, rate), fall = Math.pow(0.001, 1 / len)
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let e = 1; for (let i = 0; i < len; i++) { d[i] = (Math.random() * 2 - 1) * e; e *= fall } }
    const conv = ctx.createConvolver(); conv.buffer = ir
    this.wet = ctx.createGain(); this.wet.gain.value = 0.5
    this.wet.connect(conv).connect(this.bus)
    this.noise = ctx.createBuffer(1, rate, rate)
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
    this.t0 = ctx.currentTime + 0.3
  }

  /** How loud it is now (0 … 1, eased) — the harness. */
  get heard(): number { return this.level }

  /** Each frame: its level (0 … 1 — how near the tree), night or day; what falls in the next 1.2 s scheduled. */
  tick(level: number, night: boolean): void {
    if (this.dead) return
    const now = this.ctx.currentTime
    if (Math.abs(level - this.level) > 0.004 || (level === 0) !== (this.level === 0)) { this.level = level; this.bus.gain.setTargetAtTime(level * 0.95, now, 0.7) }
    let t = now - this.t0
    // (a long stall: back in step, not the missed bars at once)
    if (t > LOOP + 4) { this.t0 = now - (t % LOOP); t = now - this.t0; this.next = 0 }
    for (;;) {
      while (this.next < this.ev.length && this.ev[this.next].t < t - 0.25) this.next++
      while (this.next < this.ev.length && this.ev[this.next].t < t + 1.2) {
        const e = this.ev[this.next++]
        if (level > 0.01 && (e.when === 0 || (e.when === 2) === night)) this.play(e, Math.max(now, this.t0 + e.t), night)
      }
      // (the loop's end inside the 1.2 s ahead: round again, its first notes with it)
      if (this.next < this.ev.length || t + 1.2 < LOOP) break
      this.t0 += LOOP; t -= LOOP; this.next = 0
    }
  }

  /** Let go (left the place for good, the sound off): faded, then freed. */
  stop(fade = 2): void {
    if (this.dead) return
    this.dead = true
    const g = this.bus.gain, now = this.ctx.currentTime
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + fade)
    setTimeout(() => this.bus.disconnect(), (fade + 7) * 1000)
  }

  private play(e: Ev, at: number, night: boolean): void {
    const ctx = this.ctx
    const env = (g: GainNode, peak: number, a: number, d: number, r: number) => {
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + a)
      g.gain.setValueAtTime(peak, at + Math.max(a, d)); g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(a, d) + r)
    }
    const send = (n: AudioNode, wet: number) => { n.connect(this.dry); if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; n.connect(w).connect(this.wet) } }
    if (e.v === 'choir') {
      // voices: a triangle and a sine a few cents apart, a slow tremor on each, through a vowel's band — far off
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = night ? 620 : 840; f.Q.value = 0.55
      const g = ctx.createGain(); env(g, (night ? 0.05 : 0.042) * e.g, 2.6, e.d - 0.4, 3.2)
      for (const [type, cents] of [['triangle', -6], ['sine', 5]] as [OscillatorType, number][]) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = midiHz(e.m); o.detune.value = cents
        const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 4.3 + Math.random() * 1.2; lg.gain.value = 5; l.connect(lg).connect(o.detune)
        o.connect(f); o.start(at); l.start(at); o.stop(at + e.d + 4); l.stop(at + e.d + 4)
      }
      f.connect(g); send(g, 1)
    } else if (e.v === 'drone') {
      const g = ctx.createGain(); env(g, 0.075 * e.g, 1.8, e.d - 0.5, 2.5)
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = midiHz(e.m)
      const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.type = 'sine'; o2.frequency.value = midiHz(e.m + 12); g2.gain.value = 0.3
      o.connect(g); o2.connect(g2).connect(g); o.start(at); o2.start(at); o.stop(at + e.d + 3); o2.stop(at + e.d + 3)
      send(g, 0.2)
    } else if (e.v === 'harp') {
      // a plucked string: a triangle and its octave, bright at the pluck, soon dull
      const g = ctx.createGain(); env(g, 0.05 * e.g, 0.005, 0.01, e.d)
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(4200, at); f.frequency.exponentialRampToValueAtTime(650, at + 0.8)
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = midiHz(e.m)
      const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.type = 'sine'; o2.frequency.value = midiHz(e.m + 12); g2.gain.value = 0.22
      o.connect(f); o2.connect(g2).connect(f); o.start(at); o2.start(at); o.stop(at + e.d + 0.3); o2.stop(at + e.d + 0.3)
      f.connect(g); send(g, 0.6)
    } else if (e.v === 'flute') {
      // a flute: a sine and a quiet octave, its tremor coming in late, a breath of noise at its start
      const g = ctx.createGain(); env(g, 0.06 * e.g, 0.16, e.d, 0.5)
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = midiHz(e.m)
      const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.type = 'sine'; o2.frequency.value = midiHz(e.m + 12); g2.gain.value = 0.14
      const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.1; lg.gain.setValueAtTime(0, at); lg.gain.linearRampToValueAtTime(9, at + Math.min(1.2, e.d)); l.connect(lg); lg.connect(o.detune); lg.connect(o2.detune)
      o.connect(g); o2.connect(g2).connect(g); o.start(at); o2.start(at); l.start(at); o.stop(at + e.d + 0.7); o2.stop(at + e.d + 0.7); l.stop(at + e.d + 0.7)
      const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true
      const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = midiHz(e.m) * 2; bf.Q.value = 2
      const bg = ctx.createGain(); bg.gain.setValueAtTime(0, at); bg.gain.linearRampToValueAtTime(0.012, at + 0.05); bg.gain.exponentialRampToValueAtTime(0.002, at + 0.4); bg.gain.linearRampToValueAtTime(0, at + e.d + 0.3)
      s.connect(bf).connect(bg); s.start(at, Math.random() * 0.5); s.stop(at + e.d + 0.4)
      send(g, 0.7); send(bg, 0.5)
    } else {
      // GLASS: a sine, its octave and a bell's sharp partial, struck and left to ring
      const g = ctx.createGain(); env(g, 0.05 * e.g, 0.004, 0.01, e.d + 2.2)
      for (const [mul, lv] of [[1, 1], [2, 0.3], [2.76, 0.12]] as [number, number][]) {
        const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = midiHz(e.m) * mul; og.gain.value = lv
        o.connect(og).connect(g); o.start(at); o.stop(at + e.d + 2.6)
      }
      send(g, 0.9)
    }
  }
}
