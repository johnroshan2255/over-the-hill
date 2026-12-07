import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import type { MapData } from './MapData'
import { gameParams } from '../settings'

/**
 * THE CLOUD DECK UNDER THE PLANE (2026-12-07 — the user: "when the plane flies or the camera reaches ~100 or 150 m,
 * add a fog filter under it so it looks real, like we fly through cloud; no cost, no fps drop — we're in the sky, we
 * needn't draw things on the ground").
 *
 * A slab of cloud lying DECK_LO … DECK_HI m over the land under you (its faces soft) (its height the land's mean ~700 m round, eased as
 * you fly: the peaks stand out of it), drifting in thick and thin patches (Atmosphere.ts deckAmount: the stretch of a
 * ray inside the slab, analytic as the ground mist — no fetch, no draw). It forms as you climb past ON_LO … ON_HI m over
 * the ground, stays while you're in it or over it, and clears once you're down under it (below LO_OFF); flown into, it is
 * all round you — the haze and the sky go to it (uMist, with the pass's cloud). On the ground it's never on: the shaders
 * skip it on its uniform.
 *
 * WHAT ISN'T DRAWN up there: the grass, over ALOFT m (Grass.aloft — every blade under a pixel: the picture the same).
 * ?deck=0: no deck (the A/B); ?aloft=0: the grass drawn however high.
 */
const DECK_LO = 40, DECK_HI = 105
const ON_LO = 110, ON_HI = 160
const LO_OFF = 30
/** density at the thickest (1/m): looking straight down through all of it (~41 m of whole density — its faces soft:
 *  Atmosphere.ts deckRise), ~80 % hidden */
const DENSITY = 0.04
const ALOFT_ON = 150, ALOFT_OFF = 140
const DECK = gameParams().get('deck') !== '0'
const ALOFT = gameParams().get('aloft') !== '0'

export class Cloud {
  /** the deck now: 0 none … 1 full (eased) */
  k = 0
  /** how far into the cloud the camera is (0 … 1) — the sky and the haze go to it */
  inside = 0
  /** the camera's height over the ground under it (m) */
  agl = 0
  private ref = NaN
  private kTo = 0
  private lx = 0
  private lz = 0

  constructor(private readonly o: { map: () => MapData; atmos: Atmosphere; grass: () => { aloft: boolean } | null }) {}

  /** After PassMist.update (the mist is the thicker of the two). */
  update(dt: number, cam: GFX.Vector3): void {
    const map = this.o.map(), u = this.o.atmos.uniforms
    this.agl = cam.y - map.height(cam.x, cam.z)
    const g = this.o.grass()
    if (g) g.aloft = ALOFT && (g.aloft ? this.agl > ALOFT_OFF : this.agl > ALOFT_ON)
    if (!DECK) return
    // the land's mean round the camera — the deck lies on it, eased (a glide over a ridge doesn't lift it at once)
    let m = map.height(cam.x, cam.z)
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; m += map.height(cam.x + Math.cos(a) * 700, cam.z + Math.sin(a) * 700) }
    m /= 9
    // (snapped where the deck isn't yet, or the camera was put far off — a map's jump, the free camera's teleport)
    if (Number.isNaN(this.ref) || this.k === 0 || Math.hypot(cam.x - this.lx, cam.z - this.lz) > 300) this.ref = m
    else this.ref += (m - this.ref) * Math.min(1, dt / 8)
    this.lx = cam.x; this.lz = cam.z
    const lo = this.ref + DECK_LO, hi = this.ref + DECK_HI, over = cam.y - this.ref
    // forms over ON_LO … ON_HI; kept in it and just over it; gone under it
    if (over > ON_LO) this.kTo = Math.max(this.kTo, GFX.MathUtils.smoothstep(over, ON_LO, ON_HI))
    if (over < LO_OFF || this.agl < 12) this.kTo = 0
    this.k += (this.kTo - this.k) * Math.min(1, dt * (this.kTo > this.k ? 0.5 : 0.35))
    if (this.k < 0.002 && this.kTo === 0) this.k = 0
    const t = u.uTime.value, wx = u.uWind.value.x * t * 3, wz = u.uWind.value.y * t * 3
    u.uDeck.value.set(DENSITY * this.k, lo, hi, 0)
    // in it: the cloud's cover where you are × its density there (its lumpy top, its soft faces — Atmosphere.ts
    // deckAmount / deckRise)
    const cv = deckCover(cam.x + wx, cam.z + wz, 0), h1 = hi - 40 * (1 - cv), l1 = lo + 8 * (1 - cv), w = h1 - l1
    const depth = GFX.MathUtils.smoothstep(cam.y, l1, l1 + 0.3 * w) * (1 - GFX.MathUtils.smoothstep(cam.y, h1 - 0.38 * w, h1))
    this.inside = this.k * depth * cv
    if (this.inside > u.uMist.value) u.uMist.value = this.inside * 0.85
    // its tops lit: the sun's light and the sky's on a white cloud, the night's dim grey (as the mist's)
    const c = u.uDeckColor.value
    c.copy(u.uMistColor.value).multiplyScalar(0.6)
    c.r += u.uSunColor.value.r * 0.24 + u.uAmbSky.value.r * 0.5
    c.g += u.uSunColor.value.g * 0.24 + u.uAmbSky.value.g * 0.5
    c.b += u.uSunColor.value.b * 0.24 + u.uAmbSky.value.b * 0.5
  }
}

/** Atmosphere.ts deckCover's CPU copy (the same sines) */
function deckCover(x0: number, z0: number, w: number): number {
  const x = x0 + Math.sin(z0 * 0.0023 + 1.1) * 120, z = z0 + Math.sin(x0 * 0.0027 + 0.3) * 120
  const f = Math.sin(x * 0.041 + z * 0.017 + 0.7) * Math.sin(z * 0.037 - x * 0.021 + 2.2) + 0.5 * Math.sin((x + 1.7 * z) * 0.029 + 4.1)
  const c = Math.sin(x * 0.0071 + z * 0.0029 + w) * Math.sin(z * 0.0066 - x * 0.0031 + 1.3) + 0.6 * Math.sin((x - z) * 0.0043 + 2.1)
    + 0.35 * Math.sin(x * 0.017 + z * 0.011 + 0.4) * Math.sin(z * 0.019 - x * 0.008) + 0.22 * f
  return GFX.MathUtils.smoothstep(c, 0.05, 0.75)
}
