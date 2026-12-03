import { GAME_NAME, platform } from '../platform'
import { WEAPONS_ON } from '../oth/features'
import keyArt from '../assets/ui/key-art.jpg'
import keyArtSmall from '../assets/ui/key-art-sm.jpg'
import keyArtAvif from '../assets/ui/key-art.avif'
import keyArtLargeAvif from '../assets/ui/key-art-lg.avif'
import keyArtSmallAvif from '../assets/ui/key-art-sm.avif'
import { PAINTS, VEHICLES, vehicleDef, type VehicleDef } from '../gameplay/vehicle/catalogue'
import { carPrice, loadJournal, owns, saveJournal, type Journal } from '../journal'
import { loadProgress, type Progress } from '../save'
import { DEFAULTS, loadSettings, saveSettings, type CarId, type RideId, type Settings } from '../settings'
import { type Account, accountSlot, ApiError, createWorld, defaultName, enterWorld, type Feats, findPublic, friendsSessions, joinWorld, listWorlds, loadAccount, myRewards, putLook, type SessionKind, signIn, type WorldRow } from '../net/api'
import EVENTS from '../../../proto/events.json'
import './menu.css'

/**
 * THE FRONT END (GTA-style, square-edged): the TITLE screen (continue / new start / garage / settings) over the key
 * art, and the same screens as the PAUSE menu over the game. Plain DOM, built once per opening and dropped when it
 * closes; nothing of it runs while playing. Keyboard (↑ ↓ choose, ← → change, Enter, Esc back, Q / E tabs), mouse and
 * touch.
 *
 * Settings are saved as they change (settings.ts); the game reads them when it starts — in the pause menu a change is
 * taken AT ONCE (onSettings → main.ts applySettings, 2026-11-08: the user changed them in play and nothing happened);
 * the few that need the world rebuilt (Quality, Anti-aliasing) restart it right here when you resume.
 */
export interface MenuHandlers {
  /** Title: start the game (resume = from the saved progress). */
  onPlay?: (resume: boolean) => void
  /** (the title) NEW GAME, the warning confirmed: the progress erased and a fresh game begun (main.ts) */
  onNewGame?: () => void
  /** HOW TO PLAY (the title's and the pause menu's — HowTo.ts) */
  onHowTo?: () => void
  /** THE TUTORIAL played again (the pause menu's — Tour.ts) */
  onTutorial?: () => void
  /** Pause: back to the game. */
  onResume?: () => void
  /** Pause: save and restart with the new settings, at the same spot. */
  onRestart?: () => void
  /** Pause: save and go back to the title screen. */
  onQuit?: () => void
  /** Pause: the GARAGE's pick taken at once (the car, or a two-wheeler) — the game swaps you onto it. */
  onVehicle?: (ride: RideId, car: CarId) => void
  /** BUYING A CAR (the garage — docs/PLAN_explore.md §6): in the game the game's purse pays (true: bought); on the title
   *  screen, left out, the journal pays here. */
  onBuy?: (car: CarId, price: number) => boolean
  /** (in the game) its purse and cars as they are now — the saved journal lags them, or isn't kept (?save=0) */
  journal?: () => Journal
  /** Pause: a setting changed — the game takes what it can at once (main.ts applySettings); key: which one. */
  onSettings?: (s: Settings, key: keyof Settings) => void
  /** Title: into co-op world `world`, a session of kind `kind` (the CO-OP screen). */
  onCoop?: (world: string, kind: SessionKind) => void
  /** Pause, in a co-op session: who's in it and what it is (the ONLINE screen) — null: playing alone. */
  online?: () => OnlineInfo | null
  /** Pause › ONLINE: a GPS route to player `sid`; a new public session; leave the session; `kick` — the host's word or
   *  our vote to put `sid` out; `report` them (`why`); `invite` — the way in copied (→ what was copied). What comes
   *  back (if anything) is shown as the screen's note. */
  onSession?: (what: 'gps' | 'public' | 'leave' | 'kick' | 'report' | 'invite' | 'event' | 'drop' | 'mute', sid?: number, why?: 'name' | 'abuse' | 'cheating' | 'griefing') => void | Promise<string>
  /** (in a co-op session) a title and gear put on: the room is told, everyone sees — else the server's HTTP is asked. */
  onWear?: (title: string, gear: string[]) => Promise<void>
  /** A title and gear put on (once the server took them): the game puts the gear on our car. */
  onLook?: (title: string, gear: string[]) => void
  /** Camp: its name and what you can do there. */
  heading?: string
  items?: MenuItem[]
}

export interface MenuItem { label: string; note?: string; disabled?: boolean; go: () => void }

/** A co-op session as the pause menu's ONLINE shows it. */
export interface OnlineInfo {
  name: string; kind: SessionKind; code: string; max: number; ping: number
  /** Why it's offline (reconnecting, or lost) — empty while connected. */
  offline: string
  /** (host: the session's — they alone set the time and the weather) */
  players: { sid: number; name: string; colour: string; doing: string; dist: number; you: boolean; host: boolean; title?: string; muted?: boolean }[]
  /** What putting a player out is here: the host's word (`host`: ours to give), a vote (`vote` — a public session),
   *  or nothing we can do (`none`: a guest in a session of someone's own). */
  kick: 'host' | 'vote' | 'none'
  /** An event can be started here by us (the host of a session of their own, two or more in) — docs/EVENTS.md. */
  canCall: boolean
}
const KIND_NAME: Record<string, string> = { public: 'Public session', friends: 'Closed friend session', invite: 'Invite-only session', solo: 'Solo session' }

type Screen = 'main' | 'garage' | 'settings' | 'journal' | 'coop' | 'online'
interface Opt<T> { v: T; label: string }
interface Choice<K extends keyof Settings = keyof Settings> { key: K; label: string; help: string; options: Opt<Settings[K]>[] }

/** The paint swatches: the car's FACTORY colour (null — its real machine's own), the catalogue's paints, then the
 *  paints the EVENTS pay (docs/events/REWARDS.md — `reward`: its id; locked till the account has it). */
const SWATCHES: { name: string; hex: string | null; reward?: string }[] = [{ name: 'Factory colour', hex: null }, ...PAINTS, ...EVENTS.rewards.paints.map((p) => ({ name: p.name, hex: p.hex, reward: p.id }))]
/** What earns a reward, in words. */
type Need = { played?: number; wins?: number; won?: string; each?: boolean }
const needText = (n: Need): string => (n.won ? `Win ${/^[aeiou]/i.test((EVENTS.kinds as Record<string, { name: string }>)[n.won].name) ? 'an' : 'a'} ${(EVENTS.kinds as Record<string, { name: string }>)[n.won].name.toLowerCase()}` : n.each ? 'Win one of each: a race, a climb, a hill, a hide and a convoy' : n.wins ? `Win ${n.wins} events` : `Play ${n.played === 1 ? 'an event' : `${n.played} events`}`)

const DRIVING: Choice[] = [
  { key: 'gearbox', label: 'Gearbox', help: 'Automatic shifts for you. Manual: the ▲ ▼ gear box by the speed (tap or click), or X up / Z down on a keyboard.', options: [{ v: 'auto', label: 'Automatic' }, { v: 'manual', label: 'Manual' }] },
  { key: 'aids', label: 'Driving aids', help: 'Full: cornering and traction help, smooth like GTA. Standard: ABS and traction only. Off: the raw machine.', options: [{ v: 'full', label: 'Full' }, { v: 'standard', label: 'Standard' }, { v: 'off', label: 'Off' }] },
  { key: 'offroadAssist', label: 'Off-road assist', help: 'On: more torque on steep ground, climbs up to 70°. Off: only what the real car can do.', options: [{ v: true, label: 'On' }, { v: false, label: 'Off' }] },
] as Choice[]

const GRAPHICS: Choice[] = [
  { key: 'quality', label: 'Quality', help: 'How much the world draws: grass, trees, draw distance. Auto picks the best for this device.', options: [{ v: 'auto', label: 'Auto' }, { v: 'low', label: 'Low' }, { v: 'medium', label: 'Medium' }, { v: 'high', label: 'High' }, { v: 'ultra', label: 'Ultra' }] },
  { key: 'antialias', label: 'Anti-aliasing', help: 'Smooth edges (MSAA). Off is faster on weak GPUs, with sharper stair-steps.', options: [{ v: 'auto', label: 'Auto' }, { v: 'off', label: 'Off' }] },
  { key: 'resolution', label: 'Resolution', help: 'Auto: full resolution (a phone lowers it only when it slows down). A fixed scale renders fewer pixels: faster, softer.', options: [{ v: 'auto', label: 'Auto' }, { v: '100', label: '100%' }, { v: '75', label: '75%' }, { v: '50', label: '50%' }] },
  { key: 'upscale', label: 'Upscaling (FSR)', help: 'AMD FSR 1: the world drawn at fewer pixels, then upscaled and sharpened. Helps when the GPU is the limit (phones, Chromebooks, 4K screens). Quality 77%, Balanced 67%, Performance 50%.', options: [{ v: 'off', label: 'Off' }, { v: 'quality', label: 'Quality' }, { v: 'balanced', label: 'Balanced' }, { v: 'performance', label: 'Perf' }] },
  { key: 'rain', label: 'Rain on the car', help: 'Water drops on the car\'s glass and paint in the rain — running down the windows, cleared by the wipers (P). Auto: on a PC and on a high-end phone, at Ultra. On: on this device whatever it is (a slower phone loses some frames while it rains). Off: never. Mud washes off in the rain on every device either way.', options: [{ v: 'auto', label: 'Auto' }, { v: 'on', label: 'On' }, { v: 'off', label: 'Off' }] },
  { key: 'grass', label: 'Grass', help: 'Carpet: short, thick pointed tufts that hide the ground. Glade: long thin blades that arc over and droop, out of a soft cotton undercoat — a meadow. Both take the colour of the ground they grow on; the glade is a little heavier on the graphics card.', options: [{ v: 'carpet', label: 'Carpet' }, { v: 'glade', label: 'Glade' }] },
  { key: 'fpsOverlay', label: 'FPS overlay', help: 'Frame rate, frame time and draw counts in the corner (also F3 in game).', options: [{ v: false, label: 'Off' }, { v: true, label: 'On' }] },
] as Choice[]

const AUDIO: Choice[] = [
  { key: 'sound', label: 'Sound', help: 'The engine, the tyres, the valley and the music (also M in game).', options: [{ v: true, label: 'On' }, { v: false, label: 'Off' }] },
  { key: 'announcer', label: 'Announcer', help: 'The voice that calls a co-op event: three, two, one, GO — hurry up near the end, and how it went. Everyone in the session hears it at the same moment.', options: [{ v: 'male', label: 'Male' }, { v: 'female', label: 'Female' }, { v: 'off', label: 'Off' }] },
] as Choice[]

const PLAY: Choice[] = [
  { key: 'flightAids', label: 'Flight aids', help: 'The plane (the Kestrel, on Stillwater Field). Full: the stick asks for a turn and lets go to hold it, stall protection, no ground loops or nose-overs, the landing guide and PULL UP. Standard: the controls as you move them, the rudder kept coordinated, the engine’s pull halved. Off: the real thing — torque, P-factor, spins, nose-overs, carburettor ice.', options: [{ v: 'full', label: 'Full' }, { v: 'standard', label: 'Standard' }, { v: 'off', label: 'Off' }] },
  { key: 'damage', label: 'Car damage', help: 'Crashes count: the body crumples where it is hit, windows crack and fall out, lamps break, a bent axle pulls the car to one side, tyres burst, a wheel can be torn off, and the engine wears out — steam, smoke, misfires, then it dies; a burning car blows up. Mend it by resting at a camp, or with REPAIR on the wheel (for ◆). Off: cars take nothing. Changing it restarts the game.', options: [{ v: true, label: 'On' }, { v: false, label: 'Off' }] },
  { key: 'companion', label: 'Companion', help: WEAPONS_ON ? 'Solo play only. Companion: a man who walks beside you, sits in your passenger seat when you get in near him, or follows in his own car (H calls him). Enemy: he comes after you — punches and kicks on foot (you hit back: J punch, U kick), and rams your car with his. Off: you are alone.' : 'Solo play only. Companion: a man who walks beside you, sits in your passenger seat when you get in near him, or follows in his own car (H calls him). Off: you are alone.', options: [{ v: 'off', label: 'Off' }, { v: 'friend', label: 'Companion' }, ...(WEAPONS_ON ? [{ v: 'enemy', label: 'Enemy' }] : [])] },
] as Choice[]

const COOP: Choice[] = [
  { key: 'events', label: 'Events', help: 'In a public session an event is called every few minutes — a race to a tower, a hill climb, king of the hill, hide & seek: a ring on the ground and a marker on the map; drive into the ring and you are in. Off: you are shown none of it and never entered. (In a session of your own the host starts one: pause › ONLINE › SESSION.)', options: [{ v: true, label: 'On' }, { v: false, label: 'Off' }] },
  { key: 'bot', label: 'Helper bot', help: 'In a co-op world in the valley, a bot named after you joins as another player: he walks the valley, chops trees and mines stone, claims land, builds a cottage, a cabin, a garden or a camp, then takes it down and moves on. You see him on the map and in the chat. Off: he takes his things down and leaves.', options: [{ v: false, label: 'Off' }, { v: true, label: 'On' }] },
] as Choice[]

const KEYS: [string, string][] = [
  ['W A S D', 'Drive and steer · on foot: move'], ['F', 'Get out / get in'], ['H', 'Companion: call him to you / into your car'], ['J / U', 'On foot — fists: punch / kick (pressed again as each lands: the next out of it) · a gun: fire (left mouse) / AIM while held (right mouse; the sniper: the scope, the wheel steps it)'], ['R', 'A gun: reload'], ['V', 'First person (a gun there is held as in CS:GO) / third person (as in GTA: carried till aimed)'], ['Q', 'The wheel — its second button: the weapons you have found'], ['Space', 'Handbrake · on foot: jump'], ['Shift', 'Boost · on foot: sprint'], ['X / Z', 'Gear up / down (manual)'], ['4', 'Low range in / out (4L — near a stop; the cars that have one)'], ['E', 'Winch: take the hook off your bumper (from the car you get out), carry it to another car and E at its tow point (two in front, the hitch behind — one hook each), then WINCH (E away from the hook, or in the car) to pull; E at the hook takes it off, E at your bumper hangs it back'], ['R', 'Reset the car'],
  ['C', 'Camp: pitch / rest'], ['B', 'Build (co-op): mark your land'], ['1 / 2', 'Overlander 4×4 / Sierra K'], ['L', 'Lights'], ['N', 'Minimap'], ['Tab', 'Map'], ['V', 'Free camera'], ['+ −', 'Zoom'], ['G', 'Time of day'], ['Shift + G', 'Weather'], ['M', 'Sound'], ['F3', 'Stats'], ['Q', 'Action wheel'], ['Esc', 'Pause'],
]

/** THE GARAGE's vehicles (2026-11-05, the user: "car to bike must be chosen where we choose the jeep and the BMW"):
 *  the cars, and the two-wheelers they carry. */
interface Ride { ride: RideId; car?: VehicleDef; name: string; line: string; blurb: string; img?: string }
/** THE GARAGE'S PICTURES (2026-11-16, the user: "while selecting cars show an image of the car — now we don't know which
 *  one we are going to select"): each ride as the game draws it, in its factory colour — src/assets/ui/cars/<id>.jpg,
 *  640 × 360, made by scripts/harness/garageshots.mjs (run it again after a model changes). */
const RIDE_IMG = import.meta.glob('../assets/ui/cars/*.jpg', { query: '?url', import: 'default', eager: true }) as Record<string, string>
const rideImg = (id: string): string | undefined => RIDE_IMG[`../assets/ui/cars/${id}.jpg`]

/** THE PICTURES IN YOUR PAINT (2026-12-03 — they showed the factory colour whatever the car was painted): each car's
 *  paint sheet (garageshots.mjs: the same view painted black over white) laid out as black + paint × (white − black),
 *  in linear light — made once per car and colour, kept as a blob's URL. Undefined till it's made (then `onReady`). */
const PAINTED = new Map<string, string>()
const SHEETS = new Map<string, Promise<{ k: Float32Array; w: Float32Array } | null>>()
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
const toSrgb = (l: number) => Math.round(255 * Math.max(0, Math.min(1, l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)))
function sheetOf(id: string): Promise<{ k: Float32Array; w: Float32Array } | null> {
  let s = SHEETS.get(id)
  if (!s) {
    const url = RIDE_IMG[`../assets/ui/cars/${id}.paint.jpg`]
    s = !url ? Promise.resolve(null) : new Promise((done) => {
      const im = new Image()
      im.onerror = () => done(null)
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = 640; c.height = 720
        const g = c.getContext('2d', { willReadFrequently: true })!
        g.drawImage(im, 0, 0, 640, 720)
        const d = g.getImageData(0, 0, 640, 720).data, n = 640 * 360 * 4
        const k = new Float32Array(n), w = new Float32Array(n)
        for (let i = 0; i < n; i++) { k[i] = LIN[d[i]]; w[i] = LIN[d[n + i]] }
        done({ k, w })
      }
      im.src = url
    })
    SHEETS.set(id, s)
  }
  return s
}
function paintedPicture(id: string, hex: string, onReady: () => void): string | undefined {
  const key = `${id}|${hex}`, have = PAINTED.get(key)
  if (have) return have
  void sheetOf(id).then((sh) => {
    if (!sh || PAINTED.has(key)) return
    const col = parseInt(hex.slice(1), 16), P = [LIN[(col >> 16) & 255], LIN[(col >> 8) & 255], LIN[col & 255]]
    const c = document.createElement('canvas'); c.width = 640; c.height = 360
    const g = c.getContext('2d')!, img = g.createImageData(640, 360), o = img.data
    for (let i = 0; i < o.length; i += 4) {
      for (let ch = 0; ch < 3; ch++) { const k = sh.k[i + ch], d = sh.w[i + ch] - k; o[i + ch] = toSrgb(k + P[ch] * (d > 0.004 ? d : 0)) }
      o[i + 3] = 255
    }
    g.putImageData(img, 0, 0)
    c.toBlob((b) => { if (!b) return; PAINTED.set(key, URL.createObjectURL(b)); onReady() }, 'image/jpeg', 0.9)
  })
  return undefined
}
const RIDES: Ride[] = [
  ...VEHICLES.map((v): Ride => ({ ride: 'car', car: v, name: v.name, line: carLine(v), blurb: v.blurb, img: rideImg(v.id) })),
  { ride: 'moto', name: 'Motorbike', line: '450 cm³ · ~80 hp · 5 gears', img: rideImg('moto'), blurb: 'A motocross bike: 310 mm of travel, ~180 km/h, climbs faces to 70°. Wheelies (↓ + throttle), stoppies, jumps and flips. Your car waits where you take it out.' },
]

const TABS: Record<Exclude<Screen, 'main'>, string[]> = { garage: ['Vehicle', 'Paint', 'Driving', 'Ranger'], settings: ['Graphics', 'Audio', 'Play', 'Co-op', 'Controls'], journal: ['Journal'], coop: ['Sessions'], online: ['Players', 'Session'] }

/** A ride's picture (a tile's, the side panel's): loaded when it comes into view, never dragged. */
function picture(src: string, name: string, cls = 'oh-car-img'): HTMLImageElement {
  const i = document.createElement('img')
  i.className = cls; i.src = src; i.alt = name; i.loading = 'lazy'; i.decoding = 'async'; i.draggable = false
  i.width = 640; i.height = 360
  return i
}

export class Menu {
  readonly root = document.createElement('div')
  private s: Settings = loadSettings()
  private j: Journal = loadJournal()
  /** A line for the side panel after a try (e.g. "Need 40 more coins"). */
  private readonly progress: Progress | null = loadProgress()
  private screen: Screen = 'main'
  /** (the title) NEW GAME pressed with progress kept: the warning shows instead of the list (0: keep, 1: erase) */
  private warn: number | null = null
  private tab = 0
  private sel = 0
  private readonly onKey = (e: KeyboardEvent) => this.key(e)

  constructor(private readonly mode: 'title' | 'pause' | 'camp', private readonly h: MenuHandlers) {
    this.root.className = 'oh-front' + (mode !== 'title' ? ' oh-pause' : '')
    if (mode === 'title') {
      const art = document.createElement('div')
      art.className = 'oh-art'
      // THE PICTURE AT THE SCREEN'S SIZE (2026-11-27, the user: "the image has no clarity — I gave you a high quality
      // one"): it was one 1672 px JPEG, its colour thinned (4:2:0, q 82: the truck's reds smeared), drawn ~1.4× its
      // size on a 1080p screen. Now AVIF with all its colour (4:4:4) — the small one under 900 px, the picture as
      // given, and for a screen wider than it a LARGE one (2508 px: Lanczos and a light sharpening, made once here —
      // crisper than the browser's own stretch); a browser with no AVIF keeps the JPEG (the first line: the second is
      // ignored there)
      const small = matchMedia('(max-width: 900px)').matches, wide = innerWidth * Math.min(devicePixelRatio || 1, 2) > 1700
      art.style.backgroundImage = `url(${small ? keyArtSmall : keyArt})`
      art.style.backgroundImage = `image-set(url(${small ? keyArtSmallAvif : wide ? keyArtLargeAvif : keyArtAvif}) type("image/avif"), url(${small ? keyArtSmall : keyArt}) type("image/jpeg"))`
      const shade = document.createElement('div')
      shade.className = 'oh-shade'
      this.root.append(art, shade)
    }
    this.root.append(this.view)
    document.body.append(this.root)
    window.addEventListener('keydown', this.onKey, true)
    if (mode === 'title') window.addEventListener('resize', this.fitTitle)
    this.render()
  }

  /** THE LIST AROUND THE PAINTED TITLE (2026-12-02 — the key art carries "Beyond the Ridge" at its top left): the
   *  picture held by its top-left corner (upright: its whole width across the top), the title's foot worked out on the
   *  screen, and the list under it — lowered if it must; with no room under it (a phone held sideways), at the right,
   *  beside the truck. */
  private readonly fitTitle = (): void => {
    const W = innerWidth, H = innerHeight, tall = W < H
    this.root.classList.toggle('oh-tall', tall)
    const m = this.view.querySelector('.oh-main') as HTMLElement | null
    if (!m) return
    m.classList.remove('oh-main-low', 'oh-main-right')
    // (the art: 1674 × 939, its box 1.5 % past the screen each side; the title's foot — its rules under OFF-ROAD
    //  ADVENTURE — at 470 px of it)
    const aw = W * 1.03, ah = H * 1.03, s = tall ? aw / 1674 : Math.max(aw / 1674, ah / 939), foot = -0.015 * H + 470 * s
    if (m.getBoundingClientRect().top > foot + 10) return
    m.classList.add('oh-main-low')
    if (m.getBoundingClientRect().top > foot + 10) return
    m.classList.replace('oh-main-low', 'oh-main-right')
  }

  close(): void {
    clearInterval(this.onlineTimer)
    window.removeEventListener('keydown', this.onKey, true)
    window.removeEventListener('resize', this.fitTitle)
    document.body.classList.remove('oh-panel-open')
    this.root.remove()
  }

  /** The title screen while the game loads: the list gives way to a bar (main.ts feeds it). */
  loading(text: string, f: number): void {
    this.view.replaceChildren(this.brand(), el('div', 'oh-loading', [text, (() => { const i = document.createElement('i'); i.style.setProperty('--p', `${Math.round(f * 100)}%`); return i })()]))
  }

  // ---------------------------------------------------------------------------------------------------- the screens
  private readonly view = document.createElement('div')

  /** Which list was showing, and how far each scrolling part of it was scrolled (kept across a redraw). */
  private shown = ''
  private render(): void {
    // (a panel fills the top right: the full-screen button steps aside — index.html)
    document.body.classList.toggle('oh-panel-open', this.screen !== 'main')
    // A REDRAW KEEPS THE SCROLL (2026-11-10, the user, on a phone: "when I click something it scrolls to the top, so
    // selection won't work" — the garage's twenty cars: every redraw built the list anew, at its top): the lists'
    // scroll taken before, put back after — while the same screen and tab show; then the selected row brought into
    // view if it's outside it (the arrow keys walking down a long list).
    const key = `${this.mode}/${this.screen}/${this.tab}`, kept = this.shown === key ? [...this.view.querySelectorAll('.oh-list, .oh-side')].map((e) => e.scrollTop) : []
    this.shown = key
    this.draw()
    if (this.mode === 'title') this.fitTitle()
    this.view.querySelectorAll('.oh-list, .oh-side').forEach((e, i) => { if (kept[i]) e.scrollTop = kept[i] })
    const sel = this.view.querySelector('.oh-list .sel') as HTMLElement | null, box = sel?.closest('.oh-list')
    if (sel && box) {
      const a = sel.getBoundingClientRect(), b = box.getBoundingClientRect()
      if (kept.length && (a.top < b.top || a.bottom > b.bottom)) sel.scrollIntoView({ block: 'nearest' })
    }
  }
  private draw(): void {
    if (this.screen === 'main' && this.warn !== null) this.view.replaceChildren(this.warning(), this.hints(['↑ ↓', 'Choose'], ['Enter', 'Select'], ['Esc', 'Keep my game']))
    else if (this.screen === 'main') this.view.replaceChildren(...(this.mode === 'title' ? [this.brand()] : this.mode === 'camp' ? [this.brand(this.h.heading ?? 'Camp', 'Camp')] : []), this.mainList(), this.hints(['Enter', 'Select'], ...(this.mode !== 'title' ? [['Esc', this.mode === 'camp' ? 'Leave' : 'Resume'] as [string, string]] : [])))
    else if (this.screen === 'coop') this.view.replaceChildren(this.panel(), this.hints(['↑ ↓', 'Choose'], ['Enter', 'Select'], ['Esc', 'Back']))
    else if (this.screen === 'online') this.view.replaceChildren(this.panel(), this.hints(['↑ ↓', 'Choose'], ['Enter', 'Select'], ['Q E', 'Tabs'], ['Esc', 'Back']))
    else this.view.replaceChildren(this.panel(), this.hints(['↑ ↓', 'Choose'], ['← →', 'Change'], ['Q E', 'Tabs'], ['Esc', 'Back']))
  }

  private brand(title = GAME_NAME, sub = 'The Valley'): HTMLElement {
    // (the title screen: the key art carries the title — "Beyond the Ridge · Off-Road Adventure", 2026-12-02)
    return el('header', 'oh-brand' + (this.mode === 'camp' ? ' oh-brand-camp' : this.mode === 'title' ? ' oh-brand-painted' : ''), [el('h1', '', [title]), el('p', '', [sub])])
  }

  private mainItems(): MenuItem[] {
    if (this.mode === 'camp') return this.h.items ?? []
    if (this.mode === 'pause') {
      const on = this.h.online?.()
      return [
        { label: 'Resume', go: () => this.h.onResume?.() },
        ...(on ? [{ label: 'Online', note: `${on.players.length} ${on.players.length === 1 ? 'player' : 'players'}${on.offline ? ' · offline' : ''}`, go: () => this.openOnline() }] : []),
        { label: 'Garage', go: () => this.open('garage') },
        { label: 'Settings', go: () => this.open('settings') },
        { label: 'Journal', note: `${this.j.coins} ◆`, go: () => this.open('journal') },
        ...(this.h.onHowTo ? [{ label: 'How to play', go: () => this.h.onHowTo?.() }] : []),
        ...(this.h.onTutorial ? [{ label: 'Tutorial', note: 'play it again', go: () => this.h.onTutorial?.() }] : []),
        { label: 'Apply & restart', note: 'here', go: () => this.h.onRestart?.() },
        { label: 'Quit to title', go: () => this.h.onQuit?.() },
      ]
    }
    const p = this.progress
    return [
      ...(p ? [{ label: 'Continue', note: `${(p.travelled / 1000).toFixed(1)} km · ${ago(p.savedAt)}`, go: () => this.h.onPlay?.(true) }] : []),
      { label: this.hasProgress() ? 'New game' : 'Play', note: 'The Valley', go: () => { if (this.hasProgress() && this.h.onNewGame) { this.warn = 0; this.render() } else this.h.onPlay?.(false) } },
      { label: 'Garage', go: () => this.open('garage') },
      { label: 'Settings', go: () => this.open('settings') },
      { label: 'Journal', note: `${this.j.coins} ◆`, go: () => this.open('journal') },
      { label: 'Co-op', note: 'with friends', go: () => void this.openCoop() },
      ...(this.h.onHowTo ? [{ label: 'How to play', go: () => this.h.onHowTo?.() }] : []),
    ]
  }

  /** Anything a new game would erase: a journey, money, a car bought, a region unlocked, a place found. */
  private hasProgress(): boolean {
    return !!this.progress || this.j.coins > 0 || !!this.j.cars?.length || (this.j.kits ?? 0) > 0 || this.counted('oth.regions.') > 0 || this.counted('oth.found.') > 0
  }
  /** How many ids are kept under every key starting `prefix` (all the worlds'). */
  private counted(prefix: string): number {
    let n = 0
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k?.startsWith(prefix)) n += (JSON.parse(localStorage.getItem(k) ?? '[]') as unknown[]).length
      }
    } catch { /* (none) */ }
    return n
  }
  /** THE WARNING before a new game (2026-11-29, the user): what will be lost, by name and number; KEEP MY GAME first. */
  private warning(): HTMLElement {
    const p = this.progress, j = this.j, lost: string[] = []
    if (p) lost.push(`Your journey — ${(p.travelled / 1000).toFixed(1)} km travelled`)
    if (j.coins > 0) lost.push(`${j.coins.toLocaleString()} ◆ — all your money`)
    const regions = this.counted('oth.regions.'), found = this.counted('oth.found.')
    lost.push(regions ? `${regions} ${regions === 1 ? "region" : "regions"} unlocked — the map goes back under fog` : 'The map — back under fog')
    if (found) lost.push(`${found} places found`)
    if (j.cars?.length) lost.push(`${j.cars.length} ${j.cars.length === 1 ? 'car' : 'cars'} bought in the garage`)
    if ((j.kits ?? 0) > 0) lost.push(`${j.kits} repair ${j.kits === 1 ? 'kit' : 'kits'}`)
    lost.push('The vaults you opened')
    const items: [string, () => void][] = [['Keep my game', () => { this.warn = null; this.render() }], ['Erase everything & start new', () => this.h.onNewGame?.()]]
    const box = el('section', 'oh-warn', [
      el('h2', '', ['Start a new game?']),
      el('p', '', ['Everything you have done will be erased — this can\'t be undone:']),
      el('ul', '', lost.map((t) => el('li', '', [t]))),
      el('p', 'oh-warn-keep', ['Kept: your settings.']),
    ])
    const nav = el('nav', 'oh-main oh-warn-nav', items.map(([label, go], i) => {
      const b = el('button', 'oh-item' + (i === 1 ? ' oh-danger' : '') + (i === this.warn ? ' sel' : ''), [label])
      b.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.warn !== i) { this.warn = i; this.render() } })
      b.addEventListener('click', go)
      return b
    }))
    return el('div', 'oh-warn-wrap', [box, nav])
  }

  private mainList(): HTMLElement {
    const items = this.mainItems()
    this.sel = Math.min(this.sel, items.length - 1)
    return el('nav', 'oh-main', items.map((it, i) => {
      const b = el('button', 'oh-item' + (i === this.sel ? ' sel' : ''), [it.label, ...(it.note ? [el('small', '', [it.note])] : [])])
      if (it.disabled) b.setAttribute('disabled', '')
      b.addEventListener('pointerenter', (ev) => { if (hover(ev) && !it.disabled && this.sel !== i) { this.sel = i; this.render() } })
      b.addEventListener('click', () => { if (!it.disabled) it.go() })
      return b
    }))
  }

  private open(s: Screen): void {
    this.screen = s
    this.tab = 0
    this.sel = 0
    this.render()
    if (s === 'garage') void this.loadFeats()
  }

  /** WHAT THE EVENTS HAVE EARNED THIS PLAYER (the server's — docs/events/REWARDS.md): asked when the garage opens (its
   *  paints, its RANGER tab); null: not known (no account here yet, or no server — everything earned shows locked). */
  private feats: Feats | null = null
  private featsNote = ''
  private async loadFeats(): Promise<void> {
    try {
      await accountSlot()
      const a = loadAccount()
      if (!a) { this.featsNote = 'Play co-op once (CO-OP on the title screen) and what you earn in its events is kept here.'; return }
      this.feats = await myRewards(a)
      this.featsNote = ''
    } catch { this.featsNote = 'The server can\u2019t be reached — what you have earned will show when it can.' }
    if (this.screen === 'garage') this.render()
  }
  private has(reward: string | undefined): boolean { return !reward || !!this.feats?.unlocked.includes(reward) }

  /** GARAGE › RANGER: the titles the events pay — one worn by your name (your name tag, the pause menu's ONLINE), or
   *  none. In a session the room is told (everyone sees it at once); outside one the server keeps it for the next. */
  private ranger(): [HTMLElement, HTMLElement] {
    const titles = EVENTS.rewards.titles, gear = EVENTS.rewards.gear, f = this.feats, worn = f?.title ?? ''
    this.sel = Math.min(this.sel, titles.length + gear.length)
    const row = (i: number, label: string, val: string, cls: string) => {
      const b = el('button', 'oh-row' + (this.sel === i ? ' sel' : '') + cls, [el('span', '', [label]), el('span', 'oh-val', [el('b', '', [val])])])
      b.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.render() } })
      b.addEventListener('click', () => { this.sel = i; if (i <= titles.length) this.pickTitle(i); else this.pickGear(i - titles.length - 1) })
      return b
    }
    // (the GEAR after the titles: each on or off — both may be worn)
    const on = (id: string) => !!f?.gear.includes(id)
    const rows = [
      row(0, 'No title', worn === '' ? 'Worn' : '', ''),
      ...titles.map((t, k) => row(k + 1, t.name, worn === t.id ? 'Worn' : this.has(t.id) ? 'Yours' : 'Locked', this.has(t.id) ? '' : ' oh-locked')),
      ...gear.map((g, k) => row(titles.length + 1 + k, g.name, on(g.id) ? 'On' : this.has(g.id) ? 'Off' : 'Locked', (this.has(g.id) ? '' : ' oh-locked') + (k === 0 ? ' oh-gap' : ''))),
    ]
    const t = this.sel > 0 && this.sel <= titles.length ? titles[this.sel - 1] : null
    const gr = this.sel > titles.length ? gear[this.sel - titles.length - 1] : null
    const side = el('div', 'oh-side', [
      el('h4', '', [t ? t.name : gr ? gr.name : 'Ranger titles']),
      el('p', '', [gr ? (this.has(gr.id) ? `Yours. Enter: ${on(gr.id) ? 'take it off your car' : 'put it on your car'} — whichever car you drive, and the others see it.` : `${needText(gr.need as Need)} to earn it.`) : t ? (this.has(t.id) ? 'Yours. Enter: wear it by your name — on your name tag and in the pause menu’s ONLINE.' : `${needText(t.need as Need)} to earn it.`) : 'Events in co-op — a race to a tower, a hill climb, king of the hill, hide & seek, a convoy, a drop race — earn you titles, paints and gear for your car, kept with your account.']),
      ...(f ? [el('p', 'oh-note', [`Events played: ${f.played} · won: ${f.wins}`])] : []),
      ...(this.featsNote ? [el('p', 'oh-note', [this.featsNote])] : []),
    ])
    return [el('div', 'oh-list', rows), side]
  }

  /** GEAR k on or off (the title kept as it is). */
  private pickGear(k: number): void {
    const g = EVENTS.rewards.gear[k]
    if (!g || !this.feats || !this.has(g.id)) return
    const now = this.feats.gear, gear = now.includes(g.id) ? now.filter((x) => x !== g.id) : [...now, g.id], title = this.feats.title
    const done = this.h.onWear ? this.h.onWear(title, gear).then(() => ({ ...this.feats!, gear })) : (async () => { const a = loadAccount(); if (!a) throw new Error('no account'); return putLook(a, title, gear) })()
    void done.then((f) => { this.feats = f; this.featsNote = ''; this.h.onLook?.(f.title, f.gear) }, (e) => { this.featsNote = e instanceof Error ? e.message : 'Not now' }).then(() => { if (this.screen === 'garage') this.render() })
  }

  private pickTitle(i: number): void {
    const id = i === 0 ? '' : EVENTS.rewards.titles[i - 1].id
    if (!this.feats || !this.has(id || undefined)) return
    const gear = this.feats.gear
    // (in a session: the room's — everyone sees it now; outside: the server's own word)
    const done = this.h.onWear ? this.h.onWear(id, gear).then(() => ({ ...this.feats!, title: id })) : (async () => { const a = loadAccount(); if (!a) throw new Error('no account'); return putLook(a, id, gear) })()
    void done.then((f) => { this.feats = f; this.featsNote = ''; this.h.onLook?.(f.title, f.gear) }, (e) => { this.featsNote = e instanceof Error ? e.message : 'Not now' }).then(() => { if (this.screen === 'garage') this.render() })
  }

  private panel(): HTMLElement {
    const scr = this.screen as Exclude<Screen, 'main'>
    const tabs = TABS[scr]
    const head = el('div', 'oh-head', [
      el('h2', '', [scr === 'garage' ? 'Garage' : scr === 'journal' ? 'Journal' : scr === 'coop' ? 'Co-op' : scr === 'online' ? 'Online' : 'Settings']),
      el('div', 'oh-tabs', tabs.map((t, i) => {
        const b = el('button', 'oh-tab' + (i === this.tab ? ' sel' : ''), [t])
        b.addEventListener('click', () => { this.tab = i; this.sel = 0; this.render() })
        return b
      })),
      el('div', 'oh-coins', [`${this.j.coins} ◆`]),
    ])
    const [list, side] = this.body()
    const p = el('section', 'oh-panel on', [head, el('div', 'oh-body', [list, side])])
    return p
  }

  /** The tab's list and its side panel (what the selection means). */
  private body(): [HTMLElement, HTMLElement] {
    const t = TABS[this.screen as Exclude<Screen, 'main'>][this.tab]
    if (t === 'Vehicle') return this.cars()
    if (t === 'Paint') return this.paints()
    if (t === 'Ranger') return this.ranger()
    if (t === 'Journal') return this.journal()
    if (t === 'Sessions') return this.coop()
    if (t === 'Players' || t === 'Session') return this.online()
    if (t === 'Controls') return [el('div', 'oh-list', [el('div', 'oh-side', [el('div', 'oh-keys', KEYS.flatMap(([k, d]) => [el('kbd', '', [k]), el('span', '', [d])]))])]), el('div', 'oh-side', [el('h4', '', ['Controls']), el('p', '', ['Keyboard, or the on-screen pads on a touch screen. The round button top right (Q) opens the action wheel: pause, map, minimap, bike, winch, reset, lights, time, weather, sound. A gamepad comes later.'])])]
    const rows = t === 'Driving' ? DRIVING : t === 'Graphics' ? GRAPHICS : t === 'Co-op' ? COOP : t === 'Play' ? PLAY : AUDIO
    this.sel = Math.min(this.sel, rows.length - 1)
    const list = el('div', 'oh-list', rows.map((c, i) => this.row(c, i)))
    const c = rows[this.sel]
    const side = el('div', 'oh-side', [el('h4', '', [c.label]), el('p', '', [c.help]), ...(this.mode === 'pause' ? [el('p', '', [c.key === 'quality' || c.key === 'antialias' || c.key === 'rain' || c.key === 'grass' ? 'Applies when you resume: the game restarts right here.' : 'Applies at once.'])] : [])])
    return [list, side]
  }

  private row(c: Choice, i: number): HTMLElement {
    const cur = c.options.findIndex((o) => o.v === this.s[c.key])
    const label = c.options[Math.max(0, cur)].label
    const left = el('button', 'oh-arrow', ['‹']), right = el('button', 'oh-arrow', ['›'])
    left.addEventListener('click', (e) => { e.stopPropagation(); this.sel = i; this.change(c, -1) })
    right.addEventListener('click', (e) => { e.stopPropagation(); this.sel = i; this.change(c, 1) })
    const r = el('div', 'oh-row' + (i === this.sel ? ' sel' : ''), [el('span', '', [c.label]), el('span', 'oh-val', [left, el('b', '', [label]), right])])
    r.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.render() } })
    r.addEventListener('click', () => { this.sel = i; this.change(c, 1) })
    return r
  }

  private change(c: Choice, d: number): void {
    const cur = Math.max(0, c.options.findIndex((o) => o.v === this.s[c.key]))
    const next = c.options[(cur + d + c.options.length) % c.options.length]
    ;(this.s as unknown as Record<string, unknown>)[c.key] = next.v
    saveSettings(this.s)
    this.h.onSettings?.(this.s, c.key)
    this.render()
  }

  private chosen(r: Ride): boolean { return r.ride === (this.s.ride ?? 'car') && (r.ride !== 'car' || r.car!.id === this.s.car) }

  /** (the garage: a car asked to be bought — clicked once more, it is) */
  private buyAsk: string | null = null
  private buyNote = ''

  private cars(): [HTMLElement, HTMLElement] {
    this.sel = Math.min(this.sel, RIDES.length - 1)
    this.j = this.h.journal?.() ?? loadJournal()
    const tiles = RIDES.map((r, i) => {
      const on = this.chosen(r), locked = !!r.car && !owns(this.j, r.car.id)
      const b = el('button', 'oh-car' + (i === this.sel ? ' sel' : '') + (on ? ' chosen' : '') + (locked ? ' locked' : ''), [
        ...(r.img ? [picture(this.imgOf(r), r.name)] : []), el('h3', '', [r.name]), el('p', '', [r.line]), ...(on ? [el('span', 'oh-tag', ['Selected'])] : []),
        ...(locked ? [el('span', 'oh-tag oh-lock', [`🔒 ${carPrice(r.car!.id)} ◆`])] : []),
      ])
      b.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.render() } })
      b.addEventListener('click', () => { this.sel = i; this.pickCar(i) })
      return b
    })
    const r = RIDES[this.sel]
    // (a car not yours yet: its price, what you have, BUY — clicked again to confirm)
    const locked = !!r.car && !owns(this.j, r.car.id), price = r.car ? carPrice(r.car.id) : 0
    const buy: HTMLElement[] = []
    if (locked) {
      const asking = this.buyAsk === r.car!.id, can = this.j.coins >= price
      const btn = el('button', 'oh-buy' + (can ? '' : ' poor'), [asking ? `Confirm · ${price} ◆` : `Buy · ${price} ◆`])
      btn.addEventListener('click', (e) => { e.stopPropagation(); this.pickCar(this.sel) })
      buy.push(el('p', 'oh-note', [can ? `You have ${this.j.coins} ◆ — find places and climb the towers to earn more.` : `You have ${this.j.coins} ◆ — ${price - this.j.coins} more to find: places, towers, regions.`]), btn)
      if (this.buyNote) buy.push(el('p', 'oh-note oh-err', [this.buyNote]))
    }
    return [el('div', 'oh-list', [el('div', 'oh-cars', tiles)]), el('div', 'oh-side', [...(r.img ? [picture(this.imgOf(r), r.name, 'oh-side-img')] : []), el('h4', '', [r.name]), el('p', '', [r.blurb]), ...buy, ...(r.car ? [stats(r.car)] : [])])]
  }

  /** A ride's picture in the paint it has (or `hex`: a swatch looked at) — its factory picture till that's made. */
  private imgOf(r: Ride, hex: string | null = r.car ? this.s.paints[r.car.id] ?? null : null): string {
    if (!r.car || !hex) return r.img!
    return paintedPicture(r.car.id, hex, () => { if (this.screen === 'garage') this.render() }) ?? r.img!
  }

  private pickCar(i: number): void {
    const r = RIDES[i]
    // NOT YOURS YET: the first click asks, the second buys — if the purse holds it
    if (r.car && !owns(this.j, r.car.id)) {
      const id = r.car.id as CarId, price = carPrice(id)
      this.buyNote = ''
      if (this.buyAsk !== id) { this.buyAsk = id; this.render(); return }
      this.buyAsk = null
      if (this.j.coins < price) { this.buyNote = `Not enough ◆: ${price} needed, you have ${this.j.coins}`; this.render(); return }
      const ok = this.h.onBuy ? this.h.onBuy(id, price) : (() => { const j = loadJournal(); if (j.coins < price) return false; j.coins -= price; j.cars = [...(j.cars ?? []), id]; saveJournal(j); return true })()
      this.j = this.h.journal?.() ?? loadJournal()
      if (!ok) { this.buyNote = 'Not enough ◆'; this.render(); return }
    }
    this.buyAsk = null
    this.s.ride = r.ride
    if (r.car) this.s.car = r.car.id as CarId
    saveSettings(this.s)
    // (in the pause menu it's taken at once)
    this.h.onVehicle?.(this.s.ride, this.s.car)
    this.render()
  }

  /** THE PAINT of the car picked in the garage: FREE (2026-11-16, the user: "it must be free" — it cost coins), and each
   *  car its own — the first swatch its FACTORY colour, the real machine's (the catalogue's `stock.paint`). */
  private paints(): [HTMLElement, HTMLElement] {
    this.sel = Math.min(this.sel, SWATCHES.length - 1)
    const def = vehicleDef(this.s.car), mine = this.s.paints[this.s.car] ?? null
    const sw = SWATCHES.map((p, i) => {
      const locked = !this.has(p.reward)
      const b = el('button', 'oh-swatch' + (p.hex === null ? ' own' : '') + (i === this.sel ? ' sel' : '') + (p.hex === mine ? ' chosen' : '') + (locked ? ' locked' : ''), p.hex === null ? [el('span', 'oh-price', ['FACTORY'])] : locked ? [el('span', 'oh-price', ['EVENTS'])] : [])
      b.style.background = p.hex ?? def.stock.paint
      b.title = p.hex === null ? `${def.paintName ?? 'Factory colour'} — the ${def.name}'s own` : p.name
      b.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.render() } })
      b.addEventListener('click', () => { this.sel = i; this.pickPaint(i) })
      return b
    })
    const p = SWATCHES[this.sel]
    const name = p.hex === null ? (def.paintName ?? 'Factory colour') : p.name
    const rw = p.reward ? EVENTS.rewards.paints.find((q) => q.id === p.reward) : null
    const help = p.hex === null ? `The ${def.name}'s factory colour${def.paintNote ? ` — ${def.paintNote}` : ''}. Every car starts in its own.`
      : rw && !this.has(rw.id) ? `An event paint, not yet yours: ${needText(rw.need as Need).toLowerCase()} in co-op to earn it.${this.feats ? ` You have played ${this.feats.played}, won ${this.feats.wins}.` : ` ${this.featsNote}`}`
      : `Enter or click to paint the ${def.name}. ${rw ? 'Earned in the events' : 'Free'} — and only this car: the others keep theirs.`
    // (the car in the swatch looked at — its picture painted so)
    const ride = RIDES.find((q) => q.car?.id === this.s.car)
    const pic = ride?.img ? [picture(this.imgOf(ride, p.hex), ride.name, 'oh-side-img')] : []
    return [el('div', 'oh-list', [el('div', 'oh-swatches', sw)]), el('div', 'oh-side', [...pic, el('h4', '', [name]), el('p', '', [help])])]
  }

  private pickPaint(i: number): void {
    const p = SWATCHES[i]
    if (!this.has(p.reward)) return
    if (p.hex === null) delete this.s.paints[this.s.car]
    else this.s.paints[this.s.car] = p.hex
    saveSettings(this.s)
    this.h.onSettings?.(this.s, 'paints')
    this.render()
  }

  /** The JOURNAL: what's been found and earned (journal.ts, save.ts, Landmarks' discoveries). */
  private journal(): [HTMLElement, HTMLElement] {
    const pr = this.progress, t = this.j.totals ?? {}
    const found = (w: string) => { try { return (JSON.parse(localStorage.getItem(`oth.found.${w}`) ?? '[]') as number[]).length } catch { return 0 } }
    const hrs = (pr?.playSeconds ?? 0) / 3600
    const of = (n: number, total?: number) => (total ? `${n} / ${total}` : `${n}`)
    const rows: [string, string][] = [
      ['Coins', `${this.j.coins} ◆`],
      ['Places found', of(found('valley'), t.valley?.places)],
      ['Distance driven', `${((pr?.travelled ?? 0) / 1000).toFixed(1)} km`],
      ['Time on the road', hrs >= 1 ? `${Math.floor(hrs)} h ${Math.round((hrs % 1) * 60)} min` : `${Math.round(hrs * 60)} min`],
    ]
    return [el('div', 'oh-list', rows.map(([l, v]) => el('div', 'oh-row', [el('span', '', [l]), el('span', 'oh-val', [el('b', '', [v])])]))),
      el('div', 'oh-side', [el('h4', '', ['The Valley']), el('p', '', ['Signposts at the junctions name where the trails go. Camps let you rest, wait out the rain and save.'])])]
  }

  // ---------------------------------------------------------------------------------------------------- co-op
  /** THE CO-OP SCREEN, GTA Online's way (2026-11-28, the user: "no room creation option, no public room or private room
   *  creation … it must work like GTA 5"): your name; FIND A PUBLIC SESSION (the server's matchmaking — anyone may be
   *  put there); an INVITE-ONLY session (its code is the way in); a CLOSED FRIEND session (open to your friends: the
   *  players you've shared a world with by its code); a SOLO session (yours alone); JOIN WITH A CODE; then your friends'
   *  sessions you may drop into, and your own. Each choice drives you straight in. The server's API (net/api.ts); the
   *  account is this tab's (one player a tab). */
  private co = { account: null as Account | null, worlds: [] as WorldRow[], friends: [] as WorldRow[], name: '', code: '', busy: '', msg: '', err: false }

  /** STARTED FROM A FRIEND'S INVITE (the platform's — CrazyGames' Join, an invite link; platform.ts): straight into the
   *  session with `code`, no screens to click through. */
  joinCode(code: string): void {
    if (this.co.busy === 'Starting') return
    void this.openCoop().then(() => { this.co.code = code; this.coopJoin() })
  }
  /** "INSTANT MULTIPLAYER" (the platform's multiplayer page): straight into a session of our own that friends can join. */
  hostNow(): void {
    if (this.co.busy === 'Starting') return
    void this.openCoop().then(() => this.coopHost('invite'))
  }

  private openCoop(): Promise<void> {
    this.co.msg = ''
    this.open('coop')
    return this.coopRun('Connecting', async () => {
      await accountSlot()
      const a = loadAccount()
      this.co.account = a
      // (on CrazyGames, signed in: their name — friends know each other by it; else the one kept here, else a new one)
      this.co.name = platform.username ?? (this.co.name || a?.name || defaultName())
      if (!a) return
      const [mine, friends] = await Promise.all([listWorlds(a), friendsSessions(a).catch(() => [] as WorldRow[])])
      // (public sessions are found, not kept: GTA's — your list holds the ones you host or were invited to)
      this.co.worlds = mine.filter((w) => w.visibility !== 'public')
      this.co.friends = friends
    })
  }

  /** Runs a server step with a busy line; its error shown in the side panel. */
  private async coopRun(busy: string, f: () => Promise<void>): Promise<void> {
    this.co.busy = busy; this.co.msg = ''; this.co.err = false
    this.render()
    try { await f() } catch (e) {
      this.co.err = true
      this.co.msg = e instanceof Error ? e.message : 'Something went wrong'
      if (e instanceof ApiError && e.status === 401) this.co.account = null
    }
    this.co.busy = ''
    if (this.screen === 'coop') this.render()
  }

  private async coopAccount(): Promise<Account> {
    const name = this.co.name.trim()
    if (!name) throw new Error('Type your name first')
    this.co.account = await signIn(name)
    return this.co.account
  }

  /** Into session `w` — the game starts in it. */
  private coopIn(busy: string, get: (a: Account) => Promise<WorldRow>): void {
    if (this.co.busy) return
    void this.coopRun(busy, async () => {
      const a = await this.coopAccount()
      const w = await get(a)
      if (w.visibility !== 'public' && w.online >= w.rules.max_players) throw new Error(w.visibility === 'solo' ? 'Your solo session is open in another tab' : `That session is full (${w.online} / ${w.rules.max_players})`)
      this.co.busy = 'Starting'
      this.render()
      this.h.onCoop?.(w.id, w.visibility)
    })
  }

  /** A new session of kind `k`, hosted by you (solo: your one solo session, made the first time). */
  private coopHost(k: SessionKind): void {
    this.coopIn(k === 'solo' ? 'Opening your solo session' : 'Making your session', async (a) => {
      if (k === 'solo') { const mine = (await listWorlds(a)).find((w) => w.visibility === 'solo' && w.owner === a.id); if (mine) return mine }
      const name = k === 'solo' ? `${a.name}'s valley` : k === 'friends' ? `${a.name}'s friends` : `${a.name}'s session`
      return createWorld(a, name.slice(0, 32), 'valley', undefined, k)
    })
  }

  private coopJoin(): void {
    const code = this.co.code.trim().toUpperCase()
    if (code.length !== 6) { this.co.msg = 'A code is 6 letters and numbers.'; this.co.err = true; this.render(); return }
    this.coopIn('Joining', (a) => joinWorld(a, code))
  }

  /** THE ROWS: 0 name · 1 public · 2 invite-only · 3 friends · 4 solo · 5 code · friends' sessions · yours. */
  private static readonly HOST: [string, SessionKind, string, string][] = [
    ['Find a public session', 'public', 'Join players online', 'You are put in the public session with the most players that still has room — a new one if every one is full. Anyone can be put in with you.'],
    ['Invite-only session', 'invite', 'Host · a code', 'A session of your own. Only players you give its 6-letter code to can join — the code shows in the game (top right) and in the pause menu’s ONLINE.'],
    ['Closed friend session', 'friends', 'Host · friends', 'A session your friends can drop into from their own CO-OP screen (FRIENDS’ SESSIONS) — no code needed. Your friends are the players you have shared a session with by its code.'],
    ['Solo session', 'solo', 'Just you', 'Your own valley on the server: mark your land, gather and build — nobody else can come in.'],
  ]
  private coopRows(): number { return 6 + this.co.friends.length + this.co.worlds.length }

  private coopGo(i: number): void {
    if (this.co.busy) return
    if (i === 0) (this.view.querySelector('.oh-in-name') as HTMLInputElement | null)?.focus()
    else if (i >= 1 && i <= 4) { const [, k] = Menu.HOST[i - 1]; if (k === 'public') this.coopIn('Finding a session', (a) => findPublic(a)); else this.coopHost(k) }
    else if (i === 5) { if (this.co.code.trim().length === 6) this.coopJoin(); else (this.view.querySelector('.oh-in-code') as HTMLInputElement | null)?.focus() }
    else {
      const f = this.co.friends[i - 6]
      if (f) { this.coopIn('Joining', (a) => enterWorld(a, f.id)); return }
      const w = this.co.worlds[i - 6 - this.co.friends.length]
      if (w) this.coopIn('Starting', (a) => enterWorld(a, w.id))
    }
  }

  private coop(): [HTMLElement, HTMLElement] {
    const co = this.co
    this.sel = Math.min(this.sel, this.coopRows() - 1)
    const pick = (i: number, e: HTMLElement) => {
      e.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i && document.activeElement?.tagName !== 'INPUT') { this.sel = i; this.render() } })
      if (e.tagName === 'BUTTON') e.addEventListener('click', () => { this.sel = i; this.coopGo(i) })
      return e
    }
    const input = (cls: string, value: string, ph: string, max: number, set: (v: string) => void) => {
      const i = document.createElement('input')
      i.className = 'oh-in ' + cls
      i.value = value; i.placeholder = ph; i.maxLength = max; i.spellcheck = false; i.autocomplete = 'off'
      i.addEventListener('input', () => set(i.value))
      i.addEventListener('click', (e) => e.stopPropagation())
      return i
    }
    const nameIn = input('oh-in-name', co.name, 'Your name', 20, (v) => (co.name = v))
    const codeIn = input('oh-in-code', co.code, 'ABC123', 6, (v) => (co.code = v.toUpperCase()))
    const joinB = el('button', 'oh-btn', ['Join'])
    joinB.addEventListener('click', (e) => { e.stopPropagation(); this.coopJoin() })
    const row = (i: number, kids: (Node | string)[], button = true) => pick(i, el(button ? 'button' : 'div', 'oh-row' + (this.sel === i ? ' sel' : ''), kids))
    const session = (w: WorldRow, i: number, friend: boolean) => pick(i, el('button', 'oh-row oh-world' + (this.sel === i ? ' sel' : ''), [
      el('span', '', [friend ? w.owner_name || w.name : w.name, el('small', '', [` · ${KIND_NAME[w.visibility] ?? w.visibility}`])]),
      el('span', 'oh-val', [el('em', 'oh-online' + (w.online ? ' on' : ''), [w.online ? `${w.online} / ${w.rules.max_players}` : 'empty']), ...(friend || w.visibility === 'solo' ? [] : [el('b', 'oh-code', [w.code])])]),
    ]))
    const rows: HTMLElement[] = [
      row(0, [el('span', '', ['Your name']), el('span', 'oh-val', [nameIn])], false),
      ...Menu.HOST.map(([label, , note], k) => row(1 + k, [el('span', '', [label]), el('span', 'oh-val', [el('b', '', [note])])])),
      row(5, [el('span', '', ['Join with a code']), el('span', 'oh-val', [codeIn, joinB])], false),
      ...(co.friends.length ? [el('div', 'oh-sub', ["Friends' sessions"]), ...co.friends.map((w, k) => session(w, 6 + k, true))] : []),
      el('div', 'oh-sub', [co.worlds.length ? 'Your sessions' : co.account ? 'No sessions of your own yet' : 'Pick one above to begin']),
      ...co.worlds.map((w, k) => session(w, 6 + co.friends.length + k, false)),
    ]
    // (the side: what the row picked means — a session: its code to share, who's in)
    const i = this.sel
    const w = i >= 6 ? (co.friends[i - 6] ?? co.worlds[i - 6 - co.friends.length]) : null
    const friend = i >= 6 && i < 6 + co.friends.length
    const side = el('div', 'oh-side', [
      ...(w ? [el('h4', '', [w.name]), el('p', 'oh-kind', [`${KIND_NAME[w.visibility] ?? ''}${friend ? ` · hosted by ${w.owner_name}` : ''}`]),
        ...(w.visibility === 'invite' || w.visibility === 'friends' ? [el('div', 'oh-bigcode', [w.code])] : []),
        el('p', '', [`${w.online ? `${w.online} playing now.` : 'Nobody in right now.'} ${w.visibility === 'invite' ? 'Share the code: your friends type it under JOIN WITH A CODE.' : ''} Enter to drive in.`])]
        : i >= 1 && i <= 4 ? [el('h4', '', [Menu.HOST[i - 1][0]]), el('p', '', [Menu.HOST[i - 1][3]])]
        : i === 5 ? [el('h4', '', ['Join with a code']), el('p', '', ["Type the 6-letter code of a friend's session — it shows top right in their game and in their pause menu's ONLINE."])]
        : [el('h4', '', ['Co-op']), el('p', '', ['Drive the valley with other players: everyone in their own car, everyone sees everyone. Get in beside them as a passenger (F by their car), mark your land and build on it.'])]),
      ...(co.busy ? [el('p', 'oh-note', [`${co.busy}…`])] : co.msg ? [el('p', co.err ? 'oh-note oh-err' : 'oh-note', [co.msg])] : []),
    ])
    return [el('div', 'oh-list', rows), side]
  }

  private coopKey(e: KeyboardEvent): void {
    const c = e.code, typing = (e.target as HTMLElement | null)?.tagName === 'INPUT'
    // (in a box: letters go to it — the window's capture listener stops the event, not its typing; Enter acts here, as
    //  the box's own listener never hears it)
    if (typing && (c === 'Enter' || c === 'NumpadEnter')) {
      const box = e.target as HTMLInputElement
      box.blur()
      if (box.classList.contains('oh-in-code')) this.coopJoin()
      else this.render()
      e.preventDefault()
      return
    }
    if (typing && c !== 'ArrowDown' && c !== 'ArrowUp' && c !== 'Escape') return
    if (c === 'Escape' || (c === 'Backspace' && !typing)) {
      if (typing) { (e.target as HTMLElement).blur(); e.preventDefault(); return }
      this.screen = 'main'; this.sel = Math.max(0, this.mainItems().findIndex((it) => it.label === 'Co-op')); this.render(); e.preventDefault(); return
    }
    if (c === 'ArrowDown' || c === 'KeyS') { this.sel = (this.sel + 1) % this.coopRows() }
    else if (c === 'ArrowUp' || c === 'KeyW') { this.sel = (this.sel + this.coopRows() - 1) % this.coopRows() }
    else if (c === 'Enter' || c === 'Space') { this.coopGo(this.sel); e.preventDefault(); return }
    else return
    if (typing) (e.target as HTMLElement).blur()
    e.preventDefault()
    this.render()
  }

  // ---------------------------------------------------------------------------------------------------- online
  /** THE PAUSE MENU'S ONLINE (GTA's): PLAYERS — everyone in the session, what each is doing and how far (your own ping);
   *  SESSION — its kind, its invite code, FIND A NEW PUBLIC SESSION, LEAVE THE SESSION. Kept fresh while it shows. */
  private onlineTimer = 0
  private openOnline(): void {
    this.open('online')
    clearInterval(this.onlineTimer)
    this.onlineTimer = window.setInterval(() => { if (this.screen === 'online' && document.activeElement?.tagName !== 'INPUT') this.render(); else if (this.screen !== 'online') clearInterval(this.onlineTimer) }, 1000)
  }
  private onlineRows(): number {
    const o = this.h.online?.()
    if (!o) return 0
    return this.tab === 0 ? o.players.length : o.canCall ? 6 : 4
  }
  private onlineGo(i: number): void {
    const o = this.h.online?.()
    if (!o) return
    if (this.tab === 0) { const p = o.players[i]; if (p && !p.you) this.h.onSession?.('gps', p.sid) ; return }
    if (i === 1) { if (o.kind !== 'solo') this.onlineAsk('invite') }
    else if (i === 2) this.h.onSession?.('public')
    else if (i === 3) this.h.onSession?.('leave')
    else if (i === 4 && o.canCall) this.onlineAsk('event')
    else if (i === 5 && o.canCall) this.onlineAsk('drop')
  }
  /** Something asked of the session (a vote, a report, the invite copied): its answer shown as the note. */
  private onlineAsk(what: 'kick' | 'report' | 'invite' | 'event' | 'drop' | 'mute', sid?: number, why?: 'name' | 'abuse' | 'cheating' | 'griefing'): void {
    const r = this.h.onSession?.(what, sid, why)
    if (!r) return
    void r.then((note) => { this.onlineNote = note; if (this.screen === 'online') this.render() })
  }
  /** What can be done about the player chosen (PLAYERS): [key, label, do]. */
  /** (each: its key, its label, what it does, and on a phone its SHORT label — '' not shown there: a tap on the row
   *  routes to them already. Seven to a phone's panel ran off its foot — 2026-12-03, cooptouch.mjs) */
  private playerActs(o: OnlineInfo, p: OnlineInfo['players'][number]): [string, string, () => void, string][] {
    return [
      ['Enter', 'Route to them', () => this.h.onSession?.('gps', p.sid), ''],
      ...(o.kick === 'none' ? [] : [['K', o.kick === 'host' ? 'Kick from the session' : 'Vote to kick', () => this.onlineAsk('kick', p.sid), o.kick === 'host' ? 'Kick' : 'Vote kick'] as [string, string, () => void, string]]),
      ['M', p.muted ? 'Unmute their chat' : 'Mute their chat', () => this.onlineAsk('mute', p.sid), p.muted ? 'Unmute' : 'Mute'],
      ['1', 'Report: their name', () => this.onlineAsk('report', p.sid, 'name'), 'Report name'],
      ['2', 'Report: cheating', () => this.onlineAsk('report', p.sid, 'cheating'), 'Report cheat'],
      ['3', 'Report: ruining the game', () => this.onlineAsk('report', p.sid, 'griefing'), 'Report griefing'],
      ['4', 'Report: what they said', () => this.onlineAsk('report', p.sid, 'abuse'), 'Report chat'],
    ]
  }
  private onlineNote = ''
  private online(): [HTMLElement, HTMLElement] {
    const o = this.h.online?.()
    if (!o) return [el('div', 'oh-list', [el('div', 'oh-sub', ['Not in a session'])]), el('div', 'oh-side', [])]
    this.sel = Math.min(this.sel, Math.max(0, this.onlineRows() - 1))
    const pick = (i: number, e: HTMLElement) => {
      e.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.render() } })
      e.addEventListener('click', () => { this.sel = i; this.onlineGo(i) })
      return e
    }
    if (this.tab === 0) {
      const rows = o.players.map((p, i) => {
        const dot = el('i', 'oh-dot', [])
        dot.style.background = p.colour
        return pick(i, el('button', 'oh-row oh-player' + (this.sel === i ? ' sel' : ''), [
          el('span', '', [dot, p.name, ...(p.title ? [el('small', 'oh-title', [` ${p.title}`])] : []), ...(p.host ? [el('small', '', [' · host'])] : []), ...(p.you ? [el('small', '', [' · you'])] : []), ...(p.muted ? [el('small', '', [' · muted'])] : [])]),
          el('span', 'oh-val', [el('em', '', [p.doing]), el('b', '', [p.you ? `${o.ping} ms` : p.dist < 1000 ? `${Math.round(p.dist)} m` : `${(p.dist / 1000).toFixed(1)} km`])]),
        ]))
      })
      const p = o.players[this.sel]
      const side = el('div', 'oh-side', [
        el('h4', '', [`${o.players.length} / ${o.max} players`]),
        // (a public session's name IS its kind: said once)
        el('p', '', [o.name === (KIND_NAME[o.kind] ?? '') ? o.name : `${o.name} · ${KIND_NAME[o.kind] ?? o.kind}`]),
        ...((h) => (h ? [el('p', 'oh-note', [h.you ? 'You host this session: you set the time and the weather.' : `${h.name} hosts this session: only they set the time and the weather.`])] : []))(o.players.find((q) => q.host)),
        ...(p && !p.you ? [el('p', '', [`${p.name}: ${p.doing.toLowerCase()}, ${Math.round(p.dist)} m from you.`]),
          el('div', 'oh-acts', this.playerActs(o, p).map(([k, label, go, short]) => { const b = el('button', 'oh-act' + (short ? '' : ' oh-act-desk'), [el('kbd', '', [k]), el('span', 'oh-long', [label]), el('span', 'oh-short', [short])]); b.addEventListener('click', (ev) => { ev.stopPropagation(); go() }); return b })),
          ...(o.kick === 'vote' ? [el('p', 'oh-note', ['A vote: over half of the others must agree.'])] : [])] : []),
        ...(this.onlineNote ? [el('p', 'oh-note', [this.onlineNote])] : []),
      ])
      return [el('div', 'oh-list', rows), side]
    }
    const rows = [
      el('div', 'oh-row' + (this.sel === 0 ? ' sel' : ''), [el('span', '', ['Session']), el('span', 'oh-val', [el('b', '', [`${KIND_NAME[o.kind] ?? o.kind} · ${o.players.length} / ${o.max}`])])]),
      pick(1, el('button', 'oh-row' + (this.sel === 1 ? ' sel' : ''), [el('span', '', ['Invite code']), el('span', 'oh-val', [el('b', 'oh-code', [o.kind === 'solo' ? '—' : o.code])])])),
      pick(2, el('button', 'oh-row' + (this.sel === 2 ? ' sel' : ''), [el('span', '', ['Find a new public session']), el('span', 'oh-val', [el('b', '', ['Public'])])])),
      pick(3, el('button', 'oh-row' + (this.sel === 3 ? ' sel' : ''), [el('span', '', ['Leave the session']), el('span', 'oh-val', [el('b', '', ['To the title'])])])),
      ...(o.canCall ? [pick(4, el('button', 'oh-row' + (this.sel === 4 ? ' sel' : ''), [el('span', '', ['Start an event']), el('span', 'oh-val', [el('b', '', ['For everyone'])])])),
        pick(5, el('button', 'oh-row' + (this.sel === 5 ? ' sel' : ''), [el('span', '', ['Offer a drop race']), el('span', 'oh-val', [el('b', '', ['Who accepts'])])]))] : []),
    ]
    rows[0].addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== 0) { this.sel = 0; this.render() } })
    const help = ['What kind of session this is, and how many are in of how many it holds.', o.kind === 'solo' ? 'A solo session has no code: nobody else can come in.' : `Friends join with this code under CO-OP › JOIN WITH A CODE. Enter copies the way in.`, 'Leave this session for the public one with the most players (a new one if they are all full).', 'Leave the session — back to the title screen. Your land and what you built stay.', 'Call an event for everyone here: a race to a tower, a hill climb, king of the hill or hide & seek. A ring appears on the map — whoever drives into it within a minute is in.', 'Offer everyone a race to one of the valley\'s places, a box to drive through every 125 m of road. Who accepts (Y) is brought to the start; the first there wins 300 ◆.'][this.sel] ?? ''
    const side = el('div', 'oh-side', [el('h4', '', [o.name]), ...(o.kind !== 'solo' ? [el('div', 'oh-bigcode', [o.code])] : []), el('p', '', [help]), ...(this.onlineNote ? [el('p', 'oh-note', [this.onlineNote])] : []), ...(o.offline ? [el('p', 'oh-note oh-err', [o.offline])] : [])])
    return [el('div', 'oh-list', rows), side]
  }
  private onlineKey(e: KeyboardEvent): void {
    const c = e.code, n = Math.max(1, this.onlineRows())
    if (c === 'Escape' || c === 'Backspace') { clearInterval(this.onlineTimer); this.screen = 'main'; this.sel = Math.max(0, this.mainItems().findIndex((it) => it.label === 'Online')); this.render(); e.preventDefault(); return }
    if (c === 'KeyQ' || c === 'KeyE') { this.tab = (this.tab + 1) % 2; this.sel = 0; this.onlineNote = ''; this.render(); return }
    // (PLAYERS: K — kick / vote; M — mute; 1 2 3 4 — report)
    if (this.tab === 0 && ['KeyK', 'KeyM', 'Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(c) && !e.repeat) {
      const o = this.h.online?.(), p = o?.players[this.sel]
      if (o && p && !p.you) { const act = this.playerActs(o, p).find(([k]) => k === (c.startsWith('Key') ? c.slice(3) : c.slice(5))); act?.[2]() }
      e.preventDefault()
      return
    }
    if (c === 'ArrowDown' || c === 'KeyS') this.sel = (this.sel + 1) % n
    else if (c === 'ArrowUp' || c === 'KeyW') this.sel = (this.sel + n - 1) % n
    else if (c === 'Enter' || c === 'Space') { this.onlineGo(this.sel); e.preventDefault(); return }
    else return
    e.preventDefault()
    this.render()
  }

  private hints(...h: [string, string][]): HTMLElement {
    return el('footer', 'oh-hints', h.map(([k, t]) => {
      const b = el('button', '', [el('kbd', '', [k]), t])
      b.addEventListener('click', () => this.key(new KeyboardEvent('keydown', { code: k === 'Esc' ? 'Escape' : k === 'Enter' ? 'Enter' : '' })))
      return b
    }))
  }

  // ---------------------------------------------------------------------------------------------------- the keys
  private key(e: KeyboardEvent): void {
    const c = e.code
    if (this.view.querySelector('.oh-loading')) return
    e.stopPropagation() // (the game doesn't see keys while a menu is open)
    if (this.screen === 'coop') { this.coopKey(e); return }
    if (this.screen === 'online') { this.onlineKey(e); return }
    if (this.screen === 'main' && this.warn !== null) {
      if (c === 'ArrowDown' || c === 'KeyS' || c === 'ArrowUp' || c === 'KeyW') this.warn = 1 - this.warn
      else if (c === 'Enter' || c === 'Space') { if (this.warn === 1) this.h.onNewGame?.(); else this.warn = null }
      else if (c === 'Escape' || c === 'Backspace') this.warn = null
      else return
      e.preventDefault()
      this.render()
      return
    }
    if (this.screen === 'main') {
      const items = this.mainItems()
      if (c === 'ArrowDown' || c === 'KeyS') this.sel = nextEnabled(items, this.sel, 1)
      else if (c === 'ArrowUp' || c === 'KeyW') this.sel = nextEnabled(items, this.sel, -1)
      else if (c === 'Enter' || c === 'Space') { items[this.sel]?.go(); e.preventDefault(); return }
      else if (c === 'Escape' && this.mode !== 'title') { this.h.onResume?.(); return }
      else return
      e.preventDefault()
      this.render()
      return
    }
    const t = TABS[this.screen as Exclude<Screen, 'main'>]
    const tabName = t[this.tab]
    if (c === 'Escape' || c === 'Backspace') { const back = this.screen === 'garage' ? 'Garage' : this.screen === 'journal' ? 'Journal' : 'Settings'; this.screen = 'main'; this.sel = Math.max(0, this.mainItems().findIndex((it) => it.label === back)); this.render(); e.preventDefault(); return }
    if (c === 'KeyQ' || c === 'KeyE') { this.tab = (this.tab + (c === 'KeyE' ? 1 : t.length - 1)) % t.length; this.sel = 0; this.render(); return }
    const grid = tabName === 'Vehicle' ? RIDES.length : tabName === 'Paint' ? SWATCHES.length : 0
    if (grid) {
      const cols = tabName === 'Vehicle' ? 2 : Math.max(1, Math.round((this.view.querySelector('.oh-swatches')?.clientWidth ?? 400) / 56))
      if (c === 'ArrowRight' || c === 'KeyD') this.sel = Math.min(grid - 1, this.sel + 1)
      else if (c === 'ArrowLeft' || c === 'KeyA') this.sel = Math.max(0, this.sel - 1)
      else if (c === 'ArrowDown' || c === 'KeyS') this.sel = Math.min(grid - 1, this.sel + cols)
      else if (c === 'ArrowUp' || c === 'KeyW') this.sel = Math.max(0, this.sel - cols)
      else if (c === 'Enter' || c === 'Space') { if (tabName === 'Vehicle') this.pickCar(this.sel); else this.pickPaint(this.sel); e.preventDefault(); return }
      else return
      e.preventDefault()
      this.render()
      return
    }
    if (tabName === 'Ranger') {
      const n = EVENTS.rewards.titles.length + 1
      if (c === 'ArrowDown' || c === 'KeyS') this.sel = (this.sel + 1) % n
      else if (c === 'ArrowUp' || c === 'KeyW') this.sel = (this.sel + n - 1) % n
      else if (c === 'Enter' || c === 'Space') { this.pickTitle(this.sel); e.preventDefault(); return }
      else return
      e.preventDefault()
      this.render()
      return
    }
    const rows = tabName === 'Driving' ? DRIVING : tabName === 'Graphics' ? GRAPHICS : tabName === 'Audio' ? AUDIO : tabName === 'Co-op' ? COOP : tabName === 'Play' ? PLAY : []
    if (!rows.length) return
    if (c === 'ArrowDown' || c === 'KeyS') this.sel = (this.sel + 1) % rows.length
    else if (c === 'ArrowUp' || c === 'KeyW') this.sel = (this.sel + rows.length - 1) % rows.length
    else if (c === 'ArrowRight' || c === 'KeyD' || c === 'Enter') { this.change(rows[this.sel], 1); e.preventDefault(); return }
    else if (c === 'ArrowLeft' || c === 'KeyA') { this.change(rows[this.sel], -1); e.preventDefault(); return }
    else return
    e.preventDefault()
    this.render()
  }
}

/** Every setting back to its default (not used by the UI yet: kept for a RESET row). */
export function resetSettings(): void { saveSettings({ ...DEFAULTS }) }

function el(tag: string, cls: string, kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.append(...kids)
  return e
}

function nextEnabled(items: { disabled?: boolean }[], i: number, d: number): number {
  for (let k = 1; k <= items.length; k++) {
    const j = (i + d * k + items.length * 4) % items.length
    if (!items[j].disabled) return j
  }
  return i
}

function ago(t: number): string {
  const m = Math.max(0, (Date.now() - t) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`
}

/** A MOUSE hovering (it moves the selection). Not a finger: a touch 'enters' the row it lands on, and the redraw that
 *  followed threw away the very button being tapped — its click never came (the phone's taps that did nothing). */
const hover = (e: Event): boolean => (e as PointerEvent).pointerType === 'mouse'

function carLine(v: VehicleDef): string {
  const s = v.spec
  return `${s.drive.layout.replace('-permanent', '').replace('AWD', '4×4')} · ${Math.round(s.power.peakPower * 1.341)} hp · ${s.transmission.kind === 'auto' ? 'automatic' : 'manual'}`
}

/** The car's numbers as bars, each against the stronger of the two cars. */
function stats(v: VehicleDef): HTMLElement {
  const max = (f: (d: VehicleDef) => number) => Math.max(...VEHICLES.map(f))
  const rows: [string, number, number, string][] = [
    ['Power', v.spec.power.peakPower, max((d) => d.spec.power.peakPower), `${Math.round(v.spec.power.peakPower * 1.341)} hp`],
    ['Torque', v.spec.power.peakTorque, max((d) => d.spec.power.peakTorque), `${v.spec.power.peakTorque} N·m`],
    ['Weight', v.spec.mass.kerb, max((d) => d.spec.mass.kerb), `${v.spec.mass.kerb} kg`],
    ['Top speed', v.spec.published?.topSpeed ?? 0, max((d) => d.spec.published?.topSpeed ?? 0), `${v.spec.published?.topSpeed ?? '–'} km/h`],
  ]
  return el('div', 'oh-stats', rows.map(([l, x, m, txt]) => {
    const bar = document.createElement('i')
    bar.style.setProperty('--w', `${Math.round((x / Math.max(m, 1e-6)) * 100)}%`)
    return el('div', 'oh-stat', [el('span', '', [l]), bar, el('span', '', [txt])])
  }))
}
