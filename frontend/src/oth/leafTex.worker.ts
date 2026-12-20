// (leafTexture.ts prepareLeafTextures) the leaf, the World Tree's leaf and the frond atlases painted here — leafPaint.ts
import { paintFrond, paintGreatLeaf, paintLeaf } from './leafPaint'
self.onmessage = (e: MessageEvent<{ shard: boolean }>) => {
  const leaf = paintLeaf(), great = paintGreatLeaf(), frond = paintFrond(e.data.shard)
  ;(self as unknown as Worker).postMessage({ leaf, great, frond }, [leaf.buffer, great.buffer, frond.buffer])
}
