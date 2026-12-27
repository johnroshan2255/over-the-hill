import { store } from '../store'
import * as GFX from './gfx'
import { Builder, woodMaterial } from './Bridges'
import { LOOT_CRATE, lootCrate } from './Kit'
import { crateDay } from './dailyCrate'
import type { MapData } from './MapData'
import type { Atmosphere } from './Atmosphere'
import type { TerrainShadow } from './TerrainShadow'
import type { Tier } from './quality'
import type { Horizon } from './Horizon'
import { markerMaterial, markerMesh } from './Marker'

/**
 * THE CRATES BY THE ROADS (2026-12-10 — the user: "add crates at random places that will give some money — 20, max 60 —
 * but make the crate look like a crate, not like the one we have now; when we reach near, like in a 4 metre radius,
 * show a button above the crate: on PC a key on the keyboard or the mouse gives it, on mobile just tap the button on
 * the screen"). Not the island's DAILY crate (dailyCrate.ts — ◆ 200, the room's): these are small finds.
 *
 *  WHERE. Along every dirt track and road of the country (meta.trails, meta.outland.trails) a place is marked every
 *  ~800 m, 5–12 m off the track's edge, on one side or the other; each DAY (UTC — `crateDay`, the daily crate's) a
 *  different half of them hold a crate — ~115 of them, one every 1.5 km of road. The day is the seed: the same places
 *  for everyone that day, others tomorrow. Where exactly it stands is settled when the player first comes within 150 m
 *  (the outland's woods are planted as you drive): on dry ground that isn't steep, off every track, clear of trunks,
 *  boulders and buildings — tried either side at three distances; nowhere good, there's none there today. (The small
 *  props' boxes are only in the physics within 70 m: looked at again at 55 m — one in a woodpile is taken away.)
 *  WHAT. ◆ 20–60 in fives, hashed from the day and the place.
 *  HOW. Within REACH (4 m) of it — the car's middle, or you on foot — a BUTTON stands over the crate: E, a left click,
 *  or a tap on it. It pays, the crate goes (a puff of dust), and it is kept as taken for the day (`overhill.crates.v1`:
 *  the day and the places taken — ?save=0: this page's alone). In CO-OP each player has their own: yours goes when YOU
 *  open it; nothing is on the wire.
 *  THE CIRCLE (2026-12-10 — the user: "add a yellow circle around the crate like we have in the garage"): the garage's
 *  yellow circle (Marker.ts) round each crate standing, its radius the REACH — in it, the button is up.
 *  THE COST. One geometry (850 triangles) and one material for all; a mesh only for the crates within 260 m — none or
 *  one, most of the time: a draw when one is in view. A list of ~115 looked through 4 times a second. The button is one
 *  DOM node, moved only while it shows.
 */
export const CRATE_REACH = 4
/** (a starter's — the tutorial's first crate, Tutorial.ts: a wider ring, an easy first stop) */
const STARTER_REACH = 6.5
const reachOf = (id: number): number => (id >= 900000 ? STARTER_REACH : CRATE_REACH)
const STEP = 800, SHARE = 0.55, SCALE = 1.6
const NEAR = 260, SETTLE = 150, SURE = 55
const KEY = 'overhill.crates.v1'

export interface CratesHost {
  scene: GFX.Scene
  camera: GFX.PerspectiveCamera
  map: MapData
  atmos: Atmosphere
  shadow: TerrainShadow
  tier: Tier
  farGrid: GFX.Vector4
  horizon: () => Horizon
  saving: boolean
  /** where the player is (the car, on foot, a passenger's seat) */
  pos: () => { x: number; y: number; z: number }
  /** nothing shown or taken: the title, a pause, the film, the map, a garage … */
  idle: () => boolean
  /** a trunk within r of (x, z)? a boulder? a building's box in the way of a box there? */
  tree: (x: number, z: number, r: number) => boolean
  rock: (x: number, z: number, r: number) => boolean
  boxFree: (x: number, z: number, rot: number, hx: number, hz: number, hy: number) => boolean
  /** a fixed box in the physics; what it returns takes it away */
  solid: (x: number, y: number, z: number, rot: number, hx: number, hy: number, hz: number) => () => void
  pay: (n: number) => void
  toast: (m: string, ms?: number) => void
  chime: () => void
  puff: (x: number, y: number, z: number) => void
  /** (phones: no key on the button) */
  touch: () => boolean
}

interface Spot {
  id: number
  /** the track's point, the way across it (unit), its half width */
  tx: number; tz: number; nx: number; nz: number; hw: number
  coins: number
  /** 0 not settled yet, 1 standing, 2 none here today, 3 taken */
  state: 0 | 1 | 2 | 3
  x: number; y: number; z: number; rot: number
  mesh: GFX.Mesh | null
  /** its yellow circle (Marker.ts) */
  ring: GFX.Mesh | null
  solid: (() => void) | null
  /** (looked at again from near, the props' boxes in the physics) */
  sure: boolean
  /** A STARTER (a new game's first minute — Crates.starter): stood round its own point (tx, tz), not beside a track */
  free?: boolean
}

const hash = (a: number, b: number, k: number): number => { const h = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453; return h - Math.floor(h) }

export class Crates {
  /** the day the crates standing are (UTC, crateDay) */
  day = crateDay()
  readonly spots: Spot[] = []
  /** what day it is now (the harness turns it on) */
  today: () => number = () => crateDay()
  /** (the day looked at again — s) */
  private dayT = 30
  private readonly geo: GFX.BufferGeometry
  private readonly mat: GFX.Material
  private readonly btn: HTMLButtonElement
  private readonly taken = new Set<number>()
  private t = 0
  /** the crate within reach (its button up), or null */
  private at: Spot | null = null
  private readonly v = new GFX.Vector3()
  private readonly sphere = new GFX.Sphere(new GFX.Vector3(), 1.2)
  private readonly ringSphere = new GFX.Sphere(new GFX.Vector3(), CRATE_REACH + 0.3)
  /** every crate's circle the one material */
  private readonly ringMat = markerMaterial().mat
  /** (the harness) ms the last settle took */
  settleMs = 0

  constructor(private readonly h: CratesHost) {
    const b = new Builder(0xc7a7e5)
    lootCrate(b, SCALE)
    this.geo = b.geometry()
    this.mat = woodMaterial(h.atmos, h.shadow, h.tier, h.farGrid)
    this.plan()
    // ---- the button over it
    this.btn = Object.assign(document.createElement('button'), { className: 'oth-crate-btn', type: 'button' })
    this.btn.innerHTML = '<kbd>E</kbd><span>Open crate</span>'
    document.body.appendChild(this.btn)
    this.btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.open() })
    // E — before the winch's (it leaves E alone while a crate is in reach: main.ts) —, or a left click anywhere on the view
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyE' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !this.at || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return
      e.preventDefault(); e.stopImmediatePropagation()
      this.open()
    }, true)
    window.addEventListener('pointerdown', (e) => {
      if (!this.at || e.pointerType !== 'mouse' || e.button !== 0 || (e.target as HTMLElement | null)?.tagName !== 'CANVAS') return
      this.open()
    }, true)
  }

  /** THE DAY'S CRATES (2026-12-10 — the user: "make sure crates respawn every day"): today's places, ◆ and what this
   *  player has taken today. Made at the start and AGAIN WHEN THE DAY TURNS (UTC midnight — the daily crate's) while
   *  the game is open: yesterday's crates gone, today's standing, the taken list new. */
  private plan(): void {
    const h = this.h, M = h.map.meta, day = this.day
    const lines: [[number, number][][], number][] = [[M.trails?.lines ?? [], M.trails?.hw ?? 2.8], [M.outland?.trails?.lines ?? [], M.outland?.trails?.hw ?? 3.3]]
    let id = 0
    for (const [L, hw] of lines) for (let li = 0; li < L.length; li++) {
      const P = L[li]
      // (the first a hashed way along its line — the lines don't all start with one)
      let next = STEP * (0.25 + 0.6 * hash(li, hw, 3))
      let run = 0
      for (let i = 1; i < P.length; i++) {
        const dx = P[i][0] - P[i - 1][0], dz = P[i][1] - P[i - 1][1], d = Math.hypot(dx, dz)
        if (d < 1e-3) continue
        run += d
        if (run < next) continue
        next += STEP * (0.8 + 0.4 * hash(id, li, 5))
        const k = id++
        if (hash(day, k, 1) >= SHARE) continue
        const side = hash(day, k, 2) < 0.5 ? -1 : 1
        this.spots.push({ id: k, tx: P[i][0], tz: P[i][1], nx: (-dz / d) * side, nz: (dx / d) * side, hw, coins: 20 + 5 * Math.floor(hash(day, k, 4) * 9), state: 0, x: 0, y: 0, z: 0, rot: hash(day, k, 6) * Math.PI * 2, mesh: null, ring: null, solid: null, sure: false })
      }
    }
    // ---- what this player has had today
    if (h.saving) try {
      const s = JSON.parse(store.getItem(KEY) ?? 'null') as { day?: number; got?: number[] } | null
      if (s && s.day === day && Array.isArray(s.got)) for (const k of s.got) this.taken.add(k)
    } catch { /* (none kept) */ }
    for (const s of this.spots) if (this.taken.has(s.id)) s.state = 3
  }
  /** A NEW DAY while playing: yesterday's crates put away, today's planned (settled as you come near). */
  private newDay(): void {
    for (const s of this.spots) this.hide(s)
    this.spots.length = 0
    this.taken.clear()
    this.at = null
    this.btn.classList.remove('on')
    this.day = this.today()
    this.plan()
    this.h.toast('A new day — fresh crates by the roads', 4000)
  }

  /** Is a crate in reach — its button up? (the winch's E waits) */
  get near(): boolean { return !!this.at }

  /** Where today's crate of a place stands — settled once: either side of its track, three distances; null: nowhere. */
  /** A NEW GAME'S FIRST MINUTE (2026-12-10 — the user: "to make people play at least a minute we need something
   *  interesting at the beginning … make the circles thing"): crates on the first stretch of the way the GPS shows from
   *  the start (start.ts `starters`), each in its yellow circle — paid within seconds of driving off. Given with Hank's
   *  helper (a new game's — main.ts); put away with the day's at midnight, never kept: a new game's alone. */
  starter(pts: [number, number, number][]): void {
    pts.forEach(([x, z, coins], i) => {
      const id = 900000 + i
      if (this.spots.some((s) => s.id === id)) return
      this.spots.push({ id, tx: x, tz: z, nx: 1, nz: 0, hw: 0, coins, state: 0, x: 0, y: 0, z: 0, rot: hash(id, i, 6) * Math.PI * 2, mesh: null, ring: null, solid: null, sure: false, free: true })
    })
    this.t = 0
  }
  /** (a starter: the flattest dry, open spot within 14 m of its point — on the hillside under the knoll the slope's ~0.35) */
  private settleFree(s: Spot): void {
    const h = this.h, map = h.map, hx = LOOT_CRATE.hx * SCALE, hz = LOOT_CRATE.hz * SCALE, hy = (LOOT_CRATE.h * SCALE) / 2
    let best = Infinity
    // (the tutorial's crate — Tutorial.ts: in the open first, 6 m clear of any trunk — its ring is driven into, not threaded
    //  between spruces; then as any starter)
    for (const clear of s.id >= 900000 ? [6, 2.4] : [2.4]) {
    if (s.state === 1) break
    for (const r of [0, 3, 6, 9, 12, 14]) for (let k = 0; k < (r ? 10 : 1); k++) {
      const a = (k / 10) * Math.PI * 2, x = s.tx + Math.cos(a) * r, z = s.tz + Math.sin(a) * r, y = map.height(x, z)
      const w = map.waterLevel(x, z)
      if ((w !== null && y < w + 0.5) || map.lakeShore(x, z, y, 0.5) || map.drowned(x, z)) continue
      const sl = Math.hypot(map.height(x + 0.8, z) - map.height(x - 0.8, z), map.height(x, z + 0.8) - map.height(x, z - 0.8)) / 1.6
      if (sl > 0.5) continue
      if (map.trackDist(x, z) < 5 || map.roadEdge(x, z) < 2.5 || map.pathEdge(x, z) < 1.5) continue
      if (h.tree(x, z, clear) || h.rock(x, z, 2.2) || !h.boxFree(x, z, s.rot, hx + 0.3, hz + 0.3, hy)) continue
      const score = sl * 20 + r
      if (score < best) { best = score; s.x = x; s.z = z; s.y = y - 0.03; s.state = 1 }
    }
    }
  }

  private settle(s: Spot): void {
    const t0 = performance.now(), h = this.h, map = h.map, hx = LOOT_CRATE.hx * SCALE, hz = LOOT_CRATE.hz * SCALE, hy = (LOOT_CRATE.h * SCALE) / 2
    s.state = 2
    if (s.free) { this.settleFree(s); this.settleMs = performance.now() - t0; return }
    for (const side of [1, -1]) for (const off of [5 + 7 * hash(this.day, s.id, 7), 5, 9]) {
      const x = s.tx + s.nx * side * (s.hw + off), z = s.tz + s.nz * side * (s.hw + off)
      if (Math.abs(x) > map.play - 80 || Math.abs(z) > map.play - 80) continue
      const y = map.height(x, z)
      // dry, and not the lake's bank; not steep; off every track and road; clear of trunks, boulders and buildings
      const w = map.waterLevel(x, z)
      if ((w !== null && y < w + 0.5) || map.lakeShore(x, z, y, 0.5) || map.drowned(x, z)) continue
      const sx = map.height(x + 0.8, z) - map.height(x - 0.8, z), sz = map.height(x, z + 0.8) - map.height(x, z - 0.8)
      if (Math.hypot(sx, sz) / 1.6 > 0.3) continue
      if (map.trackDist(x, z) < s.hw + 2.5 || map.trailDist(x, z) < Math.min(7.5, s.hw + 2.5) || map.roadEdge(x, z) < 2.5 || map.pathEdge(x, z) < 1.5) continue
      if (h.tree(x, z, 2.4) || h.rock(x, z, 2.2) || !h.boxFree(x, z, s.rot, hx + 0.3, hz + 0.3, hy)) continue
      s.x = x; s.z = z; s.y = y - 0.03
      s.state = 1
      break
    }
    this.settleMs = performance.now() - t0
  }

  private show(s: Spot): void {
    const h = this.h, map = h.map
    const m = new GFX.Mesh(this.geo, this.mat)
    // (it sits on the slope it stands on)
    const n = new GFX.Vector3(map.height(s.x - 0.6, s.z) - map.height(s.x + 0.6, s.z), 1.2, map.height(s.x, s.z - 0.6) - map.height(s.x, s.z + 0.6)).normalize()
    m.quaternion.setFromUnitVectors(new GFX.Vector3(0, 1, 0), n).multiply(new GFX.Quaternion().setFromAxisAngle(new GFX.Vector3(0, 1, 0), s.rot))
    m.position.set(s.x, s.y, s.z)
    m.updateMatrixWorld(true)
    h.scene.add(m)
    s.mesh = m
    // (its circle — the reach the button comes up in)
    s.ring = markerMesh(s.x, s.z, reachOf(s.id), 1.1, (x, z) => map.height(x, z), this.ringMat)
    h.scene.add(s.ring)
    const hy = (LOOT_CRATE.h * SCALE) / 2
    s.solid = h.solid(s.x, s.y + hy, s.z, s.rot, LOOT_CRATE.hx * SCALE, hy, LOOT_CRATE.hz * SCALE)
  }
  private hide(s: Spot): void {
    if (s.mesh) { s.mesh.removeFromParent(); s.mesh = null }
    if (s.ring) { s.ring.removeFromParent(); s.ring.geometry.dispose(); s.ring = null }
    s.solid?.(); s.solid = null
  }

  /** (the tutorial) where its crate really stands — up to 14 m from the point asked for; null: not settled yet */
  get starterAt(): { x: number; z: number } | null { const s = this.spots.find((q) => q.id >= 900000 && !this.taken.has(q.id)); return s && (s.x || s.z) ? { x: s.x, z: s.z } : null }
  /** (the tutorial) a new game's starter crates opened so far */
  get startersOpened(): number { let n = 0; for (const id of this.taken) if (id >= 900000) n++; return n }
  /** The crate in reach opened: paid, gone, kept as taken. */
  open(): void {
    const s = this.at
    if (!s || s.state !== 1 || this.h.idle()) return
    s.state = 3
    this.taken.add(s.id)
    if (this.h.saving) try { store.setItem(KEY, JSON.stringify({ day: this.day, got: [...this.taken] })) } catch { /* (private mode: this page's alone) */ }
    this.h.puff(s.x, s.y + 0.4, s.z)
    this.hide(s)
    this.at = null
    this.btn.classList.remove('on')
    this.h.pay(s.coins)
    this.h.toast(`Crate — +${s.coins} ◆`, 3000)
    this.h.chime()
  }

  /** Each frame: 4 times a second the crates round the player stood up or put away and the one in reach found; every
   *  frame the ones standing culled, and the button kept over its crate. */
  update(dt: number, view: GFX.Frustum): void {
    const h = this.h
    // (the day turned while playing: today's crates — looked at twice a minute)
    if ((this.dayT -= dt) <= 0) { this.dayT = 30; if (this.today() !== this.day) this.newDay() }
    if ((this.t -= dt) <= 0) {
      this.t = 0.25
      const p = h.pos(), idle = h.idle()
      let at: Spot | null = null, best = Infinity
      let settled = false
      for (const s of this.spots) {
        if (s.state >= 2) continue
        const d = Math.hypot(s.tx - p.x, s.tz - p.z)
        // (a starter settled at once, from wherever — the first view shows its circle down the hill)
        if (s.state === 0) { if ((d < SETTLE || s.free) && !settled && !idle) { this.settle(s); settled = true } continue }
        const dc = Math.hypot(s.x - p.x, s.z - p.z)
        if (!s.sure && dc < SURE) {
          s.sure = true
          // (its own box out of the way for the look)
          s.solid?.(); s.solid = null
          if (!h.boxFree(s.x, s.z, s.rot, LOOT_CRATE.hx * SCALE + 0.2, LOOT_CRATE.hz * SCALE + 0.2, (LOOT_CRATE.h * SCALE) / 2)) { this.hide(s); s.state = 2; continue }
          if (s.mesh) s.solid = h.solid(s.x, s.y + (LOOT_CRATE.h * SCALE) / 2, s.z, s.rot, LOOT_CRATE.hx * SCALE, (LOOT_CRATE.h * SCALE) / 2, LOOT_CRATE.hz * SCALE)
        }
        if (dc < NEAR && !s.mesh) this.show(s)
        else if (dc > NEAR + 30 && s.mesh) this.hide(s)
        if (dc < reachOf(s.id) && dc < best && Math.abs(p.y - s.y) < 4) { best = dc; at = s }
      }
      this.at = idle ? null : at
      if (!this.at) this.btn.classList.remove('on')
      this.btn.classList.toggle('touch', h.touch())
    }
    const hz = h.horizon()
    for (const s of this.spots) {
      const m = s.mesh
      if (!m) continue
      this.sphere.center.set(s.x, s.y + 0.4, s.z)
      m.visible = view.intersectsSphere(this.sphere) && !hz.hidden(s.x - 1, s.z - 1, s.x + 1, s.z + 1, s.y + 1)
      if (s.ring) { const rr = reachOf(s.id); this.ringSphere.center.set(s.x, s.y + 0.5, s.z); this.ringSphere.radius = rr + 0.3; s.ring.visible = view.intersectsSphere(this.ringSphere) && !hz.hidden(s.x - rr, s.z - rr, s.x + rr, s.z + rr, s.y + 1.2) }
    }
    // the button: over the crate where it shows; the crate out of the view (behind the car's own camera) — low in the
    // middle of the screen, still to be tapped
    const s = this.at
    if (!s) return
    const v = this.v.set(s.x, s.y + LOOT_CRATE.h * SCALE + 0.55, s.z).project(h.camera)
    const W = innerWidth, H = innerHeight
    let x = (v.x * 0.5 + 0.5) * W, y = (1 - (v.y * 0.5 + 0.5)) * H
    if (v.z > 1 || v.z < -1 || x < 70 || x > W - 70 || y < 60 || y > H - 90) { x = W / 2; y = H * 0.7 }
    this.btn.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
    this.btn.classList.add('on')
  }
}
