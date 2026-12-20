import { FOG_S, type Regions } from './Regions'

/** (MapFog.prepare) the noise volume being made in its worker — once a page. */
let noise: Promise<Uint8Array> | null = null
/** (MapFog.early) the context made at boot, taken by make; null: none (no WebGL2, or taken) */
let early: { c: HTMLCanvasElement; gl: WebGL2RenderingContext } | null | undefined
const NOISE_N = 64

/**
 * THE MAP'S FOG, A REAL VOLUME (2026-11-29, the user: "for the fog clearing use real volumetric fog … make it like a
 * thick fog moving"). The map's locked regions lie under a bank of fog 200 m deep, raymarched from above in its own
 * small WebGL2 canvas between the chart and the map's marks (MapView): a billowy density (a 64³ noise volume — value
 * noise and Worley puffs — made once) whose tops catch a low sun and shade their own hollows, drifting and churning
 * all the time. A region opening (Regions.reveal) has its fog EATEN and PUSHED OUT from its tower: the ring's edge
 * frays into wisps that lift and thin, lit warm from the cleared side; a thin mist trails behind it and goes.
 *
 * Only while the map is open; drawn at half the map's pixels (a third on a phone — fog is soft), 30 steps down and 3
 * toward the sun (16 and 2 on a phone). No WebGL2: null — MapView keeps the flat fog (Regions.fogCanvas).
 */
export class MapFog {
  readonly canvas: HTMLCanvasElement
  private readonly gl: WebGL2RenderingContext
  private readonly prog: WebGLProgram
  private readonly u: Record<string, WebGLUniformLocation | null> = {}
  private readonly maskTex: WebGLTexture
  private maskKey = ''
  /** (the regions' grid — the whole country's: Regions.FOG_S) */
  private readonly S = FOG_S
  private readonly mask: Uint8Array
  private cleared = false

  /** The noise volume begun in its worker (main.ts calls it early in the load: it's ready long before a map opens). */
  static prepare(): Promise<Uint8Array> {
    return (noise ??= new Promise<Uint8Array>((res, rej) => {
      const w = new Worker(new URL('./mapFog.worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<Uint8Array>) => { res(e.data); w.terminate() }
      w.onerror = (e) => { rej(e); w.terminate() }
      w.postMessage({ n: NOISE_N })
    }))
  }
  /** The noise volume is in and the program linked: drawn (till then MapView keeps the flat fog — nothing of the chart
   *  shows through). */
  get ready(): boolean { return this.noiseIn && this.linked() }
  private noiseIn = false
  private link: 'pending' | 'ok' | 'failed' = 'pending'
  /** (2026-12-21, optimizing the load: its program compiled and linked off the thread — KHR_parallel_shader_compile —
   *  never asked till it's done; asked at once it held the load's warm-up 0.6–1.4 s) */
  private linked(): boolean {
    if (this.link !== 'pending') return this.link === 'ok'
    const gl = this.gl, p = this.prog, ext = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null
    if (ext && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) return false
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { this.link = 'failed'; console.warn('map fog: ' + gl.getProgramInfoLog(p)); return false }
    for (const n of ['uMask', 'uNoise', 'uView', 'uTime', 'uBurn', 'uBurnK', 'uRes', 'uFog', 'uLit', 'uSeen']) this.u[n] = gl.getUniformLocation(p, n)
    gl.useProgram(p)
    gl.uniform1i(this.u.uMask, 0)
    gl.uniform1i(this.u.uNoise, 1)
    gl.uniform1i(this.u.uSeen, 2)
    this.link = 'ok'
    return true
  }
  private seenTex: WebGLTexture | null = null
  private seenRev = -1
  private seenPx: Uint8Array | null = null

  /** (2026-12-21, optimizing the load) its WebGL2 context made AT BOOT (main.ts), while the GPU's process is idle:
   *  made in the warm-up it waited ~1 s behind the game's shader compiles */
  static early(): void {
    if (early !== undefined) return
    try {
      const c = document.createElement('canvas')
      const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'default' })
      early = gl ? { c, gl } : null
    } catch { early = null }
  }

  static make(phone: boolean): MapFog | null {
    performance.mark('oth:mapfog-start')
    try {
      MapFog.early()
      const e = early
      early = null
      return e && !e.gl.isContextLost() ? new MapFog(e.c, e.gl, phone) : null
    } catch { return null } finally { performance.measure('oth:mapfog-make', 'oth:mapfog-start') }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, private readonly phone: boolean) {
    this.canvas = canvas
    this.gl = gl
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const p = (this.prog = gl.createProgram()!)
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT))
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag(phone ? 16 : 30, phone ? 2 : 3, phone ? 0 : 1)))
    gl.linkProgram(p)
    gl.bindVertexArray(gl.createVertexArray())
    // the noise volume: made in its worker (MapFog.prepare), sent up when it's in
    const N = NOISE_N, tex3 = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_3D, tex3)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, N, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, null)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v)
    void MapFog.prepare().then((vol) => {
      if (gl.isContextLost()) return
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_3D, tex3)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, N, N, N, gl.RED, gl.UNSIGNED_BYTE, vol)
      gl.activeTexture(gl.TEXTURE0)
      this.noiseIn = true
    }, () => { /* (no worker: the flat fog stays) */ })
    // the mask: R — a locked region's fog; G — the region opening now
    this.mask = new Uint8Array(this.S * this.S * 2)
    this.maskTex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, this.S, this.S, 0, gl.RG, gl.UNSIGNED_BYTE, this.mask)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    // WHERE YOU'VE BEEN (Regions.seen — Survey.ts's 64 m cells): the fog thinned there, soft-edged (linear)
    this.seenTex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, this.seenTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1))
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    gl.activeTexture(gl.TEXTURE0)
  }

  /** Drawn for the map's view (centre x, z and half WIDTH v, m) at `cw` × `ch` css px (a square on a desk; a phone's map
   *  the screen's width — 2026-12-15: THE SAME PIXELS as the square it was, laid out wide; the fog is soft); `t` s. */
  render(R: Regions, cx: number, cz: number, v: number, half: number, cw: number, ch: number, t: number): void {
    const gl = this.gl
    if (!this.ready) return
    const k = R.revealK(), rv = k === null ? null : R.reveal
    // (nothing fogged and nothing burning: the canvas cleared once, nothing drawn)
    if (!rv && R.all) {
      if (!this.cleared) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.cleared = true }
      return
    }
    this.cleared = false
    const side = Math.max(64, Math.min(cw, ch) * Math.min(devicePixelRatio, 2) * (this.phone ? 0.34 : 0.5))
    const px = Math.round(side * Math.sqrt(cw / ch)), py = Math.round(side * Math.sqrt(ch / cw))
    if (this.canvas.width !== px || this.canvas.height !== py) { this.canvas.width = px; this.canvas.height = py }
    // the mask, made again when what's locked changes
    const key = `${[...R.unlocked].sort().join(',')}:${rv?.id ?? -1}`
    if (key !== this.maskKey) {
      this.maskKey = key
      const reg = R.regionGrid(this.S), m = this.mask
      for (let q = 0; q < reg.length; q++) {
        const id = reg[q]
        m[q * 2] = R.unlocked.has(id) ? 0 : 255
        m[q * 2 + 1] = rv && rv.id === id ? 255 : 0
      }
      // (softened: a hard mask, sharpened in the shader, edged the fog in stair steps — a phone showed them; 16 m a
      //  pixel now, the whole country: 2 px ≈ the 8 m mask's 3)
      blurRG(m, this.S, 2)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.S, this.S, gl.RG, gl.UNSIGNED_BYTE, m)
    }
    gl.viewport(0, 0, px, py)
    gl.useProgram(this.prog)
    gl.uniform4f(this.u.uView, cx, cz, v, half)
    gl.uniform1f(this.u.uTime, t)
    // (where you've been — sent up when a cell's been added)
    if (R.seen && R.seenRev !== this.seenRev) {
      this.seenRev = R.seenRev
      const sn = R.seen, px = (this.seenPx ??= new Uint8Array(sn.S * sn.S))
      for (let q = 0; q < px.length; q++) px[q] = sn.seen[q] ? 255 : 0
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, this.seenTex)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, sn.S, sn.S, 0, gl.RED, gl.UNSIGNED_BYTE, px)
      gl.activeTexture(gl.TEXTURE0)
    }
    // (the sky's fog colour now — Regions.tone)
    gl.uniform3f(this.u.uFog, R.tone.c[0], R.tone.c[1], R.tone.c[2])
    gl.uniform3f(this.u.uLit, R.tone.lit[0], R.tone.lit[1], R.tone.lit[2])
    gl.uniform2f(this.u.uRes, px, py)
    if (rv && k !== null) {
      const at = R.towerAt(R.list[rv.id])
      gl.uniform4f(this.u.uBurn, at.x, at.z, R.ring() ?? 0, 1)
      gl.uniform1f(this.u.uBurnK, k)
    } else {
      gl.uniform4f(this.u.uBurn, 0, 0, 0, 0)
      gl.uniform1f(this.u.uBurnK, 0)
    }
    gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  dispose(): void { this.gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

/** A box blur of radius r, twice (≈ a gaussian), over both channels of an RG8 S² image — in place. */
function blurRG(m: Uint8Array, S: number, r: number): void {
  const tmp = new Uint16Array(S * S * 2), w = 2 * r + 1
  for (let pass = 0; pass < 2; pass++) {
    // rows into tmp
    for (let j = 0; j < S; j++) for (let ch = 0; ch < 2; ch++) {
      let s = 0
      for (let i = -r; i <= r; i++) s += m[(j * S + Math.min(S - 1, Math.max(0, i))) * 2 + ch]
      for (let i = 0; i < S; i++) {
        tmp[(j * S + i) * 2 + ch] = s
        s += m[(j * S + Math.min(S - 1, i + r + 1)) * 2 + ch] - m[(j * S + Math.max(0, i - r)) * 2 + ch]
      }
    }
    // columns back into m
    for (let i = 0; i < S; i++) for (let ch = 0; ch < 2; ch++) {
      let s = 0
      for (let j = -r; j <= r; j++) s += tmp[(Math.min(S - 1, Math.max(0, j)) * S + i) * 2 + ch]
      for (let j = 0; j < S; j++) {
        m[(j * S + i) * 2 + ch] = Math.round(s / (w * w))
        s += tmp[(Math.min(S - 1, j + r + 1) * S + i) * 2 + ch] - tmp[(Math.max(0, j - r) * S + i) * 2 + ch]
      }
    }
  }
}

const VERT = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`

/** The fog's fragment: `steps` down through the bank, `lsteps` toward the sun at each; `dither`: each pixel's start
 *  jittered (no banding between the steps — at a phone's third of the pixels it read as grain along the edges: off). */
const frag = (steps: number, lsteps: number, dither: number) => /* glsl */ `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D uMask;
uniform sampler3D uNoise;
uniform vec4 uView;   // the view's centre x, z, half-span (m), the regions' half (m — the whole country's: Regions.half)
uniform float uTime;
uniform vec4 uBurn;   // the opening region's tower x, z, the ring (m), on
uniform float uBurnK; // how far the opening has got (0 … 1)
uniform vec2 uRes;
uniform sampler2D uSeen; // where you've been (Survey.ts's cells) — the fog thinned there
uniform vec3 uFog;    // the sky's fog colour (display) — Regions.tone
uniform vec3 uLit;    // its tops in the light
out vec4 o;

const float H = 200.0;                       // the bank's depth (m)
const vec3 SUN = vec3(-0.74, 0.36, -0.56);   // low, from the map's top left (north-west): long shadows

float nz(vec3 p) { return texture(uNoise, p).r; }

// the fog's cover at (x, z): the regions' mask, its edge billowed by the noise — and the opening region eaten from
// its tower, the eaten edge pushed out and frayed
float cover(vec2 xz, out float rim) {
  rim = 0.0;
  vec2 muv = (xz + uView.w) / (2.0 * uView.w);
  vec2 m = texture(uMask, muv).rg;
  float edgeN = nz(vec3(xz / 520.0, uTime * 0.01)) - 0.5;
  // (the opening region's fog ADDED to the rest's, not the more of the two: blurred, each is half at their border —
  //  the larger left a seam of the chart along it)
  float g = 0.0;
  if (uBurn.w > 0.5 && m.g > 0.001) {
    float d = length(xz - uBurn.xy);
    float j = (nz(vec3(xz / 300.0, uTime * 0.05 + 3.1)) - 0.5) * 220.0 + (nz(vec3(xz / 95.0, uTime * 0.12)) - 0.5) * 90.0;
    float e = d + j - uBurn.z;                       // > 0: still fogged; < 0: cleared
    float keep = smoothstep(-30.0, 150.0, e);
    rim = exp(-abs(e - 40.0) / 70.0) * (1.0 - uBurnK * 0.6);
    // (a thin mist left behind the ring, going as the opening ends)
    float mist = 0.32 * smoothstep(-320.0, 0.0, e) * (1.0 - smoothstep(0.55, 1.0, uBurnK));
    g = m.g * max(keep, mist);
  }
  // (where you've been, thinned — not cleared: a region's fog until it's surveyed)
  return smoothstep(0.22, 0.78, m.r + g + edgeN * 0.55) * (1.0 - 0.5 * texture(uSeen, muv).r);
}

float density(vec3 p, float c, float rim) {
  if (c < 0.004) return 0.0;
  float h = p.y / H;
  // the drift: the whole bank moving slowly south-east, churning as it goes
  vec3 w = vec3(uTime * 22.0, 0.0, uTime * 13.0);
  float b = nz((p + w) / vec3(2600.0, 600.0, 2600.0) + vec3(0.0, uTime * 0.012, 0.0)) * 0.74
          + nz((p + w * 1.7) / vec3(1500.0, 340.0, 1500.0) + vec3(0.37, -uTime * 0.02, 0.11)) * 0.26;
  // the billows' tops: high where the noise is, low where the cover thins (the edge sinks and frays)
  float bb = smoothstep(0.22, 0.86, b);
  float top = (0.2 + 0.78 * bb) * (0.35 + 0.65 * c) + rim * 0.45;   // (at the opening ring the fog piles up as it's pushed)
  float d = smoothstep(top, top - 0.32, h);
  // the fine erosion — strong at the fraying ring and the thin edge
  float det = nz((p + w * 2.4) / vec3(300.0, 120.0, 300.0) + vec3(0.0, -uTime * 0.05, 0.0));
  d -= (0.12 + rim * 0.9 + (1.0 - c) * 0.6) * det * (1.0 - d * 0.6);
  return clamp(d, 0.0, 1.0) * mix(0.25, 1.0, c);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float vz = uView.z * uRes.y / uRes.x;   // (the view's half height: one scale both ways)
  vec2 xz = vec2(uView.x - uView.z + uv.x * 2.0 * uView.z, uView.y - vz + (1.0 - uv.y) * 2.0 * vz);
  if (abs(xz.x) > uView.w || abs(xz.y) > uView.w) { o = vec4(0.0); return; }
  // (the opening ring pushes the fog out: what's sampled here comes from nearer the tower)
  vec2 sxz = xz;
  float rim;
  float c = cover(xz, rim);
  if (c < 0.004) { o = vec4(0.0); return; }
  if (uBurn.w > 0.5 && rim > 0.01) sxz -= normalize(xz - uBurn.xy + 1e-3) * rim * 60.0;
  vec3 L = normalize(SUN);
  float dy = H / float(${steps});
  // (a per-pixel jitter on the start: no banding between the steps)
  float jit = mix(0.5, fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453), ${dither}.0);
  float T = 1.0;
  vec3 col = vec3(0.0);
  for (int i = 0; i < ${steps}; i++) {
    float y = H - (float(i) + jit) * dy;
    vec3 p = vec3(sxz.x, y, sxz.y);
    float d = density(p, c, rim);
    if (d < 0.003) continue;
    // toward the sun: how much fog lies between this and the light
    float sh = 0.0;
    for (int s = 1; s <= ${lsteps}; s++) sh += density(p + L * (float(s) * 95.0), c, rim);
    float lit = exp(-sh * 1.05);
    float hk = y / H;
    // (2026-11-29: the sky's own fog colour, not a fixed grey — shadowed and lower a darker step of it, the tops lit;
    //  2026-12-02, the user: "use white and light" — the shadows lifted, the whole of it toward white)
    vec3 base = mix(uFog * 0.8, uFog * 0.95, hk) * 0.75 + 0.22;                       // shadowed, lower (a soft step: fog, not cotton)
    vec3 sun = uLit;                                                                   // the tops in the light
    vec3 cc = base * 0.85 + sun * lit * (0.24 + 0.42 * hk);
    cc += vec3(1.0, 0.66, 0.34) * rim * lit * 0.3;                                     // the opening's edge, lit warm
    float a = 1.0 - exp(-d * dy * 0.11);
    col += T * a * cc;
    T *= 1.0 - a;
    if (T < 0.015) break;
  }
  // (the bank's floor: a shadowed haze where a column thins — nothing of the chart through the middle of it)
  // (fully opaque where the cover is whole: the chart's roads showed through at 92 % — and a place could)
  float floorA = smoothstep(0.35, 0.92, c);
  col += T * floorA * (uFog * 0.7 + 0.25);
  T *= 1.0 - floorA;
  o = vec4(col, 1.0 - T);
}`
