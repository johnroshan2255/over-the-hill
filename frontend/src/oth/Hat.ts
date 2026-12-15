import * as GFX from './gfx'
import type { Character } from './Character'

/**
 * A PEAKED CAP on a walker's head (2026-12-15 — the user: "change Hank's outfit, give him a hat"): a low crown of eight
 * sides, a button on top, a peak out over his brow — built in code in the HEAD BONE's space (metres; +y up the head,
 * +z the way he faces), every face wound outward, no two in one plane; one small mesh in the weapons' material (vertex
 * colours, lit as he is), its matrix the bone's each frame. ~70 triangles, one draw while he is in view.
 */
export function capGeometry(crown: readonly number[], peak: readonly number[]): GFX.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = []
  // (a triangle wound so its face looks along `out` from the cap's middle — the game draws one side)
  const C = [0, 0.17, 0.012]
  const tri = (a: number[], b: number[], c: number[], k: readonly number[], mid: number[] = C) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
    const ox = (a[0] + b[0] + c[0]) / 3 - mid[0], oy = (a[1] + b[1] + c[1]) / 3 - mid[1], oz = (a[2] + b[2] + c[2]) / 3 - mid[2]
    const flip = nx * ox + ny * oy + nz * oz < 0
    for (const p of flip ? [a, c, b] : [a, b, c]) { pos.push(p[0], p[1], p[2]); nor.push(flip ? -nx : nx, flip ? -ny : ny, flip ? -nz : nz); col.push(k[0], k[1], k[2]) }
  }
  const quad = (a: number[], b: number[], c: number[], d: number[], k: readonly number[], mid?: number[]) => { tri(a, b, c, k, mid); tri(a, c, d, k, mid) }
  // THE CROWN: a band round the head (y 0.124 … 0.172), drawn in to a flat top (0.207)
  const N = 8, ring = (r: number, y: number, rz = 1.12) => Array.from({ length: N }, (_, i) => { const a = ((i + 0.5) / N) * Math.PI * 2; return [Math.sin(a) * r, y, C[2] + Math.cos(a) * r * rz] })
  const r0 = ring(0.107, 0.124), r1 = ring(0.109, 0.172), r2 = ring(0.078, 0.207), dark = crown.map((v) => v * 0.8)
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N
    quad(r0[i], r0[j], r1[j], r1[i], dark)
    quad(r1[i], r1[j], r2[j], r2[i], crown)
    tri([0, 0.212, C[2]], r2[i], r2[j], crown)
    // (its underside, seen from below past his brow)
    tri([0, 0.124, C[2]], r0[j], r0[i], dark, [0, 0.3, C[2]])
  }
  // THE PEAK: a thin wedge out over the brow, a little down
  const z0 = C[2] + 0.095, z1 = C[2] + 0.2, w0 = 0.088, w1 = 0.062, y0 = 0.132, y1 = 0.124, t = 0.012
  const P = (x: number, y: number, z: number) => [x, y, z], pm = [0, (y0 + y1) / 2 - t / 2, (z0 + z1) / 2]
  const a = P(-w0, y0, z0), b = P(w0, y0, z0), c = P(w1, y1, z1), d = P(-w1, y1, z1)
  const a2 = P(-w0, y0 - t, z0), b2 = P(w0, y0 - t, z0), c2 = P(w1, y1 - t, z1), d2 = P(-w1, y1 - t, z1), under = peak.map((v) => v * 0.6)
  quad(a, b, c, d, peak, pm); quad(a2, b2, c2, d2, under, pm)
  quad(d, c, c2, d2, peak, pm); quad(a, d, d2, a2, peak, pm); quad(b, c, c2, b2, peak, pm)
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new GFX.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new GFX.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new GFX.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2))
  g.computeBoundingSphere()
  return g
}

const M = new GFX.Matrix4()
/** One walker's cap: `follow` after his pose each frame (hidden while he is). */
export class Cap {
  readonly mesh: GFX.Mesh
  constructor(mat: GFX.Material, crown: readonly number[], peak: readonly number[]) {
    this.mesh = new GFX.Mesh(capGeometry(crown, peak), mat)
    this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false; this.mesh.visible = false
  }
  follow(w: Character | null): void {
    const on = !!w && w.root.visible && w.boneWorld('Head', M)
    this.mesh.visible = on
    if (on) { this.mesh.matrix.copy(M); this.mesh.matrixWorld.copy(M) }
  }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose() }
}
