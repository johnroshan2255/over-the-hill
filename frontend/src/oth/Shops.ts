import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { Builder, splitMeshes, woodMaterial } from './Bridges'
import { box, C } from './Kit'
import { SHOP } from './Locations'
import type { Landmark } from './MapData'
import type { Tier } from './quality'
import type { TerrainShadow } from './TerrainShadow'

/**
 * THE REPAIR SHOPS (2026-11-28 — docs/PLAN_explore.md §5, the user: "repair shops in the game for car repairing like
 * in GTA 5, and show those on the map"): GTA's Los Santos Customs — four workshops by the valley's tracks (sites found
 * flat by a track and clear of every place: scratchpad shopsite.mjs), built as landmarks (Locations.shop: the walls, the
 * sign, the bay open to the car). Each is a GARAGE (2026-12-03 — docs/GARAGE.md): drive slowly into the yellow circle
 * on its apron and the car is taken into the bay, the ROLL-UP DOOR comes down (this file — one small mesh a shop, moved,
 * never rebuilt) and the garage opens (main.ts `enterGarage`, ui/Garage.ts); the tow still mends a wreck at one
 * (`shopRepair`). On the map from the start: a yellow square, a wrench (Chart.drawPlace).
 */
// (their places: shopDefs.ts — the map's loader reads them too)
export { SHOPS, type ShopDef } from './shopDefs'

/** One shop as it stands: its landmark, its door (0 up … 1 down), the door's mesh; its GARAGE's yellow circle on the
 *  apron (`mark` — where, its mesh and its uniforms) and who's inside (`busy`: 'free', ours, or another player's). */
export interface Shop { l: Landmark; door: number; mesh: GFX.Object3D; mark: { x: number; z: number; mesh: GFX.Mesh; u: { uColor: { value: GFX.Color }; uOn: { value: number } } }; busy: 'free' | 'mine' | 'other' }

/** THE GARAGE'S CIRCLE (2026-12-03 — docs/GARAGE.md, the user: "show a yellow circle like in GTA, and when you go there
 *  it shows your garage"): its radius (m), how far out on the apron its middle is from the door, and the pull of it. */
export const MARK = { r: 2.4, out: 4.6, h: 1.25 } as const
const MARK_YELLOW = new GFX.Color(1.0, 0.74, 0.12), MARK_RED = new GFX.Color(0.9, 0.16, 0.1)
const MARK_VERT = /* glsl */ `
in float aV;
in float aK;
out float vV;
out float vK;
void main() {
  vV = aV;
  vK = aK;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`
// (GTA's marker: a short column of light, brightest at its foot and gone at its top, over a ring on the ground and a
//  faint disc inside it — breathing slowly; additive, past white for the bloom)
const MARK_FRAG = /* glsl */ `
layout(location = 0) out highp vec4 outColor;
uniform vec3 uColor;
uniform float uTime;
uniform float uOn;
in float vV;
in float vK;
void main() {
  float p = 0.78 + 0.22 * sin(uTime * 2.6);
  float a;
  if (vK > 0.5) a = (0.1 + 0.95 * smoothstep(0.84, 0.95, vV) * (1.0 - smoothstep(0.97, 1.0, vV))) * p;
  else a = (pow(1.0 - vV, 2.2) * 0.5 + (1.0 - smoothstep(0.0, 0.07, vV)) * 0.5) * p;
  outColor = vec4(uColor * a * 1.6 * uOn, 1.0);
}`

export class Shops {
  readonly list: Shop[] = []
  readonly group = new GFX.Group()
  /** (the circles' clock — one uniform shared) */
  private readonly time = { value: 0 }

  constructor(places: Landmark[], atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4, ground: (x: number, z: number) => number) {
    const mat = woodMaterial(atmos, shadow, tier, farGrid)
    for (const l of places) {
      if (l.kind !== 'shop') continue
      // THE DOOR: corrugated steel the width of the opening and its height, built hanging down from its top (its
      // origin at the head) — rolled down by scaling it down from there
      const b = new Builder(l.id), W = SHOP.doorHW, H = SHOP.doorH
      box(b, 0, -H / 2, 0, W, H / 2, 0.035, [0.26, 0.27, 0.28])
      for (let y = -0.15; y > -H; y -= 0.22) box(b, 0, y, 0.04, W, 0.03, 0.02, [0.2, 0.21, 0.22])
      box(b, 0, -H + 0.06, 0.06, W, 0.06, 0.04, C.dark)
      const g = new GFX.Group()
      splitMeshes(b, [[0, b.count]], mat, g)
      const cr = Math.cos(l.rot), sr = Math.sin(l.rot), lz = SHOP.d / 2 + 0.06
      const x = l.x + lz * sr, z = l.z + lz * cr
      g.position.set(x, ground(x, z) + H, z)
      g.rotation.set(0, l.rot, 0)
      g.scale.set(1, 1e-3, 1)
      g.visible = false
      g.updateMatrixWorld(true)
      this.group.add(g)
      // THE CIRCLE on the apron before the door: its wall (aK 0, aV up it 0 … 1) and its disc (aK 1, aV out from the
      // middle 0 … 1), each point on the ground there
      const mz = SHOP.d / 2 + MARK.out, mx = l.x + mz * sr, mzw = l.z + mz * cr, N = 48
      const pos: number[] = [], av: number[] = [], ak: number[] = [], idx: number[] = []
      const gy = (px: number, pz: number) => ground(px, pz) + 0.07
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2, px = mx + Math.cos(a) * MARK.r, pz = mzw + Math.sin(a) * MARK.r, y = gy(px, pz)
        pos.push(px, y, pz, px, y + MARK.h, pz); av.push(0, 1); ak.push(0, 0)
        if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
      }
      const disc = pos.length / 3
      pos.push(mx, gy(mx, mzw), mzw); av.push(0); ak.push(1)
      for (const f of [0.5, 0.9, 1]) for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2, px = mx + Math.cos(a) * MARK.r * f, pz = mzw + Math.sin(a) * MARK.r * f
        pos.push(px, gy(px, pz), pz); av.push(f); ak.push(1)
      }
      for (let i = 0; i < N; i++) idx.push(disc, disc + 1 + i, disc + 1 + ((i + 1) % N))
      for (let r = 0; r < 2; r++) for (let i = 0; i < N; i++) {
        const a0 = disc + 1 + r * N, a1 = a0 + N, j = (i + 1) % N
        idx.push(a0 + i, a1 + i, a0 + j, a0 + j, a1 + i, a1 + j)
      }
      const geo = new GFX.BufferGeometry()
      geo.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
      geo.setAttribute('aV', new GFX.Float32BufferAttribute(av, 1))
      geo.setAttribute('aK', new GFX.Float32BufferAttribute(ak, 1))
      geo.setIndex(idx)
      geo.computeBoundingSphere()
      const u = { uColor: { value: MARK_YELLOW.clone() }, uTime: this.time, uOn: { value: 1 } }
      const mm = new GFX.Mesh(geo, new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, transparent: true, depthWrite: false, blending: GFX.AdditiveBlending, side: GFX.DoubleSide, toneMapped: false }))
      mm.renderOrder = 6
      this.group.add(mm)
      this.list.push({ l, door: 0, mesh: g, mark: { x: mx, z: mzw, mesh: mm, u }, busy: 'free' })
    }
  }

  /** The shop whose BAY (x, z) is in — null: none. */
  bayAt(x: number, z: number): Shop | null {
    const B = SHOP.bay
    for (const s of this.list) {
      const dx = x - s.l.x, dz = z - s.l.z, cr = Math.cos(s.l.rot), sr = Math.sin(s.l.rot)
      const lx = dx * cr - dz * sr, lz = dx * sr + dz * cr
      if (Math.abs(lx) < B.x && lz > B.z0 && lz < B.z1) return s
    }
    return null
  }

  /** Where a car stands in the bay (its middle) and faces — world; out: the apron before the door. */
  spot(s: Shop, out = false): { x: number; z: number; heading: number } {
    const cr = Math.cos(s.l.rot), sr = Math.sin(s.l.rot), lz = out ? SHOP.d / 2 + 6 : -0.8
    // (driven in nose first: facing −z of the shop; out: the same way, the car backed out — it's the bay's way in)
    return { x: s.l.x + lz * sr, z: s.l.z + lz * cr, heading: s.l.rot }
  }
  /** Where a car leaves the GARAGE: on the apron past the circle, facing away from the door — driven off down the track. */
  leaveSpot(s: Shop): { x: number; z: number; heading: number } {
    const cr = Math.cos(s.l.rot), sr = Math.sin(s.l.rot), lz = SHOP.d / 2 + MARK.out + MARK.r + 3.2
    return { x: s.l.x + lz * sr, z: s.l.z + lz * cr, heading: s.l.rot + Math.PI }
  }
  /** A point in shop `s`'s own frame (x across, y up from its ground, z out of its door) — world. */
  local(s: Shop, lx: number, ly: number, lz: number): GFX.Vector3 {
    const cr = Math.cos(s.l.rot), sr = Math.sin(s.l.rot)
    return new GFX.Vector3(s.l.x + lx * cr + lz * sr, s.l.y + ly, s.l.z - lx * sr + lz * cr)
  }

  /** (x, z) in a shop's BAY — inside its shed, where a car stands while its driver is in the garage (co-op: another
   *  player's car there is in their garage — Remotes.inBay: not drawn, not solid) */
  inBay(x: number, z: number): boolean {
    for (const s of this.list) {
      const dx = x - s.l.x, dz = z - s.l.z
      if (dx * dx + dz * dz > 64) continue
      const cr = Math.cos(s.l.rot), sr = Math.sin(s.l.rot), lx = dx * cr - dz * sr, lz = dx * sr + dz * cr
      if (Math.abs(lx) < SHOP.w / 2 && lz > -SHOP.d / 2 && lz < SHOP.d / 2) return true
    }
    return false
  }
  /** The shop whose GARAGE CIRCLE (x, z) stands in — null: none. */
  markAt(x: number, z: number): Shop | null {
    for (const s of this.list) if ((x - s.mark.x) ** 2 + (z - s.mark.z) ** 2 < (MARK.r + 0.4) ** 2) return s
    return null
  }

  /** WHO'S IN garage `s` (co-op — one player at a time): another player — its door down, its circle red; us — the
   *  door is the garage's own to roll (main.ts), the circle out; nobody — the door up, the circle yellow. */
  setBusy(s: Shop, busy: Shop['busy']): void {
    if (s.busy === busy) return
    const was = s.busy
    s.busy = busy
    s.mark.u.uColor.value.copy(busy === 'other' ? MARK_RED : MARK_YELLOW)
    s.mark.mesh.visible = busy !== 'mine'
    if (busy === 'other') this.setDoor(s, 1)
    else if (busy === 'free' && was === 'other') this.setDoor(s, 0)
  }

  /** (each frame) the circles breathe; one far off isn't drawn. */
  update(dt: number, cx: number, cz: number): void {
    this.time.value += dt
    for (const s of this.list) s.mark.u.uOn.value = (s.mark.x - cx) ** 2 + (s.mark.z - cz) ** 2 < 900 * 900 ? 1 : 0
  }

  /** Door `s` rolled to k (0 up … 1 down). */
  setDoor(s: Shop, k: number): void {
    s.door = Math.max(0, Math.min(1, k))
    s.mesh.visible = s.door > 0.002
    s.mesh.scale.y = Math.max(1e-3, s.door)
    s.mesh.updateMatrixWorld(true)
  }

  /** The nearest shop to (x, z) of those `ok` lets (null: none). */
  nearest(x: number, z: number, ok: (s: Shop) => boolean = () => true): Shop | null {
    let best: Shop | null = null, bd = Infinity
    for (const s of this.list) { if (!ok(s)) continue; const d = Math.hypot(s.l.x - x, s.l.z - z); if (d < bd) { bd = d; best = s } }
    return best
  }
}
