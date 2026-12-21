import { urlParams } from '../devtools'
import * as GFX from './gfx'
import { gameParams } from '../settings'
import { marshK } from './lakeland'
import { SNOWLAND_ON, snowAirK, snowOutside } from './snowland'

/** THE CLOUD LAYER's cover (Cloud.ts, deckAmount): where a puff starts in the paint noise — higher, fewer and smaller
 *  puffs (0.86 till 2026-12-10, the user's frame of a thick white blanket: "less thick") */
export const DECK_COVER = 0.93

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
  { s: -0.38, fogL: 0.0234, sun: C(0.9, 0.38, 0.24), sunI: 0.0, zen: C(0.006, 0.011, 0.03), hor: C(0.02, 0.032, 0.07), skyL: 0.0197, glow: C(0.02, 0.025, 0.05), amb: 0.16 },
  { s: -0.18, fogL: 0.1472, sun: C(0.9, 0.38, 0.24), sunI: 0.0, zen: C(0.18, 0.049, 0.513), hor: C(0.149, 0.148, 0.31), skyL: 0.1228, glow: C(0.4, 0.12, 0.12), amb: 0.85 },
  { s: -0.08, fogL: 0.4528, sun: C(0.9, 0.38, 0.24), sunI: 0.0, zen: C(0.53, 0.233, 0.353), hor: C(0.66, 0.236, 0.158), skyL: 0.3948, glow: C(1.1, 0.35, 0.3), amb: 1.3 },
  // (golden hour → sunset, after the user's OTH sunset: a pink-violet sky, a red-orange sun, thick pink haze, the land
  //  still lit warm — never black)
  { s: 0.05, fogL: 0.6050, sun: C(1.0, 0.46, 0.28), sunI: 2.2, zen: C(0.79, 0.4, 0.37), hor: C(0.94, 0.35, 0.22), skyL: 0.5379, glow: C(1.6, 0.55, 0.35), amb: 1.35 },
  { s: 0.22, fogL: 0.7046, sun: C(1.0, 0.66, 0.42), sunI: 2.6, zen: C(1.611, 1.577, 1.285), hor: C(1.568, 0.701, 0.366), skyL: 0.6364, glow: C(1.2, 0.66, 0.42), amb: 0.92 },
  // (2026-12-17 — the user's Over the Hill frames, "first is the sky": a CLEAR BLUE by day, a light cyan-blue low down —
  //  the noon horizon was a near-white grey)
  { s: 0.5, fogL: 0.7281, sun: C(1.0, 0.86, 0.7), sunI: 2.25, zen: C(1.064, 1.858, 2.454), hor: C(0.955, 0.928, 0.888), skyL: 0.6604, glow: C(0.95, 0.78, 0.6), amb: 0.8 },
  { s: 1.0, fogL: 0.6875, sun: C(1.0, 0.95, 0.88), sunI: 2.3, zen: C(1.07, 1.909, 2.541), hor: C(1.016, 0.98, 0.905), skyL: 0.6189, glow: C(0.8, 0.78, 0.7), amb: 0.82 },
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
    uNoise: { value: null as GFX.Texture | null },
    /** 0 day … 1 full night (stars, the moon's disc, headlights). */
    uNight: { value: 0 },
    /** The rock's extra sky fill (rockFill), × this (the look's: a fifth off). */
    uRockFill: { value: 1 },
    uRockCool: { value: gameParams().get('rockfill') === 'cool' ? 1 : 0 },
    /** How much of the wrapped light's wrap is cut (shade): 0 as painted; the valley by day a share (VALLEY_LIGHT). */
    uWrapCut: { value: 0 },
    /** Headlights (Vehicle.lights): the left lamp (xyz) and on (w), the right lamp, the car's forward and up axes;
     *  the tail lamps' middle (xyz) and the brake light (w, 0 … 1). */
    uHeadL: { value: new GFX.Vector4() },
    uHeadR: { value: new GFX.Vector3() },
    uHeadDir: { value: new GFX.Vector3(0, 0, -1) },
    uHeadUp: { value: new GFX.Vector3(0, 1, 0) },
    uTail: { value: new GFX.Vector4() },
    /** REAL HEADLIGHTS (2026-12-20, LampShadow.ts — on a machine that holds 150 fps with them; else the painted beam):
     *  1 on; the lamp camera's view-projection, its near / far / texel size (near 0: no shadow map this frame) and its
     *  depth (reversed-Z window depth in .r, 0 = nothing there). */
    uHeadReal: { value: 0 },
    uLampVP: { value: new GFX.Matrix4() },
    uLampNF: { value: new GFX.Vector4() },
    uLampDepth: { value: new GFX.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) as GFX.Texture },
    /** A CAMPFIRE near the camera (Props.ts): its centre (xyz) and how bright it is now (w, flickering; 0 = none). */
    /** LAMPS ON 0 … 1: lanterns, lit windows, embers, fireflies — off by day, on from dusk (the sun under ~8°) to dawn. */
    uLamps: { value: 0 },
    uFire: { value: new GFX.Vector4() },
    /** WEATHER (`weather`, below): cloud cover 0 … 1, rain 0 … 1, how wet the land is 0 … 1, the wind (m/s, xz). */
    uCloud: { value: 0.25 },
    uRain: { value: 0 },
    /** Greywater Marsh's fog: the camera's share in it, 0 … 1 (blendMarsh) */
    uMarsh: { value: 0 },
    /** THE SNOWLAND'S FALL round the camera, 0 … 1 (Snowfall.ts: how many of its flakes show — blendSnow) */
    uSnow: { value: 0 },
    /** THE SNOWLAND'S ROADS FILLING IN with fresh snow, 0 … 1 (Terrain.ts — blendSnow) */
    uSnowFill: { value: 0 },
    /** THE SNOWLAND'S BLIZZARD round the camera, 0 … 1 (the world's stormy spells there — Snowfall.ts drives the flakes by it) */
    uSnowStorm: { value: 0 },
    /** THE SNOWLAND'S FOG round the camera: x how much (0 … 0.92), y its length (m — ~500 in a heavy fall, ~75 in a
     *  blizzard) — one exp a pixel in fogAmountL, as the marsh's; its colour the mist's, whitened (fogColorK, the sky) */
    uSnowFog: { value: new GFX.Vector2(0, 500) },
    uWet: { value: 0 },
    uWind: { value: new GFX.Vector2(2.2, 0.9) },
    /** 1 without the post pass (Glow.ts): the sky paints the bloom's halo round the sun, the haze glows toward it. */
    uGlow: { value: 0 },
    /** THE CLOUD ON THE PASS (PassMist.ts): 0 clear … 1 inside the cloud (~10 m to see) — a fog round the camera on top
     *  of the haze, the sky gone to it; its colour the horizon's brightness as a grey-white (dark at night). */
    uMist: { value: 0 },
    uMistColor: { value: new GFX.Color() },
    /** THE HEIGHTS' MIST (PassMist.ts — 2026-12-16): 0 … 1 — a veil of the mist's colour over the land round you, up to
     *  ~1.6 km off; nothing past it (the far hills as they are). In applyAtmos and the bushes' fog — no draw of its own. */
    uHighMist: { value: 0 },
    /** THE CLOUD DECK UNDER THE PLANE (Cloud.ts): its density (1/m — 0: none, the shaders skip it on this uniform), its
     *  bottom and top (m), its drift's phase; uDeckColor: its sunlit tops */
    uDeck: { value: new GFX.Vector4(0, 0, 0, 0) },
    uDeckColor: { value: new GFX.Color() },
  }
  /** WEATHER (2026-10-27, OTH has it): spells of CLEAR, CLOUDY and RAIN a few real minutes each, easing into one another
   *  (the clouds over a minute, the rain over ~25 s once the sky is heavy); the land gets wet in the rain over ~40 s and
   *  dries over ~3 min. `?weather=clear|cloudy|rain` pins it, K / Shift+G step through them. */
  weather: 'auto' | 'clear' | 'cloudy' | 'rain' = 'auto'
  private spell: 'clear' | 'cloudy' | 'rain' = 'clear'
  private spellLeft = 240
  private wseed = (Date.now() & 0xffff) | 1
  /** THE WORLD'S WEATHER — the spells' or the server's: cloud, rain, wet. The uniforms are it, the marsh's own blended over
   *  (update: Greywater Marsh — lakeland.ts marshK) */
  private readonly w = { cloud: 0, rain: 0, wet: 0 }
  /** how far the camera is in the marsh, 0 … 1 (its fog, its rain) */
  marsh = 0
  /** THE SNOWLAND'S AIR at the camera, 0 … 1 (snowland.ts snowAirK, eased ~10 s — blendSnow) */
  snow = 0
  /** how hard it snows in the snowland's core now, 0.3 … 1 (its own spells on the world's hour, harder when the world
   *  rains): × snowAirK where you are — the fall there (`snowFallAt`) */
  snowCore = 0.3
  /** THE BLIZZARD in the snowland now, 0 … 1: the world's rain spells (eased as the rain is, ~25 s) fall there as a blizzard */
  snowStorm = 0
  private snowT = -1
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
    this.w.cloud = s.cloud
    this.w.rain = s.rain
    this.w.wet = s.wet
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
    const rainT = kind === 'rain' && this.w.cloud > 0.75 ? 1 : 0
    const ease = (v: number, t: number, rate: number) => (v < t ? Math.min(t, v + dt * rate) : Math.max(t, v - dt * rate))
    this.w.cloud = ease(this.w.cloud, cloudT, 1 / 60)
    this.w.rain = ease(this.w.rain, rainT, 1 / 25)
    this.w.wet = ease(this.w.wet, this.w.rain > 0.3 ? 1 : 0, this.w.rain > 0.3 ? 1 / 40 : 1 / 180)
  }

  /** GREYWATER MARSH'S OWN AIR (2026-12-17 — the user: "thick fogs and rains often in this place"): inside it (marshK, eased
   *  over its edge's 210 m) the sky always heavy, the ground always wet, and SHOWERS more than half the time — on the
   *  world's clock (its hour, the server's in co-op: everyone in a room sees the same rain), each a few in-game hours; the
   *  world's own weather where it's wetter. The fog: uMarsh (applyAtmos). ?marsh=0: none of it. */
  private blendMarsh(cam: GFX.Vector3): void {
    const u = this.uniforms, mk = MARSH_AIR ? marshK(cam.x, cam.z) : 0
    this.marsh = mk
    const h = this.hour, wave = Math.sin(h * 2.1 + 0.4) + 0.6 * Math.sin(h * 0.83 + 1.7)
    const shower = GFX.MathUtils.smoothstep(wave, -0.45, -0.1)
    u.uCloud.value = Math.max(this.w.cloud, mk * (0.82 + 0.15 * shower))
    u.uRain.value = Math.max(this.w.rain, mk * shower)
    u.uWet.value = Math.max(this.w.wet, mk * 0.9)
    u.uMarsh.value = mk
  }

  /** THE SNOWLAND'S AIR (docs/PLAN_snowland.md §5 — the user: "when you almost reach the snow place some snow fall will
   *  come … like in real life"): round Long Mere (snowAirK of the camera's distance outside its core, eased over ~10 s so a
   *  quick drive in never pops) it always snows a little, harder in its own spells (on the world's hour, so a room sees the
   *  same) and hardest when the world rains — the rain there falls as SNOW (no streaks, the ground less wet); the sky
   *  heavier, the haze whiter and closer (update's end). Client-only, by where the camera is: nothing on the wire.
   *  ?snowland=0: none of it. */
  private blendSnow(cam: GFX.Vector3, t: number): void {
    const u = this.uniforms, want = SNOW_AIR ? snowAirK(snowOutside(cam.x, cam.z)) : 0
    const dt = this.snowT < 0 || t === this.snowT ? -1 : Math.min(0.5, Math.max(0, t - this.snowT))
    this.snowT = t
    // (the first frame, or a clock that stands — the shot harness's: at once)
    this.snow = dt < 0 ? want : this.snow + (want - this.snow) * Math.min(1, dt / 10)
    const k = this.snow
    // (its spells a few real minutes each: the hour goes by at ~0.5 an in-game hour a real minute by day)
    const h = this.hour, wave = Math.sin(h * 0.9 + 2.3) + 0.6 * Math.sin(h * 0.37 + 0.2)
    this.snowCore = Math.min(1, 0.3 + 0.5 * GFX.MathUtils.smoothstep(wave, -0.3, 0.5) + 0.8 * this.w.rain)
    u.uSnow.value = k * this.snowCore
    // THE BLIZZARD (2026-12-21 — the user: "make sure it matches Over the Hill's snow fields": there blizzards hide the
    // way and lay feet of snow while they last): the world's stormy spells — its rain — come here as a blizzard: the
    // flakes driven sideways and faster (Snowfall.ts), the air whited out to ~150 m (update's end), the roads filling
    // in three times as fast
    this.snowStorm = SNOW_AIR ? this.w.rain : 0
    u.uSnowStorm.value = k * this.snowStorm
    // (its fog — the look's height haze doesn't read the haze's length: a fog of its own, as the marsh has — a pale veil on
    //  the far hills as it snows, a WHITEOUT in a blizzard: ~85 % gone at 150 m)
    u.uSnowFog.value.set(Math.min(0.92, k * (0.3 * this.snowCore + 0.62 * this.snowStorm)), GFX.MathUtils.lerp(500, 75, this.snowStorm))
    // (the roads fill in over ~3 min of hard snow and come back over ~5 once it eases — the place's own, wherever you are)
    if (dt > 0) { const fw = SNOW_AIR && SNOW_FILL && SNOWLAND_ON ? GFX.MathUtils.smoothstep(this.snowCore, 0.55, 0.9) : 0, f = u.uSnowFill.value; u.uSnowFill.value = fw > f ? Math.min(fw, f + (dt / 180) * (1 + 2 * this.snowStorm)) : Math.max(fw, f - dt / 300) }
    if (k <= 0.001) return
    // (the rain gives way quicker than the snow comes: sleet across the fringe's outer half, all snow by ~150 m out)
    u.uRain.value *= 1 - Math.min(1, 1.6 * k)
    u.uWet.value *= 1 - 0.75 * k
    u.uCloud.value = Math.max(u.uCloud.value, k * (0.6 + 0.3 * this.snowCore))
  }

  /** How hard it snows at a point now (0 … 1 — the car under it: CarSnow). */
  snowFallAt(x: number, z: number): number {
    const k = SNOW_AIR ? snowAirK(snowOutside(x, z)) : 0
    return k <= 0 ? 0 : k * this.snowCore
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
    this.blendMarsh(cam)
    this.blendSnow(cam, t)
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
      u.uSunDisc.value.copy(MOON).multiplyScalar(0.1 * night)   // (2026-12-18 — the user: "make it real dark like Over the Hill": 0.16 → 0.1)
    }
    // sky fill: the sky's average (bluer than its horizon); ground bounce: warm by day, cool and dim by night
    u.uAmbSky.value.copy(u.uSkyZenith.value).lerp(u.uSkyHorizon.value, 0.4)
    // (THE SKY BY THE HOUR — 2026-12-18, the user's Over the Hill frames: a pale bright cyan by day, cream-peach in the
    //  late afternoon, rose at sunset, violet in the blue hour — the keys above fitted to them, measured (scratchpad
    //  oursky.mjs). The land's fill takes the new sky's TINT but keeps the brightness it had (skyL: the keys' old
    //  luminance): a brighter sky doesn't wash the land out)
    { const l = 0.2126 * u.uAmbSky.value.r + 0.7152 * u.uAmbSky.value.g + 0.0722 * u.uAmbSky.value.b; u.uAmbSky.value.multiplyScalar((a.skyL + (b.skyL - a.skyL) * f) / Math.max(l, 1e-4)) }
    u.uAmbSky.value.multiplyScalar(0.62 * amb)
    u.uAmbSky.value.lerp(MOON.clone().multiplyScalar(0.045), night * 0.8)
    u.uAmbGround.value.setRGB(0.42, 0.34, 0.22).multiplyScalar(0.55 * amb + 0.12 * sunI).lerp(MOON.clone().multiplyScalar(0.025), night)
    // the LIGHT ON THE LAND keeps every colour true at every hour (the user: "when the time changes to evening, night,
    // morning, the terrain, grass and trees all change colour with it"): the sun's, the sky's and the bounce's light
    // lose most of their tint — a warm / cool hint is left, the brightness still follows the day; the SKY itself (its
    // colours, the sun's disc, the haze, the glint on the water) stays as vivid as the keyframes paint it
    // (2026-12-17 — the user's Over the Hill frames, "make proper lighting": their lit faces WARM, their shade a cool
    //  BLUE — the sun keeps more of its warmth, the sky's fill more of its blue)
    keepTint(u.uSunColor.value.copy(u.uSunDisc.value), 0.5)
    keepTint(u.uAmbSky.value, 0.62)
    keepTint(u.uAmbGround.value, 0.5)
    // a floor on the sky's fill through dusk (the land darker than by day, its colours still its own) — but deep in
    // the night it gives way (2026-10-27, the user: "night needs more darkness, like in real life"): only the moon's
    // cold light is left, the land a dark silhouette against the sky, what the headlights paint is what you see
    // (2026-12-18 — "real dark like Over the Hill": deep night's floor 0.022 → 0.009, the bounce's 0.006 → 0.0025 — the
    //  land a silhouette under the stars, what the headlights and the lamps light is what you see)
    floorLum(u.uAmbSky.value, GFX.MathUtils.lerp(0.22, 0.009, night))
    floorLum(u.uAmbGround.value, GFX.MathUtils.lerp(0.09, 0.0025, night))
    // THE VALLEY'S SHADE (2026-11-06, the user: "the valley feels empty"): a hill's sunny and shaded sides were nearly
    // one value — the land read flat. By day the sky's fill and the bounce 16 % less, the sun 6 % more: the lit faces
    // keep their brightness (and the calibrated colours), the faces turned away fall a step darker
    const vday = VALLEY_LIGHT * GFX.MathUtils.smoothstep(s, 0.05, 0.3)
    // (the fill alone moved the frame ~1 %: the WRAP is what lights a slope turned away — 0.62 on the ground, so a face
    //  at right angles to the sun took 38 % of it. A third of the wrap cut: the hills' far sides a clear step darker)
    // THE SHADE AS THEIRS (2026-12-16 — the user's Over the Hill videos: their shade by day a light, cool step down —
    // rock ~3/4 of its lit side, a tree's shadow on the grass still its colour; ours, at the sun ~9x the sky's fill, went
    // black on a hill's shaded side): by day the sky's fill and the bounce ~2.2x, the sun a tenth less, no wrap cut.
    // The night's untouched. ?shade=old: the valley's darker shade of 2026-11-06.
    if (THEIR_SHADE) {
      const dk = GFX.MathUtils.smoothstep(s, 0.02, 0.3)
      u.uAmbSky.value.multiplyScalar(1 + 0.7 * dk)
      u.uAmbGround.value.multiplyScalar(1 + 0.6 * dk)
      u.uSunColor.value.multiplyScalar(1 - 0.1 * dk)
      u.uWrapCut.value = 0
    } else {
      u.uAmbSky.value.multiplyScalar(1 - 0.22 * vday)
      u.uAmbGround.value.multiplyScalar(1 - 0.22 * vday)
      u.uSunColor.value.multiplyScalar(1 + 0.08 * vday)
      u.uWrapCut.value = 0.6 * vday
    }
    u.uRockFill.value = 1
    // (the look, round 3 — the user's Over the Hill frames: the rock a dark slate in its shade, never pale: its extra sky
    //  fill less — the light only, the rock's paint as it was)
    // (round 4 — the user: "the colour change on the rock, the pattern": two thirds off went near black in the shade, and
    //  the terrain shadow's 4 m bake drew its edge across the rock as a scalloped line — a fifth off only)
    u.uRockFill.value *= 1 - 0.2 * LOOK
    // the HAZE's colour: the horizon leaning to the zenith, much of its tint kept — far ridges go blue-grey in layers
    keepTint(u.uFogColor.value.copy(u.uSkyHorizon.value).lerp(u.uSkyZenith.value, 0.42), 0.75)
    // (… at the brightness it had before the sky by the hour — fogL: the new sky's TINT on the far land, never a white-out)
    { const l = 0.2126 * u.uFogColor.value.r + 0.7152 * u.uFogColor.value.g + 0.0722 * u.uFogColor.value.b; u.uFogColor.value.multiplyScalar((a.fogL + (b.fogL - a.fogL) * f) / Math.max(l, 1e-4)) }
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
    // (and thinner seen from high over it — 2026-12-10, the user: "the white thick fog you see on top, less thick": from a
    //  tower or the air every ray grazes kilometres of the shallow layer and the whole valley floor went under; on the
    //  ground as it was, a third of it from ~260 m up)
    // THE MORNING FOG (2026-12-18 — the user: "in morning add fog, not volumetric"): the same ground mist, from ~04:30 to
    // ~09:30 thicker (× 2.3) and deeper (× 1.4), held while the sun climbs, gone by 10 — the shaders' own height mist,
    // no new pass and nothing a frame more (out of those hours the layer is skipped on its uniform as before). ?mfog=0
    const mh = this.hour, morn = MORNING_FOG ? GFX.MathUtils.smoothstep(mh, 4.3, 5.6) * (1 - GFX.MathUtils.smoothstep(mh, 8.6, 10.0)) * (1 - 0.7 * u.uRain.value) : 0
    { const lowSun = Math.max(1 - GFX.MathUtils.smoothstep(s, 0.12, 0.42), morn), aloft = 1 - 0.65 * GFX.MathUtils.smoothstep(u.uCamPos.value.y - Math.min(this.mistFloorLow, this.mistFloor), 40, 260); u.uHazeLow.value.set(MIST_SIGMA * HAZE_K * lk * aloft * Math.min(1, Math.max(lowSun * (1 - 0.65 * night), 0.33 * night) + 0.4 * u.uRain.value) * (1 + 1.3 * morn), MIST_H * (1 + 0.4 * morn), this.mistFloorLow) }   // (none by day: the shaders skip the layer — its two exps — on a uniform)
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
    // THE SNOWLAND'S HAZE (blendSnow): whiter and a little closer as it snows — the far hills fade to a cold pale grey at
    // the brightness the haze had (never a white-out), no golden glow in it; the mist the same
    const sk = this.snow
    if (sk > 0.001) {
      const fall = sk * this.snowCore
      for (const c of [u.uFogColor.value, u.uMistColor.value]) {
        const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
        c.lerp(SNOW_HAZE.clone().multiplyScalar(l * 1.12), 0.6 * sk)
      }
      u.uHazeSun.value.lerp(u.uFogColor.value, 0.7 * sk)
      u.uFogRange.value.y *= 1 - 0.45 * fall
      // (the blizzard: a whiteout — the haze in to ~150 m, its clear ring round you to ~12 m, brighter)
      const st = sk * this.snowStorm
      if (st > 0.001) {
        u.uFogRange.value.y *= 1 - 0.75 * st
        u.uFogRange.value.x = GFX.MathUtils.lerp(u.uFogRange.value.x, 12, st)
        for (const c of [u.uFogColor.value, u.uHazeSun.value]) { const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; c.lerp(SNOW_HAZE.clone().multiplyScalar(l * 1.3), 0.5 * st) }
      }
    }
  }
}

/** The valley's clearer air and deeper shade (2026-11-06): 1 on; `?light=0` 0 — as before (the A/B). */
/** The valley's fog density (`?fog=`: 1 the default, 0 none — the old clear air — 2 twice as thick). */
const FOG_K = typeof location !== 'undefined' ? Number(urlParams().get('fog') ?? 1) : 1
/** Greywater Marsh's own air — its fog, rain, wet ground (blendMarsh); ?marsh=0 none */
const MARSH_AIR = typeof location === 'undefined' || urlParams().get('marsh') !== '0'
/** the snowland's own air — its sky, haze, the rain as snow, the fall's density (blendSnow); ?snowair=0 none (no flakes either) */
const SNOW_AIR = typeof location === 'undefined' || urlParams().get('snowair') !== '0'
/** the snowland's roads filling in with fresh snow (blendSnow → uSnowFill, Terrain.ts); ?snowfill=0 never */
const SNOW_FILL = typeof location === 'undefined' || urlParams().get('snowfill') !== '0'
const VALLEY_LIGHT = typeof location !== 'undefined' && urlParams().get('light') === '0' ? 0 : 1
/** THE SHADE AS THEIRS (2026-12-16): a light, cool shade by day — ?shade=old the darker one (Atmosphere update). */
const THEIR_SHADE = typeof location !== 'undefined' && urlParams().get('shade') === 'theirs'
const QS = typeof location !== 'undefined' ? urlParams() : new URLSearchParams()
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
// (0.6 since 2026-12-07, docs/NEXT_farground.md — the user, from a hill and the plane: the land past ~500 m washed
//  to white even at noon, the meadows milky; `?hz=1` the haze as it was. No cost either way: abq.mjs hill / air400)
const HAZE_K = Number(QS.get('hz') ?? 0.6)
/** The height fog: density at the floor (1/m), the thin air's share above it, its height scale (m). */
const HAZE_SIGMA = Number(QS.get('hzs') ?? 0.0015), HAZE_BASE = Number(QS.get('hzb') ?? 0.28), HAZE_H = Number(QS.get('hzh') ?? 130)
/** The ground mist (uHazeLow): its density at the floor at its thickest (1/m: half gone ~85 m into it), its height scale (m). `?gm=` scales it (0: none — the A/B). */
/** ?mfog=0: no morning fog (the A/B) */
const MORNING_FOG = QS.get('mfog') !== '0'
const MIST_SIGMA = 0.008 * Number(QS.get('gm') ?? 1), MIST_H = Number(QS.get('gmh') ?? 11)
/** The far haze's tint (unit-ish luminance): a peach-lilac. */
const HAZE_FAR = new GFX.Color(0.95, 0.93, 1.12)
/** the snowland's haze: a cold pale grey (its brightness the haze's own — blendSnow) */
const SNOW_HAZE = new GFX.Color(0.93, 0.97, 1.07)

/** First line of every world fragment shader (GLSL3: three's tone-map / colour-space chunks write gl_FragColor). */
export const FRAG_OUT = /* glsl */ `
layout(location = 0) out highp vec4 pc_fragColor;
#define gl_FragColor pc_fragColor
`

/** Uniform declarations + the shared functions. Include in vertex AND fragment shaders that need them. */
/** the cloud layer's steps a ray (Cloud.ts — ?dkn=n: the A/B of its cost; 3 … 6 cost +0.31 … +0.47 ms in the air on the
 *  phone profile) */
const DK_N = Math.max(0, Math.min(8, Math.round(Number(gameParams().get('dkn') || 6))))
export const ATMOS_GLSL = /* glsl */ `
${NO_BANKS ? "#define NO_BANKS" : ""}
${QS.get("farwhite") === "1" ? "#define FAR_WHITE" : ""}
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
uniform sampler2D uNoise;
uniform float uNight;
uniform float uRockFill;
uniform float uRockCool;
uniform float uWrapCut;
uniform vec4 uHeadL;
uniform vec3 uHeadR;
uniform vec3 uHeadDir;
uniform vec3 uHeadUp;
uniform vec4 uTail;
uniform float uHeadReal;
uniform mat4 uLampVP;
uniform vec4 uLampNF;
uniform sampler2D uLampDepth;
uniform vec4 uFire;
uniform float uLamps;
uniform float uCloud;
uniform float uRain;
uniform float uMarsh;
uniform vec2 uSnowFog;
uniform float uWet;
uniform vec2 uWind;
uniform float uGlow;
uniform float uMist;
uniform vec3 uMistColor;
uniform float uHighMist;
uniform vec4 uDeck;
uniform vec3 uDeckColor;
uniform vec4 uHaze;
uniform vec3 uHazeLow; // the ground mist: density at its floor, height scale, its floor's height
uniform vec3 uHazeSun;
// (the player's own car takes less of the mist — MIST_K 0.45, Vehicle.ts: it stays readable a few metres off)
#ifndef MIST_K
#define MIST_K 1.0
#endif
// how far the sky and the haze have gone to the mist (0 … 1)
float mistK() { return smoothstep(0.05, 0.55, uMist); }
// THE HEIGHTS' MIST (2026-12-16 — the user, up on a high top: "there was a 'koda manju' feel … it's gone now … on high
// places we normally have mists … but don't make far hills white"): a veil of the mist's colour over what's round you
// — thin at your feet, most of it a few hundred metres off — and none past ~1.6 km: the far hills keep the haze's
// colour and amount as they are. Not the pass's cloud (uMist: the sky and the haze gone white with it). L: how far.
float highVeil(float L) { return uHighMist * 0.5 * (1.0 - exp(-L / 120.0)) * (1.0 - smoothstep(600.0, 1600.0, L)); }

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
  // (its reach: uHeadL.w — 1 a car's lamps, more a plane's landing light: 3.5, out to ~160 m)
  float rk = max(1.0, uHeadL.w);
  float b = (1.0 - smoothstep(0.78, 1.0, r)) * (1.0 - smoothstep(16.0 * rk, 46.0 * rk, a)) * smoothstep(0.3, 1.2, a)
          * (0.45 + 0.55 * (1.0 - smoothstep(0.0, 0.6, r)));
  float q = b * 3.0;
  return (floor(q) + smoothstep(0.3, 0.7, fract(q))) / 3.0;
}
// REAL HEADLIGHTS (2026-12-20 — the user: "real light … like in Over the Hill", only where the machine holds 150 fps
// with it: LampShadow.ts): each lamp a soft cone (wide and low, aimed a little down) with a hotter core, falling off
// with distance, lighting what faces it — and THE SHADOWS: a depth image drawn from between the lamps each frame
// (renderer.lampView), read here with four taps, so a trunk, a rock, a wall or a car throws its shadow down the beam.
float lampDist(float D) { float n = uLampNF.x, f = uLampNF.y, z = 2.0 * D - 1.0; return 2.0 * f * n / (z * (f - n) + f + n); }
float lampTap(vec2 uv, float d, float bias) {
  float D = textureLod(uLampDepth, uv, 0.0).r;
  return D <= 0.0 || lampDist(D) > d - bias ? 1.0 : 0.0;
}
float lampShadow(vec3 wpos, vec3 N, float ndl) {
  if (uLampNF.x <= 0.0) return 1.0;
  vec4 c = uLampVP * vec4(wpos, 1.0);
  if (c.w < 0.3) return 1.0;
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  float d = c.w;
  // (a slope's bias: the ground in the beam is met at a few degrees — one texel spans most of a metre down the road)
  float bias = 0.04 + 0.0025 * d / max(ndl, 0.08);
  vec2 o = uLampNF.zw * 0.75;
  return 0.25 * (lampTap(uv + vec2(-o.x, -o.y), d, bias) + lampTap(uv + vec2(o.x, -o.y), d, bias)
               + lampTap(uv + vec2(-o.x, o.y), d, bias) + lampTap(uv + vec2(o.x, o.y), d, bias));
}
float realBeam(vec3 lamp, vec3 wpos) {
  vec3 v = wpos - lamp;
  float a = dot(v, uHeadDir);
  if (a < 0.2) return 0.0;
  vec3 side = normalize(cross(uHeadDir, uHeadUp));
  vec2 ang = vec2(dot(v, side), dot(v, uHeadUp) + 0.07 * a) / a;
  // (a low beam's cut-off: sharp above its aim, wide below it — the road lit from a few metres ahead of the bumper)
  float r = length(ang / vec2(0.46, ang.y > 0.0 ? 0.16 : 0.42));
  float d2 = dot(v, v);
  return (1.0 - smoothstep(0.55, 1.15, r)) * (0.55 + 0.45 * (1.0 - smoothstep(0.0, 0.5, r)))
       * smoothstep(0.2, 1.0, a) / (1.0 + d2 / 220.0) * (1.0 - smoothstep(2304.0, 4900.0, d2));
}
// The car's lights on a surface at wpos (normal N): the two painted beams, and behind the car the BRAKE lights' red
// pool on the ground (strong at night, a hint by day).
vec3 headlight(vec3 albedo, vec3 N, vec3 wpos) {
  vec3 c = vec3(0.0);
  if (uHeadReal > 0.5 && uHeadL.w > 0.5 && uHeadL.w < 1.5) {
    float b = (realBeam(uHeadL.xyz, wpos) + realBeam(uHeadR, wpos)) * 0.6;
    if (b > 0.001) {
      // (a broken lamp's place is far under the ground: the light from the other)
      vec3 mid = uHeadL.y < -5000.0 ? uHeadR : uHeadR.y < -5000.0 ? uHeadL.xyz : (uHeadL.xyz + uHeadR) * 0.5;
      vec3 L = normalize(mid - wpos);
      float ndl = dot(N, L);
      float sh = lampShadow(wpos + N * (0.02 + 0.003 * length(mid - wpos)), N, max(ndl, 0.0));
      c += albedo * vec3(1.0, 0.9, 0.74) * (5.5 * b * (0.2 + 0.8 * sqrt(max(ndl, 0.0))) * sh * mix(0.45, 1.0, uNight));
    }
  } else if (uHeadL.w > 0.5) {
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
  // (the marsh's fog: blue-grey, the mist's brightness — fogAmountL)
  if (uMarsh > 0.001) c = mix(c, uMistColor * vec3(0.8, 0.9, 1.0) * 0.92, uMarsh);
  // (the snowland's fog: the mist's colour, a cold white — Atmosphere.blendSnow)
  if (uSnowFog.x > 0.001) c = mix(c, uMistColor * vec3(0.98, 1.0, 1.05) * 1.06, uSnowFog.x);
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
    // (capped — 2026-12-10: from up on a ridge the rays down into a valley 100 m under the mist's floor met it at e×
    //  its density for a kilometre, ~90 % white; on the ground 150 m into it is ~0.5, as before)
    float tl = min(uHazeLow.x * d * m2 * (2.0 * k - 1.0), 1.0);
    low = tl / max(tau + tl, 1e-4);
    tau += tl;
  }
  return min(1.0 - exp(-tau), 0.975);
}
float hazeAmount(vec3 wpos) { float low; return hazeAmountL(wpos, low); }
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
  // GREYWATER MARSH'S FOG (2026-12-17 — the user's video: thick, low and blue-grey; ~60–120 m of sight, the user: 10 %
  // less): from the camera in the marsh — lakeland.ts marshK, Atmosphere.blendMarsh; one exp a pixel, NO MARCHING (the
  // user: "dont use volumetric fog, it will break low end"). Here, so every shader that hazes takes it (the bushes' own
  // too); its colour fogColorK's. The sky's: Sky.ts.
  if (uMarsh > 0.001) f = 1.0 - (1.0 - f) * (1.0 - (1.0 - exp(-max(length(wpos - uCamPos) - 8.0, 0.0) / 58.0)) * 0.875 * uMarsh);
  // THE SNOWLAND'S FOG (Atmosphere.blendSnow — uSnowFog): a veil as it snows, a whiteout in a blizzard; one exp, no marching
  if (uSnowFog.x > 0.001) f = 1.0 - (1.0 - f) * (1.0 - (1.0 - exp(-max(length(wpos - uCamPos) - 6.0, 0.0) / uSnowFog.y)) * uSnowFog.x);
  return f;
}
float fogAmount(vec3 wpos) { float low; return fogAmountL(wpos, low); }
// THE CLOUD LAYER ROUND THE PLANE (2026-12-07 — the user: "when the plane or the camera reaches ~100–150 m, a fog
// under it, as if we fly through cloud"; then "thicker, more cover, like real cloud — now I see lines on the ground:
// make it near the plane, like a volumetric fog, but a cheap filter"). A layer of cloud between uDeck.y and uDeck.z
// (Cloud.ts: ~100 m under the height you fly at to ~50 m over it, eased — climb fast and it's under you), its puffs
// the paint noise (two fetches at two scales, lod 0 — its texels 12 m and 5 m, bigger than a pixel up here), each puff
// as tall as it is thick (its floor flat, its top domed). MARCHED: DECK_N steps along the ray's stretch in the layer
// (nearest first, closer together near you; the puffs' edges soft enough that the steps don't show — a random shift
// of them was grain; the far ones read the noise too, so the layer's far tops are ragged, not a ruled line at eye
// level), past DECK_FAR m a thin mean. So the puffs stand in the air round you, at their own distance, and hills
// rise out of it — not a pattern on the ground. Skipped on a uniform when it's off (on the ground: always).
const int DECK_N = ${DK_N};
const float DECK_COVER = ${DECK_COVER.toFixed(3)};   // (Cloud.ts: where a puff starts in the noise)
const float DECK_FAR = 4000.0;
// the layer's shape by height h (0 its floor … 1 its top): flat floors, domed tops — thick cloud stands tall, thin
// only low; at the height you fly a puff's top here and there; at the layer's top none at all (the tallest cut flat
// there were a ruled line)
float deckShape(float h) { float x = max(h - 0.25, 0.0) * 1.3333; return smoothstep(0.0, 0.3, h) * (1.0 - x * x); }
// x: how much of the ray's light it takes (0 … 1), y: how high in the layer what it meets is (its light: the tops
// sunlit), z: (unused)
vec3 deckAmount(vec3 wpos, vec3 v, float L) {
  float ya = uCamPos.y, lo = uDeck.y, hi = uDeck.z;
  if (max(ya, wpos.y) < lo || min(ya, wpos.y) > hi) return vec3(0.0);
  vec3 dir = v / max(L, 1e-3);
  // the ray's stretch inside the layer
  float t0 = 0.0, t1 = L;
  if (abs(dir.y) > 1e-5) { float ta = (lo - ya) / dir.y, tb = (hi - ya) / dir.y; t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb)); }
  if (t1 <= t0) return vec3(0.0);
  // the steps: at FIXED distances from where the ray enters (on a cube — with 6: 9, 83, 324, 842, 1750, 3160 m, each
  // standing for its stretch), the last cut where the ray ends — so a hill behind the cloud doesn't move them (spread
  // over the ray's own length, the far ridges showed through as ghost bands). All that's the ray's worked out once.
  float ih = 1.0 / (hi - lo), h0 = (ya - lo) * ih, dh = dir.y * ih;
  vec2 q0 = (uCamPos.xz + uWind * uTime * 3.0) * (1.0 / 3200.0), dq = dir.xz * (1.0 / 3200.0);
  mat2 R = mat2(0.8, -0.6, 0.6, 0.8) * 2.56;   // (the second set: turned, 1 250 m)
  vec2 r0 = R * q0 + 0.37, dr = R * dq;
  float tau = 0.0, lit = 0.0, wsum = 0.0, ta = t0;
  for (int i = 0; i < DECK_N; i++) {
    float c = float(i + 1) / float(DECK_N);
    float tb = min(t0 + DECK_FAR * c * c * c, t1);
    if (tb <= ta) break;
    float t = 0.5 * (ta + tb), w = tb - ta;
    ta = tb;
    float n = textureLod(uNoise, q0 + dq * t, 0.0).r * 0.65 + textureLod(uNoise, r0 + dr * t, 0.0).g * 0.35;
    float h = clamp(h0 + dh * t, 0.0, 1.0);
    // (far off its edges softer: a step there stands for hundreds of metres — sharp, a puff was a cut-out)
    float s = t * 0.00012;
    float sh = deckShape(h);
    // (none where the layer's shape is none — its top: the far steps' softness put cloud there, a ruled line along it)
    float e = clamp((n - DECK_COVER + 0.4 * sh + s) / (0.12 + 2.0 * s), 0.0, 1.0) * smoothstep(0.0, 0.2, sh) * w;
    // (its light: the height of what's seen first — what's behind it weighed by what gets through)
    float k = e * max(1.0 - uDeck.x * tau, 0.0);
    lit += k * h; wsum += k;
    tau += e;
  }
  // (beyond: the cover's mean at the height the ray is at by then — none at its top: no sharp edge where the far rays
  //  leave it)
  float rest = min(t1 - t0 - DECK_FAR, 2500.0);
  if (rest > 0.0) tau += 0.3 * smoothstep(-0.15, 0.15, 0.4 * deckShape(clamp(h0 + dh * (t0 + DECK_FAR + 0.5 * rest), 0.0, 1.0)) - 0.36 - (DECK_COVER - 0.86)) * rest;
  // (never a blanket: the land always shows a little through it — 2026-12-10, the user: "less thick")
  // (and thinner with distance: a grazing ray crosses kilometres of it — a white wall over the far land, the user's
  //  frame: wisps and the haze out there, the layer itself round you)
  return vec3(0.6 * (1.0 - 0.65 * smoothstep(500.0, 2600.0, L)) * (1.0 - exp(-uDeck.x * tau)), wsum > 1e-4 ? lit / wsum : 0.7, 0.0);
}
vec3 deckOver(vec3 fc, vec3 d3) { return mix(mix(fc, uDeckColor * 0.74, 0.55), uDeckColor, smoothstep(0.15, 0.95, d3.y)); }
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
#ifndef FAR_WHITE
  // THE FAR RANGES KEEP THEIR SHAPE (2026-12-01, the user: "why are all far away mountains pure white"): 5–8 km off the
  // haze was 97.5 % of a mountain, its colour brought up to the horizon's sky — every far range a pale cut-out of the
  // sky (white by day, glowing at dusk). Past ~2 km (all of it by 6.5 km) the haze a quarter darker — not toward the
  // sun, where the air does glow — and never quite all of it: 8 % of the land's own light and shade left. Blue-grey
  // layers under the sky, not white. (?farwhite=1: as it was — the A/B)
  float farK = smoothstep(2200.0, 6500.0, L) * (1.0 - clamp(dot(dir, uSunDir) * 1.3, 0.0, 1.0) * (1.0 - uNight));
  fc *= 1.0 - 0.24 * farK;
  f = min(f, 1.0 - 0.08 * farK);
#endif
  // (the deck: its own light — the sunlit tops — over the haze's, by its share of what's hidden)
  // (its colour: the sunlit tops where it's thick, the air's own grey-blue where thin — and lumps of light and shade)
  if (uDeck.x > 0.0) {
    vec3 d3 = deckAmount(wpos, v, L);
    float dk = d3.x;
    vec3 dc = deckOver(fc, d3);
    fc = mix(fc, dc, dk / max(dk + f * (1.0 - dk), 1e-4));
    f = 1.0 - (1.0 - f) * (1.0 - dk);
  }
  vec3 r = mix(col, fc, f);
  if (uHighMist > 0.001) r = mix(r, uMistColor, highVeil(L));
  return r;
}

// Ambient: sky from above, warm bounce from below.
vec3 ambient(vec3 N) {
  return mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5);
}

// STYLIZED ROCK FILL (2026-10-27, Over the Hill's soft pale rock: its shade a light blue-grey, never near black — ours
// lit 8 : 1 sun to shade went black): the sky's light again, strongest on the faces turned from the sun — the cool of
// the shade. Rock only (the terrain's rock, the boulders); it follows the sky, so the nights stay dark.
vec3 rockFill(vec3 albedo, vec3 N) { return albedo * uAmbSky * (0.45 + 0.8 * (1.0 - clamp(dot(N, uSunDir) * 1.5, 0.0, 1.0))) * uRockFill; }
// THE ROCK'S SHADE AS THEIRS (2026-12-16 — the user's Over the Hill videos: their rock out of the sun a light blue-grey,
// ~3/4 of its lit side (measured: lit 173 168 166, shade 116 130 143); ours went BLACK — the sun ~9x the sky's fill):
// the fill stronger and cooler where the rock is turned from the sun OR in a hill's shadow (sun: the terrain's shadow,
// 0 … 1). It follows the sky — the nights stay dark. uRockCool 0: rockFill as before (?rockfill=old).
// (2026-12-17 — the user's frames: their rock in shade is a DEEP SLATE BLUE, lit a pale grey-lavender: the shade's fill
//  on rock is the sky's blue, strong — the light, the rock's grey paint under it as it is)
vec3 rockFillS(vec3 albedo, vec3 N, float sun) {
  float away = max(1.0 - clamp(dot(N, uSunDir) * 1.5, 0.0, 1.0), (1.0 - sun) * uRockCool);
  vec3 sky = uAmbSky * mix(vec3(1.0), vec3(0.26, 0.56, 1.3), uRockCool);
  return albedo * sky * (0.45 + 0.8 * away) * uRockFill * (1.0 + 1.1 * uRockCool * away);
}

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
