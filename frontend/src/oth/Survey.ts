import { store } from '../store'
import type { Landmark } from './MapData'
import type { Regions } from './Regions'

/**
 * THE SURVEY NOTES (2026-11-29 — docs/PLAN_explore.md, "the explorer's loop"; the user: "before unlocking, when they
 * reach the tower, show a note on screen with ticks like a real note — exploration, places visited — only then it
 * will be unlockable"): a region is surveyed from its tower only once its NOTE is complete — so much of its land
 * EXPLORED and so many of its PLACES visited. How you get about (car, bike, on foot) is yours: all of it counts.
 *
 * EXPLORED: the box as a grid of 64 m cells; a cell is seen when you pass within SEE m of its middle (twice a second).
 * A region's share: its cells seen of its cells. Kept in this browser (`oth.survey.<map>`, a bitset) — erased with the
 * rest by a new game (save.ts). PLACES: the region's places found (Landmarks.found — kept already), its tower not one.
 * The counts asked rise and fall region to region (a sawtooth — the level-design skill's pacing): the first, by the
 * start, a five-minute lesson.
 */
export const NOTES: Record<number, { places: number; explore: number }> = {
  2: { places: 2, explore: 0.15 }, // The Fork (by the start: the first)
  0: { places: 4, explore: 0.3 }, // Eagle Point
  3: { places: 3, explore: 0.25 }, // The North Ridge
  4: { places: 4, explore: 0.3 }, // Heron Ridge
  1: { places: 2, explore: 0.35 }, // Lookout Peak (few places: more land)
}
const CELL = 64, SEE = 120
const KEY = (map: string) => `oth.survey.${map}`

/** What a place reads as on a note before it's been found: a hint, not its name. */
const HINT: Record<string, string> = {
  falls: 'the sound of falling water', dock: 'something by the water', camp: 'smoke from a camp', cabin: 'a cabin in the trees',
  shack: 'a shack by the water', mine: 'an old mine working', sawmill: 'a sawmill', view: 'a lookout over the valley',
  meteorite: 'a strange crater', ruin: 'old stone walls', shelter: 'a shelter', hamlet: 'a few roofs together', wreck: 'something rusting',
  meadow: 'an open meadow', ghost: 'a house nobody lives in', ranger: "a ranger's post", research: 'a research hut',
  shop: 'a workshop', garage: 'a workshop', tower: 'a tower', airstrip: 'a landing strip',
}
const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

export interface NoteState {
  id: number
  name: string
  tower: string
  need: { places: number; explore: number }
  /** found places (name), the rest as hints (nearest first) */
  found: string[]
  hints: string[]
  explored: number
  placesDone: boolean
  exploreDone: boolean
  done: boolean
}

export class Survey {
  private readonly S: number
  private readonly half: number
  private readonly reg: Uint8Array
  /** THE CELLS THAT SHOW explored (the fog thinned, the notes' share). Solo: the player's own (`mine`, the same array).
   *  IN A CO-OP SESSION THE ROOM'S (2026-12-14 — the user: "only [the host's] findings will show … his won't be in
   *  yours"): an array of its own — what the room has, the host's own with it when we host; `mine` goes on being
   *  written by where WE drive, and is all that is kept. */
  private seen: Uint8Array
  private readonly mine: Uint8Array
  private readonly total: number[]
  private got: number[]
  private t = 0
  private dirty = false
  private saveT = 0
  /** Told when a region's note completes (main.ts: the toast, the stamp). */
  onDone: ((id: number) => void) | null = null
  /** Told when a cell is seen (the fog thins there — Regions / MapFog). */
  onSeen: ((i: number, j: number) => void) | null = null
  /** THE CREW'S ONE NOTE (2026-11-30 — docs/NEXT_coop.md §4: in co-op the land explored by anyone counts for all): the
   *  cells the ROOM has (null: playing alone). What we pass that the room hasn't is told (`onCrew` — even land we knew
   *  already: an old hand's driving counts for the crew); what the crew explores is ours too (`crewSeen`). */
  private room: Uint8Array | null = null
  onCrew: ((cells: number[]) => void) | null = null
  private wasDone = new Set<number>()

  /** (the grid as kept before 2026-12-02 — the valley's box alone: `boxHalf`; a save of that size is carried in) */
  private readonly boxHalf: number

  /** `half`: the regions' (Regions.half — the whole country played); `boxHalf`: the valley's box */
  constructor(private readonly regions: Regions, private readonly places: () => readonly Landmark[], private readonly isFound: (l: Landmark) => boolean, half: number, private readonly mapId: string, private readonly keep: boolean, boxHalf = half) {
    this.half = half
    this.boxHalf = boxHalf
    this.S = Math.round((2 * half) / CELL)
    this.reg = regions.cellRegions(this.S)
    this.seen = this.mine = new Uint8Array(this.S * this.S)
    this.total = regions.list.map(() => 0)
    this.got = regions.list.map(() => 0)
    for (let q = 0; q < this.reg.length; q++) this.total[this.reg[q]]++
    if (keep) this.load()
    for (const r of regions.list) if (this.state(r.id).done) this.wasDone.add(r.id)
  }

  /** The cells' size (m) and count a side (the fog's trail — MapFog). */
  get cells(): { S: number; seen: Uint8Array } { return { S: this.S, seen: this.seen } }
  /** Told when the array that shows is another one (a session joined — main.ts: the fog reads it again). */
  onView: (() => void) | null = null

  private load(): void {
    try {
      const s = store.getItem(KEY(this.mapId))
      if (!s) return
      const b = atob(s)
      // (a save from before the whole country was surveyed — the box's grid, smaller: each cell carried to where it lies)
      const oS = Math.round((2 * this.boxHalf) / CELL)
      if (oS < this.S && b.length === Math.ceil((oS * oS) / 8)) {
        const off = Math.round((this.half - this.boxHalf) / CELL)
        for (let q = 0; q < oS * oS; q++) {
          if (!((b.charCodeAt(q >> 3) >> (q & 7)) & 1)) continue
          const n = ((q / oS) | 0) + off, k = n * this.S + (q % oS) + off
          if (!this.seen[k]) { this.seen[k] = 1; this.got[this.reg[k]]++ }
        }
        this.dirty = true; this.saveT = 1
        return
      }
      for (let q = 0; q < this.seen.length; q++) if ((b.charCodeAt(q >> 3) >> (q & 7)) & 1) { this.seen[q] = 1; this.got[this.reg[q]]++ }
    } catch { /* (nothing kept) */ }
  }
  private save(): void {
    if (!this.keep) return
    const bytes = new Uint8Array(Math.ceil(this.seen.length / 8))
    for (let q = 0; q < this.mine.length; q++) if (this.mine[q]) bytes[q >> 3] |= 1 << (q & 7)
    let s = ''
    for (const v of bytes) s += String.fromCharCode(v)
    try { store.setItem(KEY(this.mapId), btoa(s)) } catch { /* (not kept) */ }
  }

  /** In a co-op room whose survey grid is `side` cells a side (on joining, and again after a reconnect: the room's
   *  cells start from what it then says — `cells`). WHAT SHOWS IS THE ROOM'S from here: an array of its own —
   *  `host`: ours in it (we host: our land is the room's; the server takes it cell by cell as we pass, so the others
   *  see it thin only where we drive again). A grid that isn't ours: no crew cells, our own shown. */
  joinCrew(side: number, host: boolean, cells: readonly number[] = []): boolean {
    this.room = side === this.S ? new Uint8Array(this.S * this.S) : null
    this.seen = this.room ? new Uint8Array(this.S * this.S) : this.mine
    if (this.room) {
      if (host) this.seen.set(this.mine)
      for (const q of cells) if (q >= 0 && q < this.seen.length) this.room[q] = this.seen[q] = 1
    }
    this.count()
    // (the notes as the room has them: what is done already is no news)
    this.wasDone.clear()
    for (const r of this.regions.list) if (this.state(r.id).done) this.wasDone.add(r.id)
    this.onView?.()
    return !!this.room
  }
  /** (we host now — the one before left) our own land shown too */
  bringMine(): void {
    if (!this.room || this.seen === this.mine) return
    for (let q = 0; q < this.mine.length; q++) if (this.mine[q] && !this.seen[q]) { this.seen[q] = 1; this.got[this.reg[q]]++; this.onSeen?.(q % this.S, (q / this.S) | 0) }
    this.check()
  }
  private count(): void {
    this.got = this.regions.list.map(() => 0)
    for (let q = 0; q < this.seen.length; q++) if (this.seen[q]) this.got[this.reg[q]]++
  }
  /** Cells the crew has explored — the room's on joining, a friend's just now: the room's, shown; NOT ours. */
  crewSeen(cells: readonly number[]): void {
    if (!this.room) return
    let changed = false
    for (const q of cells) {
      if (!(q >= 0 && q < this.seen.length)) continue
      this.room[q] = 1
      if (this.seen[q]) continue
      this.seen[q] = 1
      this.got[this.reg[q]]++
      changed = true
      this.onSeen?.(q % this.S, (q / this.S) | 0)
    }
    if (changed) this.check()
  }
  /** (the harness — coopsurvey.mjs) every cell explored: [index, its middle x, z] */
  seenCells(): [number, number, number][] {
    const out: [number, number, number][] = []
    for (let q = 0; q < this.seen.length; q++) if (this.seen[q]) out.push([q, -this.half + ((q % this.S) + 0.5) * CELL, -this.half + (((q / this.S) | 0) + 0.5) * CELL])
    return out
  }
  /** The cells a room's runs stand for (so many unexplored, so many explored, … — the wire's `survey`). */
  static cellsOf(runs: readonly number[]): number[] {
    const out: number[] = []
    let q = 0, on = false
    for (const n of runs) { if (on) for (let k = 0; k < n; k++) out.push(q + k); q += n; on = !on }
    return out
  }

  /** Each frame: where the player is (any way of going about). Cells within SEE m seen, twice a second. */
  update(dt: number, x: number, z: number): void {
    if ((this.t -= dt) > 0) { if (this.dirty && (this.saveT -= dt) <= 0) { this.dirty = false; this.save() } return }
    this.t = 0.5
    const S = this.S, H = this.half, r = Math.ceil(SEE / CELL)
    const ci = Math.floor((x + H) / CELL), cj = Math.floor((z + H) / CELL)
    let changed = false
    let crew: number[] | null = null
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (i < 0 || j < 0 || i >= S || j >= S) continue
      const q = j * S + i
      if (this.seen[q] && this.mine[q] && (!this.room || this.room[q])) continue
      const mx = -H + (i + 0.5) * CELL, mz = -H + (j + 0.5) * CELL
      if ((mx - x) ** 2 + (mz - z) ** 2 > SEE * SEE) continue
      // (the crew's: news to the room though it may be none to us)
      if (this.room && !this.room[q]) { this.room[q] = 1; (crew ??= []).push(q) }
      // (OURS: where we have driven ourselves — kept, in a session too; solo: `mine` is the array that shows)
      const shown = this.seen[q]
      if (!this.mine[q]) { this.mine[q] = 1; this.dirty = true; this.saveT = 3 }
      if (shown) continue
      this.seen[q] = 1
      this.got[this.reg[q]]++
      changed = true
      this.onSeen?.(i, j)
    }
    if (crew) this.onCrew?.(crew)
    if (changed) this.check()
  }

  /** (a place found, a region unlocked — main.ts) see whether a note has just completed */
  check(): void {
    for (const r of this.regions.list) {
      if (this.wasDone.has(r.id) || this.regions.unlocked.has(r.id)) continue
      if (this.state(r.id).done) { this.wasDone.add(r.id); this.onDone?.(r.id) }
    }
  }

  explored(id: number): number { return this.total[id] ? this.got[id] / this.total[id] : 0 }
  done(id: number): boolean { return this.state(id).done }

  /** A region's note as it stands. */
  state(id: number): NoteState {
    const r = this.regions.list[id], need = this.needOf(id)
    const t = this.regions.towerAt(r)
    const towerL = this.places().find((l) => l.id === r.tower)
    const mine = this.places().filter((l) => !this.regions.ofTower(l.id) && this.regions.of(l.x, l.z).id === id)
    const found = mine.filter((l) => this.isFound(l)).map((l) => l.name)
    const left = mine.filter((l) => !this.isFound(l)).sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))
    const hints = left.map((l) => {
      // (where from the tower: a compass point, and roughly how far)
      const a = Math.atan2(l.x - t.x, -(l.z - t.z)), k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8
      const d = Math.hypot(l.x - t.x, l.z - t.z)
      return `${HINT[l.kind] ?? 'something worth seeing'} — ${d < 350 ? 'near the tower' : d < 800 ? 'not far' : 'far'}, ${DIRS[k]}`
    })
    const explored = this.explored(id)
    const placesDone = found.length >= need.places, exploreDone = explored >= need.explore
    return { id, name: r.name, tower: towerL?.name ?? r.name, need, found, hints, explored, placesDone, exploreDone, done: placesDone && exploreDone }
  }

  /** What a region's note asks: the valley's own (NOTES); an outland region's (2026-12-02 — far bigger, 9–20 km²): three
   *  of its places and about the land a valley region asks (~1.6 km² — 400 cells, a 240 m swath driven ~7 km), as a
   *  share of its own, 8 % at the least. */
  needOf(id: number): { places: number; explore: number } {
    return NOTES[id] ?? { places: 3, explore: Math.round(Math.max(0.08, Math.min(0.3, 400 / Math.max(1, this.total[id] ?? 1))) * 100) / 100 }
  }

  /** (the harness) a region's land marked explored as far as its note asks */
  fill(id: number): void {
    const need = this.needOf(id).explore
    for (let q = 0; q < this.seen.length && this.explored(id) < need + 0.01; q++) if (this.reg[q] === id && !this.seen[q]) { this.seen[q] = 1; this.got[id]++; this.onSeen?.(q % this.S, (q / this.S) | 0) }
    this.dirty = true
    this.check()
  }
}
