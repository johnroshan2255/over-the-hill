import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { Builder, type CullPart, cullHidden, splitMeshes, SURF, woodMaterial } from './Bridges'
import type { Horizon } from './Horizon'
import { barrel, C, crate, dock, fence, pickup, rbox, rowboat, tentA, woodpile } from './Kit'
import { cabin, type Ctx, deadTree } from './Locations'
import type { MapData } from './MapData'
import type { Tier } from './quality'
import type { TerrainShadow } from './TerrainShadow'
import { DAILY_CRATE, isleKing, isleOf } from './isle'

const V = (x: number, y: number, z: number) => new GFX.Vector3(x, y, z)
const Y = new GFX.Vector3(0, 1, 0)
type Col = { c: GFX.Vector3; h: GFX.Vector3; q: GFX.Quaternion; ground: boolean }

/**
 * WHAT STANDS ON THE LAKE'S ISLAND (isle.ts — 2026-12-04): a ruined log hut on the knoll, its yard's fence fallen in
 * places, a rusted pickup on flat tyres with its load spilled, a broken dock and a beached rowboat, a collapsed tent,
 * two dead trees, a woodpile, crates and barrels — all of it ONE mesh (one draw, the landmarks' material), its
 * colliders the landmarks' kind (Physics.addLandmarks), the grass kept off the hut's floor. And THE DAILY CRATE
 * (docs/CRATE.md): a mesh of its own — a green supply crate banded in amber, an amber lamp on a post beside it
 * burning day and night — shown while it's there to be taken (`showCrate`). No rock models: the island's rock is
 * the ground's own paint (the user, 2026-12-04). ?isle=0: none of it.
 * Culled as the landmarks are: by the hills (the horizon) and past the tier's reach.
 */
export class Isle {
  readonly group = new GFX.Group()
  readonly colliders: Col[] = []
  horizon: Horizon | null = null
  private parts: CullPart[] = []
  private crateObj: GFX.Object3D | null = null
  private crateOn = true
  private readonly reach: number

  constructor(map: MapData, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4, footprint?: GFX.DataTexture) {
    this.reach = tier.rockReach + 150
    const I = isleOf(map.meta.id)
    if (!I) return
    const b = new Builder(0x15e1a7), fp = footprint?.image.data as Uint8Array | undefined, gi = map.inner
    const W = (u: number, v: number): [number, number] => [I.x + u, I.z + v]
    /** A PART built in its own frame (its ground's height at y 0, its front +z) at world (x, z) turned rot. */
    const part = (x: number, z: number, rot: number, f: (c: Ctx) => void, seed = 1) => {
      const y0 = map.height(x, z), cr = Math.cos(rot), sr = Math.sin(rot), from = b.count, cols: [GFX.Vector3, GFX.Vector3, boolean][] = []
      const wx = (lx: number, lz: number) => x + lx * cr + lz * sr, wz = (lx: number, lz: number) => z - lx * sr + lz * cr
      const clear = (cx: number, cz: number, hx: number, hz: number, r = 0) => {
        if (!fp) return
        const x0 = wx(cx, cz), z0 = wz(cx, cz), a = rot + r, ca = Math.cos(a), sa = Math.sin(a), R = Math.hypot(hx, hz) + 1
        const i0 = Math.max(0, Math.floor((x0 - R - gi.origin) / gi.step)), i1 = Math.min(gi.n - 1, Math.ceil((x0 + R - gi.origin) / gi.step))
        const j0 = Math.max(0, Math.floor((z0 - R - gi.origin) / gi.step)), j1 = Math.min(gi.n - 1, Math.ceil((z0 + R - gi.origin) / gi.step))
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const dx = gi.origin + i * gi.step - x0, dz = gi.origin + j * gi.step - z0
          const u = Math.abs(dx * ca - dz * sa) - hx, v = Math.abs(dx * sa + dz * ca) - hz
          const k = j * gi.n + i, v8 = Math.round(255 * Math.min(1, Math.max(0, 1 - Math.max(u, v) / 0.8)))
          if (v8 > fp[k]) fp[k] = v8
        }
      }
      f({ b, g: (lx, lz) => map.height(wx(lx, lz), wz(lx, lz)) - y0, col: (cx, cy, cz, hx, hy, hz, ground = false) => cols.push([V(cx, cy, cz), V(hx, hy, hz), ground]), clear, seed })
      const m = new GFX.Matrix4().compose(V(x, y0, z), new GFX.Quaternion().setFromAxisAngle(Y, rot), V(1, 1, 1))
      b.transform(from, m)
      const q = new GFX.Quaternion().setFromAxisAngle(Y, rot)
      for (const [c, h, ground] of cols) this.colliders.push({ c: c.applyMatrix4(m), h, q, ground })
    }
    // THE HUT by the east road, its door toward it: logs, its roof sagging and holed, windows broken and boarded
    part(...W(...I.hut), 0, (c) => cabin(c, { walls: 'log', roof: C.shingleGrey, state: 'ruin', w: 6.5, d: 5, chimney: 'stone', porch: false }), 3)
    // its yard: a fence round the back and sides, fallen in places; a woodpile by its side, a collapsed tent behind
    part(I.x, I.z, 0, (c) => {
      const [hu, hv] = I.hut
      fence(c.b, [[hu - 6, hv + 4.5], [hu - 6, hv - 6], [hu + 7.5, hv - 6], [hu + 7.5, hv + 4.5]], c.g, 0.45)
      woodpile(c.b, V(hu + 5.2, 0, hv - 1), Math.PI / 2, 2.4, 4, c.g)
      tentA(c.b, hu - 3, hv - 3.6, 0.4, c.g, C.canvasKhaki, 1.5, 1.2, 1.5, true)
      // a cart's worth of loose boards by the door, and two crates, a barrel tipped over
      for (let k = 0; k < 6; k++) rbox(c.b, hu - 2.8 + k * 0.34, c.g(hu - 2.8, hv + 4) + 0.06 + 0.04 * (k % 2), hv + 4 + k * 0.12, 0.3 + (k % 3) * 0.2, 0.12, 0.03, 1.3, c.b.wood(0.7 + 0.1 * (k % 3)))
      crate(c.b, hu - 4.4, c.g(hu - 4.4, hv + 2.2), hv + 2.2, 0.5, 0.35)
      crate(c.b, hu - 4.6, c.g(hu - 4.6, hv + 2.2) + 0.7, hv + 2.1, 0.9, 0.3)
      barrel(c.b, hu + 4.6, c.g(hu + 4.6, hv + 3) + 0.31, hv + 3, [0.22, 0.24, 0.2], true, 1.1, true)
      c.col(hu - 4.5, 0.7, hv + 2.2, 0.45, 0.7, 0.45)
      // DEAD TREES — bare, leaning, their tops broken
      for (const [u, v, h, s] of I.deadTrees) { deadTree(c.b, u, v, c.g, h, s); c.col(u, 2, v, 0.35, 2, 0.35) }
    })
    // THE WRECK: a rusted pickup on flat tyres off the west road, its load spilled — crates, a barrel, planks
    part(...W(I.wreck[0], I.wreck[1]), I.wreck[2], (c) => {
      pickup(c.b, 0, 0, 0, c.g, [0.24, 0.3, 0.32], { rust: 0.7, flat: true, open: true, sunk: 0.15 })
      c.col(0, 1.0, 0, 2.7, 1.0, 1.2)
      for (let k = 0; k < 4; k++) { const x = -3.4 - 0.9 * k, z = -1.4 + 0.9 * (k % 2); crate(c.b, x, c.g(x, z) - 0.03, z, 0.4 + k, 0.33) }
      barrel(c.b, -2.6, c.g(-2.6, 2.2) + 0.31, 2.2, [0.35, 0.12, 0.06], true, 0.3, true)
      // (the planks one on another, each 6 cm over the last: at one height, crossed, their tops lay in one plane)
      for (let k = 0; k < 3; k++) rbox(c.b, 2.9 + k * 0.4, c.g(3, 1.8) + 0.05 + 0.06 * k, 1.8 + k * 0.15, 0.6 + k * 0.3, 0.13, 0.03, 1.5, c.b.wood(0.75))
    })
    // THE BROKEN DOCK (planks gone, its end out over the water) and a ROWBOAT beached
    {
      const [du, dv, a] = I.dock, [x, z] = W(du, dv), out = Math.atan2(Math.cos(a), Math.sin(a))
      const lift = map.meta.water.lake.level + 0.55 - map.height(x, z)
      part(x, z, out, (c) => { dock(c.b, 0, 0, 0, 11, 2.2, lift, c.g, 0.22); c.col(0, lift - 0.05, 5.5, 1.1, 0.06, 5.5, true) })
      const [bu, bv, br] = I.boat, [bx, bz] = W(bu, bv)
      part(bx, bz, br, (c) => { rowboat(c.b, 0, 0.18, 0, 0, [0.16, 0.22, 0.2], true); c.col(0, 0.3, 0, 1.7, 0.3, 0.7) })
    }
    // THE HILL POINT's FLAG at the edge of the top's plate, over the face — seen from the shore (the co-op KING OF THE
    // HILL's ring is the plate's middle: isleKing, events.mjs): a pole, an amber flag stiff in the lake's wind, torn
    {
      const K = isleKing(I, map.meta.water.lake.level), amber: [number, number, number] = [0.62, 0.33, 0.05]
      part(K.flag[0], K.flag[1], Math.atan2(K.x - K.flag[0], K.z - K.flag[1]) + Math.PI / 2, (c) => {
        c.b.log(V(0, -0.5, 0), V(0, 6.5, 0), 0.07, c.b.wood(0.75))
        rbox(c.b, 0, 6.55, 0, 0, 0.1, 0.05, 0.1, C.steel)
        c.b.setSurf(SURF.plain)
        // (in three panels, folded as cloth in the wind: a flat one vanished edge-on from half the shore)
        let px = 0.08, pz = 0
        for (const [yaw, k, hy] of [[0.35, 1, 0.42], [-0.35, 0.86, 0.42], [0.3, 0.95, 0.33]] as const) {
          const hw = 0.27, ux = Math.cos(yaw), uz = -Math.sin(yaw)   // (rbox's own way along: x turned by yaw)
          rbox(c.b, px + ux * hw, 5.95 - (0.42 - hy) * 0.6, pz + uz * hw, yaw, hw, hy, 0.012, [amber[0] * k, amber[1] * k, amber[2] * k])
          px += ux * 2 * hw; pz += uz * 2 * hw
        }
        c.b.setSurf(SURF.wood)
        c.col(0, 3, 0, 0.12, 3.5, 0.12)
      }, 7)
    }
    // (the island's things are one draw; the crate one more)
    this.parts = splitMeshes(b, [[0, b.count]], woodMaterial(atmos, shadow, tier, farGrid), this.group)
    if (footprint) footprint.needsUpdate = true
    // THE DAILY CRATE (docs/CRATE.md)
    const cb = new Builder(0xc4a7e)
    const K = DAILY_CRATE, ky = map.height(K.x, K.z) - 0.04
    {
      const green: [number, number, number] = [0.1, 0.15, 0.08], amber: [number, number, number] = [0.6, 0.34, 0.05]
      cb.setSurf(SURF.wood)
      rbox(cb, 0, 0.36, 0, 0, 0.52, 0.36, 0.36, green)                                    // the body
      rbox(cb, 0, 0.75, 0, 0, 0.54, 0.035, 0.38, [0.08, 0.12, 0.065])                      // the lid
      cb.setSurf(SURF.plain)
      rbox(cb, 0, 0.42, 0, 0, 0.535, 0.06, 0.375, amber)                                    // the amber band round it
      cb.setSurf(SURF.metal)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(cb, sx * 0.5, 0.39, sz * 0.34, 0, 0.045, 0.39, 0.045, C.steel)   // the corners
      for (const sx of [-1, 1]) rbox(cb, sx * 0.565, 0.6, 0, 0, 0.02, 0.03, 0.14, C.steel)  // the handles
      // the lamp on its post: amber, burning day and night — seen from the shore
      cb.setSurf(SURF.wood)
      cb.log(V(0.95, -0.4, -0.3), V(0.95, 1.55, -0.3), 0.045, cb.wood(0.7))
      cb.setSurf(SURF.lamp)
      rbox(cb, 0.95, 1.68, -0.3, 0, 0.09, 0.13, 0.09, [1.0, 0.62, 0.15])
      cb.setSurf(SURF.metal)
      rbox(cb, 0.95, 1.83, -0.3, 0, 0.12, 0.02, 0.12, C.steel)
    }
    cb.transform(0, new GFX.Matrix4().compose(V(K.x, ky, K.z), new GFX.Quaternion().setFromAxisAngle(Y, K.rot), V(1, 1, 1)))
    const cp = splitMeshes(cb, [[0, cb.count]], woodMaterial(atmos, shadow, tier, farGrid), this.group)
    this.crateObj = cp[0].obj
    this.parts.push(...cp)
  }

  /** The daily crate there to be taken (true) or gone for today. */
  showCrate(on: boolean): void { this.crateOn = on }
  get crateShown(): boolean { return this.crateOn }

  /** By the hills, past the reach; the crate gone when it's been taken. */
  cull(cam?: GFX.Vector3): void {
    cullHidden(this.parts, this.horizon)
    for (const p of this.parts) {
      if (!p.obj.visible || !cam) continue
      const dx = (p.box.min.x + p.box.max.x) / 2 - cam.x, dz = (p.box.min.z + p.box.max.z) / 2 - cam.z
      if (dx * dx + dz * dz > this.reach * this.reach) p.obj.visible = false
    }
    if (this.crateObj && !this.crateOn) this.crateObj.visible = false
  }
}
