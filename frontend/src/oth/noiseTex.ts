import * as GFX from './gfx'

/**
 * The PAINT texture: one tileable 256² RGBA8 noise generated at boot (no download), sampled in world space at a few
 * scales by the ground, grass and later the rocks / trees — the brush-like breakup of the painterly style:
 *   R  soft blotches (fbm, 5 octaves)          G  a second, independent fbm
 *   B  brush strokes (fbm stretched 1 : 6)       A  cells (Worley F1: rock facets, pebbles)
 * Linear filtering + mipmaps + repeat, so far samples average out to grey (no shimmer).
 */
import { N, paintData } from './paintNoise'
export { paintData, samplePaint } from './paintNoise'

export function createPaintTexture(): GFX.DataTexture {
  const data = paintData()
  const t = new GFX.DataTexture(data, N, N, GFX.RGBAFormat, GFX.UnsignedByteType)
  t.wrapS = t.wrapT = GFX.RepeatWrapping
  t.minFilter = GFX.LinearMipmapLinearFilter
  t.magFilter = GFX.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
