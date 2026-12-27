/** The map's preparation's OPTIONS (mapPrep.prepareMap), in one place: MapData asks for them with the page's URL
 *  switches, the build (scripts/oth/ready.mjs) with none — the shipped preparation (ready.ts) is the default's, taken
 *  only when what's asked is the same. `get`: a URL switch's value. */
export function prepOptions(get: (k: string) => string | null, look = true, ways = true, whole = true) {
  const on = (k: string) => get(k) !== '0'
  return {
    ways, whole, courts: on('courts'), vales: on('vales'), banks: on('banks'),
    // (2026-11-17, the user: "make it exactly the same" as the valley — the lowlands' mesas and terraces are none of the
    //  valley's: off; ?sculpt=1 brings them back — the knolls are the valley's shape, mapPrep.sculptKnolls)
    sculpt: get('sculpt') === '1',
    knolls: on('knolls'), rough: on('orough'), orock: on('orock2'),
    // (?cliffs=1: the hills stepped into strata again — OFF since 2026-11-13, the user: "the terrain rises and we show rock
    //  texture, but we use a pattern of 'm' or zigzag — remove any patterns like that")
    cliffs: look && get('cliffs') === '1', peaks: look && on('peaks'),
    soften: on('soften'), walls: get('walls') !== '1', paths: on('paths'), beds: on('beds'), joins: on('joins'), isle: on('isle'),
    mounds: on('mounds'), outcrops: on('outcrops'), landdry: on('landdry'), wet: on('wet'), sea: on('sea'), terraces: get('terraces') === '1',
    tech: on('tech'), towerramp: on('towerramp'), reroute: on('reroute'), roll: on('roll'), wetriver: on('wetriver'), rgrade: on('rgrade'),
    grove: on('grove') && on('grovepools'), crown: on('knollpad'), base: on('base'), bluff: on('bluff'),
  }
}
export type PrepOptions = ReturnType<typeof prepOptions>
const NONE = JSON.stringify(prepOptions(() => null))
/** Are these the default's — what the shipped preparation was made with? */
export function isDefaultPrep(o: PrepOptions): boolean { return JSON.stringify(o) === NONE }
