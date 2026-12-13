import { urlParams } from '../../devtools'
import * as pc from 'playcanvas'

/**
 * REVERSED-Z (2026-12-08 — the user: "lots of z-fighting … near the plane, the houses and buildings by it, even the
 * trees"). Measured (scripts/harness/zmap.mjs — the camera stepped 2 mm, the pixels that flip; standard → reversed,
 * WebGPU and WebGL2 alike): 400 m up by Stillwater Field 0.025 → 0.005 %, over the ruined town 0.21 → 0.09 %, a forest
 * 0.05 → 0.03 % — the impostor trees' whole crowns that flipped. What's left there, and on the ground (the hangar's
 * battens, a house's outline), is edges stepping across pixels, not depth: unchanged by this.
 *
 * WHY: the depth buffer kept z/w of a standard projection — near 0, far 1 — and its step grows with the square of the
 * distance: z² / (near · 2²⁴). At the chase camera's 0.3 m near plane that's 2 mm at 100 m, 1.8 cm at 300 m, 20 cm at
 * 1 km — past the 2 mm … 2 cm the models' laps are held apart (docs/ZFIGHT.md), and from a plane at 150–400 m nearly
 * everything is that far. Two impostor trees within a few cm of each other in depth flipped whole crowns.
 *
 * WHAT: near → 1, far → 0, into a FLOAT depth buffer. A float's steps are finest near 0, which is now the far end, and
 * cancel the projection's 1/z: the step stays about 2⁻²³ of the distance (≈ 0.1 mm at 1 km) all the way out.
 *   - the projection: each camera's (renderer.ts) is PlayCanvas's own with its z row negated (`calculateProjection`) —
 *     a GL matrix with near → +1, far → −1, so the frustum PlayCanvas culls with keeps its six planes —; PlayCanvas's
 *     shader transform folds the 0 … 1 depth range in (WebGPU always; WebGL2 too where EXT_clip_control sets the clip
 *     range to 0 … 1) and its z row is then written EXACTLY here (near/(far − near), near·far/(far − near) — through a
 *     float32 matrix the 0.5 · x − 0.5 would have lost three digits of the first);
 *   - the depth cleared to 0, tested GREATER-EQUAL (material.ts), a polygon offset's sign turned (toward the eye is up);
 *   - the buffer: WebGPU's back buffer was PlayCanvas's fixed 'depth24plus-stencil8' (24-bit fixed point on D3D12 and
 *     most Vulkan) — made 'depth32float' here, at the device (`installDepth32`; nothing in the game uses a stencil);
 *     an offscreen target's depth texture already is. WebGL2: PlayCanvas's own multisampled back buffer is
 *     DEPTH_COMPONENT32F (no stencil asked); without MSAA (LOW) it draws into the canvas's 24-bit depth — there the
 *     reversed range is no worse than the standard one, and no better.
 * Without EXT_clip_control (WebGL2) the same matrix still reverses the depth — GL's own −1 … 1 → 0 … 1 does it — but the
 * precision is the standard one's.
 * COST: none — the same work, another compare and clear value (abq.mjs, ULTRA 1080p WebGPU and LOW WebGL2: ± 0.1 ms,
 * either sign). `?revz=0`: the standard depth, as before (the A/B).
 */
export const depth = {
  /** near → 1, far → 0: clear 0, GREATER-EQUAL */
  reversed: false,
  /** WebGL2's clip range set to 0 … 1 (EXT_clip_control) */
  clipControl: false,
  /** (the harness) what's known of the depth buffer's precision on this device */
  buffer: '',
}

/** The exact reversed z row (m10, m14) of each camera's projection, set where it's made (`reverseProjection`). */
const exact = new WeakMap<pc.Mat4, [number, number]>()

export function initDepth(device: pc.GraphicsDevice): void {
  depth.reversed = urlParams().get('revz') !== '0'
  ;(window as unknown as { __othDepth: typeof depth }).__othDepth = depth
  if (!depth.reversed) { depth.buffer = 'standard'; return }
  const wgpu = (device as unknown as { wgpu?: GPUDevice }).wgpu
  if (wgpu) { installDepth32(wgpu); depth.buffer = 'webgpu depth32float' }
  else {
    const gl = (device as unknown as { gl?: WebGL2RenderingContext }).gl
    const ext = gl?.getExtension('EXT_clip_control') as { clipControlEXT(o: number, d: number): void; LOWER_LEFT_EXT: number; ZERO_TO_ONE_EXT: number } | null
    // (NO CLIP CONTROL — many phones' WebGL 2: reversed z in the −1 … 1 range gains nothing, and it drew the world WHITE —
    //  2026-12-13, a friend's Adreno 750: the haze read every pixel as at the far end; glwhite.mjs NOCLIP=1 the same.
    //  The standard depth there, as ?revz=0)
    if (!ext) { depth.reversed = false; depth.buffer = 'standard (webgl2, no clip control)'; return }
    ext.clipControlEXT(ext.LOWER_LEFT_EXT, ext.ZERO_TO_ONE_EXT); depth.clipControl = true
    depth.buffer = `webgl2 ${depth.clipControl ? 'clip 0…1' : 'clip −1…1'}, ${(device as unknown as { samples: number }).samples > 1 ? 'msaa 32f' : 'canvas 24-bit'}`
  }
  // PlayCanvas's projection for the shaders: the 0 … 1 range folded in (WebGL2 too, with the clip control), our exact row
  const C = pc.Camera as unknown as { applyShaderProjectionTransform(p: pc.Mat4, o: pc.Mat4, flipY: boolean, range: boolean): pc.Mat4 }
  const orig = C.applyShaderProjectionTransform.bind(C)
  C.applyShaderProjectionTransform = (p, o, flipY, webgpu) => {
    const ex = exact.get(p), range = webgpu || depth.clipControl
    const r = orig(p, o, flipY, ex ? range : webgpu)
    if (ex && range) { r.data[10] = ex[0]; r.data[14] = ex[1] }
    return r
  }
}

/** A camera component's projection reversed (renderer.ts): PlayCanvas's own, its z row negated — set absolutely, as
 *  PlayCanvas calls this more than once a frame on the same matrix. */
export function reverseProjection(c: pc.CameraComponent): void {
  c.clearDepth = 0
  c.calculateProjection = (m: pc.Mat4) => {
    const n = c.nearClip, f = c.farClip, d = m.data
    if (c.projection === pc.PROJECTION_ORTHOGRAPHIC) {
      d[10] = 2 / (f - n); d[14] = (f + n) / (f - n)
      exact.set(m, [1 / (f - n), f / (f - n)])
    } else {
      d[10] = (f + n) / (f - n); d[14] = (2 * f * n) / (f - n)
      exact.set(m, [n / (f - n), (n * f) / (f - n)])
    }
  }
}

/**
 * THE WEBGPU DEPTH BUFFER AS FLOAT (installDepth32): PlayCanvas makes its depth attachments (the back buffer, a
 * multisampled target's) as 'depth24plus-stencil8', a literal in its code. Here, at the device, each such texture is made
 * 'depth32float' (4 bytes a sample, as before), its pipelines' format with it, and a render pass on one of its views
 * drops the stencil's load / store / clear (a depth-only format has none — PlayCanvas still sets them by its own view of
 * the format). PlayCanvas's own bookkeeping keeps the old name; only the GPU sees the new one.
 */
function installDepth32(wgpu: GPUDevice): void {
  const W = wgpu as unknown as { __othDepth32?: boolean }
  if (W.__othDepth32) return
  W.__othDepth32 = true
  const OLD = 'depth24plus-stencil8', NEW: GPUTextureFormat = 'depth32float'
  const views = new WeakSet<GPUTextureView>()
  const ct = wgpu.createTexture.bind(wgpu)
  wgpu.createTexture = (d: GPUTextureDescriptor) => {
    if (d.format !== OLD) return ct(d)
    const t = ct({ ...d, format: NEW, viewFormats: undefined })
    const cv = t.createView.bind(t)
    t.createView = (v?: GPUTextureViewDescriptor) => {
      const view = cv(v && (v.format === OLD || v.format === 'depth24plus') ? { ...v, format: NEW } : v)
      views.add(view)
      return view
    }
    return t
  }
  const fix = <T extends GPURenderPipelineDescriptor>(d: T): T => (d.depthStencil?.format === OLD ? { ...d, depthStencil: { ...d.depthStencil, format: NEW } } : d)
  const crp = wgpu.createRenderPipeline.bind(wgpu)
  wgpu.createRenderPipeline = (d: GPURenderPipelineDescriptor) => crp(fix(d))
  const crpa = wgpu.createRenderPipelineAsync.bind(wgpu)
  wgpu.createRenderPipelineAsync = (d: GPURenderPipelineDescriptor) => crpa(fix(d))
  const P = GPUCommandEncoder.prototype as unknown as { beginRenderPass(d: GPURenderPassDescriptor): GPURenderPassEncoder; __othDepth32?: boolean }
  if (P.__othDepth32) return
  P.__othDepth32 = true
  const brp = P.beginRenderPass
  P.beginRenderPass = function (this: GPUCommandEncoder, d: GPURenderPassDescriptor) {
    const a = d.depthStencilAttachment
    if (a && views.has(a.view as GPUTextureView) && (a.stencilLoadOp || a.stencilStoreOp || a.stencilReadOnly !== undefined)) {
      const { stencilLoadOp: _l, stencilStoreOp: _s, stencilClearValue: _c, stencilReadOnly: _r, ...rest } = a
      return brp.call(this, { ...d, depthStencilAttachment: rest })
    }
    return brp.call(this, d)
  }
}
