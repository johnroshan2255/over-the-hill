import * as GFX from './gfx'
import type { MapData } from './MapData'

/**
 * A DROP RACE's BOX GATES (docs/events/DROP.md — the user: "a sign like a box every 100 or 150 m, like in racing
 * games"): a tall open box standing across the road, the road's width + 2 m wide, 6 m tall, 1.2 m deep. It is its
 * EIGHT EDGES as thin bars glowing in the UI's amber, with an ARROW on top pointing on along the way, and no faces: the
 * road shows through it. While the count runs, the START LINE's gate stands in front of the grid (bright), box 1
 * beyond it (faint). Only three are ever drawn:
 * - the NEXT one, bright;
 * - the one AFTER it, faint;
 * - the one just PASSED, flashing out (it grows a little and fades in 0.35 s).
 * The FINISH is white, with a chequered banner across its top.
 *
 * One geometry (the bars, the arrow, the banner — 26 boxes' worth of triangles, built once), three meshes sharing it,
 * each with its own small material (colour, alpha, finish): three draws while a race is on and you're in it, none
 * otherwise. Transparent, no depth written, unlit (the glow's own colour, as the event's ground ring's).
 */
const VERT = /* glsl */ `
in float aPart;
in vec2 aUv;
out float vPart;
out vec2 vUv;
void main() {
  vPart = aPart;
  vUv = aUv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`
const FRAG = /* glsl */ `
layout(location = 0) out highp vec4 outColor;
uniform vec3 uColor;
uniform float uAlpha;
uniform float uFinish;
in float vPart;
in vec2 vUv;
void main() {
  // (aPart: 0 a bar, 1 the arrow, 2 the finish's banner — only on the finish)
  if (vPart > 1.5) {
    if (uFinish < 0.5) discard;
    float k = mod(floor(vUv.x * 10.0) + floor(vUv.y * 2.0), 2.0);
    outColor = vec4(vec3(mix(0.06, 1.0, k)), uAlpha * 0.95);
    return;
  }
  if (vPart > 0.5 && uFinish > 0.5) discard;
  // (the bars brighter along their middles: a lit tube, not a flat stick)
  float glow = 0.75 + 0.5 * (1.0 - abs(vUv.y * 2.0 - 1.0));
  outColor = vec4(uColor * glow, uAlpha);
}`

export interface Gate { x: number; z: number; dx: number; dz: number }

const AMBER = new GFX.Color(1.25, 0.72, 0.22)
const WHITE = new GFX.Color(1.3, 1.3, 1.25)

export class DropGates {
  readonly group = new GFX.Group()
  private readonly next: GFX.Mesh
  private readonly after: GFX.Mesh
  private readonly flash: GFX.Mesh
  private flashT = -1

  constructor(private readonly map: () => MapData, private readonly size: { width: number; height: number; depth: number }) {
    const geo = gateGeometry(size.height, size.depth)
    const mk = (renderOrder: number) => {
      const m = new GFX.Mesh(geo, new GFX.ShaderMaterial({
        glslVersion: GFX.GLSL3,
        uniforms: { uColor: { value: AMBER.clone() }, uAlpha: { value: 1 }, uFinish: { value: 0 } },
        vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, side: GFX.DoubleSide,
      }))
      m.frustumCulled = false
      m.renderOrder = renderOrder
      m.visible = false
      this.group.add(m)
      return m
    }
    this.next = mk(6)
    this.after = mk(5)
    this.flash = mk(7)
  }

  private put(m: GFX.Mesh, g: Gate | null, finish: boolean, alpha: number, grow = 1): void {
    if (!g) { m.visible = false; return }
    m.visible = true
    // (on a bridge: its deck — the ground there is the river's bed)
    const map = this.map(), deck = map.bridgeAt(g.x, g.z)
    m.position.set(g.x, Math.max(deck ?? -Infinity, map.height(g.x, g.z)), g.z)
    m.rotation.y = Math.atan2(g.dx, g.dz)
    m.scale.set(this.size.width * grow, grow, grow)
    const u = (m.material as GFX.ShaderMaterial).uniforms
    u.uColor.value.copy(finish ? WHITE : AMBER)
    u.uAlpha.value = alpha
    u.uFinish.value = finish ? 1 : 0
  }

  /** The gates as they stand: `boxes` the course's, `next` the one to drive through (boxes.length: all passed — none
   *  shown). The last box is the finish. */
  show(boxes: Gate[], next: number): void {
    const n = boxes.length
    this.put(this.next, next < n ? boxes[next] : null, next === n - 1, 0.95)
    this.put(this.after, next + 1 < n ? boxes[next + 1] : null, next + 1 === n - 1, 0.32)
  }

  /** Box `g` just passed: it flashes out where it stood. */
  passed(g: Gate, finish: boolean): void {
    this.flashT = 0
    this.put(this.flash, g, finish, 1)
  }

  /** Every frame (the flash). */
  update(dt: number): void {
    if (this.flashT < 0) return
    this.flashT += dt
    const k = this.flashT / 0.35
    if (k >= 1) { this.flashT = -1; this.flash.visible = false; return }
    const s = 1 + 0.3 * k
    this.flash.scale.set(this.size.width * s, s, s)
    ;(this.flash.material as GFX.ShaderMaterial).uniforms.uAlpha.value = 1 - k
  }

  hide(): void { this.next.visible = this.after.visible = this.flash.visible = false; this.flashT = -1 }
  get shown(): number { return [this.next, this.after, this.flash].filter((m) => m.visible).length }
}

/** The gate in its own space: x across (−0.5 … 0.5 — scaled to the width), y up (0 … H), z along the way (±D/2).
 *  Its eight edges as bars (square, 0.14 m), the arrow over its top pointing +z, the finish's banner across the front
 *  of its top. Each box face has uv (0 … 1 across, 0 … 1 round) and its part. */
function gateGeometry(H: number, D: number): GFX.BufferGeometry {
  const pos: number[] = [], part: number[] = [], uv: number[] = [], idx: number[] = []
  const T = 0.22
  // a box from (x0, y0, z0) to (x1, y1, z1) — x in the unit width (its thickness in metres turned into units below)
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: number) => {
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]
    const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]
    for (const f of faces) {
      const b = pos.length / 3
      f.forEach((k, i) => { pos.push(...c[k]); part.push(p); uv.push(i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0) })
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
    }
  }
  // (the width is scaled: a bar's thickness across is T in metres at a 7.6 m gate; 0.22 m reads as a bar at 50 m on a
  //  phone's screen — 0.14 was two pixels at 35 m)
  const tx = T / 7.6, hx = 0.5, hz = D / 2
  // the four posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(sx * hx - tx / 2, 0, sz * hz - T / 2, sx * hx + tx / 2, H, sz * hz + T / 2, 0)
  // the two top bars across, the two along
  for (const sz of [-1, 1]) box(-hx, H - T, sz * hz - T / 2, hx, H, sz * hz + T / 2, 0)
  for (const sx of [-1, 1]) box(sx * hx - tx / 2, H - T, -hz, sx * hx + tx / 2, H, hz, 0)
  // THE ARROW over the top, pointing on along the way (+z): a chevron of two flat bars (in units across: ~1.6 m wide)
  const aw = 0.11, ay = H + 0.45
  for (const s of [-1, 1]) {
    const b = pos.length / 3
    // (a flat quad from the tip (0, +0.9 m) back to (±aw, −0.3 m), 0.3 m thick on the ground plan)
    const tip = [0, ay, 0.9], back = [s * aw, ay, -0.3], th = 0.04
    const q = [[tip[0], ay, tip[2]], [tip[0] - s * th, ay, tip[2] - 0.35], [back[0] - s * th, ay, back[2] - 0.3], [back[0], ay, back[2]]]
    for (const [i, v] of q.entries()) { pos.push(v[0], v[1], v[2]); part.push(1); uv.push(i < 2 ? 1 : 0, 0.5) }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  // THE FINISH's BANNER: across the front of the top, 0.9 m deep below the top bar
  {
    const b = pos.length / 3, y0 = H - T - 0.9, y1 = H - T, z = -hz
    for (const [x, y, u, v] of [[-hx, y0, 0, 0], [hx, y0, 1, 0], [hx, y1, 1, 1], [-hx, y1, 0, 1]]) { pos.push(x, y, z); part.push(2); uv.push(u, v) }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('aPart', new GFX.Float32BufferAttribute(part, 1))
  g.setAttribute('aUv', new GFX.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}
