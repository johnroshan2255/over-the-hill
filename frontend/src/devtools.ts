/**
 * THE DEVELOPER'S TOOLS — one switch (2026-12-13, the user: "remove all url param things we added for testing … comment
 * the tree chop thing, auto pilot, free camera, Build … use an env key for that, so for local we still need … but in
 * production we don't"):
 *   on  — `npm run dev` (vite's development mode), or any build made with VITE_DEVTOOLS=1 (`npm run build:test` — the
 *         harnesses' production preview);
 *   off — a plain `vite build` / `npm run build`: what goes to the box and to CrazyGames.
 * Off, the page's URL parameters are ignored (but those the platforms pass — PLATFORM_PARAMS), and the wheel and the keys
 * have no AUTOPILOT (O), FREE CAMERA (Shift V), BUILD (B), no tree felling / mining in co-op, no CAMP (C).
 */
// (no import.meta.env outside vite — the unit tests under Node: off there)
const ENV = (import.meta as { env?: Record<string, unknown> }).env
export const DEV_TOOLS: boolean = ENV?.DEV === true || ENV?.VITE_DEVTOOLS === '1'

/** THE RENDERER (2026-12-13 — the user: "make WebGL the default and put it in env; even if the device supports WebGPU,
 *  don't use it"): VITE_GFX_API — unset or 'webgl2': WebGL 2 for everyone (SETTINGS' Renderer hidden, its choice ignored);
 *  'auto': as before — WebGPU on a desktop, WebGL 2 on phones and weak GPUs, the setting honoured. With the tools on, ?api=
 *  still picks (the A/B). frontend/.env.example. */
export const GFX_API: 'webgl2' | 'auto' = ENV?.VITE_GFX_API === 'auto' ? 'auto' : 'webgl2'

/** What the live game reads from its URL with the tools off: CrazyGames' own. */
const PLATFORM_PARAMS = ['disableChat', 'sdk']   // (sdk: CrazyGames' SDK forced on / off outside their frame — cgzip.mjs plays the build unframed)

let cached: { search: string; p: URLSearchParams } | null = null
/** The page's URL parameters — every one with the tools on; off, only the platforms' (PLATFORM_PARAMS). */
export function urlParams(): URLSearchParams {
  const search = typeof location === 'undefined' ? '' : location.search
  if (cached?.search === search) return cached.p
  const all = new URLSearchParams(search)
  let p = all
  if (!DEV_TOOLS) { p = new URLSearchParams(); for (const k of PLATFORM_PARAMS) { const v = all.get(k); if (v !== null) p.set(k, v) } }
  cached = { search, p }
  return p
}
