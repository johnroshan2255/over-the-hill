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
export const LEAF_TILES = 2 // per side

export function createLeafTexture(): GFX.DataTexture {
  return (leafTex ??= shared(makeLeafTexture()))
}
let leafTex: GFX.DataTexture | null = null
/** Made once for every world (~70 ms of painting — World.dispose leaves `shared` textures be). */
function shared(t: GFX.DataTexture): GFX.DataTexture { t.userData.shared = true; return t }

function makeLeafTexture(): GFX.DataTexture {
  const N = 512, T = N / LEAF_TILES
  const data = new Uint8Array(N * N * 4)
  for (let i = 0; i < N * N; i++) { data[i * 4] = 150; data[i * 4 + 1] = 200; data[i * 4 + 2] = 0; data[i * 4 + 3] = 0 }
  let s = 0x5eed1eaf
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  for (let tile = 0; tile < LEAF_TILES * LEAF_TILES; tile++) {
    const ox = (tile % LEAF_TILES) * T, oy = Math.floor(tile / LEAF_TILES) * T
    const cx = T / 2, cy = T / 2, R = T * 0.44
    // an irregular outline: the radius wobbles round the cluster (3 harmonics)
    const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28]
    const edge = (a: number) => R * (0.82 + 0.1 * Math.sin(3 * a + ph[0]) + 0.06 * Math.sin(5 * a + ph[1]) + 0.04 * Math.sin(8 * a + ph[2]))
    const placed: [number, number][] = []
    for (let tries = 0; tries < 1400 && placed.length < 80; tries++) {
      const a = rnd() * Math.PI * 2, u = Math.sqrt(rnd()), r = u * edge(a)
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r
      const L = T * (0.062 + 0.026 * rnd()), W = L * (0.68 + 0.14 * rnd())
      // keep a clear GAP to the leaves already there (the user: "more gap between the leaves"), wider toward the edge
      const gap = L * (1.02 + 0.45 * u)
      if (placed.some(([px, py]) => (px - x) ** 2 + (py - y) ** 2 < gap * gap)) continue
      placed.push([x, y])
      // pointing outward from the cluster, drooping a little, jittered
      const ang = a + (rnd() - 0.5) * 1.6 + 0.35
      const ca = Math.cos(ang), sa = Math.sin(ang)
      const tone = 0.5 + 0.5 * rnd(), depth = 0.55 + 0.45 * u * (0.7 + 0.3 * rnd())
      const ext = L + 2
      for (let py = Math.max(0, Math.floor(y - ext)); py <= Math.min(T - 1, Math.ceil(y + ext)); py++) {
        for (let px = Math.max(0, Math.floor(x - ext)); px <= Math.min(T - 1, Math.ceil(x + ext)); px++) {
          const dx = px + 0.5 - x, dy = py + 0.5 - y
          const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca // along / across the leaf
          const w = (W / 2) * (1 - 0.32 * Math.max(0, lx / (L / 2))) // (narrower toward its tip)
          const d = Math.hypot(lx / (L / 2), ly / Math.max(0.5, w))
          const cov = Math.min(1, Math.max(0, (1 - d) * Math.min(L / 2, w) + 0.5))
          if (cov <= 0) continue
          const k = ((oy + py) * N + ox + px) * 4
          // lit from its upper side, a faint midrib
          const shade = tone * (0.86 + 0.2 * (-dy / L)) * (1 - 0.12 * Math.exp(-(ly * ly) / 1.2) * (lx < L * 0.35 ? 1 : 0))
          const r = Math.round(Math.min(1, Math.max(0, shade)) * 255), g = Math.round(depth * 255)
          const old = data[k + 3] / 255
          data[k] = Math.round(r * cov + data[k] * (1 - cov))
          data[k + 1] = Math.round(g * cov + data[k + 1] * (1 - cov))
          data[k + 3] = Math.round((cov + old * (1 - cov)) * 255)
        }
      }
    }
  }
  const tex = new GFX.DataTexture(data, N, N, GFX.RGBAFormat, GFX.UnsignedByteType)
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
  const N = 512, T = N / LEAF_TILES
  const data = new Uint8Array(N * N * 4)
  for (let i = 0; i < N * N; i++) { data[i * 4] = 150; data[i * 4 + 1] = 170; data[i * 4 + 2] = 0; data[i * 4 + 3] = 0 }
  let s = 0x97ea71ea
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  for (let tile = 0; tile < LEAF_TILES * LEAF_TILES; tile++) {
    const ox = (tile % LEAF_TILES) * T, oy = Math.floor(tile / LEAF_TILES) * T, cx = T / 2, cy = T / 2
    const ph = [rnd() * 6.28, rnd() * 6.28]
    /** one leaf: its middle (x, y), pointing `ang`, long L, its tone and depth */
    const leaf = (x: number, y: number, ang: number, L: number, tone: number, depth: number) => {
      const W = L * (0.4 + 0.1 * rnd()), ca = Math.cos(ang), sa = Math.sin(ang), ext = L / 2 + 5, bend = (rnd() - 0.5) * 0.5
      const x0 = Math.max(0, Math.floor(x - ext)), x1 = Math.min(T - 1, Math.ceil(x + ext)), y0 = Math.max(0, Math.floor(y - ext)), y1 = Math.min(T - 1, Math.ceil(y + ext))
      // (pointed at both ends, widest two fifths along, its line a little bent)
      const half = (u: number) => (u <= 0 || u >= 1 ? -1 : (W / 2) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.8))
      for (let pass = 0; pass < 2; pass++) for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        // (pass 0: its shadow on what lies under it — a little down and wider; pass 1: the leaf)
        const dx = px + 0.5 - x - (pass ? 0 : 1), dy = py + 0.5 - y - (pass ? 0 : 1.8)
        const lx = dx * ca + dy * sa, u = lx / L + 0.5, ly = -dx * sa + dy * ca - bend * W * Math.sin(Math.PI * Math.min(1, Math.max(0, u)))
        const w = half(u)
        if (w < 0) continue
        const cov = Math.min(1, Math.max(0, w + (pass ? 0.5 : 1.8) - Math.abs(ly)))
        if (cov <= 0) continue
        const k = ((oy + py) * N + ox + px) * 4
        if (!pass) { data[k] = Math.round(data[k] * (1 - 0.3 * cov * (data[k + 3] / 255))); continue }
        // its tone: darker at its stalk, paler to its tip and its edge, the midrib a light line
        const across = Math.abs(ly) / Math.max(0.5, w)
        const shade = tone * (0.74 + 0.3 * u) * (0.92 + 0.12 * across) * (1 + 0.14 * Math.exp(-(ly * ly) / 1.6) * (u < 0.85 ? 1 : 0))
        const old = data[k + 3] / 255
        data[k] = Math.round(Math.min(1, Math.max(0, shade)) * 255 * cov + data[k] * (1 - cov))
        data[k + 1] = Math.round(depth * 255 * cov + data[k + 1] * (1 - cov))
        data[k + 3] = Math.round((cov + old * (1 - cov)) * 255)
      }
    }
    // (its dark middle first: no sky through the spray's heart)
    for (let py = 0; py < T; py++) for (let px = 0; px < T; px++) {
      const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy), cov = Math.min(1, Math.max(0, T * 0.3 - d))
      if (cov <= 0) continue
      const k = ((oy + py) * N + ox + px) * 4
      data[k] = 96; data[k + 1] = 90; data[k + 3] = Math.round(cov * 255)
    }
    // rings of leaves, the outer first: each pointing out from the middle, turned a little its own way
    const rings: [number, number, number, number, number][] = [[0.405, 30, 0.118, 0.56, 0.45], [0.335, 27, 0.125, 0.66, 0.56], [0.26, 22, 0.13, 0.76, 0.68], [0.185, 16, 0.13, 0.86, 0.8], [0.11, 10, 0.125, 0.94, 0.9], [0.035, 5, 0.12, 1.0, 0.97]]   // (out, how many, long, tone, depth)
    for (const [out, n, long, tone, depth] of rings) {
      const a0 = rnd() * 6.28
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * 6.28 + (rnd() - 0.5) * 0.5, r = T * out * (0.9 + 0.2 * rnd()) * (1 + 0.07 * Math.sin(3 * a + ph[0]) + 0.05 * Math.sin(5 * a + ph[1]))
        const L = T * long * (0.82 + 0.3 * rnd()), ang = a + (rnd() - 0.5) * 1.1 + 0.25
        // (never past the tile: a leaf cut by the card's edge is a straight line in the crown)
        const rr = Math.min(r, T * 0.47 - L / 2)
        leaf(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, ang, L, tone * (0.8 + 0.2 * rnd()), depth)
      }
    }
  }
  const tex = new GFX.DataTexture(data, N, N, GFX.RGBAFormat, GFX.UnsignedByteType)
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
/** THE BLADES (treeGeometry.ts BLADE — 2026-12-19, the user's OTH frame: their branch one long smooth painted stroke,
 *  a few long points at its end, a clean edge): a tile one BLADE — a tapered spear down the card's middle, slightly
 *  curved, 2–4 long points swept forward off its edges in its outer half, the edge smooth (no ragged noise), the tone
 *  dark by the trunk and light out to the tip. Same texture size, same cost. */
const BLADE_TEX = SHARD && (typeof location === 'undefined' || new URLSearchParams(location.search).get('blade') !== '0')
function makeFrondTexture(): GFX.DataTexture {
  const W = 1024, H = 512, TW = W / 2, TH = H / 2, SS = 3, SW = TW * SS, SH = TH * SS
  const data = new Uint8Array(W * H * 4)
  for (let i = 0; i < W * H; i++) { data[i * 4] = 180; data[i * 4 + 1] = 200; data[i * 4 + 2] = 0; data[i * 4 + 3] = 0 }
  let s = 0x0f2e57a1
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const smooth01 = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }
  const mask = new Uint8Array(SW * SH)
  const BLUR = BLADE_TEX ? 2 : SHARD ? 3 : 4 // (px, per box pass: the rounding of the ends — the lobes' a little: slightly rounded, a soft painted edge)
  // value noise on the atlas's texel grid (scale: divide the coordinates), 0…1
  const hash = (i: number, j: number) => (((Math.imul(i, 374761393) + Math.imul(j, 668265263)) ^ 0x5bd1e995) >>> 0) % 1000 / 1000
  const noise = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = smooth01(x - i), fy = smooth01(y - j)
    return (hash(i, j) * (1 - fx) + hash(i + 1, j) * fx) * (1 - fy) + (hash(i, j + 1) * (1 - fx) + hash(i + 1, j + 1) * fx) * fy
  }
  // plate space: u 0 (base) … 1 (end) along, v −1 … 1 across → the subsample grid
  const X = (u: number) => u * SW, Y = (v: number) => (v * 0.5 + 0.5) * SH
  /** Fill a triangle (plate space) into the mask. */
  const tri = (u0: number, v0: number, u1: number, v1: number, u2: number, v2: number) => {
    const ax = X(u0), ay = Y(v0), bx = X(u1), by = Y(v1), cx = X(u2), cy = Y(v2)
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (Math.abs(area) < 1e-6) return
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(SW - 1, Math.ceil(Math.max(ax, bx, cx)))
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(SH - 1, Math.ceil(Math.max(ay, by, cy)))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area
      if (w0 >= 0 && w1 >= 0 && 1 - w0 - w1 >= 0) mask[y * SW + x] = 1
    }
  }
  for (let tile = 0; tile < 4; tile++) {
    mask.fill(0)
    const ox = (tile % 2) * TW, oy = Math.floor(tile / 2) * TH
    // the CORE: narrow by the trunk, widest a little past the middle, then the long END SPIKE to u = 1
    const core = (u: number) => (SHARD ? 0.13 + 0.05 * smooth01(u / 0.4) : 0.1 + 0.16 * smooth01(u / 0.5)) * Math.min(1, Math.pow(Math.max(0, (1 - u) / 0.32), 1.1))
    if (!SHARD) for (let i = 0; i < 40; i++) {
      const ua = i / 40, ub = (i + 1) / 40
      tri(ua, -core(ua), ub, -core(ub), ub, core(ub))
      tri(ua, -core(ua), ub, core(ub), ua, core(ua))
    }
    // the SPIKES off both edges: base on the core's edge, the point forward and out
    // THEIR TEETH (2026-12-17, the user's frame zoomed: "each teeth of theirs look different"): SAW TEETH — the outer
    // edge a long gentle slope out to the point, the inner edge cut sharply back to the stem; lying nearly ALONG the
    // branch, each over the next so only thin slanted slits show between; very UNEVEN — a long thin flame, then a
    // stub; now and then a small second point on a tooth's back (the torn-ribbon look)
    if (BLADE_TEX) {
      // the spear: its half width (v units) along u — a narrow foot, widest at ~0.3, tapering to its point at the tip;
      // its middle line bowed a little (a painted stroke's sweep)
      const bow = (rnd() - 0.5) * 0.14, wMax = 0.8 + 0.1 * rnd(), tipU = 0.97
      const mid = (u: number) => bow * Math.sin(Math.PI * u)
      const hw = (u: number) => wMax * (0.45 + 0.55 * smooth01(u / 0.35)) * Math.min(1, Math.pow(Math.max(0, (tipU - u) / (tipU - 0.4)), 0.85))
      for (let i = 0; i < 48; i++) {
        const ua = (i / 48) * tipU, ub = ((i + 1) / 48) * tipU
        tri(ua, mid(ua) - hw(ua), ub, mid(ub) - hw(ub), ub, mid(ub) + hw(ub))
        tri(ua, mid(ua) - hw(ua), ub, mid(ub) + hw(ub), ua, mid(ua) + hw(ua))
      }
      // the long points: off each edge in the outer half, swept forward and out, uneven
      for (const side of [-1, 1]) {
        const np = 1 + Math.floor(rnd() * 2.2)
        for (let k = 0; k < np; k++) {
          const u = 0.45 + (0.4 * (k + 0.3 + 0.5 * rnd())) / np, e = mid(u) + side * hw(u) * 0.8
          const fwd = 0.14 + 0.12 * rnd(), out = (0.04 + 0.06 * rnd()) * (1.2 - u)
          tri(u - 0.07, e, u + 0.02, e, Math.min(0.99, u + fwd), mid(u + fwd) + side * (hw(Math.min(tipU, u + fwd)) + out))
        }
      }
    } else if (SHARD) {
      // A BRANCH SPRAY of FEATHERS, drawn in the card's own units (x 0…1 along, y −0.5…0.5 across — the card is as wide
      // as long, the tile twice as many texels along: v = y / 0.5): a main feather out along the middle and side
      // feathers off it, swept forward. Each a FEATHER: a thin stem, long thin uneven teeth leaving it at ~20° toward its
      // tip, each over the next (thin slits between), now and then a second small point on one, tapering to its point.
      // TORN BLADES (the user's close-ups of theirs, 2026-12-17 013505 / 013524: "see each are diff"): a branch is a
      // few broad BLADES fanned from one point, each pointing out — its upper edge a smooth curve, its END TORN into
      // three to five blunt teeth of uneven length (the longest low), a tooth or two off its underside near the end;
      // every tile its own blades (count, angles, lengths, widths, teeth), the plates mirrored at random by their roll
      const blade = (x0: number, y0: number, dir: number, len: number, w: number) => {
        const c = Math.cos(dir), sn = Math.sin(dir)
        const P = (s: number, q: number): [number, number] => [x0 + s * len * c - q * sn, (y0 + s * len * sn + q * c) / 0.5]
        const T = (s0: number, q0: number, s1: number, q1: number, s2: number, q2: number) => { const p = P(s0, q0), a = P(s1, q1), b = P(s2, q2); tri(p[0], p[1], a[0], a[1], b[0], b[1]) }
        const end = 0.7 + 0.08 * rnd()
        const wu = (s: number) => w * (0.45 + 0.55 * Math.sin(Math.PI * 0.5 * Math.min(1, s / 0.55)))
        const wl = (s: number) => wu(s) * (0.75 + 0.1 * rnd())
        for (let i = 0; i < 14; i++) {
          const sa = (i / 14) * end, sb = ((i + 1) / 14) * end
          T(sa, -wl(sa), sb, -wl(sb), sb, wu(sb)); T(sa, -wl(sa), sb, wu(sb), sa, wu(sa))
        }
        // the torn end: teeth across the width, uneven, the longest low
        const nt = 3 + Math.floor(rnd() * 3), top = wu(end), bot = -wl(end)
        for (let k = 0; k < nt; k++) {
          const f = (k + 0.5) / nt, q = top + (bot - top) * f, d = (top - bot) / nt * (0.55 + 0.15 * rnd())
          const tl = (0.1 + 0.22 * rnd()) * (0.7 + 0.6 * f)
          T(end - 0.06, q + d, end - 0.06, q - d, end + tl, q - (0.02 + 0.05 * rnd()) * len)
        }
        // a tooth or two off the underside, near the end, pointing out and down
        const nu = 1 + Math.floor(rnd() * 2)
        for (let k = 0; k < nu; k++) {
          const s = end - 0.12 - 0.18 * rnd() * (k + 1) / nu, q = -wl(s)
          T(s - 0.07, q * 0.85, s + 0.03, q * 0.85, s + 0.12 + 0.06 * rnd(), q - (0.04 + 0.05 * rnd()) * len)
        }
      }
      // a SOLID MASS the blades come out of (the user, 2026-12-17: "why the gap. its not thick enough"): full from the
      // trunk out to past the middle, its outer edge torn by the blades leaving it
      {
        const hm = (x: number) => (0.2 + 0.12 * Math.sin(Math.PI * Math.min(1, x / 0.62))) * Math.min(1, (0.66 - x) / 0.18)
        for (let i = 0; i < 20; i++) {
          const xa = (i / 20) * 0.66, xb = ((i + 1) / 20) * 0.66
          tri(xa, -hm(xa) / 0.5, xb, -hm(xb) / 0.5, xb, hm(xb) / 0.5)
          tri(xa, -hm(xa) / 0.5, xb, hm(xb) / 0.5, xa, hm(xa) / 0.5)
        }
      }
      const nb = 3 + Math.floor(rnd() * 2)
      blade(0, (rnd() - 0.5) * 0.04, -0.06 + 0.08 * rnd(), 0.92 + 0.08 * rnd(), 0.125 + 0.03 * rnd())
      for (let b = 1; b < nb; b++) {
        const side = (b % 2) ? 1 : -1
        blade(0.1 + 0.22 * rnd(), side * 0.04 * rnd(), side * (b > 2 ? 0.22 + 0.12 * rnd() : 0.45 + 0.2 * rnd()), 0.5 + 0.22 * rnd(), 0.095 + 0.025 * rnd())
      }
    }
    if (!SHARD) for (const side of [-1, 1]) {
      const n = 6 + Math.floor(rnd() * 3)
      for (let k = 0; k < n; k++) {
        const u = 0.08 + (0.72 * (k + 0.2 + 0.6 * rnd())) / n
        const env = 0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, (u + 0.05) / 0.95)) // (short by the trunk and the end)
        const reach = SHARD ? (0.75 + 0.23 * rnd()) * (0.55 + 0.45 * env) : (0.62 + 0.36 * rnd()) * env // how far out (of the half width)
        const fwd = SHARD ? 0.32 + 0.1 * rnd() : (0.1 + 0.08 * rnd()) * (0.7 + 0.6 * env) // how far forward its point sits
        const base = SHARD ? 0.04 + 0.012 * rnd() : 0.045 + 0.03 * rnd() // its base's half length along the core (their blades: broad feet, a narrow V between)
        const c = core(u) * 0.85
        tri(u - base, side * c, u + base, side * c, Math.min(0.97, u + fwd), side * Math.min(0.98, reach))
      }
      // the end: a spike either side of the end spike (a jagged three-pointed end)
      const ue = 0.8 + 0.04 * rnd()
      tri(ue - 0.05, side * core(ue - 0.05) * 0.85, ue + 0.03, side * core(ue + 0.03) * 0.85, Math.min(0.97, ue + 0.13), side * (0.3 + 0.12 * rnd()))
    }
    // coverage per texel, then ROUNDED: blurred (two box passes) and cut again at one half — every spike's end and
    // the end point become soft round lobes (the user: "the end of the plates is rounded"), the edge a little ragged
    // with noise; stored as a soft ramp round the edge (the shader's test at 0.5 keeps it round and clean at any size)
    const cov = new Float32Array(TW * TH), tmp = new Float32Array(TW * TH)
    for (let py = 0; py < TH; py++) for (let px = 0; px < TW; px++) {
      let c = 0
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) c += mask[(py * SS + sy) * SW + px * SS + sx]
      cov[py * TW + px] = c / (SS * SS)
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let py = 0; py < TH; py++) for (let px = 0; px < TW; px++) {
        let a = 0
        for (let d = -BLUR; d <= BLUR; d++) a += cov[py * TW + Math.min(TW - 1, Math.max(0, px + d))]
        tmp[py * TW + px] = a / (2 * BLUR + 1)
      }
      for (let py = 0; py < TH; py++) for (let px = 0; px < TW; px++) {
        let a = 0
        for (let d = -BLUR; d <= BLUR; d++) a += tmp[Math.min(TH - 1, Math.max(0, py + d)) * TW + px]
        cov[py * TW + px] = a / (2 * BLUR + 1)
      }
    }
    for (let py = 0; py < TH; py++) for (let px = 0; px < TW; px++) {
      const x = ox + px, y = oy + py
      const a = Math.min(1, Math.max(0, (cov[py * TW + px] - 0.5 + (BLADE_TEX ? (noise(x / 14, y / 14) - 0.5) * 0.06 : SHARD ? (noise(x / 5, y / 5) - 0.5) * 0.36 + (noise(x / 2.1 + 3.7, y / 2.1 + 1.3) - 0.5) * 0.2 : (noise(x / 9, y / 9) - 0.5) * 0.14)) * 3 + 0.5))
      if (a <= 0) continue
      const u = (px + 0.5) / TW, v = Math.abs(((py + 0.5) / TH) * 2 - 1), k = (y * W + x) * 4
      // smooth tone lighter toward the end and out along the spikes, MOTTLED (soft blotches + a fine grain: the
      // references' painted noise)
      const mottle = 0.86 + 0.2 * noise(x / 26 + 7.1, y / 26 + 3.3) + 0.08 * (noise(x / 3.5 + 1.7, y / 3.5 + 9.2) - 0.5)
      data[k] = Math.round(Math.min(1, BLADE_TEX ? (0.5 + 0.5 * Math.pow(u, 1.1)) * (0.9 + 0.1 * (1 - v)) * (0.95 + 0.07 * noise(x / 40 + 2.3, y / 40 + 5.1)) : SHARD ? (0.72 + 0.28 * Math.pow(u, 0.7)) * (0.94 + 0.12 * noise(x / 26 + 7.1, y / 26 + 3.3)) : (0.45 + 0.45 * Math.pow(u, 0.8) + 0.15 * v) * mottle) * 255)
      // depth: the plate's starting part, by the trunk, clearly darker (the user: "inside the starting part bit darker")
      // (the shards: flat along — their plates one colour, only the first stretch by the trunk a little darker)
      data[k + 1] = Math.round((BLADE_TEX ? 0.55 + 0.45 * smooth01(u / 0.55) : SHARD ? 0.75 + 0.25 * smooth01(u / 0.5) : 0.15 + 0.85 * smooth01((u - 0.04) / 0.62)) * 255)
      data[k + 3] = Math.round(a * 255)
    }
  }
  const tex = new GFX.DataTexture(data, W, H, GFX.RGBAFormat, GFX.UnsignedByteType)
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
