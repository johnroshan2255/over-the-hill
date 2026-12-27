import { store } from './store'
import { cleanUpgrades, type Upgrades } from './gameplay/vehicle/upgrades'

/**
 * THE JOURNAL — what the player has found and earned, kept in this browser (localStorage) like the journey (save.ts):
 * COINS (places discovered, camps, the Wardens' secrets). (The SUPPLY CRATES — ~70 to drive into, 25 ◆ each — were
 * taken out of the game 2026-11-27 at the user's word; an old save's `crates` is dropped, its coins kept.) (The paints are FREE since 2026-11-16 — the user:
 * "the car's colour change is based on collecting money — remove that, it must be free"; `paints`, what was bought,
 * stays in the save's shape and is no longer read.) Where the landmarks / camps were
 * found stays where Landmarks.ts keeps it (`oth.found.<map>`). The backend's save API takes the same shape later.
 */
export interface Journal {
  v: 1
  coins: number
  /** (paints bought, #rrggbb — before they were free: kept in the shape, not read) */
  paints: string[]
  /** How many there are to find in each world (the game writes them; the title screen's journal shows x / n). */
  totals?: Record<string, { places: number }>
  /** THE CAR CHOSEN AT THE START (2026-12-27 — StartPick.ts: one of three, free; the other two only bought). None: a
   *  journey from before it — the Offroader, everyone's then, still is. */
  starter?: string
  /** THE CARS OWNED (2026-11-28 — docs/PLAN_explore.md §6: bought in the GARAGE with ◆; the Offroader is everyone's). */
  cars?: string[]
  /** REPAIR KITS carried (2026-11-29 — the user: "when the car is damaged too much the user can buy a repair kit and
   *  use it"): bought and used from the action wheel, anywhere — KIT */
  kits?: number
  /** PETROL CANS carried (2026-12-12 — docs/PLAN_fuel_chute.md §5.3): a quarter tank each, bought at a pump — CAN */
  cans?: number
  /** A PARACHUTE carried (2026-12-12 — docs/PLAN_fuel_chute.md §6.1): bought at an airstrip, one at a time, used up by
   *  a jump — CHUTE */
  chutes?: number
  /** THE GARAGE'S UPGRADES (2026-12-03 — docs/GARAGE.md): each car's parts, fitted and bought (gameplay/vehicle/upgrades.ts). */
  upgrades?: Record<string, Upgrades>
  /** THE 7-DAY BONUS (2026-12-27 — oth/Daily.ts): how many gifts taken, and the (local) day of the last. */
  daily?: { n: number; day: number }
}

/** A NEW PAINT at the garage (2026-12-03 — the user: "colour change … each needs money"; free from 2026-11-16 till
 *  then): what a respray costs. An event's paint, once earned, is free. */
export const PAINT_PRICE = 150

/** A REPAIR KIT: its price (◆) and how many can be carried. A shop mends for what the damage costs — cheaper for a
 *  scrape; a kit is a flat price, anywhere: worth it when the car is badly hurt or far from a shop. */
export const KIT = { price: 200, carry: 3 } as const
/** A PETROL CAN (2026-12-12 — the user: "5 petrol cans at most a player, 50 each"): a quarter of the tank. */
export const CAN = { price: 50, carry: 5, share: 0.25 } as const

/** A PARACHUTE (2026-12-12 — the user: "only a parachute user can get out [of a flying plane]"): bought at an
 *  airstrip's circle; one carried. */
export const CHUTE_BUY = { price: 150, carry: 1 } as const

/** What finding things pays. */
export const REWARD = { place: 60, camp: 30, hidden: 100, tower: 250, tow: 25 } as const

/** WHAT EACH CAR COSTS in the GARAGE (◆ — docs/PLAN_explore.md §6): the small ones, the pickups and boxes, the big
 *  ones. The one chosen at the start is yours (`starter`). */
const SMALL = ['steppe', 'lynx', 'scoutling', 'eightyeight'], BIG = ['wayfarer', 'grandwagon', 'boar', 'woodbox']
export function carPrice(id: string): number { return SMALL.includes(id) ? 400 : BIG.includes(id) ? 1500 : 800 }
/** Is car `id` owned? (the start's — the Offroader where none was chosen —, those bought; and whichever car a journey was already in before the prices came) */
export function owns(j: Journal, id: string): boolean { return id === (j.starter ?? 'offroader') || !!j.cars?.includes(id) }

const KEY = 'overhill.journal.v1'

export function loadJournal(): Journal {
  try {
    const j = JSON.parse(store.getItem(KEY) ?? 'null') as Journal | null
    // (totals were the valley's alone before the desert: { places } — then with `crates` beside it)
    const t = j?.totals as Journal['totals'] | { places: number } | undefined
    const totals = t && typeof (t as { places?: unknown }).places === 'number' ? { valley: { places: (t as { places: number }).places } } : (t as Journal['totals'])
    if (j && j.v === 1) {
      const upgrades: Record<string, Upgrades> = {}
      for (const [car, u] of Object.entries(j.upgrades ?? {})) { const c = cleanUpgrades(u); if (Object.keys(c).length) upgrades[car] = c }
      return { v: 1, coins: j.coins | 0, paints: j.paints ?? [], totals, ...(typeof j.starter === 'string' ? { starter: j.starter } : {}), ...(j.daily && j.daily.n > 0 ? { daily: { n: Math.min(7, j.daily.n | 0), day: j.daily.day | 0 } } : {}), cars: j.cars ?? [], kits: Math.max(0, Math.min(KIT.carry, j.kits ?? 0) | 0), cans: Math.max(0, Math.min(CAN.carry, j.cans ?? 0) | 0), chutes: Math.max(0, Math.min(CHUTE_BUY.carry, j.chutes ?? 0) | 0), upgrades }
    }
  } catch {
    /* (fresh) */
  }
  // A NEW PLAYER'S (a first game, or a NEW GAME — save.ts erases the journal): ◆ 100 and two repair kits in the boot
  // (2026-12-11, the user: "for the new game give them 2 repair kits and 100 money")
  return { v: 1, coins: NEW_COINS, paints: [], kits: NEW_KITS, cans: NEW_CANS }
}
export const NEW_COINS = 100, NEW_KITS = 2, NEW_CANS = 1

export function saveJournal(j: Journal): void {
  try {
    store.setItem(KEY, JSON.stringify(j))
  } catch {
    /* (not kept) */
  }
}

