import { urlParams } from '../devtools'
import { SEA_BOX, marshK, seaDist } from './lakeland'
import * as GFX from './gfx'
import { type Court, NO_ROADS, type Vale, type PreparedMap, ROAD_REACH, ROAD_STEP } from './mapPrep'
import { type PathKind, type Paths, PATH_HW, PATH_REACH, pathCentreAt, pathField } from './paths'
import { gameParams } from '../settings'
import { LOOK } from './Atmosphere'
import { samplePaint } from './noiseTex'
import { OBARE_T } from './Terrain'
import { WAYS_ON, useWayAtlas } from './ways'
import { OCROP_LO, OCROP_ON, ledgeNear, ocropG, ocropW } from './ocrop'
import { isleOf, onIsle } from './isle'
import { dryOfA, wetDepth, wetOfA, wetShape, wetV } from './wet'
import type { WetSheet } from './mapPrep'
import { WET_A, WET_NONE, WET_LV_NONE, wetLvGet, type WetLv } from './mapPrep'

const OBARE = gameParams().get('orock2') !== '0'
/** the gold and the green by the land (mapPrep.landDryness / outlandDryness — ?landdry=0: the noise's, as it was) */
const LANDDRY = gameParams().get('landdry') !== '0'
/** THE WHOLE COUNTRY PLAYED — the valley and the outland round it (2026-11-30, the user: "in the valley it's okay, but
 *  the other places … make it like the valley"; the map was the valley alone from 2026-11-28, mapPrep.shrinkToValley).
 *  ?outland=0: the valley alone. */
export const outlandOn = (): boolean => urlParams().get('outland') !== '0'

/** The map loader's worker (one for every load) and its request count. */
let loader: Worker | null = null
/** (MapData.preload) the map made on the title screen, by its path and leaf */
let preloaded: { key: string; p: Promise<MapData> } | null = null
let loads = 0

/**
 * The map's baked data (scripts/oth/terrain.py → public/oth/<id>/): two height grids — the 4 km playable box at 2 m
 * and the 16 km world at 16 m (the box's own heights inside it) — and the box's 4 m mask (rock, dryness, wet, forest).
 * Kept on the CPU (Float32 metres: physics, grass, spawn, camera) and uploaded once as GPU textures:
 *   heights  R16UI (the terrain's vertex shader filters them itself, 4 texelFetch — exact, no half-float steps)
 *   normals  RG8, linear + mipmaps (the ground's per-pixel normal: detail the vertex grid can't hold far away)
 *   mask     RGBA8, linear + mipmaps
 */
/** NOTHING GROWS ON ROCK (2026-12-06 — the user: "never grow plants on that"): the mask's rock (the box's, or the
 *  outland's — outlandMaskAt) over which no tree, bush, grove, flower or clutter stands: the ground is painted rock
 *  from there (paint.ts: rv = rock ± its noise's 0.2, rock from 0.42). Was 0.4–0.6 for the trees and bushes. */
export const ROCK_BARE = 0.22
export interface Grid { n: number; step: number; origin: number; min: number; range: number }
export interface Pond { cx: number; cz: number; rx: number; rz: number; rot: number; level: number }
/** A LANDMARK (scripts/oth/scenery.mjs, Landmarks.ts): a place to find — its kind, name, pad centre / height, the way
 *  its front faces (rad: local +z turned by rot about +y) and its pad's radius (m). */
export interface Landmark {
  id: number
  kind: 'tower' | 'view' | 'cabin' | 'shack' | 'sawmill' | 'mine' | 'meteorite' | 'falls' | 'meadow' | 'camp' | 'oasis' | 'aqueduct' | 'arch' | 'spires' | 'gorge' | 'ksar' | 'dunes' | 'slickrock'
    // (2026-11-06, Sites.ts — the valley's new places)
    | 'airstrip' | 'ghost' | 'ruin' | 'ranger' | 'garage' | 'shelter' | 'hamlet' | 'research' | 'dock' | 'wreck'
    // (2026-11-28 — docs/PLAN_explore.md §5: the REPAIR SHOPS, GTA's Los Santos Customs — Locations.shop, Shops.ts)
    | 'shop'
    // (2026-12-12 — docs/PLAN_fuel_chute.md §5.3: the PETROL STATIONS — Locations.fuelStation, Pumps.ts)
    | 'fuel'
    // (2026-11-12, Wardens.ts — the outland's ruins: a beacon, a giant, a temple, a ring … its style says which)
    | 'warden'
  name: string; x: number; z: number; y: number; rot: number; r: number
  /** (a Warden site) the bearing its figure looks along (rad: (sin, cos) in x, z) */
  face?: number
  /** Its style (a camp's: expedition / hikers / fishers / abandoned; a cabin's story). */
  style?: string
  /** A FIRE burning at this local (x, z) (Props.ts: flames, sparks, smoke, its light) — camps and others. */
  /** (a Wardens' camp on sloping ground — Wardens.tiltCamps) the slope its kit lies on, in its own frame: metres up a
   *  metre along its x and its z; what stands in it (the fire, the lantern's light, the seats) is that much higher */
  tilt?: [number, number]
  fire?: [number, number]
  /** Lit windows / lanterns (local x, y, z): their evening halos (Props.ts). */
  lights?: [number, number, number][]
  /** SMOKE rising from here (local x, y, z: a chimney's top, a fire) — a tall column seen from far off (Props.ts). */
  smoke?: [number, number, number]
  /** A NOTE left here (read when you stop by it: main.ts). */
  note?: { title: string; text: string }
}
/** A bridge: deck ends (x0, z0) → (x1, z1), the deck's top there y0 → y1, width w; a ROPE bridge (the desert's gorge)
 *  hangs `sag` m below that line at its middle (a parabola). */
export interface Bridge { x0: number; z0: number; x1: number; z1: number; y: number; y0: number; y1: number; w: number; kind?: 'rope' | 'broken'; sag?: number }
/** The deck's top at t (0 … 1 along it). */
export function deckY(b: Bridge, t: number): number {
  const s = Math.min(1, Math.max(0, t))
  return b.y0 + (b.y1 - b.y0) * s - (b.sag ?? 0) * 4 * s * (1 - s)
}
export interface MapMeta {
  id: string
  /** (not in meta.json — mapPrep's, at load) THE MASK AS IT WAS where the load painted over it — under the lake's island
   *  (isle.ts) and the start's mounds by the shore (start.ts): its cells before — the placers read these (MapData.placeMask) */
  keptMask?: { i0: number; j0: number; w: number; h: number; d: Uint8Array }[]
  /** (not in meta.json — mapPrep's, at load) THE MASK'S DRYNESS AS terrain.py MADE IT (a byte a cell): the load makes
   *  the gold and the green again by the land (mapPrep.landDryness) — the placers read this one (MapData.placeMask) */
  placeDry?: Uint8Array
  /** (mapPrep.wetlands) the box's MUD as mud.bin had it, before the wetlands took its place (n × n of the mask's grid):
   *  the seeded placers (Places, Sites) still read it — a spot taken or refused differently would move every camp after it. */
  placeMud?: Uint8Array
  name: string
  /** The CROSSING's pass road (World / Crossing.ts): where the cloud is thickest, the way out of this world `heading`
   *  (0 = −z); its MIST thickens from height y0 to y1 within r m of it. */
  gate?: { x: number; z: number; y: number; heading: number; mist?: { y0: number; y1: number; r: number } }
  inner: Grid
  far: Grid
  mask: { n: number; step: number; origin: number }
  water: {
    lake: Pond
    /** The ponds and small lakes (scripts/oth/terrain.py): each a flat disc of water at its level in its bowl. */
    ponds?: Pond[]
    river: { x: number[]; z: number[]; y: number[]; hw: number[]; wk?: number[] }
    /** The river on beyond the box (the desert's gorge, out to the world's edge — scripts/oth/desert.py): drawn only,
     *  downstream first. */
    riverOut?: { x: number[]; z: number[]; y: number[]; hw: number[]; wk?: number[] }
    /** Mountain STREAMS (scripts/oth/terrain.py): centre line from the mouth (index 0) up to the source, the surface
     *  height and half width along it — rapids, falling over WATERFALLS where they drop off a step. */
    /** (wk: the ribbon's reach × the half width per point, where mapPrep.ts reconcileWater raised it over its banks) */
    streams?: { x: number[]; z: number[]; y: number[]; hw: number[]; wk?: number[] }[]
    /** WATERFALLS: the lip (x, z, y top), the foot (bx, bz, by bottom), the sheet's half width. */
    falls?: { x: number; z: number; y: number; bx: number; bz: number; by: number; hw: number }[]
  }
  /** The SCENERY pass (scripts/oth/scenery.mjs): the boulder walls along the stream roads ([x, z, size]). */
  scenery?: { boulders: [number, number, number][] }
  /** The desert's STACKED ROCK (desert.py → desert_stacks.py's meshes): [x, z, scale, rot, kind] — Rocks.ts draws them. */
  stacks?: [number, number, number, number, number, number?, number?][]
  spawn: { x: number; z: number; yaw: number }
  /** Plank bridges over the river and the streams: deck ends (x0, z0) → (x1, z1) on the banks, the deck's top there
   *  y0 → y1 (on the road at each end: a stream's deck slopes with its road; y = the higher), width w (m). */
  bridges?: Bridge[]
  /** The dirt tracks: half width (m) and their centre lines ([x, z] every ~8 m). */
  /** The dirt tracks: centre lines; `rough` = the indices of the rock-crawling routes (trekking hills, formations). */
  trails: { hw: number; lines: [number, number][][]; rough?: number[] }
  landmarks?: Landmark[]
  /** THE ROADS RE-ROUTED (scripts/oth/reroute.mjs, 2026-12-18): set once the lines are the new ones; the originals kept */
  trailsRerouted?: number
  trailsOrig?: { valley: [number, number][][]; outland: [number, number][][] }
  /** THE LANDSLIDES (slides.ts — found by mapPrep at load): their scars and fans; Rocks.ts strews their stones. */
  slides?: import('./slides').Slide[]
  /** MUD + WILDFLOWERS (mud.bin: RG8 on the mask's grid — R mud, G blossoms, 0 … 1) and the marsh's centre / radius. */
  mud?: { n: number; step: number; origin: number; marsh: { x: number; z: number; r: number } | null }
  /** HIDDEN PLACES (terrain.py): basins seen only from inside — a falls basin (cliff ring, gorge, its fall into a pool)
   *  or a flower hollow; the floor's radius r, the outer foot's ro, the gap facing `open` (rad), its half width gw. */
  hidden?: { kind: 'falls' | 'meadow'; name: string; x: number; z: number; r: number; ro: number; open: number; gw: number; F: number; pool?: { cx: number; cz: number; rx: number; rz: number; rot: number; level: number } }[]
  /** The valley's spurs ([nose x, z, root x, z]). */
  spurs?: [number, number, number, number][]
  /** THE OUTLAND (scripts/oth/outland.py, wilds.py): the playable land's half side; its peaks; where the EARLY SNOW lies
   *  (the snow line lowered to `line` m within r of x, z — Terrain.ts); its PLACES (Wonders.ts draws them); its gravel
   *  ROADS (centre lines every ~8 m, half width hw — mapPrep.ts roadField). */
  /** (made as the map loads — the ways into the hidden vales: lines the route finder may take, Nav.ts; never drawn) */
  navExtra?: [number, number][][]
  /** (made as the map loads — paths.ts planPaths: the NARROW WAYS — paths to the lakes, the valleys and the far places,
   *  shortcuts, secret passages; the towns' alleys added by the Wardens, MapData.addPaths) */
  paths?: Paths
  /** (made as the map loads — roadjoin.ts: the DEAD ENDS JOINED) the joins laid (each also an outland road) and every
   *  road end that stopped for nothing — joined, or not and why */
  joins?: { roads: [number, number][][]; ends: import('./roadjoin').DeadEnd[] }
  /** (made as the map loads — mapPrep.seaCut: THE SEA, lakeland.ts — its level; absent with ?sea=0) */
  sea?: { level: number }
  outland?: {
    play: number
    peaks: { x: number; z: number; h: number; name?: string }[]
    snow?: { x: number; z: number; r: number; line: number }
    places?: OutPlace[]
    trails?: { hw: number; lines: [number, number][][] }
    /** The HIDDEN VALES pinned (x, z, the mouth's x, z, the floor — scripts/oth/handbake.mjs; mapPrep.carveVales): cut there,
     *  not searched for. */
    valesAt?: [number, number, number, number, number][]
    /** The load's KNOLLS by the Wardens (scripts/oth/handbake.mjs; mapPrep.sculptKnolls): the cells (gx, gz) that take
     *  the old load's decision, and its knolls there (x, z, R, H, ca, sa, el, sk, seed). */
    knollCells?: [number, number][]
    /** Where the Wardens' recorded plan stands (scripts/oth/handbake.mjs): x, z, r — no secret passage cut there (paths.ts) */
    wardensAt?: [number, number, number][]
    /** The secret passages cut where they were (scripts/oth/handbake.mjs; paths.ts): each one's line */
    secretsAt?: [number, number][][]
    knollsAt?: [number, number, number, number, number, number, number, number, number][]
    /** Its LAKES (each a bowl dug by wilds.py: the water at `level` within r of x, z — Wonders.ts draws it, `lakeAt`). */
    /** (x1, z1: a LONG lake — the canyon's — the water within r of the line from x, z to there, not of a point) */
    lakes?: OutLake[]
    /** (wilds.py's rally STAGES — a road each: `line` its index in trails.lines. Not drawn or timed any more: the user,
     *  2026-11-12, "dirt roads, not a racing thing". The file still lists them.) */
    stages?: { name: string; line: number; km: number; climb: number; crests?: [number, number][] }[]
    /** Its OFF-ROAD places: a round of boulders (`rocks` — Rocks.ts), a hollow of mud (`bog` — `mudAt`, the ground's paint), a ford. */
    zones?: { kind: 'rocks' | 'bog' | 'ford'; name: string; x: number; z: number; r: number }[]
    /** Where the wildflowers grow out there (the ground's paint and the blades: within r of x, z, in patches). */
    meadows?: { x: number; z: number; r: number }[]
  }
}
/** A lake of the outland (wilds.py): its water at `level` within r of (x, z) — or of the line to (x1, z1). */
export interface OutLake {
  name: string; x: number; z: number; r: number; level: number; depth: number; x1?: number; z1?: number
  /** (a pond, not a lake: no name on the chart) — and `grove`: one of the World Tree's root pools (mapPrep.grovePools) */
  small?: boolean; grove?: boolean
  /** (made as the map loads — MapData.cutLakes: no water past the line (x − L.x, z − L.z)·(nx, nz) = d) */
  cut?: [number, number, number]
}
/** Metres from (x, z) to a lake's point / line — Infinity past its cut (MapData.cutLakes). */
export function lakeOff(L: OutLake, x: number, z: number): number {
  if (L.cut && (x - L.x) * L.cut[0] + (z - L.z) * L.cut[1] > L.cut[2]) return Infinity
  if (L.x1 === undefined || L.z1 === undefined) return Math.hypot(x - L.x, z - L.z)
  const bx = L.x1 - L.x, bz = L.z1 - L.z, t = Math.max(0, Math.min(1, ((x - L.x) * bx + (z - L.z) * bz) / Math.max(1e-6, bx * bx + bz * bz)))
  return Math.hypot(x - L.x - bx * t, z - L.z - bz * t)
}
/** (a quick test before `lakeOff`: within a lake's box — its point or line, ± r. 2026-11-30: the map's chart and the
 *  placing asked every lake of millions of spots, 0.9 s of a phone's load, nearly all of them far from any lake) */
export function nearLake(L: OutLake, x: number, z: number): boolean {
  const x1 = L.x1 ?? L.x, z1 = L.z1 ?? L.z
  return x > Math.min(L.x, x1) - L.r && x < Math.max(L.x, x1) + L.r && z > Math.min(L.z, z1) - L.r && z < Math.max(L.z, z1) + L.r
}
/** A place of the outland: the World Tree, the crater, the mesa, the stone arch, a peak, a view, a pass, a lake. */
export interface OutPlace { id: number; kind: 'worldtree' | 'crater' | 'mesa' | 'arch' | 'peak' | 'view' | 'pass' | 'lake' | 'canyon' | 'rocks' | 'bog' | 'ford'; deck?: boolean; name: string; x: number; z: number; y: number; r: number; rot?: number; h?: number; seed?: number; floor?: number; breach?: number; top?: number; peak?: string }

class HeightGrid {
  /** 1 − N.y of the packed normals at (x, z), read bilinear as the shaders read them (unpackN of the filtered RG). */
  steep(x: number, z: number): number {
    const n = this.n, fx = Math.min(n - 1.001, Math.max(0, (x - this.origin) / this.step)), fz = Math.min(n - 1.001, Math.max(0, (z - this.origin) / this.step))
    const c = this.ch, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = (j * n + i) * c, b = a + n * c, N = this.nb
    const r = (k: number) => ((N[a + k] * (1 - u) + N[a + c + k] * u) * (1 - v) + (N[b + k] * (1 - u) + N[b + c + k] * u) * v) / 255 * 2 - 1
    const nx = r(0), nz = r(1)
    return 1 - Math.sqrt(Math.max(1 - nx * nx - nz * nz, 0))
  }
  /** The A channel at (x, z), bilinear, 0..1 (the world grid's: the outland's dryness — mapPrep.outlandDryness). */
  alpha(x: number, z: number): number { return this.chan(x, z, 3) }
  /** The B channel at (x, z), bilinear, 0..1 (the world grid's: the outland's rock — mapPrep.outlandRock). */
  blue(x: number, z: number): number { return this.chan(x, z, 2) }
  private chan(x: number, z: number, ch: number): number {
    if (this.ch !== 4) return 0
    const n = this.n, fx = Math.min(n - 1.001, Math.max(0, (x - this.origin) / this.step)), fz = Math.min(n - 1.001, Math.max(0, (z - this.origin) / this.step))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = (j * n + i) * 4 + ch, b = a + n * 4, N = this.nb
    return ((N[a] * (1 - u) + N[a + 4] * u) * (1 - v) + (N[b] * (1 - u) + N[b + 4] * u) * v) / 255
  }
  /** The heights (m). The BOX's grid holds them (the cave and the claims write heights finer than 16 bits into it);
   *  the WORLD's grid doesn't (null — 2026-11-18, the memory: 16 MB): its heights are its 16-bit texture's own numbers,
   *  decoded as they're read (`at`, `sample`) — to the very float the Float32 array held (mapPrep.heightsOf). */
  readonly h: Float32Array | null
  readonly n: number
  readonly step: number
  readonly origin: number
  readonly tex: GFX.DataTexture
  /** (a 16-bit height → m: m = raw × kq + min, as mapPrep.heightsOf) */
  private readonly kq: number
  private readonly min: number
  /** The height (m) at grid index k. */
  at(k: number): number {
    const h = this.h
    return h ? h[k] : Math.fround((this.tex.image.data as Uint16Array)[k] * this.kq + this.min)
  }
  /** The 16-bit heights (the height texture's own data: what's DRAWN). The BOX's are let go once on the GPU
   *  (`dropRaw`) and made again here, the very same numbers: `h` rounded as the cave and the claims round it, and
   *  where the drawn ground is NOT the heights' (the cave's hill: its mesh stands there, the land under it drawn as it
   *  was — ~9 500 cells, up to 77 m apart) the numbers `dropRaw` kept. Whoever writes into them says
   *  `tex.needsUpdate` / `tex.updateRows` after, as ever. */
  rawData(): Uint16Array {
    const img = this.tex.image as { data: Uint16Array | null }
    if (!img.data) {
      const h = this.h!, raw = new Uint16Array(h.length), min = this.g.min, k16 = 65535 / this.g.range
      for (let k = 0; k < h.length; k++) raw[k] = Math.max(0, Math.min(65535, Math.round((h[k] - min) * k16)))
      const o = this.rawOwn
      if (o) for (let q = 0; q < o.k.length; q++) raw[o.k[q]] = o.v[q]
      this.rawOwn = null
      img.data = raw
    }
    return img.data
  }
  /** (dropRaw: the cells whose drawn height isn't their height's rounding — index, 16-bit value) */
  private rawOwn: { k: Uint32Array; v: Uint16Array } | null = null
  /** The box's 16-bit copy let go (8 MB) once it's on the GPU — WebGPU only (gfx Texture.canRelease); true: gone. */
  dropRaw(): boolean { this.dropRawStep(Infinity); return !(this.tex.image as { data: unknown }).data }
  /** dropRaw A SLICE AT A TIME (2026-12-10: the whole grid's 9 million cells read in one frame was a 39 ms stall a few
   *  seconds into the game — the opening film's): n cells a call; true when there's nothing more to do this round
   *  (let go, or it can't be now). Begun again from the start if the heights are written to meanwhile (the texture's
   *  version moves on). */
  dropRawStep(n: number): boolean {
    const img = this.tex.image as { data: Uint16Array | null }, h = this.h
    if (!h || !img.data || !this.tex.canRelease()) { this.dropping = null; return true }
    let d = this.dropping
    if (!d || d.ver !== this.tex.version || d.data !== img.data) d = this.dropping = { at: 0, ver: this.tex.version, data: img.data, ks: [], vs: [] }
    const raw = img.data, min = this.g.min, k16 = 65535 / this.g.range, end = Math.min(h.length, d.at + n)
    for (let k = d.at; k < end; k++) if (Math.max(0, Math.min(65535, Math.round((h[k] - min) * k16))) !== raw[k]) { d.ks.push(k); d.vs.push(raw[k]) }
    d.at = end
    if (end < h.length) return false
    this.rawOwn = { k: Uint32Array.from(d.ks), v: Uint16Array.from(d.vs) }
    this.dropping = null
    this.tex.releaseData()
    return true
  }
  private dropping: { at: number; ver: number; data: Uint16Array; ks: number[]; vs: number[] } | null = null
  readonly normalTex: GFX.DataTexture
  /** channels a normal (2: RG; 4: RGBA — the world grid's, B the outland's rock) */
  readonly ch: number

  constructor(readonly g: Grid, raw: Uint16Array, h: Float32Array | null, readonly nb: Uint8Array) {
    this.n = g.n
    this.step = g.step
    this.origin = g.origin
    this.h = h
    this.kq = g.range / 65535
    this.min = g.min
    this.tex = new GFX.DataTexture(raw, g.n, g.n, GFX.RedIntegerFormat, GFX.UnsignedShortType)
    this.tex.internalFormat = 'R16UI'
    this.tex.minFilter = this.tex.magFilter = GFX.NearestFilter
    this.tex.generateMipmaps = false
    this.tex.unpackAlignment = 1
    this.tex.needsUpdate = true
    // normals (mapPrep.ts): x / z components in 0..255 (y rebuilt in the shader)
    const n = g.n
    // (RG: x / z; the world grid's RGBA — B the outland's rock, mapPrep.withRock)
    this.ch = nb.length / (n * n)
    this.normalTex = new GFX.DataTexture(nb, n, n, this.ch === 4 ? GFX.RGBAFormat : GFX.RGFormat, GFX.UnsignedByteType)
    this.normalTex.minFilter = GFX.LinearMipmapLinearFilter
    this.normalTex.magFilter = GFX.LinearFilter
    this.normalTex.generateMipmaps = true
    this.normalTex.unpackAlignment = 1
    this.normalTex.wrapS = this.normalTex.wrapT = GFX.ClampToEdgeWrapping
    this.normalTex.needsUpdate = true
  }

  /** Bilinear height (m) at world x, z (clamped to the grid). */
  sample(x: number, z: number): number {
    const n = this.n
    let fx = (x - this.origin) / this.step, fz = (z - this.origin) / this.step
    fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx
    fz = fz < 0 ? 0 : fz > n - 1.0001 ? n - 1.0001 : fz
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * n + i, h = this.h
    if (!h) {
      // (the world's grid: its four corners decoded — the floats the Float32 array held)
      const r = this.tex.image.data as Uint16Array, q = this.kq, m = this.min
      const h0 = Math.fround(r[k] * q + m), h1 = Math.fround(r[k + 1] * q + m), h2 = Math.fround(r[k + n] * q + m), h3 = Math.fround(r[k + n + 1] * q + m)
      const a = h0 + (h1 - h0) * tx
      const b = h2 + (h3 - h2) * tx
      return a + (b - a) * tz
    }
    const a = h[k] + (h[k + 1] - h[k]) * tx
    const b = h[k + n] + (h[k + n + 1] - h[k + n]) * tx
    return a + (b - a) * tz
  }
}
/** The box's grid: it holds its heights. */
export type BoxGrid = HeightGrid & { readonly h: Float32Array }

export class MapData {
  readonly inner: BoxGrid
  readonly far: HeightGrid
  readonly mask: Uint8Array
  readonly maskTex: GFX.DataTexture
  /** RGBA8 on the box's 2 m grid: R the distance to the nearest track's centre line (0..8 m) — the ground paints the
   *  dirt, the grass keeps off it; G the PAVING (0 … 1: the places' stone floors — Landmarks stamps it, Terrain.ts lays
   *  it); B A the mud and the wildflowers (`mud`, resampled). */
  readonly trailTex: GFX.DataTexture
  /** THE OUTLAND'S ROADS (mapPrep.ts roadField): R8, the signed distance to the nearest road's edge over ± roadHalf;
   *  their half width. The ground paints them wherever they run — the stretches inside the box too. */
  readonly roadTex: GFX.DataTexture
  /** The map worker's steps (ms — mapPrep.prepareMap): the load's account. */
  readonly prepMs: Record<string, number>
  readonly roadHalf: number
  readonly roadHW: number
  private readonly road: Uint8Array
  private readonly roadN: number
  /** MUD over the box (the mask's 4 m grid, RG: R mud 0 … 1 — the ground paints it, the grass keeps off, the tyres
   *  sink — G wildflowers: the grass blossoms). The GPU reads it in trailTex's B A. */
  readonly mud: Uint8Array
  /** THE WETLANDS' WATER (mapPrep.carveWetlands): a sheet a tile — taken by Water.addWetland once dryAround has cleared
   *  the places' ground of it, then let go (empty). */
  wetSheets: WetSheet[]
  /** … and its level over the ground at the corners of their cells, cm (mapPrep WetCarve: the box's on its 4 m cells, the
   *  outland's on its 8 m grid; WET_NONE: no water) — what wetLevel reads: the water as it's drawn. */
  readonly wetLvBox: WetLv
  readonly wetLvFar: WetLv
  /** The ground the still water owns (RGBA8 on the mask's 4 m grid, mapPrep.ts waterOwner): R — the lake and the ponds
   *  draw only on it, the river and the streams only off it; G — the depth under it (128 + 64 / m): no grass there;
   *  B — how near it is (a ribbon takes its look as it comes to it); A — the river's own water (a stream fades into it). */
  readonly waterTex: GFX.DataTexture
  /** Its shader define (none for the valley). */
  /** The playable box's half size (m) and the world's. */
  readonly half: number
  readonly farHalf: number
  /** Half the PLAYABLE land's side (m): the walls stand 40 m inside it (Physics.ts). The valley: 6144 (12 km). */
  readonly play: number

  /** The terrain quadtree's min / max heights (mapPrep.ts: computed with the map, for Terrain's leaf size). */
  readonly pyramid: PreparedMap['pyramid']
  /** The Wardens' SUNKEN COURTS (mapPrep.sinkCourts cut the ground for them; Wardens.ts dresses them). */
  readonly courts: Court[]
  /** The HIDDEN VALES (mapPrep.carveVales: a hollow in a hill, a ravine into it; Wardens.ts dresses them). ?vales=0: none. */
  readonly vales: Vale[]

  private constructor(p: PreparedMap) {
    useWayAtlas(p.wayAt)   // (the ways baked — ways.ts: before any height is read)
    const meta = (this.meta = p.meta), mask = p.mask, trail = p.trail, mud = p.mud
    this.inner = new HeightGrid(meta.inner, p.innerRaw, p.innerH, p.innerNormals) as BoxGrid
    this.far = new HeightGrid(meta.far, p.farRaw, null, p.farNormals)   // (p.farH: the worker's own, not kept — `at` decodes the same floats)
    this.prepMs = p.ms ?? {}
    this.pyramid = p.pyramid
    this.courts = p.courts ?? []
    this.vales = p.vales ?? []
    // (each vale's way in, for the route finder: from the nearest road point within 700 m, over the open ground to the
    //  ravine's mouth, through its bend to the hollow's middle — a point every 8 m)
    if (this.vales.length) {
      const roads = meta.outland?.trails?.lines ?? []
      meta.navExtra = this.vales.map((v) => {
        let rp: [number, number] | null = null, bd = 700 * 700
        for (const L of roads) for (const q of L) { const d = (q[0] - v.ex) ** 2 + (q[1] - v.ez) ** 2; if (d < bd) { bd = d; rp = q } }
        const way: [number, number][] = [...(rp ? [rp] : []), ...v.path, [v.x, v.z]], line: [number, number][] = []
        for (let k = 0; k + 1 < way.length; k++) { const [ax, az] = way[k], [bx, bz] = way[k + 1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 8)); for (let i = 0; i < n; i++) line.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]) }
        line.push([v.x, v.z])
        return line
      })
    }
    this.trackFar = p.fields.track
    this.riverFar = p.fields.river
    this.farN = p.fields.n
    this.half = -meta.inner.origin
    this.wetSheets = p.wetSheets ?? []
    this.wetLvBox = p.wetLvBox ?? WET_LV_NONE
    this.wetLvFar = p.wetLvFar ?? WET_LV_NONE
    this.farHalf = -meta.far.origin
    // THE PLAYABLE LAND (2026-11-10, the user: "make it all playable, just restrict the last 2 km round the world"): the
    // 16 km world less a 2 km rim — ±6144 m, 12 km across. Inside the old 4 km box the ground is its 2 m grid; beyond
    // it the world's own grid (`height()` has always answered there). The valley only, for now.
    // THE MAP SHRUNK TO THE VALLEY (2026-11-28 — mapPrep.shrinkToValley): the box alone was played — the outland's
    // woods, rocks, roads, ruins, wonders and towers not built (each keys on `play`). THE WHOLE COUNTRY AGAIN
    // (2026-11-30 — outlandOn): its woods and bushes placed after the game has begun (World.outlandJob), its rock models
    // off (Rocks.ts OMODELS). ?outland=0: the valley alone.
    const whole = meta.id === 'valley' && outlandOn()
    this.play = whole ? Math.max(this.half, this.farHalf - 2048) : this.half
    this.mask = mask
    const mn = meta.mask.n
    this.maskTex = new GFX.DataTexture(mask, mn, mn, GFX.RGBAFormat, GFX.UnsignedByteType)
    this.maskTex.minFilter = GFX.LinearMipmapLinearFilter
    this.maskTex.magFilter = GFX.LinearFilter
    this.maskTex.generateMipmaps = true
    this.maskTex.needsUpdate = true
    this.mud = mud.length === mn * mn * 2 ? mud : new Uint8Array(mn * mn * 2)
    // (the trail, the paving, the mud and the flowers in ONE texture on the 2 m grid — the mud's 4 m grid read bilinear
    //  at each point, as the GPU read it — 2026-11-08: the cave's terrain draw was at WebGPU's 16 textures a stage)
    const tn = meta.inner.n, ig = meta.inner, mg = meta.mask, M = this.mud
    const tex = new Uint8Array(tn * tn * 4)
    for (let j = 0; j < tn; j++) {
      const fz = Math.min(mn - 1.001, Math.max(0, (ig.origin + j * ig.step - mg.origin) / mg.step)), mj = Math.floor(fz), v = fz - mj
      for (let i = 0; i < tn; i++) {
        const k = j * tn + i
        tex[k * 4] = trail[k]
        const fx = Math.min(mn - 1.001, Math.max(0, (ig.origin + i * ig.step - mg.origin) / mg.step)), mi = Math.floor(fx), u = fx - mi
        const a = (mj * mn + mi) * 2, b = a + mn * 2
        for (let c = 0; c < 2; c++) tex[k * 4 + 2 + c] = Math.round((M[a + c] * (1 - u) + M[a + 2 + c] * u) * (1 - v) + (M[b + c] * (1 - u) + M[b + 2 + c] * u) * v)
      }
    }
    this.trailTex = new GFX.DataTexture(tex, tn, tn, GFX.RGBAFormat, GFX.UnsignedByteType)
    this.trailTex.minFilter = GFX.LinearMipmapLinearFilter
    this.trailTex.magFilter = GFX.LinearFilter
    this.trailTex.generateMipmaps = true
    this.trailTex.needsUpdate = true
    // (?roads=0: none painted, asked or kept clear — the A/B)
    const road = gameParams().get('roads') === '0' ? NO_ROADS() : p.road
    this.road = road.tex; this.roadN = road.n; this.roadHalf = road.half; this.roadHW = road.hw
    // (RG: R the roads, G the narrow ways — paths.ts pathField)
    if (gameParams().get('roads') === '0' || gameParams().get('paths') === '0') for (let k = 1; k < road.tex.length; k += 2) road.tex[k] = 255
    this.roadTex = new GFX.DataTexture(road.tex, road.n, road.n, GFX.RGFormat, GFX.UnsignedByteType)
    this.roadTex.minFilter = road.n > 2 ? GFX.LinearMipmapLinearFilter : GFX.LinearFilter
    this.roadTex.magFilter = GFX.LinearFilter
    this.roadTex.generateMipmaps = road.n > 2
    this.roadTex.unpackAlignment = 2
    this.roadTex.wrapS = this.roadTex.wrapT = GFX.ClampToEdgeWrapping
    this.roadTex.needsUpdate = true
    this.waterTex = new GFX.DataTexture(p.water, mn, mn, GFX.RGBAFormat, GFX.UnsignedByteType)
    this.waterTex.minFilter = this.waterTex.magFilter = GFX.LinearFilter
    this.waterTex.generateMipmaps = false
    this.waterTex.unpackAlignment = 1
    this.waterTex.wrapS = this.waterTex.wrapT = GFX.ClampToEdgeWrapping
    this.waterTex.needsUpdate = true
    this.waterBody = p.waterBody
    this.cutLakes()
  }


  /**
   * THE OUTLAND LAKES' FAR SIDE (2026-11-11, the user's screenshot of Frost Tarn — "water floating or air"): a lake's
   * water lay over ALL ground below its level within its reach — past the bowl's rim too, where the mountain falls
   * away: a sheet of water hung over the drop at the tarn's level, the bed's gravel painted down the face under it.
   * The lake is what a flood from its middle reaches below its level (8 m grid); any other low ground in its reach gets
   * a CUT — a straight line through the dry rim between the two (the widest gap of 180 tried), past which there's no
   * water, no bed, no wet shore (lakeOff → Infinity; the ground's shader the same line: Terrain.ts uLakeB.zw).
   */
  private cutLakes(): void {
    const S = this.meta.far.step
    for (const L of this.meta.outland?.lakes ?? []) {
      if ((L as { tarn?: number }).tarn !== undefined) continue   // (a fall's tarn: its cut is its own — mapPrep.tarnsOf)
      delete L.cut
      if (gameParams().get('lakecut') === '0') continue   // (?lakecut=0: as it was — the A/B)
      const x0 = Math.min(L.x, L.x1 ?? L.x) - L.r, z0 = Math.min(L.z, L.z1 ?? L.z) - L.r
      const nx = Math.ceil((Math.max(L.x, L.x1 ?? L.x) + L.r - x0) / S) + 1, nz = Math.ceil((Math.max(L.z, L.z1 ?? L.z) + L.r - z0) / S) + 1
      const wet = new Uint8Array(nx * nz), off = new Float32Array(nx * nz)
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = x0 + i * S, z = z0 + j * S, k = j * nx + i
        off[k] = lakeOff(L, x, z)
        wet[k] = off[k] < L.r && this.height(x, z) < L.level ? 1 : 0
      }
      // the flood from the middle (the low ground within half its reach), 4-connected
      const own = new Uint8Array(nx * nz), st: number[] = []
      for (let k = 0; k < nx * nz; k++) if (wet[k] && off[k] < L.r * 0.5) { own[k] = 1; st.push(k) }
      while (st.length) {
        const k = st.pop()!, i = k % nx, j = (k / nx) | 0
        for (const m of [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, j > 0 ? k - nx : -1, j < nz - 1 ? k + nx : -1]) if (m >= 0 && wet[m] && !own[m]) { own[m] = 1; st.push(m) }
      }
      const lake: [number, number][] = [], stray: [number, number][] = []
      for (let k = 0; k < nx * nz; k++) if (wet[k]) (own[k] ? lake : stray).push([x0 + (k % nx) * S - L.x, z0 + ((k / nx) | 0) * S - L.z])
      if (!stray.length || !lake.length) continue
      let best: [number, number, number] | null = null, gap = -Infinity
      for (let a = 0; a < 180; a++) {
        const t = (a / 180) * 2 * Math.PI, cx = Math.cos(t), cz = Math.sin(t)
        let hi = -Infinity, lo = Infinity
        for (const [x, z] of lake) hi = Math.max(hi, x * cx + z * cz)
        for (const [x, z] of stray) lo = Math.min(lo, x * cx + z * cz)
        if (lo - hi > gap) { gap = lo - hi; best = [cx, cz, (hi + lo) / 2] }
      }
      // (a cell's water runs up to a cell's width toward dry ground: a gap under 8 m leaves a sliver either side)
      // (d > 0 always — the middle is lake: the ground's shader takes the line as (nx, nz) / d)
      if (best && gap > 0 && best[2] > 1) L.cut = best
      if (gap < 2 * S) console.warn(`[map] ${L.name}: its stray low ground ${gap > 0 ? `only ${gap.toFixed(0)} m past the lake` : 'not on one side'} (${stray.length} cells)`)
    }
  }

  /** Which lake / pond owns each 4 m cell (mapPrep.ts waterOwner: 0 none, 1 the lake, 2 + i pond i). */
  private readonly waterBody: Uint8Array
  /** THE PLAYERS' PONDS (GroundEdits.ts — dug in their claims): x, z, r, the surface. */
  readonly dug = new Map<string, { x: number; z: number; r: number; level: number }>()
  /** The box's heights as the map made them, where a claim's ground has been edited (GroundEdits.ts: k → m). */
  readonly baseH = new Map<number, number>()
  /** The map's own height at (x, z) — under any claim's edits (what's placed by the map's own rules reads this). */
  baseHeight(x: number, z: number): number {
    if (!this.baseH.size || !this.inBox(x, z)) return this.height(x, z)
    const g = this.inner, n = g.n, fx = (x - g.origin) / g.step, fz = (z - g.origin) / g.step, i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j
    const at = (k: number) => this.baseH.get(k) ?? g.h[k], k = j * n + i
    const a = at(k) + (at(k + 1) - at(k)) * tx, b = at(k + n) + (at(k + n + 1) - at(k + n)) * tx
    return a + (b - a) * tz
  }
  private dugAt(x: number, z: number): number | null {
    for (const p of this.dug.values()) if ((p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) return p.level
    return null
  }

  /** The surface of the lake or pond that owns (x, z) — where it draws (mapPrep.ts waterOwner) — or null. */
  stillLevel(x: number, z: number): number | null {
    if (this.dug.size) { const d = this.dugAt(x, z); if (d !== null) return d }
    const g = this.meta.mask
    const i = Math.round((x - g.origin) / g.step), j = Math.round((z - g.origin) / g.step)
    if (i < 0 || j < 0 || i >= g.n || j >= g.n) return null
    const b = this.waterBody[j * g.n + i]
    if (!b) return null
    const W = this.meta.water
    return b === 1 ? W.lake.level : W.ponds![b - 2].level
  }
  /** How deep a lake or pond is at (x, z) (m; < 0: that far above its surface, at its shore) — −Infinity off them. */
  stillDepth(x: number, z: number): number {
    const lv = this.stillLevel(x, z)
    return lv === null ? -Infinity : lv - this.height(x, z)
  }

  /** The WATER's surface at (x, z) (m), or null on dry ground: the lake, a pond, else the nearest river / stream point
   *  where the mask says open water (the splashes, the drag on a car fording it). */
  waterLevel(x: number, z: number, dug = true): number | null {
    if (dug && this.dug.size) { const d = this.dugAt(x, z); if (d !== null) return d }
    const mk = this.maskAt(x, z, this._wk)
    if (mk[2] < 0.86) return null
    const W = this.meta.water, L = W.lake
    const inEllipse = (cx: number, cz: number, rx: number, rz: number, rot: number) => {
      const c = Math.cos(rot), s = Math.sin(rot), dx = x - cx, dz = z - cz
      return ((dx * c + dz * s) / rx) ** 2 + ((-dx * s + dz * c) / rz) ** 2 < 1
    }
    if (inEllipse(L.cx, L.cz, L.rx * 1.08, L.rz * 1.08, L.rot)) return L.level
    for (const P of W.ponds ?? []) if (inEllipse(P.cx, P.cz, P.rx * 1.1, P.rz * 1.1, P.rot)) return P.level
    let best = 1e9, y: number | null = null
    for (const R of [W.river, ...(W.streams ?? [])]) for (let i = 0; i < R.x.length; i++) {
      const d = (R.x[i] - x) ** 2 + (R.z[i] - z) ** 2
      if (d < best && d < (R.hw[i] * 1.6 + 6) ** 2) { best = d; y = R.y[i] }
    }
    return y
  }
  private readonly _wk: [number, number, number, number] = [0, 0, 0, 0]
  /** The water the car is in at (x, z) — as it's DRAWN: a lake's or a pond's own ground first (mapPrep.ts
   *  waterOwner — the desert lagoon's outer shallows lie past the mask's wet band: a car drove through them dry), then
   *  waterLevel. For what's felt as it happens (the splash, the drag, the tracks, the dust, where a tent can go);
   *  the seeded placement (camps, props, trees, the GPS) keeps waterLevel — every candidate it rejects shifts the
   *  rest, and the camps' ids are saved. */
  waterAt(x: number, z: number): number | null {
    const lk = this.lakeAt(x, z)
    if (lk !== null) return lk
    const lv = this.stillLevel(x, z)
    if (lv !== null && this.height(x, z) < lv) return lv
    // (… and a wetland's pool: real water since 2026-12-13 — the cars ford it, the placers keep off it)
    return this.waterLevel(x, z) ?? this.wetLevel(x, z)
  }

  /** How wet the land is now, 0 … 1 (the sky's uWet — main.ts sets it each frame): the mires grow in the rain. */
  wet = 0
  /** THE WETLAND'S ZONE at (x, z), 0 … 1 (mapPrep.wetlands — the box's mud R bilinear on its 4 m grid; out past it the
   *  world grid's A below WET_A): how far into a wetland, before the paint breaks it into water and islands. */
  wetZone(x: number, z: number): number {
    const g = this.meta.mask, n = g.n
    const fx = (x - g.origin) / g.step, fz = (z - g.origin) / g.step
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return this.play > this.half ? wetOfA(this.far.alpha(x, z)) : 0
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = (j * n + i) * 2, M = this.mud, r = n * 2
    return ((M[k] * (1 - u) + M[k + 2] * u) * (1 - v) + (M[k + r] * (1 - u) + M[k + r + 2] * u) * v) / 255
  }
  /** THE SEA's surface at (x, z) where it stands `above` (m) over the ground, else null (lakeland.ts; meta.sea, made by
   *  mapPrep.seaCut): its coast within 60 m — the land behind it is over its level, eased so (seaGround). wetLevel asks it
   *  first, so the tyres, the placers, the swimmer and the GPS take it as water. */
  seaLevel(x: number, z: number, above = 0.03): number | null {
    const S = this.meta.sea
    if (!S || x < SEA_BOX[0] || z < SEA_BOX[1] || z > SEA_BOX[3]) return null
    if (this.coarseHeight(x, z) > S.level + 2) return null
    if (this.height(x, z) > S.level - above || seaDist(x, z) < -60) return null
    return S.level
  }
  /** The wetland under (x, z) as the ground DRAWS it — the water [0] and its clay bank [1] (wet.ts wetShape, the
   *  terrain's own): 0 on dry land. */
  wetAt(x: number, z: number): [number, number] {
    return wetShape(x, z, this.wetZone(x, z), this._ws, Math.abs(x) < this.half && Math.abs(z) < this.half)
  }
  /** THE WETLAND'S WATER at (x, z): its surface's height where it stands `above` (m) over the ground, else null (dry land,
   *  a bank, a dried spot). The water AS DRAWN (2026-12-13): the level the sheet lies at, kept at its cells' corners —
   *  bilinear between, as the sheet; the tyres, the placers and the swimmer find it where it shows, to the centimetre. */
  wetLevel(x: number, z: number, above = 0.03): number | null {
    if (this.meta.sea && x > SEA_BOX[0]) { const s = this.seaLevel(x, z, above); if (s !== null) return s }
    const inB = Math.abs(x) < this.half && Math.abs(z) < this.half, A = inB ? this.wetLvBox : this.wetLvFar
    if (!A.mp) return null
    const G = inB ? this.inner : this.far, s = inB ? 2 : 1, cs = G.step * s, mp = A.mp
    const fx = (x - G.origin) / cs, fz = (z - G.origin) / cs
    if (!(fx >= 0 && fz >= 0 && fx < mp - 1 && fz < mp - 1)) return null
    const I = fx | 0, J = fz | 0
    const a = wetLvGet(A, I, J)
    if (a === WET_NONE) return null
    const b = wetLvGet(A, I + 1, J), c = wetLvGet(A, I, J + 1), d = wetLvGet(A, I + 1, J + 1)
    // (a cell of the sheet has a corner dug — over its level —, or no water: three corners from a neighbour's cells, the
    //  fourth too, never made a cell of its own)
    if (a === WET_NONE || b === WET_NONE || c === WET_NONE || d === WET_NONE || (a <= 0 && b <= 0 && c <= 0 && d <= 0)) return null
    const n = G.n, q = J * s * n + I * s, u = fx - I, v = fz - J
    const la = G.at(q) + a / 100, lb = G.at(q + s) + b / 100, lc = G.at(q + s * n) + c / 100, ld = G.at(q + s * n + s) + d / 100
    const L = (la * (1 - u) + lb * u) * (1 - v) + (lc * (1 - u) + ld * u) * v
    return L > this.height(x, z) + above ? L : null
  }
  /** (the pattern's pool at (x, z) — the zone as it is now: dryAround asks it of a dried spot) */
  private patternPool(x: number, z: number): boolean {
    const zone = this.wetZone(x, z)
    return zone >= 0.02 && wetDepth(wetV(x, z, zone, Math.abs(x) < this.half && Math.abs(z) < this.half)) > 0
  }
  private readonly _ws: [number, number] = [0, 0]
  /**
   * THE WETLANDS DRIED ROUND WHAT WAS PLACED AFTER THEM (World — 2026-12-12): the camps, the new sites, the Wardens' gardens and
   * walks are placed on the main thread after the map's worker made the wetlands, so the wetland is taken off their
   * ground here — within r, eased out over 30 m: the box's mud R (and its trail texture's B), the world grid's A. Once,
   * at load, before the ground and the grass first bake.
   */
  dryAround(discs: readonly (readonly [number, number, number])[]): number {
    const sm = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
    const g = this.meta.mask, mn = g.n, M = this.mud, ig = this.meta.inner, tn = ig.n, T = this.trailTex.image.data as Uint8Array
    const F = this.far, fn = F.n, nb = F.nb, ch = F.ch
    let dried = 0, box = false, out = false
    for (const [x, z, r] of discs) {
      const R = r + 30
      // the box: the mud R on its grid, then the trail texture's texels over it (read bilinear, as built)
      const i0 = Math.max(0, Math.floor((x - R - g.origin) / g.step)), i1 = Math.min(mn - 1, Math.ceil((x + R - g.origin) / g.step))
      const j0 = Math.max(0, Math.floor((z - R - g.origin) / g.step)), j1 = Math.min(mn - 1, Math.ceil((z + R - g.origin) / g.step))
      let hit = false
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = (j * mn + i) * 2
        if (!M[q]) continue
        const d = Math.hypot(g.origin + i * g.step - x, g.origin + j * g.step - z)
        if (d < R) { const v = Math.round(M[q] * sm(r, R, d)); if (v !== M[q]) { M[q] = v; hit = true; dried++ } }
      }
      if (hit) {
        box = true
        const a0 = Math.max(0, Math.floor((x - R - 8 - ig.origin) / ig.step)), a1 = Math.min(tn - 1, Math.ceil((x + R + 8 - ig.origin) / ig.step))
        const b0 = Math.max(0, Math.floor((z - R - 8 - ig.origin) / ig.step)), b1 = Math.min(tn - 1, Math.ceil((z + R + 8 - ig.origin) / ig.step))
        for (let j = b0; j <= b1; j++) {
          const fz = Math.min(mn - 1.001, Math.max(0, (ig.origin + j * ig.step - g.origin) / g.step)), mj = Math.floor(fz), v = fz - mj
          for (let i = a0; i <= a1; i++) {
            const fx = Math.min(mn - 1.001, Math.max(0, (ig.origin + i * ig.step - g.origin) / g.step)), mi = Math.floor(fx), u = fx - mi
            const a = (mj * mn + mi) * 2, b = a + mn * 2
            T[(j * tn + i) * 4 + 2] = Math.round((M[a] * (1 - u) + M[a + 2] * u) * (1 - v) + (M[b] * (1 - u) + M[b + 2] * u) * v)
          }
        }
      }
      // the outland: the world grid's A — its wetness eased off (a dried hollow green: its dryness 0)
      if (ch === 4) {
        const p0 = Math.max(0, Math.floor((x - R - F.origin) / F.step)), p1 = Math.min(fn - 1, Math.ceil((x + R - F.origin) / F.step))
        const q0 = Math.max(0, Math.floor((z - R - F.origin) / F.step)), q1 = Math.min(fn - 1, Math.ceil((z + R - F.origin) / F.step))
        for (let j = q0; j <= q1; j++) for (let i = p0; i <= p1; i++) {
          const k = (j * fn + i) * 4 + 3, w = wetOfA(nb[k] / 255)
          if (w <= 0) continue
          const d = Math.hypot(F.origin + i * F.step - x, F.origin + j * F.step - z)
          if (d >= R) continue
          nb[k] = Math.max(nb[k], Math.round(WET_A * (1 - w * sm(r, R, d)) * 255)); out = true; dried++
        }
      }
    }
    if (box) this.trailTex.needsUpdate = true
    if (out) F.normalTex.needsUpdate = true
    // THE WATER taken off them too (2026-12-13 — the pools are dug, real water in them: carveWetlands): the ground stays
    // as dug — what was placed stands on it — and a sheet's vertex where no pool is now is let down under it: a dried
    // spot by a camp is a grassy dip. (The discs bucketed on a 64 m grid: each vertex asks only its own cell's.)
    const B = new Map<number, (readonly [number, number, number])[]>(), key = (i: number, j: number) => i * 65536 + j
    for (const d of discs) {
      const R = d[2] + 30
      for (let j = Math.floor((d[1] - R) / 64); j <= Math.floor((d[1] + R) / 64); j++) for (let i = Math.floor((d[0] - R) / 64); i <= Math.floor((d[0] + R) / 64); i++) {
        const k = key(i, j), l = B.get(k)
        if (l) l.push(d); else B.set(k, [d])
      }
    }
    for (const S of this.wetSheets) {
      const P = S.pos
      for (let v = 0; v < P.length; v += 3) {
        const l = B.get(key(Math.floor(P[v] / 64), Math.floor(P[v + 2] / 64)))
        if (!l || !l.some((d) => (P[v] - d[0]) ** 2 + (P[v + 2] - d[1]) ** 2 < (d[2] + 30) ** 2)) continue
        if (this.patternPool(P[v], P[v + 2])) continue
        P[v + 1] -= 3; S.dep[v / 3] -= 3
        // (… and its level no more: the tyres, the placers find none there either)
        const inB = Math.abs(P[v]) < this.half && Math.abs(P[v + 2]) < this.half, A = inB ? this.wetLvBox : this.wetLvFar
        if (!A.mp) continue
        const G = inB ? this.inner : this.far, cs = G.step * (inB ? 2 : 1), mp = A.mp
        const I = Math.round((P[v] - G.origin) / cs), J = Math.round((P[v + 2] - G.origin) / cs)
        if (I >= 0 && J >= 0 && I < mp && J < mp) { const b = A.idx[(J >> 5) * ((mp + 31) >> 5) + (I >> 5)]; if (b >= 0) A.data[b * 1024 + (J & 31) * 32 + (I & 31)] = WET_NONE }
      }
    }
    return dried
  }
  /** THE WETLANDS' WATER LEFT HANGING (2026-12-20 — the user's pictures by Heron Ridge Tower: a pool's water and its clay
   *  bank high in the air over a hillside): the pools were dug and their water laid as the map was prepared; what shapes
   *  the ground at load after that — the ledges' terraces, the ways' cuts (ocrop.ts) — lowered the ground under some. Where
   *  a sheet stands more than its own depth + 0.75 m over the ground as drawn, that place is dried whole (dryAround: its
   *  water, its teal and its clay gone, a grassy dip left), and any vertex still hanging let down. Returns the places. */
  dryHanging(): number {
    const cells = new Map<number, [number, number]>()
    for (const S of this.wetSheets) {
      const P = S.pos
      for (let v = 0; v < P.length; v += 3) {
        if (P[v + 1] - this.height(P[v], P[v + 2]) - Math.max(0, S.dep[v / 3]) <= 0.75) continue
        const k = Math.floor(P[v] / 24) * 65536 + Math.floor(P[v + 2] / 24)
        if (!cells.has(k)) cells.set(k, [P[v], P[v + 2]])
      }
    }
    if (!cells.size) return 0
    this.dryAround([...cells.values()].map(([x, z]) => [x, z, 24] as const))
    for (const S of this.wetSheets) {
      const P = S.pos
      for (let v = 0; v < P.length; v += 3) {
        const over = P[v + 1] - this.height(P[v], P[v + 2]) - Math.max(0, S.dep[v / 3])
        if (over > 0.75) { P[v + 1] -= over + 3; S.dep[v / 3] -= over + 3 }
      }
    }
    return cells.size
  }
  /** (Places, Sites — the seeded placers: the box's mud as it was, meta.placeMud — bilinear, as mudAt read it) */
  placeMudAt(x: number, z: number): number {
    const P = this.meta.placeMud, g = this.meta.mask, n = g.n
    const fx = (x - g.origin) / g.step, fz = (z - g.origin) / g.step
    if (!P || fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return P ? 0 : this.mudAt(x, z)
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i
    return ((P[k] * (1 - u) + P[k + 1] * u) * (1 - v) + (P[k + n] * (1 - u) + P[k + n + 1] * u) * v) / 255
  }
  /** In a wetland's water or on its clay bank — no tree, bush, flower, stick or crate stands there. */
  drowned(x: number, z: number): boolean { return this.wetAt(x, z)[1] > 0.5 || this.wetLevel(x, z, -0.2) !== null }   // (the clay, or the water as drawn — and 20 cm up its shore)
  /** MUD at (x, z), 0 … 1 — what the tyres feel (Vehicle: the grip, the sinking, the car's coat): since 2026-12-12 THE
   *  WETLANDS' (the brown marsh, the mud holes, the bog's mud and the outland's mires gone): their water 0.7, their
   *  clay bank 0.4; in the rain the bank wetter. */
  mudAt(x: number, z: number): number {
    // (shallow water over silt: a 4 × 4 wades it, a road car's driven wheels dig in — wetdrive.mjs. The water AS DRAWN
    //  — wetLevel —, full past 8 cm; the clay bank by the pattern, as the ground paints it)
    const L = this.meta.sea && this.seaLevel(x, z, 0) !== null ? null : this.wetLevel(x, z, 0)   // (the sea's floor firm: sand and shingle, no silt)
    // (GREYWATER MARSH — 2026-12-17, the user: "cars can travel and wont sink": its 0.3–0.5 m over a FIRM bed — a soft
    //  silt a third of what it was: every car wades it, slower, a few cm down)
    const water = L === null ? 0 : 0.25 * Math.min(1, (L - this.height(x, z)) / 0.08)
    const w = this.wetAt(x, z)
    // (GREYWATER MARSH — 2026-12-17, the user's picture: "mostly wet muddy place … if tire is 30 cm then 5 cm will go under":
    //  all its ground soft wet mud, the tyres ~5 cm down in it — Vehicle.surfaceAt out.sink — and its ruts deep, TyreTracks)
    return Math.max(water, w[1] > 0 ? w[1] * (0.4 + 0.15 * this.wet) : 0, 0.4 * marshK(x, z))   // (the marsh: ~5 cm down, never held fast — the user: "dont stuck the car too much")
  }


  readonly meta: MapMeta

  /** Load a world's map (`leaf`: the terrain's finest patch, m — its height pyramid comes with it): fetched and
   *  prepared in the map loader's worker (mapLoad.worker.ts), the arrays handed over without a copy. */
  /** THE MAP PREPARED ON THE TITLE SCREEN (2026-11-28, the loading pass — src/main.ts preload): its files fetched and
   *  worked in the worker while the player looks at the title; PLAY takes the one already made (or under way). */
  static preload(base: string, leaf: number): void {
    if (preloaded?.key === `${base}|${leaf}`) return
    preloaded = { key: `${base}|${leaf}`, p: MapData.fresh(base, leaf) }
    preloaded.p.catch(() => { preloaded = null })
  }
  static async load(base: string, leaf: number, onProgress?: (f: number) => void): Promise<MapData> {
    if (preloaded?.key === `${base}|${leaf}`) { const p = preloaded.p; preloaded = null; onProgress?.(0.5); try { return await p } catch { /* (made again below) */ } }
    return MapData.fresh(base, leaf, onProgress)
  }
  private static async fresh(base: string, leaf: number, onProgress?: (f: number) => void): Promise<MapData> {
    const w = (loader ??= new Worker(new URL('./mapLoad.worker.ts', import.meta.url), { type: 'module' }))
    const id = ++loads
    const p = await new Promise<PreparedMap>((resolve, reject) => {
      const on = (e: MessageEvent) => {
        if (e.data.id !== id) return
        if (e.data.progress !== undefined) { onProgress?.(e.data.progress); return }
        w.removeEventListener('message', on)
        if (e.data.error) reject(new Error(e.data.error))
        else resolve(e.data.map as PreparedMap)
      }
      w.addEventListener('message', on)
      w.postMessage({ id, base, leaf, ways: WAYS_ON, whole: outlandOn(), courts: gameParams().get('courts') !== '0', vales: gameParams().get('vales') !== '0', banks: gameParams().get('banks') !== '0', sculpt: gameParams().get('sculpt') === '1',   /* (2026-11-17, the user: "make it exactly the same" as the valley — the lowlands' mesas and terraces are none of the valley's: off; ?sculpt=1 brings them back — the knolls are the valley's shape, mapPrep.sculptKnolls) */ knolls: gameParams().get('knolls') !== '0', rough: gameParams().get('orough') !== '0', orock: gameParams().get('orock2') !== '0', cliffs: LOOK === 1 && gameParams().get('cliffs') === '1', peaks: LOOK === 1 && gameParams().get('peaks') !== '0', soften: gameParams().get('soften') !== '0', walls: gameParams().get('walls') !== '1', paths: gameParams().get('paths') !== '0', beds: gameParams().get('beds') !== '0', joins: gameParams().get('joins') !== '0', isle: gameParams().get('isle') !== '0', mounds: gameParams().get('mounds') !== '0', outcrops: gameParams().get('outcrops') !== '0', landdry: gameParams().get('landdry') !== '0', wet: gameParams().get('wet') !== '0', sea: gameParams().get('sea') !== '0', terraces: gameParams().get('terraces') === '1', tech: gameParams().get('tech') !== '0', towerramp: gameParams().get('towerramp') !== '0', reroute: gameParams().get('reroute') !== '0', roll: gameParams().get('roll') !== '0', wetriver: gameParams().get('wetriver') !== '0', rgrade: gameParams().get('rgrade') !== '0', grove: gameParams().get('grove') !== '0' && gameParams().get('grovepools') !== '0', crown: gameParams().get('knollpad') !== '0', bluff: gameParams().get('bluff') !== '0', cache: gameParams().get('prepcache') !== '0' })   // (?courts=0: no sunken courts cut — the A/B; ?cliffs=1: the hills stepped into strata again — OFF since 2026-11-13, the user: "the terrain rises and we show rock texture, but we use a pattern of 'm' or zigzag — remove any patterns like that": the strata's wandering bands were that pattern, on both grids)
    })
    return new MapData(p)
  }

  /** Inside the playable box's 2 m grid (with a cell of margin). */
  inBox(x: number, z: number): boolean {
    const e = this.half - this.inner.step
    return x > -e && x < e && z > -e && z < e
  }

  /** Ground height (m) — the box's 2 m grid inside it, the world's 16 m grid outside (they agree at the rim). */
  height(x: number, z: number): number {
    if (this.inBox(x, z)) return this.inner.sample(x, z)
    const h = this.far.sample(x, z)
    if (!OCROP_ON) return h
    // (the outland's rock raised into outcrops — ocrop.ts, as the drawn ground's terrainHeight: read as the drawn
    //  ground holds it — its value at the 2 m lattice's corners, where the terrain's vertices and the physics'
    //  heightfields take it, bilinear between: as the valley's outcrops, baked into its 2 m grid, are read)
    const fh = this.farHalf, fx = (x + fh) * 0.5, fz = (z + fh) * 0.5, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
    // (the 2 m cell lies in one 8 m texel cell of the rock, B — both lattices on farHalf: its four texels read once;
    //  none over OCROP_LO, no outcrop at any corner)
    const f = this.far, n = f.n, ti = Math.min(n - 2, i >> 2), tj = Math.min(n - 2, j >> 2), a = (tj * n + ti) * 4 + 2, N = f.nb
    if (f.ch !== 4) return h
    const t00 = N[a], t10 = N[a + 4], t01 = N[a + n * 4], t11 = N[a + n * 4 + 4], lo = OCROP_LO * 255
    if (t00 <= lo && t10 <= lo && t01 <= lo && t11 <= lo && !ledgeNear(x - 2, z - 2, x + 2, z + 2)) return h   // (… nor a ledge — ocrop.ts LEDGES)
    const c = this.ocChunk(i >> 5, j >> 5, true)
    if (c === null) return h
    if (c === undefined) {
      // (a lone read — the placers' wide scans: the four corners worked out, no chunk made for them)
      const sx = (i & 3) * 0.25, sz = (j & 3) * 0.25, x0 = i * 2 - fh, z0 = j * 2 - fh
      const k = (p: number, q: number, cx: number, cz: number) => {
        const b = ((t00 * (1 - p) + t10 * p) * (1 - q) + (t01 * (1 - p) + t11 * p) * q) / 255
        return ocropG(cx, cz, b > OCROP_LO ? ocropW(b) : 0, this.farAt)
      }
      return h + (k(sx, sz, x0, z0) * (1 - u) + k(sx + 0.25, sz, x0 + 2, z0) * u) * (1 - v) + (k(sx, sz + 0.25, x0, z0 + 2) * (1 - u) + k(sx + 0.25, sz + 0.25, x0 + 2, z0 + 2) * u) * v
    }
    const o = (j & 31) * 33 + (i & 31)
    return h + (c[o] * (1 - u) + c[o + 1] * u) * (1 - v) + (c[o + 33] * (1 - u) + c[o + 34] * u) * v
  }
  /** The ground WITHOUT the outland's outcrops (ocrop.ts): for what reads the land at large — the chart, the mask's
   *  altitude — and no finer than its 8 m grid: their 2 m of rock would only cost it the cache (MapData.ocChunk). */
  coarseHeight(x: number, z: number): number { return this.inBox(x, z) ? this.inner.sample(x, z) : this.far.sample(x, z) }
  /** The outcrops' rise at the 2 m lattice's point (i, j) — (i · 2 − farHalf, j · 2 − farHalf). */
  ocropAt(i: number, j: number): number {
    if (!OCROP_ON) return 0
    const c = this.ocChunk(i >> 5, j >> 5)
    return c === null ? 0 : c[(j & 31) * 33 + (i & 31)]
  }
  /** THE OUTCROPS CACHED (2026-12-08): their rise on the 2 m lattice a 64 m chunk at a time (33 × 33 — its last row
   *  and column the next's first, so a cell's four corners are one chunk's), null where no rock is near — made when
   *  asked for again and again (~0.1 ms), the oldest dropped past 768 (3.3 MB). height() then 0.25 µs, not 2.4, out there. */
  private ocChunk(ci: number, cj: number, lazy: true): Float32Array | null | undefined
  private ocChunk(ci: number, cj: number): Float32Array | null
  private ocChunk(ci: number, cj: number, lazy = false): Float32Array | null | undefined {
    const key = ci * 8192 + cj, had = this.ocChunks.get(key)
    if (had !== undefined) return had
    // (LAZY — height(): made the 48th time it's asked — a chunk is 1 089 points, a lone read 4; the placers' wide scans' reads made 210 000 chunks of a load, 10 s)
    if (lazy) {
      const m = this.ocMiss, n = (m.get(key) ?? 0) + 1
      if (n < 48) { if (m.size > 65536) m.clear(); m.set(key, n); return undefined }
      m.delete(key)
    }
    const fh = this.farHalf, x0 = ci * 64 - fh, z0 = cj * 64 - fh, f = this.far
    // (any rock: the 8 m texels over it — the chunks lie on them, so the bilinear rock's highest is at one)
    let any = false
    for (let z = z0; z <= z0 + 64 && !any; z += 8) for (let x = x0; x <= x0 + 64; x += 8) if (f.blue(x, z) > OCROP_LO) { any = true; break }
    const led = ledgeNear(x0, z0, x0 + 64, z0 + 64)
    if (led) any = true
    let c: Float32Array | null = null
    if (any) {
      c = new Float32Array(33 * 33)
      // (by its 8 m texel cells — 4 × 4 points each, the last row and column the next cell's first: B bilinear in each)
      const n = f.n, N = f.nb, lo = OCROP_LO * 255, ti0 = ci * 8, tj0 = cj * 8
      for (let jj = 0; jj < 33; jj++) {
        const tj = Math.min(n - 2, tj0 + Math.min(7, jj >> 2)), q = (jj - (tj - tj0) * 4) * 0.25, z = z0 + jj * 2
        for (let ii = 0; ii < 33; ii++) {
          const ti = Math.min(n - 2, ti0 + Math.min(7, ii >> 2)), p = (ii - (ti - ti0) * 4) * 0.25, a = (tj * n + ti) * 4 + 2
          const t00 = N[a], t10 = N[a + 4], t01 = N[a + n * 4], t11 = N[a + n * 4 + 4]
          if (t00 <= lo && t10 <= lo && t01 <= lo && t11 <= lo && !led) continue
          const b = ((t00 * (1 - p) + t10 * p) * (1 - q) + (t01 * (1 - p) + t11 * p) * q) / 255
          if (b > OCROP_LO || led) c[jj * 33 + ii] = ocropG(x0 + ii * 2, z, b > OCROP_LO ? ocropW(b) : 0, this.farAt)
        }
      }
    }
    if (this.ocChunks.size >= 768) this.ocChunks.delete(this.ocChunks.keys().next().value as number)
    this.ocChunks.set(key, c)
    return c
  }
  private readonly ocChunks = new Map<number, Float32Array | null>()
  /** (the world grid's own height — the ledges step it: ocrop.ts ocropG) */
  private readonly farAt = (x: number, z: number): number => this.far.sample(x, z)
  /** NO OUTCROPS WITHIN r of (x, z) — a place planned after the map's preparation (Wardens.ts: a town): the rock (B)
   *  let down under the paint's bare rock there (as by a way — mapPrep.outcropRock), eased back over 14 m; the chunks
   *  over it forgotten, the texture sent again. Before anything stands there: the plan's own pieces read height() after. */
  keepOutcrops(x: number, z: number, r: number): void {
    const f = this.far
    if (!OCROP_ON || f.ch !== 4) return
    const n = f.n, N = f.nb, WAY = 51, R = r + 14, sm = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
    const i0 = Math.max(0, Math.floor((x - R - f.origin) / f.step)), i1 = Math.min(n - 1, Math.ceil((x + R - f.origin) / f.step))
    const j0 = Math.max(0, Math.floor((z - R - f.origin) / f.step)), j1 = Math.min(n - 1, Math.ceil((z + R - f.origin) / f.step))
    let changed = false
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = (j * n + i) * 4 + 2, b = N[a]
      if (b <= WAY) continue
      const d = Math.hypot(f.origin + i * f.step - x, f.origin + j * f.step - z)
      if (d >= R) continue
      N[a] = Math.round(WAY + (b - WAY) * sm(r, R, d)); changed = true
    }
    if (!changed) return
    const fh = this.farHalf
    for (let cj = Math.floor((z - R - 8 + fh) / 64); cj <= Math.floor((z + R + 8 + fh) / 64); cj++) for (let ci = Math.floor((x - R - 8 + fh) / 64); ci <= Math.floor((x + R + 8 + fh) / 64); ci++) { this.ocChunks.delete(ci * 8192 + cj); this.ocMiss.delete(ci * 8192 + cj) }
    f.normalTex.needsUpdate = true
  }
  private readonly ocMiss = new Map<number, number>()
  /** Whether the outland's outcrops rise anywhere in x0 … x0 + size, z0 … z0 + size (the rock read on its 8 m grid) —
   *  the physics' tiles there take 2 m cells. */
  outcropsIn(x0: number, z0: number, size: number): boolean {
    if (!OCROP_ON) return false
    if (ledgeNear(x0 - 8, z0 - 8, x0 + size + 8, z0 + size + 8)) return true
    for (let z = z0 - 8; z <= z0 + size + 8; z += 8) for (let x = x0 - 8; x <= x0 + size + 8; x += 8) if (!this.inBox(x, z) && this.far.blue(x, z) > OCROP_LO) return true
    return false
  }

  /** THE GROUND AS IT'S DRAWN (2026-12-07 — the user: "that thing near the car", a dark crescent cut into a mound
   *  beside a wheel): Terrain.ts's patches are 2 m cells of flat triangles, split along alternating diagonals
   *  ((i + j) odd: the anti-diagonal), their corners height() — inside a cell the bilinear height() lies up to tens of
   *  cm off them where the ground curves hard (a mound's edge, a cut), and a sheet laid on height() went under the
   *  drawn ground there. For what's laid ON the ground (the contact shadows, the strips' marks): this, the triangles'
   *  own height — exact at the finest level, where they're close enough to be seen. Four height() reads. */
  /** height() at the 2 m lattice's point (i, j) — (x, z) — read straight: the box's grid, or the world's and the outcrops'
   *  cached rise (2026-12-08: the cars' contact shadows ask ~300 corners a frame — four full height() reads each). */
  private latticeHeight(i: number, j: number, x: number, z: number): number {
    return this.inBox(x, z) ? this.inner.sample(x, z) : this.far.sample(x, z) + this.ocropAt(i, j)
  }
  drawnHeight(x: number, z: number): number {
    const fh = this.farHalf, fx = (x + fh) * 0.5, fz = (z + fh) * 0.5
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, x0 = i * 2 - fh, z0 = j * 2 - fh
    const h00 = this.latticeHeight(i, j, x0, z0), h10 = this.latticeHeight(i + 1, j, x0 + 2, z0), h01 = this.latticeHeight(i, j + 1, x0, z0 + 2), h11 = this.latticeHeight(i + 1, j + 1, x0 + 2, z0 + 2)
    if ((i + j) & 1) return tx + tz <= 1 ? h00 + (h10 - h00) * tx + (h01 - h00) * tz : h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz)
    return tx >= tz ? h00 + (h10 - h00) * tx + (h11 - h10) * tz : h00 + (h01 - h00) * tz + (h11 - h01) * tx
  }

  /** Coarse distance fields (4 m cells over the box, m, capped — mapPrep.ts): to the nearest TRACK centre line
   *  (≤ 48 m) and to the RIVER / lake shore (≤ 80 m) — the woods, bushes and boulders line the tracks and the banks. */
  private readonly trackFar: Float32Array
  private readonly riverFar: Float32Array
  private readonly farN: number

  /** The bridge deck under (x, z): its top (m), or null off every bridge (the tyres, the dust). */
  bridgeAt(x: number, z: number): number | null {
    for (const b of this.meta.bridges ?? []) {
      const dx = b.x1 - b.x0, dz = b.z1 - b.z0, L2 = dx * dx + dz * dz
      const t = ((x - b.x0) * dx + (z - b.z0) * dz) / L2
      if (t < -0.02 || t > 1.02) continue
      const ox = x - b.x0 - t * dx, oz = z - b.z0 - t * dz
      if (ox * ox + oz * oz <= (b.w * 0.5 + 0.3) ** 2) return deckY(b, t)
    }
    return null
  }
  /** Distance (m, ≤ 48) to the nearest track centre line. */
  trackDist(x: number, z: number): number {
    const i = Math.round((x + this.half) / 4), j = Math.round((z + this.half) / 4)
    return i < 0 || j < 0 || i >= this.farN || j >= this.farN ? 48 : this.trackFar![j * this.farN + i]
  }
  /** Distance (m, ≤ 80) to the river's centre line / the lake's and the ponds' shores. */
  riverDist(x: number, z: number): number {
    const i = Math.round((x + this.half) / 4), j = Math.round((z + this.half) / 4)
    return i < 0 || j < 0 || i >= this.farN || j >= this.farN ? 80 : this.riverFar![j * this.farN + i]
  }

  /** Distance (m, ≤ 8) from x, z to the nearest dirt track's centre line (8 outside the box). */
  trailDist(x: number, z: number): number {
    const g = this.inner
    const i = Math.round((x - g.origin) / g.step), j = Math.round((z - g.origin) / g.step)
    if (i < 0 || j < 0 || i >= g.n || j >= g.n) return 8
    return ((this.trailTex.image.data as Uint8Array)[(j * g.n + i) * 4] / 255) * 8
  }

  /** An outland LAKE's level at (x, z) where its water lies over the ground (meta.outland.lakes), else null. */
  lakeAt(x: number, z: number): number | null {
    for (const L of this.meta.outland?.lakes ?? []) if (nearLake(L, x, z) && lakeOff(L, x, z) < L.r && this.height(x, z) < L.level) return L.level
    return null
  }
  /** ON THE LAKE'S ISLAND or its bank (isle.ts — 2026-12-04): the placers that kept off the lake keep off it, so no
   *  tree, bush, stone, place or site anywhere else moves (they draw from one stream). False with ?isle=0. */
  onIsle(x: number, z: number): boolean {
    this._isle ??= gameParams().get('isle') !== '0' && !!isleOf(this.meta.id)
    return this._isle && onIsle(this.meta.id, x, z)
  }
  private _isle: boolean | undefined

  /** In an outland lake at (x, z) on ground at y, or within `over` m of height above its water (the wet shore)? */
  lakeShore(x: number, z: number, y: number, over: number): boolean {
    for (const L of this.meta.outland?.lakes ?? []) if (y < L.level + over && nearLake(L, x, z) && lakeOff(L, x, z) < L.r) return true
    return false
  }

  /** Metres from x, z to the nearest OUTLAND ROAD's edge (negative on it; +ROAD_REACH and beyond: far from any) — the
   *  field read bilinear, as the ground paints it. */
  roadEdge(x: number, z: number): number {
    const n = this.roadN
    if (this.roadHalf <= 1) return ROAD_REACH
    const fx = (x + this.roadHalf) / ROAD_STEP - 0.5, fz = (z + this.roadHalf) / ROAD_STEP - 0.5
    if (fx < 0 || fz < 0 || fx > n - 1.001 || fz > n - 1.001) return ROAD_REACH
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = (j * n + i) * 2, R = this.road, b = a + n * 2
    return (((R[a] * (1 - u) + R[a + 2] * u) * (1 - v) + (R[b] * (1 - u) + R[b + 2] * u) * v) / 255) * 2 * ROAD_REACH - ROAD_REACH
  }
  /** Metres from x, z to the nearest NARROW WAY's centre line (paths.ts — PATH_REACH and beyond: none near): the field
   *  read as the ground reads it (pathCentreAt). */
  pathCentre(x: number, z: number): number { return this.roadHalf <= 1 ? PATH_REACH : pathCentreAt(this.road, this.roadN, this.roadHalf, ROAD_STEP, x, z) }
  /** … and to its EDGE (negative on it). */
  pathEdge(x: number, z: number): number { return this.pathCentre(x, z) - PATH_HW }
  /** MORE NARROW WAYS, made after the map (Wardens.ts: a town's alleys): into meta.paths and the field — the texture
   *  sent again (once, at the load). */
  addPaths(lines: [number, number][][], kind: PathKind, to: string): void {
    if (!lines.length || this.roadHalf <= 1 || gameParams().get('paths') === '0') return
    const P = (this.meta.paths ??= { hw: PATH_HW, lines: [], kind: [], to: [] })
    for (const L of lines) { P.lines.push(L); P.kind.push(kind); P.to.push(to) }
    pathField(this.road, this.roadN, this.roadHalf, ROAD_STEP, lines)
    this.roadTex.needsUpdate = true
  }
  /** MORE ROADS, made after the map (roadjoin.ts: the dead ends joined): into meta.outland.trails (the GPS routes over
   *  them) and the road field's R (the ground paints them, the grass and the woods keep off) — the same signed distance
   *  to the edge mapPrep.ts roadField writes; the texture sent again. */
  addRoads(lines: [number, number][][]): void {
    if (!lines.length || this.roadHalf <= 1) return
    const T = (this.meta.outland!.trails ??= { hw: this.roadHW, lines: [] })
    T.lines.push(...lines)
    const n = this.roadN, half = this.roadHalf, hw = this.roadHW, R = hw + ROAD_REACH, tex = this.road
    for (const L of lines) for (let k = 0; k + 1 < L.length; k++) {
      const ax = L[k][0], az = L[k][1], dx = L[k + 1][0] - ax, dz = L[k + 1][1] - az, l2 = dx * dx + dz * dz || 1e-9
      const i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - R + half) / ROAD_STEP)), i1 = Math.min(n - 1, Math.floor((Math.max(ax, ax + dx) + R + half) / ROAD_STEP))
      const j0 = Math.max(0, Math.floor((Math.min(az, az + dz) - R + half) / ROAD_STEP)), j1 = Math.min(n - 1, Math.floor((Math.max(az, az + dz) + R + half) / ROAD_STEP))
      for (let j = j0; j <= j1; j++) {
        const z = -half + (j + 0.5) * ROAD_STEP
        for (let i = i0; i <= i1; i++) {
          const x = -half + (i + 0.5) * ROAD_STEP
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), ex = x - ax - t * dx, ez = z - az - t * dz
          const v = Math.round(Math.max(0, Math.min(1, (Math.sqrt(ex * ex + ez * ez) - hw + ROAD_REACH) / (2 * ROAD_REACH))) * 255)
          if (v < tex[(j * n + i) * 2]) tex[(j * n + i) * 2] = v
        }
      }
    }
    this.roadTex.needsUpdate = true
  }
  /** Metres from x, z to the nearest track's or road's EDGE, either kind (negative on it): what the tyres, the dust
   *  and the woods ask. (`trailDist` stays the box's tracks alone: the box's own placement reads it.) */
  wayEdge(x: number, z: number): number { return Math.min(this.trailDist(x, z) - this.meta.trails.hw, this.roadEdge(x, z), this.pathEdge(x, z)) }

  /** THE OUTLAND'S GROUND at x, z — the CPU's copy of Terrain.ts outlandMask (rock — with its bare patches —, dryness,
   *  wet 0, forest; 0..1 each): what the ground paints out there, from the same noise read the same way (noiseTex
   *  samplePaint) and the world grid's normals. The boulder field's stony bed is left out (Rocks.ts has its own). */
  outlandMaskAt(x: number, z: number, out: [number, number, number, number]): [number, number, number, number] {
    const big = samplePaint(x / 389 + 0.37, z / 389 + 0.59, this._pb), mid = samplePaint(x / 71, z / 71, this._pm)
    const steep = this.far.steep(x, z), h = this.coarseHeight(x, z), sm = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
    let rock = Math.min(1, sm(0.1, 0.24, steep + (big[2] - 0.5) * 0.12) + sm(700, 1100, h) * sm(0.04, 0.14, steep))
    let forest = sm(0.52, 0.62, big[0] + mid[1] * 0.25) * (1 - sm(560, 820, h + (mid[0] - 0.5) * 160))
    if (OBARE) {
      // (the rock map read bilinear on the world grid, its edge broken by the paint noise — as Terrain.ts outlandBare)
      const c = this.far.blue(x, z)
      this.bareRaw = c + (mid[1] - 0.5) * 0.3 + (mid[2] - 0.5) * 0.15
      const bare = sm(OBARE_T, OBARE_T + 0.12, this.bareRaw)
      rock = Math.max(rock, bare); forest *= 1 - bare
    }
    // (the dryness by the land — mapPrep.outlandDryness, the world grid's normals' A; ?landdry=0 the noise's)
    out[0] = rock; const fa = this.far.alpha(x, z)
    out[1] = LANDDRY ? sm(0.44, 0.56, dryOfA(fa)) : sm(0.525, 0.645, big[1]); out[2] = wetOfA(fa); out[3] = forest
    return out
  }
  /** (the last outlandMaskAt's bare-patch field before its threshold — OBARE_T: a patch's edge; Rocks.ts stands
   *  the outcrops by it) */
  bareRaw = 0
  private readonly _pb: [number, number, number, number] = [0, 0, 0, 0]
  private readonly _pm: [number, number, number, number] = [0, 0, 0, 0]

  /** On the outland's bare caps / ledges (mapPrep.outlandRock), as outlandMaskAt's rock would say over `over`? — the
   *  rock map read first: where it's under the threshold less the edge's noise (most of the land) the answer is no,
   *  without the full mask (the woods ask it for every tree). */
  onOutlandRock(x: number, z: number, over: number): boolean {
    // (… and gentle enough that the slope's own rock can't reach it either: steep < 0.04 — outlandMask's terms are 0)
    if ((!OBARE || this.far.blue(x, z) < OBARE_T - 0.23) && this.far.steep(x, z) < 0.04) return false
    return this.outlandMaskAt(x, z, this._om)[0] > over
  }
  private readonly _om: [number, number, number, number] = [0, 0, 0, 0]

  /** THE ROCK THE GROUND SHOWS at x, z in the box (0..1 — 2026-12-15, the user: "no tree should be on rock"): its mask,
   *  handed over to the outland's across its last ~300 m as Terrain.ts boxRim does — whichever of the two could show
   *  there with the hand-over's noise (±70 m) either way, so nothing stands on rock however it falls. `rockMax`: the
   *  box's own read already made (placeMask's [0]). Deep in the box: that alone. */
  rockShown(x: number, z: number, rockMax: number): number {
    const d = Math.max(Math.abs(x), Math.abs(z)), h = this.half
    if (d < h - 370) return rockMax
    const sm = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
    return Math.max(rockMax * (1 - sm(h - 230, h - 10, d)), this.outlandMaskAt(x, z, this._om)[0] * sm(h - 370, h - 150, d))
  }

  /** The box's mask at x, z (0..1 each: rock, dryness, wet, forest), nearest 4 m cell; zeros outside the box. */
  /** THE MASK AS THE PLACERS READ IT (Rocks, Trees, Bushes, Places, Sites, Groves, Clutter): maskAt's, but over the
   *  lake's island (isle.ts) the LAKE'S cells as they were — the placers draw from one stream and a branch taken on a
   *  mask value before a draw (the outcrops' "none on the rock" skip) moved every stone, tree and bush after it on the
   *  whole map (2026-12-04: 38 000 trees). Placed as the lake it was, nothing in the valley moves. (2026-12-05: the start's
   *  mounds by the shore too — meta.keptMask, a patch each.) */
  placeMask(x: number, z: number, out: [number, number, number, number]): [number, number, number, number] {
    for (const L of this.meta.keptMask ?? []) {
      const g = this.meta.mask, i = Math.round((x - g.origin) / g.step) - L.i0, j = Math.round((z - g.origin) / g.step) - L.j0
      if (i >= 0 && j >= 0 && i < L.w && j < L.h) {
        const k = (j * L.w + i) * 4
        out[0] = L.d[k] / 255; out[1] = L.d[k + 1] / 255; out[2] = L.d[k + 2] / 255; out[3] = L.d[k + 3] / 255
        return this.oldDry(x, z, out)
      }
    }
    return this.oldDry(x, z, this.maskAt(x, z, out))
  }
  /** (placeMask's) the dryness as terrain.py made it — mapPrep.landDryness made the mask's again by the land */
  private oldDry(x: number, z: number, out: [number, number, number, number]): [number, number, number, number] {
    const D = this.meta.placeDry
    if (!D) return out
    const g = this.meta.mask, i = Math.round((x - g.origin) / g.step), j = Math.round((z - g.origin) / g.step)
    if (i >= 0 && j >= 0 && i < g.n && j < g.n) out[1] = D[j * g.n + i] / 255
    return out
  }

  maskAt(x: number, z: number, out: [number, number, number, number]): [number, number, number, number] {
    const g = this.meta.mask
    const i = Math.round((x - g.origin) / g.step), j = Math.round((z - g.origin) / g.step)
    if (i < 0 || j < 0 || i >= g.n || j >= g.n) { out[0] = out[1] = out[2] = out[3] = 0; return out }
    const k = (j * g.n + i) * 4
    out[0] = this.mask[k] / 255; out[1] = this.mask[k + 1] / 255; out[2] = this.mask[k + 2] / 255; out[3] = this.mask[k + 3] / 255
    return out
  }
}
