import * as GFX from './gfx'
import { gameParams } from '../settings'

/**
 * A BAKE WITH SEVERAL OUTPUTS, COMPILED ONCE ON WINDOWS (2026-12-23 — a first visit took 50–60 s, CrazyGames asks 20).
 * ANGLE on Direct3D 11 compiles a linked program for ONE colour output; drawn into more, the whole pixel shader is
 * compiled AGAIN at that draw, on the GPU process's main thread — nothing else is drawn meanwhile. The ground cache's
 * bake (4 outputs) cost 12.6 s so, the grass field's (2) 24.5 s. Here the big shader writes ONE output, its bytes packed
 * into an RGBA32UI target (the same rounding the 8-bit targets do), and a tiny second pass lays them out in the real
 * targets: the same bytes but for the last rounding
 * (never more than 1 / 255 — measured), no second compile of anything big. Everywhere but Direct3D the bakes are as they were.
 * `?packbake=0`: off (the A/B — `scripts/harness/packbake.mjs`).
 */
export function packBakes(): boolean { return GFX.isD3D() && gameParams().get('packbake') !== '0' }

/** `frag`'s outputs (`layout(location = k) out highp vec4 name;`) packed into one, after its main. */
export function packedFrag(frag: string): string {
  const names: string[] = []
  const src = frag.replace(/layout\(location = \d\) out highp vec4 (\w+);/g, (_, n: string) => { names.push(n); return `highp vec4 ${n};` })
  return `${src.replace(/void main\(\)/, 'void bakeMain()')}
layout(location = 0) out highp uvec4 oPacked;
highp uint packBytes(highp vec4 v) { highp uvec4 q = uvec4(floor(clamp(v, 0.0, 1.0) * 255.0 + 0.5)); return q.x | (q.y << 8) | (q.z << 16) | (q.w << 24); }
void main() {
  bakeMain();
  oPacked = uvec4(${[0, 1, 2, 3].map((k) => (names[k] ? `packBytes(${names[k]})` : '0u')).join(', ')});
}
`
}

export class PackBake {
  /** the packed target: one tile's size */
  readonly rt: GFX.WebGLRenderTarget
  private readonly scene = new GFX.Scene()
  private readonly cam = new GFX.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly at = new GFX.Vector4()

  /** win: the bake's own window (its texels that didn't change are left alone, as the bake's `discard`) */
  constructor(size: number, outputs: number, win: GFX.Vector4) {
    this.rt = new GFX.WebGLRenderTarget(size, size, { type: GFX.UnsignedIntType, depthBuffer: false, minFilter: GFX.NearestFilter, magFilter: GFX.NearestFilter })
    const ks = Array.from({ length: outputs }, (_, k) => k)
    const mat = new GFX.ShaderMaterial({
      glslVersion: GFX.GLSL3,
      uniforms: { uPacked: { value: this.rt.texture }, uWin: { value: win }, uAt: { value: this.at } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
uniform highp usampler2D uPacked;
uniform highp vec4 uWin;
uniform highp vec4 uAt; // the window's texels a side, the tile's first texel in the target (x, y), its gutter
${ks.map((k) => `layout(location = ${k}) out highp vec4 u${k};`).join('\n')}
highp vec4 bytes(highp uint v) { return vec4(uvec4(v, v >> 8, v >> 16, v >> 24) & 255u) / 255.0; }
void main() {
  highp vec2 t = floor(gl_FragCoord.xy) - uAt.yz, c = t - uAt.w;
  highp vec2 X = uWin.xy + mod(c - uWin.xy, uAt.x), X0 = uWin.zw + mod(c - uWin.zw, uAt.x);
  if (X.x == X0.x && X.y == X0.y) discard;
  highp uvec4 p = texelFetch(uPacked, ivec2(t), 0);
${ks.map((k) => `  u${k} = bytes(p.${'xyzw'[k]});`).join('\n')}
}
`,
      depthTest: false,
      depthWrite: false,
      side: GFX.DoubleSide,
    })
    const geo = new GFX.BufferGeometry()
    geo.setAttribute('position', new GFX.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const mesh = new GFX.Mesh(geo, mat)
    mesh.frustumCulled = false
    this.scene.add(mesh)
  }

  /** `bake` drawn packed, then laid out into `to` (its viewport set by the caller). How many draws are not made yet
   *  (GFX.asyncDraws): the caller bakes again later. */
  run(r: GFX.WebGLRenderer, to: GFX.WebGLRenderTarget, bake: () => void, n: number, x = 0, y = 0, gutter = 0): number {
    r.setRenderTarget(this.rt)
    const late = GFX.asyncDraws(bake)
    r.setRenderTarget(to)
    if (late) return late
    this.at.set(n, x, y, gutter)
    return GFX.asyncDraws(() => r.render(this.scene, this.cam))
  }

  dispose(): void { this.rt.dispose() }
}
