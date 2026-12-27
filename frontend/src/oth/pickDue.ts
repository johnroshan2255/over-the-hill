/** THE START'S CAR TO BE CHOSEN? (StartPick.ts — 2026-12-27) — asked by the title's preload (src/main.ts) and the game
 *  alike: a player with no journey kept, no car chosen or bought, no tower climbed. Never where a test's address puts the
 *  car somewhere (?x= ?at= ?car=); a harness's ?save=0 run only with ?pick=1; ?pick=0: never. */
import { urlParams } from '../devtools'
import { loadJournal } from '../journal'
import { loadProgress } from '../save'
import { store } from '../store'

/** The three, as they stand from the left: small and quick, the all-rounder (the middle one — `spawn`), the pickup. */
export const PICK_CARS = ['bronc', 'offroader', 'sierra'] as const

export function pickDue(): boolean {
  const q = urlParams()
  if (q.get('pick') === '0' || (q.get('save') === '0' && q.get('pick') !== '1')) return false
  if (['x', 'z', 'at', 'car', 'benchmark', 'coop', 'intro'].some((k) => q.has(k) && q.get(k) !== '0')) return false
  if (q.get('save') === '0') return true
  const j = loadJournal()
  let towers = 0
  try { const r = JSON.parse(store.getItem('oth.regions.valley') ?? '[]') as unknown; towers = Array.isArray(r) ? r.length : 0 } catch { /* (none) */ }
  return !loadProgress() && !j.starter && !j.cars?.length && !towers
}
