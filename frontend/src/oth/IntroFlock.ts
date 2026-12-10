import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'

/**
 * THE OPENING FILM'S FLOCK (docs/PLAN_intro.md §4 — Intro.ts): nine birds in a V (seven and two stragglers) that the
 * camera flies beneath in its first shot, close enough to fill the top of the frame — the sky's birds (Birds.ts, 8
 * triangles, made to be seen far off) would show their edges there. Built here, not in Blender (a first cut): a body
 * with a keel under it, a head, a fanned tail, each wing in two parts — the arm to the elbow, the hand past it with
 * its long primaries notched at the tip — 44 triangles a bird, one draw. Their wings beat in the vertex shader (each
 * bird its own phase, now and then a glide), their places in the V drift a little so it breathes. Seen from beneath
 * against a bright morning sky: dark undersides, the sun's warmth on their edges. Drawn only while the film plays.
 * The flock's place and way are the director's (`set`): its centre, heading, the bank of its turn.
 */
export class IntroFlock {
  readonly mesh: GFX.Mesh
  private readonly u = {
    uFlock: { value: new GFX.Vector4() }, // centre x y z, heading (rad: forward (−sin, −cos))
    uFlockT: { value: new GFX.Vector2() }, // the film's clock (s), the bank (rad, + right wing down)
  }

  constructor(atmos: Atmosphere) {
    const base = birdShape()
    const g = new GFX.InstancedBufferGeometry()
    g.index = base.index
    g.setAttribute('position', base.attributes.position)
    g.setAttribute('aPart', base.attributes.aPart)
    // per bird: its place in the V (right, back, up — m), its span (m), its seed
    const member: number[] = [], seed: number[] = []
    let s = 0x1b2d
    const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
    for (let k = 0; k < 9; k++) {
      const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(Math.min(k, 7) / 2)
      // (the two stragglers: off the V's left arm, out of step)
      const [r, b, up] = k < 7 ? [side * 2.4, Math.abs(side) * 2.9, (rnd() - 0.5) * 0.5] : k === 7 ? [-12.5, 13.5, 1.1] : [-15.5, 17.5, -0.6]
      member.push(r, b, up, 1.55 + rnd() * 0.2)
      seed.push(rnd())
    }
    g.setAttribute('aMember', new GFX.InstancedBufferAttribute(new Float32Array(member), 4))
    g.setAttribute('aSeed', new GFX.InstancedBufferAttribute(new Float32Array(seed), 1))
    g.instanceCount = 9
    const mat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { ...atmos.uniforms, ...this.u },
      side: GFX.DoubleSide,
      vertexShader: VERT,
      fragmentShader: FRAG,
    })
    this.mesh = new GFX.Mesh(g, mat)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  /** The flock this frame: its centre, heading (forward (−sin h, −cos h)), its turn's bank, the film's clock. */
  set(x: number, y: number, z: number, heading: number, bank: number, t: number): void {
    this.u.uFlock.value.set(x, y, z, heading)
    this.u.uFlockT.value.set(t, bank)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as GFX.Material).dispose()
  }
}

/** One bird, a wingspan of 2 (x right, z forward, y up): part 0 the body, 1 the arm (bends at the shoulder), 2 the
 *  hand (bends again at the elbow, 0.45 out). No two triangles overlap in one plane (NOTHING IN ONE PLANE): the wings
 *  and the body's top in y = 0 side by side, the keel upright under the body. */
/** A simple polygon (its corners' indices, in order) cut into triangles by ear clipping — on the plane `xy` gives. */
function earClip(poly: number[], xy: (i: number) => [number, number]): number[] {
  const P = poly.slice(), out: number[] = []
  const cross = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  // (its winding: the ears are the corners that turn the way the whole does)
  let area = 0
  for (let i = 0; i < P.length; i++) { const a = xy(P[i]), b = xy(P[(i + 1) % P.length]); area += a[0] * b[1] - b[0] * a[1] }
  const sgn = Math.sign(area) || 1
  for (let guard = 0; P.length > 3 && guard < 200; guard++) {
    let cut = false
    for (let i = 0; i < P.length; i++) {
      const ia = P[(i + P.length - 1) % P.length], ib = P[i], ic = P[(i + 1) % P.length], a = xy(ia), b = xy(ib), c = xy(ic)
      if (cross(a, b, c) * sgn <= 1e-9) continue
      // (no other corner inside it)
      if (P.some((j) => { if (j === ia || j === ib || j === ic) return false; const q = xy(j); return cross(a, b, q) * sgn > 0 && cross(b, c, q) * sgn > 0 && cross(c, a, q) * sgn > 0 })) continue
      out.push(ia, ib, ic)
      P.splice(i, 1)
      cut = true
      break
    }
    if (!cut) break
  }
  if (P.length === 3) out.push(P[0], P[1], P[2])
  return out
}

function birdShape(): GFX.BufferGeometry {
  const v: number[][] = []
  const tri: number[] = []
  const at = (x: number, y: number, z: number, part: number) => (v.push([x, y, z, part]), v.length - 1)
  // the body's top: head, neck, shoulders, hips, the tail's root and fan — its outline ear-clipped (the tail's notches
  // fold back seen from the back's middle: a fan from there laid triangles over each other)
  const ring = [
    at(0, 0, 0.44, 0), at(0.04, 0, 0.3, 0), at(0.075, 0, 0.12, 0), at(0.065, 0, -0.12, 0), at(0.035, 0, -0.2, 0),
    at(0.13, 0, -0.4, 0), at(0.045, 0, -0.44, 0), at(0, 0, -0.41, 0), at(-0.045, 0, -0.44, 0), at(-0.13, 0, -0.4, 0),
    at(-0.035, 0, -0.2, 0), at(-0.065, 0, -0.12, 0), at(-0.075, 0, 0.12, 0), at(-0.04, 0, 0.3, 0),
  ]
  tri.push(...earClip(ring, (i) => [v[i][0], v[i][2]]))
  // the keel: the belly's depth, upright under the body (its own plane — x = 0)
  const k0 = at(0, 0, 0.3, 0), k1 = at(0, -0.07, 0.12, 0), k2 = at(0, -0.06, -0.1, 0), k3 = at(0, 0, -0.2, 0), k4 = at(0, 0, 0.05, 0)
  tri.push(k0, k1, k4, k4, k1, k2, k4, k2, k3)
  // each wing: the arm from the shoulder to the elbow, the hand to its tip with the primaries' notches
  for (const sd of [1, -1]) {
    // (the arm's root just off the body's edge — 0.076 m: the two never overlap in one plane)
    const a0 = at(0.076 * sd, 0, 0.11, 1), a1 = at(0.076 * sd, 0, -0.09, 1), e0 = at(0.45 * sd, 0, 0.13, 1), e1 = at(0.45 * sd, 0, -0.17, 1)
    tri.push(a0, e0, a1, a1, e0, e1)
    const h0 = at(0.45 * sd, 0, 0.13, 2), h1 = at(0.45 * sd, 0, -0.17, 2)
    const edge = [at(0.62 * sd, 0, 0.1, 2), at(0.8 * sd, 0, 0.02, 2), at(1.0 * sd, 0, -0.08, 2), at(0.97 * sd, 0, -0.15, 2), at(0.9 * sd, 0, -0.12, 2), at(0.88 * sd, 0, -0.2, 2), at(0.81 * sd, 0, -0.16, 2), at(0.77 * sd, 0, -0.23, 2), at(0.7 * sd, 0, -0.18, 2), at(0.64 * sd, 0, -0.22, 2)]
    // (the hand's outline — the elbow's front, round the tip and the primaries' notches, the elbow's back — cut into
    //  triangles by ear clipping: the notches fold back seen from the elbow, and a fan from there laid two triangles
    //  over each other in one plane — NOTHING IN ONE PLANE)
    tri.push(...earClip([h0, ...edge, h1], (i) => [v[i][0], v[i][2]]))
  }
  const g = new GFX.BufferGeometry()
  g.setAttribute('position', new GFX.Float32BufferAttribute(v.flatMap((p) => p.slice(0, 3)), 3))
  g.setAttribute('aPart', new GFX.Float32BufferAttribute(v.map((p) => p[3]), 1))
  g.setIndex(tri)
  return g
}

const VERT = /* glsl */ `
${ATMOS_GLSL}
in float aPart;
in vec4 aMember;
in float aSeed;
uniform vec4 uFlock;
uniform vec2 uFlockT;
out vec3 vWorld;
out vec3 vN;
out float vUnder;
void main() {
  float t = uFlockT.x, s = aSeed, bank = uFlockT.y;
  vec3 F = vec3(-sin(uFlock.w), 0.0, -cos(uFlock.w)), R = vec3(-F.z, 0.0, F.x), U = vec3(0.0, 1.0, 0.0);
  // the flock banked as one into its turn
  float cb = cos(bank), sb = sin(bank);
  vec3 Rb = R * cb - U * sb, Ub = R * sb + U * cb;
  // its place in the V, breathing
  vec3 m = aMember.xyz + vec3(sin(t * 0.37 + s * 41.0) * 0.5, sin(t * 0.29 + s * 23.0) * 0.35, sin(t * 0.43 + s * 17.0) * 0.6);
  vec3 c = uFlock.xyz + Rb * m.x - F * m.y + Ub * m.z;
  // the wings: a steady beat, now and then a glide on them half raised
  float beat = t * (2.4 + 0.5 * s) * 6.2832 + s * 9.0;
  float glide = smoothstep(0.62, 0.7, fract(t * 0.11 + s)) * (1.0 - smoothstep(0.9, 0.98, fract(t * 0.11 + s)));
  float amp = 0.62 * (1.0 - glide);
  float a1 = amp * sin(beat) + 0.06 + 0.1 * glide, a2 = amp * 0.75 * sin(beat - 0.8) - 0.04 * glide;
  vec3 p = position;
  float side = sign(p.x), e = 0.45, ax = abs(p.x);
  if (aPart > 0.5) {
    float inner = min(ax, e), outer = ax - inner;
    p.x = side * (inner * cos(a1) + outer * cos(a1 + a2));
    p.y = inner * sin(a1) + outer * sin(a1 + a2);
  }
  p *= aMember.w * 0.5;
  // the body rises and falls a little against the beat
  vec3 w = c + Rb * p.x + Ub * (p.y - 0.04 * aMember.w * sin(beat)) + F * p.z;
  vec3 N = Ub;
  vN = dot(N, uCamPos - w) < 0.0 ? -N : N;
  vUnder = step(0.0, dot(Ub, w - uCamPos)); // (seen from beneath: the underside)
  vWorld = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec3 vWorld;
in vec3 vN;
in float vUnder;
void main() {
  vec3 N = normalize(vN);
  // a goose's grey-brown: darker beneath, against the sky; the low sun warm on what faces it
  vec3 alb = mix(vec3(0.16, 0.14, 0.12), vec3(0.07, 0.065, 0.06), vUnder);
  vec3 col = alb * (ambient(N) * 0.9 + uSunColor * max(dot(N, uSunDir), 0.0) * 0.7);
  gl_FragColor = vec4(applyAtmos(col, vWorld), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
