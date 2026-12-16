import { urlParams } from '../devtools'
import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import type { World } from './World'

/**
 * THE CLOUD ON THE PASS (Atmosphere uMist): it thickens as you climb the Great Cliff's ledge road toward the top of
 * the pass (meta.gate — valley_cliff.py: where, how high; `mist`: the heights y0 → y1 it builds over, within r m of
 * it) and is at its thickest (~10 m to see) at the top. Was the crossing's (Crossing.ts — the desert beyond the gate,
 * removed 2026-11-18, the user: "delete the desert and the path to desert" — the cliff and its road kept, the gate
 * gone): the same cloud, the same place.
 *
 * OFF (2026-12-15 — the user, docs/BUGS_1215.md §4: on a hill by "The Twin Guardians of Lantern Hill", 320 m from the
 * old gate, "everything past a few metres a milky white"): the gate and its road's end are gone, the cloud stayed —
 * 520 m round the gate (fading to 820 m), thick from 300 m up: every hilltop of that corner of the outland in it. No fog
 * in the world, the haze is enough (the user, 2026-11-29). ?passmist=1: as it was (the A/B).
 */
const PASS_MIST = typeof location !== 'undefined' && urlParams().get('passmist') === '1'
/**
 * THE HEIGHTS' MIST (2026-12-16 — the user: "from the top of a hill there was a 'koda manju' (mist) feel, it's gone now
 * … on high places we normally have mists … but don't make far hills white … a filter, nothing that costs more"):
 * Atmosphere's uHighMist — a veil over the land round you on high ground (the ground under you from HIGH0 m, all of it
 * from HIGH1: the valley's median is 126 m, the outland's top tenth ~400), none on the far hills (highVeil: nothing past
 * ~1.6 km), none in the air (the cloud deck's). No draw, no texture: a mix in the fog every surface has already.
 * ?highmist=0: none (the A/B).
 */
const HIGH_MIST = typeof location === 'undefined' || urlParams().get('highmist') !== '0'
const HIGH0 = 260, HIGH1 = 420
export class PassMist {
  /** The mist now (eased toward its target). */
  mist = 0
  /** the heights' mist now, 0 … 1 (eased: climbing into it over a few seconds, not switched on) */
  high = 0

  constructor(private readonly o: { world: () => World; atmos: Atmosphere }) {}

  update(dt: number, cam: GFX.Vector3): void {
    const G = PASS_MIST ? this.o.world().map.meta.gate : null
    const u = this.o.atmos.uniforms
    {
      const S = GFX.MathUtils.smoothstep
      const g = HIGH_MIST ? this.o.world().map.height(cam.x, cam.z) : 0
      const t = HIGH_MIST ? S(g, HIGH0, HIGH1) * (1 - S(cam.y - g, 40, 120)) : 0
      this.high += (t - this.high) * Math.min(1, dt * 0.4)
      if (Math.abs(t - this.high) < 0.002) this.high = t
      u.uHighMist.value = this.high
    }
    if (!G) {
      this.mist = Math.max(0, this.mist - dt)
      u.uMist.value = this.mist
      return
    }
    const S = GFX.MathUtils.smoothstep
    const m = G.mist ?? { y0: G.y - 150, y1: G.y - 10, r: 500 }
    const dCam = Math.hypot(cam.x - G.x, cam.z - G.z)
    const target = (1 - S(dCam, m.r, m.r + 300)) * S(cam.y, m.y0, m.y1) * (0.6 + 0.4 * (1 - S(dCam, 40, 300)))
    this.mist += (target - this.mist) * Math.min(1, dt * 1.2)
    u.uMist.value = this.mist < 0.002 ? 0 : this.mist
  }
}
