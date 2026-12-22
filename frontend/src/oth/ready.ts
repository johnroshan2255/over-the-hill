/**
 * THE MAP SHIPPED PREPARED (2026-12-22 — the user: "even on a Chromebook I need to load the game in 5 seconds"): every
 * new player's machine worked the same ground out from the downloaded grids — 6 s of the map's worker on a Mac, 16–23
 * on a laptop, more on a Chromebook. The BUILD does it now, once (vite.config.ts readyMap → scripts/oth/ready.mjs), and
 * the answer is the download, in the raw grids' place: `ready.<version>.pk`, the version a hash of the code and the
 * map's files (`virtual:prep-version`) — never out of date. What's quick to make from it is made on the player's machine
 * (mapPrep.fromKept: the heights as floats, the normals, the roads' and the shores' fields, the water, the pyramid).
 *
 * The dev server, a URL switch that changes the ground, a file missing: the raw grids and prepareMap, as ever — the
 * same bits (`npm run test:ready`). `?ready=0`: the A/B.
 *
 * The file: 'OHRD' · u32 the header's length · the header (JSON: the map's data, each section's shape) · the sections,
 * each gzipped (the browser unpacks them side by side). A section, by kind:
 *   u16  a height grid: pack.ts's plane predictor, zig-zagged, high bytes then low;
 *   u8   a grid of channels, each by the predictor that packs it smallest (0 none, 1 left, 2 plane, 3 median edge);
 *   b32  32-bit words: each less the one before, by byte planes;   raw  as it is;
 *   raw  the bytes as they are (the ways' atlas, the woods' rows, the finer heights: each its own planes first)
 */
import { fineOf } from './mapPrep'
import type { MapMeta } from './MapData'
import type { KeptPrep } from './prepCache'
import type { Plans } from './plans'
import { PER, TS, type WayAtlas } from './ways'

type Kind = 'u16' | 'u8' | 'b32' | 'raw'
interface Section { n: string; k: Kind; w: number; h: number; ch: number; p?: number[]; t?: 'f' | 'u' | 'i' | 's'; len: number }
interface Header { meta: MapMeta; courts: unknown[]; vales: unknown[]; sheets: number; lvBox: number; lvFar: number; way: { tiles: number } | null; s: Section[] }

const zig = (d: number) => (d >= 0 ? d * 2 : -d * 2 - 1)
const med = (a: number, b: number, c: number) => (a > b ? (c >= a ? b : c <= b ? a : a + b - c) : c >= b ? a : c <= a ? b : a + b - c)

// ------------------------------------------------------------------------------------------------ made (the build)

function putU16(a: Uint16Array, w: number, h: number): Uint8Array {
  const n = w * h, o = new Uint8Array(2 * n)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, q = j === 0 ? (i === 0 ? 0 : a[k - 1]) : i === 0 ? a[k - w] : a[k - 1] + a[k - w] - a[k - w - 1]
    const z = zig(((a[k] - q) << 16) >> 16)
    o[k] = z >> 8; o[n + k] = z & 255
  }
  return o
}
function putU8(a: Uint8Array, w: number, h: number, ch: number, c: number, p: number): Uint8Array {
  const o = new Uint8Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, at = (x: number) => a[x * ch + c]
    const L = i ? at(k - 1) : j ? at(k - w) : 0, U = j ? at(k - w) : L, C = i && j ? at(k - w - 1) : U
    o[k] = p === 0 ? at(k) : zig(((at(k) - (p === 1 ? L : p === 2 ? L + U - C : med(L, U, C))) << 24) >> 24)
  }
  return o
}
const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
function putB32(a: ArrayBufferView): Uint8Array {
  const u = new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2), n = u.length, o = new Uint8Array(4 * n)
  for (let k = 0; k < n; k++) { const d = (u[k] - (k ? u[k - 1] : 0)) >>> 0; o[k] = d >>> 24; o[n + k] = d >>> 16; o[2 * n + k] = d >>> 8; o[3 * n + k] = d }
  return o
}
/** The ways' atlas (ways.ts WayAtlas: pairs of halves), tile by tile: each half's bits against the median of its left, its
 *  upper and the plane of the three, byte planes. */
const wayAt = (aw: number, t: number, q: number, c: number) => ((Math.floor(t / PER) * TS + Math.floor(q / TS)) * aw + (t % PER) * TS + (q % TS)) * 2 + c
function putWay(A: WayAtlas, tiles: number): Uint8Array {
  const N = TS * TS, n = tiles * N, o = new Uint8Array(4 * n), d = A.data
  for (let c = 0; c < 2; c++) for (let t = 0; t < tiles; t++) for (let q = 0; q < N; q++) {
    const i = q % TS, j = (q - i) / TS, at = (p: number) => d[wayAt(A.aw, t, p, c)]
    const L = i ? at(q - 1) : j ? at(q - TS) : 0, U = j ? at(q - TS) : L, C = i && j ? at(q - TS - 1) : U
    const z = zig(((at(q) - med(L, U, C)) << 16) >> 16), k = t * N + q + c * 2 * n
    o[k] = z >> 8; o[n + k] = z
  }
  return o
}

/** What the game never reads of the map's data once the ground is made. */
function slim(meta: MapMeta): MapMeta {
  const m = { ...meta, outland: meta.outland && { ...meta.outland } } as MapMeta
  delete m.trailsOrig
  if (m.outland) { delete m.outland.knollsAt; delete m.outland.knollCells; delete m.outland.wardensAt }
  return m
}

/** Pack a preparation. `gz`: the packer's gzip (node's, at its best; `quick`: only to see which predictor does best). */
export function packReady(k: KeptPrep, gz: (u: Uint8Array, quick?: boolean) => Uint8Array): Uint8Array {
  const s: Section[] = [], body: Uint8Array[] = []
  const add = (x: Omit<Section, 'len'>, b: Uint8Array[]) => { const z = b.map((u) => gz(u)), one = z.reduce((q, v) => q + v.length, 0); s.push({ ...x, len: one }); body.push(...z) }
  const u8 = (n: string, a: Uint8Array, w: number, h: number) => {
    const ch = a.length / (w * h)
    for (let c = 0; c < ch; c++) {
      const tried = [0, 1, 2, 3].map((p) => { const b = putU8(a, w, h, ch, c, p); return { p, b, z: gz(b, true).length } }).sort((x, y) => x.z - y.z)[0]
      add({ n: `${n}.${c}`, k: 'u8', w, h, ch, p: [tried.p] }, [tried.b])
    }
  }
  // (small steps, most of them none: two byte planes)
  const s16 = (n: string, a: Int16Array) => { const o = new Uint8Array(a.length * 2); for (let i = 0; i < a.length; i++) { const z = zig(a[i]); o[i] = z >> 8; o[a.length + i] = z }; add({ n, k: 'raw', w: a.length, h: 1, ch: 1 }, [o]) }
  const I = k.meta.inner.n, F = k.meta.far.n, M = k.meta.mask.n
  add({ n: 'innerRaw', k: 'u16', w: I, h: I, ch: 1 }, [putU16(k.innerRaw, I, I)])
  add({ n: 'farRaw', k: 'u16', w: F, h: F, ch: 1 }, [putU16(k.farRaw, F, F)])
  s16('fine', fineOf(k.innerH, k.innerRaw, k.meta.inner))
  u8('mask', k.mask, M, M); u8('trail', k.trail, I, I); u8('mud', k.mud, M, M); u8('orock', k.orock, F, F)
  if (k.odry) u8('odry', k.odry, F, F)
  // (the arrays in the map's own data — placeDry, placeMud, keptMask's pieces …: each a section, its place in the JSON marked)
  let kept = 0
  const pull = (o: unknown): unknown => {
    if (ArrayBuffer.isView(o)) {
      const n = `meta${kept++}`
      if (!(o instanceof Uint8Array)) throw new Error(`the map's data holds a ${o.constructor.name}: ready.ts packs only bytes there`)
      if (o.length === M * M) u8(n, o, M, M); else u8(n, o, o.length, 1)
      return { $: n }
    }
    if (Array.isArray(o)) return o.map(pull)
    if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([q, v]) => [q, pull(v)]))
    return o
  }
  const meta = pull(slim(k.meta)) as MapMeta
  const any = (n: string, a: Float32Array | Uint32Array | Int32Array | Int16Array) => {
    const t = a instanceof Float32Array ? 'f' : a instanceof Uint32Array ? 'u' : a instanceof Int32Array ? 'i' : 's'
    const r = bytes(a), b = t === 's' ? null : putB32(a)
    if (b && gz(b).length < gz(r).length) add({ n, k: 'b32', w: a.length, h: 1, ch: 1, t }, [b]); else add({ n, k: 'raw', w: a.length, h: 1, ch: 1, t }, [r])
  }
  const sheets = k.wetSheets ?? []
  sheets.forEach((q, i) => { any(`sheet${i}.pos`, q.pos); any(`sheet${i}.idx`, q.idx); any(`sheet${i}.dep`, q.dep) })
  const lv = (n: string, v: KeptPrep['wetLvBox']) => { if (!v || v instanceof Int8Array) return -1; any(`${n}.idx`, v.idx); any(`${n}.data`, v.data); return v.mp }
  const lvBox = lv('lvBox', k.wetLvBox), lvFar = lv('lvFar', k.wetLvFar)
  const way = k.wayAt, tiles = way ? 1 + way.ix.reduce((m, v, i) => (i % 2 ? m : Math.max(m, v)), -1) : 0
  if (way) { const p = putWay(way, tiles); add({ n: 'way', k: 'raw', w: p.length, h: 1, ch: 1 }, [p]); any('wayIx', way.ix) }
  const head: Header = { meta, courts: k.courts, vales: k.vales, sheets: sheets.length, lvBox, lvFar, way: way ? { tiles } : null, s }
  const h = gz(new TextEncoder().encode(JSON.stringify(head))), out = new Uint8Array(8 + h.length + body.reduce((q, v) => q + v.length, 0))
  out.set([0x4f, 0x48, 0x52, 0x44]); new DataView(out.buffer).setUint32(4, h.length, true)
  out.set(h, 8)
  let o = 8 + h.length
  for (const b of body) { out.set(b, o); o += b.length }
  return out
}

/** Rows of `st` floats, a column at a time, each number's bits against the row before's, byte planes; and back. The same bits. */
function putCols(a: Float32Array, st: number): Uint8Array {
  const v = new Int32Array(a.buffer, a.byteOffset, a.length), n = a.length / st, o = new Uint8Array(a.length * 4)
  for (let c = 0, p = 0; c < st; c++, p += n * 4) {
    let was = 0
    for (let i = 0; i < n; i++) { const q = v[i * st + c], d = zig((q - was) | 0); was = q; o[p + i] = d >>> 24; o[p + n + i] = d >>> 16; o[p + 2 * n + i] = d >>> 8; o[p + 3 * n + i] = d }
  }
  return o
}
function getCols(b: Uint8Array, st: number): Float32Array {
  const len = b.length / 4, n = len / st, v = new Int32Array(len)
  for (let c = 0, p = 0; c < st; c++, p += n * 4) {
    let was = 0
    for (let i = 0; i < n; i++) { const z = (b[p + i] << 24) | (b[p + n + i] << 16) | (b[p + 2 * n + i] << 8) | b[p + 3 * n + i]; was = (was + ((z >>> 1) ^ -(z & 1))) | 0; v[i * st + c] = was }
  }
  return new Float32Array(v.buffer)
}

/** A packed preparation with what's placed on it (plans.ts) added: one more section, at its end. */
export function addPlans(file: Uint8Array, plans: Plans, gz: (u: Uint8Array) => Uint8Array, ungz: (u: Uint8Array) => Uint8Array): Uint8Array {
  const hl = new DataView(file.buffer, file.byteOffset).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(ungz(file.subarray(8, 8 + hl)))) as Header
  const { wardens, woods, scrub, ...rest0 } = plans, body: Uint8Array[] = []
  const add = (n: string, k: Section['k'], w: number, b: Uint8Array, t?: Section['t']) => { const z = gz(b); head.s.push({ n, k, w, h: 1, ch: 1, len: z.length, ...(t ? { t } : {}) }); body.push(z) }
  const js = new TextEncoder().encode(JSON.stringify(rest0))
  add('plans', 'raw', js.length, js)
  if (woods) add('woods', 'raw', woods.length, putCols(woods, 8))
  if (scrub) add('scrub', 'raw', scrub.length, putCols(scrub, 7))
  if (wardens) { add('wplan', 'raw', wardens.plan.length, wardens.plan); add('wrockAt', 'b32', wardens.rockAt.length, putB32(wardens.rockAt), 'u'); add('wrock', 'raw', wardens.rock.length, wardens.rock) }
  const z = new Uint8Array(body.reduce((q, v) => q + v.length, 0))
  let zo = 0
  for (const q of body) { z.set(q, zo); zo += q.length }
  const h = gz(new TextEncoder().encode(JSON.stringify(head))), rest = file.subarray(8 + hl), out = new Uint8Array(8 + h.length + rest.length + z.length)
  out.set(file.subarray(0, 4)); new DataView(out.buffer).setUint32(4, h.length, true)
  out.set(h, 8); out.set(rest, 8 + h.length); out.set(z, 8 + h.length + rest.length)
  return out
}

// ------------------------------------------------------------------------------------------------ read (the game)

const unzip = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())

function getU16(p: Uint8Array, w: number, h: number): Uint16Array {
  const n = w * h, a = new Uint16Array(n)
  for (let i = 0, q = 0; i < w; i++) { const z = (p[i] << 8) | p[n + i]; q += (z >>> 1) ^ -(z & 1); a[i] = q }
  for (let j = 1; j < h; j++) {
    const r = j * w
    let z = (p[r] << 8) | p[n + r], l = (a[r - w] + ((z >>> 1) ^ -(z & 1))) & 65535, c = a[r - w]
    a[r] = l
    for (let k = r + 1; k < r + w; k++) { const u = a[k - w]; z = (p[k] << 8) | p[n + k]; l = (l + u - c + ((z >>> 1) ^ -(z & 1))) & 65535; c = u; a[k] = l }
  }
  return a
}
function getU8(p: Uint8Array, a: Uint8Array, w: number, h: number, ch: number, c: number, f: number): void {
  const s = w * ch
  if (f === 0) { for (let k = 0, o = c; k < p.length; k++, o += ch) a[o] = p[k]; return }
  for (let j = 0; j < h; j++) {
    let o = j * s + c, l = j ? a[o - s] : 0, C = l
    for (let k = j * w; k < j * w + w; k++, o += ch) {
      const u = j ? a[o - s] : l, z = p[k]
      l = ((f === 1 ? l : f === 2 ? l + u - C : med(l, u, C)) + ((z >>> 1) ^ -(z & 1))) & 255
      C = u
      if (!j) C = l
      a[o] = l
    }
  }
}
function getB32(p: Uint8Array): ArrayBuffer {
  const n = p.length >> 2, u = new Uint32Array(n)
  for (let k = 0, q = 0; k < n; k++) { q = (q + ((p[k] << 24) | (p[n + k] << 16) | (p[2 * n + k] << 8) | p[3 * n + k])) >>> 0; u[k] = q }
  return u.buffer
}
function getS16(p: Uint8Array): Int16Array { const n = p.length / 2, o = new Int16Array(n); for (let i = 0; i < n; i++) { const z = (p[i] << 8) | p[n + i]; if (z) o[i] = (z >>> 1) ^ -(z & 1) } return o }
function getWay(p: Uint8Array, tiles: number, ix: Float32Array): WayAtlas {
  const N = TS * TS, n = tiles * N, aw = PER * TS, ah = Math.max(1, Math.ceil(tiles / PER)) * TS, d = new Uint16Array(aw * ah * 2), r = aw * 2
  for (let c = 0; c < 2; c++) for (let t = 0, k = c * 2 * n; t < tiles; t++) for (let j = 0; j < TS; j++) {
    let o = wayAt(aw, t, j * TS, c)
    for (let i = 0; i < TS; i++, k++, o += 2) {
      const L = i ? d[o - 2] : j ? d[o - r] : 0, U = j ? d[o - r] : L, C = i && j ? d[o - r - 2] : U, z = (p[k] << 8) | p[n + k]
      d[o] = med(L, U, C) + ((z >>> 1) ^ -(z & 1))
    }
  }
  return { data: d, aw, ah, ix }
}

/** A shipped preparation read back: what mapPrep.fromKept makes whole. The heights as floats and the fields are its
 *  caller's to make (they come exactly from what's here). */
export async function unpackReady(file: ArrayBuffer): Promise<Omit<KeptPrep, 'key' | 'innerH' | 'farH' | 'fields'> & { plans?: Plans; fine?: Int16Array }> {
  const b = new Uint8Array(file), hl = new DataView(file).getUint32(4, true)
  if (b[0] !== 0x4f || b[1] !== 0x48 || b[2] !== 0x52 || b[3] !== 0x44) throw new Error('not a prepared map')
  const head = JSON.parse(new TextDecoder().decode(await unzip(b.subarray(8, 8 + hl)))) as Header
  const at = new Map<string, unknown>()
  let o = 8 + hl
  await Promise.all(head.s.map(async (q) => {
    const z = b.subarray(o, (o += q.len)), [name, c] = q.n.split('.')
    if (q.k === 'u8') { if (!at.has(name)) at.set(name, new Uint8Array(q.w * q.h * q.ch)) }
    const p = await unzip(z)
    if (q.k === 'u16') at.set(q.n, getU16(p, q.w, q.h))
    else if (q.k === 'u8') getU8(p, at.get(name) as Uint8Array, q.w, q.h, q.ch, Number(c), q.p![0])
    else { const r = q.k === 'b32' ? getB32(p) : (p.buffer as ArrayBuffer); at.set(q.n, q.t === 'f' ? new Float32Array(r) : q.t === 'u' ? new Uint32Array(r) : q.t === 'i' ? new Int32Array(r) : q.t === 's' ? new Int16Array(r) : new Uint8Array(r)) }
  }))
  const g = <T>(n: string) => at.get(n) as T
  const put = (o: unknown): unknown => {
    if (!o || typeof o !== 'object') return o
    const n = (o as { $?: string }).$
    if (n !== undefined) return at.get(n)
    for (const q in o) { const v = (o as Record<string, unknown>)[q]; if (v && typeof v === 'object') (o as Record<string, unknown>)[q] = put(v) }
    return o
  }
  const meta = put(head.meta) as MapMeta
  const lv = (n: string, mp: number) => (mp < 0 ? undefined : { mp, idx: g<Int32Array>(`${n}.idx`), data: g<Int16Array>(`${n}.data`) })
  return {
    plans: at.has('plans') ? { ...(JSON.parse(new TextDecoder().decode(g<Uint8Array>('plans'))) as Plans), ...(at.has('woods') ? { woods: getCols(g<Uint8Array>('woods'), 8), scrub: getCols(g<Uint8Array>('scrub'), 7) } : {}), ...(at.has('wplan') ? { wardens: { plan: g<Uint8Array>('wplan'), rockAt: g<Uint32Array>('wrockAt'), rock: g<Uint8Array>('wrock') } } : {}) } : undefined,
    meta, fine: at.has('fine') ? getS16(g('fine')) : undefined, innerRaw: g('innerRaw'), farRaw: g('farRaw'), mask: g('mask'), trail: g('trail'), mud: g('mud'), orock: g('orock'), odry: g('odry'),
    courts: head.courts, vales: head.vales,
    wetSheets: Array.from({ length: head.sheets }, (_, i) => ({ pos: g<Float32Array>(`sheet${i}.pos`), idx: g<Uint32Array>(`sheet${i}.idx`), dep: g<Float32Array>(`sheet${i}.dep`) })),
    wetLvBox: lv('lvBox', head.lvBox), wetLvFar: lv('lvFar', head.lvFar),
    wayAt: head.way ? getWay(g('way'), head.way.tiles, g('wayIx')) : null,
  }
}
