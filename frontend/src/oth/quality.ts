import { gpuName, isMobileDevice, isWeakGpu, pcClass, phoneGpuClass } from '../rendering/quality/DeviceProfile'
import { gameParams } from '../settings'

/**
 * QUALITY TIERS for the Over-the-Hill world. Every budget lives here; systems read `tier.*` and never hard-code one.
 * LOW is the ~₹15k phone (Adreno 610 / Mali-G57) and the Intel-UHD laptop; ULTRA a desktop GPU. The look is the same
 * on every tier — LOW gets the same grass coverage (wider, fewer blades), the same terrain colours and light, and
 * loses only resolution, reach and the finest vertex detail.
 */
export type TierName = 'low' | 'medium' | 'high' | 'ultra'

export interface Tier {
  name: TierName
  /** Canvas pixel ratio cap. */
  dpr: number
  /** MSAA on the canvas (the default framebuffer). */
  msaa: boolean
  /** Terrain: quads per patch edge, the finest patch size (m) and the distance (m) the finest level reaches. */
  terrainGrid: number
  terrainLeaf: number
  terrainNear: number
  /** Grass: how far it reaches (m) and the TUFT budget per m² nearest the camera (the field thins with distance and
   *  widens its blades to keep the same coverage; lower tiers widen against HIGH's). */
  grassRadius: number
  grassDensity: number
  /** Blades per tuft in the nearest ring (fewer on the lower tiers: each wider, the coverage the same). */
  grassFan: number
  /** Trees: skirts + plumes to treeNear, skirts to treeMid, impostors to treeReach (thinned beyond treeFar) (m). */
  treeNear: number
  treeMid: number
  treeFar: number
  treeReach: number
  /** Bushes: the lumpy clump to bushNear, one blob to bushReach (m); the ground's painted dots beyond. */
  bushNear: number
  bushReach: number
  /** Rocks are drawn within this distance (m); the rounded boulders full (1 280 triangles) to rockNear, 80 beyond. */
  rockReach: number
  rockNear: number
  /** Blade segments in the nearest ring (1: one straight triangle, 2: quad + tip, curved). The rings beyond use 1. */
  grassSegments: number
  /** Specular + sheen on the ground (an ALU budget, not a look switch: LOW keeps a cheaper sheen). */
  spec: boolean
  /** Camera far plane (m): the far ranges stand as layered blue silhouettes in the haze (the world is 16 km). */
  far: number
  /** THE HAZE (Atmosphere.ts): clear air to fogNear (m), then aerial perspective over `haze` m (never solid). */
  fogNear: number
  haze: number
  /** Rain streaks drawn round the camera (Rain.ts) when it rains. */
  rain: number
  /** Bloom mip levels (0: no post pass — the scene draws straight to the screen, MSAA on the canvas). */
  bloom: number
  /** The post pass's MSAA samples on its HDR target (0: none — the leaf cards alpha-test instead of alpha-to-coverage). */
  samples: number
  /** The bloom's first level: 1 = half the screen, 2 = a quarter (the mip chain starts there: one big pass fewer). */
  bloomStart: number
  /** The god rays' target: 1 / rayDiv of the screen each way. */
  rayDiv: number
  /** The rocks' crumpled 3D surface relief from noise (rockRelief.ts): HIGH / ULTRA, and only on PCs / laptops (pickTier). */
  rockRelief: boolean
  /** THE GROUND CACHE (GroundCache.ts): texels a level's side (a multiple of 16; 0: off — the ground painted live on
   *  every pixel). The finest texel is 1/32 m × 1024 / this; phones 512 (34 MB, 1/16 m: their pixels are bigger). */
  groundCache: number
  /** (pickTier) MSAA's samples on the canvas when `msaa` (WebGL2 only — WebGPU has 1 or 4); unset: the most, ≤ 4 */
  msaaSamples?: number
  /** (pickTier) a weak GPU — an integrated / phone-class chip (DeviceProfile.ts isWeakGpu): drawn the phones' way */
  weakGpu?: boolean
  /** a small PC under AUTO: play begins with the grass thinned (main.ts grassK) */
  lightGrass?: boolean
  /** a PC whose graphics have the power for 60 fps (SlowCard.ts: held there by the resolution alone, 75 % at the lowest) */
  strongPc?: boolean
  /** (pickTier) THE PAVING's full look (Terrain.ts PAVE_GLSL — the places' flagstones): PCs (not phones, not a weak GPU);
   *  else the texture alone. `?pave=2` / `?pave=1` force it either way (`?pave=0`: no paving — Landmarks). */
  paveHi?: boolean
}

export const TIERS: Record<TierName, Tier> = {
  low: { name: 'low', dpr: 1, msaa: false, terrainGrid: 16, terrainLeaf: 32, terrainNear: 70, grassRadius: 38, grassDensity: 9, grassFan: 6, rockReach: 600, rockNear: 45, treeNear: 35, treeMid: 70, treeFar: 250, treeReach: 600, bushNear: 30, bushReach: 140, grassSegments: 1, spec: false, far: 4500, fogNear: 100, haze: 2600, rain: 1600, bloom: 0, samples: 0, bloomStart: 1, rayDiv: 4, rockRelief: false, groundCache: 512 },
  medium: { name: 'medium', dpr: 1.25, msaa: true, terrainGrid: 24, terrainLeaf: 48, terrainNear: 110, grassRadius: 50, grassDensity: 14, grassFan: 8, rockReach: 720, rockNear: 60, treeNear: 45, treeMid: 80, treeFar: 300, treeReach: 720, bushNear: 40, bushReach: 190, grassSegments: 1, spec: true, far: 6000, fogNear: 110, haze: 2900, rain: 2400, bloom: 4, samples: 4, bloomStart: 1, rayDiv: 4, rockRelief: false, groundCache: 768 },
  high: { name: 'high', dpr: 1.5, msaa: true, terrainGrid: 32, terrainLeaf: 64, terrainNear: 140, grassRadius: 62, grassDensity: 22, grassFan: 11, rockReach: 820, rockNear: 75, treeNear: 50, treeMid: 95, treeFar: 330, treeReach: 820, bushNear: 50, bushReach: 230, grassSegments: 1, spec: true, far: 7500, fogNear: 120, haze: 3100, rain: 3200, bloom: 5, samples: 4, bloomStart: 1, rayDiv: 4, rockRelief: true, groundCache: 1024 },
  ultra: { name: 'ultra', dpr: 2, msaa: true, terrainGrid: 32, terrainLeaf: 64, terrainNear: 180, grassRadius: 72, grassDensity: 26, grassFan: 9, rockReach: 900, rockNear: 90, treeNear: 50, treeMid: 95, treeFar: 380, treeReach: 900, bushNear: 60, bushReach: 260, grassSegments: 2, spec: true, far: 9000, fogNear: 130, haze: 3300, rain: 4000, bloom: 6, samples: 4, bloomStart: 1, rayDiv: 4, rockRelief: true, groundCache: 1024 },
}

/** `?tier=`, else ULTRA — on a phone by its GPU's class since 2026-12-14 (below) — (2026-10-26: the user plays it in ULTRA; `?tier=low` etc. to compare). The
 *  rock relief stays off on phones and tablets (the user: "in laptops and high-end devices") — `?relief=1` forces it on,
 *  `?relief=0` off. */
/** A machine of 4 GB of RAM or less (navigator.deviceMemory — Chrome rounds it, 0.25 … 8); ?mem=N says so for a test. */
export function smallMemory(): boolean {
  const m = Number(gameParams().get('mem')) || (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8
  return m <= 4
}
/** THE GRAPHICS DEVICE WAS LOST in this tab, how often (main.ts reloads and notes it): under Auto drawn the light way from then on —
 *  the full look, MSAA 2×, a smaller ground cache, thinner grass —, HIGH from the second on, or it is only lost again
 *  (the user: "make sure the user gets the high quality look, but you can reduce MSAA to 2 and the grass") */
function losses(): number {
  try { return (JSON.parse(sessionStorage.getItem('overhill.lost') ?? '[]') as number[]).length } catch { return 0 }
}
export function pickTier(): Tier {
  const p = gameParams() // (the Graphics settings, under the page's URL)
  const q = p.get('tier') as TierName | null
  const relief = p.get('relief'), mobile = p.get('mobile') === '1' || (p.get('mobile') !== '0' && isMobileDevice())
  // QUALITY AUTO ON A PHONE: BY ITS GPU's CLASS (2026-12-14 — the monitor, then the user: a friend's Mali-G615 MC2 phone
  // "was like 20–30 fps in ULTRA … he had to switch to medium" — AUTO drew ULTRA on every phone, and only the grass
  // thins by itself): the flagships' chips ULTRA as before, a mid-range chip MEDIUM, an entry chip LOW
  // (DeviceProfile.ts phoneGpuClass — by the GPU's name, fixed at the start: nothing changes while you play). A level
  // picked by hand is drawn as picked. ?phonegpu=strong / mid / weak: to test it (with ?mobile=1 on a desk).
  const cls = !mobile || (q && TIERS[q]) ? 'strong' : (['strong', 'mid', 'weak'].find((c) => c === p.get('phonegpu')) ?? phoneGpuClass(gpuName()))
  const lost = mobile || (q && TIERS[q]) ? 0 : losses()
  const t = q && TIERS[q] ? TIERS[q] : lost > 1 ? TIERS.high : cls === 'weak' ? TIERS.low : cls === 'mid' ? TIERS.medium : TIERS.ultra
  const out = { ...t, rockRelief: relief === '1' || (relief !== '0' && t.rockRelief && !mobile) }
  // NO POST PASS by default on every tier (2026-10-27, the user: "remove the post-processing, even on the laptop —
  // ~400 fps there so a small phone holds 60+"): the scene straight to the canvas with its own MSAA, the bloom and the
  // god rays painted forward (Glow.ts) — measured ULTRA 1280 × 720: 3.30 → 2.42 ms (303 → 414 fps). `?post=1`: the
  // old pass (with the phone profile above), to compare.
  if (p.get('post') !== '1') Object.assign(out, { bloom: 0 })
  if (p.get('aa') === '0') Object.assign(out, { msaa: false }) // (cost tests: no MSAA)
  // THE WOODS (2026-11-05, the user: "real trees at the front, the back an image — no one will notice"): the skirted
  // mid LOD hands over to the impostor a quarter sooner (ULTRA 140 → 95 m; a still frame can't tell one from the other
  // past ~60 m, a moving one by its 12 baked views snapping, so ≥ 70) — what that saves pays for the forests' 86 % more
  // trees (Trees.ts placeTrees). `?woods=0`: the old ranges and the old scatter, for the A/B.
  // (ULTRA's full LOD — skirts + plumes — 60 → 50 m: the stands' near trees were most of a dense wood's cost; 50 can't
  //  be told from 60, at 40 the plumes visibly drop off). The far rank cull (thinner, each survivor bigger) starts ~1/6
  //  sooner: the woods hold ~86 % more trees, so the far hills keep more cover than before all the same.
  if (p.get('woods') === '0') Object.assign(out, { treeMid: { low: 85, medium: 100, high: 120, ultra: 140 }[t.name], treeNear: { low: 35, medium: 45, high: 50, ultra: 60 }[t.name], treeFar: { low: 300, medium: 360, high: 420, ultra: 450 }[t.name] })
  // (with ?post=1) PHONES at full resolution (2026-10-27, the user: "full resolution at ULTRA on Snapdragon 600+"): measured on the
  // phone viewport (ULTRA, 824 × 1830) the post pass was most of the frame — MSAA 4× on the HDR target 3.3 ms, the
  // half-size bloom levels and their passes ~2 ms, the god rays 1 ms — the scene itself ~2. At 2× pixel density a
  // stair-step is under half a CSS pixel: no MSAA (the leaf cards alpha-test), the bloom from a quarter of the screen,
  // the god rays at an eighth — the same look, the frame ~2.5× cheaper. `?mobile=1` / `0` forces it either way.
  if (mobile && out.bloom) Object.assign(out, { msaa: false, samples: 0, bloomStart: 2, bloom: Math.min(out.bloom, 5), rayDiv: 8 })
  // PHONES WITHOUT THE POST PASS (2026-11-06, docs/PERF.md — the line above only ran with the post pass, and since it
  // went (bloom 0) phones drew ULTRA with MSAA 4× on WebGL2, +1.2–1.4 ms even on the M4): no MSAA (the leaf cards
  // alpha-test; at 2× density a stair-step is under half a CSS pixel), the ground cache's smaller atlas
  if (mobile) Object.assign(out, { msaa: p.get('aa') === '1', groundCache: Math.min(out.groundCache, 512) })
  // A WEAK GPU ON A LAPTOP (2026-11-07, the user: "even a Chromebook … in ULTRA"; docs/PERF.md "Chromebooks"): an Intel
  // HD / UHD, a Mali / PowerVR / Adreno Chromebook, software rendering — the phones' way of drawing ULTRA: the same
  // world, ranges, grass, trees and light, but MSAA 2× not 4× (2026-11-07, the user: "can't we at least MSAA 2× on small":
  // half the samples' bandwidth on these chips' shared memory — the edges still smoothed, the leaves still
  // alpha-to-coverage; ?aa=0 / the Anti-aliasing setting OFF: none; ?msaa=4: 4×),
  // the ground cache's smaller atlas (34 MB, not ~4×: 4 GB machines share it with the system), the rock relief off (as
  // on phones: a per-pixel noise on every rock pixel), and at most 1 pixel per CSS pixel (a 1.25× / 1.5× screen draws
  // 36–56 % fewer pixels; the adaptive resolution, main.ts, goes on from there). ?gpu=full: as a PC; ?gpu=weak: test it.
  // (only under Quality AUTO — 2026-12-10, the user: "proper settings … fixed settings": a level picked by hand is drawn
  //  as picked; ?gpu=weak forces it whatever the level — scripts/harness/chromebook.mjs)
  if (!mobile && (p.get('gpu') === 'weak' || (!q && (isWeakGpu(p.get('gpu')) || lost > 0)))) {
    Object.assign(out, { weakGpu: true, msaa: out.msaa && p.get('aa') !== '0', msaaSamples: Number(p.get('msaa')) || 2, groundCache: Math.min(out.groundCache, 512), dpr: Math.min(out.dpr, 1) })
    if (relief !== '1') out.rockRelief = false
  }
  // A SMALL PC UNDER AUTO (2026-12-25 — the user: "in low just make it auto and reduce grass, MSAA to 2×"): built-in graphics and old
  // cards by name (pcClass), or few threads — the full look, its levels and its resolution as they are, but MSAA 2× and the
  // game begun with the grass thinned (main.ts grassK — thickened again by itself where it's fast). ?pcgpu= to test it.
  if (!mobile && !q && (lost > 0 || ((['ultra', 'high', 'medium', 'low'] as const).find((c) => c === p.get('pcgpu')) ?? pcClass(gpuName(), navigator.hardwareConcurrency || 8)) !== 'ultra')) {
    out.lightGrass = true
    if (!p.get('msaa')) out.msaaSamples = Math.min(out.msaaSamples ?? 4, 2)
  }
  if (!mobile) out.strongPc = ['ultra', 'high'].includes((['ultra', 'high', 'medium', 'low'] as const).find((c) => c === p.get('pcgpu')) ?? pcClass(gpuName(), navigator.hardwareConcurrency || 8))
  // SMALL MEMORY (2026-12-13, the user: "a 4 GB RAM Chromebook can play this in ULTRA"): the browser says 4 GB or less
  // (navigator.deviceMemory; ?mem=4 to test) — WHATEVER the level picked, the ground cache's smaller atlas: at ULTRA's 1024
  // its four targets are 152 MB of the GPU's memory, the system's own RAM on these machines (512: 38 MB; the finest texel
  // 3 → 6 cm, under a pixel at their 1× screens). The look is the level's; only the memory is the machine's.
  if (smallMemory()) out.groundCache = Math.min(out.groundCache, 512)
  // ANTI-ALIASING PICKED BY HAND (SETTINGS › GRAPHICS: 2× / 4× — ?aa=1&msaa=): on whatever the tier or the device said
  if (p.get('aa') === '1') { out.msaa = true; const n = Number(p.get('msaa')); if (n === 2 || n === 4) out.msaaSamples = n }
  const pave = p.get('pave')
  out.paveHi = pave === '2' || (pave !== '1' && !mobile && !out.weakGpu)
  return out
}
