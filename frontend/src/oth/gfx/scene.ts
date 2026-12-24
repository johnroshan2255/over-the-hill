import * as pc from 'playcanvas'
import { gfx } from './core'
import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, type TypedArray } from './geometry'
import { type Layout, type Material, type PcEntry, ShaderMaterial } from './material'
import { Box3, Euler, Matrix4, Quaternion, Sphere, Vector3, sceneGraph } from './math'
import { urlParams } from '../../devtools'

/**
 * THE SCENE (docs/MIGRATION.md): three's object tree kept — Object3D / Group / Mesh / InstancedMesh, positions,
 * quaternions (and Euler rotations kept in step with them), scales, `visible`, `renderOrder`, `frustumCulled` — with our
 * own world matrices; each drawn mesh owns a PlayCanvas MeshInstance on a standalone GraphNode whose world transform we
 * write (PlayCanvas never re-derives it: the node is in no hierarchy).
 *
 * `Scene.sync` (once a render, from Renderer.render): world matrices, visibility, layer membership (what's attached to
 * the scene is in its layer, what was detached leaves it), the GPU side made / refreshed (meshes per material layout,
 * re-uploaded attributes, the instancing buffer, the instance count), the draw order, each material's own uniforms.
 */
let objectIds = 0
const UMW = (() => { try { return urlParams().get('umw') !== '0' } catch { return true } })()

export class Object3D {
  readonly isObject3D = true
  readonly id = ++objectIds
  name = ''
  type = 'Object3D'
  parent: Object3D | null = null
  readonly children: Object3D[] = []
  readonly position = new Vector3()
  readonly quaternion = new Quaternion()
  readonly scale = new Vector3(1, 1, 1)
  /** an Euler view of `quaternion` (three's two-way sync: writing it sets the quaternion, reading it follows it) */
  readonly rotation: Euler
  readonly matrix = new Matrix4()
  readonly matrixWorld = new Matrix4()
  matrixAutoUpdate = true
  matrixWorldAutoUpdate = true
  visible = true
  frustumCulled = true
  renderOrder = 0
  castShadow = false
  receiveShadow = false
  userData: Record<string, unknown> = {}
  readonly up = new Vector3(0, 1, 0)
  /** (updateMatrixWorld: the position / quaternion / scale its matrix was last made from; its world matrix's version,
   *  and its parent's as last read) */
  private readonly _ls = new Float64Array(10).fill(NaN)
  _wv = 0
  private _pw = -1
  /** (Scene.sync: the graph's version when this was last found hidden with everything under it made, warmed and in its
   *  layer — while the version stands, not walked again) */
  _settled = -1

  constructor() {
    this.rotation = syncedEuler(this.quaternion)
  }

  add(...objs: Object3D[]): this {
    for (const o of objs) {
      if (o === this) continue
      o.parent?.remove(o)
      o.parent = this; o._ls[0] = NaN   // (a new parent: its world made again)
      this.children.push(o)
      sceneGraph.ver++
    }
    return this
  }
  remove(...objs: Object3D[]): this {
    for (const o of objs) {
      const i = this.children.indexOf(o)
      if (i >= 0) { this.children.splice(i, 1); o.parent = null; o._ls[0] = NaN; sceneGraph.ver++ }
    }
    return this
  }
  removeFromParent(): this { this.parent?.remove(this); return this }
  clear(): this { for (const c of [...this.children]) this.remove(c); return this }
  traverse(f: (o: Object3D) => void): void { f(this); for (const c of this.children) c.traverse(f) }
  traverseVisible(f: (o: Object3D) => void): void { if (!this.visible) return; f(this); for (const c of this.children) c.traverseVisible(f) }
  getObjectByName(n: string): Object3D | undefined {
    if (this.name === n) return this
    for (const c of this.children) { const r = c.getObjectByName(n); if (r) return r }
    return undefined
  }

  updateMatrix(): void { this.matrix.compose(this.position, this.quaternion, this.scale) }
  /** ONLY WHAT MOVED (2026-12-06, the fps — a CPU profile: 0.3 ms a frame on the laptop recomposing ~830 matrices
   *  of which a handful change): the matrix made again only when its position, quaternion or scale did; the world
   *  matrix only when that or its parent's did. One set by hand (`matrixAutoUpdate = false`) is taken as changed every
   *  frame, as before. The same matrices as ever. `?umw=0`: every one every frame (the A/B). */
  updateMatrixWorld(force = false): void {
    let changed = force || !UMW
    if (this.matrixAutoUpdate) {
      const p = this.position, q = this.quaternion, sc = this.scale, l = this._ls
      if (changed || l[0] !== p.x || l[1] !== p.y || l[2] !== p.z || l[3] !== q.x || l[4] !== q.y || l[5] !== q.z || l[6] !== q.w || l[7] !== sc.x || l[8] !== sc.y || l[9] !== sc.z) {
        l[0] = p.x; l[1] = p.y; l[2] = p.z; l[3] = q.x; l[4] = q.y; l[5] = q.z; l[6] = q.w; l[7] = sc.x; l[8] = sc.y; l[9] = sc.z
        this.updateMatrix()
        changed = true
      }
    } else changed = true
    const par = this.parent
    if (par) {
      if (changed || this._pw !== par._wv) { this._pw = par._wv; this.matrixWorld.multiplyMatrices(par.matrixWorld, this.matrix); this._wv++ }
    } else if (changed) { this.matrixWorld.copy(this.matrix); this._wv++ }
    const ch = this.children
    for (let i = 0; i < ch.length; i++) ch[i].updateMatrixWorld(force)
  }
  updateWorldMatrix(updateParents: boolean, updateChildren: boolean): void {
    if (updateParents && this.parent) this.parent.updateWorldMatrix(true, false)
    if (this.matrixAutoUpdate) this.updateMatrix()
    if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix)
    else this.matrixWorld.copy(this.matrix)
    this._wv++
    if (updateChildren) for (const c of this.children) c.updateWorldMatrix(false, true)
  }
  /** Turn to face a point (three's lookAt: −z toward it for cameras, +z for everything else). */
  lookAt(x: number | Vector3, y?: number, z?: number): void {
    const target = typeof x === 'number' ? _t.set(x, y!, z!) : _t.copy(x)
    this.updateWorldMatrix(true, false)
    _p.setFromMatrixPosition(this.matrixWorld)
    if (this instanceof Camera) _m.lookAt(_p, target, this.up)
    else _m.lookAt(target, _p, this.up)
    this.quaternion.setFromRotationMatrix(_m)
    if (this.parent) { _m.extractRotation(this.parent.matrixWorld); _q.setFromRotationMatrix(_m); this.quaternion.premultiply(_q.invert()) }
  }
  getWorldPosition(t: Vector3): Vector3 { this.updateWorldMatrix(true, false); return t.setFromMatrixPosition(this.matrixWorld) }
  getWorldQuaternion(t: Quaternion): Quaternion { this.updateWorldMatrix(true, false); this.matrixWorld.decompose(_p, t, _s); return t }
  /** The +z axis in the world (three's: cameras override to −z). */
  getWorldDirection(t: Vector3): Vector3 {
    this.updateWorldMatrix(true, false)
    const e = this.matrixWorld.elements
    return t.set(e[8], e[9], e[10]).normalize()
  }
  localToWorld(v: Vector3): Vector3 { this.updateWorldMatrix(true, false); return v.applyMatrix4(this.matrixWorld) }
  worldToLocal(v: Vector3): Vector3 { this.updateWorldMatrix(true, false); return v.applyMatrix4(_m.copy(this.matrixWorld).invert()) }
  rotateX(a: number): this { this.quaternion.multiply(_q.setFromAxisAngle(_x, a)); return this }
  rotateY(a: number): this { this.quaternion.multiply(_q.setFromAxisAngle(_y, a)); return this }
  rotateZ(a: number): this { this.quaternion.multiply(_q.setFromAxisAngle(_z, a)); return this }
}

/** An Euler that reads / writes through a quaternion (three keeps them in step; here the quaternion is the truth). */
function syncedEuler(q: Quaternion): Euler {
  const e = new Euler()
  const snap = [NaN, NaN, NaN, NaN]
  let x = 0, y = 0, z = 0
  const fresh = () => {
    if (snap[0] !== q.x || snap[1] !== q.y || snap[2] !== q.z || snap[3] !== q.w) {
      _e.setFromQuaternion(q, e.order)
      x = _e.x; y = _e.y; z = _e.z
      snap[0] = q.x; snap[1] = q.y; snap[2] = q.z; snap[3] = q.w
    }
  }
  const write = () => { _e.set(x, y, z, e.order); q.setFromEuler(_e); snap[0] = q.x; snap[1] = q.y; snap[2] = q.z; snap[3] = q.w }
  Object.defineProperties(e, {
    x: { get: () => { fresh(); return x }, set: (v: number) => { fresh(); x = v; write() } },
    y: { get: () => { fresh(); return y }, set: (v: number) => { fresh(); y = v; write() } },
    z: { get: () => { fresh(); return z }, set: (v: number) => { fresh(); z = v; write() } },
  })
  e.set = (a: number, b: number, c: number, order?: Euler['order']) => { if (order) e.order = order; x = a; y = b; z = c; write(); return e }
  e.copy = (o: Euler) => e.set(o.x, o.y, o.z, o.order)
  return e
}

export class Group extends Object3D { override type = 'Group' }

// ------------------------------------------------------------------------------------------------- meshes
interface Gpu {
  mi: pc.MeshInstance
  pcMesh: pc.Mesh
  geo: BufferGeometry
  layout: Layout
  matVersion: number
  geoLayout: number
  /** attribute name → the version uploaded */
  uploaded: Map<string, number>
  vb: pc.VertexBuffer | null
  /** the instancing buffer's format (the buffer itself made at the size drawn) */
  fmt: pc.VertexFormat | null
  /** instanced streams in the instancing buffer: name, array, its offset (bytes), the version uploaded and how many of
   *  its entries are in the buffer, its components and (instanceMatrix's rows) which four */
  inst: { name: string; attr: BufferAttribute; offset: number; ver: number; upTo: number; comps: number; sub: number }[]
  node: pc.GraphNode
  world: Float32Array
  /** the culling sphere last given PlayCanvas (centre, radius; NaN radius: none) */
  box: number[]
}

interface Pick {
  mat: Material
  ver: number
  geo: BufferGeometry
  geoVer: number
  inst: boolean
  entry: PcEntry
  /** the geometry's own (not instanced) streams the layout draws */
  streams: { name: string; a: BufferAttribute; sem: string }[]
  /** (its entry warmed: the warm-up's set not asked again each frame) */
  warm?: boolean
}

const DTYPE = (a: TypedArray) => (a instanceof Float32Array ? pc.TYPE_FLOAT32 : a instanceof Uint8Array ? pc.TYPE_UINT8 : a instanceof Int8Array ? pc.TYPE_INT8 : a instanceof Uint16Array ? pc.TYPE_UINT16 : a instanceof Int16Array ? pc.TYPE_INT16 : a instanceof Uint32Array ? pc.TYPE_UINT32 : pc.TYPE_INT32)

export class Mesh extends Object3D {
  readonly isMesh = true
  override type = 'Mesh'
  /** (scene.ts) the drawn side, made on first draw */
  gpu: Gpu | null = null
  /** (scene.ts) the layer its instance is in */
  layer: pc.Layer | null = null
  /** (scene.ts) its material's PlayCanvas entry and the geometry's streams, for this material version and geometry
   *  layout — looked up again only when one of them changes (not a key string and an attribute list each frame) */
  pick: Pick | null = null
  /** (scene.ts) the last sync that met it */
  seen = 0
  private instKey: BufferGeometry | null = null
  private instVer = -1
  private instAttrs: BufferAttribute[] = []
  constructor(public geometry: BufferGeometry = new BufferGeometry(), public material: Material = new ShaderMaterial()) { super() }
  /** InstancedMesh: its instance matrices (null for a plain mesh). */
  get instanceMatrixAttr(): InstancedBufferAttribute | null { return null }
  /** How many instances to draw (InstancedMesh.count / InstancedBufferGeometry.instanceCount), or −1: not instanced. */
  get instances(): number {
    const g = this.geometry as InstancedBufferGeometry
    if (!g.isInstancedBufferGeometry) return -1
    if (Number.isFinite(g.instanceCount)) return g.instanceCount
    let n = Infinity
    // (the instanced attributes listed once per geometry layout — not an array of them made each call)
    if (this.instKey !== g || this.instVer !== g.layoutVersion) { this.instKey = g; this.instVer = g.layoutVersion; this.instAttrs = Object.values(g.attributes).filter((a) => a.isInstancedBufferAttribute) }
    const L = this.instAttrs
    for (let i = 0; i < L.length; i++) n = Math.min(n, L[i].count)
    return Number.isFinite(n) ? n : 0
  }
  /** The bounds the camera culls this with (null: PlayCanvas's own from the positions). */
  cullSphere(): Sphere | null { return this.geometry.boundingSphere }
  dispose(): void {
    sceneGraph.ver++
    if (this.gpu) { this.layer?.removeMeshInstances([this.gpu.mi]); this.gpu.mi.destroy(); this.gpu.vb?.destroy() }
    this.gpu = null
    this.layer = null
  }
}

export class InstancedMesh extends Mesh {
  readonly isInstancedMesh = true
  override type = 'InstancedMesh'
  readonly instanceMatrix: InstancedBufferAttribute
  count: number
  boundingSphere: Sphere | null = null
  boundingBox: Box3 | null = null
  constructor(geometry: BufferGeometry, material: Material, count: number) {
    super(geometry, material)
    this.instanceMatrix = new InstancedBufferAttribute(new Float32Array(count * 16), 16)
    for (let i = 0; i < count; i++) this.instanceMatrix.array.set(_ident.elements, i * 16)
    this.count = count
  }
  override get instanceMatrixAttr(): InstancedBufferAttribute { return this.instanceMatrix }
  override get instances(): number { return this.count }
  setMatrixAt(i: number, m: Matrix4): void { this.instanceMatrix.array.set(m.elements, i * 16) }
  getMatrixAt(i: number, m: Matrix4): void { m.fromArray(this.instanceMatrix.array, i * 16) }
  computeBoundingSphere(): void {
    this.geometry.boundingSphere ?? this.geometry.computeBoundingSphere()
    const gs = this.geometry.boundingSphere!
    this.boundingSphere ??= new Sphere()
    _b.makeEmpty()
    const s = new Sphere()
    for (let i = 0; i < this.count; i++) {
      this.getMatrixAt(i, _m)
      s.copy(gs).applyMatrix4(_m)
      _b.expandByPoint(_v.copy(s.center).addScalar(s.radius)); _b.expandByPoint(_v.copy(s.center).addScalar(-s.radius))
    }
    _b.getCenter(this.boundingSphere.center)
    this.boundingSphere.radius = _b.isEmpty() ? -1 : _b.min.distanceTo(_b.max) / 2
  }
  computeBoundingBox(): void {
    this.computeBoundingSphere()
    const s = this.boundingSphere!
    this.boundingBox = new Box3(s.center.clone().addScalar(-s.radius), s.center.clone().addScalar(s.radius))
  }
  override cullSphere(): Sphere | null {
    if (!this.boundingSphere) this.computeBoundingSphere()
    return this.boundingSphere
  }
}

/** Make / refresh a mesh's drawn side for this frame. */
function prepare(mesh: Mesh): Gpu | null {
  const mat = mesh.material as ShaderMaterial
  if (!mat.isShaderMaterial || mesh.geometry.disposed || mat.disposed) return null
  // (nothing to draw yet: an empty geometry — PlayCanvas can't build a mesh of no vertices)
  const pos = mesh.geometry.attributes.position ?? Object.values(mesh.geometry.attributes).find((a) => !a.isInstancedBufferAttribute)
  if (!pos || pos.count === 0) return null
  const instMat = mesh.instanceMatrixAttr
  const geo = mesh.geometry
  let pk = mesh.pick
  if (!pk || pk.mat !== mat || pk.ver !== mat.version || pk.geo !== geo || pk.geoVer !== geo.layoutVersion || pk.inst !== !!instMat) {
    const entry = mat.pcMaterial(!!instMat, Object.keys(geo.attributes))
    const streams: Pick['streams'] = []
    for (const [name, a] of Object.entries(geo.attributes)) if (!a.isInstancedBufferAttribute && entry.layout.semantics[name]) streams.push({ name, a, sem: entry.layout.semantics[name] })
    pk = mesh.pick = { mat, ver: mat.version, geo, geoVer: geo.layoutVersion, inst: !!instMat, entry, streams }
  } else mat.syncState(pk.entry)
  const { m: pcMat, layout } = pk.entry
  let g = mesh.gpu
  // (a new layout — the material's defines changed, or the geometry or its attributes: made again, back in its layer)
  const layer = mesh.layer
  if (g && (g.layout !== layout || g.geo !== geo || g.geoLayout !== geo.layoutVersion)) { mesh.dispose(); g = null }
  if (!g) {
    const pcMesh = meshFor(geo, layout)
    if (!pcMesh) return null
    const node = new pc.GraphNode(mesh.name || 'oth')
    const mi = new pc.MeshInstance(pcMesh, pcMat, node)
    g = mesh.gpu = { mi, pcMesh, geo, layout, matVersion: mat.version, geoLayout: geo.layoutVersion, uploaded: new Map(), vb: null, fmt: null, inst: [], node, world: new Float32Array(16).fill(NaN), box: [NaN, NaN, NaN, NaN] }
    // the instancing buffer: every instanced attribute (+ InstancedMesh's matrices as four vec4s), INTERLEAVED — one
    // vertex buffer binding (WebGPU allows 8 a draw, and PlayCanvas binds each non-interleaved stream as its own)
    const streams: { name: string; attr: BufferAttribute; comps: number; sub: number }[] = []
    for (const [name, a] of Object.entries(geo.attributes)) if (a.isInstancedBufferAttribute && layout.semantics[name]) streams.push({ name, attr: a, comps: a.itemSize, sub: 0 })
    if (instMat) for (let r = 0; r < 4; r++) streams.push({ name: `instanceMatrix${r}`, attr: instMat, comps: 4, sub: r })
    if (streams.length) {
      const desc = streams.map((s) => ({ semantic: layout.semantics[s.name], components: s.comps, type: DTYPE(s.attr.array), normalize: s.attr.normalized }))
      const fmt = g.fmt = new pc.VertexFormat(gfx().device, desc)
      g.inst = streams.map((s, i) => ({ name: s.name, attr: s.attr, offset: fmt.elements[i].offset, ver: -1, upTo: 0, comps: s.comps, sub: s.sub }))
    }
    if (layer) { mesh.layer = layer; layer.addMeshInstances([mi]) }
  }
  if (g.mi.material !== pcMat) g.mi.material = pcMat
  // (LEAN: the mesh's buffers' CPU copy was let go after its upload — made again from the geometry before any write.
  //  Only a stream that WILL be written — as the loop below decides it: a second mesh sharing the geometry, nothing of
  //  its own uploaded yet, sent nothing and still had the copy made again and kept)
  if (isLean(g.pcMesh) && !geo.released) for (let i = 0; i < pk.streams.length; i++) { const st = pk.streams[i]; if (st.a.version > 0 && g.uploaded.get(st.name) !== st.a.version) { unlean(g.pcMesh); break } }
  // re-upload what changed: the mesh's own streams, the instancing buffer
  let dirty = false, direct = 0
  // (a stream rewritten IN PLACE — the same count, the index as it was: written straight into the mesh's vertex buffer,
  //  its bounds recomputed as PlayCanvas does, one upload — 2026-11-07, docs/PERF.md "the garbage": PlayCanvas's
  //  Mesh.update walked every vertex through iterator objects and re-sent the index too, every frame for the car's
  //  ground shadow. Anything else — a first upload, a new count, a new index — goes the full way, as before.)
  const idxSame = !geo.index || g.uploaded.get('#index') === geo.index.version
  for (let i = 0; i < pk.streams.length; i++) {
    const { name, a, sem } = pk.streams[i]
    const was = g.uploaded.get(name)
    if (was === a.version) continue
    g.uploaded.set(name, a.version)
    if (a.version <= 0 || a.released) continue   // (released: what's on the GPU is all there is)
    if (was !== undefined && idxSame && canWrite(g.pcMesh, sem, a)) { _direct[direct++] = pk.streams[i]; continue }
    g.pcMesh.setVertexStream(sem, a.array, a.itemSize, a.count, DTYPE(a.array), a.normalized); dirty = true
  }
  if (direct && !dirty) writeStreams(g.pcMesh, direct)
  else if (direct) for (let i = 0; i < direct; i++) { const { a, sem } = _direct[i]; g.pcMesh.setVertexStream(sem, a.array, a.itemSize, a.count, DTYPE(a.array), a.normalized) }
  // (MORE VERTICES THAN ITS BUFFER HOLDS: PlayCanvas makes the vertex buffer again from the streams set THIS update only
  //  — the ones unchanged left out of it, and the shader's pipeline invalid: on WebGPU every frame's commands refused, the
  //  screen black (2026-12-04 — a car switched in the garage: its pieces built again bigger, the world black on the way
  //  out). Every stream set again then.)
  if (dirty) {
    const gd = (g.pcMesh as unknown as { _geometryData?: { vertexCount: number; maxVertices: number; vertexStreamDictionary: Record<string, unknown> } })._geometryData
    if (gd && (!g.pcMesh.vertexBuffer || gd.vertexCount > gd.maxVertices))
      for (let i = 0; i < pk.streams.length; i++) {
        const { a, sem } = pk.streams[i]
        if (gd.vertexStreamDictionary[sem] || a.released) continue
        g.pcMesh.setVertexStream(sem, a.array, a.itemSize, a.count, DTYPE(a.array), a.normalized)
        g.uploaded.set(pk.streams[i].name, a.version)
      }
  }
  if (dirty) {
    if (geo.index) { g.pcMesh.setIndices(geo.index.array as Uint16Array); g.uploaded.set('#index', geo.index.version) } // (the index sent: as it is now)
    g.pcMesh.update(pc.PRIMITIVE_TRIANGLES)
  }
  if (LEAN) { lean(g.pcMesh, geo, pk.streams); if (geo.releasable && !geo.released && isLean(g.pcMesh)) release(geo) }
  // THE INSTANCING BUFFER, SIZED TO WHAT'S DRAWN (2026-11-07, docs/PERF.md "the hitches"): it holds the instances
  // drawn now — grown by half again when more are, never shrunk — and each stream's entries are copied from where it
  // was last copied to (all of them again when the attribute's version changes). Was: the attribute's whole capacity
  // copied and sent at each change — the far impostors' 50 391 slots (1.6 MB, ~1000 drawn) at every tree update, the
  // terrain's 2048 nodes every frame. The GPU reads only instances [0, count): the same picture.
  if (g.inst.length) {
    let n = Math.max(0, mesh.instances), fresh = false
    for (const s of g.inst) n = Math.min(n, s.attr.count)
    if (!g.vb || g.vb.numVertices < n) {
      let cap = Math.max(16, Math.ceil(n * 1.5))
      for (const s of g.inst) cap = Math.min(cap, Math.max(s.attr.count, n))
      const old = g.vb
      g.vb = new pc.VertexBuffer(gfx().device, g.fmt!, Math.max(1, cap), { usage: pc.BUFFER_DYNAMIC })
      g.mi.setInstancing(g.vb, false)
      old?.destroy()
      for (const s of g.inst) s.upTo = 0
      fresh = true
    }
    // (A NEW BUFFER IS SENT AT ONCE, even with nothing to draw yet — 2026-12-19: on WebGL2 a buffer has no GL object
    //  until its first upload, and PlayCanvas keeps the vertex array it makes at a mesh's first draw. The warm-up draws
    //  one mesh a shader whatever its count: a mesh with no instance yet had its array made WITHOUT its instancing
    //  buffer, kept — never drawn after, unless its buffer grew. A whole shape of the grey bank's boulders missing; "no
    //  buffer is bound to enabled attribute" in the console.)
    let up = fresh
    for (const s of g.inst) {
      if (s.ver !== s.attr.version) { s.ver = s.attr.version; s.upTo = 0 }
      if (s.upTo < n) up = true
    }
    if (up) {
      const buf = g.vb.lock() as ArrayBuffer, stride = g.vb.format.size
      for (const s of g.inst) {
        if (s.upTo >= n) continue
        const src = s.attr.array, el = src.BYTES_PER_ELEMENT
        // (a view of the buffer in the stream's own type: its components at offset + i × stride)
        const dst = new (src.constructor as new (b: ArrayBuffer) => TypedArray)(buf), st = stride / el, off = s.offset / el, it = s.attr.itemSize, from = s.sub * 4
        const c = s.comps
        if (c === 4) for (let i = s.upTo; i < n; i++) { const o = i * st + off, q = i * it + from; dst[o] = src[q]; dst[o + 1] = src[q + 1]; dst[o + 2] = src[q + 2]; dst[o + 3] = src[q + 3] }
        else for (let i = s.upTo; i < n; i++) for (let k = 0; k < c; k++) dst[i * st + off + k] = src[i * it + from + k]
        s.upTo = n
      }
      g.vb.unlock()
    }
  }
  return g
}

// ------------------------------------------------------------------------------------------------- lean buffers
/**
 * LEAN BUFFERS (2026-11-18, the user: "reduce memory use" — memmap.mjs: PlayCanvas keeps a CPU copy of every vertex and
 * index buffer it uploads (`storage`), ~64 MB of the valley, the same bytes as our geometries' own arrays). On WebGPU
 * that copy is only read when the buffer is written again (Mesh.update, writeStreams: `lock()`) and when a lost device
 * is restored (`restoreContext` re-uploads every buffer from it). So after a mesh's upload its copy goes (an empty
 * ArrayBuffer in its place — a write that slipped past would throw, not draw garbage); before any later write it's
 * made again from the geometry (`unlean`) and that mesh keeps it from then on (it's one that changes). The instancing
 * buffers (written in ranges) keep theirs. `?lean=0`: off (the A/B).
 *   WEBGL2 TOO (2026-12-14 — WebGL 2 for everyone since 11b5a03, and with it every copy kept again: the heap 496 → 650 MB
 * on a 4 GB machine, memmap.mjs — 103 MB of PlayCanvas's copies, the released geometries' arrays back): its buffer is
 * sent once, in unlock() (WebglBuffer.unlock — gl.bufferData), and read again only by a restored context, which the
 * game never waits for (a lost device reloads the page, as below).
 *
 * RELEASED GEOMETRIES (the same day, the user's say: "yes do it"): a geometry marked `releasable` (built once, never
 * read again: the landmarks', the bridges', the wonders' — 51 MB then, the cave's with them) lets go of its OWN arrays too once its
 * mesh is lean — then the GPU has the only copy. Its counts and bounds are kept; a later mesh of it (or another
 * material's with the same slots) draws from the same PlayCanvas mesh; anything that reads its arrays gets an empty
 * one and an error in the console (geometry.ts). `?release=0`: off (the A/B).
 *
 * A LOST DEVICE can restore neither (PlayCanvas re-uploads every buffer from its copy): main.ts RELOADS the page on
 * 'devicelost' and continues from the last save — which is also the only right answer to it today (the ground's
 * bakes aren't redone on a restore: a black ground, no grass).
 */
const EMPTY = new ArrayBuffer(0)
const LEAN = (() => { try { return urlParams().get('lean') !== '0' } catch { return true } })()
const RELEASE = (() => { try { return urlParams().get('release') !== '0' } catch { return true } })()
const releasedMiss = new WeakSet<BufferGeometry>()
/** A releasable geometry's own arrays let go (its mesh is lean: the GPU has the data). Its bounds made first. */
function release(geo: BufferGeometry): void {
  if (!RELEASE) { geo.releasable = false; return }
  if (!geo.boundingSphere) geo.computeBoundingSphere()
  if (!geo.boundingBox) geo.computeBoundingBox()
  for (const a of Object.values(geo.attributes)) if (!a.isInstancedBufferAttribute) a.release()
  geo.index?.release()
  geo.released = true
}
/** The meshes that are written again: their copies kept. */
const keepCopy = new WeakSet<pc.Mesh>()
type LeanVb = pc.VertexBuffer & { storage: ArrayBuffer; __src?: { geo: BufferGeometry; streams: Pick['streams'] } }
type LeanIb = pc.IndexBuffer & { storage: ArrayBuffer; __src?: BufferGeometry }
function isLean(m: pc.Mesh): boolean { return (m.vertexBuffer as LeanVb | null)?.storage === EMPTY }
function lean(m: pc.Mesh, geo: BufferGeometry, streams: Pick['streams']): void {
  const vb = m.vertexBuffer as LeanVb | null
  if (!vb || vb.storage === EMPTY || keepCopy.has(m)) return
  vb.__src = { geo, streams: streams.slice() }
  vb.storage = EMPTY
  countWhole(vb)
  const ib = m.indexBuffer[0] as LeanIb | undefined
  if (ib && geo.index && ib.storage !== EMPTY) { ib.__src = geo; ib.storage = EMPTY; countWhole(ib) }
}
/** (PlayCanvas takes a buffer's CPU copy's length off its count of the GPU's memory when it's destroyed — a lean one's is
 *  nothing, so the count only grew: 2026-12-04, garagemem.mjs — the cars switched in the garage "grew" it 43 MB a round
 *  that the GPU had back. What was sent is taken off instead.) */
const counted = new WeakSet<object>()
function countWhole(b: LeanVb | LeanIb): void {
  if (counted.has(b)) return
  counted.add(b)
  const destroy = b.destroy.bind(b)
  b.destroy = () => {
    const d = b.device as unknown as { _vram?: { vb: number; ib: number } } | null, live = (b as unknown as { impl?: { initialized?: boolean } }).impl?.initialized
    if (d?._vram && live && b.storage === EMPTY) { if (b instanceof pc.IndexBuffer) d._vram.ib -= b.numBytes; else d._vram.vb -= b.numBytes }
    destroy()
  }
}
function unlean(m: pc.Mesh): void {
  keepCopy.add(m)
  const vb = m.vertexBuffer as LeanVb | null, ib = m.indexBuffer[0] as LeanIb | undefined
  if (vb?.storage === EMPTY) refill(vb)
  if (ib?.storage === EMPTY) refill(ib)
}
/** The buffer's CPU copy made again: the geometry's streams (as they are now) into a vertex buffer, its index into an
 *  index buffer — the bytes the upload sent. */
function refill(b: LeanVb | LeanIb): void {
  const buf = new ArrayBuffer(b.numBytes)
  if (b instanceof pc.IndexBuffer) {
    const geo = (b as LeanIb).__src, src = geo?.index?.array
    if (src) { const dst = b.bytesPerIndex === 4 ? new Uint32Array(buf) : new Uint16Array(buf); dst.set(src.length > dst.length ? src.subarray(0, dst.length) : src) }
    b.storage = buf
    return
  }
  const vb = b as LeanVb, fmt = vb.format
  for (const { name, a, sem } of vb.__src?.streams ?? []) {
    const at = vb.__src!.geo.attributes[name] ?? a, src = at.array, k = at.itemSize, B = src.BYTES_PER_ELEMENT
    const cnt = Math.min(at.count, vb.numVertices)
    const el = fmt.elements.find((e) => e.name === sem)
    if (!el) continue
    const Ctor = src.constructor as new (b: ArrayBuffer, o?: number, l?: number) => TypedArray
    if (el.stride === k * B && el.offset % B === 0) new Ctor(buf, el.offset, cnt * k).set(src.length === cnt * k ? src : src.subarray(0, cnt * k))
    else { const dst = new Ctor(buf), st = el.stride / B, off = el.offset / B; for (let v = 0; v < cnt; v++) for (let c = 0; c < k; c++) dst[off + v * st + c] = src[v * k + c] }
  }
  vb.storage = buf
}

/** (prepare's streams written straight into a vertex buffer this frame) */
const _direct: Pick['streams'] = []
/** Can stream `a` be written straight into the PlayCanvas mesh's vertex buffer: one there already, of its count, with
 *  an element of its semantic, components and type? */
function canWrite(m: pc.Mesh, sem: string, a: BufferAttribute): boolean {
  const vb = m.vertexBuffer, gd = (m as unknown as { _geometryData?: { vertexCount: number } })._geometryData
  if (!vb || !gd || gd.vertexCount !== a.count || vb.numVertices < a.count) return false
  const el = vb.format.elements.find((e) => e.name === sem)
  return !!el && el.numComponents === a.itemSize && el.dataType === DTYPE(a.array)
}
/** Write the first `n` of `_direct` into the mesh's vertex buffer (one upload); its bounds from the positions. */
function writeStreams(m: pc.Mesh, n: number): void {
  const vb = m.vertexBuffer, fmt = vb.format, buf = vb.lock() as ArrayBuffer
  for (let i = 0; i < n; i++) {
    const { a, sem } = _direct[i], src = a.array, k = a.itemSize, cnt = a.count, B = src.BYTES_PER_ELEMENT
    const el = fmt.elements.find((e) => e.name === sem)!
    const Ctor = src.constructor as new (b: ArrayBuffer, o?: number, l?: number) => TypedArray
    if (el.stride === k * B && el.offset % B === 0) new Ctor(buf, el.offset, cnt * k).set(src.length === cnt * k ? src : src.subarray(0, cnt * k))
    else { const dst = new Ctor(buf), st = el.stride / B, off = el.offset / B; for (let v = 0; v < cnt; v++) for (let c = 0; c < k; c++) dst[off + v * st + c] = src[v * k + c] }
    // (as Mesh.update: the bounds from a 3-component position stream)
    if (sem === pc.SEMANTIC_POSITION && k === 3) { m.aabb.compute(src, cnt); m.aabb = m.aabb }
  }
  vb.unlock()
}

/** The PlayCanvas mesh for a geometry under a material's attribute slots (shared by the meshes drawing it so). */
function meshFor(geo: BufferGeometry, layout: Layout): pc.Mesh | null {
  const key = layout.key + ':' + geo.layoutVersion
  let m = geo.gpu.get(key) as (pc.Mesh & { __sem?: Record<string, string> }) | undefined
  if (m) return m
  if (geo.released) {
    // (its arrays are gone: a mesh made for another material's layout serves if every stream this one reads sits in
    //  the same slot there — else it can't be drawn: said once)
    for (const o of new Set(geo.gpu.values()) as Set<pc.Mesh & { __sem?: Record<string, string> }>) {
      const sem = o.__sem
      if (sem && Object.entries(geo.attributes).every(([name, a]) => a.isInstancedBufferAttribute || !layout.semantics[name] || sem[name] === layout.semantics[name])) { geo.gpu.set(key, o); return o }
    }
    if (!releasedMiss.has(geo)) { releasedMiss.add(geo); console.error(`gfx: a RELEASED geometry (${geo.name || geo.id}) is asked for under a new material layout — its arrays are gone, it can't be drawn`) }
    return null
  }
  m = new pc.Mesh(gfx().device)
  m.__sem = {}
  for (const [name, a] of Object.entries(geo.attributes)) {
    if (a.isInstancedBufferAttribute || !layout.semantics[name]) continue
    m.__sem[name] = layout.semantics[name]
    m.setVertexStream(layout.semantics[name], a.array, a.itemSize, a.count, DTYPE(a.array), a.normalized)
  }
  if (geo.index) m.setIndices(geo.index.array as Uint16Array)
  m.update(pc.PRIMITIVE_TRIANGLES)
  geo.gpu.set(key, m)
  return m
}

// ------------------------------------------------------------------------------------------------- cameras
export class Camera extends Object3D {
  readonly isCamera = true
  override type = 'Camera'
  readonly matrixWorldInverse = new Matrix4()
  readonly projectionMatrix = new Matrix4()
  readonly projectionMatrixInverse = new Matrix4()
  /** (three's reversed depth: never here) */
  readonly reversedDepth = false
  near = 0.1
  far = 2000
  override updateMatrixWorld(force = false): void { super.updateMatrixWorld(force); this.matrixWorldInverse.copy(this.matrixWorld).invert() }
  override updateWorldMatrix(p: boolean, c: boolean): void { super.updateWorldMatrix(p, c); this.matrixWorldInverse.copy(this.matrixWorld).invert() }
  /** The view direction (−z). */
  override getWorldDirection(t: Vector3): Vector3 {
    this.updateWorldMatrix(true, false)
    const e = this.matrixWorld.elements
    return t.set(-e[8], -e[9], -e[10]).normalize()
  }
  updateProjectionMatrix(): void {}
}

export class PerspectiveCamera extends Camera {
  readonly isPerspectiveCamera = true
  override type = 'PerspectiveCamera'
  zoom = 1
  constructor(public fov = 50, public aspect = 1, near = 0.1, far = 2000) {
    super()
    this.near = near
    this.far = far
    this.updateProjectionMatrix()
  }
  override updateProjectionMatrix(): void {
    const top = (this.near * Math.tan((Math.PI / 180) * 0.5 * this.fov)) / this.zoom, h = 2 * top, w = this.aspect * h
    this.projectionMatrix.makePerspective(-0.5 * w, 0.5 * w, top, top - h, this.near, this.far)
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert()
  }
}

export class OrthographicCamera extends Camera {
  readonly isOrthographicCamera = true
  override type = 'OrthographicCamera'
  constructor(public left = -1, public right = 1, public top = 1, public bottom = -1, near = 0.1, far = 2000) {
    super()
    this.near = near
    this.far = far
    this.updateProjectionMatrix()
  }
  override updateProjectionMatrix(): void {
    this.projectionMatrix.makeOrthographic(this.left, this.right, this.top, this.bottom, this.near, this.far)
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert()
  }
}

// ------------------------------------------------------------------------------------------------- the warm-up
/**
 * THE WARM-UP (2026-11-08 — the PERF MARKS drive, docs/PERF.md "first sight"): PlayCanvas makes a material's shader, and
 * WebGPU its pipeline (a driver compile), the first time something with it is DRAWN — 30–60 ms each, so every new kind
 * of thing coming into view (a place's props, a landmark, a rock set) was a stall: the "sudden drops" at places. The
 * port's `compileAsync` did nothing. Now every mesh in the main scene — shown, hidden, out of view — is warmed once
 * per material layout (the pipeline's key: the shader variant and the vertex format), 2 a frame: a throwaway mesh
 * instance sharing its mesh, material and instancing buffer, drawn by a warm camera into the SAME target as the main
 * camera (the same formats, the same MSAA: the same pipeline) through a 1-pixel viewport just before it — the main
 * camera's clear wipes it. Nothing on screen changes; the compile happens at a time of our choosing, 2 at a time.
 */
const warmed = new WeakSet<object>()
const warmNode = new pc.GraphNode('oth-warm')
let warmLayer: pc.Layer | null = null
let warmMis: pc.MeshInstance[] = []
/** How many material layouts a frame warms; and how many wait (the harness / compileAsync). */
/** hidden: the hidden meshes not yet made (the sync's HIDDEN_MS a frame — compileAsync waits for them too). */
export const warm = { perFrame: 2, pending: 0, hidden: 0, total: 0, /** (WebGPU) pipelines being compiled off the thread now */ inflight: 0, /** (the loading) warm only what will be seen */ onlyVisible: false, /** (asyncDraws) the pipelines the loading must wait for, compiling */ needed: 0, /** (the loading: the hidden meshes made as fast as can be — nothing shows) ms a frame; null: HIDDEN_MS */ hiddenMs: null as number | null, /** (WebGL2, parallel link) the most programs linking at once — linkCap (?linkcap=N; none by default) */ maxLinking: linkCap(), /** (the loading, main.ts) the GPU process let catch up — gpuBehind; off in play, where the GPU running a frame behind is ordinary */ catchUp: false, get layer(): pc.Layer { return warmLayerOf() }, get count(): number { return warmMis.length } }
/**
 * THE PROGRAMS LINKING AT ONCE (2026-12-15): ?linkcap=N — no more than N handed to the driver while earlier ones still
 * link. Tried as the default (6) against the warm-up's waits; the link fence (fenceLinks) is what ended them, and the
 * cap only made the warm-up slow (0.5 → 7.8 s — _warmlog): no cap by default.
 */
function linkCap(): number { const v = Number(urlParams().get('linkcap') ?? 0); return v > 0 ? v : Infinity }
function warmLayerOf(): pc.Layer {
  if (!warmLayer) {
    warmLayer = new pc.Layer({ name: 'oth-warm', opaqueSortMode: pc.SORTMODE_NONE, transparentSortMode: pc.SORTMODE_NONE })
    gfx().app.scene.layers.push(warmLayer)
    installParallelWarm()
  }
  return warmLayer
}
/**
 * WebGPU: the warm draws COMPILE OFF THE THREAD. PlayCanvas makes a pipeline with the blocking createRenderPipeline —
 * the GPU process compiles it there and then, and every command after waits (a big shader: ~1 s; measured at the
 * crossing). In the warm layer the draw is replaced: the pipeline PlayCanvas would make is described as it would
 * describe it, handed to createRenderPipelineAsync (Dawn compiles it on a worker) and kept alive; nothing is drawn and
 * PlayCanvas caches nothing. When the real draw asks for the same pipeline, Dawn finds the finished one (it shares
 * identical pipelines) — no stall. WebGL2 keeps the plain warm draw (its compile is the driver's).
 */
let asyncWarm = false
/** (asyncDraws) on while its function runs; the draws it skipped; the device fit for it (WebGPU) */
let asyncMode = false, skipped = 0, asyncOk = false
/** (?asyncdraws=0: the blocking way — the A/B) */
const noAsyncDraws = urlParams().get('asyncdraws') === '0'
/**
 * WebGPU: DRAWS THAT NEVER COMPILE THE BLOCKING WAY (2026-11-28, the loading pass) — for the passes drawn into their
 * own targets (GroundCache's bake, Grass's field), never warmed by the warm layer: their first draw made a 117 KB
 * shader's pipeline the blocking way — 1 s alone, 4 s among the load's other compiles, every frame and every other
 * compile queued behind it. Inside `fn` a pipeline not made yet is begun off the thread and its draw skipped (the
 * loading waits for it — warm.needed). Returns how many draws were skipped: the caller draws again later.
 * WebGL2: `fn` as it is, 0.
 */
export function asyncDraws(fn: () => void): number {
  installAsyncWarm()
  if (noAsyncDraws) { fn(); return 0 }
  if (!asyncOk) {
    // WebGL2 (2026-12-15 — the monitor: a 4 GB HD 620 laptop "Page Unresponsive" at "your car"; loadprofile.mjs: one
    // 5.7 s frame at a 4× slower CPU, 5.15 s of it PlayCanvas's finalize — the grass field's and the ground cache's
    // programs LINKED THE BLOCKING WAY in their first bake, ~20 KB fragment shaders each). With
    // KHR_parallel_shader_compile their shaders set async here, as the warm layer's (installParallelWarm): a draw whose
    // program is still linking is skipped and counted — the caller bakes again at its next update, as on WebGPU.
    installParallelWarm()
    if (!parallelOk) { fn(); return 0 }
    // (the GPU process still busy with what was handed over: the pass waits a frame or two — gpuBehind)
    if (gpuBehind()) return 1
    const dev = gfx().device as unknown as { shader: { ready: boolean; failed: boolean; impl: { isLinked(d: unknown): boolean } } | null; shaderValid?: boolean; draw: (...a: unknown[]) => void; setShader: (s: unknown, a?: boolean) => void }
    const draw = dev.draw
    let n = 0, first = false
    glAsync = true
    dev.draw = function (this: unknown, ...a: unknown[]) {
      const was = !!dev.shader && !dev.shader.ready
      draw.apply(dev, a)
      if (dev.shader && !dev.shader.ready && !dev.shader.failed && dev.shaderValid === false) { n++; glLinking.add(dev.shader) }
      else if (was && dev.shader?.ready) first = true
    }
    try { fn() } finally {
      dev.draw = draw
      glAsync = false
      // (the shader left set by a skipped draw unset: a later draw with the same one must not find it marked invalid)
      dev.setShader(null)
    }
    // (a program's FIRST real draw — on ANGLE / D3D11 its real compile: a fence now, so the rest of this frame (the
    //  scene's hidden meshes, their uploads) waits for it as the next frame's would — gpuBehind)
    if (first) gpuFenceNow()
    glPrune()
    return n
  }
  asyncMode = true
  skipped = 0
  try { fn() } finally { asyncMode = false }
  return skipped
}
const keepAlive: unknown[] = []
export function installAsyncWarm(): void {
  if (asyncWarm) return
  asyncWarm = true
  const G = gfx()
  type Dev = { wgpu?: GPUDevice; draw: (...a: unknown[]) => void; renderPipeline: { get: (...a: unknown[]) => unknown; cache: Map<number, { pipeline: unknown }[]> }; shader: { ready: boolean; failed: boolean } | null; vertexBuffers: ({ format: unknown } | undefined)[]; renderTarget: unknown; bindGroupFormats: unknown; blendState: unknown; depthState: unknown; cullMode: unknown; stencilEnabled: unknown; stencilFront: unknown; stencilBack: unknown; frontFace: unknown; alphaToCoverage: unknown; clearVertexBuffer: () => void }
  const dev = G.device as unknown as Dev
  const wgpu = dev.wgpu
  if (!wgpu) return
  let warming = false
  G.app.scene.on('prerender:layer', (_c: unknown, layer: pc.Layer) => { warming = layer === warmLayer })
  G.app.scene.on('postrender:layer', () => { warming = false })
  const draw = dev.draw.bind(dev), rp = dev.renderPipeline
  asyncOk = true
  // THE PIPELINES COMPILING (2026-11-28, the loading pass): PlayCanvas's own cache entry for each, KEPT while Dawn
  // compiles and FILLED with the pipeline when it's done. (It was deleted, "the real draw finds Dawn's" — it didn't:
  // the real draw made the same pipeline again the blocking way.) A real draw whose pipeline is still compiling is
  // skipped that frame — never blocked on it.
  type Entry = { pipeline: unknown }
  const pending = new Set<Entry>()
  /** The pipeline this draw needs: made ('ready'), compiling ('pending'), or not yet — then PlayCanvas's empty entry
   *  for it and the description it would have made it from (nothing compiled here). */
  const probe = (primitive: unknown, indexBuffer: { format: unknown } | undefined): 'ready' | 'pending' | { desc: GPURenderPipelineDescriptor; entry: Entry | null } => {
    const sync = wgpu.createRenderPipeline
    let desc: GPURenderPipelineDescriptor | null = null, got: unknown
    ;(wgpu as unknown as { createRenderPipeline: unknown }).createRenderPipeline = (d: GPURenderPipelineDescriptor) => { desc = d; return null }
    try {
      const vb0 = dev.vertexBuffers[0], vb1 = dev.vertexBuffers[1]
      got = rp.get(primitive, vb0?.format, vb1?.format, indexBuffer?.format, dev.shader, dev.renderTarget, dev.bindGroupFormats, dev.blendState, dev.depthState, dev.cullMode, dev.stencilEnabled, dev.stencilFront, dev.stencilBack, dev.frontFace, dev.alphaToCoverage)
    } finally { (wgpu as unknown as { createRenderPipeline: unknown }).createRenderPipeline = sync }
    if (got) return 'ready'
    if (!desc) return 'pending'
    let entry: Entry | null = null
    for (const list of rp.cache.values()) { const e = list.find((q) => q.pipeline === null && !pending.has(q)); if (e) { entry = e; break } }
    return { desc, entry }
  }
  const forget = (entry: Entry | null) => { if (entry) for (const [h, list] of rp.cache) { const i = list.indexOf(entry); if (i >= 0) { list.splice(i, 1); if (!list.length) rp.cache.delete(h) } } }
  /** Compiled off the thread; PlayCanvas's entry filled when it's done. `needed`: the loading waits for it. */
  const compile = (desc: GPURenderPipelineDescriptor, entry: Entry | null, needed: boolean) => {
    if (entry) pending.add(entry)
    warm.inflight++
    if (needed) warm.needed++
    const end = () => { warm.inflight--; if (needed) warm.needed-- }
    wgpu.createRenderPipelineAsync(desc).then((p) => {
      keepAlive.push(p)
      if (entry) { entry.pipeline = p; pending.delete(entry) }
      end()
    }, () => {
      // (failed: the entry gone — the real draw makes it the plain way, and reports what's wrong)
      forget(entry)
      if (entry) pending.delete(entry)
      end()
    })
  }
  dev.draw = (primitive: unknown, ib?: unknown, ...rest: unknown[]) => {
    const indexBuffer = ib as { format: unknown } | undefined
    const last = rest[3] ?? true
    if (!warming) {
      // (asyncDraws: not made yet → begun off the thread, the draw skipped; compiling → skipped. Otherwise only a
      //  draw whose pipeline is compiling is skipped — one not made at all is made here, the plain way)
      if ((asyncMode || pending.size) && dev.shader?.ready && !dev.shader.failed) {
        const r = probe(primitive, indexBuffer)
        if (r !== 'ready') {
          if (r === 'pending' || asyncMode) {
            if (r !== 'pending') compile(r.desc, r.entry, true)
            skipped++
            if (last) dev.clearVertexBuffer()
            return
          }
          forget(r.entry)
        }
      }
      draw(primitive, indexBuffer, ...rest)
      return
    }
    if (dev.shader?.ready && !dev.shader.failed) {
      const r = probe(primitive, indexBuffer)
      if (r !== 'ready' && r !== 'pending') compile(r.desc, r.entry, false)
    }
    if (last) dev.clearVertexBuffer()
  }
}

/** (each main-scene sync) last frame's throwaways gone */
function warmBegin(): void {
  warmFresh = []
  glPrune()
  if (!warmMis.length) return
  // (WebGL2's parallel link: a warm draw whose program is still linking is kept — drawn again next frame, skipped till
  //  it's ready; 300 frames at most, then the real draw finishes it)
  const keep: pc.MeshInstance[] = [], drop: pc.MeshInstance[] = []
  // (and never one whose mesh is gone — 2026-12-14, the user's video: a thing's geometry disposed while its warm draw
  //  waited for the link drew a destroyed mesh — PlayCanvas's "reading 'impl'" thrown in the render, every frame for
  //  the 300, the picture held 2 s while the game ran on: "the camera got stuck")
  for (const mi of warmMis) (parallelOk && mi.mesh?.vertexBuffer && linking(mi) && (warmAge.get(mi) ?? 0) < 300 ? keep : drop).push(mi)
  for (const mi of keep) warmAge.set(mi, (warmAge.get(mi) ?? 0) + 1)
  if (drop.length) { warmLayerOf().removeMeshInstances(drop); for (const mi of drop) mi.destroy() }
  warmMis = keep
}
/** the warm instances added this frame (the kept ones already in the layer) */
let warmFresh: pc.MeshInstance[] = []
const warmAge = new WeakMap<pc.MeshInstance, number>()
/** a warm instance whose program the driver is still linking */
function linking(mi: pc.MeshInstance): boolean {
  const c = (mi as unknown as { _shaderCache?: Map<number, { shader?: { ready: boolean; failed: boolean } }> })._shaderCache
  if (c) for (const si of c.values()) if (si.shader && !si.shader.ready && !si.shader.failed) return true
  return false
}
/**
 * WebGL2: THE WARM DRAWS LINK OFF THE THREAD (2026-12-14 — the freeze recorder: 480 and 600 ms frames driving toward a
 * garage, each ONE program linked — 18–25 KB fragment shaders — blocking the main thread on the warm draw. PlayCanvas
 * always sets a shader with asyncCompile false, though the device has KHR_parallel_shader_compile). In the warm layer
 * the shader is set async: the driver compiles and links on its own thread, the draw is skipped till it's linked (the
 * instance kept — warmBegin), and the real draw then finds it ready. ?parlink=0: the blocking way (the A/B).
 */
let parallelOk = false, parallelTried = false
/** (asyncDraws, WebGL2) on while its passes draw: their shaders set async */
let glAsync = false
/** (asyncDraws, WebGL2) the programs its skipped draws wait for */
const glLinking = new Set<{ ready: boolean; failed: boolean; impl: { isLinked(d: unknown): boolean } }>()
/** (each main sync, and after asyncDraws) the loading waits for them, as for WebGPU's (warm.needed / inflight —
 *  WebGL2: neither touched by anything else): out of the list once the driver has linked it (its next draw finishes it
 *  at once) — not only when a draw has finished it: nothing may draw it again while the loading waits */
function glPrune(): void {
  if (!glLinking.size) return
  const dev = gfx().device
  for (const sh of glLinking) if (sh.ready || sh.failed || sh.impl.isLinked(dev)) glLinking.delete(sh)
  warm.needed = warm.inflight = glLinking.size
}
/**
 * LINKED — AND THE DRIVER CAUGHT UP (2026-12-15, _shaderwait on ANGLE / D3D11): COMPLETION_STATUS_KHR says yes before
 * the GPU process is done with a program — the first query of what's in it (PlayCanvas's finalize: its attributes, its
 * uniforms) then held the main thread 2.3–3.2 s, on the async paths too. Given 1.5 s more those waits were gone. So, a
 * FENCE: put in the first time the program reads linked, and the program ready only once the fence has passed — the GPU
 * process has worked through everything before it (getSyncParameter never waits). ?linkfence=0: as PlayCanvas has it.
 */
/**
 * THE GPU PROCESS LET CATCH UP (2026-12-15, _shaderwait at a 4× slower CPU: one 2.6 MB vertex buffer's upload held the
 * main thread 5.9 s in the warm-up, right after the ground cache's and the grass field's 45–49 KB programs were first
 * DRAWN). On ANGLE / D3D11 a big program's real compile comes at its first draw, in the GPU process, after it reads
 * linked; the draw never waits, but the next upload or query does — behind all of it. So a bake pass that draws a
 * program for the first time (asyncDraws) puts in a fence, and till it has passed no hidden mesh is made (no upload)
 * and no bake pass draws. What's in view is made at once as ever; the warm-up's own draws are not held (held, it took
 * 8 s, not 0.5 — _warmlog). WHILE LOADING ONLY (warm.catchUp — main.ts): in play the passes must keep up with the car.
 * WebGL2 with parallel linking only; ?gpucatch=0: as before.
 */
let gpuFence: WebGLSync | null = null, gpuFenceOn = false
function gpuBehind(): boolean {
  if (!warm.catchUp) { gpuDrop(); return false }
  if (!parallelOk || !gpuFenceOn || !gpuFence) return false
  const gl = (gfx().device as unknown as { gl: WebGL2RenderingContext }).gl
  if (gl.getSyncParameter(gpuFence, gl.SYNC_STATUS) !== gl.SIGNALED) return true
  gl.deleteSync(gpuFence)
  gpuFence = null
  return false
}
/** (catch-up off: the fence left over gone) */
function gpuDrop(): void {
  if (!gpuFence) return
  ;(gfx().device as unknown as { gl: WebGL2RenderingContext }).gl.deleteSync(gpuFence)
  gpuFence = null
}
function gpuFenceNow(): void {
  if (!gpuFenceOn || !warm.catchUp || gpuFence) return
  const gl = (gfx().device as unknown as { gl: WebGL2RenderingContext }).gl
  gpuFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
}
let fenced = false
function fenceLinks(shader: unknown): void {
  fenced = true
  if (urlParams().get('linkfence') === '0') return
  const impl = (shader as { impl?: object }).impl
  if (!impl) { fenced = false; return }
  type Impl = { isLinked(d: unknown): boolean; __fence?: WebGLSync | null }
  const proto = Object.getPrototypeOf(impl) as Impl
  const linked = proto.isLinked
  proto.isLinked = function (this: Impl, d: unknown): boolean {
    if (!linked.call(this, d)) return false
    if (this.__fence === null) return true
    const gl = (d as { gl: WebGL2RenderingContext }).gl
    if (this.__fence === undefined) { this.__fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!this.__fence) { this.__fence = null; return true } return false }
    if (gl.getSyncParameter(this.__fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false
    gl.deleteSync(this.__fence)
    this.__fence = null
    return true
  }
}
function installParallelWarm(): void {
  if (parallelTried) return
  parallelTried = true
  const G = gfx()
  type Dev = { wgpu?: unknown; extParallelShaderCompile?: unknown; setShader: (s: unknown, a?: boolean) => void }
  const dev = G.device as unknown as Dev
  if (dev.wgpu || !dev.extParallelShaderCompile || urlParams().get('parlink') === '0') return
  // (THE WORLD'S OWN DRAWS TOO — 2026-12-15, _shaderwait: a 76 KB program's first draw in the world layer held the main
  //  thread 3.0 s at its link, behind the title, on this laptop's RTX. As on WebGPU: a world draw whose program is still
  //  linking is skipped that frame, never waited on — drawn the frame it's ready. The bakes draw their own scenes, each
  //  its own layer: those still wait — a bake skipped would be a bake missing. ?worldasync=0: only the warm layer's.)
  const worldToo = urlParams().get('worldasync') !== '0'
  let warming = false
  G.app.scene.on('prerender:layer', (_c: unknown, layer: pc.Layer) => { warming = layer === warmLayer || (worldToo && layer === G.world) })
  G.app.scene.on('postrender:layer', () => {
    // (the shader left set by a skipped draw unset: a later draw with the same one must not find it marked invalid)
    if (warming) dev.setShader(null)
    warming = false
  })
  const set = dev.setShader.bind(dev)
  dev.setShader = (s: unknown, a = false) => { if (s && !fenced) fenceLinks(s); set(s, a || warming || glAsync) }
  gpuFenceOn = urlParams().get('gpucatch') !== '0'
  parallelOk = true
}

// ------------------------------------------------------------------------------------------------- the scene
export class Scene extends Object3D {
  readonly isScene = true
  override type = 'Scene'
  background: { r: number; g: number; b: number } | null = null
  /** its PlayCanvas layer (the first scene made: the world layer; others their own) */
  readonly layer: pc.Layer
  private readonly inLayer = new Set<Mesh>()
  private frame = 0
  /** the graph's version at the last sync (sceneGraph) */
  private graphVer = -1
  /** this render's counts (the HUD); walked / skipped: the nodes the last sync walked, the hidden subtrees it skipped */
  readonly info = { calls: 0, triangles: 0, walked: 0, skipped: 0 }

  /** aside: a pass's own scene even if made before the world's (earlyShaders.ts) — never the world layer */
  constructor(aside = false) {
    super()
    const G = gfx()
    if (!aside && !scenes.some((s) => s.layer === G.world)) this.layer = G.world
    else {
      this.layer = new pc.Layer({ name: `oth-scene-${this.id}`, opaqueSortMode: pc.SORTMODE_MANUAL, transparentSortMode: pc.SORTMODE_MANUAL })
      G.app.scene.layers.push(this.layer)
    }
    scenes.push(this)
  }

  /** World matrices, visibility, layer membership, the GPU side, the draw order, the materials' own uniforms. */
  sync(camPos: Vector3): void {
    this.frame++
    this.updateMatrixWorld()
    const id = ++syncs, add: pc.MeshInstance[] = []
    let calls = 0, tris = 0, walked = 0, skipped = 0
    // (SETTLED HIDDEN SUBTREES — 2026-12-13, the 4 GB Chromebook: of ~1 070 nodes ~700 are hidden meshes (LODs, far
    //  kit, a whole hidden world) walked every frame for nothing. While nothing has been added, removed or disposed since
    //  the last sync (sceneGraph), a hidden subtree found made, warmed and in this layer last time is skipped — its
    //  meshes' instances stay hidden as they were; the sweep for what left is skipped too: nothing can have. Any change:
    //  the whole walk, as before. ?skiphid=0: never skipped.)
    const skipOk = SKIP_HIDDEN && this.graphVer === sceneGraph.ver
    this.graphVer = sceneGraph.ver
    const gv = sceneGraph.ver
    // (the warm-up: the main scene only — the bakes' scenes draw at load)
    const main = this.layer === gfx().world
    let left = main ? warm.perFrame : 0, pending = 0, hidSpent = 0, hidWait = 0
    if (main) {
      warmBegin()
      // (WebGL2's parallel link: no more handed to the driver while maxLinking are still linking — warmBegin kept
      //  only those in warmMis)
      if (parallelOk) left = Math.min(left, Math.max(0, warm.maxLinking - warmMis.length))
      // (… and no hidden mesh's buffers while the GPU process is behind a bake's new program — gpuBehind)
      if (gpuBehind()) hidSpent = Infinity
    }
    const tryWarm = (o: Mesh, v: boolean, wv: boolean) => {
      // (the loading: only what would be seen once the scene is shown — the rest warmed after, in the background)
      if (warm.onlyVisible && !wv) return
      const pk = o.pick
      if (pk) { if (pk.warm) return; if (warmed.has(pk.entry)) { pk.warm = true; return } }
      if (left <= 0) { pending++; return }
      // (a hidden mesh never made: made here within the same HIDDEN_MS a frame as below — unbudgeted, every mesh of a
      //  world joined hidden whose material was warmed already was made here in its first frame)
      let g = o.gpu
      if (!g && !v) {
        if (hidSpent >= (warm.hiddenMs ?? HIDDEN_MS)) { hidWait++; return }
        const t = performance.now()
        g = prepare(o)
        hidSpent += performance.now() - t
      } else g ??= prepare(o)
      if (!g || !o.pick || warmed.has(o.pick.entry)) return
      warmed.add(o.pick.entry)
      warm.total++
      left--
      const pe = o.pick.entry
      if (pe.pushed !== id) { pe.pushed = id; (o.material as ShaderMaterial).pushUniforms(pe) }
      const mi = new pc.MeshInstance(g.pcMesh, pe.m, warmNode)
      if (g.vb) { mi.setInstancing(g.vb, false); mi.instancingCount = 1 }
      mi.cull = false
      warmMis.push(mi)
      warmFresh.push(mi)
    }
    /** walks o; true when o is hidden and everything under it settled (made, warmed, in this layer) */
    const walk = (o: Object3D, vis: boolean, wvis = true): boolean => {
      const v = vis && o.visible
      if (!v && skipOk && o._settled === gv) { skipped++; return true }
      walked++
      // (shown: its stamp gone — hidden again with the graph unchanged, it is walked, its instances hidden again)
      if (v) o._settled = -1
      // (wv: as v, but the scene's own root counted shown — a scene hidden for its warm-up: what will be seen)
      const wv = wvis && (o === this || o.visible)
      let settled = !v
      if (o instanceof Mesh) {
        if (main) tryWarm(o, v, wv)
        // (hidden, already made, nothing disposed: only kept hidden — made ready again the frame it shows)
        if (!v && o.gpu && o.layer === this.layer && this.inLayer.has(o) && !o.geometry.disposed && !(o.material as ShaderMaterial).disposed) {
          o.seen = id
          o.gpu.mi.visible = false
          // (warmed: the main scene's meshes their pipeline compiled — a hidden one not yet is walked till it is)
          settled = !main || !o.pick || !!o.pick.warm
          const ch = o.children
          for (let i = 0; i < ch.length; i++) if (!walk(ch[i], v, wv)) settled = false
          if (settled) o._settled = gv
          return settled
        }
        settled = false   // (made this frame, or shown: not settled)
        // (HIDDEN AND NEVER MADE — a world built behind the play joins the scene hidden for its warm-up
        //  (renderer.compileAsync): its meshes made HIDDEN_MS' worth a frame, not all in its first one — that was the
        //  crossing's build's 690 ms frame, the desert's every vertex buffer written at once (2026-11-18, hitchprof.mjs).
        //  A mesh shown is made at once, as ever: nothing drawn changes.)
        const fresh = !v && !o.gpu
        if (fresh && hidSpent >= (warm.hiddenMs ?? HIDDEN_MS)) {
          hidWait++
          const ch = o.children
          for (let i = 0; i < ch.length; i++) walk(ch[i], v, wv)
          return false
        }
        const t = fresh ? performance.now() : 0
        const g = prepare(o)
        if (fresh) hidSpent += performance.now() - t
        if (g) {
          o.seen = id
          if (!this.inLayer.has(o) || o.layer !== this.layer) { this.inLayer.add(o); o.layer = this.layer; add.push(g.mi) }
          const n = o.instances
          const show = v && o.material.visible && n !== 0
          g.mi.visible = show
          if (show) {
            // the world transform (only when it changed: PlayCanvas re-derives its bounds from it)
            const e = o.matrixWorld.elements, w = g.world
            let same = true
            for (let i = 0; i < 16; i++) if (w[i] !== e[i]) { same = false; break }
            if (!same) {
              w.set(e)
              const node = g.node as unknown as { worldTransform: pc.Mat4; _dirtyLocal: boolean; _dirtyWorld: boolean; _dirtyNormal: boolean; _worldScaleSign: number; _aabbVer: number }
              node.worldTransform.data.set(e)
              node._dirtyLocal = false; node._dirtyWorld = false; node._dirtyNormal = true; node._worldScaleSign = 0; node._aabbVer++
            }
            if (n > 0) g.mi.instancingCount = n
            // culling: a known bounding sphere (instanced: the only bounds there are), else PlayCanvas's own
            const s = o.frustumCulled ? o.cullSphere() : null
            if (n >= 0 || s) {
              if (s && s.radius >= 0) {
                // (in the mesh's OWN space: PlayCanvas carries a custom box through the node's world transform itself
                //  — given in world space it was moved twice, and a mesh placed anywhere but the origin was culled
                //  where it isn't: a player's pond drawn at twice its place, never seen — 2026-11-09)
                const c = s.center, r = s.radius
                // (set only when it changed: PlayCanvas re-derives its bounds from it each time it's set)
                const b = g.box
                if (b[0] !== c.x || b[1] !== c.y || b[2] !== c.z || b[3] !== r) {
                  b[0] = c.x; b[1] = c.y; b[2] = c.z; b[3] = r
                  _aabb.center.set(c.x, c.y, c.z); _aabb.halfExtents.set(r, r, r)
                  g.mi.setCustomAabb(_aabb)
                }
                g.mi.cull = true
              } else { if (!Number.isNaN(g.box[3])) { g.box[3] = NaN; g.mi.setCustomAabb(null) } g.mi.cull = false }
            } else g.mi.cull = o.frustumCulled
            // the draw order: renderOrder, then (opaque) by material, (transparent) far → near
            if (o.material.transparent) {
              const d = Math.min(Math.sqrt(_v.setFromMatrixPosition(o.matrixWorld).distanceToSquared(camPos)), 99999)
              g.mi.drawOrder = o.renderOrder * 1e6 - d * 10
            } else g.mi.drawOrder = o.renderOrder * 1e6 + (o.material.id % 100000)
            const pe = o.pick!.entry
            if (pe.pushed !== id) { pe.pushed = id; (o.material as ShaderMaterial).pushUniforms(pe) }
            calls++
            const ib = g.pcMesh.primitive[0].count
            tris += (ib / 3) * Math.max(1, n)
          }
        }
      }
      const ch = o.children
      for (let i = 0; i < ch.length; i++) if (!walk(ch[i], v, wv)) settled = false
      if (settled) o._settled = gv
      return settled
    }
    walk(this, true)
    if (main) {
      warm.pending = pending; warm.hidden = hidWait
      if (warmFresh.length) warmLayerOf().addMeshInstances(warmFresh)
    }
    if (add.length) this.layer.addMeshInstances(add)
    // (what left the scene: only after a change — skipped subtrees' meshes carry an older mark, and stay)
    if (!skipOk) {
      const gone: pc.MeshInstance[] = []
      for (const m of this.inLayer) if (m.seen !== id) { this.inLayer.delete(m); if (m.gpu) gone.push(m.gpu.mi); m.layer = null }
      if (gone.length) this.layer.removeMeshInstances(gone)
    }
    this.info.calls = calls
    this.info.triangles = tris
    this.info.walked = walked
    this.info.skipped = skipped
  }
}
const scenes: Scene[] = []
/** The hidden meshes' making a frame, ms (each sync): a world joined hidden is made over frames. */
const HIDDEN_MS = 2
/** settled hidden subtrees skipped by the walk (?skiphid=0: never) */
const SKIP_HIDDEN = typeof location === 'undefined' || urlParams().get('skiphid') !== '0'
/** every sync, numbered (any scene): what it met and what it pushed carry its number — no sets made a frame */
let syncs = 0

const _v = new Vector3(), _p = new Vector3(), _s = new Vector3(), _t = new Vector3(), _x = new Vector3(1, 0, 0), _y = new Vector3(0, 1, 0), _z = new Vector3(0, 0, 1)
const _q = new Quaternion(), _m = new Matrix4(), _e = new Euler(), _b = new Box3(), _ident = new Matrix4()
const _aabb = new pc.BoundingBox()
