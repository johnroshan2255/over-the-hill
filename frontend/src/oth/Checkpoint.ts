import * as GFX from './gfx'
import type { MapData } from './MapData'

/**
 * A RACE'S CHECKPOINT AS GTA DRAWS IT (2026-12-16 — the user: "in the race event it's showing a yellow thing on the
 * ground, it must be like in GTA"): not a disc painted on the land (GroundRing — kept for the areas: a start ring, the
 * hill, the summit) but a CYLINDER of light standing on the road — yellow, see-through, brightest at its foot and gone
 * at its top, its foot following the ground — and inside it a DOUBLE CHEVRON pointing at the NEXT checkpoint, turned to
 * face you about its own line so it always reads; the last one a CHEQUERED FLAG instead. Drawn narrower than the
 * server's judging radius (22 m for a race: anywhere near it counts) — a gate you aim for, not a stadium. Inside it
 * the wall fades (driving through: no sheet of yellow over the screen). Three small transparent draws, no depth
 * written, no lighting, no texture; built only when it moves.
 */
const H = 9 // (its height, m)
const N = 48 // (segments round)

const CYL_VERT = /* glsl */ `
in float aV;
in float aAngle;
out float vV;
out vec3 vN;
out vec3 vP;
void main() {
  vV = aV; vP = position;
  float a = aAngle * 6.2831853; vN = vec3(cos(a), 0.0, sin(a));
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`
const CYL_FRAG = /* glsl */ `
layout(location = 0) out highp vec4 outColor;
uniform vec3 uColor;
uniform float uTime;
uniform float uIn;
uniform vec3 uCam;
in float vV;
in vec3 vN;
in vec3 vP;
void main() {
  // (brightest at the foot, gone at the top; a bright band at the ground; a slow pulse up it)
  float body = pow(1.0 - vV, 1.5) * 0.3;
  float foot = smoothstep(0.06, 0.0, vV) * 0.45;
  float pulse = 0.06 * smoothstep(0.25, 0.0, abs(fract(vV * 1.6 - uTime * 0.35) - 0.5) * 2.0 - 0.75) * (1.0 - vV);
  // (ROUND, not a pane: more of the wall where you look along it — its two sides bright, its middle clear, as GTA's)
  vec3 V = normalize(uCam - vP);
  float graze = 1.0 - abs(dot(vN, V));
  float a = (body * (0.3 + 1.6 * graze * graze) + foot + pulse) * (1.0 - 0.8 * uIn);
  if (a < 0.004) discard;
  outColor = vec4(uColor * (1.0 + 0.6 * foot), a);
}`
const SIGN_VERT = /* glsl */ `
in vec2 aUv;
out vec2 vUv;
uniform float uTime;
uniform float uFlag;
void main() {
  vUv = aUv;
  vec3 p = position;
  // (the flag waves: a ripple along it, more toward its free end)
  if (uFlag > 0.5) p.z += sin(aUv.x * 7.0 - uTime * 5.0) * 0.18 * aUv.x;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`
const SIGN_FRAG = /* glsl */ `
layout(location = 0) out highp vec4 outColor;
uniform vec3 uColor;
uniform float uFlag;
uniform float uIn;
in vec2 vUv;
void main() {
  vec3 c = uColor;
  if (uFlag > 0.5) {
    vec2 q = floor(vUv * vec2(6.0, 4.0));
    c = mod(q.x + q.y, 2.0) < 0.5 ? vec3(0.92) : vec3(0.03);
  }
  outColor = vec4(c, 0.92 * (1.0 - 0.95 * uIn));
}`

/** two chevrons (">>"), pointing +x, in the x–y plane, ~3.6 m long */
function chevrons(): GFX.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const one = (x0: number) => {
    // (a chevron: two bars meeting at its tip — each a quad 0.7 m thick)
    const t = 0.75, L = 1.5, Hh = 1.35
    const pts = [[x0, Hh], [x0 + t, Hh], [x0 + L + t, 0], [x0 + L, 0], [x0, -Hh], [x0 + t, -Hh]]
    const b = pos.length / 3
    for (const [x, y] of pts) { pos.push(x, y, 0); uv.push(0, 0) }
    idx.push(b, b + 3, b + 1, b + 1, b + 3, b + 2, b + 3, b + 4, b + 2, b + 2, b + 4, b + 5)
  }
  one(-1.9); one(-0.2)
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('aUv', new GFX.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}
/** a flag on its pole's side: 3.2 × 2.1 m, its pole at x = 0 */
function flag(): GFX.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const nx = 12, ny = 2, W = 3.2, Hf = 2.1
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { pos.push((i / nx) * W - W / 2, (j / ny) * Hf - Hf / 2, 0); uv.push(i / nx, j / ny) }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b + 1, a, b + 1, b) }
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  g.setAttribute('aUv', new GFX.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

const _x = new GFX.Vector3(), _y = new GFX.Vector3(), _z = new GFX.Vector3(), _m = new GFX.Matrix4()

export class Checkpoint {
  readonly group = new GFX.Group()
  private readonly geo = new GFX.BufferGeometry()
  private readonly cyl: GFX.Mesh
  private readonly arrow: GFX.Mesh
  private readonly flagMesh: GFX.Mesh
  private readonly cu = { uColor: { value: new GFX.Color(1.0, 0.72, 0.08) }, uTime: { value: 0 }, uIn: { value: 0 }, uCam: { value: new GFX.Vector3() } }
  private key = ''
  private cx = 0
  private cz = 0
  private cy = 0
  private r = 8
  /** the way on: the horizontal direction to the next checkpoint (null: the finish — the flag) */
  private way: { x: number; z: number } | null = null

  constructor(private readonly map: () => MapData) {
    const tr = { transparent: true, depthWrite: false, side: GFX.DoubleSide }
    this.cyl = new GFX.Mesh(this.geo, new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: this.cu, vertexShader: CYL_VERT, fragmentShader: CYL_FRAG, ...tr }))
    this.cyl.frustumCulled = false
    this.cyl.renderOrder = 6
    const sign = (flagOn: boolean, colour: GFX.Color) => new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3, vertexShader: SIGN_VERT, fragmentShader: SIGN_FRAG, ...tr,
      uniforms: { uColor: { value: colour }, uTime: this.cu.uTime, uIn: this.cu.uIn, uFlag: { value: flagOn ? 1 : 0 } },
    })
    this.arrow = new GFX.Mesh(chevrons(), sign(false, new GFX.Color(1.0, 0.82, 0.2)))
    this.flagMesh = new GFX.Mesh(flag(), sign(true, new GFX.Color(1, 1, 1)))
    for (const m of [this.arrow, this.flagMesh]) { m.frustumCulled = false; m.renderOrder = 7 }
    this.group.add(this.cyl, this.arrow, this.flagMesh)
    this.group.visible = false
  }

  set visible(v: boolean) { this.group.visible = v }
  get visible(): boolean { return this.group.visible }

  /** At (x, z), judged within r m (drawn narrower); `next`: the checkpoint after it (null: this is the finish). */
  set(x: number, z: number, r: number, next: { x: number; z: number } | null): void {
    const rv = Math.max(4, Math.min(9, r * 0.42))
    const key = `${x.toFixed(1)},${z.toFixed(1)},${rv.toFixed(2)},${next ? `${next.x.toFixed(0)},${next.z.toFixed(0)}` : 'end'}`
    if (key === this.key) return
    this.key = key
    const map = this.map()
    this.cx = x; this.cz = z; this.r = rv
    this.cy = map.height(x, z)
    if (next) { const dx = next.x - x, dz = next.z - z, L = Math.hypot(dx, dz) || 1; this.way = { x: dx / L, z: dz / L } } else this.way = null
    // (its foot on the ground all round — sunk a little, no gap on a slope; its top level)
    const pos: number[] = [], v: number[] = [], ang: number[] = [], idx: number[] = []
    const top = this.cy + H
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = t * Math.PI * 2, px = x + Math.cos(a) * rv, pz = z + Math.sin(a) * rv
      const g = map.height(px, pz) - 0.6
      pos.push(px, g, pz, px, Math.max(top, g + H * 0.7), pz)
      v.push(0, 1); ang.push(t, t)
    }
    for (let i = 0; i < N; i++) { const k = i * 2; idx.push(k, k + 2, k + 3, k, k + 3, k + 1) }
    this.geo.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
    this.geo.setAttribute('aV', new GFX.Float32BufferAttribute(v, 1))
    this.geo.setAttribute('aAngle', new GFX.Float32BufferAttribute(ang, 1))
    this.geo.setIndex(idx)
    this.geo.computeBoundingSphere()
    this.arrow.visible = !!this.way
    this.flagMesh.visible = !this.way
  }

  /** Each frame: the clock, the wall faded with the camera inside it, the chevrons / flag turned to the camera. */
  update(dt: number, cam: GFX.Vector3): void {
    if (!this.group.visible) return
    this.cu.uTime.value += dt
    this.cu.uCam.value.copy(cam)
    const dIn = Math.hypot(cam.x - this.cx, cam.z - this.cz)
    this.cu.uIn.value = 1 - GFX.MathUtils.smoothstep(dIn, this.r * 0.85, this.r * 1.6)
    const y = this.cy + 3.4
    if (this.way) {
      // (the chevrons' line along the way on; their face turned about it toward the camera — always seen, never edge-on
      //  unless you look straight down it)
      _x.set(this.way.x, 0, this.way.z)
      _z.set(cam.x - this.cx, cam.y - y, cam.z - this.cz)
      _z.addScaledVector(_x, -_z.dot(_x))
      if (_z.lengthSq() < 1e-4) _z.set(0, 1, 0)
      _z.normalize()
      _y.crossVectors(_z, _x)
      this.arrow.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z))
      this.arrow.position.set(this.cx, y, this.cz)
    } else {
      // (the flag: upright, facing the camera about its pole)
      const a = Math.atan2(cam.x - this.cx, cam.z - this.cz)
      this.flagMesh.rotation.set(0, a, 0)
      this.flagMesh.position.set(this.cx, y + 0.6, this.cz)
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    this.geo.dispose()
    this.arrow.geometry.dispose()
    this.flagMesh.geometry.dispose()
  }
}
