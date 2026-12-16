import { type Account, ApiError, enterWorld, socketUrl } from './api'
import { type Ent, FLAG_TELEPORT, Kind, poseFrame, readPoses } from './pose'
import { Udp } from './Udp'
import { TAXI, type Claim, decodeEv, encodeIntent, type Ev, type Intent, type Inv, type Loose, type Piece, type PlayerView, type Pond, type Stroke, type WireWeapon, type WireZone, type WorldInfo, type DentKind, type SkySet, type RopeState, type Why, type HankWire } from './wire'
import { urlParams } from '../devtools'

/**
 * A CO-OP SESSION — one world's WebSocket (backend/README.md): the world as the server says it is (players, claims and
 * their guards, pieces, loose piles, ponds, our hands and trailer), the other players' poses smoothed for drawing, and
 * our intents with their answers. Everything binary (wire.ts, pose.ts).
 *
 * THE SMOOTHING: each remote entity keeps its last poses BY THE SENDER'S OWN CLOCK (each pose carries it — pose.ts;
 * counted here in ticks of 50 ms); each player is drawn on their own clock, a little behind — between two poses it has,
 * so a late frame or a far player's 5 Hz never shows as a jump; past its last pose it carries on a little (≤ 3 ticks),
 * then holds. Their clock is ours less the smallest delay seen (creeping back up slowly, so one lucky frame or a
 * drifting clock doesn't hold it wrong); how far behind is THEIR poses' spacing and how late they've been arriving
 * (`Clock`): 30 a second near — ~75 ms (2026-12-03; 20 and ~110 ms before) —, 5 a second far — ~400 ms.
 * (Till 2026-11-24 the poses were placed on the server's tick they were passed on in: at 20 a second each way,
 * unsynchronised, two of a player's poses fell in one tick — the first lost — and none in the next, a stutter at the
 * rate itself; far players were mostly extrapolated and held — scripts/harness/syncplay.mjs.)
 */
export const TICK_MS = 50
const NET_JIT = typeof location !== 'undefined' ? Number(urlParams().get('netjit') ?? 0) || 0 : 0
const NET_LOSS = typeof location !== 'undefined' ? Number(urlParams().get('netloss') ?? 0) || 0 : 0
/** A RIDE AS SAID: "wrecker_<id>" — driving a wrecker, their own car <id> left standing (its paint the ride's); else the car */
export const rideOf = (car: string, paint: string): { car: string; paint: string; own: string; ownPaint: string } =>
  car.startsWith('wrecker_') ? { car: 'wrecker', paint: '', own: car.slice(8), ownPaint: paint } : { car, paint, own: '', ownPaint: '' }
const INTERP = 2
const KEEP = 16

export interface Sample { tick: number; p: [number, number, number]; q: [number, number, number, number]; kind: Kind; flags: number }

/** One remote entity's poses. */
export class Track {
  readonly s: Sample[] = []
  /** THE TICK IT STOPPED COMING (their parked car taken back as they got in, their plane boarded): it's drawn till
   *  the drawn time reaches it — 2026-12-03: deleted the moment the packet came, while they were still drawn on foot
   *  ~100 ms behind, their car blinked out of the world and popped back as they were drawn in it. */
  end = Infinity
  /** Drawn at tick `t`: some pose, and `t` short of its end. */
  live(t: number): boolean { return this.s.length > 0 && t < this.end }
  /** NO SNAP BACK (2026-12-13): carried on past its last pose and then told where it really was, the step between is
   *  eased out (ERR_MS) instead of drawn at once — rubber-banding. The last drawn place and tick, and the error left. */
  private lp: [number, number, number] | null = null
  private lt = 0
  private extra = false
  private readonly err: [number, number, number] = [0, 0, 0]
  add(x: Sample): void {
    this.end = Infinity
    if (x.flags & FLAG_TELEPORT) { this.s.length = 0; this.lp = null; this.err[0] = this.err[1] = this.err[2] = 0 }
    const last = this.s[this.s.length - 1]
    if (last && x.tick <= last.tick) { this.s[this.s.length - 1] = x; return }
    this.s.push(x)
    if (this.s.length > KEEP) this.s.shift()
  }
  get last(): Sample | undefined { return this.s[this.s.length - 1] }
  /** Where it is at server tick `t` (fractional): out.p, out.q; the speed (m/s) along the way. */
  at(t: number, out: { p: [number, number, number]; q: [number, number, number, number]; speed: number; kind: Kind }): void {
    const s = this.s
    const n = s.length
    if (!n) return
    let i = n - 1
    while (i > 0 && s[i].tick > t) i--
    const a = s[i], b = s[Math.min(i + 1, n - 1)]
    out.kind = a.kind
    if (b === a || b.tick === a.tick) {
      // (past the last pose: carried on along the last step for up to 3 ticks, then held — not across a change of what
      //  they're on: off the bike, the walker beside it is 2 m from its seat in a tick, and carried on it was drawn 4.5 m
      //  past them and held there till their next pose, a second on — syncplay.mjs, 2026-11-24)
      const prev = n > 1 ? s[n - 2] : null
      const dt = prev ? a.tick - prev.tick : 0
      const k = prev && prev.kind === a.kind && dt > 0 && dt <= 8 ? Math.min(3, Math.max(0, t - a.tick)) / dt : 0
      for (let j = 0; j < 3; j++) out.p[j] = a.p[j] + (prev ? (a.p[j] - prev.p[j]) * k : 0)
      for (let j = 0; j < 4; j++) out.q[j] = a.q[j]
      out.speed = this.speedTo(n - 1)
      this.smooth(t, out.p, t > a.tick)
      return
    }
    const f = Math.min(1, Math.max(0, (t - a.tick) / (b.tick - a.tick)))
    for (let j = 0; j < 3; j++) out.p[j] = a.p[j] + (b.p[j] - a.p[j]) * f
    slerp(a.q, b.q, f, out.q)
    out.speed = this.speedTo(Math.min(i + 1, n - 1))
    this.smooth(t, out.p, false)
  }
  private smooth(t: number, p: [number, number, number], extra: boolean): void {
    const e = this.err, lp = this.lp
    // (back between poses after carrying on: what was drawn less where it is now, if a slip and not a jump)
    if (lp && this.extra && !extra && t >= this.lt) {
      const dx = lp[0] - p[0], dy = lp[1] - p[1], dz = lp[2] - p[2]
      if (dx * dx + dy * dy + dz * dz < 16) { e[0] = dx; e[1] = dy; e[2] = dz } else e[0] = e[1] = e[2] = 0
    } else if (t > this.lt) { const k = Math.exp((-(t - this.lt) * TICK_MS) / ERR_MS); e[0] *= k; e[1] *= k; e[2] *= k }
    p[0] += e[0]; p[1] += e[1]; p[2] += e[2]
    if (t !== this.lt || !lp) { (this.lp ??= [0, 0, 0]); this.lp[0] = p[0]; this.lp[1] = p[1]; this.lp[2] = p[2]; this.lt = t; this.extra = extra }
  }
  /** THE SPEED arriving at pose `i` (m/s, flat): over the last SPEED_SPAN ticks at least — 2026-11-28: from one pose to
   *  the next it swung 0 → 6 m/s with a car all but stopped (a pose's place is its physics' last step, a frame's
   *  clock: a step's 16 ms in a 50 ms gap; two poses a few ms apart), and a passenger was told "wait for the car to
   *  stop" by a car standing still — and the wheels and the walkers' stride shook with it. */
  private speedTo(i: number): number {
    const s = this.s, b = s[i]
    let k = i - 1
    while (k > 0 && b.tick - s[k].tick < SPEED_SPAN) k--
    if (k < 0 || s[k].kind !== b.kind) return 0
    const dt = b.tick - s[k].tick
    return dt > 0.5 ? Math.hypot(b.p[0] - s[k].p[0], b.p[2] - s[k].p[2]) / (dt * TICK_MS / 1000) : 0
  }
}
/** (ticks) the least time a remote's speed is measured over — 200 ms. */
const SPEED_SPAN = 4
/** (ms) the time a step back to the true place is eased over — Track.smooth */
const ERR_MS = 120

function slerp(a: number[], b: number[], t: number, out: number[]): void {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const s = d < 0 ? -1 : 1
  d = Math.abs(d)
  let ka = 1 - t, kb = t * s
  if (d < 0.9995) {
    const th = Math.acos(d), sn = Math.sin(th)
    ka = Math.sin((1 - t) * th) / sn
    kb = (Math.sin(t * th) / sn) * s
  }
  let len = 0
  for (let j = 0; j < 4; j++) { out[j] = a[j] * ka + b[j] * kb; len += out[j] * out[j] }
  len = Math.sqrt(len) || 1
  for (let j = 0; j < 4; j++) out[j] /= len
}

/** A REMOTE PLAYER'S CLOCK (ms): their last pose's time, unwrapped from its 16 bits (`base`, `last16`); ours less
 *  theirs, the smallest seen (`off`); their poses' spacing (`gap`) and how much later than the quickest they've been
 *  arriving (`late`, a decaying worst); how far behind they're drawn (`delay`, eased to gap + late). */
export interface Clock { base: number; last16: number; off: number; gap: number; late: number; delay: number
  /** THE OFFSET DRAWN BY (ms): eased to `off` at no more than OFF_EASE ms a second — 2026-12-13, the user: "cars stuck for a split
   *  second then move forward then stuck" as a passenger: `off` crept up 6 ms a second and fell back AT ONCE when a quicker
   *  frame came — the drawn time leapt forward tens of ms (a metre and more at speed), often past the last pose: held. */
  use: number
  /** (s) how long we've had their clock */
  age?: number }
/** `?net=old` (the A/B — syncplay.mjs, the server with OVERHILL_FLUSHES=1): the poses as they were till 2026-12-03 */
export const OLD_NET = typeof location !== 'undefined' && urlParams().get('net') === 'old'
/** A player's poses' spacing as sent (Coop.ts SEND_EVERY — 30 a second) */
const POSE_MS = OLD_NET ? 50 : 1000 / 30
/** THE LEAST any player is drawn behind (ms): their poses' spacing + how late they come + 15 is the delay; never under
 *  this. 70 till 2026-12-03 (poses 20 a second, the server passing them on 20 times a second); now 30 and 60. */
const MIN_DELAY = OLD_NET ? 70 : 70
/** (ms a second) how fast the offset drawn by follows the measured one: a 2 % time warp at most, never seen */
const OFF_EASE = 20
/** (ms a second) how fast the delay grows (the drawn time slowed to 90 %: no hold) and shrinks (sped to 105 %) */
const DELAY_UP = 100, DELAY_DOWN = 50
const newClock = (): Clock => ({ base: 0, last16: -1, off: NaN, gap: POSE_MS, late: POSE_MS, delay: TICK_MS * INTERP, use: NaN })

/** (`car`: the garage car they drive — the `ride` event; '' until they've said: the main car is drawn; `clock`: their
 *  poses' own time)
 *  THE FIGHT (docs/WEAPONS.md): what's in their hands; their health; down (till the server's `up`). */
export interface Remote {
  sid: number; id: string; name: string; colour: string; car: string; tracks: Map<number, Track>; clock: Clock
  /** Their car's paint as their garage has it ("#rrggbb"; '' — the car's own) — the `ride` event: every screen alike. */
  paint: string
  /** THE CAR THEY LEFT STANDING while they drive a wrecker ('' none) and its paint — told as the ride "wrecker_<id>"
   *  (2026-12-13: no new message, the server unchanged); drawn where their parked slot says (Remotes.ts) */
  own?: string; ownPaint?: string
  /** (the ride as they said it — `car` / `paint` / `own` are what's DRAWN: driving another's car, that car — Session.recar) */
  rideCar?: string; ridePaint?: string
  weapon: WireWeapon; hp: number; down: boolean
  /** What they WEAR of what the events have earned them (docs/events/REWARDS.md): a title's id ('' none), their gear. */
  title: string; gear: string[]
  /** Their TOW ROPE as last told (Tow.ts): null — on its drum; `at` when it was told (performance.now: the reel's
   *  length run on between their word). */
  rope: { state: RopeState; to: number; point: number; len: number; reel: boolean; x: number; y: number; z: number; at: number } | null
  /** Their PLANE's damage (Plane.ts PDMG bits — the `pdmg` event; 0 whole). */
  pdmg: number
  /** THEIR WRECKER'S LIFT as last told (Wrecker.ts — the `lift` event): null — none (folded, or not in one). */
  lift?: Lift | null
}
/** A wrecker's lift (the `lift` event — docs/WRECKER.md): 0 folded, 1 down, 2 up with a car on it — player `to`'s (its
 *  `end`: 0 the front, 1 the back), or `to` 0 with `car`: the driver's own car (`paint`); `ext` / `wing` in cm. */
export interface Lift { state: number; to: number; end: number; ext: number; wing: number; car: string; paint: string }

/** A player's colour (their car's paint, their name tag, their flag) — from their id, the same on every screen. */
export const COLOURS = ['#c8462d', '#2f7fb8', '#d9a227', '#3f9a5b', '#8e4fb0', '#d26f9a', '#2aa6a1', '#e07b2f', '#6b7fd1', '#9fb83a', '#b84a4a', '#4f6f8f']
export function colourOf(id: string): string {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return COLOURS[(h >>> 0) % COLOURS.length]
}

/** Why a connection ended for good — no use trying again (the server's words: another tab took over, it's full). */
const FATAL = /somewhere else|full|solo|code first|no such world|unknown player|has ended|kicked|too many messages/i

export class Session {
  readonly world: WorldInfo
  /** Us — our session id is the server's for this connection: a new one after a reconnect. */
  me: PlayerView
  inv: Inv
  /** THE PASSENGERS (2026-11-28): player sid → the car (its player's sid) and the seat they're in (1 front passenger,
   *  2 back left, 3 back right). Ours too. */
  readonly seats = new Map<number, { to: number; seat: number }>()
  /** RECONNECTING (2026-11-28 — GTA's: the line drops, the game tries again on its own): why, while it tries; '' else.
   *  `epoch`: one more on each welcome after the first — everything drawn of the others made again (Remotes). */
  reconnecting = ''
  epoch = 0
  /** (while a reconnect's state is brought in) the events told are the difference, not news: no toasts. */
  resyncing = false
  /** THE SESSION'S HOST (the server's `host`: the world's owner while in, else who's been in longest) — only they set
   *  the hour and the weather; 0 till told. */
  host = 0
  get isHost(): boolean { return this.host === 0 || this.host === this.me.sid }
  private ws: WebSocket
  private tries = 0
  readonly remotes = new Map<number, Remote>()
  readonly claims = new Map<string, Claim>()
  readonly guards = new Map<string, boolean>()
  readonly pieces = new Map<string, Piece>()
  readonly drops = new Map<string, Loose>()
  readonly ponds = new Map<string, Pond>()
  /** Each claim's GROUND EDITS (the server's cells on the box's 2 m grid): `i * 4096 + j` → the height's change (cm). */
  readonly cells = new Map<string, Map<number, number>>()
  /** Each claim's PAVING, its strokes in order. */
  readonly paint = new Map<string, Stroke[]>()
  /** The trees felled (by their index in the map's tree list) — where each stood. */
  readonly stumps = new Map<number, { x: number; z: number }>()
  /** The rocks and scrap worked (by key, "rock:<i>" / "scrap:<place>"): what's left in each. */
  readonly nodes = new Map<string, number>()
  /** OUR health (the server owns it: its `health` events), and down till its `up`. */
  hp = 100
  down = false
  /** The round trip (ms), from the pings. */
  rtt = 0
  /** The world's hour and weather as last told (sky.rs) — joining, it comes right after the welcome. */
  sky: Extract<Ev, { t: 'sky' }> | null = null
  /** Our BAY at the start (0 … 3 — the server's, right after the welcome): a new game's car parks there (start.ts). */
  bay = 0
  /** THE CREW'S SURVEY as the room had it when we came (and again after a reconnect) — it comes right after the
   *  welcome too; what's explored after that comes as `seen` / `unlock`. */
  crew: Extract<Ev, { t: 'survey' }> | null = null
  /** Bytes in / out (the HUD's debug line). */
  bytesIn = 0
  /** (?netjit: a held frame let through) */
  private jitPass = false
  bytesOut = 0
  private readonly listeners = new Set<(e: Ev) => void>()
  private readonly pending = new Map<number, { ok: () => void; fail: (msg: string) => void }>()
  private req = 1
  private tickOff = NaN
  private pingT = 0
  closed = false
  /** Why the connection ended (shown to the player). */
  onClose: ((why: string) => void) | null = null

  private setCells(claim: string, list: [number, number, number][]): void {
    const m = this.cells.get(claim) ?? new Map<number, number>()
    for (const [i, j, d] of list) { if (d) m.set(i * 4096 + j, d); else m.delete(i * 4096 + j) }
    this.cells.set(claim, m)
  }

  /** THE POSES OVER UDP (Udp.ts): a data channel beside the socket — the poses on it while it's live, on the socket
   *  the moment it isn't. Only pose frames are taken from it. */
  readonly udp: Udp

  private constructor(ws: WebSocket, w: Extract<Ev, { t: 'welcome' }>, private readonly account: Account) {
    this.ws = ws
    this.udp = new Udp(account, w.world.id, (b) => { if (b[0] === 2) this.message(b) })
    this.world = w.world
    this.me = w.you
    this.inv = w.inv
    for (const p of w.state.players) if (p.sid !== w.you.sid) this.addPlayer(p.sid, p.id, p.name)
    for (const c of w.state.claims) this.claims.set(c.id, c)
    for (const [id, on] of w.state.guards) this.guards.set(id, on)
    for (const p of w.state.pieces) this.pieces.set(p.id, p)
    for (const d of w.state.drops) this.drops.set(d.id, d)
    for (const p of w.state.ponds) this.ponds.set(p.id, p)
    for (const [id, list] of w.state.cells) this.setCells(id, list)
    for (const [id, list] of w.state.paint) this.paint.set(id, [...list])
    for (const t of w.state.stumps) this.stumps.set(t.tree, { x: t.x, z: t.z })
    for (const n of w.state.nodes) this.nodes.set(n.key, n.left)
    this.listen(ws)
  }

  private listen(ws: WebSocket): void {
    ws.onmessage = (m) => this.message(new Uint8Array(m.data as ArrayBuffer))
    ws.onclose = (e) => this.ended(e.reason || 'The connection to the server was lost')
  }

  /** A world's socket, open, and its welcome (rejects: the server's reason). */
  private static open(a: Account, world: string): Promise<{ ws: WebSocket; w: Extract<Ev, { t: 'welcome' }>; early: Uint8Array[] }> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(socketUrl(world, a))
      ws.binaryType = 'arraybuffer'
      const t = setTimeout(() => { ws.close(); reject(new Error("The server didn't answer")) }, 10000)
      ws.onmessage = (m) => {
        const b = new Uint8Array(m.data as ArrayBuffer), e = decodeEv(b)
        if (e?.t !== 'welcome') return
        clearTimeout(t)
        // (what comes right after the welcome — the sky, each one's car — kept till the session listens)
        const early: Uint8Array[] = []
        ws.onmessage = (m2) => early.push(new Uint8Array(m2.data as ArrayBuffer))
        resolve({ ws, w: e, early })
      }
      ws.onclose = (e) => { clearTimeout(t); reject(new Error(e.reason || "Can't reach the server")) }
    })
  }

  /** Into world `world` (resolves on the server's welcome). */
  static async connect(a: Account, world: string): Promise<Session> {
    const { ws, w, early } = await Session.open(a, world)
    const s = new Session(ws, w, a)
    for (const b of early) s.message(b)
    s.udp.start()
    return s
  }

  on(f: (e: Ev) => void): () => void {
    this.listeners.add(f)
    return () => this.listeners.delete(f)
  }

  /** An intent; resolves when the server takes it, rejects with its reason (for the player's screen). */
  ask(m: Intent): Promise<void> {
    if (this.closed) return Promise.reject(new Error('Not connected'))
    const req = this.req++
    return new Promise((ok, fail) => {
      this.pending.set(req, { ok, fail: (msg) => fail(new Error(msg)) })
      this.send(encodeIntent(m, req))
    })
  }

  /** Our pose (pose.ts) — main.ts's co-op step, 30 a second while moving — with our clock now: over UDP while its
   *  channel is live, else on the socket. `sure`: one that must arrive, and before what we say next (a jump — the
   *  server would take the poses after it for a car going too fast; one an intent is judged by): the socket. */
  sendPose(ents: Ent[], sure = false): void {
    const b = new Uint8Array(poseFrame(ents, performance.now()))
    if (!sure && this.udp.send(b)) { this.bytesOut += b.length; return }
    this.send(b)
  }

  private send(b: Uint8Array<ArrayBuffer>): void {
    if (this.ws.readyState !== WebSocket.OPEN) return
    this.ws.send(b)
    this.bytesOut += b.length
  }

  /** The server's tick now (fractional), as best we know it. */
  serverTick(now = performance.now()): number {
    return Number.isNaN(this.tickOff) ? 0 : now / TICK_MS - this.tickOff
  }

  /** The tick to draw the others at (the server's clock — a player without a clock of their own yet). */
  drawTick(now = performance.now()): number {
    return this.serverTick(now) - INTERP
  }
  /** The tick (on THEIR clock, fractional) to draw player r at now. */
  drawTickOf(r: Remote, now = performance.now()): number {
    const c = r.clock
    return Number.isNaN(c.off) ? this.drawTick(now) : (now - (Number.isNaN(c.use) ? c.off : c.use) - c.delay) / TICK_MS
  }

  /** Once a frame: the pings; each player's clock crept and their delay eased. */
  update(dt: number): void {
    this.udp.update(dt)
    for (const r of this.remotes.values()) {
      const c = r.clock
      if (Number.isNaN(c.off)) continue
      c.off += dt * 6 // (6 ms a second: the smallest delay seen let go of slowly)
      // (the offset drawn by: eased, never a jump — OFF_EASE)
      // (the first 2 s of their clock — the joining frames came late, the offset still settling: followed at once; after
      //  that eased, quicker the farther off — a time constant of 2 s, never slower than OFF_EASE)
      c.age = (c.age ?? 0) + dt
      if (Number.isNaN(c.use) || c.age < 2) c.use = c.off
      else { const d = c.off - c.use, r = Math.max(OFF_EASE, Math.abs(d) * 0.5) * dt; c.use += Math.max(-r, Math.min(r, d)) }
      // (how late they've come, let go of over ~2.3 s (half), not ~1.4: a Wi-Fi hiccup every few seconds starved the buffer each
      //  time it had shrunk back — 2026-12-13)
      c.late *= Math.exp(-dt * 0.3)
      // (drawn by `use` under `off`: that much nearer the last pose — added to the buffer)
      const want = Math.max(MIN_DELAY, Math.min(300, c.gap + c.late + 15 + Math.max(0, c.off - c.use)))
      // (eased — up quicker than down: a change in delay is the others played a little slower or quicker, never a jump)
      c.delay += Math.max(-dt * DELAY_DOWN, Math.min(dt * DELAY_UP, want - c.delay))
    }
    if ((this.pingT -= dt) <= 0) {
      this.pingT = 2
      this.send(encodeIntent({ t: 'ping', n: Math.floor(performance.now() * 10) % 2 ** 32 }))
    }
  }

  close(): void {
    this.closed = true
    this.reconnecting = ''
    this.udp.dispose()
    this.ws.onclose = null
    this.ws.close()
  }

  /** FOUND TOGETHER: a region unlocked (`what` 0) or a place found (1) — the others get it too (main.ts). */
  unlock(what: 0 | 1, id: number): void {
    if (!this.closed) this.send(encodeIntent({ t: 'unlock', what, id }))
  }
  /** LAND EXPLORED (Survey.ts): the cells we've just passed that the crew hadn't — the room keeps them, the others
   *  are told. */
  seen(cells: number[]): void {
    if (!this.closed && cells.length) this.send(encodeIntent({ t: 'seen', cells }))
  }
  /** A REPAIR KIT used on player `to`'s car (main.ts): their game mends it. */
  fix(to: number): void {
    if (!this.closed) this.send(encodeIntent({ t: 'fix', to }))
  }
  /** OUR CAR SHOVED PLAYER `to`'s (docs/PUSH.md): by (dvx, dvz) m/s, as our game had it, the two meeting at (x, z) —
   *  to them alone (their game makes its own push up to it) */
  /** THE CONTROLS HANDED ON (docs/PLAN_fuel_chute.md §6.2): we jumped out of the plane we fly — `to` takes them (0:
   *  the server picks one of those aboard at random); everyone gets the `pilot` event. */
  pilot(to = 0): void {
    if (!this.closed) this.send(encodeIntent({ t: 'pilot', to }))
  }
  /** OUR WRECKER'S LIFT (Wrecker.ts — docs/WRECKER.md): told on every change; everyone draws it, the car on it lifted in
   *  its own player's game. */
  lift(l: Lift): void {
    if (!this.closed) this.send(encodeIntent({ t: 'lift', ...l }))
  }
  /** OUR MARK ON THE MAP (2026-12-16): the others draw it as ours — null: cleared */
  mark(at: { x: number; z: number } | null): void {
    if (!this.closed) this.send(encodeIntent({ t: 'mark', on: at ? 1 : 0, x: at?.x ?? 0, z: at?.z ?? 0 }))
  }
  /** OUR HANK (Hank.ts — docs/PLAN_hank.md): his truck and him as our game drives them, a few times a second while
   *  he's out (state 0 once: gone) — the others draw him. */
  hank(s: HankWire): void {
    if (!this.closed) this.send(encodeIntent({ t: 'hank', ...s }))
  }
  /** A petrol can poured into player `to`'s car (docs/PLAN_fuel_chute.md §5.4): its game fills the tank. */
  /** THE HIRED PILOT'S PLANE (docs/PLAN_pilot.md — Pilot.ts): as last told — by its keeper, or by us when we keep it
   *  (`sid` ours); null: he sits at his place. */
  taxi: (import('./wire').TaxiWire & { sid: number }) | null = null
  /** HIRE him (state 1): ours to keep if the server says so — nobody keeps it, or it stands after a landing. */
  taxiHire(s: import('./wire').TaxiWire): Promise<void> {
    return this.ask({ t: 'taxi', ...s }).then(() => { this.taxi = { ...s, sid: this.me.sid } })
  }
  /** Ours, kept: told a few times a second while it moves; state 0: home, nobody's. */
  taxiTell(s: import('./wire').TaxiWire): void {
    if (this.closed) return
    this.taxi = s.state ? { ...s, sid: this.me.sid } : null
    if (!s.state) for (const [k, v] of this.seats) if (v.to === TAXI) this.seats.delete(k)
    this.send(encodeIntent({ t: 'taxi', ...s }))
  }
  /** Aboard it: ask the pilot (1 to land, 2 to leave now) — its keeper's game does it. */
  taxiAsk(what: number): void {
    if (!this.closed) this.send(encodeIntent({ t: 'taxi_ask', what }))
  }
  fuel(to: number): void {
    if (!this.closed) this.send(encodeIntent({ t: 'fuel', to }))
  }
  shove(to: number, dvx: number, dvz: number, x: number, z: number): void {
    if (!this.closed) this.send(encodeIntent({ t: 'shove', to, dvx, dvz, x, z }))
  }
  /** PLAYER `sid` OUT of the session: the host's word in a session of their own; in a public one our VOTE (the
   *  server counts them — more than half of the others, two at least). Rejects with why not. */
  kick(sid: number): Promise<void> { return this.ask({ t: 'kick', sid }) }
  /** Player `sid` reported to whoever runs the server (once each). */
  report(sid: number, why: Why): Promise<void> { return this.ask({ t: 'report', sid, why }) }
  /** A line of typed CHAT (Chat.ts) — everyone is told the server's copy, its bad words and links starred out (ours
   *  too). Rejects: said too fast, the same again, too long. */
  chat(text: string): Promise<void> { return this.ask({ t: 'chat', text }) }
  /** A quick phrase said (net/phrases.ts) — the others are told. Rejects: said too fast. */
  say(phrase: number): Promise<void> { return this.ask({ t: 'say', phrase }) }
  /** WHAT WE WEAR of what the events have earned us (told by the server as it has it on joining — `look`). */
  title = ''
  gear: string[] = []
  /** A title ('' none) and gear put on: the server checks they're ours and tells everyone. */
  wear(title: string, gear: string[] = this.gear): Promise<void> { return this.ask({ t: 'wear', title, gear }) }
  /** THE HOST STARTS AN EVENT (a session of their own — docs/EVENTS.md): which, or whichever comes next. */
  callEvent(kind: import('./wire').EventKind | 'any' = 'any'): Promise<void> { return this.ask({ t: 'call', kind }) }
  /** INTO ANOTHER'S CAR (their sid) at `seat` — or out, to 0. Resolves when the server takes it. */
  seat(to: number, seat: number): Promise<void> {
    return this.ask({ t: 'seat', to, seat })
  }
  /** WHO IS IN A GARAGE (2026-12-03 — docs/GARAGE.md): a player → the repair shop they're in (the server's word; ours
   *  too). Any number a garage (2026-12-04 — the user: "all can use it"): nobody is kept out. */
  readonly garages = new Map<number, number>()
  /** (the garage we're in — told again after a reconnect) */
  private myGarage = 0
  /** We're in garage `shop` — everyone told (never refused). */
  garageIn(shop: number): void {
    this.myGarage = shop
    this.garages.set(this.me.sid, shop)
    if (!this.closed) this.send(encodeIntent({ t: 'garage', shop, in: true }))
  }
  /** Out of garage `shop`. */
  garageOut(shop: number): void {
    if (this.myGarage === shop) this.myGarage = 0
    if (this.garages.get(this.me.sid) === shop) this.garages.delete(this.me.sid)
    if (!this.closed) this.send(encodeIntent({ t: 'garage', shop, in: false }))
  }
  /** THE DAILY CRATE (docs/CRATE.md): who took it in this room and on what day (the server's word; null: nobody yet). */
  crate: { sid: number; day: number; name: string } | null = null
  /** We open the island's crate on `day` — resolves if it's ours, rejects with the server's reason. */
  takeCrate(day: number): Promise<void> { return this.ask({ t: 'crate', day }) }
  /** The garage player `sid` is in — 0: none. */
  garageOf(sid: number): number { return this.garages.get(sid) ?? 0 }

  /** DRIVING ANOTHER PLAYER'S CAR (docs/BUGS_1215.md §3 — the `drive` event): a driver → whose car they drive (`owner`
   *  0: its owner has gone) and its model and paint. Ours too. */
  readonly drives = new Map<number, { owner: number; car: string; paint: string }>()
  /** The car player `sid` drives that isn't theirs — whose (null: their own, or none). */
  driveOf(sid: number): { owner: number; car: string; paint: string } | null { return this.drives.get(sid) ?? null }
  /** Who drives player `owner`'s car (0: nobody else). */
  driverOf(owner: number): number { for (const [d, b] of this.drives) if (b.owner === owner) return d; return 0 }
  /** Our word about player `to`'s car (wire.ts DRIVE): resolves when the server takes it, rejects with its reason. */
  drive(to: number, state: number, car = '', paint = '', data = ''): Promise<void> {
    paint = /^#[0-9a-f]{6}$/i.test(paint) ? paint.toLowerCase() : ''
    return this.ask({ t: 'drive', to, state, car, paint, data })
  }
  /** What player `sid`'s car is DRAWN as: the one they drive for its owner (their own left standing — `own`), else their
   *  ride as they said it ("wrecker_<id>": the wrecker, their car standing). */
  private recar(sid: number): void {
    const r = this.remotes.get(sid)
    if (!r) return
    const w = rideOf(r.rideCar ?? '', r.ridePaint ?? ''), b = this.drives.get(sid)
    if (b && !w.own) { r.car = b.car; r.paint = b.paint; r.own = w.car || 'offroader'; r.ownPaint = w.paint }
    else { r.car = w.car; r.paint = w.paint; r.own = w.own; r.ownPaint = w.ownPaint }
  }
  private driveEv(e: Extract<Ev, { t: 'drive' }>): void {
    const D = this.drives
    switch (e.state) {
      case 1: D.set(e.sid, { owner: e.to, car: e.car, paint: e.paint }); break
      case 2: { const d = D.get(e.to); if (d && e.car) { d.car = e.car; d.paint = e.paint } break }
      case 3: D.delete(e.sid); break
      case 7: D.delete(e.to); break
      case 6: { const was = D.get(e.sid), owner = was?.owner ?? e.sid; D.delete(e.sid); if (owner !== e.to) D.set(e.to, { owner, car: e.car || was?.car || '', paint: e.car ? e.paint : was?.paint ?? '' }); break }
      case 9: D.set(e.sid, { owner: e.to, car: e.car, paint: e.paint }); break
      default: return
    }
    this.recar(e.sid); this.recar(e.to)
  }

  /** Where player `sid` sits — null: not a passenger. */
  seatOf(sid: number): { to: number; seat: number } | null { return this.seats.get(sid) ?? null }

  /** OUR CAR, told to the others (the garage's id, its paint — "#rrggbb", '' the car's own): on a change, and to each
   *  player who joins after. */
  private car = ''
  private carPaint = ''
  private planeDmg = 0
  /** OUR PLANE's damage (Plane.ts PDMG bits), told when it changes — the others' copy of it shows the pieces. */
  planeDamage(parts: number): void {
    if (parts === this.planeDmg || this.closed) return
    this.planeDmg = parts
    this.send(encodeIntent({ t: 'pdmg', parts }))
  }
  ride(car: string, paint = ''): void {
    paint = /^#[0-9a-f]{6}$/i.test(paint) ? paint.toLowerCase() : ''
    if ((car === this.car && paint === this.carPaint) || this.closed) return
    this.car = car
    this.carPaint = paint
    this.send(encodeIntent({ t: 'ride', car, paint }))
  }

  /** WHAT'S IN OUR HANDS, told to the others (and the server, who checks our hits against it): on a change. */
  private armed: WireWeapon = 'fists'
  arm(weapon: WireWeapon): void {
    if (weapon === this.armed || this.closed) return
    this.armed = weapon
    this.send(encodeIntent({ t: 'arm', weapon }))
  }
  /** A shot left: the others draw it; the server counts it (a hit must spend one). */
  shot(weapon: WireWeapon, p: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): void {
    if (!this.closed) this.send(encodeIntent({ t: 'shot', weapon, x: p.x, y: p.y, z: p.z, dx: d.x, dy: d.y, dz: d.z }))
  }
  /** Back in after a reconnect, our car told again (`ride`) — its blows to be told again after it. */
  onRejoin: (() => void) | null = null
  /** A BLOW TO OUR CAR (Damage.ts, in the car's space) or its repair — the others dent the car they draw of ours. */
  dent(px: number, py: number, pz: number, dx: number, dy: number, dz: number, dv: number, kind: DentKind): void {
    if (!this.closed) this.send(encodeIntent({ t: 'dent', px, py, pz, dx, dy, dz, dv, kind }))
  }
  /** OUR TOW ROPE (Tow.ts): its state, where it's hooked, the line out, the winch pulling — told to everyone. */
  rope(state: RopeState, to: number, point: number, len: number, reel: boolean, x = 0, y = 0, z = 0): void {
    if (!this.closed) this.send(encodeIntent({ t: 'rope', state, to, point, len, reel, x, y, z }))
  }
  /** THE SKY changed here (a rest at camp, G / Shift + G): the world's — the server tells everyone (`sky`). */
  setSky(hour: number | null, weather: SkySet = 'keep', wait = false): void {
    if (!this.closed) this.send(encodeIntent({ t: 'sky', hour, weather, wait }))
  }
  /** What our shot hit — the server checks it and takes the health. */
  hit(sid: number, weapon: WireWeapon, zone: WireZone, dist: number): void {
    if (!this.closed) this.send(encodeIntent({ t: 'hit', sid, weapon, zone, dist }))
  }

  private ended(why: string): void {
    if (this.closed) return
    // (the channel belonged to that connection: gone with it — a new one with the next)
    this.udp.reset(false)
    for (const p of this.pending.values()) p.fail('Disconnected')
    this.pending.clear()
    // (another tab took over, the session's full, it's gone: for good; else tried again — 1, 2, 4, 8 s … for a minute)
    if (FATAL.test(why) || this.tries > 9) { this.closed = true; this.reconnecting = ''; this.onClose?.(why); return }
    this.reconnecting = why
    this.onReconnect?.(why)
    const wait = Math.min(8000, 1000 * 2 ** this.tries++)
    setTimeout(() => { void this.retry() }, wait)
  }
  /** (Coop.ts) told when the line drops and when it's back. */
  onReconnect: ((why: string) => void) | null = null
  onRejoined: (() => void) | null = null

  private async retry(): Promise<void> {
    if (this.closed) return
    try {
      const { ws, w, early } = await Session.open(this.account, this.world.id)
      if (this.closed) { ws.close(); return }
      this.ws = ws
      this.tries = 0
      this.rejoin(w)
      this.listen(ws)
      for (const b of early) this.message(b)
      this.reconnecting = ''
      this.udp.reset()
      this.onRejoined?.()
    } catch (e) {
      let why = e instanceof Error ? e.message : 'The connection to the server was lost'
      // (a socket that won't open says nothing of why: asked over HTTP once it has failed twice — the room CLOSED while
      //  we were away (a public room nobody was in for 2 minutes — the server's sweep), or filled: no use trying on)
      if (!this.closed && this.tries >= 2) {
        try { await enterWorld(this.account, this.world.id) } catch (h) {
          if (h instanceof ApiError && (h.status === 404 || h.status === 403 || h.status === 409)) why = h.status === 404 ? 'The session has ended' : h.message
        }
      }
      this.ended(why)
    }
  }

  /** BACK IN after a reconnect: the world as the new welcome says — each change told to the listeners as the event it
   *  would have been (quietly: `resyncing`); everyone else made again (`epoch`: their cars, dents, weapons and seats
   *  come again from the server); ours told again (the car we drive, the seat we sit in). */
  private rejoin(w: Extract<Ev, { t: 'welcome' }>): void {
    const evs: Ev[] = []
    const oldMe = this.me.sid, mySeat = this.seats.get(oldMe) ?? null
    // (the hired pilot's plane: ours if we kept it — told again below; else as the room tells it now)
    const myTaxi = this.taxi && this.taxi.sid === oldMe ? this.taxi : null
    this.taxi = null
    this.me = w.you
    this.inv = w.inv
    evs.push({ t: 'inv', inv: w.inv })
    this.epoch++
    // the players: gone, come, and those still here started afresh
    const now = new Set(w.state.players.filter((p) => p.sid !== w.you.sid).map((p) => p.sid))
    for (const sid of [...this.remotes.keys()]) if (!now.has(sid)) { this.remotes.delete(sid); evs.push({ t: 'left', sid }) }
    for (const p of w.state.players) {
      if (p.sid === w.you.sid) continue
      const r = this.remotes.get(p.sid)
      if (r && r.id === p.id) Object.assign(r, { car: '', paint: '', own: '', ownPaint: '', rideCar: '', ridePaint: '', weapon: 'fists', hp: 100, down: false, rope: null, lift: null, title: '', gear: [], pdmg: 0 })
      else { this.addPlayer(p.sid, p.id, p.name); evs.push({ t: 'joined', sid: p.sid, id: p.id, name: p.name }) }
    }
    this.seats.clear()
    // (who drives whose car: told again by the server right after the welcome)
    this.drives.clear()
    // (the garages: told again by the server right after the welcome — whose each one is now)
    for (const sid of [...this.garages.keys()]) { this.garages.delete(sid); evs.push({ t: 'garage', shop: 0, sid }) }
    // the things: what went, what came or changed
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
    const claims = new Map(w.state.claims.map((c) => [c.id, c]))
    for (const id of [...this.claims.keys()]) if (!claims.has(id)) { this.claims.delete(id); this.guards.delete(id); this.cells.delete(id); this.paint.delete(id); evs.push({ t: 'claim_gone', id }) }
    for (const c of claims.values()) if (!same(this.claims.get(c.id), c)) { this.claims.set(c.id, c); evs.push({ t: 'claim', claim: c }) }
    for (const [id, on] of w.state.guards) if (this.guards.get(id) !== on) { this.guards.set(id, on); evs.push({ t: 'guard', claim: id, on }) }
    const pieces = new Map(w.state.pieces.map((p) => [p.id, p]))
    for (const id of [...this.pieces.keys()]) if (!pieces.has(id)) { this.pieces.delete(id); evs.push({ t: 'piece_gone', id }) }
    for (const p of pieces.values()) if (!same(this.pieces.get(p.id), p)) { this.pieces.set(p.id, p); evs.push({ t: 'piece', piece: p }) }
    const drops = new Map(w.state.drops.map((d) => [d.id, d]))
    for (const id of [...this.drops.keys()]) if (!drops.has(id)) { this.drops.delete(id); evs.push({ t: 'drop_gone', id }) }
    for (const d of drops.values()) if (!same(this.drops.get(d.id), d)) { this.drops.set(d.id, d); evs.push({ t: 'drop', drop: d }) }
    const ponds = new Map(w.state.ponds.map((p) => [p.id, p]))
    for (const id of [...this.ponds.keys()]) if (!ponds.has(id)) { this.ponds.delete(id); evs.push({ t: 'pond_gone', id }) }
    for (const p of ponds.values()) if (!same(this.ponds.get(p.id), p)) { this.ponds.set(p.id, p); evs.push({ t: 'pond', pond: p }) }
    const stumps = new Map(w.state.stumps.map((t) => [t.tree, t]))
    for (const id of [...this.stumps.keys()]) if (!stumps.has(id)) { this.stumps.delete(id); evs.push({ t: 'tree_back', tree: id }) }
    for (const t of stumps.values()) if (!this.stumps.has(t.tree)) { this.stumps.set(t.tree, { x: t.x, z: t.z }); evs.push({ t: 'tree_cut', tree: t.tree, x: t.x, z: t.z, by: 0 }) }
    const nodes = new Map(w.state.nodes.map((n) => [n.key, n.left]))
    for (const k of [...this.nodes.keys()]) if (!nodes.has(k)) { this.nodes.delete(k); evs.push({ t: 'node_back', key: k }) }
    for (const [k, left] of nodes) if (this.nodes.get(k) !== left) { this.nodes.set(k, left); evs.push({ t: 'node', key: k, left }) }
    for (const [id, list] of w.state.cells) {
      const was = this.cells.get(id) ?? new Map<number, number>(), want = new Map(list.map(([i, j, d]) => [i * 4096 + j, d]))
      const diff: [number, number, number][] = []
      for (const [k, d] of want) if (was.get(k) !== d) diff.push([Math.floor(k / 4096), k % 4096, d])
      for (const k of was.keys()) if (!want.has(k)) diff.push([Math.floor(k / 4096), k % 4096, 0])
      if (diff.length) { this.setCells(id, diff); evs.push({ t: 'cells', claim: id, cells: diff }) }
    }
    for (const [id, list] of w.state.paint) {
      const was = this.paint.get(id) ?? []
      for (const st of list.slice(was.length)) evs.push({ t: 'pave', claim: id, stroke: st })
      this.paint.set(id, [...list])
    }
    this.resyncing = true
    try { for (const e of evs) for (const f of this.listeners) f(e) } finally { this.resyncing = false }
    // ours, told again: the car we drive, what's in our hands, the seat we sat in
    if (this.car) this.send(encodeIntent({ t: 'ride', car: this.car, paint: this.carPaint }))
    // (… and its blows: the server has us afresh, our car whole — main.ts: CarDamage.retell)
    this.onRejoin?.()
    if (this.armed !== 'fists') this.send(encodeIntent({ t: 'arm', weapon: this.armed }))
    if (this.planeDmg) this.send(encodeIntent({ t: 'pdmg', parts: this.planeDmg }))
    // (in a garage when the line dropped: told again)
    if (this.myGarage) this.garageIn(this.myGarage)
    if (myTaxi && !this.taxi) { const { sid: _s, ...t } = myTaxi; void _s; this.taxiTell(t) }
    if (mySeat) {
      this.seat(mySeat.to, mySeat.seat).catch(() => {
        // (the seat's gone — their car left, or another sat in it: out, as the server would have said)
        const e: Ev = { t: 'seat', sid: this.me.sid, to: 0, seat: 0 }
        for (const f of this.listeners) f(e)
      })
    }
  }

  private addPlayer(sid: number, id: string, name: string): void {
    this.remotes.set(sid, { sid, id, name, colour: colourOf(id), car: '', paint: '', tracks: new Map(), clock: newClock(), weapon: 'fists', hp: 100, down: false, rope: null, title: '', gear: [], pdmg: 0 })
  }

  private message(b: Uint8Array): void {
    // (THE DEVELOPER'S BAD WI-FI — ?netjit=<ms>&netloss=<0–1>: every pose frame held back 0–ms at random, now and then a
    //  spike of 2–4×, and that share of them dropped — the passenger's stutter tested at home, 2026-12-13; ignored in
    //  production: urlParams is empty there)
    if (b[0] === 2 && NET_JIT + NET_LOSS > 0 && !this.jitPass) {
      if (Math.random() < NET_LOSS) return
      const r = Math.random(), hold = NET_JIT * (r < 0.05 ? 2 + 2 * Math.random() : Math.random())
      const copy = b.slice()
      setTimeout(() => { this.jitPass = true; try { this.message(copy) } finally { this.jitPass = false } }, hold)
      return
    }
    this.bytesIn += b.length
    if (b[0] === 2) {
      const f = readPoses(b)
      if (!f) return
      const now = performance.now()
      // (the server's clock: our time less the smallest delay seen — creeping back up slowly, so one lucky frame or a
      //  drifting clock doesn't hold it wrong)
      const off = now / TICK_MS - f.tick
      this.tickOff = Number.isNaN(this.tickOff) ? off : Math.min(this.tickOff + 0.002, off)
      for (const p of f.players) {
        const r = this.remotes.get(p.sid)
        if (!r) continue
        // THEIR CLOCK: the 16 bits unwrapped onto the last; a jump of more than 5 s (a tab put away and back): a new start
        const c = r.clock
        let d = c.last16 < 0 ? 0 : p.t - c.last16
        if (d < -32768) d += 65536
        else if (d > 32768) d -= 65536
        const fresh = c.last16 < 0 || Math.abs(d) > 5000
        // (OVER UDP a frame can come twice — the server sends a still pose again, in case — or after a newer one: one
        //  not newer than the last taken is passed over whole, its arrival counting for nothing in their clock)
        if (!fresh && d <= 0) continue
        if (fresh) { Object.assign(c, newClock()); c.base = p.t; r.tracks.clear() }
        // (the spacing of their MOVING poses only — 30 a second near, 5 far: one still sends one a second, and counted, that
        //  drew them 420 ms behind for the 7 s it took to ease back once they moved — 2026-11-24, syncplay.mjs: the lag
        //  190–320 ms; nothing to draw late of a player standing still)
        else { if (d > 0 && d < 300) c.gap += (d - c.gap) * 0.15; c.base += d }
        c.last16 = p.t
        const off = now - c.base
        if (Number.isNaN(c.off) || off < c.off) { if (!Number.isNaN(c.off)) c.late = Math.max(c.late, 0); c.off = off }
        else c.late = Math.max(c.late, Math.min(250, off - c.off))
        const tick = c.base / TICK_MS
        const slots = new Set<number>()
        for (const e of p.ents) {
          slots.add(e.slot)
          let t = r.tracks.get(e.slot)
          if (!t) r.tracks.set(e.slot, (t = new Track()))
          t.add({ tick, p: e.p, q: e.q, kind: e.kind, flags: e.flags })
        }
        // (one that stopped coming: ended at this tick — dropped 3 s on, long after it's been drawn to its end)
        for (const [s, t] of [...r.tracks]) if (!slots.has(s)) { if (t.end === Infinity) t.end = tick; else if (tick - t.end > 60) r.tracks.delete(s) }
      }
      return
    }
    const e = decodeEv(b)
    if (!e) return
    switch (e.t) {
      // (someone new: they don't know our car yet — said again; the server tells them what's in our hands)
      case 'joined':
        this.addPlayer(e.sid, e.id, e.name)
        if (this.car) this.send(encodeIntent({ t: 'ride', car: this.car, paint: this.carPaint }))
        break
      case 'ride': { const r = this.remotes.get(e.sid); if (r) { r.rideCar = e.car; r.ridePaint = e.paint; this.recar(e.sid) } break }
      case 'drive': this.driveEv(e); break
      case 'host': this.host = e.sid; break
      case 'armed': { const r = this.remotes.get(e.sid); if (r) r.weapon = e.weapon; break }
      case 'health': { if (e.sid === this.me.sid) this.hp = e.hp; const r = this.remotes.get(e.sid); if (r) r.hp = e.hp; break }
      case 'down': { if (e.sid === this.me.sid) { this.hp = 0; this.down = true } const r = this.remotes.get(e.sid); if (r) { r.hp = 0; r.down = true } break }
      case 'up': { if (e.sid === this.me.sid) { this.hp = 100; this.down = false } const r = this.remotes.get(e.sid); if (r) { r.hp = 100; r.down = false } break }
      case 'left': this.remotes.delete(e.sid); this.seats.delete(e.sid); this.garages.delete(e.sid); this.drives.delete(e.sid); break
      case 'taxi': this.taxi = e.state ? { ...e } : null; break
      case 'seat': { if (e.to) this.seats.set(e.sid, { to: e.to, seat: e.seat }); else this.seats.delete(e.sid); break }
      case 'sky': this.sky = e; break
      case 'bay': this.bay = e.bay; break
      case 'pdmg': { const r = this.remotes.get(e.sid); if (r) r.pdmg = e.parts; break }
      case 'garage': { if (e.shop) this.garages.set(e.sid, e.shop); else this.garages.delete(e.sid); break }
      case 'crate': { this.crate = { sid: e.sid, day: e.day, name: e.name }; break }
      case 'survey': this.crew = e; break
      case 'look': { if (e.sid === this.me.sid) { this.title = e.title; this.gear = e.gear } const r = this.remotes.get(e.sid); if (r) { r.title = e.title; r.gear = e.gear } break }
      case 'lift': {
        const r = this.remotes.get(e.sid)
        if (r) r.lift = e.state === 0 ? null : { state: e.state, to: e.to, end: e.end, ext: e.ext, wing: e.wing, car: e.car, paint: e.paint }
        break
      }
      case 'rope': {
        if (e.sid === this.me.sid) break // (ours, changed by the server — their car gone: Tow.ts hears it)
        const r = this.remotes.get(e.sid)
        if (r) r.rope = e.state === 'none' ? null : { state: e.state, to: e.to, point: e.point, len: e.len, reel: e.reel, x: e.x, y: e.y, z: e.z, at: performance.now() }
        break
      }
      case 'ok': { const p = this.pending.get(e.req); this.pending.delete(e.req); p?.ok(); break }
      case 'err': { if (e.req !== null) { const p = this.pending.get(e.req); this.pending.delete(e.req); p?.fail(e.msg) } break }
      case 'pong': this.rtt = Math.max(0, (performance.now() * 10 - e.n) / 10); break
      case 'inv': this.inv = e.inv; break
      case 'claim': this.claims.set(e.claim.id, e.claim); break
      case 'claim_gone': this.claims.delete(e.id); this.guards.delete(e.id); this.cells.delete(e.id); this.paint.delete(e.id); for (const [k, p] of this.ponds) if (p.claim === e.id) this.ponds.delete(k); break
      case 'cells': this.setCells(e.claim, e.cells); break
      case 'pave': { const l = this.paint.get(e.claim) ?? []; l.push(e.stroke); this.paint.set(e.claim, l); break }
      case 'stock': { const c = this.claims.get(e.claim); if (c) c.stock = e.stock; break }
      case 'guard': this.guards.set(e.claim, e.on); break
      case 'piece': this.pieces.set(e.piece.id, e.piece); break
      case 'piece_gone': this.pieces.delete(e.id); break
      case 'drop': this.drops.set(e.drop.id, e.drop); break
      case 'drop_gone': this.drops.delete(e.id); break
      case 'pond': this.ponds.set(e.pond.id, e.pond); break
      case 'pond_gone': this.ponds.delete(e.id); break
      case 'tree_cut': this.stumps.set(e.tree, { x: e.x, z: e.z }); break
      case 'tree_back': this.stumps.delete(e.tree); break
      case 'node': this.nodes.set(e.key, e.left); break
      case 'node_back': this.nodes.delete(e.key); break
    }
    for (const f of this.listeners) f(e)
  }
}
