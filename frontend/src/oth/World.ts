import { isMobileDevice } from '../rendering/quality/DeviceProfile'
import { prepareLeafTextures } from './leafTexture'
import { asset } from '../paths'
import { Isle } from './IsleBuild'
import { MarshTrees } from './MarshBuild'
import { isleOf } from './isle'
import * as GFX from './gfx'
import { type Atmosphere, LOOK } from './Atmosphere'
import { Birds } from './Birds'
import { Bridges, coplanarSettled } from './Bridges'
import { Bushes, placeBushes } from './Bushes'
import { at as bluffAt, bluffBushes } from './bluff'
import { Falls } from './Falls'
import { Glow } from './Glow'
import { Grass } from './Grass'
import { CROWN } from './treeGeometry'
import { Horizon } from './Horizon'
import { Landmarks, campSeatsAt, pavePatch } from './Landmarks'
import { Wonders } from './Wonders'
import { planWardens, Wardens } from './Wardens'
import { loadWardens } from './wardenRec'
import { type Landmark, MapData } from './MapData'
import { gameParams } from '../settings'
import { marshK, seaDist } from './lakeland'
import { placeThings } from './Places'
import type { DeadEnd } from './roadjoin'
import { NOTES, planSites, regrowPads } from './Sites'
import { Airstrips, airstripKeep, airstripPlaces, LOOK_GRASS, STRIPS } from './Airstrips'
import { Props } from './Props'
import type { Tier } from './quality'
import { Rocks } from './Rocks'
import { Terrain } from './Terrain'
import type { TerrainShadow } from './TerrainShadow'
import { parklandOf, placeTrees, Trees, TREE_STRIDE } from './Trees'
import { Water } from './Water'
import { freshTowers, seatTowers } from './Regions'
import { SHOPS } from './Shops'
import { PUMPS } from './pumpDefs'
import { FUEL_STN } from './Locations'
import { Flowers } from './Flowers'
import { Clutter } from './Clutter'
import { Mist } from './Mist'

/**
 * A WORLD (2026-11-02, the user: "go through a fog, the old world disappears, we entirely remove it … then load the
 * other world"): everything built from one map — its ground, grass, rocks, trees, bushes, water, falls, bridges,
 * landmarks, the small things (Places / Props), the birds — under one group, built in steps (`pace` between them: a
 * world built behind the fog while the car drives lets the frames through) and DISPOSED whole: every geometry,
 * material, texture and render target it made goes back to the GPU, nothing of it stays behind.
 *
 * What lasts across worlds lives in main.ts: the renderer, the camera, the sky and the light (Atmosphere), the car
 * and the physics (OthPhysics.setWorld swaps the colliders), the sound, the HUD, the terrain shadow (its worker gets the
 * new ground: TerrainShadow.setMap). They see the current world's map through liveMap().
 */
export type WorldId = 'valley'
export const WORLDS: Record<WorldId, { path: string; name: string }> = {
  valley: { path: asset('oth/valley'), name: 'the valley' },
}

export interface WorldEnv {
  renderer: GFX.WebGLRenderer
  /** The view and the scene the world will be drawn in (its shaders compiled for them before it's entered). */
  camera: GFX.PerspectiveCamera
  scene: GFX.Scene
  atmos: Atmosphere
  tier: Tier
  /** The terrain shadow (lasts across worlds; set to each world's ground in turn — World.adopt). */
  shadow: TerrainShadow
  /** The far grid every world's materials read (the same Vector4 always: the car's material holds it). */
  farGrid: GFX.Vector4
  birds: boolean
  occlusion: boolean
  /** (the first world) each piece handed over as it's built — into the hidden scene, its shaders warmed while the rest is
   *  built (main.ts); the world's own group takes it after */
  stage?: (o: GFX.Object3D) => void
}

/** About how many steps a world's build reports (World.build's progress: distinct step labels). */
const BUILD_STEPS = 29

/** A YIELD TO THE BROWSER — the next task, not a microtask: input, a frame, the title's own animation get their turn
 *  (`scheduler.yield` where there is one; else a message round a channel — no 4 ms clamp, and it runs in a hidden tab,
 *  where a frame's callback doesn't). */
export function nextTask(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  if (s?.yield) return s.yield()
  return new Promise<void>((res) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); res() }; c.port2.postMessage(0) })
}

/** World.outlandJob's: where the player is and looks (each tile chosen by it), how far to go this run, each tile's news. */
export interface OutlandOpts {
  focus(): { x: number; z: number; dx: number; dz: number }
  /** stop when the nearest tile left is further than this (m); undefined: place them all */
  within?: number
  /** a tile placed: the trees from `first` to `count` new (the trunks, the GPS) */
  onTile?(first: number, count: number): void
}
export class World {
  readonly group = new GFX.Group()
  /** How long each step took to build (ms) — the dev stats, the crossing's budget. */
  readonly timings: Record<string, number> = {}
  /** The bush airstrips (Airstrips.ts — docs/AIRSTRIPS.md): their surfaces. */
  airstrips: Airstrips | null = null
  /** The outland's wonders (Wonders.ts: the World Tree, the stone arch). */
  wonders: Wonders | null = null
  /** The ground's small things round the camera (Clutter.ts — the look, 2026-11-13). */
  clutter: Clutter | null = null
  /** WILDFLOWERS in clumps (Flowers.ts — tiny-world's flowers, a few; ?flowers=0: none) */
  flowers: Flowers | null = null
  /** The ground mist in the hollows (Mist.ts — the look). */
  mist: Mist | null = null
  /** The Wardens' country (Wardens.ts: the outland's ruins, giants, writings). */
  wardens: Wardens | null = null
  /** THE LAKE'S ISLAND's things and its daily crate (IsleBuild.ts — isle.ts; null: a world without one, ?isle=0) */
  isle: Isle | null = null
  /** GREYWATER MARSH's dead trees (MarshBuild.ts; null: ?marshtrees=0, or a map without the marsh) */
  marshTrees: MarshTrees | null = null
  /** what's made AFTER the game is shown (World.build — main.ts runs each a slice a frame, then its `done`) */
  late: { label: string; run: Generator<void, void, void>; done?: () => void }[] = []
  /** (the first world) the builders' overlap passes all in — main.ts waits for it before the warm-up */

  private constructor(
    readonly id: WorldId,
    readonly map: MapData,
    readonly terrain: Terrain,
    readonly rocks: Rocks,
    readonly grass: Grass,
    readonly water: Water,
    readonly falls: Falls,
    readonly trees: Trees,
    readonly bushes: Bushes,
    readonly horizon: Horizon,
    readonly bridges: Bridges,
    readonly glow: Glow | null,
    readonly landmarks: Landmarks,
    readonly props: Props,
    readonly birds: Birds | null,
    /** Every landmark and camp (the signposts, the map, the journal count them). */
    readonly places: Landmark[],
  ) {}

  /** Build world `id` (its files fetched first); `pace` runs between the steps — by default a real yield to the
   *  browser (`nextTask`: 2026-12-15 — it was `async () => {}`, a microtask: the whole build after the map's files was
   *  ONE task, 9.6 s at a 4× slower CPU, "Page Unresponsive" on a 4 GB HD 620 laptop — the monitor; `loadfreeze.mjs`). */
  static async build(id: WorldId, env: WorldEnv, pace: () => Promise<void> = nextTask, onProgress?: (f: number) => void, loaded?: MapData): Promise<World> {
    const timings: Record<string, number> = {}
    const t0 = performance.now()
    // (the progress: the map's files and preparing, then each step as it ends — one bar that only goes forward; a map
    //  loaded already, the steps are the whole of it. BUILD_STEPS: the steps a world takes, about)
    const mapShare = loaded ? 0 : 0.5, done = new Set<string>()
    // (the Wardens' plan as recorded — wardenRec.ts: fetched beside the map's grids, read when the plan's step comes)
    const wardensRec = id === 'valley' ? loadWardens(WORLDS[id].path) : Promise.resolve(null)
    const map = loaded ?? (await MapData.load(WORLDS[id].path, env.tier.terrainLeaf, (f) => onProgress?.(f * mapShare)))
    timings.load = performance.now() - t0
    // (the leaves' atlases painted in their worker meanwhile — leafTexture.ts: in before anything is made with them)
    await prepareLeafTextures()
    const stepDone = (label: string) => { done.add(label); onProgress?.(mapShare + (1 - mapShare) * Math.min(0.98, done.size / BUILD_STEPS)) }
    const step = async <T>(label: string, f: () => T): Promise<Awaited<T>> => {
      const t = performance.now()
      const r = await f()   // (timed to its end: an async step — a model fetched — was timed only to its first await)
      if (env.stage && r && typeof r === 'object') { const g = (r as { group?: unknown }).group ?? (r as { mesh?: unknown }).mesh; if (g instanceof GFX.Object3D && !g.parent) env.stage(g) }
      timings[label] = performance.now() - t
      timings['@' + label] = performance.now() - t0
      performance.measure('world ' + label, { start: t })   // (each step in a profile, and in loadfreeze.mjs)
      stepDone(label)
      await pace()
      return r
    }
    /** A step done a slice at a time (a generator yielding as it goes): ~6 ms of it a frame, then `pace`. */
    const sliced = async (label: string, gen: Generator<void, void, void>): Promise<void> => {
      const t = performance.now()
      let s = t, busy = 0
      for (const _ of gen) if (performance.now() - s > 6) { busy += performance.now() - s; await pace(); s = performance.now() }
      timings[label] = busy + performance.now() - s
      timings[label + ' (frames)'] = performance.now() - t
      timings['@' + label] = performance.now() - t0
      stepDone(label)
    }
    /** `sliced` for a generator that returns what it made */
    const slicedR = async <R>(label: string, gen: Generator<void, R, void>): Promise<R> => {
      let out!: R
      await sliced(label, (function* () { out = yield* gen })())
      return out
    }
    const { atmos, tier, shadow } = env
    // (an old tower given a new seat — Regions.ts: moved first, so what's placed round the landmarks sees where it stands)
    if (id === 'valley') seatTowers(map)
    await step('shadow', () => shadow.setMap(map))
    let farGrid = new GFX.Vector4()
    const terrain = await step('terrain', () => {
      const t = new Terrain(map, atmos, tier, shadow, env.renderer)
      // (the far grid the car's material holds: this world's values in the same Vector4 — at once, or at the swap)
      farGrid = t.uniforms.uFarGrid.value.clone()
      env.farGrid.copy(farGrid)
      t.uniforms.uFarGrid.value = env.farGrid
      return t
    })
    const rocks = await step('rocks', () => new Rocks(map, atmos, shadow, tier, env.farGrid))
    // THE DEAD ENDS JOINED (roadjoin.ts — 2026-11-30, the user: "roads cut off in the middle … join them"): laid and
    // graded as the map loaded (mapPrep.ts — they're outland roads now: the woods, the bushes and the small things keep
    // off them as off any road); the stones already on a join's line taken away here
    const joins = map.meta.joins
    if (joins?.roads.length) rocks.removeWithin(joins.roads.flatMap((L) => L.map(([x, z]) => [x, z, map.roadHW + 2.5] as [number, number, number])))
    const deadEnds: DeadEnd[] = joins?.ends ?? []
    await sliced('rock footprint', rocks.stampFootprint())
    const grass = await step('grass', () => new Grass(map, atmos, terrain, tier, rocks.footprint, env.renderer))
    const water = await step('water', () => new Water(map, atmos, terrain, tier, rocks.footprint))
    const falls = await step('falls', () => new Falls(map, atmos))
    // THE OUTLAND'S WOODS AND BUSHES PLACED AFTER THE GAME HAS BEGUN (2026-11-30 — the whole country played: its placing
    // was 3.3 s of a phone's load, for land a kilometre and more from where a game starts): the valley's now, the
    // outland's a little a frame once you're driving (World.outlandJob), numbered after the valley's — no valley tree's
    // number moves (co-op's felled trees are by number). ?olate=0: all of it in the load (the A/B).
    const late = map.play > map.half + 100 && gameParams().get('olate') !== '0'
    const treeData: number[] = []
    await sliced('placing trees', placeTrees(map, rocks, treeData, late ? 'box' : 'all'))
    const bushData: number[] = []
    await sliced('placing bushes', placeBushes(map, rocks, bushData, late ? 'box' : 'all'))
    // (THE GREY BANK's bushes — bluff.ts: at its wall's foot and along its rim; ?bluff=0 none)
    if (id === 'valley' && gameParams().get('bluff') !== '0') for (const [bs, bd, size, kind] of bluffBushes()) { const [x, z] = bluffAt(bs, bd); bushData.push(x, map.height(x, z) - 0.12 * size, z, size, (bs * 2.399) % 6.283, kind, (bs * 0.618) % 1) }
    // THE SMALL THINGS (Places.ts picks where, seeded) — from the trees' places alone (the same as ever),
    // then THE NEW PLACES (Sites.ts — 2026-11-06) clear of all of it; the trees, bushes and stones on the new
    // places' ground taken out before the trees and bushes are built
    let treeAll = new Float32Array(treeData)
    const placed = await slicedR('places', placeThings(map, rocks, { data: treeAll, count: treeAll.length / TREE_STRIDE } as unknown as Trees))
    // THE REGIONS' FRESH TOWERS and THE REPAIR SHOPS (2026-11-28 — docs/PLAN_explore.md): landmarks like the others,
    // added before the new places are planned round them
    if (id === 'valley') map.meta.landmarks = [...(map.meta.landmarks ?? []), ...freshTowers(map), ...SHOPS.map((s) => ({ id: s.id, kind: 'shop' as const, name: s.name, x: s.x, z: s.z, y: map.height(s.x, s.z), rot: s.rot, r: 9 })), ...(gameParams().get('pumps') === '0' ? [] : PUMPS.map((s) => ({ id: s.id, kind: 'fuel' as const, name: s.name, x: s.x, z: s.z, y: map.height(s.x, s.z), rot: s.rot, r: 9 })))]
    // (?sites=0: without the new places — the cost A/B)
    const plan = gameParams().get('sites') === '0' ? { sites: [], keep: [] } : await step('sites', () => planSites(map, rocks, placed.props, [...(map.meta.landmarks ?? []), ...placed.camps], 1000))
    // (the trees, bushes and stones kept off the fresh towers and the shops: their ground)
    // (and every tower: an old one given a new seat — Regions.ts — stands where the map planted trees)
    if (id === 'valley') for (const l of map.meta.landmarks ?? []) if ((l.id >= 400 && l.id < 420) || l.kind === 'tower') (plan.keep as [number, number, number][]).push([l.x, l.z, l.kind === 'shop' || l.kind === 'fuel' ? 14 : 8])
    // (… and the LOOKOUTS at the roads' ends no join reached — roadjoin.ts, outland places the valley's own placement
    //  doesn't know: the cairn's ground, the deck's run out over the brink)
    for (const q of map.meta.outland?.places ?? []) if (q.id >= 500 && q.kind === 'view') (plan.keep as [number, number, number][]).push([q.x, q.z, 12], ...(q.deck ? [[q.x + Math.cos(q.rot ?? 0) * 14, q.z + Math.sin(q.rot ?? 0) * 14, 14] as [number, number, number]] : []))
    // (… and THE AIRSTRIPS' ground — Airstrips.ts, docs/AIRSTRIPS.md: the strip, its sides, its run-outs and the way in)
    if (id === 'valley') (plan.keep as [number, number, number][]).push(...airstripKeep(map))
    // THE WARDENS' COUNTRY (Wardens.ts): its ruins planned now, so the trees, bushes and stones keep off them
    const wrec = await wardensRec
    const wplan = await step('wardens plan', () => planWardens(map, rocks, wrec))
    // (GREYWATER MARSH — 2026-12-17, the user: "remove the stones from that place … broken stone walls": the roads' walls,
    //  their rubble and creepers, kept out of the marsh — lakeland.ts marshK; their solids with them)
    // (what stands between the plans and the trees, timed piece by piece — loadtime.mjs: `world …` measures)
    let tSeg = performance.now()
    const seg = (label: string) => { performance.measure('world ' + label, { start: tSeg }); tSeg = performance.now() }
    { const WALLS = new Set(['drywall', 'drywall2', 'creeper', 'kerb', 'kerb2', 'rubble', 'block', 'stone'])
      const gone = wplan.pieces.filter((p) => WALLS.has(p.k) && marshK(p.x, p.z) > 0)
      if (gone.length) {
        wplan.pieces = wplan.pieces.filter((p) => !(WALLS.has(p.k) && marshK(p.x, p.z) > 0))
        const kept = wplan.pieces.filter((p) => marshK(p.x, p.z) > 0)
        wplan.cols = wplan.cols.filter((c) => marshK(c.x, c.z) <= 0 || kept.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 4))
      } }
    // (… and THE OLD ROADS' WALLS — 2026-12-18, the roads re-routed (scripts/oth/reroute.mjs): the recorded plan's walls,
    //  kerbs and rubble lined the old roads; where one now crosses or stands on a road (any way: tracks, roads, paths), its
    //  solid and every piece inside that solid taken off — trackdrive SET=outland stalled on them)
    if (map.meta.trailsRerouted) {
      const onWay = (c: { x: number; z: number; rot: number; hx: number; hz: number }) => {
        const L = Math.max(c.hx, c.hz), ax = c.hx >= c.hz ? Math.cos(c.rot) : Math.sin(c.rot), az = c.hx >= c.hz ? -Math.sin(c.rot) : Math.cos(c.rot)
        for (let t = -1; t <= 1.001; t += 0.25) if (map.wayEdge(c.x + ax * L * t, c.z + az * L * t) < 0.6) return true
        return false
      }
      const inside = (c: { x: number; z: number; rot: number; hx: number; hz: number }, x: number, z: number) => {
        const dx = x - c.x, dz = z - c.z, co = Math.cos(c.rot), si = Math.sin(c.rot), u = dx * co - dz * si, v = dx * si + dz * co
        return Math.abs(u) < c.hx + 0.6 && Math.abs(v) < c.hz + 0.6
      }
      seg('wardens marsh')
      const gone = wplan.cols.filter((c) => c.hx * c.hz < 40 && onWay(c))
      seg('wardens on a way')
      if (gone.length) {
        const G = new Set(gone)
        wplan.cols = wplan.cols.filter((c) => !G.has(c))
        // (the solids taken off, in a 32 m grid — each in every cell its reach touches —, so a piece asks its own cell's
        //  and not every one of them: 2026-12-18, the load — every piece against every solid was 1.3 s of it, 5 s on a
        //  phone; the same pieces go)
        const CELL = 32, grid = new Map<number, typeof gone>()
        for (const c of gone) {
          const r = Math.max(c.hx, c.hz) + 1
          for (let i = Math.floor((c.x - r) / CELL); i <= Math.floor((c.x + r) / CELL); i++) for (let j = Math.floor((c.z - r) / CELL); j <= Math.floor((c.z + r) / CELL); j++) {
            const h = i * 65536 + j, l = grid.get(h)
            if (l) l.push(c); else grid.set(h, [c])
          }
        }
        wplan.pieces = wplan.pieces.filter((p) => {
          const l = grid.get(Math.floor(p.x / CELL) * 65536 + Math.floor(p.z / CELL))
          return !l || !l.some((c) => (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < (Math.max(c.hx, c.hz) + 1) ** 2 && inside(c, p.x, p.z))
        })
      }
      seg('wardens off the ways')
    }
    // (… and NOTHING OF THEIRS IN THE SEA — 2026-12-18: the recorded plan's sites, walls and solids whose ground went under
    //  the sea, gone with them; mapPrep took the sites themselves off the map)
    if (map.meta.sea) {
      const dry = (x: number, z: number) => seaDist(x, z) < -6
      wplan.pieces = wplan.pieces.filter((p) => dry(p.x, p.z))
      wplan.cols = wplan.cols.filter((c) => dry(c.x, c.z))
      wplan.keep = wplan.keep.filter(([x, z]) => dry(x, z))
      wplan.sites = wplan.sites.filter((l) => dry(l.x, l.z))
    }
    seg('wardens cull')
    // (THE WETLANDS dried round what was placed after them — the camps, the new sites, the Wardens' — MapData.dryAround)
    map.dryAround([...placed.camps.map((c) => [c.x, c.z, c.r + 8] as const), ...plan.sites.map((s) => [s.x, s.z, s.r + 8] as const), ...plan.keep, ...wplan.keep])
    // (… and the pools the load's later shaping left hanging over the ground — MapData.dryHanging; ?dryhang=0 as it was)
    if (gameParams().get('dryhang') !== '0') { const n = map.dryHanging(); if (n) console.info(`[wetlands] ${n} hanging place(s) dried`) }
    // (… and then THE WETLANDS' WATER laid in their pools — Water.addWetland: what dryAround left of it)
    seg('dry around')
    water.addWetland(map)
    seg('wetland water')
    water.addSea(map)   // (THE SEA — lakeland.ts: one sheet, its coast the ground's)
    seg('sea')
    const wk = new Map<number, [number, number, number][]>()
    for (const k of wplan.keep) { const h = Math.floor(k[0] / 64) * 4096 + Math.floor(k[1] / 64); const l = wk.get(h); if (l) l.push(k); else wk.set(h, [k]) }
    const wardenOpen = (x: number, z: number) => {
      const ci = Math.floor(x / 64), cj = Math.floor(z / 64)
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const [kx, kz, r] of wk.get(i * 4096 + j) ?? []) if ((x - kx) ** 2 + (z - kz) ** 2 < r * r) return false
      return true
    }
    // (… and off the NARROW WAYS — paths.ts, the towns' alleys the Wardens' plan just added: no trunk within 1.2 m of an edge)
    // (the places' own ground, looked up in a 64 m grid — each circle in every cell it reaches — not by every circle for
    //  every tree and bush: 2026-11-30, the whole country loaded, 1.6 s of a phone's load went to that scan; the same
    //  answer, a circle's edge itself still "not open")
    const pk = new Map<number, [number, number, number][]>()
    for (const k of plan.keep as [number, number, number][]) {
      for (let i = Math.floor((k[0] - k[2]) / 64); i <= Math.floor((k[0] + k[2]) / 64); i++) for (let j = Math.floor((k[1] - k[2]) / 64); j <= Math.floor((k[1] + k[2]) / 64); j++) {
        const h = i * 4096 + j, l = pk.get(h)
        if (l) l.push(k); else pk.set(h, [k])
      }
    }
    const placeOpen = (x: number, z: number) => {
      for (const [kx, kz, r] of pk.get(Math.floor(x / 64) * 4096 + Math.floor(z / 64)) ?? []) if ((x - kx) ** 2 + (z - kz) ** 2 <= r * r) return false
      return true
    }
    // (… and never in a wetland's water or on its clay — mapPrep.wetlands, the ground's own shape: taken out after the
    //  placing, which draws on as ever — 2026-12-12)
    const open = (x: number, z: number) => placeOpen(x, z) && wardenOpen(x, z) && map.pathEdge(x, z) > 1.2 && !map.drowned(x, z)
    const keepEvery = (a: ArrayLike<number>, stride: number) => { const o: number[] = []; for (let i = 0; i < a.length; i += stride) if (open(a[i], a[i + 2])) for (let k = 0; k < stride; k++) o.push(a[i + k]); return new Float32Array(o) }
    seg('open grids')
    rocks.removeWithin(plan.keep)
    rocks.removeWithin(wplan.keep)
    seg('rocks within')
    // (the stones in a wetland's water — not the crags: they stand out of it)
    rocks.removeIf((r) => !r.crag && map.wetAt(r.x, r.z)[0] > 0.4)
    // (… and every stone in GREYWATER MARSH — the user: "remove the stones from that place")
    rocks.removeIf((r) => marshK(r.x, r.z) > 0.15)
    seg('rocks wet')
    // (the alleys came after the stones: a stone in one taken out)
    { const ps = map.meta.paths; if (ps) rocks.removeWithin(ps.lines.flatMap((L, i) => (ps.kind[i] === 'alley' ? L.map(([x, z]) => [x, z, 2.6] as [number, number, number]) : []))) }
    // (and the small things on it: pebbles, logs, stumps — never a sign, a camp's)
    placed.props = placed.props.filter((p) => !['stones', 'log', 'stump', 'logs'].includes(p.kind) || open(p.x, p.z))
    // (THE CAIRNS GONE — 2026-12-18, the user, of the stacked slabs at a trail's high point: "remove these from the
    //  game"; Places still picks their spots — nothing else placed moves — and none is drawn or solid)
    placed.props = placed.props.filter((p) => p.kind !== 'cairn')
    // (the look, 2026-11-13 — the user: "remove those from the game": the meadows' small RUINS, a lone stone chimney among
    //  low walls, read as a tall box standing in a field)
    if (LOOK) placed.props = placed.props.filter((p) => p.kind !== 'ruin')
    seg('props open')
    const dressed = { trees: keepEvery(treeAll, TREE_STRIDE), bushes: keepEvery(bushData, 7) }
    seg('trees open')
    // (the placement's own lists let go — 2026-11-18, the memory: this scope lives on (closures made below are kept), and
    //  with it every tree's eight numbers a second time, 12.9 MB)
    treeAll = new Float32Array(0); treeData.length = 0; bushData.length = 0
    const trees = await step('trees', () => new Trees(map, atmos, shadow, tier, rocks, true, dressed.trees))
    grass.setCanopy(trees.shade, CROWN, map.half) // (the grass thinner under the trees that stand — not over the forest mask's whole zone)
    if (!late && map.play > map.half + 100) for (const _ of grass.setCanopyOut(trees.data, TREE_STRIDE, 0, trees.count, CROWN, map.play, map.half)); // (?olate=0: the outland's trees are here already)
    await step('impostors', () => trees.bakeImpostors(env.renderer))
    const bushes = await step('bushes', () => new Bushes(map, atmos, shadow, tier, rocks, trees.leafTexture, dressed.bushes))
    // OCCLUSION CULLING: what the hills hide (trees, rocks, bushes behind them are skipped)
    const horizon = await step('horizon', () => new Horizon(map, Math.max(tier.treeReach, tier.rockReach)))
    horizon.enabled = env.occlusion
    trees.horizon = rocks.horizon = bushes.horizon = terrain.horizon = horizon
    // THE AIRSTRIPS' SURFACES (Airstrips.ts), and the grass told where they are (none on a bare one, short on the mown)
    const airstrips = id === 'valley' ? new Airstrips(map, atmos, terrain) : null
    if (airstrips) { airstrips.horizon = horizon; grass.setStrips(STRIPS.map((s) => ({ ...s, kind: LOOK_GRASS[s.look] }))) }
    const bridges = await step('bridges', () => new Bridges(map, atmos, shadow, tier, env.farGrid))
    // without the post pass: the bloom and the god rays painted forward (Glow.ts)
    const glow = tier.bloom ? null : await step('glow', () => new Glow(map, atmos, tier.name === 'ultra' && !isMobileDevice() ? 40 : tier.name === 'high' && !isMobileDevice() ? 32 : 20, shadow, env.farGrid))
    atmos.uniforms.uGlow.value = glow ? 1 : 0
    // (the verges' stones join the rocks now, clear of the trees, the things and the new places: Rocks.settleVerge)
    // (… and the Wardens' ground beyond the box: the outland's outcrops and verge stones — Rocks.ts — are verge stones)
    await step('verge', () => rocks.settleVerge(trees.data, TREE_STRIDE, placed.props, [...plan.keep, ...wplan.keep.filter(([x, z]) => Math.abs(x) > map.half || Math.abs(z) > map.half)]))
    // the old landmarks' pads grown back to grass (a yard, a path to the road): Sites.regrowPads
    await step('pads', () => regrowPads(map, map.meta.landmarks ?? []))
    // the CAMPS and the NEW PLACES join the landmarks (built, found, on the map like them); the notes left at them
    // (the airstrips last: after the new places were planned round what was there — none of them moves)
    const places = (map.meta.landmarks = [...(map.meta.landmarks ?? []), ...placed.camps, ...plan.sites, ...(id === 'valley' ? airstripPlaces(map) : [])]
      .filter((l) => !map.meta.sea || seaDist(l.x, l.z) < -6))   // (none in THE SEA — 2026-12-18: what was planned before it was cut)
    for (const l of places) if (!l.note && NOTES[l.name]) l.note = NOTES[l.name]
    const landmarks = await step('landmarks', async () => { const l = new Landmarks(map, atmos, shadow, tier, env.farGrid, rocks.footprint); await l.ready; return l })
    // (and the meadows' small RUINS — Places.ts / Props.ts: a chimney among low walls, local x 0.4 … 6, z ±2.5 — paved
    //  the same; before Props keeps its footprint's base)
    for (const p of placed.props) if (p.kind === 'ruin') {
      const s = p.s ?? 1, cs = Math.cos(p.rot), sn = Math.sin(p.rot), cx = 3.2 * s
      const r = pavePatch(map, rocks.footprint.image.data as Uint8Array, p.x + cx * cs, p.z - cx * sn, p.rot, 3.4 * s, 3.0 * s, p.x, p.z)
      if (r > 0) landmarks.paved.push(p.x, p.z, p.rot, r + 2.5)
    }
    rocks.footprint.needsUpdate = map.trailTex.needsUpdate = true
    terrain.setPaved(landmarks.paved) // (the places' flagstones laid square to each)
    const props = await step('props', () => new Props(placed.props, [...places, ...wplan.fires], placed.swarms, atmos, shadow, tier, env.farGrid, rocks.footprint, map.inner))
    landmarks.horizon = bridges.horizon = falls.horizon = props.horizon = horizon
    // the outland's wonders (the World Tree, the stone arch): drawn, and run into, as the landmarks are
    const wonders = await step('wonders', () => new Wonders(map, atmos, shadow, tier, env.farGrid))
    wonders.horizon = horizon
    landmarks.colliders.push(...wonders.colliders)
    landmarks.seats.push(...wonders.seats)   // (the lookouts' benches — Benches.ts)
    // … and the WARDENS' CAMPS' log seats (their ruins' camps and the start's outpost — the camps' own kit, built by no
    // place: 2026-12-14, the user: "make sure all camps and view points has it")
    for (const c of wplan.fires) if (c.kind === 'camp') landmarks.seats.push(...campSeatsAt(c))
    // THE LAKE'S ISLAND (isle.ts): its hut, wrecks and daily crate — run into as the landmarks are
    const isle = isleOf(id) && gameParams().get('isle') !== '0' ? await step('isle', () => new Isle(map, atmos, shadow, tier, env.farGrid, rocks.footprint)) : null
    if (isle) { isle.horizon = horizon; landmarks.colliders.push(...isle.colliders) }
    // (BUILT AFTER PLAY — 2026-12-20, the user: "only load needed things … then using workers render things in the
    //  background": the marsh's trees (1.2 s of a load) and the roadside fences (0.8 s) made a slice a frame once the game
    //  is shown — World.late, main.ts runs it; ?late=0: made here, as before)
    const lateOk = gameParams().get('late') !== '0'
    const after: { label: string; run: Generator<void, void, void>; done?: () => void }[] = []
    const marshOn = id === 'valley' && gameParams().get('marshtrees') !== '0'
    const marshTrees = marshOn && !lateOk ? await (async () => { const m = new MarshTrees(tier); await sliced('marsh trees', m.build(map, atmos, shadow, tier, env.farGrid)); return m })() : null
    // (their trunks STREAMED round the car with the props' boxes — Physics.follow — not 2 365 fixed colliders in the
    //  physics world: those cost every step, measured +1.7–2.6 ms a frame on a phone's CPU, 2026-12-17)
    if (marshTrees) { marshTrees.horizon = horizon; props.colliders.push(...marshTrees.colliders.map((k) => ({ x: k.c.x, y: k.c.y, z: k.c.z, rot: 0, hx: k.h.x, hy: k.h.y, hz: k.h.z }))) }
    wonders.addLakes(water.poolMaterial())
    // (the Wardens' named sites join the landmarks — found, on the map and the signposts, the GPS round them — after
    //  Landmarks is built: their stones are Wardens' own; their colliders stream with the props')
    if (gameParams().get('wsites') !== '0') places.push(...wplan.sites)
    props.colliders.push(...wplan.cols)
    const wardens = await step('wardens', () => new Wardens(wplan, atmos, shadow, tier, env.farGrid))
    wardens.horizon = horizon
    // (THE PETROL STATIONS' aprons — Locations.fuelStation: out in the outland no paving keeps the blades off; their floors do)
    for (const l of map.meta.landmarks ?? []) if (l.kind === 'fuel') { const A = FUEL_STN.apron, cr = Math.cos(l.rot), sr = Math.sin(l.rot); wplan.floors.push([l.x + A.x * cr + A.z * sr, l.z - A.x * sr + A.z * cr, A.hw, A.hd, l.rot]) }
    if (wplan.floors.length) { const f = grass.setFloors(wplan.floors, map.play); terrain.setFloors(f.tex, f.grid) }   // (no blades up through a platform, a plinth, a court; the paths and courts painted earth)
    wardens.light(landmarks.found)   // (the beacons reached before burn)
    wardens.restoreVaults()          // (the vaults opened before stand open)
    // THE GROUND'S CLUTTER (the look): clear of the places (their reach), the ruins, the cleared spots; ?clutter=0: none
    const placeKeep = places.map((l) => [l.x, l.z, (l.r ?? 18) + 6] as [number, number, number])
    const clutter = !LOOK || gameParams().get('clutter') === '0' ? null : await step('clutter', () => new Clutter(map, atmos, shadow, tier, env.farGrid, { data: trees.data, count: trees.count, stride: TREE_STRIDE },
      (x, z) => open(x, z) && placeKeep.every(([kx, kz, r]) => (x - kx) ** 2 + (z - kz) ** 2 > r * r)))
    // (the roadside fences a stretch at a time — Clutter.buildFences)
    if (clutter && gameParams().get('fences') !== '0') { if (lateOk) after.push({ label: 'fences', run: clutter.buildFences(true) }); else await sliced('fences', clutter.buildFences()) }
    const flowers = gameParams().get('flowers') === '0' ? null : await step('flowers', () => new Flowers(map, atmos, shadow, tier, env.farGrid, grass,
      (x, z) => open(x, z) && placeKeep.every(([kx, kz, r]) => (x - kx) ** 2 + (z - kz) ** 2 > r * r)))
    const birds = env.birds ? await step('birds', () => new Birds(atmos, terrain)) : null
    const w = new World(id, map, terrain, rocks, grass, water, falls, trees, bushes, horizon, bridges, glow, landmarks, props, birds, places)
    // NEAREST FIRST (2026-12-06 — the user: "the vegetation placement should be … wherever the user is … and wherever he
    // is in his screen it starts from there"): the outland in TILES of 528 m, the one the player stands in — then those
    // in view, then the rest — first; each tile's trees, bushes, the clutter's woods, the grass's canopy, the trunks and
    // the GPS's way round them joined as it's done (was: all of it, row by row from one corner, joined at the end —
    // 25 s on a PC, minutes on a phone, of land placed out of sight while the player's own stood bare). Each cell keeps
    // its own seed: a tile is the same whatever order it's placed in, and co-op names its trees by tile (Trees.wireOf).
    if (late) {
      const TS = 528, P = map.play, NT = Math.ceil((2 * P) / TS), hb = map.half - 50
      const tiles: { id: number; rect: [number, number, number, number]; cx: number; cz: number }[] = []
      for (let j = 0; j < NT; j++) for (let i = 0; i < NT; i++) {
        const x0 = -P + i * TS, z0 = -P + j * TS, x1 = x0 + TS, z1 = z0 + TS
        if (x0 >= -hb && x1 <= hb && z0 >= -hb && z1 <= hb) continue   // (wholly the box's)
        // (the edge tiles open out: a road's stretch past ±play still has one)
        tiles.push({ id: j * NT + i, rect: [i === 0 ? -1e9 : x0, j === 0 ? -1e9 : z0, i === NT - 1 ? 1e9 : x1, j === NT - 1 ? 1e9 : z1], cx: x0 + TS / 2, cz: z0 + TS / 2 })
      }
      // (what's on the places' ground taken off, as the valley's were — 250 a step, the places' and the Wardens' look-ups
      //  are ~20 µs a tree on a phone's CPU; and a TREE kept off the outland's small things — Places.ts chose them before
      //  these trees were there: a log, a stump, a pile, stones, a cairn each clear of a trunk by what it would have kept)
      const PC: Partial<Record<string, number>> = { log: 2.1, stump: 1.4, logs: 1.7, stones: 0.95, cairn: 1.5 }
      const pg = new Map<number, number[]>()
      for (const p of placed.props) {
        const r = PC[p.kind]
        if (r === undefined || (Math.abs(p.x) < map.half && Math.abs(p.z) < map.half)) continue
        const h = Math.floor(p.x / 16) * 4096 + Math.floor(p.z / 16), l = pg.get(h)
        if (l) l.push(p.x, p.z, r); else pg.set(h, [p.x, p.z, r])
      }
      const clearOfProps = (x: number, z: number) => {
        const ci = Math.floor(x / 16), cj = Math.floor(z / 16)
        for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
          const l = pg.get(i * 4096 + j)
          if (l) for (let k = 0; k < l.length; k += 3) if ((x - l[k]) ** 2 + (z - l[k + 1]) ** 2 < l[k + 2] * l[k + 2]) return false
        }
        return true
      }
      function* keep(a: number[], stride: number, o: number[], props: boolean): Generator<void, void, void> {
        for (let i = 0; i < a.length; i += stride) {
          if (open(a[i], a[i + 2]) && (!props || clearOfProps(a[i], a[i + 2]))) for (let k = 0; k < stride; k++) o.push(a[i + k])
          if ((i / stride) % 250 === 249) yield
        }
      }
      let tJob = 0, busy = 0, frames = 0, placedTiles = 0, sinceCanopy = 0
      w.outlandJob = async (budget, frame, o) => {
        if (!tJob) tJob = performance.now()
        // (a slice of `budget` ms A FRAME, then the frame; each phase's longest single step kept — w.ojob: what can't be
        //  cut. The slice is the frame's, shared by the phases — 2026-12-06: it was each phase's own, and once the
        //  placing got quick a tile's eight phases ran in one frame at up to `budget` each — 12 ms a frame for 3)
        let fst = performance.now()
        const run = async <R>(k: string, gen: Generator<void, R, void>): Promise<R> => {
          let worst = 0
          for (;;) {
            if (performance.now() - fst > budget) { frames++; await frame(); fst = performance.now() }
            const t = performance.now(), r = gen.next(), dt = performance.now() - t
            worst = Math.max(worst, dt); busy += dt
            if (r.done) { w.ojob[k] = Math.max(w.ojob[k] ?? 0, Math.round(worst * 10) / 10); return r.value }
          }
        }
        while (tiles.length) {
          // the next: the nearest to the player, a tile in view as if it stood at 0.55 of its distance — chosen again
          // each tile (the player moves, the camera turns)
          const f = o.focus()
          let best = 0, bestK = Infinity
          for (let k = 0; k < tiles.length; k++) {
            const t = tiles[k], dx = Math.max(Math.abs(t.cx - f.x) - TS / 2, 0), dz = Math.max(Math.abs(t.cz - f.z) - TS / 2, 0)
            let d = Math.hypot(dx, dz)
            const vx = t.cx - f.x, vz = t.cz - f.z, vl = Math.hypot(vx, vz) || 1
            if ((vx * f.dx + vz * f.dz) / vl > 0.5) d *= 0.55
            if (d < bestK) { bestK = d; best = k }
          }
          if (o.within !== undefined && bestK > o.within) return
          const t = tiles.splice(best, 1)[0]
          const tOut: number[] = [], bOut: number[] = [], tKeep: number[] = [], bKeep: number[] = []
          const parkFrom = parklandOf(map).length
          await run('placeTrees', placeTrees(map, rocks, tOut, 'out', t.rect))
          await run('placeBushes', placeBushes(map, rocks, bOut, 'out', t.rect, parkFrom))
          await run('keepTrees', keep(tOut, TREE_STRIDE, tKeep, true))
          await run('keepBushes', keep(bOut, 7, bKeep, false))
          const first = await run('trees', trees.append(new Float32Array(tKeep), 8000, t.id))
          if (w.outlandFirst < 0) w.outlandFirst = first
          await run('bushes', bushes.append(new Float32Array(bKeep)))
          if (clutter && trees.count > first) await run('clutter', clutter.addTrees(trees.data, first, trees.count, TREE_STRIDE))
          // (… and the grass shortened under them — Grass.setCanopyOut: stamped each tile, sent up while the first few
          //  tiles come and then every 12th — the atlas is 2.4 MB — and at the end)
          placedTiles++
          const up = placedTiles <= 9 || ++sinceCanopy >= 12 || !tiles.length
          if (up) sinceCanopy = 0
          if (trees.count > first || up) await run('canopy', grass.setCanopyOut(trees.data, TREE_STRIDE, first, trees.count, CROWN, map.play, map.half, up))
          o.onTile?.(first, trees.count)
        }
        w.outlandJob = null
        w.ojob.perFrame = Math.round((busy / Math.max(1, frames)) * 100) / 100
        w.ojob.frames = frames
        w.ojob.tiles = placedTiles
        w.timings.outland = performance.now() - tJob
        w.timings.outlandTrees = w.outlandFirst >= 0 ? trees.count - w.outlandFirst : 0
      }
    }
    w.farGrid.copy(farGrid)
    w.deadEnds = deadEnds
    Object.assign(w.timings, timings)
    w.wonders = wonders
    w.group.add(wonders.group)
    w.wardens = wardens
    w.clutter = clutter
    w.flowers = flowers
    if (flowers) w.group.add(flowers.group)
    const mist = !LOOK || gameParams().get('mist') === '0' ? null : new Mist(map, atmos, tier)
    w.mist = mist
    if (mist) w.group.add(mist.mesh)
    if (clutter) w.group.add(clutter.group)
    if (gameParams().get('wdraw') !== '0') w.group.add(wardens.group)
    w.group.add(props.group, landmarks.group, terrain.mesh, grass.group, rocks.group, trees.group, bushes.group, water.group, falls.group, bridges.group)
    if (airstrips) { w.airstrips = airstrips; w.group.add(airstrips.group) }
    if (isle) { w.isle = isle; w.group.add(isle.group) }
    if (marshTrees) { w.marshTrees = marshTrees; w.group.add(marshTrees.group) }
    if (marshOn && lateOk) {
      const m = new MarshTrees(tier)
      after.unshift({ label: 'marsh trees', run: m.build(map, atmos, shadow, tier, env.farGrid), done: () => {
        m.horizon = horizon
        props.colliders.push(...m.colliders.map((k) => ({ x: k.c.x, y: k.c.y, z: k.c.z, rot: 0, hx: k.h.x, hy: k.h.y, hz: k.h.z })))
        w.marshTrees = m
        w.group.add(m.group)
      } })
    }
    w.late = after
    // (THE KESTREL: main.ts makes it now — Plane.ts, flown; ParkedPlane.ts, only to look at, is gone)
    if (glow) w.group.add(glow.group)
    if (birds) w.group.add(birds.mesh)
    // (THE BUILDERS' OVERLAP PASSES done in their workers — Bridges.ts cpWorker: every place, wonder and bridge in its
    //  group before the world is warmed and shown)
    // (… waited for by main.ts before its warm-up — 2026-12-20: the car and the hero load meanwhile; a later world's build
    //  — compileAsync — waits here)
    // (staged: main.ts waits for the passes near the start itself — Bridges.coplanarNear)
    if (!env.stage) { const t = performance.now(); await coplanarSettled(); performance.measure('world coplanar wait', { start: t }) }
    // WARM: its textures on the GPU (one a frame — ~35 MB went up in the first frame after a swap) and its shaders
    // compiled (in parallel where the browser can) before it's ever drawn
    const textures = new Set<GFX.Texture>()
    w.group.traverse((o) => {
      const m = (o as GFX.Mesh).material as GFX.ShaderMaterial | undefined
      if (m?.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k]?.value; if (v instanceof GFX.Texture) textures.add(v) }
    })
    const tu = performance.now()
    for (const t of textures) await step('upload', () => env.renderer.initTexture(t))
    w.timings.upload = performance.now() - tu
    w.timings.uploads = textures.size
    const tc = performance.now()
    await env.renderer.compileAsync(w.group, env.camera, env.scene)
    performance.measure('world compile', { start: tc })
    w.timings.compile = performance.now() - tc
    w.timings.total = performance.now() - t0
    return w
  }

  /** THE OUTLAND'S WOODS AND BUSHES (World.build: placed after the game has begun, a tile at a time nearest the player
   *  first — main.ts runs it, `budget` ms a slice, `frame` between; `o.within`: stop when the nearest tile left is
   *  further — it's run again for the rest): null when there's no outland or once all of it is placed. */
  outlandJob: ((budget: number, frame: () => Promise<void>, o: OutlandOpts) => Promise<void>) | null = null
  /** (the outland job: each phase's longest single step, ms — for the harness) */
  readonly ojob: Record<string, number> = {}
  /** (roadjoin.ts) every road end that stopped for nothing, and whether a join reached it */
  deadEnds: DeadEnd[] = []
  /** the first of the outland's trees (numbered after the valley's — World.outlandJob); −1 till they're placed */
  outlandFirst = -1

  /** This world's far grid values (the shared Vector4 takes them when it's entered). */
  private readonly farGrid = new GFX.Vector4()

  /** What's drawn this frame: each system's own culling and lists (the camera has moved). */
  /** IN A GARAGE (2026-12-03 — docs/GARAGE.md, the user: "unload the cost-consuming things — we only need to focus on
   *  the garage"): the camera shut in a shop's walls with its door down, nothing outside can be seen — the grass, the
   *  trees, the bushes, the rocks, the water, the props, the far glow and the birds not drawn and not updated, only
   *  the ground under the floor and the places (the shop is one) kept. Each one's own visibility given back after. */
  private focusWas: [GFX.Object3D, boolean][] | null = null
  get focused(): boolean { return !!this.focusWas }
  focus(on: boolean): void {
    if (on === !!this.focusWas) return
    if (on) {
      const objs = [this.grass.group, this.rocks.group, this.trees.group, this.bushes.group, this.props.group, this.water.group, this.falls.group, this.bridges.group, this.glow?.group, this.birds?.mesh, this.wardens?.group, this.clutter?.group, this.flowers?.group, this.mist?.mesh, this.wonders?.group, this.airstrips?.group, this.isle?.group, this.marshTrees?.group].filter((o): o is GFX.Object3D => !!o)
      this.focusWas = objs.map((o) => [o, o.visible])
      for (const o of objs) o.visible = false
      // (the horizon isn't kept up in here: forgotten, nothing hidden by it — built whole on the first frame out)
      this.horizon.reset()
    } else {
      for (const [o, v] of this.focusWas!) o.visible = v
      this.focusWas = null
    }
  }

  update(camera: GFX.PerspectiveCamera, dt: number, t: number, lamps: number, fire: GFX.Vector4, carX: number, carZ: number): void {
    // (in a garage: only the ground and the places — focus)
    if (this.focusWas) {
      this.landmarks.update(dt, carX, carZ)
      this.terrain.update(camera)
      this.landmarks.cull(camera.position)
      return
    }
    this.props.fireLight(camera.position, t, lamps, fire)
    this.birds?.update()
    this.glow?.update(camera, dt)
    this.landmarks.update(dt, carX, carZ)
    this.horizon.update(camera.position)
    this.terrain.update(camera)
    this.water.updateWet(camera.position)
    this.grass.update(camera)
    this.rocks.update(camera)
    this.trees.update(camera)
    this.bushes.update(camera)
    this.props.update(camera)
    this.wardens?.update(camera, dt)
    this.clutter?.update(camera)
    this.flowers?.update(camera)
    this.mist?.update(camera)
    this.landmarks.cull(camera.position)
    this.wonders?.cull(camera.position)
    this.bridges.cull()
    this.falls.cull()
    this.airstrips?.cull()
    this.isle?.cull(camera.position)
    this.marshTrees?.cull(camera.position)
  }
}

/**
 * The CURRENT world's map for what lasts across worlds (the car, the cameras, the dust, the tracks, the winch, the
 * sound): every read goes to the map `get()` returns now — its methods bound once per map.
 */
export function liveMap(get: () => MapData): MapData {
  let cur: MapData | null = null
  const bound = new Map<PropertyKey, unknown>()
  return new Proxy({} as MapData, {
    get(_, k) {
      const m = get()
      if (m !== cur) { cur = m; bound.clear() }
      const v = (m as unknown as Record<PropertyKey, unknown>)[k]
      if (typeof v !== 'function') return v
      let f = bound.get(k)
      if (!f) bound.set(k, (f = v.bind(m)))
      return f
    },
  })
}
