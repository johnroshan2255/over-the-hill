/**
 * THE TECHNICAL DISTRICTS (2026-12-17 — docs/PLAN_lakeland.md §12; the user: "narrow paths, and the surrounding terrain
 * somewhat large so that it's possible to drive through and weave between them … cramped, claustrophobic … if you are
 * standing in one spot you shouldn't be able to see everything all at once … Ridge / Crest, Bluff / Overlook, Saddle /
 * Dip, Shoreline / Bank"; decided: in districts, sides mostly 6–15 m; then, of the terraces: "do not generate uniform
 * horizontal terracing … parallel ledge strips … build distinct, natural formations rather than repeating bands … keep
 * the slopes mostly continuous, rolling and grassy with irregular spacing and height; only expose rock on steep breaks").
 *
 * Each district is a crowd of distinct terrain MASSES, one a cell of a jittered lattice (~135 m), each its own: a long
 * RIDGE or a round KNOLL, its turn, its height (18–46 m over the land as it was), its ragged outline, now and then one
 * side pulled in to a BLUFF (≤ ~50° — nothing stretched; its top an OVERLOOK). Between them the land as it was — narrow
 * GAPS and DIPS winding between their feet; where two meet, a SADDLE (their union smoothed); a cell left empty, an open
 * HOLLOW. Raised only. Kept off the roads (their cuttings), the places' yards, the water (the masses' flanks rolling
 * down to it: a BANK) and the high ground (over ~600 m: the huge hills as they were). SCULPTED IN BLENDER (scripts/oth/techsculpt.py:
 * the masses one by one in its viewport, then by hand if wanted) and BAKED as each district's lift (public/oth/valley/
 * tech.json, tech<i>.bin) — mapPrep.techLand adds it at load; their rock by the slope alone, on the steep breaks (mapPrep.outlandRock, techRock). TECH_SHAPE: in the
 * preparation's key.
 */
export const TECH_SHAPE = 2
/** [x, z, r] — four out in the outland, one in the valley (a scan of the land: clear of the airstrips by 1.5 km, the lake
 *  country, the sea, the start and the island). */
export const TECH: readonly [number, number, number][] = [
  [-3094, 206, 1200], [-1444, 4556, 1200], [-1144, -4594, 1200], [956, 2906, 1200], [222, 972, 520],
]
/** the districts' eased edge (m) */
export const TECH_EASE = 280
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** How far into a district (x, z) is, 0 … 1, and which (−1: none). */
export function techK(x: number, z: number): { k: number; i: number } {
  let k = 0, w = -1
  for (let i = 0; i < TECH.length; i++) {
    // (surely outside — a millimetre to spare — without the root: the map's preparation asks this of every grid cell,
    //  0.26 s of it — 2026-12-18, the load; the same answer)
    const T = TECH[i], cx = T[0], cz = T[1], r = T[2], dx = x - cx, dz = z - cz
    if (dx * dx + dz * dz > (r + 0.001) * (r + 0.001)) continue
    const d = Math.hypot(dx, dz)
    if (d >= r) continue
    const kk = 1 - sm(r - TECH_EASE, r, d)
    if (kk > k) { k = kk; w = i }
  }
  return { k, i: w }
}
