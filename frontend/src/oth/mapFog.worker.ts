/// <reference lib="webworker" />
import { noiseVolume } from './mapFogNoise'

/** (MapFog.prepare) the 64³ noise volume made here and handed back without a copy. */
self.onmessage = (e: MessageEvent<{ n: number }>) => {
  const v = noiseVolume(e.data.n)
  self.postMessage(v, [v.buffer])
}
