import { store } from '../store'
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

/**
 * THE OUTLAND'S REGIONS (2026-12-02, the user: "make sure the entire map is hidden — make all the map locked; now only
 * the valley is locked, lock all of it, add several regions"): the country beyond the valley cut among its own ten
 * towers (outland.py's — each on a levelled pad, a road 11–14 m off: climbable as they stand), each region the land
 * nearer its tower than any other's, the valley's five included. Named for what lies in them.
 */
export const OUTLAND_REGIONS: RegionDef[] = [
  { id: 5, name: 'Table Rock Country', tower: 300 },   // Granite Watch — Table Rock, Stillwater, Whitecrown
  { id: 6, name: 'Windy Gap', tower: 301 },            // the Shallows
  { id: 7, name: 'Stag Ridge', tower: 302 },
  { id: 8, name: 'The Far Country', tower: 303 },      // the World Tree, the Giant's Gate
  { id: 9, name: "Hawk's Rest", tower: 304 },          // Skyfall Canyon
  { id: 10, name: 'Cinder Top', tower: 305 },          // the Sunken Meadow, the Boulder Field
  { id: 11, name: 'The Lonesome Hills', tower: 306 },  // Heron Lake
  { id: 12, name: 'High Meadow', tower: 307 },         // Raven Peak
  { id: 13, name: 'Thunder Knob', tower: 308 },        // Long Mere, Blackwater Bog
  { id: 14, name: 'Three Valleys', tower: 309 },
]
/** The fog's canvas and its mask: S² over the played land (the whole country: 12 288 m — 16 m a pixel; the valley
 *  alone, `?outland=0`: 5 m). The map's fog volume (MapFog) and the minimap share it. */
export const FOG_S = 768

/** (where you've been: the flat fog's alpha there — thinned, the land just showing through) */
const SEEN_A = 178
/** the flat fog's grey for each billow byte (`base.m`): 222–255, as a pixel's R, G and B in a little-endian RGBA word */
const Fog32 = Uint32Array.from({ length: 256 }, (_, b) => { const g = Math.round(222 + (33 * b) / 255); return g | (g << 8) | (g << 16) })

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
  /** The valley's five; the whole country played (MapData.play past the box): the outland's ten too — ids are indices */
  readonly list: RegionDef[]
  /** THE REGIONS THAT SHOW unlocked (the fog off them). Solo: the player's own. IN A CO-OP SESSION THE ROOM'S (`view` —
   *  2026-12-14, the user: "there will be a host so only his findings will show, even if you have a lot unlocked … once
   *  you go back and play solo or become host, his unlocked won't be in yours"): what the host brought and what was
   *  surveyed in the room, whoever looks. */
  readonly unlocked = new Set<number>()
  /** THE PLAYER'S OWN: the regions they surveyed themselves, solo or in a session — what is kept in this browser. */
  readonly own = new Set<number>()
  /** (bumped whenever what shows changes — the minimap's key) */
  rev = 0
  /** The towers' places (x, z), by region. */
  private readonly at: { x: number; z: number }[]
  reveal: Reveal | null = null
  /** Told on each unlock (main.ts: the money, the toast, co-op). */
  /** (`fresh`: new to the player's OWN regions — false: it only shows, a room's) */
  onUnlock: ((r: RegionDef, fresh: boolean) => void) | null = null
  /** Half the side (m) of the land the regions cover — the played land (MapData.play): the fog, its mask and the
   *  survey's grid (Survey.ts) all span it. */
  readonly half: number

  /** `keep`: what's unlocked read from and kept in this browser — not with `?save=0` (a test run never touches the
   *  player's map: 2026-12-02, it did — Survey's notes were spared, the regions not) */
  constructor(private readonly map: MapData, towers: Landmark[], private readonly keep = true) {
    this.half = map.play
    this.list = map.play > map.half + 100 ? [...VALLEY_REGIONS, ...OUTLAND_REGIONS] : VALLEY_REGIONS
    this.at = this.list.map((r) => { const l = towers.find((t) => t.id === r.tower); return { x: l?.x ?? 0, z: l?.z ?? 0 } })
    if (keep) try { for (const id of JSON.parse(store.getItem(KEY(map.meta.id)) ?? '[]') as number[]) if (this.list[id]) { this.unlocked.add(id); this.own.add(id) } } catch { /* (nothing kept) */ }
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
  /** (the GARAGES — the repair shops — never: on the map from the start, wherever they are — docs/GARAGE.md) */
  hides(l: Landmark): boolean { return l.kind !== 'shop' && l.kind !== 'fuel' && !this.ofTower(l.id) && !this.open(l.x, l.z) }
  get all(): boolean { return this.unlocked.size === this.list.length }

  /** WHAT SHOWS, SET (a co-op session: the room's regions — the host's own with them when we host): nothing kept,
   *  nothing paid, no burn. The player's own stays as it is. */
  view(ids: Iterable<number>): void {
    this.unlocked.clear()
    for (const id of ids) if (this.list[id]) this.unlocked.add(id)
    this.reveal = null
    this.rev++
  }
  /** Region `id` unlocked → true when it newly SHOWS (false: it showed already); `animate`: the map's burn-away is
   *  played for it. `mine`: surveyed by the player themselves (or in the room they host) — the player's own too, kept;
   *  false: another player's survey in a session — it shows, it is not ours. */
  /** `ms`: how long the burn takes (the 3D reveal sets it from its shots — main.ts) */
  unlock(id: number, animate = true, ms = REVEAL_MS, mine = true): boolean {
    if (!this.list[id]) return false
    const shows = !this.unlocked.has(id), fresh = mine && !this.own.has(id)
    if (!shows && !fresh) return false
    if (fresh) {
      this.own.add(id)
      if (this.keep) try { store.setItem(KEY(this.map.meta.id), JSON.stringify([...this.own])) } catch { /* (not kept) */ }
    }
    if (shows) {
      this.unlocked.add(id)
      this.rev++
      if (animate) this.reveal = { id, t0: performance.now(), ms }
    }
    this.onUnlock?.(this.list[id], fresh)
    return shows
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
  fogCanvas(S = FOG_S): HTMLCanvasElement {
    // (2026-11-28, the smoothness pass: ONE canvas for the game — a new one each unlock and a whole repaint a frame
    //  stalled the map 200–560 ms as it opened and burnt; now the whole of it only when what's unlocked changes, and
    //  a burn's frame only the burning region's pixels, only its box sent up)
    const k = this.revealK(), rv = k === null ? null : this.reveal
    const base = this.baseOf(S)
    const F = this.fogRec(S)
    const full = this.fullKey(rv)
    if (F.full !== full) {
      // THE WHOLE FOG: the locked regions (and the one about to burn) clouded, the rest clear
      // (2026-12-02: one tight pass — a pixel a 32-bit store, its grey from a table, the seen cells' bilinear weight
      //  worked inline a row at a time: 768² (the whole country) took 48 ms a repaint as seenAlpha's per pixel, 105 ms
      //  on a CPU 4× slower — a hitch at the start and at each unlock; `seenAlpha` stays for the small repaints)
      const d32 = new Uint32Array(F.img.data.buffer), locked = this.lockedNow(rv)
      // ONLY REGIONS OPENED since the last paint (an unlock; a burn's start changes nothing — it was locked already): just
      // their pixels cleared, just their boxes sent up — the whole repaint only when something is locked again (a new game)
      const was = F.locked
      let opened: number[] | null = was ? [] : null
      if (was) for (let id = 0; id < 256; id++) { if (locked[id] && !was[id]) { opened = null; break } if (!locked[id] && was[id]) opened!.push(id) }
      F.locked = locked
      if (opened) {
        for (const id of opened) {
          const px = base.px[id], bb = base.box[id]
          if (!px || bb[2] < 0) continue
          for (let t = 0; t < px.length; t++) d32[px[t]] = 0
          F.g.putImageData(F.img, 0, 0, bb[0], bb[1], bb[2] - bb[0] + 1, bb[3] - bb[1] + 1)
        }
        F.full = full
        F.burn = ''
      } else {
        this.paintRows(F, base, locked, 0, S)
        F.g.putImageData(F.img, 0, 0)
        F.full = full
        F.burn = ''
        this.painting = null // (the warm's slices, if it was part-way: done here whole)
      }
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
          const n1 = base.n1[q] / 255, n2 = base.n2[q] / 255, m = base.m[q] / 255
          const e = Math.hypot(x - rt.x, z - rt.z) + (n2 - 0.5) * 110 + (n1 - 0.5) * 60 - ring
          if (e < 0) { d[o + 3] = 0; continue }
          let R = 222 + 33 * m, G = 222 + 33 * m, B = 222 + 33 * m, A = 255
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
      t.globalAlpha = 0.3
      t.fillStyle = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`
      t.fillRect(0, 0, S, S)
      t.globalAlpha = 1
      t.globalCompositeOperation = 'source-over'
      F.tinted = tk
    }
    return F.tint
  }
  private fogC: { S: number; canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; img: ImageData; full: string; burn: string; tint: HTMLCanvasElement; tg: CanvasRenderingContext2D; tinted: string; /** the regions painted locked (by id) — what an unlock clears alone */ locked: Uint8Array | null } | null = null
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
  /** The whole fog's rows [ja, jb) painted into the canvas's pixels (not sent up): the locked regions (`locked`, by id)
   *  white and billowed, thinned where you've been; the rest clear. */
  private paintRows(F: NonNullable<Regions['fogC']>, base: NonNullable<Regions['base']>, locked: Uint8Array, ja: number, jb: number): void {
    const S = F.S, d32 = new Uint32Array(F.img.data.buffer), reg = base.reg, mb = base.m
    // (WHITE AND LIGHT, softly billowed — tinted a little to the sky's fog colour after: `tone`; 2026-12-02, the user:
    //  "use white and light for it" — it was a mid grey) — grey and opaque (no track shows through — 2026-11-29)
    const G = Fog32
    const sn = this.seen, N = sn?.S ?? 1, kc = S / N, cs = sn?.seen, thin = 255 - SEEN_A
    for (let j = ja; j < jb; j++) {
      const py = j / kc - 0.5, j0 = Math.floor(py), fy = py - j0
      const r0 = j0 >= 0 && j0 < N ? j0 * N : -1, r1 = j0 + 1 >= 0 && j0 + 1 < N ? (j0 + 1) * N : -1
      for (let i = 0, q = j * S; i < S; i++, q++) {
        if (!locked[reg[q]]) { d32[q] = 0; continue }
        let a = 255
        if (cs) {
          const px = i / kc - 0.5, i0 = Math.floor(px), fx = px - i0, i1 = i0 + 1, ok0 = i0 >= 0 && i0 < N, ok1 = i1 < N
          const v00 = r0 >= 0 && ok0 ? cs[r0 + i0] : 0, v10 = r0 >= 0 && ok1 ? cs[r0 + i1] : 0
          const v01 = r1 >= 0 && ok0 ? cs[r1 + i0] : 0, v11 = r1 >= 0 && ok1 ? cs[r1 + i1] : 0
          if (v00 | v10 | v01 | v11) a = Math.round(255 - thin * ((v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy))
        }
        d32[q] = (G[mb[q]] | (a << 24)) >>> 0
      }
    }
  }
  /** which regions the fog covers now (by id): the locked, and the one about to burn */
  private lockedNow(rv: { id: number } | null): Uint8Array {
    const locked = new Uint8Array(256)
    for (const r of this.list) locked[r.id] = !this.unlocked.has(r.id) || (rv !== null && rv.id === r.id) ? 1 : 0
    return locked
  }
  private fullKey(rv: { id: number } | null): string { return `${[...this.unlocked].sort().join(',')}:${rv?.id ?? -1}` }
  private fogRec(S: number): NonNullable<Regions['fogC']> {
    let F = this.fogC
    if (!F || F.S !== S) {
      const canvas = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = canvas.getContext('2d')!
      const tint = Object.assign(document.createElement('canvas'), { width: S, height: S })
      F = this.fogC = { S, canvas, g, img: g.createImageData(S, S), full: '', burn: '', tint, tg: tint.getContext('2d')!, tinted: '', locked: null }
    }
    return F
  }
  /** The fog's canvas painted (`warm` done, or the map asked for it): till then the minimap shows the fog plain. */
  get fogReady(): boolean { return !!this.fogC && this.fogC.full !== '' }
  private toneKey(): string { return this.tone.c.map((v) => Math.round(v * 40)).join(',') }

  /** (main.ts, a moment after the world is in) the fog's per-pixel groundwork done a slice at a time, then its canvas
   *  made and painted — the map's first opening pays nothing. Call it till it says done. */
  warm(budgetMs = 5, S = FOG_S): boolean {
    const t0 = performance.now()
    const w = (this.warming ??= { S, j: 0, b: this.newBase(S) })
    if (w.j < S) {
      while (w.j < S && performance.now() - t0 < budgetMs) this.baseRow(w.b, w.j++)
      if (w.j < S) return false
      this.finishBase(w.b)
      this.base = w.b
    }
    if (this.fogReady) return true
    // (the first paint too a few rows at a time — 768² whole was one 8 ms frame here, ~35 ms on a phone's CPU)
    const F = this.fogRec(S), rv = this.revealK() === null ? null : this.reveal
    const p = (this.painting ??= { j: 0, locked: this.lockedNow(rv), key: this.fullKey(rv) })
    while (p.j < S && performance.now() - t0 < budgetMs) { const jb = Math.min(S, p.j + 16); this.paintRows(F, w.b, p.locked, p.j, jb); p.j = jb }
    if (p.j < S) return false
    this.painting = null
    // (sent up whole once — unless what's locked changed meanwhile: then fogCanvas paints it again, whole)
    if (F.full === '' && p.key === this.fullKey(rv)) { F.g.putImageData(F.img, 0, 0); F.locked = p.locked; F.full = p.key; F.burn = '' }
    return true
  }
  private warming: { S: number; j: number; b: NonNullable<Regions['base']> } | null = null
  private painting: { j: number; locked: Uint8Array; key: string } | null = null

  /** Each pixel's region (its edge frayed: the point nudged by the noise before its nearest tower is found) and its
   *  noise — worked out once a size: a burn's frames only ring and colour it. */
  /** (n1, n2, m: the noise as bytes, 0 … 255 — at the whole country's 768² three float arrays were 7 MB) */
  private base: { S: number; reg: Uint8Array; n1: Uint8Array; n2: Uint8Array; m: Uint8Array; px: Uint32Array[]; box: [number, number, number, number][] } | null = null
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
    return { S, reg: new Uint8Array(n), n1: new Uint8Array(n), n2: new Uint8Array(n), m: new Uint8Array(n), px: [], box: [] }
  }
  private baseRow(b: NonNullable<Regions['base']>, j: number): void {
    const S = b.S, H = this.half, cell = (2 * H) / S, z = -H + (j + 0.5) * cell
    for (let i = 0; i < S; i++) {
      const x = -H + (i + 0.5) * cell, q = j * S + i
      const n1 = noise(x / 260, z / 260), n2 = noise(x / 90 + 7.1, z / 90 - 3.3)
      b.n1[q] = n1 * 255; b.n2[q] = n2 * 255; b.m[q] = (0.55 * n1 + 0.3 * n2 + 0.15 * noise(x / 30, z / 30)) * 255
      b.reg[q] = this.of(x + (n1 - 0.5) * 140, z + (n2 - 0.5) * 140).id
    }
  }
  /** Each region's pixels (the burn runs over these alone) and their box. */
  private finishBase(b: NonNullable<Regions['base']>): void {
    // (2026-12-02: flat typed arrays and rows — the arrays of arrays and a modulo a pixel took 32 ms at 768², in one
    //  frame of the warm-up)
    const S = b.S, n = this.list.length, reg = b.reg, counts = new Uint32Array(256), bx = new Int32Array(256 * 4)
    for (let r = 0; r < 256; r++) { bx[r * 4] = S; bx[r * 4 + 1] = S; bx[r * 4 + 2] = -1; bx[r * 4 + 3] = -1 }
    for (let j = 0, q = 0; j < S; j++) for (let i = 0; i < S; i++, q++) {
      const r4 = reg[q] * 4
      counts[reg[q]]++
      if (i < bx[r4]) bx[r4] = i; if (j < bx[r4 + 1]) bx[r4 + 1] = j; if (i > bx[r4 + 2]) bx[r4 + 2] = i; if (j > bx[r4 + 3]) bx[r4 + 3] = j
    }
    b.px = Array.from({ length: n }, (_, r) => new Uint32Array(counts[r]))
    b.box = Array.from({ length: n }, (_, r) => [bx[r * 4], bx[r * 4 + 1], bx[r * 4 + 2], bx[r * 4 + 3]] as [number, number, number, number])
    const at = new Uint32Array(256), px = b.px
    for (let q = 0, N = S * S; q < N; q++) { const r = reg[q]; px[r][at[r]++] = q }
  }

  /** Each pixel's region, S² row by row from the north-west (its edge frayed) — the map's fog volume's mask (MapFog). */
  regionGrid(S = FOG_S): Uint8Array { return this.baseOf(S).reg }

  /** ANY OF IT SHOWING in the box (m) — some unlocked region's land in it (the fog's grid, its frayed edge, a pixel in
   *  4 each way): the minimap draws nothing under a whole view of fog. */
  anyOpen(x0: number, z0: number, x1: number, z1: number): boolean {
    if (this.all) return true
    if (!this.unlocked.size) return false
    const b = this.base
    if (!b) return true
    const S = b.S, k = S / (2 * this.half)
    const i0 = Math.max(0, Math.floor((x0 + this.half) * k)), i1 = Math.min(S - 1, Math.ceil((x1 + this.half) * k))
    const j0 = Math.max(0, Math.floor((z0 + this.half) * k)), j1 = Math.min(S - 1, Math.ceil((z1 + this.half) * k))
    for (let j = j0; j <= j1; j += 4) for (let i = i0; i <= i1; i += 4) if (this.unlocked.has(b.reg[j * S + i])) return true
    return i1 < i0 || j1 < j0 ? false : this.unlocked.has(b.reg[j1 * S + i1])
  }
  /** A line (a road, a track, a path) SHOWING: it passes through some unlocked region — the map and the minimap stroke
   *  no line lying wholly under fog (each line's regions worked out once: a point every 40 m along it). */
  lineOpen(lines: readonly (readonly [number, number][])[], i: number): boolean {
    if (this.all) return true
    let m = this.lineRegs.get(lines)
    if (!m) this.lineRegs.set(lines, (m = lines.map(() => -1)))
    if (m[i] < 0) {
      let bits = 0
      const L = lines[i]
      // (and 90 m to each side: the fog's edge is frayed ±70 m — a line just over a locked border may show)
      const at = (x: number, z: number) => { bits |= (1 << this.of(x, z).id) | (1 << this.of(x + 90, z).id) | (1 << this.of(x - 90, z).id) | (1 << this.of(x, z + 90).id) | (1 << this.of(x, z - 90).id) }
      for (let k = 0; k < L.length; k++) {
        const [x, z] = L[k]
        at(x, z)
        if (k + 1 < L.length) {
          const [x2, z2] = L[k + 1], n = Math.floor(Math.hypot(x2 - x, z2 - z) / 40)
          for (let s = 1; s <= n; s++) at(x + ((x2 - x) * s) / (n + 1), z + ((z2 - z) * s) / (n + 1))
        }
      }
      m[i] = bits
    }
    for (const id of this.unlocked) if (m[i] & (1 << id)) return true
    return false
  }
  private readonly lineRegs = new WeakMap<object, number[]>()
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
