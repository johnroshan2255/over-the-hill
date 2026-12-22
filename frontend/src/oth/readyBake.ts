/** THE MAP PREPARED BY THE BUILD (ready.ts): run in Node by scripts/oth/ready.mjs — the default's preparation, packed, and
 *  what's placed on it (planBake.ts). */
import { fromReadyFile, prepareMap, type PreparedMap } from './mapPrep'
import { bakePlans } from './planBake'
import type { Plans } from './plans'
import type { KeptPrep } from './prepCache'
import { prepOptions } from './prepOptions'
import { addPlans, boxGround, packReady } from './ready'
import { loadWardens } from './wardenRec'

type Zip = (u: Uint8Array, quick?: boolean) => Uint8Array
export async function bake(base: string, gz: Zip): Promise<{ file: Uint8Array; made: PreparedMap }> {
  let k: KeptPrep | null = null
  const made = await prepareMap(base, 64, undefined, { ...prepOptions(() => null), cache: false, bake: (a) => { k = a } })
  if (!k) throw new Error('the preparation gave nothing to pack')
  return { file: packReady(k, gz), made }
}
export const read = (file: Uint8Array): Promise<PreparedMap> => fromReadyFile(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, 64)
/** (given its own copy of the map, read back: placing changes it) */
export async function place(base: string, file: Uint8Array, gz: Zip, ungz: Zip): Promise<{ file: Uint8Array; plans: Plans }> {
  const rec = await loadWardens(base)
  if (!rec) throw new Error("the Wardens' recorded plan (wardens.pk) could not be read")
  const p = await read(file), ground = boxGround(p.innerH.slice(), p.meta.inner), plans = await bakePlans(p, rec)
  return { file: addPlans(file, plans, ground, gz, ungz), plans }
}
