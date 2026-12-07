import * as GFX from './gfx'
import { FRAG_OUT } from './Atmosphere'
import type { MapData } from './MapData'
import { gameParams } from '../settings'
import '../ui/edge.css'

/**
 * THE EDGE OF THE MAP (2026-12-07 — docs/EDGE.md; the user: "if we try to go outside, show a reddish warning, like in
 * Genshin Impact"): one line for everything — the invisible walls' (`map.play − 40`, a square) — and, as you near it,
 *  - the screen's edges tinted red (a CSS gradient over the canvas, as the vignette: no GL pass), pulsing in the last
 *    100 m; LEAVING THE AREA · TURN BACK (the plane: TURNING BACK — Plane.turnBack);
 *  - a chime as you come within 300 m, again and quicker while you keep on outward in the last 100 m;
 *  - THE BARRIER SEEN: a red hexagon grid on the line, only round you (a bubble), within 150 m of that side.
 * `?edge=0`: none of it (and the plane, the free camera as before).
 */
export const EDGE_ON = typeof location === 'undefined' || gameParams().get('edge') !== '0'
export const EDGE = { notice: 300, warn: 100, see: 150, bubble: 90, bubblePlane: 220 } as const
/** The line (m from the middle, each way): the walls' (Physics.buildStatic). */
export const edgeLine = (map: MapData): number => map.play - 40

export type EdgeMode = 'car' | 'bike' | 'foot' | 'plane' | 'free' | 'off'

const VERT = /* glsl */ `
out vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`
const FRAG = /* glsl */ `
${FRAG_OUT}
uniform vec3 uP;
uniform float uK;
uniform float uR;
uniform float uTime;
uniform float uAlongX;
in vec3 vWorld;
// (the nearer of the two hexagon lattices' centres: p's offset from its cell's middle)
vec2 hexCell(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - 0.5 * s, b = mod(p - 0.5 * s, s) - 0.5 * s;
  return dot(a, a) < dot(b, b) ? a : b;
}
void main() {
  // the bubble round you: full within a third of it, nothing past it
  float r = length(vWorld - uP);
  float bub = 1.0 - smoothstep(0.3 * uR, uR, r);
  if (bub * uK < 0.002) discard;
  // the wall's own coordinates: along it, and up (m) — hexagons 3.2 m across
  vec2 q = vec2(uAlongX > 0.5 ? vWorld.x : vWorld.z, vWorld.y) / 3.2;
  vec2 h = abs(hexCell(q));
  float e = 0.5 - max(dot(h, vec2(0.5, 0.8660254)), h.x);     // to the cell's edge (0 on it)
  float fw = max(fwidth(e), 1e-4);
  float line = 1.0 - smoothstep(0.0, 1.6 * fw, e - 0.012);
  // a slow shimmer rising up it
  float sh = 0.6 + 0.4 * sin(vWorld.y * 0.18 - uTime * 2.2 + (uAlongX > 0.5 ? vWorld.x : vWorld.z) * 0.05);
  float a = (0.07 + 0.7 * line * sh) * bub * uK;
  vec3 c = mix(vec3(0.85, 0.08, 0.05), vec3(1.0, 0.42, 0.32), line * sh);
  gl_FragColor = vec4(c, a);
}`

/** One side's barrier: a unit square in its own plane, moved and scaled to the bubble round the player each frame. */
interface Side { axis: 0 | 2; sign: 1 | -1; mesh: GFX.Mesh; u: { uP: { value: GFX.Vector3 }; uK: { value: number }; uR: { value: number }; uTime: { value: number }; uAlongX: { value: number } } }

export class Edge {
  readonly B: number
  readonly group = new GFX.Group()
  private readonly sides: Side[] = []
  private readonly tint: HTMLDivElement
  private readonly msg: HTMLDivElement
  private readonly msgSub: HTMLSpanElement
  private readonly geo: GFX.BufferGeometry
  private prev: { x: number; z: number } | null = null
  private out = 0
  private shownK = -1
  private warnOn = false
  private msgTxt = ''
  private msgShown = false
  private inNotice = false
  private chimeT = 0
  private wasTurning = false
  private time = 0
  /** (the harness) how far inside the line, the tint, what's said, the chimes so far, the barrier's sides drawn */
  readonly state = { d: Infinity, k: 0, msg: '', chimes: 0, sides: 0, out: 0 }

  constructor(map: MapData, private readonly ting: () => void) {
    this.B = edgeLine(map)
    this.group.name = 'edge'
    // (a unit square in the x·y plane — turned onto its side's line)
    const g = (this.geo = new GFX.BufferGeometry())
    g.setAttribute('position', new GFX.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.computeBoundingSphere()
    for (const [axis, sign] of [[0, 1], [0, -1], [2, 1], [2, -1]] as const) {
      const u = { uP: { value: new GFX.Vector3() }, uK: { value: 0 }, uR: { value: EDGE.bubble as number }, uTime: { value: 0 }, uAlongX: { value: axis === 2 ? 1 : 0 } }
      const mesh = new GFX.Mesh(g, new GFX.ShaderMaterial({
        glslVersion: GFX.GLSL3, uniforms: u, vertexShader: VERT, fragmentShader: FRAG,
        side: GFX.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
      }))
      mesh.frustumCulled = false
      mesh.renderOrder = 5
      mesh.visible = false
      // (the x sides' plane is y·z: the square turned a quarter round y)
      if (axis === 0) mesh.rotation.y = Math.PI / 2
      this.group.add(mesh)
      this.sides.push({ axis, sign, mesh, u })
    }
    // THE SCREEN: the tint (four edges, red) and the banner
    this.tint = document.createElement('div')
    this.tint.className = 'oth-edge'
    this.msg = document.createElement('div')
    this.msg.className = 'oth-edge-msg'
    this.msg.innerHTML = '<b>Leaving the area</b><span>Turn back</span>'
    this.msgSub = this.msg.querySelector('span')!
    // (the tint just after the game's canvas — under every HUD panel, in the page's order; the banner on top)
    const cv = document.querySelector('body > canvas')
    if (cv) cv.after(this.tint); else document.body.prepend(this.tint)
    document.body.append(this.msg)
  }

  /**
   * Each frame: what the player is in (`off`: a menu, the garage, a cut — none of it), where they are, and whether the
   * plane is turning itself back.
   */
  update(dt: number, mode: EdgeMode, p: { x: number; y: number; z: number }, turning = false): void {
    if (!EDGE_ON || mode === 'off') { this.hide(); this.prev = null; return }
    this.time += dt
    const B = this.B, dx = B - Math.abs(p.x), dz = B - Math.abs(p.z), d = Math.min(dx, dz)
    // (how fast outward, off the last frame — a jump of 50 m and more is a teleport, not a move)
    if (this.prev && dt > 0) {
      const vx = (p.x - this.prev.x) / dt, vz = (p.z - this.prev.z) / dt
      if (Math.hypot(p.x - this.prev.x, p.z - this.prev.z) < 50) {
        const o = dx < dz ? vx * Math.sign(p.x) : vz * Math.sign(p.z)
        this.out += (o - this.out) * Math.min(1, dt * 6)
      }
    }
    this.prev = { x: p.x, z: p.z }
    // THE TINT: from nothing at 300 m to full at the line; halved while you're heading back in
    let k = Math.max(0, Math.min(1, (EDGE.notice - d) / EDGE.notice))
    k = k * k * (3 - 2 * k)
    if (this.out < -1) k *= 0.5
    if (turning) k = Math.max(k, 0.6)
    const kr = Math.round(k * 50) / 50
    if (kr !== this.shownK) { this.shownK = kr; this.tint.style.opacity = String(kr) }
    const warn = d < EDGE.warn || turning
    if (warn !== this.warnOn) { this.warnOn = warn; this.tint.classList.toggle('warn', warn) }
    // THE BANNER
    const show = d < EDGE.notice || turning
    const txt = turning ? 'Turning back' : 'Turn back'
    if (txt !== this.msgTxt) { this.msgTxt = txt; this.msgSub.textContent = txt }
    if (show !== this.msgShown) { this.msgShown = show; this.msg.classList.toggle('on', show) }
    // THE CHIME: once as the notice band is entered (again only after leaving it by 50 m); in the last 100 m, again
    // while you keep on outward — quicker the nearer; once as the plane takes over
    if (!this.inNotice && d < EDGE.notice) { this.inNotice = true; this.chime(); this.chimeT = 1.4 }
    else if (this.inNotice && d > EDGE.notice + 50) this.inNotice = false
    if (turning && !this.wasTurning) { this.chime(); this.chimeT = 1.4 }
    this.wasTurning = turning
    this.chimeT -= dt
    if (d < EDGE.warn && this.out > 0.5 && !turning && this.chimeT <= 0) {
      this.chime()
      this.chimeT = 0.5 + 0.9 * Math.max(0, d) / EDGE.warn
    }
    // THE BARRIER: each side within 150 m — its square on the line, round your place on it
    const R = mode === 'plane' ? EDGE.bubblePlane : EDGE.bubble
    let drawn = 0
    for (const s of this.sides) {
      const ds = B - s.sign * (s.axis === 0 ? p.x : p.z)
      const on = ds < EDGE.see
      s.mesh.visible = on
      if (!on) continue
      drawn++
      const kk = Math.max(0, Math.min(1, 1 - ds / EDGE.see))
      s.u.uK.value = kk * kk * (3 - 2 * kk)
      s.u.uR.value = R
      s.u.uTime.value = this.time
      // (on the line: x or z is the line's; the rest yours)
      const lx = s.axis === 0 ? s.sign * B : p.x, lz = s.axis === 2 ? s.sign * B : p.z
      s.u.uP.value.set(lx, p.y, lz)
      s.mesh.position.set(lx, p.y, lz)
      s.mesh.scale.set(2 * R, 2 * R, 1)
    }
    const st = this.state
    st.d = d; st.k = kr; st.msg = show ? `Leaving the area · ${txt}` : ''; st.sides = drawn; st.out = this.out
  }

  private chime(): void { this.state.chimes++; this.ting() }

  private hide(): void {
    if (this.shownK !== 0) { this.shownK = 0; this.tint.style.opacity = '0' }
    if (this.warnOn) { this.warnOn = false; this.tint.classList.remove('warn') }
    if (this.msgShown) { this.msgShown = false; this.msg.classList.remove('on') }
    for (const s of this.sides) s.mesh.visible = false
    this.inNotice = false
    this.state.d = Infinity; this.state.k = 0; this.state.msg = ''; this.state.sides = 0
  }

  dispose(): void {
    this.tint.remove(); this.msg.remove()
    this.geo.dispose()
    for (const s of this.sides) (s.mesh.material as GFX.Material).dispose()
    this.group.removeFromParent()
  }
}
