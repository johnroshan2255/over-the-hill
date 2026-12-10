import * as GFX from './gfx'

/**
 * THE YELLOW CIRCLE — GTA's marker (2026-12-03 for the garages, Shops.ts; 2026-12-10 the user: "add a yellow circle
 * around the crate like we have in garage, and do that in all the places we discover, so to discover you need to go
 * into that circle"): a short column of light, brightest at its foot and gone at its top, over a ring on the ground and
 * a faint disc inside it — breathing slowly; additive, past white for the bloom. Each point of it on the ground under it
 * (`ground`, + 7 cm). One clock for every circle (`markerTick`, once a frame — main.ts).
 *
 * Its cost: 48 segments — ~290 triangles, one draw, no depth written; made when it's near, freed when it's far (its
 * owners: Shops.ts, Crates.ts, PlaceMarks.ts).
 */
export const MARK_YELLOW = new GFX.Color(1.0, 0.74, 0.12)
export const MARK_RED = new GFX.Color(0.9, 0.16, 0.1)
const TIME = { value: 0 }
/** The circles breathe: once a frame. */
export function markerTick(dt: number): void { TIME.value += dt }

const VERT = /* glsl */ `
in float aV;
in float aK;
out float vV;
out float vK;
void main() {
  vV = aV;
  vK = aK;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`
const FRAG = /* glsl */ `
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

export type MarkerUniforms = { uColor: { value: GFX.Color }; uTime: { value: number }; uOn: { value: number } }
/** A circle's material: its own colour and its own on/off (a garage's goes red, or out) — or one shared by many. */
export function markerMaterial(colour = MARK_YELLOW): { mat: GFX.ShaderMaterial; u: MarkerUniforms } {
  const u: MarkerUniforms = { uColor: { value: colour.clone() }, uTime: TIME, uOn: { value: 1 } }
  const mat = new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: GFX.AdditiveBlending, side: GFX.DoubleSide, toneMapped: false })
  return { mat, u }
}

/** A circle of radius r (m) at (x, z), its column h tall, on the ground: its wall (aK 0, aV up it 0 … 1) and its disc
 *  (aK 1, aV out from the middle 0 … 1). */
export function markerMesh(x: number, z: number, r: number, h: number, ground: (x: number, z: number) => number, mat: GFX.Material, N = 48): GFX.Mesh {
  const pos: number[] = [], av: number[] = [], ak: number[] = [], idx: number[] = []
  const gy = (px: number, pz: number) => ground(px, pz) + 0.07
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = gy(px, pz)
    pos.push(px, y, pz, px, y + h, pz); av.push(0, 1); ak.push(0, 0)
    if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
  }
  const disc = pos.length / 3
  pos.push(x, gy(x, z), z); av.push(0); ak.push(1)
  for (const f of [0.5, 0.9, 1]) for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, px = x + Math.cos(a) * r * f, pz = z + Math.sin(a) * r * f
    pos.push(px, gy(px, pz), pz); av.push(f); ak.push(1)
  }
  for (let i = 0; i < N; i++) idx.push(disc, disc + 1 + i, disc + 1 + ((i + 1) % N))
  for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) {
    const a0 = disc + 1 + k * N, a1 = a0 + N, j = (i + 1) % N
    idx.push(a0 + i, a1 + i, a0 + j, a0 + j, a1 + i, a1 + j)
  }
  const geo = new GFX.BufferGeometry()
  geo.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aV', new GFX.Float32BufferAttribute(av, 1))
  geo.setAttribute('aK', new GFX.Float32BufferAttribute(ak, 1))
  geo.setIndex(idx)
  geo.computeBoundingSphere()
  const m = new GFX.Mesh(geo, mat)
  m.renderOrder = 6
  // (made and freed as the player moves — a harness counting the scene's things leaves it out)
  m.userData.marker = true
  return m
}
