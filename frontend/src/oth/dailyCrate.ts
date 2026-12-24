import { store } from '../store'
import type { Session } from '../net/Session'
import type { Ev } from '../net/wire'
import type { Isle } from './IsleBuild'
import { DAILY_CRATE } from './isle'

/**
 * THE DAILY CRATE (docs/CRATE.md — 2026-12-04, the user: "a crate that will give 200 … it will reappear every day and
 * in coop in each room with 4 people only one can get it, and if a user got it then he can't get that in his solo
 * world, but others who did not get the crate can get it from solo mode"):
 *  - A DAY is the calendar day in UTC (days since 1970) — the same for everyone, solo and co-op, and the server.
 *  - SOLO: there each day until this player has taken it (anywhere, solo or co-op) — then gone till tomorrow.
 *  - CO-OP: there each day until someone in the room takes it — the server decides who (world.rs `take_crate`: one a
 *    room a day, one a player a day across every room, the taker near it); gone for everyone then. A player who has
 *    already had today's (solo, or in another room) sees it but can't take it.
 *  - What this player has taken is kept HERE (`overhill.crate.v1`: the day) — not the journey's: a NEW GAME doesn't
 *    give today's crate back. ?save=0 (a test drive): neither kept nor read from what's kept.
 *  - It pays DAILY_CRATE.coins (◆ 200 — proto/crate.json) into the journal.
 */
export const crateDay = (ms = Date.now()): number => Math.floor(ms / 86_400_000)

const KEY = 'overhill.crate.v1'
/** (a test drive's — ?save=0 — kept in the page alone) */
let drive: number | null = null

export function hadCrate(day: number, saving: boolean): boolean {
  if (!saving) return drive === day
  try { return Number(store.getItem(KEY)) === day } catch { return drive === day }
}
export function markCrate(day: number, saving: boolean): void {
  drive = day
  if (saving) try { store.setItem(KEY, String(day)) } catch { /* (private mode: this page's alone) */ }
}

export interface CrateHooks {
  saving: boolean
  isle: () => Isle | null
  session: () => Session | null
  /** where the player is (the car, on foot, a passenger's seat) */
  pos: () => { x: number; y: number; z: number }
  /** the title up, a cut playing: nothing taken */
  idle: () => boolean
  pay: (n: number) => void
  toast: (m: string, ms?: number) => void
  chime: () => void
}

export class DailyCrate {
  private t = 0
  private busy = false
  private hintAt = -1e9
  /** the day the room's taker was last told (once a day a session) */
  private told = -1

  constructor(private readonly h: CrateHooks) {}

  /** Is it there for this player now — and the room's taker, if it's gone? */
  state(): { day: number; shown: boolean; mine: boolean; room: { sid: number; name: string } | null } {
    const day = crateDay(), S = this.h.session(), mine = hadCrate(day, this.h.saving)
    const room = S?.crate && S.crate.day === day ? S.crate : null
    return { day, mine, room, shown: S ? !room : !mine }
  }

  update(dt: number): void {
    if ((this.t -= dt) > 0) return
    this.t = 0.2
    const isle = this.h.isle()
    if (!isle) return
    const st = this.state()
    isle.showCrate(st.shown)
    if (!st.shown || this.busy || this.h.idle()) return
    const p = this.h.pos(), K = DAILY_CRATE
    if (Math.hypot(p.x - K.x, p.z - K.z) > K.reach) return
    if (st.mine) {
      const now = performance.now()
      if (now - this.hintAt > 30000) { this.hintAt = now; this.h.toast("You've had today's crate — it's back tomorrow", 3500) }
      return
    }
    const S = this.h.session()
    const got = () => {
      markCrate(st.day, this.h.saving)
      this.h.pay(K.coins)
      this.h.toast(`Today's crate — +${K.coins} ◆   another tomorrow`, 5000)
      this.h.chime()
    }
    if (!S) { got(); return }
    this.busy = true
    S.takeCrate(st.day).then(got, (e: unknown) => this.h.toast(e instanceof Error ? e.message : String(e), 3500))
      .finally(() => setTimeout(() => { this.busy = false }, 1500))
  }

  /** A co-op event (main.ts): the crate taken — ours, kept as taken; another's, said once. */
  onEvent(e: Ev, me: number): void {
    if (e.t !== 'crate') return
    if (e.sid === me) { markCrate(e.day, this.h.saving); return }
    if (e.day === crateDay() && this.told !== e.day) { this.told = e.day; this.h.toast(`${e.name} opened today's crate on the island`, 4000) }
  }
}
