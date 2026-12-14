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

/** (isWeakGpu's test on a GPU name — kept apart for DeviceProfile.test.ts) */
export function weakRenderer(r: string): boolean {
  if (!r) return false
  if (/SwiftShader|llvmpipe|softpipe|Microsoft Basic Render|Software/i.test(r)) return true
  if (/Adreno.*X\d|Adreno\(TM\) X/i.test(r)) return false // (Snapdragon X laptops: a laptop-class GPU)
  if (/Mali|Immortalis|PowerVR|Imagination|Adreno|Vivante|VideoCore|Mediatek/i.test(r)) return true
  if (/Intel/i.test(r)) return !/Iris\(R\) Xe|Iris Xe|Arc/i.test(r) && /UHD|HD Graphics|Iris/i.test(r)
  return false
}
