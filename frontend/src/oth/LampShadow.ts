/**
 * REAL HEADLIGHTS (2026-12-20 — the user: "what if we make real light … like in Over the Hill … real light with
 * shadows only if the system has the power … get sys details at the beginning of the game … if a device can handle
 * that and still give 150+ fps then only show it, else the old one").
 *
 * The light itself is in the shared shader (Atmosphere.ts `realBeam`, `lampShadow`): two soft cones falling off with
 * distance, lighting what faces them, and shadowed by a depth image drawn each frame from between the lamps
 * (renderer.lampView: the world layer in the 'othlamp' pass — material.ts `lampPass`: depth only, no grass, nothing
 * see-through). Here: that camera put at the lamps each frame, and THE DECISION, once a machine:
 *  - the device's details read at the start (its GPU, a phone or not, its threads and memory, the screen, the backend,
 *    the quality): a phone or tablet, ≤ 4 GB, < 4 threads or a weak / software renderer keeps the painted beams, no
 *    test run;
 *  - otherwise a short test — NOT IN THE LOAD (2026-12-20: in it, the shadow pass's shaders compiled cold were 13 s of a
 *    first visit — the user: "the initial loader takes too much time"): the game starts with the painted beams, and
 *    once it's shown (`background`) the pass is warmed unseen (drawn, never lit), then the frame drawn with the real
 *    lights and shadows into an image off the screen, back to back, GPU-drained (two runs of different lengths, the
 *    slope — the queue's constant late answer cancels, as pace.mjs); real only if it stays under 1000 / 150 ms with
 *    room left for the game's own work (LIMIT_MS) — on from then;
 *  - the answer kept for this GPU, backend, screen and quality (localStorage `KEY`): measured once, not every load.
 * `?reallamps=1` / `0` (a developer's) forces it, `?reallamps=test` measures again.
 */
import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { urlParams } from '../devtools'
import { gpuName, isMobileDevice, weakRenderer } from '../rendering/quality/DeviceProfile'

const KEY = 'overhill.reallamps.v1'
/** the depth image: 2:1 like the cone, square texels (the road met at a few degrees needs them fine) */
const W = Number(urlParams().get('lampres')) || 2048, H = W / 2   // (?lampres= its width: the A/B)
/** the camera: its vertical half-angle's tangent, near / far (m), how far ahead of the lamps it starts, its tilt down
 *  (the cones' aim, as the painted beam's: 0.07) */
const HALF_V = 0.32, NEAR = 0.3, FAR = 70, AHEAD = 0.35, TILT = 0.17
/** 150 fps is 6.67 ms a frame: the drawing with the real lights must leave ~1.2 ms for the game's own work */
const LIMIT_MS = 5.5
/** standing still: a new view every this many frames */
const STILL_EVERY = 12

export interface LampSys { gpu: string; backend: string; mobile: boolean; threads: number; memoryGB: number | null; screen: string; quality: string }
export interface LampVerdict { real: boolean; why: string; /** the test still to run — background() */ due?: boolean; withMs?: number; withoutMs?: number; at?: number; /** how long the start's test took */ testMs?: number }

const _f = new GFX.Vector3(), _x = new GFX.Vector3(), _y = new GFX.Vector3(), _z = new GFX.Vector3(), _m = new GFX.Matrix4()

export class LampShadow {
  /** the real lights on this machine (decided at the start) */
  real = false
  verdict: LampVerdict | null = null
  sys: LampSys | null = null
  /** two depth images in turn: the lamp camera draws one while the light reads the other — last frame's, with last
   *  frame's view-projection (exact for all that stands still); one image both drawn into and read is a feedback loop:
   *  WebGL drops every draw */
  private rts: GFX.WebGLRenderTarget[] = []
  /** the image the light reads (the newest finished one); the other is drawn into */
  private flip = 0
  /** one being drawn this frame: it's the newest from the next */
  private pending = false
  /** the pose the newest image was drawn from, and frames since */
  private readonly drewPos = new GFX.Vector3(1e9, 0, 0)
  private readonly drewQuat = new GFX.Quaternion()
  private since = 0
  /** STANDING STILL (optimizing, 2026-12-20): the image not drawn again while the lamps haven't moved — every
   *  STILL_EVERY frames still, for what moves in the beam (another car, a door); `?lampstill=0` every frame */
  stillSkip = urlParams().get('lampstill') !== '0'
  private readonly vps = [new Float32Array(16), new Float32Array(16)]
  /** the image last drawn holds a view (not the first frame on) */
  private drawn = false
  private readonly pos = new GFX.Vector3()
  private readonly quat = new GFX.Quaternion()
  /** (a developer's) the real light without its shadow map */
  noShadow = false
  /** (the test) the lamps drawn real whatever the hour */
  private force = false
  /** (the test's warming) the pass drawn, never lit — its shaders compiled while the game plays */
  private warmPass = false
  /** the key the test's answer is kept by (decide) */
  private key = ''

  constructor(private readonly renderer: GFX.WebGLRenderer, private readonly atmos: Atmosphere) {}

  private target(i: number): GFX.WebGLRenderTarget {
    while (this.rts.length < 2) this.rts.push(new GFX.WebGLRenderTarget(W, H, { type: GFX.HalfFloatType, depthBuffer: true, minFilter: GFX.NearestFilter, magFilter: GFX.NearestFilter }))
    return this.rts[i]
  }

  /** Each frame, after the car's lights (Vehicle.lights wrote the lamps' places and whether they're on). */
  update(): void {
    const u = this.atmos.uniforms, L = u.uHeadL.value as GFX.Vector4
    // (the start's test: on whatever the hour — the lamps lit for it)
    if (this.force) L.w = 1
    const lit = (this.real || this.force) && L.w > 0.5 && L.w < 1.5
    const on = lit || this.warmPass
    u.uHeadReal.value = lit ? 1 : 0
    if (this.pending) { this.flip = 1 - this.flip; this.pending = false; this.drawn = true }
    if (!on) { this.renderer.lampView(null); (u.uLampNF.value as GFX.Vector4).x = 0; this.drawn = false; this.drewPos.x = 1e9; return }
    const R = u.uHeadR.value as GFX.Vector3, dir = u.uHeadDir.value as GFX.Vector3, up = u.uHeadUp.value as GFX.Vector3
    // (between the lamps; one broken — its place far under the ground —: at the other)
    if (L.y < -5000) this.pos.copy(R)
    else if (R.y < -5000) this.pos.set(L.x, L.y, L.z)
    else this.pos.set((L.x + R.x) / 2, (L.y + R.y) / 2, (L.z + R.z) / 2)
    this.pos.addScaledVector(dir, AHEAD)
    // the camera looks down its −z: along the cones' aim, a little down
    _f.copy(dir).addScaledVector(up, -TILT).normalize()
    _z.copy(_f).negate()
    _x.crossVectors(up, _z).normalize()
    _y.crossVectors(_z, _x)
    this.quat.setFromRotationMatrix(_m.makeBasis(_x, _y, _z))
    // (a new view drawn into the other image — moved, or STILL_EVERY frames standing; the light reads the newest
    //  finished one, with the view-projection it was drawn with)
    const still = this.stillSkip && this.drawn && this.pos.distanceToSquared(this.drewPos) < 4e-4 && Math.abs(this.quat.dot(this.drewQuat)) > 0.999998 && ++this.since < STILL_EVERY
    if (still) this.renderer.lampView(null)
    else {
      const into = 1 - this.flip
      this.renderer.lampView({ target: this.target(into), pos: this.pos, quat: this.quat, fovY: (2 * Math.atan(HALF_V) * 180) / Math.PI, aspect: W / H, near: NEAR, far: FAR }, this.vps[into])
      this.drewPos.copy(this.pos); this.drewQuat.copy(this.quat); this.since = 0
      this.pending = true
    }
    const last = this.flip
    ;(u.uLampVP.value as GFX.Matrix4).elements.set(this.vps[last])
    ;(u.uLampNF.value as GFX.Vector4).set(this.noShadow || !this.drawn ? 0 : NEAR, FAR, 1 / W, 1 / H)
    u.uLampDepth.value = this.target(last).texture
  }

  /** (a developer's, WebGL2) what the last depth image holds: how many texels have something, the nearest and farthest */
  peek(): { filled: number; of: number; min: number; max: number } | null {
    const rt = this.rts[this.flip], gl = (GFX.gfx().device as unknown as { gl?: WebGL2RenderingContext }).gl
    const fb = (rt?.pc as unknown as { impl?: { _glFrameBuffer?: WebGLFramebuffer } })?.impl?._glFrameBuffer
    if (!rt || !gl || !fb) return null
    const prev = gl.getParameter(gl.FRAMEBUFFER_BINDING)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    const px = new Float32Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, px)
    gl.bindFramebuffer(gl.FRAMEBUFFER, prev)
    let filled = 0, min = 1, max = 0
    for (let i = 0; i < W * H; i++) { const d = px[i * 4]; if (d > 0) { filled++; min = Math.min(min, d); max = Math.max(max, d) } }
    return { filled, of: W * H, min, max }
  }

  /** (a developer's, WebGL2) a world point as the light's shader sees it: its uv in the last image, its distance, the
   *  distance stored there */
  probe(x: number, y: number, z: number): { uv: number[]; d: number; stored: number } | null {
    const rt = this.rts[this.flip], gl = (GFX.gfx().device as unknown as { gl?: WebGL2RenderingContext }).gl
    const fb = (rt?.pc as unknown as { impl?: { _glFrameBuffer?: WebGLFramebuffer } })?.impl?._glFrameBuffer
    if (!rt || !gl || !fb) return null
    const m = this.vps[this.flip]
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15]
    const u = (cx / cw) * 0.5 + 0.5, v = (cy / cw) * 0.5 + 0.5
    const prev = gl.getParameter(gl.FRAMEBUFFER_BINDING)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    const px = new Float32Array(4)
    gl.readPixels(Math.floor(u * W), Math.floor(v * H), 1, 1, gl.RGBA, gl.FLOAT, px)
    gl.bindFramebuffer(gl.FRAMEBUFFER, prev)
    const D = px[0], nd = 2 * D - 1
    return { uv: [u, v], d: cw, stored: D > 0 ? (2 * FAR * NEAR) / (nd * (FAR - NEAR) + FAR + NEAR) : -1 }
  }

  /** The device's details (the start). */
  readSys(quality: string): LampSys {
    const nav = navigator as Navigator & { deviceMemory?: number }
    const c = this.renderer.domElement
    return (this.sys = {
      gpu: gpuName() || 'unknown', backend: this.renderer.backend, mobile: isMobileDevice(), threads: nav.hardwareConcurrency ?? 0,
      memoryGB: nav.deviceMemory ?? null, screen: `${c.width}×${c.height}`, quality,
    })
  }

  /** THE DECISION at the load — only what's known at once (the device, a kept answer); else painted for now and the
   *  test due (`background`, once the game is shown). */
  decide(quality: string): LampVerdict {
    const sys = this.readSys(quality)
    const q = urlParams().get('reallamps')
    const done = (v: LampVerdict): LampVerdict => {
      this.verdict = v; this.real = v.real
      console.info(`[lamps] ${v.real ? 'REAL headlights with shadows' : 'painted headlights'} — ${v.why}`, sys)
      return v
    }
    if (q === '1') return done({ real: true, why: '?reallamps=1' })
    if (q === '0') return done({ real: false, why: '?reallamps=0' })
    if (sys.mobile) return done({ real: false, why: 'a phone or tablet' })
    if (sys.memoryGB !== null && sys.memoryGB <= 4) return done({ real: false, why: `${sys.memoryGB} GB of memory` })
    if (sys.threads > 0 && sys.threads < 4) return done({ real: false, why: `${sys.threads} CPU threads` })
    if (weakRenderer(sys.gpu)) return done({ real: false, why: `a weak GPU (${sys.gpu})` })
    const key = `${sys.gpu}|${sys.backend}|${sys.screen}|${quality}`
    if (q !== 'test') {
      try {
        const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (LampVerdict & { key: string }) | null
        if (kept && kept.key === key) return done({ ...kept, why: `${kept.why} (measured before)` })
      } catch { /* none kept */ }
    }
    // (FOUR THREADS — 2026-12-22: a small laptop, a Chromebook; none of them holds 150 fps with the lamps' own pass, and
    //  asking cost it ~100 ms frames six seconds into its first game. An answer kept from before stands)
    if (sys.threads === 4 && q !== 'test') return done({ real: false, why: '4 CPU threads' })
    this.key = key
    return done({ real: false, due: true, why: 'not measured yet — painted till the test has run, once the game is shown' })
  }

  /** THE TEST, IN PLAY (main.ts, once the game is shown — when `ready()`): the pass warmed unseen, then measured into an
   *  image off the screen (`frame` draws one whole frame with the main camera into the renderer's current target). */
  async background(frame: () => void, ready: () => boolean, cpu?: () => number): Promise<void> {
    if (!this.verdict?.due) return
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    // (0) A MACHINE THAT CAN'T PASS ISN'T TESTED (2026-12-22): the game's own work a frame, the lamps off, over the limit
    //     already — the test only adds to it. It was the longest stutter of a slow machine's first ten seconds (a shader
    //     compiled, then 3–5 frames of 100–150 ms) for an answer known without it. The least of 2 s of play.
    if (cpu) {
      let least = Infinity
      for (let k = 0; k < 10 || !ready(); k++) { await wait(200); if (ready()) least = Math.min(least, cpu()); else k = 0 }
      if (least > LIMIT_MS - 1) {   // (1 ms: the lamps' own pass, issued)
        this.settle({ real: false, why: `the game's own work ${least.toFixed(1)} ms a frame — no room for them in ${LIMIT_MS} ms` })
        return
      }
    }
    const raf = () => new Promise((r) => requestAnimationFrame(() => r(null)))
    const t0 = performance.now()
    // (1) THE PASS'S SHADERS: drawn each frame for a while, never lit — compiled off the thread, a draw whose program is
    //     still linking skipped (gfx/scene.ts); done once nothing has been compiling for a second, 25 s at most
    this.warmPass = true
    let quiet = 0
    try {
      for (let k = 0; performance.now() - t0 < 25000; k++) {
        await raf()
        // (main.ts's update() draws the pass each frame while warmPass is on — from where the lamps are, lit or not)
        quiet = GFX.warm.inflight === 0 && GFX.warm.count === 0 ? quiet + 1 : 0
        if (k > 30 && quiet > 60) break
      }
    } finally { this.warmPass = false; this.update() }
    // (2) THE TIMING when the game is in plain play (not paused, the garage, the film), the tab shown
    while (!ready() || document.visibilityState !== 'visible') await wait(500)
    let v: LampVerdict
    const t1 = performance.now()
    try { v = await this.measure(frame) } catch (e) { v = { real: false, why: `the test failed (${String(e)})` } }
    v.testMs = Math.round(performance.now() - t1)
    try { localStorage.setItem(KEY, JSON.stringify({ ...v, key: this.key, at: Date.now() })) } catch { /* private mode */ }
    this.verdict = v
    this.real = v.real
    this.update()
    console.info(`[lamps] measured in play: ${v.real ? 'REAL headlights with shadows' : 'painted headlights'} — ${v.why} (warmed ${Math.round(t1 - t0)} ms, measured ${v.testMs} ms)`, this.sys)
  }

  /** The answer without the whole test: painted, kept. */
  private settle(v: LampVerdict): void {
    try { localStorage.setItem(KEY, JSON.stringify({ ...v, key: this.key, at: Date.now() })) } catch { /* private mode */ }
    this.verdict = v
    console.info(`[lamps] painted headlights — ${v.why}`, this.sys)
  }

  /** The frame's time with the real lights: drawn back to back, GPU-drained, the slope of two runs. */
  private async measure(frame: () => void): Promise<LampVerdict> {
    const u = this.atmos.uniforms, L = u.uHeadL.value as GFX.Vector4, r = this.renderer
    const wasW = L.w
    const set = (on: boolean) => { L.w = on ? 1 : wasW; this.force = on; this.update() }
    r.lampInBakes = true
    // (timed as driving: a new view every frame)
    const skip = this.stillSkip
    this.stillSkip = false
    // (DRAWN OFF THE SCREEN — in play: an image the size of the canvas, nothing of the test ever seen)
    const c = r.domElement, off = new GFX.WebGLRenderTarget(c.width, c.height, { depthBuffer: true })
    const offFrame = () => { const was = r.getRenderTarget(); r.setRenderTarget(off); try { frame() } finally { r.setRenderTarget(was) } }
    try {
      // (the pass warmed already — background(): a couple of frames to be sure)
      for (let k = 0; k < 3; k++) { set(true); offFrame(); await new Promise((res) => setTimeout(res, 16)) }
      const run = async (on: boolean, n: number) => {
        await r.gpuDone()
        const t = performance.now()
        set(on)
        for (let i = 0; i < n; i++) offFrame()
        await r.gpuDone()
        set(false)
        return performance.now() - t
      }
      // (only WITH them — what the player would get; the slope of a short and a long run cancels the queue's late answer.
      //  WebGL2's drain is a read-back, at once: the best of three there; WebGPU's answers ~0.6 s late each time: one)
      let withMs = Infinity
      if (r.backend === 'webgpu') {
        // (WEBGPU: the queue's answer comes late by a varying amount — no slope there. The GPU's own timestamps for a
        //  second of play (PlayCanvas's profiler, on only for it), and the CPU's side timed as frames issued back to
        //  back; the frame is the longer of the two, the CPU's with ~0.8 ms for the game's own work)
        const pr = (GFX.gfx().device as unknown as { gpuProfiler?: { enabled: boolean; frameTime?: number }; supportsTimestampQuery?: boolean })
        const prof = pr.supportsTimestampQuery ? pr.gpuProfiler : undefined
        if (!prof) return { real: false, why: 'WebGPU without GPU timestamps: not measured' }
        const raf = () => new Promise((res) => requestAnimationFrame(() => res(null)))
        // (IN PLAY each frame carries one more drawn off the screen — first without the lamps, then with: the GPU's own
        //  time of a frame twice over (F0 ≈ 2 × the plain frame) and with the real lights (F1 ≈ the plain one + it), so
        //  with ≈ F1 − F0 / 2. The timings come back late: 1.2 s of samples each from the first, 4 s at most)
        const sample = async (on: boolean) => {
          prof.enabled = true
          const g: number[] = [], t0g = performance.now()
          let first = 0
          while (performance.now() - t0g < 4000 && (!first || performance.now() - first < 1200)) { await raf(); set(on); offFrame(); set(false); const ft = prof.frameTime ?? 0; if (ft > 0 && first) g.push(ft); if (ft > 0) first ||= performance.now() }
          prof.enabled = false
          g.sort((a, b) => a - b)
          return g.length >= 8 ? g[g.length >> 1] : Infinity
        }
        const f0 = await sample(false), f1 = await sample(true)
        const t = performance.now()
        set(true)
        for (let i = 0; i < 8; i++) offFrame()
        set(false)
        const cpu = (performance.now() - t) / 8 + 0.8
        await r.gpuDone()
        withMs = Math.max(f1 - f0 / 2, cpu)
      } else {
        // (WebGL2: the drain a read-back, at once — the slope of a short and a long run, the best of three; a frame of play
        //  between runs: each run ~60–100 ms held, not one long freeze)
        //  (in play the game's own frames share the GPU: each pair back to back, a frame of play between pairs; the MEDIAN of
        //  the pairs' slopes, a pair out of order (≤ 0) not counted — up to 11 pairs for 7 good ones)
        //  (1 and 4 frames since 2026-12-22, seven pairs: 4 and 16 held three frames of play ~125 ms each on a machine near
        //   the limit; one far over it is known by one frame)
        const N1 = 1, N2 = 4, sl: number[] = []
        const one = Math.min(await run(true, 1), await run(true, 1))
        if (one > LIMIT_MS * 4) return { real: false, withMs: +one.toFixed(2), why: `${one.toFixed(1)} ms for one frame` }
        for (let i = 0; i < 11 && sl.length < 7; i++) {
          await new Promise((res) => requestAnimationFrame(() => res(null)))
          const b1 = await run(true, N1), b2 = await run(true, N2), k = (b2 - b1) / (N2 - N1)
          if (k > 0) sl.push(k)
        }
        sl.sort((x, y) => x - y)
        if (!sl.length) return { real: false, why: 'the test gave no steady answer' }
        withMs = sl[sl.length >> 1]
      }
      const fps = 1000 / withMs
      const real = withMs > 0 && withMs <= LIMIT_MS
      return { real, withMs: +withMs.toFixed(2), why: `${withMs.toFixed(2)} ms a frame (~${Math.round(fps)} fps) — ${real ? 'within' : 'over'} ${LIMIT_MS} ms` }
    } finally {
      set(false)
      off.dispose()
      this.stillSkip = skip
      r.lampInBakes = false
      this.update()
    }
  }
}
