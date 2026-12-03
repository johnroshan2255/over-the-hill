import { WEAPONS_ON } from './oth/features'
/**
 * SETTINGS — what the player picks in the menus (GARAGE, SETTINGS), kept in this browser (localStorage) and handed to
 * the game as its URL switches (`gameParams`). The page's own URL still wins over them, so dev links and the shot
 * harness (scripts/shot.mjs) keep working.
 */
/** A garage car's id (gameplay/vehicle/catalogue VEHICLES). */
export type CarId = string
/** What you ride (the GARAGE): the car, or the motorbike (it carries it — the car is parked by you). The bicycle is out
 *  of the game (2026-11-05, the user). */
export type RideId = 'car' | 'moto'
export type Quality = 'auto' | 'low' | 'medium' | 'high' | 'ultra'

export interface Settings {
  car: CarId
  ride: RideId
  /** THE PAINT, car by car ('#rrggbb'). A car not in it wears its FACTORY colour — the real machine's own (the
   *  catalogue's `stock.paint`). (2026-11-16, the user: "now all look the same colour … the default must be the car's
   *  original in real life; I can change it later" — it was ONE `paint` for the whole garage: a paint picked once
   *  coloured every car.) */
  paints: Record<CarId, string>
  gearbox: 'auto' | 'manual'
  aids: 'off' | 'standard' | 'full'
  offroadAssist: boolean
  quality: Quality
  antialias: 'auto' | 'off'
  /** The rendering resolution: 'auto' = full (phones lower it when slow), or a fixed % of full. */
  resolution: 'auto' | '100' | '75' | '50'
  /** FSR 1 upscaling (oth/Fsr.ts): the world drawn at 77 / 67 / 50 % each way, upscaled and sharpened — 'off': none. */
  upscale: 'off' | 'quality' | 'balanced' | 'performance'
  fpsOverlay: boolean
  /** THE RAIN ON THE CAR (oth/Drops.ts): the drops on its glass and its shell. 'auto': at ULTRA on a PC and a high-end
   *  phone; 'on' / 'off': wherever / nowhere. (The mud's wash is every device's, whatever this says.) */
  rain: 'auto' | 'on' | 'off'
  /** THE GRASS (oth/Grass.ts — docs/NEXT_grass.md): the GLADE — long thin drooping blades out of a cotton undercoat —
   *  the default since 2026-12-02 (the user), or Overhill's carpet of thick pointed tufts (?grass=carpet); their costs:
   *  docs/NEXT_grass.md. */
  grass: 'carpet' | 'glade'
  /** (the glade made the default, 2026-12-02: a settings saved before it held the old default, 'carpet' — moved to the
   *  glade once; true after, so a carpet chosen since stays) */
  gladeDefault?: boolean
  sound: boolean
  /** THE ANNOUNCER (oth/Audio.ts say): the voice calling an event's count — three, two, one, GO — and how it went. */
  announcer: 'male' | 'female' | 'off'
  /** THE HELPER BOT (oth/Bot.ts): in a co-op world in the valley, a second player run from this tab who gathers,
   *  builds and moves on. */
  bot: boolean
  /** THE COMPANION (oth/Companion.ts), solo play: an NPC who walks and rides with you ('friend'), or comes after you —
   *  punches and kicks on foot, rams your car with his ('enemy'). */
  companion: 'off' | 'friend' | 'enemy'
  /** CO-OP EVENTS (oth/Events.ts — docs/EVENTS.md): the drop-in games a public session runs (a race to a tower, a
   *  hill climb, king of the hill, hide & seek) shown and joined; off: none of it — no marker, no card, never entered. */
  events: boolean
  /** CAR DAMAGE (oth/Damage.ts — docs/DAMAGE.md): crashes crumple the shell, bend the axles, wear the engine out; off:
   *  the cars take nothing, as before. */
  damage: boolean
  /** THE KESTREL'S FLIGHT AIDS (gameplay/aircraft/FlightSim.ts — docs/PLANE.md §4.6): FULL (San Andreas's feel — the
   *  stick asks for a turn, let go it holds; stall protection, no ground loops, the landing guide), STANDARD (the surfaces
   *  as the keys put them, the ball centred, the torque halved), OFF (the simulation: torque, P-factor, nose-overs). */
  flightAids: 'off' | 'standard' | 'full'
}

export const DEFAULTS: Settings = {
  car: 'offroader',
  ride: 'car',
  paints: {},
  gearbox: 'auto',
  aids: 'full',
  offroadAssist: true,
  quality: 'auto',
  antialias: 'auto',
  resolution: 'auto',
  upscale: 'off',
  fpsOverlay: false,
  rain: 'auto',
  // grass: 'carpet', (the default before 2026-12-02)
  grass: 'glade',
  gladeDefault: true,
  sound: true,
  announcer: 'male',
  bot: false,
  companion: 'off',
  events: true,
  damage: true,
  flightAids: 'full',
}

const KEY = 'overhill.settings.v1'

export function loadSettings(): Settings {
  try {
    // (every game starts IN THE CAR — 2026-11-05, the user: "the default is the car, not the cycle": the garage's
    //  two-wheeler is for this session, never carried to the next load; ?ride= still starts on one — the harnesses)
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    const s: Settings = { ...DEFAULTS, ...stored, ride: 'car' }
    // (a car no longer in the garage — the G500 `gwagen`, the E30 `bmw`, shelved 2026-11-10: the main car, the off-roader)
    if (s.car === 'gwagen' || s.car === 'bmw' || s.car === 'g500' || s.car === 'e30') s.car = DEFAULTS.car
    // (the one paint for every car — before 2026-11-16 — is dropped: each car back in its factory colour)
    delete (s as unknown as { paint?: unknown }).paint
    if (!s.paints || typeof s.paints !== 'object') s.paints = {}
    if (s.companion !== 'friend' && (s.companion !== 'enemy' || !WEAPONS_ON)) s.companion = 'off' // (no fights: features.ts)
    if (s.rain !== 'on' && s.rain !== 'off') s.rain = 'auto'
    if (s.announcer !== 'female' && s.announcer !== 'off') s.announcer = 'male'
    if (s.flightAids !== 'standard' && s.flightAids !== 'off') s.flightAids = 'full'
    // if (s.grass !== 'glade') s.grass = 'carpet' (before 2026-12-02: the carpet the default)
    if (s.grass !== 'carpet') s.grass = 'glade'
    if (stored.grass !== undefined && !stored.gladeDefault) { s.grass = 'glade'; s.gladeDefault = true } // (once: a save from before — the glade the default now)
    return s
  } catch {
    return { ...DEFAULTS } // (private window / blocked storage: the defaults)
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* (not kept) */
  }
}

/** (gameParams, made once per settings + URL: it was called in builders' loops — 460 ms of the load parsing the
 *  settings again and again, 2026-11-28) */
let gpCache: { key: string; p: URLSearchParams } | null = null

/** The game's switches: the settings as URL parameters, under whatever the page's URL itself says. (Shared: read it,
 *  don't change it.) */
export function gameParams(): URLSearchParams {
  let raw = ''
  try { raw = localStorage.getItem(KEY) ?? '' } catch { /* (none) */ }
  const key = raw + '|' + location.search
  if (gpCache?.key === key) return gpCache.p
  const s = loadSettings(), p = new URLSearchParams()
  p.set('car', s.car)
  if (s.ride !== 'car') p.set('ride', s.ride)
  if (s.paints[s.car]) p.set('paint', s.paints[s.car].replace('#', ''))
  if (s.quality !== 'auto') p.set('tier', s.quality)
  if (s.antialias === 'off') p.set('aa', '0')
  if (s.resolution !== 'auto') { p.set('dpr', 'fixed'); p.set('scale', s.resolution) }
  if (s.upscale !== 'off') p.set('fsr', { quality: '0.77', balanced: '0.67', performance: '0.5' }[s.upscale])
  if (s.fpsOverlay) p.set('stats', '1')
  if (s.rain !== 'auto') p.set('drops', s.rain === 'on' ? '1' : '0')
  // if (s.grass === 'glade') p.set('grass', 'glade') (before 2026-12-02: the carpet the default)
  if (s.grass === 'carpet') p.set('grass', 'carpet')
  p.set('gearbox', s.gearbox)
  p.set('aids', s.aids)
  p.set('offroad', s.offroadAssist ? '1' : '0')
  if (!s.sound) p.set('sound', '0')
  if (s.announcer !== 'male') p.set('voice', s.announcer)
  if (s.bot) p.set('bot', '1')
  if (s.companion !== 'off') p.set('companion', s.companion)
  if (s.damage === false) p.set('damage', '0')
  if (s.flightAids !== 'full') p.set('flightaids', s.flightAids)
  for (const [k, v] of new URLSearchParams(location.search)) p.set(k, v)
  gpCache = { key, p }
  return p
}
