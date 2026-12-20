import * as GFX from './gfx'

/**
 * THE LEAF TEXTURE (generated at boot, no download): a 512² RGBA atlas of 4 LEAF CLUSTERS, 256² each — ~80 tiny
 * separate leaves per cluster (round-ish, a little pointed, ~16–22 px long), scattered over an irregular blob, denser
 * in its middle, sparse at its ragged edge, with GAPS between them (transparent: the sky shows through). Broadleaf
 * crowns are built from cards showing these clusters (treeGeometry `broadleafGeometry`) — OTH's crowns: many small
 * leaves, not big shapes (the user: "each leaf small and separated, the sky seen between them").
 *   R  the leaf's tone (each leaf its own, lit a little from its upper side)
 *   G  its depth in the cluster (lower toward the middle: ambient occlusion)
 *   A  coverage (antialiased edges; the shader's alpha test is mip-corrected, MSAA tiers use alpha-to-coverage)
 * The transparent texels keep a mid tone (no dark fringe when the mipmaps average them in).
 */
export { LEAF_TILES } from './leafPaint'
import { paintFrond, paintGreatLeaf, paintLeaf } from './leafPaint'
/** The atlases painted in a worker (prepareLeafTextures), taken when a texture is first made — none: painted here. */
const ready: { leaf?: Uint8Array; great?: Uint8Array; frond?: Uint8Array } = {}
let preparing: Promise<void> | null = null
/** THE LEAVES PAINTED OFF THE MAIN THREAD (2026-12-20 — "Page Unresponsive" on a small device): begun while the map
 *  loads (oth/main.ts), awaited before the world's first step that needs them (World.build); a worker that fails or
 *  takes over 30 s — the textures painted here as before. */
export function prepareLeafTextures(): Promise<void> {
  return (preparing ??= new Promise<void>((done) => {
    let w: Worker
    try { w = new Worker(new URL('./leafTex.worker.ts', import.meta.url), { type: 'module' }) } catch { done(); return }
    const end = () => { clearTimeout(t); w.terminate(); done() }
    const t = setTimeout(end, 30000)
    w.onmessage = (e: MessageEvent<{ leaf: Uint8Array; great: Uint8Array; frond: Uint8Array }>) => { Object.assign(ready, e.data); end() }
    w.onerror = end
    w.postMessage({ shard: SHARD })
  }))
}

export function createLeafTexture(): GFX.DataTexture {
  return (leafTex ??= shared(makeLeafTexture()))
}
let leafTex: GFX.DataTexture | null = null
/** Made once for every world (~70 ms of painting — World.dispose leaves `shared` textures be). */
function shared(t: GFX.DataTexture): GFX.DataTexture { t.userData.shared = true; return t }

function makeLeafTexture(): GFX.DataTexture {
  const data = ready.leaf ?? paintLeaf()
  const tex = new GFX.DataTexture(data, 512, 512, GFX.RGBAFormat, GFX.UnsignedByteType)
  tex.minFilter = GFX.LinearMipmapLinearFilter
  tex.magFilter = GFX.LinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = GFX.ClampToEdgeWrapping
  tex.anisotropy = 4
  tex.colorSpace = GFX.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * THE GREAT TREE'S LEAVES (2026-12-10 — the World Tree, the user: "leaves are just a blob and some normal leaves on it;
 * I need it exactly like leaves"): the same atlas (512², 4 clusters, R tone · G depth · A coverage — read by
 * `leafCard`), but each cluster a FULL SPRAY of ~110 pointed leaves lying over one another — the outer ones first
 * and darker, the ones nearer its middle over them and lighter, each with its midrib, its tip paler, a soft shadow
 * under it on the leaves below — solid through its middle, its edge the leaves' own points. A card of it is a bough's
 * end of leaves, not a sprinkle of dots: laid over a leaf mass like shingles the mass is leaves all through.
 */
export function createGreatLeafTexture(): GFX.DataTexture {
  return (greatTex ??= shared(makeGreatLeafTexture()))
}
let greatTex: GFX.DataTexture | null = null

function makeGreatLeafTexture(): GFX.DataTexture {
  const data = ready.great ?? paintGreatLeaf()
  const tex = new GFX.DataTexture(data, 512, 512, GFX.RGBAFormat, GFX.UnsignedByteType)
  tex.minFilter = GFX.LinearMipmapLinearFilter
  tex.magFilter = GFX.LinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = GFX.ClampToEdgeWrapping
  tex.anisotropy = 4
  tex.colorSpace = GFX.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/** A leaf card's texel (leafTexture.ts): tone (r), depth (g), coverage (a, mip-corrected). cardUv ∈ −1…1,
 *  lz = 1 + tile + tint × 0.9. Fragment shaders only (derivatives). */
export const LEAF_GLSL = /* glsl */ `
uniform sampler2D uLeafTex;
vec4 leafCard(vec2 cardUv, float lz) {
  float tile = floor(lz) - 1.0;
  vec2 uv = (vec2(mod(tile, 2.0), floor(tile / 2.0)) + (cardUv * 0.5 + 0.5) * 0.985 + 0.0075) * 0.5;
  vec4 t = texture(uLeafTex, uv);
  vec2 px = uv * 512.0;
  float lod = max(0.0, 0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
  t.a = clamp(t.a * (1.0 + 0.35 * lod), 0.0, 1.0);
  return t;
}
`

/**
 * THE FROND TEXTURE (generated at boot, no download): a 1024 × 512 RGBA atlas of 4 spruce BRANCH PLATES, 512 × 256
 * each — the user's references (Over the Hill's pines): every branch one solid flat PLATE, its length along x (the
 * base at the left), across y: a narrow CORE running out to a long END SPIKE, and off both its edges long thin
 * SPIKES (each "leaf" of the plate) sweeping forward toward the end — irregular in length, angle and spacing, short by
 * the trunk, longest past the middle, a pair flanking the end spike (the jagged end) — every end ROUNDED into a soft
 * lobe. Inside a smooth, softly mottled tone: dark at the plate's start by the trunk, lighter toward the end and out
 * along the spikes. The spruce's fronds show it (treeGeometry `spruceGeometry`).
 *   R  tone (mottled)   G  depth (dark at the base … 1 at the end)   A  coverage (3 × 3 supersampled, rounded:
 *   a soft ramp round the edge, cut at 0.5)
 * The transparent texels keep a mid tone (no dark fringe when the mipmaps average them in).
 */
export function createFrondTexture(): GFX.DataTexture {
  return (frondTex ??= shared(makeFrondTexture()))
}
let frondTex: GFX.DataTexture | null = null

/** THE SHARDS (2026-12-17 — the user's OTH frames zoomed in: every branch a flat plate of one colour cut into long SHARP
 *  flame-like points swept forward, crisp edged, no soft lobes, the tone flat along it): the spikes more, longer, swept
 *  further, the ends left sharp, the tone flatter. `?shard=0`: the rounded plates as they were. Same texture, same cost. */
const SHARD = typeof location === 'undefined' || new URLSearchParams(location.search).get('shard') !== '0'
function makeFrondTexture(): GFX.DataTexture {
  const data = ready.frond ?? paintFrond(SHARD)
  const tex = new GFX.DataTexture(data, 1024, 512, GFX.RGBAFormat, GFX.UnsignedByteType)
  tex.minFilter = GFX.LinearMipmapLinearFilter
  tex.magFilter = GFX.LinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = GFX.ClampToEdgeWrapping
  tex.anisotropy = 4
  tex.colorSpace = GFX.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/** A frond card's texel (createFrondTexture): tone (r), depth (g), coverage (a, mip-corrected). s 0 (the base) … 1
 *  (the tip) along it, c −1…1 across, lz = 1 + tile + tint × 0.9. Fragment shaders only (derivatives). */
export const FROND_GLSL = /* glsl */ `
uniform sampler2D uFrondTex;
vec4 frondCard(float s, float c, float lz) {
  float tile = floor(lz) - 1.0;
  vec2 uv = (vec2(mod(tile, 2.0), floor(tile / 2.0)) + vec2(s * 0.99 + 0.005, (c * 0.5 + 0.5) * 0.98 + 0.01)) * 0.5;
  vec4 t = texture(uFrondTex, uv);
  vec2 px = uv * vec2(1024.0, 512.0);
  float lod = max(0.0, 0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
  t.a = clamp(t.a * (1.0 + 0.35 * lod), 0.0, 1.0);
  return t;
}
`

/** THE GRASS CLUMP (2026-12-17 — the user's OTH zoom: their grass a CARD a clump, "a solid, opaque base at the bottom and
 *  spiky, jagged grass-blade tips painted along the top edge"): 256 square, alpha only — the colour is the card's own
 *  (Grass.ts GCARD). Row 0 the card's root. SEAMLESS along u (it repeats along a card at a fixed size in the world —
 *  a wider card shows more of it, never stretched): a solid base to ~30 %, ~26 thin sharp blades out of it, their
 *  heights uneven; the edges soft over ~1.5 texels so the mips keep their shape far off. */
export function createClumpTexture(): GFX.DataTexture {
  return (clumpTex ??= shared(makeClumpTexture()))
}
let clumpTex: GFX.DataTexture | null = null

function makeClumpTexture(): GFX.DataTexture {
  const N = 256
  const data = new Uint8Array(N * N * 4)
  for (let i = 0; i < N * N; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255 }
  let s = 0x6c4a3f11
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const n = 26
  const blades: { cx: number; y0: number; w: number; h: number; lean: number }[] = []
  for (let i = 0; i < n; i++) blades.push({
    cx: (i + 0.5 + (rnd() - 0.5) * 0.6) / n, y0: 0.15 + 0.12 * rnd(),
    w: 0.022 + 0.016 * rnd(), h: 0.6 + 0.4 * rnd(), lean: 0.02 + 0.06 * rnd(),
  })
  const px = 1.5 / N
  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) / N
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N
      let cov = (0.28 + 0.04 * Math.sin(Math.PI * 4 * u) - v) / px
      for (const bl of blades) {
        if (v < bl.y0 || v > bl.h + px) continue
        const q = (v - bl.y0) / (bl.h - bl.y0)
        let du = u - (bl.cx + bl.lean * q * q); du -= Math.round(du)
        cov = Math.max(cov, (bl.w * Math.pow(Math.max(0, 1 - q), 0.85) - Math.abs(du)) / px)
      }
      data[(y * N + x) * 4 + 3] = Math.round(Math.max(0, Math.min(1, cov * 0.5 + 0.5)) * 255)
    }
  }
  const tex = new GFX.DataTexture(data, N, N, GFX.RGBAFormat, GFX.UnsignedByteType)
  tex.minFilter = GFX.LinearMipmapLinearFilter
  tex.magFilter = GFX.LinearFilter
  tex.generateMipmaps = true
  tex.wrapS = GFX.RepeatWrapping
  tex.wrapT = GFX.ClampToEdgeWrapping
  tex.anisotropy = 4
  tex.colorSpace = GFX.NoColorSpace
  tex.needsUpdate = true
  return tex
}
