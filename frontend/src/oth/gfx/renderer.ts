import * as pc from 'playcanvas'
import { gfx, initGfx } from './core'
import { depth, reverseProjection } from './depth'
import { CustomToneMapping, NoToneMapping, outputState, pushGlobals } from './material'
import { Color, Quaternion, Vector3, Vector4 } from './math'
import { type Camera, type Object3D, OrthographicCamera, PerspectiveCamera, type Scene, installAsyncWarm, warm } from './scene'
import { UnsignedIntType, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RGBAFormat, TargetTexture, UnsignedByteType } from './texture'

/**
 * THE RENDERER (docs/MIGRATION.md): three's WebGLRenderer kept as far as the game uses it — pixel ratio, size, clear
 * colour, auto-clear, render targets with viewport / scissor, tone mapping on / off and its exposure, the frame's
 * counts — driving PlayCanvas: per render, the scene synced (gfx/scene.ts), the globals written to the scope, ONE
 * camera entity set from our camera (pose, projection, target, rect, clear) and `app.renderComposition` run with only it.
 */
export class RenderTarget {
  readonly isWebGLRenderTarget = true
  readonly textures: TargetTexture[]
  readonly viewport: Vector4
  readonly scissor: Vector4
  scissorTest = false
  /** the PlayCanvas target */
  pc: pc.RenderTarget
  constructor(public width: number, public height: number, o: { count?: number; type?: number; format?: number; depthBuffer?: boolean; generateMipmaps?: boolean; minFilter?: number; magFilter?: number; samples?: number; repeat?: boolean } = {}) {
    const n = o.count ?? 1, d = gfx().device
    const fmt = o.type === HalfFloatType ? pc.PIXELFORMAT_RGBA16F : o.type === FloatType ? pc.PIXELFORMAT_RGBA32F : o.type === UnsignedIntType ? pc.PIXELFORMAT_RGBA32U : pc.PIXELFORMAT_RGBA8
    const mips = !!o.generateMipmaps && (o.minFilter ?? LinearFilter) === LinearMipmapLinearFilter
    const filt = (f: number | undefined) => (f === NearestFilter ? pc.FILTER_NEAREST : f === LinearMipmapLinearFilter ? (mips ? pc.FILTER_LINEAR_MIPMAP_LINEAR : pc.FILTER_LINEAR) : pc.FILTER_LINEAR)
    const bufs: pc.Texture[] = []
    for (let i = 0; i < n; i++) bufs.push(new pc.Texture(d, { name: 'oth-rt', width, height, format: fmt, mipmaps: mips, minFilter: filt(o.minFilter), magFilter: filt(o.magFilter), addressU: o.repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE, addressV: o.repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE }))
    // (a DEPTH TEXTURE, not just "depth": PlayCanvas stores a target's depth after a pass only when it is a texture —
    //  otherwise it's discarded at the pass's end, and a later render into the target without clearing (three's
    //  autoClear = false: the impostor bake's tiles) loads garbage depth: on WebGPU every fragment failed the test)
    const depth = (o.depthBuffer ?? true) && (o.samples ?? 1) <= 1
    this.depthTex = depth ? new pc.Texture(d, { name: 'oth-rt-depth', width, height, format: pc.PIXELFORMAT_DEPTH, mipmaps: false, minFilter: pc.FILTER_NEAREST, magFilter: pc.FILTER_NEAREST }) : null
    // (ORIGIN BOTTOM: the target's rows laid out as on WebGL2 on both backends — three's / GL's convention, which our
    //  viewports, the impostor atlas's tiles and every shader sampling a target assume; on WebGPU PlayCanvas flips the
    //  projection into it. Its default, NATIVE, left WebGPU's targets upside down: every impostor stood on its head)
    this.pc = new pc.RenderTarget({ colorBuffers: bufs, ...(this.depthTex ? { depthBuffer: this.depthTex } : { depth: o.depthBuffer ?? true }), samples: o.samples ?? 1, origin: pc.RENDERTARGET_ORIGIN_BOTTOM })
    this.textures = bufs.map((b) => new TargetTexture(b))
    this.viewport = new Vector4(0, 0, width, height)
    this.scissor = new Vector4(0, 0, width, height)
    void RGBAFormat; void UnsignedByteType
  }
  private readonly depthTex: pc.Texture | null
  get texture(): TargetTexture { return this.textures[0] }
  dispose(): void { this.pc.destroy(); for (const t of this.textures) t.pcTexture().destroy(); this.depthTex?.destroy() }
}
export { RenderTarget as WebGLRenderTarget }

export class Renderer {
  readonly domElement: HTMLCanvasElement
  toneMapping = CustomToneMapping
  toneMappingExposure = 1
  autoClear = true
  private pr = 1
  private w = 1
  private h = 1
  private readonly clearColor = new Color(0, 0, 0)
  private clearAlpha = 1
  private target: RenderTarget | null = null
  private readonly cams = new Map<Camera, pc.Entity>()
  private active: pc.Entity | null = null
  readonly info = {
    autoReset: true,
    render: { calls: 0, triangles: 0, frame: 0 },
    memory: { geometries: 0, textures: 0 },
    programs: [] as unknown[],
    reset: () => { this.info.render.calls = 0; this.info.render.triangles = 0 },
  }

  private constructor(canvas: HTMLCanvasElement) { this.domElement = canvas }

  /** The device up (WebGL2, or WebGPU with ?api=webgpu), the renderer on it. */
  static async create(canvas: HTMLCanvasElement, o: { antialias: boolean; samples?: number; api?: 'webgl2' | 'webgpu'; powerPreference?: 'high-performance' | 'low-power' }): Promise<Renderer> {
    await initGfx(canvas, o)
    return new Renderer(canvas)
  }

  get backend(): string { return gfx().device.deviceType }
  /** the GPU memory PlayCanvas counts (bytes): textures, vertex and index buffers (the harness — garagemem.mjs) */
  get vram(): { tex: number; vb: number; ib: number; total: number } {
    const v = (gfx().device as unknown as { _vram?: { tex: number; vb: number; ib: number; total?: number } })._vram ?? { tex: 0, vb: 0, ib: 0 }
    return { tex: v.tex, vb: v.vb, ib: v.ib, total: v.tex + v.vb + v.ib }
  }
  /** every texture the device holds, biggest first: [name, size, MB] (the harness — the RAM on a 4 GB Chromebook) */
  texList(): [string, string, number][] {
    const ts = (gfx().device as unknown as { textures: Iterable<{ name: string; width: number; height: number; depth?: number; arrayLength?: number; _gpuSize?: number }> }).textures
    return [...ts].map((t) => [t.name || '?', `${t.width}x${t.height}${(t.depth ?? 1) > 1 ? 'x' + t.depth : ''}${(t.arrayLength ?? 1) > 1 ? '[' + t.arrayLength + ']' : ''}`, Math.round((t._gpuSize ?? 0) / 1e5) / 10] as [string, string, number]).sort((a, b) => b[2] - a[2])
  }
  /** the canvas's MSAA samples (1: none) */
  get samples(): number { return (gfx().device as unknown as { samples: number }).samples }
  getContext(): WebGL2RenderingContext | null { return (gfx().device as unknown as { gl?: WebGL2RenderingContext }).gl ?? null }
  setPixelRatio(r: number): void { this.pr = r; this.resize() }
  getPixelRatio(): number { return this.pr }
  setSize(w: number, h: number): void { this.w = w; this.h = h; this.resize() }
  private resize(): void {
    const W = Math.max(1, Math.round(this.w * this.pr)), H = Math.max(1, Math.round(this.h * this.pr))
    this.domElement.style.width = `${this.w}px`
    this.domElement.style.height = `${this.h}px`
    gfx().device.resizeCanvas(W, H)
  }
  setClearColor(c: Color | number, a = 1): void { if (typeof c === 'number') this.clearColor.set(c); else this.clearColor.copy(c); this.clearAlpha = a }
  getClearColor(t: Color): Color { return t.copy(this.clearColor) }
  getClearAlpha(): number { return this.clearAlpha }
  setRenderTarget(rt: RenderTarget | null): void { this.target = rt }
  getRenderTarget(): RenderTarget | null { return this.target }
  /** (PlayCanvas compiles a shader the first time it's drawn) */
  /** A world's shaders and pipelines made before it's drawn (World.build: the crossing's world, built while another
   *  plays): its group joins the scene HIDDEN, so the warm-up (scene.ts) takes its materials 2 a frame, and leaves when
   *  nothing waits (≤ 15 s). Before the frame loop runs (the first world) there's nothing to wait on: the warm-up takes
   *  it in play. */
  async compileAsync(group: Object3D, _camera: Camera, scene: Scene): Promise<void> {
    if (!this.running || group.parent) return
    const was = group.visible
    group.visible = false
    scene.add(group)
    const t0 = performance.now()
    await new Promise<void>((res) => {
      let n = 0
      const tick = () => { n++; if ((n > 3 && warm.pending === 0 && warm.hidden === 0 && warm.count === 0) || performance.now() - t0 > 15000) res(); else requestAnimationFrame(tick) }
      requestAnimationFrame(tick)
    })
    scene.remove(group)
    group.visible = was
  }
  private running = false
  initTexture(t: { pcTexture(): unknown }): void { t.pcTexture() }

  private entity(cam: Camera): pc.Entity {
    let e = this.cams.get(cam)
    if (!e) {
      e = new pc.Entity(`oth-cam-${cam.id}`)
      e.addComponent('camera', { clearColorBuffer: true, clearDepthBuffer: true, clearStencilBuffer: true, frustumCulling: true, aspectRatioMode: pc.ASPECT_MANUAL })
      if (depth.reversed) reverseProjection(e.camera!)
      gfx().app.root.addChild(e)
      e.enabled = false
      this.cams.set(cam, e)
    }
    return e
  }

  /** THE FRAME (PlayCanvas's own loop draws it: main.ts runs the game in the app's 'update'): the scene synced, the
   *  globals written, this camera made the one PlayCanvas renders with. */
  prepare(scene: Scene, camera: Camera): void {
    this.setup(scene, camera)
    if (this.offscreen && !this.target) this.active!.camera!.renderTarget = this.benchTarget()
    // (FSR — oth/Fsr.ts: the world drawn into its smaller target, tone-mapped and sRGB as the canvas would get it; Fsr.end
    //  upscales it to the canvas)
    else if (this.mainTarget && !this.target) this.active!.camera!.renderTarget = this.mainTarget.pc
    this.main = this.active
    this.warmCamera()
    this.info.render.calls = scene.info.calls
    this.info.render.triangles = scene.info.triangles
    this.info.render.frame++
  }
  private main: pc.Entity | null = null
  /** THE WARM CAMERA (scene.ts "the warm-up"): this frame's throwaway mesh instances drawn into the main camera's own
   *  target through a 1-pixel viewport, just before it (it clears — the canvas's depth is never loaded — and the main
   *  camera clears again over it). Off when there's nothing to warm. */
  private warmCam: pc.Entity | null = null
  private warmCamera(): void {
    const on = warm.count > 0 && !!this.main
    if (!on) { if (this.warmCam) this.warmCam.enabled = false; return }
    if (!this.warmCam) {
      installAsyncWarm()
      const e = this.warmCam = new pc.Entity('oth-warm-cam')
      e.addComponent('camera', { clearColorBuffer: true, clearDepthBuffer: true, clearStencilBuffer: true, frustumCulling: false, priority: -10, layers: [warm.layer.id], rect: new pc.Vec4(0, 0, 0.0005, 0.0005), scissorRect: new pc.Vec4(0, 0, 0.0005, 0.0005) })
      if (depth.reversed) reverseProjection(e.camera!)
      gfx().app.root.addChild(e)
    }
    const c = this.warmCam.camera!, m = this.main!.camera!
    c.renderTarget = m.renderTarget
    c.nearClip = m.nearClip; c.farClip = m.farClip; c.fov = m.fov; c.aspectRatio = m.aspectRatio
    this.warmCam.setPosition(this.main!.getPosition()); this.warmCam.setRotation(this.main!.getRotation())
    this.warmCam.enabled = true
  }
  /** THE HEADLAMPS' SHADOW CAMERA (2026-12-20, LampShadow.ts): the world layer drawn from the car's lamps into
   *  `o.target` before the main camera, in the shader pass 'othlamp' (material.ts lampPass: depth only, the grass and
   *  what's see-through left out); null: off. `vp` gets the view-projection it drew with (the light's shaders read the
   *  target through it). */
  lampView(o: { target: RenderTarget; pos: Vector3; quat: Quaternion; fovY: number; aspect: number; near: number; far: number } | null, vp?: Float32Array): void {
    if (!o) { if (this.lampCam) this.lampCam.enabled = false; return }
    if (!this.lampCam) {
      const e = this.lampCam = new pc.Entity('oth-lamp-cam')
      e.addComponent('camera', { clearColorBuffer: true, clearDepthBuffer: true, clearStencilBuffer: false, frustumCulling: true, priority: -5, layers: [gfx().world.id], clearColor: new pc.Color(0, 0, 0, 0), aspectRatioMode: pc.ASPECT_MANUAL })
      e.camera!.setShaderPass('othlamp')
      this.lampCull(e.camera!.camera)
      if (depth.reversed) reverseProjection(e.camera!)
      gfx().app.root.addChild(e)
    }
    const e = this.lampCam, c = e.camera!
    c.renderTarget = o.target.pc
    c.fov = o.fovY; c.aspectRatio = o.aspect; c.nearClip = o.near; c.farClip = o.far
    e.setPosition(o.pos.x, o.pos.y, o.pos.z)
    e.setRotation(_lq.set(o.quat.x, o.quat.y, o.quat.z, o.quat.w))
    e.enabled = true
    // (the view made here from the pose just set — PlayCanvas's own is brought up to date only as it draws)
    if (vp) { _lv.setTRS(_lp.set(o.pos.x, o.pos.y, o.pos.z), _lq, _l1).invert(); _lm.mul2(c.projectionMatrix, _lv); vp.set(_lm.data) }
  }
  private lampCam: pc.Entity | null = null
  /** (optimizing) THE LAMP CAMERA'S OWN CULLING: what casts no shadow (material.ts `othNoCast` — the grass, the sky,
   *  the water, what's see-through) not drawn there at all — no draw call, no vertices —, the rest by its frustum as
   *  before. Every other camera culls as PlayCanvas does. */
  private lampCull(cam: pc.Camera): void {
    type DC = pc.MeshInstance & { _isVisible(c: pc.Camera): boolean; transparent: boolean }
    const cu = (gfx().app.renderer as unknown as { culler: { cullMeshInstances(c: pc.Camera, d: DC[], o: { opaque: DC[]; transparent: DC[] }): void } }).culler
    const orig = cu.cullMeshInstances.bind(cu)
    cu.cullMeshInstances = (camera, drawCalls, culled) => {
      if (camera !== cam) { orig(camera, drawCalls, culled); return }
      const opaque = culled.opaque
      opaque.length = 0
      culled.transparent.length = 0
      for (let i = 0; i < drawCalls.length; i++) {
        const d = drawCalls[i]
        if (!d.visible || d.transparent || (d.material as unknown as { othNoCast?: boolean }).othNoCast) continue
        if (d.cull && !d._isVisible(camera)) continue
        d.visibleThisFrame = true
        opaque.push(d)
      }
    }
  }
  /** the lamp camera draws in `render` too (LampShadow's bench) — otherwise a bake's draw leaves it out */
  lampInBakes = false
  /** (FSR) the target the frame's world is drawn into instead of the canvas; null: the canvas. */
  mainTarget: RenderTarget | null = null
  /** Run `f` after PlayCanvas has drawn each frame (FSR's upscale to the canvas). */
  onPostRender(f: () => void): void { gfx().app.on('postrender', f) }
  /** (the harness's yardstick, ?bench=offscreen: the frame drawn into a target of the canvas's size and samples that
   *  is never shown — the GPU's own time for the work, without the browser's wait on the compositor round the
   *  canvas; scripts/harness/gpuprof.mjs) */
  offscreen = false
  private bench: pc.RenderTarget | null = null
  private benchTarget(): pc.RenderTarget {
    const d = gfx().device
    if (!this.bench || this.bench.width !== d.width || this.bench.height !== d.height) {
      this.bench?.destroyTextureBuffers()
      this.bench?.destroy()
      const tex = new pc.Texture(d, { name: 'oth-bench', width: d.width, height: d.height, format: pc.PIXELFORMAT_RGBA8, mipmaps: false })
      this.bench = new pc.RenderTarget({ colorBuffer: tex, depth: true, samples: d.samples })
    }
    return this.bench
  }

  /** Draw now (offscreen: the impostor bake) — the frame's camera held off while it does. */
  render(scene: Scene, camera: Camera): void {
    const G = gfx()
    const main = this.main
    const wc = this.warmCam?.enabled
    if (wc) this.warmCam!.enabled = false // (a bake draws only its own camera)
    const lc = this.lampCam?.enabled && !this.lampInBakes
    if (lc) this.lampCam!.enabled = false
    this.setup(scene, camera)
    if (main && main !== this.active) main.enabled = false
    G.device.frameStart()
    G.app.renderComposition(G.app.scene.layers)
    G.device.frameEnd()
    if (main && main !== this.active) { this.active!.enabled = false; main.enabled = true; this.active = main }
    if (wc) this.warmCam!.enabled = true
    if (lc) this.lampCam!.enabled = true
  }

  /** PlayCanvas's own stats panel (MiniStats: frame time, FPS, draw calls, CPU / GPU timings, VRAM) — F3 / ?stats=1. */
  showStats(on: boolean): void {
    if (on && !this.stats) {
      const o = pc.MiniStats.getDefaultOptions() as { stats: { name: string; stats: string[]; decimalPlaces?: number; unitsName?: string; watermark: number }[]; startSizeIndex: number }
      o.stats.unshift({ name: 'FPS', stats: ['frame.fps'], decimalPlaces: 0, unitsName: '', watermark: 500 })
      o.startSizeIndex = 1
      this.stats = new pc.MiniStats(gfx().app, o as never)
    }
    if (this.stats) this.stats.enabled = on
    document.body.classList.toggle('oth-stats', on)
  }
  private stats: pc.MiniStats | null = null

  private setup(scene: Scene, camera: Camera): void {
    const G = gfx()
    if (camera.parent === null) camera.updateMatrixWorld()
    camera.matrixWorld.decompose(_p, _q, _s)
    scene.sync(_p)
    // the converted shaders' output: tone-mapped and sRGB to the screen, linear into a target (three's rule)
    outputState.toneMap = this.toneMapping === NoToneMapping ? 0 : 1
    outputState.srgb = this.target ? 0 : 1
    outputState.exposure = this.toneMappingExposure
    pushGlobals()
    // the camera
    const e = this.entity(camera), c = e.camera!
    if (this.active && this.active !== e) this.active.enabled = false
    e.enabled = true
    this.active = e
    e.setPosition(_p.x, _p.y, _p.z)
    e.setRotation(_q.x, _q.y, _q.z, _q.w)
    if (camera instanceof PerspectiveCamera) {
      c.projection = pc.PROJECTION_PERSPECTIVE
      c.fov = camera.fov
      c.aspectRatio = camera.aspect
    } else if (camera instanceof OrthographicCamera) {
      c.projection = pc.PROJECTION_ORTHOGRAPHIC
      c.orthoHeight = (camera.top - camera.bottom) / 2
      c.aspectRatio = (camera.right - camera.left) / (camera.top - camera.bottom)
    }
    c.nearClip = camera.near
    c.farClip = camera.far
    // (to the screen with the stats up: PlayCanvas's UI layer too — MiniStats draws its panel there)
    const ui = !this.target && !!this.stats?.enabled
    if (c.layers.length !== (ui ? 2 : 1) || c.layers[0] !== scene.layer.id) c.layers = ui ? [scene.layer.id, pc.LAYERID_UI] : [scene.layer.id]
    const rt = this.target
    c.renderTarget = (rt ? rt.pc : null) as pc.RenderTarget
    const W = rt ? rt.width : G.device.width, H = rt ? rt.height : G.device.height
    if (rt) {
      const v = rt.viewport, s = rt.scissorTest ? rt.scissor : rt.viewport
      _r.set(v.x / W, v.y / H, v.z / W, v.w / H); c.rect = _r
      _r.set(s.x / W, s.y / H, s.z / W, s.w / H); c.scissorRect = _r
    } else {
      _r.set(0, 0, 1, 1); c.rect = _r; c.scissorRect = _r
    }
    const bg = scene.background
    _c.set(bg ? bg.r : this.clearColor.r, bg ? bg.g : this.clearColor.g, bg ? bg.b : this.clearColor.b, bg ? 1 : this.clearAlpha)
    c.clearColor = _c
    c.clearColorBuffer = this.autoClear
    c.clearDepthBuffer = this.autoClear
    // (PlayCanvas's depth always carries a stencil: cleared with the depth — never loaded, and the canvas's transient
    //  (memoryless) depth must be cleared, not loaded)
    c.clearStencilBuffer = this.autoClear
  }

  /** A FRAME ONLY TO WARM, before the loop runs (World.build — main.ts `stage`): the scene synced and the warm camera's
   *  throwaways drawn (the scene itself hidden — nothing seen), so the GPU process compiles the world's shaders while the
   *  main thread goes on building it (2026-12-20, the load: they were one after the other, ~5 s and ~3–5 s). */
  warmFrame(scene: Scene, camera: Camera): void {
    if (this.running) return
    this.prepare(scene, camera)
    const G = gfx()
    G.device.frameStart()
    G.app.renderComposition(G.app.scene.layers)
    G.device.frameEnd()
  }
  /** Start PlayCanvas's frame loop: `update(dt)` runs the game each frame, then PlayCanvas renders. */
  start(update: () => void): void {
    const app = gfx().app
    app.on('update', update)
    app.start()
    this.running = true
  }
  /** (a paused game draws nothing) */
  set drawing(on: boolean) { gfx().app.autoRender = on }

  /** The GPU's own time for the last frame (ms, PlayCanvas's GPU profiler — WebGPU timestamp queries / WebGL timer
   *  queries), and per render pass; switched on by the first call. */
  gpuTime(): { frame: number | undefined; passes: Record<string, number> } {
    const pr = gfx().device.gpuProfiler as unknown as { enabled: boolean; frameTime?: number; passTimings?: Map<string, number> } | undefined
    if (!pr) return { frame: undefined, passes: { noProfiler: 1 } }
    const d = gfx().device as unknown as { supportsTimestampQuery?: boolean }
    if (!d.supportsTimestampQuery) return { frame: undefined, passes: { noTimestampQuery: 1 } }
    pr.enabled = true
    return { frame: pr.frameTime, passes: Object.fromEntries(pr.passTimings ?? []) }
  }

  /** The graphics device LOST (the browser took the GPU away: memory pressure, a backgrounded tab, a driver reset) —
   *  `f` once, as it happens (main.ts reloads the page: scene.ts "a lost device"). */
  onDeviceLost(f: () => void): void {
    let told = false
    ;(gfx().device as unknown as { on(e: string, f: () => void): void }).on('devicelost', () => { if (!told) { told = true; f() } })
  }

  /** PLAYCANVAS'S UNIFORM POOL TRIMMED (2026-11-18, the memory): every frame's uniforms go through 100 kB staging
   *  buffers it keeps for good once made — the load's bakes left 214 of them idle (21 MB mapped in the page, as much
   *  again on the GPU). The idle ones beyond `keep` are destroyed; it makes more if a frame ever needs them. To be
   *  called at the START of a frame (main.ts): the last frame's commands are submitted, none of this one's made. */
  trimPools(keep = 16): number {
    type Buf = { destroy(d: unknown): void }
    const d = gfx().device as unknown as { wgpu?: unknown; dynamicBuffers?: { stagingBuffers?: Buf[]; gpuBuffers?: Buf[] } }, db = d.dynamicBuffers
    if (!d.wgpu || !db?.stagingBuffers || !db.gpuBuffers) return 0
    let n = 0
    for (const list of [db.stagingBuffers, db.gpuBuffers]) while (list.length > keep) { list.pop()!.destroy(d); n++ }
    return n
  }

  /** (the harness) a LOST DEVICE, as the browser would report one: PlayCanvas's own handling runs ('devicelost' fired —
   *  main.ts reloads the page). WebGPU only. */
  async loseDevice(): Promise<boolean> {
    const d = gfx().device as unknown as { wgpu?: unknown; handleDeviceLost?: (i: { reason: string }) => Promise<void> }
    if (!d.wgpu || !d.handleDeviceLost) return false
    await d.handleDeviceLost({ reason: 'unknown' })
    return true
  }

  /** Resolve when the GPU has finished all the work submitted so far (the harness's honest frame time). */
  async gpuDone(): Promise<void> {
    const d = gfx().device as unknown as { wgpu?: GPUDevice; gl?: WebGL2RenderingContext }
    if (d.wgpu) await d.wgpu.queue.onSubmittedWorkDone()
    else if (d.gl) d.gl.readPixels(0, 0, 1, 1, d.gl.RGBA, d.gl.UNSIGNED_BYTE, new Uint8Array(4))
  }
}
export { Renderer as WebGLRenderer }

const _p = new Vector3(), _s = new Vector3(), _q = new Quaternion()
const _lq = new pc.Quat(), _lm = new pc.Mat4(), _lv = new pc.Mat4(), _lp = new pc.Vec3(), _l1 = new pc.Vec3(1, 1, 1)
const _r = new pc.Vec4(), _c = new pc.Color()
