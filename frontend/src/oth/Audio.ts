import { platform } from '../platform'
import { asset } from '../paths'
import { onceIn } from '../later'
import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { ENGINE_WORKLET, VOICES } from './engineSynth'
import { vehicleDef } from '../gameplay/vehicle/catalogue'
import type { MapData } from './MapData'
import type { Vehicle } from './Vehicle'
import type { Bike } from './Bike'
import { urlParams } from '../devtools'

/**
 * SOUND for Over the Hill (public/oth/audio — CC0 recordings, credits in ASSET_LIST.md). Starts on the first key /
 * tap (the browsers' rule); light by design (the user: "downloading audio while playing mustn't cause issues"):
 *   BEDS (music, forest, wind in the grass, the night's crickets, streams, waterfalls): <audio> elements STREAMED —
 *     never decoded whole (a 4-minute track would be ~90 MB of samples) — each started only when it's wanted
 *     (`preload: none`), paused again after a while silent;
 *   the ENGINE: SYNTHESIZED (engineSynth.ts — an AudioWorklet, each car's own engine modelled from its cylinders,
 *     firing and exhaust) from the sim's rpm, load and throttle; it starts, stops and dips at a gear change;
 *   the TYRES (a squeal on hard ground, a gravel scrub on dirt): small buffers fetched in the background;
 *   the PLACES (2026-11-02, the user: "add the sounds"): a CAMPFIRE's crackle by every fire and the frogs and birds
 *     of a POND by day (streamed beds, like the others); CALLS from round the camera — blackbirds in the trees by
 *     day, an owl from the woods at night (now and then another answers), frogs along the nearest pond's shore from
 *     dusk — small decoded clips fetched the first time they're wanted, each at a spot in the world (quieter and
 *     duller the further, panned and re-panned as the camera turns), never more than MAX_VOICES at once; the WIND
 *     over the RIDGES (synthesized: noise through a wandering band-pass, in slow gusts) where the land is high and
 *     open.
 * Streams, falls, fires and ponds fade in as the camera nears them, panned to their side. M mutes everything.
 * The DESERT (2026-11-02): wind over the open sand (day and night), the leaves, birds and most crickets only at the
 * oasis, no owls; frogs only by the lagoon (as by any water). A SANDSTORM howls everywhere, a hiss of sand with it.
 */
import type { IntroScore } from './IntroScore'
import { GroveScore } from './GroveScore'
const BASE = asset('oth/audio/')
/** What the announcer says (public/oth/audio/voice/{m,f}_<line>.mp3). */
export const VOICE_LINES = ['3', '2', '1', 'go', 'gogogo', 'hurry_up', 'you_win', 'congratulations', 'its_a_tie', 'time_over', 'objective_achieved'] as const
export type VoiceLine = (typeof VOICE_LINES)[number]
/** (the announcer's level: its clips are normalised to −15 LUFS — a touch under, so it sits on the world, not over it) */
const ANN = 0.85
const MUSIC = ['music_etirwer.ogg', 'music_middle_of_nowhere.mp3']
/** the music's level under the world */
const MUSIC_LEVEL = 0.234
/** The calls' clips (CC0, docs/ASSETS.md): a few of each, one picked at random, its pitch varied a little. */
const CALLS = {
  bird: ['bird_1.mp3', 'bird_2.mp3', 'bird_3.mp3', 'bird_4.mp3'],
  owl: ['owl_1.mp3', 'owl_2.mp3'],
  frog: ['frog.mp3'],
} as const
type CallKind = keyof typeof CALLS
/** At most this many calls at once (on top of the beds). */
const MAX_VOICES = 5
// THE AUDIO GRAPH'S PARAMETERS, SPARINGLY (2026-11-17 — scripts/harness/hitchprof.mjs, driving a track: a third of the
// time in the long frames was Web Audio — ~12 parameters set every frame (setTargetAtTime; `.value =` on the beds and
// the pans), each a call into the audio thread that adds to the parameter's timeline). A parameter is set now only
// when its value has moved enough to hear (0.4 %; within 50 ms of the last, 10 %), its old events cleared first.
const LAST = new WeakMap<AudioParam, [number, number]>()
const moved = (p: AudioParam, v: number, t: number, small: number): boolean => {
  const l = LAST.get(p)
  if (l) {
    const dv = Math.abs(v - l[0]), ref = Math.max(Math.abs(l[0]), 0.05)
    if (dv <= small * ref || (t - l[1] < 0.05 && dv <= 0.1 * ref)) return false
  }
  LAST.set(p, [v, t])
  return true
}
/** Glide `p` to `v` (time constant tc, from t) — if it's moved enough to hear. */
function glide(p: AudioParam, v: number, t: number, tc: number): void {
  // (A VALUE THAT ISN'T A NUMBER IS LEFT OUT: an AudioParam throws on it, and the throw took the rest of the frame with
  //  it — every frame, while it lasted: 101 508 of them in one evening, 2026-12-06. The sound holds where it was)
  if (!Number.isFinite(v)) return
  if (!moved(p, v, t, 0.004)) return
  p.cancelScheduledValues(t)
  p.setTargetAtTime(v, t, tc)
}
/** Set `p` to `v` at once (a level eased by the caller, a pan) — if it's moved enough to hear. */
function setParam(p: AudioParam, v: number, t: number): void {
  if (Number.isFinite(v) && moved(p, v, t, 0.002)) p.value = v
}
/** A call playing: where it is (it's re-panned as the camera turns). */
interface Voice { kind: CallKind; x: number; z: number; pan: StereoPannerNode }

/** A streamed, looping bed: an <audio> element through a gain (and a pan), played only while it's heard. */
class Bed {
  readonly el: HTMLAudioElement
  readonly gain: GainNode
  readonly pan: StereoPannerNode
  target = 0
  /** (THE BEDS A MOMENT AFTER THE START — 2026-12-13, the download: the wind's and the forest's streams were 1 MB
   *  of the first seconds' bytes, fetched while the car and the ground still were; they fade in anyway — performance.now()
   *  before which none starts. SINCE 2026-12-22 a moment after the player's IN (later.ts), not after the sound's graph is made:
   *  that is made in the load now (`prepare`), and a slower machine had the 0.7 MB before gameplayStart — 20.4 MB, over
   *  CrazyGames' 20) */
  static after = Infinity
  private level = 0
  private playing = false
  private quiet = 0
  constructor(ctx: AudioContext, url: string, out: AudioNode) {
    this.el = new Audio()
    this.el.src = url
    this.el.loop = true
    this.el.preload = 'none'
    this.gain = ctx.createGain()
    this.gain.gain.value = 0
    this.pan = ctx.createStereoPanner()
    ctx.createMediaElementSource(this.el).connect(this.gain).connect(this.pan).connect(out)
  }
  update(dt: number): void {
    this.level += (this.target - this.level) * Math.min(1, dt * 1.2)
    setParam(this.gain.gain, this.level, this.gain.context.currentTime)
    if (this.target > 0.004 && !this.playing && performance.now() >= Bed.after) { this.playing = true; this.el.play().catch(() => { this.playing = false }) }
    // (silent a while: paused — no decoding for a sound nobody hears)
    this.quiet = this.level < 0.002 && this.target < 0.002 ? this.quiet + dt : 0
    if (this.playing && this.quiet > 6) { this.playing = false; this.el.pause() }
  }
}

export class OthAudio {
  private ctx: AudioContext | null = null
  /** the WORLD's sound — engine, tyres, wind, rain, birds, water, impacts — 0 indoors (the garage: `indoors`), ducked
   *  under the announcer */
  private master!: GainNode
  /** everything, to the speakers: the Sound setting's mute. The garage's own sounds (the chime, the ticks) and the
   *  music come straight here — heard indoors too */
  private out!: GainNode
  /** the rain's hiss, its level (eased here: the parameter set only when it's moved — setParam) */
  private rainLevel = 0
  /** A short CHIME for a find (a place, a camp: three notes, rising) — oscillators through the master
   *  gain, ~0.5 s, nothing loaded. */
  chime(): void {
    const ctx = this.ctx
    if (!ctx || this.muted) return
    const t = ctx.currentTime
    ;[659.3, 987.8, 1318.5].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t0 = t + i * 0.09
      o.type = 'triangle'
      o.frequency.value = f
      g.gain.setValueAtTime(0, t0)
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45)
      o.connect(g).connect(this.out)
      o.start(t0)
      o.stop(t0 + 0.5)
    })
  }

  /** THE ANNOUNCER (2026-12-03, the user: "in a race or when it starts we need a proper voice, 'let's go', like any
   *  game — realistic, and synced across the co-op"): a man's or a woman's voice (SETTINGS › AUDIO › Announcer —
   *  Kenney's Voiceover Pack, CC0: docs/ASSETS.md) calling an event's count — three, two, one, GO — hurry up, and how
   *  it went. Synced because what calls it is: the count's numbers come off the event's end the SERVER gave
   *  (Events.ts), GO off the server's own word that it runs — every player hears each within their ping of the others.
   *  The world dips under it (the master −5 dB for the line) as a broadcast does; it isn't ducked itself. Loaded when
   *  the sound starts (24 short clips, ~110 KB a voice), decoded once. 'off': silent. */
  announcer: 'm' | 'f' | null = 'm'
  private readonly lines = new Map<string, AudioBuffer>()
  private annBus: GainNode | null = null
  private saying: AudioBufferSourceNode | null = null
  /** (the harness: each line asked for, when — Date.now() — whether it was heard) */
  readonly said: { line: VoiceLine; at: number; played: boolean }[] = []
  /** The announcer says `line` now (cutting off the one before). */
  say(line: VoiceLine): void {
    const set = this.announcer, ctx = this.ctx
    const buf = set ? this.lines.get(`${set}_${line}`) : undefined
    const play = !!(set && ctx && buf && !this.muted && this.annBus)
    if (set) { this.said.push({ line, at: Date.now(), played: play }); if (this.said.length > 50) this.said.shift() }
    if (!play) { if (set && ctx && !buf) this.loadLines(); return }
    try { this.saying?.stop() } catch { /* done */ }
    const s = ctx!.createBufferSource()
    s.buffer = buf!
    s.connect(this.annBus!)
    const t = ctx!.currentTime
    s.start(t)
    this.saying = s
    if (this.indoorsNow) return
    const g = this.master.gain
    g.cancelScheduledValues(t)
    g.setTargetAtTime(0.9 * 0.56, t, 0.03)
    g.setTargetAtTime(0.9, t + buf!.duration, 0.25)
  }
  private linesFor: string | null = null
  /** The voice's lines fetched and decoded (once a voice). */
  private loadLines(): void {
    const ctx = this.ctx, set = this.announcer
    if (!ctx || !set || this.linesFor === set) return
    this.linesFor = set
    for (const l of VOICE_LINES) {
      const f = `${set}_${l}`
      if (this.lines.has(f)) continue
      void fetch(BASE + 'voice/' + f + '.mp3').then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => this.lines.set(f, b)).catch(() => {})
    }
  }
  /** SETTINGS › AUDIO › Announcer. */
  setAnnouncer(v: 'male' | 'female' | 'off'): void {
    this.announcer = v === 'off' ? null : v === 'female' ? 'f' : 'm'
    this.loadLines()
  }

  private noise: AudioBuffer | null = null
  /** (the crash's recorded takes — Kenney's Impact Sounds, CC0: loaded as the sound starts) */
  private readonly sfx = new Map<string, AudioBuffer>()
  private readonly lastTake = new Map<string, number>()
  private lastCrash = 0
  /** A take of `set` (crash_thud, crash_crunch, …) — never the one before — at `gain`, its pitch `rate` give or take 4 %,
   *  its level ±2 dB (the same blow twice never sounds twice the same — docs/ASSETS.md; the audio-design skill's "kill
   *  the machine-gun repeat"). False when none is loaded yet. */
  private take(set: string, n: number, gain: number, rate = 1, at = 0): boolean {
    const ctx = this.ctx!
    if (!Number.isFinite(gain + rate + at)) return true
    let i = Math.floor(Math.random() * n)
    if (n > 1 && i === this.lastTake.get(set)) i = (i + 1) % n
    const buf = this.sfx.get(`${set}_${i}.mp3`)
    if (!buf) return false
    this.lastTake.set(set, i)
    const s = ctx.createBufferSource(), g = ctx.createGain()
    s.buffer = buf
    s.playbackRate.value = rate * (0.96 + 0.08 * Math.random())
    g.gain.value = gain * 10 ** ((Math.random() * 4 - 2) / 20)
    s.connect(g).connect(this.master)
    s.start(ctx.currentTime + at)
    return true
  }
  /** A CRASH's sounds (Damage.ts): 'crash' (k: 0 … 1, how hard) — the body's thud, the panel's punch and the crunch of
   *  sheet metal, RECORDED takes (2026-11-29, the user: "fix that car damaging sound, now it's like eeee – eeee": the
   *  scream was the engine on its limiter against a LOCKED jammed wheel — Damage.ts; the crash itself was noise
   *  through a filter, thin); 'glass' a pane falling out, a lamp; 'boom' a car going up (made here: a low thump and
   *  noise). Blows close together (scraping along a wall: a blow every step) make one sound, not a rattle. */
  impact(kind: 'crash' | 'glass' | 'boom', k = 1): void {
    const ctx = this.ctx
    if (!ctx || this.muted || !Number.isFinite(k)) return
    if (kind === 'crash' || kind === 'glass') {
      const K = Math.max(0, Math.min(1, k)), now = ctx.currentTime
      if (kind === 'crash') {
        // (a blow 90 ms after the last, no harder than it was: the same crash going on)
        if (now - this.lastCrash < 0.09 && K < 0.6) return
        this.lastCrash = now
        // heavier: lower and louder; a tap: the light panel alone
        const rate = 1.06 - 0.16 * K
        let any = false
        if (K < 0.3) any = this.take('crash_light', 4, 0.25 + 0.9 * K, 1.05 - 0.1 * K)
        else {
          any = this.take('crash_thud', 3, 0.35 + 0.5 * K, rate)
          any = this.take('crash_body', 3, 0.3 + 0.45 * K, rate) || any
          any = this.take('crash_crunch', 5, 0.18 + 0.5 * K, rate, 0.012) || any
          // (a hard one: a second crunch a moment after — the metal still giving)
          if (K > 0.65) this.take('crash_crunch', 5, 0.3 * K, rate * 0.92, 0.07 + 0.04 * Math.random())
        }
        if (any) return
      } else if (this.take(K > 0.6 ? 'glass_heavy' : 'glass_light', 3, 0.25 + 0.45 * K)) return
      // (not loaded yet: the made sound below)
    }
    if (!this.noise) {
      const n = (this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)), d = n.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    const t = ctx.currentTime, K = Math.max(0.15, Math.min(1, k))
    const burst = (type: BiquadFilterType, f0: number, f1: number, gain: number, len: number, at = 0) => {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t0 = t + at
      s.buffer = this.noise
      s.loop = true
      f.type = type
      f.frequency.setValueAtTime(f0, t0)
      f.frequency.exponentialRampToValueAtTime(f1, t0 + len)
      g.gain.setValueAtTime(0, t0)
      g.gain.linearRampToValueAtTime(gain, t0 + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + len)
      s.connect(f).connect(g).connect(this.master)
      s.start(t0, Math.random() * 0.8)
      s.stop(t0 + len + 0.02)
    }
    const thump = (f0: number, f1: number, gain: number, len: number) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f0, t)
      o.frequency.exponentialRampToValueAtTime(f1, t + len)
      g.gain.setValueAtTime(gain, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + len)
      o.connect(g).connect(this.master)
      o.start(t)
      o.stop(t + len + 0.02)
    }
    if (kind === 'crash') {
      thump(95, 38, 0.5 * K, 0.22)
      burst('lowpass', 2600, 240, 0.42 * K, 0.16 + 0.22 * K)
      // (the crunch: the metal giving — a second, higher burst a moment after)
      if (K > 0.4) burst('bandpass', 1800, 700, 0.2 * K, 0.18, 0.05)
    } else if (kind === 'glass') {
      for (let i = 0; i < 5; i++) burst('highpass', 3200 + Math.random() * 2600, 5200, 0.1 + 0.08 * K, 0.07 + Math.random() * 0.12, i * 0.045 + Math.random() * 0.03)
    } else {
      thump(70, 24, 0.9, 0.9)
      burst('lowpass', 1400, 90, 0.8, 1.3)
      burst('lowpass', 500, 70, 0.4, 2.2, 0.15)
    }
  }

  /** THE EDGE'S TING (Edge.ts — docs/EDGE.md): one soft bell — a high note and its bell's overtone, a quick strike and
   *  a ~0.7 s ring; nothing loaded. Straight out, as the chime: heard in the plane's cockpit too. */
  edgeTing(): void {
    const ctx = this.ctx
    if (!ctx || this.muted) return
    const t = ctx.currentTime
    for (const [f, k, len] of [[1568, 0.11, 0.75], [1568 * 2.76, 0.035, 0.35], [784, 0.04, 0.5]] as const) {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'sine'; o.frequency.value = f
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(k, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
      o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02)
    }
  }

  /** A UI TICK (the survey panel's line done — SurveyNote): a short, soft two-note click. */
  tick(): void {
    const ctx = this.ctx
    if (!ctx || this.muted) return
    const t = ctx.currentTime
    for (const [at, f] of [[0, 1320], [0.06, 1760]] as const) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t0 = t + at
      o.type = 'triangle'; o.frequency.value = f
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.06, t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.09)
      o.connect(g).connect(this.out); o.start(t0); o.stop(t0 + 0.1)
    }
  }
  private musicGain: GainNode | null = null
  /** THE OPENING FILM's SCORE (IntroScore.ts — played here, nothing loaded), the game's own music held under it; null:
   *  no sound yet (no gesture has woken the audio — asked again next frame) or the sound off */
  score(): IntroScore | null {
    const ctx = this.ctx
    if (!ctx || this.muted || ctx.state !== 'running') return null
    // (its code fetched the first time it's asked for — the film is off for players: features.ts FILM_ON; null till
    //  then, asked again next frame)
    if (!this.scoreMod) { this.scoreLoad ??= import('./IntroScore').then((m) => { this.scoreMod = m }).catch(() => { this.scoreLoad = null }); return null }
    this.musicHold(true)
    return new this.scoreMod.IntroScore(ctx, this.out)
  }
  private scoreMod: typeof import('./IntroScore') | null = null
  private scoreLoad: Promise<void> | null = null
  private musicHeld = false
  private musicWanted = false
  private musicNext: (() => void) | null = null
  /** The game's music may begin (main.ts — once it's known whether a film plays first: PLAY's sound starts before
   *  that, and the track's 2 MB fetched under a film was the load's for nothing) */
  musicStart(): void {
    this.musicWanted = true
    if (this.musicNext && !this.musicHeld && !this.music?.src) this.musicNext()
  }
  /** The game's music held (faded out — the film's score) or back (faded in over 6 s). */
  musicHold(on: boolean): void {
    this.musicHeld = on
    // (held from the start — a new game's film — the track isn't even fetched till the hold lifts: 2 MB off the load)
    if (!on) this.musicStart()
    const g = this.musicGain, ctx = this.ctx
    if (!g || !ctx) return
    const now = ctx.currentTime
    g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.linearRampToValueAtTime(on ? 0 : MUSIC_LEVEL * (1 - this.groveK), now + (on ? 1.5 : 6))
  }
  /** THE WORLD TREE'S PLACE (main.ts: where it stands, how tall — null: none, ?grove=0 / ?grovemusic=0): within
   *  0.8 of its height of it the place's OWN MUSIC (GroveScore.ts — played here, nothing loaded), gone by 1.5; the
   *  game's music gives way to it by as much, and comes back as you leave. Not under a film's score, indoors or
   *  with the sound off. */
  groveAt: { x: number; z: number; h: number } | null = null
  private groveScore: GroveScore | null = null
  private groveK = 0
  private groveIdle = 0
  private grove(dt: number, camera: GFX.Camera): void {
    const G = this.groveAt, ctx = this.ctx!
    let k = 0
    if (G && !this.mutedNow && !this.musicHeld && !this.indoorsNow && ctx.state === 'running') {
      const d = Math.hypot(camera.position.x - G.x, camera.position.z - G.z)
      k = 1 - GFX.MathUtils.smoothstep(d, G.h * 0.8, G.h * 1.5)
    }
    if (k > 0 && !this.groveScore) this.groveScore = new GroveScore(ctx, this.out)
    const S = this.groveScore
    if (S) {
      S.tick(k, this.atmos.uniforms.uLamps.value > 0.5)
      // (well away for a while: let go — made again on the way back)
      if (k > 0) this.groveIdle = 0
      else if ((this.groveIdle += dt) > 12) { S.stop(0.2); this.groveScore = null }
    }
    if (Math.abs(k - this.groveK) > 0.004 || (k === 0) !== (this.groveK === 0)) {
      this.groveK = k
      if (this.musicGain && !this.musicHeld) this.musicGain.gain.setTargetAtTime(MUSIC_LEVEL * (1 - k), ctx.currentTime, 0.9)
    }
  }
  /** THE RADIO's click as Hank speaks (Tour.ts): a squelch of filtered noise and a soft low blip — ~0.12 s, nothing
   *  loaded. */
  radio(): void {
    const ctx = this.ctx
    if (!ctx || this.muted) return
    if (!this.noise) { const n = (this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
    const t = ctx.currentTime
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.noise; s.loop = true
    bp.type = 'bandpass'; bp.Q.value = 0.9; bp.frequency.value = 1900
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.11)
    s.connect(bp).connect(g).connect(this.out); s.start(t); s.stop(t + 0.12)
    const o = ctx.createOscillator(), og = ctx.createGain()
    o.type = 'sine'; o.frequency.setValueAtTime(880, t + 0.02); o.frequency.linearRampToValueAtTime(740, t + 0.1)
    og.gain.setValueAtTime(0, t + 0.02); og.gain.linearRampToValueAtTime(0.03, t + 0.03); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.12)
    o.connect(og).connect(this.out); o.start(t + 0.02); o.stop(t + 0.13)
  }
  /** A PENCIL'S TICK on the survey note (SurveyNote): two quick scratches, a little different each time. */
  scribble(): void {
    const ctx = this.ctx
    if (!ctx || this.muted) return
    if (!this.noise) { const n = (this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
    const t = ctx.currentTime
    for (const [at, len, f] of [[0, 0.07, 3200], [0.09, 0.16, 2600]] as const) {
      const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), t0 = t + at
      s.buffer = this.noise; s.loop = true
      bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(f * (0.9 + 0.2 * Math.random()), t0); bp.frequency.linearRampToValueAtTime(f * 1.35, t0 + len)
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.09, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t0 + len)
      s.connect(bp).connect(g).connect(this.out)
      s.start(t0, Math.random() * 0.8); s.stop(t0 + len + 0.02)
    }
  }
  /** THE WRECKER'S LIFT (Wrecker.ts): its hydraulic pump for `secs` — a low geared whine, rising as the ram takes the
   *  load, and the valve's clunk as it stops (made here: nothing fetched). `k` its level (the distance's). */
  hydraulic(secs: number, k = 1): void {
    const ctx = this.ctx
    if (!ctx || this.muted || k <= 0.01) return
    const t = ctx.currentTime, end = t + Math.max(0.3, secs)
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain()
    o.type = 'sawtooth'; o.frequency.setValueAtTime(92, t); o.frequency.linearRampToValueAtTime(118, end)
    o2.type = 'square'; o2.frequency.setValueAtTime(184.5, t); o2.frequency.linearRampToValueAtTime(237, end)
    lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 2.2
    const g2 = ctx.createGain(); g2.gain.value = 0.18
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07 * k, t + 0.12); g.gain.setValueAtTime(0.07 * k, end - 0.1); g.gain.linearRampToValueAtTime(0, end)
    o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(this.out)
    o.start(t); o2.start(t); o.stop(end + 0.05); o2.stop(end + 0.05)
    this.take('tool_clank', 4, 0.16 * k, 0.7, Math.max(0.3, secs))
  }
  /** A REPAIR KIT at work (main.ts): spanners on metal for `secs` — a clank now and again, never the same twice. */
  toolwork(secs: number): void {
    if (!this.ctx || this.muted) return
    for (let t = 0.1; t < secs - 0.2; t += 0.28 + Math.random() * 0.45) this.take('tool_clank', 4, 0.22 + 0.12 * Math.random(), 0.9 + 0.25 * Math.random(), t)
  }

  /** Off (the Sound setting, M, CrazyGames' mute): set before the first key / tap starts the sound, or any time after.
   *  (a SETTER — 2026-11-29: the Sound setting set a plain field, read only by the sounds about to start; the engine,
   *  the beds and the tyres played on. Now the master's gain goes with it) */
  get muted(): boolean { return this.mutedNow }
  set muted(m: boolean) {
    this.mutedNow = m
    if (this.ctx && this.out) {
      this.out.gain.cancelScheduledValues(this.ctx.currentTime)
      this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.08)
      this.annBus?.gain.setTargetAtTime(m ? 0 : ANN, this.ctx.currentTime, 0.03)
    }
  }
  private mutedNow = false
  /** INDOORS (2026-12-04, the user: "when you are inside the garage make sure no outside sound is heard"): the world's
   *  sound faded out (a quarter of a second) — the engine, the tyres, the wind, the rain, the birds, the water; the
   *  garage's chime and the music still heard. Out again: faded back. */
  get indoors(): boolean { return this.indoorsNow }
  set indoors(on: boolean) {
    this.indoorsNow = on
    if (this.ctx && this.master) {
      // (a duck under the announcer scheduled its way back up: cancelled, so it can't bring the world back in)
      this.master.gain.cancelScheduledValues(this.ctx.currentTime)
      this.master.gain.setTargetAtTime(on ? 0 : 0.9, this.ctx.currentTime, 0.08)
    }
  }
  private indoorsNow = false
  /** (the game loading behind the title — main.ts) no sound till PLAY: `release` */
  hold = false
  /** (the harness) 'off' till it begins, then its context's state */
  get state(): string { return this.ctx ? this.ctx.state : 'off' }
  private startNow: (() => void) | null = null
  /** PLAY pressed: the sound begins — at once if the page has been touched already (PLAY was), else at the first key. */
  release(): void {
    this.hold = false
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
    if (!this.ctx) { if (ua?.hasBeenActive ?? true) this.startNow?.() } else if (!document.hidden) void this.ctx.resume()   // (made ahead: `prepare`)
  }
  /** The sound's graph made ahead (the end of the load, PLAY pressed); before `release` its context sleeps. */
  prepare(): void {
    if (this.ctx || !(navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive) return
    this.init()
    if (this.hold) void this.ctx!.suspend()
  }
  private beds: Record<'forest' | 'wind' | 'night' | 'stream' | 'fall' | 'fire' | 'pond', Bed> | null = null
  /** Every campfire (Props.fires — the player's camp's among them, at y −1e5 while it isn't pitched). */
  fires: readonly GFX.Vector3[] = []
  private amb!: GainNode
  private readonly clips = new Map<string, AudioBuffer | null>()
  private readonly voices: Voice[] = []
  private readonly nextCall: Record<CallKind, number> = { bird: 2, owl: 9, frog: 3 }
  private owlAnswered = false
  /** The lake and the ponds (their shores: the frogs). */
  private ponds: { cx: number; cz: number; rx: number; rz: number; rot: number; level: number }[] = []
  /** The ridge wind: its gain and its howl's band-pass. */
  private windGain: GainNode | null = null
  private windHowl!: BiquadFilterNode
  private music: HTMLAudioElement | null = null
  private musicIndex = 0
  // the engine: the synth's worklet, through the distance's low-pass and gain
  private engine: AudioWorkletNode | null = null
  private engineBus!: GainNode
  private engineTone!: BiquadFilterNode
  /** the car the engine's voice is (a new car: its own voice, started) and the gear last heard (a change: a dip) */
  private voiceOf = ''
  private lastGear = ''
  /** THE ENGINE'S RECORDING (scripts/oth/engines.mjs → engine/<car>.mp3 + .json; engineSynth's RECORDING mode): the car
   *  it's for, the last two decoded (a change back is at once); `?engrec=0` the synth alone (the A/B) */
  private recFor = ''
  private readonly recs = new Map<string, { buf: AudioBuffer; tab: { hop: number; centre: number; f0?: number; ratio: number[]; ok: string; dir: string; level: number[] } }>()
  private readonly recOn = typeof location === 'undefined' || urlParams().get('engrec') !== '0'
  /** THE LOOP BANKS (engineSynth's BANK mode — scripts/oth/enginebank.mjs → engine/bank/cars.json, the car → its set,
   *  and engine/bank/<set>/bank.json + its loops): a car with a set plays it, over its recording; `?engbank=0` not */
  private bankCars: Promise<Record<string, string>> | null = null
  private readonly banks = new Map<string, Promise<{ loops: { rpm: number; on: Float32Array; off: Float32Array | null }[]; sr: number; gain: number } | null>>()
  private readonly bankOn = typeof location === 'undefined' || urlParams().get('engbank') !== '0'
  private squeal: { src: AudioBufferSourceNode; gain: GainNode } | null = null
  private gravel: { src: AudioBufferSourceNode; gain: GainNode } | null = null
  /** The bike's FREEWHEEL: a ratchet's clicks (made here, 36 a second at rate 1 — played at the rear wheel's turns a
   *  second), heard while it coasts. */
  private freewheel: { src: AudioBufferSourceNode; gain: GainNode } | null = null
  /** The bike (main.ts): while it's ridden its tyres and freewheel are heard, the parked car's engine is off. */
  bike: Bike | null = null
  /** The MOTORBIKE (main.ts): its own engine — a second voice of the synth (the single's thump) — and its tyres. */
  moto: Bike | null = null
  private motoEngine: AudioWorkletNode | null = null
  private motoTone!: BiquadFilterNode
  private motoBus!: GainNode
  private motoOn = false
  /** THE PLANE (main.ts — Plane.ts): its engine (a flat six: a third voice of the synth), the prop's drone, the wind
   *  over it (louder with the airspeed, duller inside the cabin), the stall horn. null: no plane. */
  plane: { running: boolean; rpm: number; throttle: number; pos: GFX.Vector3; airspeed: number; horn: boolean; inside: boolean; flying: boolean } | null = null
  private planeEngine: AudioWorkletNode | null = null
  private planeTone!: BiquadFilterNode
  private planeBus!: GainNode
  private planeOn = false
  private propOsc: OscillatorNode | null = null
  private propGain!: GainNode
  private airGain!: GainNode
  private airTone!: BiquadFilterNode
  private hornGain!: GainNode
  private motoGear = 0
  private parkedWas = false
  private sense = 0
  private near = { stream: 1e9, streamPan: 0, fall: 1e9, fallPan: 0, forest: 0, fire: 1e9, firePan: 0, pond: 1e9, pondPan: 0, pondIdx: -1, ridge: 0 }
  private readonly mk: [number, number, number, number] = [0, 0, 0, 0]
  private flowPts: number[] = []
  private readonly right = new GFX.Vector3()
  /** RAIN (no recording: synthesized): looped noise through a soft band-pass, its level the weather's rain. */
  private rainGain: GainNode | null = null

  constructor(private readonly map: MapData, private readonly car: Vehicle, private readonly atmos: Atmosphere) {
    this.setWorld()
    const start = () => {
      if (this.hold) return
      for (const t of ['keydown', 'pointerdown', 'touchstart']) window.removeEventListener(t, start)
      // (MADE AT THE FIRST IDLE MOMENT, not in the press — 2026-12-20, the load: PLAY is the first press, and the
      //  context and its beds were ~0.5 s of the main thread in the load's last half-second; a context made outside a
      //  press may start suspended — Safari's —: resumed by the next one)
      const go = () => {
        if (this.ctx) return
        this.init()
        const c = this.ctx as AudioContext | null
        if (c && c.state === 'suspended') {
          const wake = () => { void c.resume(); for (const t of ['keydown', 'pointerdown', 'touchstart']) window.removeEventListener(t, wake) }
          for (const t of ['keydown', 'pointerdown', 'touchstart']) window.addEventListener(t, wake)
        }
      }
      if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 300)
    }
    this.startNow = start
    for (const t of ['keydown', 'pointerdown', 'touchstart']) window.addEventListener(t, start)
    window.addEventListener('keydown', (e) => {
      // (Shift + M since 2026-12-17: M is the map's)
      if (e.code !== 'KeyM' || !e.shiftKey || e.repeat || !this.ctx || (e.target as HTMLElement | null)?.tagName === 'INPUT') return
      // (CrazyGames' mute wins: M never brings the sound back over it)
      this.muted = platform.muteAudio ? true : !this.muted
    })
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) { void this.ctx.suspend(); this.music?.pause() } else if (!this.hold) { void this.ctx.resume(); void this.music?.play().catch(() => {}) }
    })
    // iOS: a call, another app — the context left 'interrupted' or 'suspended', and only a touch may wake it
    // (CrazyGames' technical requirements: resume within a user gesture)
    const wake = () => {
      const c = this.ctx
      if (!c || document.hidden || this.hold || (c.state as string) === 'running') return
      void c.resume()
    }
    for (const t of ['touchend', 'pointerup', 'keydown']) document.addEventListener(t, wake, { passive: true })
  }

  /** The world's water (the map's — main.ts gives a live one: called again at a crossing): every point of the flowing
   *  water (the river, the streams; the camera's nearest, a few times a second), the lake and the ponds. */
  setWorld(): void {
    const W = this.map.meta.water
    this.flowPts = []
    for (const L of [W.river, ...(W.streams ?? [])]) for (let i = 0; i < L.x.length; i += 2) this.flowPts.push(L.x[i], L.z[i])
    this.ponds = [W.lake, ...(W.ponds ?? [])]
    this.near.pondIdx = -1
  }

  private init(): void {
    const ctx = (this.ctx = new AudioContext())
    this.out = ctx.createGain()
    this.out.gain.value = this.muted ? 0 : 1
    this.out.connect(ctx.destination)
    this.master = ctx.createGain()
    this.master.gain.value = this.indoorsNow ? 0 : 0.9
    this.master.connect(this.out)
    // the announcer: straight out, never under the world's duck (its own mute — the muted setter)
    this.annBus = ctx.createGain()
    this.annBus.gain.value = this.muted ? 0 : ANN
    this.annBus.connect(ctx.destination)
    // (the announcer's lines, the crashes' takes and the ambience's beds a few seconds after the sound begins — the
    //  start of play: nothing of them is wanted in its first seconds, and on a slow line they held the car's and the
    //  ground's bytes back; the engine and the tyres load at once — 2026-12-13, the download under 20 MB)
    // (counted from the player's being IN — later.ts, 1.5 s after gameplayStart — not from here: this runs in the load)
    void onceIn(3500).then(() => { Bed.after = 0; this.loadLines() })
    const amb = (this.amb = ctx.createGain())
    amb.gain.value = 1
    amb.connect(this.master)
    this.beds = {
      forest: new Bed(ctx, BASE + 'amb_forest.ogg', amb),
      wind: new Bed(ctx, BASE + 'amb_wind_grass.ogg', amb),
      night: new Bed(ctx, BASE + 'amb_night.mp3', amb),
      stream: new Bed(ctx, BASE + 'amb_stream.ogg', amb),
      fall: new Bed(ctx, BASE + 'amb_waterfall.ogg', amb),
      fire: new Bed(ctx, BASE + 'amb_fire.mp3', amb),
      pond: new Bed(ctx, BASE + 'amb_pond.mp3', amb),
    }
    // the RAIN: 2 s of noise (each sample a little toward the last: a soft hiss, not a white one) looped through a
    // band-pass — the hiss of rain on grass and the car's roof; silent (0 gain) until it rains
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0)
    let last = 0
    for (let i = 0; i < nd.length; i++) { last = last * 0.55 + (Math.random() * 2 - 1) * 0.45; nd[i] = last }
    const ns = ctx.createBufferSource()
    ns.buffer = nb
    ns.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1800
    bp.Q.value = 0.45
    this.rainGain = ctx.createGain()
    this.rainGain.gain.value = 0
    ns.connect(bp).connect(this.rainGain).connect(amb)
    ns.start()
    // the WIND over the ridges: 6 s of brown noise (a deep rush) through a band-pass that wanders with the gusts (the
    // howl) and a low-pass (the roar); silent down in the valley
    const wb = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate), wd = wb.getChannelData(0)
    let br = 0
    for (let i = 0; i < wd.length; i++) { br = (br + (Math.random() * 2 - 1) * 0.02) / 1.02; wd[i] = br * 3.5 }
    const ws = ctx.createBufferSource()
    ws.buffer = wb
    ws.loop = true
    this.windHowl = ctx.createBiquadFilter()
    this.windHowl.type = 'bandpass'
    this.windHowl.frequency.value = 450
    this.windHowl.Q.value = 1.8
    const roar = ctx.createBiquadFilter()
    roar.type = 'lowpass'
    roar.frequency.value = 240
    const howlGain = ctx.createGain()
    howlGain.gain.value = 1.6
    this.windGain = ctx.createGain()
    this.windGain.gain.value = 0
    ws.connect(this.windHowl).connect(howlGain).connect(this.windGain)
    ws.connect(roar).connect(this.windGain)
    this.windGain.connect(amb)
    ws.start()
    // the MUSIC: the two tracks one after the other, quietly under the world
    const music = (this.music = new Audio())
    music.preload = 'auto'
    const mg = (this.musicGain = ctx.createGain())
    mg.gain.value = MUSIC_LEVEL // (0.26 under the world's 0.9 before 2026-12-04 — the music no longer goes through it)
    ctx.createMediaElementSource(music).connect(mg).connect(this.out)
    const next = (this.musicNext = () => { music.src = BASE + MUSIC[this.musicIndex++ % MUSIC.length]; void music.play().catch(() => {}) })
    music.addEventListener('ended', next)
    if (this.musicHeld) mg.gain.value = 0
    if (this.musicWanted && !this.musicHeld) next()
    // the ENGINE: the synth on the audio thread (its code from a Blob: no file to fetch); the TYRES: fetched now, in
    // the background (a few hundred kB each)
    this.engineTone = ctx.createBiquadFilter()
    this.engineTone.type = 'lowpass'
    this.engineTone.frequency.value = 9000
    this.engineBus = ctx.createGain()
    this.engineBus.gain.value = 0
    this.engineTone.connect(this.engineBus).connect(this.master)
    // (no AudioWorklet off a secure origin — the game opened by its LAN address over http, 2026-12-02: the start threw
    //  and the game never loaded. Then no engine voice; every other sound as ever)
    if (ctx.audioWorklet) void ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([ENGINE_WORKLET], { type: 'application/javascript' }))).then(() => {
      this.engine = new AudioWorkletNode(ctx, 'oth-engine', { numberOfInputs: 0, outputChannelCount: [1] })
      this.engine.connect(this.engineTone)
      this.motoEngine = new AudioWorkletNode(ctx, 'oth-engine', { numberOfInputs: 0, outputChannelCount: [1] })
      this.motoEngine.connect(this.motoTone)
      this.motoEngine.port.postMessage({ voice: VOICES.moto })
      this.planeEngine = new AudioWorkletNode(ctx, 'oth-engine', { numberOfInputs: 0, outputChannelCount: [1] })
      this.planeEngine.connect(this.planeTone)
      this.planeEngine.port.postMessage({ voice: VOICES.o470 })
    })
    this.motoTone = ctx.createBiquadFilter()
    this.motoTone.type = 'lowpass'
    this.motoTone.frequency.value = 9000
    this.motoBus = ctx.createGain()
    this.motoBus.gain.value = 0
    this.motoTone.connect(this.motoBus).connect(this.master)
    // THE PLANE's: its engine's bus; the prop's drone (the blades passing — 2 a turn: a buzz at ~87 Hz flat out); the
    // wind (noise, band-passed — the airspeed's roar); the stall horn (a reed's square tone, gated)
    this.planeTone = ctx.createBiquadFilter(); this.planeTone.type = 'lowpass'; this.planeTone.frequency.value = 9000
    this.planeBus = ctx.createGain(); this.planeBus.gain.value = 0
    this.planeTone.connect(this.planeBus).connect(this.master)
    {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420
      this.propGain = ctx.createGain(); this.propGain.gain.value = 0
      o.connect(lp).connect(this.propGain).connect(this.master); o.start(); this.propOsc = o
      const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0)
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true
      this.airTone = ctx.createBiquadFilter(); this.airTone.type = 'bandpass'; this.airTone.frequency.value = 600; this.airTone.Q.value = 0.6
      this.airGain = ctx.createGain(); this.airGain.gain.value = 0
      src.connect(this.airTone).connect(this.airGain).connect(this.master); src.start()
      const h = ctx.createOscillator(); h.type = 'square'; h.frequency.value = 520
      const hl = ctx.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 1800
      this.hornGain = ctx.createGain(); this.hornGain.gain.value = 0
      h.connect(hl).connect(this.hornGain).connect(this.master); h.start()
    }
    // another car: this engine runs down (the new one gets its voice and starts once it's loaded — update)
    this.car.onCarChange = () => this.engine?.port.postMessage({ event: 'stop' })
    const load = (f: string) => fetch(BASE + f).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))
    // (THE LOOPS AS MP3 — 2026-12-13, the download: the tyres' WAVs were 557 KB, 95 KB as MP3. An MP3 starts and ends
    //  with the encoder's silence — ~25 ms that would tick at every turn of the loop: the loop runs between the first and
    //  the last sample that sounds, whatever the browser's decoder left at the ends)
    const loopOf = (buf: AudioBuffer, to: AudioNode) => {
      const src = ctx.createBufferSource(), gain = ctx.createGain()
      src.buffer = buf; src.loop = true; gain.gain.value = 0
      {
        const d = buf.getChannelData(0)
        let peak = 0
        for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]))
        const quiet = peak * 0.002
        let a = 0, b = d.length - 1
        while (a < b && Math.abs(d[a]) <= quiet) a++
        while (b > a && Math.abs(d[b]) <= quiet) b--
        if (b - a > buf.sampleRate * 0.25) { src.loopStart = a / buf.sampleRate; src.loopEnd = (b + 1) / buf.sampleRate }
      }
      src.connect(gain).connect(to)
      src.start(0, src.loopStart)
      return { src, gain }
    }
    void load('tyre_squeal.mp3').then((b) => (this.squeal = loopOf(b, this.master)))
    // the crash's takes (impact): small — 96 KB in all — and wanted the moment a car first hits something
    for (const [set, n] of [['crash_thud', 3], ['crash_body', 3], ['crash_crunch', 5], ['crash_light', 4], ['glass_heavy', 3], ['glass_light', 3], ['tool_clank', 4]] as const) {
      for (let i = 0; i < n; i++) void load(`${set}_${i}.mp3`).then((b) => this.sfx.set(`${set}_${i}.mp3`, b)).catch(() => {})
    }
    void load('tyre_gravel.mp3').then((b) => (this.gravel = loopOf(b, this.master)))
    {
      // the ratchet: 36 short bright clicks a second, each a few ms of decaying noise, a little uneven
      const sr = ctx.sampleRate, buf = ctx.createBuffer(1, sr, sr), d = buf.getChannelData(0)
      let seed = 7
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
      for (let k = 0; k < 36; k++) {
        const at = Math.floor((k / 36) * sr), amp = 0.55 + 0.45 * rnd(), n = Math.floor(sr * 0.004)
        for (let i = 0; i < n; i++) d[at + i] += (rnd() * 2 - 1) * amp * Math.exp(-i / (sr * 0.0007))
      }
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 2200
      hp.connect(this.master)
      this.freewheel = loopOf(buf, hp)
    }
  }

  /** Each frame (dt in s): the engine, the tyres and the beds follow the car, the light, the camera. */
  update(dt: number, camera: GFX.Camera): void {
    const ctx = this.ctx
    if (!ctx || !this.beds) return
    this.grove(dt, camera)
    const t = ctx.currentTime, sim = this.car.sim, D = sim?.real ?? null
    // (the two-wheeler ridden: its tyres are heard — the motorbike's engine below, the bicycle's freewheel)
    const bk = this.moto?.sim ?? this.bike?.sim ?? null
    const tw = this.moto?.sim ? this.moto : this.bike
    const ms = this.moto?.sim ?? null, M = this.motoEngine
    if (M) {
      if (!!ms !== this.motoOn) { this.motoOn = !!ms; M.port.postMessage({ event: ms ? 'start' : 'stop' }) }
      if (ms) {
        const thr = ms.pedalling ? Math.max(0, ms.controls.pedal) : 0
        M.port.postMessage({ set: [ms.rpm, thr, thr, 1700, 11800] })
        if (ms.gear !== this.motoGear) { if (this.motoGear) M.port.postMessage({ event: 'shift' }); this.motoGear = ms.gear }
        const dM = camera.position.distanceTo(this.moto!.pos), nearM = Math.min(1, Math.max(0.15, 9 / Math.max(dM, 1)))
        glide(this.motoTone.frequency, 2000 + 8000 * nearM, ctx.currentTime, 0.2)
        glide(this.motoBus.gain, 0.75 * nearM, ctx.currentTime, 0.2)
      } else glide(this.motoBus.gain, 0, ctx.currentTime, 0.6)
    }
    // THE PLANE: its engine as its sim says (started / stopped — a prop strike, the key), the prop's drone, the wind
    {
      const P = this.plane, PE = this.planeEngine
      const run = !!P && P.running
      if (PE && run !== this.planeOn) { this.planeOn = run; PE.port.postMessage({ event: run ? 'start' : 'stop' }) }
      if (P) {
        const dP = camera.position.distanceTo(P.pos), nearP = Math.min(1, Math.max(0.05, 14 / Math.max(dP, 1)))
        // (inside: the cabin's walls take the top off — the engine duller, the wind a rumble)
        const muff = P.inside ? 0.45 : 1
        if (PE && run) {
          PE.port.postMessage({ set: [P.rpm, P.throttle, P.throttle, 700, 2700] })
          glide(this.planeTone.frequency, (P.inside ? 1800 : 2500) + 6500 * nearP * muff, t, 0.2)
          glide(this.planeBus.gain, 0.85 * nearP, t, 0.2)
        } else glide(this.planeBus.gain, 0, t, 0.5)
        const bp = (2 * Math.max(0, P.rpm)) / 60
        if (this.propOsc && Number.isFinite(bp)) glide(this.propOsc.frequency, Math.max(8, bp), t, 0.1)
        glide(this.propGain.gain, Math.min(1, P.rpm / 2600) * (0.05 + 0.1 * P.throttle) * nearP, t, 0.15)
        const a = Math.min(1, P.airspeed / 75)
        glide(this.airGain.gain, (P.flying ? 1 : nearP) * a * a * (P.inside ? 0.16 : 0.32), t, 0.2)
        glide(this.airTone.frequency, (P.inside ? 280 : 500) + 900 * a, t, 0.2)
        glide(this.hornGain.gain, P.horn && P.flying ? 0.05 : 0, t, 0.05)
      }
    }
    // (the car parked — the rider on the bike: its engine runs down; back in, it starts again)
    // (… and a dead engine — Damage.ts — is silent till the car is mended)
    //  (… or out of petrol — fuel.ts: it stops; a can or a pump starts it again)
    const off = this.car.parked || !!this.car.damage?.dead || (this.car.fuelOn && this.car.dry)
    if (this.engine && off !== this.parkedWas) { this.parkedWas = off; this.engine.port.postMessage({ event: off ? 'stop' : 'start' }) }
    const speed = bk ? Math.abs(bk.speed) : sim ? Math.abs(sim.speed) : 0
    // the car from the camera: the further, the quieter
    const dCar = camera.position.distanceTo(bk && tw ? tw.pos : this.car.pos), near = Math.min(1, Math.max(0.15, 9 / Math.max(dCar, 1)))
    // ENGINE: the sim's rpm, load and throttle to the synth (each car's own revs: idle … redline)
    const E = this.engine
    if (E && sim && !this.car.parked) {
      // a new car (or the first): its voice, and the key turns once it's loaded
      if (this.voiceOf !== this.car.id && this.car.id) {
        this.voiceOf = this.car.id
        E.port.postMessage({ voice: VOICES[this.car.id] ?? VOICES[vehicleDef(this.car.id).voice ?? ''] ?? VOICES.offroader })
        E.port.postMessage({ rec: null, bank: null }) // (the last car's recording or bank never on this one: the synth till its own is in)
        E.port.postMessage({ event: 'start' })
        this.loadRec(this.car.id)
      }
      const thr = Math.max(0, sim.controls.throttle)
      let rpm: number, load: number, idle = 0, red = 0
      if (D) {
        rpm = D.rpm; load = D.load
        idle = (D.R.power.wIdle * 30) / Math.PI; red = (D.R.power.wRedline * 30) / Math.PI
      } else {
        rpm = 800 + Math.min(1, speed / 25) * 3500 + thr * 800; load = thr
      }
      E.port.postMessage({ set: [rpm, load, thr, idle, red] })
      // a gear change (a numbered gear to another): the drive dips
      const gear = this.car.gear
      if (gear !== this.lastGear && /\d$/.test(gear) && /\d$/.test(this.lastGear)) E.port.postMessage({ event: 'shift' })
      // THE LEVER (2026-12-09 — "check the gear shift sound"): a manual box's every change a clunk of its stick (a
      // long-throw truck's before 1980, a short modern one's after — engines.mjs); any box's lever moved at a stop (P /
      // R / N / D) a softer one. An automatic's own changes: the revs' drop only, as in the car.
      if (gear && this.lastGear && gear !== this.lastGear && D) {
        const box = D.R.gearbox.kind, sel = !/\d$/.test(gear) || !/\d$/.test(this.lastGear)
        if (box === 'manual' || (sel && speed < 2)) this.clunk(Number(vehicleDef(this.car.id).year) < 1980 ? 'old' : 'new', (sel ? 0.55 : 0.9) * near)
      }
      this.lastGear = gear
      // the car from the camera: the further, the quieter and the duller
      glide(this.engineTone.frequency, 1500 + 7500 * near, t, 0.2)
      glide(this.engineBus.gain, 0.8 * near, t, 0.2)
    }
    // TYRES: a squeal sliding on hard ground; on dirt and gravel a scrub when sliding, a soft roll when not
    const n = bk ? null : sim?.tyreNoise() ?? null
    // (the bike's: its tyres' slip, what the rear rolls on — the hard part of the ground (asphalt / rock / planks, w[0]) or loose; quieter, two thin tyres)
    const bs = bk?.rear.surface ?? null, bHard = bs ? bs.w[0] : 0.2
    const slide = bk ? Math.max(bk.front.slip, bk.rear.slip) : n ? n.slide : sim?.drifting ? 0.8 : 0, spin = n ? n.spin : 0
    const hard = bk ? bHard : n ? n.hard : 0.3, loose = bk ? (1 - bHard) * 0.6 : n ? n.gravel + n.soft : 0.7
    const fast = Math.min(1, speed / 20)
    // (a number that isn't one — a sim caught mid-reload, a pose not yet read — must not reach the audio graph: an
    //  AudioParam throws on it, every frame after; 2026-11-10: 2 000 of them from a phone while the cars were rebuilt)
    const squealK = Math.min(1, slide * 1.2 + spin * 0.5) * hard * 0.5 * Math.min(1, speed / 6) * near
    if (this.squeal && Number.isFinite(squealK) && Number.isFinite(fast)) {
      glide(this.squeal.gain.gain, squealK, t, 0.06)
      glide(this.squeal.src.playbackRate, 0.9 + 0.2 * fast, t, 0.1)
    }
    if (this.gravel) {
      const scrub = Math.min(1, slide * 1.2 + spin * 0.8) * loose * 0.75, roll = fast * loose * 0.16
      glide(this.gravel.gain.gain, Math.max(scrub, roll) * Math.min(1, speed / 3) * near, t, 0.08)
      glide(this.gravel.src.playbackRate, 0.55 + 0.3 * fast, t, 0.1)
    }
    // the FREEWHEEL: clicking while the bike rolls without being pedalled
    if (this.freewheel) {
      const coast = bk && !ms && !bk.crashed && !bk.pedalling && bk.rear.contact ? Math.min(1, Math.max(0, Math.abs(bk.speed) - 0.4)) : 0
      glide(this.freewheel.gain.gain, coast * 0.22 * near, t, 0.05)
      if (bk) glide(this.freewheel.src.playbackRate, Math.max(0.05, Math.abs(bk.rear.spinRate) / (2 * Math.PI)), t, 0.05)
    }
    // BEDS: what's round the camera (a few times a second)
    this.sense -= dt
    if (this.sense <= 0) { this.sense = 0.25; this.listen(camera) }
    const night = this.atmos.uniforms.uNight.value, day = 1 - night, B = this.beds
    const open = 1 - this.near.forest
    B.forest.target = day * (0.16 + 0.42 * this.near.forest)
    B.wind.target = day * (0.1 + 0.22 * open)
    B.night.target = night * 0.5 * (1 - 0.7 * this.atmos.uniforms.uRain.value)
    // (the rain's hiss)
    if (this.rainGain) { this.rainLevel += (0.5 * this.atmos.uniforms.uRain.value - this.rainLevel) * Math.min(1, dt * 1.5); setParam(this.rainGain.gain, this.rainLevel, t) }
    B.stream.target = 0.65 * smooth(70, 8, this.near.stream)
    setParam(B.stream.pan.pan, this.near.streamPan * 0.7, t)
    B.fall.target = 0.85 * smooth(110, 10, this.near.fall)
    setParam(B.fall.pan.pan, this.near.fallPan * 0.7, t)
    // a campfire: loud close by, gone past ~34 m; a pond's frogs and birds by day (at night: the frogs' own calls)
    B.fire.target = 2.4 * (2.5 / Math.max(this.near.fire, 2.5)) * smooth(34, 20, this.near.fire)
    setParam(B.fire.pan.pan, this.near.firePan * 0.6, t)
    B.pond.target = day * 0.6 * smooth(90, 12, this.near.pond) * (1 - 0.6 * this.atmos.uniforms.uRain.value)
    setParam(B.pond.pan.pan, this.near.pondPan * 0.6, t)
    for (const k of Object.keys(B) as (keyof typeof B)[]) B[k].update(dt)
    // the RIDGE WIND: high and open ground, in slow gusts, more under a heavy sky
    if (this.windGain) {
      const gust = 0.55 + 0.25 * Math.sin(t * 0.37) + 0.15 * Math.sin(t * 0.83 + 1) + 0.1 * Math.sin(t * 1.9 + 2)
      const sky = 0.6 + 0.4 * this.atmos.uniforms.uCloud.value
      glide(this.windGain.gain, 0.5 * this.near.ridge * sky * gust, t, 0.4)
      glide(this.windHowl.frequency, 330 + 300 * gust, t, 0.5)
    }
    this.calls(dt, camera.position)
  }

  /** CALLS round the camera, each kind on its own uneven clock: blackbirds in the trees by day, an owl from the woods
   *  at night (a third of the time another answers from elsewhere a few seconds later), frogs along the nearest
   *  pond's shore from dusk (frogs don't mind the rain; the birds and owls keep quiet in it). */
  private calls(dt: number, cam: GFX.Vector3): void {
    const u = this.atmos.uniforms, night = u.uNight.value, lamps = u.uLamps.value, rain = u.uRain.value, N = this.nextCall
    const f = this.near.forest
    if ((N.bird -= dt) <= 0) {
      N.bird = 2 + Math.random() * 7 * (1.3 - f) // (more often deep in the trees)
      if (lamps < 0.5 && rain < 0.3 && f > 0.15) {
        const [x, z] = this.spot(cam, 12, 55)
        if (!this.call('bird', x, this.map.height(x, z) + 4 + Math.random() * 9, z, 0.8, 14, 0.9 + Math.random() * 0.22, cam)) N.bird = 1
      }
    }
    if ((N.owl -= dt) <= 0) {
      const answer = !this.owlAnswered && Math.random() < 0.35
      N.owl = answer ? 2.5 + Math.random() * 2.5 : 14 + Math.random() * 30
      this.owlAnswered = answer
      if (night > 0.6 && rain < 0.3 && f > 0.1) {
        const [x, z] = this.spot(cam, 35, 110)
        if (!this.call('owl', x, this.map.height(x, z) + 10, z, 0.55, 30, 0.95 + Math.random() * 0.09, cam)) N.owl = 1
      }
    }
    if ((N.frog -= dt) <= 0) {
      N.frog = 4 + Math.random() * 7
      const P = this.ponds[this.near.pondIdx]
      if (P && lamps > 0.4 && this.near.pond < 90 && this.voices.filter((v) => v.kind === 'frog').length < 3) {
        // a spot on its shore, round the side nearest the camera
        const c = Math.cos(P.rot), s = Math.sin(P.rot), dx = cam.x - P.cx, dz = cam.z - P.cz
        const a = Math.atan2((-dx * s + dz * c) / P.rz, (dx * c + dz * s) / P.rx) + (Math.random() - 0.5) * 1.8
        const lx = P.rx * Math.cos(a), lz = P.rz * Math.sin(a)
        if (!this.call('frog', P.cx + lx * c - lz * s, P.level, P.cz + lx * s + lz * c, 0.9, 14, 0.86 + Math.random() * 0.28, cam)) N.frog = 1
      }
    }
  }

  /** A spot r0–r1 m from the camera, the most wooded of four tries. */
  private spot(cam: GFX.Vector3, r0: number, r1: number): [number, number] {
    let bx = cam.x, bz = cam.z, bf = -1
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2, r = r0 + Math.random() * (r1 - r0)
      const x = cam.x + Math.sin(a) * r, z = cam.z + Math.cos(a) * r, w = this.map.maskAt(x, z, this.mk)[3]
      if (w > bf) { bf = w; bx = x; bz = z }
    }
    return [bx, bz]
  }

  /** Play one of `kind`'s clips at (x, y, z): `base` loud at `ref` m, quieter (ref / (ref + d)) and duller the further.
   *  False when it couldn't yet (its clip still on its way, or too many playing): try again soon. */
  private call(kind: CallKind, x: number, y: number, z: number, base: number, ref: number, rate: number, cam: GFX.Vector3): boolean {
    const ctx = this.ctx!, files = CALLS[kind]
    for (const f of files) this.clip(f) // (all of its kind on their way)
    const buf = this.clip(files[Math.floor(Math.random() * files.length)])
    if (!buf || this.voices.length >= MAX_VOICES) return false
    const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z)
    const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner()
    src.buffer = buf
    src.playbackRate.value = rate
    lp.type = 'lowpass'
    lp.frequency.value = 2500 + 15000 / (1 + d / 25)
    g.gain.value = (base * ref) / (ref + d)
    pan.pan.value = this.side(x, z, cam) * 0.8
    src.connect(lp).connect(g).connect(pan).connect(this.amb)
    const v: Voice = { kind, x, z, pan }
    this.voices.push(v)
    src.onended = () => {
      this.voices.splice(this.voices.indexOf(v), 1)
      pan.disconnect()
    }
    src.start()
    return true
  }

  /** The car's engine recording to the worklet: fetched and decoded once (the last two kept), its table with it. */
  private loadRec(id: string): void {
    const E = this.engine, ctx = this.ctx
    if (!E || !ctx) return
    // (its gear lever's clunks fetched now: the first change has them)
    const kind = Number(vehicleDef(id).year) < 1980 ? 'old' : 'new'
    for (let k = 0; k < 6; k++) this.clip(`engine/shift_${kind}_${k}.mp3`)
    // (its LOOP BANK, if one is mapped to it — the bank over the recording: both may come, the bank wins in the worklet)
    if (this.bankOn) void this.loadBank(id, E, ctx)
    if (!this.recOn) return
    this.recFor = id
    const send = (r: { buf: AudioBuffer; tab: { hop: number; centre: number; f0?: number; ratio: number[]; ok: string; dir: string; level: number[] } }) => {
      if (this.recFor !== id || this.voiceOf !== id) return
      const data = r.buf.getChannelData(0).slice(), t = r.tab
      E.port.postMessage({ rec: { data, sr: r.buf.sampleRate, hop: t.hop, centre: t.centre, f0: t.f0 ?? 30, ratio: Float32Array.from(t.ratio), ok: Uint8Array.from(t.ok, (c) => +c), dir: Int8Array.from(t.dir, (c) => '-0+'.indexOf(c) - 1), level: Float32Array.from(t.level) } }, [data.buffer])
    }
    const had = this.recs.get(id)
    if (had) { send(had); return }
    void (async () => {
      let tab = await (await fetch(BASE + `engine/${id}.json`)).json()
      const file = tab.same ?? id
      if (tab.same) tab = await (await fetch(BASE + `engine/${file}.json`)).json()
      const buf = await ctx.decodeAudioData(await (await fetch(BASE + `engine/${file}.mp3`)).arrayBuffer())
      const r = { buf, tab }
      this.recs.set(id, r)
      while (this.recs.size > 2) this.recs.delete(this.recs.keys().next().value!)
      send(r)
    })().catch(() => {}) // (none for this car, or offline: its synth voice, as before)
  }
  /** A car's loop bank: its set looked up (engine/bank/cars.json — none: nothing), fetched and decoded once a set,
   *  each loop's samples to the worklet (copies: the decoded set is kept for the next car that shares it). */
  private async loadBank(id: string, E: AudioWorkletNode, ctx: AudioContext): Promise<void> {
    try {
      const cars = await (this.bankCars ??= fetch(BASE + 'engine/bank/cars.json').then((r) => (r.ok ? r.json() : {}) as Promise<Record<string, string>>).catch(() => ({} as Record<string, string>)))
      const set = cars[id]
      if (!set) return
      let b = this.banks.get(set)
      if (!b) {
        b = (async () => {
          const dir = BASE + `engine/bank/${set}/`
          const m = await (await fetch(dir + 'bank.json')).json() as { loops: { rpm: number; on: string; off?: string }[]; gain?: number }
          const dec = async (f?: string) => (f ? (await ctx.decodeAudioData(await (await fetch(dir + f)).arrayBuffer())).getChannelData(0) : null)
          const loops = await Promise.all(m.loops.map(async (l) => ({ rpm: l.rpm, on: (await dec(l.on))!, off: await dec(l.off) })))
          return { loops, sr: ctx.sampleRate, gain: m.gain ?? 1 }
        })().catch(() => null)
        this.banks.set(set, b)
      }
      const bank = await b
      // (still this car — a change while it loaded drops it)
      if (!bank || this.voiceOf !== id) return
      const loops = bank.loops.map((l) => ({ rpm: l.rpm, on: l.on.slice(), off: l.off ? l.off.slice() : null }))
      E.port.postMessage({ bank: { loops, sr: bank.sr, gain: bank.gain } }, loops.flatMap((l) => [l.on.buffer, ...(l.off ? [l.off.buffer] : [])]))
    } catch { /* (no bank: its recording or its synth, as before) */ }
  }
  /** The gear lever's clunk (`old` / `new`: engines.mjs SHIFTS), a take never twice running, ±3 % pitch. */
  private clunkLast = -1
  private clunk(kind: 'old' | 'new', gain: number): void {
    const ctx = this.ctx
    if (!ctx || gain <= 0.02) return
    let i = Math.floor(Math.random() * 6)
    if (i === this.clunkLast) i = (i + 1) % 6
    const buf = this.clip(`engine/shift_${kind}_${i}.mp3`)
    // (the other takes fetched with the first: the next change has one ready)
    for (let k = 0; k < 6; k++) this.clip(`engine/shift_${kind}_${k}.mp3`)
    if (!buf) return
    this.clunkLast = i
    const src = ctx.createBufferSource(), g = ctx.createGain()
    src.buffer = buf; src.playbackRate.value = 0.97 + 0.06 * Math.random()
    g.gain.value = 0.55 * gain
    src.connect(g).connect(this.master)
    src.start()
  }

  /** A clip, decoded — or null while it's being fetched (asked for the first time: fetched now). */
  private clip(file: string): AudioBuffer | null {
    const c = this.clips.get(file)
    if (c !== undefined) return c
    this.clips.set(file, null)
    void fetch(BASE + file).then((r) => r.arrayBuffer()).then((b) => this.ctx!.decodeAudioData(b)).then((buf) => this.clips.set(file, buf)).catch(() => {})
    return null
  }

  /** −1 (left) … 1 (right): where (x, z) is from the camera (its right: listen). */
  private side(x: number, z: number, p: GFX.Vector3): number {
    const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz) || 1
    return (dx * this.right.x + dz * this.right.z) / l
  }

  /** For the harness / a debug view: the context, what's loaded, every layer's level. */
  debug(): object {
    const r = (v: number) => +v.toFixed(3)
    return {
      state: this.ctx?.state ?? 'not started', muted: this.muted, indoors: this.indoorsNow, world: this.master ? r(this.master.gain.value) : null,
      engine: this.engine ? { voice: this.voiceOf, rec: this.recs.has(this.voiceOf) ? this.voiceOf : '', gear: this.lastGear, dB: this.engineLevel() } : null,
      engineBus: this.engineBus ? r(this.engineBus.gain.value) : 0, tone: this.engineTone ? Math.round(this.engineTone.frequency.value) : 0,
      squeal: this.squeal ? r(this.squeal.gain.gain.value) : null, gravel: this.gravel ? r(this.gravel.gain.gain.value) : null,
      beds: this.beds ? Object.fromEntries(Object.entries(this.beds).map(([k, b]) => [k, { target: r(b.target), level: r(b.gain.gain.value), playing: !b.el.paused }])) : null,
      grove: { k: r(this.groveK), heard: this.groveScore ? r(this.groveScore.heard) : null, music: this.musicGain ? r(this.musicGain.gain.value) : null },
      music: this.music ? { src: this.music.src.split('/').pop(), playing: !this.music.paused, t: r(this.music.currentTime) } : null,
      near: { stream: Math.round(this.near.stream), fall: Math.round(this.near.fall), forest: r(this.near.forest), fire: Math.round(this.near.fire), pond: Math.round(this.near.pond), ridge: r(this.near.ridge) },
      voices: this.voices.map((v) => v.kind), clips: [...this.clips].filter(([, b]) => b).map(([f]) => f),
      wind: this.windGain ? r(this.windGain.gain.value) : null, sfx: this.sfx.size,
      announcer: { voice: this.announcer, lines: this.lines.size, said: this.said.slice(-12) },
    }
  }

  /** The engine's output level now (dBFS; a meter tapped on the first call — the harness only). */
  private probe: AnalyserNode | null = null
  private engineLevel(): number {
    if (!this.ctx || !this.engineTone) return -999
    if (!this.probe) { this.probe = this.ctx.createAnalyser(); this.probe.fftSize = 2048; this.engineTone.connect(this.probe) }
    const x = new Float32Array(this.probe.fftSize)
    this.probe.getFloatTimeDomainData(x)
    let e = 0
    for (const v of x) e += v * v
    return +(10 * Math.log10(e / x.length + 1e-12)).toFixed(1)
  }

  /** The nearest flowing water and waterfall (distance, side), the forest round the camera. */
  private listen(camera: GFX.Camera): void {
    const p = camera.position, P = this.flowPts
    this.right.setFromMatrixColumn(camera.matrixWorld, 0)
    let best = 1e9, bx = 0, bz = 0
    for (let i = 0; i < P.length; i += 2) {
      const d = (P[i] - p.x) ** 2 + (P[i + 1] - p.z) ** 2
      if (d < best) { best = d; bx = P[i]; bz = P[i + 1] }
    }
    const side = (x: number, z: number) => this.side(x, z, p)
    this.near.stream = Math.sqrt(best)
    this.near.streamPan = side(bx, bz)
    best = 1e9
    for (const f of this.map.meta.water.falls ?? []) {
      const d = Math.hypot(f.x - p.x, f.z - p.z) - 0.3 * (f.y - f.by) // (a tall fall is heard further)
      if (d < best) { best = d; bx = f.x; bz = f.z }
    }
    this.near.fall = best
    this.near.fallPan = best < 1e8 ? side(bx, bz) : 0
    let f = 0
    for (const [dx, dz] of [[0, 0], [35, 0], [-35, 0], [0, 35], [0, -35]]) f += this.map.maskAt(p.x + dx, p.z + dz, this.mk)[3]
    this.near.forest = Math.min(1, f / 5 / 0.6)
    // the nearest campfire (a struck camp's is far below)
    best = 1e9
    for (const F of this.fires) {
      if (F.y < -1e4) continue
      const d = Math.hypot(F.x - p.x, F.y - p.y, F.z - p.z)
      if (d < best) { best = d; bx = F.x; bz = F.z }
    }
    this.near.fire = best
    this.near.firePan = best < 1e8 ? side(bx, bz) : 0
    // the nearest shore of the lake or a pond (along the line to its centre: near enough)
    best = 1e9
    this.ponds.forEach((P, i) => {
      const c = Math.cos(P.rot), s = Math.sin(P.rot), dx = p.x - P.cx, dz = p.z - P.cz
      const r = Math.hypot(dx, dz), q = Math.hypot((dx * c + dz * s) / P.rx, (-dx * s + dz * c) / P.rz)
      const d = q > 1e-4 ? Math.abs(r - r / q) : Math.min(P.rx, P.rz)
      if (d < best) { best = d; this.near.pondIdx = i; bx = P.cx; bz = P.cz }
    })
    this.near.pond = best
    this.near.pondPan = side(bx, bz) * Math.min(1, best / 30)
    // the RIDGES: how far the ground here stands over the ground round it (140 m), how high, how high the camera is
    const g0 = this.map.height(p.x, p.z)
    let ring = 0
    for (let i = 0; i < 8; i++) ring += this.map.height(p.x + Math.sin(i * 0.785) * 140, p.z + Math.cos(i * 0.785) * 140)
    const crest = smooth(4, 45, g0 - ring / 8), high = smooth(120, 420, g0), up = smooth(4, 60, p.y - g0)
    this.near.ridge = Math.min(1, 0.75 * crest + 0.35 * high + 0.3 * up)
    // the calls playing: re-panned as the camera turns
    for (const v of this.voices) setParam(v.pan.pan, this.side(v.x, v.z, p) * 0.8, v.pan.context.currentTime)
  }
}

/** 1 at b (and nearer) … 0 at a (and further), smooth. */
function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
