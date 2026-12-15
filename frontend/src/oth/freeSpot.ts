/**
 * A FREE PLACE TO SET A CAR DOWN, anywhere on the map (2026-12-15 — the user: "wherever they spawn in co-op make sure
 * all spawn at a free space, not inside a tree or rock, just on a free space with proper distance with other players —
 * wherever they spawn in the whole map; do a proper algorithm for that").
 *
 * What went wrong before it: a newcomer tried a short list of places round the host (7 m beside, 12 m behind…), each
 * from its own first — and on a hillside road, where most of them are too steep, three arriving at once all went on to
 * the one that would do. None sees another before it chooses, so "is someone there?" can't be the test that keeps two
 * players apart: the places themselves must be DIFFERENT ONES.
 *
 * THE STANDING PLACES — fixed in the world (not round the host, not round a car), the same in every game, any two of
 * them PITCH (8 m) apart or more — two cars of the garage's longest, turned any way, stand ≥ 2 m apart on neighbours:
 *   · ALONG EVERY ROAD of the map (the tracks, the outland's roads, the joins — the map's own lines, in their order):
 *     a place every 8 m of its length, facing along it — a convoy's. Where two roads meet or run side by side, the
 *     later road's places nearer than 8 m to one already laid are left out;
 *   · A LATTICE over the rest: triangles 8 m a side, turned a little off the map's axes; its points nearer than 8 m
 *     to a road's place left out (the road's own stand there).
 *   (The lattice alone was tried first: on a road along a hillside — a shelf 7–9 m wide, where hosts mostly are — a
 *   player's own points on it came a median 22 m off, one in ten past 50 m. A road's own places: 8–32 m, in line.)
 * EACH PLAYER'S OWN — every place has one of four numbers (a road's: its count along the road, mod 4; the lattice's:
 * (i + 2 j) mod 4), and a player tries only the places of their own (the server's `bay`, 0–3: no two in a room share
 * one — world.rs). So two players are never given one place, whoever comes when, whatever each has loaded or seen,
 * wherever each one's search is centred — a newcomer by a host who is driving, one left at the start, one moved out
 * of another's way a second later.
 * THE SEARCH — a player's own places within `reach` of where they're wanted, the nearest first (a height apart counted
 * double: on the host's level, not down the bank; a road's place counted three quarters: in line on the road rather
 * than on its verge), the first that is
 *   · on the playable land, `min` m or more from the middle (whoever stands there — the host — may not be seen yet);
 *   · DRY under the whole car (a point every 0.7 m of its box: no lake, river, brook or wetland);
 *   · GENTLE under the whole car (≤ 0.3 over 3 m, all round — a car left alone holds on it; `tooSteep` of 2026-12-11);
 *   · clear of every TREE (the car's circle and 0.4 m);
 *   · REACHED from the middle in a line with no water and no cliff in it (never the far bank, the gorge's other side)
 *     — or along the road the middle is on;
 *   · `gap` m or more, box to box, from every car, plane and walker that is seen;
 *   · off the circles a car parked on would set off (a garage's, a pump's — `keepOff`);
 *   · with its box in NOTHING SOLID — a rock, a wall, a place's box, a wreck, a trunk (`solid`: the physics' own
 *     query, what's near made solid first) — asked last, of the few that passed the rest.
 * None gentle within reach: the nearest a little steeper (≤ 0.42, the same measure) — a car that may creep rather
 * than one left where it is. None at all within 90 m (a mountainside): the same out to 250 m. Null: nowhere (the
 * caller leaves the car where it stands).
 *
 * Costs nothing a frame: the roads' places made once, when first asked (a few ms); a search — when a car is set down:
 * a join, a spread — the map's own lookups.
 * `tests/freespot.test.ts` (npm run test:spot): the lattice's distances and numbers, the search on made-up ground;
 * `scripts/harness/spotmap.mjs`: the whole map — a host stood at hundreds of places, the three places found checked
 * with the game's own queries; `coophost.mjs` 1b–1d: real players arriving at once.
 */

/** A footprint in plan: a circle (r), or a box when it has a heading (h — 0 faces −z) and its half width / length. */
export type Foot = { x: number; z: number; r: number; h?: number; hx?: number; hz?: number }

/** How far apart two footprints are — box to box along the axes that part them (each box's own two), else circle to
 *  circle; below 0: they overlap. */
export function footGap(a: Foot, b: Foot): number {
  if (a.h === undefined || b.h === undefined) return Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r
  const dx = b.x - a.x, dz = b.z - a.z
  let best = -Infinity
  // (a box's half size along axis u: its across axis (cos h, −sin h) and its along axis (−sin h, −cos h) — forward
  //  is −z at heading 0)
  const proj = (f: Foot, ux: number, uz: number) => Math.abs(ux * Math.cos(f.h!) - uz * Math.sin(f.h!)) * f.hx! + Math.abs(ux * Math.sin(f.h!) + uz * Math.cos(f.h!)) * f.hz!
  for (const h of [a.h, b.h])
    for (const [ux, uz] of [[Math.cos(h), -Math.sin(h)], [-Math.sin(h), -Math.cos(h)]]) best = Math.max(best, Math.abs(dx * ux + dz * uz) - proj(a, ux, uz) - proj(b, ux, uz))
  return best
}

/** The least distance between two standing places (m) — the lattice's side, a road's step: the garage's longest car
 *  is 5.06 m by ~2.2, a circle 5.5 m across round its box. */
export const PITCH = 8
/** How many players' own sets the places are dealt into (a room's bays: world.rs MAX_ROOM). */
export const SETS = 4
const TURN = 0.3   // (rad, ~17°: off the map's axes)
const A1X = Math.cos(TURN) * PITCH, A1Z = Math.sin(TURN) * PITCH
const A2X = Math.cos(TURN + Math.PI / 3) * PITCH, A2Z = Math.sin(TURN + Math.PI / 3) * PITCH
const DET = A1X * A2Z - A1Z * A2X
const mod = (n: number) => ((n % SETS) + SETS) % SETS

/** A standing place: where, whose (0 … 3), and — a road's — the way the road runs there (a heading; its reverse too). */
export interface Place { x: number; z: number; set: number; along?: number; /** (a road's) which road */ line?: number }
/** Which player's the lattice's point (i, j) is. */
export const setOf = (i: number, j: number): number => mod(i + 2 * j)

/** THE MAP'S STANDING PLACES (the file's head): made once from its roads' lines, asked round a point. */
export class StandingPlaces {
  /** the roads' places kept, and their index under 8 m cells */
  readonly road: Place[] = []
  private readonly cells = new Map<number, number[]>()
  private static key(i: number, j: number): number { return (i + 32768) * 65536 + (j + 32768) }

  /** `roads`: every road's centre line ([x, z] …), in the map's own order (the same in every game). */
  constructor(roads: readonly (readonly (readonly [number, number])[])[] = []) {
    roads.forEach((L, line) => {
      // (walked from half a step in: a place wherever nothing laid — this road's last, round its own hairpin, another
      //  road's — is within PITCH in a straight line; on a straight that's every 8 m, round a bend a little more of
      //  the road. Its count along the road its set.)
      let from = PITCH / 2, run = 0, n = 0
      for (let k = 0; k + 1 < L.length; k++) {
        const ax = L[k][0], az = L[k][1], dx = L[k + 1][0] - ax, dz = L[k + 1][1] - az, len = Math.hypot(dx, dz)
        if (len < 1e-6) continue
        for (let at = Math.max(from, run); at <= run + len; at += 0.25) {
          const t = (at - run) / len, x = ax + dx * t, z = az + dz * t
          if (this.roadWithin(x, z, PITCH)) continue
          const c = StandingPlaces.key(Math.floor(x / PITCH), Math.floor(z / PITCH)), a = this.cells.get(c)
          if (a) a.push(this.road.length); else this.cells.set(c, [this.road.length])
          // (heading 0 faces −z: the way (dx, dz) runs)
          this.road.push({ x, z, set: mod(n++), along: Math.atan2(-dx, -dz), line })
          // (nothing nearer than PITCH along it is PITCH away in a line: on from there, less the step's own rounding)
          at += PITCH - 0.5
          from = at
        }
        run += len
      }
    })
  }
  /** a road's place within r (≤ PITCH) of (x, z)? */
  private roadWithin(x: number, z: number, r: number): boolean {
    const ci = Math.floor(x / PITCH), cj = Math.floor(z / PITCH)
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const a = this.cells.get(StandingPlaces.key(i, j))
      if (a) for (const n of a) { const p = this.road[n]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true }
    }
    return false
  }
  /** The places within `reach` of (x, z) — all of them, or one player's (`set`, 0 … 3). */
  near(x: number, z: number, reach: number, set = -1): Place[] {
    const out: Place[] = [], want = set < 0 ? -1 : mod(set), r2 = reach * reach
    // the roads'
    const c0 = Math.floor((x - reach) / PITCH), c1 = Math.floor((x + reach) / PITCH), d0 = Math.floor((z - reach) / PITCH), d1 = Math.floor((z + reach) / PITCH)
    if (this.road.length) for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) {
      const a = this.cells.get(StandingPlaces.key(i, j))
      if (a) for (const n of a) { const p = this.road[n]; if ((want < 0 || p.set === want) && (p.x - x) ** 2 + (p.z - z) ** 2 <= r2) out.push(p) }
    }
    // the lattice's ((x, z) in its own two numbers, and how many rows either way cover the reach)
    const ci = (x * A2Z - z * A2X) / DET, cj = (z * A1X - x * A1Z) / DET, n = Math.ceil(reach / (PITCH * 0.866)) + 1
    for (let j = Math.floor(cj) - n; j <= Math.ceil(cj) + n; j++) for (let i = Math.floor(ci) - n; i <= Math.ceil(ci) + n; i++) {
      const s = setOf(i, j)
      if (want >= 0 && s !== want) continue
      const px = i * A1X + j * A2X, pz = i * A1Z + j * A2Z
      if ((px - x) ** 2 + (pz - z) ** 2 <= r2 && !this.roadWithin(px, pz, PITCH)) out.push({ x: px, z: pz, set: s })
    }
    return out
  }
}

/** What the search asks of the world (main.ts gives the game's; the tests a made-up one). */
export interface SpotWorld {
  /** the map's standing places */
  places: StandingPlaces
  /** the playable land's half size (m): nothing set down within 60 m of its edge */
  play: number
  height(x: number, z: number): number
  /** open water or a wetland's there */
  wet(x: number, z: number): boolean
  /** a tree stands within r m */
  tree(x: number, z: number, r: number): boolean
  /** a car's box there (facing h, half width hx, half length hz), and the room it wants round it, meets something solid
   *  — a rock, a wall, a trunk, a deck over it */
  solid(x: number, z: number, h: number, hx: number, hz: number): boolean
  /** (optional) not here whatever else: a garage's or a pump's circle */
  keepOff?(x: number, z: number): boolean
}
export interface SpotAsk {
  /** where the car is wanted — the host's place, the start, where it stands now — and the way it will face */
  x: number; z: number; heading: number
  /** the car's half width and half length */
  hx: number; hz: number
  /** whose places: the player's bay (0 … 3) */
  set: number
  /** everyone seen: cars and planes as boxes, walkers as circles */
  others: Foot[]
  /** how far out to look (m) — not given: 90, then 250 */
  reach?: number
  /** no nearer the middle than this (m) — 8: whoever stands there may not be seen yet; 0 when it's our own place */
  min?: number
  /** the least distance from anyone, box to box (m) — 2 */
  gap?: number
}
export interface Spot { x: number; z: number; /** the way to face: the asked heading, or along the road nearest it */ heading: number; /** m from where it was wanted */ d: number; /** only the steeper ground would do */ steep: boolean; /** a road's place */ road: boolean }

/** over 3 m all round, the ground's rise or fall a metre (the worst of eight ways) */
const slopeAt = (W: SpotWorld, x: number, z: number): number => {
  const h0 = W.height(x, z), r = 3
  let s = 0
  for (let a = 0; a < 8; a++) s = Math.max(s, Math.abs(W.height(x + Math.cos(a * Math.PI / 4) * r, z + Math.sin(a * Math.PI / 4) * r) - h0) / r)
  return s
}
/** GENTLE: a car left alone holds (measured 2026-12-11: held on 0.36, slid on 0.39) */
export const GENTLE = 0.3
/** the most allowed when nothing gentle is near — the same measure: a car may creep on it, never tumble */
export const STEEPER = 0.42

/** The search (the file's head): within 90 m — and, nothing there (a mountainside), within 250. */
export function freeSpot(W: SpotWorld, ask: SpotAsk): Spot | null {
  if (ask.reach !== undefined) return search(W, ask, ask.reach)
  return search(W, ask, 90) ?? search(W, ask, 250, 90)
}
function search(W: SpotWorld, ask: SpotAsk, reach: number, past = 0): Spot | null {
  const min = Math.max(ask.min ?? PITCH, past), gap = ask.gap ?? 2
  const { hx, hz } = ask, R = Math.hypot(hx, hz), lim = W.play - 60
  const y0 = W.height(ask.x, ask.z)
  // (the road we're wanted on, if any: its places are reached along it — over its bridge, round its bend)
  let on = -1, onD = 10
  for (const p of W.places.near(ask.x, ask.z, 10)) if (p.line !== undefined) { const d = Math.hypot(p.x - ask.x, p.z - ask.z); if (d < onD) { onD = d; on = p.line } }
  const cand = W.places.near(ask.x, ask.z, reach, ask.set)
    .map((p) => {
      const d = Math.hypot(p.x - ask.x, p.z - ask.z), y = W.height(p.x, p.z)
      // (a road's place: along the road, the way nearer the asked heading)
      const h = p.along === undefined ? ask.heading : Math.cos(p.along - ask.heading) >= 0 ? p.along : p.along + Math.PI
      return { x: p.x, z: p.z, h, d, road: p.along !== undefined, same: p.line !== undefined && p.line === on, cost: (p.along === undefined ? d : d * 0.75) + 2 * Math.abs(y - y0) }
    })
    .filter((p) => p.d >= min && Math.abs(p.x) <= lim && Math.abs(p.z) <= lim)
    .sort((a, b) => a.cost - b.cost || a.x - b.x || a.z - b.z)
  type Cand = (typeof cand)[number]
  /** 0: no; 1: gentle; 2: only by the steeper rule */
  const ground = (p: Cand): number => {
    if (W.wet(p.x, p.z)) return 0
    // (under the whole box, a little grown — a point every 0.7 m of it: a brook is narrow; across (cos h, −sin h),
    //  along (−sin h, −cos h))
    const cs = Math.cos(p.h), sn = Math.sin(p.h), ex = hx + 0.3, ez = hz + 0.3
    for (let a = -2; a <= 2; a++) for (let b = -4; b <= 4; b++) if ((a || b) && W.wet(p.x + (a / 2) * ex * cs - (b / 4) * ez * sn, p.z - (a / 2) * ex * sn - (b / 4) * ez * cs)) return 0
    if (W.keepOff?.(p.x, p.z)) return 0
    const s = slopeAt(W, p.x, p.z)
    if (s > STEEPER) return 0
    const kind = s > GENTLE ? 2 : 1
    if (W.tree(p.x, p.z, R + 0.4)) return 0
    // (the way there from the middle: no water in it, no cliff — a rise or drop of more than 0.8 a metre, 2 m at a
    //  time; a place on the road we're wanted on is reached along it — round its bend, over its bridge)
    if (p.d > 2 && !p.same) {
      const n = Math.ceil(p.d / 2), step = p.d / n
      let py = y0
      for (let k = 1; k <= n; k++) {
        const t = k / n, lx = ask.x + (p.x - ask.x) * t, lz = ask.z + (p.z - ask.z) * t
        if (k < n && W.wet(lx, lz)) return 0
        const y = W.height(lx, lz)
        if (Math.abs(y - py) > 0.8 * step + 0.2) return 0
        py = y
      }
    }
    const me: Foot = { x: p.x, z: p.z, r: R, h: p.h, hx, hz }
    for (const o of ask.others) if (footGap(me, o) < (o.h === undefined ? Math.min(gap, 1.5) : gap)) return 0
    return kind
  }
  const found = (p: Cand, steep: boolean): Spot => ({ x: p.x, z: p.z, heading: p.h, d: p.d, steep, road: p.road })
  const later: Cand[] = []
  for (const p of cand) {
    const k = ground(p)
    if (k === 2) later.push(p)
    if (k === 1 && !W.solid(p.x, p.z, p.h, hx, hz)) return found(p, false)
  }
  for (const p of later) if (!W.solid(p.x, p.z, p.h, hx, hz)) return found(p, true)
  return null
}
