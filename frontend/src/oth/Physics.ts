import type RAPIER from '@dimforge/rapier3d-compat'
import * as GFX from './gfx'
import { group, Groups, PhysicsWorld, STATIC_MESH_FILTER } from '../physics/PhysicsWorld'
import { deckY, type MapData } from './MapData'
import type { PropCollider } from './Props'
import type { Rocks } from './Rocks'
import { TREE_STRIDE, type Trees } from './Trees'

/**
 * THE MAP'S PHYSICS for the vehicles (the game's Rapier world + its collision groups, so the game's TruckSim drives
 * on it unchanged): the ground as heightfield TILES of the box's 2 m grid (128 cells = 256 m each) streamed round
 * the car, the rocks near it as convex hulls of their drawn shapes, the bridges' decks and rails, and four walls at
 * the box's edge.
 *
 * STREAMED A LITTLE AT A TIME (2026-11-29, docs/PLAN_perf_drive.md §2 — the user: "the free camera never drops, driving
 * does"): the circle round the car was rebuilt in single frames — every 40 m a scan of EVERY rock, prop and tree of the
 * valley (5 850 + 317 + 44 225: 1.5 ms here with nothing new) and each new rock's convex hull COMPUTED from its points
 * (4.1 ms together); every 256 m three 128-cell ground tiles at once. Now: the things are in a 40 m GRID (a step
 * visits the cells round the car, not the valley); each rock SHAPE's hull is computed once and only its few vertices
 * placed per rock (an affine map keeps a hull a hull); what comes into reach is QUEUED nearest first and built ~0.3 ms
 * a call — but what's within URGENT m of the car (or a ground tile under it or next to it) at once, so a wheel never
 * meets a gap; and a thing goes only 25 % past its reach (no building and dropping on an edge). The ground: 64-cell
 * tiles (128 m), 5 × 5 round the car — the same 256 m ahead at the least, five small tiles a crossing, one a frame.
 */
const TILE = 64
const TILE_REACH = 2 // tiles each side of the car's tile (5 × 5 of 128 m = 640 m: ≥ 256 m every way, as before)
/** The outland's tiles: their side (m: the box's tile's, and on its grid) and their cells a side. */
const FAR_TILE = 256, FAR_CELLS = 64
const ROCK_REACH = 160
const POCKET_REACH = 40
const TRUNK_REACH = 70
const PROP_REACH = 70
/** a thing goes only this much past its reach (hysteresis) */
const KEEP = 1.25
/** within this of the car: built at once, whatever the budget (a wheel never meets a gap) */
const URGENT = 30
/** the queue's work a call (ms) — a phone's slower clock makes it fewer things, never a longer stall */
const BUDGET_MS = 0.3
/** the grid's cell (m) */
const CELL = 40
const cellKey = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096)
/** a thing to build: its kind, index, middle — and how near (squared) makes it urgent (a big rock: its edge, not its middle) */
type Item = { k: 0 | 1 | 2; i: number; x: number; z: number; u: number }

export class OthPhysics {
  readonly pw: PhysicsWorld
  private readonly R: typeof RAPIER
  private readonly tiles = new Map<number, RAPIER.RigidBody>()
  /** THE OUTLAND's ground (2026-11-11 — the playable land beyond the box, MapData.play): heightfield tiles of the
   *  world's grid, FAR_TILE m each, streamed round the car as the box's are. Until now there were none: out there a
   *  car had no wheel on anything — it fell through the drawn ground and was set back on it, over and over. */
  private readonly farTiles = new Map<number, RAPIER.RigidBody>()
  /** Far tiles being filled a few rows a frame (the outcrops' 2 m cells: 16 641 heights — ~12 ms on a phone at once). */
  private farPending: { k: number; x0: number; z0: number; cells: number; hf: Float32Array; row: number }[] = []
  private lastFar = Number.NaN
  /** The rocks near the car: one collider each — a STACK one per slab (its slabs' own hulls). */
  private readonly rocks = new Map<number, RAPIER.Collider[]>()
  private readonly trunks = new Map<number, RAPIER.Collider>()
  /** The valley's props (Props.ts): boxes, built when the car comes within PROP_REACH. */
  private props: PropCollider[] = []
  private readonly propCols = new Map<number, RAPIER.Collider>()
  /** The forests (set once they're placed): trunks near the car become cylinders. */
  trees: Trees | null = null
  private readonly rockBody: RAPIER.RigidBody
  /** The world's fixed pieces (the box's walls, the bridges, the landmarks): removed whole for another world. */
  private statics: RAPIER.RigidBody[] = []
  /** The playable land's four walls (one body): the plane in the air leaves them out (Plane.hit — docs/EDGE.md: it's
   *  turned back before them instead of striking an invisible cliff). */
  edgeWalls: RAPIER.RigidBody | null = null
  private lastTile = Number.NaN
  private lastRockCell = Number.NaN
  /** where the last restream was asked from */
  private rsX = Number.NaN
  private rsZ = Number.NaN
  /** the grids (made when first wanted — again when the things move or come): rocks, props, trees */
  private rockGrid: Map<number, number[]> | null = null
  private rockPad = 0
  /** (the same for the props: the longest box's half diagonal) */
  private propPad = 0
  private propGrid: Map<number, number[]> | null = null
  private treeGrid: Map<number, number[]> | null = null
  private treeGridOf: Trees | null = null
  /** (how many of its trees the grid holds: the outland's are appended after the game has begun — Trees.append) */
  private treeGridN = 0
  /** each rock SHAPE's hull, made once: its vertices (the shape's own space) and its faces */
  private readonly hulls = new Map<number, { v: Float32Array; idx: Uint32Array | null } | null>()
  /** what's to be built, nearest first (rocks 0, props 1, trunks 2) — and the ground tiles still to come */
  private queue: Item[] = []
  private readonly queued = new Set<number>()
  private tileQueue: number[] = []
  /** (the harness) what the streaming did: things built, the time it took, the longest single call */
  readonly stream = { built: 0, tiles: 0, ms: 0, worst: 0, calls: 0 }
  private readonly m = new GFX.Matrix4()
  private readonly v = new GFX.Vector3()

  private constructor(R: typeof RAPIER, private map: MapData, private rockSet: Rocks) {
    this.R = R
    this.pw = new PhysicsWorld(R)
    this.rockBody = this.pw.world.createRigidBody(R.RigidBodyDesc.fixed())
    this.buildStatic()
  }

  /** ANOTHER WORLD (World.ts — the crossing): every collider of this one goes (the ground's tiles, the rocks, trunks,
   *  props, walls, bridges, landmarks), the new world's are built (the ground round the car at the next follow). The
   *  car's own body stays — it drives on. */
  setWorld(map: MapData, rocks: Rocks, trees: Trees | null): void {
    const W = this.pw.world
    for (const b of this.tiles.values()) W.removeRigidBody(b)
    for (const b of this.farTiles.values()) W.removeRigidBody(b)
    this.farTiles.clear(); this.lastFar = Number.NaN; this.farPending = []
    for (const c of [...[...this.rocks.values()].flat(), ...this.trunks.values(), ...this.propCols.values()]) W.removeCollider(c, false)
    for (const b of this.statics) W.removeRigidBody(b)
    this.tiles.clear(); this.rocks.clear(); this.trunks.clear(); this.propCols.clear()
    this.rockGrid = this.propGrid = this.treeGrid = null; this.treeGridOf = null
    this.queue = []; this.queued.clear(); this.tileQueue = []; this.hulls.clear()
    this.statics = []
    this.props = []
    this.map = map
    this.rockSet = rocks
    this.trees = trees
    this.lastTile = this.lastRockCell = Number.NaN
    this.buildStatic()
  }

  private buildStatic(): void {
    const R = this.R, map = this.map
    // the PLAYABLE LAND's edge (MapData.play — the valley: 12 km, the world less a 2 km rim): tall walls 40 m inside it
    const h = map.play - 40, walls = this.pw.world.createRigidBody(R.RigidBodyDesc.fixed())
    this.statics.push(walls)
    this.edgeWalls = walls
    for (const [x, z, hx, hz] of [[h, 0, 2, h], [-h, 0, 2, h], [0, h, h, 2], [0, -h, h, 2]] as const) {
      this.pw.world.createCollider(R.ColliderDesc.cuboid(hx, 1200, hz).setTranslation(x, 900, z).setCollisionGroups(group(Groups.Static, 0xffff)), walls)
    }
    // the BRIDGES (Bridges.ts draws them): a deck box whose top is the planks, sloping y0 → y1 with its road (the
    // bake carves the road onto both ends: no lip) and a RAIL on the posts (a guard wall).
    // The DECK is GROUND (Groups.StaticMesh, as the game's own bridges): the drivetrain's wheel rays see the ground
    // alone (VehicleSim GROUND_GROUPS) — as a plain Static prop the tyres went through it to the river and the car
    // slid across on its belly. Every piece meets the car's convex HULLS, never its exact body mesh
    // (STATIC_MESH_FILTER, as the game's bridges): a curb or the deck's edge that slipped into that hollow shell was
    // pushed on from both sides and flipped the car
    const Q = new GFX.Quaternion(), E = new GFX.Euler(), V = new GFX.Vector3()
    // (a ROPE bridge — the desert's gorge — sags: its deck and rails as a chain of straight pieces along the curve)
    const pieces = (map.meta.bridges ?? []).flatMap((br) => {
      const n = br.sag ? Math.max(2, Math.ceil(Math.hypot(br.x1 - br.x0, br.z1 - br.z0) / 12)) : 1
      return Array.from({ length: n }, (_, i) => {
        const t0 = i / n, t1 = (i + 1) / n
        return { ...br, x0: br.x0 + (br.x1 - br.x0) * t0, z0: br.z0 + (br.z1 - br.z0) * t0, x1: br.x0 + (br.x1 - br.x0) * t1, z1: br.z0 + (br.z1 - br.z0) * t1, y0: deckY(br, t0), y1: deckY(br, t1) }
      })
    })
    for (const br of pieces) {
      const dx = br.x1 - br.x0, dz = br.z1 - br.z0, dy = br.y1 - br.y0, Lh = Math.hypot(dx, dz), L = Math.hypot(Lh, dy)
      const yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, Lh)
      Q.setFromEuler(E.set(-pitch, yaw, 0, 'YXZ'))
      const rot = { x: Q.x, y: Q.y, z: Q.z, w: Q.w }
      // (local axes: +x across, +y the deck's up, +z along)
      const ax = new GFX.Vector3(1, 0, 0).applyQuaternion(Q), ay = new GFX.Vector3(0, 1, 0).applyQuaternion(Q)
      const mid = new GFX.Vector3((br.x0 + br.x1) / 2, (br.y0 + br.y1) / 2, (br.z0 + br.z1) / 2)
      const at = (ox: number, oy: number) => V.copy(mid).addScaledVector(ax, ox).addScaledVector(ay, oy)
      const box = (ox: number, oy: number, hx: number, hy: number, hz: number, friction: number, groups: number = Groups.Static) => {
        const c = at(ox, oy)
        this.pw.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(c.x, c.y, c.z).setRotation(rot)
          .setCollisionGroups(group(groups, STATIC_MESH_FILTER)).setFriction(friction), walls)
      }
      box(0, -0.2, br.w / 2 + 0.1, 0.2, L / 2 + 0.3, 0.95, Groups.Static | Groups.StaticMesh)
      for (const sd of [-1, 1]) {
        // (the rail as a GUARD WALL 1.5 m tall — the drawn rail is 0.9: a car that came at it sideways tripped on
        //  the curb and rolled over the rail into the river; slick, it slides along. NO CURB collider (2026-10-27): a
        //  car that drifted to the edge rode up the 22 cm curb log on one side while its flank leant on the wall, and
        //  rolled onto its side along the deck — the wall alone keeps it on; the drawn curb stays)
        box(sd * (br.w / 2 + 0.18), 0.75, 0.12, 0.75, L / 2, 0.2)
      }
    }
  }

  /** The LANDMARKS' colliders (Landmarks.ts): boxes; a dock's deck is GROUND (the wheel rays see it). */
  /** (since 2026-12-17 STREAMED, as the props' boxes: landmarksAsProps — the ~600 boxes of every place on the map were
   *  each a fixed collider the physics paid for every step, wherever the car was. This, the old way, is ?lmstream=0) */
  static landmarksAsProps(cols: { c: GFX.Vector3; h: GFX.Vector3; q: GFX.Quaternion; ground: boolean }[]): PropCollider[] {
    return cols.map((k) => ({ x: k.c.x, y: k.c.y, z: k.c.z, rot: 0, hx: k.h.x, hy: k.h.y, hz: k.h.z, q: [k.q.x, k.q.y, k.q.z, k.q.w] as [number, number, number, number], ground: k.ground, place: !k.ground && Math.max(k.h.x, k.h.z) >= 1 && k.h.y >= 0.8, fric: 0.8 }))
  }
  addLandmarks(cols: { c: GFX.Vector3; h: GFX.Vector3; q: GFX.Quaternion; ground: boolean }[]): void {
    const body = this.pw.world.createRigidBody(this.R.RigidBodyDesc.fixed())
    this.statics.push(body)
    for (const k of cols) {
      this.pw.world.createCollider(this.R.ColliderDesc.cuboid(k.h.x, k.h.y, k.h.z).setTranslation(k.c.x, k.c.y, k.c.z)
        .setRotation({ x: k.q.x, y: k.q.y, z: k.q.z, w: k.q.w })
        // (a wall, a post, a building's box — Static, as a prop's: it meets the car's EXACT body too; only the ground
        //  pieces — decks, floors — leave it out, as the static meshes do. Till 2026-11-28 every box left it out, and the
        //  car's hulls meet the ground alone: a car drove through every place's walls — a repair shop's back wall)
        // (and a big box — a wall, a building — a PLACE: the camera stops in front of it; a post, a leg, a rail: not)
        .setCollisionGroups(k.ground ? group(Groups.Static | Groups.StaticMesh, STATIC_MESH_FILTER) : group(Groups.Static | (Math.max(k.h.x, k.h.z) >= 1 && k.h.y >= 0.8 ? Groups.Place : 0), 0xffff)).setFriction(0.8), body)
    }
  }

  /** A SMALL FIXED BOX put down while the game runs (Crates.ts: a crate by the road) — turned `rot` about y; what it
   *  returns takes it away again. */
  solidBox(x: number, y: number, z: number, rot: number, hx: number, hy: number, hz: number): () => void {
    const W = this.pw.world
    const c = W.createCollider(this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) })
      .setCollisionGroups(group(Groups.Static, 0xffff)).setFriction(0.8), this.rockBody)
    let on = true
    return () => { if (on) { on = false; try { W.removeCollider(c, false) } catch { /* (the world was made again: gone with it) */ } } }
  }

  /** The props' boxes (Props.ts): streamed in round the car with the rocks (follow). */
  addPropColliders(list: PropCollider[]): void {
    this.props = list
    this.propGrid = null
    this.lastRockCell = Number.NaN
  }

  static async create(map: MapData, rocks: Rocks): Promise<OthPhysics> {
    return new OthPhysics(await PhysicsWorld.load(), map, rocks)
  }

  /** Keep the ground and the rocks round (x, z) built. */
  /** A felled tree's trunk gone now (Gather.ts) — not when the player next crosses a cell. */
  dropTrunk(i: number): void {
    const c = this.trunks.get(i)
    if (c) { this.pw.world.removeCollider(c, false); this.trunks.delete(i) }
  }
  /** THE GROUND EDITED (GroundEdits.ts) over (x0, z0) … (x1, z1): the heightfield tiles there rebuilt from the map's
   *  heights now (a tile of 128 cells: ~2 ms — once an edit has settled, not while it eases). */
  regroundTiles(x0: number, z0: number, x1: number, z1: number): void {
    const g = this.map.inner, size = TILE * g.step
    for (const [k, b] of [...this.tiles]) {
      const i = Math.floor(k / 1024), j = k % 1024, tx0 = g.origin + i * size, tz0 = g.origin + j * size
      if (tx0 > x1 + g.step || tx0 + size < x0 - g.step || tz0 > z1 + g.step || tz0 + size < z0 - g.step) continue
      this.pw.world.removeRigidBody(b)
      this.tiles.set(k, this.buildTile(i, j))
    }
  }
  /** Rocks moved (GroundEdits.ts — the ground under them shaped): their hulls rebuilt at the next follow. */
  dropRocks(list: number[]): void {
    for (const i of list) { const cs = this.rocks.get(i); if (cs) { for (const c of cs) this.pw.world.removeCollider(c, false); this.rocks.delete(i) } }
    this.rockGrid = null
    this.lastRockCell = Number.NaN
  }
  /** A prop's box switched on / off (PropCollider.off — a Warden vault's door): re-streamed at the next follow. */
  propsDirty(): void { this.lastRockCell = Number.NaN }
  /** Trees back (regrown): the trunks rebuilt at the next follow. */
  trunksDirty(): void { this.lastRockCell = Number.NaN }

  follow(x: number, z: number): void {
    const t0 = performance.now()
    this.stream.calls++
    const g = this.map.inner, size = TILE * g.step
    const ti = Math.floor((x - g.origin) / size), tj = Math.floor((z - g.origin) / size)
    const tkey = ti * 1024 + tj
    if (tkey !== this.lastTile) {
      this.lastTile = tkey
      const nt = Math.floor((g.n - 1) / TILE)
      const want: [number, number][] = []
      for (let j = tj - TILE_REACH; j <= tj + TILE_REACH; j++) for (let i = ti - TILE_REACH; i <= ti + TILE_REACH; i++) {
        if (i < 0 || j < 0 || i >= nt || j >= nt) continue
        const k = i * 1024 + j
        if (this.tiles.has(k)) continue
        // (the car's tile and those touching it: now — the rest queued, the nearest first)
        if (Math.max(Math.abs(i - ti), Math.abs(j - tj)) <= 1) { this.tiles.set(k, this.buildTile(i, j)); this.stream.tiles++ }
        else want.push([k, (i - ti) ** 2 + (j - tj) ** 2])
      }
      this.tileQueue = want.sort((p, q) => p[1] - q[1]).map((w) => w[0])
      // (gone only a tile past the ring: no building and dropping at an edge)
      for (const [k, b2] of this.tiles) {
        const i = Math.floor(k / 1024), j = k % 1024
        if (Math.max(Math.abs(i - ti), Math.abs(j - tj)) > TILE_REACH + 1) { this.pw.world.removeRigidBody(b2); this.tiles.delete(k) }
      }
    }
    // the outland's tiles: the 3 × 3 round the car that aren't wholly the box's (the box's edge is on their grid)
    if (this.map.play > this.map.half + 1) {
      const fh = this.map.farHalf, hb = this.map.half, fi = Math.floor((x + fh) / FAR_TILE), fj = Math.floor((z + fh) / FAR_TILE), fkey = fi * 1024 + fj
      if (fkey !== this.lastFar) {
        this.lastFar = fkey
        const want = new Set<number>(), nt = Math.floor((2 * fh) / FAR_TILE)
        for (let j = fj - 1; j <= fj + 1; j++) for (let i = fi - 1; i <= fi + 1; i++) {
          if (i < 0 || j < 0 || i >= nt || j >= nt) continue
          const x0 = -fh + i * FAR_TILE, z0 = -fh + j * FAR_TILE
          if (x0 >= -hb && x0 + FAR_TILE <= hb && z0 >= -hb && z0 + FAR_TILE <= hb) continue   // (the box's own ground)
          const k = i * 1024 + j
          want.add(k)
          if (!this.farTiles.has(k) && !this.farPending.some((q) => q.k === k)) this.farPending.push(this.farStart(k, x0, z0))
        }
        for (const [k, b2] of this.farTiles) if (!want.has(k)) { this.pw.world.removeRigidBody(b2); this.farTiles.delete(k) }
        this.farPending = this.farPending.filter((q) => want.has(q.k))
      }
      this.farWork(x, z, t0)
    }
    // the rocks, props and trunks: what's near looked up in the grid when the car is in another 40 m cell
    // (and every 10 m the car goes: a cell's change alone let a car within one cell go ~50 m with what's at the reach's
    //  edge never asked for — a trunk 70 m off missing; the grid makes asking cheap: ~0.05 ms)
    const rc = Math.floor(x / CELL) * 1024 + Math.floor(z / CELL)
    if (rc !== this.lastRockCell || (x - this.rsX) ** 2 + (z - this.rsZ) ** 2 > 100) { this.lastRockCell = rc; this.rsX = x; this.rsZ = z; this.restream(x, z) }
    // the queue: the urgent at once, the rest within the budget
    this.drain(x, z, t0)
    const ms = performance.now() - t0
    this.stream.ms += ms
    if (ms > this.stream.worst) this.stream.worst = ms
  }

  /** The grids made (the first time, or after the things moved): each thing's index under its 40 m cell. */
  private grids(): void {
    const add = (G: Map<number, number[]>, x: number, z: number, i: number) => { const k = cellKey(Math.floor(x / CELL), Math.floor(z / CELL)); let a = G.get(k); if (!a) G.set(k, (a = [])); a.push(i) }
    if (!this.rockGrid) {
      const G = new Map<number, number[]>(), all = this.rockSet.all
      let pad = 0
      for (let i = 0; i < all.length; i++) { const r = all[i]; add(G, r.x, r.z, i); pad = Math.max(pad, r.s * 0.5) }
      this.rockGrid = G; this.rockPad = pad
    }
    if (!this.propGrid) {
      const G = new Map<number, number[]>()
      let pad = 0
      for (let i = 0; i < this.props.length; i++) { add(G, this.props[i].x, this.props[i].z, i); pad = Math.max(pad, Math.hypot(this.props[i].hx, this.props[i].hz)) }
      this.propGrid = G; this.propPad = pad
    }
    if (this.trees !== this.treeGridOf) {
      this.treeGridOf = this.trees
      const G = new Map<number, number[]>(), t = this.trees
      if (t) for (let i = 0; i < t.count; i++) add(G, t.data[i * TREE_STRIDE], t.data[i * TREE_STRIDE + 2], i)
      this.treeGrid = t ? G : null
      this.treeGridN = t?.count ?? 0
    } else if (this.trees && this.treeGrid && this.trees.count > this.treeGridN) {
      // (the outland's, appended after the start: 25 000 a restream, the rest at the next follow's — all 373 000 at once
      //  were a long frame on a phone's CPU)
      const t = this.trees, n = Math.min(t.count, this.treeGridN + 25000)
      for (let i = this.treeGridN; i < n; i++) add(this.treeGrid, t.data[i * TREE_STRIDE], t.data[i * TREE_STRIDE + 2], i)
      this.treeGridN = n
      if (n < t.count) this.lastRockCell = Number.NaN
    }
  }
  /** Every index of grid G within r (+ pad) of (x, z), handed to f. */
  private around(G: Map<number, number[]>, x: number, z: number, r: number, f: (i: number) => void): void {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = G.get(cellKey(i, j)); if (a) for (let n = 0; n < a.length; n++) f(a[n]) }
  }
  /** THE TRUNKS AND BOULDERS round (x, z): each standing within r (a square), its x, z pushed — from the 40 m grids
   *  (PlaceMarks.ts settles a place's circle by them: a look over every tree of the map for each spot tried was 65 ms) */
  near(x: number, z: number, r: number, trees: number[], rocks: number[]): void {
    this.grids()
    const t = this.trees
    if (t && this.treeGrid) {
      const d = t.data
      this.around(this.treeGrid, x, z, r, (i) => { if (t.gone.has(i)) return; const tx = d[i * TREE_STRIDE], tz = d[i * TREE_STRIDE + 2]; if (Math.abs(tx - x) < r && Math.abs(tz - z) < r) trees.push(tx, tz) })
    }
    if (this.rockGrid) { const all = this.rockSet.all; this.around(this.rockGrid, x, z, r, (i) => { const k = all[i]; if (Math.abs(k.x - x) < r && Math.abs(k.z - z) < r) rocks.push(k.x, k.z) }) }
  }
  // (a GRASS POCKET'S STONE — Rocks.pockets, 2026-12-18, the user: "only load the collider when it's needed": a
  //  half-metre stone is built 40 m out, not 160 — URGENT still builds it at once within 30 m)
  private rockReach(i: number): number { const r = this.rockSet.all[i]; return (r.pocket !== undefined ? POCKET_REACH : ROCK_REACH) + r.s * 0.5 }
  /** a prop's box in plan: its half diagonal (m) */
  private propExt(i: number): number { const b = this.props[i]; return Math.hypot(b.hx, b.hz) }

  /** What's near (x, z) now: the new queued (nearest first), what's past its reach × KEEP gone. */
  private restream(x: number, z: number): void {
    this.grids()
    const add: (Item & { d: number })[] = []
    const q = (k: 0 | 1 | 2, i: number, ix: number, iz: number, d: number) => {
      const key = k * 1e7 + i
      if (this.queued.has(key)) return
      this.queued.add(key)
      // (… of its EDGE, not its middle: a boulder's half size; a prop's half diagonal — 2026-12-15: a vault's wall,
      //  its middle 30 m off and its end where the car was being set down, was not solid yet when the spot was asked)
      const u = URGENT + (k === 0 ? this.rockSet.all[i].s * 0.5 : k === 1 ? this.propExt(i) : 0)
      add.push({ k, i, x: ix, z: iz, d, u: u * u })
    }
    const all = this.rockSet.all
    this.around(this.rockGrid!, x, z, ROCK_REACH + this.rockPad, (i) => {
      if (this.rocks.has(i)) return
      if (all[i].tiny) return   // (a grass pocket's tiny stone: no collider — a wheel rolls over it, Rocks.pockets)
      const r = all[i], d = (r.x - x) ** 2 + (r.z - z) ** 2, R = this.rockReach(i)
      if (d <= R * R) q(0, i, r.x, r.z, d)
    })
    for (const [i, cs] of this.rocks) {
      const r = all[i], R = this.rockReach(i) * KEEP
      if ((r.x - x) ** 2 + (r.z - z) ** 2 > R * R) { for (const c of cs) this.pw.world.removeCollider(c, false); this.rocks.delete(i) }
    }
    this.around(this.propGrid!, x, z, PROP_REACH + this.propPad, (i) => {
      const b = this.props[i]
      if (b.off || this.propCols.has(i)) return
      const d = (b.x - x) ** 2 + (b.z - z) ** 2, R = PROP_REACH + this.propExt(i)
      if (d <= R * R) q(1, i, b.x, b.z, d)
    })
    for (const [i, c] of this.propCols) {
      const b = this.props[i], PK = b ? (PROP_REACH + this.propExt(i)) * KEEP : 0
      // (switched off — a vault's door opened: gone now, not 25 % later)
      if (!b || b.off || (b.x - x) ** 2 + (b.z - z) ** 2 > PK * PK) { this.pw.world.removeCollider(c, false); this.propCols.delete(i) }
    }
    const t = this.trees
    if (t && this.treeGrid) {
      const d0 = t.data
      this.around(this.treeGrid, x, z, TRUNK_REACH, (i) => {
        if (this.trunks.has(i) || t.gone.has(i)) return
        const o = i * TREE_STRIDE, d = (d0[o] - x) ** 2 + (d0[o + 2] - z) ** 2
        if (d <= TRUNK_REACH * TRUNK_REACH) q(2, i, d0[o], d0[o + 2], d)
      })
      const TK = TRUNK_REACH * KEEP
      for (const [i, c] of this.trunks) {
        const o = i * TREE_STRIDE
        if (t.gone.has(i) || (d0[o] - x) ** 2 + (d0[o + 2] - z) ** 2 > TK * TK) { this.pw.world.removeCollider(c, false); this.trunks.delete(i) }
      }
    }
    if (add.length) {
      // (the queue kept nearest first — from where the car is now)
      for (const it of this.queue) (it as Item & { d: number }).d = (it.x - x) ** 2 + (it.z - z) ** 2
      this.queue = [...this.queue, ...add].sort((p, q2) => (p as Item & { d: number }).d - (q2 as Item & { d: number }).d)
    }
  }

  /** The queue worked: what's within URGENT m now, all of it; then the nearest, till the budget's spent; a ground
   *  tile a call at the most. */
  private drain(x: number, z: number, t0: number): void {
    let n = 0
    while (n < this.queue.length) {
      const it = this.queue[n]
      const near = (it.x - x) ** 2 + (it.z - z) ** 2 <= it.u
      if (!near && performance.now() - t0 > BUDGET_MS) break
      n++
      this.queued.delete(it.k * 1e7 + it.i)
      this.build(it, x, z)
    }
    // (the urgent ones further down — the car came round: the queue's order is from where it was)
    if (n < this.queue.length) {
      const rest = this.queue.slice(n), keep: Item[] = []
      for (const it of rest) { if ((it.x - x) ** 2 + (it.z - z) ** 2 <= it.u) { this.queued.delete(it.k * 1e7 + it.i); this.build(it, x, z) } else keep.push(it) }
      this.queue = keep
    } else this.queue = []
    if (this.tileQueue.length && performance.now() - t0 <= BUDGET_MS) {
      const k = this.tileQueue.shift()!
      if (!this.tiles.has(k)) { this.tiles.set(k, this.buildTile(Math.floor(k / 1024), k % 1024)); this.stream.tiles++ }
    }
  }

  /** One thing built — if it's still wanted (still near, not built, not felled or switched off). */
  private build(it: Item, x: number, z: number): void {
    const d = (it.x - x) ** 2 + (it.z - z) ** 2
    if (it.k === 0) {
      const R = this.rockReach(it.i) * KEEP
      if (this.rocks.has(it.i) || d > R * R) return
      this.rocks.set(it.i, this.rockColliders(it.i))
    } else if (it.k === 1) {
      const b = this.props[it.i], PK = (PROP_REACH + (b ? this.propExt(it.i) : 0)) * KEEP
      if (!b || b.off || this.propCols.has(it.i) || d > PK * PK) return
      const h = b.rot / 2
      this.propCols.set(it.i, this.pw.world.createCollider(
        this.R.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z).setRotation(b.q ? { x: b.q[0], y: b.q[1], z: b.q[2], w: b.q[3] } : { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) })
          .setCollisionGroups(b.ground ? group(Groups.Static | Groups.StaticMesh, STATIC_MESH_FILTER) : group(Groups.Static | (b.place ? Groups.Place : 0), 0xffff)).setFriction(b.fric ?? 0.7),
        this.rockBody,
      ))
    } else {
      const t = this.trees, TK = TRUNK_REACH * KEEP
      if (!t || t.gone.has(it.i) || this.trunks.has(it.i) || d > TK * TK) return
      // (a cylinder: radius from the drawn trunk, as high as the lowest branches)
      const d0 = t.data, o = it.i * TREE_STRIDE
      const H = d0[o + 3], r = Math.max(0.22, 0.022 * H * (d0[o + 5] === 2 ? 1.6 : d0[o + 5] === 6 ? 2.6 : 1)), hh = H * 0.2
      this.trunks.set(it.i, this.pw.world.createCollider(
        this.R.ColliderDesc.cylinder(hh, r).setTranslation(d0[o], d0[o + 1] + hh, d0[o + 2]).setCollisionGroups(group(Groups.Static, 0xffff)).setFriction(0.7),
        this.rockBody,
      ))
    }
    this.stream.built++
  }

  /** A rock's collider: its shape's HULL (made once a shape — the hull algorithm run on its drawn points the first time
   *  only) placed by the rock's matrix: an affine map takes a hull's vertices to the placed shape's hull's, so only
   *  those few are moved, and the faces kept. */
  private rockColliders(i: number): RAPIER.Collider[] {
    const r = this.rockSet.all[i]
    let H = this.hulls.get(r.v)
    if (H === undefined) {
      H = null
      const src = this.rockSet.shapes[r.v], d0 = this.R.ColliderDesc.convexHull(src)
      if (d0) {
        const tmp = this.pw.world.createCollider(d0, this.rockBody)
        const sh = tmp.shape as unknown as { vertices?: Float32Array; indices?: Uint32Array | null }
        if (sh.vertices && sh.vertices.length >= 12) H = { v: new Float32Array(sh.vertices), idx: sh.indices ? new Uint32Array(sh.indices) : null }
        this.pw.world.removeCollider(tmp, false)
      }
      this.hulls.set(r.v, H)
    }
    const src = H ? H.v : this.rockSet.shapes[r.v]
    this.rockSet.matrixOf(r, this.m)
    const pts = new Float32Array(src.length)
    for (let k = 0; k < src.length; k += 3) {
      this.v.set(src[k], src[k + 1], src[k + 2]).applyMatrix4(this.m)
      pts[k] = this.v.x; pts[k + 1] = this.v.y; pts[k + 2] = this.v.z
    }
    // (the faces given: no hull to find — else, the hull of the few vertices; a stack's slab is GROUND, like the terrain
    //  and the formations — a member of StaticMesh too: the car's exact body shell (VehicleMesh) leaves it to the car's
    //  convex hulls. Shell ⇄ slab, a slab's edge slipped into the hollow body and was pushed on from inside: the car
    //  clamped, a wheel's ray started in rock, the step went to 40–120 ms on that contact — rockdrive.mjs, 2026-11-04.
    //  A stone stays Static: the shell meets it)
    const d = (H && H.idx ? this.R.ColliderDesc.convexMesh(pts, H.idx) : null) ?? this.R.ColliderDesc.convexHull(pts)
    if (!d) return []
    const g = r.crag ? group(Groups.Static | Groups.StaticMesh | Groups.Slab, STATIC_MESH_FILTER) : group(Groups.Static, 0xffff)
    return [this.pw.world.createCollider(d.setCollisionGroups(g).setFriction(0.8), this.rockBody)]
  }

  /** The SURFACE to set a car on at (x, z), from about y0 (the ground there, or where the car was): the terrain — or,
   *  from a height, the first solid thing under it. */
  /** (`skip`: a body the ray passes through — the car someone is climbing into: 2026-12-13, its own roof was taken for the ground) */
  surface(x: number, z: number, y0: number, from?: number, skip?: RAPIER.RigidBody | null): number {
    const s = Math.max(y0, this.map.height(x, z))
    // FROM a height (the car's, the bike's — where the rider was): the first solid thing under it, the static meshes
    //  too — a bridge's deck, an arch stand over the land
    if (from === undefined || from <= s) return s
    const r = (this.downRay ??= new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }))
    r.origin.x = x; r.origin.y = from; r.origin.z = z
    const hit = this.pw.world.castRay(r, from - s + 0.5, false, undefined, group(0xffff, Groups.Static), undefined, skip ?? undefined)
    return hit ? Math.max(s, from - hit.timeOfImpact) : s
  }
  private downRay: RAPIER.Ray | null = null

  /** A WALKER'S ROOM at (x, z), his feet at y: nothing static — a place's box, a prop, a fire's ring, a rock, a trunk —
   *  within his capsule from 12 cm over his feet up (the floor he stands on left out: the land, a deck's top).
   *  Benches.ts: where one stood up from a seat is set down — 2026-12-14: stood up by a camp's fire he was given back
   *  inside its ring's box and could not move. */
  standFree(x: number, z: number, y: number): boolean {
    const R = this.R, shape = (this.standShape ??= new R.Capsule(0.4, 0.3))
    return !this.pw.world.intersectionWithShape({ x, y: y + 0.82, z }, { x: 0, y: 0, z: 0, w: 1 }, shape, R.QueryFilterFlags.EXCLUDE_DYNAMIC, group(Groups.Player, Groups.Static))
  }
  private standShape: RAPIER.Capsule | null = null

  /** One car's box (half width hx, half length hz, height hy) at (x, z) facing heading, stood on what's there: does it
   *  meet nothing static (a wall, a place's box, a rock, a trunk, a prop)? (clearSpot's test; the call for the car) */
  boxFree(x: number, z: number, heading: number, hx: number, hz: number, hy: number): boolean {
    const R = this.R, shape = new R.Cuboid(hx * 0.9, hy * 0.5, hz * 0.9), q = { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }
    const p = { x, y: this.surface(x, z, this.map.height(x, z)) + 0.35 + hy * 0.5, z }
    return !this.pw.world.intersectionWithShape(p, q, shape, R.QueryFilterFlags.EXCLUDE_DYNAMIC, group(Groups.VehicleMesh, Groups.Static)) && !this.streamedHit(shape, p, q, Math.hypot(hx, hz), false)
  }
  /** WHAT `follow` HAS MADE SOLID — the rocks, the props, the trunks — ASKED ONE BY ONE whether shape (at p, turned q;
   *  r its radius in plan) meets it. 2026-12-15: the engine's world queries (a shape's intersection, a ray) go through
   *  its broad phase, which takes a new collider in only when the world STEPS — so a car's box asked in the middle of a
   *  5 m boulder made solid that instant was FREE (twelve of twelve; a ray down through it met nothing), and a car
   *  "set down clear of everything" a moment after `follow` — a join, a teleport, the car called, a garage's way out —
   *  could stand in a rock or a wall. (A step of no time takes them in — and after a few in a row the answers flicker
   *  back to free, 3 of 8: not that.) A collider's own test needs no step; what was made long ago — the places'
   *  solids, the others' cars — is the world query's. `ground`: the crags and the floor props too (ground to a car's
   *  body shell, which is why boxFree leaves them out — a column over the land doesn't). */
  private streamedHit(shape: RAPIER.Shape, p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number; w: number }, r: number, ground: boolean): boolean {
    const all = this.rockSet.all
    for (const [i, cs] of this.rocks) {
      const k = all[i]
      if ((k.crag && !ground) || (k.x - p.x) ** 2 + (k.z - p.z) ** 2 > (r + k.s) ** 2) continue
      for (const c of cs) if (c.intersectsShape(shape, p, q)) return true
    }
    for (const [i, c] of this.propCols) {
      const b = this.props[i]
      if (!b || (b.ground && !ground) || (b.x - p.x) ** 2 + (b.z - p.z) ** 2 > (r + this.propExt(i) + 0.5) ** 2) continue
      if (c.intersectsShape(shape, p, q)) return true
    }
    const t = this.trees
    if (t) for (const [i, c] of this.trunks) {
      const o = i * TREE_STRIDE
      if ((t.data[o] - p.x) ** 2 + (t.data[o + 2] - p.z) ** 2 > (r + 2) ** 2) continue
      if (c.intersectsShape(shape, p, q)) return true
    }
    return false
  }
  /** NOTHING SOLID IN THE COLUMN over a car's box at (x, z) — its half width hx and half length hz as given, from 0.3 m
   *  over the land there up to `top` m: no rock (a crag too), wall, prop, trunk, deck, roof or another's car. Where a
   *  car may be set down on open ground (freeSpot.ts — main.ts): call `follow(x, z)` first, so what stands there is
   *  made. */
  columnFree(x: number, z: number, heading: number, hx: number, hz: number, top = 12): boolean {
    const R = this.R, hy = (top - 0.3) / 2, shape = new R.Cuboid(hx, hy, hz), q = { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }
    const p = { x, y: this.map.height(x, z) + 0.3 + hy, z }
    // (asked as a car's hulls are — Vehicle: the static meshes, a bridge's deck and a formation, answer it; the land doesn't)
    return !this.pw.world.intersectionWithShape(p, q, shape, R.QueryFilterFlags.EXCLUDE_DYNAMIC, group(Groups.Vehicle, Groups.Static)) && !this.streamedHit(shape, p, q, Math.hypot(hx, hz), true)
  }

  /** (the harness — spotmap.mjs) that column asked of the engine's world alone: the truth of it once the world has stepped
   *  with what stands there — the car set down, a second gone by. */
  columnWorld(x: number, z: number, heading: number, hx: number, hz: number, top = 12): boolean {
    const R = this.R, hy = (top - 0.3) / 2, shape = new R.Cuboid(hx, hy, hz), q = { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }
    return !this.pw.world.intersectionWithShape({ x, y: this.map.height(x, z) + 0.3 + hy, z }, q, shape, R.QueryFilterFlags.EXCLUDE_DYNAMIC, group(Groups.Vehicle, Groups.Static))
  }

  /** A SPOT TO SET A CAR DOWN at or nearest (x, z), facing heading (its half width hx, length hz, height hy): where its
   *  box stands in nothing its exact body meets — a wall, a place's box, a rock, a trunk, a prop (the query a
   *  VehicleMesh's: the ground, the decks and the static meshes leave it out) — and on dry land; rings out to 60 m,
   *  else (x, z) as asked. 2026-12-04 (funtour.mjs): a car set down 30 m from the World Tree's middle stood INSIDE its
   *  trunk's box (23.9 m a side) — the body's mesh in it made ~98 000 contacts, 115 ms a step for five seconds; any
   *  set-down inside a static box did the same (a race's grid, co-op's start, the car brought to the bike, a save). */
  clearSpot(x: number, z: number, heading: number, hx: number, hz: number, hy: number): { x: number; z: number } {
    const free = (px: number, pz: number) => this.boxFree(px, pz, heading, hx, hz, hy)
    if (free(x, z)) return { x, z }
    for (let d = 3; d <= 60; d += 3) {
      const n = Math.max(8, Math.round(d * 1.6))
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d
        if (this.map.waterAt(px, pz) === null && free(px, pz)) return { x: px, z: pz }
      }
    }
    return { x, z }
  }

  /** One tile of the outland: FAR_TILE m square from (x0, z0), FAR_CELLS × FAR_CELLS cells — the ground as the game
   *  draws and asks it (MapData.height: the world's 8 m grid read bilinear), sampled every 4 m: a heightfield's two
   *  triangles a cell then lie within a few centimetres of that surface (at the grid's own 8 m a twisted cell stood
   *  half a metre off it). */
  // (2 m cells where the outland's outcrops rise — ocrop.ts: shapes a few metres across, the drawn ground's own cells)
  private farStart(k: number, x0: number, z0: number) {
    const cells = this.map.outcropsIn(x0, z0, FAR_TILE) ? FAR_TILE / 2 : FAR_CELLS
    return { k, x0, z0, cells, hf: new Float32Array((cells + 1) * (cells + 1)), row: 0 }
  }
  /** The pending far tiles filled within the budget — a tile the car is on or within 48 m of at once, whatever it costs
   *  (a respawn, a jump across the map): the ring's next row is a whole tile ahead of the car when it's asked for. */
  private farWork(x: number, z: number, t0: number): void {
    while (this.farPending.length) {
      // (the nearest first)
      let bi = 0, bd = Infinity
      for (let i = 0; i < this.farPending.length; i++) {
        const q = this.farPending[i], dx = Math.max(q.x0 - x, 0, x - q.x0 - FAR_TILE), dz = Math.max(q.z0 - z, 0, z - q.z0 - FAR_TILE), d = Math.hypot(dx, dz)
        if (d < bd) { bd = d; bi = i }
      }
      const q = this.farPending[bi], urgent = bd < 48, V = q.cells + 1, st = FAR_TILE / q.cells, map = this.map
      // (on the 2 m lattice: the far grid's height and the outcrops' cached rise there, no bilinear between)
      const fh = map.farHalf, li = (q.x0 + fh) / 2, lj = (q.z0 + fh) / 2, s2 = st / 2
      while (q.row < V) {
        if (!urgent && performance.now() - t0 > BUDGET_MS) return
        const iz = q.row++
        for (let ix = 0; ix < V; ix++) {
          const px = q.x0 + ix * st, pz = q.z0 + iz * st
          q.hf[ix * V + iz] = map.inBox(px, pz) ? map.height(px, pz) : map.far.sample(px, pz) + map.ocropAt(li + ix * s2, lj + iz * s2)
        }
      }
      this.farPending.splice(bi, 1)
      this.farTiles.set(q.k, this.buildFarTile(q.x0, q.z0, q.cells, q.hf))
    }
  }
  private buildFarTile(x0: number, z0: number, cells: number, hf: Float32Array): RAPIER.RigidBody {
    const body = this.pw.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(x0 + FAR_TILE / 2, 0, z0 + FAR_TILE / 2))
    this.pw.world.createCollider(
      this.R.ColliderDesc.heightfield(cells, cells, hf, { x: FAR_TILE, y: 1, z: FAR_TILE })
        .setCollisionGroups(group(Groups.Terrain, 0xffff & ~Groups.VehicleMesh))
        .setFriction(0.9),
      body,
    )
    return body
  }

  /** One tile: TILE × TILE cells of the 2 m grid, a heightfield centred on its body (Rapier: heights[ix · V + iz]). */
  private buildTile(i: number, j: number): RAPIER.RigidBody {
    const g = this.map.inner, V = TILE + 1, size = TILE * g.step
    const x0 = g.origin + i * size, z0 = g.origin + j * size
    const body = this.pw.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(x0 + size / 2, 0, z0 + size / 2))
    const hf = new Float32Array(V * V)
    for (let iz = 0; iz < V; iz++) for (let ix = 0; ix < V; ix++) hf[ix * V + iz] = g.h[(j * TILE + iz) * g.n + i * TILE + ix]
    this.pw.world.createCollider(
      this.R.ColliderDesc.heightfield(TILE, TILE, hf, { x: size, y: 1, z: size })
        .setCollisionGroups(group(Groups.Terrain, 0xffff & ~Groups.VehicleMesh))
        .setFriction(0.9),
      body,
    )
    return body
  }
}
