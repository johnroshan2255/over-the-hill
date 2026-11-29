import * as GFX from './gfx'

/**
 * SUN, SKY AND AIR — one set of uniforms shared by every material of the world (same objects, so one write per frame
 * reaches all of them) and one GLSL chunk (`ATMOS_GLSL`) with the sky colour, the aerial perspective and the surface
 * light, so the ground, the grass, the sky and the haze between them always agree.
 *
 * The look: warm cinematic light — a golden sun low over the ridges, a pale cream-blue sky, peach haze toward the sun
 * and a cooler lavender one away from it, distant ranges dissolving into it layer by layer.
 */
const C = (r: number, g: number, b: number) => new GFX.Color(r, g, b)

/** Keyframes by sun height (sin of the elevation): colours are linear, intensities scene-referred. Below the horizon
 *  the sky goes through dusk (−0.08 … −0.18) to NIGHT (deep blue, the moon lights the land). */
const KEYS = [
  { s: -0.38, sun: C(0.9, 0.38, 0.24), sunI: 0.0, zen: C(0.006, 0.011, 0.03), hor: C(0.02, 0.032, 0.07), glow: C(0.02, 0.025, 0.05), amb: 0.16 },
  { s: -0.18, sun: C(0.9, 0.38, 0.24), sunI: 0.0, zen: C(0.07, 0.06, 0.15), hor: C(0.34, 0.16, 0.24), glow: C(0.4, 0.12, 0.12), amb: 0.45 },
  { s: -0.08, sun: C(0.9, 0.38, 0.24), sunI: 0.0, zen: C(0.3, 0.24, 0.42), hor: C(1.05, 0.46, 0.5), glow: C(1.1, 0.35, 0.3), amb: 1.05 },
  // (golden hour → sunset, after the user's OTH sunset: a pink-violet sky, a red-orange sun, thick pink haze, the land
  //  still lit warm — never black)
  { s: 0.05, sun: C(1.0, 0.46, 0.28), sunI: 2.2, zen: C(0.42, 0.36, 0.58), hor: C(1.3, 0.62, 0.58), glow: C(1.6, 0.55, 0.35), amb: 1.35 },
  { s: 0.22, sun: C(1.0, 0.66, 0.42), sunI: 2.6, zen: C(0.38, 0.5, 0.78), hor: C(1.12, 0.8, 0.74), glow: C(1.2, 0.66, 0.42), amb: 0.92 },
  { s: 0.5, sun: C(1.0, 0.86, 0.7), sunI: 2.25, zen: C(0.4, 0.62, 0.88), hor: C(0.98, 0.88, 0.88), glow: C(0.95, 0.78, 0.6), amb: 0.8 },
  { s: 1.0, sun: C(1.0, 0.95, 0.88), sunI: 2.3, zen: C(0.32, 0.52, 0.86), hor: C(0.82, 0.88, 0.95), glow: C(0.8, 0.78, 0.7), amb: 0.82 },
]
const MOON = C(0.55, 0.68, 1.0)
/** A colour scaled up (its tint kept) to at least luminance min. */
function floorLum(c: GFX.Color, min: number): void {
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  if (l < min) c.multiplyScalar(min / Math.max(l, 1e-4))
}
/** A colour pulled toward its own grey (its luminance kept): k of its tint left. */
function keepTint(c: GFX.Color, k: number): GFX.Color {
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  return c.setRGB(l + (c.r - l) * k, l + (c.g - l) * k, l + (c.b - l) * k)
}

/**
 * DAY AND NIGHT (the user: "sun, bloom and day-night like OTH"): the clock runs — a day takes `dayMinutes` real
 * minutes, the night passes 3× faster — the sun rises in the east, crosses the south 62° high, sets in the west (a
 * golden hour, a pink dusk), then night: the light switches to the MOON (opposite the sun, pale blue, dim), stars
 * come out (Sky.ts), the cars' headlights come on (`uHead*` / `uTail`, painted on every material by `headlight()`).
 */
export class Atmosphere {
  /** The sun's height now (the sine of its elevation; under 0: set) — the look's dusk: the cars' lamps come on low. */
  sunY = 1
  readonly uniforms = {
    uCamPos: { value: new GFX.Vector3() },
    /** The detail's eye (LodEye.ts): the camera — or, in the scope, a point out along the sight line: what the ground
     *  and the grass measure their detail from. */
    uLodPos: { value: new GFX.Vector3() },
    /** A LENS (the scope): the haze's depth × this — 1 out of it; k^−0.7 for a lens k× the game's own: what the glass
     *  is on stands clearer, as it would nearer to (not as clear as from there: it IS still that far through the air). */
    uLens: { value: 1 },
    /** The light's direction: the sun by day, the moon by night. */
    uSunDir: { value: new GFX.Vector3(0, 1, 0) },
    uSunColor: { value: new GFX.Color() },
    uSkyZenith: { value: new GFX.Color() },
    uSkyHorizon: { value: new GFX.Color() },
    uSunGlow: { value: new GFX.Color() },
    /** The sun's own colour (vivid: its disc in the sky, its glint on the water) — uSunColor is its LIGHT on the land. */
    uSunDisc: { value: new GFX.Color() },
    uAmbSky: { value: new GFX.Color() },
    uAmbGround: { value: new GFX.Color() },
    /** The HAZE: clear air to x m, then AERIAL PERSPECTIVE over a length of y m (the tier's fogNear / haze, shorter
     *  in the rain — main.ts, update) — and its colour (the sky's horizon leaning to its zenith: a blue-grey). */
    uFogRange: { value: new GFX.Vector2(130, 2600) },
    uFogColor: { value: new GFX.Color() },
    /** THE LOOK'S HAZE (2026-11-13, `LOOK`): an exponential HEIGHT FOG — density (1/m) at the floor, the thin air's
     *  share everywhere, its height scale (m), the floor (m: the low ground round the camera, main.ts `mistFloor`);
     *  x = 0: the old aerial perspective (uFogRange.y). */
    uHaze: { value: new GFX.Vector4(0, 0.3, 120, 0) },
    /** THE LOOK'S GROUND MIST (round 6 — the user's frames: a glowing bank lying in the low ground 40–150 m off, the
     *  trees' feet in it, their tops clear): a second, shallow layer of the height fog — its density at the floor
     *  (1/m; 0 off) and its height scale (m). Thick at dawn and dusk and in the rain, a trace at noon. */
    uHazeLow: { value: new GFX.Vector3(0, 12, 0) },
    /** …the colour of that air lit by a low sun (golden; the cool far haze uFogColor at night). */
    uHazeSun: { value: new GFX.Color() },
    uTime: { value: 0 },
    /** THE CAVES' DARK (2026-11-06, Sites.ts — the drive-through tunnel, the grotto): per cave a segment (x0, z0, x1, z1)
     *  and (radius, the roof's height, closed at its far end 0 / 1, 0); radius 0 = none. caveK() in ATMOS_GLSL. */
    //  (three single vec4 pairs, not arrays: the renderer's layer sets no uniform arrays)
    uCaveA0: { value: new GFX.Vector4() }, uCaveB0: { value: new GFX.Vector4() },
    uCaveA1: { value: new GFX.Vector4() }, uCaveB1: { value: new GFX.Vector4() },
    uCaveA2: { value: new GFX.Vector4() }, uCaveB2: { value: new GFX.Vector4() },
    uNoise: { value: null as GFX.Texture | null },
    /** 0 day … 1 full night (stars, the moon's disc, headlights). */
    uNight: { value: 0 },
    /** The rock's extra sky fill (rockFill), × this (the look's: a fifth off). */
    uRockFill: { value: 1 },
    /** How much of the wrapped light's wrap is cut (shade): 0 as painted; the valley by day a share (VALLEY_LIGHT). */
    uWrapCut: { value: 0 },
    /** Headlights (Vehicle.lights): the left lamp (xyz) and on (w), the right lamp, the car's forward and up axes;
     *  the tail lamps' middle (xyz) and the brake light (w, 0 … 1). */
    uHeadL: { value: new GFX.Vector4() },
    uHeadR: { value: new GFX.Vector3() },
    uHeadDir: { value: new GFX.Vector3(0, 0, -1) },
    uHeadUp: { value: new GFX.Vector3(0, 1, 0) },
    uTail: { value: new GFX.Vector4() },
    /** A CAMPFIRE near the camera (Props.ts): its centre (xyz) and how bright it is now (w, flickering; 0 = none). */
    /** LAMPS ON 0 … 1: lanterns, lit windows, embers, fireflies — off by day, on from dusk (the sun under ~8°) to dawn. */
    uLamps: { value: 0 },
    uFire: { value: new GFX.Vector4() },
    /** WEATHER (`weather`, below): cloud cover 0 … 1, rain 0 … 1, how wet the land is 0 … 1, the wind (m/s, xz). */
    uCloud: { value: 0.25 },
    uRain: { value: 0 },
    uWet: { value: 0 },
    uWind: { value: new GFX.Vector2(2.2, 0.9) },
    /** 1 without the post pass (Glow.ts): the sky paints the bloom's halo round the sun, the haze glows toward it. */
    uGlow: { value: 0 },
    /** THE CLOUD ON THE PASS (PassMist.ts): 0 clear … 1 inside the cloud (~10 m to see) — a fog round the camera on top
     *  of the haze, the sky gone to it; its colour the horizon's brightness as a grey-white (dark at night). */
    uMist: { value: 0 },
    uMistColor: { value: new GFX.Color() },
    /** THE FOG OVER THE LOCKED REGIONS (2026-11-29 — docs/PLAN_explore.md; main.ts sets these each frame): the five
     *  towers (A: 0, 1 — B: 2, 3 — C: 4 and the locked ones' bits, w on), and the region opening now (x its index, y the
     *  ring's reach (m), z how far the opening has got 0 … 1, w on). */
    uRFogA: { value: new GFX.Vector4() },
    uRFogB: { value: new GFX.Vector4() },
    uRFogC: { value: new GFX.Vector4() },
    uRFogOpen: { value: new GFX.Vector4() },
  }
  /** WEATHER (2026-10-27, OTH has it): spells of CLEAR, CLOUDY and RAIN a few real minutes each, easing into one another
   *  (the clouds over a minute, the rain over ~25 s once the sky is heavy); the land gets wet in the rain over ~40 s and
   *  dries over ~3 min. `?weather=clear|cloudy|rain` pins it, K / Shift+G step through them. */
  weather: 'auto' | 'clear' | 'cloudy' | 'rain' = 'auto'
  private spell: 'clear' | 'cloudy' | 'rain' = 'clear'
  private spellLeft = 240
  private wseed = (Date.now() & 0xffff) | 1
  /** (rain asked for by hand — K: it rains its shower's length, then the spells take the sky back; Infinity: pinned,
   *  `?weather=rain` — the harnesses') */
  private rainLeft = Infinity
  /** The haze's length (m) in clear air (main.ts sets it from the tier). */
  hazeLen = 2600
  /** The low ground round the camera (m) — the height fog's floor (main.ts, from the map, eased). */
  mistFloor = 0
  /** The ground mist's own floor (m): the low ground CLOSE by (within ~180 m) — the bank lies where you are, on a
   *  hillside too, thick down the slope and clear up it (main.ts, eased). */
  mistFloorLow = 0
  /** Hours (6 sunrise … 12 noon … 18 sunset … 24 / 0 midnight). */
  hour = 15.5
  /** Real minutes for one daytime (06–18); the night runs 3× faster. 0 = the clock stands still. */
  dayMinutes = 24

  constructor(noise: GFX.Texture) {
    this.uniforms.uNoise.value = noise
  }

  /** CO-OP (2026-11-25): the hour and the weather are the world's — the server runs this same clock and weather
   *  (backend/src/sky.rs) and tells them (`follow`); this copy runs on between its word, smooth, but rolls no spell of
   *  its own (the server's comes), and a small difference in the hour is eased out over ~2 s, not jumped. */
  followed = false
  private hourFix = 0

  /** THE HOUR SET BY HAND (2026-11-27, the user: "when I change it, it changes so suddenly — and set to morning it
   *  shows noon first, then morning; make the day-night change work like Genshin Impact's"). The hour was put where it
   *  was asked in one frame — the sky, the light, the stars, the lamps all at once, and the land's shadows, baked off
   *  the main thread, a moment later: the old hour's shadows under the new hour's light until they came. Now the clock
   *  RUNS there: `sweepTo` — the day goes by in a few seconds (1.4 s and a sixth of a second an hour, eased in and out;
   *  4.5 s at the most): the sun over and down, the dusk, the stars, the dawn — always ONWARD, as time goes (to an
   *  earlier hour: through the night), but for a step of an hour or two back (`near`: the short way). The shadows are
   *  baked along with it as it goes (TerrainShadow keeps to the sun) and the clock goes on from there. */
  private sweep: { from: number; span: number; t: number; dur: number } | null = null
  /** The LIGHT's direction at an hour — the sun's, by night the moon's (what `update` puts in uSunDir at it: the
   *  same sums). The land's shadows are baked for the hour a run ENDS on (TerrainShadow.update). */
  lightAt(hour: number, out: GFX.Vector3): GFX.Vector3 {
    const az = ((hour - 6) / 12) * Math.PI, el = Math.sin(az) * GFX.MathUtils.degToRad(62)
    out.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize()
    if (!(out.y > -0.05)) { out.negate(); if (out.y < 0.15) out.y = 0.15; out.normalize() }
    return out
  }
  /** The clock is running to an hour set by hand. */
  get sweeping(): boolean { return this.sweep !== null }
  /** The hour it is running to (the one it is at, when it is not). */
  get hourAsked(): number { const s = this.sweep; return s ? (((s.from + s.span) % 24) + 24) % 24 : this.hour }
  /** How far through the run (0 … 1; 1: not running). */
  get sweepK(): number { const s = this.sweep; return s ? Math.min(1, s.t / s.dur) : 1 }
  sweepTo(hour: number, way: 'on' | 'near' = 'on'): void {
    const h = ((hour % 24) + 24) % 24
    let span = (h - this.hour + 24) % 24
    if (way === 'near' && span > 12) span -= 24
    if (Math.abs(span) < 0.02 || Math.abs(span - 24) < 0.02) { this.sweep = null; this.hour = h; return }
    this.sweep = { from: this.hour, span, t: 0, dur: Math.min(4.5, 1.4 + 0.16 * Math.abs(span)) }
    this.hourFix = 0
  }

  /** Advance the clock and the weather by dt real seconds. */
  tick(dt: number): void {
    this.tickWeather(dt)
    const sw = this.sweep
    if (sw) {
      // (eased in and out — smootherstep: the day gathers speed, goes by, slows into its hour)
      sw.t += dt
      const x = Math.min(1, sw.t / sw.dur), k = x * x * x * (x * (x * 6 - 15) + 10)
      this.hour = (((sw.from + sw.span * k) % 24) + 24) % 24
      if (x >= 1) this.sweep = null
      return
    }
    if (this.hourFix !== 0) {
      const k = Math.abs(this.hourFix) < 1e-5 ? this.hourFix : this.hourFix * Math.min(1, dt * 1.5)
      this.hour = (this.hour + k + 24) % 24
      this.hourFix -= k
    }
    if (this.dayMinutes <= 0) return
    const night = this.hour < 6 || this.hour > 18.6
    this.hour = (this.hour + (dt * 12 * (night ? 3 : 1)) / (this.dayMinutes * 60)) % 24
  }

  /** The world's sky as the server tells it (co-op): the spell and its clock, the cloud / rain / wet as they are there
   *  (set: they ease the same way here, so they differ only by a frame's time), the hour eased to it — jumped when far
   *  off (joining, a rest: behind the fade) or `snap`. */
  follow(s: { hour: number; weather: 'auto' | 'clear' | 'cloudy' | 'rain'; spell: 'auto' | 'clear' | 'cloudy' | 'rain'; left: number; cloud: number; rain: number; wet: number }, snap = false): void {
    const first = !this.followed
    this.followed = true
    this.dayMinutes = 24 // (the server's: sky.rs DAY_MINUTES)
    this.weather = s.weather
    this.spell = s.spell === 'auto' ? 'clear' : s.spell
    this.spellLeft = s.left
    const u = this.uniforms
    u.uCloud.value = s.cloud
    u.uRain.value = s.rain
    u.uWet.value = s.wet
    const d = ((s.hour - this.hour + 36) % 24) - 12
    const sw = this.sweep
    if (first || snap) { this.hour = s.hour; this.hourFix = 0; this.sweep = null }
    else if (sw) {
      // (running to an hour — ours, told to the server, or another player's: the server's word is where it ends; a
      //  little off — its clock has gone on meanwhile —, the run's end is moved; another hour altogether: run there)
      const e = ((s.hour - (sw.from + sw.span) + 36 + 2400) % 24) - 12
      if (Math.abs(e) < 0.5) sw.span += e
      else this.sweepTo(s.hour)
    }
    // (far off: someone has set the hour — the day runs there for everyone, onward; an hour or two: the short way)
    else if (Math.abs(d) > 0.25) this.sweepTo(s.hour, Math.abs(d) < 2 ? 'near' : 'on')
    else this.hourFix = d
  }

  private tickWeather(dt: number, clock = true): void {
    const u = this.uniforms
    let kind = this.weather === 'auto' ? this.spell : this.weather
    // (`clock` false: settling — the spell's clock stands, or settling ran it 400 s on and a wait at camp could roll
    //  rain at once; followed: the server rolls the spells)
    // SHOWERS, NOT DAYS OF RAIN (2026-11-29, the user: "when rain starts it won't stop — it must not pass 3–5 min;
    //  sometimes it may stop after 1 min, at most 3"): a rain spell is 90–210 s — ~30 s of it the sky closing in, so
    //  1–3 min of rain, then it eases off over ~25 s — and never two in a row (the next: cloudy). A clear or cloudy
    //  spell stays 3–7 min. backend/src/sky.rs rolls the same (co-op).
    if (this.weather === 'auto' && clock && !this.followed && (this.spellLeft -= dt) <= 0) {
      this.wseed = (Math.imul(this.wseed, 1103515245) + 12345) >>> 0
      const r = (this.wseed >>> 8) / 16777216
      let next: 'clear' | 'cloudy' | 'rain' = r < 0.45 ? 'clear' : r < 0.75 ? 'cloudy' : 'rain'
      if (next === 'rain' && this.spell === 'rain') next = 'cloudy'
      this.spell = kind = next
      this.spellLeft = next === 'rain' ? 90 + ((this.wseed >>> 4) % 120) : 180 + ((this.wseed >>> 4) % 240)
    }
    // (rain by hand, its shower over: back to the spells — a cloudy one, clearing)
    if (this.weather === 'rain' && clock && !this.followed && (this.rainLeft -= dt) <= 0) {
      this.weather = 'auto'
      this.spell = kind = 'cloudy'
      this.spellLeft = 180
      this.rainLeft = Infinity
    }
    const cloudT = kind === 'rain' ? 0.95 : kind === 'cloudy' ? 0.62 : 0.22
    const rainT = kind === 'rain' && u.uCloud.value > 0.75 ? 1 : 0
    const ease = (v: number, t: number, rate: number) => (v < t ? Math.min(t, v + dt * rate) : Math.max(t, v - dt * rate))
    u.uCloud.value = ease(u.uCloud.value, cloudT, 1 / 60)
    u.uRain.value = ease(u.uRain.value, rainT, 1 / 25)
    u.uWet.value = ease(u.uWet.value, u.uRain.value > 0.3 ? 1 : 0, u.uRain.value > 0.3 ? 1 / 40 : 1 / 180)
  }

  /** Wait out the weather (a rest at a camp): a clear spell from now, settled at once. */
  clearSky(): void {
    this.spell = 'clear'
    this.spellLeft = 240
    if (this.weather !== 'auto') this.weather = 'clear'
    this.settleWeather()
  }

  /** Snap the weather to its target (the shot harness, a forced change). */
  settleWeather(): void {
    for (let i = 0; i < 400; i++) this.tickWeather(1, false)
  }

  /** K: clear → cloudy → rain → auto. */
  stepWeather(): string {
    const order = ['auto', 'clear', 'cloudy', 'rain'] as const
    const i = order.indexOf(this.weather as (typeof order)[number])
    this.weather = order[(i + 1) % order.length]
    // (rain asked for: a shower — 90–210 s, as a rain spell — not for ever)
    this.rainLeft = this.weather === 'rain' ? 90 + Math.random() * 120 : Infinity
    return this.weather
  }

  /** "HH:MM". */
  get clock(): string {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60)
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  }


  update(cam: GFX.Vector3, t: number): void {
    const u = this.uniforms
    u.uCamPos.value.copy(cam)
    u.uTime.value = t
    // the sun's path: east at 6, south (+z) at noon, west at 18, under the ground at night; 62° at its highest
    const az = ((this.hour - 6) / 12) * Math.PI
    const el = Math.sin(az) * GFX.MathUtils.degToRad(62)
    const sun = new GFX.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize()
    const s = sun.y
    let i = 0
    while (i < KEYS.length - 2 && s > KEYS[i + 1].s) i++
    const a = KEYS[i], b = KEYS[i + 1]
    const f = GFX.MathUtils.clamp((s - a.s) / (b.s - a.s), 0, 1)
    // (under a heavy sky the sun dims and the sky goes a soft grey, its brightness kept)
    const overcast = GFX.MathUtils.smoothstep(u.uCloud.value, 0.45, 1.0)
    const sunI = (a.sunI + (b.sunI - a.sunI) * f) * (1 - 0.72 * overcast)
    u.uSkyZenith.value.copy(a.zen).lerp(b.zen, f)
    u.uSkyHorizon.value.copy(a.hor).lerp(b.hor, f)
    u.uSunGlow.value.copy(a.glow).lerp(b.glow, f).multiplyScalar(1 - 0.8 * overcast)
    for (const c of [u.uSkyZenith.value, u.uSkyHorizon.value]) {
      const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
      c.lerp(new GFX.Color(l * 0.95, l, l * 1.04), 0.75 * overcast)
    }
    // (2026-11-06, the user: "the valley feels empty": its middle distance went pale — the valley's air a third longer
    //  and clear for its first 260 m, not 130; VALLEY_LIGHT below. ?light=0: as before)
    const vk = VALLEY_LIGHT
    u.uFogRange.value.y = this.hazeLen * (1 + 0.3 * vk) * (1 - 0.45 * u.uRain.value)
    // (…and the first 400 m clear: near and middle ground keep their colour, only the far layers melt into the haze)
    u.uFogRange.value.x = 130 + 130 * vk
    // THE VALLEY'S FOG (2026-11-08, the user: "we lack fog — put a simple fog, like a filter, no volumetric"): the air
    // clear only ~35 m round you, then a soft distance fog — ~20 % at 300 m, half at 1 km, the far ranges pale layers
    // (the haze's length × 0.33 here; `?fog=` scales its density: 0 the old clear air)
    if (FOG_K > 0) {
      u.uFogRange.value.y = this.hazeLen * 0.33 / FOG_K * (1 - 0.45 * u.uRain.value)
      u.uFogRange.value.x = 35
    }
    const amb = a.amb + (b.amb - a.amb) * f
    const night = GFX.MathUtils.smoothstep(-s, 0.06, 0.2)
    this.sunY = s
    u.uNight.value = night
    u.uLamps.value = Math.max(night, 1 - GFX.MathUtils.smoothstep(s, 0.03, 0.14))
    if (s > -0.05) {
      u.uSunDir.value.copy(sun)
      u.uSunDisc.value.copy(a.sun).lerp(b.sun, f).multiplyScalar(sunI)
    } else {
      // the MOON: opposite the sun, its light fading in as the sun sinks
      u.uSunDir.value.copy(sun).negate()
      if (u.uSunDir.value.y < 0.15) u.uSunDir.value.y = 0.15
      u.uSunDir.value.normalize()
      u.uSunDisc.value.copy(MOON).multiplyScalar(0.16 * night)
    }
    // sky fill: the sky's average (bluer than its horizon); ground bounce: warm by day, cool and dim by night
    u.uAmbSky.value.copy(u.uSkyZenith.value).lerp(u.uSkyHorizon.value, 0.4).multiplyScalar(0.62 * amb)
    u.uAmbSky.value.lerp(MOON.clone().multiplyScalar(0.07), night * 0.8)
    u.uAmbGround.value.setRGB(0.42, 0.34, 0.22).multiplyScalar(0.55 * amb + 0.12 * sunI).lerp(MOON.clone().multiplyScalar(0.025), night)
    // the LIGHT ON THE LAND keeps every colour true at every hour (the user: "when the time changes to evening, night,
    // morning, the terrain, grass and trees all change colour with it"): the sun's, the sky's and the bounce's light
    // lose most of their tint — a warm / cool hint is left, the brightness still follows the day; the SKY itself (its
    // colours, the sun's disc, the haze, the glint on the water) stays as vivid as the keyframes paint it
    keepTint(u.uSunColor.value.copy(u.uSunDisc.value), 0.3)
    keepTint(u.uAmbSky.value, 0.35)
    keepTint(u.uAmbGround.value, 0.5)
    // a floor on the sky's fill through dusk (the land darker than by day, its colours still its own) — but deep in
    // the night it gives way (2026-10-27, the user: "night needs more darkness, like in real life"): only the moon's
    // cold light is left, the land a dark silhouette against the sky, what the headlights paint is what you see
    floorLum(u.uAmbSky.value, GFX.MathUtils.lerp(0.22, 0.022, night))
    floorLum(u.uAmbGround.value, GFX.MathUtils.lerp(0.09, 0.006, night))
    // THE VALLEY'S SHADE (2026-11-06, the user: "the valley feels empty"): a hill's sunny and shaded sides were nearly
    // one value — the land read flat. By day the sky's fill and the bounce 16 % less, the sun 6 % more: the lit faces
    // keep their brightness (and the calibrated colours), the faces turned away fall a step darker
    const vday = VALLEY_LIGHT * GFX.MathUtils.smoothstep(s, 0.05, 0.3)
    // (the fill alone moved the frame ~1 %: the WRAP is what lights a slope turned away — 0.62 on the ground, so a face
    //  at right angles to the sun took 38 % of it. A third of the wrap cut: the hills' far sides a clear step darker)
    u.uAmbSky.value.multiplyScalar(1 - 0.22 * vday)
    u.uAmbGround.value.multiplyScalar(1 - 0.22 * vday)
    u.uSunColor.value.multiplyScalar(1 + 0.08 * vday)
    u.uWrapCut.value = 0.6 * vday
    u.uRockFill.value = 1
    // (the look, round 3 — the user's Over the Hill frames: the rock a dark slate in its shade, never pale: its extra sky
    //  fill less — the light only, the rock's paint as it was)
    // (round 4 — the user: "the colour change on the rock, the pattern": two thirds off went near black in the shade, and
    //  the terrain shadow's 4 m bake drew its edge across the rock as a scalloped line — a fifth off only)
    u.uRockFill.value *= 1 - 0.2 * LOOK
    // the HAZE's colour: the horizon leaning to the zenith, much of its tint kept — far ridges go blue-grey in layers
    keepTint(u.uFogColor.value.copy(u.uSkyHorizon.value).lerp(u.uSkyZenith.value, 0.42), 0.75)
    // the MIST's colour: the horizon's brightness as a cool grey-white (dark at night, rosy-grey at dusk)
    keepTint(u.uMistColor.value.copy(u.uSkyHorizon.value).lerp(u.uSkyZenith.value, 0.2), 0.18).multiplyScalar(0.92)
    // THE LOOK'S HAZE (2026-11-13, the user's painted frames: "no fog, so we see far and it's empty — hide it with a
    // realistic fog filter"): the valley's air a HEIGHT FOG — clear round you, then a warm haze swallowing the middle
    // distance (half gone at ~300 m on the low ground, ~90 % by 1 km), thicker in the hollows, thinner up on the
    // ridges; lit GOLD toward a low sun, a peach-lilac away from it and far off.
    const lk = LOOK
    // (2026-11-13, the day checked hour by hour: looking toward a low sun the sky's and the haze's glow ran a tenth of the
    //  frame up to white — 11 % of the pixels at 252+, measured, this commit and the one before. The glow 45 % less
    //  while the sun is low: the disc and its halo still burn, the sky round them keeps its colour.)
    u.uSunGlow.value.multiplyScalar(1 - 0.45 * lk * (1 - GFX.MathUtils.smoothstep(s, 0.1, 0.4)))
    u.uHaze.value.set(HAZE_SIGMA * HAZE_K * (1 + 0.8 * u.uRain.value) * lk, HAZE_BASE, HAZE_H, this.mistFloor)
    // (the ground mist: whole from the sun ~7° up down through the dusk, a third by night, none from ~25° up; more in rain)
    { const lowSun = 1 - GFX.MathUtils.smoothstep(s, 0.12, 0.42); u.uHazeLow.value.set(MIST_SIGMA * HAZE_K * lk * Math.min(1, Math.max(lowSun * (1 - 0.65 * night), 0.33 * night) + 0.4 * u.uRain.value), MIST_H, this.mistFloorLow) }   // (none by day: the shaders skip the layer — its two exps — on a uniform)
    if (lk > 0) {
      // (the far / cool haze: the old lavender pulled to the horizon's warmth — a peach-lilac, as the frames' far hills)
      const fl = 0.2126 * u.uFogColor.value.r + 0.7152 * u.uFogColor.value.g + 0.0722 * u.uFogColor.value.b
      u.uFogColor.value.lerp(u.uSkyHorizon.value, 0.25 * lk).lerp(HAZE_FAR.clone().multiplyScalar(fl * 0.88), 0.45 * lk * (1 - night))   // (round 3: the far ranges a soft blue-lilac, a step darker — Over the Hill's silhouettes, not a cream veil)
      // (the sunlit air: the horizon's brightness in the sun's own tint — amber at golden hour, a warm white at noon)
      const sd = u.uSunDisc.value, sl = Math.max(0.2126 * sd.r + 0.7152 * sd.g + 0.0722 * sd.b, 1e-4)
      const hl = 0.2126 * u.uSkyHorizon.value.r + 0.7152 * u.uSkyHorizon.value.g + 0.0722 * u.uSkyHorizon.value.b
      u.uHazeSun.value.setRGB(sd.r / sl, sd.g / sl, sd.b / sl).multiplyScalar(hl * 0.92)
      u.uHazeSun.value.lerp(u.uFogColor.value, Math.max(night, overcast * 0.8, 1 - GFX.MathUtils.smoothstep(s, -0.06, 0.04)))
    } else u.uHazeSun.value.copy(u.uFogColor.value)
  }
}

/** The valley's clearer air and deeper shade (2026-11-06): 1 on; `?light=0` 0 — as before (the A/B). */
/** The valley's fog density (`?fog=`: 1 the default, 0 none — the old clear air — 2 twice as thick). */
const FOG_K = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('fog') ?? 1) : 1
const VALLEY_LIGHT = typeof location !== 'undefined' && new URLSearchParams(location.search).get('light') === '0' ? 0 : 1
const QS = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams()
/** THE LOOK (2026-11-13: the warm height haze here, the grade in gfx/material.ts, the vignette in Glow.ts): 1 on;
 *  `?look=0` the look before — the A/B. `?hz=` scales the haze's density (1 the default). */
export const LOOK = QS.get('look') === '0' ? 0 : 1
/** DRAW DISTANCES UNDER THE HAZE (PERF, 2026-11-13 — the user: "shorter draw distance hidden behind the fog"): in the
 *  valley with the look the far land is ~65 % haze by 650 m and ~80 % by 1 km, so the trees', the rocks', the props' and
 *  the Wardens' reaches come in to this share of the tier's (the terrain and the peaks are drawn as far as ever).
 *  1 without the look, and with `?lreach=1` (the A/B). */
export const LOOK_REACH = LOOK && QS.get('lreach') !== '1' ? 0.75 : 1
/** The haze's drifting banks (hazeAmount): `?fogbanks=0` an even veil (?banks=0 is the roads' banks — mapPrep) — the A/B. */
const NO_BANKS = QS.get('fogbanks') === '0'
const HAZE_K = Number(QS.get('hz') ?? 1)
/** The height fog: density at the floor (1/m), the thin air's share above it, its height scale (m). */
const HAZE_SIGMA = Number(QS.get('hzs') ?? 0.0015), HAZE_BASE = Number(QS.get('hzb') ?? 0.28), HAZE_H = Number(QS.get('hzh') ?? 130)
/** The ground mist (uHazeLow): its density at the floor at its thickest (1/m: half gone ~85 m into it), its height scale (m). `?gm=` scales it (0: none — the A/B). */
const MIST_SIGMA = 0.008 * Number(QS.get('gm') ?? 1), MIST_H = Number(QS.get('gmh') ?? 11)
/** The far haze's tint (unit-ish luminance): a peach-lilac. */
const HAZE_FAR = new GFX.Color(0.95, 0.93, 1.12)

/** First line of every world fragment shader (GLSL3: three's tone-map / colour-space chunks write gl_FragColor). */
export const FRAG_OUT = /* glsl */ `
layout(location = 0) out highp vec4 pc_fragColor;
#define gl_FragColor pc_fragColor
`

/** Uniform declarations + the shared functions. Include in vertex AND fragment shaders that need them. */
export const ATMOS_GLSL = /* glsl */ `
${NO_BANKS ? "#define NO_BANKS" : ""}
uniform vec3 uCamPos;
uniform vec3 uLodPos;
uniform float uLens;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSunDisc;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uSunGlow;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec2 uFogRange;
uniform vec3 uFogColor;
uniform float uTime;
uniform vec4 uCaveA0;
uniform vec4 uCaveB0;
uniform vec4 uCaveA1;
uniform vec4 uCaveB1;
uniform vec4 uCaveA2;
uniform vec4 uCaveB2;
// HOW DEEP IN A CAVE p is (0 out in the open … ~0.85 deep under the roof): within its radius of the cave's line, under
// its roof, fading out toward an open mouth over its first metres (a grotto's far end closed: dark to the back)
float caveOne(vec3 p, vec4 A, vec4 B) {
  if (B.x <= 0.0) return 0.0;
  vec2 a = A.xy, ab = A.zw - A.xy;
  float L2 = max(dot(ab, ab), 1e-3), t = clamp(dot(p.xz - a, ab) / L2, 0.0, 1.0), L = sqrt(L2);
  float d = length(p.xz - (a + ab * t));
  float fl = 9.0 * max(B.z, 1.0); // (B.z: the far end closed (> 0.5) and the fade in from the mouth, its metres / 9)
  float mouth = smoothstep(0.0, fl, t * L) * (B.z > 0.5 ? 1.0 : smoothstep(0.0, 9.0, (1.0 - t) * L));
  float sky = B.w > 0.0 ? smoothstep(B.w * 0.6, B.w * 1.7, length(p.xz - A.zw)) : 1.0; // (a skylight: lit under it)
  return 0.86 * (1.0 - smoothstep(B.x * 0.75, B.x, d)) * (1.0 - smoothstep(B.y - 1.2, B.y, p.y)) * mouth * sky;
}
float caveK(vec3 p) { return max(caveOne(p, uCaveA0, uCaveB0), max(caveOne(p, uCaveA1, uCaveB1), caveOne(p, uCaveA2, uCaveB2))); }
// THE SKYLIGHT'S BOUNCE (2026-11-07, the cave world): the daylight down its shaft lights the chamber round it softly —
// 1 under the light, 0 by ~7 radii off (a cave without a skylight: 0)
float caveBounceOne(vec3 p, vec4 A, vec4 B) { return B.x > 0.0 && B.w > 0.0 ? 1.0 - smoothstep(B.w, B.w * 7.0, length(p.xz - A.zw)) : 0.0; }
float caveBounce(vec3 p) { return max(caveBounceOne(p, uCaveA0, uCaveB0), max(caveBounceOne(p, uCaveA1, uCaveB1), caveBounceOne(p, uCaveA2, uCaveB2))); }
// THE CAVE'S OWN LIGHT (2026-11-07, the user: "inside, the wall — where is the shader? the real rock 3D thing we use on
// the terrain"): the daylight comes in from a reach's open end (its mouth, or the skylight it starts at) and down its
// skylight — a DIRECTION, so the rock's relief and its shapes read in there as under the sun (a flat fill drew the walls
// as a smooth dark sheet). Wrapped, 0…1.
vec3 caveLightOne(vec3 p, vec4 A, vec4 B) {
  if (B.x <= 0.0) return vec3(0.0);
  vec2 a = A.xy - p.xz;
  float da = max(length(a), 1.0);
  vec3 L = (vec3(a.x / da, 0.45, a.y / da)) / (1.0 + da * 0.02);
  if (B.w > 0.0) { vec2 s = A.zw - p.xz; float ds = max(length(s), 1.0); L += vec3(s.x / ds * 0.5, 1.0, s.y / ds * 0.5) * 2.5 / (1.0 + ds * 0.04); }
  return L * (caveOne(p, A, B) + 0.02);
}
float caveLit(vec3 p, vec3 N) {
  vec3 L = caveLightOne(p, uCaveA0, uCaveB0) + caveLightOne(p, uCaveA1, uCaveB1) + caveLightOne(p, uCaveA2, uCaveB2);
  float l = length(L);
  float x = clamp(dot(N, l > 1e-4 ? L / l : vec3(0.0, 1.0, 0.0)) * 0.6 + 0.4, 0.0, 1.0);
  return x * x;
}
uniform sampler2D uNoise;
uniform float uNight;
uniform float uRockFill;
uniform float uWrapCut;
uniform vec4 uHeadL;
uniform vec3 uHeadR;
uniform vec3 uHeadDir;
uniform vec3 uHeadUp;
uniform vec4 uTail;
uniform vec4 uFire;
uniform float uLamps;
uniform float uCloud;
uniform float uRain;
uniform float uWet;
uniform vec2 uWind;
uniform float uGlow;
uniform float uMist;
uniform vec3 uMistColor;
uniform vec4 uRFogA;
uniform vec4 uRFogB;
uniform vec4 uRFogC;
uniform vec4 uRFogOpen;
// THE FOG OVER THE LOCKED REGIONS (2026-11-29): 1 … 0 how much (x, z) lies in a region still locked — the region the
// nearest tower's, its edge frayed by slow sines (the map's fog has its edge frayed alike); the one opening now burnt
// back from its tower by a ring (rim: its glowing edge, 0 … 1). Plain sums — no fetch: it's in every shader, vertex ones
// too.
float gRFogRim = 0.0;
float rfogLocked(vec2 p) {
  gRFogRim = 0.0;
  vec2 q = p + vec2(sin(p.y * 0.0071 + 1.3) + 0.6 * sin(p.x * 0.013 + p.y * 0.004), sin(p.x * 0.0067 - 0.4) + 0.6 * sin(p.y * 0.012 - p.x * 0.005)) * 70.0;
  float d0 = dot(q - uRFogA.xy, q - uRFogA.xy), d1 = dot(q - uRFogA.zw, q - uRFogA.zw);
  float d2 = dot(q - uRFogB.xy, q - uRFogB.xy), d3 = dot(q - uRFogB.zw, q - uRFogB.zw), d4 = dot(q - uRFogC.xy, q - uRFogC.xy);
  float id = 0.0, best = d0;
  if (d1 < best) { best = d1; id = 1.0; }
  if (d2 < best) { best = d2; id = 2.0; }
  if (d3 < best) { best = d3; id = 3.0; }
  if (d4 < best) { best = d4; id = 4.0; }
  float locked = mod(floor(uRFogC.z / exp2(id) + 0.001), 2.0);
  if (locked < 0.5) return 0.0;
  if (uRFogOpen.w > 0.5 && abs(id - uRFogOpen.x) < 0.5) {
    vec2 t = id < 0.5 ? uRFogA.xy : id < 1.5 ? uRFogA.zw : id < 2.5 ? uRFogB.xy : id < 3.5 ? uRFogB.zw : uRFogC.xy;
    float j = (sin(p.x * 0.011 + uTime * 0.3) + sin(p.y * 0.013 - uTime * 0.25)) * 55.0 + sin((p.x - p.y) * 0.031 + uTime) * 20.0;
    float e = length(p - t) + j - uRFogOpen.y;
    gRFogRim = exp(-abs(e - 30.0) / 60.0) * (1.0 - uRFogOpen.z * 0.7);
    return smoothstep(-20.0, 160.0, e);
  }
  return 1.0;
}
uniform vec4 uHaze;
uniform vec3 uHazeLow; // the ground mist: density at its floor, height scale, its floor's height
uniform vec3 uHazeSun;
// (the player's own car takes less of the mist — MIST_K 0.45, Vehicle.ts: it stays readable a few metres off)
#ifndef MIST_K
#define MIST_K 1.0
#endif
// how far the sky and the haze have gone to the mist (0 … 1)
float mistK() { return smoothstep(0.05, 0.55, uMist); }

// HEADLIGHTS, PAINTED (the user, 2026-10-27: "the light comes from the centre of the front, not the headlamps — use a
// light like paint, not an actual light"): from EACH lamp a beam whose footprint is an ellipse in angle space (wide,
// low, aimed a little down), laid on in three soft VALUE BANDS (a painter's hot core, body and fringe) with a soft edge,
// fading over 16 … 46 m; a surface takes it almost flat (little N·L), so the pool on the track reads as a shape of
// light painted onto the ground. The two beams overlap ahead of the car.
float beamOf(vec3 lamp, vec3 wpos) {
  vec3 v = wpos - lamp;
  float a = dot(v, uHeadDir);
  if (a < 0.3) return 0.0;
  vec3 side = normalize(cross(uHeadDir, uHeadUp));
  vec2 ang = vec2(dot(v, side), dot(v, uHeadUp) + 0.07 * a) / a;
  float r = length(ang / vec2(0.40, 0.17));
  float b = (1.0 - smoothstep(0.78, 1.0, r)) * (1.0 - smoothstep(16.0, 46.0, a)) * smoothstep(0.3, 1.2, a)
          * (0.45 + 0.55 * (1.0 - smoothstep(0.0, 0.6, r)));
  float q = b * 3.0;
  return (floor(q) + smoothstep(0.3, 0.7, fract(q))) / 3.0;
}
// The car's lights on a surface at wpos (normal N): the two painted beams, and behind the car the BRAKE lights' red
// pool on the ground (strong at night, a hint by day).
vec3 headlight(vec3 albedo, vec3 N, vec3 wpos) {
  vec3 c = vec3(0.0);
  if (uHeadL.w > 0.5) {
    float b1 = beamOf(uHeadL.xyz, wpos), b2 = beamOf(uHeadR, wpos);
    float B = max(b1, b2) * 0.75 + (b1 + b2) * 0.25;
    float face = 0.6 + 0.4 * clamp(dot(N, normalize((uHeadL.xyz + uHeadR) * 0.5 - wpos)), 0.0, 1.0);
    // (by daylight — the look's dusk, the lamps on early — the pool is half as strong: a warm wash, not a white disc)
    c += albedo * vec3(1.0, 0.88, 0.66) * (3.2 * B * face * mix(0.45, 1.0, uNight));
  }
  if (uTail.w > 0.01) {
    vec3 v = wpos - uTail.xyz;
    float a = -dot(v, uHeadDir), side = length(v - dot(v, uHeadDir) * uHeadDir - dot(v, uHeadUp) * uHeadUp);
    float pool = 1.0 - smoothstep(0.0, 1.0, (side * 0.8 + max(a, 0.0) * 0.35 + max(-a, 0.0) * 4.0) / 3.2);
    // (the look, round 5: in the golden hour the tail lamps' red already lies on the track — the user's frames)
    float duskK = uHaze.x > 0.0 ? 0.7 * (1.0 - smoothstep(0.1, 0.3, uSunDir.y)) : 0.0;
    c += albedo * vec3(1.0, 0.08, 0.04) * (1.1 * uTail.w * pool * (0.15 + 0.85 * max(uNight, duskK)));
  }
  // a CAMPFIRE's glow (one, the nearest lit — Props.ts): warm, fading over ~18 m, stronger on what faces it
  if (uFire.w > 0.001) {
    vec3 v = uFire.xyz - wpos;
    float d2 = dot(v, v);
    if (d2 < 400.0) {
      float k = uFire.w / (1.0 + d2 * 0.05) * (1.0 - smoothstep(196.0, 400.0, d2));
      c += albedo * vec3(1.0, 0.5, 0.18) * k * (0.35 + 0.65 * clamp(dot(N, v * inversesqrt(max(d2, 1e-4))) * 0.5 + 0.5, 0.0, 1.0));
    }
  }
  return c;
}

// THE HAZE'S COLOUR in direction d, far (0 near … 1 at the horizon): the look's (uHaze.x > 0) sunlit GOLD toward the
// sun and round you, going to the cool peach-lilac away from it and far off; then the glow toward the sun, the dust,
// the crossing's mist.
vec3 fogColorK(vec3 d, float far) {
  float s = max(dot(d, uSunDir), 0.0);
  vec3 c = uFogColor;
  // (the middle distance's haze a DARKER amber — the land's own dark still in it; bright only toward the sun, where the
  //  air glows, and far off, where it meets the horizon's sky)
  // (2026-11-13, round 2 — the user's forest-track frame: the corridor toward the sun a hot gold, the sides a dim brown:
  //  the sun's side lit by a HENYEY–GREENSTEIN forward lobe (Mie, g 0.6 — normalised to 1 straight at the sun), as the
  //  cheap atmospheric models do (Unity's The Blacksmith: height fog + an HG sun lobe); the old s² / s³ were too broad)
  if (uHaze.x > 0.0) {
    float cs = dot(d, uSunDir), mie = 0.064 / pow(max(1.36 - 1.2 * cs, 1e-3), 1.5);
    c = mix(uFogColor, uHazeSun, (0.3 + 0.7 * clamp(mie * 1.6, 0.0, 1.0)) * (1.0 - 0.55 * far)) * mix(0.58, 1.0, max(far * far, clamp(mie, 0.0, 1.0)));
  }
  // (without the post pass the bloom's spread over the hazy ridges toward the sun is painted here: wider, warmer)
  c += uSunGlow * (0.18 * pow(s, 6.0) + uGlow * (0.22 * pow(s, 3.0) + 0.35 * pow(s, 24.0))) * (1.0 - uNight);
  return uMist > 0.001 ? mix(c, uMistColor + uSunGlow * 0.05 * pow(s, 3.0) * (1.0 - uNight), mistK()) : c;
}

// The sky in direction d: zenith → a broad warm horizon band, the sun's glow round it.
vec3 skyColor(vec3 d) {
  float y = d.y;
  float up = clamp(y, 0.0, 1.0);
  // (the look, round 5 — the user's frames at golden hour: the sky a deep BLUE-VIOLET overhead going down through lilac
  //  to the peach horizon; ours was one pale pink. The zenith deepened while the sun is low — here, in the sky's own
  //  colour, so the land's sky fill and the haze keep theirs)
  vec3 zen = uSkyZenith;
  float upK = 0.55;
  if (uHaze.x > 0.0) {
    float lowSun = (1.0 - smoothstep(0.1, 0.45, uSunDir.y)) * (1.0 - uNight);
    zen = mix(zen, zen * vec3(0.46, 0.43, 0.7), 0.9 * lowSun);
    upK = mix(0.55, 0.45, lowSun);
  }
  vec3 c = mix(uSkyHorizon, zen, pow(up, upK));
  // a thin brighter band right at the horizon, and below it the haze a touch darker
  c = mix(c, uSkyHorizon * 1.06, exp(-abs(y) * 26.0) * 0.6);
  c *= 1.0 - clamp(-y * 1.4, 0.0, 0.18);
  float s = max(dot(d, uSunDir), 0.0);
  c += uSunGlow * (0.3 * pow(s, 4.0) + 0.6 * pow(s, 24.0)) * (0.6 + 0.4 * (1.0 - up));
  // (the lower sky is the fog: the fogged land melts into it, no horizon line)
  // (the look's haze: the far haze's own colour — fogColorK at the horizon — and its band a little deeper)
  vec3 low = uHaze.x > 0.0 ? mix(uFogColor, uHazeSun, (0.32 + 0.68 * s * s) * 0.45) : uFogColor;
  c = mix(c, low + uSunGlow * (0.18 * pow(s, 6.0)) * (1.0 - uNight), 1.0 - smoothstep(-0.02, uHaze.x > 0.0 ? 0.26 : 0.2, y));
  // (in the pass's cloud the sky is the mist, a touch brighter overhead where the sun comes through)
  // (no brighter overhead once it's thick: the far ridges, fogged to the mist's own colour, must not show against it)
  if (uMist > 0.001) c = mix(c, uMistColor * (1.0 + 0.12 * up * (1.0 - uMist)) + uSunGlow * 0.05 * pow(s, 3.0) * (1.0 - uNight), mistK());
  return c;
}

// THE HAZE (2026-10-27 — before, a solid white fog hid everything past ~900 m; now the whole 16 km world is drawn, so
// landmarks and far ranges can be seen and driven to): clear air round the player (uFogRange.x), then AERIAL
// PERSPECTIVE — each farther ridge paler and bluer (1 − e^(−d / uFogRange.y)), a little thicker low in the valleys,
// never solid (≤ 94 %): the far mountains stand as layered blue silhouettes. Its colour: the horizon leaning to the
// zenith (dark at night), a faint glow toward the sun.
vec3 fogColor(vec3 d) { return fogColorK(d, 0.0); }
// THE LOOK'S HEIGHT FOG (uHaze: density at the floor, the thin air's share, height scale, the floor's height): the
// optical depth along the hazed part of the ray (past the clear air) through air whose density falls off exponentially
// with height — exact for a straight ray: the mean of e^(−h/H) between its two ends' heights (each clamped: a hollow
// 1.5 H under the floor no thicker than that).
float hazeAmountL(vec3 wpos, out float low) {
  vec3 v = wpos - uCamPos;
  float L = length(v), d = max(L - uFogRange.x, 0.0) * uLens;
  float a = clamp((uCamPos.y + v.y * min(uFogRange.x / max(L, 1e-3), 1.0) - uHaze.w) / uHaze.z, -1.5, 40.0);
  float b = clamp((wpos.y - uHaze.w) / uHaze.z, -1.5, 40.0);
  float mean = abs(b - a) > 1e-3 ? (exp(-a) - exp(-b)) / (b - a) : exp(-a);
  // FOG BANKS (2026-11-13, round 2 — the user's frame: mist lying in drifts down the valley, not one even veil): the
  // density ±30 % in broad soft patches ~400 m across (a blurred mip: finer, it read as camouflage paint on the hills), drifting with the wind, read where the ray meets the land (banks lying on it,
  // as valley mist does — read part way along the ray they streaked the screen in columns). One read, mip 2 (no derivatives: callers
  // run it in branches and in vertex shaders). ?fogbanks=0: off
#ifndef NO_BANKS
  vec2 bp = wpos.xz + uWind * uTime * 1.6;
  // (sums of slow sines at odd angles and incommensurate lengths, ~300–700 m — no fetch: the texture read cost
  //  ~0.1 ms on the leaves' overdraw alone; this is a few ALU)
  float bank = sin(bp.x * 0.0093 + bp.y * 0.0041) * sin(bp.y * 0.0087 - bp.x * 0.0035 + 1.7) + 0.5 * sin((bp.x + bp.y) * 0.0061 + 0.6);
  float k = 1.0 + 0.3 * clamp(bank, -1.0, 1.0);
#else
  float k = 1.0;
#endif
  float tau = uHaze.x * d * (uHaze.y + mean) * k;
  // THE GROUND MIST (uHazeLow — round 6): the same integral through a second, SHALLOW layer (~11 m) lying on the
  // floor — a bank in the low ground, thick in the hollows (to e× under the floor), the banks' drift doubled in it.
  // low: its share of the haze there — the colour glows by it (applyAtmos). Two exps; no fetch.
  low = 0.0;
  if (uHazeLow.x > 0.0) {
    float camY = uCamPos.y + v.y * min(uFogRange.x / max(L, 1e-3), 1.0);
    float a2 = clamp((camY - uHazeLow.z) / uHazeLow.y, -1.0, 30.0), b2 = clamp((wpos.y - uHazeLow.z) / uHazeLow.y, -1.0, 30.0);
    float m2 = abs(b2 - a2) > 1e-3 ? (exp(-a2) - exp(-b2)) / (b2 - a2) : exp(-a2);
    float tl = uHazeLow.x * d * m2 * (2.0 * k - 1.0);
    low = tl / max(tau + tl, 1e-4);
    tau += tl;
  }
  return min(1.0 - exp(-tau), 0.975);
}
float hazeAmount(vec3 wpos) { float low; return hazeAmountL(wpos, low); }
float gRFog = 0.0;
float fogAmountL(vec3 wpos, out float low) {
  float f;
  low = 0.0;
  if (uHaze.x > 0.0) f = hazeAmountL(wpos, low);
  else {
    float d = max(length(wpos - uCamPos) - uFogRange.x, 0.0) * uLens;
    float a = 1.0 - exp(-d / uFogRange.y);
    float low = exp(-max(wpos.y - 30.0, 0.0) / 380.0);
    f = min(a * (0.86 + 0.14 * low), 0.94);
  }
  // THE CROSSING'S MIST: a fog round the camera itself (no clear air) — at 1 the land 85 % gone ~40 m off;
  // whichever is thicker
  // (2026-11-04 — the user: "the fog on the hill is okay but it hides the path": at its thickest 85 % gone at ~40 m, not
  //  10 — the road readable 30–40 m ahead, ~3 s at the pass's pace; the sky behind still all mist)
  if (uMist > 0.001) f = max(f, 1.0 - exp(-length(wpos - uCamPos) * 0.048 * MIST_K * uMist * uMist * uMist));
  // THE LOCKED REGIONS' FOG (rfogLocked): clear for ~150 m round the camera (inside one, you can still find your way
  // — the notes ask you to explore it), then thick: three quarters gone at 450 m, all but gone at 800; a little thicker
  // on low ground, drifting. Whichever is thicker. (gRFog: how much of f is it — applyAtmos colours it)
  gRFog = 0.0;
  if (uRFogC.w > 0.5) {
    float lk = rfogLocked(wpos.xz);
    if (lk > 0.001) {
      float L = length(wpos - uCamPos);
      // (BANKS, not a veil: its thickness patched by slow sums drifting with the wind — 150–400 m across, moving at a few
      //  metres a second — thicker on the low ground; then whichever is thicker)
      vec2 w = wpos.xz + vec2(uTime * 2.6, uTime * 1.4);
      float patchy = 0.5 + 0.5 * (0.6 * sin(w.x * 0.0105 + sin(w.y * 0.0062) * 1.7) * sin(w.y * 0.0118 - sin(w.x * 0.0057) * 1.4) + 0.4 * sin((w.x + w.y) * 0.0215 + 1.1) * sin((w.x - w.y) * 0.0187));
      float lowK = exp(-max(wpos.y - uHazeLow.z, 0.0) / 110.0);
      float reach = mix(260.0, 120.0, patchy) * mix(1.3, 0.75, lowK);
      float fr = lk * (1.0 - exp(-max(L - 130.0, 0.0) / reach));
      fr = min(fr, 0.96);
      gRFog = fr > f ? 1.0 : fr / max(f, 1e-3);
      f = max(f, fr);
    }
  }
  return f;
}
float fogAmount(vec3 wpos) { float low; return fogAmountL(wpos, low); }
vec3 applyAtmos(vec3 col, vec3 wpos) {
  vec3 v = wpos - uCamPos;
  float L = length(v), low;
  float f = fogAmountL(wpos, low);
  vec3 dir = v / max(L, 1e-3);
  vec3 fc = fogColorK(dir, smoothstep(400.0, 3000.0, L));
  // (the ground mist GLOWS: lit through by the low sun — brighter than the haze over it, most toward the sun; the
  //  frames' bank behind the stones is the brightest thing in them after the sky)
  //  — and GOLD: the sun's own tint in it, not the far haze's pink)
  if (low > 0.0) { float cs = max(dot(dir, uSunDir), 0.0); fc = mix(fc, uHazeSun * (0.6 + 0.35 * cs * cs), low * 0.65 * (1.0 - uNight)); }   // (no brighter than that: toward a low sun the bank clipped to white — 13 % of a frame, measured)
  // (the locked regions' fog: a pale bank — the haze's colour lifted toward the mist's, lit a little by the sun; at an
  //  opening's ring, glowing warm)
  if (gRFog > 0.0) {
    float cs = max(dot(dir, uSunDir), 0.0);
    float lum = dot(uFogColor, vec3(0.299, 0.587, 0.114));
    vec3 bank = mix(uFogColor, vec3(lum) * vec3(1.12, 1.14, 1.18), 0.6) + uHazeSun * 0.1 * cs * (1.0 - uNight);
    bank += vec3(1.0, 0.62, 0.3) * gRFogRim * 0.55 * (1.0 - 0.6 * uNight);
    fc = mix(fc, bank, gRFog);
  }
  return mix(col, fc, f);
}

// Ambient: sky from above, warm bounce from below.
vec3 ambient(vec3 N) {
  return mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5);
}

// STYLIZED ROCK FILL (2026-10-27, Over the Hill's soft pale rock: its shade a light blue-grey, never near black — ours
// lit 8 : 1 sun to shade went black): the sky's light again, strongest on the faces turned from the sun — the cool of
// the shade. Rock only (the terrain's rock, the boulders); it follows the sky, so the nights stay dark.
vec3 rockFill(vec3 albedo, vec3 N) { return albedo * uAmbSky * (0.45 + 0.8 * (1.0 - clamp(dot(N, uSunDir) * 1.5, 0.0, 1.0))) * uRockFill; }

// GGX distribution (art-directed spec: rough ground, a soft wide sheen).
float ggx(float NoH, float r) {
  float a = r * r;
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (3.14159 * d * d);
}

// Surface light: wrapped diffuse (soft terminator, painterly), sky / bounce ambient, a GGX lobe.
vec3 shade(vec3 albedo, vec3 N, vec3 V, float rough, float f0, float ao, float sunVis, float wrap) {
  // WET (the rain): every surface darker; what faces up a touch glossier — rock, wood, metal only (rough < 0.75), never
  // the leaves or the grass. NO SKY SHEEN (2026-11-07, the user: "when it rains you make it all white — no need: some
  // water on the ground, droplets on the trees"): the sky mirrored on every wet face read as white; the water lies in
  // the puddles (Terrain.ts) and on the leaves as droplets (Trees.ts)
  float wet = uWet * smoothstep(0.1, 0.8, N.y) * (1.0 - smoothstep(0.65, 0.75, rough));
  albedo *= 1.0 - 0.28 * uWet;
  rough = mix(rough, 0.35, wet * 0.6);
  f0 = mix(f0, 0.04, wet);
  float NoL = dot(N, uSunDir);
  wrap *= 1.0 - uWrapCut;
  float diff = clamp((NoL + wrap) / (1.0 + wrap), 0.0, 1.0);
  diff *= diff * (3.0 - 2.0 * diff) * 0.35 + 0.65; // a gentle S: fuller light faces, softer shade
  vec3 col = albedo * (uSunColor * diff * sunVis + ambient(N) * ao);
#ifdef OTH_SPEC
  vec3 H = normalize(uSunDir + V);
  float NoH = max(dot(N, H), 0.0);
  float VoH = max(dot(V, H), 0.0);
  float F = f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0);
  col += uSunColor * sunVis * ggx(NoH, rough) * F * max(NoL, 0.0) * 0.25;
#endif
  return col;
}
`
