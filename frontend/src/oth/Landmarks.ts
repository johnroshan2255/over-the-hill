import { store } from '../store'
import { urlParams } from '../devtools'
import { type Seat, seatHere, setSeatSink } from './benchSeats'
import { airstripKit } from './AirstripKit'
import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import { buildFocus, Builder, type CullPart, cullHidden, type ModelSink, splitMeshes, SURF, woodMaterial } from './Bridges'
import type { Horizon } from './Horizon'
import type { Landmark, MapData } from './MapData'
import type { Tier } from './quality'
import type { TerrainShadow } from './TerrainShadow'
import { tentA as kitTentA } from './Kit'
import { onceIn } from '../later'
import { buildPlaces, FAR_M, hasPlace, loadNear, loadPlaces, type PlaceInstance } from './Buildings'
import {
  type Ctx, cabin, cabinYard, camp as campOf, type CampStyle, FIRE_AT, fishingHut, garage, ghostHouse, hamlet,
  houseRuin, mineSite, PAINTS, pondDock, rangerStation, researchCamp, riverShelter, shop, wreck, fuelStation,
} from './Locations'
import { C as KC } from './Kit'
import { breather, nextTask, turnOr } from './breath'

/**
 * LANDMARKS (2026-10-27, the user: "add those" — OTH's Canada: fire-watch towers above the forests, remote cabins,
 * fishing shacks, forgotten sawmills and mining tunnels, scenic viewpoints, fallen meteorites): the places
 * scripts/oth/scenery.mjs picked and levelled (`meta.landmarks`), built here from the bridges' kit — weathered logs and
 * planks, dark shingle roofs, field-stone, all flat-shaded in this world's light; a FIRE LOOKOUT's red roof stands out
 * from kilometres away (the haze leaves the far land readable); windows and lanterns GLOW warm at night. A mesh each
 * (~20 k vertices for all of them, one material), drawn only when in view and not behind the hills (`cull`; one
 * merged mesh over the whole map was drawn from everywhere). Each has its COLLIDERS (Physics.ts: boxes; a dock's deck is ground),
 * and is DISCOVERED when the car comes within ~40 m of its pad — saved in this browser (localStorage), shown on the
 * map and the compass (MapView.ts).
 */
export interface LandmarkCollider { c: GFX.Vector3; h: GFX.Vector3; q: GFX.Quaternion; ground: boolean }

const KEY = (id: string) => `oth.found.${id}`
/** THE PAVED PLACES (2026-11-08, the user: "houses, broken houses — no grass there"): the ground each clears for its
 *  floors and yards is laid with flagstones (Terrain.ts PAVE_GLSL; the paving in MapData.trailTex's G), running
 *  PAVE_OUT m past it and thinning out into the field. `?pave=0`: none (the A/B). */
const PAVED = new Set<Landmark['kind']>(['cabin', 'ruin', 'ghost', 'ranger', 'garage', 'hamlet', 'mine', 'shop', 'fuel'])
const PAVE_OUT = 3.6
/** A smooth noise (m, ~±2) over the world: the paved places' grass edge pushed in and out (cells 7 m and 2.6 m). */
function edgeNoise(x: number, z: number): number {
  const h = (i: number, j: number) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 * 2 - 1 }
  const vn = (x: number, z: number) => {
    const ix = Math.floor(x), iz = Math.floor(z), u = x - ix, v = z - iz, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v)
    return (h(ix, iz) * (1 - su) + h(ix + 1, iz) * su) * (1 - sv) + (h(ix, iz + 1) * (1 - su) + h(ix + 1, iz + 1) * su) * sv
  }
  return vn(x / 7, z / 7) * 1.6 + vn(x / 2.6 + 17.3, z / 2.6 + 5.1) * 0.5
}
/** A PAVED BOX (world centre x0, z0, turned a, half sizes hx, hz — m): the paving into MapData.trailTex's G (1 to the box's
 *  edge, 0 PAVE_OUT m past it — Terrain.ts thins the stones out over that), and the grass kept off the footprint `fp`
 *  (the box, and a ragged edge round it ~±2 m: the field comes back short among the last stones). Returns how far from
 *  (ox, oz) the paving reaches (0: none — the desert, `?pave=0`). The landmarks' floors and yards; the meadows' small
 *  ruins (World.build). The caller sets the textures' needsUpdate. */
export function pavePatch(map: MapData, fp: Uint8Array, x0: number, z0: number, a: number, hx: number, hz: number, ox: number, oz: number): number {
  if (PAVE_OFF) return 0
  const gi = map.inner, pv = map.trailTex.image.data as Uint8Array, ca = Math.cos(a), sa = Math.sin(a), R = Math.hypot(hx, hz) + 1 + PAVE_OUT
  const i0 = Math.max(0, Math.floor((x0 - R - gi.origin) / gi.step)), i1 = Math.min(gi.n - 1, Math.ceil((x0 + R - gi.origin) / gi.step))
  const j0 = Math.max(0, Math.floor((z0 - R - gi.origin) / gi.step)), j1 = Math.min(gi.n - 1, Math.ceil((z0 + R - gi.origin) / gi.step))
  let reach = 0
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = gi.origin + i * gi.step, z = gi.origin + j * gi.step, dx = x - x0, dz = z - z0
    const e = Math.max(Math.abs(dx * ca - dz * sa) - hx, Math.abs(dx * sa + dz * ca) - hz), k = j * gi.n + i
    // (the grass's edge ragged — pushed in and out by a smooth noise, never the box's straight line — but never into
    //  the box itself: its floor stays clear)
    const er = e + edgeNoise(x, z)
    const v8 = Math.round(255 * Math.min(1, Math.max(0, Math.max(1 - (er - 0.3) / 1.4, 1 - e / 0.5))))
    if (v8 > fp[k]) fp[k] = v8
    const p8 = Math.round(255 * Math.min(1, Math.max(0, 1 - e / PAVE_OUT)))
    if (p8 > pv[k * 4 + 1]) pv[k * 4 + 1] = p8
    if (p8 > 0) reach = Math.max(reach, Math.hypot(x - ox, z - oz))
  }
  return reach
}
/** ?models=0: the valley's buildings as the boxes they were (an A/B). */
const MODELS_OFF = typeof location !== 'undefined' && urlParams().get('models') === '0'
const PAVE_OFF = typeof location !== 'undefined' && urlParams().get('pave') === '0'

export class Landmarks {
  readonly group = new GFX.Group()
  readonly list: Landmark[]
  readonly colliders: LandmarkCollider[] = []
  readonly found = new Set<number>()
  /** The paved places (x, z, rot, the paving's reach each): the terrain lays each one's flagstones square to it, and
   *  draws paving only within a reach (Terrain.setPaved). */
  readonly paved: number[] = []
  /** The places set down onto the ground as it is now (the audit — scripts/harness/audit.mjs). */
  readonly settled: string[] = []
  /** EVERY SEAT the places built (benches, log seats — benchSeats.ts): where one may sit (Benches.ts) */
  readonly seats: Seat[] = []
  /** Called when a landmark is first reached (main.ts: a toast, the map). */
  /** (`fresh`: new to the player's OWN finds — false: theirs already, reached again in a room that hadn't it) */
  onDiscover: ((l: Landmark, found: number, total: number, fresh: boolean) => void) | null = null
  /** (the regions — Regions.ts) a place under fog: not on the map, the minimap or the compass till it's found; and the
   *  places that are not found by coming near (a region's tower: climbed — Climb.ts) */
  hide: ((l: Landmark) => boolean) | null = null
  noFind: ((l: Landmark) => boolean) | null = null
  /** Is `l` hidden from the map and the compass now? */
  hidden(l: Landmark): boolean { return !!this.hide?.(l) && !this.found.has(l.id) }
  /** THE PLAYER'S OWN finds — what is kept in this browser. `found` is what SHOWS: the same in solo; in a co-op
   *  session the ROOM'S (`view` — the host's map: Regions.unlocked says why). */
  readonly own = new Set<number>()
  private keepOwn(): void { try { store.setItem(KEY(this.map.meta.id), JSON.stringify([...this.own])) } catch { /* (not kept) */ } }
  /** What shows, set (a session's: the room's places): nothing kept, nothing told. */
  view(ids: Iterable<number>): void { this.found.clear(); for (const id of ids) this.found.add(id) }
  /** `l` found by other means (a tower climbed; a co-op friend found it) → true when it newly SHOWS. `mine`: the
   *  player's own too, kept (false: another's find in a session — shown, not ours). */
  markFound(l: Landmark, mine = true): boolean {
    const shows = !this.found.has(l.id), fresh = mine && !this.own.has(l.id)
    if (fresh) { this.own.add(l.id); this.keepOwn() }
    if (shows) this.found.add(l.id)
    return shows
  }
  /** The hills' occlusion (main.ts). */
  horizon: Horizon | null = null
  private checkT = 0
  private parts: CullPart[] = []
  /** Built (the constructor's work runs on in slices — World.build awaits it). */
  ready: Promise<void> = Promise.resolve()

  constructor(private readonly map: MapData, atmos: Atmosphere, shadow: TerrainShadow, tier: Tier, farGrid: GFX.Vector4, footprint?: GFX.DataTexture) {
    this.list = map.meta.landmarks ?? []
    try { for (const id of JSON.parse(store.getItem(KEY(map.meta.id)) ?? '[]') as number[]) { this.found.add(id); this.own.add(id) } } catch { /* (private window: nothing kept) */ }
    if (!this.list.length) return
    const b = new Builder(0x51a3c7), ranges: [number, number][] = []
    const fp = footprint?.image.data as Uint8Array | undefined, gi = map.inner
    const pv = PAVE_OFF ? null : (map.trailTex.image.data as Uint8Array) // (RGBA8: G the paving)
    this.reach = tier.rockReach + 100
    // (built a place at a time, a breath between — breath.ts: 3.0 s at once at a low-end PC's pace; World.build awaits
    //  `ready` before anything reads what's built)
    const breath = breather(), list = this.list
    this.ready = (async () => {
    for (const l of list) {
      { const w = breath(); if (w) await w }
      // SETTLED ON THE GROUND AS IT IS NOW (2026-11-13 — the user: the Lookout Peak tower stood 9 m up in the air): a
      // place keeps the height it was baked with, and the ground under it has been graded and sculpted since. One whose
      // centre is over ~0.8 m off the ground now is set down on it (a TOWER on its centre: its legs reach 9 m down); the water's places keep theirs (their builds measure from the water). Logged: the audit.
      if (!['shack', 'dock', 'wreck'].includes(l.kind)) {
        const gy = map.height(l.x, l.z)
        if (Math.abs(l.y - gy) > 0.8) { this.settled.push(`${l.name} ${l.y.toFixed(1)} → ${gy.toFixed(1)}`); l.y = gy }
      }
      const paved = !!pv && PAVED.has(l.kind)
      let paveR = 0 // (how far from its centre its paving reaches: the terrain's gate)
      const from = b.count, cols: [GFX.Vector3, GFX.Vector3, boolean][] = []
      const col = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, ground = false) => cols.push([new GFX.Vector3(cx, cy, cz), new GFX.Vector3(hx, hy, hz), ground])
      const S = SCALE[l.kind] ?? 1, cr = Math.cos(l.rot), sr = Math.sin(l.rot)
      const wx = (lx: number, lz: number) => l.x + (lx * cr + lz * sr) * S, wz = (lx: number, lz: number) => l.z + (-lx * sr + lz * cr) * S
      // THE GROUND under a local point (2026-11-06: what stands round a place reaches the real ground — Kit.ts)
      const g = (lx: number, lz: number) => (map.height(wx(lx, lz), wz(lx, lz)) - l.y) / S
      // the grass kept off a local box (floors, decks, yards): stamped into the rocks' footprint (Grass.ts reads it)
      const clear = (cx: number, cz: number, hx: number, hz: number, rot = 0) => {
        if (!fp) return
        const x0 = wx(cx, cz), z0 = wz(cx, cz), a = l.rot + rot, ca = Math.cos(a), sa = Math.sin(a), R = Math.hypot(hx, hz) * S + 1
        if (paved) { paveR = Math.max(paveR, pavePatch(map, fp, x0, z0, a, hx * S, hz * S, l.x, l.z)); return }
        const i0 = Math.max(0, Math.floor((x0 - R - gi.origin) / gi.step)), i1 = Math.min(gi.n - 1, Math.ceil((x0 + R - gi.origin) / gi.step))
        const j0 = Math.max(0, Math.floor((z0 - R - gi.origin) / gi.step)), j1 = Math.min(gi.n - 1, Math.ceil((z0 + R - gi.origin) / gi.step))
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const dx = gi.origin + i * gi.step - x0, dz = gi.origin + j * gi.step - z0
          const u = Math.abs(dx * ca - dz * sa) / S - hx, v = Math.abs(dx * sa + dz * ca) / S - hz
          const k = j * gi.n + i, v8 = Math.round(255 * Math.min(1, Math.max(0, 1 - Math.max(u, v) / 0.8)))
          if (v8 > fp[k]) fp[k] = v8
        }
      }
      const models: { name: string; x: number; y: number; z: number; r: number; o?: Parameters<ModelSink>[5] }[] = []
      const ctx: Ctx = { b, g, col, clear, seed: (l.id * 7919 + 13) >>> 0, model: MODELS_OFF ? undefined : (name, x, z, r, y = 0) => { models.push({ name, x, y, z, r }) } }
      // (the yards' props modelled too — Kit's barrels, woodpiles, pickups offer themselves: places.py's)
      b.sink = MODELS_OFF ? null : (name, x, y, z, r, o) => { if (!hasPlace(name)) return false; models.push({ name, x, y, z, r, o }); return true }
      setSeatSink((lx, ly, lz, yaw, half) => this.seats.push({ x: wx(lx, lz), y: l.y + ly * S, z: wz(lx, lz), h: l.rot + yaw, half: half * S }))
      if (PLACES[l.kind]) PLACES[l.kind]!(ctx, l, map)
      else KINDS[l.kind]?.(b, l, col, map) // (the desert's kinds: their shapes are Blender's — formations.glb)
      setSeatSink(null)
      b.sink = null
      if (paveR > 0) this.paved.push(l.x, l.z, l.rot, paveR + 2.5) // (+ the mask's bilinear reach)
      const m = new GFX.Matrix4().compose(new GFX.Vector3(l.x, l.y, l.z), new GFX.Quaternion().setFromAxisAngle(new GFX.Vector3(0, 1, 0), l.rot), new GFX.Vector3(S, S, S))
      b.transform(from, m)
      const q = new GFX.Quaternion().setFromAxisAngle(new GFX.Vector3(0, 1, 0), l.rot)
      for (const [c, h, ground] of cols) this.colliders.push({ c: c.applyMatrix4(m), h: h.multiplyScalar(S), q, ground })
      // (its modelled buildings: placed in the landmark's frame — Buildings.ts draws them once loaded)
      for (const { name, x, y, z, r, o } of models) {
        const q = new GFX.Quaternion().setFromAxisAngle(new GFX.Vector3(0, 1, 0), r)
        if (o?.tiltZ) q.multiply(new GFX.Quaternion().setFromAxisAngle(new GFX.Vector3(0, 0, 1), o.tiltZ))
        if (o?.tiltX) q.multiply(new GFX.Quaternion().setFromAxisAngle(new GFX.Vector3(1, 0, 0), o.tiltX))
        const sc = o?.scale ? new GFX.Vector3(...o.scale) : new GFX.Vector3(1, 1, 1)
        this.placed.push({ name, li: list.indexOf(l), tint: o?.tint, m: m.clone().multiply(new GFX.Matrix4().compose(new GFX.Vector3(x, y, z), q, sc)) })
      }
      ranges.push([from, b.count])
    }
    this.parts = splitMeshes(b, ranges, woodMaterial(atmos, shadow, tier, farGrid), this.group)
    // (a modelled building's landmark culled by the building's bulk, not only what the builder drew there)
    for (const it of this.placed) {
      const box = this.parts[it.li]?.box, c = new GFX.Vector3().setFromMatrixPosition(it.m)
      if (box) for (const [dx, dy, dz] of [[-8, -1, -8], [8, 9, 8]]) box.expandByPoint(new GFX.Vector3(c.x + dx, c.y + dy, c.z + dz))
    }
    if (this.placed.length) void loadPlaces(atmos, shadow, farGrid).then(async (p) => {
      // (those within sight of the start at once, a task each; the rest one a frame)
      this.buildings = new Map()
      const at = buildFocus(), pace = async (d: number): Promise<void> => { await turnOr(() => (d < 900 ? nextTask() : new Promise((res) => requestAnimationFrame(() => res())))) }
      await buildPlaces(p, this.placed, false, this.group, this.buildings, at, pace)
      // (the near models: once the player's in, or as the camera comes by a building — `cull`; tried again after a lost line)
      const soon = new Promise<void>((r) => (this.nearWanted = r))
      await Promise.race([onceIn(), soon])
      for (let k = 0; ; k++) { try { await loadNear(p); break } catch (e) { if (k > 5) throw e; await new Promise((r) => setTimeout(r, 4000)) } }
      await buildPlaces(p, this.placed, true, this.group, this.buildings, this.eye ?? at, pace)
      this.placed.length = 0
    }).catch((e) => console.warn('the places\' models', e))
    if (footprint) footprint.needsUpdate = true
    if (pv) map.trailTex.needsUpdate = true
    })()
  }

  /** Skip the landmarks the hills hide and (2026-11-06) the places past the tier's reach — the rocks' (900 m ULTRA …
   *  600 LOW): a cabin's shingles 1 km off are a few pixels; the fire lookouts and their red roofs are seen from
   *  anywhere (once a frame; the view culls the rest). */
  cull(cam?: GFX.Vector3): void {
    cullHidden(this.parts, this.horizon)
    if (cam) {
    ;(this.eye ??= new GFX.Vector3()).copy(cam)
    const R2 = this.reach * this.reach
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i], l = this.list[i]
      if (!p.obj.visible || l?.kind === 'tower') continue
      const dx = (p.box.min.x + p.box.max.x) / 2 - cam.x, dz = (p.box.min.z + p.box.max.z) / 2 - cam.z
      if (dx * dx + dz * dz > R2) p.obj.visible = false
    }
    }
    // (the modelled buildings with their landmark)
    // (the modelled buildings with their landmark — near, the full models; past FAR_M, their far LOD)
    if (this.buildings) for (const [li, g] of this.buildings) {
      g.visible = this.parts[li]?.obj.visible ?? true
      if (!g.visible || !cam || g.children.length < 2) continue
      const c = g.userData.c as GFX.Vector3, d2 = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2 + (c.y - cam.y) ** 2, far = d2 > FAR_M * FAR_M || !g.userData.near
      if (d2 < 200 * 200 && !g.userData.near) this.nearWanted?.()
      g.children[0].visible = !far; g.children[1].visible = far
    }
  }
  private reach = 900
  private nearWanted: (() => void) | null = null
  /** (the camera, as last seen) */
  private eye: GFX.Vector3 | null = null
  /** The modelled buildings to place (Buildings.ts), then each landmark's group of them. */
  private readonly placed: PlaceInstance[] = []
  /** (read by scripts/harness/placecost.mjs) */
  buildings: Map<number, GFX.Group> | null = null

  /** THE PLACES FOUND BY THEIR CIRCLE (PlaceMarks.ts — 2026-12-10, the user: "to discover, you need to go into that
   *  circle"): true for a place found only so — not by coming near; null: every place by coming near (`?placemarks=0`). */
  byCircle: ((l: Landmark) => boolean) | null = null
  /** Discover what the car (x, z) has reached (checked twice a second) — the places without a circle. */
  update(dt: number, x: number, z: number): void {
    if ((this.checkT -= dt) > 0) return
    this.checkT = 0.5
    for (const l of this.list) {
      if (this.found.has(l.id) || (l.x - x) ** 2 + (l.z - z) ** 2 > (l.r + 40) ** 2 || this.noFind?.(l) || this.byCircle?.(l)) continue
      this.discover(l)
    }
  }
  /** `l` found here and now: kept, paid and told (onDiscover). */
  discover(l: Landmark): void {
    if (this.found.has(l.id)) return
    const fresh = !this.own.has(l.id)
    this.found.add(l.id)
    if (fresh) { this.own.add(l.id); this.keepOwn() }
    this.onDiscover?.(l, this.found.size, this.list.length, fresh)
  }
}

// ---------------------------------------------------------------------------------------------------- the base camp
/** THE BASE CAMP (2026-11-04 — the user, a gameplay frame: "camps must look like this — big, the style, the size"):
 *  at full vehicle scale behind the tent — an EXPEDITION CAMPER (a 4×4 truck, a box body, the roof rack's spare wheels
 *  and cargo box, a ladder, an awning on poles, a roll-up rear door and its loading ramp), a car-hauler TRAILER with a
 *  tarped load, two ground TARPS, a TOOL CHEST on castors, JACK STANDS, stacked TYRES, JERRYCANS, a folding TABLE and
 *  CHAIRS, STRING LIGHTS that glow from dusk. Our own colours. Local frame: the camp faces +z; colliders by `col`. */
const PAINT: RGB = [0.42, 0.33, 0.16], PAINT_DARK: RGB = [0.27, 0.21, 0.1], BODY: RGB = [0.62, 0.58, 0.48]
const RUBBER: RGB = [0.045, 0.045, 0.05], HUB: RGB = [0.32, 0.32, 0.34], STEEL: RGB = [0.22, 0.22, 0.24]
const TARP: RGB = [0.14, 0.22, 0.2], TARP2: RGB = [0.3, 0.22, 0.12], AWNING: RGB = [0.55, 0.52, 0.45], CHEST: RGB = [0.08, 0.2, 0.26]
/** A wheel: a tyre (a short fat cylinder) and its hub, its axle along `ax` (unit), centre c. */
function wheel(b: Builder, c: GFX.Vector3, ax: GFX.Vector3, r: number, w: number) {
  b.log(c.clone().addScaledVector(ax, -w / 2), c.clone().addScaledVector(ax, w / 2), r, RUBBER)
  b.log(c.clone().addScaledVector(ax, -w / 2 - 0.01), c.clone().addScaledVector(ax, w / 2 + 0.01), r * 0.55, HUB)
}
export function baseCamp(b: Builder, col?: Col): void {
  // THE CAMPER: along x behind the tent, its side (windows, awning, ladder) facing the camp (+z)
  const cx = -1.2, cz = -7.4, wy = 0.62
  box(b, cx - 0.4, 0.98, cz, 3.9, 0.16, 0.8, STEEL)                                   // the chassis rails
  for (const x of [cx - 2.6, cx + 2.2]) for (const s of [-1, 1]) wheel(b, V(x, wy, cz + s * 1.08), Z, wy, 0.42)
  for (const x of [cx - 2.6, cx + 2.2]) for (const s of [-1, 1]) box(b, x, 1.32, cz + s * 1.12, 0.78, 0.06, 0.24, RUBBER) // mudguards
  // the cab: forward (+x), its windscreen and side windows
  const kx = cx + 2.75
  box(b, kx, 1.95, cz, 0.85, 0.82, 1.18, PAINT)
  box(b, kx + 0.5, 1.5, cz, 0.4, 0.38, 1.16, PAINT_DARK)                              // the bonnet's nose
  b.quad(V(kx + 0.86, 2.15, cz - 1.0), V(kx + 0.86, 2.15, cz + 1.0), V(kx + 0.86, 2.7, cz + 0.98), V(kx + 0.86, 2.7, cz - 0.98), GLASS)
  for (const s of [-1, 1]) box(b, kx + 0.15, 2.38, cz + s * 1.19, 0.5, 0.26, 0.005, GLASS)
  box(b, kx + 1.0, 1.05, cz, 0.12, 0.14, 1.22, STEEL)                                 // the bumper
  b.setGlow(0.5); for (const s of [-1, 1]) box(b, kx + 0.92, 1.42, cz + s * 0.82, 0.04, 0.09, 0.14, [0.5, 0.48, 0.4]); b.setGlow(0)
  // the box body: its roof a touch lighter, a band low along it, two windows and a door on the camp's side
  const bx = cx - 1.05, bl = 2.95
  box(b, bx, 2.42, cz, bl, 1.3, 1.26, BODY)
  box(b, bx, 3.76, cz, bl - 0.06, 0.05, 1.22, shade(BODY, 1.08))
  box(b, bx, 1.33, cz + 1.27, bl, 0.08, 0.005, PAINT_DARK)
  for (const x of [bx - 1.6, bx + 0.6]) { box(b, x, 2.75, cz + 1.27, 0.55, 0.36, 0.006, GLASS); box(b, x, 2.75, cz + 1.268, 0.62, 0.42, 0.004, shade(BODY, 0.7)) }
  box(b, bx + 1.85, 2.3, cz + 1.27, 0.42, 0.95, 0.006, shade(BODY, 0.82))           // the side door
  col?.(cx - 0.3, 2.0, cz, 4.0, 1.9, 1.3)
  // the ROLL-UP DOOR at the back (−x), up: its slats, and the LOADING RAMP down from the floor
  const rx = bx - bl
  for (let k = 0; k < 6; k++) box(b, rx - 0.01, 1.55 + k * 0.33, cz, 0.012, 0.13, 1.12, shade(BODY, k % 2 ? 0.9 : 0.78))
  for (const s of [-0.55, 0.55]) {
    const t0 = V(rx - 0.05, 1.3, cz + s), t1 = V(rx - 3.3, 0.02, cz + s), w = 0.32
    b.quad(t0.clone().add(V(0, 0, -w)), t0.clone().add(V(0, 0, w)), t1.clone().add(V(0, 0, w)), t1.clone().add(V(0, 0, -w)), s < 0 ? shade(BODY, 0.85) : DARK)
  }
  // the ROOF RACK: rails, two spare wheels laid flat, a black cargo box, a long kayak
  for (const s of [-1, 1]) b.log(V(bx - bl + 0.2, 3.98, cz + s * 1.05), V(bx + bl - 0.2, 3.98, cz + s * 1.05), 0.035, STEEL)
  for (const x of [bx - 1.9, bx - 0.6]) wheel(b, V(x, 4.05, cz - 0.35), Y, 0.5, 0.36)
  box(b, bx + 1.4, 4.12, cz - 0.1, 0.75, 0.3, 0.6, [0.05, 0.05, 0.055])
  b.box(V(bx + 0.2, 4.1, cz + 0.72), X, Y, Z, 2.6, 0.13, 0.3, [0.5, 0.36, 0.12])     // the kayak
  // the LADDER up the side, by the back
  for (const s of [-0.24, 0.24]) b.log(V(rx + 0.55 + s, 0.05, cz + 1.4), V(rx + 0.55 + s, 3.95, cz + 1.3), 0.025, STEEL)
  for (let k = 1; k < 12; k++) { const y = k * 0.33; b.log(V(rx + 0.31, y, cz + 1.4 - y * 0.026), V(rx + 0.79, y, cz + 1.4 - y * 0.026), 0.018, STEEL) }
  // the AWNING: off the body's top edge, out over the camp on two poles
  const a0 = V(bx - 2.4, 3.55, cz + 1.3), a1 = V(bx + 2.2, 3.55, cz + 1.3), a2 = V(bx + 2.2, 2.75, cz + 4.4), a3 = V(bx - 2.4, 2.75, cz + 4.4)
  b.quad(a0, a1, a2, a3, AWNING); b.quad(a3, a2, a1, a0, shade(AWNING, 0.8))
  for (const x of [bx - 2.4, bx + 2.2]) b.log(V(x, 0, cz + 4.4), V(x, 2.78, cz + 4.4), 0.03, STEEL)
  // THE TRAILER: a car-hauler deck on two wheels, its A-frame to the camper's hitch side, a tarped load on it
  const tx = 9.6, tz = -6.6
  box(b, tx, 0.78, tz, 2.6, 0.08, 1.1, STEEL)
  for (const s of [-1, 1]) wheel(b, V(tx - 0.2, 0.36, tz + s * 1.2), Z, 0.36, 0.24)
  b.log(V(tx - 2.6, 0.7, tz - 0.8), V(tx - 3.9, 0.55, tz), 0.04, STEEL); b.log(V(tx - 2.6, 0.7, tz + 0.8), V(tx - 3.9, 0.55, tz), 0.04, STEEL)
  box(b, tx, 1.35, tz, 2.1, 0.5, 0.95, [0.6, 0.6, 0.58])                               // the tarped load
  box(b, tx + 0.2, 2.0, tz, 1.2, 0.2, 0.85, [0.56, 0.56, 0.54])
  col?.(tx, 1.2, tz, 2.6, 1.0, 1.2)
  // TWO TARPS on the ground: the workshop's, the table's
  box(b, 3.6, 0.025, -1.6, 3.2, 0.02, 2.4, TARP)
  box(b, -5.6, 0.025, -2.6, 2.2, 0.02, 1.8, TARP2)
  // the TOOL CHEST on castors, its drawers
  const ch = V(-6.7, 0, -2.2)
  box(b, ch.x, 0.62, ch.z, 0.55, 0.5, 0.32, CHEST)
  for (let k = 0; k < 5; k++) box(b, ch.x, 0.3 + k * 0.17, ch.z + 0.33, 0.5, 0.06, 0.01, shade(CHEST, 1.5))
  box(b, ch.x, 1.16, ch.z, 0.57, 0.04, 0.34, [0.12, 0.12, 0.13])
  for (const sx of [-0.45, 0.45]) for (const sz of [-0.24, 0.24]) b.log(V(ch.x + sx, 0, ch.z + sz), V(ch.x + sx, 0.12, ch.z + sz), 0.05, RUBBER)
  col?.(ch.x, 0.6, ch.z, 0.6, 0.6, 0.35)
  // JACK STANDS on the workshop tarp, three pyramids of rods and a saddle
  for (const [jx, jz] of [[2.2, -2.6], [4.9, -2.4], [3.5, -0.4]]) {
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; b.log(V(jx + Math.cos(a) * 0.26, 0.04, jz + Math.sin(a) * 0.26), V(jx, 0.5, jz), 0.025, [0.5, 0.36, 0.06]) }
    b.log(V(jx, 0.45, jz), V(jx, 0.66, jz), 0.03, STEEL)
  }
  // TYRES: a stack of three, a pair leaning, one lying by the trailer
  for (let k = 0; k < 3; k++) wheel(b, V(6.4, 0.16 + k * 0.32, -3.3), Y, 0.48, 0.3)
  for (const [x, z, a] of [[1.0, -3.4, 0.25], [1.5, -3.5, 0.1]] as const) wheel(b, V(x, 0.46, z), V(Math.cos(a), 0, Math.sin(a)).applyAxisAngle(Y, 0), 0.46, 0.3)
  wheel(b, V(11.8, 0.15, -4.4), Y, 0.4, 0.26)
  // JERRYCANS by the camper's cab
  for (let k = 0; k < 3; k++) box(b, cx + 3.9 + k * 0.4, 0.26, cz + 1.8, 0.17, 0.26, 0.09, k === 1 ? [0.38, 0.06, 0.04] : [0.12, 0.2, 0.08])
  // a folding TABLE and two CHAIRS on the table's tarp
  const tb = V(-5.4, 0, -2.8)
  box(b, tb.x, 0.74, tb.z, 0.6, 0.025, 0.4, [0.75, 0.72, 0.64])
  for (const sx of [-0.52, 0.52]) for (const sz of [-0.32, 0.32]) b.log(V(tb.x + sx, 0, tb.z + sz), V(tb.x + sx, 0.73, tb.z + sz), 0.015, STEEL)
  for (const [x, z, a] of [[-4.5, -1.8, 0.4], [-6.2, -1.7, -0.5]] as const) {
    const u = V(Math.cos(a), 0, Math.sin(a)), w = V(-Math.sin(a), 0, Math.cos(a))
    b.box(V(x, 0.42, z), u, Y, w, 0.24, 0.02, 0.24, [0.15, 0.24, 0.22])
    b.box(V(x, 0.7, z).addScaledVector(w, -0.25), u, Y, w, 0.24, 0.26, 0.02, [0.15, 0.24, 0.22])
    for (const su of [-0.22, 0.22]) b.log(V(x, 0, z).addScaledVector(u, su).addScaledVector(w, 0.2), V(x, 0.42, z).addScaledVector(u, su).addScaledVector(w, -0.2), 0.012, STEEL)
  }
  // STRING LIGHTS: from the awning's front corner out to a pole by the fire, sagging; the bulbs glow from dusk
  const p0 = V(bx + 2.2, 2.75, cz + 4.4), pole = V(4.6, 0, 2.6), p1 = pole.clone().setY(2.6)
  b.log(pole, p1, 0.035, STEEL)
  const n = 14
  for (let k = 0; k <= n; k++) {
    const t = k / n, q = p0.clone().lerp(p1, t); q.y -= Math.sin(Math.PI * t) * 0.55
    if (k < n) { const r = p0.clone().lerp(p1, (k + 1) / n); r.y -= Math.sin((Math.PI * (k + 1)) / n) * 0.55; b.log(q, r, 0.006, DARK) }
    b.setGlow(0.8); box(b, q.x, q.y - 0.05, q.z, 0.035, 0.045, 0.035, [0.55, 0.45, 0.25]); b.setGlow(0)
  }
}

// ---------------------------------------------------------------------------------------------------- the kit
type Col = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, ground?: boolean) => void
type RGB = [number, number, number]
/** REAL SIZES (2026-11-02, the user: "the car is almost as big as some buildings — keep the size ratio"): the cars are
 *  real (the G500 4×4² 4.7 m long, 1.9 m tall); a trapper's cabin is ~7 × 5.5 m with ~3 m log walls, a sawmill's shed
 *  ~15 × 7.5 m — the kit's cabin (5.2 × 4.2, walls 2.4) and shed (12 × 6) drawn ×1.3 / ×1.25 (they still fit their
 *  levelled pads). The lookout (13 m), the shack (its dock sits at the lake's level), the mine's adit and the camps
 *  are real as built. */
const SCALE: Partial<Record<Landmark['kind'], number>> = { sawmill: 1.25 } // (the cabins: real size in Locations.ts since 2026-11-06)
const V = (x: number, y: number, z: number) => new GFX.Vector3(x, y, z)
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1)
const ROOF: RGB = [0.13, 0.095, 0.075], RED_ROOF: RGB = [0.46, 0.13, 0.08], TIN: RGB = [0.4, 0.27, 0.18]
const STONE: RGB = [0.4, 0.4, 0.41], DARK: RGB = [0.035, 0.03, 0.028], GLASS: RGB = [0.06, 0.065, 0.075]
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]
/** An axis-aligned box in the landmark's own frame. */
const box = (b: Builder, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, c: RGB) => b.box(V(cx, cy, cz), X, Y, Z, hx, hy, hz, c)
/** A gable ROOF over a w × d footprint, its ridge along z, eaves at y0, the ridge h higher, an overhang; slabs (both
 *  sides drawn) and the two gable ends' triangles down to the walls' top (wallY). */
function gable(b: Builder, w: number, d: number, y0: number, h: number, over: number, c: RGB, gableC: RGB, wallY = y0) {
  const W = w / 2 + over, D = d / 2 + over, Ls = Math.hypot(W, h)
  for (const sx of [-1, 1]) {
    const u = V(-sx * W, h, 0).normalize(), n = V(sx * h, W, 0).normalize()
    b.box(V((sx * W) / 2, y0 + h / 2, 0), u, n, Z, Ls / 2, 0.07, D, shade(c, sx > 0 ? 1 : 0.92))
  }
  const hi = y0 + h * ((W - over) / W)
  for (const sz of [-1, 1]) {
    const z = (sz * d) / 2, a = V(-w / 2, wallY, z), c2 = V(w / 2, wallY, z), t = V(0, hi, z)
    if (sz > 0) { b.tri(a, c2, t, gableC); b.tri(c2, a, t, shade(gableC, 0.7)) } else { b.tri(c2, a, t, gableC); b.tri(a, c2, t, shade(gableC, 0.7)) }
  }
}
/** A pyramid (hip) roof over a square of half size s at y0, apex h above. */
function hip(b: Builder, s: number, y0: number, h: number, c: RGB) {
  const ap = V(0, y0 + h, 0), cs = [V(-s, y0, -s), V(s, y0, -s), V(s, y0, s), V(-s, y0, s)]
  for (let i = 0; i < 4; i++) { const p = cs[i], q = cs[(i + 1) % 4]; b.tri(q, p, ap, shade(c, 0.85 + 0.15 * (i % 2))); b.tri(p, q, ap, shade(c, 0.6)) }
}
/** A window: a dark frame proud of the wall, glass that glows at night (normal along `out`). */
function windowAt(b: Builder, c: GFX.Vector3, out: GFX.Vector3, along: GFX.Vector3, hw: number, hh: number) {
  b.box(c, along, Y, out, hw + 0.08, hh + 0.08, 0.05, b.wood(0.6))
  b.setGlow(1)
  b.box(c.clone().addScaledVector(out, 0.04), along, Y, out, hw, hh, 0.03, GLASS)
  b.setGlow(0)
}

const KINDS: Partial<Record<Landmark['kind'], (b: Builder, l: Landmark, col: Col, map: MapData) => void>> = {
  /** FIRE LOOKOUT (2026-11-29, the user: "make the tower look more real and good" — as the Forest Service's timber
   *  lookouts are built): four squared timber legs splayed 13 m up, girts at each storey, plank X-braces bolted
   *  through steel gusset plates; a steel ladder up the front in its safety cage; on top a plank catwalk on joists
   *  and knee braces, an opening where the ladder comes through, a post-and-rail fence round it; the cab — battened
   *  walls, glass all round between corner posts and mullions, awning shutters propped open on three sides (not over
   *  the ladder's side: the climber stands there) — under a red standing-seam hip roof, its fascia, hip ridges, cap
   *  and lightning rod. (What the climb reads is as it was — Climb.ts: the ladder's line and its 43 rungs, the deck's
   *  top at 13.24, the catwalk's edge.) */
  tower(b, _l, col) {
    const H = 13, base = 2.4, top = 1.7
    // (the glass: the sky in it by day, a grey-blue — the plain dark glass read as a black band)
    const STEELC: RGB = [0.13, 0.135, 0.14], GALV: RGB = [0.3, 0.31, 0.32], SKY_GLASS: RGB = [0.2, 0.235, 0.27]
    /** The legs' offset from the middle at height y. */
    const at = (y: number) => base + (top - base) * (y / H)
    /** A squared timber (or plate) from a to c: `w` across (in the plane whose normal is `up`), `h` deep along it. */
    const beam = (a: GFX.Vector3, c: GFX.Vector3, w: number, h: number, colr: RGB, up: GFX.Vector3 = Y) => {
      const ax = c.clone().sub(a), L = ax.length()
      ax.normalize()
      let u = new GFX.Vector3().crossVectors(ax, up)
      if (u.lengthSq() < 1e-5) u = new GFX.Vector3().crossVectors(ax, X)
      u.normalize()
      const v = new GFX.Vector3().crossVectors(u, ax).normalize()
      b.box(a.clone().add(c).multiplyScalar(0.5), ax, v, u, L / 2, h / 2, w / 2, colr)
    }
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const
    const cornerAt = (i: number, y: number) => { const [sx, sz] = corners[i % 4], k = at(y); return V(sx * k, y, sz * k) }
    // THE LEGS: squared timbers, each running on down 9 m along its own line (on a peak the downhill legs reach the
    // ground, the uphill ones go into the hill: Landmarks sets a tower on its centre's ground)
    for (const [sx, sz] of corners) {
      const lo = base + (base - top) * (8.2 / (H + 0.8))
      beam(V(sx * lo, -9, sz * lo), V(sx * top, H + 0.02, sz * top), 0.3, 0.3, b.wood(0.82))
      col(sx * (base + top) / 2, H / 2, sz * (base + top) / 2, 0.3, H / 2, 0.3)
    }
    // THE GIRTS (a ring of timbers at each storey) and the X-BRACES between them: planks, flat to the face, a steel
    // gusset plate where they cross and a bolt-plate at each end
    const levels = [0.5, 4.6, 8.7, H - 0.35]
    for (const y of levels) for (let i = 0; i < 4; i++) beam(cornerAt(i, y), cornerAt(i + 1, y), 0.16, 0.24, b.wood(0.78))
    // (the lowest bay's sides SOLID, the ground to its second girt (4.6 m) — its X-braces: a walker went in under the tower through them, the
    //  camera after him (2026-11-29; a girt alone, 15 cm over the ground on the uphill side, was stepped over); the ladder
    //  stands outside them, and its climb is staged — Climb.ts)
    { const k = at(2.3); for (const [cx, cz, hx, hz] of [[0, k, k, 0.12], [0, -k, k, 0.12], [k, 0, 0.12, k], [-k, 0, 0.12, k]]) col(cx, 2.0, cz, hx, 2.8, hz) }
    for (let lv = 0; lv < 3; lv++) {
      const y0 = levels[lv] + 0.12, y1 = levels[lv + 1] - 0.12
      for (let i = 0; i < 4; i++) {
        const a0 = cornerAt(i, y0), a1 = cornerAt(i + 1, y0), c0 = cornerAt(i, y1), c1 = cornerAt(i + 1, y1)
        const mid = a0.clone().add(a1).add(c0).add(c1).multiplyScalar(0.25)
        const n = V(mid.x, 0, mid.z).normalize()
        // (the planks sit just outside the legs' faces)
        const o = n.clone().multiplyScalar(0.17)
        beam(a0.clone().add(o), c1.clone().add(o), 0.2, 0.06, b.wood(0.72), n)
        beam(a1.clone().add(o).addScaledVector(n, 0.06), c0.clone().add(o).addScaledVector(n, 0.06), 0.2, 0.06, b.wood(0.72), n)
        b.setSurf(SURF.metal)
        const along = a1.clone().sub(a0).normalize()
        b.box(mid.clone().addScaledVector(n, 0.24), along, Y, n, 0.17, 0.17, 0.012, STEELC)
        for (const p of [a0, a1, c0, c1]) b.box(p.clone().addScaledVector(n, 0.17), along, Y, n, 0.13, 0.13, 0.01, STEELC)
        b.setSurf(SURF.wood)
      }
    }
    // THE LADDER: steel, its rails on up past the deck as grab handles; its rungs TOWER_RUNG apart (climbed — Climb.ts,
    // the clips made for these rungs: scripts/oth/fight.py SET=climb)
    const lz = base + 0.25, lzTop = top + 0.25, lzAt = (y: number) => lz + (lzTop - lz) * Math.min(1, y / H)
    b.setSurf(SURF.metal)
    for (const sx of [-0.35, 0.35]) {
      beam(V(sx, 0, lz), V(sx, H, lzTop), 0.035, 0.08, GALV, Z)
      beam(V(sx, H, lzTop), V(sx, H + 1.05, lzTop + 0.08), 0.035, 0.07, GALV, Z)
    }
    for (let r = 1; r <= 43; r++) { const t = r / 43, y = t * H, z = lz + (lzTop - lz) * t; b.log(V(-0.35, y, z), V(0.35, y, z), 0.022, GALV) }
    // its cage: hoops every 1.1 m from 2.3 m up, five straps down them (deep enough to climb inside)
    const hoop = (y: number) => {
      const pts: GFX.Vector3[] = []
      for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push(V(Math.cos(a) * 0.42, y, lzAt(y) + Math.sin(a) * 0.74)) }
      return pts
    }
    const hoops: GFX.Vector3[][] = []
    for (let y = 2.3; y < H - 0.3; y += 1.1) {
      const h = hoop(y)
      hoops.push(h)
      for (let i = 0; i < 8; i++) b.log(h[i], h[i + 1], 0.018, STEELC)
    }
    for (const k of [1, 3, 4, 5, 7]) for (let j = 0; j + 1 < hoops.length; j++) b.log(hoops[j][k], hoops[j + 1][k], 0.014, STEELC)
    b.setSurf(SURF.wood)
    // THE CATWALK: joists on the top girt, planks across them (an opening at the ladder), knee braces from the legs
    const D = 2.6, deckTop = H + 0.24, gapX = 0.52, gapZ = 1.5
    for (const x of [-2.45, -1.25, 1.25, 2.45]) beam(V(x, H + 0.04, -D), V(x, H + 0.04, D), 0.12, 0.2, b.wood(0.7))
    beam(V(0, H + 0.04, -D), V(0, H + 0.04, gapZ), 0.12, 0.2, b.wood(0.7))
    beam(V(-1.25, H + 0.06, gapZ), V(1.25, H + 0.06, gapZ), 0.12, 0.16, b.wood(0.7))
    for (const z of [-D + 0.06, D - 0.06]) beam(V(-D, H + 0.06, z), V(D, H + 0.06, z), 0.12, 0.18, b.wood(0.66))
    for (let z = -D + 0.13; z < D; z += 0.26) {
      const c2 = b.wood(0.95 + 0.12 * Math.sin(z * 9.1))
      if (z > gapZ - 0.05) {
        for (const [x0, x1] of [[-D, -gapX], [gapX, D]]) box(b, (x0 + x1) / 2, deckTop - 0.04, z, (x1 - x0) / 2, 0.04, 0.12, c2)
      } else box(b, 0, deckTop - 0.04, z, D, 0.04, 0.12, c2)
    }
    for (let i = 0; i < 4; i++) {
      const c0 = cornerAt(i, H - 2.3), [sx, sz] = corners[i]
      beam(c0, V(sx * (D - 0.2), H - 0.02, sz * (D - 0.2)), 0.14, 0.14, b.wood(0.74))
    }
    // its fence: square posts every ~1.3 m, a top rail and a middle one — open where the ladder comes up
    const railY = deckTop + 0.96, midY = deckTop + 0.5
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a)
      const p = (u: number, v: number, y: number) => V(ca * u - sa * v, y, sa * u + ca * v)
      // (side i = 0 is +z: the ladder's)
      const runs: [number, number][] = i === 0 ? [[-2.55, -gapX], [gapX, 2.55]] : [[-2.55, 2.55]]
      for (const [u0, u1] of runs) {
        const n = Math.max(1, Math.round((u1 - u0) / 1.3))
        for (let j = 0; j <= n; j++) { const u = u0 + ((u1 - u0) * j) / n; beam(p(u, 2.55, deckTop), p(u, 2.55, railY + 0.06), 0.09, 0.09, b.wood(0.8)) }
        beam(p(u0, 2.55, railY), p(u1, 2.55, railY), 0.12, 0.06, b.wood(0.88))
        beam(p(u0, 2.55, midY), p(u1, 2.55, midY), 0.09, 0.05, b.wood(0.8))
      }
    }
    // THE CAB: battened walls to the sill, glass all round above it between corner posts and mullions, a header
    const CW = 1.6, sill = deckTop + 1.0, head = H + 2.12
    box(b, 0, (deckTop + sill) / 2, 0, CW - 0.02, (sill - deckTop) / 2, CW - 0.02, b.wood(1.0))
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, out = V(Math.sin(a), 0, Math.cos(a)), along = V(Math.cos(a), 0, -Math.sin(a))
      // (the battens)
      for (let u = -CW + 0.2; u < CW - 0.1; u += 0.32) b.box(out.clone().multiplyScalar(CW + 0.01).addScaledVector(along, u).setY((deckTop + sill) / 2), along, Y, out, 0.025, (sill - deckTop) / 2, 0.02, b.wood(0.85))
      // (the sill, proud of the wall)
      b.box(out.clone().multiplyScalar(CW + 0.04).setY(sill + 0.03), along, Y, out, CW + 0.08, 0.035, 0.07, b.wood(0.7))
      // (the glass — lit at night — and its mullions: four panes a side)
      const gc = out.clone().multiplyScalar(CW - 0.04).setY((sill + head) / 2)
      b.setGlow(1)
      b.setSurf(SURF.plain)
      b.box(gc, along, Y, out, CW - 0.06, (head - sill) / 2 - 0.03, 0.02, SKY_GLASS)
      b.setGlow(0)
      b.setSurf(SURF.wood)
      for (const u of [-CW / 2, 0, CW / 2]) b.box(out.clone().multiplyScalar(CW - 0.01).addScaledVector(along, u).setY((sill + head) / 2), along, Y, out, 0.035, (head - sill) / 2, 0.035, b.wood(0.6))
      b.box(out.clone().multiplyScalar(CW - 0.01).setY(sill + (head - sill) * 0.62), along, Y, out, CW - 0.04, 0.025, 0.035, b.wood(0.6))
      // (the corner post)
      const cp = V((Math.sin(a) + Math.cos(a)) * CW, 0, (Math.cos(a) - Math.sin(a)) * CW)
      beam(cp.clone().setY(deckTop), cp.clone().setY(head + 0.04), 0.13, 0.13, b.wood(0.75))
      // (the header)
      b.box(out.clone().multiplyScalar(CW).setY(head + 0.04), along, Y, out, CW + 0.06, 0.06, 0.06, b.wood(0.72))
      // AWNING SHUTTERS, propped open (not on the ladder's side, i = 0: the climber stands under it)
      if (i !== 0) {
        const th = 1.25, Lh = 0.78                       // its swing from hanging (rad), its depth (m)
        const down = out.clone().multiplyScalar(Math.sin(th)).addScaledVector(Y, -Math.cos(th))
        const hinge = out.clone().multiplyScalar(CW + 0.08).setY(head + 0.02)
        const sc = hinge.clone().addScaledVector(down, Lh / 2)
        const nrm = new GFX.Vector3().crossVectors(along, down).normalize()
        b.box(sc, along, down, nrm, CW - 0.02, Lh / 2, 0.025, b.wood(0.9))
        // (its framing battens, and the two props down to the sill)
        for (const u of [-CW + 0.1, 0, CW - 0.1]) b.box(sc.clone().addScaledVector(along, u).addScaledVector(nrm, -0.035), along, down, nrm, 0.03, Lh / 2, 0.015, b.wood(0.7))
        const tip = hinge.clone().addScaledVector(down, Lh)
        for (const u of [-CW + 0.25, CW - 0.25]) b.log(tip.clone().addScaledVector(along, u), out.clone().multiplyScalar(CW + 0.1).addScaledVector(along, u).setY(sill + 0.06), 0.022, b.wood(0.7))
      }
    }
    // THE ROOF: a red standing-seam hip over a fascia, its hips ridged, a cap, the lightning rod
    const R = 2.1, ry = H + 2.2, rh = 1.4, apex = V(0, ry + rh, 0)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, out = V(Math.sin(a), 0, Math.cos(a)), along = V(Math.cos(a), 0, -Math.sin(a))
      b.box(out.clone().multiplyScalar(R).setY(ry - 0.05), along, Y, out, R + 0.03, 0.08, 0.03, b.wood(0.55))
    }
    box(b, 0, ry - 0.02, 0, R - 0.02, 0.05, R - 0.02, b.wood(0.6)) // (the soffit, seen from the catwalk)
    b.setSurf(SURF.metal)
    hip(b, R, ry, rh, RED_ROOF)
    const cs = [V(-R, ry, -R), V(R, ry, -R), V(R, ry, R), V(-R, ry, R)]
    for (let i = 0; i < 4; i++) {
      const p = cs[i], q = cs[(i + 1) % 4], mid = p.clone().add(q).multiplyScalar(0.5), d = apex.clone().sub(mid)
      const n = new GFX.Vector3().crossVectors(q.clone().sub(p), apex.clone().sub(p)).normalize()
      const nn = n.y < 0 ? n.negate() : n
      // (the seams: up the slope from the eave to where they meet a hip)
      for (let j = 1; j < 9; j++) {
        const t = j / 9, s = 1 - Math.abs(2 * t - 1)
        const e = p.clone().lerp(q, t).addScaledVector(nn, 0.025)
        b.log(e, e.clone().addScaledVector(d, s * 0.97), 0.014, shade(RED_ROOF, 0.78))
      }
      b.log(p.clone().addScaledVector(nn, 0.03), apex.clone().addScaledVector(Y, 0.02), 0.04, shade(RED_ROOF, 0.6))
    }
    box(b, 0, apex.y + 0.03, 0, 0.12, 0.06, 0.12, shade(RED_ROOF, 0.55))
    b.log(apex.clone().setY(apex.y + 0.08), apex.clone().setY(apex.y + 1.25), 0.016, GALV)
    b.box(apex.clone().setY(apex.y + 0.7), X, Y, Z, 0.06, 0.06, 0.06, [0.22, 0.38, 0.42])
    b.setSurf(SURF.wood)
  },

  /** VIEWPOINT: a bench looking out over the drop, a signpost and a short log rail at the edge (its stacked-slab cairn
   *  gone — 2026-12-18, the user: "remove these from the game"). */
  view(b, l, col, map) {
    // THE BENCH ON ITS OWN GROUND (2026-12-14 — at the place's centre height it was half buried where the land rises
    // to the edge: Eagle Point's seat 0.14 m under the ground): the highest of the ground under its feet and before it
    const cr = Math.cos(l.rot), sr = Math.sin(l.rot), gl = (lx: number, lz: number) => map.height(l.x + lx * cr + lz * sr, l.z - lx * sr + lz * cr) - l.y
    const by = Math.max(0, gl(-0.85, 0.6), gl(0.85, 0.6), gl(0, 0.6), gl(0, 0.9))
    box(b, 0, by + 0.45, 0.6, 1.0, 0.05, 0.22, b.wood())
    box(b, 0, by + 0.75, 0.42, 1.0, 0.18, 0.03, b.wood())
    for (const sx of [-0.85, 0.85]) { const lg = Math.min(by, gl(sx, 0.6)) - 0.05; box(b, sx, (by + 0.44 + lg) / 2, 0.6, 0.05, (by + 0.44 - lg) / 2, 0.18, b.wood(0.7)) }
    col(0, by + 0.45, 0.6, 1.05, 0.45, 0.3)
    seatHere(0, by + 0.5, 0.6, 0, 0.9)   // (its back at z 0.42: one sat on it looks out, +z — Benches.ts)
    b.log(V(2.2, -0.3, -0.6), V(2.2, 2.3, -0.6), 0.08, b.wood(0.8))
    box(b, 2.2, 2.0, -0.5, 0.55, 0.16, 0.03, b.wood(1.1))
    col(2.2, 1.1, -0.6, 0.15, 1.1, 0.15)
    for (const sx of [-2.6, 0, 2.6]) b.log(V(sx, -0.3, 2.6), V(sx, 0.9, 2.6), 0.08, b.wood(0.8))
    b.log(V(-2.9, 0.8, 2.6), V(2.9, 0.8, 2.6), 0.07, b.wood(0.85))
    col(0, 0.5, 2.6, 3.0, 0.5, 0.15)
  },

  /** SAWMILL: an open shed on posts under a long rusty-tin gable roof, the saw bench in it, stacked LOG PILES in the
   *  yard, a sawdust heap and a little office hut. */
  sawmill(b, _l, col) {
    const L = 12, W = 6, Hh = 3.6
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
      const z = -L / 2 + (i * L) / 3
      b.log(V((sx * W) / 2, -0.3, z), V((sx * W) / 2, Hh, z), 0.13, b.wood(0.8))
      col((sx * W) / 2, Hh / 2, z, 0.18, Hh / 2, 0.18)
    }
    for (const sx of [-1, 1]) b.log(V((sx * W) / 2, Hh, -L / 2 - 0.3), V((sx * W) / 2, Hh, L / 2 + 0.3), 0.12, b.wood(0.75))
    gable(b, W, L, Hh + 0.1, 1.6, 0.5, TIN, b.wood(0.8))
    // the saw bench, a log on it, the blade
    box(b, 0, 0.45, 0, 0.6, 0.45, 4.2, b.wood(0.7))
    b.log(V(0, 1.15, -3.8), V(0, 1.15, 1.0), 0.3, b.wood(1.15))
    b.box(V(0, 1.2, 2.0), Y, Z, X, 0.55, 0.55, 0.02, [0.55, 0.56, 0.58])
    col(0, 0.6, 0, 0.7, 0.6, 4.2)
    // log piles in the yard: pyramids of long logs
    for (const [px, pz] of [[W / 2 + 3.5, -3.5], [W / 2 + 3.5, 2.5], [-W / 2 - 3.8, 4]] as const) {
      for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - r; i++) {
        const x = px - 0.95 + i * 0.62 + r * 0.31, y = 0.3 + r * 0.53
        b.log(V(x, y, pz - 2.6), V(x, y, pz + 2.6), 0.3, b.wood(1.1))
      }
      col(px, 1.0, pz, 1.4, 1.0, 2.7)
    }
    // the sawdust heap
    const sd: RGB = [0.62, 0.48, 0.3], hc = V(-W / 2 - 2.6, 0, -3.5), ring: GFX.Vector3[] = []
    for (let a = 0; a < 8; a++) ring.push(V(hc.x + Math.cos((a / 8) * 6.283) * 2.0, -0.1, hc.z + Math.sin((a / 8) * 6.283) * 1.6))
    for (let a = 0; a < 8; a++) b.tri(ring[(a + 1) % 8], ring[a], V(hc.x, 1.1, hc.z), shade(sd, 0.9 + 0.1 * (a % 2)))
    // the office hut
    box(b, -W / 2 - 3.2, 1.2, 1.2 - 4, 1.4, 1.2, 1.2, b.wood(0.95))
    windowAt(b, V(-W / 2 - 3.2 + 1.42, 1.4, -2.8), X, Z, 0.35, 0.3)
    gable(b, 2.8, 2.4, 2.4, 0.9, 0.25, ROOF, b.wood(0.85))
    col(-W / 2 - 3.2, 1.2, -2.8, 1.5, 1.2, 1.3)
  },

  /** METEORITE: a dark scorched boulder in its crater, cracks glowing ember-orange at night, chips scattered round. */
  /** The HIDDEN PLACES (terrain.py builds them — the basin, its fall and pool, the flowers): nothing to add. */
  falls() {},
  meadow() {},
  meteorite(b, _l, col) {
    const ico = new GFX.IcosahedronGeometry(1, 1), pos = ico.getAttribute('position')
    const pts: GFX.Vector3[] = []
    for (let i = 0; i < pos.count; i++) {
      const p = V(pos.getX(i), pos.getY(i), pos.getZ(i))
      const k = 1.5 + 0.35 * Math.sin(p.x * 5.1 + p.y * 3.3) * Math.cos(p.z * 4.7)
      pts.push(p.multiply(V(k * 1.15, k * 0.8, k)).add(V(0, 0.9, 0)))
    }
    for (let i = 0; i < pts.length; i += 3) {
      const glow = (i / 3) % 7 === 3
      if (glow) b.setGlow(0.7)
      b.tri(pts[i], pts[i + 1], pts[i + 2], glow ? [0.35, 0.12, 0.04] : shade([0.1, 0.09, 0.085], 0.8 + b.rnd() * 0.4))
      if (glow) b.setGlow(0)
    }
    col(0, 0.9, 0, 1.6, 1.0, 1.6)
    for (let i = 0; i < 9; i++) {
      const a = b.rnd() * 6.283, r = 3 + b.rnd() * 5, s = 0.15 + b.rnd() * 0.25
      b.box(V(Math.cos(a) * r, s * 0.6, Math.sin(a) * r), X, Y, Z, s, s * 0.7, s * 1.2, shade([0.12, 0.11, 0.1], 0.8 + b.rnd() * 0.5))
    }
  },
}

/** Where a camp's fire burns (local: the flames and the fire's light — Props.ts): Locations' FIRE_AT. */
export const FIRE_LOCAL = FIRE_AT

/** THE PLACES COMPOSED (Locations.ts — 2026-11-06): the cabins each their own story, the mine's whole site, the fishing
 *  hut, the camps in their styles, and the new places (Sites.ts). Each sets what lights up at night and where a fire
 *  burns (Props.ts reads them). */
const LIT = 2.25 // (a window's centre: floor 0.5 + 1.75)
const PLACES: Partial<Record<Landmark['kind'], (c: Ctx, l: Landmark, map: MapData) => void>> = {
  cabin(c, l) {
    const story = l.style ?? (l.name.startsWith('Trapper') ? 'trapper' : l.name.startsWith('Pond') ? 'pond' : l.name.startsWith('Birch') ? 'birch' : l.name.startsWith('Old') ? 'ruin' : ['trapper', 'pond', 'birch', 'ruin'][l.id % 4])
    if (story === 'trapper') cabin(c, { walls: 'log', roof: KC.shingle, state: 'lived', chimney: 'stone', model: 'cabin_trapper' })
    else if (story === 'pond') cabin(c, { walls: 'clap', paint: PAINTS.red, trim: KC.trim, roof: KC.shingleGrey, state: 'lived', shutters: PAINTS.green, chimney: 'pipe', model: 'cabin_pond' })
    else if (story === 'birch') cabin(c, { walls: 'batten', paint: PAINTS.slate, trim: PAINTS.white, roof: KC.greenRoof, tin: true, state: 'lived', chimney: 'stone', shutters: PAINTS.mustard, model: 'cabin_birch' })
    else cabin(c, { walls: 'clap', paint: PAINTS.mustard, trim: KC.trim, roof: KC.shingleGrey, state: 'ruin', chimney: 'stone', model: 'cabin_ruin' })
    cabinYard(c, story as 'trapper' | 'pond' | 'birch' | 'ruin')
    if (story !== 'ruin') l.lights = [[-2.2, LIT, 3.6], [4.6, LIT, -0.6], [-4.6, LIT, -0.6]]
    // (their chimneys smoke: the stone one's top, the pond cabin's stovepipe)
    if (story === 'trapper' || story === 'birch') l.smoke = [-4.7, 7.3, -0.8]
    if (story === 'pond') l.smoke = [-1.8, 6.5, -1.0]
  },
  airstrip(c, l, map) { airstripKit(c, l, map) }, // (docs/AIRSTRIPS.md — AirstripKit.ts)
  shack(c, l, map) { fishingHut(c, map.meta.water.lake.level - l.y); l.lights = [[-1.1, 1.9, 2.1]]; l.smoke = [-1.4, 4.7, -0.8] },
  mine(c) { mineSite(c) },
  camp(c, l) {
    const water = /Lake|Loon|Driftwood|River|Gravel|Alder|Still|Reed|Lily/.test(l.name)
    const st = (l.style as CampStyle | undefined) ?? (['expedition', 'hikers', 'fishers', 'abandoned'] as const)[l.id % 4]
    const style: CampStyle = st === 'fishers' && !water ? 'hikers' : st === 'expedition' && water && l.id % 8 < 4 ? 'fishers' : st
    l.style = style
    if (style === 'expedition') { campKit(c.b, c.col); baseCamp(c.b, c.col); c.clear(0, -2, 8, 6) } else campOf(c, style)
    if (style !== 'abandoned') { l.fire = [FIRE_AT.x, FIRE_AT.z]; l.lights = [[FIRE_AT.x - 3.6, 1.72, FIRE_AT.z + 0.4]] }
    if (style === 'hikers' || style === 'expedition') l.smoke = [FIRE_AT.x, 0.6, FIRE_AT.z]
  },
  ghost(c) { ghostHouse(c) },
  ruin(c, l) { houseRuin(c, l.id % 2 === 0) },
  ranger(c, l) { rangerStation(c); l.lights = [[-2.2, LIT, 3.6]] },
  garage(c) { garage(c) },
  shop(c) { shop(c) },
  fuel(c, l) { fuelStation(c); l.lights = [[-1.3, 1.6, -0.6], [2.2, 4.2, 2.0]] },
  shelter(c, l) { riverShelter(c); l.fire = [0, 3.6]; if (l.id % 2) l.smoke = [0, 0.6, 3.6] },
  hamlet(c) { hamlet(c) },
  research(c, l) { researchCamp(c); l.lights = [[0.2, 0.9, -0.3]] },
  dock(c, l) { pondDock(c, Number(l.style ?? 0) - l.y, l.id) },
  wreck(c, l) { wreck(c, Number(l.style ?? 0) - l.y) },
}
const CANVAS: RGB = [0.62, 0.22, 0.05]

/** THE CAMP KIT'S TWO LOG SEATS, in its frame (x, the top's height, z, the way one sat faces, half its length): by the
 *  fire, both facing it. */
export const CAMP_SEATS: [number, number, number, number, number][] = [[FIRE_AT.x, 0.4, FIRE_AT.z + 1.4, Math.PI, 0.85], [FIRE_AT.x + 1.47, 0.4, FIRE_AT.z, -Math.PI / 2, 0.75]]
/** … and in the world, for a camp kit stood at `l` by something other than a place (the Wardens' camps and the start's
 *  outpost — World; the player's own, pitched — main.ts): the places' own come through `seatHere` as they are built. */
export function campSeatsAt(l: { x: number; y: number; z: number; rot: number; tilt?: [number, number] }): Seat[] {
  const c = Math.cos(l.rot), sn = Math.sin(l.rot), t = l.tilt
  return CAMP_SEATS.map(([lx, ly, lz, yaw, half]) => ({ x: l.x + lx * c + lz * sn, y: l.y + ly + (t ? t[0] * lx + t[1] * lz : 0), z: l.z - lx * sn + lz * c, h: l.rot + yaw, half }))
}
/** A CAMP: an orange A-frame canvas tent (its door open, dark inside), a ring of stones round crossed logs (the
 *  embers glow from dusk), two log seats, a lantern on a pole, a red cooler. ~1.4 k vertices. Local frame: the camp
 *  faces +z (the view); `col` takes its colliders (the player's camp: none). */
export function campKit(b: Builder, col?: Col): void {
  // the tent (2026-11-06: a big canvas wall tent — the user: "tents too small beside our vehicles and people"): Kit's
  // A-frame, its ridge sagging between the poles, guy lines, the door's flaps tied back
  const tx = -2.6, tz = -0.8, L = 1.8, W = 1.5, H = 2.0
  kitTentA(b, tx, tz, 0, () => 0, CANVAS, L, W, H)
  col?.(tx, H / 2, tz, W, H / 2, L)
  // the fire ring, its logs and embers
  const f = FIRE_LOCAL
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2
    box(b, f.x + Math.cos(a) * 0.62, 0.1, f.z + Math.sin(a) * 0.62, 0.13, 0.11, 0.11, shade(STONE, 0.75 + 0.1 * (k % 3)))
  }
  b.log(V(f.x - 0.42, 0.12, f.z - 0.2), V(f.x + 0.42, 0.22, f.z + 0.18), 0.07, b.wood(0.55))
  b.log(V(f.x - 0.3, 0.22, f.z + 0.36), V(f.x + 0.32, 0.12, f.z - 0.36), 0.07, b.wood(0.5))
  b.setGlow(1)
  box(b, f.x, 0.06, f.z, 0.26, 0.05, 0.26, [0.35, 0.12, 0.04])
  b.setGlow(0)
  col?.(f.x, 0.15, f.z, 0.75, 0.15, 0.75)
  // two log seats round the fire
  b.log(V(f.x - 1.0, 0.2, f.z + 1.35), V(f.x + 1.0, 0.2, f.z + 1.45), 0.2, b.wood(0.9))
  b.log(V(f.x + 1.45, 0.2, f.z - 0.9), V(f.x + 1.5, 0.2, f.z + 0.9), 0.2, b.wood(0.95))
  col?.(f.x, 0.2, f.z + 1.4, 1.0, 0.2, 0.22)
  col?.(f.x + 1.47, 0.2, f.z, 0.22, 0.2, 0.9)
  // (both sat on facing the fire — Benches.ts; CAMP_SEATS: the same two for the camps no place builds)
  for (const [lx, ly, lz, yaw, half] of CAMP_SEATS) seatHere(lx, ly, lz, yaw, half)
  // a lantern on a pole by the tent's door
  b.log(V(-0.6, 0, 1.3), V(-0.6, 1.9, 1.3), 0.04, b.wood(0.7))
  b.setGlow(1)
  box(b, -0.6, 1.72, 1.42, 0.09, 0.12, 0.09, [0.5, 0.35, 0.15])
  b.setGlow(0)
  // a red cooler by the tent
  box(b, tx + 1.4, 0.22, tz - 0.9, 0.36, 0.22, 0.24, [0.42, 0.06, 0.04])
  box(b, tx + 1.4, 0.45, tz - 0.9, 0.38, 0.03, 0.26, [0.6, 0.6, 0.6])
  // FIREWOOD stacked beside the tent, a chopping STUMP with the axe in it
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) {
    const z = tz - 0.75 + i * 0.19 + r * 0.095, y = 0.09 + r * 0.16
    b.log(V(tx - W - 0.95, y, z), V(tx - W - 0.25, y, z), 0.08, b.wood(1.12 - 0.04 * i))
  }
  b.log(V(f.x + 2.3, 0, f.z - 1.7), V(f.x + 2.3, 0.44, f.z - 1.7), 0.23, b.wood(0.9))
  b.log(V(f.x + 2.3, 0.44, f.z - 1.7), V(f.x + 2.62, 0.92, f.z - 1.55), 0.024, b.wood(1.25))
  box(b, f.x + 2.32, 0.47, f.z - 1.7, 0.1, 0.05, 0.02, [0.32, 0.32, 0.34])
  // a few stones about the camp
  for (const [sx, sz, sr] of [[2.6, 2.4, 0.22], [-3.6, 1.8, 0.3], [0.2, -2.6, 0.18], [3.4, -0.4, 0.26]]) box(b, sx, sr * 0.55, sz, sr, sr * 0.6, sr * 0.8, shade(STONE, 0.7))
}
