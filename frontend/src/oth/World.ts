import { asset } from '../paths'
import * as GFX from './gfx'
import { type Atmosphere, LOOK } from './Atmosphere'
import { Birds } from './Birds'
import { Bridges } from './Bridges'
import { Bushes, placeBushes } from './Bushes'
import { Falls } from './Falls'
import { CaveWorld, loadCaveMeta } from './CaveWorld'
import { Glow } from './Glow'
import { Grass } from './Grass'
import { CROWN } from './treeGeometry'
import { Horizon } from './Horizon'
import { Landmarks, pavePatch } from './Landmarks'
import { Wonders } from './Wonders'
import { planWardens, Wardens } from './Wardens'
import { type Landmark, MapData } from './MapData'
import { gameParams } from '../settings'
import { placeThings } from './Places'
import type { DeadEnd } from './roadjoin'
import { dressHills, NOTES, planSites, regrowPads } from './Sites'
import { Props } from './Props'
import type { Tier } from './quality'
import { Rocks } from './Rocks'
import { Terrain } from './Terrain'
import type { TerrainShadow } from './TerrainShadow'
import { placeTrees, Trees, TREE_STRIDE } from './Trees'
import { Water } from './Water'
import { freshTowers, seatTowers } from './Regions'
import { SHOPS } from './Shops'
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
}

/** About how many steps a world's build reports (World.build's progress: distinct step labels). */
const BUILD_STEPS = 29

export class World {
  readonly group = new GFX.Group()
  /** How long each step took to build (ms) — the dev stats, the crossing's budget. */
  readonly timings: Record<string, number> = {}
  /** The cave's floor's grass (CaveWorld.grassFloor): its own field, drawn with the cave's inside. */
  caveGrass: Grass | null = null
  /** The outland's wonders (Wonders.ts: the World Tree, the stone arch). */
  wonders: Wonders | null = null
  /** The ground's small things round the camera (Clutter.ts — the look, 2026-11-13). */
  clutter: Clutter | null = null
  /** The ground mist in the hollows (Mist.ts — the look). */
  mist: Mist | null = null
  /** The Wardens' country (Wardens.ts: the outland's ruins, giants, writings). */
  wardens: Wardens | null = null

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
    /** The valley's cave world (Blender's — CaveWorld.ts; its physics a triangle mesh: main.ts). */
    /** (made after the game has begun — loadCave) */
    public cave: CaveWorld | null = null,
  ) {}

  /** Build world `id` (its files fetched first); `pace` runs between the steps. */
  static async build(id: WorldId, env: WorldEnv, pace: () => Promise<void> = async () => {}, onProgress?: (f: number) => void, loaded?: MapData): Promise<World> {
    const timings: Record<string, number> = {}
    const t0 = performance.now()
    // (the progress: the map's files and preparing, then each step as it ends — one bar that only goes forward; a map
    //  loaded already, the steps are the whole of it. BUILD_STEPS: the steps a world takes, about)
    const mapShare = loaded ? 0 : 0.5, done = new Set<string>()
    const map = loaded ?? (await MapData.load(WORLDS[id].path, env.tier.terrainLeaf, (f) => onProgress?.(f * mapShare)))
    timings.load = performance.now() - t0
    const stepDone = (label: string) => { done.add(label); onProgress?.(mapShare + (1 - mapShare) * Math.min(0.98, done.size / BUILD_STEPS)) }
    const step = async <T>(label: string, f: () => T): Promise<Awaited<T>> => {
      const t = performance.now()
      const r = await f()   // (timed to its end: an async step — a model fetched — was timed only to its first await)
      timings[label] = performance.now() - t
      timings['@' + label] = performance.now() - t0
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
    // THE SMALL THINGS (Places.ts picks where, seeded) — from the trees' places alone (the same as ever),
    // then THE NEW PLACES (Sites.ts — 2026-11-06) clear of all of it; the trees, bushes and stones on the new
    // places' ground taken out before the trees and bushes are built
    let treeAll = new Float32Array(treeData)
    const placed = await step('places', () => placeThings(map, rocks, { data: treeAll, count: treeAll.length / TREE_STRIDE } as unknown as Trees))
    // THE REGIONS' FRESH TOWERS and THE REPAIR SHOPS (2026-11-28 — docs/PLAN_explore.md): landmarks like the others,
    // added before the new places are planned round them
    if (id === 'valley') map.meta.landmarks = [...(map.meta.landmarks ?? []), ...freshTowers(map), ...SHOPS.map((s) => ({ id: s.id, kind: 'shop' as const, name: s.name, x: s.x, z: s.z, y: map.height(s.x, s.z), rot: s.rot, r: 9 }))]
    // (?sites=0: without the new places — the cost A/B)
    // (the cave world's shape: its hill's top, its apron — fetched before the places are chosen: it takes the most room)
    const caveMeta = gameParams().get('cave') === '0' ? null : await loadCaveMeta(WORLDS[id].path)
    const plan = gameParams().get('sites') === '0' ? { sites: [], keep: [] } : await step('sites', () => planSites(map, rocks, placed.props, [...(map.meta.landmarks ?? []), ...placed.camps], 1000, caveMeta))
    // (the trees, bushes and stones kept off the fresh towers and the shops: their ground)
    // (and every tower: an old one given a new seat — Regions.ts — stands where the map planted trees)
    if (id === 'valley') for (const l of map.meta.landmarks ?? []) if ((l.id >= 400 && l.id < 420) || l.kind === 'tower') (plan.keep as [number, number, number][]).push([l.x, l.z, l.kind === 'shop' ? 14 : 8])
    // (… and the LOOKOUTS at the roads' ends no join reached — roadjoin.ts, outland places the valley's own placement
    //  doesn't know: the cairn's ground, the deck's run out over the brink)
    for (const q of map.meta.outland?.places ?? []) if (q.id >= 500 && q.kind === 'view') (plan.keep as [number, number, number][]).push([q.x, q.z, 12], ...(q.deck ? [[q.x + Math.cos(q.rot ?? 0) * 14, q.z + Math.sin(q.rot ?? 0) * 14, 14] as [number, number, number]] : []))
    // THE WARDENS' COUNTRY (Wardens.ts): its ruins planned now, so the trees, bushes and stones keep off them
    const wplan = await step('wardens plan', () => planWardens(map, rocks))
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
    const open = (x: number, z: number) => placeOpen(x, z) && wardenOpen(x, z) && map.pathEdge(x, z) > 1.2
    const keepEvery = (a: ArrayLike<number>, stride: number) => { const o: number[] = []; for (let i = 0; i < a.length; i += stride) if (open(a[i], a[i + 2])) for (let k = 0; k < stride; k++) o.push(a[i + k]); return new Float32Array(o) }
    rocks.removeWithin(plan.keep)
    rocks.removeWithin(wplan.keep)
    // (the alleys came after the stones: a stone in one taken out)
    { const ps = map.meta.paths; if (ps) rocks.removeWithin(ps.lines.flatMap((L, i) => (ps.kind[i] === 'alley' ? L.map(([x, z]) => [x, z, 2.6] as [number, number, number]) : []))) }
    // (the cave's hill: the land round it raised into its long flanks — before anything is placed on it)
    { const cs = plan.sites.find((l) => l.kind === 'cave'); if (cs && caveMeta && gameParams().get('caveflanks') === '1') CaveWorld.spreadFoot(map, cs, caveMeta) } // (off: it made walls and creases — 2026-11-08)
    // (and the small things on it: pebbles, logs, stumps — never a sign, a camp's)
    placed.props = placed.props.filter((p) => !['stones', 'log', 'stump', 'logs'].includes(p.kind) || open(p.x, p.z))
    // (… and the outland's cairns — Places.ts, the outland as the valley: one in a ruin's ground taken off)
    placed.props = placed.props.filter((p) => p.kind !== 'cairn' || (Math.abs(p.x) < map.half && Math.abs(p.z) < map.half) || open(p.x, p.z))
    // (the look, 2026-11-13 — the user: "remove those from the game": the meadows' small RUINS, a lone stone chimney among
    //  low walls, read as a tall box standing in a field)
    if (LOOK) placed.props = placed.props.filter((p) => p.kind !== 'ruin')
    // (the tunnel's hill: the trees and bushes where it stands lifted onto it, a few more on its crest — Sites.dressHills)
    const dressed = dressHills(map, plan.sites, keepEvery(treeAll, TREE_STRIDE), TREE_STRIDE, keepEvery(bushData, 7), 7, caveMeta)
    // (the placement's own lists let go — 2026-11-18, the memory: this scope lives on (closures made below are kept), and
    //  with it every tree's eight numbers a second time, 12.9 MB)
    treeAll = new Float32Array(0); treeData.length = 0; bushData.length = 0
    const trees = await step('trees', () => new Trees(map, atmos, shadow, tier, rocks, true, dressed.trees))
    grass.setCanopy(trees.shade, CROWN, map.half) // (the grass thinner under the trees that stand — not over the forest mask's whole zone)
    await step('impostors', () => trees.bakeImpostors(env.renderer))
    const bushes = await step('bushes', () => new Bushes(map, atmos, shadow, tier, rocks, trees.leafTexture, dressed.bushes))
    // OCCLUSION CULLING: what the hills hide (trees, rocks, bushes behind them are skipped)
    const horizon = await step('horizon', () => new Horizon(map, Math.max(tier.treeReach, tier.rockReach)))
    horizon.enabled = env.occlusion
    trees.horizon = rocks.horizon = bushes.horizon = terrain.horizon = horizon
    const bridges = await step('bridges', () => new Bridges(map, atmos, shadow, tier, env.farGrid))
    // without the post pass: the bloom and the god rays painted forward (Glow.ts)
    const glow = tier.bloom ? null : await step('glow', () => new Glow(map, atmos))
    atmos.uniforms.uGlow.value = glow ? 1 : 0
    // (the verges' stones join the rocks now, clear of the trees, the things and the new places: Rocks.settleVerge)
    // (… and the Wardens' ground beyond the box: the outland's outcrops and verge stones — Rocks.ts — are verge stones)
    await step('verge', () => rocks.settleVerge(trees.data, TREE_STRIDE, placed.props, [...plan.keep, ...wplan.keep.filter(([x, z]) => Math.abs(x) > map.half || Math.abs(z) > map.half)]))
    // the old landmarks' pads grown back to grass (a yard, a path to the road): Sites.regrowPads
    await step('pads', () => regrowPads(map, map.meta.landmarks ?? []))
    // the CAMPS and the NEW PLACES join the landmarks (built, found, on the map like them); the notes left at them
    const places = (map.meta.landmarks = [...(map.meta.landmarks ?? []), ...placed.camps, ...plan.sites])
    for (const l of places) if (!l.note && NOTES[l.name]) l.note = NOTES[l.name]
    const landmarks = await step('landmarks', () => new Landmarks(map, atmos, shadow, tier, env.farGrid, rocks.footprint))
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
    wonders.addLakes(water.poolMaterial())
    // (the Wardens' named sites join the landmarks — found, on the map and the signposts, the GPS round them — after
    //  Landmarks is built: their stones are Wardens' own; their colliders stream with the props')
    if (gameParams().get('wsites') !== '0') places.push(...wplan.sites)
    props.colliders.push(...wplan.cols)
    const wardens = await step('wardens', () => new Wardens(wplan, atmos, shadow, tier, env.farGrid))
    wardens.horizon = horizon
    if (wplan.floors.length) { const f = grass.setFloors(wplan.floors, map.play); terrain.setFloors(f.tex, f.grid) }   // (no blades up through a platform, a plinth, a court; the paths and courts painted earth)
    wardens.light(landmarks.found)   // (the beacons reached before burn)
    wardens.restoreVaults()          // (the vaults opened before stand open)
    // THE GROUND'S CLUTTER (the look): clear of the places (their reach), the ruins, the cleared spots; ?clutter=0: none
    const placeKeep = places.map((l) => [l.x, l.z, (l.r ?? 18) + 6] as [number, number, number])
    const clutter = !LOOK || gameParams().get('clutter') === '0' ? null : await step('clutter', () => new Clutter(map, atmos, shadow, tier, env.farGrid, { data: trees.data, count: trees.count, stride: TREE_STRIDE },
      (x, z) => open(x, z) && placeKeep.every(([kx, kz, r]) => (x - kx) ** 2 + (z - kz) ** 2 > r * r)))
    const birds = env.birds ? await step('birds', () => new Birds(atmos, terrain)) : null
    // THE CAVE WORLD (cave.glb, Draco): laid on the land where Sites put it — MADE AFTER THE GAME HAS BEGUN
    // (2026-11-28, the loading pass: 3.7 s of the load, for a place 2 km from where a new game starts — World.loadCave,
    // main.ts; warmed hidden, then shown)
    const caveSite = places.find((l) => l.kind === 'cave')
    const w = new World(id, map, terrain, rocks, grass, water, falls, trees, bushes, horizon, bridges, glow, landmarks, props, birds, places, null)
    w.caveJob = caveSite && caveMeta ? async () => {
      const tCave = performance.now()
      const cave = await CaveWorld.load(WORLDS[id].path, map, caveSite, caveMeta, atmos, shadow, tier, env.farGrid, rocks.footprint, terrain)
      if (!cave) return
      cave.grassOn(map, grass) // (the field's grass on its hill)
      cave.addPools(water.poolMaterial()) // (its ponds: the valley's water)
      // (and the field's grass on its floor: the same blades, a field of their own — drawn only with the inside)
      const floor = gameParams().get('cavegrass') === '0' ? null : cave.grassFloor(map) // (?cavegrass=0: none — the A/B)
      const caveGrass = floor ? (() => { const g = new Grass(map, atmos, terrain, tier, floor.foot, env.renderer, true); g.setHill(floor.lift, floor.x0, floor.z0, 2, floor.n, true, floor.cpu); return g })() : null
      if (glow) glow.lift = (x, z) => cave.liftAt(x, z) // (no sun's glare through the hill)
      w.timings.cave = performance.now() - tCave
      // (SHOWN after: warmed while hidden — its pipelines made off the thread, a few a frame, in the background — then
      //  into the world. Its physics' mesh comes with it: World.cave)
      w.caveShow = async () => {
        await env.renderer.compileAsync(cave.group, env.camera, env.scene)
        if (caveGrass) await env.renderer.compileAsync(caveGrass.group, env.camera, env.scene)
        w.cave = cave
        w.caveGrass = caveGrass
        if (caveGrass) w.group.add(caveGrass.group)
        w.group.add(cave.group)
      }
      w.caveBuilt = cave
    } : null
    w.outlandJob = late ? async (budget: number, frame: () => Promise<void>) => {
      const tJob = performance.now()
      // (a slice of `budget` ms, then the frame; the same generators as the load's, their outland part alone. Each phase's
      //  longest single step kept — w.ojob: a step is what can't be cut, the frame's floor while it runs)
      let busy = 0, frames = 0
      const run = async <R>(k: string, gen: Generator<void, R, void>): Promise<R> => {
        let s = performance.now(), worst = 0
        for (;;) {
          const t = performance.now(), r = gen.next()
          worst = Math.max(worst, performance.now() - t)
          if (r.done) { w.ojob[k] = Math.round(worst * 10) / 10; busy += performance.now() - s; return r.value }
          if (performance.now() - s > budget) { busy += performance.now() - s; frames++; await frame(); s = performance.now() }
        }
      }
      // (… and what's on the places' ground taken off, as the valley's were — a slice at a time: 250 a step, the
      //  places' and the Wardens' look-ups are ~20 µs a tree on a phone's CPU)
      // (… and a TREE kept off the outland's small things — Places.ts chose them before these trees were there: a log,
      //  a stump, a pile, stones, a cairn each clear of a trunk by what it would have kept from one, as in the load —
      //  27 of them had a trunk through them)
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
      const tOut: number[] = [], bOut: number[] = [], tKeep: number[] = [], bKeep: number[] = []
      await run('placeTrees', placeTrees(map, rocks, tOut, 'out'))
      await run('placeBushes', placeBushes(map, rocks, bOut, 'out'))
      await run('keepTrees', keep(tOut, TREE_STRIDE, tKeep, true))
      await run('keepBushes', keep(bOut, 7, bKeep, false))
      tOut.length = bOut.length = 0
      // THE JOINS, each a slice at a time too (all at once they were 130 + 50 + 15 ms on a phone's CPU — the tiles, the
      // woods' counts): the trees, the bushes, the clutter's woods. The physics' grid, the GPS's obstacles: main.ts
      // (World.outlandFirst — from where the outland's trees are numbered)
      const first = await run('trees', trees.append(new Float32Array(tKeep)))
      w.outlandFirst = first
      await run('bushes', bushes.append(new Float32Array(bKeep)))
      if (clutter) await run('clutter', clutter.addTrees(trees.data, first, trees.count, TREE_STRIDE))
      w.ojob.perFrame = Math.round((busy / Math.max(1, frames)) * 100) / 100
      w.ojob.frames = frames
      w.timings.outland = performance.now() - tJob
      w.timings.outlandTrees = trees.count - first
    } : null
    w.farGrid.copy(farGrid)
    w.deadEnds = deadEnds
    Object.assign(w.timings, timings)
    w.wonders = wonders
    w.group.add(wonders.group)
    w.wardens = wardens
    w.clutter = clutter
    const mist = !LOOK || gameParams().get('mist') === '0' ? null : new Mist(map, atmos, tier)
    w.mist = mist
    if (mist) w.group.add(mist.mesh)
    if (clutter) w.group.add(clutter.group)
    if (gameParams().get('wdraw') !== '0') w.group.add(wardens.group)
    w.group.add(props.group, landmarks.group, terrain.mesh, grass.group, rocks.group, trees.group, bushes.group, water.group, falls.group, bridges.group)
    if (glow) w.group.add(glow.group)
    if (birds) w.group.add(birds.mesh)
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
    w.timings.compile = performance.now() - tc
    w.timings.total = performance.now() - t0
    return w
  }

  /** THE OUTLAND'S WOODS AND BUSHES (World.build: placed after the game has begun — main.ts runs it, `budget` ms a
   *  slice, `frame` between): null when there's no outland or once it's run. */
  outlandJob: ((budget: number, frame: () => Promise<void>) => Promise<void>) | null = null
  /** (the outland job: each phase's longest single step, ms — for the harness) */
  readonly ojob: Record<string, number> = {}
  /** (roadjoin.ts) every road end that stopped for nothing, and whether a join reached it */
  deadEnds: DeadEnd[] = []
  /** the first of the outland's trees (numbered after the valley's — World.outlandJob); −1 till they're placed */
  outlandFirst = -1

  /** (the cave world's making, kept for after the game has begun; then its showing) */
  caveJob: (() => Promise<void>) | null = null
  caveShow: (() => Promise<void>) | null = null
  /** (made, not shown yet) */
  caveBuilt: CaveWorld | null = null
  /** THE CAVE WORLD made now (main.ts: once the game's on; ?at=cave: before) — its physics' mesh comes with it. */
  async loadCave(show = true): Promise<CaveWorld | null> {
    const j = this.caveJob
    this.caveJob = null
    if (j) await j()
    if (show) await this.showCave()
    return this.caveBuilt
  }
  /** The cave world made earlier, shown now (warmed first: no stall as it comes into view). */
  async showCave(): Promise<void> {
    const s = this.caveShow
    this.caveShow = null
    if (s) await s()
  }

  /** This world's far grid values (the shared Vector4 takes them when it's entered). */
  private readonly farGrid = new GFX.Vector4()

  /** What's drawn this frame: each system's own culling and lists (the camera has moved). */
  update(camera: GFX.PerspectiveCamera, dt: number, t: number, lamps: number, fire: GFX.Vector4, carX: number, carZ: number): void {
    this.props.fireLight(camera.position, t, lamps, fire)
    this.birds?.update()
    this.glow?.update(camera, dt)
    this.landmarks.update(dt, carX, carZ)
    this.horizon.update(camera.position)
    this.terrain.update(camera)
    this.grass.update(camera)
    this.rocks.update(camera)
    this.trees.update(camera)
    this.bushes.update(camera)
    this.props.update(camera)
    this.wardens?.update(camera, dt)
    this.clutter?.update(camera)
    if (this.mist) { this.mist.update(camera); if (this.cave?.cameraInside) this.mist.mesh.visible = false }
    this.cave?.update(camera.position)
    if (this.caveGrass) { const on = !!this.cave?.insideShown; this.caveGrass.group.visible = on; if (on) this.caveGrass.update(camera) }
    if (this.glow) this.glow.group.visible = !this.cave?.cameraInside // (no sun's glare through the hill)
    this.landmarks.cull(camera.position)
    this.wonders?.cull(camera.position)
    this.bridges.cull()
    this.falls.cull()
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
