import { urlParams } from '../devtools'
import { type Account, rtcAnswer } from './api'

/**
 * THE POSES OVER UDP (2026-12-03 — the user: "UDP-style transport, with a fallback, optimised, in every browser, no
 * latency"; backend/src/udp.rs, docs/MULTIPLAYER.md §13): a WebRTC DATA CHANNEL beside the session's WebSocket,
 * UNORDERED and NEVER RESENT (`ordered: false, maxRetransmits: 0` — UDP as a browser may have it), carrying only the
 * poses both ways. On TCP one lost packet holds every pose behind it a round trip or more (the others jerk, then
 * rush); here a lost pose is just gone — the next is 33 ms behind it, and each carries its sender's clock.
 *
 * - EVERY BROWSER: RTCPeerConnection is in Chrome, Edge, Firefox, Safari (Mac, iOS 11+), Samsung Internet, Android's
 *   WebView. One that hasn't it (or has it turned off), a network that blocks UDP, a server without the port: the
 *   poses stay on the WebSocket, as before — nothing else changes.
 * - THE FALLBACK IS ALWAYS THERE: the WebSocket stays open the whole time (the welcome, the events, the intents never
 *   leave it). Each side beats on the channel every BEAT_MS and answers the other's; one that hears nothing for QUIET_MS
 *   sends its poses on the WebSocket again AT ONCE, and back on the channel the moment it hears again. A beat says
 *   whether its sender hears the other (`[9, 1]`): neither side uses a channel that only works one way.
 * - NO WAITING TO START: the game plays on the WebSocket from the welcome; the channel comes up beside it (~2 round
 *   trips) and takes the poses when it's live. Lost: asked again (RETRY_MS, a few times a connection).
 * - `?udp=0`: never asked (the A/B — scripts/harness/udpcheck.mjs).
 */
export const TAG_BEAT = 9
// (150 / 450 since 2026-12-13 — 250 / 800 before: a Wi-Fi drop-out froze the others' view of us for up to 0.8 s, then
//  they jumped — the passenger's "stuck, then forward, then stuck"; 3-byte beats, ~7 a second)
const BEAT_MS = 150
const QUIET_MS = 450
/** Heard nothing this long: the channel is made again (the server forgets a silent one after 60 s; both ends' SCTP
 *  back off their resends through a long outage — a new one is quicker) */
const SILENT_MS = 15000
const OPEN_MS = 5000
const RETRY_MS = [3000, 10000, 30000]
/** (a backed-up channel — the browser's own send buffer: a pose that would wait behind others goes on the socket) */
const BUFFERED_MAX = 4096

export const UDP_ON = typeof location === 'undefined' || urlParams().get('udp') !== '0'

export type UdpState = 'off' | 'opening' | 'live' | 'quiet' | 'failed' | 'none'

export class Udp {
  state: UdpState = 'off'
  /** Why it isn't live ('' — it is, or hasn't been asked). */
  why = ''
  /** The channel's round trip (ms, smoothed — its beats); NaN till measured. */
  rtt = NaN
  /** Frames sent and taken on it (the harness, the chip). */
  sent = 0
  got = 0
  private pc: RTCPeerConnection | null = null
  private dc: RTCDataChannel | null = null
  private heard = 0
  private beatT = 0
  private beats = new Map<number, number>()
  private beatN = 0
  private tries = 0
  private retryT = 0
  private disposed = false

  constructor(private readonly account: Account, private readonly world: string, private readonly onFrame: (b: Uint8Array) => void) {}

  /** The poses go on it now. */
  get live(): boolean {
    // (and the SERVER ANSWERS OUR BEATS: hearing the others' poses says only that the way to us works — our way out may be
    //  down, our poses lost there while we went on sending them: 2026-12-13)
    const now = performance.now()
    return this.state === 'live' && this.dc?.readyState === 'open' && now - this.heard < QUIET_MS && now - this.answered < QUIET_MS
  }
  /** (the last answer to one of our beats: our way out works) */
  private answered = 0

  /** Asked for (after the welcome; again after a reconnect — `reset`). */
  start(): void {
    if (this.disposed || !UDP_ON) return
    if (typeof RTCPeerConnection === 'undefined') { this.state = 'none'; this.why = 'no WebRTC in this browser'; return }
    void this.open()
  }

  private async open(): Promise<void> {
    this.teardown()
    this.state = 'opening'
    this.why = ''
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), OPEN_MS)
    try {
      // (no STUN, no TURN: the server is ICE-lite on a public address — our checks go straight to it)
      const pc = (this.pc = new RTCPeerConnection({ iceServers: [] }))
      const dc = (this.dc = pc.createDataChannel('poses', { ordered: false, maxRetransmits: 0 }))
      dc.binaryType = 'arraybuffer'
      dc.onmessage = (m) => this.message(m.data)
      dc.onopen = () => { this.heard = this.answered = performance.now(); this.beat(); this.tries = 0 }
      dc.onclose = () => this.lost('closed')
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.lost(pc.connectionState) }
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      const answer = await rtcAnswer(this.account, this.world, pc.localDescription?.sdp ?? offer.sdp ?? '', ctl.signal)
      if (this.disposed || this.pc !== pc) return
      await pc.setRemoteDescription({ type: 'answer', sdp: answer })
      // (open within OPEN_MS, or given up — the socket carries on)
      await new Promise<void>((ok, fail) => {
        if (dc.readyState === 'open') return ok()
        const t2 = setTimeout(() => fail(new Error('no answer over UDP')), OPEN_MS)
        dc.addEventListener('open', () => { clearTimeout(t2); ok() }, { once: true })
        dc.addEventListener('close', () => { clearTimeout(t2); fail(new Error('closed')) }, { once: true })
      })
      this.state = 'quiet'
    } catch (e) {
      const st = (e as { status?: number }).status
      // (404: this server has no UDP — never asked again; anything else: asked again later)
      this.lost(st === 404 ? 'none' : ctl.signal.aborted ? 'no answer' : e instanceof Error ? e.message : String(e), st === 404)
    } finally {
      clearTimeout(t)
    }
  }

  private message(d: unknown): void {
    if (!(d instanceof ArrayBuffer) || d.byteLength === 0) return
    const b = new Uint8Array(d)
    const now = performance.now()
    this.heard = now
    if (this.state === 'quiet' || this.state === 'opening') this.state = 'live'
    if (b[0] === TAG_BEAT) {
      this.answered = now
      // (the server's answer to one of ours: [9, n] — the round trip)
      if (b.length >= 2) {
        const at = this.beats.get(b[1])
        if (at !== undefined) {
          this.beats.delete(b[1])
          const r = now - at
          this.rtt = Number.isNaN(this.rtt) ? r : this.rtt + (r - this.rtt) * 0.2
        }
      }
      return
    }
    this.got++
    this.onFrame(b)
  }

  /** Once a frame (Session.update): the beats; quiet noticed. */
  update(dt: number): void {
    if (this.state !== 'live' && this.state !== 'quiet') return
    const now = performance.now()
    if (this.state === 'live' && now - this.heard >= QUIET_MS) this.state = 'quiet'
    if (this.state === 'quiet' && now - this.heard >= SILENT_MS) { this.lost('silent'); return }
    if ((this.beatT -= dt * 1000) <= 0) this.beat()
  }

  private beat(): void {
    const dc = this.dc
    if (!dc || dc.readyState !== 'open') return
    this.beatT = BEAT_MS
    const n = (this.beatN = (this.beatN + 1) & 0xff)
    this.beats.set(n, performance.now())
    if (this.beats.size > 16) this.beats.delete(this.beats.keys().next().value as number)
    // ([9, n, heard]: our beat's number, whether we hear the server — it uses the channel only if we do)
    const hear = performance.now() - this.heard < QUIET_MS && this.state === 'live' ? 1 : 0
    try { dc.send(new Uint8Array([TAG_BEAT, n, hear])) } catch { /* (closing) */ }
  }

  /** A pose frame on the channel → true; false: not live (or backed up) — send it on the socket. */
  send(b: Uint8Array<ArrayBuffer>): boolean {
    const dc = this.dc
    if (!this.live || !dc || dc.bufferedAmount > BUFFERED_MAX) return false
    try { dc.send(b) } catch { return false }
    this.sent++
    return true
  }

  private lost(why: string, forGood = false): void {
    if (this.disposed) return
    if (this.state === 'failed' || this.state === 'none') return
    this.teardown()
    this.state = forGood ? 'none' : 'failed'
    this.why = why
    clearTimeout(this.retryT)
    if (forGood) return
    // (A HIDDEN TAB — 2026-12-16, the box's log: a co-op tab left in the background all day offered a channel 44 times
    //  an hour: hidden, its frames stop, so do its beats; the server forgets the silent channel after 60 s, it closes,
    //  it's offered again, it opens — tries counted afresh — and goes silent again. Hidden: asked again only once shown)
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      if (!this.onShow) {
        this.onShow = () => {
          if (document.visibilityState !== 'visible') return
          document.removeEventListener('visibilitychange', this.onShow!); this.onShow = null
          if (!this.disposed && this.state === 'failed') { this.tries = 0; void this.open() }
        }
        document.addEventListener('visibilitychange', this.onShow)
      }
      return
    }
    if (this.tries < RETRY_MS.length) this.retryT = window.setTimeout(() => { if (!this.disposed) void this.open() }, RETRY_MS[this.tries++])
  }
  /** (hidden when it was lost: asked again once the tab is shown) */
  private onShow: (() => void) | null = null

  private teardown(): void {
    const pc = this.pc, dc = this.dc
    this.pc = this.dc = null
    if (dc) { dc.onmessage = dc.onopen = dc.onclose = null; try { dc.close() } catch { /* */ } }
    if (pc) { pc.onconnectionstatechange = null; try { pc.close() } catch { /* */ } }
  }

  /** A new connection (the socket came back): a new channel for it, the tries counted afresh (`again` false: the
   *  socket is down — none till it's back). */
  reset(again = true): void {
    clearTimeout(this.retryT)
    this.teardown()
    this.state = 'off'
    this.tries = 0
    if (again) this.start()
  }

  dispose(): void {
    this.disposed = true
    clearTimeout(this.retryT)
    if (this.onShow) { document.removeEventListener('visibilitychange', this.onShow); this.onShow = null }
    this.teardown()
    this.state = 'off'
  }

  /** (the harness, the chip) */
  debug(): { state: UdpState; why: string; rtt: number; sent: number; got: number; live: boolean } {
    return { state: this.state, why: this.why, rtt: Math.round(this.rtt * 10) / 10, sent: this.sent, got: this.got, live: this.live }
  }
}
