import * as GFX from './gfx'
import { DECK_COVER, type Atmosphere } from './Atmosphere'
import type { MapData } from './MapData'
import { gameParams } from '../settings'
import { samplePaint } from './noiseTex'

/**
 * THE CLOUD LAYER ROUND THE PLANE (2026-12-07 — the user: "when the plane flies or the camera reaches ~100 or 150 m,
 * add a fog filter under it so it looks real, like we fly through cloud; no cost, no fps drop — we're in the sky, we
 * needn't draw things on the ground"; then "thicker, more cover, like real cloud — I see lines on the ground: make it
 * near the plane, like a volumetric fog, but a cheap filter").
 *
 * A layer of puffy cloud from BELOW m under the height you fly at to ABOVE m over it (at your height the tallest
 * puffs' tops, below you the thick of it) — that height eased over FOLLOW s,
 * so a fast climb takes you out over its tops and it rises round you again in level flight; its floor never under
 * FLOOR m over the land's mean round you (~700 m: the peaks stand out of it). Atmosphere.ts deckAmount marches it
 * (DECK_N steps, the paint noise's two fetches each) and the sky draws it too. It forms as you climb past ON_LO …
 * ON_HI m over the land, and clears as you come down under them (a landing is never flown blind). In a puff the haze
 * and the sky go to it (uMist, with the pass's cloud — the same noise read here). On the ground it's never on: the
 * shaders skip it on its uniform.
 *
 * WHAT ISN'T DRAWN up there: the grass, over ALOFT m (Grass.aloft — every blade under a pixel: the picture the same).
 * ?deck=0: no clouds (the A/B); ?aloft=0: the grass drawn however high.
 */
const BELOW = 100, ABOVE = 50
const FLOOR = 60
const FOLLOW = 12
const ON_LO = 90, ON_HI = 150
/** density inside a puff (1/m): ~60 m to be half hidden (2026-12-10 — the user's frame, a thick white blanket: "the
 *  white thick fog needs to be less thick" — 0.035 then, ~20 m) */
const DENSITY = 0.011

const ALOFT_ON = 150, ALOFT_OFF = 140
const DECK = gameParams().get('deck') !== '0'
const ALOFT = gameParams().get('aloft') !== '0'

export class Cloud {
  /** the layer now: 0 none … 1 full (eased) */
  k = 0
  /** how far into a puff the camera is (0 … 1) — the sky and the haze go to it */
  inside = 0
  /** the camera's height over the ground under it (m) */
  agl = 0
  /** the layer's floor and top (m) */
  lo = 0
  hi = 0
  private ref = NaN
  private H = 0
  private lx = 0
  private lz = 0
  private readonly px: [number, number, number, number] = [0, 0, 0, 0]

  constructor(private readonly o: { map: () => MapData; atmos: Atmosphere; grass: () => { aloft: boolean } | null; /** in the air — the plane flown or ridden, the parachute: the only time the layer forms */ air?: () => boolean }) {}

  /** After PassMist.update (the mist is the thicker of the two). */
  update(dt: number, cam: GFX.Vector3): void {
    const map = this.o.map(), u = this.o.atmos.uniforms
    this.agl = cam.y - map.height(cam.x, cam.z)
    const g = this.o.grass()
    if (g) g.aloft = ALOFT && (g.aloft ? this.agl > ALOFT_OFF : this.agl > ALOFT_ON)
    if (!DECK) return
    // the land's mean round the camera, eased (a glide over a ridge doesn't lift it at once)
    let m = map.height(cam.x, cam.z)
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; m += map.height(cam.x + Math.cos(a) * 700, cam.z + Math.sin(a) * 700) }
    m /= 9
    // (snapped where there's no layer yet, or the camera was put far off — a map's jump, the free camera's teleport)
    const snap = Number.isNaN(this.ref) || this.k === 0 || Math.hypot(cam.x - this.lx, cam.z - this.lz) > 300
    if (snap) { this.ref = m; this.H = cam.y }
    else { this.ref += (m - this.ref) * Math.min(1, dt / 8); this.H += (cam.y - this.H) * Math.min(1, dt / FOLLOW) }
    this.lx = cam.x; this.lz = cam.z
    const lo = Math.max(this.H - BELOW, this.ref + FLOOR), hi = Math.max(this.H + ABOVE, lo + 130)
    this.lo = lo; this.hi = hi
    // forms as you climb past ON_LO … ON_HI, clears as you come down
    // (and only well up over the ground under you too — 2026-12-10: a camera 45 m over a high ridge stood 150 m over
    //  the land's mean and flew in a white-out)
    // (ONLY IN THE AIR — 2026-12-14, the user's video: a car's camera zoomed far out stood 150 m over the land and the
    //  layer formed round IT: a brown veil over everything but a clear circle under the camera, round the car)
    const kTo = this.agl < 12 || (this.o.air && !this.o.air()) ? 0 : GFX.MathUtils.smoothstep(cam.y - this.ref, ON_LO, ON_HI) * GFX.MathUtils.smoothstep(this.agl, 60, 120)
    this.k += (kTo - this.k) * Math.min(1, dt * (kTo > this.k ? 0.5 : 0.4))
    if (this.k < 0.002 && kTo === 0) this.k = 0
    u.uDeck.value.set(DENSITY * this.k, lo, hi, 0)
    // in a puff: Atmosphere.ts deckDens at the camera (the same noise, the same shape)
    const t = u.uTime.value, qx = cam.x + u.uWind.value.x * t * 3, qz = cam.z + u.uWind.value.y * t * 3
    const n = samplePaint(qx / 3200, qz / 3200, this.px)[0] * 0.65 + samplePaint((0.8 * qx + 0.6 * qz) / 1250 + 0.37, (-0.6 * qx + 0.8 * qz) / 1250 + 0.37, this.px)[1] * 0.35
    const h = GFX.MathUtils.clamp((cam.y - lo) / (hi - lo), 0, 1)
    const shape = GFX.MathUtils.smoothstep(h, 0, 0.3) * (1 - (Math.max(h - 0.25, 0) / 0.75) ** 2)
    const d = cam.y < lo || cam.y > hi ? 0 : GFX.MathUtils.smoothstep(n - DECK_COVER + 0.4 * shape, 0, 0.12)
    // (eased a little: a wisp's edge passed at 50 m/s is a breath of white, not a flash)
    this.inside += (this.k * d - this.inside) * Math.min(1, dt * 4)
    // (a puff's white-out lighter — 2026-12-10, the user: "the white thick fog … less thicker": 0.8 before)
    if (this.inside * 0.45 > u.uMist.value) u.uMist.value = this.inside * 0.45
    // its tops lit: the sun's light and the sky's on a white cloud, the night's dim grey (as the mist's)
    const c = u.uDeckColor.value
    c.copy(u.uMistColor.value).multiplyScalar(0.6)
    c.r += u.uSunColor.value.r * 0.24 + u.uAmbSky.value.r * 0.5
    c.g += u.uSunColor.value.g * 0.24 + u.uAmbSky.value.g * 0.5
    c.b += u.uSunColor.value.b * 0.24 + u.uAmbSky.value.b * 0.5
  }
}
