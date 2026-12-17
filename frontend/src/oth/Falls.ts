import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import { type CullPart, cullHidden } from './Bridges'
import type { Horizon } from './Horizon'
import type { MapData } from './MapData'
import { POND_GLSL } from './pond'
import { gameParams } from '../settings'
import { STREAM_WIDEN } from './mapPrep'

/**
 * WATERFALLS (meta.water.falls — scripts/oth/scenery.mjs): each a SHEET of falling water from its lip to the plunge
 * pool, arcing out a little as it drops (more the taller it is) — THE POND WATER standing up (pond.ts — 2026-12-02, the
 * user: "whenever we have a waterfall we use something different … what I want is the same pond water in all places"):
 * its colour, its sky, its glint, its ripples racing down as the water falls; ragged at its edges. Cheap: a fall in one
 * draw, only when it's in view and not behind the hills; the paint noise the only texture. (Its foot's foam disc and
 * mist — white, glowing, a look of their own — are off; ?fallfoot=1 draws them, the A/B.)
 */
// (2026-12-10 — the user: "make the waterfall look more good, use any tricks you want": the sheet's WHITE WATER and
//  the foot's foam, rings and spray mist on again, lit as the clouds are; ?fallfoot=0 / ?whitewater=0 the A/Bs)
const FOOT = gameParams().get('fallfoot') !== '0'
const WHITE = gameParams().get('whitewater') !== '0'
/** A fall's sheet in rows: at least this many (a tall one more — one every ~5 m of its drop). */
const MIN_ROWS = 12
/** THE LEAD-IN (2026-12-17 — the user's picture: "we use 2 types, one for the waterfall and one above, and they're not
 *  connected": the stream's ribbon ended in a flat flap out over the bank, the fall's slab started beside it): a fall's
 *  sheet begins LEAD m up its stream, on the stream's surface and at its width — held inside its banks —, and bends over
 *  the lip in one piece, its rows close at the brink; the stream's ribbon stops under it (Water.ts trimAtLips), the two
 *  overlapping over a metre and a half where the sheet fades in. */
export const FALL_LEAD = 5
const LEAD_ROWS = 5

type Fall = NonNullable<MapData['meta']['water']['falls']>[number]
/** A fall's LIP where the ground really ends (2026-11-04, the user's screenshots: sheets hanging in the air — the
 *  valley's Hidden Falls and Veil Falls 3–5 m out in front of their cliffs, the desert's Spring Falls 126 m over the
 *  canyon floor with no cliff at all): along the fall's way out (lip → foot) the first point where the ground drops a
 *  quarter of the fall (≥ 2.5 m) under the water's surface, searched from 30 m behind the lip, then back to the brink
 *  (the last point within 1.5 m of the surface); `face(y)` = how far out from there the ground is first below y — the
 *  sheet keeps in front of the rock it falls past. Null when the ground behind the lip is already far below it:
 *  there's no cliff to fall from. */
export function fallLip(map: MapData, f: Fall): { x: number; z: number; y: number; dx: number; dz: number; hw: number; drop: number; face: (y: number, side: number) => number } | null {
  let dx = f.bx - f.x, dz = f.bz - f.z
  const l = Math.hypot(dx, dz)
  if (l < 1e-3) return null
  dx /= l; dz /= l
  const H = Math.max(0.5, f.y - f.by), D = Math.max(2.5, 0.25 * H)
  const g = (s: number, side = 0) => map.height(f.x + dx * s - dz * side, f.z + dz * s + dx * side)
  let edge = NaN
  for (let s = -30, top = false; s <= 12; s += 0.25) {
    const below = g(s) < f.y - D
    if (!below) top = true
    else if (top) { edge = s - 0.25; break }
  }
  if (Number.isNaN(edge)) return null
  // … and back up to the brink (a sloped or stepped face: the point a quarter of the way down lay metres out from it)
  while (edge > -30 && g(edge) < f.y - 1.5) edge -= 0.25
  const x = f.x + dx * edge, z = f.z + dz * edge
  // (the ground as DRAWN, not as read: out of the box the land is the world's 8 m grid in triangles — and coarser with
  //  distance — whose faces stand out past the smooth reading on a cliff: its cell's highest corner, which no triangle
  //  of it stands above — 2026-12-01, Skyfall's teeth through its sheet)
  const G = map.far.step, O = map.far.origin
  // (a cell's top read once: the search below steps 0.25 m — ~32 steps a cell, 4 corners each)
  const cells = new Map<number, number>()
  const top = (px: number, pz: number) => {
    if (map.inBox(px, pz)) return map.height(px, pz)
    const i = Math.floor((px - O) / G), j = Math.floor((pz - O) / G), k = i * 65536 + j
    let h = cells.get(k)
    if (h === undefined) {
      const x0 = O + i * G, z0 = O + j * G
      h = Math.max(map.far.sample(x0, z0), map.far.sample(x0 + G, z0), map.far.sample(x0, z0 + G), map.far.sample(x0 + G, z0 + G))
      cells.set(k, h)
    }
    return h
  }
  const face = (y: number, side: number) => {
    for (let s = 0; s <= 40; s += 0.25) if (top(x + dx * s - dz * side, z + dz * s + dx * side) < y) return s
    return 40
  }
  return { x, z, y: f.y, dx, dz, hw: f.hw, drop: H, face }
}

export class Falls {
  readonly group = new GFX.Group()
  /** The hills' occlusion (main.ts). */
  horizon: Horizon | null = null
  private parts: CullPart[] = []

  constructor(map: MapData, atmos: Atmosphere) {
    const F = map.meta.water.falls ?? []
    if (!F.length) return
    const sheetMat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3, uniforms: { ...atmos.uniforms }, vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG,
      transparent: true, depthWrite: false, side: GFX.DoubleSide, defines: WHITE ? { OTH_WHITEWATER: '' } : {},
    })
    const footMat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3, uniforms: { ...atmos.uniforms }, vertexShader: FOOT_VERT, fragmentShader: FOOT_FRAG,
      transparent: true, depthWrite: false,
    })
    // (the falls of a 500 m cell — a stream's cascades — share a sheet and a foot mesh, drawn only when in view and not
    //  behind the hills — `cull`; they stand in hidden basins and gorges: one mesh for all 28 was drawn from everywhere)
    const cells = new Map<string, typeof F>()
    for (const f of F) { const k = `${Math.floor(f.x / 500)},${Math.floor(f.z / 500)}`; cells.set(k, [...(cells.get(k) ?? []), f]) }
    for (const cell of cells.values()) {
      // the sheets: ROWS × 2 vertices each — aUV = (across −1…1, down 0…1), aDrop = the fall's height (m)
      const pos: number[] = [], uv: number[] = [], drop: number[] = [], idx: number[] = []
      // the feet: a foam disc (4 corners, aKind 0) and two mist billboards (4 corners each, aKind 1) — aCorner = the
      // corner (−1…1), aSize = radius / half size (m)
      const fpos: number[] = [], corner: number[] = [], size: number[] = [], kind: number[] = [], fidx: number[] = []
      const box = new GFX.Box3()
      for (const f of cell) {
        const lip = fallLip(map, f)
        if (!lip) { console.warn(`[falls] no cliff under the lip at ${f.x}, ${f.z} (${f.y} m): not drawn`); continue }
        const { dx, dz } = lip, sx = -dz, sz = dx, H = Math.max(0.5, f.y - f.by)
        // (the arc: thrown out over the lip, ~0.4 m for a short drop … ~2 m for a tall one — and never into the face)
        const reach = (t: number) => 0.25 + Math.min(2.2, 0.55 * Math.sqrt(H)) * Math.sqrt(t)
        const base = pos.length / 3
        // (no further out than the foot itself: a scree apron above the pool would draw the sheet's last rows out along it)
        const far = Math.max(reach(1), (f.bx - lip.x) * dx + (f.bz - lip.z) * dz + 1)
        // (a row every ~5 m of the drop — Skyfall's 164 m was 13 rows, 12.6 m apart, and the rock stood out between them)
        const ROWS = Math.max(MIN_ROWS, Math.min(40, Math.ceil(H / 5)))
        // (the drop's rows closer at the brink — the bend over the lip round, not one corner: (r / ROWS)^1.5 of the drop)
        const tq = (r: number) => Math.pow(r / ROWS, 1.5)
        const rowY = (r: number) => f.y + 0.05 - (H + 0.1) * tq(r)
        // (each row clear of the face across the sheet's whole width — five places, not its two edges — and down to the
        //  next row: the sheet runs straight between them, past whatever stands out there)
        const clear = (r: number) => {
          const w = f.hw * (1 + 0.18 * (r / ROWS))
          let m = 0
          for (const y of r < ROWS ? [rowY(r), rowY(r + 1)] : [rowY(r)]) for (const k of [-1, -0.5, 0, 0.5, 1]) m = Math.max(m, lip.face(y + 0.3, w * k))
          return m
        }
        let foot = 0, row = 0
        // THE LEAD-IN: on the stream's surface, from FALL_LEAD m up it to the lip — as wide as its ribbon at its start,
        // narrowing to the fall's own, and never out over ground that falls away under it (the flap)
        const gnd = (o: number, side: number) => map.height(lip.x + dx * o + sx * side, lip.z + dz * o + sz * side)
        for (let q = 0; q < LEAD_ROWS; q++) {
          const u = q / LEAD_ROWS, o = -FALL_LEAD * (1 - u), y = f.y + 0.05 + 0.04 * (1 - u) * FALL_LEAD
          const want = f.hw * (STREAM_WIDEN + (1 - STREAM_WIDEN) * u)
          for (const side of [-1, 1]) {
            let w = f.hw * 0.6
            while (w < want && gnd(o, (w + 0.25) * side) > y - 0.25) w += 0.25
            pos.push(lip.x + dx * o + sx * w * side, y, lip.z + dz * o + sz * w * side)
            box.expandByPoint(new GFX.Vector3(pos[pos.length - 3], pos[pos.length - 2], pos[pos.length - 1]))
            uv.push(side, u - 1)
            drop.push(H)
          }
          const k = base + row * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); row++
        }
        for (let r = 0; r <= ROWS; r++) {
          const t = tq(r), w = f.hw * (1 + 0.18 * t), y = rowY(r)
          const cr = r === 0 ? 0 : clear(r)
          for (const side of [-1, 1]) {
            // (1.5 m clear of the face, not 0.35: the ground is drawn from coarser meshes a few tens of metres off, whose
            //  faces stand out past the true cliff — they cut into the sheet, half a fall gone behind the rock; 2026-11-30)
            const o = Math.max(reach(t), r === 0 ? 0 : Math.min(far, cr + 1.5))
            if (r === ROWS) foot += o / 2
            pos.push(lip.x + dx * o + sx * w * side, y, lip.z + dz * o + sz * w * side)
            box.expandByPoint(new GFX.Vector3(pos[pos.length - 3], pos[pos.length - 2], pos[pos.length - 1]))
            uv.push(side, t)
            drop.push(H)
          }
          if (r < ROWS) { const k = base + row * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
          row++
        }
        // the foot: where the sheet meets the pool
        const cx = lip.x + dx * foot, cz = lip.z + dz * foot
        const quad = (y: number, s: number, kd: number) => {
          const b = fpos.length / 3
          for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { fpos.push(cx, y, cz); corner.push(a, c); size.push(s); kind.push(kd) }
          fidx.push(b, b + 1, b + 2, b, b + 2, b + 3)
        }
        quad(f.by + 0.04, f.hw * 1.9, 0)
        const ms = f.hw * 1.8 + H * 0.4
        quad(f.by + ms * 0.45, ms, 1)
        quad(f.by + ms * 0.8, ms * 0.8, 1.5)
        quad(f.by + ms * 1.15, ms * 0.65, 1.8)
        // (the box: the sheet, and the mist rising round its foot)
        box.expandByPoint(new GFX.Vector3(cx - ms, f.by + ms * 1.6, cz - ms)).expandByPoint(new GFX.Vector3(cx + ms, f.by, cz + ms))
      }
      const sheet = new GFX.BufferGeometry()
      sheet.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
      sheet.setAttribute('aUV', new GFX.Float32BufferAttribute(uv, 2))
      sheet.setAttribute('aDrop', new GFX.Float32BufferAttribute(drop, 1))
      sheet.setIndex(idx)
      sheet.computeBoundingSphere()
      const sheetMesh = new GFX.Mesh(sheet, sheetMat)
      sheetMesh.renderOrder = 6
      const feet = new GFX.BufferGeometry()
      feet.setAttribute('position', new GFX.Float32BufferAttribute(fpos, 3))
      feet.setAttribute('aCorner', new GFX.Float32BufferAttribute(corner, 2))
      feet.setAttribute('aSize', new GFX.Float32BufferAttribute(size, 1))
      feet.setAttribute('aKind', new GFX.Float32BufferAttribute(kind, 1))
      feet.setIndex(fidx)
      feet.computeBoundingSphere()
      feet.boundingSphere!.radius += 30 // (the billboards grow round their centres)
      const footMesh = new GFX.Mesh(feet, footMat)
      footMesh.renderOrder = 7
      const one = new GFX.Group()
      one.add(sheetMesh)
      if (FOOT) one.add(footMesh)
      this.group.add(one)
      this.parts.push({ obj: one, box })
    }
  }

  /** Skip the falls the hills hide (once a frame; the view culls the rest). */
  cull(): void { cullHidden(this.parts, this.horizon) }
}

const SHEET_VERT = /* glsl */ `
in vec2 aUV;
in float aDrop;
out vec2 vUV;
out float vDrop;
out vec3 vWorld;
void main() {
  vUV = aUV;
  vDrop = aDrop;
  vWorld = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`
const SHEET_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${POND_GLSL}
in vec2 vUV;
in float vDrop;
in vec3 vWorld;
void main() {
  // (vUV.y −1 … 0: the lead-in, on the stream's surface up from the lip — Falls.FALL_LEAD; 0 … 1 the drop)
  float lead = vUV.y;
  float down = max(vUV.y, 0.0) * vDrop, across = vUV.x * 2.2;
  float t = max(vUV.y, 0.0);
  // FALLING WATER SPEEDS UP: the ripples are carried down by the TIME the water has fallen, √(2·d / g) — they crawl over
  // the lip, stretch and race lower down (a fixed speed read as a belt)
  float tau = sqrt(2.0 * down / 9.81);
  vec3 V = normalize(uCamPos - vWorld);
  float dcam = length(uCamPos - vWorld);
  // the pond's ripples in the sheet's own metres (across it, down it), the layers falling with it
  vec2 slope = pondRipple(vec2(across, tau * 6.0), vec2(0.0, uTime * 6.0), 1.0 - smoothstep(25.0, 160.0, dcam));
  // the sheet's facing (from the screen: no attribute), toward the eye, tilted by them as the pond's up is
  vec3 Ns = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(Ns, V) < 0.0) Ns = -Ns;
  vec3 acrossW = normalize(cross(vec3(0.0, 1.0, 0.0), Ns) + vec3(1e-4, 0.0, 0.0));
  vec3 downW = normalize(cross(acrossW, Ns));
  vec3 N = normalize(Ns - acrossW * slope.x - downW * slope.y);
  // the pond's water, as a pond a couple of metres deep reads (k: its depth's 1 − e^(−0.55 d) at ~2 m)
  float F;
  vec3 c = pondSurface(N, V, 0.67, 1.0, F);
  // torn edges (strands), clear in over the lip, thinning out into the pool at the foot
  float n = texture(uNoise, vec2(across / 1.1, (tau - uTime) * 0.55)).r;
  float edge = 1.0 - smoothstep(0.6, 1.0, abs(vUV.x) + (n - 0.5) * 0.35);
  float alpha = edge * (0.9 + 0.08 * F) * smoothstep(-1.0, -0.7, lead) * (1.0 - smoothstep(0.88, 1.0, t) * (0.6 + 0.4 * n));   // (faded in over the stream's ribbon's end)
#ifdef OTH_WHITEWATER
  // WHITE WATER: the fall takes in air as it drops — streaks of white racing down it (carried by the time fallen, as
  // the ripples), few over the lip, most of it white by the foot; its torn edges white; over the lip a bright roll.
  // Lit as the clouds are: the sky's light and the sun's on white, a little more on the sunny side.
  float w1 = texture(uNoise, vec2(across * 0.55 + 0.13, (tau * 1.25 - uTime * 1.05) * 0.8)).r;
  float w2 = texture(uNoise, vec2(across * 1.6 + 0.71, (tau * 1.7 - uTime * 1.6) * 1.3)).g;
  float drop01 = clamp(down / max(vDrop, 1.0), 0.0, 1.0);
  float aer = smoothstep(0.62, 0.86, w1 * 0.62 + w2 * 0.38 + 0.36 * sqrt(drop01) - 0.06 + 0.25 * smoothstep(0.55, 1.0, abs(vUV.x)));
  aer = max(aer, smoothstep(0.35, 0.95, drop01) * (0.35 + 0.4 * w2));
  float lipRoll = (1.0 - smoothstep(0.0, 0.07, t)) * smoothstep(-0.3, 0.0, lead) * (0.55 + 0.45 * w2);
  vec3 foam = vec3(0.9, 0.94, 0.97) * (ambient(Ns) * 1.1 + uSunColor * (0.3 + 0.5 * max(dot(Ns, uSunDir), 0.0)));
  c = mix(c, foam, clamp(aer * 0.92 + lipRoll * 0.5, 0.0, 0.95));
  alpha = max(alpha, edge * smoothstep(-1.0, -0.7, lead) * aer * (1.0 - smoothstep(0.93, 1.0, t)));
#endif
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(applyAtmos(c, vWorld), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const FOOT_VERT = /* glsl */ `
uniform float uTime;
in vec2 aCorner;
in float aSize;
in float aKind;
out vec2 vCorner;
out float vKind;
out vec3 vWorld;
void main() {
  vCorner = aCorner;
  vKind = aKind;
  vec3 p = position;
  if (aKind < 0.5) {
    p.xz += aCorner * aSize; // the foam: flat on the pool
  } else {
    // the mist: a billboard facing the camera
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    // (rising and swaying, each its own way — the spray lifting off the pool)
    p += vec3(sin(uTime * 0.23 + aKind * 4.0), 0.0, cos(uTime * 0.19 + aKind * 3.0)) * aSize * 0.08 + vec3(0.0, sin(uTime * 0.31 + aKind * 2.0) * aSize * 0.06, 0.0);
    p += (right * aCorner.x + up * aCorner.y) * aSize;
  }
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`
const FOOT_FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
in vec2 vCorner;
in float vKind;
in vec3 vWorld;
void main() {
  float r = length(vCorner);
  if (r > 1.0) discard;
  // (lit as the clouds are — the sky's light and the sun's on white; at night it goes dim with them)
  vec3 light = ambient(vec3(0.0, 1.0, 0.0)) * 1.05 + uSunColor * 0.45;
  float alpha;
  if (vKind < 0.5) {
    // FOAM: churning, spreading out from where the sheet lands, a ragged edge
    float a = atan(vCorner.y, vCorner.x);
    float n = texture(uNoise, vec2(a * 0.8, r * 1.6 - uTime * 0.7)).g;
    float m = texture(uNoise, vWorld.xz / 2.2 + uTime * vec2(0.08, -0.05)).r;
    float ring = 0.5 + 0.5 * sin((r * 7.0 - uTime * 2.2) * 3.1416 + n * 3.0); // (rings of foam running out)
    alpha = (1.0 - smoothstep(0.3 + 0.35 * n, 1.0, r)) * (0.5 + 0.35 * m + 0.25 * ring * smoothstep(0.2, 0.6, r));
  } else {
    // MIST: a soft white cloud of spray, churning (a painted puff, not a fog)
    float n = texture(uNoise, vCorner * 0.35 + vec2(uTime * 0.03, -uTime * 0.05) + vKind).r;
    float n2 = texture(uNoise, vCorner * 0.9 - vec2(uTime * 0.07, uTime * 0.11) + vKind * 0.3).g;
    alpha = (1.0 - smoothstep(0.15 + 0.25 * n2, 1.0, r)) * (0.12 + 0.2 * n) * (vKind > 1.6 ? 0.55 : vKind > 1.2 ? 0.75 : 1.0);
  }
  gl_FragColor = vec4(applyAtmos(vec3(0.88, 0.92, 0.95) * light, vWorld), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
