/**
 * PROGRESS — where the player's journey stands, kept in this browser (localStorage) for now; the backend's save API
 * (backend/, `PUT /v1/saves/:player`) takes the same shape when the game moves to it. Saved every 20 s while playing
 * and when the page is hidden or closed (main.ts); the title screen's CONTINUE starts from it.
 */
export interface Progress {
  v: 1
  map: string
  car: string
  /** The car's last safe spot (on the ground, out of the water) and heading (rad). */
  x: number
  z: number
  heading: number
  /** The time of day (h). */
  hour: number
  /** Metres driven, seconds played — over every session. */
  travelled: number
  playSeconds: number
  /** When it was saved (ms since 1970). */
  savedAt: number
  /** The player's own camp in `map`, if pitched (Props.pitch). */
  camp?: Camp | null
  /** Every world's camp (2026-11-02: one per world — the valley's stays pitched while you're in the desert). */
  camps?: Record<string, Camp | null>
  /** THE CARS' DAMAGE (2026-12-04 — a reload mended it for nothing): each damaged car's blows (oth/Damage.ts DamageLog —
   *  checked as it's read: `cleanDamageLog`), the car made again from them when it's next built. */
  damage?: Record<string, unknown>
}

/** A camp pitched with C: where its tent stands and which way it faces. */
export interface Camp { x: number; y: number; z: number; rot: number }

const KEY = 'overhill.progress.v1'

export function loadProgress(): Progress | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Progress | null
    return p && p.v === 1 && Number.isFinite(p.x) && Number.isFinite(p.z) ? p : null
  } catch {
    return null
  }
}

export function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* (not kept) */
  }
}

/**
 * A NEW GAME ERASES THE PROGRESS (2026-11-29, the user: "if we start a new game it will delete all their progress —
 * show a warning before that: all the maps unlocked, all the money, all things"): the journey, the journal (money,
 * cars bought, repair kits), the weapons found and their pick-ups, the regions unlocked, the places found, the notes
 * read, the Wardens' vaults opened and their script learned, the survey notes' land explored — in every world. Kept: the settings, the minimap's
 * choice, the player's name and id for co-op. The title screen asks first (Menu: NEW GAME → the warning); it is done
 * on the NEXT load (`eraseRequested`, main.ts), before the game reads any of it — the game behind the title has it
 * in hand already, and would save it again on its way out.
 */
// (the TOUR's mark was erased too from 2026-12-06 — "when new game starts we had a helper that teaches the game, now its
//  gone" — and is KEPT since 2026-12-09, as the tips' is: "the initial helper only shows once per player, in solo or
//  even in co-op, only once" — Tour.ts, Objectives.ts; the pause menu's TUTORIAL plays it any time)
const PROGRESS_KEYS = ['overhill.progress.v1', 'overhill.journal.v1', 'overhill.weapons.v1', 'overhill.weaponsites.v1']
const PROGRESS_PREFIXES = ['oth.found.', 'oth.regions.', 'oth.notes.', 'oth.wvaults.', 'oth.wtexts.', 'oth.survey.']
export function eraseProgress(): void {
  try {
    for (const k of PROGRESS_KEYS) localStorage.removeItem(k)
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && PROGRESS_PREFIXES.some((p) => k.startsWith(p))) localStorage.removeItem(k)
    }
  } catch {
    /* (nothing kept to erase) */
  }
}
/** Erase on the next load, and go straight into the new game then. */
export function requestErase(): void {
  try { sessionStorage.setItem('overhill.erase', '1') } catch { /* (private: erased now, as well as it can be) */ eraseProgress() }
}
/** (main.ts, first thing) asked for: erased now — once. */
export function eraseRequested(): boolean {
  try {
    if (sessionStorage.getItem('overhill.erase') !== '1') return false
    sessionStorage.removeItem('overhill.erase')
    eraseProgress()
    return true
  } catch {
    return false
  }
}

/** Ask the next game start to resume from the saved progress (the title screen's CONTINUE). */
export function requestContinue(on: boolean): void {
  try {
    if (on) sessionStorage.setItem('overhill.continue', '1')
    else sessionStorage.removeItem('overhill.continue')
  } catch {
    /* (not kept) */
  }
}

export function continueRequested(): boolean {
  try {
    return sessionStorage.getItem('overhill.continue') === '1'
  } catch {
    return false
  }
}
