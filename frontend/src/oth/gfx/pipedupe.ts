/**
 * WebGPU: ONE PIPELINE PER DESCRIPTION (2026-11-28, the loading pass). PlayCanvas keys its pipelines on its own
 * objects — a shader per material, a format per mesh — so the same program in the same state was asked of the GPU
 * again and again: 106 pipelines at the load, 58 different; the 117 KB rock shader compiled 12 times over, most of
 * them at once (Dawn shares a finished pipeline, not one still compiling). Here, under PlayCanvas: one shader module per
 * source, and one pipeline per description — its layout's bindings, its modules, its state — an async compile already
 * under way shared, not started again. (Layouts of the same bindings are interchangeable in WebGPU; 'auto' ones are
 * not, and are left alone.)
 */
export function installPipelineDedupe(wgpu: GPUDevice): void {
  const W = wgpu as unknown as { __othDedupe?: boolean }
  if (W.__othDedupe) return
  W.__othDedupe = true
  const modules = new Map<string, GPUShaderModule>()
  const csm = wgpu.createShaderModule.bind(wgpu)
  wgpu.createShaderModule = (d: GPUShaderModuleDescriptor) => {
    if ((d as { compilationHints?: unknown[] }).compilationHints?.length) return csm(d)
    let m = modules.get(d.code)
    if (!m) { m = csm(d); modules.set(d.code, m) }
    return m
  }
  // (each module, bind group layout and pipeline layout known by a number / its bindings)
  const ids = new WeakMap<object, number>()
  let nextId = 1
  const idOf = (o: object): number => { let i = ids.get(o); if (i === undefined) ids.set(o, (i = nextId++)); return i }
  const bglKeys = new WeakMap<object, string>(), layoutKeys = new WeakMap<object, string>()
  const cbgl = wgpu.createBindGroupLayout.bind(wgpu)
  wgpu.createBindGroupLayout = (d: GPUBindGroupLayoutDescriptor) => { const l = cbgl(d); bglKeys.set(l, JSON.stringify(d.entries)); return l }
  const cpl = wgpu.createPipelineLayout.bind(wgpu)
  wgpu.createPipelineLayout = (d: GPUPipelineLayoutDescriptor) => {
    const l = cpl(d)
    // (a layout made before this was in: known by itself)
    const ks = [...d.bindGroupLayouts].map((b) => (b ? bglKeys.get(b) ?? `#${idOf(b)}` : 'null'))
    layoutKeys.set(l, ks.join('|'))
    return l
  }
  const keyOf = (d: GPURenderPipelineDescriptor): string | null => {
    if (!d.layout || d.layout === 'auto') return null
    const lk = layoutKeys.get(d.layout) ?? `#${idOf(d.layout)}`
    const f = d.fragment
    return JSON.stringify([lk, idOf(d.vertex.module), d.vertex.entryPoint ?? '', d.vertex.constants ?? null, d.vertex.buffers ?? null,
      f ? [idOf(f.module), f.entryPoint ?? '', f.constants ?? null, f.targets] : null, d.primitive ?? null, d.depthStencil ?? null, d.multisample ?? null])
  }
  const done = new Map<string, GPURenderPipeline>(), flying = new Map<string, Promise<GPURenderPipeline>>()
  const crp = wgpu.createRenderPipeline.bind(wgpu), crpa = wgpu.createRenderPipelineAsync.bind(wgpu)
  wgpu.createRenderPipeline = (d: GPURenderPipelineDescriptor) => {
    const k = keyOf(d)
    const had = k ? done.get(k) : undefined
    if (had) return had
    const p = crp(d)
    if (k) done.set(k, p)
    return p
  }
  wgpu.createRenderPipelineAsync = (d: GPURenderPipelineDescriptor) => {
    const k = keyOf(d)
    if (!k) return crpa(d)
    const had = done.get(k)
    if (had) return Promise.resolve(had)
    let f = flying.get(k)
    if (!f) {
      f = crpa(d).then((p) => { done.set(k, p); flying.delete(k); return p }, (e: unknown) => { flying.delete(k); throw e })
      flying.set(k, f)
    }
    return f
  }
}
