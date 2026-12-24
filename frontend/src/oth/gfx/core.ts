import { urlParams } from '../../devtools'
import * as pc from 'playcanvas'
import { unpacked } from './gltf'
import { installPipelineDedupe } from './pipedupe'
import { initDepth } from './depth'
import nagaWasm from 'naga-wasm/naga_bg.wasm?url'

/**
 * THE DEVICE (docs/MIGRATION.md): one PlayCanvas graphics device and app for the page — WebGL2 by default (on the M4
 * it ran this vertex-heavy world 1.7–2.4× faster than WebGPU — the spike), WebGPU with `?api=webgpu` (our GLSL turned
 * into WGSL at runtime by glslang + twgsl, vendored under /lib). Nothing of PlayCanvas's own frame loop runs: the
 * game's loop calls Renderer.render, which drives `app.renderComposition` itself.
 */
export interface Gfx {
  app: pc.AppBase
  device: pc.GraphicsDevice
  /** the world layer (the main scene) */
  world: pc.Layer
}
let G: Gfx | null = null

export function gfx(): Gfx {
  if (!G) throw new Error('gfx: the device is not up yet (initGfx)')
  return G
}

export async function initGfx(canvas: HTMLCanvasElement, o: { api?: 'webgl2' | 'webgpu'; antialias: boolean; samples?: number; powerPreference?: 'high-performance' | 'low-power' }): Promise<Gfx> {
  // (?api=webgpu-only: no fallback — a debug switch, so a failed WebGPU start shows its error)
  const types = o.api === 'webgpu' ? (urlParams().get('api') === 'webgpu-only' ? [pc.DEVICETYPE_WEBGPU] : [pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2]) : [pc.DEVICETYPE_WEBGL2]
  const device = await pc.createGraphicsDevice(canvas, {
    deviceTypes: types,
    antialias: o.antialias,
    alpha: false,
    depth: true,
    stencil: false,
    // TRANSIENT (2026-11-03): the canvas's MSAA colour and its depth live only in a tiled GPU's tile memory (Apple,
    // the phones' Mali / Adreno: Metal's / Vulkan's memoryless) — never in RAM, never loaded or stored; resolved
    // straight to the screen. Elsewhere an ordinary attachment. (Also clears the stencil PlayCanvas's depth format
    // carries — it was loaded every frame.)
    transientColor: true,
    transientDepth: true,
    powerPreference: o.powerPreference ?? 'high-performance',
    // (no glslangUrl / twgslUrl — 2026-11-17, the download: naga translates every shader (fastWgsl); glslang + twgsl
    //  (2.6 MB of WebAssembly) are only its fallback — fetched once the game is playing, not before it starts)
  } as never)
  device.maxPixelRatio = 1
  // FEWER MSAA SAMPLES (2026-11-07, quality.ts: a weak GPU's 2×): on WebGL2 PlayCanvas draws into its own multisampled
  // back buffer of `device.samples` (the most the GPU has, ≤ 4) and blits it to the canvas — made again from
  // `samples` at every resize, so set here it holds. WebGPU allows only 1 or 4: left as it is there.
  const dev = device as unknown as { samples: number; backBuffer: { destroy(): void }; createBackbuffer(fb: null): void }
  if (!device.isWebGPU && o.samples && dev.samples > 1 && o.samples < dev.samples) {
    dev.samples = o.samples
    dev.backBuffer.destroy()
    dev.createBackbuffer(null)
  }
  if (device.isWebGPU) await fastWgsl(device)
  // (one pipeline per description — scene.ts; ?pipedupe=0: PlayCanvas's own, the A/B)
  const wgpu = (device as unknown as { wgpu?: GPUDevice }).wgpu
  if (wgpu && urlParams().get('pipedupe') !== '0') installPipelineDedupe(wgpu)
  // (A DRAW OF A DESTROYED MESH SKIPPED — 2026-12-14: one mesh instance left on a mesh whose buffers were freed threw in
  //  the render — "reading 'impl'" — and the throw ended the whole frame's drawing: the picture held while the game ran
  //  on, frame after frame, as long as it was there. One thing not drawn instead.)
  {
    const d = device as unknown as { draw: (p: { indexed?: boolean } | undefined, ib: unknown, ...r: unknown[]) => unknown; vertexBuffers: unknown[]; clearVertexBuffer(): void }
    const draw = d.draw.bind(d)
    d.draw = (p, ib, ...r) => {
      if (p?.indexed && !ib) { if (r[3] ?? true) d.clearVertexBuffer(); return }
      return draw(p, ib, ...r)
    }
  }
  // (REVERSED-Z — depth.ts: the float depth buffer, the clip range, the shaders' projection; ?revz=0 the standard depth)
  initDepth(device)
  const opts = new pc.AppOptions()
  opts.graphicsDevice = device
  opts.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem]
  opts.resourceHandlers = []
  const app = new pc.AppBase(canvas)
  app.init(opts)
  app.setCanvasFillMode(pc.FILLMODE_NONE)
  app.setCanvasResolution(pc.RESOLUTION_FIXED, canvas.width || 1, canvas.height || 1)
  // (none of PlayCanvas's own lighting: every material is ours)
  app.scene.clusteredLightingEnabled = false
  const world = app.scene.layers.getLayerById(pc.LAYERID_WORLD)!
  // three's order: renderOrder first, then (opaque) by material, (transparent) far → near — Scene.sync writes drawOrder
  world.opaqueSortMode = pc.SORTMODE_MANUAL
  world.transparentSortMode = pc.SORTMODE_MANUAL
  G = { app, device, world }
  // (the harness's handle on the engine: scripts/harness/wgslcheck.mjs reads the WebGPU transpile)
  ;(window as unknown as { __pc: typeof pc }).__pc = pc
  return G
}

/**
 * OUR GLSL ON WEBGPU (docs/MIGRATION.md): PlayCanvas turns a GLSL shader into WGSL with glslang (→ SPIR-V) and twgsl
 * (Tint: SPIR-V → WGSL). From unoptimised SPIR-V that WGSL passes every argument by pointer through a copy — on the M4
 * our terrain's ground paint ran 15× slower than the same GLSL on WebGL2. NAGA (wgpu's translator, naga-wasm) goes
 * GLSL → WGSL directly, plain functions: used for every shader, glslang + twgsl kept for any naga can't read.
 * Both ways the module turns off WGSL's derivative-uniformity check (GLSL allows a texture sample in a branch on a
 * varying — a leaf card's, the paint's — WGSL refuses it unless told).
 */
type Glslang = { compileGLSL(src: string, type: string): unknown }
type Twgsl = { convertSpirV2WGSL(code: unknown): string }
/** localStorage: '1' once naga has failed on a shader here — glslang + twgsl are then loaded at the start. */
const FALLBACK_KEY = 'oth.wgslFallback'
/** glslang + twgsl, as PlayCanvas would have loaded them (their scripts from /lib, each its WebAssembly). */
let fallback: Promise<{ glslang: Glslang; twgsl: Twgsl }> | null = null
function loadFallback(): Promise<{ glslang: Glslang; twgsl: Twgsl }> {
  return (fallback ??= (async () => {
    const url = (p: string) => new URL(p, document.baseURI).toString()
    const [twgsl, glslang] = await Promise.all([
      import(/* @vite-ignore */ url('lib/twgsl/twgsl.js')).then(() => (window as unknown as { twgsl(w: string): Promise<Twgsl> }).twgsl(url('lib/twgsl/twgsl.wasm'))),
      import(/* @vite-ignore */ url('lib/glslang/glslang.js')).then((m: { default(): Promise<Glslang> }) => m.default()),
    ])
    return { glslang, twgsl }
  })())
}
async function fastWgsl(device: pc.GraphicsDevice): Promise<void> {
  const d = device as unknown as { glslang?: Glslang; twgsl?: Twgsl }
  const head = 'diagnostic(off, derivative_uniformity);\n'
  let naga: typeof import('naga-wasm') | null = null
  // (its WebAssembly fetched here and unpacked — gzipped at build, gltf.ts `unpacked` — then handed over as bytes)
  try { naga = await import('naga-wasm'); await naga.init({ module_or_path: await unpacked(await (await fetch(nagaWasm)).arrayBuffer()) }) } catch (e) { console.warn('naga unavailable — glslang + twgsl for every shader', e); naga = null }
  // (the fallback: needed before the first shader if naga isn't there. With naga it is NOT loaded — 2026-11-18, the
  //  memory: glslang's and twgsl's WebAssembly heaps were ~39 MB held for shaders naga has never failed on (it was
  //  fetched once the game was playing). If naga ever does fail on one: FALLBACK_KEY is set and the pair loaded at
  //  once — and from the start of every session after, before the first shader. `?fallback=1`: loaded at the start.)
  let real: { glslang: Glslang; twgsl: Twgsl } | null = null
  const stored = (() => { try { return localStorage.getItem(FALLBACK_KEY) === '1' } catch { return false } })()
  if (!naga || stored || urlParams().get('fallback') === '1') real = await loadFallback()
  const compile = (src: string, type: string) => real!.glslang.compileGLSL(src, type), convert = (code: unknown) => real!.twgsl.convertSpirV2WGSL(code)
  const glslang: Glslang = { compileGLSL: () => null }, tw: Twgsl = { convertSpirV2WGSL: () => '' }
  d.glslang = glslang; d.twgsl = tw
  // (naga's preprocessor has no token pasting — only PlayCanvas's unused texture2D helpers use it — and Vulkan GLSL
  //  needs no precision statements)
  // PlayCanvas declares all eight colour outputs on WebGPU (it strips the unused ones only for WebGL on Apple): an
  // output nothing writes is dropped here (one mention = its declaration) — eight outputs a pixel cost real bandwidth
  const clean = (src: string) => {
    const uses = new Map<string, number>()
    for (const m of src.matchAll(/\bpcFragColor([1-7])\b/g)) uses.set(m[1], (uses.get(m[1]) ?? 0) + 1)
    return src.split('\n').filter((l) => {
      if (l.includes('##') || /^\s*precision\s/.test(l)) return false
      const o = /^\s*layout\s*\(\s*location\s*=\s*([1-7])\s*\)\s*out\b.*\bpcFragColor\1\s*;/.exec(l)
      return !(o && uses.get(o[1]) === 1)
    }).join('\n')
  }
  // THE TRANSLATIONS KEPT (2026-12-06 — the load profiled: naga turned ~180 shaders from GLSL into WGSL on the main
  // thread, 0.74 s of every start on a PC, the same answers each time): each one kept in this browser by its source
  // and stage (and naga's version) and read back at the next start before the first shader. `?wgslcache=0`: off.
  const kept = await keptWgsl()
  glslang.compileGLSL = (src: string, type: string) => ({ deferred: true, src, type })
  tw.convertSpirV2WGSL = (code: unknown) => {
    const c = code as { deferred?: boolean; src: string; type: string }
    if (!c?.deferred) return head + convert(code)
    if (naga) {
      const src = clean(c.src), k = kept ? wgslKey(c.type, src) : ''
      const was = kept?.get(k)
      if (was !== undefined) { kept!.used.add(k); return head + was }
      try { const w = naga.translate({ from: 'glsl', source: src, parse: { stage: c.type as 'vertex' | 'fragment' }, to: 'wgsl' }); kept?.add(k, w); return head + w }
      catch (e) { console.warn('naga: falling back to glslang + twgsl for a shader —', (e as { formatted?: string }).formatted ?? e) }
    }
    if (!real) {
      try { localStorage.setItem(FALLBACK_KEY, '1') } catch { /* (private mode: loaded now, asked again next time) */ }
      void loadFallback().then((r) => (real = r))
      throw new Error('naga could not translate a shader and glslang + twgsl are still loading')
    }
    return head + convert(compile(c.src, c.type))
  }
}


/** THE SHADER TRANSLATIONS KEPT (fastWgsl): IndexedDB, one record — naga's version and every translation by its key. */
interface KeptWgsl { get(k: string): string | undefined; add(k: string, w: string): void; used: Set<string> }
const WGSL_DB = 'oth-wgsl', WGSL_KEEP = 1500
function wgslKey(stage: string, src: string): string {
  let a = 0x811c9dc5, b = 0x9e3779b9
  for (let i = 0; i < src.length; i++) { const c = src.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 13) }
  return `${stage[0]}${src.length}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}
async function keptWgsl(): Promise<KeptWgsl | null> {
  if (urlParams().get('wgslcache') === '0' || typeof indexedDB === 'undefined') return null
  const db = await new Promise<IDBDatabase | null>((res) => {
    try { const r = indexedDB.open(WGSL_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('w'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null) } catch { res(null) }
  })
  if (!db) return null
  const rec = await new Promise<{ v: string; m: Record<string, string> } | null>((res) => {
    try { const r = db.transaction('w', 'readonly').objectStore('w').get('all'); r.onsuccess = () => res(r.result ?? null); r.onerror = () => res(null) } catch { res(null) }
  })
  const m = new Map<string, string>(rec && rec.v === __NAGA_V__ ? Object.entries(rec.m) : [])
  const used = new Set<string>()
  let dirty = false, timer = 0
  // (written a few seconds after the last new one — the warm-up makes most at once; what this start used kept first,
  //  the older ones only up to WGSL_KEEP)
  const save = () => {
    dirty = false
    const out: Record<string, string> = {}
    let n = 0
    for (const k of used) { const w = m.get(k); if (w !== undefined) { out[k] = w; n++ } }
    for (const [k, w] of m) { if (n >= WGSL_KEEP) break; if (!(k in out)) { out[k] = w; n++ } }
    try { db.transaction('w', 'readwrite').objectStore('w').put({ v: __NAGA_V__, m: out }, 'all') } catch { /* (full: not kept) */ }
  }
  return {
    get: (k) => m.get(k),
    add: (k, w) => { m.set(k, w); used.add(k); dirty = true; clearTimeout(timer); timer = window.setTimeout(() => { if (dirty) save() }, 4000) },
    used,
  }
}

/** WebGL2 through ANGLE on Direct3D 11 (Chrome, Edge and Firefox on Windows) — its compiles' own costs: PackBake.ts. */
export function isD3D(): boolean { const d = gfx().device as unknown as { isWebGL2?: boolean; unmaskedRenderer?: string }; return !!d.isWebGL2 && /Direct3D/i.test(d.unmaskedRenderer ?? '') }
