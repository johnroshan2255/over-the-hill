import type { Landmark, MapData } from './MapData'

/**
 * THE REGIONS (2026-11-28 — docs/PLAN_explore.md §2, the user: "the game will be like travelling and finding out
 * places, and unlocking the map … the unlocking animation must look like Far Cry 4's"): the valley cut into five, each
 * the land nearer its TOWER than any other's. A region is under FOG until its tower is climbed and surveyed (Climb.ts):
 * the map, the minimap and the compass show nothing in it but its tower; unlocked, the fog BURNS AWAY outward from the
 * tower (`reveal` — MapView plays it), its places, shops and roads drawn in behind the ring.
 *
 * Two of the towers stood in the valley already (Lookout Peak, Ridge Lookout); three are new (`fresh`), set on the
 * high ground found for them (scratchpad survey, 2026-11-28: a hilltop, a track within 160 m, clear of every place).
 * Unlocked regions are kept for each player in this browser (`oth.regions.<map>`), as the places found are.
 */
export interface RegionDef {
  id: number
  /** The region's name (the map, the unlock's title). */
  name: string
  /** Its tower: a landmark's id — an old one's, or the id a fresh one is given (World adds it). */
  tower: number
  /** (a fresh tower) where it stands and its name; its ladder turned to the nearest track. */
  fresh?: { name: string; x: number; z: number }
  /** (an old tower) set down here instead of where the map has it — its ladder turned to the nearest track. */
  seat?: { x: number; z: number }
}

export const VALLEY_REGIONS: RegionDef[] = [
  { id: 0, name: 'Eagle Point', tower: 400, fresh: { name: 'Eagle Point Tower', x: 760, z: -580 } },
  // (2026-11-29, the user: "a lot of places have unreachable towers": Lookout Peak's stood ON the peak's point — the
  //  ground fell 13.5 m across its legs, its ladder's foot 5.9 m under its base: no climb could start (main.ts wants
  //  the walker within 3 m of the base). Set down 33 m west, under the top: level within 1 m, a track 30 m off —
  //  scratchpad reach.mjs; the four others checked level and reachable as they stand)
  { id: 1, name: 'Lookout Peak', tower: 3, seat: { x: -1180, z: -645.5 } },
  { id: 2, name: 'The Fork', tower: 401, fresh: { name: 'Fork Lookout', x: -385, z: -171 } },  // (250 m from where a new game starts: the first)
  { id: 3, name: 'The North Ridge', tower: 4 },
  { id: 4, name: 'Heron Ridge', tower: 402, fresh: { name: 'Heron Ridge Tower', x: -1190, z: 1330 } },
]

/** (where you've been: the flat fog's alpha there — thinned, the land just showing through) */
const SEEN_A = 178

/** What a region pays when it's unlocked (◆) — journal.ts REWARD.tower. */
const KEY = (map: string) => `oth.regions.${map}`

/** The fresh towers as landmarks (World.build adds them before the places are planned round them): the ladder turned
 *  to face the nearest track. */
export function freshTowers(map: MapData): Landmark[] {
  return VALLEY_REGIONS.filter((r) => r.fresh).map((r) => {
    const f = r.fresh!
    return { id: r.tower, kind: 'tower', name: f.name, x: f.x, z: f.z, y: map.height(f.x, f.z), rot: towardTrack(map, f.x, f.z), r: 6 } as Landmark
  })
}
/** The old towers given a new SEAT (RegionDef.seat): moved where they stand — World.build, first of all (the rocks, the
 *  picnic tables, the places keep off a landmark where it is then). */
export function seatTowers(map: MapData): void {
  for (const r of VALLEY_REGIONS) {
    const l = r.seat && map.meta.landmarks?.find((q) => q.id === r.tower)
    if (!l || !r.seat) continue
    l.x = r.seat.x; l.z = r.seat.z; l.y = map.height(l.x, l.z); l.rot = towardTrack(map, l.x, l.z)
  }
}
/** The turn (rad) that faces a tower's ladder — its local +z: (sin rot, cos rot) — toward the nearest track. */
function towardTrack(map: MapData, x0: number, z0: number): number {
  let best = 1e18, bx = x0, bz = z0 + 1
  for (const L of map.meta.trails.lines) for (const [x, z] of L) { const d = (x - x0) ** 2 + (z - z0) ** 2; if (d < best) { best = d; bx = x; bz = z } }
  return Math.atan2(bx - x0, bz - z0)
}

/** A region being revealed (the map's burn-away): which, since when (performance.now ms). */
export interface Reveal { id: number; t0: number; ms: number }
/** The burn's length (ms) — MapView plays it through. */
export const REVEAL_MS = 4600

export class Regions {
  readonly list = VALLEY_REGIONS
  readonly unlocked = new Set<number>()
  /** The towers' places (x, z), by region. */
  private readonly at: { x: number; z: number }[]
  reveal: Reveal | null = null
  /** Told on each unlock (main.ts: the money, the toast, co-op). */
  onUnlock: ((r: RegionDef) => void) | null = null
  private readonly half: number

  constructor(private readonly map: MapData, towers: Landmark[]) {
    this.half = map.half
    this.at = this.list.map((r) => { const l = towers.find((t) => t.id === r.tower); return { x: l?.x ?? 0, z: l?.z ?? 0 } })
    try { for (const id of JSON.parse(localStorage.getItem(KEY(map.meta.id)) ?? '[]') as number[]) this.unlocked.add(id) } catch { /* (nothing kept) */ }
  }

  /** The region (x, z) is in: the nearest tower's. */
  of(x: number, z: number): RegionDef {
    let best = 0, bd = Infinity
    for (let i = 0; i < this.at.length; i++) { const d = (this.at[i].x - x) ** 2 + (this.at[i].z - z) ** 2; if (d < bd) { bd = d; best = i } }
    return this.list[best]
  }
  /** Is (x, z) uncovered? */
  open(x: number, z: number): boolean { return this.unlocked.has(this.of(x, z).id) }
  /** The region whose tower this landmark is (null: not a region's tower). */
  ofTower(id: number): RegionDef | null { return this.list.find((r) => r.tower === id) ?? null }
  towerAt(r: RegionDef): { x: number; z: number } { return this.at[r.id] }
  /** A place is hidden on the map, the minimap and the compass while its region is fogged — but a region's tower. */
  hides(l: Landmark): boolean { return !this.ofTower(l.id) && !this.open(l.x, l.z) }
  get all(): boolean { return this.unlocked.size === this.list.length }

  /** Region `id` unlocked (false: it was already); `animate`: the map's burn-away is played for it. */
  /** `ms`: how long the burn takes (the 3D reveal sets it from its shots — main.ts) */
  unlock(id: number, animate = true, ms = REVEAL_MS): boolean {
    if (this.unlocked.has(id)) return false
    this.unlocked.add(id)
    try { localStorage.setItem(KEY(this.map.meta.id), JSON.stringify([...this.unlocked])) } catch { /* (not kept) */ }
    if (animate) this.reveal = { id, t0: performance.now(), ms }
    this.onUnlock?.(this.list[id])
    return true
  }

  /** The burn's ring now (m from its tower), null when none plays — MapView pops each place in as it passes. */
  ring(): number | null {
    const k = this.revealK()
    return k === null || !this.reveal ? null : burnK(k) * (this.reachOf(this.reveal.id) + 120)
  }
  private readonly reaches = new Map<number, number>()
  /** (cached) the region's reach */
  reachOf(id: number): number { let r = this.reaches.get(id); if (r === undefined) this.reaches.set(id, (r = this.reach(id))); return r }

  /** How far the burn has got (0 … 1), null when none plays. */
  revealK(now = performance.now()): number | null {
    if (!this.reveal) return null
    const k = (now - this.reveal.t0) / this.reveal.ms
    if (k >= 1.15) { this.reveal = null; return null }
    return Math.min(1, k)
  }

  /**
   * THE FOG over the chart (the box, north up): a dark, cloudy parchment over every locked region — its edge ragged —,
   * and the region being revealed burnt back from its tower by a ring with a glowing amber rim. A canvas of S² (the
   * box's 4 km: 8 m a pixel at 512); made again only while a burn plays or when what's unlocked changes.
   */
  fogCanvas(S = 512): HTMLCanvasElement {
    // (2026-11-28, the smoothness pass: ONE canvas for the game — a new one each unlock and a whole repaint a frame
    //  stalled the map 200–560 ms as it opened and burnt; now the whole of it only when what's unlocked changes, and
    //  a burn's frame only the burning region's pixels, only its box sent up)
    const k = this.revealK(), rv = k === null ? null : this.reveal
    const base = this.baseOf(S)
    let F = this.fogC
    if (!F || F.S !== S) {
      const canvas = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = canvas.getContext('2d')!
      const tint = Object.assign(document.createElement('canvas'), { width: S, height: S })
      F = this.fogC = { S, canvas, g, img: g.createImageData(S, S), full: '', burn: '', tint, tg: tint.getContext('2d')!, tinted: '' }
    }
    const full = `${[...this.unlocked].sort().join(',')}:${rv?.id ?? -1}`
    if (F.full !== full) {
      // THE WHOLE FOG: the locked regions (and the one about to burn) clouded, the rest clear
      const d = F.img.data
      const locked = this.list.map((r) => !this.unlocked.has(r.id) || (rv !== null && rv.id === r.id))
      for (let q = 0, n = S * S; q < n; q++) {
        const o = q * 4
        if (!locked[base.reg[q]]) { d[o + 3] = 0; continue }
        // (a light neutral grey, softly billowed — tinted to the sky's fog colour after: `tone`; the dark mottle read as
        //  blotches, 2026-11-29)
        const m = base.m[q]
        d[o] = d[o + 1] = d[o + 2] = 150 + 70 * m; d[o + 3] = this.seenAlpha(q, S) // (opaque: no track shows through — 2026-11-29)
      }
      F.g.putImageData(F.img, 0, 0)
      F.full = full
      F.burn = ''
    }
    if (rv && k !== null) {
      const key = k.toFixed(3)
      if (F.burn !== key) {
        // THE BURN (the one region's pixels): what's inside the ring gone; at the ring a rim of glowing amber, ragged
        const d = F.img.data, H = this.half, cell = (2 * H) / S, rt = this.at[rv.id]
        const ring = burnK(k) * (this.reachOf(rv.id) + 120), px = base.px[rv.id], bb = base.box[rv.id]
        for (let t = 0; t < px.length; t++) {
          const q = px[t], o = q * 4, i = q % S, j = (q - i) / S
          const x = -H + (i + 0.5) * cell, z = -H + (j + 0.5) * cell
          const n1 = base.n1[q], n2 = base.n2[q], m = base.m[q]
          const e = Math.hypot(x - rt.x, z - rt.z) + (n2 - 0.5) * 110 + (n1 - 0.5) * 60 - ring
          if (e < 0) { d[o + 3] = 0; continue }
          let R = 150 + 70 * m, G = 150 + 70 * m, B = 150 + 70 * m, A = 255
          if (e < 70) {
            const u = 1 - e / 70, glow = u * u
            R += (255 - R) * glow; G += (178 - G) * glow; B += (64 - B) * glow
            A *= 0.55 + 0.45 * (1 - u * 0.6)
          }
          d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = A
        }
        F.g.putImageData(F.img, 0, 0, bb[0], bb[1], bb[2] - bb[0] + 1, bb[3] - bb[1] + 1)
        F.burn = key
      }
    }
    // the fog TINTED to the sky's (two draws on the GPU — a recolour of every pixel took 3–6 ms): its billows kept
    // (35 %), the rest the fog colour; again only when the fog or its colour changes
    const tk = `${F.full}|${F.burn}|${this.toneKey()}|${this.seenRev}`
    if (F.tinted !== tk) {
      const t = F.tg, [r, g, b] = this.tone.c
      t.globalCompositeOperation = 'copy'
      t.drawImage(F.canvas, 0, 0)
      t.globalCompositeOperation = 'source-atop'
      t.globalAlpha = 0.65
      t.fillStyle = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`
      t.fillRect(0, 0, S, S)
      t.globalAlpha = 1
      t.globalCompositeOperation = 'source-over'
      F.tinted = tk
    }
    return F.tint
  }
  private fogC: { S: number; canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; img: ImageData; full: string; burn: string; tint: HTMLCanvasElement; tg: CanvasRenderingContext2D; tinted: string } | null = null
  /** THE FOG'S COLOUR (2026-11-29, the user: "the minimap's fog is too grey — it must be like real fog"): the sky's
   *  haze as it is now (main.ts, twice a second, from Atmosphere's uFogColor — pale blue-white by day, warm at dusk,
   *  blue-grey at night, never black): `c` the fog, `lit` its tops in the light (display 0 … 1). MapFog shades its
   *  volume with them; the flat fog (the minimap's) is tinted to `c`. */
  tone = { c: [0.83, 0.85, 0.91], lit: [0.9, 0.92, 0.97] }
  /** WHERE YOU'VE BEEN (Survey.ts's cells, main.ts): the fog thins a little there — the map's (MapFog) and this flat one —
   *  so the notes' "explored" shows. seenRev: bumped at each new cell. */
  seen: { S: number; seen: Uint8Array } | null = null
  seenRev = 0
  /** A cell newly seen: its block of the flat fog thinned now (only it sent up), and the tint made again. */
  seenCell(i: number, j: number): void {
    this.seenRev++
    const F = this.fogC, sn = this.seen
    if (!F || !sn) return
    // (feathered: each pixel's thinning blended from the cells round it — whole 8 px squares read as blocks; the cell
    //  and its neighbours' pixels made again, only they sent up)
    const k = F.S / sn.S, d = F.img.data, x0 = Math.max(0, Math.floor((i - 1) * k)), y0 = Math.max(0, Math.floor((j - 1) * k))
    const x1 = Math.min(F.S, Math.ceil((i + 2) * k)), y1 = Math.min(F.S, Math.ceil((j + 2) * k))
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const q = y * F.S + x, o = q * 4 + 3; if (d[o] > 0) d[o] = this.seenAlpha(q, F.S) }
    F.g.putImageData(F.img, 0, 0, x0, y0, x1 - x0, y1 - y0)
  }
  /** A fogged pixel's alpha: 255, thinned to SEEN_A where you've been (bilinear over the cells). */
  private seenAlpha(q: number, S: number): number {
    const sn = this.seen
    if (!sn) return 255
    const N = sn.S, k = S / N, px = (q % S) / k - 0.5, py = Math.floor(q / S) / k - 0.5
    const i0 = Math.floor(px), j0 = Math.floor(py), fx = px - i0, fy = py - j0
    const at = (i: number, j: number) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : sn.seen[j * N + i])
    const v = (at(i0, j0) * (1 - fx) + at(i0 + 1, j0) * fx) * (1 - fy) + (at(i0, j0 + 1) * (1 - fx) + at(i0 + 1, j0 + 1) * fx) * fy
    return Math.round(255 - (255 - SEEN_A) * v)
  }
  private toneKey(): string { return this.tone.c.map((v) => Math.round(v * 40)).join(',') }

  /** (main.ts, a moment after the world is in) the fog's per-pixel groundwork done a slice at a time, then its canvas
   *  made and painted — the map's first opening pays nothing. Call it till it says done. */
  warm(budgetMs = 5, S = 512): boolean {
    const t0 = performance.now()
    const w = (this.warming ??= { S, j: 0, b: this.newBase(S) })
    if (w.j < S) {
      while (w.j < S && performance.now() - t0 < budgetMs) this.baseRow(w.b, w.j++)
      if (w.j < S) return false
      this.finishBase(w.b)
      this.base = w.b
    }
    if (!this.fogC) this.fogCanvas(S)
    return true
  }
  private warming: { S: number; j: number; b: NonNullable<Regions['base']> } | null = null

  /** Each pixel's region (its edge frayed: the point nudged by the noise before its nearest tower is found) and its
   *  noise — worked out once a size: a burn's frames only ring and colour it. */
  private base: { S: number; reg: Uint8Array; n1: Float32Array; n2: Float32Array; m: Float32Array; px: Uint32Array[]; box: [number, number, number, number][] } | null = null
  private baseOf(S: number): NonNullable<Regions['base']> {
    if (this.base?.S === S) return this.base
    // (the warm-up not done yet: what's left of it now)
    const b = this.warming?.S === S ? this.warming.b : this.newBase(S)
    for (let j = this.warming?.S === S ? this.warming.j : 0; j < S; j++) this.baseRow(b, j)
    if (this.warming?.S === S) this.warming.j = S
    this.finishBase(b)
    return (this.base = b)
  }
  private newBase(S: number): NonNullable<Regions['base']> {
    const n = S * S
    return { S, reg: new Uint8Array(n), n1: new Float32Array(n), n2: new Float32Array(n), m: new Float32Array(n), px: [], box: [] }
  }
  private baseRow(b: NonNullable<Regions['base']>, j: number): void {
    const S = b.S, H = this.half, cell = (2 * H) / S, z = -H + (j + 0.5) * cell
    for (let i = 0; i < S; i++) {
      const x = -H + (i + 0.5) * cell, q = j * S + i
      const n1 = noise(x / 260, z / 260), n2 = noise(x / 90 + 7.1, z / 90 - 3.3)
      b.n1[q] = n1; b.n2[q] = n2; b.m[q] = 0.55 * n1 + 0.3 * n2 + 0.15 * noise(x / 30, z / 30)
      b.reg[q] = this.of(x + (n1 - 0.5) * 140, z + (n2 - 0.5) * 140).id
    }
  }
  /** Each region's pixels (the burn runs over these alone) and their box. */
  private finishBase(b: NonNullable<Regions['base']>): void {
    const S = b.S, counts = this.list.map(() => 0)
    for (let q = 0; q < S * S; q++) counts[b.reg[q]]++
    b.px = counts.map((c) => new Uint32Array(c))
    b.box = this.list.map(() => [S, S, -1, -1] as [number, number, number, number])
    const at = this.list.map(() => 0)
    for (let q = 0; q < S * S; q++) {
      const r = b.reg[q], i = q % S, j = (q - i) / S, bx = b.box[r]
      b.px[r][at[r]++] = q
      if (i < bx[0]) bx[0] = i; if (j < bx[1]) bx[1] = j; if (i > bx[2]) bx[2] = i; if (j > bx[3]) bx[3] = j
    }
  }

  /** Each pixel's region, S² row by row from the north-west (its edge frayed) — the map's fog volume's mask (MapFog). */
  regionGrid(S = 512): Uint8Array { return this.baseOf(S).reg }
  /** Each cell's region at S² (its edge frayed as the fog's) — made fresh, not the fog's cached grid (Survey.ts: 64²;
   *  asking regionGrid for another size would throw the fog's away). */
  cellRegions(S: number): Uint8Array {
    const a = new Uint8Array(S * S), H = this.half, cell = (2 * H) / S
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = -H + (i + 0.5) * cell, z = -H + (j + 0.5) * cell, n1 = noise(x / 260, z / 260), n2 = noise(x / 90 + 7.1, z / 90 - 3.3)
      a[j * S + i] = this.of(x + (n1 - 0.5) * 140, z + (n2 - 0.5) * 140).id
    }
    return a
  }

  /** The region's box (m) — the map's view as it burns open. */
  bounds(id: number): { x0: number; z0: number; x1: number; z1: number } {
    const H = this.half
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (let z = -H; z <= H; z += 64) for (let x = -H; x <= H; x += 64) if (this.of(x, z).id === id) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
    return { x0, z0, x1, z1 }
  }

  /** The farthest the region `id` reaches from its tower (m) — the burn's last ring. */
  private reach(id: number): number {
    const t = this.at[id], H = this.half
    let far = 0
    for (let z = -H; z <= H; z += 64) for (let x = -H; x <= H; x += 64) if (this.of(x, z).id === id) far = Math.max(far, Math.hypot(x - t.x, z - t.z))
    return far
  }
}

/** The burn's ring through its time (0 … 1): gathering, then easing out at the region's edge. */
function burnK(k: number): number { const u = Math.min(1, k); return u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2 }
/** burnK's inverse: how far through the burn (0 … 1) its ring is at a fraction y of its reach */
export function burnAt(y: number): number { const v = Math.min(1, Math.max(0, y)); return v < 0.5 ? Math.sqrt(v / 2) : 1 - Math.sqrt(2 * (1 - v)) / 2 }

/** Value noise, 0 … 1 (smooth, cheap). */
function hash(i: number, j: number): number {
  let h = (i * 374761393 + j * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}
function noise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
