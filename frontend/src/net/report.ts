/**
 * THE GAME'S REPORT (2026-12-13 — the user: "a monitor which will give users' details — fps, 1 % low, country /
 * location and all — the same must work on CrazyGames"): a small anonymous note to the server's `POST /v1/report`
 * (backend/src/reports.rs → the /monitor page): once at the title (how long the load took), then a minute at a time
 * while the page is shown, and as it closes. What it holds: the frames (the average, the 1 % low, the 99th frame time —
 * the browser's own frames, what the player sees), the load's times, the quality, the renderer, the GPU, the browser
 * and system, the screen, the time zone and language (the server turns them into a country — no address is looked up
 * or kept), solo / co-op, the car, the errors the page threw. A random id a page load — nothing that names the player.
 *
 * Sent with sendBeacon as plain text (no preflight: it goes from CrazyGames' frame to our server as from our own page);
 * a failure is ignored. ?report=0 (a developer's URL — devtools.ts): none sent.
 */
import { SERVER } from './api'
import { urlParams } from '../devtools'
import { platform } from '../platform'

export interface ReportContext {
  /** 'title' till PLAY, then 'solo' / 'coop' */
  mode: string
  players?: number
  car?: string
}

const SID = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
const URL_ = `${SERVER}/v1/report`
let fixed: Record<string, unknown> = {}
let ctx: () => ReportContext = () => ({ mode: 'title' })
let started = false
// the frames since the last report (ms between the browser's frames, while the page is shown)
let frames: number[] = []
let since = 0, last = 0
const errors: string[] = []
let errorCount = 0
// FREEZES (2026-12-14 — the user: "144 to 2 fps" once while driving fast to a wetland; not found again on this PC): every
// frame over STALL_MS while shown — how long, WHERE (the game's own words: place, speed, what's on), and what ran in
// it (the browser's long-animation-frame: its longest scripts, the render's share) — the monitor's "freezes"
const STALL_MS = 250
const stalls: string[] = []
let stallCount = 0
let where: () => string = () => ''
// HITCHES (2026-12-16 — the phone's 1 % low at 20–40 in some minutes, no freeze to say where): frames of HITCH_MS …
// STALL_MS in play, counted, the first few a report told where (as a freeze is)
const HITCH_MS = 50
const hitches: string[] = []
let hitchCount = 0
/** (in play: the loading's own long frames before it are no freeze — overhill:started) */
let playing = false
/** the browser's long frames lately (the one a stall was, matched by its time) */
const loafs: { t: number; d: number; s: string }[] = []

function browserOs(): { browser: string; os: string; device: string } {
  const ua = navigator.userAgent
  const m = (re: RegExp) => ua.match(re)?.[1]
  const browser = /Edg\//.test(ua) ? `Edge ${m(/Edg\/(\d+)/)}` : /OPR\//.test(ua) ? `Opera ${m(/OPR\/(\d+)/)}` : /SamsungBrowser/.test(ua) ? `Samsung ${m(/SamsungBrowser\/(\d+)/)}` : /Firefox\//.test(ua) ? `Firefox ${m(/Firefox\/(\d+)/)}` : /Chrome\//.test(ua) ? `Chrome ${m(/Chrome\/(\d+)/)}` : /Safari\//.test(ua) ? `Safari ${m(/Version\/(\d+)/) ?? ''}` : 'other'
  const os = /CrOS/.test(ua) ? 'ChromeOS' : /Android/.test(ua) ? `Android ${m(/Android (\d+)/) ?? ''}` : /iPhone|iPad|iPod/.test(ua) ? `iOS ${m(/OS (\d+)_/) ?? ''}` : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? (navigator.maxTouchPoints > 1 ? 'iPadOS' : 'macOS') : /Linux/.test(ua) ? 'Linux' : 'other'
  const device = platform.device ?? (/Mobi|Android|iPhone|iPod/.test(ua) ? 'mobile' : /iPad|Tablet/.test(ua) || (os === 'iPadOS') ? 'tablet' : 'desktop')
  return { browser: browser.trim(), os: os.trim(), device }
}

function site(): string {
  if (platform.env === 'crazygames' || /crazygames/.test(document.referrer)) return 'crazygames'
  return location.hostname || 'file'
}

const markAt = (name: string): number => performance.getEntriesByName(name)[0]?.startTime ?? 0

/** THE GAME IS ABOUT TO RELOAD ITS OWN PAGE (2026-12-25 — CrazyGames counts a reloaded page as a crash; 13 of the launch day's
 *  206 games began with one of ours, and nothing said why): told by the next page's first report — a lost graphics device
 *  among the errors, a setting or a session beside the hitches. */
export function reloadFor(why: string): void {
  try { sessionStorage.setItem('overhill.why', why) } catch { /* (not told) */ }
}

function send(extra: Record<string, unknown> = {}): void {
  const body: Record<string, unknown> = { sid: SID, ...fixed, ...ctx(), ...extra }
  // this stretch's frames
  const now = performance.now()
  if (frames.length > 30) {
    const secs = (now - since) / 1000
    const sorted = frames.slice().sort((a, b) => b - a)
    const worst = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 100)))
    const mean = worst.reduce((a, b) => a + b, 0) / worst.length
    body.secs = Math.round(secs)
    body.fps = Math.round((frames.length / frames.reduce((a, b) => a + b, 0)) * 1000 * 10) / 10
    body.low1 = Math.round((1000 / mean) * 10) / 10
    body.p99 = Math.round(sorted[Math.floor(sorted.length / 100)] * 10) / 10
  }
  frames = []
  since = now
  const title = markAt('oth:warm-done'), play = markAt('oth:play'), shown = markAt('oth:shown')
  if (title) body.loadTitle = Math.round(title / 100) / 10
  if (play && shown) body.loadPlay = Math.round((shown - play) / 100) / 10
  if (errorCount) { body.errors = errorCount; body.errorList = errors.splice(0, 3) }
  if (stallCount) { body.stalls = stallCount; body.stallList = stalls.splice(0, 3) }
  if (hitchCount) { body.hitches = hitchCount; body.hitchList = hitches.splice(0, 5) }
  hitchCount = 0
  hitches.length = 0
  stallCount = 0
  stalls.length = 0
  errorCount = 0
  errors.length = 0
  const json = JSON.stringify(body)
  try {
    if (!navigator.sendBeacon?.(URL_, new Blob([json], { type: 'text/plain' }))) void fetch(URL_, { method: 'POST', body: json, mode: 'no-cors', keepalive: true }).catch(() => {})
  } catch { /* (never the game's problem) */ }
}

/** Starts the reports (main.ts, once the renderer and the quality are known): `context` is asked at each report. */
export function startReports(o: { tier: string; api: string; gpu: string; context: () => ReportContext; where?: () => string }): void {
  if (started || urlParams().get('report') === '0') return
  started = true
  ctx = o.context
  if (o.where) where = o.where
  const nav = navigator as Navigator & { deviceMemory?: number }
  let tz = ''
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '' } catch { /* (none) */ }
  fixed = {
    ...browserOs(), site: site(), tier: o.tier, api: o.api, gpu: o.gpu.slice(0, 96),
    screen: `${screen.width}x${screen.height}@${Math.round(devicePixelRatio * 100) / 100}`,
    mem: nav.deviceMemory ?? 0, cores: nav.hardwareConcurrency ?? 0, tz, lang: navigator.language ?? '',
    build: (document.querySelector('script[type=module][src*="assets/"]') as HTMLScriptElement | null)?.src.match(/-([\w-]{6,})\.js/)?.[1] ?? 'dev',
  }
  addEventListener('error', (e) => { errorCount++; if (errors.length < 3) errors.push(`${e.message} @ ${(e.filename ?? '').split('/').pop()}:${e.lineno}:${e.colno}`) })
  addEventListener('unhandledrejection', (e) => { errorCount++; if (errors.length < 3) errors.push(`promise: ${String((e.reason as Error)?.message ?? e.reason).slice(0, 180)}`) })
  // the browser's frames, while shown (a hidden tab's frames are not the game's)
  since = last = performance.now()
  const tick = (t: number) => {
    if (document.visibilityState === 'visible') {
      const d = t - last
      if (d > 0 && d < 5000) frames.push(d)
      if (playing && d > HITCH_MS && d <= STALL_MS) {
        hitchCount++
        if (hitches.length < 5) {
          const at = t - d
          setTimeout(() => {
            const L = loafs.find((q) => Math.abs(q.t - at) < 60 || (q.t > at - 20 && q.t < t))
            let w = ''
            try { w = where() } catch { /* (never the game's problem) */ }
            hitches.push(`${Math.round(d)} ms${w ? ' · ' + w : ''}${L ? ' · ' + L.s : ''}`.slice(0, 300))
          }, 300)
        }
      }
      if (playing && d > STALL_MS && d < 5000) {
        stallCount++
        if (stalls.length < 3) {
          const at = t - d
          setTimeout(() => {   // (the long frame's entry comes a moment after the frame)
            const L = loafs.find((q) => Math.abs(q.t - at) < 60 || (q.t > at - 20 && q.t < t))
            let w = ''
            try { w = where() } catch { /* (never the game's problem) */ }
            stalls.push(`${Math.round(d)} ms${w ? ' · ' + w : ''}${L ? ' · ' + L.s : ''}`.slice(0, 300))
          }, 300)
        }
      }
    }
    last = t
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { renderStart?: number; blockingDuration?: number; scripts?: { duration: number; sourceFunctionName?: string; sourceURL?: string; sourceCharPosition?: number; invoker?: string }[] })[]) {
        if (e.duration < HITCH_MS) continue
        const sc = (e.scripts ?? []).slice().sort((a, b) => b.duration - a.duration).slice(0, 2)
          .map((s) => `${Math.round(s.duration)} ms ${s.sourceFunctionName || s.invoker || '?'} ${(s.sourceURL ?? '').split('/').pop()?.split('?')[0] ?? ''}:${s.sourceCharPosition ?? ''}`)
        const render = e.renderStart ? Math.round(e.startTime + e.duration - e.renderStart) : 0
        loafs.push({ t: e.startTime, d: e.duration, s: `scripts: ${sc.join(', ') || 'none'} · render ${render} ms` })
        if (loafs.length > 8) loafs.shift()
      }
    }).observe({ type: 'long-animation-frame', buffered: false })
  } catch { /* (a browser without it: the stall told without what ran) */ }
  document.addEventListener('visibilitychange', () => { last = performance.now(); if (document.visibilityState === 'hidden') send() })
  addEventListener('pagehide', () => send({ end: true }))
  try {
    const why = sessionStorage.getItem('overhill.why')
    sessionStorage.removeItem('overhill.why')
    if (why && /lost/.test(why)) { errorCount++; errors.push(`the page reloaded itself: ${why}`) } else if (why) { hitchCount++; hitches.push(`the page reloaded itself: ${why}`) }
  } catch { /* (not told) */ }
  // the first at once (the title's load), then each minute; the first in play after 20 s
  send()
  addEventListener('overhill:started', () => { playing = true; frames = []; since = performance.now(); setTimeout(() => send(), 20_000) }, { once: true })
  setInterval(() => { if (document.visibilityState === 'visible') send() }, 60_000)
}
