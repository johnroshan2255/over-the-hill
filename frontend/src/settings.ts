import { store } from './store'
import { urlParams } from './devtools'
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
  /** MSAA: 'auto' (4× on a PC, 2× on a weak GPU, none on a phone), off, or the samples asked for (WebGPU: 1 or 4 only) */
  antialias: 'auto' | 'off' | '2' | '4'
  /** The rendering resolution, a FIXED % of full (2026-12-10, the user: "don't auto adjust it … add auto option there"):
   *  it was 'auto' — full, lowered by the game itself when slow; nothing lowers it now. */
  resolution: '100' | '90' | '75' | '67' | '50'
  /** GRASS THINNING (2026-12-10 — the user: "only reduce some thickness of grass automatically"): while the game runs
   *  under ~52 fps the grass is thinned (to 45 % of its tufts at most, the rest wider), thickened again when it's fast —
   *  the ONLY thing the game changes by itself. Off: nothing changes by itself. (It was the resolution, lowered.) */
  autoGrass: boolean
  /** THE RENDERER: 'auto' (WebGPU on a desktop, WebGL 2 on phones and weak GPUs), or one forced. Taken at a restart. */
  api: 'auto' | 'webgpu' | 'webgl2'
  /** A FRAME-RATE LIMIT (fps; 'off': the screen's own rate) — a laptop's fan, a phone's heat. */
  fpsCap: 'off' | '30' | '60' | '120'
  fpsOverlay: boolean
  /** THE RAIN ON THE CAR (oth/Drops.ts): the drops on its glass and its shell. 'auto': at ULTRA on a PC and a high-end
   *  phone; 'on' / 'off': wherever / nowhere. (The mud's wash is every device's, whatever this says.) */
  rain: 'auto' | 'on' | 'off'
  /** GOD RAYS (oth/Glow.ts — 2026-12-18, the user: the beams 'too heavy … not even real god rays'): 'real' beams only
   *  where the sun's baked shade (the hills', the trees') shows light breaking through, 'soft' the even beams among the
   *  trees, 'off' none — the sun's glow stays with each. Live, no restart. */
  godRays: 'real' | 'soft' | 'off'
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
  resolution: '100',
  autoGrass: true,
  api: 'auto',
  fpsCap: 'off',
  fpsOverlay: false,
  rain: 'auto',
  godRays: 'real',
  sound: true,
  announcer: 'male',
  bot: false,
  companion: 'off',
  events: true,
  damage: true,
  flightAids: 'full',
}

const KEY = 'overhill.settings.v1'
/** THE DEVICE's OWN settings — the screen's and the sound's: a NEW GAME keeps them (save.ts), and where the progress follows
 *  the account (store.ts, CrazyGames) they don't: a desk PC's ULTRA is not for the laptop. */
export const DEVICE: (keyof Settings)[] = ['quality', 'antialias', 'resolution', 'autoGrass', 'fpsCap', 'api', 'fpsOverlay', 'rain', 'sound', 'announcer']
/** What's kept: all of it in this browser, or the player's with their account and the device's here. */
function readSettings(): Partial<Settings> {
  const here = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
  if (!store.remote) return here
  const s = JSON.parse(store.getItem(KEY) ?? '{}') as Record<string, unknown>
  for (const k of DEVICE) { delete s[k]; if (here[k] !== undefined) s[k] = here[k] }
  return s as Partial<Settings>
}

export function loadSettings(): Settings {
  try {
    // (every game starts IN THE CAR — 2026-11-05, the user: "the default is the car, not the cycle": the garage's
    //  two-wheeler is for this session, never carried to the next load; ?ride= still starts on one — the harnesses)
    const stored = readSettings()
    const s: Settings = { ...DEFAULTS, ...stored, ride: 'car' }
    // (a car no longer in the garage — the G500 `gwagen`, the E30 `bmw`, shelved 2026-11-10: the main car, the off-roader)
    if (s.car === 'gwagen' || s.car === 'bmw' || s.car === 'g500' || s.car === 'e30') s.car = DEFAULTS.car
    // (the one paint for every car — before 2026-11-16 — is dropped: each car back in its factory colour)
    delete (s as unknown as { paint?: unknown }).paint
    if (!s.paints || typeof s.paints !== 'object') s.paints = {}
    if (s.companion !== 'friend' && (s.companion !== 'enemy' || !WEAPONS_ON)) s.companion = 'off' // (no fights: features.ts)
    if (s.rain !== 'on' && s.rain !== 'off') s.rain = 'auto'
    if (s.godRays !== 'soft' && s.godRays !== 'off') s.godRays = 'real'
    // (the GRAPHICS kept as set — 2026-12-10: an old 'auto' resolution is 100 %, the game no longer lowering it by itself)
    if (!['100', '90', '75', '67', '50'].includes(s.resolution)) s.resolution = '100'
    if (!['auto', 'off', '2', '4'].includes(s.antialias)) s.antialias = 'auto'
    if (s.api !== 'webgpu' && s.api !== 'webgl2') s.api = 'auto'
    if (!['off', '30', '60', '120'].includes(s.fpsCap)) s.fpsCap = 'off'
    s.autoGrass = s.autoGrass !== false
    // (UPSCALING (FSR) is gone from the settings — 2026-12-10, the user: "remove upscaling FSR, it must always be off";
    //  a choice made before is dropped: never upscaled. ?fsr= stays a developer's A/B only)
    delete (s as unknown as { upscale?: unknown }).upscale
    delete (s as unknown as { dynamicRes?: unknown }).dynamicRes
    if (s.announcer !== 'female' && s.announcer !== 'off') s.announcer = 'male'
    if (s.flightAids !== 'standard' && s.flightAids !== 'off') s.flightAids = 'full'
    // (THE GRASS is the GLADE for everyone — 2026-12-03, the user: "remove the grass change in settings, our glade the
    //  default"; SETTINGS › GRAPHICS › Grass, Carpet / Glade, is gone: a Carpet chosen before is dropped with it.
    //  ?grass=carpet stays a developer's A/B only — scripts/harness/grasscost.mjs)
    delete (s as unknown as { grass?: unknown }).grass
    delete (s as unknown as { gladeDefault?: unknown }).gladeDefault
    return s
  } catch {
    return { ...DEFAULTS } // (private window / blocked storage: the defaults)
  }
}

export function saveSettings(s: Settings): void {
  try {
    if (store.remote) {
      const mine: Partial<Settings> = {}, rest: Partial<Settings> = { ...s }
      for (const k of DEVICE) { (mine as Record<string, unknown>)[k] = s[k]; delete rest[k] }
      localStorage.setItem(KEY, JSON.stringify(mine))
      store.setItem(KEY, JSON.stringify(rest))
    } else localStorage.setItem(KEY, JSON.stringify(s))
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
  try { raw = (localStorage.getItem(KEY) ?? '') + (store.remote ? store.getItem(KEY) ?? '' : '') } catch { /* (none) */ }
  const key = raw + '|' + location.search
  if (gpCache?.key === key) return gpCache.p
  const s = loadSettings(), p = new URLSearchParams()
  p.set('car', s.car)
  if (s.ride !== 'car') p.set('ride', s.ride)
  if (s.paints[s.car]) p.set('paint', s.paints[s.car].replace('#', ''))
  if (s.quality !== 'auto') p.set('tier', s.quality)
  if (s.antialias === 'off') p.set('aa', '0')
  else if (s.antialias !== 'auto') { p.set('aa', '1'); p.set('msaa', s.antialias) }
  if (s.resolution !== '100') p.set('scale', s.resolution)
  p.set('adaptive', s.autoGrass ? '1' : '0')
  if (s.api !== 'auto') p.set('api', s.api)
  if (s.fpsCap !== 'off') p.set('fpscap', s.fpsCap)
  if (s.fpsOverlay) p.set('stats', '1')
  if (s.rain !== 'auto') p.set('drops', s.rain === 'on' ? '1' : '0')
  p.set('gearbox', s.gearbox)
  p.set('aids', s.aids)
  p.set('offroad', s.offroadAssist ? '1' : '0')
  if (!s.sound) p.set('sound', '0')
  if (s.announcer !== 'male') p.set('voice', s.announcer)
  if (s.bot) p.set('bot', '1')
  if (s.companion !== 'off') p.set('companion', s.companion)
  if (s.damage === false) p.set('damage', '0')
  if (s.flightAids !== 'full') p.set('flightaids', s.flightAids)
  for (const [k, v] of urlParams()) p.set(k, v)
  gpCache = { key, p }
  return p
}
