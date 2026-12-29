import { store } from '../store'
import { DEV_TOOLS, GFX_API } from '../devtools'
import { GAME_NAME, platform } from '../platform'
import { MOTO_ON } from '../oth/features'
import { WEAPONS_ON } from '../oth/features'
import { loadJournal, NEW_COINS, NEW_KITS, saveJournal, type Journal } from '../journal'
import { loadProgress, type Progress } from '../save'
import { DEFAULTS, loadSettings, saveSettings, type CarId, type RideId, type Settings } from '../settings'
import { type Account, accountSlot, COOP_ON, ApiError, createWorld, defaultName, enterWorld, findPublic, friendsSessions, joinWorld, listWorlds, loadAccount, type SessionKind, signIn, type WorldRow } from '../net/api'
import { DRIVING, Garage, type GarageHost } from './Garage'
import './menu.css'
import { makeLoader, type Loader } from './loader'
import { putTitleArt } from './titleArt'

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
  /** Privacy & credits (HowTo.about) */
  onAbout?: () => void
  /** THE TUTORIAL played again (the pause menu's — Tour.ts) */
  onTutorial?: () => void
  /** (the pause menu) the 7-day bonus — Daily.ts; its note: a gift to take or not. Left out once it's over. */
  daily?: () => { note: string; go: () => void } | null
  /** the tutorial running now: the entry SKIPS it instead */
  tutorialOn?: () => boolean
  /** Pause: back to the game. */
  onResume?: () => void
  /** Pause: save and restart with the new settings, at the same spot. */
  onRestart?: () => void
  /** Pause: save and go back to the title screen. */
  onQuit?: () => void
  /** Pause: the GARAGE's pick taken at once (the car, or a two-wheeler) — the game swaps you onto it. */
  onVehicle?: (ride: RideId, car: CarId) => void
  /** THE GARAGE (Garage.ts — docs/GARAGE.md) from the pause menu: the game's side of it — its purse, the car driven,
   *  its damage and kits, the GPS to a garage, upgrades taken at once. Left out (the title), the saved journal. */
  garage?: () => Partial<GarageHost>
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

export interface MenuItem { label: string; note?: string; disabled?: boolean; /** marked: an amber edge and note */ hot?: boolean; go: () => void }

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
  /** (the host could call one, but one is on now — the rows shown greyed: "An event is running" — 2026-12-12) */
  eventOn?: boolean
}
// (plain words — 2026-12-11, the user: "make these menus simple and easy so anyone will understand")
const KIND_NAME: Record<string, string> = { public: 'Open game', friends: 'Friends game', invite: 'Private game', solo: 'Solo game' }

type Screen = 'main' | 'settings' | 'journal' | 'coop' | 'online'
interface Opt<T> { v: T; label: string }
interface Choice<K extends keyof Settings = keyof Settings> { key: K; label: string; help: string; options: Opt<Settings[K]>[] }

const GRAPHICS: Choice[] = [
  { key: 'quality', label: 'Quality', help: 'How much the world draws: grass, trees, draw distance. Auto: Ultra on a PC and a high-end phone, Medium or Low on a mid-range or entry phone (by its graphics chip), lighter on integrated graphics. A level picked here is kept as picked on every device. Changing it restarts the game.', options: [{ v: 'auto', label: 'Auto' }, { v: 'low', label: 'Low' }, { v: 'medium', label: 'Medium' }, { v: 'high', label: 'High' }, { v: 'ultra', label: 'Ultra' }] },
  { key: 'antialias', label: 'Anti-aliasing', help: 'Smooth edges (MSAA). Auto: 4× on a PC, 2× on a laptop\'s or Chromebook\'s integrated graphics, off on a phone. 2× is lighter than 4×; Off is fastest, with sharper stair-steps. (WebGPU has only 4×: 2× there draws 4×.) Changing it restarts the game.', options: [{ v: 'auto', label: 'Auto' }, { v: 'off', label: 'Off' }, { v: '2', label: '2×' }, { v: '4', label: '4×' }] },
  { key: 'resolution', label: 'Resolution', help: 'The share of the screen\'s pixels the world is drawn at — lowered by the game only where it runs slowly, never once you have chosen (LOOK, or the / key). Fewer pixels: faster, softer.', options: [{ v: '100', label: '100%' }, { v: '90', label: '90%' }, { v: '75', label: '75%' }, { v: '67', label: '67%' }, { v: '50', label: '50%' }] },
  { key: 'autoGrass', label: 'Grass thinning', help: 'Auto: when the game runs under ~52 fps the grass gets thinner by itself — fewer tufts, each a little wider, so the ground stays covered — and thick again when it is fast. Nothing else is ever changed by itself. Off: the grass as the Quality draws it, always.', options: [{ v: true, label: 'Auto' }, { v: false, label: 'Off' }] },
  { key: 'fpsCap', label: 'Frame-rate limit', help: 'The most frames a second the game draws. Off: as many as the screen shows. A limit keeps a laptop cooler and quieter and a phone from heating up.', options: [{ v: 'off', label: 'Off' }, { v: '30', label: '30' }, { v: '60', label: '60' }, { v: '120', label: '120' }] },
  ...(GFX_API === 'webgl2' ? [] : [{ key: 'api', label: 'Renderer', help: 'Auto: WebGPU on a desktop, WebGL 2 on phones and integrated graphics. Pick one if the other draws wrongly or slowly on this computer. Changing it restarts the game.', options: [{ v: 'auto', label: 'Auto' }, { v: 'webgpu', label: 'WebGPU' }, { v: 'webgl2', label: 'WebGL 2' }] }] as Choice[]),
  { key: 'rain', label: 'Rain on the car', help: 'Water drops on the car\'s glass and paint in the rain — running down the windows, cleared by the wipers (P). Auto: on a PC and on a high-end phone, at Ultra. On: on this device whatever it is (a slower phone loses some frames while it rains). Off: never. Mud washes off in the rain on every device either way.', options: [{ v: 'auto', label: 'Auto' }, { v: 'on', label: 'On' }, { v: 'off', label: 'Off' }] },
  { key: 'godRays', label: 'God rays', help: 'Beams of light toward a low sun. Real: only where sunlight breaks through the trees or past a ridge, from the shade the game already has. Soft: even beams among the trees. Off: none — the glow round the sun stays. Each costs about the same, a fraction of a millisecond.', options: [{ v: 'real', label: 'Real' }, { v: 'soft', label: 'Soft' }, { v: 'off', label: 'Off' }] },
  { key: 'fpsOverlay', label: 'FPS overlay', help: 'Frame rate, frame time and draw counts in the corner (also F3 in game).', options: [{ v: false, label: 'Off' }, { v: true, label: 'On' }] },
] as Choice[]

const AUDIO: Choice[] = [
  { key: 'sound', label: 'Sound', help: 'The engine, the tyres, the valley and the music (also M in game).', options: [{ v: true, label: 'On' }, { v: false, label: 'Off' }] },
  { key: 'announcer', label: 'Announcer', help: 'The voice that calls a co-op event: three, two, one, GO — hurry up near the end, and how it went. Everyone in the session hears it at the same moment.', options: [{ v: 'male', label: 'Male' }, { v: 'female', label: 'Female' }, { v: 'off', label: 'Off' }] },
] as Choice[]

const PLAY: Choice[] = [
  // (the garage's DRIVING tab here too: in a game the garage is only a garage's yellow circle now — docs/PLAN_hank.md)
  ...(DRIVING as Choice[]),
  { key: 'flightAids', label: 'Flight aids', help: 'The plane (the Kestrel, on Stillwater Field). Full: the stick asks for a turn and lets go to hold it, stall protection, no ground loops or nose-overs, the landing guide and PULL UP. Standard: the controls as you move them, the rudder kept coordinated, the engine’s pull halved. Off: the real thing — torque, P-factor, spins, nose-overs, carburettor ice.', options: [{ v: 'full', label: 'Full' }, { v: 'standard', label: 'Standard' }, { v: 'off', label: 'Off' }] },
  { key: 'damage', label: 'Car damage', help: 'Crashes count: the body crumples where it is hit, windows crack and fall out, lamps break, a bent axle pulls the car to one side, tyres burst, a wheel can be torn off, and the engine wears out — steam, smoke, misfires, then it dies; a burning car blows up. Mend it by resting at a camp, or with REPAIR on the wheel (for ◆). Off: cars take nothing. Changing it restarts the game.', options: [{ v: true, label: 'On' }, { v: false, label: 'Off' }] },
  { key: 'companion', label: 'Companion', help: WEAPONS_ON ? 'Solo play only. Companion: a man who walks beside you, sits in your passenger seat when you get in near him, or follows in his own car (H calls him). Enemy: he comes after you — punches and kicks on foot (you hit back: J punch, U kick), and rams your car with his. Off: you are alone.' : 'Solo play only. Companion: a man who walks beside you, sits in your passenger seat when you get in near him, or follows in his own car (H calls him). Off: you are alone.', options: [{ v: 'off', label: 'Off' }, { v: 'friend', label: 'Companion' }, ...(WEAPONS_ON ? [{ v: 'enemy', label: 'Enemy' }] : [])] },
] as Choice[]

const COOP: Choice[] = [
  { key: 'events', label: 'Events', help: 'In a public session an event is called every few minutes — a race to a tower, a hill climb, king of the hill, hide & seek: a ring on the ground and a marker on the map; drive into the ring and you are in. Off: you are shown none of it and never entered. (In a session of your own the host starts one: pause › ONLINE › SESSION.)', options: [{ v: true, label: 'On' }, { v: false, label: 'Off' }] },
  { key: 'bot', label: 'Helper bot', help: 'In a co-op world in the valley, a bot named after you joins as another player: he walks the valley, chops trees and mines stone, claims land, builds a cottage, a cabin, a garden or a camp, then takes it down and moves on. You see him on the map and in the chat. Off: he takes his things down and leaves.', options: [{ v: false, label: 'Off' }, { v: true, label: 'On' }] },
] as Choice[]

const KEYS: [string, string][] = [
  ['Esc / `', 'Pause'], ['W A S D', 'Drive and steer · on foot: move'], ['F', 'Get out / get in'], ['H', 'Companion: call him to you / into your car'], ['J / U', 'On foot — fists: punch / kick (pressed again as each lands: the next out of it) · a gun: fire (left mouse) / AIM while held (right mouse; the sniper: the scope, the wheel steps it)'], ['R', 'A gun: reload'], ['V', 'First person (a gun there is held as in CS:GO) / third person (as in GTA: carried till aimed)'], ['Q', 'The wheel — its second button: the weapons you have found'], ['Space', 'Handbrake · on foot: jump'], ['Shift', 'Boost · on foot: sprint'], ['X / Z', 'Gear up / down (manual)'], ['4', 'Low range in / out (4L — near a stop; the cars that have one)'], ['E', 'Winch, from the seat: E — the pointer is a small circle; click a tree, a stump or another player\'s car (its back when you\'re behind it) to hook on; E again winches in (E: stop); hold E unhooks. Hooked to a car: they drive, you\'re towed — to a garage, up a hill'], ['E / click', 'By a crate (within 4 m, its button over it): open it — ◆ 20–60; on a phone tap the button'], ['R', 'Reset the car'],
  ['C / Enter', 'Chat (co-op, with others in)'], ...(DEV_TOOLS ? [['Shift + C', 'Camp: pitch / rest'], ['Shift + B', 'Build (co-op): mark your land'], ['O', 'Autopilot'], ['Shift + V', 'Free camera'], ['G', 'Time of day'], ['Shift + G', 'Weather']] as [string, string][] : []), ['1 / 2', 'Overlander 4×4 / Sierra K'], ['L', 'Lights'], ['N', 'Minimap'], ['M', 'Map'], ['B', 'Your cars and items'], ['+ −', 'Zoom'], ['Shift + M', 'Sound'], ['F3', 'Stats'], ['Q', 'Action wheel'], ['Esc', 'Pause'],
]

const TABS: Record<Exclude<Screen, 'main'>, string[]> = { settings: ['Graphics', 'Audio', 'Play', 'Multiplayer', 'Controls'], journal: ['Journal'], coop: ['Play together'], online: ['Players', 'Session'] }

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
      putTitleArt(art)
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
    // (its garage and the 3D stage under it shut too — the game's frame draws the world again)
    this.garageWait?.()
    this.closeGarage(false)
    clearInterval(this.onlineTimer)
    window.removeEventListener('keydown', this.onKey, true)
    window.removeEventListener('resize', this.fitTitle)
    document.body.classList.remove('oh-panel-open')
    this.root.remove()
  }

  /** The title screen while the game loads: the list gives way to a bar (main.ts feeds it) — what it's doing, how far
   *  (2026-12-04 — the user: "just showing Loading…, no other text"); `back`: Esc goes back to the list. */
  loading(text: string, f: number, back = false): void {
    // (THE LOADER — ui/loader.ts, 2026-12-20: the car driving, the bar; kept while it shows, so its motion runs on)
    const ld = (this.ld ??= makeLoader())
    ld.set(text, f)
    if (!this.view.contains(ld.el) || this.view.querySelector('.oh-hints') !== null !== back) this.view.replaceChildren(ld.el, ...(back ? [this.hints(['Esc', 'Back'])] : []))
  }
  private ld: Loader | null = null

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
    else if (this.screen === 'main') this.view.replaceChildren(...(this.mode === 'title' ? [this.brand(), ...this.legal()] : this.mode === 'camp' ? [this.brand(this.h.heading ?? 'Camp', 'Camp')] : []), this.mainList(), this.hints(['Enter', 'Select'], ...(this.mode !== 'title' ? [['Esc', this.mode === 'camp' ? 'Leave' : 'Resume'] as [string, string]] : [])))
    else if (this.screen === 'coop') { const h = this.hints(['← →', 'Choose'], ['Enter', 'Select'], ['Esc', 'Back']); h.classList.add('oh-hints-mp'); this.view.replaceChildren(this.panel(), h) }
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
        // (no GARAGE here — 2026-12-12, the user: "we can easily press ESC, go to the garage and buy a repair kit … when
        //  the game starts remove the garage option": in a game the garage is a garage's yellow circle, or Hank comes
        //  to you — docs/PLAN_hank.md)
        { label: 'Settings', go: () => this.open('settings') },
        { label: 'Journal', note: `${this.j.coins} ◆`, go: () => this.open('journal') },
        ...((d) => (d ? [{ label: 'Daily bonus', note: d.note, go: d.go }] : []))(this.h.daily?.()),
        ...(this.h.onHowTo ? [{ label: 'How to play', go: () => this.h.onHowTo?.() }] : []),
        ...(this.h.onTutorial ? [this.h.tutorialOn?.() ? { label: 'Skip tutorial', go: () => this.h.onTutorial?.() } : { label: 'Tutorial', note: 'play it again', go: () => this.h.onTutorial?.() }] : []),
        { label: 'Apply & restart', note: 'here', go: () => this.h.onRestart?.() },
        { label: 'Quit to title', go: () => this.h.onQuit?.() },
      ]
    }
    const p = this.progress
    return [
      // (CONTINUE with no journey kept — a player who has only played CO-OP so far, their money, cars and regions earned
      //  there: into a solo game from the start with all of it; without it the title offered NEW GAME alone — which erases)
      ...(p ? [{ label: 'Continue', note: `${(p.travelled / 1000).toFixed(1)} km · ${ago(p.savedAt)}`, go: () => this.h.onPlay?.(true) }]
        : this.hasProgress() ? [{ label: 'Continue', note: `solo · ${this.j.coins.toLocaleString()} ◆ kept`, go: () => this.h.onPlay?.(true) }] : []),
      { label: this.hasProgress() ? 'New game' : 'Play', note: 'The Valley', go: () => { if (this.hasProgress() && this.h.onNewGame) { this.warn = 0; this.render() } else this.h.onPlay?.(false) } },
      // (right under PLAY and marked — 2026-12-25, the launch day's monitor and the user: "every one playing solo, may be
      //  they are not seeing multiplayer": it was the fifth line of six, as grey as the JOURNAL)
      ...(COOP_ON ? [{ label: 'Multiplayer', note: 'with friends or anyone', hot: true, go: () => void this.openCoop() }] : []),
      { label: 'Garage', go: () => this.openGarage() },
      { label: 'Settings', go: () => this.open('settings') },
      { label: 'Journal', note: `${this.j.coins} ◆`, go: () => this.open('journal') },
      ...(this.h.onHowTo ? [{ label: 'How to play', go: () => this.h.onHowTo?.() }] : []),
    ]
  }

  /** Anything a new game would erase: a journey, money, a car bought, a region unlocked, a place found. */
  private hasProgress(): boolean {
    // (a new player's own ◆ 100 and 2 kits — journal.ts NEW_COINS / NEW_KITS — are nothing to lose: more than that is)
    return !!this.progress || this.j.coins !== NEW_COINS || !!this.j.cars?.length || (this.j.kits ?? 0) !== NEW_KITS || this.counted('oth.regions.') > 0 || this.counted('oth.found.') > 0
  }
  /** How many ids are kept under every key starting `prefix` (all the worlds'). */
  private counted(prefix: string): number {
    let n = 0
    try {
      for (const k of store.keys()) if (k.startsWith(prefix)) n += (JSON.parse(store.getItem(k) ?? '[]') as unknown[]).length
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
      const b = el('button', 'oh-item' + (it.hot ? ' oh-hot' : '') + (i === this.sel ? ' sel' : ''), [it.label, ...(it.note ? [el('small', '', [it.note])] : [])])
      if (it.disabled) b.setAttribute('disabled', '')
      b.addEventListener('pointerenter', (ev) => { if (hover(ev) && !it.disabled && this.sel !== i) { this.sel = i; this.render() } })
      b.addEventListener('click', () => { if (!it.disabled) it.go() })
      return b
    }))
  }

  /** THE GARAGE (Garage.ts): its own screen over this one; Esc back here, on GARAGE. */
  private garageOpen: Garage | null = null
  /** (the menus' 3D garage — oth/main.ts openMenuStage: the room, the car on its turntable; null till the game is up) */
  private stage: { close(): void } | null = null
  private readonly onStage = () => {
    // (the game came up behind the title while its garage showed the picture: the room taken now, on the same tab)
    if (!this.garageOpen || this.stage) return
    this.closeGarage(false)
    this.openGarage()
  }
  private closeGarage(back: boolean): void {
    this.garageOpen?.close()
    this.garageOpen = null
    this.stage?.close()
    this.stage = null
    window.removeEventListener('overhill:stage', this.onStage)
    if (!back) return
    this.s = loadSettings()
    this.j = this.h.journal?.() ?? loadJournal()
    this.root.style.display = ''
    this.screen = 'main'
    this.sel = Math.max(0, this.mainItems().findIndex((it) => it.label === 'Garage'))
    this.render()
  }
  /** GARAGE pressed on the title before the game behind it has its garage ready (oth/main.ts warmMenuStage — a few
   *  seconds into the load): a bar till it is, then the room — never the picture first, swapped for the room after
   *  (2026-12-04 — the user: "it showed the older one first, then lags a bit, then loads the original one"). Its
   *  stop (Esc: back to the list). */
  private garageWait: (() => void) | null = null
  private waitForGarage(): void {
    if (this.garageWait) return
    const status = document.getElementById('status')
    const show = () => {
      const t = status?.textContent ?? '', m = /(\d+)%/.exec(t), step = /·\s*(.+?)…/.exec(t)?.[1]
      // (the garage is ready at 84 % of the whole load: its own bar to there)
      this.loading(`Getting the garage ready · ${step ?? 'starting the game'}`, m ? Number(m[1]) / 84 : 0.03, true)
    }
    const watch = new MutationObserver(show)
    if (status) watch.observe(status, { childList: true, characterData: true, subtree: true })
    const done = () => { this.garageWait?.(); this.openGarage() }
    window.addEventListener('overhill:garage-ready', done, { once: true })
    this.garageWait = () => { watch.disconnect(); window.removeEventListener('overhill:garage-ready', done); this.garageWait = null }
    show()
  }
  private openGarage(): void {
    if (this.garageOpen) return
    // (behind the title, the game's garage not ready yet: wait for it on a bar)
    if (this.mode === 'title' && document.body.classList.contains('oth-behind') && !(window as unknown as { __othGarageReady?: boolean }).__othGarageReady) { this.waitForGarage(); return }
    const game = this.h.garage?.() ?? {}
    const j = this.h.journal?.() ?? loadJournal()
    const opener = (window as unknown as { __othGarageStage?: (first: string) => (Partial<GarageHost> & { close(): void }) | null }).__othGarageStage
    const stage = opener?.(loadSettings().car) ?? null
    this.stage = stage
    if (!stage) window.addEventListener('overhill:stage', this.onStage)
    const host: GarageHost = {
      where: this.mode === 'title' ? 'title' : 'pause',
      journal: () => this.h.journal?.() ?? j,
      spend: (price) => { const jj = host.journal(); if (jj.coins < price) return false; jj.coins -= price; return true },
      keep: () => saveJournal(host.journal()),
      current: () => loadSettings().car,
      onPick: (ride, car) => this.h.onVehicle?.(ride, car),
      onSettings: (st, key) => { this.s = st; this.h.onSettings?.(st, key) },
      onWear: this.h.onWear,
      onLook: this.h.onLook,
      ...game,
      ...(stage ? { preview: stage.preview, previewPaint: stage.previewPaint, cam: stage.cam } : {}),
      onClose: () => this.closeGarage(true),
    }
    this.root.style.display = 'none'
    this.garageOpen = new Garage(host, false)
  }

  private open(s: Screen): void {
    this.screen = s
    this.tab = 0
    this.sel = 0
    this.render()
  }

  private panel(): HTMLElement {
    const scr = this.screen as Exclude<Screen, 'main'>
    const tabs = TABS[scr]
    const head = el('div', 'oh-head', [
      el('h2', '', [scr === 'journal' ? 'Journal' : scr === 'coop' ? 'Multiplayer' : scr === 'online' ? 'Online' : 'Settings']),
      // (one tab only — MULTIPLAYER: no tab beside the heading, it said nothing more)
      el('div', 'oh-tabs', (scr === 'coop' ? [] : tabs).map((t, i) => {
        const b = el('button', 'oh-tab' + (i === this.tab ? ' sel' : ''), [t])
        b.addEventListener('click', () => { this.tab = i; this.sel = 0; this.render() })
        return b
      })),
      el('div', 'oh-coins', [`${this.j.coins} ◆`]),
    ])
    // (MULTIPLAYER: a BACK to press — on a phone the keys' row at the foot isn't shown)
    if (scr === 'coop') {
      const back = el('button', 'oh-back', ['‹ Back'])
      back.addEventListener('click', () => this.key(new KeyboardEvent('keydown', { code: 'Escape' })))
      head.insertBefore(back, head.lastChild)
    }
    const [list, side] = this.body()
    const p = el('section', 'oh-panel on', [head, el('div', 'oh-body', [list, side])])
    return p
  }

  /** The tab's list and its side panel (what the selection means). */
  private body(): [HTMLElement, HTMLElement] {
    const t = TABS[this.screen as Exclude<Screen, 'main'>][this.tab]
    if (t === 'Journal') return this.journal()
    if (t === 'Play together') return this.coop()
    if (t === 'Players' || t === 'Session') return this.online()
    if (t === 'Controls') return [el('div', 'oh-list', [el('div', 'oh-side', [el('div', 'oh-keys', KEYS.flatMap(([k, d]) => [el('kbd', '', [k]), el('span', '', [d])]))])]), el('div', 'oh-side', [el('h4', '', ['Controls']), el('p', '', [`Keyboard, or the on-screen pads on a touch screen. The round button top right (Q) opens the action wheel: pause, map, minimap, ${MOTO_ON ? 'bike, ' : ''}winch, reset, lights, time, weather, sound. A gamepad comes later.`])])]
    const rows = t === 'Graphics' ? GRAPHICS : t === 'Multiplayer' ? COOP : t === 'Play' ? PLAY : AUDIO
    this.sel = Math.min(this.sel, rows.length - 1)
    const list = el('div', 'oh-list', rows.map((c, i) => this.row(c, i)))
    const c = rows[this.sel]
    const side = el('div', 'oh-side', [el('h4', '', [c.label]), el('p', '', [c.help]), ...(this.mode === 'pause' ? [el('p', '', [c.key === 'quality' || c.key === 'antialias' || c.key === 'rain' ? 'Applies when you resume: the game restarts right here.' : 'Applies at once.'])] : [])])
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

  /** The JOURNAL: what's been found and earned (journal.ts, save.ts, Landmarks' discoveries). */
  private journal(): [HTMLElement, HTMLElement] {
    const pr = this.progress, t = this.j.totals ?? {}
    const found = (w: string) => { try { return (JSON.parse(store.getItem(`oth.found.${w}`) ?? '[]') as number[]).length } catch { return 0 } }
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
    this.sel = 1   // (QUICK JOIN picked, never the name's box)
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
    // (a box being typed in let go: nothing takes a key while the loader is up — coopWait)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    this.render()
    try { await f() } catch (e) {
      this.co.err = true
      this.co.msg = e instanceof Error ? (/no world with that code/i.test(e.message) ? 'No game with that code. Check it with your friend.' : e.message) : 'Something went wrong'
      if (e instanceof ApiError && e.status === 401) this.co.account = null
      this.co.busy = ''
    }
    // (STARTING — the game has the session and is going in (onCoop): the screen is the game's loading bar now, and
    //  this one stays shut. It was drawn again here, its rows live under the load — a second click made a second
    //  session: 2026-12-14, the user: "once they click something show a proper loader, don't allow anything else")
    if (this.co.busy === 'Starting') return
    this.co.busy = ''
    if (this.screen === 'coop') this.render()
  }

  /** THE LOADER over the Multiplayer screen while a step runs (connecting, making a session, finding a game, joining,
   *  starting): the screen dimmed under it and shut — no row picked, no box typed in, no key taken, no way back —
   *  what is being done, and a bar that moves. */
  private coopWait(busy = this.co.busy): HTMLElement {
    const what: Record<string, string> = {
      Connecting: 'Reaching the server', 'Finding a game': 'Looking for players online', 'Making your session': 'Getting your code',
      'Opening your solo session': 'Opening your game', Joining: 'Going to your friend', Starting: 'Going in', Leaving: 'Back to the title',
    }
    return el('div', 'oh-wait', [el('div', 'oh-wait-box', [el('b', '', [`${busy}…`]), el('i', '', []), el('span', '', [what[busy] ?? 'Please wait'])])])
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
      if (w.visibility !== 'public' && w.online >= w.rules.max_players) throw new Error(w.visibility === 'solo' ? 'Your solo game is open in another tab' : `That game is full (${w.online} / ${w.rules.max_players})`)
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

  /** THE ROWS (SIMPLE — 2026-12-11, the user: "rename co-op to multiplayer, make these menus simple and easy so anyone
   *  will understand"): 0 name · 1 QUICK JOIN · 2 HOST A GAME (a code) · 3 JOIN A FRIEND (the code) · then friends'
   *  games and yours. The closed-friends and solo-on-the-server kinds are no longer offered here (their code kept:
   *  a friends' game still shows in the list to drop into; PLAY on the title is the solo game). */
  /* THREE CARDS, A BIG BUTTON EACH (2026-12-22, the user: "my friend asked which button should be clicked"): they were rows of a
   *  table — the name's row lit, the only thing that looked like a button the code's JOIN. [the button, its kind, who with, what] */
  private static readonly HOST: [string, SessionKind, string, string][] = [
    ['Quick join', 'public', 'Play with anyone', 'Go straight into a game with other players online.'],
    ['Host a game', 'invite', 'Play with friends', 'Start a game and get a code. Send the code to your friends.'],
  ]
  private static readonly CODE_ROW = 1 + Menu.HOST.length
  private static readonly LIST0 = Menu.CODE_ROW + 1
  private coopRows(): number { return Menu.LIST0 + this.co.friends.length + this.co.worlds.length }

  private coopGo(i: number): void {
    if (this.co.busy) return
    if (i === 0) (this.view.querySelector('.oh-in-name') as HTMLInputElement | null)?.focus()
    else if (i >= 1 && i < Menu.CODE_ROW) { const [, k] = Menu.HOST[i - 1]; if (k === 'public') this.coopIn('Finding a game', (a) => findPublic(a)); else this.coopHost(k) }
    else if (i === Menu.CODE_ROW) { if (this.co.code.trim().length === 6) this.coopJoin(); else (this.view.querySelector('.oh-in-code') as HTMLInputElement | null)?.focus() }
    else {
      const f = this.co.friends[i - Menu.LIST0]
      if (f) { this.coopIn('Joining', (a) => enterWorld(a, f.id)); return }
      const w = this.co.worlds[i - Menu.LIST0 - this.co.friends.length]
      if (w) this.coopIn('Starting', (a) => enterWorld(a, w.id))
    }
  }

  private coop(): [HTMLElement, HTMLElement] {
    const co = this.co
    this.sel = Math.min(this.sel, this.coopRows() - 1)
    const pick = (i: number, e: HTMLElement) => {
      e.addEventListener('pointerenter', (ev) => { if (!co.busy && hover(ev) && this.sel !== i && document.activeElement?.tagName !== 'INPUT') { this.sel = i; for (const q of this.view.querySelectorAll('.oh-row.sel')) q.classList.remove('sel'); e.classList.add('sel') } })
      if (e.tagName === 'BUTTON') e.addEventListener('click', () => { if (co.busy) return; this.sel = i; this.coopGo(i) })
      return e
    }
    const input = (cls: string, value: string, ph: string, max: number, set: (v: string) => void) => {
      const i = document.createElement('input')
      i.className = 'oh-in ' + cls
      i.value = value; i.placeholder = ph; i.maxLength = max; i.spellcheck = false; i.autocomplete = 'off'
      i.addEventListener('input', () => set(i.value))
      i.addEventListener('click', (e) => e.stopPropagation())
      // (a phone's keyboard takes half the screen: the box — and JOIN with it — brought back into what's left)
      const see = () => { if (!i.isConnected) { window.removeEventListener('resize', see); return } (i.closest('.oh-card-foot') ?? i).scrollIntoView({ block: 'center' }) }
      i.addEventListener('focus', () => { window.addEventListener('resize', see); setTimeout(see, 350) })
      i.addEventListener('blur', () => window.removeEventListener('resize', see))
      i.disabled = !!co.busy
      return i
    }
    const nameIn = input('oh-in-name', co.name, 'Your name', 20, (v) => (co.name = v))
    const codeIn = input('oh-in-code', co.code, 'ABC123', 6, (v) => { co.code = v.toUpperCase(); joinB.classList.toggle('off', co.code.trim().length !== 6) })
    codeIn.setAttribute('aria-label', 'Game code'); codeIn.enterKeyHint = 'go'; codeIn.autocapitalize = 'characters'; nameIn.enterKeyHint = 'done'
    const joinB = el('button', 'oh-btn oh-go' + (co.code.trim().length === 6 ? '' : ' off'), ['Join'])
    joinB.addEventListener('click', (e) => { e.stopPropagation(); if (!co.busy) this.coopJoin() })
    ;(joinB as HTMLButtonElement).disabled = !!co.busy
    const card = (i: number, title: string, what: string, foot: (Node | string)[], button = true) =>
      pick(i, el(button ? 'button' : 'div', 'oh-row oh-card' + (this.sel === i ? ' sel' : ''), [el('span', 'oh-card-t', [title]), el('span', 'oh-card-p', [what]), el('span', 'oh-card-foot', foot)]))
    const session = (w: WorldRow, i: number, friend: boolean) => pick(i, el('button', 'oh-row oh-world' + (this.sel === i ? ' sel' : ''), [
      el('span', '', [friend ? w.owner_name || w.name : w.name, el('small', '', [` · ${KIND_NAME[w.visibility] ?? w.visibility}`])]),
      el('span', 'oh-val', [el('em', 'oh-online' + (w.online ? ' on' : ''), [w.online ? `${w.online} / ${w.rules.max_players}` : 'empty']), ...(friend || w.visibility === 'solo' ? [] : [el('b', 'oh-code', [w.code])]), el('i', 'oh-go', [friend ? 'Join' : 'Play'])]),
    ]))
    const joinCard = card(Menu.CODE_ROW, 'Join a friend', 'Type the code your friend sent you.', [codeIn, joinB], false)
    joinCard.addEventListener('click', () => { if (!co.busy) codeIn.focus() })
    const rows: HTMLElement[] = [
      pick(0, el('div', 'oh-row oh-me' + (this.sel === 0 ? ' sel' : ''), [el('span', '', ['Your name']), nameIn])),
      ...(!co.busy && co.msg ? [el('p', co.err ? 'oh-note oh-err' : 'oh-note', [co.msg])] : []),
      el('div', 'oh-cards', [...Menu.HOST.map(([label, , title, what], k) => card(1 + k, title, what, [el('i', 'oh-go', [label])])), joinCard]),
      ...(co.friends.length ? [el('div', 'oh-sub', ['Friends playing']), ...co.friends.map((w, k) => session(w, Menu.LIST0 + k, true))] : []),
      ...(co.worlds.length ? [el('div', 'oh-sub', ['Your games']), ...co.worlds.map((w, k) => session(w, Menu.LIST0 + co.friends.length + k, false))] : []),
    ]
    // (no side panel: each card says what it is)
    const side = el('div', 'oh-side oh-none', [])
    // (a step running: the loader over it all, the lists dimmed and dead under it)
    if (co.busy) return [el('div', 'oh-list oh-mp oh-held', [...rows, this.coopWait()]), side]
    return [el('div', 'oh-list oh-mp', rows), side]
  }

  private coopKey(e: KeyboardEvent): void {
    // (a step running — the loader up: no key does anything, Esc and the browser's own Tab among them)
    if (this.co.busy) { e.preventDefault(); return }
    // (a phone's keyboard: its Enter comes as key 'Enter', the code often empty)
    const c = e.code || (/^(Enter|Escape)$/.test(e.key) ? e.key : ''), typing = (e.target as HTMLElement | null)?.tagName === 'INPUT'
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
      this.screen = 'main'; this.sel = Math.max(0, this.mainItems().findIndex((it) => it.label === 'Multiplayer')); this.render(); e.preventDefault(); return
    }
    if (c === 'ArrowDown' || c === 'KeyS' || c === 'ArrowRight' || c === 'KeyD') { this.sel = (this.sel + 1) % this.coopRows() }
    else if (c === 'ArrowUp' || c === 'KeyW' || c === 'ArrowLeft' || c === 'KeyA') { this.sel = (this.sel + this.coopRows() - 1) % this.coopRows() }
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
    this.onlineTimer = window.setInterval(() => { if (this.screen === 'online' && !this.onlineBusy && document.activeElement?.tagName !== 'INPUT') this.render(); else if (this.screen !== 'online') clearInterval(this.onlineTimer) }, 1000)
  }
  private onlineRows(): number {
    const o = this.h.online?.()
    if (!o) return 0
    return this.tab === 0 ? o.players.length : o.canCall || o.eventOn ? 6 : 4
  }
  private onlineGo(i: number): void {
    const o = this.h.online?.()
    if (!o) return
    if (this.tab === 0) { const p = o.players[i]; if (p && !p.you) this.h.onSession?.('gps', p.sid) ; return }
    if (i === 1) { if (o.kind !== 'solo') this.onlineAsk('invite') }
    else if (i === 2) this.onlineLeave('Finding a game', 'public')
    else if (i === 3) this.onlineLeave('Leaving', 'leave')
    else if (i === 4 && o.canCall) this.onlineAsk('event')
    else if (i === 5 && o.canCall) this.onlineAsk('drop')
  }
  /** OUT OF THIS SESSION — a new public one, or the title: the page goes there (main.ts onlineDo), and till it does
   *  the loader is over the screen, nothing else taken (as the Multiplayer screen's — coopWait). The server said no
   *  (a toast says why): the screen back after 12 s. */
  private onlineBusy = ''
  private onlineLeave(busy: string, what: 'public' | 'leave'): void {
    if (this.onlineBusy) return
    this.onlineBusy = busy
    this.render()
    this.h.onSession?.(what)
    setTimeout(() => { this.onlineBusy = ''; if (this.screen === 'online' && this.root.isConnected) this.render() }, 12000)
  }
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
  /** (leaving, or off to a new public session: the loader over the screen, nothing under it taken — onlineLeave) */
  private online(): [HTMLElement, HTMLElement] {
    const [list, side] = this.onlineView()
    if (this.onlineBusy) { list.classList.add('oh-held'); side.classList.add('oh-held'); list.append(this.coopWait(this.onlineBusy)) }
    return [list, side]
  }
  private onlineView(): [HTMLElement, HTMLElement] {
    const o = this.h.online?.()
    if (!o) return [el('div', 'oh-list', [el('div', 'oh-sub', ['Not in a session'])]), el('div', 'oh-side', [])]
    this.sel = Math.min(this.sel, Math.max(0, this.onlineRows() - 1))
    const pick = (i: number, e: HTMLElement) => {
      e.addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== i) { this.sel = i; this.render() } })
      e.addEventListener('click', () => { if (this.onlineBusy) return; this.sel = i; this.onlineGo(i) })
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
        pick(5, el('button', 'oh-row' + (this.sel === 5 ? ' sel' : ''), [el('span', '', ['Offer a drop race']), el('span', 'oh-val', [el('b', '', ['Who accepts'])])]))]
      // (one on now: none started by hand — the rows there, greyed, saying why)
      : o.eventOn ? [pick(4, el('button', 'oh-row oh-locked' + (this.sel === 4 ? ' sel' : ''), [el('span', '', ['Start an event']), el('span', 'oh-val', [el('b', '', ['An event is running'])])])),
        pick(5, el('button', 'oh-row oh-locked' + (this.sel === 5 ? ' sel' : ''), [el('span', '', ['Offer a drop race']), el('span', 'oh-val', [el('b', '', ['An event is running'])])]))] : []),
    ]
    rows[0].addEventListener('pointerenter', (ev) => { if (hover(ev) && this.sel !== 0) { this.sel = 0; this.render() } })
    const help = ['What kind of session this is, and how many are in of how many it holds.', o.kind === 'solo' ? 'A solo session has no code: nobody else can come in.' : `Friends join with this code: MULTIPLAYER › JOIN A FRIEND. Enter copies the way in.`, 'Leave this session for the public one with the most players (a new one if they are all full).', 'Leave the session — back to the title screen. Your land and what you built stay.', 'Call an event for everyone here: a race to a tower, a hill climb, king of the hill or hide & seek. A ring appears on the map — whoever drives into it within a minute is in.', 'Offer everyone a race to one of the valley\'s places, a box to drive through every 125 m of road. Who accepts (Y) is brought to the start; the first there wins 300 ◆.'][this.sel] ?? ''
    const side = el('div', 'oh-side', [el('h4', '', [o.name]), ...(o.kind !== 'solo' ? [el('div', 'oh-bigcode', [o.code])] : []), el('p', '', [help]), ...(this.onlineNote ? [el('p', 'oh-note', [this.onlineNote])] : []), ...(o.offline ? [el('p', 'oh-note oh-err', [o.offline])] : [])])
    return [el('div', 'oh-list', rows), side]
  }
  private onlineKey(e: KeyboardEvent): void {
    if (this.onlineBusy) { e.preventDefault(); return }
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

  /** (the title) PRIVACY & CREDITS — CrazyGames' notice to new players, never in the way: small, bottom left */
  private legal(): HTMLElement[] {
    if (!this.h.onAbout) return []
    const b = el('button', 'oh-legal', ['Privacy & credits'])
    b.addEventListener('click', (e) => { e.stopPropagation(); this.h.onAbout?.() })
    return [b]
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
    // (the garage over this menu: its keys — this listener comes first, before anything the game behind has)
    if (this.garageOpen) { this.garageOpen.key(e); return }
    // (waiting for the garage: Esc back to the list)
    if (this.garageWait) {
      if (c === 'Escape' || c === 'Backspace') { e.preventDefault(); e.stopPropagation(); this.garageWait(); this.render() }
      return
    }
    if (this.view.querySelector('.oth-ld')) return   // (the loader — ui/loader.ts: the list under it takes no key; it asked for the old loader's class from 2026-12-20 to 22)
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
    if (c === 'Escape' || c === 'Backspace') { const back = this.screen === 'journal' ? 'Journal' : 'Settings'; this.screen = 'main'; this.sel = Math.max(0, this.mainItems().findIndex((it) => it.label === back)); this.render(); e.preventDefault(); return }
    if (c === 'KeyQ' || c === 'KeyE') { this.tab = (this.tab + (c === 'KeyE' ? 1 : t.length - 1)) % t.length; this.sel = 0; this.render(); return }
    const rows = tabName === 'Graphics' ? GRAPHICS : tabName === 'Audio' ? AUDIO : tabName === 'Multiplayer' ? COOP : tabName === 'Play' ? PLAY : []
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

