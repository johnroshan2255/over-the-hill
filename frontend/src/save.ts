/**
 * PROGRESS — where the player's journey stands, kept in this browser (localStorage) for now; the backend's save API
 * (backend/, `PUT /v1/saves/:player`) takes the same shape when the game moves to it. Saved every 20 s while playing
 * and when the page is hidden or closed (main.ts); the title screen's CONTINUE starts from it.
 */
import { store } from './store'
import { DEFAULTS, DEVICE, loadSettings, saveSettings, type Settings } from './settings'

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
    const p = JSON.parse(store.getItem(KEY) ?? 'null') as Progress | null
    return p && p.v === 1 && Number.isFinite(p.x) && Number.isFinite(p.z) ? p : null
  } catch {
    return null
  }
}

export function saveProgress(p: Progress): void {
  try {
    // (CrazyGames keeps 1 MB a player: the damage once, `saveDamage` — every car wrecked to its limit was 1 073 KB, both copies)
    store.setItem(KEY, JSON.stringify(store.remote ? { ...p, damage: undefined } : p))
  } catch {
    /* (not kept) */
  }
}

/**
 * WHERE YOU WERE IN EACH CO-OP WORLD (2026-12-15 — the user, back in a session after a reload, set down at the start:
 * "i should be at the plane … even in coop u should keep my position saved"): the journey's place stays solo's
 * (CONTINUE), and each co-op world keeps its own — where your ride last stood on the ground in it. Coming back to that
 * world you're set down there (main.ts), not by its host; a world you've never been in, by its host as before.
 * The last 20 worlds; a NEW GAME erases them with the rest (`overhill.*`).
 */
export interface CoopPlace { x: number; z: number; heading: number; savedAt: number }
const COOP_PLACE_KEY = 'overhill.coopplace.v1'
function coopPlaces(): Record<string, CoopPlace> {
  try {
    const d = JSON.parse(store.getItem(COOP_PLACE_KEY) ?? 'null') as Record<string, CoopPlace> | null
    return d && typeof d === 'object' ? d : {}
  } catch {
    return {}
  }
}
export function loadCoopPlace(world: string): CoopPlace | null {
  const p = coopPlaces()[world]
  return p && Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.heading) ? p : null
}
/** Where you last were, in any session or solo — whichever is the later: a session of your own begins there. */
export function lastPlace(map: string): CoopPlace | null {
  const p = loadProgress(), all = Object.values(coopPlaces()).filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.z) && Number.isFinite(q.heading))
  if (p && p.map === map && Number.isFinite(p.x) && Number.isFinite(p.z)) all.push({ x: p.x, z: p.z, heading: p.heading, savedAt: p.savedAt })
  return all.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null
}
export function saveCoopPlace(world: string, p: CoopPlace): void {
  const all = coopPlaces()
  delete all[world]
  all[world] = p
  const keep = Object.entries(all).sort((a, b) => b[1].savedAt - a[1].savedAt).slice(0, 20)
  try {
    store.setItem(COOP_PLACE_KEY, JSON.stringify(Object.fromEntries(keep)))
  } catch {
    /* (not kept) */
  }
}

/**
 * THE CARS' DAMAGE, THE PLAYER'S — kept by itself (2026-12-10 — the user: "if the car has broken, then when we continue
 * the next day the issues still need to persist for that user"). The journey's save keeps it (`Progress.damage`) but only
 * a SOLO journey is saved: a car wrecked in co-op came back whole the next time its player joined — leaving and coming
 * back mended it for nothing, when it wants a tow to a garage. Now every damaged car's blows are kept here in solo AND
 * co-op, and put back on the car wherever its player next plays; a NEW GAME erases it with the rest (`overhill.*`).
 * null: nothing kept yet (an older save's `damage` is used then).
 */
const DAMAGE_KEY = 'overhill.damage.v1'
export function loadDamage(): Record<string, unknown> | null {
  try {
    const d = JSON.parse(store.getItem(DAMAGE_KEY) ?? 'null') as { v?: number; cars?: Record<string, unknown> } | null
    return d && d.v === 1 && d.cars && typeof d.cars === 'object' ? d.cars : null
  } catch {
    return null
  }
}
/** (a tenth of a millimetre is enough for a blow: 17 digits a number were most of its size — whole numbers as they are) */
const short = (_: string, v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v)
export function saveDamage(cars: Record<string, unknown>): void {
  try {
    store.setItem(DAMAGE_KEY, JSON.stringify({ v: 1, ...(store.remote ? {} : { savedAt: Date.now() }), cars }, store.remote ? short : undefined))
  } catch {
    /* (not kept) */
  }
}

/**
 * PETROL, THE PLAYER'S (2026-12-12 — docs/PLAN_fuel_chute.md §5): each car's tank (0 … 1, a car not in it full) — kept
 * as the damage is, by itself, in solo AND co-op: the tank you left a friend's game with is the tank you come back to.
 * The cans carried are the journal's (`cans`, with the repair kits). A NEW GAME erases it with the rest.
 */
const FUEL_KEY = 'overhill.fuel.v1'
export function loadFuel(): Record<string, number> {
  try {
    const d = JSON.parse(store.getItem(FUEL_KEY) ?? 'null') as { v?: number; cars?: Record<string, unknown> } | null
    const out: Record<string, number> = {}
    if (d && d.v === 1 && d.cars && typeof d.cars === 'object') for (const [k, v] of Object.entries(d.cars)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(1, v))
    return out
  } catch {
    return {}
  }
}
export function saveFuel(cars: Record<string, number>): void {
  try {
    store.setItem(FUEL_KEY, JSON.stringify({ v: 1, cars }))
  } catch {
    /* (not kept) */
  }
}

/**
 * A NEW GAME ERASES THE PROGRESS (2026-11-29, the user: "if we start a new game it will delete all their progress —
 * show a warning before that: all the maps unlocked, all the money, all things"): the journey, the journal (money,
 * cars bought, repair kits), the weapons found and their pick-ups, the regions unlocked, the places found, the notes
 * read, the Wardens' vaults opened and their script learned, the survey notes' land explored — in every world (since
 * 2026-12-09 everything the game keeps but KEEP's, below). Kept: the screen's and sound's settings,
 * the player's name and id for co-op. The title screen asks first (Menu: NEW GAME → the warning); it is done
 * on the NEXT load (`eraseRequested`, main.ts), before the game reads any of it — the game behind the title has it
 * in hand already, and would save it again on its way out.
 */
// EVERYTHING OF THE PLAYER'S (2026-12-09, night — the user: "when I start a new game it's not showing the helpers —
// make sure all data of the user gets deleted and make a new start"): every key the game keeps (`overhill.*`, `oth.*`)
// is erased — what's yet to come too — but KEEP's: the co-op ACCOUNT (name, id, its friends and what events earned it
// on the server — not a journey's), the device's own facts (a shader fallback, the tab slots' beats) and the
// developer's perf marks, the players muted in chat. THE HELPERS SHOW AGAIN: the tour's, the tips' and How to play's
// marks erased (kept "once a player" from 12-09 noon till now). THE SETTINGS: the game's own back to the defaults —
// the car picked and its paints (a new game started in the last bought car and the start gave it free), the gearbox,
// the aids, the companion…; the screen's and the sound's kept (quality, resolution, the grass thinning, the frame limit, the renderer, anti-aliasing, the fps
// overlay, the rain's drops, sound, the announcer).
const KEEP = ['overhill.player.v1', 'overhill.bot.v1', 'overhill.slot.', 'overhill.perfmarks.', 'overhill.settings.v1', 'oth.wgslFallback', 'oth.muted']
export function eraseProgress(): void {
  try {
    // (the keys listed FIRST, then removed: an index walked while removing skips some — the order isn't kept)
    const keys = store.keys().filter((k) => (k.startsWith('overhill.') || k.startsWith('oth.')) && !KEEP.some((p) => k.startsWith(p)))
    for (const k of keys) store.removeItem(k)
    const was = loadSettings(), st: Settings = { ...DEFAULTS, paints: {} }
    for (const k of DEVICE) (st as unknown as Record<string, unknown>)[k] = was[k]
    saveSettings(st)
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
