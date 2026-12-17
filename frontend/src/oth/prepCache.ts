/**
 * THE MAP'S PREPARATION KEPT BETWEEN VISITS (2026-12-06 — the user: "make sure loading is too fast. initial loading"):
 * mapPrep.prepareMap shapes the downloaded ground — the knolls, the peaks, the banks, the narrow ways, the dead ends
 * joined, the beds, the outland's rock: 5.2 s of the map's worker on a PC before the world can be built, ~20 s on a
 * phone's CPU, the same answer every time. Its result is kept in this browser (IndexedDB, in the worker) and used the
 * next time — the shaped heights, the masks, the fields and the map's own data as they came out (71 MB); what's cheap
 * to make from them again (the normals, the road field, the water, the pyramid: ~1 s) isn't kept.
 *
 * Kept by a KEY that is everything the answer depends on: the code (`virtual:prep-version` — every source file under
 * src/ hashed: any edit, a new build, a hot reload), the map's files as downloaded (their bytes hashed), the options
 * (`?courts=0` and the rest) and the leaf. One kept per map (its folder); a new key replaces it. `?prepcache=0`: not
 * used, not kept (the A/B). A device with under 4 GB keeps none (the copy that keeping makes, ~71 MB at once).
 */
import VERSION from 'virtual:prep-version'
import type { MapMeta } from './MapData'

/** What's kept: prepareMap's own result less what's quick to make again — and the outland's rock it made the normals with. */
export interface KeptPrep {
  key: string
  meta: MapMeta
  innerRaw: Uint16Array
  farRaw: Uint16Array
  innerH: Float32Array
  farH: Float32Array
  mask: Uint8Array
  trail: Uint8Array
  mud: Uint8Array
  fields: { n: number; track: Float32Array; river: Float32Array }
  orock: Uint8Array
  /** (mapPrep.outlandDryness — the world grid's normals' A; none: ?landdry=0) */
  odry?: Uint8Array
  courts: unknown[]
  vales: unknown[]
  /** (mapPrep.carveWetlands — the wetlands' water sheets) */
  wetSheets?: { pos: Float32Array; idx: Uint32Array; dep: Float32Array }[]
  wetLvBox?: import('./mapPrep').WetLv | Int8Array
  wetLvFar?: import('./mapPrep').WetLv | Int8Array
  /** (ways.ts wayAtlas) */
  wayAt?: import('./ways').WayAtlas | null
}

const DB = 'oth-prep', STORE = 'maps'
let db: Promise<IDBDatabase | null> | null = null
function open(): Promise<IDBDatabase | null> {
  return (db ??= new Promise<IDBDatabase | null>((res) => {
    try {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(STORE)
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(null)
      r.onblocked = () => res(null)
    } catch { res(null) }
  }))
}

/** Start opening the store (while the map downloads). */
export function warmKept(): void { void open() }

/** The KEY: the code's version, then the strings and the bytes given, hashed (two 32-bit FNV-style hashes over 32-bit
 *  words — ~15 ms for the map's 26 MB). */
export function keyOf(parts: (string | ArrayBuffer)[]): string {
  let a = 0x811c9dc5, b = 0x9e3779b9
  const word = (w: number) => { a = Math.imul(a ^ w, 16777619); b = Math.imul(b ^ w, 0x5bd1e995) ^ (b >>> 13) }
  for (const p of parts) {
    if (typeof p === 'string') { word(p.length); for (let i = 0; i < p.length; i++) word(p.charCodeAt(i)) }
    else {
      word(p.byteLength)
      const n = p.byteLength >> 2, w = new Uint32Array(p, 0, n)
      for (let i = 0; i < n; i++) word(w[i])
      const t = new Uint8Array(p, n << 2)
      for (let i = 0; i < t.length; i++) word(t[i])
    }
  }
  return `${VERSION}:${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`
}

/** The preparation kept for this map under this key — null: none, another key's, or no store here. */
export async function kept(base: string, key: string): Promise<KeptPrep | null> {
  const d = await open()
  if (!d) return null
  return new Promise<KeptPrep | null>((res) => {
    try {
      const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(base)
      r.onsuccess = () => { const v = r.result as KeptPrep | undefined; res(v && v.key === key ? v : null) }
      r.onerror = () => res(null)
    } catch { res(null) }
  })
}

/** Keep it (its arrays copied NOW — the store clones what it's given at once: call it before they're sent away). */
export async function keep(base: string, k: KeptPrep): Promise<void> {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  if (mem !== undefined && mem < 4) return
  const d = await open()
  if (!d) return
  try { d.transaction(STORE, 'readwrite').objectStore(STORE).put(k, base) } catch { /* (full, private mode: not kept) */ }
}
