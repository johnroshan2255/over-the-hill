/// <reference lib="webworker" />
/**
 * The MAP LOADER's worker (MapData.load): fetches a world's files and computes what the game derives from them
 * (mapPrep.ts) off the main thread; the arrays come back transferred — no copy.
 */
import { prepareMap, transferables } from './mapPrep'

self.onmessage = async (e: MessageEvent<{ id: number; base: string; leaf: number; ways?: boolean; whole?: boolean; courts?: boolean; vales?: boolean; banks?: boolean; sculpt?: boolean; knolls?: boolean; rough?: boolean; orock?: boolean; cliffs?: boolean; peaks?: boolean; soften?: boolean; walls?: boolean; paths?: boolean; beds?: boolean; joins?: boolean; isle?: boolean; mounds?: boolean; outcrops?: boolean; landdry?: boolean; wet?: boolean; sea?: boolean; terraces?: boolean; tech?: boolean; towerramp?: boolean; reroute?: boolean; roll?: boolean; wetriver?: boolean; rgrade?: boolean; grove?: boolean; crown?: boolean; bluff?: boolean; cache?: boolean }>) => {
  const { id, base, leaf, ways, whole, courts, vales, banks, sculpt, knolls, rough, orock, cliffs, peaks, soften, walls, paths, beds, joins, isle, mounds, outcrops, landdry, wet, sea, terraces, tech, towerramp, reroute, roll, wetriver, rgrade, grove, crown, bluff, cache } = e.data
  try {
    const p = await prepareMap(base, leaf, (f) => self.postMessage({ id, progress: f }), { ways, whole, courts, vales, banks, sculpt, knolls, rough, orock, cliffs, peaks, soften, walls, paths, beds, joins, isle, mounds, outcrops, landdry, wet, sea, terraces, tech, towerramp, reroute, roll, wetriver, rgrade, grove, crown, bluff, cache })
    self.postMessage({ id, map: p }, transferables(p))
  } catch (err) {
    self.postMessage({ id, error: String(err) })
  }
}
