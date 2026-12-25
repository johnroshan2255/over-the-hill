import { platform } from '../../platform'

/** Device detection (overhill keeps only what the game uses from DARK's DeviceProfile). */
interface NavigatorExt extends Navigator {
  userAgentData?: { mobile?: boolean }
}

export function isMobileDevice(): boolean {
  // (on CrazyGames its own detection — "don't rely on touch detection": a touchscreen laptop is a desktop)
  if (platform.device) return platform.device !== 'desktop'
  const nav = navigator as NavigatorExt
  if (nav.userAgentData?.mobile) return true
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true
  // iPadOS reports as Mac; touch points give it away.
  return /Macintosh/.test(navigator.userAgent) && (navigator.maxTouchPoints ?? 0) > 1
}

let renderer: string | null = null
/** The GPU's name as the browser reports it (WebGL's unmasked renderer: "ANGLE (Intel, Mesa Intel(R) UHD Graphics 600
 *  (GLK 2), OpenGL ES 3.2)", "ANGLE (Apple, ANGLE Metal Renderer: Apple M4, …)"), '' if it can't tell. Read once, from
 *  a throwaway WebGL2 context that is let go at once (before the game's own device is made). */
export function gpuName(): string {
  if (renderer !== null) return renderer
  renderer = ''
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '')
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  } catch {
    /* (no WebGL2: '' — the game's own start says so) */
  }
  return renderer
}

/**
 * A WEAK GPU (2026-11-07, docs/PERF.md "Chromebooks"): the integrated and phone-class chips a Chromebook or a cheap
 * laptop draws with — Intel HD / UHD / Iris Plus (not Iris Xe, not Arc), the ARM chips (Mali, Immortalis, PowerVR,
 * Adreno — not the X1 laptops'), software rendering. They get the phones' way of drawing ULTRA (quality.ts): the same
 * world, ranges and look, fewer pixels. Mid chips (Iris Xe, Radeon integrated) are not "weak": the adaptive resolution
 * (main.ts) covers them. A phone is already handled as a phone. ?gpu=weak / ?gpu=full forces it either way.
 */
export function isWeakGpu(force?: string | null): boolean {
  if (force === 'weak') return true
  if (force === 'full') return false
  return weakRenderer(gpuName())
}

/**
 * A HIGH-END PHONE's GPU (2026-11-27, the user: the rain's drops "on a PC or high-end, at ULTRA" — and they were on no
 * phone at all): the flagships' chips — Apple's, Adreno 725 and up (and the older flagships' 650 / 660 / 680 / 690),
 * Mali-G710 and up (and the G77 / G78), Immortalis, Xclipse. The 6-series Snapdragons' Adreno 61x / 710, the Mali-G5x /
 * G6x, PowerVR, a name it cannot read: not — they keep every frame they have (SETTINGS › GRAPHICS › Rain on the car
 * turns the drops on there all the same).
 */
export function strongPhoneGpu(r: string): boolean {
  if (/Apple/i.test(r)) return true
  if (/Immortalis|Xclipse/i.test(r)) return true
  const a = /Adreno \(TM\) (\d{3})|Adreno[^0-9]{0,6}(\d{3})/i.exec(r)
  if (a) { const n = Number(a[1] ?? a[2]); return n >= 725 || n === 650 || n === 660 || n === 680 || n === 685 || n === 690 }
  const m = /Mali-G(\d{2,3})/i.exec(r)
  if (m) { const n = Number(m[1]); return n >= 710 || n === 77 || n === 78 }
  return false
}

/**
 * A PHONE'S GPU BY CLASS — what Quality AUTO draws on it (quality.ts pickTier; 2026-12-14 — the monitor and the user: a
 * friend's Mali-G615 MC2 phone ran ULTRA at 20–30 fps and "had to switch to medium", while a Mali-G720 MC8 held 60):
 *   'strong' — the flagships' chips (strongPhoneGpu), and a Mali-G6xx with 5 cores or more: ULTRA, as before;
 *   'mid'    — the 7-series Snapdragons' and their like: Adreno 630 – 724, Mali-G610 / G615 / G620 with fewer cores,
 *              G68, G76, a big G72 — about a third of a flagship's frame: MEDIUM;
 *   'weak'   — the entry chips: Adreno 5xx / 61x / 620, Mali-G5x / G31 / G71 / a small G72 / the T-series, PowerVR,
 *              software rendering: LOW.
 * A name it cannot read (a browser that hides it): 'mid'. Only under AUTO — a level picked by hand is drawn as picked.
 */
export function phoneGpuClass(r: string): 'strong' | 'mid' | 'weak' {
  if (!r) return 'mid'
  if (strongPhoneGpu(r)) return 'strong'
  if (/SwiftShader|llvmpipe|softpipe|Software|PowerVR|Imagination|IMG |Vivante|VideoCore|Mali-T/i.test(r)) return 'weak'
  const m = /Mali-G(\d{2,3})(?:\s*M[CP]\s*(\d+))?/i.exec(r)
  if (m) {
    const n = Number(m[1]), cores = m[2] ? Number(m[2]) : 0
    // (a 2-core one — the monitor's Mali-G615 MC2: 37–59 fps at MEDIUM in co-op, 1 % low 4–14, its stalls the GPU's: LOW)
    if (n >= 610) return cores >= 5 ? 'strong' : cores > 0 && cores <= 2 ? 'weak' : 'mid'
    if (n === 68 || n === 76) return 'mid'
    if (n === 72) return cores >= 10 ? 'mid' : 'weak'
    return 'weak'
  }
  const a = /Adreno \(TM\) (\d{3})|Adreno[^0-9]{0,6}(\d{3})/i.exec(r)
  if (a) { const n = Number(a[1] ?? a[2]); return n >= 630 ? 'mid' : 'weak' }
  return 'mid'
}

/**
 * A PC'S OR LAPTOP'S GPU BY CLASS — under Quality AUTO all but 'ultra' get MSAA 2× and start with thinner grass (quality.ts
 * pickTier, lightGrass; the level is ULTRA's for all — the user's choice, SlowCard.ts); 2026-12-25 — CrazyGames' launch day,
 * the user: "in small PCs and laptops check why it is ultra, it must be auto, high or medium accordingly", then "in low just make it auto and reduce grass, MSAA to 2×"): every one drew
 * ULTRA; the monitor's own medians there, frames a second:
 *   'ultra'  — a card of its own (RTX, GTX 950 and up, Radeon RX, Arc A / B), Apple's M, Snapdragon X: 40–140;
 *   'high'   — the better built-in ones: Iris Xe (36), Radeon 660M / 760M and up, Intel's built-in Arc, a GT 1030 / MX, and a
 *              name it cannot read;
 *   'medium' — Intel UHD and HD 5xx / 6xx (30–44), Radeon Graphics (34), Iris, a Chromebook's bigger ARM chip;
 *   'low'    — HD 4000 / 4600 / 400 / 500 and "HD Graphics" alone (4–23), UHD 600 / 605 (3–23), Radeon Vega 3–11 (6–9), GT 7xx
 *              (14–29), the small ARM chips, no graphics driver at all (Microsoft Basic Render, 3–6).
 * Only under AUTO — a level picked by hand is drawn as picked.
 */
export type PcClass = 'ultra' | 'high' | 'medium' | 'low'
export function pcGpuClass(r: string): PcClass {
  if (!r) return 'high'
  if (/SwiftShader|llvmpipe|softpipe|Microsoft Basic|Software/i.test(r)) return 'low'
  if (/Apple/i.test(r) && !/Intel|AMD|Radeon/i.test(r)) return 'ultra'
  if (/NVIDIA|GeForce|Quadro/i.test(r)) {
    if (/RTX|TITAN|Quadro/i.test(r)) return 'ultra'
    const x = /GTX\s*(\d{3,4})/i.exec(r)
    if (x) return Number(x[1]) >= 950 ? 'ultra' : 'medium'
    if (/\bMX\s*\d{3}|GT\s*10\d\d/i.test(r)) return 'high'
    return /\bGT\s*\d{3}\b|GeForce\s*\d{3}|\bNVS\b/i.test(r) ? 'low' : 'high'
  }
  if (/Intel/i.test(r)) {
    if (/Arc(\(TM\))?\s*[AB]\d{3}/i.test(r)) return 'ultra'
    if (/Arc|Xe\b|\((TGL|ADL|RPL|MTL|LNL|ARL)\b/i.test(r) && !/ADL-N/i.test(r)) return 'high'
    if (/UHD(\s*Graphics)?\s*60[05]\b/i.test(r)) return 'low'
    if (/UHD|ADL-N/i.test(r)) return 'medium'
    const h = /HD(?:\s*Graphics)?\s*(\d{3,4})/i.exec(r)
    if (h) { const n = Number(h[1]); return (n >= 510 && n < 700) || n === 6000 ? 'medium' : 'low' }
    return /Iris/i.test(r) ? 'medium' : 'low'
  }
  if (/AMD|Radeon|ATI /i.test(r)) {
    if (/RX\s*(\d{3,4})/i.test(r) || /Vega\s*(56|64)|Radeon VII|Radeon Pro/i.test(r)) return 'ultra'
    if (/Vega\s*\d{1,2}\b/i.test(r)) return 'low'
    const m = /\b(\d)(\d)0M\b/i.exec(r)
    if (m) return Number(m[2]) >= 4 ? 'high' : 'medium'
    return /\bHD\s*\d{4}|\bR[2-5]\b/i.test(r) ? 'low' : 'medium'
  }
  if (/Adreno.*X\d/i.test(r)) return 'ultra'
  if (/Mali|Immortalis|PowerVR|Imagination|Adreno|Vivante|VideoCore|Mediatek/i.test(r)) { const c = phoneGpuClass(r); return c === 'strong' ? 'high' : c === 'mid' ? 'medium' : 'low' }
  return 'high'
}
/** … and the machine's processor: with 2 threads, or 4 on a chip already drawn MEDIUM, a level lower (the frame there is the CPU's). */
export function pcClass(gpu: string, threads: number): PcClass {
  const c = pcGpuClass(gpu)
  if (threads <= 2 && c !== 'low') return c === 'ultra' ? 'high' : c === 'high' ? 'medium' : 'low'
  return threads <= 4 && c === 'medium' ? 'low' : c
}

/** (isWeakGpu's test on a GPU name — kept apart for DeviceProfile.test.ts) */
export function weakRenderer(r: string): boolean {
  if (!r) return false
  if (/SwiftShader|llvmpipe|softpipe|Microsoft Basic Render|Software/i.test(r)) return true
  if (/Adreno.*X\d|Adreno\(TM\) X/i.test(r)) return false // (Snapdragon X laptops: a laptop-class GPU)
  if (/Mali|Immortalis|PowerVR|Imagination|Adreno|Vivante|VideoCore|Mediatek/i.test(r)) return true
  if (/Intel/i.test(r)) return !/Iris\(R\) Xe|Iris Xe|Arc/i.test(r) && /UHD|HD Graphics|Iris/i.test(r)
  return false
}
