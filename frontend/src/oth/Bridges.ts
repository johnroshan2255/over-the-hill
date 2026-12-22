import { urlParams } from '../devtools'
import * as GFX from './gfx'
import { ATMOS_GLSL, FRAG_OUT, type Atmosphere } from './Atmosphere'
import { SNOWCAP_GLSL, SNOWLAND_GLSL } from './snowland'
import { PAINT_GLSL } from './paint'
import { ROCK_RELIEF_GLSL } from './rockRelief'
import type { Horizon } from './Horizon'
import { type Bridge, deckY, type MapData } from './MapData'
import type { Tier } from './quality'
import { SHADOW_GLSL, type TerrainShadow } from './TerrainShadow'
import { separateCoplanar } from './coplanar'

/** ?coplanar=0: the builder's pieces left in one plane where they lie (the A/B — coplanar.ts) */
const COPLANAR = typeof location === 'undefined' || urlParams().get('coplanar') !== '0'
/** ?bridgedeck=old: the plank bridges' deck as before 2026-12-17 (Builder.bridge) */
const OLD_DECK = typeof location !== 'undefined' && urlParams().get('bridgedeck') === 'old'

/**
 * THE OVERLAP PASS IN WORKERS (coplanar.worker.ts — 2026-12-15: 2.7 s of the load's main thread at a 4× slower CPU; a
 * 4 GB HD 620 laptop showed "Page Unresponsive"). `geometry(…, true)` lays the geometry as built and hands the pass to
 * one of up to two workers; `splitMeshes` adds each mesh to its group only once its moved positions are in (before
 * it's ever drawn), and World.build waits for them all (`coplanarSettled`) before the world is shown. A worker that
 * fails or says nothing for 8 s: the pass here, as before. `?cpworker=0`: here, as before (the A/B).
 */
let cpPool: Worker[] | null | undefined
let cpAsk = 0
/** THE QUEUE (2026-12-21, optimizing the load): one job a worker at a time, the NEAREST to the start's view first — in
 *  the order built, the start waited ~1 s for its few near meshes behind the far ones */
const cpQueue: { d: number; post: (w: Worker) => void }[] = []
const cpIdle: Worker[] = []
let cpFocus: { x: number; z: number } | null = null
/** where the game starts (main.ts, before the world is built): its meshes' passes first */
/** … and where that is (Buildings.ts: the nearest places' models first) */
export const buildFocus = (): { x: number; z: number } | null => cpFocus
export function coplanarFocus(x: number, z: number): void { cpFocus = { x, z } }
function cpNext(w: Worker): void {
  if (!cpQueue.length) { cpIdle.push(w); return }
  let b = 0
  for (let i = 1; i < cpQueue.length; i++) if (cpQueue[i].d < cpQueue[b].d) b = i
  const j = cpQueue[b]
  cpQueue[b] = cpQueue[cpQueue.length - 1]
  cpQueue.pop()
  j.post(w)
}
function cpSubmit(d: number, post: (w: Worker) => void): boolean {
  const w0 = cpWorker()
  if (!w0) return false
  cpQueue.push({ d, post })
  const w = cpIdle.pop()
  if (w) cpNext(w)
  return true
}
type CpSaid = { id: number; loc: Float64Array; pairs: number; faces: number }
const cpWaits = new Map<number, (d: CpSaid | null) => void>()
const cpPending: Promise<unknown>[] = []
/** each pending pass's box (its mesh's, as laid): the start waits only for those near it */
const cpBox = new Map<Promise<unknown>, GFX.Box3>()
function cpWorker(): Worker | null {
  if (typeof Worker === 'undefined' || (typeof location !== 'undefined' && urlParams().get('cpworker') === '0')) return null
  if (cpPool === undefined) {
    try {
      const n = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 2))   // (up to six where there are the cores — 2026-12-21: three left the start waiting ~1.1 s)
      cpPool = []
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./coplanar.worker.ts', import.meta.url), { type: 'module' })
        w.onmessage = (e: MessageEvent<CpSaid & { error?: string }>) => { const f = cpWaits.get(e.data.id); cpWaits.delete(e.data.id); f?.(e.data.error ? null : e.data); cpNext(w) }
        // (one fails — its script not served, a host's rule against workers: none asked again, every wait answered)
        w.onerror = () => { for (const x of cpPool ?? []) x.terminate(); cpPool = null; cpIdle.length = 0; for (const f of cpWaits.values()) f(null); cpWaits.clear(); cpQueue.length = 0 }
        cpPool.push(w)
        cpIdle.push(w)
        // (two each: the next one in its hands already when it's done — 2026-12-22, the main thread is busy building and hands
        //  over late: ~0.4 s of a slow CPU's load waited on workers with nothing to do)
        cpIdle.unshift(w)
      }
    } catch { cpPool = null }
  }
  return cpPool?.length ? cpPool[0] : null
}
/** Every overlap pass handed to the workers so far, done (World.build: before the world is shown). */
export function coplanarSettled(): Promise<void> { return Promise.all(cpPending.splice(0)).then(() => {}) }
/** (2026-12-21, optimizing the load) only the passes within r m of (x, z) — what the start's view shows; the rest go on
 *  in the workers, each mesh into the world when its positions are in (far off, past the haze: never seen arriving) */
export function coplanarNear(x: number, z: number, r: number): Promise<void> {
  const v = new GFX.Vector3(x, 0, z)
  const near = cpPending.filter((p) => { const b = cpBox.get(p); if (!b) return true; v.y = (b.min.y + b.max.y) / 2; return b.distanceToPoint(v) < r })
  return Promise.all(near).then(() => {})
}
/** a geometry's pass still in a worker → when its positions are in */
const cpDone = new WeakMap<GFX.BufferGeometry, Promise<void>>()

/**
 * BRIDGES — Over-the-Hill plank bridges where the tracks cross the river (scripts/oth/terrain.py places them, the
 * track ramps up to each deck): weathered PLANKS laid across three long STRINGERS, each plank its own length, tone and
 * a slight skew; log POSTS standing in the water every ~6 m with a cap beam across, a low CURB log along each edge and
 * a log RAIL on the posts. A mesh per bridge (~10 k vertices in all, one material: drawn only when in view and not
 * behind the hills — `cull`), flat-shaded wood in this world's light (the terrain's baked sun shadow, the headlights).
 * The physics (Physics.ts) gives each a deck, curbs and rails to drive on.
 * A ROPE BRIDGE (the desert's gorge, 2026-11-02 — Over the Hill's Algeria): planks on two cables hanging in a sag, a
 * rope handrail each side tied down to the deck edge every couple of metres, A-frame log towers at both ends, the cables
 * anchored back into the ground behind them.
 */
export class Bridges {
  readonly group = new GFX.Group()
  /** The hills' occlusion (main.ts). */
  horizon: Horizon | null = null
  private parts: CullPart[] = []

  constructor(map: MapData, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4) {
    const list = map.meta.bridges ?? []
    if (!list.length) return
    const b = new Builder(0x1b0a7d), ranges: [number, number][] = []
    for (const br of list) { const from = b.count; if (br.kind === 'rope') b.ropeBridge(br, map); else b.bridge(br, map); ranges.push([from, b.count]) }
    this.parts = splitMeshes(b, ranges, woodMaterial(atmos, shadow, tier, farGrid), this.group)
  }

  /** Skip the bridges the hills hide (once a frame; the view culls the rest). */
  cull(): void { cullHidden(this.parts, this.horizon) }
}

/** The wood's (and the landmarks') material: vertex colours, a stretched grain, this world's light; `glow` (a vertex
 *  attribute) burns warm at night — a cabin's window, a lantern. */
/** (own: a vertex shader of its own and its uniforms — the props' light and colour kept; Flowers.ts: the grass's wind) */
export function woodMaterial(atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4, map?: GFX.Texture, cabin = false, own?: { vertexShader: string; uniforms: Record<string, GFX.IUniform> }): GFX.ShaderMaterial {
  return new GFX.ShaderMaterial({
    glslVersion: GFX.GLSL3,
    uniforms: { ...atmos.uniforms, ...shadow.uniforms, ...(own?.uniforms ?? {}), uFarGrid: { value: farGrid }, ...(map ? { uMap: { value: map } } : {}),
      // (the Wardens' REGIONS — Wardens.ts sets them on ITS material: x, z, radius, on; all off here)
      uRegion0: { value: new GFX.Vector4(0, 0, 1, 0) }, uRegion1: { value: new GFX.Vector4(0, 0, 1, 0) }, uRegion2: { value: new GFX.Vector4(0, 0, 1, 0) }, uRegion3: { value: new GFX.Vector4(0, 0, 1, 0) } },
    // (map: a baked paint image × the vertex colour — the plane.s worn paint, Plane.ts)
    defines: { ...(tier.spec ? { OTH_SPEC: '' } : {}), ...(tier.rockRelief ? { OTH_ROCK_RELIEF: '' } : {}), ...(map ? { OTH_MAP: '' } : {}), ...(cabin ? { OTH_CABIN: '' } : {}) },
    vertexShader: own?.vertexShader ?? VERT,
    fragmentShader: FRAG,
  })
}

/** Collects boxes, logs, quads and triangles (flat normals, a colour each, a night glow) into one geometry. */
/** The surfaces a Builder's pieces can take (setSurf): the props' / landmarks' one material shades each its own way. */
// (7 turf, 8 cliff: the cave world's — removed with it 2026-12-02; the numbers kept)
export const SURF = { wood: 0, stone: 1, metal: 2, fabric: 3, plain: 4, lamp: 5, eerie: 6, masonry: 9, megalith: 10 } as const

/** A MODELLED thing offered in place of what a Kit function would build (Landmarks — Buildings.ts / places.py): its
 *  model's name, where (the builder's frame), turned rot; tint its BODY paint, tilt (about its own x, z), scale. True:
 *  taken (it's drawn as the model — build nothing). */
export type ModelSink = (name: string, x: number, y: number, z: number, rot: number, o?: { tint?: readonly number[]; tiltX?: number; tiltZ?: number; scale?: [number, number, number] }) => boolean

export class Builder {
  /** Where modelled props go (Landmarks sets it while it builds a place with models; null: built here). */
  sink: ModelSink | null = null
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly col: number[] = []
  private readonly glw: number[] = []
  private readonly idx: number[] = []
  /** where each piece (a box, a log, a quad …) starts — coplanar.ts holds pieces in one plane apart */
  private readonly starts: number[] = []
  /** (the triangles' list's length where each piece starts — geometry(): a range's triangles found at once, not by a walk
   *  over every triangle the builder holds, for every range: a big place in many meshes was that walk squared) */
  private readonly idxAt: number[] = []
  private piece(): void { if (this.starts[this.starts.length - 1] !== this.count) { this.starts.push(this.count); this.idxAt.push(this.idx.length) } }
  /** the last piece starting at or before vertex v (−1: none) */
  private pieceAt(v: number): number { let lo = 0, hi = this.starts.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (this.starts[m] <= v) { r = m; lo = m + 1 } else hi = m - 1 } return r }
  private glowNow = 0
  private surfNow = 0
  /** The glow of what's added from now on (0: none; 1: a lit window at night). */
  setGlow(v: number): void {
    while (this.glw.length < this.count) this.glw.push(this.glowNow + 2 * this.surfNow)
    this.glowNow = v
  }
  /** THE SURFACE of what's added from now on (2026-11-06, the user: "materials … not flat colours"): SURF.wood (the
   *  default: the grain), stone, metal (painted, rusting at its edges), fabric (a soft weave), plain (paint, glass,
   *  rubber: no grain). Packed with the glow in one attribute (glow + 2 × surface): no new vertex data. */
  setSurf(k: number): void {
    this.setGlow(this.glowNow)
    this.surfNow = k
  }
  private s: number

  constructor(seed: number) { this.s = seed >>> 0 }
  /** Take `o`'s random sequence, surface and glow where they stand: a piece built here comes out as it would in `o`
   *  (and `o.takeState(this)` after it, `o` goes on as if it had built it — Wonders' lookouts, one builder a tile). */
  takeState(o: Builder): this { this.s = o.s; this.setSurf(o.surfNow); this.setGlow(o.glowNow); return this }
  /** what coplanar.ts did over every builder's geometries (its time — __oth.coplanar; `slow`: each geometry that took
   *  over 15 ms) */
  static readonly coplanar = { ms: 0, pairs: 0, faces: 0, slow: [] as string[] }

  rnd(): number {
    this.s = (Math.imul(this.s ^ (this.s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0
    return this.s / 4294967296
  }

  /** Weathered wood: warm brown, a few planks a little greyer, every piece its own tone. (2026-11-04 — the user:
   *  "bridges must look wooden": a pale, half-grey wood read near white in the desert's light — a deeper, warmer brown,
   *  hardly any grey; the same draws, so no plank moves) */
  wood(dark = 1): [number, number, number] {
    const k = (0.8 + 0.4 * this.rnd()) * dark, grey = this.rnd() * 0.2
    const r = 0.155 * (1 - grey) + 0.15 * grey, g = 0.08 * (1 - grey) + 0.11 * grey, b = 0.038 * (1 - grey) + 0.08 * grey
    return [r * k, g * k, b * k]
  }

  /** A box: centre c, unit axes u (half size hu), v (hv), w (hw). */
  box(c: GFX.Vector3, u: GFX.Vector3, v: GFX.Vector3, w: GFX.Vector3, hu: number, hv: number, hw: number, color: [number, number, number]): void {
    this.piece()
    const faces: [GFX.Vector3, GFX.Vector3, GFX.Vector3, number, number, number][] = [
      [u, v, w, hu, hv, hw], [u.clone().negate(), w, v, hu, hw, hv],
      [v, w, u, hv, hw, hu], [v.clone().negate(), u, w, hv, hu, hw],
      [w, u, v, hw, hu, hv], [w.clone().negate(), v, u, hw, hv, hu],
    ]
    for (const [n, a, bb, hn, ha, hb] of faces) {
      const base = this.pos.length / 3
      const fc = c.clone().addScaledVector(n, hn)
      for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = fc.clone().addScaledVector(a, sa * ha).addScaledVector(bb, sb * hb)
        this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(...color)
      }
      // (wound to face n: a × b = n for the first face; the rest are built the same way)
      const cross = new GFX.Vector3().crossVectors(a, bb).dot(n) > 0
      if (cross) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
      else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2)
    }
  }

  /** A log from a to b, radius r, 6 sides, flat-shaded, capped. */
  log(a: GFX.Vector3, b: GFX.Vector3, r: number, color: [number, number, number]): void {
    this.piece()
    const axis = new GFX.Vector3().subVectors(b, a).normalize()
    const u = new GFX.Vector3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? new GFX.Vector3(0, 1, 0) : new GFX.Vector3(1, 0, 0)).normalize()
    const w = new GFX.Vector3().crossVectors(axis, u)
    const S = 6
    const ring = (c: GFX.Vector3, k: number) => {
      const t = ((k % S) / S) * Math.PI * 2 + 0.3
      return c.clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(w, Math.sin(t) * r)
    }
    for (let k = 0; k < S; k++) {
      const p0 = ring(a, k), p1 = ring(a, k + 1), p2 = ring(b, k + 1), p3 = ring(b, k)
      const n = new GFX.Vector3().subVectors(p1, p0).cross(new GFX.Vector3().subVectors(p3, p0)).normalize()
      const base = this.pos.length / 3
      const shade = 0.92 + 0.12 * this.rnd()
      for (const p of [p0, p1, p2, p3]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(color[0] * shade, color[1] * shade, color[2] * shade) }
      // (outward: flip if the normal points at the axis)
      const mid = new GFX.Vector3().addVectors(p0, p2).multiplyScalar(0.5)
      const toAxis = new GFX.Vector3().subVectors(a, mid).addScaledVector(axis, -new GFX.Vector3().subVectors(a, mid).dot(axis))
      if (n.dot(toAxis) > 0) { for (let q = 0; q < 4; q++) { const o = (base + q) * 3; this.nor[o] *= -1; this.nor[o + 1] *= -1; this.nor[o + 2] *= -1 } this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2) }
      else this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
    // end caps (a lighter cut face)
    for (const [c, s] of [[a, -1], [b, 1]] as const) {
      const n = axis.clone().multiplyScalar(s), base = this.pos.length / 3
      this.pos.push(c.x, c.y, c.z); this.nor.push(n.x, n.y, n.z); this.col.push(color[0] * 1.35, color[1] * 1.3, color[2] * 1.2)
      for (let k = 0; k < S; k++) { const p = ring(c, k); this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(color[0] * 1.35, color[1] * 1.3, color[2] * 1.2) }
      for (let k = 0; k < S; k++) {
        const i1 = base + 1 + k, i2 = base + 1 + ((k + 1) % S)
        if (s > 0) this.idx.push(base, i1, i2); else this.idx.push(base, i2, i1)
      }
    }
  }

  bridge(br: Bridge, map: MapData): void {
    // (the deck slopes from y0 to y1 with its road: planks square to it, posts and the ground plumb)
    const a = new GFX.Vector3(br.x0, br.y0, br.z0), b = new GFX.Vector3(br.x1, br.y1, br.z1)
    const L = a.distanceTo(b), along = new GFX.Vector3().subVectors(b, a).normalize()
    const up = new GFX.Vector3(0, 1, 0), across = new GFX.Vector3().crossVectors(up, along).normalize()
    const deckUp = new GFX.Vector3().crossVectors(along, across).normalize()
    const half = br.w / 2
    // THE DECK LAID BY HAND (2026-12-17 — the user's picture of a backwoods crossing: "bridges look like this"): a
    // floor of CROSS PLANKS, each its own width with gaps of its own between (the stringers show through), two WHEEL
    // TRACKS of long planks laid along on top (three side by side a track, pieces of 2.4–4.2 m butted end to end,
    // staggered), and here and there a short REPAIR BOARD thrown across the floor beside the tracks at an angle. All
    // weathered grey-olive. The physics' deck is flat at 0: the tracks' tops +3.5 cm over it, the floor's −3.5 — a wheel
    // on either never visibly in or above the wood. (A BROKEN bridge — the island's, isle.ts — as before: a cross plank
    // gone here and there, never two side by side, one loose and rolled, some rotten dark.) ?bridgedeck=old: as before
    const broken = br.kind === 'broken'
    if (OLD_DECK) this.oldDeck(a, along, across, deckUp, L, half, broken)
    else {
      const deck = (k = 1): [number, number, number] => { const t = this.wood(k), g = 0.55 + 0.25 * this.rnd(); return [t[0] * (1 - g) + 0.118 * g * k, t[1] * (1 - g) + 0.108 * g * k, t[2] * (1 - g) + 0.066 * g * k] }
      // (the floor: from 0.3 m before the deck to 0.3 m past it)
      let t = -0.3, gone = false, i = 0
      while (t < L + 0.3) {
        const hw = 0.11 + 0.05 * this.rnd(), gap = 0.05 + 0.15 * this.rnd() * this.rnd()
        const tc = t + hw
        t = tc + hw + gap
        if (tc + hw > L + 0.5) break
        const skew = (this.rnd() - 0.5) * 0.012
        let ax = across.clone().applyAxisAngle(deckUp, skew), al = along.clone().applyAxisAngle(deckUp, skew), up = deckUp
        const c = a.clone().addScaledVector(along, tc).addScaledVector(across, (this.rnd() - 0.5) * 0.2).addScaledVector(deckUp, -0.08 + (this.rnd() - 0.5) * 0.01)
        let tone = deck(0.82 + 0.18 * this.rnd())
        i++
        if (broken) {
          const r = this.rnd()
          if (!gone && i > 8 && tc < L - 3 && r < 0.07) { gone = true; continue }
          gone = false
          if (r > 0.9) { const roll = (this.rnd() - 0.5) * 0.07; ax = ax.clone().applyAxisAngle(al, roll); up = deckUp.clone().applyAxisAngle(al, roll); c.addScaledVector(deckUp, 0.02) }
          if (r > 0.7 && r <= 0.9) tone = deck(0.5 + 0.2 * this.rnd())
        }
        this.box(c, ax, up, al, half + (this.rnd() - 0.5) * 0.24, 0.045, hw - 0.005, tone)
      }
      // (the wheel tracks: at ±0.88 m, three planks 0.28 m wide each, 0.31 apart; their pieces butted, staggered)
      for (const side of [-1, 1]) for (let p = -1; p <= 1; p++) {
        const o = side * 0.88 + p * 0.31
        // (staggered by the first piece's own length — never out past the deck's ends onto the road)
        let u = -0.25, first = true
        while (u < L + 0.25) {
          const len = Math.min(first ? 0.8 + this.rnd() * 2.6 : 2.4 + this.rnd() * 1.8, L + 0.25 - u)
          first = false
          if (len > 0.5) {
            const yaw = (this.rnd() - 0.5) * 0.012
            const ax = across.clone().applyAxisAngle(deckUp, yaw), al = along.clone().applyAxisAngle(deckUp, yaw)
            const c = a.clone().addScaledVector(along, u + len / 2).addScaledVector(across, o + (this.rnd() - 0.5) * 0.02).addScaledVector(deckUp, 0.003)
            this.box(c, ax, deckUp, al, 0.14, 0.035, len / 2 - 0.02, deck(0.95 + 0.2 * this.rnd()))
          }
          u += len + 0.03 + this.rnd() * 0.1
        }
      }
      // (repair boards: on the floor between a track and the curb, one every ~5 m a side, laid at an angle)
      const zIn = 0.88 + 0.31 + 0.14 + 0.08, zOut = half - 0.4
      for (const side of [-1, 1]) for (let u = 2 + this.rnd() * 3; u < L - 2; u += 3.5 + this.rnd() * 4) {
        if (this.rnd() < 0.3) continue
        const th = (this.rnd() - 0.5) * 1.6, len = 0.9 + this.rnd() * 0.9
        const ext = (len / 2) * Math.abs(Math.sin(th)) + 0.13 * Math.abs(Math.cos(th))
        if (zOut - zIn < 2 * ext) continue
        const o = side * (zIn + ext + this.rnd() * (zOut - zIn - 2 * ext))
        const ax = across.clone().applyAxisAngle(deckUp, th), al = along.clone().applyAxisAngle(deckUp, th)
        const c = a.clone().addScaledVector(along, u).addScaledVector(across, o).addScaledVector(deckUp, 0.003)
        this.box(c, ax, deckUp, al, 0.13, 0.035, len / 2, deck(0.9 + 0.2 * this.rnd()))
      }
    }
    // STRINGERS under the planks
    for (const o of [-half + 0.45, 0, half - 0.45]) {
      const c = a.clone().addScaledVector(along, L / 2).addScaledVector(across, o).addScaledVector(deckUp, -0.25)
      this.box(c, across, deckUp, along, 0.13, 0.14, L / 2 + 0.4, this.wood(0.75))
    }
    // POSTS every ~6 m (and at both ends), a cap beam across each pair; the RAIL logs on top, a CURB log each edge
    const k = Math.max(2, Math.round(L / 6) + 1)
    // (broken: a post LEANING, one SNAPPED off at the deck — the rail's tops each side, where its rail can hang from)
    const tops: (GFX.Vector3 | null)[][] = [[], []]
    for (let i = 0; i < k; i++) {
      const t = (i / (k - 1)) * L
      const c = a.clone().addScaledVector(along, t)
      for (const sd of [-1, 1]) {
        const p = c.clone().addScaledVector(across, sd * (half + 0.18))
        const ground = map.height(p.x, p.z)
        let top = new GFX.Vector3(p.x, c.y + 0.95, p.z)
        if (broken && i > 0 && i < k - 1) {
          const r = this.rnd()
          if (r < 0.14) top = new GFX.Vector3(p.x, c.y + 0.12 + 0.2 * this.rnd(), p.z)
          else if (r < 0.42) top.addScaledVector(across, sd * (0.1 + 0.22 * this.rnd())).addScaledVector(along, (this.rnd() - 0.5) * 0.3)
        }
        this.log(new GFX.Vector3(p.x, Math.min(ground, c.y - 1) - 0.6, p.z), top, 0.15, this.wood(0.8))
        tops[sd > 0 ? 1 : 0].push(top.y > c.y + 0.6 ? top.clone().setY(top.y - 0.13) : null)
      }
      const cap = c.clone().addScaledVector(deckUp, -0.52)
      this.box(cap, across, deckUp, along, half + 0.35, 0.13, 0.16, this.wood(0.7))
    }
    if (broken) { this.brokenRails(br, map, a, along, across, deckUp, half, tops); return }
    for (const sd of [-1, 1]) {
      const e0 = a.clone().addScaledVector(across, sd * (half + 0.18)), e1 = b.clone().addScaledVector(across, sd * (half + 0.18))
      this.log(e0.setY(e0.y + 0.82), e1.setY(e1.y + 0.82), 0.1, this.wood(0.9))
      const c0 = a.clone().addScaledVector(across, sd * (half - 0.14)).addScaledVector(along, -0.2), c1 = b.clone().addScaledVector(across, sd * (half - 0.14)).addScaledVector(along, 0.2)
      this.log(c0.setY(c0.y + 0.1), c1.setY(c1.y + 0.1), 0.12, this.wood(0.85))
    }
  }

  /** The deck as it was before 2026-12-17 (?bridgedeck=old): planks across, ~0.26 m wide, a thin gap, each skewed a little. */
  private oldDeck(a: GFX.Vector3, along: GFX.Vector3, across: GFX.Vector3, deckUp: GFX.Vector3, L: number, half: number, broken: boolean): void {
    // PLANKS: across the bridge, ~0.26 m wide with a thin gap, each a little longer / shorter, skewed, its own tone
    // (each plank's skew kept within 3 cm at its ends of the one before's: skewed apart they ran into each other's ends —
    //  faces in one plane, docs/ZFIGHT.md)
    // (a BROKEN bridge — the island's, isle.ts: a plank gone here and there — never two side by side: the deck's
    //  whole to the wheels (Physics), the gaps the eye's —, one LOOSE and rolled on its stringers, some rotten dark)
    const P = 0.29, n = Math.floor((L + 0.6) / P)
    let was = 0, gone = false
    for (let i = 0; i < n; i++) {
      const t = -0.3 + (i + 0.5) * ((L + 0.6) / n)
      const lim = 0.03 / (half + 0.11)
      const skew = (was = was + Math.max(-lim, Math.min(lim, (this.rnd() - 0.5) * 0.05 - was)))
      let ax = across.clone().applyAxisAngle(deckUp, skew), al = along.clone().applyAxisAngle(deckUp, skew), up = deckUp
      const c = a.clone().addScaledVector(along, t).addScaledVector(across, (this.rnd() - 0.5) * 0.14)
      c.addScaledVector(deckUp, -0.055 + (this.rnd() - 0.5) * 0.025)
      let tone = this.wood()
      if (broken) {
        const r = this.rnd()
        if (!gone && i > 8 && i < n - 8 && r < 0.07) { gone = true; continue }
        gone = false
        if (r > 0.9) { const roll = (this.rnd() - 0.5) * 0.07; ax = ax.clone().applyAxisAngle(al, roll); up = deckUp.clone().applyAxisAngle(al, roll); c.addScaledVector(deckUp, 0.025) }
        if (r > 0.7 && r <= 0.9) tone = this.wood(0.55 + 0.2 * this.rnd())
      }
      this.box(c, ax, up, al, half + (this.rnd() - 0.5) * 0.22, 0.055, 0.125, tone)
    }
  }

  /** THE BROKEN BRIDGE's rails and curbs (isle.ts): each rail a log post to post — most still there, some gone, some
   *  SNAPPED and hanging into the water from the post that holds them; the curbs with gaps; and beside it the OLD
   *  BRIDGE's stumps out of the lake, a few planks afloat. */
  private brokenRails(br: Bridge, map: MapData, a: GFX.Vector3, along: GFX.Vector3, across: GFX.Vector3, deckUp: GFX.Vector3, half: number, tops: (GFX.Vector3 | null)[][]): void {
    const L = Math.hypot(br.x1 - br.x0, br.z1 - br.z0, br.y1 - br.y0), level = map.meta.water.lake.level
    for (const [si, sd] of [[0, -1], [1, 1]] as const) {
      const T = tops[si]
      for (let i = 0; i + 1 < T.length; i++) {
        const p0 = T[i], p1 = T[i + 1], r = this.rnd()
        if (p0 && p1 && r < 0.64) { this.log(p0, p1, 0.1, this.wood(0.85 + 0.15 * this.rnd())); continue }
        if (r > 0.86 || !(p0 || p1)) continue
        // hanging: from the post still standing, its far end down by the deck's side, toward the water
        const from = (p0 ?? p1)!, to = (p0 ? p1 ?? from.clone().addScaledVector(along, 6) : p0 ?? from.clone().addScaledVector(along, -6)).clone()
        to.lerp(from, 0.35).addScaledVector(across, sd * (0.35 + 0.3 * this.rnd()))
        to.y = Math.max(level - 0.3, from.y - 1.6 - this.rnd() * 0.8)
        this.log(from, to, 0.1, this.wood(0.75))
      }
      // the curb: 6 m pieces, a gap in one in five
      const m = Math.max(1, Math.round(L / 6))
      for (let i = 0; i < m; i++) {
        if (this.rnd() < 0.2) continue
        const c0 = a.clone().addScaledVector(along, (i / m) * L + 0.1).addScaledVector(across, sd * (half - 0.14)), c1 = a.clone().addScaledVector(along, ((i + 1) / m) * L - 0.1).addScaledVector(across, sd * (half - 0.14))
        this.log(c0.addScaledVector(deckUp, 0.1), c1.addScaledVector(deckUp, 0.1), 0.12, this.wood(0.85))
      }
    }
    // THE OLD BRIDGE beside it: its posts' stumps out of the water every ~6 m, 8 m off to the side, a gap now and then
    const off = across.clone().multiplyScalar(-(half + 8))
    for (let t = 9; t < L - 9; t += 6) {
      if (this.rnd() < 0.3) continue
      for (const w of [-1.6, 1.6]) {
        if (this.rnd() < 0.25) continue
        const p = a.clone().addScaledVector(along, t + (this.rnd() - 0.5) * 0.5).add(off).addScaledVector(across, w)
        const g = map.height(p.x, p.z)
        if (g > level - 0.3) continue
        const top = new GFX.Vector3(p.x + (this.rnd() - 0.5) * 0.3, level + 0.15 + this.rnd() * 1.1, p.z + (this.rnd() - 0.5) * 0.3)
        this.log(new GFX.Vector3(p.x, g - 0.5, p.z), top, 0.14, this.wood(0.5 + 0.15 * this.rnd()))
      }
    }
    // a few planks afloat by the posts, turned every way
    for (let i = 0; i < 7; i++) {
      const p = a.clone().addScaledVector(along, 20 + this.rnd() * (L - 40)).addScaledVector(across, (this.rnd() < 0.5 ? -1 : 1) * (half + 1.2 + this.rnd() * 5))
      if (map.height(p.x, p.z) > level - 0.2) continue
      const yaw = this.rnd() * Math.PI, u = new GFX.Vector3(Math.cos(yaw), 0, Math.sin(yaw)), w = new GFX.Vector3(-Math.sin(yaw), 0, Math.cos(yaw))
      this.box(p.setY(level + 0.015), u, new GFX.Vector3(0, 1, 0), w, 0.9 + this.rnd() * 0.9, 0.04, 0.12, this.wood(0.7))
    }
  }

  /** A ROPE BRIDGE: br's deck hanging br.sag m at its middle (deckY) — planks on two cables, the handrails, towers. */
  ropeBridge(br: Bridge, map: MapData): void {
    const a = new GFX.Vector3(br.x0, br.y0, br.z0), b = new GFX.Vector3(br.x1, br.y1, br.z1)
    const Lh = Math.hypot(br.x1 - br.x0, br.z1 - br.z0)
    const along = new GFX.Vector3(br.x1 - br.x0, 0, br.z1 - br.z0).normalize()
    const up = new GFX.Vector3(0, 1, 0), across = new GFX.Vector3().crossVectors(up, along).normalize()
    const half = br.w / 2
    const at = (t: number, side: number, dy: number) => new GFX.Vector3(br.x0 + (br.x1 - br.x0) * t, deckY(br, t) + dy, br.z0 + (br.z1 - br.z0) * t).addScaledVector(across, side)
    // PLANKS: across, square to the deck's slope where they lie; a few missing or loose-looking, each its own tone
    // (each plank's skew within 2 cm at its ends of the one before's: they ran into each other — docs/ZFIGHT.md)
    const P = 0.31, n = Math.floor(Lh / P)
    let was = 0
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, e = 1e-3
      const slope = (deckY(br, t + e) - deckY(br, t - e)) / (2 * e * Lh)
      const al = along.clone().addScaledVector(up, slope).normalize(), dUp = new GFX.Vector3().crossVectors(al, across).normalize()
      const lim = 0.02 / (half + 0.1)
      const skew = (was = was + Math.max(-lim, Math.min(lim, (this.rnd() - 0.5) * 0.06 - was)))
      const c = at(t, (this.rnd() - 0.5) * 0.12, -0.06 + (this.rnd() - 0.5) * 0.03)
      this.box(c, across.clone().applyAxisAngle(dUp, skew), dUp, al.clone().applyAxisAngle(dUp, skew), half + (this.rnd() - 0.5) * 0.2, 0.05, 0.13, this.wood(this.rnd() < 0.06 ? 0.6 : 1))
    }
    // the two CABLES under the planks' ends and the HANDRAILS (thick ropes) above, as short straight pieces of the curve
    const rope: [number, number, number] = [0.42, 0.34, 0.22]
    const S = Math.max(8, Math.round(Lh / 4))
    for (const sd of [-1, 1]) for (let i = 0; i < S; i++) {
      const t0 = i / S, t1 = (i + 1) / S
      this.log(at(t0, sd * (half - 0.25), -0.2), at(t1, sd * (half - 0.25), -0.2), 0.07, rope)
      // (the handrail hangs a little deeper than the deck between the towers)
      const r0 = at(t0, sd * (half + 0.12), 1.05 + 0.25 * 4 * t0 * (1 - t0)), r1 = at(t1, sd * (half + 0.12), 1.05 + 0.25 * 4 * t1 * (1 - t1))
      this.log(r0, r1, 0.05, rope)
    }
    // SUSPENDERS: from the handrail down to the deck's edge every ~2.2 m
    const k = Math.round(Lh / 2.2)
    for (let i = 1; i < k; i++) for (const sd of [-1, 1]) {
      const t = i / k
      this.log(at(t, sd * (half + 0.1), 1.05 + 0.25 * 4 * t * (1 - t)), at(t, sd * (half - 0.05), -0.05), 0.022, rope)
    }
    // TOWERS: an A-frame of logs at each end (two posts leaning in, a cross beam), the cables anchored behind
    for (const [t, dir] of [[0, -1], [1, 1]] as const) {
      const base = t === 0 ? a : b
      for (const sd of [-1, 1]) {
        const foot = base.clone().addScaledVector(across, sd * (half + 0.7)).addScaledVector(along, dir * 0.6)
        foot.y = map.height(foot.x, foot.z) - 0.8
        const top = base.clone().addScaledVector(across, sd * (half + 0.15)).addScaledVector(along, dir * 0.6).setY(base.y + 3.6)
        this.log(foot, top, 0.2, this.wood(0.8))
        const anchor = base.clone().addScaledVector(across, sd * (half + 1.4)).addScaledVector(along, dir * 7)
        anchor.y = map.height(anchor.x, anchor.z) + 0.3
        this.log(top.clone().setY(top.y - 0.3), anchor, 0.06, rope)
        this.box(anchor.clone().setY(anchor.y + 0.1), across, up, along, 0.35, 0.45, 0.35, this.wood(0.6)) // (the stake)
      }
      const cb = base.clone().addScaledVector(along, dir * 0.6).setY(base.y + 3.35)
      this.log(cb.clone().addScaledVector(across, -(half + 0.5)), cb.clone().addScaledVector(across, half + 0.5), 0.16, this.wood(0.75))
    }
  }

  /** A flat quad p0 → p1 → p2 → p3 (counter-clockwise seen from its front), its normal from the winding. */
  quad(p0: GFX.Vector3, p1: GFX.Vector3, p2: GFX.Vector3, p3: GFX.Vector3, color: [number, number, number]): void {
    this.piece()
    const n = new GFX.Vector3().subVectors(p1, p0).cross(new GFX.Vector3().subVectors(p2, p0)).normalize(), base = this.pos.length / 3
    for (const p of [p0, p1, p2, p3]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(...color) }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  /** A flat triangle (counter-clockwise from its front). */
  tri(p0: GFX.Vector3, p1: GFX.Vector3, p2: GFX.Vector3, color: [number, number, number]): void {
    this.piece()
    const n = new GFX.Vector3().subVectors(p1, p0).cross(new GFX.Vector3().subVectors(p2, p0)).normalize(), base = this.pos.length / 3
    for (const p of [p0, p1, p2]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(...color) }
    this.idx.push(base, base + 1, base + 2)
  }

  /** Vertices as given (their own normals — a smooth surface: the tunnel's hill, Locations.ts): positions, normals,
   *  colours (xyz each), triangles indexing into these. */
  raw(pos: number[], nor: number[], col: number[], idx: number[]): void {
    this.piece()
    const base = this.pos.length / 3
    for (let i = 0; i < pos.length; i++) { this.pos.push(pos[i]); this.nor.push(nor[i]); this.col.push(col[i]) }
    for (const i of idx) this.idx.push(base + i)
  }

  /** Vertices added so far (a landmark transforms its own range into place). */
  get count(): number { return this.pos.length / 3 }

  /** Move vertices [from, count) by m (positions and normals). */
  transform(from: number, m: GFX.Matrix4): void {
    const v = new GFX.Vector3(), n3 = new GFX.Matrix3().getNormalMatrix(m)
    for (let i = from; i < this.count; i++) {
      v.fromArray(this.pos, i * 3).applyMatrix4(m).toArray(this.pos, i * 3)
      v.fromArray(this.nor, i * 3).applyMatrix3(n3).normalize().toArray(this.nor, i * 3)
    }
  }

  /** The geometry of vertices [from, to) — everything by default; a range is one bridge / landmark (its own mesh). */
  /** What was gathered let go (its geometries made): a builder that a long-lived closure's scope still holds — a big
   *  place's, ~0.5 M vertices as plain number arrays, ~30 MB — keeps nothing (2026-11-18, the memory). */
  free(): void { this.pos.length = this.nor.length = this.col.length = this.glw.length = this.idx.length = this.starts.length = this.idxAt.length = 0 }

  /** `offThread`: the overlap pass in a worker where there is one (see `cpWorker`) — the geometry as laid now, its
   *  positions moved when the worker answers (`splitMeshes` waits for that before it adds the mesh). */
  geometry(from = 0, to = this.count, offThread = false): GFX.BufferGeometry {
    this.setSurf(0)
    this.setGlow(0)
    const idx: number[] = []
    // (only the triangles of the pieces in [from, to): every piece's after the one before's — Builder.idxAt)
    const k0 = this.pieceAt(from), k1 = this.pieceAt(to - 1) + 1
    const i0 = k0 > 0 ? this.idxAt[k0] - (this.idxAt[k0] % 3) : 0, i1 = k1 > 0 && k1 < this.idxAt.length ? this.idxAt[k1] : this.idx.length
    for (let i = i0; i < i1; i += 3) {
      if (this.idx[i] >= from && this.idx[i] < to) idx.push(this.idx[i] - from, this.idx[i + 1] - from, this.idx[i + 2] - from)
    }
    const g = new GFX.BufferGeometry()
    let pos = new Float32Array(this.pos.slice(from * 3, to * 3))
    if (COPLANAR && to > from) {
      // (each vertex's piece; then pieces in one plane held apart — coplanar.ts)
      const piece = new Int32Array(to - from)
      let k = Math.max(0, this.pieceAt(from))
      for (let v = from; v < to; v++) { while (k + 1 < this.starts.length && this.starts[k + 1] <= v) k++; piece[v - from] = k }
      // (in doubles, about its first vertex: a place kilometres out has float32 steps of ~0.5 mm — the planes' tests need better)
      const t0 = performance.now(), loc = new Float64Array(this.pos.slice(from * 3, to * 3)), ox = loc[0], oy = loc[1], oz = loc[2]
      for (let i = 0; i < loc.length; i += 3) { loc[i] -= ox; loc[i + 1] -= oy; loc[i + 2] -= oz }
      const w = offThread && idx.length >= 6 ? cpWorker() : null
      if (w) {
        const dist = cpFocus ? Math.hypot(ox - cpFocus.x, oz - cpFocus.z) : cpAsk
        // (handed over — a copy of the triangles; the doubles themselves sent, not copied)
        const id = ++cpAsk, tri = Uint32Array.from(idx)
        // (null: the workers broke — the pass here; false: no answer in 60 s — none at all. 2026-12-20, "Page Unresponsive"
        //  on a small device: it was 8 s from being QUEUED, and a slow machine's queue ran past it — every mesh still
        //  waiting then had its pass on this thread, seconds of it)
        const said = new Promise<CpSaid | null | false>((res) => {
          // (the 60 s from when it's handed to a worker, not from when it's queued)
          cpWaits.set(id, (d) => res(d))
          if (!cpSubmit(dist, (wk) => {
            const t = setTimeout(() => { if (cpWaits.delete(id)) res(false) }, 60000)   // (the worker freed by its answer when it comes — onmessage)
            cpWaits.set(id, (d) => { clearTimeout(t); res(d) })
            wk.postMessage({ id, loc, idx: tri, piece }, [loc.buffer])
          })) { cpWaits.delete(id); res(null) }
        })
        cpDone.set(g, said.then((d) => {
          if (d === false) return
          // (no answer: the pass here after all — from the geometry's own positions: the builder may be freed by now)
          let moved = d?.loc ?? null, pairs = d?.pairs ?? 0
          if (!d) {
            const p32 = (g.getAttribute('position') as GFX.BufferAttribute).array as Float32Array
            moved = new Float64Array(p32)
            for (let i = 0; i < moved.length; i += 3) { moved[i] -= ox; moved[i + 1] -= oy; moved[i + 2] -= oz }
            pairs = separateCoplanar(moved, idx, piece).pairs
          }
          Builder.coplanar.pairs += pairs
          if (!pairs || !moved) return
          const a = g.getAttribute('position') as GFX.BufferAttribute, arr = a.array as Float32Array
          for (let i = 0; i < moved.length; i += 3) { arr[i] = moved[i] + ox; arr[i + 1] = moved[i + 1] + oy; arr[i + 2] = moved[i + 2] + oz }
          a.needsUpdate = true
        }))
      } else {
      const r = separateCoplanar(loc, idx, piece)
      if (r.pairs) { for (let i = 0; i < loc.length; i += 3) { loc[i] += ox; loc[i + 1] += oy; loc[i + 2] += oz } pos = new Float32Array(loc) }
      const ms = performance.now() - t0
      Builder.coplanar.ms += ms; Builder.coplanar.pairs += r.pairs; Builder.coplanar.faces += r.faces
      if (ms > 15) Builder.coplanar.slow.push(`${ms.toFixed(0)} ms: ${idx.length / 3} tris, ${r.pairs} pairs at ${ox.toFixed(0)},${oz.toFixed(0)}`)
      }
    }
    g.setAttribute('glow', new GFX.Float32BufferAttribute(this.glw.slice(from, to), 1))
    g.setAttribute('position', new GFX.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new GFX.Float32BufferAttribute(this.nor.slice(from * 3, to * 3), 3))
    g.setAttribute('color', new GFX.Float32BufferAttribute(this.col.slice(from * 3, to * 3), 3))
    g.setIndex(idx)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

/** A part culled whole: by the view (three, its bounding sphere) and behind the hills (`cullHidden`, its box). */
/** (hid / hidAt: the hills' answer for its box, and the horizon it was asked of — cullHidden) */
export interface CullPart { obj: GFX.Object3D; box: GFX.Box3; hid?: boolean; hidAt?: number }

/** One mesh per vertex range of b (a bridge, a landmark — 2026-11-02: one merged mesh over the whole map was in view
 *  from everywhere, ~0.1–0.2 ms a frame with none of them on screen), added to group. */
export function splitMeshes(b: Builder, ranges: [number, number][], mat: GFX.Material, group: GFX.Group): CullPart[] {
  return ranges.map(([from, to]) => {
    // (its overlap pass in a worker — cpWorker: the mesh into its group once its positions are in; its box from the
    //  positions as laid — a face moves 5 mm at most)
    const g = b.geometry(from, to, true)
    // (built once, its box taken here, never read again: its arrays go once it's on the GPU — gfx/scene.ts)
    g.releasable = true
    const mesh = new GFX.Mesh(g, mat)
    const done = cpDone.get(g)
    if (done) {
      // (kept till it's in — then out of the list: one built in play isn't held for ever)
      const p: Promise<unknown> = done.then(() => { group.add(mesh); const i = cpPending.indexOf(p); if (i >= 0) cpPending.splice(i, 1); cpBox.delete(p) })
      cpPending.push(p)
      cpBox.set(p, g.boundingBox!)
    } else group.add(mesh)
    return { obj: mesh, box: g.boundingBox! }
  })
}

/** Hide the parts the hills hide (once a frame). A part's box doesn't move and the answer depends only on the horizon in
 *  use — so it's asked again only when a new horizon is swapped in (Horizon.builds; 2026-11-07, docs/PERF.md). */
export function cullHidden(parts: CullPart[], horizon: Horizon | null): void {
  const at = horizon && horizon.enabled ? horizon.builds : -1
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (p.hidAt !== at) { p.hidAt = at; p.hid = !!horizon?.hiddenBox(p.box) }
    p.obj.visible = !p.hid
  }
}

const VERT = /* glsl */ `
${SNOWLAND_GLSL}
in vec3 color;
in float glow;
out vec3 vWorld;
out vec3 vN;
out vec3 vCol;
out float vGlow;
out float vSnow;
#ifdef OTH_MAP
in vec2 uv;
out vec2 vUv;
#endif
void main() {
  vGlow = glow;
#ifdef OTH_MAP
  vUv = uv;
#endif
  mat4 M = modelMatrix;
#ifdef USE_INSTANCING
  M = modelMatrix * instanceMatrix; // (the valley's props: one draw per kind — Props.ts)
#endif
  vec4 w = M * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(M) * normal);
  vCol = color;
  vSnow = snowObj(w.xz, 0.3); // (THE SNOWLAND — snowland.ts: the snow on a place's tops, its props', the ruins')
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

// (the masonry's paint: the cave's rock — rockPaint, caveRockPaint — went with the cave, 2026-12-02)
const ROCK_PAINT = /* glsl */ `
// THE MASONRY (SURF.masonry — 2026-11-13, the user's painted frames: the forts' and ruins' walls "flat grey slabs" →
// laid stone): in the face's own plane (a wall: along it and up; a top: from above) COURSES ~0.46 m high, each its own
// block length and offset, so the joints never line up; a joint of dark mortar between blocks whose edges are chipped
// (the noise pushes them in and out), each block BEVELLED (the normal turns over at its edges — the sun picks out every
// one) and its own tone. Then the weather: MOSS on what faces up and in patches down the joints, IVY in hanging
// curtains, rain GRIME streaking down. The pattern fades out as a block shrinks toward a pixel (no shimmer far off).
// albedo / N in-out; returns the joints' occlusion.
float mhash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float masonry(vec3 p, vec3 Ng, float px, inout vec3 albedo, inout vec3 N, out float leafy) {
  bool wall = abs(Ng.y) < 0.6;
  vec3 T = wall ? normalize(vec3(-Ng.z, 0.0, Ng.x) + vec3(1e-4, 0.0, 0.0)) : vec3(1.0, 0.0, 0.0);
  vec3 B = wall ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec2 q = vec2(dot(p, T), dot(p, B));
  // FAR WALLS ARE SIMPLER (PERF, 2026-11-13 — the user: "simpler stonework on far ruins"; a town filling the view cost
  // 0.42 ms): past a pixel of ~7 … 11 cm of wall (~70 … 110 m off) a block is under a pixel and its joints, bevels,
  // chips and grime were already faded out — but all computed. There: the stone's tone, the moss and the ivy's
  // curtains only — two reads (one on the phones) for five, none of the blocks' hashing. The same tone at the hand-over.
  float farK = smoothstep(0.07, 0.11, px);
  vec4 n2 = texture(uNoise, q * 0.19 + vec2(0.13, 0.71));
  vec4 n1 = vec4(0.5, 0.5, 0.5, n2.a);
  float joint = 0.0, by = 0.0;
  // (round 5 — 0.5, was 0.56 (0.45 tried: the lakes' dark slate region went near black): sunlit, the laid stone sat near white beside the frames' warm mid grey)
  vec3 c = albedo * 0.5 * (0.86 + 0.07 + 0.14 * (n2.r - 0.5));
  if (farK < 1.0) {
    const float CH = 0.46;
    float row = floor(q.y / CH);
    float L = 0.75 + 0.55 * mhash(vec2(row, 7.1));
    float u = q.x / L + mhash(vec2(row, 3.7));
    float cl = floor(u);
    vec2 sz = vec2(L, CH), f = vec2(fract(u) * L, fract(q.y / CH) * CH), e2 = min(f, sz - f);
    float id = mhash(vec2(cl, row) + 0.37);
    float show = 1.0 - smoothstep(0.025, 0.07, px);
    n1 = texture(uNoise, q * 0.83 + id * 3.1);
    // the joint: ~4 cm, its edge chipped
    float e = min(e2.x, e2.y) + (n1.r - 0.5) * 0.05;
    float aa = max(px, 0.003);
    joint = (1.0 - smoothstep(0.02 - aa, 0.02 + aa, e)) * show;
    // the bevel: the last ~8 cm of a block turning down to the joint
    float bx = (f.x < sz.x * 0.5 ? -1.0 : 1.0) * (1.0 - smoothstep(0.0, 0.08, e2.x + (n1.g - 0.5) * 0.03));
    by = (f.y < sz.y * 0.5 ? -1.0 : 1.0) * (1.0 - smoothstep(0.0, 0.08, e2.y + (n1.g - 0.5) * 0.03));
    N = normalize(N + (T * bx + B * by) * 0.6 * show * (1.0 - joint));
    // each block its own tone (some warmer, some cooler), a little mottled; darker toward its edges
    vec3 cn = albedo * 0.5 * (0.8 + 0.32 * id) * mix(vec3(1.0), mhash(vec2(row, cl) + 1.3) > 0.5 ? vec3(1.05, 1.0, 0.92) : vec3(0.95, 0.98, 1.03), 0.8);
    cn *= 0.9 + 0.18 * n1.b;
    cn = mix(albedo * 0.5 * (0.86 + 0.14 * n1.b), cn, show);
    cn = mix(cn, albedo * 0.31, joint);   // (round 5: the mortar a dark grey, not black — close to, the joints read as inked lines)
    // GRIME: darker streaks run down the walls from the rain
#ifdef OTH_ROCK_RELIEF
    // (HIGH / ULTRA only, as the relief: the grime's and the ivy's three reads — the phones keep the blocks and the moss)
    if (wall) cn *= 1.0 - 0.22 * smoothstep(0.45, 0.85, texture(uNoise, vec2(q.x * 0.31, q.y * 0.021) + 0.5).b);
#endif
    c = mix(cn, c, farK);
  }
  // MOSS: the tops thick with it in soft patches; down the walls in the joints and on the blocks' upper edges
  float mossK = wall ? smoothstep(0.7, 0.86, n2.g + 0.2 * joint + 0.1 * max(by, 0.0)) * 0.6 : smoothstep(0.45, 0.7, n2.g + (n1.b - 0.5) * 0.3) * 0.85;
  vec3 moss = mix(vec3(0.09, 0.11, 0.03), vec3(0.17, 0.18, 0.055), n1.a) * (0.85 + 0.3 * n2.r);
  c = mix(c, moss, mossK);
  // IVY: hanging curtains on the walls (a slow noise stretched down), its leaves broken up finely, lit unevenly
  leafy = 0.0;
#ifdef OTH_ROCK_RELIEF
  if (wall) {
    float cur = texture(uNoise, vec2(q.x * 0.07, q.y * 0.018) + vec2(0.31, 0.17)).g + (n2.b - 0.5) * 0.25;
    vec4 lf = vec4(0.5);
    if (farK < 1.0) lf = mix(texture(uNoise, q * 2.6 + 0.4), lf, farK);   // (the leaves' breakup: near only)
    leafy = smoothstep(0.74, 0.8, cur + (lf.r - 0.5) * 0.16);
    c = mix(c, mix(vec3(0.05, 0.08, 0.02), vec3(0.13, 0.16, 0.04), lf.g), leafy);
    N = normalize(N + (T * (lf.b - 0.5) + B * (lf.a - 0.5)) * 1.2 * leafy);
  }
#endif
  albedo = c;
  return (1.0 - 0.5 * joint) * (1.0 - 0.15 * leafy);
}
`

const FRAG = /* glsl */ `
${FRAG_OUT}
${ATMOS_GLSL}
${ROCK_RELIEF_GLSL}
uniform vec4 uFarGrid;
${SHADOW_GLSL}
${PAINT_GLSL}
${ROCK_PAINT}
in vec3 vWorld;
in vec3 vN;
in vec3 vCol;
in float vSnow;
${SNOWCAP_GLSL}
in float vGlow;
#ifdef OTH_MAP
uniform sampler2D uMap;
in vec2 vUv;
#endif
// THE WARDENS' REGIONS (Wardens.ts, 2026-11-12 — "every region the same stone"): the stone's tone by where it stands —
// 0 the Frozen Court under the white peaks (pale, blue-white), 1 the World Tree's country (warm, mossed green),
// 2 the canyon's (ochre sandstone), 3 the lakes' (dark, damp slate); each fades out over the last 45 % of its radius.
// Four vec4s (the gfx layer drops uniform arrays); off (w 0) on every other material.
uniform vec4 uRegion0;
uniform vec4 uRegion1;
uniform vec4 uRegion2;
uniform vec4 uRegion3;
vec3 regionTint(vec2 p) {
  vec3 t = vec3(1.0);
  t = mix(t, vec3(1.14, 1.17, 1.27), uRegion0.w * (1.0 - smoothstep(0.55, 1.0, distance(p, uRegion0.xy) / uRegion0.z)));
  t = mix(t, vec3(0.86, 0.98, 0.72), uRegion1.w * (1.0 - smoothstep(0.55, 1.0, distance(p, uRegion1.xy) / uRegion1.z)));
  t = mix(t, vec3(1.16, 0.93, 0.7), uRegion2.w * (1.0 - smoothstep(0.55, 1.0, distance(p, uRegion2.xy) / uRegion2.z)));
  t = mix(t, vec3(0.74, 0.82, 0.9), uRegion3.w * (1.0 - smoothstep(0.55, 1.0, distance(p, uRegion3.xy) / uRegion3.z)));
  return t;
}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld); // (the rock's relief, the masonry's fade: taken here, outside any branch)
  // THE SURFACE (Builder.setSurf, packed with the glow: glow + 2 × surface) — 0 wood, 1 stone, 2 metal, 3 fabric, 4 plain
  float surf = floor(vGlow * 0.5 + 0.01), glow = vGlow - surf * 2.0;
  vec3 albedo = vCol;
#ifdef OTH_MAP
  albedo *= texture(uMap, vUv).rgb;
#endif
  float rough = 0.85, wrap = 0.2, fillK = 0.0, ao = 1.0;
  if (surf < 0.5) {
    // the grain: soft streaks along the wood (the paint noise, stretched)
    float grain = texture(uNoise, vec2(dot(vWorld.xz, vec2(0.7, 0.7)) * 0.9, vWorld.y * 0.6 + dot(vWorld.xz, vec2(-0.7, 0.7)) * 0.08)).b;
    albedo *= 0.7 + 0.6 * grain; // (the grain strong: it reads as wood)
  } else if (surf < 1.5) {
    // STONE: blotches at two scales (no streaks), a cooler grey in the hollows, lichen on what faces up
    vec2 q = vWorld.xz + vWorld.y * vec2(0.61, -0.43);
    float b1 = texture(uNoise, q * 0.31).g, b2 = texture(uNoise, q * 1.7 + 0.3).r;
    albedo *= 0.74 + 0.36 * b1 + 0.16 * (b2 - 0.5);
    albedo = mix(albedo, vec3(0.2, 0.23, 0.12) * 0.55, smoothstep(0.62, 0.8, b2) * smoothstep(0.55, 0.95, N.y) * 0.6);
    albedo *= regionTint(vWorld.xz);
    rough = 0.92; wrap = 0.3;
    // (round 4 — the roads' audit: stone's faces turned from the sun went near black beside its white lit tops — the
    //  dry walls read as rows of black-and-white boxes; the rock's sky fill on stone too, as on the masonry)
    fillK = 0.6;
  } else if (surf < 2.5) {
    // PAINTED METAL: smooth, a little sheen, RUST bleeding in where a slow noise says (its edges and low down most)
    vec2 q = vWorld.xz * 0.9 + vWorld.y * vec2(0.37, 0.71);
    float r = texture(uNoise, q * 0.55).g * 0.7 + texture(uNoise, q * 2.3).b * 0.3;
    float rust = smoothstep(0.5, 0.75, r + (0.6 - fract(vWorld.y * 0.13)) * 0.05);
    albedo = mix(albedo, vec3(0.2, 0.075, 0.03) * (0.8 + 0.4 * r), rust * 0.85);
    rough = mix(0.5, 0.9, rust);
  } else if (surf < 3.5) {
    // FABRIC: a fine weave and soft fading where the sun has bleached it; the light wraps through it a little
    float wv = texture(uNoise, vWorld.xz * 2.1 + vWorld.y * 1.3).b;
    albedo *= 0.88 + 0.2 * wv;
    albedo = mix(albedo, albedo * 1.25 + 0.03, smoothstep(0.5, 0.95, N.y) * 0.25);
    rough = 0.95; wrap = 0.5;
  } else if (surf > 9.5) {
    // MEGALITH (the look, round 5 — the user's Moth Stones frame: the standing stones "chalk-white dominoes" → old
    // weathered rock): one great stone, a deep grey, rain-streaked down its faces, pale lichen in blotches, moss thick
    // on its top and in patches down it; on HIGH / ULTRA the rock's crumpled relief
    vec2 q = vWorld.xz + vWorld.y * vec2(0.61, -0.43);
    float b1 = texture(uNoise, q * 0.31).g, b2 = texture(uNoise, q * 1.7 + 0.3).r;
    vec4 n2 = texture(uNoise, q * 0.19 + vec2(0.13, 0.71));
    albedo *= vec3(0.41, 0.39, 0.36) * (0.72 + 0.4 * b1 + 0.2 * (b2 - 0.5));
    albedo *= 1.0 - 0.34 * smoothstep(0.42, 0.72, texture(uNoise, vec2(dot(vWorld.xz, vec2(0.7, 0.7)) * 0.33, vWorld.y * 0.028) + 0.5).g) * (1.0 - smoothstep(0.5, 0.8, N.y));
    albedo = mix(albedo, vec3(0.3, 0.29, 0.2) * (0.8 + 0.4 * b1), smoothstep(0.66, 0.8, b2 + 0.25 * n2.r) * 0.45);
    float mossK = max(smoothstep(0.45, 0.85, N.y) * 0.9, smoothstep(0.62, 0.78, n2.g + (b2 - 0.5) * 0.25) * 0.7);
    albedo = mix(albedo, mix(vec3(0.07, 0.095, 0.025), vec3(0.15, 0.17, 0.05), b2) * (0.85 + 0.3 * n2.r), mossK);
    albedo *= regionTint(vWorld.xz);
#ifdef OTH_ROCK_RELIEF
    float cav;
    N = rockRelief(vWorld, N, 0.9 * (1.0 - 0.6 * mossK), dpx, dpy, cav);
    ao *= cav;
#endif
    rough = 0.92; wrap = 0.3; fillK = 0.8;
  } else if (surf > 8.5) {
    // MASONRY — the ruins' laid stone (ROCK_PAINT masonry), the region's tone, and on HIGH / ULTRA the rock's crumpled
    // relief over the blocks' faces (the user: "the rock 3D shader on the ruins") — not on the ivy
    float leafy;
    ao = masonry(vWorld, N, max(length(dpx), length(dpy)), albedo, N, leafy);
    albedo *= regionTint(vWorld.xz);
#ifdef OTH_ROCK_RELIEF
    float cav;
    // (PERF, 2026-11-13: near only — a pixel under 3 … 10 cm of wall (~30 … 100 m): the blocks' own bevels carry the
    //  walls farther off; a town filling the view paid 0.4 ms for creases smaller than its pixels)
    N = rockRelief(vWorld, N, 0.75 * (1.0 - leafy) * (1.0 - smoothstep(0.03, 0.1, max(length(dpx), length(dpy)))), dpx, dpy, cav);
    ao *= cav;
#endif
    // (2026-11-13, the day's lighting checked hour by hour: a fort's walls in their own shade at noon were near black
    //  beside the sunlit grass — the sky's fill on the laid stone as on the terrain's rock: 0.8, was 0.35)
    rough = 0.9; wrap = 0.3; fillK = 0.8 * (1.0 - leafy);
  }
  // THE SNOWLAND (snowland.ts): white on what faces up — never on a lamp or the eerie glow
  if (surf < 4.5 || surf > 8.5) albedo = snowCap(albedo, vSnow, N, vWorld);
  float sun = sunVisibility(vWorld.xz);
  vec3 c = shade(albedo, N, V, rough, 0.03, ao, sun, wrap);
  c += rockFill(albedo, N) * fillK; // (the rock's sky fill: as the terrain's rock reads)
  // LAMPS that burn day and night (a court's crystals, lanterns): their own colour, bright, a slow breath
  if (surf > 4.5 && surf < 5.5) c = vCol * (2.2 + 0.4 * sin(uTime * 1.3 + dot(vWorld, vec3(0.7, 0.3, 0.5))));
  // the GHOST HOUSE's window (dusk to dawn): a cold pale light that gutters — out, back, a stutter — never steady
  if (surf > 5.5 && surf < 6.5) {
    // (its flicker from the paint noise scrolled by the clock — a sin() hash of a large argument came out ~0 on the GPU)
    float n1 = texture(uNoise, vec2(uTime * 0.031, vWorld.x * 0.013)).r, n2 = texture(uNoise, vec2(uTime * 0.23 + 0.5, vWorld.z * 0.011)).g;
    float f = smoothstep(0.3, 0.45, n1) * (0.55 + 0.45 * smoothstep(0.25, 0.75, n2));
    c = mix(c, vec3(0.45, 0.75, 0.7) * 1.8 * f, uLamps);
  }
  c += headlight(albedo, N, vWorld);
#ifdef OTH_CABIN
  // (a CABIN's inside — the plane's, Plane.ts: the daylight in through its windows all round, an even fill whatever way
  //  a face looks; by night the panel's own glow, a little)
  c += albedo * mix(1.1, 0.08, uNight);
#endif
  // a lit window / a lantern / embers: OFF by day, on from dusk (uLamps), above white at night (the bloom takes it)
  c += vec3(1.0, 0.62, 0.28) * glow * 2.6 * uLamps;
  vec3 hz = applyAtmos(c, vWorld);
  // (a LAMP burning is a light, not a lit thing: the haze dims it less — a Warden beacon's crystal is a spark on its
  //  ridge from two kilometres, by day and at night; up close nothing changes)
  if (surf > 4.5 && surf < 5.5) hz = mix(hz, c, 0.6);
  gl_FragColor = vec4(hz, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
