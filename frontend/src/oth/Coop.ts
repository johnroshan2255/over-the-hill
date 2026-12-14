import { Builder } from './Builder'
import { Pieces } from './Pieces'
import * as GFX from './gfx'
import type { Atmosphere } from './Atmosphere'
import type { Horizon } from './Horizon'
import type { MapData } from './MapData'
import type { OthPhysics } from './Physics'
import { Remotes } from './Remotes'
import { Build } from './Build'
import { Claims } from './Claims'
import type { Tier } from './quality'
import type { Bag } from '../net/wire'
import type { TerrainShadow } from './TerrainShadow'
import { type Ent, FLAG_AIM, FLAG_HITCHED, FLAG_TELEPORT, Kind, Slot } from '../net/pose'
import { colourOf, OLD_NET, type Session } from '../net/Session'
import type { ChatLine } from './Chat'
import { PHRASES } from '../net/phrases'
import { inRoom, leftRoom, platform } from '../platform'

/**
 * CO-OP IN THE GAME (docs/MULTIPLAYER.md, step 1): the session's world brought into ours — our pose sent (20 a second
 * while it changes, once a second when still: the server sends a still player to nobody), everyone else drawn
 * (Remotes.ts), who comes and goes told, and the HUD's chip: the world, its code to share, who's in, the ping.
 *
 * What we send (pose.ts): the player entity — what we control (on foot, the car, the motorbike) — and, while we're out
 * of it, where our car stands; a jump of more than 40 m since the last pose (a reset, a rest at camp) is a teleport.
 */
export interface Local {
  kind: Kind
  p: GFX.Vector3
  q: GFX.Quaternion
  /** Our car, while we're not in it. */
  parked: { kind: Kind; p: GFX.Vector3; q: GFX.Quaternion } | null
  /** Our trailer (Trailer.ts), hitched or standing. */
  /** (kind: Kind.Jeep — not a trailer but OUR WRECKER standing while we're out of it, our own car in the parked slot — 2026-12-13) */
  trailer: { p: GFX.Vector3; q: GFX.Quaternion; hitched: boolean; kind?: Kind } | null
  /** Getting into (1) or out of (2) the driver's seat / the pilot's — the clip playing (Kind.Door). */
  door?: 0 | 1 | 2
  /** UNDER A PARACHUTE (docs/PLAN_fuel_chute.md §6.5): 1 falling, 2 the canopy open — Kind.Foot with FLAG_HITCHED
   *  (+ FLAG_AIM while falling: nobody aims there). */
  chute?: 0 | 1 | 2
  /** On foot, the gun up (the others raise it on our walker; `q` carries the aim's pitch then). */
  aim?: boolean
  /** OUR PLANE where it stands while we aren't flying it (slot 3 — the others draw it there). */
  plane?: { p: GFX.Vector3; q: GFX.Quaternion } | null
  /** Our car's set-downs so far (Vehicle.placed): a new one is a JUMP, however short — 2026-12-11: a newcomer set down
   *  7–28 m off by the host (main.ts byHost, spreadOut) was under the 40 m a jump took, slid across on the others'
   *  screens in a tick or two, and its solid with it — a wall at hundreds of km/h through the host's car (Remotes.solid). */
  placed?: number
}

/** OUR POSES, 30 a second (2026-12-03, before going live — the user: "smooth … faster"; 20 till then): a car is
 *  drawn on the others' screens from poses a third closer together — its curve through a bend truer, the delay it's
 *  drawn behind by (Session.ts) shorter by the spacing saved. ~0.6 KB/s up on the wire more. */
const SEND_EVERY = OLD_NET ? 0.05 : 1 / 30
const STILL_EVERY = 1

export class Coop {
  readonly remotes: Remotes
  /** The land claimed in this world (flags, bounds) and BUILD mode (B: the brush). */
  readonly claims: Claims
  readonly build: Build
  /** What's built (Pieces.ts) and the piece builder (Builder.ts: Build's second mode). */
  readonly pieces: Pieces
  /** The claims' ground (GroundEdits.ts: shaped, paved, ponds — main.ts makes it with the world). */
  ground: import('./GroundEdits').GroundEdits | null = null
  /** The world's rocks and grass (main.ts): what's built treads the ground. */
  worldParts: (() => { rocks: { mark(id: string, x: number, z: number, r: number): void }; grass: { refresh(): void } }) | null = null
  private readonly chip: HTMLDivElement
  private readonly last = { p: new GFX.Vector3(Infinity, 0, 0), q: new GFX.Quaternion(), kind: -1, parked: -1, placed: -1, t: 0, tp: new GFX.Vector3(Infinity, 0, 0), th: false, aim: false, chute: 0, pp: new GFX.Vector3(Infinity, 0, 0), pq: new GFX.Quaternion() }
  private sinceSend = 0
  private hudT = 0
  private readonly names = new Map<number, string>()
  private readonly off: () => void
  /** WHAT'S SAID — typed or a quick phrase (Chat.ts — main.ts sets it; unset: a toast); `muted(account id)`: not shown. */
  onChat: ((l: ChatLine) => void) | null = null
  muted: (id: string) => boolean = () => false

  constructor(
    readonly session: Session,
    scene: GFX.Scene,
    map: () => MapData,
    physics: OthPhysics,
    atmos: Atmosphere,
    shadow: TerrainShadow,
    farGrid: GFX.Vector4,
    urls: { char: string; moto: string; rider: string; fight: string; climb?: string; plane?: string; chute?: string; rest?: string },
    private readonly toast: (m: string, ms?: number) => void,
    tier: Tier,
    private readonly camera: GFX.PerspectiveCamera,
    canvas: HTMLElement,
    private readonly player: () => GFX.Vector3,
  ) {
    this.remotes = new Remotes(session, scene, map, physics, atmos, shadow, farGrid, urls)
    this.claims = new Claims(session, map, physics, atmos, shadow, tier, farGrid, toast)
    scene.add(this.claims.group)
    this.build = new Build(session, this.claims, map, camera, scene, canvas, player, toast, () => this.blockers())
    this.pieces = new Pieces(session, () => ({ id: map().meta.id, map: map(), ...(this.worldParts?.() ?? {}) }), physics, atmos, shadow, farGrid)
    scene.add(this.pieces.group)
    this.build.builder = new Builder(session, map, this.pieces, atmos, shadow, farGrid, toast)
    scene.add(this.build.builder.ghost)
    for (const r of session.remotes.values()) this.names.set(r.sid, r.name)
    this.chip = document.createElement('div')
    this.chip.className = 'oth-coop'
    document.body.appendChild(this.chip)
    this.off = session.on((e) => {
      // (back after a reconnect: what changed meanwhile comes as events — no toasts for it)
      const quiet = session.resyncing
      if (e.t === 'joined') { this.names.set(e.sid, e.name); if (!quiet) this.toast(`${e.name} joined`, 3000) }
      else if (e.t === 'left') { if (!quiet) this.toast(`${this.names.get(e.sid) ?? 'Someone'} left`, 3000); this.names.delete(e.sid) }
      else if (quiet) return
      // (what's said: not shown when the platform has chat disabled — CrazyGames' setting, platform.ts)
      else if (e.t === 'chat' || e.t === 'said') {
        if (platform.disableChat) return
        const me = e.sid === session.me.sid, r = session.remotes.get(e.sid)
        if (!me && r && this.muted(r.id)) return
        const text = e.t === 'chat' ? e.text : PHRASES[e.phrase]
        if (!text) return
        const name = e.t === 'chat' ? e.name : me ? session.me.name : (this.names.get(e.sid) ?? 'Someone')
        const colour = me ? colourOf(session.me.id) : (r?.colour ?? '#f4efe6')
        if (this.onChat) this.onChat({ name, colour, text, phrase: e.t === 'said' })
        else this.toast(`${name}: ${text}`, 5000)
      }
      // (the server's word: a restart on its way, a player put out)
      else if (e.t === 'notice') this.toast(e.text, 6500)
      else if (e.t === 'vote') {
        const who = e.sid === session.me.sid ? 'you' : this.names.get(e.sid) ?? 'a player'
        this.toast(`Vote to kick ${who}: ${e.votes} of ${e.need}${e.sid === session.me.sid || e.by === session.me.sid ? '' : ' — pause › ONLINE to vote'}`, 6000)
      }
      // (someone took from OUR land while we were away)
      else if (e.t === 'raid' && e.owner === session.me.id) this.toast(`${e.by_name} took ${bagText(e.bag)} from your land!`, 6000)
      else if (e.t === 'claim' && e.claim.owner !== session.me.id) this.toast(`${e.claim.owner_name} planted a flag`, 3000)
      else if (e.t === 'dent') this.remotes.dent(e.sid, e.px, e.py, e.pz, e.dx, e.dy, e.dz, e.dv, e.kind)
    })
    session.onClose = (why) => { this.toast(`Co-op: ${why}`, 6000); this.writeChip(); leftRoom() }
    // (the line dropped: tried again on its own — GTA's; a restart of the server says so)
    session.onReconnect = (why) => { this.toast(/restart/i.test(why) ? 'The server is restarting — back in a moment…' : 'Connection lost — reconnecting…', 3500); this.writeChip() }
    session.onRejoined = () => { this.toast('Reconnected', 2500); this.chipKey = ''; this.writeChip() }
    const n = session.remotes.size
    this.toast(`Co-op · ${session.world.name} · code ${session.world.code}${n ? ` · ${n} here` : ''}`, 4500)
    this.writeChip()
  }

  /** Every frame, after our own vehicles and walker have moved. */
  /** What we were last frame (our car, our walker): the flag's spot is kept clear of them. */
  private me: Local | null = null
  private ours(): GFX.Vector3[] {
    const m = this.me
    return m ? (m.parked ? [m.p, m.parked.p] : [m.p]) : []
  }
  /** Every car and person here: ours and the others'. */
  private blockers(): GFX.Vector3[] {
    const out = this.ours()
    for (const o of this.remotes.list) out.push(new GFX.Vector3(o.x, 0, o.z))
    return out
  }

  /** SAID AFTER OUR POSE (what the server checks against where we are — the land we've explored: Survey.ts): held
   *  till the pose of where we now stand has gone, so a jump (a reset, a rest at camp) is never judged by where we
   *  were. Standing still, the last pose is where we are: said at once. */
  private readonly afterPose: (() => void)[] = []
  /** (the poses still to carry a jump's FLAG_TELEPORT) */
  private jumpLeft = 0
  tell(f: () => void): void { this.afterPose.push(f) }

  /** (the harness) the others' CPU each frame, smoothed (ms): posing them, culling them + their tags */
  updateMs = 0
  cullMs = 0

  frame(dt: number, me: Local): void {
    const S = this.session
    if (!S.closed && !S.reconnecting) {
      S.update(dt)
      this.sinceSend += dt
      const aim = !!me.aim && me.kind === Kind.Foot
      const moved = me.p.distanceToSquared(this.last.p) > 0.0004 || Math.abs(me.q.dot(this.last.q)) < 0.99999 || me.kind !== this.last.kind || (me.parked?.kind ?? -1) !== this.last.parked || aim !== this.last.aim || (me.chute ?? 0) !== this.last.chute
        || (!!me.trailer && (me.trailer.p.distanceToSquared(this.last.tp) > 0.0004 || me.trailer.hitched !== this.last.th))
        || (!!me.plane !== Number.isFinite(this.last.pp.x)) || (!!me.plane && (me.plane.p.distanceToSquared(this.last.pp) > 0.0004 || Math.abs(me.plane.q.dot(this.last.pq)) < 0.99999))
      // (30 a second: the time left over carried to the next — reset to 0, three frames at 60 fps came to a hair under
      //  50 ms and it went every 4th: 13–16 a second, measured — scripts/harness/syncplay.mjs)
      if ((moved && this.sinceSend >= SEND_EVERY - 1e-4) || this.sinceSend >= STILL_EVERY) {
        // (a jump: far at once, or onto / off what they ride — the walker beside the car or the bike, not slid there)
        const jumped = me.p.distanceTo(this.last.p) > 40 || (this.last.kind !== -1 && me.kind !== this.last.kind)
        // (the canopy opened, or down from under it: on the socket, where it arrives — a lost pose left it drawn over them)
        const switched = (me.chute ?? 0) !== this.last.chute || (me.placed !== undefined && this.last.placed >= 0 && me.placed !== this.last.placed)
        // (over UDP a pose may be lost: the jump said on the socket, where it must arrive, and again on the next two —
        //  a screen that lost it still draws them there at once, not slid across)
        if (jumped) this.jumpLeft = 3
        const jump = this.jumpLeft > 0
        if (jump) this.jumpLeft--
        const ents: Ent[] = [{ slot: Slot.Player, kind: me.kind, flags: (jump ? FLAG_TELEPORT : 0) | (aim || me.chute === 1 ? FLAG_AIM : 0) | ((me.kind === Kind.Door && me.door === 2) || me.chute ? FLAG_HITCHED : 0), p: [me.p.x, me.p.y, me.p.z], q: [me.q.x, me.q.y, me.q.z, me.q.w] }]
        if (me.parked) ents.push({ slot: Slot.ParkedCar, kind: me.parked.kind, flags: jump ? FLAG_TELEPORT : 0, p: [me.parked.p.x, me.parked.p.y, me.parked.p.z], q: [me.parked.q.x, me.parked.q.y, me.parked.q.z, me.parked.q.w] })
        const tr = me.trailer
        if (tr) ents.push({ slot: Slot.Trailer, kind: tr.kind ?? Kind.Trailer, flags: (tr.hitched ? FLAG_HITCHED : 0) | (jump ? FLAG_TELEPORT : 0), p: [tr.p.x, tr.p.y, tr.p.z], q: [tr.q.x, tr.q.y, tr.q.z, tr.q.w] })
        const pl = me.plane
        if (pl) ents.push({ slot: Slot.Plane, kind: Kind.Plane, flags: 0, p: [pl.p.x, pl.p.y, pl.p.z], q: [pl.q.x, pl.q.y, pl.q.z, pl.q.w] })
        S.sendPose(ents, jumped || switched || this.afterPose.length > 0)
        if (pl) { this.last.pp.copy(pl.p); this.last.pq.copy(pl.q) } else this.last.pp.x = Infinity
        this.last.p.copy(me.p); this.last.q.copy(me.q); this.last.kind = me.kind; this.last.parked = me.parked?.kind ?? -1; this.last.placed = me.placed ?? -1; this.last.aim = aim; this.last.chute = me.chute ?? 0
        if (tr) { this.last.tp.copy(tr.p); this.last.th = tr.hitched }
        this.sinceSend = moved ? Math.min(SEND_EVERY, Math.max(0, this.sinceSend - SEND_EVERY)) : 0
        for (const f of this.afterPose.splice(0)) f()
      } else if (!moved && this.afterPose.length) for (const f of this.afterPose.splice(0)) f()
    }
    this.me = me
    this.claims.update(dt, this.player(), this.camera, this.ours())
    this.build.update(dt)
    this.pieces.update(dt)
    this.pieces.lod(this.camera.position)
    const t0 = performance.now()
    this.remotes.update(dt)
    this.updateMs += (performance.now() - t0 - this.updateMs) * 0.05
    if ((this.hudT -= dt) <= 0) { this.hudT = 0.5; this.writeChip() }
  }

  cull(view: GFX.Frustum, horizon: Horizon, camera: GFX.PerspectiveCamera): void {
    this.claims.cull(view, horizon)
    const t0 = performance.now()
    this.remotes.cull(view, horizon, camera, innerWidth, innerHeight, this.me?.p)
    this.cullMs += (performance.now() - t0 - this.cullMs) * 0.05
  }

  private chipKey = ''
  /** The session's kind (the server's word — the welcome's world): a solo session has no code to show. */
  get kind(): string { return this.session.world.visibility }
  private writeChip(): void {
    const S = this.session, n = S.remotes.size + 1
    // (the platform told our room, and whether a friend may still come: a seat left, not a solo session — CrazyGames'
    //  Join / Invite work from it)
    if (!S.closed) inRoom(S.world.id, S.world.code, this.kind !== 'solo' && n < S.world.rules.max_players)
    const land = this.claims.here, landText = land ? (land.owner === S.me.id ? 'On your land' : `On ${land.owner_name}'s land · ${S.guards.get(land.id) ? 'guarded' : 'open'}`) : ''
    const key = S.closed ? 'off' : S.reconnecting ? 're' : `${n}|${Math.round(S.rtt / 5) * 5}|${landText}`
    if (key === this.chipKey) return
    this.chipKey = key
    this.chip.classList.toggle('off', S.closed || !!S.reconnecting)
    this.chip.replaceChildren(
      // (2026-12-03, the user: "compact — let players see the game": who's in and the line, no more — the session's
      //  name and code are the pause menu's ONLINE, the invite's)
      el('b', S.closed ? 'Offline' : S.reconnecting ? 'Reconnecting' : 'Co-op'),
      ...(S.closed || S.reconnecting ? [] : [el('span', `${n}/${S.world.rules.max_players}`), el('small', `${Math.round(S.rtt)} ms`)]),
      ...(landText ? [el('i', landText)] : []),
    )
  }

  dispose(): void {
    this.build.dispose()
    this.claims.dispose()
    this.off()
    this.remotes.dispose()
    this.chip.remove()
    this.session.close()
    leftRoom()
  }
}

function el(tag: string, text: string): HTMLElement {
  const e = document.createElement(tag)
  e.textContent = text
  return e
}

/** "2 wood, 1 stone" */
function bagText(b: Bag): string {
  const parts = (['wood', 'stone', 'metal'] as const).filter((k) => b[k] > 0).map((k) => `${b[k]} ${k}`)
  return parts.length ? parts.join(', ') : 'things'
}

/** Our player entity's kind for the car `id`. */
export const carKind = (id: string): Kind => (id === 'e30' ? Kind.E30 : Kind.Jeep)
