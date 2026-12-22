import type { PlacesOut } from './Places'
import type { SitePlan } from './Sites'

/** WHAT THE BUILD PLACED (planBake.ts — 2026-12-22, the load on a Chromebook): the small things (Places.ts placeThings) and
 *  the new sites (Sites.ts planSites) — seeded, the same for everyone, ~1 s of a slow CPU's load and half a megabyte to
 *  send. Shipped with the prepared map (ready.ts); `trees`: how many stood in the valley when they were placed. */
export interface Plans { trees: number; placed: PlacesOut; sites: SitePlan; /** the valley's trees and bushes themselves (placeTrees / placeBushes 'box', their own numbers) */ woods?: Float32Array; scrub?: Float32Array; wardens?: LaidWardens }
/** THE WARDENS' PLAN as it stands (Wardens.ts layWardens): the recording's own form (wardenRec.ts) of the finished plan —
 *  in place of the recording (wardens.pk, 1.8 MB, not fetched then) — and the outland's rock texels it let down. */
export interface LaidWardens { plan: Uint8Array; rockAt: Uint32Array; rock: Uint8Array }

/** The URL switches that change the rocks, the trees or the things themselves: any of them, and nothing baked is used. */
const TOUCH = ['wardens', 'wshape', 'grove', 'isle', 'wet', 'marsh', 'outland', 'placed', 'sites', 'bluff', 'orockmodels', 'orocks', 'zones', 'walls', 'crags', 'cragsroad', 'pillars', 'verge', 'orock2', 'narrowrocks', 'lanerocks', 'pockets', 'rockshape', 'oprops',
  'woods', 'full', 'wettrees', 'olate', 'look', 'wkit', 'wkitrot', 'wkittx', 'wkittz', 'wsettle', 'paths', 'wplan', 'ledges', 'ocrop', 'ways', 'slides', 'park', 'oveg', 'ogroups', 'oroads', 'burnt']
/** May the baked plans be used under these switches? (?placed=0: never — the A/B) */
export function plansFit(q: URLSearchParams): boolean { return !TOUCH.some((k) => q.has(k)) }
